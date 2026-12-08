# Leader Replication and Failover

Keeping data on one machine means one dead disk takes the service down and one CPU limits every read. Replication keeps copies on several machines, and immediately creates the harder problem: the copies differ while changes are in flight. This lesson builds single-leader replication, traces the three anomalies users see from lagging copies, and then walks through failover, the moment those differences turn into lost or conflicting data.

---

## 1. The Edit That Disappeared

A user changes their display name. The write goes to the primary database. The page reloads, and the read is served by a replica that is 800 ms behind:

| Time | Primary | Replica | User sees |
| --- | --- | --- | --- |
| 0 ms | Writes `name = "Ada L."` | Still `"Ada"` | — |
| 50 ms | — | Still `"Ada"`: change not yet applied | Reload shows `"Ada"`: the edit is gone |
| 800 ms | — | Applies the change | A later reload shows `"Ada L."` |

Nothing was lost. The replica was just behind, and the user was routed to it at the wrong moment. Every replicated system has to decide what a read is allowed to return while copies disagree.

---

## 2. Why Replicate

Copying the same data to several nodes serves three different goals:

| Goal | How replication helps |
| --- | --- |
| **Fault tolerance** | Survive a machine, rack, or data-center failure without losing data or availability |
| **Read scaling** | Spread reads across many copies instead of one machine |
| **Latency** | Keep a copy geographically close to users |

Replication copies the **same** data to many nodes; partitioning (sharding) splits **different** data across nodes. Production systems almost always do both: each shard is replicated.

---

## 3. Single-Leader Replication

One node is the **leader** (primary). Every write goes to it. The leader applies the write locally, appends it to its **replication log** (a WAL stream or a stream of row changes), and ships the log to **followers** (replicas), which apply the changes in the same order. Reads can go to the leader or to any follower.

The key choice is when the leader tells the client "done":

| Mode | Leader acknowledges after | If the leader dies | Cost |
| --- | --- | --- | --- |
| **Synchronous** | Follower(s) have persisted the write | Nothing acknowledged is lost | One slow or dead follower stalls every write |
| **Asynchronous** | Only the leader has persisted it | Recently acknowledged writes not yet shipped are lost | Fast; followers may fall arbitrarily far behind |
| **Semi-synchronous** | One follower persisted it; the rest are asynchronous | Survives any single-node crash | Bounded latency cost; if the sync follower fails, another is promoted to sync |

```mermaid
sequenceDiagram
    participant C as Client
    participant L as Leader
    participant F1 as Follower 1 (sync)
    participant F2 as Follower 2 (async)
    C->>L: write x = 5
    L->>F1: replicate x = 5
    L->>F2: replicate x = 5
    F1-->>L: persisted
    L-->>C: ok (durable on L and F1)
    Note over F2: applies later; stale reads until then
```

Fully synchronous replication to every follower is rare, because any one follower's hiccup blocks all writes. Semi-synchronous is the common way to get "no single crash loses data" without that fragility.

---

## 4. Replication Lag Anomalies

Reading from asynchronous followers scales reads, and exposes three anomalies. Each has a specific guarantee that rules it out.

### Read-Your-Writes

The opening trace: a user writes, then reads from a follower that hasn't caught up, and their own change seems gone. **Read-your-writes** consistency guarantees a user always sees their own writes. Ways to enforce it:

- Serve reads of data the user can edit (their own profile) from the leader.
- For a short window after a user writes (say 1 minute), route that user's reads to the leader.
- Remember the log position of the user's last write, and only read from a follower that has applied at least that position.

### Monotonic Reads

A user refreshes twice and lands on two different followers:

| Refresh | Served by | Follower lag | Sees comment count |
| --- | --- | --- | --- |
| 1 | Follower A | 100 ms | 12 |
| 2 | Follower B | 5 s | 9 |

The page went backward in time. **Monotonic reads** guarantee a user never sees older data after newer data. Enforce it by pinning each user to one follower (for example, by hashing the user ID), or by tracking the newest version each user has seen and rejecting reads from replicas older than that.

### Consistent Prefix Reads

Alice posts a question; Bob replies. The two writes go to different partitions, replicated at different speeds, and a third user reads:

| Partition | Write | Replica lag | Third user sees |
| --- | --- | --- | --- |
| P1 | Alice: "What's the deadline?" | 5 s | Not yet |
| P2 | Bob: "Friday." | 10 ms | "Friday." |

An answer appears before the question that caused it. **Consistent prefix reads** guarantee that writes appear in an order consistent with causality. Enforce it by putting causally related writes in the same partition (one conversation, one partition), or by tracking causal dependencies explicitly.

---

## 5. Failover

When the leader dies, a follower must be **promoted**: clients redirected to it, the other followers told to replicate from it. It can be done manually, or automatically by detecting the leader's failure with a timeout and electing a replacement. Each step can go wrong.

### Lost Writes

The leader acknowledges writes asynchronously, then crashes:

| Log position | On the leader | On follower F1 | Acknowledged to clients? |
| --- | --- | --- | --- |
| 103 | Yes | Yes | Yes |
| 104 | Yes | **No** | Yes |
| 105 | Yes | **No** | Yes |

F1 is promoted. Writes 104 and 105 were acknowledged as committed and no longer exist. When the old leader comes back, its 104 and 105 conflict with whatever the new leader has since written at those positions, and the usual resolution is to discard them, making the loss permanent.

The damage can spread beyond the database. In a 2012 GitHub incident, a MySQL follower that was promoted while behind reissued auto-increment primary keys the old leader had already handed out. Those same IDs were also used as keys in a Redis cache, so some users were shown other users' private data.

### Split Brain

The network partitions the old leader from the rest of the cluster. The rest elect a new leader, but the old leader, unable to hear anyone, still believes it leads and keeps accepting writes from clients on its side. Two leaders accept conflicting writes, and the copies diverge permanently: **split brain**. Preventing it requires that a node can only act as leader with the agreement of a majority, as consensus protocols guarantee, plus fencing tokens so storage rejects writes from a deposed leader.

### False Failover

Automatic failover relies on a timeout, and an overloaded leader that responds slowly looks exactly like a dead one. Promoting a new leader then dumps the old leader's full load onto fewer machines, which makes the next node slow as well. Short timeouts make false failovers more likely; long ones lengthen real outages.

---

## 6. Zones, Regions, and Disaster Recovery

Cloud providers group data centers into two tiers:

| Unit | What it is | Typical round trip between two |
| --- | --- | --- |
| **Availability zone** (AZ) | A physically separate data center with its own power and cooling, in the same metro area | About 1–2 ms |
| **Region** | A separate group of AZs, hundreds or thousands of km away | About 30–150 ms |

Synchronous replication across AZs costs a millisecond or two per write and survives a whole data center burning down. Synchronous replication across regions costs tens of milliseconds per write, so cross-region replication is usually asynchronous.

| Topology | How regions serve traffic | Trade-off |
| --- | --- | --- |
| **Active-passive** | One region serves all writes; a standby region replicates asynchronously and takes over in a disaster | Simple consistency; the standby sits idle, and failover takes minutes |
| **Active-active** | Several regions serve reads and writes at once | Local latency everywhere and fast regional failover; requires conflict handling, sharding each user to a home region, or global consensus |

Two numbers define a disaster-recovery promise:

- **RPO** (recovery point objective): how much data, measured in time, may be lost. RPO = 0 requires synchronous replication to an independent failure domain before acknowledging. Asynchronous replication gives an RPO of seconds to minutes: whatever hadn't shipped yet.
- **RTO** (recovery time objective): how long the service may be down before it is serving again, from seconds (active-active) to hours (restoring from cold backups).

---

## 7. Multi-Leader Replication

**Multi-leader** replication lets several nodes, usually one per region, each accept writes locally and replicate them to the others asynchronously. Writes are fast everywhere and survive a region outage, at the price of **write conflicts**: two regions update the same key concurrently, and each accepts its own version.

| Resolution | How | Cost |
| --- | --- | --- |
| Last write wins | Keep the version with the highest timestamp | Silently discards the other write |
| Application merge | Custom code combines both versions | Must be written and tested for every data type |
| **CRDTs** | Conflict-free replicated data types: counters, sets, and maps whose merge is designed so concurrent updates combine in any order to the same result | Only for data shapes that have such a merge |

A grow-only counter shows the CRDT idea: each region keeps its own count, the merged value is the sum, and merging per-region maxima gives the same total no matter which order updates arrive in.

---

## 8. The Leader's World

```mermaid
flowchart TB
    w["Client writes"] --> leader["Leader: applies, appends to replication log"]
    leader -->|"sync: ack waits"| f1["Follower in another AZ"]
    leader -->|"async"| f2["Follower: may lag"]
    leader -->|"async, cross-region"| dr["Standby region: RPO = its lag"]
    r["Client reads"] --> f2
    f2 -.-> lag["Lag anomalies: read-your-writes, monotonic reads, consistent prefix"]
    leader -.->|"crash"| fo["Failover: lost async writes, split brain, false failover"]
```

A single leader makes the order of writes simple, because one node decides it. Everything else in this lesson comes from two facts: followers apply that order late, and the leader can disappear. Each guarantee, from read-your-writes to RPO = 0, is a specific rule about how late is too late and what to do when the leader is gone.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 6 ("Single-Leader Replication," "Problems with Replication Lag," "Solutions for Replication Lag," "Multi-Leader Replication," "Dealing with Conflicting Writes").
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 10 (leader election), chapter 11 (replication and consistency).
- Amazon Builders' Library, ["Static stability using Availability Zones"](https://aws.amazon.com/builders-library/static-stability-using-availability-zones/).
- Shapiro et al., ["Conflict-free Replicated Data Types"](https://inria.hal.science/inria-00609399/document).

---

## Q&A

<!-- id: ds-repl-three-goals p1 -->
<details>
<summary>What three goals does data replication serve?</summary>

Fault tolerance, read scaling, and lower read latency via geographic locality.
</details>

<!-- id: ds-repl-sync-vs-async -->
<details>
<summary>Synchronous vs. asynchronous single-leader replication: what is the core trade-off?</summary>

Sync prevents data loss but stalls on slow followers; async stays fast but risks losing writes.
</details>

<!-- id: ds-repl-semi-sync p1 -->
<details>
<summary>How does semi-synchronous replication balance durability and tail latency?</summary>

Waits for one synchronous follower to persist while all other followers replicate asynchronously.
</details>

<!-- id: ds-repl-ryw -->
<details>
<summary>How do you enforce read-your-writes consistency under asynchronous followers?</summary>

Read the user's recent writes from the leader or wait for a follower past that offset.
</details>

<!-- id: ds-repl-monotonic-reads p1 -->
<details>
<summary>How do you prevent a user from seeing time go backward across lagging followers?</summary>

Pin the user to one replica or reject reads older than their last seen version.
</details>

<!-- id: ds-repl-consistent-prefix p2 -->
<details>
<summary>A user sees an answer before the question that prompted it—how do you enforce consistent-prefix reads?</summary>

Route causally related writes to one partition or track causal tokens across replicas.
</details>

<!-- id: ds-repl-async-failover-loss -->
<details>
<summary>Under async replication, what happens to un-replicated acked writes when the leader fails over?</summary>

The promoted follower lacks them, so they are discarded or require conflict reconciliation.
</details>

<!-- id: ds-repl-split-brain -->
<details>
<summary>What happens during split-brain failover?</summary>

Two partitioned nodes both act as leader and accept diverging writes simultaneously.
</details>

<!-- id: ds-repl-false-failover p1 -->
<details>
<summary>Why can an overly short failover timeout worsen a leader overload incident?</summary>

Triggers false failover on a slow leader, dumping its traffic onto fewer surviving nodes.
</details>

<!-- id: ds-repl-az-vs-region -->
<details>
<summary>Availability Zone (AZ) vs. Region: what is the typical RTT difference?</summary>

AZs share ~1–2 ms metro fiber (safe for sync replication); Regions sit 30–150 ms apart.
</details>

<!-- id: ds-repl-active-active-passive p1 -->
<details>
<summary>Active-passive vs. active-active multi-region deployment: what is the core trade-off?</summary>

Active-passive keeps consistency simple with slower failover; active-active lowers latency but needs conflict handling.
</details>

<!-- id: ds-repl-rpo-vs-rto -->
<details>
<summary>RPO vs. RTO in disaster recovery?</summary>

RPO is maximum acceptable data loss in time; RTO is maximum acceptable recovery downtime.
</details>

<!-- id: ds-repl-rpo-zero p1 -->
<details>
<summary>What replication mode is required to guarantee RPO = 0 across failures?</summary>

Synchronous replication across independent failure domains before acknowledging writes.
</details>

<!-- id: ds-repl-multi-leader-cost -->
<details>
<summary>What is the main hazard of multi-leader replication?</summary>

Concurrent writes to the same key create conflicts requiring LWW, custom merges, or CRDTs.
</details>

<!-- id: ds-repl-crdt p1 -->
<details>
<summary>What mathematical property defines a CRDT?</summary>

Concurrent replica updates merge in any order to the identical state without coordination.
</details>

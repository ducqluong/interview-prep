# Classic Infrastructure Teardowns

A handful of systems built at Google, Amazon, and Facebook in the 2000s invented the patterns most cloud storage and coordination still uses. None of them introduced a new law of distributed computing; each combined familiar pieces under one dominant workload. This lesson gives one fixed way to take a system apart, then applies it to six of them, tracing the one mechanism that makes each work.

---

## 1. Five Questions for Any System

Every system, in a paper or an interview, comes apart along the same five lines:

| Question | What to look for |
| --- | --- |
| **Workload** | Read/write ratio, object size, whether latency or throughput matters most |
| **Control path vs. data path** | Which component decides where data goes, and whether heavy bytes avoid it |
| **Storage and partitioning** | How state is laid out on disk or in RAM, and how it is split across machines |
| **Replication and consistency** | Leader, leaderless, or consensus; exactly what a read is promised |
| **Failure domain** | What happens when one worker, the coordinator, or a link dies in the middle of a request |

The systems below differ mostly in their answer to the first question, and the rest follows from it.

---

## 2. GFS: One Master, Bytes Off the Master

**Workload.** Multi-gigabyte files written by appending (crawl output, logs) and read by streaming scans, on thousands of cheap disks that fail daily.

**Design.** Files are split into **64 MB chunks**, each replicated on 3 **chunkservers**. A single **master** holds all metadata in RAM: the namespace, each file's chunk list, and each chunk's replica locations.

The master is on the **control path only**:

1. A client asks the master "where is chunk 3 of `/crawl/part-7`?" and caches the answer.
2. The client sends and receives the actual bytes directly with chunkservers.

One master with gigabytes of RAM can hold metadata for petabytes of chunks, because it never carries the data. The cost: file count is capped by master memory, and many small files exhaust it quickly.

**Writes.** For each chunk, the master grants one replica a **lease** to act as **primary**. The client pushes data to all three replicas; the primary picks the order of concurrent mutations and tells the secondaries to apply them in that order.

**Record append is at-least-once.** A client appends a record without choosing the offset; GFS picks one. If the append fails on any replica, the client retries, and the retry lands at a new offset on all replicas, so a replica that had succeeded the first time now holds the record **twice**. A record that doesn't fit in a chunk's remaining space causes the chunk to be **padded** and the record placed in the next chunk. Applications deal with both: records carry checksums and unique IDs so readers skip padding and duplicates.

---

## 3. Bigtable: Range-Sharded LSM Over a Shared File System

**Workload.** A sparse, petabyte-scale map from `(row key, column, timestamp)` to bytes: web pages, user data, geographic tiles.

**Design.** Rows are kept sorted and split into contiguous ranges called **tablets**, each about 100–200 MB, which split as they grow. Each tablet is served by one **tablet server**, which stores it as an LSM tree: a memtable in RAM plus immutable SSTables. Both the commit log and the SSTables live **in GFS**, not on the tablet server's disk.

That separation is the key move: **tablet servers are stateless compute**. If one dies, the master reassigns its tablets to other servers, which read the SSTables from GFS and replay the commit log. No data has to be copied off the dead machine.

**Finding a tablet** takes a three-level lookup, cached by clients:

| Level | Holds |
| --- | --- |
| A file in **Chubby** | The location of the root tablet |
| Root tablet | Locations of all METADATA tablets |
| METADATA tablets | Locations of every user tablet |

**Chubby**, a consensus-backed lock service, also elects the single Bigtable master and tracks which tablet servers are alive. Bigtable offers strong consistency for single-row reads and writes, and no multi-row transactions.

---

## 4. Amazon Dynamo: Always Writable

**Workload.** The shopping cart. "Add to cart" must succeed even during network partitions and data-center failures; losing a write costs money, and a rare duplicate item is acceptable.

**Design.** A leaderless key-value store:

| Mechanism | Purpose |
| --- | --- |
| Consistent-hashing ring with virtual nodes | Each key stored on the next $N$ nodes clockwise: its **preference list** |
| Tunable quorums, $W + R > N$ (often $N = 3, W = 2, R = 2$) | Overlap between writes and reads in the common case |
| **Sloppy quorums** + **hinted handoff** | If preference-list nodes are unreachable, write to the next healthy nodes, which hand the data back later |
| **Vector clocks** on every version | Detect concurrent conflicting versions instead of silently picking one |
| Merkle-tree anti-entropy | Find and repair divergent replicas in the background |

Conflicts are resolved **at read time, by the application**. A read can return two concurrent versions of a cart; the cart service merges them by taking the union of items. Union-merging has a known side effect: an item removed on one side of a partition can reappear after the merge. Dynamo accepted that, choosing availability over linearizability during partitions and low latency in normal operation (PA/EL).

---

## 5. Spanner: External Consistency From Bounded Clock Error

**Workload.** Globally distributed relational data (Google's ads database) that needs SQL transactions across shards and continents, with **external consistency**: if transaction T1 commits before T2 starts, in real time, T2's commit timestamp must be greater than T1's.

**Design.** Data is sharded; each shard is a **Paxos group** replicated across zones and regions; transactions spanning shards use **two-phase commit**, with the coordinator and participants all being Paxos groups, so a crashed coordinator doesn't block anyone.

The novel piece is **TrueTime**. GPS receivers and atomic clocks in every data center give each server an API that returns not a timestamp but an **interval**:

$$\text{TT.now}() = [\,t - \varepsilon,\ t + \varepsilon\,]$$

guaranteed to contain the true time. $\varepsilon$ is typically a few milliseconds.

### Commit-Wait, Traced

Transaction T1 is ready to commit, with $\varepsilon$ = 3.5 ms:

| Step | Leader of T1's coordinator group |
| --- | --- |
| 1 | Takes locks, prepares participants |
| 2 | Picks commit timestamp $s = $ `TT.now().latest`: no server's true time can yet be past $s$ |
| 3 | **Commit-wait**: holds locks and does not reply until `TT.now().earliest > s`, about $2\varepsilon$ ≈ 7 ms later |
| 4 | Releases locks, replies to the client |

After step 3, true time is definitely past $s$ everywhere. Any transaction T2 that starts after the client hears T1's reply will pick a timestamp from a TrueTime interval that lies entirely after $s$, so $s_2 > s_1$: external consistency, enforced by waiting out clock uncertainty instead of exchanging extra messages.

Precise timestamps buy a second feature: **lock-free snapshot reads**. A read-only transaction picks a timestamp, and any replica that is caught up to it serves a consistent snapshot without taking locks or blocking writers. Spanner pays in commit latency (the wait), and in specialized clock hardware that keeps $\varepsilon$ small.

---

## 6. Chubby: Coarse Locks, Fenced

**Workload.** Rare, critical decisions: electing masters (Bigtable's, GFS's), storing small configuration, naming. Lock acquisitions per second are low; correctness is everything.

**Design.** Five replicas run Paxos; clients see a small file system where each file can act as a lock. It is built for **coarse-grained** locks held for hours or days, not fine-grained locks taken per request. That keeps load tiny and lets a lock survive brief Chubby failovers.

Clients hold a **session** kept alive with periodic KeepAlive messages. If the session lapses, the client's locks are released, and the client gets a **grace period** to reconnect to a new Chubby master before it must assume it has lost its locks.

Because a lock holder can pause or be partitioned after its lock was released, Chubby issues a **sequencer** with each lock: a string containing the lock name, mode, and a **generation number** that increases with every acquisition. The holder attaches the sequencer to requests it sends to other servers, which check it against Chubby (or against the highest generation they've seen) and reject stale ones. That is a fencing token, built into the lock service.

---

## 7. Memcache at Facebook: Protect the Database

**Workload.** Billions of small reads per second of social-graph data, where a cache miss means a MySQL query and the database is sized for the hit rate, not the traffic.

**Design.** Look-aside caching across thousands of Memcached servers per region, with two key additions:

- **Leases.** On a miss, Memcache hands one client a lease token to refill the key, and tells concurrent missers to wait briefly: one database query instead of thousands (no thundering herd). A delete of the key invalidates outstanding leases, so a client that read an old value before the delete can't install it afterward (no stale set).
- **Gutter pool.** A small set of idle servers takes over the keys of any failed cache server, with short TTLs, so a dead cache box doesn't send its share of traffic straight to the database.

Consistency across regions is eventual; freshness is traded for sub-millisecond reads and a database that survives.

---

## 8. Side by Side

| System | Dominant workload | Key move | What it gives up |
| --- | --- | --- | --- |
| GFS | Huge sequential appends and scans | Single in-RAM master on the control path; data flows client ↔ chunkserver | Exactly-once appends; small-file scale |
| Bigtable | Sparse wide-column map | Range tablets as LSM trees stored in GFS; stateless tablet servers | Multi-row transactions |
| Dynamo | Always-writable carts | Leaderless ring, sloppy quorums, vector clocks, client-side merge | Linearizability; occasional resurrected items |
| Spanner | Global SQL transactions | Paxos shards + 2PC + TrueTime commit-wait | Commit latency; special clock hardware |
| Chubby | Rare, critical coordination | Paxos-replicated coarse locks with sessions and sequencers | Throughput: not for per-request locking |
| Memcache | Billions of small reads | Look-aside cache with leases and gutter pools | Cross-region freshness |

```mermaid
flowchart LR
    chubby["Chubby: Paxos locks, sequencers"] --> bt["Bigtable master election + root tablet"]
    bt --> gfs["GFS: SSTables and logs in 64 MB chunks"]
    spanner["Spanner: Paxos groups + 2PC + TrueTime"]
    dynamo["Dynamo: ring, sloppy quorums, vector clocks"]
    mc["Memcache: leases, gutter pool"] --> mysql["MySQL"]
```

Each system is the same short list of primitives (a log, a quorum, a lease, a cache, a partition map) arranged around one workload. Naming that workload first is what makes every other design choice in it predictable.

---

## Further Reading

- Ghemawat, Gobioff, and Leung, ["The Google File System"](https://research.google/pubs/the-google-file-system/), SOSP 2003.
- Chang et al., ["Bigtable: A Distributed Storage System for Structured Data"](https://research.google/pubs/bigtable-a-distributed-storage-system-for-structured-data/), OSDI 2006.
- DeCandia et al., ["Dynamo: Amazon's Highly Available Key-value Store"](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf), SOSP 2007.
- Corbett et al., ["Spanner: Google's Globally-Distributed Database"](https://research.google/pubs/spanner-googles-globally-distributed-database-2/), OSDI 2012.
- Mike Burrows, ["The Chubby lock service for loosely-coupled distributed systems"](https://research.google/pubs/the-chubby-lock-service-for-loosely-coupled-distributed-systems/), OSDI 2006.
- Nishtala et al., ["Scaling Memcache at Facebook"](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala), NSDI 2013.

---

## Q&A

<!-- id: ds-sys-gfs-split -->
<details>
<summary>How does GFS avoid bottlenecking data transfers on its single master?</summary>

Master serves metadata from RAM; clients stream 64 MB chunks directly with chunkservers.
</details>

<!-- id: ds-sys-gfs-append p2 -->
<details>
<summary>What delivery guarantee does GFS's atomic record append provide?</summary>

At-least-once: retries after replica failures can leave duplicate records or padding.
</details>

<!-- id: ds-sys-bigtable-stack p1 -->
<details>
<summary>How does Bigtable separate stateless compute from durable storage?</summary>

Tablet servers hold LSM memtables in RAM while persisting WALs and SSTables on GFS.
</details>

<!-- id: ds-sys-bigtable-chubby p2 -->
<details>
<summary>What role does Chubby play in Bigtable's architecture?</summary>

Consensus lock service handling master election and storing the root tablet pointer.
</details>

<!-- id: ds-sys-amazon-dynamo p1 -->
<details>
<summary>What core trade-off defines Amazon's 2007 Dynamo paper?</summary>

Always-writable availability (AP/EL) via sloppy quorums and hinted handoff, resolving conflicts on reads.
</details>

<!-- id: ds-sys-dynamo-cart-merge p2 -->
<details>
<summary>Dynamo merges two concurrent cart versions by union. What anomaly results?</summary>

An item deleted on one side of a partition can reappear.
</details>

<!-- id: ds-sys-spanner-truetime p2 -->
<details>
<summary>Why does Spanner's commit-wait sleep for <code>2ε</code> before replying?</summary>

Guarantees any subsequent real-time transaction receives a strictly larger TrueTime timestamp.
</details>

<!-- id: ds-sys-spanner-reads p2 -->
<details>
<summary>Beyond strict serializable writes, what read optimization does Spanner's TrueTime unlock?</summary>

Lock-free consistent snapshot reads at any safe past timestamp without blocking writers.
</details>

<!-- id: ds-sys-chubby-coarse p2 -->
<details>
<summary>Why is Chubby built for coarse-grained locks held for hours rather than per-request locks?</summary>

Low acquisition rates keep Paxos load tiny and let locks survive brief failovers.
</details>

<!-- id: ds-sys-chubby-sequencer p2 -->
<details>
<summary>What does a Chubby sequencer let downstream servers do?</summary>

Reject requests from stale lock holders via a generation number: a fencing token.
</details>

<!-- id: ds-sys-memcache-leases p1 -->
<details>
<summary>What two problems do leases solve in Facebook's Memcache architecture?</summary>

Thundering herds (one filler per miss) and stale sets after an intervening delete.
</details>

<!-- id: ds-sys-memcache-gutter p2 -->
<details>
<summary>What is the role of Facebook Memcache's gutter pool?</summary>

Temporarily absorbs traffic from failed cache servers so backend databases aren't overwhelmed.
</details>

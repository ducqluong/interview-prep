# Leaderless Quorums and Consistency Models

Without a leader, nobody decides the order of writes: every replica accepts them directly, and reads ask several replicas and take the newest answer. Overlapping quorums make that work most of the time, and this lesson traces both the overlap and the cases where it quietly fails. It then names exactly what a read may return under each consistency model, and ends with the trade-offs CAP and PACELC force on every replicated store.

---

## 1. Three Replicas, No Leader

A key-value store keeps each key on $N = 3$ replicas. A client writes to all three and calls the write successful once $W = 2$ acknowledge. A reader asks all three and waits for $R = 2$ answers, keeping the one with the highest version:

| Step | Replica A | Replica B | Replica C | Client |
| --- | --- | --- | --- | --- |
| 1 | `x = 1` (v1) | `x = 1` (v1) | `x = 1` (v1) | — |
| 2 | Receives `x = 2` (v2), acks | Receives v2, acks | Unreachable: misses v2 | Write succeeds: 2 acks |
| 3 | v2 | v2 | v1 | Read asks all three; gets B (v2) and C (v1) first |
| 4 | | | | Keeps v2, the higher version |

The read touched C, which was stale, and still returned the new value, because the two replicas it heard from couldn't both have missed the write.

---

## 2. Why the Overlap Works

The write reached $W$ replicas; the read heard from $R$. If

$$W + R > N$$

the two sets must share at least one replica, and that replica has the latest acknowledged write. With $N = 3$, $W = 2$, $R = 2$: any 2 of 3 overlap any other 2 of 3. Setting $W = 1, R = 1$ makes both operations fast but gives no overlap; $W = 3, R = 1$ makes reads cheap and writes fail whenever any replica is down.

### Repairing Stale Replicas

Replica C stays at v1 until something fixes it:

| Mechanism | When | How |
| --- | --- | --- |
| **Read repair** | During a read that sees mismatched versions | The reader writes the newest value back to the stale replicas |
| **Anti-entropy** | Continuously, in the background | Replicas compare **Merkle trees**: hash trees over key ranges, where comparing root hashes, then only differing subtrees, finds the few divergent keys without shipping all data |

Read repair fixes keys people read; anti-entropy is the only thing that fixes keys nobody reads.

---

## 3. Where $W + R > N$ Still Returns Stale Data

The overlap argument assumes a lot. Four ordinary situations break it:

**Sloppy quorums and hinted handoff.** Replicas A and B are unreachable during a write, so the coordinator writes to two *other* nodes, D and E, which hold the data as a "hint" until A and B return. The write gets its two acks and stays available. But a read that reaches A, B, or C (the key's home replicas) finds no copy of the new value until the hints are handed back. Overlap on the home set is gone.

**Concurrent writes.** Two clients write `x` at the same moment; replicas receive them in different orders. With last-write-wins by timestamp, one write is silently discarded.

**A "failed" write that partly succeeded.** A write reaches only replica A, so the client gets an error after receiving 1 of the 2 required acks. Nothing rolls A back. A later read that includes A may return the write the client was told had failed.

**A read concurrent with a write.** The write has reached A but not yet B or C:

| Time | Replicas holding v2 | Reader 1 (asks A, C) | Reader 2 (asks B, C) |
| --- | --- | --- | --- |
| t1 | A | Gets v2 | — |
| t2 | A | — | Gets v1, v1 |

Reader 2 started *after* reader 1 finished and saw an *older* value. Two reads in sequence went new, then old. Preventing that requires the reader to finish read repair, writing v2 to a quorum, before returning v2 at all.

So leaderless quorums give **eventual consistency with good odds of freshness**, not linearizability, even with $W + R > N$.

---

## 4. Consistency Models

A **consistency model** is a precise statement of which values a read may return. Trace a register `x`, initially 0. Client A writes 1; client B and client C read around the same time:

```mermaid
sequenceDiagram
    participant A as Client A
    participant S as Store
    participant B as Client B
    participant C as Client C
    A->>S: write x = 1 (starts t1)
    B->>S: read x (starts t2, ends t3)
    S-->>B: 1
    S-->>A: write ok (ends t4)
    C->>S: read x (starts t5, after t3)
    S-->>C: ?
```

B's read returned 1 before A's write even finished; that's allowed, because the write took effect at some instant between its start and end. The question is what C may return, starting after B already saw 1:

| Model | C may return | Rule |
| --- | --- | --- |
| **Linearizability** | Only 1 | Each operation takes effect at one instant between its start and end; once any client has read 1, every read that starts later must see 1 or newer |
| **Sequential consistency** | 0 or 1, as long as every client sees operations in one agreed order | One global order exists, but it needn't match real time |
| **Causal consistency** | 0 or 1, unless C has seen something caused by the write | Causally related operations appear in order to everyone; concurrent ones may appear in any order |
| **Eventual consistency** | 0 or 1 | No bound while writes continue; replicas converge once writes stop |

```mermaid
flowchart TB
    L["Linearizability: behaves like one copy, respects real time"]
    S["Sequential consistency: one global order, not tied to real time"]
    C["Causal consistency: cause before effect, everywhere"]
    RYW["Session guarantees: read-your-writes, monotonic reads"]
    E["Eventual consistency: converges after writes stop"]
    L --> S --> C --> RYW --> E
```

Each step down permits more histories, so it needs less coordination. **Causal consistency is the strongest model a system can provide while staying available during network partitions**: it orders only operations with a causal link, so concurrent writes on two sides of a partition can each proceed.

### Linearizability Is Not Serializability

The two words sound alike and are about different things:

| | Linearizability | Serializability |
| --- | --- | --- |
| About | One object at a time | Transactions over many objects |
| Promise | Real-time recency: a read sees the latest completed write | Isolation: the result equals some one-at-a-time order of transactions |
| Real time? | Yes | No: the serial order may differ from wall-clock order |

A store can be linearizable per key without supporting transactions (etcd, ZooKeeper), or serializable without being linearizable (serializable snapshot isolation reading from a slightly old snapshot). **Strict serializability** is both at once: transactions appear in a serial order that respects real time. Google Spanner provides it.

---

## 5. CAP

When a **network partition** splits a replicated store into two groups that can't communicate, a request arriving on the minority side forces a choice:

- **Consistency** (C, meaning linearizability): refuse the request, because answering might return stale data or accept a write the majority side will contradict.
- **Availability** (A): answer it anyway, from whatever this side has, and reconcile the divergence when the partition heals.

That choice is the **CAP theorem**. Partitions are not optional (switches fail, cables get cut, packets get dropped), so a distributed store doesn't get to pick "CA"; it only picks what to do when a partition happens. CAP also says nothing at all about behavior when the network is healthy, which is most of the time.

## 6. PACELC

**PACELC** adds that missing half:

- If **P**artition: choose **A**vailability or **C**onsistency.
- **E**lse, in normal operation: choose **L**atency or **C**onsistency.

The "else" trade-off is real every day. A linearizable write must wait for a quorum of replicas, and if those replicas are in other regions, every write pays a cross-region round trip even when nothing is broken.

| System | During a partition | Normal operation |
| --- | --- | --- |
| Raft-based stores: etcd, Spanner, HBase | PC: the minority side refuses | EC: wait for a quorum |
| Cassandra, Dynamo (default settings) | PA: sloppy quorums, local acks | EL: small quorums, low latency |
| MongoDB (majority writes, primary reads) | PC | EC, or EL if reads go to secondaries |

---

## 7. Choosing What a Read Promises

| Need | Model | Mechanism |
| --- | --- | --- |
| Locks, leader election, unique usernames, account balances | Linearizable | Consensus (Raft, Paxos); single leader with quorum reads |
| Multi-key transactions with real-time order | Strict serializable | Consensus per shard + two-phase commit + synchronized clocks (Spanner) |
| Comments, social feeds, collaborative edits | Causal | Version vectors, causal tokens, CRDTs |
| Shopping carts, counters, caches, view counts | Eventual | Leaderless quorums, read repair, anti-entropy |

Every row up the table costs more coordination, which means more latency always and less availability during partitions. A system can use several rows at once, choosing per operation rather than per database.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 6 ("Leaderless Replication," "Detecting Concurrent Writes"), chapter 10 ("Linearizability," "The Cost of Linearizability").
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 11 (replication and consistency: CAP, consistency models, quorums), chapter 12 (anti-entropy: read repair, hinted handoff, Merkle trees).
- DeCandia et al., ["Dynamo: Amazon's Highly Available Key-value Store"](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf), SOSP 2007.
- Daniel Abadi, ["Consistency Tradeoffs in Modern Distributed Database System Design"](https://www.cs.umd.edu/~abadi/papers/abadi-pacelc.pdf), IEEE Computer 2012 (PACELC).
- [Jepsen: Consistency Models](https://jepsen.io/consistency).

---

## Q&A

<!-- id: ds-quorum-condition -->
<details>
<summary>In leaderless replication with N replicas, what condition ensures read and write sets overlap?</summary>

`W + R > N`, guaranteeing at least one read responder saw the latest acknowledged write.
</details>

<!-- id: ds-quorum-read-repair-vs-antientropy p1 -->
<details>
<summary>Read repair vs. anti-entropy in a leaderless store?</summary>

Read repair heals stale keys lazily on read; background anti-entropy syncs cold keys via Merkle trees.
</details>

<!-- id: ds-quorum-merkle p1 -->
<details>
<summary>How do Merkle trees let two replicas find divergent keys cheaply?</summary>

Compare root hashes, then descend only into subtrees whose hashes differ.
</details>

<!-- id: ds-quorum-sloppy p1 -->
<details>
<summary>What does a sloppy quorum with hinted handoff sacrifice for write availability?</summary>

Strict `W + R > N` overlap on home replicas, permitting stale reads until handoff finishes.
</details>

<!-- id: ds-quorum-not-linearizable p2 -->
<details>
<summary>Why can a failed leaderless write (1 of 3 replicas acked) break linearizability later?</summary>

Partial writes aren't rolled back, so a later read quorum can still return the "failed" write.
</details>

<!-- id: ds-quorum-concurrent-read-anomaly p2 -->
<details>
<summary>Under <code>W + R &gt; N</code>, how can two sequential reads see the new value then the old value?</summary>

Without synchronous read repair before returning, the second read can hit a lagging quorum.
</details>

<!-- id: ds-cons-linearizability -->
<details>
<summary>What single-object recency guarantee does linearizability enforce?</summary>

Operations appear atomic in real time; once anyone reads a write, all later reads see it.
</details>

<!-- id: ds-cons-sequential-vs-lin p1 -->
<details>
<summary>Sequential consistency vs. linearizability: what guarantee does sequential consistency drop?</summary>

Real-time ordering—nodes share one global order, but reads may lag behind wall time.
</details>

<!-- id: ds-cons-causal p2 -->
<details>
<summary>Why is causal consistency the strongest model achievable while staying available under partitions?</summary>

Orders causally linked operations everywhere while letting concurrent writes proceed without coordination.
</details>

<!-- id: ds-cons-eventual -->
<details>
<summary>What is the exact promise of eventual consistency?</summary>

If writes stop, replicas eventually converge—with zero staleness bound while writes continue.
</details>

<!-- id: ds-cons-lin-vs-serial -->
<details>
<summary>Linearizability vs. serializability: what is the orthogonal difference?</summary>

Linearizability enforces single-object real-time recency; serializability enforces multi-object transaction isolation in some serial order.
</details>

<!-- id: ds-cons-strict-serial p1 -->
<details>
<summary>What two guarantees combine into strict serializability (e.g., Spanner)?</summary>

Serializability plus linearizability: multi-object transactions match a serial order respecting real time.
</details>

<!-- id: ds-cap-meaning -->
<details>
<summary>During a network partition, what binary choice does the CAP theorem force?</summary>

Linearizability (reject minority requests) vs. availability (serve both sides with divergent state).
</details>

<!-- id: ds-cap-no-ca -->
<details>
<summary>Why is "CA" (without partition tolerance) impossible for a distributed store?</summary>

Real networks inevitably drop packets, so partitions happen whether a system tolerates them or not.
</details>

<!-- id: ds-pacelc p1 -->
<details>
<summary>What trade-off does PACELC add when there is NO network partition (E)?</summary>

Latency vs. consistency: waiting for remote quorum acks adds RTT delay even on healthy links.
</details>

<!-- id: ds-pacelc-classification p2 -->
<details>
<summary>How does PACELC classify etcd/Spanner vs. default Cassandra/Dynamo?</summary>

etcd and Spanner are PC/EC; default Cassandra and Dynamo are PA/EL.
</details>

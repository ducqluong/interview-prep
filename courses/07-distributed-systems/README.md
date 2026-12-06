# Distributed Systems

What changes when work runs on machines that fail independently and disagree about time: partial failure, clocks, and safe retries; replication and consistency models; Raft consensus in implementable detail; sharding and cross-shard transactions; replicated logs and stream processing; and teardowns of landmark distributed systems from GFS to Spanner.

## Supplemental Sources

- [Designing Data-Intensive Applications, 2nd edition](../../resources/books/ddia.pdf)
- [Database Internals](../../resources/books/database-internals.pdf), part II
- Papers: [Raft](https://raft.github.io/raft.pdf), [GFS](https://static.googleusercontent.com/media/research.google.com/en//archive/gfs-sosp2003.pdf), [Bigtable](https://static.googleusercontent.com/media/research.google.com/en//archive/bigtable-osdi06.pdf), [Amazon Dynamo](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf), [Spanner](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf)
- [MIT 6.5840](https://pdos.csail.mit.edu/6.824/)
- [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)
- [Amazon Builders' Library](https://aws.amazon.com/builders-library/)

## Modules

| # | Module | Lessons |
| --- | --- | --- |
| 01 | Distributed basics, clocks, and RPCs | 1. [Partial failure, failure models, and clocks](01-distributed-basics-clocks-and-rpcs/01-partial-failure-models-and-clocks.md)<br>2. [Retries, idempotency, and fencing](01-distributed-basics-clocks-and-rpcs/02-retries-idempotency-and-fencing.md) |
| 02 | Replication, quorums, and consistency | 1. [Leader replication and failover](02-replication-quorums-and-consistency/01-leader-replication-and-failover.md)<br>2. [Leaderless quorums and consistency models](02-replication-quorums-and-consistency/02-leaderless-quorums-and-consistency-models.md) |
| 03 | Consensus and coordination | 1. [Raft: leader election and log replication](03-consensus-and-coordination/01-raft-leader-election-and-replication.md)<br>2. [Raft safety, log compaction, linearizable reads, and coordination](03-consensus-and-coordination/02-raft-safety-compaction-and-coordination.md) |
| 04 | Partitioning and distributed transactions | 1. [Sharding, rebalancing, and hot keys](04-partitioning-and-distributed-transactions/01-sharding-rebalancing-and-hot-keys.md)<br>2. [Distributed transactions, sagas, and the outbox](04-partitioning-and-distributed-transactions/02-distributed-transactions-sagas-and-outbox.md) |
| 05 | Replicated logs and streams | 1. [Kafka and replicated logs](05-replicated-logs-and-streams/01-kafka-and-replicated-logs.md)<br>2. [Stream processing and delivery semantics](05-replicated-logs-and-streams/02-stream-processing-and-delivery-semantics.md) |
| 06 | Canonical system teardowns | 1. [Classic infrastructure teardowns](06-canonical-system-teardowns/01-classic-infra-teardowns.md) |

## Core Concepts

<span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> core · <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> production/interview fluency · <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> specialized/advanced.

### 1. Partial Failure, Models & Clocks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Partial failure & the four indistinguishable timeout causes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> RPC stubs/skeletons and why RPCs aren't local calls
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Crash-stop vs. crash-recovery vs. Byzantine faults
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Synchronous vs. asynchronous vs. partially synchronous timing
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Safety vs. liveness
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> 2f + 1 vs. 3f + 1 fault tolerance
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Timeout-based failure detection trade-offs
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Wall-clock vs. monotonic clocks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Clock drift & why LWW loses writes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Lamport clocks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Vector clocks & detecting concurrency
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Hybrid logical clocks
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Snowflake IDs, UUIDv7, & Base62 codes

### 2. Retries, Idempotency & Fencing
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Exponential backoff with full jitter
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Retry amplification & retry budgets
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Retryable vs. non-retryable failures
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Deadline propagation
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Idempotency & at-least-once delivery
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Idempotency keys / `(client_id, seq_no)` stored atomically with state
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Leases, process pauses, & fencing tokens checked by storage

### 3. Replication
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Replication goals: fault tolerance, read scaling, latency
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Sync vs. async vs. semi-sync replication
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Read-your-writes, monotonic reads, consistent prefix reads
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Failover hazards: lost async writes, split brain, false failover
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> AZs vs. regions; active-passive vs. active-active
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> RPO vs. RTO
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Multi-leader conflicts & CRDTs

### 4. Quorums & Consistency Models
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Leaderless quorums & `W + R > N`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Read repair, anti-entropy, & Merkle trees
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Sloppy quorums & hinted handoff
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Why quorums still aren't linearizable
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Linearizability vs. sequential vs. causal vs. eventual consistency
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Linearizability vs. serializability; strict serializability
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> CAP
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> PACELC

### 5. Consensus & Raft
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Consensus properties & majority-quorum overlap
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Odd cluster sizes (2f + 1)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Replicated state machines
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Raft terms, roles, & persisted state (`currentTerm`, `votedFor`, `log[]`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `RequestVote` & the log up-to-date check
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Randomized election timeouts
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `AppendEntries` consistency check & conflict repair
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Log Matching Property; no truncation on matching entries
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Commit rule: current-term entries only (Figure 8) & leader no-op
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Snapshots & `InstallSnapshot`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Linearizable reads: ReadIndex vs. leader leases
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Client dedup table inside the state machine (and snapshots)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Paxos phases & Multi-Paxos
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> etcd / ZooKeeper primitives: CAS, leases, watches, revisions

### 6. Sharding & Distributed Transactions
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Range vs. hash vs. compound partition keys
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `mod N` rebalancing cost
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Fixed partitions, dynamic splitting, consistent hashing with vnodes
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Request routing patterns
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Hot keys: caching reads & salting writes
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Local vs. global secondary indexes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Two-phase commit & the in-doubt blocking window
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> 2PC over Paxos groups (Spanner)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Sagas, compensations, & lost isolation
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Choreography vs. orchestration
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> No external calls inside DB transactions
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Dual writes, transactional outbox, & CDC
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Reconciliation against external systems

### 7. Logs & Streams
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Work queues vs. pub/sub vs. durable logs
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Kafka partitions, offsets, & per-partition ordering
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Consumer groups & partition-count parallelism cap
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Consumer lag & poison pills / DLQs
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> ISR, high watermark, `acks`, & `min.insync.replicas`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Log compaction
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> At-most-once vs. at-least-once vs. effectively-once
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Idempotent producers & Kafka transactions
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Event time vs. processing time
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Tumbling, hopping, & session windows
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Watermarks & late events
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Barrier checkpoints (Chandy–Lamport)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Batch shuffles, skew, & Spark vs. MapReduce

### 8. System Teardowns
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Five-question system dissection
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> GFS, Bigtable, Dynamo, Spanner (TrueTime commit-wait), Chubby, Memcache

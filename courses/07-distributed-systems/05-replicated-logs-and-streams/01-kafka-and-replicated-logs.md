# Kafka and Replicated Logs

A database stores the current state; a log stores the ordered history of every event that produced it. Keeping that history durably, split into partitions and replicated across brokers, lets many independent consumers read the same events at their own pace and replay them whenever they need to. This lesson starts from why queues aren't enough, then builds Kafka's storage, ordering, consumer groups, and replication, down to the setting that decides whether an acknowledged write can still be lost.

---

## 1. Three Consumers, One Stream of Orders

Every order placed must reach three systems:

| Consumer | Needs | Speed |
| --- | --- | --- |
| Billing | Every order, exactly in order per customer | Keeps up in real time |
| Search indexer | Every order, to update the product index | Falls 10 minutes behind during reindexing |
| Analytics | Every order since last month, again, after fixing a bug in its pipeline | Batch: reads a month of history in an hour |

A traditional work queue deletes each message once one consumer acknowledges it, so billing would consume orders and search would never see them. Even with one queue per consumer, analytics' replay is impossible: last month's messages are gone. What these consumers need is a stored history that each reads independently.

---

## 2. Queues, Pub/Sub, and Logs

| Pattern | Message lifetime | Fan-out to multiple apps | Ordering and replay | Examples |
| --- | --- | --- | --- | --- |
| **Work queue** | Deleted when one worker acknowledges it | No: competing workers split the messages | No replay; redelivery after a failure breaks order | RabbitMQ, SQS |
| **Ephemeral pub/sub** | Dropped at once if no subscriber is listening | Yes | No replay; a slow subscriber loses messages | Redis Pub/Sub |
| **Durable log** | Kept on disk for a retention window (days, or forever) | Yes: each consumer group tracks its own position | Strict order per partition; replay from any position | Kafka, Redpanda, Pulsar |

A durable log separates **storing** events from **consuming** them. Analytics can fix its bug, reset its position to a month ago, and reprocess everything, without the producers resending anything or the other consumers noticing.

---

## 3. Topics, Partitions, and Offsets

A Kafka **topic** is a named stream, split into $P$ **partitions**. Each partition is an append-only sequence of records; each record's position in it is its **offset**: 0, 1, 2, and so on, never reused.

```mermaid
flowchart LR
    P["Producer: hash(key) picks partition"] --> P0["Partition 0: offsets 0 1 2 3 4"]
    P --> P1["Partition 1: offsets 0 1 2 3"]
    P0 --> C1["Billing consumer A: next offset 3"]
    P1 --> C2["Billing consumer B: next offset 2"]
    P0 -.-> A1["Analytics consumer: next offset 0"]
    P1 -.-> A1
```

On disk, a partition is a directory of **segment files**, each holding a contiguous run of offsets (say 1 GB of records), plus a small index from offsets to byte positions. New records append to the active segment; retention deletes or compacts whole old segments.

### Why It Is Fast

- **Sequential I/O.** Brokers only append to the active segment, the cheapest write pattern on any device.
- **The page cache.** Recently written segments sit in the operating system's page cache, so consumers that are nearly caught up read from RAM.
- **Zero-copy reads.** A broker sends segment bytes to a consumer's socket with `sendfile`, which moves them from the page cache to the network card without copying them through the broker process.

A single broker sustains gigabytes per second this way, persisting every record, without a large in-process cache.

### Ordering Is Per Partition

Kafka guarantees order **within one partition only**. Records in partition 0 and partition 1 have no defined relative order. To keep all of one customer's orders in sequence, use the customer ID as the record **key**: the producer hashes the key to pick the partition, so every event for that customer lands in the same partition, in the order produced.

---

## 4. Consumer Groups

A **consumer group** is a set of consumers sharing the work of reading a topic. Within one group, **each partition is owned by at most one consumer at a time**, which is what keeps per-partition order intact.

A topic with 4 partitions:

| Group members | Assignment | Notes |
| --- | --- | --- |
| 1 consumer | C1: P0, P1, P2, P3 | One consumer does everything |
| 3 consumers | C1: P0, P1; C2: P2; C3: P3 | Work split three ways |
| C2 crashes | Rebalance: C1: P0, P1; C3: P2, P3 | Its partitions move to survivors |
| 6 consumers | Four get one partition each; **two sit idle** | Parallelism is capped at the partition count |

Adding consumers scales a group only up to $P$. Partition count therefore sets the maximum parallelism of every consumer group, and is chosen with growth in mind.

Different groups are completely independent. Billing, search, and analytics each run their own group, each with its own offsets, reading the same partitions at different positions.

### Committed Offsets

Each consumer periodically **commits** the offset it has processed up to, to an internal topic named `__consumer_offsets`. After a crash or rebalance, the partition's new owner resumes from the last committed offset. When that commit happens, relative to processing, decides whether messages can be lost or duplicated.

### Lag and Poison Pills

**Consumer lag** is how far behind a group is:

$$\text{lag} = \text{latest offset in the partition} - \text{group's committed offset}$$

Growing lag means consumers can't keep up: scale the group up to the partition count, batch writes to the sink, or shed non-critical work.

A **poison pill** is one malformed record that crashes the consumer every time it is processed. The consumer restarts, resumes from the same committed offset, crashes again, and the partition stops moving forever. The fix is to catch errors that retrying can't fix (deserialization failures, validation errors), write the record to a **dead-letter queue** for later inspection, and commit past it.

---

## 5. Replication and the In-Sync Set

Each partition is replicated on several brokers: one **leader**, which handles all reads and writes for the partition, and **followers**, which fetch from it. Followers that are fully caught up form the **in-sync replica set** (ISR). A follower that falls too far behind is removed from the ISR until it catches up.

The leader tracks a **high watermark**: the highest offset copied to every ISR member. Consumers can read only up to the high watermark, so they never see a record that might vanish if the leader fails.

### `acks`: When Is a Write Acknowledged?

The producer chooses, per write, how much replication to wait for:

| Setting | Leader acknowledges | What can still lose an acknowledged write |
| --- | --- | --- |
| `acks=0` | Never: the producer doesn't wait | Anything: a dropped packet, a broker crash |
| `acks=1` | After the leader appends it | The leader dying before any follower copies the record |
| `acks=all` | After every ISR member appends it | Only losing every ISR member at once |

`acks=all` has a trap: if the ISR has shrunk to just the leader, "every ISR member" means one broker. **`min.insync.replicas`** closes it. With `min.insync.replicas=2`, the leader **rejects** writes whenever the ISR has fewer than 2 members, so every acknowledged write is on at least 2 brokers. A common production setting is 3 replicas, `acks=all`, `min.insync.replicas=2`: it survives one broker failure without losing data or stopping writes, and refuses writes rather than accept unreplicated ones if a second fails.

Trace a leader crash:

| Offset | Leader | Follower F1 (in ISR) | Follower F2 (in ISR) | Acknowledged with `acks=all`? |
| --- | --- | --- | --- | --- |
| 10 | ✓ | ✓ | ✓ | Yes |
| 11 | ✓ | ✓ | — | Not yet |

The leader crashes. F1 becomes leader; offset 11 was never acknowledged, so dropping it breaks no promise. With `acks=1`, offset 11 would have been acknowledged as soon as the leader appended it, and F2 becoming leader would have lost it.

---

## 6. Log Compaction

Time-based retention deletes segments older than, say, 7 days. A **compacted** topic keeps, for every key, at least the **latest** value, and discards older values for the same key:

| Before compaction | After compaction |
| --- | --- |
| `user:7 → {plan: free}` | |
| `user:9 → {plan: pro}` | `user:9 → {plan: pro}` |
| `user:7 → {plan: pro}` | `user:7 → {plan: pro}` |

The topic becomes a changelog: replaying it from offset 0 rebuilds the current value of every key, the way a database's state is rebuilt from its log. Stream processors use compacted topics to back up their local state; services use them to distribute configuration and reference data. A key is deleted by writing a record with a null value, a tombstone, which compaction eventually removes too.

---

## 7. The Log, End to End

```mermaid
flowchart LR
    prod["Producer: key = customer_id, acks=all"] --> leader["Partition leader: append to segment"]
    leader --> f1["Follower in ISR"]
    leader --> f2["Follower in ISR"]
    leader -->|"reads up to high watermark, sendfile"| g1["Group: billing"]
    leader --> g2["Group: search"]
    leader --> g3["Group: analytics, replaying from a month ago"]
    g1 --> off["Committed offsets in __consumer_offsets"]
    g1 -.->|"poison pill"| dlq["Dead-letter queue"]
```

A durable, partitioned log gives each consumer the whole history at its own pace, ordered within each partition. Partition count caps consumer parallelism, the record key decides which events stay in order, and `acks=all` with `min.insync.replicas` decides whether "acknowledged" really means "survives a broker failure."

---

## Further Reading

- Kreps, Narkhede, and Rao, ["Kafka: a Distributed Messaging System for Log Processing"](https://www.microsoft.com/en-us/research/wp-content/uploads/2017/09/Kafka.pdf), NetDB 2011.
- Jay Kreps, ["The Log: What every software engineer should know about real-time data's unifying abstraction"](https://engineering.linkedin.com/distributed-systems/log-what-every-software-engineer-should-know-about-real-time-datas-unifying).
- [Apache Kafka documentation: design](https://kafka.apache.org/documentation/#design) (persistence, replication, log compaction).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 5 ("Event-Driven Architectures"), chapter 12 (stream processing: message brokers, log-based message brokers).

---

## Q&A

<!-- id: ds-log-queue-vs-log -->
<details>
<summary>Work queue (SQS/RabbitMQ) vs. durable log (Kafka): what happens after a consumer acks a message?</summary>

Work queues delete it immediately; durable logs retain it on disk so any group can replay.
</details>

<!-- id: ds-log-ephemeral-pubsub p1 -->
<details>
<summary>What happens in ephemeral pub/sub (e.g., Redis Pub/Sub) if no subscriber is listening?</summary>

Messages are dropped immediately with zero durability or replay.
</details>

<!-- id: ds-log-kafka-fast-io -->
<details>
<summary>How does Kafka achieve gigabytes/sec while persisting every message to disk?</summary>

Sequential append-only segment writes plus zero-copy `sendfile` reads straight from the OS page cache.
</details>

<!-- id: ds-log-kafka-ordering -->
<details>
<summary>What is the exact scope of message ordering in Kafka?</summary>

Strict total order holds only within a single partition, never across partitions.
</details>

<!-- id: ds-log-partition-key -->
<details>
<summary>How do you guarantee all Kafka events for one <code>account_id</code> are consumed in order?</summary>

Use `account_id` as the partition key so every event hashes to the same partition.
</details>

<!-- id: ds-log-consumer-group-cap -->
<details>
<summary>A Kafka topic has 8 partitions and a consumer group has 12 consumers—what do the extra 4 do?</summary>

Sit idle; each partition is owned by at most one consumer per group.
</details>

<!-- id: ds-log-multi-group-fanout -->
<details>
<summary>How do multiple independent teams consume the same Kafka topic without interfering?</summary>

Each team runs its own consumer group tracking independent offsets in `__consumer_offsets`.
</details>

<!-- id: ds-log-consumer-lag p1 -->
<details>
<summary>What formula defines Kafka consumer lag?</summary>

Latest produced partition offset minus the consumer group's last committed offset.
</details>

<!-- id: ds-log-poison-pill p1 -->
<details>
<summary>How do you stop one malformed poison-pill message from stalling a Kafka partition forever?</summary>

Route unrecoverable validation/deserialization errors to a Dead-Letter Queue (DLQ) and advance the offset.
</details>

<!-- id: ds-log-high-watermark p1 -->
<details>
<summary>Why can a Kafka consumer read only up to the partition's high watermark?</summary>

Records beyond it aren't on every in-sync replica yet and could vanish on failover.
</details>

<!-- id: ds-log-acks-0-vs-1 p1 -->
<details>
<summary>With Kafka <code>acks=1</code>, what failure still loses an acknowledged write?</summary>

The partition leader crashes before followers copy the record from its page cache.
</details>

<!-- id: ds-log-isr-acks p1 -->
<details>
<summary>What do Kafka <code>acks=all</code> + <code>min.insync.replicas=2</code> guarantee on every acked write?</summary>

Appended on at least 2 in-sync replicas, surviving a single broker crash without data loss.
</details>

<!-- id: ds-log-isr-unavail p2 -->
<details>
<summary>With <code>acks=all</code> and <code>min.insync.replicas=2</code>, what happens if ISR shrinks to 1 broker?</summary>

The broker rejects new writes rather than acknowledging un-replicated records.
</details>

<!-- id: ds-log-compaction p2 -->
<details>
<summary>What does Kafka log compaction keep instead of expiring segments by age?</summary>

At least the latest value per distinct key, turning the log into a replayable KV snapshot.
</details>

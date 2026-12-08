# Stream Processing and Delivery Semantics

A stream processor reads events continuously and keeps results up to date: counts per minute, running totals, joins between streams. Two questions decide whether those results are right. How many times does each event take effect when machines crash and retry? And which window does an event belong to when it arrives late? This lesson answers both, then covers how stateful processors recover in seconds and how batch jobs process bounded data with the same ideas.

---

## 1. An Event From the Subway

A phone records a purchase at 11:59:40, then enters a subway tunnel with no signal. It uploads the event at 12:04:10. A stream job counts purchases per minute:

| Clock used | Window the event lands in | Result |
| --- | --- | --- |
| When the phone recorded it (11:59:40) | 11:59–12:00 | Correct, but that window may already have been reported |
| When the processor received it (12:04:10) | 12:04–12:05 | Reported promptly, and wrong: the purchase didn't happen at 12:04 |

There's a second danger in the same job. If the worker counts the event, then crashes before recording that it did, the restarted worker counts it again. Each problem has a precise vocabulary and a precise fix. Start with the crash.

---

## 2. At-Most-Once, At-Least-Once, Effectively-Once

A consumer reads a record, processes it, and commits its offset. The order of the last two steps decides what a crash does:

| Order | Crash between the two steps | Delivery semantic |
| --- | --- | --- |
| Commit offset, then process | The record is marked done but was never processed: **lost** | At-most-once |
| Process, then commit offset | The record was processed but isn't marked done: **processed again** after restart | At-least-once |

Trace at-least-once:

| Step | Consumer | Committed offset | Effect in sink |
| --- | --- | --- | --- |
| 1 | Reads offset 41: "+$20 to account 7" | 40 | — |
| 2 | Applies it | 40 | balance +20 |
| 3 | Crashes before committing 41 | 40 | — |
| 4 | Restarts at 41, applies it again | 41 | balance +40 |

No record is ever lost, and some are applied twice. True "exactly once over the network" is impossible, because an acknowledgment can always be lost. What systems achieve is **effectively-once**: at-least-once delivery combined with processing that makes duplicates harmless.

### Idempotent Producers

The first source of duplicates is the producer. It sends a record, the acknowledgment is lost, and it retries, so the broker appends the record twice. Kafka's **idempotent producer** fixes this: the broker assigns each producer an ID (`PID`), the producer numbers its records per partition, and the broker remembers the last sequence number it appended from each `PID`. A retry carrying an already-appended sequence number is acknowledged and dropped.

### Transactions for Read-Process-Write

A Kafka-to-Kafka job reads from input topics and writes to output topics. Kafka **transactions** let it commit, as one atomic unit, both its output records and its input consumer offsets. A crash either commits both or neither: the output can't be duplicated by reprocessing, because the offsets that would cause reprocessing advance in the same commit. Downstream consumers reading with `isolation.level=read_committed` never see records from aborted transactions.

### External Sinks

Writing to a database outside Kafka needs one of two approaches:

- **Store the offset with the output.** Write the result and the consumer offset in the **same database transaction**. On restart, read the offset from the database, not from Kafka, and resume there. In the trace above, steps 2 and 3 become one commit.
- **Make the write idempotent.** Key each write by a unique event ID (`INSERT ... ON CONFLICT (event_id) DO NOTHING`), so applying a record twice changes nothing the second time.

---

## 3. Event Time and Processing Time

| Clock | Meaning | Strength | Weakness |
| --- | --- | --- | --- |
| **Event time** | The timestamp in the event, set where it happened | Correct windows; replaying history gives the same results | Events arrive out of order and late |
| **Processing time** | The processor's wall clock when it reads the event | Simple, lowest latency | Wrong under any delay, and badly wrong on replay |

Replay exposes processing time. A job restarts after an hour-long outage and consumes the hour of backlog in two minutes. With processing-time windows, an hour of purchases lands in the current two-minute windows, showing a huge spike that never happened, followed by an hour with nothing. Event-time windows put each event back where it belongs.

### Windows

| Window | Shape | Example |
| --- | --- | --- |
| **Tumbling** | Fixed size, no overlap: every event in exactly one window | Purchases per minute: 12:00–12:01, 12:01–12:02 |
| **Hopping** (sliding) | Fixed size, overlapping: each window starts every hop | 5-minute average, updated every minute |
| **Session** | Groups a key's events separated by less than a gap; closes after the gap of inactivity | One user's browsing session, ending after 30 minutes idle |

---

## 4. Watermarks

With event time, when can the 11:59–12:00 window be reported? Waiting forever for stragglers means never reporting. A **watermark** $W(t)$ is the processor's assertion: "no more events with event time earlier than $t$ are expected." When the watermark passes the end of a window, the window closes and its result is emitted.

Watermarks are usually derived from observed event times, for example "the largest event time seen, minus 2 minutes." Trace windows of one minute with that 2-minute allowance:

| Arrives (processing time) | Event time | Max event time seen | Watermark | Action |
| --- | --- | --- | --- | --- |
| 12:00:05 | 11:59:50 | 11:59:50 | 11:57:50 | Add to 11:59 window |
| 12:01:30 | 12:01:20 | 12:01:20 | 11:59:20 | Add to 12:01 window |
| 12:02:10 | 12:02:05 | 12:02:05 | 12:00:05 | Watermark passed 12:00: **emit the 11:59 window** |
| 12:04:10 | 11:59:40 (the subway phone) | 12:02:05 | 12:00:05 | **Late**: its window already closed |

The watermark's slack is a direct trade:

| Watermark | Latency | Late events |
| --- | --- | --- |
| Tight (small allowance) | Results emitted soon | More events miss their window |
| Loose (large allowance) | Results delayed; more open windows held in memory | Fewer events miss their window |

### Late Events

An event behind the watermark is handled by policy:

- **Drop it**, when approximate results are fine.
- **Route it to a side output**, a separate stream for late data that a batch job can fold in later.
- **Emit an update**: re-open the window, recompute, and publish a corrected result (or a retraction of the old one), which downstream consumers must be able to handle.

---

## 5. State and Checkpoints

Windowed counts, joins, and deduplication tables are **state** held by stream workers, often in an embedded RocksDB instance on local disk. If a worker crashes and its state is lost, rebuilding it by replaying days of input takes hours.

Engines such as Apache Flink take periodic, consistent **distributed checkpoints** with the Chandy–Lamport idea of **barriers**:

1. A coordinator injects a numbered **checkpoint barrier** into every input partition, between two records.
2. An operator that has received barrier $n$ on **all** of its inputs snapshots its local state, together with the input offsets the barrier marks, to durable object storage, then forwards barrier $n$ downstream.
3. An operator with several inputs holds back records from inputs whose barrier has already arrived, until the barrier arrives on the others, so its snapshot contains exactly the records before the barrier on every input.

```mermaid
flowchart LR
    k0["Partition 0: ... r8 | barrier 7 | r9 ..."] --> op["Operator: snapshot state when barrier 7 seen on all inputs"]
    k1["Partition 1: ... r4 | barrier 7 | r5 ..."] --> op
    op -->|"state + offsets for checkpoint 7"| s3["Object storage"]
    op -->|"forward barrier 7"| sink["Downstream operators"]
```

On a crash, every operator restores checkpoint 7's state from object storage and every source rewinds to checkpoint 7's offsets. Recovery takes seconds, and the whole pipeline's state is consistent: every record before the barriers is reflected exactly once in the restored state. Combined with a transactional sink that commits on checkpoint completion, this gives effectively-once results end to end.

---

## 6. Batch Processing and Shuffles

**Batch processing** (MapReduce, Spark) runs finite jobs over **bounded** inputs, such as yesterday's Parquet files on S3, producing derived tables, training datasets, or reconciliation reports. Stream processing runs continuously over **unbounded** logs. The two share most ideas; batch can simply rerun from scratch when anything fails.

A batch job counting purchases per product:

1. **Map**: each worker reads its share of input files in parallel and emits `(product_id, 1)` pairs.
2. **Shuffle**: pairs are **repartitioned by key** across the network, so every pair for the same `product_id` reaches the same reducer. Intermediate data often spills to local disk.
3. **Reduce**: each reducer sums the values for its keys.

The shuffle usually dominates the runtime: every record crosses the network and may hit disk twice. And **key skew** makes it worse. If one product accounts for 30% of purchases, one reducer receives 30% of all data, and the whole stage waits for that single straggler. Fixes mirror hot-key salting: split the hot key into sub-keys, reduce partially, then combine.

**Spark** beats classic Hadoop MapReduce on multi-stage jobs mainly because it keeps intermediate partitions in memory between stages, where MapReduce writes every stage's output back to HDFS or S3 before the next stage reads it.

---

## 7. Correct Results, Assembled

```mermaid
flowchart TB
    src["Kafka source: idempotent producer"] --> proc["Stream processor: event-time windows"]
    proc --> wm["Watermark closes windows; late events dropped, side-output, or updated"]
    proc --> state["Local RocksDB state"]
    state --> ck["Barrier checkpoints: state + offsets to S3"]
    proc --> sink{"Sink"}
    sink -->|"Kafka"| tx["Transaction: output + offsets together"]
    sink -->|"database"| db["Offset in same DB transaction, or idempotent upsert by event ID"]
```

Effectively-once is never one feature; it's at-least-once delivery plus a mechanism at each boundary that makes the duplicates disappear. Correct windows likewise need the event's own timestamp, a watermark that trades latency for completeness, and an explicit decision about what happens to the events that still arrive too late.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 12 ("Reasoning About Time," "Stream Joins," "Fault Tolerance"), chapter 11 ("MapReduce," "Dataflow Engines," "Shuffling Data"), chapter 8 ("Exactly-Once Message Processing Revisited").
- Tyler Akidau, ["Streaming 101"](https://www.oreilly.com/radar/the-world-beyond-batch-streaming-101/) and ["Streaming 102"](https://www.oreilly.com/radar/the-world-beyond-batch-streaming-102/) (event time, windows, watermarks).
- Carbone et al., ["Lightweight Asynchronous Snapshots for Distributed Dataflows"](https://arxiv.org/abs/1506.08603) (Flink's barrier checkpoints).
- [Apache Kafka: exactly-once semantics and transactions](https://kafka.apache.org/documentation/#semantics).

---

## Q&A

<!-- id: ds-log-at-most-vs-at-least -->
<details>
<summary>Commit offset before vs. after processing: which delivery semantic does each produce?</summary>

Before processing gives at-most-once (crash loses); after processing gives at-least-once (crash duplicates).
</details>

<!-- id: ds-log-idempotent-producer p1 -->
<details>
<summary>How does Kafka's idempotent producer prevent retried sends from writing duplicates?</summary>

Broker tracks `(PID, per-partition sequence number)` and silently drops already-appended retries.
</details>

<!-- id: ds-log-kafka-tx p1 -->
<details>
<summary>How does Kafka achieve effectively-once for internal read-process-write stream processors?</summary>

Kafka transactions atomically commit output records and the input consumer offset together.
</details>

<!-- id: ds-log-effectively-once p1 -->
<details>
<summary>How do you achieve effectively-once processing when writing Kafka events to an external DB?</summary>

Commit the DB write and offset in one local transaction, or dedupe idempotently by event ID.
</details>

<!-- id: ds-stream-event-vs-proc-time p1 -->
<details>
<summary>Why do processing-time windows break when replaying an hour-old Kafka backlog?</summary>

All backlogged events pile into the current wall-clock window instead of when they occurred.
</details>

<!-- id: ds-stream-window-types p1 -->
<details>
<summary>Tumbling vs. hopping vs. session windows: what defines each?</summary>

Fixed non-overlapping; fixed overlapping by hop; per-key activity ending after an idle gap.
</details>

<!-- id: ds-stream-watermark p1 -->
<details>
<summary>What does a watermark <code>W(t)</code> assert in an event-time stream processor?</summary>

No more events earlier than `t` are expected, signaling windows before `t` can close.
</details>

<!-- id: ds-stream-watermark-tradeoff p2 -->
<details>
<summary>Tight watermark vs. loose watermark: what is the core trade-off?</summary>

Tight lowers latency with more late events; loose catches stragglers but delays output and buffers state.
</details>

<!-- id: ds-stream-late-events p2 -->
<details>
<summary>What are the three standard policies for an event arriving after its window watermark?</summary>

Drop it, route it to a side output, or emit an updated/retracted window result.
</details>

<!-- id: ds-stream-local-state-why p2 -->
<details>
<summary>Why do stateful stream engines combine local RocksDB state with periodic checkpoints?</summary>

Replaying days of Kafka after a worker crash would take hours instead of seconds.
</details>

<!-- id: ds-stream-checkpoint-barriers p2 -->
<details>
<summary>How do Chandy-Lamport checkpoint barriers snapshot a distributed stream pipeline consistently?</summary>

Operators snapshot local state and input offsets to object storage once barriers reach all inputs.
</details>

<!-- id: ds-batch-vs-stream -->
<details>
<summary>Batch processing vs. stream processing: what is the core input difference?</summary>

Batch runs finite jobs over bounded datasets; streaming runs continuously over unbounded event logs.
</details>

<!-- id: ds-batch-shuffle p1 -->
<details>
<summary>Why does the shuffle stage usually dominate MapReduce and Spark runtime?</summary>

Repartitioning keys across the network spills to disk and stalls behind skewed hot-key stragglers.
</details>

<!-- id: ds-batch-spark-vs-mr p1 -->
<details>
<summary>How does Spark speed up multi-stage batch jobs over Hadoop MapReduce?</summary>

Keeps intermediate partitions in RAM instead of writing every stage back to HDFS or S3.
</details>

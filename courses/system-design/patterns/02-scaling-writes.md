# Scaling Writes

Reads can be copied; writes can't. Every write must land durably in exactly one authoritative place, so scaling writes means splitting where that place is, smoothing bursts so they don't arrive faster than storage can absorb them, and refusing to let one popular key funnel everything into one row.

## 1. When You Spot This Pattern

- Sustained writes beyond one primary: metrics (1M points/s), ad clicks, IoT telemetry, chat messages.
- Bursts many times the average: flash sales, live events, the top of every hour.
- One key written by everyone: a like counter on a viral post, a global quota, a platform-fee account.
- Data growth to tens or hundreds of TB, beyond one machine's disk.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Clients"] --> API["Ingest API"]
    API --> DB[("PostgreSQL primary")]
```

Each event is one `INSERT`. A relational primary pays for every write three ways: a WAL append and `fsync` at commit, an update to every index (random page writes into B-trees), and a row lock for updates. That caps a well-tuned primary around 10–20k simple writes/s.

| Load | Writes/s | Primary (~20k/s) |
| --- | --- | --- |
| Normal day | 15,000 | 75% busy |
| Live event spike | 100,000 | 5× over: requests queue, time out, clients retry |
| One viral post's likes | 50,000 updates to **one row** | Every update waits on the same row lock: ~1–2k/s maximum |

Two different limits appear: total write throughput, and the single-row lock, which no amount of hardware fixes.

## 3. Step-by-Step Evolution

### 3.1 Absorb Bursts With a Log

Put a durable, append-only log (Kafka) between the API and the database. The API's only job is to append the event and acknowledge; consumers read the log and write to storage at the rate storage can sustain.

Trace a 10-minute spike at 100,000 events/s against consumers that write 25,000/s:

| Time | Arriving | Written | Backlog in Kafka |
| --- | --- | --- | --- |
| 0–10 min | 100k/s | 25k/s | grows 75k/s → 45 M events after 10 min |
| After the spike | 15k/s | 25k/s | shrinks 10k/s → cleared in $45{,}000{,}000 / 10{,}000 = 4{,}500$ s ≈ 75 min |

Nothing was lost: the backlog sat durably on disk. The cost is delay, which the system measures as **consumer lag** (how far behind the newest event the consumers are). If 75 minutes of delay is too long, add consumers (up to the topic's partition count) or let consumers batch writes: one `INSERT` of 500 rows costs far less than 500 single-row inserts.

The API acknowledges once Kafka has the event on several brokers, so "accepted" means durable even though it isn't in the database yet. Consumers may see an event twice after a crash, so the database write must be idempotent: insert by a unique event ID and ignore duplicates.

### 3.2 Split a Hot Counter

50,000 likes/s on post 42 all update one row. Split the counter into $K$ **buckets**:

```sql
-- write: pick a random bucket 0..31
UPDATE like_counts SET n = n + 1 WHERE post_id = 42 AND bucket = floor(random() * 32);

-- read: sum the buckets
SELECT sum(n) FROM like_counts WHERE post_id = 42;
```

| $K$ | Writes per bucket row | Read cost |
| --- | --- | --- |
| 1 | 50,000/s on one lock | 1 row |
| 32 | ~1,560/s each | 32 rows |
| 32 + rollup | ~1,560/s each | 1 row: a job sums buckets every second into a cached total |

The trade is explicit: writes spread over $K$ locks; reads either sum $K$ rows or accept a total that is a second old. Even simpler at extreme rates: each app server counts in memory and adds its subtotal to the database once per second, turning 50,000 updates into one per server.

### 3.3 Shard by the Right Key

When total writes exceed one machine, split the data across shards by a **shard key**. The choice decides everything:

| Shard key | 100k writes/s across 10 shards | Problem |
| --- | --- | --- |
| `created_at` (time ranges) | All writes go to the shard holding "now" | One hot shard, nine idle |
| `user_id` hashed | ~10k/s per shard, evenly | Queries across users must ask every shard |
| `(tenant_id, bucket)` | Even, and a tenant's data stays together | A huge tenant still needs extra buckets |

Pick a key with many distinct values, even traffic, and present in most queries. To grow later without rehashing every key, create many **logical partitions** up front (say 1,024) and map them to physical machines; adding a machine moves whole partitions, and a key's partition never changes.

```mermaid
flowchart LR
    C["Clients"] --> API["Ingest API: validate, append, ack"]
    API --> K["Kafka: partitioned by key, durable buffer"]
    K --> W["Consumers: batch writes, dedupe by event ID"]
    W --> S1[("Shard 1")]
    W --> S2[("Shard 2")]
    W --> SN[("Shard N")]
    W --> AGG["Bucketed counters + per-second rollups"]
```

## 4. Decision Table: Choosing Between Approaches

| Technique | Fixes | Cost | Use when |
| --- | --- | --- | --- |
| Batching writes | Per-write overhead (fsync, round trips) | Small delay | Always, for high-rate ingestion |
| Log buffer (Kafka) | Bursts above storage capacity | Delay = consumer lag; idempotent consumers | Spikes exceed sustained capacity by >2× |
| Counter buckets / in-memory aggregation | One row written by everyone | Reads sum $K$ rows or lag ~1 s | One key exceeds ~1–2k writes/s |
| Sharding | Total throughput or size beyond one node | Cross-shard queries, rebalancing, operations | Sustained writes ≳ 20k/s or data ≳ a few TB |
| Write-optimized store (Cassandra, DynamoDB) | Write-heavy, key-addressed data | No joins or cross-key transactions | Access is always by a known key |

## 5. Hard Interviewer Follow-Ups

**"Is the event durable when the API returns 202?"** Only if the API waited for the log to replicate it (`acks=all` with at least two in-sync replicas). Acknowledging before that means a broker crash can lose events the client believes were accepted.

**"A consumer crashes after writing a batch but before recording its position."** On restart it rereads and rewrites the same batch. The database write must dedupe by event ID (`INSERT ... ON CONFLICT DO NOTHING`), or the counts double.

**"How many Kafka partitions?"** Enough for the parallelism you'll need at peak: if one consumer writes 5k/s and peak is 100k/s, at least 20, with headroom (say 64), because increasing partitions later changes which partition a key maps to and breaks per-key ordering.

**"The like count must be exact and instant."** Then reads sum all buckets at read time; the trade is $K$ row reads per view. Most products accept a count a second old and serve the cached rollup.

**"How do you add a shard without downtime?"** With logical partitions: copy partition files to the new machine while still writing to the old one, replay writes that happened during the copy, then switch the partition map so new writes go to the new owner.

**"Writes must also be readable right away."** The log adds delay before data reaches the database. For read-your-own-write, return the written object from the API response, or keep a small recent-writes cache the read path checks first.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #02 (rate limiter: [breakdown](../problems/02-rate-limiter.md)), #03 (ID generator), #06 (chat: [breakdown](../problems/10-chat-system.md)), #10 (leaderboard), #14 (metrics), #15 (ad-click aggregation).

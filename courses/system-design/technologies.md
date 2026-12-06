# Technologies

The default toolbelt for a whiteboard design. Each entry says how the technology works underneath, because that mechanism is what predicts both its limits and the way it fails. Numbers are order-of-magnitude planning figures for one well-provisioned node, not benchmarks.

---

## PostgreSQL (or MySQL)

**How it works.** Tables and indexes are B+ trees of 8 KB pages cached in a shared buffer pool. Every change is first appended to the write-ahead log (WAL) and `fsync`ed at commit, so durability costs one sequential write per commit, not one random write per page. Readers use MVCC snapshots (old row versions), so reads don't block writes; writers take row locks, so two updates to the same row serialize.

| | |
| --- | --- |
| **Practical numbers** | ~5k–20k simple writes/s on one primary; tens of thousands of indexed point reads/s; a few TB per node comfortably; read replicas lag by milliseconds to seconds |
| **Pick it when** | You need joins, multi-row transactions, unique constraints, or queries you can't predict. Most products start here |
| **Not when** | Writes exceed one primary and don't shard cleanly by one key; you need multi-region active-active writes; the data is huge append-only telemetry |
| **Classic failure modes** | **Connection exhaustion**: each connection is a backend process (~5–10 MB), so 5,000 app threads opening connections exhaust memory; put a pooler (PgBouncer) in front. **Hot-row lock contention**: every write to one row (a global counter) queues behind one lock. **Long transactions** block vacuum, so dead row versions pile up and tables bloat |

## DynamoDB / Cassandra

**How it works.** The partition key is hashed to pick a storage partition (a node, or a replicated group of nodes); within a partition, rows are sorted by the sort/clustering key. Writes go to a log plus an in-memory table that is flushed to sorted files (an LSM tree), which makes writes cheap and sequential. Each partition has its own throughput budget: in DynamoDB, roughly 1,000 write units and 3,000 read units per second per partition.

| | |
| --- | --- |
| **Practical numbers** | Scales horizontally to millions of ops/s; single-digit-ms reads by key; a single partition (one hot key) caps out at its own budget |
| **Pick it when** | Access is by a known partition key (`user_id`, `device_id`), writes are heavy, and single-partition operations suffice. Cassandra also for multi-region writes with tunable quorums |
| **Not when** | You need joins, cross-partition transactions, or ad hoc queries; your hottest key alone exceeds one partition's budget |
| **Classic failure modes** | **Hot partition**: one celebrity key throttles while the table sits mostly idle; salt the key. **Scatter queries**: anything not keyed by the partition key scans every partition. **Tombstone buildup** in Cassandra: heavy deletes make reads skip millions of delete markers until compaction |

## Redis

**How it works.** All data lives in RAM, and each instance executes commands on **one thread**, one command at a time, from an event loop. That single thread is why every command (`INCR`, `ZADD`) is atomic without locks, and why a server-side Lua script runs atomically too: no other client's command can run until the script finishes. The same property cuts the other way: one slow command blocks every client of that instance.

| | |
| --- | --- |
| **Practical numbers** | ~50k–100k ops/s per instance (more with pipelining); sub-ms latency; dataset bounded by RAM; cluster mode splits keys into 16,384 hash slots spread over instances |
| **Pick it when** | Hot reads need sub-ms latency; atomic counters, rate limits, locks with TTLs; a sorted set solves the problem (leaderboards, top-k, time-ordered queues) |
| **Not when** | It would be the only copy of data you can't lose (persistence is asynchronous); the dataset is far larger than RAM; you need complex queries |
| **Classic failure modes** | **Blocking commands**: `KEYS *` or a long Lua script on a million-element set stalls the instance for seconds. **Memory pressure**: at `maxmemory` it evicts keys (or rejects writes), silently dropping cache entries. **Hot shard**: one key lives on one instance, so one hot key caps at ~100k ops/s regardless of cluster size |

## Kafka

**How it works.** A topic is split into partitions; each partition is an append-only log on disk. Producers append to the end; consumers keep their own **offset** (a position in the log) and read sequentially, so reading doesn't delete anything and many consumer groups can read the same data at different speeds. Sequential disk I/O and the OS page cache make it fast; each partition is replicated to followers, and `acks=all` waits for the in-sync replicas.

| | |
| --- | --- |
| **Practical numbers** | ~10–50 MB/s per partition; millions of messages/s per cluster; retention for days or forever; within one consumer group, at most one consumer per partition |
| **Pick it when** | Several independent consumers need the same events; replay matters; ordering per key matters; change-data capture, outbox relays, stream processing |
| **Not when** | You need per-message acknowledgment, delays, or priorities for one worker pool (use a work queue); you need one global order across all keys |
| **Classic failure modes** | **Under-partitioning**: consumer parallelism is capped at the partition count, and repartitioning breaks per-key ordering. **Hot partition**: a skewed key sends most traffic to one partition. **Rebalance storms**: consumers that time out (slow processing, long GC) leave the group, triggering repeated reassignment that stalls everyone. **Poison messages** block a partition unless sent to a dead-letter topic |

## SQS / RabbitMQ

**How it works.** A work queue hands each message to one consumer. In SQS, a received message becomes invisible for a **visibility timeout**; if the consumer deletes it before the timeout, it's done; if the consumer crashes, the message reappears for another consumer. Delivery is therefore at-least-once, and after N failed receives a message moves to a dead-letter queue.

| | |
| --- | --- |
| **Practical numbers** | SQS standard: nearly unlimited throughput, best-effort ordering; FIFO queues ~300 messages/s per message group (more with batching); delays up to 15 minutes |
| **Pick it when** | Background jobs, retries with backoff, delayed delivery, dead-letter queues, a single pool of workers |
| **Not when** | Several consumers need the same messages, or you need to replay history |
| **Classic failure modes** | **Visibility timeout shorter than processing time**: a slow job reappears and runs twice concurrently; extend the timeout with heartbeats and make handlers idempotent. **Retry storms** when every consumer retries immediately against a failing dependency |

## S3 + CloudFront (Object Storage + CDN)

**How it works.** Objects are immutable blobs addressed by a flat key; a `PUT` replaces the whole object. S3 spreads each object's data across several availability zones (erasure coding), which is what buys eleven nines of durability at the cost of tens of milliseconds to the first byte. A CDN caches objects at edge locations near users, so repeat reads never reach S3.

| | |
| --- | --- |
| **Practical numbers** | Effectively unlimited capacity; ~3,500 writes/s and ~5,500 reads/s per key prefix, scaling with more prefixes; multipart uploads up to 5 TB per object; CDN hits in a few ms |
| **Pick it when** | Files of any size; clients upload directly with presigned URLs; static or cacheable content read worldwide; analytics files (Parquet) |
| **Not when** | You need low-latency random in-place updates or small transactional records |
| **Classic failure modes** | **Prefix hot spots**: millions of requests for one key or prefix throttle. **Thundering origin**: a new popular object, or a CDN purge, sends every edge to the origin at once; use an origin shield. **Orphans**: objects uploaded for rows that never committed accumulate unless swept |

## Elasticsearch / OpenSearch, and Vector Databases

**How it works.** Text search uses an **inverted index**: each term maps to a sorted list of document IDs containing it, so a query intersects a few lists instead of scanning documents, and BM25 scores matches by term frequency and rarity. Vector search uses an approximate nearest-neighbor index, typically **HNSW**: a layered graph where each vector links to its near neighbors, and a query walks greedily from coarse layers to fine ones, touching thousands of vectors instead of millions.

| | |
| --- | --- |
| **Practical numbers** | New documents searchable after ~1 s refresh; query latency tens of ms; HNSW keeps vectors in RAM (1 M × 1,536-dim float32 ≈ 6 GB, ~4× less with 8-bit quantization) |
| **Pick it when** | Full-text search, faceting, typeahead over many fields; semantic retrieval for RAG and recommendations |
| **Not when** | It would be the system of record (rebuild it from the primary store); you only need exact-key lookups |
| **Classic failure modes** | **Mapping explosion** from indexing arbitrary JSON keys. **Deep pagination**: page 10,000 makes every shard sort 10,000 × page-size hits; use search-after cursors. **Filtered vector search returning too few results** when a selective filter is applied after the graph walk |

## Envoy / ALB + API Gateway

**How it works.** An L7 proxy terminates the client's connection, parses each HTTP or gRPC request, and picks a backend per request (least-outstanding-requests, consistent hashing, or round robin), tracking health with active probes and by ejecting backends that return errors. Because it balances requests rather than connections, it spreads one client's long-lived HTTP/2 connection over many backends.

| | |
| --- | --- |
| **Practical numbers** | Tens of thousands of requests/s per proxy instance; well under 1 ms added per hop |
| **Pick it when** | Every HTTP or gRPC service: TLS termination, routing, retries with budgets, rate limiting, canary splits, auth at the edge |
| **Not when** | Raw TCP/UDP at extreme throughput where an L4 balancer suffices |
| **Classic failure modes** | **Retry amplification**: proxy retries stacked on client retries multiply load during an outage; cap with retry budgets. **Health checks that call a shared dependency** eject every backend at once when that dependency blips. **Connection draining** too short for long-lived streams |

## etcd / ZooKeeper

**How it works.** A small cluster (3 or 5 nodes) runs a consensus protocol (Raft in etcd, Zab in ZooKeeper): every write is accepted only after a majority has logged it to disk, so every client sees one agreed order of writes, even across node failures. On top of that sit compare-and-swap, keys tied to a client's lease (deleted when it stops heartbeating), watches that push changes, and a revision number that increases on every write.

| | |
| --- | --- |
| **Practical numbers** | Thousands of writes/s; data size in MB to low GB; each write costs a majority round trip plus `fsync` |
| **Pick it when** | Leader election, cluster membership, configuration distribution, locks, service discovery, fencing tokens |
| **Not when** | Storing application data, high write rates, or large values |
| **Classic failure modes** | **Write bottleneck** when used as a general database. **Slow disks**: `fsync` latency becomes write latency for the whole cluster. **Even-sized or stretched clusters**: 4 nodes tolerate no more failures than 3, and a cluster split across distant regions pays cross-region latency on every write |

---

## Quick Picks

| If the design needs | Default |
| --- | --- |
| Source of truth with transactions | PostgreSQL |
| Key-value at huge write rates | DynamoDB / Cassandra |
| Sub-ms hot reads, counters, rate limits | Redis |
| Many consumers of the same events | Kafka |
| Background job queue | SQS |
| Files and media | S3 + CDN |
| Text or vector search | Elasticsearch / vector index |
| Front door for HTTP/gRPC | Envoy or ALB + API gateway |
| Leader election, locks, config | etcd |

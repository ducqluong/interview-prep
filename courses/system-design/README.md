# System Design

System design is a performance skill: turning a blank page into a defended architecture in 45 minutes. Tracks 04–10 teach the mechanisms; this folder trains the delivery. Learn the [toolbelt](technologies.md) and the [patterns](#patterns), work [PRACTICE.md](PRACTICE.md) unaided under a timer, get grilled by an AI interviewer, and only then read the reference breakdown.

## The 45-Minute Routine

| Window | Phase | Output before moving on |
| --- | --- | --- |
| 0–6 min | **1. Scope and ceilings** | 3–4 functional requirements; non-functional targets (consistency, latency SLO, durability, availability); the 1–2 scale numbers that threaten a single-box ceiling |
| 6–12 min | **2. Entities and API** | Core entities with primary and partition keys; 3–5 endpoints with idempotency keys and cursor pagination |
| 12–24 min | **3. High-level design** | Minimal V1 diagram; walk one write and one read end to end; justify every box |
| 24–42 min | **4. Deep dives** | The 2–3 hardest breaks (hot keys, races, fan-out, stampedes, overload, failover), solved step by step |
| 42–45 min | **5. Wrap-up** | Metrics and SLOs, rollout safety, what breaks first at 10× |

Never name a database in minute 2, and never do ceremonial math. Calculating 5-year disk storage to two decimal places when storage isn't a constraint wastes time. Only estimate a number when it answers a design question: *"does one machine handle this, or does it break?"*

## How to Drive the Whiteboard: V1 → Break → Evolve

Interviewers grade the reasoning that produces a box, not the box. A design that starts with Redis, Kafka, and twelve services can't show why any of them is there. Start simple and let a crossed ceiling force every addition:

| Minutes | Move | What you say |
| --- | --- | --- |
| 12–18 | **Draw V1**: the smallest system that meets the functional requirements, usually client → service → one database | "This works: one Postgres primary handles about 10k simple QPS, and every requirement is met." |
| 18–20 | **Walk one write and one read** through V1 | "A create inserts one row; a redirect is one primary-key lookup." |
| 20–24 | **Break V1 at the ceiling it crosses** | "Peak reads are ~400k/s—far past one primary's ~15k ceiling. Writes are only ~5k/s, so I'm NOT sharding writes; I'm caching reads." |
| 24–40 | **Fix one break at a time**, each with a trace or mechanism, adding one box per fix | "A cache absorbs the hot 20% of links. Here's the write race, and why we delete instead of overwrite." |
| 40–42 | **Redraw the final architecture** | "Every box here answers a failure we just walked through." |

Three habits make this work:

- **Tie every number to a threshold.** Never calculate a metric you don't use. "Reads are ~10× a single primary's ceiling, so we need a cache" earns credit; "273.75 TB over 5 years" with no consequence earns nothing.
- **Show the failure before the fix.** A two-column race table ("Gateway A reads 1, Gateway B reads 1, both allow") justifies an atomic operation in ten seconds.
- **Add the cheapest fix that works.** An index before a cache, a cache before sharding, a conditional `UPDATE` before a distributed lock. Each heavier tool needs a failure the lighter one can't handle.

Every pattern and breakdown in this folder follows the same order, so reading them rehearses the delivery.

### Scale Ceilings (When One Box Breaks)

Order-of-magnitude checks exist only to spot which of five physical ceilings a workload crosses (`86,400 s/day ≈ 10^5`, so `1 M/day ≈ 12/s`; peak is typically `2–5×` average):

| Physical ceiling | Below it (stay simple) | Crossed it (design must change) |
| --- | --- | --- |
| **One DB primary** (~5k–20k simple writes/s) | Single Postgres primary, normal ACID transactions | Shard/partition writes, or absorb spikes with Kafka/queues |
| **One machine's RAM** (~64–256 GB) | Working set fits in memory (Redis, in-RAM trie/index) | Tier to disk/sharded store and cache only the hot set |
| **One key or row** (~1k WCU DynamoDB, ~5k locked writes/s Postgres, ~100k ops/s Redis) | Ordinary sharding works | Adding more shards does *nothing* — salt/split the key, lease batches, or add in-process L1 caches |
| **One NIC or origin** (~1–10 GB/s; Kafka partition ~10–50 MB/s) | App servers can proxy payloads directly | Separate control plane from data plane: presigned URLs to S3, CDN, or P2P fan-out |
| **Speed-of-light RTT** (~0.5 ms same-AZ, ~2 ms cross-AZ, ~100–150 ms cross-continent) | Synchronous single-region or consensus checks fit the SLO | Synchronous global checks violate the latency budget — keep the hot path local with bounded divergence (escrow, async replication) |

## When Two Options Both Fit

| Choice | Pick the first when | Pick the second when |
| --- | --- | --- |
| **PostgreSQL vs. DynamoDB / Cassandra** | You need joins, multi-row transactions, or flexible queries, and writes fit one primary (≲20k/s) | Access is by known key, writes exceed one primary, and you can live with single-partition transactions |
| **Redis vs. CDN vs. read replicas** | Redis: hot keys read by servers, sub-ms, mutable | CDN: public, cacheable responses read by clients worldwide. Replicas: you need SQL queries on slightly stale data |
| **Kafka vs. SQS / RabbitMQ** | Several consumers, replay, ordering per key, high throughput | One consumer group of workers, per-message acks, delays, and retries with a dead-letter queue |
| **Polling vs. SSE vs. WebSockets** | Polling: updates every ≥30 s or few clients | SSE: one-way server push (tokens, notifications). WebSockets: two-way, low-latency messages (chat, games) |
| **Pessimistic lock vs. optimistic CAS vs. distributed lock** | Row lock: high contention on few rows in one DB. CAS (`WHERE version = v`): low contention | Distributed lock (lease + fencing token): coordinating work across services that share no database |
| **Push vs. pull vs. hybrid fan-out** | Push (fan-out on write): most authors have few followers | Pull (fan-out on read): celebrities. Hybrid: push for normal authors, merge celebrities' posts at read time |
| **2PC vs. saga + outbox** | 2PC: shards of one database system that supports it (Spanner, CockroachDB) | Saga + outbox: independent services, external APIs, long-running flows |

## Patterns

Each pattern is one page: the signal, the naive design and where it breaks, the whiteboard architecture, and the follow-ups interviewers ask.

| # | Pattern | Signal |
| --- | --- | --- |
| 01 | [Scaling reads](patterns/01-scaling-reads.md) | Read/write ratio ≫ 10:1, hot keys |
| 02 | [Scaling writes](patterns/02-scaling-writes.md) | Writes beyond one primary, write spikes, counters |
| 03 | [Handling contention](patterns/03-handling-contention.md) | "Last seat," "no double charge," inventory |
| 04 | [Real-time updates](patterns/04-real-time-updates.md) | Chat, live scores, presence, notifications |
| 05 | [Large blobs and media](patterns/05-large-blobs-and-media.md) | Photos, video, files, multi-GB uploads |
| 06 | [Async workflows and jobs](patterns/06-async-workflows-and-jobs.md) | Slow steps, retries, schedules, multi-step flows |
| 07 | [High-fanout feeds](patterns/07-high-fanout-feeds.md) | Timelines, followers, celebrity skew |
| 08 | [Search, typeahead, and geo](patterns/08-search-typeahead-and-geo.md) | Text search, prefix suggestions, nearby queries |
| 09 | [LLM serving and RAG](patterns/09-llm-serving-and-rag.md) | GPU inference, token streaming, retrieval |

## Reference Breakdowns

Read only **after** attempting the matching [PRACTICE.md](PRACTICE.md) prompt.

| # | Problem | Patterns |
| --- | --- | --- |
| 01 | [URL shortener](problems/01-url-shortener.md) | 01 |
| 02 | [Distributed rate limiter](problems/02-rate-limiter.md) | 02, 03 |
| 03 | [Payments ledger](problems/03-payments-ledger.md) | 03, 06 |
| 04 | [LLM inference serving](problems/04-llm-inference-serving.md) | 09 |
| 05 | [Distributed scheduler](problems/05-distributed-scheduler.md) | 06 |
| 06 | [Active-active payment authorization](problems/06-active-active-payments.md) | 03 |
| 07 | [Enterprise RAG](problems/07-enterprise-rag.md) | 08, 09 |
| 08 | [Model-weight distribution](problems/08-model-weight-distribution.md) | 05 |
| 09 | [News feed](problems/09-news-feed.md) | 07, 01 |
| 10 | [Chat system](problems/10-chat-system.md) | 04, 02 |
| 11 | [Ticket booking](problems/11-ticket-booking.md) | 03, 06 |
| 12 | [Search autocomplete](problems/12-search-autocomplete.md) | 08, 01 |

## Building-Block Index

When a drill exposes a gap, go to the mechanism's home lesson:

| Need | Building block | Home |
| --- | --- | --- |
| Names, edges, static files | DNS, TTLs, anycast, CDN | [Track 05 · 04](../05-networking-and-protocols/04-dns-bgp-anycast-and-cdns/01-dns-resolution-and-failure-modes.md), [BGP and CDNs](../05-networking-and-protocols/04-dns-bgp-anycast-and-cdns/02-bgp-anycast-and-cdns.md) |
| Spread and drain traffic | L4/L7 balancing, health checks, draining | [Track 05 · 05](../05-networking-and-protocols/05-http-quic-rpc-streaming-and-load-balancing/02-load-balancing-draining-and-rdma.md) |
| Push to clients | SSE, WebSockets, gRPC streams | [Track 05 · 05](../05-networking-and-protocols/05-http-quic-rpc-streaming-and-load-balancing/01-http-evolution-grpc-and-streaming.md) |
| Schemas and indexes | Composite indexes, joins, B+ trees | [Track 06 · 01](../06-databases-and-storage/01-relational-basics-btrees-and-buffer-pools/01-tables-indexes-and-joins.md) |
| No double booking | Isolation, locks, MVCC, CAS | [Track 06 · 02](../06-databases-and-storage/02-transactions-isolation-locking-and-mvcc/01-acid-anomalies-and-isolation-levels.md) |
| Write-heavy storage | LSM trees, WAL | [Track 06 · 03](../06-databases-and-storage/03-lsm-trees-wal-and-crash-recovery/01-lsm-trees-compaction-and-amplification.md) |
| Caches and blobs | Cache-aside, stampedes, S3, Parquet, vector indexes | [Track 06 · 04](../06-databases-and-storage/04-object-storage-columnar-formats-and-caching/02-caching-patterns-and-stampedes.md) |
| Safe retries and locks | Jitter, idempotency keys, fencing | [Track 07 · 01](../07-distributed-systems/01-distributed-basics-clocks-and-rpcs/02-retries-idempotency-and-fencing.md) |
| Replicas and failover | Lag anomalies, quorums, CAP | [Track 07 · 02](../07-distributed-systems/02-replication-quorums-and-consistency/01-leader-replication-and-failover.md) |
| Leader election, metadata | Raft, etcd, ZooKeeper | [Track 07 · 03](../07-distributed-systems/03-consensus-and-coordination/01-raft-leader-election-and-replication.md) |
| Scale past one database | Sharding, hot keys, 2PC, sagas, outbox | [Track 07 · 04](../07-distributed-systems/04-partitioning-and-distributed-transactions/01-sharding-rebalancing-and-hot-keys.md) |
| Async work and streams | Kafka, delivery semantics, watermarks | [Track 07 · 05](../07-distributed-systems/05-replicated-logs-and-streams/01-kafka-and-replicated-logs.md) |
| Serve LLMs | KV cache, batching, disaggregation | [Track 10 · 02](../10-ai-systems-and-inference/02-transformer-mechanics-memory-and-attention/03-flashattention-and-kv-cache-internals.md), [Batching](../10-ai-systems-and-inference/04-llm-inference-serving-and-optimization/01-prefill-decode-roofline-and-continuous-batching.md), [Disaggregation](../10-ai-systems-and-inference/04-llm-inference-serving-and-optimization/02-disaggregated-serving-and-goodput.md) |
| APIs and migrations | Cursor pagination, idempotent POSTs, expand-contract | [Track 08 · 02](../08-software-engineering-and-resilience/02-api-contracts-and-evolution/01-api-contracts-and-pagination.md) |
| Survive overload | Rate limits, shedding, breakers | [Track 08 · 04](../08-software-engineering-and-resilience/04-overload-physics-and-resilience/02-backpressure-shedding-and-rate-limiting.md) |
| Deploy, observe, secure | Kubernetes, SLOs, TLS, IAM | [Track 09](../09-cloud-observability-and-security/README.md) |

## Practice Loop and AI Interviewer

1. Pick a prompt from [PRACTICE.md](PRACTICE.md) without opening its reference.
2. Set a 45-minute timer and design unaided: scope, numbers, API, entities, diagram, deep dives.
3. Paste the design to an AI agent: *"Act as a strict L4–L5 system design interviewer. Critique adversarially: check my math, find single points of failure, hot keys, consistency races, overload behavior, and missing operational details. Ask 3 hard follow-up questions before suggesting fixes."*
4. Answer the follow-ups unaided.
5. Read the reference breakdown or book chapter. Turn each real concept gap into a card in its home track.

## Sources

- *System Design Interview*, [Volume 1](../../resources/books/system-design-interview-vol1.pdf) (chapters 1–3 first: scaling, estimation, the framework) and [Volume 2](../../resources/books/system-design-interview-vol2.pdf).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../resources/books/ddia.pdf).
- [Hello Interview: System Design in a Hurry](https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction).
- [Amazon Builders' Library](https://aws.amazon.com/builders-library/) and the [Google SRE Book](https://sre.google/sre-book/table-of-contents/).

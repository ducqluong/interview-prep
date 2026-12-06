# System Design Practice

Work one prompt unaided for 45 minutes using the routine in [README.md](README.md) and the [patterns](README.md#patterns), then run an adversarial AI mock interview before opening the reference. Do not read the reference chapter ahead of an attempt.

## Warmups

| # | Prompt | New twist | Reference (read after attempt) |
| --- | --- | --- | --- |
| 01 | Design a URL Shortener | 100:1 read-heavy lookups, collision-free short IDs, redirect caching vs. analytics | Vol. 1 Ch. 8; [breakdown](problems/01-url-shortener.md) |
| 02 | Design a Distributed Rate Limiter | Sub-millisecond enforcement across stateless gateways without race conditions | Vol. 1 Ch. 4; [breakdown](problems/02-rate-limiter.md) |
| 03 | Design a Unique ID Generator | Globally unique, roughly time-sortable 64-bit IDs at 100k/s with no central DB bottleneck | Vol. 1 Ch. 7 |
| 04 | Design a Notification System | Multi-channel fan-out (push/SMS/email) with retries, deduplication, and third-party rate limits | Vol. 1 Ch. 10 |

## Core product backend

| # | Prompt | New twist | Reference (read after attempt) |
| --- | --- | --- | --- |
| 05 | Design a News Feed | Fan-out latency vs. celebrity write amplification | Vol. 1 Ch. 11; [breakdown](problems/09-news-feed.md) |
| 06 | Design a Chat System (1:1 & Group) | Stateful connections, online presence, delivery ordering, and offline sync | Vol. 1 Ch. 12; [breakdown](problems/10-chat-system.md) |
| 07 | Design Search Autocomplete | Sub-50 ms prefix lookup with shifting popularity over billions of queries | Vol. 1 Ch. 13; [breakdown](problems/12-search-autocomplete.md) |
| 08 | Design a File Storage / Video Platform (Drive / YouTube) | Multi-GB uploads, resumable chunks, deduplication/transcoding, and global read bandwidth | Vol. 1 Ch. 14–15 |
| 09 | Design a Hotel / Ticket Booking System | Contested inventory where two users click "Book" on the last room or seat simultaneously | Vol. 2 Ch. 7; [breakdown](problems/11-ticket-booking.md) |
| 10 | Design a Real-Time Gaming Leaderboard | Millions of score updates/min with instant rank and top-k queries | Vol. 2 Ch. 10 |

## Data and infrastructure systems

| # | Prompt | New twist | Reference (read after attempt) |
| --- | --- | --- | --- |
| 11 | Design a Web Crawler | Politeness per host, crawler traps, duplicate URLs/content, and distributed frontier scheduling | Vol. 1 Ch. 9 |
| 12 | Design a Distributed Key-Value Store | Tunable consistency, partitioning, failure detection, and anti-entropy recovery | Vol. 1 Ch. 6; [Track 07 · 02](../07-distributed-systems/02-replication-quorums-and-consistency/02-leaderless-quorums-and-consistency-models.md) |
| 13 | Design a Distributed Message Queue | Partitioned durable storage, consumer-group rebalancing, and delivery semantics | Vol. 2 Ch. 4; [Track 07 · 05](../07-distributed-systems/05-replicated-logs-and-streams/01-kafka-and-replicated-logs.md) |
| 14 | Design a Metrics Monitoring & Alerting System | High-cardinality time-series ingestion, downsampling, and reliable alerting under load | Vol. 2 Ch. 5; [Track 09 · 02](../09-cloud-observability-and-security/02-observability-slos-and-delivery/01-metrics-logs-traces-and-slos.md) |
| 15 | Design an Ad-Click Event Aggregation System | Late/out-of-order events, exactly-once counting, and replayable audit pipelines | Vol. 2 Ch. 6; [Track 07 · 05](../07-distributed-systems/05-replicated-logs-and-streams/02-stream-processing-and-delivery-semantics.md) |
| 16 | Design S3-Like Object Storage | Durability across failures, metadata vs. data separation, garbage collection, and multipart uploads | Vol. 2 Ch. 9; [Track 06 · 04](../06-databases-and-storage/04-object-storage-columnar-formats-and-caching/01-storage-types-and-columnar-formats.md) |
| 17 | Design a Payments Double-Entry Ledger | Zero lost/invented money, external PSP timeouts, hot internal accounts, and settlement reconciliation | Vol. 2 Ch. 11–12; [breakdown](problems/03-payments-ledger.md) |

## Distributed and AI infrastructure

| # | Prompt | New twist | Reference (read after attempt) |
| --- | --- | --- | --- |
| 18 | Design a Distributed Task / Cron Scheduler | Millions of delayed jobs with lease expiry, fencing, and no missed or double executions | [breakdown](problems/05-distributed-scheduler.md) |
| 19 | Design a Multi-Region Active-Active Payment Auth Gateway | Sub-100 ms cross-region failover, RPO/RTO bounds, and partition safety | [breakdown](problems/06-active-active-payments.md) |
| 20 | Design a Multi-Node LLM Inference Serving System | Skewed prompt/output lengths, KV-cache HBM exhaustion, prefix caching, and TTFT/TPOT SLOs | [breakdown](problems/04-llm-inference-serving.md) |
| 21 | Design an Enterprise RAG & Semantic Search Platform | Hybrid keyword + vector retrieval, fresh incremental document updates, and per-tenant authz filtering | [breakdown](problems/07-enterprise-rag.md) |
| 22 | Design a Distributed Model-Weight & Artifact Distribution Service | Booting 500 GPU nodes needing a 140 GB model image in under 60 seconds without melting origin storage | [breakdown](problems/08-model-weight-distribution.md) |

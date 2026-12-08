# Tail Amplification, Capacity Math, and Cascading Failures

Systems rarely fail because the average request is slow. They fail because rare slow requests become common once a page fans out to many backends, and because a brief overload feeds on itself until healthy servers fall over one after another. This lesson does the arithmetic behind both: tail amplification in fan-out, the back-of-the-envelope numbers that tell you whether a design fits on a machine, and the queueing feedback loop that turns a slow dependency into a fleet-wide outage.

---

## 1. Fast Backends, Slow Pages

A search page queries 100 index shards in parallel and waits for all of them. Each shard is fast: 99% of its responses arrive within 10 ms. How often is the **page** slower than 10 ms?

The page is fast only if all 100 shards are fast. If each shard independently has a 0.99 chance:

$$P(\text{all 100 fast}) = 0.99^{100} \approx 0.366$$

So about **63%** of page loads wait for at least one shard's slow tail. A tail event that affects 1 request in 100 at each backend becomes the common case for the user.

| Fan-out $k$ | $P(\text{at least one call beyond its p99}) = 1 - 0.99^k$ |
| --- | --- |
| 1 | 1% |
| 10 | 10% |
| 100 | 63% |
| 1,000 | 99.996% |

This is **tail latency amplification**: in a fan-out system, the user experiences close to the slowest leaf, so the leaves' p99 or p99.9, not their median, sets the page's typical latency.

---

## 2. Hedged Requests

One way to cut the tail: if a read hasn't answered by roughly its **p95** latency, send the same read to **another replica** and use whichever answers first, canceling the other.

| Threshold for sending the hedge | Extra load | Effect |
| --- | --- | --- |
| Immediately (always send two) | +100% | Tail cut, at double the cost |
| After p95 latency | ≤ +5%: only the slowest 5% get a second copy | Most of the tail cut: a slow replica is rarely slow twice in a row |

Two constraints keep hedging safe:

- **Only idempotent reads.** A hedged write could apply twice.
- **Disable it under overload.** When everything is slow because the fleet is saturated, hedging adds 5% more load exactly when there is none to spare, and every request crosses the threshold, so it becomes "always send two."

---

## 3. Numbers to Have at Your Fingertips

Design decisions start with whether something fits on one machine. These estimates come up constantly:

| Quantity | Value | Use |
| --- | --- | --- |
| Seconds per day | 86,400 ≈ $10^5$ | 1 M requests/day ≈ 12/s; 100 M/day ≈ 1,200/s |
| Peak vs. average | 2–5× | Size for peak, not average: 100 M/day peaks near 2,500–6,000/s |
| 10,000 req/s × 10 KB | 100 MB/s ≈ 800 Mb/s | Fits one 10 Gb/s network card |
| PostgreSQL / MySQL, simple OLTP queries | ~5k–20k QPS per node | When a single primary stops being enough |
| Redis, single-threaded | ~50k–100k ops/s per instance | When a cache needs sharding |
| One stateless app server | ~1k–10k light HTTP req/s | Fleet size estimates |
| NVMe SSD | Hundreds of thousands of IOPS | Whether a workload is disk-bound |

A worked estimate: 100 M new short URLs per day is ~1,200 writes/s on average, maybe 5,000/s at peak, well within one relational primary. At 100 reads per write, reads run ~120,000/s, far beyond one database but easy for a cache tier in front of it. The numbers decide the architecture before any box is drawn.

### Building Blocks and When Not to Use Them

| Block | Add it when | Don't add it when |
| --- | --- | --- |
| CDN | Static assets, media, or globally cacheable `GET`s | Every response is private and generated per user |
| Cache | Reads far outnumber writes; hot keys; repeated expensive queries | Writes dominate, or stale reads break correctness |
| Message queue / log | Async work, smoothing write spikes, fan-out to several consumers | The caller must wait for the result anyway: the queue only adds latency |
| Object storage (S3) | Blobs, images, backups, analytics files | Low-latency random in-place updates |

---

## 4. Little's Law and the Overload Loop

**Little's Law** relates three averages for any stable system:

$$L = \lambda W$$

$L$ is the number of requests in the system (queued or in service), $\lambda$ the arrival rate, and $W$ the time each spends inside. A service receiving 2,000 req/s with 50 ms latency holds about 100 requests in flight.

Now its database slows down and $W$ rises to 500 ms. Arrivals don't slow down, so in-flight work grows tenfold to 1,000 requests: ten times the threads, connections, and memory. Then the feedback starts:

```mermaid
flowchart LR
    S["Slow dependency or traffic spike"] --> Q["Latency W rises; queues grow (L = λW)"]
    Q --> T["Clients time out"]
    T --> R["Clients retry: λ doubles or triples"]
    R --> O["Thread pools and memory exhaust; GC pauses; health checks fail"]
    O --> C["Load shifts to fewer survivors, which fail in turn"]
    C --> Q
```

| Stage | What happens |
| --- | --- |
| Queueing | $W$ up → $L$ up: pools fill, memory grows |
| Timeouts | Callers give up, but the server keeps working on requests nobody is waiting for |
| Retries | Every timed-out request returns as one or more new ones, raising $\lambda$ while capacity is already short |
| Exhaustion | Out-of-memory kills, long GC pauses, failed health checks |
| Cascade | The load balancer removes failing servers, concentrating load on the rest, which fail next |

That is a **cascading failure**: an initial slowdown, amplified by retries and redistribution, until the whole fleet is down, often staying down after the original cause has cleared, because the retry load alone now exceeds capacity.

### Goodput Collapse

Past saturation, throughput doesn't just plateau; useful throughput falls. **Goodput** counts requests completed before their callers gave up. With an unbounded queue, a server at 120% load keeps accepting everything, so the queue grows until every request waits longer than its client's timeout. The server stays 100% busy finishing requests whose callers already left: throughput looks fine, goodput is zero.

### Unbounded Queues Make It Worse

An unbounded in-memory queue looks like it absorbs spikes. It actually converts a brief spike into minutes of stale work and, eventually, an out-of-memory crash. Every queue and pool needs a bound, so that overload shows up immediately, as rejected requests at the edge, rather than later, as a crash deep inside.

---

## 5. Where This Leaves a Design

```mermaid
flowchart TB
    fan["Fan-out to k backends"] --> tail["Page latency ≈ slowest leaf: 1 - 0.99^k beyond p99"]
    tail --> hedge["Hedge idempotent reads after p95; off under overload"]
    load["Arrival rate λ, latency W"] --> little["L = λW: in-flight work grows with W"]
    little --> loop["Timeouts → retries → exhaustion → cascade"]
    loop --> bound["Bound every queue; reject early; budget retries"]
```

The two halves of this lesson share one lesson: averages hide the failure. A backend's median says nothing about a 100-way fan-out, and a server's average utilization says nothing about the queueing loop that starts when latency rises. Designs have to be checked against tails and against overload explicitly.

---

## Further Reading

- Dean and Barroso, ["The Tail at Scale"](https://research.google/pubs/the-tail-at-scale/), CACM 2013 (fan-out amplification, hedged requests).
- [Google SRE Book, chapter 22: "Addressing Cascading Failures"](https://sre.google/sre-book/addressing-cascading-failures/).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §2.6.5 (queueing theory).
- Jeff Dean, ["Latency Numbers Every Programmer Should Know"](https://gist.github.com/jboner/2841832).

---

## Q&A

<!-- id: des-tail-amplification p1 -->
<details>
<summary>A page fans out to 100 backends each with p99 = 10 ms. What fraction exceed 10 ms?</summary>

~63% (1 − 0.99^100 ≈ 0.634); the slowest leaf dominates fan-out latency.
</details>

<!-- id: des-tail-hedged p1 -->
<details>
<summary>How does a hedged request cut p999 fan-out latency while adding ≤ 5% load?</summary>

Sends a duplicate read after passing p95 latency and cancels the slower reply.
</details>

<!-- id: des-tail-hedged-limits p2 -->
<details>
<summary>What two safety constraints restrict hedged requests in production?</summary>

Only safe for idempotent reads, and must be disabled during overload.
</details>

<!-- id: des-math-seconds-day -->
<details>
<summary>How many seconds are in one day (exact and back-of-the-envelope shortcut)?</summary>

86,400 seconds (~10^5 for quick mental math).
</details>

<!-- id: des-math-100m-qps p1 -->
<details>
<summary>Roughly what average and peak QPS is 100 million requests/day?</summary>

~1,200 req/s average; ~2,500–6,000 req/s peak (2–5× average).
</details>

<!-- id: des-math-bandwidth p1 -->
<details>
<summary>What bandwidth is 10,000 req/s × 10 KB, and does it fit a 10 Gbps NIC?</summary>

100 MB/s (~800 Mbps), easily fitting one 10 Gbps NIC.
</details>

<!-- id: des-math-oltp-qps -->
<details>
<summary>Rough single-node simple QPS ceiling: Postgres/MySQL OLTP vs. single-threaded Redis?</summary>

Postgres/MySQL: ~5k–20k QPS; single-threaded Redis: ~50k–100k QPS.
</details>

<!-- id: des-bb-cdn-when-not p1 -->
<details>
<summary>When should you NOT put a CDN in front of an endpoint?</summary>

When every response is private and dynamically generated per user.
</details>

<!-- id: des-bb-queue-when-not p1 -->
<details>
<summary>When is adding a message queue (Kafka/SQS) pointless?</summary>

When the caller must block synchronously waiting for the result anyway.
</details>

<!-- id: des-bb-object-storage-limit p1 -->
<details>
<summary>What access pattern is S3 / object storage unsuitable for?</summary>

Low-latency random in-place updates; use it for immutable blobs and Parquet files.
</details>

<!-- id: des-over-littles-law -->
<details>
<summary>By Little's Law (L = λW), what happens when downstream latency W spikes at steady arrival rate λ?</summary>

In-flight work L grows proportionally, exhausting queues, thread pools, and memory.
</details>

<!-- id: des-over-cascading -->
<details>
<summary>How do retries escalate a slow downstream into a fleet-wide cascading failure?</summary>

Timeouts trigger retries multiplying load → nodes crash → survivors absorb remaining traffic and collapse.
</details>

<!-- id: des-over-goodput -->
<details>
<summary>A server at 120% load with an unbounded queue shows 100% CPU. Why can goodput be zero?</summary>

Every request waits past its client's timeout, so all completed work is wasted.
</details>

<!-- id: des-over-unbounded-queue -->
<details>
<summary>Why do unbounded in-memory queues turn a brief spike into a prolonged outage?</summary>

Queues exhaust RAM (OOM) and burn CPU serving requests whose callers timed out.
</details>

# Metrics, Logs, Traces, and SLOs

A system you cannot observe from the outside forces you to debug production outages by guessing. Metrics, traces, and logs play distinct, complementary roles in narrowing a failure from a fleet-wide symptom down to one line of code; Service Level Objectives (SLOs) and burn-rate alerts turn those signals into clear paging and release decisions.

## 1. Starting From a Pager Alert: p99 Just Jumped 10×

Suppose a 10-Pod inference service normally serves p99 time-to-first-token (TTFT) in 200 ms, and an alert fires because fleet p99 just jumped to 2,200 ms. Each of the three observability pillars answers a different question in sequence:

1. **Metrics (*that* something broke)**: Prometheus dashboards show request rate is flat, `5xx` is 0%, and p99 TTFT spiked 10× starting at `14:03`—narrowed to Pods on GPU node `gpu-3`.
2. **Traces (*where* time went)**: inspecting one slow distributed trace from `14:04` shows 1,980 ms spent inside the `prefill_queue` span on `worker-3` (and only 12 ms in auth and 18 ms in tokenization).
3. **Logs (*why* it happened)**: querying structured JSON logs by that request's `trace_id` surfaces `{"level":"warn","trace_id":"4bf92f...","msg":"kv_cache_utilization=0.98 preempted seq=841"}`.

| Pillar | What it stores | Best for | Scaling / cost trap |
| --- | --- | --- | --- |
| **Metrics** | Compact numeric time-series (`http_requests_total`, `ttft_seconds`) | Dashboards, SLO math, low-cost paging alerts | High-cardinality labels (`user_id`, `request_id`, raw URL path) create millions of series and OOM Prometheus |
| **Traces** | Tree of timed **spans** following one request across services | Pinpointing which RPC hop, lock, or queue stalled | High QPS requires sampling (head-based vs. tail-based) |
| **Logs** | Structured discrete event records (JSON with timestamp, level, `trace_id`, error) | Exact failure payload and state for one bad request | Expensive disk/network I/O if debug-logging on hot paths |

## 2. Prometheus Metric Types and Why Per-Pod p99s Cannot Be Averaged

Prometheus models all numeric telemetry with four metric types:

| Type | Behavior | Example | Query pattern |
| --- | --- | --- | --- |
| **Counter** | Monotonically increases; resets to `0` only on process restart | `http_requests_total`, `tokens_generated_total` | `rate(http_requests_total[5m])` |
| **Gauge** | Moves arbitrarily up and down to reflect instantaneous state | `kv_cache_utilization_ratio`, `queue_depth`, `memory_bytes` | Direct value or `avg_over_time` |
| **Histogram** | Counts observations into cumulative buckets (`le="0.1"`, `le="0.5"`, …) plus `_sum` and `_count` | `ttft_seconds_bucket` | `histogram_quantile(0.99, sum by (le) (rate(ttft_seconds_bucket[5m])))` |
| **Summary** | Computes streaming quantiles locally inside a single process | Client-side `p50`/`p99` | Cannot be aggregated across Pods |

Always wrap counters in `rate(...[5m])` (or `increase(...)`) instead of graphing the raw counter: `rate()` converts the cumulative count into per-second throughput and automatically detects and corrects process-restart resets back to zero.

### Why histograms beat summaries across a fleet

Suppose two Pods serve traffic:

| Pod | Requests in last 5 min | Local p99 latency |
| --- | --- | --- |
| Pod A | 10,000 requests | 50 ms |
| Pod B | 10 requests (all slow) | 5,000 ms |

Averaging the two `Summary` p99 values reports $(50 + 5{,}000) / 2 = 2{,}525\text{ ms}$, even though $99.9\%$ of fleet requests finished under 50 ms (the true fleet p99 is still ~50 ms). Even weighted averages of quantiles are mathematically invalid because quantiles are non-linear order statistics.

A **Histogram** solves this by recording raw bucket counts (`le="0.05"`, `le="0.1"`, `le="0.5"`, `le="5.0"`). Summing bucket counts across all Pods (`sum by (le)`) produces the exact combined fleet distribution, and `histogram_quantile(0.99, ...)` interpolates a valid fleet-wide p99.

### RED and USE checklists

Two minimal checklists decide which metrics to graph before anything else:

- **RED** (for every request-driven service): **R**ate (requests/sec), **E**rrors (failed requests/sec), **D**uration (latency histogram).
- **USE** (for every hardware or OS resource—CPU, RAM, disk, NIC, GPU): **U**tilization (% busy), **S**aturation (queue length / wait time), **E**rrors (hardware or driver errors).

## 3. Prometheus Scraping and OpenTelemetry Context Propagation

```mermaid
flowchart LR
    APP["App / vLLM (/metrics + OTel SDK)"]
    PROM["Prometheus (pulls /metrics every 15 s)"] -->|scrapes| APP
    GRAF["Grafana (dashboards + PromQL)"] -->|queries| PROM
    APP -->|exports spans (OTLP)| COL["OTel Collector (tail-sample)"]
    COL --> TRACE["Trace Store (Tempo / Jaeger)"]
```

### Pull scraping and label cardinality

Prometheus uses a **pull model**: every service exposes an HTTP `/metrics` text endpoint, and Prometheus discovers targets via Kubernetes service discovery and scrapes them on a fixed interval (e.g., 15 s). Pulling makes dead targets immediately visible (`up == 0` when a scrape fails) and stops a traffic spike or retry storm on the app from flooding the monitoring backend with pushed writes.

Every unique combination of metric name and label values creates a separate in-memory time series in Prometheus. A metric with `method` (4 values) × `status` (5 values) × `route` (20 values) creates at most $400$ series. Adding `user_id` (1,000,000 values) explodes that single metric into $4 \times 10^8$ series and OOM-kills Prometheus. Keep Prometheus labels bounded and low-cardinality; put unbounded identifiers (`user_id`, `request_id`, `trace_id`) in **structured logs** and **trace span attributes**.

### Distributed trace propagation and sampling

When a request hits the edge gateway, the OpenTelemetry SDK creates a root span and injects a W3C **`traceparent`** header (`version-trace_id-parent_span_id-flags`) into outgoing HTTP/gRPC requests. Every downstream service extracts `traceparent`, creates a child span referencing that `parent_span_id`, forwards the updated header on its own downstream calls, and writes `trace_id` onto every structured JSON log line—linking logs directly to the trace waterfall.

At 10,000 req/s, storing every trace is prohibitively expensive, so pipelines **sample**:

- **Head-based sampling**: decides at the gateway (before the request runs) to keep a random fraction (e.g., 1%). Cheap, but drops 99% of rare `500` errors and tail-latency spikes.
- **Tail-based sampling**: buffers spans briefly in an OpenTelemetry Collector until the trace finishes, then keeps 100% of traces with errors or latency above threshold while sampling healthy traces at 1%.

## 4. SLIs, SLOs, SLAs, and Multi-Window Burn-Rate Alerts

| Concept | Definition | Concrete example |
| --- | --- | --- |
| **SLI** (Indicator) | Exact measured ratio of good events to total events | Fraction of `/v1/chat` requests returning HTTP `200` with TTFT $< 500\text{ ms}$ |
| **SLO** (Objective) | Internal reliability target over a rolling window (e.g., 30 days) | $99.9\%$ of requests meet the SLI |
| **Error budget** | Allowed unreliability: $1 - \text{SLO}$ | $0.1\%$ of 30 days ($43{,}200\text{ min}$) $= 43.2\text{ minutes}$ |
| **SLA** (Agreement) | External contract with customers and financial penalties, set looser than the SLO for a safety buffer | $99.5\%$ uptime or service credits |

| 30-day SLO | Allowed error fraction | Equivalent full-outage time (out of 43,200 min) |
| --- | --- | --- |
| $99.9\%$ (three nines) | $0.1\%$ | $43.2\text{ min}$ |
| $99.95\%$ | $0.05\%$ | $21.6\text{ min}$ |
| $99.99\%$ (four nines) | $0.01\%$ | $4.32\text{ min}$ |

Targeting $100\%$ reliability is counterproductive: engineering cost grows exponentially as you approach $100\%$, feature velocity drops to zero, and users behind imperfect consumer networks cannot perceive the difference between $99.99\%$ and $100\%$. The **error budget** aligns product and reliability teams: while budget remains, ship features; when budget is exhausted, freeze feature launches and spend engineering time on reliability until the budget recovers.

### Symptom-based burn-rate alerting

Paging on raw `CPU > 80%` is a **cause-based alert** that wakes engineers at 3 AM when users experience zero errors. Page on **symptom-based SLO burn rate**—how fast the service is consuming its error budget:

$$\text{burn rate} = \frac{\text{observed error rate}}{1 - \text{SLO}}$$

- A burn rate of $1$ consumes the entire 30-day error budget in exactly 30 days.
- A burn rate of $14.4$ consumes $14.4 / 720 = 2\%$ of a 30-day budget in **1 hour** (exhausting the whole month in 50 hours)—warranting an immediate page.

Alerting on a single 1-hour window creates slow recovery: after you fix a 10-minute outage, the 1-hour average stays above threshold for 50 more minutes. Pairing a **long window and a short window** (for example, `burn_rate > 14.4` over **both** the last `1h` *and* the last `5m`) fires within minutes of a real outage, ignores brief 10-second blips, and auto-resolves within 5 minutes once the fix stops errors.

## Further Reading

- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §2.5 (USE and RED methodologies), §2.9 (Monitoring).
- [Prometheus: Metric Types](https://prometheus.io/docs/concepts/metric_types/) and [Instrumentation Practices](https://prometheus.io/docs/practices/instrumentation/).
- [OpenTelemetry Concepts](https://opentelemetry.io/docs/concepts/) (traces, spans, `traceparent`).
- *Google SRE Book*: [Service Level Objectives](https://sre.google/sre-book/service-level-objectives/); *The Site Reliability Workbook*: [Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/).

## Q&A

<!-- id: ops-obs-three-pillars -->
<details>
<summary>Metrics vs. traces vs. logs: what question does each answer in an outage?</summary>

Metrics show *that* an SLO broke; traces show *where* time went; logs show *why*.
</details>

<!-- id: ops-obs-high-cardinality p1 -->
<details>
<summary>Why must you never put <code>user_id</code> or <code>request_id</code> in a Prometheus label?</summary>

Every unique label tuple creates a time series, exploding memory and OOMing Prometheus.
</details>

<!-- id: ops-obs-counter-vs-gauge -->
<details>
<summary>Prometheus <code>Counter</code> vs. <code>Gauge</code>: how do their values behave?</summary>

Counters only increase (resetting on restart); gauges move up and down for current state.
</details>

<!-- id: ops-obs-counter-rate p1 -->
<details>
<summary>Why query a Prometheus <code>Counter</code> with <code>rate(...[5m])</code> instead of its raw value?</summary>

Computes per-second throughput and automatically handles counter resets on process restart.
</details>

<!-- id: ops-obs-histogram-vs-summary p1 -->
<details>
<summary>Why use a Prometheus <code>Histogram</code> instead of a <code>Summary</code> across multiple Pods?</summary>

Histogram buckets sum validly across Pods for fleet p99; per-Pod Summary quantiles cannot be averaged.
</details>

<!-- id: ops-obs-histogram-promql p2 -->
<details>
<summary>What PromQL pattern computes fleet-wide p99 from a Prometheus <code>Histogram</code>?</summary>

`histogram_quantile(0.99, sum by (le) (rate(metric_bucket[5m])))`
</details>

<!-- id: ops-obs-red-vs-use p1 -->
<details>
<summary>RED vs. USE monitoring checklists: what does each track?</summary>

RED (services): Rate, Errors, Duration. USE (hardware/OS): Utilization, Saturation, Errors.
</details>

<!-- id: ops-obs-prom-pull p1 -->
<details>
<summary>Why does Prometheus scrape <code>/metrics</code> (pull) instead of apps pushing metrics?</summary>

Detects dead targets immediately (`up == 0`) and stops traffic spikes from flooding monitoring.
</details>

<!-- id: ops-obs-traceparent -->
<details>
<summary>How does OpenTelemetry stitch spans across microservices into one trace?</summary>

Propagates `trace_id` and `parent_span_id` via the W3C `traceparent` header on outgoing RPCs.
</details>

<!-- id: ops-obs-log-trace-join p1 -->
<details>
<summary>Why attach <code>trace_id</code> to structured JSON logs?</summary>

Joins exact per-request error logs directly to the distributed trace waterfall.
</details>

<!-- id: ops-obs-tail-sampling p1 -->
<details>
<summary>Head-based vs. tail-based trace sampling?</summary>

Head samples at start (misses rare errors); tail decides at end to keep all errors/slowness.
</details>

<!-- id: ops-slo-sli-slo-sla -->
<details>
<summary>SLI vs. SLO vs. SLA?</summary>

SLI: measured good/total ratio; SLO: internal target; SLA: looser external contract with penalties.
</details>

<!-- id: ops-slo-error-budget-999 -->
<details>
<summary>How much 30-day downtime is a 99.9% vs. 99.99% SLO error budget?</summary>

43.2 minutes at 99.9%; 4.3 minutes at 99.99% (out of 43,200 minutes).
</details>

<!-- id: ops-slo-error-budget-policy p1 -->
<details>
<summary>How does an error budget govern release velocity?</summary>

Ship features while budget remains; freeze launches and prioritize reliability once exhausted.
</details>

<!-- id: ops-slo-why-not-100 p1 -->
<details>
<summary>Why is 100% reliability the wrong SLO target?</summary>

Cost rises exponentially near 100% while halting feature velocity—past what users even perceive.
</details>

<!-- id: ops-slo-burn-rate p1 -->
<details>
<summary>Why page on SLO burn rate instead of raw CPU &gt; 80%?</summary>

Fires on user-visible error-budget loss instead of noisy cause-based alerts when users feel nothing.
</details>

<!-- id: ops-slo-burn-rate-14 p2 -->
<details>
<summary>What does a burn rate of <code>14.4</code> mean for a 30-day error budget?</summary>

Burns 2% of the 30-day error budget in 1 hour—triggering an immediate page.
</details>

<!-- id: ops-slo-multi-window p2 -->
<details>
<summary>Why pair a long (1 h) and short (5 m) window in burn-rate alerts?</summary>

Catches sharp outages fast while auto-resolving quickly once a fix stops errors.
</details>

# Percentiles, Coordinated Omission, and Benchmarking

Most performance claims fail before optimization even begins—not because the code is hard, but because the measurement lies. Averages conceal slow outliers, closed-loop load generators quietly skip the very requests that waited during a server stall, and release compilers delete unconsumed benchmark loops. Measuring honestly is the prerequisite to proving any real speedup.

## 1. Starting From a Deceptive Dashboard: 29.9 ms Mean, 2-Second User Stalls

Suppose a backend serves 100 requests: 99 finish in 10 ms and 1 stalls for 2,000 ms.

| Statistic | Value on `99 × 10 ms + 1 × 2,000 ms` |
| --- | --- |
| Mean | `29.9 ms` (matches zero real requests) |
| Median (p50) | `10 ms` |
| p99 | `10 ms` (nearest-rank; `29.9 ms` interpolated; `2,000 ms` under 0-based floor index) |
| Max | `2,000 ms` |

Reporting "29.9 ms average latency" hides both facts: 99% of calls take 10 ms, and 1% wait two full seconds. Worse, when a frontend page fans out in parallel to 100 such microservices and waits for the slowest reply, the probability that **at least one** call hits that 1% tail is:

$$1 - (1 - 0.01)^{100} = 1 - 0.99^{100} \approx 63.4\%$$

A 1% backend tail turns into the user's **median** experience.

## 2. Throughput, Latency, Response Time, and Wall vs. CPU Time

| Metric | Definition | Typical unit |
| --- | --- | --- |
| **Throughput** | Operations completed per unit time | req/s, MB/s |
| **Service time** | Time the server actually spends executing the request | ms, µs |
| **Response time** | Total delay seen by the client: service time + queueing delay + network RTT | ms |
| **Latency** | Time for a single operation end to end (strictly, waiting delay prior to service) | ms, µs |

Queueing tightly couples latency to throughput: as arrival rate approaches capacity, queues grow nonlinearly and response time climbs steeply long before throughput hits its ceiling. **Always report latency alongside the throughput at which it was measured** ("p99 = 12 ms at 5,000 req/s")—latency at zero load means nothing.

Distinguish **wall-clock time** (real elapsed time) from **CPU time** (cycles a thread actually executed on a core). If a request takes **100 ms wall time** and **5 ms CPU time**, the other **95 ms** was spent **off-CPU** waiting on disk I/O, network sockets, mutex contention, or the OS run queue—completely invisible to a standard CPU profiler.

### Percentiles cannot be averaged

A **p99 latency of 50 ms** means 99% of requests finished faster than 50 ms and 1% were slower. Never compute a cluster's overall p99 by averaging each host's local p99: percentiles are non-linear order statistics. Merge raw **histograms** (HdrHistogram or Prometheus bucket counts) across all hosts first, then extract p99 from the merged distribution.

## 3. Coordinated Omission

Suppose you load-test a server at 100 req/s for 2 seconds, and during second `1..2` the server freezes completely for 1,000 ms (for example, a GC pause or disk fsync stall).

A naive **closed-loop** load generator runs in a loop: send one request → wait for response → send next request. The moment the server freezes at $t = 1.0\text{ s}$, the generator **freezes along with it**: it records only **1** slow request at `1,000 ms` and never generates the other **99** requests that real users would have sent during that second! The client coordinated with the server to omit the exact samples that would have been slow.

Compare what a naive closed-loop tool reports versus an honest **open-loop** generator (`wrk2`, `k6` arrival-rate executor, `vllm bench --request-rate`):

| Time window | Intended traffic (100 req/s) | Closed-loop tool records | Open-loop tool records |
| --- | --- | --- | --- |
| `0.0 s – 1.0 s` | 100 requests @ `1 ms` | 100 samples @ `1 ms` | 100 samples @ `1 ms` |
| `1.0 s – 2.0 s` (1 s freeze) | 100 requests arrive every 10 ms | **1 sample** @ `1,000 ms` (99 omitted!) | **100 samples** waiting `1,000 ms, 990 ms, 980 ms, …, 10 ms` |
| Reported p99 | — | `~1 ms` (completely false!) | **`~990 ms`** (true user wait) |

An **open-loop** load generator fires requests on a fixed arrival schedule independent of responses and measures every request's latency from its **intended scheduled send time**, capturing queueing delay truthfully. Closed-loop generators remain valid for finding **maximum sustainable throughput** (saturation testing), never for tail latency under target load.

## 4. Microbenchmark Traps

Suppose you benchmark a new C++ hash function under `-O2` and it prints `0.2 ns/call`—faster than a single CPU cycle. Almost certainly, the compiler proved the loop's result was unused and deleted the entire loop (**dead-code elimination**).

| Trap | What goes wrong | Fix |
| --- | --- | --- |
| **Dead-code elimination** | Unused result lets `-O2`/`-O3` delete the entire computation | Consume outputs with `benchmark::DoNotOptimize(val)` or fold into a printed checksum |
| **Constant folding** | Inputs known at compile time get precomputed before the program runs | Load or generate inputs at runtime |
| **No warmup** | First iterations pay one-time cold caches, minor page faults, JIT compilation, and CPU frequency ramp-up | Run and discard warmup iterations before starting the timer |
| **Tiny working set** | Small test input fits entirely inside L1/L2 cache, hiding production DRAM misses | Size benchmark datasets to match production memory footprints |
| **Single run** | Thermal throttling, turbo boost, and background OS tasks skew one run | Repeat multiple trials, report median + variance/percentiles, pin CPU affinity |
| **Timing nanosecond ops directly** | Clock resolution and `clock_gettime` overhead (~20 ns) dwarf the operation | Time a large batch of $N$ calls and divide by $N$ |
| **Benchmarking `-O0` debug builds** | Measures unoptimized stack spills and bounds checks that release builds remove | Always benchmark the exact release build (`-O2`/`-O3`) you ship |

Practice **active benchmarking**: attach a profiler or hardware-counter tool (`perf stat`, Instruments) *while* the benchmark runs to verify the CPU is actually executing the hot path you intended—rather than bottlenecking on the test harness, random-number generator, or an optimized-away empty loop.

## Further Reading

- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §1.6 (latency), §2.3 & §2.8 (latency, averages, percentiles), §12.1.3 & §12.3.2 (benchmarking failures, active benchmarking).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 2 ("Describing Performance": percentiles, tail latency amplification).
- [wrk2 README](https://github.com/giltene/wrk2) (coordinated omission and open-loop measurement).

## Q&A

<!-- id: arch-perf-latency-vs-throughput -->
<details>
<summary>Why must a latency figure always state the throughput it was measured at?</summary>

Queueing makes latency climb steeply as load nears capacity, so latency alone is meaningless.
</details>

<!-- id: arch-perf-response-vs-service p1 -->
<details>
<summary>How does client response time differ from service time?</summary>

Response time equals service time plus queueing and network delay.
</details>

<!-- id: arch-perf-wall-vs-cpu -->
<details>
<summary>A request takes 100 ms wall time and 5 ms CPU time. Where did the other 95 ms go?</summary>

Waiting off-CPU on I/O, locks, or the scheduler—invisible to a CPU profiler.
</details>

<!-- id: arch-perf-mean-hides-tail -->
<details>
<summary>Why does mean latency mislead when 99 requests take 10 ms and 1 takes 2,000 ms?</summary>

The 29.9 ms average matches no real request while hiding the 2-second tail outlier.
</details>

<!-- id: arch-perf-p99-def p2 -->
<details>
<summary>What does a p99 latency of 50 ms mean?</summary>

99% of requests finished faster than 50 ms; 1% were slower.
</details>

<!-- id: arch-perf-fanout -->
<details>
<summary>A page fans out to 100 backends, each slow 1% of the time. What fraction of loads are slow?</summary>

About 63% (`1 − 0.99¹⁰⁰`), turning backend p99 into the page's median experience.
</details>

<!-- id: arch-perf-percentile-merge -->
<details>
<summary>Why can't you average per-host p99s to compute a service's overall p99?</summary>

Percentiles aren't additive; merge raw histograms (HdrHistogram, Prometheus buckets) first, then compute p99.
</details>

<!-- id: arch-perf-coordinated-omission p1 -->
<details>
<summary>How does a closed-loop load generator hide a 1-second server stall?</summary>

It waits for the stalled response instead of sending scheduled traffic, omitting hundreds of slow requests.
</details>

<!-- id: arch-perf-open-loop p1 -->
<details>
<summary>How does an open-loop load generator (like <code>wrk2</code>) prevent coordinated omission?</summary>

Sends on a fixed arrival schedule regardless of responses and measures from intended send time.
</details>

<!-- id: arch-perf-closed-loop-ok p2 -->
<details>
<summary>When is a closed-loop load generator still valid to use?</summary>

Measuring maximum sustainable throughput, never tail latency under load.
</details>

<!-- id: arch-perf-dce p1 -->
<details>
<summary>A <code>-O2</code> microbenchmark runs 100× faster than expected. What likely happened?</summary>

Dead-code elimination deleted unused work; consume results via `benchmark::DoNotOptimize` or a printed checksum.
</details>

<!-- id: arch-perf-const-fold p2 -->
<details>
<summary>How do you stop compiler constant folding from precomputing a microbenchmark?</summary>

Feed inputs at runtime instead of compile-time constants.
</details>

<!-- id: arch-perf-warmup p1 -->
<details>
<summary>Why must a benchmark discard its first iterations?</summary>

Initial runs pay one-time cold caches, page faults, CPU frequency ramp-up, and JIT compilation.
</details>

<!-- id: arch-perf-working-set p1 -->
<details>
<summary>Why can benchmarking with a tiny input produce misleadingly fast latency?</summary>

The working set fits in L1/L2 cache, hiding production DRAM cache misses.
</details>

<!-- id: arch-perf-single-run p2 -->
<details>
<summary>Why is a single benchmark run unreliable even after warmup?</summary>

Frequency scaling, thermal throttling, and noisy neighbors skew it; repeat, report distributions, pin CPUs.
</details>

<!-- id: arch-perf-short-op p2 -->
<details>
<summary>Why shouldn't you time a single nanosecond-scale operation directly?</summary>

Clock resolution and timer call overhead dominate; time a large batch and divide.
</details>

<!-- id: arch-perf-debug-build p2 -->
<details>
<summary>Why are <code>-O0</code> debug-build benchmark numbers invalid for performance work?</summary>

They measure unoptimized overhead that release builds (`-O2`/`-O3`) completely remove.
</details>

<!-- id: arch-perf-active-bench p2 -->
<details>
<summary>What is active benchmarking?</summary>

Profiling the system while a benchmark runs to verify it stresses the intended bottleneck.
</details>

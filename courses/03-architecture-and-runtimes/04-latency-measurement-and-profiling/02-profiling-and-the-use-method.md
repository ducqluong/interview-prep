# Profiling, Flame Graphs, and the USE Method

Once honest measurements confirm a service is slow, guessing which function or subsystem to optimize usually wastes days on code that represents 2% of runtime. Hardware counters, sampling profilers, flame graphs, off-CPU analysis, and the USE method narrow any bottleneck systematically from whole host down to one hot line.

## 1. Starting From Intuition vs. Measurement

Suppose an HTTP server's throughput caps out at 4,000 req/s and CPU utilization hits 100%. Engineers guess the hash map is slow and spend a week replacing it—only to watch throughput stay at 4,000 req/s. A 30-second sampling profile reveals 50% of all CPU samples were sitting inside `parse_json`, while the hash map was only 5%.

Measure first, optimize only what dominates the profile.

## 2. Hardware Counters, Sampling, and Tracing

Three measurement mechanisms trade overhead against detail:

| Mechanism | How it works | Runtime overhead | Best for |
| --- | --- | --- | --- |
| **Hardware counters** (`perf stat`) | Reads CPU PMU registers counting cycles, instructions, cache misses, branch misses | Near zero | Diagnosing IPC, L1/L3 cache miss rate, branch mispredictions |
| **Sampling** (`perf record -F 99 -g`) | Interrupts the process at a fixed frequency (e.g., 99 Hz) and records the current call stack | Low, near-constant (~1–2%, safe in production) | Finding where on-CPU time is spent |
| **Tracing** (instrumentation, `strace`, full function entry/exit) | Logs every occurrence of a target event | Proportional to event rate (can severely distort hot paths — observer effect) | Exact call counts and latencies of infrequent or specific events |

```bash
# 1. Hardware counters: IPC, cache misses, branch misses
perf stat -e cycles,instructions,cache-misses,branch-misses ./bench

# 2. Sample call stacks (-g captures call graphs) at 99 Hz for 30 s
perf record -F 99 -g -p <pid> -- sleep 30
perf report
```

Note why `-F 99` (99 Hz) is preferred over `100` Hz: an odd frequency avoids locking in phase with periodic 10 ms kernel timers. On macOS, **Instruments' Time Profiler** and the **`sample`** CLI perform the exact same stack-sampling role as Linux `perf record`.

## 3. Reading Flame Graphs (On-CPU and Off-CPU)

A **flame graph** aggregates thousands of sampled call stacks into one visual map:

```mermaid
flowchart BT
    main["main: 100%"] --> handle["handle_request: 85%"]
    main --> other["other: 15%"]
    handle --> parse["parse_json: 50% (wide flat plateau)"]
    handle --> lookup["cache_lookup: 30%"]
    lookup --> hash["hash_key: 25%"]
```

Read every flame graph with four exact rules:

1. **Box width** = fraction of sampled stacks containing that function (**self + callees**). Wider means more total time.
2. **Vertical y-axis** = call stack depth (callers below, callees stacked on top).
3. **Horizontal x-axis** = **alphabetical** ordering of sibling frames—**not** chronological time. Identical stacks merge side by side so total width shows true cost.
4. **Plateaus vs. towers**:
   - A **wide box with a flat top** (nothing stacked above it, like `parse_json: 50%` or `hash_key: 25%`) is burning CPU **itself**—optimize here first.
   - A **wide box with a tall tower above it** (like `handle_request: 85%`) simply delegates work; the CPU time lives in the functions stacked above it.

### When the CPU flame graph is empty: Off-CPU analysis

Standard `perf record` samples only threads **actively executing on a CPU core**. If request wall-clock time is 100 ms while CPU time is only 5 ms, the CPU flame graph will completely hide the 95 ms bottleneck. Switch to **off-CPU profiling** (eBPF/BCC `offcputime`, which hooks kernel scheduler context switches to accumulate time spent blocked) or distributed tracing to reveal mutex waits, disk `fsync` stalls, socket reads, or run-queue scheduling delays.

## 4. The USE Method (and RED)

When a server's p99 triples and you do not yet know whether CPU, RAM, disk, network, or locks are saturated, walk every resource systematically with Brendan Gregg's **USE method**:

- **U — Utilization**: fraction of time a resource was busy (or fraction of capacity consumed).
- **S — Saturation**: amount of queued work waiting for the resource.
- **E — Errors**: count of error events reported by the resource.

| Resource | Utilization | Saturation | Errors | Linux command |
| --- | --- | --- | --- | --- |
| **CPU** | `%usr + %sys` busy (`mpstat -P ALL 1`) | Run-queue length `r` exceeding core count (`vmstat 1`) | Machine-check exceptions (`dmesg`) | `mpstat`, `vmstat 1` |
| **Memory** | Available RAM vs. used (`free -h`) | Page scanning / swap activity (`si`/`so` in `vmstat 1`), OOM kills | OOM killer / ECC errors (`dmesg`) | `free -h`, `vmstat 1`, `dmesg` |
| **Disk I/O** | Device busy `%util` | Queue depth (`avgqu-sz`) & wait time (`await`) | Device I/O errors (`dmesg`) | `iostat -xz 1` |
| **Network** | NIC throughput vs. link speed | Socket drops, retransmits, `Recv-Q`/`Send-Q` buildup | RX/TX drops, checksum errors | `ss -s`, `ip -s link`, `nstat` |

Checking **saturation** catches overload that **utilization** averages hide: a disk averaging 60% utilization over a 10-second interval can be 100% saturated with a 50-request queue during 2-second writeback bursts.

Pair **USE** (for hardware and OS resources) with **RED** for every request-serving endpoint: **R**ate (req/s), **E**rrors (error rate), and **D**uration (latency distribution).

## Further Reading

- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §2.5.9–2.5.10 (USE and RED methods), §6.7 (flame graphs), §13.1–13.2 (`perf`).
- Brendan Gregg, [Flame Graphs](https://www.brendangregg.com/flamegraphs.html) and [The USE Method](https://www.brendangregg.com/usemethod.html).

## Q&A

<!-- id: arch-perf-sampling-vs-tracing -->
<details>
<summary>Why is sampling profiling safe in production while full tracing often isn't?</summary>

Sampling has fixed low overhead (N interrupts/sec); tracing scales overhead with every recorded event.
</details>

<!-- id: arch-perf-perf-stat p1 -->
<details>
<summary>What does <code>perf stat</code> capture that a sampling profile misses?</summary>

Near-zero-overhead hardware counter totals: cycles, instructions (IPC), cache misses, and branch misses.
</details>

<!-- id: arch-perf-record-g p2 -->
<details>
<summary>In <code>perf record -F 99 -g</code>, what does the <code>-g</code> flag enable?</summary>

Call-graph stack capture, required to build flame graphs instead of flat function counts.
</details>

<!-- id: arch-perf-macos-tools p2 -->
<details>
<summary>What macOS tools serve the same role as Linux <code>perf record</code>?</summary>

Instruments' Time Profiler and the `sample` command-line utility.
</details>

<!-- id: arch-perf-flame-width -->
<details>
<summary>In a CPU flame graph, what does a box's horizontal width represent?</summary>

The share of sampled stacks containing that function (self plus callees).
</details>

<!-- id: arch-perf-flame-xaxis p1 -->
<details>
<summary>What does the horizontal x-axis order represent in a flame graph?</summary>

Alphabetical sorting of sibling frames, not chronological time.
</details>

<!-- id: arch-perf-flame-plateau p1 -->
<details>
<summary>What flame-graph shape points directly to a function burning CPU itself?</summary>

A wide box with a flat top (nothing stacked above it).
</details>

<!-- id: arch-perf-flame-tower p2 -->
<details>
<summary>In a flame graph, what does a wide box with a tall tower above it signify?</summary>

That function delegates work; the CPU cost lives in the functions stacked above it.
</details>

<!-- id: arch-perf-off-cpu -->
<details>
<summary>Wall time is high, but the CPU flame graph is quiet. What analysis comes next?</summary>

Off-CPU profiling (`offcputime` in BCC) or tracing to see I/O, lock, or scheduler waits.
</details>

<!-- id: arch-perf-use p1 -->
<details>
<summary>What do the letters of the USE method stand for?</summary>

Utilization, Saturation, and Errors, checked across every hardware or software resource.
</details>

<!-- id: arch-perf-cpu-saturation p2 -->
<details>
<summary>In the USE method, what Linux metric signals CPU saturation?</summary>

Run-queue length exceeding core count, shown by `vmstat`'s `r` column.
</details>

<!-- id: arch-perf-saturation p1 -->
<details>
<summary>Why check saturation when average utilization is only 60%?</summary>

Averages hide short bursts; queueing work exposes overload that 60% average utilization masks.
</details>

<!-- id: arch-perf-red p1 -->
<details>
<summary>What do the letters of the RED method stand for?</summary>

Rate, Errors, and Duration, measured per service endpoint.
</details>

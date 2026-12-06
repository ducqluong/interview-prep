# Architecture and Runtimes

What hardware and runtimes actually do with your code, built bottom-up from raw bits: binary/hex/UTF-8, two's complement and IEEE 754, struct alignment and padding, CPU pipelines/branch prediction/SIMD, caches/MESI/false sharing/NUMA, GPU memory and the roofline model, user-space allocators and garbage collection, and honest latency measurement and profiling.

## Supplemental Sources

- [Computer Systems: A Programmer's Perspective, 3rd edition](../../resources/books/computer-systems.pdf)
- [Systems Performance, 2nd edition](../../resources/books/systems-performance.pdf)
- [The Linux Programming Interface](../../resources/books/linux-programming-interface.pdf)
- [Designing Data-Intensive Applications, 2nd edition](../../resources/books/ddia.pdf)
- [What Every Programmer Should Know About Memory](https://www.akkadia.org/drepper/cpumemory.pdf)
- [Making Deep Learning Go Brrrr From First Principles](https://horace.io/brrr_intro.html)
- [Compiler Explorer](https://godbolt.org/)

## Modules

| # | Module | Lessons |
| --- | --- | --- |
| 01 | Data representation and memory layout | 1. [Binary, hex, endianness, and UTF-8](01-data-representation-and-memory-layout/01-binary-hex-endianness-and-utf8.md)<br>2. [Two's complement, IEEE 754, and ML floats](01-data-representation-and-memory-layout/02-twos-complement-and-ieee754.md)<br>3. [Alignment and struct padding](01-data-representation-and-memory-layout/03-alignment-and-struct-padding.md) |
| 02 | CPU execution, caches, NUMA, and GPU memory | 1. [CPU pipelines, branch prediction, and SIMD](02-cpu-execution-caches-numa-and-gpu-memory/01-cpu-pipelines-branch-prediction-and-simd.md)<br>2. [Caches, locality, false sharing, and NUMA](02-cpu-execution-caches-numa-and-gpu-memory/02-caches-locality-false-sharing-and-numa.md)<br>3. [GPU memory and the roofline model](02-cpu-execution-caches-numa-and-gpu-memory/03-gpu-memory-and-the-roofline-model.md) |
| 03 | Allocators and memory management | 1. [Allocators, arenas, and slabs](03-allocators-and-memory-management/01-allocators-arenas-and-slabs.md)<br>2. [Garbage collection](03-allocators-and-memory-management/02-garbage-collection.md) |
| 04 | Latency measurement and profiling | 1. [Percentiles, coordinated omission, and benchmarking](04-latency-measurement-and-profiling/01-percentiles-coordinated-omission-and-benchmarking.md)<br>2. [Profiling, flame graphs, and the USE method](04-latency-measurement-and-profiling/02-profiling-and-the-use-method.md) |

## Core Concepts

<span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> core · <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> production/interview fluency · <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> specialized/advanced.

### 1. Data Representation & Memory Layout
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Binary, hexadecimal (4 bits per hex digit), & unsigned byte range (`0–255`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Little-endian vs. big-endian (network byte order, `htonl`/`ntohl`/`std::byteswap`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> ASCII vs. UTF-8 (1–4 bytes, self-synchronizing `10xxxxxx`, byte-length vs. character truncation)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Two's complement (negative top-bit weight, `~x + 1`, asymmetric `INT_MIN` UB, sign extension)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> IEEE 754 FP32/FP64 (sign/exponent/fraction, `0.1 + 0.2 != 0.3`, $2^{24}$ / $2^{53}$ exact-int ceiling, integer cents for money)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Alignment (`alignof`), struct internal/tail padding, member reordering, & `alignas(64)`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Special floats ($\pm 0$, $\pm \infty$, `NaN != NaN`, subnormal 10–100× microcode cliff & FTZ/DAZ)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> ML float formats (FP16 vs. BF16 8-bit exponent vs. FP8 E4M3/E5M2)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `#pragma pack(1)` misaligned-load & UB-reference hazards

### 2. CPU Execution, Caches, NUMA & GPU Memory
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Fetch-decode-execute loop, registers, cores vs. SMT, pipelining, out-of-order execution, & IPC
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Branch prediction (~15–20 cycle mispredict flush, sorted vs. unsorted, branchless `cmov`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Memory latency ladder (L1 ~1 ns, L2 ~4 ns, L3 ~20 ns, DRAM ~100 ns, NVMe ~50 µs, DC ~500 µs, WAN ~150 ms)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Cache lines (64 B x86 / 128 B Apple Silicon), spatial/temporal locality, row-major order, & AoS vs. SoA
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> MESI cache coherence & false sharing (isolated via `alignas(64)` / `std::hardware_destructive_interference_size`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> CPU (latency) vs. GPU (throughput, SIMT warps), GPU memory hierarchy (SRAM/HBM/NVLink/PCIe), & roofline model (GEMV decode vs. GEMM prefill/batching)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> SIMD (AVX2 256-bit / NEON 128-bit) & auto-vectorization blockers
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Set-associative caches (tag/index/offset) & power-of-two conflict misses
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> NUMA remote latency (1.5–2×) & Linux first-touch allocation policy
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Warp divergence & FlashAttention SRAM kernel fusion

### 3. Allocators & Garbage Collection
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> OS page allocation (`brk`/`sbrk` vs. `mmap`, 4 KB / 16 KB pages, 128 KB threshold) & per-block headers
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Internal vs. external fragmentation & sticky RSS after load spikes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Segregated size-class free lists, coalescing, & boundary tags
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Bump (arena) allocators (`(offset + align - 1) & ~(align - 1)`, bulk reset, skipped destructors, `std::pmr::monotonic_buffer_resource`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Tracing GC (roots, mark-and-sweep, copying, generational) vs. reference counting & STW tail-latency impact
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Slab allocators & per-CPU / per-thread caches (TCMalloc, jemalloc, cross-thread free slowdown)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Tri-color concurrent marking, write barriers, & Go/ZGC/Shenandoah vs. G1 pause profiles

### 4. Latency Measurement & Profiling
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Throughput vs. latency, response time vs. service time, & wall-clock vs. CPU time
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Percentiles (p50/p99), tail amplification ($1 - 0.99^{100}$), & merging raw histograms (never averaging p99s)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Coordinated omission (closed-loop vs. open-loop `wrk2` load generation)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Microbenchmark traps (dead-code elimination `DoNotOptimize`, constant folding, warmup, working set, `-O0`, active benchmarking)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Sampling (`perf record -F 99 -g`, macOS Instruments/`sample`) vs. tracing vs. hardware counters (`perf stat`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Reading flame graphs (width, alphabetical x-axis, flat plateaus vs. towers) & off-CPU analysis
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> USE method (Utilization, Saturation, Errors) vs. RED method (Rate, Errors, Duration)

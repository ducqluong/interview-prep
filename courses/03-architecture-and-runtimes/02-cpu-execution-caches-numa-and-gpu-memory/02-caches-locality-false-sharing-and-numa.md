# Caches, Locality, False Sharing, and NUMA

A CPU core executes several instructions per nanosecond, but fetching one uncached value from main DRAM takes roughly 100 nanoseconds—the time of a few hundred instructions. Nearly all real-world CPU performance hinges on keeping hot data inside cache lines, avoiding cache-set thrashing and multi-core false sharing, and keeping threads local to their NUMA socket's memory.

## 1. Starting From Two Loops: Row-Major vs. Column-Major

Sum every element of a $4{,}096 \times 4{,}096$ matrix of `int`s (64 MB) in two ways:

```cpp
// Row-major: adjacent memory addresses (stride = 4 bytes)
for (int i = 0; i < N; ++i)
    for (int j = 0; j < N; ++j)
        sum += m[i][j];

// Column-major: jumps an entire row every step (stride = 16,384 bytes)
for (int j = 0; j < N; ++j)
    for (int i = 0; i < N; ++i)
        sum += m[i][j];
```

Both perform the exact same $16.7\text{ million}$ additions, yet the column-major loop runs **$10\times$ slower**. Understanding the memory latency ladder, cache lines, and set associativity explains why.

## 2. The Memory Latency Ladder

Every step away from the CPU core grows roughly $10\times$ larger and $3\times$–$10\times$ slower:

| Level | Typical capacity | Latency | Scope |
| --- | --- | --- | --- |
| Registers | Few hundred bytes | $0$ cycles | Inside core |
| L1 cache (I + D) | 32–128 KB | $\sim 1\text{ ns}$ ($\sim 4$ cycles) | Private per core |
| L2 cache | 256 KB–16 MB | $\sim 4\text{ ns}$ | Per core or cluster |
| L3 cache (LLC) | 8–100 MB | $10\text{–}40\text{ ns}$ | Shared across cores on socket |
| DRAM | GBs–TBs | $\sim 100\text{ ns}$ | Main system memory |
| NVMe SSD read | TBs | $10\text{–}100\ \mu\text{s}$ | Local flash storage |
| Same-datacenter RTT | — | $\sim 500\ \mu\text{s}$ | Network hop inside DC |
| Spinning disk seek | TBs | $2\text{–}10\text{ ms}$ | Mechanical actuator |
| Cross-continent RTT | — | $\sim 150\text{ ms}$ | Speed of light in fiber |

One DRAM cache miss ($\sim 100\text{ ns}$) costs as much time as **a few hundred CPU instructions**. One million random DRAM reads take $\sim 100\text{ ms}$; one million sequential reads of a 4 MB array hit L2/L3 and hardware prefetching and finish in under $1\text{ ms}$.

## 3. Cache Lines, Locality, AoS vs. SoA, and Set Conflicts

Caches never fetch a single byte from DRAM; they transfer fixed-size **cache lines**:

- **64 bytes** on x86-64 and most ARM servers.
- **128 bytes** on Apple M-series CPUs.

Touching `m[i][0]` loads `m[i][0]` through `m[i][15]` (all 16 `int`s in that 64-byte line) at once, and the hardware prefetcher streams upcoming sequential lines ahead of demand.

| Locality kind | Meaning | Code pattern |
| --- | --- | --- |
| **Spatial locality** | Nearby addresses are accessed soon after one another | Sequential array scans (`m[i][j]` with `j` inner), contiguous flat hash tables |
| **Temporal locality** | The exact same address is reused repeatedly within a short window | Loop accumulators, hot lookup tables, tiled matrix blocks |

### Array of Structs (AoS) vs. Struct of Arrays (SoA)

Suppose a hot loop checks only `particle.alive` across 1,000,000 64-byte `Particle` structs:

- **AoS** (`std::vector<Particle>`): each 64-byte cache line holds 1 `alive` byte plus 63 bytes of unused position/velocity fields—wasting 98% of cache bandwidth.
- **SoA** (`struct Particles { std::vector<uint8_t> alive; std::vector<float> x, y, z; };`): each 64-byte cache line holds **64 `alive` flags**, cutting memory traffic $64\times$ and unlocking SIMD vectorization.

### Set-associative caches and power-of-two conflict misses

Caches divide storage into **sets**, each holding a small number of slots (**ways**, typically 8–16). Every physical memory address splits into three bit fields:

- **High bits — Tag**: identifies which memory block currently occupies the slot.
- **Middle bits — Set index**: selects which single set the address maps to.
- **Low bits — Offset**: selects the byte within the 64-byte cache line (bottom 6 bits for 64 B).

For a 32 KB 8-way L1 cache with 64-byte lines, there are $32{,}768 / (8 \times 64) = 64$ sets, so addresses separated by multiples of $64 \times 64 = 4{,}096\text{ bytes}$ share the exact same set index. Walking column-by-column down a $4{,}096$-byte-wide matrix maps **every** access into Set 0, evicting live lines after just 8 accesses while the other 63 sets sit completely empty (**conflict misses**). Padding row widths slightly off powers of two (e.g., `4096 + 16`) spreads accesses across all sets.

## 4. MESI Cache Coherence and False Sharing

Every core has its own private L1/L2 cache, so multiple cores can cache copies of the same 64-byte line. Hardware keeps caches coherent with the **MESI protocol**, tagging every cached line with one of four states:

| State | Meaning |
| --- | --- |
| **Modified (M)** | Only this core holds the line, and it has been written (**dirty** vs. DRAM) |
| **Exclusive (E)** | Only this core holds the line, and it matches DRAM (**clean**) |
| **Shared (S)** | Multiple cores hold clean read-only copies |
| **Invalid (I)** | Copy is stale; reading or writing misses and fetches from peer/DRAM |

Before a core can write to a line in state **Shared**, hardware must broadcast an **invalidation** to every other core holding that line (moving their copies to **Invalid**) so the writer acquires exclusive **Modified** ownership.

### Worked trace: false sharing on packed counters

Suppose 8 threads increment their own private counters stored adjacently in `std::atomic<int64_t> counters[8];`. All 8 counters ($8 \times 8 = 64\text{ bytes}$) live inside **one single 64-byte cache line**:

```mermaid
flowchart LR
    subgraph line["One 64-byte cache line"]
        c0["counters[0] (Core A writes)"]
        c1["counters[1] (Core B writes)"]
    end
    A["Core A L1"] <-. "invalidate & bounce on every write" .-> B["Core B L1"]
    line --- A
    line --- B
```

| Step | Action | Core A L1 state | Core B L1 state | Hardware traffic |
| --- | --- | --- | --- | --- |
| 1 | Core A writes `counters[0]++` | **Modified** | Invalid | Core A owns line |
| 2 | Core B writes `counters[1]++` | **Invalid** (invalidated!) | **Modified** | Full cache-line transfer A → B (~40–80 ns stall) |
| 3 | Core A writes `counters[0]++` | **Modified** | **Invalid** (invalidated!) | Full cache-line transfer B → A (~40–80 ns stall) |

The threads share **zero logical data**, yet every write invalidates the other core's cache line, serializing all 8 threads so 8 cores run **slower than 1 core**.

The fix isolates each counter onto its own cache line using `alignas(64)` (or `128` on Apple M-series, or `std::hardware_destructive_interference_size`):

```cpp
struct alignas(64) AlignedCounter {
    std::atomic<int64_t> value{0};
};
AlignedCounter counters[8];  // each counter owns its own 64-byte line
```

Every sharded concurrent structure—including sharded block caches and per-core metric tables—must cache-line-align its shard headers to avoid false sharing.

## 5. NUMA (Non-Uniform Memory Access)

Multi-socket servers attach separate DRAM banks directly to each CPU socket. A core accesses its own socket's **local DRAM** in $\sim 100\text{ ns}$, while reaching another socket's **remote DRAM** over the inter-socket interconnect costs **$1.5\times$–$2\times$ longer** and shares limited interconnect bandwidth.

Linux places physical pages using a **first-touch policy**: a virtual page is allocated on the NUMA node of whichever thread writes to it first. If a single main thread `memset`s a 16 GB buffer on Socket 0 and then spawns worker threads on Socket 1, **every single memory access** from Socket 1 workers pays the remote NUMA penalty.

Two fixes eliminate remote NUMA traffic:

1. **Parallel first-touch initialization**: let each worker thread allocate and zero its own partition after pinning threads to cores.
2. **Explicit NUMA placement**: bind processes and memory policies per node via `numactl --cpunodebind=0 --membind=0` or `libnuma`.

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §6.2–6.5 (locality, memory hierarchy, set-associative caches, cache-friendly code).
- Ulrich Drepper, ["What Every Programmer Should Know About Memory"](https://www.akkadia.org/drepper/cpumemory.pdf): §3.3.4 (MESI), §5 (NUMA), §6.4.1 (false sharing).
- ["Latency Numbers Every Programmer Should Know"](https://gist.github.com/jboner/2841832).

## Q&A

<!-- id: arch-cpu-latency-ladder -->
<details>
<summary>Order-of-magnitude latencies for L1, L2, L3, and DRAM accesses?</summary>

~1 ns (L1), ~4 ns (L2), 10–40 ns (L3), ~100 ns (DRAM).
</details>

<!-- id: arch-cpu-io-latency -->
<details>
<summary>Order-of-magnitude latencies for NVMe read, same-DC RTT, HDD seek, and cross-continent RTT?</summary>

10–100 µs (NVMe), ~500 µs (DC), 2–10 ms (HDD), ~150 ms (cross-continent).
</details>

<!-- id: arch-cpu-miss-cost -->
<details>
<summary>Roughly how many instructions' worth of time does one DRAM cache miss cost?</summary>

A few hundred: ~100 ns while a core retires several instructions per nanosecond.
</details>

<!-- id: arch-cache-line-size -->
<details>
<summary>What is the cache-line size on x86-64 vs. Apple M-series CPUs?</summary>

64 bytes on x86-64 (and most ARM servers); 128 bytes on Apple M-series.
</details>

<!-- id: arch-cache-spatial-temporal -->
<details>
<summary>Spatial vs. temporal locality?</summary>

Spatial reuses nearby addresses (array scans); temporal reuses the exact same address soon.
</details>

<!-- id: arch-cache-loop-order -->
<details>
<summary>Why is looping columns-outer over a large C++ matrix up to 10× slower?</summary>

C++ is row-major, so stepping down a column jumps rows and wastes loaded cache lines.
</details>

<!-- id: arch-cache-aos-vs-soa p1 -->
<details>
<summary>Why does Struct of Arrays (SoA) beat Array of Structs (AoS) when a hot loop reads one field?</summary>

Packs only the hot field contiguously into cache lines, maximizing bandwidth and enabling SIMD.
</details>

<!-- id: arch-cache-addr-bits p2 -->
<details>
<summary>How does a set-associative cache split an address into tag, index, and offset?</summary>

High bits = tag (line ID), middle bits = set index, low bits = byte offset.
</details>

<!-- id: arch-cache-set-conflict p2 -->
<details>
<summary>Why can a power-of-two stride thrash L1 cache while most sets sit empty?</summary>

Addresses sharing index bits map to one set (conflict misses); pad rows to break it.
</details>

<!-- id: arch-cache-mesi-m-vs-e p2 -->
<details>
<summary>In MESI cache coherence, how does Modified differ from Exclusive?</summary>

Both give sole ownership to one core; Modified is dirty, Exclusive is clean.
</details>

<!-- id: arch-cache-mesi-write p1 -->
<details>
<summary>Under MESI, what must happen before a core writes a Shared cache line?</summary>

It invalidates all other cores' copies to gain exclusive ownership, transitioning to Modified.
</details>

<!-- id: arch-cache-false-sharing -->
<details>
<summary>What causes false sharing between threads?</summary>

Threads writing independent variables on the same cache line, bouncing invalidations between cores.
</details>

<!-- id: arch-cache-false-sharing-fix p1 -->
<details>
<summary>How do you eliminate false sharing between per-thread counters in C++?</summary>

Pad each counter to a cache line: `alignas(64)` (128 on Apple M) or `std::hardware_destructive_interference_size`.
</details>

<!-- id: arch-numa-remote p1 -->
<details>
<summary>What latency penalty does a NUMA thread pay to read another socket's RAM?</summary>

Roughly 1.5–2× slower than local DRAM across the inter-socket interconnect.
</details>

<!-- id: arch-numa-first-touch p2 -->
<details>
<summary>Why does initializing a shared buffer on one thread slow down dual-socket workers?</summary>

Linux first-touch places every page on the initializer's NUMA node, forcing remote reads.
</details>

<!-- id: arch-numa-fix p2 -->
<details>
<summary>How do you prevent remote NUMA traffic caused by single-thread buffer initialization?</summary>

Initialize each partition on its worker thread, or pin/allocate per node via `numactl`/`libnuma`.
</details>

# Garbage Collection

Managed runtimes (Java, Go, C#, Python) eliminate manual `free` bugs and use-after-free crashes by reclaiming unreachable memory automatically. In exchange, garbage collection shifts memory management into background or stop-the-world runtime work that directly shapes p99.9 tail latency and distributed-system timeouts.

## 1. Starting From a Tail-Latency Mystery: 10 ms p50, 60 ms p99.9

Suppose a Java backend serves normal requests in 10 ms (p50), yet every 8 seconds p99.9 spikes sharply to 60 ms across dozens of simultaneous requests—and occasionally a leader node loses its distributed lock lease and triggers a retry storm.

Nothing changed in the database or network. The runtime hit a **50 ms stop-the-world (STW) garbage-collection pause**, freezing every application thread at once so every in-flight request stalled for 50 ms on top of its 10 ms service time. Understanding how collectors find garbage, compact heaps, and run concurrently explains why those pauses happen and how modern runtimes shrink them.

## 2. Reachability, Reference Counting, and Tracing Algorithms

A **tracing garbage collector** defines live memory by reachability: start from the **roots**—every active **thread stack**, **global/static variable**, and **CPU register**—and walk every pointer graph outward. Anything unreachable from roots is garbage.

Four core strategies trade throughput, memory overhead, fragmentation, and pause time:

| Strategy | Mechanism | Strengths | Weaknesses |
| --- | --- | --- | --- |
| **Reference counting** | Each object stores a counter incremented/decremented on pointer copy/drop; freed when count hits `0` | Immediate, deterministic reclamation | **Leaks reference cycles** (`A → B → A` stays at count 1); atomic increment/decrement overhead on shared objects |
| **Mark-and-sweep** | Phase 1: traverse from roots and mark reachable objects. Phase 2: sweep unmarked objects onto free lists | Reclaims reference cycles cleanly | Leaves surviving objects in place, causing **external fragmentation** |
| **Copying (semi-space)** | Split heap into `From` and `To` halves; copy live objects contiguously into `To`, update pointers, swap halves | Eliminates fragmentation; allocation becomes an $O(1)$ bump pointer; work scales with *live* objects only | Requires **$2\times$ memory** (half the heap sits empty) |
| **Generational** | Partition heap into **young** and **old** generations; collect young frequently via copying, old rarely | Exploits the **weak generational hypothesis** ("most objects die young") so minor GCs copy only a tiny surviving fraction | Needs a remembered set / write barrier to track old→young pointers |

## 3. Tri-Color Concurrent Marking and Write Barriers

Stopping every application thread (STW) to trace a 32 GB heap takes hundreds of milliseconds. Modern collectors mark **concurrently** while application threads keep mutating pointers, using the **tri-color abstraction**:

```mermaid
flowchart LR
    B["Black: visited AND all outgoing pointers scanned"] --> G["Gray: visited, outgoing pointers still queued"]
    G --> W["White: not yet visited (garbage if still white at end)"]
```

- **White**: unvisited candidate garbage.
- **Gray**: discovered live object whose outgoing pointers have not all been scanned yet.
- **Black**: fully scanned live object (will not be re-scanned).

### Why a write barrier is mandatory

Suppose during concurrent marking, the collector has finished scanning Black object `A` and has not yet scanned Gray object `B` (which currently points to White object `C`). While the collector is busy elsewhere, an application thread executes two lines:

1. `A.ref = C` (stores pointer to White `C` inside already-scanned **Black** `A`).
2. `B.ref = null` (deletes the only Gray path to `C`).

Without intervention, the collector never rescans Black `A`, finishes Gray `B` (seeing `null`), and **wrongly frees live object `C`**!

Concurrent collectors prevent this with a **write barrier**—a tiny compiler-emitted hook run on pointer writes during marking that intercepts `A.ref = C` and shades `C` (or `A`) **Gray** (e.g., Dijkstra insertion barrier or Yuasa snapshot-at-the-beginning deletion barrier), guaranteeing no live object is ever hidden behind a Black node.

## 4. Production Collectors and Distributed Tail Effects

Different production runtimes sit at different points on the throughput-versus-pause curve:

| Collector / Runtime | Architecture | Typical STW pause |
| --- | --- | --- |
| **Java G1** | Region-based generational; marks concurrently, but evacuates/compacts regions in STW pauses | Tens to hundreds of ms |
| **Go GC** | Non-moving concurrent tri-color mark-sweep with write barrier | Sub-millisecond (~0.1–0.5 ms) |
| **Java ZGC / Shenandoah** | Concurrent marking **and** concurrent compaction/relocation (using load/colored-pointer barriers) | Sub-millisecond even on multi-hundred-GB heaps |

Even a rare 50–500 ms STW pause carries amplified consequences in distributed services:

1. **Direct p99/p99.9 spike**: every request in flight during a 50 ms pause inherits the full stall simultaneously.
2. **Timeout and retry storms**: callers with aggressive 100 ms timeouts retry during a pause, piling duplicate traffic onto the node the instant it wakes up.
3. **False leader failure**: a long GC pause delays heartbeats past a distributed lock or consensus lease timeout; the cluster elects a new leader while the paused old leader wakes up thinking it still holds the lease.

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §9.10 (garbage collection basics, mark-and-sweep).
- [A Guide to the Go Garbage Collector](https://tip.golang.org/doc/gc-guide).
- OpenJDK [ZGC](https://wiki.openjdk.org/display/zgc/Main) and G1 collector tuning documentation.

## Q&A

<!-- id: arch-gc-roots -->
<details>
<summary>What three root sources does a tracing garbage collector start from?</summary>

Thread stacks, global/static variables, and CPU registers.
</details>

<!-- id: arch-gc-refcount -->
<details>
<summary>What are reference counting's two main weaknesses as a general GC?</summary>

Leaks reference cycles and pays count-update overhead (atomic when shared across threads).
</details>

<!-- id: arch-gc-mark-sweep -->
<details>
<summary>Why does mark-and-sweep reclaim reference cycles that reference counting leaks?</summary>

It marks only objects reachable from roots and sweeps everything unreachable, ignoring internal cycles.
</details>

<!-- id: arch-gc-mark-sweep-frag p1 -->
<details>
<summary>What memory problem does plain mark-and-sweep leave behind after reclaiming garbage?</summary>

External fragmentation, because surviving objects stay in place without compaction.
</details>

<!-- id: arch-gc-copying p1 -->
<details>
<summary>What is the trade-off of a copying garbage collector?</summary>

Compacts live objects for bump-pointer allocation and zero fragmentation, at the cost of 2× space.
</details>

<!-- id: arch-gc-generational p1 -->
<details>
<summary>What empirical observation makes generational GC cheap?</summary>

Most objects die young, so frequent small young-generation collections reclaim most garbage cheaply.
</details>

<!-- id: arch-gc-tricolor-barrier p2 -->
<details>
<summary>Why does concurrent tri-color GC need a write barrier on pointer stores?</summary>

Prevents an app thread from hiding an unscanned white object inside an already-scanned black object.
</details>

<!-- id: arch-gc-concurrent-vs-g1 p2 -->
<details>
<summary>How do Go's GC, ZGC, and Shenandoah achieve sub-millisecond pauses compared to Java's G1?</summary>

They collect mostly concurrently, whereas G1 still runs STW evacuation pauses of tens–hundreds of ms.
</details>

<!-- id: arch-gc-stw-tail p1 -->
<details>
<summary>How does a 50 ms stop-the-world GC pause show up in a 10 ms-p50 service?</summary>

All in-flight requests stall together, spiking p99/p99.9 latency and risking timeout-driven retry storms.
</details>

<!-- id: arch-gc-copying-work p2 -->
<details>
<summary>A copying collector's work scales with what?</summary>

The live objects it copies, not the garbage it leaves behind.
</details>

<!-- id: arch-gc-remembered-set p2 -->
<details>
<summary>Why does a generational collector need a remembered set?</summary>

To find old-to-young pointers without scanning the whole old generation.
</details>

<!-- id: arch-gc-gray p2 -->
<details>
<summary>In tri-color marking, what is a gray object?</summary>

Discovered as reachable, but its outgoing pointers aren't all scanned yet.
</details>

<!-- id: arch-gc-white-end p2 -->
<details>
<summary>What happens to objects still white when marking finishes?</summary>

They are unreachable garbage and get reclaimed.
</details>

<!-- id: arch-gc-zgc-concurrent p2 -->
<details>
<summary>What do ZGC and Shenandoah run concurrently that G1 does in a pause?</summary>

Compaction and relocation, using load or colored-pointer barriers.
</details>

<!-- id: arch-gc-go-nonmoving p2 -->
<details>
<summary>Does Go's garbage collector compact the heap?</summary>

No: it is a non-moving concurrent mark-sweep collector.
</details>

<!-- id: arch-gc-lease-loss p1 -->
<details>
<summary>How can a long GC pause create two leaders?</summary>

Missed heartbeats expire the lease, so a new leader is elected while the old one sleeps.
</details>

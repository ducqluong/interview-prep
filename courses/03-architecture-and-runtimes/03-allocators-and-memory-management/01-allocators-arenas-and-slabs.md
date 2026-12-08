# Allocators, Arenas, and Slabs

`new` and `malloc` look like a single language operation, yet behind them sits a sophisticated user-space memory manager carving OS pages into blocks, chasing free lists, and synchronizing across threads. Understanding how general-purpose allocators work—and when to replace them with a bump arena or slab allocator—eliminates both allocation bottlenecks and mysterious RSS bloat.

## 1. Starting From a Hot-Path Bottleneck: 1 Million Small Entries

Suppose an in-memory storage engine inserts 1,000,000 32-byte key-value nodes into a memtable that will be flushed to disk and discarded together 10 seconds later.

- Calling `new Node` a million times pays 1,000,000 general-purpose allocator lookups (tens to hundreds of nanoseconds each), 8–16 MB of hidden per-allocation headers, scattered pointers across memory, and 1,000,000 individual `delete` calls on flush.
- Allocating the exact same 1,000,000 nodes from a **bump (arena) allocator** advances one integer offset per entry (~2 instructions), packs every node contiguously in cache lines, and reclaims all 32 MB in **$O(1)$** by resetting the offset to `0`.

## 2. How `malloc` Gets Memory From the OS

The operating system hands out virtual memory only in whole **pages** (**4 KB** on x86-64 Linux, **16 KB** on Apple Silicon) via syscalls costing hundreds of nanoseconds to microseconds. Calling the kernel for every 24-byte allocation would cripple every program, so the user-space allocator sits between your code and the OS:

```mermaid
flowchart LR
    U["App code: new / malloc(24)"] --> A["User-space allocator (size classes, free lists, caches)"]
    A -- "rarely: refill pages" --> K["Kernel: brk/sbrk (grow heap) or mmap (map region)"]
    K --> P["Physical RAM frames (backed on first page touch)"]
```

- **`brk` / `sbrk`**: moves the end ("program break") of the single contiguous classic heap up or down.
- **`mmap`**: maps an independent virtual-memory region anywhere in the process address space.

In glibc `malloc`, small allocations come from `brk` (main arena) or `mmap`-backed secondary thread arenas, while large allocations above an initial **128 KB** threshold (which adapts upward dynamically) bypass the heap and go directly to `mmap`. That asymmetry explains a classic production surprise: freeing a single 1 MB block calls `munmap` and shrinks RSS immediately, whereas freeing a million 32-byte blocks returns them to user-space free lists without necessarily shrinking RSS.

Because `free(p)` takes no size argument, general-purpose allocators store an **8–16 byte size header** immediately before the returned pointer `p`. A small heap buffer overrun that writes past the end of block A overwrites block B's allocator header—corrupting heap metadata and causing a crash much later inside an unrelated `malloc` or `free`.

## 3. Fragmentation and Free-List Mechanics

| Kind | What is wasted | Example |
| --- | --- | --- |
| **Internal fragmentation** | Unused space *inside* an allocated block | Requesting 17 bytes and receiving a 32-byte size-class slot |
| **External fragmentation** | Total free space is large, but split into non-contiguous gaps too small to satisfy a request | 1 GB total free RAM, yet no contiguous 64 KB gap |

External fragmentation also causes **sticky RSS**: after a traffic spike ends, live usage drops from 6 GB back to 1 GB, yet RSS stays near 6 GB because scattered surviving objects pin a handful of bytes on almost every 4 KB page, preventing the allocator from releasing those pages back to the OS.

### Placement, splitting, coalescing, and segregated lists

Classic general-purpose allocators track free blocks in lists:

- **Placement**: **first-fit** grabs the first free block large enough; **best-fit** scans for the smallest block that fits (less leftover waste, slower scan). The allocator splits off unused remainder bytes back onto the free list.
- **Coalescing and boundary tags**: on `free(p)`, merging adjacent free neighbors fights external fragmentation. Checking the *next* block only needs `p`'s size header; checking the *previous* block in $O(1)$ uses a **boundary tag**—a footer copy of the size/allocated bits placed at the end of every block.

| Free-list structure | Allocation cost | Role |
| --- | --- | --- |
| Implicit (walk every block header) | $O(\text{all blocks})$ | Teaching model only |
| Explicit (doubly linked list embedded inside free blocks) | $O(\text{free blocks})$ | Skips allocated blocks |
| **Segregated** (one free list per **size class**: 16, 32, 48, 64, 80, …) | $\approx O(1)$ | Backbone of every production allocator |

Size classes accept minor internal fragmentation (rounding 17 B up to 32 B) in exchange for $O(1)$ class lookup and dense page packing.

## 4. Arena (Bump) Allocators

When a group of objects share one lifetime—per-request scratch buffers, compiler ASTs, or an LSM memtable whose entries all die together upon flush—an **arena (bump) allocator** eliminates per-object tracking completely:

```cpp
struct Arena {
    char* buf;
    size_t cap;
    size_t offset = 0;

    void* alloc(size_t bytes, size_t align = alignof(std::max_align_t)) {
        // Round offset up to the next multiple of power-of-two align
        size_t aligned = (offset + align - 1) & ~(align - 1);
        if (aligned + bytes > cap) return nullptr;
        offset = aligned + bytes;
        return buf + aligned;
    }

    void reset() { offset = 0; }  // O(1) bulk reclaim
};
```

Trace a 64-byte arena with 8-byte alignment:

| Step | Operation | Aligned start | New `offset` | Buffer `0..63` |
| --- | --- | --- | --- | --- |
| Start | — | — | `0` | empty |
| 1 | `alloc(24, 8)` | `0` | `24` | `[A: 0..23]` |
| 2 | `alloc(10, 8)` | `24` | `34` | `[A][B: 24..33]` |
| 3 | `alloc(16, 8)` | `(34 + 7) & ~7 = 40` | `56` | `[A][B][pad: 34..39][C: 40..55]` |
| 4 | `reset()` | — | `0` | all free |

Arena allocation executes in a handful of instructions, keeps sibling objects contiguous in L1/L2 cache, and has zero external fragmentation. Its two constraints are strict:

1. **No early per-object free**: memory only returns on `reset()`, making arenas unsuitable for long-lived caches with churn (like an LRU cache).
2. **No automatic destructors**: resetting `offset = 0` skips C++ destructors, so objects owning external resources (file descriptors, `std::string` heap buffers) leak unless you call `~T()` explicitly or store trivially destructible types.

C++17 provides a standard bump allocator as `std::pmr::monotonic_buffer_resource`.

## 5. Slabs and Per-Thread / Per-CPU Caches

A **slab allocator** dedicates entire OS pages to a single fixed-size object type (e.g., 256-byte inodes or sockets in the Linux kernel). Every slot on the page has identical size, yielding **zero external fragmentation** and **zero per-object size headers** (free slots form an intrusive linked list inside the slots themselves).

In multithreaded programs, a single global allocator lock becomes a severe scalability bottleneck. Modern general-purpose allocators eliminate global lock contention with thread-local or CPU-local front-end caches:

| Allocator | Front-end caching design | Notable users |
| --- | --- | --- |
| glibc `ptmalloc` | Multiple arenas + small per-thread cache (`tcache`) | Linux default |
| **TCMalloc** | **Per-CPU** size-class caches refilled in batches from a central heap | Google services |
| **jemalloc** | **Per-thread** caches backed by multiple arenas; strong fragmentation control | FreeBSD, Meta, RocksDB |
| **mimalloc** | Per-thread pages with free lists sharded per page | Microsoft |

The fast path hits the local cache with zero locks or atomics. Watch out for **cross-thread producer-consumer frees**: when Thread A allocates every request object and Thread B frees it, freed blocks cannot stay in Thread B's local cache indefinitely—they must travel back to Thread A's owning cache/arena across a slower synchronized path.

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §9.9 (dynamic memory allocation, fragmentation, free lists, boundary tags).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §7.1.1–7.1.3 (`brk`, `malloc`, `free`).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §7.2.8 (allocators), §7.3.3 (glibc, TCMalloc, jemalloc, slabs).
- [TCMalloc Design](https://google.github.io/tcmalloc/design.html).

## Q&A

<!-- id: arch-alloc-why-allocator -->
<details>
<summary>Why doesn't <code>malloc(24)</code> invoke a kernel syscall on every call?</summary>

The OS allocates whole pages via slow syscalls; the user-space allocator carves them into blocks.
</details>

<!-- id: arch-alloc-page-size p1 -->
<details>
<summary>What standard virtual-memory page size does the OS allocate on x86-64 vs. Apple Silicon?</summary>

4 KB on x86-64 (Linux); 16 KB on Apple Silicon.
</details>

<!-- id: arch-alloc-brk-vs-mmap p1 -->
<details>
<summary><code>brk</code>/<code>sbrk</code> vs. <code>mmap</code>: how do the mapped regions differ?</summary>

`brk` extends the single contiguous heap; `mmap` maps independent regions anywhere in address space.
</details>

<!-- id: arch-alloc-mmap-threshold p2 -->
<details>
<summary>Above what initial block size does glibc <code>malloc</code> bypass the heap and call <code>mmap</code>?</summary>

128 KB initially (with a threshold that adapts upward dynamically).
</details>

<!-- id: arch-alloc-large-free p1 -->
<details>
<summary>Why does freeing a 1 MB block shrink RSS while freeing a million 32-byte blocks may not?</summary>

`mmap`ed large blocks unmap back to the OS immediately; small blocks stay in free lists.
</details>

<!-- id: arch-alloc-header -->
<details>
<summary>How does <code>free(p)</code> know how many bytes to reclaim without a size argument?</summary>

It reads an 8–16 byte size header stored immediately before pointer `p`.
</details>

<!-- id: arch-alloc-header-corrupt p1 -->
<details>
<summary>Why can a small heap buffer overrun crash much later inside an unrelated <code>malloc</code>?</summary>

It overwrites the adjacent block's allocator header, corrupting heap metadata.
</details>

<!-- id: arch-alloc-internal-external -->
<details>
<summary>Internal vs. external fragmentation?</summary>

Internal wastes space inside allocated blocks; external splits free memory into unusable small gaps.
</details>

<!-- id: arch-alloc-rss-stays-high p1 -->
<details>
<summary>Why can a service's RSS stay high long after a traffic spike ends?</summary>

Scattered live objects pin mostly-empty pages, preventing the allocator from returning them to the OS.
</details>

<!-- id: arch-alloc-small-slow p1 -->
<details>
<summary>Roughly what CPU latency does a single general-purpose <code>malloc</code> call cost?</summary>

Tens to hundreds of nanoseconds, plus cache misses from scattered blocks and occasional OS stalls.
</details>

<!-- id: arch-alloc-placement p2 -->
<details>
<summary>First-fit vs. best-fit free-list placement?</summary>

First fit takes the first big-enough block; best fit scans for the smallest fitting block.
</details>

<!-- id: arch-alloc-coalesce p1 -->
<details>
<summary>What does coalescing do during <code>free</code>?</summary>

Merges the freed block with adjacent free neighbors to combat external fragmentation.
</details>

<!-- id: arch-alloc-boundary-tag p2 -->
<details>
<summary>How do boundary tags speed up coalescing with the previous block?</summary>

A footer copy of the block header lets `free` find the preceding block in O(1).
</details>

<!-- id: arch-alloc-free-lists p2 -->
<details>
<summary>Allocation time complexity of implicit, explicit, and segregated free lists?</summary>

Implicit: O(all blocks); explicit: O(free blocks); segregated size-class lists: ~O(1).
</details>

<!-- id: arch-alloc-size-classes p1 -->
<details>
<summary>What do allocator size classes trade off?</summary>

Small internal fragmentation from rounding up for O(1) per-class free-list lookup and page packing.
</details>

<!-- id: arch-alloc-bump p1 -->
<details>
<summary>How does a bump (arena) allocator allocate and reclaim memory?</summary>

Advances a single pointer by the aligned size; no per-object free, only bulk reset.
</details>

<!-- id: arch-alloc-align-round p2 -->
<details>
<summary>Bitwise formula to round an arena <code>offset</code> up to a power-of-two <code>align</code>?</summary>

`(offset + align - 1) & ~(align - 1)`
</details>

<!-- id: arch-alloc-arena-fit p1 -->
<details>
<summary>Which workloads fit an arena allocator best?</summary>

Objects sharing one lifetime that die together: per-request scratch data, parse trees, or flushed memtables.
</details>

<!-- id: arch-alloc-arena-dtor p1 -->
<details>
<summary>What C++ cleanup step does resetting an arena skip?</summary>

Running destructors, so objects owning external resources leak unless explicitly destroyed first.
</details>

<!-- id: arch-alloc-pmr-arena p2 -->
<details>
<summary>What C++17 standard library resource implements a bump (arena) allocator?</summary>

`std::pmr::monotonic_buffer_resource`, bump-allocating from a buffer and releasing memory only on bulk reset/destruction.
</details>

<!-- id: arch-alloc-slab p1 -->
<details>
<summary>Why does the Linux kernel use slab allocators for fixed-size structs like inodes and sockets?</summary>

Dedicating whole pages to one object size eliminates external fragmentation and per-object size headers.
</details>

<!-- id: arch-alloc-thread-cache p1 -->
<details>
<summary>How do TCMalloc and jemalloc avoid global heap lock contention?</summary>

Per-CPU or per-thread size-class caches serve common allocations lock-free, refilling from shared heaps in batches.
</details>

<!-- id: arch-alloc-tcmalloc-vs-jemalloc p2 -->
<details>
<summary>How does TCMalloc's front-end caching differ from jemalloc's?</summary>

TCMalloc uses per-CPU caches; jemalloc uses per-thread caches backed by multiple arenas.
</details>

<!-- id: arch-alloc-cross-thread-free p2 -->
<details>
<summary>Why do allocate-on-thread-A, free-on-thread-B pipelines stress modern allocators?</summary>

Freed blocks must return to their owning thread or arena through a slower synchronized path.
</details>

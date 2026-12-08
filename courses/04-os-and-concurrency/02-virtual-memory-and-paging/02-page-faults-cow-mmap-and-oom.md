# Page Faults, Copy-on-Write, mmap, and the OOM Killer

The kernel rarely gives a process memory when it asks. It hands out virtual addresses, leaves the page-table entries empty, and waits for the first touch to fault. That one trick explains instant `malloc`, cheap `fork`, memory-mapped files, confusing numbers in `top`, and processes that die with no error message.

---

## 1. A 1 GB Allocation That Uses No Memory

```cpp
auto t0 = std::chrono::steady_clock::now();
char* p = static_cast<char*>(malloc(1ull << 30));    // 1 GB
auto t1 = std::chrono::steady_clock::now();          // t1 - t0 ≈ 1 µs
// RSS in top: unchanged

for (size_t i = 0; i < (1ull << 30); i += 4096) p[i] = 1;   // touch one byte per page
auto t2 = std::chrono::steady_clock::now();          // t2 - t1 ≈ 100–300 ms
// RSS in top: +1 GB
```

The allocation is instant and free. Touching it takes a quarter of a second, and only then does memory usage rise. Between the two lines, nothing was copied or zeroed: the kernel recorded "these 262,144 virtual pages belong to the process" and filled none of them. The loop paid for each page one at a time, through page faults.

---

## 2. Page Faults: Three Kinds

A **page fault** is the trap the MMU raises when a page-table entry is missing or forbids the access. The kernel's fault handler looks at the faulting address and decides which case it is:

| Fault | Cause | Kernel's response | Cost |
| --- | --- | --- | --- |
| **Minor** | The page is valid but not mapped yet: first touch of fresh memory, a file page already in the page cache, a copy-on-write page | Grab a frame (zeroed or shared), fill in the PTE, retry the instruction | About 1 µs |
| **Major** | The data must come from storage: a swapped-out page, a file page not in cache | Start disk I/O, sleep the thread, map the page when it arrives | 10 µs (NVMe) to 10 ms (spinning disk) |
| **Invalid** | No mapping covers the address, or the access breaks the region's permissions | Send `SIGSEGV` | Fatal by default |

The `malloc` loop above took 262,144 minor faults at roughly 1 µs each, about a quarter of a second. **Demand paging** is the policy behind it: physical frames are attached on first touch, never sooner.

Demand paging moves cost from allocation to first use, which is the wrong place for a latency-sensitive server: the first requests after startup hit thousands of minor faults. Such servers pre-touch their buffers during startup, or pass `MAP_POPULATE` to `mmap` so the kernel fills every page up front.

---

## 3. Copy-on-Write and `fork`

`fork()` must give the child a copy of the parent's memory. Copying a 10 GB parent would take seconds. Instead, the kernel uses **copy-on-write** (COW):

1. Copy the parent's page tables (not the pages) into the child.
2. Mark every writable page read-only in *both* tables. Each frame now has two owners.
3. When either process writes, the MMU faults (write to read-only). The kernel sees the page is COW, copies that one 4 KB page, and points the writer's PTE at the copy, now writable.

Trace a parent and child sharing three pages:

| Event | Frame 10 | Frame 11 | Frame 12 | Frame 90 |
| --- | --- | --- | --- | --- |
| After `fork` | Parent + child, read-only | Parent + child, read-only | Parent + child, read-only | free |
| Parent writes page 1 | Child, read-only | Parent + child, read-only | Parent + child, read-only | Parent's copy of page 1, writable |
| Child writes page 1 | Child alone, flipped to writable, no copy | Parent + child, read-only | Parent + child, read-only | Parent, writable |

In the last row, the child is the only remaining owner of frame 10, so the kernel just makes its mapping writable; there is nothing left to protect.

### Redis Snapshot Math

Redis saves a snapshot by forking. The child sees memory frozen at the moment of the fork and writes it to disk; the parent keeps serving writes. Memory grows only by the pages the parent changes during the snapshot.

For a 10 GB dataset where the parent rewrites 20% of its pages before the child finishes, peak memory is about $10 + 0.2 \times 10 = 12$ GB. A workload that rewrites every page during the snapshot approaches 20 GB, which is why Redis memory planning leaves headroom for the fork, and why THP makes it worse (one changed byte copies a 2 MB page instead of 4 KB).

---

## 4. `mmap`: Mapping Memory Directly

`mmap` asks the kernel to attach a region of virtual memory to some backing. Two choices give four modes:

| Mapping | Backed by | Writes go to | Used for |
| --- | --- | --- | --- |
| File, `MAP_SHARED` | The file, through the page cache | The file (eventually) | Reading and writing a file as memory |
| File, `MAP_PRIVATE` | The file, copy-on-write | A private copy; the file never changes | Loading executables and shared libraries |
| Anonymous, `MAP_PRIVATE` | Zero-filled RAM | This process only | Large `malloc` blocks, thread stacks |
| Anonymous, `MAP_SHARED` | Shared RAM | Every process sharing the mapping | Memory shared with forked children |

Reading a file with `read()` copies bytes from the kernel's page cache into your buffer. Mapping it instead points your page tables straight at the page-cache frames, so there is no second copy, and pages load on demand as you touch them.

Two catches come with that:

- **Errors become signals.** `read()` reports a disk error as `-1` with `EIO`. A mapped file has no return value to put it in, so an I/O error, or touching a page past the end of a file someone truncated, arrives as `SIGBUS` on the faulting load.
- **The kernel chooses when to write.** Dirty pages of a `MAP_SHARED` file are written back on the kernel's schedule unless you call `msync`, which matters for anything that needs durability.

---

## 5. Measuring Memory Honestly

Twenty Python workers each show 1.2 GB in `top` on a 16 GB machine, which adds up to 24 GB, yet the machine isn't out of memory. Three metrics count different things:

| Metric | Counts | Misleads when |
| --- | --- | --- |
| **VSZ** (virtual size) | Every mapped virtual byte, touched or not | Always: reservations, thread stacks, and runtimes inflate it |
| **RSS** (resident set size) | Physical pages currently mapped into this process | Shared pages are counted fully in every process that maps them |
| **PSS** (proportional set size) | Each shared page divided by the number of sharers | Rarely; it is the honest per-process figure on Linux |

If the 20 workers share 1 GB of libraries and forked-but-untouched heap, each RSS includes that full 1 GB. Summing RSS counts it 20 times, an overcount of 19 GB. PSS charges each worker 1 GB / 20 = 50 MB of the shared part, so the PSS sum matches real usage. Read it from `/proc/<pid>/smaps_rollup` or with `smem`.

---

## 6. Overcommit and the OOM Killer

By default, Linux **overcommits**: it lets processes reserve more virtual memory than RAM plus swap, betting most reserved pages are never touched. `malloc(1 GB)` succeeds even when only 500 MB is free.

The bet can lose. When processes touch more pages than exist, the kernel is in the middle of a page fault for memory it already promised. It can't make the old `malloc` return null retroactively. So it runs the **OOM killer**: it scores each process, mostly by memory use, adjusted by `/proc/<pid>/oom_score_adj` (from −1000, never kill, to +1000, kill first), and sends the winner `SIGKILL`.

The victim gets no error and no chance to clean up. The only evidence is the kernel log:

```console
$ dmesg | grep -i oom
Out of memory: Killed process 4242 (python3) total-vm:9241588kB, anon-rss:7812340kB
```

Containers add a second, smaller ceiling. A **cgroup** memory limit caps one group of processes. Exceeding it triggers the same OOM killer, scoped to that group, even when the host has plenty of free RAM. Kubernetes reports it as `OOMKilled` with exit code 137 (128 + 9, for `SIGKILL`).

---

## 7. One Picture of a Fault

```mermaid
flowchart TB
    access["Load or store to virtual address"] --> pte{"PTE allows it?"}
    pte -- "yes" --> done["Access completes"]
    pte -- "no" --> fault["Page fault"]
    fault --> region{"Address inside a mapped region with this permission?"}
    region -- "no" --> segv["Invalid: SIGSEGV"]
    region -- "yes" --> kind{"Why was the PTE not usable?"}
    kind -- "first touch, anonymous" --> zero["Minor: map a zeroed frame"]
    kind -- "write to COW page" --> cow["Minor: copy page, or flip to writable if sole owner"]
    kind -- "file page in page cache" --> pc["Minor: map the cached frame"]
    kind -- "file page or swap not in RAM" --> disk["Major: read from storage, sleep thread"]
    zero --> mem{"Free frame available?"}
    cow --> mem
    disk --> mem
    mem -- "no" --> oom["Reclaim memory, or OOM killer sends SIGKILL"]
    mem -- "yes" --> retry["Fill PTE, retry the instruction"]
    pc --> retry
```

The kernel keeps every page-table entry it can empty, and fills each one only when a fault proves it is needed. Fast allocation, cheap `fork`, and zero-copy file access come from that, and so do first-touch latency, `SIGBUS`, and the OOM killer.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "Beyond Physical Memory: Mechanisms," "Beyond Physical Memory: Policies."
- *Computer Systems: A Programmer's Perspective*, 3rd edition, [local](../../../resources/books/computer-systems.pdf): §9.3.4 (page faults), §9.8 (memory mapping, `fork` and copy-on-write, `mmap`).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §49.1–49.4 and §49.7 (`mmap`, file and anonymous mappings), §49.9 (overcommit and the OOM killer).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §7.2.3–7.2.4 (demand paging, overcommit), §7.3.2 (memory software: freeing memory, the OOM killer).

---

## Q&A

<!-- id: os-vm-minor-vs-major -->
<details>
<summary>What distinguishes a minor page fault from a major page fault?</summary>

Minor faults need no disk I/O (~1 µs); major faults must read the page from storage.
</details>

<!-- id: os-vm-invalid-fault -->
<details>
<summary>What page-fault condition causes the kernel to send <code>SIGSEGV</code>?</summary>

Accessing an unmapped virtual address or violating a page's permission bits.
</details>

<!-- id: os-vm-demand-paging -->
<details>
<summary>Why does <code>malloc(1 GB)</code> return instantly without increasing RSS?</summary>

Demand paging reserves only virtual addresses; physical frames are allocated on first touch via minor faults.
</details>

<!-- id: os-vm-first-touch-cost p1 -->
<details>
<summary>Touching every 4 KB page of a fresh 1 GB buffer takes about 250 ms. Why?</summary>

262,144 minor faults at roughly 1 µs each, one per first-touched page.
</details>

<!-- id: os-vm-map-populate p1 -->
<details>
<summary>Why do latency-critical services pre-touch allocated memory or pass <code>MAP_POPULATE</code> at startup?</summary>

To pay first-touch minor page faults during initialization rather than on the request path.
</details>

<!-- id: os-vm-cow -->
<details>
<summary>How does copy-on-write let <code>fork()</code> avoid copying memory upfront?</summary>

Parent and child share frames marked read-only; writing triggers a fault that copies only that page.
</details>

<!-- id: os-vm-cow-sole-owner p2 -->
<details>
<summary>In copy-on-write, what happens when the last remaining process writes to a read-only shared page?</summary>

The kernel flips its mapping to writable directly without copying the page.
</details>

<!-- id: os-vm-redis-fork p1 -->
<details>
<summary>Why does Redis fork to write a disk snapshot while continuing to serve requests?</summary>

The child reads a frozen copy-on-write snapshot while only pages mutated by the parent get copied.
</details>

<!-- id: os-vm-redis-fork-peak p1 -->
<details>
<summary>Redis forks a 10 GB dataset; the parent rewrites 20% of pages during the snapshot. Peak memory?</summary>

About 12 GB: the original 10 GB plus 2 GB of copied pages.
</details>

<!-- id: os-vm-mmap-shared-private p1 -->
<details>
<summary>How do writes behave differently under <code>MAP_SHARED</code> versus <code>MAP_PRIVATE</code> on a mapped file?</summary>

`MAP_SHARED` writes reach the file via the page cache; `MAP_PRIVATE` writes are copy-on-write only.
</details>

<!-- id: os-vm-mmap-anon p2 -->
<details>
<summary>What is anonymous <code>MAP_PRIVATE</code> used for compared to anonymous <code>MAP_SHARED</code>?</summary>

Private backs zero-filled RAM (large `malloc`, thread stacks); shared backs RAM shared across `fork`.
</details>

<!-- id: os-vm-mmap-zero-copy -->
<details>
<summary>What copy does reading a file via <code>mmap</code> eliminate compared to <code>read()</code>?</summary>

The copy from the kernel page cache into a separate user-space buffer.
</details>

<!-- id: os-vm-mmap-sigbus p1 -->
<details>
<summary>How does a disk I/O error surface when accessing a memory-mapped file?</summary>

As a `SIGBUS` signal on the faulting memory access, not an error return code.
</details>

<!-- id: os-vm-rss-vs-vsz -->
<details>
<summary>How does RSS differ from VSZ in process memory reporting?</summary>

VSZ counts all mapped virtual bytes (mostly untouched); RSS counts physical pages currently resident.
</details>

<!-- id: os-vm-pss p1 -->
<details>
<summary>Why is PSS more accurate than summing RSS across 20 worker processes?</summary>

RSS counts shared pages fully in every process; PSS divides shared pages among their sharers.
</details>

<!-- id: os-vm-overcommit p1 -->
<details>
<summary>What does Linux memory overcommit allow?</summary>

Processes may reserve more virtual memory than RAM plus swap, betting most pages stay untouched.
</details>

<!-- id: os-vm-oom-killer -->
<details>
<summary>Why does an out-of-memory process die with <code>SIGKILL</code> instead of seeing <code>malloc()</code> return null?</summary>

Under overcommit, `malloc` already succeeded; when physical memory runs out, the OOM killer sends `SIGKILL`.
</details>

<!-- id: os-vm-oom-score-adj p2 -->
<details>
<summary>What does setting <code>oom_score_adj</code> to <code>-1000</code> do to a process?</summary>

Exempts it from the OOM killer; `+1000` makes it the first victim.
</details>

<!-- id: os-vm-cgroup-oom p1 -->
<details>
<summary>Why can a container get <code>OOMKilled</code> when the host still has abundant free RAM?</summary>

Exceeding its cgroup memory limit invokes the OOM killer scoped to that container's cgroup.
</details>

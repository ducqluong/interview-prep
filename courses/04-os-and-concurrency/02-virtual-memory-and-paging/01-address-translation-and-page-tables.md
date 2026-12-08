# Address Translation and Page Tables

Every pointer your program holds is a fiction. The address in it is a **virtual address**, and on every load and store the CPU translates it into a real location in RAM through tables the kernel controls. This lesson builds that translation one piece at a time: pages, a single lookup, the tree that makes the tables small, and the cache that makes them fast.

---

## 1. Two Programs, One Address

Run this program twice at the same time:

```cpp
int main() {
    int* p = reinterpret_cast<int*>(0x1000);   // pretend 0x1000 is mapped
    *p = getpid();                               // each copy writes its own PID
    sleep(60);
    printf("%d\n", *p);                          // each prints its own PID
}
```

Both copies write to address `0x1000`. If `0x1000` named one byte of RAM, the second write would clobber the first, and one copy would print the other's PID. Each prints its own, because `0x1000` means something different inside each process.

**Physical memory** is the RAM chips, addressed from 0 up to the installed size. A **virtual address** is what a program's pointers hold. Between them sits the **memory management unit** (MMU), a part of every CPU core that translates each virtual address to a physical one, using a table the kernel built for the running process.

```mermaid
flowchart LR
    subgraph A["Process A"]
        va["virtual 0x1000"]
    end
    subgraph B["Process B"]
        vb["virtual 0x1000"]
    end
    va -- "A's page table" --> pa["physical 0x7f000"]
    vb -- "B's page table" --> pb["physical 0x23000"]
```

That one indirection gives **isolation**: a process can only reach physical memory that appears in its own table, so it can't even name another process's bytes. It also lets a process reserve far more virtual memory than the machine has RAM, because physical memory is attached only when a page is touched.

---

## 2. Pages: Translating in Chunks

Translating every byte separately would need a table entry per byte. Instead, memory is divided into fixed-size **pages**: 4 KB on x86-64 and most Linux ARM systems, 16 KB on Apple Silicon. Physical RAM is divided into **frames** of the same size. The table maps whole pages to whole frames.

With 4 KB pages, $2^{12} = 4096$, so the low 12 bits of an address pick a byte inside the page, and the rest of the address picks the page:

- **Virtual page number (VPN):** the high bits; the part that gets translated.
- **Offset:** the low 12 bits; copied through unchanged.

### Worked Translation of `0x00403a7c`

| Step | Value |
| --- | --- |
| Virtual address | `0x00403a7c` |
| Split: VPN (all but the last 3 hex digits) | `0x00403` |
| Split: offset (last 3 hex digits = 12 bits) | `0xa7c` |
| Page table lookup: VPN `0x00403` → physical frame number (PFN) | `0x1f2` |
| Physical address = PFN followed by offset | `0x1f2a7c` |

Each hex digit is 4 bits, so "the low 12 bits" is exactly "the last three hex digits." The offset never changes; only the page number is swapped.

### What Else Lives in a Page-Table Entry

Each **page-table entry** (PTE) holds the frame number plus permission bits the MMU checks on every access:

| Bit | Checked when | Violation means |
| --- | --- | --- |
| Present | Any access | Page not in RAM yet (or never mapped) |
| Writable | Stores | Write to a read-only page |
| User-accessible | Any access in user mode | User code touching kernel memory |
| No-execute | Instruction fetch | Jumping into data, such as a stack buffer |

A violation doesn't just fail. The MMU raises a **page fault**, a trap into the kernel, which decides what it means. Sometimes it's a bug and the kernel sends `SIGSEGV`. Often it's intentional: the kernel left a page non-present or read-only on purpose and fixes it up on the fault. Lazy allocation and copy-on-write both work this way.

---

## 3. The Address-Space Map

Inside one process, the kernel lays out the virtual space in regions, each with its own permissions:

```mermaid
flowchart TB
    K["kernel: upper half, unreachable from user mode"]
    S["stack: grows down, one per thread"]
    M["memory mappings: shared libraries, mmap'd files, large malloc blocks, thread stacks"]
    H["heap: grows up via brk"]
    B["BSS: zero-initialized globals"]
    D["data: initialized globals"]
    T["text: machine code, read-only and executable"]
    K --- S --- M --- H --- B --- D --- T
```

- **Text** is read-and-execute; writing it faults.
- **Data** holds globals with nonzero initial values, copied from the executable file. **BSS** holds zero-initialized globals; the file only records their size, and the kernel supplies zero pages.
- The kernel's own memory is mapped into the top of every process with the user-accessible bit cleared, so a syscall doesn't need to switch tables but user code still can't read it.

**Address-space layout randomization** (ASLR) shifts the stack, heap, libraries, and (for position-independent executables) the text to random bases on every run. An exploit that needs to jump to a known address can no longer hard-code it. `cat /proc/<pid>/maps` lists every region with its permissions.

---

## 4. Why One Flat Table Doesn't Fit

The simplest page table is one array indexed by VPN. On x86-64, user addresses are 48 bits wide. With 12 offset bits, that leaves 36 bits of VPN:

$$2^{36} \text{ entries} \times 8 \text{ B per entry} = 2^{39} \text{ B} = 512 \text{ GB per process}$$

Almost all of it would describe memory the process never uses: a typical process touches a few regions scattered across that huge space.

### The Four-Level Tree

x86-64 makes the table a tree. Each node is one 4 KB page holding 512 eight-byte entries, so each level consumes 9 bits of the address ($2^9 = 512$):

| Bits of a 48-bit virtual address | 47–39 | 38–30 | 29–21 | 20–12 | 11–0 |
| --- | --- | --- | --- | --- | --- |
| Used for | Level 4 index | Level 3 index | Level 2 index | Level 1 index | Offset |

Walk the address `0x7f3a1c2d5e48`, a typical stack address:

| Step | Read | Index from the address | Result |
| --- | --- | --- | --- |
| 1 | Level 4 table (its address is in the CPU's `CR3` register) | bits 47–39 = 254 | Address of a level 3 table |
| 2 | Level 3 table | bits 38–30 = 232 | Address of a level 2 table |
| 3 | Level 2 table | bits 29–21 = 225 | Address of a level 1 table |
| 4 | Level 1 table | bits 20–12 = 213 | PTE: frame number + permission bits |
| 5 | — | bits 11–0 = `0xe48` | Physical address = frame + `0xe48` |

An empty entry at any level means the whole subtree below it doesn't exist. A process using a code region, a heap, and a stack needs one level 4 table plus a handful of tables below it, around a dozen 4 KB pages (tens of KB) instead of 512 GB.

The price is speed: one translation can cost **four extra memory reads**, one per level, before the real access happens. That is a **page walk**.

---

## 5. The TLB: Caching Translations

Four extra reads per access would make every program several times slower. So each core keeps a **translation lookaside buffer** (TLB), a small cache mapping recent VPNs straight to PTEs. It holds from dozens of entries (the fastest level) to about 2,000 (the second level).

- **TLB hit:** translation is effectively free.
- **TLB miss:** the hardware does the page walk, then caches the result.

### TLB Reach

How much memory can the TLB cover at once?

$$\text{TLB reach} = \text{entries} \times \text{page size}$$

With 1,536 entries and 4 KB pages, reach is 6 MB. A service doing random lookups in a 50 GB in-memory hash index touches a new page on almost every lookup, so almost every lookup also pays a page walk.

### Huge Pages

A **huge page** maps a much larger block with one entry. x86-64 supports 2 MB pages (stop the walk at level 2, using 21 offset bits) and 1 GB pages (stop at level 3).

| Page size | Reach of 1,536 entries |
| --- | --- |
| 4 KB | 6 MB |
| 2 MB | 3 GB |
| 1 GB | 1.5 TB |

Databases, JVMs, and ML runtimes back big heaps and buffer pools with huge pages for this reason.

Linux's **transparent huge pages** (THP) promote ordinary memory to 2 MB pages automatically. To do that, the kernel must find 512 physically contiguous free frames, and it may stop and compact memory to create them, causing unpredictable latency spikes. It also turns a single touched byte into 2 MB of resident memory. Latency-sensitive databases such as Redis and MongoDB recommend disabling THP and reserving explicit huge pages instead.

### TLBs and Context Switches

A TLB entry is only valid for the address space that created it. Switching to a different process loads a new `CR3`, and without hardware tags every cached translation must be discarded. Modern x86 CPUs tag entries with a process-context ID (PCID) so entries from several address spaces can coexist, but the incoming process still starts with mostly cold entries. Switching between threads of the same process keeps `CR3` and the TLB.

---

## 6. The Whole Translation Path

```mermaid
flowchart LR
    va["Virtual address from a load or store"] --> tlb{"TLB hit?"}
    tlb -- "yes" --> perm{"Permission bits allow it?"}
    tlb -- "no" --> walk["Page walk: up to 4 reads from CR3 down"]
    walk --> present{"PTE present?"}
    present -- "yes" --> fill["Cache PTE in TLB"] --> perm
    present -- "no" --> fault["Page fault: trap into kernel"]
    perm -- "yes" --> pa["Physical address = frame + offset"]
    perm -- "no" --> fault
    fault --> fix["Kernel maps a page and retries, or sends SIGSEGV"]
```

Every memory access takes this path. The TLB makes the common case free, the tree makes the tables small, the permission bits make isolation enforceable, and the page fault hands every surprising case to the kernel.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "The Abstraction: Address Spaces," "Mechanism: Address Translation," "Paging: Introduction," "Paging: Faster Translations (TLBs)," "Paging: Smaller Tables."
- *Computer Systems: A Programmer's Perspective*, 3rd edition, [local](../../../resources/books/computer-systems.pdf): §9.1–9.6 (physical and virtual addressing, VM as a tool for caching, memory management, and protection; address translation), §9.7.1 (Core i7 address translation).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §7.2.1–7.2.2 (virtual memory, paging), §7.3.3 (process virtual address space).

---

## Q&A

<!-- id: os-vm-virtual-vs-physical -->
<details>
<summary>What translates a program's virtual pointer address into a physical RAM address?</summary>

The CPU's MMU, using per-process page tables maintained by the kernel.
</details>

<!-- id: os-vm-isolation -->
<details>
<summary>How can two processes both safely dereference virtual address <code>0x1000</code>?</summary>

Separate page tables map each process's `0x1000` to different physical frames, isolating memory.
</details>

<!-- id: os-vm-page-size -->
<details>
<summary>What default page size do x86-64 Linux and Apple Silicon use?</summary>

4 KB on x86-64 (and most Linux ARM); 16 KB on Apple Silicon.
</details>

<!-- id: os-vm-offset-bits -->
<details>
<summary>With 4 KB pages, what do the low 12 bits of a virtual address encode?</summary>

The byte offset within the page, passed through translation unchanged.
</details>

<!-- id: os-vm-translate-example p1 -->
<details>
<summary>4 KB pages: virtual <code>0x00403a7c</code>, and VPN <code>0x00403</code> maps to frame <code>0x1f2</code>. Physical address?</summary>

`0x1f2a7c`: the frame number followed by the unchanged offset `0xa7c`.
</details>

<!-- id: os-vm-pte-bits p1 -->
<details>
<summary>Which four protection/validity bits does a page-table entry carry alongside the frame number?</summary>

Present, writable, user-accessible, and no-execute.
</details>

<!-- id: os-vm-bss-vs-data p2 -->
<details>
<summary>How does the BSS segment differ from the data segment in a process's address space?</summary>

BSS holds zero-initialized globals; data holds explicitly initialized globals.
</details>

<!-- id: os-vm-aslr p1 -->
<details>
<summary>How does ASLR defend a process against memory-corruption exploits?</summary>

Randomizes stack, heap, library, and code base addresses on each run so exploits cannot hard-code them.
</details>

<!-- id: os-vm-multilevel -->
<details>
<summary>Why does x86-64 use a four-level page-table tree instead of a flat table?</summary>

A flat 48-bit table would require 512 GB per process; trees only allocate used subtrees.
</details>

<!-- id: os-vm-x86-walk-depth p2 -->
<details>
<summary>On x86-64, how many extra memory reads can a single 4-level page walk require?</summary>

Up to four reads, indexing 512-entry tables with 9 bits per level.
</details>

<!-- id: os-vm-tlb -->
<details>
<summary>What happens when a virtual address misses the CPU's TLB?</summary>

Hardware walks the multi-level page table in memory to fetch the translation.
</details>

<!-- id: os-vm-tlb-reach p1 -->
<details>
<summary>How is TLB reach computed?</summary>

Number of TLB entries multiplied by page size (e.g., 1,536 × 4 KB = 6 MB).
</details>

<!-- id: os-vm-huge-page-sizes p1 -->
<details>
<summary>Which huge-page sizes does x86-64 support to expand TLB reach?</summary>

2 MB and 1 GB pages (1,536 2 MB entries reach 3 GB).
</details>

<!-- id: os-vm-thp-risk p1 -->
<details>
<summary>Why do latency-sensitive databases often disable Linux Transparent Huge Pages (THP)?</summary>

Background compaction and automatic promotion cause memory bloat and unpredictable latency spikes.
</details>

<!-- id: os-vm-pcid p2 -->
<details>
<summary>What lets x86 TLB entries from several processes survive a context switch?</summary>

Process-context IDs (PCIDs) tag each entry with the address space that owns it.
</details>

# Data Structures and Analysis

Algorithmic analysis, queuing math, and core in-memory and probabilistic data structures built from memory layout up—from powers of two, recurrences, and Little's Law through cache-friendly arrays, SwissTable probing, balanced trees, Union-Find, Bloom filters, and consistent hashing.

## Supplemental Sources

- [Introduction to Algorithms (CLRS), 4th edition](../../resources/books/clrs.pdf)
- [The Algorithm Design Manual, 3rd edition](../../resources/books/algorithm-design-manual.pdf)
- [Mathematics for Computer Science (MIT 6.042J), 2015 revision](../../resources/books/math-for-cs.pdf)
- [Systems Performance, 2nd edition](../../resources/books/systems-performance.pdf)
- [Open Data Structures](https://opendatastructures.org/)

## Modules

| # | Module | Lessons |
| --- | --- | --- |
| 01 | Proofs, amortized analysis, and queuing math | 1. [Powers, logs, and asymptotics](01-proofs-amortized-and-queuing-math/01-powers-logs-and-asymptotics.md)<br>2. [Proofs, invariants, and recurrences](01-proofs-amortized-and-queuing-math/02-proofs-invariants-and-recurrences.md)<br>3. [Amortized cost, birthday bound, and queuing](01-proofs-amortized-and-queuing-math/03-amortized-cost-birthday-and-queuing.md) |
| 02 | Linear structures and hash tables | 1. [Arrays, lists, queues, ring buffers, and LRU](02-linear-structures-and-hash-tables/01-arrays-lists-queues-ring-buffers-and-lru.md)<br>2. [Hashing, chaining, and open addressing](02-linear-structures-and-hash-tables/02-hashing-chaining-and-open-addressing.md)<br>3. [Robin Hood hashing and SwissTable](02-linear-structures-and-hash-tables/03-robin-hood-and-swisstable.md) |
| 03 | Trees, heaps, graphs, and probabilistic structures | 1. [Trees, BSTs, balanced trees, and heaps](03-trees-heaps-graphs-and-probabilistic-structures/01-trees-bsts-balanced-trees-and-heaps.md)<br>2. [Graphs, tries, and Union-Find](03-trees-heaps-graphs-and-probabilistic-structures/02-graphs-tries-and-union-find.md)<br>3. [Probabilistic structures and consistent hashing](03-trees-heaps-graphs-and-probabilistic-structures/03-probabilistic-structures-and-consistent-hashing.md) |

## Core Concepts

<span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> core · <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> production/interview fluency · <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> specialized/advanced.

### 1. Math, Proofs, Amortized Analysis & Queuing
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Powers of two ($2^{10}, 2^{20}, 2^{30}, 2^{40}$), logs, & base conversions
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Geometric series & harmonic series ($H_n \approx \ln n$)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Big-O, Big-$\Omega$, Big-$\Theta$ & dominant-term simplification
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Loop invariants & structural invariants (initialization, maintenance, termination)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Recurrences, recursion trees, & the Master Theorem
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Amortized analysis (aggregate & accounting methods; why dynamic-array doubling is $O(1)$)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Little's Law ($L = \lambda W$) & concurrency sizing
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Utilization knee ($W \propto 1/(1 - \rho)$) & why tail latency spikes past 70–80%
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Induction & strong induction
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Birthday bound ($\approx 1.2\sqrt{M}$ collisions) & ID/hash bit sizing
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Percentiles (p50/p95/p99), tail amplification ($1 - (1 - p)^k$), & fan-out latency
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Potential method & shrink hysteresis (shrinking at 1/4 capacity to prevent thrashing)
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Pollaczek–Khinchine variance sensitivity (deterministic vs. exponential vs. heavy-tailed service times)

### 2. Linear Structures & Hash Tables
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Contiguous arrays, 64-byte cache lines, spatial locality, & growth factors
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Singly & doubly linked lists, pointer chasing, & $O(1)$ splice given a node handle
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Stacks (LIFO), queues (FIFO), & bounded ring buffers (power-of-two bitmask wrap)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> LRU cache composition (hash map + doubly linked list + lazy/eager TTL)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Hash functions (avalanche, non-cryptographic vs. cryptographic, HashDoS seeding)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Separate chaining vs. open addressing & load factor $\alpha$
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Linear probing, primary clustering, & tombstone deletion (and tombstone compaction on rehash)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Intrusive linked lists (zero per-node allocation) & sentinel nodes
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Backshift deletion vs. tombstones
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Robin Hood hashing (probe-distance variance cap & early miss termination)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> SwissTable (`H1`/`H2` split, 16-byte SIMD metadata control groups, 87.5% load factor)
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Incremental / dual-table rehashing to eliminate tail-latency resize spikes

### 3. Trees, Heaps, Graphs & Probabilistic Structures
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Tree depth, height, complete vs. balanced binary trees, & four traversals
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Binary search trees (inorder property, 2-child successor deletion, sorted-insert degeneration)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Rotations & balanced trees: AVL vs. red-black vs. B-trees
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Binary heaps (0-indexed array math, sift-up/sift-down, partial order, Floyd's $O(n)$ build)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Graph vocabulary (DAG, connected component, tree = $V - 1$ edges) & adjacency list vs. matrix
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Tries & radix trees ($O(\text{key length})$ lookup, prefix queries, compressed edges)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Union-Find / DSU (union by rank/size, path compression, $O(\alpha(n))$ amortized)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Bloom filters (no false negatives, $m/k$ sizing, double hashing, why plain delete fails)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Consistent hashing (`mod N` vs. ring $1/N$ movement, 100–200 virtual nodes)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> $d$-ary heaps (cache-line locality in 4-ary timer queues)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Counting Bloom filters vs. cuckoo filters
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Count-Min Sketch (overestimate-only bias, $w = \lceil e/\varepsilon \rceil$, $d = \lceil \ln(1/\delta) \rceil$)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> HyperLogLog ($1.04/\sqrt{m}$ error, 12 KB registers, element-wise max merge)
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Roaring bitmaps (array / bitmap / run containers per 16-bit chunk) & compressed sparse row (CSR) graphs

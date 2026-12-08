# Probabilistic Structures and Consistent Hashing

Exact membership sets, frequency tables, and distinct-item counters all require memory proportional to the number of keys—tens of gigabytes at hundreds of millions of keys. Probabilistic structures trade a tightly bounded, one-sided error for tiny, fixed-size, mergeable summaries that fit in L2 cache or a few kilobytes per file. Consistent hashing applies hashing to a different scaling problem: mapping keys to nodes so that adding or removing a server moves only a tiny fraction of keys.

## 1. Starting From a Disk-IO Problem: Skipping Absent Files

Suppose an on-disk key-value store splits data across $100$ sorted immutable files, each holding $1{,}000{,}000$ keys of 32 bytes each. A point lookup for a missing key would otherwise perform $100$ disk reads to prove the key is not there.

Keeping an exact in-memory hash set of all $10^8$ keys takes over $3.2\text{ GB}$ of RAM just for the raw keys. If you instead keep a tiny bit array per file that answers **"definitely not in this file"** or **"maybe in this file (check disk)"** with a $1\%$ false-positive rate, each file needs only $1.2\text{ MB}$ ($120\text{ MB}$ total), and $99$ out of $100$ missing-key disk reads vanish.

## 2. Bloom Filters

A **Bloom filter** is an $m$-bit array initialized to all zeros paired with $k$ hash functions $h_0, \dots, h_{k-1}$ mapping keys to $[0, m)$.

- **`add(key)`**: compute $k$ bit indices and set each of those $k$ bits to `1`.
- **`might_contain(key)`**: compute the same $k$ indices; if **any** bit is `0`, return `false`; if **all** $k$ bits are `1`, return `true`.

Because `add` only sets bits and never clears them, a previously added key will always find all $k$ of its bits set: **false negatives are impossible**. A key that was never added can still hit $k$ bits that earlier keys happened to set: **false positives are possible**.

Trace a small filter with $m = 16$ bits (indices `0..15`, left to right) and $k = 3$ hashes:

| Operation | Hash positions | Bit array (`0..15`) | Result |
| --- | --- | --- | --- |
| Init | — | `0000 0000 0000 0000` | — |
| `add("a")` | 2, 7, 13 | `0010 0001 0000 0100` | — |
| `add("b")` | 5, 7, 11 | `0010 0101 0001 0100` | — |
| `might_contain("d")` | 2, 6, 11 | `0010 0101 0001 0100` | `false` (bit 6 is `0`, definitely absent) |
| `might_contain("c")` | 2, 11, 13 | `0010 0101 0001 0100` | `true` (false positive: bits set by `"a"` and `"b"`) |

### Sizing formulas

After inserting $n$ keys ($kn$ independent bit writes into $m$ bits), the probability that a specific bit is still `0` is:

$$\left(1 - \frac{1}{m}\right)^{kn} \approx e^{-kn/m}$$

A query hits a false positive when all $k$ probed bits happen to be `1`:

$$p \approx \left(1 - e^{-kn/m}\right)^k$$

Differentiating with respect to $k$ minimizes $p$ when half the bits are set ($e^{-kn/m} = \tfrac{1}{2}$), yielding the optimal hash count and required bit budget for target false-positive rate $p$:

$$k = \frac{m}{n}\ln 2, \qquad m = -\frac{n \ln p}{(\ln 2)^2}$$

| Target false-positive rate $p$ | Bits per key ($m/n$) | Optimal hashes $k$ |
| --- | --- | --- |
| $10\%$ | $4.8$ | $3$ |
| $1\%$ | $9.6$ | $7$ |
| $0.1\%$ | $14.4$ | $10$ |

Worked sizing for $n = 10{,}000{,}000$ keys at $p = 1\%$:

- $m = 10^7 \times 9.585 \approx 9.59 \times 10^7\text{ bits} \approx 11.43\text{ MiB}$.
- $k = \text{round}(9.585 \times 0.693) = 7$ hashes.

Each extra $4.8$ bits per key cuts the false-positive rate by $10\times$.

### Generating $k$ hashes from two

Computing $7$ or $10$ full hash functions per lookup is slow. Kirsch and Mitzenmacher proved that **double hashing** with just two independent 64-bit hashes $h_1(x)$ and $h_2(x)$ achieves the exact same asymptotic false-positive rate:

$$g_i(x) = \bigl(h_1(x) + i \cdot h_2(x)\bigr) \bmod m \qquad (i = 0, \dots, k - 1)$$

A single 128-bit hash (or one 64-bit hash split into two well-mixed 32-bit halves) provides both $h_1$ and $h_2$. Watch out for correlated hashes: if $h_2 = 0$ or $h_1$ and $h_2$ collide together on bad inputs, all $k$ probes collapse toward a single bit and the false-positive rate degrades toward $k = 1$.

### Why plain Bloom filters cannot delete

Clearing a deleted key's $k$ bits can zero out a bit shared with another still-present key, introducing **false negatives** and breaking the filter's core guarantee. Two variants add deletion:

- **Counting Bloom filter**: replaces each 1-bit slot with a 4-bit counter (increment on insert, decrement on delete). Simple, but uses $\sim 4\times$ the memory and must guard against counter overflow.
- **Cuckoo filter**: stores short $f$-bit fingerprints in a 2-choice cuckoo hash table (two candidate buckets per key, evicting and relocating on collision). Supports deletion by removing one matching fingerprint, gives better cache locality, and uses *less* space than a Bloom filter at low false-positive rates ($< 3\%$).

## 3. Count-Min Sketch

A **Count-Min Sketch** estimates the frequency (point count) of every item in a high-rate stream—such as detecting heavy hitters or top-K IP addresses—using fixed memory regardless of how many distinct keys appear.

It maintains a $d \times w$ table of counters (width $w$, depth $d$) with one pairwise-independent hash function $h_r$ per row $r \in [0, d)$:

- **`add(x, c)`**: for each row $r$, increment `table[r][h_r(x)] += c`.
- **`estimate(x)`**: return $\min_{0 \le r < d} \text{table}[r][h_r(x)]$.

Because every count increment is non-negative, hash collisions with other items can only **increase** a counter—never decrease it. Therefore every row's counter is $\ge \text{true count}(x)$, and taking the minimum across rows selects the row with the least collision noise. The estimate **never underestimates**; its error is strictly one-sided (overestimate only).

With total count $N = \sum_i c_i$, choosing:

$$w = \left\lceil \frac{e}{\varepsilon} \right\rceil, \qquad d = \left\lceil \ln \frac{1}{\delta} \right\rceil$$

guarantees that with probability at least $1 - \delta$:

$$\text{true}(x) \le \text{estimate}(x) \le \text{true}(x) + \varepsilon N$$

For $\varepsilon = 0.001$ (error within $0.1\%$ of total traffic) and $\delta = 0.01$ ($99\%$ confidence): $w = \lceil 2.718 / 0.001 \rceil = 2{,}719$ counters per row and $d = \lceil \ln 100 \rceil = 5$ rows—about $54\text{ KB}$ of 4-byte counters to track frequencies over billions of events.

## 4. HyperLogLog

Counting exact distinct items (cardinality—unique visitors, distinct query terms) requires remembering every item seen so far. **HyperLogLog (HLL)** estimates cardinality over billions of items in $12\text{ KB}$ with $< 1\%$ error.

The intuition comes from coin flips: if you hash uniformly random keys into 64-bit integers, half start with `1`, a quarter start with `01`, and seeing a hash starting with $k$ leading zeros takes roughly $2^{k+1}$ distinct items on average. One single maximum is too noisy, so HLL averages across $m = 2^b$ independent buckets (called **registers**):

1. Hash each incoming item to a 64-bit integer.
2. Use the first $b$ bits to pick register index $j \in [0, m)$.
3. In the remaining $64 - b$ bits, compute $\rho$ = (number of leading zeros) $+ 1$ (the 1-based position of the first `1` bit, keeping `0` reserved for an untouched register).
4. Update `reg[j] = max(reg[j], rho)`.

At query time, HLL combines all $m$ registers using their **harmonic mean** (which damps outlier lucky streaks far better than an arithmetic mean) multiplied by a bias constant $\alpha_m$:

$$\hat{n} = \alpha_m \, m^2 \left(\sum_{j=0}^{m-1} 2^{-\text{reg}[j]}\right)^{-1}$$

The relative standard error is:

$$\sigma \approx \frac{1.04}{\sqrt{m}}$$

With $b = 14$ ($m = 16{,}384$ registers) and 6 bits per register (enough to represent runs up to $63$): total memory is $16{,}384 \times 6\text{ bits} = 12\text{ KB}$, and standard error is $1.04 / 128 \approx 0.81\%$.

### Exact merging across shards

Suppose two shards count distinct users independently. Adding their two estimates (`count(A) + count(B)`) double-counts every user who hit both shards. Because every register tracks only a **maximum**, merging two HLL sketches of the same $m$ is an **element-wise maximum**:

| Register | Shard A | Shard B | Merged (`max(A, B)`) |
| --- | --- | --- | --- |
| `reg[0]` | `3` | `5` | `5` |
| `reg[1]` | `6` | `2` | `6` |
| `reg[2]` | `0` | `4` | `4` |
| `reg[3]` | `4` | `4` | `4` |

The merged sketch is bit-for-bit identical to feeding the union $A \cup B$ into a single HyperLogLog—zero extra error from distributed aggregation.

## 5. Roaring Bitmaps

Unlike Bloom filters, sketches, and HLL, a **Roaring bitmap** is **exact**—it compresses sets of 32-bit unsigned integers (such as search-engine inverted-index posting lists) while keeping fast SIMD bitwise `AND`/`OR`/`XOR`.

A naive dense bitmap for 32-bit integers needs $2^{32}\text{ bits} = 512\text{ MB}$ even if only two integers (`0` and `4{,}000{,}000{,}000`) are set. Roaring partitions each 32-bit integer by its **high 16 bits** into at most $65{,}536$ chunks (each representing a range of $65{,}536$ values), and picks the smallest of three containers for each non-empty chunk's low 16 bits:

| Container | Representation | Chosen when | Max size per chunk |
| --- | --- | --- | --- |
| Array container | Sorted array of `uint16_t` | Sparse: $\le 4{,}096$ values in the chunk | $4{,}096 \times 2\text{ B} = 8\text{ KB}$ |
| Bitmap container | Fixed 65,536-bit bitset | Dense: $> 4{,}096$ values | $8\text{ KB}$ |
| Run container | Sorted `(start, length)` pairs | Contiguous intervals (runs) | Smaller than array/bitmap |

Notice the threshold: $4{,}096$ two-byte integers occupy exactly $8\text{ KB}$, the exact size of a 65,536-bit dense bitmap. Crossing $4{,}096$ flips seamlessly from sorted array to bitset without wasting a byte. Set intersections run chunk by chunk—skipping any chunk present in only one bitmap and running fast bitwise `AND` or merge-intersect inside shared chunks. Search engines like Apache Lucene and columnar analytics engines rely on Roaring bitmaps for posting lists and filter indexes.

## 6. Consistent Hashing

Mapping keys across $N$ cache or storage servers with `server = hash(key) mod N` works only while $N$ never changes. Grow a cluster from $N = 10$ to $N = 11$ servers, and `hash(key) mod 10 != hash(key) mod 11` for roughly $10/11 \approx 91\%$ of keys: nearly the entire cache misses simultaneously and slams the backing database.

**Consistent hashing** maps both servers and keys onto the same circular hash space $[0, 2^{32})$ (or $[0, 2^{64})$) and assigns each key to the **first server clockwise** from `hash(key)`:

```mermaid
flowchart LR
    NA(("Node A")) --> K1["k1"] --> NB(("Node B")) --> K2["k2"] --> NC(("Node C")) --> K3["k3"] --> NA
```

Here `k1` maps to `Node B`, `k2` maps to `Node C`, and `k3` maps to `Node A`.

When a new node joins the ring, it takes ownership only of keys sitting in the single arc between its counterclockwise predecessor and itself—roughly $1/N$ of the keyspace ($9\%$ when growing from $10$ to $11$, versus $91\%$ under `mod N`). Removing a node moves only that node's keys to its clockwise successor; every other arc stays untouched.

Placing one point per physical host on the ring creates two problems:

1. **Skewed load**: with only $10$ random points on a circle, some arcs can be $3\times$–$5\times$ wider than average.
2. **Hotspot on failure**: if `Node B` crashes, $100\%$ of its keys land on a single neighbor (`Node C`), potentially triggering a cascading overload.

**Virtual nodes (vnodes)** fix both by hashing each physical host to $100$–$200$ distinct points (`"node-b#0"`, `"node-b#1"`, …) around the ring:

- Variance in owned keyspace shrinks as $1/\sqrt{\text{vnodes}}$ (with $150$ vnodes per host, standard deviation drops under $\sim 8\%$).
- When a host fails, its $150$ small arcs sit scattered around the ring, so its traffic spreads evenly across **all** surviving hosts instead of piling onto one neighbor.
- Heterogeneous hardware is easy to weight: give a $2\times$-larger server twice as many virtual nodes.

## 7. Summary of Space-Accuracy Trade-Offs

| Structure | Question answered | Error mode | Mergeable? |
| --- | --- | --- | --- |
| Bloom filter | Set membership | False positives only (never false negatives) | Bitwise `OR` (same $m, k$) |
| Cuckoo filter | Set membership + delete | False positives only | No trivial union |
| Count-Min Sketch | Point frequency | Overestimate only ($\le \varepsilon N$ w.p. $1 - \delta$) | Element-wise sum (same $w, d$) |
| HyperLogLog | Distinct count | Two-sided ($\sigma \approx 1.04 / \sqrt{m}$) | Element-wise `max` (same $m$) |
| Roaring bitmap | Exact 32-bit integer set | Exact (zero error) | Chunk-by-chunk `AND`/`OR` |
| Consistent hashing | Key-to-node routing | $\sim 1/N$ key movement on resize | Deterministic ring lookup |

## Further Reading

- *The Algorithm Design Manual*, 3rd edition, [local](../../../resources/books/algorithm-design-manual.pdf): §6.4 (Bloom filters).
- Adam Kirsch & Michael Mitzenmacher, *Less Hashing, Same Performance: Building a Better Bloom Filter* (2006) — double-hashing proof for $h_1 + i \cdot h_2$.
- Graham Cormode & S. Muthukrishnan, *An Improved Data Stream Summary: The Count-Min Sketch and its Applications* (2005).
- Philippe Flajolet et al., *HyperLogLog: the analysis of a near-optimal cardinality estimation algorithm* (2007).
- David Karger et al., *Consistent Hashing and Random Trees* (1997).

## Q&A

<!-- id: cpp-prob-bloom-guarantee -->
<details>
<summary>Which error can a Bloom filter produce, and which is impossible?</summary>

Can return false positives ("maybe present"); never false negatives (any 0 bit proves absence).
</details>

<!-- id: cpp-prob-bloom-formulas p2 -->
<details>
<summary>Optimal hash count <code>k</code> and bit count <code>m</code> for a Bloom filter?</summary>

`k = (m/n) ln 2` and `m = −n ln p / (ln 2)²`.
</details>

<!-- id: cpp-prob-bloom-sizing p1 -->
<details>
<summary>Bloom filter bits/key and hashes for 1% vs. 0.1% false positives?</summary>

1%: `~9.6` bits/key, `7` hashes. 0.1%: `~14.4` bits/key, `10` hashes.
</details>

<!-- id: cpp-prob-bloom-two-hashes p2 -->
<details>
<summary>How does Kirsch-Mitzenmacher derive <code>k</code> Bloom probes from two hashes?</summary>

`h_i = h₁ + i·h₂` behaves like `k` independent hashes.
</details>

<!-- id: cpp-prob-bloom-delete p1 -->
<details>
<summary>Why can't a plain Bloom filter delete by clearing a key's bits?</summary>

Bits are shared, so clearing another key's bit introduces false negatives.
</details>

<!-- id: cpp-prob-counting-vs-cuckoo p2 -->
<details>
<summary>Counting Bloom filter vs. cuckoo filter for deletions?</summary>

Counting uses small counters (~4× memory); cuckoo stores fingerprints and is smaller at low FPR.
</details>

<!-- id: cpp-prob-countmin-overestimate p1 -->
<details>
<summary>Which way is a Count-Min Sketch's error always biased, and why?</summary>

Never underestimates—collisions only increment counters, so even the row minimum can overestimate.
</details>

<!-- id: cpp-prob-countmin-bound p2 -->
<details>
<summary>Count-Min Sketch width <code>w</code> and depth <code>d</code> for error <code>≤ εN</code> with probability <code>1 − δ</code>?</summary>

`w = ⌈e/ε⌉` counters per row and `d = ⌈ln(1/δ)⌉` rows.
</details>

<!-- id: cpp-prob-hll-accuracy p2 -->
<details>
<summary>HyperLogLog standard error formula for <code>m</code> registers (and 16,384 × 6-bit = 12 KB)?</summary>

`1.04 / √m` (~0.81% error for 16,384 registers).
</details>

<!-- id: cpp-prob-hll-merge p1 -->
<details>
<summary>How do you merge HyperLogLog sketches across ten shards?</summary>

Take the element-wise maximum of each register (summing counts double-counts shared items).
</details>

<!-- id: cpp-prob-roaring p2 -->
<details>
<summary>Which three container encodings can a Roaring bitmap choose per 16-bit chunk?</summary>

Sorted array (≤ 4,096 values), plain 8 KB bitmap, or runs—whichever is smallest.
</details>

<!-- id: cpp-prob-mod-n-vs-ring -->
<details>
<summary>Cluster grows from 10 to 11 nodes: fraction of keys moved under <code>mod N</code> vs. a ring?</summary>

`mod N` moves ~91% (`10/11`); consistent hashing moves ~9% (`1/11`).
</details>

<!-- id: cpp-prob-virtual-nodes p1 -->
<details>
<summary>What two problems do 100–200 virtual nodes per host solve on a hash ring?</summary>

Balances uneven arc sizes and spreads a failed node's load across all survivors.
</details>

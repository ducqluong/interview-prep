# Powers of Two, Logarithms, and Asymptotics

Before implementing a single data structure or analyzing a benchmark, you need fast mental arithmetic for sizes and operation counts. A handful of powers of two, two elementary sums, and asymptotic notation let you predict in seconds whether an approach finishes in milliseconds or hangs for hours.

---

## 1. Sizing Reality: Powers of Two and Logarithms

Suppose you store 1 billion 8-byte user IDs in a sorted array in RAM:

- How much memory does the array take? $10^9 \times 8\text{ bytes} = 8\text{ GB}$.
- If a linear scan checks 1 element per nanosecond, it takes **1 second** per lookup.
- If binary search halves the remaining array on every comparison, how many comparisons does it need? Only **30**—taking ~300 nanoseconds instead of 1 second.

Binary hardware and halving algorithms revolve around five powers of two:

| Power of two | Exact value | Everyday scale |
| --- | --- | --- |
| $2^{10}$ | `1,024` | $\approx 10^3$ (1 KiB — one thousand) |
| $2^{20}$ | `1,048,576` | $\approx 10^6$ (1 MiB — one million) |
| $2^{30}$ | `1,073,741,824` | $\approx 10^9$ (1 GiB — one billion) |
| $2^{32}$ | `4,294,967,296` | $\approx 4.3 \times 10^9$ (32-bit unsigned ints, IPv4 space) |
| $2^{64}$ | `18,446,744,073,709,551,616` | $\approx 1.8 \times 10^{19}$ (64-bit unsigned ints) |

### What a Logarithm Asks

$\log_2(n)$ answers one concrete question: **"How many times must I halve $n$ before reaching $1$?"**

- $\log_2(1{,}000) \approx 10$
- $\log_2(1{,}000{,}000) \approx 20$
- $\log_2(1{,}000{,}000{,}000) \approx 30$

Two logarithm identities simplify almost every runtime formula:

1. **Products become sums:** $\log(a \cdot b) = \log a + \log b$.
2. **Base changes are just constant multipliers:** $\log_2 n = \frac{\log_{10} n}{\log_{10} 2} \approx 3.32 \log_{10} n$. Because asymptotic notation drops constant factors, writing $O(\log n)$ without a base is unambiguous.

---

## 2. Two Sums That Decide Almost Every Loop's Cost

Look at two nested-loop shapes you see constantly:

```cpp
// Shape A: for each i, scan everything before i
for (int i = 0; i < n; ++i)
    for (int j = 0; j < i; ++j)
        work();                     // 0 + 1 + 2 + ... + (n - 1) calls

// Shape B: double the batch size each round until reaching n
for (int size = 1; size < n; size *= 2)
    copy_elements(size);            // 1 + 2 + 4 + ... + n/2 copies
```

Each shape evaluates to a classic closed form:

$$1 + 2 + 3 + \dots + n = \frac{n(n + 1)}{2} = \Theta(n^2)$$

$$1 + 2 + 4 + \dots + 2^k = 2^{k+1} - 1 < 2 \cdot 2^k$$

- **Arithmetic series (Shape A):** Scanning a linearly growing prefix on every step sums to $\Theta(n^2)$.
- **Doubling geometric series (Shape B):** The final term is bigger than **all earlier terms combined** ($1 + 2 + 4 + \dots + n/2 = n - 1 < n$). Flip the direction—a halving series $1 + \frac{1}{2} + \frac{1}{4} + \frac{1}{8} + \dots$ converges to **$2$**, never exceeding twice its first term.

---

## 3. Asymptotic Notation: $O$, $\Omega$, and $\Theta$

Hardware speed and constant factors vary across machines, so we classify how operation count scales as input size $n$ grows large:

| Notation | Plain meaning | Formal condition (for constants $c > 0$, large $n \ge n_0$) |
| --- | --- | --- |
| $O(f(n))$ | Grows **no faster** than $f(n)$ (upper bound) | $g(n) \le c \cdot f(n)$ |
| $\Omega(f(n))$ | Grows **at least as fast** as $f(n)$ (lower bound) | $g(n) \ge c \cdot f(n)$ |
| $\Theta(f(n))$ | Grows **at the exact rate** of $f(n)$ (tight bound) | Both $O(f(n))$ and $\Omega(f(n))$ |

Because $O$ is only an upper bound, saying "linear search is $O(n^2)$" is technically true—just sloppy. Use $\Theta$ when stating an algorithm's actual growth rate.

### Growth Order and Real Wall-Clock Scale

Ordered slowest-growing to fastest-growing:

$$1 < \log n < \sqrt{n} < n < n \log n < n^2 < 2^n < n!$$

Plug in $n = 10^6$ (one million items) assuming roughly $10^8$–$10^9$ simple operations per second:

| Complexity | Operations at $n = 10^6$ | Rough wall-clock time |
| --- | --- | --- |
| $\log_2 n$ | $\approx 20$ | Nanoseconds |
| $n$ | $10^6$ | ~1 millisecond |
| $n \log_2 n$ | $\approx 2 \times 10^7$ | A few milliseconds |
| $n^2$ | $10^{12}$ | Minutes to hours |

### Three Separate Cost Questions

$O$/$\Omega$/$\Theta$ describe *growth*, not *which input* you are measuring. Always separate the notation from the cost kind:

| Cost kind | What it measures | Classic example |
| --- | --- | --- |
| **Worst case** | Slowest single run over all valid inputs of size $n$ | Quicksort $\Theta(n^2)$ on bad pivots |
| **Average (expected)** | Mean over random inputs or internal random choices | Randomized quicksort $\Theta(n \log n)$ |
| **Amortized** | Total cost of a sequence of $m$ operations divided by $m$ | `std::vector::push_back` $O(1)$ |

---

## Further Reading

- *Mathematics for Computer Science* (MIT 6.042J), [local](../../../resources/books/math-for-cs.pdf): §13.1–13.2 (geometric sums, sums of powers), §13.7 (asymptotic notation).
- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §3.1 ($O$, $\Omega$, and $\Theta$).

---

## Q&A

<!-- id: cpp-math-powers-of-two -->
<details>
<summary>Rough decimal values of 2¹⁰, 2²⁰, 2³⁰, 2³², and 2⁶⁴?</summary>

10³, 10⁶, 10⁹, 4.3 × 10⁹, and 1.8 × 10¹⁹.
</details>

<!-- id: cpp-math-log-base p1 -->
<details>
<summary>Why does Big-O omit the logarithm's base?</summary>

Changing base only multiplies by a constant factor (`log₂ n = log₁₀ n / log₁₀ 2`), which Big-O drops.
</details>

<!-- id: cpp-math-log2-billion -->
<details>
<summary>Roughly how many binary-search steps narrow 1 billion items down to 1?</summary>

About `30`, since `2³⁰ ≈ 10⁹`.
</details>

<!-- id: cpp-math-arith-vs-geom -->
<details>
<summary>Sum of <code>1 + 2 + … + n</code> vs. <code>1 + 2 + 4 + … + n</code>?</summary>

Arithmetic: `n(n+1)/2 = Θ(n²)`. Doubling geometric: `< 2n = Θ(n)`.
</details>

<!-- id: cpp-math-halving-series p1 -->
<details>
<summary>What does the infinite halving series <code>1 + 1/2 + 1/4 + 1/8 + …</code> converge to?</summary>

`2` (never reaches twice the first term).
</details>

<!-- id: cpp-math-growth-order -->
<details>
<summary>Order slowest-growing first: <code>n log n</code>, <code>2ⁿ</code>, <code>log n</code>, <code>n²</code>, <code>√n</code>, <code>n</code>.</summary>

`log n < √n < n < n log n < n² < 2ⁿ`.
</details>

<!-- id: cpp-math-million-scale -->
<details>
<summary>At <code>n = 10⁶</code>, rough operation counts for <code>n log₂ n</code> vs. <code>n²</code>?</summary>

`n log₂ n ≈ 2 × 10⁷` (milliseconds); `n² = 10¹²` (minutes to hours).
</details>

<!-- id: cpp-math-o-omega-theta -->
<details>
<summary><code>O(f)</code> vs. <code>Ω(f)</code> vs. <code>Θ(f)</code>?</summary>

`O`: upper bound; `Ω`: lower bound; `Θ`: tight bound (both `O` and `Ω`).
</details>

<!-- id: cpp-math-cost-kinds -->
<details>
<summary>Worst-case vs. average-case vs. amortized cost?</summary>

Worst: slowest single input; average: mean over randomness; amortized: total sequence cost divided by length.
</details>

<!-- id: cpp-math-log-product p2 -->
<details>
<summary>What does <code>log(a · b)</code> simplify to?</summary>

`log a + log b`: products inside a logarithm become sums.
</details>

<!-- id: cpp-math-billion-ids-ram p1 -->
<details>
<summary>How much RAM do 1 billion 8-byte user IDs take in an array?</summary>

About 8 GB (10⁹ × 8 bytes).
</details>

<!-- id: cpp-math-big-o-loose p1 -->
<details>
<summary>Is "linear search is O(n²)" a true statement?</summary>

Technically yes, since O is only an upper bound; Θ(n) states its real growth.
</details>

<!-- id: cpp-math-prefix-loop-count p1 -->
<details>
<summary><code>for (i = 0; i &lt; n; ++i) for (j = 0; j &lt; i; ++j) work();</code> — how many <code>work()</code> calls?</summary>

`n(n − 1)/2`, which is Θ(n²).
</details>

<!-- id: cpp-math-doubling-loop-count p1 -->
<details>
<summary><code>for (size = 1; size &lt; n; size *= 2) copy(size);</code> — total elements copied?</summary>

`1 + 2 + … + n/2 = n − 1`, which is Θ(n).
</details>

<!-- id: cpp-math-geometric-last-term p1 -->
<details>
<summary>In <code>1 + 2 + 4 + … + 2ᵏ</code>, how does the last term compare to all earlier terms combined?</summary>

It exceeds them: the earlier terms sum to `2ᵏ − 1`.
</details>

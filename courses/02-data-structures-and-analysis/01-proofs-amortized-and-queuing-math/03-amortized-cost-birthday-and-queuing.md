# Amortized Analysis, Birthday Collisions, and Queuing Math

Three practical pieces of systems math explain counter-intuitive production failures: why a dynamic array that copies everything on growth is still $O(1)$ on average (yet still causes tail-latency spikes), why random 32-bit IDs collide after only 77,000 items, and why a server at 90% utilization has double the latency of one at 80%.

---

## 1. Amortized Analysis: Tracing a Doubling Array

Start by pushing 9 elements into an empty dynamic array (`std::vector`) that starts at capacity `1` and doubles whenever full:

| Push `#` | Size before | Capacity before | Action | Actual cost (writes + copies) |
| --- | --- | --- | --- | --- |
| 1 | 0 | 1 | Write at slot 0 | `1` |
| 2 | 1 | 1 | Grow `1 → 2` (copy 1) + write | `2` |
| 3 | 2 | 2 | Grow `2 → 4` (copy 2) + write | `3` |
| 4 | 3 | 4 | Write at slot 3 | `1` |
| 5 | 4 | 4 | Grow `4 → 8` (copy 4) + write | `5` |
| 6 | 5 | 8 | Write at slot 5 | `1` |
| 7 | 6 | 8 | Write at slot 6 | `1` |
| 8 | 7 | 8 | Write at slot 7 | `1` |
| 9 | 8 | 8 | Grow `8 → 16` (copy 8) + write | `9` |

Total work across 9 pushes is $9 + (1 + 2 + 4 + 8) = 24$—under $3 \times 9 = 27$. **Amortized analysis** proves that even though individual pushes occasionally cost $\Theta(n)$, any sequence of $n$ pushes averages $O(1)$ per push. There are three ways to prove it:

1. **Aggregate method:** Add up the entire sequence directly. Across $n$ pushes, you do $n$ writes plus copies of $1 + 2 + 4 + \dots + 2^{\lfloor \log_2(n - 1)\rfloor} < 2n$, giving fewer than $3n$ operations total → $3n / n = O(1)$ amortized per push.
2. **Accounting (banker's) method:** Charge every `push_back` **3 credits**: spend `1` credit to write the element, and bank `2` credits. Between capacity $c/2$ and capacity $c$, you push $c/2$ new elements, banking $2 \times (c/2) = c$ credits—the exact cost to copy all $c$ elements when the array doubles to $2c$.
3. **Potential method:** Define a potential function $\Phi = 2 \cdot \text{size} - \text{capacity}$ representing saved work. Right after doubling ($\text{size} = c/2$, $\text{cap} = c$), $\Phi = 0$. Right before the next doubling ($\text{size} = c$, $\text{cap} = c$), $\Phi = c$, which pays for copying all $c$ elements so amortized cost $\hat{c}_i = c_i + \Phi_i - \Phi_{i-1} \le 3$ on every step.

### Growth Factor Trade-Offs and the Latency Caveat

| Growth rule | Total copies for $n$ pushes | Amortized push | Memory / allocator effect |
| --- | --- | --- | --- |
| `× 2` | $< 2n$ | $O(1)$ | Each new block exceeds all earlier freed blocks combined, so the allocator can never reuse them for the next growth |
| `× 1.5` | $2n\text{–}3n$ ($< 3n$) | $O(1)$ | Sum of earlier freed blocks eventually exceeds the next allocation, enabling heap reuse |
| `+ 1,000` (fixed) | $\approx n^2 / 2{,}000$ | $O(n)$ | Copy counts form an arithmetic series ($\Theta(n^2)$ total copies!) |

**Critical production warning:** Amortized $O(1)$ is **not** a per-request latency guarantee. One unlucky `push_back` still copies $n$ elements inside a single request, creating a p99.99 spike. Call `reserve(expected_size)` up front on latency-sensitive paths.

---

## 2. Collisions: The Birthday Bound

Suppose a pipeline deduplicates events by hashing each event to a uniform random 32-bit integer ($N = 2^{32} \approx 4.3 \times 10^9$ possible values). Most engineers guess you are safe up to hundreds of millions of events.

In reality, every new item can collide with *any* previous item, so with $n$ items there are $\binom{n}{2} \approx \frac{n^2}{2}$ pairs that can collide. The probability of at least one collision is approximately:

$$P(\text{collision}) \approx 1 - e^{-n^2 / (2N)}$$

Setting $P = 0.5$ gives the **birthday bound**:

$$n \approx 1.18\sqrt{N}$$

| Key space | Exact $N$ | 50% collision chance at $n \approx 1.18\sqrt{N}$ |
| --- | --- | --- |
| 32-bit hash | $2^{32} \approx 4.3 \times 10^9$ | **~77,000 items** |
| 64-bit random ID | $2^{64} \approx 1.8 \times 10^{19}$ | **~5.1 billion items** |
| UUIDv4 (122 random bits) | $2^{122} \approx 5.3 \times 10^{36}$ | **~$2.7 \times 10^{18}$ items** |

**Worked check:** Deduplicating $100{,}000$ events with a 32-bit hash gives $n^2 / (2N) = 10^{10} / (8.59 \times 10^9) \approx 1.16$, so $P(\text{collision}) \approx 1 - e^{-1.16} \approx \mathbf{69\%}$! Moving to 64-bit hashes drops the collision chance at $100{,}000$ items to $10^{10} / (3.69 \times 10^{19}) \approx 2.7 \times 10^{-10}$, and 128-bit hashes/UUIDv4 make accidental collisions negligible at planetary scale.

---

## 3. Queuing Math: Little's Law and the Utilization Knee

### Little's Law ($L = \lambda W$)

For any stable system (requests leaving at the same average rate they arrive), the average number of requests currently inside the system ($L$) equals the arrival rate ($\lambda$) multiplied by the average time each request spends inside ($W$):

$$L = \lambda W$$

Watch what happens to a service with a fixed 500-thread worker pool receiving $\lambda = 8{,}000\text{ req/s}$ when a downstream database slows down by 10×:

| State | Arrival rate $\lambda$ | Latency $W$ | In-flight concurrency $L = \lambda W$ | 500-thread pool |
| --- | --- | --- | --- | --- |
| Normal | `8,000 req/s` | `25 ms` (`0.025 s`) | `200` | Healthy (40% busy) |
| Slow DB | `8,000 req/s` | `250 ms` (`0.25 s`) | **`2,000`** | **Exhausted** — requests queue and time out |

If latency doubles at constant arrival rate, required concurrency immediately doubles.

### Utilization ($\rho$) and the M/M/1 Knee

**Utilization ($\rho$)** is the fraction of time a server is busy: arrival rate divided by maximum service rate ($\rho = \lambda / \mu$).

In the classic single-server random-arrival queue (**M/M/1**), if pure processing takes service time $S$, the average total time (waiting + service) is:

$$W = \frac{S}{1 - \rho}$$

| Utilization $\rho$ | $1 - \rho$ | Mean total time $W = S / (1 - \rho)$ |
| --- | --- | --- |
| `50%` | `0.50` | `2S` |
| `80%` | `0.20` | `5S` |
| `90%` | `0.10` | **`10S`** *(2× jump from 80%!)* |
| `95%` | `0.05` | `20S` |
| `99%` | `0.01` | `100S` |

In an M/M/1 queue, response time is exponentially distributed, so **p99 latency is roughly $4.6 \times$ the mean** ($\ln 100 \approx 4.605$). Real servers are not pure M/M/1, but the hyperbolic **knee** near 80% utilization is universal—going from 80% to 90% busy doubles latency and leaves zero headroom for traffic bursts or a single failed host, which is why production capacity plans target **50–70% utilization**.

---

## Further Reading

- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §5.4.1 (birthday paradox), §16.1–16.4 (aggregate, accounting, potential methods, dynamic tables).
- *Mathematics for Computer Science* (MIT 6.042J), [local](../../../resources/books/math-for-cs.pdf): §16.4 (birthday principle).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §2.6.5 (Queueing Theory; skip M/D/1 derivations).

---

## Q&A

<!-- id: cpp-math-accounting-credits p1 -->
<details>
<summary>In the accounting proof for a doubling array, how many units does each <code>push_back</code> charge?</summary>

`3` units: `1` for its own write and `2` banked to pay for future doubling copies.
</details>

<!-- id: cpp-math-potential-fn p2 -->
<details>
<summary>Potential function <code>Φ</code> for amortized O(1) push in a doubling array?</summary>

`Φ = 2·size − capacity` (0 right after growth, `capacity` right before the next copy).
</details>

<!-- id: cpp-math-growth-by-constant -->
<details>
<summary>Why does growing a buffer by a fixed <code>+4 KB</code> cost <code>Θ(n²)</code> total copies?</summary>

Copy counts form an arithmetic series (`Θ(n²)`); multiplicative growth forms a geometric series (`Θ(n)`).
</details>

<!-- id: cpp-math-1-5x-growth p1 -->
<details>
<summary>Why do some allocators grow vectors by <code>×1.5</code> instead of <code>×2</code>?</summary>

With `×2`, each block exceeds all earlier freed blocks combined; `×1.5` enables freed-space reuse.
</details>

<!-- id: cpp-math-amortized-not-latency -->
<details>
<summary><code>vector::push_back</code> is amortized O(1), yet p99.99 latency spikes on growth. Why?</summary>

Amortized bounds the sequence average, not one call—growth copies `O(n)` at once (`reserve` avoids it).
</details>

<!-- id: cpp-math-birthday-formula -->
<details>
<summary>Birthday bound: how many uniform items hit a 50% collision chance in <code>N</code> values?</summary>

About `1.18 √N` (from `1 − e^(−n²/2N)`).
</details>

<!-- id: cpp-math-birthday-dedup p1 -->
<details>
<summary>Roughly how many items trigger a 50% collision chance in 32-bit vs. 64-bit hashes?</summary>

~77,000 items for 32-bit; ~5.1 billion items for 64-bit.
</details>

<!-- id: cpp-math-birthday-uuid p2 -->
<details>
<summary>Roughly how many UUIDv4s (122 random bits) reach a 50% collision probability?</summary>

About `2.7 × 10¹⁸` items.
</details>

<!-- id: cpp-math-littles-law-pool -->
<details>
<summary>Latency doubles at constant arrival rate <code>λ</code>. What happens to in-flight concurrency?</summary>

By Little's Law (`L = λW`), in-flight requests double, risking exhaustion of fixed pools.
</details>

<!-- id: cpp-math-utilization-def p1 -->
<details>
<summary>In queuing theory, how is utilization <code>ρ</code> defined?</summary>

Arrival rate divided by service rate (fraction of time the server is busy).
</details>

<!-- id: cpp-math-utilization-knee p1 -->
<details>
<summary>An M/M/1 server goes from 80% to 90% utilization. How does mean latency change?</summary>

Doubles from `5S` to `10S`, because mean time in system is `S / (1 − ρ)`.
</details>

<!-- id: cpp-math-mm1-p99 p2 -->
<details>
<summary>In an M/M/1 queue, what is the ratio of p99 latency to mean latency?</summary>

About `4.6×` (`ln 100`), since time in system is exponentially distributed.
</details>

<!-- id: cpp-math-target-utilization -->
<details>
<summary>Why do capacity plans target 50–70% utilization?</summary>

Delay grows as `1 / (1 − ρ)`, exploding past ~80% with no burst or failover headroom.
</details>

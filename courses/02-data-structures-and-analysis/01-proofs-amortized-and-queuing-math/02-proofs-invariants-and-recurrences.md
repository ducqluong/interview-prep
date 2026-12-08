# Proofs, Loop Invariants, and Recurrences

Writing fast code is useless if an off-by-one bug silently breaks an edge case or a recursive function scales worse than you thought. Three tools—**induction**, **invariants**, and **recurrence solving (the Master Theorem)**—turn hand-waving into mechanical verification.

---

## 1. Proof Techniques in Plain Language

Suppose you want to verify a claim of the form *"If $P$ is true, then $Q$ is true"* ($P \implies Q$):

| Technique | What you assume | What you prove | Concrete example |
| --- | --- | --- | --- |
| **Direct** | Assume $P$ | Derive $Q$ directly | Sum of two even numbers $2a + 2b = 2(a+b)$ is even |
| **Contrapositive** | Assume $\neg Q$ | Derive $\neg P$ | If $n^2$ is even, then $n$ is even (prove: odd $n \implies$ odd $n^2$) |
| **Contradiction** | Assume $P \land \neg Q$ | Derive an impossibility | $\sqrt{2} = p/q$ in lowest terms forces both $p$ and $q$ even |
| **Counterexample** | Disproving "for all $x$" | Exhibit **one** $x$ that breaks it | "Every prime is odd" → broken by $2$ |

To test whether a greedy idea or data-structure claim is actually true, actively search for the **smallest counterexample**: empty input, 1 element, all-equal elements, duplicates, and boundary indices break most flawed claims immediately.

---

## 2. Induction and Strong Induction

**Mathematical induction** proves a statement $P(n)$ for every integer $n \ge n_0$ in two steps—just like knocking down an infinite line of dominoes:

1. **Base case:** Prove $P(n_0)$ directly (knock down the first domino).
2. **Inductive step:** Assume $P(k)$ holds (the inductive hypothesis) and prove $P(k + 1)$ follows from it (every falling domino knocks down the next).

### Worked Example — Ordinary Induction

Prove $1 + 3 + 5 + \dots + (2n - 1) = n^2$ for all $n \ge 1$:

- **Base case ($n = 1$):** Left side is $1$; right side is $1^2 = 1$. Holds.
- **Inductive step:** Assume $1 + 3 + \dots + (2k - 1) = k^2$. Add the next odd term $(2(k+1) - 1) = 2k + 1$ to both sides:
  $$1 + 3 + \dots + (2k - 1) + (2k + 1) = k^2 + 2k + 1 = (k + 1)^2$$
  Therefore $P(k) \implies P(k+1)$, so the formula holds for all $n \ge 1$.

### Strong Induction (For Recursive Splits)

Ordinary induction only assumes $P(k)$ to prove $P(k+1)$. Divide-and-conquer algorithms like merge sort split size $n$ into halves of size $\lfloor n/2 \rfloor$—much smaller than $n - 1$. **Strong induction** assumes $P(j)$ holds for **every** $j \le k$ to prove $P(k+1)$, letting you assume every smaller recursive subproblem is already correct.

---

## 3. Loop Invariants and Data-Structure Invariants

A **loop invariant** is induction applied to a `for` or `while` loop. Every loop-invariant proof checks three moments:

1. **Initialization:** The invariant holds right before the first iteration begins.
2. **Maintenance:** If the invariant holds before an iteration, the loop body preserves it for the next iteration.
3. **Termination:** When the loop condition becomes false, the invariant plus the exit condition directly imply the final answer is correct.

### Worked Example — Insertion Sort Invariant

```cpp
for (int i = 1; i < n; ++i) {
    int key = a[i];
    int j = i - 1;
    while (j >= 0 && a[j] > key) {
        a[j + 1] = a[j];
        --j;
    }
    a[j + 1] = key;
}
```

**Invariant:** At the start of outer iteration `i`, the prefix `a[0..i)` contains the original first `i` elements in sorted order.

| Step | Check |
| --- | --- |
| **Initialization (`i = 1`)** | `a[0..1)` has 1 element — trivially sorted |
| **Maintenance** | Shifting elements `> key` right and placing `key` into the gap inserts `a[i]` into sorted position, so `a[0..i+1)` holds the original first `i + 1` elements in sorted order |
| **Termination (`i == n`)** | `a[0..n)` holds all `n` original elements in sorted order |

The exact same idea governs **data-structure invariants**: a property that holds after construction and is preserved by every public method (for example, a binary search tree's left/right ordering, or an open-addressing hash map keeping `live + tombstones <= 3/4 * capacity`). Checking data-structure invariants inside randomized unit tests catches pointer and state bugs after a few dozen operations instead of in production.

---

## 4. Recurrences and the Master Theorem

When a recursive algorithm breaks an input of size $n$ into $a$ subproblems of size $n / b$ and spends $f(n)$ work splitting and combining them, its runtime satisfies:

$$T(n) = a \cdot T\!\left(\frac{n}{b}\right) + f(n)$$

Picture the recursion tree:
- Depth is $\log_b n$.
- Number of leaves at the bottom is $a^{\log_b n} = n^{\log_b a}$.
- The **Master Theorem** compares the combine work at the root, $f(n)$, against the leaf count, $n^{\log_b a}$:

| Case | Condition | Where most work sits | Result $T(n)$ |
| --- | --- | --- | --- |
| **Leaves win** | $f(n)$ is polynomially smaller than $n^{\log_b a}$ | Bottom of the tree | $\Theta(n^{\log_b a})$ |
| **Tie** | $f(n) = \Theta(n^{\log_b a})$ | Equal work at every level ($\log_b n$ levels) | $\Theta(n^{\log_b a} \log n)$ |
| **Root wins** | $f(n)$ is polynomially larger than $n^{\log_b a}$ (plus regularity) | Top of the tree | $\Theta(f(n))$ |

### Worked Examples — Solving Four Recurrences

| Algorithm / Recurrence | $a$, $b$ | Leaf work $n^{\log_b a}$ | Combine work $f(n)$ | Winner | $T(n)$ |
| --- | --- | --- | --- | --- | --- |
| Binary search: $T(n/2) + 1$ | $1, 2$ | $n^{\log_2 1} = 1$ | $1$ | **Tie** | $\Theta(\log n)$ |
| Merge sort: $2T(n/2) + n$ | $2, 2$ | $n^{\log_2 2} = n$ | $n$ | **Tie** | $\Theta(n \log n)$ |
| Karatsuba: $3T(n/2) + n$ | $3, 2$ | $n^{\log_2 3} \approx n^{1.585}$ | $n$ | **Leaves** | $\Theta(n^{1.585})$ |
| Heavy combine: $2T(n/2) + n^2$ | $2, 2$ | $n^{\log_2 2} = n$ | $n^2$ | **Root** | $\Theta(n^2)$ |

---

## Further Reading

- *Mathematics for Computer Science* (MIT 6.042J), [local](../../../resources/books/math-for-cs.pdf): §1.5–1.8 (proof techniques), §5.1–5.2 (ordinary and strong induction), §5.4 (invariants).
- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §2.1 (loop invariant for insertion sort), §4.3–4.5 (recursion trees and the master method).

---

## Q&A

<!-- id: cpp-math-contrapositive-vs-contradiction p2 -->
<details>
<summary>To prove <code>P ⇒ Q</code>, what do contrapositive vs. contradiction each assume?</summary>

Contrapositive assumes `¬Q` to derive `¬P`; contradiction assumes `P ∧ ¬Q` to reach an impossibility.
</details>

<!-- id: cpp-math-induction-parts p1 -->
<details>
<summary>What two steps complete an ordinary proof by induction?</summary>

Base case (`P(0)` or `P(1)`) and inductive step (`P(k) ⇒ P(k+1)`).
</details>

<!-- id: cpp-math-strong-induction p1 -->
<details>
<summary>How does strong induction differ from ordinary induction?</summary>

The inductive step assumes `P(j)` for all `j ≤ k`, needed for divide-and-conquer recursion.
</details>

<!-- id: cpp-math-loop-invariant-parts p1 -->
<details>
<summary>What three parts make up a loop-invariant proof?</summary>

Initialization (before loop), maintenance (preserved each iteration), and termination (yields correctness at exit).
</details>

<!-- id: cpp-math-master-theorem-trace -->
<details>
<summary>In <code>T(n) = aT(n/b) + f(n)</code>, what two terms does the Master Theorem compare?</summary>

Combine work `f(n)` vs. leaf work `n^(log_b a)`; larger wins, tie multiplies by `log n`.
</details>

<!-- id: cpp-math-master-examples p1 -->
<details>
<summary>Solve <code>T(n) = 3T(n/2) + n</code> via the Master Theorem.</summary>

`Θ(n^1.585)`—leaf work `n^(log₂ 3)` polynomially dominates `f(n) = n`.
</details>

<!-- id: cpp-math-counterexample p2 -->
<details>
<summary>How do you disprove a claim of the form "for every x"?</summary>

Exhibit one counterexample, as 2 breaks "every prime is odd."
</details>

<!-- id: cpp-math-contrapositive-example p2 -->
<details>
<summary>Prove "if n² is even, n is even" by contrapositive. What do you show?</summary>

That an odd `n` always gives an odd `n²`.
</details>

<!-- id: cpp-math-insertion-invariant p1 -->
<details>
<summary>Insertion sort's invariant at the start of outer iteration <code>i</code>?</summary>

`a[0..i)` holds the original first `i` elements, in sorted order.
</details>

<!-- id: cpp-math-ds-invariant p2 -->
<details>
<summary>A BST's ordering holds after construction and after every public method. What is this property called?</summary>

A data-structure invariant, best checked inside randomized tests.
</details>

<!-- id: cpp-math-recursion-leaves p1 -->
<details>
<summary>In <code>T(n) = aT(n/b) + f(n)</code>, how many leaves does the recursion tree have?</summary>

`n^(log_b a)`, reached at depth `log_b n`.
</details>

<!-- id: cpp-math-master-binary-search -->
<details>
<summary>Solve <code>T(n) = T(n/2) + 1</code> with the Master Theorem.</summary>

Tie: leaf work `n⁰ = 1` matches `f(n)`, giving Θ(log n).
</details>

<!-- id: cpp-math-master-merge-sort -->
<details>
<summary>Solve <code>T(n) = 2T(n/2) + n</code> with the Master Theorem.</summary>

Tie: leaf work `n` matches `f(n)`, giving Θ(n log n).
</details>

<!-- id: cpp-math-master-root-wins p1 -->
<details>
<summary>Solve <code>T(n) = 2T(n/2) + n²</code> with the Master Theorem.</summary>

Root wins: `n²` dominates leaf work `n`, giving Θ(n²).
</details>

# Undefined Behavior and Implicit Conversions

Two lines of C++ can look completely harmless, compile cleanly, and still produce wrong answers or disappear completely when optimizations turn on. Most of these surprises trace back to two rules: what C++ calls **undefined behavior**, and how C++ silently converts integer types before comparing or computing with them.

---

## 1. Two Bugs That Look Impossible

Start with two short snippets:

```cpp
// Bug 1: comparing a negative int with vector::size()
std::vector<int> v = {10, 20, 30};
int n = -1;
if (n < v.size()) {
    // NEVER RUNS!  -1 < 3 evaluates to FALSE!
}
```

```cpp
// Bug 2: checking for signed integer overflow after the fact
bool overflowed(int x) {
    return (x + 1) < x;   // Under -O2, the compiler compiles this entire function to: return false;
}
```

Neither bug is a compiler defect. Bug 1 happens because of C++'s silent **conversion rules**; Bug 2 happens because of **undefined behavior (UB)**.

---

## 2. Undefined, Unspecified, and Implementation-Defined Behavior

When the C++ standard deliberately leaves something open, it puts it into one of three categories:

| Category | What the standard allows | Examples |
| --- | --- | --- |
| **Implementation-defined** | Each compiler/platform picks one behavior and must document it | `sizeof(long)` (8 on Linux/macOS, 4 on Windows); whether plain `char` is signed or unsigned |
| **Unspecified** | One of several valid outcomes, not required to be documented | Whether `a()` or `b()` runs first in `f(a(), b())` |
| **Undefined behavior (UB)** | **Zero guarantees at all** — anything is permitted | Signed integer overflow, null dereference, out-of-bounds array access, use-after-free, data races |

### Why UB Does Not Simply Mean "Crash"

A common misconception is that undefined behavior crashes your program. In reality, UB is a **contract with the optimizer**: the compiler is allowed to assume UB *never* happens in any valid program and transform your code based on that assumption.

Watch what happens to Bug 2 (`return (x + 1) < x;`) for a signed `int x`:

- In math, if `x` cannot overflow, `x + 1` is **always** strictly greater than `x`.
- Because signed overflow is UB, the optimizer assumes `x + 1` never overflows.
- Therefore, `(x + 1) < x` can never be true, so `-O2` deletes the addition and comparison completely and emits `return false;`!

That is why code with UB often appears to work in `-O0` debug builds (where the optimizer isn't aggressively eliminating branches) and mysteriously breaks in `-O2` release builds.

**The fix for signed overflow checks:** Always test *before* the operation using the limit constant:

```cpp
// Safe: never triggers signed overflow
bool will_overflow(int x) {
    return x == INT_MAX;
}
```

By contrast, **unsigned integer overflow is well-defined**: it wraps cleanly modulo $2^w$ (`UINT_MAX + 1u == 0u`), so `if (u + 1u < u)` for `unsigned int u` is *not* UB and is never deleted by `-O2`.

---

## 3. Silent Integer Conversions

Whenever an operator (`+`, `*`, `<`, `==`) combines two values of different integer types, C++ converts them to a **common type** before running the CPU instruction. Three rules cause almost every real-world bug:

1. **Integral promotion:** Types narrower than `int` (`uint8_t`, `char`, `short`) are promoted to `int` before arithmetic.
2. **Usual arithmetic conversions:** When mixing signed and unsigned types, **unsigned wins** if the unsigned type is at least as wide as the signed type. If the signed type is strictly wider and can hold every value of the unsigned type, **signed wins**.
3. **Result type follows the operands, not the destination:** The right-hand side finishes computing in its operand type *before* being widened into the variable on the left.

### Tracing Six Classic Conversion Traps Step by Step

| Code | What C++ actually computes | Result & safe fix |
| --- | --- | --- |
| `int n = -1; n < v.size()` (where `v.size()` is `size_t` = `3`) | `size_t` (64-bit unsigned) is wider than `int` (32-bit signed) → `n` converts to `size_t`, turning `-1` into $2^{64} - 1$ (`18,446,744,073,709,551,615`) | **`false`** (`18446744073709551615 < 3`); fix: `std::cmp_less(n, v.size())` |
| `int64_t x = -1; x < uint32_t{1}` | `int64_t` can hold every possible `uint32_t` (`0`..`4.29B`) → `uint32_t{1}` widens to signed `int64_t{1}` | **`true`** (`-1 < 1`) |
| `for (size_t i = 0; i < v.size() - 1; ++i)` on an **empty** vector (`size == 0`) | `0u - 1u` wraps modulo $2^{64}$ to $2^{64} - 1$ (`SIZE_MAX`) | Loops out of bounds and crashes; fix: `i + 1 < v.size()` |
| `uint8_t a = 200, b = 100; uint8_t s = a + b;` | Both promote to `int` → `200 + 100 = 300` (`0x012c`); storing into 8-bit `uint8_t` keeps only the low 8 bits (`0x2c`) | **`44`** (`300 - 256`) |
| `int count = 100000, item = 100000; int64_t total = count * item;` | Multiplication runs in 32-bit `int` **first** ($10^{10} > 2.1 \times 10^9$ → signed overflow UB!), then widens the corrupted result | Negative garbage / UB; fix: `std::int64_t{count} * item` |
| `char c = '\xe9'; if (c >= 0x80)` on x86-64 / Apple ARM64 | Plain `char` is signed (`-128..127`), so byte `0xE9` reads as **`-23`**, which is `< 128` | **`false`** (never triggers); fix: use `unsigned char`, `uint8_t`, or `std::byte` for raw bytes |

### Brace Initialization Catches Narrowing

Assignment `=` silently truncates floating-point numbers and wide integers; `{}` brace initialization rejects narrowing conversions at compile time:

```cpp
int a = 3.7;   // compiles silently → truncates to 3
int b{3.7};    // COMPILE ERROR: narrowing conversion from double to int
```

---

## 4. `const` Pointers and `explicit` Constructors

Two keywords prevent accidental mutation and accidental type conversions at API boundaries:

### Reading `const` Right-to-Left

- **`const int* p`**: pointer to a `const int` — forbids writing `*p = 5;`, allows re-pointing `p = &other;`.
- **`int* const p`**: `const` pointer to an `int` — allows writing `*p = 5;`, forbids re-pointing `p = &other;`.

### Blocking Silent Conversions With `explicit`

In C++, any single-argument constructor acts as an **automatic implicit conversion** unless you mark it `explicit`:

```cpp
struct Seconds {
    int value;
    Seconds(int s) : value(s) {}          // NOT explicit!
};

void set_timeout(Seconds t);

set_timeout(500);   // silently converts raw int 500 into Seconds{500}!
                    // (Did the caller mean 500 seconds or 500 milliseconds?)
```

Adding **`explicit Seconds(int s)`** blocks the implicit conversion so `set_timeout(500)` fails to compile, forcing callers to write the unambiguous `set_timeout(Seconds{500})`.

---

## Further Reading

- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §1.4–1.6 (types, variables, arithmetic, constants).
- *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Item 7 (braces vs. parentheses).
- [cppreference: Implicit conversions](https://en.cppreference.com/w/cpp/language/implicit_conversion) (integral promotion and usual arithmetic conversions).

---

## Q&A

<!-- id: cpp-types-ub-vs-impl-defined -->
<details>
<summary>Implementation-defined behavior vs. undefined behavior (UB)?</summary>

Implementation-defined has one compiler-documented choice; UB has zero guarantees and enables optimizer assumptions.
</details>

<!-- id: cpp-types-unspecified p2 -->
<details>
<summary>What category of behavior is argument evaluation order in <code>f(a(), b())</code>?</summary>

Unspecified behavior: one of several valid outcomes, not required to be documented.
</details>

<!-- id: cpp-types-ub-not-crash -->
<details>
<summary>Why can code with UB pass in <code>-O0</code> debug builds and break at <code>-O2</code>?</summary>

Optimizers assume UB never occurs and delete checks or branches that debug builds kept.
</details>

<!-- id: cpp-types-widen-too-late -->
<details>
<summary><code>int64_t total = count * item_bytes;</code> with two <code>int</code>s goes negative. Why?</summary>

Multiplication overflows in 32-bit `int` before widening; cast an operand (`std::int64_t{count} * item_bytes`).
</details>

<!-- id: cpp-types-overflow-check-deleted p1 -->
<details>
<summary>Why can <code>-O2</code> optimize <code>if (x + 1 &lt; x)</code> to <code>false</code> for signed <code>int x</code>?</summary>

Signed overflow is UB, so `-O2` proves `x + 1 < x` impossible; check `x == INT_MAX` beforehand.
</details>

<!-- id: cpp-types-unsigned-wraps -->
<details>
<summary>Signed vs. unsigned integer overflow in C++?</summary>

Signed overflow is undefined behavior; unsigned overflow is defined and wraps modulo 2^N.
</details>

<!-- id: cpp-types-char-signedness p1 -->
<details>
<summary><code>if (c &gt;= 0x80)</code> on a plain <code>char</code> never triggers on x86-64 or Apple ARM64. Why?</summary>

Plain `char` is signed there (0xE9 reads as −23); use `unsigned char`, `uint8_t`, or `std::byte`.
</details>

<!-- id: cpp-types-int-vs-size-t p1 -->
<details>
<summary>Why is <code>int n = -1; n &lt; v.size()</code> false?</summary>

`n` converts to `size_t` (2⁶⁴−1); `std::cmp_less(n, v.size())` compares correctly.
</details>

<!-- id: cpp-types-signed-wider-unsigned p2 -->
<details>
<summary>Result of <code>int64_t{-1} &lt; uint32_t{1}</code> and why?</summary>

`true`—`int64_t` holds every `uint32_t`, so `uint32_t` widens to signed `int64_t`.
</details>

<!-- id: cpp-types-size-minus-one -->
<details>
<summary><code>for (size_t i = 0; i &lt; v.size() - 1; ++i)</code> on an empty vector: what happens?</summary>

`v.size() - 1` wraps to 2⁶⁴−1, reading out of bounds; write `i + 1 < v.size()`.
</details>

<!-- id: cpp-types-integral-promotion p1 -->
<details>
<summary><code>uint8_t a = 200, b = 100; uint8_t s = a + b;</code> — value of <code>s</code> and why?</summary>

`44`—both promote to `int` (`300`), and storing back keeps only the low 8 bits.
</details>

<!-- id: cpp-types-brace-narrowing p1 -->
<details>
<summary><code>int x = 3.7;</code> vs. <code>int x{3.7};</code>?</summary>

`=` silently truncates to `3`; `{}` forbids narrowing conversions and fails to compile.
</details>

<!-- id: cpp-types-const-pointer -->
<details>
<summary><code>const int* p</code> vs. <code>int* const p</code>: what is forbidden in each?</summary>

`const int* p` forbids writing `*p`; `int* const p` forbids re-pointing `p`.
</details>

<!-- id: cpp-types-explicit -->
<details>
<summary>What does <code>explicit</code> on a one-argument constructor block?</summary>

Implicit conversions like `set_timeout(500)`, forcing callers to write `Seconds{500}`.
</details>

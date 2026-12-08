# Templates and Lambdas

Virtual functions let one compiled function handle many types at run time, paying an indirect call each time. Templates solve the same reuse problem at **compile time**—generating specialized, inlinable machine code per type with zero runtime overhead. Lambdas build on the same compile-time mechanism to create inlineable function objects on the spot.

---

## 1. How Templates Actually Work: Instantiation

Suppose you need a `max_of` function for `int`, `double`, and `std::string`. Instead of copy-pasting three nearly identical functions, you write one **template**—a blueprint parameterized by a type `T`:

```cpp
template <typename T>
T max_of(T a, T b) {
    return a < b ? b : a;
}

int main() {
    int x = max_of(3, 4);         // deduces T = int
    double y = max_of(2.5, 1.0);  // deduces T = double
}
```

A template by itself produces **zero machine code**. Every time your code uses `max_of` with a new type, the compiler stamps out a brand-new concrete function for that exact type (**instantiation** or **monomorphization**):

```cpp
// Generated automatically by the compiler inside your .o file:
int max_of<int>(int a, int b)          { return a < b ? b : a; }
double max_of<double>(double a, double b) { return a < b ? b : a; }
```

Each instantiated function is plain, type-specific machine code—no `vptr`, no `vtable`, and full inlining. The trade-off is build cost: more instantiations mean slower compile times and a larger executable binary.

### Class Templates and Non-Type Parameters

Templates work on classes too, and parameters do not have to be types—a **non-type template parameter** bakes a compile-time constant (like an array size) directly into the type:

```cpp
template <typename T, std::size_t N>
struct RingBuffer {
    T slots[N];
    std::size_t head = 0;
    std::size_t tail = 0;
};

RingBuffer<int, 64> small_buf;   // N = 64 baked into the type (sizeof slots == 256)
RingBuffer<int, 1024> big_buf;   // completely distinct type from RingBuffer<int, 64>
```

---

## 2. Why Template Definitions Must Live in Headers

Beginners often split a template class across `ring.h` and `ring.cpp` just like a normal class—and immediately hit a linker error. Trace what happens:

```cpp
// ring.h
template <typename T>
struct Box {
    T value;
    T get() const;   // declaration only
};

// ring.cpp
#include "ring.h"
template <typename T>
T Box<T>::get() const { return value; }   // nobody called Box<int>::get() inside ring.cpp!

// main.cpp
#include "ring.h"
int main() {
    Box<int> b{42};
    return b.get();  // needs Box<int>::get()
}
```

| File compiled | What the compiler sees | Symbols emitted in `.o` |
| --- | --- | --- |
| `ring.cpp` → `ring.o` | Sees the blueprint `Box<T>::get()`, but **zero** calls to `Box<int>::get()` | Emits **nothing** for `Box<int>::get()` |
| `main.cpp` → `main.o` | Sees `b.get()`, but only has the declaration—cannot stamp out the body | Emits `U Box<int>::get()` (undefined) |
| Linker | Joins `main.o` + `ring.o` | **Fails: `undefined reference to Box<int>::get()`** |

Because the compiler instantiates a template at the call site, it must see the **full template definition** there. That is why template definitions live in headers (`.h` / `.hpp`). *(Templates are exempt from the single-definition ODR rule: if multiple `.cpp` files instantiate `Box<int>::get()`, the linker deduplicates the identical copies.)*

---

## 3. `auto` Deduction, Concepts, and Virtuals vs. Templates

### `auto` Drops References and Top-Level `const`

`auto` deduces types using the exact same rules as a template parameter `template <typename T> void f(T x)`: it strips references and top-level `const` so the variable gets its own independent value.

```cpp
std::vector<std::string> names = {"ada", "alan"};

auto a = names[0];         // type is std::string → COPIES "ada"!
const auto& b = names[0];  // type is const std::string& → zero copy, read-only
auto& c = names[0];        // type is std::string& → zero copy, can modify names[0]
```

Always check whether you meant `const auto&` (or `auto&`) instead of plain `auto` when binding to elements of a container or returning large objects.

### Concepts

If someone calls an unconstrained `max_of` with an invalid type (say, a struct with no `<` operator), the compiler fails deep inside the template body and dumps pages of cryptic instantiation errors. A **concept** states the type requirement right on the signature:

```cpp
#include <concepts>

template <std::integral T>
T gcd(T a, T b) { /* ... */ }
```

Calling `gcd(2.5, 1.0)` now fails immediately at the call site with one crisp line explaining that `double` does not satisfy `std::integral`.

### Virtual Functions vs. Templates

| Axis | Virtual functions | Templates |
| --- | --- | --- |
| Type decided | Run time | Compile time |
| Per-call cost | Indirect call via `vtable`, blocks inlining | Direct call, fully inlinable |
| Code size | One compiled copy | One compiled copy per type instantiation |
| Mixed-type container | `std::vector<std::unique_ptr<Base>>` works | `Box<int>` and `Box<double>` are unrelated types |
| Choose when | Set of types is open or chosen at run time (plugins, config) | Types are known at compile time and speed matters (containers, hot algorithms) |

---

## 4. Lambdas, Closures, and `std::function`

A **lambda** lets you write a small inline function—often capturing nearby local variables—right where you need it (for example, as a sort comparator or callback):

```cpp
int threshold = 10;
auto above = [threshold](int x) { return x > threshold; };
auto count = [&threshold](int x) { if (x > threshold) ++threshold; };
```

### What the Compiler Actually Generates

A lambda is pure syntactic sugar. The compiler lowers `above` into an **unnamed class** (called a **closure**) whose captured variables become data members and whose body becomes `operator()`:

```cpp
// What the compiler generates for `above`:
class __lambda_1 {
    int threshold;                                  // copied from local `threshold`
public:
    __lambda_1(int t) : threshold(t) {}
    bool operator()(int x) const { return x > threshold; }
};
```

That single lowering explains everything about lambdas:

1. **Zero overhead with templates:** Every lambda expression gets its own **unique anonymous class type**. Passing a lambda to a templated function like `std::sort(v.begin(), v.end(), cmp)` instantiates `std::sort` for that exact closure type and inlines `operator()` completely.
2. **The dangling reference-capture bug (`[&]`):** Capturing by reference (`[&]` or `[&threshold]`) stores an actual `int&` member inside the closure pointing to the caller's stack frame. If that lambda outlives the function that created it—for example, queued onto a thread pool or saved as a callback—the stack frame dies and running the lambda later triggers **use-after-free**. Prefer explicit captures (`[threshold]`), and capture by value (or move an owning pointer in via **init-capture**: `[p = std::move(ptr)]() { ... }`) whenever a lambda runs asynchronously.

### Storing Different Lambdas Together: `std::function`

Because every lambda has a different unnamed type, you cannot put two different lambdas directly into a `std::vector` or pass them to a single non-template thread-pool queue.

`std::function<void()>` solves this with **type erasure**—it wraps any callable matching `void()` behind a single uniform type, using an internal vtable-like indirect call (blocking inlining) plus a heap allocation whenever the lambda's captures exceed its small internal buffer.

One catch: **`std::function` requires the wrapped callable to be copyable**, so it refuses to store a lambda that move-captured a `std::unique_ptr` (`[p = std::move(ptr)]`). Use templates on hot paths, `std::function` at erased callback boundaries, and C++23 **`std::move_only_function`** when callbacks own move-only resources.

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 11.6–11.7, 11.9–11.10 (function templates, instantiation, non-type parameters, templates across files); 13.13, 15.5 (class templates); 20.6–20.7 (lambdas and captures).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §7.1–7.4 (templates, parameterized operations, lambdas), §8.2 (concepts), §8.5 (template compilation model).
- *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Items 1–2 (template and `auto` deduction), Item 31 (avoid default capture modes).

---

## Q&A

<!-- id: cpp-tmpl-instantiation-tradeoff -->
<details>
<summary>Template monomorphization: runtime gain vs. build cost?</summary>

Zero-overhead, inlinable per-type machine code at the cost of slower compiles and larger binaries.
</details>

<!-- id: cpp-tmpl-nontype-param p1 -->
<details>
<summary>In <code>template &lt;typename T, std::size_t N&gt; struct RingBuffer</code>, what is <code>N</code>?</summary>

A non-type template parameter: a compile-time constant baked into the instantiated type.
</details>

<!-- id: cpp-tmpl-headers -->
<details>
<summary>Putting a template's method body in a <code>.cpp</code> file causes what error?</summary>

Linker `undefined reference`—the compiler needs the full definition at each call site to instantiate it.
</details>

<!-- id: cpp-tmpl-auto-copy -->
<details>
<summary><code>auto x = vec[0];</code> vs. <code>const auto&amp; x = vec[0];</code> — which copies?</summary>

`auto x` copies because `auto` drops references and top-level `const`; `const auto&` binds directly.
</details>

<!-- id: cpp-tmpl-concepts p1 -->
<details>
<summary>What advantage does <code>template &lt;std::integral T&gt;</code> give over an unconstrained template?</summary>

Rejects invalid type arguments up front with one concise diagnostic instead of instantiation noise.
</details>

<!-- id: cpp-tmpl-static-vs-dynamic-poly -->
<details>
<summary>Virtual functions vs. templates: when do you choose each?</summary>

Virtuals for runtime/open type sets or heterogeneous containers; templates for compile-time hot paths.
</details>

<!-- id: cpp-lam-closure -->
<details>
<summary>What does the compiler lower a C++ lambda into?</summary>

An unnamed class with a unique type: captures become members and the body becomes `operator()`.
</details>

<!-- id: cpp-lam-capture-ref -->
<details>
<summary>A lambda with <code>[&amp;]</code> is queued onto a thread pool. What bug follows?</summary>

Caller's stack frame dies before execution, dangling the captured references (use-after-free).
</details>

<!-- id: cpp-lam-move-capture p1 -->
<details>
<summary>How do you move a <code>std::unique_ptr</code> into a lambda capture?</summary>

Init-capture: `[p = std::move(ptr)]() { ... }`.
</details>

<!-- id: cpp-lam-std-function p1 -->
<details>
<summary>What overhead does <code>std::function</code> add over a template callable parameter?</summary>

Type erasure: an indirect call (blocks inlining) plus heap allocation if captures exceed small-buffer size.
</details>

<!-- id: cpp-lam-move-only-fn p2 -->
<details>
<summary>Why can't <code>std::function&lt;void()&gt;</code> store a lambda capturing a <code>unique_ptr</code>?</summary>

`std::function` requires copyable callables; use C++23 `std::move_only_function` for move-only captures.
</details>

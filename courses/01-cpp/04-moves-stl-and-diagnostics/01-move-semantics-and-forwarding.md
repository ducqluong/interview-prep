# Move Semantics and Perfect Forwarding

Copying a 10 MB `std::vector` allocates a fresh 10 MB heap block and copies every byte—even when the original vector is about to be destroyed on the very next line. **Move semantics** let C++ transfer ownership of that heap buffer in constant time by copying only the small stack header.

---

## 1. The Problem: Copying Something You Are About to Throw Away

Look at what a `std::vector<char>` holding 10 MB actually looks like in memory:

- **On the stack (24 bytes):** three 8-byte fields—`ptr` (address of the heap buffer), `size` (`10,000,000`), and `capacity` (`10,000,000`).
- **On the heap (10 MB):** the actual array of 10 million bytes starting at `0x6000`.

Now compare **copying** `a` into `b` vs. **moving** `a` into `b`:

- **Copy (`std::vector<char> b = a;`):** Allocates a brand-new 10 MB heap block at `0x9000` and copies all 10 million bytes from `0x6000` to `0x9000`. Both `a` and `b` own independent buffers.
- **Move (`std::vector<char> b = std::move(a);`):** Copies only the 24-byte stack header into `b` (`b.ptr = 0x6000`), then sets `a.ptr = nullptr`, `a.size = 0`, `a.capacity = 0`. Zero heap allocation, $O(1)$ time, and when `~a()` runs it calls `delete[] nullptr` (a safe no-op).

```mermaid
flowchart TB
    subgraph before["Before b = std::move(a)"]
        direction LR
        a1["a: ptr=0x6000, size=10M, cap=10M"] --> buf1["0x6000: 10 MB heap block"]
    end
    subgraph after["After b = std::move(a)"]
        direction LR
        b2["b: ptr=0x6000, size=10M, cap=10M"] --> buf2["0x6000: same 10 MB block"]
        a2["a: ptr=null, size=0, cap=0"]
    end
```

---

## 2. Value Categories and What `std::move` Actually Does

How does C++ know when it is safe to steal a buffer vs. when it must make a full copy? Every expression in C++ has a **value category**:

- **lvalue:** An object with a persistent identity (a name or address) that surrounding code can still read afterward—like a variable `s`. Stealing its buffer without permission would break later lines that use `s`, so lvalues bind to `const T&` and select the **copy constructor**.
- **rvalue:** Either a nameless temporary about to die (**prvalue**, e.g. `std::string("x")` or `make_vec()`) or a named variable you explicitly marked as expendable (**xvalue**, e.g. `std::move(s)`). Rvalues bind to an **rvalue reference (`T&&`)** and select the **move constructor**.

| Expression | Value category | Binds to `T&&`? | Overload chosen |
| --- | --- | --- | --- |
| `s` (named variable) | lvalue | No | Copy constructor `T(const T&)` |
| `std::string("x")`, `make_vec()` | prvalue | Yes | Move constructor `T(T&&)` (or elided) |
| `std::move(s)` | xvalue | Yes | Move constructor `T(T&&)` |

### `std::move` Moves Nothing

`std::move(s)` emits **zero runtime instructions**. It is literally a compile-time cast—`static_cast<T&&>(s)`—that turns lvalue `s` into an rvalue so overload resolution picks the move constructor (or move assignment) of whatever receives it. The receiving move constructor is what actually steals the pointer.

### What You May Do With a Moved-From Object

After `std::string b = std::move(a);`, the standard guarantees that a moved-from standard library object is in a **valid, unspecified state** (in practice usually empty, though a short string using small-string optimization may retain its old characters). Never assume its exact value; only perform operations with no preconditions on its contents:

- Destroy it (let it leave scope).
- Assign a brand-new value to it (`a = "fresh";`).
- Call precondition-free reset methods like `a.clear()`.

---

## 3. Copy Elision and the `return std::move` Trap

Since C++17, initializing an object from a prvalue constructs the object **directly in its final destination** with **zero copies and zero moves** (guaranteed **prvalue copy elision**):

```cpp
std::vector<int> make_vec() {
    return std::vector<int>(1000);   // constructed directly in caller's `v`!
}

std::vector<int> v = make_vec();     // 0 copies, 0 moves
```

When you return a **named local variable** (`std::vector<int> result; ... return result;`), compilers apply **NRVO (Named Return Value Optimization)** to construct `result` directly in the caller's slot as well—and if NRVO doesn't apply, the language automatically treats `return result;` as a move anyway.

**The pessimizing-move bug:** Writing `return std::move(result);` disables NRVO because the returned expression is no longer the bare variable name `result`, forcing an unnecessary move! `-Wpessimizing-move` flags this; always write plain `return result;`.

---

## 4. Why `vector` Growth Demands `noexcept` Move Constructors

Suppose `std::vector<Order>` has size 4, capacity 4, and you call `push_back` for a 5th `Order`. The vector allocates a new capacity-8 heap buffer and must relocate the 4 existing elements from the old buffer into the new buffer.

Think about what happens if `Order`'s move constructor could **throw an exception** on element 3:

- Elements 0, 1, and 2 have already been *moved out of* (emptied) in the old buffer.
- Element 3 throws an exception mid-move.
- The vector cannot roll back to its original state because elements 0–2 are destroyed/hollowed out—violating `push_back`'s **strong exception guarantee** (if `push_back` throws, the vector must stay unchanged).

To preserve that guarantee, `std::vector` checks `std::is_nothrow_move_constructible_v<T>` at compile time:

- If `Order(Order&&) noexcept` is marked **`noexcept`** (or `Order` is move-only) → `vector` moves all elements in $O(1)$ each.
- If a copyable `Order` has a hand-written move constructor **missing `noexcept`** → `vector` silently falls back to **deep-copying** every element on every reallocation!

Always mark custom move constructors and move assignment operators **`noexcept`**.

---

## 5. Perfect Forwarding (`std::forward`) and `emplace_back`

Suppose you write a generic wrapper function that passes its argument along to another function `sink()`:

```cpp
template <typename T>
void wrap(T&& arg) {                 // forwarding (universal) reference: binds to lvalues AND rvalues
    sink(std::forward<T>(arg));      // preserves caller's original value category
}
```

Inside `wrap`, `arg` has a *name*, so `arg` itself is an lvalue! Without `std::forward<T>(arg)`, `wrap(std::string("hi"))` would accidentally **copy** the temporary instead of moving it. Because `T` encodes whether the caller passed an lvalue or an rvalue, `std::forward<T>(arg)` casts `arg` back to an rvalue *only* when the caller originally passed an rvalue—copying lvalues and moving rvalues (**perfect forwarding**).

### `emplace_back` vs. `push_back`

- `v.push_back(x)` takes an already-constructed `T` and copies or moves it into `v`.
- `v.emplace_back(args...)` uses perfect forwarding to pass `args...` straight to `T`'s constructor, building the new element **in place** directly inside `v`'s buffer with no temporary object.

**One trap with `emplace_back`:** Because `emplace_back` invokes constructors directly, it can invoke **`explicit` constructors** that `push_back` would safely reject:

```cpp
std::vector<std::vector<int>> grid;
// grid.push_back(1'000'000);   // COMPILE ERROR: vector(size_t) is explicit
grid.emplace_back(1'000'000);   // COMPILES: silently allocates a vector of 1,000,000 zeros!
```

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 22.2–22.4 (rvalue references, move constructors, `std::move`).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §6.2 (copy and move).
- *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Item 14 (`noexcept`), Items 23–25 & 29 (moves and forwarding), Item 42 (emplacement).

---

## Q&A

<!-- id: cpp-move-why -->
<details>
<summary>Why is moving a 10 MB <code>std::vector</code> O(1)?</summary>

Copies only the 24-byte header (pointer, size, capacity) and nulls the source.
</details>

<!-- id: cpp-move-lvalue-rvalue -->
<details>
<summary>lvalue vs. rvalue: which binds to <code>T&amp;&amp;</code> for move overload resolution?</summary>

Rvalues (temporaries or `std::move`d expressions); named lvalues pick the copy overload.
</details>

<!-- id: cpp-move-is-a-cast -->
<details>
<summary>What runtime work does <code>std::move(a)</code> itself perform?</summary>

None—it only casts `a` to `T&&`; the receiving move operation steals the resource.
</details>

<!-- id: cpp-move-moved-from -->
<details>
<summary>Which operations remain safe on a moved-from standard library object?</summary>

Assign to it, destroy it, or call precondition-free methods like `clear()` (valid, unspecified state).
</details>

<!-- id: cpp-move-prvalue-elision p1 -->
<details>
<summary>In C++17, how many copies or moves run in <code>T x = make_t();</code>?</summary>

Zero—prvalue copy elision constructs the object directly in `x`.
</details>

<!-- id: cpp-move-pessimizing-return -->
<details>
<summary>Why does <code>-Wpessimizing-move</code> flag <code>return std::move(result);</code>?</summary>

Blocks NRVO and forces a move; plain `return result;` elides or implicitly moves.
</details>

<!-- id: cpp-move-forward -->
<details>
<summary>In <code>template &lt;class T&gt; void wrap(T&amp;&amp; arg)</code>, what does <code>std::forward&lt;T&gt;(arg)</code> preserve?</summary>

The argument's original value category: moves rvalues and copies lvalues.
</details>

<!-- id: cpp-move-noexcept-growth p1 -->
<details>
<summary><code>vector&lt;Order&gt;</code> deep-copies on growth despite a custom move constructor. What is missing?</summary>

`noexcept` on the move constructor, which `vector` requires to move safely during reallocation.
</details>

<!-- id: cpp-stl-emplace-explicit p2 -->
<details>
<summary><code>vector&lt;vector&lt;int&gt;&gt; v; v.emplace_back(1'000'000);</code> compiles. What happens?</summary>

Calls `vector<int>`'s `explicit` size constructor, appending a million zeros (`push_back` rejects it).
</details>

<!-- id: cpp-move-named-param-lvalue p1 -->
<details>
<summary>Inside <code>void wrap(T&amp;&amp; arg)</code>, what value category is the expression <code>arg</code>?</summary>

An lvalue: it has a name, so passing it on copies unless forwarded.
</details>

<!-- id: cpp-move-implicit-return-move p1 -->
<details>
<summary><code>return result;</code> names a local and NRVO doesn't apply. Copy or move?</summary>

Move: a returned local is implicitly treated as an rvalue.
</details>

<!-- id: cpp-move-nothrow-trait p2 -->
<details>
<summary>Which trait decides whether <code>std::vector</code> moves or copies elements during reallocation?</summary>

`std::is_nothrow_move_constructible_v<T>`, applied through `std::move_if_noexcept`.
</details>

<!-- id: cpp-move-emplace-vs-push -->
<details>
<summary>What does <code>emplace_back(args...)</code> avoid compared with <code>push_back(T(args...))</code>?</summary>

The temporary: it forwards `args` to construct the element in place.
</details>

<!-- id: cpp-move-sso-moved-from p2 -->
<details>
<summary>Why can a moved-from short <code>std::string</code> still hold its old characters?</summary>

SSO stores short strings inline, so the move copies bytes instead of stealing a pointer.
</details>

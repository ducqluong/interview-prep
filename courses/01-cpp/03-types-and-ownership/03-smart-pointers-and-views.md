# Smart Pointers and Non-Owning Views

Raw pointers carry no ownership contract: looking at `Node* p`, you cannot tell whether you are supposed to call `delete p`, leave it alone, or check if someone else already freed it. Modern C++ separates **owning handles** (`std::unique_ptr`, `std::shared_ptr`) from **non-owning observers** (`T*`, `T&`, `std::string_view`, `std::span`) right in the type system.

---

## 1. Three Categories of Values

Every variable you hold in C++ falls into one of three categories:

| Category | Examples | What copying does |
| --- | --- | --- |
| **Plain value** | `int`, `double`, plain `struct` | Copies the bytes; both copies are independent |
| **Owning handle** | `std::string`, `std::vector`, `std::unique_ptr`, `std::shared_ptr` | Owns a heap resource and frees it in its destructor |
| **Non-owning view** | `T*`, `T&`, `std::string_view`, `std::span` | Borrows an address to someone else's data; never frees it |

Raw pointers (`T*`) and references (`T&`) are completely fine in modern C++—**strictly as non-owning observers** when the owner's lifetime clearly outlives the observer. Bugs happen when raw pointers try to *own* memory, or when a view outlives its owner.

---

## 2. Exclusive Ownership: `std::unique_ptr<T>`

`std::unique_ptr<T>` is the default heap owner in C++: one single owner holds the pointer, and its destructor calls `delete` automatically when it leaves scope.

```cpp
auto p = std::make_unique<int>(42);   // allocates int(42) on the heap
// auto q = p;                        // COMPILE ERROR: unique_ptr cannot be copied!
auto q = std::move(p);                // transfers ownership: q owns 42, p becomes nullptr
// when q leaves scope, ~unique_ptr() calls delete automatically
```

- **Size:** Exactly **1 pointer (8 bytes)**—identical to a raw `T*` with zero runtime overhead.
- **No accidental double-free:** Copying is deleted at compile time; ownership can only be transferred explicitly with `std::move`.
- **No cycles:** Because only one handle owns any object, reference cycles are impossible.

---

## 3. Shared Ownership: `std::shared_ptr<T>` and `std::weak_ptr<T>`

Sometimes two independent parts of a program genuinely share an object and neither knows ahead of time who will finish using it last (for example, a cache entry still being read by an in-flight request after eviction). `std::shared_ptr<T>` tracks how many owners remain using a **reference count** stored in a small heap object called a **control block**.

### Inside `shared_ptr`: Two Pointers and a Control Block

```mermaid
flowchart LR
    sp1["shared_ptr a (16 B)"] --> obj["T object"]
    sp1 --> cb["control block (strong: 2, weak: 1)"]
    sp2["shared_ptr b (16 B)"] --> obj
    sp2 --> cb
    wp["weak_ptr w (16 B)"] -.-> cb
```

- **Size:** **2 pointers (16 bytes)**—one to the `T` object, one to the control block.
- **Copy cost:** Copying a `shared_ptr` performs an **atomic increment** on the strong count; destroying one performs an **atomic decrement**. When the strong count drops to `0`, the `T` object is destroyed.

### `std::make_shared<T>` vs. `std::shared_ptr<T>(new T)`

- `std::shared_ptr<T>(new T)` performs **two separate heap allocations**: one for `T`, and a second for the control block.
- **`std::make_shared<T>()`** allocates **one combined heap block** holding both `T` and its control block side by side—halving allocation overhead and improving cache locality.

**Subtle trade-off with `weak_ptr`:** The control block tracks two counts—**strong** (`shared_ptr`s) and **weak** (`weak_ptr`s). Trace what happens with `make_shared` as handles die:

| Event | Strong count | Weak count | State of `T` and combined memory block |
| --- | --- | --- | --- |
| `auto a = std::make_shared<T>();` | `1` | `0` | `T` alive; 1 combined heap block allocated |
| `auto b = a; std::weak_ptr<T> w = a;` | `2` | `1` | Both `a`, `b` own `T`; `w` observes |
| `a.reset(); b.reset();` | **`0`** | `1` | **`~T()` runs now**, **but the combined memory block cannot be freed yet** because `w` still points to the control block inside it! |
| `w.reset();` | `0` | **`0`** | Combined heap block is finally freed |

### Breaking Reference Cycles With `std::weak_ptr<T>`

Suppose a `Parent` holds a `shared_ptr<Child>` and `Child` holds a `shared_ptr<Parent>`, and then all external pointers leave scope:

```mermaid
flowchart LR
    P["Parent (strong: 1)"] --> C["Child (strong: 1)"]
    C --> P
```

Both strong counts stay stuck at `1` forever, so neither destructor ever runs—both objects **leak**.

Break the cycle by making the back-edge (`Child → Parent`) a **`std::weak_ptr<Parent>`**. A `weak_ptr` observes the control block without incrementing the strong count. To read the object safely, call **`w.lock()`**, which atomically returns a valid `shared_ptr` if strong count > 0, or an empty `shared_ptr` (`nullptr`) if the object has already expired.

### `unique_ptr` vs. `shared_ptr`

| Axis | `unique_ptr<T>` | `shared_ptr<T>` |
| --- | --- | --- |
| Size | 1 pointer (8 B) | 2 pointers (16 B) + control block |
| Heap allocations | 1 | 1 with `make_shared`; 2 with `new` |
| Copy | Forbidden (move-only) | Atomic refcount increment |
| Cycles | Impossible | Leaks unless broken with `weak_ptr` |

Default to `unique_ptr`. Reaching for `shared_ptr` everywhere pays 2× pointer size, atomic cache-line contention on every copy, risk of cycle leaks, and unpredictable destruction (whichever thread drops the last copy runs the destructor).

---

## 4. Non-Owning Views: `std::string_view` and `std::span`

`std::string_view` (for strings) and `std::span<T>` (for contiguous arrays/vectors) are lightweight non-owning views: literally a **pointer plus a length (16 bytes)** pointing into memory owned by something else. Passing a `std::string_view` by value avoids heap allocations and works identically on `std::string`, string literals, and substrings.

Because a view owns nothing, it never keeps the backing buffer alive and never learns when that buffer moves. Two bugs bite constantly:

### Bug 1: Backing Buffer Reallocation

```cpp
std::string host = "api.internal.example.com";  // buffer at 0x6000
std::string_view v = host;                      // v holds {0x6000, 24}
host.append(64, 'x');                           // grows! allocates 0x7000, frees 0x6000
// Reading v now dereferences freed 0x6000 → USE-AFTER-FREE!
```

```mermaid
flowchart TB
    subgraph before["Before append"]
        direction LR
        h1["host"] --> b1["0x6000: heap buffer"]
        v1["view v"] --> b1
    end
    subgraph after["After host.append(64, 'x')"]
        direction LR
        h2["host"] --> b2["0x7000: new buffer"]
        v2["view v"] -.-> b3["0x6000: FREED"]
    end
```

### Bug 2: Binding a View to a Temporary (and the SSO Illusion)

Suppose `std::string get_host()` returns a fresh temporary `std::string` by value:

```cpp
std::string_view h1 = get_host();    // BUG: temporary dies at the ';'! h1 dangles immediately!
const std::string& h2 = get_host();  // SAFE: const& extends the temporary's lifetime to h2's scope
```

Why does `h1` often pass every unit test with `"localhost"` and crash in production with a 40-character hostname? Because of **Small-String Optimization (SSO)**: short strings (typically ≤ 15–22 bytes) are stored *inline* inside the `std::string` object on the stack with no heap allocation or `delete`, so leftover stack bytes can keep reading `"localhost"` until a longer hostname triggers a real heap allocation and `delete`, turning the bug into an immediate crash or ASan `heap-use-after-free`.

**Rule:** Use `std::string_view` freely for **function parameters** (where the caller's argument lives for the whole call); be very careful storing `std::string_view` in local variables or struct fields.

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 22.1–22.7 (smart pointers, `unique_ptr`, `shared_ptr`, `weak_ptr` and cycles).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §10.3 (`string_view`), §15.2 (`unique_ptr`, `shared_ptr`).
- *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Items 18–21 (smart pointers; skip Item 22 Pimpl).

---

## Q&A

<!-- id: cpp-own-unique-vs-shared -->
<details>
<summary><code>unique_ptr</code> vs. <code>shared_ptr</code>: size and copy cost?</summary>

`unique_ptr`: 1 pointer, move-only. `shared_ptr`: 2 pointers, each copy atomically increments a refcount.
</details>

<!-- id: cpp-own-make-shared-alloc -->
<details>
<summary>Allocation advantage of <code>std::make_shared&lt;T&gt;()</code> over <code>std::shared_ptr&lt;T&gt;(new T)</code>?</summary>

One combined heap allocation for object and control block instead of two separate allocations.
</details>

<!-- id: cpp-own-make-shared-weak p1 -->
<details>
<summary>With <code>make_shared</code>, why isn't memory freed when the last <code>shared_ptr</code> dies if a <code>weak_ptr</code> remains?</summary>

Object and control block share one allocation, freed only after the last `weak_ptr` dies too.
</details>

<!-- id: cpp-own-weak-lock p1 -->
<details>
<summary>What does <code>weak_ptr::lock()</code> return?</summary>

A valid `shared_ptr` if the object is alive, or an empty `shared_ptr` if expired.
</details>

<!-- id: cpp-life-shared-cycle -->
<details>
<summary><code>Parent</code> and <code>Child</code> hold <code>shared_ptr</code>s to each other, and all external pointers die. What runs?</summary>

Nothing—both strong counts stay at `1`, leaking both; break cycles with `weak_ptr`.
</details>

<!-- id: cpp-life-shared-everywhere -->
<details>
<summary>Why avoid defaulting to <code>shared_ptr</code> everywhere?</summary>

Atomic refcount contention, 2× pointer size plus control block, cycle leaks, and unpredictable destruction thread.
</details>

<!-- id: cpp-own-raw-observer -->
<details>
<summary>When is a raw <code>T*</code> or <code>T&amp;</code> appropriate in modern C++?</summary>

Non-owning observation when the owner's lifetime clearly outlives the observer.
</details>

<!-- id: cpp-view-string-view -->
<details>
<summary>What is a <code>std::string_view</code>, and what makes it dangle?</summary>

A non-owning pointer-plus-length view; it dangles if the owning buffer dies or reallocates.
</details>

<!-- id: cpp-view-reallocation p1 -->
<details>
<summary><code>string_view v = host; host.append(64, 'x');</code> — why is reading <code>v</code> UB?</summary>

`append()` reallocates onto a new buffer, leaving `v` pointing into freed memory.
</details>

<!-- id: cpp-life-temporary-view -->
<details>
<summary><code>get_host()</code> returns <code>std::string</code>. Safe: <code>string_view h1 = get_host();</code> or <code>const string&amp; h2 = get_host();</code>?</summary>

`h2` is safe (`const&` extends the temporary's lifetime); `h1` dangles at the semicolon.
</details>

<!-- id: cpp-view-sso-masks p1 -->
<details>
<summary>Why can a dangling <code>string_view</code> bug pass tests with short strings and crash on long ones?</summary>

Small-string optimization stores short strings inline, avoiding heap reallocation/frees until inputs grow long.
</details>

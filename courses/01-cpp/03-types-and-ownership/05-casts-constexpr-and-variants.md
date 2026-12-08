# C++ Casts, Compile-Time Evaluation, and `std::variant`

Three everyday modern C++ tools prevent silent type bugs and eliminate unnecessary runtime overhead: **named casts** that state exact intent, **`constexpr` / `if constexpr`** that shift computation and branching to compile time, and **value-based sum types** (`enum class`, `std::variant`) that model closed sets of states on the stack without heap allocations or vtables.

---

## 1. The Four Named C++ Casts (vs. C-Style Casts)

A C-style cast like `(int*)p` is a blunt hammer: the compiler silently tries `const_cast`, `static_cast`, and `reinterpret_cast` in combination until *something* compiles—so a typo can accidentally strip `const` or reinterpret unrelated pointer types with zero warning.

C++ replaces C-style casts with four narrow, searchable casts that each allow only one specific conversion:

| Cast | What it does | Checked when? | Typical use |
| --- | --- | --- | --- |
| **`static_cast<T>(x)`** | Well-defined conversions: numeric conversions (`int` → `double`), `void*` → `T*`, base/derived pointer conversion when you *know* the real type | Compile time | Almost every intentional conversion |
| **`const_cast<T>(x)`** | Adds or removes `const` / `volatile` only (cannot change the underlying type) | Compile time | Calling legacy C APIs taking `char*` that don't actually write |
| **`reinterpret_cast<T>(x)`** | Reinterprets raw pointer/integer bit patterns (e.g., `T*` → `unsigned char*` or `uintptr_t`) | Compile time (no conversion emitted) | Low-level byte inspection, serialization, hardware addresses |
| **`dynamic_cast<T>(x)`** | Safely downcasts a polymorphic `Base*` or `Base&` to `Derived` using runtime type info (RTTI) | **Run time** (requires at least one `virtual` method) | Checking actual subtype when you aren't sure |

### Two Cast Traps

1. **`const_cast` on a truly `const` object is UB:** Removing `const` from a pointer to an originally non-const variable (`int x = 1; const int* p = &x; *const_cast<int*>(p) = 2;`) is legal, **but** modifying an object originally declared `const` (`const int x = 1;`) through `const_cast` is **undefined behavior** (it may even live in read-only memory or be folded as `1` by the compiler).
2. **How `dynamic_cast` reports a mismatch:**
   - On a **pointer** (`Derived* d = dynamic_cast<Derived*>(base_ptr);`) → returns **`nullptr`** if `base_ptr` does not actually point to a `Derived`.
   - On a **reference** (`Derived& d = dynamic_cast<Derived&>(base_ref);`) → **throws `std::bad_cast`** (because a reference cannot be null).

---

## 2. Compile-Time Evaluation: `constexpr`, `if constexpr`, and `static_assert`

Running math or branching at compile time means **zero runtime instructions** and catching invalid invariants during the build instead of in production.

### `const` vs. `constexpr` vs. `consteval`

```cpp
int runtime_input();

const int a = runtime_input();       // OK: `const` only means "do not mutate after init" (known at runtime)
// constexpr int b = runtime_input(); // COMPILE ERROR: `constexpr` must be computable at compile time!
constexpr int c = 64 * 1024;         // OK: guaranteed compile-time constant (usable in array sizes, templates)

constexpr int square(int n) {        // dual-mode: runs at compile time if given a constant, else at runtime
    return n * n;
}

consteval int exact_pow2(int k) {    // MUST run at compile time (compile error if called with runtime arg)
    return 1 << k;
}
```

### `static_assert` and `<type_traits>`

`static_assert(condition, "message")` evaluates a compile-time boolean expression and aborts compilation immediately if false. Combined with `<type_traits>`, it enforces low-level invariants right next to the code:

```cpp
struct PageHeader {
    uint64_t lsn;
    uint32_t page_id;
    uint32_t checksum;
};

static_assert(sizeof(PageHeader) == 16, "on-disk page header must be exactly 16 bytes");
static_assert(std::is_trivially_copyable_v<PageHeader>, "must be safe to memcpy");
```

### `if constexpr`: Compile-Time Branching in Templates

Suppose a template function needs to copy `V` if `V` is copyable, or take a different path if `V` is move-only (like `std::unique_ptr<int>`). With an ordinary `if`, the compiler still type-checks **both** branches—so the unused copy branch fails to compile for `unique_ptr`!

**`if constexpr`** evaluates the condition at compile time and **discards the untaken branch completely before type-checking it**:

```cpp
template <typename T>
std::string to_debug_string(const T& x) {
    if constexpr (std::is_integral_v<T>) {
        return std::to_string(x);   // compiled ONLY for integers
    } else {
        return x.debug_name();      // compiled ONLY for non-integers (ignored when T = int!)
    }
}
```

---

## 3. `enum class` and `std::variant` (Value-Based Polymorphism)

### Scoped Enums (`enum class`) vs. Unscoped C Enums

A plain C `enum Color { Red, Green };` leaks `Red` and `Green` into the surrounding scope (colliding with any other enum that has `Red`) and silently converts to `int` (`if (Red == 0)` compiles).

Modern C++ uses **`enum class`** (scoped enum):

```cpp
enum class SlotState : uint8_t { Empty, Occupied, Tombstone };

SlotState s = SlotState::Empty;   // scoped name; occupies exactly 1 byte (uint8_t)
// int n = s;                     // COMPILE ERROR: no accidental implicit conversion to int
```

### `std::variant` and `std::visit`: Closed Sets Without Heap or Vtables

When a value can be one of a **fixed, closed set of types**—for example, a Raft RPC message (`AppendEntries`, `RequestVote`, `VoteReply`) or a JSON token—building a `virtual` base class forces heap allocation (`unique_ptr<Message>`), an 8-byte `vptr`, and indirect calls.

`std::variant<A, B, C>` is a **type-safe tagged union stored directly on the stack**:

```cpp
#include <variant>

struct Ping  { uint64_t seq; };
struct Put   { std::string key; std::string val; };
struct Erase { std::string key; };

using Command = std::variant<Ping, Put, Erase>;
```

- **Memory layout:** Stored inline with **zero heap allocation**. Its size is roughly `max(sizeof(Ping), sizeof(Put), sizeof(Erase))` plus a small type tag (index) recording which alternative is currently active.
- **Exhaustive handling with `std::visit`:** Instead of forgetting a `case` in a switch, `std::visit` dispatches to the active alternative and fails to compile if you miss one of the types:

```cpp
void handle(const Command& cmd) {
    std::visit([](const auto& msg) {
        using M = std::decay_t<decltype(msg)>;
        if constexpr (std::is_same_v<M, Ping>)       { /* reply pong */ }
        else if constexpr (std::is_same_v<M, Put>)   { /* insert msg.key, msg.val */ }
        else if constexpr (std::is_same_v<M, Erase>) { /* delete msg.key */ }
    }, cmd);
}
```

| Axis | `virtual` class hierarchy | `std::variant` |
| --- | --- | --- |
| Set of types | **Open** (plugins / new subclasses added later without touching callers) | **Closed** (all alternatives listed in one place) |
| Storage | Typically heap (`unique_ptr<Base>`) + 8-byte `vptr` | Inline on stack; size ≈ `max(sizeof(Ts...))` + tag |
| Adding a new operation | Must edit every subclass | Add one new `std::visit` function |
| Adding a new type | Easy (just inherit from `Base`) | Must update the `variant<...>` list and visitors |

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 5.5–5.6 (`constexpr`, `consteval`), 13.6 (`enum class`), 25.10 (`dynamic_cast`).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §1.6 (`constexpr`), §2.5 (enumerations), §8.3 (`if constexpr`), §15.4.1 (`std::variant`).

---

## Q&A

<!-- id: cpp-cast-c-style-danger p1 -->
<details>
<summary>Why prefer C++ named casts over a C-style cast like <code>(int*)p</code>?</summary>

C-style casts silently combine `const_cast`, `static_cast`, and `reinterpret_cast`, hiding dangerous bugs.
</details>

<!-- id: cpp-cast-four-kinds -->
<details>
<summary>Which C++ cast performs a checked runtime downcast on polymorphic types?</summary>

`dynamic_cast` (requires at least one `virtual` function and uses RTTI).
</details>

<!-- id: cpp-cast-dynamic-failure p1 -->
<details>
<summary>When <code>dynamic_cast</code> fails on a pointer vs. on a reference, what happens?</summary>

Pointer returns `nullptr`; reference throws `std::bad_cast`.
</details>

<!-- id: cpp-cast-const-ub p1 -->
<details>
<summary>Modifying an object originally declared <code>const int x = 1;</code> via <code>const_cast</code> causes what?</summary>

Undefined behavior (the object may sit in read-only memory or be constant-folded).
</details>

<!-- id: cpp-ct-constexpr-vs-const -->
<details>
<summary><code>const</code> vs. <code>constexpr</code> on a variable?</summary>

`const` means read-only (may be computed at runtime); `constexpr` guarantees compile-time evaluation.
</details>

<!-- id: cpp-ct-if-constexpr p1 -->
<details>
<summary>How does <code>if constexpr</code> differ from ordinary <code>if</code> inside a C++ template?</summary>

Evaluates at compile time and discards the untaken branch before type-checking it.
</details>

<!-- id: cpp-ct-static-assert p1 -->
<details>
<summary>When does <code>static_assert(sizeof(Header) == 16)</code> run, and what happens if it fails?</summary>

Runs at compile time and aborts the build with a compile error if false.
</details>

<!-- id: cpp-var-enum-class p1 -->
<details>
<summary>Two bugs that <code>enum class</code> prevents compared to a plain C <code>enum</code>?</summary>

Enumerator names stay scoped (no namespace collisions) and do not implicitly convert to `int`.
</details>

<!-- id: cpp-var-variant-size p1 -->
<details>
<summary>Roughly how large is <code>std::variant&lt;A, B, C&gt;</code>?</summary>

The largest alternative's size plus a small tag, padded to alignment.
</details>

<!-- id: cpp-var-variant-inline p1 -->
<details>
<summary>Where does <code>std::variant</code> store its active value?</summary>

Inline inside the variant object itself; it never heap-allocates.
</details>

<!-- id: cpp-var-variant-vs-virtual -->
<details>
<summary><code>std::variant</code> vs. <code>virtual</code> inheritance: when choose each?</summary>

`variant` for a closed, known set of value types; `virtual` for an open, extensible hierarchy.
</details>

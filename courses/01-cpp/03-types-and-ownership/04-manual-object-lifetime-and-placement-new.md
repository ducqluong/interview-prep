# Manual Object Lifetime and Placement `new`

Ordinary `new T` bundles two completely separate steps together: acquiring raw bytes from the heap, and running `T`'s constructor inside those bytes. High-performance containers—`std::vector`, open-addressing hash maps, and arena allocators—must separate those two steps so unused capacity holds raw bytes rather than live objects.

---

## 1. The Problem: Capacity Without Constructed Objects

Suppose you are building a `std::vector<T>` or an open-addressing hash table with 16 slots, and the table currently holds only 3 entries. What if `T` has **no default constructor** (for example, `struct Connection { explicit Connection(int fd); };`)?

```cpp
Connection* slots = new Connection[16];   // COMPILE ERROR: Connection has no default constructor!
```

Even if `T` *did* have a default constructor, calling `new T[16]` would waste time constructing 13 dummy objects in empty slots—and calling `erase()` on a slot wouldn't run `~T()` immediately unless you destroyed that slot in place.

What a container actually needs is **two separate primitives**:

1. Reserve **raw, properly aligned uninitialized memory** for 16 `T` slots (0 live `T` objects).
2. **Construct** a `T` into one specific slot when inserting, and **destroy** that `T` in place when erasing—without freeing the underlying slot array.

```mermaid
flowchart LR
    subgraph array["16-slot raw buffer (size = 2, capacity = 16)"]
        direction LR
        S0["slot 0: live T (constructed)"] --- S1["slot 1: raw bytes (empty)"] --- S2["slot 2: live T (constructed)"] --- S3["slots 3..15: raw bytes"]
    end
```

---

## 2. Raw Aligned Storage (`alignas` + `std::byte`)

Before you can construct a `T` inside raw bytes, those bytes must satisfy two hardware requirements:

1. **Size:** At least `sizeof(T)` bytes.
2. **Alignment:** Starting at an address divisible by `alignof(T)`. Constructing an 8-byte aligned `T` at an unaligned address like `0x1001` is undefined behavior.

For a single inline slot inside a `struct` (such as a hash-table bucket or `std::optional<T>`):

```cpp
template <typename T>
struct Slot {
    bool occupied = false;
    alignas(T) std::byte storage[sizeof(T)];   // raw bytes: NO T constructor runs here!
};
```

For a heap array of `cap` uninitialized slots (like `std::vector` or an arena):

```cpp
// Allocates raw heap bytes aligned for T without constructing any T objects:
T* buf = static_cast<T*>(::operator new(cap * sizeof(T), std::align_val_t{alignof(T)}));
// Later, after every live T has been destroyed, free the raw memory:
::operator delete(buf, std::align_val_t{alignof(T)});
```

---

## 3. Placement `new`, Explicit `~T()`, and `std::construct_at`

Once you have a raw, properly aligned address `void* addr`, **placement `new`** runs `T`'s constructor right at `addr` without allocating a single byte from the heap:

```cpp
#include <new>

// Placement new: constructs T in-place inside slot.storage
T* obj = new (slot.storage) T(args...);
slot.occupied = true;
```

When it is time to erase that slot, you must **never** call `delete obj;`! `delete` would try to hand `slot.storage` back to the heap allocator as if it were an independent `new` chunk—corrupting the heap or crashing immediately. Instead, call the **destructor explicitly**:

```cpp
obj->~T();            // runs T's destructor ONLY; leaves slot.storage memory intact
slot.occupied = false;
```

### Standard Helpers (`std::construct_at` and `std::destroy_at`)

Modern C++ wraps placement `new` and explicit destructor calls in cleaner, `constexpr`-friendly standard functions in `<memory>`:

```cpp
#include <memory>

T* ptr = std::construct_at(reinterpret_cast<T*>(slot.storage), args...); // placement new
std::destroy_at(ptr);                                                    // calls ptr->~T()
```

### Tracing One Slot Across Its Full Lifecycle

| Step | Code executed | `occupied` | Live `T` objects | Underlying `storage` bytes |
| --- | --- | --- | --- | --- |
| 1. Create empty `Slot<std::string>` | `Slot<std::string> s;` | `false` | `0` | Uninitialized bytes |
| 2. Insert `"ada"` | `std::construct_at(ptr, "ada");` | `true` | `1` | Live `std::string` (`"ada"`) |
| 3. Read value | `*std::launder(ptr)` | `true` | `1` | Reads `"ada"` |
| 4. Erase entry | `std::destroy_at(ptr);` | `false` | `0` | `~string()` freed `"ada"`; `storage` ready for reuse |
| 5. `~Slot()` runs | `if (occupied) std::destroy_at(ptr);` | `false` | `0` | Destroys `T` **only** if `occupied` is true |

*(Step 3 uses `std::launder(reinterpret_cast<T*>(slot.storage))` when accessing an object through a pointer derived from the raw byte array rather than the pointer returned directly by placement `new` / `std::construct_at`, telling the optimizer a new `T` object now lives at that address.)*

---

## 4. How `std::vector` Uses This (Size vs. Capacity)

A `std::vector<T>` with `size() == 3` and `capacity() == 8` is literally this exact mechanism:

- Its heap allocation holds raw aligned bytes for `8` elements (allocated via `std::allocator<T>::allocate(8)`).
- Slots `0..2` contain 3 live `T` objects constructed with `std::construct_at` (placement `new`).
- Slots `3..7` are raw uninitialized bytes—**zero** `T` constructors ran for them.
- `push_back(x)` constructs into slot `3` and increments `size` to `4`.
- `pop_back()` calls `std::destroy_at(&data[3])` and decrements `size` to `3`, keeping capacity at `8`.
- `~vector()` destroys only slots `0..size-1`, then frees the entire 8-slot raw buffer once.

---

## Further Reading

- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §15.2 (resource management and memory helpers).
- [cppreference: `std::construct_at` and `std::destroy_at`](https://en.cppreference.com/w/cpp/memory/construct_at).

---

## Q&A

<!-- id: cpp-life-placement-new p1 -->
<details>
<summary>What does placement <code>new (addr) T(args...)</code> do compared to ordinary <code>new T(args...)</code>?</summary>

Constructs `T` directly at existing address `addr` without allocating heap memory.
</details>

<!-- id: cpp-life-delete-placement-ub p1 -->
<details>
<summary>Why is calling <code>delete p;</code> on a placement-<code>new</code> object undefined behavior?</summary>

`delete` tries to free `addr` to the heap allocator, which did not independently allocate it.
</details>

<!-- id: cpp-life-placement-destroy p1 -->
<details>
<summary>How do you destroy an object constructed with placement <code>new</code> without freeing its buffer?</summary>

Call its destructor explicitly (`p->~T()`) or use `std::destroy_at(p)`.
</details>

<!-- id: cpp-life-raw-slot-align p2 -->
<details>
<summary>How do you declare an uninitialized inline byte buffer inside a struct that safely holds a <code>T</code>?</summary>

`alignas(T) std::byte storage[sizeof(T)];` (meets both size and alignment without constructing `T`).
</details>

<!-- id: cpp-life-construct-destroy-at p2 -->
<details>
<summary>What <code>&lt;memory&gt;</code> functions wrap placement <code>new</code> and explicit destructor calls?</summary>

`std::construct_at(ptr, args...)` and `std::destroy_at(ptr)`.
</details>

<!-- id: cpp-life-vector-uninit-cap -->
<details>
<summary>In a <code>std::vector&lt;T&gt;</code> with size 3 and capacity 8, how many <code>T</code> objects are constructed?</summary>

Only `3`; slots `3..7` remain raw uninitialized bytes until elements are emplaced into them.
</details>

<!-- id: cpp-life-new-array-default p1 -->
<details>
<summary><code>new Connection[16]</code> fails to compile when <code>Connection</code> has only <code>Connection(int fd)</code>. Why?</summary>

Array `new` default-constructs every element, and `Connection` has no default constructor.
</details>

<!-- id: cpp-life-operator-new-raw p2 -->
<details>
<summary>How do you allocate raw heap memory for <code>cap</code> aligned <code>T</code> slots without constructing any <code>T</code>?</summary>

`::operator new(cap * sizeof(T), std::align_val_t{alignof(T)})`, freed later with matching `::operator delete`.
</details>

<!-- id: cpp-life-launder p2 -->
<details>
<summary>Why wrap <code>reinterpret_cast&lt;T*&gt;(slot.storage)</code> in <code>std::launder</code> before reading?</summary>

It tells the optimizer a new `T` object now lives at that address.
</details>

<!-- id: cpp-life-slot-occupied p2 -->
<details>
<summary>Why must <code>~Slot()</code> check <code>occupied</code> before calling <code>std::destroy_at</code>?</summary>

Destroying bytes that hold no live `T` is undefined behavior.
</details>

<!-- id: cpp-life-misaligned-construct p2 -->
<details>
<summary>Placement-<code>new</code> an 8-byte-aligned <code>T</code> at address <code>0x1001</code>. What happens?</summary>

Undefined behavior: the address violates `alignof(T)`.
</details>

<!-- id: cpp-life-pop-back p1 -->
<details>
<summary>What does <code>vector::pop_back()</code> do to the last slot's memory?</summary>

Destroys the element in place and keeps the slot as raw capacity.
</details>

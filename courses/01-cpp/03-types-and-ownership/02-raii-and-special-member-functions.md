# RAII and the Special Member Functions

Manual resource management—calling `delete`, `close()`, or `unlock()` by hand—breaks the instant a function returns early or throws an exception. C++ solves this with one core pattern, **RAII**, built directly on stack-object destructors and the six special member functions every class can have.

---

## 1. The Problem: Manual Cleanup Breaks on Early Exits

Look at this seemingly careful function:

```cpp
void save_record(std::mutex& mu) {
    mu.lock();
    update_database();   // what if this throws an exception, or we add an early `return`?
    mu.unlock();         // SKIPPED! Every other thread waiting on `mu` deadlocks forever!
}
```

The same bug happens with `new`/`delete`, open file descriptors, and network sockets: any early `return` or thrown exception jumps past the cleanup line at the bottom of the function.

---

## 2. RAII: Tying Cleanup to Stack Scope

In C++, **every local variable on the stack is guaranteed to run its destructor in exact reverse order of construction when execution leaves its scope**—whether via normal completion, an early `return`, `break`, or a thrown exception unwinding the stack.

**RAII (Resource Acquisition Is Initialization)** exploits that guarantee:

1. **Acquire** the resource inside a small stack object's **constructor**.
2. **Release** the resource inside its **destructor**.

```cpp
void save_record(std::mutex& mu) {
    Connection conn("db:5432");         // constructor opens connection
    std::lock_guard<std::mutex> lk(mu); // constructor calls mu.lock()
    update_database();                  // even if this throws...
}                                       // ~lk() unlocks mu, then ~conn() closes socket
```

```mermaid
flowchart LR
    A["(1) construct conn"] --> B["(2) construct lk (locks mu)"]
    B -. "update_database() throws" .-> C["(3) ~lk() unlocks mu"]
    C --> D["(4) ~conn() closes socket"]
    D --> E["(5) catch block runs"]
```

Cleanup is now impossible to forget on any path. The same mechanism manages heap memory (`std::vector`, `std::string`, `std::unique_ptr`), mutexes (`std::lock_guard`, `std::unique_lock`), files (`std::ifstream`), and sockets.

### Why Destructors Must Never Throw

Suppose `update_database()` throws an exception, and while C++ is unwinding the stack to run `~conn()`, `~conn()` *also* throws a second uncaught exception. C++ cannot handle two active exceptions simultaneously, so it immediately aborts the entire process via **`std::terminate`**. Report cleanup errors through an explicit `close()` method before destruction, and keep destructors non-throwing.

---

## 3. Tracing the Shallow-Copy Double-Free Bug

Suppose you write your own RAII class owning a raw heap buffer, and you only remember to write the constructor and destructor:

```cpp
class RawBuffer {
public:
    RawBuffer(size_t n) : data_(new char[n]) {}
    ~RawBuffer() { delete[] data_; }
    // No copy constructor written — compiler generates one!
private:
    char* data_;
};

void boom() {
    RawBuffer a(16);    // 1. allocates 0x5000 on heap
    RawBuffer b = a;    // 2. compiler-generated copy copies ONLY the pointer value 0x5000!
}                       // 3. ~b() frees 0x5000, then ~a() frees 0x5000 AGAIN!
```

Trace stack and heap memory step by step:

| Step | Stack `a.data_` | Stack `b.data_` | Heap block `0x5000` |
| --- | --- | --- | --- |
| 1. `RawBuffer a(16);` | `0x5000` | — | Allocated (16 bytes) |
| 2. `RawBuffer b = a;` | `0x5000` | **`0x5000`** | Shared by two owners! |
| 3. Scope exits → `~b()` runs | `0x5000` | `0x5000` | Freed (returned to allocator) |
| 4. Scope exits → `~a()` runs | `0x5000` | — | **DOUBLE FREE** (corrupts heap!) |

Because the compiler's auto-generated copy constructor simply copies each member bit-for-bit (a **shallow copy**), copying a class that directly owns a raw pointer creates two owners pointing to the same heap block.

---

## 4. The Six Special Member Functions

Every C++ class has up to six compiler-synthesizable operations. Knowing exactly when the compiler generates—or silently *suppresses*—each one prevents subtle performance regressions and bugs:

| Function | Signature | Auto-generated when |
| --- | --- | --- |
| Default constructor | `T()` | You declare **no constructor at all** |
| Destructor | `~T()` | You don't declare one |
| Copy constructor | `T(const T&)` | You declare no move operation |
| Copy assignment | `T& operator=(const T&)` | You declare no move operation |
| Move constructor | `T(T&&)` | You declare **no copy operation, move operation, or destructor** |
| Move assignment | `T& operator=(T&&)` | Same as the move constructor |

Two critical traps in that table:

1. **Declaring any constructor suppresses `T()`:** The moment you add `Table(size_t cap)`, `Table t;` stops compiling unless you explicitly add `Table() = default;`.
2. **Declaring a custom destructor silently kills moves:** If a class declares even an empty `~Widget() {}`, the compiler stops auto-generating the move constructor and move assignment—while *still* generating the copy operations! Anywhere `std::vector<Widget>` used to move `Widget`s in $O(1)$ during reallocation, it now silently falls back to deep-copying every element.

---

## 5. Rule of Zero vs. Rule of Five

The `RawBuffer` double-free bug and the suppression table lead directly to two clear design rules:

| Rule | When it applies | What you write |
| --- | --- | --- |
| **Rule of Zero** *(default)* | Every resource sits inside a self-managing standard member (`std::vector`, `std::string`, `std::unique_ptr`) | **Write none of the five** (no custom destructor, copy, or move) — compiler-generated memberwise copy, move, and destruction all work automatically |
| **Rule of Five** | The class directly owns a raw handle (`new`/`delete`, file descriptor, C library pointer) | Explicitly define or `= delete` **all five**: destructor, copy constructor, copy assignment, move constructor, and move assignment |

Rewriting `RawBuffer` under the **Rule of Zero** takes one line and eliminates the double free completely:

```cpp
class SafeBuffer {
public:
    explicit SafeBuffer(size_t n) : data_(n) {}
private:
    std::vector<char> data_;   // handles deep copy, fast move, and automatic free
};
```

---

## 6. Implementing the Rule of Five Safely (Self-Assignment and Copy-and-Swap)

Sometimes you really *are* writing a low-level container or owning handle (such as an open-addressing hash map or custom buffer) where the Rule of Five applies. The hardest function to get right is **copy assignment** (`a = b;`).

### Why Naive Copy Assignment Breaks

Look at the first version most people write:

```cpp
RawBuffer& operator=(const RawBuffer& other) {
    delete[] data_;                          // 1. free our old buffer
    data_ = new char[other.size_];           // 2. allocate new buffer
    std::copy_n(other.data_, other.size_, data_);
    size_ = other.size_;
    return *this;
}
```

This fails in **two** fatal ways:

1. **Self-assignment (`a = a;`):** Step 1 frees `data_`, which *is* `other.data_`! Step 3 then reads from the freed heap block (use-after-free).
2. **Exception safety:** If step 2 (`new char[...]`) throws `std::bad_alloc`, step 1 already deleted `data_`—leaving `this` holding a dangling pointer whose destructor will double-free it!

### The Copy-and-Swap Idiom

Write a proper copy constructor, move constructor, destructor, and `noexcept` `swap`, then take the assignment parameter **by value**:

```cpp
class RawBuffer {
public:
    explicit RawBuffer(size_t n) : size_(n), data_(n ? new char[n] : nullptr) {}
    ~RawBuffer() { delete[] data_; }

    // 1. Copy constructor: deep copy into fresh memory
    RawBuffer(const RawBuffer& other)
        : size_(other.size_), data_(other.size_ ? new char[other.size_] : nullptr) {
        std::copy_n(other.data_, size_, data_);
    }

    // 2. Move constructor: steal pointer and null out source (noexcept!)
    RawBuffer(RawBuffer&& other) noexcept
        : size_(other.size_), data_(other.data_) {
        other.size_ = 0;
        other.data_ = nullptr;
    }

    friend void swap(RawBuffer& a, RawBuffer& b) noexcept {
        std::swap(a.size_, b.size_);
        std::swap(a.data_, b.data_);
    }

    // 3. Unified assignment (handles BOTH copy assignment and move assignment!)
    RawBuffer& operator=(RawBuffer rhs) noexcept {
        swap(*this, rhs);
        return *this;
    }

private:
    size_t size_;
    char* data_;
};
```

Trace `a = b;` and `a = std::move(b);` step by step:

| Call | How parameter `rhs` is constructed | Inside `operator=` | When `operator=` returns |
| --- | --- | --- | --- |
| `a = b;` (lvalue) | Copy constructor allocates fresh buffer for `rhs` **before** `operator=` starts | `swap(*this, rhs)` swaps pointers in $O(1)$, `noexcept` | `~rhs()` frees `a`'s **old** buffer |
| `a = std::move(b);` (rvalue) | Move constructor steals `b`'s pointer into `rhs` in $O(1)$ | `swap(*this, rhs)` puts `b`'s buffer into `a` | `~rhs()` frees `a`'s **old** buffer |
| `a = a;` (self-assign) | Copy constructor copies `a` into `rhs` safely | `swap(*this, rhs)` swaps with the copy | `~rhs()` frees the old copy |

If `new` throws while building `rhs`, `operator=` never even starts and `a` remains completely untouched (**strong exception guarantee**). *(In performance-sensitive code where self-copy `a = a` should avoid allocating, or where reusing existing capacity matters, write separate `operator=(const T&)` and `operator=(T&&) noexcept` with `if (this == &other) return *this;` and allocate-before-delete.)*

---

## Further Reading

- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §5.2.2 (a container), §6.1–6.3 (essential operations, copy and move, resource management).
- *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Item 17 (understand special member function generation).

---

## Q&A

<!-- id: cpp-types-default-ctor-suppressed p1 -->
<details>
<summary>When does the compiler stop auto-generating a class's default constructor <code>T()</code>?</summary>

Whenever you declare any constructor at all.
</details>

<!-- id: cpp-types-dtor-kills-moves p1 -->
<details>
<summary>A class declares only a custom destructor. What happens to its move operations?</summary>

The compiler suppresses generated moves, silently falling back to copying.
</details>

<!-- id: cpp-life-raii -->
<details>
<summary>Why is RAII cleanup guaranteed even when an exception is thrown?</summary>

Stack locals run destructors automatically in reverse order on every scope exit, including unwinding.
</details>

<!-- id: cpp-life-mutex-exception -->
<details>
<summary><code>mu.lock(); update(); mu.unlock();</code> and <code>update()</code> throws. What happens to the mutex?</summary>

`unlock()` is skipped, so it stays locked; `std::lock_guard` would unlock during unwinding.
</details>

<!-- id: cpp-life-double-free-trace -->
<details>
<summary>A class owning a raw <code>char*</code> writes only a destructor. What breaks on <code>Buffer b = a;</code>?</summary>

Generated shallow copy duplicates the pointer, so both destructors double-free the same heap block.
</details>

<!-- id: cpp-life-rule-zero-five -->
<details>
<summary>Rule of Zero vs. Rule of Five: when does each apply?</summary>

Zero when members self-manage resources; Five when a class directly owns a raw handle.
</details>

<!-- id: cpp-life-dtor-throw -->
<details>
<summary>What happens if a destructor throws while another exception is unwinding?</summary>

C++ immediately calls `std::terminate`.
</details>

<!-- id: cpp-life-self-assignment p1 -->
<details>
<summary>Naive <code>operator=</code> runs <code>delete[] data_; data_ = new char[other.size_];</code>. What two cases break it?</summary>

Self-assignment (`a = a`) reads freed memory, and a throwing `new` leaves `data_` dangling.
</details>

<!-- id: cpp-life-copy-and-swap p1 -->
<details>
<summary>Why does copy-and-swap (<code>operator=(T rhs) noexcept</code>) guarantee strong exception safety?</summary>

Allocation happens while constructing `rhs` before `swap` runs; if `new` throws, `*this` stays untouched.
</details>

<!-- id: cpp-life-move-deletes-copy p1 -->
<details>
<summary>A class declares only a move constructor. What happens to its implicit copy constructor?</summary>

It is defined as deleted: declaring any move operation suppresses implicit copies.
</details>

<!-- id: cpp-life-local-dtor-order -->
<details>
<summary>Locals <code>conn</code> then <code>lk</code> are constructed in one scope. Which destructor runs first on exit?</summary>

`~lk()`: stack locals are destroyed in reverse order of construction.
</details>

<!-- id: cpp-life-rule-zero-fix p1 -->
<details>
<summary>What one member change fixes <code>RawBuffer</code>'s shallow-copy double free under the Rule of Zero?</summary>

Replace the raw `char*` with `std::vector<char>`, which deep-copies and frees itself.
</details>

<!-- id: cpp-life-swap-move-arg p2 -->
<details>
<summary>With copy-and-swap <code>operator=(T rhs)</code>, what builds <code>rhs</code> for <code>a = std::move(b)</code>?</summary>

The move constructor, stealing `b`'s buffer in O(1) before the swap.
</details>

<!-- id: cpp-life-close-method p1 -->
<details>
<summary>Destructors mustn't throw. How should an RAII class report a failed cleanup?</summary>

Through an explicit `close()` method that callers check before destruction.
</details>

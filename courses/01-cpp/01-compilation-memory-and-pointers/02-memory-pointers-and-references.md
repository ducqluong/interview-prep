# Memory, Pointers, and References

To a running C++ program, memory is a flat row of numbered bytes, and every variable lives at a concrete address inside that row. Understanding how values occupy bytes, how pointers store and dereference addresses across function calls, and how references differ from pointers is the foundation for every data structure and ownership rule in C++.

---

## 1. Memory as Numbered Bytes

Start with three variables in a C++ program:

```cpp
char tag = 'A';
int32_t count = 42;
uint64_t total = 500;
```

Where do `'A'`, `42`, and `500` physically sit while the program runs? Picture RAM as one long row of numbered 1-byte lockers indexed `0`, `1`, `2`, `3`, ... up into the trillions.

- Each locker holds **1 byte (8 bits)**—enough for a whole number from `0` to `255` or one ASCII character like `'A'`.
- Values larger than 1 byte simply occupy **consecutive lockers**. A 4-byte `int32_t` starting at locker `4096` uses lockers `4096`, `4097`, `4098`, and `4099`. Its **address** is always the number of its first (lowest) locker: `4096`.
- Because real memory addresses are huge 64-bit numbers, programmers write them in **hexadecimal** (base 16, digits `0–9` and `a–f`, prefixed `0x`). One hex digit maps cleanly to 4 bits, so 2 hex digits equal 1 byte and `4096` becomes `0x1000`.

Placing those three variables starting at `0x1000`:

| Variable | Type | Bytes occupied | Size (`sizeof`) | Address |
| --- | --- | --- | --- | --- |
| `tag` | `char` | `0x1000` | 1 byte | `0x1000` |
| `count` | `int32_t` | `0x1004`–`0x1007` | 4 bytes | `0x1004` |
| `total` | `uint64_t` | `0x1008`–`0x100f` | 8 bytes | `0x1008` |

*(CPUs load 4-byte integers fastest at addresses divisible by 4, so the compiler leaves `0x1001`–`0x1003` unused and starts `count` at `0x1004`.)*

### Type Sizes, Portability, and Initialization

`sizeof(T)` evaluates at compile time to the number of bytes type `T` occupies:

| Type | Typical size on 64-bit Linux/macOS | Standard guarantee |
| --- | --- | --- |
| `char` | 1 byte | Exactly 1 byte by definition |
| `int` | 4 bytes | At least 16 bits |
| `long` | 8 bytes (4 on 64-bit Windows) | At least 32 bits |
| `T*`, `size_t` | 8 bytes | Wide enough for any address (`T*`) or object size (`size_t`) |
| `int32_t`, `uint64_t` | 4, 8 bytes | Exactly that many bits on every platform |

- **LP64 vs. LLP64:** 64-bit Linux and macOS use LP64 (`long` and pointers are 64 bits); 64-bit Windows uses LLP64 (`long` stays 32 bits). Storing a pointer or large file offset in `long` works on Linux/macOS and truncates on Windows. Use `int32_t`/`uint64_t` when exact bit width matters (file formats, network headers, hashes), `size_t` for sizes and indexes, and `std::byte` or `unsigned char` for raw untyped bytes.
- **Every pointer is 8 bytes on 64-bit:** `sizeof(char*)`, `sizeof(int32_t*)`, and `sizeof(uint64_t*)` are all `8`, because a pointer stores only the 64-bit locker number—never the contents inside the locker.
- **Local primitives are not zeroed:** Writing `int x;` inside a function leaves `x` holding whatever leftover bits were in those 4 bytes (**indeterminate garbage**); reading it is **undefined behavior (UB)**. Write `int x{};` or `int x = 0;` to guarantee zero.

---

## 2. Pointers From First Principles

A **pointer** is an ordinary 8-byte variable whose stored value is the **memory address** of another object. Because a pointer is a variable itself, it also lives at its own address in memory.

Two unary operators convert between an object and its address:

- **`&x` (address-of):** Evaluates to the address of `x`'s first byte (type `T*`).
- **`*p` (dereference):** Reads the address stored inside `p`, jumps to that address in memory, and accesses the `T` stored there.

Trace three lines step by step in memory:

```cpp
int x = 42;
int* p = &x;
*p = 7;
```

| Step | Address `0x1000` (`x`, 4 bytes) | Address `0x2000` (`p`, 8 bytes) | What the CPU did |
| --- | --- | --- | --- |
| 1. `int x = 42;` | `42` | — | Stored `42` into `x`'s 4 bytes at `0x1000` |
| 2. `int* p = &x;` | `42` | `0x1000` | Stored the number `0x1000` into `p`'s 8 bytes at `0x2000` |
| 3. `*p = 7;` | **`7`** | `0x1000` | Read `0x1000` from `p`, then wrote `7` to `0x1000` |

```mermaid
flowchart LR
    subgraph p_box["p at 0x2000 (8 bytes)"]
        pv["0x1000"]
    end
    subgraph x_box["x at 0x1000 (4 bytes)"]
        xv["7"]
    end
    pv --> x_box
```

- **`p->field`** is pure shorthand for `(*p).field`: dereference `p` to reach a struct, then access its member `field`.
- **`nullptr`** is the typed null pointer (address `0`), representing "points to no object." Dereferencing `nullptr` is **undefined behavior (UB)**—the C++ standard gives zero guarantees. On Linux and macOS, the OS intentionally leaves virtual memory page `0` unmapped, so dereferencing `nullptr` triggers an immediate **segmentation fault (`SIGSEGV`)**.

---

## 3. Pass-by-Value vs. Pass-by-Pointer Traced in Memory

By default, passing a variable to a function copies its bytes into a brand-new parameter inside the callee. Tracing both versions in memory shows exactly why pointers exist:

```cpp
void bump_copy(int n)  { n = n + 1; }
void bump_ptr(int* p)  { *p = *p + 1; }

int main() {
    int count = 10;      // lives at 0x7ff0
    bump_copy(count);    // count is still 10
    bump_ptr(&count);    // count becomes 11
}
```

| Call | `main`'s `count` at `0x7ff0` | Callee parameter at `0x7fc0` | What happens inside the callee |
| --- | --- | --- | --- |
| `bump_copy(count)` | `10` | `n = 10` (a separate copy) | `n = n + 1` changes `0x7fc0` to `11`; `0x7ff0` is untouched and `n` disappears on return |
| `bump_ptr(&count)` | `10` → **`11`** | `p = 0x7ff0` (copy of the address) | `*p = *p + 1` reads `0x7ff0` (`10`), adds `1`, and writes `11` directly back into `0x7ff0` |

Notice something subtle in row 2: **`p` itself is still passed by value**—the address `0x7ff0` was copied into `bump_ptr`'s local parameter at `0x7fc0`. Because that copied address still names `0x7ff0`, writing through `*p` mutates `main`'s `count`.

---

## 4. Arrays, Pointer Arithmetic, and Array Decay

A C-style array `int32_t a[4] = {10, 20, 30, 40};` stores four 4-byte integers back-to-back in consecutive memory with zero gaps between elements:

| Element | `a[0]` | `a[1]` | `a[2]` | `a[3]` | *(one-past-the-end)* |
| --- | --- | --- | --- | --- | --- |
| Address | `0x1000` | `0x1004` | `0x1008` | `0x100c` | `0x1010` |
| Value | `10` | `20` | `30` | `40` | *(not part of `a`)* |

### Pointer Arithmetic Scales by `sizeof(T)`

Adding an integer `k` to a pointer `p` of type `T*` moves by **`k` elements**, never `k` raw bytes:

$$\text{address}(p + k) = \text{address}(p) + k \times \text{sizeof}(T)$$

- For `int32_t* p` (`sizeof == 4`): `p + 1` advances 4 bytes (`0x1000 → 0x1004`); `p + 3` advances 12 bytes (`0x1000 → 0x100c`).
- For `char* c` (`sizeof == 1`): `c + 1` advances 1 byte (`0x1000 → 0x1001`).

### Walking an Array With a Pointer (and One-Past-the-End)

```cpp
int32_t a[4] = {10, 20, 30, 40};
int32_t* end = a + 4; // 0x1010: one past the last element
int32_t sum = 0;
for (int32_t* p = a; p != end; ++p) {
    sum += *p;
}
```

| Iteration | `p` (address) | `p != end` (`0x1010`) | `*p` | `sum` |
| --- | --- | --- | --- | --- |
| 1 | `0x1000` | true | `10` | `10` |
| 2 | `0x1004` | true | `20` | `30` |
| 3 | `0x1008` | true | `30` | `60` |
| 4 | `0x100c` | true | `40` | `100` |
| exit | `0x1010` | false | *(never dereferenced)* | `100` |

Forming and comparing the **one-past-the-end pointer (`a + 4`)** is explicitly legal in C++—this half-open `[begin, end)` range is how all C++ iterators work. Dereferencing `*(a + 4)` or forming `a + 5` is undefined behavior.

### Array Decay and `a[i]`

In almost every expression, an array name `a` silently converts (**decays**) into a pointer to its first element, `&a[0]`. Array indexing is defined directly in terms of that decayed pointer:

```cpp
a[i]   // identical to   *(a + i)
```

When you pass `a` to a function, decay discards its length. Even if you write `void inspect(int32_t a[])`, the compiler rewrites the parameter to `void inspect(int32_t* a)`:

```cpp
void inspect(int32_t a[]) {
    // a is actually int32_t*, so sizeof(a) == 8
}

int main() {
    int32_t nums[4] = {10, 20, 30, 40};
    // sizeof does NOT decay its operand, so sizeof(nums) == 16 (4 × 4 bytes)
    inspect(nums);
}
```

### Worked Example — Element Stride vs. Byte Stride

Given `int32_t a[4]` at `0x1000`:

| Expression | Calculation | Result |
| --- | --- | --- |
| `a`, `&a[0]` | base address | `0x1000` |
| `a + 2`, `&a[2]` | `0x1000 + 2 × 4` | `0x1008` |
| `&a[3]` | `0x1000 + 3 × 4` | `0x100c` (`12` decimal = `0xc` hex) |
| `*(a + 3)` | 4-byte `int32_t` at `0x100c` | `a[3]` (`40`) |
| `reinterpret_cast<char*>(a) + 1` | `0x1000 + 1 × 1` (cast shrinks stride to 1 byte) | `0x1001` (2nd raw byte of `a[0]`) |

---

## 5. `void*`, `const` Pointers, and `T**`

### `void*` (Untyped Address)

A `void*` holds a raw memory address with no element type attached. Because `void` has no size (`sizeof(void)` does not exist), the compiler cannot know how many bytes `*p` should read or how far `p + 1` should step—both are compile errors until you cast `p` back to a typed pointer (`static_cast<int*>(p)`).

### `const` With Pointers

Read pointer declarations from **right to left** starting at the variable name to see whether the target or the pointer itself is constant:

| Declaration | Read right-to-left | Modify `*p`? | Re-point `p`? |
| --- | --- | --- | --- |
| `int* p` | pointer to `int` | Yes | Yes |
| `const int* p` | pointer to `const int` | **No** | Yes |
| `int* const p` | `const` pointer to `int` | Yes | **No** |
| `const int* const p` | `const` pointer to `const int` | **No** | **No** |

### `T**` (Re-Pointing a Caller's Pointer)

Earlier, `bump_ptr(int* p)` mutated `count` by dereferencing `p`. Now ask a different question: what if a function needs to **change which address the caller's pointer variable holds** (for example, setting the caller's `ptr` to `nullptr`)?

Trace both attempts in memory, with `x` at `0x1000` and `main`'s `ptr` at `0x2000`:

```cpp
void bad_clear(int* p)   { p = nullptr; }
void good_clear(int** p) { *p = nullptr; }

int main() {
    int x = 5;         // 0x1000 holds 5
    int* ptr = &x;     // 0x2000 holds 0x1000
    bad_clear(ptr);    // 0x2000 STILL holds 0x1000
    good_clear(&ptr);  // 0x2000 now holds 0x0 (nullptr)
}
```

| Call | `x` (`0x1000`) | `main`'s `ptr` (`0x2000`) | Callee's `p` (`0x1fc0`) | What changed |
| --- | --- | --- | --- | --- |
| Before calls | `5` | `0x1000` | — | Initial state |
| `bad_clear(ptr)` | `5` | `0x1000` | `0x1000` → `0x0` | Only `0x1fc0` (local copy of `ptr`) became `nullptr`; `0x2000` never changed |
| `good_clear(&ptr)` | `5` | `0x1000` → **`0x0`** | `0x2000` | `*p = nullptr` followed `0x2000` and wrote `0x0` directly into `main`'s `ptr` |

### Function Pointers

Compiled functions also sit at fixed memory addresses in the program's code section, so a pointer can store a function's entry address and invoke it indirectly (used in C callbacks and inside virtual dispatch tables):

```cpp
int add(int a, int b) { return a + b; }
int (*op)(int, int) = &add;   // pointer to a function taking (int, int) and returning int
int result = op(2, 3);        // calls add(2, 3) → 5
```

---

## 6. Pointers vs. References (`T&` and `const T&`)

A **reference (`T&`)** is a permanent alias bound to an existing object. Unlike a pointer, a reference must be bound when created, can never be null, and can never be rebound to another object.

| Capability | Pointer `T*` | Reference `T&` |
| --- | --- | --- |
| Can be `nullptr` | Yes | No |
| Can be re-pointed | Yes (`p = &b`) | No (`r = b` copies `b` into the aliased object) |
| Access syntax | `*p`, `p->x` | `r`, `r.x` |
| Must be initialized | No (uninitialized is a bug) | Yes (compile error otherwise) |

### Worked Example — `r = b` Does Not Re-Bind `r`

Starting from `int a = 10; int b = 20;`:

| Line executed | `a` | `b` | Target of `r` / `p` |
| --- | --- | --- | --- |
| `int& r = a;` | `10` | `20` | `r` aliases `a` |
| `r = b;` | **`20`** | `20` | `r` **still** aliases `a`; `b`'s value (`20`) was written into `a` |
| `int* p = &a;` | `20` | `20` | `p` holds `&a` |
| `p = &b;` | `20` | `20` | `p` now holds `&b`; `a` is untouched |
| `*p = 99;` | `20` | **`99`** | Writes `99` into `b` |

### `const T&` and Binding to Temporaries

A non-const reference `std::string&` can only bind to an existing named variable—calling `print("hello")` fails to compile because `"hello"` produces a temporary `std::string` that dies at the semicolon, and mutating a dying temporary is almost always a bug.

A **`const std::string&`** promises read-only access, so the compiler allows it to bind to both existing variables *and* temporaries (extending the temporary's lifetime until the call finishes) with zero copying. Never return a `const T&` to a local variable or temporary, because lifetime extension does not survive a `return`.

| Parameter intent | Signature | Why |
| --- | --- | --- |
| Small value (`int`, `double`, pointer) | `void f(int n)` | Fits in a register; copying is cheaper than indirection |
| Read-only large object (`std::string`, struct) | `void f(const std::string& s)` | Zero copy; accepts variables and temporaries |
| Modify caller's object (must exist) | `void f(int& n)` | Cannot be null; clean syntax |
| Optional object (`nullptr` allowed) | `void f(int* n)` | Explicit nullability |

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 4.3, 4.6 (`sizeof`, fixed-width integers, `size_t`); 12.3, 12.5–12.10 (references, `const` references, pointers, null pointers, pass by reference/address); 17.8–17.9 (array decay, pointer arithmetic).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §1.7 (pointers, arrays, references), §1.9 (mapping to hardware).
- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §1.1 (bits plus context).

---

## Q&A

<!-- id: cpp-mem-sizeof-unit -->
<details>
<summary>What is <code>sizeof(int*)</code> and <code>sizeof(char*)</code> on a 64-bit machine?</summary>

Both are `8` bytes (every data pointer is 8 bytes on 64-bit).
</details>

<!-- id: cpp-mem-lp64-llp64 p2 -->
<details>
<summary><code>sizeof(long)</code> on 64-bit Linux/macOS (LP64) vs. 64-bit Windows (LLP64)?</summary>

8 bytes on Linux/macOS; 4 bytes on Windows.
</details>

<!-- id: cpp-mem-int-width p1 -->
<details>
<summary>Why use <code>int32_t</code> or <code>uint64_t</code> instead of <code>int</code> in wire or file formats?</summary>

The C++ standard only guarantees `int` is at least 16 bits.
</details>

<!-- id: cpp-mem-size-t-vs-byte p1 -->
<details>
<summary>Standard C++ types for container indexes vs. raw untyped bytes?</summary>

`size_t` for indexes/sizes; `std::byte` or `unsigned char` for raw bytes.
</details>

<!-- id: cpp-mem-uninit-local -->
<details>
<summary>What value does <code>int x;</code> hold inside a function vs. <code>int x{};</code>?</summary>

`int x;` holds indeterminate garbage (reading is UB); `int x{};` value-initializes to `0`.
</details>

<!-- id: cpp-ptr-what-it-stores p1 -->
<details>
<summary>What value is stored inside a pointer variable?</summary>

The memory address of the target object's first byte.
</details>

<!-- id: cpp-ptr-amp-vs-star p1 -->
<details>
<summary>Unary <code>&amp;x</code> vs. unary <code>*p</code>?</summary>

`&x` yields `x`'s address; `*p` accesses the object at address `p`.
</details>

<!-- id: cpp-ptr-arrow p2 -->
<details>
<summary>What is <code>p-&gt;size</code> shorthand for?</summary>

`(*p).size`.
</details>

<!-- id: cpp-ptr-arithmetic-stride -->
<details>
<summary>If <code>int32_t* p</code> holds <code>0x1000</code>, what address is <code>p + 1</code>?</summary>

`0x1004` (advances by `sizeof(T)` = 4 bytes).
</details>

<!-- id: cpp-ptr-index-equiv p1 -->
<details>
<summary>What pointer-arithmetic expression is <code>arr[i]</code> identical to?</summary>

`*(arr + i)`.
</details>

<!-- id: cpp-ptr-one-past-end p1 -->
<details>
<summary>For <code>int a[4]</code>, what operations are legal vs. UB on <code>a + 4</code>?</summary>

Forming and comparing `a + 4` is legal (`[begin, end)`); dereferencing it is UB.
</details>

<!-- id: cpp-ptr-array-decay -->
<details>
<summary>Inside <code>void f(int a[])</code> on 64-bit, why is <code>sizeof(a)</code> 8 instead of the array's byte size?</summary>

Array decay converts the parameter to `int*`, losing the length.
</details>

<!-- id: cpp-ptr-null-deref -->
<details>
<summary>Why does dereferencing <code>nullptr</code> usually trigger a segfault on Linux/macOS?</summary>

It is UB, and the OS leaves virtual memory page 0 unmapped.
</details>

<!-- id: cpp-ptr-void-star p1 -->
<details>
<summary>Why is pointer arithmetic on a <code>void*</code> a compile error in C++?</summary>

`void` has no size, so the compiler doesn't know the stride.
</details>

<!-- id: cpp-ptr-double-ptr p1 -->
<details>
<summary>When must a function take <code>T**</code> instead of <code>T*</code>?</summary>

When it needs to re-point the caller's pointer variable itself.
</details>

<!-- id: cpp-ptr-vs-ref -->
<details>
<summary>Pointer <code>T*</code> vs. reference <code>T&amp;</code>: two capabilities only <code>T*</code> has?</summary>

Can be `nullptr` and can be re-pointed to another object.
</details>

<!-- id: cpp-ptr-ref-reassign -->
<details>
<summary>After <code>int&amp; r = a; r = b;</code>, does <code>r</code> now refer to <code>b</code>?</summary>

No—`b`'s value is copied into `a`, and `r` still aliases `a`.
</details>

<!-- id: cpp-ptr-const-ref-temp -->
<details>
<summary>Why does <code>void f(const std::string&amp;)</code> accept <code>"hi"</code> while <code>void f(std::string&amp;)</code> fails to compile?</summary>

`const T&` can bind to temporary rvalues and extend their lifetime; non-const `T&` cannot.
</details>

<!-- id: cpp-ptr-function-pointer p1 -->
<details>
<summary>What type is <code>int (*op)(int, int)</code>, and what does it store?</summary>

A function pointer storing the code address of a function taking `(int, int)` and returning `int`.
</details>

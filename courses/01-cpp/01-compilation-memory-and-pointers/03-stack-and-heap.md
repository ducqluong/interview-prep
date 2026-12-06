# The Stack and the Heap

When a C++ program runs, not all data follows the same lifetime rules. Some values live only while a single function runs, some must survive after the function returns, and some stay fixed for the entire life of the program. To handle these cleanly, a running program divides its memory into separate regions—starting with the two you interact with constantly: the **stack** and the **heap**.

---

## 1. Why One Pile of Memory Is Not Enough

Look at five things inside this tiny program:

```cpp
int global_total = 10;          // 1. exists from program start until program exit
const char* label = "score";    // 2. fixed text baked into the program; never changes

int main() {
    int a = 5;                  // 3. exists only while main() is running
    int* b = new int(20);       // 4. created on demand; stays alive until you delete it
    delete b;
}
```

*(Plus a 5th thing: the compiled machine instructions of `main()` itself.)*

Notice how different their rules are:

- `a` is temporary. The moment `main()` finishes, `a` is no longer needed and its 4 bytes can be reclaimed immediately.
- `*b` (`new int(20)`) is manual. Even if you created it inside a helper function and returned `b`, the `20` must stay alive until some later line runs `delete b`.
- `global_total` and `"score"` exist for the entire program, and `"score"` should never be modified at all.

Because these lifetimes work completely differently, the operating system gives every running program separate regions of memory for each job. Let's build them one at a time, starting with the simplest one: the **stack**.

---

## 2. The Stack: Memory for Active Function Calls

Suppose `main()` calls `add(2, 3)`:

```cpp
int add(int x, int y) {
    int sum = x + y;
    return sum;
}

int main() {
    int total = add(2, 3);
}
```

While `add()` is running, both `main()` and `add()` need memory for their local variables (`total` for `main`; `x`, `y`, `sum` for `add`). The instant `add()` finishes, `x`, `y`, and `sum` are dead, while `main()`'s `total` is still alive.

Notice the pattern of function calls in every program: **the function that started most recently always finishes first** (Last-In, First-Out, or **LIFO**).

- `main()` starts → reserves a slice of memory for its locals.
- `main()` calls `add()` → reserves a new slice right next to `main()`'s slice.
- `add()` finishes → releases its slice, revealing `main()`'s slice underneath.

That LIFO region of memory is called the **stack**, and each function's slice is called a **stack frame**.

### What Lives Inside One Stack Frame

When a function is called, the CPU needs three pieces of bookkeeping to run it and come back cleanly:

1. **Where to return when finished (return address):** The exact instruction inside the caller (`main()`) to jump back to after `return`.
2. **Saved CPU state (frame pointer / registers):** Lets the caller pick up right where it left off without losing its own temporary values.
3. **The function's local variables:** `x`, `y`, `sum`, placed at fixed offsets the compiler already calculated ahead of time.

### Why Stack Allocation Is Practically Free

The CPU keeps one special variable in a hardware register called the **stack pointer** (`rsp` on x86-64, `sp` on ARM64). It holds the memory address of the current edge of the stack.

On most CPUs, the stack starts at a high memory address and **grows downward** toward lower addresses:

- **Calling a function (pushing a frame):** Subtract the frame's size from the stack pointer (1 CPU instruction).
- **Returning from a function (popping a frame):** Add that same size back to the stack pointer (1 CPU instruction).

There is no searching for free memory and no fragmentation. When a function returns, C++ also automatically runs destructors for its local objects in exact reverse order of creation.

### Tracing a Dangling Stack Pointer Step by Step

Because popping a frame only moves the stack pointer back up, **the CPU does not erase the old bytes**. They simply sit in unused stack space until the very next function call reuses that exact memory.

Watch what breaks when a function returns the address of its own local variable:

```cpp
int* read_token() {
    int t = 5;
    return &t;        // BUG: returns the address of local variable t
}

void log_value(int code) {
    int msg = code;   // local variable in the next function call
}

int parse() {
    int* p = read_token();
    log_value(999);
    return *p;        // BUG: reads 999 (or garbage), not 5
}
```

Trace the stack addresses at three moments in time (assuming `parse`'s frame ends at `0x7fff0ff0`):

**Moment 1 — Inside `read_token()` (stack pointer = `0x7fff0fd0`):**

| Address | Frame | Contents |
| --- | --- | --- |
| `0x7fff0ff0` | `parse` | Local `int* p` (waiting for return value) |
| `0x7fff0fe8` | `read_token` | Return address inside `parse` |
| `0x7fff0fe0` | `read_token` | Saved caller state |
| `0x7fff0fd0` | `read_token` | Local `int t = 5` |

`read_token()` returns `&t` = `0x7fff0fd0`.

**Moment 2 — Right after `read_token()` returns (stack pointer jumps back to `0x7fff0ff0`):**

| Address | Status | Contents |
| --- | --- | --- |
| `0x7fff0ff0` | Alive (`parse`) | `p = 0x7fff0fd0` |
| `0x7fff0fd0` | **Dead (popped)** | Still happens to contain `5` — not erased yet |

`p` is now a **dangling pointer**: it points to memory that no longer belongs to any live variable.

**Moment 3 — Inside `log_value(999)` (stack pointer drops to `0x7fff0fd0` again):**

| Address | Frame | Contents |
| --- | --- | --- |
| `0x7fff0ff0` | `parse` | `p = 0x7fff0fd0` |
| `0x7fff0fe8` | `log_value` | Return address inside `parse` |
| `0x7fff0fe0` | `log_value` | Saved caller state |
| `0x7fff0fd0` | `log_value` | Local `int msg = 999` (**overwrote `0x7fff0fd0`**) |

Now `parse()` executes `return *p;`, reading `0x7fff0fd0`—which holds `999` (or whatever return address or register landed there). Compilers warn with `-Wreturn-stack-address`, and AddressSanitizer catches it as `stack-use-after-return`.

```mermaid
flowchart TB
    subgraph during["While read_token() runs"]
        f1["parse frame: 0x7fff0ff0"]
        f2["read_token frame: int t = 5 at 0x7fff0fd0"]
    end
    subgraph after["After read_token() returns &t and log_value(999) runs"]
        g1["parse frame: p = 0x7fff0fd0"]
        g2["0x7fff0fd0: reused by log_value → now holds 999"]
    end
```

### Stack Size Limits and Stack Overflow

Each thread gets one fixed-size stack:

- **Linux (all threads) and macOS main thread:** typically **8 MB**.
- **macOS secondary threads:** **512 KB**.

The operating system places an inaccessible **guard page** right past the bottom of the stack. If your program pushes too much onto the stack and touches that guard page, the OS kills it immediately with a crash (**stack overflow**). Two bugs cause it:

1. **Deep or infinite recursion:** A function calls itself thousands of times without returning, pushing frames until the 8 MB runs out.
2. **A huge local array:** Writing `char buf[16'000'000];` inside a function tries to push a 16 MB frame onto an 8 MB stack.

---

## 3. The Heap: Dynamic Memory on Demand

The stack only works when three things are true: you know the exact size when compiling, the object fits inside a few megabytes, and you only need it until the current function returns.

Whenever any of those fails—for example:
- You read a file whose size is only known at runtime.
- You need a 500 MB buffer.
- A function creates an object that must stay alive *after* the function returns.

—you allocate memory on the **heap** instead.

### `new` and `delete` (and How They Differ From `malloc` / `free`)

In C++, you request heap memory with `new` and hand it back with `delete`:

```cpp
int* p = new int(42);   // ask heap for 4 bytes, construct int(42) there, return its address
*p = 99;                // use the heap integer
delete p;               // run destructor and return those 4 bytes to the heap
```

For dynamically sized arrays, use the matching array forms `new[]` and `delete[]`:

```cpp
int* arr = new int[n];  // n can be decided at runtime
arr[0] = 10;
delete[] arr;           // must use delete[], NOT plain delete
```

| Operation | What it does | If out of memory | Matching free |
| --- | --- | --- | --- |
| `new T(args)` | Allocates `sizeof(T)` bytes and **runs `T`'s constructor** | Throws `std::bad_alloc` | `delete p` (runs destructor, then frees) |
| `new T[n]` | Allocates space for `n` elements and constructs all `n` | Throws `std::bad_alloc` | `delete[] p` (runs all `n` destructors, then frees) |
| `malloc(bytes)` | C function: returns raw **uninitialized** `void*` (no constructor) | Returns `nullptr` | `free(p)` (no destructor) |

Never mix families (`new` with `free`, or `malloc` with `delete`)—doing so is undefined behavior.

### How the Heap Allocator Tracks Blocks

Notice that when you call `delete p;`, you never pass the size of the block—just the pointer `p`. How does the heap know whether to free 4 bytes or 4,000 bytes?

A library component called the **allocator** manages the heap. Whenever you call `new`, the allocator actually reserves slightly more memory than you asked for, putting a small **header** immediately *before* the address it returns to you:

```mermaid
flowchart LR
    subgraph chunk["One allocated heap block"]
        direction LR
        H["Header at 0x4ff8 (8 bytes): size = 32, IN_USE = 1"] --- P["Your bytes starting at p = 0x5000"]
    end
```

- **On `new`:** The allocator searches its list of available blocks (**free list**) for one large enough, splits a bigger block if needed (or asks the OS for fresh memory), writes the header at `0x4ff8`, constructs your object at `0x5000`, and returns `0x5000`. That extra bookkeeping takes **tens to hundreds of nanoseconds** (far slower than the stack's 1 instruction) and can leave scattered gaps (**fragmentation**) over time—which is why performance-critical loops avoid heap allocations.
- **On `delete p` (`p = 0x5000`):** The allocator runs the destructor, looks 8 bytes backward to read the header at `0x4ff8` to find the block's size, marks it free, and links it back onto the free list (storing the free list's `next`/`prev` pointers directly inside the now-unused bytes at `0x5000`).

---

## 4. The Four Classic Heap Bugs

Because C++ expects you to match every `new` with a `delete` by hand, getting the pairing wrong breaks memory in four distinct ways:

| Bug | What went wrong | Symptom |
| --- | --- | --- |
| **Memory leak** | Called `new`, never reached `delete` (missed on an early `return` or exception) | Program's memory usage (RSS) climbs until the OS kills it (OOMKill) |
| **Use-after-free (UAF)** | Read or wrote through a pointer after `delete` | Reads garbage, or silently overwrites a newer object (or free-list pointers) now living at that address |
| **Double free** | Called `delete` twice on the same address | Inserts the same block into the allocator's free list twice, corrupting internal metadata; often crashes far later inside an unrelated `malloc()` / `new` |
| **`new[]` with `delete`** | Freed an array (`new T[8]`) with scalar `delete` instead of `delete[]` | Undefined behavior: element destructors can be skipped and allocator metadata corrupted |

### Worked Example — Tracing a Use-After-Free

```cpp
int* a = new int(10); // 1. Allocator writes header at 0x4ff8, returns 0x5000 holding 10
int* b = a;           // 2. b copies the address: both a and b hold 0x5000
delete a;             // 3. 0x5000 goes back on the free list; b still holds 0x5000 (dangling)
int* c = new int(99); // 4. Allocator hands out 0x5000 again for c and writes 99 there
*b = 42;              // 5. Use-after-free: writes 42 to 0x5000, silently corrupting *c!
```

| Step | `a` | `b` | `c` | Value at `0x5000` | Who owns `0x5000` |
| --- | --- | --- | --- | --- | --- |
| 1. `a = new int(10)` | `0x5000` | — | — | `10` | `a` |
| 2. `b = a` | `0x5000` | `0x5000` | — | `10` | `a` (also pointed to by `b`) |
| 3. `delete a` | `0x5000` (dangling) | `0x5000` (dangling) | — | free-list ptr | Allocator free list |
| 4. `c = new int(99)` | `0x5000` (dangling) | `0x5000` (dangling) | `0x5000` | `99` | `c` |
| 5. `*b = 42` | `0x5000` (dangling) | `0x5000` (dangling) | `0x5000` | **`42`** | `c` (**corrupted**) |

If step 4 had not happened yet, step 5 (`*b = 42`) would have overwritten the allocator's free-list pointer sitting inside `0x5000`—causing a crash much later inside an unrelated `new` call.

### Catching Memory Bugs Immediately With ASan

Without extra checks, a use-after-free can corrupt data silently and crash thousands of lines later. Compile local builds and tests with **AddressSanitizer (ASan)** and **UndefinedBehaviorSanitizer (UBSan)**:

```bash
clang++ -std=c++20 -g -O1 -Wall -Wextra -fsanitize=address,undefined main.cpp -o app
./app
```

ASan places forbidden guard bytes (**redzones**) around every allocation and delays reusing freed blocks (**quarantine**). On step 5 above, it stops immediately at the bad write and prints three stack traces—the bad access, where the block was freed, and where it was allocated:

```console
ERROR: AddressSanitizer: heap-use-after-free on address 0x602000000010
WRITE of size 4 at 0x602000000010 thread T0
    #0 main main.cpp:5
freed by thread T0 here:
    #1 main main.cpp:3
previously allocated by thread T0 here:
    #1 main main.cpp:1
```

Every heap bug comes from matching `new` and `delete` by hand. Modern C++ avoids raw `delete` by wrapping heap memory in stack-allocated owners (RAII, smart pointers, and standard containers) so the compiler frees memory automatically when the owner leaves scope.

---

## 5. The Complete Program Memory Map

Now that you have seen why local variables, heap allocations, globals, string literals, and machine code all have different rules, you can put every piece from Section 1's 6-line program onto one map.

The OS also tags each region with permissions—**Read (`R`)**, **Write (`W`)**, and **Execute (`X`)**—so the CPU hardware immediately stops illegal writes (like overwriting your own code or a string literal) with a crash (`SIGSEGV`):

```mermaid
flowchart TB
    S["Stack (R + W): active function frames (a), grows ↓"]
    G["(unused space between stack and heap)"]
    H["Heap (R + W): new / delete blocks (*b), grows ↑"]
    B[".bss (R + W): zero-initialized globals (0 bytes stored on disk)"]
    D[".data (R + W): nonzero-initialized globals (global_total = 10)"]
    R[".rodata (R only): string literals ('score') and read-only constants"]
    T[".text (R + X): compiled machine instructions of main()"]
    S --- G --- H --- B --- D --- R --- T
```

- **`.text` (`R + X`):** Your compiled functions. The CPU can execute these bytes, but your program cannot overwrite them.
- **`.rodata` (`R` only):** Read-only data like `"score"`. Writing to a string literal triggers `SIGSEGV`.
- **`.data` (`R + W`):** Globals and `static` variables with explicit nonzero starting values (`int global_total = 10;`). Their starting bytes are stored directly inside your executable file on disk.
- **`.bss` (`R + W`):** Globals and `static` variables that start at zero (`int scratch[1'000'000];`). Storing a million zero bytes inside the executable file on disk would waste space, so the binary only records the size (**0 bytes on disk**), and the OS hands the program zeroed memory when it launches.
- **Heap and Stack (`R + W`):** Sit at opposite ends of the remaining space and grow toward each other—the heap upward as you call `new`, and the stack downward as functions call other functions.

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 19.1–19.2 (`new` and `delete`), 20.2 (the stack and the heap).
- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §3.7.1 (the run-time stack), §9.9 (dynamic memory allocation), §9.11 (common memory bugs in C).

---

## Q&A

<!-- id: cpp-seg-rodata-bss p1 -->
<details>
<summary><code>.rodata</code> vs. <code>.bss</code>: what lives in each and how do they behave?</summary>

`.rodata` holds read-only literals (writes segfault); `.bss` holds zeroed globals (0 bytes on disk).
</details>

<!-- id: cpp-stack-alloc-mechanism -->
<details>
<summary>How does the CPU allocate and free a stack frame?</summary>

Moves the stack pointer down on call and back up on return (LIFO, ~1 instruction).
</details>

<!-- id: cpp-stack-size-limits -->
<details>
<summary>Typical thread stack limit on Linux vs. secondary threads on macOS?</summary>

8 MB on Linux (and macOS main thread); 512 KB for macOS secondary threads.
</details>

<!-- id: cpp-stack-overflow-causes -->
<details>
<summary>Two code bugs that trigger a stack overflow?</summary>

Deep/unbounded recursion or allocating a multi-megabyte local array on the stack.
</details>

<!-- id: cpp-stack-return-local-address -->
<details>
<summary>A function returns <code>&amp;local</code> and the caller reads garbage after the next call. Why?</summary>

The stack frame was popped on return, and the next call overwrote those bytes.
</details>

<!-- id: cpp-heap-when-needed -->
<details>
<summary>When must an object live on the heap rather than the stack?</summary>

When its size is runtime-determined, exceeds stack limits, or must outlive its creating scope.
</details>

<!-- id: cpp-heap-new-vs-malloc -->
<details>
<summary><code>new T</code> vs. <code>malloc(sizeof(T))</code>: two differences in construction and failure?</summary>

`new` runs `T`'s constructor and throws `std::bad_alloc`; `malloc` leaves bytes uninitialized and returns `nullptr`.
</details>

<!-- id: cpp-heap-block-header p1 -->
<details>
<summary>How does <code>delete p</code> know how many bytes to free without taking a size argument?</summary>

The allocator stores a block-size header immediately before the returned pointer `p`.
</details>

<!-- id: cpp-heap-alloc-cost -->
<details>
<summary>Rough latency of one heap allocation (<code>new</code>/<code>malloc</code>)?</summary>

Tens to hundreds of nanoseconds.
</details>

<!-- id: cpp-heap-new-array-mismatch -->
<details>
<summary>What happens if you free <code>new int[8]</code> with plain <code>delete</code> instead of <code>delete[]</code>?</summary>

Undefined behavior: element destructors can skip and allocator metadata can corrupt.
</details>

<!-- id: cpp-heap-double-free -->
<details>
<summary>A double free crashes much later inside an unrelated <code>malloc()</code>. Why?</summary>

Freeing the same address twice corrupts the allocator's internal free-list metadata.
</details>

<!-- id: cpp-heap-uaf -->
<details>
<summary>Writing through a pointer after <code>delete</code> corrupts an unrelated object. What bug is this?</summary>

Use-after-free: the allocator reused that freed block for a newer object.
</details>

<!-- id: cpp-heap-leak-vs-uaf -->
<details>
<summary>A long-running service's RSS climbs steadily until OOMKill without growing active requests. What heap bug?</summary>

A memory leak: heap blocks are allocated and never freed on some code path.
</details>

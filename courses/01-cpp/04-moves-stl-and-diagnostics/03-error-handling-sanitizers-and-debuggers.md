# Error Handling, Sanitizers, and Debuggers

Clean C++ engineering pairs explicit error-handling contracts with automated compiler instrumentation and fast debugger workflows so memory corruption, undefined behavior, and deadlocks surface immediately in tests rather than silently in production.

---

## 1. Choosing an Error-Handling Mechanism

Not every failure looks the same. A missing key in a cache is a normal outcome; running out of memory or corrupting a WAL checksum is exceptional. C++ gives four tools:

| Mechanism | Best fit | Runtime cost & trade-off |
| --- | --- | --- |
| **`std::optional<T>`** | "Value or nothing" when the caller needs no error reason (e.g., cache lookup) | 1 extra `bool` flag beside `T`; zero heap allocation |
| **`std::expected<T, E>`** (C++23) | Expected failures where the caller needs the error reason (parse error, I/O error) | Explicit in the return type at every call site; zero heap allocation |
| **Exceptions (`throw` / `catch`)** | Rare failures far from where they can be handled (constructor failures, deep invariants) | Zero cost on the happy path; expensive when thrown |
| **Error codes (`int` / `std::error_code`)** | C APIs, hot paths, codebases compiled with `-fno-exceptions` | Fast, but callers can silently ignore the return value unless `[[nodiscard]]` |

### `[[nodiscard]]` (C++17)

Placing `[[nodiscard]]` on a function (or error type) makes the compiler warn—or fail under `-Werror`—whenever a caller discards the return value:

```cpp
[[nodiscard]] std::error_code flush_wal();
flush_wal();   // WARNING/ERROR: ignoring return value of function declared with 'nodiscard'
```

### `noexcept`: A Hard Contract

Marking a function `noexcept` tells both callers and the compiler that it will never let an exception escape. If an exception *does* escape a `noexcept` function at runtime, C++ does **not** propagate it—it calls **`std::terminate`** immediately.

Routinely mark four operations `noexcept`: **move constructors**, **move assignment operators** (so `std::vector` moves on growth instead of copying), **`swap`**, and **destructors**.

---

## 2. Build Flags and CMake Setup

Compiler flags control debug visibility, optimizer aggressiveness, and which bugs fail the build before tests even run:

| Flag | Effect |
| --- | --- |
| **`-O0 -g`** (Debug) | No optimization + full DWARF debug info: every local variable is inspectable and the debugger steps line by line |
| **`-O2`** (Release) | Inlines functions, reorders instructions, and removes dead branches (including UB-derived optimizations); variables frequently show `<optimized out>` in a debugger |
| **`-O2 -g`** (Profile / Prod symbols) | Keeps full release optimizations while preserving symbol and line tables for profilers and production stack traces |
| **`-Wall -Wextra`** | Enables essential warnings (`-Wsign-compare`, `-Wreorder`, unused variables) |
| **`-Werror`** | Turns every warning into a hard compile error so warnings cannot accumulate |

```cmake
cmake_minimum_required(VERSION 3.20)
project(kv CXX)
set(CMAKE_CXX_STANDARD 20)
add_executable(kv main.cpp)
target_compile_options(kv PRIVATE -Wall -Wextra -Werror)
# Build with sanitizers:
# cmake -B build-asan -DCMAKE_CXX_FLAGS="-g -O1 -fsanitize=address,undefined -fno-omit-frame-pointer"
```

---

## 3. Sanitizers: Catching UB and Races Automatically

A **sanitizer** is a compiler flag that injects runtime checks around memory accesses or operations, halting on the very first violation with exact file names, line numbers, and allocation/free stack traces.

| Sanitizer | Flag | Catches | Overhead |
| --- | --- | --- | --- |
| **AddressSanitizer (ASan)** | `-fsanitize=address` | Out-of-bounds reads/writes (stack, heap, globals), use-after-free, double free, leaks (Linux) | ~2× slower |
| **UndefinedBehaviorSanitizer (UBSan)** | `-fsanitize=undefined` | Signed integer overflow, invalid bit shifts, misaligned pointers, null dereferences | Low |
| **ThreadSanitizer (TSan)** | `-fsanitize=thread` | Data races (two threads accessing the same memory concurrently with at least one write and no synchronization) | 5–15× slower, high RAM |

### Three Mechanical Rules for Sanitizers

1. **How ASan catches bugs immediately:** ASan pads every stack and heap allocation with poisoned **redzones** and places freed blocks into a **quarantine** instead of reusing them immediately. Every memory load/store checks a fast shadow-memory map; touching a redzone or quarantined block aborts on that exact instruction.
2. **ASan and TSan cannot share one binary:** Their runtime instrumentation conflicts, so CI must run separate builds (e.g., `make test-asan` with `-fsanitize=address,undefined`, and `make test-tsan` with `-fsanitize=thread`).
3. **Coverage limit:** Sanitizers are dynamic tools—they only detect bugs along code paths your tests actually execute. A green ASan/TSan run proves only that the tested paths stayed clean.

---

## 4. Debuggers: GDB and LLDB

When a sanitizer or crash points to a live bug—or a multithreaded service hangs in a deadlock—step through live state in GDB (Linux) or LLDB (macOS):

| Task | GDB | LLDB |
| --- | --- | --- |
| Set breakpoint on a function | `b parse` | `b parse` |
| Start / resume execution | `r` / `c` | `r` / `c` |
| Step over (`next`) / step into | `n` / `s` | `n` / `s` |
| Print a variable or expression | `p obj.count` | `p obj.count` |
| Current thread's call stack | `bt` | `bt` |
| **Every thread's call stack (deadlock)** | **`thread apply all bt`** | **`bt all`** |
| Stop when a memory location changes | `watch obj.count` | `watchpoint set variable obj.count` |
| Break whenever an exception is thrown | `catch throw` | `break set -E c++` |

To diagnose a hung service in LLDB: attach (`lldb -p <pid>`), run **`bt all`** to inspect every thread's stack at once, look for two threads blocked inside `std::mutex::lock` waiting on locks held by each other, and print the mutex addresses to confirm the cycle.

---

## Further Reading

- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): chapter 4 (error handling).
- [Clang AddressSanitizer documentation](https://clang.llvm.org/docs/AddressSanitizer.html) (opening and "Usage").

---

## Q&A

<!-- id: cpp-err-optional-expected p1 -->
<details>
<summary>When choose <code>std::expected&lt;T, E&gt;</code> over <code>std::optional&lt;T&gt;</code>?</summary>

When failure is expected and the caller needs the error reason (`optional` carries none).
</details>

<!-- id: cpp-err-nodiscard p1 -->
<details>
<summary>What does marking a function or error type <code>[[nodiscard]]</code> enforce?</summary>

Triggers a compiler warning (error under `-Werror`) if a caller ignores the returned value.
</details>

<!-- id: cpp-err-noexcept-throw -->
<details>
<summary>What happens if a <code>noexcept</code> function throws an exception?</summary>

`std::terminate` is called immediately; the exception never reaches callers.
</details>

<!-- id: cpp-err-noexcept-where p1 -->
<details>
<summary>Which operations should you routinely mark <code>noexcept</code>?</summary>

Move constructors, move assignment operators, swaps, and destructors.
</details>

<!-- id: cpp-diag-g-vs-o2 p1 -->
<details>
<summary><code>-O0 -g</code> vs. <code>-O2</code> when stepping in a debugger?</summary>

`-O0 -g` preserves every line and variable; `-O2` inlines code and optimizes variables out.
</details>

<!-- id: cpp-diag-o2-g p1 -->
<details>
<summary>Why build production profiling binaries with both <code>-O2</code> and <code>-g</code>?</summary>

Keeps release optimizations while emitting debug symbols for profilers and stack traces.
</details>

<!-- id: cpp-diag-werror p2 -->
<details>
<summary>Why combine <code>-Wall -Wextra</code> with <code>-Werror</code>?</summary>

`-Wall -Wextra` enables sign-compare/reorder warnings; `-Werror` fails builds so warnings never pile up.
</details>

<!-- id: cpp-diag-asan-catches -->
<details>
<summary>Which bug classes does AddressSanitizer (ASan) catch?</summary>

Out-of-bounds accesses, use-after-free, double free, and (on Linux) leaks.
</details>

<!-- id: cpp-diag-asan-mechanism p1 -->
<details>
<summary>How does ASan catch out-of-bounds and use-after-free accesses immediately?</summary>

Surrounds allocations with poisoned redzones and keeps freed blocks poisoned in quarantine.
</details>

<!-- id: cpp-diag-ubsan-catches p1 -->
<details>
<summary>Which bug classes does UndefinedBehaviorSanitizer (UBSan) catch?</summary>

Runtime UB: signed overflow, bad shifts, misaligned accesses, and null dereferences (low overhead).
</details>

<!-- id: cpp-diag-tsan-catches -->
<details>
<summary>What does ThreadSanitizer (TSan) catch?</summary>

Data races: unsynchronized concurrent accesses where at least one writes.
</details>

<!-- id: cpp-diag-sanitizer-slowdown p2 -->
<details>
<summary>Typical runtime slowdown of ASan vs. TSan?</summary>

About 2× for ASan; 5–15× for TSan.
</details>

<!-- id: cpp-diag-asan-tsan p2 -->
<details>
<summary>Why must CI run ASan and TSan in separate builds?</summary>

Their runtimes are incompatible inside a single binary.
</details>

<!-- id: cpp-diag-sanitizer-coverage p1 -->
<details>
<summary>Why can a green ASan/TSan CI suite still ship a use-after-free or race?</summary>

Sanitizers only detect bugs along code paths your tests actually execute.
</details>

<!-- id: cpp-diag-all-thread-bt p2 -->
<details>
<summary>Debugger command to dump every thread's stack during a deadlock (GDB vs. LLDB)?</summary>

GDB: `thread apply all bt`. LLDB: `bt all`.
</details>

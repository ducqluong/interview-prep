# Compilation and Linking

A CPU executes binary machine instructions, never `.cpp` text. Real C++ programs split code across many `.cpp` files so changing one file does not force rebuilding everything. Following three tiny files from raw text to a runnable executable explains how preprocessing, separate compilation, and linking work—and why every common build error happens.

---

## 1. The Problem: Two Separate Source Files

Suppose your program is split across three small files:

```cpp
// math.h
#pragma once
int add(int a, int b);
```

```cpp
// math.cpp
#include "math.h"
int add(int a, int b) {
    return a + b;
}
```

```cpp
// main.cpp
#include "math.h"
int main() {
    return add(2, 3);
}
```

You build them with `clang++ main.cpp math.cpp -o app`—or explicitly one step at a time with `-c` (stop after compiling one file):

```bash
clang++ -std=c++20 -c main.cpp -o main.o
clang++ -std=c++20 -c math.cpp -o math.o
clang++ main.o math.o -o app
```

Turning those three text files into `app` happens in three sequential stages: **preprocessing**, **compiling**, and **linking**.

---

## 2. Stage 1: Preprocessing and Header Guards

The **preprocessor** runs before any C++ syntax is checked. It only rewrites text: every `#include` literally pastes the target file's entire contents inline, and every `#define` macro expands to its replacement text. The single expanded text stream produced for one `.cpp` file is called a **translation unit**.

After preprocessing the files above, the compiler receives two separate text streams:

**Expanded translation unit for `main.cpp`:**

```cpp
int add(int a, int b);   // pasted verbatim from math.h

int main() {
    return add(2, 3);
}
```

**Expanded translation unit for `math.cpp`:**

```cpp
int add(int a, int b);   // pasted verbatim from math.h

int add(int a, int b) {
    return a + b;
}
```

Notice that `math.h` is never compiled on its own—it only exists to be pasted into `.cpp` files that `#include` it.

### What Header Guards Actually Prevent (and What They Do Not)

Suppose `stats.h` defines `struct Point { int x; int y; };`, and both `a.h` and `b.h` include `stats.h`. When `main.cpp` includes both `a.h` and `b.h`, the preprocessor expands them top-to-bottom:

```mermaid
flowchart TB
    M["main.cpp"] --> A["#include a.h"]
    M --> B["#include b.h"]
    A --> S1["#include stats.h → defines struct Point"]
    B --> S2["#include stats.h → pasted a SECOND time!"]
```

Without a header guard, `main.cpp`'s single translation unit ends up with two identical `struct Point { int x; int y; };` definitions back-to-back, and the compiler fails with `redefinition of 'Point'`.

Adding `#pragma once` (or the classic `#ifndef STATS_H / #define STATS_H / ... / #endif` guard) tells the preprocessor: *"If you already pasted this header during the current `.cpp` file's preprocessing pass, skip it."*

- First pass (`a.h` → `stats.h`): `STATS_H` is not defined yet → defines `STATS_H` and pastes `struct Point`.
- Second pass (`b.h` → `stats.h`): `STATS_H` is already defined → pastes nothing.

Crucial boundary: **the preprocessor resets completely for each `.cpp` file.** A header guard stops double-pasting inside one translation unit, and does **nothing** across separate `.cpp` files.

---

## 3. Stage 2: Compiling One Translation Unit Into an Object File

When `clang++ -c main.cpp -o main.o` runs, the compiler reads *only* `main.cpp`'s expanded text:

```cpp
int add(int a, int b);

int main() {
    return add(2, 3);
}
```

Look closely at the line `return add(2, 3);`. The compiler has enough information to verify that `add` accepts two `int`s and returns an `int`, and to emit the machine instructions that put `2` and `3` into CPU argument registers and call `add`. What it does **not** know is what memory address `add`'s machine code will live at, because `add`'s body is sitting over in `math.cpp`.

So the compiler writes `main.o` with three pieces:

1. **Machine code (`.text`):** Compiled instructions for `main()`, with a zeroed-out placeholder (`call 0x00000000`) where `add`'s address belongs.
2. **Symbol table:** Lists every symbol this file **defines** and every external symbol it **needs** (`U` = undefined, `T` = defined in `.text`).
3. **Relocation table:** Records the exact byte offset inside `main()`'s machine code (`offset +14: fill in address of add`) so the linker knows where to patch the final address.

Inspecting both object files with `nm` shows the exact symbol tables the linker receives:

| Object file | Symbol table (`nm`) | What is inside `.text` |
| --- | --- | --- |
| `main.o` | `T _main`, `U __Z3addii` | Machine code for `main()` with blank `call` placeholder for `_Z3addii` |
| `math.o` | `T __Z3addii` | Machine code for `add(int, int)` |

*(macOS prefixes C/C++ symbols with one extra leading `_`; Linux omits it, showing `main` and `_Z3addii`.)*

### Why Symbol Names Look Like `_Z3addii` (Name Mangling)

C++ allows multiple functions to share the same name if their parameter types differ:

```cpp
int add(int a, int b);          // symbol: _Z3addii  ("add", int, int)
double add(double a, double b); // symbol: _Z3adddd  ("add", double, double)
```

Because linkers match symbols strictly by flat string name, the compiler encodes each function's namespace, class, and parameter types into its linker symbol (**name mangling**). If both overloads exported the plain name `add`, the linker would reject them as duplicate symbols. You can decode any mangled name from a linker error with `c++filt _Z3addii`.

C does not support overloading and does not mangle names—a C library exports plain `add`. When C++ calls a C library function (or exposes a C-compatible FFI entry point), wrap the declaration in **`extern "C"`** to disable C++ name mangling for that symbol:

```cpp
extern "C" int add(int a, int b);   // emits unmangled symbol `add`
```

---

## 4. Stage 3: Linking and Address Patching

When `clang++ main.o math.o -o app` runs, the linker performs three mechanical steps:

1. **Collect and check symbols.** It scans every `.o` file's symbol table. Every `U` (undefined) reference must match **exactly one** `T` (defined) symbol across all inputs.
   - `main.o` needs `U _Z3addii` → found in `math.o` (`T _Z3addii`). Match!
   - If **zero** `.o` files define it → linker aborts with `undefined reference to 'add(int, int)'` (GCC) or `Undefined symbols ... add(int, int)` (clang).
   - If **two or more** `.o` files define it → linker aborts with `multiple definition of 'add(int, int)'` (GCC) or `duplicate symbol` (clang).
2. **Lay out final addresses.** The linker concatenates every `.o` file's `.text` section into the final executable and assigns each function a concrete address—for example, `main` at `0x401000` and `add` at `0x401040`.
3. **Patch relocations.** The linker walks `main.o`'s relocation table, jumps to `offset +14` inside `main()`, and overwrites the blank `call 0x00000000` with the real jump to `0x401040`.

At that point, no unresolved symbols remain, and `app` is ready for the OS to execute. Putting all three stages together:

```mermaid
flowchart LR
    A["main.cpp + math.h"] --> P1["Preprocess → translation unit"]
    B["math.cpp + math.h"] --> P2["Preprocess → translation unit"]
    P1 --> C1["Compile → main.o (defines main, needs add)"]
    P2 --> C2["Compile → math.o (defines add)"]
    C1 --> L["Link: match symbols + patch addresses"]
    C2 --> L
    LIB["libc++.dylib / libfoo.a"] --> L
    L --> X["app (executable)"]
```

| Stage | Input → output | Typical error | What went wrong |
| --- | --- | --- | --- |
| Preprocess | `.cpp` + headers → translation unit | `fatal error: 'math.h' file not found` | Header file cannot be found |
| Compile | Translation unit → `.o` object file | `error: use of undeclared identifier 'add'` | `add` was never declared in this `.cpp` file |
| Link | All `.o` files + libraries → executable | `undefined reference` / `Undefined symbols`; `duplicate symbol` / `multiple definition` | Zero definitions or multiple definitions across linked `.o` files |

---

## 5. Declarations, Definitions, ODR, `inline`, and Linkage

- A **declaration** (`int add(int a, int b);`) tells the compiler a name and type exist without emitting code or reserving storage.
- A **definition** (`int add(int a, int b) { return a + b; }`) emits the actual machine code (or reserves storage for a variable) and puts a `T`/`D`/`B` symbol in the `.o` file.

Headers hold declarations so every `.cpp` file can compile against them. Source files hold definitions so the code is emitted into one `.o` file.

### Tracing an ODR Violation Step by Step

The linker enforces the **One Definition Rule (ODR)**: every non-inline function or global variable with external linkage must have **exactly one** definition in the whole program.

Suppose someone accidentally puts the function body directly into `math.h` (even with `#pragma once` at the top!), and two files include it:

```cpp
// math.h
#pragma once
int add(int a, int b) { return a + b; } // BUG: non-inline definition in a header
```

Watch what happens through all three stages when both `main.cpp` and `calc.cpp` write `#include "math.h"`:

| Stage | `main.cpp` lane | `calc.cpp` lane | Result |
| --- | --- | --- | --- |
| Preprocess | `#pragma once` allows pasting `add`'s body into `main.cpp` | Preprocessor resets; `#pragma once` allows pasting `add`'s body into `calc.cpp` | Both translation units contain the full body |
| Compile | Emits `main.o` with `T _Z3addii` | Emits `calc.o` with `T _Z3addii` | **Both compile cleanly!** |
| Link | Sees `T _Z3addii` in `main.o` **and** `T _Z3addii` in `calc.o` | — | **Fails: `duplicate symbol` / `multiple definition`** |

### Two Distinct Fixes: `inline` vs. Internal Linkage

Depending on whether you want *one shared function* across the program or *private helpers* inside each `.cpp` file, C++ provides two different tools:

1. **Sharing a header definition (`inline`):** Writing `inline int add(int a, int b) { return a + b; }` tells the compiler to mark `_Z3addii` as a deduplicatable symbol. Both `main.o` and `calc.o` still emit it, and the linker collapses the identical copies down to one instead of erroring.
   - **Implicitly safe in headers without writing `inline`:** Member functions defined inside a `class`/`struct` body and `constexpr` functions are implicitly `inline`; templates are separately exempt from the single-definition rule. (One exception: an explicit full specialization of a non-inline function template is a concrete function and still needs `inline`.)
2. **Keeping a helper private to one `.cpp` file (internal linkage):** If `main.cpp` and `calc.cpp` each want their own unrelated `helper()` function, give it **internal linkage** by putting it in an anonymous namespace (`namespace { void helper() { ... } }`) or marking it `static` at file scope. In `nm`, internal symbols show lowercase `t` instead of `T`: the linker keeps them local to their `.o` file, so neither file can collide with or call the other's `helper()`.

### Namespaces and Cross-File Global Initialization

- **Namespaces prevent name collisions:** Wrapping library code in `namespace kv { ... }` scopes its names (`kv::HashMap`). Never write **`using namespace std;`** inside a `.h` header—because preprocessing pastes headers verbatim, that `using` directive leaks into every `.cpp` file that includes the header and silently breaks unrelated identifiers.
- **Static initialization order fiasco:** When global variables in *different* `.cpp` files initialize before `main()` runs, the C++ standard does **not** specify which `.cpp` file initializes first. If global `B` in `b.cpp` reads global `A` from `a.cpp` during startup, `A` may still be uninitialized! Fix it by returning a **function-local `static`**:
  ```cpp
  const Config& global_config() {
      static const Config cfg = load_config();  // initialized once on first call, thread-safe since C++11
      return cfg;
  }
  ```
  A function-local `static` initializes lazily on first entry (guaranteed thread-safe since C++11) and lives until program exit.

---

## 6. Static vs. Shared Libraries

Prebuilt code is distributed as libraries—collections of compiled `.o` files—in two formats:

| Property | Static library (`.a`) | Shared library (`.so` Linux / `.dylib` macOS) |
| --- | --- | --- |
| What it is | An archive of `.o` files | A standalone compiled binary |
| When code joins your program | **Link time** (only needed `.o` files are copied into your executable) | **Startup time** (mapped into memory by the OS dynamic loader) |
| Disk & RAM | Larger self-contained executable; each program has its own copy | Smaller executable; many processes share one copy in RAM |
| Updating the library | Must relink your executable | Replace the `.so`/`.dylib` without relinking |
| Deployment risk | None — executable is self-contained | Missing or incompatible library fails at program launch |

---

## 7. Worked Examples — Diagnosing Build Failures

1. **`main.cpp` calls `HashMap::find(k)` without `#include "hashmap.h"`:**
   - **Failing stage:** Compiler (`error: use of undeclared identifier 'HashMap'`).
   - **Why:** `main.cpp` is compiled in isolation; without the declaration pasted from `hashmap.h`, `HashMap` does not exist in `main.cpp`'s translation unit.
   - **Fix:** Add `#include "hashmap.h"` to `main.cpp`.
2. **`main.cpp` includes `hashmap.h`, then you run `clang++ main.cpp -o app` (forgetting `hashmap.cpp`):**
   - **Failing stage:** Linker (`undefined reference to 'HashMap::find'` / `Undefined symbols`).
   - **Why:** `main.o` compiled cleanly using the declaration and emitted `U _ZN7HashMap4findE...`, but `hashmap.o` was never passed to the linker to supply the matching `T` symbol.
   - **Fix:** Compile and link `hashmap.cpp` (`clang++ main.cpp hashmap.cpp -o app`).
3. **A non-inline `int helper() { return 7; }` sits inside `util.h` (with `#pragma once`) and is included by `main.cpp` and `map.cpp`:**
   - **Failing stage:** Linker (`duplicate symbol` / `multiple definition of 'helper()'`).
   - **Why:** `#pragma once` prevents double inclusion only within one `.cpp` file. Both `main.o` and `map.o` export `T _Z6helperv`.
   - **Fix:** Move the body into `util.cpp` (leaving only `int helper();` in `util.h`), or mark the header function `inline`.
4. **Both `a.cpp` and `b.cpp` define their own private `void log_debug()` at file scope:**
   - **Failing stage:** Linker (`duplicate symbol`).
   - **Why:** Non-`static` namespace-scope functions default to external linkage (`T`), so both `.o` files export `log_debug`.
   - **Fix:** Wrap each file's helper in `namespace { void log_debug() { ... } }` (or mark it `static`) so it gets internal linkage (`t`).

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 0.5 (compiler, linker, libraries); 2.7, 2.8, 2.10–2.12 (declarations, multiple files, preprocessor, headers, header guards); 7.6–7.9 (linkage, `inline`).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §1.2–1.3 (programs, functions), §3.2 (separate compilation; skip §3.2.2 modules on a first pass).
- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §1.2 (the compilation system), §7.1–7.6 (object files, symbol tables, symbol resolution; skim ELF tables), §7.10 (shared libraries).

---

## Q&A

<!-- id: cpp-comp-preprocess -->
<details>
<summary>What does the C++ preprocessor output before the compiler parses code?</summary>

One expanded text stream with `#include` headers pasted in and macros replaced.
</details>

<!-- id: cpp-comp-translation-unit -->
<details>
<summary>Why can't <code>main.cpp</code> call a function defined in <code>map.cpp</code> without a declaration?</summary>

The compiler only sees one translation unit (`.cpp` + its headers) at a time.
</details>

<!-- id: cpp-comp-compile-output -->
<details>
<summary>What does the compiler emit for a single <code>.cpp</code> translation unit?</summary>

An object file (`.o`) of machine code with unresolved external symbol references.
</details>

<!-- id: cpp-comp-linker-role -->
<details>
<summary>What stage joins multiple <code>.o</code> files and libraries into one executable?</summary>

The linker, matching every external symbol reference to a single definition.
</details>

<!-- id: cpp-comp-undeclared-stage -->
<details>
<summary><code>error: use of undeclared identifier 'x'</code> — which build stage failed?</summary>

Compiler: `x` was not declared in the current translation unit.
</details>

<!-- id: cpp-comp-undefined-reference -->
<details>
<summary><code>undefined reference to 'f()'</code> — which build stage failed and why?</summary>

Linker: `f()` was declared, but no linked `.o` file or library defined it.
</details>

<!-- id: cpp-comp-decl-vs-def -->
<details>
<summary>Declaration vs. definition: which one emits code or reserves storage?</summary>

Definition (a declaration only announces name and type).
</details>

<!-- id: cpp-comp-odr -->
<details>
<summary>A non-inline function body in a header is included by two <code>.cpp</code> files. What fails?</summary>

Linker fails with `duplicate symbol` (One Definition Rule violation).
</details>

<!-- id: cpp-comp-inline-odr -->
<details>
<summary>What does marking a header function <code>inline</code> tell the linker?</summary>

Multiple identical definitions across `.o` files are legal; deduplicate them to one.
</details>

<!-- id: cpp-comp-header-allowed -->
<details>
<summary>Which definitions may live in a header without writing <code>inline</code>?</summary>

Class-body member functions, `constexpr` functions, and templates (except explicit full specializations).
</details>

<!-- id: cpp-comp-header-guard-scope -->
<details>
<summary>Why doesn't <code>#pragma once</code> prevent ODR duplicate-symbol link errors?</summary>

It only blocks double inclusion inside one `.cpp`, not across separate `.cpp` files.
</details>

<!-- id: cpp-comp-static-vs-shared p1 -->
<details>
<summary>Static (<code>.a</code>) vs. shared (<code>.so</code>/<code>.dylib</code>) library: when is code joined?</summary>

Static: copied into the binary at link time. Shared: mapped in at startup.
</details>

<!-- id: cpp-comp-nm-symbols p1 -->
<details>
<summary>In <code>nm main.o</code>, what do symbol codes <code>T</code>, <code>t</code>, and <code>U</code> mean?</summary>

`T`: exported code definition; `t`: internal/private code definition; `U`: undefined external reference.
</details>

<!-- id: cpp-comp-name-mangling p1 -->
<details>
<summary>Why does C++ mangle function names like <code>_Z3addii</code> in object files?</summary>

To encode parameter and namespace types so overloaded functions get distinct linker symbols.
</details>

<!-- id: cpp-comp-internal-linkage -->
<details>
<summary>How do you give a helper function internal linkage private to one <code>.cpp</code> file?</summary>

Place it inside an anonymous `namespace { ... }` (or mark it `static`).
</details>

<!-- id: cpp-comp-extern-c p1 -->
<details>
<summary>What does wrapping a declaration in <code>extern "C"</code> change for linking?</summary>

Disables C++ name mangling so the symbol matches unmangled C libraries and FFI.
</details>

<!-- id: cpp-comp-using-in-header -->
<details>
<summary>Why is writing <code>using namespace std;</code> inside a header file a bug?</summary>

Preprocessing pastes it into every including `.cpp`, polluting their scopes and causing name collisions.
</details>

<!-- id: cpp-comp-static-init-fiasco -->
<details>
<summary>Global <code>B</code> in <code>b.cpp</code> reads global <code>A</code> in <code>a.cpp</code> before <code>main()</code>. What bug is this?</summary>

The static initialization order fiasco: cross-file order is unspecified; use function-local `static` getters.
</details>

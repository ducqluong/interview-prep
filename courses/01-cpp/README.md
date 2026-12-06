# C++

Modern C++ from first principles: how source files compile and link, how values live in memory on the stack and heap, how classes, vtables, templates, and lambdas execute, how types and RAII prevent silent bugs, and how moves, the STL, and sanitizers work in practice.

## Supplemental Sources

- [learncpp.com](https://www.learncpp.com/)
- [A Tour of C++, 3rd edition](../../resources/books/tour-of-cpp.pdf)
- [Effective Modern C++](../../resources/books/effective-modern-cpp.pdf)
- [Computer Systems: A Programmer's Perspective, 3rd edition](../../resources/books/computer-systems.pdf)

## Modules

| # | Module | Lessons |
| --- | --- | --- |
| 01 | Compilation, memory, and pointers | 1. [Compilation and linking](01-compilation-memory-and-pointers/01-compilation-and-linking.md)<br>2. [Memory, pointers, and references](01-compilation-memory-and-pointers/02-memory-pointers-and-references.md)<br>3. [The stack and the heap](01-compilation-memory-and-pointers/03-stack-and-heap.md) |
| 02 | Classes, polymorphism, and templates | 1. [Classes, constructors, and destructors](02-classes-polymorphism-and-templates/01-classes-constructors-and-destructors.md)<br>2. [Inheritance, virtual functions, and vtables](02-classes-polymorphism-and-templates/02-inheritance-virtual-functions-and-vtables.md)<br>3. [Templates and lambdas](02-classes-polymorphism-and-templates/03-templates-and-lambdas.md) |
| 03 | Types and ownership | 1. [Undefined behavior and implicit conversions](03-types-and-ownership/01-undefined-behavior-and-conversions.md)<br>2. [RAII and the special member functions](03-types-and-ownership/02-raii-and-special-member-functions.md)<br>3. [Smart pointers and non-owning views](03-types-and-ownership/03-smart-pointers-and-views.md)<br>4. [Manual object lifetime and placement new](03-types-and-ownership/04-manual-object-lifetime-and-placement-new.md)<br>5. [C++ casts, compile-time evaluation, and std::variant](03-types-and-ownership/05-casts-constexpr-and-variants.md) |
| 04 | Moves, the STL, and diagnostics | 1. [Move semantics and perfect forwarding](04-moves-stl-and-diagnostics/01-move-semantics-and-forwarding.md)<br>2. [STL containers and iterators](04-moves-stl-and-diagnostics/02-stl-containers-and-iterators.md)<br>3. [Error handling, sanitizers, and debuggers](04-moves-stl-and-diagnostics/03-error-handling-sanitizers-and-debuggers.md) |

## Core Concepts

<span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> core · <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> production/interview fluency · <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> specialized/advanced. Items in Tracks 03/04 are noted in parentheses.

### 1. Build Model, Compilation & Linking
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Translation units & separate compilation
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Preprocessing (`#include`, macros, `#pragma once` / include guards)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Declarations vs. definitions
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Object files (`.o`), symbol tables (`T`/`U`), & linking
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> One Definition Rule (ODR) & `inline`
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Compiler flags (`-O0`/`-O2`, `-g`, `-Wall -Wextra -Werror`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Namespaces & avoiding `using namespace` in headers
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Internal vs. external linkage (`static`, anonymous namespaces) & static init order fiasco / function-local `static`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Static (`.a`) vs. shared (`.so`/`.dylib`) libraries & name mangling / `extern "C"`
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Build systems (CMake targets/linking) & C++ modules

### 2. Memory Model, Pointers & References
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Bytes, hex addresses, `sizeof`, & fixed-width types (`int32_t`, `uint64_t`, `size_t`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Stack frames, stack pointer, LIFO lifetime, & stack overflow
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Heap allocation (`new`/`delete`, `new[]`/`delete[]`, `malloc`/`free`) & allocator headers
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Dangling pointers, use-after-free, double free, & memory leaks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Pointers (`&`, `*`, `->`, `nullptr`) & pass-by-pointer vs. pass-by-value
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> References (`T&`, `const T&`) & temporary lifetime extension
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `const` with pointers (`const int*` vs. `int* const`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Pointer arithmetic, one-past-the-end (`[begin, end)`), & array decay
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Data alignment (`alignof`, `alignas`) & struct padding *(Track 03)*
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Process memory segments (`.text`, `.rodata`, `.data`, `.bss`, heap, stack)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Double pointers (`T**`), `void*`, & function pointers
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Strict aliasing, `std::memcpy`, & `std::bit_cast`

### 3. Types, Undefined Behavior & Conversions
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Undefined vs. unspecified vs. implementation-defined behavior
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Signed overflow (UB + optimizer assumptions) vs. unsigned wraparound
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Implicit integer promotions & signed/unsigned traps (`std::cmp_less`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Uninitialized local primitives vs. value/brace initialization (`{}`)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Named casts (`static_cast`, `const_cast`, `reinterpret_cast`, `dynamic_cast`)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `explicit` constructors blocking implicit conversions
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Scoped enums (`enum class`) & explicit underlying types
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Plain `char` signedness & `std::byte` / `unsigned char` for raw bytes
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Type aliases (`using`), `auto`, & `decltype`

### 4. Classes, OOP & Polymorphism
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `struct` vs. `class`, access control, & invariants
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `this` pointer, `const` member functions, & `sizeof` object layout
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Constructors, member initializer lists, & declaration-order trap
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Derived construction order & exact reverse destruction order
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Static vs. dynamic dispatch, `virtual`, `override`, & `final`
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `vtable` & `vptr` memory layout and runtime cost
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Virtual destructors (`virtual ~Base()`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Object slicing & polymorphic containers (`vector<unique_ptr<Base>>`)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Pure virtual functions (`= 0`), `= default` / `= delete`, & `mutable`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `static` members, operator overloading / functors (`Hash`, `<=>`), EBO & `[[no_unique_address]]`

### 5. RAII, Ownership, Lifetimes & Smart Pointers
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> RAII (tying resource cleanup to stack scope & unwinding)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Six special member functions & compiler suppression rules
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Rule of Zero vs. Rule of Five
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::unique_ptr` & `std::make_unique`
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::shared_ptr`, `std::make_shared`, & atomic control blocks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::weak_ptr`, `lock()`, & breaking reference cycles
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Non-owning views (`std::string_view`, `std::span`) & dangling-view traps
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Self-assignment safety & copy-and-swap idiom
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Small-String Optimization (SSO) & reallocation invalidation
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Placement `new`, explicit `~T()`, `std::construct_at`/`destroy_at`, & `std::launder`
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Custom deleters & polymorphic allocators (`std::pmr`) *(Track 03)*

### 6. Move Semantics & Value Categories
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Value categories (`lvalue`, `prvalue`, `xvalue`) & rvalue references (`T&&`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::move` as a cast & moved-from valid-but-unspecified state
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Guaranteed copy elision (C++17) & NRVO (`-Wpessimizing-move`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `noexcept` move constructors & `std::vector` reallocation fallback
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Forwarding (universal) references (`T&&` in templates) & reference collapsing
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `std::forward` & perfect forwarding
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `emplace_back` vs. `push_back` & `explicit` constructor trap
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> `std::exchange` & ADL two-step `swap`

### 7. Templates, Compile-Time C++ & Functional Tools
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Function/class templates & monomorphization (instantiation)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Why template definitions must live in headers
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Template type deduction & `auto` dropping references/top-level `const`
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Lambdas, closure lowering, capture modes (`[=]`, `[&]`, init-capture), & dangling captures
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Non-type template parameters (`RingBuffer<T, N>`)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `std::function` type erasure overhead & C++23 `std::move_only_function`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `constexpr`, `consteval`, & `static_assert`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `if constexpr` & `<type_traits>`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Concepts & `requires` clauses
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Partial/full template specialization & variadic templates / fold expressions
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> CRTP (Curiously Recurring Template Pattern) & SFINAE (legacy)

### 8. STL Containers, Iterators, Algorithms & Vocabulary Types
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Half-open ranges `[begin, end)` & iterator categories (random-access, bidirectional, forward)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::vector` contiguous layout, geometric growth, `reserve`, & invalidation
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::deque`, `std::list`, `std::array`, & `std::priority_queue` layouts
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::map`/`std::set` (RB-tree) vs. `std::unordered_map` (node hash buckets)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Iterator vs. reference invalidation rules across containers
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::optional<T>` & C++23 `std::expected<T, E>`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `operator[]` silent insertion vs. `find`/`contains`/`at` & heterogeneous lookup (`std::less<>`)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `std::variant<Ts...>` & `std::visit` vs. `virtual` hierarchies
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `vector::clear()` capacity retention, `erase-remove` / `std::erase_if`, & core `<algorithm>`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Structured bindings (`auto [k, v]`) & `std::chrono` (`steady_clock` vs. `system_clock`)
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Modern formatting (`std::format`/`std::print`) & `<ranges>`

### 9. Error Handling, Sanitizers & Diagnostics
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Exceptions, stack unwinding, & exception-safety guarantees (basic, strong, nothrow)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `noexcept` contract (`std::terminate`) & non-throwing destructors
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Choosing exceptions vs. `optional` vs. `expected` vs. error codes & `[[nodiscard]]`
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> AddressSanitizer (ASan): redzones, quarantine, & stack traces
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> UndefinedBehaviorSanitizer (UBSan)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> ThreadSanitizer (TSan) & separate ASan/TSan builds
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Debugger workflows (GDB/LLDB: breakpoints, watchpoints, `bt all`)
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Profiling & inspecting generated assembly (`perf`, Compiler Explorer) *(Track 03)*

### 10. Concurrency, Atomics & Low-Level Performance
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Data races as UB & threads (`std::thread`, `std::jthread`) *(Track 04)*
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Mutexes (`std::mutex`, `shared_mutex`), `lock_guard`, `unique_lock`, & `scoped_lock` *(Track 04)*
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Condition variables, spurious wakeups, & predicate loops *(Track 04)*
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `std::atomic<T>` & compare-and-swap (`compare_exchange_weak/strong`) *(Track 04)*
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> C++ memory model & orderings (`relaxed`, `acquire`/`release`, `seq_cst`) *(Track 04)*
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Cache locality: contiguous memory vs. pointer chasing, AoS vs. SoA *(Track 03)*
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> False sharing & `alignas(64)` *(Track 03)*
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Custom allocators (arena/bump, pool/slab, freelist) *(Track 03)*
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `std::future`/`std::promise` & bounded thread pools with backpressure *(Track 04)*
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> C++ coroutines (`co_await`) & SIMD intrinsics

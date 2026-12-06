# Practical Coding: Low-Level Design, Machine Coding, and Live Debugging

Many backend and infrastructure interviews skip LeetCode-style puzzles and instead ask you to build a small working system in 45–60 minutes (an in-memory key-value store, a rate limiter, a task scheduler), extend it when the interviewer adds requirements, or find a bug in code you've never seen. This folder trains that format. It's graded on working code, clean structure, and how well the design survives the next requirement, not on how many patterns you can name.

## The 45-Minute Machine-Coding Routine

| Window | Phase | Output before moving on |
| --- | --- | --- |
| 0–5 min | **Clarify scope and invariants** | The operations, their exact semantics on edge cases (missing key? duplicate? empty?), and the 1–2 invariants that must never break |
| 5–10 min | **Domain model and API** | The handful of types, the states they move through, and the public methods with signatures |
| 10–25 min | **Working V1 with tests** | The simplest correct implementation, plus a few tests that run |
| 25–40 min | **Requirement twists** | Part 2 and Part 3: concurrency, expiry, transactions, persistence, a new variant. Refactor only what the new requirement forces |
| 40–45 min | **Edge cases and complexity** | State the time and space of each operation; name what you'd add with more time |

Interviewers almost always add requirements mid-session. That's the real test: a V1 built from simple, separable pieces absorbs "now add TTL" in five minutes; a V1 built as one tangled class needs a rewrite.

## The 45-Minute Live-Debugging Routine

| Window | Phase | Output |
| --- | --- | --- |
| 0–5 min | **Reproduce deterministically** | The smallest input or test that fails every time; if it's flaky, find what controls the flakiness (timing, ordering, seed) |
| 5–15 min | **Isolate the boundary** | Which function, input, or commit first goes wrong: binary search over inputs, `git bisect` over history, targeted logging at module boundaries |
| 15–25 min | **Compare runtime state to your mental model** | Print or break at the point where reality diverges from what you expected: the value, the size, the thread, the order |
| 25–35 min | **Fix the root cause** | Change the code that created the bad state, not the code that noticed it |
| 35–45 min | **Regression test and siblings** | A test that fails without the fix; then search for the same bug class elsewhere (the same `erase` loop, the same unlocked read) |

Narrate throughout. "I expect `size` to be 3 here; it's 4, so the bug is before this line" is the most valuable sentence in a debugging interview.

## Pragmatic Design Rules

These rules keep code small, testable, and easy to extend, which is exactly what machine-coding rounds reward.

**Don't build for requirements that haven't arrived.** A `StorageBackend` interface with one implementation, or a `Factory` for one type, is cost with no benefit. Add an abstraction when the second real variant appears; if your V1 is made of small functions and plain types, that refactor takes minutes.

**Prefer plain structs, functions, and composition.** A class holding a map and a list beats a five-level inheritance tree. Inheritance is for genuine "is-a" interfaces with several implementations; reuse comes from holding a collaborator.

**Make invalid states unrepresentable.** One `enum` state instead of four booleans; a `std::variant` instead of nullable fields that are only valid in some states. Fewer representable states means fewer bugs to test for.

**Inject time, randomness, and I/O at the boundary.** Pass a clock function or interface into the constructor. Tests then advance time instantly instead of calling `sleep(2)` and hoping, and the same code runs in production with the real clock.

**Never hold a lock while calling code you don't control.** A user callback, a listener, a log sink, or any I/O can block or call back into your object and deadlock. Copy what you need under the lock, release it, then call out.

**Expose atomic operations, not check-then-act pairs.** If callers must write `if (cache.contains(k)) return cache.get(k);`, another thread can evict `k` between the two calls. Offer `std::optional<V> get(k)` or `get_or_compute(k, fn)` instead.

## Patterns

Each pattern starts from a naive V1, shows exactly where it breaks, and evolves it.

| # | Pattern | Use it when |
| --- | --- | --- |
| 01 | [State machines and invariants](patterns/01-state-machines-and-invariants.md) | An entity has a lifecycle: orders, bookings, connections, jobs |
| 02 | [Concurrency and thread-safe classes](patterns/02-concurrency-and-thread-safe-classes.md) | "Now make it thread-safe" |
| 03 | [Extensibility and pragmatic patterns](patterns/03-extensibility-and-pragmatic-patterns.md) | Several interchangeable algorithms, listeners, undo, or wrappers |
| 04 | [Time, expiry, and scheduling](patterns/04-time-expiry-and-scheduling.md) | TTLs, delayed jobs, timeouts, anything time-dependent |
| 05 | [In-memory indexing and transactions](patterns/05-in-memory-indexing-and-transactions.md) | Secondary queries, `BEGIN` / `COMMIT` / `ROLLBACK` |
| 06 | [Debugging and refactoring playbook](patterns/06-debugging-and-refactoring-playbook.md) | Unfamiliar code, bug-squash rounds, refactoring drills |

## Worked Breakdowns

Read only **after** attempting the matching [PRACTICE.md](PRACTICE.md) prompt yourself.

| # | Problem | Patterns |
| --- | --- | --- |
| 01 | [In-memory KV store with transactions](problems/01-in-memory-kv-transactions.md) | 05, 04, 02 |
| 02 | [In-memory filesystem](problems/02-in-memory-filesystem.md) | 01, 02 |
| 03 | [Thread-safe task scheduler](problems/03-thread-safe-task-scheduler.md) | 04, 02 |
| 04 | [In-memory pub-sub broker](problems/04-in-memory-pubsub-broker.md) | 02, 03 |
| 05 | [Rate limiter library](problems/05-rate-limiter-library.md) | 03, 04, 02 |
| 06 | [Spreadsheet engine](problems/06-spreadsheet-engine.md) | 05 |
| 07 | [Parking lot and booking engine](problems/07-parking-lot-and-booking-engine.md) | 01, 03, 02 |
| 08 | [LRU and LFU cache engine](problems/08-lru-lfu-cache-engine.md) | 03, 04, 02 |

## Practice Loop and AI Interviewer

1. Pick a prompt from [PRACTICE.md](PRACTICE.md). Don't open its breakdown.
2. Set a 45-minute timer. Write real, compiling code with a few tests. Talk through your choices out loud.
3. At the 25-minute mark, have an AI agent play interviewer and add requirements. Paste your code with this prompt: *"Act as a strict senior engineer running a machine-coding interview. Read my code, then add a Part 2 requirement that stresses my design (concurrency, expiry, transactions, or a new variant). After I implement it, add a Part 3. Then review adversarially: find race conditions, edge cases I missed, invalid states my types allow, and places I'd need to change two files for one new feature."*
4. For debugging practice, ask instead: *"Write a 150-line C++ or Python module with one realistic, subtle bug (concurrency, lifetime, off-by-one, or aliasing) and a failing test. Don't tell me the bug."*
5. Compare with the breakdown. Turn each real gap (a C++ lifetime rule, a lock-ordering rule) into a card in its home track.

## How This Folder Relates to the Others

- [Algorithms](../algorithms/README.md) trains problem-solving on single functions under a timer.
- [System Design](../system-design/README.md) trains architecture across many machines.
- **Practical coding** sits between them: one process, real code, a design that must survive changing requirements.

None of the three is read by the Anki build; the underlying mechanisms (locks, condition variables, hash maps, B-trees) have cards in their home tracks.

## Sources

- *A Philosophy of Software Design*, 2nd edition, [local](../../resources/books/philosophy-of-software-design.pdf): chapters 4–6, 8–10, 16, and 19 (deep modules, information hiding, defining errors out of existence, modifying existing code).
- *C++ Concurrency in Action*, 2nd edition, [local](../../resources/books/cpp-concurrency-in-action.pdf): chapters 3–4, 6, 9, and 11 (mutexes, condition variables, timed waits, lock-based concurrent data structures, thread pools, debugging multithreaded code).
- *Effective Modern C++*, [local](../../resources/books/effective-modern-cpp.pdf): Items 10–12, 16, 18–21, 31–32, 37, and 40 (scoped enums, ownership smart pointers, lambda captures, thread-safe `const`, `std::atomic`).
- [Abseil Tips of the Week](https://abseil.io/tips/) and [*Software Engineering at Google*](https://abseil.io/resources/swe-book) (chapters 11–14: unit testing, fakes over mocks, boundary injection).
- [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines) (sections `I`, `R`, `CP`), [GoogleTest Primer](https://google.github.io/googletest/primer.html), [Clang ThreadSanitizer](https://clang.llvm.org/docs/ThreadSanitizer.html), [UndefinedBehaviorSanitizer](https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html), and [Refactoring.Guru: Design Patterns in C++](https://refactoring.guru/design-patterns/cpp).

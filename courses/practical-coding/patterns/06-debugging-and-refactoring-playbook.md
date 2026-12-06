# Debugging and Refactoring Playbook

Bug-squash and refactoring rounds hand you code you didn't write, a failing test or a vague symptom, and a clock. The tension: reading everything takes too long, and changing things before you understand them creates new bugs. This playbook covers how to orient quickly, how to change code safely, and the eight bugs that appear most often, each as a minimal trace.

## 1. When You Spot This Pattern

- "Here's a repository and a failing test. Find and fix the bug."
- "This service leaks memory / deadlocks occasionally / returns wrong totals."
- "Refactor this function so it's testable, then add a feature."
- AI-generated or legacy code that compiles and mostly works.

## 2. V1: Reading Line by Line, and Where It Breaks

The naive approach opens the first file alphabetically and reads every line. In a 3,000-line codebase that's the whole interview, and the bug is usually in an interaction between two places, not visible in either alone. The equally naive alternative, changing things until the test passes, often fixes the symptom (catching the exception) instead of the cause (the state that produced it).

## 3. Step-by-Step Evolution

### 3.1 Orient Top-Down

| Step | Look at | Learn |
| --- | --- | --- |
| 1 | The failing test, or the reproduction | Exactly what's expected vs. what happens |
| 2 | Entry points: `main`, request handlers, public API | The shape of the call graph |
| 3 | The data types | What state exists and who owns it |
| 4 | Where that state is mutated | Usually a handful of functions; bugs live here |
| 5 | Threads, callbacks, and background loops | Who else touches the same state |

Then run the failing test under the tools that turn silent corruption into loud errors: AddressSanitizer (use-after-free, out-of-bounds), UndefinedBehaviorSanitizer, ThreadSanitizer (data races), or Python's `-X dev` mode and `faulthandler`.

### 3.2 Change Safely: Characterization Tests and Seams

Before refactoring code without tests, write **characterization tests**: tests that record what the code does today, whatever that is, for a range of inputs. They don't assert correctness; they detect change. Then refactor until those tests still pass.

Code that calls the clock, the database, or the network directly can't be tested in isolation. Introduce a **seam**, a place where a dependency can be swapped without editing the caller:

```cpp
// Before: impossible to test without a real database and the real date
int64_t monthly_bill(int user_id) {
    auto rows = Database::instance().query("...", user_id);
    auto today = std::chrono::system_clock::now();
    // 300 lines of pricing logic
}

// After: logic takes its inputs; the shell fetches them
int64_t compute_bill(const std::vector<Usage>& usage, std::chrono::sys_days today);   // pure, testable
int64_t monthly_bill(int user_id) {
    return compute_bill(load_usage(user_id), std::chrono::floor<std::chrono::days>(std::chrono::system_clock::now()));
}
```

The pure function gets fast, deterministic tests; the thin shell does I/O. New rules are added to the pure function with tests first.

### 3.3 The Eight Bugs You'll Meet Most

**1. Off-by-one at a boundary.**

```cpp
for (size_t i = 0; i <= v.size(); ++i) total += v[i];   // reads v[v.size()]
```

Trace with `v = {5, 7}`: `i = 0, 1, 2`; `v[2]` is past the end. Check every loop's first and last iteration, and every `<` vs. `<=` on a range end.

**2. Iterator invalidation while erasing.**

```cpp
for (auto it = m.begin(); it != m.end(); ++it)
    if (expired(it->second)) m.erase(it);                // `it` is invalid after erase; ++it is UB
```

Fix: `it = m.erase(it);` in the erase branch and `++it` only otherwise, or `std::erase_if(m, pred)`.

**3. Dangling `string_view` or reference to a temporary.**

```cpp
std::string_view name() { return first_ + " " + last_; }   // view of a temporary destroyed at `;`
```

The caller reads freed memory; it may print correctly until the allocator reuses the bytes. Return `std::string`. ASan reports `heap-use-after-free` or `stack-use-after-return`.

**4. `if` instead of `while` around a condition-variable wait.**

```cpp
std::unique_lock lk(mu);
if (q.empty()) cv.wait(lk);        // spurious wakeup, or another consumer took the item
auto item = q.front();             // undefined behavior on an empty deque
```

Fix: `cv.wait(lk, [&] { return !q.empty(); });`.

**5. Lock-order inversion.**

| Step | Thread A: transfer(x, y) | Thread B: transfer(y, x) |
| --- | --- | --- |
| 1 | Locks x | Locks y |
| 2 | Waits for y | Waits for x |

Deadlock, intermittent and load-dependent. Fix: lock in a fixed order (by ID or address), or `std::scoped_lock lk(x.mu, y.mu);`. In a hung process, dump all thread stacks (`thread apply all bt` in GDB) to see the cycle.

**6. Shallow copy aliasing.**

```python
grid = [[0] * 3] * 3      # three references to the same inner list
grid[0][0] = 1            # grid is now [[1,0,0],[1,0,0],[1,0,0]]
```

The C++ equivalent is a class holding a raw pointer with the default copy constructor: two objects share one buffer, and the second destructor double-frees it. Fix: `[[0] * 3 for _ in range(3)]`; in C++, own resources with `std::vector` / `std::unique_ptr` so copies are deep or forbidden.

**7. Time zones, DST, and floating-point money.**

A "daily" job that adds 24 hours to a local timestamp drifts by an hour across a daylight-saving change; compute calendar dates in a time zone instead. Summing prices as `double` gives `0.1 + 0.2 = 0.30000000000000004`, and rounding at the end produces off-by-a-cent totals; store integer minor units (cents).

**8. Slicing UTF-8 by bytes.**

```python
s = "café".encode("utf-8")   # b'caf\xc3\xa9': 5 bytes for 4 characters
s[:4].decode("utf-8")        # UnicodeDecodeError: cuts 'é' in half
```

Truncate by characters (or grapheme clusters for display), never by byte count, unless you then back up to a character boundary.

```mermaid
flowchart LR
    REP["Reproduce: smallest failing test"] --> ISO["Isolate: bisect inputs, commits, or modules"]
    ISO --> CMP["Compare runtime state with expectation"]
    CMP --> FIX["Fix the cause, not the symptom"]
    FIX --> REG["Regression test + search for the same bug class"]
```

## 4. Decision Table: Choosing Between Approaches

| Symptom | First tool | Likely bug class |
| --- | --- | --- |
| Crash, garbage values, "works in debug only" | AddressSanitizer / UBSan | Use-after-free, out-of-bounds, dangling view, uninitialized value |
| Intermittent wrong results under load | ThreadSanitizer, stress test | Data race, check-then-act |
| Hang | All-thread backtraces | Lock-order inversion, lost wakeup, lock held across callback |
| Memory grows slowly | Heap profiler, leak sanitizer | Cache without eviction, listener never removed, reference cycle |
| Regression since last release | `git bisect run ./test.sh` | Any; narrows to one commit in log₂ N steps |
| Wrong totals by small amounts | Inspect types | Float money, integer overflow, rounding |

## 5. Hard Interviewer Follow-Ups

**"You found the bug. What else do you do?"** Add a regression test that fails without the fix, then search the codebase for the same pattern (`grep` for other `erase` loops, other `if (...) cv.wait`), since bugs come in families.

**"The bug only happens in production."** Make it deterministic: capture the input, the seed, or the interleaving (inject a delay at the suspected race point to widen the window), and turn it into a test before fixing.

**"How do you refactor a function with no tests and a deadline?"** Characterization tests over a handful of representative inputs, then the smallest refactor that creates a seam for the change you need. Don't clean up unrelated code in the same change.

**"Why not just catch the exception?"** The exception is the symptom; the state that caused it remains wrong, and the next reader of that state fails somewhere harder to trace.

**"How do you read AI-generated code?"** The same passes as any code (lifetimes, concurrency, failure paths, hidden loops), with extra suspicion of fluent code: it's well formatted and confidently named, which makes reviewers skim past wrong semantics.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #17 (bug-squash drill), #18 (refactoring drill), #12 (write-ahead log reader), and any breakdown's Part 3, reviewed adversarially.

## Further Reading

- Anthony Williams, *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): chapter 11 (testing and debugging multithreaded applications).
- John Ousterhout, *A Philosophy of Software Design*, 2nd edition, [local](../../../resources/books/philosophy-of-software-design.pdf): chapter 16 (modifying existing code).
- Winters, Manshreck, and Wright, [*Software Engineering at Google*](https://abseil.io/resources/swe-book): chapters 11–14 (testing, unit testing, test doubles).
- [Clang ThreadSanitizer](https://clang.llvm.org/docs/ThreadSanitizer.html), [UndefinedBehaviorSanitizer](https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html), and [GoogleTest Primer](https://google.github.io/googletest/primer.html).

# Debugging, Code Review, and Design Docs

Most engineering time goes to code you didn't write: finding which change broke something, judging whether a diff is safe, and agreeing on a design before anyone writes it. This lesson finds a regression across a thousand commits in ten builds, then reviews one plausible-looking function that hides five distinct bugs, the kind that slip past a skim and especially past polished AI-generated code. It ends with the structure of a design doc that settles decisions before code exists.

---

## 1. A Regression Somewhere in 1,000 Commits

The p99 latency of `GET /items` was 40 ms in last month's release and is 180 ms today. Between the two releases are 1,000 commits from twelve people. Reading them all would take days, and the change responsible may look harmless.

**`git bisect`** binary-searches history instead. Mark one known-good and one known-bad commit; git checks out the midpoint; you test it and mark it good or bad; git halves the range and repeats:

```console
$ git bisect start
$ git bisect bad HEAD
$ git bisect good v2.14.0
Bisecting: 499 revisions left to test after this (roughly 9 steps)
$ git bisect run ./scripts/bench_items.sh   # exits 0 if p99 < 60 ms, 1 otherwise
...
3f9c2e1 is the first bad commit
    cache: key item lookups by (tenant_id, item_id, locale)
```

Each test halves the remaining range, so $N$ commits take about $\log_2 N$ tests: 1,000 commits in about 10 builds. `git bisect run` automates it given a script whose exit code says good or bad. The answer here, a cache key that suddenly includes `locale`, cut the hit rate by a factor of the number of locales: a one-line change no one would have suspected.

### Debugging as Experiments

Bisect works because it is an experiment with a yes-or-no answer at every step. The same shape applies to any bug:

1. **Reproduce** it reliably, with the smallest input or seed that still fails.
2. **Isolate** it: narrow which layer, which request, which commit.
3. **Hypothesize** one specific, falsifiable cause.
4. **Test** that hypothesis with a log line, a breakpoint, a sanitizer, or a minimal check, and revise if it's wrong.
5. **Fix** it, and add a regression test that fails without the fix.

The cheapest step is usually skipped: read the actual error first. The exact line in a stack trace, the `errno`, the sanitizer report, or the HTTP status often names the bug outright.

---

## 2. Reviewing a Function That Looks Fine

A reviewer receives this diff. It compiles, has tests, and reads cleanly:

```cpp
std::string_view Service::display_name(int user_id) {
    std::lock_guard<std::mutex> g(mu_);
    if (auto it = cache_.find(user_id); it != cache_.end()) return it->second;
    User u = user_client_.fetch(user_id);                 // RPC, ~20 ms
    cache_[user_id] = u.first + " " + u.last;
    return u.first + " " + u.last;
}

void Service::export_orders(int fd, const std::vector<int>& order_ids) {
    for (int id : order_ids) {
        Order o = db_.query("SELECT * FROM orders WHERE id = ?", id);
        std::string line = format(o);
        write(fd, line.data(), line.size());
    }
}
```

Read it in passes, one class of bug at a time, instead of line by line for style.

### Pass 1: Lifetimes

`display_name` returns a `std::string_view`. On a cache miss it returns a view of `u.first + " " + u.last`, a temporary `std::string` destroyed at the end of the `return` statement. The caller receives a view of freed memory: a **dangling view**. It passes tests that compare the result immediately, if the freed bytes haven't been reused yet, and AddressSanitizer reports `stack-use-after-return` or `heap-use-after-free`. Return `std::string` by value.

### Pass 2: Concurrency

The mutex is held across `user_client_.fetch`, a 20 ms RPC. Every other thread calling `display_name`, even for a cached user, waits behind that network call: a critical section that should take nanoseconds now takes milliseconds, and throughput collapses under load. If the RPC's own client ever needs a lock this thread holds, it deadlocks. Release the lock before the RPC, then take it again to insert.

A related check for any code that waits on a condition variable: the wait must be in a `while` loop over the predicate, never an `if`, because waits can wake spuriously or after another thread has already consumed the condition.

### Pass 3: Failure Paths

`write(fd, line.data(), line.size())` ignores its return value. On a socket or pipe, `write` can accept fewer bytes than requested, or fail with `EPIPE` or `EINTR`. The export silently drops the tail of a line, or keeps going after the peer disconnected. Loop until every byte is written, and check for errors.

### Pass 4: Hidden Costs

`export_orders` runs one database query per order. Exporting 10,000 orders makes 10,000 round trips, perhaps 10 seconds, where one query with `WHERE id IN (...)`, or batches of a few hundred, takes milliseconds. This is the **N+1 query** pattern: one query (or loop) to get N items, then N more queries for their details. It hides well in code review because each query is trivially correct.

### Pass 5: What the Tests Prove

The diff's test for `display_name` mocks `user_client_` to return "Ada Lovelace" and asserts the result equals "Ada Lovelace" immediately. It never checks the result after another call, never runs two threads, and never exports more than one order. A useful question for every test: if I break the code in the way I'm worried about, does this test fail?

### The Passes, as a Checklist

| Pass | Look for |
| --- | --- |
| Boundaries and invariants | Empty input, one element, duplicates, overflow, signed/unsigned mixing, off-by-one |
| Ownership and lifetimes | Views or references to temporaries, leaked descriptors, cleanup skipped on error returns |
| Concurrency | Unsynchronized shared state, locks held across I/O, lock-order inversions, `if` around a condition wait |
| Failure paths | Ignored return codes, partial writes, missing timeouts, non-idempotent retries |
| Hidden costs | Queries or RPCs inside loops, quadratic helpers, unbounded queues or caches |
| Tests | Whether each test would fail if the bug it targets were present |

AI-generated code needs these passes more, not less: it is fluent and consistently formatted, which makes a reviewer's eye slide over exactly the semantic bugs above.

---

## 3. Design Docs

A **design doc** (often called an RFC) settles a design before weeks of implementation. A useful one is short, two to five pages, and organized around decisions:

| Section | Contents |
| --- | --- |
| Context, goals, and non-goals | The problem now, and what is explicitly out of scope |
| Proposed design | Architecture diagram, API and schema contracts, data flow, capacity estimates |
| Alternatives considered | At least two real alternatives and why they lost; usually the section reviewers learn most from |
| Failure modes, rollout, observability | What happens when each dependency fails; how it ships and rolls back (expand-contract, canary); which metrics prove it healthy |
| Open questions | Unresolved trade-offs where reviewers' input is wanted |

The non-goals and alternatives sections do the most work: they stop scope from growing during review, and they show the chosen design won a comparison rather than being the first idea written down.

---

## Further Reading

- [Git documentation: `git bisect`](https://git-scm.com/docs/git-bisect), including `git bisect run`.
- Andreas Zeller, [*The Debugging Book*](https://www.debuggingbook.org/): scientific debugging, delta debugging.
- [Google Engineering Practices: what to look for in a code review](https://google.github.io/eng-practices/review/reviewer/looking-for.html).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §61.1 (partial reads and writes on stream sockets).

---

## Q&A

<!-- id: des-dbg-git-bisect p1 -->
<details>
<summary>How many builds does <code>git bisect</code> need to isolate a regression across 1,000 commits?</summary>

About 10 builds (log2 1,000) via binary search.
</details>

<!-- id: des-dbg-bisect-run p2 -->
<details>
<summary>What does <code>git bisect run ./check.sh</code> need from the script?</summary>

Exit code 0 for a good commit, nonzero (except 125) for bad.
</details>

<!-- id: des-rev-dangling-view p1 -->
<details>
<summary>A function returns <code>std::string_view</code> of <code>a + " " + b</code>. What's wrong?</summary>

It views a temporary string destroyed at the `return`: a dangling view.
</details>

<!-- id: des-rev-lock-over-io -->
<details>
<summary>Why is holding a mutex across a network RPC or disk <code>fsync</code> a concurrency bug?</summary>

Stalls waiting threads for milliseconds instead of nanoseconds, collapsing throughput and risking deadlock.
</details>

<!-- id: des-rev-cv-while -->
<details>
<summary>Why must condition-variable waits use <code>while</code> instead of <code>if</code>?</summary>

Handles spurious wakeups and another thread consuming the condition first.
</details>

<!-- id: des-rev-ignored-write p1 -->
<details>
<summary>Why is <code>write(fd, buf, n);</code> with the return value ignored a bug on sockets?</summary>

It may write fewer than `n` bytes or fail with `EPIPE`, silently dropping data.
</details>

<!-- id: des-rev-n-plus-one -->
<details>
<summary>What is an N+1 query performance trap?</summary>

Fetching N items in one query, then firing N separate DB/RPC calls in a loop.
</details>

<!-- id: des-rev-n-plus-one-fix p1 -->
<details>
<summary>How do you fix an N+1 loop issuing one query per order for 10,000 orders?</summary>

Fetch them in one `WHERE id IN (...)` query or batches of a few hundred.
</details>

<!-- id: des-rev-lock-rpc-fix p1 -->
<details>
<summary>A cache lookup holds its mutex across a 20 ms RPC on a miss. Fix?</summary>

Release the lock before the RPC, then reacquire it to insert the result.
</details>

<!-- id: des-rev-dangling-asan p2 -->
<details>
<summary>Which ASan reports expose a returned <code>string_view</code> of a destroyed temporary?</summary>

`heap-use-after-free` or `stack-use-after-return`.
</details>

<!-- id: des-rev-test-value p2 -->
<details>
<summary>What question decides whether a unit test proves anything?</summary>

If I break the code the way I fear, does this test fail?
</details>

<!-- id: des-rev-cache-key-locale p1 -->
<details>
<summary>Adding <code>locale</code> to a cache key raised p99 from 40 to 180 ms. Mechanism?</summary>

The hit rate dropped by the number of locales, sending more lookups to the backend.
</details>

# Races, Mutexes, and Condition Variables

Threads share memory, and the scheduler can pause any thread between any two instructions. Code that is correct on one thread breaks when two run it at once, and the failure appears rarely, under load, and almost never in a debugger. This lesson starts from one broken counter and builds the two tools that fix it: the mutex, for "only one at a time," and the condition variable, for "wait until something is true."

---

## 1. Two Threads, One Counter

```cpp
long count = 0;

void work() {
    for (int i = 0; i < 1'000'000; ++i) ++count;
}

int main() {
    std::thread a(work), b(work);
    a.join(); b.join();
    std::printf("%ld\n", count);   // expected 2000000; printed 1342811
}
```

Run it again and it prints a different number. Nothing crashed, nothing warned, and over 650,000 increments vanished.

---

## 2. Why `++count` Loses Updates

`++count` looks like one step. The CPU executes it as three:

1. **Load** `count` from memory into a register.
2. **Add** 1 to the register.
3. **Store** the register back to memory.

The scheduler (or a second core running at the same time) can interleave the two threads between any of those steps. Trace one increment from each:

| Step | Thread A | Thread B | `count` in memory |
| --- | --- | --- | --- |
| 1 | load 0 into register | | 0 |
| 2 | | load 0 into register | 0 |
| 3 | add: register = 1 | | 0 |
| 4 | | add: register = 1 | 0 |
| 5 | store 1 | | 1 |
| 6 | | store 1 | 1 |

Two increments ran; the result went up by one. Thread B's store overwrote thread A's with a value computed from stale data. Over two million increments, this happens hundreds of thousands of times.

### Concurrency Is Enough; Parallelism Isn't Required

**Concurrency** means several tasks are in progress over the same period, possibly by taking turns on one core. **Parallelism** means several tasks run at the same instant on different cores. The table above needs no second core: a timer interrupt after step 1 on a single-core machine switches to thread B, and the same interleaving happens. Every bug in this lesson can occur on one core.

### Race Condition vs. Data Race

- A **race condition** is any bug where the result depends on timing.
- A **data race** is the specific case of two threads accessing the same memory location without synchronization, at least one of them writing.

The counter has both. They aren't the same set, though. This code has no data race, because every access is locked, and still has a race condition:

```cpp
if (balance() >= 100) {     // locks, reads, unlocks
    withdraw(100);          // locks, writes, unlocks
}
```

Two threads can both pass the check before either withdraws, and the account goes negative. Each access is safe; the **check-then-act** sequence isn't, because the lock was released between the check and the act.

In C++, a data race is **undefined behavior**, not just a wrong number. The compiler may assume no other thread changes `count` and keep it in a register for the whole loop, or a 64-bit store may tear into two 32-bit halves on some targets. ThreadSanitizer (`-fsanitize=thread`) detects data races at runtime. It can't detect the check-then-act bug above, because every individual access there is properly synchronized.

---

## 3. Critical Sections and the Mutex

A **critical section** is a stretch of code that touches shared state and must not run on two threads at once. A **mutex** (mutual exclusion lock) enforces that. `lock()` blocks until no other thread holds the mutex, then takes it; `unlock()` releases it.

```cpp
std::mutex mu;
long count = 0;

void inc() {
    std::lock_guard<std::mutex> g(mu);   // locks here
    ++count;
}                                        // unlocks here, even if an exception is thrown
```

With the mutex, the load-add-store of one thread finishes before the other thread's load begins, and the program prints 2,000,000 every time.

A mutex also **publishes memory**. Everything thread A wrote before `unlock()` is guaranteed visible to thread B after its matching `lock()`. Without that guarantee, B could take the lock and still read a stale cached value.

### Locking Through RAII

Manual `mu.lock(); ...; mu.unlock();` leaks the lock if anything between them throws or returns early. Every later `lock()` then blocks forever. RAII wrappers release the mutex in their destructor, which runs on every way out of the scope:

| Wrapper | Can unlock before scope end | Can relock | Use for |
| --- | --- | --- | --- |
| `std::lock_guard` | No | No | A plain critical section |
| `std::unique_lock` | Yes (`unlock()`) | Yes (`lock()`) | Condition variables, deferred or timed locking |
| `std::scoped_lock` | No | No | Taking several mutexes at once without deadlock |

### Keep Critical Sections Short

While one thread holds the mutex, every other thread that wants it waits. Blocking I/O, a network call, or a user-supplied callback inside the critical section stalls all of them for that whole duration. A callback is worse: if it tries to take another lock, it can create a deadlock you never see in the code. Copy what you need under the lock, release it, then do the slow work.

---

## 4. Semaphores

A **semaphore** is a counter with blocking:

- `acquire()` decrements the counter, blocking while it is 0.
- `release()` increments it, waking one blocked thread.

A mutex answers "is anyone in here?"; a semaphore answers "how many of N slots are taken?" It fits limiting concurrent use of N interchangeable resources, such as 10 database connections:

```cpp
std::counting_semaphore<10> conns(10);

void query() {
    conns.acquire();          // the 11th caller blocks here
    run_query();
    conns.release();
}
```

A semaphore has no owner: any thread can release it. That makes it a signaling tool, but it also means nothing catches a thread that releases twice.

---

## 5. Condition Variables

A consumer thread needs to wait until a queue has an item. Spinning (`while (q.empty()) {}`) burns a core and reads `q` without the lock, which is a data race. Sleeping for a fixed time adds latency and still races. The right tool is a **condition variable**: a queue of sleeping threads, always used together with a mutex and a **predicate**, a condition on shared state.

`cv.wait(lk)` does two things atomically: it releases the mutex held by `lk` and puts the thread to sleep. When woken, it **reacquires the mutex** before returning. Because `wait` must unlock and relock, it takes a `std::unique_lock`; a `lock_guard` can't be unlocked.

A bounded queue's `pop`:

```cpp
std::optional<T> pop() {
    std::unique_lock<std::mutex> lk(mu);
    cv_not_empty.wait(lk, [&] { return !q.empty() || closed; });
    if (q.empty()) return std::nullopt;          // closed and fully drained
    T item = std::move(q.front());
    q.pop_front();
    cv_not_full.notify_one();                    // a producer may be waiting for space
    return item;
}
```

The two-argument `wait` is shorthand for a loop:

```cpp
while (!pred()) cv.wait(lk);
```

The predicate is checked before the first sleep and again after every wakeup. Both checks prevent a distinct bug.

### The Recheck After Wakeup: Stolen and Spurious Wakeups

Replace the loop with a single `if` and trace two consumers, C1 and C2, and one producer P:

| Step | P | C1 | C2 | Queue |
| --- | --- | --- | --- | --- |
| 1 | | Locks, sees empty, `wait` releases mutex and sleeps | | `[]` |
| 2 | Locks, pushes `x`, `notify_one` wakes C1, unlocks | Woken; needs the mutex | | `[x]` |
| 3 | | Waiting for the mutex | Locks first, sees `x`, pops it, unlocks | `[]` |
| 4 | | Gets the mutex; `if` already passed, so pops | | `[]`: **pop from empty** |

C2 stole the item between C1's wakeup and C1's reacquiring the mutex. A loop sends C1 back to sleep at step 4 instead.

Even with one consumer, the loop is required: the standard allows **spurious wakeups**, where `wait` returns with no notify at all. The OS-level wait primitive can return early, and the library doesn't hide that.

### The Check Before Sleeping: Lost Wakeups

Now drop the predicate entirely, with one consumer:

| Step | P | C | Queue |
| --- | --- | --- | --- |
| 1 | Locks, pushes `x`, `notify_one` (nobody is waiting yet), unlocks | | `[x]` |
| 2 | | Locks, calls `wait` with no predicate, sleeps | `[x]` |
| 3 | Never notifies again | Sleeps forever | `[x]` |

The notification was **lost**: condition variables remember nothing, so a notify with no waiter does nothing. Checking the predicate under the mutex before sleeping sees `x` at step 2 and doesn't wait.

### Closing the Queue

The `closed` flag in the predicate gives consumers a way out. Shutdown sets `closed = true` under the mutex and calls `notify_all()`. Every sleeping consumer wakes, rechecks, and either takes a remaining item or returns `nullopt` once the queue is empty, so queued work drains before the threads exit.

---

## 6. The Primitives Side by Side

| Primitive | State it holds | Blocks when | Typical use |
| --- | --- | --- | --- |
| Mutex | Locked or unlocked, with an owner | Another thread holds it | Protect a critical section |
| Semaphore | A count | The count is 0 | Limit concurrent users of N resources |
| Condition variable | Nothing but a queue of waiters | Always, until notified | Sleep until a predicate on shared state holds |

```mermaid
sequenceDiagram
    participant P as Producer
    participant M as mutex + queue
    participant C as Consumer
    C->>M: lock, predicate false
    C->>M: wait: unlock and sleep (atomic)
    P->>M: lock, push item
    P->>C: notify_one
    P->>M: unlock
    C->>M: reacquire lock
    C->>M: recheck predicate: true
    C->>M: pop, unlock
```

The mutex makes each step atomic, and the condition variable lets a thread sleep without holding the mutex. The predicate loop makes the pair correct whatever order wakeups arrive in.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "Concurrency: An Introduction," "Locks," "Condition Variables," "Semaphores."
- *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): §3.1–3.2 (race conditions, protecting shared data with mutexes), §4.1 (waiting with condition variables).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): chapter 30 (thread synchronization: mutexes and condition variables).
- [cppreference: `std::condition_variable`](https://en.cppreference.com/w/cpp/thread/condition_variable).

---

## Q&A

<!-- id: os-sync-concurrency-vs-parallelism -->
<details>
<summary>How does concurrency differ from parallelism?</summary>

Concurrency overlaps task progress (even on one core); parallelism runs tasks simultaneously across cores.
</details>

<!-- id: os-sync-single-core-bugs p1 -->
<details>
<summary>Why can race conditions and deadlocks still occur on a single-core machine?</summary>

Preemptive scheduling can switch threads between any two machine instructions.
</details>

<!-- id: os-sync-count-plus-plus -->
<details>
<summary>Why does unsynchronized <code>count++</code> across two threads lose increments?</summary>

It executes as load, add, and store, letting both threads read and overwrite the same value.
</details>

<!-- id: os-sync-data-race -->
<details>
<summary>Why is a C++ data race worse than just getting a stale counter value?</summary>

It is undefined behavior—the compiler may cache values in registers forever or tear 64-bit writes.
</details>

<!-- id: os-sync-race-vs-data-race -->
<details>
<summary>How does a race condition differ from a data race?</summary>

A data race is unsynchronized memory access; a race condition includes locked timing bugs like check-then-act.
</details>

<!-- id: os-sync-tsan-blindspot p1 -->
<details>
<summary>What class of concurrency bug will ThreadSanitizer (TSan) miss?</summary>

Logical race conditions in properly locked code, such as checking and withdrawing under separate locks.
</details>

<!-- id: os-sync-critical-section p1 -->
<details>
<summary>Why should you avoid blocking I/O or unknown callbacks inside a critical section?</summary>

Holding the mutex stalls all waiters and risks hidden lock-ordering deadlocks.
</details>

<!-- id: os-sync-mutex-visibility -->
<details>
<summary>Beyond mutual exclusion, what memory guarantee does unlocking and locking a mutex provide?</summary>

Every write before thread A's unlock is guaranteed visible to thread B after it locks.
</details>

<!-- id: os-sync-raii-lock -->
<details>
<summary>Why acquire a mutex with <code>std::lock_guard</code> instead of manual <code>lock()</code> and <code>unlock()</code>?</summary>

Its destructor releases the mutex on every scope exit, including exceptions, preventing leaked locks.
</details>

<!-- id: os-sync-lock-guard-vs-unique p1 -->
<details>
<summary>Why must <code>cv.wait</code> take a <code>std::unique_lock</code> instead of a <code>std::lock_guard</code>?</summary>

`wait` must unlock and relock the mutex; `lock_guard` can't be unlocked early.
</details>

<!-- id: os-sync-semaphore -->
<details>
<summary>When is a counting semaphore a better fit than a mutex?</summary>

Limiting concurrent users of N interchangeable resources, such as a 10-connection database pool.
</details>

<!-- id: os-sync-cv-wait -->
<details>
<summary>What does <code>cv.wait(lock)</code> do with its mutex while sleeping and waking?</summary>

Atomically releases the mutex to sleep, then reacquires it before returning on wakeup.
</details>

<!-- id: os-sync-cv-while-loop p1 -->
<details>
<summary>What loop does <code>cv.wait(lk, pred)</code> expand to?</summary>

`while (!pred()) cv.wait(lk);`: checked before sleeping and after every wakeup.
</details>

<!-- id: os-sync-spurious -->
<details>
<summary>Why does a plain <code>if</code> instead of a <code>while</code> loop around <code>cv.wait()</code> corrupt a queue?</summary>

Spurious wakeups or another thread stealing the item let execution proceed while the queue is empty.
</details>

<!-- id: os-sync-lost-wakeup p1 -->
<details>
<summary>How does checking a predicate under the mutex prevent a lost wakeup on a condition variable?</summary>

If notify fired early, the predicate already sees the item and skips sleeping.
</details>

<!-- id: os-sync-close-drain p1 -->
<details>
<summary>How do sleeping consumers learn a bounded queue is shutting down?</summary>

Set `closed` under the mutex and `notify_all`; the predicate includes `closed`.
</details>

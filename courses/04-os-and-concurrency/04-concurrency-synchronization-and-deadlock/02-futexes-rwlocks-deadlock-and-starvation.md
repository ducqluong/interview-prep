# Futexes, Reader-Writer Locks, Deadlock, and Starvation

A mutex has to do something while a thread waits for it: spin on the CPU or sleep in the kernel. That choice decides what locking costs. Once locks are cheap enough to use everywhere, the next failures come from locking itself: threads that wait for each other forever, threads that never get a turn, and urgent threads stuck behind unimportant ones.

---

## 1. Spin or Sleep?

Thread B wants a mutex that thread A holds. B has two options:

- **Spin:** loop on the lock's memory location until it changes. No syscall, no context switch, but B's core does no useful work.
- **Sleep:** ask the kernel to deschedule B until A releases. B's core is free for other threads, but sleeping and waking costs two context switches, roughly 2–10 µs.

Which is better depends entirely on how long A holds the lock:

| A holds the lock for | Spinning wastes | Sleeping costs | Winner |
| --- | --- | --- | --- |
| 50 ns | At most 50 ns of B's core | ~5 µs of switching | Spin, by ~100× |
| 5 ms | 5 ms of a whole core | ~5 µs | Sleep, by ~1,000× |
| 50 ns, but A gets preempted mid-section | A's whole time slice, often milliseconds | ~5 µs | Sleep |

A **spinlock** always spins. It is the right tool only when critical sections are tiny and the holder can't be preempted, which is why spinlocks are common inside the kernel (where preemption can be disabled) and dangerous in user space (where the scheduler can stop the holder at any moment, and every waiter burns its core until the holder runs again).

---

## 2. Futexes: Fast Path in User Space, Sleep in the Kernel

A Linux `std::mutex` is built on a **futex** (fast userspace mutex). The lock is just an atomic integer in your process's memory, and the kernel gets involved only when there is contention.

The common design uses three values for the lock word:

| Value | Meaning |
| --- | --- |
| 0 | Unlocked |
| 1 | Locked, no waiters |
| 2 | Locked, and someone may be sleeping |

Trace two threads:

| Step | Thread A | Thread B | Lock word | Syscall? |
| --- | --- | --- | --- | --- |
| 1 | Compare-and-swap 0 → 1 succeeds | | 1 | No |
| 2 | In critical section | Compare-and-swap 0 → 1 fails; sets word to 2 | 2 | No |
| 3 | | `futex(FUTEX_WAIT, &word, 2)`: kernel sleeps B while the word is still 2 | 2 | Yes |
| 4 | Unlock: atomically set word to 0, sees old value 2 | | 0 | No |
| 5 | `futex(FUTEX_WAKE, &word, 1)` | Woken; retries and takes the lock | 2 | Yes |

With no contention, only steps 1 and 4 happen: one atomic instruction to lock, one to unlock, no kernel at all, about **20 ns** total. The kernel is called only by a thread that must sleep (step 3) and by an unlocker that saw a possible sleeper (step 5).

`FUTEX_WAIT` passes the expected value `2` for a reason. If A unlocks between B's failed CAS and B's syscall, the word is no longer 2, and the kernel returns immediately instead of putting B to sleep with nobody left to wake it.

### Adaptive Mutexes

Glibc's default `pthread_mutex_t`, which `std::mutex` wraps, goes to sleep as soon as it finds the lock taken. An **adaptive mutex** spins briefly first, betting that the holder is running on another core and about to release. If the bet fails, it sleeps. Linux kernel mutexes, glibc's `PTHREAD_MUTEX_ADAPTIVE_NP`, and Go's `sync.Mutex` all work this way.

---

## 3. Reader-Writer Locks

Many shared structures are read far more often than written: a configuration map, a routing table, a cache. A plain mutex serializes readers that couldn't conflict with each other. A **reader-writer lock** allows many readers at once or one writer alone. C++ calls it `std::shared_mutex`:

```cpp
std::shared_mutex rw;
std::unordered_map<std::string, Route> routes;

Route lookup(const std::string& k) {
    std::shared_lock lk(rw);              // many readers at once
    return routes.at(k);
}

void update(const std::string& k, Route r) {
    std::unique_lock lk(rw);              // exclusive: waits for all readers to leave
    routes[k] = r;
}
```

It disappoints more often than it helps, for three reasons:

- **Bookkeeping.** Every reader must still record "one more reader" atomically, and that costs more than a plain mutex's lock. With short critical sections, a plain mutex wins.
- **Cache-line ping-pong.** The reader count lives in one cache line. Every reader on every core writes it on entry and exit, so the line bounces between cores even with 100% read-only traffic. Sixteen cores reading in parallel can be slower than one.
- **Writer starvation.** If the lock admits new readers while a writer waits, a steady stream of overlapping readers keeps the count above zero forever, and the writer never runs. Writer-preferring locks fix this by blocking new readers once a writer is waiting, at the cost of reader latency.

A reader-writer lock pays off for strongly read-dominated workloads with long critical sections. For a hot shared cache, **lock sharding** usually scales better: hash each key to one of N independent partitions, each with its own mutex. Two threads only contend when their keys land in the same partition.

---

## 4. Deadlock

A bank transfer locks both accounts so the debit and the credit happen together:

```cpp
void transfer(Account& from, Account& to, long amount) {
    std::lock_guard<std::mutex> a(from.mu);
    std::lock_guard<std::mutex> b(to.mu);
    from.balance -= amount;
    to.balance += amount;
}
```

Two transfers run at once, in opposite directions:

| Step | Thread 1: `transfer(X, Y)` | Thread 2: `transfer(Y, X)` |
| --- | --- | --- |
| 1 | Locks `X.mu` | |
| 2 | | Locks `Y.mu` |
| 3 | Wants `Y.mu`: blocks (thread 2 holds it) | |
| 4 | | Wants `X.mu`: blocks (thread 1 holds it) |
| 5 | Waits forever | Waits forever |

```mermaid
flowchart LR
    T1["Thread 1: holds X, wants Y"] --> Y["lock Y"]
    Y --> T2["Thread 2: holds Y, wants X"]
    T2 --> X["lock X"]
    X --> T1
```

That is a **deadlock**: a cycle of threads, each waiting for a lock another holds, so none can proceed.

### The Four Coffman Conditions

Deadlock needs all four of these at once. Breaking any one prevents it:

| Condition | Meaning | Break it by |
| --- | --- | --- |
| Mutual exclusion | A lock is held by one thread at a time | Lock-free structures (rarely practical) |
| Hold and wait | A thread holds one lock while waiting for another | Acquire all needed locks together: `std::scoped_lock(a, b)` |
| No preemption | A held lock can't be taken away | `try_lock`; on failure release everything held and retry |
| Circular wait | A cycle of waiting threads | A global lock order |

The two standard fixes for `transfer`:

```cpp
// Fix 1: global order. Always lock the lower account ID first.
Account& first  = from.id < to.id ? from : to;
Account& second = from.id < to.id ? to : from;
std::lock_guard<std::mutex> a(first.mu), b(second.mu);

// Fix 2: let the library take both without deadlock.
std::scoped_lock lk(from.mu, to.mu);
```

With a global order, both threads lock `X` first; one of them waits at step 1 and no cycle can form. `std::scoped_lock` uses a deadlock-avoidance algorithm: it locks one mutex, `try_lock`s the rest, and if any fails it releases everything and retries in a different order, so it never holds one lock while blocking on another.

### Diagnosing a Hung Process

A deadlocked process uses no CPU and every relevant thread sits in a lock call. Dump every thread's stack:

```console
(gdb) thread apply all bt
Thread 3 (LWP 4245):
#0  futex_wait () at futex.c:146
#1  __pthread_mutex_lock (mutex=0x55d0c2a0e2c0 <X.mu>)
#2  transfer (from=..., to=...) at bank.cpp:12
Thread 2 (LWP 4244):
#0  futex_wait () at futex.c:146
#1  __pthread_mutex_lock (mutex=0x55d0c2a0e300 <Y.mu>)
#2  transfer (from=..., to=...) at bank.cpp:12
```

Each thread waits on the mutex the other holds. LLDB's equivalent is `bt all`.

---

## 5. Livelock, Starvation, and Priority Inversion

Deadlocked threads are stuck. These three failures keep threads moving, or keep the wrong ones waiting:

| Failure | What happens | Fix |
| --- | --- | --- |
| **Livelock** | Threads stay busy reacting to each other without progress, like two `try_lock` loops that both release and retry in perfect lockstep | Randomized back-off, so retries stop colliding |
| **Starvation** | One thread never gets the lock because others keep winning the race for it | Fair (FIFO) locks: every waiter eventually gets a turn, at a throughput cost |
| **Priority inversion** | A high-priority thread waits for a lock held by a low-priority one, which a medium-priority thread keeps preempting | Priority inheritance |

Fair locks cost throughput because handing the lock to the oldest waiter forces a wakeup and a context switch on every release, while an unfair lock lets a thread that is already running grab it immediately.

### Mars Pathfinder, 1997

The lander's software had three relevant tasks sharing one CPU:

| Time | Low priority: weather data | Medium priority: communications | High priority: bus management |
| --- | --- | --- | --- |
| t0 | Takes the bus mutex | | |
| t1 | | | Wakes, wants the bus mutex, blocks |
| t2 | Preempted | Wakes and runs (outranks low) | Still waiting |
| t3 | Still preempted | Keeps running | Still waiting |
| t4 | | | Misses its deadline; watchdog resets the lander |

The high-priority task effectively ran at the lowest priority, because the only thread that could release its lock couldn't get the CPU. **Priority inheritance** fixes it: while a thread holds a lock that a higher-priority thread waits on, it temporarily runs at the waiter's priority. Low then outranks medium, finishes its critical section, and releases the lock. Engineers turned on priority inheritance for that mutex by uploading a patch to the lander on Mars.

---

## 6. Choosing a Lock

```mermaid
flowchart TB
    q1{"Critical section only a few instructions, holder never preempted?"}
    q1 -- "yes" --> spin["Spinlock (mostly kernel code)"]
    q1 -- "no" --> q2{"Reads vastly outnumber writes, and critical sections are long?"}
    q2 -- "yes" --> rw["Reader-writer lock, writer-preferring"]
    q2 -- "no" --> q3{"One hot structure contended by many cores?"}
    q3 -- "yes" --> shard["Shard: N partitions, one mutex each"]
    q3 -- "no" --> mutex["Plain futex-based std::mutex"]
    mutex --> multi{"Need two or more locks at once?"}
    shard --> multi
    rw --> multi
    multi -- "yes" --> order["Global lock order or std::scoped_lock"]
```

A plain mutex is the default because its uncontended cost is a single atomic instruction. Contention is the real cost, so the fixes for slow locking reduce sharing (sharding, shorter critical sections) before they reach for cleverer locks. Taking more than one lock always needs a global order or `std::scoped_lock`.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "Locks" (spinning vs. sleeping, futexes), "Common Concurrency Problems."
- *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): §3.2.4–3.2.6 (deadlock and how to avoid it, `std::unique_lock`), §3.3.2 (reader-writer mutexes).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §30.1 (mutexes, mutex deadlocks).
- Ulrich Drepper, ["Futexes Are Tricky"](https://www.akkadia.org/drepper/futex.pdf).
- Mike Jones, ["What Really Happened on Mars?"](https://www.cs.cornell.edu/courses/cs614/1999sp/papers/pathfinder.html).

---

## Q&A

<!-- id: os-sync-spin-vs-block -->
<details>
<summary>Why do spinlocks backfire when the lock holder is slow or descheduled?</summary>

Waiters burn an entire CPU core looping instead of yielding to the kernel.
</details>

<!-- id: os-sync-futex p1 -->
<details>
<summary>How does a Linux futex acquire an uncontended mutex in ~20 ns?</summary>

A single user-space atomic compare-and-swap takes the lock with zero syscalls.
</details>

<!-- id: os-sync-futex-contended p1 -->
<details>
<summary>What happens on a futex-based mutex when a second thread finds the lock already held?</summary>

The waiter sleeps via `futex(FUTEX_WAIT)`, and the unlocker calls `futex(FUTEX_WAKE)` only if waiters exist.
</details>

<!-- id: os-sync-futex-expected-value p2 -->
<details>
<summary>Why does <code>FUTEX_WAIT</code> take the lock word's expected value?</summary>

If the lock changed before the syscall, the kernel returns instead of sleeping forever.
</details>

<!-- id: os-sync-adaptive-mutex p2 -->
<details>
<summary>How does an adaptive mutex differ from glibc's default <code>std::mutex</code> under contention?</summary>

Adaptive mutexes spin briefly before sleeping; glibc's default `std::mutex` sleeps immediately on contention.
</details>

<!-- id: os-sync-rwlock p1 -->
<details>
<summary>Under what workload does a <code>std::shared_mutex</code> actually beat a plain mutex?</summary>

Strongly read-dominated workloads with long critical sections; otherwise its bookkeeping overhead loses.
</details>

<!-- id: os-sync-rwlock-pingpong p1 -->
<details>
<summary>Why can a reader-writer lock scale poorly even with 100% read-only traffic?</summary>

Every reader mutates the lock's shared counter, causing cache-line ping-pong across cores.
</details>

<!-- id: os-sync-rwlock-writer-starvation p1 -->
<details>
<summary>Overlapping readers keep arriving on a reader-preferring rwlock. What happens to a waiting writer?</summary>

It starves: the reader count never reaches zero.
</details>

<!-- id: os-sync-sharding -->
<details>
<summary>How does lock sharding scale a shared cache across 16 cores?</summary>

Hash keys across N independent partitions with separate locks so threads rarely contend.
</details>

<!-- id: os-dead-coffman -->
<details>
<summary>Name the four Coffman conditions required simultaneously for deadlock.</summary>

Mutual exclusion, hold and wait, no preemption, and circular wait.
</details>

<!-- id: os-dead-lock-order -->
<details>
<summary>Which Coffman condition does enforcing a global lock order eliminate?</summary>

Circular wait—if every thread locks in ascending order, no wait cycle can form.
</details>

<!-- id: os-dead-scoped-lock p1 -->
<details>
<summary>Which Coffman condition does <code>std::scoped_lock(a, b)</code> prevent across threads locking in opposite order?</summary>

Hold and wait, using deadlock avoidance to acquire both locks without circular blocking.
</details>

<!-- id: os-dead-try-lock-coffman p2 -->
<details>
<summary>Which Coffman condition does releasing held locks after a failed <code>try_lock()</code> break?</summary>

No preemption—threads voluntarily yield locks instead of waiting indefinitely.
</details>

<!-- id: os-dead-diagnose p1 -->
<details>
<summary>How do you confirm a hung process is deadlocked in GDB or LLDB?</summary>

Dump all thread stacks (`thread apply all bt` / `bt all`) and trace the lock-wait cycle.
</details>

<!-- id: os-dead-livelock -->
<details>
<summary>How does livelock differ from deadlock?</summary>

Threads stay active reacting to each other (e.g., lockstep retries) yet make zero forward progress.
</details>

<!-- id: os-dead-livelock-fix p1 -->
<details>
<summary>How do you break lockstep retries in a <code>try_lock</code> livelock?</summary>

Add randomized back-off delays so threads stop retrying simultaneously.
</details>

<!-- id: os-dead-starvation p1 -->
<details>
<summary>What trade-off do fair FIFO locks make to eliminate thread starvation?</summary>

They guarantee every waiter eventually acquires the lock at the cost of lower throughput.
</details>

<!-- id: os-dead-priority-inversion p1 -->
<details>
<summary>How can a medium-priority thread delay a high-priority thread during priority inversion?</summary>

It preempts the low-priority thread holding the lock the high-priority thread is waiting on.
</details>

<!-- id: os-dead-priority-inheritance p1 -->
<details>
<summary>How does priority inheritance fix priority inversion?</summary>

Temporarily boosts the lock holder's priority to match its highest-priority waiting thread.
</details>

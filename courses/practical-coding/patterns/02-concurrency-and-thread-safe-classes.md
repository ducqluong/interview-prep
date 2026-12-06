# Concurrency and Thread-Safe Classes

"Now make it thread-safe" is the most common Part 2 in machine-coding interviews. The tension: one big lock is easy and correct-looking but serializes everything and invites deadlocks through callbacks, while fine-grained locking is fast but easy to get subtly wrong.

## 1. When You Spot This Pattern

- "Multiple threads will call this concurrently."
- A background worker (expiry sweeper, scheduler, flusher) touches the same data as callers.
- Listeners or callbacks registered by users.
- A blocking operation: "wait until an item is available," "acquire with a timeout."

## 2. V1: A Coarse Lock, and the Bugs It Still Has

```cpp
class Cache {
public:
    bool contains(const std::string& k) {
        std::lock_guard<std::mutex> g(mu_);
        return map_.count(k) > 0;
    }
    std::string get(const std::string& k) {
        std::lock_guard<std::mutex> g(mu_);
        return map_.at(k);                       // throws if absent
    }
    void put(const std::string& k, std::string v) {
        std::lock_guard<std::mutex> g(mu_);
        map_[k] = std::move(v);
        for (auto& cb : listeners_) cb(k);       // user callback, lock held
    }
    void on_put(std::function<void(const std::string&)> cb) {
        std::lock_guard<std::mutex> g(mu_);
        listeners_.push_back(std::move(cb));
    }
private:
    std::mutex mu_;
    std::unordered_map<std::string, std::string> map_;
    std::vector<std::function<void(const std::string&)>> listeners_;
};
```

Every method locks, so no data race. Three bugs remain:

**Check-then-act across calls.** The caller writes `if (c.contains(k)) return c.get(k);`:

| Step | Thread A | Thread B |
| --- | --- | --- |
| 1 | `contains("x")` → true; lock released | |
| 2 | | `erase("x")` |
| 3 | `get("x")` → `std::out_of_range` | |

Each call was atomic; the pair wasn't.

**Callback under the lock.** A listener that calls `c.get(k)` inside its callback tries to lock `mu_`, which `put` already holds on the same thread. `std::mutex` isn't recursive, so the thread deadlocks with itself. A listener that does slow I/O instead blocks every other caller for its duration.

**Throughput.** Every operation on every key waits for one mutex; with 16 threads, they mostly wait.

## 3. Step-by-Step Evolution

### 3.1 Atomic Composite Operations

Give callers operations that do the whole job under one lock acquisition:

```cpp
std::optional<std::string> get(const std::string& k) {
    std::lock_guard<std::mutex> g(mu_);
    auto it = map_.find(k);
    if (it == map_.end()) return std::nullopt;
    return it->second;                           // copy out while locked
}

template <class F>
std::string get_or_compute(const std::string& k, F compute) {
    {
        std::lock_guard<std::mutex> g(mu_);
        if (auto it = map_.find(k); it != map_.end()) return it->second;
    }
    std::string v = compute(k);                  // slow work outside the lock
    std::lock_guard<std::mutex> g(mu_);
    auto [it, inserted] = map_.try_emplace(k, std::move(v));
    return it->second;                           // if another thread won, use its value
}
```

`get` returns a copy, not a reference: a reference into the map could dangle as soon as the lock is released and another thread erases or rehashes. `get_or_compute` runs the slow computation unlocked and uses `try_emplace`, so if two threads compute the same key, the first insert wins and both return the same value.

### 3.2 Copy Out, Then Call Out

Never invoke a callback while holding a lock. Copy what's needed, release, then call:

```cpp
void put(const std::string& k, std::string v) {
    std::vector<std::function<void(const std::string&)>> to_notify;
    {
        std::lock_guard<std::mutex> g(mu_);
        map_[k] = std::move(v);
        to_notify = listeners_;                  // snapshot
    }
    for (auto& cb : to_notify) cb(k);            // lock not held: callbacks may call back in
}
```

A listener can now call `get` safely, and a slow listener delays only the thread that called `put`. A listener might run once more just after being unregistered (it was in the snapshot); document that, or the unregister call can wait for in-flight notifications.

### 3.3 Waiting Correctly With Condition Variables

A blocking `pop` on a queue waits until an item exists:

```cpp
std::string pop() {
    std::unique_lock<std::mutex> lk(mu_);
    cv_.wait(lk, [&] { return !q_.empty() || closed_; });   // predicate loop
    if (q_.empty()) throw std::runtime_error("closed");
    std::string item = std::move(q_.front());
    q_.pop_front();
    return item;
}
```

The predicate form is equivalent to `while (!pred()) cv_.wait(lk);`. An `if` instead of `while` breaks: a waiting thread can wake **spuriously** (with no notify), or wake because of a notify after another consumer already took the item. The loop re-checks the condition under the lock every time. Checking the predicate before the first wait also prevents a **lost wakeup**: if the item was pushed before `pop` started waiting, the predicate sees it and doesn't wait at all.

### 3.4 Lock Striping

One mutex for all keys serializes unrelated work. Split the map into $N$ **shards**, each with its own mutex, chosen by key hash:

```cpp
class ShardedCache {
    struct Shard {
        std::mutex mu;
        std::unordered_map<std::string, std::string> map;
    };
    std::array<Shard, 16> shards_;
    Shard& shard_for(const std::string& k) { return shards_[std::hash<std::string>{}(k) % shards_.size()]; }
public:
    std::optional<std::string> get(const std::string& k) {
        Shard& s = shard_for(k);
        std::lock_guard<std::mutex> g(s.mu);
        if (auto it = s.map.find(k); it != s.map.end()) return it->second;
        return std::nullopt;
    }
};
```

Two threads now contend only when their keys land in the same shard (1 in 16). Operations that span shards ("size of the whole cache," "evict globally least recent") get harder; keep them approximate or lock shards in a fixed index order to avoid deadlock.

```mermaid
flowchart LR
    T1["Thread 1: key a"] --> S0["Shard 0: mutex + map"]
    T2["Thread 2: key b"] --> S5["Shard 5: mutex + map"]
    T3["Thread 3: key c"] --> S5
    S5 -.->|"snapshot listeners, unlock"| CB["Callbacks run unlocked"]
```

## 4. Decision Table: Choosing Between Approaches

| Need | Use | Watch out for |
| --- | --- | --- |
| Correctness first, low contention | One mutex around every public method | Callbacks and I/O under it |
| Read-mostly data | `std::shared_mutex` (many readers or one writer) | Writers starving under constant reads |
| Many threads, independent keys | Lock striping (16–64 shards) | Cross-shard operations |
| Block until a condition holds | `std::condition_variable` with a predicate | `if` instead of `while`; notifying without changing state under the lock |
| A single counter or flag | `std::atomic` | Combining two atomics into one decision (still a race) |

## 5. Hard Interviewer Follow-Ups

**"Why not return a reference from `get`?"** The reference points into the map's storage. After the lock is released, another thread's `erase` or a rehash during `insert` can free that storage, leaving the caller with a dangling reference. Return by value, or return a `shared_ptr` to an immutable value.

**"Two operations must lock two shards (move a key from one to another)."** Always lock the lower-numbered shard first, or use `std::scoped_lock(a.mu, b.mu)`, which acquires both without deadlocking. Locking in arbitrary order lets two moves in opposite directions deadlock.

**"How do you test this?"** Run many threads doing random operations for a few seconds, then check invariants. Build with ThreadSanitizer (`-fsanitize=thread`), which reports data races even when the test happens to pass.

**"When is `std::atomic` enough?"** For one independent value: a counter, a flag, a pointer swap. Two related values (a size and a map) need a lock, because a reader can see one updated and the other not.

**"What about `notify_one` vs. `notify_all`?"** `notify_one` when any single waiter can handle the change (one item pushed). `notify_all` when the change affects every waiter (shutdown, or a condition many waiters are checking for different reasons).

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #07 (scheduler: [breakdown](../problems/03-thread-safe-task-scheduler.md)), #08 (pub-sub: [breakdown](../problems/04-in-memory-pubsub-broker.md)), #02 (cache: [breakdown](../problems/08-lru-lfu-cache-engine.md)), #09 (connection pool), #17 (bug-squash drill).

## Further Reading

- Anthony Williams, *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): chapter 3 (§3.2 protecting shared data with mutexes), chapter 4 (§4.1 condition variables), chapter 6 (designing lock-based concurrent data structures), and chapter 9 (§9.1 thread pools).
- Scott Meyers, *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Item 16 (thread-safe `const` member functions), Item 37 (unjoinable `std::thread`s), Item 40 (`std::atomic` vs. `volatile`).
- [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines): section `CP` (Concurrency), and [Clang ThreadSanitizer](https://clang.llvm.org/docs/ThreadSanitizer.html).

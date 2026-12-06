# Thread-Safe Task Scheduler

Read after attempting [PRACTICE.md](../PRACTICE.md) #07. Patterns: [time, expiry, and scheduling](../patterns/04-time-expiry-and-scheduling.md), [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md).

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | `schedule_at(time, task)`: run a task at (or just after) a given time |
| 2 | Run tasks on a pool of worker threads; `cancel(id)`; tests must not sleep |
| 3 | Recurring tasks (`schedule_every`); graceful shutdown that finishes started work without deadlocking |

**Semantics to pin down:**

- A task due in the past runs as soon as possible.
- Tasks due at the same time may run in any order, possibly in parallel.
- `cancel` of a task that already ran (or doesn't exist) returns `false`; cancelling a recurring task stops future runs.
- A task that throws must not kill the scheduler.
- Shutdown: tasks already handed to a worker finish; tasks not yet due are dropped.

**Design driver.** The scheduler thread must sleep until exactly the next due time, wake early when an earlier task arrives, and never run user code while holding its lock, all while staying testable without real sleeping.

## 2. Domain Model and API

```cpp
class Scheduler {
public:
    using Clock = std::chrono::steady_clock;
    using Task = std::function<void()>;
    using TaskId = std::uint64_t;
    explicit Scheduler(size_t workers);
    TaskId schedule_at(Clock::time_point due, Task fn);
    TaskId schedule_every(Clock::time_point first, Clock::duration interval, Task fn);
    bool cancel(TaskId id);
    void shutdown();
};
```

## 3. V1: A Busy Loop

```cpp
void loop() {
    for (;;) {
        std::lock_guard<std::mutex> g(mu_);
        for (auto it = tasks_.begin(); it != tasks_.end();) {
            if (it->due <= Clock::now()) { it->fn(); it = tasks_.erase(it); }
            else ++it;
        }
    }                                       // spins at 100% CPU
}
```

| Problem | Effect |
| --- | --- |
| Spins continuously | One core at 100% doing nothing useful |
| Scans every task each pass | $O(n)$ per pass with a million pending tasks |
| Runs tasks under the lock | A task that calls `schedule_at` deadlocks (the same thread re-locks `mu_`); a slow task blocks all scheduling |
| One thread | A 5-second task delays every task due during those 5 seconds |
| Untestable | Tests must sleep in real time |

## 4. Part 2: A Heap, a Timed Wait, and Workers

### Next Due First: A Min-Heap

A **min-heap** ordered by due time answers "what's next?" in $O(1)$ and inserts or pops in $O(\log n)$. The scheduler only ever looks at the top.

### Sleep Until Due, Wake Early If Needed

The dispatcher thread waits on a condition variable with `wait_until(top.due)`. Three things can wake it, and the loop handles all three by re-reading the heap:

| Wakeup | Why | What the loop does |
| --- | --- | --- |
| The due time arrives | Normal case | Pop every due task |
| `schedule_at` adds a task earlier than the current top | That caller notifies | The new top is earlier; wait again until it |
| Spurious wakeup | Allowed by the standard | Nothing is due yet; wait again |

Only a task that becomes the new earliest needs a notify: a later task can't change when the dispatcher should wake.

### Hand Work to a Pool, Outside the Lock

The dispatcher doesn't run tasks; it moves due tasks onto a ready queue and notifies workers. Each worker pops one task, **releases the lock**, runs it, and relocks. A task can therefore call `schedule_at` or `cancel` itself without deadlocking, and a slow task occupies one worker, not the scheduler.

### Cancellation by Lazy Deletion

Removing an arbitrary entry from a binary heap is $O(n)$. Instead, tasks live in a map `id → Info`, and the heap holds only `(due, id)`. `cancel` erases the map entry; when the entry reaches the top of the heap, the dispatcher finds no matching task and skips it.

### Testable Without Sleeping

The dispatch decision, "which tasks are due at time `now`?", is a private function `collect_due(now)`. Constructing the scheduler with zero workers starts no threads; tests call `run_pending(now)` with fake times, which runs `collect_due` and executes the tasks inline. Threaded mode uses the same function with the real clock, so tests exercise the real logic. One short smoke test checks the threads themselves.

## 5. Part 3: Recurring Tasks and Graceful Shutdown

### Recurring Without Drift

When a recurring task is popped, the next run is pushed at `previous_due + interval`, not `now + interval`. Trace a 2-second interval when the dispatcher is 0.3 s late each time:

| Run | `now + interval` | `previous_due + interval` |
| --- | --- | --- |
| 1 | due 2.0, runs 2.3, next 4.3 | due 2.0, runs 2.3, next 4.0 |
| 2 | runs 4.6, next 6.6 | runs 4.3, next 6.0 |
| 3 | runs 6.9 | runs 6.3 |

The first drifts 0.3 s per run; the second stays on its grid. If the scheduler ever falls a long way behind, `collect_due` pops each missed occurrence in turn; prompts that prefer "skip missed runs" compute the next due time after `now` instead.

### Shutdown Without Deadlock

Shutdown sets `stopping_`, wakes everyone, and joins the threads:

1. The dispatcher sees `stopping_` and exits; future tasks are dropped.
2. Workers keep popping the ready queue until it's empty, then exit, so dispatched work completes.
3. `shutdown` joins the dispatcher and every worker.

Two deadlock traps: a task that calls `shutdown()` from inside a worker would join its own thread (it should signal instead, or `shutdown` can detect it's on a worker thread and skip joining itself); and a task that blocks forever prevents its worker from ever exiting (shutdown with a deadline then has to abandon it, which is why long tasks should check a cancellation flag).

```mermaid
flowchart LR
    API["schedule_at / schedule_every / cancel"] -->|"lock, push (due, id); notify if new earliest"| HEAP["Min-heap of (due, id) + map id to task"]
    D["Dispatcher: wait_until(top.due)"] --> HEAP
    D -->|"collect_due(now): skip cancelled, reschedule recurring"| READY["Ready queue"]
    READY --> W1["Worker 1: run unlocked"]
    READY --> W2["Worker 2: run unlocked"]
```

### Final Code

```cpp
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <mutex>
#include <optional>
#include <queue>
#include <stdexcept>
#include <thread>
#include <unordered_map>
#include <vector>

class Scheduler {
public:
    using Clock = std::chrono::steady_clock;
    using Task = std::function<void()>;
    using TaskId = std::uint64_t;

    // workers == 0: manual mode for tests; the caller drives time with run_pending(now).
    explicit Scheduler(size_t workers) {
        if (workers == 0) return;
        dispatcher_ = std::thread([this] { dispatch_loop(); });
        for (size_t i = 0; i < workers; ++i) workers_.emplace_back([this] { worker_loop(); });
    }
    ~Scheduler() { shutdown(); }

    TaskId schedule_at(Clock::time_point due, Task fn) {
        return add(due, std::move(fn), std::nullopt);
    }
    TaskId schedule_every(Clock::time_point first, Clock::duration interval, Task fn) {
        if (interval <= Clock::duration::zero()) throw std::invalid_argument("interval must be positive");
        return add(first, std::move(fn), interval);
    }

    bool cancel(TaskId id) {
        std::lock_guard<std::mutex> g(mu_);
        return tasks_.erase(id) > 0;                      // its heap entry is skipped later
    }

    void run_pending(Clock::time_point now) {             // manual mode only
        std::vector<Task> due;
        {
            std::lock_guard<std::mutex> g(mu_);
            due = collect_due(now);
        }
        for (auto& t : due) t();
    }

    void shutdown() {                                     // drains dispatched work, drops future work
        {
            std::lock_guard<std::mutex> g(mu_);
            if (stopping_) return;
            stopping_ = true;
        }
        timer_cv_.notify_all();
        work_cv_.notify_all();
        if (dispatcher_.joinable()) dispatcher_.join();
        for (auto& w : workers_) if (w.joinable()) w.join();
    }

private:
    struct Entry {
        Clock::time_point due;
        TaskId id;
        bool operator>(const Entry& o) const { return due > o.due; }
    };
    struct Info {
        Task fn;
        std::optional<Clock::duration> interval;
    };

    TaskId add(Clock::time_point due, Task fn, std::optional<Clock::duration> interval) {
        TaskId id;
        bool new_earliest;
        {
            std::lock_guard<std::mutex> g(mu_);
            id = next_id_++;
            tasks_.emplace(id, Info{std::move(fn), interval});
            new_earliest = heap_.empty() || due < heap_.top().due;
            heap_.push({due, id});
        }
        if (new_earliest) timer_cv_.notify_one();         // dispatcher may be sleeping past `due`
        return id;
    }

    // Caller holds mu_. Pops every due entry; recurring tasks reschedule from their due time.
    std::vector<Task> collect_due(Clock::time_point now) {
        std::vector<Task> due;
        while (!heap_.empty() && heap_.top().due <= now) {
            Entry e = heap_.top();
            heap_.pop();
            auto it = tasks_.find(e.id);
            if (it == tasks_.end()) continue;             // cancelled: lazy deletion
            due.push_back(it->second.fn);
            if (it->second.interval) heap_.push({e.due + *it->second.interval, e.id});
            else tasks_.erase(it);
        }
        return due;
    }

    void dispatch_loop() {
        std::unique_lock<std::mutex> lk(mu_);
        while (!stopping_) {
            if (heap_.empty()) { timer_cv_.wait(lk); continue; }
            Clock::time_point next = heap_.top().due;
            if (Clock::now() < next) { timer_cv_.wait_until(lk, next); continue; }   // recheck on any wakeup
            for (auto& t : collect_due(Clock::now())) ready_.push(std::move(t));
            work_cv_.notify_all();
        }
    }

    void worker_loop() {
        std::unique_lock<std::mutex> lk(mu_);
        for (;;) {
            work_cv_.wait(lk, [&] { return stopping_ || !ready_.empty(); });
            if (ready_.empty()) return;                   // stopping, and nothing left to drain
            Task t = std::move(ready_.front());
            ready_.pop();
            lk.unlock();                                  // never run user code under the lock
            try { t(); } catch (...) { /* log; one failing task must not kill the worker */ }
            lk.lock();
        }
    }

    std::mutex mu_;
    std::condition_variable timer_cv_, work_cv_;
    std::priority_queue<Entry, std::vector<Entry>, std::greater<>> heap_;
    std::unordered_map<TaskId, Info> tasks_;
    std::queue<Task> ready_;
    TaskId next_id_ = 1;
    bool stopping_ = false;
    std::thread dispatcher_;
    std::vector<std::thread> workers_;
};
```

### Tests

```cpp
using namespace std::chrono_literals;
using C = Scheduler::Clock;

// Deterministic: manual mode with fake times
Scheduler s(0);
C::time_point t0{};
std::vector<std::string> log;
s.schedule_at(t0 + 5s, [&] { log.push_back("a"); });
auto b = s.schedule_at(t0 + 3s, [&] { log.push_back("b"); });
auto tick = s.schedule_every(t0 + 2s, 2s, [&] { log.push_back("tick"); });
s.run_pending(t0 + 1s);
assert(log.empty());
s.run_pending(t0 + 3s);
assert((log == std::vector<std::string>{"tick", "b"}));
assert(!s.cancel(b));                                  // already ran
s.run_pending(t0 + 6s);                                // tick at 4, a at 5, tick at 6
assert((log == std::vector<std::string>{"tick", "b", "tick", "a", "tick"}));
assert(s.cancel(tick));
s.run_pending(t0 + 100s);
assert(log.size() == 5);

// Smoke test with real threads
std::atomic<int> ran{0};
{
    Scheduler live(2);
    auto now = C::now();
    live.schedule_at(now + 10ms, [&] { ++ran; });
    live.schedule_at(now + 20ms, [&] { ++ran; });
    auto never = live.schedule_at(now + 30ms, [&] { ran += 100; });
    live.cancel(never);
    std::this_thread::sleep_for(100ms);
}                                                      // destructor shuts down and joins
assert(ran == 2);
```

Built with `-fsanitize=thread`, the threaded test also checks for data races.

## 6. Complexity and Edge Cases

| Operation | Time |
| --- | --- |
| `schedule_at`, `schedule_every` | $O(\log n)$ |
| `cancel` | $O(1)$; the heap entry is discarded later in $O(\log n)$ |
| Dispatch of $k$ due tasks | $O(k \log n)$ |

Edge cases to test aloud: a task scheduled in the past; two tasks with the same due time; cancelling a recurring task from inside its own run; a task that throws; destroying the scheduler with tasks still pending.

## 7. What Interviewers Probe Next

**"Cancelled tasks pile up in the heap."** Lazy deletion leaves dead entries until they reach the top. If cancellation is very common, rebuild the heap when dead entries exceed half its size.

**"A million timers per second."** Replace the heap with a hashed timing wheel: buckets of fixed tick width, $O(1)$ insert and expiry, at the cost of tick-sized precision.

**"Return results to the caller."** Return a `std::future<T>` from a `std::packaged_task` wrapped in the `Task`; cancellation then also needs to fulfill the future with an error.

**"Limit concurrency per task type."** Give each type its own semaphore or ready queue, so a burst of slow reports can't occupy every worker.

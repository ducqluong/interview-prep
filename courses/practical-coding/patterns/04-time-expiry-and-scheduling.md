# Time, Expiry, and Scheduling

TTLs, delayed jobs, timeouts, rate-limit windows, and hold expiries all depend on time. The tension: reading the system clock inside business logic is the shortest code to write and makes every time-dependent behavior untestable except by sleeping, while expiring things correctly at scale needs the right structure for "what's due next."

## 1. When You Spot This Pattern

- "Keys expire after a TTL," "holds expire after 10 minutes," "sessions time out."
- "Run this task in 5 seconds," "every minute," "retry with backoff."
- Windows of time: rate limits per minute, metrics per hour.
- The interviewer asks "how would you test that it expires?"

## 2. V1: The Clock Inside the Logic, and Exactly Where It Breaks

```cpp
class TtlCache {
public:
    void put(const std::string& k, std::string v, std::chrono::seconds ttl) {
        map_[k] = {std::move(v), std::chrono::steady_clock::now() + ttl};
    }
    std::optional<std::string> get(const std::string& k) {
        auto it = map_.find(k);
        if (it == map_.end()) return std::nullopt;
        if (std::chrono::steady_clock::now() >= it->second.expires) { map_.erase(it); return std::nullopt; }
        return it->second.value;
    }
private:
    struct Entry { std::string value; std::chrono::steady_clock::time_point expires; };
    std::unordered_map<std::string, Entry> map_;
};
```

The test for expiry:

```cpp
cache.put("k", "v", std::chrono::seconds(2));
std::this_thread::sleep_for(std::chrono::seconds(2));     // test takes 2 s
EXPECT_FALSE(cache.get("k").has_value());                  // flaky near the boundary
```

| Problem | Effect |
| --- | --- |
| Tests sleep in real time | A suite with 200 such tests takes minutes |
| Boundary is timing-dependent | Under a loaded CI machine, the check at "exactly 2 s" passes or fails at random |
| A one-hour TTL can't be tested at all | Nobody waits an hour |
| Expired keys never read stay forever | Memory grows without bound |

## 3. Step-by-Step Evolution

### 3.1 Inject the Clock

Make "now" a dependency, passed in at construction:

```cpp
using Clock = std::function<std::chrono::steady_clock::time_point()>;

class TtlCache {
public:
    explicit TtlCache(Clock now = std::chrono::steady_clock::now) : now_(std::move(now)) {}
    // put/get call now_() instead of steady_clock::now()
private:
    Clock now_;
    // ...
};

// Test: a fake clock the test controls
struct FakeClock {
    std::chrono::steady_clock::time_point t{};
    void advance(std::chrono::seconds s) { t += s; }
};
FakeClock fake;
TtlCache cache([&] { return fake.t; });
cache.put("k", "v", std::chrono::seconds(3600));
fake.advance(std::chrono::seconds(3599)); EXPECT_TRUE(cache.get("k"));
fake.advance(std::chrono::seconds(1));    EXPECT_FALSE(cache.get("k"));
```

A one-hour expiry is tested in microseconds, exactly at the boundary, every time. Production passes the real clock by default.

Use a **monotonic** clock (`steady_clock`, `time.monotonic()`) for durations and expiry: the wall clock (`system_clock`, `time.time()`) can jump backward or forward when the system time is adjusted, which would expire everything early or never.

### 3.2 Choose How Expired Items Leave

| Strategy | How | Correct reads? | Memory bounded? |
| --- | --- | --- | --- |
| **Lazy expiry** | Check `expires <= now` on every read; erase if expired | Yes | No: never-read keys stay |
| **Active sweeper** | A background thread periodically scans and erases expired entries | Yes, if reads also check | Yes, up to the sweep interval |
| **Expiry index** | A min-heap or ordered map from expiry time to key; pop due entries | Yes | Yes, with O(log n) per removal |

Combine them: reads always check expiry (so correctness never depends on the sweeper's timing), and something removes unread expired keys. Full scans are $O(n)$ per sweep; for large caches, either sample (check 20 random keys per tick and repeat while many are expired, which is Redis's approach) or keep an expiry index.

### 3.3 Run Things When They're Due: Heaps and Timing Wheels

For delayed jobs, the question is "what's due next, and when?" A **min-heap** ordered by due time answers it in $O(1)$ (peek) with $O(\log n)$ insert and pop. A scheduler thread sleeps until the earliest due time, not in a busy loop:

```cpp
std::unique_lock<std::mutex> lk(mu_);
while (!stopping_) {
    if (heap_.empty()) { cv_.wait(lk); continue; }
    auto due = heap_.top().due;
    if (cv_.wait_until(lk, due) == std::cv_status::timeout || now_() >= due) {
        // pop and run every task with due <= now
    }
    // otherwise woken early: a new, earlier task may have been pushed; loop and recheck
}
```

Adding a task that's due sooner than the current top calls `cv_.notify_one()`, so the sleeping thread wakes and re-reads the top.

At very high volumes of timers (millions of connection timeouts), a **hashed timing wheel** replaces the heap: an array of, say, 512 buckets, each one tick (10 ms) wide; a timer due in $d$ ticks goes into bucket `(current + d) % 512`; each tick processes one bucket. Insert and expire are $O(1)$; timers further away than one revolution carry a "rounds remaining" count. The trade is precision (one tick) for constant-time operations.

```mermaid
flowchart LR
    API["put / schedule"] --> IDX["Expiry index: min-heap of (due, key)"]
    API --> MAP["Main map"]
    CLK["Injected clock"] --> W["Scheduler thread: wait_until(top.due)"]
    W -->|"pop due entries"| IDX
    W -->|"erase or run"| MAP
    GET["get: check expires <= now"] --> MAP
```

## 4. Decision Table: Choosing Between Approaches

| Situation | Use | Avoid |
| --- | --- | --- |
| Any time-dependent logic | Injected clock; monotonic for durations | `now()` called inside logic; wall clock for TTLs |
| Few keys, read often | Lazy expiry alone | A background thread you don't need |
| Many keys, some never read | Lazy expiry + sweeper or expiry index | Lazy expiry alone (unbounded memory) |
| Delayed jobs, thousands to millions | Min-heap + `wait_until` | Polling every 10 ms |
| Millions of short timers | Hashed timing wheel | A heap with log-n churn per timer |
| Recurring jobs | Reschedule `next_due = previous_due + interval` after each run | `now + interval` (drifts) |

## 5. Hard Interviewer Follow-Ups

**"Why `previous_due + interval` instead of `now + interval` for recurring tasks?"** A task due at 10:00:00 that runs at 10:00:00.3 and reschedules at `now + 60 s` drifts 0.3 s later every run. Scheduling from the previous due time keeps it on the grid. If the scheduler fell far behind, skip missed runs rather than firing them back to back.

**"How do you cancel a scheduled task?"** Removing an arbitrary element from a heap is expensive, so mark the task cancelled (by handle) and have the scheduler discard cancelled tasks when they reach the top: **lazy deletion**.

**"The sweeper and readers race."** Both run under the map's lock, so the only question is who removes an entry first; reads check expiry regardless, so a stale entry is never returned.

**"How do you test the scheduler thread?"** Inject the clock and a way to wake the thread; in the test, advance the fake clock and notify, then assert which tasks ran. Avoid assertions that depend on real thread timing.

**"Wall clock or monotonic for 'run at 09:00 every day'?"** Calendar schedules are wall-clock concepts (and must handle time zones and DST); compute the next wall-clock occurrence, convert it to a duration from now, and wait on the monotonic clock for that duration.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #07 (scheduler: [breakdown](../problems/03-thread-safe-task-scheduler.md)), #01 (KV store TTL: [breakdown](../problems/01-in-memory-kv-transactions.md)), #04 (rate limiter: [breakdown](../problems/05-rate-limiter-library.md)), #02 (cache TTL: [breakdown](../problems/08-lru-lfu-cache-engine.md)).

## Further Reading

- Anthony Williams, *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): §4.3 (waiting with a time limit) and Appendix D.1 (`<chrono>`).
- Winters, Manshreck, and Wright, [*Software Engineering at Google*](https://abseil.io/resources/swe-book): chapters 12–13 (unit testing, test doubles, fakes over mocks).
- [Abseil Tips of the Week](https://abseil.io/tips/) (injected clocks and time-boundary idioms) and [GoogleTest Primer](https://google.github.io/googletest/primer.html).

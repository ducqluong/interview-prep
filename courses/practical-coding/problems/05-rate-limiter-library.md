# Rate Limiter Library

Read after attempting [PRACTICE.md](../PRACTICE.md) #04. Patterns: [extensibility](../patterns/03-extensibility-and-pragmatic-patterns.md), [time and expiry](../patterns/04-time-expiry-and-scheduling.md), [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md).

This is the in-process library version: one server deciding `allow(key)` for its own callers. The distributed version, shared across a fleet of gateways, is a system-design question with different answers.

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | `allow(key)`: at most N requests per key per minute |
| 2 | Support several algorithms (token bucket, sliding window) chosen per limiter, without changing callers; tests must not sleep |
| 3 | Called from many threads; memory must stay bounded with millions of distinct keys |

**Semantics to pin down:**

- Keys are independent: one user hitting the limit doesn't affect another.
- A rejected request doesn't consume quota.
- Bursts: is "100 per minute" allowed to arrive in the first second? (Token bucket says yes up to a burst size; fixed windows say yes, accidentally, twice over at the boundary.)

**Design driver.** The decision logic varies by algorithm while the per-key bookkeeping (lookup, locking, eviction) doesn't, so the two must be separated; time must be injectable for tests.

## 2. Domain Model and API

```cpp
class Algorithm {                                   // one instance = one key's state
public:
    virtual ~Algorithm() = default;
    virtual bool try_acquire(TimePoint now) = 0;
};

class RateLimiter {
public:
    using Factory = std::function<std::unique_ptr<Algorithm>()>;
    RateLimiter(Factory make, Clock now, size_t shards = 16, size_t max_keys_per_shard = 100'000);
    bool allow(const std::string& key);
};
```

The strategy here is a small class rather than a bare function because each key's algorithm owns state (tokens, counters) that persists between calls.

## 3. V1: A Hard-Coded Fixed Window

```cpp
class RateLimiter {
public:
    explicit RateLimiter(int per_minute) : limit_(per_minute) {}
    bool allow(const std::string& key) {
        auto minute = std::chrono::duration_cast<std::chrono::minutes>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
        auto& [window, count] = counters_[key];
        if (window != minute) { window = minute; count = 0; }
        if (count >= limit_) return false;
        ++count;
        return true;
    }
private:
    int limit_;
    std::unordered_map<std::string, std::pair<long long, int>> counters_;
};
```

Correct for the basic requirement, and then:

| Problem | Trace |
| --- | --- |
| Boundary burst | Limit 100/min: 100 requests at 0:59, 100 more at 1:00. Each window sees 100; 200 passed in one second |
| Clock inside the logic | Testing a reset means waiting for a real minute boundary |
| Algorithm baked in | A token bucket means rewriting `allow` and every test |
| Not thread-safe | Two threads updating the same counter race |
| Memory | Every key ever seen stays in `counters_` forever |

## 4. Part 2: Algorithms as Strategies, Time Injected

### Separate "Which Key" From "What Rule"

`RateLimiter` keeps doing what every algorithm needs (find the key's state, create it on first use) and delegates the decision to an `Algorithm` object created by a factory. Adding an algorithm adds one class; callers and the limiter don't change. Every algorithm receives `now` as an argument, so its logic is a pure function of its state and time, and the limiter gets `now` from an injected clock.

### Token Bucket

A bucket holds up to $B$ tokens, refilled at $r$ per second; each request takes one. Refill is computed lazily from the time since the last call:

$$\text{tokens} = \min\left(B,\ \text{tokens} + (\text{now} - \text{last}) \times r\right)$$

Trace with $B = 3$, $r = 1$/s:

| Time | Before | Decision | After |
| --- | --- | --- | --- |
| 0.0 s | 3 | allow, allow, allow | 0 |
| 0.0 s | 0 | **reject** | 0 |
| 1.0 s | 0 + 1 = 1 | allow | 0 |
| 1.0 s | 0 | **reject** | 0 |

Bursts up to $B$ are allowed, and the long-run rate is exactly $r$.

### Sliding Window Counter

Fixed windows overcount at boundaries; storing every timestamp (a sliding log) is exact but costs memory per request. The **sliding window counter** keeps two counts, for the current and previous fixed windows, and weights the previous one by how much of it still falls inside the last window:

$$\text{estimate} = \text{prev} \times \left(1 - \frac{\text{elapsed in current window}}{\text{window}}\right) + \text{curr}$$

Trace with a limit of 4 per 60 s:

| Time | prev | curr | Estimate before | Decision |
| --- | --- | --- | --- | --- |
| 0–1 s | 0 | 0 → 4 | 0, 1, 2, 3 | allow ×4 |
| 1 s | 0 | 4 | 4 | **reject** |
| 75 s (15 s into the next window) | 4 | 0 | $4 \times 0.75 + 0 = 3$ | allow (3 + 1 ≤ 4) |
| 75 s | 4 | 1 | $3 + 1 = 4$ | **reject** |

The boundary burst disappears: at 60 s, the previous window still counts almost fully.

## 5. Part 3: Many Threads, Bounded Memory

### Shard the Lock

One mutex around the whole limiter makes every request from every thread wait on one lock. Split keys into **shards** by hash, each with its own mutex and map; two requests contend only when their keys land in the same shard. Each key's algorithm state is touched only under its shard's lock, so the algorithm classes need no locking of their own.

The shards live in a `std::vector<Shard>` constructed once at the right size. A `std::mutex` can't be moved, so the vector must never grow; sizing it in the constructor and never resizing makes that safe.

### Evict Idle Keys

Every distinct key (an IP, an API key) creates state, and millions of one-time keys would grow memory forever. Each shard keeps its keys in a doubly linked list ordered by last use (an **LRU** list); a key's map entry stores an iterator to its list node, so moving it to the front on each use is an $O(1)$ `splice`. When a shard reaches its key cap, the least recently used key is evicted.

Eviction forgets state, which matters for correctness: an evicted key starts again with a full bucket. That's harmless for a key idle longer than the time a bucket takes to refill completely ($B / r$), since its bucket would be full anyway. Choose the cap so ordinary eviction only removes keys idle that long, or evict by idle time instead of by count.

```mermaid
flowchart LR
    CALL["allow(key)"] --> H["hash(key) % shards"]
    H --> S1["Shard: mutex + map + LRU list"]
    S1 -->|"first use: factory creates state; full shard: evict LRU"| A["Algorithm instance for this key"]
    A -->|"try_acquire(now from injected clock)"| R["allow / reject"]
    TB["TokenBucket"] -.->|"implements"| A
    SW["SlidingWindowCounter"] -.->|"implements"| A
```

### Final Code

```cpp
#include <algorithm>
#include <chrono>
#include <functional>
#include <list>
#include <memory>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

using TimePoint = std::chrono::steady_clock::time_point;
using Clock = std::function<TimePoint()>;

// Strategy: one instance holds one key's state.
class Algorithm {
public:
    virtual ~Algorithm() = default;
    virtual bool try_acquire(TimePoint now) = 0;
};

class TokenBucket : public Algorithm {
public:
    TokenBucket(double capacity, double per_second) : cap_(capacity), rate_(per_second), tokens_(capacity) {}
    bool try_acquire(TimePoint now) override {
        if (started_) {
            double elapsed = std::chrono::duration<double>(now - last_).count();
            tokens_ = std::min(cap_, tokens_ + elapsed * rate_);   // lazy refill
        }
        started_ = true;
        last_ = now;
        if (tokens_ < 1.0) return false;
        tokens_ -= 1.0;
        return true;
    }
private:
    double cap_, rate_, tokens_;
    TimePoint last_{};
    bool started_ = false;
};

class SlidingWindowCounter : public Algorithm {
public:
    SlidingWindowCounter(int limit, std::chrono::milliseconds window) : limit_(limit), window_(window) {}
    bool try_acquire(TimePoint now) override {
        long long idx = now.time_since_epoch() / window_;           // which fixed window we're in
        if (idx != idx_) {
            prev_ = (idx == idx_ + 1) ? curr_ : 0;                   // older windows no longer overlap
            curr_ = 0;
            idx_ = idx;
        }
        auto into = now.time_since_epoch() - idx * window_;
        double weight = 1.0 - std::chrono::duration<double>(into) / window_;
        if (prev_ * weight + curr_ + 1 > limit_) return false;
        ++curr_;
        return true;
    }
private:
    int limit_;
    std::chrono::milliseconds window_;
    long long idx_ = -2;                                             // no window seen yet
    int prev_ = 0, curr_ = 0;
};

class RateLimiter {
public:
    using Factory = std::function<std::unique_ptr<Algorithm>()>;

    RateLimiter(Factory make, Clock now, size_t shards = 16, size_t max_keys_per_shard = 100'000)
        : make_(std::move(make)), now_(std::move(now)), shards_(shards), max_keys_(max_keys_per_shard) {}

    bool allow(const std::string& key) {
        Shard& s = shards_[std::hash<std::string>{}(key) % shards_.size()];
        std::lock_guard<std::mutex> g(s.mu);                         // contention only within one shard
        auto it = s.map.find(key);
        if (it == s.map.end()) {
            if (s.map.size() >= max_keys_) {                         // evict the least recently used key
                s.map.erase(s.lru.back());
                s.lru.pop_back();
            }
            s.lru.push_front(key);
            it = s.map.emplace(key, Slot{make_(), s.lru.begin()}).first;
        } else {
            s.lru.splice(s.lru.begin(), s.lru, it->second.lru_pos);  // mark most recently used, O(1)
        }
        return it->second.algo->try_acquire(now_());
    }

    size_t tracked_keys() {
        size_t n = 0;
        for (auto& s : shards_) { std::lock_guard<std::mutex> g(s.mu); n += s.map.size(); }
        return n;
    }

private:
    struct Slot {
        std::unique_ptr<Algorithm> algo;
        std::list<std::string>::iterator lru_pos;
    };
    struct Shard {
        std::mutex mu;
        std::list<std::string> lru;                                  // front = most recently used
        std::unordered_map<std::string, Slot> map;
    };

    Factory make_;
    Clock now_;
    std::vector<Shard> shards_;                                      // sized once; never resized
    size_t max_keys_;
};
```

### Tests

```cpp
using namespace std::chrono_literals;
TimePoint t{};
Clock fake = [&] { return t; };

// Token bucket: burst of 3, then 1 per second
RateLimiter tb([] { return std::make_unique<TokenBucket>(3, 1.0); }, fake);
assert(tb.allow("u1") && tb.allow("u1") && tb.allow("u1"));
assert(!tb.allow("u1"));
assert(tb.allow("u2"));                                // keys are independent
t += 1s;
assert(tb.allow("u1") && !tb.allow("u1"));

// Sliding window counter: 4 per minute, with the previous window weighted
t = TimePoint{};
RateLimiter sw([] { return std::make_unique<SlidingWindowCounter>(4, 60s); }, fake);
for (int i = 0; i < 4; ++i) assert(sw.allow("k"));
assert(!sw.allow("k"));
t += 75s;                                              // 15 s into the next window: 4 * 0.75 = 3 counted
assert(sw.allow("k"));                                 // 3 + 0 + 1 <= 4
assert(!sw.allow("k"));                                // 3 + 1 + 1 > 4

// Memory bound: one shard holding at most 2 keys
RateLimiter small([] { return std::make_unique<TokenBucket>(1, 1.0); }, fake, 1, 2);
small.allow("a"); small.allow("b"); small.allow("c");  // "a" evicted
assert(small.tracked_keys() == 2);
```

## 6. Complexity and Edge Cases

| Operation | Time | Memory |
| --- | --- | --- |
| `allow` | $O(1)$ average: hash, map lookup, list splice, constant-time algorithm | — |
| Token bucket state | — | 2 doubles + timestamp per key |
| Sliding window state | — | Window index + 2 counters per key |
| Limiter total | — | $O(\text{shards} \times \text{max keys per shard})$ |

Edge cases to say aloud: the very first request for a key (bucket starts full); a request exactly at a window boundary; a clock that returns the same time twice (no refill, no crash); limit 0 (always reject); a negative elapsed time from a non-monotonic clock (use `steady_clock`, never the wall clock).

## 7. What Interviewers Probe Next

**"Different limits per endpoint or tier."** A rule table from `(endpoint, tier)` to a factory; the limiter's key becomes `user:endpoint`, and each rule's factory builds the right algorithm.

**"Return how long to wait."** Extend `try_acquire` to return the time until the next token (token bucket: $(1 - \text{tokens}) / r$), and surface it as a `Retry-After` header.

**"Share limits across servers."** That's the distributed rate limiter: state moves to a shared store, and the read-modify-write must become atomic there (a server-side script), with the race, latency, and failure trade-offs of a system-design problem.

**"Why not `std::atomic` instead of locks?"** A token bucket updates two values (tokens and the timestamp) together; two atomics updated separately can be observed half-updated. A compare-and-swap loop over a packed state works, but a short per-shard lock is simpler and fast enough.

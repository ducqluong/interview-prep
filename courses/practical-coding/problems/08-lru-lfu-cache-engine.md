# LRU and LFU Cache Engine

Read after attempting [PRACTICE.md](../PRACTICE.md) #02. Patterns: [extensibility](../patterns/03-extensibility-and-pragmatic-patterns.md), [time and expiry](../patterns/04-time-expiry-and-scheduling.md), [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md).

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | A fixed-capacity cache: `get(key)`, `put(key, value)`; when full, evict the least recently used key; both operations $O(1)$ |
| 2 | Also support least-frequently-used eviction, choosable per cache, with the same API |
| 3 | Optional TTL per entry; safe and fast under many threads |

**Semantics to pin down:**

- `get` counts as a use (it refreshes recency, or increments frequency); `put` of an existing key updates its value and also counts as a use.
- LFU ties (two keys with the same lowest frequency) are broken by recency: evict the least recently used among them.
- Capacity 0: every `put` is a no-op.
- An expired entry behaves exactly like a missing one.

**Design driver.** Both operations must be $O(1)$, which means every "find the victim" question must be answered without scanning, by keeping entries already ordered by the eviction rule.

## 2. Domain Model and API

```cpp
class LruCache {
public:
    LruCache(size_t capacity, Clock now);
    std::optional<std::string> get(const std::string& key);
    void put(const std::string& key, std::string value, Ttl ttl = std::nullopt);
};
// LfuCache: same constructor and methods.
// ShardedCache<Cache>: same get/put, thread-safe, wrapping either.
```

The two policies share an API rather than a base class: nothing calls them polymorphically at runtime, and the thread-safe wrapper is a template over either one.

## 3. V1: Timestamps and a Scan

```cpp
class LruCache {
public:
    explicit LruCache(size_t cap) : cap_(cap) {}
    std::optional<std::string> get(const std::string& k) {
        auto it = data_.find(k);
        if (it == data_.end()) return std::nullopt;
        it->second.last_used = ++clock_;
        return it->second.value;
    }
    void put(const std::string& k, std::string v) {
        if (data_.size() == cap_ && !data_.count(k)) {
            auto victim = std::min_element(data_.begin(), data_.end(),
                [](auto& a, auto& b) { return a.second.last_used < b.second.last_used; });
            data_.erase(victim);                                   // O(n) scan
        }
        data_[k] = {std::move(v), ++clock_};
    }
private:
    struct Entry { std::string value; std::uint64_t last_used; };
    size_t cap_;
    std::uint64_t clock_ = 0;
    std::unordered_map<std::string, Entry> data_;
};
```

Correct, and `put` on a full cache costs $O(n)$: a million-entry cache scans a million entries on every insert. A min-heap of timestamps doesn't fix it cleanly either: every `get` changes a key's timestamp, and updating an arbitrary heap entry needs its position tracked, which is most of the work of the real solution anyway.

## 4. Part 2: $O(1)$ LRU, Then $O(1)$ LFU

### LRU: A Hash Map Into a Linked List

Keep entries in a **doubly linked list ordered by recency**, most recent at the front, and a hash map from key to the entry's list node.

| Operation | Steps | Cost |
| --- | --- | --- |
| `get` hit | Map lookup; move the node to the front | $O(1)$ |
| `put` existing | Update value; move to the front | $O(1)$ |
| `put` new, full | Remove the back node (least recent) and its map entry; push the new node at the front | $O(1)$ |

`std::list::splice` moves a node to another position without copying or reallocating, so the iterator stored in the map stays valid forever; that's why a node-based list is used instead of a `std::vector`.

Trace with capacity 2:

| Step | Operation | List (front → back) | Evicted |
| --- | --- | --- | --- |
| 1 | `put a` | a | |
| 2 | `put b` | b, a | |
| 3 | `get a` | a, b | |
| 4 | `put c` | c, a | b |

### LFU: Frequency Buckets and `min_freq`

LFU evicts the key used the fewest times. Keep:

- `buckets[f]`: a linked list of entries used exactly $f$ times, most recent at the front (so the back of a bucket is its least recent key, the tie-breaker),
- `index[key]`: the entry's node, which also stores its frequency,
- `min_freq`: the smallest frequency that currently has entries.

On every use, the entry moves from bucket $f$ to bucket $f + 1$ (one `splice`). If bucket $f$ becomes empty and $f$ was `min_freq`, then `min_freq` becomes $f + 1$: the entry just moved there, and nothing has a lower count. A new key always enters bucket 1 and sets `min_freq = 1`. Eviction removes the back of `buckets[min_freq]`.

Trace with capacity 2:

| Step | Operation | Buckets | `min_freq` | Evicted |
| --- | --- | --- | --- | --- |
| 1 | `put a` | 1: [a] | 1 | |
| 2 | `put b` | 1: [b, a] | 1 | |
| 3 | `get a` | 1: [b]; 2: [a] | 1 | |
| 4 | `put c` | 1: [c]; 2: [a] | 1 | b (only key with freq 1) |
| 5 | `get c` | 2: [c, a] | 2 (bucket 1 emptied) | |
| 6 | `put d` | 1: [d]; 2: [c] | 1 | a (freq-2 tie: least recent) |

Every operation is a constant number of hash lookups and splices.

## 5. Part 3: TTL and Thread Safety

### Lazy TTL With an Injected Clock

Each entry stores an optional expiry. `get` treats an expired entry as missing and removes it on the spot; the clock is a constructor argument, so tests move time forward instantly. Expired entries that are never read again are eventually evicted by the capacity rule, which bounds memory; add a background sweep only if expired entries must disappear promptly.

In LFU, removing an expired entry can empty the `min_freq` bucket without any key moving up, so `min_freq` may point at an empty bucket. Eviction advances it to the next non-empty frequency before using it, which keeps the common path $O(1)$.

### Sharding Without False Sharing

One mutex around one cache makes every thread wait for every other. `ShardedCache` splits keys by hash across $N$ independent caches, each with its own mutex, and is a template, so it wraps LRU or LFU unchanged.

Each shard is declared `alignas(64)`. Without it, several shards' mutexes would sit in the same 64-byte cache line, and every lock or unlock on one shard would invalidate that line in other cores' caches, slowing threads that never touch the same shard: **false sharing**. Aligning each shard to a cache line gives each its own.

The cost of sharding: eviction is per shard, so the cache as a whole is only approximately LRU (the globally least recent key might live in a shard that isn't full). With many keys and a good hash, the difference is small. `get` returns a copy, never a reference, because the entry could be evicted the moment the shard's lock is released.

```mermaid
flowchart LR
    T["Threads"] --> H["hash(key) % N"]
    H --> S0["Shard 0: alignas(64) mutex + cache"]
    H --> S1["Shard 1: alignas(64) mutex + cache"]
    S0 --> L["LRU: map to list node, splice to front, evict back"]
    S1 --> F["LFU: map to node, buckets by freq, evict back of min_freq"]
```

### Final Code

```cpp
#include <chrono>
#include <functional>
#include <list>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

using TimePoint = std::chrono::steady_clock::time_point;
using Clock = std::function<TimePoint()>;
using Ttl = std::optional<std::chrono::milliseconds>;

class LruCache {
public:
    LruCache(size_t capacity, Clock now) : cap_(capacity), now_(std::move(now)) {}

    std::optional<std::string> get(const std::string& k) {
        auto it = index_.find(k);
        if (it == index_.end()) return std::nullopt;
        if (expired(*it->second)) { order_.erase(it->second); index_.erase(it); return std::nullopt; }
        order_.splice(order_.begin(), order_, it->second);         // most recent to the front, O(1)
        return it->second->value;
    }

    void put(const std::string& k, std::string v, Ttl ttl = std::nullopt) {
        if (cap_ == 0) return;
        auto expires = deadline(ttl);
        if (auto it = index_.find(k); it != index_.end()) {
            it->second->value = std::move(v);
            it->second->expires = expires;
            order_.splice(order_.begin(), order_, it->second);
            return;
        }
        if (index_.size() == cap_) {                                 // evict least recent
            index_.erase(order_.back().key);
            order_.pop_back();
        }
        order_.push_front({k, std::move(v), expires});
        index_[k] = order_.begin();
    }

private:
    struct Entry { std::string key, value; std::optional<TimePoint> expires; };

    std::optional<TimePoint> deadline(Ttl ttl) const {
        return ttl ? std::optional(now_() + *ttl) : std::nullopt;
    }
    bool expired(const Entry& e) const { return e.expires && now_() >= *e.expires; }

    size_t cap_;
    Clock now_;
    std::list<Entry> order_;                                         // front = most recently used
    std::unordered_map<std::string, std::list<Entry>::iterator> index_;
};

class LfuCache {
public:
    LfuCache(size_t capacity, Clock now) : cap_(capacity), now_(std::move(now)) {}

    std::optional<std::string> get(const std::string& k) {
        auto it = index_.find(k);
        if (it == index_.end()) return std::nullopt;
        if (expired(*it->second)) { remove(it); return std::nullopt; }
        touch(it->second);
        return it->second->value;
    }

    void put(const std::string& k, std::string v, Ttl ttl = std::nullopt) {
        if (cap_ == 0) return;
        auto expires = ttl ? std::optional(now_() + *ttl) : std::nullopt;
        if (auto it = index_.find(k); it != index_.end()) {
            it->second->value = std::move(v);
            it->second->expires = expires;
            touch(it->second);
            return;
        }
        if (index_.size() == cap_) evict();
        auto& ones = buckets_[1];
        ones.push_front({k, std::move(v), expires, 1});
        index_[k] = ones.begin();
        min_freq_ = 1;                                               // a new key is always the least frequent
    }

private:
    struct Entry { std::string key, value; std::optional<TimePoint> expires; int freq; };
    using Iter = std::list<Entry>::iterator;

    bool expired(const Entry& e) const { return e.expires && now_() >= *e.expires; }

    void touch(Iter e) {                                             // move from bucket f to f + 1, O(1)
        int f = e->freq;
        auto& from = buckets_[f];
        auto& to = buckets_[f + 1];
        to.splice(to.begin(), from, e);                              // iterator stays valid
        e->freq = f + 1;
        if (from.empty()) {
            buckets_.erase(f);
            if (min_freq_ == f) min_freq_ = f + 1;
        }
    }

    void evict() {                                                   // least frequent; ties: least recent
        while (!buckets_.count(min_freq_)) ++min_freq_;              // min may be stale after an expiry removal
        auto& b = buckets_[min_freq_];
        index_.erase(b.back().key);
        b.pop_back();
        if (b.empty()) buckets_.erase(min_freq_);
    }

    void remove(std::unordered_map<std::string, Iter>::iterator it) {
        int f = it->second->freq;
        auto& b = buckets_[f];
        b.erase(it->second);
        if (b.empty()) buckets_.erase(f);
        index_.erase(it);
    }

    size_t cap_;
    Clock now_;
    std::unordered_map<int, std::list<Entry>> buckets_;               // freq -> entries, front = most recent
    std::unordered_map<std::string, Iter> index_;
    int min_freq_ = 0;
};

// Thread-safe wrapper over any cache with get/put: independent shards, one mutex each.
template <class Cache>
class ShardedCache {
public:
    template <class Make>
    ShardedCache(size_t shards, Make make_shard) : shards_(shards) {
        for (auto& s : shards_) s.cache.emplace(make_shard());
    }
    std::optional<std::string> get(const std::string& k) {
        Shard& s = shard_for(k);
        std::lock_guard<std::mutex> g(s.mu);
        return s.cache->get(k);                                      // returns a copy, safe after unlock
    }
    void put(const std::string& k, std::string v, Ttl ttl = std::nullopt) {
        Shard& s = shard_for(k);
        std::lock_guard<std::mutex> g(s.mu);
        s.cache->put(k, std::move(v), ttl);
    }
private:
    struct alignas(64) Shard {                                       // one cache line per shard's hot fields
        std::mutex mu;
        std::optional<Cache> cache;
    };
    Shard& shard_for(const std::string& k) { return shards_[std::hash<std::string>{}(k) % shards_.size()]; }
    std::vector<Shard> shards_;                                      // sized once; never resized
};
```

### Tests

```cpp
using namespace std::chrono_literals;
TimePoint t{};
Clock fake = [&] { return t; };

LruCache lru(2, fake);
lru.put("a", "1"); lru.put("b", "2");
assert(lru.get("a") == "1");                           // a is now most recent
lru.put("c", "3");                                     // evicts b
assert(!lru.get("b") && lru.get("a") && lru.get("c"));
lru.put("s", "x", 10s);                                // evicts a (least recent)
t += 10s;
assert(!lru.get("s"));                                 // expired exactly at the deadline

t = TimePoint{};
LfuCache lfu(2, fake);
lfu.put("a", "1"); lfu.put("b", "2");
lfu.get("a");                                          // a: freq 2, b: freq 1
lfu.put("c", "3");                                     // evicts b (min freq 1)
assert(!lfu.get("b"));
lfu.get("c");                                          // c: freq 2; bucket 1 empty, min_freq -> 2
lfu.put("d", "4");                                     // tie at freq 2: evicts a (least recent there)
assert(!lfu.get("a") && lfu.get("c") && lfu.get("d"));

ShardedCache<LruCache> shared(8, [&] { return LruCache(1000, [] { return std::chrono::steady_clock::now(); }); });
std::vector<std::thread> threads;
for (int i = 0; i < 8; ++i)
    threads.emplace_back([&, i] {
        for (int j = 0; j < 2000; ++j) {
            std::string k = std::to_string((i * 7919 + j) % 3000);
            shared.put(k, k);
            if (auto v = shared.get(k)) assert(*v == k);
        }
    });
for (auto& th : threads) th.join();
```

## 6. Complexity and Edge Cases

| Operation | LRU | LFU |
| --- | --- | --- |
| `get` | $O(1)$ | $O(1)$ |
| `put` | $O(1)$ | $O(1)$ (amortized, with the `min_freq` advance after expiry removals) |
| Memory | Map + list node per key | Map + list node per key + one list per distinct frequency |

Edge cases to test aloud: capacity 1 (every new key evicts the previous one); `put` of an existing key on a full cache (no eviction); `get` of an expired key then `put` of the same key (a fresh entry); LFU with all keys at frequency 1 (pure LRU among them).

## 7. What Interviewers Probe Next

**"LFU never forgets: a key used a million times last week can't be evicted."** Age the counts: halve every frequency periodically, or use a windowed counter. Modern policies like W-TinyLFU combine a small recency window with a frequency sketch for this reason.

**"Return a reference to avoid copying large values."** Return `std::shared_ptr<const V>`: the caller keeps the value alive even if it's evicted, and nobody can mutate it.

**"Readers dominate; use a reader-writer lock?"** An LRU `get` modifies the list (it moves the node), so it's a write; a shared lock doesn't help. Read-heavy caches either accept sharded exclusive locks, or record accesses in a buffer and apply them to the list in batches.

**"Load the value on a miss without a stampede."** `get_or_load(key, loader)`: on a miss, record an in-flight load for the key, release the lock, run the loader, then relock and insert; concurrent misses for the same key wait on the in-flight load instead of all calling the loader.

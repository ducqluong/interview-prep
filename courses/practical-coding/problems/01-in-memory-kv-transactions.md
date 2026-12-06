# In-Memory Key-Value Store With Transactions and TTL

Read after attempting [PRACTICE.md](../PRACTICE.md) #01. Patterns: [in-memory indexing and transactions](../patterns/05-in-memory-indexing-and-transactions.md), [time and expiry](../patterns/04-time-expiry-and-scheduling.md), [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md).

## 1. Scope and Requirements

The interview arrives in three parts; each later part is revealed only after the previous one works.

| Part | Requirement |
| --- | --- |
| 1 | `set(key, value)`, `get(key)`, `delete(key)` |
| 2 | `begin()`, `commit()`, `rollback()`, nestable to any depth |
| 3 | `set` with an optional TTL; thread safety |

**Semantics to pin down in the first five minutes:**

- `get` of a missing key returns "not found" (in C++, `std::nullopt`), not an empty string.
- `delete` of a missing key is a no-op.
- `commit` or `rollback` with no open transaction returns an error (`false`), never crashes.
- Nested: `commit` merges the innermost transaction into its parent; changes become permanent only when the outermost transaction commits. (Some versions of this prompt say `commit` closes *all* open transactions; ask.)
- Reads inside a transaction see that transaction's own uncommitted writes.

**Design driver.** Rollback must be cheap and exact, including for deletes, at any nesting depth, and Part 3's TTL must not break that.

## 2. Domain Model and API

```cpp
class KvStore {
public:
    void set(const std::string& key, std::string value,
             std::optional<std::chrono::milliseconds> ttl = std::nullopt);
    std::optional<std::string> get(const std::string& key);
    void del(const std::string& key);
    void begin();
    bool commit();      // false: no open transaction
    bool rollback();    // false: no open transaction
};
```

## 3. V1: Plain Map

```cpp
class KvStore {
public:
    void set(const std::string& k, std::string v) { data_[k] = std::move(v); }
    std::optional<std::string> get(const std::string& k) const {
        auto it = data_.find(k);
        return it == data_.end() ? std::nullopt : std::optional(it->second);
    }
    void del(const std::string& k) { data_.erase(k); }
private:
    std::unordered_map<std::string, std::string> data_;
};
```

Every operation is $O(1)$ on average. Tests: set then get; overwrite; get missing; delete then get; delete missing. Ship it, then take Part 2.

## 4. Part 2: Nested Transactions

### What V1 Can't Do

Writes go straight into `data_`. After `begin(); set("x", "2"); rollback();`, the old value of `x` is gone. Two tempting fixes fail:

| Approach | Problem |
| --- | --- |
| Copy all of `data_` on `begin` | $O(n)$ time and memory per `begin`; three nested `begin`s on a million keys copy three million entries |
| Store only new values per transaction | A `delete` inside a transaction has no way to say "this key is gone here" while the base still has it |

### Overlay Layers With Tombstones

Keep a stack of **layers**, one per open transaction. A write goes into the top layer; a read checks layers from top to bottom, then the base. A delete writes a **tombstone**: a marker that says "deleted at this layer," which hides any value below it. Represent a layer's slot as `std::optional<std::string>`, where `nullopt` is the tombstone.

| Operation | Effect |
| --- | --- |
| `begin` | Push an empty layer |
| `set` / `del` | Write a value or tombstone into the top layer (or the base, outside any transaction) |
| `get` | First layer from the top that mentions the key wins; a tombstone means "not found" |
| `rollback` | Pop the top layer |
| `commit` | Pop the top layer and apply each of its slots to the layer below (or the base) |

Trace, starting with base `{x: "1", y: "9"}`:

| Step | Operation | Layers (bottom → top) | `get x` | `get y` |
| --- | --- | --- | --- | --- |
| 1 | `begin` | base, L1 `{}` | 1 | 9 |
| 2 | `set x 2` | L1 `{x: 2}` | 2 | 9 |
| 3 | `begin` | L1 `{x: 2}`, L2 `{}` | 2 | 9 |
| 4 | `del y` | L2 `{y: ⊗}` | 2 | not found |
| 5 | `set x 3` | L2 `{y: ⊗, x: 3}` | 3 | not found |
| 6 | `rollback` | L1 `{x: 2}` | 2 | 9 |
| 7 | `commit` | base `{x: 2, y: 9}` | 2 | 9 |

Step 6 discarded both the delete and the inner write by popping one map. Step 7 applied L1 to the base.

Costs: `set`, `del`, `rollback` are $O(1)$; `get` is $O(d)$ for nesting depth $d$; `commit` is $O(\text{keys in the top layer})$. Memory grows only with keys actually written inside transactions.

## 5. Part 3: TTL and Thread Safety

### TTL Without Flaky Tests

Each stored value carries an optional expiry time. Calling `steady_clock::now()` inside `get` would make every expiry test sleep in real time, so the clock is injected at construction; tests pass a fake clock they advance instantly.

Expiry is checked **on read**: an entry whose `expires_at <= now` is treated as absent. Because expiry travels with the entry, transactions compose with it naturally: rolling back a `set` with TTL restores the previous entry, with its own previous expiry.

Expired entries that are never read stay in memory, so a `purge_expired()` method (called by a background thread, or every N operations) erases expired base entries. Reads never depend on it.

### Thread Safety

The simplest correct answer: one mutex, locked by every public method. Transactions here belong to the store as a whole, as in the classic prompt (one client session). If the interviewer adds multiple concurrent clients, each needs its own layer stack (per-session transactions), and commit becomes a merge into shared state under the lock; then the question is what happens when two sessions commit conflicting writes. Name a policy: last commit wins, or reject a commit if any key it wrote changed in the base since that session's `begin`.

### Final Code

```cpp
#include <chrono>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

class KvStore {
public:
    using TimePoint = std::chrono::steady_clock::time_point;
    using Clock = std::function<TimePoint()>;

    explicit KvStore(Clock now = [] { return std::chrono::steady_clock::now(); })
        : now_(std::move(now)) {}

    void set(const std::string& k, std::string v,
             std::optional<std::chrono::milliseconds> ttl = std::nullopt) {
        std::lock_guard<std::mutex> g(mu_);
        std::optional<TimePoint> expires;
        if (ttl) expires = now_() + *ttl;
        write(k, Entry{std::move(v), expires});
    }

    std::optional<std::string> get(const std::string& k) {
        std::lock_guard<std::mutex> g(mu_);
        std::optional<Entry> e = lookup(k);
        if (!e || (e->expires && now_() >= *e->expires)) return std::nullopt;
        return e->value;
    }

    void del(const std::string& k) {
        std::lock_guard<std::mutex> g(mu_);
        write(k, std::nullopt);                          // tombstone inside a transaction
    }

    void begin() {
        std::lock_guard<std::mutex> g(mu_);
        layers_.emplace_back();
    }

    bool rollback() {
        std::lock_guard<std::mutex> g(mu_);
        if (layers_.empty()) return false;
        layers_.pop_back();
        return true;
    }

    bool commit() {
        std::lock_guard<std::mutex> g(mu_);
        if (layers_.empty()) return false;
        Layer top = std::move(layers_.back());
        layers_.pop_back();
        for (auto& [k, slot] : top) write(k, std::move(slot));   // into the parent or the base
        return true;
    }

    void purge_expired() {
        std::lock_guard<std::mutex> g(mu_);
        TimePoint now = now_();
        std::erase_if(base_, [&](const auto& kv) { return kv.second.expires && now >= *kv.second.expires; });
    }

private:
    struct Entry {
        std::string value;
        std::optional<TimePoint> expires;
    };
    using Slot = std::optional<Entry>;                   // nullopt = tombstone
    using Layer = std::unordered_map<std::string, Slot>;

    std::optional<Entry> lookup(const std::string& k) const {
        for (auto it = layers_.rbegin(); it != layers_.rend(); ++it)
            if (auto f = it->find(k); f != it->end()) return f->second;
        if (auto f = base_.find(k); f != base_.end()) return f->second;
        return std::nullopt;
    }

    void write(const std::string& k, Slot slot) {
        if (!layers_.empty()) { layers_.back()[k] = std::move(slot); return; }
        if (slot) base_[k] = std::move(*slot);
        else base_.erase(k);
    }

    Clock now_;
    std::mutex mu_;
    std::unordered_map<std::string, Entry> base_;
    std::vector<Layer> layers_;
};
```

`write` is the one place that decides where a change lands, so `set`, `del`, and `commit` can't disagree about it. A committed tombstone reaching the base becomes an `erase`.

### Tests That Matter

```cpp
TimePoint t{};
KvStore s([&] { return t; });
s.set("k", "v", std::chrono::seconds(10));
t += std::chrono::seconds(9);  assert(s.get("k") == "v");
t += std::chrono::seconds(1);  assert(!s.get("k"));          // expires exactly at 10 s

s.set("a", "1");
s.begin(); s.del("a"); assert(!s.get("a"));
s.begin(); s.set("a", "2"); assert(s.get("a") == "2");
assert(s.rollback()); assert(!s.get("a"));                  // inner set discarded, outer delete visible
assert(s.rollback()); assert(s.get("a") == "1");            // outer delete discarded
assert(!s.commit());                                         // no transaction open
```

```mermaid
flowchart LR
    API["set / del / get / begin / commit / rollback"] --> LOCK["One mutex"]
    LOCK --> W["write(): top layer or base"]
    LOCK --> L["lookup(): layers top to bottom, then base"]
    L --> EXP["expired per injected clock? treat as absent"]
    SWEEP["purge_expired(): background or periodic"] --> BASE[("base map")]
```

## 6. Complexity and Edge Cases

| Operation | Time | Notes |
| --- | --- | --- |
| `set`, `del` | $O(1)$ average | One map write |
| `get` | $O(d)$ | $d$ = open transactions |
| `begin`, `rollback` | $O(1)$ | Push or pop a map |
| `commit` | $O(m)$ | $m$ = keys written in the top layer |
| `purge_expired` | $O(n)$ | Over base entries; sample or index by expiry for huge stores |

Edge cases to test aloud: delete then set inside one transaction (the set replaces the tombstone); set with TTL inside a transaction that's rolled back (the old entry and its old expiry come back); commit with nothing written; deep nesting (100 levels).

## 7. What Interviewers Probe Next

**"Add `count(value)`: how many keys have this value."** Keep a value → count index. With layers it must account for overlays; switching to an **undo log** design (write to the base directly, record each key's old entry the first time a transaction touches it) keeps the base and index always current, and rollback replays the old entries through the same mutators that maintain the index.

**"Make TTL expiry active, to bound memory."** Keep a min-heap of `(expires, key)`; the purge pops due entries and erases them only if the stored entry still has that expiry (it may have been overwritten).

**"Persist it."** Append every committed change to a write-ahead log with `fsync`, and replay the log on startup; only outermost commits are logged.

**"Why not `std::shared_mutex` for reads?"** It helps only if reads dominate and hold the lock long enough to matter; here every operation is a few hash lookups, and the extra bookkeeping of a reader-writer lock often costs more than it saves.

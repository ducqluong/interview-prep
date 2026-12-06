# In-Memory Pub-Sub Broker

Read after attempting [PRACTICE.md](../PRACTICE.md) #08. Patterns: [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md), [extensibility](../patterns/03-extensibility-and-pragmatic-patterns.md).

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | `publish(topic, message)`; `subscribe(topic, callback)`; every subscriber receives every message |
| 2 | A slow or misbehaving subscriber must not slow the publisher or other subscribers; several workers can share one subscription (consumer groups) |
| 3 | At-least-once delivery: a message is redelivered unless acknowledged within a visibility timeout; after N failed attempts it goes to a dead-letter list |

**Semantics to pin down:**

- Order: within one topic, messages are delivered in publish order (redeliveries excepted).
- A new subscriber starts from new messages (not history) unless told otherwise.
- Memory must stay bounded: messages every subscriber has finished with are discarded.

**Design driver.** Publishers and consumers run at different speeds, so the broker must decouple them: publishing must be a cheap append that never waits on consumers, and each consumer's progress must be tracked independently.

## 2. Domain Model and API

The final shape (Part 3) is pull-based, the way Kafka and SQS work:

```cpp
struct Message { std::uint64_t offset; std::string payload; int attempt; };

class Broker {
public:
    std::uint64_t publish(const std::string& topic, std::string payload);
    void subscribe(const std::string& topic, const std::string& group);
    std::vector<Message> poll(const std::string& topic, const std::string& group, size_t max);
    bool ack(const std::string& topic, const std::string& group, std::uint64_t offset);
};
```

## 3. V1: A List of Callbacks

```cpp
class Broker {
public:
    void subscribe(const std::string& topic, std::function<void(const std::string&)> cb) {
        std::lock_guard<std::mutex> g(mu_);
        subs_[topic].push_back(std::move(cb));
    }
    void publish(const std::string& topic, const std::string& msg) {
        std::lock_guard<std::mutex> g(mu_);
        for (auto& cb : subs_[topic]) cb(msg);              // runs subscribers, lock held
    }
private:
    std::mutex mu_;
    std::unordered_map<std::string, std::vector<std::function<void(const std::string&)>>> subs_;
};
```

It works for a demo. Then:

| Scenario | What happens |
| --- | --- |
| A subscriber takes 2 s per message | `publish` takes 2 s; every publisher on every topic waits on the same lock |
| A subscriber calls `subscribe` from inside its callback | It tries to lock `mu_`, which `publish` holds on the same thread: deadlock |
| A subscriber throws | The remaining subscribers never get the message |
| A subscriber crashes mid-processing | The message is gone; nothing will redeliver it |
| Two workers should share the load | Both receive every message |

Copying the callback list and invoking outside the lock fixes the deadlock, but not the coupling: the publisher's thread still runs every subscriber's code.

## 4. Part 2: An Append-Only Log With Independent Offsets

### Store Messages Once; Let Consumers Pull

Each topic keeps an **append-only log**: a sequence of messages, each identified by its **offset** (position). `publish` appends and returns immediately; it never runs subscriber code and never waits for anyone. Each subscription tracks how far it has read, so a slow consumer just falls behind without affecting the publisher or other consumers.

### Consumer Groups

A **consumer group** is one logical subscriber that several workers can share. The group has one read position; each `poll` hands out the next messages, so two workers polling the same group split the stream instead of both receiving every message. Different groups (billing, search) each keep their own position and each see every message.

Trace two groups on topic `orders`:

| Step | Action | Log | billing next | search next |
| --- | --- | --- | --- | --- |
| 1 | subscribe billing, search | `[]` | 0 | 0 |
| 2 | publish o1, o2, o3 | `[o1, o2, o3]` | 0 | 0 |
| 3 | billing polls 2 | | 2 (got o1, o2) | 0 |
| 4 | search polls 3 | | 2 | 3 (got o1–o3) |
| 5 | billing polls 2 | | 3 (got o3) | 3 |

### Bounded Memory

Messages can be discarded once every group is past them. After each poll or ack, the broker computes the lowest offset any group still needs and drops log entries below it. A deque with a `base` offset makes this an $O(1)$ pop from the front per message. A group that stops polling forever pins the log; real brokers bound this with a retention limit, discarding by age or size and letting a stalled group skip ahead.

If the interviewer insists on push delivery, the same structure works with a **bounded queue per subscriber** drained by that subscriber's own thread, and a policy for when it fills: block the publisher (backpressure), drop the oldest, or drop the new message. Pull makes that choice unnecessary: the log is the buffer.

## 5. Part 3: Acknowledgments, Visibility Timeouts, and a Dead-Letter List

### What Breaks

In Part 2, a message counts as consumed the moment `poll` returns it. A worker that crashes while processing loses it.

### Leases

`poll` now **leases** each message it hands out: the message is recorded as delivered-but-unacknowledged, with a deadline `now + visibility_timeout`. The worker calls `ack(offset)` when it has finished. A later `poll` first looks for leases whose deadline has passed and redelivers those, incrementing an attempt counter, before handing out new messages.

This is **at-least-once** delivery: a worker that processed a message but crashed before acking causes a redelivery, so consumers must be idempotent (dedupe by offset, or make processing safe to repeat).

### Dead Letters

A malformed message that crashes every worker would be redelivered forever, a **poison message**. After `max_attempts`, it moves to the group's **dead-letter list** for inspection instead of blocking the group.

Trace with a 30 s visibility timeout and `max_attempts = 3`:

| Time | Event | o2's lease |
| --- | --- | --- |
| 0 s | billing polls: gets o1 (attempt 1) and o2 (attempt 1); acks o1 | deadline 30 s |
| 10 s | billing polls | Not expired: nothing returned |
| 30 s | billing polls | Expired: redelivered, attempt 2, deadline 60 s |
| 60 s | billing polls | Redelivered, attempt 3, deadline 90 s |
| 90 s | billing polls | Attempt limit reached: moved to dead letters |

The clock is injected, so the test advances it 30 seconds at a time without sleeping.

```mermaid
flowchart LR
    P["Publishers"] -->|"append, never wait"| LOG["Topic log: deque + base offset"]
    LOG --> G1["Group billing: next offset, leases, dead letters"]
    LOG --> G2["Group search: next offset, leases"]
    G1 -->|"poll: expired leases first, then new"| W1["Worker 1"]
    G1 --> W2["Worker 2"]
    W1 -->|"ack(offset)"| G1
    G1 -.->|"lowest needed offset"| TRIM["Trim log front"]
    G2 -.-> TRIM
```

### Final Code

```cpp
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <deque>
#include <functional>
#include <map>
#include <mutex>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

struct Message {
    std::uint64_t offset;
    std::string payload;
    int attempt;                                         // 1 on first delivery
};

class Broker {
public:
    using TimePoint = std::chrono::steady_clock::time_point;
    using Clock = std::function<TimePoint()>;

    Broker(Clock now, std::chrono::milliseconds visibility, int max_attempts)
        : now_(std::move(now)), visibility_(visibility), max_attempts_(max_attempts) {}

    std::uint64_t publish(const std::string& topic, std::string payload) {
        std::lock_guard<std::mutex> g(mu_);
        Topic& t = topics_[topic];
        t.log.push_back(std::move(payload));
        return t.base + t.log.size() - 1;                // the message's offset
    }

    void subscribe(const std::string& topic, const std::string& group) {
        std::lock_guard<std::mutex> g(mu_);
        Topic& t = topics_[topic];
        t.groups.try_emplace(group, Group{t.base + t.log.size(), {}, {}});   // new groups start at the end
    }

    // Pull up to `max` messages: expired leases first (redelivery), then new messages.
    std::vector<Message> poll(const std::string& topic, const std::string& group, size_t max) {
        std::lock_guard<std::mutex> g(mu_);
        Topic& t = topic_ref(topic);
        Group& grp = group_ref(t, group);
        TimePoint now = now_();
        std::vector<Message> out;

        for (auto it = grp.leased.begin(); it != grp.leased.end() && out.size() < max;) {
            Lease& l = it->second;
            if (l.deadline > now) { ++it; continue; }
            if (l.attempts >= max_attempts_) {           // give up: dead-letter it
                grp.dead.push_back({it->first, payload_at(t, it->first), l.attempts});
                it = grp.leased.erase(it);
                continue;
            }
            ++l.attempts;
            l.deadline = now + visibility_;
            out.push_back({it->first, payload_at(t, it->first), l.attempts});
            ++it;
        }
        while (out.size() < max && grp.next < t.base + t.log.size()) {
            std::uint64_t off = grp.next++;
            grp.leased[off] = Lease{now + visibility_, 1};
            out.push_back({off, payload_at(t, off), 1});
        }
        trim(t);
        return out;
    }

    bool ack(const std::string& topic, const std::string& group, std::uint64_t offset) {
        std::lock_guard<std::mutex> g(mu_);
        Topic& t = topic_ref(topic);
        bool removed = group_ref(t, group).leased.erase(offset) > 0;
        trim(t);
        return removed;                                  // false: unknown, already acked, or dead-lettered
    }

    std::vector<Message> dead_letters(const std::string& topic, const std::string& group) {
        std::lock_guard<std::mutex> g(mu_);
        return group_ref(topic_ref(topic), group).dead;
    }

    size_t retained(const std::string& topic) {
        std::lock_guard<std::mutex> g(mu_);
        return topic_ref(topic).log.size();
    }

private:
    struct Lease {
        TimePoint deadline;
        int attempts;
    };
    struct Group {
        std::uint64_t next;                              // first offset never delivered
        std::map<std::uint64_t, Lease> leased;           // delivered, not yet acked
        std::vector<Message> dead;
    };
    struct Topic {
        std::deque<std::string> log;                     // append-only; front is offset `base`
        std::uint64_t base = 0;
        std::unordered_map<std::string, Group> groups;
    };

    Topic& topic_ref(const std::string& name) {
        auto it = topics_.find(name);
        if (it == topics_.end()) throw std::invalid_argument("no such topic: " + name);
        return it->second;
    }
    static Group& group_ref(Topic& t, const std::string& name) {
        auto it = t.groups.find(name);
        if (it == t.groups.end()) throw std::invalid_argument("no such group: " + name);
        return it->second;
    }
    static const std::string& payload_at(const Topic& t, std::uint64_t off) { return t.log[off - t.base]; }

    // Drop log entries every group is finished with: below each group's oldest unacked or undelivered offset.
    static void trim(Topic& t) {
        if (t.groups.empty()) return;
        std::uint64_t low = UINT64_MAX;
        for (const auto& [name, grp] : t.groups)
            low = std::min(low, grp.leased.empty() ? grp.next : grp.leased.begin()->first);
        while (t.base < low && !t.log.empty()) { t.log.pop_front(); ++t.base; }
    }

    Clock now_;
    std::chrono::milliseconds visibility_;
    int max_attempts_;
    std::mutex mu_;
    std::unordered_map<std::string, Topic> topics_;
};
```

All state is guarded by one mutex, and the broker never calls user code, so the lock is held only for map and deque operations. A blocking `poll` with a timeout would add a condition variable notified by `publish`.

### Tests

```cpp
using namespace std::chrono_literals;
Broker::TimePoint t{};
Broker b([&] { return t; }, 30s, 3);
b.subscribe("orders", "billing");
b.subscribe("orders", "search");
b.publish("orders", "o1");
b.publish("orders", "o2");

auto m = b.poll("orders", "billing", 10);              // billing gets both
assert(m.size() == 2 && m[0].payload == "o1");
assert(b.ack("orders", "billing", m[0].offset));       // ack o1, not o2
assert(b.poll("orders", "billing", 10).empty());       // o2 still leased
t += 30s;
auto r = b.poll("orders", "billing", 10);              // lease expired: redelivered
assert(r.size() == 1 && r[0].payload == "o2" && r[0].attempt == 2);
t += 30s; b.poll("orders", "billing", 10);             // attempt 3
t += 30s;
assert(b.poll("orders", "billing", 10).empty());       // over max_attempts: dead-lettered
assert(b.dead_letters("orders", "billing").size() == 1);

assert(b.retained("orders") == 2);                     // search hasn't read anything yet
auto s = b.poll("orders", "search", 10);
for (auto& msg : s) b.ack("orders", "search", msg.offset);
assert(b.retained("orders") == 0);                     // every group is done: log trimmed
```

## 6. Complexity and Edge Cases

| Operation | Time |
| --- | --- |
| `publish` | $O(1)$ amortized |
| `poll` of $k$ messages | $O(k \log L)$ plus a scan of the group's $L$ leases for expired ones |
| `ack` | $O(\log L)$ |
| Trimming | $O(\text{groups})$ per call plus $O(1)$ per dropped message |

Scanning every lease on each poll is fine for thousands in flight; for millions, keep leases in a second structure ordered by deadline. Edge cases: ack of an unknown or already-acked offset (returns `false`); ack after the message was dead-lettered (`false`); a group subscribing after messages were trimmed (starts at the end); `max = 0`.

## 7. What Interviewers Probe Next

**"Ordering per key across several workers."** Split each topic into partitions by hash of a message key, and give each partition to at most one worker in a group at a time, which is how Kafka keeps per-key order while scaling consumers.

**"Exactly-once processing."** Not achievable over unreliable delivery on its own; make consumers idempotent, or commit the consumer's output and its processed offset in one transaction.

**"Persist messages."** Append each message to a write-ahead log on disk before acknowledging the publish; rebuild the log and group offsets on restart.

**"Wildcard subscriptions (`orders.*`)."** Match subscription patterns against topic names at subscribe time and keep each group's position per matching topic; new matching topics need to be attached when created.

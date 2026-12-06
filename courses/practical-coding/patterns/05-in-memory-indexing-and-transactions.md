# In-Memory Indexing and Transactions

Machine-coding prompts often grow from "store things by key" into "find things by some other attribute" and "let me try changes and roll them back." The tension: a second index or a transaction layer must stay exactly consistent with the primary data on every operation, including failures halfway through, or queries start returning things that no longer exist.

## 1. When You Spot This Pattern

- Queries by something other than the primary key: "all users in city X," "count of keys with value V," "top 10 by score."
- `BEGIN` / `COMMIT` / `ROLLBACK`, possibly nested.
- "Undo the last N operations," "preview changes before applying."
- Operations touching several structures that must agree.

## 2. V1: Scans and Direct Mutation, and Exactly Where It Breaks

```cpp
class Store {
public:
    void set(const std::string& k, const std::string& v) { data_[k] = v; }
    int count(const std::string& v) const {
        int n = 0;
        for (auto& [k, val] : data_) if (val == v) ++n;     // O(n) per query
        return n;
    }
private:
    std::unordered_map<std::string, std::string> data_;
};
```

| Problem | Effect |
| --- | --- |
| Secondary queries scan | `count` on a million keys runs a million comparisons per call |
| No rollback | A `BEGIN` ... `ROLLBACK` sequence has nothing to roll back to; changes are already in `data_` |
| Copy-the-whole-map transactions | `BEGIN` copies `data_` (O(n) memory and time per transaction); nested `BEGIN`s multiply it |

## 3. Step-by-Step Evolution

### 3.1 Maintain Secondary Indexes in the Same Operation

Keep a second map from value to count (or to the set of keys), and update it inside every mutation:

```cpp
void set(const std::string& k, const std::string& v) {
    if (auto it = data_.find(k); it != data_.end()) {
        if (--counts_[it->second] == 0) counts_.erase(it->second);   // remove old value
        it->second = v;
    } else {
        data_.emplace(k, v);
    }
    ++counts_[v];
}
void erase(const std::string& k) {
    auto it = data_.find(k);
    if (it == data_.end()) return;
    if (--counts_[it->second] == 0) counts_.erase(it->second);
    data_.erase(it);
}
int count(const std::string& v) const {
    auto it = counts_.find(v);
    return it == counts_.end() ? 0 : it->second;                     // O(1)
}
```

The invariant: for every value $v$, `counts_[v]` equals the number of keys whose value is $v$. Every mutating method must update both maps, and the easiest bug is overwriting a key without decrementing its old value's count. A randomized test comparing `count(v)` against a full scan after each operation catches it immediately.

For range or ordered queries ("top 10 by score"), the secondary index is a `std::map` or `std::set` of `(score, key)` pairs, updated the same way: erase the old pair, insert the new one.

### 3.2 Transactions With a Stack of Overlays

A transaction must make writes visible to reads inside it, and make `ROLLBACK` discard them cheaply. Keep a **stack of overlay maps**: each `BEGIN` pushes an empty overlay; writes go to the top overlay; reads check overlays from top to bottom, then the base. A delete must hide a key that exists below, so it writes a **tombstone** (a marker meaning "deleted here").

```cpp
using Overlay = std::unordered_map<std::string, std::optional<std::string>>;   // nullopt = tombstone

std::optional<std::string> get(const std::string& k) const {
    for (auto it = layers_.rbegin(); it != layers_.rend(); ++it)
        if (auto f = it->find(k); f != it->end()) return f->second;           // value or tombstone
    if (auto f = base_.find(k); f != base_.end()) return f->second;
    return std::nullopt;
}
void set(const std::string& k, std::string v) { top()[k] = std::move(v); }
void del(const std::string& k)                 { top()[k] = std::nullopt; }
void begin()    { layers_.emplace_back(); }
void rollback() { layers_.pop_back(); }                                       // discard the layer
void commit() {                                                               // merge into the layer below
    Overlay top_layer = std::move(layers_.back()); layers_.pop_back();
    for (auto& [k, v] : top_layer) {
        if (layers_.empty()) { if (v) base_[k] = *v; else base_.erase(k); }
        else layers_.back()[k] = v;                                           // tombstones carry down
    }
}
```

(`top()` is `layers_.back()`; outside any transaction, `set` and `del` write `base_` directly instead.) Trace a nested rollback, starting from base `{x: 1}`:

| Step | Operation | Layers (bottom → top) | `get("x")` |
| --- | --- | --- | --- |
| 1 | `begin` | base `{x:1}`, L1 `{}` | 1 |
| 2 | `set x 2` | L1 `{x:2}` | 2 |
| 3 | `begin` | L1 `{x:2}`, L2 `{}` | 2 |
| 4 | `del x` | L2 `{x:⊗}` | none |
| 5 | `rollback` | L1 `{x:2}` | 2 |
| 6 | `commit` | base `{x:2}` | 2 |

Each operation costs only the keys it touches; `ROLLBACK` is popping one map. The cost moves to reads, which check up to depth $d$ layers.

### 3.3 The Alternative: An Undo Log

Instead of buffering new values, apply writes directly to the base and record, per transaction, the **old** value of each key the first time it's touched. `ROLLBACK` restores those old values; `COMMIT` discards the log (or merges it into the parent transaction's log, keeping the parent's older entries).

| | Overlay stack | Undo log |
| --- | --- | --- |
| Reads | Check up to $d$ layers | Always one lookup in the base |
| Writes | Into the top layer | Into the base, plus a log entry on first touch |
| Rollback | Pop a layer: O(1) | Replay the log: O(keys touched) |
| Commit | Merge into the layer below | Drop or merge the log |
| Secondary indexes | Must account for layers on every query | Stay current; update them on write and on undo |

With secondary indexes (`count`), the undo log is usually simpler: the base and indexes are always current, and rollback runs each restoring write through the same `set` / `erase` methods that update the indexes.

```mermaid
flowchart TB
    W["set / del"] --> TOP["Top layer (or base if no transaction)"]
    R["get"] --> L2["Layer 2"] --> L1["Layer 1"] --> B["Base + secondary indexes"]
    C["commit"] -->|"merge top into the layer below; tombstones carry down"| L1
    RB["rollback"] -->|"pop top layer"| TOP
```

## 4. Decision Table: Choosing Between Approaches

| Need | Use | Watch out for |
| --- | --- | --- |
| Query by a non-key attribute | Secondary index updated in every mutation | Forgetting the old value on overwrite |
| Ordered or top-k queries | `std::map` / `std::set` of `(attribute, key)` | Erase the old pair before inserting the new one |
| Nested transactions, reads-mostly, no indexes | Overlay stack with tombstones | Read cost grows with nesting depth |
| Transactions + secondary indexes | Undo log, rollback through the normal mutators | Recording the old value only on the first touch per transaction |
| Whole-state snapshots | Copy-on-write persistent structures | Full copies per `BEGIN` |

## 5. Hard Interviewer Follow-Ups

**"`COMMIT` with no open transaction?"** Define it: most prompts expect an error message (`NO TRANSACTION`), not a crash. Same for `ROLLBACK`.

**"Does an inner `COMMIT` make changes permanent?"** Not if an outer transaction is still open: the inner commit merges into the outer layer, and a later outer `ROLLBACK` discards both. That's why commit merges one level down rather than into the base.

**"`count` inside a transaction with the overlay design?"** Either maintain a count delta per layer (adjusting counts for every write in that layer), or switch to the undo-log design, where indexes are always current.

**"Make it thread-safe."** One lock per store is the simple answer; with transactions per client session, each session needs its own layers, and committing becomes a merge into shared state under the lock, which raises isolation questions (two sessions committing conflicting writes). Name the problem and pick a policy: last commit wins, or reject a commit whose keys changed since `BEGIN`.

**"Memory for tombstones?"** They live only until commit reaches the base, where a tombstone becomes an erase.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #01 (KV store: [breakdown](../problems/01-in-memory-kv-transactions.md)), #05 (spreadsheet: [breakdown](../problems/06-spreadsheet-engine.md)), #06 (text editor), #15 (expense ledger).

## Further Reading

- John Ousterhout, *A Philosophy of Software Design*, 2nd edition, [local](../../../resources/books/philosophy-of-software-design.pdf): chapters 5 (information hiding), 6 (general-purpose modules, §6.7 undo mechanism), and 8 (pull complexity downwards).
- [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines): sections `I` (Interfaces) and `R` (Resource Management).

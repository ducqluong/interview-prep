# Deep Modules and Abstraction

Code gets hard to change not because any one line is clever, but because too many places must know each other's details. Good design shrinks what a reader has to hold in their head to make a safe change. This lesson starts from one small change that touched seven files, names the three symptoms of complexity, and builds the tools that remove them: deep modules, information hiding, composition, and injected dependencies.

---

## 1. One New Config Field, Seven Files

A service reads its settings through five classes:

```cpp
ConfigFileReader reader(path);              // opens and reads the file
RawConfig raw = reader.read();              // returns key/value strings
ConfigParser parser;
ParsedConfig parsed = parser.parse(raw);    // converts strings to typed fields
ConfigValidator validator;
validator.validate(parsed);                 // checks ranges, throws on error
ConfigDefaults::apply(parsed);              // fills missing fields
ConfigCache::store(parsed);                 // global cache other code reads from
```

Adding one setting, `max_batch_size`, took edits to `ParsedConfig`, `ConfigParser`, `ConfigValidator`, `ConfigDefaults`, the three call sites that run this sequence, and a test for each class. A reviewer missed that one call site skipped `ConfigDefaults::apply`, so in that code path the new field was zero.

Every class here is small and readable on its own. The design is still complex.

---

## 2. What Complexity Looks Like

John Ousterhout defines complexity as anything about a system's structure that makes it hard to understand and modify, and names three symptoms:

| Symptom | Meaning | In the config example |
| --- | --- | --- |
| **Change amplification** | A simple change requires edits in many places | One field, seven files |
| **Cognitive load** | How much a developer must know to make a change safely | Every caller must know the five-step sequence and its order |
| **Unknown unknowns** | It isn't obvious which code must change, or what you might have missed | The call site that skipped defaults |

Unknown unknowns are the worst: the first two cost time, but this one ships bugs.

---

## 3. Deep and Shallow Modules

Picture each module as a rectangle. Its **top edge** is the **interface**: everything a caller must know to use it (signatures, preconditions, side effects, error behavior). Its **area** is the **functionality** it provides. A good module is **deep**: a small interface hiding a lot of work.

```mermaid
flowchart LR
    subgraph deep["Deep: narrow interface, much hidden"]
        di["Interface: open, read, write, close"]
        db["Hides: buffering, page cache, permissions, block allocation, scheduling, device drivers"]
        di --- db
    end
    subgraph shallow["Shallow: wide interface, little hidden"]
        si["Interface: five classes, a required call order, a global cache"]
        sb["Hides: almost nothing"]
        si --- sb
    end
```

Unix file I/O is the classic deep module: five calls hide thousands of lines of kernel machinery, and callers never learn about inodes or disk blocks. The config classes are shallow: each interface is nearly as complicated as its implementation, so splitting the work into classes added interfaces without hiding anything.

The config code, redone as one deep module:

```cpp
class Config {
public:
    static Config load(const std::filesystem::path& path);   // read, parse, validate, apply defaults
    int max_batch_size() const;
    std::chrono::milliseconds request_timeout() const;
    // ... one accessor per setting
};
```

Adding `max_batch_size` now touches one class and its test. No caller can skip a step, because callers no longer know the steps exist.

### Classitis

Splitting code into many tiny classes because "small classes are good" is how shallow designs happen; Ousterhout calls it **classitis**. Each class adds an interface that someone must learn. A class earns its existence by hiding more than its interface costs. Pass-through methods, which only forward their arguments to another object with the same signature, are its signature symptom.

---

## 4. Information Hiding and Leakage

A deep module works by **information hiding**: it keeps a design decision (a file format, a data structure, a retry policy, a protocol detail) inside itself, so no other module depends on it. If that decision changes, only that module changes.

**Information leakage** is the opposite: one design decision is reflected in two or more modules. In the config example, the format of the settings file was known to the reader, the parser, and the defaults table. Changing the format meant coordinated edits in all three, and nothing in the code said they had to stay in sync.

Two common sources of leakage:

- **Splitting by time order.** "First read, then parse, then validate" became three classes, and each one needed to know the format. Group code by the knowledge it needs, not by the order it runs.
- **Exposing internals for convenience.** A cache that returns a reference to its internal `std::unordered_map` lets callers depend on the map's iteration order and invalidation rules. Return values, or a narrow view, instead.

The fix is either to pull the shared knowledge into one module, or to merge two modules that only make sense together.

### Pull Complexity Downward

When some complexity is unavoidable, such as an edge case, a retry, or a default, it is better for one module's implementation to handle it than for every caller to. One module author dealing with the case once beats fifty callers each deciding how to handle it, half of them wrongly. `Config::load` applying defaults internally is a small example: the complexity moved down into the module, out of every call site.

---

## 5. Composition Over Inheritance

Two ways to reuse behavior:

| | Inheritance (`is-a`) | Composition (`has-a`) |
| --- | --- | --- |
| How | `class CachedStore : public Store` overrides some methods | `class CachedStore { Store& backing_; Cache cache_; }` holds collaborators |
| Coupling | The subclass depends on the base class's internals: which methods call which | The outer class depends only on collaborators' public interfaces |
| Changing the base | Can silently break subclasses | Breaks only if the public interface changes |

The danger of inheritance has a name: the **fragile base class**. Suppose a base `Store::put_all(items)` loops and calls `put(item)` for each, and a subclass overrides `put` to count writes. A later optimization makes `put_all` write in one batch without calling `put`. The subclass's counter silently stops counting `put_all` writes, though neither class's interface changed. The subclass depended on an implementation detail of its parent.

Composition avoids that: a wrapper that counts writes calls the store's public methods and counts at its own boundary. Inheritance still has its place, mainly for implementing an abstract interface (`class FileStore : public Store`), where the base has no implementation to depend on.

---

## 6. Injecting Dependencies

A module that reaches out to globals, such as the system clock, a hard-coded database client, or a singleton logger, hides those dependencies in its body:

```cpp
class LruCache {
public:
    std::optional<std::string> get(const std::string& key) {
        auto now = std::chrono::steady_clock::now();      // hidden dependency on real time
        // ... expire entries older than ttl_ ...
    }
};
```

Testing TTL expiry now requires sleeping for real, and the test is slow and flaky. **Dependency injection** passes collaborators in instead:

```cpp
class LruCache {
public:
    using Clock = std::function<std::chrono::steady_clock::time_point()>;
    LruCache(size_t capacity, std::chrono::seconds ttl, Clock now)
        : capacity_(capacity), ttl_(ttl), now_(std::move(now)) {}
    std::optional<std::string> get(const std::string& key);  // uses now_()
private:
    size_t capacity_;
    std::chrono::seconds ttl_;
    Clock now_;
};
```

A test passes a fake clock it can advance by an hour instantly; production passes `steady_clock::now`. Two benefits:

- **Deterministic tests**: time, storage, and network become values the test controls.
- **Visible dependencies**: the constructor's signature lists everything the class needs, unlike a global or a service locator, where dependencies appear only when you read the body. Each instance can also be given a different collaborator.

---

## 7. The Design Checklist, as a Map

```mermaid
flowchart TB
    change["A change touches many places"] --> sym["Symptoms: change amplification, cognitive load, unknown unknowns"]
    sym --> deep["Deep modules: narrow interface, much hidden"]
    sym --> hide["Information hiding: one decision, one module"]
    deep --> down["Pull complexity down into the module"]
    hide --> merge["Merge modules that share knowledge"]
    deep --> comp["Compose collaborators; inherit only interfaces"]
    comp --> di["Inject clocks, storage, and clients through constructors"]
```

Each tool attacks the same thing: the amount of knowledge a change requires. A design is good when the next change, whatever it is, needs to touch only one place and learn only one small interface.

---

## Further Reading

- John Ousterhout, *A Philosophy of Software Design*, 2nd edition, [local](../../../resources/books/philosophy-of-software-design.pdf): chapters 2 (the nature of complexity), 4 (modules should be deep), 5 (information hiding and leakage), 8 (pull complexity downwards), 9 (better together or better apart).
- *The C++ Programming Language*, 4th edition, [local](../../../resources/books/cpp-programming-language.pdf): chapter 20 (derived classes, abstract classes), chapter 21 (class hierarchies: implementation vs. interface inheritance).

---

## Q&A

<!-- id: des-mod-complexity-symptoms p2 -->
<details>
<summary>What are Ousterhout's three symptoms of complexity?</summary>

Change amplification, cognitive load, and unknown unknowns.
</details>

<!-- id: des-mod-unknown-unknowns p2 -->
<details>
<summary>Why are unknown unknowns the worst complexity symptom?</summary>

You can't tell what else must change, so missed edits ship as bugs.
</details>

<!-- id: des-mod-deep-vs-shallow p1 -->
<details>
<summary>Deep vs. shallow module?</summary>

Deep hides much functionality behind a small interface; shallow's interface rivals its implementation.
</details>

<!-- id: des-mod-classitis p2 -->
<details>
<summary>What is the telltale symptom of "classitis"?</summary>

Many tiny classes whose methods only forward arguments to another class.
</details>

<!-- id: des-mod-info-hiding -->
<details>
<summary>What does information hiding put inside a module, and what does that buy?</summary>

One design decision, so changing it edits only that module.
</details>

<!-- id: des-mod-info-leakage p1 -->
<details>
<summary>Reader, parser, and defaults classes all know the config file format. What problem is this?</summary>

Information leakage: one decision spread across modules, requiring synchronized edits.
</details>

<!-- id: des-mod-pull-down p1 -->
<details>
<summary>Why pull unavoidable complexity down into a module's implementation?</summary>

One author handles the case once instead of every caller handling it.
</details>

<!-- id: des-mod-composition-vs-inh -->
<details>
<summary>Why prefer composition over implementation inheritance?</summary>

Composition depends only on collaborators' public interfaces, not base-class internals.
</details>

<!-- id: des-mod-fragile-base p1 -->
<details>
<summary>A base class's <code>put_all</code> stops calling <code>put</code>, and a subclass's override silently breaks. Name it.</summary>

The fragile base class problem: subclasses depend on base implementation details.
</details>

<!-- id: des-oop-di-why -->
<details>
<summary>Why inject clocks, storage, or RPC clients via constructor instead of globals?</summary>

Lets unit tests substitute deterministic fakes without touching real time, disk, or networks.
</details>

<!-- id: des-mod-di p1 -->
<details>
<summary>Beyond testability, what does constructor injection show that a global or service locator hides?</summary>

Every dependency, listed in the constructor signature.
</details>

# Extensibility and Pragmatic Patterns

Interviewers test extensibility by adding a variant: "now support a second pricing model," "notify the audit service too," "add undo," "add retries." The tension: anticipating every variant up front produces a tangle of interfaces nobody needs, while ignoring variants produces a function that grows another `else if` with every requirement.

## 1. When You Spot This Pattern

- Two or more interchangeable algorithms: pricing rules, eviction policies, rate-limit algorithms, routing strategies.
- Several parties must react to one event: billing, audit, notifications.
- Undo, redo, replay, or an audit trail of operations.
- Cross-cutting behavior added around existing calls: retries, logging, timing, caching.

The rule throughout: **don't add a pattern until you have at least two real variants.** With one, write the plain code; the refactor to a pattern takes five minutes when the second one arrives.

## 2. V1: The Growing `if/else` and Exactly Where It Breaks

```cpp
int64_t price_cents(const Ticket& t, const std::string& mode) {
    int64_t hours = (t.exit - t.entry + 3599) / 3600;      // round up
    if (mode == "hourly") {
        return hours * 300;
    } else if (mode == "weekend") {
        return std::min<int64_t>(hours * 200, 1500);
    } else if (mode == "event") {
        return 2500;
    } else if (mode == "peak") {
        int64_t base = hours * 300;
        return is_peak(t.entry) ? base * 3 / 2 : base;
    }
    // ... 15 more branches, each added in a hurry
    throw std::invalid_argument("unknown mode");
}
```

| Problem | Effect |
| --- | --- |
| Every new rule edits this function | Every change risks breaking the other rules; reviews touch unrelated code |
| Rules can't be tested alone | A test of "weekend" runs through a 200-line function |
| Strings select behavior | A typo (`"wekend"`) fails only at runtime |
| Composite rules ("peak, but capped") | Need new branches combining old ones |

## 3. Step-by-Step Evolution

### 3.1 Strategy: One Interface, Many Algorithms

A **strategy** is an interchangeable algorithm behind a common signature. In modern C++ the lightest form is a callable:

```cpp
using PricingRule = std::function<int64_t(const Ticket&)>;

int64_t hours_of(const Ticket& t) { return (t.exit - t.entry + 3599) / 3600; }

PricingRule hourly(int64_t cents)          { return [=](const Ticket& t) { return hours_of(t) * cents; }; }
PricingRule flat(int64_t cents)            { return [=](const Ticket&)   { return cents; }; }
PricingRule capped(PricingRule r, int64_t cap) {
    return [r = std::move(r), cap](const Ticket& t) { return std::min(r(t), cap); };
}

// Configuration, not code changes:
std::unordered_map<std::string, PricingRule> rules = {
    {"hourly",  hourly(300)},
    {"weekend", capped(hourly(200), 1500)},
    {"event",   flat(2500)},
};
```

Adding a rule adds one line; existing rules never change. Each rule is a small function testable on its own, and `capped` shows that rules compose. Use a small abstract class instead of `std::function` when a strategy needs several methods or its own state (an eviction policy with `on_access`, `on_insert`, `victim`).

### 3.2 Observer: Notify Without Coupling

The parking lot must tell billing, audit, and a display board when a car exits. Calling each directly from `exit()` means every new listener edits `exit()`. With an **observer** (publish-subscribe inside one process), the lot only announces the event:

```cpp
class EventBus {
public:
    using Handler = std::function<void(const ExitEvent&)>;
    void subscribe(Handler h) {
        std::lock_guard<std::mutex> g(mu_);
        handlers_.push_back(std::move(h));
    }
    void publish(const ExitEvent& e) {
        std::vector<Handler> snapshot;
        { std::lock_guard<std::mutex> g(mu_); snapshot = handlers_; }
        for (auto& h : snapshot) {
            try { h(e); } catch (...) { /* log; one bad handler mustn't stop the others */ }
        }
    }
private:
    std::mutex mu_;
    std::vector<Handler> handlers_;
};
```

Two details prevent the classic bugs: handlers run **outside the lock** (a handler that subscribes another handler, or calls back into the lot, doesn't deadlock), and one handler throwing doesn't skip the rest. A slow handler still delays `publish`; when that matters, handlers enqueue work for their own thread.

### 3.3 Command: Operations as Values

**Undo** in a text editor needs to reverse what an operation did. Represent each operation as an object that knows how to apply and reverse itself:

```cpp
struct Command {
    virtual ~Command() = default;
    virtual void apply(std::string& doc) = 0;
    virtual void undo(std::string& doc) = 0;
};

struct Insert : Command {
    size_t pos; std::string text;
    Insert(size_t p, std::string t) : pos(p), text(std::move(t)) {}
    void apply(std::string& d) override { d.insert(pos, text); }
    void undo(std::string& d) override  { d.erase(pos, text.size()); }
};

class Editor {
public:
    void run(std::unique_ptr<Command> c) { c->apply(doc_); undo_.push_back(std::move(c)); redo_.clear(); }
    void undo() { if (undo_.empty()) return; undo_.back()->undo(doc_); redo_.push_back(std::move(undo_.back())); undo_.pop_back(); }
    void redo() { if (redo_.empty()) return; redo_.back()->apply(doc_); undo_.push_back(std::move(redo_.back())); redo_.pop_back(); }
private:
    std::string doc_;
    std::vector<std::unique_ptr<Command>> undo_, redo_;
};
```

Trace on `"ab"`: `Insert(1, "X")` → `"aXb"`; `undo` → `"ab"`; `redo` → `"aXb"`; a new command clears the redo stack, because redoing an old future after a new edit would apply it to a document it was never meant for. The same command list doubles as an audit log, or a replay log for recovery.

### 3.4 Decorator: Wrap Behavior Around a Call

Retries, timing, and logging around an HTTP client shouldn't be pasted into every call site. A **decorator** wraps an object with the same interface and adds one behavior:

```cpp
using Fetch = std::function<Response(const Request&)>;

Fetch with_retry(Fetch inner, int attempts) {
    return [=](const Request& r) {
        for (int i = 1;; ++i) {
            Response resp = inner(r);
            if (resp.status < 500 || i == attempts) return resp;
            std::this_thread::sleep_for(std::chrono::milliseconds(100 << i));   // backoff
        }
    };
}
Fetch with_timing(Fetch inner, Metrics& m);   // same shape

Fetch client = with_timing(with_retry(raw_http_fetch, 3), metrics);
```

Each wrapper does one thing, and the stack is assembled in one place. Order matters: timing outside retry measures total time including retries; inside, it measures each attempt.

```mermaid
flowchart LR
    CALL["Caller"] --> T["with_timing"] --> R["with_retry"] --> RAW["raw_http_fetch"]
    LOT["Lot.exit()"] --> BUS["EventBus.publish (handlers run unlocked)"]
    BUS --> B["Billing"]
    BUS --> A["Audit"]
    BUS --> D["Display board"]
```

## 4. Decision Table: Choosing Between Approaches

| Need | Pattern | Lightest form | Don't use it when |
| --- | --- | --- | --- |
| Interchangeable algorithms | Strategy | `std::function` / callable | There's only one algorithm |
| Many reactions to one event | Observer | Vector of callbacks, invoked unlocked | One listener that never changes: call it directly |
| Undo, redo, replay, audit | Command | Small interface with `apply` / `undo` | Operations are never reversed or recorded |
| Add behavior around calls | Decorator | Function returning a wrapped function | One call site: just write the code there |
| Choosing an implementation by name | Plain map from name to factory | `unordered_map<string, std::function<...>>` | A `FactoryFactory` hierarchy |

## 5. Hard Interviewer Follow-Ups

**"Why `std::function` instead of an abstract base class?"** Fewer types to write, and lambdas compose (`capped(hourly(200), 1500)`). Choose a class when the strategy needs several related methods or owns state across calls; `std::function` has a small allocation and indirect-call cost that rarely matters at this scale.

**"An observer unsubscribes during `publish`."** With the snapshot, it may still receive the current event; it won't receive later ones. If that's not acceptable, `unsubscribe` can mark the handler inactive and `publish` checks the flag before calling.

**"Undo for a delete: what does the command store?"** The deleted text and its position, captured when `apply` runs, so `undo` can reinsert exactly what was removed.

**"How do you prevent a retry decorator from retrying a non-idempotent POST?"** The decorator only retries requests marked idempotent (or carrying an idempotency key), and only on retryable statuses (5xx, timeouts), never on 4xx.

**"Isn't this over-engineering for an interview?"** It is if done up front. Write the `if/else` for one or two cases; when the interviewer adds the third, refactor to a strategy map and say why. That sequence is what they want to see.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #04 (rate limiter: [breakdown](../problems/05-rate-limiter-library.md)), #13 (parking lot: [breakdown](../problems/07-parking-lot-and-booking-engine.md)), #02 (cache policies: [breakdown](../problems/08-lru-lfu-cache-engine.md)), #06 (text editor), #16 (feature flags).

## Further Reading

- John Ousterhout, *A Philosophy of Software Design*, 2nd edition, [local](../../../resources/books/philosophy-of-software-design.pdf): chapters 4 (modules should be deep), 5 (information hiding), 7 (§7.3 decorators), 9 (better together or better apart), and 19 (§19.1 inheritance, §19.5 design patterns).
- Scott Meyers, *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Item 12 (`override`), Items 18–20 (`unique_ptr` / `shared_ptr` / `weak_ptr`), Item 31 (avoid default capture modes).
- [Refactoring.Guru: Design Patterns in C++](https://refactoring.guru/design-patterns/cpp) (Strategy, Observer, Decorator, Command, State) and [Abseil Tips of the Week](https://abseil.io/tips/).

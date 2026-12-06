# State Machines and Invariants

Most domain objects in a machine-coding round have a lifecycle: an order is placed, paid, shipped, refunded; a booking is held, confirmed, released. The tension: modeling that lifecycle as a handful of booleans is the fastest thing to type, and it lets the object reach states that mean nothing.

## 1. When You Spot This Pattern

- The prompt lists steps: "a user can reserve, then pay, then cancel before shipping."
- Some operations are only legal in some states ("you can't refund an unpaid order").
- Fields that only make sense in one state: a tracking number, a refund ID, a hold expiry.
- The interviewer's Part 2 adds a new state ("partially refunded," "on hold for review").

## 2. V1: Boolean-Flag Soup and Exactly Where It Breaks

```cpp
struct Order {
    bool is_paid = false;
    bool is_shipped = false;
    bool is_cancelled = false;
    bool is_refunded = false;
    std::string tracking_number;   // only meaningful if shipped
};

void cancel(Order& o) {
    if (!o.is_shipped) o.is_cancelled = true;
}

void ship(Order& o, std::string tracking) {
    if (o.is_paid) { o.is_shipped = true; o.tracking_number = std::move(tracking); }
}
```

Four booleans give $2^4 = 16$ combinations; a real order has about six legal ones. Trace a race between support tooling and the warehouse:

| Step | Support tool | Warehouse | Flags |
| --- | --- | --- | --- |
| 1 | `cancel(o)`: not shipped, so `is_cancelled = true` | | paid, cancelled |
| 2 | | `ship(o, "1Z...")`: paid, so ship | **paid, shipped, cancelled** |

`ship` checked only `is_paid`; nobody remembered it should also check `is_cancelled`. Every function must know every illegal combination, and the next developer adds a fifth flag and forgets one check. A second bug class: `is_refunded && !is_paid` is representable, and a reporting job counts it as a refund of money never received.

## 3. Step-by-Step Evolution

### 3.1 One State, One Transition Function

Replace the flags with a single state and list the legal transitions explicitly:

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Paid: pay
    Created --> Cancelled: cancel
    Paid --> Shipped: ship
    Paid --> Refunded: refund before shipping
    Shipped --> Refunded: refund after return
```

```cpp
enum class State { Created, Paid, Shipped, Cancelled, Refunded };
enum class Event { Pay, Ship, Cancel, Refund };

std::optional<State> next(State s, Event e) {
    switch (s) {
        case State::Created:
            if (e == Event::Pay)    return State::Paid;
            if (e == Event::Cancel) return State::Cancelled;
            break;
        case State::Paid:
            if (e == Event::Ship)   return State::Shipped;
            if (e == Event::Refund) return State::Refunded;
            break;
        case State::Shipped:
            if (e == Event::Refund) return State::Refunded;
            break;
        case State::Cancelled:
        case State::Refunded:
            break;                       // terminal
    }
    return std::nullopt;                 // illegal transition
}
```

Every mutation goes through `next`. Replay the race: the support tool moves `Paid → ?` with `Cancel`, which isn't in the table, so it fails loudly instead of creating a contradiction. "Paid, shipped, and cancelled" can't be stored, because there's no value of `State` that means it.

The transition table is also the test plan: one test per legal edge, one per illegal pair.

### 3.2 State-Specific Data With `std::variant`

The tracking number still sits on every order, valid only sometimes. Put each state's data inside the state itself:

```cpp
struct Created   {};
struct Paid      { std::string payment_id; };
struct Shipped   { std::string payment_id; std::string tracking; };
struct Cancelled {};
struct Refunded  { std::string payment_id; std::string refund_id; };

using OrderState = std::variant<Created, Paid, Shipped, Cancelled, Refunded>;

class Order {
public:
    void ship(std::string tracking) {
        auto* p = std::get_if<Paid>(&state_);
        if (!p) throw std::logic_error("ship: order is not paid");
        state_ = Shipped{p->payment_id, std::move(tracking)};
    }
    std::optional<std::string> tracking() const {
        if (auto* s = std::get_if<Shipped>(&state_)) return s->tracking;
        return std::nullopt;
    }
private:
    OrderState state_ = Created{};
};
```

Asking for a tracking number now requires actually holding a `Shipped`. A `Refunded` order always has a `payment_id`, so "refunded but never paid" can't exist. In Python, the same idea is a small dataclass per state, with the order holding one of them.

Use the plain `enum` when states carry no data; use the variant when they do.

### 3.3 Invariants, Checked Where They Can't Be Skipped

An **invariant** is a fact that must hold after every operation: "seats held + seats sold + seats free = capacity," "a ledger entry's lines sum to zero." Two habits enforce them cheaply:

- **Single entry point.** All mutations go through a few public methods, so there are few places the invariant can break.
- **Assert at the end of each mutation** in debug builds and tests:

```cpp
void Venue::check_invariant() const {
    assert(free_ + held_ + sold_ == capacity_);
}
```

A test that runs a few thousand random operations and calls `check_invariant()` after each one catches most state bugs in seconds.

```mermaid
flowchart LR
    API["Public methods: pay, ship, cancel, refund"] --> T["next(state, event)"]
    T -->|"legal"| S["New state with its own data (variant)"]
    T -->|"illegal"| E["Error, state unchanged"]
    S --> INV["check_invariant() in tests and debug builds"]
```

## 4. Decision Table: Choosing Between Approaches

| Situation | Use | Avoid |
| --- | --- | --- |
| 3+ lifecycle steps, some operations illegal in some states | `enum` + one `next` function | Independent booleans |
| States carry different data | `std::variant` of per-state structs | Optional fields valid only sometimes |
| Two states only (on/off) | A `bool` is fine | Ceremony |
| Persisted state shared by processes | One state column + conditional update `WHERE state = 'Paid'` | Read, check in code, then write |
| Many entity types with similar lifecycles | A generic transition table `map<pair<State, Event>, State>` | Copy-pasted switch statements |

## 5. Hard Interviewer Follow-Ups

**"Add a 'partially refunded' state."** Add one enum value (or variant alternative) and its edges in `next`. The compiler, with `-Wswitch`, flags every `switch` that doesn't handle it, which is exactly the list of places to update.

**"Two threads call `ship` and `cancel` at once."** The transition function makes each change legal in isolation; concurrent calls still need the read-check-write to be atomic. Guard the object with a mutex, or, if state is stored in a database, use a conditional update so only one transition from `Paid` succeeds.

**"How do you audit how an order reached its state?"** Record every applied event, `(order_id, from, event, to, timestamp)`, in an append-only log as transitions happen. The state machine makes this trivial because every change passes through one function.

**"Why throw on an illegal transition instead of ignoring it?"** Ignoring hides bugs: a warehouse system that silently skips `ship` on a cancelled order never learns its data is wrong. Fail loudly at the boundary and let the caller decide.

**"Isn't `std::variant` overkill?"** For an order with a tracking number and a refund ID, it removes a class of bugs for ~20 lines. For a light switch, yes; use the enum.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #13 (parking lot: [breakdown](../problems/07-parking-lot-and-booking-engine.md)), #03 (filesystem: [breakdown](../problems/02-in-memory-filesystem.md)), #14 (elevator), #15 (expense ledger).

## Further Reading

- John Ousterhout, *A Philosophy of Software Design*, 2nd edition, [local](../../../resources/books/philosophy-of-software-design.pdf): chapter 10 (define errors out of existence).
- Scott Meyers, *Effective Modern C++*, [local](../../../resources/books/effective-modern-cpp.pdf): Item 10 (scoped enums), Item 11 (deleted functions), Item 18 (`std::unique_ptr`).
- [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines): section `I` (Interfaces) and `C.2` (invariants).

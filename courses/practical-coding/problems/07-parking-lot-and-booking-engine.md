# Parking Lot and Booking Engine

Read after attempting [PRACTICE.md](../PRACTICE.md) #13. Patterns: [state machines](../patterns/01-state-machines-and-invariants.md), [extensibility](../patterns/03-extensibility-and-pragmatic-patterns.md), [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md).

The parking lot is the classic object-oriented design question, and the classic way to fail it is to spend 30 minutes drawing class hierarchies and never ship working code. The same allocation core (find a free unit that fits, assign it exactly once, price the stay, free it) also covers venue seats, meeting rooms, and hotel rooms.

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | A car enters and gets a ticket for a free spot, or is refused when full; on exit it pays and the spot frees |
| 2 | Motorcycle, compact, and large spots; a vehicle fits its own size or larger; assign the nearest suitable spot; several pricing rules |
| 3 | Several entry and exit gates operate concurrently; a spot is never assigned twice |

**Semantics to pin down:**

- Which spot when several fit? Smallest size that fits (save large spots for large vehicles), then nearest to the entrance.
- A plate already inside can't enter again.
- Pricing: per started hour, with an optional daily cap; different rates per spot size.
- Exiting with an unknown or already-used ticket is an error.

**Design driver.** Allocation must be fast and exactly-once under concurrency, and pricing must change without touching allocation.

## 2. Domain Model and API

Four types carry the whole problem:

```cpp
enum class Size { Motorcycle = 0, Compact = 1, Large = 2 };   // ordered: fits any spot >= its size
struct Spot { int id; Size size; int distance; };
struct Ticket { std::uint64_t id; std::string plate; Spot spot; TimePoint entry; };
using Pricing = std::function<std::int64_t(const Ticket&, TimePoint exit)>;

class Lot {
public:
    std::optional<Ticket> enter(const std::string& plate, Size vehicle);
    std::int64_t exit(std::uint64_t ticket_id);                // returns the fee in cents
};
```

## 3. V1: The Over-Engineered Hierarchy, and the Plain One

The textbook answer looks like this:

| Layer | Classes |
| --- | --- |
| Vehicles | `Vehicle`, `Car`, `Motorcycle`, `Truck`, `VehicleFactory` |
| Spots | `ParkingSpot`, `CompactSpot`, `LargeSpot`, `MotorcycleSpot`, `SpotFactory` |
| Structure | `ParkingLot`, `Level`, `Floor`, `Entrance`, `Exit` |
| Behavior | `ParkingStrategy`, `PaymentProcessor`, `TicketManager` |

Eighteen classes, most with no behavior. `Car` and `Motorcycle` differ only in a size value; three spot subclasses differ only in a size value. Every new vehicle type adds a class and a factory branch, and the half hour is gone before anything parks.

The plain V1 for Part 1, a list of free spots and a map of active tickets:

```cpp
class Lot {
public:
    explicit Lot(int spots) { for (int i = 0; i < spots; ++i) free_.push_back(i); }
    std::optional<int> enter() {
        if (free_.empty()) return std::nullopt;
        int s = free_.back(); free_.pop_back();
        return s;
    }
    void exit(int spot) { free_.push_back(spot); }
private:
    std::vector<int> free_;
};
```

Size, pricing, and concurrency are absent, but each will be added as one focused change, which is the point.

## 4. Part 2: Sizes, Nearest Spot, and Pricing Rules

### Sizes Are Data, Not Classes

A vehicle's size is an enum value, and "fits" is a comparison: a vehicle of size $s$ can use any spot of size $\geq s$. No subclass is needed for any of it.

### Nearest Spot in $O(\log n)$

Keep one **min-heap per spot size**, ordered by distance from the entrance. `enter` tries the vehicle's own size first, then each larger size, and pops the top of the first non-empty heap. `exit` pushes the spot back into its size's heap, where it becomes available as nearest-first again.

Trace a lot with spots `0: compact, distance 5`, `1: compact, distance 1`, `2: large, distance 3`, `3: motorcycle, distance 2`:

| Event | Compact heap | Large heap | Assigned |
| --- | --- | --- | --- |
| Start | `[1 (d1), 0 (d5)]` | `[2]` | — |
| Car A enters | `[0]` | `[2]` | spot 1 (nearest compact) |
| Car B enters | `[]` | `[2]` | spot 0 |
| Car C enters | `[]` | `[]` | spot 2 (compacts full: falls back to large) |
| Car D enters | `[]` | `[]` | refused |
| Car A exits | `[1]` | `[]` | — |
| Car D enters | `[]` | `[]` | spot 1 |

### Pricing as Composable Strategies

Pricing varies independently of allocation, so it's a function passed in: `Pricing` takes the ticket and exit time and returns cents. Rules compose:

```cpp
Pricing standard = capped(hourly(300), 2000);                      // $3/hour, $20/day max
Pricing sized    = by_size({hourly(100), hourly(300), hourly(500)}); // per spot size
```

Adding a peak-hour surcharge or an event flat fee is one more small function; `Lot` never changes. Amounts are integer cents, never floating point.

## 5. Part 3: Concurrent Gates

### What Breaks

Two gates share the lot. If assignment reads "is there a free spot?" and then removes it as separate steps:

| Step | Gate 1 | Gate 2 | Compact heap |
| --- | --- | --- | --- |
| 1 | `top()` → spot 7 | | `[7, ...]` |
| 2 | | `top()` → spot 7 | `[7, ...]` |
| 3 | `pop()`, ticket for 7 | | `[...]` |
| 4 | | `pop()`, ticket for 7 (and silently drops another spot) | |

Two cars on spot 7, and a different spot vanished from the heap.

### Make Each Step Atomic, Without Nesting Locks

- **Peek-and-pop under one lock.** Each size's heap has its own mutex; `top` and `pop` happen together under it. Gates competing for different sizes don't block each other.
- **Plate reservation first.** "Is this plate already inside?" is also check-then-act: two gates reading the same plate could both admit it. `enter` inserts the plate into the `inside_` set under the ticket lock before allocating, failing if it's already there, and removes it again if no spot is found.
- **No lock nesting.** `enter` and `exit` never hold a heap lock and the ticket lock at the same time, so there's no lock order to get wrong and no deadlock.
- **Pricing outside every lock.** The strategy is user-supplied code; it runs after all locks are released.

The concurrency test runs 8 gates admitting 800 cars into 500 spots and checks that exactly 500 tickets were issued with no spot repeated, under ThreadSanitizer.

```mermaid
flowchart LR
    G1["Gate 1"] -->|"reserve plate"| T["tickets_mu: active tickets + plates inside"]
    G2["Gate 2"] -->|"reserve plate"| T
    G1 -->|"pop nearest of smallest fitting size"| H["Per-size heaps, each with its own mutex"]
    G2 --> H
    X["Exit gate"] -->|"remove ticket"| T
    X -->|"push spot back"| H
    X -->|"no lock held"| P["Pricing strategy"]
```

### Final Code

```cpp
#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <functional>
#include <mutex>
#include <optional>
#include <queue>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

using TimePoint = std::chrono::steady_clock::time_point;
using Clock = std::function<TimePoint()>;

enum class Size { Motorcycle = 0, Compact = 1, Large = 2 };     // ordered: a vehicle fits any spot >= its size

struct Spot { int id; Size size; int distance; };                // distance from the entrance
struct Ticket { std::uint64_t id; std::string plate; Spot spot; TimePoint entry; };

using Pricing = std::function<std::int64_t(const Ticket&, TimePoint exit)>;

inline std::int64_t hours_started(const Ticket& t, TimePoint exit) {
    auto mins = std::chrono::duration_cast<std::chrono::minutes>(exit - t.entry).count();
    return std::max<std::int64_t>(1, (mins + 59) / 60);
}
inline Pricing hourly(std::int64_t cents) {
    return [=](const Ticket& t, TimePoint exit) { return hours_started(t, exit) * cents; };
}
inline Pricing capped(Pricing inner, std::int64_t cap) {
    return [=](const Ticket& t, TimePoint exit) { return std::min(inner(t, exit), cap); };
}
inline Pricing by_size(std::array<Pricing, 3> per_size) {
    return [=](const Ticket& t, TimePoint exit) { return per_size[static_cast<int>(t.spot.size)](t, exit); };
}

class Lot {
public:
    Lot(const std::vector<Spot>& spots, Pricing pricing, Clock now)
        : pricing_(std::move(pricing)), now_(std::move(now)) {
        for (const Spot& s : spots) free_[static_cast<int>(s.size)].heap.push(s);
    }

    // Smallest spot size that fits, nearest spot of that size. nullopt: full, or plate already inside.
    std::optional<Ticket> enter(const std::string& plate, Size vehicle) {
        {
            std::lock_guard<std::mutex> g(tickets_mu_);
            if (!inside_.insert(plate).second) return std::nullopt;   // reserve the plate atomically
        }
        for (int sz = static_cast<int>(vehicle); sz < 3; ++sz) {
            std::optional<Spot> spot;
            {
                std::lock_guard<std::mutex> g(free_[sz].mu);            // pop is atomic per size
                if (!free_[sz].heap.empty()) { spot = free_[sz].heap.top(); free_[sz].heap.pop(); }
            }
            if (spot) {
                std::lock_guard<std::mutex> g(tickets_mu_);
                Ticket t{next_id_++, plate, *spot, now_()};
                active_.emplace(t.id, t);
                return t;
            }
        }
        std::lock_guard<std::mutex> g(tickets_mu_);
        inside_.erase(plate);                                            // no spot: release the reservation
        return std::nullopt;
    }

    std::int64_t exit(std::uint64_t ticket_id) {
        Ticket t;
        {
            std::lock_guard<std::mutex> g(tickets_mu_);
            auto it = active_.find(ticket_id);
            if (it == active_.end()) throw std::invalid_argument("unknown or used ticket");
            t = std::move(it->second);
            active_.erase(it);
            inside_.erase(t.plate);
        }
        {
            std::lock_guard<std::mutex> g(free_[static_cast<int>(t.spot.size)].mu);
            free_[static_cast<int>(t.spot.size)].heap.push(t.spot);
        }
        return pricing_(t, now_());                                      // strategy runs with no lock held
    }

private:
    struct ByDistance {
        bool operator()(const Spot& a, const Spot& b) const { return a.distance > b.distance; }
    };
    struct FreeList {
        std::mutex mu;
        std::priority_queue<Spot, std::vector<Spot>, ByDistance> heap;   // nearest on top
    };

    Pricing pricing_;
    Clock now_;
    std::array<FreeList, 3> free_;
    std::mutex tickets_mu_;                                              // never held with a FreeList lock
    std::unordered_map<std::uint64_t, Ticket> active_;
    std::unordered_set<std::string> inside_;
    std::uint64_t next_id_ = 1;
};
```

### Tests

```cpp
using namespace std::chrono_literals;
TimePoint t{};
Lot lot({{0, Size::Compact, 5}, {1, Size::Compact, 1}, {2, Size::Large, 3}, {3, Size::Motorcycle, 2}},
        capped(hourly(300), 2000), [&] { return t; });

auto a = lot.enter("CAR-A", Size::Compact);
assert(a && a->spot.id == 1);                          // nearest compact
auto b = lot.enter("CAR-B", Size::Compact);
assert(b && b->spot.id == 0);
auto c = lot.enter("CAR-C", Size::Compact);
assert(c && c->spot.id == 2);                          // compacts full: falls back to large
assert(!lot.enter("CAR-D", Size::Compact));            // nothing left that fits
assert(!lot.enter("CAR-A", Size::Compact));            // already inside
auto m = lot.enter("MOTO-1", Size::Motorcycle);
assert(m && m->spot.id == 3);

t += 90min;
assert(lot.exit(a->id) == 600);                        // 2 hours started
t += 24h;
assert(lot.exit(b->id) == 2000);                       // capped
auto d = lot.enter("CAR-D", Size::Compact);
assert(d && d->spot.id == 1);                          // freed nearest spot is reused first

// Concurrency: 8 gates, 800 cars, 500 spots: exactly 500 tickets, no spot assigned twice
std::vector<Spot> many;
for (int i = 0; i < 500; ++i) many.push_back({i, Size::Compact, i});
Lot big(many, hourly(300), [&] { return t; });
std::mutex seen_mu;
std::unordered_set<int> seen;
std::vector<std::thread> gates;
for (int g = 0; g < 8; ++g)
    gates.emplace_back([&, g] {
        for (int i = 0; i < 100; ++i)
            if (auto tk = big.enter("G" + std::to_string(g) + "-" + std::to_string(i), Size::Compact)) {
                std::lock_guard<std::mutex> lk(seen_mu);
                assert(seen.insert(tk->spot.id).second);
            }
    });
for (auto& th : gates) th.join();
assert(seen.size() == 500);
```

## 6. Complexity and Edge Cases

| Operation | Time |
| --- | --- |
| `enter` | $O(k \log n)$ for $k$ spot sizes tried; $k \le 3$ |
| `exit` | $O(\log n)$ plus pricing |
| Memory | $O(\text{spots} + \text{active tickets})$ |

Edge cases to test aloud: exactly one minute parked (one hour charged); exit with a used ticket (error, and the spot isn't pushed twice); a lot with no spots of some size; a motorcycle when only large spots remain; the same plate at two gates simultaneously.

## 7. What Interviewers Probe Next

**"Multiple levels and entrances."** Distance becomes per entrance: keep one heap per (entrance, size), or one heap per level with levels tried nearest-first. A spot freed must be pushed back into every entrance's heap that lists it, so a single ordered set per size with entrance-specific scoring is often simpler.

**"Reservations for a future time slot (a booking engine)."** Each unit gets a sorted set of booked intervals; a booking succeeds if the requested interval overlaps none of them, checked and inserted under the unit's lock. Holds add a state machine: `HELD` with an expiry, then `CONFIRMED` or released.

**"Display free counts per level in real time."** Maintain counters updated on every enter and exit (atomics or under the same locks), and publish changes to listeners outside the locks.

**"Lost ticket."** Look up the active ticket by plate (add a plate → ticket ID index) and charge the maximum daily rate.

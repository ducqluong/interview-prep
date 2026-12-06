# Software Engineering and Resilience

The engineering skills that keep code changeable and services standing: deep modules, state machines, and invariants; API contracts and zero-downtime evolution; testing from unit tests to deterministic simulation; debugging and code review; and the physics of overload, from tail amplification to rate limiting and circuit breakers.

## Supplemental Sources

- [A Philosophy of Software Design, 2nd edition](../../resources/books/philosophy-of-software-design.pdf)
- [Software Engineering at Google](https://abseil.io/resources/swe-book)
- [Google SRE Book](https://sre.google/sre-book/table-of-contents/)
- [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/)
- [Amazon Builders' Library](https://aws.amazon.com/builders-library/)
- [Google Engineering Practices](https://google.github.io/eng-practices/)

## Modules

| # | Module | Lessons |
| --- | --- | --- |
| 01 | Software design and modularity | 1. [Deep modules and abstraction](01-software-design-and-modularity/01-deep-modules-and-abstraction.md)<br>2. [State machines, error design, and domain invariants](01-software-design-and-modularity/02-state-machines-and-error-design.md) |
| 02 | API contracts and evolution | 1. [API contracts, idempotent mutations, and pagination](02-api-contracts-and-evolution/01-api-contracts-and-pagination.md)<br>2. [Compatibility and zero-downtime migrations](02-api-contracts-and-evolution/02-compatibility-and-migrations.md) |
| 03 | Testing, verification, and debugging | 1. [Testing, fakes, and deterministic simulation](03-testing-verification-and-debugging/01-testing-fakes-and-simulation.md)<br>2. [Debugging, code review, and design docs](03-testing-verification-and-debugging/02-debugging-code-review-and-rfcs.md) |
| 04 | Overload physics and resilience | 1. [Tail amplification, capacity math, and cascading failures](04-overload-physics-and-resilience/01-tail-amplification-and-cascading-failures.md)<br>2. [Backpressure, load shedding, rate limiting, and circuit breakers](04-overload-physics-and-resilience/02-backpressure-shedding-and-rate-limiting.md) |

## Core Concepts

<span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> core · <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> production/interview fluency · <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> specialized/advanced.

### 1. Modular Design
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Complexity symptoms: change amplification, cognitive load, unknown unknowns
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Deep vs. shallow modules & classitis
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Information hiding vs. information leakage
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Pulling complexity downward
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Composition over implementation inheritance & the fragile base class
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Constructor dependency injection (fakes, visible dependencies)

### 2. State, Errors & Invariants
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Explicit state machines vs. boolean flags
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> One transition function; conditional state updates in SQL
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Per-state data with `std::variant`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Defining errors out of existence
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Errors that must stay loud (`fsync`, invalid amounts, checksums)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Double-entry ledgers: zero-sum entries
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Integer minor units, never floating point, for money
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Append-only reversals

### 3. API Contracts
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> HTTP method semantics & idempotency
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> 4xx vs. 5xx vs. 429 retry semantics
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Offset pagination costs and drift
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Keyset (cursor) pagination with a unique tiebreaker
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Idempotency keys + request hash in one transaction; `409` on mismatch
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Hard limits on page and body size

### 4. Compatibility & Migrations
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Backward vs. forward compatibility in rolling deploys and rollbacks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Protobuf field numbers as the contract; safe vs. breaking changes
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Reserved field numbers; JSON tolerant readers
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Expand-contract migrations, step by step
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Dual-writing after the read switch for safe rollback

### 5. Testing
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Test pyramid & testing behavior, not implementation
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Fakes vs. stubs vs. mocks; tautological mocks
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Property-based testing & shrinking
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Differential testing against an oracle
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Coverage-guided fuzzing under sanitizers
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Deterministic simulation testing & its injectable-dependency prerequisite

### 6. Debugging & Code Review
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `git bisect` (log₂ N) & `git bisect run`
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Reproduce, isolate, hypothesize, test
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Dangling views to temporaries
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Locks held across I/O; `while` around condition waits
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Ignored partial writes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> N+1 queries
- <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> Design-doc structure: non-goals, alternatives, failure modes, rollout

### 7. Tails & Capacity
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Fan-out tail amplification (1 − 0.99^k)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Hedged requests and their limits
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Back-of-the-envelope numbers (seconds/day, peak factors, bandwidth, per-node QPS)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> When not to add a CDN, queue, cache, or object store
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Little's Law and in-flight growth
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Retry storms, goodput collapse, & cascading failure
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Unbounded queues

### 8. Overload Defenses
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Token bucket vs. leaky bucket
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Fixed-window boundary bursts vs. sliding windows
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Atomic distributed limiting with Redis Lua
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Local token leasing
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Fail-open vs. fail-closed limiters
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> `429` + `Retry-After`
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Backpressure & load shedding (priority, cheapest boundary)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> LIFO / CoDel under backlog
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Circuit breaker states
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Bulkheads & graceful degradation

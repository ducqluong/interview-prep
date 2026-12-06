# Practical Coding Practice

Work one prompt for 45 minutes with the routine in [README.md](README.md): clarify, model, ship a tested V1, then take the Part 2 and Part 3 twists. Write compiling modern C++ or Python. Don't open a breakdown before attempting its prompt.

## Tier 1: Core Data and Domain Engines

| # | Prompt | Part 2 / Part 3 twists | Breakdown |
| --- | --- | --- | --- |
| 01 | In-memory key-value store | `BEGIN` / `COMMIT` / `ROLLBACK`, nested; then TTL with an injectable clock and thread safety | [breakdown](problems/01-in-memory-kv-transactions.md) |
| 02 | LRU / LFU cache | Switch eviction policy without touching callers; then TTL and a sharded thread-safe wrapper | [breakdown](problems/08-lru-lfu-cache-engine.md) |
| 03 | In-memory filesystem | `mkdir -p`, `ls`, rename, path normalization; then hard links, symlinks with cycle detection, and per-directory locking | [breakdown](problems/02-in-memory-filesystem.md) |
| 04 | Extensible rate limiter library | Swap token bucket and sliding window per rule; then per-key locking and bounded memory for idle keys | [breakdown](problems/05-rate-limiter-library.md) |
| 05 | Spreadsheet dependency engine | Formulas referencing cells; then cycle detection and efficient recalculation on change | [breakdown](problems/06-spreadsheet-engine.md) |
| 06 | Text editor buffer | Insert, delete, cursor moves; then undo/redo and multiple cursors | — |

## Tier 2: Concurrency and Systems Components

| # | Prompt | Part 2 / Part 3 twists | Breakdown |
| --- | --- | --- | --- |
| 07 | Delayed and recurring task scheduler | Worker pool and cancellation by handle; then recurring tasks and graceful shutdown | [breakdown](problems/03-thread-safe-task-scheduler.md) |
| 08 | In-memory pub-sub broker | Slow subscribers mustn't block publishers; then consumer groups, acknowledgments, retries, and a dead-letter queue | [breakdown](problems/04-in-memory-pubsub-broker.md) |
| 09 | Bounded connection pool | Acquire with timeout; then health checks, eviction of broken connections, and fairness among waiters | — |
| 10 | Multi-threaded web crawler | Deduplication and a depth limit; then per-host politeness delays and clean shutdown when the frontier empties | — |
| 11 | Async job runner with dependencies | Run jobs when their dependencies finish (a DAG); then retries with backoff and failure propagation to dependents | — |
| 12 | Write-ahead log reader and writer | Length-prefixed records with checksums; then crash recovery that truncates a torn tail | — |

## Tier 3: Domain LLD, Live Debugging, and Refactoring

| # | Prompt | Part 2 / Part 3 twists | Breakdown |
| --- | --- | --- | --- |
| 13 | Parking lot / venue booking | Multiple spot sizes and pricing rules; then concurrent gates without double assignment | [breakdown](problems/07-parking-lot-and-booking-engine.md) |
| 14 | Elevator dispatch controller | Several elevators, direction-aware assignment; then priority calls and an out-of-service elevator | — |
| 15 | Expense-splitting ledger (Splitwise) | Equal, exact, and percentage splits in integer cents; then simplifying debts to the fewest transfers | — |
| 16 | Feature-flag and rule engine | Rules over user attributes; then percentage rollouts that stay stable per user, and rule changes without restarts | — |
| 17 | Bug-squash drill | Given an unfamiliar cache or connection pool with a failing concurrency test and a slow memory leak: find and fix both, and add regression tests | — |
| 18 | Refactoring drill | Given a 400-line billing function that calls the clock, the database, and an email API directly: add characterization tests, extract seams, then add a new discount rule safely | — |

## Ordering

Each tier assumes the previous one. Within a tier, prompts are ordered so each adds one new idea:

- Tier 1 builds data structures with exact semantics: overlays (01), two coordinated structures (02), trees and paths (03), interchangeable algorithms (04), graphs (05), and command history (06).
- Tier 2 adds threads: timed waiting (07), decoupling producers from consumers (08), blocking with timeouts (09), coordinating many workers (10), dependency ordering (11), and durability (12).
- Tier 3 adds messy domains and unfamiliar code: allocation under contention (13), scheduling policy (14), money (15), configuration (16), and working in someone else's code (17, 18).

Prompts without a breakdown are practiced the same way; review them with the AI interviewer prompt in [README.md](README.md).

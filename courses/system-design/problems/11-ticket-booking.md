# Ticket Booking

Read after attempting [PRACTICE.md](../PRACTICE.md) #09. Patterns: [handling contention](../patterns/03-handling-contention.md), [async workflows](../patterns/06-async-workflows-and-jobs.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Browse events and see a seat map with availability.
- Select seats, hold them for 10 minutes while paying, then confirm.
- A flash sale: one stadium show goes on sale at 10:00.

**Non-functional**

- **Never sell the same seat twice.**
- Holds expire on time and return seats to sale.
- The system stays up when demand is 20× supply, and treats buyers fairly.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Seats | Given | 50,000 |
| Buyers at 10:00 | Given | ~1,000,000 |
| Seat-map refreshes | 1 M buyers × 1 refresh every ~5 s | ~200,000 reads/s |
| Hold attempts in the first minute | Most buyers click within seconds | Tens of thousands/s, concentrated on the best seats |
| Successful buyers | ~50,000 ÷ ~3 seats per order | ~17,000 orders |

**Design driver.** Two forces: a hard correctness rule (exactly one buyer per seat) under extreme contention on a few rows, and a demand spike 20× the supply that would overwhelm any database if let in all at once.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Seat` | `event_id`, `seat_id`, `section`, `price_minor`, `status` (AVAILABLE, HELD, SOLD), `hold_id`, `hold_expires_at` | PK `(event_id, seat_id)` |
| `Hold` | `hold_id`, `user_id`, `event_id`, `seat_ids`, `expires_at`, `state` (ACTIVE, CONVERTED, EXPIRED) | PK `hold_id` |
| `Order` | `order_id`, `hold_id`, `payment_id`, `state` | PK `order_id`; unique `hold_id` |

```http
GET  /v1/events/{id}/seatmap                                → 200 (cached, may be seconds old)
POST /v1/events/{id}/holds      Idempotency-Key: ...  {"seat_ids": ["A12", "A13"]}
     → 201 {"hold_id": "h_55", "expires_at": "10:10:00"}  |  409 {"unavailable": ["A13"]}
POST /v1/holds/{id}/checkout    Idempotency-Key: ...  {"payment_method": "pm_..."}  → 202
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    B["Buyers"] --> API["Booking API"]
    API --> DB[("PostgreSQL: seats")]
```

**Path.** Read the seat's status; if available, mark it sold and create the order:

```sql
SELECT status FROM seats WHERE event_id = 7 AND seat_id = 'A12';   -- app checks 'AVAILABLE'
UPDATE seats SET status = 'SOLD' WHERE event_id = 7 AND seat_id = 'A12';
```

**Where it breaks.** Two buyers, one seat:

| Step | Buyer A | Buyer B | Seat A12 |
| --- | --- | --- | --- |
| 1 | `SELECT` → AVAILABLE | | AVAILABLE |
| 2 | | `SELECT` → AVAILABLE | AVAILABLE |
| 3 | `UPDATE` → SOLD, create order | | SOLD |
| 4 | | `UPDATE` → SOLD, create order | SOLD, **two orders** |

And at 10:00, a million buyers loading the seat map send ~200,000 queries/s to the same primary that must process the seat writes, which saturates both.

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 A Seat State Machine With Conditional Updates

**Fix.** Seats move through explicit states, and every transition is a conditional update that succeeds only from the expected state:

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> HELD: hold created
    HELD --> SOLD: payment confirmed for this hold
    HELD --> AVAILABLE: hold expired or released
```

Creating a hold for several seats, in one transaction:

```sql
BEGIN;
UPDATE seats
SET status = 'HELD', hold_id = :hold, hold_expires_at = now() + interval '10 minutes'
WHERE event_id = 7 AND seat_id IN ('A12', 'A13')
  AND (status = 'AVAILABLE' OR (status = 'HELD' AND hold_expires_at < now()))
RETURNING seat_id;
-- fewer rows than requested → ROLLBACK and return 409 with the missing seats
INSERT INTO holds (hold_id, user_id, event_id, seat_ids, expires_at, state) VALUES (...);
COMMIT;
```

Replay the race: A's update changes A12 to HELD; B's update waits on the row lock, then re-evaluates its `WHERE` against HELD-and-not-expired, matches zero rows, and B gets a 409. Exactly one winner.

Two details:

- **Lazy expiry.** The `OR (status = 'HELD' AND hold_expires_at < now())` clause treats an expired hold as available the moment it expires, so correctness never depends on a background job running on time. A sweeper still releases expired holds periodically, so the seat map shows them as available.
- **Deadlocks.** Two buyers holding overlapping multi-seat sets (A wants A12, A13; B wants A13, A12) can lock rows in opposite orders. Lock in a fixed order (`ORDER BY seat_id`, for example via `SELECT ... FOR UPDATE` sorted by seat before the update), so both lock A12 first and one simply waits.

### 4.2 Surviving the Flash Sale: Waiting Room and Cached Seat Map

**What breaks.** Even with correct holds, a million buyers hitting the booking tier at once means 200k seat-map reads/s and tens of thousands of hold attempts/s, almost all contending for the same few hundred front-row seats.

**Fix 1: a virtual waiting room.** Buyers arriving for the sale enter a queue (served from a CDN-fronted page, cheap to scale). The queue admits buyers into the booking tier at a controlled rate, say 5,000 active shoppers at a time, issuing each a **signed admission token** (a short-lived token signed by the queue service, which the booking API verifies without a database lookup). Requests without a valid token are turned away at the edge.

| Without waiting room | With waiting room |
| --- | --- |
| 1 M concurrent users on the booking tier | ~5,000 active; the rest see their queue position |
| Database sized for the spike, or it falls over | Database sized for 5,000 shoppers |
| Fastest clickers and bots win | Order of arrival (or a randomized lottery at open) |

**Fix 2: serve the seat map from a cache.** The seat map is read far more than it changes. Build it from the database every second or two into Redis (and a CDN for the static layout); buyers see availability a second or two old. That's safe because the map is only a hint: the conditional update in 4.1 is the authority, and a stale "available" seat simply returns 409 when held.

### 4.3 Payment vs. Hold Expiry

**What breaks.** The hold expires at 10:10:00. The buyer paid at 10:09:50, but the payment provider's confirmation webhook arrives at 10:10:20; meanwhile another buyer held the seat at 10:10:05.

| Time | Event | Seat A12 |
| --- | --- | --- |
| 10:00:00 | Buyer A holds, `hold_id = h_55`, expires 10:10:00 | HELD by h_55 |
| 10:09:50 | A submits payment | HELD by h_55 |
| 10:10:05 | Hold expired; buyer B holds A12 as `h_61` | HELD by h_61 |
| 10:10:20 | Webhook: A's payment succeeded | ? |

**Fix.** Confirmation is a conditional update tied to the specific hold:

```sql
UPDATE seats SET status = 'SOLD'
WHERE event_id = 7 AND seat_id IN (:seats) AND status = 'HELD' AND hold_id = 'h_55';
```

At 10:10:20 this matches zero rows, because the seat now belongs to `h_61`. The system knows A's hold was lost and **refunds A automatically** rather than overwriting B. To make this rare, checkout extends the hold by a short grace period (say 2 minutes) when payment is submitted, so a payment in progress isn't cut off by expiry; the conditional update still guards correctness if the provider is slower than that.

The checkout itself follows the outbox pattern: the API commits `order PENDING` plus an outbox row, a worker calls the payment provider with the order ID as its idempotency key, and the webhook's handler runs the conditional update above, so retried webhooks have no second effect.

### Final Production Architecture

```mermaid
flowchart LR
    B["Buyers"] --> CDN["CDN: waiting-room page, static seat layout"]
    CDN --> WR["Waiting room: admits ~5,000 at a time, signed admission tokens"]
    WR --> API["Booking API: verifies token"]
    API -->|"seat map reads"| SM["Seat-map cache (Redis), rebuilt every 1–2 s"]
    API -->|"conditional holds in seat_id order"| DB[("Seats + holds + orders + outbox")]
    DB --> W["Outbox worker"] -->|"order id as idempotency key"| PSP["Payment provider"]
    PSP -->|"webhook: SOLD only if still held by this hold_id, else refund"| API
    SWEEP["Expiry sweeper: releases expired holds"] -.-> DB
    DB -.-> SM
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| Primary database | All holds and checkouts | Synchronous replica, automatic failover; waiting room pauses admission |
| Seat-map cache | Map unavailable | Serve a slightly older snapshot; holds still correct |
| Sweeper stalls | Expired holds look taken on the map | Lazy expiry keeps holds correct; alert on sweeper lag |
| Payment provider slow | Holds near expiry | Grace extension on checkout; automatic refund if the hold was lost |
| Bots | Unfair access | Waiting-room tokens bound to session; per-account and per-card limits |

**Alert on:** double-sale invariant (any seat with two `CONVERTED` holds: should be impossible); checkout success rate and refund-for-lost-hold count; waiting-room admission rate versus booking-tier latency.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 10 M buyers | Waiting room scales on the CDN; admission rate unchanged |
| Many concurrent shows | Shard seats by `event_id`; each hot show isolated on its own shard |
| General-admission tickets (no seat numbers) | Inventory counter with a conditional decrement, split into buckets to spread row locks |
| Resale marketplace | Same state machine with ownership transfer as a conditional update |

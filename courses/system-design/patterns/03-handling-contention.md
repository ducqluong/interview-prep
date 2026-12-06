# Handling Contention

When many requests try to change the same thing at once (the last seat, one account balance, a limited coupon), correctness depends on exactly one of them winning. The tension: the strongest protection (locking everything) destroys throughput, while the fastest (no coordination) oversells, double-charges, or deadlocks.

## 1. When You Spot This Pattern

- "Two users click Book on the last seat at the same time."
- Money moves: no double charge, no overdraft, no lost update to a balance.
- Limited inventory under a spike: 50,000 tickets, 1,000,000 buyers.
- A step calls an external system (a payment provider) that is slow and may time out.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Client"] --> API["Booking API"]
    API --> DB[("PostgreSQL")]
```

The API reads, checks, and writes as three steps:

```sql
SELECT seats_left FROM events WHERE id = 7;          -- app checks seats_left > 0
UPDATE events SET seats_left = 0 WHERE id = 7;       -- writes the computed value
INSERT INTO bookings (event_id, user_id) VALUES (7, ?);
```

Two buyers, one seat left:

| Step | Buyer A | Buyer B | `seats_left` |
| --- | --- | --- | --- |
| 1 | `SELECT`: 1 | | 1 |
| 2 | | `SELECT`: 1 | 1 |
| 3 | Check 1 > 0: OK | | 1 |
| 4 | | Check 1 > 0: OK | 1 |
| 5 | `UPDATE` to 0, insert booking | `UPDATE` to 0, insert booking | 0, **two bookings** |

Each request was correct alone. The gap between read and write let both pass the check. Retries make it worse: a client that times out and resends books a second seat, or charges a card twice.

## 3. Step-by-Step Evolution

### 3.1 Make Check-and-Write One Operation

The database can do the check and the write atomically, under the row's lock:

```sql
UPDATE events SET seats_left = seats_left - 1
WHERE id = 7 AND seats_left > 0;
-- 1 row updated: you got the seat. 0 rows: sold out.
```

Buyer B's `UPDATE` waits for A's to finish, then re-evaluates `seats_left > 0` against the new value and updates nothing. Three ways to get this guarantee:

| Method | How | Best when |
| --- | --- | --- |
| **Atomic conditional update** | The check lives in the `WHERE` clause | The whole decision fits in one statement |
| **Pessimistic lock** | `SELECT ... FOR UPDATE` locks the row; others wait until commit | The decision needs several reads and writes in one transaction, and contention is high |
| **Optimistic version check** | Read `version = 7`; `UPDATE ... SET version = 8 WHERE id = ? AND version = 7`; 0 rows means someone else won, so reread and retry | Contention is low (most attempts succeed first time) |

The decision boundary is the conflict rate: with optimistic checks, each conflict wastes a full attempt, so above roughly 10–20% conflicts, waiting on a lock is cheaper than retrying.

### 3.2 Lock in a Fixed Order

A transfer locks both accounts. Two transfers in opposite directions:

| Step | Transfer A → B | Transfer B → A |
| --- | --- | --- |
| 1 | Lock account A | |
| 2 | | Lock account B |
| 3 | Wait for B (held) | |
| 4 | | Wait for A (held): **deadlock** |

The database detects the cycle and aborts one, but under load this happens constantly. Lock rows in a canonical order, ascending ID, so both transfers try A first and one simply waits:

```sql
SELECT * FROM accounts WHERE id IN (:from, :to) ORDER BY id FOR UPDATE;
```

### 3.3 Idempotency and the Outbox, in One Transaction

Two more problems remain: a retried request must not act twice, and the slow external call (charging a card) must not happen inside the transaction. Holding row locks and a database connection during a 3-second payment call means 1,000 concurrent checkouts hold 1,000 connections, and the pool (typically a few hundred) runs dry; and if the charge succeeds and the commit then fails, the customer pays for nothing on record.

The fix commits the decision, the request's identity, and the intent to call out, all together, and makes the call afterward:

```sql
BEGIN;
INSERT INTO idempotency_keys (key, request_hash, booking_id)
  VALUES (:key, :hash, :id);                           -- UNIQUE(key): a retry fails here
UPDATE events SET seats_left = seats_left - 1 WHERE id = 7 AND seats_left > 0;
INSERT INTO bookings (id, event_id, user_id, state) VALUES (:id, 7, :user, 'HELD');
INSERT INTO outbox (event_id, type, payload) VALUES (:eid, 'charge', :payload);
COMMIT;
```

A retry with the same key hits the unique constraint and returns the stored result; a reused key with a different request body (`request_hash` mismatch) returns `409 Conflict`. A separate worker reads the **outbox** table (rows written in the same transaction as the state change, so they exist if and only if the change committed) and calls the payment provider with the same key, so the provider also deduplicates.

### 3.4 Timed Holds, and Locks Across Services

A buyer needs minutes to pay, so the seat is **held**, not sold: state `HELD` with `hold_expires_at`. Payment success moves it `HELD → SOLD` with a conditional update (`WHERE state = 'HELD' AND hold_id = ?`); an expired hold is treated as available by anyone checking `hold_expires_at < now()`.

When the contended resource isn't in one database, a lock service grants a lease. A lease alone is unsafe: a holder can pause (a long garbage-collection pause) past its expiry, another client gets the lease, and the first wakes up and writes anyway. A **fencing token** fixes it: every grant carries a number that increases, every write includes it, and the resource rejects any write with a token lower than one it has already seen.

```mermaid
flowchart LR
    C["Client + Idempotency-Key"] --> API["API"]
    API --> TX["One DB transaction: conditional update in id order, idempotency key, outbox row"]
    TX --> DB[("Primary DB")]
    DB --> W["Outbox worker"]
    W -->|"same idempotency key"| EXT["Payment provider"]
    EXT -->|"result"| API
    SWEEP["Hold expiry: HELD past hold_expires_at counts as free"] -.-> DB
```

## 4. Decision Table: Choosing Between Approaches

| Situation | Use | Avoid |
| --- | --- | --- |
| Decrement a counter if positive | Atomic conditional `UPDATE` | Read-then-write in app code |
| Multi-row decision, high contention | `SELECT ... FOR UPDATE` in id order | Optimistic retries (retry storms) |
| Multi-row decision, low contention | Version compare-and-set | Long-held locks |
| Retries possible | Idempotency key + request hash, same transaction | Dedupe tables written separately |
| Slow external call | Commit, then outbox worker calls out | Calling out inside the transaction |
| Resource outside one database | Lease + fencing token checked by the resource | Lease alone |

## 5. Hard Interviewer Follow-Ups

**"Why not just use Serializable isolation?"** It also prevents the oversell, by aborting one of the conflicting transactions, but every abort must be retried, and under heavy contention most transactions abort. A conditional update on one row achieves the same correctness with no aborts.

**"10,000 buyers for 100 items: the row lock becomes the bottleneck."** Every buyer queues on one row. Split inventory into buckets (`stock_0..stock_9`, each with 10 items) so buyers lock different rows, or admit buyers through a queue so only a few hundred compete at a time.

**"The idempotency key insert and the booking are separate statements. What if it crashes between them?"** They're in the same transaction, so either both commit or neither does. Writing the key in a separate transaction is exactly the bug: a crash between them leaves a booking with no key (the retry books again) or a key with no booking.

**"The payment webhook arrives after the hold expired and someone else took the seat."** The conditional `UPDATE ... WHERE state = 'HELD' AND hold_id = ?` matches zero rows, so the system knows the hold was lost and refunds automatically rather than overwriting the new owner's seat.

**"Why can't the client check its lease before writing?"** The pause can happen between the check and the write reaching storage. Only the storage receiving the write can compare tokens reliably.

**"How do you test this?"** Run many concurrent clients against one seat and assert exactly one success; inject crashes between statements; replay the same request with the same key and assert one effect.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #09 (booking: [breakdown](../problems/11-ticket-booking.md)), #17 (payments ledger: [breakdown](../problems/03-payments-ledger.md)), #19 (active-active payments: [breakdown](../problems/06-active-active-payments.md)), #02 (rate limiter: [breakdown](../problems/02-rate-limiter.md)).

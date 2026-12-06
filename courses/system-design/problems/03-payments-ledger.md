# Payments Double-Entry Ledger

Read after attempting [PRACTICE.md](../PRACTICE.md) #17. Patterns: [handling contention](../patterns/03-handling-contention.md), [async workflows](../patterns/06-async-workflows-and-jobs.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Charge a customer and credit a merchant, minus a platform fee.
- Refunds, wallet balances, payouts to merchants.
- Full, auditable history for every account.

**Non-functional**

- **No money lost or invented, ever.**
- Safe under client retries, crashes at any point, and payment-provider timeouts.
- Strongly consistent balances; API p99 < 300 ms (excluding the external provider).

| Quantity | Calculation | Result |
| --- | --- | --- |
| Peak transactions | Given | 5,000/s |
| Ledger lines | ~3 per transaction (customer, merchant, fee) | ~15,000 rows/s |
| Daily rows at peak rate | 15,000 × 86,400 | ~1.3 B |
| Storage | 1.3 B × ~200 B | ~260 GB/day, partition by time |
| Hot accounts | Platform fee account | Credited by every transaction: 5,000 writes/s on one account |

**Design driver.** Correctness under retries and partial failure dominates: every design choice exists to make money movements exactly-once in effect and fully auditable, and the one hot fee account is the main throughput constraint.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `JournalEntry` | `tx_id`, `type` (charge, refund, payout), `state`, `created_at` | PK `tx_id` |
| `LedgerLine` | `tx_id`, `account_id`, `amount_minor` (`int64`), `currency` | PK `(tx_id, account_id)`; index `(account_id, created_at)`; append-only |
| `Account` | `account_id`, `currency`, `balance_minor`, `version` | PK `account_id` |
| `IdempotencyKey` | `key`, `request_hash`, `tx_id`, `response` | PK `key` (unique) |
| `Outbox` | `event_id`, `type`, `payload`, `published_at` | PK `event_id` |

```http
POST /v1/payments
Idempotency-Key: 8b1f0c6e-...
{"amount_minor": 5000, "currency": "USD", "source": "card_42", "merchant": "m_17"}
→ 201 {"payment_id": "tx_901", "state": "PENDING"}
→ 409 if the key was used for a different request

POST /v1/refunds         Idempotency-Key: ...   {"payment_id": "tx_901", "amount_minor": 5000}
GET  /v1/accounts/{id}/lines?after=<cursor>&limit=100
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    C["Client"] --> API["Payment API"]
    API --> DB[("PostgreSQL: accounts(balance)")]
    API --> PSP["Payment provider (card network)"]
```

**Path.** Inside one database transaction: subtract from the customer's balance, add to the merchant's, call the provider to charge the card, commit.

```sql
BEGIN;
UPDATE accounts SET balance = balance - 50.00 WHERE id = 'customer_42';
UPDATE accounts SET balance = balance + 48.50 WHERE id = 'merchant_17';
-- call the payment provider here, wait 1–5 s
COMMIT;
```

It works in a demo and fails three ways in production:

| Failure | Trace |
| --- | --- |
| No audit trail, inexact money | Balances are overwritten in place: when one is wrong, nothing records how it got that way. `0.10 + 0.20` in floating point is `0.30000000000000004`, and fractions of a cent accumulate |
| Double charge on retry | The provider charges the card, the response to the client is lost, the client retries, and the card is charged again |
| Pool exhaustion and orphaned charges | The transaction holds row locks and a connection for the 1–5 s provider call. 1,000 concurrent payments hold 1,000 connections; the pool (a few hundred) runs out. And if the charge succeeds but the commit fails, the customer is charged with no record |

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Double-Entry Accounting With Integer Minor Units

**Fix.** Never store a balance as the only truth. Every movement is a **journal entry** made of **ledger lines** whose signed amounts sum to exactly zero:

| `tx_id` | `account_id` | `amount_minor` | Meaning |
| --- | --- | --- | --- |
| `tx_901` | `customer_42` | −5000 | Customer pays $50.00 |
| `tx_901` | `merchant_17` | +4850 | Merchant receives $48.50 |
| `tx_901` | `platform_fees` | +150 | Platform earns $1.50 |

$-5000 + 4850 + 150 = 0$: money moved, none appeared or vanished. Amounts are **integers in the currency's smallest unit** (cents), with the currency stored alongside, so arithmetic is exact. Lines are **append-only**: a refund never edits `tx_901`; it appends `tx_902` with the opposite signs. Any balance can be recomputed by summing an account's lines, and the history shows every change.

The cached balance is updated in the same transaction as the lines, so it can't drift:

```sql
BEGIN;
INSERT INTO ledger_lines (tx_id, account_id, amount_minor, currency) VALUES
  ('tx_901', 'customer_42', -5000, 'USD'),
  ('tx_901', 'merchant_17',  4850, 'USD'),
  ('tx_901', 'platform_fees', 150, 'USD');
UPDATE accounts SET balance_minor = balance_minor + v.delta
FROM (VALUES ('customer_42', -5000), ('merchant_17', 4850), ('platform_fees', 150)) AS v(id, delta)
WHERE accounts.account_id = v.id;
COMMIT;
```

A check before commit (or a deferred constraint) rejects any entry whose lines don't sum to zero.

### 4.2 Exactly-Once Effects: State Machine, Idempotency, Outbox

**What breaks.** Retries and the provider call inside the transaction.

**Fix.** Model a payment as an explicit state machine, and split the work into two short transactions with the provider call between them, outside any transaction:

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> PENDING: hold recorded, outbox event written
    PENDING --> POSTED: provider approves
    PENDING --> FAILED: provider declines or times out terminally
    POSTED --> REVERSED: refund entry appended
```

Transaction 1 records the intent, the request identity, and the work to do, atomically:

```sql
BEGIN;
INSERT INTO idempotency_keys (key, request_hash, tx_id) VALUES (:key, :hash, 'tx_901');
INSERT INTO journal_entries (tx_id, type, state) VALUES ('tx_901', 'charge', 'PENDING');
INSERT INTO outbox (event_id, type, payload) VALUES (:eid, 'charge_card', :json);
COMMIT;   -- locks released; nothing external has happened yet
```

- A retry with the same key violates the unique constraint; the API returns the stored response for `tx_901`.
- The same key with a different body (`request_hash` mismatch) returns `409 Conflict`, catching a client bug that reuses keys.

A worker reads the **outbox** table (its rows exist exactly when transaction 1 committed) and calls the provider, passing `tx_901` as the provider's own idempotency key, so a retried call can't charge twice. The provider's answer (a response, or later a webhook) is recorded in transaction 2: append the ledger lines and move the entry with a conditional update, `UPDATE journal_entries SET state = 'POSTED' WHERE tx_id = 'tx_901' AND state = 'PENDING'`, which does nothing if a duplicate webhook already did it.

If the provider times out, the payment stays `PENDING` and is resolved by a status poll or the webhook, never by guessing.

### 4.3 Concurrency, Deadlocks, and the Hot Fee Account

**Deadlocks.** Two transfers lock accounts in opposite orders:

| Step | Transfer A → B | Transfer B → A |
| --- | --- | --- |
| 1 | Lock A | |
| 2 | | Lock B |
| 3 | Wait for B | |
| 4 | | Wait for A: deadlock |

Fix: lock every account a transaction touches in ascending `account_id` order (`SELECT ... WHERE account_id IN (...) ORDER BY account_id FOR UPDATE`), then check `balance_minor >= amount` before debiting. Both transfers lock A first; one waits, none deadlock.

**Hot account.** Every transaction credits `platform_fees`. 5,000 updates/s on one row serialize behind its lock, and with ~2 ms per locked update, one row sustains ~500/s. Split it into 32 sub-accounts `platform_fees_0` … `platform_fees_31`, credit a random one per transaction (~156 writes/s each), and report the fee balance as their sum. The sub-accounts are internal; nothing external ever sees them.

### 4.4 Reconciliation With the Outside World

Internal correctness ends at the provider. A webhook can be lost, or the provider can settle with a different fee:

| Internal ledger | Provider's daily settlement file | Result |
| --- | --- | --- |
| `tx_901` POSTED, $50.00 | `tx_901` settled, $50.00 | Match |
| `tx_905` PENDING (webhook lost) | `tx_905` settled, $20.00 | Mismatch: post it |
| `tx_910` POSTED, fee $1.50 | `tx_910` settled, fee $1.80 | Mismatch: append an adjustment entry |

A daily job matches every internal entry against the settlement file; mismatches become exception records, repaired automatically when the rule is clear and routed to a person otherwise. Repairs are new journal entries, never edits.

### Final Production Architecture

```mermaid
flowchart LR
    C["Client + Idempotency-Key"] --> API["Payment API: state machine"]
    API -->|"txn 1: key + PENDING entry + outbox"| DB[("Ledger DB: lines, accounts, keys, outbox")]
    DB --> RELAY["Outbox worker"]
    RELAY -->|"tx_id as provider idempotency key"| PSP["Payment provider"]
    PSP -->|"response / webhook"| API
    API -->|"txn 2: lines, accounts in id order, PENDING to POSTED"| DB
    REC["Daily reconciliation"] --> DB
    REC --> SET["Settlement files"]
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| Crash between transactions 1 and 2 | Payment stuck `PENDING` | Outbox worker retries the provider call idempotently; sweeper polls status of old `PENDING` entries |
| Provider outage | New charges can't complete | Entries stay `PENDING`; circuit breaker stops hammering the provider; clients see `PENDING` |
| Lost webhook | Entry not posted | Status polling plus daily reconciliation |
| Ledger DB primary failure | All writes | Synchronous replica in another zone, automatic failover; RPO = 0 within the region |
| Client retry storm | Load, not correctness | Idempotency keys make retries cheap lookups |

**Alert on:** count and age of `PENDING` entries; reconciliation mismatch count; any journal entry whose lines don't sum to zero (should be impossible; page immediately).

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 50,000 TPS | Shard the ledger by `account_id`; cross-shard transfers use holds and a saga, or a distributed SQL database |
| Ledger growth | Time-partitioned tables; periodic balance snapshots so verification sums only recent lines |
| Many currencies | Currency per account; conversions as explicit entries against FX accounts |
| Regional outages | Active-passive per region with in-region synchronous replication |

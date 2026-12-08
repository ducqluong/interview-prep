# Distributed Transactions, Sagas, and the Outbox

A single database makes a multi-row change atomic with one transaction. Once the rows live on different shards, or in different services with their own databases, nothing does that for free. This lesson builds two-phase commit and traces exactly where it blocks, then covers the alternatives most service architectures actually use: sagas with compensation, and the outbox and change-data-capture patterns that make "update the database and publish an event" atomic.

---

## 1. Two Shards, One Transfer

A transfer moves $100 from an account on shard A to an account on shard B. Each shard can make its own change atomic, but the pair must happen together:

| Outcome | Shard A | Shard B | Result |
| --- | --- | --- | --- |
| Both commit | −100 | +100 | Correct |
| Both abort | — | — | Correct; the transfer simply failed |
| Only A commits | −100 | — | $100 destroyed |
| Only B commits | — | +100 | $100 created |

The last two rows must be impossible, even if any machine crashes at any moment. Each shard deciding on its own can't guarantee that: A can't know whether B will succeed.

---

## 2. Two-Phase Commit

**Two-phase commit** (2PC) adds a **coordinator** that collects a vote from every participating shard before anyone commits.

```mermaid
sequenceDiagram
    participant C as Coordinator
    participant A as Shard A
    participant B as Shard B
    Note over C: Phase 1: prepare
    C->>A: prepare(tx42)
    C->>B: prepare(tx42)
    A-->>C: YES (changes in WAL, locks held)
    B-->>C: YES (changes in WAL, locks held)
    Note over C: Write COMMIT(tx42) to coordinator's own log: point of no return
    Note over C: Phase 2: commit
    C->>A: commit(tx42)
    C->>B: commit(tx42)
    A-->>C: ack
    B-->>C: ack
```

**Phase 1 (prepare).** Each participant does all the work of the transaction, then votes. Voting **YES** is a promise: "I can commit this no matter what, even if I crash and restart." To keep it, the participant must write its changes and a prepare record to its WAL with `fsync`, and **keep holding the row locks**, since releasing them would let another transaction change rows it has promised to commit. Voting NO aborts the transaction.

**The decision.** If every vote is YES, the coordinator writes `COMMIT` to its own durable log. That write is the **point of no return**: from then on the transaction will commit, and the coordinator will keep retrying phase 2 until every participant acknowledges. Any NO vote, or a timeout waiting for votes, leads to `ABORT`.

**Phase 2 (commit).** The coordinator sends the decision; each participant applies it, releases its locks, and acknowledges.

### Where 2PC Blocks

Trace the coordinator crashing at each point:

| Crash point | Participants' state | What they can do |
| --- | --- | --- |
| Before sending all prepares | Some have done the work, none voted | Abort on their own after a timeout: no promise was made |
| After A voted YES, before the decision was logged | A is **in doubt** | Nothing safe: B may have voted NO (so abort is right) or YES (and the coordinator may be about to commit) |
| After `COMMIT` was logged, before phase 2 arrived | A and B are in doubt | Nothing safe without asking: the decision exists only on the coordinator's disk |
| After phase 2 reached everyone | Done | — |

An in-doubt participant can neither commit nor abort, so it **holds its row locks until the coordinator recovers**, possibly minutes or hours. Every other transaction touching those rows stalls behind it. A recovering coordinator reads its log: a logged `COMMIT` is resent; no decision means abort.

### Removing the Single Point of Failure

The blocking comes from the decision living on one machine. Google Spanner makes the coordinator, and every participant, a Paxos-replicated group: if the coordinator's leader dies, another replica has the decision log and finishes phase 2. That costs extra consensus round trips per transaction, but no transaction blocks on a single crashed machine.

---

## 3. Why Microservices Avoid 2PC

Across independent services, each with its own database, 2PC rarely fits:

- **No prepare hook.** A payment provider's REST API, a search index, or another team's service doesn't offer "do the work, hold your locks, wait for my decision."
- **Locks held across the network.** Every participant holds its locks for at least a full round of messages, and for the length of any coordinator outage. Across HTTP calls between services, that destroys throughput.
- **Coupled availability.** Any participant being down aborts or blocks every transaction it takes part in.

The alternative gives up atomic isolation and builds the multi-service action out of local transactions instead.

---

## 4. Sagas

A **saga** splits a multi-service action into a sequence of local transactions $T_1, T_2, \dots, T_n$, each committed independently in its own service. If step $T_k$ fails, the saga runs **compensating transactions** $C_{k-1}, \dots, C_1$ in reverse order, each semantically undoing an earlier step.

An order saga, where the payment step fails:

| Step | Service | Action | Status |
| --- | --- | --- | --- |
| $T_1$ | Orders | Create order as `PENDING` | Committed |
| $T_2$ | Inventory | Reserve 2 units of SKU A12 | Committed |
| $T_3$ | Payments | Charge card | **Declined** |
| $C_2$ | Inventory | Release the 2 reserved units | Committed |
| $C_1$ | Orders | Mark order `CANCELLED` | Committed |

Compensation is a new forward action, not a rollback: you can't un-send an email, but you can send a correction; you can't delete a charge, but you can refund it. Every compensating action must also be idempotent, because it will be retried after failures too.

### Choreography vs. Orchestration

| Style | How | Works well | Breaks down |
| --- | --- | --- | --- |
| **Choreography** | Each service publishes an event; the next service listens and acts | 2–3 steps, loosely coupled teams | Past 3–4 steps: no single place shows the flow, failures are hard to trace, and event chains can loop |
| **Orchestration** | A central workflow engine (such as Temporal) calls each step and triggers compensations | Long or branching flows; clear visibility and retries | One more stateful component to run |

### What Sagas Give Up: Isolation

Each local step commits immediately, so other requests see the intermediate states. Between $T_2$ and $C_2$ above, another customer was told SKU A12 had 2 fewer units in stock, and might have been refused. A saga gives eventual atomicity (it ends all-done or all-compensated), not isolation. Designs make the intermediate states explicit and safe to observe: the order shows `PENDING`, inventory shows "reserved" separately from "sold," and nothing irreversible happens until the step that can't fail.

---

## 5. Never Call Out Inside a Transaction

A payment service is tempted to write:

```sql
BEGIN;
UPDATE orders SET status = 'PAID' WHERE id = 981;
-- call the card network's HTTP API here, wait for approval
COMMIT;
```

The card network takes 2 seconds, or 30 when it is struggling. For that whole time, the transaction holds the order row's lock and one database connection. Under load, the connection pool runs out and every request in the service stalls on the slowest external dependency. Worse, if the API call succeeds but the commit then fails, the card is charged for an order the database says is unpaid.

The safe sequence commits first, calls out second:

1. In one local transaction: mark the order `PENDING` and record the intent to charge (an outbox row, below).
2. Outside any transaction: call the payment provider with an idempotency key.
3. In a second local transaction: mark the order `PAID` or `FAILED` based on the result.

---

## 6. Dual Writes, the Outbox, and CDC

The checkout service updates an order in its database and publishes `OrderPaid` to Kafka so shipping, email, and analytics react:

```cpp
db.execute("UPDATE orders SET status = 'PAID' WHERE id = 981");
kafka.publish("orders", OrderPaid{981});   // the process crashes before this line
```

That is a **dual write**: two separate systems updated by two separate calls. A crash between them leaves the database saying "paid" and no event ever published, so the order never ships. Reversing the order just flips the failure: an event for a payment the database never recorded.

### The Transactional Outbox

Write the event into the **same database, in the same local transaction**, as the state change:

```sql
BEGIN;
UPDATE orders SET status = 'PAID' WHERE id = 981;
INSERT INTO outbox (event_id, topic, payload) VALUES ('e-5531', 'orders', '{"order":981,"type":"OrderPaid"}');
COMMIT;
```

Either both rows commit or neither does. A separate **relay** process reads unpublished outbox rows, publishes them to Kafka, and marks them sent. If the relay crashes after publishing but before marking a row, it publishes that row again on restart: delivery is **at least once**, so consumers deduplicate by `event_id`.

```mermaid
flowchart LR
    app["Service handler"] --> tx["One local transaction: UPDATE orders + INSERT outbox"]
    tx --> db[("Database")]
    db -->|"poll outbox, or tail the WAL"| relay["Relay / Debezium"]
    relay -->|"at-least-once"| k["Kafka topic"]
    k --> consumers["Consumers: dedup by event_id"]
```

### Change Data Capture

**Change data capture** (CDC) skips the outbox table: a connector such as Debezium reads the database's own replication log (the PostgreSQL WAL or MySQL binlog) and publishes every committed row change as an event. The database's log becomes the single source of truth for the stream. The trade-off: consumers receive raw row changes in the database's schema, whereas an outbox lets the service publish deliberately designed events.

---

## 7. Reconciliation

Even with perfect local transactions, a payments system's database is not the whole truth. The card network might process a charge whose webhook never arrives, or settle a different fee than expected. So payment systems run **reconciliation**: daily, they compare their own ledger against the settlement files from banks and providers, line by line, and flag every mismatch for automated repair or a human. Distributed correctness ends at your own boundary; reconciliation is how you check across it.

---

## 8. Choosing

| Need | Mechanism | Cost |
| --- | --- | --- |
| Atomic writes across shards of one database | 2PC, ideally over replicated coordinators (Spanner, CockroachDB) | Locks held across rounds; blocking without replication |
| A business flow across services | Saga with compensations | No isolation; intermediate states visible |
| Update state and notify others | Transactional outbox or CDC | At-least-once delivery; consumers must dedup |
| Agreement with external systems | Idempotent calls outside transactions + reconciliation | Delayed detection of mismatches |

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 8 ("Distributed Transactions": two-phase commit, distributed transactions across different systems, exactly-once message processing revisited).
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 13 (distributed transactions: two-phase commit, three-phase commit, Spanner).
- Garcia-Molina and Salem, ["Sagas"](https://www.cs.cornell.edu/andru/cs711/2002fa/reading/sagas.pdf), SIGMOD 1987.
- Chris Richardson, [Microservices patterns: transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html) and [saga](https://microservices.io/patterns/data/saga.html).

---

## Q&A

<!-- id: ds-tx-2pc-phases -->
<details>
<summary>Phase 1 (Prepare) vs. Phase 2 (Commit) in Two-Phase Commit (2PC)?</summary>

Phase 1 flushes WAL, holds locks, and votes YES/NO; Phase 2 persists and broadcasts Commit/Abort.
</details>

<!-- id: ds-tx-2pc-yes-promise p1 -->
<details>
<summary>What durable promise does a 2PC participant make before voting YES in Phase 1?</summary>

Flush changes to its WAL and hold row locks until Phase 2 arrives, surviving crashes.
</details>

<!-- id: ds-tx-2pc-point-of-no-return p1 -->
<details>
<summary>What is the exact point of no return in Two-Phase Commit?</summary>

When the coordinator writes COMMIT to its own WAL after all participants vote YES.
</details>

<!-- id: ds-tx-2pc-blocking p1 -->
<details>
<summary>Why does a coordinator crash after Phase 1 block 2PC participants indefinitely?</summary>

In-doubt participants can neither commit nor abort, holding row locks until the coordinator recovers.
</details>

<!-- id: ds-tx-2pc-over-raft p2 -->
<details>
<summary>How does Spanner prevent a 2PC coordinator crash from blocking shards?</summary>

Replicates both the coordinator and every shard as Paxos consensus groups for automatic failover.
</details>

<!-- id: ds-tx-2pc-microservices-why-not -->
<details>
<summary>Why is 2PC rarely viable across independent microservices?</summary>

Services lack prepare hooks, and holding database locks across network HTTP calls destroys throughput.
</details>

<!-- id: ds-tx-saga-how p1 -->
<details>
<summary>How does a saga handle failure midway through a multi-service workflow?</summary>

Runs compensating transactions in reverse order to semantically undo already-committed local steps.
</details>

<!-- id: ds-tx-saga-no-isolation p1 -->
<details>
<summary>Which ACID property do sagas give up compared with 2PC?</summary>

Isolation: intermediate local commits are visible to other requests before the workflow finishes.
</details>

<!-- id: ds-tx-saga-dirty-mitigation p2 -->
<details>
<summary>How do saga workflows guard users from acting on dirty intermediate states?</summary>

Expose explicit transitional statuses such as `PENDING` until the final workflow step succeeds.
</details>

<!-- id: ds-tx-saga-orch-vs-choreo p2 -->
<details>
<summary>Saga choreography vs. orchestration: when does choreography break down?</summary>

Past 3–4 steps, where event-driven choreography becomes hard to trace, debug, or keep acyclic.
</details>

<!-- id: des-case-pay-no-external-in-tx -->
<details>
<summary>Why must a payment service never call Visa/Stripe inside an open DB transaction?</summary>

Hanging PSP calls hold row locks and exhaust pools; commit `PENDING` + outbox first.
</details>

<!-- id: ds-tx-dual-write -->
<details>
<summary>What failure causes permanent divergence in a database + Kafka dual write?</summary>

Crashing after the database commit and before the Kafka publish (or vice versa).
</details>

<!-- id: ds-tx-outbox p1 -->
<details>
<summary>How does the transactional outbox pattern eliminate dual writes without 2PC?</summary>

Writes the domain row and `outbox` event in one local DB transaction; a relay publishes at-least-once.
</details>

<!-- id: ds-tx-outbox-dedup p1 -->
<details>
<summary>Because an outbox relay publishes at-least-once, what must downstream consumers do?</summary>

Deduplicate incoming events by event ID to make consumption idempotent.
</details>

<!-- id: ds-tx-cdc p1 -->
<details>
<summary>How does Change Data Capture (e.g., Debezium) stream DB changes without an outbox table?</summary>

Tails the database's own WAL or binlog directly into Kafka as the single source of truth.
</details>

<!-- id: des-case-pay-reconciliation p2 -->
<details>
<summary>Why does an ACID payments ledger still need daily batch reconciliation?</summary>

External banks drop webhooks or differ on fees; comparing settlement files catches discrepancies.
</details>

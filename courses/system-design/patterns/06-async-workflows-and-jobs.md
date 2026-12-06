# Async Workflows and Jobs

Some work is too slow, too unreliable, or too far in the future to do while a user waits. Moving it out of the request path makes responses fast, but creates the hard part: making sure every job runs, runs once in effect, and leaves consistent state even when machines crash halfway through.

## 1. When You Spot This Pattern

- A step takes seconds or depends on a flaky external service: generating a PDF, sending email, calling a payment provider, transcoding.
- "Run this at 9:00 tomorrow," "every hour," "retry until it succeeds."
- A business flow spans several services (order → payment → inventory → shipping).
- Volume in the millions of jobs per day, with spikes at round times.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Client"] --> API["Order API: does everything inline"]
    API --> DB[("Database")]
    API --> PDF["PDF service: 3 s"]
    API --> MAIL["Email provider: 2 s"]
    API --> HOOK["Partner webhook: 3 s"]
```

One request writes the order, renders an invoice PDF, emails it, and notifies a partner:

| Problem | Trace |
| --- | --- |
| Latency | $3 + 2 + 3 = 8$ s plus the database, for a user waiting on a spinner |
| Partial failure | Order committed, PDF generated, email provider times out: the user sees an error, retries, and gets a second order |
| Crash mid-way | Process dies after the database commit, before the webhook: the partner never hears about the order, and nothing will ever retry it |
| Coupling | Any one provider's outage makes ordering fail |

## 3. Step-by-Step Evolution

### 3.1 Commit the Intent, Not the Side Effects

The request should only record what must happen, durably, and return. A natural attempt is to write the order and then publish an event to a queue:

| Step | Order API | Queue | Result |
| --- | --- | --- | --- |
| 1 | Commit order to DB | | Order exists |
| 2 | Process crashes | | — |
| 3 | | Event never published | **Order with no follow-up work** |

Reversing the order fails the other way: publish first, then the database commit rolls back, and workers process an order that doesn't exist. Writing to two systems in two separate steps (a **dual write**) can't be made atomic.

The **transactional outbox** removes the second system from the transaction. The event is written as a row in the same database, in the same transaction as the order:

```sql
BEGIN;
INSERT INTO orders (id, user_id, total, state) VALUES (:id, :u, :t, 'CREATED');
INSERT INTO outbox (event_id, type, payload) VALUES (:eid, 'order_created', :json);
COMMIT;
```

Either both rows exist or neither does. A relay process reads unpublished outbox rows (polling, or tailing the database's change log, which is called change data capture) and publishes them to the queue, marking each as sent. A crash after publishing but before marking means the event is published again, so delivery is **at least once**, and every consumer must tolerate duplicates.

### 3.2 Workers That Survive Crashes and Duplicates

Queues hand each job to a worker with a **lease** (SQS calls it a visibility timeout): the job is hidden from other workers for, say, 60 s; if the worker finishes and acknowledges, it's done; if the worker dies, the job reappears and another worker takes it.

The hazard is a worker that is slow, not dead:

| Time | Worker A | Worker B | Effect |
| --- | --- | --- | --- |
| 0 s | Takes job 17, lease until 60 s | | |
| 5–75 s | Paused (long garbage collection) | | |
| 60 s | | Lease expired; takes job 17 | |
| 70 s | | Sends the email, acks | Email sent |
| 75 s | Wakes, sends the email | | **Email sent twice** |

Two defenses, used together:

- **Idempotent handlers.** Each job carries a unique ID; the handler records completed IDs (or passes the ID to the provider as an idempotency key), so a second execution has no second effect.
- **Fencing tokens** for writes to shared state: each lease grant carries an increasing number; storage rejects any write whose token is older than one it has seen. Worker A's late write arrives with an old token and is refused.

Long jobs **heartbeat** to extend their lease instead of using huge timeouts.

### 3.3 Retries, Backoff, and a Place for Hopeless Jobs

A failed job is retried with **exponential backoff and jitter**: wait a random time up to 1 s, then up to 2 s, 4 s, and so on, capped. Backoff gives a struggling dependency room to recover; jitter keeps thousands of failed jobs from retrying in synchronized waves.

Some jobs will never succeed (a malformed payload, a deleted account). After N attempts, move the job to a **dead-letter queue** (DLQ) and alert on its depth, so one poison message doesn't block a queue or retry forever.

### 3.4 Multi-Step Flows: Sagas

A flow across services can't hold one transaction. A **saga** runs each step as its own local transaction and, if a later step fails, runs **compensating** steps that undo the earlier ones in reverse:

| Step | Forward | Compensation if a later step fails |
| --- | --- | --- |
| 1 | Create order `PENDING` | Mark order `CANCELLED` |
| 2 | Reserve inventory | Release inventory |
| 3 | Charge card | Refund |
| 4 | Create shipment | — (last step) |

A workflow engine (such as Temporal) records which step each flow has reached, so a crashed orchestrator resumes where it stopped. Intermediate states are visible to other requests, so they must be explicit (`PENDING`, `RESERVED`), not hidden.

```mermaid
flowchart LR
    API["API: one transaction writes state + outbox row"] --> DB[("Database")]
    DB --> RELAY["Outbox relay"] --> Q["Queue"]
    Q --> W["Workers: leased jobs, idempotent by job ID"]
    W -->|"failure: backoff + jitter"| Q
    W -->|"after N attempts"| DLQ["Dead-letter queue + alert"]
    ORCH["Workflow engine: saga steps and compensations"] --> W
    W -->|"writes carry fencing token"| DB
```

## 4. Decision Table: Choosing Between Approaches

| Need | Use | Avoid |
| --- | --- | --- |
| State change + event, atomically | Transactional outbox (or change data capture) | Writing DB then publishing |
| One pool of workers | Work queue with leases (SQS, RabbitMQ) | Kafka, if you need per-job retry and delay |
| Many consumers of the same events | Kafka topic | One queue per consumer copied by hand |
| Duplicate executions | Idempotency by job ID, fencing tokens | Assuming exactly-once delivery |
| Multi-service flow | Saga with compensations, tracked by a workflow engine | Distributed transactions across services |
| Jobs that keep failing | Bounded retries, then DLQ | Infinite retries |

## 5. Hard Interviewer Follow-Ups

**"Why not make the queue exactly-once?"** Delivery across a network can't be exactly-once: an acknowledgment can always be lost, forcing a redelivery. Systems get exactly-once *effects* by making the handler idempotent.

**"How does the client learn the result?"** Return `202 Accepted` with a job ID; the client polls `GET /jobs/{id}`, or receives a webhook or push notification when the job completes.

**"The outbox table grows forever."** Delete or archive rows once published and acknowledged, in batches; keep a few days for debugging.

**"Ordering matters between events for the same order."** Partition the queue or topic by `order_id`, so one consumer processes that order's events in sequence.

**"A compensation itself fails."** It's retried like any job, so compensations must also be idempotent; if it keeps failing, the flow goes to a manual-review state instead of looping.

**"How do you schedule jobs for next week?"** Store them with a due time in an indexed table; a poller moves due jobs into the work queue. That's the design in the distributed scheduler breakdown.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #18 (distributed scheduler: [breakdown](../problems/05-distributed-scheduler.md)), #17 (payments: [breakdown](../problems/03-payments-ledger.md)), #04 (notifications), #11 (web crawler), #13 (message queue).

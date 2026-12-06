# Distributed Task and Cron Scheduler

Read after attempting [PRACTICE.md](../PRACTICE.md) #18. Pattern: [async workflows and jobs](../patterns/06-async-workflows-and-jobs.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Schedule one-off jobs ("run at T"), recurring jobs (cron expressions), and delayed retries.
- A job calls an HTTP endpoint or enqueues a message with a payload.
- Cancel jobs; list a job's past executions.

**Non-functional**

- Every due job starts within ~1 s of its due time.
- A job's effect happens **once**, even if machines crash or pause mid-run.
- No single point of failure.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Pending jobs | Given | 500 M |
| Executions | 50 M/day ÷ $10^5$ s | ~600/s average |
| Top-of-hour spike | Many cron jobs scheduled at `:00` | ~50,000/s for the first seconds of each hour |
| Storage | 500 M × ~500 B | ~250 GB |

**Design driver.** Two things shape everything: finding due jobs among 500 M without scanning them, and guaranteeing exactly-once effects when delivery to workers is unavoidably at-least-once.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Job` | `job_id`, `tenant`, `schedule` (time or cron), `target`, `payload`, `next_run_at`, `state`, `lease_until`, `fencing_token`, `attempt` | PK `job_id`; index on `(bucket, next_run_at)` (section 4.1) |
| `Execution` | `job_id`, `scheduled_at`, `fencing_token`, `state`, `result` | PK `(job_id, scheduled_at)` |

```http
POST /v1/jobs
Idempotency-Key: ...
{"run_at": "2026-12-01T09:00:00Z", "target": {"url": "https://..."}, "payload": {...}}
{"cron": "0 9 * * MON", "timezone": "Europe/London", "target": {...}}
→ 201 {"job_id": "j_771"}

DELETE /v1/jobs/{id}                              → 204
GET    /v1/jobs/{id}/executions?after=<cursor>
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    API["Job API"] --> DB[("PostgreSQL: jobs")]
    P["One poller process"] -->|"every second: due jobs"| DB
    P --> T["Targets"]
```

**Path.** Every second the poller runs `SELECT * FROM jobs WHERE next_run_at <= now() AND state = 'SCHEDULED'`, calls each target, and marks the job done.

**Where it breaks:**

| Break | Trace |
| --- | --- |
| Scanning | Without a good index, each poll touches a large share of 500 M rows; even with one, one process can't dispatch 50,000 jobs/s |
| High availability | Run a second poller for failover, and both select the same due jobs: every job runs twice |
| Pauses | A long call or garbage-collection pause past the expected duration, with a second poller taking over, means two copies run concurrently |
| Top of the hour | 50,000 jobs due at `09:00:00` all fire at once against the targets |

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Finding Due Jobs Among 500 M

**Fix.** Group jobs into **time buckets** of one minute, `bucket = floor(next_run_at / 60 s)`, and index by `(bucket, next_run_at)`. Each second, a poller reads only the current minute's bucket:

```sql
SELECT job_id FROM jobs
WHERE bucket = :current_minute AND next_run_at <= now() AND state = 'SCHEDULED'
ORDER BY next_run_at LIMIT 1000;
```

The query touches only jobs due now, not the 500 M pending ones. To scale polling, split the table into partitions (say 256, by hash of `job_id`) and give each partition its own poller, so each poller scans 1/256 of each minute's jobs.

An alternative **two-tier** design keeps far-future jobs in the durable store and loads the next hour's jobs into a Redis sorted set scored by due time; pollers pop entries whose score is ≤ now. Faster polling, at the cost of keeping the two tiers consistent when jobs are edited or cancelled.

Pollers don't run jobs themselves: they put due job IDs on a work queue, and a separate pool of workers executes them, so dispatch and execution scale independently.

### 4.2 Exactly-Once Effects: Claims, Leases, Fencing Tokens, Idempotency

Delivery is at-least-once by necessity: a worker can finish the work and crash before recording it, and the job must then run again. So the defense is layered.

**Claim atomically.** A worker takes a job only through a conditional update, which exactly one worker can win:

```sql
UPDATE jobs
SET state = 'RUNNING', lease_until = now() + interval '60 s',
    fencing_token = fencing_token + 1
WHERE job_id = :id
  AND (state = 'SCHEDULED' OR (state = 'RUNNING' AND lease_until < now()))
RETURNING fencing_token;      -- no row returned: someone else has it
```

The **lease** (`lease_until`) lets another worker take over if this one dies; the second clause reclaims jobs whose lease expired.

**Fence the zombie.** A worker that paused past its lease doesn't know it lost the job:

| Time | Worker A | Worker B | Job row |
| --- | --- | --- | --- |
| 0 s | Claims, gets token 4 | | RUNNING, token 4, lease until 60 s |
| 5 s | Starts a 70 s garbage-collection pause | | |
| 61 s | | Lease expired: claims, gets token 5 | RUNNING, token 5 |
| 70 s | | Finishes, records result with token 5 | DONE |
| 75 s | Wakes, records result with token 4 | | Rejected: 4 < 5 |

Every write of results or state includes the token, and storage refuses any token lower than the current one: `UPDATE ... WHERE job_id = ? AND fencing_token = :my_token`. A **fencing token** is just this increasing number, checked by the thing being written to, so a stale worker can't overwrite newer work no matter how long it was paused.

**Make the target idempotent.** Worker A may already have called the target before pausing. The call carries an idempotency key, `job_id + scheduled_at`, so the target applies each scheduled run once, even if called twice.

### 4.3 Recurring Jobs and the Top-of-the-Hour Spike

**One row per recurring job.** On completion, compute the next run from the cron expression and update `next_run_at` and `bucket` in the same transaction that records the execution. Pre-generating the next 1,000 runs as rows would make edits, cancellations, and timezone changes touch thousands of rows.

**Missed runs.** If the scheduler was down from 09:00 to 09:30, an hourly job missed one run. The job's policy decides: **catch up** (run once now) or **skip** to the next scheduled time. Running every missed run back-to-back is rarely what anyone wants.

**Spreading the spike.** Most cron jobs say `0 * * * *` and don't care about the exact second. Add deterministic jitter, `hash(job_id) mod 60` seconds, for jobs that tolerate it, so 50,000 jobs at `:00` become ~830 per second over a minute. For the rest, rate-limit dispatch per target host and per tenant so one customer's 10,000 jobs don't overwhelm a downstream API; the queue absorbs what's held back, and start delay is the metric to watch.

### 4.4 Poller Leadership and Failover

Each poller partition needs exactly one active poller, most of the time. Pollers take a lease per partition in a coordination service (etcd): a key with a TTL that the owner refreshes every few seconds. If a poller dies, its lease expires and another poller takes the partition.

During handover, two pollers may briefly both think they own a partition and both enqueue the same job. That's harmless: the conditional claim in 4.2 lets only one worker run it. Leadership here only avoids wasted work; correctness comes from the claim and the fencing token.

### Final Production Architecture

```mermaid
flowchart LR
    API["Job API"] --> DB[("Job store: 256 partitions, index (bucket, next_run_at)")]
    POLL["Pollers: one per partition, lease in etcd"] -->|"current-minute bucket"| DB
    POLL -->|"due job IDs"| Q["Work queue"]
    Q --> W["Workers: conditional claim, lease + fencing token"]
    W -->|"idempotency key job_id + scheduled_at; per-target rate limits"| TGT["Targets"]
    W -->|"result + next_run_at, guarded by token"| DB
    ETCD["etcd: partition leases"] -.-> POLL
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| A worker dies mid-job | That job | Lease expires; another worker claims; target idempotency prevents a double effect |
| A worker pauses past its lease | That job | Fencing token rejects its late write |
| A poller dies | Its partition's due jobs delayed | Lease expires in seconds; another poller takes over |
| Job store primary fails | All scheduling and claims | Synchronous replica, automatic failover; pollers retry |
| A target is down | Jobs for that target | Retries with backoff and jitter; dead-letter after N attempts; circuit breaker per target |

**Alert on:** start delay (actual start − due time) p99; claim conflicts and lease expirations; dead-letter queue depth.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 5 B pending jobs | Far-future jobs in cheap storage, loaded into near-term buckets an hour ahead |
| 500k/s spikes | More partitions and workers; stricter per-tenant quotas; more jitter by default |
| Long-running jobs | Workers heartbeat to extend leases; multi-step jobs move to a workflow engine |
| Multi-region | Partition ownership per region; jobs pinned to a home region |

# Backpressure, Load Shedding, Rate Limiting, and Circuit Breakers

Overload can't be prevented; traffic spikes, retry floods, and slow dependencies will happen. What can be designed is where the excess goes: rejected cheaply at the edge, or piled up deep inside until servers fall over. This lesson builds the defenses in the order a request meets them: rate limits at the front door, bounded queues and shedding inside each server, and circuit breakers and bulkheads around each dependency.

---

## 1. Ten Times the Traffic, One Client at a Time

An API gateway fleet normally sees 50,000 requests per second. One customer's batch job has a bug: on any error it retries immediately, forever. A brief database hiccup makes its requests fail, and within seconds that one customer alone sends 400,000 requests per second, eight times everyone else combined. Every other customer's requests now wait behind the flood.

Nothing about this is exotic. It needs a limit on what any one caller may send, a cheap way to say no, and servers that refuse work they can't finish rather than accept everything.

---

## 2. Rate Limiting Algorithms

A **rate limiter** decides, per caller (user, API key, IP), whether each request may proceed.

### Token Bucket

A bucket holds up to $B$ tokens and refills at $r$ tokens per second. Each request takes one token; with no token available, the request is rejected. Trace $B = 5$, $r = 1$ per second, starting full:

| Time (s) | Event | Tokens before | Decision | Tokens after |
| --- | --- | --- | --- | --- |
| 0.0 | 5 requests at once | 5 | All allowed: a burst | 0 |
| 0.1 | 1 request | 0.1 | **Rejected** | 0.1 |
| 1.0 | 1 request | 1.0 | Allowed | 0 |
| 6.0 | 5 requests | 5.0 (refill capped at $B$) | All allowed | 0 |

$r$ sets the long-run average rate; $B$ sets the largest burst allowed. Each key needs only two numbers: the token count and the time of the last refill. Refill is computed lazily on each request: `tokens = min(B, tokens + r × elapsed)`.

### The Other Common Algorithms

| Algorithm | How | Bursts | State per key |
| --- | --- | --- | --- |
| Token bucket | Refill $r$/s up to $B$; one token per request | Allowed, up to $B$ | 2 numbers |
| **Leaky bucket** | Requests enter a fixed-size queue that drains at a constant $r$/s | None: output is perfectly smooth; excess waits or is dropped | A queue |
| **Fixed window** | Count requests per clock minute; reject past the limit | **2× at the boundary** | 1 counter |
| **Sliding window log** | Store every request's timestamp; count those in the last 60 s | Exact | $O(\text{requests})$ timestamps |
| **Sliding window counter** | Weight the previous window's count by how much of it overlaps the last 60 s | Close to exact | 2 counters |

The fixed window's flaw, traced with a limit of 100 per minute:

| Time | Requests | Window counter | Allowed |
| --- | --- | --- | --- |
| 0:59 | 100 | Minute 0: 100 | All 100 |
| 1:00 | 100 | Minute 1: 100 | All 100 |

200 requests passed within about one second, twice the intended rate. The sliding window counter fixes it cheaply: at 1:00.5, the estimate is $100 \times (1 - 0.5/60) + 100 \approx 199$, well above the limit, so the second burst is mostly rejected.

---

## 3. Rate Limiting Across a Fleet

Fifty gateway nodes enforce one limit per API key. A counter held in each node's memory lets a client get 50× its limit by spreading requests across nodes, so the count must be shared, typically in Redis.

### Atomicity: One Lua Script

The naive implementation reads, decides, and writes in three commands:

```console
GET tokens:key42  →  1
(both gateway A and gateway B see 1 token and allow their requests)
SET tokens:key42 0
```

Two gateways read the same count before either writes, and both requests pass: a check-then-act race. Redis runs a **Lua script** atomically, on its single command thread, so read-refill-decide-write becomes one indivisible step:

```lua
-- KEYS[1] = bucket key; ARGV = capacity, refill_per_sec, now_ms
local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local cap, rate, now = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local tokens = tonumber(b[1]) or cap
local ts = tonumber(b[2]) or now
tokens = math.min(cap, tokens + (now - ts) / 1000 * rate)
local allowed = tokens >= 1
if allowed then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], 60000)
return allowed and 1 or 0
```

### Token Leasing: Fewer Round Trips

A Redis call on every request adds a network round trip and makes Redis a hotspot. With **local token leasing**, each gateway takes a batch of tokens at once, say 20, and spends them locally, returning to Redis only when its lease runs out. Redis traffic drops 10–20×, at the cost of a small, bounded over-allowance: at most one unspent lease per gateway.

### When Redis Is Down

| Policy | Behavior | Use for |
| --- | --- | --- |
| **Fail open** | Allow traffic, falling back to coarse per-node local limits | Ordinary product APIs: a limiter outage must not become a site outage |
| **Fail closed** | Reject traffic | High-risk endpoints: login attempts, password resets, money transfers |

### Telling Clients No

A rejected request gets **`429 Too Many Requests`** with a **`Retry-After`** header stating how many seconds to wait. A well-behaved client sleeps that long instead of retrying immediately, which turns a retry flood into a trickle. Limiters often add headers reporting the limit and remaining quota so clients can slow down before being rejected.

---

## 4. Backpressure and Load Shedding Inside a Server

Rate limits cap each caller. A server can still be overloaded by many well-behaved callers at once, or by a slow dependency.

**Backpressure** means every queue and pool is bounded, and when one is full the producer is slowed or refused (`503`, `429`), so excess work stops at the boundary instead of accumulating inside.

**Load shedding** is choosing which work to refuse when saturated:

- **Shed at the cheapest point.** Reject before parsing the body, authenticating, or querying the database; a rejection that costs 2 ms of CPU defeats its purpose.
- **Shed by priority.** Drop background sync, analytics, and prefetches first so checkout and login stay fast.
- **Shed stale work.** A request that has waited longer than its caller's timeout will be thrown away when it finishes; dropping it frees capacity for one that can still succeed.

### LIFO and CoDel

Under a backlog that exceeds clients' timeouts, a FIFO queue serves the oldest request first: the one whose caller most likely already gave up. Every request completes too late, and goodput falls to zero while the server is 100% busy. Serving the **newest** request first (LIFO), or dropping requests that have waited past a target delay (CoDel, controlled delay), spends capacity on requests that can still succeed.

---

## 5. Circuit Breakers

A dependency is timing out. Every call to it waits the full 2-second timeout before failing, holding a thread the whole time; with enough calls, every thread is waiting on the broken dependency and the service stops serving anything else.

A **circuit breaker** wraps calls to the dependency in a three-state machine:

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: failure rate over threshold in a window
    Open --> HalfOpen: cooldown elapsed
    HalfOpen --> Closed: probe requests succeed
    HalfOpen --> Open: a probe fails
```

| State | Calls | Purpose |
| --- | --- | --- |
| **Closed** | Pass through; failures are counted | Normal operation |
| **Open** | **Fail immediately**, in microseconds, without calling the dependency | Stop tying up threads on a dead dependency; give it room to recover |
| **Half-open** | Let a few probe requests through | Test recovery without sending full traffic |

Timeouts alone bound how long each call waits; they don't stop every thread from waiting. The open breaker does: failure becomes instant and cheap, and the caller can return a fallback.

---

## 6. Bulkheads and Graceful Degradation

**Bulkheads**, named for a ship's watertight compartments, isolate resources so one failure can't drain everything:

- separate thread or connection pools per dependency: a hung recommendations service can exhaust only its own 20 connections, not the pool checkout uses,
- separate pools or pods per tenant, so one customer's flood fills only their compartment,
- separate fleets for critical and non-critical endpoints.

**Graceful degradation** serves a reduced response instead of an error when a non-critical part fails: cached or generic recommendations instead of personalized ones, slightly stale data, a disabled feature, while the core paths (browse, checkout, login) keep working.

---

## 7. The Defenses, in Request Order

```mermaid
flowchart LR
    c["Client"] --> rl["Rate limiter: token bucket in Redis via Lua, leased locally; 429 + Retry-After"]
    rl --> shed["Server edge: bounded queues, shed low priority and stale work, LIFO/CoDel"]
    shed --> bh["Bulkheaded pools per dependency"]
    bh --> cb["Circuit breaker per dependency"]
    cb --> dep["Dependency"]
    cb -.->|"open"| fb["Fallback: degraded response"]
```

Each layer turns overload into a fast, explicit "no" at a point where saying no is cheap: per caller at the gateway, per request at the server's edge, per dependency at the breaker. A system built this way stays partly up during overload, instead of being fully up until it is fully down.

---

## Further Reading

- [Google SRE Book, chapter 21: "Handling Overload"](https://sre.google/sre-book/handling-overload/) and [chapter 22: "Addressing Cascading Failures"](https://sre.google/sre-book/addressing-cascading-failures/).
- Amazon Builders' Library, ["Using load shedding to avoid overload"](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/).
- Kathleen Nichols and Van Jacobson, ["Controlling Queue Delay"](https://queue.acm.org/detail.cfm?id=2209336), ACM Queue 2012 (CoDel).
- Martin Fowler, ["CircuitBreaker"](https://martinfowler.com/bliki/CircuitBreaker.html).
- [Redis: scripting with Lua](https://redis.io/docs/latest/develop/interact/programmability/eval-intro/).

---

## Q&A

<!-- id: des-rl-token-bucket -->
<details>
<summary>In a token bucket rate limiter, what do refill rate r and capacity B control?</summary>

Rate r sets average throughput; capacity B sets maximum allowed burst size.
</details>

<!-- id: des-rl-leaky-bucket -->
<details>
<summary>Token bucket vs. leaky bucket rate limiter: how does burst handling differ?</summary>

Token bucket permits bursts up to B; leaky bucket drains at a strict constant rate.
</details>

<!-- id: des-rl-fixed-window-bug -->
<details>
<summary>What is the boundary flaw of a fixed-window counter rate limiter?</summary>

Full quotas at 0:59 and 1:00 allow a 2× burst across the window boundary.
</details>

<!-- id: des-rl-sliding-window-mem p1 -->
<details>
<summary>Sliding-window log vs. sliding-window counter: how does per-key memory differ?</summary>

Log stores O(requests) timestamps per key; weighted counter stores just two window counts.
</details>

<!-- id: des-case-rl-lua p1 -->
<details>
<summary>Why run a Redis rate limiter in a Lua script instead of <code>GET</code> then <code>SET</code>?</summary>

Runs atomically on Redis's single thread, preventing concurrent gateways from racing past limits.
</details>

<!-- id: des-rl-distributed p1 -->
<details>
<summary>How do you scale a distributed rate limiter without a Redis hop on every request?</summary>

Maintain local token buckets per gateway and sync counters periodically with the central store.
</details>

<!-- id: des-case-rl-token-lease p2 -->
<details>
<summary>How does local token leasing cut Redis QPS in a distributed API gateway?</summary>

Gateways lease token batches (e.g., 20) from Redis, trading tiny overage for 10–20× fewer hops.
</details>

<!-- id: des-case-rl-fail-open p1 -->
<details>
<summary>Rate-limiter Redis goes down: when do you fail open vs. fail closed?</summary>

Fail open (with coarse local limits) for normal APIs; fail closed for auth/transfers.
</details>

<!-- id: des-case-rl-http-headers -->
<details>
<summary>What HTTP status and header should a rate limiter return on rejection?</summary>

HTTP `429 Too Many Requests` with a `Retry-After` header.
</details>

<!-- id: des-over-backpressure -->
<details>
<summary>How does backpressure stop work from piling up inside saturated servers?</summary>

Caps queues/pools and slows callers or rejects early with `429`/`503`.
</details>

<!-- id: des-over-load-shedding -->
<details>
<summary>What is priority load shedding under saturation?</summary>

Dropping low-priority traffic (analytics, background sync) at the edge so critical requests stay fast.
</details>

<!-- id: des-over-shed-boundary p1 -->
<details>
<summary>Where in a request lifecycle should load shedding drop excess traffic?</summary>

At the cheapest edge boundary, before parsing payloads or querying databases.
</details>

<!-- id: des-over-lifo-queue p1 -->
<details>
<summary>Why does LIFO (or CoDel) queueing beat FIFO during a spike exceeding client timeouts?</summary>

FIFO serves already-expired requests (zero goodput); LIFO serves fresh requests within deadline.
</details>

<!-- id: des-cb-states p1 -->
<details>
<summary>What are the three states of a circuit breaker?</summary>

Closed (normal), Open (fail fast after threshold trips), Half-Open (limited probes after cooldown).
</details>

<!-- id: des-cb-vs-retry p1 -->
<details>
<summary>What failure mode does a circuit breaker stop that per-call timeouts alone cannot?</summary>

Timeouts still tie up worker threads per call; an open breaker fails fast in microseconds.
</details>

<!-- id: des-bulkhead p1 -->
<details>
<summary>How does the bulkhead pattern contain a failing dependency or noisy tenant?</summary>

Isolates separate thread pools, connection pools, or pods per tenant or criticality tier.
</details>

<!-- id: des-graceful-degradation p1 -->
<details>
<summary>What is graceful degradation under partial failure?</summary>

Shedding non-critical features (personalization, recommendations) for cached fallbacks while keeping core paths up.
</details>

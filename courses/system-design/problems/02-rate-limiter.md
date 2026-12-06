# Distributed Rate Limiter

Read after attempting [PRACTICE.md](../PRACTICE.md) #02. Patterns: [scaling writes](../patterns/02-scaling-writes.md), [handling contention](../patterns/03-handling-contention.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Limit requests per key (user, API key, or IP) per endpoint: for example 100 requests/minute with bursts of up to 20.
- Rules differ by endpoint and customer tier, and can change without a deploy.
- A rejected request gets `429 Too Many Requests` and is told when to retry.

**Non-functional**

- < 2 ms added p99 latency per request.
- Limits approximately correct across the whole fleet (a small, bounded overshoot is acceptable).
- If the limiter's storage fails, the API must stay up.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Traffic | Given | 1,000,000 req/s across 50 stateless gateways |
| Per gateway | 1 M ÷ 50 | 20,000 req/s |
| Active keys | Given | ~10 M |
| State per key (token bucket) | 2 numbers + key name | ~100 B |
| Total state | 10 M × 100 B | ~1 GB |

**Design driver.** Every request must consult shared state in well under 2 ms, at a million checks per second, without two gateways racing past the same limit.

## 2. Core Entities and API Contract

| Entity | Fields | Location |
| --- | --- | --- |
| `Rule` | `endpoint`, `tier`, `capacity` $B$, `refill_rate` $r$ (tokens/s) | Config store, cached in every gateway |
| `Bucket` | `tokens`, `last_refill_ts` | Keyed `rl:{api_key}:{endpoint}` |

The limiter is an internal call made by the gateway before forwarding a request:

```cpp
struct Decision { bool allowed; int remaining; int retry_after_s; };
Decision allow(const std::string& key, const Rule& rule);
```

A rejected client sees:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 3
RateLimit-Limit: 100
RateLimit-Remaining: 0
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    C["Clients"] --> LB["Round-robin load balancer"]
    LB --> GW["50 gateways, each with an in-memory counter per key"]
    GW --> UP["Upstream services"]
```

**Path.** Each gateway keeps a counter per key in its own memory and rejects requests over the limit. No network calls: fast and simple.

**Where it breaks.** The load balancer spreads one user's requests over all 50 gateways. Each gateway sees only 1/50th of the traffic and enforces the full limit locally:

$$50 \text{ gateways} \times 100 \text{ req/min} = 5{,}000 \text{ req/min allowed}$$

A 100/min limit becomes 5,000/min. Sticky routing (always sending a user to the same gateway) fixes this only until a gateway dies or the fleet scales, and it skews load. The count must live in **shared state**: V2 moves buckets into a Redis cluster that every gateway queries.

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Which Algorithm

All four common algorithms answer "may this request proceed?" They differ in accuracy, burst behavior, and memory.

**Fixed window counter.** Count requests per calendar minute; reject past the limit. The boundary bug, with a limit of 100/min:

| Time | Requests | Counter | Allowed |
| --- | --- | --- | --- |
| 0:59 | 100 | minute 0 → 100 | 100 |
| 1:01 | 100 | minute 1 → 100 | 100 |

200 requests passed in 2 seconds, twice the intended rate, because the counter reset at 1:00.

**Sliding window log.** Store a timestamp for every request; count those in the last 60 s. Exact, but memory grows with traffic: 10 M users × 1,000 requests/min × 8 B = **80 GB** of timestamps.

**Sliding window counter.** Keep two counts (previous and current window) and weight the previous one by how much of it still overlaps the last 60 s:

$$\text{estimate} = \text{prev} \times \left(1 - \frac{\text{elapsed}}{\text{window}}\right) + \text{curr}$$

At $t$ = 0:15 into the current minute, with 80 requests last minute and 30 so far: $80 \times (1 - 15/60) + 30 = 60 + 30 = 90$, so 10 more are allowed. Two counters per key, close to exact.

**Token bucket.** A bucket holds up to $B$ tokens and refills at $r$ per second. Each request takes one token. Refill is computed lazily on each check, so there's no background timer:

$$\text{tokens} = \min\left(B,\ \text{tokens} + (\text{now} - \text{last\_ts}) \times r\right)$$

With $B = 20$, $r = 100/60 \approx 1.67$/s: a client can burst 20 requests at once, then sustain 100/minute. State is two numbers.

| Algorithm | Accuracy | Bursts | State per key |
| --- | --- | --- | --- |
| Fixed window | 2× at boundaries | Uncontrolled at edges | 1 counter |
| Sliding log | Exact | None beyond the limit | One timestamp per request |
| Sliding counter | Close to exact | Smoothed | 2 counters |
| **Token bucket** | Exact long-run rate | Controlled, up to $B$ | 2 numbers |

Choose the token bucket by default: the burst allowance matches how real clients behave (a page load fires 10 requests at once), and its state is tiny.

### 4.2 Eliminating the Race Across 50 Gateways

**What breaks.** The straightforward Redis implementation reads, decides, and writes in separate commands. Two gateways, one token left:

| Step | Gateway 1 | Gateway 2 | Redis `tokens` |
| --- | --- | --- | --- |
| 1 | `GET rl:user42` → 1 | | 1 |
| 2 | | `GET rl:user42` → 1 | 1 |
| 3 | 1 ≥ 1: allow; `SET` 0 | | 0 |
| 4 | | 1 ≥ 1: allow; `SET` 0 | 0 |

Two requests used one token. Under load, a hot key overshoots badly.

**Optimistic locking doesn't scale here.** Redis's `WATCH key` / `MULTI` / `EXEC` aborts the write if the key changed after `WATCH`. With many gateways hitting a hot key, most attempts abort and retry, multiplying traffic exactly where it's highest.

**Why a server-side script works.** Redis executes commands on a **single thread**, one after another. A script sent with `EVAL` runs as one unit on that thread: no other client's command can run in the middle of it. So read-refill-check-write inside one script is atomic, with no locks, in one network round trip:

```lua
-- KEYS[1] = bucket key; ARGV[1] = capacity B, ARGV[2] = refill r per second
local cap, rate = tonumber(ARGV[1]), tonumber(ARGV[2])
local t = redis.call('TIME')                         -- Redis's clock, not the gateway's
local now = t[1] + t[2] / 1e6
local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(b[1]) or cap
local ts = tonumber(b[2]) or now
tokens = math.min(cap, tokens + (now - ts) * rate)   -- lazy refill
local allowed = tokens >= 1
if allowed then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', KEYS[1], 3600)                  -- idle buckets disappear
return allowed and 1 or 0
```

Using Redis's own `TIME` matters: if each gateway sent its own clock, a gateway whose clock runs 2 seconds fast would refill extra tokens. The script must stay short, because while it runs, every other command on that Redis instance waits.

Keys are spread across a Redis cluster by hashing the key name, so every check is one round trip to one instance.

### 4.3 Cutting Redis Load 20× With Local Token Leases

**What breaks.** One Redis call per request:

| Cost | Value |
| --- | --- |
| Redis operations | 1,000,000/s |
| Instances needed at ~70k scripts/s each | ~15–20 |
| Added latency | ~0.5–1 ms round trip on every request |

**Fix.** Instead of asking for one token, a gateway asks for a **lease** of $k$ tokens in one script call (the same script, taking $\min(k, \text{tokens})$), keeps them in local memory, and spends them on the next requests for that key with no network call. With $k = 20$, Redis sees one call per 20 requests: **50,000 ops/s instead of 1,000,000**, and 19 of 20 requests pay ~0.01 ms.

**The overshoot is bounded.** Tokens leased but not yet spent sit in gateways. In the worst case, every one of 50 gateways holds a full lease for the same key: $50 \times 20 = 1{,}000$ requests beyond what Redis has recorded. Leases are small and expire after a second or two, so unused tokens return quickly.

That bound is fine for a 10,000/minute API limit and unacceptable for "5 login attempts per minute." Low limits and security-sensitive endpoints **disable leasing** and check Redis on every request; their volume is small anyway.

### 4.4 Rules, Failure, and Regions

**Rule distribution.** Rules live in a config store (etcd or a config service). Each gateway caches all rules in memory and subscribes to changes (a watch, or polling every few seconds), so checking a rule never needs a network call and a change propagates fleet-wide in seconds.

**Redis failure: fail open or fail closed.**

| Policy | Behavior | Use for |
| --- | --- | --- |
| Fail open | Allow traffic, but enforce a coarse local limit of $\text{global limit} / N_{\text{gateways}}$ per key on each gateway | Ordinary APIs: a limiter outage must not become a site outage |
| Fail closed | Reject | Login, password reset, money movement, where abuse costs more than downtime |

**Hot keys.** One client sending 100,000 requests/s concentrates on one Redis instance. Leasing makes most of those checks local; a client far over its limit can also be cut off at the edge by IP before it reaches the limiter.

**Multiple regions.** A cross-region round trip (~100 ms) on every check breaks the latency budget. Give each region a slice of the global limit (say 60% / 25% / 15% by recent traffic), enforced locally, and rebalance slices asynchronously every few seconds.

### Final Production Architecture

```mermaid
flowchart LR
    C["Clients"] --> LB["Load balancer"]
    LB --> GW["Gateways: rule cache, local token leases"]
    GW -->|"atomic refill-and-take script, k tokens per call"| R["Redis cluster: buckets sharded by key"]
    GW -->|"allowed"| UP["Upstream services"]
    GW -.->|"429 + Retry-After"| C
    CFG["Rule store (etcd)"] -.->|"watch: rule changes"| GW
    GW -.->|"Redis down: local limit = global / N"| GW
```

Every element here answers a failure above: the shared store fixes the 50× overshoot, the script fixes the race, leases fix the load, the rule watch keeps rules local, and the local fallback keeps the API up when Redis isn't.

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| One Redis instance | Keys hashed to it | Replica promotion; fail-open local limits meanwhile |
| Whole Redis cluster | All shared limits | Fail open with coarse local limits (fail closed for sensitive endpoints) |
| Config store | No rule updates | Gateways keep their cached rules |
| Slow or huge script | Every key on that instance waits | Keep the script O(1); alert on Redis command latency |
| Clients ignoring `429` | Load at the gateways | Escalating blocks by IP; edge-level limits before authentication |

**Alert on:** limiter added latency p99; Redis CPU and command latency; rejection rate per rule (a sudden spike usually means a client bug or a rule mistake).

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 10 M req/s | Larger leases for high-limit keys; purely local limits for generous tiers, synced every second |
| More regions | Per-region slices with faster rebalancing |
| Many rule dimensions (user × endpoint × tenant) | Evaluate the most restrictive rule first; precompute rule matches per route |
| Billing-grade accuracy | Separate metering pipeline from limiting: limits stay approximate, billing counts exactly from logs |

# Scaling Reads

Most products read far more than they write, so the read path hits its limit first. The tension: every layer that makes reads cheaper (a cache, a replica) also makes them potentially stale, and each new layer has its own way of collapsing under load.

## 1. When You Spot This Pattern

- Reads outnumber writes by 10:1 or more: URL redirects (100:1), product pages, profiles.
- Read traffic in the tens or hundreds of thousands per second, against a database that serves ~10–20k QPS.
- A few keys get most of the traffic: a viral link, a celebrity profile, today's homepage.
- Latency targets in single-digit milliseconds, where even one database round trip is too slow.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Clients"] --> APP["App servers"]
    APP --> DB[("PostgreSQL primary")]
```

Every request runs a primary-key lookup on one primary. This is correct and simple, and it works until the numbers say otherwise:

| Quantity | Value |
| --- | --- |
| Target read traffic | 120,000 reads/s average, 400,000 at peak |
| One primary, simple indexed lookups | ~15,000 QPS before CPU and connection limits |
| Shortfall at average load | $120{,}000 / 15{,}000 = 8\times$ |
| Shortfall at peak | ~27× |

Adding app servers doesn't help: they all open connections to the same primary. The database is the bottleneck, and reads are nearly all of its load.

## 3. Step-by-Step Evolution

### 3.1 Put a Cache in Front, and Delete on Write

A cache (Redis) keeps recent results in memory: ~0.5 ms per lookup instead of a database query. The simplest scheme is **cache-aside**: on a read, check the cache; on a miss, query the database and store the result with a TTL.

Popularity is skewed: the hottest ~20% of keys typically carry ~80% of reads, so a cache holding them turns 120k database reads/s into ~24k, which a primary plus a replica can serve.

The trap is the write path. The obvious choice, writing the new value into the cache after writing the database, races:

| Step | Writer A (sets `x = 1`) | Writer B (sets `x = 2`) | DB | Cache |
| --- | --- | --- | --- | --- |
| 1 | Update DB: `x = 1` | | 1 | old |
| 2 | | Update DB: `x = 2` | 2 | old |
| 3 | | Set cache `x = 2` | 2 | 2 |
| 4 | Set cache `x = 1` | | 2 | **1, stale forever** |

The writes reached the database in one order and the cache in the other. **Deleting** the key on write avoids this: both writers delete, and the next reader loads the current value. The TTL is a safety net for any delete that gets lost.

### 3.2 Stop the Stampede When a Hot Key Expires

A key read 5,000 times per second expires at $t = 0$:

| Time | Cache | Database |
| --- | --- | --- |
| $t = 0$ | Key gone | — |
| $t$ = 0–50 ms | Still empty; nobody has finished reloading | 5,000 concurrent copies of the same query |
| $t$ ≈ 200 ms | Still empty | Connection pool exhausted; queries time out |

Every reader did the reasonable thing and together they took the database down. Three fixes, usually combined:

- **Single-flight / leases.** Only the first reader to miss is allowed to query the database; the others wait a few milliseconds and read the cache again. Inside one server, concurrent misses for the same key share one in-flight load; across servers, the cache hands a short-lived "lease" to the first misser.
- **TTL jitter.** Set each key's TTL to, say, 300 s ± 30 s, so keys loaded at the same moment don't all expire at the same moment.
- **Early refresh.** When a hot key is close to expiring, one reader refreshes it in the background while others keep reading the old value.

### 3.3 Add Read Replicas, Without Showing Users Stale Data

Queries the cache can't absorb (lists, searches, cold keys) go to **read replicas**, copies of the primary that apply its write log asynchronously, usually milliseconds to seconds behind.

That lag shows up as a bug: a user updates their profile, the page reloads from a replica 800 ms behind, and their change seems gone. The fix is **read-your-writes**: send a user's reads of data they just changed to the primary for a short window (say 10 s after their last write), or record the log position of their write and read only from a replica that has applied it.

### 3.4 One Key Hotter Than One Cache Node

A single key at 1,000,000 reads/s exceeds what one Redis instance can serve (~100k ops/s), and in a Redis cluster one key lives on exactly one instance. Two fixes:

- **In-process L1 cache**: each app server keeps the hottest few thousand keys in its own memory for 1–5 s. With 200 servers, each serves its share locally; the shared cache sees roughly one refresh per server per TTL.
- **Key replication**: store copies as `key#0` … `key#9` on different instances and read a random one; writes update or delete all copies.

```mermaid
flowchart LR
    C["Clients"] --> CDN["CDN: public cacheable GETs"]
    CDN -->|"miss"| APP["App servers + in-process L1 cache"]
    APP -->|"cache-aside, single-flight, TTL jitter"| R["Redis cluster: hot keys"]
    R -->|"miss"| RR[("Read replicas")]
    APP -->|"writes; reads of own recent writes"| P[("Primary")]
    P -->|"async replication"| RR
    APP -.->|"delete key on write"| R
```

## 4. Decision Table: Choosing Between Approaches

| Approach | Absorbs | Staleness | Breaks when |
| --- | --- | --- | --- |
| Better indexes / query tuning | 2–10× on bad queries | None | Load is already simple key lookups |
| Cache-aside in Redis | Hot keys; 80–95% of reads with skewed popularity | Up to TTL, or until delete | Hot key expiry (stampede), one key above ~100k ops/s, cache cluster loss |
| Read replicas | Queries a cache can't key: lists, joins, searches | Replication lag, ms to seconds | Read-your-writes needed; lag spikes during heavy writes |
| CDN | Public responses identical for many users | Up to cache TTL | Per-user or private responses |
| In-process L1 | Single keys at >100k reads/s | 1–5 s, per server | Data that must change instantly everywhere |

Pick in that order: each step is cheaper to run and reason about than the next.

## 5. Hard Interviewer Follow-Ups

**"The whole Redis cluster restarts. What happens?"** Every read falls through to the database at 120k/s, and the primary dies within seconds. Protect it with a rate limit on cache-miss queries (excess requests get a fast error or stale fallback), warm the cache before taking traffic, and rely on consistent hashing so losing one node only drops ~1/N of keys, not all.

**"Bots request random keys that don't exist."** Every request misses the cache and the database: cache penetration. Store a short-TTL "not found" marker for missing keys, or keep a Bloom filter (a compact bit array that answers "definitely not present" for keys never inserted) and reject those requests before touching the database.

**"How long should the TTL be?"** Long enough that the hit rate is high (minutes to hours for rarely changing data), short enough that a missed delete heals quickly. Data that must never be stale shouldn't come from the cache at all; read it from the primary.

**"Why not update the cache instead of deleting it?"** Two concurrent writers can apply database and cache updates in opposite orders, leaving the cache permanently wrong, as in section 3.1. Deleting is safe in any order, at the cost of one extra miss.

**"Replica lag spikes to 30 seconds during a bulk import."** Replicas apply the same write volume as the primary, often on one apply thread. Throttle the import, route lag-sensitive reads to the primary, and stop sending traffic to replicas whose lag exceeds a threshold.

**"How do you know the cache is working?"** Watch hit rate, miss rate per key prefix, eviction rate, and database QPS from cache misses. A sudden hit-rate drop after a deploy usually means the cache key changed (a new field in the key multiplies distinct keys).

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #01 (URL shortener: [breakdown](../problems/01-url-shortener.md)), #05 (news feed: [breakdown](../problems/09-news-feed.md)), #07 (autocomplete: [breakdown](../problems/12-search-autocomplete.md)), #10 (leaderboard), #12 (key-value store).

# URL Shortener

Read after attempting [PRACTICE.md](../PRACTICE.md) #01. Patterns: [scaling reads](../patterns/01-scaling-reads.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Create a short code for a long URL, optionally with a custom alias and an expiry.
- `GET /{code}` redirects to the long URL.
- Click counts per link, available to the link's owner.

**Non-functional**

- Redirects in < 20 ms p99, and highly available: a broken redirect is a broken link on someone's website.
- Never give the same code to two different URLs.
- Analytics may lag by seconds.

| Quantity | Calculation | Result |
| --- | --- | --- |
| New links | 100 M/day ÷ $10^5$ s/day | ~1,200/s average, ~5,000/s peak |
| Redirects | 100 reads per write | ~120,000/s average, ~400,000/s peak |
| Links over 10 years | 100 M × 365 × 10 | ~365 B |
| Storage | 365 B × ~500 B/row | ~180 TB |
| Code length | Base62 (`0–9`, `a–z`, `A–Z`), 7 characters: $62^7$ | ~3.5 × 10¹² codes, ~10× headroom |

**Design driver.** Reads outnumber writes 100:1 and must be fast everywhere, so the read path shapes the design; on the write path, the hard part is generating unique short codes without a coordination bottleneck.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Link` | `code`, `long_url`, `owner_id`, `created_at`, `expires_at` | PK and partition key `code`; secondary index on `owner_id` for "my links" |
| `ClickEvent` | `code`, `ts`, `referrer`, `country` | Append-only stream, not stored in the link table |
| `ClickCount` | `code`, `minute`, `count` | PK `(code, minute)` |

```http
POST /v1/links
Idempotency-Key: 6f1c...
{"long_url": "https://example.com/very/long/path", "alias": "optional", "expires_at": "optional"}
→ 201 {"code": "aZ3kQ9x", "short_url": "https://sho.rt/aZ3kQ9x"}
→ 409 if the alias is taken

GET /{code}                       → 302 Location: <long_url> | 404 | 410 if expired
GET /v1/links?owner=me&after=<cursor>&limit=50
GET /v1/links/{code}/stats?from=...&to=...
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    U["Browser"] --> WEB["Web servers (stateless)"]
    WEB --> DB[("PostgreSQL: links(code PK, long_url, ...)")]
```

**Write path.** The server generates a code, inserts `(code, long_url)`, and returns it. **Read path.** The server looks up `code` by primary key and returns a redirect.

V1 is correct and handles a few thousand redirects per second. Against the numbers:

| Limit | V1 | Needed |
| --- | --- | --- |
| Reads | One primary, ~15k simple lookups/s | 120k–400k/s |
| Storage | One machine, a few TB | 180 TB |
| Code generation | Depends on the scheme (next section) | 5,000/s, never colliding |

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Collision-Free Short Codes

**What breaks.** The obvious schemes each fail somewhere:

| Scheme | Problem |
| --- | --- |
| Random 7 Base62 characters, check the DB | By the birthday bound, collisions become likely once ~$\sqrt{3.5 \times 10^{12}} \approx 1.9$ M codes exist; long before 365 B, a meaningful share of inserts collide and retry, each costing a database round trip |
| First 7 characters of a hash of the URL | Collisions as above, and two users shortening the same URL get the same code (one can't expire or delete it without affecting the other) |
| Database `AUTO_INCREMENT` | Every create goes through one counter on one primary, and codes are sequential, so anyone can enumerate links |

**First-principles fix.** Uniqueness is easy for integers: hand out each integer once, then encode it. To avoid a central counter on every request, each server **leases a range**:

1. A coordination service (etcd, or one row in a database updated atomically) holds `next_range_start`.
2. A server atomically takes a block of 10,000: it gets `[125,000,000, 125,010,000)`, and the counter advances.
3. The server hands out integers from that range from memory, with no network calls, then leases another block.

At 5,000 creates/s across the fleet, the coordinator sees one lease request every 2 seconds. A crashed server's unused range is simply skipped: gaps are harmless.

**Encoding.** Convert the integer to base 62 by repeated division:

| Step | Value | ÷ 62 | Remainder → char |
| --- | --- | --- | --- |
| 1 | 125,000,000 | 2,016,129 | 2 → `2` |
| 2 | 2,016,129 | 32,518 | 13 → `d` |
| 3 | 32,518 | 524 | 30 → `u` |
| 4 | 524 | 8 | 28 → `s` |
| 5 | 8 | 0 | 8 → `8` |

Reading remainders backward gives `8sud2` (alphabet `0–9a–zA–Z`), padded to 7 characters as `008sud2`. Sequential integers still give guessable neighbors, so before encoding, apply a **reversible permutation** of the 42-bit integer space (for example, a few rounds of a keyed Feistel network): every integer maps to a unique scrambled integer, so uniqueness is preserved and codes look random.

### 4.2 Scaling 400k Peak Redirects

**What breaks.** 400k reads/s is ~27× one primary.

**Fix 1: a cache.** Link popularity is extremely skewed. If ~20% of the links clicked each day receive ~80% of clicks, then caching those links absorbs ~80% of traffic. Size it: suppose 50 M distinct links are clicked daily; 20% is 10 M links × ~500 B ≈ **5 GB**, which fits comfortably in a small Redis cluster. Reads use cache-aside: check Redis, on miss read the database and populate with a TTL. Links almost never change, so staleness only matters on delete or expiry, handled by deleting the key.

**Fix 2: cache penetration.** Scanners request random codes: every one misses the cache and the database. Two defenses: store a `NOT_FOUND` marker for a missing code for ~60 s, and keep a **Bloom filter** of existing codes in each redirect server's memory. A Bloom filter is a bit array where each inserted code sets ~7 hashed bit positions; a code whose positions aren't all set was definitely never inserted, so the server returns 404 without touching anything. At ~10 bits per code, 365 B codes would need ~450 GB, so keep the filter for recent and active links, which cover nearly all real traffic.

**Fix 3: shard the store.** 180 TB needs many machines. Partition by hash of `code`, which spreads both data and reads evenly; every redirect is a single-partition key lookup, so a key-value store (DynamoDB, Cassandra) or sharded Postgres both work. The `owner_id` index for "my links" becomes a separate table keyed by `owner_id`.

### 4.3 `301` vs. `302`, and Analytics Off the Hot Path

**What breaks.** Counting clicks by `UPDATE links SET clicks = clicks + 1` on every redirect turns 400k reads/s into 400k writes/s, hammering hot rows.

**The redirect code decides what you can count:**

| | `301 Moved Permanently` | `302 Found` |
| --- | --- | --- |
| Browser caches the redirect | Yes: repeat clicks never reach you | No |
| Load on your servers | Lower | Every click |
| Accurate click counts | No | Yes |
| Change the target later | Impossible for browsers that cached it | Possible |

With analytics as a requirement, use `302`. The redirect server then emits a click event to a log (Kafka) **asynchronously**, after sending the response: fire-and-forget into a local buffer, so a slow analytics pipeline never delays a redirect. A stream job aggregates events into per-minute counts (`ClickCount`), turning 400k events/s into one upsert per active link per minute.

### 4.4 Custom Aliases, Expiry, and Abuse

**Custom aliases** use the same `code` key space. The insert must fail if taken, atomically:

```sql
INSERT INTO links (code, long_url, owner_id) VALUES ('my-launch', :url, :owner)
ON CONFLICT (code) DO NOTHING;     -- 0 rows inserted → 409 Conflict
```

Generated codes never collide with aliases if aliases are required to contain a character generated codes can't (a hyphen), or if the range-allocated space is kept separate.

**Expiry.** The redirect path checks `expires_at` and returns `410 Gone` (lazy expiry, always correct). A background job deletes expired rows in batches and purges their cache keys (cleanup, never correctness).

**Abuse.** Rate-limit `POST /v1/links` per user and per IP. Check targets against malware and phishing lists. If the service ever fetches target URLs (link previews, safety scans), resolve the hostname and refuse private and link-local addresses such as `10.0.0.0/8` and `169.254.169.254`, the cloud metadata endpoint: otherwise a user can make your servers request internal resources (server-side request forgery).

### Final Production Architecture

```mermaid
flowchart LR
    U["Browser"] --> LB["Load balancer"]
    LB --> R["Redirect servers: Bloom filter of active codes"]
    R -->|"cache-aside, NOT_FOUND markers"| C["Redis: hot links"]
    C -->|"miss"| KV[("Link store, sharded by hash(code)")]
    R -.->|"async click events"| K["Kafka"] --> AGG["Stream aggregation: per-minute counts"] --> CNT[("ClickCount")]
    LB --> W["Create servers: leased ID ranges, permute, Base62"]
    W --> COORD["Range coordinator (etcd)"]
    W --> KV
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| Redis node | ~1/N of hot links fall through to the store | Consistent hashing; store sized for a cache-miss surge; rate-limit misses |
| Range coordinator | New ranges can't be leased | Servers hold ranges for minutes; creates continue until ranges run out; coordinator is a 3-node consensus cluster |
| Link store shard | Links on that shard fail to redirect if not cached | Replicas per shard with automatic failover; hot links are cached anyway |
| Kafka / analytics | Click counts lag | Redirects unaffected; events buffer locally and in Kafka |
| Viral link | One cache key at very high QPS | In-process L1 cache on redirect servers; CDN caching of the redirect for a few seconds |

**Alert on:** redirect p99 latency and error rate; cache hit rate (a drop means database load is about to spike); consumer lag on the click pipeline.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 4 M redirects/s | Serve redirects from the CDN edge for seconds-long TTLs; L1 caches everywhere |
| 1.8 PB over 10 years | Expire inactive links; move cold links to cheaper storage tiers |
| Global latency | Read replicas of the link store per region; creates stay single-region with async replication |
| Click volume | Sample raw events; keep exact per-minute aggregates only |

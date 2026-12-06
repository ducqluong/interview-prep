# Search Autocomplete

Read after attempting [PRACTICE.md](../PRACTICE.md) #07. Patterns: [search, typeahead, and geo](../patterns/08-search-typeahead-and-geo.md), [scaling reads](../patterns/01-scaling-reads.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- As the user types, show the top 5 query completions for the current prefix.
- Rank by popularity, favoring recent popularity, so trending queries rise within minutes.
- Remove offensive or disallowed suggestions.

**Non-functional**

- p99 < 50 ms per keystroke, including the network.
- Highly available; suggestions may be minutes stale.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Searches | 5 B/day ÷ $10^5$ s | ~60,000/s average, ~200,000/s peak |
| Suggestion requests | ~4 keystrokes per query reach the server (after debouncing) | ~800,000/s at peak |
| Distinct queries worth suggesting | Popular queries after a frequency threshold | ~100 M |
| Trie size | ~100 M queries × ~25 characters, plus top-5 lists per node | Tens of GB |

**Design driver.** 800,000 requests/s under a 50 ms budget means every lookup must be a precomputed answer read from memory, never a computation over query logs.

## 2. Core Entities and API Contract

| Entity | Fields | Notes |
| --- | --- | --- |
| `QueryLog` event | `query`, `ts`, `locale`, `user_segment` | Appended to Kafka by the search service |
| `QueryCount` | `query`, `locale`, `decayed_count`, `updated_at` | Aggregation output |
| `TrieSnapshot` | `version`, `locale`, prefix → top-5 | Immutable, built periodically |

```http
GET /v1/suggest?q=sys&locale=en-US&limit=5
→ 200 Cache-Control: max-age=300
{"prefix": "sys", "suggestions": ["system design", "systemctl", "sysadmin", "system32", "sysco"]}
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    U["Browser"] --> API["Suggest API"]
    API --> DB[("PostgreSQL: query_counts(query, count)")]
```

**Path.** Each keystroke runs:

```sql
SELECT query FROM query_counts WHERE query LIKE 'sys%' ORDER BY count DESC LIMIT 5;
```

**Where it breaks.** An index on `query` finds the rows starting with `sys`, but they must all be sorted by `count` to take the top 5. For `s`, that's millions of rows per keystroke. At 800,000 requests/s against a database that handles ~15k simple queries/s, V1 is ~50× short on throughput even before the sorting cost, and counts updated on every search make the table a write hot spot too.

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 A Trie With Precomputed Top-K at Every Node

**Fix.** A **trie** stores strings character by character: each node is a prefix, and its children extend it by one character. Walking prefix `sys` takes 3 steps. Finding the most popular completions under a node would still mean visiting its whole subtree, so each node **stores its own top 5**, computed when the trie is built.

Insert three queries with counts `system` (900), `sysadmin` (300), `syntax` (500):

| Node | Stored top 5 |
| --- | --- |
| `s` → `sy` | `system` (900), `syntax` (500), `sysadmin` (300) |
| `syn` | `syntax` (500) |
| `sys` | `system` (900), `sysadmin` (300) |
| `syst` … `system` | `system` (900) |
| `sysa` … `sysadmin` | `sysadmin` (300) |

A lookup walks $L$ characters ($L \le 50$) and returns the stored list: $O(L)$, no subtree traversal, no sorting at query time. Building costs more: each query's count is propagated into the top-5 list of every ancestor node, once per build, offline.

Memory, estimated:

| Component | Calculation | Size |
| --- | --- | --- |
| Distinct prefixes | ~100 M queries share most prefixes; roughly 300 M distinct prefix nodes | 300 M nodes |
| Top-5 list per node | 5 × 4-byte query IDs | 20 B per node → 6 GB |
| Node structure (child pointers, compacted) | ~40 B per node | 12 GB |
| Query strings, stored once | 100 M × ~25 B | 2.5 GB |
| Total | | ~20 GB |

Twenty GB fits in RAM on one server, so each replica can hold the whole trie for a locale; sharding becomes necessary only with many locales or much larger vocabularies. Prefixes longer than ~20 characters are rare and can be served from a smaller structure or not at all.

The 50 ms budget, spent:

| Segment | Time |
| --- | --- |
| Client debounce | Not counted: it's deliberate waiting before the request |
| Network to the nearest edge | 10–30 ms |
| CDN hit (short prefixes) | ~1 ms |
| CDN miss → suggest server, trie walk | 1–5 ms |
| Response rendering | ~5 ms |

The trie walk is the smallest part, which is why the design spends its effort on caching and placement rather than faster lookups.

### 4.2 Ranking Pipeline: Batch Counts, Recent Trends, Atomic Swaps

**What breaks.** Updating counts and top-5 lists in the live trie on every search would turn 60,000 searches/s into constant writes to shared nodes, with locking on the hottest prefixes.

**Fix.** Separate counting from serving.

1. The search service appends every query to a log (Kafka).
2. An hourly batch job computes each query's **decayed count**: older searches count for less, for example $\text{score} = \sum_i 0.5^{\,\text{age}_i / \text{half-life}}$ with a half-life of a week, so yesterday's fad fades and steady queries stay.
3. A streaming job counts the last ~15 minutes, so a breaking-news query that suddenly spikes is boosted within minutes rather than waiting for the next batch.
4. A builder produces a new **immutable trie snapshot** from the combined scores, writes it to object storage, and suggest servers load it and **swap atomically** (a pointer switch to the new version), never mutating the trie that requests are reading.

Rolling back a bad build is just pointing back to the previous snapshot.

### 4.3 Serving 800,000 Requests per Second

**Reduce requests at the client.** Debounce: send a request only after the user pauses typing for ~100–150 ms, so fast typists send one request for several keystrokes. Cache responses in the browser for the session.

**Cache short prefixes at the edge.** Traffic is heavily skewed toward short prefixes: `a`, `ap`, `app` are typed by almost everyone, and their suggestions change slowly. Responses carry `Cache-Control: max-age=300`, so the CDN serves 1–3 character prefixes, which can be the majority of all requests, without reaching the servers.

**Shard the rest by prefix.** If one replica can't hold the whole trie, split it by prefix range. Even alphabet splits fail: far more queries start with `s` than with `z`. Use a **shard map** built from traffic, such as `a–b`, `c`, `d–f`, …, `s`, `t–z`, so each shard gets a similar share of requests; replicate each shard for throughput.

| Layer | Absorbs |
| --- | --- |
| Debouncing | Keystrokes typed faster than ~150 ms apart |
| Browser cache | Repeated prefixes within a session |
| CDN | Short, popular prefixes (often >50% of requests) |
| Suggest servers (in-memory trie, sharded by prefix) | Everything else, in < 5 ms server time |

### 4.4 Filtering and Personalization

**Filtering.** A blocklist of offensive or legally restricted terms is applied when the trie is built, so disallowed queries never enter any top-5 list. An emergency removal (a harmful query trending right now) goes into a small denylist checked at serve time until the next build.

**Personalization.** Global top-5 lists are shared and cacheable; per-user suggestions aren't. Blend them at the client or the server: fetch the global list (cached), then merge in the user's own recent searches matching the prefix, stored per user in a small key-value store. Locale-specific tries (`en-US`, `de-DE`) cover the biggest relevance difference cheaply.

### Final Production Architecture

```mermaid
flowchart LR
    U["Browser: debounce 150 ms, session cache"] --> CDN["CDN: short prefixes, max-age 300"]
    CDN -->|"miss"| SS["Suggest servers: in-memory trie snapshot, sharded by prefix range"]
    SS -.->|"serve-time denylist"| SS
    SEARCH["Search service"] --> K["Kafka: query log"]
    K --> BATCH["Hourly decayed counts"]
    K --> STREAM["Last-15-min trending counts"]
    BATCH --> BUILD["Trie builder: blocklist, top-5 per node"]
    STREAM --> BUILD
    BUILD --> OBJ[("Snapshots in object storage")]
    OBJ -->|"load, atomic swap"| SS
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| Builder fails | Suggestions go stale | Servers keep the last snapshot; alert on snapshot age |
| Bad snapshot (empty or corrupted) | Wrong suggestions everywhere | Validate size and sample lookups before swapping; one-step rollback |
| A shard's replicas down | Prefixes in that range | Several replicas per shard; CDN still serves short prefixes |
| Streaming job lag | Trends appear late | Batch path still updates hourly |
| Harmful suggestion trending | Reputational | Serve-time denylist takes effect in seconds |

**Alert on:** suggest p99 latency; snapshot age; CDN hit rate (a drop sends far more traffic to servers).

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 8 M requests/s | More CDN prefix caching (longer TTLs for short prefixes); more replicas per shard |
| 1 B suggestible queries | Prune rare queries; cap depth; compress tries |
| Many locales | One trie per locale; small locales share servers |
| Richer ranking (per segment) | Precompute top-k per segment for the largest segments; blend at serve time for the rest |

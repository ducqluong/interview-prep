# Caching Patterns, Eviction, and Stampedes

A cache keeps hot data in RAM, under a millisecond away, in front of a database or object store that takes milliseconds to tens of milliseconds. That speedup lets a small database serve a huge read load, and it also means the database is sized for the cache's hit rate, not for the real traffic. This lesson covers how reads and writes flow through a cache, how it chooses what to evict, and the failure modes that send the whole load straight to the database at once.

---

## 1. Twelve O'Clock

The homepage's "trending items" are cached in Redis under one key with a 5-minute TTL. 10,000 web workers read it constantly; the database computes it in 400 ms with a heavy query. At 12:00:00 the key expires.

| Time | Cache | Database |
| --- | --- | --- |
| 11:59:59.999 | Hit for every worker | Idle for this query |
| 12:00:00.000 | Key gone: every worker misses | — |
| 12:00:00.050 | Still empty: nobody has finished recomputing | 10,000 concurrent copies of the 400 ms query |
| 12:00:02 | Still empty | Connection pool exhausted, CPU at 100%, queries timing out |

Every worker did the reasonable thing ("on a miss, read the database and fill the cache"), and together they took the database down. This is a **cache stampede**, and it is the sharpest of several ways caches fail. Start with how data flows through a cache in the first place.

---

## 2. Read and Write Patterns

| Pattern | Read path | Write path | Risk |
| --- | --- | --- | --- |
| **Cache-aside** (lazy loading) | App checks the cache; on a miss, reads the DB and fills the cache | App writes the DB, then **deletes** the cache key | A brief race between a refill and a write (section 6) |
| **Read-through** | The cache library itself loads from the DB on a miss | As cache-aside or write-through | The cache must know how to query the DB |
| **Write-through** | App reads the cache | App writes the cache, which writes the DB synchronously before acknowledging | Slower writes; fills the cache with data that may never be read |
| **Write-back** (write-behind) | App reads the cache | App writes the cache and gets an immediate acknowledgment; the cache flushes to the DB later | Acknowledged writes are lost if the cache crashes before flushing |

Cache-aside is the common default: the cache holds only data someone actually read, and the database stays the source of truth.

### Delete, Don't Update

On a write, cache-aside deletes the key instead of writing the new value into the cache. Two concurrent writers show why:

| Step | Writer A (sets `x = 1`) | Writer B (sets `x = 2`) | DB | Cache |
| --- | --- | --- | --- | --- |
| 1 | Write DB: `x = 1` | | 1 | old |
| 2 | | Write DB: `x = 2` | 2 | old |
| 3 | | Update cache: `x = 2` | 2 | 2 |
| 4 | Update cache: `x = 1` | | 2 | **1** |

The two writes reached the database in one order and the cache in the other, and the cache now holds a stale value with nothing scheduled to fix it. With deletes, both writers remove the key, and the next read loads 2 from the database.

Every key also gets a **TTL**, even with explicit invalidation. Invalidations get lost: a delete fails during a network blip, a code path forgets to delete. The TTL bounds how long a wrong value can survive.

---

## 3. Eviction

A cache is smaller than the data behind it, so when it's full, something must go:

| Policy | Evicts | Weakness |
| --- | --- | --- |
| **LRU** (least recently used) | The entry untouched for longest | One scan of many cold keys flushes the hot set |
| **LFU** (least frequently used) | The entry with the fewest accesses | Old popular entries linger long after they cool; counters cost memory |
| **W-TinyLFU** | A small LRU "window" admits newcomers; to enter the main cache, a candidate must have a higher estimated frequency than the entry it would evict | — |

W-TinyLFU estimates frequencies with a compact counting sketch (a Count-Min-style structure, a few bits per key) that it periodically halves, so old popularity decays. Its key idea is **admission**: a key seen once doesn't get to evict a key seen a thousand times. It is the policy behind Java's Caffeine cache and gets near-optimal hit rates across very different workloads.

---

## 4. Stampedes and Their Fixes

Back to twelve o'clock. Three fixes, often combined:

**Leases, or singleflight.** On a miss, only one caller is allowed to recompute; everyone else waits briefly and retries the cache. Facebook's Memcache gives the first misser a **lease token** and tells the others to back off:

```mermaid
sequenceDiagram
    participant C1 as Client 1
    participant C2 as Client 2
    participant MC as Memcache
    participant DB as Database
    C1->>MC: get(trending)
    MC-->>C1: miss + lease token 42
    C2->>MC: get(trending)
    MC-->>C2: miss, lease held: retry in 10 ms
    C1->>DB: run the 400 ms query
    DB-->>C1: value
    C1->>MC: set(trending, value, token 42)
    C2->>MC: retry get(trending)
    MC-->>C2: hit
```

Inside a single process, **singleflight** does the same thing in memory: concurrent misses for one key share one in-flight load. Either way, the database sees one query instead of 10,000.

**Probabilistic early recomputation.** Instead of every worker discovering the expiry at the same instant, each worker, on each read, may decide to refresh a little early. In the XFetch scheme, a reader refreshes when

$$\text{now} - \delta \cdot \beta \cdot \ln(\text{rand}()) \ge \text{expiry}$$

where $\delta$ is how long recomputing takes, $\beta$ is a tuning factor near 1, and $\text{rand}()$ is uniform in $(0, 1]$, so $-\ln(\text{rand}())$ is a positive random amount. Far from expiry the condition is almost never true; as expiry approaches it becomes likely, so typically one reader refreshes slightly before the key expires, while everyone else still hits.

**Background refresh.** For a handful of known hot keys, a scheduled job rewrites them before they expire, and readers never miss at all.

---

## 5. Penetration: Keys That Don't Exist

A bot requests `/item/8f3a91c2`, `/item/b71e0d44`, and so on: random IDs that don't exist. Every request misses the cache (nothing was ever cached for those keys), then misses the database, and nothing gets cached, so the next random ID does the same. This is **cache penetration**, and the cache provides no protection.

Two fixes:

- **Negative caching:** store a short-TTL `NOT_FOUND` marker for a missing key, so repeats of the same ID stop at the cache.
- **A Bloom filter** of every existing key in front of the database. A key the filter says is "definitely not present" is rejected without a database query. Random IDs almost never pass a filter sized for a 1% false-positive rate.

Negative caching handles repeats of one key; only the Bloom filter handles a stream of fresh random keys.

---

## 6. Stale Sets

Cache-aside has one race left, even with deletes:

| Step | Reader R | Writer W | DB | Cache |
| --- | --- | --- | --- | --- |
| 1 | Miss; reads DB: `v1` | | `v1` | empty |
| 2 | Pauses (GC, slow network) | | `v1` | empty |
| 3 | | Writes DB: `v2`; deletes key | `v2` | empty |
| 4 | Wakes; sets cache to `v1` | | `v2` | **`v1`** |

R's late `set` installs a value that was already outdated, and it stays until its TTL expires. Memcache leases fix this too: W's delete **invalidates R's lease token**, so when R finally sends `set(key, v1, token)`, Memcache sees the token is no longer valid and silently discards the write.

---

## 7. When Cache Nodes Fail

A cache cluster spreads keys over many nodes. When one dies, its keys become misses, and their full load lands on the database.

- With `hash(key) mod N` placement, removing one node changes $N$, so almost **every** key maps to a different node: the whole cache goes cold at once.
- With **consistent hashing**, only the dead node's share, about $1/N$ of keys, moves.

Even $1/N$ of a large site's traffic can overwhelm the database. Facebook's Memcache adds a **gutter pool**: a few standby servers that take over a failed node's keys with short TTLs, absorbing the misses until the node is replaced.

---

## 8. Layers of Cache

### In-Process L1 + Shared L2

A remote Redis read costs a network round trip, about 0.5 ms. For the hottest keys, services add an **in-process L1 cache** (a few hundred MB in each server's own memory, with TTLs of seconds) in front of the **shared L2** (Redis or Memcached):

| Layer | Latency | Size | Consistency |
| --- | --- | --- | --- |
| L1: in-process | Nanoseconds to microseconds | Per server, small | Each server's copy can be stale for up to its short TTL; invalidations broadcast over pub/sub shorten that |
| L2: shared cache | ~0.5 ms | Cluster-wide, large | One copy per key |
| Database | Milliseconds | Everything | Source of truth |

L1 absorbs the hottest keys entirely, which also protects the L2 node that would otherwise hold a single hot key and receive every request for it.

### Tiered Storage

The same idea extends past caches to storage itself, ordered by speed and price:

| Tier | Latency | Capacity | Cost |
| --- | --- | --- | --- |
| GPU HBM / DRAM | Nanoseconds | GBs | Highest per GB |
| Local NVMe SSD | Tens of µs | TBs | Moderate |
| Object storage (S3) | Tens of ms | Unbounded | Pennies per GB |

Systems move immutable blocks down the ladder as they cool: old SSTables, Kafka log segments, Parquet files, and cold LLM KV-cache prefixes.

---

## 9. The Read Path, Defended

```mermaid
flowchart LR
    req["Read key"] --> l1{"L1 in-process hit?"}
    l1 -- "yes" --> done["Return"]
    l1 -- "no" --> l2{"L2 shared cache hit?"}
    l2 -- "yes" --> done
    l2 -- "no" --> bloom{"Bloom filter: could it exist?"}
    bloom -- "no" --> nf["Return not found"]
    bloom -- "maybe" --> lease{"Lease / singleflight: am I the loader?"}
    lease -- "no" --> wait["Back off, retry cache"] --> l2
    lease -- "yes" --> db["Query DB, set cache with lease token and TTL"] --> done
```

A cache multiplies a database's capacity by its hit rate, so anything that drops the hit rate suddenly, such as a hot key expiring, a flood of nonexistent keys, or a node dying, multiplies the database's load by the same factor. Leases, early refresh, Bloom filters, negative entries, consistent hashing, and gutter pools each cap one of those multipliers.

---

## Further Reading

- Nishtala et al., ["Scaling Memcache at Facebook"](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala), NSDI 2013 (leases, stale sets, gutter pools).
- Vattani et al., ["Optimal Probabilistic Cache Stampede Prevention"](https://cseweb.ucsd.edu/~avattani/papers/cache_stampede.pdf), VLDB 2015 (XFetch).
- Einziger et al., ["TinyLFU: A Highly Efficient Cache Admission Policy"](https://arxiv.org/abs/1512.00727).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 4, "Keeping Everything in Memory."

---

## Q&A

<!-- id: db-cache-aside-vs-through -->
<details>
<summary>Cache-aside vs. write-through vs. write-back: which risks data loss on a cache crash?</summary>

Write-back, because writes ack in cache and flush to the DB asynchronously.
</details>

<!-- id: db-cache-write-through p1 -->
<details>
<summary>What are the two downsides of write-through caching?</summary>

Higher write latency from synchronous DB writes, and caching cold data never read.
</details>

<!-- id: db-cache-delete-vs-update -->
<details>
<summary>Under cache-aside, why delete a cache key on write instead of updating it?</summary>

Concurrent writes can finish in opposite orders in DB and cache, leaving stale data.
</details>

<!-- id: db-cache-ttl p1 -->
<details>
<summary>Why attach a TTL even when writes explicitly invalidate cache keys?</summary>

It acts as a safety net so missed invalidations eventually self-heal.
</details>

<!-- id: db-cache-tinylfu p2 -->
<details>
<summary>How does W-TinyLFU stop a burst of one-time keys from evicting popular ones?</summary>

Admission: a newcomer enters only if its sketched frequency beats the victim's.
</details>

<!-- id: db-cache-stampede -->
<details>
<summary>What triggers a cache stampede (thundering herd)?</summary>

A hot key expires and thousands of concurrent misses query the DB simultaneously.
</details>

<!-- id: db-cache-stampede-fix -->
<details>
<summary>How do Memcache leases (or singleflight) stop a cache stampede?</summary>

Only one caller gets a lease to query the DB while others briefly back off.
</details>

<!-- id: db-cache-xfetch p2 -->
<details>
<summary>How does probabilistic early recomputation (XFetch) avoid synchronized expiry misses?</summary>

Each reader randomly refreshes early, increasingly likely near expiry, so typically one refreshes.
</details>

<!-- id: db-cache-penetration -->
<details>
<summary>How do you stop cache penetration from repeated queries for nonexistent keys?</summary>

Store short-TTL negative cache entries (`"NOT_FOUND"`) or front the DB with a Bloom filter.
</details>

<!-- id: des-case-url-bloom-penetration p1 -->
<details>
<summary>How do you stop nonexistent random short codes from bypassing cache and hammering the DB?</summary>

Use a Bloom filter or short-TTL negative cache entries to reject missing keys early.
</details>

<!-- id: db-cache-stale-set p2 -->
<details>
<summary>How does a Memcache lease block a paused reader from writing a stale value?</summary>

A concurrent delete invalidates the lease token, so Memcache rejects the late `set`.
</details>

<!-- id: db-cache-consistent-hash -->
<details>
<summary>How much traffic shifts to the DB when one cache node dies under consistent hashing vs. <code>mod N</code>?</summary>

1/N of keys under consistent hashing vs. almost every key under `mod N`.
</details>

<!-- id: db-cache-gutter-pool p2 -->
<details>
<summary>What role does a gutter pool play in Facebook's Memcache architecture?</summary>

Standby cache servers temporarily hold a dead node's keys with short TTLs, shielding the DB.
</details>

<!-- id: db-cache-l1-l2 p1 -->
<details>
<summary>What does an in-process L1 cache add in front of a shared Redis L2?</summary>

Microsecond hits for the hottest keys, shielding the L2 node, at seconds of staleness.
</details>

<!-- id: db-tier-storage p1 -->
<details>
<summary>What is the storage tiering ladder from fastest/smallest to slowest/cheapest?</summary>

GPU HBM / DRAM → local NVMe SSD → object storage (S3).
</details>

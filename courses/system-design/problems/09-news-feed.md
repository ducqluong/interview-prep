# News Feed

Read after attempting [PRACTICE.md](../PRACTICE.md) #05. Patterns: [high-fanout feeds](../patterns/07-high-fanout-feeds.md), [scaling reads](../patterns/01-scaling-reads.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Users post text and media, and follow other users.
- The home feed shows recent posts from followed accounts, newest first, with infinite scroll.
- New posts appear in followers' feeds within seconds.

**Non-functional**

- Feed load p99 < 200 ms.
- Feeds always available; a few seconds of staleness is fine.
- Some accounts have 50 M followers.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Daily active users | Given | 500 M |
| New posts | 5 M/day ÷ $10^5$ s | ~60/s average, ~300/s peak |
| Feed reads | Given | 100,000/s average |
| Average follows per user | Given | ~200 |
| Average followers per post | Skewed: median ~100, a few at 50 M | Push fan-out ≈ 5 M posts × ~200 = ~1 B timeline inserts/day ≈ 12k/s, excluding celebrities |
| Celebrity post | 50 M followers | 50 M inserts for one post |

**Design driver.** Reads (100k/s) vastly outnumber posts (60/s), so feeds must be precomputed, but the follower distribution's long tail means precomputing every feed on write is impossible for the biggest accounts.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Post` | `post_id` (Snowflake: time-ordered 64-bit), `author_id`, `text`, `media_keys`, `created_at` | PK `post_id`; index `(author_id, post_id)` |
| `Follow` | `follower_id`, `followee_id`, `created_at` | PK `(follower_id, followee_id)`; reverse index `(followee_id, follower_id)` |
| `Timeline` (cache) | `user_id` → sorted set of `(post_id, ts)`, latest ~500 | Redis key `tl:{user_id}` |

```http
POST /v1/posts            Idempotency-Key: ...   {"text": "...", "media_keys": [...]}  → 201 {"post_id": "..."}
POST /v1/follows          {"followee_id": "u_9"}                                       → 201
GET  /v1/feed?cursor=<opaque>&limit=20                                                 → 200 {"posts": [...], "next_cursor": "..."}
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    U["Users"] --> API["Feed API"]
    API --> DB[("PostgreSQL: posts, follows")]
```

**Write path.** Insert into `posts`. **Read path.** Join `follows` with `posts`, newest first:

```sql
SELECT p.* FROM posts p
JOIN follows f ON f.followee_id = p.author_id
WHERE f.follower_id = :me AND p.post_id < :cursor
ORDER BY p.post_id DESC LIMIT 20;
```

**Where it breaks.** For a user following 200 accounts, the database reads recent posts from each of 200 index ranges and merges them: ~200 index probes, ~10–50 ms. At 100,000 feed loads/s that's ~20 M index probes per second, against a primary that handles ~15k simple queries/s. V1 is ~1,000× short on reads, and adding replicas only buys a factor of a few.

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Push, Pull, and the Hybrid

**Push (fan-out on write).** When a post is created, a worker reads the author's followers and inserts `(post_id, ts)` into each follower's timeline sorted set, trimmed to the newest 500. A feed read becomes one `ZREVRANGE`.

**Pull (fan-out on read).** Store each author's recent posts once; at read time, gather from every followed author and merge. V1 was pull.

| Author | Push cost per post | Pull cost per feed read |
| --- | --- | --- |
| Normal (100 followers) | 100 inserts, ~1 ms of worker time | — |
| Celebrity (50 M followers) | 50 M inserts: at ~1 M inserts/s across workers, ~50 s, during which other authors' posts wait in the queue | One extra read per follower's feed load |
| Reader following 200 normal authors | — | 200 reads per load (V1's problem) |

Push is cheap for the long tail and impossible for celebrities; pull is the reverse. **Hybrid**: push for authors with fewer than ~10,000 followers; for authors above that, push nothing and keep their recent posts in a per-author cache (`recent:{author_id}`).

Trace one feed read for a user whose pushed timeline holds 300 entries and who follows 2 celebrities:

| Step | Operation | Cost |
| --- | --- | --- |
| 1 | `ZREVRANGE tl:me` with score below the cursor, 20 entries | 1 Redis call |
| 2 | Read the follow list's celebrity subset (cached per user) | 1 call |
| 3 | `ZREVRANGE recent:celeb1` and `recent:celeb2`, 20 each | 2 calls |
| 4 | Merge three sorted lists by `post_id`, keep 20 | In memory |
| 5 | Batch-fetch the 20 post bodies from the post cache | 1 call |

~5 cache calls, a few milliseconds. Timelines store only IDs and timestamps (~16 bytes per entry, ~8 KB per user), never post bodies, so edits and deletes need no fan-out.

The threshold is tuned by cost: an author belongs above it when pushing their posts (followers × posts per day) costs more than the extra reads their followers' feeds would make pulling them.

**Inactive users.** Pushing to users who haven't opened the app in a month wastes most fan-out work. Skip users inactive for, say, 30 days; when one returns, build their timeline once by pulling, then resume pushing.

### 4.2 Hydration, Pagination, and Media

**Hydration.** Post bodies live in a post cache (Redis or Memcached, keyed by `post_id`) in front of the post store, which is sharded by `post_id`. Feed results are hydrated with one batched multi-get. Author names and avatars come from a user cache the same way.

**Cursor pagination.** `next_cursor` encodes the last `post_id` returned (Snowflake IDs are time-ordered and unique, so they serve as both sort key and tiebreaker). The next page asks each source for entries below that ID. New posts arriving at the top don't shift anything, unlike `OFFSET`, which would repeat or skip posts as the feed grows.

**Media.** Images and videos are uploaded directly to object storage with presigned URLs and served through a CDN; posts store only media keys. The feed API never touches media bytes.

### 4.3 Consistency: Deletes, Unfollows, and Privacy

| Event | Handling |
| --- | --- |
| Post deleted | Mark deleted in the post store and purge from the post cache. Timeline entries remain but hydration drops IDs that no longer resolve, so feeds heal with no fan-out |
| Unfollow a normal author | Their past entries remain in the timeline; hydration filters entries whose author is no longer followed (check against the cached follow set), and a background job removes them |
| Unfollow a celebrity | Nothing to undo: celebrities are pulled from the current follow list |
| Account goes private | Hydration checks visibility; cached posts carry a visibility flag |

### 4.4 Ranking Hook

A ranked feed keeps the same skeleton: the merge produces ~500 candidates instead of 20, a ranking service scores them with features computed asynchronously (author affinity, engagement so far, recency), and the top 20 are returned. Candidates for the next page are cached briefly so scrolling stays consistent.

### Final Production Architecture

```mermaid
flowchart LR
    U["Users"] --> API["Feed API"]
    API -->|"create post"| PS[("Post store, sharded by post_id")]
    PS --> K["Fan-out queue"]
    K --> FO["Fan-out workers: skip inactive users"]
    FO -->|"followers under 10k: push post_id, ts"| TL["Timeline cache: tl:user, newest 500"]
    FO -->|"followers over 10k: no push"| RC["Celebrity recent-posts cache"]
    API -->|"read: timeline + followed celebrities, merge, cursor"| TL
    API --> RC
    API -->|"hydrate by post_id"| PC["Post cache"] --> PS
    API --> FG[("Follow graph + cached celebrity follow sets")]
    MEDIA["Media via presigned upload + CDN"] -.-> U
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| Fan-out queue backs up | New posts appear late | Celebrities already off the push path; scale workers; alert on lag |
| Timeline cache node lost | Those users' timelines empty | Rebuild on demand by pulling, rate-limited |
| Post cache cold after restart | Hydration hits the store | Store sized for a miss surge; warm the cache from recent posts |
| A post goes viral | Hot key in the post cache | Replicate hot post keys; in-process L1 cache on feed servers |
| Follow graph lag | Feed reflects follows seconds late | Acceptable by requirement |

**Alert on:** feed p99 latency; fan-out consumer lag (post-to-feed delay); timeline cache hit rate.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 1 M feed reads/s | More cache replicas per shard; L1 caches for the hottest posts |
| Timeline memory (5 B users × 8 KB) | Shorter cached timelines for light users; rebuild on demand |
| Multi-region | Timelines per region; posts replicated asynchronously; fan-out runs in each region |
| Heavier ranking | Precompute candidate scores; cache ranked pages per user for minutes |

# High-Fanout Feeds

A feed shows each user the recent posts of everyone they follow. The tension is where to pay for the fan-out: when an author posts (copy the post to every follower) or when a reader looks (gather posts from everyone followed). Follower counts range from ten to a hundred million, so either choice alone fails for someone.

## 1. When You Spot This Pattern

- "Home timeline," "following feed," "activity stream."
- Follower distribution with a long tail: most users have hundreds, a few have tens of millions.
- Reads in the hundreds of thousands per second, p99 < 200 ms.
- New posts should appear within seconds.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Reader"] --> API["Feed API"]
    API --> DB[("posts + follows tables")]
```

```sql
SELECT p.* FROM posts p
JOIN follows f ON f.followee_id = p.author_id
WHERE f.follower_id = :me
ORDER BY p.created_at DESC LIMIT 50;
```

For a user following 1,000 accounts, over 100 M posts: the database finds 1,000 followees, then for each one reads its recent posts from an index, then merges and sorts them all to keep 50. That's roughly 1,000 index range reads per feed load, tens of milliseconds at best. At 100,000 feed loads per second, it's 100 M index reads per second. No single database survives that.

## 3. Step-by-Step Evolution

### 3.1 Precompute Feeds: Fan-Out on Write (Push)

When someone posts, a background worker inserts the post's ID into a cached timeline for each follower, a Redis list or sorted set capped at the latest ~500 entries. Reading a feed becomes one cache read.

| Author | Followers | Work per post | Read cost |
| --- | --- | --- | --- |
| Normal user | 500 | 500 small cache inserts, a few ms | One `LRANGE`/`ZREVRANGE`, < 2 ms |
| Celebrity | 50,000,000 | 50 M inserts | — |

At ~1 M inserts per second across the worker fleet, one celebrity post takes ~50 s to reach everyone, and during that time every other author's posts wait behind it in the queue. A few celebrities posting at once means minutes of lag for the whole system. Storage multiplies too: every post is copied once per follower.

### 3.2 Gather at Read Time: Fan-Out on Read (Pull)

The opposite: store each author's recent posts once, and at read time fetch recent posts from each followed author and merge. Celebrities cost nothing extra on write, but readers following 1,000 authors pay 1,000 lookups per load, which is V1's problem again.

### 3.3 Hybrid: Push for Most, Pull for Celebrities

Split authors by follower count at a threshold, say 10,000:

- Authors **below** the threshold: push post IDs into followers' timelines.
- Authors **above** it: don't push. Keep their recent posts in a small per-author cache.
- At read time: read the user's pushed timeline, add the recent posts of the few celebrities they follow, merge by time, and take the top N.

Trace one read for a user whose timeline cache holds 200 pushed IDs and who follows 3 celebrities:

| Step | Action | Cost |
| --- | --- | --- |
| 1 | Read top 50 `(post_id, ts)` from the user's timeline | 1 cache read |
| 2 | Read the latest 20 posts from each of 3 celebrity caches | 3 cache reads |
| 3 | Merge the 4 sorted lists by `ts`, keep 50, remember the last `ts` as the cursor | In memory |
| 4 | Fetch post bodies for the 50 IDs from the post cache | 1 batched read |

Five cache operations, a few milliseconds. The timeline stores only `(post_id, ts)` pairs (~16 bytes), never post bodies: edits and deletions need no fan-out, and 500 entries per user cost ~8 KB.

The next page passes the cursor (`before = ts of the last item`), and each source is read again from that point, so new posts arriving at the top don't shift the pages.

```mermaid
flowchart LR
    A["Author posts"] --> PS[("Post store + post cache")]
    A --> K["Fan-out queue"]
    K -->|"author below threshold: push post_id, ts"| TL["Per-user timeline cache: latest 500 IDs"]
    K -->|"author above threshold: no push"| CEL["Per-celebrity recent posts cache"]
    R["Reader"] --> FS["Feed service"]
    FS --> TL
    FS --> CEL
    FS -->|"merge by ts, cursor, hydrate"| PS
```

## 4. Decision Table: Choosing Between Approaches

| Approach | Write cost | Read cost | Breaks for |
| --- | --- | --- | --- |
| Pull (fan-out on read) | 1 write per post | One lookup per followed author | Readers following many accounts |
| Push (fan-out on write) | One insert per follower | 1 cache read | Authors with millions of followers |
| Hybrid with a threshold | Push only for authors below ~10k–100k followers | 1 + (celebrities followed) reads | Rarely; tune the threshold by measuring both costs |

## 5. Hard Interviewer Follow-Ups

**"What about users who haven't logged in for months?"** Don't push to inactive users: it wastes writes and memory. When they return, build their timeline once by pulling, then resume pushing.

**"How do you pick the threshold?"** Compare costs: pushing costs one insert per follower per post; pulling costs one extra read per reader per load. An author whose followers × posts-per-day exceeds what readers would pay pulling them belongs above the threshold. In practice it's tuned between ~10k and ~100k followers.

**"A post is deleted."** Remove it from the post store and post cache. Timelines still hold its ID; hydration skips IDs that no longer exist, so feeds heal without fan-out.

**"Someone unfollows a celebrity."** Nothing to undo: celebrities are pulled at read time from the current follow list. Unfollowing a normal author leaves their old IDs in the timeline; filter by the current follow list during hydration, or remove them lazily.

**"Ranked feed instead of chronological?"** The merge produces candidates (a few hundred IDs); a ranking service scores them with precomputed features. The fan-out structure stays the same.

**"How fresh is it?"** Pushed posts arrive after queue lag (seconds); celebrity posts are read live. Alert on fan-out consumer lag.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #05 (news feed: [breakdown](../problems/09-news-feed.md)), #04 (notifications fan-out).

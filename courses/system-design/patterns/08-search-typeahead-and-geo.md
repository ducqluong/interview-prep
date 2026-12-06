# Search, Typeahead, and Geo

Three common query shapes (find documents containing these words, suggest completions for this prefix, find things near this point) all defeat an ordinary B-tree index. The tension: each needs its own specialized structure, built from the source of truth and kept fresh without making writes slow.

## 1. When You Spot This Pattern

- "Search products / messages / documents by keyword," with relevance ranking.
- "Suggest completions as the user types," at < 50 ms per keystroke.
- "Find drivers / restaurants within 2 km."
- Data in the millions to billions of rows, with queries in the tens of thousands per second.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    U["User"] --> API["Query API"]
    API --> DB[("PostgreSQL")]
```

| Query | V1 SQL | Why it breaks |
| --- | --- | --- |
| Keyword search | `WHERE body LIKE '%redis%'` | A leading `%` can't use a B-tree index: every row is scanned. 100 M rows per query, and no notion of which match is most relevant |
| Typeahead | `WHERE query LIKE 'sys%' ORDER BY count DESC LIMIT 5` | The prefix can use an index, but `'s'` matches millions of rows that must all be sorted by count, on every keystroke |
| Nearby | `WHERE lat BETWEEN ... AND lng BETWEEN ...` | An index helps on one column only; the other is filtered row by row. Boxes crossing longitude ±180° need special cases |

## 3. Step-by-Step Evolution

### 3.1 Full-Text Search: The Inverted Index

Instead of scanning documents for a word, store for each word the list of documents containing it (its **posting list**):

| Term | Posting list |
| --- | --- |
| `redis` | 4, 17, 230, 9001 |
| `cache` | 17, 52, 230 |

`redis AND cache` intersects two sorted lists: {17, 230}, touching a few thousand IDs instead of 100 M documents. Matches are ranked by **BM25**, which scores a document higher when it contains the query terms often (relative to its length) and when those terms are rare across the collection, so "redis" outweighs "the."

At scale the index is split into shards by document. A query goes to every shard (**scatter**), each returns its local top 10, and a coordinator merges them into the global top 10 (**gather**). New documents become searchable after a short refresh, about a second, and the index is built from the primary database through a change stream, so it can always be rebuilt.

### 3.2 Typeahead: A Trie With Answers Precomputed

A **trie** is a tree of characters: the path `s → y → s` reaches the node for prefix `sys`. Walking a prefix of length $L$ takes $O(L)$ steps. Finding the top 5 completions below that node would still mean searching its whole subtree, so each node **stores its own top-5 list**, computed when the trie is built:

| Node | Stored top 5 |
| --- | --- |
| `s` | `spotify`, `sports`, `system design`, `starbucks`, `sql` |
| `sy` | `system design`, `syntax error`, `sydney`, `symptoms`, `synonym` |
| `sys` | `system design`, `systemctl`, `sysadmin`, `system32`, `sysco` |

A lookup is now: walk $L$ characters, return the stored list. No sorting at query time.

The counts come from query logs, aggregated offline (hourly) with a **time decay** (older searches count for less) so trends rise and fade, plus a small streaming counter for the last few minutes so breaking news appears quickly. A new trie is built as an immutable snapshot and swapped in atomically, rather than mutated on every query.

### 3.3 Geo: Divide the Map Into Cells

**Geohash** encodes a point as a string by repeatedly splitting the world in half (alternating longitude and latitude) and writing each choice as a bit, five bits per base-32 character. Nearby points usually share a prefix: 6 characters ≈ a 1.2 km × 0.6 km cell. "Nearby" becomes "same cell prefix," an indexable lookup.

The boundary bug: two points 10 meters apart on opposite sides of a cell edge share no prefix at all. Searching only the user's cell misses the restaurant across the street. The fix is to query the user's cell **and its 8 neighbors**, then filter candidates by exact distance.

Fixed-size cells fail on density: a Manhattan cell holds 5,000 restaurants, a desert cell none. A **quadtree** splits any cell holding more than, say, 100 points into four children, so each leaf holds a bounded number. Redis's `GEO` commands store points in a sorted set scored by a 52-bit geohash, giving radius queries out of the box for moderate scale.

```mermaid
flowchart LR
    DB[("Primary DB")] -->|"change stream"| IDX["Indexer"]
    IDX --> SI["Search index shards: inverted index, BM25"]
    LOGS["Query logs"] --> AGG["Hourly aggregation with decay + recent-minutes counter"]
    AGG --> TRIE["Trie snapshot: top-k per node, swapped atomically"]
    LOC["Location updates"] --> GEO["Geo index: cell → IDs, quadtree for dense areas"]
    Q["Query API"] -->|"scatter-gather top-k"| SI
    Q --> TRIE
    Q -->|"cell + 8 neighbors, exact filter"| GEO
```

## 4. Decision Table: Choosing Between Approaches

| Query | Structure | Freshness | Watch out for |
| --- | --- | --- | --- |
| Keywords, ranked | Inverted index + BM25 (Elasticsearch) | ~1 s refresh | Deep pagination; index is derived data |
| Prefix completions | Trie with top-k per node | Minutes (batch + streaming) | Rebuild cost; skew toward short prefixes |
| Nearby, uniform density | Geohash cells + neighbors | Seconds | Cell-edge misses without neighbor search |
| Nearby, uneven density | Quadtree | Seconds | Rebalancing as points move |
| Nearby, moderate scale | Redis `GEO` | Immediate | One key per dataset, memory-bound |

## 5. Hard Interviewer Follow-Ups

**"Why not use Postgres full-text search?"** It's fine at moderate scale (millions of rows, modest QPS). Dedicated search engines win when you need sharding across many nodes, relevance tuning, faceting, and high query rates without loading the primary.

**"Deep pagination: page 500 of search results."** Each shard must sort 500 × 10 hits to return its part, so cost grows with page depth. Cap the depth or use cursor-based "search after the last result."

**"The trie for every query ever is too big."** Keep only prefixes and queries above a popularity threshold, limit depth (~20–50 characters), and shard by prefix range.

**"Drivers move every 4 seconds."** Update the driver's cell only when it changes; keep recent positions in memory (Redis), not in the durable store.

**"Typeahead for 'a' is the hottest key."** Short prefixes (1–3 characters) carry most traffic and change slowly: cache them at the CDN and in the browser.

**"How do you keep the index consistent with the database?"** It's eventually consistent: a change stream feeds the indexer, and a periodic full rebuild repairs anything missed.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #07 (autocomplete: [breakdown](../problems/12-search-autocomplete.md)), #21 (enterprise RAG: [breakdown](../problems/07-enterprise-rag.md)).

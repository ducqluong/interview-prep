# SQL Patterns and EXPLAIN ANALYZE

Knowing how B+ trees and join algorithms work is half the job; the other half is writing concise SQL without subtle `NULL` or join bugs, and reading `EXPLAIN (ANALYZE, BUFFERS)` to prove what the planner actually ran. This lesson walks through SQL's logical execution order, the five high-frequency query patterns, and how to diagnose the five classic query-plan slowdowns from real plan output.

---

## 1. SQL Logical Execution Order

You write `SELECT` first, yet the database evaluates `SELECT` almost last. Most "why won't this SQL compile?" errors come from confusing **written order** with **logical execution order**:

```mermaid
flowchart LR
    F["FROM / JOIN"] --> W["WHERE"] --> G["GROUP BY"] --> H["HAVING"] --> S["SELECT + Windows"] --> D["DISTINCT"] --> O["ORDER BY"] --> L["LIMIT / OFFSET"]
```

Three direct consequences of that pipeline:

1. **`WHERE` cannot see `SELECT` aliases or aggregates.** `WHERE COUNT(*) > 5` fails because `GROUP BY` has not run yet; put aggregate filters in `HAVING COUNT(*) > 5`.
2. **Filter rows in `WHERE`, not `HAVING`, whenever possible.** `WHERE status = 'paid'` discards rows *before* grouping and hashing; `HAVING` only runs *after* every matching row has been grouped.
3. **Window functions run in the `SELECT` stage—after `WHERE`, `GROUP BY`, and `HAVING`.** That is why you cannot write `WHERE ROW_NUMBER() OVER (...) = 1` directly; wrap the window query in a CTE or subquery and filter the computed column outside.

---

## 2. Joins, Anti-Joins, and Conditional Aggregation

### The `LEFT JOIN` + `WHERE` Trap

Suppose you want every user alongside their count of **paid** orders—including users with zero paid orders:

```sql
-- BUG: WHERE filters NULLs from unmatched right rows, turning LEFT JOIN into INNER JOIN
SELECT u.id, u.name, o.id AS order_id
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE o.status = 'paid';

-- FIX: put the right-table predicate inside ON so unmatched users survive with NULL
SELECT u.id, u.name, o.id AS order_id
FROM users u
LEFT JOIN orders o ON o.user_id = u.id AND o.status = 'paid';
```

In the broken query, a user with no orders produces `(u.id, u.name, NULL)`, and then `WHERE o.status = 'paid'` evaluates `NULL = 'paid'` → `UNKNOWN` and drops the user. Moving `o.status = 'paid'` into `ON` filters `orders` *during* the join while preserving every unmatched user.

### Anti-Joins and the `NOT IN (NULL)` Trap

To find users who have **never** placed an order, use `NOT EXISTS` or a `LEFT JOIN ... WHERE o.id IS NULL` anti-join:

```sql
SELECT u.id, u.name
FROM users u
WHERE NOT EXISTS (
    SELECT 1 FROM orders o WHERE o.user_id = u.id
);
```

Avoid `WHERE u.id NOT IN (SELECT user_id FROM orders)` whenever the subquery column can contain `NULL`. In three-valued SQL logic, `1 NOT IN (2, NULL)` expands to `1 <> 2 AND 1 <> NULL`, which evaluates to `TRUE AND UNKNOWN` → `UNKNOWN`, so the entire query silently returns **zero rows**. `NOT EXISTS` tests row existence and is immune to `NULL`s.

### Conditional Aggregation in One Pass

Instead of joining the same table three times to count open, paid, and refunded orders per user, scan `orders` once with `FILTER` (PostgreSQL) or `CASE WHEN` (portable ANSI SQL):

```sql
SELECT
    user_id,
    COUNT(*)                                           AS total_orders,
    COUNT(*) FILTER (WHERE status = 'paid')            AS paid_orders,
    SUM(CASE WHEN status = 'refunded' THEN total_cents ELSE 0 END) AS refunded_cents
FROM orders
GROUP BY user_id
HAVING COUNT(*) >= 2;
```

---

## 3. Window Functions and CTEs

`GROUP BY` collapses many input rows into one output row per group. A **window function** computes across a slice of related rows (`PARTITION BY ... ORDER BY ...`) while **keeping every input row intact**.

Trace four orders across two users, including a tie (`5000` cents) for `user_id = 1`:

```sql
SELECT
    user_id,
    id,
    total_cents,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY total_cents DESC, id ASC) AS rn,
    RANK()       OVER (PARTITION BY user_id ORDER BY total_cents DESC)         AS rnk,
    DENSE_RANK() OVER (PARTITION BY user_id ORDER BY total_cents DESC)         AS drnk,
    LAG(total_cents) OVER (PARTITION BY user_id ORDER BY created_at)           AS prev_cents,
    SUM(total_cents) OVER (PARTITION BY user_id ORDER BY created_at)           AS running_cents
FROM orders;
```

| `user_id` | `id` | `created_at` | `total_cents` | `ROW_NUMBER` | `RANK` | `DENSE_RANK` | `LAG` | Running `SUM` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 981 | Nov 20 | 5000 | 1 | 1 | 1 | `NULL` | 5000 |
| 1 | 982 | Nov 21 | 5000 | 2 | 1 | 1 | 5000 | 10000 |
| 1 | 983 | Nov 22 | 3000 | 3 | 3 | 2 | 5000 | 13000 |
| 2 | 990 | Nov 20 | 4200 | 1 | 1 | 1 | `NULL` | 4200 |

- **`ROW_NUMBER()`** assigns strictly unique ranks (`1, 2, 3`); add a deterministic tie-breaker (`id ASC`) so ties never flip between runs.
- **`RANK()`** gives tied rows the same rank and **skips** the next number (`1, 1, 3`).
- **`DENSE_RANK()`** gives tied rows the same rank with **no gaps** (`1, 1, 2`).
- **`LAG()` / `LEAD()`** peek at the previous or next row in the partition without a self-join—ideal for day-over-day deltas and session-gap detection.

### Top-N Per Group With a CTE

Combining a **Common Table Expression (`WITH`)** with `ROW_NUMBER()` solves the classic "latest N orders per user" or deduplication problem cleanly in one pass:

```sql
WITH ranked AS (
    SELECT
        o.*,
        ROW_NUMBER() OVER (
            PARTITION BY o.user_id
            ORDER BY o.created_at DESC, o.id DESC
        ) AS rn
    FROM orders o
)
SELECT user_id, id, total_cents, created_at
FROM ranked
WHERE rn <= 3;
```

---

## 4. Reading `EXPLAIN (ANALYZE, BUFFERS)`

Three flags give progressively deeper truth about a query:

| Command | Runs query? | What it shows |
| --- | --- | --- |
| `EXPLAIN` | No | Planner's **estimated** plan, costs, and row counts only |
| `EXPLAIN ANALYZE` | **Yes** | Actual timings, actual row counts, and loop counts (wrap writes in `BEGIN; ... ROLLBACK;`) |
| `EXPLAIN (ANALYZE, BUFFERS)` | **Yes** | Adds exact 8 KB page counts: `shared hit` (buffer pool RAM) vs. `shared read` (OS cache / disk) |

Read a plan tree **inside-out (deepest indented node first)** and compare every node's estimate against reality:

```console
Nested Loop  (cost=0.85..42.10 rows=18 width=56) (actual time=0.064..0.248 rows=18 loops=1)
  Buffers: shared hit=58 read=3
  ->  Index Scan using users_email_idx on users u
        (cost=0.42..8.44 rows=1 width=24) (actual time=0.025..0.027 rows=1 loops=1)
        Index Cond: (email = 'ada@x.com')
        Buffers: shared hit=4
  ->  Index Scan using orders_user_created_idx on orders o
        (cost=0.43..33.48 rows=18 width=32) (actual time=0.036..0.215 rows=18 loops=1)
        Index Cond: (user_id = u.id)
        Buffers: shared hit=54 read=3
Planning Time: 0.210 ms
Execution Time: 0.285 ms
```

Four fields to read first on every node:

1. **`cost=startup..total`:** Arbitrary planner units (`startup` = cost to emit row 1, `total` = cost to emit all rows). Ignore absolute numbers; compare branches relative to each other.
2. **`actual time=first..last` and `loops=N`:** Times are **per loop**, not totals. An inner `Index Scan` showing `actual time=0.02..0.05 rows=1 loops=200000` actually spent $0.05\text{ ms} \times 200{,}000 = 10\text{ seconds}$!
3. **`rows` (estimated) vs. `actual rows`:** A 100×–10,000× gap means the planner chose the wrong join or scan based on stale or correlated statistics.
4. **`Buffers: shared hit` / `read` and `Heap Fetches`:** Buffers measure true I/O work independent of CPU noise. On an `Index Only Scan`, `Heap Fetches: 0` confirms the visibility map let PostgreSQL skip the table heap completely; a high `Heap Fetches` count means `VACUUM` has fallen behind.

---

## 5. Five Index Killers and Query-Plan Traps

When a query that "has an index" still takes seconds, it is almost always one of five patterns visible immediately in `EXPLAIN (ANALYZE, BUFFERS)`:

| Trap | Broken SQL | Why the plan breaks | Fix |
| --- | --- | --- | --- |
| **Non-sargable predicate** | `WHERE LOWER(email) = 'ada@x.com'` or `WHERE created_at + INTERVAL '1 day' > now()` | Wrapping the column hides raw values from the B+ tree → `Seq Scan` | Rewrite expression onto constant side (`created_at > now() - INTERVAL '1 day'`) or create an expression index `ON users (LOWER(email))` |
| **Leading wildcard `LIKE`** | `WHERE email LIKE '%@stripe.com'` | B+ trees sort left-to-right; only prefix `'ada%'` defines a contiguous leaf range | Use a trigram (`pg_trgm` GIN) index, full-text index, or store reversed strings |
| **Stale / correlated stats** | `WHERE city = 'Austin' AND state = 'TX'` after bulk load | Planner multiplies independent selectivities, estimates `rows=1` vs. `actual rows=400000` → catastrophic `Nested Loop` | Run `ANALYZE table;` (or `CREATE STATISTICS` for correlated columns) so the planner switches to `Hash Join` |
| **Deep `OFFSET` pagination** | `ORDER BY created_at DESC LIMIT 20 OFFSET 500000` | Must walk and discard 500,000 rows ($O(\text{offset})$) before returning 20 | **Keyset (cursor) pagination:** `WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT 20` ($O(\log n)$) |
| **Implicit cast / low selectivity** | `WHERE phone = 5551234` (`phone` is `TEXT`), or `WHERE status = 'active'` (45% of rows) | Casting the column disables the index; matching >10–20% of rows makes sequential scan cheaper than random heap fetches | Match parameter types strictly; use a **partial index** (`WHERE status = 'pending'`) for small, hot subsets |

### Partial Indexes for Skewed Columns

If 98% of 50 million orders are `'completed'` and the worker queue only polls `'pending'` orders, indexing the full `status` column wastes gigabytes of RAM. A **partial index** indexes only the rare rows:

```sql
CREATE INDEX orders_pending_created_idx
ON orders (created_at)
WHERE status = 'pending';
```

The index shrinks by ~50×, stays resident in the buffer pool, and requires zero index maintenance on completed orders—as long as the query includes `WHERE status = 'pending'` so the planner can prove the partial index applies.

---

## Further Reading

- [Use The Index, Luke!](https://use-the-index-luke.com/): *The Where Clause* (functions, `LIKE`, partial indexes) and *Partial Results* (keyset vs. `OFFSET` pagination).
- [PostgreSQL documentation — Using `EXPLAIN`](https://www.postgresql.org/docs/current/using-explain.html) and [Window Functions](https://www.postgresql.org/docs/current/tutorial-window.html).

---

## Q&A

<!-- id: db-sql-exec-order -->
<details>
<summary>Why does <code>WHERE COUNT(*) &gt; 5</code> fail while <code>HAVING COUNT(*) &gt; 5</code> succeeds?</summary>

`WHERE` filters rows before `GROUP BY`; `HAVING` filters groups after aggregation runs.
</details>

<!-- id: db-sql-left-join-where -->
<details>
<summary>What happens if you put a right-table filter in <code>WHERE</code> on a <code>LEFT JOIN</code>?</summary>

It drops `NULL`-padded unmatched rows, silently turning the `LEFT JOIN` into an `INNER JOIN`.
</details>

<!-- id: db-sql-not-in-null p1 -->
<details>
<summary>Why can <code>WHERE id NOT IN (SELECT user_id FROM orders)</code> return zero rows unexpectedly?</summary>

Any `NULL` in the subquery makes `x <> NULL` evaluate to `UNKNOWN`, rejecting every row; use `NOT EXISTS`.
</details>

<!-- id: db-sql-window-vs-groupby -->
<details>
<summary>How does a window function differ from <code>GROUP BY</code> on output row count?</summary>

`GROUP BY` collapses rows into one per group; window functions compute across partitions while keeping every row.
</details>

<!-- id: db-sql-rank-vs-dense-rank p1 -->
<details>
<summary>On values <code>5000, 5000, 3000</code>, what do <code>ROW_NUMBER</code>, <code>RANK</code>, and <code>DENSE_RANK</code> return?</summary>

`ROW_NUMBER`: `1, 2, 3`; `RANK`: `1, 1, 3` (skips); `DENSE_RANK`: `1, 1, 2` (no gaps).
</details>

<!-- id: db-sql-top-n-cte -->
<details>
<summary>How do you query the top-N rows per group in SQL?</summary>

Compute `ROW_NUMBER() OVER (PARTITION BY grp ORDER BY ...)` in a CTE, then filter `WHERE rn <= N` outside.
</details>

<!-- id: db-sql-explain-vs-analyze -->
<details>
<summary>What is the difference between <code>EXPLAIN</code> and <code>EXPLAIN (ANALYZE, BUFFERS)</code>?</summary>

`EXPLAIN` prints estimates without executing; `ANALYZE, BUFFERS` runs the query and reports actual times, rows, and 8 KB page hits/reads.
</details>

<!-- id: db-sql-actual-time-loops p1 -->
<details>
<summary>An inner node shows <code>actual time=0.05..0.05 rows=1 loops=100000</code>. How long did it actually take?</summary>

`actual time` is per loop, so total time is `0.05 ms × 100,000 = 5 seconds`.
</details>

<!-- id: db-sql-est-vs-actual-rows p1 -->
<details>
<summary>In <code>EXPLAIN ANALYZE</code>, what does a huge gap between estimated <code>rows</code> and <code>actual rows</code> usually cause?</summary>

The planner picks the wrong join or scan (e.g. `Nested Loop` instead of `Hash Join`); refresh stats with `ANALYZE`.
</details>

<!-- id: db-sql-sargable -->
<details>
<summary>Why does <code>WHERE LOWER(email) = 'ada@x.com'</code> bypass a B+ tree index on <code>email</code>?</summary>

Wrapping the column hides raw key values from the tree; use an expression index on `LOWER(email)`.
</details>

<!-- id: db-sql-leading-wildcard p1 -->
<details>
<summary>Why can a B+ tree index serve <code>LIKE 'ada%'</code> but not <code>LIKE '%stripe.com'</code>?</summary>

B+ trees sort left-to-right, so only a fixed prefix defines a contiguous range of leaf keys.
</details>

<!-- id: db-sql-offset-vs-keyset -->
<details>
<summary>Why is <code>OFFSET 500000 LIMIT 20</code> slow, and how does keyset pagination fix it?</summary>

`OFFSET` scans and discards 500,000 rows; keyset pagination seeks directly via `WHERE (created_at, id) < (last_ts, last_id)` in O(log n).
</details>

<!-- id: db-sql-partial-index p1 -->
<details>
<summary>When is a partial index (<code>WHERE status = 'pending'</code>) much better than a full-column index?</summary>

When queries only target a rare subset of rows, shrinking index size and write overhead dramatically.
</details>

<!-- id: db-sql-heap-fetches p2 -->
<details>
<summary>On a PostgreSQL <code>Index Only Scan</code>, what does a high <code>Heap Fetches</code> count indicate?</summary>

Pages are not marked all-visible in the visibility map (vacuum is behind), forcing heap checks per row.
</details>

<!-- id: db-sql-conditional-agg p1 -->
<details>
<summary>How do you compute multiple filtered counts per user in a single table scan?</summary>

Use conditional aggregation: `COUNT(*) FILTER (WHERE ...)` or `SUM(CASE WHEN ... THEN 1 ELSE 0 END)`.
</details>

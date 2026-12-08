# Tables, Indexes, and Joins

A relational database stores data as tables and answers questions about them without being told how. The same query can read fifty million rows or fifty, depending on which indexes exist and which join strategy the planner picks. This lesson starts with a slow query, builds tables, keys, and indexes as a user sees them, and then works out exactly which queries a composite index can serve and what each join strategy costs.

---

## 1. Eight Seconds to One Millisecond

A multi-tenant app keeps 50 million orders in one table. The dashboard runs:

```sql
SELECT * FROM orders
WHERE tenant_id = 42 AND status = 'open' AND created_at > '2026-11-01';
```

```console
Seq Scan on orders  (actual time=0.031..8012.442 rows=1187 loops=1)
  Filter: ((tenant_id = 42) AND (status = 'open') AND (created_at > '2026-11-01'))
  Rows Removed by Filter: 49998813
Execution Time: 8012.6 ms
```

The database read all 50 million rows and threw away all but 1,187. After one statement:

```sql
CREATE INDEX orders_tenant_status_created ON orders (tenant_id, status, created_at);
```

```console
Index Scan using orders_tenant_status_created on orders  (actual time=0.041..1.210 rows=1187 loops=1)
Execution Time: 1.3 ms
```

Same query, same data, 6,000× faster. To see why, and why the column *order* in that index matters, start with what a table is.

---

## 2. Tables, Rows, and Keys

A **table** holds one kind of thing; each **row** is one instance; each **column** is one attribute with a type.

| `users.id` (primary key) | `email` | `name` |
| --- | --- | --- |
| 1 | `ada@x.com` | Ada |
| 2 | `alan@x.com` | Alan |

| `orders.id` (primary key) | `user_id` (foreign key → `users.id`) | `total_cents` | `created_at` |
| --- | --- | --- | --- |
| 981 | 1 | 4200 | 2026-11-20 |
| 982 | 1 | 1500 | 2026-11-21 |

- A **primary key** uniquely identifies each row and can never be null.
- A **foreign key** is a column that refers to another table's primary key. The database enforces **referential integrity**: it refuses an order whose `user_id` doesn't exist, and refuses to delete a user who still has orders unless the constraint says to cascade.

One user has many orders, a **one-to-many** relationship, and the foreign key lives on the "many" side (`orders.user_id`). Students and courses are **many-to-many**, which needs a **join table**, `enrollments(student_id, course_id)`, with one row per pair.

A **join** recombines rows across tables:

```sql
SELECT u.name, o.total_cents
FROM users u JOIN orders o ON o.user_id = u.id
WHERE u.email = 'ada@x.com';
```

---

## 3. Normalization and Denormalization

**Normalization** stores each fact exactly once. If every order row also stored the user's email, changing Ada's email would mean updating every one of her orders, and missing one would leave the data contradicting itself: an **update anomaly**. Normalized schemas keep writes simple and consistent, at the cost of joins on read.

**Denormalization** deliberately duplicates data to make a read path cheap: storing `user_name` on each order, or a precomputed `order_count` on each user. The read skips a join; every write must now update every copy, either inside the same transaction or through an asynchronous pipeline that tolerates temporary inconsistency. Start normalized, and denormalize one specific read path when measurements demand it.

---

## 4. Indexes

Without an index, `WHERE email = 'ada@x.com'` must read every row: a **full table scan**, $O(n)$. An **index** is a separate sorted structure, almost always a B+ tree, mapping column values to rows, so a lookup costs $O(\log n)$ page reads.

| Kind | What it is | Lookup |
| --- | --- | --- |
| **Clustered** (primary) index | The table itself is stored sorted by this key, with rows inside the tree's leaves (MySQL InnoDB, SQL Server) | One tree walk reaches the row |
| **Secondary** index | A separate tree on other columns; leaves hold the primary key or a row pointer | Two steps: walk the index, then fetch the row (a **bookmark lookup**) |
| **Covering** index | A secondary index containing every column the query needs | One walk; the table is never touched |

PostgreSQL has no clustered index. Rows live in an unordered **heap**, and every index, including the primary key's, stores a pointer to a heap location.

A covering index can be built deliberately. If the dashboard only needs `id` and `total_cents`, PostgreSQL's `INCLUDE` clause stores them in the index leaves without making them part of the sort key:

```sql
CREATE INDEX ON orders (tenant_id, status, created_at) INCLUDE (id, total_cents);
```

### Indexes Cost Writes

Every insert, update, and delete must also update every index on the table. A table with eight indexes does nine tree updates per inserted row, and each index competes for buffer-pool memory. Index the columns that real queries filter and join on, and drop indexes nothing uses.

---

## 5. Composite Indexes and the Leftmost Prefix

The index from section 1 is sorted by `tenant_id`, then by `status` within each tenant, then by `created_at` within each `(tenant_id, status)` pair, like a phone book sorted by last name, then first name. A slice of it:

| `tenant_id` | `status` | `created_at` |
| --- | --- | --- |
| 41 | `paid` | 2026-11-03 |
| 42 | `open` | 2026-10-28 |
| 42 | `open` | 2026-11-02 |
| 42 | `open` | 2026-11-15 |
| 42 | `paid` | 2026-10-30 |
| 42 | `paid` | 2026-11-09 |
| 43 | `open` | 2026-11-01 |

A query can use the index to jump to one **contiguous run** of entries only if its filter fixes a **leftmost prefix** of the columns. Trace which filters narrow the search, and where narrowing stops:

| Filter | Contiguous run in the index | Columns that narrow |
| --- | --- | --- |
| `tenant_id = 42` | All of tenant 42's rows | `tenant_id` |
| `tenant_id = 42 AND status = 'open'` | Tenant 42's `open` rows | `tenant_id`, `status` |
| `tenant_id = 42 AND status = 'open' AND created_at > '2026-11-01'` | Tenant 42's `open` rows after Nov 1 (rows 3–4 above) | All three |
| `tenant_id = 42 AND created_at > '2026-11-01'` | All of tenant 42; dates are checked row by row, across every status | `tenant_id` only |
| `status = 'open'` | None: `open` rows are scattered under every tenant | None |
| `tenant_id > 40 AND status = 'open'` | Every tenant above 40; `status` checked row by row | `tenant_id` only |

Two rules fall out of the table:

- **A missing column stops narrowing.** Skip `status`, and `created_at` can't narrow anything: within tenant 42, the dates restart for each status.
- **A range stops narrowing.** Once a column is matched by a range (`tenant_id > 40`), the next column's values aren't contiguous across that range, so later columns become row-by-row filters.

So a composite index puts **equality columns first and the range column last**: `(tenant_id, status, created_at)` serves the dashboard query fully; `(created_at, tenant_id, status)` would narrow on the date range and then filter everything after it.

---

## 6. Join Strategies

The planner chooses how to execute a join from table sizes, available indexes, and sort order. Take `users` (1 million rows) joined to `orders` (10 million rows) on `orders.user_id = users.id`:

| Strategy | How | Work for this join | Best when |
| --- | --- | --- | --- |
| **Nested loop** with an index | For each outer row, look up matches in the inner table's index | 1,000 filtered users × ~3 page reads each ≈ 3,000 reads | The outer side is small and the inner join key is indexed |
| Nested loop **without** an index | For each outer row, scan the whole inner table | 1,000 × 10 million = $10^{10}$ row comparisons | Never on purpose |
| **Hash join** | Build a hash table on the smaller input's key, then stream the larger input through it | Build 1 M + probe 10 M ≈ 11 M operations, one pass each | Large inputs, equality joins, no useful index |
| **Sort-merge join** | Sort both inputs by the key, then walk them together | Sorting both, unless an index already returns them sorted | Inputs already sorted, or the query needs sorted output for `ORDER BY` |

The middle row explains a common production incident: a join that ran in milliseconds against a test table of 1,000 rows takes hours against 10 million, because the inner side lost its index or the planner misestimated row counts and chose a nested loop. `EXPLAIN ANALYZE` shows the chosen strategy and actual row counts at each step.

---

## 7. From Query to Rows

```mermaid
flowchart LR
    q["SQL query"] --> plan["Planner: estimates rows, picks indexes and join strategy"]
    plan --> scan{"Usable leftmost prefix?"}
    scan -- "no" --> seq["Full scan: O(n)"]
    scan -- "yes" --> idx["Index walk: O(log n) to a contiguous run"]
    idx --> cover{"Index covers all needed columns?"}
    cover -- "yes" --> out["Rows from index leaves"]
    cover -- "no" --> fetch["Bookmark lookup per row: heap or clustered tree"]
    seq --> join["Join: nested loop, hash, or sort-merge"]
    out --> join
    fetch --> join
```

Every query becomes a choice between reading everything and jumping to a contiguous slice of a sorted index. Column order in a composite index decides how small that slice can be, and the join strategy decides whether combining tables costs a few thousand reads or ten billion comparisons.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 3, "Normalization, Denormalization, and Joins" and "Many-to-One and Many-to-Many Relationships"; chapter 4, "Multicolumn and Secondary Indexes" and "Storing Values Within the Index."
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 1, "Data Files and Index Files" (primary index as an indirection).
- [Use The Index, Luke](https://use-the-index-luke.com/): concatenated indexes, range conditions, and join algorithms.
- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html).

---

## Q&A

<!-- id: db-rel-primary-key p1 -->
<details>
<summary>What two constraints does a primary key enforce on every row?</summary>

Uniqueness across the table and non-nullability.
</details>

<!-- id: db-rel-foreign-key p1 -->
<details>
<summary>What does a foreign key constraint block on insert and delete?</summary>

Orphan references on insert, and deleting referenced rows unless cascading.
</details>

<!-- id: db-rel-one-to-many p1 -->
<details>
<summary>In a one-to-many relationship (users → orders), which table holds the foreign key?</summary>

The "many" side (`orders.user_id` referencing `users.id`).
</details>

<!-- id: db-rel-many-to-many p1 -->
<details>
<summary>How do relational schemas model a many-to-many relationship like students and courses?</summary>

A join table holding one row per pair, e.g. `enrollments(student_id, course_id)`.
</details>

<!-- id: db-rel-normalization p1 -->
<details>
<summary>What failure mode does storing each fact once (normalization) prevent?</summary>

Update anomalies where duplicated copies diverge and contradict each other.
</details>

<!-- id: db-rel-denormalization -->
<details>
<summary>What write-path cost do you accept when denormalizing a table for faster reads?</summary>

Every write must update all duplicate copies transactionally or tolerate temporary inconsistency.
</details>

<!-- id: db-idx-full-scan -->
<details>
<summary>Filtering on an unindexed column turns an O(log n) lookup into what?</summary>

An O(n) full table scan reading every row.
</details>

<!-- id: db-idx-rows-removed p1 -->
<details>
<summary><code>EXPLAIN</code> shows <code>Seq Scan</code> with "Rows Removed by Filter: 49998813." What does it mean?</summary>

No usable index: every row was read, then nearly all discarded.
</details>

<!-- id: db-idx-clustered-vs-secondary -->
<details>
<summary>Clustered vs. secondary index: why does a secondary index need an extra lookup?</summary>

Its leaves hold primary keys or row pointers, requiring a bookmark lookup for the row.
</details>

<!-- id: db-idx-pg-heap p1 -->
<details>
<summary>How does PostgreSQL store table rows differently from InnoDB's clustered primary index?</summary>

Rows live in an unordered heap; every index points to a heap row location.
</details>

<!-- id: db-idx-covering p1 -->
<details>
<summary>Why does a covering index skip touching the base table entirely?</summary>

Its leaf entries already store every column the query selects and filters.
</details>

<!-- id: db-idx-leftmost-prefix -->
<details>
<summary>Why can't a composite index on <code>(user_id, created_at)</code> speed up <code>WHERE created_at &gt; X</code> alone?</summary>

Dates are scattered across users; composite indexes only serve leftmost prefixes.
</details>

<!-- id: db-idx-range-stops p1 -->
<details>
<summary>With index <code>(a, b)</code>, why doesn't <code>a &gt; 5 AND b = 3</code> narrow the search on <code>b</code>?</summary>

Across a range of `a`, `b` values aren't contiguous, stopping index narrowing.
</details>

<!-- id: db-idx-equality-first -->
<details>
<summary>Filter: <code>tenant_id = ? AND status = ? AND created_at &gt; ?</code>. Best composite column order?</summary>

`(tenant_id, status, created_at)`: equality columns first, the range column last.
</details>

<!-- id: db-idx-write-cost -->
<details>
<summary>Why does adding eight indexes to a table slow down inserts?</summary>

Every insert, update, and delete must also update all eight index trees.
</details>

<!-- id: db-join-nested-loop p1 -->
<details>
<summary>When does a nested-loop join outperform hash and sort-merge joins?</summary>

When the outer input is small and the inner join key is indexed.
</details>

<!-- id: db-join-nested-loop-bad p1 -->
<details>
<summary>What complexity makes an unindexed nested-loop join stall in production?</summary>

O(n × m), scanning the entire inner table for every outer row.
</details>

<!-- id: db-join-hash -->
<details>
<summary>When does the query planner pick a hash join?</summary>

Large equality joins without a useful index, hashing the smaller input.
</details>

<!-- id: db-join-merge p1 -->
<details>
<summary>When does a sort-merge join beat a hash join?</summary>

When inputs arrive pre-sorted by an index, or `ORDER BY` needs sorted output.
</details>

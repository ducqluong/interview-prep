# Locking, Optimistic Concurrency, and MVCC

An isolation level is a promise; locks, validation, and row versions are how databases keep it. Each mechanism makes a different trade: locks make conflicting transactions wait, optimistic schemes let them run and abort the loser, and multi-version storage lets readers ignore writers entirely at the cost of garbage to clean up. This lesson builds all three and traces exactly which version of a row a snapshot sees.

---

## 1. A Hundred Readers and One Writer

A PostgreSQL table serves 100 concurrent dashboard queries, each scanning recent orders for 2 seconds. Meanwhile, the checkout service updates order rows hundreds of times per second. Neither side waits for the other: the dashboards never stall checkout, and checkout never makes a dashboard see a half-updated order.

With simple locks, that would be impossible: a reader holding a lock on a row would block the writer, and the writer would block every reader. To see how PostgreSQL avoids it, start with the locking approach it replaces.

---

## 2. Two-Phase Locking

**Two-phase locking** (2PL) makes transactions serializable with two kinds of lock:

- A **shared** (S) lock to read a row. Many transactions can hold S locks on the same row.
- An **exclusive** (X) lock to write it. An X lock excludes every other lock.

| Held \ requested | Shared | Exclusive |
| --- | --- | --- |
| **Shared** | Granted | Waits |
| **Exclusive** | Waits | Waits |

The "two phases" are a rule about timing: a transaction has a **growing phase** in which it only acquires locks, followed by a **shrinking phase** in which it only releases them. It never acquires a lock after releasing one.

Databases actually run **strong strict 2PL**: every lock is held until commit or abort. Releasing a write lock early would let another transaction read a value that might still roll back, a dirty read.

The cost is the opening problem in reverse. A two-second dashboard holds S locks on the rows it read until it commits, so checkout's X lock on any of those rows waits up to two seconds; and checkout's X locks block dashboards from reading those rows. Readers block writers, and writers block readers.

### Deadlocks Are Normal

Two transfers lock accounts in opposite order:

| Step | Transaction A: move 10 from account 1 to 2 | Transaction B: move 10 from account 2 to 1 |
| --- | --- | --- |
| 1 | X lock on account 1 | |
| 2 | | X lock on account 2 |
| 3 | Wants account 2: waits for B | |
| 4 | | Wants account 1: waits for A |

The database keeps a **waits-for graph** (A → B → A), detects the cycle, and aborts one transaction with a deadlock error, which the application must retry. Prevention is cheaper than detection: lock rows in a canonical order, such as ascending `account_id`, so both transfers lock account 1 first and the second simply waits:

```sql
SELECT * FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE;
```

### Locking Rows That Don't Exist

The room-booking phantom happens because the conflicting row doesn't exist when the first transaction checks. No row lock can cover it. Engines lock **ranges of the index** instead: a **gap lock** or **next-key lock** on the index interval the query scanned ("no one may insert a booking for room 4 between 1 pm and 3 pm"). A concurrent insert into that interval waits until the lock holder commits.

---

## 3. Optimistic Concurrency Control

Locks assume conflicts are likely and make transactions wait up front. **Optimistic concurrency control** (OCC) assumes they're rare:

1. Run without locks, recording every row read and written.
2. At commit, **validate**: has anything this transaction read been changed by a transaction that committed meanwhile?
3. If not, commit. If so, abort and retry from the start.

OCC is cheap when transactions rarely touch the same rows. Under contention it collapses: if 50 transactions all update the same hot counter, nearly all fail validation, retry, and fail again, doing the same work many times. The application-level version check, `UPDATE ... WHERE id = 1 AND version = 7`, is OCC with one row validated by hand.

### Serializable Snapshot Isolation

PostgreSQL's `SERIALIZABLE` level is **serializable snapshot isolation** (SSI): snapshot isolation plus optimistic validation. Transactions read from snapshots and never block on reads. The database tracks **read-write dependencies**: transaction A read a row that concurrent transaction B then wrote. Write skew always forms a particular cycle of such dependencies, so when the database sees that pattern among concurrent transactions, it aborts one of them.

In the on-call doctors trace, Alice's transaction read Bob's row and Bob's wrote it, and vice versa. SSI detects the cycle and aborts one with SQLSTATE `40001` (serialization failure). An application running at serializable must catch `40001` and retry the **whole transaction**, not just the last statement, because the decision it made was based on reads that are no longer valid.

### Or Don't Run Concurrently At All

**Actual serial execution** removes concurrency entirely: one thread runs transactions one after another (VoltDB, Redis). Every transaction is trivially serializable. It stays fast only while each transaction is short and all data is in memory; one slow transaction, or one disk read, stalls everyone queued behind it.

---

## 4. MVCC: Keeping Old Versions

**Multi-version concurrency control** (MVCC) solves the opening problem by never overwriting a row in place. Each update creates a new **version** stamped with the creating transaction's ID, and the old version stays until no one could still need it. Writers create new versions; readers read whichever version their snapshot is allowed to see. Neither waits for the other.

### Version Stamps in PostgreSQL

PostgreSQL stores every version as a full row (a **tuple**) in the table's heap, with two transaction IDs:

- `xmin`: the transaction that created this version,
- `xmax`: the transaction that deleted or replaced it (empty while it is current).

Transaction 120 updates account 1's balance from 150 to 50. The heap now holds:

| Version | `balance` | `xmin` | `xmax` |
| --- | --- | --- | --- |
| v1 | 150 | 90 | 120 |
| v2 | 50 | 120 | — |

### Snapshots and Visibility

When a transaction starts, it takes a **snapshot**: which transactions had committed at that moment. A version is visible to the snapshot if:

1. its `xmin` transaction is committed **in the snapshot**, and
2. its `xmax` is empty, or its `xmax` transaction is **not** committed in the snapshot.

Trace two readers, one that started before transaction 120 committed and one after:

| Reader | Snapshot says txn 120 is | v1 (`xmin` 90, `xmax` 120) | v2 (`xmin` 120) | Sees |
| --- | --- | --- | --- | --- |
| Dashboard, started earlier | Not committed | Creator 90 committed; deleter 120 not visible: **visible** | Creator 120 not visible: hidden | 150 |
| Checkout, started after | Committed | Deleter 120 visible: hidden | Creator 120 committed: **visible** | 50 |

The dashboard keeps reading 150 for its entire run, even after 120 commits, which is what makes snapshot isolation's consistent reads possible without a single read lock.

### Where Old Versions Live

| Engine | Current version | Older versions |
| --- | --- | --- |
| PostgreSQL | A tuple in the heap | Also full tuples in the heap, linked by `xmin`/`xmax` |
| MySQL InnoDB, Oracle | Updated in place | Reconstructed on demand from **undo logs** |

PostgreSQL's approach makes reading an old version as cheap as reading a current one but fills the table with dead tuples. InnoDB's keeps the table compact but makes long-running readers walk undo chains.

---

## 5. Garbage Collection and the Long Transaction

Dead versions must eventually be removed: PostgreSQL's **`VACUUM`**, InnoDB's **purge**. A version can be removed only once **no running snapshot can still see it**. In the trace, v1 can be vacuumed only after the dashboard, and every other snapshot older than transaction 120, has finished.

So one long-running transaction pins every version created since it began. A forgotten `BEGIN` in an idle session, or a six-hour analytics query, means:

- **Bloat:** dead tuples accumulate in tables and indexes, so every scan reads more pages.
- **Slower queries**, as indexes point to ever more dead versions.
- **Transaction-ID wraparound risk** in PostgreSQL. Transaction IDs are 32-bit, and comparisons work within a window of about 2 billion IDs. `VACUUM` must periodically **freeze** old tuples (mark them visible to everyone) before their IDs fall out of that window. At 10,000 transactions per second, 2 billion IDs pass in about 58 hours. A long transaction blocks freezing, and if wraparound gets close, PostgreSQL refuses new writes until an emergency vacuum finishes.

The operational rule: monitor the age of the oldest open transaction, and set `idle_in_transaction_session_timeout` so forgotten sessions are killed.

---

## 6. Three Ways to Keep the Promise

| Mechanism | Readers vs. writers | On conflict | Best when | Cost |
| --- | --- | --- | --- | --- |
| Strict 2PL | Block each other | Wait; deadlocks detected and aborted | Short transactions, real contention | Lock waits, deadlock retries |
| OCC | Never block | Abort at commit validation, retry | Conflicts are rare | Wasted work under contention |
| MVCC snapshots | Never block | Writers still lock rows they write; SSI aborts dangerous patterns | Read-heavy mixes, long reads | Dead versions, vacuum, long-transaction bloat |

```mermaid
flowchart LR
    w["Writer: txn 120 updates row"] --> v2["New version v2: xmin 120"]
    w --> v1["Old version v1: xmax 120"]
    r1["Snapshot before 120 committed"] --> v1
    r2["Snapshot after 120 committed"] --> v2
    vac["VACUUM / purge"] -.->|"removes v1 once no snapshot can see it"| v1
    long["Long-open transaction"] -.->|"pins v1 and everything newer"| vac
```

Real engines combine all three: MVCC for reads, row locks for writes, and validation (SSI) or explicit `FOR UPDATE` locks where the application needs serializability. The price of never blocking readers is a steady stream of old versions that only the oldest open transaction decides when to free.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 8, "Snapshot Isolation and Repeatable Read" (implementing snapshot isolation, visibility rules), "Serializability" (actual serial execution, two-phase locking, serializable snapshot isolation).
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 5, "Optimistic Concurrency Control," "Multiversion Concurrency Control," "Pessimistic Concurrency Control," "Lock-Based Concurrency Control."
- Ports and Grittner, ["Serializable Snapshot Isolation in PostgreSQL"](https://drkp.net/papers/ssi-vldb12.pdf), VLDB 2012.
- [PostgreSQL: Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html) (preventing transaction ID wraparound).

---

## Q&A

<!-- id: db-lock-2pl -->
<details>
<summary>What locking discipline defines two-phase locking (2PL)?</summary>

Acquire all locks in a growing phase before releasing any in a shrinking phase.
</details>

<!-- id: db-lock-strict-2pl p1 -->
<details>
<summary>Why do real databases run strong strict 2PL instead of basic 2PL?</summary>

Holding all locks until commit or abort prevents reading uncommitted data.
</details>

<!-- id: db-lock-shared-exclusive -->
<details>
<summary>Under 2PL, why do concurrent readers coexist while a long report stalls updates?</summary>

Shared locks coexist with shared locks, but exclusive write locks conflict with every lock.
</details>

<!-- id: db-lock-deadlock -->
<details>
<summary>How do 2PL databases resolve transaction deadlocks?</summary>

Detect cycles in a waits-for graph and abort one transaction for the app to retry.
</details>

<!-- id: des-case-pay-lock-order -->
<details>
<summary>How do you prevent deadlocks when concurrent transfers lock Account A and Account B?</summary>

Lock account rows in ascending `account_id` order so no cyclic wait can form.
</details>

<!-- id: db-lock-gap p1 -->
<details>
<summary>How does 2PL lock rows that don't exist yet to prevent phantoms?</summary>

With next-key or gap locks on index ranges, blocking inserts into queried intervals.
</details>

<!-- id: db-occ -->
<details>
<summary>How does optimistic concurrency control (OCC) detect conflicts without taking locks?</summary>

Tracks reads and writes, validates at commit that read data didn't change, else aborts.
</details>

<!-- id: db-occ-contention p1 -->
<details>
<summary>Why does optimistic concurrency control perform poorly under high contention?</summary>

Transactions repeatedly fail commit validation and abort, wasting work retrying.
</details>

<!-- id: db-ssi-mechanism p1 -->
<details>
<summary>How does Serializable Snapshot Isolation (SSI) prevent write skew without blocking readers?</summary>

Tracks read-write dependencies across concurrent snapshots and aborts one transaction on dangerous patterns.
</details>

<!-- id: db-ssi p1 -->
<details>
<summary>What must applications handle when running at PostgreSQL's <code>SERIALIZABLE</code> level?</summary>

Catch serialization failures (SQLSTATE `40001`) and retry the entire transaction.
</details>

<!-- id: db-serial-exec p2 -->
<details>
<summary>When does single-threaded actual serial execution (VoltDB, Redis) stay fast?</summary>

When every transaction is short and all data fits in memory.
</details>

<!-- id: db-mvcc-what -->
<details>
<summary>Why don't readers block writers or writers block readers under MVCC?</summary>

Each write creates a new stamped row version instead of overwriting in place.
</details>

<!-- id: db-mvcc-visibility -->
<details>
<summary>Which row versions are visible to an MVCC transaction's snapshot?</summary>

Versions whose creator committed before the snapshot and whose deleter hadn't committed yet.
</details>

<!-- id: db-mvcc-trace p1 -->
<details>
<summary>Versions: v1 (<code>xmin</code> 90, <code>xmax</code> 120) and v2 (<code>xmin</code> 120). A snapshot predating txn 120's commit sees which?</summary>

v1: its deleter, 120, isn't committed in that snapshot.
</details>

<!-- id: db-mvcc-pg-vs-innodb p1 -->
<details>
<summary>Where do old MVCC row versions live in PostgreSQL vs. MySQL InnoDB?</summary>

PostgreSQL stores full tuples (`xmin`/`xmax`) in the heap; InnoDB reconstructs old versions from undo logs.
</details>

<!-- id: db-mvcc-vacuum p1 -->
<details>
<summary>When can PostgreSQL <code>VACUUM</code> or InnoDB purge remove an old row version?</summary>

Only once no running transaction snapshot can still see it.
</details>

<!-- id: db-mvcc-long-txn p1 -->
<details>
<summary>How does a forgotten 6-hour open transaction harm PostgreSQL?</summary>

It blocks `VACUUM`, causing table/index bloat, slow queries, and 32-bit XID wraparound risk.
</details>

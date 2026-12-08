# ACID, Anomalies, and Isolation Levels

A transaction lets an application pretend that a group of reads and writes happens all at once, alone, and permanently, even while thousands run concurrently on a machine that can crash. Each part of that pretense comes from a different mechanism, and each weaker isolation level quietly gives part of it up for speed. This lesson traces every classic anomaly as a two-transaction interleaving, then maps exactly which isolation level stops which.

---

## 1. Two Withdrawals, One Account

An account holds $100. Two withdrawals of $80 arrive at the same moment. Each runs the obvious code: read the balance, check it covers the withdrawal, write the new balance.

| Step | Transaction A | Transaction B | Stored balance |
| --- | --- | --- | --- |
| 1 | Read balance: 100 | | 100 |
| 2 | | Read balance: 100 | 100 |
| 3 | 100 ≥ 80; write 100 − 80 = 20 | | 20 |
| 4 | | 100 ≥ 80; write 100 − 80 = 20 | 20 |
| 5 | Commit; dispense $80 | Commit; dispense $80 | 20 |

$160 left an account that held $100, and the stored balance claims $20 remains. The money is really −$60. Both transactions committed successfully, and under the default isolation level of most databases, this is allowed to happen.

---

## 2. What a Transaction Is

A **transaction** groups statements so they succeed or fail together:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;   -- or ROLLBACK to undo everything since BEGIN
```

If the database crashes after the first `UPDATE`, or the second violates a constraint, neither change survives. Without transactions, every failure point would need hand-written cleanup.

### ACID, One Letter at a Time

| Letter | Promise | Mechanism | What it is not |
| --- | --- | --- | --- |
| **Atomicity** | All of a transaction's writes happen, or none do | Undo on abort; crash recovery discards uncommitted work | Not about concurrency |
| **Consistency** | Application invariants (balances never negative, debits equal credits) hold before and after | Mostly the application's job; constraints and foreign keys help | Not a guarantee the database can give alone |
| **Isolation** | Concurrent transactions don't see each other's partial work; ideally each behaves as if it ran alone | Locks, MVCC, validation | Usually weaker than "alone" by default |
| **Durability** | A committed transaction survives crashes | The write-ahead log is flushed with `fsync` before `COMMIT` returns | Not protection against losing the disk; that's replication |

Atomicity and isolation are easy to confuse. **Atomicity is about failure**: a crash or error halfway leaves nothing behind. **Isolation is about concurrency**: another transaction never sees the halfway state. A database with a single user needs atomicity and durability but no isolation. The opening trace had perfect atomicity and durability; it failed on isolation.

---

## 3. The Anomalies, Traced

Every anomaly below is a specific interleaving of two transactions. Each is the reason one isolation level exists.

### Dirty Write: Overwriting Uncommitted Data

A car sale updates two rows: the listing's buyer and the invoice's recipient. Alice and Bob buy at once:

| Step | Transaction A (Alice) | Transaction B (Bob) | `listing.buyer` | `invoice.to` |
| --- | --- | --- | --- | --- |
| 1 | Set `listing.buyer = Alice` | | Alice (uncommitted) | — |
| 2 | | Set `listing.buyer = Bob` | Bob | — |
| 3 | | Set `invoice.to = Bob` | Bob | Bob |
| 4 | Set `invoice.to = Alice` | | Bob | Alice |

Bob owns the car; Alice gets the bill. Step 2 overwrote a value A hadn't committed.

### Dirty Read: Seeing Work That May Roll Back

| Step | Transaction A (transfer) | Transaction B (report) |
| --- | --- | --- |
| 1 | Debit account 1 by 100 | |
| 2 | | Sums all balances: counts the debit |
| 3 | Credit fails; `ROLLBACK` | |
| 4 | | Reports a total that never existed |

### Non-Repeatable Read (Read Skew): Reading Across a Commit

Accounts 1 and 2 hold 500 each. A backup reads them while a transfer moves 100:

| Step | Transaction A (backup) | Transaction B (transfer 100 from 1 to 2) |
| --- | --- | --- |
| 1 | Read account 1: 500 | |
| 2 | | Account 1 = 400, account 2 = 600; commit |
| 3 | Read account 2: 600 | |

The backup records 500 + 600 = 1,100; the real total was always 1,000. Every value A read was committed, but A saw account 1 before the transfer and account 2 after it.

### Phantom: The Set of Matching Rows Changes

| Step | Transaction A | Transaction B |
| --- | --- | --- |
| 1 | `SELECT` bookings for room 4 at 2 pm: none | |
| 2 | | Insert a booking for room 4 at 2 pm; commit |
| 3 | Insert its own booking for room 4 at 2 pm; commit | |

Room 4 is double-booked. A didn't read a row that later changed; a row matching its query **appeared**, a phantom.

### Lost Update: Two Read-Modify-Write Cycles Race

The opening trace: both read 100, both write 20, and the second write silently replaces the first.

### Write Skew: Disjoint Writes Break a Shared Invariant

A hospital requires at least one doctor on call. Alice and Bob are both on call, and both feel ill:

| Step | Transaction A (Alice) | Transaction B (Bob) | On call |
| --- | --- | --- | --- |
| 1 | Count on-call doctors: 2 | | Alice, Bob |
| 2 | | Count on-call doctors: 2 | Alice, Bob |
| 3 | 2 ≥ 2, so set Alice off call | | Bob |
| 4 | | 2 ≥ 2, so set Bob off call | nobody |

No row was written by both transactions: A updated Alice's row and B updated Bob's. Locks on the **written** rows never conflict, so row-level write locking can't prevent write skew. Preventing it needs serializable isolation, or explicitly locking the rows that were **read**: `SELECT ... FROM doctors WHERE on_call FOR UPDATE`.

---

## 4. Isolation Levels

An **isolation level** names which of those interleavings the database promises to prevent:

| Level | Prevents | Still allows | Default in |
| --- | --- | --- | --- |
| Read uncommitted | Dirty writes | Everything else | Rarely used |
| **Read committed** | Dirty writes, dirty reads | Read skew, phantoms, lost updates, write skew | PostgreSQL, Oracle, SQL Server |
| **Snapshot isolation** (often sold as "repeatable read") | Above, plus read skew and most read phantoms | Write skew; lost updates in some engines | MySQL InnoDB's "repeatable read" |
| **Serializable** | All of them: the result equals some one-at-a-time order | Nothing, but transactions may abort and need retrying | Rarely the default |

**Snapshot isolation** gives each transaction a frozen view of the database as of its start. The backup in the read-skew trace would see both accounts at 500, before the transfer, and record 1,000. But in the write-skew trace, each doctor's snapshot really did show two doctors on call, so snapshot isolation lets both transactions commit.

### Names Don't Match Behavior

The SQL standard's level names don't describe what engines actually do:

- Oracle's `SERIALIZABLE` is snapshot isolation: it allows write skew.
- PostgreSQL's `REPEATABLE READ` is snapshot isolation that also detects lost updates and aborts one of the transactions.
- MySQL InnoDB's `REPEATABLE READ` uses a snapshot for plain reads, but its locking reads and writes see the latest committed data.

Check your engine's documented behavior, not the level's name.

---

## 5. Fixing the Lost Update Without Serializable

The opening bug has three targeted fixes, each cheaper than raising the whole database to serializable:

| Technique | How | Why it works |
| --- | --- | --- |
| **Atomic write** | `UPDATE accounts SET balance = balance - 80 WHERE id = 1 AND balance >= 80;` | Read, check, and write happen in one statement under the row's write lock; B's statement waits, then re-checks and matches zero rows |
| **Explicit lock** | `SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;` then update | B's `SELECT ... FOR UPDATE` blocks until A commits, then reads 20 |
| **Compare-and-set** (optimistic) | `UPDATE accounts SET balance = 20, version = 8 WHERE id = 1 AND version = 7;` | B's update matches zero rows because A already bumped the version; B retries from a fresh read |

With the atomic write, rerun the trace: A's update succeeds and leaves 20; B's update finds `balance >= 80` false and changes nothing, so the application sees "0 rows updated" and declines the withdrawal.

---

## 6. Which Level Stops Which Anomaly

| Anomaly | Read uncommitted | Read committed | Snapshot isolation | Serializable |
| --- | --- | --- | --- | --- |
| Dirty write | Prevented | Prevented | Prevented | Prevented |
| Dirty read | Possible | Prevented | Prevented | Prevented |
| Read skew | Possible | Possible | Prevented | Prevented |
| Phantom (in reads) | Possible | Possible | Mostly prevented | Prevented |
| Lost update | Possible | Possible | Engine-dependent | Prevented |
| Write skew | Possible | Possible | **Possible** | Prevented |

Every row is a specific two-transaction interleaving, and the default level of most databases, read committed, allows the bottom four. Knowing which of them your code is exposed to, and closing each one with an atomic write, a lock on what was read, or a version check, is most of what correct transactional code takes.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 8, "The Meaning of ACID," "Weak Isolation Levels" (read committed, snapshot isolation and repeatable read, preventing lost updates, write skew and phantoms).
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 5, "Concurrency Control" (serializability, read and write anomalies, isolation levels).
- Berenson et al., ["A Critique of ANSI SQL Isolation Levels"](https://www.microsoft.com/en-us/research/publication/a-critique-of-ansi-sql-isolation-levels/), SIGMOD 1995.
- [PostgreSQL: Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html).

---

## Q&A

<!-- id: db-txn-atom-vs-iso -->
<details>
<summary>Atomicity vs. isolation in ACID: what failure mode does each address?</summary>

Atomicity undoes partial work on crash/abort; isolation hides partial work from concurrent transactions.
</details>

<!-- id: db-txn-consistency p1 -->
<details>
<summary>Why isn't the "C" in ACID a standalone database guarantee?</summary>

Application invariants are the app's job; the database only checks constraints and foreign keys.
</details>

<!-- id: db-txn-durability -->
<details>
<summary>How does a database guarantee durability before returning from <code>COMMIT</code>?</summary>

Flushes the transaction's write-ahead log records to disk with `fsync`.
</details>

<!-- id: db-anom-dirty-write p1 -->
<details>
<summary>What anomaly occurs when one transaction overwrites another's uncommitted write?</summary>

A dirty write, letting interleaved updates leave related rows referencing different buyers.
</details>

<!-- id: db-anom-dirty-read p1 -->
<details>
<summary>What anomaly occurs when a query sees uncommitted writes that later roll back?</summary>

A dirty read, exposing uncommitted changes that may never commit.
</details>

<!-- id: db-anom-read-skew p1 -->
<details>
<summary>A backup reads Account 1 before a transfer and Account 2 after it, losing 100—what anomaly is this?</summary>

Non-repeatable read (read skew): reading across a concurrent commit.
</details>

<!-- id: db-anom-phantom -->
<details>
<summary>A transaction checks "no bookings for Room 4" and a concurrent insert adds one—what anomaly is this?</summary>

A phantom read, where a query's matching row set changes mid-transaction.
</details>

<!-- id: db-anom-lost-update -->
<details>
<summary>Two concurrent read-modify-write withdrawals read 150 and both write 50—what anomaly is this?</summary>

A lost update, where the second write silently overwrites the first.
</details>

<!-- id: db-anom-write-skew p1 -->
<details>
<summary>Two on-call doctors read "2 on call" and update different rows to go off call—what anomaly is this?</summary>

Write skew: disjoint row writes jointly violate a cross-row invariant.
</details>

<!-- id: db-anom-write-skew-locks p1 -->
<details>
<summary>Why don't row locks on modified rows stop write skew?</summary>

The transactions update different rows, so locks never conflict; use `SELECT ... FOR UPDATE` or serializable.
</details>

<!-- id: db-iso-read-committed -->
<details>
<summary>Which anomalies does Read Committed prevent?</summary>

Only dirty reads and dirty writes; read skew, phantoms, lost updates, and write skew remain.
</details>

<!-- id: db-iso-snapshot -->
<details>
<summary>What does snapshot isolation prevent beyond Read Committed?</summary>

Non-repeatable reads (read skew) and most read phantoms via a fixed transaction snapshot.
</details>

<!-- id: db-iso-snapshot-skew p1 -->
<details>
<summary>Which major anomaly still slips through snapshot isolation?</summary>

Write skew (and lost updates in engines without conflict detection).
</details>

<!-- id: db-iso-defaults p1 -->
<details>
<summary>What are the default isolation levels in PostgreSQL vs. MySQL InnoDB?</summary>

PostgreSQL: read committed; MySQL InnoDB: repeatable read (snapshot isolation for reads).
</details>

<!-- id: db-iso-names-lie p2 -->
<details>
<summary>Why can't you trust SQL isolation level names like Oracle's "serializable"?</summary>

Engines diverge from the SQL spec: Oracle's "serializable" is actually snapshot isolation.
</details>

<!-- id: db-iso-atomic-update -->
<details>
<summary>How does <code>UPDATE accounts SET balance = balance - 100 WHERE balance &gt;= 100</code> prevent a lost update?</summary>

It reads, checks, and updates in one statement under a row lock, closing the race window.
</details>

<!-- id: db-iso-cas-version -->
<details>
<summary>How does application-level compare-and-set prevent a lost update without holding DB locks?</summary>

Adds `WHERE version = 7` to the `UPDATE` and retries if zero rows match.
</details>

# The Write-Ahead Log and Crash Recovery

A database modifies pages in memory and writes them to disk later, in whatever order suits the buffer pool. A crash can therefore leave disk pages holding some committed changes, missing others, and containing changes from transactions that never committed. The write-ahead log is what lets recovery sort that out exactly. This lesson builds the logging rule, the two buffer policies that decide what recovery must do, and then traces ARIES recovery through a real crash, log record by log record.

---

## 1. The Crash Between Commit and Flush

Transaction T1 updates three rows on pages P1, P2, and P3. All three pages are modified in the buffer pool, T1 commits, and the client is told "committed." 200 ms later, before any of the three pages has been written to disk, the power fails.

On restart, the disk copies of P1, P2, and P3 show none of T1's changes. Meanwhile another transaction, T2, was halfway through its work, and one of its modified pages *had* been written to disk to free a buffer frame. The disk now holds a change from a transaction that never committed, and is missing every change from one that did.

Recovery must bring every committed change back and remove every uncommitted one. Only a log can tell it which is which.

---

## 2. Logs and the Write-Ahead Rule

A **log** is an append-only sequence of records. Appending is sequential and cheap, a crash can only damage the tail, and replaying the log from a known point rebuilds whatever state was derived from it.

Each record gets a **log sequence number** (LSN), increasing with every record. Each data page stores the LSN of the last change applied to it, its **page LSN**. A typical update record holds the transaction ID, the page, and both the old and new values, so it can be replayed forward or reversed.

The **write-ahead logging rule** has two parts:

1. **Before a modified page is written to disk**, every log record up to that page's page LSN must already be on disk.
2. **Before a commit is acknowledged**, every log record up to and including the transaction's commit record must be on disk (`fsync`).

Rule 1 means a change can never appear on disk without its log record, so recovery can always find out who made it and reverse it. Rule 2 means a committed transaction's changes are always in the log, even if none of its pages ever reached disk. Commit costs one sequential log flush instead of flushing every modified page.

---

## 3. Steal and No-Force

Two buffer-pool policies decide what recovery has to do:

| Policy | Meaning | Recovery consequence |
| --- | --- | --- |
| **Steal** | The buffer pool may write a dirty page to disk even if the transaction that modified it hasn't committed, to free a frame | Disk may hold uncommitted changes, so recovery must **undo** |
| **No-force** | Commit doesn't require writing the transaction's pages to disk; only its log records | Disk may lack committed changes, so recovery must **redo** |

The alternatives are far slower at runtime. "No-steal" would pin every page a transaction touches until it commits, so a large transaction could exhaust the buffer pool. "Force" would make every commit wait for random writes of every page it touched. Real databases choose steal and no-force for runtime speed and pay with a recovery algorithm that does both undo and redo: **ARIES**.

---

## 4. ARIES Recovery, Traced

The log on disk at the moment of the crash (the most recent checkpoint, at LSN 90, recorded no active transactions and no dirty pages):

| LSN | Record |
| --- | --- |
| 100 | T1 updates P1: A 5 → 6 |
| 110 | T2 updates P2: B 7 → 8 |
| 120 | T1 updates P3: C 1 → 2 |
| 130 | T1 **COMMIT** (log flushed through 130 before acknowledging) |
| 140 | T2 updates P1: D 3 → 4 |

The disk pages at the crash:

| Page | Page LSN on disk | Why |
| --- | --- | --- |
| P1 | 50 | Never flushed after 100 or 140 |
| P2 | 110 | Stolen: flushed with T2's uncommitted change (allowed, since the log was on disk through 110) |
| P3 | 50 | Never flushed |

### Phase 1: Analysis

Scan the log forward from the last checkpoint, rebuilding two tables:

| After LSN | Active transactions | Dirty page table (page → recLSN, the first LSN that dirtied it) |
| --- | --- | --- |
| 100 | T1 | P1 → 100 |
| 110 | T1, T2 | P1 → 100, P2 → 110 |
| 120 | T1, T2 | + P3 → 120 |
| 130 | T2 (T1 committed) | unchanged |
| 140 | T2 | unchanged (P1 already dirty) |

Result: T2 is a **loser** (active at the crash, never committed). Redo must start at the smallest recLSN: 100.

### Phase 2: Redo — Repeat History

Replay every logged change from LSN 100 forward, **including the loser's changes**, skipping any record a page already contains:

| LSN | Page | Page LSN before | Action | Page LSN after |
| --- | --- | --- | --- | --- |
| 100 | P1 | 50 | 50 < 100: apply A = 6 | 100 |
| 110 | P2 | 110 | 110 ≥ 110: **skip**, already on disk | 110 |
| 120 | P3 | 50 | Apply C = 2 | 120 |
| 140 | P1 | 100 | Apply D = 4 | 140 |

After redo, every page is exactly as it was in memory at the moment of the crash. The page LSN check is what makes redo safe to run on pages that may or may not have been flushed: a record at or below the page's LSN is already there.

### Phase 3: Undo — Roll Back the Losers

Reverse every change by loser transactions, newest first. Each reversal is itself logged as a **compensation log record** (CLR), which records the reversal and points to the next record still to undo:

| New LSN | Record written | Effect |
| --- | --- | --- |
| 150 | CLR: undo 140, P1: D 4 → 3; next to undo: 110 | D restored |
| 160 | CLR: undo 110, P2: B 8 → 7; next to undo: none | B restored |
| 170 | T2 END | T2 fully rolled back |

Final state: A = 6 and C = 2 (T1 committed, so its changes are restored), B = 7 and D = 3 (T2 never committed, so its changes are gone). Both problems from section 1 are fixed.

### Why CLRs

Suppose the power fails again during undo, after LSN 150 was written. The next recovery's redo replays CLR 150 like any other change (D = 3 again), and its undo sees "next to undo: 110," so it continues from 110 instead of reversing 140 a second time. CLRs are never undone themselves. Without them, a crash during recovery could undo the same change twice, or try to undo a change whose effect is no longer on the page.

---

## 5. Checkpoints and Log Truncation

Without checkpoints, analysis would scan the log from the beginning of time. A **checkpoint** writes the current active-transaction table and dirty-page table into the log, so analysis starts there instead.

Stopping all writes to take a checkpoint would freeze the database. A **fuzzy checkpoint** records both tables as they stand at that moment while transactions keep running; analysis then scans forward from the checkpoint to bring the tables up to date, exactly as in the trace.

The log can't grow forever, either. A log segment may be deleted once it is older than both:

- the smallest recLSN in the dirty page table (redo might need anything after it), and
- the first record of the oldest active transaction (undo might need anything after it).

Checkpoint frequency is a trade: frequent checkpoints shorten recovery and let the log be truncated sooner, but the database must flush dirty pages steadily to keep recLSNs advancing.

---

## 6. The Minimal Version

A single-writer key-value store that rebuilds its whole state from its log needs only a small part of this. Its WAL appends each record with a length and a CRC32 checksum, calls `fsync` before acknowledging a write, and on startup replays records in order, stopping at the first record whose checksum fails or whose length runs past the end of the file, and truncating the file there. That torn last record was never acknowledged, so discarding it loses nothing promised to a client. Redo is the replay; undo is unnecessary, because nothing uncommitted was ever applied anywhere but memory.

---

## 7. Recovery at a Glance

```mermaid
flowchart LR
    ck["Last checkpoint: active txns + dirty pages"] --> an["Analysis: scan forward, find losers and min recLSN"]
    an --> redo["Redo from min recLSN: repeat history, skip if page LSN ≥ record LSN"]
    redo --> undo["Undo losers newest-first, writing CLRs"]
    undo --> open["Database open: committed changes present, uncommitted gone"]
```

Steal and no-force keep runtime fast by letting the buffer pool flush whatever it likes, whenever it likes. The write-ahead rule guarantees the log always knows more than the disk, and ARIES uses that knowledge in three passes: find out who was running, replay everything, then take back what was never committed.

---

## Further Reading

- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 5, "Recovery" (log semantics, operation versus data log, steal and force policies, ARIES).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 4, "B-Trees" (making B-trees reliable with a write-ahead log).
- Mohan et al., ["ARIES: A Transaction Recovery Method Supporting Fine-Granularity Locking and Partial Rollbacks Using Write-Ahead Logging"](https://cs.stanford.edu/people/chrismre/cs345/rl/aries.pdf), ACM TODS 1992.
- [CMU 15-445 lecture notes](https://15445.courses.cs.cmu.edu/): logging and recovery.

---

## Q&A

<!-- id: db-lsm-log-benefits -->
<details>
<summary>How does an append-only log simplify crash recovery compared to in-place overwrites?</summary>

A crash can only damage the tail; replaying from the start rebuilds state.
</details>

<!-- id: db-wal-rule -->
<details>
<summary>What ordering does the write-ahead logging (WAL) rule enforce?</summary>

Log records must reach disk before modified data pages are flushed or commits acknowledged.
</details>

<!-- id: db-rec-steal p1 -->
<details>
<summary>Why does the <code>steal</code> buffer-pool policy require crash-recovery undo?</summary>

Uncommitted transactions' dirty pages may have been evicted to disk before the crash.
</details>

<!-- id: db-rec-no-force p1 -->
<details>
<summary>Why does the <code>no-force</code> buffer-pool policy require crash-recovery redo?</summary>

Commits flush only the WAL, leaving committed dirty data pages unflushed in RAM.
</details>

<!-- id: db-rec-steal-noforce p1 -->
<details>
<summary>Why do real databases accept steal + no-force despite needing both undo and redo?</summary>

No-steal pins pages until commit; force makes every commit wait on random page writes.
</details>

<!-- id: db-rec-aries p1 -->
<details>
<summary>What are ARIES' three recovery phases in order?</summary>

Analysis (find active txns/dirty pages), Redo (repeat history), Undo (roll back uncommitted txns).
</details>

<!-- id: db-rec-aries-phases p1 -->
<details>
<summary>Does ARIES redo reapply changes from transactions that never committed?</summary>

Yes: redo repeats all history, then undo rolls the losers back.
</details>

<!-- id: db-rec-lsn p1 -->
<details>
<summary>How does ARIES redo avoid reapplying a log record that already reached disk?</summary>

It skips any log record whose LSN is at or below the page's stored LSN.
</details>

<!-- id: db-rec-clr p2 -->
<details>
<summary>Why does ARIES write compensation log records (CLRs) during undo?</summary>

So a crash mid-recovery never undoes the same change twice; redo replays the CLR.
</details>

<!-- id: db-rec-checkpoint p1 -->
<details>
<summary>What does a fuzzy checkpoint record without stopping incoming writes?</summary>

Currently active transactions and dirty pages, bounding how far back recovery scans.
</details>

<!-- id: db-rec-wal-truncation p2 -->
<details>
<summary>When can old WAL segments be safely deleted after a checkpoint?</summary>

Once they precede both the oldest dirty page's `recLSN` and oldest active transaction.
</details>

<!-- id: db-rec-torn-tail -->
<details>
<summary>How does a minimal CRC-protected WAL recover from a torn write at the tail?</summary>

Replays valid records until the first bad checksum, then truncates the torn tail.
</details>

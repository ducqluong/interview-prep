# LSM Trees, Compaction, and Amplification

A B-tree updates data in place, which means a random write for almost every insert. Storage hardware is fastest when written sequentially, so write-heavy engines turn the idea around: buffer writes in memory, write them out as sorted, immutable files, and merge those files in the background. This lesson builds that log-structured merge tree one piece at a time, traces a write, a delete, a lookup, and a compaction, and then measures what each design costs in reads, writes, and space.

---

## 1. Why In-Place Writes Choke

A metrics service ingests 200,000 small writes per second, each to a different key. In a B-tree, each insert lands in whichever leaf page holds that key, scattered across the whole index:

| Device | Random 4 KB writes | Sequential throughput |
| --- | --- | --- |
| Spinning disk | About 100–200 per second (each needs a 5–10 ms seek and rotation) | 100–250 MB/s |
| NVMe SSD | Hundreds of thousands per second | Several GB/s |

On a spinning disk, 200,000 random writes per second is about a thousand times beyond the hardware. SSDs close most of the gap for reads, but random small writes still cost more inside the drive: the flash translation layer must garbage-collect erase blocks full of scattered stale pages, multiplying physical writes. Sequential appends are the cheapest write pattern on every device.

So: what if the database only ever appended?

---

## 2. From a Log to a Sorted File

A **log** is an append-only sequence of records. The simplest database built on one appends `key=value` records to a file and keeps an in-memory hash map from each key to the byte offset of its latest record. Riak's Bitcask engine works exactly this way. Writes are sequential and point reads are one seek, but two limits are fatal for general use: every key must fit in RAM, and the hash map can't answer a range query like "all keys from `user:100` to `user:200`."

The fix is to keep the data **sorted**. Writes go first into a sorted in-memory structure, the **memtable**. When it fills, it is written out in one sequential pass as a sorted, immutable file: a **sorted string table** (SSTable). Sorted files support range scans, and they can be merged cheaply, like the merge step of merge sort.

---

## 3. The Parts of an LSM Tree

```mermaid
flowchart TB
    W["write(k, v)"] --> WAL["Append to WAL (durability)"]
    W --> MT["Memtable: sorted in memory (skip list)"]
    MT -- "full, e.g. 64 MB" --> IMM["Immutable memtable"]
    IMM -- "flush" --> L0["L0 SSTables: key ranges may overlap"]
    L0 -- "compaction" --> L1["L1: non-overlapping SSTables"]
    L1 -- "compaction" --> L2["L2: about 10× larger"]
    L2 --> LN["... Ln"]
```

| Part | Role |
| --- | --- |
| **Memtable** | Sorted in-memory structure, usually a skip list, which keeps keys ordered and allows cheap concurrent inserts |
| **WAL** | An append-only log of every write, so the memtable's contents survive a crash; a memtable's WAL segment is deleted once that memtable is flushed |
| **Immutable memtable** | A full memtable frozen for flushing while a fresh memtable takes new writes |
| **SSTable** | Immutable file: sorted key-value pairs in blocks, a **sparse index** (the first key of each block), a **Bloom filter**, and a footer |
| **Levels** | L0 holds freshly flushed files whose key ranges can overlap; each deeper level is about 10× larger and its files' key ranges don't overlap |

### Updates and Deletes Never Modify Files

SSTables are never changed after they are written. An update to key `b` writes a new `b` into the memtable; the newer value **shadows** every older `b` in older files. A delete writes a **tombstone**: a marker meaning "`b` is gone," which shadows older values the same way.

---

## 4. Tracing Writes, a Delete, and a Lookup

Start empty, with a tiny memtable that flushes after three writes:

| Step | Operation | Memtable | L0 files (newest first) |
| --- | --- | --- | --- |
| 1 | `put(a, 1)`, `put(c, 3)`, `put(b, 2)` | `a=1 b=2 c=3` | — |
| 2 | Flush | — | F1: `a=1 b=2 c=3` |
| 3 | `put(b, 20)`, `delete(a)`, `put(d, 4)` | `a=⊗ b=20 d=4` | F1 |
| 4 | Flush | — | F2: `a=⊗ b=20 d=4`, F1: `a=1 b=2 c=3` |

`⊗` is a tombstone. Now look up keys, newest structure first, stopping at the first hit:

| Lookup | Memtable | F2 | F1 | Result |
| --- | --- | --- | --- | --- |
| `get(b)` | miss | `b=20`: hit | not checked | 20 |
| `get(c)` | miss | Bloom filter: definitely not here | `c=3`: hit | 3 |
| `get(a)` | miss | `a=⊗`: tombstone | not checked | not found |
| `get(z)` | miss | Bloom: no | Bloom: no | not found, with no data block read |

The full read order for a point lookup is: the memtable, any immutable memtables, **every** L0 file newest first (their ranges overlap, so any of them might hold the key), then **at most one** file per deeper level (ranges don't overlap, so the sparse index picks the one candidate).

### Bloom Filters Carry Missing Keys

The expensive lookup is a key that doesn't exist: without help it would read a block from every L0 file and every level. Each SSTable's Bloom filter answers "definitely not here" for nearly all files that lack the key, using about 10 bits per key for a 1% false-positive rate. With filters, a lookup typically reads one data block in total.

### Range Scans Merge Everything

A range scan from `a` to `d` can't stop at the first hit. It opens an iterator on the memtable, on every L0 file, and on each deeper level, then merges them in key order, keeping the newest version of each key and skipping tombstoned ones. That merge is why range scans cost more in an LSM tree than walking a B+ tree's linked leaves.

---

## 5. Compaction

Without cleanup, files accumulate forever: reads check more of them, and old versions waste space. **Compaction** merges SSTables, keeping only the newest version of each key.

Compact F2 and F1 from section 4 into one L1 file:

| Key | In F2 (newer) | In F1 (older) | Output |
| --- | --- | --- | --- |
| `a` | `⊗` | `1` | `⊗`, kept (see below) |
| `b` | `20` | `2` | `20` |
| `c` | — | `3` | `3` |
| `d` | `4` | — | `4` |

The output is one sorted file with one version per key, and the shadowed `b=2` is gone. The tombstone for `a` survives because a deeper level might still hold an older `a`. If compaction dropped the tombstone now, that older value would reappear in the next lookup. A tombstone can be dropped only when compaction reaches the **bottom level**, where nothing older can exist.

### Two Strategies

| Strategy | How | Strong at | Weak at |
| --- | --- | --- | --- |
| **Leveled** (RocksDB default, LevelDB) | Merge one file into the overlapping files of the next level, keeping every level non-overlapping | Reads and space: about one file per level, little duplication | Write amplification: each byte is rewritten about 10 times per level |
| **Size-tiered** (Cassandra default) | Merge several similarly sized files into one bigger file | Write amplification: each byte is rewritten once per tier | Reads check more files; temporary space can double during a big merge |

The "10 times per level" comes from the size ratio. Moving one file from level $n$ into level $n+1$ means merging it with the roughly 10 files' worth of level $n+1$ data covering the same key range, and rewriting all of it.

### Write Stalls

If writes arrive faster than compaction can merge, L0 files pile up. Every lookup checks every L0 file, so reads slow down, and engines protect themselves by **throttling, then stalling** incoming writes until compaction catches up. In write-heavy LSM systems, that shows up as periodic cliffs in p99 write latency.

---

## 6. Amplification

Three ratios describe what a storage structure costs:

| Kind | Definition | B-tree | LSM tree (leveled) |
| --- | --- | --- | --- |
| **Write** | Bytes written to disk per byte the app wrote | A whole page rewritten per small update, plus the WAL | Up to ~10× per level during compaction; often 10–30× in total |
| **Read** | Disk reads per logical read | About one per tree level, mostly cached | Up to one per level, cut by Bloom filters |
| **Space** | Bytes on disk per byte of live data | Half-empty pages after splits | Obsolete versions and tombstones awaiting compaction |

The **RUM conjecture** says a structure can minimize at most two of **R**ead, **U**pdate (write), and **M**emory (space) overhead. B-trees favor reads; LSM trees favor writes; choosing leveled or tiered compaction moves an LSM tree between the corners.

| | B-tree | LSM tree |
| --- | --- | --- |
| Writes | In place, random | Sequential appends, batched |
| Reads | Predictable: one tree walk | Check several structures; Bloom filters help |
| Background work | Little | Continuous compaction competing for I/O |
| Latency | Steadier | Higher write throughput; occasional stalls |
| Used by | PostgreSQL, MySQL InnoDB | RocksDB, Cassandra, ScyllaDB, LevelDB |

---

## 7. A Write's and a Read's Journey

```mermaid
flowchart LR
    subgraph write["Write path"]
        w1["put(k, v)"] --> w2["WAL append + fsync"] --> w3["Memtable insert"] --> w4["Flush full memtable: sequential SSTable write"]
    end
    subgraph read["Read path"]
        r1["get(k)"] --> r2["Memtable"] --> r3["Every L0 file: Bloom, then block"] --> r4["One file per level: sparse index, Bloom, block"]
    end
    w4 --> comp["Compaction: merge, drop shadowed versions, drop tombstones at bottom"]
    comp --> r4
```

The LSM tree makes every write sequential by deferring the work of organizing data, then pays it back in compaction. Bloom filters and leveled compaction keep reads close to B-tree speed; the price is a byte written many times over, and a background process that must keep up or stall the writers.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 4, "Log-Structured Storage" and "Comparing B-Trees and LSM-Trees."
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 7 ("LSM Trees," "Read, Write, and Space Amplification," "RUM Conjecture," "Sorted String Tables," "Bloom Filters," "Unordered LSM Storage: Bitcask").
- O'Neil et al., ["The Log-Structured Merge-Tree (LSM-Tree)"](https://www.cs.umb.edu/~poneil/lsmtree.pdf), Acta Informatica 1996.
- [RocksDB wiki: Leveled Compaction](https://github.com/facebook/rocksdb/wiki/Leveled-Compaction).

---

## Q&A

<!-- id: db-lsm-seq-vs-random p1 -->
<details>
<summary>Roughly how fast is random 4 KB I/O vs. sequential I/O on a spinning disk?</summary>

100–200 random IOPS (5–10 ms seeks) vs. 100–250 MB/s sequential.
</details>

<!-- id: db-lsm-ssd-seq p1 -->
<details>
<summary>Why do sequential appends still outperform random small writes on an NVMe SSD?</summary>

Random small writes trigger high internal write amplification inside the drive.
</details>

<!-- id: db-lsm-bitcask p2 -->
<details>
<summary>What two limitations come with a Bitcask-style append log plus in-memory hash index?</summary>

Every key must fit in RAM, and it cannot serve range scans.
</details>

<!-- id: db-lsm-memtable p1 -->
<details>
<summary>Why is an LSM memtable typically backed by a skip list?</summary>

It maintains sorted order in RAM with cheap concurrent inserts.
</details>

<!-- id: db-lsm-wal-role -->
<details>
<summary>When can an LSM engine safely delete a memtable's WAL segment?</summary>

Once that memtable has been flushed to an immutable L0 SSTable on disk.
</details>

<!-- id: db-lsm-sstable p1 -->
<details>
<summary>What four components make up an immutable SSTable file?</summary>

Sorted key-value blocks, a sparse block index, a Bloom filter, and a footer.
</details>

<!-- id: db-lsm-l0-overlap p1 -->
<details>
<summary>How do key ranges in LSM level L0 differ from levels L1 and deeper?</summary>

L0 SSTables overlap in key range; L1+ levels are non-overlapping and ~10× larger each.
</details>

<!-- id: db-lsm-update -->
<details>
<summary>How does an LSM tree update a key stored in an immutable SSTable?</summary>

Appends the new value to the memtable, shadowing older versions until compaction.
</details>

<!-- id: db-lsm-tombstone -->
<details>
<summary>How does an LSM tree delete a key without modifying existing SSTables?</summary>

Writes a tombstone marker that shadows older values until compaction removes both.
</details>

<!-- id: db-lsm-tombstone-bottom p1 -->
<details>
<summary>Why can't LSM compaction drop a tombstone before it reaches the bottom level?</summary>

Dropping it earlier lets older versions still sitting in deeper levels resurface.
</details>

<!-- id: db-lsm-read-order p1 -->
<details>
<summary>In what order does an LSM point lookup check structures?</summary>

Memtable, immutable memtables, all L0 files newest-first, then one file per deeper level.
</details>

<!-- id: db-lsm-bloom-role -->
<details>
<summary>Which LSM lookup case suffers most without per-SSTable Bloom filters?</summary>

Keys that don't exist, which otherwise read every L0 file and every level.
</details>

<!-- id: db-lsm-range-scan p1 -->
<details>
<summary>Why are range scans more complex in an LSM tree than a B+ tree?</summary>

They must merge iterators across the memtable, all L0 files, and every deeper level.
</details>

<!-- id: db-lsm-compaction -->
<details>
<summary>What does background compaction accomplish in an LSM tree?</summary>

Merges SSTables to discard shadowed versions, reclaim space, and bound files per read.
</details>

<!-- id: db-lsm-leveled-vs-tiered p1 -->
<details>
<summary>Leveled vs. size-tiered compaction: what is the core trade-off?</summary>

Leveled favors reads and space at high write amplification; size-tiered cuts writes but hurts reads.
</details>

<!-- id: db-lsm-write-stall p1 -->
<details>
<summary>What causes periodic p99 write-latency cliffs in a write-heavy LSM database?</summary>

Compaction falls behind, L0 files pile up, and the engine stalls incoming writes.
</details>

<!-- id: db-amp-definitions -->
<details>
<summary>What do write, read, and space amplification measure?</summary>

Disk bytes written per app byte; disk reads per logical read; disk bytes per live byte.
</details>

<!-- id: db-amp-write-causes p2 -->
<details>
<summary>What typical total write amplification does leveled compaction incur?</summary>

Roughly 10–30× total, rewriting overlapping keys up to ~10× per level.
</details>

<!-- id: db-amp-rum p2 -->
<details>
<summary>What trade-off does the RUM conjecture state for storage structures?</summary>

You can optimize at most two of read, update (write), and memory (space) overhead.
</details>

<!-- id: db-amp-btree-vs-lsm -->
<details>
<summary>B-tree vs. LSM tree: which gives steadier read latency, and which gives higher write throughput?</summary>

B-trees give steadier reads (one tree walk); LSM trees give higher sequential write throughput.
</details>

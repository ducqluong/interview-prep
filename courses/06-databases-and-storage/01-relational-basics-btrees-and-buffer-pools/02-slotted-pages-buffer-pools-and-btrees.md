# Slotted Pages, Buffer Pools, and B+ Trees

Under every table and index sits the same three-part machine: fixed-size pages on disk, a buffer pool deciding which pages stay in memory, and B+ trees organizing pages so any key is a few reads away. This lesson builds each part from one concrete problem, then shows how key choice decides whether inserts stay fast.

---

## 1. Deleting a Row Without Breaking Every Index

A table's rows have different lengths: a 100-byte row, a 200-byte row, a 150-byte row, all packed into one 8 KB page. Three indexes point at the 150-byte row. Now the 200-byte row in the middle is deleted, leaving a hole.

Leaving holes wastes space; closing the hole means moving the 150-byte row. But if indexes store the row's **byte offset**, moving it breaks all three indexes, and fixing them means three more tree updates for one delete. The page layout has to let rows move without anyone outside the page noticing.

---

## 2. Pages and the Slotted Layout

Databases read and write storage in fixed-size **pages**: 8 KB in PostgreSQL, 16 KB in InnoDB. A **slotted page** has three regions:

```mermaid
flowchart LR
    subgraph page["One 8 KB page"]
        direction LR
        H["Header: page id, free-space pointers, LSN"] --- S["Slot array: one offset per row, grows right"] --- F["Free space"] --- R["Rows (tuples), grow left from the end"]
    end
```

A row is named by **(page number, slot number)**, never by its byte offset. Indexes store that pair. The slot array is a level of indirection: slot 3 says where row 3 currently sits inside this page.

Trace page 7 through the delete from section 1:

| Step | Slot 1 | Slot 2 | Slot 3 | Free space |
| --- | --- | --- | --- | --- |
| Start | offset 8,092, 100 B | offset 7,892, 200 B | offset 7,742, 150 B | One gap before byte 7,742 |
| Delete slot 2 | offset 8,092 | **empty** | offset 7,742 | Gap plus a 200 B hole at 7,892 |
| Compact | offset 8,092 | empty | **offset 7,942** | One contiguous gap |

Compaction slid row 3 up by 200 bytes and changed one number in the slot array. Every index still says "(page 7, slot 3)," and that still finds the row. A deleted slot is marked empty and can be reused by a later insert.

---

## 3. The Buffer Pool

Reading a page from an SSD takes about 100 µs; reading it from RAM well under 1 µs. The **buffer pool** is the database's own page cache: a fixed array of in-memory **frames**, each holding one page, plus a hash table mapping page IDs to frames. Each frame carries:

| Field | Purpose |
| --- | --- |
| **Pin count** | How many threads are using the page right now; a pinned page can't be evicted |
| **Dirty bit** | Set when the page was modified; it must be written back before its frame is reused |
| Recency data | Feeds the eviction policy |

A request for page 42:

1. Look up page 42 in the hash table. **Hit:** pin the frame and use it.
2. **Miss:** pick a victim frame whose pin count is 0. If its dirty bit is set, write it to disk first.
3. Read page 42 into the frame, update the hash table, pin it, use it.
4. When done, unpin it.

### Sequential Flooding

Which unpinned frame should be evicted? Plain **LRU** (least recently used) has a fatal weakness. A pool of 4 frames holds the hot pages A, B, C, D that every query uses. Then one analytics query scans a large table once:

| Access | Frames after | Evicted |
| --- | --- | --- |
| (start) | A B C D | — |
| Scan page S1 | B C D S1 | A |
| Scan page S2 | C D S1 S2 | B |
| Scan page S3 | D S1 S2 S3 | C |
| Scan page S4 | S1 S2 S3 S4 | D |
| Next normal query reads A | miss | — |

The scan touched each page exactly once and will never read them again, yet it evicted the entire hot set. Every normal query now misses until the hot pages are reloaded. This is **sequential flooding**.

Three remedies, often combined:

- **LRU-K** ranks pages by their *k*-th most recent access (usually *k* = 2). A page touched once has no second access, so it ranks as cold and is evicted first, while A–D, touched constantly, survive.
- **A scan ring buffer**: large sequential scans get a small private ring of frames that they recycle, so they can't push anything else out. PostgreSQL does this for big sequential scans.
- **The clock algorithm** replaces LRU's ordered list, which needs a global lock on every access. Each frame has a reference bit set on access; a "hand" sweeps the frames, clearing set bits and evicting the first frame whose bit is already clear. It approximates LRU with no list to maintain.

### Why Not Just Use the OS Page Cache?

The operating system already caches file pages. Databases with their own pool often open files with `O_DIRECT` to bypass it, for two reasons: they know access patterns the OS can't see (a scan vs. an index lookup), and crash recovery requires controlling exactly **when** each dirty page reaches disk relative to the log. The OS flushes whenever it likes.

---

## 4. B+ Trees

A **B+ tree** is the B-tree variant databases use for indexes. Each node is one page.

- **Internal nodes** hold only separator keys and child pointers.
- **Leaves** hold all the keys with their values (or row identifiers), and each leaf links to the next, so a range scan walks along the leaf level.

```mermaid
flowchart TB
    R["Root: 40 | 80"] --> A["25"]
    R --> B["70"]
    R --> C["90"]
    A --> L1["Leaf: 1..24"]
    A --> L2["Leaf: 25..39"]
    B --> L3["Leaf: 40..69"]
    B --> L4["Leaf: 70..79"]
    C --> L5["Leaf: 80..89"]
    C --> L6["Leaf: 90..99"]
    L1 -.-> L2 -.-> L3 -.-> L4 -.-> L5 -.-> L6
```

Keeping values out of internal nodes is what makes the tree shallow: an internal node's whole page goes to separators and pointers, so it has as many children as possible.

### Fanout and Height

With 16 KB pages and entries of an 8-byte key plus an 8-byte child pointer:

$$\text{fanout} \approx \frac{16{,}384 \text{ B}}{16 \text{ B}} \approx 1{,}000$$

| Levels | Keys reachable |
| --- | --- |
| 1 | $10^3$ |
| 2 | $10^6$ |
| 3 | $10^9$ |
| 4 | $10^{12}$ |

A billion keys in three levels. Real fanout is lower once headers, longer keys, and half-full nodes are counted: with fanout 500, three levels hold $500^3 = 125$ million keys and four hold 62.5 billion. Either way, the root and second level are small and hot, so they stay in the buffer pool, and a lookup costs one or two actual disk reads.

### Operations

| Operation | Mechanism |
| --- | --- |
| Lookup | Walk from the root to a leaf, binary-searching keys within each node |
| Range scan | Find the first key, then follow leaf links |
| Insert | Add to the correct leaf; if it overflows, **split** it |
| Delete | Remove from the leaf; if it falls below half full, borrow from a sibling or **merge** with it |

### A Leaf Split, Traced

Leaves hold at most 4 keys. A leaf holds `[10, 20, 30, 40]` under a parent `[... 50 ...]`, and 25 is inserted:

| Step | Left leaf | Right leaf | Parent |
| --- | --- | --- | --- |
| Before | `10 20 30 40` | — | `... 50 ...` |
| Insert 25: overflow (5 keys) | `10 20 25 30 40` | — | `... 50 ...` |
| Split in half | `10 20` | `25 30 40` | `... 50 ...` |
| Push separator up | `10 20` | `25 30 40` | `... 25 50 ...` |

If the parent overflows in turn, it splits and pushes a separator to *its* parent. Only a split of the root adds a level, which is why every leaf is always at the same depth. Deletes run the same process in reverse: a leaf below half full borrows a key from a sibling or merges with it, and the parent loses a separator, which may cascade upward.

---

## 5. Key Choice Decides Insert Speed

Where new keys land in the tree decides how many pages each insert touches:

| Key | Where inserts land | Effect |
| --- | --- | --- |
| Auto-increment ID or timestamp | Always the rightmost leaf | Splits are cheap and leave full pages (engines optimize this as right-only appends); the working set is one hot path, so it stays cached. Under high concurrency, every insert contends on that one leaf |
| Random UUIDv4 | Uniformly across all leaves | Each insert touches a different, likely cold page; splits leave pages half empty; the working set is the whole index, which outgrows the buffer pool, so inserts become random disk reads |
| UUIDv7 | Near the right edge (time-ordered prefix, random suffix) | The locality of increasing keys, while still unique across machines without coordination |

Switching a large table's primary key from auto-increment to UUIDv4 can cut insert throughput severalfold once the index no longer fits in memory. UUIDv7 keeps the "generate anywhere" property and gets the locality back.

---

## 6. The Engine, Assembled

```mermaid
flowchart TB
    q["Query: find key 63"] --> bp{"Buffer pool: page in a frame?"}
    bp -- "hit" --> pin["Pin frame"]
    bp -- "miss" --> evict["Evict an unpinned frame: clock / LRU-K; write back if dirty"]
    evict --> read["Read page from disk into frame"] --> pin
    pin --> node["B+ tree node: binary search separators"]
    node -->|"child pointer"| bp
    node -->|"leaf reached"| slot["Leaf entry: (page, slot) of the row"]
    slot --> heap["Data page: slot array gives current offset"]
```

The B+ tree keeps every key within three or four page reads, the buffer pool keeps the top of every tree in memory, and the slot array lets rows move inside a page without any index noticing. Each layer adds one level of indirection, and each indirection is what makes the layer above it cheap.

---

## Further Reading

- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 2 ("Ubiquitous B-Trees": separator keys, lookup, splits, merges), chapter 3 ("Slotted Pages," "Cell Layout," "Managing Variable-Size Data"), chapter 4 ("Right-Only Appends"), chapter 5 ("Buffer Management": eviction, page replacement, LRU-K, CLOCK).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 4, "B-Trees" and "Comparing B-Trees and LSM-Trees."
- [CMU 15-445 lecture notes](https://15445.courses.cs.cmu.edu/): database storage, buffer pools, B+ tree indexes.

---

## Q&A

<!-- id: db-page-size p1 -->
<details>
<summary>What fixed disk page sizes do PostgreSQL and MySQL InnoDB use?</summary>

8 KB in PostgreSQL and 16 KB in InnoDB.
</details>

<!-- id: db-page-slotted p1 -->
<details>
<summary>Why can a slotted page compact rows internally without updating any index?</summary>

Indexes store `(page, slot)` IDs, and the slot array remaps moved offsets.
</details>

<!-- id: db-bp-pin-count p1 -->
<details>
<summary>What prevents the buffer pool from evicting a page currently read by a query?</summary>

A nonzero pin count on its frame.
</details>

<!-- id: db-bp-dirty-bit p1 -->
<details>
<summary>What must the buffer pool do before evicting a frame whose dirty bit is set?</summary>

Flush the modified page back to disk.
</details>

<!-- id: db-bp-seq-flooding p1 -->
<details>
<summary>How does a single full table scan wreck a plain-LRU buffer pool?</summary>

Sequential flooding: touching every page once evicts the entire hot working set.
</details>

<!-- id: db-bp-clock p1 -->
<details>
<summary>Why do database buffer pools use the clock algorithm instead of plain LRU?</summary>

It approximates recency without LRU's global list lock under concurrency.
</details>

<!-- id: db-bp-lru-k p2 -->
<details>
<summary>How does LRU-K keep one-time table scans from evicting hot pages?</summary>

It ranks pages by their k-th most recent access, so single touches stay cold.
</details>

<!-- id: db-bp-scan-ring p2 -->
<details>
<summary>How does PostgreSQL stop a huge sequential scan from flushing the shared buffer pool?</summary>

The scan recycles a small private ring buffer of frames.
</details>

<!-- id: db-bp-own-cache -->
<details>
<summary>Why do databases bypass the OS page cache (<code>O_DIRECT</code>) with their own buffer pool?</summary>

They know query access patterns and must control dirty-page flush order for recovery.
</details>

<!-- id: db-btree-bplus -->
<details>
<summary>How does a B+ tree improve fanout and range scans over a plain B-tree?</summary>

Values live only in linked leaves, leaving internal nodes pure separator keys.
</details>

<!-- id: db-btree-fanout-16k -->
<details>
<summary>16 KB pages, 8 B key + 8 B pointer per entry: fanout, and levels for a billion keys?</summary>

Fanout ≈ 1,000, so three levels reach 10^9 keys.
</details>

<!-- id: db-btree-height p1 -->
<details>
<summary>How many keys does a B+ tree with fanout 500 index in 3 vs. 4 levels?</summary>

125 million in 3 levels (500³) and 62.5 billion in 4.
</details>

<!-- id: db-btree-split -->
<details>
<summary>What happens when an insert overflows a B+ tree leaf?</summary>

It splits into two half-full leaves, pushing a separator key upward; only root splits add height.
</details>

<!-- id: db-btree-merge p1 -->
<details>
<summary>How does a B+ tree handle a leaf that drops below half full after deletion?</summary>

It borrows keys from a sibling or merges with it, cascading upward.
</details>

<!-- id: db-btree-uuid -->
<details>
<summary>Why does switching a B+ tree primary key from auto-increment to UUIDv4 crater insert throughput?</summary>

Random keys hit cold pages, cause half-full splits, and thrash the buffer pool.
</details>

<!-- id: db-btree-hot-page p1 -->
<details>
<summary>What bottleneck appears under high concurrency with monotonically increasing B+ tree keys?</summary>

Every insert contends on the single rightmost hot leaf page.
</details>

<!-- id: db-btree-uuidv7 p1 -->
<details>
<summary>Why does UUIDv7 outperform UUIDv4 as a B+ tree primary key?</summary>

Time-ordered prefixes preserve right-append locality while staying globally unique across machines.
</details>

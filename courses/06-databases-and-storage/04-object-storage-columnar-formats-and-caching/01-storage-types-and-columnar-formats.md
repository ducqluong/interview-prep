# Storage Types, Columnar Formats, and Specialized Indexes

Not every workload fits a transactional B-tree or LSM database. Large files live in object stores, analytical queries scan billions of rows in columnar files, and text and semantic search need indexes shaped around their questions. This lesson starts from one analytics query that reads 50 times too much data, then builds the storage abstractions, the columnar layout that fixes the query, and the indexes behind search and retrieval.

---

## 1. Reading 50 Times Too Much

A sales table has 1 billion rows and 50 columns, about 8 bytes per value. An analyst runs:

```sql
SELECT AVG(price) FROM sales WHERE sale_date >= '2026-11-01';
```

| Layout | Bytes read |
| --- | --- |
| Row-oriented: every row's 50 values stored together | All 400 GB: each `price` is surrounded by 49 values the query doesn't need |
| Column-oriented: each column stored separately | The `price` and `sale_date` columns: 16 GB before compression |
| Columnar + compression + skipping old date ranges | A few GB, or less |

Same query, same data, two orders of magnitude apart. The layout of bytes on storage decides the cost. Before the layout, though, comes the question of where the files themselves live.

---

## 2. Block, File, and Object Storage

| Abstraction | Unit addressed | Mutability | Interface | Example |
| --- | --- | --- | --- | --- |
| **Block** storage | Fixed-size blocks (4 KB) | Random in-place overwrites | A disk device mounted by one OS (NVMe, iSCSI) | Local NVMe, AWS EBS |
| **File** storage | Directories and files | Random read and write, locks | Syscalls (`open`, `read`, `write`), or NFS/SMB over a network | ext4, XFS, AWS EFS |
| **Object** storage | Whole immutable blobs, keyed by a string (`bucket/key`) | Write a whole object; an overwrite replaces it entirely | HTTP: `PUT`, `GET` (including byte-range `GET`), `DELETE` | Amazon S3, GCS, MinIO |

Object storage drops directories, file locks, and partial overwrites. In the key `logs/2026/11/part-0.parquet`, the slashes are just characters in one flat string; "listing a directory" is really a prefix query. Giving up mutability is what lets S3 erasure-code each object across several availability zones for eleven nines of durability, at a fraction of block storage's price per gigabyte. The cost is latency: tens of milliseconds to the first byte, versus microseconds for local NVMe.

Two properties matter for building systems on it:

- **Strong read-after-write consistency.** Since late 2020, S3 returns the new data to any `GET` issued after a `PUT`, overwrite, or `DELETE` succeeds. There is no window of stale reads.
- **Conditional writes.** A `PUT` with `If-None-Match: *` succeeds only if the key doesn't exist yet; `If-Match: <ETag>` succeeds only if the object is unchanged since you read it. That is a compare-and-swap on one object, with no lock service, and it is how table formats commit new versions on S3.

Large uploads use **multipart upload**: the object is sent as independent parts (in parallel, each retried on its own), then a final call assembles them into one object atomically.

---

## 3. Row vs. Column Layout

```mermaid
flowchart TB
    subgraph row["Row-oriented: one row's values contiguous"]
        direction LR
        r1["id=1 | date=11-01 | price=50"] --- r2["id=2 | date=11-02 | price=80"] --- r3["id=3 | date=11-02 | price=20"]
    end
    subgraph col["Column-oriented: one column's values contiguous"]
        direction LR
        c1["id: 1, 2, 3"] --- c2["date: 11-01, 11-02, 11-02"] --- c3["price: 50, 80, 20"]
    end
```

A **row store** suits transactional work (OLTP): fetch or update one whole order at a time, and all its fields sit in one page. A **column store** suits analytics (OLAP): aggregate one or two columns across billions of rows, reading only those columns. Columns also compress far better, because adjacent values have the same type and often repeat.

---

## 4. Parquet

**Apache Parquet** is the standard columnar file format for data on object storage.

```mermaid
flowchart TB
    file["Parquet file"] --> rg1["Row group 1: rows 1..N"]
    file --> rg2["Row group 2: rows N+1..2N"]
    file --> footer["Footer: schema + per row group, per column min/max statistics"]
    rg1 --> cc1["Column chunk: sale_date"]
    rg1 --> cc2["Column chunk: price"]
    cc2 --> p1["Compressed pages"]
```

A file is split into **row groups** (typically 128–512 MB of rows each). Within a row group, each column is a **column chunk** of compressed **pages**. The **footer** holds the schema and, for every row group and column, the minimum and maximum value: **zone maps**.

### Reading Only What Matters

A reader fetches the footer first, then:

- **Predicate pushdown** uses the min/max statistics to skip row groups that can't match the `WHERE` clause.
- **Projection pushdown** fetches only the needed column chunks, each with an HTTP range `GET`.

For the opening query on a file with four row groups:

| Row group | `sale_date` min | `sale_date` max | Can match `>= 2026-11-01`? | Fetched |
| --- | --- | --- | --- | --- |
| 1 | 2026-08-01 | 2026-08-31 | No: max is before Nov 1 | Nothing |
| 2 | 2026-09-01 | 2026-09-30 | No | Nothing |
| 3 | 2026-10-01 | 2026-10-31 | No | Nothing |
| 4 | 2026-11-01 | 2026-11-29 | Yes | `sale_date` and `price` chunks only |

One row group of four, and two columns of fifty: the query reads about 1% of the file. Zone maps work best when data is sorted or clustered by the filtered column, as time-ordered data naturally is.

### Compression That Fits Columns

A `country` column for six consecutive rows: `US, US, US, DE, DE, US`.

| Encoding | Stored as |
| --- | --- |
| Raw strings | `"US" "US" "US" "DE" "DE" "US"` |
| **Dictionary encoding** | Dictionary `{0: US, 1: DE}`, values `0 0 0 1 1 0` |
| Dictionary + **run-length encoding** | `(0 × 3) (1 × 2) (0 × 1)` |

A column of a billion country codes with a few hundred distinct values shrinks to small integers in long runs, and the decoding loops are simple enough to run with SIMD instructions.

### Tables on Top of Immutable Files

Parquet files can't be modified, and a "table" is many of them. **Table formats** such as Apache Iceberg and Delta Lake keep a versioned **manifest**: a metadata file listing exactly which Parquet files make up the table at each version. A write creates new Parquet files, writes a new manifest, and atomically swaps the table's "current manifest" pointer, using a conditional write or a catalog's compare-and-swap. Readers see one version or the next, never a mix, which gives ACID commits, schema evolution, and time-travel queries on plain object storage: the **lakehouse**.

---

## 5. Picking an Engine Family

| Workload | Engine family | Core structure | Pick it when |
| --- | --- | --- | --- |
| Transactional structured data | Relational (PostgreSQL, MySQL) | B+ tree + MVCC | Joins, constraints, multi-row ACID |
| High-QPS lookups by key | Key-value (Redis, DynamoDB, RocksDB) | Hash table, B-tree, or LSM | Predictable single-key access, low latency |
| Huge write-heavy per-entity series | Wide-column (Bigtable, Cassandra) | Partitioned LSM keyed by `(partition_key, clustering_key)` | High write throughput, range scans within one device or user |
| Variable, nested records | Document (MongoDB) | B-tree over JSON/BSON documents | Self-contained aggregates read and written together |
| Full-text search | Search (Elasticsearch, Lucene) | Inverted index | Tokenized text queries, ranking, faceting |
| Semantic similarity | Vector index (pgvector, Milvus, FAISS) | Approximate nearest-neighbor index | Top-k nearest embeddings for retrieval and recommendations |

### Inverted Indexes

Full-text search inverts the document → words relationship. Index three documents:

| Doc | Text |
| --- | --- |
| 1 | red apple |
| 2 | green apple |
| 3 | red car |

| Term | Posting list (sorted document IDs) |
| --- | --- |
| `apple` | 1, 2 |
| `car` | 3 |
| `green` | 2 |
| `red` | 1, 3 |

`red AND apple` intersects two sorted lists: {1, 3} ∩ {1, 2} = {1}. Posting lists for common terms run to millions of IDs and are stored compressed, often as Roaring bitmaps. Results are then ranked, typically with **BM25**, which scores a document higher when it contains a query term often relative to its length and when that term is rare across the whole collection.

### Vector Indexes

Retrieval for RAG embeds each document as a vector of, say, 1,536 numbers, then finds the vectors closest to the query's embedding. Exact search compares the query against every vector, $O(n)$ for millions of vectors per query. **Approximate nearest-neighbor** (ANN) indexes give up a little recall (occasionally missing a true top-k result) for millisecond queries:

| Index | Structure | Trade-off |
| --- | --- | --- |
| **HNSW** | A multi-layer proximity graph; search starts on a sparse top layer and greedily descends to denser layers, like a skip list in vector space | Very fast, high recall; the whole graph lives in RAM |
| **IVF** (inverted file) | Cluster vectors around $k$ centroids; at query time, scan only the few nearest clusters | Much less RAM, disk-friendly, often combined with product quantization (IVF-PQ) to compress vectors; slower and lower recall at equal effort |

---

## 6. The Storage Map

```mermaid
flowchart LR
    oltp["OLTP rows: B+ tree or LSM on block storage"] -->|"CDC / batch export"| lake["Parquet files on S3"]
    lake --> manifest["Iceberg / Delta manifest: ACID versions"]
    manifest --> olap["Query engines: zone maps, column projection"]
    docs["Documents"] --> inv["Inverted index: term → posting list, BM25"]
    docs --> emb["Embeddings"] --> ann["ANN index: HNSW or IVF"]
```

The same data often lives in several of these at once: rows for transactions, columns for analytics, an inverted index for keyword search, and vectors for semantic retrieval. Each layout answers one shape of question cheaply by refusing to be good at the others.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 4, "Data Storage for Analytics" (cloud data warehouses, column-oriented storage) and "Multidimensional and Full-Text Indexes" (full-text search, vector embeddings); chapter 11, "Object Stores."
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 1, "Column- Versus Row-Oriented DBMS."
- [Apache Parquet: file format](https://parquet.apache.org/docs/file-format/).
- [Amazon S3: strong consistency](https://aws.amazon.com/s3/consistency/).
- Malkov and Yashunin, ["Efficient and Robust Approximate Nearest Neighbor Search Using Hierarchical Navigable Small World Graphs"](https://arxiv.org/abs/1603.09320).

---

## Q&A

<!-- id: db-obj-three-types -->
<details>
<summary>Block vs. file vs. object storage: which forbids in-place partial overwrites?</summary>

Object storage (S3), which replaces the entire immutable blob on overwrite.
</details>

<!-- id: db-obj-flat-namespace p1 -->
<details>
<summary>In Amazon S3, what are the slashes in <code>logs/2026/11/part-0.parquet</code>?</summary>

Cosmetic characters in a flat string key, not POSIX directories.
</details>

<!-- id: db-obj-tradeoff p1 -->
<details>
<summary>What does S3 gain by dropping POSIX mutability and accepting tens-of-ms latency?</summary>

Cross-AZ erasure-coded 11-nines durability at a fraction of block-storage cost.
</details>

<!-- id: db-obj-s3-consistency p1 -->
<details>
<summary>What consistency does modern Amazon S3 guarantee for new <code>PUT</code>s, overwrites, and deletes?</summary>

Strong read-after-write consistency immediately after any write or delete.
</details>

<!-- id: db-obj-s3-cas p2 -->
<details>
<summary>How do lakehouses perform lock-free compare-and-swap on a single S3 object?</summary>

Conditional writes using `If-None-Match` or `If-Match` on the object's `ETag`.
</details>

<!-- id: db-obj-multipart p1 -->
<details>
<summary>How does S3 multipart upload handle a 50 GB object?</summary>

Parts upload independently and in parallel; a final call assembles them atomically.
</details>

<!-- id: db-col-row-vs-col -->
<details>
<summary>Why is summing one column across a billion rows far faster in a column store?</summary>

It reads only that column's contiguous blocks, skipping unused columns on disk.
</details>

<!-- id: db-col-parquet-layout p2 -->
<details>
<summary>What is the physical hierarchy inside an Apache Parquet file?</summary>

Row groups (128–512 MB) split into column chunks and compressed pages, plus a footer.
</details>

<!-- id: db-col-parquet-pushdown p1 -->
<details>
<summary>How does Parquet predicate pushdown skip data on S3 without scanning it?</summary>

Uses footer min/max stats (zone maps) to skip row groups that can't match `WHERE`.
</details>

<!-- id: db-col-parquet-projection p1 -->
<details>
<summary>How does Parquet projection pushdown avoid downloading unused columns from S3?</summary>

Reads the footer first, then issues HTTP range `GET`s for only needed column chunks.
</details>

<!-- id: db-col-compression p1 -->
<details>
<summary>Which two encodings make columnar files compress far better than row files?</summary>

Dictionary encoding for repeated strings and run-length encoding (RLE) for repeated runs.
</details>

<!-- id: db-col-lakehouse p2 -->
<details>
<summary>How do Apache Iceberg and Delta Lake achieve ACID commits on immutable Parquet files?</summary>

They write new Parquet files and atomically swap a versioned metadata manifest pointer.
</details>

<!-- id: db-eng-wide-column p1 -->
<details>
<summary>Which storage engine family fits write-heavy time-series data queried by per-device ranges?</summary>

Wide-column partitioned LSM stores (Bigtable, Cassandra) keyed by `(partition_key, clustering_key)`.
</details>

<!-- id: db-eng-document p1 -->
<details>
<summary>When is a document store (MongoDB) a better fit than normalized relational tables?</summary>

Variable nested schemas forming self-contained aggregates read and written together.
</details>

<!-- id: db-idx-inverted p1 -->
<details>
<summary>What does a full-text search engine's inverted index map?</summary>

Each normalized token to a sorted document-ID posting list (often Roaring bitmaps).
</details>

<!-- id: db-idx-vector-exact -->
<details>
<summary>Why use Approximate Nearest Neighbor (ANN) instead of exact vector search at scale?</summary>

Exact search over millions of high-dimensional vectors is O(n); ANN trades tiny recall for milliseconds.
</details>

<!-- id: db-idx-vector-ann p2 -->
<details>
<summary>HNSW vs. IVF vector indexes: what is the core RAM-vs-speed trade-off?</summary>

HNSW (proximity graph) gives faster queries at high RAM; IVF (cluster buckets) uses less RAM.
</details>

# Sharding, Rebalancing, and Hot Keys

When data or write traffic outgrows one machine, the dataset is split so each machine owns part of it. That split, **partitioning** or **sharding**, scales storage and writes roughly linearly, right up until one key gets more traffic than a whole machine can serve, a query has to visit every shard, or adding a machine forces most of the data to move. This lesson builds the partitioning schemes, rebalancing, routing, and secondary indexes, and fixes the hot key that hashing can't.

---

## 1. One Shard Takes 40% of the Writes

A social network stores posts in 16 shards, choosing each post's shard by hashing its author's user ID. Traffic should be about 6% per shard. Then one celebrity with 80 million followers starts a live event, posting and receiving reactions on a single post every second:

| Shard | Share of writes |
| --- | --- |
| 1–6, 8–16 | ~4% each |
| 7 (holds the celebrity's posts) | **40%** |

Shard 7 saturates its disk and CPU, and every other user whose data happens to live on shard 7 sees timeouts. Adding shards doesn't help: all writes to one key still hash to one place. To fix it, start with how keys get assigned to shards at all.

---

## 2. Scaling Up, Scaling Out, and Splitting Data

- **Vertical scaling** (scale up): a bigger machine with more cores, RAM, and NVMe. Simple, with no network hops, but capped by the largest machine you can buy, and still one failure domain.
- **Horizontal scaling** (scale out): spread the work across many machines.

Horizontal scaling uses two different mechanisms, almost always together:

| | Replication | Partitioning (sharding) |
| --- | --- | --- |
| Copies | The **same** data to several nodes | **Different** records to different nodes |
| Scales | Durability and read throughput | Storage capacity and write throughput |

Each shard is then replicated onto 3–5 nodes for fault tolerance.

---

## 3. Assigning Keys to Shards

| Scheme | How it assigns keys | Strength | Weakness |
| --- | --- | --- | --- |
| **Key range** | Contiguous sorted ranges: `a–f`, `g–m`, ... | Range scans read one shard: `WHERE ts BETWEEN t1 AND t2` | Sequential keys (timestamps, auto-increment IDs) all land on the newest range: a hot tail |
| **Hash** | `hash(key)` picks the shard | Spreads keys evenly, breaking sequential hot spots | Destroys key order: a range query must ask every shard |
| **Compound key** | Hash the first column (the **partition key**), sort by the rest (the **clustering key**) | Even spread across users, and a fast time-range scan within one user: `(user_id, ts)` | One huge `user_id` is still one shard |

A sensor fleet writing `(timestamp, reading)` with range partitioning sends every write to the shard owning "now," while the other shards sit idle. Hashing by `sensor_id` and clustering by timestamp spreads the writes across all shards and keeps "readings for sensor 42 last hour" a single-shard scan.

---

## 4. Rebalancing

Shards must move when nodes join or leave. The naive scheme, `hash(key) mod N`, is the worst choice: going from $N$ to $N + 1$ nodes changes the result for about $N/(N+1)$ of all keys. Growing from 10 to 11 nodes moves 91% of the data to serve 10% more capacity.

Three schemes keep movement close to the minimum:

**A fixed number of logical partitions.** Create far more partitions than nodes up front, say 1,000 partitions on 10 nodes, 100 each. A key always maps to the same partition; only the partition-to-node assignment changes. Adding an 11th node means each existing node hands over about 9 whole partitions, about 91 partitions in all, copied as files without rehashing any key. Elasticsearch, Riak, and Kafka's per-topic partitions work this way. The catch is choosing the partition count well, since it's hard to change later.

**Dynamic splitting.** Start with a few key-range partitions and split any partition that grows past a size threshold, say 10 GB, into two halves; merge partitions that shrink. The number of partitions tracks the data. HBase, Bigtable, and CockroachDB do this.

**Consistent hashing with virtual nodes.** Place nodes on a hash ring; each key belongs to the first node clockwise from its hash. Adding a node takes over only the keys between it and its predecessor, about $1/N$ of the data. Placing each physical node at 100–200 points on the ring (**virtual nodes**) evens out the share each one owns and spreads a departing node's load across many survivors instead of one neighbor.

---

## 5. Request Routing

A client wants key `k`. Which node owns it?

| Pattern | How | Trade-off |
| --- | --- | --- |
| **Smart client** | The client caches the partition map, updated from ZooKeeper or etcd, and sends requests straight to the owner | One hop, lowest latency; heavier client libraries |
| **Routing tier** | A stateless proxy holds the map and forwards requests (MongoDB's `mongos`) | Simple clients; one extra hop |
| **Any-node forwarding** | The client talks to any node, which forwards to the owner (Cassandra's coordinator role) | No special component; often an extra hop inside the cluster |

All three need an authoritative, up-to-date partition map, which is why it usually lives in a consensus-backed coordination service.

---

## 6. Hot Keys

Hashing evens out **different** keys. It can't split traffic to **one** key: every request for the celebrity's post hashes to shard 7.

### Read-Hot Keys

For heavy reads, put a cache tier or extra read replicas in front of the hot partition. Most of the celebrity's 40% is people *reading* reactions, which a cache absorbs.

### Write-Hot Keys: Salting

Writes can't be cached away. Instead, **salt** the key: split one logical key into $K$ physical keys by appending a suffix.

A payments platform credits a single platform-fee account on every purchase, 5,000 times per second. Every credit locks the same row, so they serialize:

| Design | Write path | Read path |
| --- | --- | --- |
| One account `fee` | Every credit locks `fee`: 5,000 lock waits per second on one row | Read one row |
| Salted, $K = 32$ | Credit `fee_r`, with `r` random in 0–31: each sub-account sees ~156 writes per second, on up to 32 shards | Sum `fee_0` … `fee_31`, usually on a schedule or via a materialized total |

Salting trades a cheap write for an expensive read, so it is applied only to keys known to be hot; ordinary keys keep their single-shard reads. A system can detect hot keys from per-key traffic counts and salt them on demand.

---

## 7. Secondary Indexes

Finding records by something other than the partition key, such as all cars with `color = 'red'`, needs a secondary index, and on a sharded store there are two ways to partition it:

| Index type | Where index entries live | Writing one car | Querying `color = 'red'` |
| --- | --- | --- | --- |
| **Local** (document-partitioned) | Each shard indexes only its own records | Updates one shard's index, locally | **Scatter-gather**: ask every shard, merge results |
| **Global** (term-partitioned) | The index is itself partitioned by indexed value: all `red` entries on one shard | May update index shards other than the record's shard, often asynchronously | Ask one index shard |

Local indexes make writes cheap and reads expensive; global indexes the reverse, and a global index updated asynchronously can briefly miss recent writes. Scatter-gather also inherits the slowest shard's latency on every query.

---

## 8. The Whole Map

```mermaid
flowchart LR
    client["Client"] --> route["Routing: smart client, proxy, or any node"]
    route --> pmap["Partition map in etcd / ZooKeeper"]
    route --> s1["Shard 1: replicated x3"]
    route --> s2["Shard 2: replicated x3"]
    route --> s3["Shard 3: replicated x3"]
    hot["Hot key fee"] -.->|"salt into fee_0..fee_31"| s1
    hot -.-> s2
    hot -.-> s3
    idx["Global index: color = red"] --> s2
```

Partitioning works by giving every key exactly one home. That makes writes scale, and it makes three things expensive: moving homes (rebalancing), questions that span homes (range scans on hashed keys, scatter-gather indexes), and keys too popular for any single home (salting).

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 7 ("Sharding of Key-Value Data," "Skewed Workloads and Relieving Hot Spots," "Operations: Automatic Versus Manual Rebalancing," "Request Routing," "Sharding and Secondary Indexes").
- Karger et al., ["Consistent Hashing and Random Trees"](https://www.cs.princeton.edu/courses/archive/fall09/cos518/papers/chash.pdf), STOC 1997.
- [Amazon DynamoDB: designing partition keys and write sharding](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html).

---

## Q&A

<!-- id: ds-part-vertical-vs-horizontal p1 -->
<details>
<summary>Vertical vs. horizontal scaling: what ceilings does vertical scaling hit?</summary>

Single-machine hardware limits and a single failure domain.
</details>

<!-- id: ds-part-vs-repl -->
<details>
<summary>Partitioning (sharding) vs. replication: what does each scale?</summary>

Replication copies identical data for durability and reads; partitioning splits distinct records for storage and writes.
</details>

<!-- id: ds-part-range-vs-hash -->
<details>
<summary>Range partitioning vs. hash partitioning: what is the core trade-off?</summary>

Range enables fast range scans but hotspots sequential keys; hash spreads writes but breaks range order.
</details>

<!-- id: ds-part-compound-key -->
<details>
<summary>How does a compound key <code>(user_id, timestamp)</code> avoid hotspots while keeping time scans fast?</summary>

Hashes `user_id` evenly across partitions and sorts by `timestamp` inside each partition.
</details>

<!-- id: ds-part-mod-n-flaw -->
<details>
<summary>Why does <code>hash(key) mod N</code> fail badly when adding one node to an N-node cluster?</summary>

Remaps roughly `(N - 1)/N` of all keys, triggering massive unnecessary data movement.
</details>

<!-- id: ds-part-fixed-partitions p1 -->
<details>
<summary>How does pre-creating far more logical partitions than physical nodes simplify rebalancing?</summary>

Whole partition files move to new nodes without rehashing keys or changing key-to-partition mappings.
</details>

<!-- id: ds-part-dynamic-split p1 -->
<details>
<summary>How do range-partitioned stores like HBase and CockroachDB rebalance growing shards?</summary>

Split shards past a size threshold (10 GB by default in HBase) and merge tiny ones.
</details>

<!-- id: ds-part-consistent-vnodes -->
<details>
<summary>Why does consistent hashing place each physical node at 100–200 virtual nodes on the ring?</summary>

Balances load smoothly across nodes while moving only `1/N` of keys on membership changes.
</details>

<!-- id: ds-part-routing-tiers p1 -->
<details>
<summary>What are the three request-routing patterns for locating a key's owning shard?</summary>

Smart client caching metadata, stateless routing proxy, or any-node gossip forwarding.
</details>

<!-- id: ds-part-hot-key-read -->
<details>
<summary>How do you absorb extreme read traffic to a single hot key on a hash-partitioned store?</summary>

Place a caching tier or local read replicas in front of the hot partition.
</details>

<!-- id: ds-part-hot-key-salt -->
<details>
<summary>Hashing didn't stop one celebrity key from melting a shard—how do you spread its writes?</summary>

Salt the key with random suffix `0..K-1` on write, then scatter-gather all K keys on read.
</details>

<!-- id: des-case-pay-hot-account p1 -->
<details>
<summary>How do you scale a hot platform-fee account receiving 5,000 TPS without lock contention?</summary>

Shard into K sub-accounts (`fee_0..31`), credit one randomly per write, and sum asynchronously.
</details>

<!-- id: ds-part-local-vs-global-idx p1 -->
<details>
<summary>Local vs. global secondary indexes on a sharded database?</summary>

Local gives single-shard writes and scatter-gather reads; global gives single-shard reads and cross-shard writes.
</details>

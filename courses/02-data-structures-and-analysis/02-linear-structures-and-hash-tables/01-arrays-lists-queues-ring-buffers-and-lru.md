# Arrays, Lists, Queues, Ring Buffers, and LRU Caches

Every linear data structure is built from one of two physical layouts: **contiguous memory** (one flat array, indexed by arithmetic) or **linked nodes** (separate allocations connected by pointers). Real systems structures—like ring buffers and LRU caches—combine these primitives to get $O(1)$ operations with predictable cache behavior.

---

## 1. Contiguous Arrays and Cache Lines

Suppose you sum 10 million 4-byte `int`s stored in a `std::vector<int>` vs. a `std::list<int>`. Both loops execute $10^7$ additions—both are $\Theta(n)$—yet the `vector` finishes 10–30× faster.

Why? Look at the bytes in RAM:

- **Contiguous array:** Element `i` sits at exact address `base + i * sizeof(T)`—one multiply and one add, $O(1)$ random access.
- **64-byte cache lines:** CPUs never fetch 4 bytes at a time from RAM; they fetch a **64-byte cache line** (16 consecutive `int`s at once!). Reading `a[0]` pulls `a[0..15]` into L1 cache, and the hardware prefetcher detects the sequential walk and fetches the next cache line before your loop reaches it.
- **Static vs. dynamic arrays:** A static array (`std::array<int, 100>`) has a compile-time fixed length. A dynamic array (`std::vector<int>`) tracks `size` (live elements) separately from `capacity` (allocated slots); inserting or deleting in the middle shifts every later element ($O(n)$), while pushing to the back reallocates only when `size == capacity` (amortized $O(1)$).

---

## 2. Linked Lists, Sentinels, and Skip Lists

A linked list allocates each element as its own node carrying pointers to neighbors:

```cpp
struct Node {
    int val;
    Node* prev;
    Node* next;
};
```

### Unlinking a Node in $O(1)$ vs. $O(n)$

Suppose you already hold `Node* x` pointing to a node sitting between `A` and `B`:

```mermaid
flowchart LR
    subgraph before["Before unlinking X"]
        direction LR
        a1["A"] <--> x1["X"] <--> b1["B"]
    end
    subgraph after["After: x->prev->next = x->next; x->next->prev = x->prev;"]
        direction LR
        a2["A"] <--> b2["B"]
        x2["X (detached)"]
    end
```

- **Doubly linked list:** `x->prev` gives `A` immediately, so unlinking `x` is two pointer assignments—$O(1)$!
- **Singly linked list:** There is no `prev` pointer, so finding `A` to rewrite `A->next` requires walking from `head`—$O(n)$.
- **Sentinel (dummy) head and tail nodes:** Keeping permanent empty `head_` and `tail_` nodes at both ends guarantees every real node has non-null `prev` and `next`, eliminating every `if (x == head_)` / empty-list edge case.

### Array vs. Linked List

| Property | Contiguous array | Doubly linked list |
| --- | --- | --- |
| Index lookup (`a[i]`) | $O(1)$ | $O(n)$ |
| Insert / delete at known spot | $O(n)$ shift | $O(1)$ pointer rewire |
| Memory per element | Just `sizeof(T)` | `sizeof(T)` + 2 pointers (16 B) + allocator header |
| Cache behavior | Sequential, hardware-prefetched | Potential cache miss per pointer hop |
| Element addresses | Relocate on growth | Stay fixed until erased |

### Intrusive Lists and Skip Lists

- **Intrusive list:** Embeds `prev`/`next` pointers directly inside the user's struct rather than allocating a separate wrapper node—zero extra heap allocation on link/unlink (used in the Linux kernel and high-performance caches).
- **Skip list:** Stacks multiple sorted linked lists where each upper express lane holds roughly half the nodes of the level below, giving expected $O(\log n)$ search with simpler concurrent inserts than balanced trees (used in LevelDB/RocksDB memtables and Redis sorted sets).

---

## 3. Stacks, Queues, and Power-of-Two Ring Buffers

| Structure | Order | $O(1)$ operations |
| --- | --- | --- |
| **Stack** | LIFO (last in, first out) | `push`, `pop`, `top` at one end |
| **Queue** | FIFO (first in, first out) | `push` at back, `pop` at front |
| **Deque** | Both ends | `push`/`pop` at both front and back |

A stack maps trivially onto a dynamic array's back end. A FIFO queue on a plain array breaks on front pops—either shifting every remaining element ($O(n)$) or abandoning dead slots at the front forever.

### Ring Buffer (Circular Array Queue)

A **ring buffer** wraps a fixed-capacity array around onto itself. Keep two **monotonic unsigned counters**, `head` (total pops) and `tail` (total pushes), that only ever increment:

- **Live size:** `size = tail - head` (always exact—no full-vs.-empty ambiguity when `head == tail` vs. wrapped around, and unsigned modulo wraparound keeps `tail - head` exact even after counter overflow!).
- **Slot index:** When `capacity` is a **power of two**, replace slow integer division `% capacity` with one bitwise AND: `slot = counter & (capacity - 1)`.

Trace a ring buffer of `capacity = 4` (`mask = 3`):

| Operation | `head` | `tail` | `size` (`tail - head`) | Slots `[0, 1, 2, 3]` |
| --- | --- | --- | --- | --- |
| push `a`, `b`, `c` | `0` | `3` | `3` | `[a, b, c, .]` |
| pop (`a`), pop (`b`) | `2` | `3` | `1` | `[., ., c, .]` |
| push `d` (slot `3 & 3 = 3`), push `e` (slot `4 & 3 = 0`) | `2` | `5` | `3` | `[e, ., c, d]` |

---

## 4. Combining Hash Map + Doubly Linked List: The LRU Cache With TTL

Suppose you need a bounded cache supporting $O(1)$ `get(key)`, $O(1)$ `put(key, val, ttl)`, $O(1)$ `erase(key)`, and evicting the **Least Recently Used (LRU)** entry when full.

Neither structure solves this alone:
- A hash map finds `key` in $O(1)$, but has no recency order.
- A doubly linked list tracks recency order (head = MRU, tail = LRU) and moves/evicts any known node in $O(1)$, but takes $O(n)$ to find `key`.

Putting them together gives $O(1)$ for every operation:

```mermaid
flowchart LR
    subgraph map["Hash map (key → Node*)"]
        k1["k1"]
        k2["k2"]
        k3["k3"]
    end
    subgraph list["Sentinel doubly linked list (MRU → LRU)"]
        n2["k2: v2, exp"] <--> n1["k1: v1, exp"] <--> n3["k3: v3, exp"]
    end
    k1 --> n1
    k2 --> n2
    k3 --> n3
```

### The Core Bijection Invariant

Every public method must preserve one strict invariant: **a 1-to-1 bijection between map keys and list nodes, with `map.size() == list.size() <= capacity`.**

- If `put(existing_key, new_val)` appends a brand-new list node without unlinking the old one, **two** list nodes exist for one key; later evicting the stale node frees it or leaves the map pointing at dead memory (use-after-free).
- Store `key` inside each list node so evicting the tail node (`lru`) can immediately run `map.erase(lru->key)` in $O(1)$.

### Worked Trace (Capacity = 2, With Optional TTL)

| Time `t` | Operation | Map entries | Recency list (`MRU → LRU`) | Result |
| --- | --- | --- | --- | --- |
| `0` | `put("a", 1, ttl=10)` | `a→n1` | `[a:1 (exp=10)]` | Inserted |
| `2` | `put("b", 2, ttl=none)` | `a→n1, b→n2` | `[b:2, a:1 (exp=10)]` | Inserted |
| `5` | `get("a")` | `a→n1, b→n2` | `[a:1 (exp=10), b:2]` | Hit (`1`); `a` moves to MRU; **TTL stays `10`** (reads never extend TTL!) |
| `6` | `put("c", 3, ttl=none)` | `a→n1, c→n3` | `[c:3, a:1 (exp=10)]` | Over capacity → evicts LRU `b` (`map.erase("b")` + unlink `n2`) |
| `10` | `get("a")` | `c→n3` | `[c:3]` | `t (10) >= exp (10)` → expired! Unlink `n1`, `map.erase("a")`, return `nullopt` |

---

## Further Reading

- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §10.1–10.2 (arrays, stacks, queues, linked lists).
- *The Algorithm Design Manual*, 3rd edition, [local](../../../resources/books/algorithm-design-manual.pdf): §3.1–3.3 (contiguous vs. linked, stacks and queues).
- [Open Data Structures](https://opendatastructures.org/): Ch. 2 (`ArrayQueue` ring buffer), Ch. 3 (linked lists), Ch. 4 (skiplists).

---

## Q&A

<!-- id: cpp-arr-address-formula -->
<details>
<summary>Address calculation for element <code>i</code> in a contiguous array?</summary>

`base + i × sizeof(T)`—one multiply and one add, O(1).
</details>

<!-- id: cpp-arr-size-vs-capacity -->
<details>
<summary><code>std::vector::size()</code> vs. <code>capacity()</code>?</summary>

`size` is live elements; `capacity` is allocated slots (growth triggers when `size == capacity`).
</details>

<!-- id: cpp-arr-cache-lines -->
<details>
<summary>Why does summing a <code>vector&lt;int&gt;</code> beat summing a <code>list&lt;int&gt;</code> when both are O(n)?</summary>

64-byte cache lines hold 16 ints and trigger prefetching; list nodes cause per-hop cache misses.
</details>

<!-- id: cpp-arr-vs-list-tradeoff -->
<details>
<summary>Array vs. linked list: indexing vs. inserting at a known position?</summary>

Array: O(1) index, O(n) middle insert. List: O(n) search, O(1) insert at node.
</details>

<!-- id: cpp-list-unlink-steps p1 -->
<details>
<summary>Two pointer assignments to unlink node <code>x</code> from a sentinel-bounded doubly linked list?</summary>

`x->prev->next = x->next;` and `x->next->prev = x->prev;`.
</details>

<!-- id: cpp-list-singly-delete -->
<details>
<summary>Why is deleting a node given only <code>Node* x</code> O(n) in a singly linked list?</summary>

No `prev` pointer, so finding the predecessor to rewire `next` requires walking from head.
</details>

<!-- id: cpp-list-sentinel p1 -->
<details>
<summary>What do sentinel head and tail nodes eliminate in a doubly linked list?</summary>

Null checks and special cases for empty lists, first-node, and last-node updates.
</details>

<!-- id: cpp-list-intrusive p1 -->
<details>
<summary>What overhead does an intrusive linked list avoid?</summary>

Separate heap node allocations—the link pointers live inside the object itself.
</details>

<!-- id: cpp-list-skiplist p1 -->
<details>
<summary>How does a skip list achieve expected O(log n) search?</summary>

Stacks sorted lists with ~half the nodes per level (used in LevelDB/RocksDB memtables, Redis).
</details>

<!-- id: cpp-stack-vs-queue p1 -->
<details>
<summary>Stack vs. queue: removal order and active ends?</summary>

Stack is LIFO (push/pop one end); queue is FIFO (push back, pop front).
</details>

<!-- id: cpp-queue-naive-array -->
<details>
<summary>Why is a plain array a poor FIFO queue?</summary>

Front pops either shift O(n) elements or waste front slots forever (use a ring buffer).
</details>

<!-- id: cpp-ring-buffer-counters p1 -->
<details>
<summary>Why keep ring-buffer <code>head</code> and <code>tail</code> as monotonic unsigned counters?</summary>

`size = tail − head` avoids full/empty ambiguity and stays exact across unsigned wraparound.
</details>

<!-- id: cpp-ring-power-of-two p1 -->
<details>
<summary>What constraint is required to map ring-buffer counters with <code>counter &amp; (cap − 1)</code>?</summary>

`capacity` must be a power of two.
</details>

<!-- id: cpp-math-lru-invariant p1 -->
<details>
<summary>Core invariant linking an <code>LruCache</code>'s hash map and doubly linked list?</summary>

1-to-1 bijection between map keys and list nodes, with `map.size() == list.size() <= capacity`.
</details>

<!-- id: cpp-math-lru-stale-node p1 -->
<details>
<summary><code>LruCache::put</code> appends a new node for an existing key without unlinking the old one. Bug?</summary>

Two nodes exist for one key; evicting the stale node leaves the map dangling (use-after-free).
</details>

<!-- id: dsa-lru-why-doubly-linked -->
<details>
<summary>Why must an O(1) LRU cache use a doubly linked list (storing the key in each node)?</summary>

Unlinking an accessed node needs `prev` in O(1), and tail eviction needs the key for `map.erase`.
</details>

<!-- id: dsa-lru-ttl-read p1 -->
<details>
<summary>In a TTL-enabled LRU cache, what should <code>get(key)</code> do on an expired vs. live hit?</summary>

Expired: unlink, erase, return empty. Live: move to MRU without extending its TTL.
</details>

# Graphs, Tries, and Union-Find

Trees restrict every node to a single parent and forbid cycles. Drop those constraints and you get graphs, where representation choice decides whether a dataset fits in RAM or explodes to terabytes. Alongside graphs, two specialized structures solve everyday lookups and connectivity queries in near-constant time: tries for shared string prefixes, and Union-Find for dynamic connected components.

## 1. Starting From a Sizing Problem: Storing a Social Graph

Suppose you need to store a social network with $V = 1{,}000{,}000$ users where each user averages $200$ friends—$E = 10^8$ undirected edges.

- A $V \times V$ bit matrix allocates $10^{12}$ bits $\approx 125\text{ GB}$ of RAM, and $99.98\%$ of those bits are zeros.
- An array of $V$ neighbor lists stores each undirected edge twice ($2 \times 10^8$ 4-byte vertex IDs) plus $10^6$ list headers—roughly $800\text{ MB}$ of RAM, and visiting a user's friends touches only $200$ entries instead of scanning $1{,}000{,}000$ columns.

Representation is the first design decision in every graph problem.

## 2. Graph Vocabulary and Representations

A **graph** $G = (V, E)$ consists of vertices $V$ and edges $E$ joining pairs of vertices.

- **Directed vs. undirected**: directed edges have a one-way orientation $u \to v$ ("follows", "depends on"); undirected edges are symmetric $\{u, v\}$ ("is friends with").
- **Weighted vs. unweighted**: edges may carry a numeric cost, latency, or distance.
- **Cycle**: a non-empty path that starts and ends at the same vertex.
- **DAG (directed acyclic graph)**: a directed graph with no cycles—the natural model for build dependencies, task schedules, and query plans.
- **Connected component**: a maximal subset of vertices in an undirected graph where every pair can reach each other.
- **Tree (graph-theoretic definition)**: a connected, undirected, acyclic graph; it always has exactly $V - 1$ edges. Adding any edge creates a cycle; removing any edge disconnects it.

Consider this directed acyclic graph:

```mermaid
flowchart LR
    A((A)) --> B((B))
    A --> C((C))
    B --> C
    C --> D((D))
```

Its **adjacency list** stores only outgoing edges:

- `A`: `[B, C]`
- `B`: `[C]`
- `C`: `[D]`
- `D`: `[]`

Its **adjacency matrix** allocates a $4 \times 4$ grid where cell `(u, v)` is `1` if edge `u -> v` exists:

| | A | B | C | D |
| --- | --- | --- | --- | --- |
| **A** | 0 | 1 | 1 | 0 |
| **B** | 0 | 0 | 1 | 0 |
| **C** | 0 | 0 | 0 | 1 |
| **D** | 0 | 0 | 0 | 0 |

| Property | Adjacency list | Adjacency matrix |
| --- | --- | --- |
| Space | $O(V + E)$ | $O(V^2)$ |
| Check if edge $u \to v$ exists | $O(\text{deg}(u))$ | $O(1)$ |
| Iterate all neighbors of $u$ | $O(\text{deg}(u))$ | $O(V)$ |
| Iterate all edges in graph | $O(V + E)$ | $O(V^2)$ |
| Pick it when | Sparse graphs ($E \ll V^2$): road maps, social graphs, web links | Dense graphs ($E \approx V^2$), or small $V$ with frequent $O(1)$ edge checks |

Real systems graphs are almost always sparse. When read-heavy graphs are static, a **compressed sparse row (CSR)** layout packs all adjacency lists end-to-end in one flat `edges[]` array plus an `offsets[]` array of length $V + 1$, giving $O(V + E)$ space with contiguous cache-line scans and zero per-vertex heap allocations.

## 3. Tries and Radix Trees

A balanced BST over strings compares whole keys at each node, paying $O(L \log n)$ for strings of length $L$. A hash table hashes the entire key in $O(L)$ but cannot find all keys starting with `"car"` without scanning the whole table.

A **trie** (prefix tree) branches on one character (or byte) per level. Each root-to-node path spells a prefix, and a boolean flag marks nodes where a complete key ends. Inserting `"cat"`, `"car"`, and `"cart"` shares the `"c" -> "a"` prefix once:

```mermaid
flowchart TB
    R(("root")) -- "c" --> C(("c"))
    C -- "a" --> A(("a"))
    A -- "t" --> T["t *"]
    A -- "r" --> R2["r *"]
    R2 -- "t" --> T2["t *"]
```

Nodes marked `*` terminate a stored key. Lookup steps one edge per character, so finding or rejecting a key of length $L$ costs $O(L)$—completely independent of how many keys $n$ are stored. Prefix queries (`"ca*"`) descend to the prefix node in $O(\text{prefix length})$ and traverse only that subtree.

Plain tries waste memory and pointer hops when keys have long unbranched suffixes: storing `"application"` creates 11 separate nodes with one child each, and each node with a 26-slot or 256-slot child pointer array allocates mostly null pointers.

A **radix tree** (compressed trie, also called a Patricia trie when branching on bits) collapses every chain of single-child nodes into a single edge labeled with a multi-character slice:

```mermaid
flowchart TB
    R(("root")) -- "ca" --> CA(("ca"))
    CA -- "t" --> T["t *"]
    CA -- "r" --> R2["r *"]
    R2 -- "t" --> T2["t *"]
```

When `"card"` is inserted, edge `"r"` splits only if needed; inserting `"cab"` splits edge `"ca"` at `"ca"` without touching `"t"` or `"r"`. Compressing single-child chains slashes node count, memory footprint, and cache misses along every lookup. Network routers use binary radix trees for **longest-prefix match** on IP routing tables, and kernel page caches (such as Linux's XArray/radix tree) index sparse integer keys without allocating empty subtrees.

## 4. Union-Find (Disjoint Set Union)

Suppose a stream of undirected edges arrives online and you need to answer two queries repeatedly:

- **`find(x)`**: return the representative (root) of `x`'s connected component.
- **`unite(x, y)`**: merge the components containing `x` and `y` (or detect that they are already connected—meaning edge `(x, y)` closes a cycle).

Re-running BFS or DFS on every query costs $O(V + E)$ per check. **Union-Find** (Disjoint Set Union, or DSU) tracks each component as a rooted tree stored in a single flat `parent[]` array where `parent[r] == r` at each root. Initially every element is its own root (`parent[i] = i`).

Without optimization, repeatedly attaching a tall tree under a 1-node root builds a chain of length $n$, making `find` $O(n)$. Two lightweight heuristics eliminate that degradation:

1. **Union by rank (or size)**: attach the shallower (or smaller) tree's root underneath the deeper (or larger) tree's root. A tree only gains height when two equal-rank trees merge, so a tree of rank $r$ has at least $2^r$ nodes, bounding tree height to $\lfloor \log_2 n \rfloor$.
2. **Path compression**: during `find(x)`, once you discover the root `r`, rewrite `parent[v] = r` for every node `v` visited along the path back to `x`. Future `find` calls on any of those nodes reach the root in one hop.

```cpp
struct DSU {
    std::vector<int> parent;
    std::vector<int> rank;

    explicit DSU(int n) : parent(n), rank(n, 0) {
        for (int i = 0; i < n; ++i) parent[i] = i;
    }

    int find(int x) {
        if (parent[x] != x) parent[x] = find(parent[x]);  // path compression
        return parent[x];
    }

    bool unite(int a, int b) {
        a = find(a);
        b = find(b);
        if (a == b) return false;  // already in same component (cycle)
        if (rank[a] < rank[b]) std::swap(a, b);
        parent[b] = a;             // attach shorter tree under taller
        if (rank[a] == rank[b]) ++rank[a];
        return true;
    }
};
```

Trace six elements `0..5` under a sequence of unions and a compressed `find`:

| Operation | Action | `parent[0..5]` | `rank[0..5]` |
| --- | --- | --- | --- |
| Init | Every node is its own root | `[0, 1, 2, 3, 4, 5]` | `[0, 0, 0, 0, 0, 0]` |
| `unite(0, 1)` | Equal rank: `1 -> 0`, `rank[0]` becomes `1` | `[0, 0, 2, 3, 4, 5]` | `[1, 0, 0, 0, 0, 0]` |
| `unite(2, 3)` | Equal rank: `3 -> 2`, `rank[2]` becomes `1` | `[0, 0, 2, 2, 4, 5]` | `[1, 0, 1, 0, 0, 0]` |
| `unite(0, 2)` | Equal rank: `2 -> 0`, `rank[0]` becomes `2` | `[0, 0, 0, 2, 4, 5]` | `[2, 0, 1, 0, 0, 0]` |
| `find(3)` | Walks `3 -> 2 -> 0`; rewrites `parent[3] = 0` | `[0, 0, 0, 0, 4, 5]` | `[2, 0, 1, 0, 0, 0]` |
| `unite(1, 3)` | `find(1) == 0 == find(3)`: returns `false` (cycle) | `[0, 0, 0, 0, 4, 5]` | `[2, 0, 1, 0, 0, 0]` |

Note that `rank` is an upper bound on height—path compression flattens the tree without decrementing `rank`, which keeps the invariant intact at zero extra bookkeeping cost.

Combining **both** union by rank (or size) and path compression gives an amortized cost of $O(\alpha(n))$ per operation, where $\alpha(n)$ is the inverse Ackermann function. For every input size that fits in the observable universe ($n \le 2^{65536}$), $\alpha(n) \le 4$—effectively $O(1)$ per `find` and `unite`. Using only one heuristic without the other leaves worst-case amortized cost at $O(\log n)$.

Union-Find powers Kruskal's minimum spanning tree algorithm (sorting edges by weight and skipping any edge where `unite(u, v)` returns `false`), incremental cycle detection in undirected graphs, and equivalence-class merging in compilers and type checkers.

## Further Reading

- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §19.1–19.3 (disjoint-set forests, union by rank, path compression), §20.1 (representations of graphs).
- *The Algorithm Design Manual*, 3rd edition, [local](../../../resources/books/algorithm-design-manual.pdf): §7.1–7.2 (flavors and data structures for graphs), §8.1.3 (union-find).

## Q&A

<!-- id: cpp-graph-dag -->
<details>
<summary>What is a DAG (and one classic systems use)?</summary>

A directed acyclic graph, used for build dependencies and task schedules.
</details>

<!-- id: cpp-graph-tree-edges -->
<details>
<summary>Graph-theory definition of a tree (including edge count)?</summary>

A connected, undirected, acyclic graph with exactly `V − 1` edges.
</details>

<!-- id: cpp-graph-list-vs-matrix -->
<details>
<summary>Adjacency list vs. matrix: space and <code>u→v</code> edge-check cost?</summary>

List: `O(V + E)` space, `O(deg(u))` check. Matrix: `O(V²)` space, `O(1)` check.
</details>

<!-- id: cpp-graph-sparse-choice p1 -->
<details>
<summary>Why does a 1M-user social graph (200 friends each) use an adjacency list?</summary>

Sparse (`E ≪ V²`): `2 × 10⁸` list entries vs. `10¹²` mostly-empty matrix cells.
</details>

<!-- id: cpp-trie-lookup -->
<details>
<summary>Trie lookup time complexity, and why is it independent of key count <code>n</code>?</summary>

`O(key length)`: steps one level per character regardless of total stored keys.
</details>

<!-- id: cpp-trie-radix p1 -->
<details>
<summary>How does a radix tree improve on a standard trie?</summary>

Compresses single-child chains into labeled edges, cutting memory and hops (used in IP routing).
</details>

<!-- id: dsa-dsu-union-by-rank -->
<details>
<summary>What does union by rank (or size) prevent in Union-Find?</summary>

Attaching tall trees under shallow roots, keeping tree height bounded by `⌊log₂ n⌋`.
</details>

<!-- id: dsa-dsu-path-compression -->
<details>
<summary>What does path compression do during Union-Find <code>find(x)</code>?</summary>

Rewires every visited node along the path directly to the component root.
</details>

<!-- id: dsa-dsu-complexity p1 -->
<details>
<summary>Amortized cost per operation of Union-Find with both union by rank and path compression?</summary>

`O(α(n))` (inverse Ackermann, `≤ 4` for all practical `n`), vs. `O(log n)` with only one.
</details>

<!-- id: dsa-dsu-cycle-check -->
<details>
<summary>How does Union-Find detect a cycle when adding undirected edge <code>(u, v)</code>?</summary>

`find(u) == find(v)` before uniting means `u` and `v` are already connected.
</details>

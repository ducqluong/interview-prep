# Trees, BSTs, Balanced Trees, and Heaps

Hash tables give $O(1)$ point lookups but destroy key order: finding the minimum key, the next key after `k`, or every key in `[a, b]` forces a full scan. Trees preserve order or priority by enforcing a local invariant at every node, and the invariant you choose—search order, balance, wide page-sized nodes, or heap order—decides whether reads, writes, or minimum extraction dominate.

## 1. Starting From a Failure: Sorted Inserts Into a Plain BST

Insert keys `1, 2, 3, 4, 5` into a binary search tree where every smaller key goes left and every larger key goes right. Each key is larger than every key already in the tree, so every insert appends a new right child:

```mermaid
flowchart LR
    N1["1"] --> N2["2"] --> N3["3"] --> N4["4"] --> N5["5"]
```

Searching for `5` follows four pointers—a singly linked list with extra null left pointers. For $n$ sorted keys, height grows to $n - 1$ and lookup degrades from $O(\log n)$ to $O(n)$.

The rest of this lesson builds the vocabulary, invariants, and memory layouts that keep tree operations logarithmic: binary trees and traversals, binary search tree deletion, self-balancing rotations, wide disk-friendly B-trees, and array-backed binary and $d$-ary heaps.

## 2. Tree Vocabulary and Traversals

A **tree** is a connected set of nodes joined by parent-child edges with no cycles. One designated **root** has no parent; **leaves** have no children; every node is the root of its own **subtree**.

- **Depth** of a node: number of edges on the path from the root to that node (the root has depth $0$).
- **Height** of a tree: maximum depth of any node (an empty tree has height $-1$; a single-node tree has height $0$).

| Binary tree kind | Shape rule |
| --- | --- |
| Binary | Each node has at most two children (left, right) |
| Full | Every node has zero or two children |
| Complete | Every level is full except possibly the last, which fills left to right |
| Balanced | Height stays $O(\log n)$ under the tree's balance rule |

A complete binary tree of height $h$ holds between $2^h$ nodes (one node on level $h$) and $2^{h+1} - 1$ nodes (level $h$ completely full). Taking base-2 logarithms gives its exact height:

$$h = \lfloor \log_2 n \rfloor$$

For $n = 1{,}000{,}000$, a complete tree is only $19$ edges tall. That tight height bound—combined with filling left to right without gaps—is why binary heaps pack cleanly into flat arrays with zero pointers.

Four standard traversals visit every node once. Consider this tree:

```mermaid
flowchart TB
    A["8"] --> B["3"]
    A --> C["10"]
    B --> D["1"]
    B --> E["6"]
    C --> F["14"]
```

| Traversal | Visit rule | Output on tree above | Typical use |
| --- | --- | --- | --- |
| Preorder | Node, left, right | `8 3 1 6 10 14` | Copy or serialize a tree (parent created before children) |
| Inorder | Left, node, right | `1 3 6 8 10 14` | Emit BST keys in sorted ascending order |
| Postorder | Left, right, node | `1 6 3 14 10 8` | Free nodes bottom-up (children destroyed before parent) |
| Level order (BFS) | Queue-driven, depth $0, 1, 2, \dots$ | `8 3 10 1 6 14` | Find the shallowest matching node |

## 3. Binary Search Trees and Deletion

A **binary search tree (BST)** enforces one ordering invariant at every node `x`: every key in `x->left` is strictly smaller than `x->key`, and every key in `x->right` is strictly larger. (Duplicates are handled by convention—either disallowed, counted in a field, or routed consistently to one side.)

Because every left subtree precedes its root and every right subtree follows it, an inorder traversal visits every key in sorted ascending order. Search compares the target against the current node and descends one branch, costing $O(h)$ comparisons where $h$ is the tree height. Insertion follows the same root-to-leaf path and attaches the new key at the first null link.

Deletion must preserve the ordering invariant across three cases:

| Target's children | Action |
| --- | --- |
| Zero (leaf) | Unlink and free the node |
| One | Splice the single child directly into the target's parent slot |
| Two | Copy the **inorder successor** (leftmost node of the right subtree) into the target, then delete that successor |

The two-child case reduces cleanly because the leftmost node of the right subtree has **no left child**—so deleting the successor always falls into the zero-child or one-child case.

Trace deleting `50` from the BST built by inserting `50, 30, 70, 20, 40, 60, 80`:

```mermaid
flowchart TB
    subgraph Before["Before deleting 50"]
        direction TB
        B50["50"] --> B30["30"]
        B50 --> B70["70"]
        B30 --> B20["20"]
        B30 --> B40["40"]
        B70 --> B60["60"]
        B70 --> B80["80"]
    end
    subgraph After["After copying successor 60 and removing leaf 60"]
        direction TB
        A60["60"] --> A30["30"]
        A60 --> A70["70"]
        A30 --> A20["20"]
        A30 --> A40["40"]
        A70 --> A80["80"]
    end
```

| Step | Action | Inorder sequence |
| --- | --- | --- |
| Start | Locate `50` (has children `30` and `70`) | `20 30 40 50 60 70 80` |
| Find successor | Descend right to `70`, then left to `60` (`60->left == nullptr`) | `20 30 40 50 60 70 80` |
| Overwrite | Copy key `60` into root slot | `20 30 40 60 60 70 80` |
| Delete successor | Unlink leaf `60` from `70->left` | `20 30 40 60 70 80` |

## 4. Self-Balancing Trees: Rotations, AVL, Red-Black, and B-Trees

Plain BSTs break on sorted or skewed input because nothing bounds their height. Balanced binary trees restore $O(\log n)$ height using **rotations**—$O(1)$ local pointer rewirings that shift height from one side to the other without changing the inorder sequence.

In a left rotation around `x` (whose right child is `y`), `y` moves up to replace `x`, `x` becomes `y`'s left child, and `y`'s old left subtree `B` reattaches as `x`'s right child:

```mermaid
flowchart LR
    subgraph Before["Before left rotate(x): A < x < B < y < C"]
        direction TB
        X1["x"] --> A1["A"]
        X1 --> Y1["y"]
        Y1 --> B1["B"]
        Y1 --> C1["C"]
    end
    subgraph After["After left rotate(x): A < x < B < y < C"]
        direction TB
        Y2["y"] --> X2["x"]
        Y2 --> C2["C"]
        X2 --> A2["A"]
        X2 --> B2["B"]
    end
    Before --> After
```

Both before and after, the inorder sequence is `A, x, B, y, C`. Because only three parent-child links change, a rotation runs in $O(1)$ time.

Different balanced trees pick different trade-offs between how strictly they bound height (read speed) and how many rotations they perform on writes (write speed):

| Tree | Balance invariant | Max height | Trade-off |
| --- | --- | --- | --- |
| AVL | Left and right subtree heights of every node differ by at most $1$ | $\le 1.44 \log_2 n$ | Tightest binary height (fastest lookups); up to $O(\log n)$ rotations on delete |
| Red-black | Every node is red or black; no red node has a red child; every root-to-leaf path contains the same number of black nodes | $\le 2 \log_2(n + 1)$ | Slightly taller, but at most $2$ rotations on insert and $3$ on delete; backs `std::map` and Linux's CFS scheduler |
| B-tree | Multi-way search tree where every non-root node is at least half full, holding hundreds of sorted keys per node | $\log_B n$ (3–4 levels for billions of keys) | Sizes each node to a 4–16 KiB disk page; wide branching factor $B$ minimizes disk seeks and cache misses |

In a red-black tree, the shortest root-to-leaf path has $b$ black nodes and the longest alternates black and red nodes (length at most $2b$). Since a full binary tree of $b$ black levels contains at least $2^b - 1$ nodes, $n \ge 2^b - 1 \implies b \le \log_2(n + 1)$, capping total height at $2\log_2(n + 1)$.

In a B-tree with branching factor $B = 500$, three levels address $500^3 = 125{,}000{,}000$ keys and four levels address $62.5$ billion keys. Binary search inside a single contiguous 4 KiB page runs entirely in L1 cache, turning 30 pointer-chasing page misses into 3–4 page reads.

## 5. Binary Heaps and Array Index Math

When you only need repeated access to the **minimum** (or maximum) element—priority queues, task schedulers, Dijkstra's frontier, timer wheels—maintaining full sorted order is wasted work. A **binary min-heap** maintains two weaker invariants:

1. **Shape invariant**: a complete binary tree, stored level by level in a flat contiguous array with zero child pointers.
2. **Heap-order invariant**: every parent is $\le$ both of its children (`a[parent] <= a[child]`).

Because the tree is complete and 0-indexed, parent and child slots are pure integer arithmetic:

$$\text{parent}(i) = \left\lfloor \frac{i - 1}{2} \right\rfloor, \qquad \text{left}(i) = 2i + 1, \qquad \text{right}(i) = 2i + 2$$

```mermaid
flowchart TB
    subgraph Tree["Logical complete tree"]
        direction TB
        N0["1 (idx 0)"] --> N1["4 (idx 1)"]
        N0 --> N2["2 (idx 2)"]
        N1 --> N3["9 (idx 3)"]
        N1 --> N4["8 (idx 4)"]
        N2 --> N5["7 (idx 5)"]
    end
```

In memory, that tree is just six contiguous integers: `[1, 4, 2, 9, 8, 7]`.

- **`top()`** ($O(1)$): return `a[0]`.
- **`push(x)`** ($O(\log n)$): append `x` at the end (`a[n]`) to preserve completeness, then **sift up**—repeatedly swap with `parent(i)` while `a[i] < a[parent(i)]`.
- **`pop()`** ($O(\log n)$): replace `a[0]` with the last element `a[n - 1]`, shrink `n`, then **sift down**—repeatedly swap with the smaller of `left(i)` and `right(i)` until both children are $\ge$ `a[i]`.

Heap order is only a **partial order**: `a[0]` is guaranteed to be the global minimum, but siblings (`4` and `2`) and subtrees have no relative ordering. Checking whether an arbitrary key `7` exists in a heap cannot prune subtrees reliably and costs $O(n)$ in the worst case.

## 6. Floyd's $O(n)$ Bottom-Up Build and $d$-ary Heaps

To turn an unsorted array of $n$ elements into a min-heap, pushing elements one by one costs $\Theta(n \log n)$ in the worst case: the last $n/2$ elements all sit at depth $\lfloor \log_2 n \rfloor$ and can sift up the full height of the tree.

**Floyd's bottom-up build** reverses the direction. Every leaf (indices $\lfloor n/2 \rfloor$ through $n - 1$) is already a valid 1-node heap. Walk backward from the last internal node `i = n/2 - 1` down to `0` and **sift down** each node.

Trace Floyd's build on `[9, 4, 7, 1, 8, 2]` ($n = 6$; last internal node is `i = 6/2 - 1 = 2`):

| Step | Index `i` | Node & children | Swaps performed | Array after step |
| --- | --- | --- | --- | --- |
| Start | — | — | — | `[9, 4, 7, 1, 8, 2]` |
| 1 | `i = 2` | `a[2] = 7`, child `a[5] = 2` | swap `7` and `2` | `[9, 4, 2, 1, 8, 7]` |
| 2 | `i = 1` | `a[1] = 4`, children `a[3] = 1, a[4] = 8` | swap `4` and `1` | `[9, 1, 2, 4, 8, 7]` |
| 3 | `i = 0` | `a[0] = 9`, children `a[1] = 1, a[2] = 2` | swap `9` and `1`, then `9` and `4` | `[1, 4, 2, 9, 8, 7]` |

The total work is linear, not $O(n \log n)$, because most nodes sit near the bottom where sift-down has almost nowhere to go. At height $h$ above the leaves there are at most $\lceil n / 2^{h+1} \rceil$ nodes, and each moves at most $h$ levels:

$$W(n) \le \sum_{h=0}^{\lfloor \log_2 n \rfloor} \frac{n}{2^{h+1}} \cdot h = \frac{n}{2} \sum_{h=0}^{\infty} \frac{h}{2^h} = \frac{n}{2} \cdot 2 = n = O(n)$$

Half the nodes do $0$ work, a quarter do at most $1$ swap, an eighth at most $2$, and only the single root can traverse the full $\log_2 n$ height.

A **$d$-ary heap** generalizes binary heaps by giving each node $d$ children (for slot $i$, parent is $\lfloor (i - 1)/d \rfloor$ and children are $d \cdot i + 1$ through $d \cdot i + d$). Tree height shrinks to $\log_d n$:

- **`push` (sift up)** compares against one parent per level, so it does fewer comparisons and swaps ($\log_d n$ instead of $\log_2 n$).
- **`pop` (sift down)** compares all $d$ children at each level, costing $d \log_d n$ comparisons—more arithmetic for $d > 2$, *but* all $d$ children sit adjacent in the array. For $d = 4$, four 8-byte keys occupy 32 bytes—half a single 64-byte cache line—so a 4-ary heap halves tree height and cuts cache misses per `pop`, making it faster than a binary heap in practice (common in kernel timer queues and Dijkstra priority queues).

## 7. Choosing the Right Tree or Heap

| Need | Structure | Key complexity |
| --- | --- | --- |
| Fast reads, ordered iteration, infrequent writes | AVL tree | Lookup / write $O(\log n)$, height $\le 1.44 \log_2 n$ |
| Balanced reads and writes, ordered iteration | Red-black tree | Lookup / write $O(\log n)$, $\le 2$–$3$ rotations/write |
| Ordered index over disk pages or large in-memory sets | B-tree | $O(\log_B n)$ page reads ($3$–$4$ for billions) |
| Repeated minimum/maximum extraction only | Binary or 4-ary heap | `top` $O(1)$, `push`/`pop` $O(\log_d n)$, build $O(n)$ |

## Further Reading

- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §6.1–6.3 & §6.5 (heaps, `BUILD-MAX-HEAP`, priority queues), §10.3 (representing rooted trees), §12.1–12.3 (binary search trees), §13.1 (red-black properties), §18.1 (definition of a B-tree).
- *The Algorithm Design Manual*, 3rd edition, [local](../../../resources/books/algorithm-design-manual.pdf): §3.4 (binary search trees), §3.5 (priority queues).
- [Open Data Structures](https://opendatastructures.org/): chapter 10 (`BinaryHeap`) and chapter 9 (red-black tree invariants).

## Q&A

<!-- id: cpp-tree-height-depth -->
<details>
<summary>Node depth vs. tree height?</summary>

Depth: edges from root to node. Height: maximum depth of any node.
</details>

<!-- id: cpp-tree-complete-vs-balanced -->
<details>
<summary>Complete vs. balanced binary tree?</summary>

Complete: every level full except possibly the left-filled last. Balanced: height stays O(log n).
</details>

<!-- id: cpp-tree-complete-height p1 -->
<details>
<summary>Exact height of a complete binary tree with <code>n</code> nodes?</summary>

`⌊log₂ n⌋`, which bounds binary heap sift operations.
</details>

<!-- id: cpp-tree-traversal-uses -->
<details>
<summary>Which traversal order frees every node of a tree safely?</summary>

Postorder: each node's children are freed before the node itself.
</details>

<!-- id: cpp-tree-traversal-copy p1 -->
<details>
<summary>Which traversal order copies a tree?</summary>

Preorder: each parent is created before its children are attached.
</details>

<!-- id: cpp-tree-bst-inorder -->
<details>
<summary>What does an inorder traversal of a valid BST emit?</summary>

All keys in sorted ascending order.
</details>

<!-- id: cpp-tree-bst-delete-two -->
<details>
<summary>How do you delete a BST node with two children?</summary>

Copy its inorder successor (leftmost in right subtree), then delete that ≤1-child successor.
</details>

<!-- id: cpp-tree-sorted-insert -->
<details>
<summary>Keys arrive in sorted order into an unbalanced BST. What happens?</summary>

Degenerates into a linked list of height `n − 1` with O(n) lookups.
</details>

<!-- id: cpp-tree-rb-vs-avl p1 -->
<details>
<summary>Why does <code>std::map</code> use a red-black tree instead of AVL?</summary>

Fewer rotations per write, trading taller height (`≤ 2 log₂(n+1)` vs. `1.44 log₂ n`).
</details>

<!-- id: cpp-tree-btree-height -->
<details>
<summary>Why does a B-tree locate keys among billions in 3–4 disk reads?</summary>

Wide page-sized nodes give branching factor `B` in the hundreds, keeping height `log_B n`.
</details>

<!-- id: cpp-heap-index-math -->
<details>
<summary>In a 0-indexed array binary heap, parent and children indices of slot <code>i</code>?</summary>

Parent: `(i − 1)/2`; children: `2i + 1` and `2i + 2`.
</details>

<!-- id: cpp-heap-partial-order -->
<details>
<summary>Why does searching a binary heap for an arbitrary key cost O(n)?</summary>

Heap order only relates parent to children; siblings and subtrees are unordered.
</details>

<!-- id: cpp-tree-floyd-linear p1 -->
<details>
<summary>Why does Floyd's bottom-up heap build run in O(n) instead of O(n log n)?</summary>

Half the nodes are leaves (0 work), and `n·Σ h/2^(h+1)` converges to `O(n)`.
</details>

<!-- id: cpp-heap-d-ary p2 -->
<details>
<summary>Why can a 4-ary heap beat a binary heap in timer queues?</summary>

Shallower `log₄ n` sifts, and all 4 children fit in one or two cache lines.
</details>

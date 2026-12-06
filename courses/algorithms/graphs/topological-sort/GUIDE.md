# Graphs: Topological Sort

## The whole idea

```
edges:  0 → 2   1 → 2   1 → 4   2 → 3   4 → 3

in-degree:   0:0  1:0  2:2  3:2  4:1
order:       0  1  2  4  3
```

A topological order lists the nodes of a directed graph so that every edge points forward: if u → v, u comes before v. Count each node's incoming edges, its in-degree. A node with in-degree 0 has nothing left that must come before it, so it can go next. Taking it out removes its outgoing edges, which may bring other nodes down to 0. If some nodes never reach 0, they're on a cycle, and no order exists.

**What's a node, and what does an edge u → v say must come first?**

| Word | Meaning |
| --- | --- |
| Directed edge u → v | u must come before v |
| In-degree | The number of edges coming into a node that haven't been removed yet |
| Ready | A node whose in-degree is 0 |
| Order | The nodes in the sequence they're taken out |
| Cycle | Nodes that each wait on another, in a loop; none of them ever becomes ready |
| DAG | A directed graph with no cycle: one that has a topological order |

## Part 1: Intuition

### Taking courses

A list of courses comes with prerequisites. In your first term, you take every course with no prerequisite. Finishing them crosses those off the other courses' lists. Any course whose list is now empty can be taken next term. If two courses each require the other, neither list ever empties, and you never take either.

### What made it work

The brute force tries orders until one breaks no rule: n!. Scanning again and again for a node with nothing left before it is O(V²). In-degrees track that for every node at once, so each node is found the moment it becomes ready.

1. **A ready node can always go next.** Everything it waits on is already in the order, so placing it now breaks no edge.
2. **Each edge is removed once.** When u is taken out, each u → v lowers v's in-degree by 1, once. The whole sort is O(V + E).
3. **A cycle never becomes ready.** Every node on a cycle has an incoming edge from another node on it, so its in-degree can't reach 0.

## Part 2: The template and the routine

### The template

```cpp
vector<int> topoOrder(int n, vector<vector<int>>& adj) {
    vector<int> indeg(n, 0);
    for (int u = 0; u < n; u++)
        for (int v : adj[u]) indeg[v]++;
    queue<int> q;
    for (int u = 0; u < n; u++)
        if (indeg[u] == 0) q.push(u);
    vector<int> order;
    while (!q.empty()) {
        int u = q.front(); q.pop();
        order.push_back(u);
        for (int v : adj[u])
            if (--indeg[v] == 0) q.push(v);
    }
    return order;
}
```

If `order` has fewer than `n` nodes, the graph has a cycle.

Every node in the queue or the order has all of its prerequisites already in the order. `indeg[v]` counts the edges into v from nodes not yet taken out.

### The routine

1. **Setup.** Name the nodes and point each edge from what comes first to what comes second.
2. **Key piece.** What an edge means, and what to do with each node when it's taken out. This is where all the thinking goes.
3. **Picture.** Draw the nodes in layers, every arrow pointing to a later layer.
4. **Template.** Push the ready nodes; take one out, lower its neighbors' in-degrees, push the new ready ones.
5. **Result check.** Did every node come out? If not, there's a cycle.

Before any code, fill in one sentence:

```cpp
// A node is ___, an edge u → v means ___, and when a node comes out, ___.
```

### One run

Order the five tasks drawn above.

1. **Setup.** The nodes are tasks 0 to 4, with the edges as given.
2. **Key piece.** An edge means the first task must finish before the second starts. When a task comes out, it's added to the order.
3. **Picture.**

   | take out | in-degrees lowered | newly ready | queue after |
   | --- | --- | --- | --- |
   | | | 0, 1 | 0, 1 |
   | 0 | 2: 2 → 1 | | 1 |
   | 1 | 2: 1 → 0, 4: 1 → 0 | 2, 4 | 2, 4 |
   | 2 | 3: 2 → 1 | | 4 |
   | 4 | 3: 1 → 0 | 3 | 3 |
   | 3 | | | |

4. **Template.** Task 2 waits for both 0 and 1; it becomes ready only after the second of them is taken out.
5. **Result check.** All five came out, so the order `0 1 2 4 3` is valid.

> A node is a task, an edge u → v means u finishes before v starts, and when a node comes out, it's added to the order.

## Part 3: The routine, step by step

### Step 1: Setup

#### Point the edge from first to second

Problems state the rule in different directions. In Course Schedule, the pair `[a, b]` means b must be taken before a, so the edge is b → a. Write down one pair's meaning in words before building any edges.

#### Count in-degrees after all the edges are built

Build the adjacency list first, then count. Repeated edges are fine as long as each copy is counted once and removed once.

### Step 2: Key piece

This is where all the thinking goes.

#### What an edge can mean

| The problem has | An edge u → v |
| --- | --- |
| Prerequisites | u must be taken before v |
| Ingredients | u is needed to make v |
| "Richer than" or "taller than" | u is above v in the ranking |
| Rules on rows or columns | u must be in an earlier row or column (Example B) |
| A grid with increasing values | u is a smaller neighbor of v |

#### Pass a value along each edge as a node comes out

When a node comes out, everything before it is already settled. So any value that flows forward, like the longest chain ending at a node or the best ancestor, can be pushed from u to each v right then. By the time v comes out, it has heard from every node before it (Example A).

### Step 3: Picture

Draw the ready nodes in the first column, the nodes they free in the second, and so on. Every arrow points right. A node on a cycle can't be placed in any column.

### Step 4: Template

#### Lower, then check for 0

`if (--indeg[v] == 0)` pushes v exactly once: at the moment its last incoming edge is removed. Checking `indeg[v] == 0` without lowering first pushes nothing, and lowering without checking never pushes.

#### Count rounds with levels

When the question is how many terms or rounds are needed, take one level of the queue at a time: read the queue's size at the start of a round, and take out exactly that many nodes. Nodes they free join the queue behind them, for the next round.

#### The smallest order: use a min-heap

Many orders are usually valid. If the problem wants the one that's smallest in dictionary order, swap the queue for a `priority_queue` with `greater<int>`, so the smallest ready node always comes out next.

### Step 5: Result check

#### Fewer than n nodes out means a cycle

Every node on a cycle, and every node after one, stays stuck with in-degree above 0. Return the empty answer the problem asks for (Example B). In a graph where each node has one outgoing edge, the stuck nodes are exactly the cycles (Example C).

## Part 4: Cost and how to say it

#### Cost = every node and edge once

O(V + E) time: each node is pushed and taken out once, and each edge lowers one in-degree once. Space is O(V + E) for the adjacency list and in-degrees. With a min-heap, it's O(V log V + E).

#### What it's called

| Name | Shape |
| --- | --- |
| Topological sort | an order where every edge points forward |
| Kahn's algorithm | take out in-degree-0 nodes with a queue |
| Cycle detection in a directed graph | fewer than n nodes come out |

#### In two sentences

> A node with no remaining incoming edges has nothing left that must come before it, so it can go next, and taking it out may free the nodes it points to. Repeating this orders every node in O(V + E), and any node that never comes out is stuck on or behind a cycle.

## Part 5: Recognizing it

| What you see in the problem | It's topological sort |
| --- | --- |
| Prerequisites, dependencies, build order | The order itself |
| Can everything be finished? | Did all n nodes come out? |
| A value that builds up along a chain of rules | Pass it along each edge as nodes come out |
| The fewest rounds, if everything ready runs at once | Count levels |
| Rules about what goes before what, on two axes | One sort per axis |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Undirected connections | [Graphs: DFS](../dfs/GUIDE.md) or [union-find](../union-find/GUIDE.md) |
| The fewest steps from one node | [Graphs: BFS](../bfs/GUIDE.md) |
| Ordering by a value, not by rules between pairs | sorting |

### The common alternative: DFS with three colors

DFS can also sort: a node is added to the list after all its descendants, and the reversed list is a topological order. A node still on the current path (gray) that's reached again means a cycle.

```cpp
bool dfsOrder(int u, vector<vector<int>>& adj, vector<int>& color, vector<int>& out) {
    color[u] = 1;                                    // on the current path
    for (int v : adj[u]) {
        if (color[v] == 1) return false;             // back to the path: a cycle
        if (color[v] == 0 && !dfsOrder(v, adj, color, out)) return false;
    }
    color[u] = 2;                                    // finished
    out.push_back(u);
    return true;
}
```

Call it on every node with color 0, then reverse `out`. Kahn's algorithm is easier to get right and doesn't recurse, so it's the template here.

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Loud and Rich | Pass the best value forward |
| B. Build a Matrix With Conditions | One order per axis; a cycle means no answer |
| C. Longest Cycle in a Graph | What's left after the sort is the cycles |

### Example A: Loud and Rich

[LeetCode 851](https://leetcode.com/problems/loud-and-rich/). `richer[i] = [a, b]` means a has more money than b. `quiet[x]` is how quiet person x is; all values are different. For each person x, return the quietest person among everyone with at least as much money as x, including x.
`richer = {{1, 0}, {2, 1}, {3, 1}, {3, 7}, {4, 3}, {5, 3}, {6, 3}}`, `quiet = {3, 2, 5, 4, 6, 1, 7, 0}`

**1. Setup.** A node is a person. The edge a → b means a is richer than b.

**2. Key piece.** `ans[x]` starts as x. When a person u comes out, everyone richer than u has already come out and passed their answer to u, so `ans[u]` is final. Pass it to each poorer v: if `ans[u]` is quieter than `ans[v]`, it replaces it.

**3. Picture.** People 2, 4, 5, and 6 start ready.

| take out | ans | passes on |
| --- | --- | --- |
| 2 | 2 | |
| 4 | 4 | |
| 5 | 5 | to 3: ans[3] = 5 |
| 6 | 6 | |
| 3 | 5 | to 1: ans[1] = 5; person 7 is quieter than 5, so ans[7] stays 7 |
| 1 | 5 | to 0: ans[0] = 5 |
| 7 | 7 | |
| 0 | 5 | |

> A node is a person, an edge u → v means u is richer than v, and when a person comes out, their answer passes to everyone poorer.

**4. Template.**

```cpp
vector<int> loudAndRich(vector<vector<int>>& richer, vector<int>& quiet) {
    int n = quiet.size();
    vector<vector<int>> adj(n);
    vector<int> indeg(n, 0);
    for (auto& e : richer) { adj[e[0]].push_back(e[1]); indeg[e[1]]++; }
    vector<int> ans(n);
    queue<int> q;
    for (int u = 0; u < n; u++) {
        ans[u] = u;
        if (indeg[u] == 0) q.push(u);
    }
    while (!q.empty()) {
        int u = q.front(); q.pop();
        for (int v : adj[u]) {
            if (quiet[ans[u]] < quiet[ans[v]]) ans[v] = ans[u];
            if (--indeg[v] == 0) q.push(v);
        }
    }
    return ans;
}
```

**5. Result check.** The answer is `{5, 5, 2, 5, 4, 5, 6, 7}`. The problem promises no cycles, so every person comes out. The cost is O(n + edges).

### Example B: Build a Matrix With Conditions

[LeetCode 2392](https://leetcode.com/problems/build-a-matrix-with-conditions/). Place the numbers 1 to k in a k × k matrix of zeros, one cell each. Each `rowConditions[i] = [a, b]` says a is in a row above b, and each `colConditions[i] = [a, b]` says a is in a column left of b. Return any valid matrix, or an empty one if none exists.
`k = 3`, `rowConditions = {{1, 2}, {3, 2}}`, `colConditions = {{2, 1}, {3, 2}}`

**1. Setup.** The row rules and the column rules don't affect each other. Each set is its own graph on the numbers 1 to k, with a → b.

**2. Key piece.** Sort each graph. A number's position in the row order is its row; its position in the column order is its column. Every number gets a different row and column, so no two collide.

**3. Picture.**

| conditions | order | position of 1, 2, 3 |
| --- | --- | --- |
| rows | 1 3 2 | row 0, row 2, row 1 |
| columns | 3 2 1 | column 2, column 1, column 0 |

```
0 0 1
3 0 0
0 2 0
```

> A node is a number, an edge a → b means a comes before b on one axis, and when a number comes out, it takes the next row or column.

**4. Template.**

```cpp
vector<int> orderOf(int k, vector<vector<int>>& conds) {
    vector<vector<int>> adj(k + 1);
    vector<int> indeg(k + 1, 0);
    for (auto& e : conds) { adj[e[0]].push_back(e[1]); indeg[e[1]]++; }
    queue<int> q;
    for (int u = 1; u <= k; u++)
        if (indeg[u] == 0) q.push(u);
    vector<int> order;
    while (!q.empty()) {
        int u = q.front(); q.pop();
        order.push_back(u);
        for (int v : adj[u])
            if (--indeg[v] == 0) q.push(v);
    }
    return order;
}

vector<vector<int>> buildMatrix(int k, vector<vector<int>>& rowConditions, vector<vector<int>>& colConditions) {
    vector<int> rows = orderOf(k, rowConditions), cols = orderOf(k, colConditions);
    if ((int)rows.size() < k || (int)cols.size() < k) return {};
    vector<int> rowOf(k + 1), colOf(k + 1);
    for (int i = 0; i < k; i++) { rowOf[rows[i]] = i; colOf[cols[i]] = i; }
    vector<vector<int>> m(k, vector<int>(k, 0));
    for (int x = 1; x <= k; x++) m[rowOf[x]][colOf[x]] = x;
    return m;
}
```

**5. Result check.** If the row rules said 1 above 2, 2 above 3, and 3 above 1, only zero numbers would come out of that sort, fewer than k, and the answer is empty. The numbers are 1 to k, so the arrays have k + 1 slots and index 0 is unused.

### Example C: Longest Cycle in a Graph

[LeetCode 2360](https://leetcode.com/problems/longest-cycle-in-a-graph/). Each node i has at most one outgoing edge, to `edges[i]`, or -1 for none. Return the length of the longest cycle, or -1 if there isn't one.
`edges = {3, 3, 4, 2, 3}`

**1. Setup.** Nodes 0 to 4, with the edge i → edges[i].

**2. Key piece.** Run the sort to take out every node that isn't on a cycle. With one outgoing edge per node, a node that's stuck must be on a cycle: its one edge leads to another stuck node. Walk each leftover cycle once to measure it.

**3. Picture.** In-degrees: node 3 has three incoming edges (from 0, 1, 4); nodes 2 and 4 have one; nodes 0 and 1 have none.

| take out | in-degree lowered |
| --- | --- |
| 0 | 3: 3 → 2 |
| 1 | 3: 2 → 1 |

Nodes 2, 3, 4 are left. Walking from 2: 2 → 4 → 3 → 2, length 3.

> A node is a vertex, an edge u → v is its one outgoing edge, and when a node comes out, it's known not to be on a cycle.

**4. Template.**

```cpp
int longestCycle(vector<int>& edges) {
    int n = edges.size();
    vector<int> indeg(n, 0);
    for (int u = 0; u < n; u++)
        if (edges[u] != -1) indeg[edges[u]]++;
    queue<int> q;
    for (int u = 0; u < n; u++)
        if (indeg[u] == 0) q.push(u);
    vector<bool> out(n, false);
    while (!q.empty()) {
        int u = q.front(); q.pop();
        out[u] = true;
        int v = edges[u];
        if (v != -1 && --indeg[v] == 0) q.push(v);
    }
    int best = -1;
    for (int s = 0; s < n; s++) {
        if (out[s]) continue;
        int len = 0, u = s;
        do { out[u] = true; u = edges[u]; len++; } while (u != s);
        best = max(best, len);
    }
    return best;
}
```

**5. Result check.** The answer is 3. Marking each walked node as `out` stops the outer loop from measuring the same cycle again from another of its nodes. When every node comes out, there's no cycle and `best` stays -1. Each node is taken out or walked once: O(n).

## Part 7: Checklist

**Setup**

- [ ] Each edge points from what comes first to what comes second, checked against one pair in words.

**Key piece**

- [ ] You know what an edge means and what happens when a node comes out.
- [ ] Values that flow forward are passed along each edge as its node comes out.

**Picture**

- [ ] You can draw the nodes in layers with every arrow pointing right.

**Template**

- [ ] Every ready node is pushed before the loop.
- [ ] In-degrees are lowered, then checked for 0.

**Result check**

- [ ] Fewer than n nodes out means a cycle, with the empty answer returned.

## Part 8: Self-test

<details>
<summary>1. Why can a node with in-degree 0 always go next?</summary>

Every node that must come before it is already in the order, so placing it now breaks no edge.
</details>

<details>
<summary>2. How does the sort detect a cycle?</summary>

Nodes on a cycle each wait on another node of the cycle, so their in-degrees never reach 0. Fewer than n nodes come out.
</details>

<details>
<summary>3. In Course Schedule, the pair [a, b] means b is a prerequisite of a. Which way does the edge point?</summary>

b → a: b must come first.
</details>

<details>
<summary>4. How do you find the longest chain ending at each node?</summary>

Pass a value forward: when u comes out, set `len[v] = max(len[v], len[u] + 1)` for each edge u → v. By the time v comes out, every chain into it has been counted.
</details>

<details>
<summary>5. How do you find the number of rounds needed if everything ready can run at once?</summary>

Take the queue one level at a time. Each level is one round.
</details>

<details>
<summary>6. The edges are undirected. Topological sort?</summary>

No. An undirected edge says two nodes are connected, not which comes first; each one would act like a cycle of two. Ordering needs directed edges.
</details>

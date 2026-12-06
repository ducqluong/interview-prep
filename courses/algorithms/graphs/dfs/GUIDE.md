# Graphs: DFS

## The whole idea

```
grid (1 = land):        visit order from (0,0):

1 1 0 0 0               (0,0) → down to (1,0) → back, right to (0,1)
1 0 0 1 1               region size: 3
0 0 1 1 0
```

Depth-first search starts at one node and keeps going: to a neighbor, then to that neighbor's neighbor, as deep as it can, backing up only when there's nowhere new to go. A visited mark makes sure each node is entered once. One call from a start node reaches exactly the nodes connected to it. Calling it from every unvisited node splits the whole graph into its connected pieces.

**What's a node, what are its neighbors, and what does each call mark or return?**

| Word | Meaning |
| --- | --- |
| Node | One thing in the graph: a cell, a person, a bomb, a word |
| Edge | A connection between two nodes; directed if it only goes one way |
| Neighbor | A node one edge away |
| Visited | A mark that a node has already been entered, so it's never entered twice |
| Component | A group of nodes all reachable from each other |
| Adjacency list | For each node, the list of its neighbors |

## Part 1: Intuition

### Exploring a cave

You explore a cave with a ball of chalk. At each junction you take a passage you haven't marked, marking it as you go. At a dead end, or when every passage from a junction is already marked, you walk back to the last junction that still has an unmarked passage. When you're back at the entrance with nothing unmarked, you've seen every part of the cave connected to it, and never walked a passage twice.

### What made it work

The brute force runs a separate check for each pair of nodes: O(V × (V + E)). Every node one search reaches is in the same piece, so one search answers for all of them.

1. **The visited mark prevents loops.** Graphs can have cycles, unlike trees. Without the mark, DFS would go around a cycle forever.
2. **Each node and edge is handled once.** A node is entered once, and its edges are looked at once from there: O(nodes + edges).

## Part 2: The template and the routine

### The template

```cpp
vector<bool> seen(n);
void dfs(int u) {
    seen[u] = true;
    for (int v : adj[u])
        if (!seen[v]) dfs(v);
}
// components: call dfs from every node that isn't seen yet
```

On a grid, the neighbors are the four adjacent cells, and the "seen" mark can be written into the grid itself:

```cpp
int dr[4] = {1, -1, 0, 0}, dc[4] = {0, 0, 1, -1};
void dfsGrid(vector<vector<char>>& g, int r, int c) {
    if (r < 0 || c < 0 || r >= (int)g.size() || c >= (int)g[0].size() || g[r][c] != '1') return;
    g[r][c] = '#';                                  // mark as seen
    for (int d = 0; d < 4; d++) dfsGrid(g, r + dr[d], c + dc[d]);
}
```

Every marked node is reachable from the start, and a node is marked before any of its neighbors are tried. So no node is entered twice.

### The routine

1. **Setup.** Model the graph: what's a node, what's an edge, is it directed? Build the adjacency list, or use the grid.
2. **Key piece.** What each call marks or returns. This is where all the thinking goes.
3. **Picture.** Paint the region each call reaches.
4. **Template.** Mark on entry; recurse on unvisited neighbors; loop over every start for components.
5. **Result check.** What's counted, and whether the recursion can get too deep.

Before any code, fill in one sentence:

```cpp
// A node is ___, its neighbors are ___, and each call marks or returns ___.
```

### One run

Find the size of the land region containing cell (0, 0) in the grid drawn above.

1. **Setup.** A node is a land cell; its neighbors are the land cells above, below, left, and right.
2. **Key piece.** Each call returns 1 plus the sizes its neighbors return.
3. **Picture.** The calls, in the order cells are entered:

   | enter | returns |
   | --- | --- |
   | (0, 0) | 1 + 1 (from (1, 0)) + 1 (from (0, 1)) = 3 |
   | (1, 0) | 1: every neighbor is water, outside, or seen |
   | (0, 1) | 1 |

4. **Template.** Each cell is marked before its neighbors are tried, so (0, 0) isn't re-entered from (1, 0).
5. **Result check.** The size is 3. The cells (1, 3), (1, 4), (2, 2), (2, 3) form a separate region that this call never touches.

> A node is a land cell, its neighbors are the adjacent land cells, and each call marks its cell and returns the size it reached.

## Part 3: The routine, step by step

### Step 1: Setup

#### Every graph problem starts with modeling

Graph problems rarely say "graph." Find the nodes and edges first:

| The problem has | Nodes | Edges |
| --- | --- | --- |
| A grid | cells | adjacent cells |
| People and friendships, cities and roads | the people, the cities | the given pairs |
| Things that trigger other things, like bombs | the things | "A reaches B": usually directed |
| Equations like a / b = 2 | the variables | the equations, with weights |

#### Build an adjacency list from an edge list

```cpp
vector<vector<int>> adj(n);
for (auto& e : edges) {
    adj[e[0]].push_back(e[1]);
    adj[e[1]].push_back(e[0]);     // leave this out for a directed graph
}
```

### Step 2: Key piece

This is where all the thinking goes.

#### What a call can mark or return

| The question | Each call |
| --- | --- |
| Is there a path from A to B? | marks; check `seen[B]` afterward |
| How many components? | marks; count the calls made from the outer loop |
| How big is each component? | returns its size |
| Does the region touch the edge, or meet some condition? | returns a flag, combined with `&&` or `\|\|` |
| Copy the graph | creates the copy of each node, stored in a map |

#### Regions touching the border: start from the border

To find regions that *don't* touch the edge of a grid, first run DFS from every border cell to mark everything that does. Whatever is left unmarked is enclosed (Example A).

#### Directed graphs: run from each start

In a directed graph, "A reaches B" doesn't mean "B reaches A," so components don't capture reachability. To count what each node reaches, run a fresh DFS from each node (Example C).

### Step 3: Picture

Paint the grid, or color the nodes, as each call reaches them. A component is one color. Two cells in different colors were never connected.

### Step 4: Template

#### Mark on entry, before the neighbors

Marking a node *before* looping over its neighbors means a cycle that comes back to it finds it already visited. Marking after would loop forever.

#### Iterative DFS for very deep graphs

Recursion uses one stack frame per level. A 1000 × 1000 grid that's all land can recurse a million levels deep and crash. Use an explicit stack instead:

```cpp
stack<int> st;
st.push(start); seen[start] = true;
while (!st.empty()) {
    int u = st.top(); st.pop();
    for (int v : adj[u])
        if (!seen[v]) { seen[v] = true; st.push(v); }   // mark when pushing
}
```

### Step 5: Result check

#### Count with the outer loop

The number of components is the number of times the outer loop starts a new DFS. Count there, not inside the recursion.

#### Restore the input if needed

Writing marks into the grid changes it. If the grid must stay the same, use a separate `seen` array.

## Part 4: Cost and how to say it

#### Cost = every node and edge once

O(V + E) time, where V is the number of nodes and E the number of edges. On a grid, that's O(rows × cols). Space is O(V) for the visited marks, plus the recursion depth.

#### What it's called

| Name | Shape |
| --- | --- |
| DFS, depth-first search | go deep, back up when stuck |
| Flood fill | DFS on a grid |
| Connected components | one DFS per unvisited start |

#### In two sentences

> DFS goes as deep as it can from a start node, marking each node on entry so cycles can't trap it, which reaches exactly the nodes connected to the start. Running it from every unvisited node splits the graph into components, in O(V + E) time.

## Part 5: Recognizing it

| What you see in the problem | It's DFS |
| --- | --- |
| Islands, regions, or areas in a grid | Flood fill |
| Is there a path? Are these connected? | One DFS from the start |
| How many groups? | One DFS per unvisited node |
| Regions that do or don't touch the border | DFS from the border first |
| What does each node reach, in a directed graph | One DFS per start |
| Copy a graph | DFS with a map from old nodes to copies |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The fewest steps between two nodes | [Graphs: BFS](../bfs/GUIDE.md) |
| Connections arrive over time | [Graphs: union-find](../union-find/GUIDE.md) |
| Prerequisites, or an order that respects dependencies | [Graphs: topological sort](../topological-sort/GUIDE.md) |
| Listing every path, not just reaching nodes | [Backtracking](../../backtracking/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Number of Closed Islands | Start from the border |
| B. Count Unreachable Pairs of Nodes in an Undirected Graph | Return component sizes |
| C. Detonate the Maximum Bombs | A directed graph: one DFS per start |

### Example A: Number of Closed Islands

[LeetCode 1254](https://leetcode.com/problems/number-of-closed-islands/). Here 0 is land and 1 is water. A closed island is a land region that doesn't touch the grid's border. Count them.

```
1 1 1 1 1 1 1 0
1 0 0 0 0 1 1 0
1 0 1 0 1 1 1 0
1 0 0 0 0 1 0 1
1 1 1 1 1 1 1 0
```

**1. Setup.** A node is a land cell; its neighbors are adjacent land cells.

**2. Key piece.** First, flood every region that touches the border, turning it into water. Every land region left is closed; count them with a second pass.

**3. Picture.** The border floods remove the land in the right column. Two regions remain: the large loop in the middle, and the single cell at row 3, column 6.

> A node is a land cell, its neighbors are adjacent land cells, and each call marks its whole region as water.

**4. Template.**

```cpp
void sink(vector<vector<int>>& g, int r, int c) {
    if (r < 0 || c < 0 || r >= (int)g.size() || c >= (int)g[0].size() || g[r][c] != 0) return;
    g[r][c] = 1;                                     // mark: now water
    sink(g, r + 1, c); sink(g, r - 1, c); sink(g, r, c + 1); sink(g, r, c - 1);
}

int closedIsland(vector<vector<int>>& grid) {
    int R = grid.size(), C = grid[0].size();
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++)
            if (r == 0 || c == 0 || r == R - 1 || c == C - 1) sink(grid, r, c);   // border regions
    int count = 0;
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++)
            if (grid[r][c] == 0) { count++; sink(grid, r, c); }
    return count;
}
```

**5. Result check.** The answer is 2. Each region is counted once, by the outer loop, at the moment its first cell is found.

### Example B: Count Unreachable Pairs of Nodes in an Undirected Graph

[LeetCode 2316](https://leetcode.com/problems/count-unreachable-pairs-of-nodes-in-an-undirected-graph/). Count the pairs of nodes with no path between them.
`n = 7`, `edges = {{0, 2}, {0, 5}, {2, 4}, {1, 6}, {5, 4}}`

**1. Setup.** Nodes 0 to 6; undirected edges.

**2. Key piece.** Each DFS returns its component's size. Two nodes are unreachable exactly when they're in different components. Going through the components in order, each one pairs with every node not yet counted.

**3. Picture.** The components are `{0, 2, 4, 5}`, `{1, 6}`, and `{3}`.

| component size | nodes left after it | new pairs | total |
| --- | --- | --- | --- |
| 4 | 3 | 12 | 12 |
| 2 | 1 | 2 | 14 |
| 1 | 0 | 0 | 14 |

> A node is a vertex, its neighbors are the vertices it shares an edge with, and each call returns the size of what it reached.

**4. Template.**

```cpp
long long countPairs(int n, vector<vector<int>>& edges) {
    vector<vector<int>> adj(n);
    for (auto& e : edges) { adj[e[0]].push_back(e[1]); adj[e[1]].push_back(e[0]); }
    vector<bool> seen(n, false);
    function<long long(int)> size = [&](int u) {
        seen[u] = true;
        long long s = 1;
        for (int v : adj[u]) if (!seen[v]) s += size(v);
        return s;
    };
    long long pairs = 0, left = n;
    for (int u = 0; u < n; u++) {
        if (seen[u]) continue;
        long long s = size(u);
        left -= s;
        pairs += s * left;                          // this component with every node not yet counted
    }
    return pairs;
}
```

**5. Result check.** The answer is 14. With n up to 10^5, pairs can reach about 5 × 10^9, so they're `long long`.

### Example C: Detonate the Maximum Bombs

[LeetCode 2101](https://leetcode.com/problems/detonate-the-maximum-bombs/). Each bomb is `[x, y, r]`. Detonating a bomb sets off every bomb within its radius, which sets off others in turn. Detonate one bomb; return the most bombs that can go off.
`bombs = {{1, 2, 3}, {2, 3, 1}, {3, 4, 2}, {4, 5, 3}, {5, 6, 4}}`

**1. Setup.** A node is a bomb. There's a directed edge from i to j if j is within i's radius: a big bomb reaches a small one without the reverse being true. Compare squared distances to avoid floating point.

**2. Key piece.** Reachability is directed, so run a separate DFS from every bomb and count what it reaches.

**3. Picture.**

| start | bombs reached | count |
| --- | --- | --- |
| 0 | 0, 1, 2, 3, 4 | 5 |
| 1 | 1 | 1 |
| 2 | 2, 1, 3, 4 | 4 |
| 3 | 3, 1, 2, 4 | 4 |
| 4 | 4, 2, 3, 1 | 4 |

> A node is a bomb, its neighbors are the bombs inside its radius, and each search counts the bombs it reaches.

**4. Template.**

```cpp
int maximumDetonation(vector<vector<int>>& bombs) {
    int n = bombs.size();
    vector<vector<int>> adj(n);
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) {
            long long dx = bombs[i][0] - bombs[j][0], dy = bombs[i][1] - bombs[j][1];
            long long r = bombs[i][2];
            if (i != j && dx * dx + dy * dy <= r * r) adj[i].push_back(j);
        }
    int best = 0;
    for (int s = 0; s < n; s++) {
        vector<bool> seen(n, false);
        stack<int> st;
        st.push(s); seen[s] = true;
        int count = 0;
        while (!st.empty()) {
            int u = st.top(); st.pop();
            count++;
            for (int v : adj[u]) if (!seen[v]) { seen[v] = true; st.push(v); }
        }
        best = max(best, count);
    }
    return best;
}
```

**5. Result check.** The answer is 5. Each search is O(n²) on a graph with up to n² edges, so all n searches are O(n³): fine for the problem's n ≤ 100. The squared distances need `long long`.

## Part 7: Checklist

**Setup**

- [ ] Nodes and edges are named, and you know whether edges are directed.

**Key piece**

- [ ] You know what each call marks or returns.
- [ ] "Touches the border" problems start from the border.

**Picture**

- [ ] You can paint each component a different color.

**Template**

- [ ] Each node is marked on entry, or when pushed, never after its neighbors.
- [ ] Very deep searches use an explicit stack.

**Result check**

- [ ] Components are counted in the outer loop.

## Part 8: Self-test

<details>
<summary>1. Why does DFS on a graph need a visited mark when tree recursion doesn't?</summary>

Graphs can have cycles. Without the mark, a search can come back to a node it's already in and loop forever.
</details>

<details>
<summary>2. How do you count connected components?</summary>

Loop over every node; whenever one isn't visited, start a DFS from it and add one to the count.
</details>

<details>
<summary>3. How do you find the regions that don't touch the border?</summary>

First run DFS from every border cell to mark all regions that do touch it. Whatever land is left is enclosed.
</details>

<details>
<summary>4. Why run a separate search from each node in a directed graph?</summary>

Reachability goes one way: A reaching B doesn't mean B reaches A, so one search can't answer for every start.
</details>

<details>
<summary>5. When should DFS be iterative?</summary>

When the search can go very deep, like an all-land 1000 × 1000 grid, and recursion would overflow the call stack.
</details>

<details>
<summary>6. Is there a path from A to B, and how few steps does it take? DFS?</summary>

DFS answers whether a path exists, but the first path it finds can be long. For the fewest steps, use BFS.
</details>

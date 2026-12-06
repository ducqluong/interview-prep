# Graphs: BFS

## The whole idea

```
grid (# = wall):        distance from (0,0):

. . #                   0  1  -
# . .                   -  2  3
. . .                   4  3  4
```

Breadth-first search finds the fewest steps from a start to everything else, when every step costs the same. It visits nodes in rings: first the start, then everything one step away, then everything two steps away. A queue keeps the rings in order. The first time a node is reached, it's reached by a shortest path, so its distance is written once and never changed.

**What's a state, what are its neighbors, and where does the search start?**

| Word | Meaning |
| --- | --- |
| State | One node of the search: a cell, a word, or a cell plus extra facts like a remaining budget |
| Neighbor | A state one step away |
| Level | All the states the same number of steps from the start |
| Distance | The fewest steps from the start; -1 until the state is reached |
| Source | A state the search starts from; there can be several |

## Part 1: Intuition

### A ripple in a pond

Drop a stone in a pond. The ripple reaches every point one meter away before any point two meters away. The first moment the ripple touches a leaf, that's the shortest distance to the leaf: no later ripple can reach it sooner. Two stones dropped at once make two ripples, and each point is touched first by whichever stone is closer.

### What made it work

The brute force tries every path and keeps the shortest: exponentially many. A state reached a second time is reached by a path at least as long, so exploring on from it again is waste.

1. **The queue keeps the levels in order.** Every state at distance d is taken out before any state at distance d + 1, because the d + 1 states are added behind them.
2. **First reached is shortest.** When a state is first reached from a state at distance d, nothing can reach it in fewer than d + 1 steps, or it would have been reached at an earlier level.

## Part 2: The template and the routine

### The template

```cpp
vector<int> bfs(vector<vector<int>>& adj, int start) {
    vector<int> dist(adj.size(), -1);
    queue<int> q;
    dist[start] = 0; q.push(start);
    while (!q.empty()) {
        int u = q.front(); q.pop();
        for (int v : adj[u])
            if (dist[v] == -1) { dist[v] = dist[u] + 1; q.push(v); }
    }
    return dist;
}
```

`dist` does two jobs: it's the answer and the visited mark. A state is marked the moment it's pushed.

On a grid, the neighbors are the four adjacent open cells:

```cpp
int gridSteps(vector<string>& g, int sr, int sc, int tr, int tc) {
    int R = g.size(), C = g[0].size();
    int dr[4] = {1, -1, 0, 0}, dc[4] = {0, 0, 1, -1};
    vector<vector<int>> dist(R, vector<int>(C, -1));
    queue<pair<int, int>> q;
    dist[sr][sc] = 0; q.push({sr, sc});
    while (!q.empty()) {
        auto [r, c] = q.front(); q.pop();
        for (int d = 0; d < 4; d++) {
            int nr = r + dr[d], nc = c + dc[d];
            if (nr < 0 || nc < 0 || nr >= R || nc >= C || g[nr][nc] == '#' || dist[nr][nc] != -1) continue;
            dist[nr][nc] = dist[r][c] + 1;
            q.push({nr, nc});
        }
    }
    return dist[tr][tc];
}
```

The queue holds states in order of distance, with at most two distances in it at once: d and d + 1. Every state with a `dist` already has its final distance.

### The routine

1. **Setup.** Choose the state and the sources. Every source goes in the queue with distance 0.
2. **Key piece.** The neighbors of a state: what one step can change. This is where all the thinking goes.
3. **Picture.** Write the distance on each state, level by level.
4. **Template.** Pop the front; push every unreached neighbor with distance + 1.
5. **Result check.** Read the distance you need, and handle -1 for unreachable states.

Before any code, fill in one sentence:

```cpp
// A state is ___, its neighbors are ___, and the search starts from ___.
```

### One run

Find the fewest steps from the top-left to the bottom-right of the grid drawn above.

1. **Setup.** A state is an open cell. The source is (0, 0).
2. **Key piece.** The neighbors are the open cells above, below, left, and right.
3. **Picture.** The queue, in the order cells are taken out:

   | pop | distance | pushes |
   | --- | --- | --- |
   | (0, 0) | 0 | (0, 1) |
   | (0, 1) | 1 | (1, 1) |
   | (1, 1) | 2 | (2, 1), (1, 2) |
   | (2, 1) | 3 | (2, 2), (2, 0) |
   | (1, 2) | 3 | nothing new |
   | (2, 2) | 4 | nothing new |
   | (2, 0) | 4 | nothing new |

4. **Template.** (2, 2) is reached first from (2, 1), so (1, 2) finds it already marked and doesn't push it again.
5. **Result check.** The answer is 4. The cells (0, 2) and (1, 0) are walls and keep -1.

> A state is an open cell, its neighbors are the adjacent open cells, and the search starts from the top-left.

## Part 3: The routine, step by step

### Step 1: Setup

#### The state is everything that decides what happens next

If two visits to the same cell can have different futures, they're different states. A cell reached with 2 walls left to break isn't the same as that cell with 0 walls left. Add the extra fact to the state, and `dist` gets one more dimension (Example B).

#### Many sources: push them all at distance 0

To find the distance from each cell to the *nearest* of many sources, push every source before the loop starts. The ripples spread together, and each cell is reached first by its closest source. One search costs the same as a search from one source (Example A).

#### Choose the node that keeps the graph small

The obvious node isn't always the best one. When riding a bus connects every stop on its route, making the stops the nodes creates an edge between every pair of stops on a route. Making the buses the nodes keeps it small (Example C).

### Step 2: Key piece

This is where all the thinking goes.

#### What a step can be

| The problem has | A state | Its neighbors |
| --- | --- | --- |
| A grid | a cell | the 4, or 8, adjacent open cells |
| A word list | a word | the words one letter different |
| A lock or puzzle | the current setting | every setting one move away |
| A board with jumps | a square | the squares one roll reaches, after any jump |
| A cell plus a budget | (cell, budget left) | adjacent cells, with the budget spent if the move uses it |

#### Build neighbors on the fly

For a word or a lock, don't build the whole graph first. Generate a state's neighbors when it's popped: change each position to each possible value, and keep the results that are allowed.

### Step 3: Picture

Write each state's distance on it, ring by ring. On a grid, the numbers spread out from the sources like the ripple. Two adjacent states never differ by more than 1.

### Step 4: Template

#### Mark when you push, not when you pop

If a state is marked only when popped, several neighbors can push it before that happens. The queue fills with copies, and on a large grid it can blow up. Writing `dist` at push time means each state enters the queue once.

#### When you need the level number, process one level at a time

Some problems act on a whole level at once, like counting minutes. Take the queue's size at the start of each level and pop exactly that many:

```cpp
int levels(vector<vector<int>>& adj, int start) {
    vector<bool> seen(adj.size(), false);
    queue<int> q;
    seen[start] = true; q.push(start);
    int steps = -1;
    while (!q.empty()) {
        steps++;                                     // the level being popped
        for (int k = q.size(); k > 0; k--) {
            int u = q.front(); q.pop();
            for (int v : adj[u])
                if (!seen[v]) { seen[v] = true; q.push(v); }
        }
    }
    return steps;
}
```

This returns the number of levels after the first: the distance to the farthest reachable node. The `dist` array gives the same numbers; use whichever reads more simply.

#### Stop early at the target

When only one target matters, return its distance the moment it's pushed. Nothing popped later can improve it.

### Step 5: Result check

#### Unreachable states keep -1

Return -1, or whatever the problem asks, for a target nobody reached. A start that's blocked, like a wall in the start cell, is the same case.

#### The start may already be the target

If the source is the target, the answer is 0, before any step. Check it first when the template only returns on push (Example C).

## Part 4: Cost and how to say it

#### Cost = number of states × neighbors per state

Each state is pushed once, and its neighbors are looked at once. That's O(V + E) for a graph, O(rows × cols) for a grid, and O(states × moves) when neighbors are generated: a word of length L over 26 letters has 26 × L candidates. Space is O(states) for `dist` and the queue.

#### What it's called

| Name | Shape |
| --- | --- |
| BFS, breadth-first search | a queue, one level at a time |
| Multi-source BFS | every source pushed at distance 0 |
| BFS over states | the node includes extra facts |

#### In two sentences

> BFS takes states from a queue in order of distance, so the first time it reaches a state is by a shortest path, and each state is marked when pushed so it's handled once. It finds the fewest steps when every step costs the same, in O(V + E) time.

## Part 5: Recognizing it

| What you see in the problem | It's BFS |
| --- | --- |
| The fewest steps, moves, or minutes | One search from the start |
| Something spreads from several places at once | Many sources at distance 0 |
| The distance from each cell to the nearest X | Many sources: every X |
| Turn one word or setting into another | States generated on the fly |
| A limit on special moves, like walls you can break | The limit goes in the state |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Steps cost different amounts | [Graphs: shortest paths](../shortest-paths/GUIDE.md) |
| Only whether a path exists, or the size of a region | [Graphs: DFS](../dfs/GUIDE.md) |
| A tree, level by level | [Trees: level order](../../trees/level-order/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. As Far from Land as Possible | Many sources at once |
| B. Shortest Path with Alternating Colors | The state includes the last edge's color |
| C. Bus Routes | Search over buses, not stops |

### Example A: As Far from Land as Possible

[LeetCode 1162](https://leetcode.com/problems/as-far-from-land-as-possible/). In an n × n grid, 1 is land and 0 is water. Find the water cell whose nearest land is farthest away, and return that distance in steps. If there's no land or no water, return -1.

```
1 0 0
0 0 0
0 0 0
```

**1. Setup.** A state is a cell. Every land cell is a source.

**2. Key piece.** The neighbors are the adjacent cells. Running from all the land at once gives each water cell the distance to its nearest land; the answer is the largest.

**3. Picture.** The levels, then the distances:

| level | cells reached |
| --- | --- |
| 0 | (0, 0) |
| 1 | (0, 1), (1, 0) |
| 2 | (0, 2), (1, 1), (2, 0) |
| 3 | (1, 2), (2, 1) |
| 4 | (2, 2) |

```
0 1 2
1 2 3
2 3 4
```

> A state is a cell, its neighbors are the adjacent cells, and the search starts from every land cell.

**4. Template.**

```cpp
int maxDistance(vector<vector<int>>& grid) {
    int n = grid.size();
    int dr[4] = {1, -1, 0, 0}, dc[4] = {0, 0, 1, -1};
    vector<vector<int>> dist(n, vector<int>(n, -1));
    queue<pair<int, int>> q;
    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++)
            if (grid[r][c] == 1) { dist[r][c] = 0; q.push({r, c}); }
    int best = -1;
    while (!q.empty()) {
        auto [r, c] = q.front(); q.pop();
        for (int d = 0; d < 4; d++) {
            int nr = r + dr[d], nc = c + dc[d];
            if (nr < 0 || nc < 0 || nr >= n || nc >= n || dist[nr][nc] != -1) continue;
            dist[nr][nc] = dist[r][c] + 1;
            best = max(best, dist[nr][nc]);
            q.push({nr, nc});
        }
    }
    return best;
}
```

**5. Result check.** The answer is 4. With no water, nothing is ever pushed after the sources, so `best` stays -1. With no land, the queue starts empty and `best` is -1 again. Running a separate search from each water cell would be O(n⁴); one search from all the land is O(n²).

### Example B: Shortest Path with Alternating Colors

[LeetCode 1129](https://leetcode.com/problems/shortest-path-with-alternating-colors/). A directed graph has red edges and blue edges. For every node, find the fewest edges on a path from node 0 whose colors alternate, or -1 if there's none.
`n = 5`, `red = {{0, 1}, {1, 2}, {2, 3}, {3, 4}}`, `blue = {{1, 2}, {2, 3}, {3, 1}}`

**1. Setup.** Reaching node 1 by a red edge and by a blue edge have different futures: the next edge must be the other color. So a state is (node, color of the last edge). The sources are (0, red) and (0, blue), both at distance 0, since the first edge can be either color.

**2. Key piece.** The neighbors of (u, red) are (v, blue) for each blue edge u → v, and the other way around.

**3. Picture.**

| pop | distance | pushes |
| --- | --- | --- |
| (0, red) | 0 | nothing: 0 has no blue edge |
| (0, blue) | 0 | (1, red) |
| (1, red) | 1 | (2, blue) |
| (2, blue) | 2 | (3, red) |
| (3, red) | 3 | (1, blue) |
| (1, blue) | 4 | (2, red) |
| (2, red) | 5 | (3, blue) |
| (3, blue) | 6 | (4, red) |
| (4, red) | 7 | nothing |

Node 4 is only reachable by a red edge from 3, which needs to arrive at 3 by blue. That forces a trip around the cycle 1 → 2 → 3 → 1. Each node's answer is the smaller of its two distances: `{0, 1, 2, 3, 7}`.

> A state is a node with the color of the edge that reached it, its neighbors are along edges of the other color, and the search starts from node 0 with both colors.

**4. Template.**

```cpp
vector<int> shortestAlternatingPaths(int n, vector<vector<int>>& redEdges, vector<vector<int>>& blueEdges) {
    vector<vector<int>> adj[2] = {vector<vector<int>>(n), vector<vector<int>>(n)};   // 0 = red, 1 = blue
    for (auto& e : redEdges) adj[0][e[0]].push_back(e[1]);
    for (auto& e : blueEdges) adj[1][e[0]].push_back(e[1]);
    vector<array<int, 2>> dist(n, {-1, -1});
    queue<pair<int, int>> q;                         // (node, color of the last edge)
    dist[0] = {0, 0}; q.push({0, 0}); q.push({0, 1});
    while (!q.empty()) {
        auto [u, c] = q.front(); q.pop();
        int next = 1 - c;
        for (int v : adj[next][u])
            if (dist[v][next] == -1) { dist[v][next] = dist[u][c] + 1; q.push({v, next}); }
    }
    vector<int> ans(n);
    for (int u = 0; u < n; u++) {
        auto [a, b] = dist[u];
        ans[u] = (a == -1) ? b : (b == -1) ? a : min(a, b);
    }
    return ans;
}
```

**5. Result check.** The answer is `{0, 1, 2, 3, 7}`. A node whose two distances are both -1 is unreachable and stays -1. Doubling the state doubles the cost: O(2 × (n + edges)).

### Example C: Bus Routes

[LeetCode 815](https://leetcode.com/problems/bus-routes/). `routes[i]` lists the stops bus i loops through. Starting at stop `source`, find the fewest buses to take to reach stop `target`, or -1.
`routes = {{1, 2, 7}, {3, 6, 7}}`, `source = 1`, `target = 6`

**1. Setup.** The question counts buses, so a state is a bus. The sources are the buses that stop at `source`, each at distance 1: you've boarded one bus. Build a map from each stop to the buses that serve it.

**2. Key piece.** The neighbors of a bus are the other buses that share one of its stops. A stop that's already been looked at is skipped, so each stop's bus list is read once.

**3. Picture.**

| pop | buses taken | its stops | pushes |
| --- | --- | --- | --- |
| bus 0 | 1 | 1, 2, 7 | bus 1, through stop 7 |
| bus 1 | 2 | 3, 6, 7 | stop 6 is the target |

> A state is a bus, its neighbors are the buses sharing a stop with it, and the search starts from the buses at the source stop.

**4. Template.**

```cpp
int numBusesToDestination(vector<vector<int>>& routes, int source, int target) {
    if (source == target) return 0;
    unordered_map<int, vector<int>> busesAt;
    for (int b = 0; b < (int)routes.size(); b++)
        for (int s : routes[b]) busesAt[s].push_back(b);
    vector<int> dist(routes.size(), -1);
    unordered_set<int> stopSeen = {source};
    queue<int> q;
    for (int b : busesAt[source]) { dist[b] = 1; q.push(b); }
    while (!q.empty()) {
        int b = q.front(); q.pop();
        for (int s : routes[b]) {
            if (s == target) return dist[b];
            if (!stopSeen.insert(s).second) continue;
            for (int nb : busesAt[s])
                if (dist[nb] == -1) { dist[nb] = dist[b] + 1; q.push(nb); }
        }
    }
    return -1;
}
```

**5. Result check.** The answer is 2. The early `source == target` check matters: without it, the search would answer 1. Each stop's list is read once and each bus is popped once, so the cost is O(total stops on all routes). With stops as the nodes, one route of 10⁵ stops would make about 5 × 10⁹ edges.

## Part 7: Checklist

**Setup**

- [ ] The state holds everything that decides the next move.
- [ ] Every source is pushed at distance 0 before the loop.
- [ ] The node choice keeps the graph small.

**Key piece**

- [ ] You can list a state's neighbors, generated on the fly if needed.

**Picture**

- [ ] You can write the distances ring by ring on a small example.

**Template**

- [ ] Each state is marked when pushed, not when popped.
- [ ] Steps all cost the same; otherwise it's shortest paths.

**Result check**

- [ ] Unreachable targets return -1.
- [ ] A start that's already the target returns 0.

## Part 8: Self-test

<details>
<summary>1. Why is the first time BFS reaches a state a shortest path?</summary>

The queue hands out states in order of distance. If a shorter path existed, the state would have been reached at that earlier level.
</details>

<details>
<summary>2. Why mark a state when it's pushed rather than when it's popped?</summary>

Marking on pop lets several neighbors push the same state before it's popped, filling the queue with copies. Marking on push puts each state in the queue once.
</details>

<details>
<summary>3. How do you find each cell's distance to the nearest of many targets?</summary>

Push every target at distance 0 before the loop and run one search. Each cell is reached first by its closest target.
</details>

<details>
<summary>4. When does a cell need to be more than one state?</summary>

When reaching it in different ways leads to different futures: a different budget left, or a different color required next.
</details>

<details>
<summary>5. When does BFS give the wrong answer for a shortest path?</summary>

When steps cost different amounts. A path with more steps can be cheaper, and BFS only counts steps.
</details>

<details>
<summary>6. Fewest steps on a grid, but some cells cost 2 to enter. Plain BFS?</summary>

No: steps no longer cost the same, so the first time a cell is reached isn't always the cheapest. Use Dijkstra, or turn each 2-cost cell into two 1-cost steps.
</details>

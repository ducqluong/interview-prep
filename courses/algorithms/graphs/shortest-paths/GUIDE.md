# Graphs: Shortest Paths

## The whole idea

```
edges:  0→1 (4)   0→2 (1)   2→1 (2)   1→3 (1)   2→3 (5)

fewest edges to 1:    0→1       cost 4
cheapest path to 1:   0→2→1     cost 3
```

When steps cost different amounts, the path with the fewest steps isn't always the cheapest, so BFS gives the wrong answer. Dijkstra's algorithm fixes this by swapping BFS's queue for a min-heap: it always takes out the cheapest node found so far. When a node comes out of the heap, no cheaper path to it can exist, because every other path would go through a node that costs at least as much already. Its distance is final.

**What's a state, what does a step cost, and how do costs combine along a path?**

| Word | Meaning |
| --- | --- |
| Weight | The cost of one edge |
| Distance | The cost of the cheapest path found so far from the source |
| Relax | Try a path through u to v; if it's cheaper, lower v's distance and push v |
| Settled | Taken out of the heap with its final distance |
| Stale entry | A heap entry with a higher cost than the node's current distance |

## Part 1: Intuition

### Water through pipes

Pour water into a network of pipes at one point, where each pipe takes some number of seconds to fill. The water reaches junctions in order of how long it takes to get there. The first time water arrives at a junction, it came by the fastest route: any other route is still filling a pipe somewhere behind. The heap is a list of junctions the water is heading for, with arrival times, and the earliest arrival always happens next.

### What made it work

The brute force tries every path: exponentially many. Relaxing every edge again and again, round after round, is O(V × E). Once the cheapest unsettled node is known, its distance can't improve, so its edges only need trying once.

1. **The cheapest unsettled node can't get cheaper.** Any other path to it would leave the settled nodes through some node that already costs at least as much, and weights are never negative.
2. **Each edge is relaxed once.** A node is processed once, when it settles, and its edges are tried then. Extra heap entries are skipped as stale.

## Part 2: The template and the routine

### The template

```cpp
vector<long long> dijkstra(vector<vector<pair<int, int>>>& adj, int src) {
    vector<long long> dist(adj.size(), LLONG_MAX);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    dist[src] = 0; pq.push({0, src});
    while (!pq.empty()) {
        auto [d, u] = pq.top(); pq.pop();
        if (d > dist[u]) continue;                   // stale entry
        for (auto [v, w] : adj[u])
            if (d + w < dist[v]) { dist[v] = d + w; pq.push({dist[v], v}); }
    }
    return dist;
}
```

`adj[u]` holds `{v, w}` pairs: an edge from u to v with weight w. `greater<>` turns the heap into a min-heap, so `top()` is the cheapest entry.

Nodes settle in order of distance, and a settled node's distance is final. Every other node's `dist` is the cheapest path found so far.

### The routine

1. **Setup.** Choose the state and the source, and build the weighted adjacency list.
2. **Key piece.** What a step costs and how costs combine along a path. This is where all the thinking goes.
3. **Picture.** Settle nodes one at a time, cheapest first, writing each final distance.
4. **Template.** Pop the cheapest; skip it if stale; relax its edges.
5. **Result check.** Read the distance you need; an unreached node is still at infinity.

Before any code, fill in one sentence:

```cpp
// A state is ___, a step costs ___, and a path's cost is ___ of its steps.
```

### One run

Find the cheapest path from 0 to every node in the graph drawn above.

1. **Setup.** Nodes 0 to 3, source 0, directed weighted edges.
2. **Key piece.** A step costs its weight; a path costs the sum.
3. **Picture.**

   | pop | settled? | relaxed | heap after |
   | --- | --- | --- | --- |
   | (0, node 0) | yes | dist[1] = 4, dist[2] = 1 | (1, 2), (4, 1) |
   | (1, node 2) | yes | dist[1] = 3, dist[3] = 6 | (3, 1), (4, 1), (6, 3) |
   | (3, node 1) | yes | dist[3] = 4 | (4, 1), (4, 3), (6, 3) |
   | (4, node 1) | stale | | (4, 3), (6, 3) |
   | (4, node 3) | yes | | (6, 3) |
   | (6, node 3) | stale | | |

4. **Template.** Node 1 was pushed twice, at 4 and at 3. The cheaper entry came out first; the other was skipped.
5. **Result check.** The distances are `{0, 3, 1, 4}`.

> A state is a node, a step costs its edge's weight, and a path's cost is the sum of its steps.

## Part 3: The routine, step by step

### Step 1: Setup

#### The nodes are the places where something happens

When moving through open space, don't make every point a node. The only places a choice is made are the start, the target, and the ends of anything special, like a shortcut. Make those the nodes, and compute the cost between any two of them directly (Example C).

#### Distances to the target: reverse the graph

To know the cheapest path from every node *to* one target, reverse every edge and run once from the target. One run replaces n runs (Example B).

#### Extra facts go in the state

The state is everything that decides what happens next. If two arrivals at the same node have different futures, they're different states: reaching a city with 2 stops left isn't the same as reaching it with 0, because only one can still fly on. The heap then holds the whole state, and `dist` gets a dimension per fact.

### Step 2: Key piece

This is where all the thinking goes.

#### How costs can combine

| A path's cost is | Relax with | Pop |
| --- | --- | --- |
| the sum of its weights | `d + w` | the smallest |
| its largest single step | `max(d, w)` | the smallest |
| the product of probabilities | `d * p` | the largest |

#### Costs must never improve as a path gets longer

Dijkstra settles a node for good when it pops. That's only safe if adding a step can never make a path cheaper: weights of at least 0 for a sum, probabilities of at most 1 for a product. With a negative weight, a settled node could still get cheaper later, and the answer is wrong.

#### Conditions on arrival go in the relax check

If a node can only be entered under some condition, like arriving before a deadline, test it before lowering the distance. A path that breaks the condition doesn't count (Example A).

### Step 3: Picture

Draw the settled nodes as a growing region around the source. Each pop adds the cheapest node on its edge. Distances only go up in the order nodes settle.

### Step 4: Template

#### Skip stale entries

The heap can hold several entries for one node: one each time its distance dropped. Only the cheapest matches `dist[u]`. `if (d > dist[u]) continue;` skips the rest, so each node's edges are relaxed once.

#### Stop when the target pops, not when it's pushed

In BFS, the first push of a node is final. Here it isn't: a cheaper path to the target can be found after it's first pushed. The target's distance is final only when it pops.

#### Use `long long` for distances

Sums of up to 10⁵ edges of weight up to 10⁹ overflow `int`. Starting `dist` at `LLONG_MAX` is safe because the stale check runs before any addition, and `d + w` is only computed for a settled `d`.

### Step 5: Result check

#### Unreached nodes stay at infinity

A node no path reaches keeps `LLONG_MAX`. Convert it to -1, or whatever the problem asks, before returning. Read the largest finite distance for "how long until everything is reached."

## Part 4: Cost and how to say it

#### Cost = edges × heap push

Each edge can push one entry, and each push or pop costs O(log E). The total is O((V + E) log V). Space is O(V + E).

#### What it's called

| Name | Shape |
| --- | --- |
| Dijkstra's algorithm | a min-heap of (distance, node) |
| Single-source shortest paths | the cheapest path from one source to every node |
| Relaxation | lower a distance through one more edge |

#### In two sentences

> Dijkstra's algorithm always settles the cheapest node not yet settled, which is safe because with non-negative weights no later path can reach it more cheaply. Each edge is relaxed once and pushes at most one heap entry, so it runs in O((V + E) log V).

## Part 5: Recognizing it

| What you see in the problem | It's shortest paths |
| --- | --- |
| The cheapest, fastest, or shortest route, with different costs per step | One Dijkstra from the source |
| The time for a signal to reach everything | The largest distance |
| The path whose worst step is smallest | Combine by max |
| The most likely path | Combine by product, pop the largest |
| Costs from every node to one target | Reverse the graph |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Every step costs the same | [Graphs: BFS](../bfs/GUIDE.md), in O(V + E) |
| Every step costs 0 or 1 | A deque: push 0-cost steps to the front and 1-cost steps to the back |
| Negative weights, or a limit on the number of edges | Bellman-Ford: relax every edge, once per allowed edge count |
| The cheapest path between every pair, with n up to a few hundred | Floyd-Warshall, below |
| Connect every node as cheaply as possible | [Graphs: union-find](../union-find/GUIDE.md), Kruskal's algorithm |

### The common alternative: Floyd-Warshall for every pair

```cpp
void floyd(vector<vector<long long>>& d) {          // d[i][j] = weight, or a large value; d[i][i] = 0
    int n = d.size();
    for (int k = 0; k < n; k++)
        for (int i = 0; i < n; i++)
            for (int j = 0; j < n; j++)
                d[i][j] = min(d[i][j], d[i][k] + d[k][j]);
}
```

After round k, `d[i][j]` is the cheapest path using only nodes 0 to k in between. It's O(n³), so it's for small graphs, and the "large value" must be small enough that adding two of them doesn't overflow, like 10¹⁸ / 4.

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Minimum Time to Visit Disappearing Nodes | A condition on arrival |
| B. Minimum Weighted Subgraph With the Required Paths | Three runs, one on the reversed graph |
| C. Minimum Cost of a Path With Special Roads | Choose the nodes |

### Example A: Minimum Time to Visit Disappearing Nodes

[LeetCode 3112](https://leetcode.com/problems/minimum-time-to-visit-disappearing-nodes/). An undirected graph has edges `[u, v, time]`. Node i disappears at time `disappear[i]`, and can't be entered at or after it. Return the earliest arrival time at each node from node 0, or -1.
`n = 3`, `edges = {{0, 1, 2}, {1, 2, 1}, {0, 2, 4}}`, `disappear = {1, 3, 5}`

**1. Setup.** Nodes 0 to 2, source 0, undirected weighted edges.

**2. Key piece.** A path's cost is the sum of its times. An arrival only counts if it's before the node disappears, so the relax check adds `d + w < disappear[v]`.

**3. Picture.**

| pop | settled? | relaxed |
| --- | --- | --- |
| (0, node 0) | yes | dist[1] = 2, dist[2] = 4 |
| (2, node 1) | yes | dist[2] = 3 |
| (3, node 2) | yes | |
| (4, node 2) | stale | |

> A state is a node, a step costs its edge's time, and a path's cost is the sum of its steps, as long as each arrival beats the deadline.

**4. Template.**

```cpp
vector<int> minimumTime(int n, vector<vector<int>>& edges, vector<int>& disappear) {
    vector<vector<pair<int, int>>> adj(n);
    for (auto& e : edges) { adj[e[0]].push_back({e[1], e[2]}); adj[e[1]].push_back({e[0], e[2]}); }
    vector<long long> dist(n, LLONG_MAX);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    dist[0] = 0; pq.push({0, 0});
    while (!pq.empty()) {
        auto [d, u] = pq.top(); pq.pop();
        if (d > dist[u]) continue;
        for (auto [v, w] : adj[u])
            if (d + w < dist[v] && d + w < disappear[v]) { dist[v] = d + w; pq.push({dist[v], v}); }
    }
    vector<int> ans(n);
    for (int u = 0; u < n; u++) ans[u] = dist[u] == LLONG_MAX ? -1 : (int)dist[u];
    return ans;
}
```

**5. Result check.** The answer is `{0, 2, 3}`. With `disappear = {1, 1, 5}`, node 1 vanishes before the first arrival at time 2, and the answer is `{0, -1, 4}`. A path that's blocked doesn't push anything, so nodes behind it are reached only by other routes.

### Example B: Minimum Weighted Subgraph With the Required Paths

[LeetCode 2203](https://leetcode.com/problems/minimum-weighted-subgraph-with-the-required-paths/). A directed graph has weighted edges. Choose a set of edges, as cheap as possible in total, that lets both `src1` and `src2` reach `dest`. Return its weight, or -1.
`n = 6`, `edges = {{0, 2, 2}, {0, 5, 6}, {1, 0, 3}, {1, 4, 5}, {2, 1, 1}, {2, 3, 3}, {2, 3, 4}, {3, 4, 2}, {4, 5, 1}}`, `src1 = 0`, `src2 = 1`, `dest = 5`

**1. Setup.** The two paths share their last part: they meet at some node m and go on together to `dest`. The cost is `src1 → m`, plus `src2 → m`, plus `m → dest`.

**2. Key piece.** Run Dijkstra from `src1` and from `src2`. For `m → dest` from every m at once, run from `dest` on the reversed graph. Try every m.

**3. Picture.**

| m | 0 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| from src1 | 0 | 3 | 2 | 5 | 7 | 6 |
| from src2 | 3 | 0 | 5 | 8 | 5 | 6 |
| to dest | 6 | 6 | 6 | 3 | 1 | 0 |
| sum | 9 | 9 | 13 | 16 | 13 | 12 |

The smallest sum is 9, meeting at node 0 or node 1.

> A state is a node, a step costs its edge's weight, and a path's cost is the sum of its steps, measured from both sources and back from the destination.

**4. Template.** `dijkstra` is the template from Part 2.

```cpp
long long minimumWeight(int n, vector<vector<int>>& edges, int src1, int src2, int dest) {
    vector<vector<pair<int, int>>> fwd(n), rev(n);
    for (auto& e : edges) { fwd[e[0]].push_back({e[1], e[2]}); rev[e[1]].push_back({e[0], e[2]}); }
    vector<long long> a = dijkstra(fwd, src1), b = dijkstra(fwd, src2), c = dijkstra(rev, dest);
    long long best = LLONG_MAX;
    for (int m = 0; m < n; m++)
        if (a[m] != LLONG_MAX && b[m] != LLONG_MAX && c[m] != LLONG_MAX)
            best = min(best, a[m] + b[m] + c[m]);
    return best == LLONG_MAX ? -1 : best;
}
```

**5. Result check.** The answer is 9. Each sum is checked for infinity first, so an unreachable part can't overflow into a fake small number. Three runs cost O(3 (V + E) log V).

### Example C: Minimum Cost of a Path With Special Roads

[LeetCode 2662](https://leetcode.com/problems/minimum-cost-of-a-path-with-special-roads/). On a plane, moving from (x1, y1) to (x2, y2) costs |x2 − x1| + |y2 − y1|. Each special road `[x1, y1, x2, y2, cost]` goes one way from its first point to its second for `cost`. Return the cheapest way from `start` to `target`.
`start = {1, 1}`, `target = {4, 5}`, `specialRoads = {{1, 2, 3, 3, 2}, {3, 4, 4, 5, 1}}`

**1. Setup.** The plane has too many points to be nodes. The only places a decision is made are `start` and the end of each road. Make those the nodes.

**2. Key piece.** From a node u, you can walk straight to the target, or walk to a road's first point and take the road to its end. So each road end v gets `dist[u] + walk(u, road start) + cost`. Each time a node settles, also try walking from it straight to the target.

**3. Picture.**

| pop | straight to target | road ends relaxed |
| --- | --- | --- |
| (0, (1, 1)) | 7 | (3, 3) at 3, (4, 5) at 6 |
| (3, (3, 3)) | 6 | (4, 5) at 5 |
| (5, (4, 5)) | 5 | |

> A state is the start or a road's end, a step costs a walk plus a road, and a path's cost is the sum of its steps.

**4. Template.**

```cpp
int minimumCost(vector<int>& start, vector<int>& target, vector<vector<int>>& specialRoads) {
    int R = specialRoads.size();
    vector<pair<int, int>> pts = {{start[0], start[1]}};
    for (auto& r : specialRoads) pts.push_back({r[2], r[3]});
    auto walk = [](int x1, int y1, int x2, int y2) { return abs(x1 - x2) + abs(y1 - y2); };
    vector<long long> dist(R + 1, LLONG_MAX);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    dist[0] = 0; pq.push({0, 0});
    long long best = walk(start[0], start[1], target[0], target[1]);
    while (!pq.empty()) {
        auto [d, u] = pq.top(); pq.pop();
        if (d > dist[u]) continue;
        auto [x, y] = pts[u];
        best = min(best, d + walk(x, y, target[0], target[1]));
        for (int i = 0; i < R; i++) {
            auto& r = specialRoads[i];
            long long nd = d + walk(x, y, r[0], r[1]) + r[4];
            if (nd < dist[i + 1]) { dist[i + 1] = nd; pq.push({nd, i + 1}); }
        }
    }
    return best;
}
```

**5. Result check.** The answer is 5. Walking straight is always allowed, so `best` starts at the plain walk, and a road that costs more than walking is just never useful. Every node connects to every road, so the graph has R² edges: O(R² log R).

## Part 7: Checklist

**Setup**

- [ ] The nodes are only the places where something happens.
- [ ] Distances to one target come from a run on the reversed graph.

**Key piece**

- [ ] You know how costs combine and which end of the heap to pop.
- [ ] Adding a step never makes a path cheaper.
- [ ] Arrival conditions are in the relax check.

**Picture**

- [ ] You can settle a small graph by hand, cheapest first.

**Template**

- [ ] Stale entries are skipped.
- [ ] The target is final when it pops, not when it's pushed.
- [ ] Distances are `long long`.

**Result check**

- [ ] Unreached nodes are converted from infinity before returning.

## Part 8: Self-test

<details>
<summary>1. Why does BFS give the wrong answer when steps cost different amounts?</summary>

BFS finds the fewest steps. A path with more steps can still cost less, like 0 → 2 → 1 at cost 3 against 0 → 1 at cost 4.
</details>

<details>
<summary>2. Why is a node's distance final when it pops?</summary>

It's the cheapest node not yet settled. Any other path to it would leave the settled region through a node that costs at least as much, and non-negative weights can't bring the total back down.
</details>

<details>
<summary>3. What is a stale entry, and why skip it?</summary>

An older heap entry for a node whose distance has since dropped. Skipping it means each node's edges are relaxed only once, at its final distance.
</details>

<details>
<summary>4. Why can't you stop when the target is first pushed?</summary>

A cheaper path to it can still be found later. Its distance is final only when it pops.
</details>

<details>
<summary>5. How do you get the cheapest path from every node to one target?</summary>

Reverse every edge and run Dijkstra once from the target.
</details>

<details>
<summary>6. Some edges have negative weights, but there's no negative cycle. Dijkstra?</summary>

No: a settled node could still get cheaper through a negative edge. Bellman-Ford relaxes every edge V − 1 times, O(V × E).
</details>

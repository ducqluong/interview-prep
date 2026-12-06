# Graphs: Union-Find

## The whole idea

```
unite(0,1)  unite(2,3)  unite(1,3)

    0         2             0
    |         |            / \
    1         3           1   2      4
                              |
                              3
```

Union-find keeps items in groups. Each group is a tree, and its root names the group. `find(x)` walks up from x to the root. `unite(a, b)` finds both roots and, if they differ, hangs one tree under the other. Two items are in the same group exactly when they have the same root. Groups only ever merge; they never split.

**What's an item, and which items belong in the same group?**

| Word | Meaning |
| --- | --- |
| Item | One thing being grouped: a node, a person, a letter, an account |
| Group | A set of items known to be connected |
| Root | The item at the top of a group's tree; it names the group |
| `find(x)` | The root of x's group |
| `unite(a, b)` | Merge a's group and b's group; false if they were already one |
| Path compression | Pointing every item `find` passes straight at the root |

## Part 1: Intuition

### Clubs that merge

Every student starts in a club of one, as its president. When two clubs merge, the smaller club's president starts reporting to the larger club's president. To learn which club a student is in, follow the chain of "who do you report to" until you reach someone who reports to no one. Two students are in the same club when their chains end at the same president.

### What made it work

The brute force runs a fresh search for every "are these connected?" question: O(V + E) each. Connections only accumulate, so the groups can be kept up to date instead of found again.

1. **Only roots change.** Merging two groups changes one pointer: the root of one tree now points at the other root. No other item moves.
2. **Short trees make `find` fast.** Hanging the smaller tree under the larger keeps trees shallow. Path compression flattens them further each time `find` runs. Together, each call costs nearly O(1).
3. **A second link inside a group is extra.** If `unite` finds both items already share a root, the edge between them adds nothing new: it closes a cycle.

## Part 2: The template and the routine

### The template

```cpp
struct DSU {
    vector<int> parent, sz;
    int groups;
    DSU(int n) : parent(n), sz(n, 1), groups(n) { iota(parent.begin(), parent.end(), 0); }
    int find(int x) { return parent[x] == x ? x : parent[x] = find(parent[x]); }
    bool unite(int a, int b) {
        a = find(a); b = find(b);
        if (a == b) return false;
        if (sz[a] < sz[b]) swap(a, b);
        parent[b] = a; sz[a] += sz[b];
        groups--;
        return true;
    }
};
```

Every group is one tree, and two items share a root exactly when they've been connected. `unite` changes one root pointer and nothing else.

### The routine

1. **Setup.** Number the items 0 to n − 1, mapping names to numbers if needed.
2. **Key piece.** Which pairs to unite, and in what order. This is where all the thinking goes.
3. **Picture.** Draw the groups as trees, merging as each pair is united.
4. **Template.** `unite` each pair; `find` to compare.
5. **Result check.** Read the answer from the group count, `unite`'s return value, or each item's root.

Before any code, fill in one sentence:

```cpp
// An item is ___, two items are united when ___, and the answer comes from ___.
```

### One run

Five items. Unite (0, 1), (2, 3), (1, 3), (0, 2), then find(3).

1. **Setup.** Items 0 to 4.
2. **Key piece.** Each pair given is united, in order.
3. **Picture.** The `parent` array after each call:

   | call | roots compared | result | parent |
   | --- | --- | --- | --- |
   | | | | 0 1 2 3 4 |
   | unite(0, 1) | 0, 1 | true | 0 0 2 3 4 |
   | unite(2, 3) | 2, 3 | true | 0 0 2 2 4 |
   | unite(1, 3) | 0, 2 | true | 0 0 0 2 4 |
   | unite(0, 2) | 0, 0 | false | 0 0 0 2 4 |
   | find(3) | | 0 | 0 0 0 0 4 |

4. **Template.** `unite(1, 3)` changes only `parent[2]`, the root of 3's tree. `find(3)` walks 3 → 2 → 0, then points 3 straight at 0.
5. **Result check.** `groups` is 2: `{0, 1, 2, 3}` and `{4}`. The false from `unite(0, 2)` shows that pair was already connected.

> An item is a number from 0 to 4, two items are united when they're given as a pair, and the answer comes from the group count.

## Part 3: The routine, step by step

### Step 1: Setup

#### Map names to numbers

When items are strings, like emails, give each new one the next number in a hash map. When items are letters, use `c - 'a'`.

### Step 2: Key piece

This is where all the thinking goes.

#### What a union can mean

| The problem says | Unite |
| --- | --- |
| a and b are connected | a and b |
| a == b, or a is equivalent to b | a and b |
| two accounts share an email | each account with the email's first owner |
| two cells are adjacent and both open | the two cells |

#### Unite everything first, then check

If some rules join items and others say two items must differ, apply every joining rule first. Then check each "must differ" rule with `find`. Checking in the given order can miss a join that comes later.

#### Add in sorted order when a threshold matters

When a question asks "are a and b connected using only edges below x?", sort the edges, and answer the questions in order of x. Before each question, unite every edge below its x. Each edge is added once in total (Example B).

#### The cheapest way to connect everything: Kruskal's algorithm

A minimum spanning tree connects all n nodes with n − 1 edges at the smallest total cost. Sort the edges by cost and keep each one `unite` accepts. An edge it rejects joins two nodes that are already connected.

Taking the cheapest edge first is safe. Split the nodes into any two sides; a spanning tree needs at least one edge crossing between them, and swapping that edge for the cheapest crossing edge never costs more. When Kruskal accepts an edge, every cheaper edge has already been looked at, so it's the cheapest edge between its two groups.

| edge (u, v, cost) | unite | total |
| --- | --- | --- |
| (0, 1, 1) | keep | 1 |
| (1, 2, 2) | keep | 3 |
| (0, 2, 3) | reject: 0 and 2 are connected | 3 |
| (2, 3, 4) | keep | 7 |
| (1, 3, 5) | reject | 7 |

```cpp
long long kruskal(int n, vector<array<int, 3>>& edges) {   // each edge is {cost, u, v}
    sort(edges.begin(), edges.end());
    DSU dsu(n);
    long long total = 0;
    int used = 0;
    for (auto& [w, u, v] : edges)
        if (dsu.unite(u, v)) { total += w; used++; }
    return used == n - 1 ? total : -1;                    // -1: the graph isn't connected
}
```

### Step 3: Picture

Draw each group as a tree with its root at the top. A merge hangs one root under another. Items in different trees aren't connected, however close they look.

### Step 4: Template

#### Always compare roots

Two items are in the same group when `find(a) == find(b)`. Comparing `parent[a] == parent[b]` fails as soon as a tree is more than one level deep.

#### The root can be chosen on purpose

Union by size picks the root to keep trees short. When the answer is "the smallest item in each group," make the smaller item the root instead. Path compression alone keeps `find` fast enough (Example A).

### Step 5: Result check

#### Three places the answer lives

| The question | Read |
| --- | --- |
| How many groups? | `groups` |
| Which edge closes a cycle? | the first `unite` that returns false |
| Who's in each group? | collect items by `find(x)` |

#### A tree has n − 1 edges

n items are one group with no extra edges exactly when there are n − 1 edges and every `unite` returns true.

## Part 4: Cost and how to say it

#### Cost = operations × nearly constant

With union by size and path compression, each `find` or `unite` costs O(α(n)), where α grows so slowly it's at most 4 for any input that fits in memory. A sequence of m operations is effectively O(m). Space is O(n).

#### What it's called

| Name | Shape |
| --- | --- |
| Union-find, disjoint set union (DSU) | `find` plus `unite` |
| Path compression | `find` points every item it passes at the root |
| Union by size, or by rank | the smaller tree goes under the larger |
| Kruskal's algorithm | sort edges by cost; keep each one `unite` accepts |

#### In two sentences

> Union-find keeps each group as a tree named by its root, so two items are connected when `find` gives them the same root, and merging changes one root pointer. With union by size and path compression, each operation costs nearly O(1).

## Part 5: Recognizing it

| What you see in the problem | It's union-find |
| --- | --- |
| Connections are given one at a time | Unite as they arrive |
| Which edge is extra, or makes a cycle? | The first `unite` that returns false |
| Equivalences: equal, similar, same owner | Unite the equivalent items |
| Group by any shared key | Unite each item with the key's first owner |
| Connected using only edges under a limit | Sort the edges and the questions |
| The cheapest way to connect everything | Kruskal's algorithm |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The fewest steps between two nodes | [Graphs: BFS](../bfs/GUIDE.md) |
| A directed graph, or reachability that goes one way | [Graphs: DFS](../dfs/GUIDE.md) |
| The graph is fixed and given at once | [Graphs: DFS](../dfs/GUIDE.md) is simpler; union-find works too |
| Groups that split apart | Neither tool undoes a merge cheaply; rebuild |

### The common alternative: Prim's algorithm

Prim grows one tree from a start node, always adding the cheapest edge from the tree to a node outside it. It's Dijkstra's loop with one change: a node's key is the cost of its cheapest edge to the tree, not its distance from the start. On a dense graph, where every pair of nodes has an edge, the array version below needs no heap and no edge list. It's O(n²), against O(n² log n) for Kruskal to sort the n² edges.

```cpp
long long primDense(vector<vector<int>>& cost) {      // cost[u][v] for every pair
    int n = cost.size();
    vector<long long> key(n, LLONG_MAX);
    vector<bool> inTree(n, false);
    key[0] = 0;
    long long total = 0;
    for (int step = 0; step < n; step++) {
        int u = -1;
        for (int v = 0; v < n; v++)
            if (!inTree[v] && (u == -1 || key[v] < key[u])) u = v;
        inTree[u] = true;
        total += key[u];
        for (int v = 0; v < n; v++)
            if (!inTree[v] && cost[u][v] < key[v]) key[v] = cost[u][v];
    }
    return total;
}
```

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Lexicographically Smallest Equivalent String | The smallest item is the root |
| B. Checking Existence of Edge Length Limited Paths | Sort the edges and the questions |
| C. Find All People With Secret | Groups that last only one moment |

### Example A: Lexicographically Smallest Equivalent String

[LeetCode 1061](https://leetcode.com/problems/lexicographically-smallest-equivalent-string/). `s1[i]` and `s2[i]` are equivalent letters, and equivalence carries over: if a = b and b = c, then a = c. Replace each letter of `baseStr` with the smallest letter equivalent to it.
`s1 = "parker"`, `s2 = "morris"`, `baseStr = "parser"`

**1. Setup.** The items are the 26 letters, numbered `c - 'a'`.

**2. Key piece.** Unite `s1[i]` and `s2[i]` for every i. The answer for a letter is the smallest letter in its group, so the smaller root always becomes the parent.

**3. Picture.**

| pair | group after |
| --- | --- |
| p, m | {m, p} |
| a, o | {a, o} |
| r, r | nothing changes |
| k, r | {k, r} |
| e, i | {e, i} |
| r, s | {k, r, s} |

`parser` becomes `m a k k e k`.

> An item is a letter, two letters are united when they're paired, and the answer comes from each letter's root, the smallest in its group.

**4. Template.**

```cpp
int findRoot(vector<int>& parent, int x) {
    return parent[x] == x ? x : parent[x] = findRoot(parent, parent[x]);
}

string smallestEquivalentString(string s1, string s2, string baseStr) {
    vector<int> parent(26);
    iota(parent.begin(), parent.end(), 0);
    for (int i = 0; i < (int)s1.size(); i++) {
        int a = findRoot(parent, s1[i] - 'a'), b = findRoot(parent, s2[i] - 'a');
        if (a != b) parent[max(a, b)] = min(a, b);     // the smaller letter stays the root
    }
    for (char& c : baseStr) c = 'a' + findRoot(parent, c - 'a');
    return baseStr;
}
```

**5. Result check.** The answer is `"makkek"`. Letters not in any pair are their own root and stay the same.

### Example B: Checking Existence of Edge Length Limited Paths

[LeetCode 1697](https://leetcode.com/problems/checking-existence-of-edge-length-limited-paths/). An undirected graph has edges `[u, v, dist]`. For each question `[p, q, limit]`, answer whether there's a path from p to q using only edges shorter than `limit`.
`n = 5`, `edgeList = {{0, 1, 10}, {1, 2, 5}, {2, 3, 9}, {3, 4, 13}}`, `queries = {{0, 4, 14}, {1, 4, 13}}`

**1. Setup.** The items are the nodes 0 to 4.

**2. Key piece.** Answering a question with a bigger limit only adds edges. So sort the edges by length and the questions by limit. Before each question, unite every edge shorter than its limit; edges already added stay added.

**3. Picture.**

| question, in limit order | edges added | groups | connected? |
| --- | --- | --- | --- |
| (1, 4, 13) | 5, 9, 10 | {0, 1, 2, 3}, {4} | no |
| (0, 4, 14) | 13 | {0, 1, 2, 3, 4} | yes |

The answers go back in the original order: `{true, false}`.

> An item is a node, two nodes are united when an edge shorter than the current limit joins them, and the answer comes from comparing roots.

**4. Template.**

```cpp
vector<bool> distanceLimitedPathsExist(int n, vector<vector<int>>& edgeList, vector<vector<int>>& queries) {
    sort(edgeList.begin(), edgeList.end(), [](auto& a, auto& b) { return a[2] < b[2]; });
    vector<int> order(queries.size());
    iota(order.begin(), order.end(), 0);
    sort(order.begin(), order.end(), [&](int a, int b) { return queries[a][2] < queries[b][2]; });
    DSU dsu(n);
    vector<bool> ans(queries.size());
    int e = 0;
    for (int i : order) {
        while (e < (int)edgeList.size() && edgeList[e][2] < queries[i][2]) {
            dsu.unite(edgeList[e][0], edgeList[e][1]);
            e++;
        }
        ans[i] = dsu.find(queries[i][0]) == dsu.find(queries[i][1]);
    }
    return ans;
}
```

**5. Result check.** The answer is `{true, false}`. Sorting the indices instead of the questions keeps each answer in its original slot. The edge of length 13 isn't added for the limit 13, because the rule is strictly shorter. Sorting costs O(E log E + Q log Q); the unions are nearly O(1) each.

### Example C: Find All People With Secret

[LeetCode 2092](https://leetcode.com/problems/find-all-people-with-secret/). Person 0 tells a secret to `firstPerson` at time 0. Each meeting `[x, y, time]` shares the secret between x and y if either knows it at that time, and meetings at the same time pass it along instantly. Return everyone who knows the secret at the end.
`n = 4`, `meetings = {{3, 1, 3}, {1, 2, 2}, {0, 3, 3}}`, `firstPerson = 3`

**1. Setup.** The items are the people. Unite 0 and `firstPerson` first.

**2. Key piece.** Sort the meetings by time and handle one time at a time. Unite every meeting at that time; secrets spread across the whole group instantly. Then, for each person in those meetings, if they're not in 0's group, reset them to a group of one. Meeting someone at time 2 doesn't connect you to a secret that arrives at time 3.

**3. Picture.**

| time | united | in 0's group? | reset |
| --- | --- | --- | --- |
| 0 | 0, 3 | 3: yes | |
| 2 | 1, 2 | 1: no, 2: no | 1, 2 |
| 3 | 3, 1 and 0, 3 | 3: yes, 1: yes | |

Person 2 met 1 at time 2, before 1 knew. The answer is `{0, 1, 3}`.

> An item is a person, two people are united when they meet at the current time, and the answer comes from who shares a root with person 0.

**4. Template.**

```cpp
vector<int> findAllPeople(int n, vector<vector<int>>& meetings, int firstPerson) {
    sort(meetings.begin(), meetings.end(), [](auto& a, auto& b) { return a[2] < b[2]; });
    DSU dsu(n);
    dsu.unite(0, firstPerson);
    for (int i = 0; i < (int)meetings.size();) {
        int j = i;
        while (j < (int)meetings.size() && meetings[j][2] == meetings[i][2]) {
            dsu.unite(meetings[j][0], meetings[j][1]);
            j++;
        }
        for (int k = i; k < j; k++)
            for (int p : {meetings[k][0], meetings[k][1]})
                if (dsu.find(p) != dsu.find(0)) { dsu.parent[p] = p; dsu.sz[p] = 1; }
        i = j;
    }
    vector<int> ans;
    for (int p = 0; p < n; p++)
        if (dsu.find(p) == dsu.find(0)) ans.push_back(p);
    return ans;
}
```

**5. Result check.** The answer is `{0, 1, 3}`. Resetting is safe because anyone outside 0's group was already alone before this time, so a group without 0 is made only of this time's people, and every one of them is reset. Sorting dominates: O(m log m).

## Part 7: Checklist

**Setup**

- [ ] Every item has a number from 0 to n − 1.

**Key piece**

- [ ] You know which pairs to unite.
- [ ] Joining rules are all applied before any "must differ" check.
- [ ] Questions with a threshold are answered in sorted order.
- [ ] The cheapest way to connect everything sorts the edges and keeps each one `unite` accepts, or uses Prim on a dense graph.

**Picture**

- [ ] You can draw the groups as trees after each merge.

**Template**

- [ ] Groups are compared with `find`, never `parent`.
- [ ] `find` compresses paths, and `unite` hangs the smaller tree under the larger, unless the root is chosen on purpose.

**Result check**

- [ ] The answer is read from `groups`, `unite`'s return value, or each item's root.

## Part 8: Self-test

<details>
<summary>1. When are two items in the same group?</summary>

When `find` returns the same root for both.
</details>

<details>
<summary>2. What does it mean when `unite(a, b)` returns false?</summary>

a and b were already connected, so the edge between them closes a cycle.
</details>

<details>
<summary>3. Why hang the smaller tree under the larger one?</summary>

It keeps trees shallow: an item's depth grows only when its tree at least doubles in size, so depth stays O(log n) even before path compression.
</details>

<details>
<summary>4. Why compare `find(a) == find(b)` instead of `parent[a] == parent[b]`?</summary>

`parent` is only one step up. In a tree more than one level deep, two items in the same group can have different parents but share the root.
</details>

<details>
<summary>5. How do you answer "connected using edges under x" for many x?</summary>

Sort the edges and the questions by x. Before each question, unite the edges below its x. Each edge is added once.
</details>

<details>
<summary>6. Edges are added and removed over time, with "are these connected?" questions in between. Union-find?</summary>

Not directly: union-find can't undo a merge cheaply. If every change and question is known in advance, process them backward, so each removal becomes an addition.
</details>

<details>
<summary>7. Why is taking the cheapest edge between two groups always safe for a minimum spanning tree?</summary>

A spanning tree needs some edge between those groups, and swapping that edge for the cheapest one never costs more.
</details>

<details>
<summary>8. When is Prim's O(n²) version better than Kruskal?</summary>

On a dense graph, with an edge between nearly every pair. Kruskal must sort about n² edges, O(n² log n).
</details>

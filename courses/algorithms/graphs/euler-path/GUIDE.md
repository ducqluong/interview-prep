# Graphs: Euler Path

## The whole idea

```
edges:  0→1   1→2   2→0   0→3

go(0)
  0→3   go(3): no edges left, add 3
  0→1   go(1)
          1→2   go(2)
                  2→0   go(0): no edges left, add 0
                add 2
        add 1
add 0

added:     3 0 2 1 0
reversed:  0 1 2 0 3
```

An Euler path uses every edge exactly once. The trick, Hierholzer's algorithm, is a DFS that deletes each edge as it walks it, and adds a node to the path only after all of that node's edges are used. Walking blindly can hit a dead end too early, like taking 0→3 first above. Adding nodes on the way back fixes this: the dead end is added first, so it ends up last once the list is reversed, and the loop found later is spliced in before it.

**What must each be used once, and where does the path have to start?**

| Word | Meaning |
| --- | --- |
| Euler path | A path that uses every edge exactly once |
| Euler circuit | An Euler path that ends where it started |
| Out-degree, in-degree | The number of edges leaving or entering a node |
| Degree | In an undirected graph, the number of edges touching a node |
| Dead end | A node with no unused edges left |

## Part 1: Intuition

### Snow plowing

A plow must clear every street in town exactly once. It drives along streets, never one it already cleared. Sometimes it reaches a corner with no uncleared street and has to stop, while other streets are still waiting. Instead of starting over, it remembers that corner as the end of the route. Then it backs up along its tracks to the last corner that still has an uncleared street, clears the loop starting there, and comes back to the same corner. Each loop it finds gets spliced into the route at the corner where it starts.

### What made it work

The brute force tries every order of the edges: up to E!. The degrees alone decide whether a path exists, and Hierholzer's algorithm never undoes a step: a dead end just goes at the end.

1. **Degrees decide whether a path exists.** Every time a path passes through a node, it uses one edge in and one edge out. Only the start can have one extra edge out, and only the end one extra edge in.
2. **Dead ends are reached last.** A node is added to the list when it has no edges left. The first node added is where the path must end, and reversing the list puts it last.
3. **Each edge is walked once.** It's removed as it's taken, so the whole search is O(E).

## Part 2: The template and the routine

### The template

```cpp
void euler(int u, vector<vector<int>>& adj, vector<int>& path) {
    while (!adj[u].empty()) {
        int v = adj[u].back();
        adj[u].pop_back();                           // use the edge u→v
        euler(v, adj, path);
    }
    path.push_back(u);                               // all of u's edges are used
}
```

After `euler(start, adj, path)`, reverse `path`. If it has fewer than E + 1 nodes, some edges were never reached, and no Euler path exists.

Every node already in `path` has no unused edges left, and nodes are added from the end of the path backward.

### The routine

1. **Setup.** Decide what the edges are, since every edge must be used once, and what the nodes are. Note whether edges are directed.
2. **Key piece.** The start node, from the degrees. This is where all the thinking goes.
3. **Picture.** Count each node's degrees and mark the ones that don't balance.
4. **Template.** DFS that removes each edge as it's taken, adding a node after its edges are used.
5. **Result check.** Reverse the list, and check every edge was used.

Before any code, fill in one sentence:

```cpp
// An edge is ___, a node is ___, and the path starts at ___.
```

### One run

Find an Euler path through the four directed edges drawn above.

1. **Setup.** The edges are as given; the nodes are 0 to 3.
2. **Key piece.** Node 0 has two edges out and one in, so the path must start there.
3. **Picture.**

   | node | out | in | out − in |
   | --- | --- | --- | --- |
   | 0 | 2 | 1 | 1 |
   | 1 | 1 | 1 | 0 |
   | 2 | 1 | 1 | 0 |
   | 3 | 0 | 1 | −1 |

4. **Template.** The search takes 0→3 first and gets stuck: 3 is added first. Backing up to 0, it finds the loop 0→1→2→0, and those nodes are added on the way back.
5. **Result check.** The reversed list is `0 1 2 0 3`: five nodes for four edges, so every edge was used.

> An edge is a given arrow, a node is a numbered vertex, and the path starts at node 0, the one with an extra edge out.

## Part 3: The routine, step by step

### Step 1: Setup

#### The things to use once are the edges

Whatever the problem says must each be used once becomes an edge. A ticket is an edge from one airport to another. A word is an edge from its first letter to its last (Example B). A domino is an edge between its two numbers (Example C). The nodes are what the edges connect.

#### Keep an edge's id when the answer lists edges

If the answer is the edges in order, like which ticket or which word, store each edge's index in the adjacency list, and add the edge to the list after its recursive call returns.

### Step 2: Key piece

This is where all the thinking goes.

#### The start comes from the degrees

| Graph | A path exists when | Start at |
| --- | --- | --- |
| Directed | every node has out = in, except at most one with out − in = 1 and one with in − out = 1 | the node with out − in = 1, or any node with edges |
| Undirected | 0 or 2 nodes have an odd degree | an odd-degree node, or any node with edges |

Starting anywhere else gets the search stuck with edges left behind.

#### Several valid paths: the smallest comes from sorted neighbors

If the problem wants the path that's smallest in dictionary order, sort each adjacency list in decreasing order, so `back()` is always the smallest neighbor. The template's add-on-the-way-back still repairs any early dead end.

### Step 3: Picture

Make a table of out-degree and in-degree for every node, or degree for an undirected graph. The unbalanced nodes are where the path starts and ends. More than two unbalanced nodes means no path.

### Step 4: Template

#### Remove each edge as it's taken

Popping the edge from the list before the recursive call means it can't be taken again, and the `while` loop always sees the next unused one. A `visited` mark on nodes would be wrong: nodes are visited many times, edges once.

#### Undirected edges are stored twice

An undirected edge appears in both endpoints' lists. Mark it used by its id, and skip it when it comes up from the other side (Example C).

#### Deep graphs need an explicit stack

The recursion can be as deep as the number of edges. For 10⁵ edges, use a stack instead:

```cpp
vector<int> eulerIter(int start, vector<vector<int>>& adj) {
    vector<int> path, st = {start};
    while (!st.empty()) {
        int u = st.back();
        if (adj[u].empty()) { path.push_back(u); st.pop_back(); }
        else { int v = adj[u].back(); adj[u].pop_back(); st.push_back(v); }
    }
    reverse(path.begin(), path.end());
    return path;
}
```

### Step 5: Result check

#### Reverse the list

Nodes are added from the end of the path backward, so the list comes out reversed.

#### Check the count for connectivity

Balanced degrees aren't enough: two separate loops each balance, but no single path covers both. The path uses every edge exactly when it has E + 1 nodes.

## Part 4: Cost and how to say it

#### Cost = every edge once

O(V + E): each edge is removed once, and each node is added once per time it's left for good. Sorting neighbors for the smallest path adds O(E log E).

#### What it's called

| Name | Shape |
| --- | --- |
| Euler path, Eulerian trail | every edge once |
| Euler circuit | every edge once, back to the start |
| Hierholzer's algorithm | DFS that adds a node after its edges are used |

#### In two sentences

> An Euler path exists when every node's edges in and out balance, except for one extra out at the start and one extra in at the end. Hierholzer's algorithm finds it in O(E) with a DFS that removes each edge as it walks it and adds each node only when its edges are used up, then reverses the list.

## Part 5: Recognizing it

| What you see in the problem | It's an Euler path |
| --- | --- |
| Use every ticket, road, or domino exactly once | The items are edges |
| Chain words, pairs, or pieces end to end, all of them | Each piece is an edge between its two ends |
| Draw a figure without lifting the pen | Count odd degrees |
| The shortest string containing every code of length n | Each code is an edge between its overlapping parts |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Visit every *node* exactly once | [Backtracking](../../backtracking/GUIDE.md), or [bitmask DP](../../dynamic-programming/bitmask/GUIDE.md) for small n; no fast method exists |
| Order nodes by dependencies | [Graphs: topological sort](../topological-sort/GUIDE.md) |
| Reach every node | [Graphs: DFS](../dfs/GUIDE.md) |

## Part 6: Worked examples

These are made up: nearly every Euler path problem on LeetCode is on the practice list.

| Example | New idea |
| --- | --- |
| A. One-stroke drawing | Existence from degrees alone |
| B. Word chain | The edges are words; return them in order |
| C. Domino line | Undirected edges, marked by id |

### Example A: One-stroke drawing

Can a figure be drawn without lifting the pen or drawing any line twice? The figure is a house: a square with both diagonals and a roof.

```
      4
     / \
    3---2
    |\ /|
    | X |
    |/ \|
    0---1
```

`n = 5`, `edges = {{0, 1}, {1, 2}, {2, 3}, {3, 0}, {0, 2}, {1, 3}, {3, 4}, {4, 2}}`

**1. Setup.** Each line is an undirected edge; the corners are the nodes.

**2. Key piece.** Only existence is asked, so no search is needed: count the odd-degree nodes, and check that every edge is in one connected piece.

**3. Picture.**

| node | 0 | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- | --- |
| degree | 3 | 3 | 4 | 4 | 2 |

Two odd nodes, 0 and 1: the drawing must start at one bottom corner and end at the other. Without the roof, all four corners would have degree 3, and it couldn't be drawn.

> An edge is a line of the figure, a node is a corner, and the path starts at an odd-degree corner.

**4. Template.**

```cpp
bool oneStroke(int n, vector<vector<int>>& edges) {
    vector<vector<int>> adj(n);
    for (auto& e : edges) { adj[e[0]].push_back(e[1]); adj[e[1]].push_back(e[0]); }
    int odd = 0;
    for (int u = 0; u < n; u++) odd += adj[u].size() % 2;
    if (odd != 0 && odd != 2) return false;
    vector<bool> seen(n, false);
    vector<int> st = {edges[0][0]};
    seen[edges[0][0]] = true;
    while (!st.empty()) {
        int u = st.back(); st.pop_back();
        for (int v : adj[u]) if (!seen[v]) { seen[v] = true; st.push_back(v); }
    }
    for (int u = 0; u < n; u++)
        if (!adj[u].empty() && !seen[u]) return false;   // an edge in another piece
    return true;
}
```

**5. Result check.** The answer is true. Only nodes with edges have to be connected: a corner with no lines doesn't matter.

### Example B: Word chain

Arrange all the words in a chain where each word starts with the letter the previous one ended with. Return the chain, or an empty list if there's none.
`words = {"egg", "elephant", "apple", "giraffe", "tiger"}`

**1. Setup.** Each word must be used once, so each word is an edge, from its first letter to its last. The nodes are the 26 letters. The answer lists words, so the adjacency list stores word indices.

**2. Key piece.** `a` has one more edge out than in, and `r` one more in than out. The chain starts at `a`.

**3. Picture.**

| word | edge |
| --- | --- |
| egg | e → g |
| elephant | e → t |
| apple | a → e |
| giraffe | g → e |
| tiger | t → r |

The search, with `back()` taking each letter's last word first:

```
a: take apple
  e: take elephant
    t: take tiger
      r: no words left
    add tiger
  add elephant
  e: take egg
    g: take giraffe
      e: no words left
    add giraffe
  add egg
add apple
```

Taking `elephant` first leads to a dead end at `r` with words left. They're added first, so after reversing they end the chain: `apple egg giraffe elephant tiger`.

> An edge is a word from its first letter to its last, a node is a letter, and the path starts at the letter with an extra word out.

**4. Template.**

```cpp
void chain(int u, vector<vector<int>>& out, vector<string>& words, vector<int>& order) {
    while (!out[u].empty()) {
        int i = out[u].back();
        out[u].pop_back();
        chain(words[i].back() - 'a', out, words, order);
        order.push_back(i);                          // the word, after everything past it
    }
}

vector<string> wordChain(vector<string>& words) {
    vector<vector<int>> out(26);
    vector<int> bal(26, 0);                          // out − in
    for (int i = 0; i < (int)words.size(); i++) {
        out[words[i][0] - 'a'].push_back(i);
        bal[words[i][0] - 'a']++;
        bal[words[i].back() - 'a']--;
    }
    int start = words[0][0] - 'a', extra = 0;
    for (int c = 0; c < 26; c++) {
        if (bal[c] == 1) { start = c; extra++; }
        else if (bal[c] != 0 && bal[c] != -1) return {};
    }
    if (extra > 1) return {};
    vector<int> order;
    chain(start, out, words, order);
    if (order.size() < words.size()) return {};
    vector<string> ans;
    for (int k = (int)order.size() - 1; k >= 0; k--) ans.push_back(words[order[k]]);
    return ans;
}
```

**5. Result check.** Every word is used, so the chain is valid. Words like `{"ab", "ba", "cd", "dc"}` balance at every letter but form two separate loops; `order` gets only two words, and the answer is empty.

### Example C: Domino line

Lay all the dominoes in one line, touching halves matching. A domino can be flipped. Return the line with each domino oriented, or an empty list.
`dominoes = {{1, 2}, {2, 3}, {3, 1}, {1, 4}}`

**1. Setup.** Each domino is an undirected edge between its two numbers, stored in both lists with its index.

**2. Key piece.** Degrees: 1 has three, 2 and 3 have two, 4 has one. The odd nodes are 1 and 4, so the line starts at 1.

**3. Picture.**

```
1: take [1|4]
  4: [1|4] already used
add (1, 4)
1: take [3|1]
  3: [3|1] already used
  3: take [2|3]
    2: [2|3] already used
    2: take [1|2]
      1: [1|2] already used
    add (2, 1)
  add (3, 2)
add (1, 3)
```

Reversed: `[1|3] [3|2] [2|1] [1|4]`.

> An edge is a domino between its two numbers, a node is a number, and the path starts at a number with an odd count.

**4. Template.**

```cpp
void lay(int u, vector<vector<pair<int, int>>>& adj, vector<bool>& used, vector<pair<int, int>>& line) {
    while (!adj[u].empty()) {
        auto [v, i] = adj[u].back();
        adj[u].pop_back();
        if (used[i]) continue;                       // already taken from the other end
        used[i] = true;
        lay(v, adj, used, line);
        line.push_back({u, v});
    }
}

vector<pair<int, int>> dominoLine(vector<vector<int>>& dominoes) {
    vector<vector<pair<int, int>>> adj(7);           // numbers 0 to 6
    for (int i = 0; i < (int)dominoes.size(); i++) {
        adj[dominoes[i][0]].push_back({dominoes[i][1], i});
        adj[dominoes[i][1]].push_back({dominoes[i][0], i});
    }
    int start = dominoes[0][0], odd = 0;
    for (int x = 0; x <= 6; x++)
        if (adj[x].size() % 2) { if (odd == 0) start = x; odd++; }
    if (odd != 0 && odd != 2) return {};
    vector<bool> used(dominoes.size(), false);
    vector<pair<int, int>> line;
    lay(start, adj, used, line);
    if (line.size() < dominoes.size()) return {};
    reverse(line.begin(), line.end());
    return line;
}
```

**5. Result check.** The answer is `{(1, 3), (3, 2), (2, 1), (1, 4)}`. Starting from 4, the other odd number, would give the same line reversed. A double like `[2|2]` is a loop: it appears twice in 2's list and is skipped the second time.

## Part 7: Checklist

**Setup**

- [ ] The things used once are the edges, and you know whether they're directed.
- [ ] Edge ids are stored when the answer lists edges.

**Key piece**

- [ ] The start comes from the degrees: the extra out, or an odd node.
- [ ] More than two unbalanced nodes means no path.

**Picture**

- [ ] You can make the degree table.

**Template**

- [ ] Each edge is removed before the recursive call.
- [ ] Undirected edges are marked used by id.
- [ ] A node or edge is added only after its call returns.

**Result check**

- [ ] The list is reversed.
- [ ] Every edge was used, which checks connectivity.

## Part 8: Self-test

<details>
<summary>1. When does a directed graph have an Euler path?</summary>

When every node's out-degree equals its in-degree, except at most one start with one extra out and one end with one extra in, and all the edges are connected.
</details>

<details>
<summary>2. Why is a node added after its edges are used, not when it's entered?</summary>

The search can reach a dead end before every edge is used. Adding on the way back puts that dead end at the end of the path, and loops found while backing up are spliced in before it.
</details>

<details>
<summary>3. Why do you reverse the list?</summary>

The first node added is the last node of the path, so the list comes out backward.
</details>

<details>
<summary>4. Balanced degrees, but no Euler path. How?</summary>

The edges form separate pieces, like two disjoint loops. The search uses only one piece, so fewer than E edges are used.
</details>

<details>
<summary>5. Why mark undirected edges by id instead of marking nodes?</summary>

Nodes are visited many times; each edge is used once. An undirected edge is in both endpoints' lists, so the id stops it being used twice.
</details>

<details>
<summary>6. Visit every node of a graph exactly once. Euler path?</summary>

No. Euler paths use every edge once. Visiting every node once has no fast method; for about 20 nodes, use bitmask DP.
</details>

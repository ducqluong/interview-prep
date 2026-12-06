# Trees: Level Order

## The whole idea

```
        3              level 0:  3
       / \
      9   20           level 1:  9  20
         /  \
        15   7         level 2:  15  7
```

Some tree questions are about rows, not subtrees: the rightmost node of each level, the sum of each level, how far everything is from one node. Read the tree row by row with a queue. Put the root in; then, as long as the queue isn't empty, take out exactly the nodes that are in it right now (one whole level), and add their children (the next level).

**What does a level mean here, and what do I record for each one?**

| Word | Meaning |
| --- | --- |
| Level | All nodes at the same distance from the root |
| Queue | First in, first out: nodes leave in the order they were added |
| Level size | How many nodes are in the queue when a level starts: exactly that level's nodes |
| BFS | Breadth-first search: explore everything at distance d before distance d + 1 |

## Part 1: Intuition

### Reading a family tree out loud

You read a family tree to someone over the phone, one generation at a time: the grandparent first, then all the parents, then all the children. You keep a list of people to read. As you read each person, you add their kids to the end of the list. Because each generation is added after the one before, the list stays in generation order without any sorting.

### What made it work

The brute force finds each level with a separate walk, keeping the nodes at that depth: O(n × height). A queue hands out the levels in order in one pass.

1. **A queue keeps the levels in order.** Children are always added after everything already waiting, so all of level d leaves before any of level d + 1.
2. **The level's size is known when it starts.** At the start of each level, the queue holds exactly that level. Reading `size()` then tells you where the level ends.

## Part 2: The template and the routine

### The template

```cpp
queue<TreeNode*> q;
if (root) q.push(root);
while (!q.empty()) {
    int size = q.size();                     // nodes on this level
    for (int i = 0; i < size; i++) {
        TreeNode* node = q.front(); q.pop();
        // use node
        if (node->left) q.push(node->left);
        if (node->right) q.push(node->right);
    }
    // this level is finished
}
```

At the start of each round, the queue holds exactly one level: every node at that depth, left to right.

### The routine

1. **Setup.** What's a level here: depth from the root, or distance from some other node?
2. **Key piece.** What to record per level. This is where all the thinking goes.
3. **Picture.** Write the queue's contents at the start of each level.
4. **Template.** Take `size` nodes, push their children, record.
5. **Result check.** An empty tree, and the order the answer needs.

Before any code, fill in one sentence:

```cpp
// A level means ___, and for each level I record ___.
```

### One run

Count the nodes on each level of the tree drawn above.

1. **Setup.** A level is the depth from the root.
2. **Key piece.** Record `size`, the number of nodes on the level.
3. **Picture.**

   | level | queue at the start | size | children pushed |
   | --- | --- | --- | --- |
   | 0 | 3 | 1 | 9, 20 |
   | 1 | 9 20 | 2 | 15, 7 |
   | 2 | 15 7 | 2 | (none) |

4. **Template.** Record `size` once per level, before the inner loop.
5. **Result check.** The answer is `{1, 2, 2}`. An empty tree pushes nothing and returns an empty list.

> A level means the depth from the root, and for each level I record how many nodes it has.

## Part 3: The routine, step by step

### Step 1: Setup

#### A level can be distance from any node

Depth from the root is the usual meaning. But "every node k steps from this node" is a level too, measured from a different start. Trees only point down, so first record each node's parent, turning the tree into a graph. Then run the same loop from the start node, with a visited set (Example D).

### Step 2: Key piece

This is where all the thinking goes.

#### Record per level, or per node with its level

| The question | Record |
| --- | --- |
| A summary of each level: sum, max, average | inside the inner loop, then save after it |
| The first or last node of each level | the node at `i == 0` or `i == size − 1` |
| The level where something first happens | stop as soon as it happens: BFS finds the closest one first |
| Positions within a level, like a width | each node's position: a left child is `2p`, a right child is `2p + 1` |

#### The first time is the closest

Because levels are processed in order, the first node you meet that meets a condition is the one nearest the start. That's why level order finds the minimum depth, or the nearest anything, without visiting the whole tree.

### Step 3: Picture

Write the queue's contents at the start of each level, as in the One run. Each row of that table is one level, and the next row is exactly their children.

### Step 4: Template

#### Read `size` before the loop, not inside it

The loop pushes children while it runs, so `q.size()` changes. Save it in `size` first; otherwise the inner loop runs into the next level.

#### Processing a level as a whole

If a level's answer needs all its nodes at once, like reversing its values or linking neighbors, collect the level into a vector first, work on the vector, then push the children.

#### Nulls in the queue

To check the tree's *shape*, push children even when they're `nullptr`. In a complete tree, once a `nullptr` comes out of the queue, nothing real may come out after it (Example B).

### Step 5: Result check

#### Empty tree, and the order of the answer

Guard `if (root)` before the first push. If the problem wants the levels bottom-up, collect them top-down and reverse at the end.

## Part 4: Cost and how to say it

#### Cost = each node in and out of the queue once

O(n) time. The queue holds at most one level at a time, plus part of the next: up to about n/2 nodes for the widest level of a full tree.

#### What it's called

| Name | Shape |
| --- | --- |
| Level-order traversal | a queue, one level at a time |
| BFS on a tree | the same thing |
| BFS from a node | parent links first, then a visited set |

#### In two sentences

> A queue releases nodes in the order they were added, so all of one level leaves before any of the next, and reading the queue's size at the start of a level tells you exactly where it ends. Each node goes in and out once, so the whole tree is O(n), and the first node found that meets a condition is the closest one.

## Part 5: Recognizing it

| What you see in the problem | It's level order |
| --- | --- |
| "Each level," "each row," "each depth" | One level per outer loop |
| The view from the left or the right | The first or last node of each level |
| The minimum depth, or the nearest node with a property | The first level where it happens |
| Every node k steps from a given node | Parent links, then BFS from that node |
| Is the tree complete? | Push nulls, then look for anything after one |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The answer is built from subtrees | [Trees: recursion](../recursion/GUIDE.md) |
| The fewest steps in a grid or a general graph | [Graphs: BFS](../../graphs/bfs/GUIDE.md) |
| Prefix lookups over words | [Trie](../../trie/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Maximum Level Sum of a Binary Tree | A summary per level |
| B. Check Completeness of a Binary Tree | Nulls in the queue |
| C. Reverse Odd Levels of Binary Tree | Work on a whole level at once |
| D. Amount of Time for Binary Tree to Be Infected | Levels measured from any node |

### Example A: Maximum Level Sum of a Binary Tree

[LeetCode 1161](https://leetcode.com/problems/maximum-level-sum-of-a-binary-tree/). Levels are numbered from 1. Return the smallest level number with the largest sum.

```
        1
       / \
      7   0
     / \
    7   -8
```

**1. Setup.** A level is the depth from the root, counted from 1.

**2. Key piece.** Sum each level; keep the best sum and its level. Only replace on a strictly bigger sum, so ties keep the smaller level.

**3. Picture.**

| level | nodes | sum | best so far |
| --- | --- | --- | --- |
| 1 | 1 | 1 | level 1 (1) |
| 2 | 7 0 | 7 | level 2 (7) |
| 3 | 7 −8 | −1 | level 2 (7) |

> A level means the depth from the root, and for each level I record its sum.

**4. Template.**

```cpp
int maxLevelSum(TreeNode* root) {
    queue<TreeNode*> q;
    q.push(root);
    int level = 0, bestLevel = 1;
    long long bestSum = LLONG_MIN;
    while (!q.empty()) {
        level++;
        int size = q.size();
        long long sum = 0;
        for (int i = 0; i < size; i++) {
            TreeNode* node = q.front(); q.pop();
            sum += node->val;
            if (node->left) q.push(node->left);
            if (node->right) q.push(node->right);
        }
        if (sum > bestSum) { bestSum = sum; bestLevel = level; }
    }
    return bestLevel;
}
```

**5. Result check.** The answer is 2. Starting `bestSum` at `LLONG_MIN` handles trees where every sum is negative.

### Example B: Check Completeness of a Binary Tree

[LeetCode 958](https://leetcode.com/problems/check-completeness-of-a-binary-tree/). A tree is complete if every level except the last is full, and the last level's nodes are as far left as possible.

```
complete:          not complete:
      1                  1
     / \                / \
    2   3              2   3
   / \  /             / \    \
  4  5 6             4   5    7
```

**1. Setup.** Read the tree level by level, left to right, *including* the empty spots.

**2. Key piece.** Push both children of every node, even `nullptr`. In a complete tree, the nodes come first and all the nulls come after. So once a null comes out of the queue, any real node after it means the tree isn't complete.

**3. Picture.** The order things leave the queue:

| tree | order out of the queue | verdict |
| --- | --- | --- |
| left | 1 2 3 4 5 6 null null … | complete |
| right | 1 2 3 4 5 null **7** | a node after a null: not complete |

> A level means the depth from the root, and for each spot, in order, I record whether a null has already appeared.

**4. Template.** One loop is enough here, without `size`: only the order matters, not where levels end.

```cpp
bool isCompleteTree(TreeNode* root) {
    queue<TreeNode*> q;
    q.push(root);
    bool seenNull = false;
    while (!q.empty()) {
        TreeNode* node = q.front(); q.pop();
        if (!node) { seenNull = true; continue; }
        if (seenNull) return false;          // a real node after a gap
        q.push(node->left);
        q.push(node->right);
    }
    return true;
}
```

**5. Result check.** The left tree is complete; the right one isn't, because 7 comes out after the empty spot to its left.

### Example C: Reverse Odd Levels of Binary Tree

[LeetCode 2415](https://leetcode.com/problems/reverse-odd-levels-of-binary-tree/). In a perfect binary tree, reverse the values on every odd level (the root is level 0).
`root = [2, 3, 5, 8, 13, 21, 34]`

**1. Setup.** A level is the depth from the root, counted from 0.

**2. Key piece.** On odd levels, reverse the *values*: collect the level's nodes, then swap values from both ends inward.

**3. Picture.**

| level | values before | values after |
| --- | --- | --- |
| 0 | 2 | 2 |
| 1 | 3 5 | 5 3 |
| 2 | 8 13 21 34 | 8 13 21 34 |

> A level means the depth from the root, and for each odd level I record its nodes so their values can be reversed.

**4. Template.**

```cpp
TreeNode* reverseOddLevels(TreeNode* root) {
    vector<TreeNode*> level = {root};
    for (int depth = 0; !level.empty(); depth++) {
        if (depth % 2 == 1)
            for (int l = 0, r = level.size() - 1; l < r; l++, r--)
                swap(level[l]->val, level[r]->val);
        vector<TreeNode*> next;
        for (TreeNode* node : level)
            if (node->left) { next.push_back(node->left); next.push_back(node->right); }
        level = next;
    }
    return root;
}
```

**5. Result check.** The tree becomes `[2, 5, 3, 8, 13, 21, 34]`. A vector per level replaces the queue here, because the whole level is needed at once. Swapping values instead of nodes keeps the shape unchanged.

### Example D: Amount of Time for Binary Tree to Be Infected

[LeetCode 2385](https://leetcode.com/problems/amount-of-time-for-binary-tree-to-be-infected/). An infection starts at the node with value `start`. Each minute it spreads to every neighbor: parent and children. How many minutes until the whole tree is infected?

```
          1
        /   \
       5     3          start = 3
        \   / \
         4 10  6
        / \
       9   2
```

**1. Setup.** Levels are measured from the start node, so the infection must also travel *up*. Record every node's neighbors, parent included, turning the tree into a graph.

**2. Key piece.** Each level is one minute. The answer is the number of levels after the first.

**3. Picture.**

| minute | newly infected |
| --- | --- |
| 0 | 3 |
| 1 | 1 10 6 |
| 2 | 5 |
| 3 | 4 |
| 4 | 9 2 |

> A level means the minutes since the start node, and for each level I record that one more minute has passed.

**4. Template.**

```cpp
int amountOfTime(TreeNode* root, int start) {
    unordered_map<int, vector<int>> adj;
    function<void(TreeNode*)> link = [&](TreeNode* node) {
        for (TreeNode* child : {node->left, node->right}) {
            if (!child) continue;
            adj[node->val].push_back(child->val);
            adj[child->val].push_back(node->val);
            link(child);
        }
    };
    link(root);
    queue<int> q;
    unordered_set<int> seen = {start};
    q.push(start);
    int minutes = -1;
    while (!q.empty()) {
        int size = q.size();
        for (int i = 0; i < size; i++) {
            int u = q.front(); q.pop();
            for (int v : adj[u])
                if (seen.insert(v).second) q.push(v);
        }
        minutes++;
    }
    return minutes;
}
```

**5. Result check.** The answer is 4. `minutes` starts at −1 because the start node's own level takes no time. Values are unique in this problem, so they work as node ids.

## Part 7: Checklist

**Setup**

- [ ] A level's meaning is clear: depth from the root, or distance from some node.
- [ ] For distance from a node, parent links are added first.

**Key piece**

- [ ] You know what's recorded per level, and when to stop early.

**Picture**

- [ ] You can write the queue's contents at the start of each level.

**Template**

- [ ] `size` is read before the inner loop.
- [ ] When the whole level is needed at once, it's collected first.

**Result check**

- [ ] An empty tree returns the right empty answer.

## Part 8: Self-test

<details>
<summary>1. Why does a queue keep the levels in order?</summary>

Children are always added after everything already waiting, so every node of level d leaves before any node of level d + 1.
</details>

<details>
<summary>2. Why read <code>q.size()</code> before the inner loop?</summary>

The loop pushes children as it goes, so the size changes. The size at the start is exactly the current level's node count.
</details>

<details>
<summary>3. Why does level order find the minimum depth without visiting every node?</summary>

Levels are visited in increasing depth, so the first leaf found is the shallowest one, and the search can stop there.
</details>

<details>
<summary>4. How do you measure levels from a node that isn't the root?</summary>

Record each node's parent, so the tree becomes a graph with edges both ways. Then run level order from that node with a visited set.
</details>

<details>
<summary>5. Find the depth of the deepest node. Level order?</summary>

It works, but recursion returning heights is simpler and uses O(height) space instead of the widest level. Level order earns its place when the answer is per level, or the first level where something happens.
</details>

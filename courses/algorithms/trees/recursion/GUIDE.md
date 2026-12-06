# Trees: Recursion

## The whole idea

```
        1            returns 1 + 11 + 3 = 15
       / \
      2   3          2 returns 2 + 4 + 5 = 11;  3 returns 3
     / \
    4   5            leaves return themselves
```

A tree is a node plus two smaller trees. So almost every tree problem is solved the same way: ask each child for its answer, then combine the two answers with the node's own value, and hand the result to the parent. You never think about the whole tree, only about one node and what it needs from its children, or from its parent.

**What does each node return to its parent, and what does it get from its parent?**

| Word | Meaning |
| --- | --- |
| Subtree | A node together with everything below it |
| Base case | What an empty subtree (`nullptr`) returns |
| Bottom-up | The answer flows up: each node combines what its children return |
| Top-down | Context flows down: each node passes something to its children, like a running sum |
| Return value | What one call hands to its parent |
| Recorded answer | A best-so-far value kept outside the recursion, when the answer isn't what the root returns |

## Part 1: Intuition

### Managers and reports

A company asks every manager for their team's total headcount. No manager counts everyone. Each one asks their direct reports for *their* team totals, adds themselves, and reports the sum up. Someone with no reports just says "1." The CEO's number arrives without anyone ever seeing the whole org chart.

That's bottom-up recursion. Top-down is the opposite: a memo sent down the chain, like "your budget is what's left after your manager's share," with each person passing an updated memo to their reports.

### What made it work

The brute force often starts over at every node: computing a subtree's height from scratch at each node is O(n²). Returning each child's answer to its parent lets every node reuse it.

1. **A subtree is a smaller tree.** The same function answers it, so trusting the recursive call is safe: assume it returns the right answer for the child, and only get the node's own step right.
2. **Every node is visited once.** Each call does O(1) work plus its two calls, so the whole tree is O(n).

## Part 2: The template and the routine

### The template

```cpp
int dfs(TreeNode* node /*, what the parent passes down */) {
    if (!node) return 0;                     // base case
    int left = dfs(node->left);
    int right = dfs(node->right);
    return combine(node, left, right);       // what the parent needs
}
```

Each call returns the right answer for its own subtree. That's the promise a parent relies on when it trusts the recursive call.

### The routine

1. **Setup.** What does an empty subtree return? Does anything come down from the parent?
2. **Key piece.** What each call returns, and what it receives. This is where all the thinking goes.
3. **Picture.** Draw a small tree, and write each node's return value next to it, from the leaves up.
4. **Template.** Recurse on both children, then combine. Or pass context down, then combine.
5. **Result check.** Is the answer what the root returns, or something recorded along the way?

Before any code, fill in one sentence:

```cpp
// Each node returns ___, built from its children's ___, and gets ___ from its parent.
```

### One run

Sum every value in the tree drawn above.

1. **Setup.** An empty subtree sums to 0. Nothing comes down.
2. **Key piece.** Each node returns the sum of its subtree: its value plus both children's sums.
3. **Picture.** The return values, in the order the calls finish:

   | node | left returns | right returns | returns |
   | --- | --- | --- | --- |
   | 4 | 0 | 0 | 4 |
   | 5 | 0 | 0 | 5 |
   | 2 | 4 | 5 | 11 |
   | 3 | 0 | 0 | 3 |
   | 1 | 11 | 3 | 15 |

4. **Template.** `return node->val + dfs(node->left) + dfs(node->right);`
5. **Result check.** The root returns 15, which is the answer.

> Each node returns its subtree's sum, built from its children's sums, and gets nothing from its parent.

## Part 3: The routine, step by step

### Step 1: Setup

#### The base case is an empty tree

Return the value that "nothing" should contribute: 0 for a sum or a count, 0 for a height, `true` for "is this valid?", `nullptr` for a new tree. Handling `nullptr` once at the top means every node can call both children without checking them first.

### Step 2: Key piece

This is where all the thinking goes.

#### Bottom-up: return what the parent needs

Ask: "If I knew the answer for both children, what would I need to compute mine?" That's the return value. Heights, sums, counts, and "is this subtree valid?" all flow up.

#### Top-down: pass what the child needs

Some answers depend on the path from the root: the sum so far, the largest value above, the allowed range. Add a parameter, update it at the node, and pass it to both children.

#### Return one thing, record another

Sometimes what the parent needs isn't the final answer. The longest path *through* a node uses both children, but a parent can only extend a path through one of them. So the call returns the one-sided value to the parent, and updates a recorded best with the two-sided value at the node.

#### Return several values at once

When a parent needs two facts about a child, like "the best with this node taken" and "the best with it skipped," return both, as a `pair` or a small struct (Example B).

#### Binary search trees: use the order

In a BST, everything in the left subtree is smaller than the node and everything in the right subtree is bigger. That gives three tools:

| Tool | Use it for |
| --- | --- |
| Walk one path, left or right by comparison | search, insert, the split point between two values |
| Pass bounds down | checking that every node fits its allowed range |
| In-order traversal visits values in sorted order | the k-th smallest, comparing neighbors |

#### Traversal orders, and what each pins down

| Order | Visits | Pins down |
| --- | --- | --- |
| Preorder | node, left, right | the first value is the root |
| Inorder | left, node, right | the values before the root are the left subtree |
| Postorder | left, right, node | the last value is the root |

To rebuild a tree, take the root from preorder or postorder and find it in inorder. The number of values to its left is the left subtree's size, which splits both lists into the two subtrees. With preorder `1 2 3` and inorder `2 1 3`, the root is 1, the left subtree is `2`, and the right subtree is `3`. A map from value to inorder index makes each find O(1). One traversal alone can rebuild a tree only if it also writes a marker for every empty child.

### Step 3: Picture

Draw a tree of five to seven nodes. Write what goes down next to each edge, and what comes back up next to each node, finishing the leaves first. If you can fill in the tree by hand, the code is the same thing written once.

### Step 4: Template

#### Trust the recursive call

Don't trace the whole recursion in your head. Assume `dfs(node->left)` returns the right answer for the left subtree. Then check one thing: given correct answers from both children, does this node combine them correctly?

#### Changing the tree: assign the children

To delete or rebuild nodes, have `dfs` return the new subtree, and assign it: `node->left = dfs(node->left)`. A node that should disappear returns `nullptr` (Example D).

#### A BST walk doesn't need recursion

Walking one path is a loop: `while (node) node = (target < node->val) ? node->left : node->right;`. It uses O(1) space instead of the call stack.

### Step 5: Result check

#### Is the answer returned or recorded?

| The answer is | Where it comes from |
| --- | --- |
| A property of the whole tree, like its height or sum | what the root returns |
| The best over all nodes, like the longest path anywhere | a recorded value updated at every node |
| A yes/no for the whole tree | the root's return value, with `false` short-circuiting |

#### Leaves are not the same as empty

"A root-to-leaf path" ends at a node with no children, not at `nullptr`. Check for a leaf explicitly (Example A); otherwise a node with one child counts as a path end.

## Part 4: Cost and how to say it

#### Cost = one visit per node, call stack as deep as the tree

O(n) time. The call stack holds one frame per level: O(h), where h is the height. That's O(log n) for a balanced tree and O(n) for a tree shaped like a line.

#### What it's called

| Name | Shape |
| --- | --- |
| DFS, recursive traversal | visit the children, combine |
| Post-order | combine after both children: bottom-up |
| Pre-order | handle the node before the children: top-down |
| Tree DP | return several values per node, like taken and skipped |

#### In two sentences

> Every node's answer is built from its children's answers and its own value, with anything path-dependent passed down as a parameter, so one recursive function handles the whole tree. Each node is visited once, so it's O(n) time with a call stack as deep as the tree.

## Part 5: Recognizing it

| What you see in the problem | It's tree recursion |
| --- | --- |
| Height, size, sum, or "is it balanced?" | Bottom-up return value |
| Something about the path from the root | Top-down parameter |
| The best path or value anywhere in the tree | Return one thing, record another |
| Take-or-skip choices on a tree | Return a pair |
| Search, insert, validate, or rank in a BST | Use the order |
| Build or change a tree | Return the new subtree |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Answers per level, or distance from a node | [Trees: level order](../level-order/GUIDE.md) |
| Words sharing prefixes | [Trie](../../trie/GUIDE.md) |
| A graph that may have cycles | [Graphs: DFS](../../graphs/dfs/GUIDE.md), with a visited set |
| Listing every path or combination | [Backtracking](../../backtracking/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Path Sum | Top-down: pass the remaining sum |
| B. House Robber III | Return a pair: taken and skipped |
| C. Insert into a Binary Search Tree | Walk one path by order |
| D. Delete Leaves With a Given Value | Change the tree on the way back up |

### Example A: Path Sum

[LeetCode 112](https://leetcode.com/problems/path-sum/). Is there a root-to-leaf path whose values add up to `targetSum`?

```
          5
        /   \
       4     8
      /     / \
     11    13   4
    /  \          \
   7    2          1        targetSum = 22
```

**1. Setup.** An empty subtree has no path: `false`. The remaining sum comes down.

**2. Key piece.** Each node subtracts its value from the remaining sum and passes it on. A leaf succeeds if the remainder is exactly 0.

**3. Picture.** The two leaves under 11:

| path | remaining at the leaf |
| --- | --- |
| 5 → 4 → 11 → 7 | −5 |
| 5 → 4 → 11 → 2 | 0: found |

> Each node returns whether some path below it works, built from its children's answers, and gets the remaining sum from its parent.

**4. Template.**

```cpp
bool hasPathSum(TreeNode* root, int targetSum) {
    if (!root) return false;
    int remaining = targetSum - root->val;
    if (!root->left && !root->right) return remaining == 0;      // a leaf
    return hasPathSum(root->left, remaining) || hasPathSum(root->right, remaining);
}
```

**5. Result check.** The answer is true. The leaf check matters: without it, a node with one missing child would end a "path" at `nullptr`. The `||` stops as soon as one path works.

### Example B: House Robber III

[LeetCode 337](https://leetcode.com/problems/house-robber-iii/). Houses form a binary tree. You can't rob a house and its direct parent. Return the most you can rob.

```
        3
       / \
      4   5
     / \   \
    1   3   1
```

**1. Setup.** An empty subtree is worth 0 either way.

**2. Key piece.** Each node returns two values: the best if it's robbed, and the best if it isn't. Robbed means both children are skipped. Skipped means each child takes whichever of its two values is bigger.

**3. Picture.**

| node | rob it | skip it |
| --- | --- | --- |
| 1 (left leaf) | 1 | 0 |
| 3 (leaf) | 3 | 0 |
| 4 | 4 + 0 + 0 = 4 | max(1, 0) + max(3, 0) = 4 |
| 1 (right leaf) | 1 | 0 |
| 5 | 5 + 0 = 5 | max(1, 0) = 1 |
| 3 (root) | 3 + 4 + 1 = 8 | max(4, 4) + max(5, 1) = 9 |

> Each node returns its best with and without itself, built from its children's two values, and gets nothing from its parent.

**4. Template.**

```cpp
pair<int, int> robPair(TreeNode* node) {               // {robbed, skipped}
    if (!node) return {0, 0};
    auto [lRob, lSkip] = robPair(node->left);
    auto [rRob, rSkip] = robPair(node->right);
    int robbed = node->val + lSkip + rSkip;
    int skipped = max(lRob, lSkip) + max(rRob, rSkip);
    return {robbed, skipped};
}

int rob(TreeNode* root) {
    auto [robbed, skipped] = robPair(root);
    return max(robbed, skipped);
}
```

**5. Result check.** The answer is max(8, 9) = 9: rob 4 and 5. The root's two values are compared at the end, since either could win.

### Example C: Insert into a Binary Search Tree

[LeetCode 701](https://leetcode.com/problems/insert-into-a-binary-search-tree/). Insert a value into a BST and return the root. The value isn't already in the tree.

```
        4
       / \
      2   7          insert 5
     / \
    1   3
```

**1. Setup.** If the tree is empty, the new node is the root.

**2. Key piece.** Use the order: smaller goes left, bigger goes right. Walk down until the next step would be empty, and attach the new node there.

**3. Picture.** 5 > 4: go right to 7. 5 < 7: go left, which is empty. Attach 5 as 7's left child.

> Each step compares with the current node and goes left if smaller, right if bigger, and the new node fills the first empty spot.

**4. Template.**

```cpp
TreeNode* insertIntoBST(TreeNode* root, int val) {
    if (!root) return new TreeNode(val);
    TreeNode* cur = root;
    while (true) {
        TreeNode*& next = val < cur->val ? cur->left : cur->right;
        if (!next) { next = new TreeNode(val); break; }
        cur = next;
    }
    return root;
}
```

**5. Result check.** The root doesn't change, unless the tree was empty. Walking one path costs O(h), not O(n).

### Example D: Delete Leaves With a Given Value

[LeetCode 1325](https://leetcode.com/problems/delete-leaves-with-a-given-value/). Delete every leaf with value `target`. Keep going: a parent that becomes a leaf with that value is deleted too.

```
        1
       / \
      2   3
     /   / \
    2   2   4        target = 2
```

**1. Setup.** An empty subtree stays empty.

**2. Key piece.** Each call returns the subtree *after* deletions. Process the children first; then, if this node has become a leaf with the target value, return `nullptr`.

**3. Picture.** The bottom-left 2 is deleted, which makes its parent 2 a leaf, so it's deleted next. The 2 under 3 is deleted. What's left is `1 → 3 → 4` down the right side.

> Each node returns its subtree after deleting, built from its children's new subtrees, and gets the target from its parent.

**4. Template.**

```cpp
TreeNode* removeLeafNodes(TreeNode* root, int target) {
    if (!root) return nullptr;
    root->left = removeLeafNodes(root->left, target);    // children first
    root->right = removeLeafNodes(root->right, target);
    if (!root->left && !root->right && root->val == target) return nullptr;
    return root;
}
```

**5. Result check.** The result is 1 with right child 3, which has right child 4. Doing the children *before* the check is what makes the deletions cascade upward.

## Part 7: Checklist

**Setup**

- [ ] The base case returns what an empty subtree should contribute.

**Key piece**

- [ ] You named what each call returns and what it receives.
- [ ] If the answer isn't what the root returns, there's a recorded best.
- [ ] Rebuilding a tree takes the root from preorder or postorder and splits inorder at it.

**Picture**

- [ ] You can fill in a five-node tree by hand, leaves first.

**Template**

- [ ] Changes to the tree are assigned back: `node->left = dfs(node->left)`.
- [ ] BST problems use the order instead of visiting every node.

**Result check**

- [ ] "Leaf" is checked as a node with no children, not as `nullptr`.

## Part 8: Self-test

<details>
<summary>1. What does "trust the recursive call" mean?</summary>

Assume `dfs(child)` returns the correct answer for the child's subtree, and only check that the node combines its children's answers correctly.
</details>

<details>
<summary>2. When does information go down instead of up?</summary>

When a node's answer depends on its path from the root, like the sum so far, the largest value above it, or the range a BST node must fit in. Pass it as a parameter.
</details>

<details>
<summary>3. When do you record an answer instead of returning it?</summary>

When the best value anywhere uses both children at once, like a path through a node, but the parent can only extend one side. Return the one-sided value, and record the two-sided one.
</details>

<details>
<summary>4. Return the values level by level. Recursion?</summary>

It's possible with a depth parameter, but a queue hands out the levels in order directly. Recursion fits answers built from subtrees.
</details>

<details>
<summary>5. What three facts about BSTs replace visiting every node?</summary>

Walk one path by comparing, pass bounds down to validate, and use the fact that in-order traversal visits values in sorted order.
</details>

<details>
<summary>6. What does the recursion cost in space?</summary>

O(h) for the call stack: O(log n) for a balanced tree, O(n) for a tree shaped like a line.
</details>

<details>
<summary>7. Preorder is 1 2 4 3 and inorder is 4 2 1 3. What does the left subtree look like?</summary>

The root is 1, first in preorder. In inorder, 4 and 2 come before it, so they're the left subtree. In preorder its nodes come next, 2 then 4, so 2 is its root and 4 is 2's left child.
</details>

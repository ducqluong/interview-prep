# Divide and Conquer: Split, Solve, Combine

## The whole idea

```
              5 2 4 1
            /         \
         5 2           4 1          split in half
        /   \         /   \
       5     2       4     1        one element: already solved
        \   /         \   /
         2 5           1 4          combine: merge two sorted halves
            \         /
              1 2 4 5               combine again
```

Split the problem into two halves, solve each half the same way, then combine the two answers. The halves keep shrinking until each is trivial, like one element. The whole skill is the combine step: what can you compute about the whole from the two halves' answers, in linear time? When combining is O(n), the total is O(n log n), because there are log n levels of halving.

**What does the combine step compute across the middle?**

| Word | Meaning |
| --- | --- |
| Split | Cut the input into two halves, usually at the middle |
| Base case | A piece small enough to answer directly, like one element |
| Combine | Build the whole's answer from the two halves' answers |
| Cross pair | A pair with one element in each half; only the combine step can see it |
| Merge | Combine two sorted halves into one sorted range |

## Part 1: Intuition

### Sorting a stack of exam papers

A teacher has 400 exams to sort by name. She hands half to each of two assistants, who each split theirs again, and so on, until someone holds one exam, which is already sorted. Then everyone hands back sorted piles, and each person merges two sorted piles into one by repeatedly taking whichever top exam comes first alphabetically.

No one ever compares exams that are far apart. All the work happens while merging, and merging two sorted piles is fast.

### What made it work

The brute force compares every pair: O(n²). After a split, pairs inside a half belong to the smaller problem, and sorted halves let one pass handle every pair that crosses the middle: O(n log n).

1. **The halves are smaller versions of the same problem.** The same function solves them, so trust the recursive call: assume it returns each half solved, and only get the split and the combine right.
2. **The combine step is cheap because the halves are already solved.** Two sorted halves merge in linear time. Pairs inside each half were already handled, so the combine only deals with pairs that cross the middle.

## Part 2: The template and the routine

### The template

```cpp
long long solve(vector<int>& a, int lo, int hi) {     // [lo, hi)
    if (hi - lo <= 1) return 0;
    int mid = lo + (hi - lo) / 2;
    long long count = solve(a, lo, mid) + solve(a, mid, hi);
    // count pairs with one end in each half, using that both halves are sorted
    inplace_merge(a.begin() + lo, a.begin() + mid, a.begin() + hi);
    return count;
}
```

Each call returns its piece solved: sorted, counted, or built. The combine step relies on that for both halves and only handles what crosses the middle.

### The routine

1. **Setup.** How do you split, and what's the base case?
2. **Key piece.** What the combine step computes across the middle. This is where all the thinking goes.
3. **Picture.** Draw the recursion tree for a small input, and write each combine's result.
4. **Template.** Recurse on both halves; then combine, often while merging.
5. **Result check.** Overflow in the counts, and the empty or single-element input.

Before any code, fill in one sentence:

```cpp
// Each half returns ___, and combining counts ___ across the middle.
```

### One run

Merge sort `{5, 2, 4, 1}`.

1. **Setup.** Split at the middle. A single element is sorted.
2. **Key piece.** The combine step merges two sorted halves into one.
3. **Picture.**

   | combine | left half | right half | result |
   | --- | --- | --- | --- |
   | 1 | 5 | 2 | 2 5 |
   | 2 | 4 | 1 | 1 4 |
   | 3 | 2 5 | 1 4 | 1 2 4 5 |

4. **Template.** `solve` on `[0, 2)` and `[2, 4)`, then merge.
5. **Result check.** `{1, 2, 4, 5}`. Each of the log n levels does O(n) merging work, so the sort is O(n log n).

> Each half returns itself sorted, and combining merges them.

## Part 3: The routine, step by step

### Step 1: Setup

#### Split in half, not by one

Splitting off one element at a time makes n levels, and the total becomes O(n²). Halving makes log n levels. That depth is what makes divide and conquer fast.

#### The base case is the smallest piece

One element (or zero) is usually already answered: sorted, no pairs, its own max. Return immediately.

### Step 2: Key piece

This is where all the thinking goes.

#### Cross pairs only appear in the combine

When counting pairs `i < j` with some condition, every pair is either inside the left half, inside the right half, or crossing the middle. The recursive calls count the first two kinds. The combine step must count only the crossing ones, and do it fast.

#### Sorted halves make crossing pairs countable in one pass

After both halves are sorted, their *order inside each half* is lost, but the left half still holds exactly the elements that came before every element of the right half. So for each element of the right half, the left elements that pair with it form a block, found with a pointer that only moves forward (Example C).

#### Not every problem merges

The combine step can be anything linear: attaching two subtrees under a middle root, taking the larger of two answers, or splitting at a value that can never be part of an answer (Example B).

#### Build an answer from two smaller answers that can't interact

Some problems ask you to construct an arrangement, not count one. Split the values into two groups that can never break the rule together, build each group as a smaller copy of the problem, and put one group after the other.

For the rule "no middle value is the average of two values on either side of it," put every odd value before every even value. An odd plus an even is odd, so it's never twice anything, and no bad triple can cross the groups. Each group is a smaller arrangement with its values mapped by `x → 2x − 1` or `x → 2x`. Doubling and shifting every value keeps "one is the average of the other two" exactly as true or false as before.

```
n = 2:   1 2
n = 4:   odds 2x − 1 → 1 3,   evens 2x → 2 4,   together 1 3 2 4
```

### Step 3: Picture

Draw the recursion tree for 4 to 8 elements, as in the One run. Write the halves at each combine and what it computes. If you can fill it in by hand, the combine step is right.

### Step 4: Template

#### Count first, then merge

When counting cross pairs, count while both halves are still separate and sorted, then merge. Merging first loses which side each element came from.

#### `inplace_merge` or your own merge

`inplace_merge` merges two adjacent sorted ranges. Writing your own merge with a temporary array lets you count during the merge itself, in the same loop.

### Step 5: Result check

#### Counts can be large

Up to n(n − 1)/2 pairs: about 5 × 10^9 for 10^5 elements. Use `long long`.

## Part 4: Cost and how to say it

#### Cost = log n levels × O(n) per level

Each level of halving does O(n) total combining work, and there are log n levels: O(n log n) time, with O(n) extra space for merging and O(log n) for the recursion.

The same reading works for any recursion: draw the call tree, then multiply the work per level by the number of levels, or the number of calls by the work per call.

| Each call | Total |
| --- | --- |
| splits in half, then combines in O(n) | O(n log n) |
| splits in half, then combines in O(1) | O(n) |
| keeps one half, with O(1) work | O(log n) |
| keeps one half, with O(n) work | O(n) |
| makes two calls on n − 1 | O(2ⁿ) |

#### What it's called

| Name | Shape |
| --- | --- |
| Divide and conquer | split, solve both halves, combine |
| Merge sort | combine by merging |
| Counting inversions | count cross pairs while merging |

#### In two sentences

> Split the input in half, solve each half recursively, and combine their answers in linear time, counting anything that crosses the middle. With log n levels of O(n) combining, the whole problem is O(n log n).

## Part 5: Recognizing it

| What you see in the problem | It's divide and conquer |
| --- | --- |
| Count pairs i < j with a condition, faster than O(n²) | Count cross pairs while merging |
| Sort, without using the library | Merge sort |
| Build a balanced tree from sorted data | The middle is the root; recurse on each side |
| An answer can't contain some value, so split around it | Split at that value |
| Every way to split an expression or a grid | Split at each point; combine the sides' results |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Choices that overlap and repeat across splits | [Dynamic programming](../dynamic-programming/README.md) |
| Searching a sorted range for one boundary | [Binary search](../binary-search/GUIDE.md) |
| Counts under changing data | [Range queries](../range-queries/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Convert Sorted Array to Binary Search Tree | Combine by attaching two subtrees |
| B. Longest Substring with At Least K Repeating Characters | Split at a value no answer can contain |
| C. Counting inversions | Count cross pairs while merging |

### Example A: Convert Sorted Array to Binary Search Tree

[LeetCode 108](https://leetcode.com/problems/convert-sorted-array-to-binary-search-tree/). Build a height-balanced BST from a sorted array.
`nums = {-10, -3, 0, 5, 9}`

**1. Setup.** Split at the middle index. An empty range is an empty tree.

**2. Key piece.** The middle element is the root. Each half builds its own subtree, and the combine attaches them as the root's children.

**3. Picture.**

```
range -10 … 9:  middle 0          root 0
left  -10 … -3: middle -3         0's left child, with -10 below it
right   5 … 9:  middle 9          0's right child, with 5 below it
```

> Each half returns its own balanced subtree, and combining attaches them under the middle element.

**4. Template.**

```cpp
TreeNode* buildBST(vector<int>& nums, int lo, int hi) {   // [lo, hi)
    if (lo >= hi) return nullptr;
    int mid = lo + (hi - lo) / 2;
    TreeNode* root = new TreeNode(nums[mid]);
    root->left = buildBST(nums, lo, mid);
    root->right = buildBST(nums, mid + 1, hi);
    return root;
}

TreeNode* sortedArrayToBST(vector<int>& nums) { return buildBST(nums, 0, nums.size()); }
```

**5. Result check.** The root is 0. The two sides differ in size by at most one at every node, so the tree is balanced. Building takes O(n): each element becomes one node.

### Example B: Longest Substring with At Least K Repeating Characters

[LeetCode 395](https://leetcode.com/problems/longest-substring-with-at-least-k-repeating-characters/). Return the length of the longest substring where every character appears at least k times.
`s = "ababbc"`, `k = 2`

**1. Setup.** The base case: a string shorter than k can't work, so return 0.

**2. Key piece.** If some character appears fewer than k times in the whole string, no valid substring can contain it. Split the string at every copy of it, and solve each piece. If every character appears at least k times, the whole string is the answer.

**3. Picture.**

| string | counts | Action |
| --- | --- | --- |
| ababbc | a 2, b 3, c 1 | c appears once: split into "ababb" and "" |
| ababb | a 2, b 3 | every count ≥ 2: return 5 |

> Each piece returns its longest valid substring, and combining takes the best piece.

**4. Template.**

```cpp
int longestSubstring(string s, int k) {
    if ((int)s.size() < k) return 0;
    int cnt[26] = {};
    for (char c : s) cnt[c - 'a']++;
    for (int i = 0; i < (int)s.size(); i++) {
        if (cnt[s[i] - 'a'] < k) {                 // s[i] can't be in any answer
            int best = 0, start = 0;
            for (int j = 0; j <= (int)s.size(); j++)
                if (j == (int)s.size() || cnt[s[j] - 'a'] < k) {
                    best = max(best, longestSubstring(s.substr(start, j - start), k));
                    start = j + 1;
                }
            return best;
        }
    }
    return s.size();                               // every character appears at least k times
}
```

**5. Result check.** The answer is 5, for `"ababb"`. Each level of splitting removes at least one letter from consideration, so the depth is at most 26.

### Example C: Counting inversions

Count the pairs `i < j` with `nums[i] > nums[j]`.
`nums = {3, 1, 2, 5, 4}`

**1. Setup.** Split at the middle. A single element has no pairs.

**2. Key piece.** With both halves sorted, for each element `y` of the right half, the left-half elements bigger than `y` form a block at the end of the left half. A pointer `i` that only moves forward finds where that block starts.

**3. Picture.**

| combine | left (sorted) | right (sorted) | cross pairs |
| --- | --- | --- | --- |
| 1 | 3 | 1 | 1: (3, 1) |
| 2 | 5 | 4 | 1: (5, 4) |
| 3 | 2 | 4 5 | 0 |
| 4 | 1 3 | 2 4 5 | 1: (3, 2) |
| | | total | 3 |

> Each half returns its own inversion count and comes back sorted, and combining counts the left elements bigger than each right element.

**4. Template.**

```cpp
long long countInversions(vector<int>& a, int lo, int hi) {    // [lo, hi)
    if (hi - lo <= 1) return 0;
    int mid = lo + (hi - lo) / 2;
    long long count = countInversions(a, lo, mid) + countInversions(a, mid, hi);
    int i = lo;
    for (int j = mid; j < hi; j++) {
        while (i < mid && a[i] <= a[j]) i++;
        count += mid - i;                       // a[i..mid) are all bigger than a[j]
    }
    inplace_merge(a.begin() + lo, a.begin() + mid, a.begin() + hi);
    return count;
}
```

**5. Result check.** The answer is 3. Counting happens before the merge, while the halves are still separate. The count can reach about n²/2, so it's `long long`.

## Part 7: Checklist

**Setup**

- [ ] The split is in half, so the depth is log n.
- [ ] The base case returns right away.

**Key piece**

- [ ] The combine counts only what crosses the middle.
- [ ] An arrangement to build is split into two groups that can't break the rule together.

**Picture**

- [ ] You can fill in the recursion tree for 4 to 8 elements.

**Template**

- [ ] Cross pairs are counted before merging.

**Result check**

- [ ] Pair counts use `long long`.

## Part 8: Self-test

<details>
<summary>1. Count pairs i < j with nums[i] + nums[j] == k. Divide and conquer?</summary>

It works, but a hash map counts them in one O(n) pass. Counting during merge sort earns its O(n log n) when no single lookup finds the partners, as with nums[i] > 2 × nums[j].
</details>

<details>
<summary>2. Which pairs does the combine step count?</summary>

Only the pairs with one element in each half. Pairs inside a half were counted by its own recursive call.
</details>

<details>
<summary>3. Why do sorted halves make cross pairs fast to count?</summary>

Every left element still comes before every right element, and in sorted order the matching left elements form one block, found with a pointer that only moves forward.
</details>

<details>
<summary>4. Why count before merging, not after?</summary>

Merging mixes the halves, so you can no longer tell which elements came from the left.
</details>

<details>
<summary>5. Why must the split be in half?</summary>

Halving gives log n levels. Peeling off one element at a time gives n levels, and the total becomes O(n²).
</details>

<details>
<summary>6. To arrange 1 to n so that no middle value is the average of two values on either side of it, why put the odd values before the even ones?</summary>

An odd plus an even is odd, never twice a whole number, so no bad triple crosses the groups. Each group is a smaller arrangement mapped by `2x − 1` or `2x`, which keeps the rule.
</details>

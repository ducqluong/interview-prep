# Dynamic Programming: Linear

## The whole idea

```
cost:          10   15   20
step:     0    1    2    3 (top)
dp:       0    0    10   15
```

Dynamic programming answers a big question by answering smaller versions of it first and storing them in a table. In linear DP, the table is a row: `dp[i]` is the answer for the first i elements, or for the elements ending at i. Each cell is built from cells already filled, usually the last one or two, sometimes every earlier one. Fill the row in order, and the last cell, or the best cell, is the answer.

**What does `dp[i]` mean, and which earlier cells is it built from?**

| Word | Meaning |
| --- | --- |
| State | What one cell of the table stands for, said in one sentence |
| Transition | The formula that builds a cell from cells already filled |
| Base case | A cell filled directly, with no transition, like the empty prefix |
| Fill order | The order cells are filled, so every cell a transition reads is already done |
| Prefix | The first i elements, `a[0]` to `a[i − 1]` |

## Part 1: Intuition

### Climbing with receipts

You climb a staircase and pay at each step you leave from. You can go up one step or two. To know the cheapest way to reach step 10, you don't need to try every route. You only need two numbers: the cheapest way to reach step 9 and the cheapest way to reach step 8. Whoever reached those steps already kept a receipt. Each step's receipt is written once, from the two receipts below it.

### What made it work

The brute force tries every sequence of choices: exponentially many, like the 2ⁿ ways to climb n stairs. They pass through the same steps, and the best way on from each step is worked out again for every route that reaches it.

1. **The best route to i only depends on the best routes to the steps it comes from.** How you reached step 8 doesn't change what it costs to go from 8 to 10. So the best answer for i is built from the best answers for smaller i.
2. **Each answer is computed once.** Trying every route repeats the same smaller questions exponentially often. The table answers each one once, so the cost is the number of cells times the work per cell.

## Part 2: The template and the routine

### The template

```cpp
vector<long long> dp(n + 1);
dp[0] = /* the answer for the empty prefix */;
for (int i = 1; i <= n; i++)
    dp[i] = /* the best of, or the sum over, each choice for the last element, built from earlier dp */;
return dp[n];
```

When `dp[i]` is filled, every cell it reads is already final, so `dp[i]` is final as soon as it's written.

### The routine

1. **Setup.** Say what `dp[i]` means in one sentence, and fill the base cases.
2. **Key piece.** The transition: the choices for the last element, and which earlier cell each choice reads. This is where all the thinking goes.
3. **Picture.** The row of cells, filled by hand on a small input.
4. **Template.** Fill in an order where everything a cell reads is already done.
5. **Result check.** Read the answer: the last cell, or the best over all cells.

Before any code, fill in one sentence:

```cpp
// dp[i] is ___, it's built from ___, and the answer is ___.
```

### One run

[Min Cost Climbing Stairs, LeetCode 746](https://leetcode.com/problems/min-cost-climbing-stairs/). `cost[i]` is paid when you leave step i, going up one or two steps. You can start on step 0 or step 1. Find the cheapest way to reach the top, one past the last step.
`cost = {10, 15, 20}`

1. **Setup.** `dp[i]` is the cheapest way to stand on step i. Starting is free: `dp[0] = dp[1] = 0`.
2. **Key piece.** You arrive at step i from step i − 1 or step i − 2: `dp[i] = min(dp[i − 1] + cost[i − 1], dp[i − 2] + cost[i − 2])`.
3. **Picture.**

   | i | from i − 1 | from i − 2 | dp[i] |
   | --- | --- | --- | --- |
   | 0 | | | 0 |
   | 1 | | | 0 |
   | 2 | 0 + 15 = 15 | 0 + 10 = 10 | 10 |
   | 3 | 10 + 20 = 30 | 0 + 15 = 15 | 15 |

4. **Template.** Each cell reads the two cells to its left, so left to right works.
5. **Result check.** The top is step 3, so the answer is `dp[3] = 15`.

> dp[i] is the cheapest way to stand on step i, it's built from steps i − 1 and i − 2, and the answer is dp[n].

```cpp
int minCostClimbingStairs(vector<int>& cost) {
    int n = cost.size();
    vector<int> dp(n + 1, 0);
    for (int i = 2; i <= n; i++)
        dp[i] = min(dp[i - 1] + cost[i - 1], dp[i - 2] + cost[i - 2]);
    return dp[n];
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### Say what a cell means, in words, before the formula

Write "dp[i] is the ___ of ___" in plain words first. Every bug in the transition comes from a cell whose meaning was vague. "dp[i] is the answer up to i" is vague: does it include element i? Must it use element i?

#### Two common meanings: the first i elements, or ending at i

| `dp[i]` means | Use it when | The answer is |
| --- | --- | --- |
| the best for the first i elements | each element is taken or skipped | `dp[n]` |
| the best for a run or subsequence that ends exactly at element i | the next element only fits after the right previous one | the best over every `dp[i]` |

#### Size the table n + 1 for prefixes

With `dp[i]` meaning the first i elements, `dp[0]` is the empty prefix, a real state with a known answer: 0 ways to spend, 1 way to decode an empty string. Element i − 1 is the newest element in `dp[i]`.

### Step 2: Key piece

This is where all the thinking goes.

#### List the choices for the last element

The transition comes from asking what happened at the last element. Each choice reads one earlier cell, and the cell combines them: `max` or `min` for the best, `+` for counting ways.

| How far back a choice reaches | Example |
| --- | --- |
| a fixed one or two cells | climbing one or two steps |
| up to k cells | the last group is at most k long |
| every earlier cell | the previous element can be any earlier one that fits |
| a cell found by a value, not an index | the previous element is a specific value (Example B) |
| the latest earlier item that fits, with the items sorted | found by binary search instead of a scan |

#### The last group, when elements come in groups

If the elements are split into groups, the choice is where the last group starts. `dp[i]` tries each start j for a last group `j..i − 1` that's allowed, and reads `dp[j]` for everything before it (Example C).

### Step 3: Picture

Draw the row with its index above each cell. For each cell, write what each choice reads and what it gives, then circle the winner. The table in the one run above is the picture.

### Step 4: Template

#### Fill so that every cell's sources are done

If cells read cells on their left, fill left to right. If a choice jumps *forward*, like "solving this question means skipping the next b," the cell reads cells on its right, so fill right to left (Example A).

#### Every earlier cell is too slow: keep the best ending for each length

The longest increasing subsequence, with `dp[i]` ending at i, reads every earlier cell: O(n²). It can be O(n log n). Keep `tails[len]`, the smallest value that ends any increasing subsequence of length `len + 1` so far. A smaller ending is always better, since more values can follow it. Each new x replaces the first tail that's at least x, found by binary search, or extends the list when every tail is smaller.

| x | tails |
| --- | --- |
| 3 | 3 |
| 1 | 1 |
| 4 | 1 4 |
| 1 | 1 4 |
| 5 | 1 4 5 |
| 9 | 1 4 5 9 |
| 2 | 1 2 5 9 |
| 6 | 1 2 5 6 |

The length is 4, like `1 4 5 9`. `tails` stays sorted, but it isn't a real subsequence: `1 2 5 6` never appears in that order. Lower bound gives strictly increasing subsequences; for non-decreasing ones, replace the first tail greater than x.

```cpp
int lisLength(vector<int>& a) {
    vector<int> tails;
    for (int x : a) {
        auto it = lower_bound(tails.begin(), tails.end(), x);
        if (it == tails.end()) tails.push_back(x);
        else *it = x;
    }
    return tails.size();
}
```

#### Keep only what the transition reads

When each cell reads only the last two, two variables replace the row: O(1) space. Write the full table first; shrink it only once the table version is right.

### Step 5: Result check

#### The last cell or the best cell

A prefix meaning answers with `dp[n]`. An "ends at i" meaning answers with the best over every i, since the best run can end anywhere.

#### Overflow and impossible cells

Counts of ways grow fast: take them mod 10⁹ + 7 if the problem says so, and use `long long`. For a minimum, mark impossible cells with a large value, and check it before adding to it.

## Part 4: Cost and how to say it

#### Cost = cells × choices per cell

n cells with two choices each is O(n). Looking back at every earlier cell is O(n²). A hash map lookup instead of a scan keeps it O(n). Space is O(n), or O(1) when only the last few cells are read.

#### What it's called

| Name | Shape |
| --- | --- |
| Dynamic programming, DP | store answers to smaller questions in a table |
| Bottom-up, tabulation | fill the table in order, smallest first |
| Recurrence | the transition as a formula |

#### In two sentences

> `dp[i]` is the best answer for the first i elements, and it's built from the best answers for shorter prefixes, one per choice for the last element. Filling the row in order computes each answer once, so the cost is the number of cells times the choices per cell.

## Part 5: Recognizing it

| What you see in the problem | It's linear DP |
| --- | --- |
| The best total or the number of ways, along a line | `dp[i]` over the prefix |
| A choice at each element that affects the next few | take or skip, reading back |
| The longest subsequence that follows a rule | `dp[i]` ending at i |
| Split a string or array into valid pieces | the last piece's start |
| Trying every combination would be exponential | the same smaller questions repeat |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| A local best choice is always safe | [Greedy](../../greedy/GUIDE.md) |
| A capacity or target sum | [DP: knapsack](../knapsack/GUIDE.md) |
| Each step has a few modes, like holding or not | [DP: state machine](../state-machine/GUIDE.md) |
| Every combination must be listed, not counted | [Backtracking](../../backtracking/GUIDE.md) |
| A contiguous window with a running condition | [Sliding window](../../sliding-window/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Solving Questions With Brainpower | Fill from the right |
| B. Longest Arithmetic Subsequence of Given Difference | The earlier cell is found by value |
| C. Filling Bookcase Shelves | The last group's start |

### Example A: Solving Questions With Brainpower

[LeetCode 2140](https://leetcode.com/problems/solving-questions-with-brainpower/). Go through the questions in order. `questions[i] = [points, brainpower]`: solving question i earns its points but skips the next `brainpower` questions. Skipping it costs nothing. Return the most points.
`questions = {{3, 2}, {4, 3}, {4, 4}, {2, 5}}`

**1. Setup.** Solving question i decides which question comes next, so think from question i onward. `dp[i]` is the most points from questions i to the end. `dp[n] = 0`.

**2. Key piece.** Skip it: `dp[i + 1]`. Solve it: `points + dp[i + brainpower + 1]`, or just `points` if that's past the end.

**3. Picture.**

| i | skip | solve | dp[i] |
| --- | --- | --- | --- |
| 4 | | | 0 |
| 3 | 0 | 2 + dp[4] = 2 | 2 |
| 2 | 2 | 4 + dp[4] = 4 | 4 |
| 1 | 4 | 4 + dp[4] = 4 | 4 |
| 0 | 4 | 3 + dp[3] = 5 | 5 |

> dp[i] is the most points from question i onward, it's built from dp[i + 1] and dp[i + brainpower + 1], and the answer is dp[0].

**4. Template.**

```cpp
long long mostPoints(vector<vector<int>>& questions) {
    int n = questions.size();
    vector<long long> dp(n + 1, 0);
    for (int i = n - 1; i >= 0; i--) {
        int next = min(n, i + questions[i][1] + 1);
        dp[i] = max(dp[i + 1], questions[i][0] + dp[next]);
    }
    return dp[0];
}
```

**5. Result check.** The answer is 5: solve question 0, skip 1 and 2, solve 3. `min(n, ...)` sends every jump past the end to `dp[n] = 0`. With up to 10⁵ questions worth up to 10⁵ points, the total needs `long long`.

### Example B: Longest Arithmetic Subsequence of Given Difference

[LeetCode 1218](https://leetcode.com/problems/longest-arithmetic-subsequence-of-given-difference/). Return the length of the longest subsequence of `arr` in which each element minus the one before it equals `difference`.
`arr = {1, 5, 7, 8, 5, 3, 4, 2, 1}`, `difference = -2`

**1. Setup.** A subsequence ending at x must have `x − difference` just before it. So the state is a value: `len[x]` is the longest such subsequence ending with value x, among the elements seen so far.

**2. Key piece.** `len[x] = len[x − difference] + 1`, reading 0 if that value hasn't appeared. Scanning earlier indices for the right value would be O(n²); a hash map finds it in O(1).

**3. Picture.**

| x | looks up | len[x] |
| --- | --- | --- |
| 1 | 3 | 1 |
| 5 | 7 | 1 |
| 7 | 9 | 1 |
| 8 | 10 | 1 |
| 5 | 7 | 2 |
| 3 | 5 | 3 |
| 4 | 6 | 1 |
| 2 | 4 | 2 |
| 1 | 3 | 4 |

The second 5 extends the 7 before it, and the last 1 finishes `7 5 3 1`.

> len[x] is the longest subsequence ending with value x, it's built from len[x − difference], and the answer is the largest len.

**4. Template.**

```cpp
int longestSubsequence(vector<int>& arr, int difference) {
    unordered_map<int, int> len;
    int best = 0;
    for (int x : arr) {
        auto it = len.find(x - difference);
        len[x] = (it == len.end() ? 0 : it->second) + 1;
        best = max(best, len[x]);
    }
    return best;
}
```

**5. Result check.** The answer is 4. It's an "ends at" state, so the answer is the best over all values, not the last one written. `find` looks without inserting; `len[x - difference]` would insert a 0 for every missing value.

### Example C: Filling Bookcase Shelves

[LeetCode 1105](https://leetcode.com/problems/filling-bookcase-shelves/). Place the books in order on shelves of width `shelfWidth`. `books[i] = [thickness, height]`. Each shelf holds a run of consecutive books whose thicknesses fit, and its height is its tallest book. Return the smallest total height.
`books = {{1, 1}, {2, 3}, {2, 3}, {1, 1}, {1, 1}, {1, 1}, {1, 2}}`, `shelfWidth = 4`

**1. Setup.** `dp[i]` is the smallest height for the first i books. `dp[0] = 0`.

**2. Key piece.** The choice is where the last shelf starts. For each j going back from i − 1, books j to i − 1 share the last shelf while they fit: `dp[i] = min(dp[j] + tallest of books j..i − 1)`. Stop once the width is over.

**3. Picture.**

| i | best last shelf | dp[i] |
| --- | --- | --- |
| 1 | book 0 | 0 + 1 = 1 |
| 2 | books 0, 1 | 0 + 3 = 3 |
| 3 | books 1, 2 | 1 + 3 = 4 |
| 4 | book 3 | 4 + 1 = 5 |
| 5 | books 3, 4 | 4 + 1 = 5 |
| 6 | books 3, 4, 5 | 4 + 1 = 5 |
| 7 | books 3 to 6 | 4 + 2 = 6 |

> dp[i] is the smallest height for the first i books, it's built from dp[j] for each start j of the last shelf, and the answer is dp[n].

**4. Template.**

```cpp
int minHeightShelves(vector<vector<int>>& books, int shelfWidth) {
    int n = books.size();
    vector<int> dp(n + 1, INT_MAX);
    dp[0] = 0;
    for (int i = 1; i <= n; i++) {
        int width = 0, tallest = 0;
        for (int j = i - 1; j >= 0; j--) {          // books j..i-1 on the last shelf
            width += books[j][0];
            if (width > shelfWidth) break;
            tallest = max(tallest, books[j][1]);
            dp[i] = min(dp[i], dp[j] + tallest);
        }
    }
    return dp[n];
}
```

**5. Result check.** The answer is 6. Growing the last shelf from right to left lets one running width and one running height cover every start, so each cell costs at most the number of books that fit: O(n × shelf size).

## Part 7: Checklist

**Setup**

- [ ] `dp[i]` is said in words: the first i elements, or ending at i.
- [ ] The base cases are filled, including the empty prefix.

**Key piece**

- [ ] Each choice for the last element reads one earlier cell.
- [ ] Group problems try every start of the last group.
- [ ] A look back to the latest compatible item is a binary search over the sorted items.

**Picture**

- [ ] You can fill the row by hand on a small input.

**Template**

- [ ] Every cell's sources are filled before it, left to right or right to left.
- [ ] A look back at every earlier cell that's too slow keeps the best ending for each length instead.

**Result check**

- [ ] The answer is `dp[n]` for a prefix, or the best cell for "ends at i."
- [ ] Large counts use `long long` or the mod; impossible cells are checked before adding.

## Part 8: Self-test

<details>
<summary>1. Why does storing answers in a table beat trying every combination?</summary>

Trying every combination answers the same smaller questions again and again. The table answers each once, so the cost is the number of cells times the work per cell.
</details>

<details>
<summary>2. When is the answer the best cell instead of the last one?</summary>

When `dp[i]` means "ending exactly at i." The best run can end anywhere, so you take the best over all i.
</details>

<details>
<summary>3. When do you fill right to left?</summary>

When a choice at i reads cells after i, like a jump forward. Each cell's sources must be filled first.
</details>

<details>
<summary>4. Why make the table n + 1 long for prefixes?</summary>

`dp[0]` is the empty prefix, a real state with a known answer, so every transition can read back to it without a special case.
</details>

<details>
<summary>5. How do you find the transition?</summary>

Ask what happened at the last element: list each choice, find the earlier cell it reads, and combine with max, min, or sum.
</details>

<details>
<summary>6. The best choice at i depends on which option was taken at the step before. Is one number per i enough?</summary>

No. That fact decides the future, so it goes in the state: `dp[i][option]`, a state machine with one mode per option.
</details>

<details>
<summary>7. Why is it safe to replace a tail with a smaller value when finding the longest increasing subsequence in O(n log n)?</summary>

A smaller ending for the same length can only help: anything that could follow the old tail can follow the new one. Replacing a tail never changes how many lengths are known.
</details>

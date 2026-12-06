# Dynamic Programming: Interval

## The whole idea

```
arr = 6 2 4

length 1:   [6] = 0      [2] = 0      [4] = 0
length 2:   [6 2] = 12   [2 4] = 8
length 3:   [6 2 4]:  split after 6:   0 + 8 + 6 × 4 = 32
                      split after 2:  12 + 0 + 6 × 4 = 36
            [6 2 4] = 32
```

Interval DP answers a question about a range, `l` to `r`, from the answers for the ranges inside it. `dp[l][r]` is the answer for the elements from l to r. A range is built from shorter ranges in one of two ways: by taking off an end, `[l + 1, r]` or `[l, r − 1]`, or by splitting it at some k into `[l, k]` and `[k + 1, r]`. Filling ranges from shortest to longest means every range a cell reads is already done. The answer is the whole range, `dp[0][n − 1]`.

**What does `dp[l][r]` mean, and how is a range built from shorter ones?**

| Word | Meaning |
| --- | --- |
| Range | The elements from index l to index r, both included |
| Length | `r − l + 1`, the number of elements in the range |
| Ends | The first and last elements of a range, `l` and `r` |
| Split point | An index k that divides the range into `[l, k]` and `[k + 1, r]` |
| Single element | A range of length 1, the base case |

## Part 1: Intuition

### Gluing a chain

Pieces sit in a row, and you glue neighbors together, two at a time, until one piece is left. Each glue step has a cost that depends on the two pieces. Think about the *last* glue step: it joins a left part and a right part, and the place between them is some split point. Before that step, the left part and the right part were each glued on their own, and each of those is a shorter range with its own best cost. So the best for the whole row is the best split, plus the best for each side.

### What made it work

The brute force tries every order of merges, splits, or removals: exponentially many. Different orders keep producing the same smaller range, and each one solves it again.

1. **The two sides don't affect each other.** Once the last split is fixed, the left range and the right range are solved separately. Their best answers combine directly.
2. **There are only about n² / 2 ranges.** Each is solved once. With n split points per range, the whole table is O(n³), against an exponential number of gluing orders.

## Part 2: The template and the routine

### The template

```cpp
vector<vector<long long>> dp(n, vector<long long>(n, 0));
for (int i = 0; i < n; i++) dp[i][i] = /* the answer for one element */;
for (int len = 2; len <= n; len++)
    for (int l = 0; l + len - 1 < n; l++) {
        int r = l + len - 1;
        dp[l][r] = /* from dp of shorter ranges inside [l, r]: the ends, or each split point */;
    }
return dp[0][n - 1];
```

When a range of length `len` is filled, every shorter range is final, and those are the only ranges it reads.

### The routine

1. **Setup.** Say what `dp[l][r]` means, and fill the single elements.
2. **Key piece.** How `[l, r]` is built from shorter ranges: take off an end, or try each split point. This is where all the thinking goes.
3. **Picture.** The ranges in order of length, each with the choices it tries.
4. **Template.** Loop over the length outside, then the start.
5. **Result check.** Read `dp[0][n − 1]`, or feed the table into a second DP.

Before any code, fill in one sentence:

```cpp
// dp[l][r] is ___ for the elements from l to r, it's built from ___, and the answer is ___.
```

### One run

[Minimum Cost Tree From Leaf Values, LeetCode 1130](https://leetcode.com/problems/minimum-cost-tree-from-leaf-values/). Build a binary tree whose leaves, left to right, are `arr`. Every inner node has two children, and its value is the largest leaf on its left times the largest leaf on its right. Return the smallest possible sum of the inner nodes.
`arr = {6, 2, 4}`

1. **Setup.** `dp[l][r]` is the smallest sum for a tree over the leaves from l to r. One leaf has no inner node: `dp[i][i] = 0`.
2. **Key piece.** The root splits the leaves into `[l, k]` and `[k + 1, r]`. Its value is the largest leaf on each side multiplied, so `dp[l][r] = min over k of dp[l][k] + dp[k + 1][r] + max(l..k) × max(k + 1..r)`.
3. **Picture.** The table drawn above.
4. **Template.** Every split reads two shorter ranges, filled in an earlier length.
5. **Result check.** The answer is `dp[0][2] = 32`.

> dp[l][r] is the smallest sum for a tree over leaves l to r, it's built from each split point k, and the answer is dp[0][n − 1].

```cpp
int mctFromLeafValues(vector<int>& arr) {
    int n = arr.size();
    vector<vector<int>> big(n, vector<int>(n)), dp(n, vector<int>(n, 0));
    for (int l = 0; l < n; l++) {
        big[l][l] = arr[l];
        for (int r = l + 1; r < n; r++) big[l][r] = max(big[l][r - 1], arr[r]);
    }
    for (int len = 2; len <= n; len++)
        for (int l = 0; l + len - 1 < n; l++) {
            int r = l + len - 1;
            dp[l][r] = INT_MAX;
            for (int k = l; k < r; k++)
                dp[l][r] = min(dp[l][r], dp[l][k] + dp[k + 1][r] + big[l][k] * big[k + 1][r]);
        }
    return dp[0][n - 1];
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### Single elements, and sometimes empty ranges

Length 1 is the base case. When a transition reads `dp[l + 1][r − 1]` for a range of length 2, that's an empty range: `l + 1 > r − 1`. Treat it as the empty answer, true for a palindrome or 0 for a score, with a length check.

#### Precompute what each range needs

If each choice needs the sum or the largest value of a range, precompute it: prefix sums for sums, a table like `big[l][r]` for maximums. Otherwise each choice costs an extra O(n).

### Step 2: Key piece

This is where all the thinking goes.

#### Two ways to build a range

| Shape | `dp[l][r]` reads | Use it when |
| --- | --- | --- |
| Ends | `dp[l + 1][r]`, `dp[l][r − 1]`, `dp[l + 1][r − 1]` | the outer elements decide something: palindromes, taking from either end |
| Split point | `dp[l][k]` and `dp[k + 1][r]`, for every k | the last step joins two parts, or the first step divides the range |

#### Two players: store the difference

When two players take turns and both play their best, store the current player's score minus the other player's in `dp[l][r]`. After a move, the other player becomes the current one, so subtract their `dp`. One table covers both players (Example A).

#### The worst case: max inside, min outside

When an opponent chooses the bad outcome, the cost of a choice is the *worse* of its two sides, and you choose the choice whose worst is best: `min over k of (cost of k + max(left, right))` (Example C).

#### Removing changes the neighbors: split at the one removed last

When removing an element scores with its current neighbors, the first removal in a range changes the neighbors on both sides, so the sides aren't independent. Split at the element removed *last* instead. While everything else in the range is removed, it stays, keeping the two sides apart. When its turn comes, its neighbors are the range's two ends.

Use open ranges: `dp[l][r]` covers what's strictly between l and r, and the array gets a padding value at each end. Then `dp[l][r] = best over k of dp[l][k] + dp[k][r] + score(l, k, r)`.

Values `{2, 3}`, where a removal scores left × itself × right, padded with 1s: `{1, 2, 3, 1}`.

| last removed | first removal | last removal | total |
| --- | --- | --- | --- |
| 2 | 3: 2 × 3 × 1 = 6 | 2: 1 × 2 × 1 = 2 | 8 |
| 3 | 2: 1 × 2 × 3 = 6 | 3: 1 × 3 × 1 = 3 | 9 |

### Step 3: Picture

Draw the table as a triangle: single elements on the diagonal, length 2 just above it, and the whole range in the top-right corner. Each cell reads cells below it and to its left in the triangle.

### Step 4: Template

#### Loop over the length, not over l

A range reads only shorter ranges. Looping `len` from 2 up to n, outside, guarantees they're done. Looping `l` from 0 up, outside, would read `dp[l + 1][r]` before it's filled.

The same order works without a `len` loop by running l from n − 1 down to 0 and r from l + 1 up: every range read starts later or ends earlier.

#### A range table can feed a line

Some problems need a range fact, like "is s[l..r] a palindrome," inside a linear DP. Build the interval table first; then the linear DP reads it in O(1) per check (Example B).

### Step 5: Result check

#### The whole range

The answer is `dp[0][n − 1]`. For two players, a difference of at least 0 means the first player doesn't lose.

## Part 4: Cost and how to say it

#### Cost = ranges × choices per range

There are about n² / 2 ranges. With the ends, each has a constant number of choices: O(n²). With split points, each tries up to n: O(n³). Space is O(n²).

#### What it's called

| Name | Shape |
| --- | --- |
| Interval DP, range DP | `dp[l][r]` from shorter ranges |
| Matrix chain multiplication | the classic split-point problem |
| Minimax | max over the opponent's replies, min over your choices |

#### In two sentences

> `dp[l][r]` is the answer for one range, built from shorter ranges inside it: by taking off an end, or by trying every split point. Filling by increasing length finishes every inner range first, so the table costs O(n²) with ends and O(n³) with split points.

## Part 5: Recognizing it

| What you see in the problem | It's interval DP |
| --- | --- |
| Palindromic substrings or subsequences | the ends |
| Two players take from either end of a row | the ends, storing the difference |
| Merge, cut, burst, or triangulate, where the order matters | split points |
| A tree built over a fixed order of leaves | split points |
| n up to a few hundred | O(n³) fits |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Choices along a line, from one end | [DP: linear](../linear/GUIDE.md) |
| Two different strings | [DP: two sequences](../two-sequences/GUIDE.md) |
| Counting or finding palindromic substrings in O(1) space | Expand outward from each of the 2n − 1 centers |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Stone Game VII | Two players: the difference |
| B. Palindrome Partitioning II | A range table feeds a linear DP |
| C. Guess Number Higher or Lower II | The worst case at each split |

### Example A: Stone Game VII

[LeetCode 1690](https://leetcode.com/problems/stone-game-vii/). Alice and Bob take turns removing the leftmost or rightmost stone. The player who removes a stone scores the sum of the stones still left. Alice goes first; both play to make the difference in their scores as good as possible for themselves. Return Alice's score minus Bob's.
`stones = {5, 3, 1, 4, 2}`

**1. Setup.** `dp[l][r]` is the current player's score minus the other's, playing on stones l to r. One stone: removing it leaves nothing, so `dp[i][i] = 0`.

**2. Key piece.** Removing stone l scores `sum(l + 1..r)`, then the other player gets `dp[l + 1][r]` against you: `sum(l + 1..r) − dp[l + 1][r]`. The same for stone r. Take the larger. Prefix sums make each range sum O(1).

**3. Picture.** Rows are l, columns are r.

|  | 0 | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- | --- |
| 0 | 0 | 5 | 3 | 7 | 6 |
| 1 | | 0 | 3 | 1 | 7 |
| 2 | | | 0 | 4 | 2 |
| 3 | | | | 0 | 4 |
| 4 | | | | | 0 |

`dp[0][4]`: removing 5 gives `10 − 7 = 3`; removing 2 gives `13 − 7 = 6`.

> dp[l][r] is the current player's lead on stones l to r, it's built from the two ends, and the answer is dp[0][n − 1].

**4. Template.**

```cpp
int stoneGameVII(vector<int>& stones) {
    int n = stones.size();
    vector<int> pre(n + 1, 0);
    for (int i = 0; i < n; i++) pre[i + 1] = pre[i] + stones[i];
    auto sum = [&](int l, int r) { return pre[r + 1] - pre[l]; };
    vector<vector<int>> dp(n, vector<int>(n, 0));
    for (int len = 2; len <= n; len++)
        for (int l = 0; l + len - 1 < n; l++) {
            int r = l + len - 1;
            dp[l][r] = max(sum(l + 1, r) - dp[l + 1][r], sum(l, r - 1) - dp[l][r - 1]);
        }
    return dp[0][n - 1];
}
```

**5. Result check.** The answer is 6. Storing the difference avoids two tables, one per player: the minus sign hands the turn over. The cost is O(n²).

### Example B: Palindrome Partitioning II

[LeetCode 132](https://leetcode.com/problems/palindrome-partitioning-ii/). Cut s into pieces that are all palindromes. Return the fewest cuts.
`s = "abccbc"`

**1. Setup.** Two tables. `pal[l][r]` says whether `s[l..r]` is a palindrome. `pieces[i]` is the fewest palindromes the first i characters split into, with `pieces[0] = 0`.

**2. Key piece.** `pal[l][r]` uses the ends: `s[l] == s[r]` and the inside, `pal[l + 1][r − 1]`, is a palindrome or empty. Then `pieces[i]` tries every start j of the last piece: `pieces[j] + 1` when `pal[j][i − 1]`.

**3. Picture.**

| i | prefix | best last piece | pieces[i] |
| --- | --- | --- | --- |
| 1 | a | a | 1 |
| 2 | ab | b | 2 |
| 3 | abc | c | 3 |
| 4 | abcc | cc | 3 |
| 5 | abccb | bccb | 2 |
| 6 | abccbc | c | 3 |

Three pieces, `a | bccb | c`, need 2 cuts.

> pal[l][r] says whether s[l..r] is a palindrome, it's built from the ends, and it feeds pieces[i], whose answer is pieces[n] − 1.

**4. Template.**

```cpp
int minCut(string s) {
    int n = s.size();
    vector<vector<bool>> pal(n, vector<bool>(n, false));
    for (int len = 1; len <= n; len++)
        for (int l = 0; l + len - 1 < n; l++) {
            int r = l + len - 1;
            pal[l][r] = s[l] == s[r] && (len <= 2 || pal[l + 1][r - 1]);
        }
    vector<int> pieces(n + 1, INT_MAX);
    pieces[0] = 0;
    for (int i = 1; i <= n; i++)
        for (int j = 0; j < i; j++)
            if (pal[j][i - 1]) pieces[i] = min(pieces[i], pieces[j] + 1);
    return pieces[n] - 1;
}
```

**5. Result check.** The answer is 2. `len <= 2` covers the empty inside of a two-letter range. `pieces[j]` is never `INT_MAX` when read, because a single character is always a palindrome, so every prefix can be split. Both tables are O(n²).

### Example C: Guess Number Higher or Lower II

[LeetCode 375](https://leetcode.com/problems/guess-number-higher-or-lower-ii/). A number from 1 to n is hidden. Each wrong guess x costs x dollars, and you're told whether the number is higher or lower. Return the least money that guarantees a win, whatever the number is.
`n = 4`

**1. Setup.** `dp[l][r]` is the least money that guarantees a win when the number is between l and r. One number needs no wrong guess: `dp[i][i] = 0`.

**2. Key piece.** Guessing k splits the range into `[l, k − 1]` and `[k + 1, r]`. The number could be in either, so a guarantee must cover the worse one: `k + max(dp[l][k − 1], dp[k + 1][r])`. Choose the k with the smallest worst case. An empty side costs 0.

**3. Picture.** Rows are l, columns are r.

|  | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| 1 | 0 | 1 | 2 | 4 |
| 2 | | 0 | 2 | 3 |
| 3 | | | 0 | 3 |
| 4 | | | | 0 |

`dp[1][4]`: guessing 1 costs `1 + dp[2][4] = 4`; guessing 2 costs `2 + max(0, 3) = 5`; guessing 3 costs `3 + max(1, 0) = 4`; guessing 4 costs `4 + 2 = 6`.

> dp[l][r] is the least money that guarantees a win on l to r, it's built from each guess k with the worse side, and the answer is dp[1][n].

**4. Template.**

```cpp
int getMoneyAmount(int n) {
    vector<vector<int>> dp(n + 2, vector<int>(n + 2, 0));   // dp[l][r] = 0 when l >= r
    for (int len = 2; len <= n; len++)
        for (int l = 1; l + len - 1 <= n; l++) {
            int r = l + len - 1;
            dp[l][r] = INT_MAX;
            for (int k = l; k <= r; k++)
                dp[l][r] = min(dp[l][r], k + max(dp[l][k - 1], dp[k + 1][r]));
        }
    return dp[1][n];
}
```

**5. Result check.** The answer is 4. The table has two extra slots so that `dp[l][k − 1]` with k = l and `dp[k + 1][r]` with k = r read an empty range, which is 0. The cost is O(n³).

## Part 7: Checklist

**Setup**

- [ ] `dp[l][r]` is said in words for the range l to r.
- [ ] Single elements are filled, and empty ranges have a value.
- [ ] Range sums or maximums are precomputed.

**Key piece**

- [ ] You know whether the range is built from its ends or from split points.
- [ ] Two players store the difference; worst cases use max inside, min outside.
- [ ] When removing changes the neighbors, the split is at the element removed last, with padded ends.

**Picture**

- [ ] You can fill the triangle by hand, shortest ranges first.

**Template**

- [ ] The length loop is outside, or l runs down while r runs up.

**Result check**

- [ ] The answer is the whole range, or the table feeds a second DP.

## Part 8: Self-test

<details>
<summary>1. Why fill by increasing length?</summary>

Every range reads only shorter ranges inside it. Filling by length finishes all of them first.
</details>

<details>
<summary>2. When do you use split points instead of the ends?</summary>

When the last step joins two parts, or the first step divides the range, and where that happens can be anywhere inside it.
</details>

<details>
<summary>3. How does one table handle two players?</summary>

It stores the current player's lead. After a move, the other player is current, so their lead is subtracted.
</details>

<details>
<summary>4. Why max inside and min outside for a guarantee?</summary>

You can't choose which side the answer falls on, so a choice costs its worse side. You can choose the guess, so take the guess whose worse side is cheapest.
</details>

<details>
<summary>5. What does `dp[l + 1][r − 1]` mean for a range of length 2?</summary>

An empty range. It needs the empty answer, like true for a palindrome, usually through a length check.
</details>

<details>
<summary>6. Merge piles into one, where merging two piles costs their total, and any two piles can merge, not just neighbors. Interval DP?</summary>

No. Interval DP is for neighbors, where the order along the line matters. When any two can merge, always merging the two smallest is safe, so a min-heap does it in O(n log n).
</details>

<details>
<summary>7. When removing an element scores with its current neighbors, why split at the element removed last?</summary>

Removing one first changes the neighbors on both sides, so the sides depend on each other. The last one stays until the end, keeping the sides apart, and its neighbors are then the range's ends.
</details>

# Dynamic Programming: Grid

## The whole idea

```
grid:          dp: the most collected on a path to each cell

2  1  3        2   3   6
4  1  2        6   7   9
1  5  1        7  12  13
```

Grid DP solves path problems on a grid where moves only go one way, usually right and down. `dp[r][c]` is the answer for paths that end at cell (r, c). A path can only arrive at (r, c) from the cells it's allowed to come from, like the one above and the one to the left. So each cell is built from those few cells, plus its own value. Fill row by row, and the bottom-right cell holds the answer.

**What does `dp[r][c]` mean, and which cells can a path come from?**

| Word | Meaning |
| --- | --- |
| Cell | One square, (r, c): row r, column c |
| Move | An allowed step: right, down, or diagonally down |
| Source cell | A cell a move can arrive from |
| First row and first column | The cells with only one source, or none |
| Layer | A whole row, when a move can come from anywhere in the row above |

## Part 1: Intuition

### Collecting coins on a one-way walk

You walk from the top-left of a field to the bottom-right, only east or south, picking up the coins in each square. To know the most you can hold standing in a square, ask: did I come from the north or from the west? Whichever neighbor had the bigger total, you came from there, then picked up this square's coins. You don't need the route, only the totals of the two neighbors.

### What made it work

The brute force follows every path: exponentially many. Paths that reach the same cell share everything after it, and the brute force works that part out again for each of them.

1. **Moves only go one way, so there are no cycles.** Every path to (r, c) comes through a cell above or to the left. Those are finished before (r, c) is reached in row order.
2. **The best path to a cell doesn't depend on what comes after it.** So each cell stores one number, and the grid replaces an exponential number of paths with R × C cells.

## Part 2: The template and the routine

### The template

```cpp
vector<vector<long long>> dp(R, vector<long long>(C));
for (int r = 0; r < R; r++)
    for (int c = 0; c < C; c++)
        dp[r][c] = /* the cell's own value combined with the best of its source cells that exist */;
return dp[R - 1][C - 1];
```

When a cell is filled, every cell a path can arrive from is already final, so the cell is final as soon as it's written.

### The routine

1. **Setup.** Say what `dp[r][c]` means, and fill the cells with fewer sources: the start, the first row, the first column.
2. **Key piece.** Which cells a path can come from, and how they combine with this cell. This is where all the thinking goes.
3. **Picture.** The dp grid next to the input grid, filled by hand.
4. **Template.** Fill row by row, so every source is done.
5. **Result check.** Read the end cell, or the best of the last row.

Before any code, fill in one sentence:

```cpp
// dp[r][c] is ___ for paths ending at (r, c), it comes from ___, and the answer is ___.
```

### One run

Collect the most from the grid drawn above, moving only right or down.

1. **Setup.** `dp[r][c]` is the most collected on a path to (r, c). The start is its own value, 2.
2. **Key piece.** `dp[r][c] = grid[r][c] + max(dp[r − 1][c], dp[r][c − 1])`, using only the sources that exist. The first row only comes from the left, and the first column only from above.
3. **Picture.** The dp grid drawn above. The 12 at (2, 1) is 5 plus the larger of 7 above and 7 to the left.
4. **Template.** Row order means the cell above and the cell to the left are done.
5. **Result check.** The answer is `dp[2][2] = 13`: the path 2, 4, 1, 5, 1.

> dp[r][c] is the most collected on a path ending at (r, c), it comes from the cell above and the cell to the left, and the answer is the bottom-right cell.

```cpp
int maxCollect(vector<vector<int>>& grid) {
    int R = grid.size(), C = grid[0].size();
    vector<vector<int>> dp(R, vector<int>(C));
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++) {
            int best = 0;
            if (r > 0 && c > 0) best = max(dp[r - 1][c], dp[r][c - 1]);
            else if (r > 0) best = dp[r - 1][c];
            else if (c > 0) best = dp[r][c - 1];
            dp[r][c] = grid[r][c] + best;
        }
    return dp[R - 1][C - 1];
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### The edges have fewer sources

A cell in the first row can't come from above, and one in the first column can't come from the left. Either check the bounds in the loop, as in the one run, or fill the first row and column before the main loop. The bounds check is harder to get wrong.

#### Blocked cells

A blocked cell gets the "no path" value: 0 for counting, impossible for a minimum or maximum. Paths can't come through it, and the cells after it see that automatically.

### Step 2: Key piece

This is where all the thinking goes.

#### What a cell can hold

| The question | `dp[r][c]` | Built from the sources |
| --- | --- | --- |
| How many paths? | the count | the sum |
| The cheapest or best path | the best total | the min or max, plus the cell |
| The largest square of 1s ending here | the side length | 1 + the min of up, left, and up-left |

#### Keep the largest and the smallest when signs can flip

With products and negative numbers, the smallest product times a negative becomes the largest. Store both at each cell (Example A).

#### A condition on the whole path is a third index

If the answer depends on something summed over the whole path, like its sum mod k, one number per cell isn't enough. Add an index for it: `dp[r][c][m]`, the number of paths to (r, c) with remainder m (Example B).

### Step 3: Picture

Draw the dp grid next to the input. For each cell, draw an arrow from the source it took. Following the arrows back from the end traces the best path.

### Step 4: Template

#### Row by row, unless the moves say otherwise

Right-and-down moves read up and left, so fill top to bottom, left to right. If the problem fixes the end, like the health you must have at the exit, fill from the bottom-right corner instead: then the sources are below and to the right.

#### Row-to-row moves: keep the row above's best values

When a cell can come from any cell in the row above, reading the whole row for each cell is O(C) per cell. Often only the smallest one or two values of the row above matter, and finding them once per row makes each cell O(1) (Example C).

#### One row is enough

Each row reads only itself and the row above. A single row, rewritten left to right, holds both: `dp[c]` is still the row above until it's overwritten.

### Step 5: Result check

#### The end cell, or the best of the last row

A path to a fixed corner answers with `dp[R − 1][C − 1]`. A path that can end anywhere in the last row answers with the best of that row.

## Part 4: Cost and how to say it

#### Cost = cells × sources per cell

O(R × C) for a constant number of moves; a third index of size k makes it O(R × C × k). Space is O(R × C), or O(C) with one row.

#### What it's called

| Name | Shape |
| --- | --- |
| Grid DP, path DP | a cell from up and left |
| Unique paths | counting |
| Minimum path sum | min plus the cell |
| Maximal square | 1 + min of three neighbors |

#### In two sentences

> `dp[r][c]` is the answer for paths ending at (r, c), built from the few cells a path can arrive from. Because moves only go one way, filling row by row finishes every source first, so each cell is computed once in O(R × C).

## Part 5: Recognizing it

| What you see in the problem | It's grid DP |
| --- | --- |
| Paths moving only right and down, or only downward | sources above and to the left |
| The number of paths, or the best path sum | sum, or min or max |
| A falling path, one cell per row | sources in the row above |
| The largest square or rectangle of 1s | the size ending at each cell |
| A condition on the path's total, like divisible by k | a third index |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Moves in all four directions | [Graphs: BFS](../../graphs/bfs/GUIDE.md) or [shortest paths](../../graphs/shortest-paths/GUIDE.md) |
| Regions or islands | [Graphs: DFS](../../graphs/dfs/GUIDE.md) |
| A grid that's really two strings | [DP: two sequences](../two-sequences/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Maximum Non Negative Product in a Matrix | The largest and the smallest at each cell |
| B. Paths in Matrix Whose Sum Is Divisible by K | The remainder as a third index |
| C. Minimum Falling Path Sum II | Only the two smallest of the row above |

### Example A: Maximum Non Negative Product in a Matrix

[LeetCode 1594](https://leetcode.com/problems/maximum-non-negative-product-in-a-matrix/). Moving only right or down from the top-left to the bottom-right, find the largest product of the cells on a path. If it's negative, return -1; otherwise return it mod 10⁹ + 7.
`grid = {{1, -2, 1}, {1, -2, 1}, {3, -4, 1}}`

**1. Setup.** `hi[r][c]` and `lo[r][c]` are the largest and smallest products on a path to (r, c). The start is its own value in both.

**2. Key piece.** Multiply the cell's value by the `hi` and `lo` of each source. The largest of those products is the new `hi`, and the smallest is the new `lo`. A negative cell turns the smallest product into the largest.

**3. Picture.**

```
hi:   1  -2  -2        lo:   1  -2  -2
      1   4   4              1  -2  -2
      3   8   8              3 -16 -16
```

The 8 at (2, 1) is −4 times the −2 in `lo` at (1, 1).

> hi and lo are the largest and smallest products ending at (r, c), they come from the sources' hi and lo times the cell, and the answer is hi at the end.

**4. Template.**

```cpp
int maxProductPath(vector<vector<int>>& grid) {
    int R = grid.size(), C = grid[0].size();
    vector<vector<long long>> hi(R, vector<long long>(C)), lo(R, vector<long long>(C));
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++) {
            long long v = grid[r][c];
            if (r == 0 && c == 0) { hi[r][c] = lo[r][c] = v; continue; }
            long long a = LLONG_MIN, b = LLONG_MAX;
            for (auto [pr, pc] : {pair<int, int>{r - 1, c}, {r, c - 1}}) {
                if (pr < 0 || pc < 0) continue;
                a = max({a, v * hi[pr][pc], v * lo[pr][pc]});
                b = min({b, v * hi[pr][pc], v * lo[pr][pc]});
            }
            hi[r][c] = a; lo[r][c] = b;
        }
    long long best = hi[R - 1][C - 1];
    return best < 0 ? -1 : best % 1000000007;
}
```

**5. Result check.** The answer is 8. The mod is taken only at the end: taking it along the way would break the comparisons. The problem's grid is at most 15 × 15 with values up to 4 in size, so a product of 29 cells fits in `long long`.

### Example B: Paths in Matrix Whose Sum Is Divisible by K

[LeetCode 2435](https://leetcode.com/problems/paths-in-matrix-whose-sum-is-divisible-by-k/). Count the paths from the top-left to the bottom-right, moving right or down, whose sum is divisible by k, mod 10⁹ + 7.
`grid = {{5, 2, 4}, {3, 0, 5}, {0, 7, 2}}`, `k = 3`

**1. Setup.** Divisibility depends on the whole path's sum, so the remainder goes in the state. `dp[r][c][m]` is the number of paths to (r, c) whose sum has remainder m. At the start, `dp[0][0][5 % 3] = 1`.

**2. Key piece.** A path with remainder m at a source, extended by this cell's value v, has remainder `(m + v) % k`. Add each source's count for m into that slot.

**3. Picture.** Each cell lists its counts for remainders 0, 1, 2.

```
(0 0 1)  (0 1 0)  (0 0 1)
(0 0 1)  (0 1 1)  (1 2 0)
(0 0 1)  (2 0 1)  (2 1 3)
```

The end cell has 2 paths with remainder 0: 5 2 4 5 2 = 18 and 5 3 0 5 2 = 15.

> dp[r][c][m] is the number of paths to (r, c) with remainder m, it comes from the sources' counts shifted by the cell's value, and the answer is dp at the end for remainder 0.

**4. Template.**

```cpp
int numberOfPaths(vector<vector<int>>& grid, int k) {
    const int MOD = 1e9 + 7;
    int R = grid.size(), C = grid[0].size();
    vector<vector<vector<long long>>> dp(R, vector<vector<long long>>(C, vector<long long>(k, 0)));
    dp[0][0][grid[0][0] % k] = 1;
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++) {
            int v = grid[r][c] % k;
            for (int m = 0; m < k; m++) {
                long long ways = 0;
                if (r > 0) ways += dp[r - 1][c][m];
                if (c > 0) ways += dp[r][c - 1][m];
                dp[r][c][(m + v) % k] = (dp[r][c][(m + v) % k] + ways) % MOD;
            }
        }
    return dp[R - 1][C - 1][0];
}
```

**5. Result check.** The answer is 2. The start cell has no sources, so its loop adds nothing to the 1 already there. The cost is O(R × C × k).

### Example C: Minimum Falling Path Sum II

[LeetCode 1289](https://leetcode.com/problems/minimum-falling-path-sum-ii/). Pick one cell from each row of an n × n grid, never two in the same column in adjacent rows. Return the smallest sum.
`grid = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}}`

**1. Setup.** `dp[c]` is the smallest sum of a falling path ending at column c of the current row. The first row is its own values.

**2. Key piece.** A cell can come from any column of the row above except its own. That's the smallest value of the row above, unless the smallest is in the same column; then it's the second smallest. Finding the two smallest once per row makes each cell O(1).

**3. Picture.**

| row | smallest above, at | second smallest | dp |
| --- | --- | --- | --- |
| 0 | | | 1, 2, 3 |
| 1 | 1, at column 0 | 2 | 4 + 2, 5 + 1, 6 + 1 = 6, 6, 7 |
| 2 | 6, at column 0 | 6 | 7 + 6, 8 + 6, 9 + 6 = 13, 14, 15 |

> dp[c] is the smallest falling path ending at column c, it comes from the smallest of the row above outside column c, and the answer is the smallest of the last row.

**4. Template.**

```cpp
int minFallingPathSum(vector<vector<int>>& grid) {
    int n = grid.size();
    vector<int> dp = grid[0];
    for (int r = 1; r < n; r++) {
        int first = -1, second = -1;                 // columns of the two smallest
        for (int c = 0; c < n; c++) {
            if (first == -1 || dp[c] < dp[first]) { second = first; first = c; }
            else if (second == -1 || dp[c] < dp[second]) second = c;
        }
        vector<int> next(n);
        for (int c = 0; c < n; c++)
            next[c] = grid[r][c] + (c == first ? dp[second] : dp[first]);
        dp = next;
    }
    return *min_element(dp.begin(), dp.end());
}
```

**5. Result check.** The answer is 13. The path can end in any column, so the answer is the smallest of the last row. With n = 1, the loop never runs and the answer is the single cell, so `second` is never read as -1. The cost is O(n²), down from O(n³).

## Part 7: Checklist

**Setup**

- [ ] `dp[r][c]` is said in words for paths ending at (r, c).
- [ ] The start, the first row, and the first column have fewer sources, handled by bounds checks.
- [ ] Blocked cells hold "no path."

**Key piece**

- [ ] You know which cells a path can come from.
- [ ] Sign flips keep both the largest and the smallest.
- [ ] A condition on the whole path is a third index.

**Picture**

- [ ] You can fill the dp grid next to the input by hand.

**Template**

- [ ] Every source is filled first: top-left to bottom-right, or the reverse.
- [ ] Row-to-row moves keep only the best values of the row above.

**Result check**

- [ ] The answer is the end cell, or the best of the last row.

## Part 8: Self-test

<details>
<summary>1. Why can each cell be filled from just a few neighbors?</summary>

Every path to it arrives through one of the cells a move comes from. Their best answers are already stored, and what came before them doesn't matter.
</details>

<details>
<summary>2. Why does row order work for right-and-down moves?</summary>

The sources are the cell above and the cell to the left, and both are filled earlier in row order.
</details>

<details>
<summary>3. When do you store both the largest and the smallest at each cell?</summary>

When multiplying by a negative can turn the smallest value into the largest, as with products.
</details>

<details>
<summary>4. How do you handle a condition on the whole path's sum, like divisibility?</summary>

Add the remainder as a third index, and count paths for each remainder at each cell.
</details>

<details>
<summary>5. How do you avoid reading the whole row above for every cell?</summary>

Find the few values that matter once per row, like the two smallest, and read only those.
</details>

<details>
<summary>6. The cheapest path from the top-left to the bottom-right, moving in all four directions. Grid DP?</summary>

No. With four directions, a cell's sources include cells filled after it, and paths can loop. Use Dijkstra, or BFS if every step costs the same.
</details>

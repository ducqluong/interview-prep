# Dynamic Programming: Two Sequences

## The whole idea

```
            ""   3   2   1   4   7
       ""    0   0   0   0   0   0
       1     0   0   0   1   0   0
       2     0   0   1   0   0   0
       3     0   1   0   0   0   0
       2     0   0   2   0   0   0
       1     0   0   0   3   0   0
```

Two-sequence DP compares two strings or arrays, a and b. The table is a grid: `dp[i][j]` is the answer for the first i elements of a against the first j elements of b. Each cell looks at the last element of each prefix, `a[i − 1]` and `b[j − 1]`. If they're used together, the cell reads the diagonal, `dp[i − 1][j − 1]`. If one is left out, it reads the cell above or to the left. Row 0 and column 0 are the cases where one sequence is empty.

**What does `dp[i][j]` mean, and what happens to the two last elements?**

| Word | Meaning |
| --- | --- |
| Prefix | The first i elements of a sequence; `a[i − 1]` is its last one |
| Diagonal | `dp[i − 1][j − 1]`: both last elements used up together |
| Up | `dp[i − 1][j]`: a's last element skipped |
| Left | `dp[i][j − 1]`: b's last element skipped |
| Empty row and column | Row 0 and column 0, where one prefix has nothing in it |

## Part 1: Intuition

### Comparing two lists from the end

Two people each hold a list and compare them from the bottom up. Looking at the last item on each list, there are only a few things that can happen: the two items pair up, and both people cross them off; or one item has no partner, and only that person crosses theirs off. Whatever they decide, what's left is two shorter lists, and the best way to compare those was already worked out.

### What made it work

The brute force tries every way to pair up or skip elements: exponentially many. Every choice leaves a pair of prefixes, and there are only (n + 1) × (m + 1) of those, each reached in many ways.

1. **Only the last elements need a decision.** Every choice about a pair of prefixes comes down to the two last elements: pair them, or drop one. Each choice leaves a smaller pair of prefixes.
2. **There are only (n + 1) × (m + 1) pairs of prefixes.** Every pair is answered once, so the cost is the grid's size times the choices per cell.

## Part 2: The template and the routine

### The template

```cpp
vector<vector<long long>> dp(n + 1, vector<long long>(m + 1));
// row 0 and column 0: the answer when one prefix is empty
for (int i = 1; i <= n; i++)
    for (int j = 1; j <= m; j++)
        dp[i][j] = /* combine: the diagonal if a[i - 1] and b[j - 1] are used together, up, left */;
return dp[n][m];
```

When `dp[i][j]` is filled, the cells above, to the left, and up-left are final, so it's final as soon as it's written.

### The routine

1. **Setup.** Say what `dp[i][j]` means for the two prefixes, and fill row 0 and column 0.
2. **Key piece.** The choices for the two last elements, and the cell each choice reads. This is where all the thinking goes.
3. **Picture.** The grid, with one sequence down the side and the other along the top.
4. **Template.** Fill row by row, left to right, so up, left, and the diagonal are done.
5. **Result check.** Read `dp[n][m]`, or the best cell when `dp[i][j]` means "ending at i and j."

Before any code, fill in one sentence:

```cpp
// dp[i][j] is ___ for the first i of a and the first j of b, it reads ___, and the answer is ___.
```

### One run

[Maximum Length of Repeated Subarray, LeetCode 718](https://leetcode.com/problems/maximum-length-of-repeated-subarray/). Return the length of the longest subarray that appears in both arrays.
`nums1 = {1, 2, 3, 2, 1}`, `nums2 = {3, 2, 1, 4, 7}`

1. **Setup.** A subarray is contiguous, so a shared run must end at both last elements. `dp[i][j]` is the length of the longest shared run that ends exactly at `nums1[i − 1]` and `nums2[j − 1]`. Row 0 and column 0 are 0.
2. **Key piece.** If the two last elements are equal, the run extends the one ending just before both: `dp[i − 1][j − 1] + 1`. If not, no shared run ends here: 0.
3. **Picture.** The grid drawn above, with `nums1` down the side. The 3 at the bottom grew along the diagonal from the 1 and 2 above it: the run `3 2 1`.
4. **Template.** Each cell reads only the diagonal, which is filled first.
5. **Result check.** It's an "ends at" meaning, so the answer is the largest cell: 3.

> dp[i][j] is the longest shared run ending at both last elements, it reads the diagonal, and the answer is the largest cell.

```cpp
int findLength(vector<int>& nums1, vector<int>& nums2) {
    int n = nums1.size(), m = nums2.size(), best = 0;
    vector<vector<int>> dp(n + 1, vector<int>(m + 1, 0));
    for (int i = 1; i <= n; i++)
        for (int j = 1; j <= m; j++)
            if (nums1[i - 1] == nums2[j - 1]) {
                dp[i][j] = dp[i - 1][j - 1] + 1;
                best = max(best, dp[i][j]);
            }
    return best;
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### Prefixes, or runs that end at both

| The problem wants | `dp[i][j]` means | Unmatched elements |
| --- | --- | --- |
| a subsequence: elements can be skipped | the best for the two whole prefixes | skip with up or left |
| a subarray or substring: contiguous | the best run ending at both last elements | reset to 0 |

#### Fill the empty row and column first

Row 0 and column 0 aren't always 0. Turning a prefix of length j into an empty string takes j deletions, so `dp[0][j] = j`. Counting ways to build an empty target gives 1, the way that uses nothing. Write what an empty prefix means before filling it.

### Step 2: Key piece

This is where all the thinking goes.

#### The moves, and the cell each reads

| Move | Reads |
| --- | --- |
| Use `a[i − 1]` and `b[j − 1]` together: match, replace, pair | `dp[i − 1][j − 1]` |
| Skip, delete, or leave out `a[i − 1]` | `dp[i − 1][j]` |
| Skip, delete, or insert for `b[j − 1]` | `dp[i][j − 1]` |

Each problem allows some of these moves, with a cost, a condition, or a count. The cell combines the allowed ones: `max`, `min`, or `+`.

#### "At least one" forbids the empty answer

If the answer must use at least one pair, the empty row and column can't hold "nothing chosen" as 0. Mark them impossible, and make "use this pair alone" its own choice (Example A).

### Step 3: Picture

Write a down the side and b along the top, with an empty slot first on each. Fill each cell from the three around it: the one above, the one to the left, and the one up-left. Arrows from the cell each answer came from trace the chosen pairs.

### Step 4: Template

#### Row by row reads only finished cells

Filling row i from left to right means the cell above, the one to the left, and the diagonal are all done. If a problem reads cells below or to the right instead, fill from the bottom-right corner (Example C).

#### Two rows are enough

Each row reads only itself and the row above. Keeping two rows cuts space from O(n × m) to O(m). Get the full grid right first.

### Step 5: Result check

#### The corner or the best cell

Prefix meanings answer with `dp[n][m]`. "Ending at both" meanings answer with the largest cell anywhere.

#### Rebuild the answer by walking back

The grid holds the best value, not the choices. To get the sequence itself, start at `dp[n][m]` and step to the cell its value came from: the diagonal when both last elements were used together, otherwise up or left, whichever gave the value. Record each element a step uses. When the walk reaches row 0 or column 0, whatever is left of the other sequence is handled the same way as the empty row. The elements come out last first, so reverse them at the end.

For the longest common subsequence of `abc` and `ac`: at (3, 2), `c` matches, so record `c` and go to (2, 1). There `b` and `a` differ, and the value came from above, so go to (1, 1). There `a` matches: record `a`. Reversed, the answer is `ac`.

#### Counts overflow

Counting ways grows fast: use `long long` and the mod the problem gives.

## Part 4: Cost and how to say it

#### Cost = the grid's size × choices per cell

O(n × m) time for a constant number of moves. O(n × m) space for the grid, or O(min(n, m)) with two rows.

#### What it's called

| Name | Shape |
| --- | --- |
| Longest common subsequence, LCS | match on the diagonal, else the better of up and left |
| Edit distance, Levenshtein distance | three moves, each costing 1 |
| Sequence alignment | moves with scores |

#### In two sentences

> `dp[i][j]` is the answer for the first i elements of one sequence against the first j of the other, built from the choices for the two last elements: use them together, from the diagonal, or skip one, from above or the left. Filling the grid row by row computes each pair of prefixes once, in O(n × m).

## Part 5: Recognizing it

| What you see in the problem | It's two-sequence DP |
| --- | --- |
| Two strings or arrays, and a longest, shortest, or count | a grid of prefixes |
| Turn one string into another with operations | each operation is a move |
| A shared subsequence or common part | match on the diagonal |
| A pattern with wildcards against a text | the pattern's symbols decide the moves |
| One string against itself, at two positions | a grid over the same string |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| One string, built from smaller ranges, like palindromes | [DP: interval](../interval/GUIDE.md) |
| Is one string a subsequence of another, with nothing to optimize | [Two pointers](../../two-pointers/README.md) |
| A substring match without edits | [Hashing](../../hashing/GUIDE.md) or [sliding window](../../sliding-window/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Max Dot Product of Two Subsequences | At least one pair |
| B. Number of Ways to Form a Target String Given a Dictionary | The second sequence is columns of counts |
| C. Maximum Deletions on a String | One string against itself, filled from the end |

### Example A: Max Dot Product of Two Subsequences

[LeetCode 1458](https://leetcode.com/problems/max-dot-product-of-two-subsequences/). Choose non-empty subsequences of the same length from `nums1` and `nums2`, and return the largest dot product: the sum of products of their paired elements.
`nums1 = {2, 1, -2, 5}`, `nums2 = {3, 0, -6}`

**1. Setup.** `dp[i][j]` is the largest dot product using at least one pair from the first i of `nums1` and the first j of `nums2`. With an empty prefix, no pair exists, so row 0 and column 0 are impossible.

**2. Key piece.** Let `p = nums1[i − 1] × nums2[j − 1]`. The choices: pair them and start fresh, `p`; pair them after earlier pairs, `p + dp[i − 1][j − 1]`; skip `nums1[i − 1]`, up; skip `nums2[j − 1]`, left.

**3. Picture.** Impossible cells are `-`.

|  | "" | 3 | 0 | −6 |
| --- | --- | --- | --- | --- |
| "" | - | - | - | - |
| 2 | - | 6 | 6 | 6 |
| 1 | - | 6 | 6 | 6 |
| −2 | - | 6 | 6 | 18 |
| 5 | - | 15 | 15 | 18 |

The 18 pairs 2 with 3 and −2 with −6: 6 + 12.

> dp[i][j] is the largest dot product with at least one pair from the two prefixes, it reads the diagonal, up, and left, and the answer is dp[n][m].

**4. Template.**

```cpp
int maxDotProduct(vector<int>& nums1, vector<int>& nums2) {
    int n = nums1.size(), m = nums2.size();
    const int NONE = INT_MIN;                        // no pair possible yet
    vector<vector<int>> dp(n + 1, vector<int>(m + 1, NONE));
    for (int i = 1; i <= n; i++)
        for (int j = 1; j <= m; j++) {
            int p = nums1[i - 1] * nums2[j - 1];
            int best = p;
            if (dp[i - 1][j - 1] != NONE) best = max(best, p + dp[i - 1][j - 1]);
            dp[i][j] = max({best, dp[i - 1][j], dp[i][j - 1]});
        }
    return dp[n][m];
}
```

**5. Result check.** The answer is 18. With `nums1 = {-1, -1}` and `nums2 = {1, 1}`, every product is −1. Starting the edges at 0 would answer 0, an empty choice the problem forbids; the right answer is −1.

### Example B: Number of Ways to Form a Target String Given a Dictionary

[LeetCode 1639](https://leetcode.com/problems/number-of-ways-to-form-a-target-string-given-a-dictionary/). All words have the same length. Build `target` left to right: each character comes from some word at some column k, and after using column k, only columns after k can be used. Count the ways, mod 10⁹ + 7.
`words = {"acca", "bbbb", "caca"}`, `target = "aba"`

**1. Setup.** The words matter only through how many of them have each letter in each column. The two sequences are `target` and the columns. `dp[i][k]` is the number of ways to build the first i characters of `target` from the first k columns. Building nothing has one way: `dp[0][k] = 1`.

**2. Key piece.** Skip column k − 1: `dp[i][k − 1]`. Use it for `target[i − 1]`: `dp[i − 1][k − 1] × count of target[i − 1] in column k − 1`.

**3. Picture.** The counts of `a` and `b` per column are (1, 1), (1, 1), (0, 1), (2, 1).

|  | 0 | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- | --- |
| "" | 1 | 1 | 1 | 1 | 1 |
| a | 0 | 1 | 2 | 2 | 4 |
| b | 0 | 0 | 1 | 3 | 5 |
| a | 0 | 0 | 0 | 0 | 6 |

The last cell: skip column 3 gives 0; use it gives `dp[2][3] × 2 = 6`.

> dp[i][k] is the number of ways to build the first i characters from the first k columns, it reads the left cell and the diagonal times a count, and the answer is dp[t][columns].

**4. Template.**

```cpp
int numWays(vector<string>& words, string target) {
    const int MOD = 1e9 + 7;
    int L = words[0].size(), t = target.size();
    vector<array<long long, 26>> cnt(L);
    for (auto& c : cnt) c.fill(0);
    for (auto& w : words)
        for (int k = 0; k < L; k++) cnt[k][w[k] - 'a']++;
    vector<vector<long long>> dp(t + 1, vector<long long>(L + 1, 0));
    for (int k = 0; k <= L; k++) dp[0][k] = 1;
    for (int i = 1; i <= t; i++)
        for (int k = 1; k <= L; k++)
            dp[i][k] = (dp[i][k - 1] + dp[i - 1][k - 1] * cnt[k - 1][target[i - 1] - 'a']) % MOD;
    return dp[t][L];
}
```

**5. Result check.** The answer is 6. A product of two values below 10⁹ + 7 fits in `long long`, so taking the mod after each product is safe. Counting letters per column first makes each cell O(1): O(words × L + t × L) overall.

### Example C: Maximum Deletions on a String

[LeetCode 2430](https://leetcode.com/problems/maximum-deletions-on-a-string/). In one operation, delete the whole string, or delete its first i letters if they equal the next i letters. Return the most operations to delete the whole string.
`s = "aaabaab"`

**1. Setup.** The check "the i letters at position p equal the i letters at p + i" compares the string with itself at two positions. `lcp[p][q]` is the length of the longest common prefix of the suffixes starting at p and q. Past the end, it's 0.

**2. Key piece.** If `s[p] == s[q]`, `lcp[p][q] = lcp[p + 1][q + 1] + 1`, else 0. It reads the cell down-right, so the grid fills from the bottom-right. Then `ops[p]`, the most operations for the suffix starting at p, is 1 plus the best `ops[p + i]` over every i with `lcp[p][p + i] ≥ i`, or 1 for deleting it all.

**3. Picture.**

| p | suffix | best move | ops[p] |
| --- | --- | --- | --- |
| 6 | b | delete all | 1 |
| 5 | ab | delete all | 1 |
| 4 | aab | i = 1: a = a | 2 |
| 3 | baab | delete all | 1 |
| 2 | abaab | delete all | 1 |
| 1 | aabaab | i = 3: aab = aab | 3 |
| 0 | aaabaab | i = 1: a = a | 4 |

> lcp[p][q] is the shared prefix of the suffixes at p and q, it reads the cell down-right, and the answer is ops[0].

**4. Template.**

```cpp
int deleteString(string s) {
    int n = s.size();
    vector<vector<int>> lcp(n + 1, vector<int>(n + 1, 0));
    for (int p = n - 1; p >= 0; p--)
        for (int q = n - 1; q > p; q--)
            if (s[p] == s[q]) lcp[p][q] = lcp[p + 1][q + 1] + 1;
    vector<int> ops(n, 1);
    for (int p = n - 1; p >= 0; p--)
        for (int i = 1; p + 2 * i <= n; i++)
            if (lcp[p][p + i] >= i) ops[p] = max(ops[p], 1 + ops[p + i]);
    return ops[0];
}
```

**5. Result check.** The answer is 4. Comparing substrings directly would cost O(n) per check and O(n³) overall; the table makes each check O(1), so the whole thing is O(n²).

## Part 7: Checklist

**Setup**

- [ ] `dp[i][j]` is said in words: whole prefixes, or ending at both.
- [ ] Row 0 and column 0 are filled from what an empty prefix means.

**Key piece**

- [ ] Each allowed move reads the diagonal, up, or left.
- [ ] "At least one" answers make the empty edges impossible.

**Picture**

- [ ] You can fill a small grid by hand.

**Template**

- [ ] Every cell's sources are filled before it: top-left first, or bottom-right first.

**Result check**

- [ ] The answer is the corner, or the best cell for "ending at both."
- [ ] Counts use `long long` and the mod.
- [ ] When the sequence itself is asked for, it's rebuilt by walking back from the corner.

## Part 8: Self-test

<details>
<summary>1. What three cells can dp[i][j] read, and what does each mean?</summary>

The diagonal, `dp[i − 1][j − 1]`: both last elements used together. Up, `dp[i − 1][j]`: a's last element skipped. Left, `dp[i][j − 1]`: b's last element skipped.
</details>

<details>
<summary>2. Why does a subarray problem reset to 0 on a mismatch while a subsequence problem doesn't?</summary>

A subarray is contiguous, so a mismatch ends every shared run there. A subsequence can skip the mismatched element and carry the best so far.
</details>

<details>
<summary>3. Why isn't the empty row always 0?</summary>

It holds the answer when one prefix is empty, which depends on the problem: j deletions to empty a prefix of length j, or 1 way to build nothing.
</details>

<details>
<summary>4. When must the empty row and column be "impossible"?</summary>

When the answer must use at least one pair. Zero would stand for choosing nothing, which isn't allowed.
</details>

<details>
<summary>5. How do you shrink the grid's space?</summary>

Each row reads only itself and the row above, so keep two rows: O(m) space.
</details>

<details>
<summary>6. Find the longest substring two strings share. Two sequences, or sliding window?</summary>

Two sequences: `dp[i][j]` is the run ending at both last characters, reset to 0 on a mismatch. A window over one string can't tell which part of the other string to compare it with.
</details>

<details>
<summary>7. How do you get the common subsequence itself, not just its length?</summary>

Walk back from `dp[n][m]`, stepping to the cell each value came from and recording an element on each diagonal match. Then reverse what you recorded.
</details>

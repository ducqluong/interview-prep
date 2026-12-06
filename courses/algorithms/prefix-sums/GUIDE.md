# Prefix Sums: Ranges as Differences

## The whole idea

`P[i]` is the total of the first `i` elements. Any range's sum is the difference of two of them: the total up to its end, minus the total before its start.

Here the sum of `nums[1..3]` comes from two entries of `P`:

```
i:          0    1    2    3    4    5
nums[i]:    3    1    4    1    5
P[i]:       0    3    4    8    9   14
```

`P` has one more entry than `nums`. `P[i]` is the total of everything left of column i, so `P[5] = 14` is the whole array. `P[4] − P[1] = 9 − 3 = 6`, which is 1 + 4 + 1. Build `P` once in O(n), and every range sum after that costs O(1).

**What should I accumulate, and how does the range's condition read in two prefixes?**

| Word | Meaning |
| --- | --- |
| Prefix | The first `i` elements, `nums[0..i)` |
| `P[i]` | The total of the first `i` elements. `P[0] = 0` |
| Range | A contiguous `nums[l..r]` |
| Empty prefix | `P[0]`, the total before any element |
| Partner prefix | The earlier `P[l]` that makes a range ending at `r` work |
| Suffix | The elements from `i` to the end, `nums[i..n)` |
| Difference array | An array whose prefix sums build the final values |

## Part 1: Intuition

### Monthly balances

A shop earns some revenue each month. At the start of each month, it writes down the balance so far:

| | Jan | Feb | Mar | Apr | May | Jun | Jul |
| --- | --- | --- | --- | --- | --- | --- | --- |
| month i | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| revenue, `nums[i]` | 2 | 3 | 6 | −2 | −5 | 8 | |
| balance at the start, `P[i]` | 0 | 2 | 5 | 11 | 9 | 4 | 12 |

Your boss asks for the revenue from February through April. Adding the months is the brute force: 3 + 6 − 2. Instead, read two balances. The start of May holds everything through April, 9. The start of February holds everything before February, 2. So the answer is 9 − 2 = 7.

Then your boss asks about twenty more stretches. Adding the months costs up to a year of additions per question. Reading balances costs one subtraction per question, because the balances were written down once.

The story also settles the off-by-ones:

- January starts at 0, because nothing has been earned yet. That's `P[0] = 0`, and a stretch starting in January needs no special case.
- April's revenue first shows up in May's starting balance. So "through month r" is the balance at the start of month r + 1, which is `P[r + 1]`.
- Six months have seven starting balances, counting July's. That's why `P` has n + 1 entries.

### What made it work

1. **Brute force adds up the same elements again and again.** The sums of `nums[1..3]` and `nums[1..4]` share three elements, and brute force adds all three twice. Over every range, that's O(n²) work.
2. **A sum can be undone.** `P[r + 1]` covers the range and everything before it. Subtracting `P[l]` removes exactly the part before it.
3. **The work is paid once.** Building `P` takes one pass. After that, no range loops over the array.

Point 2 needs an operation you can undo. Sums, counts, and XOR can be undone. A max can't: knowing the max of the first 5 and the first 2 doesn't give the max of elements 2 to 4 (Step 4).

## Part 2: The template and the routine

### The template

```cpp
vector<int> P(n + 1, 0);
for (int i = 0; i < n; i++) P[i + 1] = P[i] + nums[i];
// sum of nums[l..r] = P[r + 1] - P[l]
```

You never edit these lines. Each problem only chooses what's accumulated and how the range's condition reads in `P[l]` and `P[r + 1]`.

After the build, `P[i]` holds the total of the first `i` elements. The range `[l, r]` is the first `r + 1` elements minus the first `l`, so its sum is `P[r + 1] − P[l]`.

### The routine

1. **Setup.** What gets accumulated: a sum, a count, a remainder?
2. **Key piece.** Write the range's condition in terms of `P[l]` and `P[r + 1]`.
3. **Picture.** Write `P[i]` under `nums[i]`, with one extra entry at the end.
4. **Template.** Build `P`, and answer each range. If the problem asks which ranges work, use the partner-prefix transform.
5. **Result check.** Off by one, overflow, negative remainders, and the empty prefix.

Before any code, fill in one sentence:

```cpp
// I accumulate ___, a range [l, r] works when P[l] and P[r + 1] ___, and the problem asks ___.
```

### One run

Find the sum of `nums[1..3]` in `nums = {3, 1, 4, 1, 5}`.

1. **Setup.** Accumulate the sum.
2. **Key piece.** The range's sum is `P[4] − P[1]`.
3. **Picture.**

   | i | 0 | 1 | 2 | 3 | 4 | 5 |
   | --- | --- | --- | --- | --- | --- | --- |
   | nums[i] | 3 | 1 | 4 | 1 | 5 | |
   | P[i] | 0 | 3 | 4 | 8 | 9 | 14 |

4. **Template.** `P[4] − P[1] = 9 − 3 = 6`.
5. **Result check.** The answer is 6, which is 1 + 4 + 1. A range starting at 0 uses `P[0] = 0`, with no special case.

> I accumulate the sum, a range [l, r] works when its sum `P[r + 1] − P[l]` is what's asked, and the problem asks for that sum.

## Part 3: The routine, step by step

### Step 1: Setup

#### `P` has n + 1 entries, and `P[0] = 0`

A range that starts at index 0 has nothing before it. `P[0] = 0` stands for that nothing. So `[0, r]` is `P[r + 1] − P[0]`, the same formula as every other range.

#### The empty prefix is the value that changes nothing

`P[0]` stands for "no elements yet." Combining it with the first element must give just that element, so it's the value that leaves anything unchanged.

| Operation | Empty prefix |
| --- | --- |
| Sum, XOR | 0 |
| Product | 1 |
| Max | −∞ |
| Min | +∞ |

With products, `P[0] = 0` makes every prefix 0: `0 × 2 × 3 = 0`. With `P[0] = 1`, the prefixes of `{2, 3}` are 1, 2, 6.

#### In 2D, row 0 and column 0 are all zeros

`P[0][c]` covers no rows, and `P[r][0]` covers no columns, so both are the empty prefix. They do the job `P[0]` does in 1D, twice over. The build's first real row reads row 0, so it needs no bounds check. And a rectangle touching the top row or the left column uses the same query formula. On the Example G grid, the rectangle from `(0, 0)` to `(1, 1)` is `P[2][2] − P[0][2] − P[2][0] + P[0][0] = 14 − 0 − 0 + 0`. Without the zeros, both the build and that query would read index −1.

#### Accumulate anything you can undo

The formula subtracts the part before the range, so the operation must have an inverse.

| Accumulate | A range is |
| --- | --- |
| Sum | `P[r + 1] − P[l]` |
| Count of something, like odd numbers | `P[r + 1] − P[l]` |
| XOR | `P[r + 1] ^ P[l]`, because XOR undoes itself |
| Sum modulo k | divisible by k when the two remainders are equal |

A product can't be undone when a zero appears: `{2, 0, 3}` has a prefix product of 0, and dividing by 0 recovers nothing. A max or min can't be undone at all. Both need the prefix-and-suffix transform (Step 4).

#### A running total is already a prefix

When the problem only walks forward and adds, the running variable is `P[i]` itself. No array is needed. A biker starting at altitude 0 with gains `{-5, 1, 5}` passes altitudes 0, −5, −4, 1. Each altitude is a prefix of the gains.

### Step 2: Key piece

This is where all the thinking goes.

#### Write the condition in `P[l]` and `P[r + 1]`

Once the condition uses only two prefixes, each range is a check on two numbers.

| Range condition | In prefixes |
| --- | --- |
| Sum is k | `P[l] == P[r + 1] − k` |
| Sum is divisible by k | `P[l] % k == P[r + 1] % k` |
| Left side equals right side, around index i | `P[i] == P[n] − P[i + 1]` |

The first two rows have the shape `key(l) == need(r)`. That's what the partner-prefix transform looks up (Step 4).

#### The later prefix minus the earlier one

A range is what got added between two prefixes, so its sum is the later prefix minus the earlier one. `P[r + 1] − P[l] = k` turns into `P[l] = P[r + 1] − k`, so the partner is the current prefix minus k. `k − P[r + 1]` looks for an earlier prefix that adds up to k with the current one, and that matches no range. With `{1, 1}` and `k = 1`, `P = 0, 1, 2`. `P − k` finds both ranges. `k − P` finds only one.

#### Equal remainders mean "divisible"

`P[r + 1] − P[l]` is divisible by k exactly when it leaves remainder 0. That happens exactly when the two prefixes leave the same remainder. With k = 5, the prefixes 4 and 9 both leave 4, and the range between them sums to 5.

#### An inequality isn't a lookup

A lookup only finds equal keys. "Sum at most k" becomes `P[l] ≥ P[r + 1] − k`, which needs every earlier prefix in order. A hash map can't answer it. With positive values, use a sliding window instead.

#### With positive values, `P` is sorted

Each positive value makes the next prefix bigger, so `P` only goes up. A sorted `P` can be binary searched.

To pick an index with probability proportional to its weight, take weights `{1, 3, 2}`. Then `P = {0, 1, 4, 6}`, and index i owns the numbers from `P[i]` up to `P[i + 1] − 1`. A random `x` from 0 to 5 belongs to the first i with `P[i + 1] > x`. For `x = 2`, that's `P[2] = 4`, so index 1.

### Step 3: Picture

#### Write `P[i]` under `nums[i]`

`P[i]` is the total of everything before `nums[i]`, like the balance at the start of month i, so it belongs under `nums[i]`. The extra entry `P[n]` sits past the last column. A range `[l, r]` is then the entry under its first element, `P[l]`, and the entry just past its last, `P[r + 1]`. If you can't point at both, the indices are off by one.

#### In 2D, check one entry by adding its cells

Every `P[r][c]` is the total of a real rectangle, so a hand count tells you whether the build rule is right. A wrong rule can match on one cell by luck. On the Example G grid, "above + left + above-left" gives `P[2][2] = 3 + 8 + 3 = 14`, which is correct. It then gives `P[2][3] = 4 + 14 + 3 = 21`, but the cells it covers are

```
3  0  1
5  6  3
```

and they add up to 18. Count one entry by hand before trusting a pattern.

### Step 4: Template

The template answers a given range. The rules below cover problems that ask something else.

#### Asking which ranges work? Run the hashing template over `P`

Brute force tries every pair of prefixes, which is O(n²). But once the later prefix `P[i]` is fixed, the condition names one exact value for the earlier prefix. Finding an earlier element with an exact value is what the hashing template does. So build `P` with the template, then scan `P` with the hashing template, unchanged:

```cpp
// build P with the template, then:
unordered_map<int, V> seen;
for (int i = 0; i < P.size(); i++) {
    auto it = seen.find(need(P[i]));               // an earlier P[j] that makes the range work
    if (it != seen.end()) record(it->second, i);
    store(seen[key(P[i])], i);
}
```

A match `P[j]` with `j < i` is the range `nums[j..i − 1]`. When `i` looks, `seen` holds `P[0]` through `P[i − 1]`: one entry for every start of a range ending at `i − 1`.

- To count ranges, the value is how many times each prefix appeared (next rule).
- To find the longest range, the value is each prefix's first index, and the range has length `i − j`.

`P[0]` is the first entry scanned, so the empty prefix is in the map before anything looks for it. That's how a range starting at index 0 gets found.

#### To count, store how many times each prefix appeared

Every earlier copy of the partner value starts a different range, so one lookup can stand for several ranges. With `{0, 0}` and `k = 0`, `P = 0, 0, 0`. At `i = 2`, both earlier zeros are partners: the ranges `[0, 1]` and `[1, 1]`. Storing an index, or using a set, adds 1 there instead of 2.

#### Look before you store the current prefix

Storing `P[i]` first lets it pair with itself, which is the empty range. With `k = 0` and `{1}`, the answer is 0. Storing first lets `P[0] = 0` and `P[1] = 1` each find themselves, which counts 2.

#### For the longest range, keep the first index

A range's length is `i − j`, so the earliest matching prefix gives the longest range. Store each prefix value only the first time it appears, and never overwrite it (Example E).

#### Without the `P` array, start the map with the empty prefix

Many solutions keep a running total `p` instead of building `P`. That saves the array, but `P[0]` is never scanned, so it must go in the map at the start. Use `{0: 1}` for counting. For the longest range, use `{0: -1}`, because then `p` at index `r` stands for `P[r + 1]`, and the empty prefix sits one index before the first element.

#### A value that can't be undone: keep a left side and a right side

"Everything except i" is everything left of i together with everything right of i. When the operation can't be undone, build each side once:

- `P[i]` combines everything left of i. It's the template's `P`, without the last entry, which is never needed.
- `S[i]` combines everything right of i. It's the same build, run from the right end.

Both start at the empty value. `P[0]` has nothing to its left, and `S[n − 1]` has nothing to its right. The answer at i is `P[i]` combined with `S[i]` (Example B).

#### Many range updates, then one read: build the array backwards

Adding `v` to every element of `[l, r]` costs O(n) per update. Instead, mark where the change starts and where it stops, then take one prefix sum at the end:

```cpp
vector<int> D(n + 1, 0);
D[l] += v;
D[r + 1] -= v;
// a running sum of D gives each element's total
```

The running sum picks up `v` at `l` and drops it after `r`, so only `[l, r]` gets it (Example F).

#### Two dimensions: inclusion and exclusion

`P[r][c]` is the total of the first r rows and the first c columns. That's the rectangle from the top-left cell to `matrix[r − 1][c − 1]`, the 1D rule in both directions at once. With one row per store and one column per month, `P[r][c]` is the revenue of the first r stores over the first c months.

```cpp
vector<vector<int>> P(m + 1, vector<int>(n + 1, 0));
for (int r = 1; r <= m; r++)
    for (int c = 1; c <= n; c++)
        P[r][c] = P[r - 1][c] + P[r][c - 1] - P[r - 1][c - 1] + matrix[r - 1][c - 1];
// rectangle (r1, c1)-(r2, c2) = P[r2+1][c2+1] - P[r1][c2+1] - P[r2+1][c1] + P[r1][c1]
```

The build is right because every cell ends up counted once. Count each cell's copies while building the total through `d`:

```
a  b
c  d
```

| Step | a | b | c | d |
| --- | --- | --- | --- | --- |
| + above, `a + b` | 1 | 1 | 0 | 0 |
| + left, `a + c` | 2 | 1 | 1 | 0 |
| − above-left, `a` | 1 | 1 | 1 | 0 |
| + the cell, `d` | 1 | 1 | 1 | 1 |

On a bigger grid, `a` is the whole block above and left of the new cell, `b` is the column above it, and `c` is the row to its left. The counts are the same.

The query is the same counting in reverse. Start from the total through the rectangle's bottom-right cell. Subtract every row above the rectangle, and every column to its left. Both of those contain the block above and to the left, so add it back once (Example G).

#### Rectangles with a condition: fix two rows, then it's one dimension

Every rectangle between rows `top` and `bottom` is a range of the column sums between those rows. So for each pair of rows, add up each column, and run a one-dimensional method on that row of sums.

```
grid:      rows 0 to 1, one sum per column:
1 2 0      4 2 1
3 0 1
```

There are about R² / 2 row pairs, each costing O(C), so O(R² × C). Put the smaller dimension on the outside.

### Step 5: Result check

#### Off by one

The range `[l, r]` uses `P[r + 1]` and `P[l]`. `P[r]` would leave out `nums[r]`.

To check a formula, try a range of one element. `[i, i]` must give `nums[i]`. `P[i + 1] − P[i]` is exactly `nums[i]`, by how `P` is built. `P[i] − P[i]` gives 0, so that formula is off by one.

#### In 2D, every `P` index is the last cell inside, plus one

`P[r][c]` ends at `matrix[r − 1][c − 1]`, so to end at a cell, add one to its row and column. That holds for all four query terms, not only the bottom-right one. The rows above the rectangle end at row `row1 − 1`, so their index is `row1`. Writing `P[row1 − 1]` gives `21 − 0 − 0 + 0 = 21` for the rectangle `(1, 1)`–`(2, 2)` on the Example G grid, instead of 11, and reads index −1 when `row1 = 0`.

The same goes for the build loops. A one-cell grid, `{{5}}`, must give `P[1][1] = 5`. Loops that stop at `r < m` never fill it.

#### Overflow

`P[n]` holds the whole array's total, so check it against the constraints. An `int` holds up to about 2.1 × 10⁹. With 10⁴ values up to 10⁵, the total is at most 10⁹, and `int` is fine. With 10⁵ values up to 10⁹, it can reach 10¹⁴, and `P` needs `long long`.

#### Negative remainders

In C++, `-3 % 5` is `-3`, not 2. So a negative prefix and a positive one with the same true remainder look different. Use `((x % k) + k) % k`.

#### The empty prefix is in the map

Scanning `P` from index 0 puts it in. With a running total instead, start the map with `{0: 1}` for counting or `{0: -1}` for the longest range. Leaving it out misses every range that starts at index 0.

## Part 4: Cost and how to say it

#### Cost = O(n) once, then O(1) per range

- Building `P` is O(n) time and space. Each range is one subtraction.
- The partner-prefix scan is one O(n) pass, with O(n) space for the map.
- A difference array is O(1) per update and O(n) for the final read.
- A 2D prefix is O(m × n) to build and O(1) per rectangle.

#### What it's called

| Name | Shape |
| --- | --- |
| Prefix sums, cumulative sums | build once, subtract per range |
| Prefix sums + hash map | which ranges work: look up the partner prefix |
| Prefix and suffix arrays | everything except i |
| Difference array | many range updates, one read |
| 2D prefix sums | rectangle queries |

#### In two sentences

> `P[i]` holds the total of the first `i` elements, so any range's sum is the difference of two prefixes. Building `P` takes one O(n) pass, and every range after that costs O(1).

## Part 5: Recognizing it

| What you see in the problem | What it usually means |
| --- | --- |
| Many range-sum queries on an array that doesn't change | Build `P`, subtract |
| Count or find subarrays with a target sum, even with negatives | Look up the partner prefix |
| Subarray sums divisible by k | Partner prefixes with equal remainders |
| Each position needs everything to its left and right | Prefix and suffix arrays |
| Many "add v to this range" updates | Difference array |
| Rectangle sums in a grid | 2D prefix sums |
| Pick by weight | Binary search on `P` |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The longest or shortest window, all values positive | [Sliding window](../sliding-window/GUIDE.md) |
| The array changes between queries | [Range queries](../range-queries/GUIDE.md) |
| Pairs of equal values, not ranges | [Hashing](../hashing/GUIDE.md) |
| The max or min of every window of size k | [Stack: monotonic](../stack/monotonic/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Range Sum Query - Immutable | Build once, subtract per range |
| B. Product of Array Except Self | A left side and a right side, for a value that can't be undone |
| C. Subarray Sum Equals K | Count partner prefixes |
| D. Subarray Sums Divisible by K | Partner prefixes with equal remainders |
| E. Longest Subarray with Sum K | Keep each prefix's first index |
| F. Points That Intersect With Cars | A difference array |
| G. Range Sum Query 2D - Immutable | 2D prefix sums |

### Example A: Range Sum Query - Immutable

[LeetCode 303](https://leetcode.com/problems/range-sum-query-immutable/): Answer many queries for the sum of `nums[left..right]`.
`nums = {-2, 0, 3, -5, 2, -1}`, queries `(0, 2)`, `(2, 5)`, `(0, 5)`

**1. Setup.** Accumulate the sum. Build `P` once in the constructor, so each query is one subtraction.

**2. Key piece.** `sumRange(left, right) = P[right + 1] − P[left]`.

**3. Picture.**

| i | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| nums[i] | -2 | 0 | 3 | -5 | 2 | -1 | |
| P[i] | 0 | -2 | -2 | 1 | -4 | -2 | -3 |

- `(0, 2)`: `P[3] − P[0] = 1 − 0 = 1`
- `(2, 5)`: `P[6] − P[2] = −3 − (−2) = −1`
- `(0, 5)`: `P[6] − P[0] = −3 − 0 = −3`

> I accumulate the sum, a range [left, right] is `P[right + 1] − P[left]`, and the problem asks for that sum, many times.

**4. Template.**

```cpp
class NumArray {
    vector<int> P;
public:
    NumArray(vector<int>& nums) {
        int n = nums.size();
        P = vector<int>(n + 1, 0);

        for (int i = 0; i < n; i++) P[i + 1] = P[i] + nums[i];
    }

    int sumRange(int left, int right) {
        int sum = P[right + 1] - P[left];

        return sum;
    }
};
```

**5. Result check.** The answers are 1, −1, −3. A query starting at 0 uses `P[0] = 0`, with no special case. The one-element query `(2, 2)` gives `P[3] − P[2] = 3`, which is `nums[2]`. With 10⁴ values up to 10⁵, the largest total is 10⁹, so `int` is fine.

### Example B: Product of Array Except Self

[LeetCode 238](https://leetcode.com/problems/product-of-array-except-self/): For each index i, return the product of every other element, without division.
`nums = {1, 2, 3, 4}`

**1. Setup.** Accumulate the product. A product can't be undone once a zero appears, and division isn't allowed anyway. So build a left side and a right side. The empty side is 1, the value that changes nothing.

**2. Key piece.** The answer at i is (everything left of i) × (everything right of i): `P[i] × S[i]`.

**3. Picture.**

```
i:         0   1   2   3
nums[i]:   1   2   3   4
P[i]:      1   1   2   6
S[i]:     24  12   4   1
answer:   24  12   8   6
```

> I accumulate the product from each side, index i's answer is `P[i] × S[i]`, and the problem asks for every index's answer.

**4. Template.** The prefix build, run once from each end.

```cpp
vector<int> productExceptSelf(vector<int>& nums) {
    vector<int> P(nums.size(), 1), S(nums.size(), 1);
    vector<int> res(nums.size());

    for (int i = 1; i < P.size(); i++) {
        P[i] = P[i-1] * nums[i-1];
    }

    for (int i = S.size() - 2; i >= 0; i--) {
        S[i] = S[i+1] * nums[i+1];
    }

    for (int i = 0; i < nums.size(); i++) {
        res[i] = P[i] * S[i];
    }

    return res;
}
```

**5. Result check.** The answer is `{24, 12, 8, 6}`. Both ends work without a special case, because `P[0]` and `S[n − 1]` are 1. With a zero, `{2, 0, 3}` gives `{0, 6, 0}`, and nothing divides by it. `P` has n entries, not n + 1: the product of the whole array is never needed.

### Example C: Subarray Sum Equals K

[LeetCode 560](https://leetcode.com/problems/subarray-sum-equals-k/): Count the subarrays whose sum is k.
`nums = {1, -1, 1}`, `k = 1`

**1. Setup.** Accumulate the sum. Values can be negative, so a sliding window can't decide when to shrink.

**2. Key piece.** A range works when `P[i] − P[j] = k`, so `need = P[i] − k` and `key = P[i]`. The problem counts ranges, so the map stores how many times each prefix appeared.

**3. Picture.**

| i | P[i] | need | seen before looking | found | res |
| --- | --- | --- | --- | --- | --- |
| 0 | 0 | -1 | {} | 0 | 0 |
| 1 | 1 | 0 | {0: 1} | 1 | 1 |
| 2 | 0 | -1 | {0: 1, 1: 1} | 0 | 1 |
| 3 | 1 | 0 | {0: 2, 1: 1} | 2 | 3 |

At `i = 3`, both earlier zeros are partners: `P[0]` gives the whole array, and `P[2]` gives the last element.

> I accumulate the sum, a range works when an earlier prefix equals `P[i] − k`, and the problem asks how many ranges work.

**4. Template.** The prefix build, then the hashing template over `P`, counting.

```cpp
int subarraySum(vector<int>& nums, int k) {
    vector<int> P(nums.size() + 1, 0);
    unordered_map<int,int> seen;
    int res = 0;

    for (int i = 0; i < nums.size(); i++) {
        P[i+1] = P[i] + nums[i];
    }

    for (int i = 0; i < P.size(); i++) {
        int diff = P[i] - k;
        if (seen.count(diff)) {
            res += seen[diff];
        }
        seen[P[i]]++;
    }

    return res;
}
```

**5. Result check.** The answer is 3: the first element, the whole array, and the last element. `P[0]` goes into the map at `i = 0`, before anything looks for it, so ranges starting at index 0 are found. The lookup comes before `seen[P[i]]++`, so no prefix pairs with itself.

### Example D: Subarray Sums Divisible by K

[LeetCode 974](https://leetcode.com/problems/subarray-sums-divisible-by-k/): Count the subarrays whose sum is divisible by k.
`nums = {4, 5, 0, -2, -3, 1}`, `k = 5`

**1. Setup.** Accumulate the sum, and compare remainders mod 5.

**2. Key piece.** A range works when its two prefixes have equal remainders. So `key = need = P[i] % 5`, made non-negative. The problem counts ranges, so the map stores counts.

**3. Picture.**

| i | P[i] | remainder | earlier with this remainder | total |
| --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 0 |
| 1 | 4 | 4 | 0 | 0 |
| 2 | 9 | 4 | 1 | 1 |
| 3 | 9 | 4 | 2 | 3 |
| 4 | 7 | 2 | 0 | 3 |
| 5 | 4 | 4 | 3 | 6 |
| 6 | 5 | 0 | 1 | 7 |

> I accumulate the sum, a range works when two prefixes have equal remainders mod 5, and the problem asks how many ranges work.

**4. Template.** The prefix build, then the hashing template over the remainders, counting.

```cpp
int subarraysDivByK(vector<int>& nums, int k) {
    vector<int> P(nums.size() + 1, 0);
    for (int i = 0; i < nums.size(); i++) P[i + 1] = P[i] + nums[i];

    unordered_map<int, int> seen;
    int count = 0;
    for (int i = 0; i < P.size(); i++) {
        int rem = (P[i] % k + k) % k;
        if (seen.count(rem)) count += seen[rem];
        seen[rem]++;
    }
    return count;
}
```

**5. Result check.** The answer is 7. Without `+ k`, a negative prefix would get a negative remainder and miss its matches. The last row matches `P[0]`: the whole array sums to 5.

### Example E: Longest Subarray with Sum K

A made-up problem: return the length of the longest subarray whose sum is k. Values can be negative.
`nums = {1, -1, 5, -2, 3}`, `k = 3`

**1. Setup.** Accumulate the sum. Values can be negative, so a sliding window can't decide when to shrink.

**2. Key piece.** A range works when an earlier prefix equals `P[i] − 3`. The problem asks for the longest, so the map stores each prefix's first index.

**3. Picture.**

| i | P[i] | need | first before looking | found j | length i − j | best |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | -3 | {} | | | 0 |
| 1 | 1 | -2 | {0: 0} | | | 0 |
| 2 | 0 | -3 | {0: 0, 1: 1} | | | 0 |
| 3 | 5 | 2 | {0: 0, 1: 1} | | | 0 |
| 4 | 3 | 0 | {0: 0, 1: 1, 5: 3} | 0 | 4 | 4 |
| 5 | 6 | 3 | {0: 0, 1: 1, 5: 3, 3: 4} | 4 | 1 | 4 |

At `i = 2`, the prefix 0 appears again, but the map keeps `0: 0`. That first copy is what gives the length 4 at `i = 4`.

> I accumulate the sum, a range works when an earlier prefix equals `P[i] − k`, and the problem asks for the longest range.

**4. Template.** The prefix build, then the hashing template over `P`, keeping first indices.

```cpp
int longestSumK(vector<int>& nums, int k) {
    vector<int> P(nums.size() + 1, 0);
    for (int i = 0; i < nums.size(); i++) P[i + 1] = P[i] + nums[i];

    unordered_map<int, int> first;
    int best = 0;
    for (int i = 0; i < P.size(); i++) {
        if (first.count(P[i] - k)) best = max(best, i - first[P[i] - k]);
        if (!first.count(P[i])) first[P[i]] = i;
    }
    return best;
}
```

**5. Result check.** The answer is 4: `{1, -1, 5, -2}`. With no range summing to k, `best` stays 0.

### Example F: Points That Intersect With Cars

[LeetCode 2848](https://leetcode.com/problems/points-that-intersect-with-cars/): Each car covers the integer points from `start` to `end`. Count the points covered by at least one car. Points run from 1 to 100.
`nums = {{3, 6}, {1, 5}, {4, 7}}`

**1. Setup.** A difference array over the points. A running sum of it gives how many cars cover each point.

**2. Key piece.** Each car adds 1 to its range: `D[start] += 1`, `D[end + 1] -= 1`.

**3. Picture.**

| point | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D | 1 | 0 | 1 | 1 | 0 | -1 | -1 | -1 |
| cars covering | 1 | 1 | 2 | 3 | 3 | 2 | 1 | 0 |

> I accumulate the starts and stops, a point's running sum is how many cars cover it, and the problem asks how many points have a sum above 0.

**4. Template.**

```cpp
int numberOfPoints(vector<vector<int>>& nums) {
    vector<int> D(102, 0);
    for (auto& car : nums) { D[car[0]]++; D[car[1] + 1]--; }
    int covering = 0, points = 0;
    for (int p = 1; p <= 100; p++) {
        covering += D[p];
        if (covering > 0) points++;
    }
    return points;
}
```

**5. Result check.** The answer is 7: points 1 through 7. `D` has room for `end + 1 = 101`.

### Example G: Range Sum Query 2D - Immutable

[LeetCode 304](https://leetcode.com/problems/range-sum-query-2d-immutable/): Answer many queries for the sum of the rectangle from `(row1, col1)` to `(row2, col2)`.

```
matrix:
3  0  1  4  2
5  6  3  2  1
1  2  0  1  5
4  1  0  1  7
1  0  3  0  5
```

Queries `(2, 1, 4, 3)`, `(1, 1, 2, 2)`, `(1, 2, 2, 4)`.

**1. Setup.** Accumulate rectangle totals from the top-left. `P` gets one extra row and one extra column of zeros.

**2. Key piece.** The rectangle is the total through its bottom-right cell, minus the rows above, minus the columns to the left, plus the block above and left, which was subtracted twice:
`P[row2+1][col2+1] − P[row1][col2+1] − P[row2+1][col1] + P[row1][col1]`.

**3. Picture.** Build row by row with above + left − above-left + the cell. For example, `P[2][3] = 4 + 14 − 3 + 3 = 18`.

| P | 0 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 1 | 0 | 3 | 3 | 4 | 8 | 10 |
| 2 | 0 | 8 | 14 | 18 | 24 | 27 |
| 3 | 0 | 9 | 17 | 21 | 28 | 36 |
| 4 | 0 | 13 | 22 | 26 | 34 | 49 |
| 5 | 0 | 14 | 23 | 30 | 38 | 58 |

Check one entry by hand. `P[4][2] = 22` covers rows 0–3 and columns 0–1: 3 + 0 + 5 + 6 + 1 + 2 + 4 + 1 = 22.

- `(2, 1, 4, 3)`: `P[5][4] − P[2][4] − P[5][1] + P[2][1] = 38 − 24 − 14 + 8 = 8`
- `(1, 1, 2, 2)`: `P[3][3] − P[1][3] − P[3][1] + P[1][1] = 21 − 4 − 9 + 3 = 11`
- `(1, 2, 2, 4)`: `P[3][5] − P[1][5] − P[3][2] + P[1][2] = 36 − 10 − 17 + 3 = 12`

> I accumulate rectangle totals from the top-left, a rectangle's sum combines four `P` entries, and the problem asks for that sum, many times.

**4. Template.** The 2D build in the constructor, the four-term query per call.

```cpp
class NumMatrix {
    vector<vector<int>> P;
public:
    NumMatrix(vector<vector<int>>& matrix) {
        int m = matrix.size(), n = matrix[0].size();
        P = vector<vector<int>>(m + 1, vector<int>(n + 1, 0));

        for (int i = 1; i <= m; i++) {
            for (int j = 1; j <= n; j++) {
                P[i][j] = P[i][j-1] + P[i-1][j] - P[i-1][j-1] + matrix[i-1][j-1];
            }
        }
    }

    int sumRegion(int row1, int col1, int row2, int col2) {
        return P[row2+1][col2+1] - P[row1][col2+1] - P[row2+1][col1] + P[row1][col1];
    }
};
```

**5. Result check.** The answers are 8, 11, and 12. A query touching the top row or left column reads the zero row or column, with no special case. A one-cell query turns the formula back into the build rule, so it gives exactly that cell. The one-cell grid `{{5}}` gives `P[1][1] = 5`, which checks that the loops run up to `m` and `n` inclusive.

## Part 7: Checklist

**Setup**

- [ ] `P` has n + 1 entries, and `P[0]` is the value that changes nothing: 0 for sums, 1 for products.
- [ ] The accumulated value can be undone. If not, build a left side and a right side.
- [ ] In 2D, `P` has one extra row and one extra column of zeros.

**Key piece**

- [ ] The range's condition is written in `P[l]` and `P[r + 1]`.
- [ ] The partner is the later prefix minus the earlier one: `P[i] − k`, not `k − P[i]`.
- [ ] An inequality isn't a lookup. With positive values, it's a sliding window.

**Picture**

- [ ] For a range `[l, r]`, you can point at `P[l]` and `P[r + 1]`.
- [ ] In 2D, one `P` entry matches a hand count of its cells.

**Template**

- [ ] "Which ranges work?" runs the hashing template over `P`, looking up the partner before storing the current prefix.
- [ ] Counting stores how many times each prefix appeared, not an index and not a set.
- [ ] The longest range stores each prefix's first index only.
- [ ] Range updates go into a difference array, not a loop over the range.
- [ ] A rectangle condition fixes two rows and solves the column sums in one dimension.

**Result check**

- [ ] The range uses `P[r + 1]`, not `P[r]`.
- [ ] In 2D, every `P` index is the last cell inside plus one, and a one-cell grid fills `P[1][1]`.
- [ ] The largest possible total fits in an `int`, or `P` uses `long long`.
- [ ] Remainders of negative numbers are made non-negative.
- [ ] The empty prefix is in the map: scanned as `P[0]`, or put in at the start with a running total.

## Part 8: Self-test

<details>
<summary>1. Why is the sum of <code>[l, r]</code> equal to <code>P[r + 1] − P[l]</code>?</summary>

`P[r + 1]` is the total of `nums[0..r]`, and `P[l]` is the total of `nums[0..l)`. Their difference is exactly the elements from `l` to `r`.
</details>

<details>
<summary>2. Why does <code>P</code> have n + 1 entries?</summary>

`P[0] = 0` stands for the empty prefix, so a range starting at index 0 is `P[r + 1] − P[0]`, with no special case. `P[n]` is the whole array.
</details>

<details>
<summary>3. In the partner-prefix scan, why must the empty prefix be in the map?</summary>

A range `[0, r]` has the partner `P[0]`. Scanning `P` from index 0 stores it before anything looks for it. With a running total instead of `P`, it has to go in at the start, or no range starting at index 0 is ever found.
</details>

<details>
<summary>4. Why look up the partner before storing the current prefix?</summary>

The current prefix would otherwise pair with itself, which is the empty range. With `k = 0` and `{1}`, the answer is 0, but storing first lets every prefix find itself.
</details>

<details>
<summary>5. Why is the partner <code>P[i] − k</code> and not <code>k − P[i]</code>?</summary>

A range's sum is the later prefix minus the earlier one, so `P[i] − P[j] = k` gives `P[j] = P[i] − k`. `k − P[i]` asks for two prefixes that add up to k, which isn't a range sum. With `{1, 1}` and `k = 1`, it finds 1 range instead of 2.
</details>

<details>
<summary>6. To count the subarrays with sum k, could <code>seen</code> be a set? Why or why not?</summary>

No. Every earlier copy of the partner value starts a different range, so the count of copies matters. With `{0, 0}` and `k = 0`, the last prefix has two partners, and a set would add only 1.
</details>

<details>
<summary>7. In Example E, why is it safe to never overwrite a prefix's first index?</summary>

A later copy of the same prefix value can only start a shorter range ending at the same `r`. The first copy gives the earliest `l`, so it always gives the longest range.
</details>

<details>
<summary>8. Why can't a sliding window find the subarrays with sum k when values can be negative?</summary>

With negative values, shrinking a window can make its sum bigger, so the rule isn't shrink-safe. The partner-prefix scan doesn't move a window. It checks every range ending at `r` through one lookup.
</details>

<details>
<summary>9. Find the longest subarray with sum at most k, with negatives. Does the partner-prefix scan work? Why or why not?</summary>

Not as it stands. The condition becomes `P[l] ≥ P[r + 1] − k`, an inequality, and a hash map only finds equal keys. It needs prefixes kept in order, which is a different tool.
</details>

<details>
<summary>10. Why do equal remainders mean the range is divisible by k?</summary>

`P[r + 1] − P[l]` is divisible by k exactly when it leaves remainder 0. A difference leaves remainder 0 exactly when both numbers leave the same remainder.
</details>

<details>
<summary>11. Why do negative values need <code>((x % k) + k) % k</code>?</summary>

In C++, `-1 % 5` is `-1`, while the true remainder is 4. A prefix of `-1` and a prefix of 4 then look different, though the range between them sums to 5.
</details>

<details>
<summary>12. You need the max of many ranges of a fixed array. Does <code>P</code> work? Why or why not?</summary>

No. A max can't be undone. The max of the first 5 elements and of the first 2 doesn't give the max of elements 2 to 4. For each position's left and right sides, a prefix and a suffix work. For every window of size k, use a monotonic deque.
</details>

<details>
<summary>13. For "the product of everything except i," why not divide the total product by <code>nums[i]</code>?</summary>

A zero breaks it. In `{2, 0, 3}`, the total is 0, and the answer at index 1 is 6. Dividing can't recover it. A prefix product times a suffix product never divides.
</details>

<details>
<summary>14. In a difference array, why does <code>D[r + 1] −= v</code> sit one past the range?</summary>

The running sum picks up `v` at `l` and keeps it until something removes it. `nums[r]` must still get `v`, so the removal starts at `r + 1`. That's also why `D` has n + 1 entries.
</details>

<details>
<summary>15. In the 2D query, why is <code>P[r1][c1]</code> added back?</summary>

The strip above and the strip to the left both contain the rectangle above and to the left of `(r1, c1)`. Subtracting both strips removes that corner twice, so it's added back once.
</details>

<details>
<summary>16. Why are row 0 and column 0 of the 2D <code>P</code> all zeros, and why is that safe?</summary>

`P[0][c]` covers no rows and `P[r][0]` covers no columns, so their true total is 0. That makes the zeros correct, not a trick. The build's first row and any query touching the top row or left column then read real values instead of index −1.
</details>

<details>
<summary>17. A classmate builds the 2D <code>P</code> with above + left + above-left. It gives the right <code>P[2][2]</code> on the Example G grid. Does the rule work? Why or why not?</summary>

No. Above + left counts the above-left block twice and never adds the new cell, so the rule needs `− above-left + cell`. It matched at `P[2][2]` only because the above-left value, 3, happened to equal cell − above-left, 6 − 3. At `P[2][3]` it gives 21, but the cells add up to 18.
</details>

<details>
<summary>18. Why is the rows-above term <code>P[row1][col2 + 1]</code> and not <code>P[row1 − 1][col2 + 1]</code>?</summary>

The rows above the rectangle end at row `row1 − 1`, and a `P` index is the last cell inside plus one. So the index is `row1`. `P[row1 − 1]` leaves one row above the rectangle in the answer, and reads index −1 when `row1 = 0`.
</details>

<details>
<summary>19. Why can you binary search <code>P</code> for "pick an index by weight," but not always?</summary>

With positive weights, each prefix is bigger than the last, so `P` is sorted. A negative weight makes `P` go down, so it's no longer sorted, and the search can land on the wrong index.
</details>

<details>
<summary>20. Range sums, but the array changes between queries. Prefix sums?</summary>

Each change means rebuilding `P` in O(n). A Fenwick tree handles both a change and a range sum in O(log n).
</details>

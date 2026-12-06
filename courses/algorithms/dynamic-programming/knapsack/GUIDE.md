# Dynamic Programming: Knapsack

## The whole idea

```
items (weight, value):  (1, 15)  (3, 20)  (4, 30)      capacity 4

capacity:        0   1   2   3   4
start:           0   0   0   0   0
after (1, 15):   0  15  15  15  15
after (3, 20):   0  15  15  20  35
after (4, 30):   0  15  15  20  35
```

Knapsack DP picks items under a limit: a weight, a budget, or a target sum. The table has one cell per capacity, `dp[c]`, the best result using capacity c. Items are added one at a time. Adding an item updates each cell from the cell exactly the item's weight below it: either leave the item out and keep `dp[c]`, or put it in and take `dp[c − w]` plus the item. After the last item, the cell for the full capacity holds the answer.

**What are the items and the capacity, can an item be used again, and what does a cell hold?**

| Word | Meaning |
| --- | --- |
| Item | One thing that can be picked, with a weight and maybe a value |
| Capacity | The limit: a total weight, a sum to reach, an amount of money |
| 0/1 | Each item can be used at most once |
| Unbounded | Each item can be used any number of times |
| Exact | The total must equal the capacity, not just stay under it |

## Part 1: Intuition

### Packing a bag item by item

You lay the items out in a row and decide on each one in turn. Before deciding on an item, you already know the best you could do with the earlier items for every possible amount of space. For the new item, each amount of space has two options: skip the item, and the best stays what it was, or pack it, and the rest of the space, `c − w`, holds the best of the earlier items for that smaller space. Neither option needs to know which earlier items were packed, only how much space they used.

### What made it work

The brute force tries every subset of items: 2ⁿ. Subsets with the same total weight have the same future, so they're the same question asked many times.

1. **Only the space used matters.** Which earlier items made up a total doesn't change what's possible next. So one number per capacity is enough, not one per subset.
2. **Each item is decided once, for every capacity at once.** The table holds 2^n subsets' worth of information in capacity + 1 cells.

## Part 2: The template and the routine

### The template

```cpp
vector<long long> dp(C + 1, /* the value for an empty pick */);
dp[0] = /* the value for capacity 0 */;
for (each item with weight w)
    for (int c = C; c >= w; c--)                     // 0/1: down; unbounded: up from w
        dp[c] = /* combine dp[c] with dp[c - w] and the item */;
return dp[C];
```

After an item's loop, `dp[c]` is the best for capacity c using only the items so far. During the loop, the cells not yet updated still hold the answer without the current item.

### The routine

1. **Setup.** Name the items, the capacity, and whether items repeat. Say what `dp[c]` holds, and fill its starting row.
2. **Key piece.** How a cell combines skipping and taking the item: max, min, count, or reachable. This is where all the thinking goes.
3. **Picture.** The row of capacities, rewritten once per item.
4. **Template.** Items outside; capacities inside, down for 0/1 and up for unbounded.
5. **Result check.** Read `dp[C]`, and handle a capacity no pick reaches.

Before any code, fill in one sentence:

```cpp
// The items are ___, the capacity is ___, each item is used ___, and dp[c] is ___.
```

### One run

Pick from the items drawn above, each at most once, to get the most value with total weight at most 4.

1. **Setup.** The items are the three pairs, the capacity is weight 4, each is used once. `dp[c]` is the most value with weight at most c, so every cell starts at 0.
2. **Key piece.** `dp[c] = max(dp[c], dp[c − w] + value)`.
3. **Picture.** The table drawn above. Adding (3, 20) at c = 4 reads `dp[1] = 15`, the best with weight 1 left over, and makes 35.
4. **Template.** The capacity loop runs down, so `dp[1]` still holds its value from before (3, 20) was added when c = 4 reads it.
5. **Result check.** The answer is `dp[4] = 35`: the first two items.

> The items are the weight-value pairs, the capacity is weight 4, each item is used at most once, and dp[c] is the most value with weight at most c.

```cpp
int bestValue(vector<int>& weight, vector<int>& value, int C) {
    vector<int> dp(C + 1, 0);
    for (int i = 0; i < (int)weight.size(); i++)
        for (int c = C; c >= weight[i]; c--)
            dp[c] = max(dp[c], dp[c - weight[i]] + value[i]);
    return dp[C];
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### "At most" and "exactly" start differently

| The total must be | Start the row with |
| --- | --- |
| at most c | every cell at 0, or the empty pick's value |
| exactly c | `dp[0]` at the empty pick's value, every other cell at "impossible" |

With every cell at 0, `dp[c]` allows leftover space. With only `dp[0]` reachable, every value in `dp[c]` comes from a pick that adds up to exactly c (Example A).

#### Picking with signs, or splitting into two piles, is still a subset

If each number gets a + or a −, the + numbers form a subset whose sum is fixed by the total. If items are split into two piles, one pile is a subset. Rewrite the problem as "reach this sum with a subset" first.

### Step 2: Key piece

This is where all the thinking goes.

#### What a cell can hold

| The question | `dp[c]` | Combine |
| --- | --- | --- |
| The most value | the best value | `max(dp[c], dp[c - w] + v)` |
| The fewest items | the fewest items | `min(dp[c], dp[c - w] + 1)` |
| The number of ways | the count | `dp[c] += dp[c - w]` |
| Can it be reached? | true or false | `dp[c] = dp[c] \|\| dp[c - w]` |

#### Two limits mean two capacity indices

If items have two weights, like a count of zeros and a count of ones, the cell is `dp[a][b]`, and both loops run down.

#### "At least" a second amount: cap its index

When a pick must reach at least P of a second amount, like a profit, every amount past P is as good as P. Give that index P + 1 slots, and add with `min(P, p + gain)`. The table stays small however large the amounts get. At the end, read the slot for P.

```
P = 3, gains 2 then 2:   0 → 2 → min(3, 4) = 3
```

### Step 3: Picture

Write the capacities along the top and one row per item below it. Each new row comes from the row above: a cell reads the cell above it, for skipping, and the cell above and w to the left, for taking. Drawing the arrows shows which way the inner loop has to run.

### Step 4: Template

#### 0/1 runs down, unbounded runs up

The row holds two versions at once while an item is added: cells not yet updated still hold the row before the item. Going down, `dp[c − w]` hasn't been updated yet, so it's from before the item, and the item is used at most once. Going up, `dp[c − w]` already includes the item, so it can be used again. Adding the item (1, 15) to a row of zeros:

```
going up:     dp[1] = 0 + 15 = 15     dp[2] = dp[1] + 15 = 30
going down:   dp[2] = 0 + 15 = 15     dp[1] = 0 + 15 = 15
```

Going up, `dp[2]` packs the item twice.

#### For counting, the loop order decides what's counted

| Outer loop | Inner loop | Counts |
| --- | --- | --- |
| items | capacities | combinations: {1, 2} once |
| capacities | items | orders: 1 + 2 and 2 + 1 separately |

With items outside, every pick adds items in the order they're listed, so each set is built one way.

#### Groups and limited copies need a fresh row

When exactly one item must be picked from each group, or an item can be used up to k times, the shortcut of rewriting one row in place doesn't work. Build each new row from a copy of the old one (Examples B and C).

### Step 5: Result check

#### An unreachable capacity

For "exactly," `dp[C]` can still be "impossible": return -1 or 0 as asked. Pick an impossible value that can't be mistaken for a real one, and check for it before adding, so `INT_MAX + 1` never happens.

## Part 4: Cost and how to say it

#### Cost = items × capacity

n items and capacity C: O(n × C) time and O(C) space with one row. With up to k copies of an item, it's O(n × C × k). C is a value, not a count, so the cost depends on how big the numbers are: this is "pseudo-polynomial."

#### What it's called

| Name | Shape |
| --- | --- |
| 0/1 knapsack | each item once; capacity loop down |
| Unbounded knapsack | any number of copies; capacity loop up |
| Subset sum | can a subset reach exactly C? |
| Coin change | unbounded, fewest coins or number of ways |

#### In two sentences

> `dp[c]` holds the best result for capacity c using the items so far, and each new item updates every cell from `dp[c − w]`, the best with the item's weight set aside. Running the capacity loop down uses each item once, running it up allows repeats, and the whole fill is O(items × capacity).

## Part 5: Recognizing it

| What you see in the problem | It's knapsack |
| --- | --- |
| Reach a target sum with some of the numbers | subset sum |
| Make an amount with coins, fewest or how many ways | unbounded |
| Split into two groups with equal or close sums | subset sum to half |
| Assign + or − to each number to hit a target | rewrite as a subset |
| A budget of two resources | two capacity indices |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The items must stay in order, as a line | [DP: linear](../linear/GUIDE.md) |
| List every subset that works | [Backtracking](../../backtracking/GUIDE.md) |
| Up to about 20 items, and the order or the exact set matters | [DP: bitmask](../bitmask/GUIDE.md) |
| Items can be split into fractions | [Greedy](../../greedy/GUIDE.md): best value per weight first |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Length of the Longest Subsequence That Sums to Target | Exactly the target, counting items |
| B. Number of Dice Rolls With Target Sum | One item from each group |
| C. Number of Ways to Earn Points | Up to k copies of each item |

### Example A: Length of the Longest Subsequence That Sums to Target

[LeetCode 2915](https://leetcode.com/problems/length-of-the-longest-subsequence-that-sums-to-target/). Return the length of the longest subsequence of `nums` that sums to exactly `target`, or -1.
`nums = {1, 2, 3, 4, 5}`, `target = 9`

**1. Setup.** The items are the numbers, each used once; the capacity is `target`. `dp[c]` is the most numbers that sum to exactly c. "Exactly" means `dp[0] = 0` and every other cell starts as impossible, shown as `-`.

**2. Key piece.** `dp[c] = max(dp[c], dp[c − x] + 1)`, only if `dp[c − x]` is reachable.

**3. Picture.**

| after | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| start | 0 | - | - | - | - | - | - | - | - | - |
| 1 | 0 | 1 | - | - | - | - | - | - | - | - |
| 2 | 0 | 1 | 1 | 2 | - | - | - | - | - | - |
| 3 | 0 | 1 | 1 | 2 | 2 | 2 | 3 | - | - | - |
| 4 | 0 | 1 | 1 | 2 | 2 | 2 | 3 | 3 | 3 | 3 |
| 5 | 0 | 1 | 1 | 2 | 2 | 2 | 3 | 3 | 3 | 3 |

> The items are the numbers, the capacity is the target sum, each item is used at most once, and dp[c] is the most numbers that sum to exactly c.

**4. Template.**

```cpp
int lengthOfLongestSubsequence(vector<int>& nums, int target) {
    vector<int> dp(target + 1, -1);                  // -1: no subsequence sums to c
    dp[0] = 0;
    for (int x : nums)
        for (int c = target; c >= x; c--)
            if (dp[c - x] != -1) dp[c] = max(dp[c], dp[c - x] + 1);
    return dp[target];
}
```

**5. Result check.** The answer is 3, from `2 3 4` or `1 3 5`. Starting every cell at 0 would allow leftover space and answer "at most 9." Using -1 for impossible means the answer is already in the right form when nothing reaches the target.

### Example B: Number of Dice Rolls With Target Sum

[LeetCode 1155](https://leetcode.com/problems/number-of-dice-rolls-with-target-sum/). Roll n dice, each with faces 1 to k. Count the ways the faces sum to `target`, mod 10⁹ + 7.
`n = 2`, `k = 3`, `target = 4`

**1. Setup.** Each die is a group, and exactly one face from each group must be picked. `ways[s]` is the number of ways the dice so far sum to s. Before any die, `ways[0] = 1`.

**2. Key piece.** The new row is `next[s] = sum of ways[s − f]` for each face f. Every die must add a face, so the new row starts from zeros, not from the old row.

**3. Picture.**

| after | 0 | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- | --- |
| start | 1 | 0 | 0 | 0 | 0 |
| die 1 | 0 | 1 | 1 | 1 | 0 |
| die 2 | 0 | 0 | 1 | 2 | 3 |

The 3 ways to make 4 are 1 + 3, 2 + 2, and 3 + 1. The dice are different, so these are orders, not sets.

> The items are the faces, one per die, the capacity is the target sum, each die is used exactly once, and ways[s] is the number of ways the dice so far sum to s.

**4. Template.**

```cpp
int numRollsToTarget(int n, int k, int target) {
    const int MOD = 1e9 + 7;
    vector<long long> ways(target + 1, 0);
    ways[0] = 1;
    for (int d = 0; d < n; d++) {
        vector<long long> next(target + 1, 0);
        for (int s = 1; s <= target; s++)
            for (int f = 1; f <= k && f <= s; f++)
                next[s] = (next[s] + ways[s - f]) % MOD;
        ways = next;
    }
    return ways[target];
}
```

**5. Result check.** The answer is 3. Updating one row in place would let a die skip its turn, since `ways[s]` would keep its old value. The cost is O(n × target × k).

### Example C: Number of Ways to Earn Points

[LeetCode 2585](https://leetcode.com/problems/number-of-ways-to-earn-points/). `types[i] = [count, marks]`: there are `count` questions of type i, each worth `marks`. Questions of the same type are identical. Count the ways to score exactly `target`, mod 10⁹ + 7.
`target = 6`, `types = {{6, 1}, {3, 2}, {2, 3}}`

**1. Setup.** The items are the types, each usable 0 to `count` times. `ways[s]` is the number of ways the types so far score s, with `ways[0] = 1`.

**2. Key piece.** For each score s, try every number of copies j from 0 to `count`: `next[s] = sum of ways[s − j × marks]`. Using j = 0 copies carries the old value forward.

**3. Picture.**

| after | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| start | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| 6 × 1 point | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| 3 × 2 points | 1 | 1 | 2 | 2 | 3 | 3 | 4 |
| 2 × 3 points | 1 | 1 | 2 | 3 | 4 | 5 | 7 |

> The items are the question types, the capacity is the target score, each type is used up to count times, and ways[s] is the number of ways to score s.

**4. Template.**

```cpp
int waysToReachTarget(int target, vector<vector<int>>& types) {
    const int MOD = 1e9 + 7;
    vector<long long> ways(target + 1, 0);
    ways[0] = 1;
    for (auto& t : types) {
        int count = t[0], marks = t[1];
        vector<long long> next(target + 1, 0);
        for (int s = 0; s <= target; s++)
            for (int j = 0; j <= count && j * marks <= s; j++)
                next[s] = (next[s] + ways[s - j * marks]) % MOD;
        ways = next;
    }
    return ways[target];
}
```

**5. Result check.** The answer is 7. Types are the outer loop, so each set of questions is counted once, not once per order. The cost is O(types × target × count).

## Part 7: Checklist

**Setup**

- [ ] The items, the capacity, and whether items repeat are named.
- [ ] "At most" starts every cell at the empty value; "exactly" starts only `dp[0]`.
- [ ] Signs or two piles are rewritten as a subset sum.

**Key piece**

- [ ] You know what a cell holds and how skip and take combine.
- [ ] An amount that must reach at least P is capped at P.

**Picture**

- [ ] You can fill the row by hand, item by item.

**Template**

- [ ] 0/1 runs the capacity down; unbounded runs it up.
- [ ] Items outside counts combinations; capacities outside counts orders.
- [ ] Groups and limited copies build a fresh row.

**Result check**

- [ ] An unreachable capacity returns what the problem asks, and impossible cells are never added to.

## Part 8: Self-test

<details>
<summary>1. Why does one number per capacity replace trying every subset?</summary>

What's possible next depends only on how much capacity is used, not on which items used it. So the best result for each capacity is all that needs remembering.
</details>

<details>
<summary>2. Why does the capacity loop run down for 0/1?</summary>

Going down, `dp[c − w]` hasn't been updated for the current item yet, so it doesn't include it. The item is used at most once.
</details>

<details>
<summary>3. How do you count combinations and not orders?</summary>

Put the items in the outer loop and the capacities inside. Each set is then built in one order: the order the items are listed.
</details>

<details>
<summary>4. How does "exactly c" change the starting row?</summary>

Only `dp[0]` starts reachable; every other cell starts as impossible. Then every value comes from a pick that sums to exactly its capacity.
</details>

<details>
<summary>5. When do you need a fresh row per item instead of updating one row?</summary>

When every group must contribute exactly one item, or an item has a limited number of copies. In-place updates would let a group be skipped or an item be reused too often.
</details>

<details>
<summary>6. Choose from 15 items with a weight limit of 10⁹. Knapsack?</summary>

No: a capacity of 10⁹ is too large to index. With only 15 items, try all 2¹⁵ subsets.
</details>

<details>
<summary>7. A profit must reach at least 5. Why does the profit index need only 6 slots?</summary>

Every profit past 5 is as good as 5, so adding with `min(5, p + gain)` folds them into the last slot.
</details>

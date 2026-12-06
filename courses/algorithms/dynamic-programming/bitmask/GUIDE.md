# Dynamic Programming: Bitmask

## The whole idea

```
n = 3 items: 0, 1, 2

mask   items
000    none
001    0
010    1
011    0, 1
100    2
101    0, 2
110    1, 2
111    0, 1, 2
```

When the answer depends on *which* items have been used, not just how many, the state is a set. With n up to about 20, a set fits in an integer's bits: bit k is 1 when item k is used. `dp[mask]` is the answer for the set of items in `mask`. Adding item k to a set gives `mask | (1 << k)`, a larger number, so filling the masks from 0 upward means every smaller set is done first. There are 2ⁿ masks, so this works only for small n.

**What does a mask stand for, and what does adding one more item cost?**

| Word | Meaning |
| --- | --- |
| Mask | An integer whose bits mark a set of items |
| Bit k | Item k: `mask >> k & 1` is 1 when it's in the set |
| Add k | `mask \| (1 << k)` |
| Full mask | `(1 << n) − 1`: every item used |
| Popcount | The number of items in the set, `__builtin_popcount(mask)` |

## Part 1: Intuition

### Seating guests one at a time

You seat n guests in n chairs, one chair at a time, left to right. The next chair depends only on how many chairs are already taken, and which guests are still standing. The order the seated guests arrived in doesn't matter for what comes next. So for each set of seated guests, one number is enough: the best, or the number of ways, to seat exactly that set in the first chairs. That's 2ⁿ sets instead of n! orders.

### What made it work

The brute force tries every order of the n items: n!. Orders that use the same set of items have the same future, so each is worked out again for nothing.

1. **The set is everything the future needs.** Which items are left decides every remaining choice. How they were used, in which order, doesn't.
2. **2ⁿ is much smaller than n!.** For n = 15, 2ⁿ is about 33,000, while n! is over a trillion.

## Part 2: The template and the routine

### The template

```cpp
vector<long long> dp(1 << n, /* impossible */);
dp[0] = /* the answer for the empty set */;
for (int mask = 0; mask < (1 << n); mask++) {
    if (/* dp[mask] is impossible */) continue;
    for (int k = 0; k < n; k++)
        if (!(mask >> k & 1))
            dp[mask | 1 << k] = /* best of itself and dp[mask] plus the cost of adding k */;
}
return dp[(1 << n) - 1];
```

When the loop reaches a mask, `dp[mask]` is final: every mask that leads into it is smaller and was handled earlier.

### The routine

1. **Setup.** Decide what the bits stand for, and what else the state needs, like the last item. Fill `dp[0]`.
2. **Key piece.** What adding item k to `mask` costs or allows. This is where all the thinking goes.
3. **Picture.** A table of masks, written as sets, with their values.
4. **Template.** Masks from 0 up; from each reachable mask, add each unused item.
5. **Result check.** Read the full mask, or the best over the masks that count.

Before any code, fill in one sentence:

```cpp
// A mask is the set of ___ used, adding item k means ___, and the answer is ___.
```

### One run

[Beautiful Arrangement, LeetCode 526](https://leetcode.com/problems/beautiful-arrangement/). Count the orderings of 1 to n where, at every 1-indexed position i, the number there divides i or i divides it.
`n = 3`

1. **Setup.** Bit k is the number k + 1. `dp[mask]` is the number of ways to fill the first `popcount(mask)` positions with exactly the numbers in `mask`. `dp[0] = 1`: one way to place nothing.
2. **Key piece.** The next position is `popcount(mask) + 1`. Number k + 1 can go there if one divides the other.
3. **Picture.**

   | mask | numbers placed | dp |
   | --- | --- | --- |
   | 000 | none | 1 |
   | 001 | 1 | 1 |
   | 010 | 2 | 1 |
   | 011 | 1, 2 | 2 |
   | 100 | 3 | 1 |
   | 101 | 1, 3 | 1 |
   | 110 | 2, 3 | 1 |
   | 111 | 1, 2, 3 | 3 |

   `011` is 2 because both 1 2 and 2 1 fit positions 1 and 2. `101` is 1 because 3 can't be at position 2, so only 3 1 fits.
4. **Template.** Each mask pushes to larger masks, so they're all filled in time.
5. **Result check.** The answer is `dp[111] = 3`: 1 2 3, 2 1 3, and 3 2 1.

> A mask is the set of numbers placed, adding number k + 1 means placing it at position popcount + 1, and the answer is dp at the full mask.

```cpp
int countArrangement(int n) {
    vector<int> dp(1 << n, 0);
    dp[0] = 1;
    for (int mask = 0; mask < (1 << n); mask++) {
        if (!dp[mask]) continue;
        int pos = __builtin_popcount(mask) + 1;
        for (int k = 0; k < n; k++)
            if (!(mask >> k & 1) && ((k + 1) % pos == 0 || pos % (k + 1) == 0))
                dp[mask | 1 << k] += dp[mask];
    }
    return dp[(1 << n) - 1];
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### The position is the popcount

When items are placed in order, one per position, the next position is the number already placed. It doesn't need its own index.

#### Add the last item when the next cost depends on it

If adding item k costs something that depends on the item placed just before, like the distance from the last city, the set isn't enough. The state is `dp[mask][last]`: n × 2ⁿ states (Example A).

#### Put the mask on the smaller side

When matching two groups, like 10 people and 40 hats, the mask goes over the smaller group, and the larger one is looped over in order. 2¹⁰ masks with 40 steps is small; 2⁴⁰ isn't (Example B).

### Step 2: Key piece

This is where all the thinking goes.

#### Push or pull

| Style | Each mask | Needs |
| --- | --- | --- |
| Push | adds each unused item, updating the larger mask | `dp[mask]` final before it's read |
| Pull | removes each used item, reading the smaller mask | the smaller masks final first |

Both work with masks in increasing order, because adding a bit always makes a larger number. Push is easier to write when the cost of a step depends on the current set.

#### Bit operations you need

| Operation | Code |
| --- | --- |
| Is item k in the set? | `mask >> k & 1` |
| Add item k | `mask \| (1 << k)` |
| Remove item k | `mask & ~(1 << k)`, or `mask ^ (1 << k)` if it's in |
| Every subset of `mask` | `for (int s = mask; s > 0; s = (s - 1) & mask)` |
| Do two sets share an item? | `a & b` |

#### Filling buckets one at a time

To split items into buckets of a fixed size, add items in mask order and fill one bucket before starting the next. The current bucket's fill is `sum(mask) % size`, the same however the mask was reached, so `dp[mask]` only has to record whether the mask can be reached without overfilling a bucket. Adding item k is allowed when the fill plus its weight is at most the size.

Weights `{1, 2, 3}`, two buckets of size 3:

| mask | items | fill |
| --- | --- | --- |
| 000 | none | 0 |
| 001 | 1 | 1 |
| 011 | 1, 2 | 0: the first bucket is full |
| 111 | 1, 2, 3 | 0: the second bucket is full |

When the number of buckets is the question, as in packing tasks into the fewest sessions, store a pair: buckets started and the fill of the last one. Keep the smaller pair, comparing buckets first.

#### Splitting a set into groups: loop over submasks

When each group can be any subset, like jobs split among workers, try every submask s of `mask` as the last group: combine the best for `mask ^ s` with the cost of s. Precompute every subset's cost first, building each from the subset without its lowest item:

```cpp
vector<int> subsetSums(vector<int>& w) {
    int n = w.size();
    vector<int> sum(1 << n, 0);
    for (int mask = 1; mask < (1 << n); mask++) {
        int low = __builtin_ctz(mask);               // index of the lowest set bit
        sum[mask] = sum[mask & (mask - 1)] + w[low];
    }
    return sum;
}
```

Over all masks, the submasks add up to 3ⁿ steps: each item is outside the mask, in the mask but not in s, or in s. That's about 500,000 for n = 12.

#### Two-player games: a position wins if some move reaches a losing one

`dp[mask]` is whether the player about to move wins, with the items in `mask` already used. A position is a win if some move leads to a position that's a loss for the other player, and a loss if every move leads to a win, or there's no move. Moves only add bits, so fill from the full mask down to 0.

Two coins; a move takes one coin; whoever takes the last coin wins.

| mask | moves to | dp |
| --- | --- | --- |
| 11 | none | loss |
| 01 | 11, a loss | win |
| 10 | 11, a loss | win |
| 00 | 01 and 10, both wins | loss |

### Step 3: Picture

List the masks as sets, not numbers, with their values. A small n, like 3, has 8 rows and shows every transition.

### Step 4: Template

#### Skip unreachable masks

Many masks are never reached. Checking `dp[mask]` first skips them, and avoids adding to an impossible value.

#### Grid rows as masks

When each row of a small-width grid is a choice of cells, a row's choice is a mask, and the state is the previous row's mask. Two masks conflict when `a & b`, or shifted by one, `a & (b << 1)` (Example C).

### Step 5: Result check

#### The full mask, or any mask

If every item must be used, the answer is `dp[(1 << n) − 1]`. If not, it's the best over all masks, or over masks with `[last]`, the best over every last item.

#### Check n before choosing this

2ⁿ × n for n = 20 is about 2 × 10⁷: fine. n = 25 is too much. A larger n means the problem wants a different idea.

## Part 4: Cost and how to say it

#### Cost = masks × items per step

O(2ⁿ × n) for the basic template, O(2ⁿ × n²) with `[last]`. Space is O(2ⁿ), or O(2ⁿ × n).

#### What it's called

| Name | Shape |
| --- | --- |
| Bitmask DP | `dp[mask]` |
| Held-Karp, the traveling salesman DP | `dp[mask][last]` |
| Broken profile DP | grid rows as masks |

#### In two sentences

> When the future depends on which items are used, `dp[mask]` stores one answer per set, with the set held in an integer's bits. Adding an item makes the mask larger, so filling masks in increasing order works, at a cost of O(2ⁿ × n), which fits n up to about 20.

## Part 5: Recognizing it

| What you see in the problem | It's bitmask DP |
| --- | --- |
| n ≤ 20, or ≤ 16 | 2ⁿ states fit |
| Assign each of n things to one of n others | the mask is the things assigned |
| Orderings with a rule between neighbors | `[mask][last]` |
| Visit every node, as cheaply as possible | `[mask][last]`, or BFS over (node, mask) |
| A grid only a few columns wide | rows as masks |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| List every set or ordering | [Backtracking](../../backtracking/GUIDE.md) |
| Only the total weight matters, not which items | [DP: knapsack](../knapsack/GUIDE.md) |
| n in the thousands | some other DP: the set can't be the state |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Shortest Path Visiting All Nodes | The current node joins the mask |
| B. Number of Ways to Wear Different Hats to Each Other | The mask on the smaller side |
| C. Maximum Students Taking Exam | Grid rows as masks |

### Example A: Shortest Path Visiting All Nodes

[LeetCode 847](https://leetcode.com/problems/shortest-path-visiting-all-nodes/). Return the length of the shortest walk that visits every node of a connected undirected graph. It can start and end anywhere and reuse edges.
`graph = {{1, 2, 3}, {0}, {0}, {0}}`

**1. Setup.** Which nodes are visited isn't enough: the next step depends on where you are. A state is (node, mask). Every node can start, so every `(i, 1 << i)` is a source at distance 0.

**2. Key piece.** Walking from u to a neighbor v gives `(v, mask | 1 << v)`, at one more step. Every step costs 1, so the fewest steps come from BFS over these states, not a table filled in mask order: walking back to a node already visited doesn't make the mask larger. A queue hands out states in order of steps, and marking each state when it's pushed means the first full mask to come out is the fewest steps.

**3. Picture.** The graph is a star with center 0.

| steps | a state reached first at that distance |
| --- | --- |
| 0 | (1, {1}) |
| 1 | (0, {0, 1}) |
| 2 | (2, {0, 1, 2}) |
| 3 | (0, {0, 1, 2}) |
| 4 | (3, {0, 1, 2, 3}) |

The walk is 1 0 2 0 3: four steps.

> A mask is the set of nodes visited, adding node v means walking to it from the current node, and the answer is the first full mask reached.

**4. Template.**

```cpp
int shortestPathLength(vector<vector<int>>& graph) {
    int n = graph.size(), full = (1 << n) - 1;
    vector<vector<int>> dist(n, vector<int>(1 << n, -1));
    queue<pair<int, int>> q;
    for (int i = 0; i < n; i++) { dist[i][1 << i] = 0; q.push({i, 1 << i}); }
    while (!q.empty()) {
        auto [u, mask] = q.front(); q.pop();
        if (mask == full) return dist[u][mask];
        for (int v : graph[u]) {
            int next = mask | 1 << v;
            if (dist[v][next] == -1) { dist[v][next] = dist[u][mask] + 1; q.push({v, next}); }
        }
    }
    return 0;
}
```

**5. Result check.** The answer is 4. With one node, the start is already the full mask, and the answer is 0. There are n × 2ⁿ states, each looking at its edges: O(2ⁿ × n²) for n ≤ 12.

### Example B: Number of Ways to Wear Different Hats to Each Other

[LeetCode 1434](https://leetcode.com/problems/number-of-ways-to-wear-different-hats-to-each-other/). There are n ≤ 10 people and 40 hat types. `hats[i]` lists the hats person i likes. Count the ways for every person to wear a hat they like, with no two people in the same hat, mod 10⁹ + 7.
`hats = {{3, 4}, {4, 5}, {5}}`

**1. Setup.** A mask over 40 hats is too large; a mask over 10 people isn't. `dp[mask]` is the number of ways to give hats, from the hats considered so far, to exactly the people in `mask`. `dp[0] = 1`. Then the hats are handled one at a time, like knapsack items.

**2. Key piece.** Hat h either goes to nobody, or to one person p in `mask` who likes it: `dp[mask] += dp[mask without p]`. Running masks from high to low uses each hat at most once: when `dp[mask]` reads `dp[mask without p]`, that smaller mask hasn't been updated for this hat yet, so it can't already include it.

**3. Picture.** People are 0, 1, 2. Only hats 3, 4, 5 matter.

| after hat | {0} | {1} | {2} | {0, 1} | {0, 2} | {1, 2} | {0, 1, 2} |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| 4 | 2 | 1 | 0 | 1 | 0 | 0 | 0 |
| 5 | 2 | 2 | 1 | 3 | 2 | 1 | 1 |

The one way: person 0 wears 3, person 1 wears 4, person 2 wears 5.

> A mask is the set of people with hats, adding person p means giving them the current hat, and the answer is dp at the full mask.

**4. Template.**

```cpp
int numberWays(vector<vector<int>>& hats) {
    const int MOD = 1e9 + 7;
    int n = hats.size();
    vector<vector<int>> likedBy(41);
    for (int p = 0; p < n; p++)
        for (int h : hats[p]) likedBy[h].push_back(p);
    vector<long long> dp(1 << n, 0);
    dp[0] = 1;
    for (int h = 1; h <= 40; h++)
        for (int mask = (1 << n) - 1; mask > 0; mask--)
            for (int p : likedBy[h])
                if (mask >> p & 1) dp[mask] = (dp[mask] + dp[mask ^ (1 << p)]) % MOD;
    return dp[(1 << n) - 1];
}
```

**5. Result check.** The answer is 1. The cost is 40 × 2¹⁰ × 10, about 400,000 steps.

### Example C: Maximum Students Taking Exam

[LeetCode 1349](https://leetcode.com/problems/maximum-students-taking-exam/). In a classroom of `seats`, `'.'` is a good seat and `'#'` is broken. A student can see the answers of anyone directly left, right, upper-left, or upper-right. Seat the most students so that nobody can cheat. The room is at most 8 wide.
`seats = {{'#', '.', '#', '#', '.', '#'}, {'.', '#', '#', '#', '#', '.'}, {'#', '.', '#', '#', '.', '#'}}`

**1. Setup.** A row's seating is a mask of at most 8 bits. `best[r][mask]` is the most students in rows 0 to r with row r seated as `mask`. Only the previous row affects the next, so the state is the row and its mask.

**2. Key piece.** A mask is allowed in a row if it uses only good seats, `mask & ~open` is 0, and no two students sit side by side, `mask & (mask << 1)` is 0. It can follow the previous row's mask p if no one is diagonal to anyone: `mask & (p << 1)` and `mask & (p >> 1)` are both 0.

**3. Picture.** Good seats are at columns 1 and 4 in rows 0 and 2, and 0 and 5 in row 1.

| row | best mask | best total |
| --- | --- | --- |
| 0 | {1, 4} | 2 |
| 1 | {} | 2 |
| 2 | {1, 4} | 4 |

In row 1, a student at column 0 can see row 0's column 1, and one at column 5 can see column 4. Every student in row 1 costs one in row 0, so every choice for row 1 totals 2.

> A mask is the set of seats taken in a row, adding a row means checking it against the row above, and the answer is the best mask of the last row.

**4. Template.**

```cpp
int maxStudents(vector<vector<char>>& seats) {
    int R = seats.size(), C = seats[0].size();
    vector<int> prev(1 << C, -1);                    // -1: impossible
    prev[0] = 0;                                     // an empty row before row 0
    for (int r = 0; r < R; r++) {
        int open = 0;
        for (int c = 0; c < C; c++) if (seats[r][c] == '.') open |= 1 << c;
        vector<int> cur(1 << C, -1);
        for (int mask = 0; mask < (1 << C); mask++) {
            if ((mask & ~open) || (mask & (mask << 1))) continue;
            for (int p = 0; p < (1 << C); p++) {
                if (prev[p] == -1 || (mask & (p << 1)) || (mask & (p >> 1))) continue;
                cur[mask] = max(cur[mask], prev[p] + __builtin_popcount(mask));
            }
        }
        prev = cur;
    }
    return *max_element(prev.begin(), prev.end());
}
```

**5. Result check.** The answer is 4. The empty row before row 0 lets the first row follow anything. The cost is R × 2^C × 2^C: for 8 columns and 8 rows, about 500,000 steps.

## Part 7: Checklist

**Setup**

- [ ] You know what each bit stands for, and n is small enough.
- [ ] The state includes the last item when the next cost depends on it.
- [ ] The mask is over the smaller group.

**Key piece**

- [ ] You know what adding item k to a mask costs or allows.
- [ ] Fixed-size buckets are filled one at a time, with the fill read from the mask's sum.
- [ ] Splitting into groups loops over submasks, with every subset's cost computed first.
- [ ] Games fill from the full mask down, and a position wins if some move reaches a loss.

**Picture**

- [ ] You can list small masks as sets with their values.

**Template**

- [ ] Masks go in increasing order, or decreasing when items are added one at a time like knapsack.
- [ ] Unreachable masks are skipped.

**Result check**

- [ ] The answer is the full mask, or the best over the masks that count.

## Part 8: Self-test

<details>
<summary>1. Why can masks be filled in increasing numeric order?</summary>

Adding an item sets a bit, which always makes the number larger. Every mask a transition reads is smaller and already done.
</details>

<details>
<summary>2. When does the state need the last item as well as the mask?</summary>

When the cost of adding the next item depends on the one placed just before it, like the distance from the current city.
</details>

<details>
<summary>3. How large can n be?</summary>

About 20: 2²⁰ × 20 is around 2 × 10⁷ steps. Larger n needs a different state.
</details>

<details>
<summary>4. With 10 people and 40 hats, which side gets the mask?</summary>

The people: 2¹⁰ masks, with the 40 hats looped over in order.
</details>

<details>
<summary>5. How do you check two masks for a shared item?</summary>

`a & b` is nonzero exactly when they share a bit.
</details>

<details>
<summary>6. Pick a subset of 40 items with the most value under a weight limit of 1,000. Bitmask DP?</summary>

No: 2⁴⁰ masks. Only the total weight matters, not which items were used, so knapsack does it in O(40 × 1,000).
</details>

<details>
<summary>7. Why can bucket filling store just one value per mask?</summary>

The current bucket's fill is the mask's sum mod the bucket size, the same however the mask was reached. Only whether the mask can be reached needs storing.
</details>

<details>
<summary>8. Why does looping over every submask of every mask cost 3ⁿ?</summary>

Each item is outside the mask, in the mask but not the submask, or in the submask: three choices per item.
</details>

<details>
<summary>9. In a game over masks, when is a position a loss?</summary>

When every move leads to a win for the other player, or there's no move at all.
</details>

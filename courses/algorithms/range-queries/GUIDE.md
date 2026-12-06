# Range Queries

## The whole idea

```
a:         3     1       4     1       5
slot:      1     2       3     4       5
t covers:  a0    a0..a1  a2    a0..a3  a4
t:         3     4       4     9       5
```

Prefix sums answer "what's the sum from l to r?" in O(1), but one change to the array means rebuilding them in O(n). A Fenwick tree, also called a binary indexed tree, does both in O(log n). Each slot `t[i]` holds the sum of a block of the array ending at position i, and the block's length is the lowest set bit of i. A prefix sum adds up O(log n) blocks, stepping down by `i & -i`. An update changes the O(log n) blocks that cover its position, stepping up by `i & -i`.

**What is the tree indexed by, and what does each position hold?**

| Word | Meaning |
| --- | --- |
| Fenwick tree, BIT | An array `t` where `t[i]` holds the sum of a block ending at i |
| Lowest set bit | `i & -i`: for 6 (110 in binary), it's 2 |
| Point update | Add a value to one position |
| Prefix query | The sum of positions 0 to i |
| Range query | The sum of positions l to r: `prefix(r) − prefix(l − 1)` |
| Rank | A value's position in sorted order, used to index by value |

## Part 1: Intuition

### Receipts filed by powers of two

A shop files its daily receipts in folders. Some folders hold one day, some two, some four, some eight, and each folder ends on a day whose number says how big it is. To total days 1 to 13, you grab the folders for days 13 (one day), 12 (four days, 9 to 12), and 8 (eight days, 1 to 8): three folders, not thirteen receipts. When a receipt on day 5 is corrected, you fix the folders that contain day 5: 5, 6, and 8. Each step either way skips by the folder's size, so either job touches only about log n folders.

### What made it work

Prefix sums answer each range in O(1), but one change means rebuilding them in O(n). The rebuild redoes work for blocks the change never touched.

1. **Every prefix splits into at most log n blocks.** Removing the lowest set bit of i, again and again, reaches 0 in at most log n steps, and each step jumps over one block.
2. **Each position is in at most log n blocks.** Adding the lowest set bit moves to the next block that covers the same position, and it reaches the end in at most log n steps.

## Part 2: The template and the routine

### The template

```cpp
struct BIT {
    vector<long long> t;
    BIT(int n) : t(n + 1, 0) {}
    void add(int i, long long d) {                   // a[i] += d
        for (i++; i < (int)t.size(); i += i & -i) t[i] += d;
    }
    long long prefix(int i) {                        // a[0] + ... + a[i]; 0 when i = -1
        long long s = 0;
        for (i++; i > 0; i -= i & -i) s += t[i];
        return s;
    }
    long long range(int l, int r) { return prefix(r) - prefix(l - 1); }
};
```

The interface uses 0-based positions. Inside, positions start at 1, because `0 & -0` is 0 and the loops would never move.

Every slot `t[i]` holds the sum of exactly the `i & -i` positions ending at i. `add` updates every slot whose block covers the position, so that stays true after every change.

### The routine

1. **Setup.** Decide what the tree is indexed by: positions, or values mapped to ranks.
2. **Key piece.** What each position holds, and the sum each question becomes. This is where all the thinking goes.
3. **Picture.** The array of what each position holds, before and after each update.
4. **Template.** `add` for each change, `range` or `prefix` for each question.
5. **Result check.** Turn the sum into the answer: a count, a difference from the total, or a value.

Before any code, fill in one sentence:

```cpp
// The tree is indexed by ___, position i holds ___, and each question is the sum over ___.
```

### One run

`a = {3, 1, 4, 1, 5}`. Add 2 to `a[2]`, then find the sum of `a[1..3]`.

1. **Setup.** The tree is indexed by position.
2. **Key piece.** Position i holds `a[i]`. The question is `range(1, 3)`.
3. **Picture.** The tree drawn above, then the update and the two prefix queries:

   | call | slots visited | result |
   | --- | --- | --- |
   | `add(2, 2)` | t[3]: 4 → 6, t[4]: 9 → 11 | |
   | `prefix(3)` | t[4] | 11 |
   | `prefix(0)` | t[1] | 3 |

4. **Template.** `add` starts at slot 3 and steps up by `3 & -3 = 1` to slot 4, then by 4 to slot 8, past the end. `prefix(3)` starts at slot 4, which covers all of positions 0 to 3.
5. **Result check.** The sum is 11 − 3 = 8: 1 + 6 + 1.

> The tree is indexed by position, position i holds a[i], and each question is the sum over l to r.

## Part 3: The routine, step by step

### Step 1: Setup

#### Index by value to count

To count how many values seen so far are less than x, use the tree over values: position v holds how many times v has appeared. Adding a value is `add(v, 1)`, and the count below x is `prefix(x − 1)`.

#### Compress values to ranks

Values up to 10⁹ can't be positions. Sort the distinct values; each value's rank, its index in that list, becomes its position. Only the order matters for counting, and ranks keep it (Example B).

#### Build with n adds

Start with zeros and `add` each element: O(n log n), fast enough for any interview.

### Step 2: Key piece

This is where all the thinking goes.

#### What a position can hold

| The question | Position i holds | Question as a sum |
| --- | --- | --- |
| Sum of a range, with changes | `a[i]` | `range(l, r)` |
| How many earlier values are smaller | the count of value i | `prefix(x − 1)` |
| How many positions in a range have a property | 1 if position i has it, else 0 | `range(l, r)` |
| How many items are still left before position i | 1 while the item is still there | `prefix(i − 1)` |

#### Setting a value is adding the difference

`add` changes a position by an amount. To set `a[i] = v`, add `v − a[i]`, and keep your own copy of `a` to know the old value.

#### A property of neighbors changes with the neighbors

If position i holds a flag that depends on `a[i − 1]` and `a[i + 1]`, changing `a[i]` can change three flags. Recompute each one, and add the difference (Example A).

#### Add to a range, read one position

Store the differences instead: adding d to `a[l..r]` is `add(l, d)` and `add(r + 1, −d)`, and `a[i]` is `prefix(i)`.

```cpp
void rangeAdd(BIT& diff, int l, int r, long long d) {
    diff.add(l, d);
    diff.add(r + 1, -d);                             // the tree needs one extra slot for r + 1
}
```

#### Moving an item to the front: leave room before the items

When items keep moving to the front, every position behind them shifts. Instead of shifting, give the tree m empty slots in front, one per move, and place the n items at positions m to m + n − 1. Each move puts its item in the next free slot in front, m − 1, then m − 2, and so on: `add(old, -1)` and `add(new, 1)`. An item's current index is the number of items before it, `prefix(pos - 1)`.

| step | slots 0 to 4 | the moved item's index before the move |
| --- | --- | --- |
| start | . . a b c | |
| move c | . c a b . | 2 |
| move b | b c a . . | 2 |

### Step 3: Picture

Write out the plain array of what each position holds, and update it by hand for each change. The tree only makes the sums fast; the plain array is what the sums are over.

### Step 4: Template

#### Positions inside start at 1

The `i++` at the top of `add` and `prefix` moves to the tree's 1-based slots. Forgetting it makes `add(0, d)` loop forever, since `0 & -0` is 0.

#### A range is two prefixes

`range(l, r) = prefix(r) − prefix(l − 1)`, and `prefix(-1)` is 0, so `l = 0` needs no special case.

### Step 5: Result check

#### Strict or not

"Less than x" is `prefix(x − 1)`; "at most x" is `prefix(x)`. "Greater than x" is the total count minus `prefix(x)`. Check ties against the problem's wording, on an input with a repeated value.

#### Counts can be large

Counting pairs or triples over 10⁵ elements can pass 2³¹: use `long long`.

## Part 4: Cost and how to say it

#### Cost = operations × log n

Each `add` and `prefix` is O(log n). n operations cost O(n log n). Space is O(n). Compressing values adds a sort, O(n log n).

#### What it's called

| Name | Shape |
| --- | --- |
| Fenwick tree, binary indexed tree, BIT | prefix sums with point updates |
| Coordinate compression | values replaced by their ranks |
| Segment tree | the general version, for min, max, and more |

#### In two sentences

> A Fenwick tree stores sums of blocks whose sizes are the lowest set bits of their positions, so any prefix is O(log n) blocks and any position is in O(log n) blocks. That makes both a point update and a range sum O(log n), and indexing by value turns it into a running count of values seen.

## Part 5: Recognizing it

| What you see in the problem | It's range queries |
| --- | --- |
| Range sums mixed with updates | the tree over positions |
| For each element, how many earlier ones are smaller or larger | the tree over values |
| Count pairs or triples by order and value | one count per side |
| Positions that shift as items are removed | 1 per item still there |
| Count positions with a property, with updates | 1 per position that has it |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| No updates | [Prefix sums](../prefix-sums/GUIDE.md), O(1) per question |
| Counting smaller elements after each one, all at once | [Divide and conquer](../divide-and-conquer/GUIDE.md), counting during merge sort |
| The minimum or maximum of a range, with updates | a segment tree |
| Only the k smallest or the median | [Heaps](../heaps/README.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Peaks in Array | A flag per position, updated with its neighbors |
| B. Distribute Elements Into Two Arrays II | Two trees over ranks |

### Example A: Peaks in Array

[LeetCode 3187](https://leetcode.com/problems/peaks-in-array/). A peak is an element greater than both its neighbors. The first and last elements of a subarray are never peaks. Queries `[1, l, r]` ask how many peaks `nums[l..r]` has; queries `[2, i, v]` set `nums[i] = v`.
`nums = {3, 1, 4, 2, 5}`, `queries = {{2, 3, 4}, {1, 0, 4}}`

**1. Setup.** The tree is indexed by position.

**2. Key piece.** Position i holds 1 if `nums[i]` is a peak in the whole array, else 0. A peak count for `[l, r]` excludes the ends, so it's `range(l + 1, r − 1)`. Setting `nums[i]` can change the flags at i − 1, i, and i + 1.

**3. Picture.**

| step | nums | flags |
| --- | --- | --- |
| start | 3 1 4 2 5 | 0 0 1 0 0 |
| set nums[3] = 4 | 3 1 4 4 5 | 0 0 0 0 0 |
| count in [0, 4] | | flags 1 to 3: 0 |

The 4 at index 2 stops being a peak once its right neighbor is also 4.

> The tree is indexed by position, position i holds 1 if nums[i] is a peak, and each question is the sum over l + 1 to r − 1.

**4. Template.** `BIT` is the template from Part 2.

```cpp
vector<int> countOfPeaks(vector<int>& nums, vector<vector<int>>& queries) {
    int n = nums.size();
    auto isPeak = [&](int i) { return i > 0 && i < n - 1 && nums[i] > nums[i - 1] && nums[i] > nums[i + 1]; };
    BIT bit(n);
    vector<int> flag(n);
    for (int i = 0; i < n; i++) { flag[i] = isPeak(i); bit.add(i, flag[i]); }
    vector<int> ans;
    for (auto& q : queries) {
        if (q[0] == 1) {
            int l = q[1], r = q[2];
            ans.push_back(r - l < 2 ? 0 : (int)bit.range(l + 1, r - 1));
        } else {
            nums[q[1]] = q[2];
            for (int i = q[1] - 1; i <= q[1] + 1; i++) {
                if (i < 0 || i >= n) continue;
                int now = isPeak(i);
                bit.add(i, now - flag[i]);               // add the difference
                flag[i] = now;
            }
        }
    }
    return ans;
}
```

**5. Result check.** The answer is `{0}`. A range shorter than 3 has no inside, so it returns 0 before `range` is asked for an empty span. Each query is O(log n).

### Example B: Distribute Elements Into Two Arrays II

[LeetCode 3072](https://leetcode.com/problems/distribute-elements-into-two-arrays-ii/). Put `nums[0]` in `arr1` and `nums[1]` in `arr2`. Each later x goes to the array with more elements greater than x; on a tie, to the shorter array; on another tie, to `arr1`. Return `arr1` followed by `arr2`.
`nums = {5, 14, 3, 1, 2}`

**1. Setup.** "How many elements in this array are greater than x" is a count by value, so each array gets a tree over values. Values reach 10⁹, so compress them to ranks: 1, 2, 3, 5, 14 become 0 to 4.

**2. Key piece.** Position v holds how many times the value with rank v is in that array. Greater than x is `size − prefix(rank(x))`.

**3. Picture.**

| x | greater in arr1 | greater in arr2 | goes to | arr1 | arr2 |
| --- | --- | --- | --- | --- | --- |
| 5 | | | arr1 | 5 | |
| 14 | | | arr2 | 5 | 14 |
| 3 | 1 | 1 | arr1, on length | 5 3 | 14 |
| 1 | 2 | 1 | arr1 | 5 3 1 | 14 |
| 2 | 2 | 1 | arr1 | 5 3 1 2 | 14 |

> Each tree is indexed by rank, position v holds how many copies of that value one array has, and each question is the array's size minus the prefix through x.

**4. Template.**

```cpp
vector<int> resultArray(vector<int>& nums) {
    vector<int> sorted = nums;
    sort(sorted.begin(), sorted.end());
    sorted.erase(unique(sorted.begin(), sorted.end()), sorted.end());
    int m = sorted.size();
    auto rank = [&](int x) { return int(lower_bound(sorted.begin(), sorted.end(), x) - sorted.begin()); };
    BIT t1(m), t2(m);
    vector<int> arr1 = {nums[0]}, arr2 = {nums[1]};
    t1.add(rank(nums[0]), 1); t2.add(rank(nums[1]), 1);
    for (int i = 2; i < (int)nums.size(); i++) {
        int r = rank(nums[i]);
        long long g1 = arr1.size() - t1.prefix(r), g2 = arr2.size() - t2.prefix(r);
        if (g1 > g2 || (g1 == g2 && arr1.size() <= arr2.size())) { arr1.push_back(nums[i]); t1.add(r, 1); }
        else { arr2.push_back(nums[i]); t2.add(r, 1); }
    }
    arr1.insert(arr1.end(), arr2.begin(), arr2.end());
    return arr1;
}
```

**5. Result check.** The answer is `{5, 3, 1, 2, 14}`. "Greater than" must not count copies of x itself, which is why it subtracts `prefix(r)`, through x's own rank. With `nums = {3, 3, 3, 3}`, nothing is greater, so the lengths decide each time, and the answer is `{3, 3, 3, 3}`. Binary search for the first value at least x finds each rank in O(log n).

## Part 7: Checklist

**Setup**

- [ ] The tree is indexed by position, or by value through ranks.
- [ ] Large values are compressed.

**Key piece**

- [ ] You know what each position holds and which sum each question is.
- [ ] Setting a value adds the difference.
- [ ] Neighbor-dependent flags are recomputed around each change.
- [ ] Items that move to the front get free slots reserved before them.

**Picture**

- [ ] You can write the plain array the tree sums over, before and after each change.

**Template**

- [ ] Internal slots start at 1.
- [ ] A range is `prefix(r) − prefix(l − 1)`.

**Result check**

- [ ] "Less than," "at most," and "greater than" use the right prefix.
- [ ] Large counts use `long long`.

## Part 8: Self-test

<details>
<summary>1. What does t[i] hold?</summary>

The sum of the block of positions ending at i whose length is `i & -i`, the lowest set bit of i.
</details>

<details>
<summary>2. Why do both operations take O(log n)?</summary>

A prefix query removes the lowest set bit each step, and an update adds it. Either way, i passes through at most log n values.
</details>

<details>
<summary>3. How do you count the earlier values smaller than x?</summary>

Index a tree by value. Before adding x, ask `prefix(rank(x) − 1)`; then `add(rank(x), 1)`.
</details>

<details>
<summary>4. How do you set a[i] to v?</summary>

Add `v − a[i]`, using your own copy of the array for the old value, and update the copy.
</details>

<details>
<summary>5. When are prefix sums enough?</summary>

When the array never changes. They answer each range in O(1).
</details>

<details>
<summary>6. The minimum of a range, with updates. Fenwick tree?</summary>

Not a plain one. A sum can be undone by subtracting, so a range is two prefixes; a minimum can't. Use a segment tree, or a sparse table if nothing changes.
</details>

<details>
<summary>7. Items keep moving to the front. Why give the tree empty slots before the items?</summary>

Each move takes the next free slot in front, so no other item's position changes. An item's index is the number of items before its slot.
</details>

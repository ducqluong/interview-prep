# Cyclic Sort: Every Value Has a Seat

## The whole idea

```
seat (index):   0   1   2   3   4
belongs there:  1   2   3   4   5

before:         3   5   2   3   1
after:          1   2   3   3   5
                            ^
                            seat 3 should hold 4: 4 is missing, and 3 is extra
```

When the values come from a known range like 1 to n, each value has a seat: value `v` belongs at index `v − 1`. Swap every value into its seat. Afterwards, any seat holding the wrong value tells you exactly what's missing and what's extra, with no extra memory.

**Where does each value belong?**

| Word | Meaning |
| --- | --- |
| Seat | The index a value belongs at: `v − 1` for values 1 to n |
| Seated | A value sitting in its own seat |
| Misplaced | A seat holding the wrong value after sorting |
| Cycle | A loop of values where each one sits in the next one's seat |

## Part 1: Intuition

### Assigned seats

A theater has seats numbered 1 to n, and everyone's ticket has a seat number. People sat down randomly. The usher walks to the first seat and asks, "Is this your seat?" If not, that person swaps with whoever is in their real seat. The usher keeps asking the same seat until its rightful owner arrives, then moves on.

Every swap sends someone to their own seat for good, so there are at most n swaps. At the end, an empty or wrongly filled seat shows exactly who was missing or counted twice.

### What made it work

The brute force sorts, O(n log n), or keeps a hash set, O(n) extra space. Both ignore that each value already says where it belongs.

1. **The value tells you the position.** No searching: value `v` goes straight to index `v − 1`.
2. **Every swap seats one value permanently.** A seated value is never moved again, so there are at most n swaps, and the whole sort is O(n), even with a `while` loop.

## Part 2: The template and the routine

### The template

```cpp
int i = 0;
while (i < n) {
    int seat = nums[i] - 1;                       // where nums[i] belongs
    if (seat >= 0 && seat < n && nums[seat] != nums[i])
        swap(nums[i], nums[seat]);                // send it home; check the new nums[i]
    else
        i++;                                      // seated, a duplicate, or no seat at all
}
// afterwards: a seat i with nums[i] != i + 1 is misplaced
```

Throughout the loop, every index before i is settled: it holds its own value, or a value that can't be seated. Each swap seats one value for good.

### The routine

1. **Setup.** What range do the values come from, and which values have no seat?
2. **Key piece.** The seat of each value.
3. **Picture.** Draw each value's arrow to its seat. The arrows form cycles.
4. **Template.** Swap until each seat is settled, then scan.
5. **Result check.** What does a misplaced seat mean: a missing value, an extra value, or both?

Before any code, fill in one sentence:

```cpp
// Value v belongs at index ___; a misplaced index means ___.
```

### One run

Seat the values in `nums = {3, 5, 2, 3, 1}`, which come from 1 to 5.

1. **Setup.** Values 1 to 5, five seats.
2. **Key piece.** Value `v` belongs at index `v − 1`.
3. **Picture.** 3 → seat 2, 5 → seat 4, 2 → seat 1, 1 → seat 0. The second 3 has no free seat.
4. **Template.**

   | i | nums[i] | its seat | nums at that seat | Action | array after |
   | --- | --- | --- | --- | --- | --- |
   | 0 | 3 | 2 | 2 | swap | 2 5 3 3 1 |
   | 0 | 2 | 1 | 5 | swap | 5 2 3 3 1 |
   | 0 | 5 | 4 | 1 | swap | 1 2 3 3 5 |
   | 0 | 1 | 0 | 1 | seated: i++ | |
   | 1–2 | | | | seated: i++ | |
   | 3 | 3 | 2 | 3 | a duplicate: i++ | |
   | 4 | 5 | 4 | 5 | seated: i++ | 1 2 3 3 5 |

5. **Result check.** Seat 3 holds 3 instead of 4, so 4 is missing and 3 appears twice.

> Value v belongs at index `v − 1`; a misplaced index i means `i + 1` is missing and `nums[i]` is extra.

## Part 3: The routine, step by step

### Step 1: Setup

#### It only works for a known range

The values must come from a range the array's positions can hold, usually 1 to n or 0 to n − 1. For arbitrary values, use [hashing](../hashing/GUIDE.md) instead.

#### Values without a seat stay put

Zeros, negatives, and values above n have no seat. The `seat >= 0 && seat < n` check skips them, and they end up in whatever seats are left over.

### Step 2: Key piece

This is where all the thinking goes.

#### The seat is a formula

| Values | Seat of v |
| --- | --- |
| 1 to n | `v − 1` |
| 0 to n − 1 | `v` |
| Given explicitly, like a target index per element | that index |

#### Duplicates: stop when the seat already holds the same value

Without the `nums[seat] != nums[i]` check, a duplicate swaps with its own copy forever. On `{1, 1}`, the second 1's seat is index 0, which already holds a 1. Swapping them changes nothing, and the loop never ends. The check sends `i` forward instead.

### Step 3: Picture

Draw an arrow from each position to the seat of the value sitting there. In a permutation, the arrows form cycles:

```
index:  0   1   2   3   4
value:  2   3   4   1   5          0 → 1 → 2 → 3 → 0, and 4 → 4
```

Each swap seats one value and shortens its cycle by one. A cycle of length L takes L − 1 swaps, so sorting a permutation takes n minus the number of cycles (Example C).

### Step 4: Template

#### Use `while`, not `for`

After a swap, a new value sits at index `i`, and it might also be out of place. So `i` only moves forward when its seat is settled. A `for` loop would skip the new value.

#### Then scan for misplaced seats

```cpp
for (int i = 0; i < n; i++)
    if (nums[i] != i + 1) { /* i + 1 is missing; nums[i] is extra or has no seat */ }
```

### Step 5: Result check

#### Read what a misplaced seat means

| The problem asks | A misplaced seat i means |
| --- | --- |
| Which values are missing? | `i + 1` |
| Which values repeat? | `nums[i]`, sitting in someone else's seat |
| The smallest missing positive | the first misplaced `i + 1`, or n + 1 if every seat is right |

#### The input is changed

The sort rearranges the array. If the problem says not to modify the input, use a different method, like [fast and slow pointers](../linked-lists/fast-slow/GUIDE.md) or [hashing](../hashing/GUIDE.md).

## Part 4: Cost and how to say it

#### Cost = at most n swaps, plus one scan

Each swap seats a value for good, so there are at most n swaps, and `i` moves n times: O(n) time, O(1) extra space.

#### What it's called

| Name | Meaning |
| --- | --- |
| Cyclic sort | swapping values into their seats |
| Index as a hash | using the array's positions as the "map" |
| Cycle decomposition | following arrows from value to seat |

#### In two sentences

> When values come from 1 to n, value `v` belongs at index `v − 1`, so swapping each value into its seat sorts the array, and every swap seats one value for good, at most n swaps. Afterwards, every seat holding the wrong value shows a missing value and an extra one, using O(1) extra space.

## Part 5: Recognizing it

| What you see in the problem | It's cyclic sort |
| --- | --- |
| Values from 1 to n, or 0 to n − 1 | Each value has a seat |
| "Find the missing" or "find the duplicate" | Read the misplaced seats |
| O(n) time and O(1) extra space | The array itself is the table |
| Fewest swaps to sort a permutation | Count the cycles |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Values have no fixed range | [Hashing](../hashing/GUIDE.md) |
| Exactly one value is missing | A sum or XOR also works ([bits](../bits/GUIDE.md)) |
| Find a duplicate without changing the array | [Linked lists: fast and slow](../linked-lists/fast-slow/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Shuffle String | The seat is given, not calculated |
| B. Find Missing and Repeated Values | Flatten a grid, then seat its values |
| C. Fewest swaps to sort a permutation | Count the cycles |

### Example A: Shuffle String

[LeetCode 1528](https://leetcode.com/problems/shuffle-string/). Character `s[i]` belongs at position `indices[i]`. Return the shuffled string.
`s = "codeleet"`, `indices = {4, 5, 6, 7, 0, 2, 1, 3}`

**1. Setup.** Positions 0 to 7, one character each.

**2. Key piece.** The seat of `s[i]` is `indices[i]`. Swap the character *and* its index together, so each pair stays matched.

**3. Picture.** `c` → 4, `o` → 5, `d` → 6, `e` → 7, `l` → 0, and so on.

> Character `s[i]` belongs at index `indices[i]`; a seat is settled when `indices[i] == i`.

**4. Template.**

| i | sending to | string after | indices after |
| --- | --- | --- | --- |
| 0 | 4 | lodeceet | 0 5 6 7 4 2 1 3 |
| 1 | 5 | ledecoet | 0 2 6 7 4 5 1 3 |
| 1 | 2 | ldeecoet | 0 6 2 7 4 5 1 3 |
| 1 | 6 | leeecodt | 0 1 2 7 4 5 6 3 |
| 3 | 7 | leetcode | 0 1 2 3 4 5 6 7 |

```cpp
string restoreString(string s, vector<int>& indices) {
    int i = 0;
    while (i < (int)s.size()) {
        int seat = indices[i];
        if (seat != i) {
            swap(s[i], s[seat]);
            swap(indices[i], indices[seat]);
        } else {
            i++;
        }
    }
    return s;
}
```

**5. Result check.** The answer is `"leetcode"`. Every index appears exactly once, so no duplicate check is needed.

### Example B: Find Missing and Repeated Values

[LeetCode 2965](https://leetcode.com/problems/find-missing-and-repeated-values/). An n × n grid holds the values 1 to n², except one value appears twice and one is missing. Return `{repeated, missing}`.
`grid = {{9, 1, 7}, {8, 9, 2}, {3, 4, 6}}`

**1. Setup.** Flatten the grid into one array of 9 values from 1 to 9.

**2. Key piece.** Value `v` belongs at index `v − 1`.

**3. Picture.** The two 9s both want seat 8. One gets it; the other ends up in the seat of the missing value.

> Value v belongs at index `v − 1`; the one misplaced index i means `i + 1` is missing and `nums[i]` is repeated.

**4. Template.** After seating: `{1, 2, 3, 4, 9, 6, 7, 8, 9}`.

| seat | holds | should hold |
| --- | --- | --- |
| 4 | 9 | 5 |

```cpp
vector<int> findMissingAndRepeatedValues(vector<vector<int>>& grid) {
    vector<int> nums;
    for (auto& row : grid) nums.insert(nums.end(), row.begin(), row.end());
    int n = nums.size(), i = 0;
    while (i < n) {
        int seat = nums[i] - 1;
        if (nums[seat] != nums[i]) swap(nums[i], nums[seat]);
        else i++;
    }
    for (int j = 0; j < n; j++)
        if (nums[j] != j + 1) return {nums[j], j + 1};
    return {};
}
```

**5. Result check.** The answer is `{9, 5}`. Every value has a seat here, so the range check isn't needed.

### Example C: Fewest swaps to sort a permutation

Given a permutation of 1 to n, return the fewest swaps that sort it.
`nums = {2, 3, 4, 1, 5}`

**1. Setup.** Values 1 to 5, each exactly once.

**2. Key piece.** Value `v` belongs at index `v − 1`. Each cyclic-sort swap seats one value, so counting them gives the answer.

**3. Picture.** The arrows form two cycles: 0 → 1 → 2 → 3 → 0, and 4 → 4. A cycle of length L needs L − 1 swaps, so the answer is 5 − 2 = 3.

> Value v belongs at index `v − 1`; each swap seats one value, so the swaps add up to n minus the number of cycles.

**4. Template.**

| i | nums[i] | Action | array after | swaps |
| --- | --- | --- | --- | --- |
| 0 | 2 | swap into seat 1 | 3 2 4 1 5 | 1 |
| 0 | 3 | swap into seat 2 | 4 2 3 1 5 | 2 |
| 0 | 4 | swap into seat 3 | 1 2 3 4 5 | 3 |
| 0–4 | | seated: i++ | | 3 |

```cpp
int minSwapsToSort(vector<int> nums) {
    int n = nums.size(), i = 0, swaps = 0;
    while (i < n) {
        int seat = nums[i] - 1;
        if (nums[seat] != nums[i]) { swap(nums[i], nums[seat]); swaps++; }
        else i++;
    }
    return swaps;
}
```

**5. Result check.** The answer is 3. A sorted permutation has n cycles of length 1, so it needs 0 swaps.

## Part 7: Checklist

**Setup**

- [ ] The values come from a range the array can hold.
- [ ] Values with no seat are skipped by a range check.

**Key piece**

- [ ] The seat formula matches the range: `v − 1` for 1 to n, `v` for 0 to n − 1.

**Picture**

- [ ] You can draw the cycles, and each swap shortens one.

**Template**

- [ ] The loop is a `while` that only advances when the seat is settled.
- [ ] A duplicate whose seat already holds its value doesn't swap.

**Result check**

- [ ] You know what a misplaced seat means for this problem.
- [ ] Rearranging the input is allowed.

## Part 8: Self-test

<details>
<summary>1. Why is cyclic sort O(n) even though it uses a <code>while</code> loop that doesn't always advance?</summary>

Every swap seats one value permanently, so there are at most n swaps, and `i` advances n times. That's at most 2n steps.
</details>

<details>
<summary>2. What happens without the <code>nums[seat] != nums[i]</code> check?</summary>

A duplicate swaps with its own copy, which changes nothing, so the loop never ends.
</details>

<details>
<summary>3. After sorting, what does seat i holding the wrong value mean?</summary>

The value `i + 1` is missing, and `nums[i]` is extra: a duplicate, or a value with no seat.
</details>

<details>
<summary>4. How many swaps does it take to sort a permutation, and why?</summary>

n minus the number of cycles. Each swap seats one value, and the last value of each cycle is seated by the swap before it.
</details>

<details>
<summary>5. Values range from −10⁹ to 10⁹. Does any value repeat? Cyclic sort?</summary>

No. Without a known range there's no seat formula: a value can't say which index is its own. A hash set answers it in one pass.
</details>

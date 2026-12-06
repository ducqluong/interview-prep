# Two Pointers: Cross Out One End

## The whole idea

Two pointers puts `l` on the first element and `r` on the last. Each step looks at one pair, then crosses out an end that's done.

Here the scan finds the largest pair sum below 17 in `{2, 5, 7, 11, 15}`, one line per step:

```
 2   5   7   11  15
 l               r     2 + 15 = 17, too big
 l           r   x     2 + 11 = 13, record it
 x   l       r   x     5 + 11 = 16, record it
 x   x   l   r   x     7 + 11 = 18, too big
 x   x   lr  x   x     stop
```

Brute force checks all 10 pairs. This scan looks at 4.

**Which end can't be part of any better answer?**

| Word | Meaning |
| --- | --- |
| Pair | The two elements at `l` and `r` |
| End | `l` or `r` |
| Extreme partner | The element at the other end. On a sorted array, it's the biggest partner `l` has left, and the smallest partner `r` has left |
| Extreme pair | An end with its extreme partner: the current pair |
| Look | Use the current pair: record it, or return it |
| Done | An end is done when no pair it can still form can beat what you've seen |
| Move | Cross out a done end: `l++` or `r--`. The scan never sees it again |
| Range | The indices still in play, `[l, r]` |

## Part 1: Intuition

### Cross out an end

Find the largest pair sum below 17 in `{2, 5, 7, 11, 15}`.

Start at `l = 0`, `r = 4`: `2 + 15 = 17`, too big. 2 is the smallest number left, so it's the smallest partner 15 could have. If 15 plus its smallest partner is too big, 15 plus *anything* is too big. The 15 is done: cross it out, and don't check its other pairs.

Next, `l = 0`, `r = 3`: `2 + 11 = 13`, under 17, so record it. 11 is the biggest number left, so it's the biggest partner 2 could have. Every other pair with 2 is smaller than 13. The 2 is done: cross it out.

Each time, one look answered every pair an element could still form.

### What made it work

1. **Brute force re-checks what one look already proved.** After `2 + 15` is too big, two nested loops still check `5 + 15`, `7 + 15`, and `11 + 15`. Each of those is bigger, so each is too big too.
2. **Each end faces its extreme partner.** The current pair is `l`'s biggest sum and `r`'s smallest sum. If `l`'s biggest sum is too small, every sum with `l` is too small. If `r`'s smallest sum is too big, every sum with `r` is too big.
3. **Sorted order is what makes the ends extreme.** In an unsorted array, the last element isn't the biggest. Then a too-big `2 + 15` says nothing about 15 plus the other numbers.

### Why the two ends

Start both pointers on the left instead, on the 2 and the 5:

```
 2   5   7   11  15
 l   r                 2 + 5 = 7, under 17
```

Is the 2 done? No: `2 + 11 = 13` is better. Is the 5 done? No: `5 + 11 = 16` is better. Neither element faced its extreme partner, so the look proved nothing.

At the two ends, the current pair is the extreme pair for both ends. So every look leaves one end done: `r` if the sum is too big, `l` if it's under 17.

## Part 2: The template and the routine

### The template

```cpp
int l = 0, r = n - 1;
while (l < r) {
    // look at the pair (l, r): record it, or return
    if (/* l is done */) l++;
    else r--;            // r is done
}
```

You never edit this loop. Each problem only chooses what to look at and which end is done.

`[l, r]` is where the answer could still be. Every pair that uses a crossed-out element is already recorded, or can't beat what you've seen. Each move keeps this true, because it only crosses out a done end.

### The routine

1. **Setup.** Does a sort help, and is it allowed? Set `l` and `r`.
2. **Move rule.** For each pair, decide what to record and which end is done.
3. **Picture.** Say why the crossed-out end can't be part of anything better.
4. **Template.** Paste it unchanged.
5. **Result check.** What does the scan return when no pair qualifies?

Before any code, fill in one sentence:

```cpp
// I look at ___, and I move ___ because every pair it can still form is ___.
```

### One run

Find the largest pair sum below 17 in `nums = {2, 5, 7, 11, 15}`, or -1 if there is none.

1. **Setup.** Already sorted. `l = 0`, `r = 4`, `best = -1`.
2. **Move rule.** If the sum is under 17, record it, and `l` is done. Otherwise `r` is done.
3. **Picture.** When the sum is too big, `nums[r]` with any smaller partner is still too big. When it's under 17, `nums[l]` with any smaller partner is a smaller sum.
4. **Template.**

   | l | r | sum | under 17? | Action |
   | --- | --- | --- | --- | --- |
   | 0 | 4 | 17 | no | r = 3 |
   | 0 | 3 | 13 | yes | best = 13, l = 1 |
   | 1 | 3 | 16 | yes | best = 16, l = 2 |
   | 2 | 3 | 18 | no | r = 2 |
   | 2 | 2 | | | stop |

5. **Result check.** `best = 16`, from 5 + 11. If no pair were under 17, `best` would still be -1.

> I look at the sum, and I move `r` when it's too big because every pair `r` can still form is at least as big; otherwise I record it and move `l`, because every pair `l` can still form is smaller.

## Part 3: The routine, step by step

### Step 1: Setup

#### Sort only if the answer doesn't need original positions

Sorted order is what makes the ends extreme partners. But a sort moves elements, so the original indices are lost.

If the problem asks for them, sort `(value, index)` pairs, or use a hash map instead.

#### `l` and `r` start at the two ends

Only at the two ends does each pointer face its extreme partner (Part 1). So start at `l = 0` and `r = n − 1`, with nothing crossed out.

The loop runs while `l < r`, because a pair needs two different indices. At `l == r`, one element is left, and it can't pair with itself.

### Step 2: Move rule

This is where all the thinking goes.

#### Move the end that's done

If an end's extreme pair can't beat what you've seen, the end is done. Move it.

For a sum compared with a target on a sorted array:

| The sum is | Done | Because every pair it can still form is |
| --- | --- | --- |
| too small | `l` | no bigger, since `nums[r]` is `l`'s biggest partner left |
| too big | `r` | no smaller, since `nums[l]` is `r`'s smallest partner left |
| equal | both | off target or a repeat, since any other partner has a different value or the same one |

#### A move after the if/else runs in every branch

Each branch proves only its own end done. So a move after the if/else crosses out an end that nothing proved done.

Put each move inside the branch that proves its end done.

Find a pair that sums to 3 in `{1, 2, 5}`:

```cpp
while (l < r) {
    int sum = nums[l] + nums[r];
    if (sum == target) return true;
    else if (sum < target) l++;
    else r--;
    l++;
    r--;
}
return false;
```

| l | r | sum | Action |
| --- | --- | --- | --- |
| 0 | 2 | 6 | too big: r = 1, then l = 1, r = 0 |
| 1 | 0 | | stop: 1 + 2 was never checked |

The too-big sum proved only that the 5 is done. The shared `l++` crossed out the 1 anyway.

#### Look before you move

Once an end moves, the scan never sees its pairs again, and that includes the current pair. So record or return the current pair *before* the move.

#### Count all of an end's pairs at once

`nums[r]` is the biggest partner of `nums[l]`. If their sum is under the target, then `nums[l]` plus *every* partner from `l + 1` to `r` is under it too.

So when the question is "how many pairs," count all `r - l` of them in one step, then move `l`. Example D does this.

#### When both ends are done, move both

When an array is compared with itself reversed, `l` pairs only with `r`. So after a match, each end has checked its only partner, and both are done: `l++` and `r--` together.

After a mismatch, stop.

#### A skip is a move

An element the problem ignores, like punctuation, can't be part of any pair. So its end is already done, and the step past it is that step's whole work.

Skip one element per step, and the `l < r` guard covers every read. Example A does this.

Does `{1, 0, 2, 1}` read the same both ways if you ignore zeros?

```cpp
while (l < r) {
    if (nums[l] == 0) l++;
    else if (nums[r] == 0) r--;
    else if (nums[l] != nums[r]) return false;
    else { l++; r--; }
}
return true;
```

| l | r | nums[l] | nums[r] | Action |
| --- | --- | --- | --- | --- |
| 0 | 3 | 1 | 1 | match, l = 1, r = 2 |
| 1 | 2 | 0 | 2 | skip, l = 2 |
| 2 | 2 | | | stop: true |

An inner skip loop, `while (nums[l] == 0) l++;`, has no `l < r` guard. On `{0, 0}`, it reads `nums[2]`, past the end.

### Step 3: Picture

#### The "because" is what makes a cross-out safe

A cross-out skips every pair the element could still form. So it's safe only if the end's extreme pair can't beat what you've seen.

What makes the ends extreme depends on the problem:

- For sums, sorted order does it.
- For walls, distance does it: the two ends are the widest pair each wall has left (Example C).

If nothing makes the ends extreme, the scan can skip the answer. Find a pair that sums to 16 in the unsorted `{2, 15, 5, 11}`. The answer is 5 + 11:

```
 2   15  5   11
 l           r     2 + 11 = 13, too small
 x   l       r     15 + 11 = 26, too big
 x   l   r   x     15 + 5 = 20, too big
 x   lr  x   x     stop
```

The second line crossed out the 11 because `15 + 11` was too big. But 15 isn't the 11's smallest partner; 5 is, and `5 + 11 = 16`.

#### The taller wall waits

Each step moves the end on the shorter wall. So an end leaves a wall only once the other end reaches one at least as tall.

So the end that stays put sits on a wall at least as tall as every wall the other end has passed. A comparison of the two current walls also tells you about the tallest wall on the side that moves. Example C moves this way.

Move the shorter end of `{4, 1, 2, 5, 3}`:

| l | r | height[l] | height[r] | Action |
| --- | --- | --- | --- | --- |
| 0 | 4 | 4 | 3 | r shorter, r = 3 |
| 0 | 3 | 4 | 5 | l shorter, l = 1 |
| 1 | 3 | 1 | 5 | l shorter, l = 2 |
| 2 | 3 | 2 | 5 | l shorter, l = 3 |
| 3 | 3 | | | stop |

When `l` reaches the 2, the tallest wall on the left is the 4, and `r` waits on the 5, which is taller.

#### A max over more walls is never smaller

Unseen walls can only add candidates for the tallest wall, never remove one. So the tallest wall seen on a side is never taller than the true tallest wall on that side.

With `max_r = 3` seen, unseen walls `{1, 5}` raise the true right max to 5, and `{1, 2}` leave it at 3. Neither drops it below 3.

So if you track `max_l` and `max_r`, you can compare those instead of the current walls. When `max_l <= max_r`, the true right max is at least `max_r`, so the water level at `l` is `max_l`. And `l` has seen every wall to its left, so `max_l` is exact.

### Step 4: Template

#### Each step moves at least one end

Every look proves at least one end done, and that end moves. So the range shrinks every step, and the loop always ends.

#### More than two choices: fix the outer ones

Once the outer choices are fixed, what's left is a pair problem on the rest of the array. So the template applies unchanged.

For three or more elements, loop over the outer choices, then run the template on the rest.

#### Duplicates in the output: skip repeated values

Equal values form the same pairs, so a repeated value, used again, lists the same combination twice.

When the answer must list each combination once, skip an end past equal neighbors after you use it.

### Step 5: Result check

#### Decide what "nothing found" returns

When no pair qualifies, the loop ends and records or returns nothing. So what comes after the loop is the "nothing found" answer.

| The problem asks | Track | When nothing qualifies |
| --- | --- | --- |
| Does a pair exist? | return inside the loop | return false after it |
| The best pair | a `best` variable, updated at each look | `best` keeps its start value |
| Every pair | a list, filled at each look | the list stays empty |

Choose a start value for `best` that can't be mistaken for a real answer, like -1 when every real sum is positive.

## Part 4: Cost and how to say it

#### Cost = number of steps × cost of one look

Brute force checks every pair. Here are the sums of every pair in `{2, 5, 7, 11, 15}`:

```
         r=1  r=2  r=3  r=4
l=0        7    9   13   17
l=1            12   16   20
l=2                 18   22
l=3                      26
```

When `l` is crossed out, a row of this grid goes away. When `r` is crossed out, a column goes away. Each step removes at least one, so the scan takes at most `n − 1` steps, while brute force checks all n(n − 1)/2 pairs.

- With an O(1) look, the scan is O(n).
- A sort first adds O(n log n).
- Each outer loop multiplies the scan by n: O(n²) for three elements.

#### What it's called

| Name | Shape |
| --- | --- |
| Two pointers, opposite ends | `l` and `r` move toward each other |
| Read/write pointers | both move forward; one reads, one writes. See [read/write](../read-write/GUIDE.md) |

#### In two sentences

> Each end faces its extreme partner, so the scan crosses out an end only when even its extreme pair can't beat what you've seen. Each step crosses out at least one end, so the scan finishes in O(n), while brute force checks all O(n²) pairs.

## Part 5: Recognizing it

| What you see in the problem | What it usually means |
| --- | --- |
| A sorted array, and a pair or triple with some sum | Opposite ends; the move rule compares with the target |
| An array or string compared with itself reversed | Opposite ends; both ends move after a match |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Unsorted, and the answer needs original indices | Hash map |
| Remove, filter, dedupe, or merge in one forward pass | [Read/write pointers](../read-write/GUIDE.md) |
| A contiguous subarray or substring with some condition | [Sliding window](../../sliding-window/GUIDE.md) |
| Cycle detection in a linked list | [Fast and slow pointers](../../linked-lists/fast-slow/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Valid Palindrome | Skip elements that can't be part of any pair |
| B. Two Sum II | Return the pair that hits a target sum |
| C. Container With Most Water | A pair's value depends on both ends |
| D. Count Pairs Whose Sum is Less than Target | Count all of an end's pairs in one step |
| E. Max Number of K-Sum Pairs | A match uses up both ends |
| F. Valid Triangle Number | Fix the outer choice, then count pairs |

### Example A: Valid Palindrome

[LeetCode 125](https://leetcode.com/problems/valid-palindrome/): Lowercase every letter and drop everything that isn't a letter or digit. Does the result read the same both ways?
`s = ",Ab a."`

**1. Setup.** This compares the string with itself reversed, so don't sort. `l = 0`, `r = 5`.

**2. Move rule.** If `s[l]` isn't a letter or digit, `l` is done. If `s[r]` isn't, `r` is done. Otherwise compare them in lowercase: a mismatch returns false, and a match means both ends are done.

**3. Picture.** A skipped character is never part of the cleaned string, so it's safe to cross it out.

After a match, `l` and `r` have each checked the only pair they can form.

> I look at `s[l]` and `s[r]`, and I move whichever one isn't a letter or digit, because it can't be part of any comparison; otherwise I compare them, and after a match I move both, because each end's only pair is checked.

**4. Template.**

| l | r | s[l] | s[r] | Action |
| --- | --- | --- | --- | --- |
| 0 | 5 | , | . | skip, l = 1 |
| 1 | 5 | A | . | skip, r = 4 |
| 1 | 4 | A | a | match, l = 2, r = 3 |
| 2 | 3 | b | ␣ | skip, r = 2 |
| 2 | 2 | | | stop |

```cpp
bool isPalindrome(string s) {
    int l = 0, r = s.size() - 1;

    while (l < r) {
        if (!isalnum(s[l])) {
            l++;
            continue;
        }

        if (!isalnum(s[r])) {
            r--;
            continue;
        }

        if (tolower(s[l]) != tolower(s[r])) {
            return false;
        }

        l++;
        r--;
    }

    return true;
}
```

**5. Result check.** The answer is true: the cleaned string is "aba".

A mismatch returns inside the loop, so if the loop ends, every pair matched. A string with no letters or digits, like `".,"`, only skips, and returns true.

### Example B: Two Sum II

[LeetCode 167](https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/): The array is sorted. Return the 1-based positions of the two numbers that add up to the target. Exactly one pair does.
`numbers = {2, 3, 4, 7, 11}`, `target = 10`

**1. Setup.** Already sorted, and the answer is positions in this array, so don't sort again. `l = 0`, `r = 4`.

**2. Move rule.** If the sum hits the target, return the pair. Too big: `r` is done. Too small: `l` is done.

**3. Picture.** When the sum is too big, `numbers[r]` with any partner left is at least as big, so cross out `r`. When it's too small, `numbers[l]` with any partner left is at most as big, so cross out `l`.

> I look at the sum, and I move `r` when it's too big because every pair `r` can still form is at least as big; I move `l` when it's too small because every pair `l` can still form is at most as big.

**4. Template.**

| l | r | sum | Action |
| --- | --- | --- | --- |
| 0 | 4 | 13 | too big, r = 3 |
| 0 | 3 | 9 | too small, l = 1 |
| 1 | 3 | 10 | match, return {2, 4} |

```cpp
vector<int> twoSum(vector<int>& numbers, int target) {
    int l = 0, r = numbers.size() - 1;

    while (l < r) {
        if (numbers[l] + numbers[r] == target) {
            return {l+1, r+1};
        } else if (numbers[l] + numbers[r] > target) {
            r--;
        } else {
            l++;
        }
    }

    return {};
}
```

**5. Result check.** The answer is `{2, 4}`: 3 + 7. The problem wants 1-based positions, so the return adds 1 to each index.

A pair always exists, so `return {}` never runs, but the function still needs it.

### Example C: Container With Most Water

[LeetCode 11](https://leetcode.com/problems/container-with-most-water/): Each value is a wall's height. Two walls hold water as high as the shorter one, across the distance between them. Return the most water any two walls hold.
`height = {1, 3, 2, 4, 3}`

**1. Setup.** The distance between walls is part of the answer, so a sort would break it. `l = 0`, `r = 4`, `max_area = 0`.

**2. Move rule.** Record the area. Then the shorter wall is done. On a tie, both walls are done, so either one can move.

**3. Picture.** Every other pair the shorter wall can form is narrower, and its water is still no higher than the shorter wall. So none of them holds more.

On a tie at height `h`, that holds for both walls: each one's other pairs are narrower and no higher than `h`.

> I look at the area, and I move the shorter wall because every pair it can still form is narrower and no higher.

**4. Template.**

| l | r | h | width | area | max_area | Action |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 4 | 1 | 4 | 4 | 4 | l shorter, l = 1 |
| 1 | 4 | 3 | 3 | 9 | 9 | tie, l = 2 |
| 2 | 4 | 2 | 2 | 4 | 9 | l shorter, l = 3 |
| 3 | 4 | 3 | 1 | 3 | 9 | r shorter, r = 3 |
| 3 | 3 | | | | | stop |

```cpp
int maxArea(vector<int>& height) {
    int l = 0, r = height.size() - 1;
    int max_area = 0;

    while (l < r) {
        int h = min(height[l], height[r]);
        int width = r - l;
        int area = h * width;

        max_area = max(max_area, area);

        if (height[l] <= height[r]) {
            l++;
        } else {
            r--;
        }
    }

    return max_area;
}
```

**5. Result check.** The answer is 9, from the walls at 1 and 4.

Every area is at least 0, so a start value of 0 for `max_area` is safe. Walls of height 0 really do hold 0.

Heights go up to 10⁴ and widths stay under 10⁵, so an area fits in an `int`.

### Example D: Count Pairs Whose Sum is Less than Target

[LeetCode 2824](https://leetcode.com/problems/count-pairs-whose-sum-is-less-than-target/): Count the pairs `i < j` with `nums[i] + nums[j] < target`.
`nums = {-1, 1, 2, 3, 1}`, `target = 2`

**1. Setup.** Pairs of indices, and the answer is a count, so the original positions don't matter. Sort: `{-1, 1, 1, 2, 3}`. `l = 0`, `r = 4`.

**2. Move rule.** If the sum is under the target, every partner from `l + 1` to `r` works with `nums[l]`: count `r - l`, then `l` is done. Otherwise `r` is done.

**3. Picture.** When `nums[l] + nums[r]` is under the target, a smaller partner only makes the sum smaller. So all `r - l` pairs `l` can still form count at once.

> I look at the sum, and when it's under the target I count the `r - l` pairs `l` can still form and move `l`, because every pair it can still form is also under; otherwise I move `r`, because every pair it can still form is at least as big.

**4. Template.**

| l | r | sum | under 2? | Action | total |
| --- | --- | --- | --- | --- | --- |
| 0 | 4 | 2 | no | r = 3 | 0 |
| 0 | 3 | 1 | yes | count 3, l = 1 | 3 |
| 1 | 3 | 3 | no | r = 2 | 3 |
| 1 | 2 | 2 | no | r = 1 | 3 |
| 1 | 1 | | | stop | 3 |

```cpp
int countPairs(vector<int>& nums, int target) {
    sort(nums.begin(), nums.end());
    int l = 0, r = nums.size() - 1, count = 0;
    while (l < r) {
        if (nums[l] + nums[r] < target) {
            count += r - l;               // nums[l] pairs with everything up to r
            l++;
        } else {
            r--;
        }
    }
    return count;
}
```

**5. Result check.** The answer is 3: −1 pairs with 1, 1, and 2. With no valid pair, every step moves `r`, and the count stays 0.

### Example E: Max Number of K-Sum Pairs

[LeetCode 1679](https://leetcode.com/problems/max-number-of-k-sum-pairs/): Each operation removes two numbers that add up to k. Return the most operations.
`nums = {3, 1, 3, 4, 3}`, `k = 6`

**1. Setup.** Only the values matter, so sort: `{1, 3, 3, 3, 4}`. `l = 0`, `r = 4`.

**2. Move rule.** On a match, both numbers are used up, so both ends are done. Too small: `l` is done. Too big: `r` is done.

**3. Picture.** When `l` and `r` match, it's always safe to pair them. Any other partner for `nums[l]` that sums to k has the same value as `nums[r]`, so it's interchangeable.

> I look at the sum, and on a match I count it and move both ends; otherwise I move the end whose pairs are all too small or too big.

**4. Template.**

| l | r | sum | Action | operations |
| --- | --- | --- | --- | --- |
| 0 | 4 | 5 | too small, l = 1 | 0 |
| 1 | 4 | 7 | too big, r = 3 | 0 |
| 1 | 3 | 6 | match, l = 2, r = 2 | 1 |
| 2 | 2 | | stop | 1 |

```cpp
int maxOperations(vector<int>& nums, int k) {
    sort(nums.begin(), nums.end());
    int l = 0, r = nums.size() - 1, ops = 0;
    while (l < r) {
        int sum = nums[l] + nums[r];
        if (sum == k) { ops++; l++; r--; }
        else if (sum < k) l++;
        else r--;
    }
    return ops;
}
```

**5. Result check.** The answer is 1. The third 3 is left alone: it would need another 3, and none is left.

### Example F: Valid Triangle Number

[LeetCode 611](https://leetcode.com/problems/valid-triangle-number/): Count the triples that can form a triangle: the two shorter sides must add up to more than the longest.
`nums = {4, 2, 3, 4}`

**1. Setup.** Sort: `{2, 3, 4, 4}`. Loop over the longest side `k` from the right, then run the template on `[0, k − 1]`.

**2. Move rule.** If `nums[l] + nums[r] > nums[k]`, then every `l'` from `l` to `r − 1` also works with `r`: count `r − l`, and `r` is done. Otherwise `l` is done.

**3. Picture.** For a fixed `k`, the scan runs on `[0, k − 1]` as if it were the whole array.

A sum that's big enough with the smallest `l` stays big enough with any larger one. So all `r − l` pairs `r` can still form count at once.

> For each longest side, I look at the two shorter sides, and when they're long enough I count the `r − l` pairs `r` can still form and move `r`; otherwise I move `l`, because every pair it can still form is too short.

**4. Template.**

| k (longest) | l | r | nums[l] + nums[r] | > nums[k]? | Action | total |
| --- | --- | --- | --- | --- | --- | --- |
| 3 (4) | 0 | 2 | 6 | yes | count 2, r = 1 | 2 |
| 3 (4) | 0 | 1 | 5 | yes | count 1, r = 0 | 3 |
| 2 (4) | 0 | 1 | 5 | yes | count 1, r = 0 | 4 |

```cpp
int triangleNumber(vector<int>& nums) {
    sort(nums.begin(), nums.end());
    int count = 0;
    for (int k = nums.size() - 1; k >= 2; k--) {
        int l = 0, r = k - 1;
        while (l < r) {
            if (nums[l] + nums[r] > nums[k]) {
                count += r - l;           // every l' in [l, r) works with r
                r--;
            } else {
                l++;
            }
        }
    }
    return count;
}
```

**5. Result check.** The answer is 4. The outer loop multiplies the cost: n scans of O(n) each, so O(n²).

## Part 7: Checklist

**Setup**

- [ ] A sort is allowed: the answer doesn't need original positions.
- [ ] The loop runs while `l < r`, so a pair always uses two different indices.

**Move rule**

- [ ] The current pair is recorded or returned before any end moves.
- [ ] Each step moves at least one end, so the loop can't run forever.
- [ ] Each move sits inside the branch that finishes its end, not after the if/else.
- [ ] Elements to ignore are skipped one per step, not with an inner loop.

**Picture**

- [ ] You can say why each crossed-out end can't be part of anything better.

**Template**

- [ ] For three or more elements, the outer choices are fixed by loops, and the template runs on the rest.
- [ ] When the output must be unique, repeated values are skipped after use.

**Result check**

- [ ] "Nothing found" returns a value that can't be mistaken for a real answer.

## Part 8: Self-test

<details>
<summary>1. Why can the scan skip most pairs and still find the answer?</summary>

Each end faces its extreme partner, so the current pair is that end's extreme pair. The scan crosses out an end only when even its extreme pair can't beat what you've seen. Then none of its other pairs can either.
</details>

<details>
<summary>2. The sum is too small. Which end moves, and why?</summary>

`l`. Every partner left is at most `nums[r]`, so every pair `nums[l]` can still form is at most the current sum, which is already too small.
</details>

<details>
<summary>3. Why is the scan O(n) when there are about n²/2 pairs?</summary>

Each step moves at least one end inward, and the ends start `n − 1` apart, so there are at most `n − 1` steps.
</details>

<details>
<summary>4. Why does the loop run while <code>l < r</code>, not <code>l <= r</code>?</summary>

A pair needs two different indices. When `l == r`, one element is left, and it can't pair with itself.
</details>

<details>
<summary>5. Find the longest subarray with sum at most k, all values positive. Opposite ends?</summary>

No: the answer is one contiguous range, not a pair from both ends. That's a sliding window.
</details>

<details>
<summary>6. How do you handle three elements instead of two, and why does the template still work?</summary>

Loop over the first element, then run the two-pointer scan on the rest of the array. With the first element fixed, what's left is a pair problem, so every cross-out argument still holds. That's n scans of O(n) each, so O(n²).
</details>

<details>
<summary>7. Why start at the two ends, and not at <code>l = 0</code>, <code>r = 1</code>?</summary>

At the ends, each pointer faces its extreme partner, so after every look, at least one end is done. At `l = 0`, `r = 1` in `{2, 5, 7, 11, 15}`, a sum of 7 leaves neither end done: both the 2 and the 5 could still pair with something bigger.
</details>

<details>
<summary>8. Container With Most Water isn't sorted. Why can the scan still cross out an end?</summary>

Because the current pair is still the shorter wall's extreme pair. It's the widest pair that wall has left, and no pair with that wall holds water higher than it. Sorted order is one way to make the ends extreme, not the only one.
</details>

<details>
<summary>9. In Container With Most Water, why not move the taller wall?</summary>

The taller wall isn't done. The water was capped by the shorter wall, not by it, so it could still pair with another tall wall. On `{1, 5, 5}`, if the taller wall moves first, the 5 at index 2 is crossed out. The two 5s, which hold 5, are never checked together.
</details>

<details>
<summary>10. Why must you record the current pair before you move?</summary>

A move crosses out an end for good, and the current pair uses that end. If it isn't recorded first, the scan never sees it again. On `{2, 5, 7, 11, 15}`, the largest sum below 14 is `2 + 11 = 13`, and the scan looks at it once. If `l` moves first, the 2 is crossed out, and the 13 is never seen again.
</details>

<details>
<summary>11. When every combination must be listed once, why is it safe to skip equal neighbors after a match?</summary>

An equal neighbor forms the same pairs as the value you just used, so it can only produce a combination already listed. A skip loses nothing new.
</details>

<details>
<summary>12. After a 3Sum match, someone says both ends move "to avoid an infinite loop." Why isn't that the reason the move is safe?</summary>

An infinite loop is what happens when nothing moves, so it only says some end must move. It would also justify a move of an end that isn't done. The reason is that both ends are done. Any other partner for `nums[l]` is no bigger than `nums[r]`, so it either drops the sum below 0 or repeats the triple. The same holds for `nums[r]` with partners no smaller than `nums[l]`.
</details>

# Sliding Window: Grow Right, Shrink Left

## The whole idea

A sliding window is a contiguous range `[l, r]` that only moves forward. Each step grows it by one element on the right. Then it shrinks from the left until the window meets the rule again.

Here the scan finds the longest stretch with a sum of at most 7 in `{2, 3, 1, 4, 2, 6}`, one line per step:

```
 2   3   1   4   2   6
 lr                        sum 2
 l   r                     sum 5
 l       r                 sum 6
 x   x   l   r             sum 5
 x   x   l       r         sum 7
 x   x   x   x   x   lr    sum 6
```

Brute force checks all 21 windows. This scan adds each element once and removes each at most once.

**If the window breaks the rule, can a longer window from the same start fix it?**

| Word | Meaning |
| --- | --- |
| Window | The range `[l, r]` in view |
| Valid | The window meets the problem's rule, like "sum ≤ 7" or "no repeated letter" |
| Shrink-safe | Every window inside a valid window is valid too |
| Grow-safe | Every window that contains a valid window is valid too |
| Grow | `r` moves one step right: `nums[r]` joins the window |
| Shrink | `l` moves one step right: `nums[l]` leaves the window |
| Done | A start is done when no window from it can be valid again |
| State | What you track so the rule is an O(1) check: a sum, counts, a distinct count |
| Record | Update the answer from the current window |

## Part 1: Intuition

### Read through a slit

You read a sentence through a slit in cardboard, and you want the longest stretch with no repeated letter. You can widen the slit on the right and narrow it on the left.

You widen one letter at a time. When a repeat appears, you don't start over. Only the new letter caused the problem, so you narrow from the left until its earlier copy falls out.

Neither edge of the slit ever moves back. Each letter comes in once and goes out at most once.

### What made it work

1. **Brute force re-checks windows one look already ruled out.** After `[2, 3, 1, 4]` sums to 10, brute force still checks `[2, 3, 1, 4, 2]` and `[2, 3, 1, 4, 2, 6]`. Each contains the first window, so each is too big too.
2. **An invalid window stays invalid as it grows.** Every later window from start `l` contains `[l, r]`. With all values positive, more elements means a bigger sum. So once `[l, r]` is too big, start `l` is done.
3. **Windows next to each other share their middle.** So one add and one remove update the state, with no rescan.

Point 2 needs the rule to be shrink-safe. Negative numbers break it for sums: a longer window can have a smaller sum (Step 2).

## Part 2: The template and the routine

### The template

```cpp
int l = 0;
for (int r = 0; r < n; r++) {
    add(nums[r]);                         // grow
    while (!valid()) remove(nums[l++]);   // start l is done: shrink
    record(l, r);
}
```

You never edit this loop. Each problem only chooses the state, the rule, and the record line.

After the shrink loop, `[l, r]` is valid, and every start left of `l` is done. So `[l, r]` is the longest valid window that ends at `r`. Each shrink keeps this true, because it only removes a start that's done.

### The routine

1. **Setup.** What does the window need to remember? Choose the state.
2. **Window rule.** When is the window valid?
3. **Picture.** Say why the rule is shrink-safe. If it isn't, transform it.
4. **Template.** Paste it, and choose the record line.
5. **Result check.** What does the answer hold when no window is valid?

Before any code, fill in one sentence:

```cpp
// Valid means ___, a smaller window stays valid because ___, I track ___, and I record ___.
```

### One run

Find the longest stretch of days whose spending totals at most 7, in `nums = {2, 3, 1, 4, 2, 6}`.

1. **Setup.** The state is the window's sum.
2. **Window rule.** Valid when `sum ≤ 7`.
3. **Picture.** Every value is positive, so a smaller window has a smaller sum.
4. **Template.** Record `best = max(best, r - l + 1)`.

   | r | nums[r] | sum after the add | shrink | l | sum | length | best |
   | --- | --- | --- | --- | --- | --- | --- | --- |
   | 0 | 2 | 2 | | 0 | 2 | 1 | 1 |
   | 1 | 3 | 5 | | 0 | 5 | 2 | 2 |
   | 2 | 1 | 6 | | 0 | 6 | 3 | 3 |
   | 3 | 4 | 10 | remove 2, 3 | 2 | 5 | 2 | 3 |
   | 4 | 2 | 7 | | 2 | 7 | 3 | 3 |
   | 5 | 6 | 13 | remove 1, 4, 2 | 5 | 6 | 1 | 3 |

5. **Result check.** The answer is 3. If every value were above 7, every window would shrink to empty, and `best` would stay 0.

> Valid means the sum is at most 7, a smaller window stays valid because every value is positive, I track the sum, and I record the longest.

## Part 3: The routine, step by step

### Step 1: Setup

#### Track state, never rescan

A loop over the window makes each step O(n) and the whole scan O(n²). So keep a running state, and update it in `add` and `remove`:

| The rule mentions | Track |
| --- | --- |
| A sum | `sum` |
| How often each value appears | a count array or hash map |
| How many different values | the counts, plus `distinct`: +1 when a count goes 0 → 1, −1 when it goes 1 → 0 |
| How many exceptions | `bad`, a count of the exceptions |

#### `remove` undoes exactly what `add` did

The rule reads only the state, so a state that doesn't match the window gives wrong answers.

With `distinct`, add `a`, `a`, `b`: the counts are `a: 2, b: 1`, and `distinct` is 2. Remove one `a`: its count drops to 1, and `distinct` stays 2. Only a count that reaches 0 lowers `distinct`.

A hash map has the same problem with keys. A key left at 0 makes `{c: 0, a: 1, b: 1}` unequal to `{a: 1, b: 1}`. Erase a key when its count reaches 0, as Example D does.

### Step 2: Window rule

This is where all the thinking goes.

#### The rule must be shrink-safe

If a smaller window can be invalid while a bigger one is valid, then an invalid window can turn valid as it grows. Then its start isn't done, and a shrink can throw away the answer.

Negative numbers break this for sums. The longest window with sum at most 3 in `{4, -5, 4}` is the whole array, but the template misses it:

| r | nums[r] | sum | shrink | l | best |
| --- | --- | --- | --- | --- | --- |
| 0 | 4 | 4 | remove 4 | 1 | 0 |
| 1 | -5 | -5 | | 1 | 1 |
| 2 | 4 | -1 | | 1 | 2 |

The 4 at index 0 was removed before the −5 arrived to fix it. For sums with negatives, use [prefix sums](../prefix-sums/GUIDE.md) instead.

#### Only the new element can break the rule

The window was valid before `nums[r]` joined, so any new problem involves `nums[r]`. Check only that element, not the whole state.

For "no repeated letter" in `"abca"`, the add at `r = 3` can only repeat the `a`. So shrink while `cnt['a'] > 1`, and skip the other 25 counts. Example A does this.

#### Budgets count the exceptions

A shrink can't add an exception, so "at most k exceptions" is shrink-safe. Track how many exceptions the window holds, and the window is valid while that count is at most k.

For the longest run of 1s with at most one 0 flipped in `{1, 0, 1, 1, 0, 1}`, track the zeros. Valid means `zeros ≤ 1`, and the answer is 4. Example B counts its exceptions the same way.

#### A fixed size is the rule "size ≤ k"

A window of size at most k only gets smaller as it shrinks, so the rule is shrink-safe. The problem's own condition moves to the record line, as in Example D:

```cpp
for (int r = 0; r < n; r++) {
    add(nums[r]);
    while (r - l + 1 > k) remove(nums[l++]);
    if (r - l + 1 == k) record();
}
```

### Step 3: Picture

#### The "because" is what makes a shrink safe

An invalid `[l, r]` sits inside every later window from start `l`. So under a shrink-safe rule, all of those windows are invalid too, and `l` is done.

With sum at most 7, `[2, 3, 1, 4]` sums to 10. The later windows from the same start, `[2, 3, 1, 4, 2]` and `[2, 3, 1, 4, 2, 6]`, contain it. With positive values, their sums are 12 and 18.

#### A grow-safe rule: negate it, then step back one

"Contains an `a`, a `b`, and a `c`" is grow-safe, not shrink-safe. Its negation, "misses one of them," is shrink-safe: a smaller window can't gain a letter. So run the template on the negation.

After the shrink loop, `[l, r]` misses a letter. But `[l − 1, r]` was valid when `l` last moved, and the rule is grow-safe, so it's still valid. So:

- The shortest valid window that ends at `r` is `[l − 1, r]`, with length `r − l + 2`.
- The valid windows that end at `r` start at `0` through `l − 1`, so there are `l` of them.

Check `l > 0` first. At `l = 0`, `l` never moved, and no window that ends at `r` is valid.

In `"abca"`, at `r = 2` the window `"abc"` has all three. The template shrinks until `l = 1`. So `"abc"`, of length `2 − 1 + 2 = 3`, is the shortest valid window that ends there.

#### Exactly k: at most k minus at most k − 1

"Exactly k" is neither shrink-safe nor grow-safe. A window with exactly k odd numbers can shrink to k − 1 or grow to k + 1. But "at most k" is shrink-safe. Every window with exactly k is counted by "at most k" and not by "at most k − 1":

```cpp
long long exactly(vector<int>& a, int k) { return atMost(a, k) - atMost(a, k - 1); }
```

#### Neither safe: fix one more quantity

Some rules a window can break with a shrink and also with a grow. Fix another quantity, and the rule can become shrink-safe for each fixed value.

"Every letter in the window appears at least k times" can break when a new letter joins, and also when a letter leaves. Fix the number of distinct letters `d`, from 1 to 26. For each `d`, "at most `d` distinct letters" is shrink-safe. Record the windows where all `d` letters appear at least k times.

### Step 4: Template

#### Each element enters once and leaves at most once

`r` moves forward once per step. `l` only moves forward, and never past `r + 1`. So the loop inside a loop does at most 2n moves in total.

#### The empty window must be valid

The shrink loop stops only at a valid window. If even the empty window is invalid, `l` runs past `r`, and the next `remove` reads past the window.

"Product less than k" with `k = 0` has this problem: the empty product is 1, and 1 < 0 is false. Return 0 before the loop when no window can be valid.

#### The condition reads the window after every shrink

The shrink loop stops at the first valid window, so its condition must describe the window after each shrink. A value computed once, before the loop, goes stale.

With `k = 0` on `"AAB"`, a `top` of 2 computed before the loop stops the shrink at `"AB"`. But `"AB"` has a top of 1 and needs 1 change, so the recorded window is invalid. Compute `top` inside the condition, as Example B does.

#### Record after the shrink

Only after the shrink loop is `[l, r]` valid and as long as it can be for this `r`. So the record line goes after it:

| You want | The rule is | Record |
| --- | --- | --- |
| The longest valid window | shrink-safe | `best = max(best, r - l + 1)` |
| The number of valid windows | shrink-safe | `count += r - l + 1` |
| The shortest valid window | grow-safe, negated | `if (l > 0) best = min(best, r - l + 2)` |
| The number of valid windows | grow-safe, negated | `count += l` |

#### Count every valid window that ends at r at once

Every window `[s, r]` with `l ≤ s ≤ r` sits inside the valid `[l, r]`. Under a shrink-safe rule, each one is valid too. So `r − l + 1` valid windows end at `r`.

With sum at most 7, `[1, 4, 2]` sums to 7. So `[4, 2]` and `[2]` are valid too: 3 windows end at the 2.

### Step 5: Result check

#### Decide what "no window works" returns

When no window is valid, the record line never improves the answer. So the answer keeps its start value:

| You want | Start the answer at | No valid window means |
| --- | --- | --- |
| The longest | 0 | `best` stays 0 |
| The shortest | `INT_MAX` | `best` is still `INT_MAX`: return 0, -1, or "" as the problem says |
| A count | 0 | the count stays 0 |

## Part 4: Cost and how to say it

#### Cost = number of moves × cost of one update

`r` moves n times, and `l` moves at most n times. With an O(1) update, the scan is O(n).

- A count array over 26 letters keeps every update O(1).
- A hash map keeps them O(1) on average.
- A rule that checks all 26 counts makes the scan O(26n).
- "Exactly k" runs the scan twice, so it stays O(n).

#### What it's called

| Name | Shape |
| --- | --- |
| Sliding window, variable size | grow every step; shrink while invalid |
| Sliding window, fixed size | grow every step; shrink once the size passes k |
| Two pointers, same direction | the general family: both indices only move forward |

#### In two sentences

> `l` gives up a start once the window breaks a shrink-safe rule, because every later window from that start contains the invalid one. Each element enters once and leaves at most once, so the scan is O(n) instead of O(n²).

## Part 5: Recognizing it

| What you see in the problem | What it usually means |
| --- | --- |
| The longest, shortest, or number of **contiguous** subarrays or substrings with a rule | Sliding window |
| Every window of exactly k elements | A fixed size: the rule is "size ≤ k" |
| "At most k" of something, or "replace up to k" | A budget of exceptions |
| "Contains all of," "at least k" | A grow-safe rule: negate it |
| "Exactly k" of something | At most k − at most (k − 1) |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Subsequences, which don't need to be contiguous | Dynamic programming |
| A sum rule with negative numbers | [Prefix sums](../prefix-sums/GUIDE.md) with a hash map |
| The max or min of every window | [Stack: monotonic](../stack/monotonic/GUIDE.md), with a deque |
| A pair from the two ends of a sorted array | [Two pointers: opposite ends](../two-pointers/opposite-ends/GUIDE.md) |

### The classic loop you'll see elsewhere

For the shortest window, most solutions shrink *while* the window is valid, and record inside the loop:

```cpp
for (int r = 0; r < n; r++) {
    add(nums[r]);
    while (valid()) {
        best = min(best, r - l + 1);
        remove(nums[l++]);
    }
}
```

This is the template on the negated rule. It records each valid `[l, r]` just before the shrink. The template records only the last of them, `[l − 1, r]`, after the loop. That one is the shortest, so both give the same answer.

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Longest Substring Without Repeating Characters | The longest valid window |
| B. Longest Repeating Character Replacement | A budget of exceptions |
| C. Count Substrings That Satisfy K-Constraint I | Count every valid window that ends at `r` |
| D. Permutation in String | A fixed size |
| E. Minimum Size Subarray Sum | A grow-safe rule: the shortest window |
| F. Number of Substrings Containing All Three Characters | A grow-safe rule: the count |
| G. Count Number of Nice Subarrays | Exactly k: two "at most" counts |

### Example A: Longest Substring Without Repeating Characters

[LeetCode 3](https://leetcode.com/problems/longest-substring-without-repeating-characters/): Return the length of the longest substring with no repeated character.
`s = "abba"`

**1. Setup.** Counts of each character, in a hash map.

**2. Window rule.** Valid when no character appears twice. Only `s[r]` can be the repeat, so the check is `cnt[s[r]] > 1`.

**3. Picture.** A smaller window can't gain a repeat, so the rule is shrink-safe.

> Valid means no repeated character, a smaller window stays valid because it can't gain a repeat, I track the counts, and I record the longest.

**4. Template.**

| r | s[r] | shrink | l | window | best |
| --- | --- | --- | --- | --- | --- |
| 0 | a | | 0 | a | 1 |
| 1 | b | | 0 | ab | 2 |
| 2 | b | remove a, b | 2 | b | 2 |
| 3 | a | | 2 | ba | 2 |

```cpp
int lengthOfLongestSubstring(string s) {
    unordered_map<char, int> cnt;
    int l = 0, best = 0;
    for (int r = 0; r < (int)s.size(); r++) {
        cnt[s[r]]++;
        while (cnt[s[r]] > 1) cnt[s[l++]]--;
        best = max(best, r - l + 1);
    }
    return best;
}
```

**5. Result check.** The answer is 2. An empty string never enters the loop, so `best` stays 0.

### Example B: Longest Repeating Character Replacement

[LeetCode 424](https://leetcode.com/problems/longest-repeating-character-replacement/): You can change at most k letters of an uppercase string. Return the longest substring that can end up as one repeated letter.
`s = "AABABBA"`, `k = 1`

**1. Setup.** Letter counts in an array of 26.

**2. Window rule.** A window needs `size − top` changes, where `top` is the count of its most frequent letter. Valid when `size − top ≤ k`.

**3. Picture.** A shrink lowers `size` by 1 and `top` by at most 1, so `size − top` can't grow. The rule is shrink-safe.

> Valid means `size − top ≤ k`, a smaller window stays valid because a shrink lowers `size` by 1 and `top` by at most 1, I track the letter counts, and I record the longest.

**4. Template.**

| r | s[r] | A, B after the add | shrink | l | length | best |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | A | 1, 0 | | 0 | 1 | 1 |
| 1 | A | 2, 0 | | 0 | 2 | 2 |
| 2 | B | 2, 1 | | 0 | 3 | 3 |
| 3 | A | 3, 1 | | 0 | 4 | 4 |
| 4 | B | 3, 2 | remove A, A | 2 | 3 | 4 |
| 5 | B | 1, 3 | | 2 | 4 | 4 |
| 6 | A | 2, 3 | remove B, A | 4 | 3 | 4 |

```cpp
int characterReplacement(string s, int k) {
    int freq[26] = {}, l = 0, best = 0;
    for (int r = 0; r < (int)s.size(); r++) {
        freq[s[r] - 'A']++;
        while (r - l + 1 - *max_element(freq, freq + 26) > k)
            freq[s[l++] - 'A']--;
        best = max(best, r - l + 1);
    }
    return best;
}
```

**5. Result check.** The answer is 4: `"AABA"`, with its `B` changed.

The empty window needs 0 changes, and `k` is at least 0, so the empty window is always valid.

### Example C: Count Substrings That Satisfy K-Constraint I

[LeetCode 3258](https://leetcode.com/problems/count-substrings-that-satisfy-k-constraint-i/): A binary string's substring is good when it has at most k zeros or at most k ones. Count the good substrings.
`s = "10101"`, `k = 1`

**1. Setup.** The state is `zeros` and `ones`.

**2. Window rule.** Valid when `zeros ≤ k` or `ones ≤ k`.

**3. Picture.** A smaller window has no more zeros and no more ones, so the rule is shrink-safe.

> Valid means at most k zeros or at most k ones, a smaller window stays valid because it can't gain either, I track both counts, and I record `r − l + 1`.

**4. Template.**

| r | s[r] | zeros, ones after the add | shrink | l | windows ending at r | count |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 1 | 0, 1 | | 0 | 1 | 1 |
| 1 | 0 | 1, 1 | | 0 | 2 | 3 |
| 2 | 1 | 1, 2 | | 0 | 3 | 6 |
| 3 | 0 | 2, 2 | remove 1 | 1 | 3 | 9 |
| 4 | 1 | 2, 2 | remove 0 | 2 | 3 | 12 |

```cpp
int countKConstraintSubstrings(string s, int k) {
    int l = 0, zeros = 0, ones = 0, count = 0;
    for (int r = 0; r < (int)s.size(); r++) {
        if (s[r] == '0') zeros++;
        else ones++;
        while (zeros > k && ones > k) {
            if (s[l] == '0') zeros--;
            else ones--;
            l++;
        }
        count += r - l + 1;
    }
    return count;
}
```

**5. Result check.** The answer is 12.

`k` is at least 1, so every single character is good. The count is never 0 for a non-empty string.

### Example D: Permutation in String

[LeetCode 567](https://leetcode.com/problems/permutation-in-string/): Does `s2` contain a substring that's a rearrangement of `s1`?
`s1 = "ab"`, `s2 = "eidbaooo"`

**1. Setup.** Letter counts of `s1` in `original`, and of the window in `window`. A count that drops to 0 is erased, so map `==` sees only the letters present.

**2. Window rule.** The size is at most `s1.size()`. The window matches when `window == original`.

**3. Picture.** A smaller window is still at most `s1.size()` long, so the rule is shrink-safe. A window shorter than `s1` can't match, because its counts add up to less.

> Valid means the size is at most `s1.size()`, a smaller window stays valid because it's shorter, I track the window's letter counts, and I record a match with `original`.

**4. Template.**

| r | s2[r] | shrink | l | window | match? |
| --- | --- | --- | --- | --- | --- |
| 0 | e | | 0 | e | no |
| 1 | i | | 0 | ei | no |
| 2 | d | remove e | 1 | id | no |
| 3 | b | remove i | 2 | db | no |
| 4 | a | remove d | 3 | ba | yes: return true |

```cpp
bool checkInclusion(string s1, string s2) {
    int l = 0;
    unordered_map<char,int> original;
    for (char c : s1) original[c]++;
    unordered_map<char,int> window;

    for (int r = 0; r < s2.size(); r++) {
        window[s2[r]]++;
        while (r - l + 1 > s1.size()) {
            window[s2[l]]--;
            if (window[s2[l]] == 0) window.erase(s2[l]);
            l++;
        }

        if (original == window) return true;
    }

    return false;
}
```

**5. Result check.** The answer is true: `"ba"` starts at index 3.

If no window matches, the loop ends and returns false. If `s1` is longer than `s2`, no window reaches its size, so the answer is false.

### Example E: Minimum Size Subarray Sum

[LeetCode 209](https://leetcode.com/problems/minimum-size-subarray-sum/): All values are positive. Return the length of the shortest subarray with sum at least `target`, or 0 if there is none.
`target = 7`, `nums = {2, 3, 1, 2, 4, 3}`

**1. Setup.** The state is the window's sum.

**2. Window rule.** "Sum ≥ target" is grow-safe, so negate it. Valid means `sum < target`.

**3. Picture.** Every value is positive, so a smaller window has a smaller sum, and "sum < target" is shrink-safe. After the shrink loop, `[l − 1, r]` reaches `target`.

> Valid means `sum < target`, a smaller window stays valid because every value is positive, I track the sum, and I record `r − l + 2` when `l > 0`.

**4. Template.**

| r | nums[r] | sum after the add | shrink | l | shortest reaching target, ending at r | best |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 2 | 2 | | 0 | none | — |
| 1 | 3 | 5 | | 0 | none | — |
| 2 | 1 | 6 | | 0 | none | — |
| 3 | 2 | 8 | remove 2 | 1 | 2 3 1 2 (4) | 4 |
| 4 | 4 | 10 | remove 3, 1 | 3 | 1 2 4 (3) | 3 |
| 5 | 3 | 9 | remove 2, 4 | 5 | 4 3 (2) | 2 |

```cpp
int minSubArrayLen(int target, vector<int>& nums) {
    int l = 0, sum = 0, best = INT_MAX;
    for (int r = 0; r < (int)nums.size(); r++) {
        sum += nums[r];
        while (sum >= target) sum -= nums[l++];
        if (l > 0) best = min(best, r - l + 2);
    }
    return best == INT_MAX ? 0 : best;
}
```

**5. Result check.** The answer is 2: `{4, 3}`.

If the whole array sums to less than `target`, `l` never moves. `best` stays `INT_MAX`, and the function returns 0.

### Example F: Number of Substrings Containing All Three Characters

[LeetCode 1358](https://leetcode.com/problems/number-of-substrings-containing-all-three-characters/): Count the substrings that contain at least one `a`, one `b`, and one `c`.
`s = "abcabc"`

**1. Setup.** Counts of `a`, `b`, and `c`.

**2. Window rule.** "Has all three" is grow-safe, so negate it. Valid means the window misses at least one letter.

**3. Picture.** After the shrink loop, every start from `0` to `l − 1` gives a window with all three that ends at `r`.

> Valid means the window misses a letter, a smaller window stays valid because it can't gain one, I track the three counts, and I record `l`.

**4. Template.**

| r | s[r] | l after the shrink | windows with all three, ending at r | total |
| --- | --- | --- | --- | --- |
| 0 | a | 0 | 0 | 0 |
| 1 | b | 0 | 0 | 0 |
| 2 | c | 1 | 1 | 1 |
| 3 | a | 2 | 2 | 3 |
| 4 | b | 3 | 3 | 6 |
| 5 | c | 4 | 4 | 10 |

```cpp
int numberOfSubstrings(string s) {
    int cnt[3] = {}, l = 0, total = 0;
    for (int r = 0; r < (int)s.size(); r++) {
        cnt[s[r] - 'a']++;
        while (cnt[0] > 0 && cnt[1] > 0 && cnt[2] > 0) cnt[s[l++] - 'a']--;
        total += l;                       // starts 0..l-1 all give a window with all three
    }
    return total;
}
```

**5. Result check.** The answer is 10. If a letter never appears, `l` never moves, and every step adds 0.

### Example G: Count Number of Nice Subarrays

[LeetCode 1248](https://leetcode.com/problems/count-number-of-nice-subarrays/): Count the subarrays with exactly k odd numbers.
`nums = {1, 1, 2, 1, 1}`, `k = 3`

**1. Setup.** `odd`, the number of odd values in the window.

**2. Window rule.** "Exactly 3" is neither shrink-safe nor grow-safe. So count "at most 3" and "at most 2", and subtract.

**3. Picture.** A smaller window can't hold more odd numbers, so "at most" is shrink-safe.

> Valid means at most k odd numbers, a smaller window stays valid because it can't gain one, I track that count, and I record `r − l + 1`, done twice.

**4. Template.** At most 3, then at most 2:

| r | nums[r] | l (≤ 3) | windows (≤ 3) | total (≤ 3) | l (≤ 2) | windows (≤ 2) | total (≤ 2) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 1 | 0 | 1 | 1 | 0 | 1 | 1 |
| 1 | 1 | 0 | 2 | 3 | 0 | 2 | 3 |
| 2 | 2 | 0 | 3 | 6 | 0 | 3 | 6 |
| 3 | 1 | 0 | 4 | 10 | 1 | 3 | 9 |
| 4 | 1 | 1 | 4 | 14 | 2 | 3 | 12 |

```cpp
long long atMost(vector<int>& nums, int k) {
    if (k < 0) return 0;
    long long total = 0;
    int l = 0, odd = 0;
    for (int r = 0; r < (int)nums.size(); r++) {
        odd += nums[r] % 2;
        while (odd > k) odd -= nums[l++] % 2;
        total += r - l + 1;               // every window ending at r with start >= l
    }
    return total;
}

int numberOfSubarrays(vector<int>& nums, int k) {
    return atMost(nums, k) - atMost(nums, k - 1);
}
```

**5. Result check.** 14 − 12 = 2: `{1, 1, 2, 1}` and `{1, 2, 1, 1}`.

At `k = 0`, the second call asks for at most −1 odd numbers. Even the empty window breaks that, so the `k < 0` guard returns 0.

## Part 7: Checklist

**Setup**

- [ ] The rule is an O(1) check from tracked state, not a rescan of the window.
- [ ] `remove` undoes exactly what `add` did, including counts that drop to zero.

**Window rule**

- [ ] The rule is shrink-safe. If negatives can appear in a sum rule, use prefix sums instead.

**Picture**

- [ ] You can say why every start that `l` passes is done.
- [ ] A grow-safe rule is negated, and "exactly k" is at most k − at most (k − 1).

**Template**

- [ ] The empty window is valid, or the code returns before the loop.
- [ ] Anything the condition reads, like the top count, is computed inside the condition.
- [ ] The record line comes after the shrink loop and matches the goal.

**Result check**

- [ ] "No window works" returns the value the problem asks for, not `INT_MAX`.

## Part 8: Self-test

<details>
<summary>1. The window is invalid. Why is it safe to give up start <code>l</code> for good?</summary>

Every later window from `l` contains `[l, r]`. Under a shrink-safe rule, a window that contains an invalid one is invalid too. So no window from `l` can be valid again.
</details>

<details>
<summary>2. Why is the scan O(n) when it has a loop inside a loop?</summary>

`r` moves n times in total, and `l` moves at most n times in total. The inner loop doesn't restart; it continues from wherever `l` stopped.
</details>

<details>
<summary>3. Why does <code>count += r - l + 1</code> count every valid window that ends at r?</summary>

Every window `[s, r]` with `l ≤ s ≤ r` sits inside the valid `[l, r]`. Under a shrink-safe rule, each one is valid, and there are `r − l + 1` of them.
</details>

<details>
<summary>4. Find the longest subarray with sum at most k, and values can be negative. Does the template work?</summary>

No: the rule isn't shrink-safe. On `{4, -5, 4}` with k = 3, the template removes the first 4 before the −5 arrives, and it misses the whole array. Use prefix sums.
</details>

<details>
<summary>5. Find the shortest subarray with at least k odd numbers. Which rule goes into the template, and where is the answer?</summary>

"At least k odd numbers" is grow-safe, so negate it: valid means fewer than k odd numbers. After the shrink loop, `[l − 1, r]` has at least k, and it's the shortest such window that ends at `r`. Record `r − l + 2` when `l > 0`.
</details>

<details>
<summary>6. After the negation, why is <code>[l − 1, r]</code> valid for the original rule?</summary>

`l` last moved because `[l − 1, r']` met the original rule at some earlier `r' ≤ r`. That rule is grow-safe, so the longer `[l − 1, r]` still meets it.
</details>

<details>
<summary>7. Why must the empty window be valid?</summary>

The shrink loop stops only at a valid window. If the empty window is invalid, `l` passes `r`, and the next `remove` reads outside the window. "At most −1 odd numbers" is one example.
</details>

<details>
<summary>8. Why can't "exactly k" go into the template directly?</summary>

It isn't shrink-safe: a window with exactly k odd numbers can shrink to k − 1. "At most k" is shrink-safe, and exactly k = at most k − at most (k − 1).
</details>

<details>
<summary>9. Find the longest substring where every letter appears at least k times. Sliding window?</summary>

Not directly. A new letter can break the rule, and a letter that leaves can break it too, so it's neither shrink-safe nor grow-safe. Fix the number of distinct letters, from 1 to 26, and each pass becomes a shrink-safe window.
</details>

<details>
<summary>10. Find the max of every window of size k. Why can't one variable track the max?</summary>

`remove` must undo `add`. When the max leaves the window, one variable can't tell you the next max without a rescan. That needs a monotonic deque instead.
</details>

<details>
<summary>11. "At most k characters differ from the window's most common letter": valid when <code>size − top ≤ k</code>. Is it shrink-safe? Why?</summary>

Yes. A shrink lowers the size by 1 and the top count by at most 1, so `size − top` can't grow.
</details>

<details>
<summary>12. With a distinct count, why does <code>remove</code> lower <code>distinct</code> only when a count reaches 0?</summary>

`distinct` counts letters with a count above 0. A letter whose count drops from 2 to 1 is still in the window, so `distinct` must stay the same.
</details>

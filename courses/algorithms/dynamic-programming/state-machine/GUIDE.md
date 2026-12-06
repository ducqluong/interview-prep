# Dynamic Programming: State Machine

## The whole idea

```
modes:  up    (the last move went up)
        down  (the last move went down)

        a rise:  up   ← down + 1
        a fall:  down ← up + 1

nums:   1   5   4   3   8   8   2
up:     1   2   2   2   4   4   4
down:   1   1   3   3   3   3   5
```

Some problems walk through a line one step at a time, and at each step you're in one of a few *modes*: holding a stock or not, having used your one deletion or not, the last move up or down. A state machine DP keeps one value per mode at each step: `dp[i][mode]`. Each step, every mode's new value comes from the modes that can move into it, along the arrows of a small diagram. Drawing that diagram first is most of the work. After that, the fill is the same loop every time.

**What are the modes, and which moves lead from one mode to another?**

| Word | Meaning |
| --- | --- |
| Mode | One of a few situations you can be in after a step |
| Move | An arrow from one mode to another, taken at a step, with its gain or cost |
| Staying | A move from a mode to itself |
| Starting mode | The modes you can be in before the first step, with their values |
| Impossible | A mode you can't be in yet, marked so nothing is built on it |

## Part 1: Intuition

### A traffic light's log

A traffic light is always red, yellow, or green, and it can only switch in certain ways: green to yellow, yellow to red, red to green. To find the best way to run the light over a day, keep one number for each color: the best result so far if it's that color now. Each minute, a color's new number comes only from the colors that can switch into it. Three numbers per minute replace every possible schedule.

### What made it work

The brute force tries every sequence of actions: exponentially many. Two histories that end in the same mode allow exactly the same future, so only the better one matters.

1. **The mode is everything the future needs.** Once you know you're holding a stock, it doesn't matter when you bought it, only the best result while holding. So one value per mode is enough.
2. **The arrows limit the choices.** Each mode's new value reads a few modes from the previous step. With k modes, a step costs O(k²) at most, and usually O(k).

## Part 2: The template and the routine

### The template

```cpp
vector<long long> dp(K, /* impossible */);
// fill the starting modes
for (int i = 0; i < n; i++) {
    vector<long long> next(K, /* impossible */);
    // for each move from mode p to mode m at step i:
    //     next[m] = best(next[m], dp[p] + gain of the move)
    dp = next;
}
return /* the best over the modes allowed at the end */;
```

After step i, each mode's value is the best over every history of the first i steps that ends in that mode.

### The routine

1. **Setup.** Name the modes, and fill the values before the first step.
2. **Key piece.** The arrows between modes, each with what it gains or costs at step i. This is where all the thinking goes.
3. **Picture.** The diagram of modes and arrows, then a table with one row per mode.
4. **Template.** Each step, build every mode's new value from the old values.
5. **Result check.** Take the best over the modes allowed at the end.

Before any code, fill in one sentence:

```cpp
// The modes are ___, a step moves ___, and the answer is the best of ___ at the end.
```

### One run

[Wiggle Subsequence, LeetCode 376](https://leetcode.com/problems/wiggle-subsequence/). A wiggle sequence's differences strictly alternate between positive and negative. Return the length of the longest wiggle subsequence.
`nums = {1, 5, 4, 3, 8, 8, 2}`

1. **Setup.** The modes are `up`, the longest wiggle so far whose last move went up, and `down`. One element counts as both: `up = down = 1`.
2. **Key piece.** A rise can extend a sequence that last went down: `up = down + 1`. A fall extends one that last went up: `down = up + 1`. An equal element changes nothing.
3. **Picture.** The diagram and table drawn above. The second fall, 4 to 3, gives `down = up + 1 = 3` again: two falls in a row can't both count.
4. **Template.** Each step reads the values from the step before. Here each element changes only one mode, so updating in place reads the right old value.
5. **Result check.** The answer is the larger mode at the end: 5, as in `1 5 3 8 2`.

> The modes are up and down, a rise moves down to up and a fall moves up to down, and the answer is the best of both at the end.

```cpp
int wiggleMaxLength(vector<int>& nums) {
    int up = 1, down = 1;
    for (int i = 1; i < (int)nums.size(); i++) {
        if (nums[i] > nums[i - 1]) up = down + 1;
        else if (nums[i] < nums[i - 1]) down = up + 1;
    }
    return max(up, down);
}
```

## Part 3: The routine, step by step

### Step 1: Setup

#### A mode is what the next step needs to know

Ask what the future depends on: whether you hold something, how many of a limited action you've used, what the last element was. Each answer is a mode. If two situations allow exactly the same moves from here on, they're the same mode.

#### Modes you can't start in are impossible

Before the first step, you can't be holding a stock or have finished a trade. Start those modes at "impossible," a very negative value for a maximum, so no arrow builds on them. Starting them at 0 invents a free past.

### Step 2: Key piece

This is where all the thinking goes.

#### Draw the diagram, then read the formulas off it

Draw each mode as a circle and each allowed move as an arrow, labeled with what it gains or costs at step i. Each mode's new value is the best over the arrows coming into it. Every formula in the code is one arrow.

#### Common modes

| The problem has | Modes |
| --- | --- |
| Buy and sell | holding, not holding, and resting if there's a cooldown |
| One special action allowed, like a deletion | used, not used yet |
| At most k of something | the count used so far: k + 1 modes per holding mode |
| A sign or a direction | positive and negative, or up and down |
| A choice per position that affects the next one | each option at position i: swapped or not |

### Step 3: Picture

Draw the diagram once. Then make a table with a column per step and a row per mode, and fill it column by column. Each cell reads only the previous column, along the arrows.

### Step 4: Template

#### Build the next step from a copy

If two modes read each other, updating one in place changes what the other reads. Compute all the new values from the old ones first, then replace them. When a step changes only one mode, as in the one run, in-place is safe, but a copy is never wrong.

#### Store values, not a full table

Each step reads only the previous step, so K variables are enough: O(K) space.

### Step 5: Result check

#### The right modes at the end

Not every mode is allowed to end: a stock still held at the end is worth less than one sold. Take the best over the modes the problem accepts.

#### At least one element

If the answer can't be empty, like a subarray with at least one element, make sure no mode can stay at its "nothing chosen" value to the end (Example A).

## Part 4: Cost and how to say it

#### Cost = steps × arrows

n steps with a constant number of modes and arrows is O(n) time and O(1) space. With k counted actions, it's O(n × k).

#### What it's called

| Name | Shape |
| --- | --- |
| State machine DP | one value per mode per step |
| The stock problems | holding and not holding |
| Kadane's algorithm | the simplest one: one mode, "a subarray ends here" |

#### In two sentences

> Each step keeps the best value for each of a few modes, and each mode's new value comes from the modes that can move into it along a small diagram of allowed moves. With K modes, n steps cost O(n × K) and need only K values at a time.

## Part 5: Recognizing it

| What you see in the problem | It's state machine DP |
| --- | --- |
| Buy, sell, hold, cooldown, fee | holding and not holding |
| At most one deletion, skip, or flip | used and not used |
| Rules on what can follow what | the last element is the mode |
| A product's sign or a direction | positive and negative |
| A choice at each index that constrains the next | each option is a mode |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Only one mode: a value for each prefix | [DP: linear](../linear/GUIDE.md) |
| The modes are subsets of many items | [DP: bitmask](../bitmask/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Maximum Subarray Sum with One Deletion | A one-time action: used or not |
| B. Maximum Length of Subarray With Positive Product | The sign is the mode |
| C. Minimum Swaps To Make Sequences Increasing | A choice at each index is the mode |

### Example A: Maximum Subarray Sum with One Deletion

[LeetCode 1186](https://leetcode.com/problems/maximum-subarray-sum-with-one-deletion/). Return the largest sum of a non-empty subarray after deleting at most one element from it. The subarray must keep at least one element.
`arr = {1, -2, 0, 3}`

**1. Setup.** The modes, for subarrays ending at i: `keep`, no element deleted, and `del`, one element deleted. At the first element, `keep = arr[0]`, and `del` is impossible, since deleting the only element leaves nothing.

**2. Key piece.**

```
keep ← keep + x,  or start fresh at x
del  ← del + x,   or keep (delete x itself)
```

**3. Picture.**

| x | 1 | −2 | 0 | 3 |
| --- | --- | --- | --- | --- |
| keep | 1 | −1 | 0 | 3 |
| del | - | 1 | 1 | 4 |

The 4 is `1 −2 0 3` with −2 deleted.

> The modes are keep and del, a step adds x to either or deletes x from keep into del, and the answer is the best of both at any step.

**4. Template.**

```cpp
int maximumSum(vector<int>& arr) {
    const int NONE = INT_MIN / 2;                    // impossible, safe to add to
    int keep = arr[0], del = NONE, best = arr[0];
    for (int i = 1; i < (int)arr.size(); i++) {
        int x = arr[i];
        int nextDel = max(del + x, keep);
        int nextKeep = max(keep + x, x);
        keep = nextKeep; del = nextDel;
        best = max({best, keep, del});
    }
    return best;
}
```

**5. Result check.** The answer is 4. A subarray can end anywhere, so the best is taken at every step. With `arr = {-1, -1, -1, -1}`, `del` at step 1 is `keep = -1`: one element left after deleting the other, so the answer is −1, never an empty 0. `INT_MIN / 2` stays impossible after adding a value, without overflowing.

### Example B: Maximum Length of Subarray With Positive Product

[LeetCode 1567](https://leetcode.com/problems/maximum-length-of-subarray-with-positive-product/). Return the length of the longest subarray whose product is positive.
`nums = {0, 1, -2, -3, -4}`

**1. Setup.** The modes, for subarrays ending at i: `pos`, the longest with a positive product, and `neg`, the longest with a negative product. 0 means none. Both start at 0.

**2. Key piece.**

```
x > 0:   pos ← pos + 1           neg ← neg + 1, if neg exists
x < 0:   pos ← neg + 1, if neg exists      neg ← pos + 1
x = 0:   pos ← 0                 neg ← 0
```

A negative number swaps the modes. A zero ends every subarray.

**3. Picture.**

| x | 0 | 1 | −2 | −3 | −4 |
| --- | --- | --- | --- | --- | --- |
| pos | 0 | 1 | 0 | 3 | 2 |
| neg | 0 | 0 | 2 | 1 | 4 |

The 3 is `1 −2 −3`.

> The modes are pos and neg, a positive number extends both, a negative one swaps them, and the answer is the best pos at any step.

**4. Template.**

```cpp
int getMaxLen(vector<int>& nums) {
    int pos = 0, neg = 0, best = 0;
    for (int x : nums) {
        if (x > 0) { pos = pos + 1; neg = neg ? neg + 1 : 0; }
        else if (x < 0) { int p = pos; pos = neg ? neg + 1 : 0; neg = p + 1; }
        else { pos = 0; neg = 0; }
        best = max(best, pos);
    }
    return best;
}
```

**5. Result check.** The answer is 3. `neg ? neg + 1 : 0` matters: with no negative subarray ending before x, there's nothing for x to extend, and `0 + 1` would invent one. The negative case saves `pos` first because both modes read each other.

### Example C: Minimum Swaps To Make Sequences Increasing

[LeetCode 801](https://leetcode.com/problems/minimum-swaps-to-make-sequences-increasing/). You can swap `nums1[i]` with `nums2[i]` at any index. Return the fewest swaps that make both arrays strictly increasing. An answer always exists.
`nums1 = {1, 3, 5, 4}`, `nums2 = {1, 2, 3, 7}`

**1. Setup.** The modes at index i: `keep`, index i not swapped, and `swap`, index i swapped, each holding the fewest swaps so far. At index 0, `keep = 0` and `swap = 1`.

**2. Key piece.** Index i can follow i − 1 in the same mode if each array is increasing as is: `nums1[i − 1] < nums1[i]` and `nums2[i − 1] < nums2[i]`. It can follow in the other mode if crossing works: `nums1[i − 1] < nums2[i]` and `nums2[i − 1] < nums1[i]`. Swapping index i adds 1.

```
same order:  keep ← keep      swap ← swap + 1
crossed:     keep ← swap      swap ← keep + 1
```

**3. Picture.**

| i | 0 | 1 | 2 | 3 |
| --- | --- | --- | --- | --- |
| allowed | | same and crossed | same and crossed | crossed only |
| keep | 0 | 0 | 0 | 2 |
| swap | 1 | 1 | 2 | 1 |

At index 3, 5 then 4 isn't increasing, so only crossing works: swap index 3 after keeping index 2, for 1 swap.

> The modes are keep and swap at index i, a step moves by the same order or crossed, and the answer is the best of both at the end.

**4. Template.**

```cpp
int minSwap(vector<int>& nums1, vector<int>& nums2) {
    int keep = 0, swap = 1;
    for (int i = 1; i < (int)nums1.size(); i++) {
        int nextKeep = INT_MAX, nextSwap = INT_MAX;
        if (nums1[i - 1] < nums1[i] && nums2[i - 1] < nums2[i]) {
            nextKeep = min(nextKeep, keep);
            nextSwap = min(nextSwap, swap + 1);
        }
        if (nums1[i - 1] < nums2[i] && nums2[i - 1] < nums1[i]) {
            nextKeep = min(nextKeep, swap);
            nextSwap = min(nextSwap, keep + 1);
        }
        keep = nextKeep; swap = nextSwap;
    }
    return min(keep, swap);
}
```

**5. Result check.** The answer is 1. The problem promises that at least one rule holds at every index, so neither mode is left at `INT_MAX` to be added to. Both rules can hold at once, and then each mode takes the better of its two arrows.

## Part 7: Checklist

**Setup**

- [ ] Each mode is something the next step needs to know.
- [ ] Modes you can't start in begin as impossible.

**Key piece**

- [ ] The diagram is drawn, and each formula is one arrow.

**Picture**

- [ ] You can fill the table one step at a time, one row per mode.

**Template**

- [ ] New values are computed from old ones before any is replaced.
- [ ] Impossible values can't overflow when added to.

**Result check**

- [ ] The answer is the best over the modes allowed at the end.
- [ ] No empty answer survives when at least one element is required.

## Part 8: Self-test

<details>
<summary>1. What makes something a mode?</summary>

It changes what the next step can do. Two situations that allow the same moves from here on are the same mode.
</details>

<details>
<summary>2. Why start some modes as impossible instead of 0?</summary>

You can't be in them before the first step. Zero would let a move build on a past that never happened, like selling a stock you never bought.
</details>

<details>
<summary>3. When does updating in place give the wrong answer?</summary>

When two modes read each other in the same step. The first update changes a value the second still needs from before.
</details>

<details>
<summary>4. How do you handle "at most k" of an action?</summary>

Add the count used so far to the mode: k + 1 values for each other mode.
</details>

<details>
<summary>5. Which modes give the answer?</summary>

Only those the problem allows at the end, like not holding a stock. For a subarray that can end anywhere, track the best at every step.
</details>

<details>
<summary>6. The rule depends on how many times you've done something so far, which can be anything up to n. Still a few modes?</summary>

Not a few: the count becomes an index, `dp[i][count]`, with n + 1 values. That's fine when n is small, and it's the same idea as knapsack's capacity.
</details>

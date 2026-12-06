# Stack: Monotonic

## The whole idea

```
nums:          2   1   5   3   4
next greater:  5   5   -1  4   -1

stack before 5 arrives:   2 1     (each is still waiting)
5 arrives:                pops 1, then 2: 5 is the answer for both
```

Each element waits for the first element after it that's bigger. Keep the waiting elements on a stack. When a new element arrives, it answers every waiting element smaller than it, and those leave. Whatever is left is still waiting, and its values are in decreasing order from bottom to top, which is why the stack is called monotonic. Every element is pushed once and popped at most once: O(n) instead of O(n²).

**What is each element waiting for, and when does a new element resolve it?**

| Word | Meaning |
| --- | --- |
| Waiting | An element whose answer hasn't arrived yet; it sits on the stack |
| Resolve | A new element is the answer for the top, so the top is popped |
| Monotonic | The stack's values only go one way, decreasing or increasing, from bottom to top |
| Boundary | The nearest element on one side that's bigger (or smaller) |
| Span | How far an element's influence reaches before it hits a boundary |

## Part 1: Intuition

### People in a line, looking right

People stand in a line, each looking to the right for the first person taller than them. A short person who arrives hides nobody, but a tall person who arrives is "the first taller person" for everyone shorter who's still looking. Once someone has found their answer, they stop looking for good.

So the people still looking always form a staircase that goes down to the right: if a taller person stood to the right of a shorter one, the shorter one would already have their answer.

### What made it work

The brute force scans forward from each element to find its answer: O(n²). Elements that can never be anyone's answer get scanned again and again.

1. **A resolved element never matters again.** Its answer is final, so popping it loses nothing.
2. **Each element is pushed once and popped at most once,** so the inner `while` loop does at most n pops across the whole scan. That's O(n) total.

## Part 2: The template and the routine

### The template

```cpp
vector<int> answer(n, -1);
stack<int> st;                           // indices; their values decrease from bottom to top
for (int i = 0; i < n; i++) {
    while (!st.empty() && nums[st.top()] < nums[i]) {
        answer[st.top()] = nums[i];      // nums[i] resolves the top
        st.pop();
    }
    st.push(i);                          // nums[i] starts waiting
}
// indices still on the stack never found an answer
```

The stack's values are always in order from bottom to top, and it holds exactly the elements still waiting for their answer.

### The routine

1. **Setup.** Next or previous? Greater or smaller? Store indices.
2. **Key piece.** The pop condition: when does a new element resolve the top, and how are ties handled?
3. **Picture.** Draw the stack as a staircase after each element.
4. **Template.** Record answers while popping (next), or read the top after popping (previous).
5. **Result check.** Elements left on the stack have no answer.

Before any code, fill in one sentence:

```cpp
// Each item waits for ___; the new element resolves it when ___.
```

### One run

For each element of `nums = {2, 1, 5, 3, 4}`, find the next greater value, or −1.

1. **Setup.** Next greater, so pop when the new element is bigger. Store indices.
2. **Key piece.** The top is resolved when `nums[top] < nums[i]`.
3. **Picture.** The stack stays a downward staircase.
4. **Template.**

   | i | nums[i] | resolves | stack after (values) | answer |
   | --- | --- | --- | --- | --- |
   | 0 | 2 | | 2 | -1 -1 -1 -1 -1 |
   | 1 | 1 | | 2 1 | -1 -1 -1 -1 -1 |
   | 2 | 5 | 1, then 2 | 5 | 5 5 -1 -1 -1 |
   | 3 | 3 | | 5 3 | 5 5 -1 -1 -1 |
   | 4 | 4 | 3 | 5 4 | 5 5 -1 4 -1 |

5. **Result check.** 5 and 4 are still waiting at the end, so their answers stay −1.

> Each item waits for the next greater value; the new element resolves it when it's bigger.

## Part 3: The routine, step by step

### Step 1: Setup

#### Store indices, not values

An index gives you both the value (`nums[i]`) and the position, which you need for distances, spans, and writing the answer in the right place.

#### Four directions, one loop

| You want | Pop while the top is | The stack keeps values |
| --- | --- | --- |
| Next greater | smaller than `nums[i]` | decreasing |
| Next smaller | bigger than `nums[i]` | increasing |
| Previous greater | ≤ `nums[i]`, then the top is the answer | decreasing |
| Previous smaller | ≥ `nums[i]`, then the top is the answer | increasing |

### Step 2: Key piece

This is where all the thinking goes.

#### The pop condition decides ties

`<` versus `<=` decides whether an equal value resolves the top. For "next strictly greater," an equal value doesn't count, so pop only on `<`. For "next greater or equal," pop on `<=`. Plug in two equal values and check the answer, just like the tie rule in binary search.

#### "Next" answers are written while popping; "previous" answers are read after

For the next greater, the new element is the answer for each element it pops. For the previous greater, pop everything that isn't greater; whatever is left on top is the answer for the new element.

#### One pass gives both boundaries

When an element is popped by `i`, two things are known at once: `i` is its first boundary on the right, and the new top is its first boundary on the left. Everything between those two boundaries is where it's the biggest (or smallest). Spans and histograms use this.

### Step 3: Picture

Draw the stack as bars after each element, like the people in line. The bars should always go one direction. A new tall bar knocks down every shorter bar at the end of the staircase, and each bar it knocks down has just found its answer.

### Step 4: Template

#### Circular arrays: go around twice

When the array wraps around, loop `i` from 0 to 2n − 1 and use `nums[i % n]`. The second lap lets the elements near the end find answers near the start. Only push during the first lap.

#### A window's max: a deque that also expires from the front

To get the max of every window, keep the candidates in a deque with decreasing values. New elements pop smaller ones from the back, as usual. The front is the current max, and it's removed when it slides out of the window (Example D).

#### Counting contributions: each element owns a range

"Sum over all subarrays of the min" doesn't need every subarray. Each element is the min of exactly `left × right` subarrays, where `left` and `right` are how far it reaches before a smaller element on each side. Add `value × left × right` (Example C).

### Step 5: Result check

#### Leftovers have no answer

Indices still on the stack at the end never met a resolver. Initialize the answer array with the "none" value the problem wants, like −1 or 0, so they're already correct.

#### Ties must be counted once

When counting contributions, use a strict comparison on one side and a non-strict one on the other. Otherwise a subarray with two equal minimums is counted twice or not at all.

## Part 4: Cost and how to say it

#### Cost = one push and at most one pop per element

The `while` loop looks nested, but across the whole scan it pops at most n times: O(n) time and O(n) space.

#### What it's called

| Name | Shape |
| --- | --- |
| Monotonic stack | next or previous greater or smaller |
| Monotonic deque | the max or min of a sliding window |
| Contribution technique | sum over subarrays of their min or max |

#### In two sentences

> Elements wait on a stack until a later element resolves them, so the stack only ever holds the unresolved ones, whose values stay in order. Each element is pushed once and popped at most once, so every next or previous greater or smaller element is found in O(n).

## Part 5: Recognizing it

| What you see in the problem | It's a monotonic stack |
| --- | --- |
| The next or previous greater or smaller element | One pass, the matching pop condition |
| How many days until something bigger | The distance `i - top` at pop time |
| The largest rectangle, or how far an element reaches | Boundaries on both sides |
| The smallest number after removing digits | Pop while the result gets better and a budget remains |
| The max or min of every window | A monotonic deque |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Brackets and nesting | [Stack: matching](../matching/GUIDE.md) |
| The k largest overall, not the next larger | [Heaps: top k](../../heaps/top-k/GUIDE.md) |
| A window rule that isn't about the max or min | [Sliding window](../../sliding-window/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Next Greater Node In Linked List | The template on a list's values |
| B. Find the Most Competitive Subsequence | Pop while it improves the result, within a budget |
| C. Sum of Subarray Ranges | Contributions from both boundaries |
| D. Longest Continuous Subarray With Absolute Diff ≤ Limit | Two monotonic deques inside a sliding window |

### Example A: Next Greater Node In Linked List

[LeetCode 1019](https://leetcode.com/problems/next-greater-node-in-linked-list/). For each node, return the value of the first later node with a strictly larger value, or 0.
`head = 2 → 7 → 4 → 3 → 5`

**1. Setup.** Copy the values into an array: `{2, 7, 4, 3, 5}`. Next greater, indices on the stack.

**2. Key piece.** Pop while the top's value is smaller than the new value. Equal doesn't count.

**3. Picture.** The stack holds a decreasing staircase of values still waiting.

> Each item waits for the next strictly greater value; the new element resolves it when it's bigger.

**4. Template.**

| i | value | resolves | stack after (values) | answer |
| --- | --- | --- | --- | --- |
| 0 | 2 | | 2 | 0 0 0 0 0 |
| 1 | 7 | 2 | 7 | 7 0 0 0 0 |
| 2 | 4 | | 7 4 | 7 0 0 0 0 |
| 3 | 3 | | 7 4 3 | 7 0 0 0 0 |
| 4 | 5 | 3, then 4 | 7 5 | 7 0 5 5 0 |

```cpp
vector<int> nextLargerNodes(ListNode* head) {
    vector<int> vals;
    for (ListNode* p = head; p; p = p->next) vals.push_back(p->val);
    vector<int> answer(vals.size(), 0);
    stack<int> st;
    for (int i = 0; i < (int)vals.size(); i++) {
        while (!st.empty() && vals[st.top()] < vals[i]) {
            answer[st.top()] = vals[i];
            st.pop();
        }
        st.push(i);
    }
    return answer;
}
```

**5. Result check.** The answer is `{7, 0, 5, 5, 0}`. Starting the answers at 0 handles the leftovers.

### Example B: Find the Most Competitive Subsequence

[LeetCode 1673](https://leetcode.com/problems/find-the-most-competitive-subsequence/). Return the lexicographically smallest subsequence of length k.
`nums = {2, 4, 3, 3, 5, 4, 9, 6}`, `k = 4`

**1. Setup.** The stack holds the subsequence built so far, by value.

**2. Key piece.** A smaller new value should replace a bigger value at the end, since an earlier position matters more. But only while enough elements remain to still reach length k: `stack size − 1 + elements left ≥ k`.

**3. Picture.** The stack stays increasing wherever the budget allowed a pop.

> Each item waits for a smaller value to replace it; the new element resolves it when it's smaller and enough elements remain to finish.

**4. Template.**

| i | x | pops | Action | stack after |
| --- | --- | --- | --- | --- |
| 0 | 2 | | push | 2 |
| 1 | 4 | | push | 2 4 |
| 2 | 3 | 4 | push | 2 3 |
| 3 | 3 | | push | 2 3 3 |
| 4 | 5 | | push | 2 3 3 5 |
| 5 | 4 | 5 | push | 2 3 3 4 |
| 6 | 9 | | full: skip | 2 3 3 4 |
| 7 | 6 | | full: skip | 2 3 3 4 |

```cpp
vector<int> mostCompetitive(vector<int>& nums, int k) {
    vector<int> st;
    int n = nums.size();
    for (int i = 0; i < n; i++) {
        while (!st.empty() && st.back() > nums[i] && (int)st.size() - 1 + (n - i) >= k)
            st.pop_back();
        if ((int)st.size() < k) st.push_back(nums[i]);
    }
    return st;
}
```

**5. Result check.** The answer is `{2, 3, 3, 4}`. The budget check is what keeps the result from coming up short: without it, a late small value could pop too much.

### Example C: Sum of Subarray Ranges

[LeetCode 2104](https://leetcode.com/problems/sum-of-subarray-ranges/). The range of a subarray is its max minus its min. Return the sum of the ranges of all subarrays.
`nums = {1, 3, 3}`

**1. Setup.** Sum of ranges = (sum of every subarray's max) − (sum of every subarray's min). Compute each with contributions.

**2. Key piece.** Element i is the max of `left[i] × right[i]` subarrays, where `left[i]` reaches back to the previous strictly greater element and `right[i]` reaches forward to the next greater-or-equal one. The mixed strictness counts each tie once.

**3. Picture.**

| i | value | max: left × right | max contribution | min: left × right | min contribution |
| --- | --- | --- | --- | --- | --- |
| 0 | 1 | 1 × 1 | 1 | 1 × 3 | 3 |
| 1 | 3 | 2 × 1 | 6 | 1 × 1 | 3 |
| 2 | 3 | 3 × 1 | 9 | 2 × 1 | 6 |
| | | | 16 | | 12 |

> Each item waits for the first element that beats it on each side; those boundaries say how many subarrays it's the max or min of.

**4. Template.**

```cpp
long long sumOfExtremes(vector<int>& a, bool wantMax) {
    int n = a.size();
    vector<long long> left(n), right(n);
    auto beats = [&](int x, int y) { return wantMax ? x > y : x < y; };   // x is a stricter extreme
    stack<int> st;
    for (int i = 0; i < n; i++) {                    // previous element that strictly beats a[i]
        while (!st.empty() && !beats(a[st.top()], a[i])) st.pop();
        left[i] = i - (st.empty() ? -1 : st.top());
        st.push(i);
    }
    st = stack<int>();
    for (int i = n - 1; i >= 0; i--) {               // next element that beats or ties a[i]
        while (!st.empty() && beats(a[i], a[st.top()])) st.pop();
        right[i] = (st.empty() ? n : st.top()) - i;
        st.push(i);
    }
    long long total = 0;
    for (int i = 0; i < n; i++) total += a[i] * left[i] * right[i];
    return total;
}

long long subArrayRanges(vector<int>& nums) {
    return sumOfExtremes(nums, true) - sumOfExtremes(nums, false);
}
```

**5. Result check.** 16 − 12 = 4. The subarray `{3, 3}` has its max credited to index 2 only, because index 1's reach to the right stops at the equal 3.

### Example D: Longest Continuous Subarray With Absolute Diff ≤ Limit

[LeetCode 1438](https://leetcode.com/problems/longest-continuous-subarray-with-absolute-diff-less-than-or-equal-to-limit/). Return the length of the longest subarray whose max minus min is at most `limit`.
`nums = {8, 2, 4, 7}`, `limit = 4`

**1. Setup.** A sliding window, plus two monotonic deques: one decreasing (its front is the window's max) and one increasing (its front is the window's min).

**2. Key piece.** Each deque pops from the back while the new element beats its back. When the window shrinks, a front that equals the element leaving is removed.

**3. Picture.** The deques hold only the candidates that could still become the max or min of some later window.

> Each item waits to become the window's max or min; a new element resolves it when it beats it, and the window resolves it when it slides out.

**4. Template.**

| r | x | max deque | min deque | shrink | l | best |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 8 | 8 | 8 | | 0 | 1 |
| 1 | 2 | 8 2 → 2 | 2 | 8 − 2 > 4: remove 8 | 1 | 1 |
| 2 | 4 | 4 | 2 4 | | 1 | 2 |
| 3 | 7 | 7 | 2 4 7 → 4 7 | 7 − 2 > 4: remove 2 | 2 | 2 |

```cpp
int longestSubarray(vector<int>& nums, int limit) {
    deque<int> mx, mn;
    int l = 0, best = 0;
    for (int r = 0; r < (int)nums.size(); r++) {
        while (!mx.empty() && mx.back() < nums[r]) mx.pop_back();
        mx.push_back(nums[r]);
        while (!mn.empty() && mn.back() > nums[r]) mn.pop_back();
        mn.push_back(nums[r]);
        while (mx.front() - mn.front() > limit) {    // shrink the window
            if (mx.front() == nums[l]) mx.pop_front();
            if (mn.front() == nums[l]) mn.pop_front();
            l++;
        }
        best = max(best, r - l + 1);
    }
    return best;
}
```

**5. Result check.** The answer is 2: `{2, 4}` or `{4, 7}`. The deques keep equal values (they pop only on a strict comparison), so a front equal to the leaving element is always the right one to remove.

## Part 7: Checklist

**Setup**

- [ ] The stack stores indices.
- [ ] The pop direction matches the goal: greater or smaller, next or previous.

**Key piece**

- [ ] The tie case is decided: `<` or `<=`. Plug in two equal values.

**Picture**

- [ ] The stack's values always go one direction from bottom to top.

**Template**

- [ ] "Next" answers are written while popping; "previous" answers are read from the top after popping.
- [ ] A circular array loops 2n times with `i % n`.

**Result check**

- [ ] Elements left on the stack get the "none" value.
- [ ] Contribution sums use `long long` and count ties on one side only.

## Part 8: Self-test

<details>
<summary>1. Why is the monotonic stack O(n) despite the inner <code>while</code>?</summary>

Each element is pushed once and popped at most once, so all the inner loops together pop at most n times.
</details>

<details>
<summary>2. For each element, find the largest value anywhere to its right. Monotonic stack?</summary>

It's more than needed: a running max from the right is one variable. The stack is for the *next* greater, the first one, not the largest.
</details>

<details>
<summary>3. When are "next greater" answers recorded, and when are "previous greater" answers?</summary>

Next: while popping, the new element is each popped element's answer. Previous: after popping, the top that remains is the new element's answer.
</details>

<details>
<summary>4. What decides whether an equal value counts as "greater"?</summary>

The pop condition: `<` treats equal values as not greater, `<=` treats them as resolving. Decide the tie first, as in binary search.
</details>

<details>
<summary>5. How do you get the max of every window?</summary>

Keep a deque with decreasing values. Pop smaller values from the back when a new element arrives, and pop the front when it slides out of the window. The front is the max.
</details>

<details>
<summary>6. How do you sum the min of every subarray without listing them?</summary>

Each element is the min of `left × right` subarrays, where left and right are how far it reaches before a smaller element on each side. Add `value × left × right`, with strict comparison on one side so ties count once.
</details>

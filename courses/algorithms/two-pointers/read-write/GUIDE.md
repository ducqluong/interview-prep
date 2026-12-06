# Two Pointers: Read and Write

## The whole idea

```
index:   0   1   2   3   4
nums:    3   4  -1   4  -1  ...
                 w       r
written: 3 4 ┘           └ read next
```

Two pointers move forward through the same array, doing different jobs. `r` reads every element exactly once. `w` marks where the next kept element goes. Everything before `w` is the answer so far. Because `w` never passes `r`, the answer is written into the input itself, with no extra array.

**When do I keep an element, and where does it go?**

| Word | Meaning |
| --- | --- |
| Read pointer | `r`: the next element to look at; visits every element once |
| Write pointer | `w`: where the next kept element goes |
| Keep rule | The test that decides whether `nums[r]` is written |
| Written part | `nums[0..w)`: the answer so far |
| Logical length | `w` at the end; anything after it doesn't matter |

## Part 1: Intuition

### Packing a suitcase from a pile

Clothes are piled on the left side of a bed. You pick up each item in order, decide whether it's coming, and if so, fold it into the suitcase, which you fill from the left side of the same bed. You never put down something you haven't looked at, because the suitcase can only be as full as the number of items you've picked up.

The pile is `r`. The edge of the folded stack is `w`. The bed is the array.

### What made it work

The brute force builds the result in a second array, O(n) extra space, or deletes in place, shifting everything after each deletion: O(n²). Writing behind the read pointer does it in one pass with O(1) extra space.

1. **`w` never passes `r`.** Each step writes at most one element and reads exactly one, so the write position can only catch up, never overtake. A write never lands on an element that hasn't been read.
2. **One pass.** `r` visits each element once, so the scan is O(n) with O(1) extra space.

When an output can be *longer* than what's been read, like when every zero gets written twice, the first property fails. Then you write from the back instead (Step 1).

## Part 2: The template and the routine

### The template

```cpp
int w = 0;
for (int r = 0; r < n; r++) {
    if (/* keep nums[r] */) nums[w++] = nums[r];
}
return w;   // nums[0..w) holds the kept elements, in order
```

### The routine

1. **Setup.** Where does the output go: into the same array, a new string, or from the back?
2. **Keep rule.** When is `nums[r]` written? This is the key piece.
3. **Picture.** Draw the written part, the gap, and the unread part. Check that no write reaches an unread element.
4. **Template.** Paste it. For two inputs, use one read pointer per input.
5. **Result check.** Return the logical length, and fill or ignore the rest as the problem says.

Before any code, fill in one sentence:

```cpp
// I keep an element when ___; the written part always holds ___.
```

### One run

Remove every negative number from `nums = {3, -1, 4, -1, 5}`, keeping the order, and return the new length.

1. **Setup.** The output fits in the same array: it's never longer than what's been read.
2. **Keep rule.** Keep `nums[r]` when it's 0 or more.
3. **Picture.** `w ≤ r` at every step, so a write only lands on a position that's already been read.
4. **Template.**

   | r | nums[r] | keep? | Action | nums[0..w) |
   | --- | --- | --- | --- | --- |
   | 0 | 3 | yes | nums[0] = 3, w = 1 | 3 |
   | 1 | -1 | no | | 3 |
   | 2 | 4 | yes | nums[1] = 4, w = 2 | 3 4 |
   | 3 | -1 | no | | 3 4 |
   | 4 | 5 | yes | nums[2] = 5, w = 3 | 3 4 5 |

5. **Result check.** Return 3. The array is now `{3, 4, 5, -1, 5}`; the last two positions are leftovers and don't matter.

> I keep an element when it's 0 or more; the written part always holds the kept elements so far, in order.

## Part 3: The routine, step by step

### Step 1: Setup

#### Write into the same array when the output can't outgrow the input

If every step writes at most one element, `w ≤ r` always, and the same array works. That covers removing, filtering, and deduplicating.

#### When the output grows, write from the back

If some elements are written twice, `w` could overtake `r` and overwrite an element before it's read. Count how long the output will be first, then fill it from the end, moving backward. Example D does this.

#### Two inputs: one read pointer each

For merging, give each input its own read pointer, and write to the output with a third. Each step takes from whichever input should go next.

### Step 2: Keep rule

This is where all the thinking goes.

#### The rule can look at what's already written

The keep rule doesn't have to look at `nums[r]` alone. It can compare against the written part. To keep only values bigger than everything kept so far, compare with the last written value:

```
nums:     2   1   5   3   7
keep?     yes no  yes no  yes      rule: nums[r] > nums[w - 1]
written:  2       5       7
```

The written part is the answer so far, so it's often exactly what the rule needs.

#### Keep the order unless the problem says otherwise

The template keeps the original order of kept elements. If order doesn't matter, faster versions exist, like swapping a removed element with the last one, but the template is always correct.

### Step 3: Picture

Draw three regions at each step:

```
[ written | gap: already read, free to overwrite | unread ]
0         w                                      r       n
```

The gap is why the template is safe: every write lands at `w`, and everything from `w` to `r − 1` has already been read.

### Step 4: Template

#### Three groups in one pass: three pointers

Keep the array in four parts: group 1 in `[0, low)`, group 2 in `[low, mid)`, unread values in `[mid, high]`, and group 3 after `high`. Read `a[mid]`:

- Group 1: swap it to `low`, then advance `low` and `mid`.
- Group 2: advance `mid`.
- Group 3: swap it to `high` and move `high` back. Don't advance `mid`: the value swapped in hasn't been read.

```cpp
void threeWay(vector<int>& a, int pivot) {
    int low = 0, mid = 0, high = (int)a.size() - 1;
    while (mid <= high) {
        if (a[mid] < pivot) swap(a[low++], a[mid++]);
        else if (a[mid] == pivot) mid++;
        else swap(a[mid], a[high--]);
    }
}
```

`a = {5, 1, 3, 3, 7, 2}`, `pivot = 3`:

| read | group | a after | low | mid | high |
| --- | --- | --- | --- | --- | --- |
| | | 5 1 3 3 7 2 | 0 | 0 | 5 |
| 5 | 3 | 2 1 3 3 7 5 | 0 | 0 | 4 |
| 2 | 1 | 2 1 3 3 7 5 | 1 | 1 | 4 |
| 1 | 1 | 2 1 3 3 7 5 | 2 | 2 | 4 |
| 3 | 2 | 2 1 3 3 7 5 | 2 | 3 | 4 |
| 3 | 2 | 2 1 3 3 7 5 | 2 | 4 | 4 |
| 7 | 3 | 2 1 3 3 7 5 | 2 | 4 | 3 |

The swaps don't keep the order inside a group. When the order must be kept, write each group in its own pass instead.

#### Merging: take from whichever input goes next

```cpp
int i = 0, j = 0;
string out;
while (i < a.size() && j < b.size()) {
    if (/* a[i] goes next */) out += a[i++];
    else out += b[j++];
}
while (i < a.size()) out += a[i++];       // leftovers
while (j < b.size()) out += b[j++];
```

Each element of each input is taken once, so the work is O(n + m).

#### Don't forget the leftovers

When one input runs out, the other still has elements. Copy them, or the output is missing its tail.

### Step 5: Result check

#### Return the logical length

The answer is `nums[0..w)`. Elements after `w` are leftovers from the original array. Return `w`, and only fill the rest if the problem asks, for example with zeros.

## Part 4: Cost and how to say it

#### Cost = one read per element

Each element is read once and written at most once: O(n) time and O(1) extra space for one array, O(n + m) for a merge.

#### What it's called

| Name | Shape |
| --- | --- |
| Read/write pointers | one reads, one writes, both move forward |
| Fast and slow pointers (on arrays) | the same thing: `r` is fast, `w` is slow |
| Merge | one read pointer per sorted input |

#### In two sentences

> `r` reads every element once and `w` marks where the next kept element goes, so `nums[0..w)` always holds the kept elements in order. Since each step writes at most one element, `w` never passes `r`, and the answer fits in the input array in O(n) time.

## Part 5: Recognizing it

| What you see in the problem | It's read/write |
| --- | --- |
| Remove, filter, or dedupe in place, keeping the order | One read pointer, one write pointer |
| Move certain elements to the end or the front | Compact the others, then fill |
| Combine two sorted inputs | One read pointer per input |
| Every element must be written more than once, in place | Write from the back |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| A pair from both ends of a sorted array | [Two pointers: opposite ends](../opposite-ends/GUIDE.md) |
| A contiguous range with a condition | [Sliding window](../../sliding-window/GUIDE.md) |
| A cycle or the middle of a linked list | [Linked lists: fast and slow](../../linked-lists/fast-slow/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Merge Strings Alternately | Two inputs, then the leftovers |
| B. Intersection of Two Arrays | Two sorted inputs; the keep rule looks at what's written |
| C. Apply Operations to an Array | Compact the kept elements, then fill the rest |
| D. Duplicate Zeros | The output grows, so write from the back |

### Example A: Merge Strings Alternately

[LeetCode 1768](https://leetcode.com/problems/merge-strings-alternately/). Merge two strings by taking letters in turn, starting with the first. Append whatever is left of the longer one.
`word1 = "abc"`, `word2 = "pqrs"`

**1. Setup.** A new string for the output, and one read pointer per input.

**2. Keep rule.** Every letter is kept. The order alternates: one from `word1`, then one from `word2`.

**3. Picture.** Each step takes at most one letter from each word, so each letter is read once.

> I keep every letter, alternating between the words; the output always holds the letters taken so far, in turn.

**4. Template.**

| i | j | output |
| --- | --- | --- |
| 1 | 1 | ap |
| 2 | 2 | apbq |
| 3 | 3 | apbqcr |
| 3 | 4 | apbqcrs |

```cpp
string mergeAlternately(string word1, string word2) {
    string out;
    int i = 0, j = 0;
    while (i < (int)word1.size() || j < (int)word2.size()) {
        if (i < (int)word1.size()) out += word1[i++];
        if (j < (int)word2.size()) out += word2[j++];
    }
    return out;
}
```

**5. Result check.** The answer is `"apbqcrs"`. The `s` is a leftover from the longer word, and the loop's `||` condition picks it up.

### Example B: Intersection of Two Arrays

[LeetCode 349](https://leetcode.com/problems/intersection-of-two-arrays/). Return the values that appear in both arrays, each value once.
`nums1 = {4, 9, 5}`, `nums2 = {9, 4, 9, 8, 4}`

**1. Setup.** Sort both: `{4, 5, 9}` and `{4, 4, 8, 9, 9}`. One read pointer each, and an output array.

**2. Keep rule.** When the two values match, keep it, unless it's the same as the last value written. Otherwise advance the pointer at the smaller value: it can't match anything else in the other array.

**3. Picture.** Both arrays are sorted, so the smaller value's partners would have to come earlier in the other array, and those have already been passed.

> I keep a value when both arrays have it and it isn't already the last one written; the output always holds the shared values so far, without repeats.

**4. Template.**

| i | j | nums1[i] | nums2[j] | Action | output |
| --- | --- | --- | --- | --- | --- |
| 0 | 0 | 4 | 4 | match: write 4 | 4 |
| 1 | 1 | 5 | 4 | 4 is smaller: j++ | 4 |
| 1 | 2 | 5 | 8 | 5 is smaller: i++ | 4 |
| 2 | 2 | 9 | 8 | 8 is smaller: j++ | 4 |
| 2 | 3 | 9 | 9 | match: write 9 | 4 9 |

```cpp
vector<int> intersection(vector<int>& nums1, vector<int>& nums2) {
    sort(nums1.begin(), nums1.end());
    sort(nums2.begin(), nums2.end());
    vector<int> out;
    int i = 0, j = 0;
    while (i < (int)nums1.size() && j < (int)nums2.size()) {
        if (nums1[i] == nums2[j]) {
            if (out.empty() || out.back() != nums1[i]) out.push_back(nums1[i]);
            i++; j++;
        } else if (nums1[i] < nums2[j]) {
            i++;
        } else {
            j++;
        }
    }
    return out;
}
```

**5. Result check.** The answer is `{4, 9}`. No leftovers are needed: once one array runs out, nothing else can match.

### Example C: Apply Operations to an Array

[LeetCode 2460](https://leetcode.com/problems/apply-operations-to-an-array/). For each `i` in order, if `nums[i] == nums[i + 1]`, double `nums[i]` and set `nums[i + 1]` to 0. Then move all zeros to the end, keeping the order of the rest.
`nums = {1, 2, 2, 1, 1, 0}`

**1. Setup.** First apply the operations: `{1, 4, 0, 2, 0, 0}`. The compaction fits in the same array.

**2. Keep rule.** Keep every nonzero value.

**3. Picture.** `w ≤ r` at every step.

> I keep an element when it's nonzero; the written part always holds the nonzero values so far, in order.

**4. Template.**

| r | nums[r] | keep? | w after |
| --- | --- | --- | --- |
| 0 | 1 | yes | 1 |
| 1 | 4 | yes | 2 |
| 2 | 0 | no | 2 |
| 3 | 2 | yes | 3 |
| 4 | 0 | no | 3 |
| 5 | 0 | no | 3 |

```cpp
vector<int> applyOperations(vector<int>& nums) {
    int n = nums.size();
    for (int i = 0; i + 1 < n; i++) {
        if (nums[i] == nums[i + 1]) { nums[i] *= 2; nums[i + 1] = 0; }
    }
    int w = 0;
    for (int r = 0; r < n; r++) {
        if (nums[r] != 0) nums[w++] = nums[r];
    }
    while (w < n) nums[w++] = 0;          // the rest are zeros
    return nums;
}
```

**5. Result check.** The answer is `{1, 4, 2, 0, 0, 0}`. Here the problem wants the full array back, so the leftovers after `w` are filled with zeros.

### Example D: Duplicate Zeros

[LeetCode 1089](https://leetcode.com/problems/duplicate-zeros/). Duplicate every zero in place, shifting the rest right. Elements pushed past the end are dropped.
`arr = {1, 0, 2, 3, 0, 4, 5, 0}`

**1. Setup.** Each zero is written twice, so writing forward would overwrite elements before they're read. Write from the back instead. First find the last element that fits: count output slots until they reach n. Here the output fills exactly 8 slots after reading up to index 5 (the 4).

**2. Keep rule.** Every element is kept. A zero is written twice.

**3. Picture.** Moving backward, the write position starts at the end and the read position starts at the last element that fits. Writes now land only on positions that have already been read.

> I keep every element, writing zeros twice; the part from `w` to the end always holds the final values.

**4. Template.** Reading backward from index 5, writing backward from index 7:

| read | value | writes | array after |
| --- | --- | --- | --- |
| 5 | 4 | arr[7] = 4 | 1 0 2 3 0 4 5 **4** |
| 4 | 0 | arr[6] = 0, arr[5] = 0 | 1 0 2 3 0 **0 0** 4 |
| 3 | 3 | arr[4] = 3 | 1 0 2 3 **3** 0 0 4 |
| 2 | 2 | arr[3] = 2 | 1 0 2 **2** 3 0 0 4 |
| 1 | 0 | arr[2] = 0, arr[1] = 0 | 1 **0 0** 2 3 0 0 4 |
| 0 | 1 | arr[0] = 1 | **1** 0 0 2 3 0 0 4 |

```cpp
void duplicateZeros(vector<int>& arr) {
    int n = arr.size(), slots = 0, r = 0;
    while (slots < n) slots += (arr[r++] == 0) ? 2 : 1;   // find the last element that fits
    r--;
    int w = n - 1;
    if (slots > n) { arr[w--] = 0; r--; }  // the last zero fits only once
    for (; r >= 0; r--) {
        arr[w--] = arr[r];
        if (arr[r] == 0) arr[w--] = 0;
    }
}
```

**5. Result check.** The answer is `{1, 0, 0, 2, 3, 0, 0, 4}`. When the last zero that fits has room for only one copy, `slots` passes n by one, and that zero is written once.

## Part 7: Checklist

**Setup**

- [ ] The output can't outgrow what's been read. If it can, write from the back.

**Keep rule**

- [ ] The rule compares against the written part when it needs to, not the last element read.

**Picture**

- [ ] Every write lands on a position that has already been read.

**Template**

- [ ] With two inputs, the leftovers of the longer one are copied.
- [ ] Three groups use `low`, `mid`, and `high`, and `mid` stays put after a swap with `high`.

**Result check**

- [ ] The function returns the logical length `w`, or fills the rest, as the problem asks.

## Part 8: Self-test

<details>
<summary>1. Why can the answer be written into the input array?</summary>

Each step reads one element and writes at most one, so `w` never passes `r`. Every write lands on a position that has already been read.
</details>

<details>
<summary>2. When does writing forward break, and what's the fix?</summary>

When an element is written more than once, like duplicating zeros. `w` could overtake `r` and overwrite unread elements. Find where the output ends, then write backward from the end.
</details>

<details>
<summary>3. Why would a keep rule look at the written part instead of the element just read?</summary>

The written part is the answer so far. A rule like "only keep values bigger than everything kept" depends on what was kept, not on what was read last.
</details>

<details>
<summary>4. In a merge, what goes wrong if you stop when one input runs out?</summary>

The other input's remaining elements are never written. Copy the leftovers after the main loop.
</details>

<details>
<summary>5. Reverse an array in place. Read and write pointers?</summary>

No. The first output is the last input, so writing forward overwrites values not yet read. Swap from both ends, moving inward.
</details>

<details>
<summary>6. In a three-way partition, why doesn't `mid` advance after swapping with `high`?</summary>

The value swapped into `mid` came from the unread part, so it still has to be read.
</details>

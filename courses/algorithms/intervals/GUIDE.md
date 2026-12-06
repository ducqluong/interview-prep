# Intervals: Sort, Then Sweep

## The whole idea

```
time:      1   2   3   4   5   6   7   8   9
           ├───┤                                 [1, 2]
               ├───┤                             [2, 3]
                           ├───────┤             [5, 7]
                               ├───────────┤     [6, 9]
merged:    ├───────┤       ├───────────────┤     [1, 3]  [5, 9]
```

Intervals in random order are hard to reason about: any one could overlap any other. Sort them by start, and they line up left to right on a timeline. Now an interval can only overlap the ones just before it, so one sweep that remembers the last merged interval answers merging, overlapping, and grouping questions in O(n log n).

**Which endpoint do I sort by, and when do two intervals conflict?**

| Word | Meaning |
| --- | --- |
| Interval | A pair `[start, end]` on a line |
| Overlap | Two intervals share at least one point (decide whether touching counts) |
| Merge | Replace overlapping intervals with one that covers them all |
| Sweep | Walk the sorted intervals left to right, keeping a small state |
| Event | A start or an end, treated as a point on the timeline |

## Part 1: Intuition

### Booking a meeting room

Imagine a stack of meeting requests for one room, in random order. To see which ones clash, you'd compare every pair. But lay them out on a calendar, ordered by start time, and you only need to look at the meeting just before: if the next one starts before the current block ends, they clash and become one busy block. If it starts after, there's a free gap, and a new block begins.

### What made it work

The brute force compares every pair of intervals: O(n²). After sorting by start, an interval can only overlap the block just before it.

1. **After sorting by start, only the most recent block can overlap.** Every earlier block ended before the current one began, so it can't touch anything later either.
2. **One sweep after one sort.** Sorting is O(n log n), and the sweep looks at each interval once.

## Part 2: The template and the routine

### The template

```cpp
sort(iv.begin(), iv.end());                       // by start
vector<vector<int>> out;
for (auto& cur : iv) {
    if (!out.empty() && cur[0] <= out.back()[1])  // overlaps the last block
        out.back()[1] = max(out.back()[1], cur[1]);
    else
        out.push_back(cur);                       // a gap: start a new block
}
```

After each interval, the last block in the output covers everything so far that a later interval could still overlap, because later intervals start no earlier.

### The routine

1. **Setup.** Are the ends inclusive? Does touching count as overlapping?
2. **Key piece.** Which endpoint to sort by, and what counts as a conflict. This is where all the thinking goes.
3. **Picture.** Draw the intervals as bars on a timeline, in sorted order.
4. **Template.** Sweep, keeping the last block (or a count, or the active events).
5. **Result check.** What's returned: the merged list, a count, or a best value?

Before any code, fill in one sentence:

```cpp
// I sort by ___, and two intervals conflict when ___.
```

### One run

Merge `{{5, 7}, {1, 2}, {6, 9}, {2, 3}}`, where touching intervals merge.

1. **Setup.** Closed intervals; touching counts as overlapping.
2. **Key piece.** Sort by start. The current interval conflicts with the last block when `cur.start <= last.end`.
3. **Picture.** Sorted: `[1, 2]`, `[2, 3]`, `[5, 7]`, `[6, 9]`, as in the timeline above.
4. **Template.**

   | interval | start ≤ last end? | Action | blocks after |
   | --- | --- | --- | --- |
   | [1, 2] | (none yet) | new | [1, 2] |
   | [2, 3] | 2 ≤ 2: yes | merge | [1, 3] |
   | [5, 7] | 5 ≤ 3: no | new | [1, 3] [5, 7] |
   | [6, 9] | 6 ≤ 7: yes | merge | [1, 3] [5, 9] |

5. **Result check.** The answer is `{{1, 3}, {5, 9}}`. Taking `max` of the ends matters when an interval sits entirely inside the block.

> I sort by start, and two intervals conflict when the next one starts at or before the last block's end.

## Part 3: The routine, step by step

### Step 1: Setup

#### Decide whether touching counts

`[1, 2]` and `[2, 3]` share the point 2. Some problems count that as overlapping, like painting a fence. Others don't, like a meeting that ends at 2 and another that starts at 2. This one decision is `<=` versus `<` in the overlap test.

### Step 2: Key piece

This is where all the thinking goes.

#### Sort by start to merge or group

Sorting by start puts every interval right after anything that could overlap it. Merging, inserting, and counting groups of overlapping intervals all sort by start.

#### Sort by end to keep the most intervals

To keep as many non-overlapping intervals as possible, always keep the one that ends first. Ending early leaves the most room for everything after it. Sorting by end makes that choice the next one in line. This is a greedy choice, and swapping any other first choice for the earliest end can't make the answer worse.

#### Events: when the question is "how many at once"

Split each interval into two events: +1 at its start, −1 at its end. Sort the events by time and sweep, keeping a running count. The count at any moment is how many intervals are active. When a start and an end happen at the same time, process them in the order your touching rule needs.

When the question is the largest value among the active intervals, like the tallest building at each point, the count becomes a collection: add the value at a start, remove it at an end, and read the largest. A `multiset` does all three in O(log n). A heap can't remove an arbitrary value, so it removes lazily: count each value that's waiting to be removed, and throw it away when it reaches the top.

### Step 3: Picture

Draw bars on a timeline in sorted order, like the One run. Overlaps, gaps, and the blocks to output are visible at a glance.

### Step 4: Template

#### Insert one interval: before, overlapping, after

To insert into a sorted list of non-overlapping intervals, copy everything that ends before the new one starts, merge everything that overlaps it, then copy the rest. Three short loops, no re-sort.

#### Two sorted lists: two pointers

To intersect two sorted lists of intervals, keep one pointer in each. The intersection of the current pair is `[max(starts), min(ends)]` if that's non-empty. Then advance whichever interval ends first.

#### How many at once: a heap of end times

To find the most intervals active at the same time, sort by start, and keep a min-heap of the end times of the active ones. Before adding an interval, pop every end time that's already over. The heap's size is the number active.

### Step 5: Result check

#### Return what was asked

| The question | The answer is |
| --- | --- |
| Merge | the list of blocks |
| How many groups | the number of blocks |
| How many to remove so none overlap | n minus the most you can keep |
| How many at once | the highest running count |

## Part 4: Cost and how to say it

#### Cost = one sort, then one sweep

Sorting is O(n log n). The sweep is O(n), or O(n log n) with a heap or events. Space is O(n) for the output.

#### What it's called

| Name | Shape |
| --- | --- |
| Merge intervals | sort by start, extend the last block |
| Interval scheduling | sort by end, keep the earliest finishers |
| Sweep line | sort events, keep a running count |

#### In two sentences

> Sorting intervals by start means each one can only overlap the most recent block, so one sweep merges or groups them. Sort by end instead to keep the most non-overlapping intervals, or split them into events to count how many are active at once.

## Part 5: Recognizing it

| What you see in the problem | It's intervals |
| --- | --- |
| Merge, insert, or intersect ranges | Sort by start, sweep |
| The fewest removals so nothing overlaps | Sort by end, keep the earliest finishers |
| The most overlapping at once, or the rooms needed | Events, or a heap of end times |
| Segments whose combined value changes at points | Events at every start and end |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Many range updates on an array of positions | [Prefix sums](../prefix-sums/GUIDE.md), with a difference array |
| Weighted intervals, maximizing total value | [DP: linear](../dynamic-programming/linear/GUIDE.md), with binary search |
| A choice that isn't about overlap | [Greedy](../greedy/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Count Ways to Group Overlapping Ranges | Count blocks instead of building them |
| B. Describe the Painting | Events at every start and end |
| C. Two Best Non-Overlapping Events | Sort, then look up the best later interval |

### Example A: Count Ways to Group Overlapping Ranges

[LeetCode 2580](https://leetcode.com/problems/count-ways-to-group-overlapping-ranges/). Split the ranges into two groups so that overlapping ranges are in the same group. Return the number of ways, mod 10^9 + 7.
`ranges = {{1, 3}, {10, 20}, {2, 5}, {4, 8}}`

**1. Setup.** Closed ranges; touching counts as overlapping.

**2. Key piece.** Overlapping ranges must share a group, so each merged block goes to one group or the other. With b blocks, there are 2^b ways. Sort by start and count blocks.

**3. Picture.** Sorted: `[1, 3]`, `[2, 5]`, `[4, 8]`, `[10, 20]`. The first three chain into one block; `[10, 20]` is separate.

> I sort by start, and two ranges conflict when the next starts at or before the current block's end.

**4. Template.**

| range | starts after the block's end? | blocks | block end |
| --- | --- | --- | --- |
| [1, 3] | yes (no block yet) | 1 | 3 |
| [2, 5] | no | 1 | 5 |
| [4, 8] | no | 1 | 8 |
| [10, 20] | yes | 2 | 20 |

```cpp
int countWays(vector<vector<int>>& ranges) {
    sort(ranges.begin(), ranges.end());
    const int MOD = 1e9 + 7;
    long long ways = 1;
    int end = -1;
    for (auto& r : ranges) {
        if (r[0] > end) ways = ways * 2 % MOD;     // a new block: two choices
        end = max(end, r[1]);
    }
    return ways;
}
```

**5. Result check.** Two blocks give 2² = 4 ways. Multiplying by 2 per block, mod 10^9 + 7, avoids computing a huge power.

### Example B: Describe the Painting

[LeetCode 1943](https://leetcode.com/problems/describe-the-painting/). Each segment `[start, end)` adds its color value to every point it covers. Describe the painting as segments `[left, right, sum]`, splitting wherever the set of colors changes. Leave out unpainted parts.
`segments = {{1, 7, 9}, {6, 8, 15}, {8, 10, 7}}`

**1. Setup.** Half-open segments: a segment ending at 8 doesn't cover 8.

**2. Key piece.** Events: +color at each start, −color at each end. The color mix can change only at those points, so every event point starts a new output segment, even when the sum happens to stay the same.

**3. Picture.**

| point | 1 | 6 | 7 | 8 | 10 |
| --- | --- | --- | --- | --- | --- |
| change | +9 | +15 | −9 | −15 + 7 | −7 |
| running sum after | 9 | 24 | 15 | 7 | 0 |

> I sort the events by position, and two segments mix wherever their ranges share points.

**4. Template.**

```cpp
vector<vector<long long>> splitPainting(vector<vector<int>>& segments) {
    map<int, long long> change;                    // sorted by position
    for (auto& s : segments) { change[s[0]] += s[2]; change[s[1]] -= s[2]; }
    vector<vector<long long>> out;
    long long sum = 0;
    int prev = 0;
    for (auto& [pos, delta] : change) {
        if (sum > 0) out.push_back({prev, pos, sum});
        sum += delta;
        prev = pos;
    }
    return out;
}
```

**5. Result check.** The answer is `{{1, 6, 9}, {6, 7, 24}, {7, 8, 15}, {8, 10, 7}}`. Using `+=` keeps every event point in the map, even one whose changes cancel to 0, so a point where colors swap still splits.

### Example C: Two Best Non-Overlapping Events

[LeetCode 2054](https://leetcode.com/problems/two-best-non-overlapping-events/). Each event is `[start, end, value]`, with both ends inclusive. Choose at most two events that don't overlap, maximizing the total value.
`events = {{1, 3, 2}, {4, 5, 2}, {2, 4, 3}}`

**1. Setup.** Inclusive ends: the second event must start strictly after the first one ends.

**2. Key piece.** Sort by start. For each event as the first pick, the best second pick is the most valuable event among those starting after its end. A suffix maximum of values answers that, and binary search finds where "starting after its end" begins.

**3. Picture.** Sorted: `[1, 3, 2]`, `[2, 4, 3]`, `[4, 5, 2]`. The suffix maxima of the values are 3, 3, 2.

> I sort by start, and two events conflict when the second starts at or before the first one's end.

**4. Template.**

| first pick | first start after its end | best value from there | total |
| --- | --- | --- | --- |
| [1, 3, 2] | index 2 (start 4) | 2 | 4 |
| [2, 4, 3] | none | 0 | 3 |
| [4, 5, 2] | none | 0 | 2 |

```cpp
int maxTwoEvents(vector<vector<int>>& events) {
    sort(events.begin(), events.end());
    int n = events.size();
    vector<int> suffixBest(n + 1, 0), starts(n);
    for (int i = n - 1; i >= 0; i--) suffixBest[i] = max(suffixBest[i + 1], events[i][2]);
    for (int i = 0; i < n; i++) starts[i] = events[i][0];
    int best = 0;
    for (auto& e : events) {
        int j = upper_bound(starts.begin(), starts.end(), e[1]) - starts.begin();   // first start > end
        best = max(best, e[2] + suffixBest[j]);
    }
    return best;
}
```

**5. Result check.** The answer is 4. `suffixBest[n] = 0` covers "no second event," so taking just one event is handled with no special case.

## Part 7: Checklist

**Setup**

- [ ] You decided whether touching endpoints overlap: `<=` or `<`.

**Key piece**

- [ ] The sort key fits the question: start to merge or group, end to keep the most.

**Picture**

- [ ] You can draw the sorted intervals as bars.

**Template**

- [ ] Merging uses `max` of the ends, so an interval inside the block doesn't shrink it.
- [ ] Events at the same point are processed in the order the touching rule needs.
- [ ] The largest active value comes from a multiset, or a heap with lazy removal.

**Result check**

- [ ] The return matches the question: blocks, a count, or a best value.

## Part 8: Self-test

<details>
<summary>1. After sorting by start, why can each interval only overlap the most recent block?</summary>

Every earlier block ended before the current block began, and the current interval starts no earlier than the block. So earlier blocks can't reach it.
</details>

<details>
<summary>2. When do you sort by end instead of start?</summary>

To keep the most non-overlapping intervals: keeping whichever ends first leaves the most room for the rest.
</details>

<details>
<summary>3. Find the fewest rooms that fit every meeting. Sort by start and merge?</summary>

No: merging says which times are busy, not how many meetings are busy at once. Count with events, or keep a heap of end times.
</details>

<details>
<summary>4. How do you count the most intervals active at the same time?</summary>

Turn each interval into a +1 event at its start and a −1 event at its end, sort the events, and keep a running count. Or sort by start and keep a min-heap of the active end times.
</details>

<details>
<summary>5. What one decision separates "touching overlaps" from "touching doesn't"?</summary>

The comparison in the overlap test: `start <= end` counts touching, `start < end` doesn't.
</details>

<details>
<summary>6. How do you track the tallest active interval while sweeping events?</summary>

Add each height to a multiset at its start and remove it at its end; the largest element is the answer at each point. A heap needs lazy removal instead.
</details>

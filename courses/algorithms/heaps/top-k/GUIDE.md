# Heaps: Top K

## The whole idea

```
the 3 largest of:  3  1  5  12  2  11

min-heap of size 3 after each value:
3        → {3}
1        → {1, 3}
5        → {1, 3, 5}
12       → {3, 5, 12}       1 was the worst of the best: out
2        → {3, 5, 12}       2 never makes it in
11       → {5, 11, 12}      3 out
```

A heap always knows its smallest (or largest) element, and adding or removing costs O(log size). To keep the k best of a stream, keep them in a heap whose top is the *worst* of the k. Each new value either beats that top and replaces it, or is ignored. You never sort everything.

**What does the heap order by, and when do I pop?**

| Word | Meaning |
| --- | --- |
| Heap | A structure that gives its top element in O(1) and adds or removes in O(log n) |
| Min-heap | The smallest element is on top |
| Max-heap | The largest element is on top (C++'s default `priority_queue`) |
| Top | The element the heap hands out next |
| Candidates | The elements in the heap: the best so far, or the next ones to consider |

## Part 1: Intuition

### The k best runners

A coach keeps a clipboard with room for k names: the fastest times so far. Each new runner is compared only with the *slowest* name on the clipboard. Faster? Erase the slowest, write in the new one. Slower? Ignore them. The coach never needs to compare against every runner who ever ran, only against the one name at risk of being dropped.

The heap is that clipboard, with the slowest name always on top.

### What made it work

The brute force sorts everything, O(n log n), and sorts again whenever a value arrives. Only the k best need any order, and only the worst of them is ever compared.

1. **Only the worst of the best matters.** A new value either beats it or doesn't qualify at all, so one comparison decides.
2. **Small heap, cheap operations.** The heap never holds more than k items, so each step costs O(log k), not O(log n).

## Part 2: The template and the routine

### The template

```cpp
priority_queue<int, vector<int>, greater<int>> heap;   // min-heap: keeps the k largest
for (int x : nums) {
    heap.push(x);
    if ((int)heap.size() > k) heap.pop();             // drop the worst of the best
}
// heap.top() is the k-th largest
```

After each value, the heap holds the k largest values so far, and its top is the smallest of them.

### The routine

1. **Setup.** What's a candidate, and what does the answer need: the k best, the k-th best, or the best repeatedly?
2. **Key piece.** What the heap orders by, and which direction. This is where all the thinking goes.
3. **Picture.** Write the heap's contents after each step.
4. **Template.** Push, then pop when the heap is over size. Or pop the best and push its replacement.
5. **Result check.** Is the answer the top, everything in the heap, or something counted along the way?

Before any code, fill in one sentence:

```cpp
// The heap holds ___, ordered by ___; I pop when ___.
```

### One run

Find the 3 largest values in `nums = {3, 1, 5, 12, 2, 11}`.

1. **Setup.** Every value is a candidate. The answer is the 3 largest.
2. **Key piece.** A **min**-heap: its top is the smallest of the 3 kept, the one at risk.
3. **Picture.**

   | x | heap after push | over size? | heap after |
   | --- | --- | --- | --- |
   | 3 | 3 | no | 3 |
   | 1 | 1 3 | no | 1 3 |
   | 5 | 1 3 5 | no | 1 3 5 |
   | 12 | 1 3 5 12 | pop 1 | 3 5 12 |
   | 2 | 2 3 5 12 | pop 2 | 3 5 12 |
   | 11 | 3 5 11 12 | pop 3 | 5 11 12 |

4. **Template.** Push every value; pop whenever the heap holds 4.
5. **Result check.** The heap holds `{5, 11, 12}`, and its top, 5, is the 3rd largest.

> The heap holds the 3 largest so far, ordered smallest on top; I pop when it holds more than 3.

## Part 3: The routine, step by step

### Step 1: Setup

#### Three shapes, one heap

| The question | Shape |
| --- | --- |
| The k largest, smallest, closest, or most frequent | Keep a heap of size k |
| Repeatedly take the best, change it, put it back | Pop the top, push the result |
| Merge k sorted inputs, or the k smallest combinations | Keep one candidate per input; pop the best, push its successor |

### Step 2: Key piece

This is where all the thinking goes.

#### Keep the k largest with a min-heap

It sounds backward, but the heap must make the *one to drop* easy to find. For the k largest, the one to drop is the smallest, so use a min-heap. For the k smallest, use a max-heap.

| Keep the k | Heap | C++ |
| --- | --- | --- |
| largest | min-heap | `priority_queue<int, vector<int>, greater<int>>` |
| smallest | max-heap | `priority_queue<int>` |

#### Order by a computed key

The heap can order anything: a distance, a frequency, a ratio. Push pairs `{key, item}`, so the heap compares the key first. For frequencies, count with a hash map first, then push `{count, value}`.

#### Ties need a rule

When two items have the same key, decide which wins, like the alphabetically smaller word. Put that rule in the comparator. For a heap that drops the worst, the comparator must put the *worse* item on top (Example B).

#### Decide later: keep the choices you might regret

Sometimes you must commit to something now but can upgrade later, like paying for a climb with bricks or a ladder. Push each choice into a heap. When you run out, pop the one that's cheapest to switch (Example C).

### Step 3: Picture

Write the heap's contents in sorted order after each step, as in the One run. Check that the top is the element you'd want to drop, or the one you'd want to take next.

### Step 4: Template

#### Pop the best, push its successor

To merge k sorted lists, push the first element of each. Pop the smallest; it's the next in the merged output. Push the next element from the list it came from. The heap holds one candidate per list, so each step is O(log k):

```cpp
// heap of {value, which list, position in that list}
while (!heap.empty()) {
    auto [value, list, pos] = heap.top(); heap.pop();
    output.push_back(value);
    if (pos + 1 < lists[list].size()) heap.push({lists[list][pos + 1], list, pos + 1});
}
```

#### Quickselect: the k-th once, without a heap

To find the k-th largest once, quickselect partitions the array around a pivot, like quicksort, but only recurses into the side that contains the answer. It averages O(n) instead of O(n log k), but it rearranges the array and has an O(n²) worst case. The heap is simpler and works on streams.

#### Counts are at most n: buckets instead of a heap

When the key is how often a value appears, the key is between 1 and n. Let `bucket[c]` list the values that appear exactly c times, and read the buckets from n down until k values are taken. O(n), with no heap.

```
values: 4 4 1 4 2 2      k = 2
bucket 3: 4      bucket 2: 2      bucket 1: 1
the 2 most frequent: 4 2
```

### Step 5: Result check

#### Know where the answer is

| The question | The answer is |
| --- | --- |
| The k-th largest | the top of the size-k min-heap |
| The k largest | everything in the heap, in any order unless asked |
| Something repeated until done | a value counted or built during the loop |

## Part 4: Cost and how to say it

#### Cost = n pushes and pops on a heap of size k

Each push or pop is O(log k), so keeping the k best of n values is O(n log k) time and O(k) space. Merging k lists with N elements in total is O(N log k).

#### What it's called

| Name | Shape |
| --- | --- |
| Top k, k-th largest | a heap of size k |
| K-way merge | one candidate per input |
| Priority queue | the C++ name for a heap |
| Quickselect | the k-th once, without a heap |

#### In two sentences

> A heap of size k keeps the k best values seen so far, with the worst of them on top, so each new value needs only one comparison to get in or be ignored. Each step costs O(log k), so the whole stream costs O(n log k), far less than sorting everything when k is small.

## Part 5: Recognizing it

| What you see in the problem | It's top k |
| --- | --- |
| The k largest, smallest, closest, or most frequent | A heap of size k |
| Repeatedly take the biggest and change it | A max-heap: pop, change, push |
| Merge k sorted lists, or the k smallest sums of pairs | One candidate per input |
| Commit now, upgrade the cheapest choice later | A heap of the choices made |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| A running median | [Heaps: two heaps](../two-heaps/GUIDE.md) |
| The next greater element for each position | [Stack: monotonic](../../stack/monotonic/GUIDE.md) |
| The max of every sliding window | [Stack: monotonic](../../stack/monotonic/GUIDE.md), with a deque |
| Sorting the whole input is fine and k is close to n | Just sort |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Take Gifts From the Richest Pile | Pop the best, change it, push it back |
| B. Top K Frequent Words | A computed key with a tie rule |
| C. Furthest Building You Can Reach | Decide later with a heap |
| D. Find K Pairs with Smallest Sums | One candidate per row, k-way |

### Example A: Take Gifts From the Richest Pile

[LeetCode 2558](https://leetcode.com/problems/take-gifts-from-the-richest-pile/). k times, take the largest pile and leave behind the floor of its square root. Return the total left.
`gifts = {25, 64, 9, 4, 100}`, `k = 4`

**1. Setup.** Every pile is a candidate. Each step needs the current largest.

**2. Key piece.** A max-heap: pop the largest, push its square root.

**3. Picture.**

| step | take | leave | heap after |
| --- | --- | --- | --- |
| 1 | 100 | 10 | 4 9 10 25 64 |
| 2 | 64 | 8 | 4 8 9 10 25 |
| 3 | 25 | 5 | 4 5 8 9 10 |
| 4 | 10 | 3 | 3 4 5 8 9 |

> The heap holds every pile, largest on top; I pop the top each step and push back its square root.

**4. Template.**

```cpp
long long pickGifts(vector<int>& gifts, int k) {
    priority_queue<int> heap(gifts.begin(), gifts.end());   // max-heap
    while (k--) {
        int top = heap.top(); heap.pop();
        heap.push((int)sqrt((double)top));
    }
    long long total = 0;
    while (!heap.empty()) { total += heap.top(); heap.pop(); }
    return total;
}
```

**5. Result check.** 3 + 4 + 5 + 8 + 9 = 29. The answer is summed after the loop, from everything left in the heap.

### Example B: Top K Frequent Words

[LeetCode 692](https://leetcode.com/problems/top-k-frequent-words/). Return the k most frequent words, sorted by frequency, then alphabetically.
`words = {"the", "day", "is", "sunny", "the", "the", "the", "sunny", "is", "is"}`, `k = 4`

**1. Setup.** Count each word with a hash map: the 4, is 3, sunny 2, day 1.

**2. Key piece.** A heap of size k that drops the *worst* word: lower count, or the same count and alphabetically later. So the comparator puts that word on top.

**3. Picture.** All four words fit, so nothing is dropped; the heap's order decides the output order.

> The heap holds the k best words, ordered with the worst (lowest count, then latest alphabetically) on top; I pop when it holds more than k.

**4. Template.**

```cpp
vector<string> topKFrequent(vector<string>& words, int k) {
    unordered_map<string, int> count;
    for (auto& w : words) count[w]++;
    auto worse = [](const pair<int, string>& a, const pair<int, string>& b) {
        if (a.first != b.first) return a.first > b.first;   // fewer occurrences is worse
        return a.second < b.second;                          // later alphabetically is worse
    };
    priority_queue<pair<int, string>, vector<pair<int, string>>, decltype(worse)> heap(worse);
    for (auto& [w, c] : count) {
        heap.push({c, w});
        if ((int)heap.size() > k) heap.pop();
    }
    vector<string> out;
    while (!heap.empty()) { out.push_back(heap.top().second); heap.pop(); }
    reverse(out.begin(), out.end());                         // best first
    return out;
}
```

**5. Result check.** The answer is `{"the", "is", "sunny", "day"}`. The heap pops the worst first, so the output is reversed at the end.

### Example C: Furthest Building You Can Reach

[LeetCode 1642](https://leetcode.com/problems/furthest-building-you-can-reach/). Moving to a taller building costs bricks equal to the climb, or one ladder. Return the furthest building index you can reach.
`heights = {4, 2, 7, 6, 9, 14, 12}`, `bricks = 5`, `ladders = 1`

**1. Setup.** Each upward climb is a choice: bricks or a ladder.

**2. Key piece.** Ladders should go to the biggest climbs. Give every climb a ladder at first, by pushing it into a min-heap. When there are more climbs than ladders, pop the smallest climb and pay for it with bricks instead.

**3. Picture.**

| move | climb | heap (ladder climbs) | bricks left |
| --- | --- | --- | --- |
| 0 → 1 | down | | 5 |
| 1 → 2 | 5 | 5 | 5 |
| 2 → 3 | down | 5 | 5 |
| 3 → 4 | 3 | 3 5 → pop 3: bricks | 2 |
| 4 → 5 | 5 | 5 5 → pop 5: bricks | −3: stop |

> The heap holds the climbs using ladders, smallest on top; I pop when there are more climbs than ladders, paying for the smallest with bricks.

**4. Template.**

```cpp
int furthestBuilding(vector<int>& heights, int bricks, int ladders) {
    priority_queue<int, vector<int>, greater<int>> ladderClimbs;   // min-heap
    for (int i = 0; i + 1 < (int)heights.size(); i++) {
        int climb = heights[i + 1] - heights[i];
        if (climb <= 0) continue;
        ladderClimbs.push(climb);
        if ((int)ladderClimbs.size() > ladders) {
            bricks -= ladderClimbs.top();                          // smallest climb gets bricks
            ladderClimbs.pop();
            if (bricks < 0) return i;
        }
    }
    return heights.size() - 1;
}
```

**5. Result check.** The answer is 4: the move from 4 to 5 can't be paid for. Reaching the last building returns `n − 1`.

### Example D: Find K Pairs with Smallest Sums

[LeetCode 373](https://leetcode.com/problems/find-k-pairs-with-smallest-sums/). Both arrays are sorted. Return the k pairs `(u, v)` with the smallest sums.
`nums1 = {1, 7, 11}`, `nums2 = {2, 4, 6}`, `k = 3`

**1. Setup.** Think of a grid: row i holds `nums1[i] + nums2[j]` for every j, and each row is sorted.

**2. Key piece.** K-way merge over the rows: push the first pair of each row. Pop the smallest sum; then push the next pair from the same row.

**3. Picture.**

| pop | sum | push next from its row | heap after |
| --- | --- | --- | --- |
| (1, 2) | 3 | (1, 4) = 5 | 5 9 13 |
| (1, 4) | 5 | (1, 6) = 7 | 7 9 13 |
| (1, 6) | 7 | (row ends) | 9 13 |

> The heap holds one candidate pair per row, smallest sum on top; I pop the smallest and push the next pair from its row.

**4. Template.**

```cpp
vector<vector<int>> kSmallestPairs(vector<int>& nums1, vector<int>& nums2, int k) {
    using T = tuple<int, int, int>;                  // {sum, row i, column j}
    priority_queue<T, vector<T>, greater<T>> heap;
    for (int i = 0; i < (int)nums1.size() && i < k; i++) heap.push({nums1[i] + nums2[0], i, 0});
    vector<vector<int>> out;
    while (!heap.empty() && (int)out.size() < k) {
        auto [sum, i, j] = heap.top(); heap.pop();
        out.push_back({nums1[i], nums2[j]});
        if (j + 1 < (int)nums2.size()) heap.push({nums1[i] + nums2[j + 1], i, j + 1});
    }
    return out;
}
```

**5. Result check.** The answer is `{1, 2}, {1, 4}, {1, 6}`. Only the first k rows are pushed: a row beyond k can't hold any of the k smallest, because each earlier row's first pair is smaller.

## Part 7: Checklist

**Setup**

- [ ] You know which shape it is: a size-k heap, pop-and-push, or one candidate per input.

**Key piece**

- [ ] The heap's direction is right: a min-heap keeps the k largest.
- [ ] Ties have a rule in the comparator.

**Picture**

- [ ] You can write the heap's contents after each step, and the top is the one to drop or take.

**Template**

- [ ] The heap is popped as soon as it's over size k.
- [ ] When the key is a count up to n, buckets replace the heap.

**Result check**

- [ ] The answer comes from the right place: the top, the whole heap (reversed if needed), or a running value.

## Part 8: Self-test

<details>
<summary>1. Why keep the k largest in a min-heap, not a max-heap?</summary>

The heap must make the one to drop easy to find. Among the k largest, the one to drop is the smallest, so it should be on top.
</details>

<details>
<summary>2. Find the median of a stream. One heap of size k?</summary>

No: the median's position moves as values arrive, and one heap only sees one end. Two heaps keep both halves, with the middle at their tops.
</details>

<details>
<summary>3. How does a k-way merge work?</summary>

Put the first element of each input in a min-heap. Pop the smallest, output it, and push the next element from the same input. The heap always holds one candidate per input.
</details>

<details>
<summary>4. When is quickselect better than a heap?</summary>

When you need the k-th value once, from an array you can rearrange: it averages O(n). A heap is better for streams or when you need all k values.
</details>

<details>
<summary>5. How does a heap let you "decide later"?</summary>

Commit to the expensive-to-change choice for everything, pushing each into a heap. When you run out, pop the one that's cheapest to switch and switch it.
</details>

<details>
<summary>6. Why can the k most frequent values be found in O(n) without a heap?</summary>

A count is between 1 and n, so values can sit in buckets by count, read from the top down.
</details>

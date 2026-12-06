# Heaps: Two Heaps

## The whole idea

```
values so far:  1  3  5  15

low (max-heap):   1  3   ← top 3
high (min-heap):         5  15   ← top 5
                       └──┘
                 the boundary: median = (3 + 5) / 2 = 4
```

Some questions need the element *at a boundary* inside a changing collection, like the middle of all values so far. One heap only knows an end. Two heaps facing each other know the boundary: a max-heap holds everything below it, a min-heap holds everything above it, and their two tops sit right at the boundary. After each insert, move one element across if needed to keep the split where it belongs.

**What does each heap hold, and when does an item move from one to the other?**

| Word | Meaning |
| --- | --- |
| Low heap | A max-heap of the smaller part; its top is the largest of the small ones |
| High heap | A min-heap of the larger part; its top is the smallest of the large ones |
| Boundary | Where the two parts meet, given by the two tops |
| Rebalance | Move one top to the other heap so the sizes, or the rule, hold again |
| Pool | A group of items that might move to the other group later, like free and busy servers |

## Part 1: Intuition

### Splitting a line of people by height

A teacher keeps the class in two groups: the shorter half and the taller half. She only ever needs two people to find the middle height: the tallest person in the short group and the shortest person in the tall group. When a new student arrives, they join a group, and if the groups get uneven, one person at the boundary switches sides.

### What made it work

The brute force sorts every value each time the middle is needed: O(n log n) each time. Only the values next to the middle need to be in order.

1. **Only the boundary matters.** The middle is always at one of the two tops, so nobody else needs to be ordered.
2. **One move fixes each insert.** A new value can unbalance the groups by at most one, so at most one element crosses. Each insert costs O(log n).

## Part 2: The template and the routine

### The template

```cpp
priority_queue<int> low;                               // max-heap: the smaller half
priority_queue<int, vector<int>, greater<int>> high;   // min-heap: the larger half
void add(int x) {
    low.push(x);
    high.push(low.top()); low.pop();                   // move low's largest up
    if (high.size() > low.size()) { low.push(high.top()); high.pop(); }
}
// median: low.top(), or the average of both tops
```

Pushing into `low` and then moving its top to `high` guarantees the order rule: every value in `low` is at most every value in `high`. The last line fixes the sizes.

After each insert, every value in `low` is at most every value in `high`, and `low` has the same number of values or one more. The middle is always at a top.

### The routine

1. **Setup.** What are the two groups?
2. **Key piece.** What each heap holds, and the rule for moving items between them. This is where all the thinking goes.
3. **Picture.** Write both heaps after each step, and check the order rule and the sizes.
4. **Template.** Insert, then rebalance.
5. **Result check.** Read the answer from the tops: one top, or both.

Before any code, fill in one sentence:

```cpp
// Heap A holds ___, heap B holds ___, and an item moves when ___.
```

### One run

Add `5, 15, 1, 3` to a stream and report the median after each.

1. **Setup.** The smaller half and the larger half.
2. **Key piece.** `low` holds the smaller half and is never smaller than `high`; it can have one extra.
3. **Picture.**

   | add | after pushing to low and moving its top up | rebalance | low | high | median |
   | --- | --- | --- | --- | --- | --- |
   | 5 | low {}, high {5} | move 5 down | 5 | | 5 |
   | 15 | low {5}, high {15} | | 5 | 15 | 10 |
   | 1 | low {1}, high {5, 15} | move 5 down | 1 5 | 15 | 5 |
   | 3 | low {1, 3}, high {5, 15} | | 1 3 | 5 15 | 4 |

4. **Template.** Each `add` is two or three heap operations.
5. **Result check.** With an odd count, the median is `low.top()`. With an even count, it's the average of both tops.

> Heap A holds the smaller half, heap B holds the larger half, and an item moves when the halves' sizes differ by more than one.

## Part 3: The routine, step by step

### Step 1: Setup

#### Two kinds of two-heap problems

| The question | The two heaps hold |
| --- | --- |
| A value at a position in sorted order, like the median or a percentile | the part below and the part above |
| Items that move between two states, like free and busy | one state each |

### Step 2: Key piece

This is where all the thinking goes.

#### A boundary at a fixed position: keep the sizes right

For the median, `low` holds ⌈n/2⌉ elements. For the 75th percentile, `low` holds ⌈3n/4⌉. After each insert, move tops across until `low` has exactly that size. The answer is always `low.top()` (Example B).

#### Two pools: move items when their state changes

When items switch between two groups, like a server going from busy to free when its task ends, give each group its own heap, ordered by what that group needs: the free servers by weight, the busy ones by finish time. Before each decision, move everything whose state has changed.

#### Matching two sides: compare the tops

When buyers and sellers wait in two heaps, a trade happens while the best buyer's price is at least the best seller's price. Compare the tops, trade, and repeat until they no longer cross (Example A).

### Step 3: Picture

Write both heaps in sorted order after each step, like the One run. Two things must always be true:

- Every item in the low heap is at most every item in the high heap, or for pools, each item is in the right group.
- The sizes match the rule.

### Step 4: Template

#### Insert into one heap, then pass the top across

Always pushing into `low` and passing its top to `high` keeps the order rule automatically, no matter which side the new value belongs on. Then fix only the sizes.

#### Removing an arbitrary element: lazy deletion

A heap can't remove an element from the middle. For a sliding window, record the elements that should be removed in a hash map, and only delete them when they reach a top. Keep track of each heap's *real* size separately.

### Step 5: Result check

#### Read from the right top

| The question | The answer |
| --- | --- |
| Median, odd count | `low.top()` |
| Median, even count | the average of both tops; watch for overflow with large values |
| A percentile | `low.top()`, with `low` sized to that position |
| Pools | whatever the decisions produced along the way |

## Part 4: Cost and how to say it

#### Cost = a few heap operations per insert

Each insert does a constant number of pushes and pops: O(log n) per insert, and O(1) to read the boundary. Space is O(n).

#### What it's called

| Name | Shape |
| --- | --- |
| Two heaps, median of a stream | a boundary between two halves |
| Order book | buyers and sellers matched at the tops |
| Free and busy pools | items switching between two groups |

#### In two sentences

> A max-heap holds everything below the boundary and a min-heap everything above, so the two tops are always the boundary itself. Each insert moves at most one element across to keep the split in place, costing O(log n), and the answer is read from the tops in O(1).

## Part 5: Recognizing it

| What you see in the problem | It's two heaps |
| --- | --- |
| The median, or a percentile, of a changing stream | Low and high halves |
| Buyers and sellers, or bids and asks | Match the tops |
| Free and busy servers, rooms, or workers | Two pools |
| Choices that become available over time | Locked and available pools |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The k largest, with k fixed | [Heaps: top k](../top-k/GUIDE.md) |
| The median of a fixed array, once | Sort, or quickselect |
| The max of every sliding window | [Stack: monotonic](../../stack/monotonic/GUIDE.md), with a deque |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Number of Orders in the Backlog | Two sides matched at their tops |
| B. A running 75th percentile | The boundary at any fixed fraction |

### Example A: Number of Orders in the Backlog

[LeetCode 1801](https://leetcode.com/problems/number-of-orders-in-the-backlog/). Each order is `[price, amount, type]`, with type 0 for buy and 1 for sell. A buy matches the cheapest waiting sell if that price is at most the buy's; a sell matches the highest waiting buy if that price is at least the sell's. Unmatched amounts wait. Return the total amount waiting at the end, mod 10^9 + 7.
`orders = {{10, 5, 0}, {15, 2, 1}, {25, 1, 1}, {30, 4, 0}}`

**1. Setup.** Two sides: waiting buys and waiting sells.

**2. Key piece.** Buys in a max-heap by price; sells in a min-heap by price. A new order trades with the other side's top while the prices cross, then whatever is left waits on its own side.

**3. Picture.**

| order | trades | waiting buys | waiting sells |
| --- | --- | --- | --- |
| buy 5 at 10 | none (no sells) | 5 at 10 | |
| sell 2 at 15 | none: 10 < 15 | 5 at 10 | 2 at 15 |
| sell 1 at 25 | none | 5 at 10 | 2 at 15, 1 at 25 |
| buy 4 at 30 | 2 at 15, then 1 at 25 | 5 at 10, 1 at 30 | |

> Heap A holds the waiting buys, heap B holds the waiting sells, and an amount leaves both when the best buy price meets the best sell price.

**4. Template.**

```cpp
int getNumberOfBacklogOrders(vector<vector<int>>& orders) {
    priority_queue<pair<int, long long>> buys;                                // highest price on top
    priority_queue<pair<int, long long>, vector<pair<int, long long>>, greater<>> sells;   // lowest on top
    for (auto& o : orders) {
        int price = o[0]; long long amount = o[1];
        if (o[2] == 0) {
            while (amount > 0 && !sells.empty() && sells.top().first <= price) {
                auto [p, a] = sells.top(); sells.pop();
                long long m = min(amount, a);
                amount -= m; a -= m;
                if (a > 0) sells.push({p, a});
            }
            if (amount > 0) buys.push({price, amount});
        } else {
            while (amount > 0 && !buys.empty() && buys.top().first >= price) {
                auto [p, a] = buys.top(); buys.pop();
                long long m = min(amount, a);
                amount -= m; a -= m;
                if (a > 0) buys.push({p, a});
            }
            if (amount > 0) sells.push({price, amount});
        }
    }
    long long total = 0;
    while (!buys.empty()) { total += buys.top().second; buys.pop(); }
    while (!sells.empty()) { total += sells.top().second; sells.pop(); }
    return total % 1000000007;
}
```

**5. Result check.** 5 + 1 = 6 waiting. Amounts can be up to 10^9 each, so they're `long long`, and the total is taken mod 10^9 + 7 at the end.

### Example B: A running 75th percentile

After each new score, report the 75th percentile so far: the value at position ⌈3n/4⌉ in sorted order, counting from 1.
`scores = {50, 10, 80, 30, 70, 20}`

**1. Setup.** The part at or below the percentile, and the part above.

**2. Key piece.** `low` holds the smallest ⌈3n/4⌉ values, so its top is the answer. After each insert, move tops from `high` to `low` until `low` has that size.

**3. Picture.**

| n | add | ⌈3n/4⌉ | low | high | answer |
| --- | --- | --- | --- | --- | --- |
| 1 | 50 | 1 | 50 | | 50 |
| 2 | 10 | 2 | 10 50 | | 50 |
| 3 | 80 | 3 | 10 50 80 | | 80 |
| 4 | 30 | 3 | 10 30 50 | 80 | 50 |
| 5 | 70 | 4 | 10 30 50 70 | 80 | 70 |
| 6 | 20 | 5 | 10 20 30 50 70 | 80 | 70 |

> Heap A holds the smallest ⌈3n/4⌉ scores, heap B holds the rest, and an item moves when heap A is below that size.

**4. Template.** The same insert as the median, with a different target size.

```cpp
vector<int> runningPercentile75(vector<int>& scores) {
    priority_queue<int> low;
    priority_queue<int, vector<int>, greater<int>> high;
    vector<int> out;
    for (int i = 0; i < (int)scores.size(); i++) {
        low.push(scores[i]);
        high.push(low.top()); low.pop();                  // keeps every low value <= every high value
        int want = (3 * (i + 1) + 3) / 4;                 // ceil(3n / 4)
        while ((int)low.size() < want) { low.push(high.top()); high.pop(); }
        out.push_back(low.top());
    }
    return out;
}
```

**5. Result check.** The answers are `50, 50, 80, 50, 70, 70`. The target size only ever grows by 0 or 1 per insert, so the `while` runs at most once, but writing it as a loop keeps it correct for any fraction.

## Part 7: Checklist

**Setup**

- [ ] You know which kind it is: a boundary between two parts, or two pools.

**Key piece**

- [ ] Each heap's direction is right: a max-heap below the boundary, a min-heap above.
- [ ] The size rule, or the rule for moving between pools, is written down.

**Picture**

- [ ] Every low value is at most every high value after each step.

**Template**

- [ ] Each insert goes through one heap and passes its top across, then fixes the sizes.

**Result check**

- [ ] The answer is read from the right top, and an average of two tops can't overflow.

## Part 8: Self-test

<details>
<summary>1. Why are two heaps enough to find the median?</summary>

The median is always at the boundary, and the two tops are exactly the values on each side of it.
</details>

<details>
<summary>2. Why push into low and then move its top to high, instead of comparing first?</summary>

It keeps every value in low at most every value in high automatically, no matter where the new value belongs. Then only the sizes need fixing.
</details>

<details>
<summary>3. How do you get a percentile other than the median?</summary>

Keep low at the size of that position, like ⌈3n/4⌉ for the 75th percentile, and read `low.top()`.
</details>

<details>
<summary>4. Track the k-th largest value of a stream, with k fixed. Two heaps?</summary>

One is enough: a min-heap of the k largest, with the k-th at its top. Two heaps are for a boundary that moves with the count, like the median.
</details>

<details>
<summary>5. How do you remove an element that isn't at a top?</summary>

Lazy deletion: record it in a hash map, and only remove it when it reaches a top. Track each heap's real size separately.
</details>

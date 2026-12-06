# Greedy: Commit to the Safe Choice

## The whole idea

```
coins 25 10 5 1, amount 63:      25  25  10  1  1  1     6 coins, optimal
coins 4 3 1, amount 6:           4   1   1               3 coins
                                 3   3                   2 coins: greedy was wrong
```

A greedy algorithm makes the best-looking choice right now, commits to it, and never reconsiders. When that's safe, it turns a search over many combinations into one pass, usually after sorting. When it isn't safe, it gives wrong answers with no warning. So greedy has a template, but its key piece is a *proof*: why the first choice can't hurt.

**In what order do I make the choices, and why is the first one always safe?**

| Word | Meaning |
| --- | --- |
| Choice | One decision: take this item, use this coin, jump this far |
| Greedy choice | The choice that looks best right now, by some key |
| Safe | Some best answer agrees with this choice |
| Exchange argument | The proof: take any best answer, swap its first choice for yours, and show it doesn't get worse |
| Frontier | What the choices so far have reached, like the farthest index or the next free value |

## Part 1: Intuition

### Making change

A cashier making 63 cents grabs the biggest coin that fits, again and again: 25, 25, 10, 1, 1, 1. With US coins, that's always the fewest coins. Each bigger coin is worth a whole number of smaller ones, so using it never costs extra later.

Change the coins to 4, 3, and 1, and the same habit fails: for 6 it gives 4 + 1 + 1, but 3 + 3 uses fewer coins. Nothing in the procedure warns you. The habit was only correct because of a property of the coins.

### What made it work

The brute force tries every combination of choices: exponentially many. When one choice is provably safe, every branch that doesn't take it is waste.

1. **The first choice was safe.** With US coins, some fewest-coins answer always uses the biggest coin that fits. Once that's true, the rest is a smaller version of the same problem.
2. **Choices never need undoing.** Greedy commits, so it's one pass: no branches, no table.

The danger is the same as eyeballing a binary search predicate: an example that works isn't a proof. Always try to break the choice with a small counterexample first.

## Part 2: The template and the routine

### The template

```cpp
sort(items.begin(), items.end(), byKey);   // the order that makes the first choice safe
for (auto& x : items) {
    if (/* x fits the current plan */) take(x);
}
```

Some greedy problems don't sort: they keep a frontier, like the farthest index reached so far, and extend it in one pass. The routine is the same.

Greedy's loop is just sort, then take. The work is choosing the order and proving it safe, so the proof is part of the key piece, not an extra. After each choice, some best answer still contains every choice made so far. That's what the proof shows, and it's why greedy never undoes a choice.

### The routine

1. **Setup.** What is one choice, and what does the answer look like?
2. **Key piece.** The order and the greedy choice. This is where all the thinking goes.
3. **Picture.** Try to break it with a small example. Then prove it by swapping.
4. **Template.** Sort by the key and take in one pass, or extend a frontier.
5. **Result check.** What if no plan works?

Before any code, fill in one sentence:

```cpp
// I process in order of ___, and taking ___ first is safe because ___.
```

### One run

Make 63 cents with the fewest US coins (25, 10, 5, 1).

1. **Setup.** A choice is one coin. The answer is a count.
2. **Key piece.** Largest coin first: take the biggest coin that still fits.
3. **Picture.** Try to break it: with US coins, every coin is worth a whole number of the next smaller one, so trading one big coin for smaller ones never uses fewer. That's why the largest coin is safe here. With 4, 3, and 1, the counterexample 6 = 3 + 3 breaks it.
4. **Template.**

   | remaining | coin taken | coins so far |
   | --- | --- | --- |
   | 63 | 25 | 1 |
   | 38 | 25 | 2 |
   | 13 | 10 | 3 |
   | 3 | 1 | 4 |
   | 2 | 1 | 5 |
   | 1 | 1 | 6 |

5. **Result check.** 6 coins. Because a 1-cent coin exists, every amount can be made, so there's no "impossible" case.

> I process the coins from largest to smallest, and taking the largest that fits is safe because each coin is worth a whole number of smaller ones.

## Part 3: The routine, step by step

### Step 1: Setup

#### Name one choice

Greedy works on a sequence of choices: which item next, which coin, how far to jump, which task to schedule. Name the choice before looking for a rule. If you can't say what one choice is, it probably isn't greedy.

### Step 2: Key piece

This is where all the thinking goes.

#### The order is the algorithm

Most greedy solutions are "sort by the right key, then take in order." Common keys:

| The goal | Sort by |
| --- | --- |
| Keep the most non-overlapping intervals | end time |
| Pack the most value into limited space | value per unit |
| Split items between two options at the lowest cost | the difference between the two costs |
| Match small to small | the value itself, on both sides |

#### A frontier instead of a sort

When the input already has an order, like positions on a line, greedy keeps one number that summarizes everything so far: the farthest reachable index, the next value that's still free, the fuel left. Each element updates it in O(1).

#### Constraints from both sides: two passes

When each element must satisfy a rule with its left neighbor *and* its right neighbor, satisfy the left rules in a left-to-right pass, then the right rules in a right-to-left pass, keeping the larger requirement.

#### Unknowns: track the lowest and highest the count can be

When some elements can turn out several ways, don't guess. Keep the lowest and the highest value a running count could have. A known step moves both. An unknown step moves the lowest down and the highest up. If the highest drops below the limit, nothing works. If only the lowest does, raise it back to the limit: those choices are ruled out, and others remain.

Each `?` below is +1, −1, or nothing. The count must never go below 0, and must end at 0.

| step | + | ? | − | − |
| --- | --- | --- | --- | --- |
| low | 1 | 0 | 0 | 0 |
| high | 1 | 2 | 1 | 0 |

The two −1s each push the low to −1, and it's raised back to 0. The count can end at 0, since 0 is between low and high: the `?` is a +. This works when every value between low and high can really happen, as it can when an unknown may also do nothing.

### Step 3: Picture

#### Try to break it first

Before trusting a greedy rule, spend a minute trying to break it with a tiny input: two or three items, chosen to make the "obvious" choice look good but be wrong. The coins 4, 3, 1 with amount 6 are the classic example. If you find a counterexample, the problem needs [dynamic programming](../dynamic-programming/README.md).

#### Then prove it by swapping

To show the greedy choice is safe: take any best answer. If its first choice isn't yours, swap yours in. Show the result is still valid and no worse. Then every best answer can be turned into one that starts with your choice, so committing to it can't lose (Example B).

#### Or prove it stays ahead

The other common proof compares your answer with a best one step by step. Show that after each step, yours is at least as good on some measure, like the number of intervals chosen or the farthest point reached. If it never falls behind, it can't finish behind. Taking the interval that ends first stays ahead: after k picks, its k-th interval ends no later than the k-th interval of any other valid choice.

### Step 4: Template

#### Sort once, take once

After sorting by the key, one pass decides everything. Don't re-sort inside the loop. A comparator answers "must a come before b?": it must return false when a and b are equal, so write `<`, never `<=`, or `sort` can misbehave. If the best choice keeps changing as you go, a heap is usually what's needed.

### Step 5: Result check

#### Decide what "impossible" returns

Some greedy plans can fail: the frontier stops before the end, or the items run out before the goal is met. Return the value the problem asks for, like −1 or false, instead of a partial answer.

## Part 4: Cost and how to say it

#### Cost = one sort, then one pass

Usually O(n log n) for the sort and O(n) for the pass. Frontier problems without a sort are O(n).

#### What it's called

| Name | Shape |
| --- | --- |
| Greedy | commit to the best choice now |
| Exchange argument | the proof: swap in the greedy choice without getting worse |
| Interval scheduling | earliest end first |

#### In two sentences

> Greedy sorts the choices by a key and commits to each one in order, never reconsidering, which makes it a single pass. It's correct only when an exchange argument shows that some best answer starts with the greedy choice, so always try to break it with a small example first.

## Part 5: Recognizing it

| What you see in the problem | It might be greedy |
| --- | --- |
| "Maximum" or "minimum" with a natural order, like sizes, deadlines, or positions | Sort by the key, take in order |
| Can you reach the end? The fewest jumps? | A frontier |
| Split between two options at the lowest total cost | Sort by the difference |
| A rule involving both neighbors | Two passes |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| A small counterexample breaks the greedy choice | [Dynamic programming](../dynamic-programming/README.md) |
| The best choice changes as items are added | [Heaps: top k](../heaps/top-k/GUIDE.md) |
| Merging or counting overlapping intervals | [Intervals](../intervals/GUIDE.md) |
| The answer is a number you can test, like a speed or a capacity | [Binary search](../binary-search/GUIDE.md) on the answer |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Maximum Units on a Truck | Sort by value per item |
| B. Two City Scheduling | Sort by the difference, proved by swapping |
| C. Minimum Increment to Make Array Unique | A frontier: the next free value |

### Example A: Maximum Units on a Truck

[LeetCode 1710](https://leetcode.com/problems/maximum-units-on-a-truck/). Each box type is `[count, unitsPerBox]`. The truck holds `truckSize` boxes. Return the most units.
`boxTypes = {{5, 10}, {2, 5}, {4, 7}, {3, 9}}`, `truckSize = 10`

**1. Setup.** A choice is one box. Every box takes the same space.

**2. Key piece.** Sort by units per box, largest first, and take as many as fit.

**3. Picture.** Try to break it: if any box with fewer units is on the truck while a box with more units is left behind, swap them. Same space, more units. So the best load always takes the highest-unit boxes first.

> I process box types in order of units per box, largest first, and taking the most units first is safe because swapping a lower-unit box for a higher one never loses.

**4. Template.**

| box type | take | units so far | space left |
| --- | --- | --- | --- |
| 5 boxes × 10 | 5 | 50 | 5 |
| 3 boxes × 9 | 3 | 77 | 2 |
| 4 boxes × 7 | 2 | 91 | 0 |

```cpp
int maximumUnits(vector<vector<int>>& boxTypes, int truckSize) {
    sort(boxTypes.begin(), boxTypes.end(),
         [](auto& a, auto& b) { return a[1] > b[1]; });   // most units per box first
    int units = 0;
    for (auto& b : boxTypes) {
        int take = min(b[0], truckSize);
        units += take * b[1];
        truckSize -= take;
        if (truckSize == 0) break;
    }
    return units;
}
```

**5. Result check.** The answer is 91. If the boxes run out before the truck is full, the loop just ends, and the total is still correct.

### Example B: Two City Scheduling

[LeetCode 1029](https://leetcode.com/problems/two-city-scheduling/). 2n people each have a cost to fly to city A and to city B. Send exactly n to each city at the lowest total cost.
`costs = {{10, 20}, {30, 200}, {400, 50}, {30, 20}}`

**1. Setup.** A choice is which city one person goes to.

**2. Key piece.** Sort by `costA − costB`. The first n go to A; the rest go to B.

**3. Picture.** Prove it by swapping: suppose person x goes to B and person y goes to A, but x has a smaller `costA − costB` than y. Swapping them changes the total by `(costA(x) − costB(x)) − (costA(y) − costB(y))`, which is negative or zero. So the best answer always sends the smallest differences to A.

| person | cost A | cost B | A − B |
| --- | --- | --- | --- |
| 2nd | 30 | 200 | −170 |
| 1st | 10 | 20 | −10 |
| 4th | 30 | 20 | 10 |
| 3rd | 400 | 50 | 350 |

> I process people in order of how much cheaper A is than B, and sending the first half to A is safe because swapping any A and B pair out of that order costs more.

**4. Template.**

```cpp
int twoCitySchedCost(vector<vector<int>>& costs) {
    sort(costs.begin(), costs.end(),
         [](auto& a, auto& b) { return a[0] - a[1] < b[0] - b[1]; });
    int n = costs.size() / 2, total = 0;
    for (int i = 0; i < (int)costs.size(); i++)
        total += i < n ? costs[i][0] : costs[i][1];
    return total;
}
```

**5. Result check.** 30 + 10 to A, and 20 + 50 to B: the answer is 110. Exactly half go to each city by construction, so there's no impossible case.

### Example C: Minimum Increment to Make Array Unique

[LeetCode 945](https://leetcode.com/problems/minimum-increment-to-make-array-unique/). Each move adds 1 to an element. Return the fewest moves that make all values different.
`nums = {3, 2, 1, 2, 1, 7}`

**1. Setup.** Sort: `{1, 1, 2, 2, 3, 7}`. A choice is the final value of each element.

**2. Key piece.** Keep a frontier `need`: the smallest value not yet used. Each element becomes `max(itself, need)`, the smallest unused value it can reach.

**3. Picture.** Giving an element a bigger value than needed would only push later elements higher, so taking the smallest free value is safe.

> I process values in sorted order, and giving each the smallest free value it can reach is safe because a bigger value only crowds the rest.

**4. Template.**

| x | becomes | moves for it | total | next free |
| --- | --- | --- | --- | --- |
| 1 | 1 | 0 | 0 | 2 |
| 1 | 2 | 1 | 1 | 3 |
| 2 | 3 | 1 | 2 | 4 |
| 2 | 4 | 2 | 4 | 5 |
| 3 | 5 | 2 | 6 | 6 |
| 7 | 7 | 0 | 6 | 8 |

```cpp
int minIncrementForUnique(vector<int>& nums) {
    sort(nums.begin(), nums.end());
    long long moves = 0, need = 0;
    for (int x : nums) {
        long long target = max<long long>(x, need);
        moves += target - x;
        need = target + 1;
    }
    return moves;
}
```

**5. Result check.** The answer is 6. Every element can always be raised, so there's no impossible case.

## Part 7: Checklist

**Setup**

- [ ] You can say what one choice is.

**Key piece**

- [ ] The sort key, or the frontier, is named.
- [ ] Unknown elements keep the lowest and highest the count can be.

**Picture**

- [ ] You tried to break the greedy choice with a two- or three-item example.
- [ ] You can explain why swapping the greedy choice into a best answer doesn't make it worse.
- [ ] Or you can show it stays ahead of any other answer at every step.

**Template**

- [ ] The sort happens once, before the pass.
- [ ] The comparator uses `<`, never `<=`.

**Result check**

- [ ] "No plan works" returns what the problem asks for.

## Part 8: Self-test

<details>
<summary>1. Why can't a working example prove a greedy algorithm correct?</summary>

The greedy choice can be right on many inputs and wrong on one. Largest coin first works for US coins and fails for coins 4, 3, 1 with amount 6.
</details>

<details>
<summary>2. What is an exchange argument?</summary>

Take any best answer whose first choice differs from the greedy one, swap the greedy choice in, and show the answer is still valid and no worse. Then committing to the greedy choice can't lose.
</details>

<details>
<summary>3. What should you do when you find a counterexample?</summary>

Drop greedy and use dynamic programming, which considers every choice instead of committing to one.
</details>

<details>
<summary>4. What's a frontier, and when do you use one?</summary>

One number summarizing every choice so far, like the farthest reach or the next free value. Use it when the input already has an order and each element can update it in O(1).
</details>

<details>
<summary>5. Keep the most non-overlapping intervals by always taking the shortest one first. Safe?</summary>

No. With {1, 5}, {4, 7}, {6, 10}, the shortest is {4, 7}, and it overlaps both others: one interval. Taking the one that ends first keeps {1, 5} and {6, 10}: two.
</details>

<details>
<summary>6. What does it mean for a greedy answer to stay ahead?</summary>

After every step, it's at least as good as any other answer on some measure, so it can't finish behind.
</details>

<details>
<summary>7. Each `?` can be +1, −1, or nothing. How do you check that a running count can stay at 0 or above and end at 0?</summary>

Track the lowest and highest the count can be. Raise the lowest back to 0 when it drops below, fail if the highest does, and succeed if 0 is between them at the end.
</details>

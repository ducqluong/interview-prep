# Binary Search: Find the First True

## The whole idea

Every binary search problem is secretly this:

```
x:      0  1  2  3  4  5  6  7
ok(x):  F  F  F  F  T  T  T  T
                    ^
                    the answer: the first T
```

You write a predicate `ok(x)`: a yes/no question about each candidate. Its answers go F, F, …, then T, T, … and never go back to F. Binary search finds the flip. That's the entire algorithm. Every "variant" is just a different `ok(x)`.

**Which predicate flips exactly once, and where does it flip?**

| Word | Meaning |
| --- | --- |
| Candidate | One value the search can test: an index, a speed, a rate |
| Predicate, `ok(x)` | A yes/no question about one candidate |
| Test | Evaluate `ok` at one candidate |
| Flip | The place where the answers change from F to T. "Flips once" means they change exactly once |
| Negate | Replace a predicate with its opposite: every T becomes F, and every F becomes T |
| Range | The candidates the search starts with |
| Window | The candidates still left, `[lo, hi]` |
| Result check | The test of `lo` after the loop, when "none" or an exact match matters |

## Part 1: Intuition

### The stolen bike

Your bike was stolen sometime in the last 48 hours. You have the CCTV footage. In every frame before the theft, the bike is there. In every frame after, it's gone. "Is the bike gone in this frame?" reads `F F F … F T T … T`.

You don't watch 48 hours of footage. You jump to hour 24. Is the bike still there? Then the theft came later, so skip the first 24 hours. Is the bike gone? Then the theft came at hour 24 or earlier, so skip the last 24 hours. One look removes half the footage.

Keep halving, and after 18 looks you're down to the exact second. Double the footage, and you need just one more look.

| Candidates | Looks needed |
| --- | --- |
| 1,000 | 10 |
| 1,000,000 | 20 |
| 1,000,000,000 | 30 |

### What made it work

The brute force tests every candidate in order: O(n) tests. Each test already says which side the answer is on, so testing the rest of that side is waste.

1. **One look tells you which side the answer is on.** That works only because the answers flip once. If the bike could disappear and come back, "gone" at hour 24 would tell you nothing about hour 10.
2. **You can jump straight to the middle.** A linked list can't do this: reaching the middle already takes a linear walk.

So never ask "is the array sorted?" Ask "**is there a predicate that flips once?**" A sorted array is just the most common place to find one.

### The window

Keep two markers, `lo` and `hi`. The window `[lo, hi]` always contains the answer. Each step tests the middle, works out which half can't contain the answer, and throws that half away. When one candidate is left, it's the answer, because it's the only place the answer could still be.

## Part 2: The template and the routine

### The template

```cpp
int lo = /* smallest candidate */, hi = /* a candidate known to be T, or one past the last */;
while (lo < hi) {
    int mid = lo + (hi - lo) / 2;
    if (ok(mid)) hi = mid;   // mid works; an earlier one might too
    else lo = mid + 1;       // mid fails; answer is later
}
return lo;  // first x where ok(x) is true, or the starting hi if none is
```

You never edit this loop. Each problem only chooses `ok` and the starting `lo` and `hi`.

### The routine

Run these five steps on every problem. Part 3 explains each one.

1. **Setup.** Am I searching over indices or answer values? Set `lo` and `hi`.
2. **Predicate.** Write `ok(x)` as a yes/no question.
3. **Picture.** Write the F/T row, and say why it flips exactly once.
4. **Template.** Paste it unchanged.
5. **Result check.** Decide what `lo` means, and whether it needs checking.

Before any code, fill in one sentence:

```cpp
// Searching over ___, predicate is ___, it flips because ___.
```

### One run

Find the index of the first 7 in `nums = {1, 3, 5, 7, 7, 9}`, or -1 if there is none.

1. **Setup.** Indices. `lo = 0`. `hi = 6`, one past the end, in case there is no 7.
2. **Predicate.** `nums[i] >= 7`.
3. **Picture.**

   ```
   index:  0  1  2  3  4  5
   nums:   1  3  5  7  7  9
   >= 7 ?  F  F  F  T  T  T
   ```

   It flips once because the array is sorted.
4. **Template.**

   | lo | hi | mid | nums[mid] | ok(mid) | Action |
   | --- | --- | --- | --- | --- | --- |
   | 0 | 6 | 3 | 7 | T | hi = 3 |
   | 0 | 3 | 1 | 3 | F | lo = 2 |
   | 2 | 3 | 2 | 5 | F | lo = 3 |
   | 3 | 3 | | | | return 3 |

5. **Result check.** `lo = 3` is the first element ≥ 7, but that element might not be a 7. Here `3 < 6` and `nums[3] == 7`, so the answer is 3.

> Searching over indices `[0, n)`, predicate is `nums[i] >= 7`, it flips because the array is sorted.

## Part 3: The routine, step by step

Every rule in this guide lives in the step where you need it.

### Step 1: Setup

First decide what you're searching over:

| Searching over | You're looking for | Candidates |
| --- | --- | --- |
| Indices | a position in an array | `0` to `n − 1` |
| Answer values | the smallest or largest number that works | a range, like `1` to `10^9` |

Then set the two ends of the range.

#### `lo` is the smallest candidate the predicate answers correctly

Extra candidates below the answer are just more F's, so a `lo` that's too small only costs a few extra steps, as long as the predicate still answers correctly there. Below that point, the predicate fails in one of two ways:

| Candidate | What goes wrong |
| --- | --- |
| Eating speed 0 | It crashes: counting hours divides by zero |
| A ship smaller than the heaviest package | It lies: the package gets its own day without anyone checking that it fits, so the predicate says T. On weights `[3, 10]` with 2 days, the search returns 3 instead of 10 |

The lie is worse, because nothing breaks. Start `lo` where the predicate stops lying, which here is also the true lower bound: no ship smaller than the heaviest package can work.

#### `hi` must be a T: a real one, or the pretend T

The template treats `hi` as a T and never tests it, so if the starting `hi` isn't really T, the first T can be outside the window. There are two ways to get a T.

**A candidate you know works.** In answer search, pick a value that definitely works, like a speed fast enough to finish anything. If `hi` doesn't really work, the answer is outside the window, and the template returns `hi` with no error.

**One past the last candidate.** `mid` is always less than `hi`, so the loop never tests the starting `hi`. That means `hi` can sit one past the end, and the template treats it as a T without testing it. It stands for "no real candidate qualifies." This is why `hi = n` is safe on an array of size `n`.

`nums = {1, 3, 5, 7, 7, 9}`, target 10:

```
index:    0  1  2  3  4  5  [6]
nums:     1  3  5  7  7  9
>= 10 ?   F  F  F  F  F  F  (T)
```

| lo | hi | mid | nums[mid] | ok(mid) | Action |
| --- | --- | --- | --- | --- | --- |
| 0 | 6 | 3 | 7 | F | lo = 4 |
| 4 | 6 | 5 | 9 | F | lo = 6 |
| 6 | 6 | | | | return 6 |

Every real candidate was F, so the window shrank onto the pretend T. Step 5 turns that into "not found."

#### `hi = n` or `hi = n − 1`? Ask whether every candidate can be F

The pretend T at `n` exists only to stand for "none," so you need it only when every real candidate can be F.

| Problem | Can every real candidate be F? | `hi` |
| --- | --- | --- |
| First element ≥ target | Yes: the target can be bigger than everything | `n`, the pretend T, and Step 5 checks for "none" |
| Find minimum in rotated array | No: the last element is always ≤ itself | `n − 1` (`n` also works) |
| Find any peak | No: the last index's right neighbor is `-∞` | `n − 1` (`n` breaks, see below) |

When the last index is always a real T, `hi = n − 1` is enough, and no result check for "none" is needed.

When the predicate reads `nums[i + 1]`, `hi = n − 1` is required. The template tests candidates up to `hi − 1`, so `i + 1` stays inside the array. With `hi = n`, the test at `n − 1` reads `nums[n]`.

#### A formula that ignores waste gives a safe `lo`, not the answer

A formula that ignores waste assumes a perfect fit, so the answer can't be below it. But real inputs waste space, so the answer can be above it.

Groups of 6, 1 and 1 students each ride their own buses, with at most 3 buses. What's the smallest bus size that works?

Total ÷ buses suggests ⌈8 / 3⌉ = 3. But at size 3, the group of 6 needs 2 buses, for 4 in total. The formula ignores the empty seats on each group's last bus. No size below 3 can work, so 3 is a valid `lo`. The answer, 6, still needs the search.

#### No safe `hi`? Double until one works

Every doubling that fails proves the answer is past it, and the first one that works is a real T. So doubling always ends on a safe `hi`. If candidates start at 1:

```cpp
long long hi = 1;
while (!ok(hi)) hi *= 2;
long long lo = hi / 2 + 1;  // hi / 2 failed (or hi == 1), so the answer is in [hi/2 + 1, hi]
```

This costs O(log answer) extra tests and works even when the range has no known upper limit.

### Step 2: Predicate

Write `ok(x)` as a yes/no question about one candidate.

#### Search for where things change, not for things

The value you want may not be in the data, but the place where an answer changes always is.

A phone logged its battery every minute. When did it first drop below 20%?

```
minute:     0   1   2   3   4   5   6   7
battery:   87  71  54  38  23  21  18   9
below 20?   F   F   F   F   F   F   T   T
```

A search for the value 20 fails, because the log has no 20. A search for the flip of "below 20?" finds minute 6, and 20 never has to appear.

#### Every answer must point a direction

Each test throws away half the window, so every answer has to say which half the target isn't in.

On a street, a "no" to "is this the house with the red door?" doesn't tell you which way to walk. A "no" to "am I past the town sign yet?" always does.

```
index:     0   1   2   3   4   5
nums:     -1   0   3   5   9  12
== 9 ?     F   F   F   F   T   F
>= 9 ?     F   F   F   F   T   T
```

With `== 9`, the F at index 0 and the F at index 5 look the same, yet the 9 is right of one and left of the other. That predicate can't steer. With `>= 9`, every F means "go right," and every T means "here or to the left."

#### Make the thing you want the first T

The template always lands on the right side of the flip: the first T. So choose the predicate that puts what you want there.

```
index:     0   1   2   3   4   5
nums:     -1   0   3   5   9  12
>= 9 ?     F   F   F   F   T   T
>  9 ?     F   F   F   F   F   T
<= 9 ?     T   T   T   T   T   F
```

All three flip right next to the 9. Only `>= 9` puts the 9 itself at the first T. `> 9` lands one step past it. `<= 9` has its T's on the left, so its first T is always index 0, and the template returns that with no error. When what you want is a **last** T, see Step 3.

#### Decide the tie first: it picks `<` vs `<=`

The only difference between `<` and `<=` is which side the tie lands on. The tie is the element **equal** to the value you compare against. So decide whether the tie is a yes or a no first, and the operator follows.

| The tie is | Use |
| --- | --- |
| a yes | `>=` or `<=` |
| a no | `>` or `<` |

On `1 3 5 7 7 9`, the tie is the two 7s:

```
index:      0   1   2   3   4   5
nums:       1   3   5   7   7   9
>= 7 ?      F   F   F   T   T   T
>  7 ?      F   F   F   F   F   T
```

`>= 7` counts the tie as a yes and lands on the first 7. `> 7` counts it as a no and lands just past the 7s. Both are correct; they answer different questions.

The problem's wording decides the tie. "First minute **below** 20%" makes exactly 20 a no: `battery < 20`. "First minute **at or below** 20%" makes it a yes: `battery <= 20`.

The rule also applies when you compare against an element of the array. Ask which side that element itself belongs on. If the predicate puts it on the wrong side, the pattern breaks right there, and the search can land in the wrong place with no error. After writing any predicate, plug in the tie and confirm the answer.

#### Over indices: "the first index where ___"

On a sorted array, any comparison against a target flips once, so every position question becomes a first-T question.

| Goal | Predicate | On `{1, 3, 5, 7, 7, 9}`, target 7 |
| --- | --- | --- |
| First element ≥ target (insert position) | `nums[i] >= target` | 3 |
| First element > target | `nums[i] > target` | 5 |
| Exact match | first `>= target`, then a result check on `nums[lo]` | 3 |
| Last element ≤ target | (first `> target`) − 1 | 4 |
| Count of target | (first `> target`) − (first `>= target`) | 2 |

The predicate doesn't have to compare against a target. It can test a property of the position, like how an element compares to the array's last element. Example A does exactly that.

#### Over answer values: "does x work?"

Testing whether one specific x works is usually easy, even when finding the best x directly is hard. So test x's instead of computing the answer: fix x, then simulate or count. That test is `ok(x)`.

When there's no array to look at, start from the answer. "What's the fewest drops of chili extract that make the sauce too hot?"

1. **What do I want?** The fewest drops that work.
2. **What's true at the answer and everything past it?** "Too hot?" is yes.
3. **Why does it stay true?** More drops can't make the sauce less hot.

That gives `F F F T T T` without listing a single value.

The answer to question 3 has to be "it can't get worse," not "it doesn't change." A faster speed does change the outcome: it finishes sooner. What matters is that it never finishes later.

#### Maximize the minimum: test greedily, then step back one

"Maximize the smallest part" problems search over answer values too, but backwards: a bigger x is *harder* to achieve.

A chocolate bar has pieces `{1, 2, 3, 4, 5}`. Cut it into 3 groups of neighboring pieces so the smallest group is as big as possible.

`ok(x)` is "can every group get at least x?" To test one x, walk left to right and close a group the moment it reaches x. Pieces left over at the end join the last group, which only makes it bigger.

```
x:              1  2  3  4  5  6  7
groups:         5  4  4  3  2  2  1
at least 3 ?    T  T  T  T  F  F  F
```

That's `T` then `F`, so negate and step back one (Step 3). The first x that fails is 5, so the answer is 4: `{1, 2, 3}`, `{4}`, `{5}`.

Closing each group as early as possible is safe. It leaves the most chocolate for the groups still to come, so if any split gives every group at least x, the greedy one does too.

#### K-th smallest: count how many values are ≤ x

The k-th smallest is the first value x with at least k values ≤ x, and that count only grows as x grows, so it flips once. When you can't cheaply list or sort the values, search over the **values** and count.

Find the 5th smallest number in a 3 × 3 multiplication table:

```
1  2  3
2  4  6
3  6  9
```

`ok(x)` is "are at least 5 values ≤ x?" Row `i` holds `i, 2i, 3i`, so it has `min(x / i, 3)` values ≤ x. Each test adds up three rows instead of listing all nine values.

```
x:            1  2  3  4  5  6  7  8  9
count ≤ x:    1  3  5  6  6  8  8  8  9
at least 5 ?  F  F  T  T  T  T  T  T  T
```

The first T is 3. Sorted, the table is `1 2 2 3 3 4 6 6 9`, and its 5th value is 3.

The search tries numbers that aren't in the table, like 5 and 7, but it can never land on one. The count only goes up at values that exist. If the first T were missing from the table, the number just below it would have the same count and be T too.

#### Two sorted arrays: search over how many to take from the first

The k smallest values of two sorted arrays a and b are some first i of a plus the first k − i of b. Search over i. `ok(i)` is "taking i from a is enough": the next value of a, `a[i]`, is at least the last value taken from b, `b[k − i − 1]`. If it's smaller, `a[i]` belongs among the k smallest, so i is too small.

`a = {1, 3, 8}`, `b = {2, 4, 5, 9}`, `k = 4`:

```
i:                 0      1      2      3
a[i] vs b[k−i−1]:  1 < 9  3 < 5  8 ≥ 4  a is used up
ok(i) ?            F      F      T      T
```

The first T is 2: take `{1, 3}` and `{2, 4}`. The k-th smallest is the larger of the two last values taken, `max(3, 4) = 4`. Sorted, the union is `1 2 3 4 5 8 9`, and its 4th value is 4.

`lo = max(0, k − b.size())`, since b can't give more than it has, and `hi = min(k, a.size())`, a real T: either a is used up or b gives nothing. As i grows, `a[i]` grows and `b[k − i − 1]` shrinks, so the row flips once. A median is the k-th smallest for `k = (n + m + 1) / 2`, plus the next value, `min(a[i], b[k − i])`, when the total is even.

### Step 3: Picture

Write the F/T row over the range, and say why it flips exactly once. The row will have one of three shapes:

| Shape | What to do |
| --- | --- |
| `F F F T T T` | Ready for the template |
| `T T T F F F` | Negate the predicate, then step back one |
| Flips more than once | Shrink the range, or settle for any flip (Step 4) |

#### Eyeballing suggests a predicate; the "because" proves it

One example only shows that one input flips once, not that every input does. So writing out an example is a fine way to guess a predicate, but it isn't proof. One example can look like it flips once when the next one doesn't:

```
nums:     1  2  5  3  4
>= 3 ?    F  F  T  T  T

nums:     1  5  2  4
>= 3 ?    F  T  F  T
```

The first row was luck. The array isn't sorted, so a small value can appear after a big one.

That's why the third blank, "it flips because ___," is required. On a sorted array it's easy: "once a value is at least 3, every later value is too." Say it every time, even when it seems obvious.

Sometimes a guarantee keeps the data sorted, like "records arrive in increasing time order." Then the guarantee is the "because." A follow-up that removes it ("what if an older record arrives late?") breaks the binary search too.

Duplicates are the follow-up that most often breaks a "because" built on "strictly bigger." Test your "because" against duplicates before you trust it (Example B's follow-up).

#### `T` then `F`: negate, don't mirror

Negating turns every T into F and every F into T, so a `T T T F F F` row becomes `F F F T T T`, which the template can search. Reversing the comparison isn't the same thing, because it also moves the tie. So when you want a **last** T, negate the predicate, tie included:

```
nums:      5   7   7   8   8  10
<= 8 ?     T   T   T   T   T   F
<  8 ?     T   T   T   F   F   F
>  8 ?     F   F   F   F   F   T
```

`< 8` only reverses the direction of the comparison. It's a different predicate, still T on the left. `> 8` is the real negation of `<= 8`.

| Predicate | Negation |
| --- | --- |
| `<=` | `>` |
| `<` | `>=` |
| `>=` | `<` |
| `>` | `<=` |

#### Then step back one

After negating, the template finds the **first failure**. The last success stands directly in front of it.

Find the tallest person under 180 cm:

```
index:       0    1    2    3    4
height:    160  170  175  182  190
< 180 ?      T    T    T    F    F
>= 180 ?     F    F    F    T    T
```

`lo` lands on 3, the first person who's too tall. The answer is `lo − 1`: index 2, the 175. If `lo` is 0, nobody stands in front, so nothing qualifies (Step 5).

The same move works over answer values. "Largest x that works" gives `T T T F F F`. Search for the first x that **fails**, then subtract 1:

```
x:            1  2  3  4  5  6
works(x):     T  T  T  F  F  F
fails(x):     F  F  F  T  T  T
```

The first failure is 4, so the answer is 3.

#### Flips more than once: shrink the range

The template tests `ok` only inside the window. What the predicate does outside the range never matters.

A price list stores food prices sorted, then drink prices sorted, and the drinks start at index 4. Find the first drink that costs at least $5:

```
index:      0   1   2   3 | 4   5   6   7
price:      2   4   6   8 | 1   3   5   7
>= 5 ?      F   F   T   T | F   F   T   T
                          |
search [4, 8):            | F   F   T   T
```

Over the whole array, `>= 5` is useless. Restricted to `[4, 8)`, it's an ordinary sorted search, and it lands on index 6.

When the split point isn't given, finding it is often its own binary search. One hard search becomes two easy ones (Example B).

### Step 4: Template

You never edit the template. But knowing why it works tells you exactly what Step 1 and Step 5 must guarantee.

#### Two facts hold at every step

Each branch moves an edge only past an F or onto a T, so two facts stay true at every step:

```
  F  F  F | ?  ?  ?  ? | T  T  T
          lo           hi
```

- **Everything left of `lo` is F.** `lo` only moves after a test returns F, and then to just past that candidate.
- **`hi` is T.** `hi` only moves onto a candidate that just tested T. It starts on a real T or the pretend T.

Together, these facts keep the first T inside the window. Each line of the template keeps both of them true.

#### `hi = mid` keeps the first T

`mid` tested T. Could it be the *first* T? Yes: everything between `lo` and `mid` is still unknown and could be F. So `mid` stays in the window: `hi = mid`, **not** `mid - 1`.

```
index:   2  3  4  5  6  7  8  9
before:  ?  ?  ?  ?  ?  ?  ?  ?       lo = 2, hi = 9, mid = 5
after:   ?  ?  ?  T  T  T  T  T
         lo       hi
```

#### `lo = mid + 1` throws away only F's

`mid` tested F. The pattern is `F…F T…T`, so everything left of an F is also F. `lo` through `mid` are all F, and none of them can be the first T.

```
index:   2  3  4  5  6  7  8  9
before:  ?  ?  ?  ?  ?  ?  ?  ?       lo = 2, hi = 9, mid = 5
after:   F  F  F  F  ?  ?  ?  ?
                     lo       hi
```

#### The walls meet at the first T

When `lo == hi`, everything left of `lo` is F, and `lo` itself is T. That's the definition of the first T. The loop needs no third "found it" branch.

#### `mid` rounds down, so the window always shrinks

Rounding down keeps `mid` less than `hi`, so both branches make the window smaller. If `mid` rounded up, two candidates would loop forever:

```
lo = 3, hi = 4, mid rounds up to 4, ok(4) is T → hi = 4. Nothing changed.
lo = 3, hi = 4, mid rounds down to 3 → either hi = 3 or lo = 4. Done.
```

#### `lo + (hi - lo) / 2` can't overflow

With 32-bit `int`, `lo + hi` overflows once the sum passes about 2.1×10^9. `lo + (hi - lo) / 2` never goes above `hi`. When `lo` or `hi` itself can pass that size, make all three `long long`.

#### Without "flips once," you still get *some* flip

The two facts come from different places:

- "The candidate just left of `lo` is F" and "`hi` is T" only depend on which branch ran. They hold for **any** predicate.
- "**Everything** left of `lo` is F" needs the pattern to flip once.

So if the candidate before the starting `lo` is F and the starting `hi` is T, the template always lands on **some** F immediately followed by a T. On `F T F F T T`, it lands on index 1 or index 4. When a problem accepts any such step, a predicate that flips more than once still works (Example E).

### Step 5: Result check

The loop gives you a position. This step decides what that position means.

#### The first T is a candidate, not always the answer

`>= target` finds the smallest value that's at least the target, and that value can be bigger than the target.

Find the exact value 2 in `[1, 3]`:

```
index:     0   1
nums:      1   3
>= 2 ?     F   T
```

The loop is correct and lands on index 1, but 3 isn't 2. The first T is the **only place a 2 could be**:

- **Left of `lo`:** all F, so every value is less than 2.
- **At `lo`:** the smallest value that's at least 2. If a 2 exists, it's here.
- **Right of `lo`:** every value is at least `nums[lo]`. If `nums[lo]` is already too big, so is everything after it.

| The problem asks | The first T is | After the loop |
| --- | --- | --- |
| Where does it flip? | the answer | return `lo` |
| Where is this exact value? | a candidate | check `nums[lo]`, else "not found" |

Before writing the return line, ask: **could the first T exist without being what I want?** If yes, add a result check.

#### "None" lands just outside the array

When no real candidate qualifies, the window ends at one of its edges, so "none" always shows up as `lo == n` or `lo == 0`.

| After | "None" looks like | Example on `[-1, 0, 3, 5, 9, 12]` |
| --- | --- | --- |
| A plain search | `lo == n`, the pretend T | `>= 13` is all F, so `lo = 6` |
| Negating and stepping back | `lo == 0`, nobody in front | `> -5` is all T, so `lo = 0` |

Turning that into -1, `""` or "not found" is the problem's convention, and it happens after the loop.

#### Guard the index you read

After the loop, `lo` can be `n` or `0`, and those are exactly the values where `nums[lo]` and `nums[lo − 1]` fall off the array.

| You read | It's out of bounds when | Guard |
| --- | --- | --- |
| `nums[lo]` | `lo == n` | `lo < n` |
| `nums[lo − 1]` | `lo == 0` | `lo > 0` |

Put the guard first: `lo < n && nums[lo] == target`. `&&` stops at the first false, so the read never happens out of bounds.

## Part 4: Cost and how to say it

#### Cost = number of tests × cost of one test

Each test halves the window, so the search makes about log(range) tests. Over an array, each test is O(1), so the search is O(log n).

In answer search, each test usually scans the whole input. That's fine, because it only runs about log(range) times:

| | Candidates tested | Each test | Total, n = 10^5, range 10^9 |
| --- | --- | --- | --- |
| Test every candidate | up to 10^9 | O(n) | ~10^14 |
| Binary search | ~30 | O(n) | ~3 × 10^6 |

#### What it's called

| Name | The template with |
| --- | --- |
| Lower bound | `ok(i) = nums[i] >= x`: the first element ≥ x |
| Upper bound | `ok(i) = nums[i] > x`: the first element > x |
| Binary search on the answer | `ok(x)` = "does x work?" over a range of answers |
| First true, or partition point | any `ok` that flips once: the template itself |

"Last element ≤ x" is upper bound minus one. On a sorted array, name the specific search: "a lower bound for the first element ≥ target." Anywhere else, describe it: "the first value where this predicate becomes true; it flips once because ___."

#### In two sentences

> Everything left of `lo` is F and `hi` is T, so the first T is always in `[lo, hi]`. Each step tests the middle and moves one edge onto it, which halves the window and keeps both facts true, so it shrinks onto the first T in O(log n) steps.

## Part 5: Recognizing it

| What you see in the problem | What it usually means |
| --- | --- |
| Sorted array, find a position or value | Index search with a comparison predicate |
| Sorted or "shifted" data where something about the position changes partway | Index search with a property-of-the-position predicate |
| Rotated sorted array | Index search; compare against an endpoint |
| Find any peak or local maximum | Index search on the slope: "does the next step go down?" |
| Records appended in time order, asked for "the value as of time t" | Index search for the last time ≤ t: negate, then step back one |
| "Minimum X such that," "smallest X that works" | Search on the answer, `ok(x)` = "does x work?" |
| "Minimize the maximum" | Search on the answer |
| "Maximize the minimum," "largest X that still works" | Search on the answer with a greedy test, negated, then step back one |
| "K-th smallest" among values you can't cheaply list or sort | Search over values; count how many are ≤ x |
| Many queries like "how many elements are ≥ x?" against one array | Sort once, then one lower bound per query: O((n + q) log n) |
| Values up to 10^9 with n around 10^5 | O(n log V): log V tests, each O(n) |
| A brute force that tries x = 1, 2, 3, … until one works | A linear scan for the first T |
| An equation with no closed-form solution, where one side grows with x | Real-valued search |

These look similar but aren't binary search:

| Situation | Use instead |
| --- | --- |
| Sorted array, but you need a pair or triple with some sum | Two pointers |
| Unsorted, and you need an exact value | Hash map |
| A matrix whose rows and columns are each sorted, but with no order from one row to the next | [Two pointers: opposite ends](../two-pointers/opposite-ends/PRACTICE.md): no single F/T row covers the whole matrix |
| The predicate flips back and forth, and you need the *first* change | A linear scan: binary search can't jump to it |
| You can't test a candidate without already knowing the answer | Something else: there's no predicate to search with |

### The classic loop you'll see elsewhere

Most textbooks and many interview solutions use this:

```cpp
int lo = 0, hi = n - 1;
while (lo <= hi) {
    int mid = lo + (hi - lo) / 2;
    if (nums[mid] == target) return mid;
    if (nums[mid] < target) lo = mid + 1;
    else hi = mid - 1;
}
return -1;
```

It's the same search with a shortcut bolted on. The "too small?" test does the steering, and that's just `nums[mid] >= target` with the answer reversed. The `== target` line returns early whenever it happens to land on a match, and that's what breaks on every variant.

On `1 3 5 7 7 9` with target 7, the classic loop tests index 2 (a 5, too small), then index 4 (a 7), and returns **4**. That isn't the first 7. The template has no shortcut, so it finds where the 7s start: **3**.

| | The template | The classic loop |
| --- | --- | --- |
| Window | `[lo, hi]`, where `hi` is already known to be T | `[lo, hi]`, where nothing is tested yet |
| `nums[mid] < target` | `lo = mid + 1` | `lo = mid + 1` |
| `nums[mid] >= target` | `hi = mid` | `==`: return; `>`: `hi = mid - 1` |
| Loop condition | `lo < hi`: stop at one candidate | `lo <= hi`: stop when the window is empty |
| Finds | the first T: first occurrence, insert position, any predicate | *a* copy of the target |

The classic loop already tested `mid` for equality, so it can drop `mid` on both sides. That's why its window can become empty, and why it needs `<=`. When it ends without a match, its `lo` is the insert position, the same answer the template gives.

## Part 6: Worked examples

Each example follows the routine in the same order, so you always know where to look.

| Example | New idea |
| --- | --- |
| A. Find Minimum in Rotated Sorted Array | The predicate compares against an endpoint; the first T is the answer itself |
| B. Search in Rotated Sorted Array | Two searches: find the split, then search one ramp |
| C. Time Based Key-Value Store | "Last ≤ t": negate, step back one, and `lo == 0` means none |
| D. Koko Eating Bananas | Search on the answer |
| E. Find Peak Element | A predicate that flips more than once still finds *a* flip |
| F. Loan interest rate | Real-valued search |

### Example A: Find Minimum in Rotated Sorted Array

[LeetCode 153](https://leetcode.com/problems/find-minimum-in-rotated-sorted-array/). A sorted array of distinct values was rotated. Find the minimum in O(log n).
`nums = {4, 5, 6, 7, 0, 1, 2}`

**1. Setup.** Indices. `lo = 0`, `hi = n`.

**2. Predicate.** `nums[i] <= nums.back()`: "is this element in the right ramp?" The tie is the last element compared with itself. It belongs to the right ramp, so use `<=`. With `<`, the row would end `T T F`, and the search could land past the minimum.

**3. Picture.**

```
index:             0  1  2  3  4  5  6
nums:              4  5  6  7  0  1  2
<= nums.back() ?   F  F  F  F  T  T  T
```

The rotation leaves two sorted ramps. The left ramp is all bigger than the last element, and the right ramp ends at the last element.

> Searching over indices `[0, n)`, predicate is `nums[i] <= nums.back()`, it flips because the left ramp is all bigger than the last element and the right ramp is all at most it.

**4. Template.**

| lo | hi | mid | nums[mid] | ok(mid) | Action |
| --- | --- | --- | --- | --- | --- |
| 0 | 7 | 3 | 7 | F | lo = 4 |
| 4 | 7 | 5 | 1 | T | hi = 5 |
| 4 | 5 | 4 | 0 | T | hi = 4 |
| 4 | 4 | | | | return 4 |

```cpp
int findMin(vector<int>& nums) {
    int lo = 0, hi = nums.size();
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid] <= nums.back()) hi = mid;
        else lo = mid + 1;
    }
    return nums[lo];
}
```

**5. Result check.** None needed. The last element always tests T, so `lo` never reaches `n`. The first T starts the right ramp, so it *is* the minimum: `nums[4] = 0`. An array that isn't rotated, like `{1, 2, 3}`, is all T, so `lo` stays at 0 and returns the first element.

### Example B: Search in Rotated Sorted Array

[LeetCode 33](https://leetcode.com/problems/search-in-rotated-sorted-array/). Same kind of array. Find the index of `target`, or -1, in O(log n).
`nums = {4, 5, 6, 7, 0, 1, 2}`, `target = 5`

**1. Setup.** Over the whole array, `>= 5` flips more than once, so shrink the range (Step 3). Search 1 is Example A's search, and it finds the split: `split = 4`. The right ramp holds every value up to `nums.back()`, and the left ramp holds everything bigger. Since 5 > 2, search the left ramp: `lo = 0`, `hi = split`.

**2. Predicate.** `nums[i] >= target`.

**3. Picture.**

```
index:     0  1  2  3 | 4  5  6
nums:      4  5  6  7 | 0  1  2
>= 5 ?     F  T  T  T |
```

Inside one ramp, the values are sorted.

> Search 1: as in Example A. Search 2: searching over the chosen ramp, `[0, split)` or `[split, n)`, predicate is `nums[i] >= target`, it flips because each ramp is sorted on its own.

**4. Template.**

| lo | hi | mid | nums[mid] | ok(mid) | Action |
| --- | --- | --- | --- | --- | --- |
| 0 | 4 | 2 | 6 | T | hi = 2 |
| 0 | 2 | 1 | 5 | T | hi = 1 |
| 0 | 1 | 0 | 4 | F | lo = 1 |
| 1 | 1 | | | | return 1 |

```cpp
int search(vector<int>& nums, int target) {
    int n = nums.size();

    int lo = 0, hi = n;
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid] <= nums.back()) hi = mid;
        else lo = mid + 1;
    }
    int split = lo;

    if (target <= nums.back()) {
        lo = split;
        hi = n;
    } else {
        lo = 0;
        hi = split;
    }

    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid] >= target) hi = mid;
        else lo = mid + 1;
    }

    if (lo < n && nums[lo] == target) return lo;
    return -1;
}
```

**5. Result check.** `lo < n && nums[lo] == target`. Here `nums[1] == 5`, so the answer is 1.

With `target = 8`, the left ramp is all F, so `lo` stops at `split`, not at `n`. The check still rejects it: `nums[split]` is the minimum, and a target bigger than `nums.back()` can't equal the minimum.

Search a 2D Matrix has the same two-search shape: find the row, then search inside it. There, the first search can find no row at all, so check for "none" before using its result as a row index.

#### Follow-up: duplicates

[LeetCode 81](https://leetcode.com/problems/search-in-rotated-sorted-array-ii/) allows duplicates, and they break search 1. On `nums = {1, 0, 1, 1, 1}`, `target = 0`:

```
index:            0  1  2  3  4
nums:             1  0  1  1  1
<= nums.back() ?  T  T  T  T  T
```

The real split is index 1, but every element tests T, so `split = 0`, and the search returns false.

The template is fine. The "because" broke: "the left ramp is all bigger than the last element" stops being true. The bug is a tie (Step 2). The left ramp's 1 *equals* the last element, so `<=` puts it on the right side. With duplicates, the same value appears on both sides, so no comparison can place it.

Transform the problem, not the template. Trim the copies of `nums[0]` off the end:

```cpp
int n = nums.size();
while (n > 1 && nums[n - 1] == nums[0]) n--;
int last = nums[n - 1];
```

```
index:            0  1
nums:             1  0
<= last ?         F  T
```

Now the last element is smaller than `nums[0]`, and the left ramp starts at `nums[0]` and only goes up, so the "because" holds again. Then run both searches over `[0, n)` with `last` in place of `nums.back()`. Trimming is safe because every trimmed element equals `nums[0]`, which stays in the array.

The worst case becomes O(n). On `{1, 0, 1, 1, 1, 1, 1}`, everything after the 0 gets trimmed, one element at a time. No solution can do better in the worst case, because when the duplicates hide the drop, no comparison can tell which side it's on.

### Example C: Time Based Key-Value Store

[LeetCode 981](https://leetcode.com/problems/time-based-key-value-store/). `set(key, value, t)` stores a value at time `t`. `get(key, t)` returns the value set most recently at or before `t`, or `""` if there is none. `set` timestamps strictly increase.

**1. Setup.** Each key keeps its whole history of `(timestamp, value)` pairs. The timestamps arrive in increasing order, so `push_back` keeps each history sorted. Search the indices of one history: `lo = 0`, `hi = hist.size()`.

**2. Predicate.** `get` wants the **last** timestamp ≤ t. The template finds a first T, so negate: `timestamp > t`.

**3. Picture.** Asking for `get(key, 5)`:

```
index:        0  1  2  3  4
timestamp:    1  4  7  8  9
value:        a  b  c  d  e
<= 5 ?        T  T  F  F  F
>  5 ?        F  F  T  T  T
```

The guarantee keeps each history sorted (Step 3, "because"). If an older timestamp could arrive late, `push_back` would break the order, and the binary search with it.

> Searching over indices of the key's history, predicate is `timestamp > t`, it flips because `set` timestamps strictly increase.

**4. Template.**

| lo | hi | mid | timestamp | ok(mid) | Action |
| --- | --- | --- | --- | --- | --- |
| 0 | 5 | 2 | 7 | T | hi = 2 |
| 0 | 2 | 1 | 4 | F | lo = 2 |
| 2 | 2 | | | | return 2 |

```cpp
class TimeMap {
private:
    unordered_map<string, vector<pair<int, string>>> store;

public:
    void set(string key, string value, int timestamp) {
        store[key].push_back({timestamp, value});
    }

    string get(string key, int timestamp) {
        auto it = store.find(key);
        if (it == store.end()) return "";
        auto& hist = it->second;

        int lo = 0, hi = hist.size();
        while (lo < hi) {
            int mid = lo + (hi - lo) / 2;
            if (hist[mid].first > timestamp) hi = mid;
            else lo = mid + 1;
        }

        if (lo == 0) return "";
        return hist[lo - 1].second;
    }
};
```

**5. Result check.** Step back one: `hist[lo − 1]` is index 1, the value "b" set at time 4. `get(key, 0)` makes every timestamp T, so `lo` stays at 0, nobody stands in front, and the answer is `""`. A key that was never set takes the same path. `get` costs O(log n) for a key with n entries, after one O(1) hash lookup.

### Example D: Koko Eating Bananas

[LeetCode 875](https://leetcode.com/problems/koko-eating-bananas/). Koko eats from piles of bananas at `k` bananas an hour, one pile at a time. If a pile has fewer than `k` left, she finishes it and waits out the rest of the hour. Find the smallest `k` that finishes every pile within `h` hours.
`piles = {3, 6, 7, 11}`, `h = 8`

**1. Setup.** Answer values: the candidates are speeds.

- `lo = 1`. A speed of 0 can't be tested: the predicate would divide by zero.
- `hi = max pile = 11`. At that speed, every pile takes exactly 1 hour, so the total is the number of piles. The problem guarantees that's at most `h`, so `hi` is a real T.
- Total bananas ÷ h, rounded up, is only a lower bound. It ignores the time Koko waits after finishing a pile early. On `{30, 11, 23, 4, 20}` with `h = 5`, it gives 18, but the answer is 30.

**2. Predicate.** "At speed k, do the hours add up to at most h?" A pile of `p` takes `p / k` hours rounded **up**, because a partial hour still costs the whole hour. In integers, that's `(p + k - 1) / k`. The total needs `long long`: at `k = 1`, 10^4 piles of 10^9 bananas add up to 10^13 hours.

**3. Picture.**

```
k:            1   2   3   4   5   6   7   8   9  10  11
total hours: 27  15  10   8   8   6   5   5   5   5   4
<= 8 ?        F   F   F   T   T   T   T   T   T   T   T
```

A faster speed never makes any pile take more hours, so once a speed works, every faster one does too.

> Searching over speeds `[1, max pile]`, predicate is "the rounded-up hours add up to at most h," it flips because a faster speed never makes any pile take more hours.

**4. Template.**

| lo | hi | k tested | hours per pile | total | ≤ 8? | Action |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 11 | 6 | 1 + 1 + 2 + 2 | 6 | T | hi = 6 |
| 1 | 6 | 3 | 1 + 2 + 3 + 4 | 10 | F | lo = 4 |
| 4 | 6 | 5 | 1 + 2 + 2 + 3 | 8 | T | hi = 5 |
| 4 | 5 | 4 | 1 + 2 + 2 + 3 | 8 | T | hi = 4 |
| 4 | 4 | | | | | return 4 |

```cpp
bool canFinish(vector<int>& piles, int h, int k) {
    long long hours = 0;
    for (int p : piles) hours += (p + k - 1) / k;
    return hours <= h;
}

int minEatingSpeed(vector<int>& piles, int h) {
    int lo = 1, hi = *max_element(piles.begin(), piles.end());
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (canFinish(piles, h, mid)) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
```

**5. Result check.** None needed: `hi` is a real T, so the answer always exists. Out of 11 speeds, only 4 were tested. The cost is O(n log M), where M is the largest pile.

### Example E: Find Peak Element

[LeetCode 162](https://leetcode.com/problems/find-peak-element/). A peak is bigger than both of its neighbors. Past either end, the neighbor is `-∞`, and no two neighbors are equal. Return the index of any peak in O(log n).
`nums = {1, 2, 1, 3, 5, 6, 4}`

```
index:   0  1  2  3  4  5  6
nums:    1  2  1  3  5  6  4
```

The peaks are index 1 and index 5.

**1. Setup.** Indices, since the answer is a position, not a value. `lo = 0`. `hi = n − 1`: the last index is always a real T, because its right neighbor is `-∞`. The predicate reads `nums[i + 1]`, so `hi = n` would read past the end (Step 1).

**2. Predicate.** `nums[i + 1] < nums[i]`: "does the next step go down?" Every answer points a direction:

| At index i, the next step goes | A peak is definitely |
| --- | --- |
| up | somewhere to the right of i |
| down | at i, or to the left of i |

The path can't climb forever, because both ends drop to `-∞`. So if you keep walking uphill, you always reach a peak. Going down to the right is going up to the left, so the same argument works in both directions.

**3. Picture.**

```
index:                  0  1  2  3  4  5  6
nums:                   1  2  1  3  5  6  4
nums[i+1] < nums[i] ?   F  T  F  F  F  T  T
```

It flips more than once, so the template can't promise the *first* peak. It doesn't need to: the problem accepts any peak. The step before index 0 climbs out of `-∞`, so it counts as F, and `hi` is a real T. That's all Step 4's "any flip" rule needs.

The guarantee is "a peak is definitely on this side," not "the only peak is on this side." At index 4, a peak exists to the left as well (index 1). Binary search only needs one side that's certain to contain a peak, so it can throw the other side away.

> Searching over indices `[0, n − 1]`, predicate is `nums[i + 1] < nums[i]`, it doesn't flip once, but the step before index 0 is F and the last index is T, so the template lands on an F→T step, which is a peak.

**4. Template.**

| lo | hi | mid | nums[mid] → nums[mid+1] | ok(mid) | Action |
| --- | --- | --- | --- | --- | --- |
| 0 | 6 | 3 | 3 → 5 | F | lo = 4 |
| 4 | 6 | 5 | 6 → 4 | T | hi = 5 |
| 4 | 5 | 4 | 5 → 6 | F | lo = 5 |
| 5 | 5 | | | | return 5 |

```cpp
int findPeakElement(vector<int>& nums) {
    int lo = 0, hi = nums.size() - 1;
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid + 1] < nums[mid]) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
```

**5. Result check.** None needed. `lo` always lands where the step into it goes up and the step out of it goes down, which is a peak. Here `nums[5] = 6` is bigger than 5 and 4. A one-element array returns 0 without entering the loop, and that element is a peak.

### Example F: Loan interest rate

You borrow 10,000 and repay 300 a month for 40 months, which pays off the loan exactly. What's the monthly interest rate r?

**1. Setup.** Rates in `[0, 1]`. At r = 0, 12,000 in payments more than covers 10,000. At r = 1, 100% a month, the debt explodes.

**2. Predicate.** "At rate r, is money still owed after 40 payments?" Each month, `balance = balance × (1 + r) − 300`. Solving "balance after 40 months = 0" directly means finding the root of a degree-40 polynomial, and no formula exists for that. Testing one rate is easy, though: simulate 40 months.

**3. Picture.**

```
r:              0    0.005   0.01   0.02   1
still owed ?    F    F       T      T      T
```

A higher rate makes every month's balance larger.

> Searching over rates `[0, 1]`, predicate is "money is still owed after 40 payments," it flips because a higher rate makes every month's balance larger.

**4. Template.** Real numbers force three changes:

| Change | Why |
| --- | --- |
| `lo = mid`, not `lo = mid + 1` | Real numbers have no "next value" to skip to |
| `(lo + hi) / 2` | Doubles don't overflow at these sizes |
| A fixed 100 iterations, not `lo < hi` | `lo` and `hi` never become equal. 100 halvings shrink the window by 2^100, past the precision of a double. A loop on `hi - lo > eps` can run forever when rounding stops the window from shrinking |

```cpp
bool stillOwe(double r) {
    double balance = 10000;
    for (int month = 0; month < 40; month++) balance = balance * (1 + r) - 300;
    return balance > 0;
}

double lo = 0, hi = 1;
for (int it = 0; it < 100; it++) {
    double mid = (lo + hi) / 2;
    if (stillOwe(mid)) hi = mid;
    else lo = mid;
}
```

| Iteration | lo | hi | mid | stillOwe? |
| --- | --- | --- | --- | --- |
| 1 | 0 | 1 | 0.5 | T |
| 2 | 0 | 0.5 | 0.25 | T |
| … | | | | |
| 7 | 0 | 0.015625 | 0.0078125 | F |
| 8 | 0.0078125 | 0.015625 | 0.01171875 | T |
| … | | | | |
| 100 | ≈ 0.0092087 | ≈ 0.0092087 | | |

**5. Result check.** None needed. After 100 halvings, `hi` ≈ 0.0092087, about 0.92% a month.

## Part 7: Checklist

**Setup**

- [ ] The predicate answers correctly at `lo`. A speed of 0 crashes, and a ship smaller than the heaviest package wrongly says T.
- [ ] `hi` really works, or it's one past the last candidate.
- [ ] If the predicate reads `nums[i + 1]`, `hi` is at most `n − 1`.

**Predicate**

- [ ] The tie is on the side you want. Plug in the equal element and check (`<` vs `<=`).
- [ ] The predicate's code is right. A wrong greedy test gives a wrong answer with no error, so test it by hand on one value.
- [ ] A greedy count counts groups, not cuts. Splitting into days, pieces or bouquets makes one more group than the number of cuts, so the count starts at 1.
- [ ] For two sorted arrays, the search runs over how many values to take from the first, starting at `lo = max(0, k − m)`.

**Picture**

- [ ] The row flips exactly once. Write it out over 5 or 6 values, and say why.
- [ ] For "last" or "maximize," the predicate is negated, not mirrored, and the answer steps back one.

**Template**

- [ ] Nothing overflows. When values, sums or `hi` can pass about 2×10^9, use 64-bit integers for `lo`, `hi`, `mid` and inside `ok`. Products like `mid * mid` overflow first.

**Result check**

- [ ] When "none" is possible or an exact match is needed, `lo` is checked after the loop.
- [ ] The guard matches the read: `nums[lo]` needs `lo < n`, and `nums[lo − 1]` needs `lo > 0`.

## Part 8: Self-test

<details>
<summary>1. Why is <code>hi = n</code> safe when <code>nums[n]</code> doesn't exist?</summary>

`mid` is always less than `hi`, so the loop never tests the starting `hi`. It acts as a pretend T that means "none qualify."
</details>

<details>
<summary>2. When do you start <code>hi</code> at <code>n</code>, and when at <code>n − 1</code>?</summary>

At `n` when every real candidate can be F: the pretend T stands for "none," and the result check looks for it. At `n − 1` when the last index is always a real T. If the predicate reads `nums[i + 1]`, `n − 1` is required, or the last test reads past the end.
</details>

<details>
<summary>3. In answer search, which bound is dangerous to get wrong, and why?</summary>

`hi`. If it doesn't work, the real answer is outside the window, and the template returns `hi` with no error. A `lo` that's too small only costs a few extra steps, as long as the predicate still answers correctly there.
</details>

<details>
<summary>4. How do you find a "last T" or a "largest x that works" without changing the template, and why does it work?</summary>

Negate the predicate, find its first T, then step back one. Negating turns `T T T F F F` into `F F F T T T`, so its first T is the first failure, and the last success stands right before it.
</details>

<details>
<summary>5. What two facts does the template keep true at every step, and why does each one stay true?</summary>

Everything left of `lo` is F, and `hi` is T (real or pretend). `lo` only moves past a candidate that just tested F, and `hi` only moves onto one that just tested T. Together, they keep the first T inside `[lo, hi]`.
</details>

<details>
<summary>6. Why <code>hi = mid</code> and not <code>mid - 1</code>?</summary>

`mid` is T, and it might be the *first* T. Dropping it could drop the answer.
</details>

<details>
<summary>7. Why <code>lo = mid + 1</code>?</summary>

`mid` is F, and because the pattern flips once, everything before it is F too. None of them can be the answer.
</details>

<details>
<summary>8. Why does <code>mid</code> round down? What breaks if it rounds up?</summary>

Rounding down keeps `mid < hi`, so both branches shrink the window. Rounding up with two candidates left gives `mid == hi`. Then `hi = mid` changes nothing, and the loop never ends.
</details>

<details>
<summary>9. Which of the two facts needs the pattern to flip once, and what do you get without it?</summary>

"*Everything* left of `lo` is F" needs it. Without it, "the candidate just left of `lo` is F" and "`hi` is T" still hold, so the template lands on *some* F→T step, just not necessarily the first.
</details>

<details>
<summary>10. What does <code>lo</code> mean when the loop ends, and when does it need a result check?</summary>

It's the first T, or the starting `hi` if every real candidate was F. It needs a result check whenever "none" is possible or an exact match is required: `lo < n && nums[lo] == target`.
</details>

<details>
<summary>11. After negating and stepping back, why does reading <code>nums[lo − 1]</code> need <code>lo > 0</code> and not <code>lo < n</code>?</summary>

The read is at `lo − 1`, which is out of bounds only when `lo == 0`: every element was T, so nobody stands in front. `lo == n` is fine. It just means the last element is the answer candidate.
</details>

<details>
<summary>12. How does the classic <code>lo &lt;= hi</code> loop differ?</summary>

It splits the T branch into `==` (return) and `>` (`hi = mid - 1`). It already tested `mid` for equality, so it can drop `mid` on both sides. That's why its window can become empty, and why it needs `<=`. It finds *a* copy of the target, not the first.
</details>

<details>
<summary>13. What changes for real-valued search, and why?</summary>

`lo = mid` instead of `mid + 1`, because there's no next value. A fixed iteration count instead of `lo < hi`, because the bounds never become equal, and an epsilon loop can stall on rounding.
</details>

<details>
<summary>14. Find the first index where nums[i] > nums[i + 1] in an unsorted array. Binary search?</summary>

The predicate "some descent is at or before i" does flip once. But testing it means scanning up to i, so every test costs O(n), and one plain scan finds the answer in O(n). Binary search pays only when a test is cheap.
</details>

<details>
<summary>15. To find the 4th smallest of {1, 3, 8} and {2, 4, 5, 9}, what does the search run over, and what's the predicate?</summary>

How many values to take from the first array, i. `ok(i)` is `a[i] ≥ b[k − i − 1]`: taking i from a is enough. The first T is 2, and the answer is `max(3, 4) = 4`.
</details>

<details>
<summary>16. With no known upper limit, why does doubling <code>hi</code> until <code>ok(hi)</code> give a safe window?</summary>

Each `hi` that failed proves the answer is past it, so the answer is above `hi / 2`. The first `hi` that works is a real T. So the answer is in `[hi / 2 + 1, hi]`, with a real T at the top.
</details>

<details>
<summary>17. In the multiplication-table search, the search tests 5 and 7, which aren't in the table. Why can't it return one of them?</summary>

The count of values ≤ x only goes up at values that exist. If the first T were missing from the table, the number just below it would have the same count, so it would be T too, and the first T would be earlier.
</details>

<details>
<summary>18. The array is <code>{1, 5, 2, 4}</code>, and the predicate is <code>nums[i] >= 3</code>. Does the template work here? Why or why not?</summary>

No. The row is `F T F T`, which flips more than once, because the array isn't sorted. The template still lands on some F→T step. Here it lands on index 3, but the first element ≥ 3 is at index 1.
</details>

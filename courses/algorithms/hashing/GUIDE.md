# Hashing: Remember What You've Seen

## The whole idea

A hash map remembers every element already passed. Each new element asks it one question in O(1), instead of searching everything before it.

Here the scan looks for a value whose negative appeared earlier, in `{-1, 2, -3, 3}`, one column per step:

```
nums:     -1      2        -3          3
need:      1     -2         3         -3
seen:     {}    {-1}     {-1, 2}   {-1, 2, -3}
found:    no     no        no         yes
```

Brute force compares all 6 pairs. This scan does one lookup per element.

**Which earlier element is this one's partner, and what key do they share?**

| Word | Meaning |
| --- | --- |
| Seen | The map or set of the elements already passed |
| Partner | An element that pairs with the current one under the problem's condition |
| `key(i)` | The key element i is stored under |
| `need(i)` | The key element i looks up: the key its partner is stored under |
| Value | What a lookup gets back: an index, a count, or a list |
| Lookup | Asking the map for one key: O(1) on average |
| Canonical key | A form every member of a group produces, like a word's sorted letters |
| Fill first | Store a whole collection before the loop starts |

## Part 1: Intuition

### The coat check

At a coat check, you hand over your coat and get a numbered ticket. When you come back, nobody searches the racks. The number says exactly where your coat is.

A hash map is that coat check. Storing an element under its key hands in the coat. Looking up a key asks for it back without a search.

### What made it work

1. **Brute force rescans the same earlier elements for every new one.** Element 3 compares itself with `-1`, `2`, and `-3`. Element 4 compares itself with all of those again. The earlier elements never change, and only those with the right key matter.
2. **A hash goes straight to a key.** The hash function turns a key into a location. So asking "is it here?" doesn't depend on how much is stored.
3. **Each pair needs only its earlier element stored.** By the time the second element of a pair arrives, the first is already in the map. So one pass finds every pair.

Point 2 works only for equal keys. A hash finds `-3` exactly, but it can't find "anything smaller than 3" (Step 2).

## Part 2: The template and the routine

### The template

```cpp
unordered_map<K, V> seen;
for (int i = 0; i < n; i++) {
    auto it = seen.find(need(i));                  // look for a partner
    if (it != seen.end()) record(it->second, i);
    store(seen[key(i)], i);                        // then store i
}
```

You never edit this loop. Each problem only chooses `key`, `need`, what the value holds, and the record line. When the value holds nothing, `seen` is a set.

When element i looks, `seen` holds exactly the elements before i, each under its key. So each pair `j < i` is found once. It's found by i, because j is already stored. It isn't found by j, because i wasn't stored yet.

### The routine

1. **Setup.** Write the brute force. What does its inner loop search for? What does `seen` hold before the loop?
2. **Key piece.** Write the partner condition as `key(j) == need(i)`. Choose what the value holds.
3. **Picture.** Write `seen` before each lookup.
4. **Template.** Paste it, and choose the record and store lines.
5. **Result check.** What if nothing matches? Which copy of a repeated key did the map keep?

Before any code, fill in one sentence:

```cpp
// Partners satisfy ___, so element i is stored under ___, looks up ___, and gets back ___.
```

### One run

[LeetCode 2441](https://leetcode.com/problems/largest-positive-integer-that-exists-with-its-negative/): Return the largest positive `k` such that `-k` is also in the array, or -1. No value is 0.
`nums = {-1, 2, -3, 3}`

1. **Setup.** Brute force: for each `j`, search every earlier `i` for `nums[i] == -nums[j]`. `seen` starts empty.
2. **Key piece.** Partners satisfy `x + y == 0`, so `key = x` and `need = -x`. Only presence matters, so `seen` is a set.
3. **Picture.**

   | i | x | need | seen before looking | found? | best |
   | --- | --- | --- | --- | --- | --- |
   | 0 | -1 | 1 | {} | no | -1 |
   | 1 | 2 | -2 | {-1} | no | -1 |
   | 2 | -3 | 3 | {-1, 2} | no | -1 |
   | 3 | 3 | -3 | {-1, 2, -3} | yes | 3 |

4. **Template.** Record `best = max(best, abs(x))`.

   ```cpp
   int findMaxK(vector<int>& nums) {
       unordered_set<int> seen;
       int best = -1;
       for (int x : nums) {
           if (seen.count(-x)) best = max(best, abs(x));
           seen.insert(x);
       }
       return best;
   }
   ```

5. **Result check.** The answer is 3. With no pair, `best` stays -1, which the problem asks for.

> Partners satisfy `x + y == 0`, so element i is stored under `x`, looks up `-x`, and gets back nothing: a set is enough.

## Part 3: The routine, step by step

### Step 1: Setup

#### Find the inner search

The inner loop of the brute force is the search the map replaces, so start there:

```cpp
for (int j = 0; j < n; j++)
    for (int i = 0; i < j; i++)
        if (nums[i] == -nums[j]) ...
```

The `if` is the partner condition. Step 2 turns it into a key.

#### Fill first when a partner isn't always earlier

The lookup sees only elements already stored. So a partner from another collection, or from later in the array, must be stored before the loop.

- "Is `x − 1` anywhere in the array?" Fill `seen` with every value, then loop (Example D).
- "Can the letters of `t` be matched with the letters of `s`?" Fill counts from `s`, then loop over `t` (Example H).

#### Filling first lets an element find itself

The invariant no longer holds: `seen` also holds i and every element after it. Look for a value and its double in `{0, 5}`. After filling first, 0 looks up `2 × 0 = 0` and finds itself.

So check that the match is a different element: compare indices, or require a count of 2 when `need(i) == key(i)`. A pair can also be found twice, once from each side.

### Step 2: Key piece

This is where all the thinking goes.

#### Write the condition as `key(j) == need(i)`

A map only finds equal keys, so each side of the condition must depend on one element. Move everything about j to one side and everything about i to the other.

| Condition | `key(j)` | `need(i)` |
| --- | --- | --- |
| `nums[j] + nums[i] == 0` | `nums[j]` | `-nums[i]` |
| `nums[j] == nums[i]` | `nums[j]` | `nums[i]` |
| `i − j == nums[i] − nums[j]` | `nums[j] − j` | `nums[i] − i` |

The last row is a calculated key (Example F). A condition with `<` or `≤` can't be written this way, so hashing doesn't fit it.

#### Count the opposite when it's easier

The number of all pairs is known: n(n − 1)/2. So the pairs that fail a condition are all pairs minus the pairs that pass. Use this when only one of the two is an equality, as in Example F.

#### Group by a key every member shares

Grouping is a lookup where every member must land on one key and no outsider can. Sorting a word's letters gives `"aet"` for `"eat"`, `"tea"`, and `"ate"`, and for nothing else.

A key that isn't unique to the group merges groups. Word length as the key puts `"eat"` and `"abc"` together.

#### A key can combine several facts

A lookup matches the whole key, so a combined key only finds elements that share every part. The key `(row, digit)` finds the same digit in the same row and nothing else (Example E).

A 9 × 9 grid has nine 3 × 3 boxes, numbered `(r / 3) * 3 + c / 3`. `r / 3` picks the band of three rows, and `c / 3` picks the column of boxes. Cell `(4, 7)` is in band 1 and column 2, so box 5. The pair `(r / 3, c / 3)` names the box just as well.

#### A string key must read only one way

A string doesn't record where one part ends and the next begins. So two different combinations can build the same string. Give each part a tag or a separator.

- Without tags, the Sudoku key `"53"` means both "a 5 in row 3" and "a 5 in column 3." A 5 at `(0, 3)` and a 5 at `(3, 0)` then collide on a valid board. `"5r3"` and `"5c3"` can't collide.
- Without separators, letter counts 1 then 11 give `"111"`, and so do counts 11 then 1. `"1#11"` and `"11#1"` differ.

#### A one-to-one match needs a map each way

One map from `s` to `t` stops a letter of `s` from mapping to two different letters. It doesn't stop two letters of `s` from mapping to the same letter.

With `s = "ab"` and `t = "cc"`, one map holds `a → c` and `b → c` with no conflict. A second map from `t` to `s` holds `c → a`, and then `b` breaks it.

#### Use a set when nothing comes back

A set stores only keys, so use it when the record line only asks "is it there?" Use a map when the record needs an index, a count, or a list.

#### Keep the copy the answer needs

A lookup gets back one stored value, so the stored copy of a repeated key decides the answer.

In `{1, 2, 1, 1}`, find the closest earlier copy of each value. Overwrite the index on every store: the last 1 then finds index 2, at distance 1.

Find the farthest pair of equal values instead. Store only the first index: the last 1 then finds index 0, at distance 3.

#### A count of 0 is still a key

A key stays in a map until it's erased, so `size()` and `==` still see a key whose count dropped to 0. The counts `{a: 1, b: 0}` and `{a: 1}` describe the same letters, but they're unequal.

Erase a key when its count reaches 0. Or use an array of 26 counts, where an absent letter and a count of 0 are the same.

#### Store an array position to delete in O(1)

Removing from the middle of an array shifts every later element. When the order doesn't matter, the last element can fill the hole instead. A map from each value to its position finds the hole.

| step | values | position |
| --- | --- | --- |
| start | 4 9 6 2 | 4: 0, 9: 1, 6: 2, 2: 3 |
| remove 9 | 4 2 6 | 4: 0, 2: 1, 6: 2 |

```cpp
void eraseValue(vector<int>& vals, unordered_map<int, int>& pos, int x) {
    int i = pos[x], last = vals.back();
    vals[i] = last;
    pos[last] = i;
    vals.pop_back();
    pos.erase(x);
}
```

`pos.erase(x)` runs last. When `x` is the last value, `pos[last] = i` writes `x` again, and the erase must come after it.

The array stays packed, so a random element is `vals[rand() % vals.size()]`.

### Step 3: Picture

#### Write `seen` before each lookup

The table shows two things at once:

- whether the right key is stored, and
- whether the lookup happens before or after the element stores itself.

A row where a key is stored again shows which copy the map keeps. Example G depends on that row.

### Step 4: Template

#### Look before you store

The invariant says `seen` holds only the elements before i, so i can't find itself. Storing first breaks this. Look for a value and its double in `{0, 5}`. If 0 is stored first, its lookup of `2 × 0 = 0` finds itself.

#### Count pairs on the fly

When i looks, the count under `need(i)` is the number of earlier partners. So add that count, then store i:

```cpp
for (int x : nums) { pairs += cnt[x]; cnt[x]++; }
```

#### Use up a partner that can match only once

In a one-to-one matching, each stored copy pairs with one element. So a match lowers the stored count, and a count of 0 means no partner is left (Example H).

### Step 5: Result check

#### Decide what "no match" returns

The loop can finish without finding anything. Return the value the problem asks for: `{}`, -1, false, or 0.

#### Read groups out of the map

When the values are lists, the answer is the map's values, not anything the loop records. Collect them after the loop.

#### Pair counts can pass 2³¹

With n = 10⁵, n(n − 1)/2 is about 5 × 10⁹. Use `long long` for any count of pairs.

## Part 4: Cost and how to say it

#### Cost = number of lookups × cost of one lookup

One pass does n lookups and n stores, each O(1) on average. So the scan is O(n) time and O(n) space for the map.

- Filling first adds one more pass, so it stays O(n).
- A canonical key costs as much as building it. Sorting each word of length m makes the keys O(n · m log m), and a 26-letter count makes them O(n · m).
- An ordered `map` costs O(log n) per operation instead.

#### Walk each chain once, from its start

Walking a run of consecutive values from every member costs L + (L − 1) + … + 1, which is O(L²). A value `x` starts a run only when `x − 1` isn't in the set. So walk only from starts, and each value is walked once.

In `{1, 2, 3, 4}`, only 1 starts a run. The walk from 1 visits all four values, and 2, 3, and 4 are skipped.

A run's top works the same way: `x` is a top when `x + 1` is missing. Example D walks down from each top.

#### Inside a hash map: buckets

A hash map is an array of B buckets. A key goes in bucket `hash(key) % B`, and each bucket is a short list of the keys that landed there. A lookup computes the bucket and scans only that list.

```
B = 5, keys 7, 12, 3, 17
bucket 2:  7 12 17
bucket 3:  3
```

Lookups are O(1) on average while the buckets stay short. A real map keeps the number of keys at most about B. When it passes that, B doubles, and every key moves. If many keys share a bucket, a lookup slows to O(n).

```cpp
struct IntSet {                                      // non-negative keys
    vector<list<int>> buckets;
    IntSet(int b) : buckets(b) {}
    list<int>& bucketOf(int key) { return buckets[key % buckets.size()]; }
    bool contains(int key) { auto& b = bucketOf(key); return find(b.begin(), b.end(), key) != b.end(); }
    void add(int key) { if (!contains(key)) bucketOf(key).push_back(key); }
    void remove(int key) { bucketOf(key).remove(key); }
};
```

#### What it's called

| Name | Shape |
| --- | --- |
| Hash map, hash set | look up a partner |
| Frequency count | the value is a count |
| Group by key | the value is a list, under a canonical key |

#### In two sentences

> Brute force rescans the earlier elements for each new one; a hash map stores them under a key, so that search becomes one O(1) lookup. Each element looks up its partner's key, then stores itself, so every pair is found once in one O(n) pass.

## Part 5: Recognizing it

| What you see in the problem | What it usually means |
| --- | --- |
| Find a partner, a complement, or a duplicate | Look up `need(i)` |
| Do two things use the same values? How often does each appear? | Counts: fill first from one, use up with the other |
| Put items that are "the same" together | A canonical key |
| Count pairs `i < j` with an equality | Count pairs on the fly, maybe with a calculated key |
| A brute force whose inner loop searches for an exact value | Replace the search with a lookup |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The input is sorted, and you want a pair | [Two pointers: opposite ends](../two-pointers/opposite-ends/GUIDE.md), with O(1) space |
| Sums over contiguous ranges | [Prefix sums](../prefix-sums/GUIDE.md) |
| A contiguous window with a rule about counts | [Sliding window](../sliding-window/GUIDE.md) |
| Count pairs `i < j` with `<` or `≤` | [Divide and conquer](../divide-and-conquer/GUIDE.md) |
| Values from 1 to n, and O(1) extra space | [Cyclic sort](../cyclic-sort/GUIDE.md) |

### The common alternative: sort first

Sorting puts equal values next to each other, so a partner search becomes a neighbor check. It costs O(n log n) time but O(1) extra space. It loses the original indices, so it doesn't fit problems that return them.

Interviewers often ask for both versions: hashing for time, sorting for space.

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Two Sum | `need` differs from `key`, and the value is an index |
| B. Valid Anagram | Two count maps, compared |
| C. Group Anagrams | A canonical key, and reading the groups out |
| D. Longest Consecutive Sequence | Fill first, and walk each run once |
| E. Valid Sudoku | A combined key with tags |
| F. Count Number of Bad Pairs | A calculated key, and counting the opposite |
| G. Contains Duplicate II | Keep the copy the answer needs |
| H. Minimum Number of Steps to Make Two Strings Anagram | Fill first, then use up |

### Example A: Two Sum

[LeetCode 1](https://leetcode.com/problems/two-sum/): Return the indices of the two values that add up to `target`. Exactly one answer exists.
`nums = {3, 2, 4}`, `target = 6`

**1. Setup.** Brute force: for each `j`, search every earlier `i` for `nums[i] == target − nums[j]`. `seen` starts empty.

**2. Key piece.** Partners satisfy `nums[i] + nums[j] == target`. Moving `nums[j]` to the other side gives `nums[i] == target − nums[j]`. So `key = x` and `need = target − x`. The answer needs the partner's index, so the value is an index.

**3. Picture.**

| i | x | need | seen before looking | found? |
| --- | --- | --- | --- | --- |
| 0 | 3 | 3 | {} | no |
| 1 | 2 | 4 | {3: 0} | no |
| 2 | 4 | 2 | {3: 0, 2: 1} | yes, at index 1 |

At i = 0, the 3 needs a 3, but it hasn't stored itself yet, so it can't pair with itself.

> Partners satisfy `x + y == target`, so element i is stored under `x`, looks up `target − x`, and gets back its partner's index.

**4. Template.** Record by returning both indices. Store `seen[x] = i`.

```cpp
vector<int> twoSum(vector<int>& nums, int target) {
    unordered_map<int, int> seen;
    for (int i = 0; i < (int)nums.size(); i++) {
        auto it = seen.find(target - nums[i]);
        if (it != seen.end()) return {it->second, i};
        seen[nums[i]] = i;
    }
    return {};
}
```

**5. Result check.** The answer is `{1, 2}`.

- With `{3, 3}` and target 6, i = 1 finds `3: 0` and returns `{0, 1}`. It never returns `{0, 0}`, because each element looks before it stores.
- `target − x` fits in an `int`: with values and target within ±10⁹, it stays within ±2 × 10⁹.
- The final `return {}` never runs, because an answer always exists.

### Example B: Valid Anagram

[LeetCode 242](https://leetcode.com/problems/valid-anagram/): Return true if `t` uses exactly the same letters as `s`, each the same number of times.
`s = "anagram"`, `t = "nagaram"`

**1. Setup.** Brute force: match each letter of `t` against an unused letter of `s`. The partners are in the other string, so fill counts from both strings first.

**2. Key piece.** Partners satisfy `c == d`, so `key = need = c`. The comparison needs how many of each letter, so the value is a count.

**3. Picture.**

| letter | count in s | count in t |
| --- | --- | --- |
| a | 3 | 3 |
| g | 1 | 1 |
| m | 1 | 1 |
| n | 1 | 1 |
| r | 1 | 1 |

> Partners satisfy `c == d` across the strings, so each string fills a count map first, each letter looks up itself in the other map, and gets back its count.

**4. Template.** Filling both maps is two fill-first passes. The lookups happen inside `==`, which looks up each key of one map in the other and compares the counts.

```cpp
bool isAnagram(string s, string t) {
    unordered_map<char, int> sCount, tCount;
    for (char c : s) sCount[c]++;
    for (char c : t) tCount[c]++;
    return sCount == tCount;
}
```

**5. Result check.** The answer is true.

- No key ever sits at a count of 0. A key enters a map only through `++`, and nothing lowers it. So `==` compares only letters the strings contain.
- With `s = "a"` and `t = "ab"`, `tCount` has a key `b` that `sCount` lacks, so the maps differ. No length check is needed.
- Two empty strings give two empty maps, which are equal.

### Example C: Group Anagrams

[LeetCode 49](https://leetcode.com/problems/group-anagrams/): Group the words that are rearrangements of each other.
`strs = {"eat", "tea", "tan", "ate", "nat", "bat"}`

**1. Setup.** Brute force: compare each word with the first word of every group so far. `seen` starts empty.

**2. Key piece.** Partners satisfy "same letters, same counts," so the key and the need are both the sorted word. It passes both checks for a group key. Every rearrangement sorts to the same string, and a word with different counts sorts to a different string. The value is the list of members.

**3. Picture.**

| word | key | groups after storing |
| --- | --- | --- |
| eat | aet | aet: [eat] |
| tea | aet | aet: [eat, tea] |
| tan | ant | aet: [eat, tea], ant: [tan] |
| ate | aet | aet: [eat, tea, ate], ant: [tan] |
| nat | ant | aet: [eat, tea, ate], ant: [tan, nat] |
| bat | abt | aet: [eat, tea, ate], ant: [tan, nat], abt: [bat] |

> Partners share the same letters, so each word is stored under its sorted letters, looks up the same key, and gets back its group.

**4. Template.** The lookup and the store are one line: `groups[key]` finds the group, and `push_back` adds the word.

```cpp
vector<vector<string>> groupAnagrams(vector<string>& strs) {
    unordered_map<string, vector<string>> groups;
    for (const string& s : strs) {
        string key = s;
        sort(key.begin(), key.end());
        groups[key].push_back(s);
    }
    vector<vector<string>> res;
    for (const auto& g : groups) res.push_back(g.second);
    return res;
}
```

**5. Result check.** The answer is `{{"eat", "tea", "ate"}, {"tan", "nat"}, {"bat"}}`, in any order. The answer is the map's values, so it's read out after the loop. An empty word gets the key `""` and forms its own group.

A key of 26 letter counts costs O(k) per word instead of O(k log k). It needs separators between the counts (Step 2).

### Example D: Longest Consecutive Sequence

[LeetCode 128](https://leetcode.com/problems/longest-consecutive-sequence/): Return the length of the longest run of consecutive values, in O(n). The array isn't sorted.
`nums = {100, 4, 200, 1, 3, 2}`

**1. Setup.** Brute force: from each value, walk down through `x − 1`, `x − 2`, … while each value is present. A partner can be anywhere in the array, so fill a set with every value first.

**2. Key piece.** Partners satisfy `y == x − 1`, so `key = x` and `need = x − 1`. Only presence matters, so `seen` is a set.

**3. Picture.** The set holds `{100, 4, 200, 1, 3, 2}`. Only a run's top, where `x + 1` is missing, walks.

| x | x + 1 in set? | walk | count |
| --- | --- | --- | --- |
| 100 | no | 100 | 1 |
| 4 | no | 4 3 2 1 | 4 |
| 200 | no | 200 | 1 |
| 1 | yes | | 1 |
| 3 | yes | | 1 |
| 2 | yes | | 1 |

> Partners satisfy `y == x − 1` anywhere in the array, so every value fills a set first, each run's top looks up `x − 1`, `x − 2`, …, and gets back presence.

**4. Template.** The record is the longest walk. Nothing is stored inside the loop.

```cpp
int longestConsecutive(vector<int>& nums) {
    unordered_set<int> seen;
    for (int num : nums) seen.insert(num);
    int res = 0;

    for (int num : seen) {
        int count = 1;
        if (!seen.count(num + 1)) {
            while (seen.count(num - 1)) {
                count++;
                num--;
            }
        }
        res = max(res, count);
    }

    return res;
}
```

**5. Result check.** The answer is 4.

- `{}` returns 0, because the loop never runs.
- `{7}` returns 1: 7 is a top, and 6 is missing.
- `{0, 0, -1}` returns 2. The set holds `{0, -1}`. 0 is a top and walks to -1, and -1 is skipped because 0 is present.

Each value is walked once, from the top of its run, so the scan is O(n) (Part 4).

### Example E: Valid Sudoku

[LeetCode 36](https://leetcode.com/problems/valid-sudoku/): A 9 × 9 board is valid if no digit repeats in any row, column, or 3 × 3 box. Empty cells are `'.'`.
A board with a 5 at `(0, 0)`, a 3 at `(0, 1)`, a 5 at `(1, 4)`, and a 5 at `(2, 2)`

**1. Setup.** Brute force: for each filled cell, scan its row, its column, and its box for the same digit. `seen` starts empty.

**2. Key piece.** Partners share a digit and a row, a column, or a box. So each cell has three combined keys. Each one gets a tag, so a row key can't read as a column key (Step 2). Only presence matters, so `seen` is a set.

**3. Picture.**

| cell | digit | keys | already in seen? |
| --- | --- | --- | --- |
| (0, 0) | 5 | 5r0, 5c0, 5b00 | no |
| (0, 1) | 3 | 3r0, 3c1, 3b00 | no |
| (1, 4) | 5 | 5r1, 5c4, 5b01 | no |
| (2, 2) | 5 | 5r2, 5c2, 5b00 | 5b00, from (0, 0) |

> Partners share a digit and a row, column, or box, so each cell is stored under three tagged keys, looks up the same three, and gets back presence.

**4. Template.** Record by returning false on any match. Store all three keys.

```cpp
bool isValidSudoku(vector<vector<char>>& board) {
    unordered_set<string> visited;
    for (int i = 0; i < 9; i++) {
        for (int j = 0; j < 9; j++) {
            char cell = board[i][j];
            if (cell != '.') {
                string d(1, cell);
                string row = d + 'r' + to_string(i);
                string col = d + 'c' + to_string(j);
                string box = d + 'b' + to_string(i / 3) + to_string(j / 3);
                if (visited.count(row) || visited.count(col) || visited.count(box)) return false;
                visited.insert(row);
                visited.insert(col);
                visited.insert(box);
            }
        }
    }
    return true;
}
```

**5. Result check.** This board returns false at `(2, 2)`: its 5 shares box 0 with the 5 at `(0, 0)`. A board with no filled cells returns true. The check covers only the filled cells, not whether the board can be solved.

### Example F: Count Number of Bad Pairs

[LeetCode 2364](https://leetcode.com/problems/count-number-of-bad-pairs/): A pair `i < j` is bad if `j − i != nums[j] − nums[i]`. Count the bad pairs.
`nums = {4, 1, 3, 3}`

**1. Setup.** Brute force: check every pair. `seen` starts empty.

**2. Key piece.** `!=` isn't an equality, so count the good pairs and subtract them from all pairs. A good pair has `j − i == nums[j] − nums[i]`. Moving each index to one side gives `nums[i] − i == nums[j] − j`. So `key = need = nums[i] − i`, and the value is a count.

**3. Picture.**

| i | nums[i] | nums[i] − i | cnt before | good so far |
| --- | --- | --- | --- | --- |
| 0 | 4 | 4 | 0 | 0 |
| 1 | 1 | 0 | 0 | 0 |
| 2 | 3 | 1 | 0 | 0 |
| 3 | 3 | 0 | 1 | 1 |

> Good partners satisfy `nums[i] − i == nums[j] − j`, so element i is stored under `nums[i] − i`, looks up the same, and gets back the count of earlier matches.

**4. Template.** Record `good += cnt[key]`, and store `cnt[key]++`. Each new element adds its count of earlier matches before it stores itself.

```cpp
long long countBadPairs(vector<int>& nums) {
    unordered_map<int, long long> cnt;
    long long n = nums.size(), good = 0;
    for (int i = 0; i < n; i++) {
        int key = nums[i] - i;
        good += cnt[key];
        cnt[key]++;
    }
    return n * (n - 1) / 2 - good;
}
```

**5. Result check.** There are 6 pairs and 1 good pair, so 5 bad pairs. The total uses `long long`, because n(n − 1)/2 passes 2³¹ when n is 10⁵.

### Example G: Contains Duplicate II

[LeetCode 219](https://leetcode.com/problems/contains-duplicate-ii/): Return true if two equal values sit at most `k` indices apart.
`nums = {1, 0, 1, 1}`, `k = 1`

**1. Setup.** Brute force: for each `j`, search the earlier indices for an equal value within distance k. `seen` starts empty.

**2. Key piece.** Partners satisfy `nums[j] == nums[i]`, so `key = need = x`. The record needs the closest earlier copy, so the value is the latest index, and each store overwrites it.

**3. Picture.**

| i | x | seen before looking | found | distance | close enough? |
| --- | --- | --- | --- | --- | --- |
| 0 | 1 | {} | | | |
| 1 | 0 | {1: 0} | | | |
| 2 | 1 | {1: 0, 0: 1} | index 0 | 2 | no |
| 3 | 1 | {1: 2, 0: 1} | index 2 | 1 | yes |

At i = 2, the store overwrites `1: 0` with `1: 2`. Keeping the first index would make i = 3 find index 0, at distance 3, and miss the pair.

> Partners satisfy `nums[j] == nums[i]`, so element i is stored under `x`, looks up `x`, and gets back the latest earlier index.

**4. Template.** Record by returning true when `i − it->second ≤ k`. Store `last[x] = i`.

```cpp
bool containsNearbyDuplicate(vector<int>& nums, int k) {
    unordered_map<int, int> last;
    for (int i = 0; i < (int)nums.size(); i++) {
        auto it = last.find(nums[i]);
        if (it != last.end() && i - it->second <= k) return true;
        last[nums[i]] = i;
    }
    return false;
}
```

**5. Result check.** The answer is true. If the loop finishes, no pair is close enough, so it returns false.

### Example H: Minimum Number of Steps to Make Two Strings Anagram

[LeetCode 1347](https://leetcode.com/problems/minimum-number-of-steps-to-make-two-strings-anagram/): In one step you replace one letter of `t`. Return the fewest steps that make `t` an anagram of `s`. Both have the same length.
`s = "leetcode"`, `t = "practice"`

**1. Setup.** Brute force: match each letter of `t` against an unused letter of `s`. The partners are in `s`, so fill counts from `s` first.

**2. Key piece.** Partners satisfy `c == d`, so `key = need = c`. Each letter of `s` matches one letter of `t`, so the value is a count, and a match uses it up.

**3. Picture.** After filling from `s`: `c 1, d 1, e 3, l 1, o 1, t 1`.

| c | cnt[c] before | partner left? | steps |
| --- | --- | --- | --- |
| p | 0 | no | 1 |
| r | 0 | no | 2 |
| a | 0 | no | 3 |
| c | 1 | yes | 3 |
| t | 1 | yes | 3 |
| i | 0 | no | 4 |
| c | 0 | no | 5 |
| e | 3 | yes | 5 |

> Partners satisfy `c == d` across the strings, so `s` fills the counts first, each letter of `t` looks up itself, and gets back its unused copies.

**4. Template.** The record uses up a copy when one is left, and counts a step when none is.

```cpp
int minSteps(string s, string t) {
    unordered_map<char, int> cnt;
    for (char c : s) cnt[c]++;
    int steps = 0;
    for (char c : t) {
        auto it = cnt.find(c);
        if (it != cnt.end() && it->second > 0) it->second--;
        else steps++;
    }
    return steps;
}
```

**5. Result check.** The answer is 5: the `p`, `r`, `a`, `i`, and the second `c`. Each letter of `t` without a partner must be replaced, and each one with a partner can stay.

## Part 7: Checklist

**Setup**

- [ ] You wrote the brute force and named the condition its inner `if` checks.
- [ ] If a partner can be later or in another collection, `seen` is filled first.
- [ ] After filling first, an element can't count itself as its own partner.

**Key piece**

- [ ] The condition is written as `key(j) == need(i)`, with each side using one element.
- [ ] A canonical key is shared by every member of a group and by no outsider.
- [ ] A string key tags or separates each part, so it reads only one way.
- [ ] A one-to-one match checks a map in each direction.
- [ ] The stored copy of a repeated key is the one the answer needs.
- [ ] Counts that reach 0 are erased before comparing maps, or the counts are an array.

**Picture**

- [ ] You can write `seen` before each lookup.

**Template**

- [ ] Each element looks up first, then stores itself.
- [ ] A one-to-one match uses up the partner it finds.

**Result check**

- [ ] "No match" returns the value the problem asks for.
- [ ] Pair counts use `long long`.

## Part 8: Self-test

<details>
<summary>1. Why does the one-pass loop find each pair exactly once?</summary>

When i looks, `seen` holds exactly the elements before i. For a pair `j < i`, j is stored when i looks, so i finds it. i isn't stored yet when j looks, so j doesn't find it.
</details>

<details>
<summary>2. Why is looking before storing safe, and what goes wrong the other way?</summary>

Looking first means `seen` holds only earlier elements, so an element can't match itself. Storing first breaks that: looking for a value and its double in `{0, 5}`, 0 finds itself.
</details>

<details>
<summary>3. Count the pairs <code>i < j</code> with <code>nums[i] < nums[j]</code>. Does the template work?</summary>

No. A map only finds equal keys, and `<` can't be written as `key(j) == need(i)`. Counting pairs with an order condition is a divide-and-conquer problem.
</details>

<details>
<summary>4. Count the pairs of song lengths whose sum is divisible by 60. What are <code>key</code> and <code>need</code>?</summary>

`key = x % 60` and `need = (60 − x % 60) % 60`. The outer `% 60` matters: a length with remainder 0 needs remainder 0, not 60. The value is a count, and the record adds it, as in Example F.
</details>

<details>
<summary>5. Why can't one map check that <code>s</code> and <code>t</code> match letter for letter, one to one?</summary>

One map stops a letter of `s` from mapping to two letters. It doesn't stop two letters of `s` from mapping to one letter. With `"ab"` and `"cc"`, `a → c` and `b → c` pass. A map from `t` back to `s` catches it.
</details>

<details>
<summary>6. In Example G, why must each store overwrite the old index?</summary>

The record needs the closest earlier copy, and the latest index is the closest. Keeping the first index, i = 3 finds index 0 at distance 3 instead of index 2 at distance 1.
</details>

<details>
<summary>7. You compare two count maps with <code>==</code>, and they describe the same letters. Why can the result be false?</summary>

A key whose count dropped to 0 stays in the map until it's erased. `{a: 1, b: 0}` has a key that `{a: 1}` doesn't. Erase at 0, or use arrays of 26.
</details>

<details>
<summary>8. Group words that are rearrangements of each other, keyed by the sum of their letter codes. Does it work? Why or why not?</summary>

No. A key must be unique to its group. `"ad"` and `"bc"` have the same sum but aren't rearrangements. Sorted letters or a 26-letter count are shared by every member and by nothing else.
</details>

<details>
<summary>9. Why does counting the bad pairs in Example F go through the good pairs?</summary>

A map can only match an equality, and "bad" is `!=`. All pairs number n(n − 1)/2, so bad = all − good, and "good" becomes the calculated key `nums[i] − i`.
</details>

<details>
<summary>10. Walking each run of consecutive values from every member is O(n²). Why does starting only where <code>x − 1</code> is missing make it O(n)?</summary>

Each run has exactly one value with no `x − 1`: its smallest. Walking only from there visits each value once. The other values do one failed lookup and stop.
</details>

<details>
<summary>11. In <code>eraseValue</code>, why does <code>pos.erase(x)</code> run last?</summary>

When `x` is the last value, `last == x`, and `pos[last] = i` writes `x` back into the map. Erasing earlier would leave a stale entry for a value that's gone.
</details>

<details>
<summary>12. Drop the <code>'r'</code> and <code>'c'</code> tags from the Sudoku keys in Example E. Which valid board now returns false?</summary>

A 5 at `(0, 3)` and a 5 at `(3, 0)`. They share no row, column, or box. But the first stores the column key `"53"`, and the second looks up the row key `"53"`. The string can't tell a row from a column.
</details>

<details>
<summary>13. The input is sorted, and you want two values that sum to a target. Why might hashing not be the best choice?</summary>

Opposite-end two pointers find the pair in O(n) time with O(1) space. Hashing also takes O(n) time, but it needs O(n) space for the map.
</details>

<details>
<summary>14. Why is a hash map lookup O(1) on average but O(n) at worst?</summary>

A key goes to one bucket, and only that bucket is scanned. Buckets stay short on average, but if many keys land in one bucket, the scan is long.
</details>

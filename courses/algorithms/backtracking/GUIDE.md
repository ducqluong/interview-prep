# Backtracking: Choose, Explore, Unchoose

## The whole idea

```
                    {}
            /        |       \
         {1}        {2}      {3}            choose the next element
        /    \       |
    {1,2}   {1,3}  {2,3}
      |
   {1,2,3}

every node is one candidate; walking back up undoes the last choice
```

Backtracking lists every answer by making one choice at a time. Choose something, explore everything that follows from it, then undo the choice and try the next option. The choices form a tree, and the search walks every path in it, cutting off any branch that can't lead to a valid answer.

**What do I choose at each level, when is an answer complete, and when do I stop early?**

| Word | Meaning |
| --- | --- |
| Choice | One decision: include this element, use this letter, place a queen here |
| Path | The choices made so far, from the root to the current node |
| Decision tree | Every possible sequence of choices, drawn as a tree |
| Complete | The path is a full answer, so record it |
| Prune | Skip a choice because nothing below it can be valid |
| Unchoose | Undo the last choice, so the path is ready for the next option |

## Part 1: Intuition

### Trying keys on a ring

You have a ring of keys and a row of locked doors. You try a key on the first door. If it opens, you move on to the next door with the remaining keys. If you get stuck later, you come back, take that key off the first door, and try the next one. You never try a key on a door you've already passed, and as soon as a door won't open, you stop going further down that line.

### What made it work

Backtracking is the brute force done carefully. Building each candidate from scratch and checking it at the end would rebuild every shared beginning once per candidate, and would finish candidates that broke the rules at their first choice. The decision tree builds each beginning once, and pruning stops a branch at its first broken rule.

1. **Every answer is a sequence of choices.** So walking every path in the decision tree lists every answer exactly once.
2. **Undoing makes one path enough.** Instead of copying the path at every step, you add a choice, recurse, and remove it. The same vector serves the whole search.
3. **Pruning skips whole subtrees.** One check at a node can rule out everything below it.

## Part 2: The template and the routine

### The template

```cpp
void backtrack(int start, vector<int>& path) {
    if (/* path is complete */) { result.push_back(path); return; }
    for (int i = start; i < n; i++) {
        if (/* choice i breaks a rule */) continue;   // prune
        path.push_back(nums[i]);                     // choose
        backtrack(i + 1, path);                      // explore
        path.pop_back();                             // unchoose
    }
}
```

Throughout the search, `path` holds exactly the choices on the way from the root to the current call. Every choose is undone before the next sibling is tried, so each call sees only its own path.

### The routine

1. **Setup.** What does a complete answer look like?
2. **Key piece.** The choices at each level, when to stop, and when to prune. This is where all the thinking goes.
3. **Picture.** Draw the top of the decision tree for a small input.
4. **Template.** Choose, explore, unchoose, with the right start index.
5. **Result check.** Duplicates in the output, and copying the path when recording it.

Before any code, fill in one sentence:

```cpp
// At each level I choose ___, I stop when ___, and I prune when ___.
```

### One run

List every non-empty subset of `{1, 2, 3}` with an even sum.

1. **Setup.** Every node is a subset, so check each one, not only the leaves.
2. **Key piece.** Choose the next element to add, from the ones after the last element added. Record the node when its sum is even.
3. **Picture.** The order nodes are visited, with the even sums marked:

   | path | sum | record? |
   | --- | --- | --- |
   | {} | 0 | no: empty |
   | {1} | 1 | |
   | {1, 2} | 3 | |
   | {1, 2, 3} | 6 | yes |
   | {1, 3} | 4 | yes |
   | {2} | 2 | yes |
   | {2, 3} | 5 | |
   | {3} | 3 | |

4. **Template.** `backtrack(i + 1, path)` makes each subset appear once: elements are always added in increasing index order.
5. **Result check.** `{1, 2, 3}`, `{1, 3}`, `{2}`. Recording pushes a *copy* of the path, since the path keeps changing.

> At each level I choose the next element to add, I stop when nothing's left to add, and I prune nothing.

## Part 3: The routine, step by step

### Step 1: Setup

#### Know what's being listed

| Listing | A node is complete when | Next choice comes from |
| --- | --- | --- |
| Subsets | always: every node is a subset | indices after the last one used (`start`) |
| Combinations of size k | the path has k items | indices after the last one used |
| Permutations | the path has n items | any unused index |
| Partitions, like splitting a string | the whole input is used | where to make the next cut |
| Grid paths, like a word in a grid | the target is matched | neighboring cells not on the path |

### Step 2: Key piece

This is where all the thinking goes.

#### `start` prevents reordered repeats

Subsets and combinations don't care about order: `{1, 2}` and `{2, 1}` are the same. Passing `i + 1` as the next start means elements are only added in increasing index order, so each set appears once. Pass `i` instead of `i + 1` when an element may be reused.

#### Permutations track what's used

Order matters for permutations, so any unused element can come next. Keep a `used` array instead of a start index.

#### Prune with what the path already knows

Check the rule as early as possible: if the path's sum is already over the target, or a placed queen is already attacked, nothing below can work. With sorted input, once one choice is too big, every later choice is too, so `break` instead of `continue`.

#### Duplicates in the input: skip equal siblings

When the input has repeated values, sort it. At each level, skip a value equal to the previous one *at the same level*: `if (i > start && nums[i] == nums[i - 1]) continue;`. The first copy already explored everything the second would.

### Step 3: Picture

Draw the first two or three levels of the decision tree for a tiny input, as in the whole idea. Mark where the path is complete and which branches are pruned. The code is that drawing: one loop per node, one recursive call per edge.

### Step 4: Template

#### Every choose has an unchoose

Whatever you change before the recursive call, change back after it: `push_back` with `pop_back`, `used[i] = true` with `used[i] = false`, marking a grid cell with unmarking it. Forgetting one corrupts every later branch.

#### Copy the path when recording

`result.push_back(path)` copies the vector at that moment. Storing a pointer or reference would leave every recorded answer equal to the final, empty path.

### Step 5: Result check

#### The output is exponential

Subsets of n items number 2ⁿ, permutations n!. That's expected: when the problem asks for *every* answer, the output size is the cost. The constraints are usually small, around n ≤ 20 for subsets and n ≤ 10 for permutations.

## Part 4: Cost and how to say it

#### Cost = number of answers × cost to build one

Subsets: O(2ⁿ × n). Permutations: O(n! × n). Pruning only cuts the paths that can't lead to answers; it doesn't change the worst case, but it often helps a lot in practice. The extra space is the path and the call stack: O(n).

#### What it's called

| Name | Shape |
| --- | --- |
| Backtracking | choose, explore, unchoose |
| DFS on a decision tree | the same thing, as a tree walk |
| Pruning | skipping subtrees that can't work |

#### In two sentences

> Backtracking walks the tree of choices: at each node it makes one choice, explores everything that follows, then undoes the choice and tries the next. Pruning cuts branches that can't lead to a valid answer, and the cost is proportional to the number of answers listed.

## Part 5: Recognizing it

| What you see in the problem | It's backtracking |
| --- | --- |
| "Return all" subsets, combinations, permutations, or arrangements | List every path |
| Place items under rules, like queens or Sudoku | Prune as soon as a rule breaks |
| Split a string into valid pieces | Choose each cut |
| Find a word in a grid | Walk to neighbors, unmark on return |
| n is small, around 20 or less | The exponential output is affordable |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| How many ways, or the best value, not the list | [Dynamic programming](../dynamic-programming/README.md) |
| Reachability in a graph, visiting each node once | [Graphs: DFS](../graphs/dfs/GUIDE.md) |
| Many words in one grid | [Trie](../trie/GUIDE.md), guiding the backtracking |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Letter Case Permutation | Two choices per position |
| B. Combination Sum III | Prune with the remaining sum and size |
| C. Restore IP Addresses | Choose where to cut |
| D. Permutations II | Duplicates: skip equal siblings |

### Example A: Letter Case Permutation

[LeetCode 784](https://leetcode.com/problems/letter-case-permutation/). Return every string you can make by changing the case of each letter.
`s = "a1b2"`

**1. Setup.** A complete answer has one character for every position.

**2. Key piece.** At each position: a letter gives two choices, lowercase or uppercase; a digit gives one.

**3. Picture.**

```
           ""
        /      \
      "a"      "A"
       |        |
     "a1"     "A1"
     /  \     /  \
 "a1b" "a1B" "A1b" "A1B"   → then "2" each
```

> At each level I choose the case of the next character, I stop when every position is filled, and I prune nothing.

**4. Template.**

```cpp
void caseChoices(string& s, int i, vector<string>& out) {
    if (i == (int)s.size()) { out.push_back(s); return; }
    caseChoices(s, i + 1, out);                    // keep this character as it is
    if (isalpha(s[i])) {
        s[i] ^= 32;                                // choose: flip the case
        caseChoices(s, i + 1, out);                // explore
        s[i] ^= 32;                                // unchoose
    }
}

vector<string> letterCasePermutation(string s) {
    vector<string> out;
    caseChoices(s, 0, out);
    return out;
}
```

**5. Result check.** Four strings: `a1b2`, `a1B2`, `A1b2`, `A1B2`. The string itself is the path: flipped before exploring, flipped back after.

### Example B: Combination Sum III

[LeetCode 216](https://leetcode.com/problems/combination-sum-iii/). Find every combination of k distinct numbers from 1 to 9 that sum to n.
`k = 3`, `n = 9`

**1. Setup.** Complete when the path has k numbers; it's an answer if the remaining sum is exactly 0.

**2. Key piece.** Choose the next number, larger than the last. Prune with `break` as soon as a number is bigger than the remaining sum: every later number is bigger still.

**3. Picture.** From `{1}` with 8 remaining, `{1, 2}` with 6 remaining leads to `{1, 2, 6}`. At the top level, `{8}` leaves 1, and the next number, 9, is already bigger, so the loop breaks right away.

> At each level I choose the next number, larger than the last, I stop when I have k numbers, and I prune when a number exceeds the remaining sum.

**4. Template.**

```cpp
void combine(int start, int k, int remaining, vector<int>& path, vector<vector<int>>& out) {
    if ((int)path.size() == k) {
        if (remaining == 0) out.push_back(path);
        return;
    }
    for (int x = start; x <= 9; x++) {
        if (x > remaining) break;                  // every later x is bigger
        path.push_back(x);
        combine(x + 1, k, remaining - x, path, out);
        path.pop_back();
    }
}

vector<vector<int>> combinationSum3(int k, int n) {
    vector<vector<int>> out;
    vector<int> path;
    combine(1, k, n, path, out);
    return out;
}
```

**5. Result check.** `{1, 2, 6}`, `{1, 3, 5}`, `{2, 3, 4}`. Starting the next level at `x + 1` keeps the numbers distinct and each combination listed once.

### Example C: Restore IP Addresses

[LeetCode 93](https://leetcode.com/problems/restore-ip-addresses/). Insert three dots into a digit string to make every valid IP address. Each part is 0 to 255, without leading zeros.
`s = "25525511135"`

**1. Setup.** Complete when there are 4 parts; it's an answer if every digit was used.

**2. Key piece.** At each level, choose the next part's length: 1, 2, or 3 digits. Prune a part with a leading zero or a value over 255; since longer parts would be worse, `break`.

**3. Picture.** `255.255.` then the remaining `"11135"` splits as `11.135` or `111.35`. Every other split either leaves digits unused or makes a part over 255.

> At each level I choose the next part's length, I stop when I have 4 parts, and I prune a part with a leading zero or a value over 255.

**4. Template.**

```cpp
void cut(const string& s, int i, vector<string>& parts, vector<string>& out) {
    if (parts.size() == 4) {
        if (i == (int)s.size()) out.push_back(parts[0] + "." + parts[1] + "." + parts[2] + "." + parts[3]);
        return;
    }
    for (int len = 1; len <= 3 && i + len <= (int)s.size(); len++) {
        string part = s.substr(i, len);
        if ((part[0] == '0' && len > 1) || stoi(part) > 255) break;
        parts.push_back(part);
        cut(s, i + len, parts, out);
        parts.pop_back();
    }
}

vector<string> restoreIpAddresses(string s) {
    vector<string> out, parts;
    cut(s, 0, parts, out);
    return out;
}
```

**5. Result check.** `255.255.11.135` and `255.255.111.35`. The tree has at most 3⁴ = 81 paths, so this is fast regardless of the input.

### Example D: Permutations II

[LeetCode 47](https://leetcode.com/problems/permutations-ii/). Return every distinct permutation of numbers that may contain duplicates.
`nums = {1, 1, 2}`

**1. Setup.** Sort: `{1, 1, 2}`. Complete when the path uses all three.

**2. Key piece.** Any unused index can come next. To avoid repeats, skip `nums[i]` if it equals `nums[i − 1]` and the earlier copy is *not* used: that means the earlier copy is a sibling at this same level and already explored this choice.

**3. Picture.** At the top level, the second 1 is skipped: the first 1 already led to `{1, 1, 2}` and `{1, 2, 1}`.

| path | next choices allowed |
| --- | --- |
| {} | first 1, 2 (second 1 skipped) |
| {1} | second 1, 2 |
| {2} | first 1 |

> At each level I choose an unused number, I stop when all are used, and I prune a number equal to an unused earlier copy.

**4. Template.**

```cpp
void permute(vector<int>& nums, vector<bool>& used, vector<int>& path, vector<vector<int>>& out) {
    if (path.size() == nums.size()) { out.push_back(path); return; }
    for (int i = 0; i < (int)nums.size(); i++) {
        if (used[i]) continue;
        if (i > 0 && nums[i] == nums[i - 1] && !used[i - 1]) continue;   // equal sibling
        used[i] = true; path.push_back(nums[i]);
        permute(nums, used, path, out);
        used[i] = false; path.pop_back();
    }
}

vector<vector<int>> permuteUnique(vector<int>& nums) {
    sort(nums.begin(), nums.end());
    vector<bool> used(nums.size(), false);
    vector<int> path;
    vector<vector<int>> out;
    permute(nums, used, path, out);
    return out;
}
```

**5. Result check.** `{1, 1, 2}`, `{1, 2, 1}`, `{2, 1, 1}`. Sorting first puts equal values side by side, which the skip rule depends on.

## Part 7: Checklist

**Setup**

- [ ] You know when a path is complete, and whether every node or only leaves are answers.

**Key piece**

- [ ] The next choice uses the right source: `start`, `used`, cut points, or neighbors.
- [ ] Pruning happens as early as possible, with `break` when later choices are only worse.
- [ ] With duplicate input, the input is sorted and equal siblings are skipped.

**Picture**

- [ ] You can draw the top of the decision tree.

**Template**

- [ ] Every change before the recursive call is undone after it.

**Result check**

- [ ] Recording copies the path.

## Part 8: Self-test

<details>
<summary>1. Why does passing <code>i + 1</code> as the next start avoid repeated subsets?</summary>

It forces elements to be added in increasing index order, so each set can only be built one way.
</details>

<details>
<summary>2. How do permutations differ from combinations in the template?</summary>

Any unused element can come next, so they track a `used` array instead of a start index.
</details>

<details>
<summary>3. When can you <code>break</code> instead of <code>continue</code> while pruning?</summary>

When the choices are sorted so that once one is too big, every later one is too.
</details>

<details>
<summary>4. How do you avoid duplicate answers when the input has repeated values?</summary>

Sort, then skip a value equal to the previous one at the same level: the first copy already explored that branch.
</details>

<details>
<summary>5. What breaks if you forget to unchoose?</summary>

The leftover choice stays in the path for every later branch, so they explore and record wrong answers.
</details>

<details>
<summary>6. Count the subsets of the numbers 1 to 30 that sum to 50. Backtracking?</summary>

It would list 2³⁰ subsets one at a time. Only the count is asked, and subsets with the same running sum have the same future, so knapsack DP counts them in O(n × target).
</details>

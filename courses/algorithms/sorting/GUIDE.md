# Sorting

Sorting is the first step of more problems than any other technique, and it has no single template: `sort` does the work. What a problem needs is the right order, written correctly, or a way to beat O(n log n) when the values allow it. This page holds those facts, each with a tiny example. The worked examples at the end show how they combine. Proving that an order is the right one belongs to [greedy](../greedy/GUIDE.md); sorting by start or by end belongs to [intervals](../intervals/GUIDE.md).

## Writing the order

#### A comparator answers "must a come before b?"

`sort(v.begin(), v.end(), cmp)` calls `cmp(a, b)`, which returns true when a must come first. It must return false when a and b are equal, and it must be consistent: if a comes before b and b before c, then a comes before c. Write `<`, never `<=`. A comparator that says yes for equal items can make `sort` read past the end of the array.

#### Several keys: compare the first, then break ties with the next

```cpp
// by frequency, smallest first; equal frequencies by value, largest first
sort(v.begin(), v.end(), [&](int a, int b) {
    if (freq[a] != freq[b]) return freq[a] < freq[b];
    return a > b;
});
```

A tuple does the same in one line, since tuples compare key by key: `return make_tuple(freq[a], -a) < make_tuple(freq[b], -b);`. Negating a key flips its direction.

#### Sort positions, not values, when positions matter

To sort while remembering where each value came from, sort the indices by their values:

```cpp
vector<int> order(int n, vector<int>& vals) {
    vector<int> idx(n);
    iota(idx.begin(), idx.end(), 0);
    sort(idx.begin(), idx.end(), [&](int i, int j) { return vals[i] < vals[j]; });
    return idx;                                      // idx[0] is the position of the smallest value
}
```

The same works with pairs, `{value, index}`, which sort by value and then by index.

#### An order given as data: rank each item

When the problem supplies the order, like a string `"cba"` that says c comes first, build a map from each item to its position in that order, and sort by the position. Items missing from the order need a rank too: put them after everything, or wherever the problem says.

```
order "cba":   c → 0,  b → 1,  a → 2
"abcd" sorted by rank, with d last: c b a d
```

#### Stable sorting keeps ties in their original order

`sort` may reorder equal items. `stable_sort` keeps them as they were. Use it when equal keys must keep their input order, or when sorting by one key after another: sort by the less important key first, then stable-sort by the more important one.

```
by first letter, stable:  "bat" "ant" "bee" "art"  →  "ant" "art" "bat" "bee"
```

`ant` stays before `art`, and `bat` before `bee`, as in the input.

## Beating O(n log n)

#### Sorting by comparing costs O(n log n)

Any sort that only compares items needs about n log n comparisons in the worst case. The sorts below are faster because they never compare: they use the values as positions.

#### Counting sort: small values, counted

When values lie in a small range `[0, K)`, count each value, then write the values back in order. O(n + K) time and O(K) space.

```
values: 3 1 2 3 0      K = 4
counts: 1 1 1 2
output: 0 1 2 3 3
```

```cpp
vector<int> countingSort(vector<int>& a, int K) {
    vector<int> cnt(K, 0), out;
    for (int x : a) cnt[x]++;
    for (int v = 0; v < K; v++)
        for (int c = 0; c < cnt[v]; c++) out.push_back(v);
    return out;
}
```

The counts are often the answer by themselves, without writing anything back: how many values are below x, or the k-th smallest.

#### Buckets by count

How often a value appears is between 1 and n. So `bucket[c]` can list the values that appear exactly c times, and reading the buckets from n down gives the values from most to least frequent: O(n), with no sorting at all.

```
values: 4 4 1 4 2 2
bucket 3: 4      bucket 2: 2      bucket 1: 1
most frequent first: 4 2 1
```

#### Buckets by range: the widest gap without sorting

n values lie between lo and hi. Sorted, they leave n − 1 gaps that add up to `hi − lo`, so the widest gap is at least `(hi − lo) / (n − 1)`. Make buckets about that wide. The widest gap can't fit inside one bucket, so it's always between the largest value of one non-empty bucket and the smallest value of the next. Each bucket only has to remember its smallest and largest value: O(n).

```
values: 1 10 5 3      lo = 1, hi = 10, width = ⌈9 / 3⌉ = 3
bucket [1, 4): 1 3     bucket [4, 7): 5     bucket [7, 10): empty     bucket [10, 13): 10
gaps between buckets: 5 − 3 = 2,  10 − 5 = 5
```

The widest gap is 5. Sorted, the values are `1 3 5 10`, with gaps 2, 2, and 5.

## After sorting

#### Sort, then sweep

Sorting puts related values next to each other, and many questions become one pass over neighbors:

| After sorting | One pass finds |
| --- | --- |
| equal values are adjacent | duplicates, groups, and counts of each |
| the closest pair is adjacent | the smallest difference |
| values above a threshold are a suffix | how many are at least x, by binary search |
| the largest values are at the end | the best few, checked from the end |

#### The k-th smallest without sorting everything

`nth_element(v.begin(), v.begin() + k, v.end())` puts the value that belongs at index k there, with smaller values before it and larger ones after, in O(n) on average. `partial_sort` sorts only the first k values, in O(n log k).

## Recognizing it

| What you see in the problem | Fact |
| --- | --- |
| "sort by ___, then by ___" | several keys, or a tuple |
| The output needs the original positions | sort indices |
| The order is given as a string or list | rank each item |
| Equal items must keep their input order | `stable_sort` |
| Values in a small range, like ages or letters | counting sort |
| Order by how often things appear | buckets by count |
| Linear time is required, and values are large | buckets by range |
| Neighbors in sorted order answer the question | sort, then sweep |

## Worked examples

| Example | Facts used |
| --- | --- |
| A. Sort Array by Increasing Frequency | Several keys |
| B. Relative Sort Array | An order given as data, with counting sort |
| C. Minimum Absolute Difference | Sort, then sweep |

### Example A: Sort Array by Increasing Frequency

[LeetCode 1636](https://leetcode.com/problems/sort-array-by-increasing-frequency/). Sort by how often each value appears, least frequent first. Values that appear equally often go largest first.
`nums = {2, 3, 1, 3, 2}`

Count first: 2 and 3 appear twice, and 1 once. The first key is the count, smallest first; the second is the value, largest first. The answer is `{1, 3, 3, 2, 2}`.

```cpp
vector<int> frequencySort(vector<int>& nums) {
    unordered_map<int, int> freq;
    for (int x : nums) freq[x]++;
    sort(nums.begin(), nums.end(), [&](int a, int b) {
        if (freq[a] != freq[b]) return freq[a] < freq[b];
        return a > b;
    });
    return nums;
}
```

### Example B: Relative Sort Array

[LeetCode 1122](https://leetcode.com/problems/relative-sort-array/). Sort `arr1` so its values follow the order of `arr2`, whose values are distinct. Values not in `arr2` go at the end, in increasing order. Values are at most 1,000.
`arr1 = {2, 3, 1, 3, 2, 4, 6, 7, 9, 2, 19}`, `arr2 = {2, 1, 4, 3, 9, 6}`

The values are small, so count them. Write out each value of `arr2` as many times as it was counted, zeroing its count; then write the leftover counts in increasing order. The answer is `{2, 2, 2, 1, 4, 3, 3, 9, 6, 7, 19}`.

```cpp
vector<int> relativeSortArray(vector<int>& arr1, vector<int>& arr2) {
    vector<int> cnt(1001, 0), out;
    for (int x : arr1) cnt[x]++;
    for (int x : arr2) {
        out.insert(out.end(), cnt[x], x);
        cnt[x] = 0;
    }
    for (int v = 0; v <= 1000; v++) out.insert(out.end(), cnt[v], v);
    return out;
}
```

O(n + 1,000), with no comparisons.

### Example C: Minimum Absolute Difference

[LeetCode 1200](https://leetcode.com/problems/minimum-absolute-difference/). The values are distinct. Return every pair with the smallest difference, each pair in increasing order, the list sorted.
`arr = {4, 2, 1, 3}`

After sorting, the closest pair is always adjacent, so only n − 1 neighbor pairs matter. Sorted: `1 2 3 4`; every neighbor differs by 1, so the answer is `{{1, 2}, {2, 3}, {3, 4}}`.

```cpp
vector<vector<int>> minimumAbsDifference(vector<int>& arr) {
    sort(arr.begin(), arr.end());
    int best = INT_MAX;
    for (int i = 0; i + 1 < (int)arr.size(); i++) best = min(best, arr[i + 1] - arr[i]);
    vector<vector<int>> out;
    for (int i = 0; i + 1 < (int)arr.size(); i++)
        if (arr[i + 1] - arr[i] == best) out.push_back({arr[i], arr[i + 1]});
    return out;
}
```

## Self-test

<details>
<summary>1. Why must a comparator return false for equal items?</summary>

`sort` relies on "a before b" and "b before a" never both being true. With `<=`, equal items say yes both ways, and `sort` can misbehave or read past the end.
</details>

<details>
<summary>2. How do you sort while keeping each value's original position?</summary>

Sort the indices by their values, or sort `{value, index}` pairs.
</details>

<details>
<summary>3. When does stable_sort matter?</summary>

When equal keys must keep their input order, or when sorting by a second key after a first.
</details>

<details>
<summary>4. How can counting sort beat O(n log n)?</summary>

It never compares items. It uses each value as an index into the counts, which only works when the values lie in a small range.
</details>

<details>
<summary>5. Why can values be bucketed by how often they appear?</summary>

A count is between 1 and n, so there are only n buckets, and reading them from the top gives the most frequent values first.
</details>

<details>
<summary>6. Why is the widest gap never inside a bucket, with buckets of width (hi − lo) / (n − 1)?</summary>

The n − 1 gaps add up to hi − lo, so the widest is at least their average, the bucket width. A gap inside a bucket is smaller than the width.
</details>

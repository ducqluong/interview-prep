# Data Structures and Algorithms

Every category is one template with one key piece. Its `GUIDE.md` teaches the method, and its `PRACTICE.md` lists problems in the order they add new ideas, with ★ marking the core path of 150 problems. Parent folders group categories that share the routine's first step, and their `README.md` says how to choose between them. [How the categories are built](AGENTS.md).


## Categories

| Category | Guide |
| --- | --- |
| [Backtracking](backtracking/PRACTICE.md) | [guide](backtracking/GUIDE.md) |
| [Binary search](binary-search/PRACTICE.md) | [guide](binary-search/GUIDE.md) |
| [Bits](bits/PRACTICE.md) (toolkit) | [guide](bits/GUIDE.md) |
| [Cyclic sort](cyclic-sort/PRACTICE.md) | [guide](cyclic-sort/GUIDE.md) |
| [Divide and conquer](divide-and-conquer/PRACTICE.md) | [guide](divide-and-conquer/GUIDE.md) |
| [DP](dynamic-programming/README.md): [bitmask](dynamic-programming/bitmask/PRACTICE.md) | [guide](dynamic-programming/bitmask/GUIDE.md) |
| [DP](dynamic-programming/README.md): [grid](dynamic-programming/grid/PRACTICE.md) | [guide](dynamic-programming/grid/GUIDE.md) |
| [DP](dynamic-programming/README.md): [interval](dynamic-programming/interval/PRACTICE.md) | [guide](dynamic-programming/interval/GUIDE.md) |
| [DP](dynamic-programming/README.md): [knapsack](dynamic-programming/knapsack/PRACTICE.md) | [guide](dynamic-programming/knapsack/GUIDE.md) |
| [DP](dynamic-programming/README.md): [linear](dynamic-programming/linear/PRACTICE.md) | [guide](dynamic-programming/linear/GUIDE.md) |
| [DP](dynamic-programming/README.md): [state machine](dynamic-programming/state-machine/PRACTICE.md) | [guide](dynamic-programming/state-machine/GUIDE.md) |
| [DP](dynamic-programming/README.md): [two sequences](dynamic-programming/two-sequences/PRACTICE.md) | [guide](dynamic-programming/two-sequences/GUIDE.md) |
| [Graphs](graphs/README.md): [BFS](graphs/bfs/PRACTICE.md) | [guide](graphs/bfs/GUIDE.md) |
| [Graphs](graphs/README.md): [DFS](graphs/dfs/PRACTICE.md) | [guide](graphs/dfs/GUIDE.md) |
| [Graphs](graphs/README.md): [Euler path](graphs/euler-path/PRACTICE.md) (optional) | [guide](graphs/euler-path/GUIDE.md) |
| [Graphs](graphs/README.md): [shortest paths](graphs/shortest-paths/PRACTICE.md) | [guide](graphs/shortest-paths/GUIDE.md) |
| [Graphs](graphs/README.md): [topological sort](graphs/topological-sort/PRACTICE.md) | [guide](graphs/topological-sort/GUIDE.md) |
| [Graphs](graphs/README.md): [union-find](graphs/union-find/PRACTICE.md) | [guide](graphs/union-find/GUIDE.md) |
| [Greedy](greedy/PRACTICE.md) | [guide](greedy/GUIDE.md) |
| [Hashing](hashing/PRACTICE.md) | [guide](hashing/GUIDE.md) |
| [Heaps](heaps/README.md): [top k](heaps/top-k/PRACTICE.md) | [guide](heaps/top-k/GUIDE.md) |
| [Heaps](heaps/README.md): [two heaps](heaps/two-heaps/PRACTICE.md) | [guide](heaps/two-heaps/GUIDE.md) |
| [Intervals](intervals/PRACTICE.md) | [guide](intervals/GUIDE.md) |
| [Linked lists](linked-lists/README.md): [fast and slow](linked-lists/fast-slow/PRACTICE.md) | [guide](linked-lists/fast-slow/GUIDE.md) |
| [Linked lists](linked-lists/README.md): [rewiring](linked-lists/rewiring/PRACTICE.md) | [guide](linked-lists/rewiring/GUIDE.md) |
| [Math](math/PRACTICE.md) (toolkit) | [guide](math/GUIDE.md) |
| [Matrix](matrix/PRACTICE.md) (toolkit) | [guide](matrix/GUIDE.md) |
| [Prefix sums](prefix-sums/PRACTICE.md) | [guide](prefix-sums/GUIDE.md) |
| [Range queries](range-queries/PRACTICE.md) (optional) | [guide](range-queries/GUIDE.md) |
| [Sliding window](sliding-window/PRACTICE.md) | [guide](sliding-window/GUIDE.md) |
| [Sorting](sorting/PRACTICE.md) (toolkit) | [guide](sorting/GUIDE.md) |
| [Stack](stack/README.md): [matching](stack/matching/PRACTICE.md) | [guide](stack/matching/GUIDE.md) |
| [Stack](stack/README.md): [monotonic](stack/monotonic/PRACTICE.md) | [guide](stack/monotonic/GUIDE.md) |
| [Trees](trees/README.md): [level order](trees/level-order/PRACTICE.md) | [guide](trees/level-order/GUIDE.md) |
| [Trees](trees/README.md): [recursion](trees/recursion/PRACTICE.md) | [guide](trees/recursion/GUIDE.md) |
| [Trie](trie/PRACTICE.md) | [guide](trie/GUIDE.md) |
| [Two pointers](two-pointers/README.md): [opposite ends](two-pointers/opposite-ends/PRACTICE.md) | [guide](two-pointers/opposite-ends/GUIDE.md) |
| [Two pointers](two-pointers/README.md): [read/write](two-pointers/read-write/PRACTICE.md) | [guide](two-pointers/read-write/GUIDE.md) |

## Which category is it?

Run these checks in order before coding, then write "Category: \_\_\_, because \_\_\_," naming the signal.

### 1. Constraints set the expected time

| n up to | Expected time | Likely categories |
| --- | --- | --- |
| ~20 | O(2^n) or O(n!) | Backtracking, DP: bitmask |
| ~500 | O(n³) | DP: interval |
| ~5,000 | O(n²) | DP, two pointers inside a loop |
| ~10^5 to 10^6 | O(n log n) or O(n) | Hashing, prefix sums, two pointers, sliding window, binary search, stack, heaps, greedy |
| ~10^9 or more | O(log n) | Binary search, math |

### 2. Signals

| What you see in the problem | Category |
| --- | --- |
| Find a complement, count, group, or check membership | Hashing |
| A sum or count over a range of the array, or many range queries | Prefix sums |
| A sorted array and a pair or triple with some property; compare both ends | Two pointers: opposite ends |
| Remove, filter, dedupe, or merge in one forward pass | Two pointers: read/write |
| The longest, shortest, or number of contiguous subarrays or substrings with a condition | Sliding window |
| Sorted data, or "the smallest or largest x that works" over a big range | Binary search |
| Brackets, nesting, undo, or evaluating an expression | Stack: matching |
| The next or previous greater or smaller element, spans, or a window's max | Stack: monotonic |
| Reverse, reorder, merge, or splice a linked list | Linked lists: rewiring |
| The middle, a cycle, or the k-th from the end; values that point to other values | Linked lists: fast and slow |
| Values in 1..n, and a missing or duplicate number with O(1) extra space | Cyclic sort |
| Intervals to merge, insert, or schedule | Intervals |
| A locally best choice you can prove is safe | Greedy |
| The k largest, smallest, or most frequent; merging k sorted inputs | Heaps: top k |
| A running median, or two pools of candidates | Heaps: two heaps |
| An answer built from subtrees or passed down the tree; a BST | Trees: recursion |
| A per-level answer in a tree | Trees: level order |
| Prefix lookups over many words | Trie |
| Every combination, permutation, subset, or arrangement | Backtracking |
| Count pairs i < j with a condition across the whole array | Divide and conquer |
| The fewest steps in an unweighted grid or graph | Graphs: BFS |
| Connected regions, flood fill, reachability, or copying a graph | Graphs: DFS |
| Prerequisites, dependencies, or ordering rules | Graphs: topological sort |
| Groups that merge over time, or a redundant edge | Graphs: union-find |
| The cheapest or fastest path with weights | Graphs: shortest paths |
| Use every edge exactly once | Graphs: Euler path |
| Count ways, min cost, or max value with overlapping choices along a line | DP: linear |
| Pick items under a capacity, or reach a target sum | DP: knapsack |
| Compare or align two strings | DP: two sequences |
| Paths or squares in a grid, moving right or down | DP: grid |
| An answer over a substring built from smaller ranges; palindromes; two-player games | DP: interval |
| A few modes per step, like holding or not, or a cooldown | DP: state machine |
| Assign or choose among about 20 items, where the set already used matters | DP: bitmask |
| Range sums or counts while the array keeps changing | Range queries |
| Design a class with fast operations | Several categories: see [designing a class](#designing-a-class) |
| Digits, overflow, numbers stored as strings, gcd, primes, or a huge exponent | Math (toolkit) |
| Single bits, XOR, or counting 1s | Bits (toolkit) |
| Walk, rotate, or mark a matrix in place | Matrix (toolkit) |
| Order by several keys or a given order, or values in a small range | Sorting (toolkit) |

### 3. When two categories both fit

| Looks like either | Deciding question |
| --- | --- |
| Hashing vs prefix sums | Do you need a range of the array? Prefix sums |
| Two pointers vs sliding window | Pairs from both ends, or one contiguous range? Pairs: opposite ends. Range: sliding window |
| Sliding window vs stack: monotonic | Do you need the window's max or min? Monotonic deque |
| Graphs: BFS vs DFS | Do you need the fewest steps? BFS. Otherwise either works |
| Graphs: DFS vs union-find | Do edges arrive over time, or are there many "same group?" checks? Union-find |
| Intervals vs heaps | How many overlap at once? A sweep, or a heap of end times |
| Backtracking vs DP | Every solution, or a count or best value where choices overlap? Every solution: backtracking |
| Prefix sums vs range queries | Does the array change between queries? Range queries |
| Greedy vs DP | Can you prove the first choice is safe? Greedy. If a counterexample breaks it: DP |

### 4. If nothing fits, find the waste in the brute force

Every template removes one kind of waste from the brute force. Write the brute force, find what it does again and again, and look it up here.

| The brute force keeps… | Try |
| --- | --- |
| searching the earlier elements for a partner | Hashing |
| checking all pairs, when sorted order rules many out | Two pointers: opposite ends |
| adding up ranges again | Prefix sums |
| rescanning the overlap of neighboring windows | Sliding window |
| testing every candidate, when the answers flip once | Binary search |
| scanning ahead from each element for the next larger or smaller | Stack: monotonic |
| finding the k best again after every new value | Heaps: top k |
| comparing every pair of intervals | Intervals: sort, then sweep |
| comparing a query with every word | Trie |
| searching the graph again for each "connected?" question | Graphs: union-find |
| trying every path to find the shortest | Graphs: BFS, or shortest paths when steps cost different amounts |
| building every candidate in full before checking it | Backtracking, pruning at the first broken rule |
| solving the same smaller question again | DP |
| trying every order, when only the set used matters | DP: bitmask |
| comparing values to sort them, when they fit in a small range | Sorting: counting |

After solving, check the guess. When it was wrong, note which signal you missed.

### 5. When it takes two templates

Harder problems often nest one template inside another. The outer one decides the shape; the inner one answers a question the outer one asks at every step. Name that inner question first. If it costs O(n) and the outer loop asks it n times, that's the waste the inner template removes.

| Outer | Inner | The inner one answers | Shown in |
| --- | --- | --- | --- |
| Binary search on the answer | a greedy pass | does x work? | binary search, Koko Eating Bananas |
| Linear DP | binary search over sorted items | which earlier item is the latest that fits? | DP: linear |
| BFS | a bitmask in the state | which nodes are visited so far? | DP: bitmask, Shortest Path Visiting All Nodes |
| A sweep over events | a multiset, or a heap with lazy removal | what's the largest active value? | intervals |
| Topological sort | DP along the order | what's the best value passed forward so far? | topological sort, Loud and Rich |
| Sort | two pointers | which pairs in sorted order work? | two pointers, Valid Triangle Number |
| Prefix sums | a hash map | how many earlier sums match? | prefix sums, Subarray Sums Divisible by K |
| Backtracking on a grid | a trie | is the path still a prefix of some word? | trie |
| Linear DP | an interval table | is s[l..r] a palindrome? | DP: interval, Palindrome Partitioning II |
| Union-find | edges sorted by cost | is this the cheapest edge left? | union-find, Kruskal |

## Designing a class

"Design a class" problems, like LRU Cache, aren't a category of their own. Each operation points to a category, and the work is combining them:

1. List every operation and the speed it needs.
2. For each operation, name the category that gives that speed:

   | The operation needs | Use |
   | --- | --- |
   | Find by key in O(1) | Hashing |
   | Keep or change an order, like most recent first | Linked lists: rewiring |
   | The current min of a stack | Stack: matching |
   | Undo and redo | Stack: matching |
   | The k best, or merging sorted feeds | Heaps: top k |
   | A value as of an earlier time | Binary search |

3. Keep the structures in sync: every operation updates all of them, so they never disagree.

The design problems on the practice lists, and the categories their operations use:

| Problem | Categories |
| --- | --- |
| LRU Cache | Hashing, linked lists: rewiring |
| Min Stack | Stack: matching |
| Design Browser History | Stack: matching |
| Insert Delete GetRandom O(1) | Hashing |
| Design HashMap | Hashing |
| Time Based Key-Value Store | Hashing, binary search |
| Kth Largest Element in a Stream | Heaps: top k |
| Design Twitter | Hashing, heaps: top k |
| Find Median from Data Stream | Heaps: two heaps |
| My Calendar I | Intervals |
| Online Stock Span | Stack: monotonic |
| Implement Trie (Prefix Tree) | Trie |
| Design Add and Search Words Data Structure | Trie, backtracking |
| Map Sum Pairs | Trie |
| Serialize and Deserialize Binary Tree | Trees: recursion |
| Range Sum Query - Mutable | Range queries |

> To do \_\_\_ fast I keep \_\_\_, and the structures stay in sync because \_\_\_.

## Review and assessment

Assess independent modeling, a justified algorithm, correctness, time and space costs, a complete C++ implementation, and relevant tests. Familiarity with a title or remembered code isn't evidence of transfer. Timing goals are study heuristics, not employer cutoffs.

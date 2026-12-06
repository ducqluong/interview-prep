# Dynamic Programming

Every DP problem runs the same method: define the state, write the transition, set the base cases, and fill in an order where everything a cell needs is already done. The subfolders differ only in the shape of the state:

| Subfolder | State | Choose it when |
| --- | --- | --- |
| [Linear](linear/PRACTICE.md) | `dp[i]`: the best or count for the first i elements, or ending at i | choices along a line |
| [Knapsack](knapsack/PRACTICE.md) | `dp[i][capacity]`, usually reduced to `dp[capacity]` | picking items under a capacity, or reaching a target sum |
| [Two sequences](two-sequences/PRACTICE.md) | `dp[i][j]`: a prefix of one string against a prefix of the other | comparing or aligning two strings |
| [Grid](grid/PRACTICE.md) | `dp[r][c]` | paths or squares in a grid |
| [Interval](interval/PRACTICE.md) | `dp[l][r]`: the answer for the range from l to r | substrings built from smaller ranges, palindromes, two-player games |
| [State machine](state-machine/PRACTICE.md) | `dp[i][mode]` | a few modes per step, like holding or not |
| [Bitmask](bitmask/PRACTICE.md) | `dp[mask]`: the set of items used so far, as bits | choosing or assigning among about 20 items |

The fill loop is the easy part, and it's nearly the same everywhere: a loop in an order where every cell's sources are done. The state is where all the work is, so the routine is less mechanical here than in most categories. The state is everything that decides what happens next. Two situations that allow exactly the same future are the same state. If they allow different futures, the state is missing a fact, like the last item used, a budget left, or whether you're holding something. Add that fact as another index, and the table grows by its number of values.

Use bottom-up tables.

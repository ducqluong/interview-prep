# Matrix

Matrix problems have no single template. They come down to index arithmetic: where a cell's neighbors, diagonal, or rotated position are. This page holds those facts, each with a tiny example. The worked examples at the end show how they combine. A grid treated as a graph, with regions or shortest paths, belongs to [graphs](../graphs/README.md); paths that only move right and down belong to [DP: grid](../dynamic-programming/grid/GUIDE.md); range sums over a grid belong to [prefix sums](../prefix-sums/GUIDE.md).

## Indexing

#### Rows first, then columns

`g[r][c]` is row r, column c. `R = g.size()` is the number of rows and `C = g[0].size()` the number of columns. Name them once at the top; mixing up R and C only shows up on a non-square input, so test with one.

#### One bounds check, used everywhere

```cpp
bool inside(int r, int c, int R, int C) {
    return r >= 0 && r < R && c >= 0 && c < C;
}
```

#### Neighbors from direction arrays

```cpp
int dr[4] = {-1, 1, 0, 0}, dc[4] = {0, 0, -1, 1};                    // up, down, left, right
int dr8[8] = {-1, -1, -1, 0, 0, 1, 1, 1}, dc8[8] = {-1, 0, 1, -1, 1, -1, 0, 1};
```

Loop `d` from 0 to 3, or 0 to 7, and check `inside(r + dr[d], c + dc[d])`.

#### A cell as one number

Row by row, cell (r, c) is number `id = r * C + c`. Back again: `r = id / C`, `c = id % C`. This lets a matrix be treated as one long array: sorted searching, union-find, or reshaping (Example A).

```
R = 2, C = 3
ids:  0 1 2
      3 4 5        id 4 is row 4 / 3 = 1, column 4 % 3 = 1
```

## Diagonals

#### r − c is the same along a diagonal; r + c along an anti-diagonal

```
r − c:          r + c:
 0 -1 -2         0  1  2
 1  0 -1         1  2  3
 2  1  0         2  3  4
```

A diagonal runs down-right, and an anti-diagonal runs down-left. Use `r − c` or `r + c` as the key in a map to group a diagonal's cells (Example B). As an array index, `r − c + C − 1` runs from 0 to `R + C − 2`; there are `R + C − 1` of each.

#### The main diagonal and the other one

In an n × n matrix, the main diagonal is `r == c`, and the other diagonal is `r + c == n − 1`. When n is odd, they share the center cell.

## Moving cells around

#### Transpose: swap across the main diagonal

The transpose turns row r into column r: `t[c][r] = g[r][c]`, giving a C × R result. In place, for a square matrix, swap `g[r][c]` with `g[c][r]` only for `c > r`. Swapping every pair would swap each one twice and undo it.

#### Rotate by transposing, then reversing

| Turn | Steps | In one formula, for a new C × R matrix |
| --- | --- | --- |
| 90° clockwise | transpose, then reverse each row | `t[c][R − 1 − r] = g[r][c]` |
| 90° counterclockwise | transpose, then reverse the order of the rows | `t[C − 1 − c][r] = g[r][c]` |
| 180° | reverse the order of the rows, then reverse each row | `t[R − 1 − r][C − 1 − c] = g[r][c]` |

```
1 2 3      transpose     1 4 7      reverse rows     7 4 1
4 5 6     ──────────>    2 5 8     ─────────────>    8 5 2
7 8 9                    3 6 9                       9 6 3
```

Check any rotation on the corner: after a clockwise turn, the top-left corner is at the top-right.

#### Flip in place with two pointers

Reversing a row, or the order of the rows, is a swap from both ends, moving inward: `reverse(g[r].begin(), g[r].end())`, and `reverse(g.begin(), g.end())`.

## Walking

#### Layers: four boundaries that close in

To walk the outside of a matrix and then each ring inside it, keep four boundaries: `top`, `bottom`, `left`, `right`. Walking one side uses up that row or column, so move its boundary inward. After each side, check that the boundaries haven't crossed; a matrix that isn't square runs out in one direction first.

```
4 × 3: top = 0, bottom = 3, left = 0, right = 2

after the top row:        top = 1
after the right column:   right = 1
after the bottom row:     bottom = 2
after the left column:    left = 1
next ring: rows 1 to 2, column 1 only
```

#### A walk that bounces between two edges

Keep a direction, +1 or −1. Step, and flip the direction when you reach either end. Rows of a zigzag and diagonals that alternate up and down both work this way.

## Changing a matrix in place

#### Every cell at once: keep the old value readable

When every cell's new value depends on its neighbors' old values, writing new values as you go corrupts the cells not yet updated. Either copy the matrix first, or store both values in one cell: keep the old state in bit 0 and write the new state into bit 1, `g[r][c] |= next << 1`. Neighbors read only bit 0 with `& 1`. When every cell is done, shift each cell right by 1.

#### Borrow a row and a column as storage

To mark whole rows and columns without extra arrays, use the first row and the first column as the marks: `g[0][c]` marks column c, and `g[r][0]` marks row r. Those marks overwrite real values, so first record, in two booleans, whether the first row and first column need the change themselves.

## Recognizing it

| What you see in the problem | Fact |
| --- | --- |
| Rotate, flip, or transpose | transpose plus a reverse |
| Diagonals, or "constant along each diagonal" | `r − c` or `r + c` |
| Spiral order, or a ring at a time | four boundaries |
| A matrix as one sorted list, or reshaped | `id = r * C + c` |
| Update all cells from their neighbors at once | keep the old value readable |
| O(1) extra space to mark rows and columns | borrow the first row and column |

## Worked examples

| Example | Facts used |
| --- | --- |
| A. Reshape the Matrix | A cell as one number |
| B. Sort the Matrix Diagonally | `r − c` groups a diagonal |
| C. Rotating the Box | A row at a time, then a clockwise turn |

### Example A: Reshape the Matrix

[LeetCode 566](https://leetcode.com/problems/reshape-the-matrix/). Reshape an R × C matrix into r × c, reading cells row by row. If the sizes don't match, return the original.

Cell (i, j) of the original is number `i * C + j`. That same number lands at row `id / c`, column `id % c` of the new matrix. For `{{1, 2}, {3, 4}}` into 1 × 4, ids 0 to 3 all land in row 0: `{{1, 2, 3, 4}}`.

```cpp
vector<vector<int>> matrixReshape(vector<vector<int>>& mat, int r, int c) {
    int R = mat.size(), C = mat[0].size();
    if (R * C != r * c) return mat;
    vector<vector<int>> out(r, vector<int>(c));
    for (int i = 0; i < R; i++)
        for (int j = 0; j < C; j++) {
            int id = i * C + j;
            out[id / c][id % c] = mat[i][j];
        }
    return out;
}
```

### Example B: Sort the Matrix Diagonally

[LeetCode 1329](https://leetcode.com/problems/sort-the-matrix-diagonally/). Sort each down-right diagonal in increasing order.
`mat = {{3, 3, 1, 1}, {2, 2, 1, 2}, {1, 1, 1, 2}}`

Group values by `r − c`, sort each group, and write them back in the same row order.

| r − c | values, top to bottom | sorted |
| --- | --- | --- |
| −3 | 1 | 1 |
| −2 | 1, 2 | 1, 2 |
| −1 | 3, 1, 2 | 1, 2, 3 |
| 0 | 3, 2, 1 | 1, 2, 3 |
| 1 | 2, 1 | 1, 2 |
| 2 | 1 | 1 |

The result is `{{1, 1, 1, 1}, {1, 2, 2, 2}, {1, 2, 3, 3}}`.

```cpp
vector<vector<int>> diagonalSort(vector<vector<int>>& mat) {
    int R = mat.size(), C = mat[0].size();
    vector<vector<int>> diag(R + C - 1);
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++) diag[r - c + C - 1].push_back(mat[r][c]);
    for (auto& d : diag) sort(d.rbegin(), d.rend());       // largest first, so pop_back gives the smallest
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++) {
            auto& d = diag[r - c + C - 1];
            mat[r][c] = d.back();
            d.pop_back();
        }
    return mat;
}
```

### Example C: Rotating the Box

[LeetCode 1861](https://leetcode.com/problems/rotating-the-box/). Each cell is a stone `'#'`, an obstacle `'*'`, or empty `'.'`. Rotate the box 90° clockwise; stones then fall down until they hit an obstacle, another stone, or the bottom.

Falling after a clockwise turn is falling to the right before it. So first slide the stones in each row to the right, stopping at obstacles, then rotate. In each row, walk from the right, keeping `empty`, the rightmost spot a stone can fall into.

```
before:          after sliding:     rotated:
# . * .          . # * .            # .
# # * .          # # * .            # #
                                    * *
                                    . .
```

```cpp
vector<vector<char>> rotateTheBox(vector<vector<char>>& box) {
    int R = box.size(), C = box[0].size();
    for (int r = 0; r < R; r++) {
        int empty = C - 1;
        for (int c = C - 1; c >= 0; c--) {
            if (box[r][c] == '*') empty = c - 1;
            else if (box[r][c] == '#') { box[r][c] = '.'; box[r][empty] = '#'; empty--; }
        }
    }
    vector<vector<char>> out(C, vector<char>(R));
    for (int r = 0; r < R; r++)
        for (int c = 0; c < C; c++) out[c][R - 1 - r] = box[r][c];
    return out;
}
```

The result has C rows and R columns. Clearing a stone before placing it handles a stone that's already in place, where `empty == c`.

## Self-test

<details>
<summary>1. Which cells share a down-right diagonal with (2, 3)?</summary>

Every cell with r − c = −1: (0, 1), (1, 2), (3, 4), and so on.
</details>

<details>
<summary>2. How do you rotate a square matrix 90° clockwise in place?</summary>

Transpose it, then reverse each row.
</details>

<details>
<summary>3. Why swap only for c > r when transposing in place?</summary>

Each pair would otherwise be swapped twice, putting it back where it started.
</details>

<details>
<summary>4. Where does cell number 7 sit in a matrix with 3 columns?</summary>

Row 7 / 3 = 2, column 7 % 3 = 1.
</details>

<details>
<summary>5. Why check the boundaries after each side of a spiral walk?</summary>

A matrix that isn't square runs out of rows or columns partway through a ring. Without the check, the last row or column is walked twice.
</details>

<details>
<summary>6. How can every cell be updated from its neighbors' old values without a copy?</summary>

Store the new value in a spare bit, read only the old bit while updating, and shift once everything is done.
</details>

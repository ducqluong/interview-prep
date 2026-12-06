# Bits

Bit problems have no single template. They come down to a handful of operators and a few identities about what they do. This page holds those facts, each with a tiny example. The worked examples at the end show how they combine. Using an integer's bits as a set of items is its own category: [DP: bitmask](../dynamic-programming/bitmask/GUIDE.md).

## The operators

#### Six operators, shown on 12 and 10

| Operator | Meaning | 12 = 1100, 10 = 1010 |
| --- | --- | --- |
| `a & b` | 1 where both are 1 | 1000 = 8 |
| `a \| b` | 1 where either is 1 | 1110 = 14 |
| `a ^ b` | 1 where they differ | 0110 = 6 |
| `~a` | every bit flipped | ...11110011 |
| `a << k` | shift left: multiply by 2ᵏ | 12 << 1 = 11000 = 24 |
| `a >> k` | shift right: divide by 2ᵏ, rounding down | 12 >> 2 = 11 = 3 |

`x & 1` is the last bit: 1 for odd x. `x >> 1` is x with its last bit dropped.

#### One bit at a time

| Job | Code |
| --- | --- |
| Is bit k set? | `x >> k & 1` |
| Set bit k | `x \| (1 << k)` |
| Clear bit k | `x & ~(1 << k)` |
| Flip bit k | `x ^ (1 << k)` |

Bits are numbered from the right, starting at 0.

#### Write parentheses around comparisons

`==` binds tighter than `&`, so `x & 1 == 0` means `x & (1 == 0)`, which is always 0. Write `(x & 1) == 0`.

## The lowest set bit

#### `x & (x − 1)` clears it, `x & −x` keeps only it

Subtracting 1 turns the lowest 1 into 0 and every 0 below it into 1. ANDing with x then wipes out that tail.

| x | x − 1 | x & (x − 1) | x & −x |
| --- | --- | --- | --- |
| 1100 | 1011 | 1000 | 0100 |
| 1000 | 0111 | 0000 | 1000 |

#### Count set bits by clearing them

Clear the lowest set bit until nothing is left. It loops once per set bit, not once per bit:

```
1101  →  1100  →  1000  →  0000     3 set bits
```

```cpp
int countBits(unsigned x) {
    int count = 0;
    while (x) { x &= x - 1; count++; }
    return count;
}
```

`__builtin_popcount(x)` does the same; `__builtin_popcountll` takes a `long long`.

#### Powers of two have one set bit

`x > 0 && (x & (x - 1)) == 0` is true exactly for 1, 2, 4, 8, and so on.

## XOR

#### Equal values cancel

`a ^ a = 0` and `a ^ 0 = a`, and the order of XORs doesn't matter. So in a long XOR, every value that appears twice cancels, wherever it appears:

```
3 ^ 5 ^ 3  =  (3 ^ 3) ^ 5  =  0 ^ 5  =  5
```

#### XOR is addition without carries

In each column, `a ^ b` is the sum's bit if nothing carries, and `a & b` marks the columns that produce a carry, which belongs one column to the left: `(a & b) << 1`.

```
  0110  (6)
+ 0011  (3)
a ^ b         = 0101
(a & b) << 1  = 0100
```

0101 + 0100 is 5 + 4, still 9.

## Signs and widths

#### Use unsigned for bit work on 32 bits

`1 << 31` overflows a signed `int`; write `1u << 31`. Shifting a negative `int` right copies the sign bit into the top. When a problem treats a number as 32 raw bits, use `uint32_t` or `unsigned`, and the shifts behave as plain moves.

#### A negative number is all its bits flipped, plus one

`−x == ~x + 1`. That's why `x & −x` isolates the lowest set bit: the flip and the + 1 meet exactly there.

## Recognizing it

| What you see in the problem | Fact |
| --- | --- |
| Count the 1s, or check a single bit | clear the lowest set bit, or `x >> k & 1` |
| Every value appears twice except one | equal values cancel under XOR |
| Is it a power of two? | one set bit |
| Arithmetic without `+`, `*`, or `/` | XOR and AND as sum and carry; shifts as × 2 and ÷ 2 |
| Bits that differ between two numbers | `a ^ b` |
| A condition that holds bit by bit | handle each of the 32 bits on its own |

## Worked examples

| Example | Facts used |
| --- | --- |
| A. Hamming Distance | XOR marks differences; count set bits |
| B. Bitwise AND of Numbers Range | Shifts; AND keeps only shared bits |
| C. Minimum Flips to Make a OR b Equal to c | One bit at a time |

### Example A: Hamming Distance

[LeetCode 461](https://leetcode.com/problems/hamming-distance/). Count the bit positions where x and y differ.

`x ^ y` has a 1 exactly where they differ, so count its set bits. For x = 1 = 0001 and y = 4 = 0100, `x ^ y` = 0101: 2.

```cpp
int hammingDistance(int x, int y) {
    return countBits(x ^ y);
}
```

### Example B: Bitwise AND of Numbers Range

[LeetCode 201](https://leetcode.com/problems/bitwise-and-of-numbers-range/). Return the AND of every number from `left` to `right`.

Counting from `left` to `right` flips every bit below the highest bit where the two differ, so all of those become 0. Only the shared prefix of left and right survives. Shift both right until they're equal, then shift the prefix back.

| left | right | shifts |
| --- | --- | --- |
| 101 | 111 | 0 |
| 10 | 11 | 1 |
| 1 | 1 | 2 |

The prefix 1, shifted back by 2, is 100 = 4: the AND of 5, 6, and 7.

```cpp
int rangeBitwiseAnd(int left, int right) {
    int shifts = 0;
    while (left != right) { left >>= 1; right >>= 1; shifts++; }
    return left << shifts;
}
```

O(32), even for a range of 2 billion numbers.

### Example C: Minimum Flips to Make a OR b Equal to c

[LeetCode 1318](https://leetcode.com/problems/minimum-flips-to-make-a-or-b-equal-to-c/). Return the fewest single-bit flips in a and b so that `a | b == c`.

OR works column by column, so each bit is its own small problem. If c's bit is 1, at least one of a's and b's bits must be 1: one flip if both are 0. If c's bit is 0, both must be 0: one flip for each that's 1.

| bit | a | b | c | flips |
| --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 1 | 1 |
| 1 | 1 | 1 | 0 | 2 |
| 2 | 0 | 1 | 1 | 0 |

For a = 2, b = 6, c = 5, the answer is 3.

```cpp
int minFlips(int a, int b, int c) {
    int flips = 0;
    for (int k = 0; k < 31; k++) {
        int x = a >> k & 1, y = b >> k & 1, z = c >> k & 1;
        if (z == 1) flips += (x == 0 && y == 0);
        else flips += x + y;
    }
    return flips;
}
```

## Self-test

<details>
<summary>1. What does x & (x − 1) do?</summary>

It clears the lowest set bit of x.
</details>

<details>
<summary>2. Why does counting bits with x &= x − 1 beat checking all 32 bits?</summary>

It loops once per set bit, which is never more than 32 and often far fewer.
</details>

<details>
<summary>3. What is 7 ^ 9 ^ 7?</summary>

9. The two 7s cancel.
</details>

<details>
<summary>4. Why does x & 1 == 0 give the wrong answer?</summary>

`==` binds tighter than `&`, so it computes `x & (1 == 0)`, which is always 0.
</details>

<details>
<summary>5. What do a ^ b and (a & b) << 1 stand for when adding?</summary>

The sum without carries, and the carries moved into the columns they belong to.
</details>

<details>
<summary>6. Why write 1u << 31 instead of 1 << 31?</summary>

1 shifted into bit 31 of a signed `int` overflows. Unsigned has room for it.
</details>

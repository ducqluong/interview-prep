# Math

Math problems have no single template. They come down to a small set of facts about integers: how big they get, how division rounds, how digits come apart and go back together, and a few classic algorithms. This page holds those facts, each with a tiny example. The worked examples at the end show how they combine.

## Integer size and overflow

#### Know the limits

| Type | Largest value | Roughly |
| --- | --- | --- |
| `int` | 2,147,483,647 = 2³¹ − 1 | 2 × 10⁹ |
| `long long` | 9,223,372,036,854,775,807 = 2⁶³ − 1 | 9 × 10¹⁸ |

The smallest `int` is −2³¹, one further from 0 than the largest. So `-INT_MIN` and `abs(INT_MIN)` overflow. Move the value into a `long long` before negating it.

#### Check before the step that would overflow

When a number is built one digit at a time, `r = r * 10 + d` overflows silently. Check first, while the check itself still fits:

```cpp
bool fitsAfter(int r, int d) {                       // can r * 10 + d stay within int? (r, d >= 0)
    return r <= (INT_MAX - d) / 10;
}
```

For negative numbers, build the value as a positive and apply the sign at the end, or check against `INT_MIN` the same way.

#### Multiply in `long long`

`a * b` with two `int`s is computed as an `int`, even if the result is stored in a `long long`. Write `(long long)a * b`.

## Division and remainder

#### C++ rounds toward zero

| Expression | Result |
| --- | --- |
| `7 / 2` | 3 |
| `-7 / 2` | −3, not −4 |
| `-7 % 2` | −1 |

The remainder takes the sign of the left side. For a remainder in `[0, m)`, write `((a % m) + m) % m`.

#### Rounding up

For positive a and b, `(a + b - 1) / b` is a divided by b, rounded up: `(7 + 2 − 1) / 2 = 4`.

## Digits

#### Take digits off the end, put them on the end

| Step | Code | 472 becomes |
| --- | --- | --- |
| Last digit | `x % 10` | 2 |
| Drop the last digit | `x / 10` | 47 |
| Append digit d | `r * 10 + d` | 4725, for d = 5 |
| A character to a digit | `c - '0'` | `'7'` → 7 |
| A digit to a character | `'0' + d` | 7 → `'7'` |

Taking digits off the end and appending them to a new number reverses it: 472 → 274.

#### Add digit strings from the right, carrying

Line up the last digits and add column by column, moving left. The column's digit is `sum % 10`, and `sum / 10` carries into the next column. Keep going while either number has digits *or* the carry isn't 0.

```
  456
+  77
column sums from the right:  6 + 7 = 13,  5 + 7 + 1 = 13,  4 + 1 = 5
result: 533
```

The digits come out last digit first, so build the result backward and reverse it once at the end.

#### Multiplying digit strings: positions add

Number the digits from the left, `a[i]` and `b[j]`, in numbers of length n and m. The product `a[i] × b[j]` lands in position `i + j + 1` of a result with `n + m` slots, and its carry goes to `i + j`. Going from the right, each product adds into the slot and passes its carry left:

```
123 × 45:  products added from the right into 5 slots
slots after all products:   0 5 5 3 5
result: 5535, with the leading 0 dropped
```

A product of n-digit and m-digit numbers has at most n + m digits. Strip leading zeros, but keep a single `"0"`.

#### Reading a number from text

Read with an index that moves forward: skip what's allowed before the number, read an optional sign, then read digits while they last. The same loop reads every number in an expression.

```cpp
long long readNumber(const string& s, int& i) {      // reads digits starting at s[i]; moves i past them
    long long v = 0;
    while (i < (int)s.size() && isdigit(s[i])) v = v * 10 + (s[i++] - '0');
    return v;
}
```

## Classic algorithms

#### Greatest common divisor: Euclid

`gcd(a, b) = gcd(b, a % b)`, and `gcd(a, 0) = a`. The larger number at least halves every two steps, so it's O(log min(a, b)).

```
a    b
48   18
18   12
12    6
 6    0     gcd = 6
```

`std::gcd` in `<numeric>` does this. The least common multiple is `a / gcd(a, b) * b`, dividing first so the product doesn't overflow. The gcd of a list is the gcd of each value with the gcd of the ones before it.

#### Fast power: square the base, halve the exponent

x¹³ takes 4 squarings and 3 multiplications instead of 12 multiplications. Read the exponent in binary, 13 = 1101. Each step, if the exponent's last bit is 1, multiply the answer by the current base. Then square the base and drop the bit.

| exponent | base | answer |
| --- | --- | --- |
| 1101 | 3 | 1 |
| 110 | 9 | 3 |
| 11 | 81 | 3 |
| 1 | 6561 | 243 |
| 0 | | 1594323 |

```cpp
long long powMod(long long x, long long n, long long m) {
    long long r = 1;
    x %= m;
    while (n > 0) {
        if (n & 1) r = r * x % m;
        x = x * x % m;
        n >>= 1;
    }
    return r;
}
```

O(log n) multiplications. For a negative exponent with doubles, compute `1 / x` to the power `−n`, holding `−n` in a `long long` so `n = INT_MIN` works.

#### Modular arithmetic

When a problem says "return it mod 10⁹ + 7," take the mod after every addition and multiplication, in `long long`: two values below 10⁹ + 7 multiply to under 9.2 × 10¹⁸. After a subtraction, add the mod back: `(a - b + m) % m`. Division doesn't work directly; dividing by b means multiplying by `powMod(b, m - 2, m)`, when m is prime.

#### Primes: the sieve

To find every prime below n, cross out the multiples of each prime, starting from its square, since smaller multiples were already crossed out by smaller primes. Stop when the square passes n.

```
n = 30
2 crosses out 4, 6, 8, ..., 28
3 crosses out 9, 12, 15, ..., 27
5 crosses out 25
6² = 36 > 30: stop
primes: 2 3 5 7 11 13 17 19 23 29
```

O(n log log n). To test one number, try divisors up to its square root: O(√n).

#### Sums and counts

| Fact | Formula |
| --- | --- |
| 1 + 2 + ... + n | n(n + 1) / 2 |
| Pairs among n items | n(n − 1) / 2 |
| Ways to choose k of n | Pascal's triangle: `C[n][k] = C[n − 1][k − 1] + C[n − 1][k]` |

#### Stay away from floating point

Compare fractions by cross-multiplying, `a * d < b * c`, and distances by their squares. When an exact square root is needed, binary search for the largest r with `r * r <= x`.

## Recognizing it

| What you see in the problem | Fact |
| --- | --- |
| Reverse, check, or rebuild a number's digits | digits off the end, onto the end |
| A result that "must fit in 32 bits" | check before the step that would overflow |
| Numbers too large for any type, given as strings | column arithmetic with a carry |
| "Return it mod 10⁹ + 7" | mod after every step, in `long long` |
| A huge exponent | fast power |
| Divisibility, common factors, repeating patterns of lengths | gcd |
| All primes up to n | the sieve |
| Fractions or square roots | integers only: cross-multiply or binary search |

## Worked examples

| Example | Facts used |
| --- | --- |
| A. Count Good Numbers | Counting, fast power, mod |
| B. Excel Sheet Column Title | Digits in a base with no zero |
| C. Fraction to Recurring Decimal | Long division, signs, overflow |

### Example A: Count Good Numbers

[LeetCode 1922](https://leetcode.com/problems/count-good-numbers/). A digit string is good if digits at even indices are even (0, 2, 4, 6, 8) and digits at odd indices are prime (2, 3, 5, 7). Count the good strings of length n, mod 10⁹ + 7. n can be up to 10¹⁵.

There are `(n + 1) / 2` even indices with 5 choices each and `n / 2` odd indices with 4 choices each, so the count is `5^((n + 1) / 2) × 4^(n / 2)`. For n = 4: 5² × 4² = 400. With n up to 10¹⁵, only fast power can compute it.

```cpp
int countGoodNumbers(long long n) {
    const long long MOD = 1e9 + 7;
    return powMod(5, (n + 1) / 2, MOD) * powMod(4, n / 2, MOD) % MOD;
}
```

### Example B: Excel Sheet Column Title

[LeetCode 168](https://leetcode.com/problems/excel-sheet-column-title/). Convert a column number to its title: 1 is A, 26 is Z, 27 is AA, 28 is AB.

This is base 26 with digits 1 to 26 instead of 0 to 25: there's no zero. Subtract 1 before each step to shift the digits to 0 to 25, then take the last digit and drop it as usual.

| k | k − 1 | (k − 1) % 26 | letter | (k − 1) / 26 |
| --- | --- | --- | --- | --- |
| 701 | 700 | 24 | Y | 26 |
| 26 | 25 | 25 | Z | 0 |

701 becomes `ZY`. Without the − 1, 26 would give a remainder of 0 and no letter.

```cpp
string convertToTitle(int k) {
    string s;
    while (k > 0) {
        k--;
        s += char('A' + k % 26);
        k /= 26;
    }
    reverse(s.begin(), s.end());
    return s;
}
```

### Example C: Fraction to Recurring Decimal

[LeetCode 166](https://leetcode.com/problems/fraction-to-recurring-decimal/). Return `numerator / denominator` as a string, with a repeating part in parentheses: 1 / 6 is `"0.1(6)"`.

Do long division. Each step multiplies the remainder by 10 and divides again. The decimals start repeating exactly when a remainder repeats, so remember where each remainder first appeared.

| remainder | × 10 | digit | new remainder |
| --- | --- | --- | --- |
| 1 | 10 | 1 | 4 |
| 4 | 40 | 6 | 4 |

Remainder 4 was seen at the second decimal place, so the `6` repeats: `0.1(6)`. Work with `long long` absolute values, so −2147483648 / −1 doesn't overflow, and add the sign once, only if the result isn't 0.

```cpp
string fractionToDecimal(int numerator, int denominator) {
    long long a = numerator, b = denominator;
    string s;
    if (a != 0 && ((a < 0) != (b < 0))) s += '-';
    a = llabs(a); b = llabs(b);
    s += to_string(a / b);
    long long rem = a % b;
    if (rem == 0) return s;
    s += '.';
    unordered_map<long long, int> seenAt;               // remainder -> index in s
    while (rem != 0) {
        if (seenAt.count(rem)) {
            s.insert(seenAt[rem], "(");
            s += ')';
            break;
        }
        seenAt[rem] = s.size();
        rem *= 10;
        s += char('0' + rem / b);
        rem %= b;
    }
    return s;
}
```

## Self-test

<details>
<summary>1. Why does abs(INT_MIN) overflow?</summary>

`int` goes from −2³¹ to 2³¹ − 1. The positive 2³¹ doesn't fit.
</details>

<details>
<summary>2. What is −7 % 3 in C++, and how do you get a remainder from 0 to 2?</summary>

−1, because the remainder takes the sign of the left side. `((-7 % 3) + 3) % 3` is 2.
</details>

<details>
<summary>3. How do you check that r * 10 + d won't overflow before computing it?</summary>

Check `r <= (INT_MAX - d) / 10` for non-negative r and d.
</details>

<details>
<summary>4. Where does the product of a[i] and b[j] go when multiplying digit strings?</summary>

Position `i + j + 1` of an `n + m` slot result, with its carry going to `i + j`.
</details>

<details>
<summary>5. Why does fast power take O(log n) steps?</summary>

Each step halves the exponent by dropping its last bit.
</details>

<details>
<summary>6. Why does the sieve start crossing out at i × i?</summary>

Every smaller multiple of i has a smaller prime factor, which already crossed it out.
</details>

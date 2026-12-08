# Two's Complement, IEEE 754, and ML Floats

Computers represent negative integers and real numbers inside fixed-width bit vectors—and every bit-level compromise leaks directly into application bugs: `abs(INT_MIN)` overflowing silently, `0.1 + 0.2 != 0.3`, float counters stalling at $2^{24}$, subnormals slowing code by $100\times$, and FP16 gradients overflowing during neural-network training.

## 1. Starting From Naive Negative Integers: Why Sign-Magnitude Fails

Try representing signed 8-bit integers by reserving the top bit as a sign flag (`0` = positive, `1` = negative): `+5` is `0000 0101` and `-5` is `1000 0101`. Add them with a normal binary adder:

`0000 0101` + `1000 0101` = `1000 1010` (`-10` instead of `0`!).

Sign-magnitude also wastes a bit pattern on two zeros (`+0` and `-0`) and forces separate hardware circuits for signed and unsigned addition. **Two's complement** eliminates both problems with a single change to the top bit's weight.

## 2. Two's Complement Integers

In an unsigned $w$-bit integer, bit $i$ has weight $+2^i$, spanning $0$ to $2^w - 1$. In **two's complement**, the top bit carries weight **$-2^{w-1}$** while all lower bits keep their usual positive weights $+2^i$:

| 8-bit pattern | Unsigned value | Two's-complement value |
| --- | --- | --- |
| `0000 0000` | `0` | `0` |
| `0000 0101` | `5` | `5` |
| `0111 1111` | `127` | `127` |
| `1000 0000` | `128` | `-128` |
| `1111 1011` | `251` | `-5` (`-128 + 123`) |
| `1111 1111` | `255` | `-1` (`-128 + 127`) |

Add `+5` (`0000 0101`) and `-5` (`1111 1011`) with the exact same unsigned adder: `1 0000 0000`, which wraps in 8 bits to `0000 0000` (`0`). One single adder circuit serves both signed and unsigned math.

Four concrete consequences follow directly from the bit weights:

1. **Bit-level negation**: since $x + \sim x = \text{all 1s} = -1$, solving for $-x$ gives:
   $$-x = \sim x + 1$$
   Check on $x = 5$ (`0000 0101`): flip bits $\to$ `1111 1010`, add 1 $\to$ `1111 1011` ($-5$).
2. **Asymmetric range and `INT_MIN` UB**: an 8-bit signed integer spans $[-128, 127]$; a 32-bit `int` spans $[-2^{31}, 2^{31} - 1]$. Negating the minimum value (`-INT_MIN` or `abs(INT_MIN)`) needs $+2^{31}$, which does not fit in `int`—signed overflow, i.e., **undefined behavior** in C/C++.
3. **Same-width signed/unsigned casts**: casting `int32_t{-1}` (`0xffffffff`) to `uint32_t` keeps the exact same 32 bits and reinterprets them as `4,294,967,295`.
4. **Sign extension vs. zero extension**: widening signed `int8_t{-5}` (`1111 1011`) to `int16_t` copies the sign bit (`1`) across all new upper bits (`1111 1111 1111 1011` = `-5`). Widening unsigned `uint8_t{251}` fills upper bits with zeros (`0000 0000 1111 1011` = `251`). Narrowing keeps the low bits.

## 3. IEEE 754 Floating Point

Integers cannot represent fractions or astronomical magnitudes in 32 or 64 bits. **IEEE 754** stores numbers in binary scientific notation across three fields—sign $s$, biased exponent $e$, and fraction (mantissa) $f$:

| Format | Sign | Exponent (bias) | Fraction | Approx. decimal digits | Every integer exact up to |
| --- | --- | --- | --- | --- | --- |
| `float` (FP32) | 1 | 8 (`127`) | 23 | ~7 | $2^{24} = 16{,}777{,}216$ |
| `double` (FP64) | 1 | 11 (`1023`) | 52 | ~16 | $2^{53} \approx 9 \times 10^{15}$ |

For any **normal** number ($e$ neither all-zeros nor all-ones), the value is:

$$(-1)^s \times 1.f \times 2^{e - \text{bias}}$$

Because every nonzero binary number in scientific notation starts with `1.`, IEEE 754 drops that leading `1` from storage—giving 24 bits of effective precision in FP32 and 53 in FP64. Storing $e + \text{bias}$ keeps the exponent field unsigned so positive floats sort in the same order as their raw bit patterns.

### Worked decode: FP32 `0 10000000 10000000000000000000000`

| Field | Bits | Decoded value |
| --- | --- | --- |
| Sign $s$ | `0` | $(-1)^0 = +1$ |
| Exponent $e$ | `10000000` | $128 \implies e - 127 = 1 \implies 2^1 = 2$ |
| Fraction $f$ | `1000...0` | $1 + \frac{1}{2} = 1.5$ |
| Result | — | $+1 \times 1.5 \times 2^1 = 3.0$ |

### Three classic float bugs

1. **`0.1 + 0.2 != 0.3`**: only fractions with power-of-two denominators ($1/2, 1/4, 3/8$) terminate in binary. In base 2, $0.1_{10} = 0.0001100110011\ldots_2$ repeats forever, so both `0.1` and `0.2` round on storage and sum to `0.30000000000000004`. Compare floats within a tolerance (`fabs(a - b) < eps`), and always store **money in integer cents** so rounding drift never breaks financial reconciliation.
2. **Exact-integer ceiling**: between $2^{24}$ and $2^{25}$, the 23 stored fraction bits step in increments of $2$. A `float` counter stops incrementing at $2^{24} = 16{,}777{,}216$ because `16777216.0f + 1.0f` rounds right back to `16777216.0f`. A `double` represents every integer exactly up to $2^{53}$.
3. **Non-associativity**: `(a + b) + c` can differ from `a + (b + c)` when adding tiny numbers to huge accumulators—which is why parallel SIMD reductions can shift the last digits.

## 4. Special Floats: Zeros, Subnormals, Infinity, and NaN

Two exponent bit patterns are reserved for special values:

| Exponent bits | Fraction bits | Value | Behavior |
| --- | --- | --- | --- |
| All `0`s | All `0`s | $\pm 0.0$ | Two zeros; `-0.0 == 0.0` is `true` |
| All `0`s | Nonzero | **Subnormal** | No implied leading `1.` ($0.f \times 2^{1 - \text{bias}}$); gradual underflow toward zero |
| All `1`s | All `0`s | $\pm \infty$ | Overflow or `1.0 / 0.0` |
| All `1`s | Nonzero | **NaN** | Invalid operation (`0.0 / 0.0`, `sqrt(-1)`) |

Two traps bite numerical and production code hard:

- **NaN breaks equality and sorting**: NaN compares unequal to every value, **including itself** (`x != x` is `true` iff `x` is NaN). Putting a single NaN into `std::sort` violates strict weak ordering (crashing or corrupting memory), and one NaN poisons every subsequent sum or loss computation.
- **The subnormal performance cliff**: when values decay close to zero into the subnormal range, many CPUs fall off the fast hardware pipeline into microcode assist, slowing each instruction by **$10\times$–$100\times$**. Audio DSP and ML kernels enable flush-to-zero / denormals-are-zero (**FTZ/DAZ**) flags to clamp subnormals straight to `0.0`.

## 5. Small Float Formats for Machine Learning

Neural network training and inference move multi-gigabyte weight and activation tensors across GPU memory. Shrinking each number from 32 bits to 16 or 8 bits cuts memory-bandwidth traffic by $2\times$–$4\times$, fits $2\times$–$4\times$ larger models in HBM, and unlocks high-throughput tensor cores.

| Format | Sign | Exponent | Fraction | Largest finite | Primary use |
| --- | --- | --- | --- | --- | --- |
| **FP32** | 1 | 8 | 23 | $\sim 3.4 \times 10^{38}$ | Reference precision, master weights |
| **FP16** | 1 | 5 | 10 | $65{,}504$ | Inference; overflows/underflows easily in training without loss scaling |
| **BF16** | 1 | 8 | 7 | $\sim 3.4 \times 10^{38}$ | Training standard: FP32's full dynamic range, zero loss scaling |
| **FP8 E4M3** | 1 | 4 | 3 | $448$ | Higher precision for forward weights and activations |
| **FP8 E5M2** | 1 | 5 | 2 | $57{,}344$ | Wider range for backward gradients |

**Exponent bits set dynamic range; fraction bits set precision.** BF16 replaced FP16 for large-model training because it keeps FP32's exact 8-bit exponent (converting FP32 $\to$ BF16 simply rounds off the low 16 fraction bits), eliminating the 65,504 overflow ceiling that forced complex loss scaling in FP16. Both FP16 and FP8 rely on per-tensor or per-block scaling factors to map values into their narrower representable windows.

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §2.2 (integer representations, sign extension), §2.3 (integer arithmetic & overflow), §2.4 (IEEE 754 floating point).
- Paulius Micikevicius et al., ["FP8 Formats for Deep Learning"](https://arxiv.org/abs/2209.05433): §1–3 (E4M3 vs. E5M2).

## Q&A

<!-- id: arch-rep-twos-complement -->
<details>
<summary>In 8-bit two's complement, what weight does the top bit carry?</summary>

−128 (−2⁷), while lower bits stay positive, making `1111 1111` equal −1.
</details>

<!-- id: arch-rep-negate -->
<details>
<summary>How is two's-complement negation computed at the bit level?</summary>

Flip every bit and add 1: `−x = ~x + 1`.
</details>

<!-- id: arch-rep-int-min-abs -->
<details>
<summary>Why is <code>abs(INT_MIN)</code> undefined behavior in C and C++?</summary>

Two's-complement range is asymmetric, so `+2³¹` overflows a 32-bit signed `int`.
</details>

<!-- id: arch-rep-signed-unsigned-cast -->
<details>
<summary>What value does casting <code>int32_t{-1}</code> to <code>uint32_t</code> produce?</summary>

`0xffffffff` (4,294,967,295): same-width conversion preserves bits and changes interpretation.
</details>

<!-- id: arch-rep-sign-extension p1 -->
<details>
<summary>What happens to the upper bits when widening <code>int8_t{-1}</code> to <code>int32_t</code>?</summary>

Sign extension copies the sign bit (`1`) upward, preserving −1 as `0xffffffff`.
</details>

<!-- id: arch-rep-float-fields p1 -->
<details>
<summary>What are the bit widths of FP32's sign, exponent, and fraction fields?</summary>

1 sign, 8 exponent (bias 127), and 23 fraction bits.
</details>

<!-- id: arch-rep-fp64-fields p2 -->
<details>
<summary>What are the bit widths of FP64's sign, exponent, and fraction fields?</summary>

1 sign, 11 exponent (bias 1023), and 52 fraction bits.
</details>

<!-- id: arch-rep-point-one -->
<details>
<summary>Why does <code>0.1 + 0.2 == 0.3</code> evaluate to false in IEEE 754?</summary>

0.1 and 0.2 repeat infinitely in binary, so rounded storage sums to `0.30000000000000004`.
</details>

<!-- id: arch-rep-float-exact-ints p1 -->
<details>
<summary>At what integer does a <code>float</code> counter stop incrementing by 1?</summary>

2²⁴ (16,777,216): above it, spacing exceeds 1 so `+1` rounds back down.
</details>

<!-- id: arch-rep-double-exact-ints p1 -->
<details>
<summary>Up to what integer can an IEEE 754 <code>double</code> represent every integer exactly?</summary>

2⁵³ (about 9 × 10¹⁵), bounded by 52 fraction bits plus implied `1.`.
</details>

<!-- id: arch-rep-money -->
<details>
<summary>Why store currency as integer cents instead of <code>double</code>?</summary>

Decimal fractions like 0.10 aren't exact in binary, causing rounding drift that breaks reconciliation.
</details>

<!-- id: arch-rep-inf-vs-nan p2 -->
<details>
<summary>In IEEE 754 bits, how does NaN differ from ±Infinity?</summary>

Both have all-1 exponents; ±Infinity has a zero fraction, NaN has a nonzero fraction.
</details>

<!-- id: arch-rep-nan-compare -->
<details>
<summary>Why does <code>x != x</code> reliably detect an IEEE 754 NaN?</summary>

NaN compares unequal to every value, including itself.
</details>

<!-- id: arch-rep-subnormal-bits p2 -->
<details>
<summary>How does IEEE 754 encode subnormal numbers?</summary>

All-zero exponent, nonzero fraction, and no implied leading `1.`.
</details>

<!-- id: arch-rep-subnormal-cliff p2 -->
<details>
<summary>Why can numeric code suddenly run 10–100× slower as values approach zero?</summary>

Subnormal operations trigger slow CPU microcode; flush-to-zero (FTZ/DAZ) avoids the cliff.
</details>

<!-- id: arch-rep-range-vs-precision -->
<details>
<summary>In a floating-point format, which field sets dynamic range vs. precision?</summary>

Exponent bits set dynamic range; fraction (mantissa) bits set precision.
</details>

<!-- id: arch-rep-bf16-vs-fp16 p1 -->
<details>
<summary>Why did BF16 replace FP16 for deep-learning training?</summary>

BF16 keeps FP32's 8-bit exponent (~3.4×10³⁸), avoiding FP16's 65,504 overflow ceiling and loss scaling.
</details>

<!-- id: arch-rep-bf16-bits p2 -->
<details>
<summary>How is an FP32 value converted into BF16 at the bit level?</summary>

Keep the 1 sign and 8 exponent bits, rounding off the low 16 fraction bits.
</details>

<!-- id: arch-rep-fp8-variants p2 -->
<details>
<summary>Why does FP8 E5M2 fit ML gradients better than E4M3?</summary>

Its 5-bit exponent (max 57,344) gives gradient range; E4M3 (max 448) favors weight/activation precision.
</details>

<!-- id: arch-rep-small-floats-why p1 -->
<details>
<summary>Why do small float formats speed up ML even when compute isn't saturated?</summary>

Fewer bits per value cut memory-bandwidth traffic and fit larger models in GPU memory.
</details>

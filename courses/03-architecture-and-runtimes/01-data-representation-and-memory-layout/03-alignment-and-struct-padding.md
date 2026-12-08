# Alignment and Struct Padding

Two C++ structs with the exact same three fields can differ in size by 50%. Across a million in-memory records, that hidden gap wastes megabytes of RAM and evicts useful entries from CPU caches—all because of hardware alignment rules that compilers enforce silently with padding bytes.

## 1. Starting From a Surprise: 24 Bytes vs. 16 Bytes

Compare these two structs containing identical members (`double`, `char`, `char` — 10 bytes of actual data):

```cpp
struct Bad  { char a; double b; char c; };  // sizeof(Bad)  == 24
struct Good { double b; char a; char c; };  // sizeof(Good) == 16
```

A million `Bad` elements occupy 24 MB; a million `Good` elements occupy 16 MB—saving 8 MB and cutting memory bandwidth by one-third with zero logic changes. To predict `sizeof` for any struct on sight, you only need three alignment rules.

## 2. Hardware Alignment Rules

CPU memory buses and cache lines fetch naturally aligned words in a single cycle: a 2-byte `short` at an even address, a 4-byte `int` at an address divisible by 4, an 8-byte `double` at an address divisible by 8. An unaligned 8-byte load straddling two 64-byte cache lines forces two cache accesses (and on strict-alignment hardware, raises a hardware bus error).

Every C++ type `T` therefore has an alignment requirement `alignof(T)` (a power of two, usually equal to `sizeof(T)` for scalars). Compilers enforce three rules when laying out a struct:

1. **Member alignment**: each member starts at the next byte offset divisible by `alignof(member)`. Any skipped bytes become **internal padding**.
2. **Struct alignment**: `alignof(Struct)` equals the **largest `alignof`** among all its members.
3. **Tail padding**: `sizeof(Struct)` rounds up to a multiple of `alignof(Struct)` so that in a contiguous array `Struct arr[N]`, `arr[1]` starts at a properly aligned offset too.

Check `Bad` (`char a; double b; char c;`) against those three rules:

| Byte offset | `0` | `1..7` | `8..15` | `16` | `17..23` |
| --- | --- | --- | --- | --- | --- |
| `Bad` (24 B) | `a` (1 B) | padding (7 B) | `b` (8 B) | `c` (1 B) | tail padding (7 B) |

And `Good` (`double b; char a; char c;`):

| Byte offset | `0..7` | `8` | `9` | `10..15` |
| --- | --- | --- | --- | --- |
| `Good` (16 B) | `b` (8 B) | `a` (1 B) | `c` (1 B) | tail padding (6 B) |

Even `struct Pair { double d; char c; };` has `sizeof == 16`, not `9`: `d` takes bytes `0..7`, `c` takes byte `8`, and tail padding fills bytes `9..15` so `arr[1].d` lands at offset `16` (divisible by 8).

## 3. Worked Byte-by-Byte Layout and Reordering

Lay out a 5-field struct before and after sorting its members from largest alignment to smallest:

```cpp
struct Before { char a; int b; char c; double d; short e; };
struct After  { double d; int b; short e; char a; char c; };
```

### `Before` (largest alignment = `alignof(double)` = 8)

| Member | Size / Align | Offset | Bytes occupied | Padding inserted before |
| --- | --- | --- | --- | --- |
| `a` (`char`) | 1 / 1 | `0` | `0` | 0 B |
| `b` (`int`) | 4 / 4 | `4` | `4..7` | 3 B (`1..3`) |
| `c` (`char`) | 1 / 1 | `8` | `8` | 0 B |
| `d` (`double`) | 8 / 8 | `16` | `16..23` | 7 B (`9..15`) |
| `e` (`short`) | 2 / 2 | `24` | `24..25` | 0 B |
| *Tail padding* | round to 8 | — | `26..31` | 6 B tail |

`sizeof(Before) == 32` bytes (only 16 bytes of actual payload—50% wasted padding!).

### `After` (sorted largest alignment to smallest)

| Member | Size / Align | Offset | Bytes occupied | Padding inserted before |
| --- | --- | --- | --- | --- |
| `d` (`double`) | 8 / 8 | `0` | `0..7` | 0 B |
| `b` (`int`) | 4 / 4 | `8` | `8..11` | 0 B |
| `e` (`short`) | 2 / 2 | `12` | `12..13` | 0 B |
| `a` (`char`) | 1 / 1 | `14` | `14` | 0 B |
| `c` (`char`) | 1 / 1 | `15` | `15` | 0 B |

`sizeof(After) == 16` bytes—**zero bytes of padding**, halving the memory footprint of the struct with no compiler extensions.

## 4. `#pragma pack(1)` Dangers vs. `alignas(64)`

Two directives override default compiler padding in opposite directions:

- **`#pragma pack(1)` (removing padding)**: strips all internal and tail padding so a struct matches a packed wire or disk format. This carries three hazards:
  1. Misaligned loads can cross cache-line boundaries and degrade speed (or fault on strict architectures).
  2. Taking a C++ reference or typed pointer (`int& r = packed.b;`) to a misaligned member is **undefined behavior** because the compiler assumes every `int&` is 4-byte aligned and may emit aligned SIMD instructions.
  3. Prefer explicit byte serialization (`std::memcpy` into aligned local variables) instead of overlaying packed structs directly onto network buffers.
- **`alignas(64)` (deliberate over-alignment)**: pushes a field or struct onto its own **cache line** (64 bytes on x86-64 and most ARM servers; 128 bytes on Apple Silicon, or `std::hardware_destructive_interference_size`). When multiple threads concurrently update independent counters or shard locks, placing each hot entry on its own aligned cache line prevents cache-line ping-ponging (false sharing) across cores.

```cpp
struct alignas(64) ShardCounter {
    std::atomic<uint64_t> hits{0};
};  // sizeof(ShardCounter) == 64; each array element sits on its own cache line
```

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §3.9.1 (structures), §3.9.3 (data alignment).

## Q&A

<!-- id: arch-rep-alignment-rule -->
<details>
<summary>What address alignment does a C++ compiler require for an 8-byte <code>double</code>?</summary>

An 8-byte-divisible address, keeping loads fast and avoiding alignment faults.
</details>

<!-- id: arch-rep-struct-align -->
<details>
<summary>How is a C++ struct's overall alignment (<code>alignof(S)</code>) determined?</summary>

It equals the largest alignment requirement among all of its members.
</details>

<!-- id: arch-rep-padding-fix -->
<details>
<summary>How do you minimize struct padding without <code>#pragma pack</code>?</summary>

Order members from largest alignment to smallest so small fields pack together.
</details>

<!-- id: arch-rep-tail-padding -->
<details>
<summary>Why is <code>sizeof(struct { double d; char c; })</code> 16 instead of 9?</summary>

Tail padding rounds size to a multiple of alignment (8) so array elements stay aligned.
</details>

<!-- id: arch-rep-pack-cost p1 -->
<details>
<summary>Besides slower misaligned loads, what C++ hazard does <code>#pragma pack(1)</code> introduce?</summary>

Taking a reference to an unaligned packed member is undefined behavior.
</details>

<!-- id: arch-rep-alignas-cacheline p1 -->
<details>
<summary>Why mark a per-thread counter struct with <code>alignas(64)</code> (or <code>128</code> on Apple Silicon)?</summary>

Isolates each element onto its own cache line, preventing false-sharing invalidations between cores.
</details>

<!-- id: arch-rep-bad-struct-size -->
<details>
<summary><code>sizeof(struct { char a; double b; char c; })</code> on x86-64?</summary>

24: 7 padding bytes after `a`, then 7 tail bytes after `c`.
</details>

<!-- id: arch-rep-good-struct-size p1 -->
<details>
<summary><code>sizeof(struct { double b; char a; char c; })</code> on x86-64?</summary>

16: both chars share the second 8-byte slot, leaving 6 tail bytes.
</details>

<!-- id: arch-rep-member-offset -->
<details>
<summary>At what offset does the compiler place each struct member?</summary>

The next offset divisible by that member's `alignof`; skipped bytes become padding.
</details>

<!-- id: arch-rep-unaligned-cost p1 -->
<details>
<summary>What does an unaligned 8-byte load straddling two cache lines cost?</summary>

Two cache accesses, or a bus error on strict-alignment hardware.
</details>

<!-- id: arch-rep-packed-wire p1 -->
<details>
<summary>What replaces overlaying a packed struct on a network buffer?</summary>

Explicit serialization: `std::memcpy` each field into aligned locals.
</details>

<!-- id: arch-rep-alignas-size p2 -->
<details>
<summary><code>struct alignas(64) S { std::atomic&lt;uint64_t&gt; hits; };</code> — <code>sizeof(S)</code>?</summary>

64: the alignment rounds the size up to a full cache line.
</details>

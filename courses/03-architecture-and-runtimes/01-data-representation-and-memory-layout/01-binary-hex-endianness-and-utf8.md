# Binary, Hex, Endianness, and UTF-8

Memory stores only raw bytes—sequences of 8-bit values with no built-in type tags. The exact same four bytes can represent an integer, a floating-point number, or UTF-8 text depending on the rules used to read them. Reading memory fluently starts with binary and hexadecimal notation, byte order across boundaries, and variable-width UTF-8 text encoding.

## 1. Starting From Four Raw Bytes in Memory

Inspect four consecutive bytes in a debugger at addresses `0x100..0x103`:

| Address | `0x100` | `0x101` | `0x102` | `0x103` |
| --- | --- | --- | --- | --- |
| Raw bytes (hex) | `04` | `03` | `02` | `01` |

On an x86-64 or Apple Silicon machine, reading those four bytes as a `uint32_t` yields `0x01020304` ($16{,}909{,}060$), not `0x04030201` ($67{,}305{,}985$). Reading them across a network socket expecting big-endian produces `0x04030201`. Nothing in memory changed—only the convention for interpreting byte positions.

## 2. Binary, Hexadecimal, and Decimal

Every positional number system weights each digit by its base raised to its position. Binary (base 2) uses digits `0` and `1`: `1011` $= 8 + 0 + 2 + 1 = 11$. A **bit** is one binary digit; a **byte** is 8 bits, holding unsigned values $0$ through $255$ (`0x00` through `0xff`, 256 distinct values).

Programmers inspect raw memory in **hexadecimal** (base 16, digits `0–9` and `a–f`) because $16 = 2^4$: **one hex digit represents exactly 4 bits**, so every 8-bit byte is always exactly two hex digits and converting between hex and binary requires zero division.

| Decimal | Binary | Hex |
| --- | --- | --- |
| 10 | `1010` | `0xa` |
| 15 | `1111` | `0xf` |
| 16 | `0001 0000` | `0x10` |
| 255 | `1111 1111` | `0xff` |
| 4,096 | `0001 0000 0000 0000` | `0x1000` |

### Worked conversions

- **Decimal `200` → binary & hex**: $200 = 128 + 64 + 8 = 2^7 + 2^6 + 2^3 \implies$ `1100 1000`. Split into 4-bit nibbles: `1100` $= 12 =$ `c`, `1000` $= 8 =$ `8` $\implies$ `0xc8`.
- **Hex `0x3c` → binary**: expand each digit to 4 bits: `3` $\to$ `0011`, `c` ($12$) $\to$ `1100` $\implies$ `0011 1100` ($= 60$).
- **Hex `0x7f3a` → binary**: `0111 1111 0011 1010` ($7\times 4096 + 15\times 256 + 3\times 16 + 10 = 32{,}570$).

## 3. Endianness (Byte Order)

A multi-byte integer occupies consecutive byte addresses. Hardware picks one of two conventions for ordering the bytes:

- **Little-endian**: stores the **least significant byte** at the lowest memory address (used by x86-64 and ARM64 / Apple Silicon).
- **Big-endian**: stores the **most significant byte** at the lowest memory address (mandated as **network byte order** in IP, TCP, UDP, and DNS headers).

| Address | `0x100` | `0x101` | `0x102` | `0x103` |
| --- | --- | --- | --- | --- |
| `0x01020304` little-endian | `04` | `03` | `02` | `01` |
| `0x01020304` big-endian | `01` | `02` | `03` | `04` |
| `0xdeadbeef` little-endian | `ef` | `be` | `ad` | `de` |

Notice that individual bytes are never bit-reversed—`0xde` stays `0xde`; only the order of the bytes reverses.

Byte order affects code **only when raw bytes cross a boundary**: reading/writing binary files, sending/receiving network packets, or inspecting an object through `char*`/`std::byte*`. Inside CPU registers, `x + 1` or `x >> 8` has no endianness (`>> 8` always shifts toward the least significant bit). When writing portable network or file serialization, convert explicitly with `htonl`/`ntohl`, C++23 `std::byteswap`, or explicit shifts (`uint32_t v = (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]`).

## 4. Text Encoding: ASCII and UTF-8

**ASCII** maps 128 English characters and control codes to 7-bit integers (`'A'` $= 65$, `'0'` $= 48$, `'\n'` $= 10$), fitting in one byte with top bit `0`. **Unicode** generalizes that table by assigning a unique integer—a **code point**—to every character in every writing system (`'A'` is `U+0041`, `'é'` is `U+00E9`, `'😀'` is `U+1F600`).

**UTF-8** encodes any Unicode code point into 1 to 4 bytes using self-identifying bit prefixes:

| Code point range | Byte count | Bit pattern | Payload bits |
| --- | --- | --- | --- |
| `U+0000`–`U+007F` | 1 | `0xxxxxxx` | 7 |
| `U+0080`–`U+07FF` | 2 | `110xxxxx 10xxxxxx` | 11 |
| `U+0800`–`U+FFFF` | 3 | `1110xxxx 10xxxxxx 10xxxxxx` | 16 |
| `U+10000`–`U+10FFFF` | 4 | `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx` | 21 |

### Worked encoding: `é` (`U+00E9`) bit by bit

1. `0x00E9` ($233$) falls in `U+0080..U+07FF`, so it needs **2 bytes**: `110xxxxx 10xxxxxx` (11 payload bits).
2. Write `0xE9` in 11 bits: `000 1110 1001`.
3. Fill the first 5 bits (`00011`) into byte 1 and the last 6 bits (`101001`) into byte 2:
   - Byte 1: `110` + `00011` = `1100 0011` = `0xc3`
   - Byte 2: `10` + `101001` = `1010 1001` = `0xa9`

UTF-8's prefix design gives three crucial properties—and one sharp trap:

- **ASCII compatibility**: every valid ASCII file is already valid UTF-8 byte for byte (`0xxxxxxx`).
- **Self-synchronization**: continuation bytes always start with `10xxxxxx`, which never overlaps any leading byte (`0xxxxxxx`, `110xxxxx`, `1110xxxx`, `11110xxx`). Jumping into the middle of a UTF-8 stream lets a decoder scan forward at most 3 bytes to find the next valid character boundary.
- **Byte count ≠ character count**: `std::string("é").size()` returns `2`, not `1`, because `std::string` counts bytes. Slicing or truncating a UTF-8 string at an arbitrary byte offset (e.g., `s.substr(0, 100)` for a log field or DB column) can cut a multi-byte sequence in half, producing invalid UTF-8 bytes (`0xc3` with no continuation byte) that downstream JSON parsers and databases reject.

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §2.1.1–2.1.4 (hexadecimal notation, data sizes, byte ordering, representing strings).
- [RFC 3629: UTF-8](https://www.rfc-editor.org/rfc/rfc3629): §3 (encoding table).

## Q&A

<!-- id: arch-rep-hex-why p1 -->
<details>
<summary>Why do programmers inspect raw bytes in hexadecimal rather than decimal?</summary>

One hex digit equals 4 bits, so every byte is exactly two hex digits.
</details>

<!-- id: arch-rep-byte-range p2 -->
<details>
<summary>What is the unsigned value range of an 8-bit byte?</summary>

0 to 255 (`0x00` to `0xff`), 256 distinct values.
</details>

<!-- id: arch-rep-endianness -->
<details>
<summary>In little-endian memory, which byte of <code>0x01020304</code> sits at the lowest address?</summary>

`04`, the least significant byte (big-endian puts `01` first).
</details>

<!-- id: arch-rep-network-order -->
<details>
<summary>Which byte order do network protocols mandate on the wire?</summary>

Big-endian (network byte order); little-endian hosts convert via `htonl`/`ntohl` or `std::byteswap`.
</details>

<!-- id: arch-rep-endian-when p1 -->
<details>
<summary>When does byte order affect C++ code?</summary>

Only across byte boundaries (files, sockets, `char*` casts), never in register arithmetic.
</details>

<!-- id: arch-rep-utf8-ascii -->
<details>
<summary>Why is every ASCII file automatically valid UTF-8?</summary>

UTF-8 encodes U+0000–U+007F identically as one byte `0xxxxxxx`.
</details>

<!-- id: arch-rep-utf8-resync p1 -->
<details>
<summary>Why can a UTF-8 decoder resynchronize cleanly mid-stream?</summary>

Continuation bytes (`10xxxxxx`) never share a bit prefix with any character's start byte.
</details>

<!-- id: arch-rep-utf8-size -->
<details>
<summary>Why does <code>std::string("é").size()</code> return 2 instead of 1?</summary>

`size()` counts bytes, and UTF-8 encodes `é` (U+00E9) in two bytes.
</details>

<!-- id: arch-rep-utf8-truncate p1 -->
<details>
<summary>What breaks if you truncate a UTF-8 string at an arbitrary byte offset like <code>s.substr(0, 100)</code>?</summary>

It can split a multi-byte code point mid-sequence, emitting invalid UTF-8 bytes.
</details>

<!-- id: arch-rep-hex-convert p2 -->
<details>
<summary>Convert decimal <code>200</code> to hexadecimal.</summary>

`0xc8`: binary `1100 1000`, nibbles `c` and `8`.
</details>

<!-- id: arch-rep-deadbeef-le p1 -->
<details>
<summary>Bytes of <code>0xdeadbeef</code> stored little-endian, lowest address first?</summary>

`ef be ad de`: the byte order reverses, but each byte's bits don't.
</details>

<!-- id: arch-rep-utf8-e-acute p2 -->
<details>
<summary>UTF-8 bytes for <code>é</code> (<code>U+00E9</code>)?</summary>

`0xc3 0xa9`, from pattern `110xxxxx 10xxxxxx` with 11 payload bits.
</details>

<!-- id: arch-rep-utf8-four-byte p2 -->
<details>
<summary>How many UTF-8 bytes does an emoji like <code>U+1F600</code> need?</summary>

Four: `U+10000`–`U+10FFFF` use `11110xxx` plus three continuation bytes.
</details>

<!-- id: arch-rep-code-point -->
<details>
<summary>Unicode code point vs. UTF-8 encoding?</summary>

A code point is a character's number; UTF-8 encodes it in 1–4 bytes.
</details>

<!-- id: arch-rep-portable-decode p1 -->
<details>
<summary>How do you decode a big-endian <code>uint32_t</code> from bytes <code>b[0..3]</code> on any host?</summary>

Shift and OR: `(uint32_t{b[0]} << 24) | (b[1] << 16) | (b[2] << 8) | b[3]`.
</details>

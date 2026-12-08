# Robin Hood Hashing and SwissTable

Plain linear probing is fast at 50–70% load, but suffers from two weaknesses as load rises: long worst-case probe chains (high variance on misses) and wasting cache lines comparing full keys that don't even match. Modern production hash tables solve these with two refinements: **Robin Hood hashing** and **SwissTable**.

---

## 1. Robin Hood Hashing: Balancing Probe Distances

In plain linear probing, an entry that arrived early sits at its home slot (probe distance `0`), while a newcomer arriving at the end of a cluster might get pushed `8` slots away (probe distance `8`). Every miss has to scan past that entire cluster.

Define each entry's **PSL (Probe Sequence Length)** as how far it sits from its ideal home slot (`(slot - home) & mask`).

**The Robin Hood insert rule:** While probing forward with a newcomer, compare the newcomer's current PSL against the resident's PSL at each slot:

- If `newcomer_psl > resident_psl` (the resident is "richer"—closer to home), **swap them**: place the newcomer here and continue inserting the evicted resident onward!

### Worked Trace — Insert Swap and Early Termination

Suppose capacity is 8, and slots `3..5` already hold `A` (home 3, PSL 0), `B` (home 4, PSL 0), and `C` (home 5, PSL 0). Now insert `D` (home 3):

| Step | Slot | Resident (home, PSL) | Carrying (home, PSL) | Action |
| --- | --- | --- | --- | --- |
| 1 | `3` | `A` (3, PSL 0) | `D` (3, PSL 0) | Tie → advance (`D` PSL becomes 1) |
| 2 | `4` | `B` (4, PSL 0) | `D` (3, PSL 1) | `D` PSL (1) > `B` PSL (0) → **swap!** Place `D` at 4, carry `B` (PSL becomes 1) |
| 3 | `5` | `C` (5, PSL 0) | `B` (4, PSL 1) | `B` PSL (1) > `C` PSL (0) → **swap!** Place `B` at 5, carry `C` (PSL becomes 1) |
| 4 | `6` | *(empty)* | `C` (5, PSL 1) | Place `C` at 6 |

Result: `[A(0), D(1), B(1), C(1)]` — maximum PSL dropped from `3` down to `1`!

That tight variance enables two huge wins:

1. **Early termination on misses:** While searching for `K` with current search distance `d`, the moment you inspect a resident whose PSL is **strictly less than `d`** (or an empty slot), `K` **cannot** exist further ahead—because if `K` had been inserted, Robin Hood would have evicted that resident! Misses stop far earlier than in plain linear probing.
2. **Tombstone-free backward-shift deletion:** When deleting the entry at slot `i`, instead of leaving a tombstone, walk forward through `i + 1, i + 2, ...` and **shift each entry backward by 1 slot** as long as its PSL is `> 0` (stop as soon as you hit an empty slot or an entry sitting at its own home slot with PSL `0`). No tombstones ever accumulate!

---

## 2. SwissTable: 16-Way SIMD Probing at 7/8 Load

Used in Google's `absl::flat_hash_map` and Rust's standard `HashMap` (`hashbrown`), **SwissTable** separates tiny metadata from the actual key/value slots so one CPU instruction inspects **16 slots at once**.

### Splitting the Hash and the Control Array

SwissTable splits every 64-bit hash `h` into two pieces:

- **`H1` (top 57 bits):** Picks the starting **group** of 16 slots (`group = H1 % num_groups`).
- **`H2` (bottom 7 bits):** A 7-bit fingerprint (`0x00`–`0x7f`) stored inside a separate flat array of **control bytes** (1 byte per slot):

| Control byte value | High bit | Meaning |
| --- | --- | --- |
| `0b1000_0000` (`0x80`) | `1` | **Empty** (never used — stops probe) |
| `0b1111_1110` (`0xFE`) | `1` | **Deleted** (tombstone — keep probing) |
| `0b0xxx_xxxx` (`0x00–0x7F`) | `0` | **Full**, storing that slot's 7-bit `H2` tag |

```mermaid
flowchart TB
    H["64-bit hash h → H1 (57-bit group) + H2 (7-bit tag)"] --> C["16-byte control group (1 cache-line load)"]
    C --> SIMD["One 16-byte SIMD compare: ctrl[0..15] == H2"]
    SIMD -->|"16-bit match bitmask"| K["Check full key ONLY for matching bit(s) (usually 0 or 1!)"]
```

### Tracing One Lookup

1. Compute `H1` and `H2` from `hash(key)`.
2. Load the 16 control bytes of group `H1 % num_groups` into a single 128-bit SIMD register (SSE2 on x86-64 / NEON on ARM64).
3. Run **one** SIMD byte-compare instruction against `H2`, producing a 16-bit bitmask of candidate slots inside that group.
4. Only for each `1` bit in that mask (probability of a false `H2` match is $1/128$, so usually 0 or 1 slot!), compare the actual full key in the slot array.
5. If none matched, check if the 16 control bytes contain any `Empty` byte (`0x80`) with a second SIMD compare: if yes, the key is definitely absent; if no, advance to the next 16-slot group.

Because metadata is only 1 byte per slot and 16 slots filter in parallel before touching the key/value array, SwissTable stays blazingly fast up to **`7/8` (87.5%) load factor**—saving memory over 50–75% load tables while touching just 1 control load + 1 slot load on almost every hit.

---

## Further Reading

- [Abseil SwissTable design notes](https://abseil.io/about/design/swisstables).
- [Open Data Structures](https://opendatastructures.org/): Ch. 5 (open addressing refinements).

---

## Q&A

<!-- id: cpp-hash-robin-hood p1 -->
<details>
<summary>What swap rule does Robin Hood hashing apply on insert?</summary>

If a slot's resident is closer to home than the newcomer, evict it and probe onward.
</details>

<!-- id: cpp-hash-robin-hood-delete p1 -->
<details>
<summary>How does Robin Hood hashing delete without tombstones?</summary>

Shifts following displaced entries backward by one slot instead of leaving a deleted marker.
</details>

<!-- id: dsa-hash-robin-early-stop p1 -->
<details>
<summary>When can a Robin Hood lookup stop early without hitting an empty slot?</summary>

As soon as a slot's resident has a strictly smaller probe distance (PSL) than the search key's current distance.
</details>

<!-- id: cpp-hash-swisstable-control p1 -->
<details>
<summary>How does SwissTable probe 16 slots in one SIMD instruction and hit <code>7/8</code> load?</summary>

Compares 16 separate 1-byte control tags (state + 7 hash bits) in parallel.
</details>

<!-- id: dsa-hash-swiss-h1-h2 p2 -->
<details>
<summary>How does SwissTable split a 64-bit hash into <code>H1</code> and <code>H2</code>?</summary>

Top 57 bits (`H1`) pick the 16-slot group; bottom 7 bits (`H2`) form the 1-byte control tag.
</details>

<!-- id: dsa-hash-psl p2 -->
<details>
<summary>What is an entry's PSL in Robin Hood hashing?</summary>

Its distance from its home slot: `(slot − home) & mask`.
</details>

<!-- id: dsa-hash-robin-variance p1 -->
<details>
<summary>What does Robin Hood's swap rule do to the spread of probe distances?</summary>

It evens them out, cutting the maximum PSL and miss-scan length.
</details>

<!-- id: dsa-hash-backshift-stop p2 -->
<details>
<summary>Robin Hood backward-shift deletion: when does the shifting stop?</summary>

At an empty slot, or at an entry with PSL 0 sitting in its home slot.
</details>

<!-- id: dsa-hash-swiss-empty-deleted p2 -->
<details>
<summary>SwissTable control byte <code>0x80</code> vs. <code>0xFE</code>: what does each mean to a probe?</summary>

`0x80` is empty and ends the probe; `0xFE` is deleted, so probing continues.
</details>

<!-- id: dsa-hash-swiss-full-byte p2 -->
<details>
<summary>How does a SwissTable control byte mark a full slot?</summary>

High bit 0, with the low 7 bits holding the key's `H2` tag.
</details>

<!-- id: dsa-hash-swiss-false-match p2 -->
<details>
<summary>How often does a non-matching full slot's control byte equal the lookup's <code>H2</code>?</summary>

1 in 128, so a group usually needs zero or one full-key comparisons.
</details>

<!-- id: dsa-hash-swiss-miss p2 -->
<details>
<summary>A SwissTable group has no <code>H2</code> match. When is the key definitely absent?</summary>

When that group contains an `Empty` byte; otherwise probe the next group.
</details>

<!-- id: dsa-hash-swiss-users p2 -->
<details>
<summary>Which production hash maps use the SwissTable design?</summary>

Abseil's `absl::flat_hash_map` and Rust's standard `HashMap` (`hashbrown`).
</details>

# Hashing, Chaining, and Open Addressing

A hash table turns an arbitrary key (an integer, string, or struct) into an array index for expected $O(1)$ lookup, insert, and delete. Because collisions are mathematically unavoidable, every hash table design is defined by two choices: how it mixes bits into a slot index, and how it resolves collisions without breaking deletions or resizes.

---

## 1. Hash Functions, Avalanche, and Collisions

Start with an array of `capacity` slots. A **hash function** maps any key to a fixed-width integer `h` (usually 64 bits), and the table reduces `h` to a slot index using `h % capacity`—or **`h & (capacity - 1)`** when `capacity` is a power of two.

Because far more keys exist than slots in the array, two distinct keys will inevitably map to the same slot (a **collision**, guaranteed by the pigeonhole principle). The **load factor** measures fullness:

$$\alpha = \frac{\text{occupied slots}}{\text{capacity}}$$

### Two Real-World Hash Traps

1. **Identity integer hashing + power-of-two masking:** Both `libstdc++` and `libc++` implement `std::hash<int>` and `std::hash<uint64_t>` as the **identity function** (`hash(k) == k`). If keys are 4 KB-aligned pointers or multiples of `1024`, their low 10–12 bits are all zero, so `h & (1024 - 1)` sends **every single key to slot 0**!
   - A good hash function exhibits **avalanche**: flipping any single input bit flips roughly half of the output bits so the low bits depend on the entire key.
   - To break integer clustering before masking, mix the bits—for example, multiply by the 64-bit Fibonacci constant `0x9E3779B97F4A7C15` (or apply SplitMix64) and take the high bits.
2. **HashDoS:** If untrusted users control keys (HTTP headers, JSON object keys), an attacker can precompute thousands of keys that collide under a fixed public hash function, turning $O(1)$ lookups into $O(n)$ scans and pegging CPU at 100%. Keyed hashes like **SipHash** with a random per-process seed (default in Python and Rust) defeat precomputed collisions.

---

## 2. Separate Chaining vs. Open Addressing

When key `K2` hashes to a slot already holding `K1`, there are two fundamental layouts:

```mermaid
flowchart LR
    subgraph chaining["Separate chaining"]
        b0["bucket 0"] --> n0["K1"] --> n1["K2"]
        b1["bucket 1"] --> n2["K3"]
    end
    subgraph open["Open addressing (one flat array)"]
        direction LR
        s0["0: K1"] --- s1["1: K2"] --- s2["2: tombstone"] --- s3["3: K3"]
    end
```

| Property | Separate chaining | Open addressing |
| --- | --- | --- |
| Physical layout | Bucket array of pointers to linked heap nodes | One single flat array of slots |
| On collision | Append a new node to that bucket's linked list | Probe subsequent slots in the same array |
| Cache behavior | Likely cache miss per node hop | Probes walk adjacent slots in the same 64-byte cache line |
| Deletion | Unlink the node directly | Needs **tombstones** or backward-shift deletion |
| Pointer stability | Element addresses stay valid across rehashes | **Every resize moves every entry** (invalidates `&m[k]`) |
| Examples | `std::unordered_map` | `absl::flat_hash_map`, high-performance in-memory maps |

---

## 3. Linear Probing, Tombstones, and Resizing Step by Step

In **linear probing**, inserting or finding key `K` starts at `slot = hash(K) & (cap - 1)` and walks `slot, slot + 1, slot + 2, ...` (wrapping modulo `cap`) until finding `K` or an empty slot.

Trace a capacity-8 table where keys `A`, `B`, and `D` all hash to slot `3`, and key `C` hashes to slot `4`:

| Operation | Probe sequence | Slots `3..6` afterward | Why |
| --- | --- | --- | --- |
| `insert(A)` | `3` (empty) | `[A, ., ., .]` | Placed at home slot 3 |
| `insert(B)` | `3` (A), `4` (empty) | `[A, B, ., .]` | Probed past A into slot 4 |
| `insert(C)` | `4` (B), `5` (empty) | `[A, B, C, .]` | Probed past B into slot 5 |
| `erase(B)` | `3` (A), `4` (B → **☠**) | `[A, ☠, C, .]` | Marks slot 4 as a **tombstone**, NOT empty! |
| `find(C)` | `4` (☠ → keep going), `5` (C!) | `[A, ☠, C, .]` | Crosses tombstone and finds C |
| `insert(D)` | `3` (A), `4` (☠, remember), `5` (C), `6` (empty) | `[A, D, C, .]` | Reached empty slot 6 proving D isn't present → places D in remembered slot 4 |

### Three Invariants That Break Naive Open-Addressing Maps

1. **Why `erase` cannot write "empty":** If `erase(B)` wrote `Empty` into slot 4, `find(C)` would start at slot 4, see `Empty`, stop immediately, and falsely report `C` missing! A **tombstone** means *"a key used to sit here; keep probing."*
2. **When `insert` may reuse a tombstone:** Remember the *first* tombstone passed (`slot 4`), **but keep probing until you find the key or hit an `Empty` slot**. If you wrote `D` into slot 4 immediately and `D` already existed at slot 5, you would create duplicate keys!
3. **Why tombstones MUST count toward load factor—and why resize uses live count:**
   $$\alpha = \frac{\text{live} + \text{tombstones}}{\text{capacity}}$$
   - If tombstones do *not* count toward $\alpha$, heavy insert/erase churn can fill every non-live slot with tombstones, leaving **zero `Empty` slots**—so `find(missing_key)` loops forever!
   - When $\alpha$ hits the threshold (e.g., `3/4`), allocate a fresh table, reinsert **only live entries** (wiping out every tombstone), and choose the new capacity from **`live` count**—not `live + tombstones`—so churn over 8 live keys never grows the table unboundedly.

### Load Factor Math (Knuth's Linear Probing Formulas)

Expected probes at load factor $\alpha$:
- **Successful hit:** $\frac{1}{2}\!\left(1 + \frac{1}{1 - \alpha}\right)$
- **Unsuccessful miss:** $\frac{1}{2}\!\left(1 + \frac{1}{(1 - \alpha)^2}\right)$

| Load factor $\alpha$ | `0.50` | `0.75` | `0.875` | `0.90` |
| --- | --- | --- | --- | --- |
| Expected probes (hit) | `1.5` | `2.5` | `4.5` | `5.5` |
| Expected probes (miss) | `2.5` | **`8.5`** | `32.5` | **`50.5`** |

Misses degrade quadratically as $(1 - \alpha)^{-2}$ because a miss must scan to the very end of a cluster. That is why linear-probing tables resize around $\alpha = 0.75$, never $0.95$.

---

## Further Reading

- CLRS, 4th edition, [local](../../../resources/books/clrs.pdf): §11.2–11.5 (chaining and open addressing).
- *The Algorithm Design Manual*, 3rd edition, [local](../../../resources/books/algorithm-design-manual.pdf): §3.7 (hashing).
- [Open Data Structures](https://opendatastructures.org/): Ch. 5 (`LinearHashTable`).

---

## Q&A

<!-- id: cpp-hash-function-role -->
<details>
<summary>How does a hash table reduce a 64-bit hash <code>h</code> to a slot index?</summary>

`h % capacity`, or `h & (capacity − 1)` for power-of-two capacities.
</details>

<!-- id: cpp-hash-collisions-unavoidable p1 -->
<details>
<summary>Why can no hash function completely prevent collisions?</summary>

Possible keys vastly outnumber table slots, forcing collisions by the pigeonhole principle.
</details>

<!-- id: cpp-hash-load-factor-def -->
<details>
<summary>Load factor <code>α</code> formula for an open-addressing hash table?</summary>

`α = (live + tombstones) / capacity`.
</details>

<!-- id: cpp-hash-avalanche p1 -->
<details>
<summary>Why does power-of-two slot masking require a hash function with avalanche?</summary>

Masking keeps only low bits, which must depend on every input bit (1 flip flips ~50%).
</details>

<!-- id: cpp-hash-identity-clustering p1 -->
<details>
<summary>A table masks <code>std::hash&lt;uint64_t&gt;</code> and keys are multiples of 4096. What happens?</summary>

`std::hash` on integers is identity, so low 12 bits are zero and keys pile into slot 0.
</details>

<!-- id: cpp-hash-mix-constant p2 -->
<details>
<summary>How do you break clustering from an identity integer hash before power-of-two masking?</summary>

Multiply by an odd mixing constant (e.g. `0x9E3779B97F4A7C15`) and take the high bits.
</details>

<!-- id: cpp-hash-hashdos p1 -->
<details>
<summary>Why do Python and Rust hash strings with randomly seeded SipHash?</summary>

A secret per-process seed blocks attackers from precomputing colliding keys (HashDoS O(n) scans).
</details>

<!-- id: cpp-hash-chaining-vs-open -->
<details>
<summary>Separate chaining vs. open addressing: where do colliding entries go?</summary>

Chaining appends to a per-bucket linked list; open addressing probes slots in one flat array.
</details>

<!-- id: cpp-hash-cache-behavior -->
<details>
<summary>Why does open addressing usually beat separate chaining on lookup latency?</summary>

Linear probes stay inside adjacent cache lines instead of chasing per-node heap pointers.
</details>

<!-- id: cpp-hash-tombstone-why -->
<details>
<summary>In linear probing, <code>erase</code> marks a slot empty instead of a tombstone. What breaks?</summary>

Lookups for keys that probed past that slot stop early and falsely report missing.
</details>

<!-- id: cpp-hash-tombstone-insert-rule p1 -->
<details>
<summary>During linear-probing insert, when may you reuse the first tombstone passed?</summary>

Only after probing reaches an empty slot, proving the key isn't already stored further ahead.
</details>

<!-- id: cpp-hash-tombstone-infinite-loop -->
<details>
<summary>After heavy insert/erase churn, <code>find</code> on a missing key hangs forever. Root cause?</summary>

Tombstones weren't counted in load factor, leaving zero empty slots so misses probe endlessly.
</details>

<!-- id: cpp-hash-resize-live-count p1 -->
<details>
<summary>Under heavy erase churn, how should open-addressing resize pick the new capacity?</summary>

Reinsert only live entries (clearing tombstones) and size from live count, not `live + tombstones`.
</details>

<!-- id: cpp-hash-knuth-formulas p2 -->
<details>
<summary>Knuth's expected probe count for linear probing at load <code>α</code> (hit vs. miss)?</summary>

Hit: `½(1 + 1/(1−α))`; miss: `½(1 + 1/(1−α)²)`.
</details>

<!-- id: cpp-hash-load-factor-misses p1 -->
<details>
<summary>Linear probing: how do expected miss probes jump from <code>α = 0.75</code> to <code>0.9</code>?</summary>

From `8.5` to `50.5` probes (hits only rise from `2.5` to `5.5`).
</details>

<!-- id: cpp-hash-pointer-stability -->
<details>
<summary>Why is holding <code>&amp;m[key]</code> across inserts safe in <code>unordered_map</code> but not open addressing?</summary>

`unordered_map` nodes stay fixed across rehashes; open-addressing resize relocates every flat-array entry.
</details>

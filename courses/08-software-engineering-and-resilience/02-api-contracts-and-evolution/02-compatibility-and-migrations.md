# Compatibility and Zero-Downtime Migrations

During every deploy, old and new versions of a service run at the same time, and old data outlives both: queued messages, cached objects, mobile apps that won't update for months. Any change to a schema, a message format, or a column has to work while both versions read and write it. This lesson builds the two directions of compatibility, shows exactly which Protobuf changes are safe on the wire, and traces a column rename through every deploy step of an expand-contract migration.

---

## 1. A Rename That Took the Site Down

A team renames a column in one release:

```sql
ALTER TABLE users RENAME COLUMN fullname TO display_name;
```

The new code reads `display_name`. The deploy rolls out over ten minutes, one server at a time:

| Minute | Servers on old code | Servers on new code | Errors |
| --- | --- | --- | --- |
| 0 | 10 | 0 | Migration runs: column is now `display_name` |
| 0–10 | 10 → 1 | 0 → 9 | Every old server's query for `fullname` fails: `column "fullname" does not exist` |

Running the migration before the deploy broke the old servers; running it after would have broken the new ones. There is no instant at which a one-step rename is safe, because there is no instant at which only one version is running.

---

## 2. Two Directions of Compatibility

| | Backward compatibility | Forward compatibility |
| --- | --- | --- |
| Means | **New** code reads data written by **old** code | **Old** code reads data written by **new** code |
| Example | v2 reads v1 messages still sitting in a Kafka topic | v1 servers, mid-rollout, read rows v2 servers just wrote |
| Difficulty | Easier: you write the new code knowing the old format | Harder: the old code was written before the new format existed |
| How | New code handles missing new fields with defaults | Old code ignores fields it doesn't recognize, and must never need fields the new code dropped |

A rolling deploy needs both, in both directions at once: v1 and v2 servers read each other's writes. A rollback needs them again, because v1 comes back and must read everything v2 wrote.

---

## 3. Protobuf on the Wire

Protocol Buffers encode each field as a **tag** (the field number plus a wire type) followed by the value. A `.proto` definition:

```protobuf
message Account {
  int64  id            = 1;
  string owner         = 2;
  int64  balance_cents = 3;
}
```

On the wire, field 3 is just "tag 3, varint, value 5000." The name `balance_cents` never appears. Everything about compatibility follows from that.

| Change | Safe? | Why |
| --- | --- | --- |
| Add a new field with a new number | Yes | Old readers skip unknown tags; new readers see the default when it's missing |
| Rename a field in the `.proto` | Yes | Names never reach the wire |
| Delete a field, marking its number `reserved` | Yes | The number can't be accidentally reused |
| **Reuse** a deleted field's number | **No** | Old data and old binaries still mean the old field by that number |
| Change a field's type (`int64` → `string`) | **No** | The wire type changes; old readers misparse or reject it |
| Make a field `required` (proto2), or start depending on a newly added field | **No** | Messages from writers that don't send it yet fail or misbehave |

### Reusing a Number, Traced

Version 2 deletes `balance_cents` and later version 3 adds `int64 loyalty_points = 3;`, reusing the number:

| Writer | Writes tag 3 = | Reader | Reads tag 3 as | Result |
| --- | --- | --- | --- | --- |
| v1 (still queued in Kafka) | 5000 (a balance in cents) | v3 | `loyalty_points = 5000` | A customer gains 5,000 points from an old balance |
| v3 | 120 (points) | v1 (rolled back) | `balance_cents = 120` | A balance silently becomes $1.20 |

No parse error, no exception: same wire type, wrong meaning. `reserved 3;` in the message definition makes the compiler reject any future reuse.

### JSON Has the Same Rules, Unenforced

JSON APIs evolve under the same constraints with no compiler to help: readers must **ignore unknown fields** rather than reject them, new fields must be optional, and a field's name must never be given a new meaning. A client that validates responses strictly against a closed schema breaks the first time the server adds a field.

---

## 4. Expand-Contract

A safe schema change never requires two versions to agree on one instant. It is split into steps, each **compatible with the version before and after it**. Renaming `fullname` to `display_name`:

| Step | Schema | Code deployed | Reads | Writes |
| --- | --- | --- | --- | --- |
| 1. Expand | Add nullable `display_name` | — | `fullname` | `fullname` |
| 2. Dual-write | Both columns | v2 | `fullname` | **Both** |
| 3. Backfill | Both columns | v2 | `fullname` | Both; a background job copies `fullname` into `display_name` for old rows, in batches |
| 4. Switch reads | Both columns | v3 | **`display_name`** | **Both** |
| 5. Stop old writes | Both columns | v4 | `display_name` | `display_name` |
| 6. Contract | Drop `fullname` | — | `display_name` | `display_name` |

Check each boundary:

- **During the v1 → v2 rollout**, v1 servers write only `fullname` and v2 servers read only `fullname`: compatible.
- **Reads can switch (step 4) only after the backfill finishes** and every server dual-writes; otherwise some rows' `display_name` would still be null.
- **v3 keeps dual-writing** even though it reads only the new column, so that if v3 is rolled back to v2, the old column is still current. That is the step most often skipped, and the reason rollback after a migration so often fails.
- **The old column is dropped (step 6)** only once no running binary, and no binary you might roll back to, reads it.

Every step can be deployed, observed, and reversed on its own. The migration takes several releases instead of one, which is the price of never having an instant when only one version is allowed to exist.

The same pattern applies to APIs (add the new endpoint, migrate clients, remove the old one) and to message formats (add the field, have consumers handle both, have producers switch, retire the old field).

---

## 5. The Rules, Collected

```mermaid
flowchart LR
    v1["v1 writes"] -->|"forward compat: old reads new"| v2r["v2 reads"]
    v2["v2 writes"] -->|"forward compat: old reads new"| v1r["v1 reads during rollout or rollback"]
    proto["Protobuf: numbers are the contract"] --> safe["Add new numbers; rename freely; reserve deleted numbers"]
    proto --> unsafe["Never reuse numbers or change types"]
    mig["Schema change"] --> ec["Expand → dual-write → backfill → switch reads (still dual-writing) → stop old writes → contract"]
```

Compatibility is a property of pairs of versions, not of one version. Every change has to be checked against the version running before it, the version running after it, and the data either one left behind.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 5 ("Formats for Encoding Data": Protocol Buffers, Avro, the merits of schemas; "Modes of Dataflow").
- [Protocol Buffers: updating a message type](https://protobuf.dev/programming-guides/proto3/#updating) and [reserved fields](https://protobuf.dev/programming-guides/proto3/#reserved).
- Martin Fowler, ["Parallel Change"](https://martinfowler.com/bliki/ParallelChange.html) (expand-contract).

---

## Q&A

<!-- id: des-mig-why-not-rename -->
<details>
<summary>Why does renaming a live database column in one deploy cause an outage?</summary>

Running old binaries during the rolling deploy still query the old column and fail.
</details>

<!-- id: des-api-backward-compat -->
<details>
<summary>In a rolling deploy, what does backward compatibility guarantee?</summary>

New code can read data and requests produced by older code.
</details>

<!-- id: des-api-forward-compat -->
<details>
<summary>In a rolling deploy, what does forward compatibility guarantee?</summary>

Old code can read data written by newer code by ignoring unknown fields.
</details>

<!-- id: des-api-proto-rename p1 -->
<details>
<summary>Why is renaming a Protobuf field in source code wire-compatible?</summary>

Protobuf encodes numeric field tags on the wire, never source-code field names.
</details>

<!-- id: des-api-proto-tags -->
<details>
<summary>In Protobuf, why must you never reuse a deleted field's tag number?</summary>

Wire bytes use tag numbers, so old data or binaries misdecode the reused tag.
</details>

<!-- id: des-mig-protobuf-compat p1 -->
<details>
<summary>Changing a Protobuf field from <code>int64</code> to <code>string</code>: safe?</summary>

No: the wire type changes, so old readers misparse or reject it.
</details>

<!-- id: des-mig-expand-contract p1 -->
<details>
<summary>What are the four steps of an expand-contract schema migration?</summary>

Expand (add nullable column) → Dual-write & backfill → Switch reads → Contract (drop old column).
</details>

<!-- id: des-mig-expand-contract-steps p1 -->
<details>
<summary>Renaming <code>fullname</code> to <code>display_name</code>: when can code start reading only <code>display_name</code>?</summary>

After every server dual-writes and the backfill of old rows completes.
</details>

<!-- id: des-mig-dual-write-rollback p1 -->
<details>
<summary>During expand-contract, why keep dual-writing immediately after switching reads to the new column?</summary>

Keeps the old column current so rolling back to previous binaries stays safe.
</details>

<!-- id: des-mig-proto-reserved p2 -->
<details>
<summary>How do you stop a deleted Protobuf field number from ever being reused?</summary>

Declare it `reserved` (e.g. `reserved 3;`) so the compiler rejects reuse.
</details>

<!-- id: des-mig-proto-add-field p1 -->
<details>
<summary>A Protobuf field is added with a new number. What do old and new readers do?</summary>

Old readers skip the unknown tag; new readers see the default when it's missing.
</details>

<!-- id: des-mig-reuse-trace p2 -->
<details>
<summary>v3 reuses tag 3 (formerly <code>balance_cents</code>) for <code>loyalty_points</code>. What happens reading a v1 message?</summary>

The old balance silently becomes loyalty points: same wire type, no parse error.
</details>

<!-- id: des-mig-json-unknown p1 -->
<details>
<summary>What must a JSON API client do with response fields it doesn't recognize?</summary>

Ignore them; strict closed-schema validation breaks when the server adds a field.
</details>

<!-- id: des-mig-contract-when p2 -->
<details>
<summary>When can an expand-contract migration drop the old column?</summary>

When no running binary, and none you might roll back to, reads it.
</details>

<!-- id: des-mig-rollback-compat p1 -->
<details>
<summary>Why does rolling back a deploy need forward compatibility?</summary>

The restored old version must read everything the new version wrote.
</details>

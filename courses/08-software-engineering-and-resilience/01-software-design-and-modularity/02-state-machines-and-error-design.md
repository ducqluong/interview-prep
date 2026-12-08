# State Machines, Error Design, and Domain Invariants

Many production bugs are states that should never exist: an order both cancelled and shipped, a balance computed as 0.30000000000000004, a refund that erased the record of the charge. This lesson shows how to make such states impossible to represent with explicit state machines, how to remove whole classes of errors instead of handling them, and how a payments ledger encodes its invariants in the data itself.

---

## 1. Shipped and Cancelled

An order is tracked with four flags:

```cpp
struct Order {
    bool is_paid = false;
    bool is_shipped = false;
    bool is_cancelled = false;
    bool is_refunded = false;
};
```

Four booleans give $2^4 = 16$ combinations. A real order lifecycle has about five legal states. A support tool that cancels orders sets `is_cancelled = true` without checking `is_shipped`, and the warehouse, which checks only `is_paid`, ships it anyway. The data now says the order is paid, shipped, and cancelled, and no code path knows what that means.

The flags didn't make the bug; they made it representable, and every function had to remember which of the 16 combinations were legal.

---

## 2. Explicit State Machines

Model the lifecycle as **one** state with an explicit set of legal transitions:

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Authorized: authorize ok
    Created --> Failed: authorize fails
    Authorized --> Captured: capture ok
    Authorized --> Voided: void
    Captured --> Shipped: ship
    Captured --> Refunded: refund before shipping
    Shipped --> Refunded: refund after return
```

```cpp
enum class OrderState { Created, Authorized, Failed, Captured, Voided, Shipped, Refunded };
enum class Event { AuthorizeOk, AuthorizeFail, CaptureOk, Void, Ship, Refund };

std::optional<OrderState> next(OrderState s, Event e) {
    using S = OrderState; using E = Event;
    switch (s) {
        case S::Created:    if (e == E::AuthorizeOk) return S::Authorized;
                            if (e == E::AuthorizeFail) return S::Failed;   break;
        case S::Authorized: if (e == E::CaptureOk) return S::Captured;
                            if (e == E::Void) return S::Voided;            break;
        case S::Captured:   if (e == E::Ship) return S::Shipped;
                            if (e == E::Refund) return S::Refunded;        break;
        case S::Shipped:    if (e == E::Refund) return S::Refunded;        break;
        default: break;
    }
    return std::nullopt;   // illegal transition
}
```

Three things changed:

- **Illegal combinations can't be stored.** There is no value of `OrderState` meaning "shipped and cancelled."
- **Every transition goes through one function.** "Can a voided order be shipped?" has one answer, in one place, and an illegal request fails loudly there instead of corrupting data downstream.
- **The diagram is the documentation.** One glance shows every legal path.

Persisting the state as one column also lets the database enforce it: `UPDATE orders SET state = 'Shipped' WHERE id = 981 AND state = 'Captured'` applies the transition only if the order is still in the expected state, and zero rows updated means someone else moved it first.

### Data That Only Exists in Some States

Some fields only make sense in some states: a tracking number only after shipping, a refund ID only after refunding. Optional fields on one struct reintroduce illegal combinations (a tracking number on an unshipped order). A `std::variant` with one struct per state makes each state carry exactly its own data:

```cpp
struct Captured { std::string payment_id; };
struct Shipped  { std::string payment_id; std::string tracking_number; };
struct Refunded { std::string payment_id; std::string refund_id; };
using OrderStatus = std::variant<Captured, Shipped, Refunded /* ... */>;
```

Reading a tracking number now requires holding a `Shipped`, so the compiler rejects code that asks an unshipped order for one.

---

## 3. Defining Errors Out of Existence

Every error a function can report is a path every caller must handle, and callers often get it wrong. Ousterhout's advice is to **define errors out of existence**: change the operation's definition so the error case becomes normal behavior.

| Error-producing definition | Redefined | Effect |
| --- | --- | --- |
| `erase(key)` throws `KeyNotFound` if the key is absent | "After `erase(key)`, `key` is not present" | Erasing a missing key succeeds as a no-op; callers stop wrapping every erase in a check |
| `substr(pos, len)` throws if `pos + len` passes the end | "Return the characters in the range that exist" | Asking for "the rest of the string" never fails |
| Deleting a file that a process still has open fails (Windows) | Unix: remove the name now; free the data when the last descriptor closes | Deletion never fails because of another process |

The redefinition must be honest: the new behavior has to be what callers actually want in that case. An `erase` that silently succeeds matches what almost every caller means by "make sure it's gone."

### Errors That Must Stay Loud

Some errors must never be masked, because hiding them corrupts state:

- A failed `fsync` on a write-ahead log: continuing means acknowledging writes that may not be durable. Crash instead.
- An invalid payment amount (negative, or in the wrong currency): accepting it moves money incorrectly.
- A checksum mismatch on stored data: returning the bytes anyway serves corrupted data as if it were fine.

The rule: mask an error when the masked behavior is a correct answer to what the caller meant; surface it loudly when continuing would make the system's state wrong.

---

## 4. Invariants in a Payments Ledger

A wallet service could store one balance per account and update it in place:

```sql
UPDATE accounts SET balance = balance - 50.00 WHERE id = 'alice';
```

One retried request, one bug, or one partial failure and the balance is wrong, with no record of how it got that way. Ledgers instead make three invariants structural.

### Double Entry: Every Movement Sums to Zero

Every movement of money is a **journal entry** made of two or more **ledger lines**, and the signed amounts in one entry **must sum to exactly zero**:

| `tx_id` | `account_id` | `amount_cents` | Meaning |
| --- | --- | --- | --- |
| `tx_901` | `alice` | −5000 | Debit Alice $50.00 |
| `tx_901` | `merchant_17` | +4850 | Credit the merchant $48.50 |
| `tx_901` | `platform_fees` | +150 | Credit the platform fee $1.50 |

Money can't be created or destroyed by a single entry: −5000 + 4850 + 150 = 0. An account's balance is the sum of its lines. A bug that writes one side without the other produces an entry that fails the zero-sum check before it commits.

### Integer Minor Units, Not Floating Point

```cpp
double total = 0.10 + 0.20;      // 0.30000000000000004
```

Binary floating point can't represent most decimal fractions exactly, so sums of prices drift by fractions of a cent, and those fractions accumulate over millions of transactions. Ledgers store amounts as **integers in the currency's minor unit**, such as `int64_t` cents, together with an ISO currency code (`USD`). $0.10 + $0.20 is `10 + 20 = 30` cents, exactly. Currencies differ in minor units (JPY has none, some have three), which is why the currency code travels with every amount.

### Append-Only: Reverse, Never Edit

A refund of `tx_901` doesn't delete or modify its lines. It **appends** a new entry that offsets them:

| `tx_id` | `account_id` | `amount_cents` | Meaning |
| --- | --- | --- | --- |
| `tx_902` | `alice` | +5000 | Return $50.00 to Alice |
| `tx_902` | `merchant_17` | −4850 | Take back the merchant's credit |
| `tx_902` | `platform_fees` | −150 | Take back the fee |

`tx_902` also sums to zero, both entries remain, and the history shows exactly what happened and when. An auditor, or an engineer debugging a complaint, can replay every balance from the lines. Editing rows in place would destroy that history, which is also why ledger tables usually forbid `UPDATE` and `DELETE` entirely.

---

## 5. Invariants, Placed Where They Can't Be Skipped

```mermaid
flowchart TB
    bad["Bug-prone design: flags, floats, in-place balances"] --> fix
    fix["Make illegal states unrepresentable"] --> sm["One state enum + one transition function"]
    fix --> var["Per-state data via std::variant"]
    fix --> led["Ledger: zero-sum entries, integer minor units, append-only reversals"]
    errors["Error paths"] --> define["Define errors out of existence when the masked result is correct"]
    errors --> loud["Fail loudly when continuing corrupts state: fsync, invalid amounts, bad checksums"]
```

Each technique moves a rule from "something every caller must remember" to "something the types, the transition function, or the data's own structure enforces." Rules enforced in one place are followed; rules remembered in many places eventually aren't.

---

## Further Reading

- John Ousterhout, *A Philosophy of Software Design*, 2nd edition, [local](../../../resources/books/philosophy-of-software-design.pdf): chapter 10 (define errors out of existence).
- Martin Fowler, ["Accounting Patterns"](https://martinfowler.com/eaaDev/AccountingNarrative.html) (accounts, entries, and reversal adjustments).
- [cppreference: `std::variant`](https://en.cppreference.com/w/cpp/utility/variant).

---

## Q&A

<!-- id: des-state-booleans-bad -->
<details>
<summary>Four order booleans (<code>is_paid</code>, <code>is_shipped</code>, <code>is_cancelled</code>, <code>is_refunded</code>) vs. one enum state machine?</summary>

Four booleans permit 16 mostly illegal states; one enum enforces only valid transitions.
</details>

<!-- id: des-state-transition-fn p1 -->
<details>
<summary>Why route every order state change through one <code>next(state, event)</code> function?</summary>

Legality is decided in one place, and illegal transitions fail loudly there.
</details>

<!-- id: des-state-cas-update -->
<details>
<summary>What does <code>UPDATE ... SET state = 'Shipped' WHERE id = ? AND state = 'Captured'</code> guarantee?</summary>

The transition applies only from the expected state; zero rows means it already moved.
</details>

<!-- id: des-state-variant p1 -->
<details>
<summary>How does a <code>std::variant</code> of per-state structs beat optional fields on one struct?</summary>

Each state carries only its own data, so illegal field combinations can't exist.
</details>

<!-- id: des-err-define-out p1 -->
<details>
<summary>What does "define errors out of existence" mean for <code>erase(key)</code> on a missing key?</summary>

Redefine it as "key absent afterward," so erasing a missing key is a no-op.
</details>

<!-- id: des-err-keep-loud -->
<details>
<summary>When must an error never be masked into normal behavior?</summary>

When continuing corrupts state: failed WAL `fsync`, invalid amounts, checksum mismatches.
</details>

<!-- id: des-case-pay-double-entry p1 -->
<details>
<summary>What is the core invariant of a double-entry payments ledger?</summary>

Every journal entry writes immutable debit and credit lines whose signed amounts sum to zero.
</details>

<!-- id: des-case-pay-minor-units -->
<details>
<summary>Why store ledger amounts as <code>int64_t</code> cents instead of <code>double</code>?</summary>

Avoids binary floating-point rounding errors while keeping exact arithmetic with an ISO currency code.
</details>

<!-- id: des-case-pay-immutable-reversal p1 -->
<details>
<summary>How do you refund or reverse a posted charge in an append-only ledger?</summary>

Never edit or delete rows; append a new offsetting journal entry summing to zero.
</details>

<!-- id: des-err-unix-unlink p2 -->
<details>
<summary>How does Unix define "delete a file another process has open" out of existence?</summary>

It removes the name now and frees the data when the last descriptor closes.
</details>

<!-- id: des-err-substr p2 -->
<details>
<summary>How does <code>substr(pos, len)</code> avoid a past-the-end error for <code>len</code>?</summary>

It returns whatever characters exist in the range instead of failing.
</details>

<!-- id: des-err-mask-rule p2 -->
<details>
<summary>When is masking an error into normal behavior correct?</summary>

When the masked result is what the caller actually meant.
</details>

<!-- id: des-case-pay-balance-derived p1 -->
<details>
<summary>How is an account's balance computed in a double-entry ledger?</summary>

As the sum of its ledger lines, so any balance can be replayed.
</details>

<!-- id: des-case-pay-currency-code p2 -->
<details>
<summary>Why does every ledger amount travel with an ISO currency code?</summary>

Minor units differ by currency: JPY has none, and some have three.
</details>

<!-- id: des-case-pay-no-update p2 -->
<details>
<summary>Why do ledger tables usually forbid <code>UPDATE</code> and <code>DELETE</code>?</summary>

Edits destroy the history auditors use to replay every balance.
</details>

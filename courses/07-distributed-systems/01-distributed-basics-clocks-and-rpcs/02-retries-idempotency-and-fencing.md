# Retries, Idempotency, and Fencing

A timed-out call has an unknown outcome, so a correct client must be able to try again, and a correct server must survive receiving the same request twice. This lesson builds the three tools that make that safe: retry schedules that don't stampede a struggling server, idempotency that turns "at least once" into "effectively once," and fencing tokens that stop a client who no longer holds a lock from writing anyway.

---

## 1. A Thousand Clients Retry Together

The payment service has a two-second outage. 1,000 clients each have a request time out at the same moment, and each retries with plain exponential backoff: after 1 s, then 2 s, then 4 s.

| Time after outage | Retries arriving | What the recovering server sees |
| --- | --- | --- |
| 1 s | 1,000 within a few ms | A spike while still warming up; most fail |
| 3 s (1 + 2) | 1,000 within a few ms | Another spike, just as it recovers |
| 7 s (1 + 2 + 4) | 1,000 within a few ms | Another spike |

Every client started its timer at the same instant, so every retry lands in the same instant: synchronized waves that knock the server back over each time it gets up. This is a **retry storm**, and the backoff schedule alone made it.

---

## 2. Backoff, Jitter, and Budgets

### Exponential Backoff With Full Jitter

**Exponential backoff** doubles the wait after each failure, up to a cap: attempt $k$ waits up to $\min(\text{cap}, \text{base} \cdot 2^k)$. **Full jitter** then picks the actual sleep uniformly at random from zero up to that bound:

$$\text{sleep}_k = \text{uniform}\left(0,\ \min(\text{cap},\ \text{base} \cdot 2^k)\right)$$

Rerun the storm with base 1 s and full jitter:

| Retry | Window | 1,000 clients spread over it | Average arrival rate |
| --- | --- | --- | --- |
| 1st | 0–1 s | Uniformly | ~1,000 per second |
| 2nd | 0–2 s after each first retry | Uniformly | ~500 per second |
| 3rd | 0–4 s after each second retry | Uniformly | ~250 per second |

The same number of retries now arrives as a smooth, falling rate the server can absorb, instead of three walls.

### Retry Budgets and Amplification

Retries multiply load exactly when the system is weakest. In a call tree four services deep, where each layer retries a failed call 3 times (4 attempts in total), one user request that fails at the bottom becomes:

$$4 \times 4 \times 4 \times 4 = 4^4 = 256 \text{ calls to the bottom service}$$

The bottom service is presumably failing because it is overloaded, and 256× the load guarantees it stays that way. Two rules contain it:

- **Retry at one layer**, usually the edge or the client, not at every hop.
- **A retry budget**: cap retries at a fixed fraction of normal traffic across the client fleet, say 10%. When more than 10% of calls are failing, the extra retries are dropped instead of sent.

### Retry Only What Can Succeed

A timeout, a reset connection, `503 Service Unavailable`, or `429 Too Many Requests` (after waiting as long as its `Retry-After` header says) may succeed next time. A `400 Bad Request` or `403 Forbidden` will fail identically forever; retrying it only adds load.

### Propagate Deadlines

A user request has a 1-second budget. It spends 700 ms in service A, then calls service B with B's default 5-second timeout. B works for 3 seconds on an answer the user stopped waiting for 2.7 seconds earlier. Sending the **remaining** budget with each downstream call ("300 ms left") lets B give up as soon as nobody is waiting. gRPC carries deadlines in request metadata for exactly this.

---

## 3. Idempotency

Retrying turns every call into **at-least-once** delivery: a call that timed out may already have run, so the retry can execute it a second time. That is only safe if the operation is **idempotent**: applying it twice leaves the same state as applying it once.

| Operation | Naturally idempotent? | Why |
| --- | --- | --- |
| `PUT /users/7 {name: "Ada"}` | Yes | Setting a fixed value twice leaves the same value |
| `DELETE /sessions/42` | Yes | The second delete finds it already gone |
| `POST /charges {amount: 50}` | No | Each execution charges another $50 |
| `UPDATE balance = balance + 50` | No | Each execution adds 50 again |

### Making a Non-Idempotent Call Safe

The client generates a unique **idempotency key** before the first attempt and sends the same key on every retry. Replicated state machines use a `(client_id, seq_no)` pair instead: each client numbers its requests 1, 2, 3, and so on. The server keeps a table of results:

| `client_id` | Last applied `seq_no` | Cached result |
| --- | --- | --- |
| `c-17` | 41 | `{charge_id: 9921, status: ok}` |
| `c-23` | 7 | `{charge_id: 9877, status: ok}` |

Trace client `c-17` sending request 42, timing out, and retrying:

| Step | Request | Table check | Action |
| --- | --- | --- | --- |
| 1 | `(c-17, 42)`: charge $50 | 42 > 41: new | Charge; atomically set row to `(42, {charge_id: 9930})` |
| 2 | Reply lost; client times out | — | — |
| 3 | Retry `(c-17, 42)` | 42 = 42: duplicate | Return the cached `{charge_id: 9930}` without charging |

The critical word in step 1 is **atomically**. The charge and the table update must commit in the same database transaction, or in the same replicated log entry. If they were separate writes, a crash between them would leave a charge with no record of the key, and the retry would charge again; or a recorded key with no charge, and the retry would report success for money never moved.

---

## 4. Locks, Pauses, and Fencing Tokens

A **lease** is a lock that expires: a lock service grants it for, say, 10 seconds, so a holder that crashes can't block everyone forever. A client holding a lease on a file in storage does the obvious thing before writing:

```cpp
if (lease.still_valid()) {     // checked against the monotonic clock
    storage.write(file, data); // ...but when does this actually arrive?
}
```

The check doesn't help, because a client can freeze at any instant: a stop-the-world GC pause, a swap stall, a VM being live-migrated, or a packet stuck in a queue. A pause between the check and the write's arrival at storage is enough:

```mermaid
sequenceDiagram
    participant C1 as Client 1
    participant L as Lock service
    participant S as Storage
    participant C2 as Client 2
    C1->>L: acquire lease
    L-->>C1: granted, token 33
    Note over C1: checks lease: valid. Then a 15 s GC pause
    C2->>L: acquire lease (C1's expired)
    L-->>C2: granted, token 34
    C2->>S: write, token 34
    S-->>C2: ok (highest seen = 34)
    C1->>S: write, token 33 (stale)
    S-->>C1: rejected: 33 < 34
```

A **fencing token** is a number that increases with every grant: 33 to client 1, 34 to client 2. Every write carries its token. The **storage** tracks the highest token it has accepted and rejects any write with a lower one. Client 1's write arrives with 33 after 34 was seen, so it is refused, no matter how long client 1 was paused or what its own clock says.

Two details make this work:

- **The resource itself must check.** The lock service can't stop a paused client's packet already in flight; only the storage receiving the write can. A lease without a token check at the resource is an efficiency optimization (it usually prevents duplicate work), never a correctness guarantee.
- **Tokens come from a linearizable source.** A consensus system already has a natural one: Raft's term or log index, or ZooKeeper's transaction ID (`zxid`) on the lock node.

---

## 5. A Safe Remote Write

```mermaid
flowchart LR
    client["Client: idempotency key or (client_id, seq_no)"] -->|"deadline, full-jitter backoff, retry budget"| svc["Service"]
    svc --> dedup{"Key already applied?"}
    dedup -- "yes" --> cached["Return cached result"]
    dedup -- "no" --> tx["One atomic commit: state change + key + result"]
    tx -->|"write with fencing token"| store["Storage: reject token < highest seen"]
```

Retries recover from lost requests, jitter and budgets keep retries from becoming an attack, idempotency keys make the duplicates harmless, and fencing tokens make sure that the only writer storage listens to is the current one.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 9 ("Process Pauses," "Distributed Locks and Leases," fencing tokens), chapter 8 ("Exactly-Once Message Processing Revisited").
- Marc Brooker, ["Exponential Backoff and Jitter"](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/), AWS Architecture Blog.
- Amazon Builders' Library, ["Making retries safe with idempotent APIs"](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/).
- Martin Kleppmann, ["How to do distributed locking"](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html).

---

## Q&A

<!-- id: ds-retry-jitter-why p1 -->
<details>
<summary>Why add random jitter to exponential backoff?</summary>

Spreads retries smoothly instead of hammering a recovering server in synchronized waves.
</details>

<!-- id: ds-retry-full-jitter p2 -->
<details>
<summary>What sleep range does full jitter sample on retry attempt <code>k</code>?</summary>

Uniform random in `[0, min(cap, base * 2^k)]`.
</details>

<!-- id: ds-retry-amplification -->
<details>
<summary>Retrying 3 times at each of 4 nested RPC layers turns 1 failing call into how many?</summary>

4^4 = 256 downstream calls, triggering cascading overload.
</details>

<!-- id: ds-retry-budget p1 -->
<details>
<summary>What is a client-fleet retry budget?</summary>

A cap on total extra retry traffic (e.g., 10%) to protect overloaded backends.
</details>

<!-- id: ds-retry-what-to-retry -->
<details>
<summary>Which failures should a client retry, and which never?</summary>

Retry timeouts, resets, `503`, and `429` (after `Retry-After`); never `400` or `403`.
</details>

<!-- id: ds-retry-deadline-prop p1 -->
<details>
<summary>Why propagate the remaining RPC deadline down a call tree?</summary>

So downstream servers abort work once the original caller has already given up.
</details>

<!-- id: ds-idem-definition -->
<details>
<summary>What makes an operation idempotent under at-least-once retries?</summary>

Applying it multiple times leaves the exact same state as applying it once.
</details>

<!-- id: ds-idem-natural-examples -->
<details>
<summary>Why is <code>PUT /users/7 {name: "Ada"}</code> naturally idempotent while <code>POST /charges</code> is not?</summary>

Setting a fixed value repeats identically; creating a charge bills again on every retry.
</details>

<!-- id: ds-idem-key-storage -->
<details>
<summary>Where must a server store an idempotency key to prevent double execution across crashes?</summary>

Atomically in the same transaction or replicated log entry as the state mutation.
</details>

<!-- id: ds-fence-client-check-fails p1 -->
<details>
<summary>Why can a client still corrupt storage after verifying its lease right before writing?</summary>

A GC pause, swap stall, or network delay can strike between check and write.
</details>

<!-- id: ds-fence-token-mechanism p1 -->
<details>
<summary>How does storage use a fencing token to block a zombie lock holder?</summary>

Tracks the highest monotonic token accepted and rejects any write carrying a lower token.
</details>

<!-- id: ds-fence-without-storage p1 -->
<details>
<summary>What guarantee does a distributed lease give if storage never checks fencing tokens?</summary>

Only an efficiency optimization, never a correctness guarantee against stale writes.
</details>

<!-- id: ds-fence-token-source p2 -->
<details>
<summary>What can serve as a fencing token in a consensus-backed lock service?</summary>

A value that grows with every grant: Raft's term or log index, ZooKeeper's `zxid`.
</details>

# Partial Failure, Failure Models, and Clocks

On one machine, a function call either returns or takes the whole process down with it, and every thread reads the same clock. Across a network, a request can vanish, run twice, or run while the caller decides it failed, and every machine's clock tells a slightly different time. This lesson builds the model of partial failure from one timed-out call, names the failure and timing assumptions every distributed algorithm states, and then replaces wall clocks with clocks that track cause and effect.

---

## 1. A Payment That Timed Out

A checkout service calls the payment service to charge $50, with a 2-second timeout. Two seconds pass with no reply. What happened on the payment server?

```mermaid
flowchart LR
    C["Checkout sends charge($50)"] --> S["Payment server"]
    C -. "(1) request lost in the network" .-> X1["Never arrived"]
    S -. "(2) server crashed before running it" .-> X2["Never ran"]
    S -. "(3) server charged, crashed before replying" .-> X3["Ran, no reply"]
    S -. "(4) server charged; reply lost or delayed by a GC pause" .-> X4["Ran, reply late"]
```

| Case | Was the card charged? | What checkout sees |
| --- | --- | --- |
| 1. Request lost | No | Timeout |
| 2. Crashed before running | No | Timeout |
| 3. Crashed after charging | **Yes** | Timeout |
| 4. Reply lost or late | **Yes** | Timeout |

All four look identical from the caller's side. Retrying fixes cases 1 and 2 and double-charges in cases 3 and 4; not retrying loses the sale in cases 1 and 2. No amount of cleverness in checkout can tell them apart, because the information it would need is on the other side of the failure.

---

## 2. Local Calls vs. Remote Calls

| Property | Local function call | Remote call over a network |
| --- | --- | --- |
| Latency | Nanoseconds, predictable | Microseconds to tens of seconds, unbounded |
| Failure | All-or-nothing: the process crashes as a whole | **Partial**: one node or link fails while the rest keep running |
| Delivery | Exactly once | Lost, delayed, duplicated, or reordered |
| Time | One clock | A separate, drifting clock on every machine |

**Partial failure** is the defining property: some nodes work, some have crashed, some are merely slow, and from outside, "crashed" and "slow" look the same.

### RPCs Hide the Network, Which Is the Problem

A **remote procedure call** (RPC) wraps a network exchange to look like a function call. Generated code does the wrapping:

```mermaid
flowchart LR
    A["Caller"] --> B["Client stub: serialize arguments"] --> C["Transport + deadline"] --> D["Server skeleton: deserialize, call handler"] --> E["Handler"]
    E --> F["Skeleton: serialize reply"] --> C
```

The **client stub** turns a call into bytes on the wire; the **server skeleton** turns bytes back into a call, invokes the handler, and serializes the reply. Because the stub looks exactly like a local function, the classic bugs come from treating it like one: an RPC inside a tight loop (a thousand round trips), no deadline (a thread waits forever on a hung server), or assuming a thrown timeout means nothing happened (section 1, cases 3 and 4). Every RPC needs an explicit deadline, a bounded payload, and a retry policy that matches whether the operation is safe to repeat.

---

## 3. Failure and Timing Models

A distributed algorithm is only correct relative to stated assumptions about what can fail and how long things take. A proof that holds in one model breaks in another.

| Dimension | Model | Meaning |
| --- | --- | --- |
| Node faults | **Crash-stop** | A failed node halts forever and never sends anything again |
| Node faults | **Crash-recovery** | A node crashes and later restarts, remembering only what it had durably written to disk |
| Node faults | **Byzantine** | A node can lie, forge messages, or send different values to different peers |
| Timing | **Synchronous** | Message delay and processing speed have a known upper bound |
| Timing | **Asynchronous** | No bound at all: a message can take arbitrarily long |
| Timing | **Partially synchronous** | Usually bounded, with occasional periods of unbounded delay |

Data-center systems such as Raft, etcd, and replicated databases assume **crash-recovery nodes in a partially synchronous network**. That choice splits correctness into two properties:

- **Safety** (nothing bad ever happens, such as two leaders or a lost committed write) must hold even during arbitrary delays.
- **Liveness** (something good eventually happens, such as electing a leader) is only promised once delays settle down.

Crash-recovery is also why Raft must write certain fields to disk before replying: after a restart, anything not on disk never happened.

Tolerating Byzantine faults is much more expensive. Surviving $f$ crash faults needs $2f + 1$ nodes, so a majority always survives; surviving $f$ Byzantine faults needs at least $3f + 1$, plus many more messages per decision. It is reserved for mutually untrusting participants, such as blockchains, and for hardware where bit flips can make a node behave arbitrarily.

### Detecting Failure With Timeouts

In an asynchronous network, a crashed node and a slow one are indistinguishable, so failure detectors use timeouts, and every timeout is a guess:

| Timeout | Fails how |
| --- | --- |
| Short (say 500 ms) | A brief GC pause or network hiccup triggers a false failover: a new leader is elected while the old one is still alive |
| Long (say 30 s) | A real crash leaves the system without a leader, or a client waiting, for 30 seconds |

---

## 4. Two Clocks on Every Machine

| Clock | OS source | Can jump backward? | Use it for |
| --- | --- | --- | --- |
| **Wall clock** (time of day) | `CLOCK_REALTIME`, `std::chrono::system_clock` | Yes: NTP can step it, an operator can set it | Human-readable timestamps, logs, certificate expiry |
| **Monotonic clock** | `CLOCK_MONOTONIC`, `std::chrono::steady_clock` | Never | Elapsed time: timeouts, leases, latency measurement |

A lease that expires "at wall-clock time T" breaks when NTP steps the clock back by two seconds: the lease lasts two seconds longer than intended. Durations must come from the monotonic clock.

### Wall Clocks Disagree Across Machines

Server clocks are quartz oscillators that drift by roughly 10–50 parts per million, several seconds per day if left alone. NTP synchronization over a network bounds the error to milliseconds at best, and much worse when the network is congested.

That breaks **last-write-wins** (LWW) conflict resolution, where each write is stamped with the writer's wall clock and the highest timestamp wins. Node A's clock runs 2 seconds fast:

| Real time | Event | Stamp | Value kept by LWW |
| --- | --- | --- | --- |
| 10:00:00.000 | A writes `x = 1` | 10:00:02.000 (A is fast) | `1` |
| 10:00:01.000 | B writes `x = 2` | 10:00:01.000 | still `1`: B's stamp is lower |

B's write happened a full second later and was silently discarded. Nothing errors, nothing logs a conflict: the write just disappears.

---

## 5. Logical Clocks

Ordering events correctly doesn't need real time; it needs **causality**. Event A **happened before** event B (written $A \to B$) if A came first on the same node, or A was the sending of a message whose receipt preceded B, or some chain of those links them. Events with no such chain in either direction are **concurrent**.

### Lamport Clocks

Each node keeps one integer counter $c$:

1. Before each local event (including sending), increment $c$.
2. Attach $c$ to every message sent.
3. On receiving a message stamped $m$, set $c = \max(c, m) + 1$.

This guarantees that if $A \to B$ then $L(A) < L(B)$. The converse fails: $L(A) < L(B)$ does not mean A caused B, because concurrent events also get ordered numbers. Lamport clocks give a total order consistent with causality, but they can't detect concurrency.

### Vector Clocks

Each node keeps an array of $N$ counters, one per node. A node increments its own entry for each event, attaches the whole vector to messages, and on receipt takes the element-wise maximum, then increments its own entry. Then:

- $A \to B$ exactly when every entry of $V_A \le V_B$ and at least one is strictly less.
- If neither vector dominates the other, A and B are **concurrent**.

### Both, Traced

Two nodes, A and B. A writes `x = 1` and sends the update to B; before that message arrives, B independently writes `x = 2`; then B receives A's message, and later writes `x = 3`:

| Event | Lamport $L$ | Vector $[A, B]$ |
| --- | --- | --- |
| a1: A writes `x = 1`, then sends | 1 | [1, 0] |
| b1: B writes `x = 2` | 1 | [0, 1] |
| b2: B receives A's message (stamp 1, [1, 0]) | max(1, 1) + 1 = 2 | max([0, 1], [1, 0]) = [1, 1], then own + 1 → [1, 2] |
| b3: B writes `x = 3` | 3 | [1, 3] |

Compare pairs:

| Pair | Lamport says | Vector says | Truth |
| --- | --- | --- | --- |
| a1 vs. b1 | 1 = 1: a tie, broken arbitrarily by node ID | [1, 0] vs. [0, 1]: neither dominates, **concurrent** | Concurrent: a real conflict on `x` |
| a1 vs. b3 | 1 < 3 | [1, 0] ≤ [1, 3]: a1 → b3 | a1 happened before b3 |

The vector clock caught the conflict between `x = 1` and `x = 2`, so the system can keep both versions or ask the application to merge them. The Lamport clock silently picked one.

Vector clocks cost one counter per node in every message and every stored version, which grows awkward with many nodes. A **hybrid logical clock** (HLC) combines a physical timestamp with a small logical counter: its values stay close to wall time, so they are readable and roughly comparable, while still never violating causality. CockroachDB uses HLCs to order transactions.

---

## 6. Generating Unique IDs Without Coordination

Many nodes need to mint unique IDs, such as order IDs or short-URL codes, without asking a central server for each one. Hashing the content (say, a URL) and truncating it invites collisions, and every collision forces a database lookup to detect it. Two coordination-free schemes:

**Snowflake IDs** (Twitter) pack a 64-bit integer:

| Bits | Field | Meaning |
| --- | --- | --- |
| 41 | Milliseconds since a custom epoch | About 69 years of timestamps |
| 10 | Machine ID | Up to 1,024 generators |
| 12 | Sequence | Up to 4,096 IDs per millisecond per machine |

**UUIDv7** puts a 48-bit Unix-millisecond timestamp in front of random bits, in the standard 128-bit UUID format.

Both are unique by construction (no collision check on the write path) and roughly time-ordered, which keeps B+ tree inserts near the right edge of the index. Both depend on clocks only for ordering, not uniqueness, though a Snowflake generator must refuse to issue IDs if its clock jumps backward, or it could repeat a timestamp-sequence pair.

To turn such an ID into a short URL code, encode it in **Base62** (`0–9`, `a–z`, `A–Z`). Seven Base62 characters give $62^7 \approx 3.5 \times 10^{12}$ codes: enough for 100 million new URLs a day for 10 years ($3.65 \times 10^{11}$) with about 10× headroom.

---

## 7. What You Can and Can't Know

```mermaid
flowchart TB
    call["Remote call"] --> to{"Reply before deadline?"}
    to -- "yes" --> ok["Known outcome"]
    to -- "no" --> amb["Ambiguous: lost, not run, ran and crashed, or ran and slow"]
    amb --> model["Algorithms state a model: crash-recovery + partial synchrony"]
    model --> safe["Safety under any delay"]
    model --> live["Liveness once delays settle"]
    clocks["Wall clocks drift and jump"] --> lww["LWW silently drops writes"]
    clocks --> logical["Lamport: causal total order; vector: detects concurrency; HLC: both, near wall time"]
```

A distributed system can never learn the outcome of a timed-out call, never trust a timeout to mean "dead," and never order events by comparing two machines' wall clocks. Each of those limits is permanent; correct systems are built by designing around them, starting with making a retried call safe.

---

## Further Reading

- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 9 ("Faults and Partial Failures," "Unreliable Networks," "Unreliable Clocks," "System Model and Reality"), chapter 10 ("ID Generators and Logical Clocks").
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 8 (introduction to distributed systems, fallacies, failure models), chapter 9 (failure detection).
- Leslie Lamport, ["Time, Clocks, and the Ordering of Events in a Distributed System"](https://lamport.azurewebsites.net/pubs/time-clocks.pdf), CACM 1978.
- Kulkarni et al., ["Logical Physical Clocks"](https://cse.buffalo.edu/tech-reports/2014-04.pdf) (hybrid logical clocks).

---

## Q&A

<!-- id: ds-rpc-partial-failure -->
<details>
<summary>How does partial failure in a network differ from a local function crash?</summary>

One node or link fails alone while the rest of the system keeps running.
</details>

<!-- id: ds-rpc-timeout-ambiguous -->
<details>
<summary>After an RPC times out, why can't the caller assume the server never ran it?</summary>

The server may have executed it and crashed before replying, or the reply was lost.
</details>

<!-- id: ds-rpc-timeout-four-causes p1 -->
<details>
<summary>What are the four indistinguishable causes of an RPC timeout?</summary>

Request lost, server crashed before running, crashed before replying, or delayed/lost reply.
</details>

<!-- id: ds-rpc-stub-role p2 -->
<details>
<summary>RPC client stub vs. server skeleton: what does each do?</summary>

Stub serializes calls onto the wire; skeleton deserializes, invokes the handler, and serializes replies.
</details>

<!-- id: ds-model-crash-stop-vs-recovery p1 -->
<details>
<summary>Crash-stop vs. crash-recovery: what state survives a crash-recovery restart?</summary>

Only state durably persisted to disk before the crash.
</details>

<!-- id: ds-model-crash-vs-byzantine p1 -->
<details>
<summary>Crash-recovery vs. Byzantine faults: what can a Byzantine node do?</summary>

Lie, forge messages, or send conflicting values instead of merely halting.
</details>

<!-- id: ds-model-async-timing p2 -->
<details>
<summary>What timing assumption does a purely asynchronous network model make?</summary>

Zero upper bound on message delivery delay or node processing speed.
</details>

<!-- id: ds-model-partial-sync p1 -->
<details>
<summary>Under partial synchrony, what holds during unbounded delays vs. after delays stabilize?</summary>

Safety always holds under arbitrary delays; liveness resumes once delays eventually stabilize.
</details>

<!-- id: ds-model-bft-quorum p1 -->
<details>
<summary>Minimum nodes needed to tolerate f crash faults vs. f Byzantine faults?</summary>

2f + 1 nodes for crash faults; at least 3f + 1 nodes for Byzantine faults.
</details>

<!-- id: ds-failure-detector-tradeoff p1 -->
<details>
<summary>Short vs. long failure-detection timeouts: what breaks at each extreme?</summary>

Short triggers false failovers on brief slowdowns; long extends recovery during real crashes.
</details>

<!-- id: ds-clock-wall-vs-monotonic -->
<details>
<summary>Why measure lease timeouts with <code>CLOCK_MONOTONIC</code> instead of <code>CLOCK_REALTIME</code>?</summary>

`CLOCK_REALTIME` can jump backward or forward on NTP steps; `CLOCK_MONOTONIC` never jumps.
</details>

<!-- id: ds-clock-quartz-drift p2 -->
<details>
<summary>Roughly how fast do server quartz clocks drift without synchronization?</summary>

10 to 50 ppm—drifting several seconds per day.
</details>

<!-- id: ds-clock-lww-risk -->
<details>
<summary>Why does wall-clock last-write-wins across servers silently lose writes?</summary>

A later write from a slower clock gets a lower timestamp and is discarded.
</details>

<!-- id: ds-clock-lamport-rule p1 -->
<details>
<summary>How does a node update its Lamport clock <code>c</code> upon receiving message timestamp <code>m</code>?</summary>

Set `c = max(c, m) + 1`.
</details>

<!-- id: ds-clock-lamport-limit p1 -->
<details>
<summary>If Lamport timestamps show <code>L(A) &lt; L(B)</code>, does that prove A caused B?</summary>

No; causal order implies `L(A) < L(B)`, but concurrent events also receive ordered timestamps.
</details>

<!-- id: ds-clock-vector-detect p1 -->
<details>
<summary>How does a vector clock detect two concurrent conflicting writes?</summary>

Neither vector has every entry less than or equal to the other's.
</details>

<!-- id: ds-clock-hlc p2 -->
<details>
<summary>What does a Hybrid Logical Clock (HLC) combine?</summary>

Physical wall time and a logical counter to stay near real time while preserving causality.
</details>

<!-- id: ds-clock-snowflake p1 -->
<details>
<summary>What three fields pack into a 64-bit Snowflake ID?</summary>

41-bit millisecond timestamp, 10-bit machine ID, 12-bit per-millisecond sequence.
</details>

<!-- id: des-case-url-id-gen p1 -->
<details>
<summary>Why Base62-encode Snowflake or range-allocated IDs instead of hashing URLs?</summary>

Guarantees uniqueness with zero hash-collision DB lookups on the write path.
</details>

<!-- id: des-case-url-base62 p2 -->
<details>
<summary>How many unique codes does a 7-character Base62 string provide?</summary>

62^7 ≈ 3.5 trillion codes—10× headroom for 100M URLs/day over 10 years.
</details>

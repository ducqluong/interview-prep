# Compare-and-Swap, ABA, and Lock-Free Memory Reclamation

A lock-free data structure updates shared state without ever making one thread wait for another to release a lock. The tool is one atomic instruction, compare-and-swap, used in a retry loop. This lesson builds a lock-free stack with it, breaks the stack with the ABA problem, and then faces the harder problem underneath: when is it safe to free a node?

---

## 1. A Stack Without a Lock

A linked-list stack has one shared variable: `head`. Pushing means "point the new node at the current head, then make it the head." With a mutex that is trivial. Without one, two threads pushing at once can both read the same old head, and one push silently disappears.

The fix is to make the final step conditional: install the new head **only if `head` hasn't changed since I read it**.

```cpp
struct Node { int value; Node* next; };
std::atomic<Node*> head{nullptr};

void push(Node* n) {
    n->next = head.load(std::memory_order_relaxed);
    while (!head.compare_exchange_weak(n->next, n,
               std::memory_order_release,      // on success: publish n's fields
               std::memory_order_relaxed)) {   // on failure: just retry
        // n->next now holds the current head; loop and try again
    }
}
```

---

## 2. Compare-and-Swap, Step by Step

`head.compare_exchange_weak(expected, desired)` does this as one indivisible step:

- If `head == expected`: write `desired` into `head`, return `true`.
- Otherwise: copy the current `head` into `expected`, return `false`.

That second rule is why the loop body is empty. A failed CAS has already refreshed `n->next` with the latest head, so the next attempt is ready.

Trace two threads pushing at once onto a stack whose head is node `C`:

| Step | Thread 1: push `A` | Thread 2: push `B` | `head` |
| --- | --- | --- | --- |
| 1 | `A->next = C` | | `C` |
| 2 | | `B->next = C` | `C` |
| 3 | | CAS(`C` → `B`): `head == C`, succeeds | `B` |
| 4 | CAS(`C` → `A`): `head` is `B`, fails; `A->next = B` | | `B` |
| 5 | CAS(`B` → `A`): succeeds | | `A` → `B` → `C` |

No update is lost, and no thread ever waited for another: thread 1 just retried.

### `weak` vs. `strong`

`compare_exchange_weak` is allowed to fail **spuriously**: return `false` even though `head == expected`. On ARM, CAS is built from a load-linked / store-conditional pair (or LL/SC), and the store-conditional can fail if anything disturbs the cache line, even an unrelated write to it. `compare_exchange_strong` hides that by looping internally.

Inside a retry loop, a spurious failure just costs one more iteration, so `weak` avoids a redundant inner loop. Use `strong` when a failed CAS leads somewhere other than a retry.

---

## 3. Pop, and the ABA Problem

Popping reads the head, reads its `next`, and swings `head` to that `next`:

```cpp
Node* pop() {
    Node* old = head.load(std::memory_order_acquire);
    while (old && !head.compare_exchange_weak(old, old->next,
                      std::memory_order_acq_rel,
                      std::memory_order_acquire)) {}
    return old;     // caller frees it later... somehow
}
```

CAS checks only that `head` holds the **same value**, not that nothing happened in between. Trace a stack `A → B → C`, where freed nodes can be reused by the allocator:

| Step | Thread 1: `pop()` | Thread 2 | Stack |
| --- | --- | --- | --- |
| 1 | `old = A`, reads `old->next = B`; preempted before its CAS | | `A → B → C` |
| 2 | | Pops `A`, pops `B`, frees `B` | `C` |
| 3 | | Pushes a new node; allocator reuses `A`'s address | `A → C` |
| 4 | CAS(`A` → `B`): `head == A`, **succeeds** | | `head = B`, a freed node |

The head went `A → B → C → A`, and the CAS couldn't tell. Thread 1 installed a pointer to freed memory, and the next pop reads garbage. This is the **ABA problem**: a value changed from A to something else and back to A between a thread's read and its CAS.

### Fix 1: Version Tags

Pair the pointer with a counter that every successful update increments, and CAS both together:

```cpp
struct TaggedPtr { Node* ptr; uint64_t tag; };
std::atomic<TaggedPtr> head;      // 16 bytes: needs a double-width CAS (cmpxchg16b on x86-64)
```

At step 4, `head` is `{A, tag 3}` but thread 1 expected `{A, tag 0}`, so the CAS fails. An alternative packs a small tag into the unused high bits of a 64-bit pointer (x86-64 user addresses use only 48 bits).

### Fix 2: Never Reuse Memory Too Early

ABA needs `A`'s address to come back while thread 1 still holds it. If no node is freed (and so never reused) while any thread might still hold a pointer to it, the address can't return. That is the reclamation problem, and it has to be solved anyway.

---

## 4. Why `pop()` Can't Just `delete`

Look again at step 1 of the trace: thread 1 holds `old = A` and is about to read `old->next`. If thread 2 pops `A` and immediately `delete`s it, thread 1's read of `old->next` is a use-after-free. Without ABA, a lock-free structure still can't free a node the instant it is unlinked.

Garbage-collected languages get this for free: a node lives as long as any thread references it. C++ needs an explicit **safe memory reclamation** scheme:

| Scheme | Idea | Read cost | Memory bound |
| --- | --- | --- | --- |
| **Hazard pointers** | Before dereferencing a node, a thread publishes its address in its own "hazard" slot. A retired node is freed only when no slot names it | A store plus a fence per protected pointer | Bounded: at most (threads × slots) nodes stay unfreed |
| **Epoch-based reclamation** | Threads announce entering and leaving a read region, tagged with a global epoch. A node retired in epoch e is freed once every thread has moved past e | Nearly free | Unbounded if a thread stalls |
| **RCU** (read-copy-update) | Readers run with no atomic writes at all. A writer publishes a new version, waits a grace period until every reader that might see the old one has finished, then frees it | Free | Grows during long grace periods |

The epoch trade-off is worth stating precisely. One thread that stalls inside a read region, preempted or stuck on a page fault, pins its epoch. No thread can then free anything retired since, and memory grows until it resumes. Hazard pointers pay a fence on every read to avoid exactly that.

RCU is the Linux kernel's workhorse for read-mostly data such as routing tables and the list of loaded modules, where readers vastly outnumber writers and readers must never block.

---

## 5. Progress Guarantees

"Lock-free" is a precise claim about progress, not about speed:

| Guarantee | Meaning | Example |
| --- | --- | --- |
| **Blocking** | A stalled thread can stop everyone | A mutex whose holder is descheduled |
| **Lock-free** | Some thread always completes in a finite number of steps; an individual thread may retry forever | The CAS stack: a failed CAS means another thread succeeded |
| **Wait-free** | Every thread completes in a bounded number of its own steps | `fetch_add` on hardware with an atomic add instruction |

The CAS stack is lock-free because a CAS can only fail when another thread's CAS succeeded. Some thread always makes progress. An unlucky thread can still lose the race indefinitely.

### Lock-Free Is Not Automatically Fast

Under heavy contention, CAS loops retry, and every attempt still needs the cache line holding `head` exclusively. With 32 threads, the line bounces between cores and most attempts fail. A good mutex makes losers sleep instead of spinning on the line, and sharding removes the shared line altogether; either often beats a lock-free structure in throughput.

Lock-free code earns its complexity where a thread must never wait for another:

- signal handlers, which can't take a lock the interrupted code may hold,
- real-time audio and control loops, which can't risk a descheduled lock holder,
- kernel paths that run with preemption or interrupts disabled,
- the **single-producer, single-consumer (SPSC) ring buffer**, simple enough to write by hand.

### The SPSC Ring Needs No CAS

```cpp
template <typename T, size_t N>          // N is a power of two
struct SpscRing {
    T slots[N];
    std::atomic<size_t> head{0};         // written only by the consumer
    std::atomic<size_t> tail{0};         // written only by the producer

    bool push(const T& v) {              // producer thread only
        size_t t = tail.load(std::memory_order_relaxed);
        if (t - head.load(std::memory_order_acquire) == N) return false;   // full
        slots[t & (N - 1)] = v;
        tail.store(t + 1, std::memory_order_release);   // publish the slot
        return true;
    }

    bool pop(T& out) {                   // consumer thread only
        size_t h = head.load(std::memory_order_relaxed);
        if (tail.load(std::memory_order_acquire) == h) return false;       // empty
        out = slots[h & (N - 1)];
        head.store(h + 1, std::memory_order_release);   // free the slot
        return true;
    }
};
```

Each index has exactly one writer, so no two threads ever race to update the same variable, and no CAS is needed. The release store of `tail` publishes the slot's contents to the consumer's acquire load; the release store of `head` tells the producer the slot is free to overwrite. The operations are wait-free.

---

## 6. The Whole Picture

```mermaid
flowchart TB
    cas["CAS retry loop: install new value only if unchanged"] --> lf["Lock-free structure"]
    lf --> aba{"Can a freed address come back?"}
    aba -- "yes" --> abafix["ABA: stale CAS succeeds"]
    abafix --> tag["Fix: version tag + double-width CAS"]
    abafix --> smr["Fix: safe memory reclamation"]
    lf --> uaf["Popped node may still be read by another thread"]
    uaf --> smr
    smr --> hp["Hazard pointers: bounded memory, fence per read"]
    smr --> ebr["Epochs: cheap reads, one stalled thread blocks frees"]
    smr --> rcu["RCU: free reads, writers wait a grace period"]
    lf --> perf{"Heavily contended?"}
    perf -- "yes" --> mutex["Mutex or sharding often wins"]
    perf -- "no, or must never block" --> keep["Lock-free earns its cost"]
```

CAS makes updates safe without locks, but it compares values, not histories. Every pointer-based lock-free structure therefore needs a reclamation scheme, both to avoid reading freed nodes and to keep freed addresses from returning as ABA.

---

## Further Reading

- *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): §7.1–7.3 (definitions and consequences, lock-free stack, hazard pointers, reference counting, guidelines for lock-free structures).
- Mara Bos, [*Rust Atomics and Locks*](https://marabos.nl/atomics/): chapters 8 (operating system primitives) and 9 (building your own locks), for CAS loops and contention costs.
- Paul McKenney, ["What is RCU, Fundamentally?"](https://lwn.net/Articles/262464/), LWN.

---

## Q&A

<!-- id: os-atom-cas -->
<details>
<summary>What does <code>compare_exchange</code> write into <code>expected</code> when it returns false?</summary>

The atomic variable's current value, ready for the next CAS loop iteration.
</details>

<!-- id: os-atom-weak-vs-strong p2 -->
<details>
<summary>Why prefer <code>compare_exchange_weak</code> over <code>strong</code> inside a CAS retry loop?</summary>

`weak` avoids extra LL/SC retry overhead on ARM; spurious failures are absorbed by the loop.
</details>

<!-- id: os-atom-aba -->
<details>
<summary>How does the ABA problem corrupt a lock-free stack pop?</summary>

`head` changes `A → B → A` (reused node), so a stale CAS installs freed node `B`.
</details>

<!-- id: os-atom-aba-fix p1 -->
<details>
<summary>What two techniques prevent the ABA problem in lock-free structures?</summary>

Tagged pointers with version counters (double-width CAS), or safe memory reclamation blocking address reuse.
</details>

<!-- id: os-atom-reclaim-why p1 -->
<details>
<summary>Why can't a lock-free stack's <code>pop()</code> immediately <code>delete</code> the removed node?</summary>

Another concurrent thread may have read that pointer and be about to dereference it.
</details>

<!-- id: os-atom-hazard-vs-epoch p2 -->
<details>
<summary>How do hazard pointers trade performance against memory safety compared to epoch reclamation?</summary>

Hazard pointers bound memory via per-access stores/fences; epochs have faster reads but unbounded deferral.
</details>

<!-- id: os-atom-epoch-stall p2 -->
<details>
<summary>What is the main operational weakness of epoch-based memory reclamation?</summary>

One stalled thread inside a critical region blocks reclaiming memory for every thread.
</details>

<!-- id: os-atom-rcu p2 -->
<details>
<summary>How does Linux's RCU reclaim old data without locking readers?</summary>

Writers publish a new version and free the old one after all active readers finish.
</details>

<!-- id: os-atom-lock-free-def -->
<details>
<summary>How does wait-free progress differ from lock-free progress?</summary>

Lock-free guarantees some thread progresses (others may retry); wait-free bounds every thread's steps.
</details>

<!-- id: os-atom-cas-stack-lock-free p1 -->
<details>
<summary>Why is a CAS-loop stack lock-free even though one thread can retry forever?</summary>

A CAS fails only because another thread's CAS just succeeded.
</details>

<!-- id: os-atom-lock-free-not-fast p1 -->
<details>
<summary>Why can a lock-free queue run slower than a mutex under 32-thread contention?</summary>

Failing CAS retries still bounce the shared cache line; sharding or a mutex often wins.
</details>

<!-- id: os-atom-when-lock-free p1 -->
<details>
<summary>When is lock-free code genuinely worth its complexity over locks?</summary>

When threads must never block: signal handlers, real-time audio, kernel paths, or SPSC ring buffers.
</details>

<!-- id: os-atom-spsc-no-cas p1 -->
<details>
<summary>Why does a single-producer, single-consumer ring buffer need no CAS?</summary>

Each index has one writer; release/acquire on the indices publishes slot contents.
</details>

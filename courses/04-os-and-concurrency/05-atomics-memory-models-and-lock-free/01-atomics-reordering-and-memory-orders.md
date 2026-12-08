# Atomics, Reordering, and Memory Orders

A mutex quietly solves two problems at once: it makes an update indivisible, and it makes one thread's writes visible to another in the right order. `std::atomic` exposes both problems separately. Compilers and CPUs reorder memory operations for speed, and the C++ memory model is the contract that says which reorderings you can forbid and what each prohibition costs.

---

## 1. The Flag That Lied

```cpp
int data = 0;
bool ready = false;

void producer() {           // thread 1
    data = 42;
    ready = true;
}

void consumer() {           // thread 2
    while (!ready) {}
    std::printf("%d\n", data);   // can print 0, or never print at all
}
```

Thread 1 writes `data` before `ready`. Thread 2 waits for `ready`, then reads `data`. The program can still print `0`, and an optimized build can spin forever without ever seeing `ready` become true. Both failures come from reordering, and neither shows up on every machine.

---

## 2. Two Separate Problems

### Problem 1: Indivisibility

`x++` on a shared `int` is a load, an add, and a store, and two threads can interleave between them and lose an update. CPU cache coherence doesn't prevent this. Coherence (the MESI protocol) guarantees that all cores eventually agree on the value at **one address**. It says nothing about a read-modify-write happening as one step, and nothing about the order in which writes to **different addresses** become visible.

### Problem 2: Ordering

The consumer bug is the second problem. Two machines reorder the producer's writes:

**The compiler.** It may reorder stores to unrelated variables, keep values in registers, and delete reads it considers redundant. In the consumer, `ready` is a plain `bool` that the loop body never changes, so the compiler may load it once into a register and loop on the register forever.

**The CPU.** Each core writes into a private **store buffer** before the write reaches the shared cache. A store sits there for a while; meanwhile, the core keeps executing, and its later loads can read from cache before its earlier stores are visible to anyone else.

### The Store-Buffer Experiment

`x` and `y` start at 0, each thread on its own core:

| Thread 1 | Thread 2 |
| --- | --- |
| `x = 1;` | `y = 1;` |
| `r1 = y;` | `r2 = x;` |

Intuition says at least one thread must see the other's write. On real x86 hardware, `r1 == 0 && r2 == 0` happens:

| Step | Core 1 | Core 2 | Visible in cache |
| --- | --- | --- | --- |
| 1 | `x = 1` goes into core 1's store buffer | `y = 1` goes into core 2's store buffer | `x = 0, y = 0` |
| 2 | `r1 = y` reads cache: 0 | `r2 = x` reads cache: 0 | `x = 0, y = 0` |
| 3 | Store buffer drains | Store buffer drains | `x = 1, y = 1` |

x86 (with its **total store order** model) allows only this one reordering: a later load passing an earlier store. ARM and POWER also let loads pass loads, stores pass stores, and stores pass loads. Code that happens to work on an Intel laptop can fail on AWS Graviton or Apple Silicon.

### What `volatile` Doesn't Do

`volatile` tells the compiler that every access matters, so it won't delete or merge them. That exists for memory-mapped hardware registers. It provides no atomicity and no ordering between threads, and the CPU's store buffer ignores it entirely. In C++, a `volatile` variable shared between threads is still a data race.

---

## 3. `std::atomic`

`std::atomic<T>` fixes problem 1 and gives you control over problem 2. Every operation on it is:

- **indivisible:** no thread sees a half-done read-modify-write,
- **untorn:** a 64-bit value is never seen half-written,
- **defined behavior:** concurrent access is not a data race.

| Operation | Meaning |
| --- | --- |
| `load()`, `store(v)` | Read or write the whole value at once |
| `fetch_add(n)` | Add `n` and return the old value, as one step |
| `exchange(v)` | Write `v` and return the old value |
| `compare_exchange_weak/strong(expected, desired)` | If the value equals `expected`, write `desired` and return true; else copy the current value into `expected` and return false |

On x86, `fetch_add` compiles to one locked instruction (`lock xadd`). It is correct, but the core must own the cache line exclusively for the duration. A counter hammered by 32 cores bounces one line between them, and every increment waits its turn: the atomic is correct and serialized.

---

## 4. Happens-Before

The C++ memory model defines one relation that answers "will thread B see thread A's write?": **happens-before**. If operation A happens-before operation B, then B sees A's effects.

- **Within one thread,** each statement happens-before the statements after it.
- **Across threads,** an edge appears when a **release** store to an atomic is read by an **acquire** load of the same atomic. The store **synchronizes-with** the load, and everything the writer did before the store happens-before everything the reader does after the load.

That second rule is the whole fix for the opening bug:

```cpp
int data = 0;                                    // ordinary, non-atomic
std::atomic<bool> ready{false};

void producer() {
    data = 42;                                   // 1. write the payload
    ready.store(true, std::memory_order_release);    // 2. publish
}

void consumer() {
    while (!ready.load(std::memory_order_acquire)) {}   // 3. wait for the flag
    std::printf("%d\n", data);                   // 4. always prints 42
}
```

```mermaid
sequenceDiagram
    participant P as producer
    participant C as consumer
    P->>P: 1. data = 42
    P->>C: 2. ready.store(true, release)
    Note over P,C: 3 reads the value 2 wrote, so 2 synchronizes-with 3
    C->>C: 3. ready.load(acquire) == true
    C->>C: 4. reads data: sees 42
```

The chain is 1 → 2 (same thread), 2 → 3 (synchronizes-with), 3 → 4 (same thread). So 1 happens-before 4, and the consumer must see `42`. Being atomic also forces the compiler to reload `ready` on every iteration.

A mutex works the same way underneath: `unlock()` is a release and `lock()` is an acquire. That is why ordinary variables protected by a mutex need no atomics.

---

## 5. The Five Memory Orders

Each atomic operation takes a **memory order** that says which reorderings around it are forbidden:

| Order | Forbids | Typical use |
| --- | --- | --- |
| `relaxed` | Nothing beyond atomicity itself | Statistics counters, reference-count increments |
| `release` (stores) | Any earlier read or write moving after this store | Publishing data |
| `acquire` (loads) | Any later read or write moving before this load | Consuming published data |
| `acq_rel` (read-modify-writes) | Both of the above | A CAS that both reads others' data and publishes its own |
| `seq_cst` (the default) | Acquire/release, plus all `seq_cst` operations form one total order every thread agrees on | Anything you haven't proven needs less |

### `relaxed`: A Counter Nobody Synchronizes On

```cpp
std::atomic<long> hits{0};
void on_request() { hits.fetch_add(1, std::memory_order_relaxed); }
// after all threads join: hits.load() == exact total
```

No increment is lost, because each `fetch_add` is still indivisible. What `relaxed` gives up is ordering with other variables: a thread that reads `hits == 1000` learns nothing about any other memory. That is fine for a counter no other data depends on. Use `relaxed` for the publication flag instead and the opening bug returns: the consumer can see `ready == true` while `data` is still 0.

### `seq_cst`: When Acquire and Release Aren't Enough

Return to the store-buffer experiment, now with atomics:

```cpp
// thread 1                          // thread 2
x.store(1, order);                   y.store(1, order);
r1 = y.load(order);                  r2 = x.load(order);
```

| `order` | Can `r1 == 0 && r2 == 0`? | Why |
| --- | --- | --- |
| `release` stores / `acquire` loads | **Yes** | Release only orders *earlier* operations before the store; nothing stops the *later* load from passing it |
| `seq_cst` | No | All four operations sit in one global order; whichever store is first in it is visible to the other thread's load |

Mutual-exclusion algorithms built from plain flags (Dekker's, Peterson's) depend on exactly this pattern and need `seq_cst`. Acquire/release handles one-way publication; it doesn't handle "I wrote mine, did you write yours?"

### What Each Order Costs

| Operation | x86 | ARM64 |
| --- | --- | --- |
| `relaxed` load or store | Plain `mov` | Plain `ldr` / `str` |
| `acquire` load | Plain `mov` (x86 already orders loads) | `ldar` |
| `release` store | Plain `mov` (x86 already orders stores) | `stlr` |
| `seq_cst` store | `xchg`, or `mov` + `mfence`: drains the store buffer | `stlr` |
| Any read-modify-write | `lock`-prefixed instruction, effectively `seq_cst` | `ldaddal` / `casal`, or an LL/SC loop |

On x86, acquire and release are free, and only a `seq_cst` store pays, because draining the store buffer is precisely what forbids the store-load reordering. That cheapness is also why ordering bugs hide on x86 and appear on ARM.

### A Default Policy

Use `seq_cst` (the default) until profiling shows an atomic on a hot path. Weaken a publication pair to `release`/`acquire` with a comment naming its partner operation. Use `relaxed` only for values that no other data depends on.

---

## 6. The Whole Picture

```mermaid
flowchart TB
    src["Source order in each thread"] --> comp["Compiler: may reorder, cache in registers, delete reads"]
    comp --> cpu["CPU: out-of-order execution, store buffers"]
    cpu --> vis["Order other cores actually observe"]
    atom["std::atomic: indivisible, untorn, no data race"] --> comp
    rel["release store + acquire load of the same value"] -->|"happens-before edge"| vis
    sc["seq_cst: one global order of seq_cst operations"] -->|"also forbids store-load reordering"| vis
    mutex["mutex unlock = release, lock = acquire"] --> rel
```

Two layers reorder your memory operations, and they do it differently on every architecture. Atomics stop tearing and lost updates; memory orders choose which reorderings to forbid; and a release-acquire pair on one flag is the edge that carries ordinary data safely from one thread to another.

---

## Further Reading

- *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): §5.1–5.3 (memory model basics, atomic operations and types, synchronizing operations and enforcing ordering).
- Mara Bos, [*Rust Atomics and Locks*](https://marabos.nl/atomics/): chapters 2–3 (atomics, memory ordering) and 7 (understanding the processor). The memory model is the same as C++'s.
- Jeff Preshing, ["Memory Reordering Caught in the Act"](https://preshing.com/20120515/memory-reordering-caught-in-the-act/).
- [cppreference: `std::memory_order`](https://en.cppreference.com/w/cpp/atomic/memory_order).

---

## Q&A

<!-- id: os-atom-coherence-not-enough p1 -->
<details>
<summary>Why doesn't MESI cache coherence make <code>x++</code> safe across threads?</summary>

Coherence syncs one address's cache copies, not multi-step read-modify-write indivisibility or cross-address order.
</details>

<!-- id: os-atom-guarantees -->
<details>
<summary>What three per-operation guarantees does <code>std::atomic&lt;T&gt;</code> provide?</summary>

Indivisibility, no value tearing, and defined behavior under concurrent access.
</details>

<!-- id: os-atom-fetch-add-contention -->
<details>
<summary>Why does an atomic <code>fetch_add</code> counter scale poorly when hammered by 32 cores?</summary>

Each increment requires exclusive cache-line ownership, serializing cores via cache-line bouncing.
</details>

<!-- id: os-atom-compiler-reorder -->
<details>
<summary>Why can a spin-loop reading a non-atomic flag spin forever under optimization?</summary>

The compiler may hoist the load into a register and never reread memory.
</details>

<!-- id: os-atom-store-buffer p1 -->
<details>
<summary>How can <code>x=1; r1=y</code> and <code>y=1; r2=x</code> both observe <code>r1 == r2 == 0</code> on x86?</summary>

Each core's store sits in its store buffer while the later load reads stale cache.
</details>

<!-- id: os-atom-x86-vs-arm -->
<details>
<summary>Why can buggy lock-free code pass every test on x86 yet fail on ARM?</summary>

x86 only reorders store-load; ARM also reorders load-load, store-store, and load-store.
</details>

<!-- id: os-atom-volatile -->
<details>
<summary>Why is <code>volatile</code> useless for cross-thread synchronization in C++?</summary>

It only stops compiler elision for MMIO, providing zero atomicity and zero cross-thread ordering.
</details>

<!-- id: os-atom-happens-before -->
<details>
<summary>What creates a cross-thread happens-before edge between a release store and an acquire load?</summary>

The acquire load reading the exact value written by the release store.
</details>

<!-- id: os-atom-relaxed -->
<details>
<summary>When is <code>memory_order_relaxed</code> safe to use?</summary>

Independent atomic counters or statistics where no other shared data depends on the value.
</details>

<!-- id: os-atom-release p1 -->
<details>
<summary>Which reordering does a <code>memory_order_release</code> store forbid?</summary>

Moving any earlier read or write in the thread after that store.
</details>

<!-- id: os-atom-acquire p1 -->
<details>
<summary>Which reordering does a <code>memory_order_acquire</code> load forbid?</summary>

Moving any later read or write in the thread before that load.
</details>

<!-- id: os-atom-x86-acq-rel-cost p2 -->
<details>
<summary>How do <code>acquire</code> loads and <code>release</code> stores compile on x86 versus ARM?</summary>

Plain instructions (free) on x86; dedicated `ldar` and `stlr` instructions on ARM.
</details>

<!-- id: os-atom-acq-rel p1 -->
<details>
<summary>Which operations use <code>memory_order_acq_rel</code>?</summary>

Atomic read-modify-write operations (like CAS) that must both consume and publish state.
</details>

<!-- id: os-atom-seq-cst p1 -->
<details>
<summary>What does <code>memory_order_seq_cst</code> guarantee beyond acquire/release?</summary>

A single global total order agreed upon by all threads for all `seq_cst` operations.
</details>

<!-- id: os-atom-sb-needs-seq-cst p2 -->
<details>
<summary>Store-buffer test with <code>release</code> stores and <code>acquire</code> loads: can both loads read 0?</summary>

Yes; only `seq_cst` forbids a later load passing an earlier store.
</details>

<!-- id: os-atom-seq-cst-cost p2 -->
<details>
<summary>What extra x86 cost does a <code>seq_cst</code> store pay over a <code>release</code> store?</summary>

It emits a full memory fence (`xchg` or `mfence`) to drain the store buffer.
</details>

<!-- id: os-atom-publication -->
<details>
<summary>Which memory orders pair on the flag in the producer-consumer publication pattern?</summary>

Producer writes payload then stores flag with `release`; consumer loads flag with `acquire` first.
</details>

<!-- id: os-atom-publication-relaxed-bug p1 -->
<details>
<summary>What bug happens if the publication pattern's ready flag uses <code>memory_order_relaxed</code>?</summary>

The consumer can see `ready == true` while reading a half-constructed payload.
</details>

<!-- id: os-atom-mutex-ordering p1 -->
<details>
<summary>Why do ordinary non-atomic variables work safely inside a mutex-protected critical section?</summary>

Mutex unlock acts as a release and lock acts as an acquire, publishing all writes.
</details>

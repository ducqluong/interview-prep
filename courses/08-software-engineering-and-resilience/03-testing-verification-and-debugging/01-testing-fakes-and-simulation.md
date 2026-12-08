# Testing, Fakes, and Deterministic Simulation

A test suite is only as good as the bugs it can find and the refactors it survives. Example tests check the cases someone thought of; the bugs that reach production are the ones nobody thought of, often hiding in timing and failure interleavings that happen once in ten thousand runs. This lesson builds from the test pyramid and test doubles to the techniques that search for unknown bugs: property-based testing, fuzzing, and deterministic simulation, which turns a one-in-ten-thousand race into a failure you can replay on demand.

---

## 1. The Test That Fails One Run in 500

A Raft implementation's election test passes locally every time. In CI it fails about once in 500 runs: two leaders in the same term. Rerunning the failed job passes. The logs show threads, real sockets, and real timers interleaving differently on every run, and nobody can reproduce the failing interleaving.

The bug is real: a node forgets its vote across a simulated restart. But a test that can't reproduce its own failure can't guide a fix. By the end of this lesson, the same test fails on demand from one integer seed.

---

## 2. The Test Pyramid

Tests trade speed and isolation against realism:

| Layer | Scope | Speed | Catches |
| --- | --- | --- | --- |
| **Unit** | One class or function in memory, with fake collaborators | Milliseconds | Logic errors, edge cases, invariants |
| **Integration** | A module with its real database, filesystem, or local server | Seconds | Serialization, SQL, WAL and socket wiring, configuration |
| **End-to-end** (E2E) | The full deployed stack from client to storage | Tens of seconds to minutes | Cross-service contract breaks, deployment wiring |

Keep the base wide (hundreds or thousands of fast, deterministic unit tests) and the top narrow (a few high-value E2E checks). An inverted pyramid, mostly slow E2E tests, makes CI slow and flaky, and when one fails it doesn't say which of twenty components broke.

### Test Behavior, Not Implementation

A test should assert what a module promises (its outputs, its invariants), not how it works inside. A test that asserts "`put` calls `hash()` then `probe()` then `store()`" breaks when you refactor the probing loop, even though nothing a caller can see changed. That is a **change-detector test**: it fails on every refactor, catches no bugs, and teaches the team to distrust the suite.

---

## 3. Test Doubles

When a dependency is slow, nondeterministic, or external (the wall clock, the network, a payment provider), a test substitutes a **test double**:

| Double | What it is | Strength | Risk |
| --- | --- | --- | --- |
| **Fake** | A working, lightweight implementation: an in-memory key-value store, a controllable clock, a simulated network | Tests real state changes; survives refactoring | Can drift from the real system unless it has its own tests against the real one |
| **Stub** | Returns canned answers to specific calls, with no state | Tiny setup for one error path ("the next call returns `ETIMEDOUT`") | Models nothing beyond that one answer |
| **Mock** | Records calls and asserts the exact methods and arguments (`EXPECT_CALL`) | Verifies a required side effect, such as "an audit event was emitted" | Overused, it glues tests to internal call sequences |

Prefer the real implementation when it's fast enough, a fake second, and a mock last. A cache tested against a fake clock checks real behavior: advance the clock past the TTL, then assert `get` returns nothing. The same test written with a mocked clock asserts that `now()` was called twice, which says nothing about expiry.

### The Tautological Mock

```cpp
EXPECT_CALL(store, get("k")).WillOnce(Return("v"));
EXPECT_EQ(store.get("k"), "v");
```

This test configures a mock to return `"v"` and asserts it returned `"v"`. It tests the mocking library. A useful check: deliberately break the code under test and confirm the test fails.

---

## 4. Property-Based and Differential Testing

Example tests check the inputs their author imagined. **Property-based testing** generates thousands of random inputs and asserts properties that must hold for **all** of them:

| Property | Example |
| --- | --- |
| Round trip | `decode(encode(x)) == x` for every message `x` |
| Invariant | After any sequence of operations, a heap's top is its minimum |
| Equivalence | A fast implementation returns the same result as a slow obvious one |

When a random input fails, the framework **shrinks** it: repeatedly simplifying the input (fewer operations, smaller numbers, shorter strings) while it still fails, until it finds a minimal reproducer. A failing sequence of 500 random operations shrinks to the three that matter:

```console
Falsified after 212 tests. Shrunk 500 operations to 3:
  put(0, "a"); erase(0); put(8, "b")     # capacity 8: key 8 probes past the tombstone at slot 0
  expected get(8) == "b", got nullopt
```

**Differential testing** is the equivalence property applied to a whole data structure: run identical random operation sequences against your implementation and a trusted **oracle**, and compare after every step. A custom open-addressing hash map checked against `std::unordered_map` across millions of random `put`, `get`, and `erase` calls finds tombstone and resize bugs that hand-written tests miss.

---

## 5. Fuzzing

**Coverage-guided fuzzing** (libFuzzer, AFL) feeds a parser or decoder byte inputs, watches which code paths each input reaches, and mutates the inputs that reached new paths. Over millions of runs, it works its way into deep branches no human wrote a test for.

```cpp
// A libFuzzer harness for a WAL record decoder.
extern "C" int LLVMFuzzerTestOneInput(const uint8_t* data, size_t size) {
    std::span<const std::byte> bytes(reinterpret_cast<const std::byte*>(data), size);
    auto rec = wal::decode_record(bytes);   // must never crash, hang, or read out of bounds
    if (rec) assert(wal::encode_record(*rec).size() <= size);
    return 0;
}
```

```console
$ clang++ -g -O1 -fsanitize=fuzzer,address,undefined wal_fuzz.cpp wal.cpp -o wal_fuzz
$ ./wal_fuzz corpus/
==4021==ERROR: AddressSanitizer: heap-buffer-overflow ... READ of size 4
    #0 wal::decode_record wal.cpp:88
artifact_prefix='./'; Test unit written to ./crash-7c1e2a...
```

Built with AddressSanitizer and UndefinedBehaviorSanitizer, fuzzing finds out-of-bounds reads, use-after-free, integer overflow, and hangs in anything that parses untrusted or on-disk bytes: network protocols, file formats, codecs, and log readers.

---

## 6. Deterministic Simulation Testing

The flaky Raft test failed because its behavior depended on things the test didn't control: thread scheduling, real time, socket timing. **Deterministic simulation testing** (DST) removes every one of those sources of nondeterminism:

| Real source | Simulated replacement |
| --- | --- |
| Wall clock and timers | A simulated clock that advances only when the simulator says so |
| Threads and scheduling | One thread; every node's handlers run as events from a single queue |
| Network | An in-memory message queue that delays, drops, duplicates, reorders, and partitions per the RNG |
| Disk and crashes | An in-memory disk that can lose unsynced writes when the simulator "crashes" a node |
| Randomness (election timeouts) | One pseudo-random generator, seeded |

```cpp
void run_simulation(uint64_t seed) {
    std::mt19937_64 rng(seed);
    SimClock clock;
    SimNetwork net(rng, /*drop=*/0.05, /*max_delay_ms=*/40);
    std::vector<RaftNode> nodes = make_cluster(5, clock, net, rng);

    for (int step = 0; step < 100'000; ++step) {
        Event ev = net.next_event_or_timer(clock, rng);   // every choice comes from rng
        dispatch(nodes, ev);
        if (rng() % 10'000 == 0) crash_and_restart(nodes, rng);   // drops unsynced writes
        check_invariants(nodes);   // e.g. at most one leader per term
    }
}
```

Every decision in the run comes from one seed, so the same seed replays exactly the same run: the same messages dropped, the same node crashed at the same step. CI runs thousands of seeds per commit; when seed 18,446,213 finds two leaders in term 7, a developer reruns `run_simulation(18446213)` locally, under a debugger, as many times as needed. The once-in-500 failure is now a once-in-every-run failure for that seed.

FoundationDB and TigerBeetle built their correctness on this technique. Its prerequisite is design: the code under test must take its clock, network, disk, and randomness as injected dependencies, because a simulator can't control a direct call to `std::chrono::system_clock::now()` or a raw socket.

---

## 7. Choosing a Technique

| Question | Technique |
| --- | --- |
| Does this function handle the cases I can name? | Unit tests with fakes |
| Do the real components fit together? | Integration tests |
| Does my structure behave like a trusted one on every input? | Differential / property-based testing with shrinking |
| Can untrusted bytes crash my parser? | Coverage-guided fuzzing under ASan and UBSan |
| Does my distributed protocol stay safe under every interleaving of crashes, delays, and partitions? | Deterministic simulation with seeded faults |

```mermaid
flowchart TB
    unit["Unit tests: fast, many, behavior not implementation"] --> integ["Integration tests: real DB, disk, sockets"]
    integ --> e2e["Few E2E tests"]
    prop["Property + differential tests: random inputs, shrinking"] --> unit
    fuzz["Fuzzing: coverage-guided bytes under sanitizers"] --> unit
    dst["Deterministic simulation: one seed controls time, network, disk, randomness"] --> integ
```

Example tests confirm what you expected; generated inputs, fuzzing, and simulation look for what you didn't. Making nondeterminism injectable is what lets the last of them turn a rare race into a reproducible bug report.

---

## Further Reading

- Will Wilson, ["Testing Distributed Systems w/ Deterministic Simulation"](https://www.youtube.com/watch?v=4fFDFbi3toc), Strange Loop 2014 (FoundationDB).
- [TigerBeetle](https://github.com/tigerbeetle/tigerbeetle): its VOPR simulator, documented in the repository.
- [LLVM libFuzzer documentation](https://llvm.org/docs/LibFuzzer.html).
- Claessen and Hughes, ["QuickCheck: A Lightweight Tool for Random Testing of Haskell Programs"](https://www.cs.tufts.edu/~nr/cs257/archive/john-hughes/quick.pdf), ICFP 2000.
- Martin Fowler, ["Mocks Aren't Stubs"](https://martinfowler.com/articles/mocksArentStubs.html).

---

## Q&A

<!-- id: des-test-pyramid -->
<details>
<summary>Why keep E2E tests narrow at the top of the test pyramid?</summary>

E2E tests are slow, flaky, and hide which component actually broke.
</details>

<!-- id: des-test-change-detector p1 -->
<details>
<summary>A unit test fails after refactoring internals with identical public behavior. What anti-pattern is this?</summary>

A change-detector test coupled to private call order or implementation details.
</details>

<!-- id: des-test-fake-vs-mock -->
<details>
<summary>Why prefer an in-memory fake over a mock (<code>EXPECT_CALL</code>) for collaborators?</summary>

Fakes test real state transitions across refactors; mocks break on call-order changes.
</details>

<!-- id: des-test-stub-vs-fake p2 -->
<details>
<summary>Stub vs. fake test double: how do they differ?</summary>

A stub returns canned answers statelessly; a fake runs a lightweight working implementation.
</details>

<!-- id: des-rev-tautological-test p1 -->
<details>
<summary>What makes a mock test tautological?</summary>

Stubbing a mock to return X and only asserting it returned X.
</details>

<!-- id: des-test-property p1 -->
<details>
<summary>How does property-based testing catch edge cases missed by example-based tests?</summary>

Feeds thousands of random inputs asserting universal invariants like `decode(encode(x)) == x`.
</details>

<!-- id: des-test-shrink p2 -->
<details>
<summary>What does shrinking do after a property-based test finds a failing random input?</summary>

Minimizes the failing input to the smallest reproducer.
</details>

<!-- id: des-test-differential p1 -->
<details>
<summary>How does differential testing validate a custom open-addressing <code>HashMap</code>?</summary>

Replays identical random ops on your code and a trusted oracle, asserting equal outputs.
</details>

<!-- id: des-test-fuzzing p1 -->
<details>
<summary>What bugs does coverage-guided fuzzing (<code>libFuzzer</code> + ASan/UBSan) excel at catching?</summary>

Crashes, out-of-bounds reads, UB, and hangs in parsers, codecs, and WAL readers.
</details>

<!-- id: des-test-dst p1 -->
<details>
<summary>How does deterministic simulation testing (DST) reproduce a 1-in-10,000 Raft race from one seed?</summary>

Replaces clocks, RNG, scheduling, disk, and network with one seeded single-process simulator.
</details>

<!-- id: des-test-dst-prereq p2 -->
<details>
<summary>What design property must code have before deterministic simulation can test it?</summary>

Clock, network, disk, and randomness injected as dependencies, not called directly.
</details>

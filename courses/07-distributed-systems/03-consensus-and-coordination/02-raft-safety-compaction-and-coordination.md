# Raft Safety, Log Compaction, Linearizable Reads, and Coordination

Electing leaders and replicating entries is most of Raft, but the bugs live in the rest: when an entry from an earlier term is really committed, what to do once the log is too long to keep, how to read without returning stale data, and how to stop a client's retry from applying a command twice. This lesson traces the famous case where counting replicas commits the wrong thing, then covers compaction, reads, retries, Paxos, and the coordination services built on consensus.

---

## 1. A "Committed" Entry That Gets Overwritten

Five nodes, S1–S5. Each cell shows the term of the entry at that log index; the scenario follows Figure 8 of the Raft paper.

**(a)** S1 is leader in term 2. It appends index 2 (term 2) and replicates it to S2 only, then crashes.

| | S1 | S2 | S3 | S4 | S5 |
| --- | --- | --- | --- | --- | --- |
| Index 1 | 1 | 1 | 1 | 1 | 1 |
| Index 2 | 2 | 2 | — | — | — |

**(b)** S5 wins term 3 with votes from S3, S4, and itself: all their logs end in term 1, so S5's is as up to date. S5 appends index 2 (term 3) locally, then crashes before replicating it.

**(c)** S1 restarts and wins term 4 (its last entry, term 2, beats S3's term 1). It keeps replicating its old index 2 (term 2) and reaches S3:

| | S1 | S2 | S3 | S4 | S5 |
| --- | --- | --- | --- | --- | --- |
| Index 2 | 2 | 2 | 2 | — | 3 |

Index 2 (term 2) is now on S1, S2, S3: a majority. If S1 commits it by counting, and applies it, and replies to the client...

**(d)** ...S1 crashes. S5 runs for term 5. Its last entry is term 3; S2, S3, and S4 have last entries in term 2 or 1, so S5's log is more up to date and they vote for it. S5 becomes leader and its `AppendEntries` overwrite index 2 everywhere with its term-3 entry. **An entry that had been reported committed is gone.**

### The Rule

A leader advances `commitIndex` by counting replicas **only for entries from its own current term**. Entries from earlier terms become committed indirectly, when a current-term entry after them commits.

Replay (c) with the rule. S1, leader of term 4, appends a new entry at index 3 (term 4) and replicates indices 2 and 3 to S2 and S3. Only when index 3 (term 4) is on a majority does S1 set `commitIndex = 3`, which also commits index 2. Now S5 can't win any election: a majority holds a last entry of term 4, which beats S5's term 3, so the election restriction keeps index 2 safe.

### The No-Op on Election

The rule creates a gap: a new leader with no client writes can't commit anything left over from earlier terms. So a newly elected leader immediately appends a **no-op** entry in its own term. Once the no-op commits, every earlier entry before it is committed too, and the leader's `commitIndex` is up to date, which it needs before it can serve reads correctly.

---

## 2. Log Compaction and `InstallSnapshot`

A log of every command ever run grows without bound, and replaying it after a restart takes ever longer. Each node independently takes a **snapshot**: the full state machine as of some committed index `lastIncludedIndex`, plus the term of that entry, `lastIncludedTerm`. It writes the snapshot durably, then discards every log entry up to `lastIncludedIndex`.

That creates a problem for a follower that has fallen far behind. The leader wants to send it entry 5,001, but the leader's log now starts at 9,000; entries before that exist only inside the snapshot. The leader sends **`InstallSnapshot`** instead:

| Argument | Meaning |
| --- | --- |
| `term`, `leaderId` | As in `AppendEntries` |
| `lastIncludedIndex`, `lastIncludedTerm` | The last entry the snapshot replaces |
| `data` | The snapshot bytes (sent in chunks if large) |

The follower replaces its state machine with the snapshot. If its log already contains an entry at `lastIncludedIndex` with `lastIncludedTerm`, it keeps the entries after it; otherwise it discards its whole log. It then resumes normal `AppendEntries` from `lastIncludedIndex + 1`. The `(lastIncludedIndex, lastIncludedTerm)` pair also serves as the `prevLogIndex` / `prevLogTerm` for the first entry after the snapshot.

---

## 3. Linearizable Reads

The tempting read path, answering from the leader's local state machine, can return stale data:

| Time | Old leader S1 (partitioned away) | New leader S3 (majority side) |
| --- | --- | --- |
| t1 | Still believes it leads term 1 | Elected for term 2 |
| t2 | | Commits `x = 2` |
| t3 | Client reads `x` from S1: returns `x = 1` | |

S1 hasn't heard about term 2, so it serves a value already overwritten: not linearizable. Three fixes:

**Read through the log.** Append the read as a log entry and answer once it commits. Correct, and costs a full replication round plus a disk write per read.

**ReadIndex.** Avoids the write:

1. Record the current `commitIndex` as `readIndex`. (The leader must already have committed an entry in its own term, which is what the election no-op guarantees.)
2. Send a round of heartbeats and wait for a majority to answer, proving no newer leader exists.
3. Wait until `lastApplied ≥ readIndex`.
4. Read from the local state machine.

A deposed leader fails step 2, because a majority now follows a higher term.

**Leader leases.** The leader skips step 2 by assuming that, for a lease period after its last successful heartbeat round, no other leader can have been elected. That's only true if every node's clock runs at nearly the same rate: a leader whose clock runs slow believes its lease is still valid after followers have already timed out and elected a replacement. Leases trade a network round trip per read for a dependency on bounded clock drift.

---

## 4. Client Retries Without Double-Applying

A client sends `put(x, 5)`. The leader appends it, commits it, applies it, and crashes **before replying**. The client times out and retries against the new leader. Without protection, the command is appended and applied a second time; harmless for `put`, wrong for `increment` or `transfer`.

Each client attaches `(client_id, seq_no)` to every request, numbering its own requests 1, 2, 3, and so on. The **state machine itself** keeps a deduplication table:

| `client_id` | Last applied `seq_no` | Cached reply |
| --- | --- | --- |
| `c-7` | 18 | `OK` |
| `c-9` | 4 | `value = "abc"` |

When a committed entry is applied:

| Entry's `seq_no` vs. table | Action |
| --- | --- |
| Greater than the last applied | Apply the command; record the new `seq_no` and reply |
| Equal to the last applied | Don't apply; return the cached reply |
| Less | A stale duplicate; ignore it |

The table must live **inside the replicated state**, updated only when entries are applied. Every replica then makes the same dedup decision, a new leader knows what the old one already applied, and the table must be included in every snapshot, or a node restored from a snapshot will apply duplicates again.

---

## 5. Paxos

**Single-decree Paxos** chooses one value with **proposers** that suggest values and **acceptors** that vote. A value is **chosen** once a majority of acceptors accept it. Proposals carry unique, increasing numbers.

| Phase | Proposer sends | Acceptor does |
| --- | --- | --- |
| 1a Prepare | `prepare(n)` to a majority | — |
| 1b Promise | — | If `n` is higher than any number it promised before: promise to reject anything numbered below `n`, and reply with the highest-numbered proposal it has already accepted, if any |
| 2a Accept | `accept(n, v)`: if any promise reported an accepted value, `v` **must** be the one with the highest proposal number; otherwise the proposer's own value | — |
| 2b Accepted | — | Accept unless it has promised a higher number |

Trace with three acceptors, A1–A3:

| Step | Event | A1 | A2 | A3 |
| --- | --- | --- | --- | --- |
| 1 | P1: `prepare(1)`, promises from all | promised 1 | promised 1 | promised 1 |
| 2 | P1: `accept(1, "red")` reaches A1 only; P1 crashes | accepted (1, red) | — | — |
| 3 | P2: `prepare(2)` to A1, A2; A1 reports (1, red) | promised 2 | promised 2 | — |
| 4 | P2 must propose "red": `accept(2, "red")` | accepted (2, red) | accepted (2, red) | — |

"red" is now chosen. P2 wanted a different value, but Phase 1 forced it to adopt the value A1 had already accepted. That constraint is the whole safety argument: if any value might already be chosen, it was accepted by a majority, and any later majority of promises includes at least one acceptor reporting it.

Running both phases for every value costs two round trips and can **livelock** when two proposers keep preempting each other with higher numbers. **Multi-Paxos** elects a stable leader that runs Phase 1 once, covering all future log slots, and then commits each new value with Phase 2 alone, in one round trip. That is structurally Raft. Raft adds two simplifying constraints: the log is filled strictly in order with no gaps, and entries flow only from leader to followers, which makes recovery and reasoning about a new leader's log much simpler.

---

## 6. Coordination Services: etcd and ZooKeeper

Most applications don't run consensus themselves. They put small, critical metadata (who the leader is, cluster membership, configuration, locks, service locations) into a consensus-backed store: **etcd** (Raft) or **ZooKeeper** (Zab, a Paxos-family protocol).

Every write crosses a majority and an `fsync`, so throughput tops out around thousands of writes per second over at most a few gigabytes. Bulk application data never belongs there.

| Primitive | What it does | Used for |
| --- | --- | --- |
| Compare-and-swap | Create or update a key only if its version is what you expect | Leader election: "create `/service/leader` only if it doesn't exist" |
| Leases / ephemeral nodes | A key bound to a client session, deleted automatically when heartbeats stop | Liveness: a crashed leader's key disappears, triggering a new election |
| Watches | Push a notification when a key or prefix changes | Config and routing updates without polling |
| Monotonic revisions (`revision` in etcd, `zxid` in ZooKeeper) | A number that grows with every write | Fencing tokens checked by downstream storage |

Leader election in etcd combines three of them: a candidate creates the leader key with a lease, using a transaction that succeeds only if the key doesn't exist yet; it watches the key if it loses; and the key's creation revision serves as its fencing token on every write it sends to storage.

---

## 7. Safety, Assembled

```mermaid
flowchart TB
    elect["New leader elected"] --> noop["Append current-term no-op"]
    noop --> commit["Commit only by counting current-term entries; earlier ones commit indirectly"]
    commit --> apply["Apply in order; dedup by (client_id, seq_no) inside the state machine"]
    apply --> snap["Snapshot state + dedup table; discard log prefix"]
    snap --> lag["Lagging follower: InstallSnapshot"]
    commit --> read["Linearizable read: ReadIndex (heartbeat majority) or lease (clock bound)"]
    commit --> coord["etcd / ZooKeeper: CAS, leases, watches, revisions as fencing tokens"]
```

The election restriction protects entries a current-term majority holds; everything else in this lesson extends that protection to a log that gets truncated, to reads that skip the log, and to clients that retry. Each mechanism closes one specific gap, and each gap was found by a real system losing data through it.

---

## Further Reading

- Ongaro and Ousterhout, ["In Search of an Understandable Consensus Algorithm (Extended Version)"](https://raft.github.io/raft.pdf): §5.4 and Figure 8 (safety), §7 (log compaction), §8 (client interaction, linearizable reads).
- Diego Ongaro, [*Consensus: Bridging Theory and Practice*](https://github.com/ongardie/dissertation), PhD thesis: chapter 6 (client interaction, ReadIndex, leases).
- Leslie Lamport, ["Paxos Made Simple"](https://lamport.azurewebsites.net/pubs/paxos-simple.pdf).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 10 ("Coordination Services").
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 14 (Paxos, Multi-Paxos, Raft).

---

## Q&A

<!-- id: ds-raft-current-term-commit p1 -->
<details>
<summary>Why may a Raft leader never commit old-term entries by majority count alone (Figure 8 bug)?</summary>

A future leader with a higher-term entry can overwrite them until a current-term entry commits.
</details>

<!-- id: ds-raft-fig8-commit-rule p2 -->
<details>
<summary>Term-4 leader S1 has replicated its term-2 entry at index 2 to a majority. When is index 2 committed?</summary>

Only once a term-4 entry after it reaches a majority; then index 2 commits indirectly.
</details>

<!-- id: ds-raft-noop p1 -->
<details>
<summary>Why does a newly elected Raft leader append a current-term no-op entry immediately?</summary>

Indirectly commits pending entries from prior terms and brings `commitIndex` up to date.
</details>

<!-- id: ds-raft-snapshot p1 -->
<details>
<summary>When must a Raft leader send <code>InstallSnapshot</code> instead of <code>AppendEntries</code>?</summary>

When a lagging follower needs log entries the leader already compacted and discarded.
</details>

<!-- id: ds-raft-stale-leader-read -->
<details>
<summary>Why can reading directly from a Raft leader's local state violate linearizability?</summary>

A partitioned old leader may not know a new leader already committed newer writes.
</details>

<!-- id: ds-raft-readindex p1 -->
<details>
<summary>How does Raft's ReadIndex serve linearizable reads without writing to the WAL?</summary>

Record `commitIndex`, confirm leadership via majority heartbeat, wait until `lastApplied >= readIndex`, then read.
</details>

<!-- id: ds-raft-leader-lease-risk p1 -->
<details>
<summary>What extra assumption does a Raft leader lease read require beyond ReadIndex?</summary>

Bounded clock drift across nodes so an old leader's lease expires before any new election.
</details>

<!-- id: ds-raft-client-dedup p1 -->
<details>
<summary>How does Raft keep client retries idempotent if a leader crashes after committing but before replying?</summary>

Clients attach `(client_id, seq_no)`; the replicated state machine caches the last reply per client.
</details>

<!-- id: ds-raft-dedup-in-snapshot p2 -->
<details>
<summary>Why must a Raft state machine's client dedup table be included in snapshots?</summary>

A node restored from a snapshot without it would re-apply duplicate retries.
</details>

<!-- id: ds-paxos-two-phases p1 -->
<details>
<summary>What are the two phases of single-decree Paxos?</summary>

Phase 1 (Prepare/Promise) reserves a proposal number; Phase 2 (Accept/Accepted) commits on a majority.
</details>

<!-- id: ds-paxos-phase2-constraint p2 -->
<details>
<summary>In Paxos Phase 2, which value must a proposer choose if acceptors returned prior values?</summary>

The previously accepted value with the highest proposal number, preserving any already-chosen decision.
</details>

<!-- id: ds-paxos-multi p1 -->
<details>
<summary>How does Multi-Paxos reduce steady-state writes from two round trips to one?</summary>

A stable leader runs Phase 1 once for all future slots, then streams Phase 2 alone.
</details>

<!-- id: ds-paxos-vs-raft p1 -->
<details>
<summary>What structural constraint does Raft add over Multi-Paxos to simplify recovery?</summary>

Strict sequential log ordering with log entries flowing solely from leader to followers.
</details>

<!-- id: ds-coord-etcd-zk-scope -->
<details>
<summary>Why shouldn't you store bulk application data in etcd or ZooKeeper?</summary>

Every write runs majority consensus and `fsync`, capping throughput to a few thousand writes/sec.
</details>

<!-- id: ds-coord-primitives -->
<details>
<summary>What coordination primitives do etcd and ZooKeeper build on top of consensus?</summary>

Compare-and-swap, leases/ephemeral nodes, watches, and monotonic revisions.
</details>

<!-- id: ds-coord-fencing-revision p1 -->
<details>
<summary>Which etcd or ZooKeeper field provides a ready-made fencing token for downstream storage?</summary>

Monotonically increasing `revision` (etcd) or `zxid` (ZooKeeper).
</details>

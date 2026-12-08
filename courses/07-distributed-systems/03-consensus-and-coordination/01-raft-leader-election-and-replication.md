# Raft: Leader Election and Log Replication

Five machines must agree on one ordered log of commands, even though any of them can crash and the network can split them apart. Raft does it by electing one leader per numbered term and letting only that leader append to the log. This lesson builds Raft's election and replication from the majority argument up, specifies every field the two RPCs carry and every rule a receiver follows, and traces a follower's conflicting log being repaired entry by entry.

---

## 1. A Cluster Cut in Two

A 5-node cluster (S1–S5) has leader S1. A network fault splits it:

| Side | Nodes | What happens |
| --- | --- | --- |
| Minority | S1 (old leader), S2 | S1 keeps trying to replicate writes but can only reach S2: 2 of 5 nodes, never enough to commit anything |
| Majority | S3, S4, S5 | They stop hearing from S1, time out, and elect S3 as leader of a new term; S3 can reach 3 of 5 and commits writes normally |

For a while S1 still believes it leads, but nothing it does takes effect. When the partition heals, S1 sees S3's higher term and steps down. At no point could both sides commit conflicting writes. The whole of Raft's safety comes from the reason for that.

---

## 2. Why Majorities

**Consensus** means a group of nodes deciding on values such that:

1. **Agreement**: no two non-faulty nodes decide differently.
2. **Validity**: any decided value was actually proposed by someone.
3. **Termination**: every non-faulty node eventually decides (once network delays settle).

Two nodes can't tolerate even one failure. If A and B lose contact, neither can tell whether the other crashed or is just unreachable. If A proceeds alone, B, reasoning the same way, proceeds too: split brain. If A waits for B, one crash halts everything.

A **majority quorum** of $\lfloor N/2 \rfloor + 1$ nodes fixes this because **any two majorities share at least one node**. A decision made by one majority is always witnessed by at least one member of any later majority, which can refuse to contradict it.

| Cluster size $N$ | Majority | Crash failures tolerated |
| --- | --- | --- |
| 1 | 1 | 0 |
| 2 | 2 | 0: worse than 1 node, since either crash halts it |
| 3 | 2 | 1 |
| 4 | 3 | 1: no better than 3, with a bigger quorum to wait for |
| 5 | 3 | 2: survives one crash during planned maintenance of another |

Tolerating $f$ crashes takes $2f + 1$ nodes, so clusters run with 3 or 5 nodes; an even size adds cost and no tolerance.

---

## 3. Replicated State Machines

Raft agrees on a **log**: an ordered list of entries, each holding a command, the term in which a leader created it, and its index. Once an entry is **committed**, every node applies it to its local **state machine**, such as a key-value map, in log order. Same starting state, same deterministic commands, same order: every replica ends up identical.

```mermaid
flowchart LR
    C["Client command"] --> L["Leader: log + WAL"]
    L -->|"AppendEntries"| F1["Follower 1: log + WAL"]
    L -->|"AppendEntries"| F2["Follower 2: log + WAL"]
    L -->|"committed entries"| SM0["Leader state machine"]
    F1 -->|"committed entries"| SM1["Follower 1 state machine"]
    F2 -->|"committed entries"| SM2["Follower 2 state machine"]
```

---

## 4. Terms, Roles, and What Must Hit Disk

Time is divided into **terms**, numbered 1, 2, 3, and so on. Each term begins with an election, and has at most one leader. A term number acts as a logical clock: any node seeing a higher term than its own knows its information is stale.

Each node is in one of three roles:

```mermaid
stateDiagram-v2
    [*] --> Follower
    Follower --> Candidate: election timeout, no heartbeat heard
    Candidate --> Leader: votes from a majority
    Candidate --> Candidate: split vote, timeout, new term
    Candidate --> Follower: hears current leader or a higher term
    Leader --> Follower: sees a higher term
```

### Persistent State

Three fields must be written to stable storage, with `fsync`, **before the node replies to any RPC**:

| Field | Meaning | If kept only in RAM |
| --- | --- | --- |
| `currentTerm` | Latest term this node has seen | After a restart, the node could accept requests from a deposed leader of an older term |
| `votedFor` | Candidate this node voted for in `currentTerm`, or none | After a restart, the node forgets its vote and votes again in the same term, so two candidates can each collect a majority: **two leaders in one term** |
| `log[]` | All entries: `(term, index, command)` | An entry the node acknowledged, and the leader counted toward a commit, vanishes |

### Volatile State

Rebuilt after a restart:

| Field | Held by | Meaning |
| --- | --- | --- |
| `commitIndex` | Every node | Highest log index known to be committed |
| `lastApplied` | Every node | Highest index applied to the state machine |
| `nextIndex[]` | Leader, one per follower | Index of the next entry to send to that follower |
| `matchIndex[]` | Leader, one per follower | Highest index known to be stored on that follower |

---

## 5. Leader Election

A leader sends periodic **heartbeats** (`AppendEntries` with no entries) to every follower. A follower that hears nothing for its **election timeout** starts an election:

1. Increment `currentTerm`, become a Candidate, vote for itself (persist both).
2. Send `RequestVote` to every other node.
3. Become leader on votes from a majority; step down if it hears a leader of its term or any higher term; start a new election if the timeout passes again.

### `RequestVote`

| Argument | Meaning |
| --- | --- |
| `term` | Candidate's term |
| `candidateId` | Who is asking |
| `lastLogIndex` | Index of the candidate's last log entry |
| `lastLogTerm` | Term of the candidate's last log entry |

The receiver replies with its `currentTerm` and `voteGranted`, following these rules in order:

1. If `term < currentTerm`: reject.
2. If `term > currentTerm`: set `currentTerm = term`, clear `votedFor`, become Follower.
3. Grant the vote only if `votedFor` is empty or already equals `candidateId`, **and** the candidate's log is at least as up to date as its own (below). Persist `votedFor` before replying.

**"At least as up to date"** compares last entries: the log whose last entry has the **higher term** is more up to date; if the last terms are equal, the **longer** log is. Term is compared first because a short log ending in a recent term reflects a newer leader's decisions than a long log full of stale entries.

### Why This Elects at Most One Leader, With Every Committed Entry

- **One leader per term:** each node votes at most once per term (and remembers it on disk), and a leader needs a majority. Two candidates in the same term would need two majorities, which would share a node that voted twice.
- **The election restriction:** a committed entry is stored on a majority. A candidate needs votes from a majority. Those majorities share at least one node, which holds the committed entry, and that node refuses to vote for a candidate whose log is less up to date. So a candidate missing a committed entry can never win.

### Randomized Timeouts

If every follower used the same timeout, they'd all become candidates at once, split the votes, time out together, and repeat forever. Each follower instead picks its timeout at random, say between 150 and 300 ms, and picks again every election. Usually one follower times out first, collects votes before anyone else starts, and wins cleanly.

### Higher Terms Always Win

On any RPC request or response carrying a term higher than `currentTerm`, a node sets `currentTerm` to it, clears `votedFor`, and becomes a Follower. That rule is what made S1 step down when the partition in section 1 healed.

---

## 6. Log Replication

When a client sends a command to the leader:

1. The leader appends `(currentTerm, command)` to its log and persists it.
2. It sends the entry to every follower in `AppendEntries`.
3. Once the entry is stored on a majority (counting itself), it is committed. The leader applies it, replies to the client, and tells followers the new `commitIndex` in later `AppendEntries`.

### `AppendEntries`

| Argument | Meaning |
| --- | --- |
| `term` | Leader's term |
| `leaderId` | So followers can redirect clients |
| `prevLogIndex` | Index of the entry immediately before the new ones |
| `prevLogTerm` | Term of that entry |
| `entries[]` | New entries to store (empty for a heartbeat) |
| `leaderCommit` | Leader's `commitIndex` |

The receiver replies with its `currentTerm` and `success`, following these rules:

1. If `term < currentTerm`: reply false.
2. If its log has no entry at `prevLogIndex` whose term equals `prevLogTerm`: reply false.
3. For each new entry: if an existing entry at the same index has a **different term**, delete it and every entry after it.
4. Append any new entries not already in the log.
5. If `leaderCommit > commitIndex`: set `commitIndex = min(leaderCommit, index of the last new entry)`.

Rule 2 is the **consistency check**, and it gives Raft its key invariant, the **Log Matching Property**: if two logs have an entry with the same index and term, the logs are identical in every entry up to that index. A follower that accepts an `AppendEntries` therefore matches the leader up to the end of the new entries.

Rule 3 deletes only on an actual conflict. A delayed, older `AppendEntries` can arrive after a newer one; its entries already match what the follower has, so nothing is deleted. A follower that instead truncated its log to `prevLogIndex + len(entries)` would throw away entries it had already acknowledged and the leader had counted toward a commit.

### Repairing a Divergent Follower, Traced

The leader of term 3 has a 5-entry log. Follower F was briefly leader in term 2 and kept three entries that were never committed:

| Index | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- |
| Leader (term 3) | 1 | 1 | 2 | 3 | 3 | — |
| Follower F | 1 | 1 | 2 | 2 | 2 | 2 |

The numbers are each entry's term. A new leader initializes `nextIndex[F]` to its last index + 1 = 6, and `matchIndex[F]` to 0:

| Round | `prevLogIndex` | `prevLogTerm` | F's entry there | Result | Leader's next step |
| --- | --- | --- | --- | --- | --- |
| 1 | 5 | 3 | term 2 | Reject: terms differ | `nextIndex[F] = 5` |
| 2 | 4 | 3 | term 2 | Reject | `nextIndex[F] = 4` |
| 3 | 3 | 2 | term 2 | Match; sends entries 4–5 | — |

In round 3, rule 3 finds F's entry 4 (term 2) conflicting with the new entry 4 (term 3), deletes F's entries 4, 5, and 6, and appends the leader's 4 and 5. F now holds `1 1 2 3 3`, identical to the leader. The leader sets `matchIndex[F] = 5` and `nextIndex[F] = 6`.

Backing up one entry per round trip is slow for a follower that is thousands of entries behind. A common optimization: on rejection, the follower also returns the term of its conflicting entry and the first index it holds for that term. Here F would answer "conflict term 2, first index 3," and the leader would jump `nextIndex[F]` straight to the entry after its own last term-2 entry, index 4, skipping a round.

### Advancing the Commit Index

After each successful reply, the leader updates `matchIndex[F]`. It then finds the highest index $N$ such that a majority of nodes have `matchIndex` ≥ $N$ (itself included), **and** `log[N].term == currentTerm`, and sets `commitIndex = N`. The second condition, counting only entries from the current term, prevents a subtle way of losing committed data.

---

## 7. The Whole Protocol

```mermaid
flowchart TB
    t["Follower: no heartbeat within random timeout"] --> c["Candidate: term + 1, vote self, persist, RequestVote to all"]
    c -->|"majority grants (log up-to-date check)"| l["Leader: init nextIndex = last + 1, matchIndex = 0"]
    l --> ae["AppendEntries: prevLogIndex, prevLogTerm, entries, leaderCommit"]
    ae -->|"reject"| back["Back up nextIndex, retry"] --> ae
    ae -->|"accept: delete conflicts, append, persist"| m["Update matchIndex"]
    m --> ci["commitIndex = highest N on a majority with log[N].term == currentTerm"]
    ci --> apply["Apply committed entries in order to the state machine"]
    anyhigher["Any message with a higher term"] --> f["Step down to Follower"]
```

Raft keeps every safety argument inside two overlaps: the majority that elected a leader overlaps every majority that committed an entry, and the consistency check makes each accepted `AppendEntries` prove the logs match up to that point. Everything else is retrying until those overlaps succeed.

---

## Further Reading

- Ongaro and Ousterhout, ["In Search of an Understandable Consensus Algorithm (Extended Version)"](https://raft.github.io/raft.pdf): §5.1–5.4 and Figure 2 (the complete RPC and state specification).
- *Designing Data-Intensive Applications*, 2nd edition, [local](../../../resources/books/ddia.pdf): chapter 10 ("Consensus," "Consensus in Practice").
- *Database Internals*, [local](../../../resources/books/database-internals.pdf): chapter 14 (consensus: Raft, Paxos).
- [The Raft visualization](https://raft.github.io/) for stepping through elections and replication.

---

## Q&A

<!-- id: ds-cons-three-properties p1 -->
<details>
<summary>What are the three formal properties of consensus?</summary>

Agreement (same decision), validity (proposed value), and termination (non-faulty nodes eventually decide).
</details>

<!-- id: ds-cons-two-nodes-fail -->
<details>
<summary>Why can't a 2-node cluster tolerate even 1 node failure?</summary>

Neither node can tell a crashed peer from a partition without split brain or halting.
</details>

<!-- id: ds-cons-majority-overlap -->
<details>
<summary>Why does a majority quorum of <code>floor(N/2) + 1</code> prevent split brain?</summary>

Any two majorities share at least one node, preventing conflicting leaders or commits.
</details>

<!-- id: ds-cons-odd-sizes -->
<details>
<summary>Why run 3 or 5 consensus nodes instead of 4?</summary>

3 and 4 nodes both tolerate 1 crash (`2f+1`), but 4 forces a larger quorum.
</details>

<!-- id: ds-cons-rsm -->
<details>
<summary>How does a replicated state machine keep all replicas identical?</summary>

Every replica applies the same ordered log of deterministic commands from the same initial state.
</details>

<!-- id: ds-raft-three-roles -->
<details>
<summary>What are the three node roles in Raft?</summary>

Follower, Candidate, and Leader—with at most one Leader per term.
</details>

<!-- id: ds-raft-persistent-state -->
<details>
<summary>Which three Raft fields must be fsynced to disk before replying to any RPC?</summary>

`currentTerm`, `votedFor`, and `log[]`—all three are required for crash safety.
</details>

<!-- id: ds-raft-votedfor-ram-bug p1 -->
<details>
<summary>What breaks if a Raft node keeps <code>votedFor</code> in RAM instead of fsyncing it?</summary>

A restarted node forgets its vote, votes twice in one term, and can elect two leaders.
</details>

<!-- id: ds-raft-volatile-state p2 -->
<details>
<summary>Which two volatile arrays does a Raft leader rebuild in RAM to track followers?</summary>

`nextIndex[]` (next entry to send) and `matchIndex[]` (highest entry confirmed replicated).
</details>

<!-- id: ds-raft-random-timeout -->
<details>
<summary>Why does Raft randomize follower election timeouts (e.g., 150–300 ms)?</summary>

So one follower times out first and wins cleanly instead of repeating split votes.
</details>

<!-- id: ds-raft-log-uptodate p1 -->
<details>
<summary>When is a Raft candidate's log considered "at least as up-to-date" as a voter's?</summary>

Higher last-entry term, or equal last-entry term with a log at least as long.
</details>

<!-- id: ds-raft-election-restriction -->
<details>
<summary>Why can't a Raft candidate missing a committed entry ever win an election?</summary>

Committed entries live on a majority, so at least one voter rejects any older log.
</details>

<!-- id: ds-raft-higher-term p1 -->
<details>
<summary>What must a Raft leader or candidate do upon seeing any message with a higher term?</summary>

Update `currentTerm`, clear `votedFor`, and immediately step down to Follower.
</details>

<!-- id: ds-raft-prev-log-check p1 -->
<details>
<summary>What happens when a follower fails Raft's <code>(prevLogIndex, prevLogTerm)</code> check?</summary>

Follower rejects; leader backs up `nextIndex` until logs match and overwrites conflicting suffixes.
</details>

<!-- id: ds-raft-log-matching p1 -->
<details>
<summary>What does Raft's Log Matching Property guarantee?</summary>

Two logs sharing an entry's index and term are identical up to that index.
</details>

<!-- id: ds-raft-stale-append-truncate p2 -->
<details>
<summary>A delayed older <code>AppendEntries</code> arrives with entries that match the log. What must the follower not do?</summary>

Truncate after them: delete only on a term conflict, or acknowledged entries vanish.
</details>

<!-- id: ds-raft-commit-rule p1 -->
<details>
<summary>When does a Raft leader advance <code>commitIndex</code> to N?</summary>

A majority has `matchIndex ≥ N` and `log[N].term == currentTerm`.
</details>

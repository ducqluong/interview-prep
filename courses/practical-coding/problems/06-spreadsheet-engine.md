# Spreadsheet Engine

Read after attempting [PRACTICE.md](../PRACTICE.md) #05. Pattern: [in-memory indexing and transactions](../patterns/05-in-memory-indexing-and-transactions.md).

This breakdown uses Python: the interesting part is the graph, and Python keeps the parsing out of the way. The same structure translates directly to C++ with `unordered_map<string, unordered_set<string>>`.

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | `set(cell, text)` where text is a number (`"5"`) or a formula of cell references and numbers (`"=A1+B2+3"`); `get(cell)` returns the value |
| 2 | Changing a cell updates everything that depends on it, efficiently |
| 3 | Reject formulas that would create a cycle, leaving the sheet unchanged |

**Semantics to pin down:**

- A never-set cell reads as 0.
- Formulas are sums (add `*`, `-`, functions later; the dependency structure doesn't change).
- A rejected `set` must not modify anything: no half-updated edges or values.

**Design driver.** `get` should be fast and a change should recompute only what it affects, exactly once each, which requires knowing the dependency graph in both directions.

## 2. Domain Model and API

| Structure | Holds |
| --- | --- |
| `formula[cell]` | Parsed terms: cell names and constants |
| `value[cell]` | Cached current value |
| `deps[cell]` | Cells this cell reads |
| `dependents[cell]` | Cells that read this cell (the reverse edges) |

```python
class Sheet:
    def set(self, cell: str, text: str) -> None: ...   # raises CycleError
    def get(self, cell: str) -> int: ...
```

## 3. V1: Evaluate Recursively on Every Read

```python
class Sheet:
    def __init__(self):
        self.formula = {}

    def set(self, cell, text):
        self.formula[cell] = parse(text)

    def get(self, cell):
        return sum(self.get(t) if isinstance(t, str) else t
                   for t in self.formula.get(cell, []))
```

Simple, always fresh, and broken twice over.

**Exponential work on shared dependencies.** A **diamond**: `B1 = A1+1`, `C1 = A1+2`, `D1 = B1+C1`. `get("D1")` evaluates `A1` twice, once through each path. Stack diamonds and the count doubles each layer:

| Layers of diamonds | Evaluations of the bottom cell for one `get` at the top |
| --- | --- |
| 1 | 2 |
| 10 | 1,024 |
| 30 | ~1 billion |

**Infinite recursion on cycles.** `A1 = B1+1`, `B1 = A1+1`: `get("A1")` calls `get("B1")` calls `get("A1")` until the stack overflows. Nothing stopped the cycle from being entered in the first place.

**Every read pays.** A dashboard reading 10,000 cells 10 times a second recomputes them all, every time.

## 4. Part 2: A Dependency Graph With Cached Values

### Keep Both Directions of Each Edge

When `D1 = B1+C1` is set, record `deps[D1] = {B1, C1}` and add `D1` to `dependents[B1]` and `dependents[C1]`. Changing a formula first removes the cell from its old dependencies' `dependents` sets, then adds the new ones, so the reverse edges never go stale. `deps` answers "what does this cell need?"; `dependents` answers "who must update when this changes?"

### Recompute Only What Changed, Once Each, in Order

After `set(cell)`, three steps:

1. **Collect the affected cells**: walk `dependents` from `cell` (it and everything downstream).
2. **Order them** so every cell comes after the cells it reads, a **topological order**. Kahn's algorithm does this: count, for each affected cell, how many of its inputs are also affected; start with those whose count is 0; each time a cell is evaluated, decrement its dependents' counts and add any that reach 0.
3. **Evaluate in that order**, reading inputs from the cache.

Trace `set("A1", "10")` on the diamond (`B1 = A1+1`, `C1 = A1+2`, `D1 = B1+C1`):

| Step | Ready queue | Evaluate | Remaining input counts |
| --- | --- | --- | --- |
| Start | `[A1]` | — | B1: 1, C1: 1, D1: 2 |
| 1 | `[B1, C1]` | A1 = 10 | B1: 0, C1: 0, D1: 2 |
| 2 | `[C1]` | B1 = 11 | D1: 1 |
| 3 | `[D1]` | C1 = 12 | D1: 0 |
| 4 | `[]` | D1 = 23 | — |

Four evaluations for four cells, however deep the diamonds go; `D1` is evaluated only after both its inputs are current. `get` becomes a dictionary lookup.

### Eager vs. Lazy

| Strategy | `set` cost | `get` cost | Best when |
| --- | --- | --- | --- |
| **Eager** (above): recompute downstream on every `set` | $O(\text{affected})$ | $O(1)$ | Reads outnumber writes, as in most sheets |
| **Lazy**: `set` only marks downstream cells dirty; `get` recomputes a dirty cell (and its dirty inputs) on demand | $O(\text{affected})$ to mark | Recompute if dirty | Many writes between reads, such as a bulk import |

Both need the same graph; the difference is when the evaluation runs.

## 5. Part 3: Cycle Detection Before Committing

A new formula for `cell` creates a cycle exactly when one of its new dependencies already depends, directly or transitively, on `cell`. So before changing anything, search from the new dependencies along `deps`; if the search reaches `cell`, reject.

Trace `set("A1", "=D1+1")` on the diamond:

| Visit | Its dependencies | Reached A1? |
| --- | --- | --- |
| D1 | B1, C1 | No |
| C1 | A1 | **Yes**: reject |

Because the check runs first, a rejected formula leaves edges, formulas, and values exactly as they were. A formula referencing its own cell (`A1 = A1+1`) is caught on the first visit. The check costs $O(\text{cells reachable from the new dependencies})$, usually far smaller than the sheet.

```mermaid
flowchart TB
    A1["A1 = 10"] --> B1["B1 = A1+1"]
    A1 --> C1["C1 = A1+2"]
    B1 --> D1["D1 = B1+C1"]
    C1 --> D1
    D1 -.->|"proposed A1 = D1+1: search deps from D1 reaches A1, rejected"| A1
```

### Final Code

```python
import re
from collections import defaultdict, deque

REF = re.compile(r"[A-Z]+[0-9]+")


class CycleError(ValueError):
    pass


class Sheet:
    def __init__(self):
        self.formula = {}                    # cell -> list of terms: cell names or ints
        self.value = {}                      # cell -> cached value
        self.deps = defaultdict(set)         # cell -> cells it reads
        self.dependents = defaultdict(set)   # cell -> cells that read it

    def set(self, cell, text):
        terms = self._parse(text)
        new_deps = {t for t in terms if isinstance(t, str)}
        if self._reaches(new_deps, cell):    # check before changing anything
            raise CycleError(f"{cell} would depend on itself")
        for d in self.deps[cell]:            # rewire edges
            self.dependents[d].discard(cell)
        self.deps[cell] = new_deps
        for d in new_deps:
            self.dependents[d].add(cell)
        self.formula[cell] = terms
        self._recompute_from(cell)

    def get(self, cell):
        return self.value.get(cell, 0)       # O(1): values are kept current

    def _parse(self, text):
        if not text.startswith("="):
            return [int(text)]
        terms = []
        for tok in text[1:].split("+"):
            tok = tok.strip()
            terms.append(tok if REF.fullmatch(tok) else int(tok))
        return terms

    def _reaches(self, starts, target):
        """Does any cell in `starts` depend, directly or transitively, on `target`?"""
        stack, seen = list(starts), set()
        while stack:
            c = stack.pop()
            if c == target:
                return True
            if c not in seen:
                seen.add(c)
                stack.extend(self.deps[c])
        return False

    def _recompute_from(self, cell):
        # 1. Every cell downstream of `cell`, including itself.
        affected, stack = set(), [cell]
        while stack:
            c = stack.pop()
            if c not in affected:
                affected.add(c)
                stack.extend(self.dependents[c])
        # 2. Kahn's algorithm on that subgraph: each cell is evaluated once, after its inputs.
        indeg = {c: sum(1 for d in self.deps[c] if d in affected) for c in affected}
        ready = deque(c for c in affected if indeg[c] == 0)
        while ready:
            c = ready.popleft()
            self.value[c] = sum(self.value.get(t, 0) if isinstance(t, str) else t
                                for t in self.formula.get(c, []))
            for nxt in self.dependents[c]:
                if nxt in affected:
                    indeg[nxt] -= 1
                    if indeg[nxt] == 0:
                        ready.append(nxt)
```

### Tests

```python
s = Sheet()
s.set("A1", "1")
s.set("B1", "=A1+1")
s.set("C1", "=A1+2")
s.set("D1", "=B1+C1")
assert s.get("D1") == 5                  # 2 + 3

s.set("A1", "10")
assert s.get("D1") == 23                 # 11 + 12; each cell recomputed once

try:
    s.set("A1", "=D1+1")                 # A1 -> D1 -> B1 -> A1
    assert False, "cycle not detected"
except CycleError:
    pass
assert s.get("A1") == 10                 # the rejected formula changed nothing

s.set("B1", "7")                         # B1 no longer reads A1
assert s.get("D1") == 19
s.set("A1", "0")
assert s.get("D1") == 9                  # only C1 and D1 recomputed
assert s.get("Z9") == 0                  # never-set cells read as 0
```

## 6. Complexity and Edge Cases

| Operation | Time |
| --- | --- |
| `get` | $O(1)$ |
| `set`, no cycle | $O(T + R + A + E_A)$: parse $T$ terms, cycle search over $R$ reachable cells, recompute $A$ affected cells and their $E_A$ edges |
| Memory | $O(\text{cells} + \text{edges})$, with each edge stored twice |

Edge cases to say aloud: setting a cell to its current formula (still recomputes; fine); a formula referencing a never-set cell (reads 0, and setting that cell later updates the formula's cell, because the edge already exists); replacing a formula with a constant (old edges removed, so old inputs no longer trigger it); very long dependency chains (iterative traversals avoid Python's recursion limit).

## 7. What Interviewers Probe Next

**"Add `SUM(A1:A100)`."** A range is just many dependencies. For huge ranges, store the range once and index cells by column, so a change to `A57` finds range formulas covering it without one edge per cell.

**"Undo."** Record each `set` as a command holding the previous text; undo calls `set` with the old text, which reuses all the graph and recompute logic.

**"Errors like division by zero."** Make values a small variant: a number or an error. An error propagates through any formula that reads it, the way spreadsheets show `#DIV/0!` downstream.

**"Concurrent editors."** Serialize `set` calls through one lock or one queue (each `set` touches a connected region of the graph, so fine-grained locking is hard to get right); readers can read the cache under a shared lock.

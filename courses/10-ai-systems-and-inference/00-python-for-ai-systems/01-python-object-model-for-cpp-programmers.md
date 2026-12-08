# Python's Object Model for C++ Programmers

PyTorch, vLLM, SGLang, and Dynamo's front ends are Python. Their syntax reads easily, but a C++ programmer misreads their meaning in predictable places: assignment copies nothing, objects die by reference count instead of at a closing brace, and `a @ b` is a method call chosen at runtime. This lesson rebuilds those semantics from the memory up.

## 1. Assignment Copies a Reference, Never an Object

Start with four lines whose C++ twin behaves differently:

```python
a = [1, 2, 3]
b = a
b.append(4)
print(a)        # [1, 2, 3, 4]
```

In C++, `std::vector<int> b = a;` copies three integers into a second buffer. In Python, every value lives in a heap object, and a variable is only a **name** bound to a pointer to that object. `b = a` copies the pointer. Both names now reach the same list, so a change through `b` shows up through `a`.

```mermaid
flowchart LR
    a["name a"] --> L["list object<br/>refcount 2<br/>[1, 2, 3, 4]"]
    b["name b"] --> L
```

Every object carries three things: an identity (its address, `id(x)`), a type, and a reference count. Two operators read different parts:

| Expression | Compares | `a = [1]; b = [1]` | `a = [1]; b = a` |
| --- | --- | --- | --- |
| `a == b` | Values, via `__eq__` | `True` | `True` |
| `a is b` | Identity, the addresses | `False` | `True` |

Integers are objects too. CPython caches the small ones (`-5` to `256`), so `x is y` can be `True` for `100` and `False` for `1000` holding equal values. Use `is` only for singletons such as `None`.

## 2. Mutation Versus Rebinding

An object is **mutable** if it can change in place (`list`, `dict`, `set`, a tensor) and **immutable** if it can't (`int`, `float`, `str`, `tuple`). The distinction decides what a line does:

| Line | `x` is an `int` | `x` is a `list` |
| --- | --- | --- |
| `x += 1` / `x += [1]` | Builds a new `int` and rebinds `x` | Calls `__iadd__`, which extends the same list |
| `x = x + 1` / `x = x + [1]` | Builds a new object, rebinds `x` | Builds a new list, rebinds `x`; other names keep the old one |

Function arguments follow the same rule: the parameter is a new name bound to the caller's object. Mutating through it changes the caller's object, and rebinding it changes only the local name.

```python
def extend(xs):
    xs += [4]       # mutates the caller's list

def bump(n):
    n += 1          # rebinds the local name only

nums, count = [1, 2, 3], 7
extend(nums)        # nums is now [1, 2, 3, 4]
bump(count)         # count is still 7
```

Two aliasing traps follow directly.

**Default arguments are evaluated once**, when `def` runs, not on each call. A mutable default is one shared object:

```python
def add(item, acc=[]):
    acc.append(item)
    return acc

add(1)   # [1]
add(2)   # [1, 2]: the same list as the first call
```

The fix is `acc=None` and `if acc is None: acc = []` inside the body.

**Repeating a list repeats references.** `grid = [[0] * 3] * 3` builds one inner list and three pointers to it, so `grid[0][0] = 1` changes all three rows. `[[0] * 3 for _ in range(3)]` builds three lists.

When you do want a copy, say which depth: `list(a)`, `a[:]`, and `copy.copy(a)` copy only the outer container (the elements are still shared), and `copy.deepcopy(a)` copies recursively.

## 3. Lifetime: Reference Counts, the Cycle Collector, and `with`

CPython frees an object the moment its reference count reaches zero, much like the last `shared_ptr` going away:

| Step | Line | Refcount of the list |
| --- | --- | --- |
| 1 | `a = [0] * 1_000_000` | 1 |
| 2 | `b = a` | 2 |
| 3 | `del a` | 1 |
| 4 | `b = None` | 0: freed immediately |

Reference counting can't free a **cycle**: if `x.peer = y` and `y.peer = x`, each keeps the other's count at 1 after every outside name is gone. A separate **cycle collector** (the `gc` module) runs from time to time, finds groups of objects reachable only from each other, and frees them. That means a cyclic object's `__del__` runs at an unpredictable later time, and `__del__` is not guaranteed to run at interpreter exit.

So Python has no destructor you can rely on for cleanup, and no closing brace either: a variable created inside an `if` or `for` stays alive until the function returns. The deterministic cleanup tool is the `with` statement:

```python
with open("weights.bin", "rb") as f:
    header = f.read(64)
# f.__exit__ has run here, even if read() raised
```

`with` calls the object's `__enter__` at the start and its `__exit__` at the end of the block, on normal exit and on an exception alike. It is Python's RAII, and it shows up throughout ML code as a scoped mode switch: `with torch.no_grad():` turns off gradient recording, and `with torch.cuda.stream(s):` sends the block's kernels to stream `s`; both restore the previous state on exit.

## 4. Operators Are Method Calls Found at Runtime

Python's syntax maps onto special "dunder" (double-underscore) methods on the object's type:

| You write | Python calls |
| --- | --- |
| `len(x)` | `type(x).__len__(x)` |
| `x[i]` | `type(x).__getitem__(x, i)` |
| `a + b` | `type(a).__add__(a, b)` |
| `a @ b` | `type(a).__matmul__(a, b)` |
| `for v in x` | `type(x).__iter__(x)` |
| `f(3)` | `type(f).__call__(f, 3)` |

It resembles C++ operator overloading, but nothing is resolved at compile time. Any object that has the right method works (**duck typing**), and a missing method is a `TypeError` when the line runs, not a compile error. `q @ k.transpose(-2, -1)` in attention code is `Tensor.__matmul__`, which hands the work to a C++ kernel. An `nn.Module` is callable because it defines `__call__`, which runs hooks and then your `forward`.

Finding a method is itself work. `obj.attr` looks in the instance's `__dict__`, then walks the class and its base classes (the **method resolution order**). Each step of a Python loop also decodes bytecode and boxes and unboxes number objects. A pure-Python loop iteration costs tens of nanoseconds, against about a nanosecond for the same C++ loop, a 30–100× gap. That gap is why every hot path in an inference engine is a call into C++ or CUDA, and the Python around it only decides what to call.

## 5. Iterators and Generators: Paused Functions

A `for` loop calls `iter(x)` once to get an iterator, then calls `next()` on it until it raises `StopIteration`. A function containing `yield` is a **generator function**: calling it runs no code and returns a generator object, a paused function frame that implements `next()`.

```python
def tokens(ids):
    for t in ids:
        yield f"<{t}>"

g = tokens([7, 9])
```

| Call | What runs | Returns |
| --- | --- | --- |
| `g = tokens([7, 9])` | Nothing; the frame is created paused | A generator object |
| `next(g)` | Up to the first `yield`; `t = 7` stays alive in the frame | `"<7>"` |
| `next(g)` | Resumes after `yield`, loops, stops at `yield` again | `"<9>"` |
| `next(g)` | Loop ends, function returns | Raises `StopIteration` |

A generator produces one value at a time, so `sum(x * x for x in range(10**9))` needs constant memory while `sum([x * x for x in range(10**9)])` first builds a billion-element list. Streaming output is the same shape: a server yields each token as it is decoded instead of returning the finished string.

## 6. Decorators: Functions That Replace Functions

Functions are objects you can pass and return, and an inner function keeps the variables of the function it was defined in (a **closure**). A decorator uses both:

```python
@timed
def step(batch): ...
```

is exactly `step = timed(step)`. The name `step` now refers to whatever `timed` returned, usually a wrapper that does extra work around the original. A decorator with arguments, such as `@functools.lru_cache(maxsize=128)`, is a call that returns the decorator. In ML code you will read `@torch.no_grad()` (the whole function runs without gradient recording), `@torch.compile` (the function is traced and compiled on its first call), and `@dataclass`.

## 7. Dataclasses and Type Hints

`@dataclass` reads a class's annotated fields and writes `__init__`, `__repr__`, and `__eq__` for you, which is why request and config objects in serving code are short:

```python
from dataclasses import dataclass, field

@dataclass
class Request:
    request_id: str
    max_tokens: int = 16
    output_ids: list[int] = field(default_factory=list)
```

`field(default_factory=list)` exists because of the default-argument rule from section 2: a plain `= []` would share one list between all requests, so `dataclass` rejects it, and the factory builds a fresh list per instance. `@dataclass(frozen=True)` makes assignment to fields raise an error, and `slots=True` (Python 3.10+) stores fields in fixed slots instead of a per-instance `__dict__`, saving memory across millions of objects.

The annotations (`max_tokens: int`) are **type hints**, and the interpreter doesn't enforce them: `Request(request_id=5, max_tokens="many")` runs without complaint. Static checkers such as mypy and pyright read the hints before the code runs. Read them as documentation the tooling checks, not as C++ types.

## Further Reading

- [Python Language Reference: Data model](https://docs.python.org/3/reference/datamodel.html), sections 3.1 "Objects, values and types" and 3.3 "Special method names".
- [Python Programming FAQ](https://docs.python.org/3/faq/programming.html): "Why are default values shared between objects?" and "How do I create a multidimensional list?".
- [`gc`: Garbage Collector interface](https://docs.python.org/3/library/gc.html).
- [Functional Programming HOWTO](https://docs.python.org/3/howto/functional.html): "Iterators" and "Generators".
- [`dataclasses`: Data Classes](https://docs.python.org/3/library/dataclasses.html).

## Q&A

<!-- id: ai-py-assign-alias -->
<details>
<summary><code>b = a; b.append(4)</code> on a list. What happens to <code>a</code>?</summary>

It changes too: assignment copies a reference, so both names share one list.
</details>

<!-- id: ai-py-is-vs-eq -->
<details>
<summary><code>a == b</code> vs. <code>a is b</code>: what does each compare?</summary>

`==` compares values through `__eq__`; `is` compares object identity.
</details>

<!-- id: ai-py-small-int-cache p2 -->
<details>
<summary>Why can <code>x is y</code> be <code>True</code> for two variables holding <code>100</code> but <code>False</code> for <code>1000</code>?</summary>

CPython caches integers from -5 to 256 as shared objects.
</details>

<!-- id: ai-py-iadd-list-vs-int p1 -->
<details>
<summary><code>x += 1</code> on an <code>int</code> vs. <code>x += [1]</code> on a <code>list</code>: what does each do to the object?</summary>

The int line rebinds `x` to a new object; the list line extends it in place.
</details>

<!-- id: ai-py-arg-passing p1 -->
<details>
<summary>A function runs <code>n += 1</code> on an <code>int</code> argument. Does the caller's variable change?</summary>

No: the parameter is a local name, and rebinding it leaves the caller's object alone.
</details>

<!-- id: ai-py-mutable-default -->
<details>
<summary><code>def add(x, acc=[])</code> returns <code>[1]</code>, then <code>[1, 2]</code> on the next call. Why?</summary>

Defaults are evaluated once at `def` time, so every call shares one list.
</details>

<!-- id: ai-py-list-repeat-alias p1 -->
<details>
<summary><code>grid = [[0] * 3] * 3; grid[0][0] = 1</code> changes all three rows. Why?</summary>

`* 3` repeats a reference, so all three rows are one inner list.
</details>

<!-- id: ai-py-shallow-copy -->
<details>
<summary>What does <code>list(a)</code> or <code>a[:]</code> share with <code>a</code>?</summary>

The element objects: it copies only the outer list; `copy.deepcopy` copies recursively.
</details>

<!-- id: ai-py-refcount-free -->
<details>
<summary>When does CPython free an object that isn't part of a reference cycle?</summary>

Immediately, when its reference count drops to zero.
</details>

<!-- id: ai-py-cycle-gc p1 -->
<details>
<summary><code>x.peer = y; y.peer = x</code>, then both names are deleted. What frees them?</summary>

The cycle collector, later, because each still holds the other's count at 1.
</details>

<!-- id: ai-py-del-unreliable p1 -->
<details>
<summary>Why not release a GPU buffer or file in <code>__del__</code>?</summary>

Its timing is unpredictable for cycles, and it may not run at interpreter exit.
</details>

<!-- id: ai-py-with-exit -->
<details>
<summary>An exception is raised inside a <code>with</code> block. Does <code>__exit__</code> run?</summary>

Yes: it runs on every exit, which makes `with` Python's RAII.
</details>

<!-- id: ai-py-block-scope p1 -->
<details>
<summary>A variable is created inside an <code>if</code> block. When does its name go away?</summary>

When the function returns: Python has function scope, not block scope.
</details>

<!-- id: ai-py-matmul-dunder p2 -->
<details>
<summary>What does <code>q @ k</code> call on a PyTorch tensor?</summary>

`Tensor.__matmul__`, looked up at runtime, which dispatches to a C++ kernel.
</details>

<!-- id: ai-py-duck-typing p2 -->
<details>
<summary>An object lacks <code>__len__</code> and you call <code>len()</code> on it. When does the error surface?</summary>

At runtime as a `TypeError`, on the line that calls it.
</details>

<!-- id: ai-py-loop-cost p1 -->
<details>
<summary>Roughly how much slower is a pure-Python loop iteration than the same C++ loop?</summary>

About 30–100×: tens of nanoseconds against about one.
</details>

<!-- id: ai-py-generator-call p1 -->
<details>
<summary>Calling a function that contains <code>yield</code> runs how much of its body?</summary>

None: it returns a paused generator; each `next()` runs to the next `yield`.
</details>

<!-- id: ai-py-generator-memory p1 -->
<details>
<summary><code>sum(x*x for x in range(10**9))</code> vs. <code>sum([x*x for x in range(10**9)])</code>: memory?</summary>

The generator uses constant memory; the list comprehension materializes a billion elements first.
</details>

<!-- id: ai-py-decorator-desugar p1 -->
<details>
<summary><code>@timed</code> above <code>def step(...)</code> is shorthand for what?</summary>

`step = timed(step)`: the name is rebound to whatever `timed` returns.
</details>

<!-- id: ai-py-dataclass-factory p1 -->
<details>
<summary>Why does a dataclass need <code>field(default_factory=list)</code> instead of <code>= []</code>?</summary>

A plain default would be one list shared by every instance.
</details>

<!-- id: ai-py-type-hints p1 -->
<details>
<summary><code>Request(max_tokens="many")</code> with <code>max_tokens: int</code> annotated. What happens at runtime?</summary>

Nothing: hints aren't enforced; only static checkers like mypy flag it.
</details>

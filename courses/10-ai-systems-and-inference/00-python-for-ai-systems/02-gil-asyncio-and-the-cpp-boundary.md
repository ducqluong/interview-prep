# The GIL, asyncio, and the C++ Boundary

An inference server written in Python runs thousands of streaming requests and keeps a GPU busy, yet Python can run only one thread's bytecode at a time. That works because the server's Python mostly waits: on sockets, on other processes, and on C++ and CUDA code that runs without Python's lock. This lesson traces where the lock is held, where it is released, and what that means for threads, processes, `asyncio`, and calls into PyTorch.

## 1. Four Threads, One Core's Worth of Work

```python
import threading

def count(n):
    total = 0
    for i in range(n):
        total += i

threads = [threading.Thread(target=count, args=(50_000_000,)) for _ in range(4)]
for t in threads: t.start()
for t in threads: t.join()
```

On an 8-core machine, this takes about as long as calling `count` four times in a row. The threads are real OS threads, but CPython has a **Global Interpreter Lock (GIL)**: one mutex that a thread must hold to execute Python bytecode. It exists because every object's reference count is a plain integer that every line of bytecode increments and decrements. Making each of those updates atomic, or giving every object its own lock, would slow down all single-threaded code, so CPython guards the whole interpreter with one lock instead.

A thread gives up the GIL in three situations:

| Event | Why it releases | Effect |
| --- | --- | --- |
| Blocking I/O: `socket.recv`, `file.read`, `time.sleep` | The C code drops the GIL before the system call | Other threads run while this one waits |
| A C extension releases it explicitly | NumPy and PyTorch drop it around large native operations | Native work runs in parallel across threads |
| The switch interval expires | The interpreter forces a handoff, by default every 5 ms (`sys.getswitchinterval()` is `0.005`) | Bytecode threads take turns; they never run at once |

So threads speed up I/O-bound and native-heavy work, and do nothing for pure-Python computation:

| Workload in each of 4 threads | Runs in parallel? |
| --- | --- |
| Pure-Python loop like `count` | No: one thread holds the GIL at a time |
| Waiting on HTTP responses or a socket | Yes: waiting threads don't hold the GIL |
| A large `torch.matmul` on CPU tensors | Mostly: the C++ kernel runs without the GIL |

CPython 3.13 and later also ship an optional **free-threaded** build (PEP 703) with no GIL. The default build still has one, and so do most deployed serving stacks.

## 2. Processes: One GIL Each

`multiprocessing` starts separate interpreter processes. Each has its own GIL, so pure-Python work runs on several cores at once. The cost moves to the boundary: arguments and results are **pickled** (serialized to bytes) and copied between processes, and each process carries its own interpreter, imports, and memory.

How a child process starts matters on a GPU machine:

| Start method | How the child begins | With CUDA |
| --- | --- | --- |
| `fork` | A copy of the parent's memory, including its CUDA state | Breaks: the CUDA runtime does not support use in a forked child once the parent has initialized it |
| `spawn` | A fresh interpreter that imports the program again | Works: the child initializes CUDA itself |

This is why multi-process inference engines start their GPU workers with `spawn`, and why they pass only small messages (token IDs, block tables) between processes, through queues or shared memory, rather than pickling large tensors.

## 3. asyncio: Many Waits on One Thread

A server holding 2,000 open SSE streams spends almost all its time waiting for the next token or the next network write. A thread per stream would mean 2,000 stacks and constant GIL handoffs. `asyncio` runs all of them on **one thread** with an **event loop**:

- `async def` defines a **coroutine function**. Calling it runs nothing and returns a coroutine object.
- `await x` pauses the current coroutine until `x` finishes, and hands control back to the loop.
- The loop resumes whichever paused coroutine has its result ready.

```python
async def handle(name, delay):
    print(f"{name} start")
    await asyncio.sleep(delay)     # pause here, let others run
    print(f"{name} done")

async def main():
    await asyncio.gather(handle("A", 2), handle("B", 1))
```

| Time | Loop runs | Output |
| --- | --- | --- |
| 0 s | `A` until its `await` | `A start` |
| 0 s | `B` until its `await` | `B start` |
| 1 s | `B` resumes: its sleep is done | `B done` |
| 2 s | `A` resumes | `A done` |

The whole run takes 2 seconds, not 3, on a single thread. The switching is **cooperative**: a coroutine gives up control only at an `await`. A call that blocks without awaiting, such as `time.sleep(1)`, a synchronous `requests.get`, or 20 ms of CPU-heavy tokenization, freezes every other coroutine on the loop for that long. Use the async version (`await asyncio.sleep(1)`) or move the blocking call to a worker thread with `await asyncio.to_thread(fn, *args)`, which keeps the loop free while the thread waits.

An **async generator** combines this with `yield`, and it is the shape of a token stream:

```python
async def stream(request_id):
    while True:
        token = await output_queue[request_id].get()   # waits without blocking the loop
        if token is None:
            return
        yield f"data: {token}\n\n"
```

The web framework consumes it with `async for` and writes each chunk to the socket as soon as it is yielded. When a client disconnects, the server **cancels** the task: `asyncio` raises `CancelledError` inside the coroutine at the `await` where it is paused. Code that holds resources for the request, such as GPU KV-cache blocks, must catch that or use `try`/`finally` to tell the engine to abort the request, or the blocks stay allocated for a client that is gone.

## 4. Crossing Into C++: pybind11 and the GIL

Python's speed problems end at the boundary where it calls compiled code. **pybind11** is the common C++ library for that boundary: it wraps a C++ function so Python can call it like any other function.

```cpp
int64_t count_matches(const std::vector<int64_t>& ids, int64_t target);

PYBIND11_MODULE(fastops, m) {
    m.def("count_matches", &count_matches,
          py::call_guard<py::gil_scoped_release>());
}
```

Two costs and one rule come with each call:

- **Argument conversion.** A Python `list` passed as `std::vector<int64_t>` is converted element by element into a new vector on every call. A parameter typed `py::array` or `torch::Tensor` crosses without a copy, because the C++ side receives a pointer to the same buffer.
- **The GIL.** By default the C++ function runs while still holding the GIL, so other Python threads wait for it. `py::call_guard<py::gil_scoped_release>()` releases the lock for the duration of the call, letting other threads run in parallel.
- **The rule:** code that has released the GIL must not touch any Python object, because another thread may be changing reference counts at the same moment. It must take the lock back (`py::gil_scoped_acquire`) first.

## 5. PyTorch on the GPU: Calls Return Before the Work Is Done

Each PyTorch operation on a CUDA tensor travels from Python to the GPU like this:

```mermaid
flowchart LR
    P["Python: y = x @ w"] --> D["C++ dispatcher picks the CUDA kernel"]
    D --> Q["Kernel launch queued on the current CUDA stream"]
    Q --> R["Python continues immediately"]
    Q --> G["GPU runs the kernel later, in stream order"]
```

The Python call returns as soon as the kernel is queued, after ~10–25 µs of Python/dispatcher CPU work, not after the GPU finishes. The CPU runs ahead and keeps queueing. That behavior makes naive timing wrong:

```python
t0 = time.perf_counter()
y = a @ b          # queued; the GPU needs 2 ms
z = y @ b          # queued; 2 ms more
dt = time.perf_counter() - t0
```

| Step | CPU clock | GPU |
| --- | --- | --- |
| `a @ b` returns | ~10 µs | Starts kernel 1 |
| `y @ b` returns | ~20 µs | Kernel 2 waits behind kernel 1 |
| `dt` measured | ~20 µs | Still busy until ~4 ms |

`dt` reports about 20 µs for 4 ms of GPU work. Call `torch.cuda.synchronize()` before reading the clock to wait for the queue to drain.

Some calls synchronize without saying so, because they need a result on the CPU: `.item()`, `.cpu()`, `.tolist()`, `print(tensor)`, and a Python `if` on a GPU tensor's value. Each one stops the CPU until every queued kernel before it finishes, so the CPU can't prepare the next work meanwhile. One `.item()` per decode step in a serving loop leaves the GPU idle while the CPU catches up.

That ~10–25 µs of Python and dispatcher overhead per operation also adds up. A decode step that launches hundreds of small 5–15 µs kernels can spend more time launching than computing. This overhead is the reason engines capture whole steps as CUDA Graphs or compile them with `torch.compile`.

## Further Reading

- [Python glossary: global interpreter lock](https://docs.python.org/3/glossary.html) and [`sys.setswitchinterval`](https://docs.python.org/3/library/sys.html).
- [PEP 703: Making the Global Interpreter Lock Optional in CPython](https://peps.python.org/pep-0703/).
- [`multiprocessing`: Contexts and start methods](https://docs.python.org/3/library/multiprocessing.html) and [PyTorch multiprocessing best practices](https://docs.pytorch.org/docs/stable/notes/multiprocessing.html), "CUDA in multiprocessing".
- [Developing with asyncio](https://docs.python.org/3/library/asyncio-dev.html), "Running Blocking Code", and [Coroutines and Tasks](https://docs.python.org/3/library/asyncio-task.html), "Task Cancellation".
- [pybind11: Miscellaneous](https://pybind11.readthedocs.io/en/stable/advanced/misc.html), "Global Interpreter Lock (GIL)".
- [PyTorch CUDA semantics](https://docs.pytorch.org/docs/stable/notes/cuda.html), "Asynchronous execution".

## Q&A

<!-- id: ai-py-gil-purpose p1 -->
<details>
<summary>Why does CPython have one Global Interpreter Lock instead of per-object locks?</summary>

Every bytecode updates plain reference counts; one lock is cheaper than atomic updates everywhere.
</details>

<!-- id: ai-py-gil-cpu-threads -->
<details>
<summary>Four threads run a pure-Python loop on an 8-core machine. Speedup over one thread?</summary>

None: only the thread holding the GIL executes bytecode.
</details>

<!-- id: ai-py-gil-io-release -->
<details>
<summary>Why do threads still speed up a Python program that waits on sockets?</summary>

Blocking I/O releases the GIL, so other threads run during the wait.
</details>

<!-- id: ai-py-switch-interval p2 -->
<details>
<summary>How often does CPython force a running thread to hand off the GIL by default?</summary>

Every 5 ms (`sys.getswitchinterval()` returns `0.005`).
</details>

<!-- id: ai-py-free-threaded p2 -->
<details>
<summary>What does CPython's free-threaded build (PEP 703, 3.13+) remove?</summary>

The GIL; it is optional, and the default build still has it.
</details>

<!-- id: ai-py-mp-cost p1 -->
<details>
<summary>What does <code>multiprocessing</code> pay for running pure-Python work in parallel?</summary>

Pickling and copying data between processes, plus a full interpreter's memory each.
</details>

<!-- id: ai-py-fork-cuda p1 -->
<details>
<summary>A <code>fork</code>ed child process uses CUDA after the parent initialized it. What happens?</summary>

It fails: the CUDA runtime doesn't support forked children; use `spawn`.
</details>

<!-- id: ai-py-asyncio-thread p1 -->
<details>
<summary>How many threads does an asyncio event loop use to run 2,000 coroutines?</summary>

One: coroutines take turns at each `await`.
</details>

<!-- id: ai-py-coroutine-call p1 -->
<details>
<summary>Calling an <code>async def</code> function without <code>await</code> runs how much of its body?</summary>

None: it returns a coroutine object that runs only when awaited or scheduled.
</details>

<!-- id: ai-py-gather-time p1 -->
<details>
<summary><code>asyncio.gather</code> of coroutines sleeping 2 s and 1 s with <code>await asyncio.sleep</code>. Total time?</summary>

About 2 s: both sleeps overlap on the one loop.
</details>

<!-- id: ai-py-blocking-loop -->
<details>
<summary>A coroutine calls <code>time.sleep(1)</code> instead of <code>await asyncio.sleep(1)</code>. Effect on other requests?</summary>

Every coroutine on the loop freezes for that second.
</details>

<!-- id: ai-py-to-thread p1 -->
<details>
<summary>How do you call an unavoidable blocking function from a coroutine without stalling the loop?</summary>

`await asyncio.to_thread(fn, *args)` runs it on a worker thread.
</details>

<!-- id: ai-py-async-generator p1 -->
<details>
<summary>What Python construct streams SSE tokens, yielding each one as it arrives?</summary>

An async generator: `async def` with `yield`, consumed by `async for`.
</details>

<!-- id: ai-py-cancel-kv p1 -->
<details>
<summary>A streaming client disconnects and the server cancels its coroutine. Why must the coroutine handle <code>CancelledError</code>?</summary>

To abort the engine request, or its KV-cache blocks stay allocated.
</details>

<!-- id: ai-py-pybind-list-copy p2 -->
<details>
<summary>A Python list is passed to a pybind11 function taking <code>std::vector&lt;int64_t&gt;</code>. Cost per call?</summary>

An element-by-element conversion into a new vector.
</details>

<!-- id: ai-py-gil-scoped-release p2 -->
<details>
<summary>What does <code>py::call_guard&lt;py::gil_scoped_release&gt;()</code> do for a bound C++ function?</summary>

Releases the GIL during the call so other Python threads can run.
</details>

<!-- id: ai-py-no-gil-rule p1 -->
<details>
<summary>C++ code has released the GIL. What must it not touch?</summary>

Any Python object, until it reacquires the GIL with `py::gil_scoped_acquire`.
</details>

<!-- id: ai-py-cuda-async-launch -->
<details>
<summary>When does <code>y = x @ w</code> on CUDA tensors return to Python?</summary>

Once the kernel is queued on the stream, before the GPU runs it.
</details>

<!-- id: ai-py-timing-sync p1 -->
<details>
<summary><code>perf_counter()</code> around two 2 ms CUDA matmuls reports ~20 µs. What's missing?</summary>

`torch.cuda.synchronize()` before reading the clock, to wait for the queued kernels.
</details>

<!-- id: ai-py-item-sync p1 -->
<details>
<summary>Why does calling <code>.item()</code> once per decode step slow a serving loop?</summary>

It stalls the CPU until queued kernels finish, so nothing is queued ahead.
</details>

<!-- id: ai-py-launch-overhead p1 -->
<details>
<summary>A decode step launches hundreds of small 5–15 µs kernels from eager Python (~10–25 µs launch each). What dominates its time?</summary>

Per-op Python and dispatcher launch overhead, which CUDA Graphs or `torch.compile` remove.
</details>

# Thread Pools, Backpressure, Coroutines, and Linux Isolation

An event loop can't run blocking or CPU-heavy work, so servers hand that work to a pool of worker threads. A pool with an unbounded queue turns a traffic spike into an out-of-memory crash, so the queue's size limit and what happens when it is full matter more than the threads. This lesson builds a bounded pool, shows how coroutines make waiting code readable again, and ends with the kernel features that put the whole service in a box: namespaces and cgroups.

---

## 1. The Queue That Ate the Server

A service hands each request to a pool of worker threads through a `std::queue` with no size limit. Normally it receives 800 requests per second, and the pool completes 1,000 per second. A marketing push doubles traffic:

| Seconds into the spike | Arrivals (2,000/s) | Completed (1,000/s) | Queued | Queue memory (50 KB each) | Newest request waits |
| --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 0 | 0 s |
| 10 | 20,000 | 10,000 | 10,000 | 500 MB | 10 s |
| 30 | 60,000 | 30,000 | 30,000 | 1.5 GB | 30 s |
| 60 | 120,000 | 60,000 | 60,000 | 3 GB | 60 s |

Clients time out after 5 seconds and retry, so after the first few seconds almost every queued request is one nobody is waiting for anymore, and the retries push arrivals even higher. The workers are busy at full speed producing answers that get thrown away. Around the 60-second mark, the container hits its memory limit and the OOM killer ends it.

An unbounded queue doesn't absorb overload. It converts overload into unbounded memory and unbounded latency, then fails all at once.

---

## 2. A Bounded Thread Pool

A **thread pool** runs submitted tasks on a fixed set of worker threads that pull from a shared queue. Creating a thread per task costs tens of microseconds and an 8 MB stack reservation; a pool pays that once.

```mermaid
flowchart LR
    sub["Submitters: event loop, request handlers"] -->|"submit(task)"| q["Bounded queue: capacity N"]
    q --> w1["Worker 1"]
    q --> w2["Worker 2"]
    q --> w3["Worker 3"]
    q -.->|"full"| bp["Backpressure: block, reject, or drop oldest"]
```

Four decisions define it: how many workers, how big the queue, what happens when it is full, and how it shuts down.

### How Many Workers

| Workload | Pool size |
| --- | --- |
| CPU-bound (parsing, compression, inference on CPU) | About one thread per core; extra threads only add context switches |
| Blocking I/O (calls to a database, a legacy client library) | Little's Law: threads ≈ task arrival rate × time each task blocks |

**Little's Law** says the average number of tasks in progress equals arrival rate times time each one spends. At 500 tasks per second, each blocked for 40 ms on a database call, the pool needs $500 \times 0.04 = 20$ threads busy on average. Fewer, and tasks queue; many more, and the extra threads just sleep.

### What Happens When the Queue Is Full

A bounded queue forces a choice when it fills. This is **backpressure**: pushing the overload back toward its source instead of storing it.

| Policy | Effect | Fits |
| --- | --- | --- |
| **Block the submitter** | The producer sleeps until a slot frees; the whole pipeline slows to the pool's pace | Internal pipelines, batch jobs |
| **Reject** (`429 Too Many Requests`, `503`, an error result) | The caller fails fast and can retry elsewhere or shed load | Request-serving paths |
| **Drop oldest** | Fresh work replaces stale work | Telemetry and metrics, where only recent data matters |

With rejection and a 1,000-slot queue, the opening spike looks very different: the queue holds at most 1,000 requests (50 MB), every accepted request waits at most about one second, and the excess gets an immediate `503` that the load balancer can route elsewhere. The server stays up and keeps serving at its full capacity.

The blocking submit and rejecting submit differ by one line:

```cpp
void submit(Task t) {                                    // block the submitter
    std::unique_lock lk(mu);
    not_full.wait(lk, [&] { return q.size() < cap || closed; });
    if (closed) throw std::runtime_error("pool closed");
    q.push_back(std::move(t));
    not_empty.notify_one();
}

bool try_submit(Task t) {                                // reject when full
    std::lock_guard lk(mu);
    if (closed || q.size() >= cap) return false;
    q.push_back(std::move(t));
    not_empty.notify_one();
    return true;
}
```

### Graceful Shutdown

Stopping a pool safely takes three steps, in order:

| Step | Action | Skipping it means |
| --- | --- | --- |
| 1 | Stop accepting: set `closed`, so new submits fail | Tasks keep arriving while you try to drain |
| 2 | Drain: wake every worker (`notify_all`); each finishes queued and running tasks, up to a deadline | Accepted work is silently lost |
| 3 | Join every worker thread | Workers outlive the pool |

Step 3 is the one that crashes. If the pool's destructor returns while a worker is still running, the worker's next `q.pop_front()` touches the destroyed mutex and queue: a use-after-free that appears only under load at shutdown. A destructor that joins (or `std::jthread`, which joins automatically) closes that hole.

---

## 3. Coroutines: Waiting Code That Reads Top to Bottom

An event loop keeps each connection's progress in a heap object, and its handlers become callbacks: "when the read finishes, call this; when the database answers, call that." One request's logic ends up scattered over half a dozen functions.

A **coroutine** is a function that can suspend in the middle and resume later. At each `co_await`, it saves its state, hands its thread back to a scheduler, and continues from the same line when the awaited result is ready:

```cpp
Task<void> handle(Socket s) {
    Request req = co_await s.read_request();     // suspends; thread serves others
    User u      = co_await db.load_user(req.id); // suspends again
    co_await s.write(render(u));
}
```

Two designs exist, and they differ in where the suspended state lives:

| | Stackless (C++ coroutines, Rust `async`, Python `asyncio`) | Stackful (Go goroutines, Java virtual threads, Boost.Context) |
| --- | --- | --- |
| Suspended state | A compiler-generated frame object, often heap-allocated | A small separate stack per coroutine |
| Can suspend | Only at an explicit `co_await` in the coroutine's own body | Anywhere, including deep inside ordinary called functions |
| Cost per coroutine | Bytes to a few KB | A few KB, growable |
| Catch | **Function coloring:** to `co_await` something, a function must itself be a coroutine, and so must its caller, all the way up | The runtime must intercept blocking calls to switch coroutines |

Both designs share one trap. Coroutines run on a few **carrier threads**. A coroutine that calls a blocking function the runtime doesn't know about, such as a raw `read` on a blocking socket, a `sleep`, or a native library call, blocks the carrier thread itself, and every other coroutine scheduled on that thread stalls with it. It is the event-loop rule again in nicer syntax: nothing on the loop may block.

---

## 4. What a Container Is

A container image ships an application with its libraries, but at runtime there is no "container" object in the kernel. A container is an **ordinary Linux process** that the kernel shows a restricted view of the system (**namespaces**) and gives a resource budget (**cgroups**). `ps` on the host lists its processes like any others.

### Namespaces: What It Can See

| Namespace | Isolates | Inside the container |
| --- | --- | --- |
| PID | Process IDs | The first process sees itself as PID 1 and can't see host processes |
| Network | Interfaces, IP addresses, routing tables, ports | Its own `eth0` and its own port 80 |
| Mount | The filesystem tree | Its own root filesystem from the image |
| UTS | Hostname | Its own hostname |
| IPC | System V IPC, POSIX message queues | No access to the host's shared-memory segments |
| User | User and group IDs | UID 0 inside maps to an unprivileged UID outside |
| Cgroup | Its view of the cgroup tree | Its own cgroup appears as the root |

The **user namespace** carries the security weight: a process that is "root" inside its container is an ordinary unprivileged user on the host, so escaping the other namespaces doesn't grant host root.

### Cgroups: How Much It Can Use

**Control groups** (cgroups v2) put processes in a group with limits:

| Controller | Setting | When the limit is hit |
| --- | --- | --- |
| `cpu` | `cpu.max`: quota per period, such as `50000 100000` for half a core | The group's threads are **throttled** until the next period, even if the host is idle |
| `memory` | `memory.max` | The kernel reclaims the group's memory, then the OOM killer kills a process inside it |
| `io` | Bandwidth and IOPS limits per device | I/O is delayed |
| `pids` | `pids.max` | `fork` and thread creation fail |

### The CPU Throttling Trap

A service with 8 busy threads runs in a container limited to 2 cores: `cpu.max = 200000 100000`, meaning 200 ms of CPU time per 100 ms period. The host has 32 idle cores, so all 8 threads run at once:

| Time in period | Threads running | Quota used | State |
| --- | --- | --- | --- |
| 0–25 ms | 8 | 8 × 25 ms = 200 ms | Running |
| 25 ms | — | 200 ms of 200 ms | Quota exhausted: every thread throttled |
| 25–100 ms | 0 | — | Frozen for 75 ms |
| 100 ms | 8 | 0 (new period) | Running again |

A request arriving at 30 ms waits 70 ms before any thread can touch it, on a machine that is almost entirely idle. Average CPU usage looks fine (2 cores' worth); p99 latency gains 75 ms. The evidence is in the group's `cpu.stat`: rising `nr_throttled` and `throttled_usec`. The fixes are matching the thread count to the quota, or raising the quota.

### Your App as PID 1

The PID namespace makes the container's first process PID 1, and PID 1 has two special duties that ordinary programs never expected:

- **Reaping orphans.** Every orphaned process in the namespace is re-parented to PID 1. An app that never calls `wait` accumulates zombies until `pids.max` or the PID table runs out.
- **Handling signals.** The kernel doesn't apply default signal actions to PID 1. `SIGTERM` with no handler installed does nothing, so `docker stop` or a Kubernetes rollout waits its full grace period and then sends `SIGKILL`.

A tiny init process (`tini`, or `docker run --init`) runs as PID 1, forwards signals to the app, and reaps zombies.

---

## 5. The Whole Service

```mermaid
flowchart TB
    subgraph cg["cgroup: cpu.max, memory.max, pids.max"]
        subgraph ns["namespaces: PID, net, mount, UTS, IPC, user"]
            init["PID 1: tini, reaps zombies and forwards SIGTERM"]
            subgraph app["Service process"]
                loop["Event loop or coroutine scheduler: never blocks"]
                pool["Bounded thread pool: blocking and CPU-heavy work"]
                loop -->|"try_submit, 503 when full"| pool
                pool -->|"post result"| loop
            end
            init --> app
        end
    end
    clients["Clients"] --> loop
```

Each layer bounds something: the queue bounds memory and wait time, the pool size bounds threads, the event loop bounds the per-connection cost, and the cgroup bounds what the whole service can take from the machine. Hitting a bound should produce a fast, visible signal (a `503`, a throttle counter), never a slow collapse.

---

## Further Reading

- *C++ Concurrency in Action*, 2nd edition, [local](../../../resources/books/cpp-concurrency-in-action.pdf): §9.1 (thread pools), §4.1.2 (a thread-safe queue with condition variables).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §5.2.5 (concurrency and parallelism), §11.3 (OS virtualization: namespaces, cgroups, and overhead).
- Lewis Baker, ["C++ Coroutines: Understanding operator co_await"](https://lewissbaker.github.io/2017/11/17/understanding-operator-co-await).
- [cgroups(7)](https://man7.org/linux/man-pages/man7/cgroups.7.html) and [namespaces(7)](https://man7.org/linux/man-pages/man7/namespaces.7.html) man pages.

---

## Q&A

<!-- id: os-pool-unbounded -->
<details>
<summary>Why do unbounded thread-pool queues worsen overload outages?</summary>

Memory and queue latency explode; tasks execute after clients already timed out and retried.
</details>

<!-- id: os-pool-cpu-sizing -->
<details>
<summary>How many worker threads should a purely CPU-bound thread pool run?</summary>

About one thread per core; extra threads only add context-switching overhead.
</details>

<!-- id: os-pool-sizing p1 -->
<details>
<summary>How does Little's Law size a thread pool for blocking I/O tasks?</summary>

Worker threads ≈ task arrival rate × average blocking time per task.
</details>

<!-- id: os-pool-backpressure -->
<details>
<summary>What are the three backpressure policies when a bounded thread-pool queue is full?</summary>

Block the submitter, reject fast (`429`/`503`), or drop the oldest item.
</details>

<!-- id: os-pool-shutdown p1 -->
<details>
<summary>What is the three-step sequence for graceful thread-pool shutdown?</summary>

Stop accepting submissions, let queued and running tasks finish up to a deadline, then join workers.
</details>

<!-- id: os-pool-destructor-join p1 -->
<details>
<summary>What breaks if a thread pool's destructor exits without joining its worker threads?</summary>

Running workers continue executing and dereference already-destroyed pool memory.
</details>

<!-- id: os-coro-stackless-vs-stackful p1 -->
<details>
<summary>Where can a stackless coroutine suspend compared to a stackful coroutine?</summary>

Stackless (C++, Rust) suspends only at explicit `co_await`; stackful (Go) suspends inside nested calls.
</details>

<!-- id: os-coro-coloring p2 -->
<details>
<summary>What is "function coloring" in stackless coroutine models like C++ or Rust <code>async</code>?</summary>

Every caller up the chain must also become `async` to await a coroutine.
</details>

<!-- id: os-coro-blocking p1 -->
<details>
<summary>What happens when a coroutine calls an unintercepted blocking OS syscall?</summary>

It blocks its carrier thread, stalling every other coroutine scheduled on that thread.
</details>

<!-- id: os-iso-container-def -->
<details>
<summary>What is a Linux container at the kernel level?</summary>

An ordinary process isolated by namespaces and resource-limited by cgroups.
</details>

<!-- id: os-iso-namespaces -->
<details>
<summary>How does the job of Linux namespaces differ from cgroups?</summary>

Namespaces restrict what a process can see; cgroups restrict how much resource it can use.
</details>

<!-- id: os-iso-user-ns p2 -->
<details>
<summary>What security isolation does the Linux user namespace provide to containers?</summary>

It maps UID 0 (root) inside the container to an unprivileged user outside.
</details>

<!-- id: os-iso-cpu-throttle p1 -->
<details>
<summary>Why can an 8-thread container with a 2-core <code>cpu.max</code> suffer 75 ms stalls on an idle host?</summary>

All 8 threads burn the 200 ms quota in 25 ms, then freeze for 75 ms.
</details>

<!-- id: os-iso-throttle-evidence p2 -->
<details>
<summary>Which cgroup file shows a container is being CPU-throttled?</summary>

`cpu.stat`: rising `nr_throttled` and `throttled_usec` counters.
</details>

<!-- id: os-iso-memory-max -->
<details>
<summary>What does the kernel do when a cgroup hits <code>memory.max</code>?</summary>

Attempts memory reclaim, then invokes the OOM killer on a process inside that cgroup.
</details>

<!-- id: os-iso-pids-max p2 -->
<details>
<summary>What happens when processes in a cgroup hit its <code>pids.max</code> limit?</summary>

Subsequent `fork()` or thread-creation calls fail immediately.
</details>

<!-- id: os-iso-pid1 p1 -->
<details>
<summary>Why can a container running your app as PID 1 leak zombies?</summary>

The PID namespace makes it PID 1, which inherits responsibility for reaping orphaned children.
</details>

<!-- id: os-iso-pid1-sigterm p1 -->
<details>
<summary>Why does <code>SIGTERM</code> do nothing to a container's PID 1 app unless it installs a handler?</summary>

The Linux kernel ignores default termination signal actions for PID 1.
</details>

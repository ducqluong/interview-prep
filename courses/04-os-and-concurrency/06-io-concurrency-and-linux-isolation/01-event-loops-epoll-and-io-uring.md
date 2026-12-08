# Event Loops, epoll, and io_uring

A network server spends almost all its time waiting: for a client's next bytes, for a downstream reply, for a disk. How it waits decides how many connections one machine can hold. This lesson starts from one thread per connection, shows where that breaks, and builds the alternative: one thread that never blocks, asking the kernel which connections are ready.

---

## 1. Fifty Thousand Idle Connections

The simplest server gives every connection its own thread:

```cpp
while (true) {
    int c = accept(listen_fd, nullptr, nullptr);
    std::thread([c] {
        char buf[4096];
        while (ssize_t n = read(c, buf, sizeof buf)) {   // sleeps until the client sends
            if (n < 0) break;
            write(c, buf, n);
        }
        close(c);
    }).detach();
}
```

The code reads top to bottom, and it works well for a few thousand clients. Now hold 50,000 chat or streaming connections open, where each client sends a message every 30 seconds:

| Cost per thread | × 50,000 threads |
| --- | --- |
| Stack reservation, 8 MB virtual (Linux default) | 400 GB of virtual address space |
| Kernel stack and task bookkeeping, roughly 16–20 KB of real RAM | About 1 GB of RAM doing nothing |
| A context switch on every message | Thousands of switches per second, each evicting cache contents |

Nearly every thread is asleep in `read`. The machine pays a full thread for each one anyway, and when traffic picks up, the scheduler juggles tens of thousands of runnable threads on a few cores. In 1999 this was named the **C10K problem**: serve 10,000 concurrent connections on one machine. Today's version is millions of mostly idle WebSocket connections per host.

---

## 2. Four Words for Waiting

| Term | Meaning | Example |
| --- | --- | --- |
| **Blocking** | The call sleeps until it can complete | `read()` on a socket with no data waits |
| **Non-blocking** | The call returns at once; `EAGAIN` means "nothing yet" | `read()` on a socket with `O_NONBLOCK` set |
| **Synchronous** | The data is copied into your buffer inside your call | `read()`, blocking or not |
| **Asynchronous** | You submit a request and are told later that it finished | `io_uring`, Windows IOCP |

A non-blocking `read` is still synchronous: when it succeeds, the copy happens inside the call. Two families of kernel API sit on top of these:

- **Readiness-based** (`select`, `poll`, `epoll`, `kqueue`): the kernel tells you a descriptor *can* be read or written without blocking; you then do the synchronous call yourself.
- **Completion-based** (`io_uring`): you hand the kernel the whole operation, and it tells you when the bytes are already in your buffer.

---

## 3. The Event Loop

One thread can serve thousands of connections if it never blocks:

1. Put every socket in non-blocking mode.
2. Ask the kernel which sockets are ready.
3. For each ready socket, read what's there, make progress, write what fits.
4. Run expired timers, then go back to step 2.

```mermaid
flowchart LR
    W["Wait for ready descriptors: epoll_wait / kevent"] --> H["For each ready fd: read what's there, parse, write what fits"]
    H --> T["Run expired timers and queued callbacks"]
    T --> W
```

A thread-per-connection server keeps each connection's progress on that thread's stack: which line of the handler it's on, the half-read request in a local buffer. An event loop has one stack for everyone, so each connection's progress moves into a heap object: bytes received so far, the parse state, the pending response. nginx, Redis, Node.js, and Envoy all work this way, holding a connection for a few KB instead of a whole thread.

The rule of an event loop is absolute: **nothing on it may block**. One slow disk read, a CPU-heavy JSON parse, or a blocking DNS lookup stalls every connection on that loop for its duration. Such work goes to a separate thread pool, which posts the result back to the loop.

---

## 4. Asking Which Sockets Are Ready

### `select` and `poll`: Scan Everything

`select` takes a bitmask of descriptors, copies it into the kernel, checks every one, and copies back which are ready. Two limits break it on busy servers. Every call is $O(n)$ in the number of watched descriptors. And the bitmask has a fixed size, `FD_SETSIZE`, usually 1,024, which caps the **highest descriptor number**, not just the count: a process with 2,000 open files can't `select` on fd 1,500 at all.

`poll` replaces the bitmask with an array, removing the 1,024 cap, but it still copies and scans the whole array on every call.

### `epoll`: Keep the List in the Kernel

`epoll` splits the job in two:

- `epoll_ctl(epfd, EPOLL_CTL_ADD, fd, ...)` registers a descriptor **once**. The kernel keeps the **interest list** in a red-black tree.
- When data arrives on a registered socket, the network stack's wakeup callback appends that socket to the epoll **ready list**.
- `epoll_wait` just hands back the ready list.

| API | Cost per wait with 10,000 connections, 10 active | Limit |
| --- | --- | --- |
| `select` | Copy and scan 10,000 bits | `FD_SETSIZE` (1,024) on descriptor numbers |
| `poll` | Copy and scan 10,000 entries | Slow past ~10,000 |
| `epoll` (Linux) | Return 10 entries | Linux only |
| `kqueue` (macOS, BSD) | Return 10 entries; also covers timers, signals, process exits | BSD and macOS only |

The cost of `epoll_wait` is $O(\text{ready})$, not $O(n)$. Libraries such as libuv (Node.js), Boost.Asio, and Tokio wrap `epoll` and `kqueue` behind one interface.

---

## 5. Level-Triggered vs. Edge-Triggered

`epoll` can report readiness two ways:

| Mode | `epoll_wait` reports a socket | Your obligation |
| --- | --- | --- |
| **Level-triggered** (default) | On every call, as long as unread data remains | None special; reading part of the data is fine |
| **Edge-triggered** (`EPOLLET`) | Once, when new data arrives | Read until `EAGAIN` every time, or leftover data never triggers another event |

Edge-triggered mode saves wakeups on busy sockets. It also turns one partial read into a silent hang. A client sends a 10 KB request and waits for the reply; the handler reads one 4 KB chunk per wakeup:

| Step | Socket receive buffer | `epoll_wait` | Handler |
| --- | --- | --- | --- |
| 1 | 10 KB arrives | Reports the socket (new data: an edge) | Reads 4 KB, returns to the loop |
| 2 | 6 KB left | Nothing: no *new* data arrived | — |
| 3 | 6 KB left | Nothing | — |
| 4 | Client waits for a reply that will never come; server waits for an event that will never come | | |

Both sides wait forever, with 6 KB sitting in the buffer. The fix is to loop `read` until it returns `-1` with `errno == EAGAIN`, which proves the buffer is empty.

Draining fully has its own cost: one socket receiving a flood can keep the handler busy while thousands of others wait. Edge-triggered handlers cap the work done per wakeup (say 64 KB or 16 reads) and, if data remains, put the connection on the loop's own "run again next tick" list, since `epoll` won't report it again.

---

## 6. Files Don't Fit the Readiness Model

A disk read can block too, but readiness APIs can't help:

- `epoll_ctl` rejects a regular file with `EPERM`.
- `select` and `poll` always report regular files as ready.
- `O_NONBLOCK` is ignored on regular files, so `read` still sleeps while the disk works.

"Ready" has no meaning for a file whose data simply hasn't been fetched yet. An event-loop server that serves files therefore hands file reads to a thread pool, which is what libuv does for Node.js's file APIs.

---

## 7. `io_uring`: Submit and Collect

`io_uring` (Linux 5.1+) moves to the completion model and also attacks syscall cost. It shares two ring buffers between your process and the kernel:

- **Submission queue (SQ):** you write entries such as "read fd 7 into this buffer at offset 0," "accept on fd 3," "send," "fsync," then bump the tail index.
- **Completion queue (CQ):** the kernel writes one result per finished operation (the bytes transferred, or a negative error), and you read them from the head.

```mermaid
flowchart LR
    subgraph user["Your process"]
        app["Event loop"]
    end
    subgraph shared["Memory shared by process and kernel"]
        sq["Submission queue: read, accept, send, fsync entries"]
        cq["Completion queue: one result per finished operation"]
    end
    subgraph kernel["Kernel"]
        worker["Performs the I/O: sockets and regular files"]
    end
    app -->|"write entries, bump tail"| sq
    sq -->|"io_uring_enter, or a kernel polling thread"| worker
    worker -->|"write results"| cq
    cq -->|"read results"| app
```

One `io_uring_enter` call submits a whole batch, and in **SQPOLL** mode a kernel thread watches the submission queue so the process makes no syscalls at all while busy. Because the kernel performs the operation, regular-file reads are genuinely asynchronous, which `epoll` can't offer.

New storage engines and proxies use it for those reasons. It has also had enough kernel security bugs that some container platforms and cloud providers disable it by default.

---

## 8. The Whole Picture

| Model | Threads | Per-connection cost | Blocking work | Files |
| --- | --- | --- | --- | --- |
| Thread per connection | One per connection | A whole thread | Fine; only that connection waits | Blocking `read` works |
| Event loop + `epoll` / `kqueue` | One loop per core | A few KB of state | Forbidden on the loop; use a pool | Thread pool |
| `io_uring` | One loop per core | A few KB of state plus ring entries | Submit it as an operation | Native asynchronous reads |

The progression trades code simplicity for scale: from a thread's stack holding each connection's state, to a heap object per connection and a kernel that reports readiness, to a kernel that does the I/O itself and reports completion.

---

## Further Reading

- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): chapter 63 (alternative I/O models: `select`, `poll`, signal-driven I/O, `epoll`, level vs. edge triggering).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §5.2.4–5.2.6 (polling, concurrency and parallelism, non-blocking I/O).
- Dan Kegel, ["The C10K problem"](http://www.kegel.com/c10k.html).
- [epoll(7) man page](https://man7.org/linux/man-pages/man7/epoll.7.html).
- Jens Axboe, ["Efficient IO with io_uring"](https://kernel.dk/io_uring.pdf).

---

## Q&A

<!-- id: os-io-blocking-vs-nonblocking -->
<details>
<summary>What does <code>read()</code> on an empty socket return with <code>O_NONBLOCK</code> set?</summary>

Returns immediately with `EAGAIN` instead of sleeping until data arrives.
</details>

<!-- id: os-io-sync-vs-async p1 -->
<details>
<summary>Why is non-blocking <code>read()</code> still considered synchronous I/O?</summary>

The data copy into your buffer happens synchronously inside your `read()` call.
</details>

<!-- id: os-io-readiness-vs-completion p1 -->
<details>
<summary>How does completion-based I/O (<code>io_uring</code>) differ from readiness-based I/O (<code>epoll</code>)?</summary>

`epoll` notifies when an fd won't block; `io_uring` completes the transfer into your buffer first.
</details>

<!-- id: os-io-thread-per-conn -->
<details>
<summary>Why does thread-per-connection collapse past a few thousand connections?</summary>

Per-thread stacks (1–8 MB virtual) and kernel structures bloat memory while context switches thrash the scheduler.
</details>

<!-- id: os-io-c10k -->
<details>
<summary>What architecture replaced thread-per-connection to solve the C10K problem?</summary>

Non-blocking event loops storing per-connection state in heap objects rather than thread stacks.
</details>

<!-- id: os-io-event-loop-rule -->
<details>
<summary>What happens if one handler in an event loop runs a slow disk read or blocking DNS call?</summary>

It blocks the single loop thread, stalling every other connection on that loop.
</details>

<!-- id: os-io-select-limits p1 -->
<details>
<summary>Beyond O(n) scanning, what hard limit breaks <code>select()</code> on busy servers?</summary>

`FD_SETSIZE` (usually 1,024) caps the highest descriptor number, not just descriptor count.
</details>

<!-- id: os-io-epoll -->
<details>
<summary>How does <code>epoll</code> achieve O(ready) wakeups instead of <code>poll</code>'s O(n) scan?</summary>

The kernel maintains the interest list persistently and `epoll_wait` returns only ready descriptors.
</details>

<!-- id: os-io-kqueue p2 -->
<details>
<summary>What is the macOS/BSD counterpart to Linux's <code>epoll</code>?</summary>

`kqueue`, which multiplexes sockets alongside timers, signals, and process events.
</details>

<!-- id: os-io-level-vs-edge p1 -->
<details>
<summary>What extra obligation does edge-triggered <code>epoll</code> (<code>EPOLLET</code>) impose over level-triggered mode?</summary>

You must drain the descriptor in a loop until `EAGAIN` on every wakeup.
</details>

<!-- id: os-io-edge-hang p1 -->
<details>
<summary>Why can reading only one 4 KB chunk hang an edge-triggered <code>epoll</code> connection?</summary>

Leftover buffered bytes emit no new edge event, so `epoll_wait` stays silent if the peer waits.
</details>

<!-- id: os-io-edge-starvation p2 -->
<details>
<summary>How do edge-triggered handlers prevent one busy socket from starving others while draining?</summary>

Cap bytes or iterations processed per wakeup, then requeue the connection for the next tick.
</details>

<!-- id: os-io-epoll-files p2 -->
<details>
<summary>Why can't <code>epoll</code> perform non-blocking reads on regular disk files?</summary>

`epoll_ctl` rejects regular files with `EPERM`, and Linux ignores `O_NONBLOCK` on regular files.
</details>

<!-- id: os-io-uring p1 -->
<details>
<summary>How does <code>io_uring</code> cut syscall overhead under high I/O rates?</summary>

Shared user/kernel submission and completion ring buffers batch many operations per syscall (or zero when polling).
</details>

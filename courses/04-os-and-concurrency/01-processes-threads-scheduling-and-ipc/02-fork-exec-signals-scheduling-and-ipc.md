# fork, exec, Signals, Scheduling, and IPC

A process doesn't appear from nothing: an existing process copies itself and then swaps in a new program. Once running, it can be interrupted by signals, shares the cores with every other thread on the machine, and needs the kernel's help to talk to other processes. This lesson follows a shell running one command, then covers each of those three forces.

---

## 1. How a Shell Runs `ls > out.txt`

You type `ls > out.txt`. The shell is one process, `ls` must become another, and `ls`'s output must land in a file even though `ls` has no idea a file is involved. Four syscalls do it:

| Call | What it does |
| --- | --- |
| `fork()` | Creates a child that is a copy of the calling process; returns the child's PID to the parent and `0` to the child |
| `execve(path, argv, envp)` | Replaces the calling process's program with a new one; doesn't return on success |
| `waitpid(pid, &status, 0)` | Parent blocks until that child exits, then collects its exit status |
| `exit(status)` | Ends the process; the status waits in the kernel for the parent |

The shell's code, reduced to the essentials:

```cpp
pid_t pid = fork();
if (pid == 0) {                                   // child
    int fd = open("out.txt", O_WRONLY | O_CREAT | O_TRUNC, 0644);   // returns 3
    dup2(fd, 1);                                  // make fd 1 (stdout) point at out.txt
    close(fd);
    execve("/bin/ls", argv, envp);                // becomes ls; fd 1 is still out.txt
    _exit(127);                                   // only reached if exec failed
}
int status;
waitpid(pid, &status, 0);                         // parent waits for ls to finish
```

Trace the child's file-descriptor table:

| Step | fd 0 | fd 1 | fd 2 | fd 3 |
| --- | --- | --- | --- | --- |
| After `fork` (copy of shell) | terminal | terminal | terminal | — |
| After `open` | terminal | terminal | terminal | `out.txt` |
| After `dup2(3, 1)` | terminal | `out.txt` | terminal | `out.txt` |
| After `close(3)` | terminal | `out.txt` | terminal | — |
| After `execve` | terminal | `out.txt` | terminal | — |

`execve` replaces the code, heap, and stack, but keeps the PID and the open descriptors. `ls` writes to fd 1 as always, and the bytes go to `out.txt`. That is why Unix splits "make a process" from "run a program": the gap between `fork` and `exec` is where the child rewires its own descriptors. Pipes (`ls | wc`) use the same gap with `pipe()` instead of `open()`.

### Why `fork` Is Cheap

Copying a 4 GB process byte by byte would take seconds. `fork` copies nothing up front. It duplicates the parent's page tables and marks every page read-only in both processes (**copy-on-write**). The first time either process writes to a page, the CPU faults, and the kernel copies just that 4 KB page and makes it writable for the writer. A child that immediately calls `exec` copies almost nothing.

### Zombies and Orphans

When `ls` calls `exit(0)`, its memory is freed at once, but the kernel keeps a small record (PID and exit status) until the parent calls `waitpid`. An exited child in that state is a **zombie** (`Z` in `ps`). A parent that never waits leaks one process-table entry per child, and after enough of them `fork` fails with `EAGAIN`.

If the parent exits first, the child becomes an **orphan**. The kernel re-parents it to PID 1 (`systemd`, or a container's init process), which waits on it when it exits. A container whose PID 1 is your application binary inherits that duty, and an app that never calls `wait` fills up with zombies.

---

## 2. Signals

A **signal** is a small-number notification the kernel delivers to a process, interrupting whatever it was running.

| Signal | Default action | Typical source |
| --- | --- | --- |
| `SIGINT` | Terminate | Ctrl-C |
| `SIGTERM` | Terminate | `kill`, Kubernetes asking for graceful shutdown |
| `SIGKILL` | Terminate; can't be caught, blocked, or ignored | `kill -9`, the OOM killer |
| `SIGSEGV` | Terminate with core dump | Invalid memory access |
| `SIGPIPE` | Terminate | Writing to a pipe or socket whose reader is gone |
| `SIGCHLD` | Ignore | A child exited or stopped |

### How Delivery Works

1. Something sends the signal (`kill`, the kernel itself). The kernel sets a **pending** bit for that signal on the process.
2. The next time one of the process's threads returns from kernel mode to user mode (after a syscall, an interrupt, or a context switch), the kernel checks for pending signals that thread doesn't block.
3. If a handler is installed, the kernel builds a frame on that thread's stack and resumes it *inside the handler*. When the handler returns, the thread continues where it was interrupted.

Pending is one bit per signal, not a counter. Three children exiting while `SIGCHLD` is blocked produce one delivery, not three. A `SIGCHLD` handler must therefore reap in a loop, `while (waitpid(-1, &st, WNOHANG) > 0)`, or it leaves zombies behind.

A thread blocked in a slow syscall (`read` on a socket) is woken by the signal; after the handler runs, the syscall returns `-1` with `errno = EINTR` unless the handler was installed with `SA_RESTART`.

### Why Handlers Must Do Almost Nothing

The handler runs between two arbitrary instructions of the interrupted thread. Trace a `SIGTERM` handler that logs with `printf`:

| Time | Main thread | Handler |
| --- | --- | --- |
| t0 | Calls `malloc`, which takes the allocator's internal lock | — |
| t1 | `SIGTERM` arrives; thread is diverted into the handler | Starts |
| t2 | — | `printf` calls `malloc` for a buffer, tries to take the same lock |
| t3 | Can't release the lock: it is suspended under the handler | Waits forever |

The process hangs during shutdown. Handlers may only call **async-signal-safe** functions, a short list including `write`, `_exit`, and setting a `volatile sig_atomic_t` flag. The standard pattern does only that, and lets the main loop do the real work:

- set a flag the main loop checks,
- write one byte to a pipe the event loop watches (the **self-pipe trick**), or
- block the signal and read it as data from a `signalfd` descriptor.

Servers also ignore `SIGPIPE` (`signal(SIGPIPE, SIG_IGN)`) so that writing to a disconnected client returns `EPIPE` instead of killing the whole process.

---

## 3. Scheduling

The **scheduler** decides which runnable thread each core runs next. Linux is **preemptive**: a periodic timer interrupt hands control back to the kernel, which can take the core away when a thread's time slice ends. A thread stuck in `while (true) {}` can't freeze the machine.

The scheduler balances three goals that pull against each other:

| Goal | Favors |
| --- | --- |
| Throughput | Long time slices, few context switches |
| Latency for interactive threads | Running a just-woken thread right away |
| Fairness | Every thread gets its share of CPU over time |

### Virtual Runtime, Traced

Linux's **Completely Fair Scheduler** (CFS) gave each thread a **virtual runtime**: CPU time used, scaled by a weight from its **nice** value. It always ran the thread with the smallest virtual runtime, kept in a red-black tree ordered by that value. A nice-0 thread has weight 1024; a nice-5 thread has weight 335, so its virtual runtime grows about 3× faster per real millisecond.

Thread A (nice 0) and thread B (nice 5) share one core, with 4 ms slices:

| Slice | Pick (smallest vruntime) | Runs | vruntime A | vruntime B |
| --- | --- | --- | --- | --- |
| start | — | — | 0.0 | 0.0 |
| 1 | A (tie) | 4 ms | 4.0 | 0.0 |
| 2 | B | 4 ms | 4.0 | 12.2 |
| 3 | A | 4 ms | 8.0 | 12.2 |
| 4 | A | 4 ms | 12.0 | 12.2 |
| 5 | A | 4 ms | 16.0 | 12.2 |
| 6 | B | 4 ms | 16.0 | 24.4 |

Over time A gets $1024 / (1024 + 335) \approx 75\%$ of the core and B about 25%. The same rule explains why I/O-bound threads feel responsive: a thread that mostly sleeps on a socket accumulates little virtual runtime, so when it wakes it has the smallest value in the tree and runs almost immediately.

Since kernel 6.6, **EEVDF** (Earliest Eligible Virtual Deadline First) replaces CFS. It keeps the same weighted fairness but also gives each thread a virtual deadline, so a latency-sensitive thread can ask for shorter, more frequent slices.

### Reading Scheduler Pressure

- **Run-queue length above the core count** means ready threads are waiting for a core. Each one adds latency even while CPU utilization looks "only" high.
- `/proc/<pid>/status` counts **voluntary** switches (the thread blocked on I/O or a lock) and **involuntary** switches (the scheduler preempted it). A fast-rising involuntary count means the thread wants more CPU than it is getting.

---

## 4. Talking Between Processes (IPC)

Processes don't share memory, so **inter-process communication** (IPC) always goes through something the kernel provides:

| Mechanism | Shape | Copies per byte | Synchronization |
| --- | --- | --- | --- |
| Pipe (`pipe()`, the shell's `\|`) | One-way byte stream between related processes | 2 (writer → kernel → reader) | Kernel: reader blocks when empty, writer blocks when full |
| Named pipe (FIFO) | Pipe with a filesystem path | 2 | Same as a pipe |
| Unix domain socket | Two-way stream or datagrams, same machine | 2 | Kernel, same as a socket |
| Shared memory (`shm_open` + `mmap`) | Both processes map the same physical pages | 0 | Your job: locks or atomics in the shared region |
| Signals | One small number | — | Notification only, no data |

A Linux pipe has a 64 KB kernel buffer. When a writer outpaces its reader, the buffer fills and `write` blocks, which slows the producer down to the consumer's speed for free. A named pipe (FIFO) works the same way but has a path, so unrelated processes can both `open` it.

A Unix domain socket uses the socket API without the network stack, and it can do something TCP can't: hand an open file descriptor to another process (`SCM_RIGHTS`). The receiver gets its own descriptor for the same open file.

Shared memory is the only option with zero copies, which is why databases and inference servers passing large tensors between processes use it. The price is that the kernel no longer synchronizes anything: the reader can see half-written data unless both sides use a lock or atomics placed inside the shared region.

```mermaid
flowchart LR
    subgraph pipe["Pipe or Unix socket"]
        w1["Writer buffer"] -->|"copy 1"| kb["Kernel buffer (64 KB)"] -->|"copy 2"| r1["Reader buffer"]
    end
    subgraph shm["Shared memory"]
        w2["Writer"] --> pg["Same physical pages"]
        r2["Reader"] --> pg
    end
```

For moving 1 GB/s between two local processes, a pipe spends 2 GB/s of memory bandwidth on copies; shared memory spends none and needs a lock-free ring or a mutex in the shared pages.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "Interlude: Process API," "Scheduling: Introduction," "Scheduling: Proportional Share."
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §24.1–24.2 (`fork`, `exit`, `wait`, `execve`), §26.1–26.3 (waiting, orphans and zombies, `SIGCHLD`), chapter 20 (signal fundamentals), §21.1 (async-signal safety), §43.1–43.4 (IPC taxonomy), chapter 44 (pipes and FIFOs).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §3.2.9 (schedulers), §6.4.2 (CPU software: schedulers).

---

## Q&A

<!-- id: os-proc-fork-return p1 -->
<details>
<summary>What does <code>fork()</code> return to the parent versus the child?</summary>

The child's PID to the parent, and `0` to the child.
</details>

<!-- id: os-proc-fork-cow p1 -->
<details>
<summary>Why is <code>fork()</code> fast even on a multi-gigabyte process?</summary>

It copies the address space lazily via copy-on-write instead of duplicating physical pages upfront.
</details>

<!-- id: os-proc-exec p1 -->
<details>
<summary>Does a successful <code>execve()</code> change the process's PID or close open file descriptors?</summary>

No—it replaces the program image without returning, keeping the PID and open descriptors.
</details>

<!-- id: os-proc-fork-exec-split p1 -->
<details>
<summary>Why does Unix split process creation into <code>fork()</code> and <code>execve()</code>?</summary>

So the child can adjust file descriptors between them, enabling shell redirections and pipes.
</details>

<!-- id: os-proc-zombie -->
<details>
<summary>What is a zombie process in Linux?</summary>

An exited child whose parent has not yet called `wait()` to reap its exit status.
</details>

<!-- id: os-proc-zombie-leak p1 -->
<details>
<summary>What finite resource leaks when a parent never reaps zombie children?</summary>

Process table entries and PIDs, until subsequent `fork()` calls fail.
</details>

<!-- id: os-proc-orphan p1 -->
<details>
<summary>What happens to a child process whose parent exits first?</summary>

PID 1 (`init`, `systemd`, or container init) adopts it and reaps it on exit.
</details>

<!-- id: os-sig-sigkill -->
<details>
<summary>How does <code>SIGKILL</code> differ from <code>SIGTERM</code>?</summary>

`SIGTERM` can be caught for graceful shutdown; `SIGKILL` cannot be caught or ignored.
</details>

<!-- id: os-sig-coalesce p2 -->
<details>
<summary>Three children exit while <code>SIGCHLD</code> is blocked. How many times does the handler run?</summary>

Once: pending is a bit, so reap with `waitpid(-1, ..., WNOHANG)` in a loop.
</details>

<!-- id: os-sig-eintr p2 -->
<details>
<summary>A blocking <code>read</code> returns <code>-1</code> with <code>EINTR</code>. What happened?</summary>

A signal handler ran mid-call, and the handler wasn't installed with `SA_RESTART`.
</details>

<!-- id: os-sig-async-safe p1 -->
<details>
<summary>Why can calling <code>malloc</code> or <code>printf</code> inside a signal handler deadlock the process?</summary>

The signal may interrupt the main thread while it already holds their internal locks.
</details>

<!-- id: os-sig-pattern p2 -->
<details>
<summary>What is the safe pattern for handling a signal without async-signal-safety bugs?</summary>

Set a `volatile sig_atomic_t` flag, write to a self-pipe, or read from `signalfd`.
</details>

<!-- id: os-sig-sigpipe p1 -->
<details>
<summary>Why do network servers explicitly ignore <code>SIGPIPE</code>?</summary>

Writing to a closed socket otherwise kills the process instead of returning `EPIPE`.
</details>

<!-- id: os-sched-preemptive -->
<details>
<summary>What hardware mechanism enables a preemptive scheduler to stop a spinning thread?</summary>

A periodic timer interrupt returns control to the kernel when a time slice expires.
</details>

<!-- id: os-sched-cfs p2 -->
<details>
<summary>How did Linux's CFS choose which runnable thread runs next?</summary>

It picked the thread with the lowest nice-weighted virtual runtime from a red-black tree.
</details>

<!-- id: os-sched-eevdf p2 -->
<details>
<summary>What did EEVDF add when it replaced CFS in Linux 6.6?</summary>

Better latency control alongside CFS's virtual-runtime fairness.
</details>

<!-- id: os-sched-io-wakeup p2 -->
<details>
<summary>Why does an I/O-bound thread get scheduled quickly after waking under CFS?</summary>

Sleeping accumulated little virtual runtime, placing it ahead of CPU-bound threads.
</details>

<!-- id: os-sched-runqueue -->
<details>
<summary>What does a run-queue length exceeding the core count indicate?</summary>

CPU saturation: ready threads are waiting for a core, directly adding latency.
</details>

<!-- id: os-sched-involuntary p1 -->
<details>
<summary>A thread's involuntary context-switch count climbs fast. What does it mean?</summary>

The scheduler keeps preempting it: it wants more CPU than it gets.
</details>

<!-- id: os-ipc-pipe p1 -->
<details>
<summary>What happens when a pipe writer outpaces its reader on Linux?</summary>

The kernel buffer (typically 64 KB) fills and blocks the writer as automatic backpressure.
</details>

<!-- id: os-ipc-fifo p2 -->
<details>
<summary>How does a named pipe (FIFO) differ from an anonymous <code>pipe()</code>?</summary>

A FIFO has a filesystem path, allowing unrelated processes to open and communicate through it.
</details>

<!-- id: os-ipc-shm-tradeoff -->
<details>
<summary>What is the core trade-off of shared memory versus pipes or sockets for local IPC?</summary>

Zero kernel copies via shared physical pages, but you must implement your own synchronization.
</details>

<!-- id: os-ipc-uds p1 -->
<details>
<summary>What can a Unix domain socket do that localhost TCP cannot?</summary>

Skip the network stack entirely and pass open file descriptors between processes.
</details>

# The Kernel, System Calls, Processes, and Threads

Your program can't touch a disk, a network card, or another program's memory on its own. One privileged program, the **kernel**, owns all of that, and every other program asks it for help through a narrow door called a **system call**. This lesson follows one `read()` through that door, then builds the two containers the kernel runs your code in: the **process** and the **thread**.

---

## 1. One Line That Needs Help

```cpp
char buf[64];
ssize_t n = read(fd, buf, 64);   // fd = 3, an open file
```

The 64 bytes live on an SSD, or in a kernel memory cache, or in a socket buffer filled by the network card. Your code has no instruction that talks to an SSD controller, and no pointer that reaches the kernel's cache. Yet one line later `buf` holds the data and `n` holds `64`.

Three questions fall out of that line:

1. What stops your code from talking to the SSD directly?
2. How does control get from your code into the kernel and back?
3. Why does this call cost about 100× more than calling an ordinary function?

---

## 2. User Mode and Kernel Mode

The CPU keeps a privilege level in a register. Linux uses two of them:

| Mode | Who runs in it | What the CPU allows |
| --- | --- | --- |
| **Kernel mode** | The kernel | Every instruction, every physical address, every device register |
| **User mode** | Your program, the shell, the database | Ordinary instructions on the program's own memory only |

In user mode, a privileged instruction (disabling interrupts, loading a new page table, talking to a device port) or a load from an address outside the program's memory makes the CPU stop and **trap** into the kernel instead of executing it. The kernel then usually kills the program with `SIGSEGV` or `SIGILL`. A buggy program can crash itself, but it can't corrupt the disk or another program, because it never held the power to.

That answers question 1. Your code *can't* program the SSD: the hardware refuses.

---

## 3. The System Call Trap, Step by Step

A **system call** (syscall) is a request from user code for the kernel to do something privileged on its behalf. On x86-64 Linux, the `read()` you called is a thin C library (libc) wrapper. It loads a syscall number and up to six arguments into fixed registers:

| Register | Holds | Value for our `read` |
| --- | --- | --- |
| `rax` | Syscall number | `0` (`read`) |
| `rdi` | Argument 1 | `3` (`fd`) |
| `rsi` | Argument 2 | `0x7ffd1000` (address of `buf`) |
| `rdx` | Argument 3 | `64` |

Then it executes one instruction: `syscall` (`svc` on ARM64). In hardware, that single instruction switches the CPU to kernel mode and jumps to one fixed kernel entry address that the kernel registered at boot. User code can't choose where it lands, so it can't jump into the middle of kernel code.

| Step | Mode | What happens |
| --- | --- | --- |
| 1 | User | libc puts `0, 3, 0x7ffd1000, 64` into `rax, rdi, rsi, rdx` |
| 2 | User → Kernel | `syscall`: CPU saves the user instruction pointer, raises privilege, jumps to the kernel entry point |
| 3 | Kernel | Switches to this thread's private kernel stack and saves the user registers there |
| 4 | Kernel | Uses `rax = 0` as an index into the syscall table → `sys_read` |
| 5 | Kernel | Looks up `fd = 3` in this process's file-descriptor table; a missing entry returns `-EBADF` |
| 6 | Kernel | Finds the data (cached in RAM, or blocks this thread until the disk delivers it) |
| 7 | Kernel | Copies 64 bytes into `0x7ffd1000` with `copy_to_user`, which first checks that the address lies in user memory |
| 8 | Kernel → User | Puts `64` in `rax`, restores user registers, `sysret` drops back to user mode |
| 9 | User | libc returns `64` to your code |

Two details in that trace prevent real bugs:

- **The kernel never trusts a user pointer.** If `buf` pointed at kernel memory, a careless `memcpy` would let any program overwrite the kernel. `copy_to_user` checks the range and returns `-EFAULT` instead.
- **The kernel reports errors as negative numbers.** The raw syscall returns `-9` (`-EBADF`) in `rax`. The libc wrapper turns that into the C convention: it returns `-1` and stores `9` in the thread-local variable `errno`.

`strace` shows each trap as it happens:

```console
$ strace -e trace=read ./app
read(3, "hello world, this is the first 6"..., 64) = 64
read(7, 0x7ffd1000, 64)                 = -1 EBADF (Bad file descriptor)
```

---

## 4. What a Syscall Costs, and the vDSO Shortcut

A trivial syscall like `getpid()` costs on the order of **100 ns**: the mode switch, saving and restoring registers, and the kernel's entry checks. That is roughly 100× an ordinary function call. Kernel mitigations for CPU side-channel bugs also switch page tables on every entry and exit, which pushes the number higher on some machines.

The cost adds up when a program makes one syscall per tiny piece of work. Writing 1 MB one byte at a time:

| Strategy | Syscalls | Trap overhead alone |
| --- | --- | --- |
| `write(fd, &c, 1)` per byte | 1,000,000 | ≈ 0.1 s |
| `fwrite` into a 4 KB stdio buffer, flushed when full | 245 | ≈ 25 µs |

That gap is the whole reason buffered I/O exists: it batches many small writes into one `write`.

Some calls are too frequent to pay even 100 ns. A server timestamps every request with `clock_gettime`. For those, the kernel maps a small shared library called the **vDSO** (virtual dynamic shared object) into every process, next to a read-only page of time data that the kernel keeps updated. `clock_gettime` reads the time from that page in user mode, with no trap, in about 20 ns. Because no trap happens, `strace` never shows it. `ldd` lists the vDSO as `linux-vdso.so.1`, a library with no file on disk.

---

## 5. Program, Process, Thread

A **program** is an executable file on disk: machine code plus data, doing nothing.

A **process** is a running instance of a program. The kernel gives it:

- an **address space**: its own private view of memory (code, globals, heap, stacks, mapped files),
- a **file-descriptor table**: small integers like `3` that name its open files and sockets,
- a **process ID** (PID), a user ID, a current directory, and signal handlers,
- at least one **thread**.

A **thread** is one stream of instructions being executed: an instruction pointer, a set of registers, and a stack. One process can run many threads at once, one per core.

On Linux, the kernel schedules **tasks**, and a thread is a task that shares its process's address space and file table. Both `fork()` and `pthread_create()` create tasks through the same `clone()` syscall; the flags decide what is shared. `pthread_create` passes flags such as `CLONE_VM` (share memory) and `CLONE_FILES` (share descriptors).

| Owned by the process, shared by all its threads | Private to each thread |
| --- | --- |
| Address space: code, globals, heap, memory mappings | Registers and instruction pointer |
| File descriptors and sockets | Stack |
| Current directory, user ID | Thread-local storage (`thread_local`, including `errno`) |
| Signal handlers | Signal mask (which signals it blocks) |

"Private stack" is a convention, not a wall. Every stack sits inside the one shared address space, so thread B can read thread A's stack through a pointer A handed it. Only the process boundary is enforced by hardware.

Sharing is what makes threads fast to communicate (just read the same variable) and dangerous:

- **A crash kills everyone.** A null dereference in one thread is a fault in the shared address space, so the kernel delivers `SIGSEGV` to the whole process and every thread dies.
- **Shared writes race.** Two threads updating the same variable without coordination corrupt it.

Two processes share nothing by default. One can crash while the other keeps running, and talking between them needs the kernel's help (pipes, sockets, shared memory).

---

## 6. Thread States

At any moment, a thread is in one of a few states. `ps` and `top` print them as single letters:

| Letter | State | Meaning |
| --- | --- | --- |
| `R` | Running or runnable | On a core now, or ready and waiting for one |
| `S` | Interruptible sleep | Waiting for an event (socket data, a lock, a timer); a signal wakes it |
| `D` | Uninterruptible sleep | Waiting inside the kernel on I/O that can't be abandoned midway |
| `T` | Stopped | Paused by `SIGSTOP` or a debugger |
| `Z` | Zombie | Exited, waiting for its parent to collect the exit status |

```mermaid
stateDiagram-v2
    [*] --> Runnable: created
    Runnable --> Running: scheduler picks it
    Running --> Runnable: time slice used up (preempted)
    Running --> Sleeping: waits for I/O, a lock, or sleep()
    Sleeping --> Runnable: event arrives
    Running --> Zombie: exits
    Zombie --> [*]: parent calls wait()
```

The `D` state explains a classic puzzle: `kill -9` does nothing to a process stuck reading from a hung NFS server or a failing disk. The signal is queued, but the kernel only acts on it when the thread leaves the uninterruptible wait. Linux's load average also counts `D` threads, so a storage stall raises load with idle CPUs.

---

## 7. Context Switches

A core runs one thread at a time. A **context switch** stops the running thread and starts another:

1. Save the outgoing thread's registers and instruction pointer into its kernel bookkeeping.
2. If the incoming thread belongs to a **different process**, load that process's page-table root into the CPU (`CR3` on x86-64), so addresses mean the other address space.
3. Restore the incoming thread's registers and jump to its saved instruction pointer.

Step 2 is the expensive difference. The TLB, the CPU's cache of recent address translations, belongs to the old address space, and without hardware tags it must be flushed. Switching between two threads of the same process skips step 2 and keeps the TLB warm.

The **direct cost** of a switch is about 1–5 µs. The **indirect cost** is larger and harder to see: the incoming thread finds L1/L2 caches and the TLB full of the previous thread's data, and runs slowly until it refills them.

At 10,000 switches per second per core, 5 µs each is 50 ms of every second, or 5% of the core, before counting cold caches. A server with thousands of runnable threads on 8 cores spends a real share of its CPU switching instead of working.

---

## 8. The Whole Picture

```mermaid
flowchart TB
    subgraph user["User mode"]
        subgraph pA["Process A: address space + fd table + PID"]
            t1["Thread 1: regs + stack"]
            t2["Thread 2: regs + stack"]
        end
        subgraph pB["Process B: separate address space"]
            t3["Thread 1: regs + stack"]
        end
        vdso["vDSO: clock_gettime with no trap"]
    end
    subgraph kernel["Kernel mode"]
        entry["Fixed syscall entry point"]
        table["Syscall table: 0 = read, 1 = write, ..."]
        sched["Scheduler and context switch"]
        fds["Per-process fd tables, page cache, drivers"]
    end
    hw["Hardware: CPU cores, RAM, SSD, NIC"]
    t1 -->|"syscall instruction"| entry
    t3 -->|"syscall instruction"| entry
    entry --> table --> fds --> hw
    sched --- t1
    sched --- t2
    sched --- t3
    t2 -.-> vdso
```

Each process is a sealed address space with its own descriptor table. Threads inside it share all of that and differ only in registers and stacks. Every privileged action funnels through one entry point into the kernel, and the scheduler decides which thread each core runs next.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "The Abstraction: The Process," "Mechanism: Limited Direct Execution."
- *Computer Systems: A Programmer's Perspective*, 3rd edition, [local](../../../resources/books/computer-systems.pdf): §1.7.1–1.7.2 (processes, threads), §8.1–8.2 (exceptions, processes).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §2.1 (the kernel), §3.1–3.4 (system calls, library functions, error handling), §6.1–6.3 (processes, process IDs, memory layout).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §3.2.2–3.2.3 (kernel and user modes, system calls).
- [vdso(7) man page](https://man7.org/linux/man-pages/man7/vdso.7.html).

---

## Q&A

<!-- id: os-proc-user-kernel-mode -->
<details>
<summary>What happens if user-mode code executes a privileged instruction or accesses external memory?</summary>

The CPU traps with a fault instead of executing it.
</details>

<!-- id: os-proc-syscall -->
<details>
<summary>How does user code enter the kernel for a system call?</summary>

Loads syscall number and arguments into registers, then executes a trap (`syscall`/`svc`).
</details>

<!-- id: os-proc-syscall-trap p2 -->
<details>
<summary>What does the x86-64 <code>syscall</code> instruction do in hardware?</summary>

Raises the CPU to kernel mode and jumps to one fixed, kernel-registered entry address.
</details>

<!-- id: os-proc-syscall-errno p1 -->
<details>
<summary>The raw <code>read</code> syscall returns <code>-9</code> (<code>-EBADF</code>). What does the libc wrapper return?</summary>

`-1`, with the thread-local `errno` set to `EBADF`.
</details>

<!-- id: os-proc-copy-to-user p2 -->
<details>
<summary>Why does the kernel use <code>copy_to_user</code> instead of a plain <code>memcpy</code> into <code>buf</code>?</summary>

It verifies `buf` lies in user memory, returning `-EFAULT` instead of overwriting the kernel.
</details>

<!-- id: os-proc-syscall-cost p1 -->
<details>
<summary>Roughly how fast is a trivial Linux syscall compared to a function call?</summary>

About 100 ns, roughly 100× slower than an ordinary function call.
</details>

<!-- id: os-proc-vdso p1 -->
<details>
<summary>Why doesn't <code>clock_gettime</code> show up in <code>strace</code> output?</summary>

The vDSO serves it in user mode from a kernel-updated page, with no trap.
</details>

<!-- id: os-proc-program-vs-process -->
<details>
<summary>How does a process differ from a program?</summary>

A program is an executable file; a process is a running instance with kernel state.
</details>

<!-- id: os-proc-clone-threads p1 -->
<details>
<summary>On Linux, what makes a new task a thread rather than a separate process?</summary>

`clone()` flags like `CLONE_VM` and `CLONE_FILES` share the parent's memory and descriptors.
</details>

<!-- id: os-proc-thread-shares -->
<details>
<summary>Which major resources do threads of the same process share?</summary>

Address space (code, globals, heap, mappings), open file descriptors, and signal handlers.
</details>

<!-- id: os-proc-thread-private -->
<details>
<summary>Which state stays private to each thread inside a process?</summary>

Registers, program counter, stack, thread-local storage (`thread_local`), and its signal mask.
</details>

<!-- id: os-proc-signal-mask-vs-handler p2 -->
<details>
<summary>Between signal handlers and signal masks, which is per-thread and which is process-wide?</summary>

Signal handlers are shared process-wide; each thread keeps its own signal mask.
</details>

<!-- id: os-proc-thread-crash -->
<details>
<summary>Why does a single thread's segfault terminate every other thread in the process?</summary>

Threads share one address space, so the kernel delivers the fatal fault to the process.
</details>

<!-- id: os-proc-states -->
<details>
<summary>What moves a Running thread to Ready versus Blocked?</summary>

Time-slice preemption moves it to Ready; waiting on I/O, locks, or sleep moves it to Blocked.
</details>

<!-- id: os-proc-d-state p1 -->
<details>
<summary><code>ps</code> shows a process in state <code>D</code>, and <code>kill -9</code> does nothing. Why?</summary>

Uninterruptible sleep: the kernel acts on the signal only after the pending I/O finishes.
</details>

<!-- id: os-proc-context-switch -->
<details>
<summary>What extra hardware state must a context switch change between different processes?</summary>

The page-table root, in addition to saving and restoring registers and program counter.
</details>

<!-- id: os-proc-context-switch-cost -->
<details>
<summary>Why is a context switch's indirect cost larger than its 1–5 µs direct cost?</summary>

The incoming thread suffers cold CPU caches and TLB misses from the previous thread's state.
</details>

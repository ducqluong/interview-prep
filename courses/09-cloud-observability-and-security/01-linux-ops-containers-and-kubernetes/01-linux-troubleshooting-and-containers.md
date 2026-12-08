# Linux Troubleshooting and Containers

A container is not a miniature virtual machine—it is an ordinary Linux process constrained by kernel namespaces and control groups (cgroups). Knowing how to inspect a live Linux host first, and how images, OverlayFS layers, namespaces, and cgroup limits actually execute in the kernel, turns mysterious latency spikes and sudden container crashes into straightforward diagnosis.

## 1. Starting From a Production Incident: Triage on a Live Linux Host

Suppose a service running on a Linux node starts dropping requests or disappears every few minutes with exit code `137`. Before guessing at application bugs or cluster YAML, inspect the kernel's own telemetry. Almost every failure leaves a direct trace in `/proc`, the kernel ring buffer, or a handful of standard utilities:

```bash
# 1. Did the kernel kill the process for exceeding memory?
dmesg -T | grep -i oom
# [Tue Nov 28 14:12:03] Memory cgroup out of memory: Killed process 4812 (vllm-worker) total-vm:8124012kB, anon-rss:4192004kB

# 2. Is the CPU run queue saturated or is the host swapping?
vmstat 1
# procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----
#  r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st
# 14  0      0 412032  88120 310244    0    0     0    12 8420 9210 92  7  1  0  0

# 3. Are sockets stuck in CLOSE_WAIT or backing up in Recv-Q?
ss -tan state close-wait
```

In that `vmstat 1` snapshot, `r = 14` on a 4-core host means 14 runnable threads are fighting over 4 cores (CPU saturation), while `dmesg` directly proves an OOMKill (`128 + 9 (SIGKILL) = 137`).

| Symptom | Command | What it reveals |
| --- | --- | --- |
| High CPU or memory pressure | `top` / `htop`, `vmstat 1`, `free -h` | Busy processes, run-queue depth (`r`), swap activity (`si`/`so`), page cache vs. available RAM |
| Disk full or slow I/O | `df -h`, `du -sh *`, `iostat -xz 1` | Filesystem capacity (`df`), largest directories (`du`), disk utilization (`%util`) and queue wait (`await`) |
| Process vanished with exit `137` | `dmesg -T \| grep -i oom` | Kernel OOM killer victim PID, RSS, and cgroup memory limit |
| `EMFILE` (too many open files) or port in use | `lsof -p <pid>`, `lsof -i :8000` | Every open file descriptor, socket, pipe, or deleted-but-still-open file pinning disk space |
| Backlog, `CLOSE_WAIT`, or listening ports | `ss -tulpn`, `ss -tan state close-wait` | Kernel socket table: listening ports, `Recv-Q`/`Send-Q` depths, TCP states |
| Dropped packets, resets, TLS/HTTP mismatch | `tcpdump -i any port 8000 -w cap.pcap` | Exact wire packets: SYN retransmits, RSTs, HTTP headers, DNS delays |
| Hung process or failing library call | `strace -f -p <pid>` | Live stream of syscalls (`read`, `futex`, `connect`) and return codes / `errno` |

Every inspection tool above (`ps`, `top`, `lsof`, `ss`) reads from `/proc/<pid>/`, a virtual kernel filesystem that exposes live process internals as files (`cmdline`, `status`, `limits`, `fd/`, `maps`, `io`).

Never attach `strace` to a hot production service. `strace` uses `ptrace`, which stops the traced process **twice per syscall** (on entry and on exit) and context-switches to the tracer—slowing syscall-heavy servers by $10\times$–$50\times$. Reserve `strace` for staging or debugging; use `perf` or eBPF (`bpftrace`) in production.

## 2. Bare Metal vs. Virtual Machines vs. Containers

Running multiple services on one physical host requires isolation. Two architectures solve this at different layers:

```mermaid
flowchart TB
    subgraph VM["Virtual Machines (Hypervisor)"]
        direction TB
        A1["App A"] --> G1["Guest Linux Kernel A"]
        A2["App B"] --> G2["Guest Linux Kernel B"]
        G1 --> HYP["Hypervisor (KVM / Nitro)"]
        G2 --> HYP
        HYP --> HW1["Physical Hardware"]
    end
    subgraph CONT["Linux Containers"]
        direction TB
        C1["App A (ns + cgroup)"] --> HK["Shared Host Linux Kernel"]
        C2["App B (ns + cgroup)"] --> HK
        HK --> HW2["Physical Hardware"]
    end
```

| Model | Isolation boundary | Kernel | Startup time | Overhead |
| --- | --- | --- | --- | --- |
| Bare metal | Physical server | One host OS kernel | Minutes | Zero |
| Virtual machine (VM) | Hypervisor emulating virtual hardware | Separate guest OS kernel per VM | Tens of seconds | Guest OS RAM + hypervisor tax |
| Container | Linux namespaces + cgroups | Shared host Linux kernel | Milliseconds to seconds | Near-native (ordinary processes) |

Because containers share the host kernel, a Linux container cannot run a Windows kernel, and kernel bugs or unthrottled host I/O can affect neighbors. On macOS, Docker Desktop runs a lightweight Linux VM transparently underneath to supply that Linux kernel.

## 3. Docker Images, OverlayFS Layers, and Volumes

Packaging a process and its dependencies into a portable bundle introduces four concrete pieces:

- **Dockerfile**: declarative build instructions (`FROM`, `RUN`, `COPY`, `CMD`) producing an image.
- **Image**: an immutable, read-only filesystem template made of stacked **layers** (each instruction appends a layer containing only the filesystem diff it created).
- **Container**: a live process started from an image, with one thin **ephemeral writable layer** mounted on top. Deleting the container destroys everything written to that writable layer.
- **Volume / bind mount**: host-backed or managed storage mounted into a path inside the container so databases, model weights, or logs survive container restarts and replacements.
- **Port mapping (`-p 8000:8000`)**: forwards host port `8000` into port `8000` inside the container's isolated network namespace.

### OverlayFS and layer cache invalidation

Docker assembles an image's stacked layers into a single `/` root directory using **OverlayFS**, a Linux union filesystem:

```mermaid
flowchart TB
    MERGED["Merged view '/' seen by container process"]
    UPPER["Upperdir (thin writable copy-on-write layer, per container)"]
    L3["Lower layer 3: COPY . /app (changes every commit)"]
    L2["Lower layer 2: RUN pip install -r requirements.txt (rarely changes)"]
    L1["Lower layer 1: FROM python:3.12-slim (base OS, immutable)"]
    MERGED --> UPPER
    UPPER --> L3
    L3 --> L2
    L2 --> L1
```

Reading a file scans top-down from `upperdir` through the read-only `lowerdir` stack and returns the first match. Modifying a file from a lower layer triggers **copy-on-write**: OverlayFS copies the file into `upperdir` and edits that copy, leaving the shared lower layer untouched for other containers running the same image.

Build caching works layer by layer from top to bottom: the moment one instruction's inputs change, Docker invalidates **every layer below it**. Placing stable steps (`COPY requirements.txt` + `RUN pip install`) *above* volatile application code (`COPY . /app`) reuses the gigabyte dependency layer on every edit instead of reinstalling from scratch.

## 4. Namespaces, cgroups, and PID 1 Traps

Two Linux kernel mechanisms build a container around an ordinary process:

- **Namespaces** restrict *what a process can see*: its own PID tree (`pid`, so the container's entrypoint sees itself as PID 1), mount table (`mnt`), network interfaces/IP/ports (`net`), hostname (`uts`), IPC objects (`ipc`), and UID mapping (`user`).
- **cgroups (control groups)** restrict *how much hardware a process group can consume*: CPU time quota, RAM + page cache cap, and block I/O bandwidth.

### Worked trace: CPU throttling vs. OOMKill

Under Linux's Completely Fair Scheduler (CFS) cgroup quota, a CPU limit of `2` cores (`2000m`) does **not** mean "cap each thread at 2 cores." It grants a **200 ms CPU time budget per 100 ms wall-clock period** shared across *every* thread in the container.

Watch an 8-thread server with a `2000m` CPU limit handle a burst of 8 concurrent requests:

| Wall-clock time | Active threads | CPU time consumed | Remaining 100 ms budget | Kernel action |
| --- | --- | --- | --- | --- |
| `0 ms` | 8 threads wake up | `0 ms` | `200 ms` | All 8 threads run in parallel on 8 host cores |
| `25 ms` | 8 threads still running | $8 \times 25 = 200\text{ ms}$ | `0 ms` | **CFS throttles the entire cgroup** — all 8 threads freeze |
| `25 ms – 100 ms` | 0 threads running | `200 ms` | `0 ms` | Container sits stalled for **75 ms**, even if host cores are idle |
| `100 ms` | 8 threads resume | resets to `0 ms` | `200 ms` | Next 100 ms period begins; every request carries a 75 ms tail spike |

Compare that with hitting a **memory** cgroup limit:

| Resource | Kernel action when cgroup limit is exceeded | Production symptom |
| --- | --- | --- |
| CPU | CFS throttling (pauses all threads until the next 100 ms period) | Silent p99 latency spikes even on underutilized hosts |
| Memory | cgroup OOM killer sends `SIGKILL` (exit code `137`) | Instant ungraceful process termination with zero cleanup |

### The PID 1 signal and zombie trap

Inside a PID namespace, the container's entrypoint runs as **PID 1**. Linux gives PID 1 two special rules:

1. **Signals without an explicit handler are ignored**: normal processes terminate on `SIGTERM` by default, but PID 1 ignores `SIGTERM` unless the program explicitly installs a signal handler. Launching an app via shell form (`CMD python app.py` → `/bin/sh -c ...`) often leaves `/bin/sh` as PID 1 ignoring `SIGTERM`, so `docker stop` or Kubernetes hangs for the full grace period and ends in `SIGKILL`.
2. **Orphan reaping**: when a child process exits and its parent has already died, Linux reparents the child to PID 1. If PID 1 never calls `wait()`, finished children accumulate as **zombie** entries in the process table until the PID limit is exhausted.

Use exec-form `ENTRYPOINT ["app"]` with an explicit `SIGTERM` handler, or run a minimal init wrapper (`tini` / `docker run --init`) as PID 1 to forward signals and reap zombies.

## Further Reading

- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §11.1–11.3 (hardware virtualization vs. OS virtualization), §4 (observability tools).
- [Docker Overview](https://docs.docker.com/get-started/docker-overview/) (images, containers, layers, volumes, port mapping).
- Linux kernel documentation: `cgroups(7)`, `namespaces(7)`, `overlayfs`, and `proc(5)`.

## Q&A

<!-- id: ops-lin-vmstat-iostat p2 -->
<details>
<summary>Which Linux commands reveal CPU run-queue saturation (<code>r</code>) vs. disk wait (<code>await</code>)?</summary>

`vmstat 1` shows CPU run queue and swap; `iostat -xz 1` shows `%util` and `await`.
</details>

<!-- id: ops-lin-df-vs-du p2 -->
<details>
<summary>Disk full on Linux: what does <code>df -h</code> show vs. <code>du -sh *</code>?</summary>

`df -h` shows filesystem usage; `du -sh *` sums directory sizes to find large files.
</details>

<!-- id: ops-lin-dmesg-oom p1 -->
<details>
<summary>A process vanished with exit code <code>137</code>. Which command confirms a kernel OOMKill?</summary>

`dmesg -T | grep -i oom` shows the victim PID and cgroup memory limit.
</details>

<!-- id: ops-lin-lsof p1 -->
<details>
<summary>How do you find who holds port <code>8000</code> or leaked fds (<code>EMFILE</code>) on Linux?</summary>

`lsof -i :8000` for port owners; `lsof -p <pid>` for open fds and deleted-but-open files.
</details>

<!-- id: ops-lin-ss-vs-tcpdump p1 -->
<details>
<summary><code>ss</code> vs. <code>tcpdump</code>: what does each inspect?</summary>

`ss` reads the kernel socket table (`CLOSE_WAIT`, queues); `tcpdump` captures live wire packets.
</details>

<!-- id: ops-lin-strace-what p1 -->
<details>
<summary>What does <code>strace -f -p &lt;pid&gt;</code> reveal on a hung staging process?</summary>

Every live syscall (`read`, `futex`, `connect`) and its return code or `errno`.
</details>

<!-- id: ops-lin-strace-warning p1 -->
<details>
<summary>Why avoid attaching <code>strace</code> to a hot production service?</summary>

`ptrace` pauses the process twice per syscall (10–50× slowdown); use `perf` or eBPF instead.
</details>

<!-- id: ops-lin-proc p1 -->
<details>
<summary>What is Linux's <code>/proc/&lt;pid&gt;/</code> directory?</summary>

Virtual kernel filesystem exposing live process fds, maps, limits, and I/O counters as files.
</details>

<!-- id: ops-cont-vm-vs-container -->
<details>
<summary>Virtual machine vs. Linux container: what is the fundamental kernel difference?</summary>

VMs boot separate guest kernels on a hypervisor; containers share the host Linux kernel.
</details>

<!-- id: ops-cont-namespaces-vs-cgroups -->
<details>
<summary>Linux namespaces vs. cgroups: what does each control in containers?</summary>

Namespaces isolate what a process sees (`pid`, `mnt`, `net`); cgroups cap CPU/RAM/I/O usage.
</details>

<!-- id: ops-cont-image-vs-container -->
<details>
<summary>Docker image vs. running container: what changes at runtime?</summary>

An image is immutable read-only layers; a container adds one thin ephemeral writable layer.
</details>

<!-- id: ops-cont-overlayfs p1 -->
<details>
<summary>How does OverlayFS implement Docker's layered filesystem?</summary>

Merges read-only lower layers with one copy-on-write upper layer into a single `/` tree.
</details>

<!-- id: ops-cont-layer-order p1 -->
<details>
<summary>Why put <code>RUN pip install</code> above <code>COPY . .</code> in a Dockerfile?</summary>

Edits invalidate all downstream cached layers; placing stable dependencies first avoids reinstalls.
</details>

<!-- id: ops-cont-volumes -->
<details>
<summary>Why mount volumes for databases or model caches inside containers?</summary>

Writes in the container's writable layer vanish on deletion; volumes persist across restarts.
</details>

<!-- id: ops-cont-cfs-quota-math p1 -->
<details>
<summary>8 threads share a <code>2000m</code> CPU limit (200 ms / 100 ms period). Why do p99 latencies spike?</summary>

All 8 threads burn 200 ms in 25 ms, then freeze for the remaining 75 ms of the period.
</details>

<!-- id: ops-cont-pid1-signals p1 -->
<details>
<summary>What two special kernel rules affect PID 1 inside a container?</summary>

Ignores unhandled `SIGTERM` (hanging shutdown until `SIGKILL`) and must reap orphaned zombie children.
</details>

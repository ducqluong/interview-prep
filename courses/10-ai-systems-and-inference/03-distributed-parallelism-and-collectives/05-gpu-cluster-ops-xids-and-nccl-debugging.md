# GPU Cluster Operations, Xid Errors, and NCCL Debugging

A single GPU works deterministically; a 64-GPU serving cluster or 4,096-GPU training cluster fails in ways CPU-only Kubernetes clusters never see—uncorrectable HBM ECC memory pages, NVLink drops, silent NCCL hangs where every GPU sits at 100% power doing nothing, RoCE network pause storms, and gang-scheduling deadlocks. Diagnosing these fast separates someone who read papers from someone who actually runs GPU infrastructure.

## 1. Starting From a Frozen Cluster: 100% GPU Utilization, Zero Progress

A 32-GPU distributed job suddenly stops printing step logs. `nvidia-smi` shows every GPU at `100%` utilization and 300 W power—yet ten minutes later the job aborts with:

> `[E ProcessGroupNCCL.cpp] Watchdog caught collective operation timeout:`
> `WorkNCCL(SeqNum=4812, OpType=ALLREDUCE) ran for 600000 milliseconds before timing out.`

Why did `nvidia-smi` report `100%` utilization during a hang? Because NCCL polling kernels **spin-wait on the GPU** watching for incoming RDMA/NVLink completions! `nvidia-smi`'s utilization column only measures *"was *any* kernel running during the last sampling window?"*—a spin-waiting deadlocked kernel reports `100%`!

## 2. GPU Telemetry and CUDA Xid Errors

`nvidia-smi` is fine for quick spot checks, but production fleets monitor GPUs with **NVIDIA DCGM (Data Center GPU Manager)** exported to Prometheus. Key DCGM signals `nvidia-smi` hides:
- **`DCGM_FI_PROF_PIPE_TENSOR_ACTIVE`**: true Tensor Core utilization (distinguishes real matmuls from spin-wait hangs or memory stalls).
- **`DCGM_FI_DEV_XID_ERRORS`**: kernel-driver fault codes logged to `dmesg`.
- **HBM ECC counters (`SBE` / `DBE`)**: Single-Bit Errors (corrected automatically) vs. Double-Bit Uncorrectable Errors (corrupt memory; triggers **row remapping** after GPU reset).
- **NVLink CRC / replay errors** and **thermal / power throttling** (turns one GPU into a cluster-wide straggler).

### Reading CUDA Xid errors in `dmesg`

Every severe GPU fault logs an **Xid code** to the Linux kernel log (`dmesg -T | grep -i NVRM`). Know the two categories immediately—one is your code's bug, the other is dead hardware:

| Xid code | Meaning | Root cause category | Action |
| --- | --- | --- | --- |
| **Xid 31** | GPU memory page fault (MMU fault) | **Software bug** (out-of-bounds kernel index, invalid pointer) | Fix kernel / model code; hardware is usually fine |
| **Xid 48 / 63 / 64 / 95** | Uncorrectable Double-Bit HBM ECC error / row-remapping failure | **Hardware fault** (bad HBM memory bank) | Cordon node, reset GPU (to remap row), or RMA if remapping pool exhausted |
| **Xid 74** | NVLink error | **Hardware / fabric fault** (bad NVLink/NVSwitch lane) | Drain & reboot; replace board if recurring |
| **Xid 79** | GPU has fallen off the PCIe bus | **Severe hardware / power / thermal fault** | Cordon immediately; requires cold reboot or host replacement |

Production clusters run **NVIDIA Node Problem Detector (NPD)** / DCGM health checks to automatically taint and cordon nodes the instant a fatal hardware Xid fires, preventing broken GPUs from poisoning new Pods in a crash loop.

## 3. Debugging NCCL Hangs and Slowdowns

When a distributed job hangs in NCCL or runs 10× slower than expected, enable diagnostic logging and trace dumps:

```bash
export NCCL_DEBUG=INFO
export NCCL_DEBUG_SUBSYS=INIT,NET        # prints exact detected NICs, InfiniBand vs TCP fallback
export TORCH_NCCL_TRACE_BUFFER_SIZE=1048576  # Flight Recorder: dumps last collective seq per rank on timeout
```

Four failure modes account for almost all NCCL incidents:

| Symptom | Root cause | How to confirm & fix |
| --- | --- | --- |
| Hang at `SeqNum=4812` on 31 ranks; Rank 19 stopped at `SeqNum=4811` | **Asymmetric collective call** (one rank took an `if` branch that skipped an `AllReduce`, or crashed on a Python exception before entering) | Inspect PyTorch **Flight Recorder** dump comparing `SeqNum` across ranks; fix divergent control flow |
| Collectives run at ~1–2 GB/s instead of ~50 GB/s | **Silent TCP fallback**: NCCL failed to open InfiniBand/RDMA NICs and fell back to host Ethernet `Socket` | Check `NCCL_DEBUG=INFO` for `NET/Socket` vs. `NET/IB`; set `NCCL_IB_HCA` and verify `/dev/infiniband` mount + `IPC_LOCK` ulimit inside container |
| Works on 1 node, hangs on 2+ nodes immediately at init | **Wrong bootstrap interface or firewall/MTU mismatch** (e.g., picking `docker0` instead of data NIC, or jumbo-frame 9000 MTU dropped mid-path) | Set `NCCL_SOCKET_IFNAME=eth0` (or IB IPoIB iface) and verify matching MTU + open ephemeral ports |
| Intermittent timeout under heavy load | **Network congestion / packet drops** on RoCEv2 or a single throttled GPU straggler | Check NIC pause/drop counters (`ethtool -S`) and per-rank `nsys` / DCGM clocks |

## 4. InfiniBand vs. RoCEv2 Fabric Tuning (PFC and ECN)

GPU collectives (`AllReduce`, `AllToAll`) create extreme **incast bursts**: dozens of GPUs blast 400 Gb/s simultaneously toward the same receiver ports. Unlike TCP, classic RDMA uses simple **Go-Back-N** retransmission—even **0.1% packet loss** collapses RDMA throughput by an order of magnitude.

- **InfiniBand (IB):** Built with hardware credit-based link-level flow control from day one—switches never send a frame unless the next hop advertised buffer credits, making the fabric natively **lossless**.
- **RoCEv2 (RDMA over Converged Ethernet):** Runs RDMA over standard IP/Ethernet switches. To prevent drops without InfiniBand hardware, operators configure **two coupled mechanisms**:
  1. **PFC (Priority Flow Control):** When a switch ingress buffer fills, it sends an Ethernet `PAUSE` frame upstream to stop transmission on that priority class—preventing packet drops.
  2. **ECN (Explicit Congestion Notification) + DCQCN:** Before the buffer reaches the PFC pause threshold, the switch marks ECN bits in packet headers; the receiver sends a CNP (Congestion Notification Packet) back to the sender, which smoothly throttles its sending rate.

If **ECN thresholds are misconfigured** (too high) or absent, switches trigger cascading **PFC pause storms** that freeze unrelated traffic across the fabric (**head-of-line blocking** and even PFC deadlocks). Healthy RoCEv2 clusters tune ECN low enough to throttle senders cleanly so PFC pauses remain near zero.

## 5. Multi-Node GPU Orchestration in Kubernetes

Standard Kubernetes `Deployment`s assume independent single-Pod replicas—an assumption that breaks immediately for multi-node GPU training and multi-node serving (e.g., a 16-GPU `TP=8 × PP=2` replica spanning 2 nodes).

```mermaid
flowchart TB
    KUEUE["Kueue / Volcano (Gang Scheduler: admit all N Pods together or wait)"] --> LWS["LeaderWorkerSet (LWS): manages 1 multi-node replica as an atomic unit"]
    LWS --> LEAD["Leader Pod (Node 1: 8× H100, rank 0)"]
    LWS --> WORK["Worker Pod (Node 2: 8× H100, rank 1)"]
    OP["NVIDIA GPU Operator (DaemonSets: drivers, toolkit, device plugin, DCGM)"] -. "provisions every GPU node" .-> LEAD
    OP -.-> WORK
```

| Kubernetes primitive | Problem it solves for GPU fleets |
| --- | --- |
| **NVIDIA GPU Operator** | Automates installing host GPU drivers, NVIDIA Container Toolkit, Device Plugin (`nvidia.com/gpu`), and DCGM Prometheus exporter across nodes |
| **Gang scheduling (`Kueue` / `Volcano`)** | Prevents **resource deadlock**: if two 8-GPU jobs arrive on a cluster with 8 free GPUs, default K8s can give each job 4 GPUs so **both hang forever** waiting for the other 4. Gang scheduling admits all Pods of a job atomically (`all-or-nothing`) or queues the job |
| **`LeaderWorkerSet` (LWS)** | Groups a multi-node inference replica (e.g., 1 Leader + 1 Worker across 2 nodes) into one atomic scaling and rolling-update unit—if either node fails, LWS restarts the paired group cleanly and HPA scales replicas in whole multi-node groups |

## Further Reading

- [NVIDIA Xid Errors Documentation](https://docs.nvidia.com/deploy/xid-errors/) (complete fault code reference) and [NVIDIA DCGM Documentation](https://docs.nvidia.com/datacenter/dcgm/latest/).
- [NVIDIA NCCL Troubleshooting & Environment Variables](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/troubleshooting.html) and [PyTorch Blog: Flight Recorder for NCCL Watchdog Timeouts](https://pytorch.org/blog/flight-recorder-nccl-timeouts/).
- Dubey et al., ["The Llama 3 Herd of Models"](https://arxiv.org/abs/2407.21783) (§3.3: 16k-GPU failure taxonomy, Xids, silent data corruption, and stragglers).
- [Kubernetes LeaderWorkerSet (LWS)](https://lws.sigs.k8s.io/) and [Kueue Gang Scheduling](https://kueue.sigs.k8s.io/docs/overview/).

## Q&A

<!-- id: ai-ops-nvidia-smi-lie -->
<details>
<summary>Why can <code>nvidia-smi</code> report 100% GPU utilization while a distributed job is completely deadlocked?</summary>

`nvidia-smi` only reports whether any kernel is running, and NCCL polling kernels spin-wait on the GPU during hangs.
</details>

<!-- id: ai-ops-dcgm-tensor p2 -->
<details>
<summary>Which DCGM metric distinguishes real Tensor Core math from spin-wait hangs or memory stalls?</summary>

`DCGM_FI_PROF_PIPE_TENSOR_ACTIVE`, measuring actual Tensor Core pipeline utilization.
</details>

<!-- id: ai-ops-xid-31-vs-79 p2 -->
<details>
<summary>CUDA <code>Xid 31</code> vs. <code>Xid 79</code> in <code>dmesg</code>: which is a software bug vs. severe hardware failure?</summary>

`Xid 31` is a GPU page fault (usually illegal app memory access); `Xid 79` means the GPU fell off PCIe (cordon/reboot).
</details>

<!-- id: ai-ops-xid-ecc p2 -->
<details>
<summary>What causes CUDA <code>Xid 48/63/64/95</code> errors, and what action must cluster automation take?</summary>

Uncorrectable double-bit HBM ECC / row-remapping faults—cordon the node, reset to remap rows, or RMA.
</details>

<!-- id: ai-ops-nccl-tcp-fallback p1 -->
<details>
<summary>A multi-node NCCL job runs at 1 GB/s instead of 50 GB/s. What silent fallback do you check in <code>NCCL_DEBUG=INFO</code>?</summary>

Check for `NET/Socket` (TCP Ethernet fallback) instead of `NET/IB` (InfiniBand/RoCE RDMA).
</details>

<!-- id: ai-ops-flight-recorder p1 -->
<details>
<summary>How does PyTorch's NCCL Flight Recorder pinpoint the culprit rank in a 64-GPU collective hang?</summary>

Dumps each rank's recent collective sequence numbers on timeout, exposing which rank never entered the barrier.
</details>

<!-- id: ai-ops-nccl-ifname p2 -->
<details>
<summary>Why can a 2-node NCCL job hang immediately at init when <code>NCCL_SOCKET_IFNAME</code> is unset?</summary>

NCCL may bind to a non-routable local interface (like `docker0`) instead of the inter-node data NIC.
</details>

<!-- id: ai-ops-rdma-loss p2 -->
<details>
<summary>Why does even 0.1% packet loss severely degrade RDMA collective performance compared to TCP?</summary>

Classic RDMA uses Go-Back-N retransmission over lossless expectations, collapsing throughput on drops.
</details>

<!-- id: ai-ops-ib-vs-roce p1 -->
<details>
<summary>How does InfiniBand guarantee lossless transport compared to RoCEv2 Ethernet?</summary>

InfiniBand uses native hardware credit-based flow control; RoCEv2 relies on tuned ECN/DCQCN plus PFC pause frames.
</details>

<!-- id: ai-ops-pfc-ecn p2 -->
<details>
<summary>In RoCEv2 fabrics, why must ECN throttle senders before PFC pause thresholds trigger?</summary>

Excessive PFC pause frames spread upstream, causing head-of-line blocking, pause storms, or fabric deadlocks.
</details>

<!-- id: ai-ops-gang-scheduling p1 -->
<details>
<summary>What deadlock does Kubernetes gang scheduling (Kueue / Volcano) prevent for multi-GPU jobs?</summary>

Stops two 8-GPU jobs on an 8-GPU cluster from each grabbing 4 GPUs and waiting forever—admits all Pods atomically.
</details>

<!-- id: ai-ops-lws p2 -->
<details>
<summary>Why use Kubernetes <code>LeaderWorkerSet</code> (LWS) instead of a plain <code>Deployment</code> for multi-node LLM serving?</summary>

Deploys, restarts, and autoscales a multi-node TP×PP serving replica as one atomic leader-plus-workers group.
</details>

<!-- id: ai-ops-gpu-operator p2 -->
<details>
<summary>What four components does the NVIDIA GPU Operator automate across Kubernetes GPU nodes?</summary>

GPU drivers, NVIDIA Container Toolkit, Kubernetes Device Plugin (`nvidia.com/gpu`), and DCGM metrics exporter.
</details>

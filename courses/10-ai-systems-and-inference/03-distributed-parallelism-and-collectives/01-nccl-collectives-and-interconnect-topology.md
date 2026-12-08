# NCCL Collectives and Interconnect Topology

Once a model or batch spans more than one GPU, scaling stops being a single-chip problem and becomes a communication problem. Choosing where to put Tensor Parallelism, how to average gigabytes of gradients across hundreds of servers, and why a 400 Gb/s InfiniBand link behaves completely differently from intra-node NVLink all come down to GPU collective algorithms and physical interconnect topology.

## 1. Starting From One Bottleneck: Averaging 14 GB Across 8 GPUs

Suppose 8 GPUs each hold a 14 GB gradient vector for a 7B model, and every GPU needs the element-wise sum of all 8 vectors before taking an optimizer step.

- **Naive parameter server (GPU 0 collects, sums, and broadcasts):** GPU 0 must receive $7 \times 14 = 98\text{ GB}$ and send $7 \times 14 = 98\text{ GB}$—**196 GB through one GPU's link** while the other 7 GPUs sit mostly idle. Time scales linearly as $O(N)$ with cluster size $N$.
- **Ring AllReduce:** Arranges all 8 GPUs in a logical ring so every GPU sends and receives chunks simultaneously. Each GPU transfers only $2 \cdot \frac{7}{8} \cdot 14 = 24.5\text{ GB}$—nearly **$8\times$ less traffic per bottleneck link**, and **total transfer time becomes independent of $N$** as $N$ grows!

## 2. The Core NCCL Collective Primitives

NVIDIA's **NCCL (NVIDIA Collective Communications Library)** provides the six multi-GPU communication primitives underlying PyTorch Distributed, Megatron-LM, and vLLM:

| Collective | Input across $N$ GPUs | Output across $N$ GPUs | Primary AI workload |
| --- | --- | --- | --- |
| **`Broadcast`** | Rank 0 holds $X$ | Every GPU holds $X$ | Initial weight sync |
| **`Reduce`** | Each GPU $i$ holds $X_i$ | Rank 0 holds $\sum_i X_i$ | Metric aggregation |
| **`ReduceScatter`** | Each GPU $i$ holds full vector $X_i$ (split into $N$ chunks) | GPU $i$ holds summed chunk $i$ ($\frac{1}{N}$ of total size) | ZeRO-2/3 & FSDP gradient sharding |
| **`AllGather`** | GPU $i$ holds shard $X^{(i)}$ ($\frac{1}{N}$ size) | Every GPU holds full concatenation $[X^{(0)}, \dots, X^{(N-1)}]$ | ZeRO-3 / FSDP weight reconstruction |
| **`AllReduce`** | Each GPU $i$ holds $X_i$ | Every GPU holds full sum $\sum_i X_i$ | DDP gradients; **TP** (twice per layer) |
| **`AllToAll`** | GPU $i$ holds $N$ distinct slices $X_{i,0..N-1}$ | GPU $j$ receives slice $X_{i,j}$ from every GPU $i$ | **MoE Expert Parallelism** token dispatch/combine |

Notice the fundamental identity:

$$\text{AllReduce} \equiv \text{ReduceScatter} \text{ followed by } \text{AllGather}$$

Every bandwidth-optimal `AllReduce` executes those two exact phases back to back.

## 3. Worked Trace: Ring AllReduce vs. Tree AllReduce

Split a tensor of size $B$ on $N = 4$ GPUs (`G0 → G1 → G2 → G3 → G0`) into 4 equal chunks `c0, c1, c2, c3` (each of size $B/4$).

### Phase 1: `ReduceScatter` ($N - 1 = 3$ steps)
In each step, every GPU sends one chunk clockwise to its right neighbor and **adds** the chunk arriving from its left neighbor:

| Step | `G0` sends → `G1` | `G1` sends → `G2` | `G2` sends → `G3` | `G3` sends → `G0` |
| --- | --- | --- | --- | --- |
| 1 | `c0` | `c1` | `c2` | `c3` |
| 2 | `c3` (sum of G3+G0) | `c0` (G0+G1) | `c1` (G1+G2) | `c2` (G2+G3) |
| 3 | `c2` (G2+G3+G0) | `c3` (G3+G0+G1) | `c0` (G0+G1+G2) | `c1` (G1+G2+G3) |

After 3 steps, each GPU owns **one completely summed chunk** (`G0` has final `c1`, `G1` has final `c2`, `G2` has final `c3`, `G3` has final `c0`). Each GPU sent $(N - 1) \cdot \frac{B}{N}$ bytes.

### Phase 2: `AllGather` ($N - 1 = 3$ steps)
In the next 3 steps, each GPU forwards its completed chunk clockwise around the ring (overwriting, no addition) until every GPU holds all 4 final chunks. Each GPU sends another $(N - 1) \cdot \frac{B}{N}$ bytes.

- **Total bytes transferred per GPU:**
  $$\text{Volume per GPU} = 2 \cdot \frac{N - 1}{N} \cdot B$$
- **Bandwidth optimality:** Every GPU's send and receive links run at 100% simultaneously, and the per-GPU traffic approaches $2B$ regardless of how many GPUs $N$ join the ring.
- **The catch — hop latency:** Ring AllReduce takes $2(N - 1) = O(N)$ sequential pipeline steps. Across 512 GPUs on a tiny 32 KB decode tensor, hop latency dominates bandwidth.

**Double-Binary Tree AllReduce** reduces up a binary tree to the root and broadcasts back down in **$2 \log_2 N = O(\log N)$ latency hops** (using two complementary trees so leaves and internal nodes both stay busy):

| Algorithm | Bytes per GPU | Latency steps | Wins when |
| --- | --- | --- | --- |
| **Ring AllReduce** | $2\frac{N-1}{N} B$ (bandwidth-optimal) | $O(N)$ | Large tensors (training gradients, prefill) where bandwidth dominates |
| **Tree AllReduce** | Slightly higher overhead at large $B$ | $O(\log N)$ | Small tensors (LLM decode per-layer TP sync) and large $N$ where hop latency dominates |

NCCL automatically selects between Ring, Tree, and NVLink Switch (`NVLS` in-network reduction) at runtime based on message size and GPU count.

## 4. Physical Interconnect Hierarchy and GPUDirect RDMA

Not all GPU links are equal—crossing a server boundary drops bandwidth by roughly **$10\times$**:

```mermaid
flowchart TB
    subgraph Node1["Node 1 (8× H100 GPUs)"]
        G0["GPU 0"] <-->|"NVLink + NVSwitch: ~450 GB/s uni (~900 GB/s bi)"| G1["GPU 1..7"]
        G0 <-->|"PCIe Gen5 x16: ~64 GB/s"| CPU1["Host CPU / DRAM"]
        G0 <-->|"GPUDirect RDMA (bypasses CPU/DRAM)"| NIC1["8× 400 Gb/s IB / RoCE NICs (~50 GB/s each)"]
    end
    NIC1 <-->|"Fat-tree / Rail-optimized InfiniBand fabric"| NIC2["Node 2 NICs"]
    subgraph Node2["Node 2 (8× H100 GPUs)"]
        NIC2 <--> G8["GPU 8..15"]
    end
```

| Interconnect | Typical bandwidth (unidirectional) | Scope | Parallelism matched to it |
| --- | --- | --- | --- |
| **NVLink / NVSwitch** (H100) | $\sim 450\text{ GB/s}$ ($\sim 900\text{ GB/s}$ bidirectional) | Intra-node (8 GPUs; 72 in NVL72 rack) | **Tensor Parallelism (TP)** (critical-path per-layer `AllReduce`) |
| **PCIe Gen4 / Gen5 x16** | $\sim 32\text{ GB/s}$ / $\sim 64\text{ GB/s}$ | GPU ↔ host CPU / NVMe | Weight staging, cold KV offloading (never put TP across PCIe!) |
| **InfiniBand / RoCE RDMA** | $\sim 50\text{ GB/s}$ per 400 Gb/s NIC | Inter-node across cluster | **Data / FSDP**, **Pipeline Parallelism**, **Expert Parallelism** |

**GPUDirect RDMA** allows a network interface card (NIC) to DMA packets directly out of one server's GPU HBM into another server's GPU HBM—completely bypassing both servers' host CPUs, OS kernels, and host DRAM bounce buffers.

## 5. Hiding Communication: Gradient Bucketing and Overlap

Even on fast interconnects, waiting for the entire backward pass to finish before starting `AllReduce` leaves the network idle during compute and the GPUs idle during communication.

Because backpropagation computes gradients layer by layer from layer $L$ down to layer $1$, **PyTorch DDP and FSDP overlap communication with compute** on a dedicated NCCL CUDA stream:

1. Group adjacent layers' gradients into fixed-size **buckets** (e.g., 25 MB) so you launch a handful of bandwidth-efficient `AllReduce`s instead of thousands of tiny latency-bound ones.
2. The instant bucket $k$ (layers 76–80) finishes its backward pass, launch its asynchronous `AllReduce` on the NCCL stream **while the GPU immediately starts backward compute on bucket $k - 1$ (layers 71–75)**.

When communication time fits underneath backward compute time, scaling across dozens or hundreds of nodes becomes nearly linear.

## Further Reading

- *Programming Massively Parallel Processors*, 4th edition, [local](../../../resources/books/pmpp.pdf): §20.5–20.7 (overlapping computation and communication, collective communication, CUDA-aware MPI).
- Google DeepMind, [*How to Scale Your Model*](https://jax-ml.github.io/scaling-book/) (collectives cost model: Ring/Tree AllReduce, ReduceScatter, AllGather, AllToAll).
- [NVIDIA NCCL User Guide: Collective Operations](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/usage/collectives.html).
- Patarasuk & Yuan, *Bandwidth Optimal All-reduce Algorithms for Clusters of Workstations* (2009) (Ring AllReduce proof).
- [NVIDIA GPUDirect RDMA Overview](https://docs.nvidia.com/cuda/gpudirect-rdma/).

## Q&A

<!-- id: ai-comm-allreduce-decomp -->
<details>
<summary>Which two simpler collectives compose a bandwidth-optimal <code>AllReduce</code>?</summary>

`ReduceScatter` (every GPU ends with one summed shard) followed by `AllGather` (reconstructing the full sum).
</details>

<!-- id: ai-comm-reducescatter-allgather -->
<details>
<summary><code>ReduceScatter</code> vs. <code>AllGather</code>: how does each change tensor size per GPU across <code>N</code> GPUs?</summary>

`ReduceScatter` sums and shards a full tensor into `1/N` per GPU; `AllGather` concatenates `1/N` shards into the full tensor.
</details>

<!-- id: ai-comm-param-server-wall p1 -->
<details>
<summary>Why does a naive single-rank parameter server fail to scale gradient averaging across <code>N</code> GPUs?</summary>

Funneling `(N − 1)` incoming and outgoing copies through one GPU's link makes communication time grow as `O(N)`.
</details>

<!-- id: ai-comm-gpudirect-rdma -->
<details>
<summary>What copies does GPUDirect RDMA eliminate during inter-node GPU communication?</summary>

Host CPU and host DRAM bounce copies—NICs DMA directly between remote GPUs' HBM.
</details>

<!-- id: ai-comm-tp-nvlink -->
<details>
<summary>Why must Tensor Parallelism stay inside an NVLink domain instead of crossing InfiniBand or PCIe?</summary>

TP runs two blocking `AllReduce`s per layer on the critical path; NVLink (~900 GB/s bi) is ~10× faster than RDMA.
</details>

<!-- id: ai-comm-bucket-overlap p1 -->
<details>
<summary>How does gradient bucketing overlap communication with compute in distributed training?</summary>

Groups finished backward layers into ~25 MB buckets and launches async `AllReduce` on a separate NCCL stream during earlier layers' backward.
</details>

<!-- id: ai-comm-why-bucket p1 -->
<details>
<summary>Why bucket gradients into ~25 MB chunks instead of launching one <code>AllReduce</code> per parameter tensor?</summary>

Amortizes per-call launch latency and keeps NIC/NVLink bandwidth saturated with large transfers.
</details>

<!-- id: ai-comm-nvls p2 -->
<details>
<summary>How does NVLink Switch (<code>NVLS</code> / SHARP) speed up intra-node reductions beyond Ring/Tree?</summary>

Performs hardware in-network reductions directly inside the NVSwitch fabric, halving traffic per GPU.
</details>

<!-- id: ai-comm-alltoall-def -->
<details>
<summary>What data movement does the <code>AllToAll</code> collective perform?</summary>

Every GPU sends a distinct personalized slice to every other GPU (used for MoE token dispatch and combine).
</details>

<!-- id: ai-comm-interconnect-gap p1 -->
<details>
<summary>Roughly how much faster is H100 intra-node NVLink (~900 GB/s bi) than one 400 Gb/s InfiniBand NIC (~50 GB/s uni)?</summary>

About an order of magnitude (~9× unidirectional, ~18× bidirectional), dictating intra-node vs. inter-node parallelism boundaries.
</details>

<!-- id: ds-llm-nccl-collectives p1 -->
<details>
<summary>Which NCCL collective dominates Tensor Parallelism vs. MoE Expert Parallelism?</summary>

`AllReduce` (twice per layer) for Tensor Parallelism; `AllToAll` token dispatch/combine for Expert Parallelism.
</details>

<!-- id: ds-llm-ring-vs-tree p1 -->
<details>
<summary>Ring AllReduce vs. Tree AllReduce: which wins for small decode tensors?</summary>

Tree AllReduce wins via `O(log N)` latency hops instead of Ring's `O(N)` hops.
</details>

<!-- id: ds-llm-ring-bandwidth p1 -->
<details>
<summary>How many bytes per GPU does bandwidth-optimal Ring AllReduce transfer for a tensor of size B across N GPUs?</summary>

`2 * (N - 1)/N * B` bytes per GPU.
</details>

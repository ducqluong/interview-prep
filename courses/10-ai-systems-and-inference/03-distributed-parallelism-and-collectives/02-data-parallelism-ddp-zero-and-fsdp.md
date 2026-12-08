# Data Parallelism: DDP, ZeRO, and FSDP

A 7B model needs `112 GB` of static training state before storing a single activation; a 70B model needs `1.12 TB`. Replicating the full model on every GPU fails immediately on an 80 GB card, so production training shards optimizer state, gradients, and parameters across data-parallel ranks while keeping the simple data-parallel execution model.

## 1. The Memory Wall: Fitting a 7B Model on 8× 80 GB GPUs

Mixed-precision BF16 training with FP32 AdamW consumes **16 bytes per parameter** of static state:

| Component | Precision | Bytes / param | 7B model ($\Psi = 7 \times 10^9$) | 70B model ($\Psi = 7 \times 10^{10}$) |
| --- | --- | --- | --- | --- |
| Model weights | BF16 | `2 B` | `14 GB` | `140 GB` |
| Gradients | BF16 | `2 B` | `14 GB` | `140 GB` |
| FP32 master weights | FP32 | `4 B` | `28 GB` | `280 GB` |
| AdamW first & second moments ($m, v$) | FP32 | `8 B` | `56 GB` | `560 GB` |
| **Total static state** | | **`16 B`** | **`112 GB`** | **`1,120 GB`** |

Plain **Distributed Data Parallelism (DDP)** copies all `112 GB` onto each of the 8 GPUs and splits only the input batch. Every GPU overflows `80 GB` HBM before forward step 1 even begins—yet the cluster holds `8 × 80 GB = 640 GB` of aggregate HBM, more than $5\times$ the model's total state.

## 2. How DDP Runs and Communicates

When a model *does* fit on one GPU (e.g., 1B parameters = `16 GB` static state), DDP replicates all weights, gradients, and optimizer states across $N$ GPUs and slices global batch $B$ into microbatches of $B / N$ per GPU:

1. Each rank runs forward and backward independently on its local slice, producing local gradients $g_r$ of size $\Psi$ parameters ($2\Psi$ bytes in BF16).
2. Ranks run an **`AllReduce` (average)** over gradients so every GPU ends with identical averaged gradients $\bar{g} = \frac{1}{N}\sum_r g_r$.
3. Every rank executes the exact same AdamW step locally, keeping weights synchronized.

In a bandwidth-optimal Ring `AllReduce`, each GPU transmits and receives $\frac{2(N - 1)}{N} \cdot (2\Psi\text{ B}) \approx 4\Psi\text{ B}$ (commonly written in parameter units as **$2\Psi$**—one $\Psi$ during `ReduceScatter` plus one $\Psi$ during `AllGather`).

To hide that communication, PyTorch DDP groups gradients into contiguous **buckets** (default ~25 MB) in reverse layer order. As soon as layer $L$'s backward finishes filling a bucket, NCCL launches `AllReduce` on a separate CUDA stream while layers $L - 1, L - 2, \dots$ keep computing backward—overlapping communication with backward compute until only the earliest layer's bucket remains exposed.

## 3. ZeRO Stages 1, 2, and 3: Eliminating Redundant Copies

Notice the waste in DDP: every GPU stores all `12 B/param` of optimizer state and computes identical updates on all $\Psi$ parameters. **ZeRO (Zero Redundancy Optimizer)** partitions static state across the $N$ data-parallel ranks in three cumulative stages, replacing `AllReduce` with its two half-collectives (`ReduceScatter` and `AllGather`):

| Strategy | Sharded across $N$ GPUs | Static bytes/param formula | Per GPU on 7B ($N = 8$) | Per GPU on 70B ($N = 64$) | Comm volume (param units) |
| --- | --- | --- | --- | --- | --- |
| **DDP** | Nothing | `16` | `112.0 GB` (OOM) | `1,120.0 GB` (OOM) | $2\Psi$ (`AllReduce` grads) |
| **ZeRO-1** | Optimizer + master weights (`12 B`) | $4 + \frac{12}{N}$ | `38.5 GB` | `293.1 GB` (OOM) | $2\Psi$ (`ReduceScatter` grads + `AllGather` updated weights) |
| **ZeRO-2** | + Gradients (`2 B`) | $2 + \frac{14}{N}$ | `26.3 GB` | `155.3 GB` (OOM) | $2\Psi$ (`ReduceScatter` grads + `AllGather` updated weights) |
| **ZeRO-3 / FSDP** | + BF16 Parameters (`2 B`) | $\frac{16}{N}$ | **`14.0 GB`** | **`17.5 GB`** | $3\Psi$ (adds forward `AllGather` of weights; $1.5\times$ DDP) |

### Why ZeRO-1 and ZeRO-2 cost zero extra communication over DDP

A Ring `AllReduce` is already implemented as **`ReduceScatter` ($\Psi$) followed by `AllGather` ($\Psi$)**. ZeRO-1 and ZeRO-2 simply put the AdamW optimizer step *between* the two halves:

| Phase | DDP | ZeRO-2 |
| --- | --- | --- |
| Backward | `ReduceScatter` ($\Psi$) + `AllGather` ($\Psi$) of grads | `ReduceScatter` ($\Psi$) of grads only; free non-owned grad shards immediately |
| Optimizer step | Every rank updates all $\Psi$ params | Each rank updates only its $1/N$ owned shard |
| Weight sync | None (already identical) | `AllGather` ($\Psi$) of updated BF16 params |
| **Total volume** | **$2\Psi$** | **$2\Psi$** |

ZeRO-2 slashes 7B static memory from `112 GB` down to `26.3 GB` at the exact same network traffic as DDP. Only when parameters themselves no longer fit (like 70B on 80 GB GPUs) do you pay the extra $1\Psi$ for ZeRO-3 / FSDP.

## 4. PyTorch FSDP: Layer-by-Layer Execution and Prefetching

**PyTorch FSDP (Fully Sharded Data Parallel)** implements ZeRO-3 at the module/layer granularity (typically one Transformer decoder block = one FSDP unit). A 70B model has 80 layers, so each layer holds $\approx 875\text{ M}$ parameters (`1.75 GB` in BF16). Across $N = 64$ GPUs, each GPU permanently stores only `17.5 GB` of static state (`1.75 GB / 64 = 27.3 MB` of BF16 weights per layer).

Trace how GPU 0 executes layer $i$ without ever materializing the full 70B model in HBM:

```mermaid
sequenceDiagram
    participant C as Compute Stream (GPU 0)
    participant N as NCCL Comm Stream (GPU 0)
    Note over C,N: Forward pass
    N->>N: AllGather layer i weights (1.75 GB) while layer i-1 computes
    C->>C: Forward layer i using full 1.75 GB weights
    C->>C: Free unsharded layer i weights (keep 27.3 MB shard)
    Note over C,N: Backward pass
    N->>N: AllGather layer i weights again (1.75 GB)
    C->>C: Backward layer i → full 1.75 GB grads
    C->>C: Free unsharded layer i weights
    N->>N: ReduceScatter layer i grads → keep 27.3 MB grad shard
    C->>C: Optimizer updates local 1/64 shard in place
```

Trace the communication tally across one full step:
1. **Forward `AllGather`:** $+\Psi$ (reconstructs each layer's weights just before forward, then frees them).
2. **Backward `AllGather`:** $+\Psi$ (weights were freed after forward to save HBM, so backward must gather them again to compute $dL/dX = G \cdot W^T$).
3. **Backward `ReduceScatter`:** $+\Psi$ (averages gradients across ranks and keeps only each rank's $1/N$ shard, freeing the other $(N-1)/N$).

Total traffic is **$3\Psi$** ($6\Psi$ bytes in BF16), or $1.5\times$ DDP. **Why FSDP stays fast:** prefetching layer $i + 1$'s `AllGather` while layer $i$ executes hides the communication behind compute whenever:

$$\text{Layer compute time} \ge \text{Layer AllGather time}$$

Check that crossover on 70B across 8× H100s on intra-node NVLink (`450 GB/s` unidirectional per GPU): gathering one `1.75 GB` layer takes $\frac{1.75\text{ GB}}{450\text{ GB/s}} \approx \mathbf{3.9\text{ ms}}$. A microbatch of `4,096` tokens runs $2 \times 875\text{ M} \times 4{,}096 \approx 7.17\text{ TFLOPs}$ forward per layer—at `500 TFLOP/s` effective H100 compute, that takes **14.3 ms**, easily hiding the `3.9 ms` `AllGather`. Shrink the microbatch to `512` tokens (`1.8 ms` compute) or push FSDP across a slow `25 GB/s` Ethernet link (`70 ms` `AllGather`), and the GPUs stall communication-bound.

### Peak memory during FSDP and `reshard_after_forward`

Even with FSDP, peak HBM holds:
- Permanent sharded state ($16\Psi / N$).
- **Two** unsharded layers' BF16 weights simultaneously (the currently executing layer plus the prefetched next layer: $2 \times 1.75\text{ GB} = 3.5\text{ GB}$).
- **All saved activations** for the local microbatch—FSDP shards *static* state, **not** activations! If activations blow up on long sequences, FSDP alone cannot prevent OOM without activation checkpointing or tensor/context parallelism.

When a model already fits with room to spare (`reshard_after_forward=False`, equivalent to **ZeRO-2**), keeping weights unsharded until backward eliminates the second `AllGather` and drops communication back from $3\Psi$ to $2\Psi$.

## 5. Hybrid Sharded Data Parallel (HSDP) Across Nodes

Scaling pure FSDP across 1,024 GPUs (128 nodes) pushes every layer's `AllGather` and `ReduceScatter` across inter-node InfiniBand/RoCE (`~50 GB/s`, $9\times$ slower than NVLink) and shrinks per-rank shards so small that collective latency dominates.

**HSDP (Hybrid Sharded Data Parallel)** exploits the two-level cluster topology:
- **Intra-node (8 GPUs over NVLink):** Run **FSDP (ZeRO-3)**, keeping the high-frequency $3\Psi$ per-layer `AllGather`/`ReduceScatter` entirely inside the `900 GB/s` NVLink domain.
- **Inter-node (128 nodes over InfiniBand):** Run **DDP** (`AllReduce` gradients across corresponding ranks in different nodes, once per step, overlapped with backward).

On a 7B or 13B model, HSDP gets an $8\times$ static memory cut inside each node without paying cross-node `AllGather` stalls on every forward and backward layer.

## Further Reading

- Rajbhandari et al., ["ZeRO: Memory Optimizations Toward Training Trillion Parameter Models"](https://arxiv.org/abs/1910.02054) (SC 2020).
- Hugging Face, [*The Ultra-Scale Playbook*](https://huggingface.co/spaces/nanotron/ultrascale-playbook) (Data Parallelism, ZeRO-1/2/3, FSDP, and overlap math).
- Zhao et al., ["PyTorch FSDP: Experiences on Scaling Fully Sharded Data Parallel"](https://arxiv.org/abs/2304.11277) (VLDB 2023).

## Q&A

<!-- id: ai-par-zero-stages -->
<details>
<summary>What state does each ZeRO stage (1, 2, 3 / FSDP) shard across data-parallel GPUs?</summary>

ZeRO-1: optimizer states; ZeRO-2: + gradients; ZeRO-3 (FSDP): + model parameters.
</details>

<!-- id: ai-par-fsdp-comm -->
<details>
<summary>How does ZeRO-3 / FSDP's total communication volume compare to standard DDP?</summary>

`3Ψ` vs. DDP's `2Ψ` (1.5×), due to on-demand `AllGather` of sharded weights in forward and backward.
</details>

<!-- id: ai-par-fsdp-layer-flow -->
<details>
<summary>How does FSDP execute layer <code>i</code> without holding full model parameters in HBM?</summary>

Prefetches and `AllGather`s layer `i`'s weights just before compute, then immediately frees the unsharded copy afterward.
</details>

<!-- id: ai-par-zero2-same-comm -->
<details>
<summary>Why do ZeRO-1 and ZeRO-2 have the exact same <code>2Ψ</code> communication volume as plain DDP?</summary>

They split Ring `AllReduce` into `ReduceScatter` (grads) + local optimizer step + `AllGather` (updated weights).
</details>

<!-- id: ai-par-zero-mem-formula p1 -->
<details>
<summary>Static bytes per parameter per GPU for mixed-precision AdamW under DDP vs. ZeRO-1, ZeRO-2, and FSDP across <code>N</code> GPUs?</summary>

DDP: `16`; ZeRO-1: `4 + 12/N`; ZeRO-2: `2 + 14/N`; FSDP: `16/N`.
</details>

<!-- id: ai-par-fsdp-bwd-allgather p1 -->
<details>
<summary>Why must FSDP run a second <code>AllGather</code> of layer weights during the backward pass?</summary>

Unsharded weights were freed immediately after forward to save HBM, and backward needs them to compute input gradients.
</details>

<!-- id: ai-par-fsdp-no-act-shard -->
<details>
<summary>Does FSDP (ZeRO-3) shard per-microbatch forward activations across GPUs?</summary>

No—FSDP only shards static state; each rank still stores full activations for its local microbatch.
</details>

<!-- id: ai-par-fsdp-prefetch-condition p1 -->
<details>
<summary>When does FSDP prefetching fail to hide <code>AllGather</code> latency?</summary>

When microbatch compute per layer is shorter than one layer's `AllGather` time (small batches or slow interconnects).
</details>

<!-- id: ai-par-hsdp p1 -->
<details>
<summary>How does Hybrid Sharded Data Parallel (HSDP) map FSDP and DDP onto a multi-node GPU cluster?</summary>

Shards with FSDP inside each 8-GPU NVLink node and replicates with DDP across InfiniBand nodes.
</details>

<!-- id: ai-par-ddp-bucketing p1 -->
<details>
<summary>Why does PyTorch DDP group gradients into ~25 MB buckets in reverse layer order?</summary>

Launches NCCL `AllReduce` on finished late-layer gradients while earlier layers still compute backward, overlapping communication.
</details>

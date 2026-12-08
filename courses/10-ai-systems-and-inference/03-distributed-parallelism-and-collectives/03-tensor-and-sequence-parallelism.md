# Tensor Parallelism and Sequence Parallelism

FSDP shards parameters *between* layers, but while layer $i$ executes, its full weight matrices and activations sit on a single GPU. When a single layer's matrices exceed one GPU's HBM—or when single-request inference latency demands combining the HBM bandwidth of 8 GPUs on one token—**Tensor Parallelism (TP)** slices individual matrices inside every layer, and **Sequence Parallelism (SP)** finishes the job by sharding the remaining LayerNorm and Dropout activations at zero extra communication cost.

## 1. The Intra-Layer Wall: Splitting One Matrix Multiply

Take a single Transformer MLP block from a 70B model ($d = 8{,}192$, intermediate width $d_{\text{ff}} = 28{,}672$) computing $Y = \sigma(X A) B$ where $X \in \mathbb{R}^{(B \cdot S) \times d}$, $A \in \mathbb{R}^{d \times d_{\text{ff}}}$, and $B \in \mathbb{R}^{d_{\text{ff}} \times d}$.

If you split $A$ naively across rows, GPU 0 and GPU 1 each compute only a partial sum of $X A$ and must run an `AllReduce` *before* applying the non-linear activation $\sigma$ (since $\sigma(U_1 + U_2) \ne \sigma(U_1) + \sigma(U_2)$). That wastes a full blocking collective inside every MLP.

**Megatron-LM Tensor Parallelism** exploits block matrix multiplication so the non-linearity runs locally with zero sync:

1. **Column-parallel first matmul ($A = [A_1 \mid A_2]$):** Each GPU holds $d \times (d_{\text{ff}} / T)$ columns of $A$. Given replicated input $X$, GPU $r$ computes its own disjoint columns $Z_r = \sigma(X A_r)$ locally—no communication needed because $\sigma$ is element-wise!
2. **Row-parallel second matmul ($B = [B_1 ; B_2]$):** Each GPU holds the matching $(d_{\text{ff}} / T) \times d$ rows of $B$. GPU $r$ multiplies $Y_r = Z_r B_r \in \mathbb{R}^{(B \cdot S) \times d}$.
3. **One `AllReduce` (Sum):** Because $Z B = [Z_1 \mid Z_2] \begin{bmatrix} B_1 \\ B_2 \end{bmatrix} = Z_1 B_1 + Z_2 B_2$, summing $Y = \sum_r Y_r$ via a single `AllReduce` produces the exact output $Y$ on every GPU.

```mermaid
flowchart LR
    X["X: (B·S, 8192) replicated"] --> M1["GPU 0: Z1 = σ(X · A1)<br/>A1: (8192, 14336)"]
    X --> M2["GPU 1: Z2 = σ(X · A2)<br/>A2: (8192, 14336)"]
    M1 --> R1["GPU 0: Y1 = Z1 · B1<br/>B1: (14336, 8192)"]
    M2 --> R2["GPU 1: Y2 = Z2 · B2<br/>B2: (14336, 8192)"]
    R1 --> AR["AllReduce (Sum) over NVLink<br/>(B·S, 8192)"]
    R2 --> AR
    AR --> Y["Y: (B·S, 8192) replicated"]
```

For SwiGLU MLPs ($\text{SiLU}(X W_{\text{gate}}) \odot (X W_{\text{up}})) W_{\text{down}}$, both $W_{\text{gate}}$ and $W_{\text{up}}$ are split **column-wise**, the element-wise product runs locally, $W_{\text{down}}$ is split **row-wise**, and the same single `AllReduce` finishes the block.

## 2. Attention Head Sharding and the GQA Constraint

Multi-Head Attention maps cleanly onto the exact same column-then-row pattern because attention heads are independent:

- **Column-parallel $W_Q, W_K, W_V$:** Partition the $H_q$ query heads and $H_{kv}$ key/value heads evenly across the $T$ GPUs. Each GPU computes scaled dot-product attention $\text{softmax}(Q_r K_r^T / \sqrt{d_h}) V_r$ strictly on its own local heads with **zero communication**.
- **Row-parallel $W_O$:** Each GPU multiplies its local head outputs by its slice of $W_O$, followed by **one `AllReduce` (Sum)** to assemble the residual update.

Total synchronization per Transformer layer: **2 `AllReduce`s in forward** (one after attention, one after MLP) and **2 `AllReduce`s in backward** (the conjugate backward of replicated input `f` is `AllReduce`, and the backward of `AllReduce` `g` is identity).

### The GQA ceiling (`TP <= H_kv`)

Llama-3 70B uses Grouped-Query Attention with $H_q = 64$ query heads and $H_{kv} = 8$ KV heads:

| Tensor Parallel degree $T$ | Query heads / GPU | KV heads / GPU | What happens |
| --- | --- | --- | --- |
| $T = 4$ | `16` | `2` | Clean even shard; KV cache shrinks $4\times$ per GPU |
| $T = 8$ | `8` | `1` | Clean even shard; KV cache shrinks $8\times$ per GPU |
| $T = 16$ | `4` | **`1` (replicated!)** | Cannot split 8 KV heads across 16 GPUs—every KV head must be **duplicated** on 2 GPUs, wasting $2\times$ KV HBM |

This is why modern GQA models almost always pick $H_{kv}$ as a multiple of `8` (matching an 8-GPU NVLink node) and avoid pushing TP past $H_{kv}$.

## 3. Exact Communication Math: Why TP Requires NVLink

Unlike DDP/FSDP—where gradient communication overlaps with backward compute—TP's `AllReduce` sits **directly on the critical path** before LayerNorm and the next sub-layer can start. Compute the exact cost for one Transformer layer of 70B ($d = 8{,}192$, BF16 = `2 B`, $T = 8$ GPUs, $B \cdot S = 4{,}096$ tokens):

- **Activation tensor size per `AllReduce`:** $4{,}096 \times 8{,}192 \times 2\text{ B} = \mathbf{67.1\text{ MB}}$.
- **Ring `AllReduce` traffic per GPU (2 per layer forward):**
  $$2 \times \frac{2(T - 1)}{T} \times 67.1\text{ MB} = 2 \times 1.75 \times 67.1\text{ MB} \approx \mathbf{235\text{ MB / layer}}$$
- **Forward compute per GPU per layer:** $\frac{2 \times 875\text{ M} \times 4{,}096}{8} \approx 0.90\text{ TFLOPs}$. At `500 TFLOP/s` effective H100 compute, layer compute takes **1.8 ms**.

Compare that `1.8 ms` of compute against `235 MB` of blocking communication across interconnects:

| Interconnect | Effective unidirectional BW / GPU | `AllReduce` time / layer | Fraction of step spent stalled on TP |
| --- | --- | --- | --- |
| **H100 NVLink / NVSwitch** | `~400 GB/s` | **`0.59 ms`** | `~25%` (manageable; further cut with fused kernels) |
| **400 Gb/s InfiniBand RDMA** | `~45 GB/s` | **`5.2 ms`** | `~74%` (GPUs idle 3/4 of the time) |
| **100 Gb/s Ethernet** | `~11 GB/s` | **`21.4 ms`** | `~92%` (catastrophic collapse) |

This arithmetic sets the iron rule of cluster placement: **keep TP strictly inside a single NVLink node ($T \le 8$)**, or inside an NVL72 rack domain where NVSwitch spans 72 GPUs.

## 4. Sequence Parallelism: Sharding the Leftover Activations for Free

Even with `TP = 8`, look at what stays **replicated** across all 8 GPUs in classic Megatron-LM: the inputs and outputs of LayerNorm, Dropout, and residual adds—roughly $10 \cdot B \cdot S \cdot d$ bytes per layer of activations (often **30–40% of total activation memory**).

**Sequence Parallelism (SP)** removes that duplication without adding a single byte of communication. Recall that `AllReduce` equals `ReduceScatter` followed by `AllGather`:

```mermaid
flowchart LR
    subgraph TP["Plain TP: LayerNorm replicated"]
        direction LR
        A1["Row-parallel output<br/>(B, S, d) partial"] --> AR1["AllReduce (2·(T-1)/T)"] --> LN1["LayerNorm on full S<br/>(duplicated ×T)"] --> C1["Col-parallel input<br/>(B, S, d)"]
    end
    subgraph SP["TP + Sequence Parallelism: LayerNorm sharded"]
        direction LR
        A2["Row-parallel output<br/>(B, S, d) partial"] --> RS["ReduceScatter along S<br/>(1·(T-1)/T)"] --> LN2["LayerNorm on S/T<br/>(1/T activation RAM!)"] --> AG["AllGather along S<br/>(1·(T-1)/T)"] --> C2["Col-parallel input<br/>(B, S, d)"]
    end
```

Because LayerNorm and Dropout operate independently on each token, splitting the sequence dimension $S$ into $S / T$ chunks lets every GPU normalize only its $1/T$ tokens:
- **Communication volume:** `ReduceScatter` ($\frac{T-1}{T} M$) + `AllGather` ($\frac{T-1}{T} M$) = $\frac{2(T-1)}{T} M$ — **mathematically identical to one `AllReduce`**!
- **Activation memory:** Every LayerNorm/Dropout/residual activation shrinks by **$T\times$**.
- **Bonus:** `AllGather` can overlap directly with the start of the column-parallel GEMM, and `ReduceScatter` with the end of the row-parallel GEMM.

## 5. Tensor Parallelism vs. Data Parallelism in Inference

During **decode inference**, batch sizes are small ($B = 1\dots 64$) so `AllReduce` payloads are tiny (`B × 8192 × 2 B = 16 KB`–`1 MB`, **latency-bound**, using Tree `AllReduce` in ~10–20 µs per call rather than bandwidth-bound Ring).

Compare serving a 70B FP16 model (`140 GB` weights) on an 8× H100 node with `TP = 8` vs. `2 × TP = 4` (Data Parallel = 2 replicas):

| Configuration | Aggregate HBM BW per request | Single-user decode floor | `AllReduce` overhead (160 calls / token) | Failure blast radius | Best for |
| --- | --- | --- | --- | --- | --- |
| **`TP = 8` (1 replica)** | $8 \times 3.35 = 26.8\text{ TB/s}$ | `~5.2 ms` (+ ~2.5 ms comm ≈ `7.7 ms`) | 160 NVLink syncs/token | **1 dead GPU halts all 8** | Minimum single-user TPOT |
| **`DP = 2 × TP = 4`** | $4 \times 3.35 = 13.4\text{ TB/s}$ | `~10.4 ms` (+ ~1.5 ms comm ≈ `12 ms`) | Smaller 4-GPU syncs, zero cross-replica comm | **1 dead GPU loses half** | Higher cluster tokens/sec per GPU |

In general, **use the smallest TP degree that fits the model + KV cache and meets your TPOT SLO**, then scale horizontally with independent Data Parallel replicas for maximum throughput and fault isolation.

## Further Reading

- Shoeybi et al., ["Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism"](https://arxiv.org/abs/1909.08053).
- Korthikanti et al., ["Reducing Activation Recomputation in Large Transformer Models"](https://arxiv.org/abs/2205.05198) (Sequence Parallelism + selective checkpointing).
- Hugging Face, [*The Ultra-Scale Playbook*](https://huggingface.co/spaces/nanotron/ultrascale-playbook) (Tensor Parallelism and Sequence Parallelism).

## Q&A

<!-- id: ai-par-megatron-col-row -->
<details>
<summary>In Megatron-LM Tensor Parallelism, why pair a column-parallel first matmul with a row-parallel second matmul?</summary>

Eliminates intermediate sync between the two matmuls, requiring just one `AllReduce` per MLP or attention block.
</details>

<!-- id: ds-llm-tp-vs-dp -->
<details>
<summary>Tensor Parallelism (TP) vs. Data Parallelism (DP): interconnect and failure blast radius?</summary>

TP needs NVLink and one dead GPU halts the replica; DP runs independently with isolated failures.
</details>

<!-- id: ai-par-tp-allreduce-count -->
<details>
<summary>How many blocking <code>AllReduce</code> collectives per Transformer layer does Megatron-LM TP execute in forward and backward?</summary>

Two in forward (after attention and after MLP) and two in backward—four per layer total.
</details>

<!-- id: ai-par-tp-attn-shard -->
<details>
<summary>How does Tensor Parallelism shard Multi-Head Attention across GPUs without communicating inside softmax?</summary>

Shards `W_Q`, `W_K`, `W_V` column-wise by whole heads so attention runs locally, then shards `W_O` row-wise + one `AllReduce`.
</details>

<!-- id: ai-par-tp-gqa-limit p1 -->
<details>
<summary>What happens when Tensor Parallel degree <code>TP</code> exceeds a GQA model's KV head count <code>H_kv</code>?</summary>

KV heads cannot be split further and must be replicated across GPUs, wasting KV-cache HBM.
</details>

<!-- id: ai-par-tp-nvlink-math p1 -->
<details>
<summary>Why does running Tensor Parallelism across 400 Gb/s InfiniBand or Ethernet collapse training utilization?</summary>

Blocking per-layer `AllReduce` sits on the critical path, taking several times longer than the layer's ~1–2 ms compute.
</details>

<!-- id: ai-par-sp-mechanism p1 -->
<details>
<summary>How does Sequence Parallelism cut LayerNorm and Dropout activation memory by <code>T×</code> at zero extra communication volume?</summary>

Replaces TP's `AllReduce` with `ReduceScatter` before LayerNorm (sharding sequence `S/T`) and `AllGather` afterward—identical `2(T−1)/T` traffic.
</details>

<!-- id: ai-par-sp-overlap p2 -->
<details>
<summary>What communication-overlap advantage does Sequence Parallelism gain over plain TP?</summary>

`AllGather` overlaps with the start of the column-parallel GEMM, and `ReduceScatter` overlaps with the end of the row-parallel GEMM.
</details>

<!-- id: ai-par-tp-inference-sizing -->
<details>
<summary>In LLM inference fleets, how should you trade off higher TP degree vs. more Data Parallel replicas?</summary>

Pick the smallest TP that fits weights/KV and meets TPOT SLO, then scale throughput and fault isolation with DP replicas.
</details>

<!-- id: ai-par-tp-decode-tree p1 -->
<details>
<summary>During low-batch LLM decode, why is TP's <code>AllReduce</code> latency-bound rather than bandwidth-bound?</summary>

Payloads are only tens of KB to ~1 MB, so 160 syncs/token are latency-bound (favoring Tree over Ring).
</details>

# Pipeline, Context, and Expert Parallelism at 10,000-GPU Scale

Once a model outgrows a single 8-GPU NVLink node—or sequences reach `128k–1M` tokens, or MoE layers carry `64–256` experts—Tensor Parallelism hits the inter-node bandwidth wall. Three specialized dimensions (**Pipeline**, **Context**, and **Expert Parallelism**) scale past one node by trading blocking collectives for point-to-point hops, ring transfers, or sparse `AllToAll` routing—while 10,000-GPU runs turn hardware faults from rare exceptions into hourly operations.

## 1. Pipeline Parallelism (PP): Splitting Layers Across Nodes

Suppose a 70B or 405B model requires 4 nodes (`p = 4` stages). **Pipeline Parallelism** slices the model *vertically by layers*—for example, layers `1–20` on Stage 0, `21–40` on Stage 1, `41–60` on Stage 2, and `61–80` on Stage 3.

Only the boundary activation tensor $(B_{\text{micro}}, S, d)$ crosses the inter-node InfiniBand link via point-to-point `Send`/`Recv`—far less traffic than TP's two `AllReduce`s on every single layer.

### The pipeline bubble and microbatching

Running one whole batch through Stage 0 → 1 → 2 → 3 leaves 3 of the 4 stages completely idle at every instant (75% wasted GPU time). Splitting the batch into **$m$ microbatches** lets Stage 0 start microbatch 2 the moment it hands microbatch 1 to Stage 1.

Across $p$ stages and $m$ microbatches (where backward takes $\approx 2\times$ forward), each stage spends $(p - 1)$ forward-plus-backward slots idle during warmup and cooldown, while doing $m$ useful slots:

$$\text{Bubble fraction} = \frac{p - 1}{p - 1 + m}$$

Check real numbers for $p = 4$ stages:
- $m = 4$ microbatches: bubble $= 3 / 7 = \mathbf{42.9\%}$ idle GPUs.
- $m = 16$ microbatches: bubble $= 3 / 19 = \mathbf{15.8\%}$ idle GPUs.
- $m = 32$ microbatches: bubble $= 3 / 35 = \mathbf{8.6\%}$ idle GPUs.

### GPipe vs. 1F1B (One-Forward-One-Backward) Step-by-Step Trace

Increasing $m$ shrinks the bubble, but under naive **GPipe**—which runs *all* $m$ forwards before starting *any* backward—Stage 0 must hold activations for **all $m$ microbatches** in HBM simultaneously ($O(m)$ activation memory), causing OOM at large $m$.

**1F1B** runs just enough warmup forwards to fill the pipe ($p$ microbatches on Stage 0), then alternates **one backward, one forward** in steady state so every completed backward frees its activations immediately. Trace $p = 4$ stages with $m = 6$ microbatches (`F1` = forward microbatch 1, `B1` = backward microbatch 1, `.` = idle bubble; backward shown at `1` slot for layout):

| Time slot | `t1` | `t2` | `t3` | `t4` | `t5` | `t6` | `t7` | `t8` | `t9` | `t10` | `t11` | `t12` | `t13` | `t14` | `t15` | Peak in-flight acts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Stage 0** | `F1` | `F2` | `F3` | `F4` | `B1` | `F5` | `B2` | `F6` | `B3` | `.` | `B4` | `.` | `B5` | `.` | `B6` | **`4` ($= p$)** |
| **Stage 1** | `.` | `F1` | `F2` | `F3` | `B1` | `F4` | `B2` | `F5` | `B3` | `F6` | `B4` | `B5` | `.` | `B6` | `.` | `3` |
| **Stage 2** | `.` | `.` | `F1` | `F2` | `B1` | `F3` | `B2` | `F4` | `B3` | `F5` | `B4` | `F6` | `B5` | `B6` | `.` | `2` |
| **Stage 3** | `.` | `.` | `.` | `F1` | `B1` | `F2` | `B2` | `F3` | `B3` | `F4` | `B4` | `F5` | `B5` | `F6` | `B6` | `1` |

| Schedule | Bubble fraction | Peak activation memory on Stage 0 | Point-to-point hops |
| --- | --- | --- | --- |
| **GPipe** | $\frac{p - 1}{p - 1 + m}$ | $O(m)$ (all microbatches) | $1\times$ |
| **1F1B** | $\frac{p - 1}{p - 1 + m}$ | **$O(p)$** (independent of $m$!) | $1\times$ |
| **Interleaved 1F1B** ($v$ virtual chunks / stage) | $\frac{p - 1}{v(p - 1 + m)}$ (**$v\times$ smaller**) | $O(p)$ | $v\times$ (more `Send`/`Recv`) |
| **Zero-Bubble / DualPipe** (DeepSeek-V3) | Near `0%` (splits weight-grad $B_W$ into bubble slots; bidirectional pipe) | Higher (2× pipe ends) | $2\times$ |

Like TP, **losing any single pipeline stage halts the entire pipeline**.

## 2. Context Parallelism (CP / Ring Attention)

At $S = 128\text{k}$–$1\text{M}$ tokens, even a *single* sequence's activations and KV tensors exceed an 80 GB GPU—and standard Sequence Parallelism still gathers the full sequence inside attention. **Context Parallelism (CP)** shards the **sequence dimension $S$** across $P_{\text{cp}}$ GPUs *throughout the entire Transformer, including attention*.

Each GPU $r$ permanently holds its query chunk $Q_r$ (length $S / P_{\text{cp}}$) and starts with its local $(K_r, V_r)$ chunk. Attention runs in **$P_{\text{cp}}$ ring steps**:

| Ring step | GPU 0 computes | GPU 0 sends / receives concurrently |
| --- | --- | --- |
| Step 0 | FlashAttention$(Q_0, K_0, V_0)$ → updates running $(m, l, O_0)$ | Send $(K_0, V_0)$ to GPU 1; Recv $(K_3, V_3)$ from GPU 3 |
| Step 1 | FlashAttention$(Q_0, K_3, V_3)$ → updates $(m, l, O_0)$ | Send $(K_3, V_3)$ to GPU 1; Recv $(K_2, V_2)$ from GPU 2 |
| Step 2 | FlashAttention$(Q_0, K_2, V_2)$ → updates $(m, l, O_0)$ | Send $(K_2, V_2)$ to GPU 1; Recv $(K_1, V_1)$ from GPU 1 |
| Step 3 | FlashAttention$(Q_0, K_1, V_1)$ → final $O_0$ | None |

**Causal load-balancing trap:** In causal decoding, token $0$ attends only to itself while token $S - 1$ attends to all $S$ tokens. If GPU 0 owns tokens `[0..32k)` and GPU 3 owns `[96k..128k)`, GPU 0 does **1/7th the attention FLOPs** of GPU 3 and sits idle! Production CP uses **striped / zig-zag sharding** (e.g., GPU 0 owns the first block `[0..16k)` *and* the last block `[112k..128k)`), equalizing causal FLOPs across every GPU.

**Overlap condition:** Each ring step computes $O((S / P_{\text{cp}})^2 d)$ attention FLOPs while transmitting only $O((S / P_{\text{cp}}) d)$ KV bytes—so compute scales **quadratically** with chunk length while communication scales **linearly**. Once $S / P_{\text{cp}}$ is large enough (typically $\ge 4\text{k}$–$8\text{k}$ tokens/GPU), KV ring transfers hide completely behind FlashAttention compute.

## 3. Mixture-of-Experts and Expert Parallelism (EP)

Dense models activate 100% of parameters for every token. **Mixture-of-Experts (MoE)** replaces each dense MLP with $E$ smaller expert MLPs (e.g., $E = 64$ or $256$) and a lightweight linear router that sends each token to only its **top-$k$ experts** (e.g., $k = 2$ or $8$). DeepSeek-V3 holds **671B total parameters** but activates only **37B per token**—giving 671B capacity at ~37B FLOP cost.

Because all $E$ experts cannot fit on one GPU, **Expert Parallelism (EP)** places $E / P_{\text{ep}}$ distinct experts on each GPU. Trace one MoE layer across `EP = 4` GPUs:

```mermaid
flowchart LR
    T["Local tokens on each GPU<br/>+ Router picks top-k experts"] --> A1["AllToAll Dispatch<br/>route tokens to expert owner GPUs"]
    A1 --> E["Local Expert MLPs<br/>(only assigned tokens)"]
    E --> A2["AllToAll Combine<br/>return outputs to origin GPUs"]
    A2 --> S["Weighted sum of top-k outputs"]
```

### Three operational pathologies of Expert Parallelism

1. **Hot-expert stragglers (router collapse):** Without regularization, a learned router naturally reinforces a few experts until 40% of all tokens route to Expert 3 on GPU 1. GPUs 0, 2, and 3 finish in `0.5 ms` and stall at the combine `AllToAll` waiting `3.5 ms` for GPU 1.
   - **Fixes:** Add an **auxiliary load-balancing loss** penalizing uneven token routing (or DeepSeek-V3's **auxiliary-loss-free bias tuning**), and enforce a **capacity factor** (e.g., `1.25×` average tokens/expert) that caps per-expert buffer sizes by **dropping** overflow tokens (or routing them via residual skip) to guarantee bounded latency.
2. **Heavy `AllToAll` traffic:** Every MoE layer runs **two `AllToAll`s in forward** (dispatch + combine) and **two in backward**. Each token with top-$k$ activation sends $k \times d \times 2\text{ B}$ bytes across the EP group, demanding high-bisection NVLink or fast RDMA rails (and overlapping dispatch with attention/shared-expert compute, as in DeepSeek-V3's DualPipe).
3. **Wide failure blast radius:** Every token can route to *any* expert GPU in the EP group, so a single dead node inside an `EP = 32` or `EP = 64` group halts the entire batch—making EP far more failure-sensitive than DP.

## 4. Putting 5D Parallelism Together and Surviving 10,000-GPU Clusters

Large clusters map parallelism strictly onto the physical interconnect hierarchy (**highest-frequency, most latency-sensitive collective innermost**):

| Dimension | Typical placement | Communication pattern | Failure blast radius |
| --- | --- | --- | --- |
| **Tensor + Sequence (TP/SP)** | Intra-node (`NVLink`, 2–8 GPUs) | 2× blocking `AllReduce` (or `RS`+`AG`)/layer | Whole TP group |
| **Context / Expert (CP / EP)** | Intra-node NVLink or fast RDMA rail | Ring KV pass / 2× `AllToAll` per MoE layer | Whole CP/EP group |
| **Pipeline (PP)** | Inter-node (`InfiniBand / RoCE`) | Point-to-point boundary activations | Whole pipeline |
| **Data / FSDP (DP)** | Outermost across nodes | Overlapped `AllReduce` or `RS`+`AG` | Training: global step stalls; Inference: isolated replica |

### Why 10,000-GPU training fails every few hours

In Meta's Llama 3 16,384-H100 training run, hardware interruptions occurred roughly **every 3 hours** on average (~50% from GPU/HBM faults, plus InfiniBand transceivers, host memory, and thermal resets). At that scale, synchronous training survives through three mechanisms:

1. **Asynchronous in-memory / local-NVMe checkpointing:** Writing a multi-terabyte checkpoint synchronously to S3/Lustre stalls 10,000 GPUs for minutes. Instead, workers copy state to host DRAM in **seconds**, immediately resume GPU training, and flush DRAM → distributed storage asynchronously in the background.
2. **Automated straggler detection:** One thermal-throttled GPU running at 70% clock speed slows every synchronous collective across all 10,000 GPUs. Per-rank step-time telemetry identifies and cordons stragglers automatically.
3. **Silent Data Corruption (SDC):** A defective ALU occasionally flips floating-point bits *without* triggering an HBM ECC error, causing sudden loss spikes or NaN divergence. Clusters catch SDC with periodic deterministic canary tests on idle/suspect GPUs and roll back to the latest clean checkpoint.

## Further Reading

- Hugging Face, [*The Ultra-Scale Playbook*](https://huggingface.co/spaces/nanotron/ultrascale-playbook) (Pipeline, Context, Expert, and 5D parallelism).
- Narayanan et al., ["Efficient Large-Scale Language Model Training on GPU Clusters Using Megatron-LM"](https://arxiv.org/abs/2104.04473) (1F1B & interleaved pipelines).
- Liu et al., ["Ring Attention with Blockwise Transformers for Near-Infinite Context"](https://arxiv.org/abs/2310.01889) (context parallelism).
- Dubey et al., ["The Llama 3 Herd of Models"](https://arxiv.org/abs/2407.21783) (§3.3: 4D parallelism, stragglers, and 16k-GPU cluster reliability).
- DeepSeek-AI, ["DeepSeek-V3 Technical Report"](https://arxiv.org/abs/2412.19437) (MoE Expert Parallelism, DualPipe comm-compute overlap, FP8).

## Q&A

<!-- id: ai-par-pp-bubble p1 -->
<details>
<summary>Formula for the pipeline bubble fraction across <code>p</code> pipeline stages and <code>m</code> microbatches?</summary>

`(p − 1) / (p − 1 + m)`; increasing microbatches `m` shrinks idle bubble time.
</details>

<!-- id: ai-par-1f1b-vs-gpipe p1 -->
<details>
<summary>What major resource does 1F1B pipeline scheduling reduce compared to GPipe?</summary>

Peak activation memory drops from `O(m)` (all microbatches) down to `O(p)` (stages in flight).
</details>

<!-- id: ds-llm-pp-tradeoff -->
<details>
<summary>What interconnect and scheduling overhead characterize Pipeline Parallelism (PP)?</summary>

Point-to-point activations over InfiniBand/Ethernet, suffering microbatch bubbles and whole-pipeline failure on one dead stage.
</details>

<!-- id: ai-par-pp-interleaved p2 -->
<details>
<summary>How does Interleaved 1F1B with <code>v</code> virtual chunks per GPU trade bubble time against communication?</summary>

Shrinks pipeline bubble fraction by `v×` while multiplying point-to-point `Send`/`Recv` hops by `v×`.
</details>

<!-- id: ai-par-context-parallel p1 -->
<details>
<summary>What problem does Context Parallelism (Ring Attention) solve, and what dimension does it split?</summary>

Splits ultra-long sequence length `S` across GPUs when a single sequence's activations exceed one GPU's HBM.
</details>

<!-- id: ai-par-cp-zigzag p2 -->
<details>
<summary>Why does causal Context Parallelism use striped/zig-zag token sharding instead of contiguous chunks?</summary>

Contiguous chunks leave early-token GPUs with far fewer causal attention FLOPs than late-token GPUs; zig-zagging balances compute.
</details>

<!-- id: ai-par-cp-overlap p2 -->
<details>
<summary>Why can Ring Attention hide inter-GPU KV communication behind attention compute on long sequences?</summary>

Attention FLOPs scale quadratically `(S/P)²` while KV ring bytes scale linearly `(S/P)`, so compute dominates at large chunks.
</details>

<!-- id: ai-par-moe-aux-loss p1 -->
<details>
<summary>Why do Mixture-of-Experts models include a load-balancing auxiliary loss during training?</summary>

Prevents router collapse onto a few popular experts, which creates severe GPU stragglers under Expert Parallelism.
</details>

<!-- id: ai-par-moe-capacity-factor p1 -->
<details>
<summary>What is an MoE expert's capacity factor, and what happens when tokens exceed it?</summary>

A fixed per-expert token buffer multiplier (e.g., `1.25×` mean); overflow tokens are dropped (passing via residual) to bound latency.
</details>

<!-- id: ds-llm-ep-risk p1 -->
<details>
<summary>What two operational risks dominate MoE Expert Parallelism (EP)?</summary>

Wide multi-node blast radius from `All-to-All` dispatch and straggler skew on hot experts.
</details>

<!-- id: ai-par-3d-order -->
<details>
<summary>In 3D parallelism (TP, PP, DP), which dimension goes innermost on NVLink and which goes outermost across nodes?</summary>

TP innermost on NVLink, PP across nodes/rails, and DP/FSDP outermost across the widest fabric.
</details>

<!-- id: ai-par-async-ckpt p2 -->
<details>
<summary>Why do 10,000-GPU training clusters use asynchronous in-memory checkpointing?</summary>

Cluster MTBF drops to hours; async host-RAM snapshots save state in seconds without stalling GPUs on slow object-store writes.
</details>

<!-- id: ai-par-straggler p1 -->
<details>
<summary>Why can a single throttled GPU slow down an entire 10,000-GPU synchronous training run?</summary>

Synchronous collectives (`AllReduce`) force every rank to wait at barriers for the slowest participant.
</details>

<!-- id: ai-par-sdc p2 -->
<details>
<summary>What is Silent Data Corruption (SDC) in large GPU clusters, and how does it show up in training?</summary>

Undetected hardware arithmetic bit flips without ECC errors, causing sudden loss spikes or NaN divergence.
</details>

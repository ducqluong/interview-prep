# Transformer Tensors, Training Memory, and Checkpointing

A 7-billion-parameter model stored in BF16 takes only 14 GB on disk—yet loading it onto a 40 GB A100 for standard AdamW training crashes instantly with `CUDA out of memory` before the first step completes. Sizing both training clusters and inference fleets starts with tracing exact tensor shapes through a Transformer block, accounting for every byte of static and activation memory, and computing exact FLOPs.

## 1. Starting From an OOM Crash: Why a 14 GB Model Needs >112 GB to Train

Suppose you train a 7B-parameter Transformer in mixed precision (`BF16` compute with `FP32` master weights and `AdamW` optimizer). Even at batch size 1 with zero activations, four static tensors live in GPU HBM simultaneously:

| Static training state (mixed-precision AdamW) | Precision | Bytes per parameter | 7B model | 70B model |
| --- | --- | --- | --- | --- |
| Working weights (forward/backward) | BF16 | `2 B` | `14 GB` | `140 GB` |
| Gradients | BF16 | `2 B` | `14 GB` | `140 GB` |
| FP32 master weights (prevents small update underflow) | FP32 | `4 B` | `28 GB` | `280 GB` |
| AdamW optimizer states (momentum $m$ + variance $v$) | FP32 × 2 | `8 B` | `56 GB` | `560 GB` |
| **Total static model + optimizer state** | — | **`16 B/param`** | **`112 GB`** | **`1,120 GB`** |

(If gradients are accumulated in FP32, static state rises to `18 B/param`.) That `16 B/param` floor—**8× larger than the BF16 weights alone**—is why a single 80 GB H100 cannot even hold static optimizer state for a 7B model without sharding, and why FP32 master weights matter: BF16 has only 7 fraction bits, so tiny learning-rate updates ($10^{-4} \times g$) would round straight to zero without an FP32 accumulator.

## 2. Exact Tensor Shapes Inside One Transformer Layer

A decoder-only Transformer stacks $L$ identical layers over a hidden representation $X \in \mathbb{R}^{B \times S \times d}$ (batch size $B$, sequence length $S$, hidden width $d$). Each layer runs two sub-blocks with residual connections and RMSNorm/LayerNorm:

```mermaid
flowchart LR
    X["Input X: (B, S, d)"] --> NORM1["RMSNorm"] --> ATTN["Attention: QKV proj → Softmax(QK^T/√d_k)V → Out proj"]
    ATTN --> ADD1["Add Residual"] --> NORM2["RMSNorm"] --> MLP["MLP (SwiGLU) or MoE Router + Top-k Experts"] --> ADD2["Add Residual → (B, S, d)"]
```

### Attention projections: MHA vs. MQA vs. GQA

The attention block projects $X$ into Queries ($Q$), Keys ($K$), and Values ($V$) split into heads of width $d_h = d / H_q$:

| Variant | Query heads | KV heads | KV projection size | Trade-off |
| --- | --- | --- | --- | --- |
| **MHA** (Multi-Head) | $H_q$ | $H_{\text{kv}} = H_q$ | Full $d \times d$ each | Highest expressivity; huge KV cache at inference |
| **MQA** (Multi-Query) | $H_q$ | $H_{\text{kv}} = 1$ | Tiny $d \times d_h$ each | Smallest KV cache ($H_q\times$ smaller); slight quality drop |
| **GQA** (Grouped-Query) | $H_q$ | $1 < H_{\text{kv}} < H_q$ (e.g., $64$ Q, $8$ KV) | $H_q / H_{\text{kv}}$ query heads share 1 KV head | Near-MHA quality with $8\times$ smaller KV cache (Llama-3 standard) |

For each head, scaled dot-product attention computes:

$$\text{Attention}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^T}{\sqrt{d_h}}\right) V$$

- $Q \in \mathbb{R}^{B \times H_q \times S \times d_h}$ and $K^T \in \mathbb{R}^{B \times H_q \times d_h \times S}$ produce an $S \times S$ score matrix per head — **$O(S^2)$ in both FLOPs and naive memory** as context length $S$ grows.

### Dense MLP (SwiGLU) vs. Mixture of Experts (MoE)

A modern dense SwiGLU feed-forward block applies three matrices (`gate`, `up`, `down`) with intermediate width $d_{\text{ff}} \approx \frac{8}{3} d$, accounting for roughly **two-thirds of all parameters and FLOPs** in a dense Transformer.

**Mixture of Experts (MoE)** replaces that single giant MLP with $E$ smaller expert MLPs (e.g., $E = 8$ or $E = 64$) plus a tiny learned linear router. For every token, the router picks only the **top-$k$** experts (typically $k = 2$):

- **Example (Mixtral 8×7B, top-2):** Total stored parameters $\approx 46.7\text{B}$ (all 8 experts must fit in HBM), yet each token executes only 2 of 8 experts ($\approx 12.9\text{B}$ **active parameters**).
- **Result:** MoE decouples **model capacity** (total parameters in HBM) from **compute per token** (active FLOPs), trading higher VRAM and inter-GPU routing complexity for faster training and inference at fixed quality.

## 3. Training FLOPs: The $6ND$ Rule

For a dense model with $N$ non-embedding parameters processing $D$ tokens:

- **Forward pass** (each weight multiplies one activation → 1 multiply + 1 add = 2 FLOPs): $\approx \mathbf{2ND}$ FLOPs.
- **Backward pass** (computes both activation gradients $\partial \mathcal{L}/\partial x$ and weight gradients $\partial \mathcal{L}/\partial W$ → two matmuls of the same shape): $\approx \mathbf{4ND}$ FLOPs.
- **Total training compute:**

$$\text{Training FLOPs} \approx 6 N D$$

(At very long context $S \gg d$, the $O(S^2 d)$ attention term adds on top of $6ND$.)

Use $6ND$ to sanity-check cluster time immediately: training a 70B model on $2\text{T}$ tokens requires $6 \times 70\times 10^9 \times 2\times 10^{12} = 8.4 \times 10^{23}\text{ FLOPs}$. On $1{,}024$ H100s achieving $45\%$ **MFU (Model FLOPs Utilization)** out of $989\text{ TFLOP/s}$ BF16 peak ($\approx 445\text{ TFLOP/s}$ effective per GPU, $4.56 \times 10^{17}\text{ FLOP/s}$ total): $8.4 \times 10^{23} / 4.56 \times 10^{17} \approx 1.84 \times 10^6\text{ s} \approx \mathbf{21\text{ days}}$.

## 4. Activation Memory and Gradient Checkpointing

Static weights and optimizer states do not depend on batch size or sequence length—**activations do**. To compute weight gradients $\partial \mathcal{L}/\partial W = X^T (\partial \mathcal{L}/\partial Y)$ during backpropagation, autograd must retain forward intermediate tensors $X$ from every layer until backward visits that layer in reverse order.

For a Transformer with $L$ layers, microbatch size $B$, sequence length $S$, and hidden width $d$, activation memory scales as:

$$\text{Activation bytes} \propto L \cdot B \cdot S \cdot d$$

For a 70B model ($L = 80$, $d = 8{,}192$) at $B = 1$, $S = 8{,}192$, storing all intermediate activations easily consumes **50–100+ GB per replica**—dwarfing static weights at large batch or long context.

**Activation (Gradient) Checkpointing** (rematerialization) breaks this wall:

```mermaid
flowchart LR
    F["Forward pass: keep ONLY layer inputs (discard intra-layer intermediates)"] --> B["Backward pass at layer i: recompute layer i forward on the fly → run backward"]
```

- Instead of saving all intermediate tensors inside all $L$ layers, save only the input checkpoint at each layer boundary (or every $\sqrt{L}$ layers).
- During backward, recompute one layer's forward pass immediately before differentiating it.
- **Exact trade-off:** Cuts activation memory dramatically (often $5\times$–$10\times$, turning $O(L)$ into $O(1)$ or $O(\sqrt{L})$), at the cost of **one extra forward pass** ($\approx 2ND$ extra FLOPs → total compute rises from $6ND$ to **$8ND$**, a ~33% compute tax). Because larger microbatches keep GPUs far closer to peak MFU, checkpointing often makes training *faster* end to end while fitting in HBM.

## Further Reading

- Google DeepMind, [*How to Scale Your Model*](https://jax-ml.github.io/scaling-book/) ("All About Rooflines" and "Transformers": FLOPs, arithmetic intensity, and training memory accounting).
- Hugging Face, [*The Ultra-Scale Playbook*](https://huggingface.co/spaces/nanotron/ultrascale-playbook) (memory usage, activation checkpointing, and MFU) and [Stanford CS336](https://cs336.stanford.edu/).
- Narayanan et al., ["Efficient Large-Scale Language Model Training on GPU Clusters Using Megatron-LM"](https://arxiv.org/abs/2104.04473) (§4–5: $6ND$ FLOPs & activation memory formulas).
- Korthikanti et al., ["Reducing Activation Recomputation in Large Transformer Models"](https://arxiv.org/abs/2205.05198) (selective activation checkpointing).
- Ainslie et al., ["GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints"](https://arxiv.org/abs/2305.13245).

## Q&A

<!-- id: ai-tfm-static-mem -->
<details>
<summary>How many bytes per parameter does mixed-precision BF16 + FP32 AdamW training require in static HBM state?</summary>

16 bytes/param: 2 B BF16 weights, 2 B BF16 grads, 4 B FP32 master weights, 8 B AdamW `m`/`v`.
</details>

<!-- id: ai-tfm-master-weights -->
<details>
<summary>Why does BF16 mixed-precision training keep a separate FP32 master copy of weights?</summary>

BF16 has only 7 fraction bits, so small learning-rate weight updates round to zero without FP32 accumulation.
</details>

<!-- id: ai-tfm-6nd -->
<details>
<summary>Approximate total training FLOPs for a dense model of <code>N</code> parameters over <code>D</code> tokens (forward vs. backward)?</summary>

`6ND` total: `2ND` forward plus `4ND` backward (activation grads + weight grads).
</details>

<!-- id: ai-tfm-mfu -->
<details>
<summary>What is Model FLOPs Utilization (MFU) in LLM training?</summary>

Observed model throughput (`6ND / step_time`) divided by the hardware's theoretical peak FLOP/s.
</details>

<!-- id: ai-tfm-attn-quadratic -->
<details>
<summary>Which step inside standard Transformer attention scales as <code>O(S²)</code> with sequence length <code>S</code>?</summary>

Forming and softmaxing the `S × S` attention score matrix `QK^T` per head.
</details>

<!-- id: ai-tfm-mha-mqa-gqa -->
<details>
<summary>MHA vs. MQA vs. GQA: how do they differ in key-value heads?</summary>

MHA has 1 KV head per query head; MQA shares 1 total; GQA shares 1 KV head per group of query heads.
</details>

<!-- id: ai-tfm-mlp-share p1 -->
<details>
<summary>In a dense Transformer at moderate sequence lengths, which sub-block holds ~2/3 of parameters and FLOPs?</summary>

The feed-forward MLP (SwiGLU) block, not attention.
</details>

<!-- id: ai-tfm-moe-tradeoff -->
<details>
<summary>What does a Mixture-of-Experts (MoE) layer decouple, and what resource does it still pay in full?</summary>

Decouples parameter capacity from per-token FLOPs (top-k active experts), while all experts must still fit in HBM.
</details>

<!-- id: ai-tfm-why-activations p1 -->
<details>
<summary>Why must training retain forward activations in GPU HBM across all layers during the forward pass?</summary>

Backpropagation needs each layer's forward input `X` to compute weight gradients `X^T · dY`.
</details>

<!-- id: ai-tfm-act-scaling p1 -->
<details>
<summary>Which four dimensions drive Transformer activation memory linearly?</summary>

Layers `L`, microbatch size `B`, sequence length `S`, and hidden width `d`.
</details>

<!-- id: ai-tfm-grad-checkpoint p1 -->
<details>
<summary>How does activation (gradient) checkpointing cut training VRAM, and what is its compute tax?</summary>

Discards intra-layer activations and recomputes them during backward, adding ~33% compute (`6ND` → `8ND`).
</details>

<!-- id: ai-tfm-7b-static-gb p1 -->
<details>
<summary>Why does fine-tuning a 7B BF16 model (14 GB weights) with full AdamW OOM a single 80 GB GPU?</summary>

Static mixed-precision AdamW state alone takes `7B × 16 B = 112 GB` before any activations.
</details>

<!-- id: ai-tfm-swiglu-matrices p2 -->
<details>
<summary>How many weight matrices make up a SwiGLU MLP block compared to a classic 2-matrix ReLU MLP?</summary>

Three (`gate`, `up`, and `down` projections) instead of two.
</details>

<!-- id: ai-tfm-selective-recomp p2 -->
<details>
<summary>In selective activation checkpointing, which operations are recomputed instead of full layers?</summary>

Memory-heavy, low-FLOP ops (attention softmax/dropout, layernorm, activations) while keeping expensive GEMMs saved.
</details>

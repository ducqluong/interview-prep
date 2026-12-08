# Quantization, Speculative Decoding, and Multi-LoRA Serving

Because LLM decode reads the entire model from HBM on every token step, cutting the number of bytes read—or extracting multiple tokens from a single weight pass—delivers massive latency and cost wins. Quantization shrinks weight, activation, and KV-cache precision, speculative decoding converts idle decode compute into lossless multi-token leaps, and multi-LoRA serving shares one frozen base model across hundreds of fine-tuned tenants.

## 1. Starting From One Shrink: 140 GB Down to 35 GB

A 70B BF16 model occupies `140 GB` of HBM—requiring at least 2–4× 80 GB GPUs and streaming `140 GB` per decode step (`10.4 ms` floor on 4× H100). Quantizing weights from 16-bit floats to 4-bit integers (`W4A16`):

- Shrinks weights $4\times$ to **35 GB** (fitting comfortably on a **single** 80 GB H100 with `~40 GB` left for KV cache).
- Cuts HBM bytes read per decode step by **$4\times$** (`35 GB / 3.35 TB/s ≈ 10.4 ms` on **1 GPU**, or `~2.6 ms` across 4 GPUs), accelerating memory-bound low-batch decode by `~3×–3.5×`.

## 2. Quantization Mechanics: Worked Trace, AWQ, SmoothQuant, and FP8

**Uniform affine quantization** maps floating-point values $x \in [x_{\min}, x_{\max}]$ onto $b$-bit integers $q \in [q_{\min}, q_{\max}]$ via a **scale** $s$ and integer **zero-point** $z$:

$$s = \frac{x_{\max} - x_{\min}}{q_{\max} - q_{\min}}, \qquad q = \text{clamp}\!\left(\text{round}\!\left(\frac{x}{s}\right) + z,\; q_{\min},\; q_{\max}\right), \qquad \hat{x} = s \cdot (q - z)$$

### Worked numerical trace (asymmetric unsigned 4-bit, `q ∈ [0, 15]`)

Quantize four weights `[−0.60, 0.12, 0.45, 2.40]`:
- Range: $x_{\min} = -0.60$, $x_{\max} = 2.40 \implies s = \frac{2.40 - (-0.60)}{15} = \mathbf{0.20}$.
- Zero-point: $z = \text{round}\!\left(-\frac{-0.60}{0.20}\right) = \mathbf{3}$ (so $x = 0$ maps cleanly to integer `3`).

| Original $x$ | $x / s + z$ | Quantized `uint4` $q$ | Dequantized $\hat{x} = 0.20(q - 3)$ | Error $|x - \hat{x}|$ |
| --- | --- | --- | --- | --- |
| `-0.60` | `0.00` | `0` | `-0.60` | `0.00` |
| `0.12` | `3.60` | `4` | `0.20` | `0.08` |
| `0.45` | `5.25` | `5` | `0.40` | `0.05` |
| `2.40` | `15.00` | `15` | `2.40` | `0.00` |

Now suppose one outlier weight in the same tensor equals `24.0` instead of `2.40`: $s$ jumps $8\times$ to `1.64`, and `-0.60`, `0.12`, and `0.45` **all collapse onto the exact same integer bucket `q = 0` or `1`**—destroying accuracy!

- **Symmetric quantization** fixes $z = 0$ (simpler and faster in integer kernels); **asymmetric** allows nonzero $z$ to fit skewed distributions tightly.
- **Group-wise quantization (`group_size = 128`):** Instead of sharing one scale $s$ across millions of weights (per-tensor), every contiguous block of `128` weights gets its own FP16 scale (`2 B`) and 4-bit zero-point (`0.5 B`). Metadata overhead is tiny—$\frac{16\text{ bits}}{128} = \mathbf{0.125\text{ bits/weight}}$ (bringing effective precision from `4.0` to `~4.15` bits)—while isolating outliers locally.

### Weight-only (`W4A16`: AWQ / GPTQ) vs. Weight+Activation (`W8A8` / `FP8`)

In LLMs above ~6B parameters, a small fraction (~0.1%) of **activation channels** exhibit persistent **$10\times$–$100\times$ outlier magnitudes** across nearly every input token.

- **AWQ (Activation-aware Weight Quantization, `W4A16`):** Observes that only **~1% of weight channels** are "salient"—specifically, the weights multiplied by those high-magnitude activation channels. Rather than keeping mixed FP16/INT4 storage (which wrecks GPU memory coalescing), AWQ runs a small calibration set offline to find salient channels and scales them **up** by $s_j > 1$ before INT4 rounding (and scales the corresponding incoming activation channel **down** by $1/s_j$): $(X_j / s_j) \cdot Q(s_j W_j)$. Scaling up shrinks relative quantization error on the 1% salient channels while keeping pure, fast INT4 weights. Because `W4A16` dequantizes weights to FP16 inside registers before the matmul, it slashes HBM reads (**decode win**) while leaving compute-bound **prefill** nearly unchanged.
- **SmoothQuant (`W8A8` INT8):** Activations arrive dynamically at runtime with systematic channel outliers, so naive `W8A8` crushes normal activation channels. SmoothQuant mathematically migrates difficulty from activations into weights using a per-channel smoothing factor $s_j = \max(|X_j|)^\alpha / \max(|W_j|)^{1-\alpha}$ (typically $\alpha = 0.5$):
  $$Y = (X \cdot \text{diag}(s)^{-1}) \cdot (\text{diag}(s) W)$$
  Both operands become smooth enough for INT8 Tensor Cores, accelerating **prefill and large-batch decode**.
- **Hopper / Blackwell native `FP8`:** `FP8` comes in two IEEE-like layouts—**`E4M3`** (4 exponent bits, 3 mantissa bits, range `±448`, higher precision: used for **weights, forward activations, and KV cache**) and **`E5M2`** (5 exponent bits, 2 mantissa bits, range `±57,344`: used for **training gradients**). With per-tensor or block-wise scaling (`1×128` activation tiles, `128×128` weight tiles as in DeepSeek-V3), native FP8 Tensor Cores double peak FLOP/s over BF16 (`1,979` vs. `989 TFLOP/s` on H100) with minimal accuracy loss.

| Scheme | What is quantized | Memory saved | Primary speedup |
| --- | --- | --- | --- |
| **`W4A16`** (AWQ / GPTQ) | Weights → INT4; activations stay FP16 | $4\times$ weight HBM | **Decode** (bandwidth-bound); fits 70B on 1 GPU |
| **`W8A8` / `FP8` (`E4M3`)** | Both weights and activations → INT8 or FP8 | $2\times$ weight HBM | **Prefill + large-batch decode** (2× Tensor Core throughput) |
| **`FP8` / `INT8` KV cache** | Stored $K, V$ tensors → 8-bit | **$2\times$ KV HBM** | Doubles tokens and max decode batch size in HBM |

## 3. Speculative Decoding: Worked Proof and Optimal Draft Depth $K$

In low-batch decode, streaming `140 GB` of weights from HBM takes `~10.4 ms` whether the GPU computes **1 token or 6 tokens**, because the tensor cores sit `>95%` idle during that read. **Speculative decoding** turns that free compute into lossless multi-token leaps:

```mermaid
flowchart LR
    D["(1) Fast draft model (e.g. 1B or EAGLE head)<br/>generates K = 4 draft tokens: t1, t2, t3, t4"] --> T["(2) 70B target model scores ALL K+1 positions<br/>in ONE parallel forward pass (~10.4 ms)"]
    T --> R["(3) Rejection sampling accepts matching prefix<br/>(e.g. t1, t2, t3) + emits 1 bonus token"]
```

### Worked numerical trace proving zero distribution drift

Suppose over a 3-token vocabulary `{A, B, C}` the target model's true distribution is $p = [0.50,\; 0.30,\; 0.20]$ and the draft model's distribution is $q = [0.20,\; 0.60,\; 0.20]$.

1. Sample draft token $x \sim q$.
2. **Acceptance rule:**
   - If $p(x) \ge q(x)$: **accept $x$ with probability `1`**.
   - If $p(x) < q(x)$: **accept $x$ with probability $p(x) / q(x)$**.
3. **On first rejection:** discard all later draft tokens and sample a replacement token from the **adjusted residual distribution** $r(y) = \text{norm}(\max(0, p(y) - q(y)))$.

Check every token's probability of being emitted:

| Token | Draft $q(x)$ | Target $p(x)$ | Accept prob $\min(1, p/q)$ | Accepted directly $q \cdot \min(1, p/q)$ | Residual $\max(0, p - q)$ | Total emitted prob |
| --- | --- | --- | --- | --- | --- | --- |
| `A` | `0.20` | `0.50` | `1.00` | `0.20` | `0.30` (norm: `1.00`) | `0.20 + 0.30 × 1.00` = **`0.50`** |
| `B` | `0.60` | `0.30` | `0.50` | `0.30` | `0.00` | `0.30 + 0` = **`0.30`** |
| `C` | `0.20` | `0.20` | `1.00` | `0.20` | `0.00` | `0.20 + 0` = **`0.20`** |

Total rejection probability is $1 - (0.20 + 0.30 + 0.20) = \mathbf{0.30}$, and `100%` of that rejected mass gets redirected to `A`—so the emitted distribution is **identically $[0.50, 0.30, 0.20] = p$**, mathematically lossless! And if all $K$ draft tokens are accepted, the target pass already computed the $(K+1)$-th logit, giving a **free bonus token**.

### Expected tokens per step and choosing $K$

If each draft token is accepted independently with mean acceptance rate $\alpha \in (0, 1)$, the expected number of emitted tokens per target verify pass (including the bonus/corrected token) is a truncated geometric series:

$$E[\text{tokens}] = \frac{1 - \alpha^{K + 1}}{1 - \alpha}$$

Suppose target verify takes $T_{\text{target}} = 10\text{ ms}$, one draft step takes $T_{\text{draft}} = 1\text{ ms}$, and $\alpha = 0.80$ (typical for code or JSON):

| Draft length $K$ | $E[\text{tokens}]$ | Total step time ($K \cdot T_{\text{draft}} + T_{\text{target}}$) | Effective TPOT | Net speedup |
| --- | --- | --- | --- | --- |
| `0` (standard decode) | `1.00` | `10 ms` | `10.0 ms/tok` | `1.00×` |
| `3` | `2.95` | `13 ms` | `4.4 ms/tok` | `2.27×` |
| **`5`** | **`3.69`** | **`15 ms`** | **`4.1 ms/tok`** | **`2.46×` (peak)** |
| `10` | `4.57` | `20 ms` | `4.4 ms/tok` | `2.28×` (diminishing returns!) |

Making $K$ too large wastes serial draft time on tail tokens that rarely survive ($0.8^{10} = 0.11$).

- **Modern draft heads (Medusa / EAGLE):** Eliminate managing a separate draft model and KV cache by attaching lightweight prediction heads directly to the target model's second-to-last hidden states, verifying a small **tree** of candidate continuations in one masked attention pass (raising $\alpha$ and removing separate-model ops).
- **The batch-size ceiling:** Speculative decoding relies on idle compute during memory-bound decode. At large batch size $B = 64$, verifying $K = 5$ draft tokens turns the step into `64 × 6 = 384` tokens—**crossing the H100's `~295` compute ridge point**, so verification stops being free and net speedup collapses. Production engines disable or dynamically shrink $K$ as batch size grows.

## 4. Multi-LoRA Serving (Punica / S-LoRA)

Enterprises frequently fine-tune hundreds of task- or tenant-specific variants of one 70B base model. Hosting 100 full BF16 copies would require $100 \times 140\text{ GB} = \mathbf{14\text{ TB}}$ of HBM.

**LoRA (Low-Rank Adaptation)** freezes the base weights $W \in \mathbb{R}^{d \times d}$ and trains only two low-rank matrices $A \in \mathbb{R}^{d \times r}$ and $B \in \mathbb{R}^{r \times d}$ with $r \ll d$:

$$y = x W + x A B$$

Check the memory footprint on Llama-3 70B ($L = 80$, $d = 8{,}192$, rank $r = 16$, applied to $Q, K, V, O$ projections in BF16):
- Per layer: $4 \times (2 \times 8{,}192 \times 16 \times 2\text{ B}) \approx 2.1\text{ MB}$.
- Across all 80 layers: **`~168 MB` per LoRA adapter**—nearly **$1{,}000\times$ smaller** than the `140 GB` base model! Even 100 adapters occupy just `16.8 GB` in host DRAM, with only the hot active adapters cached in GPU HBM.

### Why naive batching breaks and how SGMV fixes it

Suppose a continuous-batching iteration contains 32 requests spanning 12 different adapters (possibly with different ranks $r = 8, 16, 32$). Running 12 separate small adapter GEMMs serializes tiny kernels and underutilizes SMs, while padding every request to the max rank wastes memory and FLOPs.

**Punica** and **S-LoRA** split every linear projection into two stages:
1. **Shared base GEMM:** Compute $X W$ as **one large dense batched GEMM** across all 32 requests simultaneously regardless of adapter ID.
2. **Fused SGMV (Segmented Gather Matrix-Vector/Matrix Multiply):** One custom CUDA kernel reads a metadata index mapping each request row to its adapter's $(A_{a(i)}, B_{a(i)})$ pointer in HBM (stored in a unified paged pool alongside KV blocks in S-LoRA), computes $x_i A_{a(i)} B_{a(i)}$ in parallel across SMs, and accumulates directly into $X W$.

This lets a single GPU pool serve hundreds of fine-tuned tenants at near-base-model throughput and latency.

## Further Reading

- [MIT 6.5940: EfficientML](https://hanlab.mit.edu/courses/2026-fall-65940) (quantization and efficient LLM inference lectures).
- Lin et al., ["AWQ: Activation-aware Weight Quantization for LLM Compression and Acceleration"](https://arxiv.org/abs/2306.00978) (MLSys 2024).
- Xiao et al., ["SmoothQuant: Accurate and Efficient Post-Training Quantization for Large Language Models"](https://arxiv.org/abs/2211.10438) (ICML 2023).
- Leviathan et al., ["Fast Inference from Transformers via Speculative Decoding"](https://arxiv.org/abs/2211.17192) (ICML 2023) and Li et al., [EAGLE](https://arxiv.org/abs/2401.15077).
- Chen et al., ["Punica: Multi-Tenant LoRA Serving"](https://arxiv.org/abs/2310.18547) and Sheng et al., [S-LoRA](https://arxiv.org/abs/2311.03285).

## Q&A

<!-- id: ai-opt-affine-quant p1 -->
<details>
<summary>What two parameters define uniform affine quantization mapping floats to integers?</summary>

Scale factor `s` and zero-point `z`: `q = clamp(round(x / s) + z)`.
</details>

<!-- id: ai-opt-group-quant p1 -->
<details>
<summary>Why does group-wise quantization (e.g., <code>group_size = 128</code>) preserve far better accuracy than per-tensor quantization?</summary>

Isolates large outlier weights to small 128-element groups instead of crushing the entire tensor's dynamic range.
</details>

<!-- id: ai-opt-group-overhead p2 -->
<details>
<summary>What is the approximate per-weight bit overhead of storing an FP16 scale per <code>group_size = 128</code> INT4 weights?</summary>

`16 bits / 128 = 0.125 bits/weight` (bringing effective storage from 4.0 to ~4.15 bits/weight).
</details>

<!-- id: ai-opt-awq-salient p2 -->
<details>
<summary>How does AWQ preserve accuracy on the ~1% salient weight channels without using mixed FP16/INT4 storage?</summary>

Identifies salient weights via offline activation magnitudes and scales them up before INT4 rounding (scaling inputs down identically).
</details>

<!-- id: ai-opt-act-outliers p1 -->
<details>
<summary>Why is quantizing LLM activations (<code>W8A8</code>) harder than weight-only quantization (<code>W4A16</code>)?</summary>

A small fraction of activation channels exhibit persistent 10–100× outlier magnitudes at runtime.
</details>

<!-- id: ai-opt-smoothquant p1 -->
<details>
<summary>How does SmoothQuant make <code>W8A8</code> quantization accurate despite activation outliers?</summary>

Mathematically migrates outlier scaling from activations into weights (`(X/s)(sW)`) before quantizing both.
</details>

<!-- id: ai-opt-fp8-formats p1 -->
<details>
<summary>In FP8 inference and training, what is <code>E4M3</code> used for vs. <code>E5M2</code>?</summary>

`E4M3` (higher precision) for weights, forward activations, and KV cache; `E5M2` (wider exponent range) for training gradients.
</details>

<!-- id: ds-llm-quant-w4a16 -->
<details>
<summary>Why does weight-only INT4 (<code>W4A16</code>) speed up decode far more than prefill?</summary>

Decode is memory-bandwidth-bound so 4× smaller weights cut HBM reads; prefill is compute-bound.
</details>

<!-- id: ds-llm-quant-act p1 -->
<details>
<summary>Why does compute-bound prefill need quantized activations (<code>W8A8</code> / <code>FP8</code>) instead of <code>W4A16</code>?</summary>

Low-precision tensor cores only accelerate GEMM when both weights and activations are quantized.
</details>

<!-- id: ds-llm-quant-kv p1 -->
<details>
<summary>What serving bottleneck does quantizing the KV cache to <code>FP8</code> directly relieve?</summary>

Doubles the tokens and decode batch size that fit in GPU HBM.
</details>

<!-- id: ai-opt-spec-rejection p1 -->
<details>
<summary>In speculative decoding, when is a draft token with target prob <code>p</code> and draft prob <code>q</code> accepted?</summary>

Always if `p >= q`; otherwise accepted with probability `p / q` (resampling from `norm(max(0, p − q))` on rejection).
</details>

<!-- id: ai-opt-spec-expected-tokens p2 -->
<details>
<summary>Formula for expected emitted tokens per speculative-decoding verify pass with acceptance rate <code>α</code> and draft depth <code>K</code>?</summary>

`(1 − α^(K+1)) / (1 − α)`; increasing `K` yields diminishing returns once `α^K` becomes small.
</details>

<!-- id: ai-opt-spec-batch-limit p1 -->
<details>
<summary>Why does speculative decoding's speedup shrink at very large decode batch sizes?</summary>

Large batches approach the compute roofline, so verifying `K` draft tokens stops being free idle compute.
</details>

<!-- id: ai-opt-eagle-medusa p2 -->
<details>
<summary>How do EAGLE and Medusa improve on classic two-model speculative decoding?</summary>

Attach lightweight draft prediction heads directly to the target model's hidden states instead of running a separate draft model.
</details>

<!-- id: ds-llm-speculative -->
<details>
<summary>How does speculative decoding cut TPOT without altering the model's output distribution?</summary>

Draft proposes `k` tokens; target verifies all `k` in one pass using lossless rejection sampling.
</details>

<!-- id: ai-opt-lora-sgmv p2 -->
<details>
<summary>How does a multi-LoRA engine batch requests belonging to different adapters without fragmenting GPU compute?</summary>

Runs one shared batched GEMM on frozen base weights `W`, then applies heterogeneous adapters via a fused SGMV kernel.
</details>

<!-- id: ds-llm-lora p1 -->
<details>
<summary>How does multi-LoRA serving (Punica / S-LoRA) host 100 fine-tuned models on one GPU?</summary>

Shares one frozen base model in HBM while batching tiny per-request low-rank adapters dynamically.
</details>

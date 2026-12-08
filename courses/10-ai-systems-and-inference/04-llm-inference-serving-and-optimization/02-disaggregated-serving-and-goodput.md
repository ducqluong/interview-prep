# Disaggregated Serving, P:D Pool Sizing, and Goodput

Chunked prefill eliminates multi-second freezes on a single replica, but colocating prefill and decode still forces both phases to share SMs, compete for KV HBM, and run under the exact same parallelism layout. **Disaggregated serving** (DistServe, NVIDIA Dynamo, SGLang PD) splits prefill and decode onto separate GPU pools so each pool optimizes its own bottleneck—at the price of moving gigabytes of KV cache across the fabric.

## 1. Three Couplings That Colocation Cannot Break

Even with chunked prefill enabled, running prefill and decode on the same GPU pool leaves three hard couplings:

1. **Residual SM contention:** Fusing a `512`-token prefill chunk into a decode batch still pushes decode step time from `~15 ms` to `~45 ms`. Under strict TPOT SLOs (`< 25 ms`), a single long-prompt spike breaks decode latency for every active user on that replica.
2. **Mismatched parallelism optima:**
   - **Prefill** is compute-bound on a single prompt: higher TP (`TP = 4` or `TP = 8`) directly divides TTFT by $T$.
   - **Decode** maximizes tokens/sec per GPU at **low TP and large batch size** (or high DP with KV-heavy HBM), avoiding extra `AllReduce` latency when TPOT already meets the SLO. Colocation forces one compromise TP degree for both.
3. **Asymmetric workload scaling:** A RAG service receives `8,000`-token prompts and outputs `150` tokens (prefill-dominated); a reasoning/CoT service receives `300`-token prompts and outputs `4,000` tokens (decode-dominated). Colocated autoscaling can only add whole symmetric replicas—leaving decode GPUs half-empty in RAG or prefill compute idle in CoT.

## 2. Disaggregated Architecture and Layer-Wise KV Pipelining

**Disaggregation** splits the cluster into an independent **Prefill (P) pool** and **Decode (D) pool**, linked by a zero-copy KV transfer plane (NVLink intra-node or GPUDirect RDMA inter-node):

```mermaid
flowchart LR
    R["Router"] --> P["Prefill Pool<br/>compute-heavy, tuned for TTFT"]
    P -->|"Zero-copy KV blocks (NVLink / RDMA)<br/>pipelined layer-by-layer"| D["Decode Pool<br/>large batches, tuned for TPOT"]
    D -->|"SSE token stream"| C["Client"]
```

| Dimension | Prefill pool (`P`) | Decode pool (`D`) |
| --- | --- | --- |
| Primary bottleneck | Tensor-core compute (FLOPs) | HBM bandwidth & KV-cache HBM capacity |
| Target SLO | **TTFT** | **TPOT / ITL** |
| Parallelism choice | Higher TP to hit tight TTFT | Smaller TP + larger batch (or wide EP for MoE) |
| Autoscaling signal | Prefill queue depth & TTFT | KV-cache HBM utilization & TPOT |

### Exact KV-transfer math and layer-wise pipelining

Take Llama-3 70B GQA (`320 KiB/token` across 80 layers in BF16):
- A `4,096`-token prompt produces **`1.31 GB`** of KV cache (`16.4 MB` per layer).
- A `32,768`-token prompt produces **`10.5 GB`** of KV cache (`131 MB` per layer).

| Interconnect | Effective unidirectional BW | Transfer `1.31 GB` (`4k` prompt) | Transfer `10.5 GB` (`32k` prompt) |
| --- | --- | --- | --- |
| **Intra-node NVLink (H100)** | `~450 GB/s` (900 bi) | **`2.9 ms`** | **`23 ms`** |
| **400 Gb/s InfiniBand / RoCE RDMA** | `~45 GB/s` | **`29 ms`** | **`233 ms`** |
| **100 Gb/s Ethernet** | `~11 GB/s` | **`119 ms`** | **`955 ms`** |

Naive disaggregation waits for all 80 prefill layers to finish, then blocks TTFT for the entire `233 ms` RDMA transfer. **Layer-wise pipelined KV transfer** removes almost all of that delay: as soon as prefill finishes **layer 0** (`131 MB`), an asynchronous RDMA/NVLink DMA immediately starts shipping layer 0's KV blocks to the chosen decode worker *while the prefill GPU computes layer 1*.

Check the overlap on our `32k` prompt (`2,300 ms` prefill across 80 layers = `28.8 ms/layer`): sending `131 MB` over `45 GB/s` RDMA takes only **`2.9 ms/layer`**—nearly $10\times$ faster than prefill compute! Only the **final layer (layer 79)** remains exposed (`2.9 ms` instead of `233 ms`), hiding 98% of the transfer behind prefill.

## 3. Worked Example: Sizing the `xP : yD` GPU Pool Ratio

A classic distributed-inference design question: *Given a target model, hardware, and traffic profile, how many GPUs go to the Prefill pool (`xP`) vs. the Decode pool (`yD`)?*

Suppose we serve Llama-3 70B BF16 on H100 GPUs (each replica uses `TP = 4`, effective prefill compute `2,000 TFLOP/s`, decode step `15 ms` at batch size $B = 64$ → decode replica throughput $= \frac{64}{0.015\text{ s}} \approx \mathbf{4{,}267\text{ output tok/s}}$).

Compute GPU-replica-seconds consumed per request for two real production workloads:

### Workload A — Enterprise RAG (`P = 8,000` input tokens, `O = 200` output tokens)
- **Prefill work per request:** $\frac{2 \times 70\text{B} \times 8{,}000}{2{,}000\text{ TFLOP/s}} = \mathbf{0.56\text{ P-replica-sec}}$ (throughput: `1.79 req/s` per P replica).
- **Decode work per request:** $\frac{200\text{ tok}}{4{,}267\text{ tok/s}} = \mathbf{0.047\text{ D-replica-sec}}$ (throughput: `21.3 req/s` per D replica).
- **Balanced ratio (`P : D`):** $\frac{0.56}{0.047} \approx \mathbf{12\text{P} : 1\text{D}}$! Almost the entire fleet must be prefill GPUs; a 1:1 split would leave decode 92% idle.

### Workload B — Reasoning / Chain-of-Thought (`P = 500` input tokens, `O = 4,000` output tokens)
- **Prefill work per request:** $\frac{2 \times 70\text{B} \times 500}{2{,}000\text{ TFLOP/s}} = \mathbf{0.035\text{ P-replica-sec}}$ (`28.6 req/s` per P replica).
- **Decode work per request:** $\frac{4{,}000\text{ tok}}{4{,}267\text{ tok/s}} = \mathbf{0.937\text{ D-replica-sec}}$ (`1.07 req/s` per D replica).
- **Balanced ratio (`P : D`):** $\frac{0.035}{0.937} \approx \mathbf{1\text{P} : 27\text{D}}$! Almost the entire fleet must be decode GPUs.

In practice, because real traffic mixes short and long requests throughout the day, platforms like NVIDIA Dynamo dynamically adjust the `xP : yD` ratio (even converting idle P workers to D workers and vice versa) using each pool's live queue depth and KV utilization.

## 4. Goodput and the Disaggregation Crossover

A server reporting "10,000 tokens/sec" at a `5 s` TTFT and `200 ms` TPOT fails interactive chat. Production serving optimizes **goodput**: the maximum request rate (or token rate) that **simultaneously satisfies both TTFT and TPOT SLOs** (for example, p99 TTFT $< 500\text{ ms}$ and p99 TPOT $< 40\text{ ms}$).

| Regime | Colocated chunked prefill | Disaggregated `P` + `D` |
| --- | --- | --- |
| **Short prompts (`< 512` tok) or small cluster (1–2 nodes)** | **Wins** — simpler ops, zero KV transfer latency, tiny interference | Overkill; extra routing and transfer complexity for little gain |
| **Long prompts (`4k–128k`) + strict TTFT & TPOT SLOs + NVLink / 400G RDMA** | TPOT degrades whenever long prefills arrive; forces symmetric scaling | **Wins decisively** — isolates SLOs, optimizes TP/batch independently, maximizes goodput per GPU dollar |
| **Slow inter-node Ethernet (`10–25 Gb/s`) without intra-node NVLink split** | **Wins** — `10.5 GB` transfer over 25 Gb/s takes `3.4 s`, worse than colocation | Transfer latency exceeds the interference it removes |

Disaggregation wins whenever **exposed KV transfer time is much smaller than the prefill-decode interference delay it removes**—and workload prompt/output ratios benefit from independent `xP : yD` scaling.

## Further Reading

- Zhong et al., ["DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving"](https://arxiv.org/abs/2401.09670) (OSDI 2024).
- Google DeepMind, [*How to Scale Your Model*](https://jax-ml.github.io/scaling-book/) (inference roofline and disaggregated serving sizing).
- [NVIDIA Dynamo Documentation](https://docs.nvidia.com/dynamo/latest/) (disaggregated prefill/decode architecture and dynamic `xP:yD` scaling).

## Q&A

<!-- id: ds-llm-disagg-why -->
<details>
<summary>Why does DistServe separate prefill and decode onto different GPU pools?</summary>

Stops compute-heavy prefills from stalling concurrent decode steps, letting each pool tune independently.
</details>

<!-- id: des-case-llm-disagg-why p1 -->
<details>
<summary>Why disaggregate LLM prefill and decode onto separate GPU pools?</summary>

Prefill is compute-bound (TTFT) and decode is bandwidth-bound (TPOT); separation prevents prefill stalls.
</details>

<!-- id: ds-llm-disagg-when p1 -->
<details>
<summary>When does disaggregated prefill/decode pay off over colocated serving?</summary>

When NVLink/RDMA KV transfer time is much smaller than the interference delay it avoids.
</details>

<!-- id: ai-srv-goodput -->
<details>
<summary>What is goodput in LLM serving, and why does it beat raw tokens/second?</summary>

Maximum throughput that simultaneously satisfies both TTFT and TPOT latency SLOs.
</details>

<!-- id: ai-srv-disagg-autoscale p1 -->
<details>
<summary>Which separate metrics should autoscale disaggregated prefill vs. decode pools?</summary>

Prefill scales on queue depth and TTFT; decode scales on KV-cache HBM utilization and TPOT.
</details>

<!-- id: ai-srv-layerwise-kv-pipe p1 -->
<details>
<summary>How does layer-wise pipelined KV transfer hide almost all inter-node RDMA transfer latency in disaggregated serving?</summary>

Ships layer `i`'s KV blocks asynchronously while prefill computes layer `i + 1`, exposing only the final layer's transfer.
</details>

<!-- id: ai-srv-pd-ratio p1 -->
<details>
<summary>How does the optimal <code>P:D</code> GPU pool ratio shift between long-prompt RAG vs. long-output reasoning workloads?</summary>

RAG (`P ≫ O`) needs prefill-heavy ratios (e.g., `12P:1D`); reasoning (`O ≫ P`) needs decode-heavy ratios (e.g., `1P:27D`).
</details>

<!-- id: ai-srv-disagg-tp-asymmetry p1 -->
<details>
<summary>Why can disaggregated pools choose different Tensor Parallelism degrees for prefill vs. decode?</summary>

Prefill uses higher TP to slash single-prompt TTFT; decode uses lower TP and larger batches to maximize throughput per GPU.
</details>

<!-- id: ai-srv-disagg-colocated-wins p1 -->
<details>
<summary>In what two regimes does colocated chunked prefill beat disaggregated serving?</summary>

Short prompts / tiny clusters (minimal interference) or slow networks where KV transfer latency exceeds interference savings.
</details>

<!-- id: ai-srv-kv-size-70b-gqa p2 -->
<details>
<summary>Approximate KV-cache size per token (and for a 32k prompt) on Llama-3 70B GQA in BF16 (<code>L=80, H_kv=8, d_h=128</code>)?</summary>

`320 KiB/token`, totaling `~10.5 GB` for a 32,768-token prompt.
</details>

# GPU Memory and the Roofline Model

An NVIDIA H100 delivers nearly $1{,}000\text{ TFLOP/s}$ of dense BF16 compute, yet generating a single token from a 70B-parameter LLM still takes tens of milliseconds—running the tensor cores at less than $1\%$ utilization. The roofline model explains that gap quantitatively by pitting peak compute against memory bandwidth.

## 1. Starting From One Calculation: Why Decoding One LLM Token Is Slow

Suppose you serve a 70B-parameter model in BF16 ($2\text{ bytes}$ per parameter $= 140\text{ GB}$ of weights, sharded across two H100s with $6.7\text{ TB/s}$ aggregate HBM bandwidth) for a single user (`batch_size = 1`):

- Generating 1 output token multiplies every weight by one activation vector: $2 \times 70\times 10^9 = 140\text{ GFLOP}$ of math.
- At $1{,}980\text{ TFLOP/s}$ combined compute, that arithmetic should take $0.07\text{ ms}$.
- **Actual time**: streaming $140\text{ GB}$ of weights from HBM at $6.7\text{ TB/s}$ takes $140\text{ GB} / 6{,}700\text{ GB/s} \approx \mathbf{21\text{ ms}}$—**$300\times$ slower** than peak compute!

The GPU spends $99.7\%$ of its time waiting for weights to arrive from HBM.

## 2. CPU vs. GPU Architecture and Warp Divergence

CPUs and GPUs spend their transistor budgets on opposite goals:

| Dimension | CPU | GPU |
| --- | --- | --- |
| Primary optimization | **Single-thread latency** | **Aggregate throughput** |
| Die area goes to | Huge L1/L2/L3 caches, branch predictors, deep out-of-order ROBs | Thousands of simple ALUs / tensor cores grouped into Streaming Multiprocessors (SMs) |
| How memory latency is hidden | Multi-level caches + speculation | Zero-cost switching among thousands of active threads (latency hiding) |
| Execution model | Independent instruction streams per core | **SIMT**: groups of 32 threads (**warps**) execute one shared instruction in lockstep |

Because all 32 threads in a warp share a single instruction fetch unit, **warp divergence** hurts GPU performance: if threads 0–15 take the `if` branch and threads 16–31 take the `else` branch, the SM must execute **both** paths sequentially (masking off inactive lanes on each pass), cutting throughput in half.

## 3. GPU Memory Hierarchy

Every step down from on-chip registers to network-attached peers drops bandwidth by roughly an order of magnitude:

```mermaid
flowchart TB
    R["Per-thread registers (fastest, on SM)"] --> S["Shared memory / L1 SRAM: ~100–250 KB per SM, tens of TB/s"]
    S --> L2["L2 cache: tens of MB"]
    L2 --> HBM["HBM / GDDR: 16–80+ GB (H100 ~3.35 TB/s, RTX 4080 ~717 GB/s)"]
    HBM --> NV["NVLink (peer GPUs): ~450 GB/s uni (~900 GB/s bi on H100)"]
    HBM --> PCIE["PCIe (host CPU): ~32 GB/s Gen4 x16, ~64 GB/s Gen5 x16"]
    PCIE --> HOST["Host DRAM"]
    HOST --> RDMA["RDMA NIC (other nodes): 400 Gb/s ≈ 50 GB/s uni"]
```

Notice the massive cliff between on-chip **SRAM** (tens of TB/s), **HBM** ($3.35\text{ TB/s}$ on H100), **NVLink** ($\sim 450\text{ GB/s}$ unidirectional), and **PCIe** ($\sim 32\text{ GB/s}$ Gen4 / $\sim 64\text{ GB/s}$ Gen5—$50\times$–$100\times$ slower than H100 HBM).

**Kernel fusion** exploits that cliff. Standard attention materializes the huge $N \times N$ attention score matrix to HBM, reads it back for softmax, writes it back to HBM, and reads it again to multiply by $V$. **FlashAttention** tiles $Q, K, V$ into fast on-chip **SRAM** and computes softmax online so the $N \times N$ intermediate matrix **never touches HBM**—running several times faster while performing the exact same (or slightly more) FLOPs.

## 4. The Roofline Model and Worked Arithmetic Intensity

**Arithmetic intensity** ($I$) is the ratio of floating-point work to memory traffic for a kernel:

$$I = \frac{\text{FLOPs performed}}{\text{Bytes moved from memory}} \quad \left[\frac{\text{FLOP}}{\text{byte}}\right]$$

A kernel's maximum attainable performance on a given hardware target is bounded by two ceilings—peak compute and memory bandwidth:

$$\text{Attainable FLOP/s} = \min\!\bigl(\text{Peak FLOP/s},\; I \times \text{Memory Bandwidth}\bigr)$$

The **ridge point** is the arithmetic intensity where those two ceilings meet:

$$I_{\text{ridge}} = \frac{\text{Peak FLOP/s}}{\text{Memory Bandwidth}}$$

- If $I < I_{\text{ridge}}$: the kernel is **memory-bandwidth-bound** (faster ALUs do nothing; only higher bandwidth, smaller types like FP8/INT4, kernel fusion, or higher reuse help).
- If $I \ge I_{\text{ridge}}$: the kernel is **compute-bound** (saturating tensor cores).

### Worked H100 ridge point and three kernels

For an NVIDIA H100 SXM ($990\text{ TFLOP/s}$ dense BF16, $3.35\text{ TB/s}$ HBM bandwidth):

$$I_{\text{ridge}} = \frac{990 \times 10^{12}\text{ FLOP/s}}{3.35 \times 10^{12}\text{ B/s}} \approx \mathbf{296\text{ FLOP/byte}}$$

Now compute $I$ for three fundamental kernels (BF16 = 2 bytes, FP32 = 4 bytes):

| Kernel | FLOPs | Bytes moved | Arithmetic intensity $I$ | H100 regime ($I_{\text{ridge}} \approx 300$) |
| --- | --- | --- | --- | --- |
| Elementwise vector add (`c = a + b`, FP32) | $n$ | $12n$ (read `a`, `b`; write `c`) | $0.083\text{ FLOP/B}$ | Severely **memory-bound** |
| Matrix × vector (**GEMV**, $n \times n$ BF16, batch $= 1$) | $2n^2$ | $\approx 2n^2$ (weights dominate) | $\approx 1\text{ FLOP/B}$ | Severely **memory-bound** |
| Matrix × matrix (**GEMM**, $n \times n$ BF16, $n = 4{,}096$) | $2n^3$ | $6n^2$ (read $A, B$; write $C$) | $n/3 \approx 1{,}365\text{ FLOP/B}$ | **Compute-bound** |

### Why LLM prefill, decode, and batching sit on opposite sides of the ridge

- **Prefill** processes all $S$ prompt tokens at once as a matrix multiplication ($S \times d$ times $d \times d$): a **GEMM** with high arithmetic intensity, quickly saturating H100 compute (**compute-bound**).
- **Decode** generates 1 token per request at a time—multiplying every weight matrix by a single vector: a **GEMV** with $I \approx 1\text{ FLOP/byte}$ (**memory-bound**).
- **Batching** $B$ concurrent requests together stacks $B$ token vectors into a $B \times d$ matrix, turning $B$ separate GEMVs into one **GEMM** that loads each weight byte from HBM **once** and reuses it across all $B$ requests—multiplying arithmetic intensity by $B$ (shifting rightward toward the ridge point of $\sim 300$) until either compute saturates or KV-cache capacity in HBM fills up.

## Further Reading

- Horace He, ["Making Deep Learning Go Brrrr From First Principles"](https://horace.io/brrr_intro.html) (compute, memory bandwidth, overhead, and kernel fusion).
- Tri Dao et al., *FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness* (2022).

## Q&A

<!-- id: arch-cpu-vs-gpu -->
<details>
<summary>CPU vs. GPU: what primary metric does each architecture optimize?</summary>

CPUs optimize single-thread latency (caches, speculation); GPUs optimize throughput (thousands of SIMT lanes).
</details>

<!-- id: arch-gpu-warp-divergence p1 -->
<details>
<summary>Why do divergent <code>if/else</code> branches hurt GPU warp performance?</summary>

All 32 warp threads share one instruction stream, so both branch paths execute sequentially with masked lanes.
</details>

<!-- id: arch-gpu-hbm-vs-pcie p2 -->
<details>
<summary>Approximate unidirectional bandwidths of H100 HBM, NVLink, and PCIe Gen4 x16?</summary>

~3.35 TB/s (HBM), ~450 GB/s (NVLink), and ~32 GB/s (PCIe Gen4; ~64 GB/s Gen5).
</details>

<!-- id: arch-gpu-sram-win p1 -->
<details>
<summary>How does FlashAttention speed up attention without doing fewer FLOPs?</summary>

It fuses attention so intermediate matrices stay in on-chip SRAM, avoiding slow HBM round-trips.
</details>

<!-- id: arch-roofline-intensity -->
<details>
<summary>How is arithmetic intensity defined in the roofline model?</summary>

FLOPs performed per byte moved from memory; low is memory-bound, high is compute-bound.
</details>

<!-- id: arch-roofline-ridge p1 -->
<details>
<summary>How is a hardware target's roofline ridge point calculated?</summary>

Peak FLOP/s divided by memory bandwidth: the intensity where kernels become compute-bound.
</details>

<!-- id: arch-roofline-h100-ridge p2 -->
<details>
<summary>Roughly what is an NVIDIA H100's dense BF16 roofline ridge point?</summary>

~300 FLOPs/byte (990 TFLOP/s divided by 3.35 TB/s HBM bandwidth).
</details>

<!-- id: arch-roofline-gemv-gemm p1 -->
<details>
<summary>Why is LLM decode memory-bound while prefill is compute-bound?</summary>

Decode is a GEMV (~1 FLOP/byte); prefill is a GEMM whose intensity scales with matrix size.
</details>

<!-- id: arch-roofline-batching p1 -->
<details>
<summary>Why does batching concurrent LLM decode requests improve GPU utilization?</summary>

It turns per-request GEMVs into a GEMM, reusing each loaded weight byte across requests.
</details>

<!-- id: arch-roofline-decode-70b p2 -->
<details>
<summary>70B BF16 model, batch 1, two H100s (6.7 TB/s total HBM): time per decode token?</summary>

About 21 ms: streaming 140 GB of weights dwarfs 0.07 ms of math.
</details>

<!-- id: arch-roofline-attainable p1 -->
<details>
<summary>Roofline formula for a kernel's attainable FLOP/s?</summary>

`min(peak FLOP/s, arithmetic intensity × memory bandwidth)`.
</details>

<!-- id: arch-roofline-vector-add p2 -->
<details>
<summary>Arithmetic intensity of FP32 <code>c = a + b</code>?</summary>

About 0.083 FLOP/byte: one FLOP per 12 bytes moved.
</details>

<!-- id: arch-roofline-gemm-intensity p2 -->
<details>
<summary>Arithmetic intensity of an <code>n × n</code> BF16 GEMM?</summary>

About `n/3` FLOP/byte: `2n³` FLOPs over `6n²` bytes.
</details>

<!-- id: arch-roofline-memory-bound-fix p1 -->
<details>
<summary>A kernel sits left of the ridge point. Which changes speed it up?</summary>

More bandwidth, smaller types (FP8/INT4), fusion, or more reuse; faster ALUs don't.
</details>

<!-- id: arch-gpu-latency-hiding p1 -->
<details>
<summary>How does a GPU hide memory latency without large caches?</summary>

It switches among thousands of resident threads at zero cost while others wait.
</details>

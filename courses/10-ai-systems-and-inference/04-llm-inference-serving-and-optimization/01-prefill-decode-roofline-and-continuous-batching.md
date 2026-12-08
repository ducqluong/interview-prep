# Prefill, Decode, Continuous Batching, and Chunked Prefill

Serving an LLM to interactive users forces two physically opposite workloads onto the same GPU: a compute-bound prompt ingestion phase and a memory-bandwidth-bound token generation phase. Tracing the roofline arithmetic, KV-cache capacity ceiling, iteration-level scheduler, preemption costs, and chunked prefill explains how single-replica engines like vLLM and SGLang multiply throughput without destroying tail latency.

## 1. Starting From One Prompt Freezing Fifty Users

A `4× H100` (`TP = 4`) replica serves Llama-3 70B in BF16 (`140 GB` weights across `320 GB` total HBM). Fifty active users are reading streamed responses at one token every `~15 ms`. Suddenly, User 51 submits a `32,768`-token document to summarize.

Prefill processes all $P$ prompt tokens in parallel, costing roughly $2 \times N \times P$ FLOPs:

$$2 \times 70 \times 10^9 \times 32{,}768 \approx 4.59 \times 10^{15}\text{ FLOPs}$$

At an effective `2,000 TFLOP/s` (`500 TFLOP/s` × 4 GPUs), that single prompt consumes **2.3 seconds** of uninterrupted compute. Running it as one step freezes all 50 decode streams for `2.3 s`—spiking every user's time per output token (TPOT) from `15 ms` to `2,300 ms`. This is **prefill-decode interference**.

## 2. Prefill vs. Decode on the H100 Roofline

Every request passes through two distinct phases:

| Phase | Work performed | Kernel shape | Hardware bottleneck | User-facing SLO |
| --- | --- | --- | --- | --- |
| **Prefill** | Process all $P$ prompt tokens in parallel and populate KV cache | Matrix × matrix (**GEMM**) | **Compute** (tensor cores) | **TTFT** (Time to First Token) |
| **Decode** | Generate one new token per active sequence and append its K/V | Matrix × vector (**GEMV**) | **HBM bandwidth** & KV capacity | **TPOT** / **ITL** (Inter-Token Latency) |

### Decode roofline math and the batch-size lever

At every decode step, the GPUs stream **all 140 GB of model weights** from HBM to emit just **1 token** per active sequence. Across a batch of $B$ sequences (counting weights only; KV reads add on top at long context):

$$\text{Arithmetic intensity} \approx \frac{2 \times 70 \times 10^9 \times B\text{ FLOPs}}{140 \times 10^9\text{ B}} = B\text{ FLOPs/byte}$$

An H100's dense BF16 roofline ridge point is $\frac{989\text{ TFLOP/s}}{3.35\text{ TB/s}} \approx \mathbf{295\text{ FLOPs/byte}}$.
- At $B = 1$, arithmetic intensity is `1 FLOP/byte`—the tensor cores sit **99.7% idle**.
- Aggregate HBM bandwidth across `4× H100` (`4 × 3.35 = 13.4 TB/s`) sets a hard step-latency floor:

$$\frac{140\text{ GB}}{13.4\text{ TB/s}} \approx \mathbf{10.4\text{ ms}}$$

Whether the batch holds 1 user or 64 users, streaming the weights takes `~10.4 ms` (plus attention KV reads and `TP = 4` `AllReduce`s, putting real steps around `13–18 ms`). **Decode throughput therefore scales nearly linearly with batch size $B$** until $B$ approaches the ridge point (~200–300)—except HBM KV-cache capacity usually caps $B$ first.

### Concrete KV-capacity batch cap on 4× H100 (70B GQA)

Llama-3 70B has $L = 80$ layers, $H_{kv} = 8$ KV heads, $d_{\text{head}} = 128$, BF16 (`2 B`):

$$\text{KV per token} = 2 \times 80 \times 8 \times 128 \times 2\text{ B} = \mathbf{327{,}680\text{ B} \approx 320\text{ KiB}}$$

On `4× 80 GB = 320 GB` total HBM: subtract `140 GB` weights and `~30 GB` activations/CUDA overhead, leaving **`150 GB` for KV cache**:
- Total KV capacity: $\frac{150\text{ GiB}}{320\text{ KiB/tok}} \approx \mathbf{491{,}520\text{ tokens}}$.
- At average sequence length `4,096` tokens, max concurrent batch size is $B_{\max} = \lfloor 491{,}520 / 4{,}096 \rfloor = \mathbf{120\text{ sequences}}$.
- At average sequence length `32,768` tokens, $B_{\max}$ collapses to just **15 sequences**—slashing decode throughput by $8\times$ even though compute sits idle.

## 3. Static Batching vs. Continuous (Iteration-Level) Batching

Naive **static batching** forms a batch and holds every slot until the *longest* generation emits `<EOS>`:

| Decode step | Seq A (10 tokens) | Seq B (100 tokens) | Seq C (25 tokens) | Active slots |
| --- | --- | --- | --- | --- |
| `1..10` | generating | generating | generating | `3 / 3` |
| `11..25` | idle (waiting!) | generating | generating | `2 / 3` |
| `26..100` | idle | generating | idle (waiting!) | `1 / 3` |

For 75 steps, two-thirds of the batch sits empty while new requests wait in the queue.

**Continuous batching** (iteration-level scheduling, introduced by **Orca** and standard in vLLM/SGLang/TensorRT-LLM) invokes the scheduler at **every single forward iteration**: the instant Seq A emits `<EOS>` at step 10, its KV blocks return to the free pool and waiting Seq D joins the batch at step 11.

Trace a concrete scheduler loop with a `10`-block KV pool (`16` tokens/block) across 4 iterations:

| Step | Waiting queue | Running batch (KV blocks used) | Scheduler action | Free KV blocks after |
| --- | --- | --- | --- | --- |
| `t = 10` | `[D (3 blocks)]` | `A(3), B(4), C(2)` → `9/10` | `A` emits `<EOS>` → free `3` blocks (`4` free) | `4` |
| `t = 11` | `[]` | `B(4), C(2), D(3)` → `9/10` | Admit `D` immediately; run `B, C` decode + `D` prefill | `1` |
| `t = 12` | `[E (2 blocks)]` | `B(5), C(2), D(3)` → `10/10` | `B` crosses 16-token boundary → allocates last free block; `E` stays queued | `0` |
| `t = 13` | `[E (2 blocks)]` | `C(3), D(3)` → **`B` preempted!** | `C` needs a new block at `0` free → preempt lowest-priority (`D` or `B`) to free blocks | `3` |

Continuous batching multiplies throughput several-fold with zero change to model outputs—and immediately exposes the next failure mode seen at `t = 13`: **KV exhaustion during decode**.

## 4. KV-Cache Preemption: Swap vs. Recompute

Output lengths are unknown at admission time, so concurrently growing sequences can consume every free KV block in HBM. When a running sequence needs a fresh block and `free_blocks == 0`, the scheduler must **preempt** a victim sequence (typically the most recently arrived, LIFO, to minimize wasted work).

Compare the two preemption mechanisms on a `4,096`-token victim sequence (`4,096 × 320 KiB = 1.31 GB` of KV cache) on our `4× H100` replica:

| Preemption strategy | Mechanism | Cost on a 4,096-token victim | When it wins |
| --- | --- | --- | --- |
| **Swap** | Copy victim KV blocks to pinned host DRAM over PCIe (`~32–64 GB/s` per GPU; `~128 GB/s` across 4 GPUs), then copy back later | Two-way PCIe transfer: `2 × 1.31 GB / 128 GB/s ≈ 20 ms` + consumes pinned host RAM | Very long sequences where prefill recompute would take hundreds of ms |
| **Recompute** | Discard victim KV blocks immediately; re-enqueue `original_prompt + generated_tokens` for prefill later | Extra prefill FLOPs: `2 × 70B × 4,096 / 2,000 TFLOP/s ≈ 287 ms` compute | Short sequences, or when host DRAM / PCIe is saturated (default in vLLM V1) |

Both strategies trigger sharp p99 **TPOT and TTFT spikes** because preempted requests stall and trigger bursty reloads or re-prefills. Production engines avoid this **preemption cliff** by capping KV HBM admission around ~90–95% utilization and offloading or shedding cold cached prefixes before free blocks hit zero.

## 5. Chunked Prefill (Sarathi-Serve): Taming Interference on One Replica

Return to our opening 32,768-token prompt freezing 50 decode users for `2.3 s`. **Chunked prefill** (introduced in **Sarathi-Serve**, now default in vLLM V1 and SGLang) enforces a fixed **per-step token budget** $T_{\text{budget}}$ (for example, `512` or `1,024` tokens per iteration):

1. First allocate `1` token of budget to every active decode sequence (50 decode sequences = `50` tokens).
2. Spend the remaining budget (`512 - 50 = 462` tokens) on the next slice of a waiting prefill prompt.
3. Run the 50 decode tokens and the 462 prefill chunk tokens in **one single fused forward pass** (a **stall-free hybrid batch**).

| Scheduling step | Fused batch (`T_budget = 512`) | Step latency | Decode users wait |
| --- | --- | --- | --- |
| Step 1 | 50 decode tokens + prefill chunk 1 (`462` tokens) | `~45 ms` | `~45 ms` (down from `2,300 ms`!) |
| Step 2 | 50 decode tokens + prefill chunk 2 (`462` tokens) | `~45 ms` | `~45 ms` |
| … | … | … | … |
| Step 71 | 50 decode tokens + final chunk (`428` tokens) | `~45 ms` | `~45 ms` |

### The hidden bonus and the remaining limit

- **Piggybacked weight reads:** Because the 50 decode tokens already had to stream all `140 GB` of weights out of HBM, fusing `462` prefill tokens into the same GEMM reuses those exact weight reads for free—pushing the batch above the H100's `~295 FLOPs/byte` ridge point so both decode and prefill run at high GPU utilization.
- **Tuning $T_{\text{budget}}$:** Larger chunks (`2,048` tokens) finish prefills faster (lower TTFT) but push step latency to `~150 ms` (hurting decode TPOT); smaller chunks (`256` tokens) protect decode TPOT (`~25 ms`) but stretch long-prompt TTFT and waste more attention overhead reading prior prefix KV blocks repeatedly per chunk (since chunk $k$ attends to all prior chunks $1 \dots k-1$).
- **What chunked prefill still cannot fix:** Decode TPOT still rises from `15 ms` to `~45 ms` whenever long prompts arrive, and both phases are forced to share the exact same GPU count and parallelism degree. Separating those SLOs completely requires **disaggregated prefill and decode**.

## Further Reading

- Google DeepMind, [*How to Scale Your Model*](https://jax-ml.github.io/scaling-book/) (inference roofline, prefill vs. decode, KV-cache sizing).
- Yu et al., ["Orca: A Distributed Serving System for Transformer-Based Generative Models"](https://www.usenix.org/conference/osdi22/presentation/yu) (OSDI 2022).
- Agrawal et al., ["Taming Throughput-Latency Tradeoff in LLM Inference with Sarathi-Serve"](https://arxiv.org/abs/2403.02310) (OSDI 2024, chunked prefill).

## Q&A

<!-- id: ds-llm-prefill-vs-decode -->
<details>
<summary>Prefill vs. decode in LLM inference: hardware bottleneck and user metric?</summary>

Prefill is compute-bound (GEMM) setting TTFT; decode is memory-bandwidth-bound (GEMV) setting TPOT.
</details>

<!-- id: ds-llm-decode-floor -->
<details>
<summary>A 70B FP16 model on 4 GPUs at 3.35 TB/s each: lower bound on one decode step?</summary>

About 10 ms: 140 GB of weights ÷ 13.4 TB/s.
</details>

<!-- id: ds-llm-decode-batch-cap -->
<details>
<summary>Why does KV-cache HBM capacity directly cap LLM decode throughput?</summary>

Memory-bound decode scales with batch size, which is capped by KV caches fitting in HBM.
</details>

<!-- id: ai-srv-decode-ai -->
<details>
<summary>For BF16 decode with batch size <code>B</code>, what is the approximate arithmetic intensity (weights only) in FLOPs/byte?</summary>

Approximately `B` FLOPs/byte (`2·N·B` FLOPs ÷ `2·N` weight bytes), staying memory-bound until `B` nears the ~295 H100 ridge point.
</details>

<!-- id: ds-llm-continuous-batching -->
<details>
<summary>How does Orca's continuous batching beat static batching?</summary>

Schedules at every token step, swapping in waiting requests the instant any sequence emits `<EOS>`.
</details>

<!-- id: ds-llm-preemption p1 -->
<details>
<summary>What causes sharp p99 TPOT/TTFT spikes in vLLM when active sequences fill HBM?</summary>

Preempting requests by swapping KV blocks to host RAM or evicting them for later recomputation.
</details>

<!-- id: des-case-llm-kv-preempt p1 -->
<details>
<summary>Why offload or shed cold KV prefixes before GPU HBM hits 95%?</summary>

Avoids decode preemption cliffs that trigger costly KV recomputation or host-RAM swaps.
</details>

<!-- id: ai-srv-swap-vs-recompute p1 -->
<details>
<summary>Under KV preemption, swap-to-host-RAM vs. recompute: what resource does each trade?</summary>

Swap pays two-way PCIe transfer latency; recompute discards KV blocks and pays extra prefill compute later.
</details>

<!-- id: ds-llm-prefill-stall p1 -->
<details>
<summary>A 32k-token prompt hits a 70B server running at 2 × 10^15 FLOPs/s. How long can it stall colocated decode?</summary>

About 2.3 s: 2 × 70B × 32,768 ≈ 4.6 × 10^15 FLOPs.
</details>

<!-- id: ds-llm-chunked-prefill -->
<details>
<summary>How does chunked prefill reduce prefill-decode interference on a single GPU?</summary>

Slices long prompts into small prefill chunks interleaved with decode steps to avoid long stalls.
</details>

<!-- id: ai-srv-chunk-piggyback p1 -->
<details>
<summary>What secondary efficiency gain does chunked prefill achieve by fusing a prefill chunk with a decode batch?</summary>

Amortizes the single HBM weight read across both the prefill chunk and active decode tokens.
</details>

<!-- id: ai-srv-chunk-budget-tradeoff p1 -->
<details>
<summary>In chunked prefill, what happens if you make the per-step token budget <code>T_budget</code> too small vs. too large?</summary>

Too large spikes decode TPOT; too small stretches long-prompt TTFT and repeatedly re-reads earlier chunks' KV blocks.
</details>

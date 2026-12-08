# CUDA Graphs and GPU Profiling (`nsys` and `ncu`)

A GPU executing 7B or 70B decode often finishes each small kernel in 5–15 microseconds—faster than Python and the CUDA driver can launch the next kernel from the CPU. When you open a profiler on an unoptimized inference loop, the GPU sits idle half the time waiting on the host. CUDA Graphs eliminate the CPU dispatch wall, and Nsight Systems (`nsys`) plus Nsight Compute (`ncu`) show you immediately whether a workload is CPU-bound, memory-bound, compute-bound, or stalled on communication.

## 1. Starting From a Timeline Mystery: 5 ms of GPU Work Taking 14 ms

Suppose a single decode step of a 7B model performs ~400 small CUDA kernels (RMSNorm, RoPE, QKV projections, paged attention, SwiGLU, residual adds, sampling) totaling **5 ms** of actual GPU execution time—yet wall-clock time per token measures **14 ms**.

Two CPU-side bottlenecks hide inside those missing 9 milliseconds:
1. **Kernel launch overhead (~10–25 µs per op in eager PyTorch):** Launching 400 separate Python/ATen ops burns `400 × 20 µs = 8 ms` of CPU time—the GPU finishes kernel `k` in 8 µs and sits completely empty for 12 µs waiting for the CPU to dispatch kernel `k + 1`.
2. **Accidental host-device synchronization:** Calling `loss.item()`, `tensor.cpu()`, `if (x > 0):` on a GPU tensor, or `torch.cuda.synchronize()` inside the loop forces the CPU to block until the entire GPU queue drains completely, creating a dead bubble on both CPU and GPU.

## 2. CUDA Graphs: Replaying 400 Kernels in One Launch

A **CUDA Graph** records a sequence of CUDA kernel launches and their exact memory addresses once during warmup, compiles the entire DAG into a single GPU-side command graph, and then replays all 400 kernels with **one single CPU call** (`graph.replay()` — ~5 µs total):

```mermaid
flowchart TB
    subgraph Eager["Eager PyTorch (CPU-bound gaps between tiny kernels)"]
        direction LR
        E1["K1 (8 µs)"] --- G1["idle (12 µs)"] --- E2["K2 (8 µs)"] --- G2["idle (12 µs)"] --- E3["K3 (8 µs)"]
    end
    subgraph Graph["CUDA Graph Replay (1 CPU launch, back-to-back GPU kernels)"]
        direction LR
        C1["K1 (8 µs)"] --> C2["K2 (8 µs)"] --> C3["K3 (8 µs)"] --> C4["K4 (8 µs)"]
    end
```

### Hard constraints and how vLLM / SGLang handle dynamic batches

Because CUDA Graphs bake exact **pointer addresses, tensor shapes, and launch grids** into the recorded graph, a captured graph **cannot**:
- Allocate or free GPU memory dynamically (`cudaMalloc`).
- Change tensor shapes (e.g., batch size jumping from 5 to 6).
- Run host-side `if` branches that inspect GPU tensor values.

LLM serving batches change size on every decode step, so engines like vLLM, SGLang, and TensorRT-LLM solve this with two tricks:
1. **Static input buffers + bucketed batch graphs:** At startup, capture a fixed set of graphs for discrete batch sizes (e.g., `B ∈ {1, 2, 4, 8, 16, 24, 32, 48, 64, 128}`). At runtime, a batch of 11 sequences copies its token IDs and slot pointers into the pre-allocated `B = 16` static buffer (padding 5 dummy slots) and calls `graphs[16].replay()`.
2. **Piecewise CUDA Graphs:** When variable-length prefill/attention kernels cannot easily fit inside one monolithic graph, capture the static linear/MLP/norm blocks into CUDA Graphs and split only at the dynamic attention boundary.

Notice why CUDA Graphs matter most in **low-batch decode** (where kernels are tiny and CPU dispatch dominates) and barely matter in **long prefill** (where each GEMM lasts milliseconds, easily hiding 20 µs of CPU dispatch).

## 3. System-Level Profiling: Nsight Systems (`nsys`)

Always profile **top-down**: start with **Nsight Systems (`nsys`)** (or `torch.profiler`) to see the whole-system timeline across CPU threads, CUDA runtime calls, GPU kernels, DMA transfers, and NCCL collectives before zooming into any individual kernel.

```bash
nsys profile --trace=cuda,nvtx,osrt --cuda-graph-trace=node -o trace_decode python bench.py
```

Wrap logical phases (`prefill`, `decode_step`, `sampling`) with **NVTX ranges** (`torch.cuda.nvtx.range_push`) so the timeline labels each block cleanly. Read the four key rows on an `nsys` timeline:

| Symptom visible on `nsys` timeline | Root cause | Fix |
| --- | --- | --- |
| Wide empty white gaps between tiny GPU kernels while CPU thread is 100% busy in Python / `cudaLaunchKernel` | **CPU launch / dispatch bound** | Capture decode into **CUDA Graphs**; fuse elementwise ops (`torch.compile`) |
| CPU parked inside `cudaStreamSynchronize` while GPU finishes draining, then GPU sits idle | **Accidental host-device sync** (`.item()`, `.cpu()`, dynamic shape check) | Keep scalar decisions on GPU; move logging/checks async off the hot loop |
| `Memcpy H2D` / `D2H` blocks compute kernels instead of overlapping | **Pageable host memory** or using the default stream | Allocate **pinned host memory** (`pin_memory=True`) on a dedicated copy stream |
| Long `ncclKernel_AllReduce` bar on Ranks 0–6 while Rank 7 is still computing | **Rank skew / straggler** (uneven batch length, MoE routing skew, or throttled GPU) | Balance sequence lengths / tokens per rank; inspect Rank 7's kernels and clocks |

## 4. Kernel-Level Profiling: Nsight Compute (`ncu`)

Once `nsys` proves one specific GPU kernel dominates wall-clock time with no CPU gaps, inspect that single kernel with **Nsight Compute (`ncu`)**. (`ncu` replays the kernel many times to collect hardware performance counters—only ever run it on 1–2 targeted kernel launches, never a full training epoch.)

```bash
ncu --set full --kernel-name regex:flash_attn --launch-count 1 -o kernel_rep python bench.py
```

Focus on three sections of an `ncu` report:

1. **Speed of Light (SOL) — Compute % vs. Memory %:**
   - `Memory Throughput > 75%` and `Compute < 30%` → **HBM-bandwidth-bound** (fix via coalescing, shared-memory tiling, kernel fusion, or lower precision like FP8/INT4).
   - `Compute (Tensor/SM) > 75%` → **Compute-bound** (already near hardware peak; only algorithmic FLOP reduction or lower-precision Tensor Cores help).
   - **Both `< 40%`** → **Latency / occupancy / divergence bound** (too few warps, register spilling, heavy bank conflicts, or tiny grid under-filling SMs).
2. **Roofline chart:** Plots your exact kernel `(arithmetic intensity, achieved FLOP/s)` directly against the GPU's HBM ceiling and peak compute ceiling.
3. **Warp Stall Sampling** (why eligible warps could not issue an instruction):

| Dominant `ncu` warp stall reason | Meaning | Typical fix |
| --- | --- | --- |
| **Long Scoreboard** | Waiting for global HBM load (`LDG`) | Improve coalescing, tile into shared memory, increase occupancy, or prefetch asynchronously (`cp.async`/TMA) |
| **Short Scoreboard** | Waiting for shared memory (`LDS`) or special math pipeline | Eliminate shared-memory bank conflicts (`+1` padding), unroll loops to interleave independent instructions |
| **Barrier** | Waiting at `__syncthreads()` for slower warps in the block | Balance work evenly across threads; reduce warp divergence |
| **Wait / Math Pipe Throttle** | Execution pipeline saturated (healthy!) | Already compute-saturated |

## Further Reading

- *Programming Massively Parallel Processors*, 4th edition, [local](../../../resources/books/pmpp.pdf): §6.4–6.5 (checklist of optimizations and identifying your computation's bottleneck).
- [PyTorch Blog: Accelerating PyTorch with CUDA Graphs](https://pytorch.org/blog/accelerating-pytorch-with-cuda-graphs/).
- [NVIDIA Nsight Systems User Guide](https://docs.nvidia.com/nsight-systems/) and [Nsight Compute Kernel Profiling Guide](https://docs.nvidia.com/nsight-compute/ProfilingGuide/).
- [PyTorch Profiler Recipe](https://pytorch.org/tutorials/recipes/recipes/profiler_recipe.html).

## Q&A

<!-- id: ai-prof-cpu-launch-wall -->
<details>
<summary>Why can a 7B decode step with 5 ms of GPU math take 14 ms wall-clock in eager PyTorch?</summary>

Python and CUDA driver dispatch overhead (~10–25 µs per small kernel) leaves idle gaps on the GPU between kernels.
</details>

<!-- id: ai-prof-hidden-sync p1 -->
<details>
<summary>Why does calling <code>tensor.item()</code> or <code>if (gpu_tensor &gt; 0):</code> inside a hot GPU loop hurt throughput?</summary>

Forces an implicit host-device synchronization, draining the GPU pipeline and stalling both CPU and GPU.
</details>

<!-- id: ai-prof-cuda-graph-how p1 -->
<details>
<summary>How does a CUDA Graph eliminate CPU kernel-launch overhead?</summary>

Records a fixed sequence of kernel launches once and replays the entire DAG in one ~5 µs CPU call.
</details>

<!-- id: ai-prof-cuda-graph-limits p1 -->
<details>
<summary>What three runtime changes are forbidden inside a captured CUDA Graph?</summary>

Dynamic memory allocations (`cudaMalloc`), changing tensor shapes/addresses, and host-side data-dependent control flow.
</details>

<!-- id: ai-prof-vllm-buckets p1 -->
<details>
<summary>How do vLLM and SGLang use CUDA Graphs when LLM decode batch sizes change every step?</summary>

Pre-capture graphs for fixed bucket sizes (`1, 2, 4, 8, 16, …`) and pad dynamic batches into static input buffers.
</details>

<!-- id: ai-prof-graph-decode-vs-prefill p1 -->
<details>
<summary>Why do CUDA Graphs deliver huge speedups on low-batch decode but minimal gain on long prefill?</summary>

Decode kernels are tiny (microseconds) so CPU launch dominates; prefill GEMMs last milliseconds and already hide launch cost.
</details>

<!-- id: ai-prof-nsys-vs-ncu -->
<details>
<summary>Nsight Systems (<code>nsys</code>) vs. Nsight Compute (<code>ncu</code>): when do you use each?</summary>

`nsys` profiles whole-system CPU/GPU/NCCL timelines first; `ncu` deep-profiles one bottleneck GPU kernel's counters.
</details>

<!-- id: ai-prof-nsys-gaps p1 -->
<details>
<summary>Wide empty white gaps between short GPU kernels on an <code>nsys</code> timeline usually point to what bottleneck?</summary>

CPU dispatch overhead or an accidental host-device synchronization stalling kernel launches.
</details>

<!-- id: ai-prof-nsys-nccl-skew p1 -->
<details>
<summary>On an <code>nsys</code> trace, Ranks 0–6 spend long bars inside <code>ncclKernel_AllReduce</code> while Rank 7 computes. What is happening?</summary>

Rank skew (straggler)—Ranks 0–6 arrived early and are stalled waiting for Rank 7 to reach the collective.
</details>

<!-- id: ai-prof-ncu-sol-both-low p1 -->
<details>
<summary>In Nsight Compute, both Compute % and Memory % are below 40%. What regime is the kernel in?</summary>

Latency/occupancy/divergence bound—under-filled SMs, register spilling, bank conflicts, or too few active warps.
</details>

<!-- id: ai-prof-ncu-long-scoreboard p2 -->
<details>
<summary>What does a high <code>Long Scoreboard</code> warp stall percentage in Nsight Compute indicate?</summary>

Warps are stalled waiting on global HBM loads; fix via coalescing, SRAM tiling, prefetching, or more occupancy.
</details>

<!-- id: ai-prof-ncu-short-scoreboard p2 -->
<details>
<summary>What does a high <code>Short Scoreboard</code> warp stall percentage in Nsight Compute typically point to?</summary>

Waiting on shared-memory (`LDS`) or local math pipelines—often caused by shared-memory bank conflicts.
</details>

<!-- id: ai-prof-nvtx p2 -->
<details>
<summary>Why instrument PyTorch or C++ code with NVTX ranges before capturing an <code>nsys</code> trace?</summary>

Labels high-level logical phases (`prefill`, `decode`, `sampling`) directly onto the CPU/GPU timeline for fast diagnosis.
</details>

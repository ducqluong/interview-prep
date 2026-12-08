# CUDA Execution Model, Warps, and Occupancy

A modern GPU runs tens of thousands of threads simultaneously, yet none of those threads runs independently the way CPU threads do. Every GPU optimization—avoiding branch divergence, tuning block sizes, overlapping memory copies with math—comes directly from how CUDA maps logical threads onto Streaming Multiprocessors (SMs) and 32-thread warps.

## 1. Starting From One Kernel: Adding a Million Floats

Consider adding two 1-million-element arrays `c[i] = a[i] + b[i]` on a GPU:

```cpp
__global__ void vec_add(const float* a, const float* b, float* c, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) {
        c[i] = a[i] + b[i];
    }
}

// Host launch: 3,907 blocks × 256 threads = 1,000,192 threads
int threads = 256;
int blocks = (n + threads - 1) / threads;
vec_add<<<blocks, threads>>>(d_a, d_b, d_c, n);
```

There is no `for` loop inside `vec_add`. Instead, the host launches a **grid** of 3,907 **thread blocks**, each containing 256 **threads**. Each thread computes its own global index `i`, checks the bounds guard `if (i < n)` (needed because `3,907 × 256` exceeds `1,000,000` by 192 trailing threads), and executes one addition.

## 2. Grids, Thread Blocks, SMs, and Warps

CUDA separates the **logical hierarchy** you write from the **physical hardware** that executes it:

```mermaid
flowchart TB
    G["Grid (3,907 Thread Blocks)"] --> B0["Block 0 (256 threads)"]
    G --> B1["Block 1 (256 threads)"]
    B0 --> SM0["Scheduled onto one SM (stays there until done)"]
    SM0 --> W0["Warp 0: threads 0..31 (lockstep SIMT)"]
    SM0 --> W1["Warp 1: threads 32..63 (lockstep SIMT)"]
    SM0 --> W7["Warp 7: threads 224..255"]
```

- **Thread block → one SM:** When the GPU schedules a thread block onto a Streaming Multiprocessor (SM), all threads in that block live on that single SM until the block finishes. Because they share one SM, threads inside the same block can communicate through fast on-chip **shared memory** and synchronize with `__syncthreads()`.
- **Blocks are independent:** CUDA forbids synchronizing across arbitrary blocks inside a normal kernel. That constraint lets the hardware run blocks in any order and scale the exact same binary cleanly from a 16-SM laptop GPU to a 132-SM H100.
- **Warp (32 threads):** Once a block lands on an SM, the hardware partitions its threads into consecutive groups of **32 threads** called **warps** (threads `0..31`, `32..63`, …). The warp—not the individual thread—is the hardware's unit of scheduling and instruction issue.

Always size thread blocks as a multiple of **32** (commonly 128, 256, or 512). Launching 50 threads per block still consumes 2 full warps (64 lanes), leaving 14 lanes permanently idle on every instruction.

## 3. SIMT Lockstep and Warp Divergence

All 32 lanes of a warp share **one program counter** (or converged execution mask) and execute the same instruction at the same clock cycle on different registers—**SIMT (Single Instruction, Multiple Threads)**.

When threads inside the same warp take different sides of an `if / else`, the SM cannot execute both branches simultaneously. It serializes the branches using a 32-bit **active mask**, disabling inactive lanes during each pass:

```cpp
// Case A: diverges inside EVERY warp (even lanes vs. odd lanes)
if (threadIdx.x % 2 == 0) { work_a(); } else { work_b(); }

// Case B: diverges across warp boundary (Warp 0 takes A, Warp 1 takes B)
if (threadIdx.x < 32)     { work_a(); } else { work_b(); }
```

| Execution pass | Case A (Warp 0, lanes `0..31`) | Case B (Warp 0) | Case B (Warp 1) |
| --- | --- | --- | --- |
| Pass 1 (`work_a`) | `101010...10` (16 active, 16 masked idle) | `111111...11` (32 active) | skipped entirely |
| Pass 2 (`work_b`) | `010101...01` (16 active, 16 masked idle) | skipped entirely | `111111...11` (32 active) |
| Effective throughput | **50%** (both paths executed per warp) | **100%** | **100%** |

Branching is **free** whenever all 32 lanes of a warp agree on the same path (including the bounds check `if (i < n)` in `vec_add`, which never diverges here: `1,000,000` is a multiple of 32, so the 192 trailing threads fill 6 warps whose lanes all fail the check, and at most one warp in any grid straddles `n`). Divergence hurts only when branches split lanes *within* the same warp across long code paths.

## 4. Latency Hiding, Register Files, and Occupancy

Fetching data from GPU HBM takes roughly **400–600 clock cycles**. A CPU hides memory latency with huge multi-megabyte L1/L2 caches and speculative out-of-order execution. A GPU hides memory latency by keeping **dozens of warps resident on every SM** with all of their registers already allocated in a massive on-chip **register file** (65,536 32-bit registers = 256 KB per SM on NVIDIA Hopper/Ampere).

On every clock cycle, each SM's warp scheduler picks any resident warp whose operands are ready and issues its next instruction in **zero context-switch cycles** (nothing has to be saved to RAM because every resident warp owns its own dedicated slice of the register file). While Warp 0 stalls waiting 400 cycles for HBM, Warps 1–31 execute arithmetic back to back.

**Occupancy** is the ratio of active resident warps on an SM to the hardware maximum (typically 64 warps = 2,048 threads per SM):

$$\text{Occupancy} = \frac{\text{Active warps per SM}}{\text{Max warps per SM}}$$

Three finite per-SM resources cap how many blocks fit concurrently on an SM:

| SM resource (example: 2,048 max threads, 65,536 regs, 164 KB SRAM) | Kernel demand (256 threads/block) | Max concurrent blocks limited by this resource |
| --- | --- | --- |
| Max threads (`2,048`) | `256` threads/block | $2{,}048 / 256 = 8$ blocks |
| Register file (`65,536` 32-bit regs) | `64` regs/thread → `16,384` regs/block | $65{,}536 / 16{,}384 = \mathbf{4}$ **blocks** (caps occupancy at 50%) |
| Shared memory (`164 KB`) | `16 KB`/block | $\lfloor 164 / 16 \rfloor = 10$ blocks |

Here the register file is the **occupancy limiter**: only 4 blocks (1,024 threads = 32 warps → **50% occupancy**) fit on the SM.

**Crucial nuance: 100% occupancy is not always fastest.** Forcing a kernel down from 64 to 32 registers per thread (via `__launch_bounds__` or `-maxrregcount`) to double occupancy often causes **register spilling**—the compiler pushes evicted variables into "local memory," which physically lives in slow HBM! Many high-performance GEMM and FlashAttention kernels run at 25–50% occupancy while saturating tensor cores because each thread reuses rich register tiles without spilling.

## 5. Asynchronous Execution, CUDA Streams, and Pinned Memory

A kernel launch `vec_add<<<...>>>(...)` is **asynchronous**: the CPU appends a launch command to a GPU queue and returns to host code in a few microseconds while the GPU runs in the background.

A **CUDA stream** is an in-order FIFO command queue on the GPU:

- Operations in the **same stream** execute strictly in order (`H2D copy → kernel → D2H copy`).
- Operations in **different streams** can execute **concurrently** (overlapping data transfers on the PCIe DMA copy engine with arithmetic on the SMs, or overlapping NCCL communication with compute).
- **CUDA events** (`cudaEventRecord`, `cudaStreamWaitEvent`) synchronize one stream on another *entirely on the GPU* without stalling the host CPU (`cudaDeviceSynchronize` stalls the whole host and breaks pipelining).

```mermaid
sequenceDiagram
    participant S1 as Stream 1
    participant S2 as Stream 2
    Note over S1: H2D Chunk 1 (DMA)
    Note over S1: Kernel Chunk 1 (SMs)
    Note over S2: H2D Chunk 2 (DMA — overlaps Kernel 1!)
    Note over S1: D2H Chunk 1 (DMA — overlaps Kernel 2!)
    Note over S2: Kernel Chunk 2 (SMs)
```

Asynchronous DMA transfers require **pinned (page-locked) host memory** allocated via `cudaMallocHost`. Normal `malloc` memory is pageable—the OS can move or swap its physical pages at any time—so `cudaMemcpyAsync` on pageable memory silently stages through a synchronous CPU copy into an internal pinned bounce buffer, destroying stream overlap and halving PCIe throughput.

## Further Reading

- Wen-mei W. Hwu, David B. Kirk, and Izzat El Hajj, *Programming Massively Parallel Processors*, 4th edition, [local](../../../resources/books/pmpp.pdf): chapters 2 (§2.2, §2.4–2.6: CUDA kernels and threading), 3 (§3.1–3.2: multidimensional grids), 4 (GPU compute architecture, warps, control divergence, latency tolerance, resource partitioning, and occupancy), and 20 ("An introduction to CUDA streams").
- [NVIDIA CUDA C++ Programming Guide](https://docs.nvidia.com/cuda/cuda-c-programming-guide/): Programming Model (Blocks, Warps, SIMT), Hardware Implementation, Asynchronous Concurrent Execution.
- [CUDA C++ Best Practices Guide](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/): Execution Configuration, Occupancy, Pinned Memory.
- [Modal GPU Glossary](https://modal.com/gpu-glossary) (SM, warp, and CUDA execution model reference).

## Q&A

<!-- id: ai-cuda-warp-size -->
<details>
<summary>What is a CUDA warp, and how many threads does it contain on NVIDIA GPUs?</summary>

The hardware's lockstep SIMT scheduling unit of 32 consecutive threads sharing one instruction stream.
</details>

<!-- id: ai-cuda-block-sm -->
<details>
<summary>Why can threads inside one CUDA block share SRAM and call <code>__syncthreads()</code>, while different blocks cannot?</summary>

An entire block stays on one SM; blocks are independent so hardware can schedule them in any order.
</details>

<!-- id: ai-cuda-block-multiple p1 -->
<details>
<summary>Why should a CUDA thread block size always be a multiple of 32?</summary>

Hardware allocates full 32-thread warps, so non-multiples leave trailing lanes permanently idle.
</details>

<!-- id: ai-cuda-divergence-cost -->
<details>
<summary><code>if (threadIdx.x % 2 == 0)</code> vs. <code>if (threadIdx.x &lt; 32)</code>: which causes warp divergence?</summary>

`threadIdx.x % 2 == 0` splits every warp and serializes both paths; `< 32` aligns on a warp boundary.
</details>

<!-- id: ai-cuda-latency-hiding -->
<details>
<summary>How does a GPU hide 400–600 cycle HBM memory latency without huge per-core L1 caches?</summary>

Switches in zero cycles among dozens of resident warps whose registers stay live in the SM register file.
</details>

<!-- id: ai-cuda-zero-cycle-switch p1 -->
<details>
<summary>Why does switching between resident CUDA warps cost zero cycles compared to OS thread context switches?</summary>

Every resident warp owns a dedicated slice of the SM's register file, requiring no save/restore to RAM.
</details>

<!-- id: ai-cuda-occupancy-def -->
<details>
<summary>How is GPU SM occupancy defined?</summary>

Ratio of active resident warps on an SM to the SM's hardware maximum warp count.
</details>

<!-- id: ai-cuda-occupancy-limiters -->
<details>
<summary>What three per-SM hardware limits cap how many thread blocks run concurrently?</summary>

Maximum threads/warps per SM, total register file size, and available shared memory (SRAM).
</details>

<!-- id: ai-cuda-register-spill p1 -->
<details>
<summary>Why can forcing 100% occupancy by capping registers per thread make a CUDA kernel slower?</summary>

Triggers register spilling into local memory backed by slow HBM, destroying performance.
</details>

<!-- id: ai-cuda-async-launch p1 -->
<details>
<summary>Does a CUDA kernel launch block the host CPU until the GPU finishes?</summary>

No—it enqueues the command into a stream and returns to the host immediately.
</details>

<!-- id: ai-cuda-streams p1 -->
<details>
<summary>Operations in the same CUDA stream vs. different CUDA streams: how do they execute?</summary>

Same stream runs strictly FIFO in order; different streams can overlap DMA transfers with compute kernels.
</details>

<!-- id: ai-cuda-events p1 -->
<details>
<summary>Why use <code>cudaStreamWaitEvent</code> instead of <code>cudaDeviceSynchronize</code> to order two streams?</summary>

Synchronizes streams directly on the GPU without stalling the host CPU or breaking launch pipelining.
</details>

<!-- id: ai-cuda-pinned-mem p1 -->
<details>
<summary>Why does <code>cudaMemcpyAsync</code> require pinned (<code>cudaMallocHost</code>) host memory for true overlap?</summary>

DMA hardware needs non-pageable physical addresses; pageable memory forces a synchronous CPU bounce-buffer copy.
</details>

<!-- id: ai-cuda-bounds-guard p2 -->
<details>
<summary>Why does <code>if (i &lt; n)</code> cost almost nothing in divergence for any large <code>n</code>?</summary>

At most one warp straddles `n`; every other warp's lanes agree.
</details>

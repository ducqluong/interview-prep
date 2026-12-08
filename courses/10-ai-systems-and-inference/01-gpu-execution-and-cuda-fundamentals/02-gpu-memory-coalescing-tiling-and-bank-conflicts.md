# GPU Memory Coalescing, Tiling, and Bank Conflicts

Peak GPU compute is effortless to quote and hard to reach: most naive GPU kernels run at 5–10% of hardware speed because they waste HBM memory transactions, reread the same elements from global memory instead of on-chip shared memory, or serialize accesses onto one shared-memory bank. Three mechanical rules fix almost every memory-bound kernel.

## 1. Starting From a 6-Line Transpose That Runs 8× Too Slow

Transpose an $N \times N$ row-major float matrix (`out[col * N + row] = in[row * N + col]`):

```cpp
// Naive transpose: coalesced reads, STRIDED writes
__global__ void transpose_naive(const float* in, float* out, int N) {
    int col = blockIdx.x * blockDim.x + threadIdx.x;
    int row = blockIdx.y * blockDim.y + threadIdx.y;
    if (row < N && col < N) {
        out[col * N + row] = in[row * N + col];
    }
}
```

As `threadIdx.x` steps `0, 1, 2, ..., 31` across one warp:
- `in[row * N + col]` reads **32 consecutive floats** (128 contiguous bytes).
- `out[col * N + row]` writes floats separated by **`N * 4` bytes** (for $N = 4{,}096$, a 16 KB jump between adjacent threads!).

Moving the exact same bytes through a 32×32 on-chip **shared-memory tile**—so both global reads *and* global writes are contiguous—makes this transpose **$5\times$–$10\times$ faster** on the exact same GPU.

## 2. Global Memory Coalescing

GPU global memory (HBM/GDDR) serves memory in aligned **32-byte sectors** (four sectors form a 128-byte L1 cache line). When all 32 lanes of a warp execute a load or store instruction together, the memory controller inspects all 32 addresses and merges (**coalesces**) addresses falling into the same 32-byte sectors into the minimum number of HBM transactions:

| Warp access pattern (32 lanes × 4-byte `float` = 128 B) | Sectors fetched from HBM | Effective HBM bandwidth |
| --- | --- | --- |
| Contiguous (`a[tid]`, stride 1) | **4 sectors** (128 B fetched, 128 B used) | **100%** |
| Stride 2 (`a[tid * 2]`) | 8 sectors (256 B fetched, 128 B used) | 50% |
| Stride 32 (`a[tid * 32]`, column walk) | **32 sectors** (1,024 B fetched, 128 B used) | **12.5%** ($8\times$ wasted!) |

Every strided load pulls 28 unused bytes across HBM pins for every 4 useful bytes. Designing kernels so `threadIdx.x` always walks the innermost contiguous memory dimension (`stride = 1`) is the single highest-ROI GPU optimization.

## 3. Shared-Memory Tiling: Multiplying Arithmetic Intensity

On-chip **shared memory (SRAM)** lives directly inside each SM (~100–250 KB/SM) at **tens of TB/s** and ~20–30 cycles latency—roughly $10\times$ higher bandwidth and $20\times$ lower latency than HBM.

Watch what happens in naive matrix multiplication $C = A \times B$ for two $N \times N$ FP32 matrices ($N = 4{,}096$):

- Each output element $C[r][c]$ computes a dot product of length $N$ ($2N$ FLOPs), reading $N$ elements of $A$ and $N$ elements of $B$ from HBM ($8N$ bytes).
- Arithmetic intensity is only $2N / 8N = 0.25\text{ FLOP/byte}$ — completely HBM-bound! Every row of $A$ and column of $B$ is reread from HBM $N = 4{,}096$ separate times.

**Tiled GEMM** partitions $A$ and $B$ into $T \times T$ blocks (e.g., $T = 32$):

```mermaid
flowchart LR
    HBM["HBM (3.35 TB/s): Load 32×32 tile of A + 32×32 tile of B once"] --> SRAM["SM Shared Memory (tens of TB/s): __syncthreads()"]
    SRAM --> REG["Compute 32×32×32 = 32,768 FMAs (65,536 FLOPs) from SRAM/registers"]
    REG --> HBM
```

| Metric per $32 \times 32$ tile step (FP32) | Naive GEMM | Tiled GEMM ($T = 32$) |
| --- | --- | --- |
| FLOPs computed | $2 \times 32^3 = 65{,}536$ | $65{,}536$ |
| Bytes read from HBM | $2 \times 32^3 \times 4 = 262{,}144\text{ B}$ | $2 \times 32^2 \times 4 = 8{,}192\text{ B}$ |
| HBM arithmetic intensity | $0.25\text{ FLOP/B}$ | **$8.0\text{ FLOP/B}$ ($32\times$ higher!)** |

Each float loaded into shared memory is reused $T = 32$ times before being discarded. Real production GEMM kernels (cuBLAS, CUTLASS) add a second level of **register tiling** on top of shared-memory tiling (each thread computes an $8 \times 8$ output sub-tile in registers) plus Tensor Core MMA instructions, pushing arithmetic intensity past the H100's ~300 FLOP/byte ridge point.

## 4. Shared-Memory Bank Conflicts and `+1` Padding

Shared memory achieves its enormous bandwidth by splitting storage into **32 independent banks**, each 4 bytes wide. Word address $w$ maps to bank:

$$\text{bank}(w) = w \bmod 32$$

When 32 threads in a warp access **32 distinct banks** simultaneously (or all read the **exact same address**, which hardware serves via **broadcast**), the request completes in **1 clock cycle**. When $k$ threads access **different addresses mapped to the same bank**, hardware serializes them into **$k$ separate cycles**—a **$k$-way bank conflict**.

Look at what happens in a tiled transpose using `__shared__ float tile[32][32];`:

- **Row write** (`tile[ty][tx]` with `tx = 0..31`): addresses `0, 1, 2, ..., 31` hit banks `0, 1, 2, ..., 31` → **0 conflicts (1 cycle)**.
- **Column read** (`tile[tx][ty]` with `tx = 0..31`, fixed `ty = 0`): addresses `0, 32, 64, ..., 992` **all satisfy `(tx * 32) % 32 == 0`** → all 32 threads slam **Bank 0** → **32-way bank conflict (32× slower!)**.

The classic 1-character fix pads the inner dimension by 1: `__shared__ float tile[32][33];`.

| Lane `tx` | `tile[tx][0]` index (`stride 32`) | Bank (`stride 32`) | `tile[tx][0]` index (`stride 33`) | Bank (`stride 33`) |
| --- | --- | --- | --- | --- |
| `0` | `0` | `0` | `0` | `0` |
| `1` | `32` | `0` (conflict!) | `33` | `1` |
| `2` | `64` | `0` (conflict!) | `66` | `2` |
| `31` | `992` | `0` (32-way!) | `1023` | `31` |

Because `33 ≡ 1 (mod 32)`, column elements now skew across all 32 banks cleanly—turning a 32-cycle stall back into **1 cycle**.

## 5. Kernel Fusion and Triton

In eager PyTorch, writing a simple transformer residual block:

```python
y = layer_norm(gelu(x + bias))
```

launches **three separate CUDA kernels** (`add`, `gelu`, `layer_norm`). Each kernel reads the entire tensor from HBM, does 1–5 trivial FLOPs per element, and writes the entire tensor back to HBM—**6 full HBM passes** for work that needs only **2** (one read of `x`, one write of `y`).

**Kernel fusion** combines consecutive memory-bound operations into a single kernel that loads `x` once into registers/SRAM, computes `add → gelu → layer_norm` in place, and writes `y` to HBM once—cutting HBM traffic by $3\times$ and eliminating intermediate launch overhead. Modern stacks automate fusion through **`torch.compile` (TorchInductor)** and **Triton** (a Python-embedded block-level GPU language where you write tiled SRAM/register algorithms while the compiler handles coalescing, shared-memory layout, and bank-conflict avoidance automatically).

## Further Reading

- *Programming Massively Parallel Processors*, 4th edition, [local](../../../resources/books/pmpp.pdf): chapter 5 (CUDA memory types, shared-memory tiling, tiled matrix multiplication, occupancy impact) and chapter 6 (§6.1 memory coalescing, §6.2 hiding memory latency, §6.3 thread coarsening).
- Mark Harris, ["An Efficient Matrix Transpose in CUDA C/C++"](https://developer.nvidia.com/blog/efficient-matrix-transpose-cuda-cc/) (coalescing and `+1` shared-memory padding).
- Simon Boehm, ["How to Optimize a CUDA Matmul Kernel for cuBLAS-like Performance"](https://siboehm.com/articles/22/CUDA-MMM) (step-by-step coalescing, SMEM tiling, and register tiling).
- [OpenAI Triton Documentation](https://triton-lang.org/) (fused softmax and matmul tutorials).

## Q&A

<!-- id: ai-cuda-coalescing -->
<details>
<summary>What is global memory coalescing in CUDA, and what access pattern maximizes it?</summary>

Merging a warp's 32 loads/stores into minimal 32-byte HBM sectors when adjacent lanes access contiguous addresses (`stride = 1`).
</details>

<!-- id: ai-cuda-strided-waste p1 -->
<details>
<summary>What fraction of HBM bandwidth is wasted when 32 warp lanes read 4-byte floats at stride 32?</summary>

87.5% wasted (only 12.5% useful): pulls 32 separate 32-byte sectors (1,024 B) for 128 B of data.
</details>

<!-- id: ai-cuda-transpose-fix p1 -->
<details>
<summary>How does a shared-memory tile speed up a naive CUDA matrix transpose by 5–10×?</summary>

Reads rows coalesced into SRAM, transposes on chip, and writes columns coalesced back to HBM.
</details>

<!-- id: ai-cuda-tiling-reuse -->
<details>
<summary>In GEMM, by what factor does loading <code>T × T</code> tiles into shared memory cut HBM traffic?</summary>

By a factor of `T` (e.g., 32× fewer HBM reads for 32×32 tiles), raising arithmetic intensity by `T`.
</details>

<!-- id: ai-cuda-sram-banks p1 -->
<details>
<summary>How are NVIDIA shared-memory banks organized, and how does word address <code>w</code> map to a bank?</summary>

32 independent 4-byte-wide banks where word `w` maps to bank `w % 32`.
</details>

<!-- id: ai-cuda-bank-conflict p1 -->
<details>
<summary>What causes a shared-memory bank conflict, and what happens when all 32 lanes read the exact same address?</summary>

Different addresses hitting the same bank serialize; reading the exact same address is broadcast free in 1 cycle.
</details>

<!-- id: ai-cuda-bank-padding p1 -->
<details>
<summary>Why does changing <code>__shared__ float tile[32][32]</code> to <code>tile[32][33]</code> eliminate column bank conflicts?</summary>

Stride 33 mod 32 equals 1, spreading column elements evenly across all 32 banks instead of Bank 0.
</details>

<!-- id: ai-cuda-register-tiling p2 -->
<details>
<summary>Why do high-performance GEMM kernels add register tiling on top of shared-memory tiling?</summary>

Shared memory still bottlenecks tensor/ALU throughput; register sub-tiles reuse values at zero SRAM bandwidth cost.
</details>

<!-- id: ai-cuda-kernel-fusion -->
<details>
<summary>How does fusing <code>add → gelu → layernorm</code> into one kernel speed up eager PyTorch?</summary>

Eliminates intermediate HBM round-trips by keeping values in registers/SRAM between ops.
</details>

<!-- id: ai-cuda-fusion-regime -->
<details>
<summary>Which class of GPU operations benefits most from kernel fusion: memory-bound or compute-bound?</summary>

Memory-bound elementwise and reduction ops, where HBM read/write traffic dominates arithmetic time.
</details>

<!-- id: ai-cuda-triton-role p1 -->
<details>
<summary>What abstraction level does Triton expose compared to raw CUDA C++?</summary>

Programs at the thread-block tile level, letting the compiler manage coalescing and shared-memory bank layout.
</details>

<!-- id: ai-cuda-torch-compile -->
<details>
<summary>How does <code>torch.compile</code> (TorchInductor) accelerate PyTorch models without hand-written CUDA?</summary>

Captures the computation graph and auto-generates fused Triton/C++ kernels to cut HBM passes and launch overhead.
</details>

<!-- id: ai-cuda-sync-tile p1 -->
<details>
<summary>Why does tiled GEMM require two <code>__syncthreads()</code> calls per loop iteration?</summary>

First ensures tile loads finish before reading; second ensures reads finish before overwriting the tile next iteration.
</details>

<!-- id: ai-cuda-sector-size p2 -->
<details>
<summary>What is the minimum HBM memory transaction granularity (sector size) on modern NVIDIA GPUs?</summary>

32 bytes (four 32-byte sectors compose one 128-byte L1 cache line).
</details>

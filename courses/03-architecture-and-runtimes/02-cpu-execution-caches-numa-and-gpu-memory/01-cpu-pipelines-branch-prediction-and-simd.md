# CPU Pipelines, Branch Prediction, and SIMD

A modern CPU core ticks every $0.33\text{ ns}$ (3 GHz) and can retire four to eight instructions every single cycle—until an unpredictable `if` statement flushes the pipeline or a loop fails to vectorize. Understanding the fetch-decode-execute loop, out-of-order execution, branch predictors, and SIMD explains why two loops doing the exact same arithmetic can differ in speed by $5\times$–$10\times$.

## 1. Starting From a Benchmark Mystery: Sorted vs. Unsorted Arrays

Run the exact same C++ loop over an array of 100,000 random integers in `[0, 255]`, first unsorted and then sorted:

```cpp
long long sum = 0;
for (int i = 0; i < N; ++i) {
    if (a[i] >= 128) sum += a[i];
}
```

Both runs execute the exact same number of iterations, memory reads, and comparisons—yet the sorted array runs **$3\times$–$5\times$ faster**. The difference is not caching (both scan linearly). It is the CPU's **pipeline and branch predictor**.

## 2. Fetch-Decode-Execute, Registers, Cores, and SMT

At its core, a CPU executes a four-stage loop driven by the **Program Counter (PC)**, a register holding the address of the next machine instruction:

```mermaid
flowchart LR
    F["Fetch instruction at PC"] --> D["Decode opcode & operands"] --> E["Execute (ALU or Load/Store)"] --> W["Write result to register & advance PC"] --> F
```

- **Registers**: a few dozen tiny 64-bit storage slots built directly into the core (`rax`, `rdi`, `rcx` on x86-64; `x0`–`x30` on ARM64). ALUs operate only on registers—even `total += a[i]` compiles into a load from memory into a register followed by a register-to-register add:

```asm
mov  eax, DWORD PTR [rdi + rcx*4]   ; load a[i] into register eax
add  edx, eax                       ; total += eax
```

- **Cores vs. SMT (Hyper-Threading)**: a **core** is one complete execution engine with its own L1 cache and ALU pipelines; an 8-core CPU executes 8 independent instruction streams in parallel. **Simultaneous Multithreading (SMT)** duplicates only the architectural register state inside one core so two hardware threads can interleave onto shared execution units whenever one thread stalls on memory. Because both SMT threads compete for the same caches and ALUs, SMT yields far less than $2\times$ speedup (typically $1.15\times$–$1.3\times$). OS threads are software constructs scheduled onto these hardware threads by the kernel.

## 3. Pipelining, Out-of-Order Execution, and IPC

Running one instruction all the way from fetch to writeback before starting the next would leave 90% of the transistors idle. Modern CPUs combine three instruction-level parallelism mechanisms:

1. **Pipelining**: overlaps instructions like an assembly line—while instruction 1 executes, instruction 2 decodes, and instruction 3 fetches.
2. **Superscalar issue**: fetches, decodes, and executes **multiple** independent instructions per clock cycle across parallel ALUs and load/store units.
3. **Out-of-order (OoO) execution**: decodes instructions into a **Reorder Buffer (ROB)** and renames architectural registers onto hundreds of physical registers (eliminating false write-after-read / write-after-write hazards). Whenever an older instruction stalls waiting on RAM, the core executes dozens of independent younger instructions ahead of it and retires results in original program order so software sees sequential semantics.

**IPC (Instructions Per Cycle)** measures how effectively the pipeline stays full:

- Healthy compute-bound loops achieve **IPC $> 1$** (often $2$–$4$ on modern wide cores).
- **IPC well below $1$** (e.g., $0.3$) signals the core is spending most cycles stalled—almost always waiting on DRAM cache misses or branch mispredictions.

## 4. Branch Prediction and Branchless Code

An `if` statement breaks the pipeline: the CPU needs the address of the *next* instruction to fetch **15 cycles before** the condition `a[i] >= 128` finishes executing. Rather than stall on every branch, the CPU's **branch predictor** guesses the direction from recent branch history and executes speculatively down the predicted path.

- **Correct guess**: zero penalty; speculative results commit seamlessly.
- **Misprediction**: the core must **flush all speculative work** in the pipeline and restart fetching from the true target, wasting roughly **15–20 cycles** per mispredicted branch.

Now the opening mystery makes total sense:

| Input array | Branch pattern (`a[i] >= 128`) | Misprediction rate | Pipeline behavior |
| --- | --- | --- | --- |
| Sorted | `false, false, ..., true, true` (flips once) | $\approx 0\%$ | Runs at full superscalar speed |
| Unsorted random | Random 50/50 coin flip | $\approx 50\%$ | Flushes 15–20 cycles every second element |

### Removing mispredictions with branchless code

When data cannot be sorted and a hot branch is ~50/50 unpredictable, rewrite the condition as pure arithmetic or a conditional move (`cmov` on x86-64 / `csel` on ARM64) so there is no branch to mispredict:

```cpp
// Branchless: compiles to cmov/csel or mask-and-add; constant time on random data
for (int i = 0; i < N; ++i) {
    sum += (a[i] >= 128) ? a[i] : 0;  // or: sum += (a[i] >= 128) * a[i];
}
```

Branchless code trades away the branch predictor's fast path on predictable data (always evaluating both sides), so it wins specifically on **unpredictable** branches inside tight loops.

## 5. SIMD (Single Instruction, Multiple Data)

Ordinary scalar instructions operate on one number at a time. **SIMD** vector registers pack multiple numbers side by side and apply one instruction to every lane in a single cycle:

| Architecture / ISA | Register width | 32-bit `float`s per instruction | 8-bit bytes per instruction |
| --- | --- | --- | --- |
| ARM NEON (Apple Silicon, AWS Graviton) | 128 bits | 4 | 16 |
| x86-64 AVX2 | 256 bits | 8 | 32 |
| x86-64 AVX-512 | 512 bits | 16 | 64 |

At `-O2`/`-O3`, compilers **auto-vectorize** simple counted loops over contiguous arrays, giving a $4\times$–$8\times$ throughput jump automatically. Three loop patterns routinely block auto-vectorization:

1. **Unpredictable branches or early exits** inside the loop body (cannot execute lanes uniformly without masking).
2. **Opaque function calls** in another translation unit that the compiler cannot inline or prove side-effect-free.
3. **Pointer aliasing**: when two pointers `float* a` and `float* b` might overlap in memory (`a[i] = b[i - 1] + 1`), the compiler cannot safely load 8 elements in parallel unless you prove independence (`__restrict` or distinct arrays).

Inspecting hot loops in Compiler Explorer (`godbolt.org`) confirms immediately whether the compiler emitted vector instructions (`vaddps` / `fadd.4s`) or fell back to scalar code.

## Further Reading

- *Computer Systems: A Programmer's Perspective* (CS:APP), 3rd edition, [local](../../../resources/books/computer-systems.pdf): §1.4 (hardware organization), §4.4 (pipelining), §5.7 (modern out-of-order processors & branch prediction).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §6.3.1–6.3.7 (clock rate, pipeline, width, SMT, IPC).
- [Compiler Explorer](https://godbolt.org/).

## Q&A

<!-- id: arch-cpu-fetch-decode-execute p1 -->
<details>
<summary>What role does the program counter (PC) play in the CPU loop?</summary>

Holds the next instruction's address for fetch, advancing after decode and execute.
</details>

<!-- id: arch-cpu-registers p1 -->
<details>
<summary>Why must a value be loaded into a register before the CPU can add it?</summary>

ALUs operate only on registers; memory operands require a load instruction first.
</details>

<!-- id: arch-cpu-smt p1 -->
<details>
<summary>Why don't two SMT (Hyper-Threading) threads on one core run 2× faster?</summary>

They share one core's execution units and caches, only filling idle pipeline slots.
</details>

<!-- id: arch-cpu-ooo-rob p1 -->
<details>
<summary>How does out-of-order execution keep a CPU core busy when an instruction stalls on RAM?</summary>

Renames registers and executes independent younger instructions ahead of it, retiring results in program order.
</details>

<!-- id: arch-cpu-ipc p1 -->
<details>
<summary>What does an IPC well below 1 usually indicate?</summary>

The core is stalled, most often waiting on DRAM cache misses.
</details>

<!-- id: arch-cpu-branch-mispredict -->
<details>
<summary>Roughly how many CPU cycles does a branch misprediction waste?</summary>

About 15–20 cycles of flushed speculative pipeline work.
</details>

<!-- id: arch-cpu-sorted-faster -->
<details>
<summary>Why can summing elements above a threshold run several times faster on sorted data?</summary>

Sorted values make the branch predictable (all false, then all true), eliminating mispredictions.
</details>

<!-- id: arch-cpu-branchless p1 -->
<details>
<summary>How do you remove branch mispredictions in <code>if (x &gt; t) total += x;</code> on random data?</summary>

Write it branchless (`total += (x > t) * x;`) or sort first.
</details>

<!-- id: arch-cpu-simd p1 -->
<details>
<summary>How many 32-bit floats fit in one AVX2 vs. ARM NEON SIMD register?</summary>

8 floats in AVX2 (256-bit); 4 floats in ARM NEON (128-bit).
</details>

<!-- id: arch-cpu-autovec-blockers p2 -->
<details>
<summary>What three loop patterns typically stop the compiler from auto-vectorizing at <code>-O3</code>?</summary>

Unpredictable branches, opaque function calls, and pointers that might alias.
</details>

# Math for AI Systems: Tensors, Matmuls, Softmax, and Perplexity

AI infrastructure does not require abstract linear algebra proofs, eigenvalues, or measure theory—it requires fluency with five concrete operations: dot products, matrix multiplication shapes and FLOPs, multi-dimensional tensor memory strides, numerically stable softmax/perplexity, and the one-line gradient and rejection-sampling identities behind training memory and speculative decoding.

## 1. Vectors, Dot Products, and Similarity

A **vector** $a = [a_1, a_2, \dots, a_d]$ is a 1D array of $d$ numbers—for example, a token's 4,096-float hidden state or a document chunk's 768-float embedding.

The **dot product** multiplies matching positions and sums them into a single scalar:

$$a \cdot b = \sum_{i=1}^{d} a_i b_i$$

For $a = [2, 1, -1]$ and $b = [3, 0, 2]$: $a \cdot b = (2)(3) + (1)(0) + (-1)(2) = 6 + 0 - 2 = 4$.

Geometrically, $a \cdot b = \|a\| \, \|b\| \cos\theta$, where $\|a\| = \sqrt{\sum a_i^2}$ is the vector's length and $\theta$ is the angle between them:
- Vectors pointing in the **same direction** produce a large positive dot product.
- Perpendicular (unrelated) vectors give `0`.
- **Cosine similarity** divides out the lengths ($\cos\theta = \frac{a \cdot b}{\|a\|\|b\|}$), measuring pure directional alignment in $[-1, 1]$.

That single operation powers both **Transformer attention** (scoring how relevant past key $k_j$ is to current query $q_i$ via $q_i \cdot k_j$) and **RAG semantic search** (finding document embeddings with the highest dot product / cosine similarity to a query embedding).

## 2. Matrix Multiplication, Transpose, FLOPs, and Block Matmul

A **matrix** $A$ of shape $(M, K)$ is a 2D grid with $M$ rows and $K$ columns. Its **transpose** $A^T$ swaps rows and columns, giving shape $(K, M)$ where $(A^T)_{j,i} = A_{i,j}$.

Multiplying $A$ of shape $(M, K)$ by $B$ of shape $(K, N)$ produces $C = A B$ of shape $(M, N)$—the inner dimensions **must match** ($K = K$), and every output entry $C_{i,j}$ is the dot product of row $i$ of $A$ with column $j$ of $B$:

$$C_{i,j} = \sum_{k=1}^{K} A_{i,k} B_{k,j}$$

### Worked trace: `(2 × 3) × (3 × 2) → (2 × 2)`

Let $A = \begin{bmatrix} 1 & 2 & 0 \\ 3 & -1 & 4 \end{bmatrix}$ and $B = \begin{bmatrix} 2 & 1 \\ 0 & 3 \\ 5 & -2 \end{bmatrix}$:

| Output cell | Row of $A$ · Column of $B$ | Calculation | Value |
| --- | --- | --- | --- |
| $C_{0,0}$ | `[1, 2, 0] · [2, 0, 5]` | $1(2) + 2(0) + 0(5)$ | `2` |
| $C_{0,1}$ | `[1, 2, 0] · [1, 3, -2]` | $1(1) + 2(3) + 0(-2)$ | `7` |
| $C_{1,0}$ | `[3, -1, 4] · [2, 0, 5]` | $3(2) + (-1)(0) + 4(5)$ | `26` |
| $C_{1,1}$ | `[3, -1, 4] · [1, 3, -2]` | $3(1) + (-1)(3) + 4(-2)$ | `-8` |

### Exact FLOPs: `2 · M · K · N`

Each of the $M \cdot N$ output cells sums $K$ products—that is $K$ multiplications and $K$ additions = **$2K$ FLOPs per output cell**:

$$\text{GEMM FLOPs} = 2 M K N$$

Now watch how that single shape rule explains LLM inference:
- **Single-user decode (GEMV):** One token vector `(1, d)` times a `(d, d)` weight matrix ($M = 1, K = d, N = d$) does $2 d^2$ FLOPs while reading all $d^2$ weights from HBM once.
- **Batched decode or prefill (GEMM):** Stacking $B$ token vectors into `(B, d)` times `(d, d)` ($M = B$) performs $2 B d^2$ FLOPs while reading the exact same $d^2$ weight matrix **once**—multiplying arithmetic intensity by $B\times$.

### Block (partitioned) matrix multiplication

Matrix multiplication decomposes cleanly across sub-blocks. Split $A$ vertically into two column halves $[A_1 \mid A_2]$ and $B$ horizontally into two matching row halves $\begin{bmatrix} B_1 \\ B_2 \end{bmatrix}$:

$$[A_1 \mid A_2] \begin{bmatrix} B_1 \\ B_2 \end{bmatrix} = A_1 B_1 + A_2 B_2$$

Two pillars of GPU systems are literally this exact equation:
1. **CUDA shared-memory tiling:** Load one small tile $A_1, B_1$ into SRAM, accumulate $A_1 B_1$, then load $A_2, B_2$ and add $A_2 B_2$.
2. **Megatron Tensor Parallelism:** Put $A_1, B_1$ on GPU 0 and $A_2, B_2$ on GPU 1; each GPU computes its partial product independently, then a single `AllReduce` sums $A_1 B_1 + A_2 B_2$!

## 3. Multi-Dimensional Tensors and Flat Memory Strides

A **tensor** generalizes vectors (1D) and matrices (2D) to $N$ dimensions—for example, an attention tensor of shape `[B, H, S, d_head]`. GPU HBM is still a flat 1D array of bytes; a tensor maps multi-dimensional coordinates `(b, h, s, d)` onto a 1D element index via its **strides**:

$$\text{offset}(b, h, s, d) = b \cdot \text{stride}_0 + h \cdot \text{stride}_1 + s \cdot \text{stride}_2 + d \cdot \text{stride}_3$$

In standard **row-major (contiguous)** layout, the rightmost dimension has stride `1`, and each stride to the left is the product of all dimensions to its right. For shape `[2, 4, 8]` (2 batches, 4 rows, 8 cols):
- `strides = (32, 8, 1)`
- Element `(1, 2, 3)` sits at flat offset `1·32 + 2·8 + 3·1 = 51`.

Calling `x.transpose(1, 2)` in PyTorch does **not copy a single byte of HBM**—it returns a new metadata view with swapped shapes `[2, 8, 4]` and swapped strides `(32, 1, 8)`. Notice the rightmost stride is now `8`, not `1`: the tensor is **non-contiguous**. Passing a non-contiguous view into a CUDA kernel expecting stride-1 memory either forces an explicit `.contiguous()` copy in HBM or causes uncoalesced strided reads.

## 4. Low-Rank Factorization (Why LoRA Works)

A dense $d \times d$ weight matrix (e.g., $4{,}096 \times 4{,}096$) has $16{,}777{,}216$ entries. Its **rank** is the number of linearly independent rows or columns. Fine-tuning updates $\Delta W$ empirically lie near a tiny low-rank subspace ($r \ll d$, such as $r = 16$).

Instead of storing a full $(4{,}096 \times 4{,}096)$ delta matrix, **low-rank factorization** writes $\Delta W = A B$ where $A$ has shape $(4{,}096, 16)$ and $B$ has shape $(16, 4{,}096)$:

| Representation | Shape(s) | Parameter count | Memory (FP16) |
| --- | --- | --- | --- |
| Full weight update $\Delta W$ | `(4096, 4096)` | `16,777,216` | `33.6 MB` |
| LoRA pair $A, B$ ($r = 16$) | `(4096, 16)` + `(16, 4096)` | `131,072` (**128× smaller!**) | `0.26 MB` |

At runtime, computing $(x A) B$ (instead of forming the huge $A B$ matrix first) maps `(1, 4096) → (1, 16) → (1, 4096)`, cutting FLOPs by the same $128\times$ factor.

## 5. Numerically Stable Softmax, Cross-Entropy, and Perplexity

An LLM's final layer outputs raw unnormalized scores (**logits**) $z = [z_1, \dots, z_V]$ over the vocabulary. **Softmax** converts any vector of real numbers into a valid probability distribution summing to `1`:

$$p_i = \text{softmax}(z)_i = \frac{e^{z_i}}{\sum_{j=1}^{V} e^{z_j}}$$

### Why every implementation subtracts `max(z)`

In FP16, the largest finite number is `65,504` ($\approx e^{11.09}$). Evaluating naive `exp(20.0)` overflows to `+inf`, turning `inf / inf` into **`NaN`**! Subtracting the row maximum $m = \max_j z_j$ from every logit is algebraically identical—because multiplying top and bottom by $e^{-m}$ cancels out—while keeping every exponent $\le 0$ so $e^{z_i - m} \in (0, 1]$ can **never overflow**:

$$\frac{e^{z_i - m}}{\sum_j e^{z_j - m}} = \frac{e^{-m} e^{z_i}}{e^{-m} \sum_j e^{z_j}} = \frac{e^{z_i}}{\sum_j e^{z_j}}$$

### Cross-entropy loss and perplexity (evaluating quantization)

During training or evaluation, if the true next token $y$ received predicted probability $p(y)$, the **cross-entropy loss** (negative log-likelihood) is:

$$\mathcal{L} = -\ln p(y)$$

- Assigning $p(y) = 1.0$ gives $\mathcal{L} = 0$ (perfect prediction).
- Assigning $p(y) = 0.01$ gives $\mathcal{L} = 4.61$ (heavily penalized).

**Perplexity (PPL)** exponentiates the average cross-entropy loss across a validation corpus:

$$\text{PPL} = e^{\bar{\mathcal{L}}}$$

Perplexity has a concrete physical meaning: it is the model's **effective branching factor**—how many equally likely next tokens the model is choosing among on average. A model with $\text{PPL} = 5.2$ is as uncertain as rolling a 5-sided die at each token. When an inference engineer quantizes a 70B model to `INT4` or `FP8`, comparing baseline FP16 perplexity (`5.21`) against quantized perplexity (`5.26` = healthy vs. `14.8` = broken scale/outlier clipping) is the first sanity check for accuracy degradation.

## 6. Gradient Intuition and the Speculative Rejection Proof

Two short mathematical identities show up repeatedly in training and inference systems:

### Why backprop needs forward activations and costs `4ND` FLOPs

For a linear layer $Y = X W$ (where $X$ is input activations and $W$ is weights), given the upstream loss gradient $G = \frac{\partial \mathcal{L}}{\partial Y}$, the multivariable chain rule gives two matrix multiplications of the exact same size as forward:

$$\frac{\partial \mathcal{L}}{\partial W} = X^T G \quad (\text{weight gradient}), \qquad \frac{\partial \mathcal{L}}{\partial X} = G W^T \quad (\text{activation gradient to earlier layer})$$

- **Two matmuls instead of one** explains why backward costs **$4ND$ FLOPs** (double forward's $2ND$).
- The factor **$X^T$** in $\frac{\partial \mathcal{L}}{\partial W} = X^T G$ explains why training must either **keep forward activations $X$ in HBM** across all layers or recompute them via gradient checkpointing!

### Four-line proof that speculative decoding is lossless

Suppose the target model wants to emit token $x$ with probability $p(x)$, and the fast draft model proposes $x$ with probability $q(x)$. Speculative decoding accepts $x$ with probability $\min\!\bigl(1, \frac{p(x)}{q(x)}\bigr)$; if rejected (total rejection probability $\beta = 1 - \sum_y \min(p(y), q(y))$), it resamples from the normalized residual $r(x) = \frac{\max(0, p(x) - q(x))}{\beta}$.

The total probability that token $x$ is emitted equals `(accepted directly) + (draft rejected, then x resampled)`:

$$P(\text{emit } x) = q(x)\min\!\left(1, \frac{p(x)}{q(x)}\right) + \beta \cdot \frac{\max(0, p(x) - q(x))}{\beta} = \min(p(x), q(x)) + \max(0, p(x) - q(x)) = p(x)$$

Both cases ($p(x) \le q(x)$ and $p(x) > q(x)$) simplify identically to **$p(x)$**—proving speculative decoding never changes the target model's output distribution.

## Further Reading

- 3Blue1Brown, [*Essence of Linear Algebra*](https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab) (chapters 1–4 & 9: vectors, linear transformations, matrix multiplication, dot products).
- PyTorch documentation: [Tensor Views & Strides](https://pytorch.org/docs/stable/tensor_view.html) and Edward Z. Yang, ["PyTorch Internals"](https://blog.ezyang.com/2019/05/pytorch-internals/) (`Tensor` / `Storage` layout and strides).
- Leviathan et al., ["Fast Inference from Transformers via Speculative Decoding"](https://arxiv.org/abs/2211.17192) (Appendix A: rejection-sampling proof).

## Q&A

<!-- id: ai-math-dot-product p1 -->
<details>
<summary>What geometric quantity does the dot product <code>a · b</code> (and cosine similarity) measure in attention and RAG?</summary>

Directional alignment between two vectors (`‖a‖‖b‖ cos θ`); cosine similarity divides out lengths into `[-1, 1]`.
</details>

<!-- id: ai-math-gemm-flops -->
<details>
<summary>Output shape and exact FLOP count of multiplying an <code>(M, K)</code> matrix by a <code>(K, N)</code> matrix?</summary>

Shape `(M, N)` and `2 · M · K · N` FLOPs (`K` multiplies and `K` adds per output cell).
</details>

<!-- id: ai-math-block-matmul -->
<details>
<summary>How does block matrix multiplication <code>[A1 | A2] · [B1; B2] = A1B1 + A2B2</code> power both CUDA tiling and Megatron TP?</summary>

Splits inner dimension `K` into independent sub-products summed afterward (in SRAM for tiling, via `AllReduce` for TP).
</details>

<!-- id: ai-math-transpose-stride -->
<details>
<summary>Why is <code>x.transpose(1, 2)</code> zero-copy in PyTorch, and what does it change?</summary>

Swaps only tensor shape and stride metadata without moving HBM bytes, making the view non-contiguous.
</details>

<!-- id: ai-math-contiguous-cost p1 -->
<details>
<summary>Why does calling <code>.contiguous()</code> after a transpose allocate memory and copy bytes?</summary>

Reorders elements in HBM so the innermost dimension has stride 1 for coalesced GPU kernels.
</details>

<!-- id: ai-math-low-rank p1 -->
<details>
<summary>By what factor does rank-16 LoRA shrink a <code>4096 × 4096</code> weight update matrix?</summary>

128×: `4096×16 + 16×4096 = 131,072` parameters vs. `16,777,216` in the full matrix.
</details>

<!-- id: ai-math-lora-order p1 -->
<details>
<summary>When applying a LoRA adapter <code>x(AB)</code>, why compute <code>(xA)B</code> instead of forming <code>AB</code> first?</summary>

Projects through rank `r` first, cutting FLOPs by `O(d / r)` without materializing a `d × d` matrix.
</details>

<!-- id: ai-math-safe-softmax -->
<details>
<summary>Why does every GPU softmax implementation compute <code>exp(z − max(z))</code> instead of <code>exp(z)</code>?</summary>

Prevents `exp(z)` from overflowing FP16 (`max 65,504`) into `NaN`, while canceling `e^(−max)` leaves probabilities unchanged.
</details>

<!-- id: ai-math-cross-entropy p1 -->
<details>
<summary>Formula for next-token cross-entropy loss when the true token receives predicted probability <code>p(y)</code>?</summary>

`−ln p(y)`: zero at `p(y) = 1`, growing steeply as assigned probability drops toward zero.
</details>

<!-- id: ai-math-perplexity -->
<details>
<summary>How is perplexity (PPL) defined from cross-entropy loss, and what does a PPL of 5 mean?</summary>

`exp(average cross-entropy)`: the model's effective branching factor (~5 equally likely next tokens; spikes signal broken quantization).
</details>

<!-- id: ai-math-backprop-acts -->
<details>
<summary>From <code>dL/dW = Xᵀ · dL/dY</code>, why must training retain forward activations <code>X</code> across layers?</summary>

Computing each layer's weight gradient during backward directly requires that layer's saved forward input `X`.
</details>

<!-- id: ai-math-backprop-4nd p1 -->
<details>
<summary>Why does the backward pass of a linear layer <code>Y = XW</code> cost twice the FLOPs of the forward pass?</summary>

Requires two same-sized matmuls: `Xᵀ · G` for weight gradients and `G · Wᵀ` for activation gradients.
</details>

<!-- id: ai-math-spec-proof p2 -->
<details>
<summary>In the speculative decoding proof, what two probabilities sum to exact target probability <code>p(x)</code>?</summary>

Direct acceptance `min(p(x), q(x))` plus resampled residual `max(0, p(x) − q(x))`, which always equals `p(x)`.
</details>

# FlashAttention and KV-Cache Internals

Standard attention hits an HBM memory wall on long contexts during both training and prefill, while autoregressive decoding hits a second HBM wall storing every conversation's past keys and values. FlashAttention eliminates the $O(S^2)$ attention memory bottleneck with IO-aware SRAM tiling, and PagedAttention plus RadixAttention eliminate 60–80% of KV-cache fragmentation and redundant prefix work.

## 1. Starting From One Memory Wall: A 64 GB Attention Matrix for One Layer

Run standard eager attention `P = softmax(Q @ K.T / sqrt(d)); O = P @ V` on a single 32,768-token sequence ($B = 1$, $H = 32$ heads, $S = 32{,}768$, BF16 = 2 B):

$$\text{Size of } Q K^T = 32 \times 32{,}768 \times 32{,}768 \times 2\text{ B} = \mathbf{68.7\text{ GB}}$$

That is 68.7 GB of HBM allocated, written, reread for softmax, written again, and reread for $P V$—for **one single layer** of **one single sequence**! Even though the final output $O \in \mathbb{R}^{32 \times 32{,}768 \times 128}$ is only **268 MB**, materializing the $S \times S$ intermediate matrix to HBM blows past GPU memory and makes attention completely HBM-bandwidth-bound.

## 2. FlashAttention: IO-Aware Tiling and Online Softmax

If you could compute $\text{softmax}(Q K^T) V$ tile by tile inside fast on-chip **SRAM** (~200 KB/SM, tens of TB/s) without ever writing the $S \times S$ score matrix to HBM, attention HBM memory would collapse from **$O(S^2)$ to $O(S)$** and HBM traffic would drop by an order of magnitude.

One obstacle blocked naive tiling: **softmax needs the global maximum $m$ and global sum $\ell = \sum_j e^{x_j - m}$ across the entire row of length $S$** before you can normalize even the first element!

**Online safe softmax** solves this incrementally across tiles. Suppose a row of 4 scores arrives as two tiles: Tile 1 = `[2.0, 4.0]`, Tile 2 = `[6.0, 2.0]`:

| Step | Tile seen | Running max $m$ | Rescale factor $e^{m_{\text{old}} - m_{\text{new}}}$ | Running denominator $\ell$ |
| --- | --- | --- | --- | --- |
| After Tile 1 | `[2, 4]` | $m_1 = 4$ | — | $\ell_1 = e^{-2} + e^0 = 1.1353$ |
| After Tile 2 | `[6, 2]` | $m_2 = \max(4, 6) = 6$ | $e^{4 - 6} = e^{-2} = 0.1353$ | $\ell_2 = \ell_1 \cdot e^{-2} + (e^0 + e^{-4}) = 0.1536 + 1.0183 = \mathbf{1.1719}$ |

Check exact full-row softmax with global $m = 6$: $e^{-4} + e^{-2} + e^0 + e^{-4} = 0.0183 + 0.1353 + 1.0 + 0.0183 = \mathbf{1.1719}$ — **bit-for-bit mathematically exact** (no approximation!).

**FlashAttention** applies the exact same rescaling to the running output accumulator $O_i$ in SRAM:

```mermaid
flowchart LR
    HBM_IN["HBM: Q, K, V blocks"] -->|"load small Q_i, K_j, V_j tiles"| SRAM["SM SRAM (~200 KB): compute Q_i K_j^T, update online softmax (m_i, l_i), rescale & accumulate O_i"]
    SRAM -->|"never writes S×S to HBM; writes final O_i once"| HBM_OUT["HBM: Output O + tiny (m, l) stats"]
```

- **Forward:** Cuts HBM memory from $O(S^2)$ to **$O(S)$** and reduces HBM accesses by $\Theta(S^2 d^2 / M)$ where $M$ is SRAM size, speeding up attention $2\times$–$4\times$ even though total FLOPs are unchanged.
- **Backward:** Instead of saving the massive $S \times S$ attention matrix from forward, FlashAttention stores only the tiny per-row statistics $(m, \ell)$ ($O(S)$ bytes) and **recomputes** each attention tile on the fly in SRAM during backward—doing slightly *more* FLOPs to run **faster** by eliminating HBM round-trips.
- **FlashAttention-2 / 3:** Parallelizes across sequence-length blocks (not just batch × heads), minimizes non-matmul FLOPs, and on Hopper (H100) uses TMA async copies, warp specialization, and FP8 Tensor Cores.

## 3. Autoregressive Decoding and KV-Cache Math

During inference, a Transformer generates output one token at a time. To generate token $t$, every layer's attention compares token $t$'s new query vector $q_t$ against **all previous tokens' key and value vectors** $K_{1..t}, V_{1..t}$. Recomputing $K$ and $V$ for all $t - 1$ earlier tokens on every step would cost $O(t^2)$ projection work, so inference engines cache them in GPU HBM: the **KV cache**.

### Exact 70B sizing and GQA

First, size the weights of a 70B-parameter FP16 model (2 bytes/param) on H100 80 GB GPUs:

$$70 \times 10^9 \times 2\text{ B} = \mathbf{140\text{ GB of weights}}$$

Two 80 GB GPUs (160 GB) leave almost zero room for KV caches, so a standard production replica splits the 70B model across **4× H100 80 GB GPUs (`TP = 4`)** = 320 GB total, leaving **~180 GB** of HBM headroom for KV caches and activations.

Now size one sequence's KV cache of length $S$:

$$\text{KV bytes} = 2 \times L \times H_{\text{kv}} \times d_{\text{head}} \times b \times S$$

(Factor `2` for $K$ and $V$; $L$ layers; $H_{\text{kv}}$ key-value heads; $d_{\text{head}}$ head dimension; $b$ bytes per element.)

For a Llama-style 70B model ($L = 80$, $H_q = 64$, $H_{\text{kv}} = 8$ via **GQA**, $d_{\text{head}} = 128$, FP16 $b = 2$):

| Quantity | Calculation | Result |
| --- | --- | --- |
| Per token (with GQA, $H_{\text{kv}} = 8$) | $2 \times 80 \times 8 \times 128 \times 2\text{ B}$ | `327,680 B` $\approx$ **`320 KB/token`** |
| Per token (if MHA, $H_{\text{kv}} = 64$) | $8\times$ larger | `2.56 MB/token` |
| One 4,096-token conversation (GQA) | $4{,}096 \times 320\text{ KB}$ | $\approx 1.3\text{ GB}$ |
| One 32,768-token conversation (GQA) | $32{,}768 \times 320\text{ KB}$ | $\approx 10.7\text{ GB}$ |
| Total tokens fitting in 180 GB HBM | $180\text{ GB} / 320\text{ KB}$ | **$\approx 550{,}000$ tokens** (~134 chats at 4k, or ~16 at 32k) |

GQA shrinks the KV cache linearly in $H_{\text{kv}}$ ($8\times$ smaller here), directly multiplying the maximum batch size that fits in HBM.

## 4. PagedAttention (vLLM) and Copy-on-Write Prefixes

Early LLM servers allocated one **contiguous** HBM buffer per request sized for the maximum context limit (e.g., 4,096 tokens) because nobody knows in advance when a sequence will emit `<EOS>`:

| Request | Contiguous reservation | Actually generated | Wasted HBM |
| --- | --- | --- | --- |
| `R1` | 4,096 tokens | 600 | 3,496 tokens (85% wasted) |
| `R2` | 4,096 tokens | 1,200 | 2,896 tokens (71% wasted) |
| `R3` | 4,096 tokens | 300 | 3,796 tokens (93% wasted) |

Internal over-reservation plus external fragmentation threw away **60–80% of KV-cache HBM**, crippling decode batch size.

**PagedAttention (vLLM)** applies OS virtual-memory paging directly to GPU HBM:

- Divide KV HBM into fixed-size **physical KV blocks** (e.g., 16 tokens per block).
- Give each request a **block table** mapping its logical blocks (`0, 1, 2, …`) to arbitrary non-contiguous physical blocks anywhere in HBM.
- Allocate a fresh physical block **on demand** only when the request's last block fills.

| Request `R1` (38 tokens) | Logical block 0 | Logical block 1 | Logical block 2 |
| --- | --- | --- | --- |
| Physical block ID in HBM | `17` | `3` | `42` |
| Tokens stored | `0..15` (full) | `16..31` (full) | `32..37` (6 of 16 used) |

External fragmentation drops to **zero**, and internal waste shrinks to at most one half-full trailing block (< 4%), raising effective batch sizes several-fold.

### Copy-on-Write block sharing

Because logical blocks point to physical blocks via a table, multiple requests sharing an identical system prompt—or parallel beams of a beam search—simply point their block tables at the **same physical KV blocks** with a reference count (`ref_count > 1`). The moment one sequence appends a divergent token into a shared block, the engine copies only that single physical block and decrements the old ref count (**copy-on-write**, identical to OS `fork()`).

## 5. RadixAttention (SGLang): Prefix Caching Across Requests

In multi-turn chat, agents, and tool-calling pipelines, consecutive requests repeatedly resend the exact same system prompt and prior conversation turns. Freeing a request's KV blocks the instant it finishes forces the next turn to recompute the entire prefix from scratch.

**RadixAttention (SGLang)** retains finished KV blocks in GPU HBM indexed by a **token-keyed radix tree** (compressed prefix trie) with an **LRU eviction policy**:

| Incoming request | Longest cached prefix in radix tree | Prefill actually computed |
| --- | --- | --- |
| `[sys] [turn 1] [turn 2]` | `[sys] [turn 1]` (already cached) | Only `[turn 2]` |
| `[sys] [new question]` | `[sys]` (already cached) | Only `[new question]` |

When HBM fills, RadixAttention evicts unused **leaf** nodes in LRU order while keeping hot shared roots (like a 4,000-token system prompt) pinned in HBM—slashing TTFT and freeing prefill compute across multi-turn and agentic workloads.

## Further Reading

- Dao et al., ["FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness"](https://arxiv.org/abs/2205.14135) (NeurIPS 2022), [FlashAttention-2](https://arxiv.org/abs/2307.08691), and [FlashAttention-3](https://arxiv.org/abs/2407.08608).
- Kwon et al., ["Efficient Memory Management for Large Language Model Serving with PagedAttention"](https://arxiv.org/abs/2309.06180) (SOSP 2023, vLLM).
- Zheng et al., ["SGLang: Efficient Execution of Structured Language Model Programs"](https://arxiv.org/abs/2312.07104) (RadixAttention).
- Ye et al., ["FlashInfer: Efficient and Customizable Attention Engine for LLM Inference Serving"](https://arxiv.org/abs/2501.01005) (MLSys 2025: unified block-sparse KV layouts and decode-phase attention).

## Q&A

<!-- id: ai-attn-hbm-wall p1 -->
<details>
<summary>How big is one layer's naive FP16 <code>QK^T</code> matrix for 32 heads at sequence length 32,768?</summary>

68.7 GB (`32 × 32,768² × 2 B`), blowing past HBM even though the output is only 268 MB.
</details>

<!-- id: ai-attn-flash-memory -->
<details>
<summary>How does FlashAttention reduce attention HBM memory complexity from <code>O(S²)</code> to <code>O(S)</code>?</summary>

Tiles `Q`, `K`, `V` into on-chip SRAM and computes softmax online, never materializing `S × S` in HBM.
</details>

<!-- id: ai-attn-online-softmax -->
<details>
<summary>How does online safe softmax stay exact across tiles without knowing the row's global max upfront?</summary>

Tracks running max `m` and sum `l`, rescaling earlier sums and outputs by `exp(m_old - m_new)` when `m` grows.
</details>

<!-- id: ai-attn-flash-exact -->
<details>
<summary>Is FlashAttention an approximation of standard attention or mathematically exact?</summary>

Mathematically exact (up to normal floating-point rounding), with zero accuracy loss.
</details>

<!-- id: ai-attn-flash-backward p1 -->
<details>
<summary>Why is FlashAttention's backward pass faster even though it recomputes attention scores?</summary>

Recomputing in fast SRAM avoids saving and reloading the massive `O(S²)` matrix from slow HBM.
</details>

<!-- id: ai-attn-flash-stats p1 -->
<details>
<summary>What <code>O(S)</code> per-row statistics does FlashAttention save from forward for its backward pass?</summary>

The final row max `m` and softmax normalization sum `l` (logsumexp), not the `S × S` scores.
</details>

<!-- id: ai-attn-kv-why -->
<details>
<summary>What quadratic cost during autoregressive decoding does the KV cache eliminate?</summary>

Recomputing `K` and `V` projections for all `t − 1` prior tokens at every decode step `t`.
</details>

<!-- id: ai-attn-radix-evict p2 -->
<details>
<summary>When GPU HBM fills up, how does SGLang's RadixAttention evict cached KV prefix blocks?</summary>

Evicts unreferenced leaf nodes in LRU order, keeping hot shared prefix roots pinned in HBM.
</details>

<!-- id: des-case-llm-70b-gpus -->
<details>
<summary>How much HBM do FP16 weights for a 70B LLM need on H100 80 GB GPUs?</summary>

~140 GB for weights alone—requiring 4× H100 80 GB (TP=4) for KV-cache headroom.
</details>

<!-- id: ds-llm-kv-formula -->
<details>
<summary>What formula gives a single sequence's KV-cache bytes in GPU HBM?</summary>

`2 × layers × KV_heads × head_dim × bytes_per_elem × sequence_length`.
</details>

<!-- id: ds-llm-kv-per-token p1 -->
<details>
<summary>80 layers, 8 KV heads, head dim 128, FP16: KV-cache bytes per token?</summary>

About 320 KB: 2 × 80 × 8 × 128 × 2 bytes.
</details>

<!-- id: ds-llm-gqa-kv -->
<details>
<summary>How does Grouped-Query Attention (GQA) shrink KV-cache memory?</summary>

Shares fewer KV heads across query heads, linearly reducing `H_kv` in KV bytes.
</details>

<!-- id: ds-llm-paged-attention p1 -->
<details>
<summary>How does vLLM's PagedAttention eliminate 60–80% HBM KV-cache fragmentation?</summary>

Splits KV cache into fixed non-contiguous blocks allocated on demand via a per-request block table.
</details>

<!-- id: ds-llm-paged-cow p1 -->
<details>
<summary>How does PagedAttention share system-prompt or beam-search KV caches across requests?</summary>

Multiple block tables point to the same physical KV blocks using copy-on-write.
</details>

<!-- id: ds-llm-radix-attention p1 -->
<details>
<summary>How does SGLang's RadixAttention reuse KV prefixes across multi-turn requests?</summary>

Indexes cached KV blocks in a token-keyed radix tree with LRU eviction to skip matching prefill.
</details>

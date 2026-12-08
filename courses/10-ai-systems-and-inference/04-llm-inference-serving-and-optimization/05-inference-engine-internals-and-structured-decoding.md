# Inference Engine Runtime Internals and Structured Decoding

A GPU kernel can run at 90% of hardware speed and an LLM server can still stall at 40% GPU utilization if the surrounding CPU runtime—HTTP parsing, tokenization, scheduling, sampling, and JSON-schema validation—fights over Python's Global Interpreter Lock (GIL) or runs sequentially between decode steps. Modern inference engines (vLLM V1, SGLang, TensorRT-LLM, Dynamo) engineer the CPU control loop as carefully as the CUDA kernels.

## 1. Starting From a CPU Bottleneck: GPU Idle at 40% Under High QPS

Suppose you run a fast 8B quantized model (`~4 ms` per decode step) serving 300 concurrent SSE streams from a single Python process handling FastAPI HTTP, BPE tokenization/detokenization, scheduler block management, and PyTorch model execution:

- Detokenizing 300 streamed tokens per step + formatting 300 JSON SSE chunks + running Python scheduler dictionaries consumes **~6 ms of single-threaded GIL CPU time** between every GPU step.
- The GPU finishes in 4 ms and sits completely idle for 6 ms—capping utilization at `4 / 10 = 40%` no matter how fast your CUDA kernels are!

## 2. Multi-Process Engine Architecture (vLLM V1 / SGLang / Dynamo)

Production engines eliminate Python GIL contention by splitting the single process into **isolated processes connected by ZeroMQ (ZMQ) and POSIX shared memory**:

```mermaid
flowchart LR
    C["Clients (HTTP / SSE)"] --> API["Frontend / API Process (Rust / FastAPI asyncio: HTTP, tokenization, detokenization, SSE)"]
    API <-->|"ZeroMQ IPC (token IDs only)"| CORE["EngineCore / Scheduler Process (continuous batching, prefix tree, KV block tables)"]
    CORE <-->|"Shared memory / ZMQ"| W["GPU Worker Process(es) (CUDA Graphs, FlashAttention, GPU sampling)"]
```

| Process | Responsibility | Why isolated |
| --- | --- | --- |
| **API / Frontend** | HTTP/SSE framing, auth, token rate limits, BPE tokenization & incremental detokenization | High-QPS JSON/UTF-8 string work never steals GIL cycles from the GPU scheduling loop |
| **EngineCore / Scheduler** | Waiting/running queues, PagedAttention block tables, RadixAttention prefix tree, preemption | Tight deterministic C++/Rust/Python loop keeping batches full |
| **GPU Worker(s)** | Model forward pass (`TP` ranks), CUDA Graph replay, GPU-side sampling | Zero HTTP/string logic; runs back-to-back GPU steps |

Notice why detokenization is **incremental and stateful**: BPE tokens frequently split multi-byte UTF-8 characters (like emoji or accented characters) across two consecutive token IDs. The frontend keeps a tiny sliding window of trailing tokens per stream so it emits valid UTF-8 chunks without corrupting characters (`U+FFFD`).

## 3. Asynchronous Scheduling: Hiding CPU Step Overhead

Even with separated processes, a naive EngineCore still creates a bubble between steps:

1. Build step $t$ batch metadata on CPU (`0.8 ms`) → launch GPU step $t$ (`4 ms`) → wait for GPU step $t$'s sampled token IDs to return to CPU (`0.2 ms`) → check `<EOS>` and build step $t+1$ metadata (`0.8 ms`) → launch GPU step $t+1$.

That `1 ms` of sequential CPU prep between every 4 ms step wastes **20% of GPU throughput**.

**Asynchronous (overlapped) scheduling** pipelines CPU scheduling for step $t + 1$ **concurrently while the GPU executes step $t$**:
- As soon as GPU step $t$ is enqueued onto the CUDA stream, the CPU immediately assumes active sequences will continue (optimistically reserving 1 next-token slot) and prepares step $t+1$'s block tables and input buffers in parallel.
- Only when step $t$ completes on the GPU does the engine check `<EOS>` and release finished sequences on step $t + 2$ (at most 1 harmless dummy token discarded if a sequence finished).
- Result: GPU step $t+1$ launches **0 microseconds** after step $t$ finishes—erasing inter-step CPU bubbles completely.

## 4. GPU-Side Sampling Over Large Vocabularies

Modern LLMs have huge vocabularies (Llama-3: $V = 128{,}256$ tokens). At batch size $B = 128$, the final LM head produces an FP32 logits tensor of size:

$$128 \times 128{,}256 \times 4\text{ B} \approx \mathbf{65.7\text{ MB per decode step}}$$

Copying 65.7 MB over PCIe to the CPU on every single token step would blow away milliseconds of latency and choke CPU cores. Instead, production engines run the **entire sampling pipeline on GPU** and copy back only **one 4-byte `int32` token ID per sequence** (`128 × 4 B = 512 bytes`—**$128{,}000\times$ smaller**!):

1. **Penalties:** Apply repetition, frequency, and presence penalties to previously seen token logits.
2. **Temperature scaling:** Divide logits by $T$ ($z_i / T$; $T \to 0$ approaches greedy `argmax`, $T > 1$ flattens the distribution).
3. **Top-$k$ / Top-$p$ (nucleus) filtering:** Sort or threshold probabilities via fast fused GPU kernels (`FlashInfer` / CUB radix sort) so only the top-$k$ tokens or smallest prefix summing to cumulative probability $p$ remain.
4. **Multinomial draw:** Sample 1 token ID per sequence using a GPU RNG and transfer the tiny `[B]` integer vector to the host.

## 5. Structured / Constrained Decoding (JSON Schema & XGrammar)

Agentic applications rarely want free-form prose—they demand strict **JSON schemas, enums, or tool-call signatures** with zero parse failures.

**Constrained (guided) decoding** enforces a grammar during token sampling without re-training the model:
1. Compile the requested JSON schema / regex / Context-Free Grammar (CFG) into a **Finite-State Machine (FSM)** or pushdown automaton.
2. At each decode step, look up which of the $V = 128{,}256$ vocabulary tokens represent valid transitions from the sequence's current FSM state.
3. Produce a **vocabulary bitmask** (`128,256 bits = 16 KB` per sequence) and set logits of every disallowed token to $-\infty$ before softmax—guaranteeing 100% schema-valid output.

### Why naive constrained decoding stalls—and how XGrammar fixes it

Scanning 128,256 token strings against a regex/FSM on the CPU at every decode step takes **20–50 ms per token**—slower than running the 70B model itself!

Modern engines (**XGrammar**, **Outlines**, **llguidance**) reduce mask overhead to **< 50 microseconds** via three techniques:

| Optimization | Mechanism | Speedup |
| --- | --- | --- |
| **Precomputed adaptive token masks** | Split the 128k vocabulary into **context-independent tokens** (99%+ of tokens, whose validity depends only on the current FSM state and can be precompiled once into cached bitmasks) vs. **context-dependent tokens** (evaluated dynamically on the tiny remaining subset) | $>100\times$ faster mask generation |
| **Grammar cache** | Cache compiled FSMs by JSON schema hash across requests sharing the same tool definition | Zero compilation cost on repeat requests |
| **CPU-GPU overlap** | Advance the FSM and build step $t$'s 16 KB bitmask on CPU **while the GPU executes the 10 ms forward pass** for step $t$ | Mask arrives before sampling—**zero added wall-clock latency** |

## Further Reading

- [vLLM V1 Architecture Blog](https://blog.vllm.ai/2025/01/27/v1-alpha-release.html) (isolated API/EngineCore multiprocessing, zero-overhead scheduling).
- Dong et al., ["XGrammar: Flexible and Efficient Structured Generation Engine for Large Language Models"](https://arxiv.org/abs/2411.15100) (adaptive token masks & CPU-GPU overlap).
- Willard & Louf, ["Efficient Guided Generation for Large Language Models"](https://arxiv.org/abs/2307.09702) (Outlines FSM indexing).

## Q&A

<!-- id: ai-eng-gil-split p1 -->
<details>
<summary>Why do vLLM V1 and SGLang split HTTP/tokenization out of the EngineCore and GPU worker processes?</summary>

Prevents Python GIL contention from JSON/SSE and BPE string work from starving the GPU scheduling loop.
</details>

<!-- id: ai-eng-ipc-transport p2 -->
<details>
<summary>How do separated API frontend, EngineCore scheduler, and GPU worker processes exchange payloads with minimal overhead?</summary>

ZeroMQ IPC sockets and POSIX shared memory passing compact token IDs and metadata instead of raw strings.
</details>

<!-- id: ai-eng-utf8-detok p2 -->
<details>
<summary>Why must streaming LLM detokenizers maintain a small sliding token buffer per request?</summary>

BPE tokens can split multi-byte UTF-8 characters across adjacent tokens; buffering avoids emitting broken UTF-8 bytes.
</details>

<!-- id: ai-eng-async-sched p1 -->
<details>
<summary>How does asynchronous (overlapped) scheduling remove the CPU bubble between consecutive GPU decode steps?</summary>

Prepares step `t+1` block tables and inputs on CPU while the GPU executes step `t`, launching `t+1` immediately.
</details>

<!-- id: ai-eng-gpu-sampling p1 -->
<details>
<summary>Why run temperature, top-k, and top-p sampling on the GPU instead of copying logits to the CPU?</summary>

Avoids copying tens of MB of `[B, 128k]` FP32 logits over PCIe each step—transfers only one 4-byte token ID per sequence.
</details>

<!-- id: ai-eng-temp-topp -->
<details>
<summary>In LLM sampling, what do temperature and top-p (nucleus) sampling each control?</summary>

Temperature scales logit sharpness (`z / T`); top-p restricts sampling to the smallest token prefix whose cumulative probability reaches `p`.
</details>

<!-- id: ai-eng-constrained-mask -->
<details>
<summary>How does constrained (structured) decoding guarantee 100% valid JSON or tool-call output from an LLM?</summary>

Tracks an FSM/grammar state and sets logits of every vocabulary token violating the next valid transition to `-inf` before softmax.
</details>

<!-- id: ai-eng-naive-fsm-slow p1 -->
<details>
<summary>Why does naive per-step regex/FSM checking over a 128k vocabulary cripple decode TPOT?</summary>

Evaluating 128k candidate strings sequentially on CPU burns 20–50 ms/step, slower than the GPU forward pass itself.
</details>

<!-- id: ai-eng-xgrammar-split p1 -->
<details>
<summary>How does XGrammar cut constrained-decoding mask generation by over 100×?</summary>

Precomputes cached bitmasks for context-independent tokens (>99% of vocab), dynamically checking only the tiny context-dependent subset.
</details>

<!-- id: ai-eng-mask-overlap p2 -->
<details>
<summary>How do modern inference engines hide even the remaining ~50 µs of structured-decoding mask computation?</summary>

Run FSM advancement and mask construction on CPU concurrently while the GPU executes the model's forward pass.
</details>

<!-- id: ai-eng-bitmask-size p2 -->
<details>
<summary>How large is one sequence's vocabulary validity bitmask for a 128k-token vocabulary?</summary>

16 KB (`128,000 bits / 8`), tiny enough to transfer and apply on GPU in microseconds.
</details>

<!-- id: ai-eng-grammar-cache p2 -->
<details>
<summary>Why cache compiled grammar FSMs keyed by JSON schema hash across requests?</summary>

Eliminates repeated schema-to-FSM compilation latency when thousands of agent calls share the same tool definitions.
</details>

<!-- id: ai-eng-optimistic-eos p2 -->
<details>
<summary>Under asynchronous scheduling, what happens if a sequence emits <code>&lt;EOS&gt;</code> during step <code>t</code> while step <code>t+1</code> is already queued?</summary>

At most one extra token is discarded and the sequence's KV blocks release on step `t+2`.
</details>

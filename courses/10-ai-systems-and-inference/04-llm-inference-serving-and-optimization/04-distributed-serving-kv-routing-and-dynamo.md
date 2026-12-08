# Distributed LLM Serving, KV-Aware Routing, and NVIDIA Dynamo

Scaling from a single engine replica to a multi-node disaggregated serving fleet introduces four distributed-systems problems specific to LLM inference: token-budget admission control, KV-aware prefix routing that avoids hot-spotting, zero-copy KV transfers across GPU/DRAM/NVMe tiers where offload bandwidth must beat prefill recomputation, and transparent mid-stream recovery when a decode worker crashes.

## 1. Starting From a Mid-Stream Crash at Token 142

A user sends `POST /v1/chat/completions` (`stream: true`) with an `8,000`-token system prompt plus conversation history. A prefill worker computes its KV cache (`2.6 GB` on 70B GQA) and hands it to Decode Worker 7. Decode Worker 7 streams tokens `1..142` back to the client over Server-Sent Events (SSE)—and then hits an uncorrectable GPU Xid 79 error and drops off the PCIe bus.

A naive stateless HTTP proxy immediately resets the TCP stream mid-sentence, forcing the client to fail or replay the entire request from scratch. Production serving control planes—such as **NVIDIA Dynamo**—combine four layers (token gateway, KV-aware router, NIXL transfer plane, and stateful stream migration) so multi-node fleets stay fast *and* resilient.

## 2. Token-Based Admission Control and Rate Limiting

Traditional requests-per-second (RPS) rate limits fail completely for LLM APIs: one `16,384`-token agent prompt consumes **~300× more prefill compute and KV-cache HBM** than a `50`-token chat message.

LLM gateways enforce two orthogonal controls:
1. **Per-tenant token budgets (TPM):** Reserve estimated input tokens at admission (fast CPU tokenization) plus a provisional output allowance, then **reconcile** actual generated output tokens back to the token bucket when `<EOS>` arrives—paired with a max concurrent-streams cap so one tenant cannot pin every decode slot.
2. **Load-aware admission shedding:** Track live prefill queue wait and decode KV-cache HBM utilization across pools. Reject excess requests immediately with HTTP `429 Too Many Requests` + `Retry-After` *before* queue wait breaks the TTFT SLO or decode HBM hits the ~90–95% preemption cliff.

## 3. KV-Aware Prefix Routing Internals

In multi-turn chat, coding assistants, and enterprise agents, consecutive requests reuse thousands of prefix tokens. Round-robin or least-connections load balancers scatter turns across random workers—turning a `90%` prefix-cache hit rate into `1 / N` and burning GPU compute re-prefilling the same system prompt over and over.

### Chained prefix-block hashing

Suppose a KV block holds `B = 16` tokens. Why can't the router hash each 16-token block independently? Because causal attention makes block 2's KV values depend on **every preceding token in blocks 0 and 1**. Two prompts with identical tokens in block 2 but different tokens in block 0 have *completely different* KV tensors for block 2!

Workers and the KV-aware router therefore compute a **chained hash** per block (identical to a Merkle chain / prefix trie key):

$$h_0 = \text{Hash}(\text{seed},\; \text{tokens}[0..15]), \qquad h_i = \text{Hash}(h_{i-1},\; \text{tokens}[16i..16i+15])$$

- A match on $h_k$ mathematically guarantees that **every token `0 .. 16(k+1) - 1`** is identical.
- Any single-token edit at position `10` invalidates $h_0, h_1, \dots$ from block `0` onward, preventing silent KV corruption.

### Event-driven approximate radix tree and stale-index handling

Workers do **not** send synchronous RPCs to the router on every allocation. Instead, each worker publishes asynchronous **KV block events** (`stored(worker_id, h_i)` and `evicted(worker_id, h_i)`) over a lightweight pub-sub bus (e.g., NATS in NVIDIA Dynamo). The router maintains an in-memory **approximate radix tree** mapping prefix block hashes $\to$ sets of worker IDs.

Because events arrive asynchronously, the router's index can lag reality by milliseconds (a worker may have just evicted block $h_k$ right before a routed request lands). This is **benign by design**: the worker checks its own authoritative local block table on arrival, reuses whatever prefix blocks still exist, and transparently recomputes any missing suffix blocks—so stale router metadata causes a mild latency miss, never a wrong answer.

### Scoring overlap vs. load (avoiding the hot-spot pathology)

If the router always picks the worker with the highest prefix overlap, every user sharing the company's popular system prompt piles onto `Worker 1` until its queue explodes and decode preempts while `Worker 3` sits idle.

NVIDIA Dynamo's KV-aware router converts both prefix reuse and active load into a **single comparable cost** (effective tokens / latency to process):

$$\text{cost}(w) = \text{unmatched\_prefill\_tokens}(w) + \lambda \cdot \text{active\_load}(w)$$

Equivalently expressed as a worker score:

$$\text{score}(w) = \alpha \cdot \text{prefix\_overlap}(w) - \beta \cdot \text{kv\_load}(w) - \gamma \cdot \text{queue\_depth}(w)$$

Trace an incoming `8,000`-token prompt across 3 candidate workers (`1,000` unmatched tokens ≈ `70 ms` prefill):

| Candidate worker | Cached prefix overlap | Unmatched prefill work | Active queue + KV load | Router decision |
| --- | --- | --- | --- | --- |
| `Worker 1` | `90%` (`7,200` tok) | `800` tok (`~56 ms`) | `97%` HBM full, `600 ms` queue | **Rejected** — `656 ms` total wait + preemption risk |
| `Worker 2` | `60%` (`4,800` tok) | `3,200` tok (`~224 ms`) | `50%` HBM, `40 ms` queue | **Chosen** — `264 ms` total wait, healthy HBM headroom |
| `Worker 3` | `0%` (`0` tok) | `8,000` tok (`~560 ms`) | `20%` HBM, `0 ms` queue | Fallback once `Worker 2` saturates (naturally replicates hot prefix!) |

Notice the self-healing emergent behavior: the instant `Worker 1` saturates, the router spills overflow traffic to `Worker 2` and `Worker 3`, which cache that hot system prompt and publish `stored` events—automatically replicating hot prefixes across the fleet without manual pinning.

## 4. NVIDIA Dynamo NIXL and Hierarchical KV Offloading Math

In disaggregated serving, completed KV blocks must move from prefill HBM to decode HBM—and cold cached prefixes are often too valuable to discard immediately when HBM fills.

**NIXL (NVIDIA Inference Transfer Library)** is Dynamo's unified **asynchronous, zero-copy** transfer abstraction spanning NVLink, GPUDirect RDMA (InfiniBand / RoCE), PCIe host DRAM, and GPUDirect Storage / local NVMe SSDs:
- Workers pre-register KV memory pools once at startup (exchanging RDMA memory keys / descriptors) so runtime transfers bypass CPU copies and OS page caches.
- **Safe release invariant:** A prefill worker holds a request's KV blocks pinned until the target decode worker **acknowledges receipt** of the NIXL transfer; freeing blocks early causes silent memory reuse and garbage tokens.

### The crossover math: When is offloading KV faster than recomputing prefill?

Never assume offloading KV to cheaper storage is automatically a win! Check the exact numbers for a **`16,384`-token prompt** on Llama-3 70B GQA (`320 KiB/tok` $\implies \mathbf{5.24\text{ GB}}$ of KV cache) served on a `4× H100` replica (`2,000 TFLOP/s` effective prefill):

- **Baseline — recompute prefill from scratch:**
  $$\frac{2 \times 70\text{B} \times 16{,}384}{2{,}000\text{ TFLOP/s}} \approx \mathbf{1{,}147\text{ ms}}$$

Now compare fetching that `5.24 GB` KV cache from every tier of the memory hierarchy:

| Storage / transfer tier | Effective read BW (per 4-GPU node) | Reload time for `5.24 GB` KV | Faster than `1,147 ms` recompute? |
| --- | --- | --- | --- |
| **Intra-node NVLink** (peer GPU HBM) | `~450 GB/s` (per GPU) | **`~12 ms`** | **~95× faster** |
| **PCIe Gen5 Host DRAM** (4× pinned channels) | `~200 GB/s` aggregate (`~50 GB/s`/GPU) | **`~26 ms`** | **~44× faster** (and frees 100% of prefill FLOPs!) |
| **400 Gb/s InfiniBand / RoCE RDMA** (peer node DRAM/HBM) | `~45–180 GB/s` (1–4 NICs) | **`~30–116 ms`** | **~10×–38× faster** |
| **Local NVMe SSD** (RAID/PCIe Gen4–5) | `~7–20 GB/s` | **`~260–750 ms`** | **1.5×–4× faster** (tight margin; wins mainly on freeing GPU FLOPs) |
| **Remote object store (S3)** | `~1–2 GB/s` | **`~2,600–5,200 ms`** | **2×–4× SLOWER than recomputing!** |

Two concrete engineering takeaways follow directly from this table:
1. **Model size / GQA changes the crossover:** A small 8B model recomputes `16k` prefill in just `~130 ms` while its KV cache is still `~2.1 GB`, so **NVMe reload (`~300 ms`) is slower than recomputing**—host DRAM and RDMA win, whereas NVMe only pays off on larger models (70B+) or when prefill GPUs are 100% saturated and you want to trade SSD I/O for compute relief.
2. **Tiered eviction order:** Offload cold KV blocks asynchronously from **HBM → Host DRAM (terabytes per node) → Local NVMe SSD** once HBM crosses ~85–90%, keeping hot prefixes one PCIe hop away instead of recomputing.

## 5. Mid-Stream Request Migration and Graceful Draining

Return to our opening crash at token `142`. Because the **gateway / frontend** buffers the original prompt plus every token `1..142` already streamed to the client:

```mermaid
sequenceDiagram
    participant C as Client (SSE)
    participant GW as Gateway (holds prompt + tokens 1..142)
    participant D1 as Decode Worker 7 (crashes!)
    participant D2 as Healthy Decode Worker 9
    D1-->>GW: Stream tokens 1..142
    GW-->>C: Forward tokens 1..142
    Note over D1: GPU Xid 79 / node crash!
    GW->>D2: Migrate: prompt + emitted tokens 1..142
    Note over D2: Fetch surviving offloaded KV via NIXL (or fast re-prefill) → resume at token 143
    D2-->>GW: Stream tokens 143..N
    GW-->>C: Seamless continuation on same SSE stream
```

1. Gateway detects Decode Worker 7's disconnect, heartbeat timeout, or Xid health failure.
2. Gateway re-submits `prompt + emitted_tokens[1..142]` (plus remaining `max_tokens - 142` budget) to healthy Decode Worker 9—keeping the client's SSE TCP connection open.
3. Worker 9 reloads any surviving prompt KV blocks from host DRAM/NVMe via NIXL (or runs a fast parallel prefill over `prompt + 142` tokens) and resumes generating from **token 143** with zero dropped streams and zero duplicate tokens.

The exact same mechanism powers **live preemptive migration** during autoscaling scale-down or spot-node eviction—except during planned scale-down, the outgoing worker can transfer live KV blocks directly via NIXL to Worker 9 before closing, avoiding even the re-prefill.

For planned **rolling deploys**, the worker fails its Kubernetes **readiness probe** first so the router stops sending new requests, while `terminationGracePeriodSeconds` is set longer than the maximum stream duration (e.g., `180–300 s`) so in-flight generations complete cleanly before `SIGKILL`.

## 6. Putting the Fleet Together and Honest Benchmarking

```mermaid
flowchart TB
    C["Client (SSE)"] --> GW["Gateway: TPM admission, buffers prompt + emitted tokens"]
    GW --> RT["KV-Aware Router: chained block hash index, overlap vs. load"]
    RT --> PF["Prefill Pool (scaled on queue & TTFT)"]
    PF -->|"NIXL zero-copy KV (NVLink / RDMA)"| DC["Decode Pool (scaled on KV HBM & TPOT)"]
    DC -->|"SSE tokens"| GW
    DC -.->|"Xid crash / eviction"| MIG["Transparent migration: prompt + emitted tokens"]
    DC <-.->|"NIXL async tiered offload"| TIER["Host DRAM / Local NVMe KV Cache"]
```

### Two traps that invalidate LLM serving benchmarks

Evaluating a serving stack (`vllm bench serve`, NVIDIA `genai-perf`) easily produces misleading numbers:

1. **Closed-loop concurrency hides stalls (coordinated omission):** Running a fixed `concurrency = 64` waits for request $i$ to finish before sending request $i + 1$. When a `32k` prefill or KV preemption stalls the server for `2 seconds`, a closed-loop client politely stops sending traffic during the stall—making p99 TTFT look artificially clean! Always use an **open-loop Poisson arrival rate (`--request-rate`)** so requests keep arriving on schedule during stalls and expose true queueing blowups.
2. **Uniform synthetic lengths hide fragmentation and interference:** Testing with identical `128-in / 128-out` prompts never triggers prefill-decode interference, KV block fragmentation, or preemption. Replay **realistic skewed prompt/output distributions** (short chat mixed with `16k–32k` RAG/agent prompts) and report **p99 TTFT, p99 TPOT/ITL, and SLO-compliant goodput**—never raw mean tokens/sec alone.

## Further Reading

- [NVIDIA Dynamo Documentation](https://docs.nvidia.com/dynamo/latest/), [GitHub Repository](https://github.com/ai-dynamo/dynamo), and [NVIDIA NIXL](https://github.com/ai-dynamo/nixl) (KV-aware router, zero-copy KV transfer, disaggregated serving, request migration).
- [NVIDIA TensorRT-LLM Documentation](https://nvidia.github.io/TensorRT-LLM/), [vLLM Benchmarking & Performance Docs](https://docs.vllm.ai/), and [NVIDIA GenAI-Perf](https://docs.nvidia.com/deeplearning/triton-inference-server/user-guide/docs/client/src/c%2B%2B/perf_analyzer/genai-perf/README.html).

## Q&A

<!-- id: des-case-llm-token-rl -->
<details>
<summary>Why rate-limit LLM APIs on tokens/minute instead of only requests/second?</summary>

Compute and KV memory scale with tokens—one 16k prompt dwarfs a 50-token prompt.
</details>

<!-- id: ai-dyn-chained-block-hash p1 -->
<details>
<summary>Why must a KV-aware router compute chained hashes <code>H(h_{i-1}, block_i)</code> instead of hashing each 16-token block independently?</summary>

Causal attention makes block `i`'s KV tensors depend on every preceding token; independent hashes would falsely match differing prefixes.
</details>

<!-- id: ai-dyn-prefix-index p1 -->
<details>
<summary>How does a KV-aware router know which workers currently cache a prompt's prefix?</summary>

Subscribes to worker KV block-creation and eviction events, indexing hashed prefix blocks to worker IDs.
</details>

<!-- id: ai-dyn-stale-router-index p2 -->
<details>
<summary>What happens if a worker evicts a KV block right before a request routed by a slightly stale KV-aware router arrives?</summary>

Benign latency miss only—the worker checks its authoritative local block table and transparently recomputes missing suffix blocks.
</details>

<!-- id: ds-llm-dynamo-router p1 -->
<details>
<summary>What two competing signals must NVIDIA Dynamo's KV-aware router balance?</summary>

Prefix-cache hit rate against worker queue depth so hot prefixes don't overload one GPU.
</details>

<!-- id: des-case-llm-router-score p1 -->
<details>
<summary>Why shouldn't a KV-aware LLM router always pick the worker with highest prefix overlap?</summary>

Popular system prompts hot-spot one GPU; balance prefix hit rate against active KV load.
</details>

<!-- id: des-case-llm-kv-transfer p1 -->
<details>
<summary>How do disaggregated prefill workers send KV blocks to decode workers?</summary>

Zero-copy transfer via NIXL over NVLink or InfiniBand RDMA before releasing prefill HBM.
</details>

<!-- id: ds-llm-dynamo-nixl p2 -->
<details>
<summary>What does NVIDIA Dynamo's NIXL layer provide?</summary>

Asynchronous, zero-copy KV block transfer across NVLink, RDMA, host RAM, and SSD tiers.
</details>

<!-- id: ai-dyn-nixl-reg p2 -->
<details>
<summary>How does NIXL achieve zero-copy RDMA transfers without per-request CPU copies or OS page-cache stalls?</summary>

Pre-registers worker KV memory pools once at startup and exchanges RDMA memory descriptors for direct DMA transfers.
</details>

<!-- id: ai-dyn-kv-offload p1 -->
<details>
<summary>Why offload cold KV prefix blocks to host DRAM or NVMe SSD instead of evicting them immediately?</summary>

Reloading cached KV blocks from host RAM/NVMe is faster and cheaper than re-prefilling long prompts.
</details>

<!-- id: ai-dyn-offload-crossover p1 -->
<details>
<summary>When is reloading offloaded KV blocks slower than recomputing prefill from scratch?</summary>

When storage read time (`KV bytes ÷ tier BW`, e.g., slow S3 or NVMe on small 8B models) exceeds prefill compute time.
</details>

<!-- id: ai-dyn-prefill-release p2 -->
<details>
<summary>In disaggregated serving, when is a prefill worker safe to free a request's KV blocks?</summary>

Only after the target decode worker confirms receipt of the zero-copy KV transfer.
</details>

<!-- id: ds-llm-dynamo-migration p2 -->
<details>
<summary>How does NVIDIA Dynamo recover a request when its decode worker crashes mid-stream?</summary>

Reroutes the prompt plus emitted tokens to a healthy worker, rebuilds/fetches KV, and resumes streaming.
</details>

<!-- id: des-case-llm-midstream-crash p1 -->
<details>
<summary>How can an LLM gateway recover transparently if a decode worker crashes mid-SSE stream?</summary>

Buffers prompt plus emitted tokens, migrates to another worker, and resumes without duplicates.
</details>

<!-- id: ai-dyn-open-loop-bench p1 -->
<details>
<summary>Why benchmark LLM servers with an open-loop arrival rate (<code>vllm bench --request-rate</code>) instead of fixed concurrency?</summary>

Prevents coordinated omission from hiding queue spikes during long prefills or KV preemption.
</details>

<!-- id: ai-dyn-skewed-bench p1 -->
<details>
<summary>Why do uniform 128-token benchmarks miss real production LLM serving failures?</summary>

Real traffic has skewed prompt/output lengths that trigger prefill-decode stalls, fragmentation, and KV preemption.
</details>

<!-- id: ai-dyn-graceful-sse p2 -->
<details>
<summary>How do rolling deploys avoid cutting off active LLM SSE streams?</summary>

Fail readiness probes to stop new routing and set `terminationGracePeriodSeconds` longer than the max stream duration.
</details>

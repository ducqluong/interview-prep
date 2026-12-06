# Multi-Node LLM Inference Serving

Read after attempting [PRACTICE.md](../PRACTICE.md) #20. Pattern: [LLM serving and RAG](../patterns/09-llm-serving-and-rag.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Chat completions with streamed tokens (server-sent events) for interactive users and agents.
- Many requests share long system prompts; agents resend growing conversations.
- Multiple tenants with quotas.

**Non-functional**

- p99 time to first token (TTFT) < 500 ms for short prompts, < 2 s for long ones.
- p99 time per output token (TPOT) < 50 ms, i.e. at least 20 tokens/s.
- Deploys never cut a stream; overload degrades gracefully.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Model | 70B parameters, FP16 | $70 \times 10^9 \times 2$ B = 140 GB of weights |
| Prompts | Given | 200–16k tokens in, 100–1k tokens out |
| Concurrent streams at peak | Given | ~2,000 |
| Average context per stream | Given | ~4k tokens |

**Design driver.** GPU memory is the scarce resource: weights take most of it, every live conversation's cache takes the rest, and decode speed is set by how fast memory can be read. Long prompts colliding with live streams is the second constraint.

## 2. Core Entities and API Contract

```http
POST /v1/chat/completions
Authorization: Bearer ...
{"model": "chat-70b", "messages": [...], "max_tokens": 512, "stream": true}

→ 200 Content-Type: text/event-stream
data: {"id": "req_88", "delta": "The"}
data: {"id": "req_88", "delta": " answer"}
data: [DONE]

→ 429 Retry-After: 2    (tenant over its token budget)
→ 503                   (fleet at capacity; shed rather than queue forever)
```

| Entity | Fields | Purpose |
| --- | --- | --- |
| `Request` | `request_id`, `tenant`, prompt tokens, emitted tokens | Kept by the gateway until the stream ends, for recovery |
| `TenantQuota` | `tokens_per_minute`, `max_concurrent_streams` | Admission control |
| `PrefixIndex` | hash of each cached KV block → worker | Routing |

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    C["Clients"] --> LB["L7 load balancer: round robin"]
    LB --> G1["GPU server: static batches"]
    LB --> G2["GPU server: static batches"]
    AS["Autoscaler on CPU%"] -.-> G1
```

**Path.** The balancer sends each request to the next server; the server batches requests, runs the model, and streams tokens back.

**Where it breaks**, with numbers:

| V1 choice | Consequence |
| --- | --- |
| One model per GPU | 140 GB of weights don't fit on an 80 GB GPU at all |
| Reserve KV memory for 32k tokens per request | A 200-token request uses <1% of its reservation; most memory sits empty, so few requests fit |
| Static batches | A batch runs until its longest request finishes; finished short requests' slots sit idle |
| Prefill on the same server as decode | A 16k-token prompt takes ~1 s of full compute, during which every other stream on that server gets no tokens |
| Round-robin routing | The shared system prompt is recomputed on whichever server each request lands on |
| CPU% autoscaling | CPU sits at ~15% while GPUs are saturated and queues grow |

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 GPU Memory and Capacity Math

**Weights.** 140 GB needs at least two 80 GB GPUs. **Tensor parallelism** splits each layer's weight matrices across GPUs in one server (connected by NVLink, ~900 GB/s), so the GPUs act as one. TP = 4 gives 320 GB per replica.

**KV cache.** Generating each token, attention reads the keys and values of every previous token at every layer. Storing them (the KV cache) avoids recomputing them. For this model (80 layers, 8 key-value heads shared by 64 query heads via grouped-query attention, head dimension 128, 2 bytes per value):

$$2 \times 80 \times 8 \times 128 \times 2 \text{ B} = 327{,}680 \text{ B} \approx 320 \text{ KB per token}$$

| Budget per TP = 4 replica | Value |
| --- | --- |
| Total memory | 320 GB |
| Weights | 140 GB |
| Left for KV cache | ~180 GB |
| Tokens of context | $180 \text{ GB} / 320 \text{ KB} \approx 550{,}000$ |
| Streams at 4k tokens each | ~130 |

2,000 concurrent streams therefore need ~15 replicas, ~60 GPUs, before headroom.

**Why decode is slow per token but cheap per batch.** Producing one token requires reading every weight once: $140 \text{ GB} / (4 \times 3.35 \text{ TB/s}) \approx 10$ ms per decode step, regardless of whether the step serves 1 stream or 100. Decode is limited by memory bandwidth, not compute, so throughput grows almost linearly with batch size, and batch size is capped by KV memory. Prefill is the opposite: all prompt tokens are processed together in large matrix multiplications, limited by compute.

### 4.2 Packing Memory and Batches, and Isolating Long Prompts

**PagedAttention.** Instead of one contiguous reservation per request, KV memory is divided into fixed blocks of, say, 16 tokens, allocated as a request grows and tracked in a per-request block table, like virtual memory pages. Waste shrinks to the unfilled part of each request's last block. Requests sharing a system prompt point at the same physical blocks; a block is copied only if one request needs to modify it.

**Continuous batching.** The scheduler rebuilds the batch at every decode step: a finished request leaves immediately and a waiting one joins the next step.

**Long prompts.** 50 streams decoding at ~15 ms per step; a 16k-token prompt arrives (≈ $2 \times 70 \times 10^9 \times 16{,}384 \approx 2.3 \times 10^{15}$ operations, ~1 s at the replica's effective compute):

| Approach | What the 50 streams experience |
| --- | --- |
| One-shot prefill on the same replica | No tokens for ~1 s |
| **Chunked prefill**: 512 prompt tokens per step, mixed with decode | Steps take ~45 ms instead of 15 ms for ~32 steps; no freeze |
| **Disaggregation**: separate prefill pool, then move the KV cache to a decode replica | Unaffected |

The disaggregation cost is moving the cache: 16k tokens × 320 KB ≈ 5.2 GB, about 6 ms over NVLink inside a server or ~100 ms over a 400 Gb/s RDMA network (direct GPU-to-GPU transfer across machines, bypassing host memory). It pays for long prompts under strict TTFT and TPOT targets; short prompts stay on chunked prefill.

### 4.3 Token-Based Admission and Prefix-Aware Routing

**Admission.** A 16k-token prompt costs ~80× the prefill of a 200-token one, so requests per second is a meaningless limit. The gateway charges prompt plus generated tokens against each tenant's tokens-per-minute budget, caps concurrent streams per tenant, and when the predicted queue wait would break the TTFT target, returns `503` or `429` immediately rather than letting every request get slower.

**Routing.** Workers publish hashes of the KV blocks they hold. The router scores each candidate:

$$\text{score} = \alpha \cdot \text{prefix\_overlap} - \beta \cdot \text{kv\_load} - \gamma \cdot \text{queue\_depth}$$

| Policy | Failure |
| --- | --- |
| Pure prefix affinity ($\beta = \gamma = 0$) | Every request with the popular system prompt goes to the one worker that cached it; it overloads while others idle |
| Pure least-loaded ($\alpha = 0$) | The shared prompt is recomputed on every worker; TTFT pays for it every time |
| Weighted score | Reuses prefixes until a worker is busy, then spreads |

### 4.4 Streaming Resilience, Deploys, and Autoscaling

**A decode worker dies mid-stream.** The gateway holds the prompt and every token already sent. It picks another worker, which prefills prompt plus emitted tokens (rebuilding the cache), and continues generating from the next token on the same client connection. The client sees a pause, not an error, and no duplicated text.

**Deploys.** On shutdown, a worker fails its readiness check so the router stops sending new requests, finishes its in-flight streams, then exits. The grace period before a forced kill (`terminationGracePeriodSeconds` in Kubernetes) must exceed the longest stream, a minute or more.

**Autoscaling.** Scale the prefill pool on queue depth and TTFT, and the decode pool on KV memory utilization and TPOT. A new replica must load 140 GB of weights; over the network that takes minutes, so pre-stage weights on node-local NVMe and keep a few warm standby replicas.

### Final Production Architecture

```mermaid
flowchart LR
    C["Client (SSE)"] --> GW["Gateway: auth, tokens-per-minute budgets, admission, keeps prompt + emitted tokens"]
    GW --> RT["Router: prefix overlap vs. KV load vs. queue depth"]
    RT --> PF["Prefill pool (TP=4): chunked prefill"]
    PF -->|"KV blocks: NVLink in-node, RDMA across nodes"| DC["Decode pool (TP=4): paged KV, continuous batching"]
    RT -->|"short prompts"| DC
    DC -->|"tokens"| GW
    GW -.->|"worker lost: re-prefill on another worker, resume"| RT
    MET["Metrics: queue depth, TTFT, KV utilization, TPOT"] -.-> AS["Autoscaler per pool; weights pre-staged on NVMe"]
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| One GPU in a TP group | Whole 4-GPU replica | Data-parallel replicas absorb load; gateway migrates its streams |
| KV memory fills | Preemption: some requests' caches swapped or recomputed, p99 spikes | Conservative admission; offload cold prefixes at ~90% utilization |
| Router state stale | Lower prefix hit rate, more prefill | Load terms keep routing safe; prefix index refreshed continuously |
| Traffic spike | Queues and TTFT | Shed with `503`/`429`; scale pools; warm standbys |
| KV transfer link degraded | Disaggregated requests' TTFT | Fall back to colocated chunked prefill |

**Alert on:** p99 TTFT and TPOT per pool; KV memory utilization and preemption rate; queue depth.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 20,000 streams | More data-parallel replicas, routed per region |
| GPU cost | INT4 weights (4× fewer bytes per decode step), FP8 KV cache (2× more tokens per GPU) |
| TPOT targets | Speculative decoding: a small model proposes several tokens; the large model verifies them in one step without changing outputs |
| Many fine-tuned variants | One base model per replica with small per-request adapters (multi-LoRA) |

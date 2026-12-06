# LLM Serving and RAG

Large language models generate one token at a time, reading every weight from GPU memory for each token, while every in-flight conversation keeps a growing cache in that same memory. The tension: throughput comes from batching many conversations together, but memory, long prompts, and uneven request sizes keep breaking the batch.

## 1. When You Spot This Pattern

- "Serve a 70B model to thousands of concurrent users with streamed responses."
- Prompts range from 200 to 32,000 tokens; many requests share a long system prompt.
- SLOs on time to first token (TTFT) and time per output token (TPOT).
- "Answer questions over our documents," retrieval-augmented generation (RAG).

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Clients"] --> LB["Round-robin load balancer"]
    LB --> G1["GPU server 1: static batches"]
    LB --> G2["GPU server 2"]
    AS["Autoscaler on CPU%"] -.-> G1
```

| Choice | What happens |
| --- | --- |
| Reserve KV memory for the maximum length (32k tokens) per request | A 200-token request uses 0.6% of its reservation: >99% of that memory wasted, so only a handful of requests fit |
| Static batches | A batch runs until its longest request finishes; slots of finished short requests sit idle |
| Colocated prefill | A 16k-token prompt's prefill takes ~1 s of full compute, freezing every other stream on that server |
| Round-robin routing | Requests sharing a system prompt land on different servers, each recomputing it |
| CPU autoscaling | CPU sits at ~15% while GPUs are saturated; it never scales |

## 3. Step-by-Step Evolution

### 3.1 Do the Memory Math First

A 70B model in FP16 is $70 \times 10^9 \times 2 = 140$ GB of weights: it needs at least two 80 GB GPUs, and in practice four (tensor parallelism, TP = 4, splitting each layer across them) to leave room. Each token of conversation keeps a **KV cache** (attention keys and values for every layer):

$$\text{KV per token} = 2 \times L \times H_{kv} \times d \times b = 2 \times 80 \times 8 \times 128 \times 2 \text{ B} \approx 320 \text{ KB}$$

for 80 layers, 8 key-value heads (grouped-query attention, where many query heads share each KV head), head dimension 128, 2 bytes per value. Four GPUs (320 GB) minus weights leave ~180 GB ≈ 550,000 tokens of context.

The two phases differ: **prefill** processes the whole prompt at once (big matrix multiplications, limited by compute), while **decode** produces one token per step and must read all 140 GB of weights each step, limited by memory bandwidth: $140 \text{ GB} / (4 \times 3.35 \text{ TB/s}) \approx 10$ ms per step, whether the batch has 1 sequence or 64. So batch size is the throughput lever, and KV memory caps batch size.

### 3.2 Pack Memory and Batches: PagedAttention and Continuous Batching

**PagedAttention** stores each request's KV cache in fixed-size blocks (say 16 tokens) allocated on demand, mapped by a per-request block table, the way an operating system maps virtual memory pages. Waste drops to the unfilled part of each request's last block, and requests sharing a prompt prefix can point at the same blocks (copied only if one of them writes).

**Continuous batching** reschedules every decode step: when a request finishes, a waiting one takes its slot on the next step instead of waiting for the whole batch to end.

### 3.3 Keep Long Prompts From Freezing Everyone

Timeline for 50 users decoding at 15 ms per token when a 16k-token prompt arrives:

| Approach | What decode users see |
| --- | --- |
| Colocated, one-shot prefill | No tokens for ~1 s |
| **Chunked prefill** (512 tokens per step alongside decode) | Each step ~45 ms instead of 15 ms, for ~30 steps |
| **Disaggregated** prefill pool + decode pool | Decode unaffected; the KV cache (16k × 320 KB ≈ 5 GB) moves to a decode GPU: ~6 ms over NVLink, ~100 ms over 400 Gb/s RDMA |

Disaggregation pays when the transfer is much cheaper than the interference it removes, which is true for long prompts under strict SLOs.

### 3.4 Route by Prefix, Limit by Tokens

Workers advertise which prompt prefixes they hold in KV cache. The router scores candidates as roughly $\alpha \cdot \text{prefix\_overlap} - \beta \cdot \text{kv\_load} - \gamma \cdot \text{queue\_depth}$. Pure overlap sends every request with the popular system prompt to one overloaded GPU; pure least-load recomputes that prompt everywhere. Admission limits **tokens per minute** per tenant, because a 16k-token prompt costs ~80× a 200-token one.

### 3.5 RAG: Retrieve With Permissions Inside the Query

Retrieval combines keyword search (exact terms like error codes) and vector search (paraphrases), merges the rankings, and reranks the top ~50 to pick ~8 chunks for the prompt. Access control must filter **inside** the search: if the top 8 results are filtered afterward and all belong to a restricted folder, the user gets zero results despite 50 permitted matches, and a buggy filter can leak restricted text into the prompt.

```mermaid
flowchart LR
    C["Client (SSE)"] --> GW["Gateway: auth, tokens-per-minute limits, admission"]
    GW --> RET["Retrieval: keyword + vector with ACL filter, rerank"]
    RET --> GW
    GW --> RT["Router: prefix overlap vs. KV load vs. queue"]
    RT --> PF["Prefill pool (TP=4)"]
    PF -->|"KV blocks over NVLink / RDMA"| DC["Decode pool: paged KV, continuous batching"]
    DC -->|"tokens"| GW
    MET["Queue depth, TTFT, KV use, TPOT"] -.-> AS["Autoscaler per pool"]
```

## 4. Decision Table: Choosing Between Approaches

| Problem | Fix | Cost |
| --- | --- | --- |
| KV memory wasted on reservations | Paged KV blocks | Kernel support in the engine |
| Idle batch slots | Continuous batching | More scheduling work per step |
| Long prompts stall decode | Chunked prefill | Slightly higher TPOT during chunks |
| Same, at strict SLOs | Disaggregated pools | KV transfer, two pools to scale |
| Repeated shared prompts | Prefix-aware routing + prefix cache | Routing state, hot-spot risk |
| Uneven request cost | Token-based limits | Token counting at the gateway |

## 5. Hard Interviewer Follow-Ups

**"How many GPUs for 1,000 concurrent chats averaging 4k tokens?"** 4 M tokens × 320 KB ≈ 1.3 TB of KV cache, ~7 replicas at 180 GB each, so about 28 GPUs before headroom.

**"What happens when KV memory fills?"** The engine preempts a request, swapping its blocks to host memory or recomputing them later, which spikes that request's latency. Admit conservatively and offload cold cached prefixes before memory reaches ~90%.

**"How do you autoscale?"** Prefill pool on queue depth and TTFT; decode pool on KV utilization and TPOT. Never CPU. Pre-stage weights on local disk, since loading 140 GB dominates cold start.

**"A worker dies mid-stream."** The gateway kept the prompt and the tokens already sent; it re-prefills both on another worker and continues the same stream from the next token.

**"How do you deploy without cutting streams?"** Fail the readiness check so no new work arrives, let in-flight streams finish, and set the grace period longer than the longest stream.

**"How do you cut cost?"** INT4 weights cut decode bytes ~4×; FP8 KV cache doubles batch capacity; speculative decoding (a small model proposes tokens, the large one verifies several per step) cuts TPOT without changing outputs.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #20 (LLM inference: [breakdown](../problems/04-llm-inference-serving.md)), #21 (enterprise RAG: [breakdown](../problems/07-enterprise-rag.md)), #22 (model-weight distribution: [breakdown](../problems/08-model-weight-distribution.md)).

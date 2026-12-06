# Enterprise RAG and Semantic Search

Read after attempting [PRACTICE.md](../PRACTICE.md) #21. Patterns: [search, typeahead, and geo](../patterns/08-search-typeahead-and-geo.md), [LLM serving and RAG](../patterns/09-llm-serving-and-rag.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Employees ask questions in natural language and get answers grounded in company documents (wikis, tickets, files, chat), with citations.
- Plain search (keyword and semantic) over the same content.

**Non-functional**

- A user may only ever see content they're allowed to read, including inside generated answers.
- Edits and permission changes take effect within minutes.
- p95 time to the first answer token < 2 s.
- Tenants fully isolated from each other.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Documents | Given | 100 M across 1,000 tenants, ~10 KB of text each |
| Chunks | ~500 tokens per chunk, ~20 chunks per document | ~2 B chunks |
| Embeddings | 768 dimensions × 4 B (float32) = 3 KB per chunk × 2 B | ~6 TB |
| Updates | Given | 2 M changed documents/day |
| Queries | Given | 5,000 questions/s peak |

**Design driver.** Permissions are the hard constraint: retrieval must never surface a chunk the asker can't read, and must still find the right chunks among billions. Freshness of both content and permissions is the second.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Document` | `doc_id`, `tenant`, `source`, `acl` (user and group IDs), `version`, `updated_at` | PK `doc_id` |
| `Chunk` | `chunk_id`, `doc_id`, `tenant`, `text`, `embedding`, `acl_ids`, `version` | PK `chunk_id`; filter fields `tenant`, `acl_ids`; deletable by `doc_id` |

```http
POST /v1/ask
{"question": "What is our parental leave policy in Germany?"}
→ 200 text/event-stream
data: {"delta": "Employees in Germany receive..."}
data: {"citations": [{"doc_id": "d_88", "title": "Leave policy (DE)", "chunk": 3}]}

GET /v1/search?q=error%20E1047&after=<cursor>&limit=20
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    U["User"] --> API["Ask API"]
    API --> VDB[("One shared vector index")]
    API --> LLM["LLM"]
```

**Path.** Embed every document into one shared vector index. At query time, embed the question, take the top 8 nearest chunks, drop any the user can't access, and send the rest to the LLM.

**Where it breaks:**

| Break | Trace |
| --- | --- |
| Exact terms | "error E1047" embeds near generic "error" text; the one ticket containing `E1047` isn't in the top 8 |
| Post-filtering | The top 8 chunks all come from an executives-only folder. Filtering afterward leaves **0 results**, though 50 permitted chunks answer the question. A bug in that filter leaks restricted text into the prompt |
| Staleness | A document is revoked from a user in the source system; its chunks stay in the index with old permissions |
| Noisy neighbors | One tenant's 30 M documents fill the shared index's memory and slow everyone's queries; deleting a tenant means scrubbing a shared index |

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Incremental Ingestion, Chunking, and Freshness

**Fix.** Treat the index as derived data fed by changes. Sources emit change events (webhooks, change feeds, or periodic crawls that use ETags to skip unchanged files). An ingestion pipeline:

1. Parses the document and splits it into ~500-token chunks along its structure (headings, paragraphs), with ~50 tokens of overlap so a sentence spanning a boundary appears in both chunks.
2. Embeds chunks in batches on GPUs.
3. Writes chunks keyed by `(doc_id, chunk_no, version)`, then deletes chunks of older versions of that `doc_id`, so a reader sees the old version or the new one, never half of each.

Sizing the embedding fleet: 2 M documents/day ≈ 25 documents/s × 50 chunks ≈ 1,250 chunks/s, comfortably a few GPUs, with headroom for bulk imports when a new tenant joins.

### 4.2 Hybrid Retrieval and Reranking

**What breaks.** Vector search finds meaning ("time off rules" ↔ "vacation policy") but misses exact identifiers; keyword search (BM25 over an inverted index) finds `E1047` but misses paraphrases.

**Fix.** Run both and merge the rankings. **Reciprocal rank fusion** scores each chunk by where it ranks in each list:

$$\text{RRF}(c) = \sum_{i} \frac{1}{k + \text{rank}_i(c)}, \quad k \approx 60$$

| Chunk | BM25 rank | Vector rank | RRF score |
| --- | --- | --- | --- |
| A (ticket with `E1047`) | 1 | 40 | $1/61 + 1/100 = 0.0264$ |
| B (troubleshooting guide) | 5 | 3 | $1/65 + 1/63 = 0.0313$ |
| C (generic error page) | — | 1 | $1/61 = 0.0164$ |

Chunks ranked well by both rise to the top, without having to compare BM25 scores and vector distances, which are on unrelated scales. The fused top ~50 then go to a **reranker**: a model that reads the question and each chunk together and scores relevance directly, more accurate but too slow to run on millions of candidates. Its top ~8 go into the prompt.

### 4.3 Permissions Inside the Search, and Tenant Isolation

**Fix.** Each chunk stores its document's ACL as `acl_ids` (the users and groups allowed to read it). At query time, the service resolves the caller's identity into their groups (`[u_7, g_eng, g_de, g_all]`) and passes `acl_ids ∩ caller_groups ≠ ∅` as a **filter applied during both searches**, so only permitted chunks can ever be ranked.

Vector indexes need care here. A graph index such as HNSW (a layered graph linking each vector to its nearest neighbors, searched by walking toward the query) finds candidates by traversal. With a selective filter (the caller can read 1% of the tenant's chunks), most visited nodes fail it, and naive filtering returns too few results. Engines handle this by over-fetching during the walk, or by switching to an exact scan when the permitted set is small enough.

Trace a selective filter. A tenant has 10 M chunks; the caller can read 100,000 of them (1%):

| Strategy | What happens | Result |
| --- | --- | --- |
| Walk the graph for 50 candidates, then filter | ~1% of 50 survive | 0–1 results |
| Walk for 5,000 candidates, then filter | ~50 survive | Works, at 100× the graph work |
| Filter during the walk, skipping non-permitted nodes | The walk keeps going until it has 50 permitted neighbors | Correct; slower when permitted nodes are sparse in the graph |
| Exact scan of the 100,000 permitted vectors | 100,000 × 768 multiply-adds ≈ 77 M operations | A few ms: cheapest when the permitted set is small |

Query planners pick between the last two based on the estimated size of the permitted set.

Freshness of permissions: an ACL change in the source becomes a change event that rewrites `acl_ids` on that document's chunks, with a minutes-level target. As a final safeguard, before showing citations, the service rechecks each cited document against the source of truth.

**Isolation.** One index per tenant (or a hard tenant partition): a large tenant can't slow others, queries can't cross tenants even through a bug in the filter, and deleting a tenant drops its index. Memory: 6 TB of float32 vectors fits in RAM across a cluster but is expensive; storing each dimension as an 8-bit integer cuts it to ~1.5 TB with small recall loss, and product quantization (compressing vectors into short codes) cuts further for very large tenants.

### 4.4 Grounded Generation and Citations

The prompt contains the question, the ~8 chunks with IDs, and an instruction to answer only from them and cite chunk IDs. The response maps citations back to documents the caller can open. If the reranker's best score is below a threshold, the system says it couldn't find an answer instead of letting the model guess.

### Final Production Architecture

```mermaid
flowchart LR
    SRC["Sources: wiki, files, tickets"] -->|"change events, ETag crawls"| ING["Ingestion: chunk, embed, versioned upsert, ACL sync"]
    ING --> IDX["Per-tenant index: BM25 + vector, acl_ids filter fields"]
    U["User"] --> QS["Query service: resolve caller groups"]
    QS -->|"ACL filter inside both searches"| IDX
    QS --> RRF["Reciprocal rank fusion: top 50"]
    RRF --> RR["Reranker: top 8"]
    RR --> LLM["LLM: grounded prompt, chunk citations"]
    LLM -->|"recheck cited docs' ACLs"| QS
    QS -->|"SSE answer + citations"| U
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| Ingestion lag | Stale answers | Freshness SLO alert; prioritize ACL changes over content changes |
| ACL sync delayed | Revoked user could see a chunk | Final source-of-truth recheck before citations |
| Vector index node | A tenant's semantic search degraded | Replicas; keyword search still works |
| Reranker overloaded | Latency | Skip reranking under load and use fused ranks |
| LLM unavailable | No answers | Return search results with snippets instead |

**Alert on:** edit-to-searchable lag p95; ACL-change propagation lag; rate of "no answer found" and user downvotes per tenant.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 20 B chunks | Hot tenants in RAM indexes; cold tenants on disk-based approximate search |
| Query cost | Cache answers keyed by (question, caller's ACL set, index version) |
| LLM cost | Small model for simple lookups; large model for synthesis |
| Many sources | Connector framework with per-source rate limits and backfill queues |

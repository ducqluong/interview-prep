# Model-Weight and Artifact Distribution

Read after attempting [PRACTICE.md](../PRACTICE.md) #22. Pattern: [large blobs and media](../patterns/05-large-blobs-and-media.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Publish versioned artifacts: model weights, container images, datasets.
- Any node can fetch a given version quickly; integrity is verified.
- Old versions are garbage-collected.

**Non-functional**

- 500 GPU nodes each fetch a 140 GB model and start serving within 60 s.
- The origin storage must not melt.
- A partial or corrupted file is never loaded.

| Quantity | Calculation | Result |
| --- | --- | --- |
| Total bytes | 500 × 140 GB | 70 TB |
| Required aggregate rate | 70 TB ÷ 60 s | ~1.2 TB/s ≈ 9.6 Tb/s |
| Per node | 140 GB ÷ 60 s | ~2.3 GB/s ≈ 19 Gb/s: needs ≥ 25–100 Gb/s NICs and fast NVMe |
| Chunks | 140 GB ÷ 64 MB | ~2,200 per model |

**Design driver.** The aggregate rate is the whole problem: no single storage service or network path delivers 1.2 TB/s of the same bytes, so the design must make the nodes themselves the source.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Artifact` | `name`, `version`, `manifest_sha256`, `state`, `created_at` | PK `(name, version)` |
| `Manifest` | Ordered list of `{sha256, size}`, signed by the publisher | Content-addressed by its own hash |
| `Chunk` | Bytes | Key `sha256` |
| `Deployment` | `artifact`, `version`, `nodes` | References artifacts for garbage collection |

```http
GET /v1/artifacts/llama-70b/v7/manifest        → {"chunks": [{"sha256": "9f2c...", "size": 67108864}, ...], "signature": "..."}
GET /v1/chunks/9f2c...                          → bytes, from the nearest cache or peer
GET /v1/tracker/chunks/9f2c.../peers?rack=r12   → ["10.4.12.7", "10.4.12.19", ...]
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    PUB["Publisher"] --> S3[("Object storage bucket")]
    N1["GPU node 1"] -->|"copy whole model at boot"| S3
    N2["GPU node 500"] -->|"copy whole model at boot"| S3
```

**Path.** Each node runs `aws s3 cp s3://models/llama-70b/ ./` at boot, then loads the files.

**Where it breaks.** 500 nodes all request the same objects at once:

| Limit | Value | Versus 1.2 TB/s needed |
| --- | --- | --- |
| Object storage per prefix | Thousands of requests/s, throughput throttled under concentrated load | Far below |
| Data-center egress / NAT path to storage | Often 100–400 Gb/s shared by everything | ~10–40× short |
| Effective result | | Boot takes 20+ minutes, and other services sharing the links suffer |

Downloads also fail partway, and a node that loads a truncated file serves garbage or crashes.

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Content-Addressed Chunks and Signed Manifests

**Fix.** Split each artifact into 64 MB **chunks** and name each chunk by the SHA-256 hash of its contents. A **manifest** lists the chunks in order with their hashes, and the publisher signs it.

Three properties follow:

- **Verification.** A node checks each chunk's hash on arrival; a corrupted or truncated chunk fails and is refetched. A node loads the model only after every chunk in the signed manifest verifies.
- **Deduplication.** Two versions that share most weights (a fine-tune that changed a few layers, or a LoRA adapter on a base model) share most chunks, which are stored and transferred once.
- **Independence.** Chunks can come from any source in any order, which is what the next step needs.

### 4.2 Tiered Caches and Peer-to-Peer Exchange

**Fix.** Make every node that has a chunk a source for that chunk.

| Tier | Role |
| --- | --- |
| Origin (object storage) | Serves each chunk to a handful of regional caches |
| Regional cache | Serves each rack once |
| Rack seed | One node per rack (or a cache box) that receives chunks first |
| Peers in the rack | Exchange chunks with each other |

Inside a rack of 32 nodes on a fast top-of-rack switch (100 Gb/s per node), nodes trade chunks peer to peer. A **tracker**, a small in-memory map from `chunk_sha256 → [peer IPs that have it]`, tells each node where to get each chunk, preferring peers in the same rack so traffic stays off the shared spine switches.

Why it scales: each node downloads ~2,200 chunks but also uploads the chunks it already has. Total upload capacity is $N \times$ per-node bandwidth, which grows with $N$, so 500 nodes finish in about the same time as 50. Nodes fetch chunks in **randomized order** (or rarest-first: the chunks fewest peers hold), so early on different nodes hold different chunks and have something to trade; if everyone fetched chunk 1 first, all 32 would be waiting on the same source.

Rough timing for one rack: the seed pulls chunks from the regional cache at ~10 GB/s; peers redistribute among themselves at ~10 GB/s each. Every node receives 140 GB at ~2.3 GB/s or better in parallel, within the 60 s target once the seed is ahead.

Compare the alternatives against the 1.2 TB/s requirement:

| Approach | Aggregate rate | Problem |
| --- | --- | --- |
| Everyone reads the bucket | Bounded by storage throttling and the egress path: ~0.05–0.1 TB/s | 20+ minute boots |
| A CDN in front of the bucket | Better, but CDN edges are built for many small objects to many users, not 70 TB to one data center | Still bounded by the path into the cluster |
| One cache cluster per region | Its own NICs cap it: 20 boxes × 100 Gb/s = 0.25 TB/s | Must grow with the fleet |
| Tiered caches + peers | Grows with node count: 500 × ~2.5 GB/s ≈ 1.25 TB/s | Needs a tracker and careful peer selection |

Only the last option's capacity grows as the fleet grows, which is why it's the only one that keeps boot time flat at 500 nodes or 5,000.

**Stragglers.** The last few chunks often take longest: the slowest peer holding a rare chunk sets the finish time. Near the end, a node requests its remaining chunks from several peers at once and keeps the first copy to arrive ("endgame mode"), trading a little duplicate traffic for a much shorter tail.

### 4.3 Pre-Staging and Fast Loading

**Pre-staging.** The fastest download is one that already finished. When a new version is published, a rollout controller pushes it in the background to node-local NVMe across the fleet, rate-limited so it doesn't compete with serving traffic. Deploying the new version then loads from local disk at several GB/s. A few warm standby nodes with weights already in GPU memory absorb sudden scale-ups.

**Loading.** Weights stored in a format that can be memory-mapped and copied to the GPU in large sequential reads (such as `safetensors`) load at disk speed, with chunks read in parallel. With tensor parallelism across 4 GPUs, each GPU needs only its quarter of the weights, ~35 GB, so each loads only the chunks holding its shard.

### 4.4 Garbage Collection

Each deployment references an artifact version; each version references its chunks through its manifest. A version with no deployments for a grace period (say 7 days) is deleted. A chunk is deleted only when no remaining manifest references it, because chunks are shared across versions. On nodes, local copies are evicted least-recently-used when disk is needed, never the version currently serving.

### Final Production Architecture

```mermaid
flowchart LR
    PUB["Publisher: chunk, hash, sign manifest"] --> S3[("Origin: object storage")]
    S3 --> RC["Regional caches"]
    RC --> RS["Rack seeds"]
    RS --> N1["GPU node"]
    RS --> N2["GPU node"]
    N1 <-->|"peer exchange, randomized order"| N2
    TR["Tracker: chunk to peers, same rack first"] -.-> N1
    TR -.-> N2
    CTRL["Rollout controller: pre-stage to NVMe"] -.-> N1
    N1 -->|"verify every chunk; load TP shard"| GPU["GPU memory"]
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| A peer disconnects mid-transfer | Its in-flight chunks | Fetch from another peer listed by the tracker |
| Tracker down | New peer lookups | Fall back to rack seed and regional cache; tracker is replicated and stateless (rebuilt from peer heartbeats) |
| Corrupted chunk | One chunk on one node | Hash mismatch → refetch; never loaded |
| Regional cache down | That region's first fetches | Seeds go to origin, rate-limited |
| Bad model version published | Every node that loads it | Signed manifests; staged rollout to a canary group first |

**Alert on:** time from rollout start to 95% of nodes ready; origin egress rate; chunk verification failures.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 5,000 nodes, 1 TB models | Deeper peer trees; topology-aware peer selection across racks and pods |
| Many concurrent models | Per-model pre-staging budgets; prioritize versions about to deploy |
| Multiple regions | Replicate each artifact to every region's origin once; fan out regionally |
| Frequent small updates | Delta manifests: only changed chunks move |

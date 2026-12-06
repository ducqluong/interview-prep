# Roadmap

Ten foundation tracks climb from C++ and data structures through hardware, OS, networking, databases, and distributed systems to cloud ops and GPU inference clusters. Three practice arenas run alongside the climb.

## Tracks

Run Track 09 Modules 01–02 (containers, K8s, observability) early in parallel after Track 02. Pair Track 01 with Algorithms from day one.

| # | Track | Focus |
| --- | --- | --- |
| 01 | [C++](courses/01-cpp/README.md) | Compilation, memory, pointers, classes, templates, RAII, moves, STL, sanitizers |
| 02 | [Data structures and analysis](courses/02-data-structures-and-analysis/README.md) | Proofs, amortized & queuing math, linear structures, SwissTable, trees, heaps, graphs, Union-Find, Bloom filters, consistent hashing |
| 03 | [Architecture and runtimes](courses/03-architecture-and-runtimes/README.md) | Binary/IEEE 754/ML floats, padding, pipelines/SIMD, caches/MESI/NUMA, GPU roofline, allocators/GC, percentiles & profiling |
| 04 | [OS and concurrency](courses/04-os-and-concurrency/README.md) | Syscalls, VM/page tables, `fsync`/WAL durability, mutexes/CVs/deadlock, atomics/lock-free, `epoll`/`io_uring`, isolation |
| 05 | [Networking and protocols](courses/05-networking-and-protocols/README.md) | IP/CIDR/NAT/MTU, TCP reliability & congestion, sockets & CLI triage, DNS/BGP/CDN, HTTP/3, gRPC, draining, RDMA |
| 06 | [Databases and storage](courses/06-databases-and-storage/README.md) | Indexes/joins, slotted pages, buffer pools, B+ trees, ACID/MVCC/locking, LSM trees & WAL recovery, S3/Parquet/caching |
| 07 | [Distributed systems](courses/07-distributed-systems/README.md) | Clocks, retries/fencing, replication/quorums/consistency, Raft consensus, sharding/2PC/sagas/outbox, Kafka/streams, classic teardowns |
| 08 | [Software engineering and resilience](courses/08-software-engineering-and-resilience/README.md) | Deep modules, state machines, ledgers, API contracts/migrations, testing/simulation, debugging, overload & rate limiting |
| 09 | [Cloud, observability, and security](courses/09-cloud-observability-and-security/README.md) | Linux triage, Docker/K8s/probes/GPUs, Prometheus/OTel/SLOs, CI/CD, TLS 1.3/auth/OWASP, VPC/IAM/Terraform |
| 10 | [AI systems and inference](courses/10-ai-systems-and-inference/README.md) | Python object model/GIL/`asyncio`, CUDA warps/tiling/Graphs/`nsys`, AI math/tensors/perplexity, Transformer memory/FlashAttention/PagedAttention, NCCL/FSDP/TP/PP/MoE, Xids/cluster ops, batching/disaggregation/quantization/speculative/Dynamo/XGrammar |

## Practice Arenas

| Arena | Format | How to run it |
| --- | --- | --- |
| [Algorithms](courses/algorithms/README.md) | One template per category + timed problems | Two passes: core categories first; `DP: bitmask`, `DP: interval`, `Cyclic sort`, and `Divide and conquer` once core is timed-fluent |
| [Practical Coding & LLD](courses/practical-coding/README.md) | 45-min machine coding, class design, & live debugging | Implement V1 unaided in modern C++, let an AI interviewer inject Part 2/3 twists, then compare against the 8 breakdowns |
| [System Design](courses/system-design/README.md) | 45-min blank-page architecture (`V1 → Break → Evolve`) | Design unaided from `PRACTICE.md`, run an adversarial AI mock, then read the matching pattern and breakdown |

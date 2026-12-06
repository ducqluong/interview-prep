# Resources

The source bank for the [roadmap](../ROADMAP.md). Each lesson's `## Further Reading` section picks exact chapters or sections from here as supplemental depth. For algorithms, read concept material only, never walkthroughs of assigned problems.

## Books in this folder

Check chapter and page numbers against these exact copies before citing them.

| Book | Edition | Tracks |
| --- | --- | --- |
| [Introduction to Algorithms (CLRS)](books/clrs.pdf) | 4th | Algorithms, 02 |
| [The Algorithm Design Manual](books/algorithm-design-manual.pdf), Skiena | 3rd | Algorithms, 02 |
| [Competitive Programmer's Handbook](books/competitive-programmers-handbook.pdf), Laaksonen | | Algorithms |
| [Mathematics for Computer Science](books/math-for-cs.pdf), Lehman, Leighton, and Meyer | MIT 6.042J, 2015 revision | 02 |
| [A Tour of C++](books/tour-of-cpp.pdf), Stroustrup | 3rd | 01 |
| [Effective Modern C++](books/effective-modern-cpp.pdf), Meyers | | 01, Practical coding |
| [The C++ Programming Language](books/cpp-programming-language.pdf), Stroustrup | 4th | 01 |
| [Computer Systems: A Programmer's Perspective](books/computer-systems.pdf), Bryant and O'Hallaron | 3rd, Global Edition | 01, 03, 04 |
| [Systems Performance](books/systems-performance.pdf), Gregg | 2nd | 02, 03, 09 |
| [The Linux Programming Interface](books/linux-programming-interface.pdf), Kerrisk | | 04, 05 |
| [C++ Concurrency in Action](books/cpp-concurrency-in-action.pdf), Williams | 2nd | 04, Practical coding |
| [Computer Networking: A Top-Down Approach](books/computer-networking-top-down.pdf), Kurose and Ross | | 05 |
| [Beej's Guide to Network Programming](books/beej-network-programming.pdf) | | 05 |
| [Database Internals](books/database-internals.pdf), Petrov | 1st | 06, 07 |
| [Designing Data-Intensive Applications](books/ddia.pdf), Kleppmann and Riccomini | 2nd | 06, 07, 08 |
| [A Philosophy of Software Design](books/philosophy-of-software-design.pdf), Ousterhout | 2nd, from an ebook | 08, Practical coding |
| [System Design Interview: An Insider's Guide](books/system-design-interview-vol1.pdf), Xu | Volume 1 | System design |
| [System Design Interview: An Insider's Guide](books/system-design-interview-vol2.pdf), Xu and Lam | Volume 2 (2022) | System design |
| [Serious Cryptography](books/serious-cryptography.pdf), Aumasson | 2nd (2024) | 09, deferred |
| [Programming Massively Parallel Processors](books/pmpp.pdf), Hwu, Kirk, and El Hajj | 4th (2023) | 10 |

*Operating Systems: Three Easy Pieces* is free online, linked under track 04.

## Free references by track

### Algorithms

- [Jeff Erickson's *Algorithms*](https://jeffe.web.engr.illinois.edu/teaching/algorithms/), for recurrences and correctness arguments; DP here stays bottom-up.
- [MIT 6.006, Spring 2020](https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/), [CP-Algorithms](https://cp-algorithms.com/), and the [USACO Guide](https://usaco.guide/).
- [NeetCode 150](https://neetcode.io/practice/practice/neetcode150), [LeetCode Graph Theory](https://leetcode.com/studyplan/graph-theory/), and the [CSES Problem Set](https://cses.fi/problemset/), for extra problems.

### 01 C++

- [learncpp.com](https://www.learncpp.com/), supplemental walkthroughs alongside *A Tour of C++*.
- [cppreference](https://en.cppreference.com/), [C++ Insights](https://cppinsights.io/), and the [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines).
- [Clang AddressSanitizer documentation](https://clang.llvm.org/docs/AddressSanitizer.html) and the [CMake tutorial](https://cmake.org/cmake/help/latest/guide/tutorial/index.html).

### 02 Data structures and analysis

- [Open Data Structures](https://opendatastructures.org/): ring buffers, skiplists, hash tables, heaps, red-black trees.
- [Abseil SwissTable design notes](https://abseil.io/about/design/swisstables).

### 03 Architecture and runtimes

- Ulrich Drepper, ["What Every Programmer Should Know About Memory"](https://www.akkadia.org/drepper/cpumemory.pdf).
- [Compiler Explorer](https://godbolt.org/) and [UC Berkeley CS 61C](https://cs61c.org/).
- Horace He, ["Making Deep Learning Go Brrrr From First Principles"](https://horace.io/brrr_intro.html), for the roofline model and GPU memory bandwidth.
- [Linux `perf` wiki](https://perfwiki.github.io/) and [Brendan Gregg's USE method](https://www.brendangregg.com/usemethod.html).

### 04 OS and concurrency

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/), the first explanation of processes, memory, concurrency, and persistence.
- Mara Bos, [*Rust Atomics and Locks*](https://marabos.nl/atomics/), chapters 1–3 and 7–8; the ideas carry over to C++.
- [Linux man-pages](https://man7.org/linux/man-pages/) and the [kernel BPF documentation](https://docs.kernel.org/bpf/).

### 05 Networking and protocols

- Ilya Grigorik, [*High Performance Browser Networking*](https://hpbn.co/).
- [RFC 9293: TCP](https://www.rfc-editor.org/rfc/rfc9293.html), [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html), and [MDN HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP).
- [Cloudflare Learning Center](https://www.cloudflare.com/learning/), [Protocol Buffers documentation](https://protobuf.dev/overview/), and the [gRPC deadline guide](https://grpc.io/docs/guides/deadlines/).
- [MDN: Server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events), for HTTP streaming semantics, and NVIDIA's [GPUDirect RDMA overview](https://docs.nvidia.com/cuda/gpudirect-rdma/), for zero-copy transfer concepts.

### 06 Databases and storage

- [CMU 15-445/645](https://db.cs.cmu.edu/courses/), selected lectures.
- Nishtala et al., ["Scaling Memcache at Facebook"](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala), NSDI 2013.
- DDIA chapter 8, "Transactions" (chapter 7 in the 1st edition), is active for topic 02.
- Deferred, for OLTP and database teams: Markus Winand, [*Use The Index, Luke!*](https://use-the-index-luke.com/), and the [PostgreSQL documentation](https://www.postgresql.org/docs/current/).

### 07 Distributed systems

- Papers: [Raft](https://raft.github.io/raft.pdf), [GFS](https://static.googleusercontent.com/media/research.google.com/en//archive/gfs-sosp2003.pdf), [Bigtable](https://static.googleusercontent.com/media/research.google.com/en//archive/bigtable-osdi06.pdf), [Amazon Dynamo](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf), [Spanner](https://static.googleusercontent.com/media/research.google.com/en//archive/spanner-osdi2012.pdf).
- Martin Kleppmann, ["How to do distributed locking"](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), and [Marc Brooker's blog](https://brooker.co.za/blog/).
- [MIT 6.5840](https://pdos.csail.mit.edu/6.824/) and [The Amazon Builders' Library](https://builder.aws.com/learn/topics/builders-library).

### 08 Software engineering and resilience

- Winters, Manshreck, and Wright, [*Software Engineering at Google*](https://abseil.io/resources/swe-book), and [Google Engineering Practices](https://google.github.io/eng-practices/).
- Dean and Barroso, ["The Tail at Scale"](https://doi.org/10.1145/2408776.2408794), and ["Latency Numbers Every Programmer Should Know"](https://gist.github.com/jboner/2841832).
- The [Google SRE Book](https://sre.google/sre-book/table-of-contents/), chapters 21–22 (handling overload, cascading failures).
- [Google Cloud API Design Guide](https://docs.cloud.google.com/apis/design) and [Stripe's idempotent requests](https://docs.stripe.com/api/idempotent_requests).
- For the payments ledger design (used by `courses/system-design/problems/03-payments-ledger.md`): [VisaNet Connect: Acceptance](https://developer.visa.com/capabilities/visanet-connect-acceptance), [Stripe PaymentIntents](https://docs.stripe.com/api/payment_intents), [Stripe's Ledger article](https://stripe.com/blog/ledger-stripe-system-for-tracking-and-validating-money-movement), and Modern Treasury's [ledger overview](https://docs.moderntreasury.com/ledgers/docs/overview) and [reconciliation guide](https://docs.moderntreasury.com/ledgers/docs/account-reconciliation).

### 09 Cloud, observability, and security

- [Google SRE books](https://sre.google/books/), [The Site Reliability Workbook](https://sre.google/workbook/table-of-contents/), [OpenTelemetry concepts](https://opentelemetry.io/docs/concepts/), and [Prometheus instrumentation practices](https://prometheus.io/docs/practices/instrumentation/).
- [Docker](https://docs.docker.com/get-started/), [Kubernetes concepts](https://kubernetes.io/docs/concepts/), [GitHub Actions](https://docs.github.com/en/actions/get-started), [AWS VPC](https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html), [AWS IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction.html), and [Terraform](https://developer.hashicorp.com/terraform/intro) documentation.
- [The Illustrated TLS 1.3 Connection](https://tls13.xargs.org/), the [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/), and the [OWASP API Security Project](https://owasp.org/projects/api-security-project).
- Deferred: [NIST SP 800-63-4](https://pages.nist.gov/800-63-4/).

### 10 AI systems and inference

- Python for AI systems: [Python Data Model](https://docs.python.org/3/reference/datamodel.html), [`gc`](https://docs.python.org/3/library/gc.html), [`asyncio`](https://docs.python.org/3/library/asyncio-dev.html), [`multiprocessing`](https://docs.python.org/3/library/multiprocessing.html), [PEP 703](https://peps.python.org/pep-0703/), [pybind11 GIL](https://pybind11.readthedocs.io/en/stable/advanced/misc.html), and [PyTorch CUDA semantics](https://docs.pytorch.org/docs/stable/notes/cuda.html).
- CUDA, kernels, and profiling: [NVIDIA CUDA C++ Programming Guide](https://docs.nvidia.com/cuda/cuda-c-programming-guide/), [CUDA C++ Best Practices Guide](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/), [Nsight Systems](https://docs.nvidia.com/nsight-systems/), [Nsight Compute Kernel Profiling Guide](https://docs.nvidia.com/nsight-compute/ProfilingGuide/), [OpenAI Triton](https://triton-lang.org/), [Modal GPU Glossary](https://modal.com/gpu-glossary), Mark Harris's ["An Efficient Matrix Transpose in CUDA C/C++"](https://developer.nvidia.com/blog/efficient-matrix-transpose-cuda-cc/), and Simon Boehm's ["How to Optimize a CUDA Matmul Kernel"](https://siboehm.com/articles/22/CUDA-MMM).
- Systems books and courses: Google DeepMind's [*How to Scale Your Model*](https://jax-ml.github.io/scaling-book/), Hugging Face's [*The Ultra-Scale Playbook*](https://huggingface.co/spaces/nanotron/ultrascale-playbook), Edward Z. Yang's ["PyTorch Internals"](https://blog.ezyang.com/2019/05/pytorch-internals/), [Stanford CS336](https://cs336.stanford.edu/), and [MIT 6.5940](https://hanlab.mit.edu/courses/2026-fall-65940).
- Collectives and cluster ops: [NVIDIA NCCL User Guide](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/usage/collectives.html), [NCCL Troubleshooting](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/troubleshooting.html), [GPUDirect RDMA](https://docs.nvidia.com/cuda/gpudirect-rdma/), [NVIDIA Xid Errors](https://docs.nvidia.com/deploy/xid-errors/), [NVIDIA DCGM](https://docs.nvidia.com/datacenter/dcgm/latest/), [PyTorch NCCL Flight Recorder](https://pytorch.org/blog/flight-recorder-nccl-timeouts/), [Kubernetes LeaderWorkerSet](https://lws.sigs.k8s.io/), and [Kueue](https://kueue.sigs.k8s.io/docs/overview/).
- Serving engines and stacks: [NVIDIA Dynamo Documentation](https://docs.nvidia.com/dynamo/latest/) and [Repository](https://github.com/ai-dynamo/dynamo), [NVIDIA NIXL](https://github.com/ai-dynamo/nixl), [NVIDIA TensorRT-LLM](https://nvidia.github.io/TensorRT-LLM/), and [vLLM V1 Architecture](https://blog.vllm.ai/2025/01/27/v1-alpha-release.html) / [Docs](https://docs.vllm.ai/).
- Papers: [FlashAttention](https://arxiv.org/abs/2205.14135), [FlashAttention-2](https://arxiv.org/abs/2307.08691), [FlashAttention-3](https://arxiv.org/abs/2407.08608), [ZeRO](https://arxiv.org/abs/1910.02054), [Megatron-LM](https://arxiv.org/abs/1909.08053), [Megatron-LM v2](https://arxiv.org/abs/2104.04473), [Selective Activation Checkpointing](https://arxiv.org/abs/2205.05198), [Ring Attention](https://arxiv.org/abs/2310.01889), [GQA](https://arxiv.org/abs/2305.13245), [Llama 3 (§3.3)](https://arxiv.org/abs/2407.21783), [DeepSeek-V3](https://arxiv.org/abs/2412.19437), [Orca](https://www.usenix.org/conference/osdi22/presentation/yu), [vLLM / PagedAttention](https://arxiv.org/abs/2309.06180), [SGLang / RadixAttention](https://arxiv.org/abs/2312.07104), [Sarathi-Serve](https://arxiv.org/abs/2403.02310), [DistServe](https://arxiv.org/abs/2401.09670), [FlashInfer](https://arxiv.org/abs/2501.01005), [AWQ](https://arxiv.org/abs/2306.00978), [SmoothQuant](https://arxiv.org/abs/2211.10438), [Speculative Decoding](https://arxiv.org/abs/2211.17192), [EAGLE](https://arxiv.org/abs/2401.15077), [Punica](https://arxiv.org/abs/2310.18547), [S-LoRA](https://arxiv.org/abs/2311.03285), [XGrammar](https://arxiv.org/abs/2411.15100), and [Outlines](https://arxiv.org/abs/2307.09702).

### Practical coding

- [Abseil Tips of the Week](https://abseil.io/tips/), for Google-idiomatic C++ API design, lifetime hygiene, clock/boundary injection, and testing seams.
- Winters, Manshreck, and Wright, [*Software Engineering at Google*](https://abseil.io/resources/swe-book), chapters 11–14 (testing, unit testing, test doubles, fakes over mocks).
- [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines), sections `I` (Interfaces), `R` (Resource Management), and `CP` (Concurrency).
- [GoogleTest Primer](https://google.github.io/googletest/primer.html), [Clang ThreadSanitizer](https://clang.llvm.org/docs/ThreadSanitizer.html), and [UndefinedBehaviorSanitizer](https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html).
- [Refactoring.Guru: Design Patterns in C++](https://refactoring.guru/design-patterns/cpp), as a concise syntax reference for Strategy, Observer, Decorator, Command, and State.

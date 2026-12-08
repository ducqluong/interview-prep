# Load Balancing, Graceful Draining, and RDMA

A load balancer decides which server answers each connection or request, and every deploy depends on it removing servers without breaking what they are serving. This lesson starts with taking one server out of rotation safely, then builds the two kinds of balancer, the algorithms they use to pick a backend, and the health checks that decide who is in the pool. It ends below the socket API, with RDMA, the transport GPU clusters use to move data without the CPU.

---

## 1. Removing One Server Without Breaking Anything

A deploy replaces server `b3` in a pool of ten. At the moment the deploy starts, `b3` has 40 requests in flight and 12 open streams, each sending LLM tokens over server-sent events for up to a minute. Killing the process drops all 52. Removing it from the balancer's list first isn't enough on its own either: the balancer only stops sending *new* work, and the clients already connected to `b3` keep using their connections.

A safe removal is a sequence, and it has to account for how long each layer takes to notice:

| Time | Step | What it achieves |
| --- | --- | --- |
| 0 s | `b3` starts failing its readiness check, but keeps serving | Balancers will stop routing new work to it |
| 0–10 s | Balancers' health checks notice and remove `b3` | New requests go to the other nine |
| 0 s on | `b3` sends HTTP/2 and gRPC `GOAWAY`, or `Connection: close` on HTTP/1.1 responses | Connected clients open new connections elsewhere instead of sending more here |
| up to deadline | In-flight requests and streams finish | No user-visible errors |
| deadline | Close whatever is left and exit | The process actually goes away |

A `GOAWAY` frame tells an HTTP/2 client "open no new streams on this connection," while streams already open run to completion.

The deadline is set by the longest work you intend to finish. A JSON API finishes in seconds; an LLM generation can stream for a minute or more, and a 30-second drain cuts it off mid-sentence. In Kubernetes, `terminationGracePeriodSeconds` is that deadline: after it, the pod gets `SIGKILL`. For a streaming LLM server, it must exceed the longest stream you are willing to complete, and the server must fail readiness first so no new streams start during the drain.

---

## 2. L4 vs. L7 Load Balancing

A balancer can work at two layers:

| | L4 (transport) | L7 (application) |
| --- | --- | --- |
| Sees | TCP/UDP packets and their 5-tuples | Whole HTTP requests: paths, headers, gRPC methods |
| Balances | **Connections**: every packet of one connection goes to one backend | **Requests**: each request can go to a different backend |
| Can | Forward at very high throughput; leave TLS end-to-end | Route by path or header, retry, rewrite, terminate TLS, measure per-request latency and errors |
| Cost | Cheap | Parses every request: more CPU and some latency |
| Examples | AWS NLB, Google Maglev, Linux IPVS | Envoy, nginx, HAProxy, AWS ALB |

An L4 balancer can also use **direct server return** (DSR): requests pass through the balancer, but backends send responses straight to the client with the service's address as the source. Responses are usually much larger than requests, so the balancer handles a fraction of the bytes.

### The gRPC Pinning Problem

A gRPC client opens **one** HTTP/2 connection and sends every request on it for hours. Behind an L4 balancer, that connection, and therefore every request from that client, lands on one backend:

| Event | Backends `b1`–`b4` | New backends `b5`–`b8` |
| --- | --- | --- |
| 20 clients connect | 5 connections each, all busy | — |
| Autoscaler adds 4 backends | Still 5 connections each, overloaded | **0 connections: idle** |

The new backends receive nothing until clients reconnect. The fixes balance requests instead of connections: an L7 proxy such as Envoy that spreads each client's streams over all backends, or client-side load balancing, where the gRPC client keeps connections to many backends and picks one per call.

---

## 3. Choosing a Backend

| Algorithm | Picks | Good for |
| --- | --- | --- |
| Round robin | The next backend in turn | Uniform, short requests |
| Least connections / least outstanding requests | The backend with the fewest requests in flight | Requests with very different costs |
| **Power of two choices** (P2C) | Two random backends; send to the less loaded | Near-optimal balance without global state |
| Consistent hashing on a key | The same backend for the same key | Cache affinity |

### Why Round Robin Fails LLM Traffic

LLM requests vary by 100× or more in cost: a 20-token answer versus a 4,000-token one. Round robin gives each backend the same *number* of requests, not the same *work*, so one backend that happens to receive three long generations falls far behind while others idle. Least outstanding requests routes each new request to the backend with the least in flight, steering around busy ones automatically.

### Power of Two Choices

Tracking every backend's exact load on every balancer is expensive and goes stale. P2C samples just two backends at random and sends the request to the less loaded of the two. That one comparison avoids the worst choices almost as well as checking every backend, and many independent balancers can run it without coordinating.

### Affinity by Key

Some backends hold state worth reusing. An LLM server keeps the attention state (the KV cache) for prompts it has recently processed; a request that shares a long prefix with an earlier one, such as the same system prompt, runs much faster on the server that already has that prefix cached. Consistent hashing on the prefix sends such requests to the same backend, and adding or removing a backend moves only a small share of keys.

---

## 4. Health Checks

| Kind | How | Catches |
| --- | --- | --- |
| **Active** | The balancer probes each backend's `/healthz` every few seconds | Dead or not-yet-ready servers, but only what the probe exercises |
| **Passive** (outlier detection) | The balancer watches real traffic and ejects backends with consecutive errors or timeouts | Servers that pass the probe but fail real requests |

The dangerous mistake is a health check that depends on something shared. If every backend's `/healthz` queries the same database, a two-second database hiccup fails every check at once, and the balancer ejects the whole fleet, turning a blip into a full outage. Liveness checks should test only the process itself. As a second guard, balancers can **fail open**: when every backend looks unhealthy, route to all of them anyway, since "all unhealthy at once" more likely means the check is wrong.

---

## 5. RDMA and GPUDirect

Everything so far goes through the kernel's socket layer: a `send` copies bytes from the application into the kernel, the kernel builds packets, and on the other side the kernel copies them into the receiving application. For moving gigabytes between GPU servers, those copies and the CPU time behind them become the bottleneck.

**RDMA** (remote direct memory access) lets a network card read and write a **registered region of another machine's memory directly**. The remote CPU doesn't run any code for the transfer, neither kernel copies the data, and there are no per-message syscalls on the data path. Latency is a few microseconds. RDMA runs over InfiniBand, or over Ethernet as RoCE.

**GPUDirect RDMA** removes one more hop. Without it, data headed for a GPU lands in host RAM first and is then copied into GPU memory over PCIe. With it, the network card reads and writes GPU memory directly:

| Path for a 2 GB tensor | Hops |
| --- | --- |
| TCP sockets | GPU → host RAM → kernel buffer → NIC → wire → NIC → kernel buffer → host RAM → GPU |
| RDMA | GPU → host RAM → NIC → wire → NIC → host RAM → GPU |
| GPUDirect RDMA | GPU → NIC → wire → NIC → GPU |

Disaggregated LLM serving depends on this. One GPU pool processes prompts (prefill) and another generates tokens (decode), so each request's KV cache, often gigabytes, must move from a prefill GPU to a decode GPU before the first token can be generated. Over a 400 Gb/s link with GPUDirect, 2 GB takes about 40 ms; through host-memory copies and the kernel's TCP stack it takes far longer and burns CPU on both ends. Libraries such as NVIDIA's NIXL wrap these transfers.

---

## 6. The Whole Front Door

```mermaid
flowchart LR
    clients["Clients"] --> l4["L4 balancer: connections by 5-tuple, optional DSR"]
    l4 --> l7["L7 proxies: per-request routing, retries, TLS"]
    l7 -->|"least outstanding, P2C, or prefix hash"| b1["Backend b1"]
    l7 --> b2["Backend b2"]
    l7 -.->|"draining: readiness failed, GOAWAY sent"| b3["Backend b3"]
    hc["Active probes + passive outlier detection"] -.-> l7
    b1 <-->|"GPUDirect RDMA: KV cache transfer"| b2
```

A balancer is only as good as its picture of the pool: health checks decide who is in it, draining decides how servers leave it, and the algorithm decides how work spreads among those that remain. Under all of it, the transport decides how fast bytes can move once a server is chosen.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §4.5 (middleboxes, including load balancers), §6.6 (data center networking: load balancing, multipath).
- Eisenbud et al., ["Maglev: A Fast and Reliable Software Network Load Balancer"](https://research.google/pubs/maglev-a-fast-and-reliable-software-network-load-balancer/), NSDI 2016.
- Mitzenmacher, ["The Power of Two Choices in Randomized Load Balancing"](https://www.eecs.harvard.edu/~michaelm/postscripts/mythesis.pdf), PhD thesis.
- [Envoy: outlier detection](https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/outlier).
- [NVIDIA GPUDirect RDMA documentation](https://docs.nvidia.com/cuda/gpudirect-rdma/).

---

## Q&A

<!-- id: net-drain-steps p1 -->
<details>
<summary>What is the four-step graceful draining sequence before a server exits?</summary>

Fail readiness, send `GOAWAY`/`Connection: close`, finish in-flight work up to deadline, exit.
</details>

<!-- id: net-drain-goaway p1 -->
<details>
<summary>What does an HTTP/2 <code>GOAWAY</code> frame instruct a connected client to do?</summary>

Open no new streams on this connection while letting in-flight streams finish.
</details>

<!-- id: net-drain-long-streams p2 -->
<details>
<summary>What sets <code>terminationGracePeriodSeconds</code> for a streaming LLM serving pod?</summary>

Must exceed the longest generation stream you intend to finish without mid-sentence cutoffs.
</details>

<!-- id: des-case-llm-stream-drain p1 -->
<details>
<summary>How do you deploy an LLM server without severing active 30–60 s SSE streams?</summary>

Fail readiness to stop routing, then set `terminationGracePeriodSeconds` longer than the longest stream.
</details>

<!-- id: net-lb-l4-vs-l7 -->
<details>
<summary>L4 vs. L7 load balancer: what unit does each balance?</summary>

L4 balances TCP/UDP connections by 5-tuple cheaply; L7 parses and balances individual HTTP requests.
</details>

<!-- id: net-lb-dsr p2 -->
<details>
<summary>What does direct server return (DSR) let an L4 load balancer skip?</summary>

Response traffic: backends reply straight to clients, bypassing the balancer.
</details>

<!-- id: net-lb-grpc-pinning -->
<details>
<summary>New gRPC pods behind an L4 load balancer get zero traffic. Why?</summary>

Long-lived HTTP/2 connections pin all requests to old pods; use L7 or client-side balancing.
</details>

<!-- id: net-lb-least-outstanding -->
<details>
<summary>Which load-balancing algorithm handles 100× variance in LLM request lengths best?</summary>

Least outstanding requests (or P2C on load), steering away from busy backends.
</details>

<!-- id: net-lb-p2c p1 -->
<details>
<summary>How does power-of-two-choices (P2C) load balancing work?</summary>

Samples two random backends and picks the less loaded—near-optimal without global state.
</details>

<!-- id: net-lb-consistent-hash p1 -->
<details>
<summary>Why use consistent hashing at a load balancer for LLM serving?</summary>

Routes prompts sharing a prefix to the backend holding their warm KV cache.
</details>

<!-- id: net-lb-active-passive p1 -->
<details>
<summary>Active vs. passive health checks (outlier detection) at a load balancer?</summary>

Active probes `/healthz` periodically; passive ejects backends failing real traffic.
</details>

<!-- id: net-lb-shared-dep-check -->
<details>
<summary>Why must liveness checks never query a shared database?</summary>

A DB blip fails every pod's check simultaneously, ejecting the entire fleet.
</details>

<!-- id: net-lb-fail-open p1 -->
<details>
<summary>Every backend suddenly fails its health check. What should a balancer do?</summary>

Fail open: route to all of them, since the check itself is likely wrong.
</details>

<!-- id: net-rdma p1 -->
<details>
<summary>What does RDMA bypass compared to normal TCP socket I/O?</summary>

Remote CPU, both kernels, and copies—NICs read/write remote RAM directly in microseconds.
</details>

<!-- id: net-gpudirect p2 -->
<details>
<summary>What extra hop does GPUDirect RDMA bypass for disaggregated LLM serving?</summary>

Host RAM: NICs transfer tensors (e.g., KV cache prefill→decode) directly between GPUs.
</details>

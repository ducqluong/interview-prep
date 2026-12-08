# Kubernetes, Probes, and GPU Scheduling

Running one container with `docker run` is trivial. Running dozens of replicas across multiple machines—restarting crashed processes, routing traffic only to healthy instances, shipping new images without dropping live requests, and scheduling exclusive GPUs—is what Kubernetes automates through a declarative reconciliation loop.

## 1. Starting From a Deployment Bug: Why Rolling Updates Drop Live Requests

Suppose you deploy `v2` of an HTTP or streaming API in Kubernetes. The new Pods start fine, yet every rollout produces a burst of `502 Bad Gateway` and `ECONNRESET` errors for 1–2 seconds.

The culprit is a distributed race inside Pod termination: the control plane removes the terminating Pod's IP from load-balancer Endpoints **at the exact same moment** kubelet sends `SIGTERM` to the container. If the container immediately closes its listening socket on `SIGTERM`, packets already routed by kube-proxy or the Ingress controller before the Endpoint update finishes propagating hit a closed port.

Understanding Kubernetes's object model, probes, termination sequence, and resource scheduling prevents that failure and the other common production outages.

## 2. Control Plane Reconciliation and Core Objects

Kubernetes stores desired cluster state in **etcd** (accessible only through the **API Server**). Every component—the **Scheduler**, Deployment controller, EndpointSlice controller, and each node's **kubelet**—runs a continuous **reconciliation loop**: read desired state, observe actual state, take one step to converge them.

```mermaid
flowchart LR
    EXT["External Client"] --> ING["Ingress / L7 Gateway"]
    ING --> SVC["Service (stable ClusterIP + DNS + Endpoints)"]
    SVC --> P1["Pod 1 (Ready)"]
    SVC --> P2["Pod 2 (Ready)"]
    DEP["Deployment (replicas = 2)"] -. "manages ReplicaSet → Pods" .-> P1
    DEP -.-> P2
    CP["Control Plane: API Server + etcd + Scheduler + Controllers"] -. "reconciles desired vs. actual" .-> DEP
```

| Object | Role |
| --- | --- |
| **Pod** | Smallest schedulable unit: one or more tightly coupled containers sharing a single network namespace (IP + `localhost` ports) and mounted volumes |
| **ReplicaSet / Deployment** | Maintains $N$ healthy Pods and orchestrates rolling updates and rollbacks |
| **Service** | Stable virtual IP (`ClusterIP`) and DNS name (`vllm.default.svc.cluster.local`) load-balancing across matching Ready Pods (`ClusterIP` for internal traffic; `NodePort` / `LoadBalancer` to expose externally) |
| **Ingress / Gateway** | L7 HTTP/HTTPS router (host/path rules, TLS termination) forwarding external traffic into Services |
| **ConfigMap / Secret** | Injects non-sensitive configuration and credentials as files or env vars without baking them into images |
| **DaemonSet** | Schedules exactly one Pod on every cluster node (log shippers, Prometheus `node-exporter`, NVIDIA GPU device plugin) |

Pods are ephemeral: when a Pod crashes or moves nodes, its replacement receives a **new IP address**. Callers therefore address a **Service** (stable virtual IP + DNS), whose Endpoints track only currently Ready Pods.

## 3. Requests, Limits, and QoS

Every container declares two resource quantities per resource (CPU and memory):

- **`requests`**: guaranteed minimum reserved by the **Scheduler** when placing the Pod onto a node.
- **`limits`**: hard ceiling enforced at runtime by host **cgroups** on that node.

| Resource | Exceeding `limit` causes | Operational rule |
| --- | --- | --- |
| CPU | CFS throttling (threads pause until the next 100 ms period, causing silent p99 spikes) | Size generously or omit tight CPU limits on latency-critical services |
| Memory | Immediate cgroup OOMKill (`SIGKILL`, exit code `137`, then `CrashLoopBackOff`) | Set `memory.request == memory.limit` (Guaranteed memory QoS) to prevent node overcommit evictions |

When a node runs low on memory, kubelet evicts Pods whose actual memory usage exceeds their `request` first (`BestEffort`, then `Burstable`), sparing `Guaranteed` Pods where `request == limit`.

## 4. Startup, Readiness, and Liveness Probes

Kubelet continuously runs up to three HTTP/TCP/exec probes against each container. Confusing them causes outage loops:

| Probe | Question it answers | Action on failure |
| --- | --- | --- |
| **Startup** | Has a slow-booting container (e.g., loading a 14 GB LLM into GPU HBM) finished initializing? | Suppresses readiness and liveness probes until it succeeds; kills the container only if the startup timeout expires |
| **Readiness** | Can this Pod serve requests right now? | Removes the Pod IP from Service Endpoints (traffic stops; container is **not** restarted) |
| **Liveness** | Is the process alive or permanently wedged/deadlocked? | Kills and restarts the container |

Two classic probe failures occur repeatedly in production:

1. **Missing startup probe on slow-booting workloads**: if a model server takes 90 seconds to load weights and has a 15-second liveness probe with no startup probe, kubelet kills the container at 15 seconds—locking it in an infinite `CrashLoopBackOff` before it ever finishes loading.
2. **Checking external dependencies inside a liveness probe**: if your liveness endpoint queries Postgres or Redis, a 5-second database blip fails liveness on *every* application Pod simultaneously, triggering a fleet-wide restart storm that turns a brief blip into a multi-minute outage. Check dependencies in **readiness** (if needed) or rely on per-request timeouts; keep **liveness** strictly local to the process.

## 5. Graceful Shutdown Timeline

Eliminating the rolling-deploy `502` race requires coordinating three settings: a `preStop` hook, application `SIGTERM` handling, and `terminationGracePeriodSeconds`.

```mermaid
sequenceDiagram
    participant CP as Control Plane
    participant LB as kube-proxy / Ingress
    participant P as Pod (Server)
    CP->>LB: Remove Pod IP from Service Endpoints
    CP->>P: Execute preStop hook (sleep 5–10 s)
    Note over LB: iptables / LB rules propagate; new traffic stops arriving
    CP->>P: Send SIGTERM
    Note over P: Stop accepting new connections, finish active requests/streams
    P-->>CP: Exit 0 (before terminationGracePeriodSeconds)
```

| Phase | Time | What happens |
| --- | --- | --- |
| Termination starts | `t = 0 s` | Control plane marks Pod `Terminating`, removes it from Endpoints, and runs `preStop` in parallel |
| `preStop` drain window | `t = 0..10 s` | App stays alive and serves the tail of packets still routed by stale load-balancer caches |
| `SIGTERM` delivered | `t = 10 s` | App stops accepting new connections (or sends HTTP/2 `GOAWAY` / `Connection: close`) and finishes in-flight requests |
| Grace timeout | `t = terminationGracePeriodSeconds` | If the process has not exited, kubelet sends `SIGKILL`, abruptly severing active requests and SSE streams |

For long-lived streaming workloads such as LLM Server-Sent Events (SSE), default `terminationGracePeriodSeconds: 30` is often too short: size it to cover `preStop` plus maximum generation time (e.g., `60–120 s`) so active streams finish cleanly.

## 6. GPU Scheduling and Custom-Metric Autoscaling

Standard Kubernetes CPU and memory primitives do not capture GPU hardware semantics:

- **NVIDIA GPU Device Plugin (`DaemonSet`)**: runs on every GPU node, discovers installed GPUs, and advertises them to kubelet as an extended resource (`nvidia.com/gpu: 1`).
- **Indivisible allocation**: unlike CPU millicores, GPUs are **non-compressible and exclusive** by default—a Pod requesting `nvidia.com/gpu: 1` owns the entire physical GPU. Fractional sharing requires hardware **MIG** (Multi-Instance GPU, partitioning A100/H100 SM/HBM slices) or GPU time-slicing.
- **Horizontal Pod Autoscaler (HPA)**: adjusts Deployment replica counts from observed metrics. Scaling on default **CPU%** breaks for GPU inference and I/O-bound APIs because host CPU often sits at 15% while GPU HBM KV-cache is 99% full and requests pile up in the scheduler queue. Connect Prometheus via a custom-metrics adapter (or **KEDA**) to autoscale on **queue depth, KV-cache utilization, or request latency** instead.
- **Separate signals per pool**: when prefill and decode run as separate GPU pools, scale prefill on its queue depth and time to first token, and decode on KV-cache HBM utilization and time per output token.
- **Cold starts**: a new inference Pod must pull its image and load model weights (140 GB for a 70B FP16 model) before serving, which takes minutes over the network. Pre-stage weights on node-local NVMe, or keep warm standby replicas, so scale-out takes seconds.

## Further Reading

- [Kubernetes Concepts](https://kubernetes.io/docs/concepts/): Cluster Architecture, Workloads (Pods, Deployments, DaemonSets), Services & Ingress.
- [Pod Lifecycle & Termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) and [Configure Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/).
- [Schedule GPUs](https://kubernetes.io/docs/tasks/manage-gpus/scheduling-gpus/) and [Horizontal Pod Autoscaling](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/).

## Q&A

<!-- id: ops-k8s-requests-vs-limits -->
<details>
<summary>Kubernetes resource <code>requests</code> vs. <code>limits</code>: where is each enforced?</summary>

The scheduler places Pods using `requests`; host cgroups enforce `limits` at runtime.
</details>

<!-- id: ops-k8s-cpu-throttle-vs-oom -->
<details>
<summary>What happens when a Kubernetes container hits its CPU limit vs. memory limit?</summary>

CPU limit causes CFS throttling (p99 spikes); memory limit triggers immediate OOMKill (exit `137`).
</details>

<!-- id: ops-k8s-mem-eq-limit p1 -->
<details>
<summary>Why set <code>memory.request == memory.limit</code> on production Pods?</summary>

Prevents node memory overcommit from evicting or OOM-killing Pods under host pressure.
</details>

<!-- id: ops-k8s-pod-def -->
<details>
<summary>What do containers inside the same Kubernetes Pod share?</summary>

One network namespace (shared IP and `localhost` ports) and mounted volumes.
</details>

<!-- id: ops-k8s-reconcile -->
<details>
<summary>How do Kubernetes controllers maintain desired cluster state?</summary>

Continuously reconcile actual state against desired state stored in `etcd`.
</details>

<!-- id: ops-k8s-service-role -->
<details>
<summary>Why call a Kubernetes Service instead of Pod IPs directly?</summary>

Pod IPs change on restart; a Service gives a stable ClusterIP/DNS across Ready Pods.
</details>

<!-- id: ops-k8s-ingress p1 -->
<details>
<summary>What does a Kubernetes Ingress / Gateway add on top of a ClusterIP Service?</summary>

L7 HTTP/HTTPS host/path routing and TLS termination from external traffic into Services.
</details>

<!-- id: ops-k8s-daemonset p1 -->
<details>
<summary>Which Kubernetes object runs one Pod on every node (e.g., GPU plugin, node-exporter)?</summary>

`DaemonSet`—automatically schedules one replica per cluster node.
</details>

<!-- id: ops-k8s-readiness-vs-liveness -->
<details>
<summary>Readiness probe failure vs. liveness probe failure in Kubernetes?</summary>

Readiness removes the Pod from Service Endpoints; liveness kills and restarts the container.
</details>

<!-- id: ops-k8s-startup-probe p1 -->
<details>
<summary>Why does a slow-booting vLLM Pod need a startup probe?</summary>

Delays liveness checks until weights finish loading, preventing premature restart loops.
</details>

<!-- id: ops-k8s-liveness-db-trap p1 -->
<details>
<summary>Why must a liveness probe never check an external database?</summary>

A brief DB hiccup fails every Pod's liveness simultaneously, triggering a fleet-wide restart storm.
</details>

<!-- id: ops-k8s-graceful-drain p1 -->
<details>
<summary>Why add a 5–10 s <code>preStop</code> sleep before handling <code>SIGTERM</code> in Kubernetes?</summary>

Endpoint removal propagates asynchronously with `SIGTERM`; sleeping drains new traffic before closing sockets.
</details>

<!-- id: ops-k8s-grace-period p1 -->
<details>
<summary>What happens if an LLM SSE stream outlives <code>terminationGracePeriodSeconds</code>?</summary>

kubelet sends `SIGKILL`, abruptly severing the active client stream.
</details>

<!-- id: ops-k8s-gpu-plugin p2 -->
<details>
<summary>How does Kubernetes learn which nodes have <code>nvidia.com/gpu</code> capacity?</summary>

NVIDIA's Device Plugin DaemonSet advertises each node's GPUs to the kubelet.
</details>

<!-- id: ops-k8s-gpu-exclusive p1 -->
<details>
<summary>Can two Pods share one <code>nvidia.com/gpu</code> by default?</summary>

No: GPUs are whole, exclusive units unless MIG or time-slicing is configured.
</details>

<!-- id: ops-k8s-custom-hpa p1 -->
<details>
<summary>Why does default CPU% HPA fail for GPU inference Pods?</summary>

CPU% ignores GPU queue depth and KV-cache HBM pressure; scale via Prometheus/KEDA custom metrics.
</details>

<!-- id: des-case-llm-autoscale-metrics p1 -->
<details>
<summary>Which metrics should autoscale disaggregated prefill vs. decode GPU pools?</summary>

Prefill: queue depth and TTFT; Decode: KV-cache HBM utilization and TPOT—never CPU%.
</details>

<!-- id: des-case-llm-cold-start p1 -->
<details>
<summary>Why do LLM GPU pods scale out slowly?</summary>

Downloading tens of GB of weights takes minutes; pre-stage them on local NVMe or keep warm standbys.
</details>

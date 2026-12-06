# Cloud, Observability, and Security

Running, observing, shipping, and defending production services from first principles: Linux host triage, containers and Kubernetes, Prometheus/OpenTelemetry and SLO burn-rate alerts, progressive delivery, TLS 1.3 and backend security, and cloud VPCs, IAM, and Terraform.

Modules 01–02 do not wait for earlier tracks; study them in parallel after Track 02.

## Supplemental Sources

- [Systems Performance, 2nd edition](../../resources/books/systems-performance.pdf)
- [Serious Cryptography, 2nd edition](../../resources/books/serious-cryptography.pdf) (chapter 13 for TLS)
- [Computer Networking: A Top-Down Approach](../../resources/books/computer-networking-top-down.pdf) (chapter 8)
- [Google SRE Books](https://sre.google/books/)
- [Kubernetes Concepts](https://kubernetes.io/docs/concepts/)
- [The Illustrated TLS 1.3 Connection](https://tls13.xargs.org/)
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)

## Modules

| # | Module | Lessons |
| --- | --- | --- |
| 01 | Linux ops, containers, and Kubernetes | 1. [Linux troubleshooting and containers](01-linux-ops-containers-and-kubernetes/01-linux-troubleshooting-and-containers.md)<br>2. [Kubernetes, probes, and GPU scheduling](01-linux-ops-containers-and-kubernetes/02-kubernetes-probes-and-gpu-scheduling.md) |
| 02 | Observability, SLOs, and delivery | 1. [Metrics, logs, traces, and SLOs](02-observability-slos-and-delivery/01-metrics-logs-traces-and-slos.md)<br>2. [CI/CD, progressive rollouts, and postmortems](02-observability-slos-and-delivery/02-cicd-rollouts-and-postmortems.md) |
| 03 | TLS, auth, and backend security | 1. [Cryptography primitives, TLS 1.3, and mTLS](03-tls-auth-and-backend-security/01-crypto-primitives-tls13-and-mtls.md)<br>2. [AuthN, AuthZ, and OWASP backend essentials](03-tls-auth-and-backend-security/02-authn-authz-and-owasp-basics.md) |
| 04 | Cloud networking, IAM, and IaC | 1. [VPC networking, subnets, routing, and security](04-cloud-networking-iam-and-iac/01-vpc-subnets-routing-and-security.md)<br>2. [IAM and Infrastructure as Code (Terraform)](04-cloud-networking-iam-and-iac/02-iam-and-terraform.md) |

## Core Concepts

<span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> core · <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> production/interview fluency · <span style="background:rgba(139,148,158,0.16);color:#8b949e;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P2</span> specialized/advanced.

### 1. Linux Ops, Containers & Kubernetes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Linux triage toolkit (`/proc`, `vmstat`, `iostat`, `df`/`du`, `dmesg`, `lsof`, `ss`, `tcpdump`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Bare metal vs. VMs (hypervisor + guest kernel) vs. containers (shared host kernel)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Docker images, OverlayFS layers, build cache ordering, & persistent volumes
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Namespaces (visibility isolation) vs. cgroups (resource limits)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Kubernetes requests vs. limits: CPU CFS throttling vs. memory OOMKill (exit `137`)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Core K8s objects (`Pod`, `Deployment`, `Service`, `Ingress`, `DaemonSet`) & `etcd` reconciliation loop
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Startup vs. readiness vs. liveness probes (and never checking external DBs in liveness)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Graceful shutdown race (`Endpoints` removal vs. `SIGTERM`, `preStop` sleep, `terminationGracePeriodSeconds`)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> `strace` `ptrace` production overhead warning vs. `perf`/eBPF
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Container PID 1 signal handling (`SIGTERM`) & zombie reaping
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> GPU scheduling (`nvidia.com/gpu` Device Plugin DaemonSet, indivisible vs. MIG) & custom-metric HPA / KEDA

### 2. Observability, SLOs & Delivery
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Three pillars: metrics (that), traces (where), structured JSON logs with `trace_id` (why)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Prometheus Counter (`rate`), Gauge, & Histogram vs. Summary (why per-Pod p99s cannot be averaged)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> High-cardinality label explosion (`user_id`/`request_id`) & Prometheus pull scraping
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> RED vs. USE checklists & OpenTelemetry `traceparent` propagation
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> SLIs, SLOs, SLAs, & error budgets ($99.9\% = 43.2\text{ min/month}$, why 100% is wrong)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> CI/CD immutable SHA-tagged artifacts, rolling vs. blue/green vs. canary rollouts, & feature flags
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Multi-window SLO burn-rate alerts (burn rate 14.4, `1h` + `5m` windows)
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Head-based vs. tail-based trace sampling
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Expand-and-contract DB migrations, automated canary rollback, & blameless postmortems

### 3. TLS, Auth & Backend Security
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Encoding (Base64) vs. hashing (`SHA-256`, salted `Argon2id`/`bcrypt`) vs. HMAC vs. encryption
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Symmetric AEAD (`AES-GCM`, nonce uniqueness) vs. asymmetric crypto (`ECDHE` forward secrecy, digital signatures)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> X.509 certificates, CA trust chains, TLS 1.3 1-RTT handshake, & mTLS
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> AuthN (`401`) vs. AuthZ (`403`) & server-side sessions vs. stateless JWTs (revocation, Base64 payload, `alg` pinning)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> OAuth 2.0 Authorization Code + PKCE vs. OIDC ID tokens
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> OWASP essentials: SQLi (parameterized queries), IDOR/BOLA, SSRF (DNS + private/link-local IP blocking), XSS (`HttpOnly`/CSP), CSRF (`SameSite`), & secret management
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> RBAC vs. ABAC, least privilege, & zero-trust service boundaries

### 4. Cloud Networking, IAM & IaC
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Account isolation, Regions vs. Availability Zones, & non-overlapping VPC CIDR planning
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Public vs. private subnets (route tables), Internet Gateway, NAT Gateway, & VPC Endpoints (PrivateLink)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Stateful Security Groups (SG chaining) vs. stateless Network ACLs (allow/deny + ephemeral ports)
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> IAM policy evaluation (`Explicit Deny → Explicit Allow → Implicit Deny`), short-lived STS/IRSA roles, & ARN least privilege
- <span style="background:rgba(217,83,79,0.16);color:#d9534f;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P0</span> Declarative Terraform (`init`/`plan`/`apply`), remote state + locking, `-/+` destroy-recreate warnings, & drift detection
- <span style="background:rgba(74,144,217,0.16);color:#4a90d9;padding:1px 6px;border-radius:4px;font-weight:600;font-size:0.85em">P1</span> Managed service shared responsibility: ALB vs. NLB, RDS Multi-AZ standby vs. Read Replicas, EKS control plane vs. worker nodes

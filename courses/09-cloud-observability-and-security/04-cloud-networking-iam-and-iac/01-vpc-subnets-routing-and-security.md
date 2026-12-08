# VPC Networking, Subnets, Routing, and Security

Cloud infrastructure turns physical racks, routers, and firewalls into software-defined APIs. Placing a web API and a relational database in a cloud VPC safely requires knowing how regions, Availability Zones, route tables, NAT gateways, VPC endpoints, and stateful vs. stateless firewalls work together.

## 1. Starting From a Placement Problem: Internet-Facing Web, Unreachable Database

Suppose you deploy a public API and a Postgres database in AWS. Two requirements seem to pull against each other:

1. Public users on the internet must reach your HTTPS API, while **nobody on the internet** may ever initiate a TCP connection to your app servers or Postgres.
2. Your private app servers still need to pull container images, fetch OS security patches, and call external APIs (such as Stripe) outbound.

Putting everything in one public subnet exposes Postgres to internet port scans; cutting off all outbound routing breaks package updates and third-party APIs. Cloud VPCs solve this cleanly by splitting traffic across **public subnets** and **private subnets** via **route tables**.

## 2. Regions, Availability Zones, and VPC CIDR Planning

Cloud physical and network isolation nests across three layers (inside an Account or Project boundary):

| Boundary | What it isolates | Latency & failure scope |
| --- | --- | --- |
| **Region** (`us-west-2`, `us-east-1`) | Geographic area hundreds of miles from other regions | Isolates regional disasters and data-residency rules; $30\text{–}150\text{ ms}$ RTT between regions |
| **Availability Zone (AZ)** | One or more independent datacenters with separate power, cooling, and fiber inside a region | Isolates single-facility failures; $\sim 1\text{–}2\text{ ms}$ RTT between AZs |
| **VPC (Virtual Private Cloud)** | Isolated virtual network assigned a private IPv4 CIDR block (e.g., `10.0.0.0/16`) | Isolates private IP addressing and routing from every other tenant |

Pick **non-overlapping CIDR blocks** across accounts and regions up front (for example, `10.10.0.0/16` for prod `us-east-1`, `10.20.0.0/16` for prod `us-west-2`, `10.30.0.0/16` for staging). Two VPCs that both pick `10.0.0.0/16` cannot be peered later because every destination address is ambiguous.

## 3. Subnets, Route Tables, IGW, NAT Gateway, and VPC Endpoints

A VPC is carved into **subnets**, and **every single subnet spans exactly one Availability Zone**. High availability requires creating matching subnets across at least two AZs.

Whether a subnet is **public** or **private** is determined by one thing only—its **route table**:

| Subnet type | Route table default entry (`0.0.0.0/0`) | Inbound internet? | Outbound internet? | What belongs here |
| --- | --- | --- | --- | --- |
| **Public subnet** | `0.0.0.0/0 → Internet Gateway (IGW)` | Yes (for instances with public IPs) | Yes | Load balancers (ALB/NLB), NAT Gateways, bastion hosts |
| **Private subnet** | `0.0.0.0/0 → NAT Gateway` (in a public subnet) | **No** (no IGW route) | Yes (source-NATed via NAT Gateway) | App servers, K8s worker nodes, GPU workers |
| **Isolated data subnet** | Local VPC route (`10.0.0.0/16 → local`) only | **No** | **No** | Relational databases, caches |

### Tracing both packet flows

1. **Inbound user request**: `Internet → IGW → ALB (public subnet) → App Pod (private app subnet) → Primary DB (private data subnet)`. The app and DB never hold public IPs and never accept connections from the internet.
2. **Outbound call to Stripe**: `App Pod (10.0.10.14) → NAT Gateway (public subnet, rewrites source IP to NAT's public Elastic IP) → IGW → Stripe`. Return packets hit the NAT Gateway's connection table and translate back to `10.0.10.14`; unsolicited inbound packets to the NAT Gateway are dropped.
3. **Private access to S3 / ECR / KMS**: routing gigabytes of container images or model weights through a NAT Gateway pays per-GB NAT data-processing charges. A **VPC Endpoint (Gateway Endpoint / PrivateLink)** routes traffic from private subnets directly to S3, ECR, or KMS over the cloud provider's private backbone—zero internet exposure and zero NAT bandwidth fees.

```mermaid
flowchart TB
    INET["Internet"] --> IGW["Internet Gateway"]
    subgraph vpc["VPC 10.0.0.0/16"]
        subgraph pub["Public Subnets (AZ-a, AZ-b)"]
            ALB["Application Load Balancer (L7)"]
            NAT["NAT Gateway"]
        end
        subgraph priv["Private App Subnets (AZ-a, AZ-b)"]
            APP1["App / K8s Nodes (AZ-a)"]
            APP2["App / K8s Nodes (AZ-b)"]
        end
        subgraph data["Private Data Subnets (AZ-a, AZ-b)"]
            DB1[("Primary DB (AZ-a)")]
            DB2[("Sync Standby DB (AZ-b)")]
        end
        EP["VPC Endpoint (PrivateLink → S3 / ECR)"]
    end
    IGW --> ALB
    ALB --> APP1
    ALB --> APP2
    APP1 --> DB1
    APP2 --> DB1
    DB1 -. "sync repl" .-> DB2
    APP1 -. "outbound API" .-> NAT -.-> IGW
    APP1 -. "private backbone" .-> EP
```

## 4. Security Groups vs. Network ACLs

Cloud VPCs provide two distinct virtual firewall layers:

| Property | Security Group (SG) | Network ACL (NACL) |
| --- | --- | --- |
| Attached to | Individual instance, ENI, Pod, or Load Balancer | Entire subnet |
| Statefulness | **Stateful**: allowing inbound TCP `443` automatically permits the return response packets | **Stateless**: every packet is evaluated independently; you must allow both inbound `443` *and* outbound ephemeral return ports (`1024–65535`) |
| Rule types | **Allow-only** (implicit deny for everything unmatched) | Numbered **Allow and Deny** rules evaluated in ascending order |
| Primary use | Service-to-service micro-segmentation | Broad subnet guardrails or explicitly denying one abusive source IP/CIDR |

Two operational details show up constantly in production debugging:

- **Security Group chaining**: configure `sg-db` to allow inbound port `5432` from source `sg-app` (another Security Group ID) rather than hard-coding IP addresses. As autoscaling creates and destroys app servers with new private IPs, DB firewall access updates automatically.
- **Stateless NACL gotcha**: allowing inbound TCP `443` on a NACL while forgetting to allow outbound ephemeral return ports (`1024–65535`) silently drops every HTTPS response packet—connections time out even though requests reach the server.

## 5. Managed Cloud Building Blocks and Shared Responsibility

Knowing what managed cloud primitives handle—and what remains your engineering responsibility—prevents both reinventing infrastructure and assuming the cloud solves application bottlenecks.

| Managed service | Examples | Handled by cloud provider | Still owned by you |
| --- | --- | --- | --- |
| **Managed load balancers** | **ALB** (L7 HTTP/gRPC path/host routing, TLS termination); **NLB** (L4 TCP/UDP, static IP, ultra-low latency) | Multi-AZ HA, horizontal scaling, health checks | Target readiness endpoints, idle timeouts, graceful stream draining |
| **Managed relational DB** | RDS Multi-AZ, Aurora, Cloud SQL | OS patching, automated backups, **Multi-AZ synchronous standby** for automatic HA failover (no reads), async **Read Replicas** for read scaling | Schema design, indexes, connection pooling, query tuning, sharding |
| **Managed object & KV** | S3, GCS, DynamoDB | Cross-AZ replication, disk replacement, partition infrastructure | Bucket policies, access patterns, partition-key cardinality, hot-key avoidance |
| **Managed Kubernetes** | EKS, GKE, AKS | Highly available control plane (`etcd`, API server, scheduler) and control-plane upgrades | Worker/GPU node pool sizing, probes, resource requests/limits, network policies |

## Further Reading

- [AWS VPC Concepts](https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html) (subnets, route tables, IGW, NAT Gateway, VPC Endpoints, Security Groups vs. NACLs).
- [AWS Well-Architected Framework: Reliability Pillar](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html).

## Q&A

<!-- id: ops-cloud-region-vs-az -->
<details>
<summary>Cloud Region vs. Availability Zone (AZ): compare failure scope and RTT.</summary>

Region isolates regional disasters (30–150 ms cross-region); AZ is an isolated datacenter (~1–2 ms intra-region).
</details>

<!-- id: ops-cloud-vpc-cidr p1 -->
<details>
<summary>Why pick non-overlapping VPC CIDR blocks across environments and regions?</summary>

Identical CIDRs (e.g., two `10.0.0.0/16` VPCs) cannot be peered due to ambiguous IP routing.
</details>

<!-- id: ops-cloud-subnet-az -->
<details>
<summary>How many Availability Zones does a single AWS VPC subnet span?</summary>

Exactly one AZ—multi-AZ availability requires creating subnets in multiple AZs.
</details>

<!-- id: ops-cloud-pub-vs-priv-subnet -->
<details>
<summary>What sole configuration makes a VPC subnet public vs. private?</summary>

Its route table: public subnets route `0.0.0.0/0` to an Internet Gateway; private subnets don't.
</details>

<!-- id: ops-cloud-nat-gateway p1 -->
<details>
<summary>What does a NAT Gateway allow instances in a private subnet to do?</summary>

Open outbound internet connections, while connections initiated from outside are blocked.
</details>

<!-- id: ops-cloud-nat-placement p1 -->
<details>
<summary>Which kind of subnet must a NAT Gateway live in?</summary>

A public subnet, whose route table reaches the Internet Gateway.
</details>

<!-- id: ops-cloud-vpc-endpoint p2 -->
<details>
<summary>What does a VPC Endpoint (PrivateLink) to S3 or ECR avoid?</summary>

NAT Gateway bandwidth fees and internet exposure by routing over the provider's private backbone.
</details>

<!-- id: ops-cloud-sg-vs-nacl -->
<details>
<summary>Security Group vs. Network ACL: compare attachment level and statefulness.</summary>

Security Groups attach to instances/ENIs and are stateful; NACLs attach to subnets and are stateless.
</details>

<!-- id: ops-cloud-nacl-deny p1 -->
<details>
<summary>Need to block one abusive source IP range: Security Group or Network ACL?</summary>

Network ACL—NACLs evaluate numbered Allow/Deny rules in order; Security Groups are allow-only.
</details>

<!-- id: ops-cloud-nacl-ephemeral p2 -->
<details>
<summary>Why can a Network ACL break HTTPS replies even when inbound port 443 is allowed?</summary>

NACLs are stateless, so outbound ephemeral return ports must also be explicitly allowed.
</details>

<!-- id: ops-cloud-sg-chaining p1 -->
<details>
<summary>Why allow port <code>5432</code> from <code>sg-app</code> instead of IP addresses on a DB Security Group?</summary>

Autoscaling app instances change IPs constantly; SG references update DB access automatically.
</details>

<!-- id: ops-cloud-alb-vs-nlb p1 -->
<details>
<summary>AWS ALB vs. NLB: which OSI layer and features does each provide?</summary>

ALB is L7 (HTTP/gRPC routing, TLS termination); NLB is L4 (TCP/UDP, static IP, ultra-low latency).
</details>

<!-- id: ops-cloud-rds-multiaz p1 -->
<details>
<summary>RDS Multi-AZ standby vs. Read Replica: compare replication and role.</summary>

Multi-AZ is sync standby for HA failover (no reads); Read Replicas replicate async to scale reads.
</details>

<!-- id: ops-cloud-rds-ownership p1 -->
<details>
<summary>On managed RDS, what database concerns do you still own?</summary>

Schema design, indexes, connection pooling, query patterns, and sharding.
</details>

<!-- id: ops-cloud-eks-ownership p2 -->
<details>
<summary>On managed Kubernetes (EKS/GKE), what does the cloud run vs. what do you manage?</summary>

Cloud runs HA control plane (`etcd`, API server); you manage node/GPU sizing, probes, and limits.
</details>

# IAM and Infrastructure as Code (Terraform)

Every cloud operation—launching a GPU node, reading an S3 object, opening a firewall port—is an authenticated HTTP API call. Two disciplines keep cloud infrastructure from turning into an unrepeatable security liability: **IAM** enforces least-privilege identity with short-lived credentials, and **Terraform** declares every network, role, and database in version-controlled code with locked state.

## 1. Starting From a Real Compromise: Static Keys and ClickOps

Suppose an engineer copies a long-lived `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` with `AdministratorAccess` into a container's environment variables or a staging server in the same cloud account as production. One SSRF bug or leaked log line hands an attacker permanent, unexpiring control of every production database.

Meanwhile, a second engineer fixes a firewall timeout by clicking through the web console directly in production—leaving staging and production silently different, undocumented, and impossible to reproduce or roll back.

Account isolation, IAM roles with short-lived STS tokens, and declarative Terraform eliminate both failure modes.

## 2. Account Isolation and IAM Policy Evaluation

Start with the outermost boundary: isolate **dev**, **staging**, and **prod** into **separate cloud accounts** (or GCP projects). Separate accounts bound IAM blast radius, API rate-limit quotas, and billing so a leaked staging key or runaway load test can never touch production data.

Inside an account, **IAM (Identity and Access Management)** authorizes every cloud API call across four building blocks:

- **Principals**: humans (SSO federated identities) and workloads (**IAM Roles** assumed by EC2 instance profiles, Kubernetes ServiceAccounts via **IRSA / OIDC Workload Identity**, or CI runners).
- **Policies**: JSON documents containing statements defined by four fields: `Effect` (`Allow` or `Deny`), `Action` (`s3:GetObject`), `Resource` (exact ARN), and optional `Condition` (source VPC, MFA, tag match).

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::models-prod/*"
    }
  ]
}
```

### Exact 3-step evaluation order

Whenever a principal makes an API call, IAM evaluates all applicable policies in strict precedence:

| Step | Check | Outcome |
| --- | --- | --- |
| 1 | Does **any** matching statement have `Effect: Deny`? | **Denied** (Explicit Deny always wins) |
| 2 | Does at least one matching statement have `Effect: Allow`? | **Allowed** |
| 3 | Neither matched | **Denied** (Implicit default deny) |

Trace an example: a user belongs to a group granting `Allow s3:*` on `*`, and also has an attached policy stating `Deny s3:DeleteObject` on `arn:aws:s3:::prod-bucket/*`. When the user calls `s3:DeleteObject` on `prod-bucket`, Step 1 matches an explicit `Deny`, so the call is **denied** regardless of how many `Allow` policies exist.

### Short-lived roles and least privilege

- **Roles over static keys**: never store static IAM user access keys in Kubernetes Secrets, `.env` files, or git. Attach an IAM Role (EC2 instance profile or Kubernetes IRSA / GCP Workload Identity): the workload exchanges a signed local identity token for **temporary STS credentials** that rotate automatically every hour, severely limiting blast radius if leaked.
- **Least privilege**: scope every statement to exact actions and exact resource ARNs (`s3:GetObject` on `arn:aws:s3:::models-prod/*`), never `s3:*` on `*`.

## 3. Declarative Infrastructure as Code (Terraform)

Imperative provisioning scripts (`aws ec2 create-vpc ...; aws ec2 create-subnet ...`) break halfway through and fail or duplicate resources when re-run. **Declarative IaC** (Terraform, OpenTofu, CloudFormation) describes the **desired end state** in version-controlled `.tf` files reviewed in pull requests; the engine computes the minimal idempotent diff of cloud API calls needed to converge actual infrastructure to that desired state.

```mermaid
flowchart LR
    HCL[".tf code in Git (PR reviewed)"] --> PLAN["terraform plan (diff HCL vs. state + live cloud)"]
    STATE[("Remote State + Lock (encrypted S3)")] <--> PLAN
    PLAN -->|approved| APPLY["terraform apply (execute cloud API diffs)"]
    APPLY --> CLOUD["VPC, Subnets, IAM, EKS, RDS"]
    APPLY --> STATE
```

### Core workflow and state mechanics

| Component / command | What it does | Failure prevented |
| --- | --- | --- |
| `terraform init` | Downloads provider plugins and connects to the configured remote state backend | Ensures reproducible provider versions and shared backend setup |
| `terraform.tfstate` | JSON map linking logical `.tf` resource blocks (`aws_vpc.main`) to real cloud IDs (`vpc-0a1b2c...`) | Lets Terraform update or delete existing resources instead of recreating duplicates |
| Remote state + **state locking** | Stores state in an encrypted shared backend (e.g., S3 + DynamoDB or S3 native lockfile) and acquires an exclusive lock during `plan`/`apply` | Prevents two engineers or concurrent CI pipelines from racing `apply` and corrupting state or creating orphaned resources |
| `terraform plan` | Refreshes live cloud state, diffs it against `.tf` code, and prints every create (`+`), in-place update (`~`), destroy (`-`), or **destroy-and-recreate (`-/+`)** | Catches catastrophic **`-/+` replacements** on stateful resources (like changing an RDS subnet group or VPC CIDR) *before* touching production |
| `terraform apply` | Executes the reviewed plan against cloud APIs and writes updated IDs back to state | Deterministic, auditable convergence |

### Configuration drift

When someone bypasses Git and edits a Security Group rule or IAM policy directly in the cloud console, real cloud infrastructure diverges from `.tf` code—**configuration drift**. Running `terraform plan` refreshes live cloud attributes, highlights every out-of-band change in the diff, and lets `terraform apply` restore parity (or prompts you to import the intended change into Git).

## Further Reading

- [AWS IAM Concepts](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction.html) (principals, roles, policy evaluation logic, STS temporary credentials).
- [IAM Roles for Service Accounts (IRSA)](https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html).
- [Terraform Introduction & Core Workflow](https://developer.hashicorp.com/terraform/intro) (state, remote locking, `plan`, `apply`, drift).

## Q&A

<!-- id: ops-iam-separate-accounts p1 -->
<details>
<summary>Why isolate dev, staging, and prod in separate cloud accounts?</summary>

Separates IAM blast radius, API quotas, and billing so dev mistakes never touch prod.
</details>

<!-- id: ops-iam-policy-tuple p2 -->
<details>
<summary>What four fields define an IAM policy statement?</summary>

`Effect` (`Allow`/`Deny`), `Action`, `Resource`, and optional `Condition`.
</details>

<!-- id: ops-iam-eval-order p1 -->
<details>
<summary>A user has <code>Allow s3:*</code> and <code>Deny s3:DeleteObject</code>. Can they delete objects?</summary>

No: an explicit Deny always overrides any Allow.
</details>

<!-- id: ops-iam-eval-chain p1 -->
<details>
<summary>In what order does AWS IAM resolve a request against its policies?</summary>

Explicit Deny wins, then explicit Allow; anything else is implicitly denied.
</details>

<!-- id: ops-iam-roles-vs-keys -->
<details>
<summary>Why attach IAM Roles (IRSA / instance profile) instead of static <code>AWS_ACCESS_KEY_ID</code> keys?</summary>

Issues short-lived STS tokens rotating hourly, minimizing blast radius if leaked.
</details>

<!-- id: ops-iam-least-priv-arn p1 -->
<details>
<summary>How do you apply least privilege to an IAM role reading an S3 model bucket?</summary>

Scope exact actions and ARNs (`s3:GetObject` on `arn:aws:s3:::models-prod/*`), never `s3:*` on `*`.
</details>

<!-- id: ops-iac-declarative -->
<details>
<summary>Declarative IaC (Terraform) vs. imperative setup scripts: what is the reliability advantage?</summary>

Computes minimal idempotent diffs to reach desired state; imperative scripts fail on re-runs.
</details>

<!-- id: ops-iac-tfstate p1 -->
<details>
<summary>What does <code>terraform.tfstate</code> store?</summary>

Maps resource blocks in `.tf` code to real cloud resource IDs (e.g., `vpc-0a1b2c`).
</details>

<!-- id: ops-iac-state-lock p1 -->
<details>
<summary>Why store Terraform state remotely (encrypted S3) with state locking?</summary>

Shares one source of truth across teams/CI and stops concurrent `apply` runs from corrupting state.
</details>

<!-- id: ops-iac-plan-destroy p2 -->
<details>
<summary>What does <code>-/+</code> in <code>terraform plan</code> warn about on a database or VPC?</summary>

Destroy-and-recreate rather than in-place update—which can wipe live data or sever networking.
</details>

<!-- id: ops-iac-drift p1 -->
<details>
<summary>Manual console edits diverge from the <code>.tf</code> code. What is this called?</summary>

Configuration drift between the real infrastructure and the declared code.
</details>

<!-- id: ops-iac-drift-detect p2 -->
<details>
<summary>How does Terraform detect configuration drift?</summary>

`terraform plan` refreshes live state and diffs it against the code.
</details>

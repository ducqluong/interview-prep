# CI/CD, Progressive Rollouts, and Postmortems

Most production outages are not triggered by hardware failures—they are triggered by a change pushed to production. Continuous Integration catches bugs before merge; progressive delivery limits the blast radius when a bug still slips past tests; blameless postmortems turn every incident into durable automated guardrails.

## 1. Starting From a Bad Deploy: 100% Blast Radius vs. Progressive Rollout

Suppose a subtle null-pointer dereference or bad routing rule only triggers on 1% of real production traffic (an edge-case header never seen in unit tests).

- **Big-bang deploy**: replacing all 100 servers simultaneously breaks traffic across the entire fleet at once, burning through a month's error budget in minutes while engineers scramble to rebuild and redeploy.
- **Progressive rollout**: sending 1% of traffic to one canary replica surfaces the error-rate spike immediately against the 99% baseline, triggers an automated rollback in seconds, and leaves 99% of users untouched.

## 2. CI/CD Pipelines and Immutable Artifacts

```mermaid
flowchart LR
    PR["Pull Request"] --> CI["CI: build + unit tests + ASan/UBSan/TSan + lint"]
    CI --> IMG["Immutable Image (app:git-a1b2c3d)"]
    IMG --> STG["Staging + Integration Tests"]
    STG --> CAN["Prod Canary (1–5% traffic + SLO gate)"]
    CAN -->|metrics healthy| FULL["Prod Ramp (25% → 100%)"]
    CAN -. "error/p99 regression" .-> RB["Auto-Rollback to Previous SHA"]
```

- **CI (Continuous Integration)** runs automatically on every pull request: compile cleanly with strict warnings, run unit and integration tests, execute runtime sanitizers (`ASan`, `UBSan`, `TSan` for C++ services to catch memory errors, undefined behavior, and data races before merge), and build one **immutable artifact** tagged with the exact git commit SHA (e.g., `api:a1b2c3d`), never a mutable `:latest` tag.
- **CD (Continuous Delivery / Deployment)** promotes that exact verified artifact byte-for-byte from staging to production. Because staging and production run the identical image digest, rollbacks simply re-point the deployment at the previous commit SHA—never recompiling during an incident.

## 3. Rollout Strategies and Database Compatibility

| Strategy | Mechanics | Rollback speed | Trade-off |
| --- | --- | --- | --- |
| **Rolling update** | Replaces replicas incrementally (e.g., 25% at a time) | Minutes (re-roll previous SHA) | Old (`v1`) and new (`v2`) code run concurrently; requires forward/backward API and schema compatibility |
| **Blue/Green** | Brings up a full parallel `green` fleet alongside `blue`, verifies it, then flips LB traffic at once | Instant (flip LB back to `blue`) | Temporarily doubles compute capacity; 100% of users switch simultaneously |
| **Canary** | Routes 1–5% of live production traffic to `v2`, compares RED/SLO metrics against the `v1` baseline, then ramps (`5% → 25% → 100%`) | Fast (shift 1% traffic off canary) | Smallest live blast radius; requires clean per-version metrics and enough traffic for statistical signal |
| **Feature flags** | Wraps new code paths behind dynamic runtime config, decoupling **deploy** (shipping binaries) from **release** (enabling behavior) | Instant (toggle config, zero redeploy) | Accumulates dead code branches ("flag debt") unless expired flags are cleaned up |

### Automated rollback triggers

Canary analysis should not depend on a human squinting at dashboards. Progressive delivery controllers (Argo Rollouts, Flagger) query Prometheus every minute during the canary window and **automatically abort and drain** the canary if `5xx` error rate, p99 latency, or SLO burn rate crosses a threshold compared to the baseline fleet.

### Expand-and-contract schema migrations

During a rolling update or canary, `v1` and `v2` share the same database at the same time. Dropping or renaming a column in one step breaks every running `v1` Pod immediately. Safe zero-downtime migrations use **expand and contract**:

| Phase | Schema change | Running code |
| --- | --- | --- |
| 1. Expand | Add new column `full_name` (nullable); keep old `name` column | `v1` still reads/writes `name` |
| 2. Dual-write & backfill | Deploy `v2` writing both `name` and `full_name`, reading `full_name` with fallback to `name`; backfill old rows | `v1` and `v2` coexist safely |
| 3. Switch reads | Deploy `v3` reading/writing only `full_name` | Zero code depends on `name` |
| 4. Contract | Drop unused `name` column in a final migration | Clean schema, zero downtime |

The same forward/backward compatibility rule applies to Protobuf/JSON wire schemas and serialized cache entries whenever two versions coexist in a rolling deploy.

## 4. Blameless Postmortems

After an incident is mitigated, teams write a **blameless postmortem**. The premise is mechanical, not sentimental: if one engineer's mistyped flag or missed edge case can take down production, the real defect is the missing system guardrail (missing CI check, unvalidated config, lack of canary gate, missing circuit breaker). Blaming individuals incentivizes hiding mistakes and leaves the broken system intact for the next engineer to hit.

An effective postmortem contains three concrete sections:

1. **Impact and timeline**: exact user-visible impact (error count, duration, error budget burned), time to detect (TTD), time to mitigate (TTM), and timestamped key events.
2. **Contributing causes**: why the bug bypassed pre-deploy checks, why it spread across the fleet, and what slowed detection or rollback.
3. **Prioritized, owned action items**: concrete engineering fixes with owners and due dates (adding a TSan test, adding an automated canary rollback metric, enforcing schema lint)—never vague promises such as "review PRs more carefully."

## Further Reading

- *Google SRE Book*: [Postmortem Culture](https://sre.google/sre-book/postmortem-culture/) and [Release Engineering](https://sre.google/sre-book/release-engineering/).
- [Argo Rollouts Concepts](https://argo-rollouts.readthedocs.io/en/stable/concepts/) (canary analysis and automated rollback).

## Q&A

<!-- id: ops-cd-ci-sanitizers p1 -->
<details>
<summary>Besides unit tests, what C++ runtime checks belong in CI on every PR?</summary>

`ASan`, `UBSan`, and `TSan` before building the immutable release image.
</details>

<!-- id: ops-cd-immutable-tag p1 -->
<details>
<summary>Why tag deployed container images by git commit SHA instead of <code>:latest</code>?</summary>

Guarantees identical bytes across staging/prod and deterministic rollbacks; `:latest` is mutable.
</details>

<!-- id: ops-cd-rolling-compat -->
<details>
<summary>Why does a rolling update require forward- and backward-compatible APIs?</summary>

Old and new Pods run simultaneously while replicas replace gradually.
</details>

<!-- id: ops-cd-canary-vs-bluegreen -->
<details>
<summary>Canary vs. blue/green deployment: compare blast radius and compute cost.</summary>

Canary tests 1–5% live traffic cheaply; blue/green flips 100% instantly at 2× compute cost.
</details>

<!-- id: ops-cd-feature-flags p1 -->
<details>
<summary>What do feature flags decouple in software delivery?</summary>

Code deployment from user release, allowing instant config rollback without redeploying binaries.
</details>

<!-- id: ops-cd-auto-rollback p1 -->
<details>
<summary>What triggers an automated rollback during a canary deployment?</summary>

Canary error rate, p99 latency, or SLO burn rate regressing past threshold versus the baseline fleet.
</details>

<!-- id: ops-cd-expand-contract -->
<details>
<summary>How does expand-and-contract rename a DB column without breaking a rolling update?</summary>

Add new column, dual-write and backfill, cut reads over, then drop the old column last.
</details>

<!-- id: ops-cd-blameless-postmortem p2 -->
<details>
<summary>Why do blameless postmortems target system guardrails instead of blaming the engineer?</summary>

Blaming people hides root causes; fixing missing CI, rollout, or alert guardrails prevents recurrence.
</details>

<!-- id: ops-cd-rollback-sha p1 -->
<details>
<summary>Images are tagged by commit SHA. How does a rollback work?</summary>

Re-point the deployment at the previous SHA's image; nothing is rebuilt mid-incident.
</details>

<!-- id: ops-cd-flag-debt p2 -->
<details>
<summary>What cost do feature flags accumulate over time?</summary>

Flag debt: dead code branches unless expired flags are removed.
</details>

<!-- id: ops-cd-canary-signal p1 -->
<details>
<summary>Besides a small traffic share, what does canary analysis need?</summary>

Per-version metrics and enough traffic for a statistically meaningful comparison.
</details>

<!-- id: ops-cd-rollout-controllers p2 -->
<details>
<summary>Which Kubernetes tools automate canary analysis and rollback?</summary>

Argo Rollouts and Flagger, querying Prometheus throughout the canary window.
</details>

<!-- id: ops-cd-ttd-ttm p2 -->
<details>
<summary>What do TTD and TTM measure in a postmortem?</summary>

Time to detect the incident, and time to mitigate it.
</details>

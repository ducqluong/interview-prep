# Multi-Region Active-Active Payment Authorization

Read after attempting [PRACTICE.md](../PRACTICE.md) #19. Pattern: [handling contention](../patterns/03-handling-contention.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- Authorize card payments from merchants worldwide: check the card's status, remaining credit, and fraud signals, and approve or decline.
- Record each approval so it can be captured (settled) later.

**Non-functional**

- p99 < 100 ms end to end.
- Survive the loss of a whole region; failover in seconds.
- Never approve spending beyond a card's limit by more than a small, known amount.
- No approved authorization is ever lost (RPO = 0 for approvals).

| Quantity | Calculation | Result |
| --- | --- | --- |
| Authorizations | Given | 20,000/s peak, across 3 regions |
| Cards | Given | 500 M; ~1 KB of live state each → 500 GB |
| Cross-region round trip | Physics: ~6,000–10,000 km | 60–150 ms |
| Latency budget left for consistency | 100 ms − network to merchant − fraud scoring | ~30–50 ms |

**Design driver.** One cross-region round trip consumes the entire latency budget, yet a card's credit limit is a single global quantity. The design has to keep limit checks local without letting regions spend the same money twice without bound.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Card` | `card_id`, `home_region`, `status`, `credit_limit_minor` | PK `card_id` |
| `Authorization` | `auth_id`, `card_id`, `amount_minor`, `merchant`, `state` (APPROVED, CAPTURED, VOIDED, EXPIRED), `network_txn_id` | PK `auth_id`; unique `network_txn_id` |
| `RegionBudget` | `card_id`, `region`, `allocated_minor`, `spent_minor` | PK `(card_id, region)` |

```http
POST /v1/authorizations
Idempotency-Key: <network transaction id>
{"card": "c_42", "amount_minor": 40000, "currency": "USD", "merchant": "m_9"}
→ 200 {"auth_id": "a_771", "decision": "APPROVED"}
→ 200 {"decision": "DECLINED", "reason": "insufficient_credit"}
```

## 3. V1: Simple Working Architecture

Two obvious designs, and why each fails:

```mermaid
flowchart LR
    M["Merchants worldwide"] --> P["us-east: primary auth service + database"]
    P -.->|"async replication"| S["eu-west: standby"]
```

**V1a: one primary region, async standby.** Every authorization runs in `us-east`; `eu-west` receives changes asynchronously and takes over in a disaster.

| Requirement | Result |
| --- | --- |
| Latency for European and Asian merchants | +60–150 ms round trip to `us-east`: over budget |
| RPO = 0 | Fails: approvals not yet replicated when `us-east` dies are lost |
| Failover in seconds | Promoting the standby, redirecting traffic, and verifying state usually takes minutes |

**V1b: synchronous global consensus on every authorization** (a Spanner-style database replicated across all three regions): every write needs a majority of regions to acknowledge, one or two cross-region round trips, 120–300 ms. Correct and durable, but far over the 100 ms budget.

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Home-Region Ownership With In-Region Synchronous Replication

Most of a card's transactions happen near its holder. Assign each card a **home region** that owns its authoritative state, and route each authorization to the card's home region (from the card number's issuer data or a lookup cached at the edge).

Within a region, replicate synchronously across three availability zones (separate data centers ~1–2 ms apart). An approval is acknowledged only after a majority of zones have it, so a whole data-center failure loses nothing: RPO = 0 within the region, for a ~2 ms cost.

| Case | Share of traffic | Latency |
| --- | --- | --- |
| Card used in its home region | ~95% | ~10–20 ms |
| Card used abroad, home region reachable | ~5% | + one cross-region trip: 70–170 ms, sometimes over budget |
| Home region unreachable | Rare | Can't decide at all, with this design alone |

The last two rows need a way to approve without asking the home region.

### 4.2 Bounded Divergence With Regional Budgets

**Fix.** Pre-split each card's remaining credit into per-region **budgets** (an escrow): each region owns a slice and can spend it with a purely local transaction, no cross-region call.

Card `c_42` has $3,000 of credit left, allocated by where it's usually used:

| Region | Allocated | Spent | Available |
| --- | --- | --- | --- |
| `us-east` (home) | $2,000 | $0 | $2,000 |
| `eu-west` | $500 | $0 | $500 |
| `ap-south` | $500 | $0 | $500 |

During a transatlantic partition, two $400 purchases arrive at the same moment, one in each region:

| Region | Check | Decision | Latency |
| --- | --- | --- | --- |
| `us-east` | $400 ≤ $2,000 available | Approve; spent → $400 | ~15 ms |
| `eu-west` | $400 ≤ $500 available | Approve; spent → $400 | ~15 ms |

Each decision used only its own region's slice, so the total approved ($800) can never exceed the $3,000 actually remaining, no matter how the partition behaves. Even if every region spent its whole slice, spending stays within the card's limit. Each region's check-and-spend is a conditional update on its own row:

```sql
UPDATE region_budgets
SET spent_minor = spent_minor + 40000
WHERE card_id = 'c_42' AND region = 'eu-west'
  AND spent_minor + 40000 <= allocated_minor;     -- 0 rows → decline or ask home region
```

A background **rebalancer** moves unused allocation toward regions where the card is being used (a traveler's budget follows them within minutes), always by taking from one region's available amount before granting to another. A single purchase larger than the local slice is forwarded to the home region, accepting the extra latency for that rare case.

The trade is explicit: approvals are always local and always within the limit, but a card can be declined in one region while unspent credit sits allocated elsewhere, until rebalancing catches up.

Why not simpler conflict handling? Two alternatives fail the requirements:

| Alternative | What happens in the partition trace | Problem |
| --- | --- | --- |
| Each region approves against its own copy of the full $3,000, reconciling later | Both regions see $3,000 available; a fraudster with a cloned card spends $3,000 in each region | Overspend bounded only by the number of regions × the limit |
| Last-write-wins on the balance | Both regions write `remaining = 2,600`; one write is discarded | One $400 purchase disappears from the books |
| **Per-region slices** | Each region can spend at most its own slice | Overspend impossible; occasional false declines |

The rebalancer's moves must themselves be safe: it decrements the donor region's `allocated_minor` with a conditional update (only if `allocated - spent` covers the amount) and only then increments the recipient, so allocations can never sum to more than the card's remaining credit, even if the rebalancer crashes between the two steps (a crash just leaves credit temporarily unallocated).

### 4.3 Retries Across Regions and Regional Failover

**Duplicates.** A card network that times out retries, possibly to another region. The network's transaction ID is the idempotency key, unique within a region. Because routing sends a card's requests to the same region in normal operation, retries usually land where the original did. During a failover, a retry can land in a new region before the original approval replicated; approval records are replicated asynchronously between regions, and a reconciliation job finds two approvals with the same `network_txn_id` and voids the second before capture.

**Losing a region.** Health checks plus global routing (anycast or geo-DNS) move traffic away from a failed region within seconds. Cards homed there keep working immediately in other regions against those regions' slices. The dead region's unspent slice is **frozen**, neither spendable nor reallocated, until the region recovers or its state is confirmed from in-region replicas. Freezing caps exposure: the worst case is that a frozen slice was partly spent just before the failure, and the frozen amount bounds that.

### Final Production Architecture

```mermaid
flowchart LR
    M["Card network / merchants"] --> GLB["Global routing by card home region; failover in seconds"]
    GLB --> RA["us-east: auth service"]
    GLB --> RB["eu-west: auth service"]
    GLB --> RC["ap-south: auth service"]
    RA --> DA[("Regional DB: 3-AZ sync, budgets + approvals")]
    RB --> DB2[("Regional DB")]
    RC --> DC[("Regional DB")]
    DA <-.->|"async replication of approvals"| DB2
    DB2 <-.-> DC
    REB["Budget rebalancer: moves unused slices"] -.-> DA
    REB -.-> DB2
    REB -.-> DC
    REC["Reconciliation: duplicate network_txn_id"] -.-> DA
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| One availability zone | None for approvals | Majority of zones still acknowledge |
| A whole region | Cards homed there lose their home slice | Other regions' slices keep working; home slice frozen; traffic rerouted in seconds |
| Cross-region partition | Rebalancing stops | Local approvals continue within slices; declines rise for travelers |
| Rebalancer bug | Allocations wrong | Invariant check: sum of allocations ≤ remaining credit, alarmed continuously |
| Duplicate approval after failover | Double hold on a card | Reconciliation voids duplicates before capture |

**Alert on:** p99 authorization latency per region; decline rate due to "budget exhausted locally" (rebalancing too slow); any card whose total allocations exceed remaining credit.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| More regions | Smaller slices; allocate proportionally to each card's recent regional spend |
| Products requiring zero overspend | Pay the latency for those cards: synchronous cross-region consensus |
| Fraud scoring | Features computed asynchronously; scoring by a local model within a 10–20 ms budget |
| 200k authorizations/s | Shard regional databases by `card_id`; budgets stay per card, so shards never coordinate |

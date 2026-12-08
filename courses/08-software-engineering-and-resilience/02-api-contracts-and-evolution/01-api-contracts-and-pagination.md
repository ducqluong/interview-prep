# API Contracts, Idempotent Mutations, and Pagination

An API is a promise to callers you don't control: they will retry, page through millions of results, and send requests you never imagined. This lesson starts from a pagination endpoint that gets slower and wrong as data grows, then builds the contract rules that keep an API correct under those conditions: method semantics, status codes, idempotent mutations, cursor pagination, and hard limits.

---

## 1. Page 2,000 of a Live Feed

A feed endpoint pages through posts, newest first:

```http
GET /v1/feed?offset=100000&limit=50
```

```sql
SELECT * FROM posts ORDER BY created_at DESC LIMIT 50 OFFSET 100000;
```

Two problems appear as the table grows:

- **It slows down linearly.** The database can't jump to row 100,000; it walks the index, reading and discarding 100,000 rows to return 50. Page 1 takes 2 ms; page 2,000 takes 400 ms.
- **It returns wrong results.** A user reads page 1 (posts 1–50). Ten new posts are published. They request page 2 with `offset=50`, but every old post has shifted down by 10 positions, so page 2 begins with posts they already saw on page 1. Deleted posts shift the other way and cause skipped items.

The query is correct SQL. The contract, "give me the rows at positions 50 to 99," is the wrong promise for data that changes.

---

## 2. Cursor (Keyset) Pagination

Instead of a position, the client sends back a **cursor**: the sort key of the last item it saw. The next page is "the 50 items after that key":

```http
GET /v1/feed?limit=50&after=eyJjIjoiMjAyNi0xMS0yOVQxMDowMDowMFoiLCJpIjo5ODF9
```

The cursor is an opaque, base64-encoded `(created_at, id)` of the last post on the previous page. The server decodes it and runs:

```sql
SELECT * FROM posts
WHERE (created_at, id) < ('2026-11-29T10:00:00Z', 981)
ORDER BY created_at DESC, id DESC
LIMIT 50;
```

With an index on `(created_at, id)`, the database seeks directly to the cursor's position and reads 50 rows, so page 2,000 costs the same as page 1. New posts published at the top don't shift anything below the cursor, so nothing repeats or disappears.

Two details make it correct:

- **The sort key must be unique.** Many posts can share a `created_at`. Adding `id` as a tiebreaker gives a total order, so a cursor names exactly one position.
- **The cursor is opaque.** Clients pass it back unchanged and never construct it, so the server can change what it encodes later.

The cost: no "jump to page 2,000," only next (and previous, with a reversed query). For infinite-scroll feeds and API clients iterating through everything, that is the right trade.

---

## 3. Methods and Status Codes as a Contract

Clients, proxies, and libraries act on HTTP's semantics without reading your docs. A proxy retries a timed-out `GET` automatically; it doesn't retry a `POST`. The methods have to mean what HTTP says they mean:

| Method | Idempotent | Use |
| --- | --- | --- |
| `GET` | Yes (and safe: no side effects) | Read |
| `PUT` | Yes | Replace the resource at a known URL |
| `DELETE` | Yes | Remove |
| `POST` | **No** | Create, or any action |
| `PATCH` | Not necessarily | Partial update |

Status codes tell clients what to do next:

| Class | Meaning | Client should |
| --- | --- | --- |
| `2xx` | Success | Proceed |
| `4xx` | The request is wrong | Fix it; don't retry unchanged. Exception: `429 Too Many Requests`, retry after backing off |
| `5xx` | The server failed | Retry with backoff, **if** the operation is idempotent |

Returning `500` for a validation failure makes clients retry an invalid request forever; returning `400` for an overloaded server makes them give up on a request that would have succeeded a second later.

---

## 4. Idempotent Mutations

A client sends `POST /v1/payments` to charge $50. The server charges the card, then its response is lost. The client times out and retries. Without protection, the card is charged twice.

The client generates a unique **`Idempotency-Key`** before the first attempt and sends the same key on every retry:

```http
POST /v1/payments
Idempotency-Key: 8b1f0c6e-2a4d-4f6b-9d1e-73b2c0a1e9f4
Content-Type: application/json

{"amount_cents": 5000, "currency": "USD", "source": "card_42"}
```

The server stores each key with a hash of the request body and the result, **in the same database transaction** as the payment itself:

```sql
BEGIN;
INSERT INTO idempotency_keys (key, request_hash, tx_id)
VALUES ('8b1f0c6e-...', 'sha256:91ac...', 'tx_901');   -- UNIQUE(key)
INSERT INTO ledger_lines ...;                           -- the payment
COMMIT;
```

| Request | `INSERT` into `idempotency_keys` | Response |
| --- | --- | --- |
| First attempt | Succeeds | Process the payment; return `201` with `tx_901` |
| Retry, same body | Unique-constraint violation | Look up the stored row; return the original `201` and `tx_901` without charging |
| Same key, **different body** | Unique-constraint violation; stored hash doesn't match | `409 Conflict`: the client reused a key for a different request |

Why it must be one transaction: if the key and the payment committed separately, a crash between them leaves either a charge with no key (the retry charges again) or a key with no charge (the retry reports success for money that never moved).

Why the request hash matters: without it, a client bug that reuses a key for a $500 payment would silently receive the stored result of the $50 one.

Keys are kept long enough to cover any realistic retry window, commonly 24 hours to a few days, then expired.

---

## 5. Limits From Day One

Every list endpoint and every request body needs a hard maximum, enforced by the server:

| Limit | Without it |
| --- | --- |
| Maximum page size (`limit` ≤ 100) | One `?limit=10000000` request loads millions of rows into memory and OOMs the server |
| Maximum request body size | A 2 GB upload ties up a worker and its memory |
| Per-caller rate limits | One misbehaving client consumes capacity meant for everyone |

Adding limits later is a breaking change for any client that depended on their absence, which is why they belong in version one.

---

## 6. The Contract, Summarized

```mermaid
flowchart LR
    client["Client"] -->|"GET with opaque cursor, limit ≤ 100"| list["List: keyset query on unique (sort key, id)"]
    client -->|"POST + Idempotency-Key"| mut["Mutation: key + request hash + effect in one transaction"]
    mut -->|"duplicate key, same hash"| replay["Return stored result"]
    mut -->|"duplicate key, different hash"| conflict["409 Conflict"]
    list --> codes["4xx: fix the request; 5xx: retry if idempotent; 429: back off"]
    mut --> codes
```

An API contract is what clients can rely on without reading your code: cursors that don't drift, mutations safe to retry, status codes that say whether retrying helps, and limits that hold no matter what a caller sends.

---

## Further Reading

- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110): HTTP Semantics, §9.2 (safe and idempotent methods), §15 (status codes).
- Brandur Leach, ["Implementing Stripe-like Idempotency Keys in Postgres"](https://brandur.org/idempotency-keys).
- [Use The Index, Luke: paging through results](https://use-the-index-luke.com/no-offset).
- [Google API Improvement Proposals: AIP-158 Pagination](https://google.aip.dev/158).

---

## Q&A

<!-- id: des-api-cursor-vs-offset p1 -->
<details>
<summary>Why does <code>OFFSET 100000 LIMIT 50</code> degrade linearly on large tables?</summary>

`OFFSET` scans and discards 100k rows; cursor pagination seeks the last key directly.
</details>

<!-- id: des-api-offset-drift p1 -->
<details>
<summary>What correctness bug hits <code>OFFSET</code> pagination on a live feed with concurrent inserts?</summary>

New inserts shift row offsets mid-pagination, skipping or duplicating items across pages.
</details>

<!-- id: des-api-keyset-tiebreak p1 -->
<details>
<summary>Why does a keyset cursor on <code>created_at</code> also need <code>id</code>?</summary>

Timestamps repeat; the tiebreaker gives a unique total order, so the cursor names one position.
</details>

<!-- id: des-api-http-idempotent -->
<details>
<summary>Which standard HTTP methods are idempotent, and which is not?</summary>

`GET`, `PUT`, and `DELETE` are idempotent; `POST` is not inherently idempotent.
</details>

<!-- id: des-api-http-4xx-vs-5xx -->
<details>
<summary>HTTP <code>4xx</code> vs. <code>5xx</code>: which class should clients retry with backoff?</summary>

Retry idempotent `5xx` server faults; never blindly retry `4xx` caller errors except `429`.
</details>

<!-- id: des-api-post-idempotency-key -->
<details>
<summary>How do you make an HTTP <code>POST</code> mutation safe to retry after a timeout?</summary>

Require a client-generated `Idempotency-Key` header so the server deduplicates retried writes.
</details>

<!-- id: des-case-pay-idempotency-tx p1 -->
<details>
<summary>How does a ledger guarantee <code>Idempotency-Key</code> stops double charges and payload mismatches?</summary>

Inserts `(idempotency_key, request_hash, tx_id)` with `UNIQUE` in the ledger ACID tx; mismatch returns `409`.
</details>

<!-- id: des-api-limits -->
<details>
<summary>Why must a list endpoint enforce a maximum page size from version one?</summary>

One huge `limit` OOMs the server, and adding a cap later breaks clients.
</details>

<!-- id: des-api-cursor-opaque p1 -->
<details>
<summary>Why make pagination cursors opaque to clients?</summary>

Clients can't construct them, so the server can change what they encode.
</details>

<!-- id: des-api-keyset-sql p2 -->
<details>
<summary>Newest-first feed, cursor <code>(t, 981)</code>. What <code>WHERE</code> clause fetches the next page?</summary>

`WHERE (created_at, id) < (t, 981)` with `ORDER BY created_at DESC, id DESC`.
</details>

<!-- id: des-api-cursor-tradeoff p1 -->
<details>
<summary>What does cursor pagination give up compared with <code>OFFSET</code>?</summary>

Jumping to an arbitrary page; clients can only move next or previous.
</details>

<!-- id: des-api-wrong-status p1 -->
<details>
<summary>A server returns <code>500</code> for a validation failure. What do clients do?</summary>

Retry an invalid request forever instead of fixing it.
</details>

<!-- id: des-api-idem-key-mismatch p1 -->
<details>
<summary>A client reuses an <code>Idempotency-Key</code> with a different request body. Response?</summary>

`409 Conflict`, detected because the stored request hash doesn't match.
</details>

<!-- id: des-api-idem-key-ttl p2 -->
<details>
<summary>How long should a server retain idempotency keys?</summary>

Long enough to cover any realistic retry window, commonly 24 hours to a few days.
</details>

<!-- id: des-api-patch-idempotent p2 -->
<details>
<summary>Is HTTP <code>PATCH</code> idempotent?</summary>

Not necessarily: a partial update like "append an item" changes state on each repeat.
</details>

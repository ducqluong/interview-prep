# HTTP, Its Versions, gRPC, and Streaming

HTTP is the protocol nearly every service speaks, and the history of its versions is a fight against one problem: one slow or lost thing holding up everything behind it. This lesson builds an HTTP exchange from its raw text, follows the same page load through HTTP/1.1, HTTP/2, and HTTP/3, and then covers the two things built on top that modern backends depend on: gRPC and streaming responses.

---

## 1. Forty Assets, One Server, 100 ms Away

A page needs 40 small files (scripts, styles, images) from one server with a 100 ms RTT, each taking a few milliseconds to produce:

| Version | How the 40 requests travel | Rough time after the handshake |
| --- | --- | --- |
| HTTP/1.1, one connection | One request at a time: send, wait for the full response, send the next | 40 RTTs ≈ 4 s |
| HTTP/1.1, 6 connections | 6 at a time, plus 5 extra handshakes | 7 rounds ≈ 0.7 s |
| HTTP/2, one connection | All 40 sent at once as interleaved streams | ≈ 1 RTT ≈ 0.1 s, until a packet is lost |
| HTTP/3 (QUIC) | All 40 at once; a lost packet delays only its own stream | ≈ 0.1 s, even with loss |

Each version removed one way that a single request blocked others. To see how, start with what a request is.

---

## 2. An HTTP Exchange

An HTTP request is a **method**, a **path**, **headers**, and an optional **body**. A response is a **status code**, headers, and a body. HTTP/1.1 sends them as plain text:

```http
POST /v1/orders HTTP/1.1
Host: api.example.com
Content-Type: application/json
Content-Length: 24
Idempotency-Key: 7f9c2e1a-4b

{"sku": "A12", "qty": 2}
```

```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /v1/orders/981

{"id": 981}
```

### Methods: Safe and Idempotent

| Method | Safe (no side effects) | Idempotent (repeating = doing it once) | Typical use |
| --- | --- | --- | --- |
| `GET` | Yes | Yes | Read |
| `HEAD` | Yes | Yes | Headers only |
| `PUT` | No | Yes | Replace the resource at a known URL |
| `DELETE` | No | Yes | Remove |
| `POST` | No | No | Create, or any action |
| `PATCH` | No | Not necessarily | Partial update |

Idempotency decides what may be retried automatically. A client or proxy that times out on a `GET` or `PUT` can safely send it again: the second copy has the same effect as the first. Retrying a timed-out `POST /charges` may charge a card twice, because the first attempt might have succeeded and only its response was lost. The fix is an **`Idempotency-Key`** header: the client sends the same unique key on every retry, and the server records the key with the result and returns the stored result for any repeat.

### Status Codes

| Class | Meaning | Common examples |
| --- | --- | --- |
| 2xx | Success | `200 OK`, `201 Created`, `204 No Content` |
| 3xx | Look elsewhere | `301`/`302` redirect, `304 Not Modified` (use your cached copy) |
| 4xx | The client's fault; don't retry unchanged (`429` is the exception, after backing off) | `400`, `401` not authenticated, `403` not allowed, `404`, `409` conflict, `429` too many requests |
| 5xx | The server's fault; may retry | `500` bug, `502` bad gateway, `503` unavailable or overloaded, `504` gateway timeout |

Two pairs carry real design weight:

- **`502` vs. `504`** come from a proxy describing its upstream. `502 Bad Gateway`: the upstream answered with garbage or reset the connection. `504 Gateway Timeout`: the upstream didn't answer in time.
- **`301` vs. `302`** for a URL shortener. A `301 Moved Permanently` lets browsers cache the redirect, so repeat clicks never reach your server: less load, but you lose click analytics and can't change the target. A `302 Found` is not cached, so every click hits your server and can be counted.

---

## 3. REST, RPC, and Serialization

Two ways to shape an API over HTTP:

- **REST** models resources addressed by URLs and manipulated with HTTP's methods: `GET /orders/981`, `DELETE /orders/981`. It suits public APIs and benefits from HTTP caching.
- **RPC** models remote functions: `OrderService.Create(request)`, with client and server code generated from a schema. It suits internal service-to-service calls.

The body format matters as much as the shape:

| Format | Size and speed | Schema | Evolution |
| --- | --- | --- | --- |
| JSON | Verbose text, slow to parse | Optional (JSON Schema, OpenAPI) | Add fields freely; readers must ignore unknown ones |
| Protocol Buffers | Compact binary, fast | Required `.proto` file; code generated | Fields identified by number |

Protobuf writes each field as a **tag** followed by its value. The tag packs the field number and a wire type into one varint: `(field_number << 3) | wire_type`. Field 1 holding the integer 150 encodes as three bytes:

| Bytes | Meaning |
| --- | --- |
| `08` | Tag: field 1, wire type 0 (varint): `(1 << 3) \| 0` |
| `96 01` | 150 as a varint: low 7 bits first, high bit set means "more bytes follow" |

The field's *name* never appears on the wire, only its number. That gives Protobuf its cardinal evolution rule: **never reuse or renumber a field number**. A reader built against an old schema decodes field 3 as whatever field 3 used to mean. New fields get fresh numbers, and removed ones are marked `reserved`.

---

## 4. HTTP/1.1: One Request at a Time

HTTP/1.1 keeps a TCP connection open between requests (**keep-alive**), saving the handshake. But on each connection, the next response can't start until the current one finishes, because responses have no labels saying which request they answer. A slow response blocks every request queued behind it on that connection: **head-of-line blocking at the HTTP layer**. Browsers work around it by opening about six connections per host, paying six handshakes and six slow starts.

## 5. HTTP/2: Many Streams on One Connection

HTTP/2 keeps HTTP's meaning (methods, headers, status codes) but changes the wire format to binary **frames**, each tagged with a **stream ID**. Every request-response pair is its own stream, and frames from different streams interleave freely on one TCP connection:

```mermaid
flowchart LR
    subgraph conn["One TCP connection"]
        f1["HEADERS stream 1"] --> f2["HEADERS stream 3"] --> f3["DATA stream 1"] --> f4["DATA stream 3"] --> f5["DATA stream 1, END"]
    end
```

A slow response on stream 1 no longer blocks stream 3. HTTP/2 also compresses headers with **HPACK**, which matters when 40 requests each repeat the same cookies and user agent.

The remaining problem is underneath. All streams share **one TCP byte stream**, and TCP delivers bytes in order. When one packet carrying stream 1's data is lost, the packets behind it, holding stream 3's and stream 5's frames, sit in the receiver's kernel buffer until the retransmission arrives. One lost packet stalls every stream: **head-of-line blocking at the TCP layer**. On a lossy mobile network, HTTP/2's single connection can do worse than HTTP/1.1's six.

## 6. HTTP/3: Streams Inside the Transport

HTTP/3 runs over **QUIC**, a transport built on UDP that implements reliability, congestion control, and streams itself, in user space. Because QUIC knows which stream each packet belongs to, a loss on stream 1 delays only stream 1; stream 3's packets are delivered as they arrive.

QUIC also changes setup and mobility:

| Feature | How | Benefit |
| --- | --- | --- |
| Combined handshake | Transport and TLS 1.3 handshakes happen together | 1 RTT for a new connection (TCP + TLS 1.3 needs 2) |
| 0-RTT resumption | A returning client sends request data in its first packet | 0 RTT; the early data can be replayed by an attacker, so it must be idempotent |
| Connection IDs | Connections are named by an ID, not the 5-tuple | A phone moving from Wi-Fi to cellular keeps its connection |

The costs: some networks block or rate-limit UDP, so clients must fall back to TCP, and processing packets in user space uses more CPU than the kernel's TCP stack.

| Version | Transport | Multiplexing | Head-of-line blocking |
| --- | --- | --- | --- |
| HTTP/1.1 | TCP | None per connection | HTTP layer and TCP layer |
| HTTP/2 | TCP | Interleaved streams | TCP layer only |
| HTTP/3 | QUIC over UDP | Streams in the transport | Per stream only |

---

## 7. gRPC

**gRPC** is RPC over HTTP/2 with Protobuf messages. A service is defined in a `.proto` file, and client stubs and server skeletons are generated from it. Each call is one HTTP/2 stream.

| Call type | Shape | Example |
| --- | --- | --- |
| Unary | One request, one response | `GetUser` |
| Server streaming | One request, a stream of responses | Token-by-token generation, a watch |
| Client streaming | A stream of requests, one response | Uploading a file in chunks |
| Bidirectional | Both sides stream independently | Chat, interactive sessions |

Every call should carry a **deadline**, and gRPC propagates the remaining time to downstream calls in the request metadata. If a call has 200 ms left when it reaches service B, B's call to service C gets at most 200 ms, and when the deadline passes, every service in the chain cancels its share of the work instead of finishing an answer nobody will read.

---

## 8. Streaming Responses

Some responses are produced over time: an LLM generating tokens, a log tail, a progress feed. Four mechanisms deliver them:

| Mechanism | How | Used by |
| --- | --- | --- |
| Chunked transfer encoding (HTTP/1.1) | Body sent in length-prefixed chunks; total length unknown up front | Any streaming HTTP/1.1 response |
| **Server-sent events** (SSE) | One long `text/event-stream` response; each event is `data: ...` lines ended by a blank line | OpenAI-style chat completion APIs |
| gRPC server streaming | Messages as frames on one HTTP/2 stream | Internal token streaming, watches |
| WebSocket | Upgrades the connection to a two-way message channel | Interactive apps needing client-to-server messages too |

An LLM API streams each token as an SSE event the moment it is decoded:

```http
HTTP/1.1 200 OK
Content-Type: text/event-stream

data: {"token": "The"}

data: {"token": " answer"}

data: [DONE]
```

Users feel time to the first token, not total generation time, so every hop must pass events through immediately. A proxy that **buffers** the response until it is complete, as nginx does by default with `proxy_buffering on`, turns a 20-second stream into one blob that arrives after 20 seconds. Streaming endpoints disable buffering on every proxy in the path.

SSE is one-way, server to client, over ordinary HTTP. WebSocket is two-way, after an upgrade handshake, which is more than a token stream needs.

---

## 9. The Whole Stack

```mermaid
flowchart TB
    sem["HTTP semantics: methods, status codes, headers, Idempotency-Key"] --> h1["HTTP/1.1: text, one request at a time per connection"]
    sem --> h2["HTTP/2: binary frames, many streams per TCP connection"]
    sem --> h3["HTTP/3: streams inside QUIC over UDP"]
    h2 --> grpc["gRPC: Protobuf over HTTP/2 streams, deadlines propagated"]
    h1 --> sse["SSE and chunked streaming"]
    h2 --> sse
    h2 --> gs["gRPC server streaming"]
    h3 --> sse
```

The meaning of HTTP stayed fixed while the transport underneath changed twice, each time to stop one stalled piece from holding up the rest. gRPC and streaming sit on the newer transports and inherit both their strengths and their remaining failure modes.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §2.2 (the Web and HTTP: persistent connections, message format, HTTP/2), §3.8 (evolution of transport-layer functionality: QUIC).
- Ilya Grigorik, [*High Performance Browser Networking*](https://hpbn.co/): chapters 11–12 (HTTP/1.1 and HTTP/2).
- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110): HTTP Semantics (methods, status codes).
- [RFC 9000](https://www.rfc-editor.org/rfc/rfc9000): QUIC.
- [Protocol Buffers encoding](https://protobuf.dev/programming-guides/encoding/).

---

## Q&A

<!-- id: net-http-anatomy p1 -->
<details>
<summary>What four elements make up an HTTP request message?</summary>

Method, path, headers, and an optional body.
</details>

<!-- id: net-http-safe-idempotent -->
<details>
<summary>Safe vs. idempotent HTTP method?</summary>

Safe has no side effects (`GET`); idempotent means repeating equals once (`PUT`, `DELETE`).
</details>

<!-- id: net-http-post-retry p1 -->
<details>
<summary>Why shouldn't a proxy automatically retry a timed-out <code>POST</code> request?</summary>

`POST` is not idempotent, so retrying can duplicate side effects (e.g., double-charging).
</details>

<!-- id: net-http-idempotency-key -->
<details>
<summary>How do you make a retried <code>POST</code> safe against duplicate execution?</summary>

Attach an `Idempotency-Key` header so the server deduplicates repeated requests.
</details>

<!-- id: net-http-4xx-5xx -->
<details>
<summary>Which HTTP error class is retryable: 4xx or 5xx?</summary>

5xx (server fault) may retry; 4xx (client fault) should not, except `429` after backoff.
</details>

<!-- id: net-http-502-504 p1 -->
<details>
<summary><code>502 Bad Gateway</code> vs. <code>504 Gateway Timeout</code>: what happened upstream?</summary>

`502`: upstream sent invalid data or reset; `504`: upstream didn't answer in time.
</details>

<!-- id: des-case-url-301-302 p1 -->
<details>
<summary>URL shortener <code>301</code> vs. <code>302</code> redirect: what is the trade-off?</summary>

`301` caches in browsers (lower load, breaks analytics); `302` hits your server every click.
</details>

<!-- id: net-http-rest-vs-rpc -->
<details>
<summary>REST vs. RPC: how does each model an API?</summary>

REST manipulates URL-addressed resources via HTTP verbs; RPC invokes remote functions via generated clients.
</details>

<!-- id: net-http-protobuf-tag p2 -->
<details>
<summary>What does the Protobuf byte <code>0x08</code> before a varint encode?</summary>

The tag: field number 1, wire type 0, as `(1 << 3) | 0`.
</details>

<!-- id: net-http-protobuf-evolution p1 -->
<details>
<summary>What is the cardinal rule when evolving a Protobuf schema?</summary>

Never reuse or renumber field numbers; add new fields as optional with fresh numbers.
</details>

<!-- id: net-http-h1-hol -->
<details>
<summary>What causes HTTP/1.1 head-of-line blocking?</summary>

A connection carries one request at a time, so a slow response blocks those queued behind it.
</details>

<!-- id: net-http-h1-workaround p1 -->
<details>
<summary>How do browsers work around HTTP/1.1 head-of-line blocking?</summary>

They open about 6 parallel TCP connections per host.
</details>

<!-- id: net-http-h2 -->
<details>
<summary>How does HTTP/2 eliminate HTTP/1.1's application-layer head-of-line blocking?</summary>

Multiplexes interleaved binary streams over one TCP connection (with HPACK header compression).
</details>

<!-- id: net-http-h2-tcp-hol -->
<details>
<summary>Why does one dropped packet still stall every HTTP/2 stream on that connection?</summary>

All streams share one TCP byte stream, whose in-order delivery blocks until retransmission.
</details>

<!-- id: net-http-quic -->
<details>
<summary>How does HTTP/3 (QUIC) eliminate TCP's cross-stream head-of-line blocking?</summary>

Runs over UDP with independent per-stream recovery, so loss stalls only that stream.
</details>

<!-- id: net-http-quic-handshake p1 -->
<details>
<summary>How many RTTs does a QUIC handshake need (new vs. resumed)?</summary>

1 RTT new (combined transport + TLS 1.3); 0-RTT resumed (early data is replayable).
</details>

<!-- id: net-http-quic-migration p1 -->
<details>
<summary>How does a QUIC connection survive switching from Wi-Fi to cellular?</summary>

Connections are keyed by connection IDs rather than the IP/port 5-tuple.
</details>

<!-- id: net-grpc-what p1 -->
<details>
<summary>What transport and serialization protocol stack underlies gRPC?</summary>

Protobuf messages framed over HTTP/2 streams, generated from `.proto` service definitions.
</details>

<!-- id: net-grpc-call-types p1 -->
<details>
<summary>What are gRPC's four call types?</summary>

Unary, server streaming, client streaming, and bidirectional streaming.
</details>

<!-- id: net-grpc-deadline p1 -->
<details>
<summary>Why does gRPC propagate deadlines into downstream request metadata?</summary>

Downstream services see remaining budget and cancel together instead of doing wasted work.
</details>

<!-- id: net-stream-sse p1 -->
<details>
<summary>How does Server-Sent Events (SSE) stream LLM tokens over HTTP?</summary>

One long `text/event-stream` response emitting `data:` lines separated by blank lines.
</details>

<!-- id: net-stream-ws-vs-sse -->
<details>
<summary>WebSocket vs. SSE: key communication-model difference?</summary>

WebSocket upgrades to a bidirectional message channel; SSE is one-way server-to-client HTTP.
</details>

<!-- id: net-stream-buffering p1 -->
<details>
<summary>An SSE chat response arrives all at once after 20 s instead of per-token. Likely cause?</summary>

A proxy buffers the full response (e.g., nginx default `proxy_buffering on`).
</details>

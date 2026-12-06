# Real-Time Updates

Some products must push changes to clients the moment they happen: a chat message, a live score, a teammate's cursor. The tension: holding millions of connections open makes servers stateful (a message must reach the specific machine holding the recipient's connection), and stateful servers are hard to deploy, scale, and recover.

## 1. When You Spot This Pattern

- Chat, live comments, collaborative editing, multiplayer games.
- "Show who's online / typing / viewing."
- Updates must arrive in under a second, not on the next refresh.
- Millions of concurrently connected clients, most of them idle at any moment.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["1M clients"] -->|"GET /updates every 1 s"| API["Stateless API servers"]
    API --> DB[("Database")]
```

Each client asks "anything new?" every second (short polling):

| Quantity | Value |
| --- | --- |
| Connected clients | 1,000,000 |
| Requests | 1,000,000/s, each a database query |
| Requests that find something new | ~1% (a user gets a message every couple of minutes) |
| Wasted work | ~990,000 requests/s returning empty |
| Average delay before seeing a message | ~0.5 s, plus request time |

Polling less often cuts the load but raises the delay; polling more often does the reverse. Polling can't be both cheap and immediate.

## 3. Step-by-Step Evolution

### 3.1 Choose a Push Transport

| Transport | How it works | Direction | Notes |
| --- | --- | --- | --- |
| Short polling | Client asks every N seconds | Client pulls | Simple; wasteful or slow |
| Long polling | Server holds the request open until there is data or ~30 s pass, then the client asks again | Server responds when ready | Works everywhere; one request per message |
| **SSE** (server-sent events) | One long HTTP response; server writes `data: ...` lines as events happen; the browser reconnects automatically, sending `Last-Event-ID` so the server resumes from the right point | Server → client only | Plain HTTP; ideal for notifications and token streams |
| **WebSocket** | An HTTP connection upgraded to a persistent two-way channel over TCP | Both ways | Lowest latency for chat, games, collaboration |

Chat needs two-way, frequent messages: WebSockets. A notification feed only needs server push: SSE is simpler.

### 3.2 Separate Connection Holders From Logic, and Route Through a Registry

Holding sockets on the same servers that run business logic means every deploy drops every connection. So split them:

- **Gateways** only hold connections: authenticate on connect, forward client frames to backend services, write server events to sockets. One gateway holds ~100k–500k mostly idle connections.
- **Backend services** stay stateless.

Now a message must find the gateway holding the recipient. A **connection registry** maps `user_id → gateway_id`, stored in Redis with a TTL that the gateway refreshes while the connection lives. Trace Alice (on gateway 1) messaging Bob (on gateway 3):

| Step | Component | Action |
| --- | --- | --- |
| 1 | Gateway 1 | Receives Alice's frame, forwards it to the message service |
| 2 | Message service | Stores the message (the durable copy comes first) |
| 3 | Message service | Looks up Bob in the registry: `bob → gw3` |
| 4 | Message service | Publishes the message to gateway 3's channel (pub/sub) |
| 5 | Gateway 3 | Writes it to Bob's socket |
| 6 | If Bob had no entry | Send a push notification; Bob fetches from the store when he reconnects |

Storing before delivering means push is best-effort: a lost real-time delivery is repaired when the client reconnects and asks for everything after the last sequence number it saw.

### 3.3 Survive Reconnect Storms and Presence Floods

A gateway holding 100,000 sockets restarts. All 100,000 clients reconnect immediately, each doing a TLS handshake, authentication, and a "what did I miss?" query, at the same instant, against the surviving gateways and the store. The fix is on the client: reconnect with **exponential backoff plus random jitter** (wait a random 0–1 s, then 0–2 s, then 0–4 s), which spreads the wave over seconds. Deploys drain gateways gradually: stop accepting new connections and close existing ones a few percent at a time.

Presence has the same shape. If every status change is broadcast to every friend, one user with 500 friends going online sends 500 messages, and a million users toggling sends hundreds of millions. Instead: each client heartbeats every ~30 s, refreshing a TTL key (`online:alice`, expires in 60 s); presence is **fetched lazily** when someone opens a conversation or a friend list, and only changes for users currently on screen are pushed.

```mermaid
flowchart LR
    C["Clients"] -->|"WebSocket / SSE"| GW["Gateways: hold sockets only"]
    GW -->|"register user to gateway, TTL"| REG["Connection registry (Redis)"]
    GW --> SVC["Message service: stateless"]
    SVC --> STORE[("Message store: per-conversation sequence numbers")]
    SVC --> PS["Pub/sub: one channel per gateway"]
    PS --> GW
    SVC -->|"recipient offline"| PUSH["Push notifications"]
    C -.->|"heartbeat every 30 s"| PRES["Presence: TTL keys, fetched lazily"]
```

## 4. Decision Table: Choosing Between Approaches

| Need | Choose | Avoid |
| --- | --- | --- |
| Updates every ≥30 s, few clients | Short polling | Persistent connections you don't need |
| One-way push (notifications, progress, LLM tokens) | SSE | WebSockets' extra complexity |
| Two-way, frequent, low latency (chat, games) | WebSockets via gateways | Logic on the gateways |
| Routing to the right server | Registry with TTL + pub/sub per gateway | Broadcasting every message to every gateway |
| Presence | Heartbeat TTL keys, lazy fetch | Pushing every change to every friend |

## 5. Hard Interviewer Follow-Ups

**"How do you guarantee order within a conversation?"** The store assigns each message a sequence number per conversation (messages for one conversation go through one partition). Clients sort and deduplicate by that number, so retries and out-of-order delivery don't scramble the thread.

**"A user has three devices."** The registry maps the user to several gateways (one entry per connection). Each device tracks its own last-seen sequence number and syncs the gap on reconnect.

**"Why not broadcast every message to every gateway?"** With 100 gateways, each would process 100× the traffic it needs. Publishing to the recipient's gateway channel keeps work proportional to actual deliveries; group chats can use a per-conversation channel that only gateways holding members subscribe to.

**"The registry entry is stale: Bob's gateway died."** The TTL expires within ~60 s; until then, publishes to a dead gateway are lost, which is acceptable because the message is already stored and Bob fetches it on reconnect.

**"How many connections per gateway?"** Mostly bounded by memory per connection (tens of KB with TLS buffers) and file-descriptor limits: 100k–500k idle connections on one large machine is typical. Plan headroom so a failed gateway's clients fit on the rest.

**"Load balancing WebSockets?"** An L4 or L7 balancer places each new connection, typically on the least-loaded gateway. After that, the connection stays put, so balance comes from placing new connections well and draining old ones during deploys.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #06 (chat: [breakdown](../problems/10-chat-system.md)), #04 (notifications), #10 (leaderboard live ranks).

# Chat System

Read after attempting [PRACTICE.md](../PRACTICE.md) #06. Patterns: [real-time updates](../patterns/04-real-time-updates.md), [scaling writes](../patterns/02-scaling-writes.md).

## 1. Scope and Back-of-the-Envelope Numbers

**Functional**

- One-to-one and group chats (up to 500 members).
- Messages delivered in real time when online; synced when a device reconnects.
- Multiple devices per user; sent / delivered / read receipts; online presence.

**Non-functional**

- p99 delivery < 100 ms between online users in the same region.
- Messages in a chat appear in the same order for every member.
- No message is ever lost once the sender sees "sent."

| Quantity | Calculation | Result |
| --- | --- | --- |
| Daily active users | Given | 50 M |
| Messages | 50 B/day ÷ $10^5$ s | ~600,000/s average, ~2 M/s peak |
| Concurrent connections | ~40% of DAU online at peak | ~20 M |
| Gateways | ~200k connections per gateway | ~100 machines |
| Storage | 50 B × ~200 B | ~10 TB/day |

**Design driver.** Twenty million long-lived connections make the delivery tier stateful (each message must reach the specific machine holding the recipient's connection), and 2 M writes/s with per-chat ordering rules out a single database.

## 2. Core Entities and API Contract

| Entity | Fields | Keys |
| --- | --- | --- |
| `Channel` | `channel_id`, `type` (direct, group), `members`, `last_msg_id` | PK `channel_id` |
| `Message` | `channel_id`, `msg_id` (per-channel increasing), `sender_id`, `body`, `client_msg_id`, `created_at` | Partition key `channel_id`, clustering key `msg_id` |
| `Cursor` | `user_id`, `device_id`, `channel_id`, `last_delivered_msg_id`, `last_read_msg_id` | PK `(user_id, device_id, channel_id)` |
| `Connection` | `user_id`, `device_id` → `gateway_id` | Registry with TTL |

WebSocket frames between client and gateway:

```json
→ {"type": "send", "channel": "ch_9", "client_msg_id": "c-71f", "body": "hi"}
← {"type": "ack", "client_msg_id": "c-71f", "msg_id": 1048}
← {"type": "message", "channel": "ch_9", "msg_id": 1049, "sender": "u_3", "body": "hey"}
→ {"type": "read", "channel": "ch_9", "msg_id": 1049}
```

```http
GET /v1/channels/{id}/messages?after_msg_id=1040&limit=100    (sync on reconnect)
```

## 3. V1: Simple Working Architecture

```mermaid
flowchart LR
    C["Clients"] -->|"POST send, GET poll every 1 s"| API["Stateless API"]
    API --> DB[("PostgreSQL: messages")]
```

**Write path.** `POST` inserts a message. **Read path.** Each client polls every second for new messages in all its channels.

**Where it breaks:**

| Limit | Value |
| --- | --- |
| Polling load | 20 M online clients × 1 poll/s = 20 M requests/s, ~99% empty |
| Delivery delay | Average ~0.5 s from polling interval alone, over the 100 ms target |
| Write load | 2 M inserts/s against a primary that handles ~20k |
| Ordering | Concurrent inserts into one table get timestamps from different servers' clocks |

## 4. Deep Dives: Breaking V1 and Evolving the Design

### 4.1 Stateful Gateways and a Session Registry

**Fix.** Clients keep a **WebSocket** open: an HTTP connection upgraded into a persistent two-way channel. A dedicated **gateway** tier holds the sockets and nothing else; business logic stays in stateless services, so deploying logic never drops connections.

A message must find the recipient's gateway. Each gateway writes `user_id:device_id → gateway_id` to a **registry** in Redis with a 60 s TTL, refreshed by heartbeats while the socket lives. Trace Alice (on gateway 1) sending to Bob (two devices, on gateways 3 and 7):

| Step | Component | Action |
| --- | --- | --- |
| 1 | Gateway 1 | Receives Alice's `send` frame, forwards to the chat service |
| 2 | Chat service | Assigns `msg_id = 1049`, writes the message to storage |
| 3 | Chat service | Acks Alice: `client_msg_id c-71f → msg_id 1049` (now "sent") |
| 4 | Chat service | Looks up Bob: `bob:phone → gw3`, `bob:laptop → gw7` |
| 5 | Chat service | Publishes to gateway 3's and 7's channels (pub/sub) |
| 6 | Gateways 3, 7 | Write the frame to Bob's sockets; devices respond with delivery acks |
| 7 | No registry entry | Send a push notification; Bob syncs on reconnect |

Storage comes before delivery, so real-time push is best-effort; the stored message is the truth that reconnect sync relies on.

### 4.2 Message Storage and Ordering

**Partition by channel.** Messages go to a wide-column store (Cassandra-style) or sharded database with partition key `channel_id` and clustering key `msg_id`, so a chat's messages are stored together, in order, and "the last 100 messages" is one sequential range read.

**Order.** Wall clocks on different servers disagree by milliseconds, so timestamps can't define order. Instead, each channel's messages get a **per-channel sequence number** from one place: all sends for a channel route to the same chat-service partition (by hashing `channel_id`), which increments `last_msg_id` and assigns it. Every member then sees the same order.

**Retries.** A client that doesn't receive an ack resends with the same `client_msg_id`. The service keeps recent `(channel_id, client_msg_id) → msg_id` mappings and returns the existing `msg_id` instead of storing a duplicate.

**Multi-device sync.** Each device keeps a cursor, `last_delivered_msg_id`, per channel. On reconnect it asks for everything after its cursor: `GET .../messages?after_msg_id=1040`. Messages missed while offline, or while a push failed, are filled from storage.

Write throughput: 2 M messages/s spread over hundreds of storage nodes by `channel_id` hash; an LSM-based store absorbs heavy appends sequentially.

### 4.3 Group Fan-Out and Receipts

A message to a 500-member group is stored **once** and delivered to up to 500 members' gateways. The chat service looks up members' gateways and publishes once per gateway (not per member), batching members on the same gateway into one frame list.

Receipts multiply fast: in a 500-member group, per-member "read" events for every message would be 500 × (messages) events, each fanned out to 500 members, 250,000 deliveries per message. So:

| Receipt | 1:1 chat | Large group |
| --- | --- | --- |
| Sent | Ack to sender | Ack to sender |
| Delivered | Per device, forwarded to sender | Aggregated: "delivered to 312 of 500," updated periodically |
| Read | Per message, to the other party | Stored as each member's `last_read_msg_id`; counts fetched on demand when someone opens "seen by" |

Because a read cursor covers all earlier messages, one cursor update replaces hundreds of per-message receipts.

### 4.4 Presence and Reconnect Storms

**Presence.** Each connected device heartbeats every 30 s, refreshing `online:{user_id}` with a 60 s TTL. Broadcasting every status change to every contact (500 contacts × 20 M users going online and offline) would dwarf message traffic, so presence is **fetched lazily**: when a user opens a chat or contact list, the client asks for those users' status, and pushes only for chats currently on screen.

**Reconnect storms.** A gateway with 200,000 connections dies. Every client reconnects at once, each doing a TLS handshake, authentication, and a sync query, which can knock over the remaining gateways and the store. Clients reconnect with **exponential backoff and random jitter** (first attempt within 0–2 s, then 0–4 s, and so on), spreading the wave. Planned gateway deploys drain gradually: stop accepting new connections and close existing ones a few percent per second.

### Final Production Architecture

```mermaid
flowchart LR
    C["Clients (several devices)"] -->|"WebSocket, jittered reconnect"| GW["Gateways: sockets only"]
    GW -->|"heartbeat: user:device to gateway, TTL 60 s"| REG["Connection registry (Redis)"]
    GW --> CS["Chat service: partitioned by channel_id, assigns msg_id, dedupes client_msg_id"]
    CS --> ST[("Message store: partition channel_id, cluster msg_id")]
    CS -->|"publish once per recipient gateway"| PS["Pub/sub per gateway"]
    PS --> GW
    CS -->|"no live device"| PUSH["Push notifications"]
    C -.->|"sync after cursor"| ST
    PRES["Presence: TTL keys, fetched lazily"] -.-> C
```

## 5. Failure Modes and Operational Reality

| What fails | Blast radius | Mitigation |
| --- | --- | --- |
| A gateway | Its ~200k connections drop | Clients reconnect elsewhere with jitter; sync fills gaps |
| Registry entry stale | Pushes to a dead gateway are lost | TTL expiry; stored messages delivered on reconnect |
| Chat-service partition owner | Sends to its channels pause | Partition reassigned within seconds; `last_msg_id` recovered from storage |
| Storage node | Its channels' writes | Replication factor 3, quorum writes |
| Pub/sub overload | Delivery latency | Per-gateway channels keep fan-out proportional to deliveries |

**Alert on:** send-to-deliver latency p99; sync requests per second (a spike means real-time delivery is failing); gateway connection churn.

## 6. At 10× Scale

| Pressure | Shift |
| --- | --- |
| 200 M connections | ~1,000 gateways; registry sharded; regional gateway clusters |
| 20 M messages/s | More storage nodes; hot huge groups get dedicated partitions |
| Global users | Users connect to the nearest region; cross-region delivery via a replicated message bus; a channel's sequencer lives in one home region |
| End-to-end encryption | Server stores ciphertext only; per-device keys; fan-out encrypts per recipient device |

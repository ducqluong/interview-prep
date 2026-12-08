# Reliability, Flow Control, and Congestion Control

TCP has to deliver every byte, in order, over a network that loses packets, without drowning a slow receiver or the routers in between. Three mechanisms share that job: acknowledgments and retransmission make it reliable, the receive window protects the receiver, and the congestion window protects the network. This lesson traces each one with concrete sequence numbers and windows, then finishes with the 40 ms stall two of them create together.

---

## 1. Sending 100 MB Over a Lossy Path

A server sends a 100 MB file to a client 70 ms away. Somewhere along the path, a router queue overflows and drops about one packet in a thousand. The client's application reads slowly, in bursts. And other flows share the same bottleneck link.

TCP has to answer three questions continuously:

| Question | Mechanism | State it keeps |
| --- | --- | --- |
| Which bytes did the receiver get? | Sequence numbers, ACKs, retransmission | Unacknowledged bytes, retransmission timer |
| How much room does the receiver have? | Flow control | Receive window `rwnd`, advertised by the receiver |
| How much can the path absorb? | Congestion control | Congestion window `cwnd`, estimated by the sender |

---

## 2. Acknowledgments and Retransmission

Every byte has a sequence number. The receiver sends **cumulative ACKs**: an ACK of 5,001 means "I have every byte through 5,000; I expect 5,001 next." The sender keeps every unacknowledged byte buffered so it can send it again.

### Fast Retransmit

Trace six 1,000-byte segments where segment 3 is dropped:

| Sender sends | Bytes | Arrives? | Receiver's ACK |
| --- | --- | --- | --- |
| Segment 1 | 1–1,000 | Yes | 1,001 |
| Segment 2 | 1,001–2,000 | Yes | 2,001 |
| Segment 3 | 2,001–3,000 | **Dropped** | — |
| Segment 4 | 3,001–4,000 | Yes | 2,001 (duplicate 1) |
| Segment 5 | 4,001–5,000 | Yes | 2,001 (duplicate 2) |
| Segment 6 | 5,001–6,000 | Yes | 2,001 (duplicate 3) |
| Retransmit segment 3 | 2,001–3,000 | Yes | 6,001 |

Each segment arriving past the gap makes the receiver repeat its last ACK. Three **duplicate ACKs** for the same byte tell the sender that later data is getting through, so 2,001 was probably lost rather than delayed. It retransmits immediately: **fast retransmit**, about one RTT after the loss.

With plain cumulative ACKs, the sender can't tell that 3,001–6,000 arrived. **Selective acknowledgment** (SACK), negotiated in the handshake, adds ranges to each ACK ("I also have 3,001–6,000"), so the sender resends only the missing segment.

### The Retransmission Timeout

If too few later segments arrive to produce three duplicates, as when the lost segment is the last of a response, only a timer can detect the loss. The **retransmission timeout** (RTO) is computed from the measured RTT and its variance, with a floor of 200 ms on Linux (the RFC recommends 1 s). On a data-center path with a 0.5 ms RTT, one RTO turns a 1 ms request into a 200+ ms one. RTOs are a major source of tail latency inside data centers.

### Head-of-Line Blocking

In the trace, segments 4–6 were already in the receiver's buffer while segment 3 was missing, but the application couldn't read them: TCP delivers bytes in order. Every byte behind a lost segment waits for its retransmission, at least one RTT and possibly a full RTO. This is TCP **head-of-line blocking**. It becomes painful when one TCP connection carries many independent streams, as HTTP/2 does: a single lost packet stalls all of them.

---

## 3. Flow Control: Protecting the Receiver

The receiver's kernel holds arriving bytes in a socket buffer until the application calls `read`. If the sender outruns the reader, the buffer overflows. To prevent that, every ACK carries the **receive window** (`rwnd`): the free space left in the receiver's buffer. The sender never has more unacknowledged bytes in flight than `rwnd`.

| Event | Receiver buffer (256 KB) | Advertised `rwnd` | Sender |
| --- | --- | --- | --- |
| App reads promptly | 10 KB used | 246 KB | Sends freely |
| App pauses (busy with a GC, a slow disk) | 200 KB used | 56 KB | Slows down |
| App still paused | 256 KB used | **0** | Stops; sends occasional **zero-window probes** |
| App reads 128 KB | 128 KB used | 128 KB | Resumes |

A zero window is how backpressure crosses the network: a slow consumer slows the producer on another machine without any application protocol involved. When it never reopens, `ss` shows the pattern on both ends:

```console
receiver$ ss -tn
State  Recv-Q   Send-Q  Local Address:Port   Peer Address:Port
ESTAB  262144   0       10.0.0.9:8080        10.0.0.4:51120
sender$ ss -tn
State  Recv-Q   Send-Q  Local Address:Port   Peer Address:Port
ESTAB  0        4194304 10.0.0.4:51120       10.0.0.9:8080
```

A full `Recv-Q` on the receiver means its application isn't reading; a full `Send-Q` on the sender means the bytes have nowhere to go.

---

## 4. Congestion Control: Protecting the Network

The receiver may have plenty of room while a router between them is overflowing. The sender can't see router queues, so it keeps its own estimate of what the path can carry: the **congestion window** (`cwnd`). It sends at most

$$\min(\text{cwnd}, \text{rwnd})$$

unacknowledged bytes, so throughput is roughly that amount per RTT.

### Slow Start

A new connection knows nothing about the path. It starts with `cwnd` = 10 segments (about 14 KB) and adds one segment for every ACK, which doubles `cwnd` every RTT. Sending a 1 MB response (about 685 segments of 1,460 bytes) on a fresh connection:

| RTT | `cwnd` (segments) | Sent this RTT | Total sent |
| --- | --- | --- | --- |
| 1 | 10 | 10 | 10 |
| 2 | 20 | 20 | 30 |
| 3 | 40 | 40 | 70 |
| 4 | 80 | 80 | 150 |
| 5 | 160 | 160 | 310 |
| 6 | 320 | 320 | 630 |
| 7 | 640 | 55 | 685 |

Seven round trips, about 490 ms at a 70 ms RTT, for a response a warm connection could send in one. Slow start is the second reason (after the handshake) that reused connections beat new ones.

### Congestion Avoidance: AIMD

Slow start ends on the first loss or when `cwnd` reaches a threshold, `ssthresh`. Then the sender switches to **additive increase, multiplicative decrease** (AIMD):

- **Additive increase:** add about one segment per RTT, probing gently for more capacity.
- **Multiplicative decrease:** on loss detected by duplicate ACKs, cut `cwnd` sharply: halve it (Reno) or multiply by 0.7 (CUBIC).
- **On an RTO:** collapse `cwnd` to one segment and restart slow start, since a timeout means the path may be badly congested.

The resulting `cwnd` over time is a sawtooth: climb slowly, drop on loss, climb again. Many flows doing this on a shared link converge on roughly fair shares.

### CUBIC, BBR, and ECN

**CUBIC**, Linux's default, grows `cwnd` as a cubic function of the time since the last loss: fast at first, flat near the previous peak, fast again beyond it. It recovers much faster than Reno on high-BDP paths, where adding one segment per RTT would take minutes to refill a 62 MB window.

Loss-based algorithms treat every drop as congestion. On long, slightly lossy links (Wi-Fi, intercontinental paths) that misreads random loss and keeps cutting the window. **BBR** ignores loss as a signal. It measures the path's bottleneck bandwidth and minimum RTT and paces sending to match, which keeps router queues short and throughput high on lossy paths. The trade-off is fairness: BBR flows can take more than their share from loss-based flows on the same link.

**Explicit Congestion Notification** (ECN) lets a router that is starting to congest **mark** a bit in the IP header instead of dropping the packet. The receiver echoes the mark, and the sender reduces `cwnd` as if a loss happened, without the retransmission.

---

## 5. Nagle, Delayed ACKs, and the 40 ms Stall

Two well-meant optimizations fight each other:

- **Nagle's algorithm** (sender): while any sent data is unacknowledged, hold back new *small* segments and coalesce them, so a program writing one byte at a time doesn't send one packet per byte.
- **Delayed ACK** (receiver): wait briefly, up to 40 ms on Linux (200 ms on some systems), before ACKing, hoping to piggyback the ACK on a reply.

A client writes a request as two small writes on a 1 ms LAN:

| Time | Client | Server |
| --- | --- | --- |
| 0 ms | `write(header)`: nothing unacknowledged, so sent at once | Receives header; delays its ACK, hoping to reply soon |
| 0 ms | `write(body)`: small, and the header is unACKed, so Nagle holds it | Waits for the body before it can reply |
| 40 ms | | Delayed-ACK timer fires; ACK sent |
| 40 ms | ACK arrives; Nagle releases the body | Receives body, replies |

Each side waits for the other, and every request pays 40 ms on a 1 ms network. Two fixes:

- Build the whole request in one buffer and send it with a single `write` (or `writev` for several buffers).
- Set `TCP_NODELAY` on the socket to disable Nagle. RPC frameworks, databases, and most HTTP clients do this by default.

---

## 6. The Three Windows Together

```mermaid
flowchart LR
    app["Sender application"] --> sbuf["Send buffer: unACKed bytes kept for retransmission"]
    sbuf -->|"in flight ≤ min(cwnd, rwnd)"| net["Network: queues may drop or ECN-mark"]
    net --> rbuf["Receiver buffer: free space = rwnd"]
    rbuf --> rapp["Receiver application read()"]
    rbuf -->|"ACK: next byte expected, SACK ranges, rwnd"| sbuf
    net -.->|"loss or ECN mark"| cc["Sender lowers cwnd: AIMD, CUBIC, or BBR pacing"]
    cc -.-> sbuf
```

Reliability comes from keeping unacknowledged bytes until an ACK covers them. The receiver limits the sender through `rwnd`; the path limits it through `cwnd`, which the sender infers from loss, marks, or measured bandwidth. Throughput is the smaller window divided by the RTT, which is why a fresh connection, a full receiver, a lossy path, and a long RTT each slow a transfer in a different way.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §3.5.3–3.5.5 (RTT estimation and timeout, reliable data transfer, flow control), §3.6 (principles of congestion control), §3.7 (TCP congestion control, ECN, fairness).
- [RFC 6298](https://www.rfc-editor.org/rfc/rfc6298): Computing TCP's Retransmission Timer.
- [RFC 5681](https://www.rfc-editor.org/rfc/rfc5681): TCP Congestion Control.
- Cardwell et al., ["BBR: Congestion-Based Congestion Control"](https://queue.acm.org/detail.cfm?id=3022184), ACM Queue 2016.

---

## Q&A

<!-- id: net-tcp-cumulative-ack p1 -->
<details>
<summary>What does a cumulative TCP ACK of 5,001 mean?</summary>

Every byte through 5,000 arrived intact; byte 5,001 is expected next.
</details>

<!-- id: net-tcp-fast-retransmit -->
<details>
<summary>What triggers TCP fast retransmit without waiting for a timeout?</summary>

Three duplicate ACKs for the same byte, signaling later segments arrived past a gap.
</details>

<!-- id: net-tcp-sack p1 -->
<details>
<summary>What does selective acknowledgment (SACK) add to cumulative ACKs?</summary>

Ranges already received past a gap, so only missing segments are resent.
</details>

<!-- id: net-tcp-rto-tail p1 -->
<details>
<summary>Why do TCP retransmission timeouts (RTO) spike tail latency on fast LANs?</summary>

RTO waits at least 200 ms on Linux (1 s RFC) before resending.
</details>

<!-- id: net-tcp-hol -->
<details>
<summary>What is TCP head-of-line blocking?</summary>

One lost segment stalls delivery of already-arrived subsequent bytes until retransmitted.
</details>

<!-- id: net-tcp-rwnd -->
<details>
<summary>What does TCP flow control's advertised receive window (<code>rwnd</code>) protect?</summary>

The receiver's socket buffer, bounding in-flight bytes to advertised free space.
</details>

<!-- id: net-tcp-zero-window -->
<details>
<summary>What happens at the TCP layer when a receiving app stops calling <code>read()</code>?</summary>

Its buffer fills, `rwnd` drops to zero, and the sender stalls (network backpressure).
</details>

<!-- id: net-tcp-zero-window-ss p2 -->
<details>
<summary>How does a stuck TCP zero-window stall appear in <code>ss</code>?</summary>

Large `Recv-Q` on the slow receiver and large `Send-Q` on the blocked sender.
</details>

<!-- id: net-tcp-cwnd -->
<details>
<summary>What formula bounds a TCP sender's maximum unacknowledged bytes in flight?</summary>

`min(cwnd, rwnd)`—the smaller of path capacity estimate and receiver buffer space.
</details>

<!-- id: net-tcp-slow-start -->
<details>
<summary>How does TCP slow start grow <code>cwnd</code> from a new connection?</summary>

Starts at 10 segments (~14 KB), doubling every RTT until loss or `ssthresh`.
</details>

<!-- id: net-tcp-cold-connection p1 -->
<details>
<summary>Why is a 1 MB transfer slower on a fresh TCP connection than a reused one?</summary>

Slow start begins at ~14 KB and needs several RTTs to ramp up `cwnd`.
</details>

<!-- id: net-tcp-aimd -->
<details>
<summary>How does AIMD adjust <code>cwnd</code> during congestion avoidance?</summary>

Adds ~1 segment per RTT, and cuts multiplicatively on loss (×0.5 Reno, ×0.7 CUBIC).
</details>

<!-- id: net-tcp-timeout-cwnd p1 -->
<details>
<summary>What happens to <code>cwnd</code> when a TCP retransmission timeout (RTO) fires?</summary>

`cwnd` collapses to 1 segment and restarts slow start.
</details>

<!-- id: net-tcp-cubic-bbr p1 -->
<details>
<summary>CUBIC vs. BBR: what congestion signal does each use?</summary>

CUBIC reacts to packet loss; BBR paces to measured bottleneck bandwidth and minimum RTT.
</details>

<!-- id: net-tcp-bbr-tradeoff p2 -->
<details>
<summary>What is BBR's trade-off compared to loss-based congestion control on shared links?</summary>

Keeps queues short on lossy WANs, at some fairness cost to loss-based flows.
</details>

<!-- id: net-tcp-ecn p2 -->
<details>
<summary>How does Explicit Congestion Notification (ECN) signal congestion without packet loss?</summary>

Congested routers mark IP headers instead of dropping packets, telling senders to back off.
</details>

<!-- id: net-tcp-nagle p1 -->
<details>
<summary>What does Nagle's algorithm do to small outbound writes?</summary>

Buffers tiny writes while earlier data is unACKed, coalescing them into fuller segments.
</details>

<!-- id: net-tcp-nagle-delayed-ack p1 -->
<details>
<summary>Why do two small writes on a 1 ms LAN suddenly take ~40 ms?</summary>

Nagle holds the second write for an ACK; Linux delays that ACK up to 40 ms.
</details>

<!-- id: net-tcp-nodelay p1 -->
<details>
<summary>How do you eliminate the 40 ms Nagle + delayed-ACK stall?</summary>

Set `TCP_NODELAY` to disable Nagle, or send the whole request in one `write`/`writev`.
</details>

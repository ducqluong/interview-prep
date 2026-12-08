# UDP, TCP, the Handshake, and the State Machine

IP delivers packets to a host, unreliably. The transport layer delivers bytes to a process. UDP adds ports and nothing else; TCP builds a reliable, ordered byte stream out of lossy packets, and keeps a small state machine per connection to do it. This lesson compares the two, sizes what a fast long-distance path needs, and walks a TCP connection from its first packet to its last, including the two states that show up in every production incident: `TIME_WAIT` and `CLOSE_WAIT`.

---

## 1. Why DNS Picks UDP and Postgres Picks TCP

A DNS lookup is one small question and one small answer. If either is lost, the resolver asks again after a short timeout; nothing else depends on it. A Postgres session is hours of queries and results where every byte must arrive, in order, exactly once. A video call sits at the other extreme: a voice packet that arrives 300 ms late is worse than one that never arrives, because playing it would stall everything behind it.

Those three needs map onto the two transport protocols:

| | UDP | TCP |
| --- | --- | --- |
| Model | Independent datagrams; message boundaries preserved | One continuous byte stream; no message boundaries |
| Connection | None | Handshake, then state on both ends |
| Reliability | None: loss, duplication, reordering reach the app | Retransmits, deduplicates, reorders |
| Pacing | None | Flow control and congestion control |
| Header | 8 bytes | 20–60 bytes |
| Used by | DNS, voice and video, games, QUIC | HTTP/1.1 and HTTP/2, databases, SSH, most RPC |

Choose UDP when retransmitting stale data hurts (live media, game state), when one request fits in one packet (DNS), or when building your own transport on top of it, as QUIC does to get reliability without TCP's ordering constraints. Everything else uses TCP.

### "Byte Stream" Means No Message Boundaries

A UDP `sendto` of 1,000 bytes arrives as exactly one 1,000-byte datagram, or not at all. TCP promises only that bytes arrive in order:

```cpp
write(sock, buf, 10'000);          // sender: one 10 KB write
// receiver, same connection:
read(sock, b, 65536);              // returns 4,344
read(sock, b, 65536);              // returns 5,656
```

The sender's single write left as several segments and was delivered as two reads. TCP never tells the receiver where one application message ends; the application must frame its own messages.

---

## 2. Round-Trip Time and the Bandwidth-Delay Product

**Round-trip time** (RTT) is how long a packet takes to reach the peer plus how long the answer takes to come back:

| Path | Typical RTT |
| --- | --- |
| Same data center | < 1 ms |
| Across the US | ~70 ms |
| Across an ocean | 150+ ms |

Light in fiber travels about 200 km per millisecond. New York to London is about 5,600 km, so at least 28 ms each way, 56 ms round trip, before any router adds delay. No protocol beats that floor; it can only avoid paying it more times than necessary.

TCP can only have a limited number of bytes **in flight**: sent but not yet acknowledged. The **bandwidth-delay product** (BDP) is how many bytes must be in flight to keep a link full:

$$\text{BDP} = \text{bandwidth} \times \text{RTT}$$

For a 10 Gb/s path with a 50 ms RTT:

$$\frac{10 \times 10^9 \text{ bits/s}}{8} \times 0.05 \text{ s} = 62.5 \text{ MB}$$

If the sender is allowed fewer bytes in flight than the BDP, it sends its allowance, then sits idle waiting for acknowledgments. Throughput then tops out at

$$\text{throughput} \le \frac{\text{window}}{\text{RTT}}$$

however fast the link is. A 64 KB window over a 50 ms RTT caps at $65{,}536 \times 8 / 0.05 \approx 10$ Mb/s, a thousandth of the 10 Gb/s link. TCP's header has only a 16-bit window field (65,535 bytes), so high-BDP paths depend on the **window scale** option, negotiated in the handshake, which multiplies the field by up to $2^{14}$ for windows up to 1 GB.

---

## 3. The Three-Way Handshake

TCP numbers every byte it sends with a **sequence number**. Each side picks a random starting number, the **initial sequence number** (ISN), so that packets from an old connection, or a forged packet, are unlikely to fall in the window the new connection expects. The handshake exchanges and confirms both ISNs:

| # | Segment | Flags | `seq` | `ack` | Meaning |
| --- | --- | --- | --- | --- | --- |
| 1 | Client → server | `SYN` | 1000 | — | "My bytes start after 1000" |
| 2 | Server → client | `SYN`, `ACK` | 5000 | 1001 | "Got your SYN; my bytes start after 5000" |
| 3 | Client → server | `ACK` | 1001 | 5001 | "Got your SYN" (may carry the first request bytes) |

The SYN consumes one sequence number, which is why the acknowledgments are 1001 and 5001. After segment 3 both sides are `ESTABLISHED`.

The client can't send its request until segment 2 arrives, so every new connection costs **one full RTT** before the first request byte, and TLS adds one or more RTTs on top. Over a 70 ms path, that is 70–140 ms of setup before work begins. Connection reuse (HTTP keep-alive, connection pools) exists to pay it once.

---

## 4. Teardown: Two Half-Closes

TCP is two independent byte streams, one in each direction, and each is closed separately with a **FIN**:

```mermaid
sequenceDiagram
    participant C as client
    participant S as server
    C->>S: FIN (client is done sending)
    S->>C: ACK
    Note over S: server may keep sending
    S->>C: FIN (server is done sending)
    C->>S: ACK
    Note over C: TIME_WAIT for 2×MSL (60 s on Linux)
```

After the client's FIN, the server can still send data for as long as it likes; only when it sends its own FIN is the connection fully closed. That is why a graceful close takes four segments, not two (the middle ACK and FIN are sometimes combined into one).

---

## 5. The State Machine

Each end tracks its connection through a fixed set of states:

```mermaid
stateDiagram-v2
    [*] --> LISTEN: server listen()
    [*] --> SYN_SENT: client connect()
    LISTEN --> SYN_RCVD: SYN received
    SYN_SENT --> ESTABLISHED: SYN-ACK received
    SYN_RCVD --> ESTABLISHED: ACK received
    ESTABLISHED --> FIN_WAIT_1: we close()
    FIN_WAIT_1 --> FIN_WAIT_2: our FIN ACKed
    FIN_WAIT_2 --> TIME_WAIT: peer's FIN received
    ESTABLISHED --> CLOSE_WAIT: peer's FIN received
    CLOSE_WAIT --> LAST_ACK: we close()
    LAST_ACK --> [*]: our FIN ACKed
    TIME_WAIT --> [*]: 2×MSL timer expires
```

The left branch belongs to whichever side closes first; the right branch to the side that receives the first FIN.

### `TIME_WAIT`: The Price of Closing First

The side that closes first ends in `TIME_WAIT` and holds the connection's 5-tuple for twice the **maximum segment lifetime** (2×MSL), 60 seconds on Linux. It guards against two risks:

1. **Delayed duplicates.** A segment from the old connection, delayed in some router queue, could arrive after a new connection reuses the same 5-tuple and be accepted as new data. Waiting 2×MSL lets every old segment expire first.
2. **A lost final ACK.** If the last ACK is lost, the peer retransmits its FIN. A side still in `TIME_WAIT` can ACK it again instead of answering with a reset.

`TIME_WAIT` costs only a small kernel record, but it holds a source port. A client that opens and closes thousands of short connections per second to one server collects thousands of `TIME_WAIT` sockets and can run out of ephemeral ports. Because it lands on whoever closes first, servers usually let clients close, and the durable fix is reusing connections rather than tuning the timer.

### `CLOSE_WAIT`: Always Your Bug

`CLOSE_WAIT` means the peer sent its FIN and the kernel acknowledged it, but **your application hasn't called `close()`**. The kernel can't leave this state on its own. A count that only grows is a file-descriptor leak, usually an error path that returns without closing:

```cpp
void handle(int fd) {
    Request req;
    if (!read_request(fd, req)) return;      // BUG: peer hung up; fd never closed
    respond(fd, req);
    close(fd);
}
```

Every client that disconnects early leaves one socket in `CLOSE_WAIT`, holding a descriptor, until the process hits its descriptor limit and fails with `EMFILE`. Wrapping the descriptor in an RAII owner that closes it on every return path removes the bug.

### Reading `ss` by State

| State piling up | Meaning | Likely cause |
| --- | --- | --- |
| `TIME_WAIT` | We closed first | A client churning short connections; risk of port exhaustion |
| `CLOSE_WAIT` | Peer closed; we never called `close()` | A descriptor leak in our code |
| `SYN_SENT` | Our connects get no `SYN-ACK` | Peer down, firewalled, or its accept queue full |
| `SYN_RCVD` | Handshakes left half-done | A SYN flood, or clients that vanish mid-handshake |

```console
$ ss -tan | awk 'NR>1 {print $1}' | sort | uniq -c | sort -rn
  41213 TIME-WAIT
   1874 ESTAB
    312 CLOSE-WAIT
     12 SYN-SENT
```

---

## 6. One Connection's Whole Life

| Phase | Segments | Client state | Server state | Cost |
| --- | --- | --- | --- | --- |
| Open | `SYN`, `SYN-ACK`, `ACK` | `SYN_SENT` → `ESTABLISHED` | `LISTEN` → `SYN_RCVD` → `ESTABLISHED` | 1 RTT before data |
| Transfer | Data and ACKs, at most one window in flight | `ESTABLISHED` | `ESTABLISHED` | Throughput ≤ window / RTT |
| Client closes | `FIN`, `ACK` | `FIN_WAIT_1` → `FIN_WAIT_2` | `CLOSE_WAIT` | Server must call `close()` |
| Server closes | `FIN`, `ACK` | `TIME_WAIT` | `LAST_ACK` → closed | Client holds the 5-tuple 60 s |

Every row has a production failure attached: setup latency on cold connections, throughput capped by a small window, `CLOSE_WAIT` leaks, and `TIME_WAIT` port exhaustion. All four are cheapest to fix by keeping connections open and reusing them.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §3.3 (UDP), §3.5.1–3.5.2 (the TCP connection, segment structure), §3.5.6 (TCP connection management).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §58.6 (the transport layer: UDP and TCP), §61.6.2–61.6.7 (TCP sequence numbers, state machine, establishment, termination, `TIME_WAIT`).
- [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293): Transmission Control Protocol, §3.3.2 (state machine overview), §3.4.1 (initial sequence number selection).

---

## Q&A

<!-- id: net-tcp-udp-vs-tcp -->
<details>
<summary>UDP vs. TCP: what services does TCP add over UDP?</summary>

Connection handshake, reliable ordered delivery, flow control, and congestion control.
</details>

<!-- id: net-tcp-header-size p2 -->
<details>
<summary>UDP vs. TCP header size in bytes?</summary>

UDP is 8 bytes; TCP is 20–60 bytes.
</details>

<!-- id: net-tcp-when-udp -->
<details>
<summary>When is UDP preferable to TCP?</summary>

When late retransmissions hurt (live audio/video, games) or building custom transports like QUIC.
</details>

<!-- id: net-tcp-stream-boundaries -->
<details>
<summary>Why can one 10 KB TCP <code>write()</code> arrive split across multiple <code>read()</code>s?</summary>

TCP is an unframed byte stream; only UDP preserves datagram boundaries.
</details>

<!-- id: net-tcp-rtt-floor p1 -->
<details>
<summary>What physical constant sets the irreducible floor on WAN RTT?</summary>

Light in fiber travels ~200 km/ms, making cross-ocean RTTs tens of milliseconds.
</details>

<!-- id: net-tcp-bdp -->
<details>
<summary>What is the bandwidth-delay product (BDP)?</summary>

Bandwidth × RTT: the unacknowledged bytes needed in flight to saturate a link.
</details>

<!-- id: net-tcp-bdp-example p1 -->
<details>
<summary>BDP of a 10 Gb/s path with 50 ms RTT?</summary>

62.5 MB: 1.25 GB/s × 0.05 s.
</details>

<!-- id: net-tcp-window-cap p1 -->
<details>
<summary>What caps TCP throughput when the window is smaller than the link's BDP?</summary>

window / RTT, regardless of link speed (e.g., 64 KB / 50 ms ≈ 10 Mb/s).
</details>

<!-- id: net-tcp-window-scale p2 -->
<details>
<summary>TCP's window field is 16 bits. How do windows exceed 64 KB?</summary>

The handshake-negotiated window scale option shifts it by up to 14 bits (1 GB).
</details>

<!-- id: net-tcp-random-isn p1 -->
<details>
<summary>Why does each TCP side pick a random initial sequence number?</summary>

So old-connection or forged segments rarely land inside the new connection's window.
</details>

<!-- id: net-tcp-handshake-cost -->
<details>
<summary>How many round trips does a new TCP connection cost before sending application data?</summary>

One RTT (SYN, SYN-ACK, ACK), plus additional RTTs for TLS.
</details>

<!-- id: net-tcp-half-close -->
<details>
<summary>Why does graceful TCP teardown require four segments instead of two?</summary>

Closing is two independent half-closes: each side sends its own FIN and receives ACK.
</details>

<!-- id: net-tcp-time-wait p1 -->
<details>
<summary>What two protocol risks does TCP <code>TIME_WAIT</code> prevent?</summary>

Delayed old packets corrupting a reused 5-tuple, and losing the final ACK.
</details>

<!-- id: net-tcp-time-wait-side p1 -->
<details>
<summary>Which side of a TCP connection enters <code>TIME_WAIT</code>, and for how long on Linux?</summary>

Whichever side closes first holds the 5-tuple for 2×MSL (60 s on Linux).
</details>

<!-- id: net-tcp-close-wait -->
<details>
<summary><code>ss</code> shows thousands of growing <code>CLOSE_WAIT</code> sockets. What is broken?</summary>

Peers closed, but our app never called `close()`—a local file-descriptor leak.
</details>

<!-- id: net-tcp-syn-sent p1 -->
<details>
<summary><code>SYN_SENT</code> sockets are piling up in <code>ss</code>. What is happening?</summary>

Outbound connects get no SYN-ACK: peer is down, firewalled, or its accept queue is full.
</details>

<!-- id: net-tcp-syn-rcvd p1 -->
<details>
<summary><code>SYN_RCVD</code> sockets are piling up on a server. What is happening?</summary>

Half-open handshakes aren't completing, indicating a SYN flood or vanishing clients.
</details>

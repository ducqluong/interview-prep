# Connection Failures, Timeouts, and CLI Diagnostics

Connections end in three ways: cleanly, abruptly, or silently. The first two arrive as return values and error codes; the third arrives as nothing at all, and only a timeout notices it. This lesson builds each ending, sets the timeouts that bound every network call, and reads the three tools that show what a connection is really doing: `ss`, `tcpdump`, and `curl`.

---

## 1. The Server That Waited Forever

A service holds a connection to a backend and blocks in `read`, waiting for the next response. Someone trips over the backend's power cord. The backend can't send anything: no FIN, no reset, no error. Hours later, the service's thread is still in `read`, the connection still shows `ESTAB` in `ss`, and every request routed to that thread hangs.

A clean shutdown, an abort, and a silent disappearance look completely different from the socket's point of view. Start with the two that do announce themselves.

---

## 2. FIN vs. RST

| | FIN | RST |
| --- | --- | --- |
| Meaning | "I've finished sending"; graceful | "This connection is dead"; abort |
| Buffered data | Delivered first, then end of stream | Discarded in both directions |
| Peer's `read` | Returns remaining bytes, then `0` | Fails with `ECONNRESET` |
| Peer's `write` | Allowed (half-close) until the peer also closes | Fails with `EPIPE` (and `SIGPIPE` unless ignored) |

A kernel sends **RST** instead of FIN when:

- `close()` is called while **unread bytes remain** in the receive buffer: the kernel can't pretend everything was consumed,
- the socket was set to `SO_LINGER` with a timeout of 0, an explicit "abort on close,"
- a segment arrives for a connection that no longer exists, for example after a crash and restart,
- a client connects to a port where nothing listens, which makes `connect()` fail with `ECONNREFUSED`.

### The Truncated Reply

The first rule causes a classic bug. A server rejects an oversized upload early: it reads the headers, writes `413 Payload Too Large`, and closes, without reading the rest of the body:

| Step | Client | Server |
| --- | --- | --- |
| 1 | Sends headers and starts sending a 50 MB body | Reads headers |
| 2 | Still sending body | Writes `413` response; calls `close()` with body bytes unread |
| 3 | | Kernel sends **RST** (unread data in the receive buffer) |
| 4 | RST arrives; the kernel discards the `413` sitting in the client's receive buffer | |
| 5 | `read` fails with `ECONNRESET`; the client never sees the `413` | |

The fix is to stop sending with `shutdown(SHUT_WR)` after writing the response, then keep reading and discarding input for a short while before `close()`, so the receive buffer is empty when the socket closes.

---

## 3. Half-Open Connections

Back to the tripped power cord. Neither FIN nor RST is ever sent. Our side's socket stays `ESTABLISHED`, and what happens next depends on what we do with it:

| Our side | What happens |
| --- | --- |
| Only reads | `read` blocks forever: nothing will ever arrive and nothing will ever fail |
| Writes | Data is retransmitted with exponential backoff, about 15 minutes on Linux (`tcp_retries2 = 15`), then the connection fails with `ETIMEDOUT` |

That is a **half-open connection**: open on one side, gone on the other. Four tools detect it, at different layers:

| Tool | What it does | Default behavior |
| --- | --- | --- |
| TCP keepalive (`SO_KEEPALIVE`) | Sends empty probes on an idle connection; no answer means dead | First probe after **2 hours** idle, then 9 probes 75 s apart: over 2 h 11 min to notice |
| Tuned keepalive (`TCP_KEEPIDLE`, `TCP_KEEPINTVL`, `TCP_KEEPCNT`) | Same probes, sooner | e.g. 30 s idle, 3 probes 10 s apart: dead peer found in about 60 s |
| `TCP_USER_TIMEOUT` | Caps how long written data may stay unacknowledged | Replaces the 15-minute retransmission tail with your limit |
| Application heartbeats (HTTP/2 and gRPC `PING`, a heartbeat message) | The peer's *application* must answer | Detects a hung process whose kernel still ACKs |

Keepalives prove only that the peer's kernel is alive. A process stuck in an infinite loop or deadlock still has a kernel that answers TCP probes perfectly. Only an application-level heartbeat proves the other program is working.

---

## 4. Timeouts on Every Call

A network call without a timeout lets one unresponsive dependency tie up every thread that calls it. Four separate timeouts bound a request:

| Timeout | Bounds | Typical value |
| --- | --- | --- |
| **Connect** | The handshake | Tens to hundreds of ms inside a region |
| **Read (idle)** | Silence between received bytes | From the peer's expected latency |
| **Write** | Waiting for send-buffer space | Similar to read |
| **Overall deadline** | The whole request, including retries | The caller's remaining time budget |

An idle read timeout alone doesn't bound a request. A peer that trickles one byte every 29 seconds never trips a 30-second idle timeout, and a 10 KB response takes three days. Only an overall deadline stops it. Deadlines also have to travel: if a request has 300 ms left when it calls a downstream service, that call gets at most 300 ms, not a fresh default. gRPC propagates deadlines across calls for exactly this reason.

---

## 5. Diagnostics: `ss`

`ss` lists sockets and their kernel state. `-t` TCP, `-a` all states, `-n` numeric, `-p` owning process, `-i` internal TCP details:

```console
$ ss -tanp state close-wait
Recv-Q Send-Q Local Address:Port  Peer Address:Port  Process
0      0      10.0.0.4:8080       10.0.0.12:40318    users:(("api",pid=4242,fd=211))
0      0      10.0.0.4:8080       10.0.0.12:40322    users:(("api",pid=4242,fd=212))
... 3,100 more
```

`CLOSE_WAIT` sockets all owned by `pid=4242`, at ever-higher descriptor numbers: the `api` process is leaking sockets. The peer closed, and this process never called `close()`. `-p` is what turns "something leaks" into "this process leaks."

For an established connection, the queue columns mean bytes waiting:

| Column | On a connected socket | Large and growing means |
| --- | --- | --- |
| `Recv-Q` | Bytes received, not yet read by the application | Our application isn't reading fast enough |
| `Send-Q` | Bytes sent, not yet acknowledged by the peer | The peer or the network isn't keeping up |

`ss -ti` adds the TCP internals for each connection:

```console
$ ss -ti dst 10.0.0.9
ESTAB 0 1448 10.0.0.4:51120 10.0.0.9:5432
     cubic rto:204 rtt:3.2/1.1 cwnd:10 retrans:0/37 send 36.2Mbps
```

`rtt` is the smoothed RTT and its variance, `cwnd` the congestion window, `rto` the current retransmission timeout in ms, and `retrans:0/37` means 37 retransmissions over the connection's life: a lossy path.

---

## 6. Diagnostics: `tcpdump`

`tcpdump` prints the packets themselves. Flags are single letters in brackets: `S` SYN, `F` FIN, `R` RST, `P` push (data), `.` ACK.

```console
$ tcpdump -n -i eth0 'tcp port 8080'
12:00:00.000100 IP 10.0.0.4.51120 > 10.0.0.9.8080: Flags [S], seq 1000, win 64240, length 0
12:00:00.000350 IP 10.0.0.9.8080 > 10.0.0.4.51120: Flags [S.], seq 5000, ack 1001, length 0
12:00:00.000400 IP 10.0.0.4.51120 > 10.0.0.9.8080: Flags [.], ack 5001, length 0
12:00:00.001000 IP 10.0.0.4.51120 > 10.0.0.9.8080: Flags [P.], seq 1001:1301, ack 5001, length 300
12:00:00.002000 IP 10.0.0.9.8080 > 10.0.0.4.51120: Flags [R.], seq 5001, ack 1301, length 0
```

Lines 1–3 are the handshake (`[S]`, `[S.]`, `[.]`). Line 4 is a 300-byte request. Line 5 is the server answering with **RST**, `[R.]`: the request was rejected at the TCP level, not with an HTTP error, so look for a crash, a closed-with-unread-data socket, or a proxy resetting the connection.

Retransmissions show up as the **same sequence range sent again** with growing gaps:

```console
12:00:01.000 IP 10.0.0.4.51120 > 10.0.0.9.8080: Flags [P.], seq 1301:1601, length 300
12:00:01.204 IP 10.0.0.4.51120 > 10.0.0.9.8080: Flags [P.], seq 1301:1601, length 300
12:00:01.616 IP 10.0.0.4.51120 > 10.0.0.9.8080: Flags [P.], seq 1301:1601, length 300
```

Gaps of about 204 ms, then 412 ms: the RTO firing and doubling, with no ACK coming back.

---

## 7. Diagnostics: `curl` Timing

`curl -w` breaks one HTTPS request into phases, each measured from the start:

```console
$ curl -s -o /dev/null -w 'dns %{time_namelookup}\nconnect %{time_connect}\ntls %{time_appconnect}\nttfb %{time_starttransfer}\ntotal %{time_total}\n' https://api.example.com/v1/items
dns 0.012
connect 0.083
tls 0.231
ttfb 0.412
total 0.415
```

Subtract adjacent values to get each phase:

| Phase | Computation | Duration | What it measures |
| --- | --- | --- | --- |
| DNS | `time_namelookup` | 12 ms | Resolving the hostname |
| TCP handshake | `time_connect − time_namelookup` | 71 ms | About one RTT |
| TLS handshake | `time_appconnect − time_connect` | 148 ms | One or two more RTTs plus certificate work |
| Server time | `time_starttransfer − time_appconnect` | 181 ms | Request sent, server thinks, first byte back (includes one RTT) |
| Download | `time_total − time_starttransfer` | 3 ms | Transferring the body |

With an RTT near 71 ms, the server's own work is about 110 ms of the 412 ms before the first byte; the rest is setup a reused connection would skip. `curl -v --trace-time` prints the same story as timestamped log lines.

---

## 8. How Each Ending Surfaces

```mermaid
flowchart TB
    end1["Peer calls close() with nothing unread"] --> fin["FIN"] --> r0["Our read returns 0 after remaining data"]
    end2["Peer aborts, crashes and restarts, or closes with unread data"] --> rst["RST"] --> err["ECONNRESET on read, EPIPE on write"]
    end3["Nothing listens on the port"] --> rst2["RST to SYN"] --> refused["ECONNREFUSED on connect"]
    end4["Peer loses power or the path drops everything"] --> none["Nothing arrives"]
    none --> rd["Reading: blocks forever"]
    none --> wr["Writing: about 15 min of retransmits, then ETIMEDOUT"]
    rd --> detect["Detected only by keepalive, TCP_USER_TIMEOUT, heartbeats, or deadlines"]
    wr --> detect
```

Clean and abrupt endings come back as return values you must handle. Silent ones come back as nothing, so every connection needs a timeout or a heartbeat, and every request needs a deadline.

---

## Further Reading

- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §61.6.5–61.6.6 (TCP connection termination, `shutdown` on a TCP socket), §61.8 (using `tcpdump`), §61.9 (socket options).
- *Beej's Guide to Network Programming*, [local](../../../resources/books/beej-network-programming.pdf): §5.9 (`close()` and `shutdown()`).
- [tcp(7) man page](https://man7.org/linux/man-pages/man7/tcp.7.html): `tcp_retries2`, keepalive options, `TCP_USER_TIMEOUT`.
- [ss(8) man page](https://man7.org/linux/man-pages/man8/ss.8.html).

---

## Q&A

<!-- id: net-sock-fin-vs-rst -->
<details>
<summary>FIN vs. RST: what happens to buffered unread/unsent bytes on each?</summary>

FIN delivers remaining buffered data first; RST aborts immediately and discards both buffers.
</details>

<!-- id: net-sock-rst-causes p1 -->
<details>
<summary>What two conditions make <code>close()</code> send TCP RST instead of FIN?</summary>

Unread bytes still in the receive buffer, or `SO_LINGER` configured with timeout 0.
</details>

<!-- id: net-sock-truncated-reply p1 -->
<details>
<summary>Why does a server calling <code>close()</code> before draining a client's request truncate the response?</summary>

Unread receive-buffer bytes trigger RST, discarding the in-flight response before the client reads it.
</details>

<!-- id: net-sock-errno -->
<details>
<summary>What <code>errno</code> does <code>connect()</code> return when no process listens on the target port?</summary>

`ECONNREFUSED` (the remote kernel replied with RST).
</details>

<!-- id: net-sock-econnreset p1 -->
<details>
<summary>What <code>errno</code> does <code>read()</code> return after the peer aborts with TCP RST?</summary>

`ECONNRESET` (connection reset by peer).
</details>

<!-- id: net-sock-epipe p1 -->
<details>
<summary>What <code>errno</code> does <code>write()</code> return after the peer already closed or reset the socket?</summary>

`EPIPE` (writing to a closed or reset connection).
</details>

<!-- id: net-sock-half-open p1 -->
<details>
<summary>Peer loses power without sending FIN or RST. What happens to our blocking <code>read()</code>?</summary>

The socket stays `ESTABLISHED` and `read()` blocks forever unless timed out or probed.
</details>

<!-- id: net-sock-retries2 p2 -->
<details>
<summary>How long does Linux retransmit unACKed writes to a silently dead peer by default?</summary>

About 15 minutes (`tcp_retries2`) before failing the connection with `ETIMEDOUT`.
</details>

<!-- id: net-sock-keepalive-default p1 -->
<details>
<summary>Why won't default Linux TCP keepalives catch a dead idle peer in seconds?</summary>

Linux waits 2 hours idle before the first probe unless `TCP_KEEPIDLE`/`INTVL`/`CNT` are lowered.
</details>

<!-- id: net-sock-user-timeout p2 -->
<details>
<summary>What does the Linux socket option <code>TCP_USER_TIMEOUT</code> bound?</summary>

Maximum time written data may stay unacknowledged before the kernel kills the connection.
</details>

<!-- id: net-sock-heartbeat p1 -->
<details>
<summary>What do application heartbeats (e.g., HTTP/2 PING) verify that TCP keepalives cannot?</summary>

That the peer's application process is responsive, not merely its kernel TCP stack.
</details>

<!-- id: net-sock-timeouts -->
<details>
<summary>What four timeouts must a production network call configure?</summary>

Connect, read (idle), write, and an overall request deadline.
</details>

<!-- id: net-sock-trickle p1 -->
<details>
<summary>Why does a 30 s idle read timeout fail to bound total request duration?</summary>

A peer trickling 1 byte every 29 s resets the idle timer forever.
</details>

<!-- id: net-sock-ss-close-wait p2 -->
<details>
<summary>Which <code>ss</code> flag shows the process and descriptor holding each leaked <code>CLOSE_WAIT</code> socket?</summary>

`-p` (as in `ss -tanp`): prints `users:(("name",pid=…,fd=…))`.
</details>

<!-- id: net-sock-tcpdump-rst p2 -->
<details>
<summary>In <code>tcpdump</code> output, which flag marks a TCP reset?</summary>

`[R]` (or `[R.]` with ACK); `[S]` SYN, `[F]` FIN, `[P]` data.
</details>

<!-- id: net-sock-curl-timing p2 -->
<details>
<summary><code>curl -w</code>: what does <code>time_connect − time_namelookup</code> measure?</summary>

The TCP handshake, roughly one network round trip.
</details>

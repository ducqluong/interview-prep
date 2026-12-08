# The Socket Lifecycle, Partial I/O, and Framing

The socket API is where TCP meets your code, and it is thinner than it looks: the kernel completes connections before you accept them, and a `read` returns whatever bytes happen to have arrived. This lesson builds a server from `socket()` to `accept()`, shows the two kernel queues that decide whether new clients get in, and then fixes the most common networking bug there is: assuming one `read` returns one message.

---

## 1. A Read That Comes Back Short

A client sends a 1,024-byte request. The server does the obvious thing:

```cpp
char buf[1024];
ssize_t n = read(client_fd, buf, sizeof buf);
Request req = parse(buf, n);          // n == 312
```

On localhost in tests, `n` was always 1,024. In production, across a real network, `n` is 312, and `parse` fails on a truncated request. Nothing is broken in the network. The code made a promise TCP never made.

---

## 2. What a Socket Is

A **socket** is a file descriptor for one end of a network conversation. You read and write it with the same `read` and `write` calls as a file.

A connected TCP socket is identified by its 5-tuple: protocol, local IP and port, remote IP and port. That is how one server port carries thousands of connections at once: every connection to `10.0.0.9:443` has the same local half, but each client brings a different remote IP or port, so every 5-tuple is unique.

---

## 3. The Lifecycle

```mermaid
sequenceDiagram
    participant S as server process
    participant K as server kernel
    participant C as client
    S->>K: socket(), bind(:8080), listen(backlog)
    C->>K: connect(): SYN
    K-->>C: SYN-ACK (the kernel answers on its own)
    C->>K: ACK: connection now waits in the accept queue
    S->>K: accept(): returns a new fd for this connection
    C->>S: write(request), server read()
    S->>C: write(response), client read()
    C->>S: close(): FIN
    S->>S: read() returns 0, then close()
```

| Call | Side | What it does |
| --- | --- | --- |
| `socket()` | Both | Creates an unconnected socket descriptor |
| `bind()` | Server | Attaches it to a local IP and port |
| `listen(backlog)` | Server | Marks it passive: the kernel will now accept handshakes on that port |
| `accept()` | Server | Takes one completed connection off a queue and returns a **new** descriptor for it |
| `connect()` | Client | Runs the handshake to a remote address; the kernel picks an ephemeral local port |
| `read`/`recv`, `write`/`send` | Both | Move bytes |
| `shutdown(fd, SHUT_WR)` | Both | Sends FIN, "I'm done sending," while the descriptor stays open for reading |
| `close()` | Both | Releases the descriptor and sends FIN |

Two details trip people up:

- **The listening socket never carries data.** It only produces connections. Every `accept` returns a fresh socket, and all reading and writing happens on those.
- **`shutdown(SHUT_WR)` is a half-close.** A client can send its whole request, call `shutdown(SHUT_WR)` so the server's `read` returns 0 ("request complete"), and still read the server's reply. `close()` would give up the descriptor in both directions.

### Restarting on the Same Port

A server that just exited leaves its old connections in `TIME_WAIT` for 60 seconds. Restarting it, `bind(:8080)` fails with `EADDRINUSE`, because those old sockets still use port 8080. Setting `SO_REUSEADDR` on the listening socket before `bind` allows the bind while `TIME_WAIT` sockets linger. Every server sets it.

---

## 4. The Kernel's Two Queues

The server's kernel completes TCP handshakes **by itself**, before the application calls `accept`. Linux keeps two queues for each listening socket:

| Queue | Holds | When it fills |
| --- | --- | --- |
| **SYN queue** | Half-open connections: `SYN` received, `SYN-ACK` sent, final `ACK` not yet back | **SYN cookies**: the kernel encodes the connection's details in the `SYN-ACK`'s sequence number and stores nothing, so a SYN flood can't exhaust memory |
| **Accept queue** | Fully established connections waiting for `accept()` | New handshakes stall: the kernel drops incoming SYNs or final ACKs |

The accept queue holds at most

$$\min(\text{backlog passed to } \texttt{listen},\ \texttt{net.core.somaxconn})$$

connections. Passing `listen(fd, 4096)` does nothing if `somaxconn` is 128.

### What an Overflowing Accept Queue Looks Like

The accept queue fills when the application calls `accept` too slowly: its event loop is blocked, or every worker is busy. Trace a client connecting while the queue is full:

| Time | Client | Server kernel |
| --- | --- | --- |
| 0 s | Sends `SYN` | Accept queue full: drops it |
| 1 s | `SYN` retransmit timer fires; resends | Still full: drops it |
| 3 s | Resends again (timer doubled to 2 s) | A slot freed: answers `SYN-ACK` |
| 3 s + RTT | Connected | Connection queued; app accepts it |

The client saw a 3-second connect. Under overload, connect latency jumps in steps of about 1 s and then 3 s, with nothing in the application logs, because the application never saw these connections. The kernel counts them:

```console
$ nstat -az TcpExtListenOverflows TcpExtListenDrops
TcpExtListenOverflows           18342              0.0
TcpExtListenDrops               18342              0.0
```

`ss -lnt` shows the queue directly. On a **listening** socket, `Recv-Q` is the current accept-queue length and `Send-Q` is its maximum:

```console
$ ss -lnt 'sport = :8080'
State   Recv-Q  Send-Q  Local Address:Port
LISTEN  129     128     0.0.0.0:8080
```

`Recv-Q` above `Send-Q` means the queue is full and dropping.

---

## 5. Partial Reads and Writes

TCP delivers a **byte stream**. It promises that bytes arrive in order, not that they arrive in the chunks they were written in. A 1,024-byte request can be split by the sender's segmentation, by a 1,460-byte MSS, by packet loss and retransmission, or by timing: `read` returns whatever has arrived so far.

Every `read(fd, buf, 4096)` on a TCP socket returns one of:

| Return | Meaning |
| --- | --- |
| 1 to 4,096 | That many bytes arrived; more may follow |
| 0 | End of stream: the peer sent FIN and will send nothing more |
| −1 | Error; check `errno` (`EAGAIN` on a non-blocking socket means "nothing yet") |

Localhost hides this. Loopback has a 64 KB MTU, no loss, and almost no latency, so small messages arrive whole every time, and the bug only appears across a real network or with large payloads.

`write` has the mirror-image problem. On a non-blocking socket, when the kernel's send buffer is nearly full, `write` accepts only a prefix of your buffer and returns its length. A writer must loop:

```cpp
// Write all n bytes, or fail.
bool write_all(int fd, const char* p, size_t n) {
    while (n > 0) {
        ssize_t w = ::write(fd, p, n);
        if (w < 0) {
            if (errno == EINTR) continue;            // interrupted by a signal: retry now
            return false;                            // EAGAIN: wait for writability first
        }
        p += w;
        n -= static_cast<size_t>(w);
    }
    return true;
}
```

The two "try again" errors mean different things. `EINTR` means a signal interrupted the call; retry immediately. `EAGAIN` means the send buffer is full; retrying in a loop just spins, so wait until `epoll` reports the socket writable.

---

## 6. Framing Messages

Since TCP has no message boundaries, the application protocol must mark them. Three common ways:

| Framing | How | Trade-off |
| --- | --- | --- |
| **Length prefix** | Each message starts with its byte length, e.g. 4 bytes big-endian | The reader knows exactly how much to read; it must cap the length |
| **Delimiter** | Messages end with a marker: `\r\n` in Redis and HTTP headers | Simple and human-readable; the reader must scan for the marker, and payloads must escape it |
| **Self-describing** | The format encodes its own length: HTTP's `Content-Length`, chunked encoding | Built into the protocol |

### A Length-Prefixed Reader

The reader keeps a buffer across `read` calls and only hands a message to the application once every byte of it has arrived:

```cpp
struct Conn {
    std::vector<char> in;                           // bytes received but not yet consumed
};

// Called whenever the socket is readable.
void on_readable(Conn& c, int fd) {
    char tmp[16384];
    ssize_t n = read(fd, tmp, sizeof tmp);
    if (n <= 0) { /* 0: peer closed; -1: check errno */ return; }
    c.in.insert(c.in.end(), tmp, tmp + n);

    while (c.in.size() >= 4) {                      // have a full length header?
        uint32_t len = load_be32(c.in.data());
        if (len > kMaxFrame) { /* protocol error: close */ return; }
        if (c.in.size() < 4 + len) break;           // body incomplete: wait for more
        handle_message(c.in.data() + 4, len);
        c.in.erase(c.in.begin(), c.in.begin() + 4 + len);
    }
}
```

Trace a 1,000-byte message arriving in three reads:

| Read | Bytes arrive | Buffer size | Header complete? | Action |
| --- | --- | --- | --- | --- |
| 1 | 2 | 2 | No (needs 4) | Wait |
| 2 | 700 | 702 | Yes: `len = 1000` | Body needs 1,004 total; wait |
| 3 | 302 | 1,004 | Yes | Deliver the message; buffer empties |

The `kMaxFrame` check matters. Without it, a corrupt or malicious peer sends a header of `0xFFFFFFFF`, and the reader tries to buffer 4 GB or waits forever for bytes that will never come. Reject lengths above a sane limit before allocating anything.

---

## 7. The Whole Server

```mermaid
flowchart LR
    c["Client connect()"] --> sq["SYN queue: half-open, SYN cookies when full"]
    sq --> aq["Accept queue: min(backlog, somaxconn)"]
    aq -->|"accept()"| fd["Connected socket fd"]
    fd -->|"read: 1..n bytes, 0 = FIN, -1 = error"| buf["Per-connection buffer"]
    buf -->|"length prefix or delimiter"| msg["Whole messages to the application"]
    app["Application reply"] -->|"write loop until all bytes accepted"| fd
```

The kernel accepts connections and splits bytes on its own schedule; the application's job is to keep up with the accept queue and to rebuild message boundaries from a stream that doesn't have any.

---

## Further Reading

- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §56.1–56.5 (socket fundamentals, `bind`, `listen`, `accept`, `connect`), §61.1–61.2 (partial reads and writes, `shutdown`), §61.10 (`SO_REUSEADDR`).
- *Beej's Guide to Network Programming*, [local](../../../resources/books/beej-network-programming.pdf): chapter 5 (system calls or bust), §7.4 (handling partial `send`s), §7.5–7.6 (serialization, data encapsulation and framing).
- [listen(2) man page](https://man7.org/linux/man-pages/man2/listen.2.html): backlog and `somaxconn`.

---

## Q&A

<!-- id: net-sock-what -->
<details>
<summary>How can one server port handle thousands of simultaneous TCP sockets?</summary>

Each connected socket is distinguished by its full 5-tuple (including client IP and port).
</details>

<!-- id: net-sock-listen-vs-accept -->
<details>
<summary>Does a server's listening socket ever carry application data?</summary>

No; `accept()` pops each completed connection and returns a fresh data file descriptor.
</details>

<!-- id: net-sock-reuseaddr p1 -->
<details>
<summary>Restarting a server fails with <code>EADDRINUSE</code> while old sockets sit in <code>TIME_WAIT</code>. Fix?</summary>

Set `SO_REUSEADDR` before `bind()` so the port can rebind over `TIME_WAIT` sockets.
</details>

<!-- id: net-sock-shutdown-wr p1 -->
<details>
<summary>What does <code>shutdown(fd, SHUT_WR)</code> do that <code>close()</code> cannot?</summary>

Sends FIN ("done sending") while keeping the descriptor open to read remaining replies.
</details>

<!-- id: net-sock-kernel-handshake p1 -->
<details>
<summary>When does the TCP 3-way handshake finish on a server relative to <code>accept()</code>?</summary>

Before `accept()`: the kernel completes handshakes independently and queues ready sockets.
</details>

<!-- id: net-sock-two-queues p1 -->
<details>
<summary>SYN queue vs. accept queue: what connection state sits in each?</summary>

SYN queue holds half-open handshakes (SYN-ACK sent); accept queue holds established sockets awaiting `accept()`.
</details>

<!-- id: net-sock-syn-cookies p1 -->
<details>
<summary>How does Linux survive a full SYN queue without dropping legitimate handshakes?</summary>

SYN cookies let the kernel complete handshakes statelessly without allocating SYN-queue memory.
</details>

<!-- id: net-sock-backlog-size p1 -->
<details>
<summary>What formula sets a listening socket's accept queue capacity on Linux?</summary>

The smaller of `listen(backlog)` and `net.core.somaxconn`.
</details>

<!-- id: net-sock-accept-overflow p1 -->
<details>
<summary>Connect latency suddenly jumps in ~1 s then 3 s steps. What server queue overflowed?</summary>

The accept queue: dropped SYNs/final ACKs force 1 s + 2 s retransmissions.
</details>

<!-- id: net-sock-listen-overflows p2 -->
<details>
<summary>Which <code>nstat</code> counter climbs when a server's accept queue overflows?</summary>

`ListenOverflows` (established connections dropped because the app accepts too slowly).
</details>

<!-- id: net-sock-ss-queues p2 -->
<details>
<summary>On a <code>LISTEN</code> socket in <code>ss -lnt</code>, what do <code>Recv-Q</code> and <code>Send-Q</code> show?</summary>

`Recv-Q` is the current accept-queue length; `Send-Q` is its maximum backlog.
</details>

<!-- id: net-sock-partial-read -->
<details>
<summary>What return values must every TCP <code>read(fd, buf, 4096)</code> handle?</summary>

1–4,096 bytes arrived so far, 0 for EOF (FIN), or −1 for error.
</details>

<!-- id: net-sock-read-zero -->
<details>
<summary>What does <code>read()</code> returning 0 on a TCP socket signify?</summary>

End of stream: the peer sent FIN and will send no more bytes.
</details>

<!-- id: net-sock-write-all -->
<details>
<summary>Why must non-blocking socket writers loop around <code>write()</code>?</summary>

A full send buffer makes `write()` accept only a prefix of your buffer.
</details>

<!-- id: net-sock-eintr-eagain p1 -->
<details>
<summary>In a non-blocking <code>write()</code> loop, how should you handle <code>EINTR</code> vs. <code>EAGAIN</code>?</summary>

`EINTR`: retry immediately; `EAGAIN`: send buffer is full, wait for writability.
</details>

<!-- id: net-sock-localhost-trap p1 -->
<details>
<summary>Why does code assuming "one <code>read()</code> = one message" pass on localhost yet break remotely?</summary>

Localhost delivers small messages whole; real networks split or coalesce bytes arbitrarily.
</details>

<!-- id: net-sock-framing -->
<details>
<summary>Length-prefix vs. delimiter framing: key parsing trade-off?</summary>

Length prefix tells exact bytes upfront; delimiters require scanning and payload escaping.
</details>

<!-- id: net-sock-length-cap p1 -->
<details>
<summary>Why must a length-prefixed TCP reader reject oversized frame lengths before allocating?</summary>

A malicious or corrupt 4 GB prefix would trigger huge allocations or hangs.
</details>

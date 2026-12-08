# NAT, Port Exhaustion, and MTU

Two limits hide inside every network path. One is the number of source ports a machine (or the NAT device in front of it) can hand out; the other is the largest packet every link along the path can carry. Both fail the same way: most traffic works, and one pattern of traffic silently doesn't. This lesson builds network address translation, derives the port limit from first principles, and traces how a missing ICMP message makes large transfers hang.

---

## 1. The Error That Appears at 470 Connections per Second

A batch service runs 200 worker processes on one VM. Each job opens a fresh TCP connection to the same backend at `10.2.0.9:5432`, runs one query, and closes. Load grows, and at about 470 new connections per second, workers start failing:

```console
psycopg2.OperationalError: could not connect to server: Cannot assign requested address
$ ss -tan state time-wait | wc -l
28231
```

`Cannot assign requested address` is `EADDRNOTAVAIL`. Nothing is wrong with the backend, and the VM has idle CPU. It has run out of something more basic: source ports. To see why the limit is 470 per second, start with how a connection is named.

---

## 2. The 5-Tuple

A TCP connection is identified by five fields:

| Field | Value for our workers |
| --- | --- |
| Protocol | TCP |
| Source IP | `10.1.0.4` (the VM) |
| Source port | **chosen by the kernel per connection** |
| Destination IP | `10.2.0.9` |
| Destination port | `5432` |

Every connection from this VM to this backend shares four of the five. Only the source port can differ, so the number of simultaneous connections to one destination is capped by the number of available source ports.

The kernel picks source ports from the **ephemeral range**. Linux's default is 32,768–60,999:

$$60{,}999 - 32{,}768 + 1 = 28{,}232 \text{ ports}$$

---

## 3. Why Closed Connections Still Hold Ports

When a TCP connection closes, the side that closed first doesn't release its port immediately. It keeps the connection in the `TIME_WAIT` state, 60 seconds on Linux, so that delayed packets from the old connection can't be mistaken for packets of a new one using the same 5-tuple. The workers close first, so every finished query parks its port for a minute.

At steady state, ports in use ≈ new connections per second × 60 seconds. Setting that equal to the range:

$$\frac{28{,}232 \text{ ports}}{60 \text{ s}} \approx 470 \text{ new connections per second}$$

Past that rate, every port is either in use or in `TIME_WAIT`, and `connect()` fails with `EADDRNOTAVAIL`. The `ss` count above, 28,231 sockets in `TIME_WAIT`, is the evidence.

### Fixes

| Fix | Why it works |
| --- | --- |
| **Connection pooling and keep-alive** | 200 long-lived connections replace 470 new ones per second; ports stop churning. The real fix |
| More source IPs | Each extra IP brings its own 28,232 ports |
| More destination IPs or ports | A different destination is a different 5-tuple space |
| Widen the range (`net.ipv4.ip_local_port_range`) | Up to about 64,000 ports: a little more headroom |
| `net.ipv4.tcp_tw_reuse = 1` | Lets new outgoing connections reuse a `TIME_WAIT` port when TCP timestamps prove the old packets are stale |

---

## 4. Network Address Translation

Private ranges such as `10.0.0.0/8` aren't routed on the internet, so a host at `10.0.0.5` can't receive a reply addressed to itself from the outside. **Network address translation** (NAT) rewrites addresses as packets pass through a router to fix that.

**Source NAT** (SNAT) lets many private hosts share one public IP. On each outgoing connection, the NAT device replaces the private source address and port with its public IP and a port it picks, and records the mapping so it can reverse it for replies:

| Step | Packet | Source | Destination | NAT table |
| --- | --- | --- | --- | --- |
| 1 | Host → NAT | `10.0.0.5:51000` | `93.184.216.34:443` | — |
| 2 | NAT → server (rewritten) | `203.0.113.1:40001` | `93.184.216.34:443` | `40001 ⇄ 10.0.0.5:51000` |
| 3 | Server → NAT | `93.184.216.34:443` | `203.0.113.1:40001` | lookup `40001` |
| 4 | NAT → host (rewritten) | `93.184.216.34:443` | `10.0.0.5:51000` | — |

**Destination NAT** (DNAT) rewrites the destination instead. A load balancer, or a Kubernetes Service, receives packets for one virtual address (`10.96.0.10:80`) and rewrites each connection's destination to a real backend pod.

### The NAT Table Is State

The mapping in step 2 lives in the NAT device's memory, and two things can remove it:

- **Idle timeout.** Mappings for connections with no traffic expire, often after a few minutes for TCP and about 30 seconds for UDP. The next packet from the server finds no entry and is dropped. Neither end is told; the connection just stops working. Long-lived idle connections behind NAT need keepalive packets sent more often than the NAT's idle timeout.
- **Port exhaustion at the NAT.** The NAT device has the same 5-tuple arithmetic as the VM in section 1, but it is shared by every host behind it. A fleet of 200 VMs all reaching the same third-party API through one NAT IP draws from one public IP's port space. Cloud NAT gateways report this as port allocation errors, and the fixes are the same: pooling, or more public IPs on the gateway.

---

## 5. MTU and MSS

Every link has a **maximum transmission unit** (MTU): the largest IP packet it carries in one frame. Standard Ethernet's MTU is 1,500 bytes. Inside one packet, the IPv4 header takes 20 bytes and the TCP header 20 more, so the largest TCP payload per packet, the **maximum segment size** (MSS), is:

$$1{,}500 - 20 - 20 = 1{,}460 \text{ bytes}$$

Each side announces its MSS in the TCP handshake, and the sender never puts more than that in one segment.

Tunnels shrink the MTU. A VPN, VXLAN overlay, or Kubernetes network plugin wraps each packet in extra outer headers so it can cross another network; VXLAN adds 50 bytes, for example. Those headers must fit inside the underlying 1,500-byte frame, so the packet inside the tunnel can be at most about 1,450 bytes.

---

## 6. Path MTU Discovery

The two ends don't know the smallest MTU along the path between them. TCP sets the IP **don't-fragment** (DF) bit on its packets and discovers the limit:

1. The sender transmits a 1,500-byte packet with DF set.
2. A router whose next link has a 1,450-byte MTU can't forward it and isn't allowed to split it. It drops the packet and sends back an ICMP **"fragmentation needed"** message (type 3, code 4) containing the 1,450-byte MTU.
3. The sender lowers its packet size for that destination and retransmits.

That is **Path MTU discovery** (PMTUD). IPv6 works the same way with an ICMPv6 "Packet Too Big" message, and IPv6 routers never fragment at all.

### The MTU Black Hole

PMTUD depends entirely on step 2's ICMP message getting back. Many firewalls drop all ICMP "for security." Trace a client downloading a 2 MB file through a VPN whose path MTU is 1,450, with ICMP blocked on the way back:

| Step | Packet | Size | Result |
| --- | --- | --- | --- |
| 1 | `SYN`, `SYN-ACK`, `ACK` | < 100 B | Delivered: the connection opens |
| 2 | `GET /file` request | 300 B | Delivered |
| 3 | Small response headers | 400 B | Delivered |
| 4 | First full data segment | 1,500 B | Dropped at the tunnel; its ICMP "fragmentation needed" is dropped by the firewall |
| 5 | Retransmission | 1,500 B | Dropped again, silently |
| 6 | Client | — | Waits until a timeout |

The handshake and every small request work, which makes the problem look like an application bug. Anything that needs a full-size packet hangs. This is an **MTU black hole**, and the signature is exactly that split: `curl` of a tiny endpoint works, a large download or a TLS handshake with a big certificate chain stalls.

Two fixes:

- Allow ICMP type 3 code 4 (and ICMPv6 "Packet Too Big") through firewalls.
- **MSS clamping** at the tunnel: the tunnel endpoint rewrites the MSS field in passing TCP handshakes to fit its MTU (1,410 instead of 1,460), so the two ends never send packets too large for the tunnel and PMTUD is never needed.

---

## 7. Both Limits on One Path

```mermaid
flowchart LR
    subgraph priv["Private network"]
        w["200 workers, one source IP"]
    end
    w -->|"source port from 28,232; parked 60 s in TIME_WAIT"| nat["NAT: public IP, port mapping table, idle timeout"]
    nat -->|"1,500 B packets with DF set"| tun["VPN or overlay tunnel: MTU 1,450"]
    tun -.->|"ICMP fragmentation needed: dropped by firewall?"| nat
    tun --> srv["Server"]
```

Ports run out when connections churn faster than `TIME_WAIT` releases them, on the host or on a shared NAT. Packets vanish when they exceed a path MTU nobody was told about. In both cases the fix is to stop relying on the scarce resource: reuse connections, and make packets fit the path before they're sent.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §3.2 (multiplexing and demultiplexing by port), §3.5.6 (TCP connection management, `TIME_WAIT`), §4.3.1 (IPv4 datagram format, fragmentation), §4.3.3 (NAT), §5.6 (ICMP).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §61.6.7 (the `TIME_WAIT` state).
- [RFC 1191](https://www.rfc-editor.org/rfc/rfc1191): Path MTU Discovery.
- [RFC 4787](https://www.rfc-editor.org/rfc/rfc4787): NAT behavioral requirements for UDP, including mapping timeouts.

---

## Q&A

<!-- id: net-nat-five-tuple -->
<details>
<summary>What five fields uniquely identify a TCP connection?</summary>

Protocol, source IP, source port, destination IP, and destination port.
</details>

<!-- id: net-nat-ephemeral-range p2 -->
<details>
<summary>What is Linux's default ephemeral source port range?</summary>

32,768–60,999, providing roughly 28,000 outbound source ports per IP.
</details>

<!-- id: net-nat-port-exhaustion p1 -->
<details>
<summary>Why does one Linux client IP hit ~470 new conns/s to one backend?</summary>

~28,000 ephemeral ports divided by 60 s `TIME_WAIT` yields ~470 conns/s.
</details>

<!-- id: net-nat-eaddrnotavail p1 -->
<details>
<summary>What <code>errno</code> does <code>connect()</code> return when ephemeral ports are exhausted?</summary>

`EADDRNOTAVAIL` (no free source port for that destination IP and port).
</details>

<!-- id: net-nat-exhaustion-fix -->
<details>
<summary>What is the primary fix for ephemeral port exhaustion against a single backend?</summary>

Reuse connections with pooling/keep-alive instead of churning short-lived sockets into `TIME_WAIT`.
</details>

<!-- id: net-nat-tw-reuse p2 -->
<details>
<summary>What does <code>net.ipv4.tcp_tw_reuse = 1</code> allow?</summary>

New outgoing connections reuse `TIME_WAIT` ports when TCP timestamps prove old packets stale.
</details>

<!-- id: net-nat-snat-dnat -->
<details>
<summary>SNAT vs. DNAT: which address does each rewrite?</summary>

SNAT rewrites source (sharing a public IP); DNAT rewrites destination (LBs, K8s Services).
</details>

<!-- id: net-nat-state p1 -->
<details>
<summary>Why do idle TCP (minutes) or UDP (~30 s) connections behind NAT die silently?</summary>

The NAT mapping expires, so peer replies have no translation entry and drop.
</details>

<!-- id: net-nat-shared-gateway p1 -->
<details>
<summary>Why can one NAT gateway hit port exhaustion when no single VM behind it does?</summary>

Every host behind it draws from the same public IP's port space.
</details>

<!-- id: net-mtu-mss p1 -->
<details>
<summary>Over a 1,500-byte Ethernet MTU, what is the IPv4 TCP MSS?</summary>

1,460 bytes (1,500 MTU minus 20-byte IP and 20-byte TCP headers).
</details>

<!-- id: net-mtu-tunnel p1 -->
<details>
<summary>Why do VPNs, VXLAN, and overlay CNIs shrink effective MTU to ~1,450 or less?</summary>

Outer encapsulation headers consume bytes from the underlying 1,500-byte Ethernet frame.
</details>

<!-- id: net-mtu-pmtud p2 -->
<details>
<summary>How does Path MTU discovery shrink packet size across a smaller link?</summary>

Router drops the oversized DF packet and returns ICMP fragmentation-needed with its MTU.
</details>

<!-- id: net-mtu-black-hole p1 -->
<details>
<summary>Handshake and small requests work over a VPN, but large downloads hang. Cause?</summary>

MTU black hole: a firewall drops ICMP fragmentation-needed packets, breaking PMTUD.
</details>

<!-- id: net-mtu-icmp-type p2 -->
<details>
<summary>Which exact ICMP message must firewalls allow for Path MTU discovery?</summary>

ICMP Type 3 Code 4 ("fragmentation needed").
</details>

<!-- id: net-mtu-ipv6-ptb p2 -->
<details>
<summary>How does IPv6 handle a packet larger than the next link's MTU?</summary>

Routers never fragment; they drop it and return ICMPv6 "Packet Too Big."
</details>

<!-- id: net-mtu-mss-clamp p2 -->
<details>
<summary>How does TCP MSS clamping bypass a broken PMTUD path at a tunnel?</summary>

The tunnel rewrites advertised TCP MSS during the handshake to fit path MTU.
</details>

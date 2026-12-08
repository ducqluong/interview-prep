# Packets, Layers, ARP, and CIDR

A network moves small chunks of bytes from one machine to another through a chain of devices, each of which knows only the next hop. This lesson follows one request from a laptop to a web server, then builds the pieces that make each hop work: layered headers, MAC and IP addresses, ARP, address blocks, and the routing table lookup.

---

## 1. One Request, Hop by Hop

A laptop at `10.0.0.5` fetches a page from `93.184.216.34`. Between them sit a home router, an ISP, a backbone, and the server's data center. `traceroute` shows the path:

```console
$ traceroute 93.184.216.34
 1  10.0.0.1         1.2 ms     home router
 2  100.64.0.1       8.4 ms     ISP access router
 3  72.14.215.85    11.0 ms     ISP core
 4  108.170.252.1   12.1 ms     backbone
 5  93.184.216.34   14.6 ms     the server
```

No device on that path knows the whole route. The laptop only knows "anything off my local network goes to `10.0.0.1`." Each router only knows which neighbor is closer to `93.184.216.34`. And no circuit is reserved: each chunk of the request is forwarded on its own, waits in queues at busy links, and is dropped if a queue overflows. That model is **packet switching**, and the network it builds is **best-effort**: packets can be delayed, reordered, duplicated, or lost. Every reliability feature above it (TCP retransmission, timeouts, retries) exists because of that.

---

## 2. The Pieces

| Term | What it is |
| --- | --- |
| **Packet** | A chunk of data, typically up to 1,500 bytes, with a header saying where it goes across networks |
| **Frame** | A packet wrapped for one physical link, with link-layer addresses |
| **MAC address** | A 48-bit hardware address of a network card (`3c:22:fb:10:7a:01`); meaningful only on the local link |
| **IP address** | The address of a host's interface across networks: 32 bits in IPv4 (`192.168.1.20`), 128 bits in IPv6 (`2001:db8::1`) |
| **Port** | A 16-bit number (0–65,535) that picks a process's socket on a host: 443 for HTTPS, 5432 for Postgres |
| **LAN** | A local network where hosts reach each other directly at the link layer |
| **Switch** | Forwards frames within a LAN by MAC address |
| **Router** | Forwards packets between networks by IP address |

---

## 3. Layers and Encapsulation

Each problem gets its own layer, and each layer wraps the one above it:

| Layer | Job | Unit | Address | Examples |
| --- | --- | --- | --- | --- |
| Application | Meaning of the bytes | Message | URL, hostname | HTTP, DNS, gRPC |
| Transport | Process to process: ports, optionally reliability | Segment (TCP) or datagram (UDP) | Port | TCP, UDP, QUIC |
| Internet | Host to host across networks | Packet | IP address | IPv4, IPv6 |
| Link | One hop across one medium | Frame | MAC address | Ethernet, Wi-Fi |

Sending adds a header at each layer on the way down:

```mermaid
flowchart TB
    A["HTTP request bytes"] --> T["TCP header (ports, sequence numbers) + HTTP bytes"]
    T --> I["IP header (source and destination IP, TTL) + TCP segment"]
    I --> L["Ethernet header (MAC addresses) + IP packet + checksum trailer"]
```

Each device unwraps only as far as its job needs:

- A **switch** reads the Ethernet header, finds the destination MAC in its table, and sends the frame out the matching port.
- A **router** strips the Ethernet header, reads the IP header, chooses the next hop, decrements the **TTL** (time to live), and wraps the packet in a **new** Ethernet frame for the next link.
- The **destination host** unwraps every layer and hands the HTTP bytes to the process listening on port 443.

So the headers behave differently along the path:

| Header field | Changes at each router hop? |
| --- | --- |
| Source and destination MAC | Yes: each link has its own two endpoints |
| IP TTL | Yes: decremented by 1 |
| Source and destination IP | No (unless a NAT device rewrites them) |
| TCP ports and HTTP bytes | No |

TTL exists to kill packets caught in a routing loop. A router that decrements it to 0 drops the packet and sends an ICMP "time exceeded" message back to the sender. `traceroute` exploits that: it sends probes with TTL 1, 2, 3, ..., and each router that drops one reveals its address.

---

## 4. ARP and the Default Gateway

The laptop wants to send a frame. Frames need a destination **MAC** address, but the laptop only knows IP addresses. Two cases:

**Same subnet.** To reach `10.0.0.7` on its own LAN, the laptop broadcasts an **ARP** (Address Resolution Protocol) request to every host on the LAN: "Who has `10.0.0.7`? Tell `10.0.0.5`." The owner replies with its MAC. The laptop caches the answer for a few minutes; `ip neigh` shows the cache:

```console
$ ip neigh
10.0.0.1 dev wlan0 lladdr 3c:22:fb:10:7a:01 REACHABLE
10.0.0.7 dev wlan0 lladdr a4:83:e7:2c:91:5e STALE
```

**Different network.** For `93.184.216.34`, the laptop sends the frame to its **default gateway**, the router at `10.0.0.1`. It uses ARP to find the *router's* MAC, puts that MAC in the Ethernet header, and leaves `93.184.216.34` as the destination IP inside. The router takes it from there.

That split makes a fast first triage step:

| Symptom | Where the fault is |
| --- | --- |
| Can't ARP the gateway (no `REACHABLE` entry, `ping 10.0.0.1` fails) | The local link: cable, Wi-Fi, VLAN, switch port |
| Can ping the gateway but nothing beyond it | Upstream: the gateway's routes, the ISP, a firewall |

---

## 5. IP Addresses in Binary

An IPv4 address is 32 bits, written as four 8-bit numbers (**octets**) in decimal:

| Octet | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| Binary | `11000000` | `10101000` | `00000001` | `00010100` |
| Decimal | 192 | 168 | 1 | 20 |

`11000000 10101000 00000001 00010100` is `192.168.1.20`. Each octet's bits are worth 128, 64, 32, 16, 8, 4, 2, 1, so `00010100` is 16 + 4 = 20.

---

## 6. CIDR Blocks

A block of addresses is written in **CIDR** notation: `10.1.0.0/16` means "every address whose first 16 bits match `10.1`." The first $p$ bits are the network **prefix**; the remaining $32 - p$ bits identify hosts, so the block holds $2^{32-p}$ addresses. The **subnet mask** is the same prefix written as an address: `/24` is `255.255.255.0`, 24 one-bits followed by 8 zero-bits.

| Block | Host bits | Addresses | Typical use |
| --- | --- | --- | --- |
| `/32` | 0 | 1 | One host |
| `/24` | 8 | 256 | A small subnet |
| `/16` | 16 | 65,536 | A cloud VPC |
| `/8` | 24 | 16.8 million | The `10.0.0.0/8` private range |

### A Prefix That Doesn't End on an Octet

What does `10.20.0.0/14` cover? A `/14` fixes the first 8 bits (the `10`) plus the top 6 bits of the second octet:

| | Second octet in binary | Top 6 bits |
| --- | --- | --- |
| 20 | `000101 00` | `000101` |
| 21 | `000101 01` | `000101` |
| 22 | `000101 10` | `000101` |
| 23 | `000101 11` | `000101` |
| 24 | `000110 00` | `000110`: outside |

The block spans second octets 20 through 23: `10.20.0.0` to `10.23.255.255`, which is $2^{32-14} = 2^{18} = 262{,}144$ addresses. To test whether an address is inside, AND it with the mask and compare with the prefix: `10.22.7.9` masks to `10.20.0.0`, so it is in; `10.24.0.1` masks to `10.24.0.0`, so it isn't.

### Private Ranges and Overlap

Three ranges are reserved for private networks and never routed on the public internet: `10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16`. Everyone reuses them, which causes a planning trap. Two cloud VPCs that both use `10.0.0.0/16` can't be peered: a packet for `10.0.3.4` could belong to either side, so no router can decide where to send it. Non-overlapping blocks have to be chosen before the networks exist.

IPv6 has $2^{128}$ addresses. A single subnet is a `/64`, the space is large enough that every device can have a globally unique address, and NAT is unnecessary.

---

## 7. Routing: Longest Prefix Match

A router's **forwarding table** maps prefixes to next hops. Several prefixes can match one address; the router picks the most specific one, the **longest prefix match**:

| Prefix | Next hop |
| --- | --- |
| `0.0.0.0/0` (default route) | ISP uplink |
| `10.0.0.0/8` | Core router |
| `10.1.0.0/16` | Data center A |
| `10.1.2.0/24` | Rack switch 7 |

| Destination | Matching prefixes | Longest | Sent to |
| --- | --- | --- | --- |
| `10.1.2.9` | `/0`, `/8`, `/16`, `/24` | `/24` | Rack switch 7 |
| `10.1.9.9` | `/0`, `/8`, `/16` | `/16` | Data center A |
| `10.200.0.1` | `/0`, `/8` | `/8` | Core router |
| `8.8.8.8` | `/0` | `/0` | ISP uplink |

The default route `0.0.0.0/0` matches everything with zero bits fixed, so it wins only when nothing else does.

Two different jobs keep this working. **Routing** builds the table: protocols such as OSPF (inside one network) and BGP (between networks) exchange reachability and compute next hops, on a timescale of seconds. **Forwarding** uses the table on every packet at line rate, millions of lookups per second, with a prefix trie in software or special lookup memory (TCAM) in hardware.

---

## 8. The Whole Path

```mermaid
flowchart LR
    subgraph lan["Home LAN 10.0.0.0/24"]
        laptop["Laptop 10.0.0.5"] -->|"ARP for gateway MAC; frame to router"| gw["Router 10.0.0.1"]
    end
    gw -->|"new frame, TTL - 1"| isp["ISP routers: longest prefix match"]
    isp -->|"new frame, TTL - 1"| bb["Backbone"]
    bb -->|"new frame, TTL - 1"| srv["Server 93.184.216.34: unwraps to HTTP on port 443"]
```

At every hop the frame is rebuilt with new MAC addresses and a smaller TTL, while the IP addresses, ports, and HTTP bytes ride through untouched. ARP finds the next MAC, longest prefix match picks the next hop, and nothing along the way promises delivery.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §1.3.1 (packet switching), §1.5 (protocol layers and encapsulation), §4.2.1 (destination-based forwarding, longest prefix match), §4.3.1–4.3.2 (IPv4 datagram format, addressing and CIDR), §4.3.4 (IPv6), §6.4.1 (link-layer addressing and ARP).
- [RFC 4632](https://www.rfc-editor.org/rfc/rfc4632): Classless Inter-domain Routing (CIDR).
- [RFC 1918](https://www.rfc-editor.org/rfc/rfc1918): Address Allocation for Private Internets.

---

## Q&A

<!-- id: net-layers-packet-vs-frame p1 -->
<details>
<summary>Packet vs. frame: what layer and scope does each belong to?</summary>

Packet is IP-layer (cross-network); frame is link-layer (one physical link with MACs).
</details>

<!-- id: net-layers-mac-vs-ip p1 -->
<details>
<summary>MAC address vs. IP address: what scope does each address have?</summary>

48-bit MAC works on the local link only; IP routes across networks.
</details>

<!-- id: net-layers-port p1 -->
<details>
<summary>What does a 16-bit TCP/UDP port identify on a host?</summary>

A specific process or socket on that host (0–65,535).
</details>

<!-- id: net-layers-switch-vs-router -->
<details>
<summary>Switch vs. router: what header and scope does each forward on?</summary>

Switch forwards frames inside a LAN by MAC; router forwards packets across networks by IP.
</details>

<!-- id: net-layers-four-layers -->
<details>
<summary>What are the four TCP/IP layers and each layer's address?</summary>

Application (URL/host), transport (port), internet (IP), link (MAC).
</details>

<!-- id: net-layers-best-effort -->
<details>
<summary>Why must TCP or applications add retries over IP packet switching?</summary>

IP is best-effort: unreserved queues can delay, reorder, duplicate, or drop packets.
</details>

<!-- id: net-layers-hop-changes -->
<details>
<summary>Without NAT, which packet headers change at every router hop?</summary>

Ethernet MACs are rewritten and IP TTL decrements; source/destination IPs stay unchanged.
</details>

<!-- id: net-ip-ttl p1 -->
<details>
<summary>What happens when a router decrements an IP packet's TTL to zero?</summary>

The router drops it to kill routing loops (also how `traceroute` discovers hops).
</details>

<!-- id: net-ip-arp -->
<details>
<summary>How does a host find the MAC address for an IP on its own subnet?</summary>

ARP broadcasts a request on the LAN and caches the reply (`ip neigh`).
</details>

<!-- id: net-ip-gateway p1 -->
<details>
<summary>When sending to an off-subnet IP, what destination MAC goes on the Ethernet frame?</summary>

The default gateway's MAC, while keeping the final destination IP unchanged inside.
</details>

<!-- id: net-ip-gateway-diag p1 -->
<details>
<summary>Host pings its default gateway fine, but nothing beyond. Local link or upstream fault?</summary>

Upstream routing or gateway fault; local link and ARP are working.
</details>

<!-- id: net-ip-cidr -->
<details>
<summary>How many IPv4 addresses are in a CIDR block with prefix <code>/p</code>?</summary>

2^(32 − p) addresses (e.g., `/24` = 256, `/16` = 65,536).
</details>

<!-- id: net-ip-cidr-non-octet p1 -->
<details>
<summary>What address range does <code>10.20.0.0/14</code> cover?</summary>

`10.20.0.0`–`10.23.255.255`: 2^18 = 262,144 addresses.
</details>

<!-- id: net-ip-private-ranges p1 -->
<details>
<summary>What are the three private IPv4 CIDR ranges?</summary>

`10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16` (unrouted publicly).
</details>

<!-- id: net-ip-overlap p1 -->
<details>
<summary>Why can't two VPCs both using <code>10.0.0.0/16</code> be peered?</summary>

Overlapping addresses are ambiguous, so routers can't tell which VPC owns a destination.
</details>

<!-- id: net-ip-ipv6 p2 -->
<details>
<summary>What is the standard IPv6 single-subnet prefix size?</summary>

`/64`—128-bit address space is vast enough to eliminate NAT.
</details>

<!-- id: net-ip-lpm -->
<details>
<summary>Packet <code>10.1.2.9</code> matches <code>/8</code>, <code>/16</code>, and <code>/24</code> routes. Which wins?</summary>

Longest prefix match: `/24` wins; `0.0.0.0/0` is the default fallback.
</details>

<!-- id: net-ip-routing-vs-forwarding p2 -->
<details>
<summary>What builds router forwarding tables vs. what looks them up at line rate?</summary>

Routing protocols (OSPF/BGP) build tables; tries or TCAM forward packets at line rate.
</details>

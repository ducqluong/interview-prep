# DNS Resolution and Its Failure Modes

Before the first TCP packet, a client must turn a name into an address. DNS does that with a hierarchy of servers and caches at every layer, which makes lookups fast and failures slow to heal: a wrong or stale answer stays wrong until every cache holding it expires. This lesson traces one lookup from a cold cache, covers the record types and TTLs that answers carry, and then lists the ways DNS takes services down.

---

## 1. A Cold Lookup

A service calls `getaddrinfo("api.example.com")`, and no cache anywhere holds the answer. `dig +trace` replays the same walk the recursive resolver performs:

```console
$ dig +trace api.example.com
.                       518400  IN  NS   a.root-servers.net.
;; Received 239 bytes from 127.0.0.53#53 in 1 ms
com.                    172800  IN  NS   a.gtld-servers.net.
;; Received 1170 bytes from 198.41.0.4#53(a.root-servers.net) in 12 ms
example.com.            172800  IN  NS   ns1.example.com.
;; Received 650 bytes from 192.5.6.30#53(a.gtld-servers.net) in 21 ms
api.example.com.        300     IN  A    93.184.216.34
;; Received 60 bytes from 199.43.135.53#53(ns1.example.com) in 34 ms
```

Three servers were asked in turn, and only the last one knew the answer. The first two only said where to ask next.

---

## 2. Who Does What

```mermaid
sequenceDiagram
    participant App as app (getaddrinfo)
    participant Stub as stub resolver (OS)
    participant Rec as recursive resolver
    participant Root as root server
    participant TLD as .com TLD server
    participant Auth as authoritative for example.com
    App->>Stub: api.example.com?
    Stub->>Rec: api.example.com? (UDP 53)
    Rec->>Root: api.example.com?
    Root-->>Rec: ask the .com servers
    Rec->>TLD: api.example.com?
    TLD-->>Rec: ask ns1.example.com
    Rec->>Auth: api.example.com?
    Auth-->>Rec: A 93.184.216.34, TTL 300
    Rec-->>Stub: A 93.184.216.34 (cached 300 s)
    Stub-->>App: 93.184.216.34
```

| Component | Job | Example |
| --- | --- | --- |
| **Stub resolver** | Part of the OS; forwards every question to one configured recursive resolver | `/etc/resolv.conf`: `nameserver 10.96.0.10` |
| **Recursive resolver** | Walks the hierarchy on a miss, caches every answer it learns | `8.8.8.8`, `1.1.1.1`, an ISP resolver, Kubernetes CoreDNS |
| **Root servers** | Delegate each top-level domain to its servers | 13 named servers, each run from many sites |
| **TLD servers** | Delegate each domain to its authoritative servers | `.com` servers |
| **Authoritative server** | Holds the real records for a zone | `ns1.example.com` |

The root and TLD answers are cached for days (the `518400` and `172800` above are TTLs in seconds), so a warm recursive resolver skips straight to the authoritative server, or answers from its own cache in about a millisecond. Only a fully cold lookup pays the whole walk, several round trips.

---

## 3. Records

| Record | Maps | Example |
| --- | --- | --- |
| `A` | Name → IPv4 address | `api.example.com → 93.184.216.34` |
| `AAAA` | Name → IPv6 address | `api.example.com → 2606:2800::1` |
| `CNAME` | Name → another name (an alias) | `www.example.com → example.cdn.net` |
| `NS` | Zone → its authoritative servers | `example.com → ns1.example.com` |
| `MX` | Domain → mail servers | `example.com → mail.example.com` |
| `TXT` | Name → arbitrary text | Domain-ownership verification, SPF |
| `SRV` | Service → host **and port** | `_grpc._tcp.svc → node3:50051` |
| `PTR` | IP → name (reverse lookup) | `34.216.184.93.in-addr.arpa → api.example.com` |

A `CNAME` makes the resolver start over with the new name. Resolving `www.example.com` above returns `CNAME example.cdn.net`, and the resolver then looks up `example.cdn.net` to get the `A` record. Each hop of a chain can add a lookup on a cold cache.

---

## 4. TTL: How Long Answers Live

Every answer carries a **TTL**: the number of seconds anyone may cache it. Caches sit at every layer between the authoritative server and your code:

| Cache | Typically obeys TTL? |
| --- | --- |
| Recursive resolver | Yes |
| OS resolver cache (`systemd-resolved`, `nscd`) | Yes |
| Language runtime or HTTP client library | Not always: older JVMs cached forever by default; some clients resolve once at startup |
| Connection pools | Ignore DNS entirely once connected: an open connection keeps going to the old IP |

TTLs trade freshness against load and latency. A long TTL (an hour) means few queries and fast lookups, but changes take an hour to reach everyone. A short TTL (30 s) means changes spread quickly, at the cost of more queries and more cold lookups on the request path.

---

## 5. DNS Transport

Queries normally go over **UDP port 53**: one small question, one small answer, no handshake. When an answer is too large for the UDP payload the client advertised (512 bytes in the original protocol, typically about 1,232 bytes with the EDNS0 extension), the server sends what fits and sets the **truncated** (TC) bit. The client then retries the same query over **TCP** port 53. A firewall that blocks TCP 53 breaks exactly the large answers: names with many records, or DNSSEC-signed responses.

---

## 6. How DNS Breaks Services

### Slow Failover

The database at `db.example.com` (TTL 300) fails, and an operator points the name at a replica's IP. For up to five minutes, every cache that already holds the old answer keeps returning the dead IP. Runtimes that cache past the TTL, and pools holding open connections to the old address, keep using it even longer.

The fix has to happen *before* the incident: lower the TTL at least one old-TTL window ahead of a planned migration. Lowering it during the outage does nothing for answers already cached under the old 300 s TTL.

### Negative Caching

A deploy script queries `new-svc.example.com` a moment before the record is created. The authoritative server answers `NXDOMAIN` ("no such name"), and resolvers **cache that negative answer** for a time set in the zone's SOA record, often several minutes. After the record exists, clients behind that resolver still get `NXDOMAIN` until the negative entry expires.

### The Authoritative Provider as a Single Point of Failure

In October 2016, a DDoS attack took down the DNS provider Dyn. Sites hosted there kept working only for clients with cached answers; as TTLs expired, Twitter, GitHub, Netflix, and others stopped resolving, though their servers were fine. Running authoritative DNS with two independent providers removes that single point of failure.

### Query Amplification in Kubernetes

A pod's `/etc/resolv.conf` sets `ndots:5` and several search domains:

```console
search default.svc.cluster.local svc.cluster.local cluster.local
options ndots:5
```

`ndots:5` means "a name with fewer than 5 dots is probably local; try the search domains first." `api.example.com` has 2 dots, so the resolver tries:

| Query | Result |
| --- | --- |
| `api.example.com.default.svc.cluster.local` | `NXDOMAIN` |
| `api.example.com.svc.cluster.local` | `NXDOMAIN` |
| `api.example.com.cluster.local` | `NXDOMAIN` |
| `api.example.com` | Answer |

Four lookups, each typically done for both `A` and `AAAA`, for one external name. Writing the name fully qualified with a trailing dot, `api.example.com.`, skips the search list.

### The 5-Second Lookup

Another Kubernetes classic: some DNS lookups take exactly 5 seconds. glibc sends the `A` and `AAAA` queries in parallel from the same UDP socket. On some kernels, a race in the connection-tracking table used for the cluster's NAT drops one of the two packets. The resolver waits its default 5-second timeout and retries. Fixes include the `single-request-reopen` resolver option, or running a DNS cache on every node so queries don't cross the NAT.

### Lookup Latency on the Request Path

A cold lookup adds tens of milliseconds to the first request after a cache entry expires. Connection reuse (one lookup, many requests) and a local caching resolver hide it.

---

## 7. The Lookup, End to End

```mermaid
flowchart LR
    app["App runtime cache"] -->|"miss"| os["OS resolver cache"]
    os -->|"miss"| rec["Recursive resolver cache"]
    rec -->|"miss: root, then TLD"| auth["Authoritative server"]
    auth -->|"answer + TTL, or NXDOMAIN + SOA negative TTL"| rec
    rec --> os --> app
    app --> pool["Connection pool: keeps old IP until reconnect"]
```

Every layer caches, which is why DNS is fast and why it heals slowly. Changing an answer is easy; getting every cache along this chain to forget the old one is what takes time, so the TTL you set yesterday decides how quickly today's failover works.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §2.4 (DNS: services, how it works, records and messages).
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §59.8 (DNS), §59.10 (`getaddrinfo`).
- [RFC 1034](https://www.rfc-editor.org/rfc/rfc1034): Domain Names, Concepts and Facilities.
- [RFC 2308](https://www.rfc-editor.org/rfc/rfc2308): Negative Caching of DNS Queries.

---

## Q&A

<!-- id: net-dns-stub-vs-recursive p1 -->
<details>
<summary>OS stub resolver vs. recursive resolver: what work does each do?</summary>

Stub forwards queries to one resolver (`/etc/resolv.conf`); recursive walks the hierarchy and caches.
</details>

<!-- id: net-dns-walk -->
<details>
<summary>In what delegation order does a recursive resolver walk a cold DNS lookup?</summary>

Root server → TLD server (e.g., `.com`) → domain's authoritative server.
</details>

<!-- id: net-dns-transport -->
<details>
<summary>What transport and port does DNS normally use?</summary>

UDP port 53, one datagram per query and per answer.
</details>

<!-- id: net-dns-tc-bit p2 -->
<details>
<summary>A DNS answer is too big for UDP. How does the client learn to retry over TCP?</summary>

The server sets the truncated (TC) bit in its UDP reply.
</details>

<!-- id: net-dns-a-aaaa-cname -->
<details>
<summary>What do <code>A</code>, <code>AAAA</code>, and <code>CNAME</code> DNS records map to?</summary>

`A` → IPv4, `AAAA` → IPv6, `CNAME` → alias to another hostname.
</details>

<!-- id: net-dns-srv p1 -->
<details>
<summary>What does an <code>SRV</code> record provide that an <code>A</code> record does not?</summary>

Both target host and port for a named service.
</details>

<!-- id: net-dns-ns p1 -->
<details>
<summary>Which DNS record delegates a zone to its authoritative nameservers?</summary>

`NS` record (e.g., `example.com → ns1.example.com`).
</details>

<!-- id: net-dns-ptr p2 -->
<details>
<summary>Which DNS record performs a reverse IP-to-hostname lookup?</summary>

`PTR` record (queried under `in-addr.arpa`).
</details>

<!-- id: net-dns-ttl -->
<details>
<summary>What does a DNS record's TTL govern?</summary>

Maximum seconds recursive resolvers, OS caches, and runtimes may cache that answer.
</details>

<!-- id: net-dns-failover-lag p1 -->
<details>
<summary>Why does traffic still hit a dead IP for 5+ minutes after updating a TTL-300 record?</summary>

Cached entries survive until TTL expiry, and some runtimes (older JVMs) cache past TTL.
</details>

<!-- id: net-dns-lower-ttl p1 -->
<details>
<summary>When must you lower a DNS record's TTL before a planned IP migration?</summary>

At least one old-TTL window beforehand, because already-cached long TTLs govern cutover.
</details>

<!-- id: net-dns-negative p1 -->
<details>
<summary>Querying a hostname before creating its record keeps it failing for minutes. Why?</summary>

Negative caching stores `NXDOMAIN` answers for the duration set in the zone's SOA.
</details>

<!-- id: net-dns-auth-spof p1 -->
<details>
<summary>What happens to hosted domains when an authoritative DNS provider goes down (e.g., 2016 Dyn)?</summary>

Resolution continues only until cached TTLs expire, after which every domain fails.
</details>

<!-- id: net-dns-ndots p1 -->
<details>
<summary>Why does Kubernetes' default <code>ndots:5</code> multiply DNS lookups for <code>api.example.com</code>?</summary>

Names with <5 dots probe cluster search domains first (avoid with a trailing `.`).
</details>

<!-- id: net-dns-5s-timeout p2 -->
<details>
<summary>Some Kubernetes DNS lookups take exactly 5 seconds. Classic cause?</summary>

A conntrack race drops one of the parallel `A`/`AAAA` UDP queries; glibc retries after 5 s.
</details>

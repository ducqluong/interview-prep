# BGP, Anycast, and CDNs

An IP address is only useful if the networks between you and it know how to get there. The internet is tens of thousands of independently run networks, and BGP is how they tell each other which addresses each can reach. Anycast bends that system to serve one address from many places at once, and CDNs build on it to put cached content a few milliseconds from every user.

---

## 1. One Address, Two Continents

```console
tokyo$ ping -c 1 1.1.1.1
64 bytes from 1.1.1.1: icmp_seq=1 ttl=59 time=4.8 ms
newyork$ ping -c 1 1.1.1.1
64 bytes from 1.1.1.1: icmp_seq=1 ttl=58 time=5.1 ms
```

Tokyo and New York are about 10,800 km apart. Light in fiber needs at least 54 ms to cover that one way, so no single machine can be 5 ms from both. Two different machines are answering for the same address. To see how, start with how networks advertise addresses to each other.

---

## 2. Autonomous Systems and BGP

The internet is about 75,000 **autonomous systems** (ASes): networks under one administrative control, each with an **AS number** (ASN). An ISP, a cloud provider, and a large company are each an AS. Cloudflare is AS13335; Google is AS15169.

**BGP** (Border Gateway Protocol) is how ASes exchange reachability. An AS **announces** the prefixes it originates, and each neighbor that passes the announcement on **prepends its own ASN** to the announcement's **AS path**:

| Step | Who | Announcement it sends on |
| --- | --- | --- |
| 1 | AS13335 (origin) | `1.1.1.0/24`, path `13335` |
| 2 | AS2914 (a transit provider) | `1.1.1.0/24`, path `2914 13335` |
| 3 | AS7018 (an ISP) | `1.1.1.0/24`, path `7018 2914 13335` |

The AS path records the route and prevents loops: an AS that sees its own number in a path discards the announcement.

### How BGP Chooses

A router often hears several routes to the same prefix. It does **not** pick by latency or bandwidth. It picks by:

1. **Business policy** first. Prefer routes learned from customers (who pay you), then from peers (free exchange), then from providers (whom you pay).
2. **Shortest AS path** among equally preferred routes.
3. Tie-breakers after that.

So BGP picks the cheapest acceptable route with the fewest networks, which is usually but not always the fastest. At forwarding time, the most specific matching prefix still wins, which matters a great deal in the next section.

---

## 3. BGP Trusts Its Neighbors

BGP has no built-in way to verify that an AS is allowed to announce a prefix. Two famous outages came from that.

### The YouTube Hijack, 2008

YouTube announced `208.65.152.0/22`. Pakistan Telecom, intending to block YouTube inside Pakistan, announced `208.65.153.0/24`, and the announcement leaked to its upstream provider and then worldwide:

| Route | Origin | Prefix length |
| --- | --- | --- |
| YouTube's | AS36561 | `/22` |
| Hijacker's | AS17557 | `/24` |

Every router on the internet that learned both had a more specific `/24` for YouTube's main addresses, and longest prefix match sent that traffic to Pakistan. YouTube was unreachable worldwide for about two hours.

### Facebook, October 2021

During maintenance, a command withdrew the BGP routes to the prefixes holding Facebook's authoritative DNS servers. With no route to them, `facebook.com`, `instagram.com`, and `whatsapp.com` stopped resolving everywhere as resolver caches expired. Facebook's internal tools depended on the same DNS, which slowed the recovery.

### RPKI

**RPKI** (Resource Public Key Infrastructure) lets an address holder publish a signed statement, a Route Origin Authorization, saying "AS36561 may originate `208.65.152.0/22`, up to length `/24`." Routers that validate RPKI reject announcements whose origin AS doesn't match, which would have dropped the hijacker's `/24`.

---

## 4. Anycast

**Anycast** announces the **same prefix from many locations**. Cloudflare announces `1.1.1.0/24` from hundreds of data centers. Each network's BGP routers pick their preferred route as usual, and for a network in Tokyo that's the Tokyo site; for one in New York, the New York site. One address, many servers, and each client reaches the nearest one in routing terms.

| Property | Consequence |
| --- | --- |
| Nearest site by BGP path | Low latency without the client choosing; usually but not always the geographically closest |
| Failover by withdrawal | A failing site stops announcing; traffic shifts to the next-nearest within seconds to minutes |
| Spreads floods | A DDoS from many sources lands on many sites instead of one |
| Routes can change mid-connection | Harmless for one-packet DNS over UDP; TCP depends on paths staying stable |

Public DNS (`1.1.1.1`, `8.8.8.8`), the DNS root servers, and CDNs all use anycast.

### Why TCP Survives

A TCP connection needs every packet to reach the same server. Anycast can, in principle, move a client to a different site mid-connection when routes change, and the new site has no state for it, so it answers with RST. In practice BGP paths are stable for minutes to hours, so connections rarely move. Inside each site, routers spread connections over many servers with **ECMP** (equal-cost multipath), hashing each packet's 5-tuple so every packet of a connection reaches the same server, and site load balancers keep that mapping consistent as servers come and go.

---

## 5. CDNs: Caching at the Edge

A **content delivery network** (CDN) runs cache servers, **edges**, in hundreds of locations, reached through anycast or DNS steering. A request that **hits** is served from a nearby edge in a few milliseconds. A **miss** goes back to the **origin**, your own servers.

```mermaid
flowchart LR
    U1["Users, Europe"] --> E1["Edge cache, Frankfurt"]
    U2["Users, Asia"] --> E2["Edge cache, Singapore"]
    E1 -- "miss" --> SH["Origin shield: one mid-tier cache"]
    E2 -- "miss" --> SH
    SH -- "miss" --> O["Origin servers"]
```

### Hit Ratio Is Everything

Origin load is the miss traffic:

$$\text{origin requests/s} = \text{total requests/s} \times (1 - \text{hit ratio})$$

At 100,000 requests per second, a 95% hit ratio sends 5,000 to the origin. A release that drops the hit ratio to 20% sends 80,000: sixteen times the load, with no change in traffic.

### The Cache Key

The **cache key** decides which requests are "the same object": usually the host, the path, selected query parameters, and the request headers named in the response's `Vary` header. Two bugs destroy hit ratios:

- **Per-user data in the key.** Including a session cookie or a unique tracking parameter makes every request's key unique, so nothing is ever shared.
- **A broad `Vary`.** `Vary: User-Agent` tells caches to store a separate copy per User-Agent string, and there are thousands of distinct ones. `Vary: Accept-Encoding` (a handful of values) is fine.

### Freshness and Invalidation

| Mechanism | What it does |
| --- | --- |
| `Cache-Control: max-age=N` | All caches, browsers included, may serve the object for N seconds |
| `Cache-Control: s-maxage=N` | Overrides `max-age` for shared caches such as CDNs only |
| Purge (invalidation) | Tells every edge to drop an object; takes seconds to minutes and is rate-limited |
| Versioned URLs (`app.3f9c2.js`) | A new build gets a new name, so it's instantly fresh and the old one can be cached "forever" |
| `stale-while-revalidate=N` | After expiry, serve the stale copy immediately while fetching a fresh one in the background |
| `stale-if-error=N` | Serve the expired copy while the origin is down or returning errors |

Versioned URLs beat purging for static assets: there's nothing to invalidate, because no URL's content ever changes.

### Protecting the Origin From Misses

A popular object expires, or a new edge comes online cold. Two mechanisms keep the origin from being flooded:

- **Origin shield.** Every edge asks one designated mid-tier cache on a miss. Hundreds of edges missing the same object cost the origin one fetch, not hundreds.
- **Request coalescing.** At one edge, 1,000 concurrent misses for the same object wait on a single upstream fetch instead of making 1,000.

### Dynamic Requests Get Faster Too

An uncacheable API call still benefits. The user's TCP and TLS handshakes end at the nearby edge, a few milliseconds away, instead of crossing an ocean twice. The edge forwards the request to the origin over a warm, long-lived connection that has already finished slow start. A request that would pay three long round trips of setup pays three short ones.

---

## 6. The Whole Path

```mermaid
flowchart TB
    client["Client resolves cdn.example.com"] --> any["Anycast IP: BGP routes to nearest site"]
    any --> ecmp["Site routers: ECMP hash on 5-tuple"]
    ecmp --> edge["Edge server: TLS ends here"]
    edge --> hit{"Cache hit for this key?"}
    hit -- "yes" --> serve["Serve in a few ms"]
    hit -- "stale" --> swr["Serve stale, refresh in background"]
    hit -- "no" --> coal["Coalesce concurrent misses"]
    coal --> shield["Origin shield"]
    shield --> origin["Origin over warm connections"]
```

BGP decides which site a packet reaches, anycast makes one address mean "the nearest site," and the CDN's cache key and freshness rules decide how much traffic ever reaches your servers. Each layer also concentrates risk: a bad announcement, or a cache key that suddenly includes a cookie, moves the whole internet's traffic at once.

---

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §2.6.3 (content distribution networks), §5.4 (BGP: advertising routes, best-route selection, IP anycast, routing policy).
- [Cloudflare: "Understanding How Facebook Disappeared from the Internet"](https://blog.cloudflare.com/october-2021-facebook-outage/).
- [RIPE NCC: "YouTube Hijacking: A RIPE NCC RIS case study"](https://www.ripe.net/publications/news/industry-developments/youtube-hijacking-a-ripe-ncc-ris-case-study).
- [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111): HTTP Caching.
- [RFC 5861](https://www.rfc-editor.org/rfc/rfc5861): `stale-while-revalidate` and `stale-if-error`.

---

## Q&A

<!-- id: net-bgp-as p1 -->
<details>
<summary>What is an Autonomous System (AS) in internet routing?</summary>

A network under one administrative control (ISP, cloud), identified by an ASN speaking BGP.
</details>

<!-- id: net-bgp-announce p2 -->
<details>
<summary>What does a BGP router add as it forwards a neighbor's prefix announcement?</summary>

Prepends its own ASN to the AS path alongside the reachable prefix.
</details>

<!-- id: net-bgp-policy p2 -->
<details>
<summary>What criteria does BGP use to pick among multiple routes to a prefix?</summary>

Business policy first (customer > peer > provider), then shortest AS path—never latency/bandwidth.
</details>

<!-- id: net-bgp-hijack p2 -->
<details>
<summary>How did Pakistan Telecom's 2008 <code>/24</code> BGP announcement hijack YouTube globally?</summary>

BGP trusts neighbor announcements, and the more-specific `/24` beat YouTube's broader prefix.
</details>

<!-- id: net-bgp-rpki p2 -->
<details>
<summary>How does RPKI defend against BGP prefix hijacks?</summary>

Cryptographically signs which AS may originate each prefix so routers filter invalid announcements.
</details>

<!-- id: net-bgp-facebook-2021 p2 -->
<details>
<summary>How did a BGP route withdrawal take down Facebook's DNS in October 2021?</summary>

Routes to Facebook's authoritative DNS servers vanished, making all its domains unresolvable worldwide.
</details>

<!-- id: net-anycast p1 -->
<details>
<summary>How does IP anycast serve one address (like <code>1.1.1.1</code>) from dozens of global sites?</summary>

Every site announces the same prefix; BGP delivers each client to the topologically nearest.
</details>

<!-- id: net-anycast-failover p2 -->
<details>
<summary>How does an anycast site drain traffic during an outage?</summary>

It withdraws its BGP announcement, shifting traffic to the next-nearest site in seconds–minutes.
</details>

<!-- id: net-anycast-ddos p1 -->
<details>
<summary>Why does anycast absorb DDoS floods better than unicast?</summary>

BGP spreads attack packets across every announcing site instead of saturating one location.
</details>

<!-- id: net-anycast-tcp p2 -->
<details>
<summary>Why can TCP run over anycast despite the risk of mid-connection BGP route flips?</summary>

BGP paths are usually stable, and sites use connection-aware load balancing.
</details>

<!-- id: net-anycast-ecmp p2 -->
<details>
<summary>Inside an anycast site, how do all packets of one TCP connection reach the same server?</summary>

ECMP routers hash each packet's 5-tuple to pick the server.
</details>

<!-- id: net-cdn-hit -->
<details>
<summary>What happens when a CDN edge receives a cache miss?</summary>

Edge fetches from origin (or origin shield), serves the user, and caches per `Cache-Control`.
</details>

<!-- id: net-cdn-cache-key p1 -->
<details>
<summary>A release drops CDN hit ratio from 95% to 20%. What cache-key bug causes this?</summary>

Including per-user data (session cookie or unique query param) makes every cache key unique.
</details>

<!-- id: net-cdn-vary p1 -->
<details>
<summary>Why does <code>Vary: User-Agent</code> wreck a CDN's hit ratio?</summary>

Caches store one copy per distinct User-Agent string, and there are thousands.
</details>

<!-- id: net-cdn-max-age p1 -->
<details>
<summary><code>Cache-Control: max-age</code> vs. <code>s-maxage</code>: which caches obey each?</summary>

`max-age` applies to all caches (including browsers); `s-maxage` overrides it for shared CDNs.
</details>

<!-- id: net-cdn-versioned-urls -->
<details>
<summary>Why prefer versioned URLs (<code>app.3f9c2.js</code>) over CDN cache purges?</summary>

New names are instantly fresh and cacheable forever; purges are slow and rate-limited.
</details>

<!-- id: net-cdn-origin-shield p1 -->
<details>
<summary>How does a CDN origin shield protect the origin during a cold cache?</summary>

All edge misses funnel through one mid-tier cache, turning N edge fetches into one.
</details>

<!-- id: net-cdn-coalescing p1 -->
<details>
<summary>What is CDN request coalescing at an edge node?</summary>

Concurrent cache misses for the same object wait on a single upstream origin fetch.
</details>

<!-- id: net-cdn-swr p1 -->
<details>
<summary>What does <code>Cache-Control: stale-while-revalidate</code> allow a CDN to do?</summary>

Serve the stale cached copy immediately while refreshing it in the background.
</details>

<!-- id: net-cdn-sie p2 -->
<details>
<summary>What does <code>Cache-Control: stale-if-error</code> allow when the origin fails?</summary>

Serve the expired cached copy while the origin is down or returning errors.
</details>

<!-- id: net-cdn-dynamic p1 -->
<details>
<summary>How does a CDN speed up completely uncacheable dynamic API requests?</summary>

Terminates TCP/TLS at the nearby edge and forwards over warm connections to origin.
</details>

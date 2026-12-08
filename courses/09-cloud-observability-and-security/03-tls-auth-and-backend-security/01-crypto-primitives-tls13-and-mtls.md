# Cryptography Primitives, TLS 1.3, and mTLS

Every network hop between a client and a server—Wi-Fi routers, ISP switches, cloud load balancers—can read, modify, or forge raw TCP packets. Transport security combines a small set of cryptographic building blocks to provide confidentiality, integrity, and cryptographic identity at gigabits per second.

## 1. Starting From Plain TCP: Three Attacks on the Wire

Send a login request `POST /login {"user":"ada","pass":"hunter2"}` over plain HTTP/TCP. An on-path attacker sitting on a Wi-Fi router or compromised switch can mount three distinct attacks:

1. **Eavesdropping**: copy the plaintext password right off the wire.
2. **Tampering**: change `amount=10` to `amount=10000` in transit without either endpoint noticing.
3. **Impersonation (Man-in-the-Middle)**: answer the TCP connection pretending to be `api.bank.com`, collect the credentials, and forward them to the real server.

Defeating all three requires distinguishing encoding, hashing, MACs, symmetric encryption, asymmetric encryption, and certificate chains—then assembling them into TLS 1.3.

## 2. Encoding vs. Hashing vs. MAC vs. Encryption

Confusing these four primitives creates severe vulnerabilities (such as treating Base64 as encryption or storing passwords with plain `SHA-256`).

| Primitive | Reversible? | Requires secret key? | Security property & examples |
| --- | --- | --- | --- |
| **Encoding** | Yes, by anyone | No | Safe byte representation (`Base64`, URL encoding) — **zero security** |
| **Cryptographic hash** | **No** (one-way) | No | Collision-resistant fingerprint for accidental integrity / content ID (`SHA-256`); slow salted password hashing (`Argon2id`, `bcrypt`) |
| **MAC / HMAC** | **No** | Yes (shared secret) | Integrity + sender authenticity against an active attacker (`HMAC-SHA256`) |
| **Symmetric encryption (AEAD)** | Yes, with key | Yes (shared secret) | Confidentiality + integrity in one pass (`AES-256-GCM`, `ChaCha20-Poly1305`) |

### Password storage: slow, memory-hard, and salted

Never encrypt passwords (if the DB and key leak, every password is recoverable) and never hash them with fast plain `SHA-256`: a single consumer GPU tests tens of billions of `SHA-256` guesses per second.

Store every password as:

$$\text{stored} = \bigl(\text{random 16-byte salt},\; \text{Argon2id}(\text{password},\, \text{salt},\, \text{memory},\, \text{iterations})\bigr)$$

- **Unique per-user random salt**: defeats precomputed rainbow tables and stops an attacker who dumps the database from seeing which two users chose the same password.
- **Argon2id or bcrypt**: deliberately slow (tens to hundreds of milliseconds per check) and, for Argon2id, **memory-hard** so GPU/ASIC cracking rigs lose their parallelism advantage.

### Hash vs. HMAC

A plain `SHA-256(message)` only detects accidental bit flips—an active attacker who modifies `message` simply recomputes `SHA-256(forged_message)`. An **HMAC** (`HMAC-SHA256(key, message)`) mixes a shared secret key into the hash so an attacker without the key cannot forge a valid tag (standard for signing webhook payloads and API requests).

## 3. Symmetric AEAD vs. Asymmetric Cryptography

- **Symmetric encryption (`AES-GCM`, `ChaCha20-Poly1305`)**: both peers share one secret key. With hardware AES-NI instructions, a single CPU core encrypts at gigabytes per second. Modern ciphers use **AEAD (Authenticated Encryption with Associated Data)**: each ciphertext carries an authentication tag proving nobody flipped a single bit in transit. Every message encrypted under a given key must use a **unique nonce (number used once)**—reusing a nonce in AES-GCM or ChaCha20 catastrophically leaks XOR of plaintexts and allows tag forgery.
- **Asymmetric (public-key) cryptography (`RSA`, `ECDSA`, `X25519`/`ECDHE`)**: each peer holds a **public key** (shared openly) and a **private key** (never leaves the host). Asymmetric math is orders of magnitude slower than symmetric crypto, so protocols use it only during connection setup for two tasks:
  1. **Key exchange (`ECDHE` / `X25519`)**: two strangers derive an identical shared symmetric session key over a public wire without ever transmitting that key. Because both sides generate a fresh **ephemeral** key pair per connection and discard it afterward, the session achieves **Forward Secrecy**: even if an attacker records encrypted traffic today and steals the server's long-term private key years later, they cannot decrypt past sessions.
  2. **Digital signatures (`ECDSA`, `Ed25519`, `RSA-PSS`)**: the signer hashes a message and signs it with their private key; anyone holding the public key can verify **authenticity** (only the private-key holder could produce it) and **integrity** (the bytes were not modified).

## 4. X.509 Certificates and Certificate Authorities

Asymmetric crypto alone does not stop impersonation: an attacker on the wire can simply send *their own* public key and claim to be `api.visa.com`.

A **Certificate Authority (CA)** solves key ownership via a chain of digital signatures:

```mermaid
flowchart TB
    ROOT["Root CA (pre-installed in OS / browser trust store)"] -- "signs" --> INT["Intermediate CA Certificate"]
    INT -- "signs" --> LEAF["Leaf X.509 Cert: CN/SAN = api.visa.com → Visa Public Key + Expiry"]
```

1. The CA verifies that Visa actually controls `api.visa.com` (for example, via DNS or ACME HTTP challenge).
2. The CA digitally signs an **X.509 certificate** binding domain name `api.visa.com`, Visa's public key, and an expiration date.
3. The client checks three things on every connection: the certificate matches the requested hostname (SAN), it is within its validity window, and its signature chain validates up to a **trusted Root CA** pre-installed in the OS/browser trust store.

## 5. Worked Trace: The TLS 1.3 1-RTT Handshake

TLS 1.3 runs immediately above TCP (or inside QUIC) and establishes an authenticated, forward-secret, encrypted channel in **1 round-trip time (RTT)**—cutting one full RTT compared to TLS 1.2 because the client sends its ephemeral key share optimistically inside the very first `ClientHello` message.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: 1. ClientHello (TLS 1.3, cipher suites, client ephemeral X25519 key share)
    Note over S: Generates server ephemeral key share, derives handshake + app keys
    S-->>C: 2. ServerHello (server key share) + [Encrypted: Certificate, CertificateVerify, Finished]
    Note over C: Derives identical keys, verifies CA chain + CertificateVerify signature
    C->>S: 3. [Encrypted: Finished] + First Encrypted HTTP Request
```

| Flight | Unencrypted vs. Encrypted | What it accomplishes |
| --- | --- | --- |
| 1. Client → Server | Plaintext (`ClientHello`) | Proposes cipher suites (`AES-128-GCM`, `ChaCha20-Poly1305`) and sends client ephemeral ECDHE public key share |
| 2. Server → Client | `ServerHello` plaintext; rest encrypted with derived handshake key | Sends server key share (both sides now share the ECDHE secret), sends CA-signed X.509 certificate, signs the handshake transcript with its long-term private key (`CertificateVerify`), and sends MAC (`Finished`) |
| 3. Client → Server | Encrypted with session keys | Verifies CA chain + `CertificateVerify` (proving server owns the private key matching the cert), sends `Finished`, and immediately pipelines the first encrypted HTTP request |

Three guarantees hold once the handshake finishes:

1. **Confidentiality**: all application bytes flow under fast symmetric AEAD (`AES-GCM` / `ChaCha20-Poly1305`).
2. **Integrity**: every TLS record includes an AEAD authentication tag; any altered byte causes immediate connection teardown.
3. **Authentication**: the server proved possession of the private key certified by a trusted CA for that hostname.

## 6. Mutual TLS (mTLS)

Standard HTTPS TLS authenticates **only the server** to the client (browsers rarely hold X.509 client certificates). Inside a backend cluster—between an API gateway, payment service, and database—every service also needs to prove *its own* identity to the peer it calls.

In **mTLS (Mutual TLS)**, the server sends a `CertificateRequest` during Flight 2, and the client replies in Flight 3 with its own X.509 client certificate (signed by the organization's internal CA) plus a `CertificateVerify` signature proving it holds the matching private key.

- Both peers verify each other's cryptographic identity at the transport layer before a single RPC byte is processed.
- Service meshes (Envoy/Istio) and workload identity systems (SPIFFE/SPIRE) automatically rotate short-lived mTLS certificates every few hours, eliminating static shared API keys across internal services.

## Further Reading

- *Computer Networking: A Top-Down Approach*, [local](../../../resources/books/computer-networking-top-down.pdf): §8.1–8.4 (cryptography, integrity, digital signatures, endpoint authentication), §8.6 (TLS).
- *Serious Cryptography*, 2nd edition, [local](../../../resources/books/serious-cryptography.pdf): chapter 13 (TLS).
- [The Illustrated TLS 1.3 Connection](https://tls13.xargs.org/).

## Q&A

<!-- id: ops-sec-encode-hash-encrypt -->
<details>
<summary>Encoding vs. hashing vs. encryption: which is one-way and which hides data?</summary>

Hashing is one-way; encryption hides data with a key; encoding (Base64) gives zero security.
</details>

<!-- id: ops-sec-password-hashing -->
<details>
<summary>Why hash passwords with Argon2id or bcrypt instead of plain <code>SHA-256</code>?</summary>

GPUs brute-force billions of `SHA-256` guesses/sec; Argon2id/bcrypt are deliberately slow and memory-hard.
</details>

<!-- id: ops-sec-password-salt -->
<details>
<summary>What two attacks does a unique random per-user password salt defeat?</summary>

Precomputed rainbow tables and spotting users who share identical passwords.
</details>

<!-- id: ops-sec-hmac-vs-hash p1 -->
<details>
<summary>Why use <code>HMAC-SHA256</code> instead of plain <code>SHA-256</code> to verify a webhook payload?</summary>

Plain hashes detect accidental corruption only; HMAC mixes a shared secret key to block active forgery.
</details>

<!-- id: ops-sec-aead-nonce p2 -->
<details>
<summary>What happens if an <code>AES-GCM</code> nonce is reused under the same key?</summary>

It leaks the XOR of the two plaintexts and lets attackers forge authentication tags.
</details>

<!-- id: ops-sec-aead-guarantees p1 -->
<details>
<summary>What two guarantees does AEAD (<code>AES-GCM</code>) give?</summary>

Confidentiality, plus integrity: a tampered ciphertext fails tag verification.
</details>

<!-- id: ops-sec-sym-vs-asym -->
<details>
<summary>Why does TLS use both asymmetric and symmetric cryptography?</summary>

Asymmetric crypto establishes identity and session keys; fast symmetric crypto (`AES-GCM`) encrypts bulk traffic.
</details>

<!-- id: ops-sec-digital-sig p1 -->
<details>
<summary>What two properties does verifying a digital signature with a public key prove?</summary>

Authenticity (sender holds the private key) and integrity (message wasn't altered).
</details>

<!-- id: ops-sec-forward-secrecy p1 -->
<details>
<summary>What does Forward Secrecy (ephemeral ECDHE) protect against?</summary>

Stealing the server's long-term private key later cannot decrypt previously recorded session traffic.
</details>

<!-- id: ops-sec-ca-role -->
<details>
<summary>How does a browser trust that <code>api.visa.com</code>'s public key isn't a MitM attacker's?</summary>

Verifies the X.509 certificate signature chain up to a pre-installed trusted root CA.
</details>

<!-- id: ops-sec-tls13-rtt -->
<details>
<summary>Why does a full TLS 1.3 handshake finish in 1 RTT (vs. 2 RTT in TLS 1.2)?</summary>

The client sends its ephemeral ECDHE key share immediately inside `ClientHello`.
</details>

<!-- id: ops-sec-tls-three-props -->
<details>
<summary>What three security guarantees does TLS provide over TCP?</summary>

Confidentiality (symmetric encryption), integrity (AEAD auth tags), and server authentication (CA cert).
</details>

<!-- id: ops-sec-mtls p1 -->
<details>
<summary>Standard TLS vs. mTLS: who proves identity via certificate?</summary>

Standard TLS authenticates only the server; mTLS authenticates both client and server.
</details>

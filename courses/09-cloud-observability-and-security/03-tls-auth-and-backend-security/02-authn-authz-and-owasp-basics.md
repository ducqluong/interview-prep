# AuthN, AuthZ, and OWASP Backend Essentials

TLS secures the pipe between client and server, but it does not tell your application *which user* is calling an endpoint or *whether that user is permitted* to read or mutate a record. Almost every high-impact backend breach comes from getting session tokens, object-level authorization, or untrusted input handling wrong.

## 1. Starting From a Broken Endpoint: AuthN vs. AuthZ

Consider an order API handler:

```python
@app.get("/orders/{order_id}")
def get_order(order_id: int, user=Depends(require_valid_jwt)):
    return db.query("SELECT * FROM orders WHERE id = %s", (order_id,))
```

User 42 logs in with a valid token and requests `GET /orders/999`—which belongs to User 17. The handler verified **who** called (`require_valid_jwt` passed), then handed back someone else's order because it never checked **permission** on object `999`.

- **Authentication (AuthN)** answers *"Who are you?"* (password, passkey, OAuth login, API key, mTLS certificate). Missing or invalid credentials return HTTP **`401 Unauthorized`**.
- **Authorization (AuthZ)** answers *"Are you allowed to perform action X on resource Y?"* Authenticated callers denied access return HTTP **`403 Forbidden`**.

## 2. Server-Side Sessions vs. Stateless JWTs

Once a user authenticates, the server must recognize their identity on subsequent HTTP requests without asking for a password every time.

| Property | Server-side session | Stateless JWT (`header.payload.signature`) |
| --- | --- | --- |
| Token contents | Opaque 128-bit random ID stored in `HttpOnly; Secure; SameSite` cookie | Base64url-encoded JSON claims signed with server private key (`RS256`/`ES256`) or secret (`HS256`) |
| Verification | Fast Redis / DB lookup by session ID | Local cryptographic signature check (zero DB round trip) |
| Revocation (logout, stolen laptop) | **Instant**: delete the row in Redis | **Hard** until `exp` passes; requires short TTL (5–15 min) + revocable refresh token or Redis deny-list |
| Payload privacy | Client sees only an opaque random ID | Readable by anyone via Base64 decode—**never put secrets or PII inside a standard JWT** |

### Two classic JWT implementation traps

1. **Trusting the token's `alg` header (`alg: none` or `RS256 → HS256` confusion)**: if a verification library blindly honors `"alg": "none"` or verifies an `HS256` token using the server's public RSA key as an HMAC secret, an attacker can forge arbitrary tokens as `admin`. Always **hard-code the allowed algorithm(s)** on the server side (`algorithms=["ES256"]`).
2. **Long-lived unrevocable access tokens**: issuing a 30-day JWT means clicking "Log out of all devices" does nothing. Pair a **short-lived access JWT** (5–15 minutes) with a **database-tracked refresh token** (rotated on use and revoked immediately on logout or compromise).

## 3. OAuth 2.0, OIDC, RBAC, and ABAC

### OAuth 2.0 vs. OpenID Connect (OIDC)

- **OAuth 2.0** is a **delegated authorization** protocol: it lets App X call your Google Calendar API with scoped permissions without ever seeing your Google password.
- **OpenID Connect (OIDC)** is a thin **authentication** layer built on top of OAuth 2.0: alongside the opaque OAuth Access Token (for calling APIs), the Authorization Server returns a signed **ID Token (JWT)** telling App X *who* logged in (`sub`, `email`).

Standard web and mobile apps use the **Authorization Code + PKCE** flow so tokens never pass through browser URLs:

```mermaid
sequenceDiagram
    participant U as User / Browser
    participant A as App Backend
    participant IDP as Auth Server (Google / Okta)
    U->>IDP: 1. Login + grant scopes (sends PKCE code_challenge)
    IDP-->>U: 2. Redirect back with short-lived authorization code
    U->>A: 3. Forward authorization code
    A->>IDP: 4. Back-channel POST: code + PKCE code_verifier
    IDP-->>A: 5. Access Token (+ optional Refresh Token / OIDC ID Token)
    A->>IDP: 6. API calls with Authorization: Bearer <access_token>
```

Because the code-to-token exchange happens **server-to-server** using the secret PKCE `code_verifier`, an attacker who intercepts the browser redirect code cannot redeem it.

### RBAC vs. ABAC

- **RBAC (Role-Based Access Control)**: assigns users to static roles (`viewer`, `editor`, `admin`) and binds permissions to roles. Simple to audit, but struggles with fine-grained rules ("can edit only documents in *their own* tenant during business hours").
- **ABAC (Attribute-Based Access Control)**: evaluates policies dynamically against attributes of the subject (`user.tenant_id`, `user.clearance`), resource (`order.owner_id`, `doc.region`), action, and environment.

In practice, backend services combine RBAC for coarse capabilities with explicit object-ownership checks (`WHERE id = $1 AND owner_id = $2`).

## 4. OWASP Backend Security Essentials

Six vulnerability classes account for the vast majority of backend compromises:

| Vulnerability | Concrete failure mode | Primary defense |
| --- | --- | --- |
| **SQL Injection (SQLi)** | Concatenating untrusted input into SQL (`f"SELECT * FROM users WHERE name='{q}'"` → `q = "' OR 1=1 --"`) turns data into executable SQL syntax | **Parameterized queries / prepared statements** (`WHERE name = $1`) so DB parses SQL structure and data strictly separately |
| **IDOR / BOLA** (Broken Object-Level AuthZ) | `GET /orders/999` checks authentication only, omitting whether the caller owns order `999` | Enforce ownership/permission predicate on **every** object read, update, and delete |
| **SSRF** (Server-Side Request Forgery) | Backend fetches a user-supplied URL (webhook, link preview) targeting `http://169.254.169.254/latest/meta-data/` (cloud IAM metadata) or internal `10.0.0.x` services | Allowlist schemes (`https`) and hosts; resolve DNS and **block private, loopback, and link-local IP ranges** (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`) before opening the socket (and on HTTP redirects!) |
| **XSS** (Cross-Site Scripting) | Untrusted HTML/JS rendered unescaped into a page executes attacker JavaScript in the victim's browser and exfiltrates tokens from `localStorage` | Context-aware output escaping, strict `Content-Security-Policy` (CSP) headers, and storing auth cookies **`HttpOnly`** (invisible to `document.cookie`) |
| **CSRF** (Cross-Site Request Forgery) | Malicious site tricks a victim's browser into auto-submitting a form to `bank.com/transfer`, and the browser automatically attaches `bank.com` cookies | `SameSite=Lax` or `SameSite=Strict` cookies plus a per-session anti-CSRF token verified on state-changing requests |
| **Leaked Secrets** | API keys, JWT signing keys, or DB passwords committed to git or dumped into logs | Inject short-lived credentials from a secret manager (Vault / KMS), enable CI secret scanning, and scrub `Authorization`/`Cookie` headers from logs |

Apply two structural principles across every service:

- **Least privilege**: grant each service identity only the exact tables, S3 prefixes, and RPC endpoints it requires—never wildcard admin permissions.
- **Zero trust**: never treat the internal VPC as safe; authenticate and encrypt internal service-to-service RPCs (via mTLS and scoped tokens) just as strictly as external traffic.

## Further Reading

- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/): Authentication, Session Management, SQL Injection Prevention, Authorization, and SSRF Prevention.
- RFC 7519 (JSON Web Token) and RFC 7636 (OAuth 2.0 PKCE).

## Q&A

<!-- id: ops-sec-authn-vs-authz -->
<details>
<summary>HTTP <code>401 Unauthorized</code> vs. <code>403 Forbidden</code>: which is authn vs. authz?</summary>

`401` means unauthenticated (who are you?); `403` means authenticated but denied permission (authz).
</details>

<!-- id: ops-sec-session-vs-jwt -->
<details>
<summary>Server-side session vs. stateless JWT: compare revocation and request cost.</summary>

Sessions revoke instantly in Redis but need a lookup; JWTs verify locally but resist revocation.
</details>

<!-- id: ops-sec-jwt-revocation p1 -->
<details>
<summary>How do JWT-based systems limit the blast radius of a stolen token?</summary>

Issue short-lived access tokens paired with revocable refresh tokens or a deny-list.
</details>

<!-- id: ops-sec-jwt-not-encrypted -->
<details>
<summary>Why must you never put secrets inside a standard JWT payload?</summary>

Standard JWTs are only Base64url-encoded and signed, not encrypted—anyone can decode the payload.
</details>

<!-- id: ops-sec-oauth-pkce -->
<details>
<summary>What problem does OAuth 2.0 solve?</summary>

Delegated authorization—granting scoped API access via short-lived tokens without sharing the user's password.
</details>

<!-- id: ops-sec-oauth-code-flow p1 -->
<details>
<summary>In OAuth 2.0 Authorization Code + PKCE, who exchanges the code for an access token?</summary>

The app's backend directly with the Authorization Server using the PKCE verifier.
</details>

<!-- id: ops-sec-oidc-vs-oauth p1 -->
<details>
<summary>OAuth 2.0 vs. OpenID Connect (OIDC): what does OIDC add on top of OAuth 2.0?</summary>

OAuth 2.0 delegates API authorization (access token); OIDC adds user authentication via a signed ID token.
</details>

<!-- id: ops-sec-rbac-vs-abac p1 -->
<details>
<summary>RBAC vs. ABAC authorization models?</summary>

RBAC checks static roles (`admin`/`editor`); ABAC evaluates dynamic subject, resource, and context attributes.
</details>

<!-- id: ops-sec-sqli -->
<details>
<summary>What is the primary defense against SQL injection?</summary>

Parameterized queries (prepared statements), separating SQL syntax from untrusted data values.
</details>

<!-- id: ops-sec-idor p1 -->
<details>
<summary><code>GET /orders/999</code> checks only for a valid JWT. What OWASP vulnerability is this?</summary>

IDOR / BOLA (Broken Object-Level Authorization)—missing check that the caller owns order 999.
</details>

<!-- id: ops-sec-ssrf -->
<details>
<summary>A backend fetches a user-supplied URL (<code>http://169.254.169.254</code>). What attack is this?</summary>

SSRF (Server-Side Request Forgery), letting attackers read cloud metadata or internal services.
</details>

<!-- id: ops-sec-ssrf-defense p1 -->
<details>
<summary>How do you block SSRF when a backend must fetch user-supplied URLs?</summary>

Allowlist schemes/hosts, resolve DNS first, and block private/link-local IP ranges before connecting.
</details>

<!-- id: des-case-url-ssrf p1 -->
<details>
<summary>What security attack must <code>POST /shorten</code> block on user-supplied target URLs?</summary>

SSRF—reject private and link-local IP targets so callers cannot probe internal endpoints.
</details>

<!-- id: ops-sec-csrf-httponly p1 -->
<details>
<summary>What does the <code>HttpOnly</code> cookie flag protect against?</summary>

XSS JavaScript stealing the auth cookie via `document.cookie`.
</details>

<!-- id: ops-sec-samesite-csrf -->
<details>
<summary>What do <code>SameSite=Lax/Strict</code> cookies plus an anti-CSRF token block?</summary>

CSRF—malicious sites tricking a victim's browser into sending authenticated state-changing requests.
</details>

<!-- id: ops-sec-xss-defense -->
<details>
<summary>Besides <code>HttpOnly</code> cookies, how do you prevent XSS script injection?</summary>

Context-aware output escaping and Content Security Policy (CSP) headers.
</details>

<!-- id: ops-sec-secrets-mgmt p1 -->
<details>
<summary>How should services receive DB passwords and API keys instead of committing them to git?</summary>

Short-lived credentials from Vault/KMS, CI secret scanning, and scrubbing auth headers from logs.
</details>

<!-- id: ops-sec-least-privilege p1 -->
<details>
<summary>What do least privilege and zero trust mean for internal backend services?</summary>

Grant minimal per-service permissions and authenticate/encrypt internal RPCs as if the network were untrusted.
</details>

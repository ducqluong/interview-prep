import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers (local to this module) */
const FM = 'font-family="var(--font-mono)"';

function T(x, y, s, o = {}) {
  const extra = (o.weight ? ` font-weight="${o.weight}"` : "") + (o.anchor ? ` text-anchor="${o.anchor}"` : "");
  return `<text x="${x}" y="${y}" ${FM} font-size="${o.size || 11}" fill="${o.fill || "var(--ink)"}"${extra}>${esc(s)}</text>`;
}

function R(x, y, w, h, fill, stroke, dash) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill || "var(--bone-elevated)"}" stroke="${stroke || "var(--ink)"}" stroke-width="1"${dash ? ' stroke-dasharray="4 3"' : ""}/>`;
}

function Ln(x1, y1, x2, y2, stroke, o = {}) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke || "var(--ink)"}" stroke-width="${o.w || 1.2}"${o.dash ? ' stroke-dasharray="4 3"' : ""}${o.marker ? ` marker-end="url(#${o.marker})"` : ""}/>`;
}

function frame(code, title, ctrls, sub, body, pred) {
  return `<div class="lab-plate">
    <div class="lab-header"><div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>${ctrls ? `<div class="lab-controls">${ctrls}</div>` : ""}</div>
    ${sub ? `<div class="lab-subbar">${sub}</div>` : ""}
    <div class="lab-body">${body}</div>${pred || ""}
  </div>`;
}

function group(attr, items, cur) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${esc(v)}" class="${String(cur) === String(v) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function toggle(attr, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr} ${on ? "checked" : ""}>${label}</label>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predictBar(state, p) {
  const ok = state.pred === p.answer;
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${p.prompt}</div>
      <div class="detent-group">${p.choices
        .map(([v, label]) => `<button type="button" data-pred="${v}" class="${state.pred === v ? (v === p.answer ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`)
        .join("")}</div>
    </div>
    ${state.pred ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${p.why}</div>` : ""}
  </div>`;
}

function onClick(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(b.dataset[attr])));
}

function onToggle(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("change", (e) => fn(e.target.checked)));
}

/* Minimal SHA-256 and HMAC-SHA256 over ASCII strings, for the real tags in Plate 09.05A. */
const SHA_K = [];
const SHA_H0 = [];
(function initSha() {
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  let n = 2;
  while (SHA_K.length < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
    if (prime) {
      if (SHA_H0.length < 8) SHA_H0.push(frac(Math.pow(n, 1 / 2)));
      SHA_K.push(frac(Math.pow(n, 1 / 3)));
    }
    n++;
  }
})();

function sha256Bytes(bytes) {
  const msg = bytes.slice();
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  for (let i = 7; i >= 0; i--) msg.push(i > 3 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const h = SHA_H0.slice();
  const w = new Array(64);
  const rot = (x, k) => (x >>> k) | (x << (32 - k));
  for (let off = 0; off < msg.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (msg[off + 4 * i] << 24) | (msg[off + 4 * i + 1] << 16) | (msg[off + 4 * i + 2] << 8) | msg[off + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i] + v) | 0));
  }
  const out = [];
  h.forEach((v) => out.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff));
  return out;
}

const asciiBytes = (s) => Array.from(s, (c) => c.charCodeAt(0) & 0xff);
const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = (s) => hex(sha256Bytes(asciiBytes(s)));

function hmacHex(key, msg) {
  let k = asciiBytes(key);
  if (k.length > 64) k = sha256Bytes(k);
  while (k.length < 64) k.push(0);
  const inner = sha256Bytes(k.map((b) => b ^ 0x36).concat(asciiBytes(msg)));
  return hex(sha256Bytes(k.map((b) => b ^ 0x5c).concat(inner)));
}

/* =========================================================================
   Plate 09.05A — Plain hash vs. HMAC against an active attacker
   ========================================================================= */
const HMAC_KEY = "k-shared-secret";
const MSG_OK = "amount=10";
const MSG_BAD = "amount=10000";
const HMAC_STEPS = ["1. Sender tags", "2. Attacker edits", "3. Attacker re-tags", "4. Receiver checks"];

registerWidget("ops-03-01-hmac", (root) => {
  const state = { mode: "sha", step: 0, pred: null };

  function render() {
    const mac = state.mode === "hmac";
    const tag = (m) => (mac ? hmacHex(HMAC_KEY, m) : sha256Hex(m));
    const short = (h) => h.slice(0, 12) + "…";
    const st = state.step;
    const sentTag = tag(MSG_OK);
    const wireBody = st >= 1 ? MSG_BAD : MSG_OK;
    const wireTag = st >= 2 && !mac ? tag(MSG_BAD) : sentTag;
    const expect = tag(MSG_BAD);
    const match = wireTag === expect;
    const fn = mac ? "HMAC(k, body)" : "SHA-256(body)";

    let svg = `<svg viewBox="0 0 680 190" role="img" aria-label="Sender, on-path attacker, and receiver with message tags">
      <defs>
        <marker id="ops-03-01-hmac-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
        </marker>
      </defs>`;
    const box = (x, title, lines, tone) => {
      const stroke = tone === "bad" ? "var(--rubric)" : tone === "ok" ? "var(--ok)" : "var(--ink)";
      const fill = tone === "bad" ? "var(--rubric-soft)" : tone === "ok" ? "var(--ok-soft)" : "var(--bone-elevated)";
      let s = R(x, 24, 190, 142, fill, stroke);
      s += T(x + 10, 44, title, { size: 10, fill: "var(--slate)", weight: 600 });
      lines.forEach(([txt, color, w], i) => (s += T(x + 10, 70 + i * 24, txt, { fill: color || "var(--ink)", weight: w || 400 })));
      return s;
    };
    svg += box(20, mac ? "SENDER · knows k" : "SENDER", [[`body: ${MSG_OK}`], [`tag: ${short(sentTag)}`], [fn, "var(--slate)"]], "");
    svg += Ln(210, 95, 243, 95, "var(--ink)", { marker: "ops-03-01-hmac-arr" });
    if (st >= 1) {
      const lines = [[`body: ${wireBody}`, "var(--rubric)", 600], [`tag: ${short(wireTag)}`, st >= 2 && !mac ? "var(--rubric)" : "var(--ink)", st >= 2 && !mac ? 600 : 400]];
      if (st >= 2) lines.push([mac ? "no k: cannot re-tag" : "recomputed SHA-256", mac ? "var(--ok)" : "var(--rubric)", 600]);
      svg += box(245, "ON-PATH ATTACKER", lines, "bad");
    } else {
      svg += box(245, "ON THE WIRE", [[`body: ${MSG_OK}`], [`tag: ${short(sentTag)}`]], "");
    }
    svg += Ln(435, 95, 468, 95, "var(--ink)", { marker: "ops-03-01-hmac-arr" });
    if (st >= 3) {
      svg += box(470, mac ? "RECEIVER · knows k" : "RECEIVER", [[`got: ${short(wireTag)}`], [`want: ${short(expect)}`], [match ? "MATCH: accepts 10000" : "MISMATCH: rejects", match ? "var(--rubric)" : "var(--ok)", 600]], match ? "bad" : "ok");
    } else {
      svg += box(470, "RECEIVER", [["waiting", "var(--slate)"]], "");
    }
    svg += `</svg>`;

    const NOTES = [
      [mac ? "The sender mixes the shared secret <code>k</code> into the tag: HMAC-SHA256(k, body)." : "The sender attaches SHA-256 of the body. Anyone can compute that function; it needs no key.", ""],
      ["The attacker changes <code>amount=10</code> to <code>amount=10000</code>. The old tag no longer fits the new body.", "is-warn"],
      [mac ? "Without <code>k</code> the attacker cannot compute HMAC(k, amount=10000). It can only forward the old tag or guess." : "The attacker simply recomputes SHA-256(amount=10000) and swaps the tag. A plain hash only catches accidental bit flips.", mac ? "is-ok" : "is-bad"],
      [match ? "The receiver recomputes SHA-256 over what arrived, gets the attacker's tag, and accepts the forged amount." : "The receiver recomputes HMAC(k, amount=10000); it differs from the tag that arrived, so the message is rejected.", match ? "is-bad" : "is-ok"],
    ];
    const [note, cls] = NOTES[st];

    const body = `
      <div class="active-code-strip"><span class="step-badge">${mac ? "HMAC-SHA256" : "SHA-256"}</span><span>tag(${esc(wireBody)}) = ${esc(tag(wireBody).slice(0, 32))}…</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.05A</span>',
      "Tampering With a Hashed vs. an HMAC'd Message",
      group("mode", [["sha", "SHA-256(body)"], ["hmac", "HMAC-SHA256(k, body)"]], state.mode),
      group("step", HMAC_STEPS.map((l, i) => [i, l]), st),
      body,
      predictBar(state, {
        prompt: "A webhook body carries a plain <code>SHA-256(body)</code> tag. An attacker changes <code>amount=10</code> to <code>amount=10000</code>. Does the receiver catch it?",
        choices: [["yes", "Yes: the hash changes"], ["no", "No: attacker re-hashes"]],
        answer: "no",
        why: "SHA-256 needs no secret, so the attacker recomputes it over the forged body. Only a keyed MAC stops an active attacker.",
      })
    );

    onClick(root, "mode", (v) => { state.mode = v; render(); });
    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.mode = "sha"; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.05B — Certificate checks: hostname, validity, chain to a trusted root
   ========================================================================= */
const CERT_SCEN = {
  valid: { label: "Valid", root: ["Root CA", "in trust store"], inter: ["Intermediate CA", "signed by Root CA"], leaf: ["SAN: api.visa.com", "Visa key · expires in 60 d"], checks: [true, true, true], bad: null,
    note: ["All three checks pass. The client now trusts that the public key in the leaf belongs to <code>api.visa.com</code>.", "is-ok"] },
  host: { label: "Other domain", root: ["Root CA", "in trust store"], inter: ["Intermediate CA", "signed by Root CA"], leaf: ["SAN: api.v1sa.com", "attacker key · valid dates"], checks: [false, true, true], bad: "leaf",
    note: ["The attacker owns <code>api.v1sa.com</code> and got a genuine certificate for it. The chain and dates are real, so only the hostname check stops it: the SAN does not match <code>api.visa.com</code>.", "is-bad"] },
  expired: { label: "Expired", root: ["Root CA", "in trust store"], inter: ["Intermediate CA", "signed by Root CA"], leaf: ["SAN: api.visa.com", "Visa key · expired 12 d ago"], checks: [true, false, true], bad: "leaf",
    note: ["The certificate is genuine but outside its validity window, so the client refuses it.", "is-bad"] },
  tampered: { label: "Swapped key", root: ["Root CA", "in trust store"], inter: ["Intermediate CA", "signature over original bytes"], leaf: ["SAN: api.visa.com", "attacker key swapped in"], checks: [true, true, false], bad: "link",
    note: ["The attacker replaced the public key inside Visa's real leaf. The intermediate's signature covered the original bytes, so it no longer verifies.", "is-bad"] },
  selfsigned: { label: "Attacker's own CA", root: ["Evil Root CA", "NOT in trust store"], inter: ["(no intermediate)", "signed by Evil Root"], leaf: ["SAN: api.visa.com", "attacker key · valid dates"], checks: [true, true, false], bad: "root",
    note: ["The attacker can sign any name with its own CA, but that root is not in the OS or browser trust store, so the chain ends nowhere trusted.", "is-bad"] },
};
const CERT_CHECKS = ["1  hostname matches SAN", "2  inside validity window", "3  chain to a trusted root"];

registerWidget("ops-03-01-certchain", (root) => {
  const state = { scen: "valid", pred: null };

  function render() {
    const c = CERT_SCEN[state.scen];
    const ok = c.checks.every(Boolean);
    let svg = `<svg viewBox="0 0 680 250" role="img" aria-label="Certificate chain and the client's three checks">
      <defs>
        <marker id="ops-03-01-certchain-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
        </marker>
        <marker id="ops-03-01-certchain-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
        </marker>
      </defs>`;
    const cert = (y, [a, b], hot, dashed) => {
      let s = R(20, y, 330, 56, hot ? "var(--rubric-soft)" : "var(--bone-elevated)", hot ? "var(--rubric)" : "var(--ink)", dashed);
      s += T(34, y + 22, a, { weight: 600, fill: dashed ? "var(--slate)" : "var(--ink)" });
      s += T(34, y + 42, b, { size: 10.5, fill: hot ? "var(--rubric)" : "var(--ink-2)" });
      return s;
    };
    svg += cert(16, c.root, c.bad === "root", false);
    svg += cert(98, c.inter, false, state.scen === "selfsigned");
    svg += cert(180, c.leaf, c.bad === "leaf" || c.bad === "link", false);
    [[72, 96], [154, 178]].forEach(([y1, y2], i) => {
      const bad = c.bad === "link" && i === 1;
      svg += Ln(185, y1, 185, y2 - 2, bad ? "var(--rubric)" : "var(--ink)", { marker: bad ? "ops-03-01-certchain-bad" : "ops-03-01-certchain-arr", dash: bad });
      svg += T(195, (y1 + y2) / 2 + 4, bad ? "signature fails" : "signs", { size: 10, fill: bad ? "var(--rubric)" : "var(--slate)", weight: bad ? 600 : 400 });
    });
    svg += R(380, 16, 280, 220, "var(--bone)", "var(--rule-strong)");
    svg += T(394, 38, "client asked for api.visa.com", { size: 10.5, fill: "var(--slate)" });
    CERT_CHECKS.forEach((label, i) => {
      const pass = c.checks[i];
      const y = 74 + i * 38;
      svg += T(394, y, pass ? "✓" : "✗", { size: 13, weight: 600, fill: pass ? "var(--ok)" : "var(--rubric)" });
      svg += T(414, y, label, { fill: pass ? "var(--ink)" : "var(--rubric)", weight: pass ? 400 : 600 });
    });
    svg += R(394, 180, 252, 40, ok ? "var(--ok-soft)" : "var(--rubric-soft)", ok ? "var(--ok)" : "var(--rubric)");
    svg += T(520, 205, ok ? "TRUSTED: handshake continues" : "REJECTED: handshake aborts", { weight: 600, fill: ok ? "var(--ok)" : "var(--rubric)", anchor: "middle" });
    svg += `</svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${c.note[1]}">${c.note[0]}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.05B</span>',
      "Three Certificate Checks Against Impersonation",
      group("scen", Object.entries(CERT_SCEN).map(([k, v]) => [k, v.label]), state.scen),
      "",
      body,
      predictBar(state, {
        prompt: "An attacker holds a real CA-issued certificate for <code>api.v1sa.com</code> and intercepts a connection to <code>api.visa.com</code>. Which check fails?",
        choices: [["chain", "Signature chain"], ["host", "Hostname (SAN)"], ["dates", "Validity window"]],
        answer: "host",
        why: "A real CA signed it and it is in date, so the chain and validity checks pass. The SAN names a different host than the one the client asked for.",
      })
    );

    onClick(root, "scen", (v) => { state.scen = v; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.scen = "host"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.05C — TLS 1.3 1-RTT handshake, with and without mTLS
   ========================================================================= */
function tlsMessages(mtls) {
  const m = [{ f: 0, dir: 1, l: "ClientHello + key_share (X25519)", enc: false }];
  m.push({ f: 1, dir: -1, l: "ServerHello + key_share", enc: false });
  if (mtls) m.push({ f: 1, dir: -1, l: "{CertificateRequest}", enc: true });
  m.push({ f: 1, dir: -1, l: "{Certificate} server", enc: true });
  m.push({ f: 1, dir: -1, l: "{CertificateVerify} server", enc: true });
  m.push({ f: 1, dir: -1, l: "{Finished}", enc: true });
  if (mtls) {
    m.push({ f: 2, dir: 1, l: "{Certificate} client", enc: true });
    m.push({ f: 2, dir: 1, l: "{CertificateVerify} client", enc: true });
  }
  m.push({ f: 2, dir: 1, l: "{Finished}", enc: true });
  m.push({ f: 2, dir: 1, l: "{GET /orders} first request", enc: true });
  return m;
}

const TLS_NOTES = {
  plain: [
    "ClientHello is plaintext. It already carries the client's ephemeral X25519 key share, so the server can derive keys from this one message.",
    "ServerHello adds the server's key share; both sides now hold the same ECDHE secret. Everything after it is encrypted: the certificate, CertificateVerify (a signature over the handshake transcript with the server's private key), and Finished.",
    "The client verifies the chain and CertificateVerify, sends Finished, and pipelines its first request in the same flight: 1 RTT. Only the server proved its identity.",
  ],
  mtls: [
    "ClientHello is plaintext and carries the client's ephemeral X25519 key share. mTLS changes nothing yet.",
    "The server's flight adds CertificateRequest: it asks the client to prove its own identity, under the same handshake encryption.",
    "The client sends its own certificate, signed by the internal CA, and a CertificateVerify made with its private key. The server verifies both before processing a single RPC byte.",
  ],
};

registerWidget("ops-03-01-tls13", (root) => {
  const state = { step: 0, mtls: false, pred: null };

  function render() {
    const msgs = tlsMessages(state.mtls);
    const cx = 120;
    const sx = 560;
    const h = 70 + msgs.length * 24 + 10;
    let svg = `<svg viewBox="0 0 680 ${h}" role="img" aria-label="TLS 1.3 handshake message sequence">
      <defs>
        <marker id="ops-03-01-tls13-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
        </marker>
        <marker id="ops-03-01-tls13-cur" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
        </marker>
      </defs>`;
    svg += R(cx - 60, 12, 120, 28, "var(--bone-recessed)", "var(--ink)");
    svg += T(cx, 31, "Client", { anchor: "middle", weight: 600 });
    svg += R(sx - 60, 12, 120, 28, "var(--bone-recessed)", "var(--ink)");
    svg += T(sx, 31, "Server", { anchor: "middle", weight: 600 });
    svg += Ln(cx, 40, cx, h - 6, "var(--rule-strong)", { w: 1 });
    svg += Ln(sx, 40, sx, h - 6, "var(--rule-strong)", { w: 1 });
    let lastF = -1;
    msgs.forEach((m, i) => {
      if (m.f > state.step) return;
      const y = 70 + i * 24;
      const cur = m.f === state.step;
      const color = cur ? "var(--rubric)" : "var(--ink-2)";
      const [x1, x2] = m.dir > 0 ? [cx, sx - 3] : [sx, cx + 3];
      svg += Ln(x1, y, x2, y, color, { w: cur ? 1.6 : 1.1, marker: cur ? "ops-03-01-tls13-cur" : "ops-03-01-tls13-arr" });
      svg += T(340, y - 5, m.l, { size: 10.5, anchor: "middle", fill: m.enc ? (cur ? "var(--rubric)" : "var(--ok)") : color, weight: cur ? 600 : 400 });
      if (m.f !== lastF) {
        svg += T(20, y + 4, `F${m.f + 1}`, { size: 10.5, weight: 600, fill: cur ? "var(--rubric)" : "var(--slate)" });
        lastF = m.f;
      }
    });
    svg += `</svg>`;

    const st = state.step;
    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Shared ECDHE secret", st >= 1 ? "both sides" : "client half only", st >= 1 ? "is-ok" : ""],
        ["Server authenticated", st >= 2 ? "yes" : "not yet", st >= 2 ? "is-ok" : ""],
        ["Client authenticated", state.mtls ? (st >= 2 ? "yes (mTLS)" : "not yet") : "no (plain TLS)", state.mtls && st >= 2 ? "is-ok" : ""],
        ["Request sent after", st >= 2 ? "1 RTT" : "—"],
      ])}
      <div class="plate-note">${TLS_NOTES[state.mtls ? "mtls" : "plain"][st]}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.05C</span>',
      "TLS 1.3 Handshake, One Flight at a Time",
      group("step", [[0, "Flight 1"], [1, "Flight 2"], [2, "Flight 3"]], st),
      toggle("mtls", state.mtls, "mTLS: server requests a client certificate"),
      body,
      predictBar(state, {
        prompt: "Which message proves the server holds the private key for the certificate it sent?",
        choices: [["cert", "Certificate"], ["cv", "CertificateVerify"], ["fin", "Finished"]],
        answer: "cv",
        why: "A certificate is public, so anyone can replay it. CertificateVerify is a signature over the handshake transcript made with the matching private key, which only its holder can produce.",
      })
    );

    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onToggle(root, "mtls", (on) => { state.mtls = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.step = 1; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.06A — AuthN vs. AuthZ on GET /orders/999 (IDOR)
   ========================================================================= */
const ORDER_OWNER = 17;
const CALLERS = [
  ["none", "No token"],
  ["17", "User 17 (owner)"],
  ["42", "User 42"],
];

registerWidget("ops-03-02-idor", (root) => {
  const state = { caller: "42", owner: false, pred: null };

  function render() {
    const authed = state.caller !== "none";
    const uid = authed ? Number(state.caller) : null;
    const allowed = !state.owner || uid === ORDER_OWNER;
    let status;
    if (!authed) status = ["401 Unauthorized", "no identity", "ok"];
    else if (!allowed) status = ["403 Forbidden", "not your order", "ok"];
    else if (uid === ORDER_OWNER) status = ["200 OK", "user 17's own order", "ok"];
    else status = ["200 OK", "17's order: LEAK", "bad"];

    let svg = `<svg viewBox="0 0 680 140" role="img" aria-label="Request passing the authentication and authorization gates">
      <defs>
        <marker id="ops-03-02-idor-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
        </marker>
      </defs>`;
    const box = (x, title, l1, l2, tone, dashed) => {
      const stroke = tone === "bad" ? "var(--rubric)" : tone === "ok" ? "var(--ok)" : tone === "dim" ? "var(--rule)" : "var(--ink)";
      const fill = tone === "bad" ? "var(--rubric-soft)" : tone === "ok" ? "var(--ok-soft)" : tone === "dim" ? "var(--bone)" : "var(--bone-elevated)";
      let s = R(x, 30, 140, 80, fill, stroke, dashed);
      s += T(x + 10, 50, title, { size: 10, fill: "var(--slate)", weight: 600 });
      s += T(x + 10, 74, l1, { weight: 600, fill: tone === "dim" ? "var(--slate)" : "var(--ink)" });
      s += T(x + 10, 94, l2, { size: 10.5, fill: tone === "bad" ? "var(--rubric)" : "var(--ink-2)" });
      return s;
    };
    svg += box(20, "REQUEST", "GET /orders/999", authed ? `JWT sub=${uid}` : "no Authorization", "");
    svg += box(188, "AUTHN", "require_valid_jwt", authed ? `pass: user ${uid}` : "fail", authed ? "ok" : "bad");
    const zTone = !authed ? "dim" : !state.owner ? "bad" : allowed ? "ok" : "bad";
    const zL2 = !authed ? "never reached" : !state.owner ? "missing" : allowed ? "owner 17 = 17" : `owner 17 ≠ ${uid}`;
    svg += box(356, "AUTHZ", "owner check", zL2, zTone, !state.owner || !authed);
    svg += box(524, "RESPONSE", status[0], status[1], status[2]);
    [[160, 188], [328, 356], [496, 524]].forEach(([a, b]) => (svg += Ln(a, 70, b - 2, 70, "var(--ink)", { marker: "ops-03-02-idor-arr" })));
    svg += `</svg>`;

    const sql = state.owner
      ? `SELECT * FROM orders WHERE id = 999 AND owner_id = ${authed ? uid : "?"}`
      : "SELECT * FROM orders WHERE id = 999";
    let note;
    let cls;
    if (!authed) [note, cls] = ["No valid credentials, so authentication fails first: <code>401 Unauthorized</code> means \"who are you?\"", "is-ok"];
    else if (status[2] === "bad") [note, cls] = ["<code>require_valid_jwt</code> proved the caller is user 42, and that is all it proved. The query filters by <code>id</code> alone, so user 42 reads user 17's order: IDOR / BOLA.", "is-bad"];
    else if (!allowed) [note, cls] = ["The ownership predicate turns the same request into <code>403 Forbidden</code>: authenticated, but not permitted on object 999.", "is-ok"];
    else [note, cls] = ["The owner passes both gates. The ownership check must run on every read, update and delete, not only here.", "is-ok"];

    const body = `
      <div class="active-code-strip"><span class="step-badge">SQL</span><span>${esc(sql)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.06A</span>',
      "Who Are You vs. May You: GET /orders/999",
      group("caller", CALLERS, state.caller),
      toggle("owner", state.owner, "ownership predicate: AND owner_id = user"),
      body,
      predictBar(state, {
        prompt: "User 42 sends a valid JWT and <code>GET /orders/999</code>, which belongs to user 17. The handler is as written in the lesson. Response?",
        choices: [["401", "401"], ["403", "403"], ["200", "200, user 17's order"]],
        answer: "200",
        why: "<code>require_valid_jwt</code> checks who is calling, and the query checks only the id. Nothing compares order 999's owner with user 42.",
      })
    );

    onClick(root, "caller", (v) => { state.caller = v; render(); });
    onToggle(root, "owner", (on) => { state.owner = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.caller = "42"; state.owner = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.06B — JWT verification: trusting the alg header
   ========================================================================= */
const b64url = (s) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const JWT_TOKENS = {
  legit: { label: "Legit RS256", header: '{"alg":"RS256","typ":"JWT"}', payload: '{"sub":"42","role":"user"}', sig: "RSA signature, 256 B" },
  none: { label: "alg: none", header: '{"alg":"none","typ":"JWT"}', payload: '{"sub":"42","role":"admin"}', sig: "(empty)" },
  hs: { label: "HS256 keyed by public key", header: '{"alg":"HS256","typ":"JWT"}', payload: '{"sub":"42","role":"admin"}', sig: "HMAC(public key, h.p)" },
};

function jwtVerdict(tok, mode) {
  if (mode === "pinned") {
    if (tok === "legit") return { steps: ["allowed: RS256 only", "key: RSA public key", "RSA signature verifies"], ok: true, forged: false };
    return { steps: ["allowed: RS256 only", `header alg ${tok === "none" ? "none" : "HS256"} not allowed`, "rejected before any check"], ok: false, forged: false };
  }
  if (tok === "legit") return { steps: ["alg from header: RS256", "key: RSA public key", "RSA signature verifies"], ok: true, forged: false };
  if (tok === "none") return { steps: ["alg from header: none", "no key, no signature", "signature check skipped"], ok: true, forged: true };
  return { steps: ["alg from header: HS256", "HMAC secret = public key bytes", "attacker's HMAC matches"], ok: true, forged: true };
}

registerWidget("ops-03-02-jwt", (root) => {
  const state = { tok: "legit", mode: "trust", pred: null };

  function render() {
    const t = JWT_TOKENS[state.tok];
    const v = jwtVerdict(state.tok, state.mode);
    let svg = `<svg viewBox="0 0 680 236" role="img" aria-label="JWT segments and the verifier's decision">`;
    const seg = (x, title, decoded, enc, hot) => {
      let s = R(x, 20, 200, 74, hot ? "var(--rubric-soft)" : "var(--bone-elevated)", hot ? "var(--rubric)" : "var(--ink)");
      s += T(x + 10, 38, title, { size: 10, fill: "var(--slate)", weight: 600 });
      s += T(x + 10, 60, decoded, { size: 10, weight: 600 });
      s += T(x + 10, 80, enc, { size: 10, fill: "var(--slate)" });
      return s;
    };
    svg += seg(20, "HEADER", t.header, b64url(t.header).slice(0, 26) + "…", state.tok !== "legit");
    svg += seg(240, "PAYLOAD", t.payload, b64url(t.payload).slice(0, 26) + "…", t.payload.includes("admin"));
    svg += seg(460, "SIGNATURE", t.sig, state.tok === "none" ? "zero bytes" : "base64url bytes", state.tok !== "legit");
    svg += T(230, 62, ".", { size: 16, weight: 600, anchor: "middle" });
    svg += T(450, 62, ".", { size: 16, weight: 600, anchor: "middle" });
    svg += R(20, 112, 420, 108, "var(--bone)", "var(--rule-strong)");
    svg += T(32, 132, state.mode === "pinned" ? 'VERIFIER: algorithms=["RS256"]' : "VERIFIER: trusts header alg", { size: 10, fill: "var(--slate)", weight: 600 });
    v.steps.forEach((s, i) => (svg += T(32, 156 + i * 22, `${i + 1}. ${s}`, { fill: i === 2 && v.forged ? "var(--rubric)" : "var(--ink)" })));
    const tone = v.forged ? "bad" : v.ok ? "ok" : "ok";
    const res = v.forged ? "ACCEPTED as admin" : v.ok ? "ACCEPTED as user 42" : "REJECTED";
    svg += R(460, 112, 200, 108, tone === "bad" ? "var(--rubric-soft)" : "var(--ok-soft)", tone === "bad" ? "var(--rubric)" : "var(--ok)");
    svg += T(560, 160, res, { weight: 600, anchor: "middle", fill: tone === "bad" ? "var(--rubric)" : "var(--ok)" });
    svg += T(560, 182, v.forged ? "forged token works" : v.ok ? "genuine token" : "forgery blocked", { size: 10.5, anchor: "middle", fill: "var(--ink-2)" });
    svg += `</svg>`;

    let note;
    let cls;
    if (state.tok === "legit") [note, cls] = ["The genuine token verifies either way. Note that the payload is only Base64url: anyone can decode it, so it must never hold secrets or PII.", "is-ok"];
    else if (state.mode === "pinned") [note, cls] = ["The server decides the algorithm, not the token. Anything other than RS256 is rejected before a key is chosen.", "is-ok"];
    else if (state.tok === "none") [note, cls] = ["The library honors <code>\"alg\":\"none\"</code> and skips the signature entirely. The attacker wrote <code>role: admin</code> and it is accepted.", "is-bad"];
    else [note, cls] = ["The library uses the key it holds, the RSA public key, as an HMAC secret. That key is public, so the attacker computed the same HMAC over its forged admin payload.", "is-bad"];

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.06B</span>',
      "JWT Forgery When the Token Picks Its Algorithm",
      group("tok", Object.entries(JWT_TOKENS).map(([k, x]) => [k, x.label]), state.tok),
      group("vmode", [["trust", "Trust header alg"], ["pinned", 'algorithms=["RS256"]']], state.mode),
      body,
      predictBar(state, {
        prompt: "The verifier trusts the header. An attacker sends <code>\"alg\":\"HS256\"</code>, <code>role: admin</code>, and an HMAC keyed with the server's public RSA key. Result?",
        choices: [["type", "Rejected: wrong key type"], ["admin", "Accepted as admin"], ["sig", "Rejected: bad signature"]],
        answer: "admin",
        why: "The library feeds the public key bytes in as the HMAC secret. The attacker knows that key, so the tag matches. Hard-code the allowed algorithms on the server.",
      })
    );

    onClick(root, "tok", (x) => { state.tok = x; render(); });
    onClick(root, "vmode", (x) => { state.mode = x; render(); });
    onClick(root, "pred", (x) => { state.pred = x; state.tok = "hs"; state.mode = "trust"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.06C — OAuth 2.0 Authorization Code + PKCE, with a stolen code
   ========================================================================= */
const PKCE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const PKCE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const LANE = { B: 70, X: 205, A: 340, I: 600 };

function pkceMessages(attacker) {
  const m = [
    { s: 1, from: "B", to: "I", l: "login + code_challenge" },
    { s: 2, from: "I", to: "B", l: "302 redirect ?code=SplxlOBe…" },
    { s: 3, from: "B", to: "A", l: "code=SplxlOBe…" },
  ];
  if (attacker) m.push({ s: 3, from: "B", to: "X", l: "copies code", bad: true });
  m.push({ s: 4, from: "A", to: "I", l: "code + code_verifier" });
  if (attacker) {
    m.push({ s: 4, from: "X", to: "I", l: "code, no verifier", bad: true });
    m.push({ s: 4, from: "I", to: "X", l: "400 invalid_grant", bad: true });
  }
  m.push({ s: 5, from: "I", to: "A", l: "access_token + ID token" });
  m.push({ s: 6, from: "A", to: "I", l: "Authorization: Bearer token" });
  return m;
}

const PKCE_NOTES = [
  "The backend generated a random <code>code_verifier</code> and kept it. Only its hash travels through the browser: <code>code_challenge</code> = BASE64URL(SHA-256(verifier)).",
  "The auth server stores the challenge with a short-lived, one-time authorization code and redirects the browser back with the code in the URL.",
  "The browser forwards the code to the app backend.",
  "Back channel: the backend posts the code with its <code>code_verifier</code>. The auth server hashes the verifier and compares it to the stored challenge: match.",
  "Tokens come back server-to-server and never appear in a browser URL.",
  "The backend calls the API with the access token as a Bearer header.",
];

registerWidget("ops-03-02-pkce", (root) => {
  const state = { step: 1, attacker: false };

  function render() {
    const msgs = pkceMessages(state.attacker);
    const h = 64 + msgs.length * 26 + 8;
    let svg = `<svg viewBox="0 0 680 ${h}" role="img" aria-label="Authorization code with PKCE message sequence">
      <defs>
        <marker id="ops-03-02-pkce-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
        </marker>
        <marker id="ops-03-02-pkce-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
        </marker>
      </defs>`;
    const lanes = [["B", "Browser"], ["A", "App backend"], ["I", "Auth server"]];
    if (state.attacker) lanes.splice(1, 0, ["X", "Attacker"]);
    lanes.forEach(([k, name]) => {
      const x = LANE[k];
      const bad = k === "X";
      svg += R(x - 56, 10, 112, 28, bad ? "var(--rubric-soft)" : "var(--bone-recessed)", bad ? "var(--rubric)" : "var(--ink)");
      svg += T(x, 29, name, { anchor: "middle", weight: 600, size: 10.5, fill: bad ? "var(--rubric)" : "var(--ink)" });
      svg += Ln(x, 38, x, h - 4, bad ? "var(--rubric)" : "var(--rule-strong)", { w: 1, dash: bad });
    });
    msgs.forEach((m, i) => {
      if (m.s > state.step) return;
      const y = 64 + i * 26;
      const x1 = LANE[m.from];
      const x2 = LANE[m.to];
      const dir = x2 > x1 ? -3 : 3;
      const cur = m.s === state.step;
      const color = m.bad ? "var(--rubric)" : cur ? "var(--ink)" : "var(--ink-2)";
      svg += Ln(x1, y, x2 + dir, y, color, { w: cur ? 1.6 : 1.1, dash: m.bad, marker: m.bad ? "ops-03-02-pkce-bad" : "ops-03-02-pkce-arr" });
      // Labels hug the auth-server end (or the sender) so no lifeline runs through them.
      const lx = m.to === "I" || m.from === "I" ? LANE.I - 16 : x1 + 16;
      svg += T(lx, y - 5, m.l, { size: 10, anchor: lx > x1 && m.from !== "I" && m.to !== "I" ? "start" : "end", fill: color, weight: cur ? 600 : 400 });
      if (!m.bad || m.from === "B") svg += T(14, y + 4, String(m.s), { size: 10, fill: "var(--slate)", weight: 600 });
    });
    svg += `</svg>`;

    let note = PKCE_NOTES[state.step - 1];
    let cls = "";
    if (state.attacker && state.step === 3) {
      note = "The attacker copies the code from the redirect. It now holds the code, but not the verifier, which never left the backend.";
      cls = "is-warn";
    }
    if (state.attacker && state.step === 4) {
      note = "The attacker races to redeem the code without a verifier. With no verifier to hash, nothing can match the stored challenge, so the auth server returns <code>invalid_grant</code>. The backend's own exchange succeeds.";
      cls = "is-ok";
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["code_verifier (backend only)", PKCE_VERIFIER.slice(0, 18) + "…"],
        ["code_challenge (via browser)", PKCE_CHALLENGE.slice(0, 18) + "…"],
        ["Auth-server check", state.step >= 4 ? "SHA-256(verifier) = challenge" : "pending", state.step >= 4 ? "is-ok" : ""],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.06C</span>',
      "Authorization Code + PKCE: Why a Stolen Code Is Useless",
      group("step", [1, 2, 3, 4, 5, 6].map((n) => [n, `Step ${n}`]), state.step),
      toggle("attacker", state.attacker, "attacker intercepts the redirect code"),
      body
    );

    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onToggle(root, "attacker", (on) => { state.attacker = on; render(); });
  }

  render();
});

import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and frame helpers for this module */
function tx(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.bold ? ' font-weight="600"' : ""} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}
function box(x, y, w, h, o = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${o.sw || 1}"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>`;
}
function ln(x1, y1, x2, y2, o = {}) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || "var(--ink-2)"}" stroke-width="${o.sw || 1.3}"${o.dash ? ' stroke-dasharray="5 3"' : ""}${o.marker ? ` marker-end="url(#${o.marker})"` : ""}/>`;
}
function detents(items, active, attr) {
  return `<div class="detent-group">${items
    .map(
      (it) =>
        `<button type="button" data-${attr}="${it.id}" class="${String(active) === String(it.id) ? "is-active" : ""}"${it.disabled ? " disabled" : ""}>${esc(it.label)}</button>`
    )
    .join("")}</div>`;
}
function toggle(attr, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr} ${on ? "checked" : ""}>${label}</label>`;
}
function shell(code, title, head, sub, body, predict) {
  return `<div class="lab-plate">
    <div class="lab-header"><div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>${head}</div>
    ${sub ? `<div class="lab-subbar">${sub}</div>` : ""}
    <div class="lab-body">${body}</div>
    ${predict || ""}
  </div>`;
}
function predictBar(picked, prompt, choices, correct, why) {
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map(
          ([id, label]) =>
            `<button type="button" data-pred="${id}" class="${picked === id ? (id === correct ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`
        )
        .join("")}</div>
    </div>
    ${picked ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${picked === correct ? "Correct. " : "Not quite. "}</strong>${why}</div>` : ""}
  </div>`;
}
function readout(k, v, cls = "") {
  return `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls}">${esc(v)}</div></div>`;
}
function onClick(root, sel, fn) {
  root.querySelectorAll(sel).forEach((el) => el.addEventListener("click", () => fn(el)));
}
function onChange(root, sel, fn) {
  root.querySelectorAll(sel).forEach((el) => el.addEventListener("change", (e) => fn(e.target.checked)));
}
function fmt(n) {
  return Number(n).toLocaleString("en-US");
}


/* =========================================================================
   Plate 05.05A — Accept queue: min(backlog, somaxconn) and dropped SYNs
   ========================================================================= */
const BL_STEPS = [
  { t: "0 s", syn: "drop", code: "client: connect() sends SYN", note: "The accept queue is full because the application is not calling <code>accept()</code> fast enough. The kernel drops the SYN; nothing reaches the application's logs." },
  { t: "1 s", syn: "drop", code: "client kernel: SYN retransmit timer fires", note: "The client's SYN timer fires after 1 s and resends. The queue is still full, so this SYN is dropped too and the timer doubles to 2 s." },
  { t: "3 s", syn: "ok", code: "server app: accept() frees a slot", note: "The application finally accepts a connection, a slot frees up, and the resent SYN is answered with a SYN-ACK." },
  { t: "3 s + RTT", syn: "done", code: "client: connect() returns", note: "The handshake completes and the connection waits in the accept queue until <code>accept()</code> takes it. The client saw a 3-second connect." },
];

registerWidget("net-03-01-backlog", (root) => {
  const state = { backlog: 4096, somax: 128, step: 0, pred: null };

  function render() {
    const cap = Math.min(state.backlog, state.somax);
    const s = BL_STEPS[state.step];
    const len = state.step < 2 ? cap + 1 : state.step === 2 ? cap - 1 : cap;
    const full = len > cap;
    const qw = 340;
    const fillW = Math.min(len / cap, 1) * qw;
    const drop = (x, y) => `${ln(x - 7, y - 7, x + 7, y + 7, { stroke: "var(--rubric)", sw: 2 })}${ln(x - 7, y + 7, x + 7, y - 7, { stroke: "var(--rubric)", sw: 2 })}`;

    let synPath;
    if (s.syn === "drop") synPath = `${ln(120, 85, 196, 85, { stroke: "var(--rubric)", sw: 1.6 })}${drop(204, 85)}${tx(158, 78, "SYN", { size: 10, anchor: "middle", fill: "var(--rubric)", bold: true })}`;
    else if (s.syn === "ok") synPath = `${ln(120, 80, 176, 80, { stroke: "var(--ok)", sw: 1.6, marker: "net-03-01-backlog-ok" })}${ln(176, 92, 124, 92, { stroke: "var(--ok)", sw: 1.6, marker: "net-03-01-backlog-ok" })}${tx(148, 74, "SYN", { size: 10, anchor: "middle", fill: "var(--ok)" })}${tx(148, 106, "SYN-ACK", { size: 10, anchor: "middle", fill: "var(--ok)" })}`;
    else synPath = `${ln(120, 85, 176, 85, { stroke: "var(--ok)", sw: 1.6, marker: "net-03-01-backlog-ok" })}${tx(148, 78, "ACK", { size: 10, anchor: "middle", fill: "var(--ok)" })}${ln(350, 80, 350, 104, { stroke: "var(--ok)", sw: 1.4, marker: "net-03-01-backlog-ok" })}`;

    const tl = [
      { t: 0, x: 200, lbl: "0 s" },
      { t: 1, x: 300, lbl: "1 s" },
      { t: 3, x: 500, lbl: "3 s" },
    ]
      .map((m, i) => {
        const reached = state.step >= i;
        const ok = i === 2;
        return `${ln(m.x, 184, m.x, 190, { stroke: "var(--slate)", sw: 1 })}${tx(m.x, 204, m.lbl, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}${
          reached ? tx(m.x, 178, ok ? "SYN answered" : "SYN dropped", { size: 9.5, anchor: "middle", bold: true, fill: ok ? "var(--ok)" : "var(--rubric)" }) : ""
        }`;
      })
      .join("");

    const svg = `<svg viewBox="0 0 740 212" role="img" aria-label="Client, server kernel queues and the accepting application">
      <defs><marker id="net-03-01-backlog-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker></defs>
      ${box(10, 60, 110, 50, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}${tx(65, 89, "client", { anchor: "middle", bold: true })}
      ${box(180, 12, 360, 150, { fill: "none", stroke: "var(--rule-strong)", dash: true })}${tx(190, 28, "server kernel, :8080", { size: 10, fill: "var(--slate)" })}
      ${box(190, 40, qw, 36, { fill: "var(--bone-elevated)", stroke: "var(--rule-strong)" })}${tx(200, 62, "SYN queue: half-open handshakes", { size: 10.5 })}
      ${box(190, 108, qw, 40, { fill: "var(--bone-elevated)", stroke: full ? "var(--rubric)" : "var(--ink)", sw: full ? 1.5 : 1 })}
      ${box(190, 108, fillW, 40, { fill: full ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: "none" })}
      ${tx(200, 125, "accept queue: established, waiting", { size: 10.5 })}
      ${tx(200, 141, `${fmt(len)} / ${fmt(cap)}${full ? " full: drops SYNs" : ""}`, { size: 10.5, bold: true, fill: full ? "var(--rubric)" : "var(--ok)" })}
      ${ln(530, 128, 584, 128, { stroke: state.step >= 2 ? "var(--ok)" : "var(--rule-strong)", sw: 1.4, dash: state.step < 2, marker: state.step >= 2 ? "net-03-01-backlog-ok" : "" })}
      ${box(590, 106, 140, 44, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}
      ${tx(660, 124, "app: accept()", { anchor: "middle", size: 10.5, bold: true })}
      ${tx(660, 140, state.step >= 2 ? "accepting again" : "busy, not calling", { anchor: "middle", size: 9.5, fill: state.step >= 2 ? "var(--ok)" : "var(--rubric)" })}
      ${synPath}
      ${ln(200, 184, 560, 184, { stroke: "var(--slate)", sw: 1 })}${tl}
    </svg>`;

    const head = detents(BL_STEPS.map((x, i) => ({ id: i, label: x.t })), state.step, "bs");
    const sub = `<div class="lab-controls"><span class="lab-toggle">listen(fd, n)</span>${detents([128, 1024, 4096].map((v) => ({ id: v, label: String(v) })), state.backlog, "bl")}</div><div class="lab-controls"><span class="lab-toggle">net.core.somaxconn</span>${detents([128, 4096].map((v) => ({ id: v, label: String(v) })), state.somax, "sm")}</div>`;
    const body = `
      <div class="formula-banner"><span>accept queue max = min(${state.backlog}, ${state.somax})</span><span class="formula-result">${cap}</span></div>
      <div class="active-code-strip"><span class="step-badge">t = ${esc(s.t)}</span><span>${esc(s.code)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("ss -lnt :8080", `LISTEN ${len} ${cap}`, full ? "is-bad" : "")}
        ${readout("Client connect time", state.step === 3 ? "3 s + RTT" : "waiting", state.step === 3 ? "is-warn" : "")}
        ${readout("ListenOverflows", `+${Math.min(state.step + 1, 2)}`, "is-bad")}
      </div>
      <div class="plate-note ${s.syn === "drop" ? "is-bad" : "is-warn"}">${s.note}</div>`;
    const predict = predictBar(
      state.pred,
      "The server calls <code>listen(fd, 4096)</code>, but <code>net.core.somaxconn</code> is 128. How many established connections can wait for <code>accept()</code>?",
      [["4096", "4096"], ["128", "128"], ["4224", "4096 + 128"]],
      "128",
      "The kernel silently caps the backlog at <code>somaxconn</code>: the queue holds min(4096, 128) = 128. Raising the backlog in code does nothing until the sysctl is raised too."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.05A</span>`, "Accept Queue Overflow", head, sub, body, predict);

    onClick(root, "[data-bs]", (b) => { state.step = Number(b.dataset.bs); render(); });
    onClick(root, "[data-bl]", (b) => { state.backlog = Number(b.dataset.bl); render(); });
    onClick(root, "[data-sm]", (b) => { state.somax = Number(b.dataset.sm); render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.backlog = 4096; state.somax = 128; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.05B — Length-prefixed reader across partial reads
   ========================================================================= */
const FR_PRESETS = [
  { id: "split", label: "2 / 700 / 302", reads: [2, 700, 302] },
  { id: "whole", label: "1,004 at once", reads: [1004] },
  { id: "extra", label: "2 / 700 / 305", reads: [2, 700, 305] },
];
const FR_LINES = {
  hdr: "while (c.in.size() >= 4) {          // have a full length header?",
  max: "if (len > kMaxFrame) { /* protocol error: close */ return; }",
  wait: "if (c.in.size() < 4 + len) break;   // body incomplete: wait",
  deliver: "handle_message(c.in.data() + 4, len);  c.in.erase(...);",
};

function frameSim(reads, k, corrupt, check) {
  let buf = reads.slice(0, k).reduce((a, b) => a + b, 0);
  const arrived = buf;
  if (buf < 4) return { buf, arrived, line: "hdr", act: "wait: header incomplete", cls: "", delivered: 0 };
  const len = corrupt ? 4294967295 : 1000;
  if (corrupt && check) return { buf, arrived, len, line: "max", act: "close: length above kMaxFrame", cls: "is-ok", delivered: 0 };
  if (buf < 4 + len) return { buf, arrived, len, line: "wait", act: `wait: need ${fmt(4 + len)} bytes`, cls: corrupt ? "is-bad" : "is-warn", delivered: 0 };
  buf -= 4 + len;
  return { buf, arrived, len, line: buf ? "hdr" : "deliver", act: "deliver one 1,000-byte message", cls: "is-ok", delivered: 1 };
}

registerWidget("net-03-01-framing", (root) => {
  const state = { preset: "split", k: 1, corrupt: false, check: true, pred: null };

  function render() {
    const p = FR_PRESETS.find((x) => x.id === state.preset);
    if (state.k > p.reads.length) state.k = p.reads.length;
    const r = frameSim(p.reads, state.k, state.corrupt, state.check);
    const hdr = state.corrupt ? [0xff, 0xff, 0xff, 0xff] : [0x00, 0x00, 0x03, 0xe8];
    const after = r.delivered === 1;
    const cells = [0, 1, 2, 3]
      .map((i) => {
        const have = r.buf > i;
        const val = after ? "00" : hdr[i].toString(16).toUpperCase().padStart(2, "0");
        return `<div class="byte-cell is-elem-end ${have ? "is-selected" : "is-past-array"}"><span class="byte-addr">${i}</span><span class="byte-hex">${have ? val : "··"}</span><span class="byte-lbl">${after ? "next len" : "len"}</span></div>`;
      })
      .join("");
    const bodyHave = after ? 0 : Math.max(r.buf - 4, 0);
    const bodyNeed = state.corrupt ? "4,294,967,295" : "1,000";
    const bodyCell = `<div class="byte-cell ${bodyHave ? "is-selected" : "is-past-array"}"><span class="byte-addr">4…</span><span class="byte-hex">${fmt(bodyHave)} / ${bodyNeed} B</span><span class="byte-lbl">body</span></div>`;

    let note;
    if (r.line === "max") note = "The header decodes to <code>0xFFFFFFFF</code>, about 4 GB. The size check rejects it before a single byte is allocated, and the connection is closed as a protocol error.";
    else if (state.corrupt) note = "Without the size check, the reader believes a 4 GB message is coming. It buffers everything the peer sends and waits for bytes that will never arrive.";
    else if (r.buf < 4 && !after) note = `Only ${r.buf} bytes are buffered; the 4-byte length is not complete, so the loop body never runs.`;
    else if (!after) note = `The header says <code>len = 1000</code>, so the message needs 1,004 bytes in total. ${fmt(r.buf)} are buffered; the reader keeps them and waits for the next read.`;
    else if (r.buf) note = `One message is delivered and erased. ${r.buf} bytes of the next message's header stay buffered for the next call.`;
    else note = "All 1,004 bytes are buffered, so the message is delivered and the buffer empties.";

    const head = detents(FR_PRESETS.map((x) => ({ id: x.id, label: x.label })), state.preset, "fp");
    const sub = `${detents(p.reads.map((n, i) => ({ id: i + 1, label: `read ${i + 1}: ${fmt(n)} B` })), state.k, "fk")}<div class="lab-controls">${toggle("corrupt", state.corrupt, "Header FF FF FF FF")}${toggle("check", state.check, "kMaxFrame check")}</div>`;
    const body = `
      <div class="active-code-strip"><span class="step-badge">${esc(r.line === "max" ? "close" : r.delivered ? "deliver" : "wait")}</span><span>${esc(FR_LINES[r.line])}</span></div>
      <div class="byte-strip-wrap"><div class="byte-strip" style="grid-template-columns: repeat(4, minmax(56px, 1fr)) minmax(210px, 4fr); min-width: 440px">${cells}${bodyCell}</div></div>
      <div class="readout-grid">
        ${readout("Bytes read so far", fmt(r.arrived))}
        ${readout("Buffered now", `${fmt(r.buf)} B`)}
        ${readout("Action", r.act, r.cls === "is-ok" ? "is-ok" : r.cls === "is-bad" ? "is-bad" : "")}
      </div>
      <div class="plate-note ${r.cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "After read 2 the buffer holds 702 bytes and the header says <code>len = 1000</code>. What does the loop do?",
      [["partial", "Deliver 698 bytes"], ["wait", "Break and wait"], ["close", "Close the connection"]],
      "wait",
      "702 &lt; 4 + 1000, so <code>if (c.in.size() &lt; 4 + len) break;</code> exits the loop. The bytes stay in <code>c.in</code> until read 3 brings the last 302."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.05B</span>`, "Length-Prefixed Framing Over a Byte Stream", head, sub, body, predict);

    onClick(root, "[data-fp]", (b) => { state.preset = b.dataset.fp; state.k = 1; render(); });
    onClick(root, "[data-fk]", (b) => { state.k = Number(b.dataset.fk); render(); });
    onChange(root, "[data-corrupt]", (v) => { state.corrupt = v; render(); });
    onChange(root, "[data-check]", (v) => { state.check = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; Object.assign(state, { preset: "split", k: 2, corrupt: false }); render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.06A — The truncated 413: close() with unread data sends RST
   ========================================================================= */
const RST_STEPS = {
  bug: [
    { c2s: "headers + 50 MB body", s2c: "", cs: "sending the body", cb: "empty", ss: "reads headers only", sb: "body bytes, unread", code: "server: read_headers(fd);" },
    { c2s: "body keeps coming", s2c: "HTTP 413", cs: "still sending", cb: "413 response, unread", ss: "write(413); close()", sb: "body bytes, unread", code: "server: write(fd, resp413); close(fd);" },
    { c2s: "", s2c: "RST", cs: "still sending", cb: "413 response, unread", ss: "unread data: RST", sb: "discarded", code: "server kernel: close() with unread bytes → RST", rst: true },
    { c2s: "", s2c: "", cs: "RST arrives", cb: "413 discarded", ss: "gone", sb: "", code: "client kernel: RST discards the receive buffer", cbBad: true },
    { c2s: "", s2c: "", cs: "read() = -1 ECONNRESET", cb: "413 discarded", ss: "gone", sb: "", code: "client: read() fails, the 413 is never seen", cbBad: true, csBad: true },
  ],
  fix: [
    { c2s: "headers + 50 MB body", s2c: "", cs: "sending the body", cb: "empty", ss: "reads headers only", sb: "body bytes, unread", code: "server: read_headers(fd);" },
    { c2s: "body keeps coming", s2c: "HTTP 413, then FIN", cs: "still sending", cb: "413 response, then FIN", ss: "write(413); shutdown()", sb: "body bytes, unread", code: "server: write(fd, resp413); shutdown(fd, SHUT_WR);" },
    { c2s: "rest of the body", s2c: "", cs: "reads its buffer", cb: "413 response, then FIN", ss: "read() and discard", sb: "draining", code: "server: while (read(fd, junk, n) > 0) {}  // bounded" },
    { c2s: "", s2c: "", cs: "read() → 413, then 0", cb: "413 consumed", ss: "read() and discard", sb: "draining", code: "client: sees 413 Payload Too Large", cbOk: true },
    { c2s: "", s2c: "FIN", cs: "got the 413", cb: "empty", ss: "close(): nothing unread", sb: "empty", code: "server: close(fd);  // buffer empty, no RST", sbOk: true },
  ],
};
const RST_NOTES = {
  bug: [
    "The client starts a 50 MB upload. The server reads only the headers and decides to reject it.",
    "The server writes <code>413 Payload Too Large</code> and calls <code>close()</code> while body bytes still sit unread in its receive buffer.",
    "The kernel can't pretend those bytes were consumed, so it aborts with RST instead of FIN.",
    "An RST discards buffered data in both directions, including the 413 waiting in the client's receive buffer.",
    "The client's <code>read</code> fails with <code>ECONNRESET</code>. It never learns why the upload was rejected.",
  ],
  fix: [
    "The client starts a 50 MB upload. The server reads only the headers and decides to reject it.",
    "<code>shutdown(SHUT_WR)</code> sends FIN after the 413: the server is done sending but keeps the socket open for reading.",
    "The server keeps reading and discarding input for a short while, so its receive buffer is empty when it finally closes.",
    "The 413 was never discarded. The client reads it, then <code>read</code> returns 0 for the FIN.",
    "Nothing is unread when <code>close()</code> runs, so no RST is sent.",
  ],
};

registerWidget("net-03-02-rst", (root) => {
  const state = { fix: false, step: 0, pred: null };

  function render() {
    const mode = state.fix ? "fix" : "bug";
    const s = RST_STEPS[mode][state.step];
    const side = (x, name, status, buf, bad, ok, sbad) => `
      ${box(x, 16, 220, 166, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
      ${tx(x + 12, 36, name, { bold: true })}
      ${tx(x + 12, 64, status, { size: 10.5, bold: sbad, fill: sbad ? "var(--rubric)" : "var(--ink-2)" })}
      ${box(x + 12, 110, 196, 56, { fill: bad ? "var(--rubric-soft)" : ok ? "var(--ok-soft)" : "var(--bone)", stroke: bad ? "var(--rubric)" : ok ? "var(--ok)" : "var(--rule-strong)" })}
      ${tx(x + 22, 128, "receive buffer", { size: 9.5, fill: "var(--slate)" })}
      ${tx(x + 22, 150, buf || "—", { size: 10.5, bold: bad || ok, fill: bad ? "var(--rubric)" : ok ? "var(--ok)" : "var(--ink)" })}`;
    const c2s = s.c2s ? `${ln(232, 76, 484, 76, { stroke: "var(--ink-2)", sw: 1.5, marker: "net-03-02-rst-i" })}${tx(358, 68, s.c2s, { size: 10, anchor: "middle" })}` : "";
    const rcol = s.rst ? "var(--rubric)" : s.s2c === "FIN" || s.s2c.includes("FIN") ? "var(--ok)" : "var(--ink-2)";
    const s2c = s.s2c ? `${ln(488, 106, 236, 106, { stroke: rcol, sw: s.rst ? 2.2 : 1.5, marker: s.rst ? "net-03-02-rst-r" : s.s2c.includes("FIN") ? "net-03-02-rst-o" : "net-03-02-rst-i" })}${tx(358, 98, s.s2c, { size: 10.5, anchor: "middle", bold: s.rst, fill: rcol })}` : "";
    const svg = `<svg viewBox="0 0 720 192" role="img" aria-label="Client and server with receive buffers and the segments between them">
      <defs>
        <marker id="net-03-02-rst-i" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/></marker>
        <marker id="net-03-02-rst-r" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
        <marker id="net-03-02-rst-o" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
      </defs>
      ${side(10, "client", s.cs, s.cb, s.cbBad, s.cbOk, s.csBad)}
      ${side(490, "server", s.ss, s.sb, false, s.sbOk, s.rst)}
      ${c2s}${s2c}
    </svg>`;
    const last = state.step === 4;
    const cls = state.fix ? (last || state.step === 3 ? "is-ok" : "") : state.step >= 2 ? "is-bad" : "";
    const head = detents([0, 1, 2, 3, 4].map((i) => ({ id: i, label: `Step ${i + 1}` })), state.step, "rs");
    const sub = toggle("fix", state.fix, "Fix: shutdown(SHUT_WR), drain, then close()");
    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step + 1}</span><span>${esc(s.code)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${RST_NOTES[mode][state.step]}</div>`;
    const predict = predictBar(
      state.pred,
      "The server writes a 413 and calls <code>close()</code> while 50 MB of request body is still unread. What does the client's next <code>read()</code> return?",
      [["413", "The 413 response"], ["eof", "0, end of stream"], ["reset", "-1, ECONNRESET"]],
      "reset",
      "Closing with unread bytes makes the kernel send RST, not FIN. The RST discards the 413 still sitting in the client's receive buffer, so <code>read</code> fails with <code>ECONNRESET</code>."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.06A</span>`, "The Truncated Reply: FIN vs. RST", head, sub, body, predict);

    onClick(root, "[data-rs]", (b) => { state.step = Number(b.dataset.rs); render(); });
    onChange(root, "[data-fix]", (v) => { state.fix = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.fix = false; state.step = 4; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.06B — Half-open connections: what notices a dead peer, and when
   ========================================================================= */
const HO_ROWS = [
  { id: "none", label: "no detector" },
  { id: "ka", label: "keepalive default" },
  { id: "tuned", label: "keepalive 30 s, 3 × 10 s" },
  { id: "uto", label: "TCP_USER_TIMEOUT 30 s" },
  { id: "hb", label: "app heartbeat, 20 s" },
];
const NEVER = Infinity;
const HO_TIMES = {
  "power-read": { none: NEVER, ka: 7875, tuned: 60, uto: NEVER, hb: 20 },
  "power-write": { none: 925, ka: 925, tuned: 925, uto: 30, hb: 20 },
  "hung-read": { none: NEVER, ka: NEVER, tuned: NEVER, uto: NEVER, hb: 20 },
};
function fmtDur(t) {
  if (t === NEVER) return "never";
  if (t >= 3600) return `${Math.floor(t / 3600)} h ${Math.floor((t % 3600) / 60)} min ${t % 60} s`;
  if (t >= 600) return `about ${Math.round(t / 60)} min`;
  return `${t} s`;
}

registerWidget("net-03-02-halfopen", (root) => {
  const state = { fail: "power", side: "read", pred: null };

  function render() {
    if (state.fail === "hung") state.side = "read";
    const key = `${state.fail}-${state.side}`;
    const times = HO_TIMES[key];
    const X0 = 230;
    const W = 460;
    const xOf = (t) => X0 + (Math.log10(t) / Math.log10(10800)) * W;
    const rows = HO_ROWS.map((r, i) => {
      const y = 22 + i * 30;
      const t = times[r.id];
      const never = t === NEVER;
      const end = never ? 714 : xOf(t);
      const fast = !never && t <= 60;
      const fill = never ? "var(--rubric-soft)" : fast ? "var(--ok-soft)" : "var(--warn-soft)";
      const stroke = never ? "var(--rubric)" : fast ? "var(--ok)" : "var(--warn)";
      const lbl = fmtDur(t);
      const inside = end - X0 > 130;
      return `${tx(10, y + 13, r.label, { size: 10.5 })}
        ${box(X0, y, end - X0, 18, { fill, stroke, dash: never })}
        ${tx(inside ? end - 6 : end + 6, y + 13, lbl, { size: 10, anchor: inside ? "end" : "start", bold: true, fill: never ? "var(--rubric)" : "var(--ink)" })}`;
    }).join("");
    const ticks = [
      [10, "10 s"],
      [60, "1 min"],
      [600, "10 min"],
      [3600, "1 h"],
    ]
      .map(([t, l]) => `${ln(xOf(t), 22, xOf(t), 176, { stroke: "var(--rule)", sw: 1, dash: true })}${tx(xOf(t), 192, l, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");
    const svg = `<svg viewBox="0 0 740 200" role="img" aria-label="Time until each mechanism detects the dead peer, log scale">
      ${ticks}${rows}
      ${ln(X0, 176, 714, 176, { stroke: "var(--slate)", sw: 1 })}
    </svg>`;

    let note;
    let cls = "is-warn";
    if (key === "power-read") note = "Nothing will ever arrive and nothing will ever fail, so a blocked <code>read</code> waits forever. Keepalive probes an idle connection: by default the first probe waits 2 hours, then 9 probes 75 s apart. <code>TCP_USER_TIMEOUT</code> alone does nothing here because no written data is waiting for an ACK.";
    else if (key === "power-write") note = "Written data is retransmitted with exponential backoff for about 15 minutes (<code>tcp_retries2 = 15</code>), then the write fails with <code>ETIMEDOUT</code>. Keepalive never probes while data is outstanding, so tuning it doesn't help; <code>TCP_USER_TIMEOUT</code> caps that retransmission tail.";
    else { note = "The peer's kernel is healthy. It ACKs our request and answers every keepalive probe, so every TCP-level detector sees a live connection. Only a heartbeat that the peer's application must answer proves the program is working."; cls = "is-bad"; }

    const head = detents([{ id: "power", label: "Peer loses power" }, { id: "hung", label: "Peer process deadlocked" }], state.fail, "hf");
    const sub = `<div class="lab-controls"><span class="lab-toggle">our side</span>${detents([{ id: "read", label: "only reads" }, { id: "write", label: "writes", disabled: state.fail === "hung" }], state.side, "hs")}</div>`;
    const body = `<div class="svg-stage">${svg}</div><div class="plate-note ${cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "The peer's process is deadlocked but its kernel is fine. Tuned keepalive (30 s idle, 3 probes 10 s apart) is on. When is the dead peer detected?",
      [["60", "After about 60 s"], ["15", "After about 15 min"], ["never", "Never, by keepalive"]],
      "never",
      "Keepalive proves only that the peer's kernel is alive, and that kernel answers every probe. An application-level heartbeat is the only detector that needs the deadlocked program itself to respond."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.06B</span>`, "Half-Open Connections: Who Notices?", head, sub, body, predict);

    onClick(root, "[data-hf]", (b) => { state.fail = b.dataset.hf; render(); });
    onClick(root, "[data-hs]", (b) => { state.side = b.dataset.hs; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.fail = "hung"; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.06C — curl -w timing: subtract adjacent timestamps
   ========================================================================= */
const CURL_PHASES = [
  { id: "dns", label: "DNS", a: 0, b: 12, f: "time_namelookup", calc: "0.012", what: "Resolving the hostname." },
  { id: "tcp", label: "TCP handshake", a: 12, b: 83, f: "time_connect − time_namelookup", calc: "0.083 − 0.012", what: "One SYN / SYN-ACK exchange: about one RTT." },
  { id: "tls", label: "TLS handshake", a: 83, b: 231, f: "time_appconnect − time_connect", calc: "0.231 − 0.083", what: "One or two more RTTs plus certificate work." },
  { id: "srv", label: "Server time", a: 231, b: 412, f: "time_starttransfer − time_appconnect", calc: "0.412 − 0.231", what: "Request out, server work, first byte back. It includes one RTT, so the server itself spent about 110 ms." },
  { id: "dl", label: "Download", a: 412, b: 415, f: "time_total − time_starttransfer", calc: "0.415 − 0.412", what: "Transferring the small body." },
];

registerWidget("net-03-02-curl", (root) => {
  const state = { sel: "tcp", reused: false, pred: null };

  function render() {
    const setup = ["dns", "tcp", "tls"];
    const ph = CURL_PHASES.map((p) => {
      if (!state.reused) return p;
      if (setup.includes(p.id)) return { ...p, a: 0, b: 0 };
      return { ...p, a: p.a - 231, b: p.b - 231 };
    });
    const xOf = (ms) => 140 + ms * 1.27;
    const rows = ph
      .map((p, i) => {
        const y = 14 + i * 28;
        const on = p.id === state.sel;
        const skipped = p.b === p.a && state.reused;
        const bar = skipped
          ? tx(xOf(0) + 4, y + 14, "skipped: connection reused", { size: 10, fill: "var(--slate)" })
          : `${box(xOf(p.a), y + 2, Math.max(xOf(p.b) - xOf(p.a), 2), 16, { fill: on ? "var(--rubric-soft)" : "var(--bone-recessed)", stroke: on ? "var(--rubric)" : "var(--ink-2)", sw: on ? 1.5 : 1 })}
             ${tx(xOf(p.b) + 6, y + 14, `${p.b - p.a} ms`, { size: 10, bold: on, fill: on ? "var(--rubric)" : "var(--ink)" })}`;
        return `${tx(10, y + 14, p.label, { size: 10.5, bold: on })}${bar}`;
      })
      .join("");
    const ticks = [0, 100, 200, 300, 400]
      .map((t) => `${ln(xOf(t), 156, xOf(t), 161, { stroke: "var(--slate)", sw: 1 })}${tx(xOf(t), 174, `${t} ms`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");
    const svg = `<svg viewBox="0 0 720 182" role="img" aria-label="Waterfall of the five phases of one HTTPS request">
      ${rows}${ln(xOf(0), 156, xOf(450), 156, { stroke: "var(--slate)", sw: 1 })}${ticks}
    </svg>`;
    const p = CURL_PHASES.find((x) => x.id === state.sel);
    const cur = ph.find((x) => x.id === state.sel);
    const total = ph[4].b;
    const skipped = state.reused && setup.includes(p.id);
    const head = detents(CURL_PHASES.map((x) => ({ id: x.id, label: x.label })), state.sel, "cp");
    const sub = toggle("reused", state.reused, "Second request on the same connection");
    const body = `
      <div class="formula-banner"><span>${esc(skipped ? "not measured: no new connection" : `${p.f} = ${p.calc}`)}</span><span class="formula-result">${skipped ? "0 ms" : `${cur.b - cur.a} ms`}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">${readout("time_total", `${total} ms`)}${readout("Setup before the request", `${state.reused ? 0 : 231} ms`, state.reused ? "is-ok" : "is-warn")}</div>
      <div class="plate-note ${state.reused ? "is-ok" : ""}">${esc(p.what)}${state.reused ? " On a reused connection, DNS, TCP and TLS are already done, so the request costs only the server time and the download." : ""}</div>`;
    const predict = predictBar(
      state.pred,
      "In this <code>curl -w</code> output, which phase is closest to one network round trip?",
      [["dns", "DNS: 12 ms"], ["tcp", "TCP handshake: 71 ms"], ["dl", "Download: 3 ms"]],
      "tcp",
      "<code>time_connect − time_namelookup</code> covers exactly one SYN / SYN-ACK exchange, so it is about one RTT. DNS may be answered by a nearby cache, and the download only measures the body."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.06C</span>`, "Reading curl Timing", head, sub, body, predict);

    onClick(root, "[data-cp]", (b) => { state.sel = b.dataset.cp; render(); });
    onChange(root, "[data-reused]", (v) => { state.reused = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.reused = false; state.sel = "tcp"; render(); });
  }
  render();
});

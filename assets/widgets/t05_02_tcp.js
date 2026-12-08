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
   Plate 05.03B — One TCP connection: handshake, transfer, two half-closes
   ========================================================================= */
const LIFE_STEPS = [
  { dir: "c2s", label: "SYN  seq=1000", c: "SYN_SENT", s: "SYN_RCVD", code: "client: connect()", note: "The client picks ISN 1000 and enters <code>SYN_SENT</code>. The server's kernel answers on its own; the application has not called <code>accept()</code> yet." },
  { dir: "s2c", label: "SYN-ACK  seq=5000 ack=1001", c: "ESTABLISHED", s: "SYN_RCVD", code: "server kernel: SYN-ACK", note: "The server picks ISN 5000 and acknowledges 1001, because the SYN consumed one sequence number. The client may send now." },
  { dir: "c2s", label: "ACK  seq=1001 ack=5001", c: "ESTABLISHED", s: "ESTABLISHED", code: "client: ACK (may carry request bytes)", note: "Both ISNs are confirmed. A full RTT passed before the first request byte could leave the client." },
  { dir: "both", label: "data and ACKs", c: "ESTABLISHED", s: "ESTABLISHED", code: "read() / write() on both sides", note: "At most one window of unacknowledged bytes is in flight, so throughput is at most window / RTT." },
  { dir: "c2s", label: "FIN", c: "FIN_WAIT_1", s: "CLOSE_WAIT", code: "client: close()", note: "The client is done sending. The server's kernel enters <code>CLOSE_WAIT</code>; only the server application can leave it, by calling <code>close()</code>." },
  { dir: "s2c", label: "ACK", c: "FIN_WAIT_2", s: "CLOSE_WAIT", code: "server kernel: ACK", note: "Half-closed. The server may keep sending data for as long as it likes." },
  { dir: "s2c", label: "FIN", c: "TIME_WAIT", s: "LAST_ACK", code: "server: close()", note: "The server application closes its side. The client, which closed first, enters <code>TIME_WAIT</code>." },
  { dir: "c2s", label: "ACK", c: "TIME_WAIT", s: "CLOSED", code: "client kernel: final ACK", note: "The server is done. The client still holds the 5-tuple and its source port, so a delayed duplicate can't land in a new connection and a lost final ACK can be resent." },
  { dir: "timer", label: "2×MSL = 60 s expires", c: "CLOSED", s: "CLOSED", code: "client: TIME_WAIT timer fires", note: "Sixty seconds after the final ACK, the client releases the port. Every short connection a client closes first costs it one port for that minute." },
];
const LIFE_BUG = { dir: "none", label: "no FIN: close() never called", c: "FIN_WAIT_2", s: "CLOSE_WAIT", code: "server: if (!read_request(fd, req)) return;", note: "<code>read_request</code> saw end of stream and the handler returned without <code>close()</code>. The kernel can't leave <code>CLOSE_WAIT</code> on its own, so the socket holds a descriptor until the process hits its limit and fails with <code>EMFILE</code>." };

registerWidget("net-02-01-lifecycle", (root) => {
  const state = { step: 0, bug: false, pred: null };

  function render() {
    const steps = state.bug ? [...LIFE_STEPS.slice(0, 6), LIFE_BUG] : LIFE_STEPS;
    if (state.step >= steps.length) state.step = steps.length - 1;
    const cur = steps[state.step];
    const CX = 210;
    const SX = 510;

    const rows = steps
      .slice(0, state.step + 1)
      .map((s, i) => {
        const y = 60 + i * 25;
        const now = i === state.step;
        const col = s.dir === "none" ? "var(--rubric)" : now ? "var(--rubric)" : "var(--ink-2)";
        const mk = now ? "net-02-01-lifecycle-now" : "net-02-01-lifecycle-old";
        let arrow = "";
        if (s.dir === "c2s") arrow = ln(CX, y, SX - 4, y, { stroke: col, sw: now ? 1.8 : 1.1, marker: mk });
        else if (s.dir === "s2c") arrow = ln(SX, y, CX + 4, y, { stroke: col, sw: now ? 1.8 : 1.1, marker: mk });
        else if (s.dir === "both") arrow = `${ln(CX, y - 3, SX - 4, y - 3, { stroke: col, sw: 1, marker: mk })}${ln(SX, y + 3, CX + 4, y + 3, { stroke: col, sw: 1, marker: mk })}`;
        else if (s.dir === "none") arrow = ln(SX, y, CX + 4, y, { stroke: col, sw: 1.2, dash: true });
        const lblY = s.dir === "timer" ? y + 4 : y - 6;
        return `${arrow}
          ${tx(360, lblY, s.label, { size: 10.5, anchor: "middle", bold: now, fill: s.dir === "none" || now ? "var(--rubric)" : "var(--ink-2)" })}
          ${tx(CX - 14, y + 4, s.c, { size: 10.5, anchor: "end", bold: now, fill: now ? "var(--ink)" : "var(--slate)" })}
          ${tx(SX + 14, y + 4, s.s, { size: 10.5, bold: now, fill: now ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");
    const svg = `<svg viewBox="0 0 720 292" role="img" aria-label="Client and server lifelines with TCP segments and states">
      <defs>
        <marker id="net-02-01-lifecycle-now" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
        <marker id="net-02-01-lifecycle-old" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/></marker>
      </defs>
      ${tx(CX, 18, "client", { anchor: "middle", bold: true })}${tx(SX, 18, "server", { anchor: "middle", bold: true })}
      ${tx(CX - 14, 36, "CLOSED", { size: 10, anchor: "end", fill: "var(--slate)" })}${tx(SX + 14, 36, "LISTEN", { size: 10, fill: "var(--slate)" })}
      ${ln(CX, 26, CX, 284, { stroke: "var(--rule-strong)", sw: 1.2 })}${ln(SX, 26, SX, 284, { stroke: "var(--rule-strong)", sw: 1.2 })}
      ${rows}
    </svg>`;

    const last = state.step === steps.length - 1;
    const cls = cur.dir === "none" ? "is-bad" : cur.c === "TIME_WAIT" ? "is-warn" : last ? "is-ok" : "";
    const head = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.step === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${last ? "disabled" : ""}>Next</button>
      <button type="button" data-nav="reset">Reset</button></div>`;
    const sub = toggle("bug", state.bug, "Server handler returns early without close()");
    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step + 1} / ${steps.length}</span><span>${esc(cur.code)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">${readout("Client state", cur.c)}${readout("Server state", cur.s, cur.s === "CLOSE_WAIT" && state.bug && last ? "is-bad" : "")}</div>
      <div class="plate-note ${cls}">${cur.note}</div>`;
    const predict = predictBar(
      state.pred,
      "The client calls <code>close()</code> first. Which side ends in <code>TIME_WAIT</code>?",
      [["client", "The client"], ["server", "The server"], ["both", "Both sides"]],
      "client",
      "<code>TIME_WAIT</code> lands on whichever side sends the first FIN. The server took the <code>CLOSE_WAIT</code> → <code>LAST_ACK</code> branch and closes as soon as its FIN is acknowledged."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.03B</span>`, "One Connection From SYN to TIME_WAIT", head, sub, body, predict);

    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.step = a === "reset" ? 0 : a === "next" ? Math.min(state.step + 1, steps.length - 1) : Math.max(state.step - 1, 0);
      render();
    });
    onChange(root, "[data-bug]", (v) => { state.bug = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.bug = false; state.step = 7; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.03A — Bandwidth-delay product and the window / RTT cap
   ========================================================================= */
const BDP_LINKS = [
  { id: "100m", bps: 1e8, label: "100 Mb/s" },
  { id: "1g", bps: 1e9, label: "1 Gb/s" },
  { id: "10g", bps: 1e10, label: "10 Gb/s" },
];
const BDP_RTTS = [1, 50, 70, 150];
const BDP_WINS = [
  { id: "64k", bytes: 65536, label: "64 KB" },
  { id: "1m", bytes: 1048576, label: "1 MB" },
  { id: "16m", bytes: 16777216, label: "16 MB" },
  { id: "64m", bytes: 67108864, label: "64 MB" },
];
function fmtBytes(b) {
  const f = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  if (b >= 1e9) return `${f(b / 1e9)} GB`;
  if (b >= 1e6) return `${f(b / 1e6)} MB`;
  if (b >= 1e3) return `${f(b / 1e3)} KB`;
  return `${b} B`;
}
function fmtRate(bps) {
  const f = (v) => (v >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1));
  if (bps >= 1e9) return `${f(bps / 1e9)} Gb/s`;
  if (bps >= 1e6) return `${f(bps / 1e6)} Mb/s`;
  return `${f(bps / 1e3)} Kb/s`;
}

registerWidget("net-02-01-bdp", (root) => {
  const state = { link: "10g", rtt: 50, win: "64k", pred: null };

  function render() {
    const L = BDP_LINKS.find((x) => x.id === state.link);
    const W = BDP_WINS.find((x) => x.id === state.win);
    const rttS = state.rtt / 1000;
    const bdp = (L.bps / 8) * rttS;
    const cap = (W.bytes * 8) / rttS;
    const thr = Math.min(L.bps, cap);
    const util = thr / L.bps;
    const full = W.bytes >= bdp;
    const frac = Math.min(W.bytes / bdp, 1);
    const pw = 520;

    const svg = `<svg viewBox="0 0 720 150" role="img" aria-label="Pipe sized to the bandwidth-delay product, filled by the window">
      ${box(10, 44, 80, 48, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}${tx(50, 72, "sender", { anchor: "middle", size: 10.5 })}
      ${box(630, 44, 80, 48, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}${tx(670, 72, "receiver", { anchor: "middle", size: 10.5 })}
      ${box(100, 50, pw, 36, { fill: "var(--bone)", stroke: "var(--ink)" })}
      ${box(100, 50, Math.max(frac * pw, 2), 36, { fill: full ? "var(--ok-soft)" : "var(--warn-soft)", stroke: full ? "var(--ok)" : "var(--warn)" })}
      ${tx(100, 38, `pipe holds BDP = ${fmtBytes(bdp)}`, { size: 10.5, bold: true })}
      ${tx(100, 106, `in flight: ${W.label} (${full ? "fills the pipe" : `${(frac * 100).toFixed(frac < 0.01 ? 2 : 1)}% of it`})`, { size: 10.5, fill: full ? "var(--ok)" : "var(--warn)" })}
      ${tx(100, 134, `throughput ≤ min(link, window / RTT) = ${fmtRate(thr)}`, { size: 10.5, bold: true })}
    </svg>`;

    const note = full
      ? `The window covers the whole pipe, so the sender never idles waiting for ACKs and the link runs at ${esc(L.label)}.`
      : `The sender puts ${esc(W.label)} on the wire, then waits a full ${state.rtt} ms for ACKs before sending more. The link sits idle ${(100 - util * 100).toFixed(1)}% of the time.${
          W.bytes <= 65536 ? " Without the window scale option from the handshake, the 16-bit window field caps the window at 65,535 bytes." : ""
        }`;
    const head = detents(BDP_LINKS.map((x) => ({ id: x.id, label: x.label })), state.link, "lk");
    const sub = `${detents(BDP_RTTS.map((r) => ({ id: r, label: `RTT ${r} ms` })), state.rtt, "rtt")}${detents(BDP_WINS.map((w) => ({ id: w.id, label: `window ${w.label}` })), state.win, "win")}`;
    const body = `
      <div class="formula-banner"><span>BDP = ${esc(L.label)} ÷ 8 × ${rttS} s</span><span class="formula-result">${fmtBytes(bdp)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("window / RTT", fmtRate(cap))}
        ${readout("Max throughput", fmtRate(thr), full ? "is-ok" : "is-warn")}
        ${readout("Link utilization", `${(util * 100).toFixed(util < 0.01 ? 2 : 1)}%`, full ? "is-ok" : "is-warn")}
      </div>
      <div class="plate-note ${full ? "is-ok" : "is-warn"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "10 Gb/s link, 50 ms RTT, 64 KB window. What is the best throughput?",
      [["10g", "10 Gb/s"], ["1g", "About 1 Gb/s"], ["10m", "About 10 Mb/s"]],
      "10m",
      "Only 65,536 bytes may be in flight per round trip: 65,536 × 8 / 0.05 s ≈ 10.5 Mb/s. Filling the link needs 62.5 MB in flight, the BDP."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.03A</span>`, "Bandwidth-Delay Product", head, sub, body, predict);

    onClick(root, "[data-lk]", (b) => { state.link = b.dataset.lk; render(); });
    onClick(root, "[data-rtt]", (b) => { state.rtt = Number(b.dataset.rtt); render(); });
    onClick(root, "[data-win]", (b) => { state.win = b.dataset.win; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; Object.assign(state, { link: "10g", rtt: 50, win: "64k" }); render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.04A — Duplicate ACKs, fast retransmit, SACK, and tail loss
   ========================================================================= */
const segStart = (n) => (n - 1) * 1000 + 1;
const segEnd = (n) => n * 1000;

function rtxEvents(tail) {
  const lost = tail ? 6 : 3;
  const got = new Set();
  let prevAck = 1;
  let dups = 0;
  const out = [];
  for (let n = 1; n <= 7; n++) {
    const seg = n === 7 ? lost : n;
    const dropped = n !== 7 && seg === lost;
    let ack = null;
    if (!dropped) {
      got.add(seg);
      let k = 1;
      while (got.has(k)) k++;
      ack = segStart(k);
      dups = ack === prevAck && n !== 7 ? dups + 1 : 0;
      prevAck = ack;
    }
    const above = [...got].filter((g) => g > lost);
    const sack = !dropped && ack === segStart(lost) && above.length ? `${fmt(segStart(Math.min(...above)))}–${fmt(segEnd(Math.max(...above)))}` : "";
    out.push({ n, seg, dropped, ack, dups, sack, delivered: (ack || prevAck) - 1 });
  }
  return out;
}

registerWidget("net-02-02-fastrtx", (root) => {
  const state = { step: 0, sack: false, tail: false, pred: null };

  function render() {
    const ev = rtxEvents(state.tail);
    const SX = 170;
    const RX = 560;
    const rows = ev
      .slice(0, state.step + 1)
      .map((e, i) => {
        const y = 50 + i * 34;
        const now = i === state.step;
        const dataLbl = e.n === 7
          ? state.tail
            ? `RTO fires: resend ${fmt(segStart(e.seg))}–${fmt(segEnd(e.seg))}`
            : `fast retransmit ${fmt(segStart(e.seg))}–${fmt(segEnd(e.seg))}`
          : `seg ${e.seg}  ${fmt(segStart(e.seg))}–${fmt(segEnd(e.seg))}`;
        const dcol = e.dropped ? "var(--rubric)" : e.n === 7 ? "var(--warn)" : "var(--ink-2)";
        let out = e.dropped
          ? `${ln(SX, y, 360, y, { stroke: dcol, sw: 1.4 })}${ln(354, y - 6, 366, y + 6, { stroke: "var(--rubric)", sw: 2 })}${ln(354, y + 6, 366, y - 6, { stroke: "var(--rubric)", sw: 2 })}`
          : ln(SX, y, RX - 4, y, { stroke: dcol, sw: now ? 1.8 : 1.2, marker: e.n === 7 ? "net-02-02-fastrtx-w" : "net-02-02-fastrtx-i" });
        out += tx(SX + 10, y - 5, dataLbl, { size: 10, bold: now, fill: dcol });
        if (e.ack !== null) {
          const dupTxt = e.dups > 0 ? ` · dup ${e.dups}` : "";
          const ackLbl = state.sack && e.sack ? `ACK ${fmt(e.ack)} SACK ${e.sack}` : `ACK ${fmt(e.ack)}${dupTxt}`;
          out += ln(RX, y + 17, SX + 4, y + 17, { stroke: e.dups ? "var(--rubric)" : "var(--ok)", sw: 1.1, dash: true, marker: e.dups ? "net-02-02-fastrtx-r" : "net-02-02-fastrtx-o" });
          out += tx(RX - 10, y + 12, ackLbl, { size: 10, anchor: "end", fill: e.dups ? "var(--rubric)" : "var(--ok)" });
        }
        const left = e.n === 7 ? (state.tail ? "after 200 ms" : "3 dups → resend") : e.dups ? `dup ACKs: ${e.dups}` : "";
        out += tx(10, y + 4, left, { size: 10, fill: e.dups >= 3 || e.n === 7 ? "var(--rubric)" : "var(--slate)", bold: e.dups >= 3 });
        out += tx(RX + 12, y + 4, `app has ≤ ${fmt(e.delivered)}`, { size: 10, fill: "var(--slate)" });
        return out;
      })
      .join("");
    const svg = `<svg viewBox="0 0 720 286" role="img" aria-label="Sender and receiver exchanging six segments and their ACKs">
      <defs>
        <marker id="net-02-02-fastrtx-i" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/></marker>
        <marker id="net-02-02-fastrtx-w" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--warn)" stroke-width="1.4"/></marker>
        <marker id="net-02-02-fastrtx-o" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
        <marker id="net-02-02-fastrtx-r" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
      </defs>
      ${tx(SX, 18, "sender", { anchor: "middle", bold: true })}${tx(RX, 18, "receiver", { anchor: "middle", bold: true })}
      ${ln(SX, 26, SX, 280, { stroke: "var(--rule-strong)", sw: 1.2 })}${ln(RX, 26, RX, 280, { stroke: "var(--rule-strong)", sw: 1.2 })}
      ${rows}
    </svg>`;

    const e = ev[state.step];
    let note;
    let cls = "";
    if (e.n === 7) {
      note = state.tail
        ? "No segment arrived after the gap, so the receiver never sent a duplicate ACK. Only the retransmission timer finds the loss, after at least 200 ms on Linux: 400 round trips on a 0.5 ms data-center path."
        : `Three duplicate ACKs of 2,001 show that later data is getting through, so 2,001 was lost, not delayed. The sender resends it about one RTT after the loss, and the cumulative ACK jumps to 6,001.${state.sack ? " With SACK the sender already knew 3,001–6,000 had arrived, so it resends only the hole." : ""}`;
      cls = state.tail ? "is-bad" : "is-ok";
    } else if (e.dropped) {
      note = `Segment ${e.seg} is dropped in a router queue. The receiver sends nothing for it.`;
      cls = "is-bad";
    } else if (e.dups) {
      note = `Segment ${e.seg} arrives past the gap. The receiver buffers it but can only repeat its last ACK. Head-of-line blocking: the application still can't read past byte ${fmt(e.delivered)}.`;
      cls = "is-warn";
    } else {
      note = `In order: the cumulative ACK says "I have every byte through ${fmt(e.ack - 1)}; send ${fmt(e.ack)} next."`;
    }

    const last = state.step === ev.length - 1;
    const head = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.step === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${last ? "disabled" : ""}>Next</button>
      <button type="button" data-nav="reset">Reset</button></div>`;
    const sub = `<div class="lab-controls">${toggle("sack", state.sack, "SACK negotiated")}${toggle("tail", state.tail, "Lose segment 6 instead (tail loss)")}</div>`;
    const body = `<div class="svg-stage">${svg}</div><div class="plate-note ${cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "Segment 3 is lost and segments 4–6 arrive. What makes the sender resend 2,001–3,000?",
      [["first", "The first duplicate ACK"], ["third", "The third duplicate ACK"], ["rto", "The 200 ms RTO"]],
      "third",
      "One or two duplicates could just be reordering. The third duplicate ACK of 2,001 means later data is clearly getting through, so the sender fast-retransmits without waiting for the timer."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.04A</span>`, "Fast Retransmit From Duplicate ACKs", head, sub, body, predict);

    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.step = a === "reset" ? 0 : a === "next" ? Math.min(state.step + 1, 6) : Math.max(state.step - 1, 0);
      render();
    });
    onChange(root, "[data-sack]", (v) => { state.sack = v; render(); });
    onChange(root, "[data-tail]", (v) => { state.tail = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.tail = false; state.step = 6; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.04B — cwnd per RTT: slow start, AIMD, dup-ACK halving, RTO
   ========================================================================= */
const CW_SLOTS = 24;
const CW_START = { c: 10, ss: 80, ev: "start" };

function cwStep(h, kind) {
  const last = h[h.length - 1];
  if (kind === "next") {
    const c = last.c < last.ss ? Math.min(last.c * 2, last.ss) : last.c + 1;
    return [...h, { c, ss: last.ss, ev: "rtt" }];
  }
  const ss = Math.max(Math.floor(last.c / 2), 2);
  return [...h, kind === "dup" ? { c: ss, ss, ev: "dup" } : { c: 1, ss, ev: "rto" }];
}

registerWidget("net-02-02-cwnd", (root) => {
  const state = { h: [CW_START], pred: null };

  function render() {
    const h = state.h;
    const cur = h[h.length - 1];
    const full = h.length >= CW_SLOTS;
    const X0 = 56;
    const slot = 26.5;
    const yOf = (v) => 186 - v * 1.5;

    const bars = h
      .map((p, i) => {
        const x = X0 + i * slot + 3;
        const ev = p.ev === "dup" || p.ev === "rto";
        const ssPhase = p.c < p.ss;
        const fill = ev ? "var(--rubric-soft)" : ssPhase ? "var(--warn-soft)" : "var(--bone-recessed)";
        const stroke = ev ? "var(--rubric)" : ssPhase ? "var(--warn)" : "var(--ink-2)";
        const hgt = Math.max(p.c * 1.5, 2);
        return `${box(x, 186 - hgt, 20, hgt, { fill, stroke })}${ev ? tx(x + 10, 182 - hgt, p.ev === "dup" ? "3dup" : "RTO", { size: 9, anchor: "middle", bold: true, fill: "var(--rubric)" }) : ""}`;
      })
      .join("");
    const yt = [0, 25, 50, 75, 100]
      .map((v) => `${ln(X0 - 4, yOf(v), X0, yOf(v), { stroke: "var(--slate)", sw: 1 })}${tx(X0 - 8, yOf(v) + 4, String(v), { size: 9.5, anchor: "end", fill: "var(--slate)" })}`)
      .join("");
    const xt = [0, 4, 8, 12, 16, 20]
      .map((i) => tx(X0 + i * slot + 13, 202, String(i + 1), { size: 9.5, anchor: "middle", fill: "var(--slate)" }))
      .join("");
    const lastX = X0 + (h.length - 1) * slot + 13;
    const svg = `<svg viewBox="0 0 720 214" role="img" aria-label="Congestion window per round trip as bars">
      ${ln(X0, 186, 700, 186, { stroke: "var(--slate)", sw: 1 })}${ln(X0, 20, X0, 186, { stroke: "var(--slate)", sw: 1 })}
      ${yt}${xt}
      ${tx(X0 - 8, 14, "cwnd", { size: 9.5, anchor: "end", fill: "var(--slate)" })}${tx(700, 202, "RTT", { size: 9.5, anchor: "end", fill: "var(--slate)" })}
      ${bars}
      ${ln(X0, yOf(cur.ss), 700, yOf(cur.ss), { stroke: "var(--warn)", sw: 1.2, dash: true })}
      ${tx(696, yOf(cur.ss) - 5, `ssthresh ${cur.ss}`, { size: 10, anchor: "end", fill: "var(--warn)", bold: true })}
      ${tx(Math.min(lastX, 680), Math.max(yOf(cur.c) - (cur.ev === "dup" || cur.ev === "rto" ? 18 : 6), 30), String(cur.c), { size: 10, anchor: "middle", bold: true })}
    </svg>`;

    const phase = cur.c < cur.ss ? "slow start" : "congestion avoidance";
    let note;
    let cls = "";
    if (cur.ev === "start") note = "A fresh connection starts at 10 segments, about 14 KB, and adds one segment per ACK: cwnd doubles every RTT until it reaches ssthresh or sees a loss.";
    else if (cur.ev === "dup") { note = `Three duplicate ACKs: one packet was lost but later ones still arrive, so the path works. Reno halves: ssthresh = cwnd = ${cur.ss}, and additive increase resumes.`; cls = "is-warn"; }
    else if (cur.ev === "rto") { note = `A timeout means the path may be badly congested. cwnd collapses to 1 segment and slow start restarts, this time stopping at ssthresh = ${cur.ss}.`; cls = "is-bad"; }
    else if (phase === "slow start") note = "Below ssthresh: cwnd doubles each RTT (capped at ssthresh).";
    else note = "At or above ssthresh: additive increase, one segment per RTT, probing gently for spare capacity.";
    if (full) note += " The chart is full; press Reset to run again.";

    const head = `<div class="detent-group">
      <button type="button" data-cw="next" ${full ? "disabled" : ""}>Next RTT</button>
      <button type="button" data-cw="dup" ${full ? "disabled" : ""}>3 dup ACKs</button>
      <button type="button" data-cw="rto" ${full ? "disabled" : ""}>RTO</button>
      <button type="button" data-cw="reset">Reset</button></div>`;
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("cwnd", `${cur.c} seg · ${fmt(Math.round((cur.c * 1460) / 1000))} KB`)}
        ${readout("ssthresh", `${cur.ss} seg`)}
        ${readout("Phase", phase, phase === "slow start" ? "is-warn" : "")}
        ${readout("≈ Rate at 70 ms RTT", `${((cur.c * 1460 * 8) / 0.07 / 1e6).toFixed(1)} Mb/s`)}
      </div>
      <div class="plate-note ${cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "cwnd has grown to 84 segments when three duplicate ACKs arrive. What is Reno's new cwnd?",
      [["1", "1 segment"], ["42", "42 segments"], ["83", "83 segments"]],
      "42",
      "Loss found by duplicate ACKs is the multiplicative decrease: halve cwnd and set ssthresh to the same value. Only an RTO collapses cwnd to 1."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.04B</span>`, "Congestion Window: Slow Start and AIMD", head, "", body, predict);

    onClick(root, "[data-cw]", (b) => {
      const k = b.dataset.cw;
      state.h = k === "reset" ? [CW_START] : cwStep(state.h, k);
      render();
    });
    onClick(root, "[data-pred]", (b) => {
      state.pred = b.dataset.pred;
      let h = [CW_START];
      for (let i = 0; i < 7; i++) h = cwStep(h, "next");
      state.h = cwStep(h, "dup");
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 05.04C — Nagle plus delayed ACK: the 40 ms stall
   ========================================================================= */
const NAGLE_MODES = [
  { id: "two", label: "write(header); write(body)" },
  { id: "nodelay", label: "same + TCP_NODELAY" },
  { id: "one", label: "one write()" },
];

registerWidget("net-02-02-nagle", (root) => {
  const state = { mode: "two", pred: null };

  function render() {
    const xt = (t) => 90 + t * 13.33;
    const CY = 60;
    const SY = 140;
    const down = (t0, t1, col, mk) => `<line x1="${xt(t0)}" y1="${CY}" x2="${xt(t1)}" y2="${SY - 3}" stroke="${col}" stroke-width="1.6" marker-end="url(#${mk})"/>`;
    const up = (t0, t1, col, mk) => `<line x1="${xt(t0)}" y1="${SY}" x2="${xt(t1)}" y2="${CY + 3}" stroke="${col}" stroke-width="1.6" marker-end="url(#${mk})"/>`;
    let ev = "";
    let replyAt;
    if (state.mode === "two") {
      replyAt = 41.5;
      ev = `${box(xt(0), 46, xt(40.5) - xt(0), 12, { fill: "var(--warn-soft)", stroke: "var(--warn)" })}
        ${tx(xt(0) + 24, 55, "body held by Nagle: header is unACKed", { size: 9.5, fill: "var(--ink)" })}
        ${box(xt(0.5), 143, xt(40) - xt(0.5), 12, { fill: "var(--warn-soft)", stroke: "var(--warn)" })}
        ${tx(xt(0.5) + 24, 152, "delayed ACK timer, waiting for a reply", { size: 9.5, fill: "var(--ink)" })}
        ${down(0, 0.5, "var(--ink-2)", "net-02-02-nagle-i")}${tx(xt(0) + 10, 104, "header", { size: 10 })}
        ${up(40, 40.5, "var(--warn)", "net-02-02-nagle-w")}${tx(xt(40) - 6, 92, "ACK", { size: 10, anchor: "end", fill: "var(--warn)", bold: true })}
        ${down(40.5, 41, "var(--ink-2)", "net-02-02-nagle-i")}${tx(xt(41) + 8, 88, "body", { size: 10 })}
        ${up(41, 41.5, "var(--ok)", "net-02-02-nagle-o")}${tx(xt(41.5) + 8, 112, "reply", { size: 10, fill: "var(--ok)", bold: true })}`;
    } else {
      replyAt = 1;
      ev = `${down(0, 0.5, "var(--ink-2)", "net-02-02-nagle-i")}${state.mode === "nodelay" ? down(0.08, 0.58, "var(--ink-2)", "net-02-02-nagle-i") : ""}
        ${tx(xt(0) + 12, 92, state.mode === "nodelay" ? "header and body, back to back" : "whole request in one segment", { size: 10 })}
        ${up(0.5, 1, "var(--ok)", "net-02-02-nagle-o")}${tx(xt(1) + 8, 116, "reply at 1 ms", { size: 10, fill: "var(--ok)", bold: true })}`;
    }
    const ticks = [0, 10, 20, 30, 40]
      .map((t) => `${ln(xt(t), 172, xt(t), 177, { stroke: "var(--slate)", sw: 1 })}${tx(xt(t), 190, `${t} ms`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");
    const svg = `<svg viewBox="0 0 720 198" role="img" aria-label="Client and server timelines over 45 ms">
      <defs>
        <marker id="net-02-02-nagle-i" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/></marker>
        <marker id="net-02-02-nagle-w" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--warn)" stroke-width="1.4"/></marker>
        <marker id="net-02-02-nagle-o" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
      </defs>
      ${tx(10, CY + 4, "client", { bold: true })}${tx(10, SY + 4, "server", { bold: true })}
      ${ln(xt(0), CY, xt(45), CY, { stroke: "var(--rule-strong)", sw: 1.2 })}${ln(xt(0), SY, xt(45), SY, { stroke: "var(--rule-strong)", sw: 1.2 })}
      ${ev}
      ${ln(xt(0), 172, xt(45), 172, { stroke: "var(--slate)", sw: 1 })}${ticks}
    </svg>`;

    const slow = state.mode === "two";
    const note = slow
      ? "Each side waits for the other. Nagle won't send the small body while the header is unacknowledged; the server won't ACK until its 40 ms timer fires, because it hopes to piggyback the ACK on a reply it can't write without the body."
      : state.mode === "nodelay"
      ? "<code>TCP_NODELAY</code> turns Nagle off, so the body leaves immediately behind the header. RPC frameworks, databases and most HTTP clients set it by default."
      : "Building the request in one buffer (or <code>writev</code> for several) means there is no second small write for Nagle to hold.";
    const head = detents(NAGLE_MODES, state.mode, "nm");
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">${readout("Network RTT", "1 ms")}${readout("Reply reaches client", `${replyAt} ms`, slow ? "is-bad" : "is-ok")}</div>
      <div class="plate-note ${slow ? "is-bad" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "Linux client, 1 ms LAN: <code>write(header); write(body);</code> with Nagle on and delayed ACK on the server. When does the reply arrive?",
      [["1", "About 1 ms"], ["40", "About 40 ms"], ["200", "About 200 ms"]],
      "40",
      "The body waits for an ACK, and the ACK waits for Linux's 40 ms delayed-ACK timer. The 200 ms figure applies to systems with a longer delayed-ACK timer."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.04C</span>`, "Nagle and Delayed ACK: The 40 ms Stall", head, "", body, predict);

    onClick(root, "[data-nm]", (b) => { state.mode = b.dataset.nm; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.mode = "two"; render(); });
  }
  render();
});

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
   Plate 05.07A — One lookup through stub, recursive, root, TLD, authoritative
   ========================================================================= */
const DNS_STEPS = {
  1: { edge: "app", ms: 0, q: "getaddrinfo(api.example.com)", a: "stub resolver forwards it", note: "The application asks the OS. The stub resolver does no walking; it forwards every question to one configured recursive resolver." },
  2: { edge: "stub", ms: 1, q: "api.example.com? (UDP 53)", a: "recursive resolver checks its cache", note: "One small UDP question to the recursive resolver, which does the real work and caches everything it learns." },
  3: { edge: "root", ms: 12, q: "api.example.com?", a: "ask the .com servers (TTL 6 days)", note: "The root server doesn't know the answer. It only delegates: here are the servers for <code>.com</code>." },
  4: { edge: "tld", ms: 21, q: "api.example.com?", a: "ask ns1.example.com (TTL 2 days)", note: "The <code>.com</code> TLD server delegates again, to the authoritative servers for <code>example.com</code>." },
  5: { edge: "auth", ms: 34, q: "api.example.com?", a: "A 93.184.216.34, TTL 300", note: "Only the authoritative server holds the real record. The answer carries a 300-second TTL." },
  6: { edge: "back", ms: 0, q: "answer flows back", a: "93.184.216.34, cached 300 s", note: "The recursive resolver caches the answer for 300 s and returns it. The next lookup from any client behind it costs about a millisecond." },
};
const DNS_MODES = [
  { id: "cold", label: "Cold caches", steps: [1, 2, 3, 4, 5, 6], cache: "empty" },
  { id: "warm", label: "Root + TLD cached", steps: [1, 2, 5, 6], cache: "NS records" },
  { id: "hot", label: "A record cached", steps: [1, 2, 6], cache: "A, TTL left" },
];

registerWidget("net-04-01-resolve", (root) => {
  const state = { mode: "cold", i: 0, pred: null };

  function render() {
    const M = DNS_MODES.find((m) => m.id === state.mode);
    if (state.i >= M.steps.length) state.i = M.steps.length - 1;
    const sid = M.steps[state.i];
    const s = DNS_STEPS[sid];
    const elapsed = M.steps.slice(0, state.i + 1).reduce((a, k) => a + DNS_STEPS[k].ms, 0);
    const total = M.steps.reduce((a, k) => a + DNS_STEPS[k].ms, 0);
    const asked = M.steps.filter((k) => k >= 3 && k <= 5);
    const node = (x, y, w, title, sub, key) => {
      const on = s.edge === key || (s.edge === "back" && key === "rec");
      const skipped = (key === "root" && !M.steps.includes(3)) || (key === "tld" && !M.steps.includes(4)) || (key === "auth" && !M.steps.includes(5));
      return `${box(x, y, w, 46, { fill: on ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: on ? "var(--rubric)" : skipped ? "var(--rule)" : "var(--ink)", sw: on ? 1.5 : 1, dash: skipped })}
        ${tx(x + w / 2, y + 19, title, { size: 10.5, anchor: "middle", bold: true, fill: skipped ? "var(--slate)" : "var(--ink)" })}
        ${tx(x + w / 2, y + 36, sub, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`;
    };
    const edge = (x1, y1, x2, y2, key) => {
      const on = s.edge === key || (s.edge === "back" && (key === "app" || key === "stub"));
      return ln(x1, y1, x2, y2, { stroke: on ? "var(--rubric)" : "var(--rule-strong)", sw: on ? 2.2 : 1.1 });
    };
    const svg = `<svg viewBox="0 0 740 228" role="img" aria-label="Application, stub, recursive resolver, and root, TLD and authoritative servers">
      ${edge(122, 113, 148, 113, "app")}${edge(270, 113, 298, 113, "stub")}
      ${edge(456, 104, 560, 39, "root")}${edge(456, 113, 560, 113, "tld")}${edge(456, 122, 560, 187, "auth")}
      ${node(10, 90, 112, "app", "getaddrinfo", "app")}
      ${node(148, 90, 122, "stub resolver", "OS, resolv.conf", "stub")}
      ${node(298, 90, 158, "recursive", `cache: ${M.cache}`, "rec")}
      ${node(560, 16, 170, "root server", "a.root-servers.net", "root")}
      ${node(560, 90, 170, ".com TLD server", "a.gtld-servers.net", "tld")}
      ${node(560, 164, 170, "authoritative", "ns1.example.com", "auth")}
      ${tx(10, 196, `query:  ${s.q}`, { size: 10.5 })}
      ${tx(10, 216, `answer: ${s.a}`, { size: 10.5, bold: true, fill: sid === 5 || sid === 6 ? "var(--ok)" : "var(--ink)" })}
    </svg>`;

    const last = state.i === M.steps.length - 1;
    const head = detents(DNS_MODES.map((m) => ({ id: m.id, label: m.label })), state.mode, "dm");
    const sub = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.i === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${last ? "disabled" : ""}>Next</button>
      <button type="button" data-nav="reset">Reset</button></div>`;
    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.i + 1} / ${M.steps.length}</span><span>${esc(s.q)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Elapsed", `${elapsed} ms`)}
        ${readout("Whole lookup", `${total} ms`, total > 40 ? "is-warn" : "is-ok")}
        ${readout("Servers the resolver asks", String(asked.length))}
      </div>
      <div class="plate-note ${last ? "is-ok" : ""}">${s.note}</div>`;
    const predict = predictBar(
      state.pred,
      "The recursive resolver still has the root and <code>.com</code> delegations (TTLs of days), but the <code>A</code> record expired. Whom does it ask?",
      [["all", "Root, then TLD, then ns1"], ["auth", "Only ns1.example.com"], ["none", "Nobody: it serves the old answer"]],
      "auth",
      "Cached NS records already say where <code>example.com</code> is served, so the resolver skips straight to the authoritative server: one round trip instead of three."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.07A</span>`, "A DNS Lookup, Cold and Warm", head, sub, body, predict);

    onClick(root, "[data-dm]", (b) => { state.mode = b.dataset.dm; state.i = 0; render(); });
    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.i = a === "reset" ? 0 : a === "next" ? Math.min(state.i + 1, M.steps.length - 1) : Math.max(state.i - 1, 0);
      render();
    });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.mode = "warm"; state.i = 2; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.07B — Failover speed is set by the TTL that was already cached
   ========================================================================= */
const TTL_MODES = [
  { id: "keep", label: "TTL 300", ttl: 300, ageA: 200, ageB: 5 },
  { id: "ahead", label: "Lowered to 30 a day ahead", ttl: 30, ageA: 20, ageB: 5 },
  { id: "during", label: "Lowered to 30 during outage", ttl: 300, ageA: 200, ageB: 5 },
];

registerWidget("net-04-01-ttl", (root) => {
  const state = { mode: "keep", pred: null };

  function render() {
    const M = TTL_MODES.find((m) => m.id === state.mode);
    const X0 = 230;
    const xOf = (t) => X0 + t * 1.42;
    const rows = [
      { label: `resolver A, fetched ${M.ageA} s before`, stale: M.ttl - M.ageA },
      { label: `resolver B, fetched ${M.ageB} s before`, stale: M.ttl - M.ageB },
      { label: "runtime ignoring TTL", stale: null },
    ]
      .map((r, i) => {
        const y = 22 + i * 38;
        const end = r.stale === null ? 330 : r.stale;
        return `${tx(10, y + 15, r.label, { size: 10 })}
          ${box(X0, y, xOf(end) - X0, 22, { fill: "var(--rubric-soft)", stroke: "var(--rubric)" })}
          ${r.stale === null ? "" : box(xOf(end), y, xOf(330) - xOf(end), 22, { fill: "var(--ok-soft)", stroke: "var(--ok)" })}
          ${tx(r.stale !== null && end < 90 ? xOf(end) + 6 : X0 + 6, y + 15, r.stale === null ? "old IP until restart" : `old IP for ${end} s`, { size: 10, bold: true, fill: "var(--rubric)" })}`;
      })
      .join("");
    const ticks = [0, 60, 120, 180, 240, 300]
      .map((t) => `${ln(xOf(t), 136, xOf(t), 141, { stroke: "var(--slate)", sw: 1 })}${tx(xOf(t), 154, `${t} s`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");
    const svg = `<svg viewBox="0 0 740 162" role="img" aria-label="How long each cache keeps returning the dead IP after the record is repointed">
      ${rows}${ln(X0, 136, xOf(330), 136, { stroke: "var(--slate)", sw: 1 })}${ticks}
      ${tx(10, 154, "seconds after repoint", { size: 9.5, fill: "var(--slate)" })}
    </svg>`;
    const worst = Math.max(M.ttl - M.ageA, M.ttl - M.ageB);
    const note =
      state.mode === "keep"
        ? "Each cache keeps the dead IP until its own copy expires. A resolver that refreshed just before the repoint serves it for almost the full 300 s."
        : state.mode === "ahead"
        ? "Every cached copy was fetched under a 30 s TTL, so no cache can hold the old answer for more than 30 s after the repoint."
        : "Lowering the TTL now only affects answers fetched from now on. Copies already cached under the 300 s TTL keep it, so the outage lasts just as long.";
    const head = detents(TTL_MODES.map((m) => ({ id: m.id, label: m.label })), state.mode, "tm");
    const body = `
      <div class="formula-banner"><span>worst stale time ≈ TTL in effect when the cache fetched it</span><span class="formula-result">${worst} s</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${state.mode === "ahead" ? "is-ok" : "is-bad"}">${note} A runtime that caches forever, or a pool holding open connections, ignores the TTL entirely.</div>`;
    const predict = predictBar(
      state.pred,
      "<code>db.example.com</code> has TTL 300. During the outage the operator repoints it and lowers the TTL to 30 at the same moment. Worst-case time clients keep the dead IP?",
      [["30", "About 30 s"], ["300", "About 300 s"], ["0", "None: the change is instant"]],
      "300",
      "Caches that fetched the record in the last five minutes hold a copy stamped with TTL 300, and they don't re-ask until it expires. The new TTL travels only with new answers."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.07B</span>`, "Slow Failover Under a Cached TTL", head, "", body, predict);

    onClick(root, "[data-tm]", (b) => { state.mode = b.dataset.tm; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.mode = "during"; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.07C — ndots:5 and the Kubernetes search list
   ========================================================================= */
const SEARCH = ["default.svc.cluster.local", "svc.cluster.local", "cluster.local"];
const ND_NAMES = [
  { id: "ext", name: "api.example.com" },
  { id: "fqdn", name: "api.example.com." },
  { id: "short", name: "redis" },
];
function ndQueries(name) {
  if (name.endsWith(".")) return [{ q: name.slice(0, -1), r: "answer" }];
  const dots = (name.match(/\./g) || []).length;
  const list = SEARCH.map((d) => `${name}.${d}`);
  if (dots >= 5) return [{ q: name, r: "answer" }];
  if (name === "redis") return [{ q: list[0], r: "answer" }];
  return [...list.map((q) => ({ q, r: "NXDOMAIN" })), { q: name, r: "answer" }];
}

registerWidget("net-04-01-ndots", (root) => {
  const state = { name: "ext", both: true, pred: null };

  function render() {
    const N = ND_NAMES.find((x) => x.id === state.name);
    const qs = ndQueries(N.name);
    const dots = (N.name.replace(/\.$/, "").match(/\./g) || []).length;
    const mult = state.both ? 2 : 1;
    const rows = qs
      .map((r, i) => {
        const y = 34 + i * 30;
        const ok = r.r === "answer";
        return `${box(10, y, 700, 24, { fill: ok ? "var(--ok-soft)" : "var(--bone)", stroke: ok ? "var(--ok)" : "var(--rule)" })}
          ${tx(20, y + 16, `${i + 1}. ${r.q}`, { size: 11 })}
          ${tx(500, y + 16, r.r, { size: 11, bold: true, fill: ok ? "var(--ok)" : "var(--rubric)" })}
          ${tx(700, y + 16, state.both ? "A + AAAA" : "A", { size: 10, anchor: "end", fill: "var(--slate)" })}`;
      })
      .join("");
    const why = N.name.endsWith(".") ? "trailing dot: absolute name, no search list" : `${dots} dots < ndots 5: search list first`;
    const svg = `<svg viewBox="0 0 720 ${42 + qs.length * 30}" role="img" aria-label="DNS queries generated for one name">
      ${tx(10, 20, why, { size: 10.5, fill: "var(--slate)" })}
      ${rows}
    </svg>`;
    const total = qs.length * mult;
    const note =
      state.name === "ext"
        ? "A name with fewer than 5 dots is treated as probably local, so all three cluster search domains are tried first. Each fails with NXDOMAIN before the real name is asked."
        : state.name === "fqdn"
        ? "The trailing dot marks the name as fully qualified, so the resolver skips the search list and asks once."
        : "This is the case <code>ndots:5</code> is built for: a short in-cluster Service name, answered by the first search domain.";
    const head = detents(ND_NAMES.map((x) => ({ id: x.id, label: x.name })), state.name, "nd");
    const sub = toggle("both", state.both, "Query A and AAAA in parallel");
    const body = `
      <div class="formula-banner"><span>${qs.length} name${qs.length > 1 ? "s" : ""} × ${mult} record type${mult > 1 ? "s" : ""}</span><span class="formula-result">${total} queries</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${total > 2 ? "is-warn" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "In a pod with <code>ndots:5</code> and three search domains, how many DNS queries does one lookup of <code>api.example.com</code> send for A and AAAA?",
      [["2", "2"], ["4", "4"], ["8", "8"]],
      "8",
      "Two dots is fewer than five, so three search-domain names fail before <code>api.example.com</code> itself is tried: 4 names, each asked for A and AAAA."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.07C</span>`, "ndots:5 Query Amplification", head, sub, body, predict);

    onClick(root, "[data-nd]", (b) => { state.name = b.dataset.nd; render(); });
    onChange(root, "[data-both]", (v) => { state.both = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.name = "ext"; state.both = true; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.08A — The 2008 YouTube hijack: longest prefix beats AS path
   ========================================================================= */
const HJ_DESTS = [
  { id: "153", ip: "208.65.153.238" },
  { id: "154", ip: "208.65.154.10" },
];

registerWidget("net-04-02-hijack", (root) => {
  const state = { after: false, rpki: false, dest: "153", pred: null };

  function render() {
    const d = HJ_DESTS.find((x) => x.id === state.dest);
    const inHj = state.dest === "153";
    const yt = { prefix: "208.65.152.0/22", path: "2914 36561", len: 22, origin: "AS36561", present: true, valid: true, match: true };
    const hj = { prefix: "208.65.153.0/24", path: "1299 3491 17557", len: 24, origin: "AS17557", present: state.after, valid: false, match: inHj };
    const usable = (r) => r.present && r.match && (r.valid || !state.rpki);
    const win = usable(hj) ? hj : yt;
    const toHj = win === hj;

    const row = (r, y) => {
      const rejected = r.present && state.rpki && !r.valid;
      const isWin = r === win;
      let status;
      if (!r.present) status = "not announced yet";
      else if (rejected) status = "RPKI invalid origin: rejected";
      else status = `${r.origin}${state.rpki ? " · RPKI valid" : ""} · ${r.match ? `matches /${r.len}` : "no match"}`;
      const col = isWin ? (r === hj ? "var(--rubric)" : "var(--ok)") : "var(--rule-strong)";
      return `${box(190, y, 370, 54, { fill: isWin ? (r === hj ? "var(--rubric-soft)" : "var(--ok-soft)") : "var(--bone-elevated)", stroke: col, sw: isWin ? 1.5 : 1, dash: !r.present || rejected })}
        ${tx(202, y + 21, `${r.prefix}  path ${r.path}`, { size: 10.5, bold: isWin, fill: r.present && !rejected ? "var(--ink)" : "var(--slate)" })}
        ${tx(202, y + 41, status, { size: 10, fill: rejected ? "var(--rubric)" : "var(--ink-2)" })}`;
    };
    const svg = `<svg viewBox="0 0 740 186" role="img" aria-label="A router's two routes for YouTube's addresses and where traffic goes">
      <defs>
        <marker id="net-04-02-hijack-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
        <marker id="net-04-02-hijack-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
      </defs>
      ${box(10, 64, 160, 58, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}
      ${tx(90, 86, "router in AS7018", { size: 10.5, anchor: "middle", bold: true })}
      ${tx(90, 106, `dst ${d.ip}`, { size: 10, anchor: "middle" })}
      ${ln(170, 93, 190, 47, { stroke: "var(--rule-strong)", sw: 1 })}${ln(170, 93, 190, 137, { stroke: "var(--rule-strong)", sw: 1 })}
      ${row(yt, 20)}${row(hj, 110)}
      ${box(590, 20, 140, 54, { fill: !toHj ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: !toHj ? "var(--ok)" : "var(--rule-strong)" })}
      ${tx(660, 42, "YouTube", { anchor: "middle", bold: true })}${tx(660, 60, "AS36561", { size: 10, anchor: "middle", fill: "var(--slate)" })}
      ${box(590, 110, 140, 54, { fill: toHj ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: toHj ? "var(--rubric)" : "var(--rule-strong)" })}
      ${tx(660, 132, "Pakistan Telecom", { size: 10.5, anchor: "middle", bold: true })}${tx(660, 150, "AS17557", { size: 10, anchor: "middle", fill: "var(--slate)" })}
      ${toHj ? ln(560, 137, 586, 137, { stroke: "var(--rubric)", sw: 2, marker: "net-04-02-hijack-bad" }) : ln(560, 47, 586, 47, { stroke: "var(--ok)", sw: 2, marker: "net-04-02-hijack-ok" })}
      ${tx(10, 180, `forwarded by longest prefix match: /${win.len}`, { size: 10.5, bold: true, fill: toHj ? "var(--rubric)" : "var(--ok)" })}
    </svg>`;
    let note;
    let cls;
    if (!state.after) { note = "Only YouTube's <code>/22</code> exists, so every address in <code>208.65.152.0</code>–<code>208.65.155.255</code> goes to YouTube."; cls = "is-ok"; }
    else if (toHj) { note = "The leaked <code>/24</code> is more specific than YouTube's <code>/22</code>. BGP's path-length preference never comes into play: forwarding uses the longest matching prefix, so this traffic goes to Pakistan Telecom."; cls = "is-bad"; }
    else if (state.rpki && inHj) { note = "The ROA says only AS36561 may originate <code>208.65.152.0/22</code>, up to <code>/24</code>. The <code>/24</code> arrives with origin AS17557, so a validating router discards it and YouTube keeps its traffic."; cls = "is-ok"; }
    else { note = "This address lies outside the hijacked <code>/24</code>, so only YouTube's <code>/22</code> matches. The hijack took exactly the addresses its prefix covered."; cls = "is-ok"; }
    const head = detents([{ id: "0", label: "Before the leak" }, { id: "1", label: "/24 leaked worldwide" }], state.after ? "1" : "0", "hp");
    const sub = `${detents(HJ_DESTS.map((x) => ({ id: x.id, label: x.ip })), state.dest, "hd")}${toggle("rpki", state.rpki, "Router validates RPKI")}`;
    const body = `<div class="svg-stage">${svg}</div><div class="plate-note ${cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "A router has YouTube's <code>/22</code> with a 2-AS path and the hijacker's <code>/24</code> with a 3-AS path. Where does <code>208.65.153.238</code> go?",
      [["yt", "YouTube: shorter AS path"], ["hj", "The hijacker: longer prefix"], ["both", "Split between both"]],
      "hj",
      "AS path length only ranks routes for the same prefix. These are different prefixes, and forwarding always takes the most specific match, so the <code>/24</code> wins regardless of path."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.08A</span>`, "The YouTube Hijack and RPKI", head, sub, body, predict);

    onClick(root, "[data-hp]", (b) => { state.after = b.dataset.hp === "1"; render(); });
    onClick(root, "[data-hd]", (b) => { state.dest = b.dataset.hd; render(); });
    onChange(root, "[data-rpki]", (v) => { state.rpki = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; Object.assign(state, { after: true, rpki: false, dest: "153" }); render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.08B — CDN hit ratio sets origin load
   ========================================================================= */
const HITS = [99, 95, 80, 20];
const CDN_TOTAL = 100000;

registerWidget("net-04-02-hitratio", (root) => {
  const state = { hit: 95, cookie: false, pred: null };

  function render() {
    const h = state.cookie ? 0 : state.hit;
    const origin = Math.round((CDN_TOTAL * (100 - h)) / 100);
    const edge = CDN_TOTAL - origin;
    const X0 = 130;
    const sc = (v) => (v / CDN_TOTAL) * 560;
    const mult = origin / 5000;
    const bad = mult > 2;
    const svg = `<svg viewBox="0 0 720 132" role="img" aria-label="Requests served at the edge versus sent to the origin">
      ${tx(10, 38, "all requests", { size: 10.5, fill: "var(--slate)" })}
      ${edge ? box(X0, 22, sc(edge), 26, { fill: "var(--ok-soft)", stroke: "var(--ok)" }) : ""}
      ${origin ? box(X0 + sc(edge), 22, Math.max(sc(origin), 2), 26, { fill: "var(--rubric-soft)", stroke: "var(--rubric)" }) : ""}
      ${edge > 15000 ? tx(X0 + 8, 39, `hits ${fmt(edge)}`, { size: 10.5, bold: true, fill: "var(--ok)" }) : ""}
      ${tx(10, 88, "to origin", { size: 10.5, fill: "var(--slate)" })}
      ${box(X0, 72, Math.max(sc(origin), 2), 26, { fill: "var(--rubric-soft)", stroke: "var(--rubric)" })}
      ${tx(sc(origin) > 200 ? X0 + sc(5000) + 8 : X0 + Math.max(sc(origin), sc(5000), 2) + 8, 89, `${fmt(origin)} req/s`, { size: 10.5, bold: true, fill: "var(--rubric)" })}
      ${ln(X0 + sc(5000), 64, X0 + sc(5000), 106, { stroke: "var(--ink)", sw: 1.2, dash: true })}
      ${tx(X0 + sc(5000) + 4, 122, "load at 95%", { size: 9.5, fill: "var(--ink-2)" })}
    </svg>`;
    const note = state.cookie
      ? "A session cookie in the cache key makes every request's key unique. Nothing is ever shared, so every request is a miss and the origin carries the full traffic."
      : `Origin load is the miss traffic: ${100 - h}% of 100,000. Traffic didn't change; only the share the edges absorb did.`;
    const head = detents(HITS.map((x) => ({ id: x, label: `hit ${x}%`, disabled: state.cookie })), state.hit, "hr");
    const sub = toggle("cookie", state.cookie, "Session cookie included in the cache key");
    const body = `
      <div class="formula-banner"><span>origin = 100,000 req/s × (1 − ${(h / 100).toFixed(2)})</span><span class="formula-result">${fmt(origin)} req/s</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">${readout("Served at the edge", `${fmt(edge)} req/s`, "is-ok")}${readout("Origin load vs. 95% hits", `${mult.toFixed(mult < 1 ? 1 : 0)}×`, bad ? "is-bad" : "")}</div>
      <div class="plate-note ${bad ? "is-bad" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "At 100,000 requests per second, a release drops the hit ratio from 95% to 20%. Origin load grows by what factor?",
      [["4", "About 4×"], ["16", "16×"], ["75", "75×"]],
      "16",
      "Origin load is the miss rate times traffic: 5% of 100,000 is 5,000; 80% is 80,000. Misses went from 5% to 80%, a factor of 16."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.08B</span>`, "Hit Ratio Sets Origin Load", head, sub, body, predict);

    onClick(root, "[data-hr]", (b) => { state.hit = Number(b.dataset.hr); render(); });
    onChange(root, "[data-cookie]", (v) => { state.cookie = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.cookie = false; state.hit = 20; render(); });
  }
  render();
});

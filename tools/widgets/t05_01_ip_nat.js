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
function ipToInt(ip) {
  return ip.split(".").reduce((acc, o) => ((acc << 8) | Number(o)) >>> 0, 0);
}
function intToIp(n) {
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
}
function maskOf(p) {
  return p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
}
function fmt(n) {
  return Number(n).toLocaleString("en-US");
}

/* =========================================================================
   Plate 05.01A — Which header fields change at each router hop
   ========================================================================= */
const HOPS = [
  { name: "laptop", ip: "10.0.0.5" },
  { name: "home rtr", ip: "10.0.0.1", full: "The home router" },
  { name: "ISP access", ip: "100.64.0.1", full: "The ISP access router" },
  { name: "ISP core", ip: "72.14.215.85", full: "The ISP core router" },
  { name: "backbone", ip: "108.170.252.1", full: "The backbone router" },
  { name: "server", ip: "93.184.216.34" },
];

function frameOn(link, nat, probe) {
  const natted = nat && link >= 1;
  return {
    srcMac: link === 0 ? "laptop NIC" : `MAC of ${HOPS[link].name}`,
    dstMac: link === 0 ? "3c:22:fb:10:7a:01" : `MAC of ${HOPS[link + 1].name}`,
    srcIp: natted ? "203.0.113.1" : "10.0.0.5",
    dstIp: "93.184.216.34",
    ttl: (probe ? 3 : 64) - link,
    srcPort: natted ? "40001" : "51000",
    dstPort: "443",
  };
}

registerWidget("net-01-01-encap", (root) => {
  const state = { link: 0, nat: false, probe: false, pred: null };

  function render() {
    const maxLink = state.probe ? 2 : 4;
    if (state.link > maxLink) state.link = maxLink;
    const k = state.link;
    const f = frameOn(k, state.nat, state.probe);
    const prev = k > 0 ? frameOn(k - 1, state.nat, state.probe) : null;
    const chg = (key) => prev && prev[key] !== f[key];
    const dropped = state.probe && k === 2;

    const nodeX = (i) => 10 + i * 126;
    const nodes = HOPS.map((h, i) => {
      const on = i === k || i === k + 1;
      const bad = dropped && i === 3;
      return `${box(nodeX(i), 12, 104, 44, { fill: bad ? "var(--rubric-soft)" : on ? "var(--bone-elevated)" : "var(--bone)", stroke: bad ? "var(--rubric)" : on ? "var(--ink)" : "var(--rule-strong)", sw: on || bad ? 1.4 : 1 })}
        ${tx(nodeX(i) + 52, 29, h.name, { size: 10, anchor: "middle", fill: "var(--slate)" })}
        ${tx(nodeX(i) + 52, 46, h.ip, { size: 10.5, anchor: "middle", bold: on })}`;
    }).join("");
    const links = [0, 1, 2, 3, 4]
      .map((i) => ln(nodeX(i) + 104, 34, nodeX(i + 1), 34, { stroke: i === k ? "var(--rubric)" : "var(--rule-strong)", sw: i === k ? 2.4 : 1.2 }))
      .join("");
    const icmp = dropped
      ? `<path d="M${nodeX(3) + 52} 56 L${nodeX(3) + 52} 70 L${nodeX(0) + 52} 70 L${nodeX(0) + 52} 60" fill="none" stroke="var(--rubric)" stroke-width="1.4" stroke-dasharray="5 3" marker-end="url(#net-01-01-encap-arr)"/>
         ${tx(nodeX(1) + 60, 84, "ICMP time exceeded from 72.14.215.85", { size: 10, fill: "var(--rubric)" })}`
      : "";

    const cell = (x, w, y, label, changed) =>
      `${box(x, y + 4, w, 24, { fill: changed ? "var(--rubric-soft)" : "var(--bone)", stroke: changed ? "var(--rubric)" : "var(--rule)" })}
       ${tx(x + 8, y + 20, label, { fill: changed ? "var(--rubric)" : "var(--ink)", bold: changed })}`;
    const layer = (y, name) => `${box(10, y, 740, 32, { fill: "var(--bone-recessed)", stroke: "var(--rule)" })}${tx(20, y + 20, name, { size: 10, bold: true, fill: "var(--slate)" })}`;
    const stack = `
      ${layer(96, "ETHERNET")}
      ${cell(110, 300, 96, `src ${f.srcMac}`, chg("srcMac"))}
      ${cell(420, 322, 96, `dst ${f.dstMac}`, chg("dstMac"))}
      ${layer(132, "IP")}
      ${cell(110, 200, 132, `src ${f.srcIp}`, chg("srcIp"))}
      ${cell(320, 220, 132, `dst ${f.dstIp}`, chg("dstIp"))}
      ${cell(550, 192, 132, `TTL ${f.ttl}${dropped ? " → 0, dropped" : ""}`, chg("ttl") || dropped)}
      ${layer(168, "TCP")}
      ${cell(110, 300, 168, `src port ${f.srcPort}`, chg("srcPort"))}
      ${cell(420, 322, 168, `dst port ${f.dstPort}`, chg("dstPort"))}
      ${layer(204, "HTTP")}
      ${cell(110, 632, 204, "GET / request bytes", false)}`;

    const svg = `<svg viewBox="0 0 760 244" role="img" aria-label="Path of six devices and the frame headers on one link">
      <defs><marker id="net-01-01-encap-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker></defs>
      ${links}${nodes}${icmp}${stack}
    </svg>`;

    let note;
    let cls = "";
    if (dropped) {
      note = "The probe left the laptop with TTL 3. Two routers each subtracted 1, so <code>72.14.215.85</code> receives TTL 1, decrements it to 0, drops the packet, and sends ICMP time exceeded back. That reply is how <code>traceroute</code> learns hop 3.";
      cls = "is-bad";
    } else if (k === 0) {
      note = "The destination is off the local network, so the laptop ARPs for its gateway <code>10.0.0.1</code> and puts the router's MAC in the frame. The destination IP stays <code>93.184.216.34</code>.";
    } else if (k === 4) {
      note = "The server unwraps every layer and hands the HTTP bytes to the socket on port 443. It sees TTL 60: four routers each subtracted 1.";
      cls = "is-ok";
    } else {
      note = `${esc(HOPS[k].full)} strips the incoming frame, decrements TTL, and wraps the same packet in a new frame for the next link.${
        state.nat && k === 1 ? " With source NAT it also rewrites the source to <code>203.0.113.1:40001</code>; no later router touches it." : " IP addresses, ports and HTTP bytes pass through untouched."
      }`;
    }

    const head = detents(
      [0, 1, 2, 3, 4].map((i) => ({ id: i, label: `Link ${i + 1}`, disabled: i > maxLink })),
      k,
      "link"
    );
    const sub = `<div class="lab-controls">${toggle("nat", state.nat, "Home router does source NAT")}${toggle("probe", state.probe, "traceroute probe with TTL 3")}</div>`;
    const body = `<div class="svg-stage">${svg}</div><div class="plate-note ${cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "The router at <code>100.64.0.1</code> forwards the packet onto link 3. Which fields does it rewrite?",
      [["ip", "Source and destination IP"], ["macttl", "Both MACs and the TTL"], ["all", "Every header"]],
      "macttl",
      "A router builds a brand-new Ethernet frame for each link, so both MACs change, and it subtracts 1 from TTL. IP addresses, ports and HTTP bytes ride through; only a NAT device rewrites addresses."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.01A</span>`, "Headers Along the Path", head, sub, body, predict);

    onClick(root, "[data-link]", (b) => { state.link = Number(b.dataset.link); render(); });
    onChange(root, "[data-nat]", (v) => { state.nat = v; render(); });
    onChange(root, "[data-probe]", (v) => { state.probe = v; if (v) state.link = 2; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.probe = false; state.link = 2; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.01B — CIDR membership: AND with the mask, compare with the prefix
   ========================================================================= */
const BLOCKS = [
  { id: "b14", net: "10.20.0.0", p: 14, addrs: ["10.22.7.9", "10.24.0.1", "10.23.255.255"] },
  { id: "b24", net: "192.168.1.0", p: 24, addrs: ["192.168.1.20", "192.168.2.20"] },
  { id: "b16", net: "10.1.0.0", p: 16, addrs: ["10.1.2.9", "10.200.0.1"] },
];

registerWidget("net-01-01-cidr", (root) => {
  const state = { block: "b14", addr: 0, pred: null };

  function render() {
    const b = BLOCKS.find((x) => x.id === state.block);
    if (state.addr >= b.addrs.length) state.addr = 0;
    const addrStr = b.addrs[state.addr];
    const a = ipToInt(addrStr);
    const m = maskOf(b.p);
    const net = ipToInt(b.net);
    const anded = (a & m) >>> 0;
    const inside = anded === net;
    const bit = (n, i) => (n >>> (31 - i)) & 1;
    const bx = (i) => 140 + i * 17 + Math.floor(i / 8) * 8;

    const rows = [
      { y: 14, label: addrStr, n: a },
      { y: 42, label: `mask /${b.p}`, n: m },
      { y: 70, label: "address AND mask", n: anded, cmp: true },
      { y: 98, label: `${b.net}/${b.p}`, n: net },
    ];
    const shade = `<rect x="${bx(0) - 2}" y="8" width="${bx(b.p - 1) + 17 - bx(0) + 4}" height="118" fill="var(--ok-soft)" stroke="none"/>`;
    const cells = rows
      .map((r) => {
        let out = tx(10, r.y + 15, r.label, { size: 10.5, bold: r.cmp, fill: r.cmp ? "var(--ink)" : "var(--ink-2)" });
        for (let i = 0; i < 32; i++) {
          const v = bit(r.n, i);
          const mismatch = r.cmp && i < b.p && v !== bit(net, i);
          out += box(bx(i), r.y, 17, 22, { fill: mismatch ? "var(--rubric-soft)" : "none", stroke: mismatch ? "var(--rubric)" : "var(--rule)" });
          out += tx(bx(i) + 8.5, r.y + 15, String(v), { size: 10.5, anchor: "middle", bold: mismatch || (i < b.p && r.cmp), fill: mismatch ? "var(--rubric)" : i < b.p ? "var(--ink)" : "var(--slate)" });
        }
        return out;
      })
      .join("");
    const octets = [0, 1, 2, 3].map((o) => tx(bx(o * 8) + 68, 142, `octet ${o + 1}`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })).join("");
    const svg = `<svg viewBox="0 0 720 150" role="img" aria-label="Address, mask, masked address and block prefix as 32 bits">${shade}${cells}${octets}</svg>`;

    const size = 2 ** (32 - b.p);
    const last = (net + size - 1) >>> 0;
    const note = inside
      ? `Every one of the first ${b.p} bits of <code>${esc(addrStr)}</code> matches the prefix, so masking it gives <code>${esc(b.net)}</code>: inside the block.`
      : `Masking <code>${esc(addrStr)}</code> gives <code>${esc(intToIp(anded))}</code>, not <code>${esc(b.net)}</code>. The red bits inside the prefix differ, so the address is outside the block.`;

    const head = detents(BLOCKS.map((x) => ({ id: x.id, label: `${x.net}/${x.p}` })), state.block, "blk");
    const sub = detents(b.addrs.map((x, i) => ({ id: i, label: x })), state.addr, "addr");
    const body = `
      <div class="formula-banner"><span>2^(32 − ${b.p}) addresses</span><span class="formula-result">${fmt(size)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Mask", intToIp(m))}
        ${readout("Range", `${b.net} – ${intToIp(last)}`)}
        ${readout("Masked address", intToIp(anded))}
        ${readout("Verdict", inside ? "inside" : "outside", inside ? "is-ok" : "is-bad")}
      </div>
      <div class="plate-note ${inside ? "is-ok" : "is-bad"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "Is <code>10.23.255.255</code> inside <code>10.20.0.0/14</code>?",
      [["yes", "Inside"], ["no", "Outside"]],
      "yes",
      "A /14 fixes the top 6 bits of the second octet. 23 is <code>000101 11</code> and 20 is <code>000101 00</code>; the top 6 bits match, so the address masks to <code>10.20.0.0</code>. It is the last address of the block."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.01B</span>`, "CIDR Membership by Bit Mask", head, sub, body, predict);

    onClick(root, "[data-blk]", (el) => { state.block = el.dataset.blk; state.addr = 0; render(); });
    onClick(root, "[data-addr]", (el) => { state.addr = Number(el.dataset.addr); render(); });
    onClick(root, "[data-pred]", (el) => { state.pred = el.dataset.pred; state.block = "b14"; state.addr = 2; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.01C — Longest prefix match in a forwarding table
   ========================================================================= */
const ROUTES = [
  { prefix: "0.0.0.0", p: 0, hop: "ISP uplink" },
  { prefix: "10.0.0.0", p: 8, hop: "Core router" },
  { prefix: "10.1.0.0", p: 16, hop: "Data center A" },
  { prefix: "10.1.2.0", p: 24, hop: "Rack switch 7" },
];
const LPM_DESTS = ["10.1.2.9", "10.1.9.9", "10.200.0.1", "8.8.8.8"];

registerWidget("net-01-01-lpm", (root) => {
  const state = { dest: 0, withdrawn: false, pred: null };

  function render() {
    const d = ipToInt(LPM_DESTS[state.dest]);
    const rows = ROUTES.map((r, i) => {
      const gone = state.withdrawn && i === 3;
      const match = !gone && ((d & maskOf(r.p)) >>> 0) === ipToInt(r.prefix);
      return { ...r, gone, match };
    });
    const win = rows.filter((r) => r.match).reduce((best, r) => (!best || r.p > best.p ? r : best), null);

    const rowSvg = rows
      .map((r, i) => {
        const y = 50 + i * 32;
        const isWin = r === win;
        const fill = isWin ? "var(--ok-soft)" : r.gone ? "var(--bone)" : "var(--bone-elevated)";
        const stroke = isWin ? "var(--ok)" : r.gone ? "var(--rule)" : "var(--rule-strong)";
        const status = r.gone ? "withdrawn" : !r.match ? "no match" : isWin ? `longest match: /${r.p}` : `match, /${r.p}`;
        return `${box(10, y, 700, 28, { fill, stroke, sw: isWin ? 1.5 : 1, dash: r.gone })}
          ${tx(22, y + 18, `${r.prefix}/${r.p}`, { bold: isWin, fill: r.gone ? "var(--slate)" : "var(--ink)" })}
          ${tx(250, y + 18, `→ ${r.hop}`, { fill: r.gone ? "var(--slate)" : "var(--ink-2)" })}
          ${tx(470, y + 18, status, { bold: isWin, fill: isWin ? "var(--ok)" : r.match ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");
    const svg = `<svg viewBox="0 0 720 206" role="img" aria-label="Forwarding table with matching rows and the longest match">
      ${tx(10, 22, `destination ${LPM_DESTS[state.dest]}`, { size: 12, bold: true })}
      ${tx(22, 44, "prefix", { size: 9.5, fill: "var(--slate)" })}${tx(250, 44, "next hop", { size: 9.5, fill: "var(--slate)" })}${tx(470, 44, "result", { size: 9.5, fill: "var(--slate)" })}
      ${rowSvg}
      ${tx(10, 200, `sent to ${win.hop}`, { size: 12, bold: true, fill: "var(--ok)" })}
    </svg>`;
    const matching = rows.filter((r) => r.match).map((r) => `/${r.p}`).join(", ");
    const note = `Matching prefixes: ${esc(matching)}. The router takes the most specific one, <code>/${win.p}</code>.${
      win.p === 0 ? " The default route fixes zero bits, so it wins only when nothing else matches." : ""
    }${state.withdrawn && state.dest === 0 ? " With the /24 gone, the next most specific route catches the traffic." : ""}`;

    const head = detents(LPM_DESTS.map((x, i) => ({ id: i, label: x })), state.dest, "dest");
    const sub = toggle("wd", state.withdrawn, "Withdraw 10.1.2.0/24");
    const body = `<div class="svg-stage">${svg}</div><div class="plate-note">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "The <code>/24</code> route is withdrawn. Where does a packet for <code>10.1.2.9</code> go?",
      [["drop", "Dropped: no route"], ["dca", "Data center A"], ["isp", "ISP uplink"]],
      "dca",
      "The address still matches <code>/0</code>, <code>/8</code> and <code>/16</code>. Longest prefix match falls back to the most specific survivor, <code>10.1.0.0/16</code>."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.01C</span>`, "Longest Prefix Match", head, sub, body, predict);

    onClick(root, "[data-dest]", (el) => { state.dest = Number(el.dataset.dest); render(); });
    onChange(root, "[data-wd]", (v) => { state.withdrawn = v; render(); });
    onClick(root, "[data-pred]", (el) => { state.pred = el.dataset.pred; state.withdrawn = true; state.dest = 0; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.02A — Source-port exhaustion: rate × 60 s TIME_WAIT vs the range
   ========================================================================= */
const RATES = [100, 300, 470, 600];

registerWidget("net-01-02-ports", (root) => {
  const state = { rate: 470, ips: false, wide: false, pool: false, pred: null };

  function render() {
    const perIp = state.wide ? 64512 : 28232;
    const cap = perIp * (state.ips ? 2 : 1);
    const need = state.pool ? 200 : state.rate * 60;
    const ceiling = Math.floor(cap / 60);
    const fails = need > cap;
    const tight = !fails && need > cap * 0.95;
    const scale = (v) => (v / 130000) * 560;
    const x0 = 140;

    const ticks = [0, 32000, 64000, 96000, 128000]
      .map((t) => `${ln(x0 + scale(t), 118, x0 + scale(t), 124, { stroke: "var(--slate)", sw: 1 })}${tx(x0 + scale(t), 138, t === 0 ? "0" : `${t / 1000}k`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");
    const svg = `<svg viewBox="0 0 720 146" role="img" aria-label="Ports needed versus ports available">
      ${tx(10, 38, "ports available", { size: 10.5, fill: "var(--slate)" })}
      ${box(x0, 22, Math.max(scale(cap), 2), 26, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}
      ${tx(x0 + 8, 39, fmt(cap), { size: 10.5, bold: true })}
      ${tx(10, 88, "ports needed", { size: 10.5, fill: "var(--slate)" })}
      ${box(x0, 72, Math.max(scale(need), 2), 26, { fill: fails ? "var(--rubric-soft)" : tight ? "var(--warn-soft)" : "var(--ok-soft)", stroke: fails ? "var(--rubric)" : tight ? "var(--warn)" : "var(--ok)" })}
      ${tx(x0 + Math.max(scale(need), 2) + 8, 89, fmt(need), { size: 10.5, bold: true, fill: fails ? "var(--rubric)" : "var(--ink)" })}
      ${ln(x0 + scale(cap), 14, x0 + scale(cap), 106, { stroke: "var(--ink)", sw: 1.2, dash: true })}
      ${ln(x0, 118, x0 + 560, 118, { stroke: "var(--slate)", sw: 1 })}
      ${ticks}
    </svg>`;

    const formula = state.pool
      ? `<span>200 pooled connections, no churn</span><span class="formula-result">200 ports</span>`
      : `<span>${fmt(state.rate)} conn/s × 60 s TIME_WAIT</span><span class="formula-result">${fmt(need)} ports</span>`;
    let note;
    let cls;
    if (state.pool) {
      note = "The 200 workers keep their connections open and reuse them. No connection closes, so nothing enters <code>TIME_WAIT</code> and the port count stays at 200 whatever the query rate.";
      cls = "is-ok";
    } else if (fails) {
      note = `Every port in the range is in use or parked in <code>TIME_WAIT</code>. The next <code>connect()</code> fails with <code>EADDRNOTAVAIL</code> before any packet leaves the VM.`;
      cls = "is-bad";
    } else if (tight) {
      note = `The range is ${((need / cap) * 100).toFixed(1)}% full. This is the 470 conn/s edge: any burst tips it into <code>EADDRNOTAVAIL</code>.`;
      cls = "is-warn";
    } else {
      note = `Headroom: the ceiling with this setup is ${fmt(ceiling)} new connections per second.`;
      cls = "is-ok";
    }

    const head = detents(RATES.map((r) => ({ id: r, label: `${r}/s`, disabled: state.pool })), state.rate, "rate");
    const sub = `<div class="lab-controls">${toggle("ips", state.ips, "Second source IP")}${toggle("wide", state.wide, "Range 1024–65535")}${toggle("pool", state.pool, "Connection pool, keep-alive")}</div>`;
    const body = `
      <div class="formula-banner">${formula}</div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Ports per source IP", fmt(perIp))}
        ${readout("Ceiling", `${fmt(ceiling)} new conn/s`)}
        ${readout("connect()", fails ? "EADDRNOTAVAIL" : "succeeds", fails ? "is-bad" : "is-ok")}
      </div>
      <div class="plate-note ${cls}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "One source IP, default range, 600 new connections per second to <code>10.2.0.9:5432</code>. What does <code>connect()</code> do?",
      [["slow", "Succeeds, just slower"], ["eaddr", "Fails: EADDRNOTAVAIL"], ["refused", "Fails: ECONNREFUSED"]],
      "eaddr",
      "600 × 60 s = 36,000 ports would be parked or in use, more than the 28,232 in the range. The kernel has no source port to give the new 5-tuple, so it fails locally; the backend never sees the attempt."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.02A</span>`, "Source Ports Parked in TIME_WAIT", head, sub, body, predict);

    onClick(root, "[data-rate]", (el) => { state.rate = Number(el.dataset.rate); render(); });
    onChange(root, "[data-ips]", (v) => { state.ips = v; render(); });
    onChange(root, "[data-wide]", (v) => { state.wide = v; render(); });
    onChange(root, "[data-pool]", (v) => { state.pool = v; render(); });
    onClick(root, "[data-pred]", (el) => {
      state.pred = el.dataset.pred;
      Object.assign(state, { rate: 600, ips: false, wide: false, pool: false });
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 05.02B — Path MTU discovery and the MTU black hole
   ========================================================================= */
const MTU_MODES = {
  blocked: [
    { dir: "both", label: "SYN, SYN-ACK, ACK (MSS 1,460)", size: 60, fate: "ok", note: "The handshake packets are tiny. The connection opens normally." },
    { dir: "c2s", label: "GET /file", size: 300, fate: "ok", note: "The 300-byte request fits every link." },
    { dir: "s2c", label: "response headers", size: 400, fate: "ok", note: "Small response headers arrive. So far everything looks healthy." },
    { dir: "s2c", label: "data segment, DF set", size: 1500, fate: "drop", icmp: "blocked", note: "The tunnel's next link carries at most 1,450 bytes and DF forbids splitting, so the router drops the packet and sends ICMP fragmentation needed. The firewall drops that ICMP." },
    { dir: "s2c", label: "retransmit, DF set", size: 1500, fate: "drop", icmp: "blocked", note: "The server never learned the smaller MTU, so it resends the same 1,500-byte packet. It dies the same way." },
    { dir: "none", label: "client waits", size: 0, fate: "stall", note: "The download hangs until a timeout. Small requests still work, which makes it look like an application bug." },
  ],
  icmp: [
    null, null, null,
    { dir: "s2c", label: "data segment, DF set", size: 1500, fate: "drop", icmp: "ok", note: "The router drops the 1,500-byte packet and sends ICMP type 3 code 4 carrying MTU 1,450. This time the firewall lets it through." },
    { dir: "s2c", label: "retransmit at 1,450 B", size: 1450, fate: "ok", note: "The server lowers its packet size for this destination and retransmits. The packet fits the tunnel." },
    { dir: "s2c", label: "rest of the 2 MB file", size: 1450, fate: "ok", note: "Path MTU discovery cost one dropped packet and one round trip. Every later segment fits." },
  ],
  clamp: [
    { dir: "both", label: "handshake: MSS 1,460 → 1,410", size: 60, fate: "ok", note: "The tunnel endpoint rewrites the MSS option in the passing SYN packets from 1,460 to 1,410." },
    null, null,
    { dir: "s2c", label: "data: 1,410 + 40 header", size: 1450, fate: "ok", note: "The server never puts more than 1,410 payload bytes in a segment, so full packets are 1,450 bytes and fit the tunnel." },
    { dir: "s2c", label: "next segment", size: 1450, fate: "ok", note: "No packet is ever too big, so PMTUD and its ICMP message are never needed." },
    { dir: "s2c", label: "rest of the 2 MB file", size: 1450, fate: "ok", note: "The download completes even though the firewall still drops ICMP." },
  ],
};
function mtuStep(mode, i) {
  return MTU_MODES[mode][i] || MTU_MODES.blocked[i];
}

registerWidget("net-01-02-pmtud", (root) => {
  const state = { mode: "blocked", step: 0, pred: null };

  function render() {
    const s = mtuStep(state.mode, state.step);
    const X = { server: 60, fw: 260, tun: 470, client: 680 };
    const col = (x, name, sub) =>
      `${box(x - 6, 44, 12, 104, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}${tx(x, 20, name, { anchor: "middle", bold: true, size: 11 })}${tx(x, 34, sub, { anchor: "middle", size: 9.5, fill: "var(--slate)" })}`;
    let pkt = "";
    const drop = (x, y) => `${ln(x - 7, y - 7, x + 7, y + 7, { stroke: "var(--rubric)", sw: 2 })}${ln(x - 7, y + 7, x + 7, y - 7, { stroke: "var(--rubric)", sw: 2 })}`;
    if (s.dir === "s2c") {
      const end = s.fate === "drop" ? X.tun - 10 : X.client - 8;
      pkt = `${ln(X.server + 8, 80, end, 80, { stroke: s.fate === "drop" ? "var(--rubric)" : "var(--ok)", sw: 2, marker: s.fate === "drop" ? "" : "net-01-02-pmtud-ok" })}${s.fate === "drop" ? drop(X.tun - 2, 80) : ""}`;
    } else if (s.dir === "c2s") {
      pkt = ln(X.client - 8, 80, X.server + 8, 80, { stroke: "var(--ok)", sw: 2, marker: "net-01-02-pmtud-ok" });
    } else if (s.dir === "both") {
      pkt = `${ln(X.client - 8, 72, X.server + 8, 72, { stroke: "var(--ok)", sw: 1.6, marker: "net-01-02-pmtud-ok" })}${ln(X.server + 8, 86, X.client - 8, 86, { stroke: "var(--ok)", sw: 1.6, marker: "net-01-02-pmtud-ok" })}`;
    } else {
      pkt = tx(370, 84, "no packets get through", { anchor: "middle", fill: "var(--rubric)", bold: true });
    }
    const label = s.dir === "none" ? "" : tx(365, 64, s.label, { anchor: "middle", size: 10.5, bold: true });
    let icmp = "";
    if (s.icmp) {
      const ok = s.icmp === "ok";
      icmp = `${ln(X.tun - 8, 124, ok ? X.server + 8 : X.fw + 10, 124, { stroke: ok ? "var(--warn)" : "var(--rubric)", sw: 1.5, dash: true, marker: ok ? "net-01-02-pmtud-icmp" : "" })}
        ${ok ? "" : drop(X.fw + 2, 124)}
        ${tx(365, 116, "ICMP frag needed, MTU 1,450", { anchor: "middle", size: 10, fill: ok ? "var(--warn)" : "var(--rubric)" })}`;
    }
    const gx = (b) => 120 + b * 0.35;
    const gauge = s.size
      ? `${box(gx(0), 168, gx(s.size) - gx(0), 16, { fill: s.size > 1450 ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: s.size > 1450 ? "var(--rubric)" : "var(--ok)" })}`
      : "";
    const svg = `<svg viewBox="0 0 740 222" role="img" aria-label="Server, firewall, tunnel router and client with the current packet">
      <defs>
        <marker id="net-01-02-pmtud-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
        <marker id="net-01-02-pmtud-icmp" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--warn)" stroke-width="1.4"/></marker>
      </defs>
      ${col(X.server, "server", "sends the file")}
      ${col(X.fw, "firewall", state.mode === "icmp" ? "allows ICMP 3/4" : "drops all ICMP")}
      ${col(X.tun, "tunnel router", state.mode === "clamp" ? "MTU 1,450, clamps MSS" : "next link MTU 1,450")}
      ${col(X.client, "client", "downloads 2 MB")}
      ${pkt}${label}${icmp}
      ${tx(10, 180, s.size ? `size ${fmt(s.size)} B` : "no packet", { size: 10, fill: "var(--slate)" })}
      ${ln(gx(0), 186, gx(1600), 186, { stroke: "var(--slate)", sw: 1 })}
      ${gauge}
      ${ln(gx(1450), 160, gx(1450), 192, { stroke: "var(--ink)", sw: 1.2, dash: true })}
      ${tx(gx(1450) - 4, 204, "1,450", { size: 9.5, anchor: "end", fill: "var(--ink)" })}
      ${ln(gx(1500), 160, gx(1500), 192, { stroke: "var(--slate)", sw: 1 })}
      ${tx(gx(1500) + 4, 204, "1,500", { size: 9.5, fill: "var(--slate)" })}
      ${tx(gx(0), 204, "0", { size: 9.5, anchor: "middle", fill: "var(--slate)" })}
    </svg>`;
    const cls = s.fate === "drop" ? (s.icmp === "ok" ? "is-warn" : "is-bad") : s.fate === "stall" ? "is-bad" : state.step >= 3 ? "is-ok" : "";

    const head = `<div class="lab-controls">${detents(
      [{ id: "blocked", label: "ICMP blocked" }, { id: "icmp", label: "ICMP allowed" }, { id: "clamp", label: "MSS clamping" }],
      state.mode,
      "mode"
    )}</div>`;
    const sub = detents([0, 1, 2, 3, 4, 5].map((i) => ({ id: i, label: `Step ${i + 1}` })), state.step, "step");
    const body = `<div class="svg-stage">${svg}</div><div class="plate-note ${cls}">${s.note}</div>`;
    const predict = predictBar(
      state.pred,
      "The path MTU is 1,450 and a firewall drops all ICMP. Which packet is the first to fail?",
      [["syn", "The handshake"], ["get", "The GET request"], ["data", "The first full data segment"]],
      "data",
      "Only packets larger than 1,450 bytes are dropped, and the ICMP message that would report it never returns. The handshake, the request and small headers all fit, so the first full 1,500-byte segment is the first casualty."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.02B</span>`, "Path MTU Discovery and the Black Hole", head, sub, body, predict);

    onClick(root, "[data-mode]", (el) => { state.mode = el.dataset.mode; render(); });
    onClick(root, "[data-step]", (el) => { state.step = Number(el.dataset.step); render(); });
    onClick(root, "[data-pred]", (el) => { state.pred = el.dataset.pred; state.mode = "blocked"; state.step = 3; render(); });
  }
  render();
});

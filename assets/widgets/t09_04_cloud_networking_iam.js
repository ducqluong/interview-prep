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

function Path(d, stroke, o = {}) {
  return `<path d="${d}" fill="none" stroke="${stroke || "var(--ink)"}" stroke-width="${o.w || 1.4}"${o.dash ? ' stroke-dasharray="4 3"' : ""}${o.marker ? ` marker-end="url(#${o.marker})"` : ""}/>`;
}

function markerDef(id, color) {
  return `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
    <path d="M0 1L7 4L0 7" fill="none" stroke="${color}" stroke-width="1.4"/>
  </marker>`;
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

/* =========================================================================
   Plate 09.07A — VPC CIDR Planning and Peering Overlap
   ========================================================================= */
const CIDR_PLANS = {
  overlap: {
    label: "Both 10.0.0.0/16",
    a: { name: "prod us-east-1", cidr: "10.0.0.0/16", x: 20, w: 160 },
    b: { name: "prod us-west-2", cidr: "10.0.0.0/16", x: 20, w: 160 },
    c: null,
    clash: { x: 20, w: 160, label: "COLLISION: 10.0.0.0/16" },
    canPeer: false,
    dstIp: "10.0.1.9",
    note: ["Both VPCs own <code>10.0.0.0/16</code>. A packet addressed to <code>10.0.1.9</code> already matches VPC-A's immutable <code>local</code> route, so the peering route cannot be added.", "is-bad"],
  },
  partial: {
    label: "Subset 10.0.128.0/17",
    a: { name: "prod us-east-1", cidr: "10.0.0.0/16", x: 20, w: 160 },
    b: { name: "prod us-west-2", cidr: "10.0.128.0/17", x: 100, w: 80 },
    c: null,
    clash: { x: 100, w: 80, label: "OVERLAP /17" },
    canPeer: false,
    dstIp: "10.0.130.5",
    note: ["Even a partial overlap breaks peering: <code>10.0.128.0/17</code> sits inside <code>10.0.0.0/16</code>, leaving addresses like <code>10.0.130.5</code> ambiguous between both VPCs.", "is-bad"],
  },
  disjoint: {
    label: "Disjoint /16 plan",
    a: { name: "prod us-east-1", cidr: "10.10.0.0/16", x: 180, w: 160 },
    b: { name: "prod us-west-2", cidr: "10.20.0.0/16", x: 340, w: 160 },
    c: { name: "staging", cidr: "10.30.0.0/16", x: 500, w: 160 },
    clash: null,
    canPeer: true,
    dstIp: "10.20.1.9",
    note: ["Non-overlapping blocks (<code>10.10.0.0/16</code>, <code>10.20.0.0/16</code>, <code>10.30.0.0/16</code>) give every destination IP one unambiguous owner, so peering routes install cleanly.", "is-ok"],
  },
};

const CIDR_SLOTS = [
  [20, "10.0.0.0/16"],
  [180, "10.10.0.0/16"],
  [340, "10.20.0.0/16"],
  [500, "10.30.0.0/16"],
];

registerWidget("ops-04-01-cidr-peering", (root) => {
  const state = { plan: "overlap", crossRegion: true };

  function render() {
    const p = CIDR_PLANS[state.plan];
    const rtt = state.crossRegion ? "30–150 ms" : "~1–2 ms";
    const scopeLbl = state.crossRegion ? "us-east-1 ↔ us-west-2" : "AZ-a ↔ AZ-b (same region)";

    let svg = `<svg viewBox="0 0 680 240" role="img" aria-label="VPC CIDR address space map and peering route table">
      <defs>
        ${markerDef("ops-04-01-cidr-ok", "var(--ok)")}
        ${markerDef("ops-04-01-cidr-bad", "var(--rubric)")}
      </defs>`;

    /* Address space slots */
    CIDR_SLOTS.forEach(([x, lbl]) => {
      svg += R(x, 26, 160, 74, "var(--bone)", "var(--rule)");
      svg += T(x + 80, 18, lbl, { size: 10, fill: "var(--slate)", anchor: "middle" });
    });

    /* VPC-A bar */
    svg += R(p.a.x + 2, 32, p.a.w - 4, 24, "var(--bone-elevated)", "var(--ink)");
    svg += T(p.a.x + p.a.w / 2, 48, `VPC-A ${p.a.cidr}`, { size: 10, weight: 600, anchor: "middle" });

    /* VPC-B bar */
    const bStroke = p.canPeer ? "var(--ok)" : "var(--rubric)";
    const bFill = p.canPeer ? "var(--ok-soft)" : "var(--rubric-soft)";
    svg += R(p.b.x + 2, 66, p.b.w - 4, 24, bFill, bStroke);
    svg += T(p.b.x + p.b.w / 2, 82, p.b.w < 100 ? "VPC-B /17" : `VPC-B ${p.b.cidr}`, { size: 10, weight: 600, fill: bStroke, anchor: "middle" });

    /* VPC-C staging bar when disjoint */
    if (p.c) {
      svg += R(p.c.x + 2, 49, p.c.w - 4, 24, "var(--bone-recessed)", "var(--slate)");
      svg += T(p.c.x + p.c.w / 2, 65, `Staging ${p.c.cidr}`, { size: 10, fill: "var(--slate)", anchor: "middle" });
    }

    /* Clash highlight */
    if (p.clash) {
      svg += R(p.clash.x, 26, p.clash.w, 74, "none", "var(--rubric)", true);
      svg += T(p.clash.x + p.clash.w / 2, 114, p.clash.label, { size: 10, weight: 600, fill: "var(--rubric)", anchor: "middle" });
    } else {
      svg += T(340, 114, "DISJOINT ADDRESS SPACE: PEERING ALLOWED", { size: 10, weight: 600, fill: "var(--ok)", anchor: "middle" });
    }

    /* Route table + Peering link + Peer VPC */
    svg += R(20, 126, 270, 102, "var(--bone-elevated)", "var(--ink)");
    svg += T(32, 145, "VPC-A ROUTE TABLE", { size: 10, fill: "var(--slate)", weight: 600 });
    svg += T(32, 168, `${p.a.cidr}  →  local`, { size: 10.5 });
    svg += T(32, 190, `${p.b.cidr}  →  ${p.canPeer ? "pcx-01" : "REJECTED"}`, {
      size: 10.5,
      weight: 600,
      fill: p.canPeer ? "var(--ok)" : "var(--rubric)",
    });
    svg += T(32, 214, `dst ${p.dstIp} → ${p.canPeer ? "peered to VPC-B" : "trapped in local"}`, {
      size: 10,
      fill: p.canPeer ? "var(--ok)" : "var(--rubric)",
    });

    svg += Ln(290, 177, 388, 177, p.canPeer ? "var(--ok)" : "var(--rubric)", {
      w: 1.6,
      dash: !p.canPeer,
      marker: p.canPeer ? "ops-04-01-cidr-ok" : "ops-04-01-cidr-bad",
    });
    svg += T(340, 168, p.canPeer ? "pcx-01 ACTIVE" : "BLOCKED", {
      size: 10,
      weight: 600,
      fill: p.canPeer ? "var(--ok)" : "var(--rubric)",
      anchor: "middle",
    });
    svg += T(340, 194, p.canPeer ? rtt : "ambiguous IP", {
      size: 10,
      fill: p.canPeer ? "var(--slate)" : "var(--rubric)",
      anchor: "middle",
    });

    svg += R(390, 126, 270, 102, p.canPeer ? "var(--ok-soft)" : "var(--bone)", p.canPeer ? "var(--ok)" : "var(--rule-strong)");
    svg += T(402, 145, `VPC-B (${state.crossRegion ? "US-WEST-2" : "US-EAST-1"})`, { size: 10, fill: "var(--slate)", weight: 600 });
    svg += T(402, 168, `CIDR: ${p.b.cidr}`, { size: 10.5, weight: 600 });
    svg += T(402, 190, "Subnets: AZ-a + AZ-b (1 AZ/subnet)", { size: 10, fill: "var(--ink-2)" });
    svg += T(402, 214, `Link RTT: ${rtt}`, { size: 10, fill: "var(--slate)" });

    svg += `</svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Peering status", p.canPeer ? "ACTIVE (pcx-01)" : "REJECTED (overlap)", p.canPeer ? "is-ok" : "is-bad"],
        ["Target lookup", `${p.dstIp} → ${p.canPeer ? "pcx-01" : "local (wrong VPC)"}`, p.canPeer ? "is-ok" : "is-bad"],
        ["Network scope", scopeLbl],
        ["Typical RTT", rtt],
      ])}
      <div class="plate-note ${p.note[1]}">${p.note[0]}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.07A</span>',
      "VPC CIDR Planning and Peering Ambiguity",
      group("plan", Object.entries(CIDR_PLANS).map(([k, v]) => [k, v.label]), state.plan),
      group("scope", [["region", "Cross-region (30–150 ms)"], ["az", "Intra-region AZ (~1–2 ms)"]], state.crossRegion ? "region" : "az"),
      body
    );

    onClick(root, "plan", (v) => { state.plan = v; render(); });
    onClick(root, "scope", (v) => { state.crossRegion = v === "region"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.07B — Subnets, Route Tables, IGW, NAT Gateway, and VPC Endpoints
   ========================================================================= */
const FLOW_LABELS = [
  ["inbound", "Inbound HTTPS"],
  ["outbound", "Outbound Stripe"],
  ["unsolicited", "Unsolicited → NAT"],
  ["s3", "Pull image (S3/ECR)"],
];

registerWidget("ops-04-01-vpc-routing", (root) => {
  const state = { flow: "inbound", vpce: false, pred: null };

  function render() {
    const f = state.flow;
    const vpce = state.vpce;
    const s3Backbone = f === "s3" && vpce;
    const s3ViaNat = f === "s3" && !vpce;

    let svg = `<svg viewBox="0 0 680 264" role="img" aria-label="VPC public, private app, and isolated data subnet packet routing">
      <defs>
        ${markerDef("ops-04-01-rt-ok", "var(--ok)")}
        ${markerDef("ops-04-01-rt-warn", "var(--warn)")}
        ${markerDef("ops-04-01-rt-bad", "var(--rubric)")}
        ${markerDef("ops-04-01-rt-ink", "var(--ink)")}
      </defs>`;

    /* External nodes */
    const inetHot = f === "inbound" || f === "outbound" || f === "unsolicited" || s3ViaNat;
    svg += R(16, 44, 94, 44, inetHot ? "var(--bone-elevated)" : "var(--bone)", inetHot ? "var(--ink)" : "var(--rule-strong)");
    svg += T(63, 63, "Internet", { size: 10.5, weight: 600, anchor: "middle" });
    svg += T(63, 79, f === "outbound" ? "Stripe API" : s3ViaNat ? "S3 / ECR pub" : "Clients", { size: 9.5, fill: "var(--slate)", anchor: "middle" });

    svg += R(16, 120, 94, 44, inetHot ? "var(--bone-elevated)" : "var(--bone)", inetHot ? "var(--ink)" : "var(--rule-strong)");
    svg += T(63, 139, "IGW", { size: 10.5, weight: 600, anchor: "middle" });
    svg += T(63, 155, "igw-01", { size: 9.5, fill: "var(--slate)", anchor: "middle" });

    /* VPC outer frame */
    svg += R(132, 12, 532, 240, "var(--bone)", "var(--rule-strong)");
    svg += T(144, 29, "VPC 10.0.0.0/16 · AZ-a", { size: 10, fill: "var(--slate)", weight: 600 });

    /* Public subnet */
    svg += R(144, 40, 156, 200, "var(--bone-recessed)", "var(--rule-strong)");
    svg += T(154, 56, "PUBLIC SUBNET", { size: 9.5, fill: "var(--slate)", weight: 600 });
    const albTone = f === "inbound" ? "ok" : "";
    svg += R(156, 68, 132, 46, albTone ? "var(--ok-soft)" : "var(--bone-elevated)", albTone ? "var(--ok)" : "var(--ink)");
    svg += T(222, 87, "ALB (L7)", { size: 10.5, weight: 600, anchor: "middle", fill: albTone ? "var(--ok)" : "var(--ink)" });
    svg += T(222, 104, "public IP · :443", { size: 9.5, fill: "var(--slate)", anchor: "middle" });

    const natTone = f === "outbound" ? "ok" : f === "unsolicited" ? "bad" : s3ViaNat ? "warn" : "";
    const natFill = natTone === "ok" ? "var(--ok-soft)" : natTone === "bad" ? "var(--rubric-soft)" : natTone === "warn" ? "var(--warn-soft)" : "var(--bone-elevated)";
    const natStroke = natTone === "ok" ? "var(--ok)" : natTone === "bad" ? "var(--rubric)" : natTone === "warn" ? "var(--warn)" : "var(--ink)";
    svg += R(156, 138, 132, 52, natFill, natStroke);
    svg += T(222, 156, "NAT Gateway", { size: 10.5, weight: 600, anchor: "middle", fill: natTone ? natStroke : "var(--ink)" });
    svg += T(222, 173, f === "unsolicited" ? "DROP: no conn" : s3ViaNat ? "per-GB fee!" : "EIP 54.18.2.9", {
      size: 9.5,
      weight: f === "unsolicited" || s3ViaNat ? 600 : 400,
      fill: natTone ? natStroke : "var(--slate)",
      anchor: "middle",
    });
    svg += T(154, 212, "RT: 0.0.0.0/0 → IGW", { size: 9.5, fill: "var(--slate)" });
    svg += T(154, 228, "10.0.0.0/16 → local", { size: 9.5, fill: "var(--slate)" });

    /* Private App subnet */
    svg += R(316, 40, 160, 200, "var(--bone-recessed)", "var(--rule-strong)");
    svg += T(326, 56, "PRIVATE APP SUBNET", { size: 9.5, fill: "var(--slate)", weight: 600 });
    const appActive = f !== "unsolicited";
    const appStroke = f === "inbound" || f === "outbound" || s3Backbone ? "var(--ok)" : s3ViaNat ? "var(--warn)" : "var(--ink)";
    const appFill = f === "inbound" || f === "outbound" || s3Backbone ? "var(--ok-soft)" : s3ViaNat ? "var(--warn-soft)" : "var(--bone-elevated)";
    svg += R(328, 102, 136, 52, appActive ? appFill : "var(--bone-elevated)", appActive ? appStroke : "var(--rule-strong)");
    svg += T(396, 122, "App Pod", { size: 10.5, weight: 600, anchor: "middle", fill: appActive ? appStroke : "var(--slate)" });
    svg += T(396, 140, "10.0.10.14 (priv)", { size: 9.5, fill: "var(--slate)", anchor: "middle" });
    svg += T(326, 198, "RT: 0.0.0.0/0 → NAT", { size: 9.5, fill: f === "outbound" || s3ViaNat ? appStroke : "var(--slate)", weight: f === "outbound" || s3ViaNat ? 600 : 400 });
    svg += T(326, 214, vpce ? "pl-s3/ecr → vpce" : "no S3/ECR endpoint", { size: 9.5, fill: vpce ? "var(--ok)" : "var(--slate)", weight: vpce ? 600 : 400 });
    svg += T(326, 230, "10.0.0.0/16 → local", { size: 9.5, fill: "var(--slate)" });

    /* Isolated Data subnet */
    svg += R(492, 40, 158, 100, "var(--bone-recessed)", "var(--rule-strong)");
    svg += T(502, 56, "ISOLATED DATA", { size: 9.5, fill: "var(--slate)", weight: 600 });
    const dbHot = f === "inbound";
    svg += R(504, 66, 134, 46, dbHot ? "var(--ok-soft)" : "var(--bone-elevated)", dbHot ? "var(--ok)" : "var(--ink)");
    svg += T(571, 85, "Primary DB", { size: 10.5, weight: 600, anchor: "middle", fill: dbHot ? "var(--ok)" : "var(--ink)" });
    svg += T(571, 102, "10.0.20.5 :5432", { size: 9.5, fill: "var(--slate)", anchor: "middle" });
    svg += T(502, 130, "RT: local only", { size: 9.5, fill: "var(--slate)" });

    /* VPC Endpoint */
    const epFill = s3Backbone ? "var(--ok-soft)" : vpce ? "var(--bone-elevated)" : "var(--bone)";
    const epStroke = vpce ? "var(--ok)" : "var(--rule-strong)";
    svg += R(492, 154, 158, 86, epFill, epStroke, !vpce);
    svg += T(502, 172, "VPC ENDPOINT", { size: 9.5, fill: vpce ? "var(--ok)" : "var(--slate)", weight: 600 });
    svg += T(571, 195, "PrivateLink", { size: 10.5, weight: 600, anchor: "middle", fill: vpce ? "var(--ink)" : "var(--slate)" });
    svg += T(571, 212, "S3 / ECR / KMS", { size: 9.5, fill: "var(--slate)", anchor: "middle" });
    svg += T(571, 229, vpce ? "private backbone" : "not attached", { size: 9.5, fill: vpce ? "var(--ok)" : "var(--slate)", anchor: "middle" });

    /* Active packet paths */
    if (f === "inbound") {
      svg += Ln(63, 88, 63, 118, "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
      svg += Path("M110 142 L123 142 L123 91 L154 91", "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
      svg += Path("M288 91 L308 91 L308 122 L326 122", "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
      svg += Path("M464 122 L484 122 L484 89 L502 89", "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
    } else if (f === "outbound") {
      svg += Path("M328 136 L308 136 L308 164 L290 164", "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
      svg += Path("M156 164 L123 164 L123 142 L112 142", "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
      svg += Ln(63, 120, 63, 90, "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
    } else if (f === "unsolicited") {
      svg += Ln(63, 88, 63, 118, "var(--rubric)", { w: 1.8, dash: true, marker: "ops-04-01-rt-bad" });
      svg += Path("M110 142 L123 142 L123 164 L154 164", "var(--rubric)", { w: 1.8, dash: true, marker: "ops-04-01-rt-bad" });
    } else if (s3Backbone) {
      svg += Path("M464 136 L484 136 L484 196 L490 196", "var(--ok)", { w: 1.8, marker: "ops-04-01-rt-ok" });
    } else {
      svg += Path("M328 136 L308 136 L308 164 L290 164", "var(--warn)", { w: 1.8, marker: "ops-04-01-rt-warn" });
      svg += Path("M156 164 L123 164 L123 142 L112 142", "var(--warn)", { w: 1.8, marker: "ops-04-01-rt-warn" });
      svg += Ln(63, 120, 63, 90, "var(--warn)", { w: 1.8, marker: "ops-04-01-rt-warn" });
    }

    svg += `</svg>`;

    let cells;
    let note;
    let cls;
    if (f === "inbound") {
      cells = [
        ["Route match", "IGW → ALB → local", "is-ok"],
        ["App / DB public IP", "None (private only)", "is-ok"],
        ["NAT bandwidth fee", "$0"],
        ["Outcome", "DELIVERED via ALB", "is-ok"],
      ];
      [note, cls] = ["Only the public subnet has <code>0.0.0.0/0 → IGW</code>. Public TLS traffic terminates at the ALB, which forwards over private VPC routing to the app pod and primary DB.", "is-ok"];
    } else if (f === "outbound") {
      cells = [
        ["Private RT match", "0.0.0.0/0 → NAT GW", "is-ok"],
        ["Source IP rewrite", "10.0.10.14 → 54.18.2.9", "is-ok"],
        ["NAT placement", "Public subnet (reaches IGW)"],
        ["Return packets", "Translated back via NAT table", "is-ok"],
      ];
      [note, cls] = ["The app pod has no public IP. Its subnet's <code>0.0.0.0/0 → NAT Gateway</code> route sends packets to the NAT Gateway in the public subnet, which source-NATs <code>10.0.10.14</code> to its Elastic IP and maps return packets back.", "is-ok"];
    } else if (f === "unsolicited") {
      cells = [
        ["Inbound target", "NAT EIP 54.18.2.9"],
        ["NAT table lookup", "No matching outbound entry", "is-bad"],
        ["App / DB exposure", "Zero (unreachable)", "is-ok"],
        ["Outcome", "DROPPED at NAT GW", "is-ok"],
      ];
      [note, cls] = ["A NAT Gateway only translates return traffic for connections initiated from inside the VPC. Unsolicited inbound packets from the internet find no connection-table entry and are silently dropped.", "is-ok"];
    } else if (s3Backbone) {
      cells = [
        ["Private RT match", "pl-s3/ecr → vpce", "is-ok"],
        ["Traffic path", "Provider private backbone", "is-ok"],
        ["NAT bandwidth fee", "$0 (bypassed NAT)", "is-ok"],
        ["Internet exposure", "None", "is-ok"],
      ];
      [note, cls] = ["The VPC Endpoint injects a more specific prefix-list route for S3/ECR into the private route table. Container image and model weight pulls stay on the cloud backbone with zero NAT per-GB charges.", "is-ok"];
    } else {
      cells = [
        ["Private RT match", "0.0.0.0/0 → NAT GW", "is-warn"],
        ["Traffic path", "NAT GW → IGW → S3/ECR", "is-warn"],
        ["NAT bandwidth fee", "Per-GB processing charge", "is-bad"],
        ["Fix", "Attach VPC Endpoint", "is-warn"],
      ];
      [note, cls] = ["Without a VPC Endpoint, pulls from S3 or ECR match <code>0.0.0.0/0 → NAT Gateway</code> and leave through the IGW—paying per-GB NAT data-processing fees on every gigabyte of images or weights.", "is-warn"];
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts(cells)}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.07B</span>',
      "VPC Subnets, Route Tables, NAT Gateway, and VPC Endpoints",
      group("flow", FLOW_LABELS, f),
      toggle("vpce", vpce, "Attach VPC Endpoint (PrivateLink → S3 / ECR)"),
      body,
      predictBar(state, {
        prompt: "Private app pods pull 500 GB/day of container images from ECR with no VPC Endpoint attached. Which hop charges per-GB data-processing fees?",
        choices: [["igw", "Internet Gateway"], ["nat", "NAT Gateway"], ["alb", "Application Load Balancer"]],
        answer: "nat",
        why: "Without a VPC Endpoint, private-subnet traffic to S3/ECR hits <code>0.0.0.0/0 → NAT Gateway</code> and incurs per-GB NAT processing charges. A VPC Endpoint routes it over the private backbone.",
      })
    );

    onClick(root, "flow", (v) => { state.flow = v; render(); });
    onToggle(root, "vpce", (on) => { state.vpce = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.flow = "s3"; state.vpce = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.07C — Stateful Security Group vs. Stateless Network ACL
   ========================================================================= */
registerWidget("ops-04-01-sg-nacl", (root) => {
  const state = { layer: "nacl", pkt: "https", ephem: false, pred: null };

  function render() {
    const isSG = state.layer === "sg";
    const isAbuse = state.pkt === "abuse";
    const clientIp = isAbuse ? "198.51.100.77" : "203.0.113.5";

    let reqAllow;
    let retAllow;
    let inMatchIdx;
    let outMatchIdx;
    if (isSG) {
      /* SG is allow-only and stateful */
      reqAllow = true;
      retAllow = true;
      inMatchIdx = 0;
      outMatchIdx = 0;
    } else if (isAbuse) {
      /* NACL Rule 90 DENY blocks abusive IP before Rule 100 ALLOW */
      reqAllow = false;
      retAllow = false;
      inMatchIdx = 0;
      outMatchIdx = -1;
    } else {
      /* NACL Rule 100 ALLOW 443 lets request in; return depends on ephemeral outbound rule */
      reqAllow = true;
      retAllow = state.ephem;
      inMatchIdx = 1;
      outMatchIdx = state.ephem ? 0 : 1;
    }

    const inRules = isSG
      ? [
          ["ALLOW  TCP 443  0.0.0.0/0", true],
          ["(allow-only: no DENY rule)", false],
        ]
      : [
          ["Rule 90   DENY   198.51.100.77/32", false],
          ["Rule 100  ALLOW  TCP 443  0.0.0.0/0", true],
          ["Rule *    DENY   ALL", false],
        ];

    const outRules = isSG
      ? [["CONNTRACK  auto-allow return :51422", true]]
      : [
          [state.ephem ? "Rule 100  ALLOW  TCP 1024–65535" : "Rule 100  (missing ephemeral allow)", state.ephem],
          ["Rule *    DENY   ALL", false],
        ];

    let svg = `<svg viewBox="0 0 680 250" role="img" aria-label="Stateful Security Group versus stateless Network ACL packet evaluation">
      <defs>
        ${markerDef("ops-04-01-sg-ok", "var(--ok)")}
        ${markerDef("ops-04-01-sg-bad", "var(--rubric)")}
      </defs>`;

    /* Client box */
    let clientStatus;
    let clientTone;
    if (isAbuse) {
      clientStatus = reqAllow ? "REACHED APP!" : "BLOCKED";
      clientTone = reqAllow ? "bad" : "ok";
    } else {
      clientStatus = retAllow ? "200 OK" : "TIMEOUT!";
      clientTone = retAllow ? "ok" : "bad";
    }
    const cFill = clientTone === "ok" ? "var(--ok-soft)" : "var(--rubric-soft)";
    const cStroke = clientTone === "ok" ? "var(--ok)" : "var(--rubric)";
    svg += R(18, 28, 134, 194, "var(--bone-elevated)", "var(--ink)");
    svg += T(85, 48, isAbuse ? "ABUSIVE CLIENT" : "HTTPS CLIENT", { size: 10, fill: isAbuse ? "var(--rubric)" : "var(--slate)", weight: 600, anchor: "middle" });
    svg += T(85, 72, clientIp, { size: 10.5, weight: 600, anchor: "middle" });
    svg += T(85, 92, "src port :51422", { size: 10, fill: "var(--slate)", anchor: "middle" });
    svg += R(30, 152, 110, 52, cFill, cStroke);
    svg += T(85, 174, "RESULT", { size: 9.5, fill: "var(--slate)", anchor: "middle" });
    svg += T(85, 193, clientStatus, { size: 11, weight: 600, fill: cStroke, anchor: "middle" });

    /* Firewall center box */
    svg += R(196, 14, 288, 222, "var(--bone)", "var(--rule-strong)");
    svg += T(340, 32, isSG ? "SECURITY GROUP · ENI · STATEFUL" : "NETWORK ACL · SUBNET · STATELESS", {
      size: 10,
      weight: 600,
      fill: "var(--ink)",
      anchor: "middle",
    });

    /* Inbound section */
    svg += T(208, 52, "INBOUND RULES", { size: 9.5, fill: "var(--slate)", weight: 600 });
    inRules.forEach(([txt, isAllow], i) => {
      const y = 58 + i * 24;
      const hit = i === inMatchIdx;
      const fill = !hit ? "var(--bone-elevated)" : isAllow ? (isAbuse ? "var(--rubric-soft)" : "var(--ok-soft)") : "var(--rubric-soft)";
      const stroke = !hit ? "var(--rule)" : isAllow ? (isAbuse ? "var(--rubric)" : "var(--ok)") : "var(--rubric)";
      svg += R(208, y, 264, 21, fill, stroke);
      svg += T(216, y + 14, txt, { size: 9.8, weight: hit ? 600 : 400, fill: hit ? stroke : "var(--ink-2)" });
    });

    /* Outbound section */
    svg += T(208, 152, "OUTBOUND RULES", { size: 9.5, fill: "var(--slate)", weight: 600 });
    outRules.forEach(([txt, isAllow], i) => {
      const y = 158 + i * 24;
      const hit = i === outMatchIdx;
      const fill = !hit ? "var(--bone-elevated)" : isAllow ? "var(--ok-soft)" : "var(--rubric-soft)";
      const stroke = !hit ? "var(--rule)" : isAllow ? "var(--ok)" : "var(--rubric)";
      svg += R(208, y, 264, 21, fill, stroke, !isSG && i === 0 && !state.ephem);
      svg += T(216, y + 14, txt, { size: 9.8, weight: hit ? 600 : 400, fill: hit ? stroke : "var(--ink-2)" });
    });

    /* Server box */
    svg += R(528, 28, 134, 194, "var(--bone-elevated)", "var(--ink)");
    svg += T(595, 48, "WEB SERVER", { size: 10, fill: "var(--slate)", weight: 600, anchor: "middle" });
    svg += T(595, 72, "10.0.1.20 :443", { size: 10.5, weight: 600, anchor: "middle" });
    svg += T(595, 96, reqAllow ? "req received" : "never reached", { size: 10, fill: reqAllow ? (isAbuse ? "var(--rubric)" : "var(--ok)") : "var(--slate)", weight: 600, anchor: "middle" });
    svg += T(595, 176, reqAllow ? "sends reply" : "no reply sent", { size: 10, fill: reqAllow ? "var(--ink-2)" : "var(--slate)", anchor: "middle" });
    svg += T(595, 194, reqAllow ? ":443 → :51422" : "—", { size: 9.5, fill: "var(--slate)", anchor: "middle" });

    /* Request arrows */
    const reqColor = isAbuse ? "var(--rubric)" : "var(--ok)";
    const reqMk = isAbuse ? "ops-04-01-sg-bad" : "ops-04-01-sg-ok";
    svg += Ln(152, 82, 194, 82, reqColor, { w: 1.7, marker: reqMk });
    svg += T(174, 75, ":443", { size: 9.5, fill: reqColor, anchor: "middle" });
    if (reqAllow) {
      svg += Ln(484, 82, 526, 82, reqColor, { w: 1.7, marker: reqMk });
    } else {
      svg += T(506, 86, "DROP", { size: 10, weight: 600, fill: "var(--rubric)", anchor: "middle" });
    }

    /* Return arrows */
    if (reqAllow) {
      const retColor = retAllow ? "var(--ok)" : "var(--rubric)";
      const retMk = retAllow ? "ops-04-01-sg-ok" : "ops-04-01-sg-bad";
      svg += Ln(528, 178, 486, 178, retColor, { w: 1.7, marker: retMk });
      svg += T(506, 170, ":51422", { size: 9.5, fill: retColor, anchor: "middle" });
      if (retAllow) {
        svg += Ln(196, 178, 154, 178, retColor, { w: 1.7, marker: retMk });
      } else {
        svg += T(174, 182, "DROP", { size: 10, weight: 600, fill: "var(--rubric)", anchor: "middle" });
      }
    }

    svg += `</svg>`;

    let note;
    let cls;
    if (isSG && !isAbuse) {
      [note, cls] = ["Security Groups are <strong>stateful</strong>: once inbound TCP <code>443</code> matches, return traffic to the client's ephemeral port <code>51422</code> is tracked and permitted automatically.", "is-ok"];
    } else if (isSG && isAbuse) {
      [note, cls] = ["Security Groups are <strong>allow-only</strong>. You cannot add a Deny rule for <code>198.51.100.77/32</code> inside a <code>0.0.0.0/0</code> allow rule—use a subnet Network ACL to explicitly block an abusive IP.", "is-bad"];
    } else if (!isSG && isAbuse) {
      [note, cls] = ["Network ACLs evaluate numbered Allow and Deny rules in ascending order. <code>Rule 90 DENY 198.51.100.77/32</code> matches before <code>Rule 100 ALLOW 443</code> and drops the abusive traffic at the subnet edge.", "is-ok"];
    } else if (!state.ephem) {
      [note, cls] = ["Classic stateless NACL trap: inbound <code>443</code> passes and reaches the web server, but the server's reply targets client ephemeral port <code>51422</code>, hits outbound <code>Rule * DENY ALL</code>, and silently drops—so the client times out.", "is-bad"];
    } else {
      [note, cls] = ["With outbound ephemeral ports <code>1024–65535</code> explicitly allowed on the stateless NACL, both the inbound request and the return response pass.", "is-ok"];
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Attachment", isSG ? "Instance / ENI / ALB" : "Entire subnet"],
        ["Statefulness", isSG ? "Stateful (tracks return)" : "Stateless (each packet)", isSG ? "is-ok" : "is-warn"],
        ["Rule model", isSG ? "Allow-only (implicit deny)" : "Numbered Allow + Deny"],
        ["End-to-end outcome", clientStatus, clientTone === "ok" ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.07C</span>',
      "Stateful Security Group vs. Stateless Network ACL",
      group("layer", [["sg", "Security Group (Stateful)"], ["nacl", "Network ACL (Stateless)"]], state.layer),
      `${group("pkt", [["https", "HTTPS :443 + reply"], ["abuse", "Block abusive IP"]], state.pkt)}${toggle("ephem", state.ephem, "NACL outbound ephemeral 1024–65535")}`,
      body,
      predictBar(state, {
        prompt: "A subnet Network ACL allows inbound TCP <code>443</code> from <code>0.0.0.0/0</code>, but its only outbound rule is the default <code>Rule * DENY ALL</code>. What happens to an HTTPS client?",
        choices: [["ok", "200 OK (return auto-allowed)"], ["drop", "Times out: reply drops"], ["refused", "Immediate TCP RST"]],
        answer: "drop",
        why: "NACLs are stateless. Inbound port 443 reaches the server, but the reply to the client's ephemeral port (<code>1024–65535</code>) hits outbound <code>DENY ALL</code> and silently drops.",
      })
    );

    onClick(root, "layer", (v) => { state.layer = v; render(); });
    onClick(root, "pkt", (v) => { state.pkt = v; render(); });
    onToggle(root, "ephem", (on) => { state.ephem = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.layer = "nacl"; state.pkt = "https"; state.ephem = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.08A — IAM 3-Step Policy Evaluation Order
   ========================================================================= */
const IAM_REQS = {
  get: { label: "s3:GetObject models-prod", action: "s3:GetObject", res: "models-prod/w.bin" },
  del: { label: "s3:DeleteObject prod-bucket", action: "s3:DeleteObject", res: "prod-bucket/db.bak" },
  put: { label: "s3:PutObject models-prod", action: "s3:PutObject", res: "models-prod/v2.bin" },
  ec2: { label: "ec2:TerminateInstances", action: "ec2:TerminateInstances", res: "instance/i-09a" },
};

registerWidget("ops-04-02-iam-eval", (root) => {
  const state = { req: "del", pAllowS3: true, pDenyDel: true, pAllowGet: true, pred: null };

  function render() {
    const r = IAM_REQS[state.req];
    const policies = [
      {
        id: "P1 · GROUP POLICY",
        effect: "Allow",
        action: "s3:*",
        res: "*",
        on: state.pAllowS3,
        matches: state.pAllowS3 && r.action.startsWith("s3:"),
      },
      {
        id: "P2 · GUARDRAIL",
        effect: "Deny",
        action: "s3:DeleteObject",
        res: "prod-bucket/*",
        on: state.pDenyDel,
        matches: state.pDenyDel && r.action === "s3:DeleteObject" && r.res.startsWith("prod-bucket/"),
      },
      {
        id: "P3 · LEAST-PRIV ROLE",
        effect: "Allow",
        action: "s3:GetObject",
        res: "models-prod/*",
        on: state.pAllowGet,
        matches: state.pAllowGet && r.action === "s3:GetObject" && r.res.startsWith("models-prod/"),
      },
    ];

    const hasDeny = policies.some((p) => p.matches && p.effect === "Deny");
    const hasAllow = policies.some((p) => p.matches && p.effect === "Allow");
    const decideStep = hasDeny ? 1 : hasAllow ? 2 : 3;
    const allowed = decideStep === 2;

    let svg = `<svg viewBox="0 0 680 242" role="img" aria-label="IAM attached policies evaluated through the 3-step decision chain">
      <defs>
        ${markerDef("ops-04-02-iam-ink", "var(--ink)")}
        ${markerDef("ops-04-02-iam-ok", "var(--ok)")}
        ${markerDef("ops-04-02-iam-bad", "var(--rubric)")}
      </defs>`;

    /* Left: attached policy cards */
    policies.forEach((p, i) => {
      const y = 16 + i * 74;
      const isDenyHit = p.matches && p.effect === "Deny";
      const isAllowHit = p.matches && p.effect === "Allow";
      const fill = !p.on ? "var(--bone)" : isDenyHit ? "var(--rubric-soft)" : isAllowHit ? "var(--ok-soft)" : "var(--bone-elevated)";
      const stroke = !p.on ? "var(--rule)" : isDenyHit ? "var(--rubric)" : isAllowHit ? "var(--ok)" : "var(--ink)";
      svg += R(18, y, 244, 62, fill, stroke, !p.on);
      svg += T(28, y + 18, p.id, { size: 9.5, fill: !p.on ? "var(--slate)" : isDenyHit ? "var(--rubric)" : isAllowHit ? "var(--ok)" : "var(--slate)", weight: 600 });
      svg += T(252, y + 18, !p.on ? "DETACHED" : p.matches ? "MATCH" : "no match", {
        size: 9.5,
        weight: p.matches ? 600 : 400,
        fill: isDenyHit ? "var(--rubric)" : isAllowHit ? "var(--ok)" : "var(--slate)",
        anchor: "end",
      });
      svg += T(28, y + 37, `${p.effect}  ${p.action}`, { size: 10.5, weight: 600, fill: !p.on ? "var(--slate)" : "var(--ink)" });
      svg += T(28, y + 53, `Resource: ${p.res}`, { size: 9.8, fill: "var(--slate)" });
    });

    /* Connector from policy stack to Step 1 */
    svg += Ln(262, 47, 298, 47, "var(--ink)", { w: 1.4, marker: "ops-04-02-iam-ink" });

    /* Middle: 3-step evaluation chain */
    const steps = [
      { n: 1, title: "STEP 1 · EXPLICIT DENY?", sub: hasDeny ? "YES: Deny overrides all" : "No matching Deny" },
      { n: 2, title: "STEP 2 · EXPLICIT ALLOW?", sub: decideStep < 2 ? "Skipped (short-circuit)" : hasAllow ? "YES: matching Allow" : "No matching Allow" },
      { n: 3, title: "STEP 3 · IMPLICIT DENY", sub: decideStep < 3 ? "Not reached" : "Default deny fallback" },
    ];
    steps.forEach((s, i) => {
      const y = 16 + i * 74;
      const active = s.n === decideStep;
      const reached = s.n <= decideStep;
      const fill = active ? (allowed ? "var(--ok-soft)" : "var(--rubric-soft)") : reached ? "var(--bone-elevated)" : "var(--bone)";
      const stroke = active ? (allowed ? "var(--ok)" : "var(--rubric)") : reached ? "var(--ink)" : "var(--rule)";
      svg += R(300, y, 212, 62, fill, stroke, !reached);
      svg += T(312, y + 24, s.title, { size: 10, weight: 600, fill: active ? stroke : reached ? "var(--ink)" : "var(--slate)" });
      svg += T(312, y + 46, s.sub, { size: 10, fill: active ? "var(--ink)" : "var(--slate)" });
      if (i < 2) {
        const goNext = decideStep > s.n;
        svg += Ln(406, y + 62, 406, y + 72, goNext ? "var(--ink)" : "var(--rule)", { w: goNext ? 1.5 : 1, marker: goNext ? "ops-04-02-iam-ink" : "" });
      }
    });

    /* Arrow from deciding step to Verdict box */
    const srcY = 47 + (decideStep - 1) * 74;
    const vColor = allowed ? "var(--ok)" : "var(--rubric)";
    const vMk = allowed ? "ops-04-02-iam-ok" : "ops-04-02-iam-bad";
    svg += Path(`M512 ${srcY} L528 ${srcY} L528 121 L542 121`, vColor, { w: 1.8, marker: vMk });

    /* Verdict box */
    svg += R(544, 71, 118, 100, allowed ? "var(--ok-soft)" : "var(--rubric-soft)", vColor);
    svg += T(603, 98, "VERDICT", { size: 9.5, fill: "var(--slate)", weight: 600, anchor: "middle" });
    svg += T(603, 124, allowed ? "ALLOWED" : "DENIED", { size: 13, weight: 600, fill: vColor, anchor: "middle" });
    svg += T(603, 148, decideStep === 1 ? "Explicit Deny" : decideStep === 2 ? "Explicit Allow" : "Implicit Deny", {
      size: 9.8,
      fill: "var(--ink-2)",
      anchor: "middle",
    });

    svg += `</svg>`;

    const matchedNames = policies.filter((p) => p.matches).map((p) => `${p.id.slice(0, 2)} (${p.effect})`).join(", ") || "None";
    let note;
    let cls;
    if (decideStep === 1) {
      [note, cls] = [`Step 1 matched an explicit <code>Deny</code> on <code>${esc(r.action)}</code> for <code>${esc(r.res)}</code>. Evaluation stops immediately—even when <code>Allow s3:*</code> is also attached.`, "is-bad"];
    } else if (decideStep === 2) {
      [note, cls] = [`No explicit <code>Deny</code> matched at Step 1, and at least one attached policy explicitly allowed <code>${esc(r.action)}</code> on <code>${esc(r.res)}</code> at Step 2.`, "is-ok"];
    } else {
      [note, cls] = [`Neither an explicit <code>Deny</code> nor an explicit <code>Allow</code> matched <code>${esc(r.action)}</code> on <code>${esc(r.res)}</code>, so IAM falls through to Step 3: implicit default deny.`, "is-warn"];
    }

    const body = `
      <div class="active-code-strip"><span class="step-badge">API CALL</span><span>${esc(r.action)} on arn:aws:…:::${esc(r.res)}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Matched statements", matchedNames],
        ["Deciding step", decideStep === 1 ? "Step 1: Explicit Deny" : decideStep === 2 ? "Step 2: Explicit Allow" : "Step 3: Implicit Deny"],
        ["Decision", allowed ? "ALLOWED" : "DENIED", allowed ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.08A</span>',
      "IAM 3-Step Policy Evaluation: Explicit Deny Always Wins",
      group("req", Object.entries(IAM_REQS).map(([k, v]) => [k, v.label]), state.req),
      `${toggle("p1", state.pAllowS3, "P1: Allow s3:* on *")}${toggle("p2", state.pDenyDel, "P2: Deny s3:DeleteObject prod-bucket/*")}${toggle("p3", state.pAllowGet, "P3: Allow s3:GetObject models-prod/*")}`,
      body,
      predictBar(state, {
        prompt: "A user's group grants <code>Allow s3:*</code> on <code>*</code>, and an attached guardrail sets <code>Deny s3:DeleteObject</code> on <code>prod-bucket/*</code>. Can they delete an object in <code>prod-bucket</code>?",
        choices: [["allow", "Yes: Allow s3:* is broader"], ["deny", "No: Step 1 Explicit Deny wins"], ["imp", "No: implicit default deny"]],
        answer: "deny",
        why: "IAM checks for any matching <code>Effect: Deny</code> first. Explicit Deny short-circuits evaluation and overrides any number of Allow policies.",
      })
    );

    onClick(root, "req", (v) => { state.req = v; render(); });
    onToggle(root, "p1", (on) => { state.pAllowS3 = on; render(); });
    onToggle(root, "p2", (on) => { state.pDenyDel = on; render(); });
    onToggle(root, "p3", (on) => { state.pAllowGet = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.req = "del"; state.pAllowS3 = true; state.pDenyDel = true; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.08B — Terraform Plan Diff (~ vs. -/+) and Remote State Locking
   ========================================================================= */
const TF_CHANGES = {
  add: {
    label: "+ Add Subnet",
    sym: "+",
    action: "create",
    tone: "ok",
    hcl: "aws_subnet.priv_b",
    attr: "az-b · 10.10.11.0/24",
    stateMap: "(not in state yet)",
    cloudBefore: "does not exist",
    cloudAfter: "CREATED: subnet-08f2",
    diffLines: ["+ aws_subnet.priv_b will be created", "+ cidr_block = 10.10.11.0/24"],
    impact: "Additive, zero downtime",
    note: ["<code>+</code> means Terraform creates a brand-new cloud resource and records its real ID (<code>subnet-08f2</code>) inside <code>terraform.tfstate</code>.", "is-ok"],
  },
  sg: {
    label: "~ Update SG Rule",
    sym: "~",
    action: "update in-place",
    tone: "ok",
    hcl: "aws_security_group.app",
    attr: "ingress += TCP 8443",
    stateMap: "aws_sg.app → sg-04c1",
    cloudBefore: "sg-04c1 (existing)",
    cloudAfter: "KEPT: sg-04c1 (mutated)",
    diffLines: ["~ aws_security_group.app updated in-place", "~ ingress += TCP 8443"],
    impact: "In-place API patch, ID kept",
    note: ["<code>~</code> mutates the existing resource ID (<code>sg-04c1</code>) in place using the cloud API. Existing connections and references stay intact.", "is-ok"],
  },
  rds: {
    label: "-/+ RDS Subnet Group",
    sym: "-/+",
    action: "replace",
    tone: "bad",
    hcl: "aws_db_instance.prod",
    attr: "subnet_group = data-v2",
    stateMap: "aws_db.prod → db-09a1f",
    cloudBefore: "db-09a1f (live data!)",
    cloudAfter: "DESTROYED → db-new",
    diffLines: ["-/+ aws_db_instance.prod must be replaced", "~ db_subnet_group (forces replacement)"],
    impact: "DATA WIPE / OUTAGE RISK",
    note: ["<code>-/+</code> warns that the changed attribute is immutable: Terraform will <strong>destroy</strong> <code>db-09a1f</code> and create a fresh empty instance. Reviewing <code>terraform plan</code> catches this before touching production.", "is-bad"],
  },
  cidr: {
    label: "-/+ Change VPC CIDR",
    sym: "-/+",
    action: "replace",
    tone: "bad",
    hcl: "aws_vpc.main",
    attr: "cidr = 10.20.0.0/16",
    stateMap: "aws_vpc.main → vpc-0a1b2c",
    cloudBefore: "vpc-0a1b2c (live net)",
    cloudAfter: "DESTROYED → vpc-new",
    diffLines: ["-/+ aws_vpc.main must be replaced", "~ cidr_block (forces replacement)"],
    impact: "SEVERS ALL NETWORKING",
    note: ["A VPC's primary CIDR block cannot be changed in place. <code>terraform plan</code> flags <code>-/+</code> (forces replacement)—applying it would tear down the live VPC and every dependent subnet.", "is-bad"],
  },
};

registerWidget("ops-04-02-tf-plan", (root) => {
  const state = { chg: "rds", race: false, lock: true, pred: null };

  function render() {
    const c = TF_CHANGES[state.chg];
    const raceFail = state.race && !state.lock;
    const raceSafe = state.race && state.lock;

    let svg = `<svg viewBox="0 0 680 248" role="img" aria-label="Terraform plan diff and remote state lock workflow">
      <defs>
        ${markerDef("ops-04-02-tf-ink", "var(--ink)")}
        ${markerDef("ops-04-02-tf-bad", "var(--rubric)")}
      </defs>`;

    /* Top row: .tf -> tfstate -> Live Cloud */
    svg += R(18, 16, 196, 86, "var(--bone-elevated)", "var(--ink)");
    svg += T(28, 34, ".TF DESIRED CODE (GIT)", { size: 9.5, fill: "var(--slate)", weight: 600 });
    svg += T(28, 56, c.hcl, { size: 9.5, weight: 600 });
    svg += T(28, 76, c.attr, { size: 9.5, fill: c.tone === "bad" ? "var(--rubric)" : "var(--ink-2)" });

    const stFill = raceFail ? "var(--rubric-soft)" : "var(--bone-elevated)";
    const stStroke = raceFail ? "var(--rubric)" : "var(--ink)";
    svg += R(242, 16, 196, 86, stFill, stStroke);
    svg += T(252, 34, "REMOTE TERRAFORM.TFSTATE", { size: 9.5, fill: raceFail ? "var(--rubric)" : "var(--slate)", weight: 600 });
    svg += T(252, 56, c.stateMap, { size: 9.5, weight: 600 });
    svg += T(252, 76, raceFail ? "CONCURRENT WRITE!" : state.lock ? "S3 + Lock: exclusive" : "S3 (no lock!)", {
      size: 9.5,
      weight: raceFail ? 600 : 400,
      fill: raceFail ? "var(--rubric)" : state.lock ? "var(--ok)" : "var(--warn)",
    });

    const clFill = c.tone === "bad" ? "var(--rubric-soft)" : "var(--ok-soft)";
    const clStroke = c.tone === "bad" ? "var(--rubric)" : "var(--ok)";
    svg += R(466, 16, 196, 86, clFill, clStroke);
    svg += T(476, 34, "LIVE CLOUD RESOURCE", { size: 9.5, fill: "var(--slate)", weight: 600 });
    svg += T(476, 56, `Now: ${c.cloudBefore}`, { size: 9.5, fill: "var(--ink-2)" });
    svg += T(476, 76, c.cloudAfter, { size: 9.8, weight: 600, fill: clStroke });

    svg += Ln(214, 59, 240, 59, "var(--ink)", { w: 1.4, marker: "ops-04-02-tf-ink" });
    svg += Ln(438, 59, 464, 59, c.tone === "bad" ? "var(--rubric)" : "var(--ink)", {
      w: 1.4,
      marker: c.tone === "bad" ? "ops-04-02-tf-bad" : "ops-04-02-tf-ink",
    });

    /* Bottom left: Plan diff output */
    const pFill = c.tone === "bad" ? "var(--rubric-soft)" : "var(--bone)";
    const pStroke = c.tone === "bad" ? "var(--rubric)" : "var(--rule-strong)";
    svg += R(18, 122, 420, 110, pFill, pStroke);
    svg += T(30, 142, `TERRAFORM PLAN DIFF  [${c.sym} ${c.action.toUpperCase()}]`, {
      size: 10,
      weight: 600,
      fill: c.tone === "bad" ? "var(--rubric)" : "var(--ok)",
    });
    c.diffLines.forEach((line, i) => {
      svg += T(30, 168 + i * 22, line, { size: 10.5, weight: i === 0 ? 600 : 400, fill: c.tone === "bad" ? "var(--rubric)" : "var(--ink)" });
    });
    svg += T(30, 216, `Impact: ${c.impact}`, { size: 10, fill: c.tone === "bad" ? "var(--rubric)" : "var(--slate)", weight: 600 });

    /* Bottom right: Concurrency / Lock status */
    const lFill = raceFail ? "var(--rubric-soft)" : raceSafe ? "var(--ok-soft)" : "var(--bone)";
    const lStroke = raceFail ? "var(--rubric)" : raceSafe ? "var(--ok)" : "var(--rule-strong)";
    svg += R(466, 122, 196, 110, lFill, lStroke);
    svg += T(476, 142, "STATE LOCKING", { size: 9.5, fill: "var(--slate)", weight: 600 });
    if (!state.race) {
      svg += T(476, 168, "Single runner: CI-1", { size: 10, weight: 600 });
      svg += T(476, 190, state.lock ? "Lock acquired & freed" : "Lock disabled (risk)", {
        size: 9.8,
        fill: state.lock ? "var(--ok)" : "var(--warn)",
      });
      svg += T(476, 212, "No competing apply", { size: 9.8, fill: "var(--slate)" });
    } else if (raceSafe) {
      svg += T(476, 168, "CI-2 BLOCKED SAFELY", { size: 10, weight: 600, fill: "var(--ok)" });
      svg += T(476, 190, "Error: lock held CI-1", { size: 9.8, fill: "var(--ink-2)" });
      svg += T(476, 212, "State integrity kept", { size: 9.8, fill: "var(--ok)" });
    } else {
      svg += T(476, 168, "RACE: CORRUPTED!", { size: 10, weight: 600, fill: "var(--rubric)" });
      svg += T(476, 190, "CI-1 & CI-2 overwrite", { size: 9.8, fill: "var(--rubric)" });
      svg += T(476, 212, "Orphaned cloud IDs", { size: 9.8, fill: "var(--rubric)" });
    }

    svg += `</svg>`;

    let note = c.note[0];
    let cls = c.note[1];
    if (raceFail) {
      note = "Two concurrent <code>terraform apply</code> runs raced without a remote lock: both mutated cloud resources and overwrote <code>terraform.tfstate</code>, leaving corrupted state and orphaned resources.";
      cls = "is-bad";
    } else if (raceSafe) {
      note = `CI-1 holds the exclusive remote state lock, so CI-2 fails fast instead of racing. Meanwhile, for CI-1's plan: ${c.note[0]}`;
      cls = c.tone === "bad" ? "is-warn" : "is-ok";
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Plan symbol", `${c.sym} (${c.action})`, c.tone === "bad" ? "is-bad" : "is-ok"],
        ["Cloud ID outcome", c.cloudAfter, c.tone === "bad" ? "is-bad" : "is-ok"],
        ["State lock", raceFail ? "RACE: CORRUPTED" : raceSafe ? "Blocked CI-2 safely" : state.lock ? "Enabled" : "Disabled", raceFail ? "is-bad" : state.lock ? "is-ok" : "is-warn"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.08B</span>',
      "Terraform Plan Diffs (~ vs. -/+) and Remote State Locking",
      group("chg", Object.entries(TF_CHANGES).map(([k, v]) => [k, v.label]), state.chg),
      `${toggle("race", state.race, "Run concurrent CI-2 apply")}${toggle("lock", state.lock, "Enable remote state lock (S3 + lock)")}`,
      body,
      predictBar(state, {
        prompt: "You edit an RDS database's subnet group in <code>.tf</code> and run <code>terraform plan</code>. Which diff symbol warns of potential data loss?",
        choices: [["tilde", "~ update in-place"], ["plus", "+ create"], ["replace", "-/+ destroy and recreate"]],
        answer: "replace",
        why: "Immutable fields like an RDS subnet group or VPC CIDR cannot be patched in place. <code>-/+</code> warns that Terraform will destroy the existing resource and recreate a new one.",
      })
    );

    onClick(root, "chg", (v) => { state.chg = v; render(); });
    onToggle(root, "race", (on) => { state.race = on; render(); });
    onToggle(root, "lock", (on) => { state.lock = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.chg = "rds"; state.race = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.08C — Configuration Drift: Console ClickOps vs. Terraform Refresh
   ========================================================================= */
const DRIFT_STEPS = [
  [0, "1. In Sync"],
  [1, "2. Console ClickOps"],
  [2, "3. terraform plan"],
  [3, "4. Reconcile"],
];

registerWidget("ops-04-02-drift", (root) => {
  const state = { step: 0, fix: "revert" };

  function render() {
    const st = state.step;
    const adopt = state.fix === "import";
    const gitHasExtra = st === 3 && adopt;
    const stateHasExtra = st === 2 || (st === 3 && adopt);
    const cloudHasExtra = st === 1 || st === 2 || (st === 3 && adopt);
    const isDrifted = st === 1 || st === 2;

    let svg = `<svg viewBox="0 0 680 220" role="img" aria-label="Comparison of Git .tf code, remote tfstate, and live cloud security group across configuration drift">
      <defs>
        ${markerDef("ops-04-02-dr-ink", "var(--ink)")}
        ${markerDef("ops-04-02-dr-bad", "var(--rubric)")}
        ${markerDef("ops-04-02-dr-ok", "var(--ok)")}
      </defs>`;

    const panel = (x, title, sub, rules, tone) => {
      const fill = tone === "bad" ? "var(--rubric-soft)" : tone === "warn" ? "var(--warn-soft)" : tone === "ok" ? "var(--ok-soft)" : "var(--bone-elevated)";
      const stroke = tone === "bad" ? "var(--rubric)" : tone === "warn" ? "var(--warn)" : tone === "ok" ? "var(--ok)" : "var(--ink)";
      let s = R(x, 18, 192, 142, fill, stroke);
      s += T(x + 12, 38, title, { size: 10, fill: "var(--slate)", weight: 600 });
      s += T(x + 12, 56, sub, { size: 9.5, fill: "var(--slate)" });
      rules.forEach(([txt, color, w], i) => {
        s += T(x + 12, 84 + i * 24, txt, { size: 10, fill: color || "var(--ink)", weight: w || 400 });
      });
      return s;
    };

    const gitRules = [["5432 from sg-app", "var(--ink)", 600]];
    if (gitHasExtra) gitRules.push(["+ 5432 from 10.50.0.0/16", "var(--ok)", 600]);
    else gitRules.push(["(no other ingress)", "var(--slate)", 400]);

    const stRules = [["5432 from sg-app", "var(--ink)", 600]];
    if (stateHasExtra) stRules.push([st === 2 ? "refreshed: +10.50/16" : "+ 5432 from 10.50.0.0/16", st === 2 ? "var(--warn)" : "var(--ok)", 600]);
    else stRules.push([st === 1 ? "stale (unaware)" : "(no other ingress)", st === 1 ? "var(--warn)" : "var(--slate)", 400]);

    const clRules = [["5432 from sg-app", "var(--ink)", 600]];
    if (cloudHasExtra) clRules.push(["+ 5432 from 10.50.0.0/16", isDrifted ? "var(--rubric)" : "var(--ok)", 600]);
    else clRules.push([st === 3 ? "revoked 10.50.0.0/16" : "(no other ingress)", st === 3 ? "var(--ok)" : "var(--slate)", st === 3 ? 600 : 400]);

    svg += panel(18, ".TF CODE (GIT)", "Declared desired state", gitRules, st === 0 || st === 3 ? "ok" : "");
    svg += panel(244, "REMOTE TFSTATE", "Last known mapping", stRules, st === 2 ? "warn" : st === 0 || st === 3 ? "ok" : "");
    svg += panel(470, "LIVE AWS (sg-db)", "Actual cloud firewall", clRules, isDrifted ? "bad" : "ok");

    /* Connectors */
    const c12 = st === 2 ? "var(--rubric)" : "var(--ok)";
    svg += Ln(210, 89, 242, 89, c12, { w: 1.5, dash: st === 2, marker: st === 2 ? "ops-04-02-dr-bad" : "ops-04-02-dr-ok" });
    const c23 = st === 1 ? "var(--rubric)" : st === 2 ? "var(--ink)" : "var(--ok)";
    svg += Ln(470, 89, 438, 89, c23, { w: 1.5, dash: st === 1, marker: st === 1 ? "ops-04-02-dr-bad" : st === 2 ? "ops-04-02-dr-ink" : "ops-04-02-dr-ok" });

    /* Bottom status banner */
    const bFill = isDrifted ? "var(--rubric-soft)" : "var(--ok-soft)";
    const bStroke = isDrifted ? "var(--rubric)" : "var(--ok)";
    const bText =
      st === 0
        ? "IN SYNC: Git = tfstate = live sg-db"
        : st === 1
          ? "DRIFT: console edit diverged from Git"
          : st === 2
            ? "PLAN DIFF: - revoke 10.50.0.0/16:5432"
            : adopt
              ? "CONVERGED: rule codified in Git PR"
              : "CONVERGED: apply revoked console rule";
    svg += R(18, 174, 644, 30, bFill, bStroke);
    svg += T(340, 193, bText, { size: 10.5, weight: 600, fill: bStroke, anchor: "middle" });

    svg += `</svg>`;

    const cmd =
      st === 0
        ? "terraform plan  →  No changes. Infrastructure matches configuration."
        : st === 1
          ? "AWS Console  →  sg-db: manually added ingress 10.50.0.0/16:5432"
          : st === 2
            ? "terraform plan  →  ~ aws_security_group.db: - ingress 10.50.0.0/16:5432"
            : adopt
              ? "git commit + PR  →  added 10.50.0.0/16 rule to sg-db.tf → plan clean"
              : "terraform apply  →  revoked 10.50.0.0/16 from live sg-db → parity restored";

    let note;
    let cls;
    if (st === 0) {
      [note, cls] = ["Git <code>.tf</code>, remote <code>terraform.tfstate</code>, and the live AWS Security Group all agree: only <code>sg-app</code> can reach port <code>5432</code>.", "is-ok"];
    } else if (st === 1) {
      [note, cls] = ["An engineer hotfixes a debug rule (<code>10.50.0.0/16</code>) directly in the web console. Live production now silently diverges from <code>.tf</code> code—<strong>configuration drift</strong>.", "is-bad"];
    } else if (st === 2) {
      [note, cls] = ["Running <code>terraform plan</code> refreshes live cloud attributes first, exposes the undocumented console rule, and computes the exact diff to remove it.", "is-warn"];
    } else if (adopt) {
      [note, cls] = ["If the rule was genuinely needed, codifying it in <code>.tf</code> via a reviewed PR restores parity across staging and production so future <code>terraform plan</code> runs stay clean.", "is-ok"];
    } else {
      [note, cls] = ["Running <code>terraform apply</code> executes the diff, revokes the undocumented console rule from <code>sg-db</code>, and brings live cloud infrastructure back into parity with Git.", "is-ok"];
    }

    const body = `
      <div class="active-code-strip"><span class="step-badge">STEP ${st + 1}</span><span>${esc(cmd)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.08C</span>',
      "Configuration Drift: Console ClickOps vs. Terraform Refresh",
      group("step", DRIFT_STEPS, st),
      group("fix", [["revert", "Reconcile: terraform apply (revert)"], ["import", "Reconcile: codify rule in .tf PR"]], state.fix),
      body
    );

    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onClick(root, "fix", (v) => { state.fix = v; render(); });
  }

  render();
});

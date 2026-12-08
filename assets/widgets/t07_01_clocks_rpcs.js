import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for this module's plates */
const MONO = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  const a = o.anchor ? ` text-anchor="${o.anchor}"` : "";
  const w = o.bold ? ' font-weight="600"' : "";
  return `<text x="${x}" y="${y}" ${MONO} font-size="${o.size || 11}"${a}${w} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}

function box(x, y, w, h, o = {}) {
  const d = o.dash ? ' stroke-dasharray="4 3"' : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${o.sw || 1.1}"${d}/>`;
}

function ln(x1, y1, x2, y2, o = {}) {
  const d = o.dash ? ' stroke-dasharray="5 3"' : "";
  const m = o.marker ? ` marker-end="url(#${o.marker})"` : "";
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || "var(--ink)"}" stroke-width="${o.sw || 1.3}"${d}${m}/>`;
}

function detent(attr, items, active) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${esc(v)}" class="${String(v) === String(active) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function toggle(name, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-tg="${name}" ${on ? "checked" : ""}>${label}</label>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predict(prompt, opts, picked, correct, why) {
  const btns = opts
    .map(([v, label]) => `<button type="button" data-pred="${v}" class="${picked === v ? (v === correct ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`)
    .join("");
  const verdict = picked
    ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${picked === correct ? "Correct — " : "Not quite — "}</strong>${why}</div>`
    : "";
  return `<div class="predict-bar"><div class="predict-row"><div class="predict-prompt"><strong>Predict</strong>${prompt}</div><div class="detent-group">${btns}</div></div>${verdict}</div>`;
}

function frame(code, title, head, sub, body, pred) {
  return `<div class="lab-plate"><div class="lab-header"><div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>${head}</div>${
    sub ? `<div class="lab-subbar">${sub}</div>` : ""
  }<div class="lab-body">${body}</div>${pred || ""}</div>`;
}

function on(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((el) =>
    el.addEventListener(el.tagName === "INPUT" ? "change" : "click", (e) => fn(el.getAttribute(`data-${attr}`), e))
  );
}

/* =========================================================================
   Plate 07.01A — The four timeouts checkout can't tell apart
   ========================================================================= */
const TIMEOUT_CASES = [
  { id: "lost", label: "1. Request lost", charged: false, arrives: false, server: ["never received", "the request"], reply: "none" },
  { id: "before", label: "2. Crash before run", charged: false, arrives: true, server: ["crashed before", "running the charge"], reply: "none" },
  { id: "after", label: "3. Crash after charge", charged: true, arrives: true, server: ["charged $50,", "crashed before reply"], reply: "none" },
  { id: "late", label: "4. Reply lost or late", charged: true, arrives: true, server: ["charged $50;", "reply lost or late"], reply: "late" },
];

registerWidget("ds-01-01-timeout", (root) => {
  const state = { c: "after", policy: "none", pred: null };

  function render() {
    const c = TIMEOUT_CASES.find((x) => x.id === state.c);
    const retry = state.policy === "retry";
    const charges = (c.charged ? 1 : 0) + (retry ? 1 : 0);

    let note, cls;
    if (!retry && !c.charged) {
      note = "No retry: the card was never charged and checkout reports a failure. The sale is lost.";
      cls = "is-bad";
    } else if (!retry && c.charged) {
      note = "No retry: the card was charged once, but checkout only saw a timeout and can't tell the payment went through.";
      cls = "is-warn";
    } else if (retry && !c.charged) {
      note = "The retry charges once. Correct here, but checkout had no way to know this was the safe case.";
      cls = "is-ok";
    } else {
      note = "The retry charges a second $50: a double charge for one purchase.";
      cls = "is-bad";
    }

    const reqEnd = c.arrives ? 548 : 360;
    const svg = `
      <svg viewBox="0 0 760 200" role="img" aria-label="Checkout calls the payment server and times out">
        <defs>
          <marker id="ds-01-01-timeout-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
          </marker>
          <marker id="ds-01-01-timeout-arr-r" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${box(20, 30, 190, 120)}
        ${tx(115, 56, "checkout", { anchor: "middle", bold: true })}
        ${tx(115, 82, "charge($50)", { anchor: "middle" })}
        ${tx(115, 108, "timeout after 2 s", { anchor: "middle", fill: "var(--rubric)" })}
        ${box(550, 30, 190, 120, { fill: c.charged ? "var(--warn-soft)" : "var(--bone-elevated)", stroke: c.charged ? "var(--warn)" : "var(--rule-strong)" })}
        ${tx(645, 56, "payment server", { anchor: "middle", bold: true })}
        ${tx(645, 84, c.server[0], { anchor: "middle" })}
        ${tx(645, 104, c.server[1], { anchor: "middle" })}

        ${ln(210, 62, reqEnd, 62, { marker: c.arrives ? "ds-01-01-timeout-arr" : "", dash: !c.arrives })}
        ${tx(380, 54, "charge($50)", { anchor: "middle", size: 10 })}
        ${c.arrives ? "" : tx(372, 66, "✕ lost", { fill: "var(--rubric)", bold: true })}

        ${
          c.reply === "late"
            ? `${ln(550, 118, 430, 118, { dash: true, stroke: "var(--slate)" })}${tx(490, 110, "reply late", { anchor: "middle", size: 10, fill: "var(--slate)" })}`
            : tx(380, 122, "no reply", { anchor: "middle", size: 10, fill: "var(--slate)" })
        }

        ${
          retry
            ? `${ln(210, 178, 548, 178, { stroke: "var(--rubric)", marker: "ds-01-01-timeout-arr-r" })}
               ${tx(380, 170, "retry charge($50)", { anchor: "middle", size: 10, fill: "var(--rubric)" })}`
            : tx(380, 182, "no retry", { anchor: "middle", size: 10, fill: "var(--slate)" })
        }
      </svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Card charged before timeout", c.charged ? "yes" : "no", c.charged ? "is-warn" : ""],
        ["Checkout sees", "timeout"],
        ["Total charges", String(charges), charges === 1 ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    const pred = predict(
      "Checkout sees the same timeout in all four cases. Which fixed policy is right in every case?",
      [["always", "Always retry"], ["never", "Never retry"], ["neither", "Neither"]],
      state.pred,
      "neither",
      "Retrying double-charges in cases 3 and 4; not retrying loses the sale in cases 1 and 2. The fact that separates them is on the server's side of the failure."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.01A</span>',
      "One Timeout, Four Server Outcomes",
      detent("case", TIMEOUT_CASES.map((x) => [x.id, x.label]), state.c),
      `${detent("policy", [["none", "No retry"], ["retry", "Retry once"]], state.policy)}`,
      body,
      pred
    );

    on(root, "case", (v) => { state.c = v; render(); });
    on(root, "policy", (v) => { state.policy = v; render(); });
    on(root, "pred", (v) => { state.pred = v; state.c = "after"; state.policy = "retry"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.01B — Last-write-wins under clock skew
   ========================================================================= */
const LWW_SKEWS = [
  [0, "A in sync"],
  [0.5, "A +0.5 s"],
  [1, "A +1 s"],
  [2, "A +2 s"],
];

function wallStamp(t) {
  return `10:00:0${t.toFixed(3)}`;
}

registerWidget("ds-01-01-lww", (root) => {
  const state = { skew: 2, pred: null };

  function render() {
    const skew = state.skew;
    const xOf = (t) => 120 + 160 * t;
    const stampA = skew;
    const stampB = 1;
    const outcome = stampA > stampB ? "a" : stampA === stampB ? "tie" : "b";
    const keep = outcome === "a" ? "x = 1" : outcome === "b" ? "x = 2" : "x = 1 or 2";
    const sub = outcome === "a" ? "B's write lost" : outcome === "b" ? "correct order" : "tie: by node ID";
    const resStroke = outcome === "a" ? "var(--rubric)" : outcome === "b" ? "var(--ok)" : "var(--warn)";
    const resFill = outcome === "a" ? "var(--rubric-soft)" : outcome === "b" ? "var(--ok-soft)" : "var(--warn-soft)";

    const ticks = [0, 1, 2, 3]
      .map((s) => `${ln(xOf(s), 36, xOf(s), 44, { stroke: "var(--slate)", sw: 1 })}${tx(xOf(s), 28, `10:00:0${s}`, { anchor: "middle", size: 10, fill: "var(--slate)" })}
        ${ln(xOf(s), 166, xOf(s), 174, { stroke: "var(--slate)", sw: 1 })}`)
      .join("");

    const svg = `
      <svg viewBox="0 0 800 236" role="img" aria-label="Real-time order versus timestamp order for two writes">
        ${tx(20, 44, "real time", { size: 10, fill: "var(--slate)" })}
        ${tx(20, 174, "stamp", { size: 10, fill: "var(--slate)" })}
        ${ln(120, 40, 600, 40, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ln(120, 170, 600, 170, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ticks}
        ${ln(xOf(0), 40, xOf(stampA), 170, { stroke: skew ? "var(--warn)" : "var(--ink)", sw: 1.6 })}
        ${ln(xOf(1), 40, xOf(stampB), 170, { stroke: "var(--ink)", sw: 1.6 })}
        <rect x="${xOf(0) - 4}" y="36" width="8" height="8" fill="var(--ink)"/>
        <rect x="${xOf(1) - 4}" y="36" width="8" height="8" fill="var(--ink)"/>
        <rect x="${xOf(stampA) - 4}" y="166" width="8" height="8" fill="${skew ? "var(--warn)" : "var(--ink)"}"/>
        <rect x="${xOf(stampB) - 4}" y="166" width="8" height="8" fill="var(--ink)"/>
        ${tx(xOf(0) - 8, 62, "A: x = 1", { anchor: "end", size: 10.5, bold: true })}
        ${tx(xOf(1) - 8, 62, "B: x = 2", { anchor: "end", size: 10.5, bold: true })}
        ${tx(xOf(stampA), 204, `A ${wallStamp(stampA)}`, { anchor: "middle", size: 10, fill: skew ? "var(--warn)" : "var(--ink)" })}
        ${tx(xOf(stampB), 222, `B ${wallStamp(stampB)}`, { anchor: "middle", size: 10 })}

        ${box(630, 60, 160, 110, { fill: resFill, stroke: resStroke })}
        ${tx(710, 88, "LWW keeps", { anchor: "middle", size: 10, fill: "var(--slate)" })}
        ${tx(710, 122, keep, { anchor: "middle", size: 17, bold: true, fill: resStroke })}
        ${tx(710, 152, sub, { anchor: "middle", size: 10 })}
      </svg>`;

    const note =
      outcome === "a"
        ? `A's clock runs ${skew} s fast, so its earlier write carries the higher stamp. B wrote a full second later and LWW silently discards it: no error, no conflict logged.`
        : outcome === "tie"
        ? "Both stamps read 10:00:01.000. LWW breaks the tie by node ID, which has nothing to do with which write came last."
        : "A's stamp is still below B's, so LWW keeps B's later write. Skew smaller than the gap between writes does no harm; larger skew reverses the order.";
    const cls = outcome === "a" ? "is-bad" : outcome === "tie" ? "is-warn" : "is-ok";

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["A's stamp", wallStamp(stampA), skew ? "is-warn" : ""],
        ["B's stamp", wallStamp(stampB)],
        ["Later write in real time", "B: x = 2"],
        ["LWW result", keep, outcome === "b" ? "is-ok" : outcome === "a" ? "is-bad" : "is-warn"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    const pred = predict(
      "A's clock is 2 s fast. A writes <code>x = 1</code>; B writes <code>x = 2</code> one real second later. Which value survives last-write-wins?",
      [["one", "x = 1"], ["two", "x = 2"], ["both", "Both, flagged"]],
      state.pred,
      "one",
      "LWW compares stamps, not real order. A's stamp 10:00:02.000 beats B's 10:00:01.000, so B's later write disappears without any error."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.01B</span>',
      "Last-Write-Wins With a Fast Clock",
      detent("skew", LWW_SKEWS, state.skew),
      "",
      body,
      pred
    );

    on(root, "skew", (v) => { state.skew = Number(v); render(); });
    on(root, "pred", (v) => { state.pred = v; state.skew = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.01C — Lamport and vector clocks on the same trace
   ========================================================================= */
const VC_EVENTS = {
  a1: { lane: "A", x: 220, L: 1, V: [1, 0], step: 1 },
  b1: { lane: "B", x: 300, L: 1, V: [0, 1], step: 2 },
  b2: { lane: "B", x: 460, L: 2, V: [1, 2], step: 3 },
  b3: { lane: "B", x: 620, L: 3, V: [1, 3], step: 4 },
};

const VC_STEPS = [
  { label: "Start", a: [0, [0, 0]], b: [0, [0, 0]], note: "Both nodes start with Lamport counter c = 0 and vector [0, 0]." },
  { label: "a1", a: [1, [1, 0]], b: [0, [0, 0]], note: "A writes x = 1: c becomes 1, vector [1, 0]. A sends the update stamped 1 and [1, 0]." },
  { label: "b1", a: [1, [1, 0]], b: [1, [0, 1]], note: "B writes x = 2 before A's message arrives: c = 1, vector [0, 1]." },
  {
    label: "b2",
    a: [1, [1, 0]],
    b: [2, [1, 2]],
    note: "B receives stamp 1: c = max(1, 1) + 1 = 2. Vector: element-wise max of [0, 1] and [1, 0] is [1, 1], then B's own entry + 1 gives [1, 2].",
  },
  { label: "b3", a: [1, [1, 0]], b: [3, [1, 3]], note: "B writes x = 3: c = 3, vector [1, 3]." },
];

const VC_PAIRS = [
  ["a1-b1", "a1 vs b1", "concurrent: a real conflict"],
  ["a1-b3", "a1 vs b3", "a1 happened before b3"],
  ["b1-b3", "b1 vs b3", "b1 happened before b3"],
];

function vecRel(v1, v2) {
  const le = v1.every((x, i) => x <= v2[i]);
  const ge = v1.every((x, i) => x >= v2[i]);
  if (le && !ge) return "before";
  if (ge && !le) return "after";
  if (le && ge) return "equal";
  return "concurrent";
}

function vstr(v) {
  return `[${v.join(", ")}]`;
}

registerWidget("ds-01-01-vclock", (root) => {
  const state = { step: 0, pair: "a1-b1", pred: null };

  function render() {
    const s = VC_STEPS[state.step];
    const [p1, p2] = state.pair.split("-");
    const e1 = VC_EVENTS[p1];
    const e2 = VC_EVENTS[p2];
    const pairDone = e1.step <= state.step && e2.step <= state.step;

    const evMarks = Object.entries(VC_EVENTS)
      .filter(([, e]) => e.step <= state.step)
      .map(([name, e]) => {
        const y = e.lane === "A" ? 70 : 170;
        const hit = name === p1 || name === p2;
        const nameY = e.lane === "A" ? 52 : 196;
        const valY = e.lane === "A" ? 36 : 212;
        return `<rect x="${e.x - 6}" y="${y - 6}" width="12" height="12" fill="${hit ? "var(--rubric)" : "var(--ink)"}"/>
          ${tx(e.x, nameY, name, { anchor: "middle", bold: true, fill: hit ? "var(--rubric)" : "var(--ink)" })}
          ${tx(e.x, valY, `L=${e.L} ${vstr(e.V)}`, { anchor: "middle", size: 10 })}`;
      })
      .join("");

    const msg =
      state.step >= 1
        ? `${ln(226, 76, state.step >= 3 ? 452 : 360, state.step >= 3 ? 162 : 125, {
            stroke: "var(--slate)",
            dash: state.step < 3,
            marker: state.step >= 3 ? "ds-01-01-vclock-arr" : "",
          })}
           ${tx(state.step >= 3 ? 390 : 330, 108, "msg: 1, [1, 0]", { size: 10, fill: "var(--slate)" })}`
        : "";

    const svg = `
      <svg viewBox="0 0 760 228" role="img" aria-label="Two node timelines with Lamport and vector clock stamps">
        <defs>
          <marker id="ds-01-01-vclock-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${tx(30, 74, "A", { bold: true, size: 13 })}
        ${tx(30, 174, "B", { bold: true, size: 13 })}
        ${ln(70, 70, 730, 70, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ln(70, 170, 730, 170, { stroke: "var(--rule-strong)", sw: 1 })}
        ${msg}
        ${evMarks}
      </svg>`;

    const pairInfo = VC_PAIRS.find((p) => p[0] === state.pair);
    let lam = "not yet happened";
    let vec = "not yet happened";
    if (pairDone) {
      lam = e1.L === e2.L ? `${e1.L} = ${e2.L}: tie, broken by node ID` : `${e1.L} < ${e2.L}`;
      const rel = vecRel(e1.V, e2.V);
      vec = rel === "concurrent" ? `${vstr(e1.V)} vs ${vstr(e2.V)}: concurrent` : `${vstr(e1.V)} ≤ ${vstr(e2.V)}: ${p1} → ${p2}`;
    }

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step}</span><span>${esc(s.label === "Start" ? "no events yet" : `event ${s.label}`)}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Node A", `c=${s.a[0]} ${vstr(s.a[1])}`],
        ["Node B", `c=${s.b[0]} ${vstr(s.b[1])}`],
        [`${pairInfo[1]}: Lamport`, lam],
        [`${pairInfo[1]}: vector`, vec, pairDone && vecRel(e1.V, e2.V) === "concurrent" ? "is-warn" : ""],
      ])}
      <div class="plate-note">${esc(s.note)}${pairDone ? ` Truth for ${esc(pairInfo[1])}: ${esc(pairInfo[2])}.` : ""}</div>`;

    const pred = predict(
      "a1 and b1 both carry Lamport stamp 1. What does comparing <code>[1, 0]</code> with <code>[0, 1]</code> say?",
      [["ab", "a1 → b1"], ["ba", "b1 → a1"], ["conc", "Concurrent"]],
      state.pred,
      "conc",
      "Neither vector is ≤ the other in every entry, so the writes x = 1 and x = 2 are concurrent: a real conflict the Lamport tie would have hidden."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.01C</span>',
      "Lamport vs. Vector Clocks on One Trace",
      detent("st", VC_STEPS.map((x, i) => [i, x.label]), state.step),
      detent("pair", VC_PAIRS.map((p) => [p[0], p[1]]), state.pair),
      body,
      pred
    );

    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "pair", (v) => { state.pair = v; render(); });
    on(root, "pred", (v) => { state.pred = v; state.step = 4; state.pair = "a1-b1"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.02A — Retry storm: plain backoff vs. full jitter
   ========================================================================= */
const JIT_DT = 0.01;
const JIT_N = 800; // 0–8 s
const JIT_BUCKET = 50; // 0.5 s buckets

function uniformConv(f, width) {
  const k = Math.round(width / JIT_DT);
  const pre = [0];
  for (let i = 0; i < f.length; i++) pre.push(pre[i] + f[i]);
  return f.map((_, i) => ((pre[i + 1] - pre[Math.max(0, i - k + 1)]) * JIT_DT) / width);
}

function bucketize(f) {
  const out = [];
  for (let b = 0; b < JIT_N / JIT_BUCKET; b++) {
    let s = 0;
    for (let i = b * JIT_BUCKET; i < (b + 1) * JIT_BUCKET; i++) s += f[i] * JIT_DT;
    out.push(s * 1000);
  }
  return out;
}

const JIT_F1 = Array.from({ length: JIT_N }, (_, i) => (i < 100 ? 1 : 0));
const JIT_F2 = uniformConv(JIT_F1, 2);
const JIT_F3 = uniformConv(JIT_F2, 4);
const JITTER_BUCKETS = [bucketize(JIT_F1), bucketize(JIT_F2), bucketize(JIT_F3)];
const PLAIN_BUCKETS = [0, 1, 2].map((r) =>
  Array.from({ length: 16 }, (_, b) => (b === [2, 6, 14][r] ? 1000 : 0))
);

registerWidget("ds-01-02-jitter", (root) => {
  const state = { mode: "plain", pred: null };

  function render() {
    const series = state.mode === "plain" ? PLAIN_BUCKETS : JITTER_BUCKETS;
    const totals = series[0].map((_, b) => series[0][b] + series[1][b] + series[2][b]);
    const peak = Math.round(Math.max(...totals));
    const fills = ["var(--ink-2)", "var(--rubric)", "var(--warn)"];
    const x0 = 60;
    const bw = 44;
    const base = 200;
    const scale = 150 / 1000;

    const bars = totals
      .map((_, b) => {
        let y = base;
        return [0, 1, 2]
          .map((r) => {
            const h = series[r][b] * scale;
            if (h < 0.3) return "";
            y -= h;
            return `<rect x="${x0 + b * bw + 3}" y="${y.toFixed(1)}" width="${bw - 6}" height="${h.toFixed(1)}" fill="${fills[r]}"/>`;
          })
          .join("");
      })
      .join("");

    const xt = [0, 1, 2, 3, 4, 5, 6, 7, 8]
      .map((s) => `${ln(x0 + s * 88, base, x0 + s * 88, base + 5, { stroke: "var(--slate)", sw: 1 })}${tx(x0 + s * 88, base + 18, `${s} s`, { anchor: "middle", size: 10, fill: "var(--slate)" })}`)
      .join("");

    const svg = `
      <svg viewBox="0 0 780 240" role="img" aria-label="Retry arrivals per half second after a two-second outage">
        ${ln(x0, 50, x0, base, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ln(x0, base, x0 + 16 * bw, base, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ln(x0 - 4, 50, x0 + 16 * bw, 50, { stroke: "var(--rule)", sw: 1, dash: true })}
        ${ln(x0 - 4, 125, x0 + 16 * bw, 125, { stroke: "var(--rule)", sw: 1, dash: true })}
        ${tx(x0 - 8, 54, "1000", { anchor: "end", size: 10, fill: "var(--slate)" })}
        ${tx(x0 - 8, 129, "500", { anchor: "end", size: 10, fill: "var(--slate)" })}
        ${tx(x0 - 8, base + 4, "0", { anchor: "end", size: 10, fill: "var(--slate)" })}
        ${bars}
        ${xt}
        <rect x="430" y="12" width="10" height="10" fill="var(--ink-2)"/>${tx(446, 21, "1st retry", { size: 10 })}
        <rect x="530" y="12" width="10" height="10" fill="var(--rubric)"/>${tx(546, 21, "2nd", { size: 10 })}
        <rect x="590" y="12" width="10" height="10" fill="var(--warn)"/>${tx(606, 21, "3rd", { size: 10 })}
        ${tx(x0, 21, "arrivals per 0.5 s", { size: 10, fill: "var(--slate)" })}
        ${tx(x0 + 16 * bw, 236, "seconds after outage", { anchor: "end", size: 10, fill: "var(--slate)" })}
      </svg>`;

    const plain = state.mode === "plain";
    const formula = plain
      ? "sleep_k = base · 2^k = 1 s, 2 s, 4 s"
      : "sleep_k = uniform(0, min(cap, base · 2^k))";
    const body = `
      <div class="formula-banner"><span>${esc(formula)}</span><span class="formula-result">${plain ? "same instant for all" : "spread at random"}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Retries sent", "3,000"],
        ["Peak per 0.5 s", peak.toLocaleString("en-US"), plain ? "is-bad" : "is-ok"],
        ["Shape", plain ? "walls at 1, 3, 7 s" : "~1000 → ~500 → ~250 /s"],
      ])}
      <div class="plate-note ${plain ? "is-bad" : "is-ok"}">${
        plain
          ? "Every client started its timer at the same instant, so each retry wave lands in a few milliseconds: 1,000 requests at 1 s, 3 s, and 7 s, each hitting a server that is just getting up."
          : "Each client sleeps a random time inside the window. The 1st retries spread over 0–1 s (~1,000/s), the 2nd over 2 s (~500/s), the 3rd over 4 s (~250/s): a falling rate the server can absorb."
      }</div>`;

    const pred = predict(
      "Switching 1,000 clients from plain backoff to full jitter changes what about their 3,000 retries?",
      [["fewer", "Fewer are sent"], ["spread", "Same count, spread out"], ["later", "All arrive later"]],
      state.pred,
      "spread",
      "Jitter doesn't drop or delay retries on average; it randomizes each sleep inside the same bound, so the waves flatten into a smooth, falling arrival rate."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.02A</span>',
      "Retry Storm: Plain Backoff vs. Full Jitter",
      detent("mode", [["plain", "Plain backoff"], ["jitter", "Full jitter"]], state.mode),
      "",
      body,
      pred
    );

    on(root, "mode", (v) => { state.mode = v; render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "jitter"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.02B — Idempotency key table and the atomic commit
   ========================================================================= */
const IDEM_MODES = [
  ["atomic", "Atomic commit"],
  ["charge", "Charge, crash, then key"],
  ["key", "Key, crash, then charge"],
];

const IDEM_STEPS = {
  atomic: [
    { client: "sends (c-17, 42)", seq: "42", res: "{charge_id: 9930}", charges: ["9930  $50"], note: "42 > 41: new. The charge and the row update commit in one transaction.", cls: "" },
    { client: "timed out", seq: "42", res: "{charge_id: 9930}", charges: ["9930  $50"], note: "The reply is lost. The client times out and keeps the same key for its retry.", cls: "is-warn" },
    { client: "retry → 9930", seq: "42", res: "{charge_id: 9930}", charges: ["9930  $50"], note: "42 = 42: duplicate. The server returns the cached {charge_id: 9930} without charging again.", cls: "is-ok" },
  ],
  charge: [
    { client: "sends (c-17, 42)", seq: "41", res: "{charge_id: 9921}", charges: ["9930  $50"], note: "Charge 9930 commits as its own write; the server crashes before the key row is updated.", cls: "is-warn" },
    { client: "timed out", seq: "41", res: "{charge_id: 9921}", charges: ["9930  $50"], note: "The client times out. The table still says c-17's last request is 41.", cls: "is-warn" },
    { client: "retry → 9931", seq: "42", res: "{charge_id: 9931}", charges: ["9930  $50", "9931  $50"], note: "42 > 41 looks new, so the server charges again: $100 for one purchase.", cls: "is-bad" },
  ],
  key: [
    { client: "sends (c-17, 42)", seq: "42", res: "{charge_id: 9930}", charges: [], note: "The key row commits first; the server crashes before the charge is made.", cls: "is-warn" },
    { client: "timed out", seq: "42", res: "{charge_id: 9930}", charges: [], note: "The client times out. The table claims request 42 succeeded.", cls: "is-warn" },
    { client: "retry → 9930", seq: "42", res: "{charge_id: 9930}", charges: [], note: "42 = 42 looks like a duplicate, so the server reports success for money that never moved.", cls: "is-bad" },
  ],
};

registerWidget("ds-01-02-idem", (root) => {
  const state = { mode: "atomic", step: 0 };

  function render() {
    const s = IDEM_STEPS[state.mode][state.step];
    const changed = s.seq === "42";
    const chargeRows = s.charges.length
      ? s.charges.map((c, i) => tx(605, 92 + i * 22, c, { fill: i > 0 ? "var(--rubric)" : "var(--ink)", bold: i > 0 })).join("")
      : tx(605, 92, "(none)", { fill: "var(--slate)" });

    const svg = `
      <svg viewBox="0 0 780 180" role="img" aria-label="Client, deduplication table, and charges ledger">
        ${box(20, 40, 180, 110)}
        ${tx(110, 64, "client c-17", { anchor: "middle", bold: true })}
        ${tx(110, 88, "(c-17, 42): $50", { anchor: "middle", size: 10.5 })}
        ${tx(110, 116, s.client, { anchor: "middle", size: 10.5, fill: state.step === 1 ? "var(--rubric)" : "var(--ink-2)" })}

        ${box(230, 40, 330, 110)}
        ${tx(244, 62, "client_id", { size: 10, fill: "var(--slate)" })}
        ${tx(324, 62, "seq_no", { size: 10, fill: "var(--slate)" })}
        ${tx(384, 62, "cached result", { size: 10, fill: "var(--slate)" })}
        ${ln(236, 70, 554, 70, { stroke: "var(--rule)", sw: 1 })}
        ${box(236, 76, 318, 28, { fill: changed ? "var(--rubric-soft)" : "var(--bone)", stroke: changed ? "var(--rubric)" : "var(--rule)", sw: 1 })}
        ${tx(244, 95, "c-17")}
        ${tx(324, 95, s.seq, { bold: changed })}
        ${tx(384, 95, s.res, { size: 10.5 })}
        ${tx(244, 129, "c-23", { fill: "var(--ink-2)" })}
        ${tx(324, 129, "7", { fill: "var(--ink-2)" })}
        ${tx(384, 129, "{charge_id: 9877}", { size: 10.5, fill: "var(--ink-2)" })}

        ${box(590, 40, 170, 110, { fill: s.charges.length === 1 ? "var(--bone-elevated)" : "var(--rubric-soft)", stroke: s.charges.length === 1 ? "var(--rule-strong)" : "var(--rubric)" })}
        ${tx(605, 64, "charges", { bold: true })}
        ${chargeRows}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step + 1}</span><span>${esc(["(c-17, 42): charge $50", "reply lost; client times out", "retry (c-17, 42)"][state.step])}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.02B</span>',
      "Idempotency Key: Charge and Record Together",
      detent("st", [[0, "1. Request"], [1, "2. Timeout"], [2, "3. Retry"]], state.step),
      detent("mode", IDEM_MODES, state.mode),
      body
    );

    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "mode", (v) => { state.mode = v; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.02C — Fencing tokens stop a paused lease holder
   ========================================================================= */
const FENCE_STEPS = [
  { label: "1. C1 acquires", code: "lock service grants client 1 a 10 s lease, token 33" },
  { label: "2. C1 pauses", code: "lease.still_valid() → true, then a 15 s GC pause" },
  { label: "3. C2 acquires", code: "client 1's lease expired; client 2 gets token 34" },
  { label: "4. C2 writes", code: "storage.write(file, data), token 34" },
  { label: "5. C1 writes", code: "client 1 wakes: storage.write(file, data), token 33" },
];

registerWidget("ds-01-02-fence", (root) => {
  const state = { step: 0, check: true, pred: null };

  function render() {
    const st = state.step;
    const check = state.check;
    const holder = st >= 2 ? "C2" : "C1";
    const highest = st >= 3 ? "34" : "—";
    let file = "v0";
    if (st >= 3) file = "C2's data";
    if (st >= 4 && !check) file = "C1's stale data";
    const c1Status = ["lease valid", "GC pause 15 s", "paused", "paused", "wakes, writes"][st];
    const c2Status = st >= 2 ? (st >= 3 ? "wrote, token 34" : "token 34") : "waiting";
    const rejected = st === 4 && check;
    const corrupt = st === 4 && !check;

    let arrow = "";
    if (st === 0) arrow = `${ln(230, 110, 172, 110, { marker: "ds-01-02-fence-arr" })}${tx(200, 102, "33", { anchor: "middle", size: 10 })}`;
    if (st === 2)
      arrow = `<path d="M305 160 L305 184 L725 184 L725 162" fill="none" stroke="var(--ink)" stroke-width="1.3" marker-end="url(#ds-01-02-fence-arr)"/>${tx(515, 178, "token 34", { anchor: "middle", size: 10 })}`;
    if (st === 3) arrow = `${ln(650, 110, 592, 110, { marker: "ds-01-02-fence-arr" })}${tx(620, 102, "34", { anchor: "middle", size: 10 })}`;
    if (st === 4)
      arrow = `<path d="M95 60 L95 34 L515 34 L515 58" fill="none" stroke="var(--rubric)" stroke-width="1.5" marker-end="url(#ds-01-02-fence-arr-r)"/>${tx(305, 28, "write, token 33", { anchor: "middle", size: 10, fill: "var(--rubric)" })}`;

    const svg = `
      <svg viewBox="0 0 800 196" role="img" aria-label="Client 1, lock service, storage, and client 2 exchanging fencing tokens">
        <defs>
          <marker id="ds-01-02-fence-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
          </marker>
          <marker id="ds-01-02-fence-arr-r" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${box(20, 60, 150, 100, { dash: st >= 1 && st <= 3, fill: st >= 1 && st <= 3 ? "var(--warn-soft)" : "var(--bone-elevated)", stroke: st >= 1 && st <= 3 ? "var(--warn)" : "var(--rule-strong)" })}
        ${tx(95, 84, "client 1", { anchor: "middle", bold: true })}
        ${tx(95, 108, "token 33", { anchor: "middle" })}
        ${tx(95, 132, c1Status, { anchor: "middle", size: 10.5, fill: "var(--ink-2)" })}

        ${box(230, 60, 150, 100)}
        ${tx(305, 84, "lock service", { anchor: "middle", bold: true })}
        ${tx(305, 108, `holder: ${holder}`, { anchor: "middle" })}
        ${tx(305, 132, `lease 10 s`, { anchor: "middle", size: 10.5, fill: "var(--ink-2)" })}

        ${box(440, 60, 150, 100, { fill: corrupt ? "var(--rubric-soft)" : rejected ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: corrupt ? "var(--rubric)" : rejected ? "var(--ok)" : "var(--rule-strong)" })}
        ${tx(515, 84, "storage", { anchor: "middle", bold: true })}
        ${tx(515, 108, `highest: ${highest}`, { anchor: "middle" })}
        ${tx(515, 132, file, { anchor: "middle", size: 10.5, fill: corrupt ? "var(--rubric)" : "var(--ink-2)" })}
        ${rejected ? tx(515, 152, "rejected: 33 < 34", { anchor: "middle", size: 10, bold: true, fill: "var(--ok)" }) : ""}

        ${box(650, 60, 150, 100, { fill: st >= 2 ? "var(--bone-elevated)" : "var(--bone)", stroke: st >= 2 ? "var(--rule-strong)" : "var(--rule)", dash: st < 2 })}
        ${tx(725, 84, "client 2", { anchor: "middle", bold: true })}
        ${tx(725, 108, st >= 2 ? "token 34" : "no lease", { anchor: "middle" })}
        ${tx(725, 132, c2Status, { anchor: "middle", size: 10.5, fill: "var(--ink-2)" })}
        ${arrow}
      </svg>`;

    const notes = [
      ["The lock service grants client 1 a lease and fencing token 33. Every grant gets a larger token.", ""],
      ["Client 1 checks its lease (valid) and then freezes in a 15 s GC pause, longer than the 10 s lease.", "is-warn"],
      ["Client 1's lease expires while it is paused. Client 2 acquires the lock with token 34.", "is-warn"],
      ["Client 2 writes with token 34. Storage records 34 as the highest token it has accepted.", ""],
      check
        ? ["Client 1's write arrives carrying 33 after storage has seen 34, so storage refuses it, however long client 1 was paused.", "is-ok"]
        : ["Storage doesn't check tokens, so client 1's write lands and overwrites client 2's data. Client 1 still believes it holds the lock.", "is-bad"],
    ][st];

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${st + 1}</span><span>${esc(FENCE_STEPS[st].code)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${notes[1]}">${esc(notes[0])}</div>`;

    const pred = predict(
      "Client 1 checked <code>lease.still_valid()</code> right before writing. Which component must reject its stale write?",
      [["lock", "Lock service"], ["client", "Client 1 itself"], ["storage", "Storage"]],
      state.pred,
      "storage",
      "Only the resource receiving the write sees the token at arrival time. The lock service can't recall a packet already in flight, and client 1 can't observe its own pause."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.02C</span>',
      "Fencing Tokens vs. a Paused Lease Holder",
      detent("st", FENCE_STEPS.map((s, i) => [i, s.label]), st),
      toggle("check", check, "Storage rejects tokens below the highest seen"),
      body,
      pred
    );

    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "tg", (_v, e) => { state.check = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.step = 4; render(); });
  }

  render();
});

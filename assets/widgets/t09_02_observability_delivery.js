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

function fmt(n, d = 0) {
  const [i, f] = Number(n).toFixed(d).split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : "");
}

/* =========================================================================
   Plate 09.03A — Averaging Summary p99s vs. summing Histogram buckets
   ========================================================================= */
const BUCKETS = [0.05, 0.1, 0.5, 5.0];
const BUCKET_LABELS = ['le="0.05"', 'le="0.1"', 'le="0.5"', 'le="5.0"', 'le="+Inf"'];
const POD_A = 10000;

function fleetQuantile(nB) {
  const a = [POD_A, POD_A, POD_A, POD_A, POD_A];
  const b = [0, 0, 0, nB, nB];
  const sum = a.map((v, i) => v + b[i]);
  const total = sum[4];
  const rank = 0.99 * total;
  const i = sum.findIndex((c) => c >= rank);
  const lower = i > 0 ? BUCKETS[i - 1] : 0;
  const prev = i > 0 ? sum[i - 1] : 0;
  const count = sum[i] - prev;
  const sec = lower + (BUCKETS[i] - lower) * ((rank - prev) / count);
  return { a, b, sum, total, rank, i, lower, prev, count, ms: sec * 1000 };
}

registerWidget("ops-02-01-histogram", (root) => {
  const state = { mode: "avg", nB: 10, pred: null };

  function render() {
    const q = fleetQuantile(state.nB);
    const trueMs = state.nB / q.total > 0.01 ? 5000 : 50;
    const avg = (50 + 5000) / 2;
    const reported = state.mode === "avg" ? avg : q.ms;
    let svg;
    if (state.mode === "avg") {
      svg = `<svg viewBox="0 0 680 180" role="img" aria-label="Two per-Pod Summary p99 values averaged">`;
      svg += R(20, 24, 220, 56);
      svg += T(32, 46, `Pod A · ${fmt(POD_A)} requests`, { size: 10.5, fill: "var(--slate)" });
      svg += T(32, 68, "Summary p99 = 50 ms", { weight: 600 });
      svg += R(20, 100, 220, 56);
      svg += T(32, 122, `Pod B · ${fmt(state.nB)} requests`, { size: 10.5, fill: "var(--slate)" });
      svg += T(32, 144, "Summary p99 = 5,000 ms", { weight: 600 });
      svg += Ln(240, 52, 300, 80, "var(--rule-strong)");
      svg += Ln(240, 128, 300, 100, "var(--rule-strong)");
      svg += R(300, 62, 160, 56, "var(--rubric-soft)", "var(--rubric)");
      svg += T(380, 84, "avg of the p99s", { size: 10.5, fill: "var(--slate)", anchor: "middle" });
      svg += T(380, 106, `${fmt(avg)} ms`, { size: 14, weight: 600, fill: "var(--rubric)", anchor: "middle" });
      svg += R(490, 62, 170, 56, "var(--ok-soft)", "var(--ok)");
      svg += T(575, 84, "true fleet p99", { size: 10.5, fill: "var(--slate)", anchor: "middle" });
      svg += T(575, 106, trueMs === 50 ? "≈ 50 ms" : "5,000 ms", { size: 14, weight: 600, fill: "var(--ok)", anchor: "middle" });
    } else {
      svg = `<svg viewBox="0 0 680 180" role="img" aria-label="Cumulative histogram bucket counts per Pod and summed">`;
      BUCKET_LABELS.forEach((l, j) => (svg += T(210 + j * 100, 26, l, { size: 10, fill: "var(--slate)", anchor: "middle" })));
      [["Pod A", q.a, 36], ["Pod B", q.b, 72], ["sum by (le)", q.sum, 108]].forEach(([label, row, y]) => {
        const isSum = label.startsWith("sum");
        svg += T(20, y + 20, label, { weight: isSum ? 600 : 400, fill: isSum ? "var(--ink)" : "var(--ink-2)" });
        row.forEach((v, j) => {
          const hit = isSum && j === q.i;
          svg += R(160 + j * 100, y, 100, 30, hit ? "var(--rubric-soft)" : "var(--bone-elevated)", hit ? "var(--rubric)" : "var(--rule-strong)");
          svg += T(210 + j * 100, y + 20, fmt(v), { anchor: "middle", weight: isSum ? 600 : 400 });
        });
      });
      svg += T(20, 166, `p99 rank = 0.99 × ${fmt(q.total)} = ${fmt(q.rank, 1)}`, { fill: "var(--ink-2)" });
      svg += T(660, 166, `lands in ${BUCKET_LABELS[q.i]}`, { fill: "var(--rubric)", weight: 600, anchor: "end" });
    }
    svg += `</svg>`;

    const banner = state.mode === "avg"
      ? `<span>(50 + 5,000) / 2</span><span class="formula-result">${fmt(avg)} ms</span>`
      : `<span>${q.lower} + (${BUCKETS[q.i]} − ${q.lower}) × (${fmt(q.rank, 1)} − ${fmt(q.prev)}) / ${fmt(q.count)}</span><span class="formula-result">${fmt(q.ms, 1)} ms</span>`;

    const NOTES = {
      "avg-10": ["Averaging reports 2,525 ms, yet 99.9% of requests finished in 50 ms. Pod B's 10 requests weigh as much as Pod A's 10,000. Quantiles are order statistics; they do not average.", "is-bad"],
      "avg-200": ["Still 2,525 ms: the average ignores traffic share completely. Now 2% of requests are slow, so the true p99 is 5,000 ms and the average underestimates it.", "is-bad"],
      "sum-10": ["Summing bucket counts rebuilds the exact fleet distribution. Rank 9,909.9 falls inside the first bucket, so <code>histogram_quantile</code> reports about 50 ms.", "is-ok"],
      "sum-200": ["The rank lands in the <code>le=\"5.0\"</code> bucket. <code>histogram_quantile</code> interpolates linearly between 0.5 s and 5.0 s and reports 2,705 ms against a true 5,000 ms. The bucket is right; the bounds limit the precision.", "is-warn"],
    };
    const [note, cls] = NOTES[`${state.mode}-${state.nB}`];
    const err = Math.abs(reported - trueMs) / trueMs;

    const body = `
      <div class="formula-banner">${banner}</div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Fleet requests", fmt(q.total)],
        ["True fleet p99", `${fmt(trueMs)} ms`, "is-ok"],
        ["Reported p99", `${fmt(reported, reported < 100 ? 1 : 0)} ms`, err < 0.05 ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.03A</span>',
      "Fleet p99: Averaging Summaries vs. Summing Histograms",
      group("mode", [["avg", "avg(Summary p99)"], ["sum", "Histogram: sum by (le)"]], state.mode),
      `<span class="lab-toggle">Pod B traffic (all 5,000 ms):</span>${group("nb", [[10, "10 requests"], [200, "200 requests"]], state.nB)}`,
      body,
      predictBar(state, {
        prompt: "Pod A: 10,000 requests, Summary p99 50 ms. Pod B: 10 requests, Summary p99 5,000 ms. What does averaging the two p99s report?",
        choices: [["50", "≈ 50 ms"], ["2525", "2,525 ms"], ["5000", "5,000 ms"]],
        answer: "2525",
        why: "(50 + 5,000) / 2 = 2,525 ms, about 50 times the true fleet p99. Only the bucket counts can be added across Pods.",
      })
    );

    onClick(root, "mode", (v) => { state.mode = v; render(); });
    onClick(root, "nb", (v) => { state.nB = Number(v); render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.mode = "avg"; state.nB = 10; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.03B — Label cardinality: series = product of label value counts
   ========================================================================= */
const CARD_LABELS = [
  ["method", 4],
  ["status", 5],
  ["route", 20],
  ["user_id", 1000000],
];

registerWidget("ops-02-01-cardinality", (root) => {
  const state = { on: { method: true, status: true, route: true, user_id: false } };

  function render() {
    const sel = CARD_LABELS.filter(([k]) => state.on[k]);
    const series = sel.reduce((p, [, n]) => p * n, 1);
    const X = (v) => 60 + (Math.log10(v) / 9) * 560;
    const bad = series >= 1e6;

    let svg = `<svg viewBox="0 0 680 166" role="img" aria-label="Series count on a log scale and the label factors">`;
    svg += T(20, 20, "http_requests_total: in-memory series", { size: 10.5, fill: "var(--slate)", weight: 600 });
    svg += R(X(1e6), 36, X(1e9) - X(1e6), 36, "var(--warn-soft)", "var(--warn)", true);
    svg += T(X(1e6) + 6, 31, "millions of series", { size: 10, fill: "var(--warn)" });
    svg += R(60, 44, Math.max(2, X(series) - 60), 20, bad ? "var(--rubric-soft)" : "var(--ok-soft)", bad ? "var(--rubric)" : "var(--ok)");
    svg += Ln(60, 76, 620, 76, "var(--ink)", { w: 1 });
    [[1, "1"], [1e3, "1e3"], [1e6, "1e6"], [1e9, "1e9"]].forEach(([v, l]) => {
      svg += Ln(X(v), 76, X(v), 81, "var(--ink)", { w: 1 });
      svg += T(X(v), 94, l, { size: 10, fill: "var(--slate)", anchor: "middle" });
    });
    CARD_LABELS.forEach(([k, n], i) => {
      const on = state.on[k];
      const x = 20 + i * 165;
      const hot = k === "user_id" && on;
      svg += R(x, 108, 150, 46, hot ? "var(--rubric-soft)" : on ? "var(--bone-elevated)" : "var(--bone)", hot ? "var(--rubric)" : on ? "var(--ink)" : "var(--rule)", !on);
      svg += T(x + 10, 127, k, { weight: 600, fill: on ? "var(--ink)" : "var(--slate)" });
      svg += T(x + 10, 145, `× ${fmt(n)} values`, { size: 10, fill: on ? "var(--ink-2)" : "var(--slate)" });
    });
    svg += `</svg>`;

    const expr = sel.length ? sel.map(([, n]) => fmt(n)).join(" × ") : "no labels";
    const others = sel.filter(([k]) => k !== "user_id").reduce((p, [, n]) => p * n, 1);
    const note = state.on.user_id
      ? `Each <code>user_id</code> value multiplies every other combination: ${fmt(others)} × 1,000,000 = ${fmt(series)} series, each held in Prometheus memory, which runs out and is OOM-killed. Put <code>user_id</code>, <code>request_id</code> and <code>trace_id</code> in structured logs and trace span attributes instead.`
      : `Every unique combination of label values is its own in-memory series. With bounded labels this metric stays at ${fmt(series)} series however much traffic it counts.`;

    const body = `
      <div class="formula-banner"><span>series = ${expr}</span><span class="formula-result">${fmt(series)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${state.on.user_id ? "is-bad" : "is-ok"}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.03B</span>',
      "Label Cardinality Multiplies Series",
      "",
      CARD_LABELS.map(([k, n]) => toggle(k.replace("_", ""), state.on[k], `${k} (${fmt(n)})`)).join(""),
      body
    );

    CARD_LABELS.forEach(([k]) => onToggle(root, k.replace("_", ""), (on) => { state.on[k] = on; render(); }));
  }

  render();
});

/* =========================================================================
   Plate 09.03C — Burn rate, and 1h-only vs. 1h + 5m alert windows
   ========================================================================= */
const OUTAGE_MIN = 10;
const THRESH = 14.4;
const BURN_TIMES = [5, 9, 10, 12, 15, 30, 62];

function overlapMin(a, b) {
  return Math.max(0, Math.min(b, OUTAGE_MIN) - Math.max(a, 0));
}

// Analytic firing interval of one window (length w min) for a 10-minute outage at burn b.
function windowFires(b, w) {
  const lag = (THRESH * w) / b; // minutes of outage inside the window needed to exceed 14.4
  const full = Math.min(w, OUTAGE_MIN);
  if (b * (full / w) <= THRESH) return null;
  return [lag, OUTAGE_MIN + w - lag];
}

registerWidget("ops-02-01-burnrate", (root) => {
  const state = { rate: 10, both: false, t: 10, pred: null };

  function render() {
    const burn = state.rate / 0.1; // error % / (100% − 99.9%)
    const b1h = (m) => (burn * overlapMin(m - 60, m)) / 60;
    const b5m = (m) => (burn * overlapMin(m - 5, m)) / 5;
    const w1 = windowFires(burn, 60);
    const w5 = windowFires(burn, 5);
    let page = w1;
    if (state.both) page = w1 && w5 ? [Math.max(w1[0], w5[0]), Math.min(w1[1], w5[1])] : null;
    if (page && page[0] >= page[1]) page = null;
    const tNow = state.t;
    const firingNow = !!page && tNow > page[0] && tNow < page[1];

    const X = (m) => 60 + m * (580 / 70);
    const Y = (v) => 180 - Math.min(v, 30) * (140 / 30);
    const pts = (f) => {
      const out = [];
      for (let m = 0; m <= 70; m += 0.25) out.push(`${X(m).toFixed(1)},${Y(f(m)).toFixed(1)}`);
      return out.join(" ");
    };

    let svg = `<svg viewBox="0 0 680 228" role="img" aria-label="Burn rate over time for 1h and 5m windows">`;
    svg += R(X(0), 40, X(OUTAGE_MIN) - X(0), 140, "var(--warn-soft)", "var(--warn)", true);
    svg += T(X(5), 174, "outage", { size: 10, fill: "var(--warn)", anchor: "middle" });
    svg += Ln(430, 16, 450, 16, "var(--ink)", { w: 1.6 });
    svg += T(456, 20, "1h burn", { size: 10 });
    svg += Ln(530, 16, 550, 16, "var(--warn)", { w: 1.6, dash: true });
    svg += T(556, 20, "5m burn", { size: 10 });
    svg += Ln(X(0), Y(THRESH), X(70), Y(THRESH), "var(--rubric)", { dash: true, w: 1 });
    svg += T(52, Y(THRESH) + 4, "14.4", { size: 10, fill: "var(--rubric)", anchor: "end" });
    svg += T(52, 44, "30", { size: 10, fill: "var(--slate)", anchor: "end" });
    svg += T(52, 184, "0", { size: 10, fill: "var(--slate)", anchor: "end" });
    svg += `<polyline points="${pts(b5m)}" fill="none" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="4 3"/>`;
    svg += `<polyline points="${pts(b1h)}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`;
    if (burn > 30) svg += T(X(14) + 4, 54, `5m peaks at ${burn}`, { size: 10, fill: "var(--warn)" });
    svg += Ln(X(0), 180, X(70), 180, "var(--ink)", { w: 1 });
    for (let m = 0; m <= 70; m += 10) svg += T(X(m), 194, String(m), { size: 10, fill: "var(--slate)", anchor: "middle" });
    svg += T(X(70) + 12, 194, "min", { size: 10, fill: "var(--slate)" });
    svg += T(52, 213, "PAGE", { size: 10, fill: "var(--rubric)", weight: 600, anchor: "end" });
    svg += R(X(0), 204, X(70) - X(0), 12, "var(--bone)", "var(--rule)");
    if (page) svg += R(X(page[0]), 204, X(page[1]) - X(page[0]), 12, "var(--rubric)", "var(--rubric)");
    svg += Ln(X(tNow), 30, X(tNow), 218, "var(--ink-2)", { w: 1, dash: true });
    svg += `</svg>`;

    let note;
    let cls;
    if (!page) {
      note = `A 10-minute blip at ${state.rate}% errors uses ${fmt((OUTAGE_MIN * state.rate) / 100, 1)} min of the 43.2-minute budget (${fmt((OUTAGE_MIN * state.rate) / 100 / 0.432, 2)}%). The 1h average peaks at ${fmt(b1h(OUTAGE_MIN), 1)}, so it never pages. A 5m-only rule would have paged on it.`;
      cls = "is-ok";
    } else if (!state.both) {
      note = `Pages at ${fmt(page[0], 1)} min, once the 1h average passes 14.4. After the fix at 10 min the 1h window still holds all 10 bad minutes, so the page stays on until ${fmt(page[1], 1)} min.`;
      cls = "is-warn";
    } else {
      note = `Pages at ${fmt(page[0], 1)} min; the 1h window is the slower one to cross. The 5m window empties 5 minutes after the fix, so the page resolves at ${fmt(page[1], 1)} min.`;
      cls = "is-ok";
    }

    const body = `
      <div class="formula-banner">
        <span>burn rate = ${state.rate}% / (1 − 0.999) = ${burn}</span>
        <span class="formula-result">budget gone in ${fmt(720 / burn, 1)} h</span>
      </div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        [`1h burn at t=${tNow}`, fmt(b1h(tNow), 1), b1h(tNow) > THRESH ? "is-bad" : ""],
        [`5m burn at t=${tNow}`, fmt(b5m(tNow), 1), b5m(tNow) > THRESH ? "is-bad" : ""],
        [`Page at t=${tNow}`, firingNow ? "FIRING" : "quiet", firingNow ? "is-bad" : "is-ok"],
        ["Page window", page ? `${fmt(page[0], 1)} → ${fmt(page[1], 1)} min` : "never pages"],
      ])}
      <div class="plate-note ${cls}">${esc(note)}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.03C</span>',
      "Burn-Rate Paging: One Window vs. Two",
      group("rate", [[10, "10% errors"], [2, "2% errors"]], state.rate),
      `${toggle("both", state.both, "also require 5m window &gt; 14.4")}
       ${group("t", BURN_TIMES.map((m) => [m, `t=${m}`]), tNow)}`,
      body,
      predictBar(state, {
        prompt: "SLO 99.9%. A 10% error outage runs from t = 0 to t = 10 min. With the 1h-only rule (<code>burn &gt; 14.4</code>), when does the page resolve?",
        choices: [["10", "≈ 10 min"], ["14", "≈ 14 min"], ["61", "≈ 61 min"]],
        answer: "61",
        why: "The 1h window keeps averaging the 10 bad minutes until enough slide out; burn 100 × (70 − t) / 60 drops below 14.4 at t ≈ 61.4 min. Requiring the 5m window too resolves it at ≈ 14.3 min.",
      })
    );

    onClick(root, "rate", (v) => { state.rate = Number(v); render(); });
    onClick(root, "t", (v) => { state.t = Number(v); render(); });
    onToggle(root, "both", (on) => { state.both = on; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.rate = 10; state.both = false; state.t = 30; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.04A — Blast radius: big-bang, rolling, blue/green, canary
   ========================================================================= */
const STRATS = {
  bigbang: { label: "Big-bang", rollback: "rebuild + redeploy all" },
  rolling: { label: "Rolling", rollback: "re-roll previous SHA (min)" },
  bluegreen: { label: "Blue/Green", rollback: "flip LB back to blue" },
  canary: { label: "Canary", rollback: "shift 1% off canary" },
};

function stratStages(strat, bug) {
  if (strat === "bigbang") return [{ l: "Deploy all", v2: 100, r1: 0, r2: 100 }];
  if (strat === "rolling") return [25, 50, 75, 100].map((p) => ({ l: `${p}% replaced`, v2: p, r1: 100 - p, r2: p }));
  if (strat === "bluegreen") return [{ l: "Green up", v2: 0, r1: 100, r2: 100 }, { l: "Flip LB", v2: 100, r1: 100, r2: 100 }];
  if (bug) return [{ l: "1% canary", v2: 1, r1: 99, r2: 1 }, { l: "Auto-rollback", v2: 0, r1: 100, r2: 0 }];
  return [1, 5, 25, 100].map((p) => ({ l: `${p}% canary`, v2: p, r1: 100 - p, r2: p }));
}

function rolloutNote(strat, i, st, bug) {
  const fail = st.v2 / 100;
  if (!bug) {
    if (strat === "bigbang") return ["All 100 replicas switch at once. Fine this time, but a bug would reach every user with no old version left running.", "is-warn"];
    if (strat === "rolling") return [`${st.v2}% of replicas run v2. Old and new code serve side by side, so APIs and schemas must work in both directions.`, ""];
    if (strat === "bluegreen") return i === 0
      ? ["Green runs beside blue: 200 replicas, double compute, and still 0% of traffic on green.", ""]
      : ["The load balancer moves 100% of users to green at once. Blue stays up for an instant flip back.", "is-ok"];
    return [`${st.v2}% of traffic on v2 with healthy metrics compared to the v1 baseline; the controller ramps to the next step.`, "is-ok"];
  }
  if (strat === "bigbang") return ["All 100 replicas run v2: 1% of all requests fail across the whole fleet, and recovery means redeploying everything.", "is-bad"];
  if (strat === "rolling") return [`No gate stops the roll: ${st.v2}% of replicas run v2 and ${fail}% of all requests fail. Rolling back re-rolls the previous SHA, which takes minutes.`, "is-bad"];
  if (strat === "bluegreen") return i === 0
    ? ["Green holds the bug but serves no traffic yet. Verification before the flip is the only gate.", "is-warn"]
    : ["Every user moved at once: 1% of all requests fail. Rollback is instant because blue is still running: flip the LB back.", "is-bad"];
  return i === 0
    ? ["The canary's error rate is 1% against a 0% baseline. The controller's Prometheus query sees the regression within its analysis window.", "is-warn"]
    : ["The controller aborts and shifts the 1% back to v1. 99% of users never touched v2.", "is-ok"];
}

registerWidget("ops-02-02-canary", (root) => {
  const state = { strat: "canary", bug: true, stage: 0, pred: null };

  function grid(x, n, fill, stroke) {
    let s = "";
    for (let k = 0; k < 100; k++) {
      const on = k < n;
      s += R(x + (k % 10) * 17, 34 + Math.floor(k / 10) * 17, 15, 15, on ? fill : "var(--bone)", on ? stroke : "var(--rule)");
    }
    return s;
  }

  function render() {
    const stages = stratStages(state.strat, state.bug);
    if (state.stage >= stages.length) state.stage = 0;
    const st = stages[state.stage];
    const failPct = state.bug ? st.v2 / 100 : 0;
    const v2Fill = state.bug ? "var(--rubric-soft)" : "var(--ok-soft)";
    const v2Stroke = state.bug ? "var(--rubric)" : "var(--ok)";

    let svg = `<svg viewBox="0 0 680 212" role="img" aria-label="Replica grids for v1 and v2 and the traffic split">`;
    svg += T(20, 24, `v1 / blue replicas: ${st.r1}`, { size: 10, fill: "var(--slate)", weight: 600 });
    svg += grid(20, st.r1, "var(--bone-recessed)", "var(--ink)");
    svg += T(220, 24, `v2 / green replicas: ${st.r2}`, { size: 10, fill: "var(--slate)", weight: 600 });
    svg += grid(220, st.r2, v2Fill, v2Stroke);
    svg += T(420, 24, "TRAFFIC", { size: 10, fill: "var(--slate)", weight: 600 });
    svg += R(420, 34, 240, 22, "var(--bone-recessed)", "var(--ink)");
    if (st.v2 > 0) svg += R(420 + 240 * (1 - st.v2 / 100), 34, Math.max(2, 240 * (st.v2 / 100)), 22, v2Fill, v2Stroke);
    svg += T(420, 74, `v1 ${100 - st.v2}% · v2 ${st.v2}%`, { size: 10.5 });
    svg += T(420, 106, "FAILING, SHARE OF ALL REQUESTS", { size: 10, fill: "var(--slate)", weight: 600 });
    svg += T(420, 134, `${failPct}%`, { size: 20, weight: 600, fill: failPct ? "var(--rubric)" : "var(--ok)" });
    svg += T(420, 166, "ROLLBACK", { size: 10, fill: "var(--slate)", weight: 600 });
    svg += T(420, 184, STRATS[state.strat].rollback, { size: 11 });
    svg += `</svg>`;

    const [note, cls] = rolloutNote(state.strat, state.stage, st, state.bug);
    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["v2 traffic", `${st.v2}%`],
        ["Failing requests", `${failPct}% of all`, failPct ? "is-bad" : "is-ok"],
        ["Replicas running", String(st.r1 + st.r2), st.r1 + st.r2 > 100 ? "is-warn" : ""],
      ])}
      <div class="plate-note ${cls}">${esc(note)}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.04A</span>',
      "Rollout Blast Radius for a 1% Bug",
      group("strat", Object.entries(STRATS).map(([k, v]) => [k, v.label]), state.strat),
      `${toggle("bug", state.bug, "v2 fails 1% of its requests")}
       ${group("stage", stages.map((s, i) => [i, s.l]), state.stage)}`,
      body,
      predictBar(state, {
        prompt: "The bug fails 1% of the requests that reach v2. The canary takes 1% of traffic. What share of all requests fail?",
        choices: [["1", "1%"], ["0.1", "0.1%"], ["0.01", "0.01%"]],
        answer: "0.01",
        why: "1% of traffic reaches v2 and 1% of that fails: 0.01 × 0.01 = 0.01% of all requests. A big-bang deploy fails 1%, a hundred times more.",
      })
    );

    onClick(root, "strat", (v) => { state.strat = v; state.stage = 0; render(); });
    onClick(root, "stage", (v) => { state.stage = Number(v); render(); });
    onToggle(root, "bug", (on) => { state.bug = on; state.stage = 0; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.strat = "canary"; state.bug = true; state.stage = 0; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.04B — Expand-and-contract vs. a one-step column rename
   ========================================================================= */
const MIGRATIONS = {
  good: [
    { l: "1. Expand", sql: "ALTER TABLE users ADD COLUMN full_name text;", pods: ["v1"], name: ["in use", ""], full: ["added, empty", "new"],
      edges: [["v1", "name", "r/w"]], note: "Adding a nullable column changes nothing for running code: <code>v1</code> keeps reading and writing <code>name</code>.", cls: "is-ok" },
    { l: "2. Dual-write", sql: "UPDATE users SET full_name = name WHERE full_name IS NULL;", pods: ["v1", "v2"], name: ["in use", ""], full: ["backfilled", "ok"],
      edges: [["v1", "name", "r/w"], ["v2", "name", "w + fallback r"], ["v2", "full", "r/w"]], note: "<code>v2</code> writes both columns and reads <code>full_name</code>, falling back to <code>name</code>; the backfill fills old rows. <code>v1</code> and <code>v2</code> coexist during the roll.", cls: "is-ok" },
    { l: "3. Switch reads", sql: "-- deploy v3: no schema change", pods: ["v3"], name: ["unused", "dim"], full: ["in use", "ok"],
      edges: [["v3", "full", "r/w"]], note: "<code>v3</code> uses only <code>full_name</code>. Once the roll finishes, no running code depends on <code>name</code>.", cls: "is-ok" },
    { l: "4. Contract", sql: "ALTER TABLE users DROP COLUMN name;", pods: ["v3"], name: ["dropped", "gone"], full: ["in use", "ok"],
      edges: [["v3", "full", "r/w"]], note: "Dropping the column is now safe: nothing reads it. Every step kept old and new code working, so there was no downtime.", cls: "is-ok" },
  ],
  bad: [
    { l: "1. Before", sql: "-- v1 running; rolling update to v2 starts", pods: ["v1"], name: ["in use", ""], full: ["absent", "gone"],
      edges: [["v1", "name", "r/w"]], note: "<code>v1</code> reads and writes <code>name</code>. The plan: rename it in one migration while <code>v2</code> rolls out.", cls: "" },
    { l: "2. Rename + roll", sql: "ALTER TABLE users RENAME COLUMN name TO full_name;", pods: ["v1", "v2"], name: ["renamed away", "bad"], full: ["was name", "ok"],
      edges: [["v1", "name", "ERROR"], ["v2", "full", "r/w"]], note: "The rename is atomic, and that is the problem: from that instant every query from the still-running <code>v1</code> Pods fails with <code>column \"name\" does not exist</code>.", cls: "is-bad" },
  ],
};

const MIG_POD_Y = { v1: 30, v2: 90, v3: 150 };
const MIG_COL_Y = { name: 60, full: 130 };

registerWidget("ops-02-02-migrate", (root) => {
  const state = { mode: "good", step: 0, pred: null };

  function render() {
    const steps = MIGRATIONS[state.mode];
    const s = steps[state.step];
    let svg = `<svg viewBox="0 0 680 210" role="img" aria-label="Running code versions and the users table columns they use">`;
    Object.entries(MIG_POD_Y).forEach(([v, y]) => {
      const on = s.pods.includes(v);
      svg += R(20, y, 150, 44, on ? "var(--bone-elevated)" : "var(--bone)", on ? "var(--ink)" : "var(--rule)", !on);
      svg += T(32, y + 18, `${v} Pods`, { weight: 600, fill: on ? "var(--ink)" : "var(--slate)" });
      svg += T(32, y + 35, on ? "running" : "not running", { size: 10, fill: "var(--slate)" });
    });
    svg += R(400, 20, 260, 176, "var(--bone)", "var(--rule-strong)");
    svg += T(412, 40, "users table", { size: 10, fill: "var(--slate)", weight: 600 });
    [["name", "name", s.name], ["full", "full_name", s.full]].forEach(([key, label, [st, tone]]) => {
      const y = MIG_COL_Y[key];
      const gone = tone === "gone";
      const stroke = tone === "bad" ? "var(--rubric)" : tone === "ok" ? "var(--ok)" : gone || tone === "dim" ? "var(--rule-strong)" : "var(--ink)";
      const fill = tone === "bad" ? "var(--rubric-soft)" : tone === "ok" ? "var(--ok-soft)" : "var(--bone-elevated)";
      svg += R(420, y, 220, 50, gone ? "var(--bone)" : fill, stroke, gone || tone === "bad");
      svg += T(432, y + 20, label, { weight: 600, fill: gone ? "var(--slate)" : "var(--ink)" });
      svg += T(432, y + 38, st, { size: 10, fill: tone === "bad" ? "var(--rubric)" : "var(--slate)" });
    });
    s.edges.forEach(([pod, col, label]) => {
      const y1 = MIG_POD_Y[pod] + 22;
      const y2 = MIG_COL_Y[col] + 25;
      const err = label === "ERROR";
      svg += Ln(170, y1, 420, y2, err ? "var(--rubric)" : "var(--ink-2)", { dash: err, w: 1.4 });
      svg += T(295, (y1 + y2) / 2 - 4, label, { size: 10, fill: err ? "var(--rubric)" : "var(--ink-2)", weight: 600, anchor: "middle" });
    });
    svg += `</svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">${esc(s.l)}</span><span>${esc(s.sql)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls}">${s.note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.04B</span>',
      "Renaming a Column Under a Rolling Update",
      group("mode", [["good", "Expand and contract"], ["bad", "Rename in one step"]], state.mode),
      group("step", steps.map((st, i) => [i, st.l]), state.step),
      body,
      predictBar(state, {
        prompt: "During a rolling update you run <code>RENAME COLUMN name TO full_name</code> in one migration. Who breaks?",
        choices: [["none", "Nobody: it is atomic"], ["v1", "Every running v1 Pod"], ["v2", "Only the v2 Pods"]],
        answer: "v1",
        why: "<code>v1</code> Pods are still serving and still send queries that name <code>name</code>. The instant the rename commits, all of them fail.",
      })
    );

    onClick(root, "mode", (v) => { state.mode = v; state.step = 0; render(); });
    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.mode = "bad"; state.step = 1; render(); });
  }

  render();
});

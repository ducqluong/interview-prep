import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and control helpers for this module's plates */
const MONO = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  const a = [`x="${x}"`, `y="${y}"`, MONO, `font-size="${o.size || 11}"`, `fill="${o.fill || "var(--ink)"}"`];
  if (o.weight) a.push(`font-weight="${o.weight}"`);
  if (o.anchor) a.push(`text-anchor="${o.anchor}"`);
  return `<text ${a.join(" ")}>${esc(s)}</text>`;
}

function box(x, y, w, h, fill, stroke, o = {}) {
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${o.sw || 1}"${dash}/>`;
}

function ln(x1, y1, x2, y2, stroke, o = {}) {
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : "";
  const mk = o.marker ? ` marker-end="url(#${o.marker})"` : "";
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${o.sw || 1.2}"${dash}${mk}/>`;
}

function detent(attr, items, cur) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${v}" class="${String(v) === String(cur) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function bind(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(b.dataset[attr])));
}

function toggle(key, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-tog="${key}" ${on ? "checked" : ""}>${label}</label>`;
}

function bindToggles(root, state, render) {
  root.querySelectorAll("[data-tog]").forEach((el) =>
    el.addEventListener("change", (e) => {
      state[el.dataset.tog] = e.target.checked;
      render();
    })
  );
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predict(cur, prompt, choices, why) {
  const pick = choices.find((c) => c.id === cur);
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map((c) => `<button type="button" data-pred="${c.id}" class="${cur === c.id ? (c.ok ? "is-active" : "is-rubric") : ""}">${esc(c.label)}</button>`)
        .join("")}</div>
    </div>
    ${pick ? `<div class="predict-verdict ${pick.ok ? "is-ok" : "is-bad"}"><strong>${pick.ok ? "Correct. " : "Not quite. "}</strong>${why}</div>` : ""}
  </div>`;
}

const fmtInt = (v) => Math.round(v).toLocaleString("en-US");

/* =========================================================================
   Plate 08.07A — Fan-out tail amplification: 1 − q^k
   ========================================================================= */
const FAN_KS = [1, 10, 100, 1000];
const pctStr = (p) => {
  const v = p * 100;
  return (v > 99.9 ? v.toFixed(3) : v.toFixed(1)) + "%";
};

registerWidget("des-04-01-fanout", (root) => {
  const state = { k: 100, q: "0.99", pred: null };

  function render() {
    const q = Number(state.q);
    const P = [];
    const base = 180;
    FAN_KS.forEach((k, i) => {
      const p = 1 - Math.pow(q, k);
      const x = 50 + i * 95;
      const h = Math.max(p * 150, 1);
      const cur = k === state.k;
      P.push(box(x, base - h, 64, h, cur ? "var(--rubric-soft)" : "var(--bone-recessed)", cur ? "var(--rubric)" : "var(--rule-strong)", { sw: cur ? 1.6 : 1 }));
      P.push(tx(x + 32, base - h - 6, pctStr(p), { size: 10, anchor: "middle", weight: cur ? 600 : 400, fill: cur ? "var(--rubric)" : "var(--ink-2)" }));
      P.push(tx(x + 32, base + 16, `k = ${fmtInt(k)}`, { size: 10, anchor: "middle", weight: cur ? 600 : 400 }));
    });
    P.push(ln(40, base, 430, base, "var(--rule-strong)"));

    const p = 1 - Math.pow(q, state.k);
    const slow = Math.round(p * 100);
    P.push(tx(480, 14, "100 page loads", { size: 9.5, fill: "var(--slate)" }));
    for (let i = 0; i < 100; i++) {
      const r = Math.floor(i / 10);
      const c = i % 10;
      const hit = i < slow;
      P.push(box(480 + c * 19, 22 + r * 17, 16, 14, hit ? "var(--rubric-soft)" : "var(--ok-soft)", hit ? "var(--rubric)" : "var(--ok)"));
    }
    P.push(tx(480, 204, `${slow} wait on a slow shard`, { size: 10, weight: 600, fill: "var(--rubric)" }));

    const svg = `<svg viewBox="0 0 740 212" role="img" aria-label="Chance a fanned-out page waits on a slow leaf, by fan-out">${P.join("")}</svg>`;
    const leafPct = state.q === "0.99" ? "1%" : "0.1%";
    const note =
      state.q === "0.99"
        ? `Each leaf is slow 1 time in 100, but the page waits for all ${fmtInt(state.k)}. The page is fast only if every leaf is fast: ${esc(state.q)}<sup>${state.k}</sup>.`
        : "Tightening each leaf to p99.9 brings the 100-way page back to 9.5%. The leaves' tail, not their median, sets what the user sees.";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.07A</span>
            <h4 class="lab-title">Fan-Out Tail Amplification</h4>
          </div>
          ${detent("k", FAN_KS.map((k) => [k, `k = ${fmtInt(k)}`]), state.k)}
        </div>
        <div class="lab-subbar">
          ${detent("q", [["0.99", "Leaf fast 99% (p99)"], ["0.999", "Leaf fast 99.9% (p99.9)"]], state.q)}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>P(page waits on a slow leaf) = 1 − ${esc(state.q)}^${fmtInt(state.k)} = 1 − ${Math.pow(q, state.k).toPrecision(3)}</span>
            <span class="formula-result">${pctStr(p)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Slow leaf calls", leafPct],
            ["Leaves per page", fmtInt(state.k)],
            ["Slow pages", pctStr(p), p > 0.5 ? "is-bad" : p > 0.05 ? "is-warn" : "is-ok"],
          ])}
          <div class="plate-note ${p > 0.5 ? "is-bad" : ""}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "A page queries 100 shards in parallel; each answers within 10 ms 99% of the time. How often is the page slower than 10 ms?",
          [
            { id: "1", label: "About 1%", ok: false },
            { id: "37", label: "About 37%", ok: false },
            { id: "63", label: "About 63%", ok: true },
          ],
          "All 100 are fast with probability 0.99<sup>100</sup> ≈ 0.366, so about 63% of pages wait on at least one slow shard. (37% is the chance all are fast.)"
        )}
      </div>`;

    bind(root, "k", (v) => {
      state.k = Number(v);
      render();
    });
    bind(root, "q", (v) => {
      state.q = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.k = 100;
      state.q = "0.99";
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.07B — Little's Law: L = λW when latency and retries rise
   ========================================================================= */
registerWidget("des-04-01-littles-law", (root) => {
  const state = { w: 50, mult: 1, pred: null };

  function render() {
    const lambda = 2000 * state.mult;
    const L = (lambda * state.w) / 1000;
    const cells = Math.round(L / 100);
    const P = [];
    P.push(tx(30, 18, "each cell = 100 requests in flight", { size: 9.5, fill: "var(--slate)" }));
    for (let i = 0; i < 30; i++) {
      const r = Math.floor(i / 10);
      const c = i % 10;
      const on = i < cells;
      const fill = !on ? "var(--bone)" : i === 0 ? "var(--ok-soft)" : i < 10 ? "var(--warn-soft)" : "var(--rubric-soft)";
      const stroke = !on ? "var(--rule)" : i === 0 ? "var(--ok)" : i < 10 ? "var(--warn)" : "var(--rubric)";
      P.push(box(30 + c * 68, 28 + r * 32, 64, 26, fill, stroke));
    }
    P.push(tx(30, 140, `L = ${fmtInt(L)} in flight: ${fmtInt(L / 100)}x the healthy 100`, { size: 10.5, weight: 600, fill: L > 1000 ? "var(--rubric)" : L > 100 ? "var(--warn)" : "var(--ok)" }));
    const svg = `<svg viewBox="0 0 740 150" role="img" aria-label="Requests in flight as a grid of cells">${P.join("")}</svg>`;

    let note;
    let cls;
    if (state.w === 50 && state.mult === 1) {
      note = "A service at 2,000 req/s with 50 ms latency holds about 100 requests in flight, queued or in service.";
      cls = "is-ok";
    } else if (state.mult === 1) {
      note = "The database slows and W rises to 500 ms. Arrivals don't slow down, so in-flight work grows tenfold: ten times the threads, connections and memory.";
      cls = "is-warn";
    } else if (state.w === 50) {
      note = `Retries raise λ even with healthy latency: ${fmtInt(L)} in flight. The real danger is retries arriving while W is already high.`;
      cls = "is-warn";
    } else {
      note = `Callers time out and retry while the server still works on the requests they abandoned. λ rises exactly when capacity is short, and L reaches ${fmtInt(L)}: pools exhaust, GC pauses, health checks fail, and load shifts to fewer survivors.`;
      cls = "is-bad";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.07B</span>
            <h4 class="lab-title">Little's Law: In-Flight Work When Latency Rises</h4>
          </div>
          ${detent("w", [[50, "W = 50 ms"], [500, "W = 500 ms (slow DB)"]], state.w)}
        </div>
        <div class="lab-subbar">
          ${detent("mult", [[1, "No retries"], [2, "Retries: λ × 2"], [3, "Retries: λ × 3"]], state.mult)}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>L = λW = ${fmtInt(lambda)} req/s × ${(state.w / 1000).toFixed(2)} s</span>
            <span class="formula-result">${fmtInt(L)} in flight</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Arrival rate λ", `${fmtInt(lambda)} req/s`, state.mult > 1 ? "is-warn" : ""],
            ["Time inside W", `${state.w} ms`, state.w > 50 ? "is-warn" : ""],
            ["In flight L", fmtInt(L), L > 1000 ? "is-bad" : L > 100 ? "is-warn" : "is-ok"],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "Arrivals stay at 2,000 req/s. The database slows, and W goes from 50 ms to 500 ms. How many requests are in flight?",
          [
            { id: "100", label: "Still 100", ok: false },
            { id: "200", label: "200", ok: false },
            { id: "1000", label: "1,000", ok: true },
          ],
          "L = λW = 2,000 × 0.5 = 1,000. Nothing upstream slows the arrivals, so every extra millisecond inside becomes more work held at once."
        )}
      </div>`;

    bind(root, "w", (v) => {
      state.w = Number(v);
      render();
    });
    bind(root, "mult", (v) => {
      state.mult = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.w = 500;
      state.mult = 1;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.07C — Goodput collapse at 120% load: unbounded vs bounded queue
   ========================================================================= */
const GP_CAP = 1000;
const GP_ARRIVE = 1200;
const GP_TIMEOUT = 1;
const GP_BOUND = 500;

function goodputAt(kind, t) {
  const growth = (GP_ARRIVE - GP_CAP) * t;
  if (kind === "unbounded") {
    const queue = growth;
    const finishWait = t / 6; // request finishing at t arrived at t/1.2 and waited 0.2 × t/1.2
    return { queue, finishWait, arriveWait: queue / GP_CAP, rejected: 0, goodput: finishWait <= GP_TIMEOUT ? GP_CAP : 0 };
  }
  const queue = Math.min(growth, GP_BOUND);
  const finishWait = Math.min(t / 6, GP_BOUND / GP_CAP);
  return { queue, finishWait, arriveWait: queue / GP_CAP, rejected: growth >= GP_BOUND ? GP_ARRIVE - GP_CAP : 0, goodput: GP_CAP };
}

registerWidget("des-04-01-goodput", (root) => {
  const state = { kind: "unbounded", t: 3, pred: null };

  function render() {
    const g = goodputAt(state.kind, state.t);
    const bounded = state.kind === "bounded";
    const late = GP_CAP - g.goodput;
    const P = [];
    P.push(`<defs>
      <marker id="des-04-01-goodput-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
      </marker>
      <marker id="des-04-01-goodput-arr-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
      </marker>
    </defs>`);
    P.push(box(14, 40, 130, 46, "var(--bone-elevated)", "var(--ink)"));
    P.push(tx(26, 58, "arrivals", { size: 10, fill: "var(--slate)" }));
    P.push(tx(26, 76, "1,200 req/s", { size: 11, weight: 600 }));
    P.push(ln(144, 63, 178, 63, "var(--ink)", { sw: 1.4, marker: "des-04-01-goodput-arr" }));

    const QW = 300;
    const fillW = Math.min(g.queue / 2000, 1) * QW;
    P.push(box(180, 40, QW, 46, "var(--bone)", "var(--ink)"));
    if (fillW > 0) P.push(box(180, 40, fillW, 46, g.finishWait > GP_TIMEOUT ? "var(--rubric-soft)" : "var(--warn-soft)", "none"));
    P.push(tx(bounded ? 263 : 190, 68, `queue: ${fmtInt(g.queue)}${g.queue > 2000 ? " (off scale)" : ""}`, { size: 11, weight: 600 }));
    if (bounded) {
      const bx = 180 + (GP_BOUND / 2000) * QW;
      P.push(ln(bx, 34, bx, 92, "var(--ink)", { sw: 1.6, dash: "4 3" }));
      P.push(tx(bx, 28, "bound 500", { size: 9.5, anchor: "middle", fill: "var(--slate)" }));
    }
    P.push(ln(480, 63, 518, 63, "var(--ink)", { sw: 1.4, marker: "des-04-01-goodput-arr" }));
    P.push(box(520, 32, 206, 62, "var(--bone-elevated)", "var(--ink)"));
    P.push(tx(532, 52, "server: 1,000 req/s", { size: 10.5, weight: 600 }));
    P.push(tx(532, 70, "100% busy, FIFO", { size: 10 }));
    P.push(tx(532, 86, `oldest waited ${g.finishWait.toFixed(1)} s`, { size: 10, fill: g.finishWait > GP_TIMEOUT ? "var(--rubric)" : "var(--ink-2)" }));
    P.push(tx(532, 118, `answered in time: ${fmtInt(g.goodput)}/s`, { size: 10.5, weight: 600, fill: g.goodput ? "var(--ok)" : "var(--slate)" }));
    P.push(tx(532, 138, `answered too late: ${fmtInt(late)}/s`, { size: 10.5, weight: 600, fill: late ? "var(--rubric)" : "var(--slate)" }));
    if (bounded && g.rejected) {
      P.push(ln(330, 86, 330, 112, "var(--rubric)", { sw: 1.4, marker: "des-04-01-goodput-arr-bad" }));
      P.push(tx(340, 128, "rejected at once: 503, 200/s", { size: 10, weight: 600, fill: "var(--rubric)" }));
    }
    const svg = `<svg viewBox="0 0 740 150" role="img" aria-label="Arrivals, queue and server at 120 percent load">${P.join("")}</svg>`;

    let note;
    let cls;
    if (!bounded) {
      if (state.t === 0) {
        note = "Arrivals exceed capacity by 200 req/s. The unbounded queue accepts every one of them.";
        cls = "";
      } else if (g.goodput) {
        note = `The queue holds ${fmtInt(g.queue)} requests. Requests finishing now waited ${g.finishWait.toFixed(1)} s, still inside the 1 s timeout, but the wait grows every second.`;
        cls = "is-warn";
      } else {
        note = `Every request now finishing waited ${g.finishWait.toFixed(1)} s, past its caller's 1 s timeout. The server is 100% busy and throughput looks fine, but goodput is zero; memory keeps growing toward an OOM crash.`;
        cls = "is-bad";
      }
    } else {
      note = g.rejected
        ? "Once 500 requests wait, the excess 200 req/s is refused immediately. No request waits more than 0.5 s, so every one the server finishes is still wanted."
        : "The queue is filling but hasn't reached its bound yet.";
      cls = g.rejected ? "is-ok" : "";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.07C</span>
            <h4 class="lab-title">Goodput Collapse at 120% Load</h4>
          </div>
          ${detent("kind", [["unbounded", "Unbounded queue"], ["bounded", "Bounded: 500"]], state.kind)}
        </div>
        <div class="lab-subbar">
          ${detent("t", [[0, "t = 0 s"], [3, "t = 3 s"], [9, "t = 9 s"], [60, "t = 60 s"]], state.t)}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>load = 1,200 / 1,000 req/s = 120%; client timeout 1 s</span>
            <span class="formula-result">queue grows 200/s</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Queued", fmtInt(g.queue), g.queue > GP_BOUND ? "is-bad" : ""],
            ["Wait for a new arrival", `${g.arriveWait.toFixed(1)} s`, g.arriveWait > GP_TIMEOUT ? "is-bad" : ""],
            ["Throughput", "1,000/s"],
            ["Goodput", `${fmtInt(g.goodput)}/s`, g.goodput ? "is-ok" : "is-bad"],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "At t = 60 s with the unbounded queue, the server is 100% busy finishing 1,000 req/s. What is its goodput?",
          [
            { id: "1000", label: "1,000/s", ok: false },
            { id: "833", label: "About 833/s", ok: false },
            { id: "0", label: "0", ok: true },
          ],
          "Every request it finishes has waited about 10 s, long after its caller gave up at 1 s. All the work is real; none of it is useful."
        )}
      </div>`;

    bind(root, "kind", (v) => {
      state.kind = v;
      render();
    });
    bind(root, "t", (v) => {
      state.t = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.kind = "unbounded";
      state.t = 60;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.08A — Token bucket, B = 5, r = 1/s, lazy refill
   ========================================================================= */
function bucketRun(six) {
  const events = [
    { ms: 0, n: 5 },
    { ms: 100, n: 1 },
    { ms: 1000, n: 1 },
    { ms: 6000, n: six ? 6 : 5 },
  ];
  let milli = 5000; // tokens × 1000; r = 1 token/s = 1 milli-token per ms
  let last = 0;
  return events.map((e) => {
    const elapsed = e.ms - last;
    const held = milli;
    const before = Math.min(5000, milli + elapsed);
    const allowed = Math.min(e.n, Math.floor(before / 1000));
    milli = before - allowed * 1000;
    last = e.ms;
    return { ...e, elapsed, held, before, allowed, rejected: e.n - allowed, after: milli };
  });
}
const tok = (m) => (m / 1000).toFixed(1);

registerWidget("des-04-02-token-bucket", (root) => {
  const state = { step: 0, six: false, pred: null };

  function render() {
    const rows = bucketRun(state.six);
    const cur = rows[state.step];
    const P = [];
    rows.forEach((r, i) => {
      const x = 14 + i * 180;
      const active = i === state.step;
      const future = i > state.step;
      P.push(box(x, 10, 170, 150, active ? "var(--bone-elevated)" : "var(--bone)", active ? "var(--ink)" : "var(--rule)", { sw: active ? 1.5 : 1 }));
      P.push(tx(x + 10, 30, `t = ${(r.ms / 1000).toFixed(1)} s: ${r.n} req`, { size: 10.5, weight: 600, fill: future ? "var(--slate)" : "var(--ink)" }));
      if (future) {
        P.push(tx(x + 10, 90, "not reached", { size: 10, fill: "var(--slate)" }));
        return;
      }
      P.push(tx(x + 10, 50, `before: ${tok(r.before)}`, { size: 10 }));
      for (let s = 0; s < 5; s++) {
        const fill = Math.max(0, Math.min(1, r.before / 1000 - s));
        P.push(box(x + 10 + s * 30, 58, 26, 18, "var(--bone)", "var(--rule-strong)"));
        if (fill > 0) P.push(box(x + 10 + s * 30, 58, 26 * fill, 18, "var(--ok-soft)", "var(--ok)"));
      }
      for (let q = 0; q < r.n; q++) {
        const ok = q < r.allowed;
        P.push(box(x + 10 + q * 25, 90, 20, 20, ok ? "var(--ok-soft)" : "var(--rubric-soft)", ok ? "var(--ok)" : "var(--rubric)"));
        P.push(tx(x + 20 + q * 25, 104, ok ? "ok" : "no", { size: 8.5, anchor: "middle", fill: ok ? "var(--ok)" : "var(--rubric)" }));
      }
      P.push(tx(x + 10, 130, `${r.allowed} allowed, ${r.rejected} rejected`, { size: 10, fill: r.rejected ? "var(--rubric)" : "var(--ok)" }));
      P.push(tx(x + 10, 148, `after: ${tok(r.after)}`, { size: 10 }));
    });
    const svg = `<svg viewBox="0 0 740 170" role="img" aria-label="Token bucket state at four request times">${P.join("")}</svg>`;

    const notes = [
      "The bucket starts full. Five requests at once take all five tokens: B is the largest burst allowed.",
      "Only 0.1 s has passed, so lazy refill adds 1 × 0.1 = 0.1 token. A request needs a whole token, so it is rejected.",
      "0.9 s more adds 0.9 token, reaching 1.0. The request is allowed. Over time r = 1/s sets the average rate.",
      state.six
        ? "Five seconds of refill would give 5.0, the cap. The sixth request finds an empty bucket: however long the client waited, it can't burst past B = 5."
        : "Five seconds of refill gives exactly 5.0, capped at B. The burst of five is allowed.",
    ];
    const cls = cur.rejected ? "is-bad" : "is-ok";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.08A</span>
            <h4 class="lab-title">Token Bucket: B = 5, r = 1 per Second</h4>
          </div>
          ${detent("step", rows.map((r, i) => [i, `t = ${(r.ms / 1000).toFixed(1)} s`]), state.step)}
        </div>
        <div class="lab-subbar">
          ${toggle("six", state.six, "Send 6 requests at t = 6.0 s")}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>tokens = min(B, tokens + r × elapsed) = min(5, ${tok(cur.held)} + 1 × ${(cur.elapsed / 1000).toFixed(1)})</span>
            <span class="formula-result">${tok(cur.before)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["State per key", "tokens, last refill time"],
            ["Tokens before", tok(cur.before)],
            ["Decision", `${cur.allowed} of ${cur.n} allowed`, cur.rejected ? "is-bad" : "is-ok"],
          ])}
          <div class="plate-note ${cls}">${notes[state.step]}</div>
        </div>
        ${predict(
          state.pred,
          "The burst at t = 0 emptied the bucket. At t = 0.1 s one request arrives. What happens?",
          [
            { id: "allow", label: "Allowed: refilled to 1", ok: false },
            { id: "reject", label: "Rejected: only 0.1 token", ok: true },
            { id: "queue", label: "Queued until t = 1.0 s", ok: false },
          ],
          "Refill is computed on arrival: 1 token/s × 0.1 s = 0.1 token. The token bucket rejects rather than queues; queueing is what a leaky bucket does."
        )}
      </div>`;

    bind(root, "step", (v) => {
      state.step = Number(v);
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.step = 1;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.08B — Window limiters at the minute boundary (limit 100/min)
   ========================================================================= */
function windowAllowed(algo, e) {
  if (algo === "fixed") return 100;
  if (algo === "log") return 0;
  const prevWeighted = (100 * (60 - e)) / 60;
  let n = 0;
  for (let i = 0; i < 100; i++) if (prevWeighted + i < 100) n++;
  return n;
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}${s % 1 ? "." + Math.round((s % 1) * 10) : ""}`;

registerWidget("des-04-02-windows", (root) => {
  const state = { algo: "fixed", e: 0.5, pred: null };

  function render() {
    const T = 60 + state.e;
    const allowed = windowAllowed(state.algo, state.e);
    const inLast60 = 100 + allowed;
    const t0 = 30;
    const t1 = 110;
    const X0 = 40;
    const SX = 660 / (t1 - t0);
    const xs = (s) => X0 + (s - t0) * SX;
    const base = 150;
    const P = [];

    if (state.algo === "fixed") {
      P.push(box(xs(60), 22, xs(t1) - xs(60), base - 22, "var(--bone-recessed)", "var(--rule-strong)", { dash: "4 3" }));
      P.push(tx(xs(60) + 8, 36, "minute 1 counter starts at 0", { size: 9.5, fill: "var(--slate)" }));
      P.push(tx(xs(t0) + 8, 36, "minute 0 counter: 100", { size: 9.5, fill: "var(--slate)" }));
    } else {
      const w0 = Math.max(T - 60, t0);
      P.push(box(xs(w0), 22, xs(T) - xs(w0), base - 22, "var(--bone-recessed)", "var(--rule-strong)", { dash: "4 3" }));
      P.push(tx(xs(w0) + 8, 36, state.algo === "log" ? "last 60 s: every timestamp" : "last 60 s, estimated", { size: 9.5, fill: "var(--slate)" }));
    }
    P.push(ln(X0, base, X0 + 660, base, "var(--rule-strong)"));
    [30, 60, 90].forEach((s) => {
      P.push(ln(xs(s), base, xs(s), base + 6, "var(--rule-strong)"));
      P.push(tx(xs(s), base + 18, mmss(s), { size: 9.5, anchor: "middle", fill: "var(--slate)" }));
    });
    // First burst at 0:59, all allowed
    P.push(box(xs(59) - 9, base - 100, 9, 100, "var(--ok-soft)", "var(--ok)"));
    // Second burst at T: allowed on the bottom, rejected stacked above
    const bx = xs(T);
    if (allowed > 0) P.push(box(bx, base - allowed, 9, allowed, "var(--ok-soft)", "var(--ok)"));
    if (allowed < 100) P.push(box(bx, base - 100, 9, 100 - allowed, "var(--rubric-soft)", "var(--rubric)", { dash: "3 2" }));
    const right = state.e < 45;
    P.push(tx(right ? bx + 14 : bx - 6, base - 86, `${mmss(T)}: ${allowed} allowed`, { size: 10, weight: 600, anchor: right ? "start" : "end", fill: allowed > 50 ? "var(--rubric)" : "var(--ok)" }));
    P.push(tx(xs(59) - 14, base - 86, "0:59: 100", { size: 10, weight: 600, anchor: "end", fill: "var(--ok)" }));

    const svg = `<svg viewBox="0 0 740 176" role="img" aria-label="Two bursts of 100 requests around the minute boundary">${P.join("")}</svg>`;

    let formula;
    if (state.algo === "fixed") formula = "minute 1 counter = 0 at 1:00; allow while counter &lt; 100";
    else if (state.algo === "counter")
      formula = `est = 100 × (1 − ${state.e}/60) + n = ${((100 * (60 - state.e)) / 60).toFixed(2)} + n; allow while est &lt; 100`;
    else formula = "timestamps in (T − 60 s, T] = 100 (all from 0:59)";

    let note;
    let cls;
    if (state.algo === "fixed") {
      note = "The minute 0 counter is discarded at 1:00, so the second burst passes too: 200 requests in the 60 s ending at " + mmss(T) + ", twice the limit. One counter per key is cheap, and wrong at every boundary.";
      cls = "is-bad";
    } else if (state.algo === "log") {
      note = "The log stores every timestamp and sees all 100 from 0:59 inside the window, so the second burst is rejected until 1:59. Exact, at the cost of one timestamp per request.";
      cls = "is-ok";
    } else if (state.e < 1) {
      note = "Weighting minute 0 by the 59.5 s of it still in the window gives 99.17 before the burst, so 1 request passes and the rest are rejected. Two counters per key.";
      cls = "is-ok";
    } else {
      note = `The counter assumes minute 0's requests were spread evenly, but all 100 arrived at 0:59. It lets ${allowed} through, so the true count in the last 60 s is ${inLast60}: close to exact, not exact.`;
      cls = "is-warn";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.08B</span>
            <h4 class="lab-title">Window Limiters at the Minute Boundary</h4>
          </div>
          ${detent("algo", [["fixed", "Fixed window"], ["counter", "Sliding counter"], ["log", "Sliding log"]], state.algo)}
        </div>
        <div class="lab-subbar">
          ${detent("e", [[0.5, "2nd burst 1:00.5"], [15, "1:15"], [30, "1:30"], [45, "1:45"]], state.e)}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>${formula}</span>
            <span class="formula-result">${allowed} of 100 allowed</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Limit", "100 per minute"],
            ["Passed in 60 s ending " + mmss(T), String(inLast60), inLast60 > 100 ? (inLast60 >= 150 ? "is-bad" : "is-warn") : "is-ok"],
            ["State per key", state.algo === "fixed" ? "1 counter" : state.algo === "counter" ? "2 counters" : "1 timestamp per request"],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "Fixed window, 100 per minute: 100 requests at 0:59 and 100 more at 1:00. How many pass in that one second?",
          [
            { id: "100", label: "100", ok: false },
            { id: "200", label: "200", ok: true },
            { id: "101", label: "101", ok: false },
          ],
          "Each burst lands in a different clock minute, and each minute's counter starts at 0. Both pass: twice the intended rate."
        )}
      </div>`;

    bind(root, "algo", (v) => {
      state.algo = v;
      render();
    });
    bind(root, "e", (v) => {
      state.e = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.algo = "fixed";
      state.e = 0.5;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.08C — Circuit breaker: Closed, Open, Half-open
   ========================================================================= */
const CB_POS = { closed: [20, "Closed", "calls pass"], open: [295, "Open", "fail in µs"], half: [570, "Half-open", "probes only"] };

registerWidget("des-04-02-breaker", (root) => {
  const fresh = () => ({ st: "closed", dep: "down", win: [], held: 0, fast: 0, msg: null, edge: null, cls: "" });
  const state = { ...fresh(), pred: null };

  function call() {
    state.edge = null;
    if (state.st === "closed") {
      if (state.dep === "down") {
        state.held += 2;
        state.win = state.win.concat([true]).slice(-10);
        const fails = state.win.filter(Boolean).length;
        if (fails >= 5) {
          state.st = "open";
          state.edge = "closed>open";
          state.msg = ["Call times out after 2 s: 5 of the last 10 failed, so the breaker opens.", "is-warn"];
        } else state.msg = [`Call waits the full 2 s timeout and fails, holding a thread. ${fails} of the last 10 failed.`, "is-warn"];
      } else {
        state.win = state.win.concat([false]).slice(-10);
        state.msg = ["Call passes through and succeeds; the result is counted in the window.", "is-ok"];
      }
    } else if (state.st === "open") {
      state.fast += 1;
      state.msg = ["The breaker fails the call in microseconds without touching the dependency; the caller returns a fallback.", "is-ok"];
    } else if (state.dep === "up") {
      state.st = "closed";
      state.edge = "half>closed";
      state.win = [];
      state.msg = ["The probe succeeds, so the breaker closes and full traffic resumes.", "is-ok"];
    } else {
      state.held += 2;
      state.st = "open";
      state.edge = "half>open";
      state.msg = ["The probe times out, so the breaker opens again for another cooldown.", "is-bad"];
    }
  }

  function cool() {
    state.edge = null;
    if (state.st === "open") {
      state.st = "half";
      state.edge = "open>half";
      state.msg = ["Cooldown elapsed: the next call is let through as a probe.", ""];
    } else state.msg = ["Cooldown only matters while the breaker is Open.", ""];
  }

  function render() {
    const P = [];
    P.push(`<defs>
      <marker id="des-04-02-breaker-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rule-strong)" stroke-width="1.4"/>
      </marker>
      <marker id="des-04-02-breaker-arr-hot" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
      </marker>
    </defs>`);
    const edge = (key, d, lx, ly, label) => {
      const hot = state.edge === key;
      P.push(`<path d="${d}" fill="none" stroke="${hot ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="${hot ? 2 : 1.2}" marker-end="url(#${hot ? "des-04-02-breaker-arr-hot" : "des-04-02-breaker-arr"})"/>`);
      P.push(tx(lx, ly, label, { size: 9.5, anchor: "middle", fill: hot ? "var(--rubric)" : "var(--slate)", weight: hot ? 600 : 400 }));
    };
    edge("closed>open", "M170 52 L293 52", 232, 44, "5 of 10 fail");
    edge("open>half", "M445 52 L568 52", 507, 44, "cooldown");
    edge("half>open", "M570 78 L447 78", 507, 94, "probe fails");
    edge("half>closed", "M645 90 L645 118 L95 118 L95 92", 370, 112, "probe succeeds");
    Object.entries(CB_POS).forEach(([k, [x, name, sub]]) => {
      const cur = state.st === k;
      const fill = cur ? (k === "open" ? "var(--rubric-soft)" : k === "half" ? "var(--warn-soft)" : "var(--ok-soft)") : "var(--bone-elevated)";
      const stroke = cur ? (k === "open" ? "var(--rubric)" : k === "half" ? "var(--warn)" : "var(--ok)") : "var(--ink)";
      P.push(box(x, 30, 150, 60, fill, stroke, { sw: cur ? 1.8 : 1 }));
      P.push(tx(x + 75, 54, name, { size: 12, anchor: "middle", weight: 600 }));
      P.push(tx(x + 75, 74, sub, { size: 10, anchor: "middle", fill: "var(--ink-2)" }));
    });
    P.push(tx(20, 152, "last 10 calls", { size: 9.5, fill: "var(--slate)" }));
    for (let i = 0; i < 10; i++) {
      const r = state.win[i];
      const has = i < state.win.length;
      P.push(box(110 + i * 32, 138, 28, 22, !has ? "var(--bone)" : r ? "var(--rubric-soft)" : "var(--ok-soft)", !has ? "var(--rule)" : r ? "var(--rubric)" : "var(--ok)"));
      if (has) P.push(tx(124 + i * 32, 153, r ? "fail" : "ok", { size: 8.5, anchor: "middle", fill: r ? "var(--rubric)" : "var(--ok)" }));
    }
    const svg = `<svg viewBox="0 0 740 170" role="img" aria-label="Circuit breaker states and the last ten call results">${P.join("")}</svg>`;

    const msg = state.msg || ["The dependency is timing out. Send calls and watch what each one costs.", ""];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.08C</span>
            <h4 class="lab-title">Circuit Breaker: Closed, Open, Half-Open</h4>
          </div>
          ${detent("dep", [["down", "Dependency timing out"], ["up", "Dependency recovered"]], state.dep)}
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-act="call">${state.st === "half" ? "Send probe" : "Send call"}</button>
            <button type="button" data-act="cool">Cooldown elapses</button>
            <button type="button" data-act="reset">Reset</button>
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["State", CB_POS[state.st][1]],
            ["Thread time on timeouts", `${state.held} s`, state.held >= 10 ? "is-bad" : state.held ? "is-warn" : ""],
            ["Calls failed fast", String(state.fast), state.fast ? "is-ok" : ""],
          ])}
          <div class="plate-note ${msg[1]}">${esc(msg[0])}</div>
        </div>
        ${predict(
          state.pred,
          "The breaker is Open and its cooldown hasn't elapsed. A call arrives. What does it cost the caller?",
          [
            { id: "timeout", label: "The full 2 s timeout", ok: false },
            { id: "fast", label: "Microseconds, no call made", ok: true },
            { id: "probe", label: "It goes through as a probe", ok: false },
          ],
          "An open breaker fails immediately without calling the dependency, so no thread waits on it. Timeouts only bound each wait; the open breaker stops the waiting."
        )}
      </div>`;

    bind(root, "dep", (v) => {
      state.dep = v;
      render();
    });
    bind(root, "act", (v) => {
      if (v === "call") call();
      if (v === "cool") cool();
      if (v === "reset") Object.assign(state, fresh());
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.st = "open";
      state.edge = null;
      call();
      render();
    });
  }

  render();
});

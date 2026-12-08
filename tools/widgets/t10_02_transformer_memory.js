import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers ---------------------------------------------------------- */

function shell(head, controls, subbar, body, predict) {
  return `
    <div class="lab-plate">
      <div class="lab-header">
        <div class="lab-title-group">${head}</div>
        ${controls ? `<div class="lab-controls">${controls}</div>` : ""}
      </div>
      ${subbar ? `<div class="lab-subbar">${subbar}</div>` : ""}
      <div class="lab-body">${body}</div>
      ${predict || ""}
    </div>`;
}

function detent(items, attr, current) {
  return `<div class="detent-group">${items
    .map(
      (it) =>
        `<button type="button" data-${attr}="${esc(it.k)}" class="${String(it.k) === String(current) ? "is-active" : ""}">${esc(it.label)}</button>`
    )
    .join("")}</div>`;
}

function stepper(step, count) {
  return `<div class="detent-group">
    <button type="button" data-nav="prev" ${step === 0 ? "disabled" : ""}>Prev</button>
    <button type="button" data-nav="next" ${step >= count - 1 ? "disabled" : ""}>Next</button>
    <button type="button" data-nav="reset">Reset</button>
  </div>`;
}

function bindNav(root, state, count, render) {
  root.querySelectorAll("[data-nav]").forEach((b) =>
    b.addEventListener("click", () => {
      const d = b.dataset.nav;
      if (d === "prev") state.step = Math.max(0, state.step - 1);
      else if (d === "next") state.step = Math.min(count - 1, state.step + 1);
      else state.step = 0;
      render();
    })
  );
}

function predictBar(prompt, opts, picked, correct, why) {
  const btns = opts
    .map(
      (o) =>
        `<button type="button" data-pred="${esc(o.k)}" class="${picked === o.k ? (o.k === correct ? "is-active" : "is-rubric") : ""}">${esc(o.label)}</button>`
    )
    .join("");
  const ok = picked === correct;
  const verdict = picked
    ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}">${ok ? "Correct. " : "Not quite. "}${why}</div>`
    : "";
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${btns}</div>
    </div>
    ${verdict}
  </div>`;
}

function T(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${
    o.anchor ? ` text-anchor="${o.anchor}"` : ""
  }${o.weight ? ` font-weight="${o.weight}"` : ""} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}

function R(x, y, w, h, fill, stroke, extra = "") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1" ${extra}/>`;
}

function bindClick(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(b.getAttribute(`data-${attr}`))));
}

const fmt = (n) => n.toLocaleString("en-US");

/* =========================================================================
   Plate 10.06A — Strides: Coordinates to Flat Offsets, and a Free Transpose
   ========================================================================= */
const STRIDE_POINTS = [
  [1, 2, 3],
  [0, 3, 7],
  [1, 0, 5],
];

registerWidget("ai-02-01-strides", (root) => {
  const state = { pt: 0, tr: false, predicted: null };

  function render() {
    const [b, r, c] = STRIDE_POINTS[state.pt];
    const shape = state.tr ? [2, 8, 4] : [2, 4, 8];
    const strides = state.tr ? [32, 1, 8] : [32, 8, 1];
    const coord = state.tr ? [b, c, r] : [b, r, c];
    const off = coord[0] * strides[0] + coord[1] * strides[1] + coord[2] * strides[2];
    // Walk the last dimension of the current view from index 0
    const walk = [];
    for (let k = 0; k < shape[2]; k++) walk.push(coord[0] * strides[0] + coord[1] * strides[1] + k * strides[2]);

    let cells = "";
    for (let i = 0; i < 64; i++) {
      const wk = walk.indexOf(i);
      const cls = ["byte-cell"];
      if (i === off) cls.push("is-selected");
      else if (wk >= 0) cls.push("is-end-marker");
      if (i % 8 === 7) cls.push("is-elem-end");
      cells += `<div class="${cls.join(" ")}"><span class="byte-hex">${i}</span><span class="byte-lbl">${wk >= 0 ? `k${wk}` : ""}</span></div>`;
    }

    const contiguous = strides[2] === 1;
    const view = state.tr ? "x.transpose(1, 2)" : "x";
    const body = `
      <div class="formula-banner">
        <span>offset${esc(`(${coord.join(", ")})`)} = ${coord[0]}·${strides[0]} + ${coord[1]}·${strides[1]} + ${coord[2]}·${strides[2]}</span>
        <span class="formula-result">${off}</span>
      </div>
      <div class="byte-strip-wrap">
        <div class="byte-strip" style="grid-template-columns: repeat(32, minmax(18px, 1fr));">${cells}</div>
      </div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">View</div><div class="readout-v">${esc(view)}</div></div>
        <div class="readout-cell"><div class="readout-k">Shape</div><div class="readout-v">[${shape.join(", ")}]</div></div>
        <div class="readout-cell"><div class="readout-k">Strides</div><div class="readout-v">(${strides.join(", ")})</div></div>
        <div class="readout-cell"><div class="readout-k">Last-dim walk k0, k1, …</div><div class="readout-v ${contiguous ? "is-ok" : "is-warn"}">stride ${strides[2]}</div></div>
      </div>
      <div class="plate-note ${contiguous ? "" : "is-warn"}">${
        contiguous
          ? `Row-major: the last dimension has stride 1, and each stride to its left is the product of the sizes to its right. Walking the last index (k0…k7) reads 8 adjacent elements.`
          : `Same 64 elements, same bytes: only the metadata changed, and element (${b}, ${c}, ${r}) of the view is still offset ${off}. Walking the view's last index now jumps 8 elements at a time, so the view is non-contiguous: a kernel that expects stride 1 needs a <code>.contiguous()</code> copy or does strided reads.`
      }</div>`;

    const predict = predictBar(
      "<code>x</code> has shape <code>[2, 4, 8]</code>. How much data does <code>x.transpose(1, 2)</code> copy in HBM?",
      [
        { k: "none", label: "None" },
        { k: "all", label: "All 64 elements" },
        { k: "row", label: "One 8-element row" },
      ],
      state.predicted,
      "none",
      "It returns a view with shape <code>[2, 8, 4]</code> and strides <code>(32, 1, 8)</code> over the same buffer."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.06A</span><h4 class="lab-title">Strides of a [2, 4, 8] Tensor</h4>`,
      detent(
        STRIDE_POINTS.map((p, i) => ({ k: i, label: `x[${p.join(", ")}]` })),
        "pt",
        state.pt
      ),
      `<label class="lab-toggle"><input type="checkbox" data-opt="tr" ${state.tr ? "checked" : ""}>View through x.transpose(1, 2)</label>`,
      body,
      predict
    );

    bindClick(root, "pt", (v) => {
      state.pt = Number(v);
      render();
    });
    root.querySelector("[data-opt='tr']")?.addEventListener("change", (e) => {
      state.tr = e.target.checked;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.tr = true;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.06B — Naive vs. Max-Subtracted Softmax in FP16
   ========================================================================= */
const F16_MAX = 65504;
const SOFTMAX_PRESETS = [
  { k: "small", z: [2, 1, 0] },
  { k: "mid", z: [11, 10, 9] },
  { k: "big", z: [20, 18, 15] },
];

function f16(v) {
  return Math.abs(v) > F16_MAX ? (v > 0 ? Infinity : -Infinity) : v;
}

function show(v) {
  if (Number.isNaN(v)) return "nan";
  if (v === Infinity) return "inf";
  if (v >= 1e5) return v.toExponential(2);
  if (v >= 100) return fmt(Math.round(v));
  return v.toFixed(4);
}

function softmaxRows(z) {
  const naiveE = z.map((v) => f16(Math.exp(v)));
  let naiveSum = 0;
  naiveE.forEach((e) => (naiveSum = f16(naiveSum + e)));
  const naiveP = naiveE.map((e) => e / naiveSum);
  const m = Math.max(...z);
  const shifted = z.map((v) => v - m);
  const stE = shifted.map((v) => Math.exp(v));
  const stSum = stE.reduce((a, v) => a + v, 0);
  const stP = stE.map((e) => e / stSum);
  return { naiveE, naiveSum, naiveP, m, shifted, stE, stSum, stP };
}

registerWidget("ai-02-01-softmax", (root) => {
  const state = { k: "big", predicted: null };

  function render() {
    const p = SOFTMAX_PRESETS.find((x) => x.k === state.k);
    const s = softmaxRows(p.z);
    const bad = (v) => !Number.isFinite(v) || v === 0;
    const cols = [40, 120, 220, 350, 440, 540];
    let g = "";
    g += T(cols[0], 14, "NAIVE, FP16 THROUGHOUT", { size: 9.5, weight: 600, fill: "var(--slate)" });
    g += T(cols[3], 14, "SUBTRACT m = max(z) FIRST", { size: 9.5, weight: 600, fill: "var(--slate)" });
    g += `<line x1="320" y1="4" x2="320" y2="150" stroke="var(--rule-strong)" stroke-width="1"/>`;
    ["z", "exp(z)", "p"].forEach((h, i) => (g += T(cols[i], 36, h, { size: 10.5, weight: 600, fill: "var(--ink-2)" })));
    ["z − m", "exp(z − m)", "p"].forEach((h, i) => (g += T(cols[i + 3], 36, h, { size: 10.5, weight: 600, fill: "var(--ink-2)" })));
    g += `<line x1="16" y1="44" x2="664" y2="44" stroke="var(--rule)" stroke-width="1"/>`;
    p.z.forEach((z, i) => {
      const y = 64 + i * 24;
      g += T(cols[0], y, String(z), { size: 11.5 });
      g += T(cols[1], y, show(s.naiveE[i]), { size: 11.5, fill: s.naiveE[i] === Infinity ? "var(--rubric)" : "var(--ink)" });
      g += T(cols[2], y, show(s.naiveP[i]), { size: 11.5, weight: 600, fill: bad(s.naiveP[i]) ? "var(--rubric)" : "var(--ok)" });
      g += T(cols[3], y, String(s.shifted[i]), { size: 11.5 });
      g += T(cols[4], y, show(s.stE[i]), { size: 11.5 });
      g += T(cols[5], y, show(s.stP[i]), { size: 11.5, weight: 600, fill: "var(--ok)" });
      g += R(612, y - 10, Math.max(1, s.stP[i] * 52), 12, "var(--ok-soft)", "var(--ok)");
    });
    g += `<line x1="16" y1="126" x2="664" y2="126" stroke="var(--rule)" stroke-width="1"/>`;
    g += T(cols[0], 144, "sum", { size: 10.5, fill: "var(--slate)" });
    g += T(cols[1], 144, show(s.naiveSum), { size: 11.5, weight: 600, fill: s.naiveSum === Infinity ? "var(--rubric)" : "var(--ink)" });
    g += T(cols[3], 144, "sum", { size: 10.5, fill: "var(--slate)" });
    g += T(cols[4], 144, show(s.stSum), { size: 11.5, weight: 600 });

    const svg = `
      <svg viewBox="0 0 680 154" role="img" aria-label="Softmax of three logits computed naively and with the maximum subtracted">
        ${g}
      </svg>`;

    let note;
    let cls;
    if (state.k === "small") {
      note = "Every exponent fits in FP16, so both columns agree. Subtracting the max changes nothing mathematically: the factor e<sup>−m</sup> cancels between top and bottom.";
      cls = "is-ok";
    } else if (state.k === "mid") {
      note = "Each exp(z) still fits under 65,504, but their sum doesn't: the FP16 denominator becomes inf and every probability collapses to 0. The stable column gives the same probabilities as z = [2, 1, 0], since only differences between logits matter.";
      cls = "is-bad";
    } else {
      note = "exp(20) ≈ 4.85 × 10<sup>8</sup> overflows FP16 to inf, so p = inf / inf = nan. After subtracting m = 20, every exponent is ≤ 0 and every term lies in (0, 1].";
      cls = "is-bad";
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    const predict = predictBar(
      "<code>z = [20, 18, 15]</code>, naive softmax with FP16 arithmetic. What comes out?",
      [
        { k: "ok", label: "[0.876, 0.118, 0.006]" },
        { k: "nan", label: "[nan, nan, nan]" },
        { k: "onehot", label: "[1, 0, 0]" },
      ],
      state.predicted,
      "nan",
      "FP16 tops out at 65,504 ≈ e<sup>11.09</sup>, so all three exponentials overflow to inf and inf / inf is nan."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.06B</span><h4 class="lab-title">FP16 Softmax Overflow and the max(z) Shift</h4>`,
      detent(
        SOFTMAX_PRESETS.map((x) => ({ k: x.k, label: `z = [${x.z.join(", ")}]` })),
        "z",
        state.k
      ),
      "",
      body,
      predict
    );

    bindClick(root, "z", (v) => {
      state.k = v;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.k = "big";
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.06C — Speculative Decoding Emits Exactly p(x)
   ========================================================================= */
const SPEC_PRESETS = [
  { k: "p1", label: "Draft too sure of B", p: [0.5, 0.3, 0.2], q: [0.2, 0.6, 0.2] },
  { k: "p2", label: "Draft too sure of A", p: [0.2, 0.5, 0.3], q: [0.6, 0.1, 0.3] },
  { k: "p3", label: "Draft = target", p: [0.5, 0.3, 0.2], q: [0.5, 0.3, 0.2] },
];
const SPEC_STEPS = ["1. Draft proposes q", "2. Accept: min(p, q)", "3. Resample residual", "4. Total"];
const TOKENS = ["A", "B", "C"];

registerWidget("ai-02-01-specproof", (root) => {
  const state = { k: "p1", step: 1, predicted: null };

  function render() {
    const pr = SPEC_PRESETS.find((x) => x.k === state.k);
    const acc = pr.p.map((p, i) => Math.min(p, pr.q[i]));
    const beta = 1 - acc.reduce((a, v) => a + v, 0);
    const resid = pr.p.map((p, i) => Math.max(0, p - pr.q[i]));
    const acceptProb = pr.p.map((p, i) => Math.min(1, p / pr.q[i]));
    const H = 200;
    const base = 178;
    let g = "";
    TOKENS.forEach((tok, i) => {
      const gx = 70 + i * 205;
      // draft bar
      const qh = pr.q[i] * H;
      g += R(gx, base - qh, 50, qh, "var(--bone-recessed)", "var(--slate)");
      g += T(gx + 25, base - qh - 6, pr.q[i].toFixed(2), { size: 10, anchor: "middle", fill: "var(--slate)" });
      g += T(gx + 25, base + 14, "q", { size: 10, anchor: "middle", fill: "var(--slate)" });
      // emitted bar
      const ex = gx + 74;
      const ph = pr.p[i] * H;
      g += R(ex, base - ph, 50, ph, "none", "var(--ink)", 'stroke-dasharray="4 3"');
      let top = base;
      if (state.step >= 1) {
        const ah = acc[i] * H;
        if (ah > 0) g += R(ex, base - ah, 50, ah, "var(--ok-soft)", "var(--ok)");
        top = base - ah;
      }
      if (state.step >= 2 && resid[i] > 0) {
        const rh = resid[i] * H;
        g += R(ex, top - rh, 50, rh, "var(--rubric-soft)", "var(--rubric)");
        top -= rh;
      }
      const lbl = state.step >= 3 ? `= ${pr.p[i].toFixed(2)}` : state.step >= 2 ? (acc[i] + resid[i]).toFixed(2) : acc[i].toFixed(2);
      if (state.step >= 1) g += T(ex + 25, Math.min(top, base - ph) - 6, lbl, { size: 10, anchor: "middle", weight: 600, fill: state.step >= 3 ? "var(--ok)" : "var(--ink)" });
      g += T(ex + 25, base + 14, "emit", { size: 10, anchor: "middle", fill: "var(--slate)" });
      g += T(gx + 62, base + 32, `token ${tok}`, { size: 11, anchor: "middle", weight: 600 });
    });
    g += `<line x1="40" y1="${base}" x2="660" y2="${base}" stroke="var(--rule-strong)" stroke-width="1"/>`;
    const legY = 12;
    g += `${R(40, legY, 14, 10, "var(--ok-soft)", "var(--ok)")}${T(60, legY + 9, "accepted draft", { size: 10, fill: "var(--ink-2)" })}`;
    g += `${R(190, legY, 14, 10, "var(--rubric-soft)", "var(--rubric)")}${T(210, legY + 9, "rejected, then resampled", { size: 10, fill: "var(--ink-2)" })}`;
    g += `${R(400, legY, 14, 10, "none", "var(--ink)", 'stroke-dasharray="3 2"')}${T(420, legY + 9, "target p(x)", { size: 10, fill: "var(--ink-2)" })}`;

    const stepShown = SPEC_STEPS.map((l, i) => ({ k: i, label: l }));
    const svg = `
      <svg viewBox="0 0 680 218" role="img" aria-label="Draft probabilities and emitted probability split into accepted and resampled parts">
        ${g}
      </svg>`;

    const notes = [
      "The draft model proposes each token with probability q(x). The dashed outlines are what the target model wants, p(x).",
      "A proposed x is kept with probability min(1, p/q), so x is emitted directly with probability q · min(1, p/q) = min(p, q).",
      `All rejections together have probability β = 1 − Σ min(p, q) = ${beta.toFixed(2)}. Each rejection resamples from max(0, p − q) / β, so token x gains β · max(0, p − q) / β = max(0, p − q).`,
      "min(p, q) + max(0, p − q) = p in both cases, p ≤ q and p > q. Every bar fills its outline exactly: the output distribution is the target's.",
    ];

    const body = `
      <div class="formula-banner">
        <span>P(emit x) = min(p, q) + β · max(0, p − q) / β</span>
        <span class="formula-result">= p(x)</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Accept prob. A / B / C</div><div class="readout-v">${acceptProb.map((v) => v.toFixed(2)).join(" / ")}</div></div>
        <div class="readout-cell"><div class="readout-k">β, total rejection</div><div class="readout-v ${beta > 0.001 ? "is-warn" : "is-ok"}">${beta.toFixed(2)}</div></div>
      </div>
      <div class="plate-note ${state.step === 3 ? "is-ok" : ""}">${esc(notes[state.step])}</div>`;

    const predict = predictBar(
      "Preset 1: the draft proposes token B with q = 0.6, and the target has p = 0.3. With what probability is that B accepted?",
      [
        { k: "0.3", label: "0.3" },
        { k: "0.5", label: "0.5" },
        { k: "1", label: "1.0" },
      ],
      state.predicted,
      "0.5",
      "Acceptance is min(1, p/q) = 0.3 / 0.6 = 0.5, so B is emitted directly with probability 0.6 × 0.5 = 0.3 = p(B)."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.06C</span><h4 class="lab-title">Speculative Decoding Is Lossless</h4>`,
      detent(stepShown, "st", state.step),
      detent(SPEC_PRESETS, "pr", state.k),
      body,
      predict
    );

    bindClick(root, "st", (v) => {
      state.step = Number(v);
      render();
    });
    bindClick(root, "pr", (v) => {
      state.k = v;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.k = "p1";
      state.step = 1;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.07A — Static Training State: 16 Bytes per Parameter
   ========================================================================= */
registerWidget("ai-02-02-trainmem", (root) => {
  const state = { model: 7, fp32grad: false, predicted: null };

  function render() {
    const N = state.model;
    const parts = [
      { label: "weights · BF16 · 2 B", b: 2 },
      { label: `grads · ${state.fp32grad ? "FP32 · 4 B" : "BF16 · 2 B"}`, b: state.fp32grad ? 4 : 2 },
      { label: "master · FP32 · 4 B", b: 4 },
      { label: "Adam m + v · 2×FP32 · 8 B", b: 8 },
    ];
    const perParam = parts.reduce((a, p) => a + p.b, 0);
    const total = N * perParam;
    const scale = N === 7 ? 150 : 1500;
    const X = (gb) => 200 + (gb / scale) * 400;

    let g = "";
    let cum = 0;
    parts.forEach((p, i) => {
      const y = 30 + i * 30;
      const gb = N * p.b;
      g += T(16, y + 14, p.label, { size: 10, fill: "var(--ink-2)" });
      g += R(X(cum), y, X(cum + gb) - X(cum), 20, "var(--bone-recessed)", "var(--ink)");
      g += T(X(cum + gb) + 6, y + 14, `${fmt(gb)} GB`, { size: 10.5, weight: 600 });
      cum += gb;
    });
    const ty = 30 + 4 * 30 + 10;
    g += T(16, ty + 14, `total · ${perParam} B/param`, { size: 10.5, weight: 600 });
    g += R(X(0), ty, X(total) - X(0), 20, "var(--rubric-soft)", "var(--rubric)");
    g += T(X(total) + 6, ty + 14, `${fmt(total)} GB`, { size: 11, weight: 600, fill: "var(--rubric)" });

    const caps = N === 7 ? [{ gb: 40, l: "A100 40 GB" }, { gb: 80, l: "H100 80 GB" }] : [{ gb: 80, l: "H100 80 GB" }];
    caps.forEach((c) => {
      g += `<line x1="${X(c.gb)}" y1="22" x2="${X(c.gb)}" y2="${ty + 26}" stroke="var(--warn)" stroke-width="1.2" stroke-dasharray="4 3"/>`;
      g += T(X(c.gb) + 4, 16, c.l, { size: 9.5, fill: "var(--warn)" });
    });

    const svg = `
      <svg viewBox="0 0 680 ${ty + 34}" role="img" aria-label="Weights, gradients, master weights, and Adam states stacked against GPU capacity">
        ${g}
      </svg>`;

    const gpus = Math.ceil(total / 80);
    const body = `
      <div class="formula-banner">
        <span>${N}B params × ${perParam} B/param</span>
        <span class="formula-result">${fmt(total)} GB before activations</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">BF16 weights alone</div><div class="readout-v">${fmt(N * 2)} GB</div></div>
        <div class="readout-cell"><div class="readout-k">Static state ÷ weights</div><div class="readout-v">${perParam / 2}×</div></div>
        <div class="readout-cell"><div class="readout-k">80 GB GPUs just to hold it</div><div class="readout-v is-bad">${gpus}</div></div>
      </div>
      <div class="plate-note is-bad">Batch size 1 with zero activations still needs ${fmt(total)} GB. The FP32 master copy exists because BF16 has only 7 fraction bits: an update of 10<sup>−4</sup> × g rounds to zero against a BF16 weight.${
        state.fp32grad ? " Accumulating gradients in FP32 raises the floor to 18 B/param." : ""
      }</div>`;

    const predict = predictBar(
      "A 7B model, mixed-precision AdamW, batch size 1, no activations. Does the static state fit on one 80 GB H100?",
      [
        { k: "w", label: "Yes, 14 GB of weights" },
        { k: "56", label: "Yes, about 56 GB" },
        { k: "no", label: "No, 112 GB" },
      ],
      state.predicted,
      "no",
      "Weights 2 + gradients 2 + FP32 master 4 + Adam m and v 8 = 16 B per parameter, 8× the BF16 weights."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.07A</span><h4 class="lab-title">Mixed-Precision AdamW Memory Floor</h4>`,
      detent(
        [
          { k: 7, label: "7B" },
          { k: 70, label: "70B" },
        ],
        "model",
        state.model
      ),
      `<label class="lab-toggle"><input type="checkbox" data-opt="fp32grad" ${state.fp32grad ? "checked" : ""}>Accumulate gradients in FP32</label>`,
      body,
      predict
    );

    bindClick(root, "model", (v) => {
      state.model = Number(v);
      render();
    });
    root.querySelector("[data-opt='fp32grad']")?.addEventListener("change", (e) => {
      state.fp32grad = e.target.checked;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.model = 7;
      state.fp32grad = false;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.07B — Gradient Checkpointing: Keep Inputs, Recompute Insides
   ========================================================================= */
const CK_STEPS = [
  ["F", 1],
  ["F", 2],
  ["F", 3],
  ["F", 4],
  ["B", 4],
  ["B", 3],
  ["B", 2],
  ["B", 1],
];
const CK_INNER = 3; // intermediate units per layer, in units of one layer input

registerWidget("ai-02-02-checkpoint", (root) => {
  const state = { ckpt: false, step: 0, predicted: null };

  function layerState(l) {
    const [phase, cur] = CK_STEPS[state.step];
    if (phase === "F") {
      if (l > cur) return { input: "none", inner: "none" };
      if (!state.ckpt || l === cur) return { input: "kept", inner: state.ckpt ? "transient" : "kept" };
      return { input: "kept", inner: "dropped" };
    }
    if (l > cur) return { input: "freed", inner: "freed" };
    if (l === cur) return { input: "kept", inner: state.ckpt ? "recomputed" : "kept" };
    return { input: "kept", inner: state.ckpt ? "dropped" : "kept" };
  }

  function held() {
    const [phase, cur] = CK_STEPS[state.step];
    if (!state.ckpt) return cur * (1 + CK_INNER);
    return phase === "B" ? cur + CK_INNER : cur;
  }

  const STYLE = {
    none: ["none", "var(--rule)", 'stroke-dasharray="2 3"'],
    kept: ["var(--ok-soft)", "var(--ok)", ""],
    transient: ["var(--bone-recessed)", "var(--ink-2)", ""],
    dropped: ["var(--bone)", "var(--slate)", 'stroke-dasharray="3 3"'],
    recomputed: ["var(--warn-soft)", "var(--warn)", ""],
    freed: ["none", "var(--rule)", 'stroke-dasharray="2 3"'],
  };

  function render() {
    const [phase, cur] = CK_STEPS[state.step];
    let g = "";
    g += T(16, 18, phase === "F" ? `forward → layer ${cur}` : `← backward, layer ${cur}`, { size: 11, weight: 600, fill: phase === "F" ? "var(--ink)" : "var(--rubric)" });
    for (let l = 1; l <= 4; l++) {
      const x = 110 + (l - 1) * 140;
      const st = layerState(l);
      if (l === cur) g += R(x - 8, 28, 126, 128, "none", "var(--rubric)");
      const [ifill, istroke, idash] = STYLE[st.input];
      g += R(x, 120, 110, 24, ifill, istroke, idash);
      g += T(x + 55, 136, "input", { size: 10, anchor: "middle", fill: "var(--ink-2)" });
      const [nfill, nstroke, ndash] = STYLE[st.inner];
      for (let j = 0; j < CK_INNER; j++) {
        g += R(x, 92 - j * 26, 110, 22, nfill, nstroke, ndash);
      }
      g += T(x + 55, 81, st.inner === "none" || st.inner === "freed" ? "" : "intermediates", {
        size: 9.5,
        anchor: "middle",
        fill: "var(--ink-2)",
      });
      g += T(x + 55, 172, `layer ${l}`, { size: 10.5, anchor: "middle", weight: 600 });
    }
    const legend = [
      ["kept", "kept for backward"],
      ["dropped", "discarded"],
      ["recomputed", "recomputed"],
    ];
    legend.forEach(([k, l], i) => {
      const [f, s, d] = STYLE[k];
      g += `${R(110 + i * 170, 186, 14, 10, f, s, d)}${T(130 + i * 170, 195, l, { size: 10, fill: "var(--ink-2)" })}`;
    });

    const svg = `
      <svg viewBox="0 0 680 204" role="img" aria-label="Four transformer layers showing which activations are kept, discarded, or recomputed">
        ${g}
      </svg>`;

    const peak = state.ckpt ? 4 + CK_INNER : 4 * (1 + CK_INNER);
    let note;
    let cls = "";
    if (!state.ckpt) {
      note =
        phase === "F"
          ? "Autograd keeps every layer's input and intermediates, because the weight gradient X<sup>T</sup>G needs the forward X."
          : `Backward visits layers in reverse, using and then freeing layer ${cur}'s saved tensors. Peak memory came at the end of the forward pass.`;
    } else if (phase === "F") {
      note = "Only each layer's input survives. The intermediates exist while the layer computes, then are dropped.";
    } else {
      note = `Before differentiating layer ${cur}, its forward pass runs again from the saved input. That extra forward is the cost: about 2ND more FLOPs, total 8ND instead of 6ND.`;
      cls = "is-warn";
    }

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Step ${state.step + 1}/${CK_STEPS.length}</span>
        <span>${phase === "F" ? `forward layer ${cur}` : state.ckpt ? `recompute + backward layer ${cur}` : `backward layer ${cur}`}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Activation units held now</div><div class="readout-v">${held()}</div></div>
        <div class="readout-cell"><div class="readout-k">Peak, 4 layers</div><div class="readout-v ${state.ckpt ? "is-ok" : "is-bad"}">${peak} units</div></div>
        <div class="readout-cell"><div class="readout-k">Training FLOPs</div><div class="readout-v ${state.ckpt ? "is-warn" : ""}">${state.ckpt ? "8ND" : "6ND"}</div></div>
      </div>
      <div class="plate-note ${cls}">${note} One unit is one layer input; the ${CK_INNER} units of intermediates per layer are illustrative. Memory grows with L × B × S × d, so the saving grows with depth.</div>`;

    const predict = predictBar(
      "With activation checkpointing, total training compute goes from 6ND to about what?",
      [
        { k: "6", label: "6ND" },
        { k: "8", label: "8ND" },
        { k: "12", label: "12ND" },
      ],
      state.predicted,
      "8",
      "Backward recomputes each layer's forward once: one extra 2ND forward pass on top of 2ND forward + 4ND backward."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.07B</span><h4 class="lab-title">Activations Kept vs. Recomputed</h4>`,
      detent(
        [
          { k: "all", label: "Store all" },
          { k: "ckpt", label: "Checkpointing" },
        ],
        "mode",
        state.ckpt ? "ckpt" : "all"
      ),
      stepper(state.step, CK_STEPS.length),
      body,
      predict
    );

    bindClick(root, "mode", (v) => {
      state.ckpt = v === "ckpt";
      render();
    });
    bindNav(root, state, CK_STEPS.length, render);
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.ckpt = true;
      state.step = 4;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.08A — Online Softmax Across Two Tiles
   ========================================================================= */
const FLASH_ROW = [2, 4, 6, 2];
const e5 = (v) => v.toFixed(5);

registerWidget("ai-02-03-flash", (root) => {
  const state = { step: 0, bug: false, predicted: null };

  function render() {
    const ex = Math.exp;
    const l1 = ex(2 - 4) + ex(4 - 4);
    const factor = ex(4 - 6);
    const tile2 = ex(6 - 6) + ex(2 - 6);
    const l2 = (state.bug ? l1 : l1 * factor) + tile2;
    const full = FLASH_ROW.reduce((a, x) => a + ex(x - 6), 0);
    const st = state.step;

    const cellX = [40, 104, 200, 264];
    let g = "";
    g += R(32, 26, 136, 76, "none", st === 1 ? "var(--rubric)" : "var(--rule-strong)", "");
    g += R(192, 26, 136, 76, "none", st === 2 ? "var(--rubric)" : "var(--rule-strong)", "");
    g += T(40, 18, "tile 1", { size: 10, weight: 600, fill: "var(--slate)" });
    g += T(200, 18, "tile 2", { size: 10, weight: 600, fill: "var(--slate)" });
    FLASH_ROW.forEach((x, i) => {
      const seen = st === 3 || (i < 2 ? st >= 1 : st >= 2);
      g += R(cellX[i], 34, 56, 30, seen ? "var(--bone-elevated)" : "var(--bone-recessed)", seen ? "var(--ink)" : "var(--rule)");
      g += T(cellX[i] + 28, 54, x.toFixed(1), { size: 12, anchor: "middle", weight: 600, fill: seen ? "var(--ink)" : "var(--slate)" });
      let term = "";
      if (st === 1 && i < 2) term = e5(ex(x - 4));
      if (st === 2 && i >= 2) term = e5(ex(x - 6));
      if (st === 3) term = e5(ex(x - 6));
      if (term) g += T(cellX[i] + 28, 86, term, { size: 10, anchor: "middle", fill: "var(--ink-2)" });
    });
    g += T(32, 120, st === 3 ? "terms: exp(x − 6) for the whole row" : st >= 1 ? "terms: exp(x − m) for this tile" : "", { size: 9.5, fill: "var(--slate)" });

    const m = st === 0 ? "−inf" : st === 1 ? "4" : "6";
    const fac = st === 2 ? (state.bug ? "skipped" : `exp(4 − 6) = ${e5(factor)}`) : "—";
    const ell = st === 0 ? "0" : st === 1 ? e5(l1) : st === 2 ? e5(l2) : e5(full);
    const rows = [
      ["running max m", m],
      ["rescale old ℓ by", fac],
      [st === 3 ? "full-row sum" : "running sum ℓ", ell],
    ];
    rows.forEach(([k, v], i) => {
      const y = 30 + i * 30;
      g += T(360, y + 14, k, { size: 10.5, fill: "var(--slate)" });
      const isBad = state.bug && st === 2 && i > 0;
      g += T(500, y + 14, v, { size: 11.5, weight: 600, fill: isBad ? "var(--rubric)" : "var(--ink)" });
    });
    let line = "";
    if (st === 1) line = "ℓ₁ = exp(2 − 4) + exp(4 − 4)";
    if (st === 2) line = state.bug ? `ℓ₂ = ${e5(l1)} + ${e5(tile2)}` : `ℓ₂ = ${e5(l1)} × ${e5(factor)} + ${e5(tile2)}`;
    if (st === 3) line = `online ℓ₂ = ${e5(l2)}   exact = ${e5(full)}`;
    g += T(360, 140, line, { size: 10.5, weight: 600, fill: state.bug && st >= 2 ? "var(--rubric)" : "var(--ink)" });

    const svg = `
      <svg viewBox="0 0 680 152" role="img" aria-label="A row of four attention scores split into two tiles with running max and running sum">
        ${g}
      </svg>`;

    const notes = [
      "Softmax needs the row's max and sum before it can normalize anything. The online version keeps a running max m and a running sum ℓ instead.",
      "Tile 1 alone: m = 4, and ℓ sums exp(x − 4) over the tile.",
      state.bug
        ? "Without the rescale, ℓ adds terms measured against max 4 to terms measured against max 6: the sum is wrong and so is every probability built from it."
        : "The max rises to 6, so the old sum, measured against 4, is multiplied by exp(4 − 6) before the new tile's terms are added. FlashAttention rescales the output accumulator O by the same factor.",
      state.bug
        ? `The bugged sum is ${e5(l2)} against an exact ${e5(full)}. The rescale is what makes tiling exact.`
        : "Same value as computing the whole row at once: online softmax is exact, not an approximation. Only m and ℓ per row are stored, never the S × S score matrix.",
    ];
    const cls = state.bug && st >= 2 ? "is-bad" : st === 3 ? "is-ok" : "";

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Step ${st + 1}/4</span>
        <span>${["init: m = −inf, ℓ = 0", "load tile 1 = [2, 4]", "load tile 2 = [6, 2]", "compare with the full row"][st]}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${esc(notes[st])}</div>`;

    const predict = predictBar(
      "Tile 2 raises the running max from 4 to 6. What must multiply the old sum ℓ₁?",
      [
        { k: "down", label: "exp(4 − 6) ≈ 0.135" },
        { k: "up", label: "exp(6 − 4) ≈ 7.39" },
        { k: "none", label: "Nothing" },
      ],
      state.predicted,
      "down",
      "ℓ₁'s terms are exp(x − 4); multiplying by exp(4 − 6) turns each into exp(x − 6), matching the new max."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.08A</span><h4 class="lab-title">Online Softmax: Running Max and Rescale</h4>`,
      stepper(st, 4),
      `<label class="lab-toggle"><input type="checkbox" data-opt="bug" ${state.bug ? "checked" : ""}>Skip the rescale (bug)</label>`,
      body,
      predict
    );

    bindNav(root, state, 4, render);
    root.querySelector("[data-opt='bug']")?.addEventListener("change", (e) => {
      state.bug = e.target.checked;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.bug = false;
      state.step = 2;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.08B — KV-Cache Sizing for a 70B Model: MHA vs. GQA vs. MQA
   ========================================================================= */
const KV_VARIANTS = [
  { k: "mha", label: "MHA", h: 64 },
  { k: "gqa", label: "GQA", h: 8 },
  { k: "mqa", label: "MQA", h: 1 },
];
const KV_HBM = 180e9;
const kvPerTok = (h) => 2 * 80 * h * 128 * 2;
const kib = (b) => (b >= 1048576 ? `${b / 1048576} MiB` : `${b / 1024} KiB`);

registerWidget("ai-02-03-kvcache", (root) => {
  const state = { v: "gqa", ctx: 4096, predicted: null };

  function render() {
    const cur = KV_VARIANTS.find((x) => x.k === state.v);
    const rows = KV_VARIANTS.map((v) => {
      const per = kvPerTok(v.h);
      const tokens = Math.floor(KV_HBM / per);
      return { ...v, per, tokens, chats: Math.floor(tokens / state.ctx) };
    });
    const maxPer = kvPerTok(64);
    const maxChats = Math.max(...rows.map((r) => r.chats));
    let g = "";
    g += T(16, 16, "KV BYTES PER TOKEN", { size: 9.5, weight: 600, fill: "var(--slate)" });
    g += T(16, 118, `${state.ctx === 4096 ? "4,096" : "32,768"}-TOKEN CHATS THAT FIT IN 180 GB`, { size: 9.5, weight: 600, fill: "var(--slate)" });
    rows.forEach((r, i) => {
      const sel = r.k === state.v;
      const fill = sel ? "var(--rubric-soft)" : "var(--bone-recessed)";
      const stroke = sel ? "var(--rubric)" : "var(--rule-strong)";
      const lbl = `${r.label} · ${r.h} KV head${r.h === 1 ? "" : "s"}`;
      const y1 = 26 + i * 26;
      g += T(16, y1 + 13, lbl, { size: 10.5, weight: sel ? 600 : 400 });
      const w1 = Math.max(2, (r.per / maxPer) * 380);
      g += R(180, y1, w1, 18, fill, stroke);
      g += T(180 + w1 + 6, y1 + 13, kib(r.per), { size: 10.5, weight: 600, fill: sel ? "var(--rubric)" : "var(--ink)" });
      const y2 = 128 + i * 26;
      g += T(16, y2 + 13, lbl, { size: 10.5, weight: sel ? 600 : 400 });
      const w2 = Math.max(2, (r.chats / maxChats) * 380);
      g += R(180, y2, w2, 18, fill, stroke);
      g += T(180 + w2 + 6, y2 + 13, fmt(r.chats), { size: 10.5, weight: 600, fill: sel ? "var(--rubric)" : "var(--ink)" });
    });

    const svg = `
      <svg viewBox="0 0 680 210" role="img" aria-label="KV-cache bytes per token and conversations that fit, for three attention variants">
        ${g}
      </svg>`;

    const c = rows.find((r) => r.k === state.v);
    const convGB = (c.per * state.ctx) / 1e9;
    const body = `
      <div class="formula-banner">
        <span>2 × 80 layers × ${cur.h} KV heads × 128 × 2 B × ${fmt(state.ctx)} tokens</span>
        <span class="formula-result">${convGB.toFixed(2)} GB per chat</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Per token</div><div class="readout-v">${fmt(c.per)} B</div></div>
        <div class="readout-cell"><div class="readout-k">Tokens in 180 GB</div><div class="readout-v">${fmt(c.tokens)}</div></div>
        <div class="readout-cell"><div class="readout-k">Concurrent chats</div><div class="readout-v ${c.chats >= 100 ? "is-ok" : c.chats >= 16 ? "is-warn" : "is-bad"}">${fmt(c.chats)}</div></div>
      </div>
      <div class="plate-note">Llama-style 70B in FP16 on 4× H100 (TP = 4): 140 GB of weights leave ~180 GB for KV cache. The cache is linear in the number of KV heads, so GQA's 8 heads instead of 64 multiply the batch that fits by 8.</div>`;

    const predict = predictBar(
      "The 70B model switches from GQA (8 KV heads) to MHA (64). How many 4,096-token chats fit in 180 GB?",
      [
        { k: "134", label: "134" },
        { k: "16", label: "16" },
        { k: "1072", label: "1,072" },
      ],
      state.predicted,
      "16",
      "Per-token KV grows 8× to 2,621,440 B, so 180 GB holds 68,664 tokens: 16 full chats of 4,096."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.08B</span><h4 class="lab-title">KV-Cache Budget: MHA vs. GQA vs. MQA</h4>`,
      detent(KV_VARIANTS, "v", state.v),
      detent(
        [
          { k: 4096, label: "4,096 tokens" },
          { k: 32768, label: "32,768 tokens" },
        ],
        "ctx",
        state.ctx
      ),
      body,
      predict
    );

    bindClick(root, "v", (v) => {
      state.v = v;
      render();
    });
    bindClick(root, "ctx", (v) => {
      state.ctx = Number(v);
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.v = "mha";
      state.ctx = 4096;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.08C — Contiguous Reservation vs. PagedAttention Blocks
   ========================================================================= */
const PAGED_REQS = [
  { id: "R1", used: 600 },
  { id: "R2", used: 1200 },
  { id: "R3", used: 300 },
];
const R1_PHYS = [17, 3, 42];
const BLOCK = 16;

registerWidget("ai-02-03-paged", (root) => {
  const state = { mode: "contig", r1: 38, predicted: null };

  function render() {
    const paged = state.mode === "paged";
    const X = (tok) => 70 + (tok / 4096) * 520;
    let g = "";
    let reserved = 0;
    let used = 0;
    g += T(70, 14, paged ? "KV HBM PER REQUEST, 16-TOKEN BLOCKS" : "KV HBM PER REQUEST, 4,096 TOKENS RESERVED", { size: 9.5, weight: 600, fill: "var(--slate)" });
    PAGED_REQS.forEach((r, i) => {
      const y = 24 + i * 36;
      const alloc = paged ? Math.ceil(r.used / BLOCK) * BLOCK : 4096;
      reserved += alloc;
      used += r.used;
      g += T(16, y + 16, r.id, { size: 11, weight: 600 });
      if (paged) g += R(X(0), y, X(4096) - X(0), 24, "none", "var(--rule)", 'stroke-dasharray="3 3"');
      g += R(X(0), y, X(alloc) - X(0), 24, "var(--rubric-soft)", "var(--rubric)");
      g += R(X(0), y, X(r.used) - X(0), 24, "var(--ok-soft)", "var(--ok)");
      const waste = alloc - r.used;
      const txt = paged ? `${alloc / BLOCK} blocks · ${waste} slots unused` : `${fmt(r.used)} used · ${fmt(waste)} wasted`;
      g += T(X(r.used) + 8, y + 16, txt, { size: 10, fill: paged ? "var(--ink-2)" : "var(--rubric)" });
    });

    let h = 136;
    if (paged) {
      const t = state.r1;
      const nb = Math.ceil(t / BLOCK);
      g += T(16, 142, `R1 BLOCK TABLE AT ${t} TOKENS`, { size: 9.5, weight: 600, fill: "var(--slate)" });
      for (let i = 0; i < 3; i++) {
        const x = 16 + i * 216;
        const on = i < nb;
        const lo = i * BLOCK;
        const hi = Math.min(t, lo + BLOCK) - 1;
        const n = on ? hi - lo + 1 : 0;
        g += R(x, 150, 200, 54, on ? "var(--bone-elevated)" : "var(--bone)", on ? "var(--ink)" : "var(--rule)", on ? "" : 'stroke-dasharray="3 3"');
        g += T(x + 10, 168, on ? `logical ${i} → physical ${R1_PHYS[i]}` : `logical ${i}: not allocated`, { size: 10.5, weight: 600, fill: on ? "var(--ink)" : "var(--slate)" });
        if (on) g += T(x + 10, 190, `tokens ${lo}..${hi} (${n === BLOCK ? "full" : `${n} of 16`})`, { size: 10, fill: n === BLOCK ? "var(--ok)" : "var(--warn)" });
      }
      h = 214;
    }

    const svg = `
      <svg viewBox="0 0 680 ${h}" role="img" aria-label="KV memory allocated per request, used and wasted, and the R1 block table">
        ${g}
      </svg>`;

    const wasted = reserved - used;
    const pct = (100 * wasted) / reserved;
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Token slots allocated</div><div class="readout-v">${fmt(reserved)}</div></div>
        <div class="readout-cell"><div class="readout-k">Actually generated</div><div class="readout-v">${fmt(used)}</div></div>
        <div class="readout-cell"><div class="readout-k">Wasted</div><div class="readout-v ${pct > 10 ? "is-bad" : "is-ok"}">${fmt(wasted)} (${pct.toFixed(pct < 1 ? 2 : 1)}%)</div></div>
      </div>
      <div class="plate-note ${paged ? "is-ok" : "is-bad"}">${
        paged
          ? "Each request gets a block table mapping logical blocks to any free physical block, and a new block is allocated only when the last one fills. Waste is at most the unused tail of one block per request."
          : "Nobody knows when a request will emit <code>&lt;EOS&gt;</code>, so each gets a buffer for the full 4,096-token limit up front. Most of it is never written, and other requests can't use it."
      }</div>`;

    const predict = predictBar(
      "PagedAttention with 16-token blocks. What is the most KV space one request can waste?",
      [
        { k: "15", label: "15 token slots" },
        { k: "half", label: "Half its tokens" },
        { k: "rest", label: "4,096 minus used" },
      ],
      state.predicted,
      "15",
      "Only the last block can be partly empty, and a block is allocated only when a token needs it, so at most 15 of its 16 slots sit unused."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.08C</span><h4 class="lab-title">Contiguous Reservation vs. Paged KV Blocks</h4>`,
      detent(
        [
          { k: "contig", label: "Contiguous" },
          { k: "paged", label: "PagedAttention" },
        ],
        "mode",
        state.mode
      ),
      paged
        ? detent(
            [16, 17, 32, 38].map((t) => ({ k: t, label: `R1 at ${t} tokens` })),
            "r1",
            state.r1
          )
        : "",
      body,
      predict
    );

    bindClick(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bindClick(root, "r1", (v) => {
      state.r1 = Number(v);
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.mode = "paged";
      render();
    });
  }

  render();
});

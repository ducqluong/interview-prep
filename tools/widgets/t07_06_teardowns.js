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
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || "var(--ink)"}" stroke-width="${o.sw || 1.3}"${d}/>`;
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
   Plate 07.11A — GFS record append: duplicates and padding
   ========================================================================= */
// Segment: [width, label, kind]; kinds: old, ok, fail, pad, gap.
const GFS = {
  retry: {
    label: "Failed append, retried",
    steps: [
      {
        code: "record append R: primary picks the offset",
        reps: [
          [[260, "earlier records", "old"], [110, "R", "ok"]],
          [[260, "earlier records", "old"], [110, "R", "ok"]],
          [[260, "earlier records", "old"], [110, "failed", "fail"]],
        ],
        note: "The primary picks the offset for R. Replicas A and B write it; C fails, so the client gets an error.",
        cls: "is-warn",
      },
      {
        code: "client retries R: lands at a new offset",
        reps: [
          [[260, "earlier records", "old"], [110, "R", "ok"], [110, "R (again)", "dup"]],
          [[260, "earlier records", "old"], [110, "R", "ok"], [110, "R (again)", "dup"]],
          [[260, "earlier records", "old"], [110, "failed", "fail"], [110, "R", "ok"]],
        ],
        note: "The retry lands at a new offset on all three replicas. A and B now hold R twice; C holds a failed region, then R.",
        cls: "is-warn",
      },
      {
        code: "a reader scans replica A",
        reps: null,
        note: "",
        cls: "",
      },
    ],
  },
  pad: {
    label: "Record doesn't fit",
    steps: [
      {
        code: "append R (3 MB); chunk 7 has 2 MB left",
        reps: [0, 1, 2].map(() => [[300, "chunk 7: 62 MB used", "old"], [70, "2 MB left", "gap"]]),
        note: "R needs 3 MB, but chunk 7 has only 2 MB of its 64 MB left.",
        cls: "",
      },
      {
        code: "pad chunk 7; place R in chunk 8",
        reps: [0, 1, 2].map(() => [[300, "chunk 7: 62 MB used", "old"], [70, "padding", "pad"], [20, "", "space"], [90, "chunk 8: R", "ok"]]),
        note: "GFS pads the rest of chunk 7 on every replica and places R at the start of chunk 8.",
        cls: "is-warn",
      },
      {
        code: "a reader scans chunks 7 and 8",
        reps: null,
        note: "",
        cls: "",
      },
    ],
  },
};

registerWidget("ds-06-01-gfs-append", (root) => {
  const state = { sc: "retry", step: 1, skip: true, pred: null };

  function render() {
    const sc = GFS[state.sc];
    let s = sc.steps[state.step];
    if (!s.reps) {
      const prev = sc.steps[1];
      const ok = state.skip;
      const note =
        state.sc === "retry"
          ? ok
            ? "Records carry unique IDs and checksums, so the reader skips the second copy of R and gets each record once."
            : "Without record IDs the reader processes R twice. Record append is at-least-once; applications must dedup."
          : ok
          ? "Checksums let the reader recognize the padding and skip it; it reads R from chunk 8."
          : "Without checksums the reader can't tell padding from data and hands garbage to the application.";
      s = { ...prev, code: s.code, note, cls: ok ? "is-ok" : "is-bad" };
    }

    const kindStyle = {
      old: ["var(--bone-recessed)", "var(--rule-strong)", "var(--slate)"],
      ok: ["var(--ok-soft)", "var(--ok)", "var(--ink)"],
      dup: ["var(--warn-soft)", "var(--warn)", "var(--ink)"],
      fail: ["var(--rubric-soft)", "var(--rubric)", "var(--rubric)"],
      gap: ["var(--bone)", "var(--rule)", "var(--slate)"],
      pad: ["var(--warn-soft)", "var(--warn)", "var(--ink)"],
    };

    const rows = s.reps
      .map((segs, r) => {
        const y = 30 + r * 52;
        let x = 130;
        const parts = segs
          .map(([w, label, kind]) => {
            const x0 = x;
            x += w;
            if (kind === "space") return "";
            const [fill, stroke, tfill] = kindStyle[kind];
            return `${box(x0, y, w, 36, { fill, stroke, dash: kind === "gap" || kind === "fail" })}${tx(x0 + w / 2, y + 22, label, { anchor: "middle", size: 10, fill: tfill, bold: kind === "ok" || kind === "dup" })}`;
          })
          .join("");
        return `${tx(20, y + 22, `replica ${"ABC"[r]}`, { bold: true, size: 10.5 })}${parts}`;
      })
      .join("");

    const reading = state.step === 2;
    const svg = `
      <svg viewBox="0 0 760 196" role="img" aria-label="Three chunk replicas after a GFS record append">
        ${rows}
        ${reading ? tx(130, 186, state.skip ? "reader: skips duplicates and padding" : "reader: trusts every byte", { size: 10.5, bold: true, fill: state.skip ? "var(--ok)" : "var(--rubric)" }) : ""}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step + 1}</span><span>${esc(s.code)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    const pred = predict(
      "An append of R succeeds on replicas A and B and fails on C. The client retries and succeeds. How many copies of R does replica A hold?",
      [["1", "1"], ["2", "2"], ["3", "3"]],
      state.pred,
      "2",
      "GFS picks a fresh offset for the retry on every replica, and nothing removes the first copy. Record append is at-least-once."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.11A</span>',
      "GFS Record Append: At-Least-Once",
      detent("sc", Object.entries(GFS).map(([k, v]) => [k, v.label]), state.sc),
      `${detent("st", [[0, "1. Append"], [1, "2. Retry / place"], [2, "3. Read"]], state.step)}${toggle("skip", state.skip, "Records carry IDs and checksums")}`,
      body,
      pred
    );

    on(root, "sc", (v) => { state.sc = v; state.step = 0; render(); });
    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "tg", (_v, e) => { state.skip = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.sc = "retry"; state.step = 1; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.11B — Spanner commit-wait and external consistency
   ========================================================================= */
function ms(v) {
  return `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} ms`;
}

function niceStep(range) {
  for (const s of [1, 2, 5, 10]) if (range / s <= 12) return s;
  return 10;
}

registerWidget("ds-06-01-commit-wait", (root) => {
  const state = { eps: 3.5, wait: true, pred: null };

  function render() {
    const e = state.eps;
    // T1's leader reads TT.now() at true time 0 with a centered interval [−ε, +ε].
    const s1 = e;
    const reply = state.wait ? 2 * e : 0;
    const t2 = reply + 1;
    // Worst case for T2: its server's interval sits low, [t2 − 2ε, t2], so s2 = t2.
    const s2 = t2;
    const ok = s2 > s1;

    const tmin = Math.floor(Math.min(-e, t2 - 2 * e)) - 1;
    const tmax = Math.ceil(Math.max(2 * e, t2)) + 2;
    const X0 = 90;
    const X1 = 770;
    const xOf = (t) => X0 + ((t - tmin) / (tmax - tmin)) * (X1 - X0);
    const step = niceStep(tmax - tmin);
    const ticks = [];
    for (let t = Math.ceil(tmin / step) * step; t <= tmax; t += step) {
      ticks.push(`${ln(xOf(t), 176, xOf(t), 182, { stroke: "var(--slate)", sw: 1 })}${tx(xOf(t), 196, String(t), { anchor: "middle", size: 9.5, fill: "var(--slate)" })}`);
    }

    const interval = (a, b, y, fill, stroke) => `${box(xOf(a), y, xOf(b) - xOf(a), 20, { fill, stroke })}`;
    const mark = (t, y, label, fill) =>
      `${ln(xOf(t), y - 4, xOf(t), y + 24, { stroke: fill, sw: 2 })}${tx(xOf(t), y - 8, label, { anchor: "middle", size: 10, bold: true, fill })}`;

    const svg = `
      <svg viewBox="0 0 790 206" role="img" aria-label="TrueTime intervals and commit-wait on a true-time axis">
        ${tx(14, 44, "T1 TT", { size: 10.5, bold: true })}
        ${tx(14, 98, "T1 locks", { size: 10.5, bold: true })}
        ${tx(14, 152, "T2 TT", { size: 10.5, bold: true })}
        ${ln(xOf(0), 20, xOf(0), 176, { stroke: "var(--rule)", sw: 1, dash: true })}
        ${interval(-e, e, 30, "var(--bone-recessed)", "var(--ink-2)")}
        ${mark(s1, 30, `s1 = ${s1.toFixed(1)}`, "var(--rubric)")}
        ${state.wait ? interval(0, reply, 84, "var(--warn-soft)", "var(--warn)") : ""}
        ${state.wait ? tx((xOf(0) + xOf(reply)) / 2, 98, "commit-wait", { anchor: "middle", size: 10 }) : ""}
        ${mark(reply, 84, `reply ${reply.toFixed(1)}`, "var(--ink)")}
        ${interval(t2 - 2 * e, t2, 138, ok ? "var(--ok-soft)" : "var(--rubric-soft)", ok ? "var(--ok)" : "var(--rubric)")}
        ${mark(s2, 138, `s2 = ${s2.toFixed(1)}`, ok ? "var(--ok)" : "var(--rubric)")}
        ${ln(X0, 176, X1, 176, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ticks.join("")}
      </svg>`;

    const note = ok
      ? `T1 held its locks until TT.now().earliest passed s1, about 2ε = ${(2 * e).toFixed(1)} ms. T2 starts after the reply, so even an interval sitting as low as possible ends after s1: s2 > s1.`
      : `T1 replied at once. T2 starts 1 ms later on a server whose interval sits low, so it picks s2 = ${s2.toFixed(1)} ms ≤ s1 = ${s1.toFixed(1)} ms. T2 committed after T1 in real time but got ${s2 === s1 ? "the same" : "a lower"} timestamp: external consistency is broken.`;

    const body = `
      <div class="formula-banner"><span>TT.now() = [t − ε, t + ε], ε = ${e} ms</span><span class="formula-result">${state.wait ? `wait ≈ 2ε = ${(2 * e).toFixed(1)} ms` : "no wait"}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["s1 = TT.now().latest", ms(s1)],
        ["T1 replies at", ms(reply)],
        ["T2 starts at", ms(t2)],
        ["s2 > s1?", ok ? `yes: ${s2.toFixed(1)} > ${s1.toFixed(1)}` : `no: ${s2.toFixed(1)} ≤ ${s1.toFixed(1)}`, ok ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${ok ? "is-ok" : "is-bad"}">${esc(note)}</div>`;

    const pred = predict(
      "ε = 3.5 ms. After picking <code>s = TT.now().latest</code>, how long does T1's leader hold its locks before replying?",
      [["0", "0 ms"], ["eps", "≈ 3.5 ms"], ["2eps", "≈ 7 ms"]],
      state.pred,
      "2eps",
      "s sits ε above the true time, and the wait ends only when TT.now().earliest, ε below the true time, passes s: about 2ε."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.11B</span>',
      "Spanner Commit-Wait on a True-Time Axis",
      detent("eps", [[1, "ε = 1 ms"], [3.5, "ε = 3.5 ms"], [7, "ε = 7 ms"]], e),
      toggle("wait", state.wait, "Commit-wait before replying"),
      body,
      pred
    );

    on(root, "eps", (v) => { state.eps = Number(v); render(); });
    on(root, "tg", (_v, ev) => { state.wait = ev.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.eps = 3.5; state.wait = true; render(); });
  }

  render();
});

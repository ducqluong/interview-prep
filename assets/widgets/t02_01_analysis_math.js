import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 02 · Module 01 plates */
const FONT = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}"${o.a ? ` text-anchor="${o.a}"` : ""} ${FONT} font-size="${o.fs || 11}"${
    o.w ? ` font-weight="${o.w}"` : ""
  } fill="${o.c || "var(--ink)"}">${esc(s)}</text>`;
}

function rc(x, y, w, h, fill, stroke, extra = "") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1" ${extra}/>`;
}

function detent(key, options, current) {
  return `<div class="detent-group">${options
    .map(([v, l]) => `<button type="button" data-set="${key}:${v}" class="${String(current) === String(v) ? "is-active" : ""}">${esc(l)}</button>`)
    .join("")}</div>`;
}

function navGroup(step, last) {
  return `<div class="detent-group">
    <button type="button" data-set="nav:prev" ${step <= 0 ? "disabled" : ""}>Prev</button>
    <button type="button" data-set="nav:next" ${step >= last ? "disabled" : ""}>Next</button>
    <button type="button" data-set="nav:reset">Reset</button>
  </div>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${v}</div></div>`)
    .join("")}</div>`;
}

function predictBar(picked, prompt, choices, answer, why) {
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map(([v, l]) => `<button type="button" data-set="pred:${v}" class="${picked === v ? (v === answer ? "is-active" : "is-rubric") : ""}">${esc(l)}</button>`)
        .join("")}</div>
    </div>
    ${
      picked
        ? `<div class="predict-verdict ${picked === answer ? "is-ok" : "is-bad"}"><strong>${picked === answer ? "Correct — " : "Not quite — "}</strong>${why}</div>`
        : ""
    }
  </div>`;
}

function bind(root, state, render, hooks = {}) {
  root.querySelectorAll("[data-set]").forEach((b) =>
    b.addEventListener("click", () => {
      const raw = b.dataset.set;
      const i = raw.indexOf(":");
      const k = raw.slice(0, i);
      const v = raw.slice(i + 1);
      const val = v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
      if (hooks[k]) hooks[k](val);
      else state[k] = val;
      render();
    })
  );
  root.querySelectorAll("[data-tog]").forEach((el) =>
    el.addEventListener("change", (e) => {
      const k = el.dataset.tog;
      if (hooks[k]) hooks[k](e.target.checked);
      else state[k] = e.target.checked;
      render();
    })
  );
}

function navHook(state, last) {
  return (v) => {
    if (v === "next") state.step = Math.min(last(), state.step + 1);
    else if (v === "prev") state.step = Math.max(0, state.step - 1);
    else state.step = 0;
  };
}

const fmtInt = (v) => Math.round(v).toLocaleString("en-US");

/* =========================================================================
   Plate 02.01A — Arithmetic vs doubling sums (Shape A vs Shape B)
   ========================================================================= */
function sumTerms(shape, n) {
  if (shape === "A") return Array.from({ length: n }, (_, i) => i);
  const t = [];
  for (let s = 1; s < n; s *= 2) t.push(s);
  return t;
}
const sumTotal = (shape, n) => sumTerms(shape, n).reduce((a, b) => a + b, 0);

registerWidget("dsa-01-01-sums", (root) => {
  const state = { shape: "A", n: 16, pred: null };

  function render() {
    const { shape, n } = state;
    const terms = sumTerms(shape, n);
    const total = sumTotal(shape, n);
    const last = terms[terms.length - 1];
    const max = Math.max(...terms, 1);
    const X0 = 50;
    const W = 610;
    const BASE = 176;
    const H = 136;
    const bw = W / terms.length;
    const gap = Math.min(6, bw * 0.15);

    const bars = terms
      .map((v, i) => {
        const h = Math.max(1, (v / max) * H);
        const isLast = i === terms.length - 1;
        const x = X0 + i * bw + gap / 2;
        const label =
          shape === "B" ? tx(x + (bw - gap) / 2, BASE - h - 6, String(v), { a: "middle", fs: 10.5, c: isLast ? "var(--rubric)" : "var(--ink-2)" }) : "";
        const under = shape === "B" ? tx(x + (bw - gap) / 2, BASE + 16, `size=${v}`, { a: "middle", fs: 10, c: "var(--slate)" }) : "";
        return `${rc(x.toFixed(1), (BASE - h).toFixed(1), (bw - gap).toFixed(1), h.toFixed(1), isLast ? "var(--rubric-soft)" : "var(--bone-recessed)", isLast ? "var(--rubric)" : "var(--ink-2)")}${label}${under}`;
      })
      .join("");

    const axis =
      shape === "A"
        ? `${tx(X0, BASE + 16, "i = 0", { fs: 10, c: "var(--slate)" })}${tx(X0 + W, BASE + 16, `i = ${n - 1}`, { a: "end", fs: 10, c: "var(--slate)" })}${tx(
            X0 + W - bw / 2,
            BASE - H - 6,
            String(last),
            { a: "middle", fs: 10.5, c: "var(--rubric)" }
          )}`
        : "";

    const svg = `<svg viewBox="0 0 680 206" role="img" aria-label="Per-iteration work bars for the selected loop shape">
      ${tx(X0, 18, shape === "A" ? "work() calls in outer step i" : "elements copied in round size", { fs: 10, c: "var(--slate)", w: 600 })}
      <line x1="${X0}" y1="${BASE}" x2="${X0 + W}" y2="${BASE}" stroke="var(--rule-strong)" stroke-width="1"/>
      ${bars}${axis}
    </svg>`;

    const formula =
      shape === "A"
        ? `<span>0 + 1 + … + ${n - 1} = n(n − 1)/2 = ${n}·${n - 1}/2</span><span class="formula-result">${fmtInt(total)}</span>`
        : `<span>1 + 2 + … + ${n / 2} = n − 1 = ${n} − 1</span><span class="formula-result">${fmtInt(total)}</span>`;

    const ratio = sumTotal(shape, 2 * n) / total;
    const note =
      shape === "A"
        ? `Each outer step scans a prefix one longer than the last, so the terms grow linearly and the sum grows as <code>Θ(n²)</code>. The last term is only ${Math.round((last / total) * 100)}% of the total.`
        : `Each round copies twice as much as the one before, so the last term (${last}) outweighs all earlier rounds combined (${total - last}). The whole sum stays under <code>n</code>.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.01A</span>
            <h4 class="lab-title">Arithmetic vs. Doubling Sums</h4>
          </div>
          ${detent("shape", [["A", "Shape A: j < i"], ["B", "Shape B: size *= 2"]], shape)}
        </div>
        <div class="lab-subbar">${detent("n", [[8, "n = 8"], [16, "n = 16"], [32, "n = 32"]], n)}</div>
        <div class="lab-body">
          <div class="formula-banner">${formula}</div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Total work", fmtInt(total)],
            ["Growth", shape === "A" ? "Θ(n²)" : "Θ(n)"],
            ["Last term vs. rest", `${last} vs. ${total - last}`, shape === "B" ? "is-bad" : ""],
            ["Total at 2n ÷ total at n", `×${ratio.toFixed(2)}`],
          ])}
          <div class="plate-note">${note}</div>
        </div>
        ${predictBar(
          state.pred,
          "Shape A at <code>n = 16</code> makes 120 calls. How many at <code>n = 32</code>?",
          [["240", "~240"], ["496", "496"], ["1024", "1,024"]],
          "496",
          "<code>32 · 31 / 2 = 496</code>. A quadratic sum roughly quadruples when <code>n</code> doubles."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.shape = "A";
        state.n = 32;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.01B — Growth order at n = 10^3, 10^6, 10^9
   ========================================================================= */
const GROWTH_ROWS = [
  { lbl: "log₂ n", lg: (L) => Math.log10(L * Math.log2(10)) },
  { lbl: "√n", lg: (L) => L / 2 },
  { lbl: "n", lg: (L) => L },
  { lbl: "n log₂ n", lg: (L) => L + Math.log10(L * Math.log2(10)) },
  { lbl: "n²", lg: (L) => 2 * L },
  { lbl: "2ⁿ", lg: (L) => Math.pow(10, L) * Math.log10(2), huge: true },
];

function fmtOps(lg) {
  if (lg < 6) return fmtInt(Math.pow(10, lg));
  const e = Math.floor(lg);
  return `${Math.pow(10, lg - e).toFixed(1)}e${e}`;
}

function fmtTime(lgSec) {
  if (lgSec > 17.64) return "> age of universe";
  const s = Math.pow(10, lgSec);
  if (s < 1e-6) return `${(s * 1e9).toFixed(0)} ns`;
  if (s < 1e-3) return `${(s * 1e6).toFixed(0)} µs`;
  if (s < 1) return `${(s * 1e3).toFixed(1)} ms`;
  if (s < 60) return `${s.toFixed(1)} s`;
  if (s < 3600) return `${(s / 60).toFixed(1)} min`;
  if (s < 86400) return `${(s / 3600).toFixed(1)} h`;
  if (s < 3.156e7) return `${(s / 86400).toFixed(1)} days`;
  return `${fmtOps(Math.log10(s / 3.156e7))} years`;
}

registerWidget("dsa-01-01-growth", (root) => {
  const state = { L: 6, speed: 9, pred: null };

  function render() {
    const { L, speed } = state;
    const X0 = 110;
    const PX = 22; // px per decade, 0..20 decades
    const rows = GROWTH_ROWS.map((r) => {
      const lg = r.lg(L);
      return { ...r, lg, sec: lg - speed };
    });
    const firstSlow = rows.find((r) => r.sec > 0);

    const body = rows
      .map((r, i) => {
        const y = 30 + i * 30;
        const off = r.lg > 20;
        const w = off ? 20 * PX : Math.max(2, r.lg * PX);
        const slow = r.sec > 0;
        const ops = r.huge ? `10^${fmtInt(r.lg)}` : fmtOps(r.lg);
        return `${tx(X0 - 10, y + 14, r.lbl, { a: "end", fs: 11.5, w: 600 })}
          ${rc(X0, y, w.toFixed(1), 20, slow ? "var(--rubric-soft)" : "var(--ok-soft)", slow ? "var(--rubric)" : "var(--ok)", off ? 'stroke-dasharray="4 3"' : "")}
          ${tx(X0 + 20 * PX + 12, y + 14, `${ops} · ${fmtTime(r.sec)}`, { fs: 10.5, c: slow ? "var(--rubric)" : "var(--ink-2)" })}`;
      })
      .join("");

    const ticks = [0, 5, 10, 15, 20]
      .map((d) => `<line x1="${X0 + d * PX}" y1="205" x2="${X0 + d * PX}" y2="210" stroke="var(--rule-strong)"/>${tx(X0 + d * PX, 222, `1e${d}`, { a: "middle", fs: 9.5, c: "var(--slate)" })}`)
      .join("");

    const svg = `<svg viewBox="0 0 800 232" role="img" aria-label="Operation counts per growth order on a log scale">
      <line x1="${X0}" y1="205" x2="${X0 + 20 * PX}" y2="205" stroke="var(--rule-strong)"/>
      ${ticks}${body}
    </svg>`;

    const nLbl = `10^${L}`;
    const bytes = ["8 KB", "8 MB", "8 GB"][L / 3 - 1];
    const halvings = Math.ceil(L * Math.log2(10));

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.01B</span>
            <h4 class="lab-title">Growth Order at Real Input Sizes</h4>
          </div>
          ${detent("L", [[3, "n = 10^3"], [6, "n = 10^6"], [9, "n = 10^9"]], L)}
        </div>
        <div class="lab-subbar">${detent("speed", [[8, "10^8 ops/s"], [9, "10^9 ops/s"]], speed)}</div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["n", nLbl],
            ["Binary search comparisons", String(halvings)],
            ["n 8-byte IDs in RAM", bytes],
          ])}
          <div class="plate-note ${firstSlow ? "is-warn" : ""}">At <code>n = ${nLbl}</code> and <code>10^${speed}</code> ops/s, ${
            firstSlow ? `the first row past one second is <code>${esc(firstSlow.lbl)}</code>.` : "every row finishes within a second."
          } Bars use a log scale: each gridline is 10<sup>5</sup>× the one before.</div>
        </div>
        ${predictBar(
          state.pred,
          "Binary search over <code>10^9</code> sorted IDs. How many comparisons?",
          [["30", "30"], ["31623", "~31,623"], ["1000", "~1,000"]],
          "30",
          "Each comparison halves the range, and <code>2^30 ≈ 1.07 × 10^9</code>, so 30 halvings reach one element."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.L = 9;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.02A — Insertion sort loop invariant (with j > 0 bug)
   ========================================================================= */
const INS_INPUT = [5, 2, 4, 6, 1, 3];

function insertionTrace(bug) {
  const a = [...INS_INPUT];
  const out = [{ i: 1, a: [...a], prev: null }];
  for (let i = 1; i < a.length; ++i) {
    const key = a[i];
    let j = i - 1;
    const shifted = [];
    while ((bug ? j > 0 : j >= 0) && a[j] > key) {
      a[j + 1] = a[j];
      shifted.push(a[j]);
      --j;
    }
    a[j + 1] = key;
    out.push({ i: i + 1, a: [...a], prev: { i, key, shifted, at: j + 1 } });
  }
  return out;
}

function invariantHolds(s) {
  const pre = s.a.slice(0, s.i);
  const want = INS_INPUT.slice(0, s.i).sort((x, y) => x - y);
  return pre.every((v, k) => v === want[k]);
}

registerWidget("dsa-01-02-insertion", (root) => {
  const state = { step: 0, bug: false, pred: null };

  function render() {
    const trace = insertionTrace(state.bug);
    const s = trace[state.step];
    const n = INS_INPUT.length;
    const ok = invariantHolds(s);
    const phase = s.i === 1 ? "Initialization" : s.i === n ? "Termination" : "Maintenance";
    const want = INS_INPUT.slice(0, s.i).sort((x, y) => x - y);

    const cells = s.a
      .map((v, k) => {
        const x = 70 + k * 92;
        const inPre = k < s.i;
        const placed = s.prev && k === s.prev.at;
        const fill = inPre ? (ok ? "var(--ok-soft)" : "var(--rubric-soft)") : "var(--bone-elevated)";
        const stroke = placed ? "var(--rubric)" : inPre ? (ok ? "var(--ok)" : "var(--rubric)") : "var(--rule-strong)";
        return `${tx(x + 40, 40, `a[${k}]`, { a: "middle", fs: 10.5, c: "var(--slate)" })}
          ${rc(x, 50, 80, 52, fill, stroke, placed ? 'stroke-width="2"' : "")}
          ${tx(x + 40, 84, String(v), { a: "middle", fs: 20, w: 600 })}`;
      })
      .join("");
    const bx = 70 + s.i * 92 - 6;
    const bracket = `<path d="M70 116 L70 124 L${bx} 124 L${bx} 116" fill="none" stroke="${ok ? "var(--ok)" : "var(--rubric)"}" stroke-width="1.4"/>
      ${tx(70, 144, `a[0..${s.i}) = [${s.a.slice(0, s.i).join(", ")}]`, { fs: 11.5, w: 600, c: ok ? "var(--ok)" : "var(--rubric)" })}
      ${tx(70, 164, `sorted(original[0..${s.i})) = [${want.join(", ")}]`, { fs: 11, c: "var(--slate)" })}`;

    const svg = `<svg viewBox="0 0 640 178" role="img" aria-label="Array with the sorted prefix a[0..i) highlighted">${cells}${bracket}</svg>`;

    let note;
    if (!s.prev) note = "Before the first iteration, <code>a[0..1)</code> holds one element, so it is sorted.";
    else {
      const p = s.prev;
      note = `Iteration <code>i = ${p.i}</code> took key ${p.key}, shifted ${p.shifted.length ? p.shifted.join(", ") : "nothing"} right, and wrote it at <code>a[${p.at}]</code>.`;
      if (!ok) note += ` The invariant fails: the loop stops when <code>j</code> reaches 0, so <code>a[0]</code> is never compared with the key.`;
      else if (s.i === n) note += " The loop exits at <code>i == n</code>, so the invariant now covers the whole array.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.02A</span>
            <h4 class="lab-title">Insertion Sort Invariant at Every Outer Step</h4>
          </div>
          ${detent("step", trace.map((t, k) => [k, `i = ${t.i}`]), state.step)}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tog="bug" ${state.bug ? "checked" : ""}>Off-by-one: <code>j &gt; 0</code></label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">${esc(phase)}</span>
            <span>while (${state.bug ? "j &gt; 0" : "j &gt;= 0"} &amp;&amp; a[j] &gt; key)</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Check", phase],
            ["Invariant", ok ? "holds" : "broken", ok ? "is-ok" : "is-bad"],
            ["Final array", `[${trace[n - 1].a.join(", ")}]`, invariantHolds(trace[n - 1]) ? "is-ok" : "is-bad"],
          ])}
          <div class="plate-note ${ok ? "" : "is-bad"}">${note}</div>
        </div>
        ${predictBar(
          state.pred,
          "Input <code>[5, 2, 4, 6, 1, 3]</code>. At the start of <code>i = 4</code>, what is <code>a[0..4)</code>?",
          [["a", "[1, 2, 4, 5]"], ["b", "[2, 4, 5, 6]"], ["c", "[5, 2, 4, 6]"]],
          "b",
          "The invariant covers only the original first four elements, sorted. The 1 at <code>a[4]</code> has not been inserted yet."
        )}
      </div>`;

    bind(root, state, render, {
      bug: (v) => {
        state.bug = v;
      },
      pred: (v) => {
        state.pred = String(v);
        state.bug = false;
        state.step = 3;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.02B — Master Theorem: per-level work of the recursion tree
   ========================================================================= */
const RECS = [
  { id: "bs", lbl: "Binary search", rec: "T(n/2) + 1", a: 1, c: 0 },
  { id: "ms", lbl: "Merge sort", rec: "2T(n/2) + n", a: 2, c: 1 },
  { id: "ka", lbl: "Karatsuba", rec: "3T(n/2) + n", a: 3, c: 1 },
  { id: "hv", lbl: "Heavy combine", rec: "2T(n/2) + n²", a: 2, c: 2 },
  { id: "st", lbl: "Strassen", rec: "7T(n/2) + n²", a: 7, c: 2 },
];
const MT_N = 16;
const fPow = (c) => (c === 0 ? "1" : c === 1 ? "n" : "n²");
const nPow = (e) => (e === 0 ? "1" : e === 1 ? "n" : `n<sup>${Number.isInteger(e) ? e : e.toFixed(3)}</sup>`);

registerWidget("dsa-01-02-master", (root) => {
  const state = { id: "ms", pred: null };

  function render() {
    const r = RECS.find((x) => x.id === state.id);
    const e = Math.log2(r.a);
    const cmp = Math.abs(e - r.c) < 1e-9 ? "tie" : e > r.c ? "leaves" : "root";
    const levels = [0, 1, 2, 3, 4].map((i) => {
      const nodes = Math.pow(r.a, i);
      const size = MT_N / Math.pow(2, i);
      return { i, nodes, size, work: nodes * Math.pow(size, r.c) };
    });
    const max = Math.max(...levels.map((l) => l.work));
    const winner = cmp === "tie" ? "Tie" : cmp === "leaves" ? "Leaves win" : "Root wins";
    const result = cmp === "tie" ? (r.c === 0 ? "Θ(log n)" : `Θ(${fPow(r.c)} log n)`) : cmp === "leaves" ? `Θ(${nPow(e)})` : `Θ(${fPow(r.c)})`;

    const rows = levels
      .map((l) => {
        const y = 30 + l.i * 34;
        const w = Math.max(2, (l.work / max) * 360);
        const hot = cmp === "tie" || (cmp === "leaves" && l.i === 4) || (cmp === "root" && l.i === 0);
        return `${tx(20, y + 15, `L${l.i}: ${l.nodes} × f(${l.size})`, { fs: 11 })}
          ${rc(200, y, w.toFixed(1), 22, hot ? "var(--rubric-soft)" : "var(--bone-recessed)", hot ? "var(--rubric)" : "var(--ink-2)")}
          ${tx(200 + w + 8, y + 15, `= ${fmtInt(l.work)}`, { fs: 11, w: 600, c: hot ? "var(--rubric)" : "var(--ink-2)" })}`;
      })
      .join("");

    const svg = `<svg viewBox="0 0 640 206" role="img" aria-label="Work per recursion-tree level for n = 16">
      ${tx(20, 16, `n = ${MT_N} · level i has a^i nodes of size n/2^i`, { fs: 10, c: "var(--slate)" })}
      ${rows}
    </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.02B</span>
            <h4 class="lab-title">Master Theorem: Where the Work Sits</h4>
          </div>
          ${detent("id", RECS.map((x) => [x.id, x.lbl]), state.id)}
        </div>
        <div class="lab-body">
          <div class="formula-banner"><span>T(n) = ${esc(r.rec)} · a = ${r.a}, b = 2</span><span class="formula-result">${result}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Leaf work n^(log_b a)", nPow(e)],
            ["Combine work f(n)", fPow(r.c)],
            ["Level ratio a / b^c", (r.a / Math.pow(2, r.c)).toFixed(2)],
            ["Case", winner, cmp === "tie" ? "is-ok" : "is-warn"],
          ])}
          <div class="plate-note">Each level multiplies its work by <code>a / b^c</code>. Above 1 the bottom level dominates, at exactly 1 all <code>log n</code> levels tie, and below 1 the root's <code>f(n)</code> dominates.</div>
        </div>
        ${predictBar(
          state.pred,
          "Strassen: <code>T(n) = 7T(n/2) + n²</code>. Which case applies?",
          [["leaves", "Leaves win"], ["tie", "Tie"], ["root", "Root wins"]],
          "leaves",
          "<code>log₂ 7 ≈ 2.807 &gt; 2</code>, so the <code>7^k</code> leaves outweigh the <code>n²</code> root: <code>Θ(n^2.807)</code>."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.id = "st";
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.03A — Doubling array: actual cost, bank of credits, potential
   ========================================================================= */
const PUSHES = (() => {
  const out = [];
  let cap = 1;
  let size = 0;
  let total = 0;
  for (let i = 1; i <= 17; ++i) {
    let copies = 0;
    const capBefore = cap;
    if (size === cap) {
      copies = size;
      cap *= 2;
    }
    size += 1;
    const cost = copies + 1;
    total += cost;
    out.push({ i, capBefore, cap, size, copies, cost, total, bank: 3 * i - total, phi: 2 * size - cap });
  }
  return out;
})();

registerWidget("dsa-01-03-doubling", (root) => {
  const state = { step: 0, pred: null };

  function render() {
    const p = PUSHES[state.step];
    const prevBank = state.step > 0 ? PUSHES[state.step - 1].bank : 0;

    const cw = Math.min(56, 608 / p.cap);
    const slots = Array.from({ length: p.cap }, (_, k) => {
      const x = 16 + k * cw;
      const filled = k < p.size;
      const isNew = k === p.size - 1;
      const copied = p.copies > 0 && k < p.copies;
      const fill = isNew ? "var(--rubric-soft)" : copied ? "var(--warn-soft)" : filled ? "var(--bone-recessed)" : "var(--bone-elevated)";
      const stroke = isNew ? "var(--rubric)" : copied ? "var(--warn)" : "var(--rule-strong)";
      const lbl = cw >= 30 && filled ? tx(x + cw / 2, 61, String(k + 1), { a: "middle", fs: 10.5, c: "var(--ink-2)" }) : "";
      return `${rc(x.toFixed(1), 40, (cw - 2).toFixed(1), 34, fill, stroke)}${lbl}`;
    }).join("");

    const bw = 608 / 17;
    const BASE = 214;
    const bars = PUSHES.map((q, k) => {
      const h = (q.cost / 17) * 96;
      const x = 16 + k * bw;
      const done = k <= state.step;
      const cur = k === state.step;
      return `${rc((x + 3).toFixed(1), (BASE - h).toFixed(1), (bw - 6).toFixed(1), h.toFixed(1), cur ? "var(--rubric-soft)" : done ? "var(--bone-recessed)" : "var(--bone)", cur ? "var(--rubric)" : done ? "var(--ink-2)" : "var(--rule)")}
        ${done && q.cost > 1 ? tx(x + bw / 2, BASE - h - 5, String(q.cost), { a: "middle", fs: 10, c: cur ? "var(--rubric)" : "var(--ink-2)" }) : ""}
        ${tx(x + bw / 2, BASE + 14, String(q.i), { a: "middle", fs: 9.5, c: "var(--slate)" })}`;
    }).join("");
    const y3 = BASE - (3 / 17) * 96;

    const svg = `<svg viewBox="0 0 640 236" role="img" aria-label="Array slots and the actual cost of each push">
      ${tx(16, 30, `capacity ${p.cap} · size ${p.size}`, { fs: 10.5, w: 600, c: "var(--slate)" })}
      ${slots}
      ${tx(16, 96, "actual cost per push (writes + copies)", { fs: 10.5, w: 600, c: "var(--slate)" })}
      ${tx(624, 96, "dashed line: 3 credits charged", { a: "end", fs: 10, c: "var(--ok)" })}
      <line x1="16" y1="${y3.toFixed(1)}" x2="624" y2="${y3.toFixed(1)}" stroke="var(--ok)" stroke-dasharray="4 3"/>
      ${bars}
    </svg>`;

    const note =
      p.copies > 0
        ? `Push #${p.i} finds size ${p.capBefore} = capacity ${p.capBefore}: allocate ${p.cap}, copy ${p.copies}, write 1. Cost ${p.cost} is paid from the bank, which drops from ${prevBank} to ${p.bank}.`
        : `Push #${p.i} writes one slot for cost 1 and banks the other 2 of its 3 credits.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.03A</span>
            <h4 class="lab-title">Doubling Array: 3 Credits per Push</h4>
          </div>
          ${navGroup(state.step, PUSHES.length - 1)}
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Push #${p.i}</span>
            <span>${p.copies > 0 ? `grow ${p.capBefore} → ${p.cap} (copy ${p.copies}) + write` : `write at slot ${p.size - 1}`}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Actual cost", String(p.cost), p.copies > 0 ? "is-warn" : ""],
            ["Total so far", String(p.total)],
            ["Charged 3 × pushes", String(3 * p.i)],
            ["Bank (never < 0)", String(p.bank), "is-ok"],
            ["Φ = 2·size − cap", String(p.phi)],
          ])}
          <div class="plate-note ${p.copies > 0 ? "is-warn" : ""}">${note}</div>
        </div>
        ${predictBar(
          state.pred,
          "Push #17 hits a full capacity-16 array. What is its actual cost?",
          [["1", "1"], ["3", "3"], ["17", "17"]],
          "17",
          "It copies 16 elements and writes 1. Credits banked since the last doubling pay for the copies, so the amortized cost stays 3."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => PUSHES.length - 1),
      pred: (v) => {
        state.pred = String(v);
        state.step = 16;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.03B — Birthday bound for 32-bit and 64-bit hashes
   ========================================================================= */
const BDAY_N = [
  [1e4, "10,000"],
  [7.7e4, "77,000"],
  [1e5, "100,000"],
  [1e6, "1,000,000"],
  [5.1e9, "5.1 billion"],
];

const fmtX = (x) => (x < 0.001 || x >= 1000 ? x.toExponential(2) : x.toFixed(3));

function fmtProb(p) {
  if (p > 0.999) return "> 99.9%";
  if (p >= 0.001) return `${(p * 100).toFixed(1)}%`;
  return p.toExponential(1);
}

registerWidget("dsa-01-03-birthday", (root) => {
  const state = { bits: 32, n: 1e5, pred: null };

  function render() {
    const N = Math.pow(2, state.bits);
    const n = state.n;
    const x = (n * n) / (2 * N);
    const P = -Math.expm1(-x);
    const half = 1.18 * Math.sqrt(N);

    const X0 = 60;
    const W = 560;
    const lgMin = 3;
    const lgMax = 11;
    const px = (lg) => X0 + ((lg - lgMin) / (lgMax - lgMin)) * W;
    const py = (p) => 190 - p * 160;
    const pts = [];
    for (let k = 0; k <= 96; ++k) {
      const lg = lgMin + ((lgMax - lgMin) * k) / 96;
      const nn = Math.pow(10, lg);
      pts.push(`${px(lg).toFixed(1)},${py(-Math.expm1(-(nn * nn) / (2 * N))).toFixed(1)}`);
    }
    const mx = px(Math.log10(n));
    const my = py(P);
    const hx = px(Math.log10(half));
    const ticks = [3, 5, 7, 9, 11]
      .map((d) => `<line x1="${px(d)}" y1="190" x2="${px(d)}" y2="195" stroke="var(--rule-strong)"/>${tx(px(d), 208, `1e${d}`, { a: "middle", fs: 9.5, c: "var(--slate)" })}`)
      .join("");

    const svg = `<svg viewBox="0 0 660 220" role="img" aria-label="Collision probability versus number of items">
      <line x1="${X0}" y1="190" x2="${X0 + W}" y2="190" stroke="var(--rule-strong)"/>
      <line x1="${X0}" y1="30" x2="${X0}" y2="190" stroke="var(--rule-strong)"/>
      ${tx(X0 - 6, 34, "100%", { a: "end", fs: 9.5, c: "var(--slate)" })}
      ${tx(X0 - 6, 114, "50%", { a: "end", fs: 9.5, c: "var(--slate)" })}
      ${tx(X0 - 6, 193, "0%", { a: "end", fs: 9.5, c: "var(--slate)" })}
      <line x1="${X0}" y1="110" x2="${X0 + W}" y2="110" stroke="var(--rule)" stroke-dasharray="3 3"/>
      <line x1="${hx.toFixed(1)}" y1="30" x2="${hx.toFixed(1)}" y2="190" stroke="var(--warn)" stroke-dasharray="4 3"/>
      ${tx(hx + 6, 24, "1.18√N", { fs: 10, c: "var(--warn)", w: 600 })}
      <polyline points="${pts.join(" ")}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>
      <rect x="${(mx - 5).toFixed(1)}" y="${(my - 5).toFixed(1)}" width="10" height="10" fill="var(--rubric)" stroke="var(--rubric)"/>
      ${ticks}
    </svg>`;

    const nLbl = BDAY_N.find((b) => b[0] === n)[1];
    const bad = P >= 0.5;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.03B</span>
            <h4 class="lab-title">Birthday Bound: When Random IDs Collide</h4>
          </div>
          ${detent("bits", [[32, "32-bit hash"], [64, "64-bit hash"]], state.bits)}
        </div>
        <div class="lab-subbar">${detent("n", BDAY_N.map(([v, l]) => [v, `n = ${l}`]), n)}</div>
        <div class="lab-body">
          <div class="formula-banner"><span>n²/(2N) = ${esc(fmtX(x))} → P ≈ 1 − e^(−x)</span><span class="formula-result">${esc(fmtProb(P))}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Pairs n(n − 1)/2", fmtOps(Math.log10((n * (n - 1)) / 2))],
            ["√N", fmtOps(Math.log10(Math.sqrt(N)))],
            ["50% point 1.18√N", fmtOps(Math.log10(half))],
            ["P(collision)", fmtProb(P), bad ? "is-bad" : "is-ok"],
          ])}
          <div class="plate-note ${bad ? "is-bad" : "is-ok"}">${nLbl} items form about ${esc(fmtOps(Math.log10((n * n) / 2)))} pairs, and each pair collides with chance <code>1/N</code>. ${
            bad ? "That is past the 50% point, so a collision is more likely than not." : "That is below the 50% point for this key space."
          }</div>
        </div>
        ${predictBar(
          state.pred,
          "Deduplicate <code>100,000</code> events with a 32-bit hash. Chance of at least one collision?",
          [["a", "~0.001%"], ["b", "~2%"], ["c", "~69%"]],
          "c",
          "<code>10^10 / (2 · 2^32) ≈ 1.16</code>, and <code>1 − e^(−1.16) ≈ 69%</code>. Pairs grow as <code>n²</code>, not <code>n</code>."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.bits = 32;
        state.n = 1e5;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.03C — Little's Law and the M/M/1 utilization knee
   ========================================================================= */
const RHOS = [0.5, 0.7, 0.8, 0.9, 0.95, 0.99];
const LITTLE = {
  normal: { lbl: "Normal", W: 0.025, Wl: "25 ms" },
  slow: { lbl: "Slow DB", W: 0.25, Wl: "250 ms" },
};

registerWidget("dsa-01-03-knee", (root) => {
  const state = { mode: "knee", rho: 0.8, db: "normal", pred: null };

  function kneeSvg() {
    const X0 = 60;
    const W = 560;
    const YMAX = 25;
    const px = (r) => X0 + r * W;
    const py = (v) => 200 - (Math.min(v, YMAX) / YMAX) * 170;
    const pts = [];
    for (let k = 0; k <= 96; ++k) {
      const r = k / 100;
      pts.push(`${px(r).toFixed(1)},${py(1 / (1 - r)).toFixed(1)}`);
    }
    const marks = RHOS.map((r) => {
      const v = 1 / (1 - r);
      const sel = r === state.rho;
      const y = py(v);
      return `<rect x="${(px(r) - 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" width="8" height="8" fill="${sel ? "var(--rubric)" : "var(--bone-elevated)"}" stroke="${sel ? "var(--rubric)" : "var(--ink)"}"/>
        ${sel ? tx(px(r) - 8, v > YMAX ? 26 : y - 10, `${Math.round(v)}S${v > YMAX ? " ↑" : ""}`, { a: "end", fs: 11, w: 600, c: "var(--rubric)" }) : ""}`;
    }).join("");
    const yt = [0, 5, 10, 20]
      .map((v) => `${tx(X0 - 6, py(v) + 3, `${v}S`, { a: "end", fs: 9.5, c: "var(--slate)" })}<line x1="${X0}" y1="${py(v)}" x2="${X0 + W}" y2="${py(v)}" stroke="var(--rule)" stroke-dasharray="2 4"/>`)
      .join("");
    const xt = [0, 0.5, 0.8, 1]
      .map((r) => tx(px(r), 216, `${Math.round(r * 100)}%`, { a: "middle", fs: 9.5, c: "var(--slate)" }))
      .join("");
    return `<svg viewBox="0 0 660 224" role="img" aria-label="Mean time in system versus utilization">
      <line x1="${X0}" y1="200" x2="${X0 + W}" y2="200" stroke="var(--rule-strong)"/>
      <line x1="${X0}" y1="30" x2="${X0}" y2="200" stroke="var(--rule-strong)"/>
      ${yt}${xt}
      <polyline points="${pts.join(" ")}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>
      ${marks}
    </svg>`;
  }

  function littleSvg() {
    const d = LITTLE[state.db];
    const L = 8000 * d.W;
    const X0 = 40;
    const W = 580;
    const sx = (v) => X0 + (v / 2000) * W;
    const over = L > 500;
    return `<svg viewBox="0 0 660 170" role="img" aria-label="In-flight requests against a 500-thread pool">
      ${tx(X0, 30, "in-flight requests L = λW", { fs: 10.5, w: 600, c: "var(--slate)" })}
      ${rc(X0, 44, (sx(L) - X0).toFixed(1), 30, over ? "var(--rubric-soft)" : "var(--ok-soft)", over ? "var(--rubric)" : "var(--ok)")}
      ${tx(sx(L) + 8 > 560 ? sx(L) - 8 : sx(L) + 8, 64, `L = ${fmtInt(L)}`, { a: sx(L) + 8 > 560 ? "end" : "start", fs: 11.5, w: 600, c: over ? "var(--rubric)" : "var(--ok)" })}
      ${tx(X0, 104, "500-thread worker pool", { fs: 10.5, w: 600, c: "var(--slate)" })}
      ${rc(X0, 114, (sx(500) - X0).toFixed(1), 30, "var(--bone-recessed)", "var(--ink)")}
      ${tx(sx(500) + 8, 134, "500 threads", { fs: 11, c: "var(--ink-2)" })}
      ${[0, 500, 1000, 1500, 2000].map((v) => tx(sx(v), 162, fmtInt(v), { a: "middle", fs: 9.5, c: "var(--slate)" })).join("")}
    </svg>`;
  }

  function render() {
    const knee = state.mode === "knee";
    let body;
    if (knee) {
      const v = 1 / (1 - state.rho);
      body = `<div class="svg-stage">${kneeSvg()}</div>
        ${readouts([
          ["Utilization", `${Math.round(state.rho * 100)}%`],
          ["Idle fraction", (1 - state.rho).toFixed(2)],
          ["Mean time in system", `${Math.round(v)}S`, state.rho >= 0.9 ? "is-bad" : state.rho >= 0.8 ? "is-warn" : "is-ok"],
          ["p99 ≈ 4.6 × mean", `${(4.6 * v).toFixed(0)}S`],
        ])}
        <div class="plate-note ${state.rho >= 0.9 ? "is-bad" : ""}">The idle fraction <code>1 − ρ</code> is the denominator, so each halving of idle time doubles the mean. ${
          state.rho >= 0.9 ? "This server has no headroom left for a burst or a lost host." : "Capacity plans target 50–70% to stay left of the knee."
        }</div>`;
    } else {
      const d = LITTLE[state.db];
      const L = 8000 * d.W;
      body = `<div class="svg-stage">${littleSvg()}</div>
        ${readouts([
          ["Arrival rate", "8,000 req/s"],
          ["Latency W", d.Wl],
          ["In flight (L)", fmtInt(L), L > 500 ? "is-bad" : "is-ok"],
          ["Pool demand", `${Math.round((L / 500) * 100)}% of 500`, L > 500 ? "is-bad" : "is-ok"],
        ])}
        <div class="plate-note ${L > 500 ? "is-bad" : "is-ok"}">${
          L > 500
            ? "The arrival rate did not change, but each request now holds a thread 10× longer. Demand is 2,000 threads; 1,500 requests queue and time out."
            : "200 requests are in flight on average, so the pool is 40% busy."
        }</div>`;
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.03C</span>
            <h4 class="lab-title">Little's Law and the Utilization Knee</h4>
          </div>
          ${detent("mode", [["knee", "M/M/1 knee"], ["little", "Little's Law"]], state.mode)}
        </div>
        <div class="lab-subbar">${
          knee
            ? detent("rho", RHOS.map((r) => [r, `ρ = ${Math.round(r * 100)}%`]), state.rho)
            : detent("db", Object.entries(LITTLE).map(([k, v]) => [k, v.lbl]), state.db)
        }</div>
        <div class="lab-body">${body}</div>
        ${predictBar(
          state.pred,
          "An M/M/1 server goes from 80% to 90% utilization. Mean time in system goes from <code>5S</code> to?",
          [["a", "5.6S"], ["b", "10S"], ["c", "50S"]],
          "b",
          "<code>1 − ρ</code> halves from 0.20 to 0.10, so <code>S / (1 − ρ)</code> doubles from <code>5S</code> to <code>10S</code>."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.mode = "knee";
        state.rho = 0.9;
      },
    });
  }

  render();
});

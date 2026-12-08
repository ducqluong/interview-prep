import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 03, Module 02 plates */

function predictBar(prompt, options, picked, correct, why) {
  const ok = picked === correct;
  return `
    <div class="predict-bar">
      <div class="predict-row">
        <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
        <div class="detent-group">
          ${options
            .map(
              (o) =>
                `<button type="button" data-pred="${o.id}" class="${
                  picked === o.id ? (o.id === correct ? "is-active" : "is-rubric") : ""
                }">${o.label}</button>`
            )
            .join("")}
        </div>
      </div>
      ${
        picked
          ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${why}</div>`
          : ""
      }
    </div>`;
}

function bindPredict(root, state, render, after) {
  root.querySelectorAll("[data-pred]").forEach((b) =>
    b.addEventListener("click", () => {
      state.predicted = b.dataset.pred;
      if (after) after();
      render();
    })
  );
}

function fmt(x, digits = 3) {
  if (x >= 100) return Math.round(x).toLocaleString("en-US");
  return Number(x.toPrecision(digits)).toString();
}

/* =========================================================================
   Plate 03.04A — Sorted vs. unsorted: the branch predictor's view
   ========================================================================= */
const BR_UNSORTED = [37, 201, 140, 175, 12, 99, 230, 64, 5, 188, 151, 90, 247, 120, 18, 133];
const BR_SORTED = BR_UNSORTED.slice().sort((a, b) => a - b);
const BR_MODES = [
  { id: "unsorted", label: "unsorted" },
  { id: "sorted", label: "sorted" },
  { id: "branchless", label: "branchless (cmov)" },
];

function branchTrace(data, branchless) {
  let last = false;
  return data.map((v) => {
    const taken = v >= 128;
    if (branchless) return { v, taken, pred: null, miss: false };
    const pred = last;
    last = taken;
    return { v, taken, pred, miss: pred !== taken };
  });
}

registerWidget("arch-02-01-branch", (root) => {
  const state = { mode: "unsorted", step: 0, predicted: null };

  function render() {
    const branchless = state.mode === "branchless";
    const data = state.mode === "sorted" ? BR_SORTED : BR_UNSORTED;
    const trace = branchTrace(data, branchless);
    const done = trace.slice(0, state.step);
    const misses = done.filter((t) => t.miss).length;
    const totalMisses = trace.filter((t) => t.miss).length;
    const sum = done.reduce((a, t) => a + (t.taken ? t.v : 0), 0);

    const cols = trace
      .map((t, i) => {
        const x = 100 + i * 38;
        const shown = i < state.step;
        const cur = i === state.step - 1;
        const tf = t.taken ? "T" : "F";
        let predText = "·";
        let resText = "·";
        let resColor = "var(--slate)";
        if (shown) {
          if (branchless) {
            predText = t.taken ? "+a" : "+0";
            resText = "✓";
            resColor = "var(--ok)";
          } else {
            predText = t.pred ? "T" : "F";
            resText = t.miss ? "flush" : "✓";
            resColor = t.miss ? "var(--rubric)" : "var(--ok)";
          }
        }
        return `
          <text x="${x + 17}" y="20" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${i}</text>
          <rect x="${x}" y="28" width="34" height="26" fill="${cur ? "var(--rubric-soft)" : shown ? "var(--bone-elevated)" : "var(--bone)"}" stroke="${cur ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="${cur ? 1.4 : 0.8}"/>
          <text x="${x + 17}" y="45" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">${t.v}</text>
          <text x="${x + 17}" y="78" text-anchor="middle" font-family="var(--font-mono)" font-size="11" fill="${shown ? "var(--ink)" : "var(--slate)"}">${shown ? tf : "·"}</text>
          <text x="${x + 17}" y="104" text-anchor="middle" font-family="var(--font-mono)" font-size="11" fill="${shown ? "var(--ink-2)" : "var(--slate)"}">${predText}</text>
          <rect x="${x}" y="114" width="34" height="22" fill="${shown && t.miss ? "var(--rubric-soft)" : "none"}" stroke="none"/>
          <text x="${x + 17}" y="129" text-anchor="middle" font-family="var(--font-mono)" font-size="${resText === "flush" ? 9.5 : 11}" font-weight="600" fill="${resColor}">${resText}</text>`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 720 146" role="img" aria-label="Branch outcomes, predictions and pipeline flushes for 16 elements">
        <text x="16" y="45" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">a[i]</text>
        <text x="16" y="78" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">&gt;= 128</text>
        <text x="16" y="104" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">${branchless ? "select" : "guess"}</text>
        <text x="16" y="129" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">pipeline</text>
        ${cols}
      </svg>`;

    const code = branchless ? "sum += (a[i] >= 128) ? a[i] : 0;  // cmov, no branch" : "if (a[i] >= 128) sum += a[i];";

    let note;
    let noteCls = "";
    if (branchless) {
      note = "No branch, so nothing to mispredict: the core computes <code>a[i]</code> and <code>0</code> and a conditional move picks one. Constant time on random data, but it gives up the free fast path that predictable data gets.";
      noteCls = "is-ok";
    } else if (state.mode === "sorted") {
      note = `Sorted, the outcome flips once (F×8 then T×8). A predictor that repeats the last outcome misses only at the flip: ${totalMisses} of 16.`;
      noteCls = "is-ok";
    } else {
      note = `Random outcomes give history nothing to learn. Even the simplest predictor, which repeats the last outcome, misses ${totalMisses} of 16 here, and each miss flushes 15–20 cycles of speculative work.`;
      noteCls = "is-bad";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.04A</span>
            <h4 class="lab-title">Sorted vs. Unsorted: The Predictor's View</h4>
          </div>
          <div class="detent-group">
            ${BR_MODES.map(
              (m) => `<button type="button" data-brm="${m.id}" class="${state.mode === m.id ? "is-active" : ""}">${m.label}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-brs="prev" ${state.step === 0 ? "disabled" : ""}>Prev</button>
            <button type="button" data-brs="next" ${state.step === 16 ? "disabled" : ""}>Next</button>
            <button type="button" data-brs="all">Run all 16</button>
            <button type="button" data-brs="reset">Reset</button>
          </div>
          <span class="lab-toggle">iteration ${state.step} / 16</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Loop body</span><span>${esc(code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Mispredicts so far</div><div class="readout-v ${misses > 2 ? "is-bad" : "is-ok"}">${branchless ? "— (no branch)" : misses}</div></div>
            <div class="readout-cell"><div class="readout-k">Cycles flushed</div><div class="readout-v">${branchless ? "0" : misses ? `${misses * 15}–${misses * 20}` : "0"}</div></div>
            <div class="readout-cell"><div class="readout-k">sum</div><div class="readout-v">${sum}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "On 100,000 random values in <code>[0, 255]</code>, roughly what fraction of <code>a[i] &gt;= 128</code> branches mispredict?",
          [
            { id: "0", label: "≈ 0%" },
            { id: "50", label: "≈ 50%" },
            { id: "100", label: "≈ 100%" },
          ],
          state.predicted,
          "50",
          "Each outcome is a fair coin flip, so no history beats guessing. Half the iterations pay a 15–20 cycle flush, which is why the sorted run is 3–5× faster."
        )}
      </div>`;

    root.querySelectorAll("[data-brm]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.brm;
        render();
      })
    );
    root.querySelectorAll("[data-brs]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.brs;
        if (a === "prev") state.step = Math.max(0, state.step - 1);
        else if (a === "next") state.step = Math.min(16, state.step + 1);
        else if (a === "all") state.step = 16;
        else state.step = 0;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.mode = "unsorted";
      state.step = 16;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.04B — SIMD lanes and what blocks auto-vectorization
   ========================================================================= */
const SIMD_ISAS = [
  { id: "scalar", label: "scalar", bits: 0 },
  { id: "neon", label: "NEON 128", bits: 128 },
  { id: "avx2", label: "AVX2 256", bits: 256 },
  { id: "avx512", label: "AVX-512 512", bits: 512 },
];
const SIMD_TYPES = [
  { id: "f32", label: "float (32-bit)", bits: 32 },
  { id: "u8", label: "uint8_t (8-bit)", bits: 8 },
];
const SIMD_OPS = {
  f32: { neon: "fadd.4s", avx2: "vaddps ymm", avx512: "vaddps zmm" },
  u8: { neon: "add.16b", avx2: "vpaddb ymm", avx512: "vpaddb zmm" },
};
const SIMD_BLOCKERS = [
  { id: "exit", label: "early exit: if (b[i] &lt; 0) break;", why: "an early exit means lanes cannot all run the same instruction" },
  { id: "call", label: "opaque call: f(b[i]) in another TU", why: "the compiler cannot inline <code>f</code> or prove it has no side effects" },
  { id: "alias", label: "a[i] = b[i - 1] + 1, a and b may overlap", why: "if <code>a</code> and <code>b</code> overlap, one iteration's store feeds the next iteration's load" },
];

registerWidget("arch-02-01-simd", (root) => {
  const state = { isa: "avx2", type: "f32", block: { exit: false, call: false, alias: false }, predicted: null };

  function render() {
    const isa = SIMD_ISAS.find((x) => x.id === state.isa);
    const t = SIMD_TYPES.find((x) => x.id === state.type);
    const active = SIMD_BLOCKERS.filter((b) => state.block[b.id]);
    const blocked = active.length > 0;
    const vector = isa.bits > 0 && !blocked;
    const lanes = vector ? isa.bits / t.bits : 1;
    const N = 1024;
    const pxPerBit = 1.25;
    const laneW = t.bits * pxPerBit;
    const regW = isa.bits ? isa.bits * pxPerBit : laneW;

    const rowsDef = [
      { y: 34, name: "b[i..]" },
      { y: 78, name: "+ 1.0" },
      { y: 122, name: "a[i..]" },
    ];
    const rows = rowsDef
      .map((r) => {
        const laneRects = Array.from({ length: lanes }, (_, k) => {
          const x = 90 + k * laneW;
          const lbl = laneW >= 30 ? `<text x="${x + laneW / 2}" y="${r.y + 18}" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--ink)">${k}</text>` : "";
          return `<rect x="${x}" y="${r.y}" width="${laneW}" height="28" fill="${vector ? "var(--ok-soft)" : "var(--warn-soft)"}" stroke="${vector ? "var(--ok)" : "var(--warn)"}" stroke-width="0.8"/>${lbl}`;
        }).join("");
        return `
          <text x="16" y="${r.y + 18}" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">${r.name}</text>
          <rect x="90" y="${r.y}" width="${regW}" height="28" fill="none" stroke="var(--rule-strong)" stroke-width="1" stroke-dasharray="${vector ? "0" : "4 3"}"/>
          ${laneRects}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 740 166" role="img" aria-label="Register lanes processed by one instruction">
        <text x="90" y="22" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">${isa.bits ? `${isa.bits}-bit register` : "one scalar register"} · ${vector ? lanes : 1} lane${lanes > 1 ? "s" : ""} per instruction</text>
        ${rows}
      </svg>`;

    const opName = !isa.bits ? "scalar add" : blocked ? "scalar fallback" : SIMD_OPS[t.id][isa.id];

    let note;
    let noteCls = "";
    if (blocked) {
      note = `No vector code: ${active.map((b) => b.why).join("; ")}. The loop runs one element per instruction${
        active.some((b) => b.id === "alias") ? " unless <code>__restrict</code> or distinct arrays prove independence" : ""
      }.`;
      noteCls = "is-bad";
    } else if (isa.bits) {
      note = `At <code>-O2</code>/<code>-O3</code> the compiler packs ${lanes} ${t.id === "f32" ? "floats" : "bytes"} per register: ${N / lanes} instructions replace ${N}. Check Compiler Explorer for <code>${esc(opName)}</code>.`;
      noteCls = "is-ok";
    } else {
      note = "Scalar code handles one element per instruction: the baseline every vector width is measured against.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.04B</span>
            <h4 class="lab-title">SIMD Lanes and Vectorization Blockers</h4>
          </div>
          <div class="detent-group">
            ${SIMD_ISAS.map(
              (x) => `<button type="button" data-isa="${x.id}" class="${state.isa === x.id ? "is-active" : ""}">${x.label}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${SIMD_TYPES.map(
              (x) => `<button type="button" data-sty="${x.id}" class="${state.type === x.id ? "is-active" : ""}">${x.label}</button>`
            ).join("")}
          </div>
          <div class="lab-controls">
            ${SIMD_BLOCKERS.map(
              (b) => `<label class="lab-toggle"><input type="checkbox" data-blk="${b.id}" ${state.block[b.id] ? "checked" : ""}>${b.label}</label>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Loop</span><span>for (i = 0; i &lt; 1024; ++i) a[i] = b[i] + 1;</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Elements per instruction</div><div class="readout-v">${lanes}</div></div>
            <div class="readout-cell"><div class="readout-k">Adds for N = 1,024</div><div class="readout-v">${(N / lanes).toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Emitted</div><div class="readout-v ${blocked ? "is-bad" : vector ? "is-ok" : ""}">${esc(opName)}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "<code>float* a, float* b; a[i] = b[i - 1] + 1;</code> What stops the compiler from loading 8 elements of <code>b</code> at once?",
          [
            { id: "alias", label: "a and b may overlap" },
            { id: "const", label: "the + 1 constant" },
            { id: "float", label: "float rounding" },
          ],
          state.predicted,
          "alias",
          "If <code>a</code> starts one element after <code>b</code>, each store is the next iteration's load, so 8 loads cannot run ahead of 8 stores. <code>__restrict</code> promises no overlap."
        )}
      </div>`;

    root.querySelectorAll("[data-isa]").forEach((b) =>
      b.addEventListener("click", () => {
        state.isa = b.dataset.isa;
        render();
      })
    );
    root.querySelectorAll("[data-sty]").forEach((b) =>
      b.addEventListener("click", () => {
        state.type = b.dataset.sty;
        render();
      })
    );
    root.querySelectorAll("[data-blk]").forEach((el) =>
      el.addEventListener("change", (e) => {
        state.block[el.dataset.blk] = e.target.checked;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.isa = "avx2";
      state.type = "f32";
      state.block = { exit: false, call: false, alias: true };
    });
  }

  render();
});

/* =========================================================================
   Plate 03.05A — Row vs. column walk through a 32 KB, 8-way L1
   ========================================================================= */
const SET_MODES = [
  { id: "row", label: "row-major m[0][j]", stride: 4, desc: "m[0][j], j = 0, 1, 2, …" },
  { id: "col", label: "column-major m[i][0]", stride: 16384, desc: "m[i][0], i = 0, 1, 2, … (stride 16,384 B)" },
  { id: "pad", label: "padded rows (4096 + 16)", stride: 16448, desc: "m[i][0] with 4,112-int rows (stride 16,448 B)" },
];
const SET_MAX = 24;

function simulateSets(stride, n) {
  const sets = Array.from({ length: 64 }, () => []);
  let misses = 0;
  let evictions = 0;
  let last = null;
  for (let k = 0; k < n; k++) {
    const addr = k * stride;
    const line = Math.floor(addr / 64);
    const set = line % 64;
    const tag = Math.floor(line / 64);
    const ways = sets[set];
    const idx = ways.indexOf(tag);
    let hit = idx >= 0;
    if (hit) {
      ways.splice(idx, 1);
    } else {
      misses++;
      if (ways.length === 8) {
        ways.shift();
        evictions++;
      }
    }
    ways.push(tag);
    last = { k, addr, set, tag, off: addr % 64, hit };
  }
  return { sets, misses, evictions, last };
}

registerWidget("arch-02-02-sets", (root) => {
  const state = { mode: "col", n: 0, predicted: null };

  function render() {
    const M = SET_MODES.find((m) => m.id === state.mode);
    const sim = simulateSets(M.stride, state.n);
    const used = sim.sets.filter((w) => w.length).length;
    const cw = 9;
    const x0 = 60;
    const y0 = 40;

    const cells = [];
    for (let s = 0; s < 64; s++) {
      for (let w = 0; w < 8; w++) {
        const tag = sim.sets[s][w];
        const filled = tag !== undefined;
        const isLast = filled && sim.last && sim.last.set === s && sim.last.tag === tag;
        cells.push(
          `<rect x="${x0 + s * cw}" y="${y0 + (7 - w) * 14}" width="${cw}" height="14" fill="${
            isLast ? "var(--rubric)" : filled ? "var(--ok-soft)" : "var(--bone-elevated)"
          }" stroke="var(--rule)" stroke-width="0.5"/>`
        );
      }
    }
    const ticks = [0, 16, 32, 48, 63]
      .map(
        (s) => `<text x="${x0 + s * cw + cw / 2}" y="${y0 + 8 * 14 + 14}" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${s}</text>`
      )
      .join("");

    const svg = `
      <svg viewBox="0 0 680 190" role="img" aria-label="64 sets by 8 ways of a 32 KB L1 cache">
        <text x="${x0}" y="26" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">L1: 64 sets × 8 ways × 64-byte lines = 32 KB</text>
        <text x="16" y="${y0 + 8}" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">way 7</text>
        <text x="16" y="${y0 + 8 * 14 - 3}" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">way 0</text>
        ${cells.join("")}
        <rect x="${x0}" y="${y0}" width="${64 * cw}" height="${8 * 14}" fill="none" stroke="var(--rule-strong)" stroke-width="1"/>
        ${ticks}
        <text x="${x0 + 32 * cw}" y="${y0 + 8 * 14 + 30}" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">set index</text>
      </svg>`;

    const L = sim.last;
    const banner = L
      ? `<span>access ${L.k}: address 0x${L.addr.toString(16)} → tag ${L.tag} · set ${L.set} · offset ${L.off}</span><span class="formula-result">${L.hit ? "hit" : "miss"}</span>`
      : `<span>address = tag | set (6 bits) | offset (6 bits)</span><span class="formula-result">no accesses yet</span>`;

    let note;
    let noteCls = "";
    if (state.mode === "row") {
      note = "16 consecutive ints share one 64-byte line, so only every 16th access misses, and the next line maps to the next set.";
      noteCls = "is-ok";
    } else if (state.mode === "col") {
      note = "Every address is a multiple of 16,384 = 4 × 4,096, so the set bits are always 0. All lines fight over Set 0's 8 ways while 63 sets sit empty: from the 9th access on, each miss evicts a live line.";
      noteCls = sim.evictions ? "is-bad" : "is-warn";
    } else {
      note = "A 16,448-byte stride is 257 lines, so each row lands one set further along. Accesses still miss the first time, but they no longer evict each other.";
      noteCls = "is-ok";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.05A</span>
            <h4 class="lab-title">Power-of-Two Stride and Set Conflicts</h4>
          </div>
          <div class="detent-group">
            ${SET_MODES.map(
              (m) => `<button type="button" data-sm="${m.id}" class="${state.mode === m.id ? "is-active" : ""}">${esc(m.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-sn="prev" ${state.n === 0 ? "disabled" : ""}>Prev</button>
            <button type="button" data-sn="next" ${state.n === SET_MAX ? "disabled" : ""}>Next</button>
            <button type="button" data-sn="plus8" ${state.n === SET_MAX ? "disabled" : ""}>+8</button>
            <button type="button" data-sn="reset">Reset</button>
          </div>
          <span class="lab-toggle">${state.n} / ${SET_MAX} accesses · ${esc(M.desc)}</span>
        </div>
        <div class="lab-body">
          <div class="formula-banner">${banner}</div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Misses</div><div class="readout-v">${sim.misses}</div></div>
            <div class="readout-cell"><div class="readout-k">Evictions</div><div class="readout-v ${sim.evictions ? "is-bad" : "is-ok"}">${sim.evictions}</div></div>
            <div class="readout-cell"><div class="readout-k">Sets in use</div><div class="readout-v">${used} / 64</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "Column-major walk, stride 16,384 bytes. After 9 accesses, how many of the 64 sets hold data?",
          [
            { id: "1", label: "1" },
            { id: "8", label: "8" },
            { id: "9", label: "9" },
          ],
          state.predicted,
          "1",
          "Set index = (address / 64) mod 64, and every address is a multiple of 4,096, so it is always 0. Set 0 holds 8 lines; the 9th access evicts one."
        )}
      </div>`;

    root.querySelectorAll("[data-sm]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.sm;
        render();
      })
    );
    root.querySelectorAll("[data-sn]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.sn;
        if (a === "prev") state.n = Math.max(0, state.n - 1);
        else if (a === "next") state.n = Math.min(SET_MAX, state.n + 1);
        else if (a === "plus8") state.n = Math.min(SET_MAX, state.n + 8);
        else state.n = 0;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.mode = "col";
      state.n = 9;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.05B — MESI ping-pong: false sharing on packed counters
   ========================================================================= */
const FS_STEPS = [
  { code: "counters[] untouched", writer: null },
  { code: "Core A: counters[0]++", writer: "A" },
  { code: "Core B: counters[1]++", writer: "B" },
  { code: "Core A: counters[0]++", writer: "A" },
  { code: "Core B: counters[1]++", writer: "B" },
];

function fsState(aligned, step) {
  // Returns per-core line states and transfer count after `step`
  if (aligned) {
    return {
      A: [step >= 1 ? "M" : "I"],
      B: [step >= 2 ? "M" : "I"],
      transfers: 0,
      transferNow: null,
    };
  }
  let owner = null;
  let transfers = 0;
  let transferNow = null;
  for (let s = 1; s <= step; s++) {
    const w = FS_STEPS[s].writer;
    transferNow = null;
    if (owner && owner !== w) {
      transfers++;
      transferNow = owner + w;
    }
    owner = w;
  }
  return { A: [owner === "A" ? "M" : "I"], B: [owner === "B" ? "M" : "I"], transfers, transferNow };
}

registerWidget("arch-02-02-falsesharing", (root) => {
  const state = { aligned: false, step: 0, predicted: null };

  function stateBox(x, y, label, st) {
    const m = st === "M";
    return `
      <rect x="${x}" y="${y}" width="150" height="30" fill="${m ? "var(--ok-soft)" : "var(--bone)"}" stroke="${m ? "var(--ok)" : "var(--slate)"}" stroke-width="1" ${m ? "" : 'stroke-dasharray="4 3"'}/>
      <text x="${x + 10}" y="${y + 19}" font-family="var(--font-mono)" font-size="10.5" fill="var(--ink-2)">${label}</text>
      <text x="${x + 140}" y="${y + 20}" text-anchor="end" font-family="var(--font-mono)" font-size="13" font-weight="600" fill="${m ? "var(--ok)" : "var(--slate)"}">${st === "M" ? "M" : "I"}</text>`;
  }

  function render() {
    const s = FS_STEPS[state.step];
    const fs = fsState(state.aligned, state.step);
    const lineA = state.aligned ? "line 0 (c[0])" : "line X (c[0..7])";
    const lineB = state.aligned ? "line 1 (c[1])" : "line X (c[0..7])";

    // Middle: memory layout of the counters
    let middle;
    if (!state.aligned) {
      middle = Array.from({ length: 8 }, (_, k) => {
        const x = 232 + k * 27;
        const hot = k === 0 ? "A" : k === 1 ? "B" : null;
        return `<rect x="${x}" y="70" width="27" height="40" fill="${hot === "A" ? "var(--rubric-soft)" : hot === "B" ? "var(--warn-soft)" : "var(--bone-elevated)"}" stroke="var(--ink-2)" stroke-width="0.8"/>
          <text x="${x + 13.5}" y="94" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--ink)">c${k}</text>`;
      }).join("");
      middle += `<rect x="232" y="70" width="216" height="40" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
        <text x="340" y="62" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">one 64-byte line X</text>`;
    } else {
      middle = [0, 1]
        .map((k) => {
          const y = 56 + k * 56;
          return `<rect x="232" y="${y}" width="27" height="34" fill="${k === 0 ? "var(--rubric-soft)" : "var(--warn-soft)"}" stroke="var(--ink-2)" stroke-width="0.8"/>
            <text x="245.5" y="${y + 21}" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--ink)">c${k}</text>
            <rect x="259" y="${y}" width="189" height="34" fill="var(--bone)" stroke="var(--rule)" stroke-width="0.8" stroke-dasharray="3 2"/>
            <text x="353" y="${y + 21}" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">56 B padding</text>
            <rect x="232" y="${y}" width="216" height="34" fill="none" stroke="var(--ink)" stroke-width="1.2"/>`;
        })
        .join("");
      middle += `<text x="340" y="48" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">two lines, alignas(64)</text>`;
    }

    let arrow = "";
    if (fs.transferNow) {
      const toB = fs.transferNow === "AB";
      arrow = `<path d="${toB ? "M196 170 L484 170" : "M484 170 L196 170"}" fill="none" stroke="var(--rubric)" stroke-width="1.8" marker-end="url(#arch-02-02-falsesharing-arr)"/>
        <text x="340" y="162" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">invalidate + line transfer ${toB ? "A → B" : "B → A"}</text>`;
    }

    const svg = `
      <svg viewBox="0 0 680 190" role="img" aria-label="Two cores and the cache line holding their counters">
        <defs>
          <marker id="arch-02-02-falsesharing-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        <rect x="16" y="40" width="180" height="104" fill="var(--bone-elevated)" stroke="${s.writer === "A" ? "var(--rubric)" : "var(--ink)"}" stroke-width="${s.writer === "A" ? 1.6 : 1}"/>
        <text x="28" y="60" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">Core A · L1</text>
        <text x="28" y="76" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">writes counters[0]</text>
        ${stateBox(31, 98, lineA, fs.A[0])}
        <rect x="484" y="40" width="180" height="104" fill="var(--bone-elevated)" stroke="${s.writer === "B" ? "var(--rubric)" : "var(--ink)"}" stroke-width="${s.writer === "B" ? 1.6 : 1}"/>
        <text x="496" y="60" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">Core B · L1</text>
        <text x="496" y="76" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">writes counters[1]</text>
        ${stateBox(499, 98, lineB, fs.B[0])}
        ${middle}
        ${arrow}
      </svg>`;

    let note;
    let noteCls = "";
    if (state.step === 0) {
      note = state.aligned
        ? "Each counter now owns a separate 64-byte line. The two cores share no line at all."
        : "8 × 8-byte counters fill exactly one 64-byte line. The threads share no data, but they share this line.";
    } else if (state.aligned) {
      note =
        state.step <= 2
          ? `Core ${s.writer} takes its own line in Modified. No other core holds it, so nothing is invalidated.`
          : `Core ${s.writer} still holds its line in Modified: the write hits L1 with zero coherence traffic.`;
      noteCls = "is-ok";
    } else if (fs.transferNow) {
      note = `Core ${s.writer} needs the line in Modified, so hardware invalidates the other core's copy and moves the whole 64 bytes across: a 40–80 ns stall for a write that touches different bytes.`;
      noteCls = "is-bad";
    } else {
      note = "Core A takes line X in Modified.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.05B</span>
            <h4 class="lab-title">MESI Ping-Pong on Packed Counters</h4>
          </div>
          <div class="detent-group">
            ${FS_STEPS.map(
              (_, i) => `<button type="button" data-fss="${i}" class="${state.step === i ? "is-active" : ""}">${i === 0 ? "Start" : "Step " + i}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-fsalign ${state.aligned ? "checked" : ""}>struct alignas(64) AlignedCounter</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${state.step === 0 ? "Start" : "Step " + state.step}</span><span>${esc(s.code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Line transfers</div><div class="readout-v ${fs.transfers ? "is-bad" : "is-ok"}">${fs.transfers}</div></div>
            <div class="readout-cell"><div class="readout-k">Coherence stall</div><div class="readout-v">${fs.transfers ? `${fs.transfers * 40}–${fs.transfers * 80} ns` : "0 ns"}</div></div>
            <div class="readout-cell"><div class="readout-k">sizeof per counter</div><div class="readout-v">${state.aligned ? "64 B" : "8 B"}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "8 threads each increment their own slot of <code>std::atomic&lt;int64_t&gt; counters[8]</code>. Compared with 1 thread doing all the work, throughput is…",
          [
            { id: "8x", label: "~8× higher" },
            { id: "same", label: "about the same" },
            { id: "slower", label: "lower than 1 core" },
          ],
          state.predicted,
          "slower",
          "All 8 counters share one line, so every write invalidates the other cores' copies and the line bounces core to core. The writes serialize and each pays a transfer."
        )}
      </div>`;

    root.querySelectorAll("[data-fss]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.fss);
        render();
      })
    );
    root.querySelector("[data-fsalign]")?.addEventListener("change", (e) => {
      state.aligned = e.target.checked;
      render();
    });
    bindPredict(root, state, render, () => {
      state.aligned = false;
      state.step = 3;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.06A — H100 roofline: where each kernel lands
   ========================================================================= */
const H100 = { peak: 990, bw: 3.35 }; // TFLOP/s, TB/s
const RIDGE = H100.peak / H100.bw;
const ROOF_KERNELS = [
  { id: "vadd", label: "vector add FP32", I: 1 / 12, flops: "n", bytes: "12n", short: "vector add" },
  { id: "gemv", label: "GEMV batch 1", I: 1, flops: "2n²", bytes: "≈ 2n²", short: "GEMV" },
  { id: "gemm512", label: "GEMM n = 512", I: 512 / 3, flops: "2n³", bytes: "6n²", short: "GEMM 512" },
  { id: "gemm4096", label: "GEMM n = 4,096", I: 4096 / 3, flops: "2n³", bytes: "6n²", short: "GEMM 4096" },
];

registerWidget("arch-02-03-roofline", (root) => {
  const state = { id: "gemv", predicted: null };

  // log-log mapping: x: I in [1e-2, 1e4]; y: TFLOP/s in [1e-2, 1e3]
  const px = (I) => 70 + ((Math.log10(I) + 2) / 6) * 580;
  const py = (t) => 200 - ((Math.log10(t) + 2) / 5) * 180;

  function render() {
    const k = ROOF_KERNELS.find((x) => x.id === state.id);
    const att = Math.min(H100.peak, k.I * H100.bw);
    const memBound = k.I < RIDGE;

    const xTicks = [0.01, 0.1, 1, 10, 100, 1000, 10000]
      .map(
        (v, i) => `<line x1="${px(v)}" y1="20" x2="${px(v)}" y2="200" stroke="var(--rule)" stroke-width="0.6"/>
        <text x="${px(v)}" y="214" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${["0.01", "0.1", "1", "10", "100", "1k", "10k"][i]}</text>`
      )
      .join("");
    const yTicks = [0.01, 0.1, 1, 10, 100, 1000]
      .map(
        (v) => `<line x1="70" y1="${py(v)}" x2="650" y2="${py(v)}" stroke="var(--rule)" stroke-width="0.6"/>
        <text x="64" y="${py(v) + 3}" text-anchor="end" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${v}</text>`
      )
      .join("");
    const others = ROOF_KERNELS.filter((x) => x.id !== k.id)
      .map((x) => {
        const a = Math.min(H100.peak, x.I * H100.bw);
        return `<rect x="${px(x.I) - 3}" y="${py(a) - 3}" width="6" height="6" fill="var(--bone)" stroke="var(--slate)" stroke-width="1"/>`;
      })
      .join("");
    const kx = px(k.I);
    const ky = py(att);
    const labelLeft = kx > 520;

    const svg = `
      <svg viewBox="0 0 680 240" role="img" aria-label="Roofline for an H100 with the selected kernel">
        ${xTicks}
        ${yTicks}
        <rect x="70" y="20" width="580" height="180" fill="none" stroke="var(--rule-strong)" stroke-width="1"/>
        <path d="M${px(0.01)} ${py(0.01 * H100.bw)} L${px(RIDGE)} ${py(H100.peak)} L${px(10000)} ${py(H100.peak)}" fill="none" stroke="var(--ink)" stroke-width="2"/>
        <line x1="${px(RIDGE)}" y1="20" x2="${px(RIDGE)}" y2="200" stroke="var(--rubric)" stroke-width="1" stroke-dasharray="4 3"/>
        <text x="${px(RIDGE) + 5}" y="190" font-family="var(--font-mono)" font-size="9.5" fill="var(--rubric)">ridge ≈ ${Math.round(RIDGE)}</text>
        <text x="200" y="${py(H100.peak) - 6}" font-family="var(--font-mono)" font-size="9.5" fill="var(--ink-2)">peak 990 TFLOP/s</text>
        <text x="${px(0.3)}" y="${py(0.3 * H100.bw) + 16}" font-family="var(--font-mono)" font-size="9.5" fill="var(--ink-2)">I × 3.35 TB/s</text>
        ${others}
        <rect x="${kx - 5}" y="${ky - 5}" width="10" height="10" fill="${memBound ? "var(--rubric)" : "var(--ok)"}" stroke="var(--ink)" stroke-width="1"/>
        <text x="${labelLeft ? kx - 10 : kx + 10}" y="${ky + 16}" text-anchor="${labelLeft ? "end" : "start"}" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">${esc(k.short)}</text>
        <text x="360" y="234" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">arithmetic intensity I (FLOP/byte)</text>
        <text x="16" y="14" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">TFLOP/s</text>
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.06A</span>
            <h4 class="lab-title">H100 Roofline: Where Each Kernel Lands</h4>
          </div>
          <div class="detent-group">
            ${ROOF_KERNELS.map(
              (x) => `<button type="button" data-rk="${x.id}" class="${state.id === x.id ? "is-active" : ""}">${esc(x.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>min(990, ${fmt(k.I)} × 3.35) TFLOP/s</span>
            <span class="formula-result">${fmt(att)} TFLOP/s</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">FLOPs / bytes</div><div class="readout-v">${esc(k.flops)} / ${esc(k.bytes)}</div></div>
            <div class="readout-cell"><div class="readout-k">I (FLOP/byte)</div><div class="readout-v">${fmt(k.I)}</div></div>
            <div class="readout-cell"><div class="readout-k">% of peak</div><div class="readout-v">${fmt((att / H100.peak) * 100)}%</div></div>
            <div class="readout-cell"><div class="readout-k">Regime</div><div class="readout-v ${memBound ? "is-bad" : "is-ok"}">${memBound ? "memory-bound" : "compute-bound"}</div></div>
          </div>
          <div class="plate-note ${memBound ? "is-bad" : "is-ok"}">${
            memBound
              ? `I = ${fmt(k.I)} sits left of the ridge (≈ ${Math.round(RIDGE)}), so HBM bandwidth caps it. Faster ALUs change nothing; fewer bytes per FLOP (smaller types, fusion, reuse) move the point right.`
              : `I = ${fmt(k.I)} is past the ridge, so the tensor cores saturate before HBM does.`
          }</div>
        </div>
        ${predictBar(
          "A square BF16 GEMM with <code>n = 512</code> has I = n/3 ≈ 171 FLOP/byte. On an H100 it is…",
          [
            { id: "mem", label: "memory-bound" },
            { id: "comp", label: "compute-bound" },
          ],
          state.predicted,
          "mem",
          "171 is below the ridge of ≈ 296, so it reaches only 171 × 3.35 ≈ 572 TFLOP/s. GEMMs cross the ridge only once n exceeds about 3 × 296 ≈ 890."
        )}
      </div>`;

    root.querySelectorAll("[data-rk]").forEach((b) =>
      b.addEventListener("click", () => {
        state.id = b.dataset.rk;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.id = "gemm512";
    });
  }

  render();
});

/* =========================================================================
   Plate 03.06B — Decode batching: weights stream once per step
   ========================================================================= */
const LLM = { weightsGB: 140, bwTBs: 6.7, peakTF: 1980, flopsPerTokenG: 140 };
const BATCHES = [1, 8, 64, 256, 512];

registerWidget("arch-02-03-batching", (root) => {
  const state = { B: 1, predicted: null };

  function render() {
    const B = state.B;
    const memMs = (LLM.weightsGB / (LLM.bwTBs * 1000)) * 1000; // 140 GB / 6,700 GB/s
    const compMs = ((B * LLM.flopsPerTokenG * 1e9) / (LLM.peakTF * 1e12)) * 1000;
    const stepMs = Math.max(memMs, compMs);
    const tokS = (B / stepMs) * 1000;
    const computeBound = compMs > memMs;
    const ridge = LLM.peakTF / LLM.bwTBs;
    const scale = 520 / 40; // 40 ms full width
    const bar = (y, ms, label, bound) => `
      <text x="16" y="${y + 18}" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">${label}</text>
      <rect x="130" y="${y}" width="${Math.max(2, ms * scale)}" height="28" fill="${bound ? "var(--rubric-soft)" : "var(--ok-soft)"}" stroke="${bound ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.1"/>
      <text x="${130 + Math.max(2, ms * scale) + 6}" y="${y + 18}" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">${fmt(ms)} ms</text>`;
    const ticks = [0, 10, 20, 30, 40]
      .map(
        (t) => `<line x1="${130 + t * scale}" y1="22" x2="${130 + t * scale}" y2="118" stroke="var(--rule)" stroke-width="0.6"/>
        <text x="${130 + t * scale}" y="132" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${t} ms</text>`
      )
      .join("");

    const svg = `
      <svg viewBox="0 0 700 140" role="img" aria-label="Per-step weight streaming time versus compute time">
        ${ticks}
        ${bar(30, memMs, "HBM weights", !computeBound)}
        ${bar(76, compMs, "tensor math", computeBound)}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.06B</span>
            <h4 class="lab-title">Decode Batching: One Weight Pass, B Tokens</h4>
          </div>
          <div class="detent-group">
            ${BATCHES.map(
              (b) => `<button type="button" data-bb="${b}" class="${state.B === b ? "is-active" : ""}">B = ${b}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>step = max(140 GB / 6.7 TB/s, ${B} × 140 GFLOP / 1,980 TFLOP/s)</span>
            <span class="formula-result">${fmt(stepMs)} ms</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">I ≈ B (FLOP/byte)</div><div class="readout-v">${B}</div></div>
            <div class="readout-cell"><div class="readout-k">Tokens / s</div><div class="readout-v">${Math.round(tokS).toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Regime</div><div class="readout-v ${computeBound ? "is-ok" : "is-bad"}">${computeBound ? "compute-bound" : "memory-bound"}</div></div>
          </div>
          <div class="plate-note ${computeBound ? "is-ok" : B === 1 ? "is-bad" : ""}">${
            B === 1
              ? "One token per step: 140 GB of weights stream from HBM for 0.07 ms of math, so the GPUs wait 99.7% of the time."
              : computeBound
              ? `At B = ${B}, I ≈ ${B} passes the ridge (1,980 / 6.7 ≈ ${Math.round(ridge)}): the math now takes longer than the weight stream, so more batching stops helping.`
              : `Each weight byte is loaded once and reused by ${B} requests, so the step time stays near 20.9 ms while throughput grows ${B}×. This ignores KV-cache reads, which grow with B and cap the batch in practice.`
          }</div>
        </div>
        ${predictBar(
          "Going from <code>B = 1</code> to <code>B = 8</code>, the decode step time…",
          [
            { id: "8x", label: "grows ~8×" },
            { id: "same", label: "stays ~20.9 ms" },
            { id: "shrinks", label: "shrinks 8×" },
          ],
          state.predicted,
          "same",
          "The step is bound by streaming 140 GB once. Eight tokens need 0.57 ms of math, still hidden under the 20.9 ms weight read, so throughput rises 8× for free."
        )}
      </div>`;

    root.querySelectorAll("[data-bb]").forEach((b) =>
      b.addEventListener("click", () => {
        state.B = Number(b.dataset.bb);
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.B = 8;
    });
  }

  render();
});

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
   Plate 10.03A — Active Masks: Divergence Inside vs. Across Warps
   ========================================================================= */
const DIV_CASES = {
  a: {
    label: "A: tid % 2 == 0",
    code: "if (threadIdx.x % 2 == 0) { work_a(); } else { work_b(); }",
    warps: [
      { title: "warp 0 · threadIdx.x 0..31", base: 0 },
      { title: "warp 1 · threadIdx.x 32..63", base: 32 },
    ],
    cond: (t) => t % 2 === 0,
    passes: ["work_a()", "work_b()"],
    note: "Even and odd lanes split inside every warp, so each warp issues both paths with half its lanes masked off: 50% of lane slots do work.",
    cls: "is-bad",
  },
  b: {
    label: "B: tid < 32",
    code: "if (threadIdx.x < 32) { work_a(); } else { work_b(); }",
    warps: [
      { title: "warp 0 · threadIdx.x 0..31", base: 0 },
      { title: "warp 1 · threadIdx.x 32..63", base: 32 },
    ],
    cond: (t) => t < 32,
    passes: ["work_a()", "work_b()"],
    note: "The split falls on the warp boundary. Warp 0 runs only <code>work_a</code>, warp 1 only <code>work_b</code>, and neither pays for the other path.",
    cls: "is-ok",
  },
  c: {
    label: "i < n, n = 1,000,000",
    code: "if (i < n) { c[i] = a[i] + b[i]; }   // block 3906",
    warps: [
      { title: "block 3906 warp 1 · i = 999,968..999,999", base: 999968 },
      { title: "block 3906 warp 2 · i = 1,000,000..1,000,031", base: 1000000 },
    ],
    cond: (i) => i < 1000000,
    passes: ["c[i] = a[i] + b[i]", null],
    note: "1,000,000 is a multiple of 32, so every warp is all-in or all-out. Warps 2–7 of the last block skip the body together; nothing diverges.",
    cls: "is-ok",
  },
  d: {
    label: "i < n, n = 1,000,010",
    code: "if (i < n) { c[i] = a[i] + b[i]; }   // n = 1,000,010",
    warps: [
      { title: "block 3906 warp 1 · i = 999,968..999,999", base: 999968 },
      { title: "block 3906 warp 2 · i = 1,000,000..1,000,031", base: 1000000 },
    ],
    cond: (i) => i < 1000010,
    passes: ["c[i] = a[i] + b[i]", null],
    note: "Now warp 2 straddles <code>n</code>: lanes 0–9 pass the check and 22 lanes sit masked for one short pass. Only the one warp that contains <code>n</code> can split like this.",
    cls: "is-warn",
  },
};

registerWidget("ai-01-01-divergence", (root) => {
  const state = { cs: "a", pass: 0, predicted: null };

  function render() {
    const c = DIV_CASES[state.cs];
    const pass = c.passes[state.pass];
    const x0 = 40;
    const pitch = 18;

    let g = "";
    let issuedSlots = 0;
    let usefulSlots = 0;
    const warpRows = c.warps.map((w, wi) => {
      const bits = [];
      for (let lane = 0; lane < 32; lane++) bits.push(c.cond(w.base + lane));
      const takes = (p) => bits.filter((b) => (p === 0 ? b : !b)).length;
      const issued = [0, 1].filter((p) => c.passes[p] && takes(p) > 0);
      issued.forEach((p) => {
        issuedSlots += 32;
        usefulSlots += takes(p);
      });
      return { w, wi, bits, active: pass ? takes(state.pass) : 0, issued: issued.length };
    });

    warpRows.forEach(({ w, wi, bits, active }) => {
      const y = 22 + wi * 74;
      g += T(x0, y, w.title, { size: 10.5, weight: 600, fill: "var(--ink-2)" });
      for (let lane = 0; lane < 32; lane++) {
        const on = pass && (state.pass === 0 ? bits[lane] : !bits[lane]);
        g += R(
          x0 + lane * pitch,
          y + 8,
          16,
          22,
          on ? "var(--ok-soft)" : "var(--bone-recessed)",
          on ? "var(--ok)" : "var(--rule)",
          on ? "" : 'stroke-dasharray="2 2"'
        );
      }
      const mask = bits.map((b) => ((state.pass === 0 ? b : !b) && pass ? "1" : "0")).join("");
      const label = !pass ? "no else branch: nothing to issue" : active === 0 ? "skipped: no lane takes this path" : `mask ${mask}`;
      g += T(x0, y + 46, label, { size: 9.5, fill: active === 0 ? "var(--slate)" : "var(--ink-2)" });
      g += T(x0 + 32 * pitch + 10, y + 24, `${active}/32`, {
        size: 11,
        weight: 600,
        fill: active === 32 ? "var(--ok)" : active === 0 ? "var(--slate)" : "var(--rubric)",
      });
    });
    let lanes = "";
    [0, 8, 16, 24, 31].forEach((l) => {
      lanes += T(x0 + l * pitch + 8, 170, String(l), { size: 9, anchor: "middle", fill: "var(--slate)" });
    });
    lanes += T(x0 - 6, 170, "lane", { size: 9, anchor: "end", fill: "var(--slate)" });

    const svg = `
      <svg viewBox="0 0 680 178" role="img" aria-label="Two warps of 32 lanes with the active mask for one execution pass">
        ${g}${lanes}
      </svg>`;

    const util = issuedSlots ? Math.round((100 * usefulSlots) / issuedSlots) : 0;
    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Pass ${state.pass + 1}${pass ? "" : " (none)"}</span>
        <span>${esc(c.code)}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">This pass runs</div><div class="readout-v">${esc(pass || "no else branch")}</div></div>
        <div class="readout-cell"><div class="readout-k">Passes issued (top / bottom warp)</div><div class="readout-v">${warpRows.map((r) => r.issued).join(" / ")}</div></div>
        <div class="readout-cell"><div class="readout-k">Lane slots doing work</div><div class="readout-v ${util === 100 ? "is-ok" : util <= 50 ? "is-bad" : "is-warn"}">${util}%</div></div>
      </div>
      <div class="plate-note ${c.cls}">${c.note}</div>`;

    const predict = predictBar(
      "Case A, <code>if (threadIdx.x % 2 == 0)</code>. How many passes does warp 0 issue to run the <code>if</code>/<code>else</code>?",
      [
        { k: "1", label: "1" },
        { k: "2", label: "2" },
        { k: "32", label: "32" },
      ],
      state.predicted,
      "2",
      "All 32 lanes share one program counter, so the warp runs <code>work_a</code> with odd lanes masked, then <code>work_b</code> with even lanes masked."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.03A</span><h4 class="lab-title">Warp Active Mask per Pass</h4>`,
      detent(
        [
          { k: 0, label: "Pass 1: if" },
          { k: 1, label: "Pass 2: else" },
        ],
        "pass",
        state.pass
      ),
      detent(
        Object.entries(DIV_CASES).map(([k, v]) => ({ k, label: v.label })),
        "cs",
        state.cs
      ),
      body,
      predict
    );

    bindClick(root, "pass", (v) => {
      state.pass = Number(v);
      render();
    });
    bindClick(root, "cs", (v) => {
      state.cs = v;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.cs = "a";
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.03B — Occupancy: Which Per-SM Resource Runs Out First
   ========================================================================= */
const SM = { threads: 2048, regs: 65536, smemKB: 164, maxWarps: 64 };

registerWidget("ai-01-01-occupancy", (root) => {
  const state = { tpb: 256, regs: 64, smem: 16, predicted: null };

  function render() {
    const limits = [
      { k: "threads", label: `threads: ${SM.threads} / ${state.tpb}`, b: Math.floor(SM.threads / state.tpb) },
      { k: "registers", label: `regs: ${SM.regs} / ${state.regs * state.tpb}`, b: Math.floor(SM.regs / (state.regs * state.tpb)) },
      { k: "shared memory", label: `smem: ${SM.smemKB} KB / ${state.smem} KB`, b: Math.floor(SM.smemKB / state.smem) },
    ];
    const blocks = Math.min(...limits.map((l) => l.b));
    const limiter = limits.filter((l) => l.b === blocks).map((l) => l.k);
    const warps = (blocks * state.tpb) / 32;
    const occ = (100 * warps) / SM.maxWarps;

    const X = (b) => 150 + b * 28;
    let g = "";
    limits.forEach((l, i) => {
      const y = 18 + i * 32;
      const isLim = l.b === blocks;
      g += T(16, y + 14, l.label, { size: 10.5, fill: isLim ? "var(--rubric)" : "var(--ink-2)", weight: isLim ? 600 : 400 });
      g += R(X(0), y, l.b * 28, 20, isLim ? "var(--rubric-soft)" : "var(--bone-elevated)", isLim ? "var(--rubric)" : "var(--rule-strong)");
      g += T(X(l.b) + 8, y + 14, `${l.b} block${l.b === 1 ? "" : "s"}`, { size: 10.5, weight: 600, fill: isLim ? "var(--rubric)" : "var(--ink)" });
    });
    for (let b = 0; b <= 16; b += 4) {
      g += `<line x1="${X(b)}" y1="112" x2="${X(b)}" y2="116" stroke="var(--rule-strong)" stroke-width="1"/>`;
      g += T(X(b), 128, String(b), { size: 9, anchor: "middle", fill: "var(--slate)" });
    }
    g += `<line x1="${X(0)}" y1="112" x2="${X(16)}" y2="112" stroke="var(--rule-strong)" stroke-width="1"/>`;
    g += T(16, 128, "blocks per SM", { size: 9.5, fill: "var(--slate)" });

    // Warp slots: 64 per SM
    g += T(16, 160, "warp slots", { size: 10.5, fill: "var(--ink-2)" });
    for (let wv = 0; wv < 64; wv++) {
      const col = wv % 32;
      const row = Math.floor(wv / 32);
      const on = wv < warps;
      g += R(150 + col * 14, 146 + row * 16, 12, 12, on ? "var(--ok-soft)" : "var(--bone)", on ? "var(--ok)" : "var(--rule)");
    }

    const svg = `
      <svg viewBox="0 0 680 186" role="img" aria-label="Blocks per SM allowed by threads, registers, and shared memory, and resident warp slots">
        ${g}
      </svg>`;

    let note = `${limiter.join(" and ")} cap${limiter.length > 1 ? "" : "s"} the SM at ${blocks} block${blocks === 1 ? "" : "s"} = ${warps} of 64 warps.`;
    let cls = "";
    if (state.regs === 32) {
      note += " Forcing 32 registers per thread with <code>__launch_bounds__</code> or <code>-maxrregcount</code> raises occupancy, but if the kernel needs more, the extras spill to local memory, which lives in HBM.";
      cls = "is-warn";
    } else if (occ <= 50) {
      note += " Low occupancy is not automatically slow: GEMM and FlashAttention kernels often run at 25–50% while their register tiles keep the tensor cores busy.";
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Resident threads</div><div class="readout-v">${fmt(blocks * state.tpb)} / 2,048</div></div>
        <div class="readout-cell"><div class="readout-k">Active warps</div><div class="readout-v">${warps} / 64</div></div>
        <div class="readout-cell"><div class="readout-k">Occupancy</div><div class="readout-v ${occ >= 75 ? "is-ok" : occ >= 50 ? "is-warn" : "is-bad"}">${occ % 1 ? occ.toFixed(1) : occ}%</div></div>
      </div>
      <div class="plate-note ${cls}">${note}</div>`;

    const predict = predictBar(
      "256 threads per block, 64 registers per thread, 16 KB shared memory per block. Which resource limits blocks per SM?",
      [
        { k: "threads", label: "Threads" },
        { k: "registers", label: "Registers" },
        { k: "smem", label: "Shared memory" },
      ],
      state.predicted,
      "registers",
      "Each block needs 64 × 256 = 16,384 registers, so 65,536 fit only 4 blocks: 32 warps, 50% occupancy. Threads allow 8 and shared memory 10."
    );

    const subbar = `<div class="lab-controls">
      ${detent([128, 256, 512].map((v) => ({ k: v, label: `${v} threads` })), "tpb", state.tpb)}
      ${detent([32, 64, 128].map((v) => ({ k: v, label: `${v} regs` })), "regs", state.regs)}
      ${detent([16, 48, 96].map((v) => ({ k: v, label: `${v} KB smem` })), "smem", state.smem)}
    </div>`;

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.03B</span><h4 class="lab-title">Occupancy Limiter per SM</h4>`,
      "",
      subbar,
      body,
      predict
    );

    bindClick(root, "tpb", (v) => {
      state.tpb = Number(v);
      render();
    });
    bindClick(root, "regs", (v) => {
      state.regs = Number(v);
      render();
    });
    bindClick(root, "smem", (v) => {
      state.smem = Number(v);
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.tpb = 256;
      state.regs = 64;
      state.smem = 16;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.03C — Streams Overlap Copies With Kernels (Pinned Memory Only)
   ========================================================================= */
// [row, start, end, label]; row 0 = copy engine, row 1 = SMs
const STREAM_SCHED = {
  one: [
    [0, 0, 2, "H2D 1"],
    [1, 2, 4, "K1"],
    [0, 4, 6, "D2H 1"],
    [0, 6, 8, "H2D 2"],
    [1, 8, 10, "K2"],
    [0, 10, 12, "D2H 2"],
  ],
  two: [
    [0, 0, 2, "H2D 1"],
    [1, 2, 4, "K1"],
    [0, 2, 4, "H2D 2"],
    [1, 4, 6, "K2"],
    [0, 4, 6, "D2H 1"],
    [0, 6, 8, "D2H 2"],
  ],
  pageable: [
    [0, 0, 4, "H2D 1 (staged)"],
    [1, 4, 6, "K1"],
    [0, 6, 10, "D2H 1 (staged)"],
    [0, 10, 14, "H2D 2 (staged)"],
    [1, 14, 16, "K2"],
    [0, 16, 20, "D2H 2 (staged)"],
  ],
};

registerWidget("ai-01-01-streams", (root) => {
  const state = { streams: "one", pageable: false, predicted: null };

  function render() {
    const key = state.pageable ? "pageable" : state.streams;
    const sched = STREAM_SCHED[key];
    const total = Math.max(...sched.map((s) => s[2]));
    const X = (u) => 130 + u * 25;
    const rows = [
      { y: 30, label: "copy engine" },
      { y: 80, label: "SMs" },
    ];
    let g = "";
    rows.forEach((r) => {
      g += T(16, r.y + 18, r.label, { size: 11, weight: 600 });
      g += `<line x1="${X(0)}" y1="${r.y + 14}" x2="${X(20)}" y2="${r.y + 14}" stroke="var(--rule)" stroke-width="1"/>`;
    });
    sched.forEach(([row, a, b, label]) => {
      const y = rows[row].y;
      const chunk2 = label.includes("2");
      const fill = row === 1 ? "var(--ok-soft)" : state.pageable ? "var(--warn-soft)" : "var(--bone-elevated)";
      const stroke = row === 1 ? "var(--ok)" : state.pageable ? "var(--warn)" : "var(--ink)";
      g += R(X(a) + 1, y, X(b) - X(a) - 2, 28, fill, stroke, chunk2 ? 'stroke-dasharray="5 2"' : "");
      g += T((X(a) + X(b)) / 2, y + 18, label, { size: 10, anchor: "middle", weight: 600, fill: "var(--ink)" });
    });
    let axis = `<line x1="${X(0)}" y1="126" x2="${X(20)}" y2="126" stroke="var(--rule-strong)" stroke-width="1"/>`;
    for (let u = 0; u <= 20; u += 2) {
      axis += `<line x1="${X(u)}" y1="126" x2="${X(u)}" y2="130" stroke="var(--rule-strong)" stroke-width="1"/>`;
      axis += T(X(u), 143, String(u), { size: 9.5, anchor: "middle", fill: "var(--slate)" });
    }
    axis += T(16, 143, "time units", { size: 9.5, fill: "var(--slate)" });
    axis += `<line x1="${X(total)}" y1="22" x2="${X(total)}" y2="126" stroke="var(--rubric)" stroke-width="1.2" stroke-dasharray="4 3"/>`;

    const svg = `
      <svg viewBox="0 0 680 152" role="img" aria-label="Copy engine and SM timelines for two chunks of copy, kernel, copy">
        ${axis}${g}
      </svg>`;

    let note;
    let cls;
    if (state.pageable) {
      note = "With <code>malloc</code> memory, <code>cudaMemcpyAsync</code> first copies through a pinned bounce buffer on the CPU. The copy runs synchronously at about half the PCIe rate, and nothing overlaps.";
      cls = "is-bad";
    } else if (state.streams === "one") {
      note = "One stream runs its commands strictly in order, so the copy engine idles during each kernel and the SMs idle during each copy.";
      cls = "is-warn";
    } else {
      note = "Chunk 2 lives in a second stream, so its H2D copy runs on the copy engine while kernel 1 runs on the SMs, and D2H 1 overlaps kernel 2.";
      cls = "is-ok";
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Total time</div><div class="readout-v ${total <= 8 ? "is-ok" : total <= 12 ? "is-warn" : "is-bad"}">${total} units</div></div>
        <div class="readout-cell"><div class="readout-k">Copy time per chunk</div><div class="readout-v">${state.pageable ? "4 + 4" : "2 + 2"} units</div></div>
      </div>
      <div class="plate-note ${cls}">Each pinned copy and each kernel takes 2 time units. ${note}</div>`;

    const predict = predictBar(
      "Two streams, pinned memory. What runs on the copy engine while kernel 1 runs on the SMs?",
      [
        { k: "none", label: "Nothing" },
        { k: "h2d2", label: "H2D of chunk 2" },
        { k: "d2h1", label: "D2H of chunk 1" },
      ],
      state.predicted,
      "h2d2",
      "Chunk 2's copy sits in a different stream, so it doesn't wait for kernel 1. D2H 1 must wait for kernel 1 because they share stream 1."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.03C</span><h4 class="lab-title">Copy/Compute Overlap With Streams</h4>`,
      detent(
        [
          { k: "one", label: "1 stream" },
          { k: "two", label: "2 streams" },
        ],
        "streams",
        state.streams
      ),
      `<label class="lab-toggle"><input type="checkbox" data-opt="pageable" ${state.pageable ? "checked" : ""}>Pageable host memory (malloc)</label>`,
      body,
      predict
    );

    bindClick(root, "streams", (v) => {
      state.streams = v;
      render();
    });
    root.querySelector("[data-opt='pageable']")?.addEventListener("change", (e) => {
      state.pageable = e.target.checked;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.streams = "two";
      state.pageable = false;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.04A — Coalescing: Sectors Fetched per Warp Load
   ========================================================================= */
const COALESCE_PRESETS = [
  { k: "s1", label: "a[tid]", stride: 1, note: "Lanes 0–7 share one 32-byte sector, so 4 sectors serve the whole warp and every fetched byte is used." },
  { k: "s2", label: "a[tid * 2]", stride: 2, note: "Each sector serves 4 lanes and carries 16 unused bytes: twice the traffic for the same 128 useful bytes." },
  { k: "s4", label: "a[tid * 4]", stride: 4, note: "Two lanes per sector, 8 of its 32 bytes used each time: a quarter of the fetched bandwidth does work." },
  { k: "s32", label: "a[tid * 32]", stride: 32, note: "A column walk: every lane lands in its own sector, so the warp pulls 1,024 B across HBM for 128 B of floats." },
  {
    k: "tr",
    label: "out[col * N + row]",
    stride: 4096,
    note: "The naive transpose's write with N = 4,096: adjacent threads sit 16 KB apart, so each lane costs a full sector. Staging through a 32×32 shared-memory tile makes the global write stride 1 too.",
  },
];

registerWidget("ai-01-02-coalesce", (root) => {
  const state = { k: "s1", predicted: null };

  function render() {
    const p = COALESCE_PRESETS.find((x) => x.k === state.k);
    // Group lanes by 32-byte sector
    const sectors = new Map();
    for (let lane = 0; lane < 32; lane++) {
      const byte = lane * p.stride * 4;
      const sec = Math.floor(byte / 32);
      if (!sectors.has(sec)) sectors.set(sec, []);
      sectors.get(sec).push(lane);
    }
    const list = [...sectors.values()];
    const n = list.length;
    const fetched = n * 32;
    const eff = (100 * 128) / fetched;

    const x0 = 40;
    const pitch = 18;
    let g = "";
    g += T(x0, 16, "WARP LANES", { size: 9.5, weight: 600, fill: "var(--slate)" });
    for (let lane = 0; lane < 32; lane++) {
      g += R(x0 + lane * pitch, 24, 16, 18, "var(--bone-elevated)", "var(--ink)");
    }
    [0, 8, 16, 24, 31].forEach((l) => (g += T(x0 + l * pitch + 8, 37, String(l), { size: 8.5, anchor: "middle", fill: "var(--slate)" })));

    g += T(x0, 142, "32-BYTE SECTORS FETCHED", { size: 9.5, weight: 600, fill: "var(--slate)" });
    list.forEach((lanes) => {
      const first = lanes[0];
      const last = lanes[lanes.length - 1];
      const sx = x0 + first * pitch;
      const sw = (last - first + 1) * pitch - 2;
      const used = (lanes.length * 4) / 32;
      lanes.forEach((l) => {
        g += `<line x1="${x0 + l * pitch + 8}" y1="42" x2="${x0 + l * pitch + 8}" y2="100" stroke="var(--rule-strong)" stroke-width="0.8"/>`;
      });
      g += R(sx, 100, sw, 24, "var(--rubric-soft)", "var(--rubric)");
      g += `<rect x="${sx}" y="100" width="${(sw * used).toFixed(1)}" height="24" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="1"/>`;
    });
    g += `${R(x0 + 230, 133, 14, 10, "var(--ok-soft)", "var(--ok)")}${T(x0 + 250, 142, "bytes a lane uses", { size: 10, fill: "var(--ink-2)" })}`;
    g += `${R(x0 + 400, 133, 14, 10, "var(--rubric-soft)", "var(--rubric)")}${T(x0 + 420, 142, "fetched, never used", { size: 10, fill: "var(--ink-2)" })}`;

    const svg = `
      <svg viewBox="0 0 680 150" role="img" aria-label="Thirty-two lanes mapped onto the 32-byte sectors their load fetches">
        ${g}
      </svg>`;

    const body = `
      <div class="formula-banner">
        <span>address(lane) = base + lane × ${p.stride === 4096 ? "4,096" : p.stride} × 4 B</span>
        <span class="formula-result">${n} sector${n === 1 ? "" : "s"} × 32 B = ${fmt(fetched)} B</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Bytes used</div><div class="readout-v">128 B</div></div>
        <div class="readout-cell"><div class="readout-k">Bytes fetched</div><div class="readout-v">${fmt(fetched)} B</div></div>
        <div class="readout-cell"><div class="readout-k">Useful bandwidth</div><div class="readout-v ${eff === 100 ? "is-ok" : eff >= 50 ? "is-warn" : "is-bad"}">${eff}%</div></div>
      </div>
      <div class="plate-note ${eff === 100 ? "is-ok" : eff >= 50 ? "is-warn" : "is-bad"}">${p.note}</div>`;

    const predict = predictBar(
      "One warp executes <code>a[tid * 2]</code> on 4-byte floats. How many 32-byte sectors does the load fetch?",
      [
        { k: "4", label: "4" },
        { k: "8", label: "8" },
        { k: "32", label: "32" },
      ],
      state.predicted,
      "8",
      "The 32 addresses span 256 bytes, so they touch 8 sectors, and only half of each sector's bytes are used."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.04A</span><h4 class="lab-title">Warp Load to HBM Sectors</h4>`,
      "",
      detent(COALESCE_PRESETS, "acc", state.k),
      body,
      predict
    );

    bindClick(root, "acc", (v) => {
      state.k = v;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.k = "s2";
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.04B — Shared-Memory Banks and the +1 Padding Fix
   ========================================================================= */
const BANK_MODES = [
  { k: "row", label: "Row write tile[ty][tx]", word: (tx, W) => tx, code: (W) => `tile[0][tx] = …;   // __shared__ float tile[32][${W}]` },
  { k: "col", label: "Column read tile[tx][ty]", word: (tx, W) => tx * W, code: (W) => `… = tile[tx][0];   // __shared__ float tile[32][${W}]` },
  { k: "bcast", label: "Broadcast tile[0][0]", word: () => 0, code: (W) => `… = tile[0][0];    // __shared__ float tile[32][${W}]` },
];

registerWidget("ai-01-02-banks", (root) => {
  const state = { mode: "col", pad: false, predicted: null };

  function render() {
    const m = BANK_MODES.find((x) => x.k === state.mode);
    const W = state.pad ? 33 : 32;
    const words = [];
    for (let tx = 0; tx < 32; tx++) words.push(m.word(tx, W));
    const perBank = Array.from({ length: 32 }, () => new Set());
    words.forEach((w) => perBank[w % 32].add(w));
    const counts = perBank.map((s) => s.size);
    const cycles = Math.max(...counts);

    const x0 = 40;
    const pitch = 19;
    const base = 196;
    const unit = 5;
    let g = "";
    g += T(x0, 16, "DISTINCT ADDRESSES PER BANK", { size: 9.5, weight: 600, fill: "var(--slate)" });
    for (let b = 0; b < 32; b++) {
      const x = x0 + b * pitch;
      const h = counts[b] * unit;
      g += `<line x1="${x}" y1="${base}" x2="${x + 15}" y2="${base}" stroke="var(--rule)" stroke-width="1"/>`;
      if (counts[b]) {
        const bad = counts[b] > 1;
        g += R(x, base - h, 15, h, bad ? "var(--rubric-soft)" : "var(--ok-soft)", bad ? "var(--rubric)" : "var(--ok)");
        if (bad) g += T(x + 7.5, base - h - 5, String(counts[b]), { size: 10, anchor: "middle", weight: 600, fill: "var(--rubric)" });
      }
      if (b % 4 === 0 || b === 31) g += T(x + 7.5, base + 14, String(b), { size: 9, anchor: "middle", fill: "var(--slate)" });
    }
    g += T(x0 - 6, base + 14, "bank", { size: 9, anchor: "end", fill: "var(--slate)" });
    if (state.mode === "bcast") g += T(x0 + 24, base - 12, "32 lanes, 1 address: broadcast", { size: 10, fill: "var(--ok)" });

    const svg = `
      <svg viewBox="0 0 680 218" role="img" aria-label="Thirty-two shared-memory banks with the number of distinct addresses each must serve">
        ${g}
      </svg>`;

    const lanesShown = [0, 1, 2, 31];
    const cells = lanesShown
      .map(
        (tx) =>
          `<div class="readout-cell"><div class="readout-k">lane ${tx}</div><div class="readout-v ${counts[words[tx] % 32] > 1 ? "is-bad" : ""}">word ${words[tx]} → bank ${words[tx] % 32}</div></div>`
      )
      .join("");

    let note;
    let cls;
    if (state.mode === "row") {
      note = "Consecutive lanes write consecutive words, which sit in consecutive banks: one cycle with or without padding.";
      cls = "is-ok";
    } else if (state.mode === "bcast") {
      note = "Every lane reads the same word. The bank serves it once and broadcasts it to all 32 lanes.";
      cls = "is-ok";
    } else if (!state.pad) {
      note = "Each column element is a multiple of 32 words away from the next, so <code>(tx * 32) % 32 == 0</code> sends all 32 lanes to bank 0: a 32-way conflict, serialized into 32 cycles.";
      cls = "is-bad";
    } else {
      note = "A row length of 33 is 1 more than a multiple of 32, so lane <code>tx</code> lands in bank <code>tx</code>. The column read is back to one cycle, at the cost of 32 unused words.";
      cls = "is-ok";
    }

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">${cycles} cycle${cycles === 1 ? "" : "s"}</span>
        <span>${esc(m.code(W))}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">${cells}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    const predict = predictBar(
      "<code>__shared__ float tile[32][32]</code>. A warp reads the column <code>tile[tx][0]</code>. How many cycles?",
      [
        { k: "1", label: "1" },
        { k: "2", label: "2" },
        { k: "32", label: "32" },
      ],
      state.predicted,
      "32",
      "Word <code>tx * 32</code> maps to bank <code>(tx * 32) mod 32 = 0</code> for every lane: 32 different addresses in one bank take 32 cycles."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.04B</span><h4 class="lab-title">Bank Conflicts in a 32×32 Tile</h4>`,
      "",
      `${detent(BANK_MODES, "mode", state.mode)}
       <label class="lab-toggle"><input type="checkbox" data-opt="pad" ${state.pad ? "checked" : ""}>Pad to tile[32][33]</label>`,
      body,
      predict
    );

    bindClick(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    root.querySelector("[data-opt='pad']")?.addEventListener("change", (e) => {
      state.pad = e.target.checked;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.mode = "col";
      state.pad = false;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.05A — Eager Launches vs. One CUDA Graph Replay
   ========================================================================= */
registerWidget("ai-01-03-graphs", (root) => {
  const state = { mode: "eager", predicted: null };

  function render() {
    const eager = state.mode === "eager";
    const X = (us) => 96 + us * 5;
    const cpuY = 34;
    const gpuY = 92;
    let g = "";
    g += T(16, cpuY + 17, "CPU", { size: 11, weight: 600 });
    g += T(16, gpuY + 17, "GPU", { size: 11, weight: 600 });
    let kernels = 0;
    if (eager) {
      for (let k = 0; k < 5; k++) {
        g += R(X(20 * k) + 1, cpuY, 98, 26, k % 2 ? "var(--bone-recessed)" : "var(--bone-elevated)", "var(--ink)");
        g += T(X(20 * k + 10), cpuY + 17, `launch K${k + 1}`, { size: 10, anchor: "middle" });
        const ks = 20 * (k + 1);
        g += R(X(ks), gpuY, 40, 26, "var(--ok-soft)", "var(--ok)");
        g += T(X(ks + 4), gpuY + 17, `K${k + 1}`, { size: 10, anchor: "middle", weight: 600, fill: "var(--ok)" });
        kernels++;
        if (ks + 20 <= 110) {
          g += R(X(ks + 8) + 1, gpuY + 4, 58, 18, "var(--rubric-soft)", "var(--rubric)", 'stroke-dasharray="3 2"');
          g += T(X(ks + 14), gpuY + 17, "idle", { size: 9.5, anchor: "middle", fill: "var(--rubric)" });
        }
      }
      g += R(X(0), gpuY + 4, 98, 18, "var(--rubric-soft)", "var(--rubric)", 'stroke-dasharray="3 2"');
      g += T(X(10), gpuY + 17, "idle", { size: 9.5, anchor: "middle", fill: "var(--rubric)" });
    } else {
      g += R(X(0), cpuY, 25, 26, "var(--bone-elevated)", "var(--ink)");
      g += T(X(6) + 2, cpuY + 17, "graph.replay(): 1 call, ~5 µs", { size: 10, fill: "var(--ink-2)" });
      for (let k = 0; k < 13; k++) {
        const ks = 5 + 8 * k;
        g += R(X(ks), gpuY, 40, 26, "var(--ok-soft)", "var(--ok)");
        g += T(X(ks + 4), gpuY + 17, `K${k + 1}`, { size: 10, anchor: "middle", weight: 600, fill: "var(--ok)" });
        kernels++;
      }
    }
    let axis = `<line x1="${X(0)}" y1="134" x2="${X(110)}" y2="134" stroke="var(--rule-strong)" stroke-width="1"/>`;
    for (let t = 0; t <= 110; t += 20) {
      axis += `<line x1="${X(t)}" y1="134" x2="${X(t)}" y2="138" stroke="var(--rule-strong)" stroke-width="1"/>`;
      axis += T(X(t), 151, `${t} µs`, { size: 9.5, anchor: "middle", fill: "var(--slate)" });
    }

    const svg = `
      <svg viewBox="0 0 680 160" role="img" aria-label="First 110 microseconds of a decode step: CPU launches and GPU kernels">
        ${g}${axis}
      </svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Kernels done in 110 µs</div><div class="readout-v">${kernels}</div></div>
        <div class="readout-cell"><div class="readout-k">CPU dispatch, 400 kernels</div><div class="readout-v ${eager ? "is-bad" : "is-ok"}">${eager ? "400 × 20 µs = 8 ms" : "1 replay ≈ 5 µs"}</div></div>
        <div class="readout-cell"><div class="readout-k">GPU work per step</div><div class="readout-v">5 ms</div></div>
      </div>
      <div class="plate-note ${eager ? "is-bad" : "is-ok"}">${
        eager
          ? "Each 8 µs kernel finishes, then the GPU waits 12 µs for the CPU to launch the next one. Launching 400 ops takes ~8 ms of CPU time, more than the 5 ms of GPU work, so the step is CPU-bound."
          : "The graph was recorded once with its pointers, shapes, and launch grids fixed. One <code>replay()</code> queues all 400 kernels, and the GPU runs them back to back."
      }</div>`;

    const predict = predictBar(
      "Where does capturing a CUDA Graph help least?",
      [
        { k: "decode", label: "Low-batch decode" },
        { k: "prefill", label: "Long prefill" },
      ],
      state.predicted,
      "prefill",
      "Each prefill GEMM runs for milliseconds, which already hides ~20 µs of launch work. Decode kernels last 5–15 µs, so there the launches dominate."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.05A</span><h4 class="lab-title">Launch Gaps: Eager vs. Graph Replay</h4>`,
      detent(
        [
          { k: "eager", label: "Eager PyTorch" },
          { k: "graph", label: "CUDA Graph replay" },
        ],
        "mode",
        state.mode
      ),
      "",
      body,
      predict
    );

    bindClick(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.05B — Bucketed Batch Graphs and Padding Slots
   ========================================================================= */
const GRAPH_BUCKETS = [1, 2, 4, 8, 16, 24, 32, 48, 64, 128];
const BATCH_PRESETS = [1, 3, 11, 16, 20, 40, 100];

registerWidget("ai-01-03-buckets", (root) => {
  const state = { batch: 11, predicted: null };

  function render() {
    const B = state.batch;
    const bucket = GRAPH_BUCKETS.find((b) => b >= B);
    const pad = bucket - B;

    let g = "";
    g += T(16, 14, "CAPTURED GRAPHS (BATCH SIZE)", { size: 9.5, weight: 600, fill: "var(--slate)" });
    GRAPH_BUCKETS.forEach((b, i) => {
      const x = 16 + i * 64;
      const sel = b === bucket;
      g += R(x, 22, 58, 28, sel ? "var(--rubric)" : "var(--bone-elevated)", sel ? "var(--rubric)" : "var(--rule-strong)");
      g += T(x + 29, 41, String(b), { size: 11, anchor: "middle", weight: 600, fill: sel ? "var(--rubric-ink)" : "var(--ink)" });
    });
    g += T(16, 76, `STATIC INPUT BUFFER OF graphs[${bucket}]`, { size: 9.5, weight: 600, fill: "var(--slate)" });
    for (let s = 0; s < bucket; s++) {
      const col = s % 32;
      const row = Math.floor(s / 32);
      const real = s < B;
      g += R(
        16 + col * 20,
        84 + row * 20,
        16,
        16,
        real ? "var(--ok-soft)" : "var(--warn-soft)",
        real ? "var(--ok)" : "var(--warn)",
        real ? "" : 'stroke-dasharray="2 2"'
      );
    }
    const legendY = 84 + 4 * 20 + 8;
    g += `${R(16, legendY, 14, 10, "var(--ok-soft)", "var(--ok)")}${T(36, legendY + 9, "real sequence", { size: 10, fill: "var(--ink-2)" })}`;
    g += `${R(160, legendY, 14, 10, "var(--warn-soft)", "var(--warn)", 'stroke-dasharray="2 2"')}${T(180, legendY + 9, "dummy padding slot", { size: 10, fill: "var(--ink-2)" })}`;

    const svg = `
      <svg viewBox="0 0 680 ${legendY + 18}" role="img" aria-label="Captured batch-size graphs and the padded static buffer used for this batch">
        ${g}
      </svg>`;

    const note = pad
      ? `The batch copies its ${B} sequences' token IDs and slot pointers into the static ${bucket}-slot buffers, fills ${pad} dummy slot${pad === 1 ? "" : "s"}, and calls <code>graphs[${bucket}].replay()</code>. The captured graph can't change shape, so padding is how a batch of ${B} reuses it.`
      : `A batch of ${B} matches a captured size exactly: copy inputs into the static buffers and call <code>graphs[${bucket}].replay()</code> with no padding.`;

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Batch size</div><div class="readout-v">${B}</div></div>
        <div class="readout-cell"><div class="readout-k">Graph replayed</div><div class="readout-v">graphs[${bucket}]</div></div>
        <div class="readout-cell"><div class="readout-k">Padding slots</div><div class="readout-v ${pad ? "is-warn" : "is-ok"}">${pad} of ${bucket}</div></div>
      </div>
      <div class="plate-note ${pad ? "is-warn" : "is-ok"}">${note}</div>`;

    const predict = predictBar(
      "Graphs exist for <code>B ∈ {1, 2, 4, 8, 16, 24, 32, 48, 64, 128}</code>. A decode batch of 11 arrives. What runs?",
      [
        { k: "new", label: "Capture a B = 11 graph" },
        { k: "16", label: "graphs[16] with 5 dummies" },
        { k: "128", label: "graphs[128]" },
      ],
      state.predicted,
      "16",
      "The smallest captured size that holds 11 is 16. Capturing mid-serving would bake new pointers and shapes, which is exactly what the bucket set avoids."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.05B</span><h4 class="lab-title">Batch-Size Buckets for Captured Graphs</h4>`,
      "",
      detent(
        BATCH_PRESETS.map((b) => ({ k: b, label: `B = ${b}` })),
        "batch",
        state.batch
      ),
      body,
      predict
    );

    bindClick(root, "batch", (v) => {
      state.batch = Number(v);
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      state.batch = 11;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 10.05C — Reading ncu Speed of Light and Warp Stalls
   ========================================================================= */
const NCU_KERNELS = [
  {
    k: "rms",
    label: "RMSNorm",
    mem: 89,
    comp: 14,
    stall: "Long Scoreboard",
    answer: "mem",
    why: "Memory above 75% with compute under 30% means HBM bandwidth is the wall, and Long Scoreboard confirms warps wait on global loads. Fix with fusion into neighbouring kernels, coalescing, or lower precision.",
  },
  {
    k: "flash",
    label: "flash_attn",
    mem: 38,
    comp: 84,
    stall: "Math Pipe Throttle",
    answer: "comp",
    why: "Compute above 75% with a saturated math pipe: the kernel is near peak, and only fewer FLOPs or lower-precision tensor cores help.",
  },
  {
    k: "tr",
    label: "transpose, tile[32][32]",
    mem: 31,
    comp: 9,
    stall: "Short Scoreboard",
    answer: "lat",
    why: "Both under 40% means neither pipe is busy. Short Scoreboard points at shared-memory waits: the 32-way bank conflict. Pad the tile to <code>[32][33]</code>.",
  },
  {
    k: "tiny",
    label: "sampling, 4 blocks",
    mem: 5,
    comp: 3,
    stall: "Long Scoreboard",
    answer: "lat",
    why: "Both bars are nearly empty: 4 blocks can't fill the SMs, so there are too few warps to hide memory latency. Launch more blocks or fold the op into a larger kernel.",
  },
];

registerWidget("ai-01-03-ncu", (root) => {
  const state = { k: "rms", predicted: null };

  function render() {
    const kern = NCU_KERNELS.find((x) => x.k === state.k);
    const X = (pct) => 150 + pct * 4.6;
    let g = "";
    [
      { label: "Memory SOL", v: kern.mem, y: 30 },
      { label: "Compute SOL", v: kern.comp, y: 70 },
    ].forEach((r) => {
      g += T(16, r.y + 15, r.label, { size: 11, weight: 600 });
      g += R(X(0), r.y, X(100) - X(0), 22, "var(--bone)", "var(--rule)");
      const hi = r.v > 75;
      g += R(X(0), r.y, X(r.v) - X(0), 22, hi ? "var(--rubric-soft)" : "var(--bone-recessed)", hi ? "var(--rubric)" : "var(--rule-strong)");
      g += T(X(100) + 8, r.y + 15, `${r.v}%`, { size: 11, weight: 600, fill: hi ? "var(--rubric)" : "var(--ink)" });
    });
    [40, 75].forEach((t) => {
      g += `<line x1="${X(t)}" y1="22" x2="${X(t)}" y2="104" stroke="var(--slate)" stroke-width="1" stroke-dasharray="3 3"/>`;
      g += T(X(t), 16, `${t}%`, { size: 9.5, anchor: "middle", fill: "var(--slate)" });
    });
    g += T(16, 132, "top warp stall:", { size: 10.5, fill: "var(--slate)" });
    g += T(150, 132, kern.stall, { size: 11, weight: 600 });

    const svg = `
      <svg viewBox="0 0 680 144" role="img" aria-label="Nsight Compute memory and compute speed-of-light bars with thresholds">
        ${g}
      </svg>`;

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">ncu</span>
        <span>${esc(`--set full --kernel-name regex:${kern.label.split(",")[0]} --launch-count 1`)}</span>
      </div>
      <div class="svg-stage">${svg}</div>`;

    const predict = predictBar(
      `Classify <code>${esc(kern.label)}</code> from its Speed of Light bars and top stall.`,
      [
        { k: "mem", label: "HBM-bandwidth-bound" },
        { k: "comp", label: "Compute-bound" },
        { k: "lat", label: "Latency-bound" },
      ],
      state.predicted,
      kern.answer,
      kern.why
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.05C</span><h4 class="lab-title">ncu Triage: Which Wall Is the Kernel Hitting?</h4>`,
      "",
      detent(NCU_KERNELS, "kern", state.k),
      body,
      predict
    );

    bindClick(root, "kern", (v) => {
      state.k = v;
      state.predicted = null;
      render();
    });
    bindClick(root, "pred", (v) => {
      state.predicted = v;
      render();
    });
  }

  render();
});

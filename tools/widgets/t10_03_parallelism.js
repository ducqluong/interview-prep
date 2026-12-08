import { registerWidget, esc } from "./widget_core.js";

/* Track 10, module 03: distributed parallelism and collectives (Plates 10.09–10.13) */

const MONO = 'font-family="var(--font-mono)"';

function tx(x, y, str, o = {}) {
  const size = o.size || 11;
  const anchor = o.anchor ? ` text-anchor="${o.anchor}"` : "";
  const weight = o.weight ? ` font-weight="${o.weight}"` : "";
  return `<text x="${x}" y="${y}" ${MONO} font-size="${size}"${anchor}${weight} fill="${o.fill || "var(--ink)"}">${esc(str)}</text>`;
}

function box(x, y, w, h, fill, stroke, extra = "") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1" ${extra}/>`;
}

function detent(attr, items, active) {
  return `<div class="detent-group">${items
    .map(
      ([id, label, disabled]) =>
        `<button type="button" data-${attr}="${esc(id)}" class="${String(active) === String(id) ? "is-active" : ""}"${disabled ? " disabled" : ""}>${esc(label)}</button>`
    )
    .join("")}</div>`;
}

function toggle(attr, checked, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr} ${checked ? "checked" : ""}>${label}</label>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predictBar(pred, P) {
  const ok = pred === P.answer;
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${P.prompt}</div>
      <div class="detent-group">${P.opts
        .map(([id, label]) => `<button type="button" data-pred="${id}" class="${pred === id ? (id === P.answer ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`)
        .join("")}</div>
    </div>
    ${pred ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${P.why}</div>` : ""}
  </div>`;
}

function plate({ code, title, controls = "", subbar = "", body, predict = "" }) {
  return `<div class="lab-plate">
    <div class="lab-header">
      <div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>
      ${controls ? `<div class="lab-controls">${controls}</div>` : ""}
    </div>
    ${subbar ? `<div class="lab-subbar">${subbar}</div>` : ""}
    <div class="lab-body">${body}</div>
    ${predict}
  </div>`;
}

function bind(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((el) => {
    el.addEventListener(el.tagName === "INPUT" ? "change" : "click", (e) => fn(el.dataset[attr], e));
  });
}

const fmt = (v, d = 1) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/* =========================================================================
   Plate 10.09A — Ring AllReduce: ReduceScatter then AllGather on 4 GPUs
   ========================================================================= */
function ringSnapshots() {
  let cells = [0, 1, 2, 3].map((g) => [0, 1, 2, 3].map(() => 1 << g));
  const snaps = [{ cells: cells.map((r) => r.slice()), sends: [], rs: true, s: 0 }];
  for (let st = 1; st <= 6; st++) {
    const rs = st <= 3;
    const s = rs ? st : st - 3;
    const next = cells.map((r) => r.slice());
    const sends = [];
    for (let g = 0; g < 4; g++) {
      const c = rs ? (g - s + 1 + 8) % 4 : (g + 2 - s + 8) % 4;
      const to = (g + 1) % 4;
      sends.push({ g, c, to });
      next[to][c] = rs ? next[to][c] | cells[g][c] : cells[g][c];
    }
    cells = next;
    snaps.push({ cells: cells.map((r) => r.slice()), sends, rs, s });
  }
  return snaps;
}
const RING = ringSnapshots();
const RING_LABELS = ["Start", "RS 1", "RS 2", "RS 3", "AG 1", "AG 2", "AG 3"];
const RING_NOTES = [
  "Each GPU holds its own full tensor B, split into chunks c0–c3. A cell lists the GPUs whose values are summed into it.",
  "ReduceScatter step 1: every GPU sends one chunk to its right neighbor, and the receiver adds it to its own copy. All four links carry data at once.",
  "Step 2: each GPU forwards the chunk it just added to, so every partial sum picks up one more GPU's values.",
  "After N − 1 = 3 steps each GPU owns one fully summed chunk: G0 has c1, G1 has c2, G2 has c3, G3 has c0. Each GPU has sent 3 × B/4.",
  "AllGather step 1: each GPU forwards a finished chunk. The receiver overwrites its stale copy; nothing is added.",
  "Step 2: finished chunks keep moving clockwise, one hop per step.",
  "Every GPU now holds all four summed chunks. Each GPU sent 6 × B/4 = 1.5 B, which is 2·(N − 1)/N·B for N = 4.",
];

function ringLabel(mask) {
  return [0, 1, 2, 3].filter((g) => mask & (1 << g)).join("+");
}

registerWidget("ai-03-01-ring", (root) => {
  const state = { step: 0, pred: null };

  function render() {
    const snap = RING[state.step];
    const sentFrom = new Set(snap.sends.map((x) => `${x.g}:${x.c}`));
    const recvAt = new Set(snap.sends.map((x) => `${x.to}:${x.c}`));
    let cells = "";
    for (let g = 0; g < 4; g++) {
      const y = 34 + g * 46;
      cells += tx(20, y + 23, `G${g}`, { weight: 600 });
      for (let c = 0; c < 4; c++) {
        const x = 70 + c * 104;
        const mask = snap.cells[g][c];
        const full = mask === 15;
        const got = recvAt.has(`${g}:${c}`);
        const fill = got ? "var(--rubric-soft)" : full ? "var(--ok-soft)" : "var(--bone-elevated)";
        const stroke = got ? "var(--rubric)" : full ? "var(--ok)" : "var(--rule-strong)";
        cells += box(x, y, 96, 36, fill, stroke);
        if (sentFrom.has(`${g}:${c}`)) cells += box(x + 3, y + 3, 90, 30, "none", "var(--ink)", 'stroke-dasharray="4 3"');
        cells += tx(x + 48, y + 23, ringLabel(mask), { anchor: "middle", weight: full ? 600 : "" });
      }
      const send = snap.sends.find((x) => x.g === g);
      cells += tx(500, y + 23, send ? `sends c${send.c} → G${send.to} (${snap.rs ? "add" : "copy"})` : "—", {
        fill: send ? "var(--ink-2)" : "var(--slate)",
      });
    }
    const svg = `<svg viewBox="0 0 720 230" role="img" aria-label="Four GPUs by four chunks, showing which GPUs are summed into each chunk">
      ${[0, 1, 2, 3].map((c) => tx(118 + c * 104, 24, `c${c}`, { anchor: "middle", fill: "var(--slate)", size: 10 })).join("")}
      ${tx(500, 24, "this step", { fill: "var(--slate)", size: 10 })}
      ${cells}
      ${tx(70, 222, "ring: G0 → G1 → G2 → G3 → G0", { fill: "var(--slate)", size: 10 })}
    </svg>`;
    const sent = state.step * 0.25;
    const owned = state.step === 0 ? "0 of 4" : state.step < 3 ? "0 of 4" : state.step === 3 ? "1 of 4" : `${state.step - 2} of 4`;
    const phase = state.step === 0 ? "not started" : snap.rs ? `ReduceScatter ${snap.s}/3` : `AllGather ${snap.s}/3`;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.09A</span>`,
      title: "Ring AllReduce = ReduceScatter + AllGather",
      controls: detent("st", RING_LABELS.map((l, i) => [i, l]), state.step),
      body: `
        <div class="formula-banner"><span>Volume per GPU = 2·(N − 1)/N·B = 1.5 B for N = 4</span><span class="formula-result">${fmt(sent, 2)} B sent so far</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Phase", phase],
          ["Sent per GPU", `${state.step} × B/4`],
          ["Fully summed chunks per GPU", owned, state.step >= 3 ? "is-ok" : ""],
        ])}
        <div class="plate-note ${state.step === 6 ? "is-ok" : ""}">${esc(RING_NOTES[state.step])}</div>`,
      predict: predictBar(state.pred, {
        prompt: "After the three ReduceScatter steps, which chunk does <code>G0</code> hold fully summed?",
        opts: [["c0", "c0"], ["c1", "c1"], ["c3", "c3"]],
        answer: "c1",
        why: "The chain that ends at G0 starts at G1 with <code>c1</code> and passes G1 → G2 → G3 → G0, adding one GPU per hop. GPU <code>i</code> ends with chunk <code>(i + 1) mod N</code>.",
      }),
    });

    bind(root, "st", (v) => {
      state.step = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.step = 3;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.09B — Parameter server vs ring: traffic on the busiest link
   ========================================================================= */
const PS_NS = [8, 64, 512];
const PS_B = 14; // GB of gradients per GPU (7B model, BF16)

registerWidget("ai-03-01-psring", (root) => {
  const state = { n: 8, pred: null };

  function nodes(cx, cy, r, star) {
    let out = "";
    const labels = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i < 7 ? `G${i}` : `G${state.n - 1}`));
    const pts = labels.map((_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 8;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
    if (star) {
      pts.slice(1).forEach(([x, y]) => (out += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--rubric)" stroke-width="1.4"/>`));
      out += box(cx - 15, cy - 9, 30, 18, "var(--rubric-soft)", "var(--rubric)");
      out += tx(cx, cy + 4, "G0", { anchor: "middle", size: 9, weight: 600 });
      pts.slice(1).forEach(([x, y], i) => {
        out += box((x - 15).toFixed(1), (y - 9).toFixed(1), 30, 18, "var(--bone-elevated)", "var(--rule-strong)");
        out += tx(x.toFixed(1), (y + 4).toFixed(1), i < 6 ? `G${i + 1}` : `G${state.n - 1}`, { anchor: "middle", size: 9 });
      });
    } else {
      pts.forEach(([x, y], i) => {
        const [nx, ny] = pts[(i + 1) % 8];
        out += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--ok)" stroke-width="1.4"/>`;
      });
      pts.forEach(([x, y], i) => {
        out += box((x - 15).toFixed(1), (y - 9).toFixed(1), 30, 18, "var(--bone-elevated)", "var(--ok)");
        out += tx(x.toFixed(1), (y + 4).toFixed(1), labels[i], { anchor: "middle", size: 9 });
      });
    }
    return out;
  }

  function render() {
    const N = state.n;
    const ps = 2 * (N - 1) * PS_B;
    const ring = (2 * (N - 1) * PS_B) / N;
    const scale = 300 / ps;
    const ringW = Math.max(2, ring * scale);
    const svg = `<svg viewBox="0 0 720 220" role="img" aria-label="Star and ring topologies with traffic bars">
      ${tx(95, 18, "parameter server", { anchor: "middle", fill: "var(--slate)", size: 10 })}
      ${tx(260, 18, "ring", { anchor: "middle", fill: "var(--slate)", size: 10 })}
      ${nodes(95, 112, 68, true)}
      ${nodes(260, 112, 68, false)}
      ${N > 8 ? tx(160, 212, `8 of ${N} GPUs drawn`, { anchor: "middle", fill: "var(--slate)", size: 10 }) : ""}
      ${tx(360, 58, `PS · GPU 0 link: ${fmt(ps)} GB`, { weight: 600, fill: "var(--rubric)" })}
      ${box(360, 66, 300, 24, "var(--rubric-soft)", "var(--rubric)")}
      ${tx(360, 132, `ring · each GPU: ${fmt(ring, 2)} GB`, { weight: 600, fill: "var(--ok)" })}
      ${box(360, 140, ringW.toFixed(1), 24, "var(--ok-soft)", "var(--ok)")}
      ${tx(360, 190, "same scale; B = 14 GB per GPU", { fill: "var(--slate)", size: 10 })}
    </svg>`;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.09B</span>`,
      title: "Parameter Server vs Ring: The Busiest Link",
      controls: detent("n", PS_NS.map((n) => [n, `N = ${n}`]), N),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["PS: GPU 0 sends + receives", `2(N−1)·B = ${fmt(ps)} GB`, "is-bad"],
          ["Ring: per GPU", `2(N−1)/N·B = ${fmt(ring, 2)} GB`, "is-ok"],
          ["Ring latency steps", `2(N−1) = ${2 * (N - 1)}`, N >= 64 ? "is-warn" : ""],
          ["Tree latency hops", `2·log2 N = ${2 * Math.log2(N)}`],
        ])}
        <div class="plate-note">The parameter server funnels <code>N − 1</code> incoming and outgoing copies through one link, so its traffic grows linearly with <code>N</code>. The ring caps every GPU at under <code>2B = 28 GB</code>. Its cost moves to hop count: <code>2(N − 1)</code> sequential steps, which is why NCCL switches to a tree for small tensors on large <code>N</code>.</div>`,
      predict: predictBar(state.pred, {
        prompt: "Grow the ring from <code>N = 8</code> to <code>N = 512</code>. What happens to the bytes each GPU sends?",
        opts: [["grow", "Grows ~64×"], ["flat", "Stays under 28 GB"], ["shrink", "Shrinks to B/N"]],
        answer: "flat",
        why: "Each GPU sends <code>2(N − 1)/N·B</code>, which climbs from 24.5 GB toward a ceiling of <code>2B = 28 GB</code>. What grows is the number of sequential hops, not the bytes.",
      }),
    });

    bind(root, "n", (v) => {
      state.n = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.n = 512;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.10A — DDP vs ZeRO-1/2/3: static bytes per GPU
   ========================================================================= */
const ZERO_PARTS = [
  { key: "w", label: "BF16 weights 2 B", bpp: 2, fill: "var(--rubric)", from: 3 },
  { key: "g", label: "BF16 grads 2 B", bpp: 2, fill: "var(--warn)", from: 2 },
  { key: "m", label: "FP32 master 4 B", bpp: 4, fill: "var(--ok)", from: 1 },
  { key: "a", label: "Adam m, v 8 B", bpp: 8, fill: "var(--slate)", from: 1 },
];
const ZERO_MODES = [
  { id: 0, label: "DDP", formula: "16", comm: "2Ψ: AllReduce of grads", note: "DDP replicates all 16 bytes per parameter on every rank and splits only the batch. Every rank runs the same AdamW step on all Ψ parameters." },
  { id: 1, label: "ZeRO-1", formula: "4 + 12/N", comm: "2Ψ: ReduceScatter grads + AllGather weights", note: "ZeRO-1 shards the 12 bytes of optimizer state (FP32 master + m + v). Each rank updates only its 1/N slice, then AllGathers the updated BF16 weights." },
  { id: 2, label: "ZeRO-2", formula: "2 + 14/N", comm: "2Ψ: ReduceScatter grads + AllGather weights", note: "ZeRO-2 also keeps only the owned gradient shard after ReduceScatter. The optimizer step sits between the two halves of the AllReduce, so traffic stays 2Ψ." },
  { id: 3, label: "ZeRO-3/FSDP", formula: "16/N", comm: "3Ψ: adds a forward AllGather of weights", note: "ZeRO-3 shards the BF16 weights too. Each layer's weights are AllGathered before forward and again before backward, which costs one extra Ψ (1.5× DDP)." },
];
const ZERO_MODELS = [
  { id: "7b", label: "7B · N = 8", psi: 7, n: 8 },
  { id: "70b", label: "70B · N = 64", psi: 70, n: 64 },
];

function zeroPerGpu(mode, model) {
  return ZERO_PARTS.map((p) => ({ ...p, gb: (p.bpp * model.psi) / (mode >= p.from ? model.n : 1) }));
}

registerWidget("ai-03-02-zero", (root) => {
  const state = { mode: 2, model: "7b", pred: null };

  function render() {
    const model = ZERO_MODELS.find((m) => m.id === state.model);
    const PX = 3; // px per GB; axis 0–160 GB
    let rows = "";
    ZERO_MODES.forEach((m, i) => {
      const y = 44 + i * 40;
      const parts = zeroPerGpu(m.id, model);
      const total = parts.reduce((s, p) => s + p.gb, 0);
      if (m.id === state.mode) rows += box(6, y - 6, 708, 34, "var(--bone-recessed)", "none");
      rows += tx(14, y + 15, m.label, { size: 10.5, weight: m.id === state.mode ? 600 : "" });
      let x = 110;
      for (const p of parts) {
        const w = Math.min(p.gb * PX, 590 - x);
        if (w > 0) rows += `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="22" fill="${p.fill}" stroke="var(--bone)" stroke-width="0.6"/>`;
        x += Math.max(0, w);
      }
      const clipped = total * PX > 480;
      rows += tx(598, y + 15, `${fmt(total)} GB${total > 80 ? " OOM" : ""}${clipped ? " »" : ""}`, {
        size: 10.5,
        fill: total > 80 ? "var(--rubric)" : "var(--ok)",
        weight: 600,
      });
    });
    const legend = ZERO_PARTS.map(
      (p, i) => `${box(14 + i * 176, 10, 10, 10, p.fill, "none")}${tx(30 + i * 176, 19, p.label, { size: 10, fill: "var(--ink-2)" })}`
    ).join("");
    const svg = `<svg viewBox="0 0 720 226" role="img" aria-label="Stacked per-GPU static memory bars for DDP and ZeRO stages">
      ${legend}
      ${rows}
      <line x1="350" y1="34" x2="350" y2="204" stroke="var(--rubric)" stroke-width="1.2" stroke-dasharray="5 3"/>
      ${tx(350, 218, "80 GB HBM", { anchor: "middle", fill: "var(--rubric)", size: 10 })}
      ${tx(110, 218, "0", { anchor: "middle", fill: "var(--slate)", size: 10 })}
      ${tx(590, 218, "160 GB", { anchor: "middle", fill: "var(--slate)", size: 10 })}
    </svg>`;
    const mode = ZERO_MODES[state.mode];
    const total = zeroPerGpu(state.mode, model).reduce((s, p) => s + p.gb, 0);

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.10A</span>`,
      title: "What Each ZeRO Stage Shards",
      controls: detent("mode", ZERO_MODES.map((m) => [m.id, m.label]), state.mode),
      subbar: detent("model", ZERO_MODELS.map((m) => [m.id, m.label]), state.model),
      body: `
        <div class="formula-banner"><span>${esc(mode.label)}: ${esc(mode.formula)} bytes/param × ${model.psi}B params, N = ${model.n}</span><span class="formula-result">${fmt(total)} GB per GPU</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Per GPU static state", `${fmt(total)} GB`, total > 80 ? "is-bad" : "is-ok"],
          ["Fits 80 GB H100?", total > 80 ? "No (OOM)" : "Yes", total > 80 ? "is-bad" : "is-ok"],
          ["Comm volume", mode.comm],
        ])}
        <div class="plate-note">${esc(mode.note)}</div>`,
      predict: predictBar(state.pred, {
        prompt: "70B on 64× 80 GB GPUs. What is the cheapest stage that fits?",
        opts: [["1", "ZeRO-1"], ["2", "ZeRO-2"], ["3", "ZeRO-3"]],
        answer: "3",
        why: "ZeRO-2 still keeps every BF16 weight on every GPU: 2 B × 70B = 140 GB before anything else, so it lands at 155.3 GB. Only sharding the weights (16/64 B/param = 17.5 GB) fits.",
      }),
    });

    bind(root, "mode", (v) => {
      state.mode = Number(v);
      render();
    });
    bind(root, "model", (v) => {
      state.model = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.model = "70b";
      state.mode = Number(v);
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.10B — FSDP prefetch: does the AllGather hide behind compute?
   ========================================================================= */
const FSDP_PRESETS = [
  { id: "nv4k", label: "4,096 tok · NVLink", tokens: 4096, bw: 450, link: "NVLink 450 GB/s" },
  { id: "nv512", label: "512 tok · NVLink", tokens: 512, bw: 450, link: "NVLink 450 GB/s" },
  { id: "eth4k", label: "4,096 tok · 25 GB/s", tokens: 4096, bw: 25, link: "Ethernet 25 GB/s" },
];

function fsdpSchedule(c, g, prefetch, layers = 4) {
  const ag = [];
  const f = [];
  for (let i = 0; i < layers; i++) {
    let agStart;
    if (!prefetch) agStart = i === 0 ? 0 : f[i - 1].end;
    else agStart = i === 0 ? 0 : Math.max(ag[i - 1].end, f[i - 1].start);
    ag.push({ start: agStart, end: agStart + g });
    const fStart = Math.max(i === 0 ? 0 : f[i - 1].end, ag[i].end);
    f.push({ start: fStart, end: fStart + c });
  }
  return { ag, f, total: f[layers - 1].end };
}

registerWidget("ai-03-02-fsdp", (root) => {
  const state = { preset: "nv4k", prefetch: true, pred: null };

  function render() {
    const p = FSDP_PRESETS.find((x) => x.id === state.preset);
    const c = (2 * 875e6 * p.tokens) / 500e12 * 1000; // ms
    const g = (1.75 / p.bw) * 1000; // ms
    const sch = fsdpSchedule(c, g, state.prefetch);
    const sc = 590 / sch.total;
    const X = (t) => (100 + t * sc).toFixed(1);
    const W = (a, b) => Math.max(1, (b - a) * sc).toFixed(1);
    let bars = "";
    sch.ag.forEach((s, i) => {
      bars += box(X(s.start), 34, W(s.start, s.end), 30, "var(--warn-soft)", "var(--warn)");
      if ((s.end - s.start) * sc >= 30) bars += tx(((s.start + s.end) / 2) * sc + 100, 53, `AG${i + 1}`, { anchor: "middle", size: 10 });
    });
    let prev = 0;
    sch.f.forEach((s, i) => {
      if ((s.start - prev) * sc >= 1.5) {
        bars += box(X(prev), 88, W(prev, s.start), 30, "var(--rubric-soft)", "var(--rubric)", 'stroke-dasharray="3 2"');
        if ((s.start - prev) * sc >= 36) bars += tx(((prev + s.start) / 2) * sc + 100, 107, "stall", { anchor: "middle", size: 10, fill: "var(--rubric)" });
      }
      bars += box(X(s.start), 88, W(s.start, s.end), 30, "var(--ok-soft)", "var(--ok)");
      if ((s.end - s.start) * sc >= 26) bars += tx(((s.start + s.end) / 2) * sc + 100, 107, `F${i + 1}`, { anchor: "middle", size: 10 });
      prev = s.end;
    });
    const svg = `<svg viewBox="0 0 720 150" role="img" aria-label="FSDP NCCL stream and compute stream timeline over four layers">
      ${tx(10, 53, "NCCL", { size: 10.5, fill: "var(--slate)" })}
      ${tx(10, 107, "compute", { size: 10.5, fill: "var(--slate)" })}
      ${bars}
      <line x1="100" y1="128" x2="690" y2="128" stroke="var(--rule-strong)" stroke-width="1"/>
      ${tx(100, 143, "0 ms", { size: 10, fill: "var(--slate)" })}
      ${tx(690, 143, `${fmt(sch.total)} ms`, { anchor: "end", size: 10, fill: "var(--slate)" })}
    </svg>`;
    const busy = (4 * c) / sch.total;
    const hidden = c >= g;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.10B</span>`,
      title: "FSDP Prefetch: AllGather Behind Compute",
      controls: detent("preset", FSDP_PRESETS.map((x) => [x.id, x.label]), state.preset),
      subbar: toggle("prefetch", state.prefetch, "Prefetch layer i + 1 while layer i computes"),
      body: `
        <div class="formula-banner"><span>compute ${fmt(c)} ms ${hidden ? "≥" : "&lt;"} AllGather ${fmt(g)} ms (1.75 GB ÷ ${esc(p.link)})</span><span class="formula-result">${hidden ? "hidden" : "exposed"}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Forward compute / layer", `${fmt(c)} ms`],
          ["AllGather / layer", `${fmt(g)} ms`],
          ["4 layers forward", `${fmt(sch.total)} ms`],
          ["Compute busy", `${fmt(busy * 100)}%`, busy > 0.9 ? "is-ok" : busy > 0.6 ? "is-warn" : "is-bad"],
        ])}
        <div class="plate-note ${!state.prefetch ? "is-warn" : hidden ? "is-ok" : "is-bad"}">${
          !state.prefetch
            ? "Without prefetch every layer waits for its own AllGather, so the gather time adds to every layer."
            : hidden
            ? "Layer i + 1's weights arrive while layer i computes. Only the first layer's gather is exposed."
            : "The gather moves the same 1.75 GB per layer no matter how few tokens there are. When it outlasts compute, the compute stream stalls every layer."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Shrink the microbatch from 4,096 to 512 tokens on NVLink. What happens?",
        opts: [["still", "Still hidden"], ["stall", "Compute stalls"], ["shrink", "AllGather shrinks too"]],
        answer: "stall",
        why: "Compute per layer drops 8× to 1.8 ms, but the AllGather still moves the full 1.75 GB of layer weights (3.9 ms). Weight traffic depends on the model, not the batch.",
      }),
    });

    bind(root, "preset", (v) => {
      state.preset = v;
      render();
    });
    bind(root, "prefetch", (_, e) => {
      state.prefetch = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.preset = "nv512";
      state.prefetch = true;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.11A — Megatron MLP: column-parallel A, row-parallel B
   ========================================================================= */
const MEG_D = 8192;
const MEG_DFF = 28672;
const MEG_TOK = 4096;

registerWidget("ai-03-03-megatron", (root) => {
  const state = { mode: "meg", t: 2, pred: null };

  function lane(y, r, naive) {
    const T = state.t;
    let s = "";
    s += tx(16, y - 6, `GPU ${r}`, { size: 10, fill: "var(--slate)" });
    s += box(16, y, 120, 60, "var(--bone-elevated)", "var(--rule-strong)");
    s += tx(76, y + 24, naive ? `X_${r} cols` : "X replicated", { anchor: "middle" });
    s += tx(76, y + 42, naive ? `${MEG_TOK}×${MEG_D / T}` : `${MEG_TOK}×${MEG_D}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    s += box(160, y, 150, 60, "var(--bone-elevated)", "var(--ink)");
    s += tx(235, y + 24, naive ? `partial X_${r}·A_${r}` : `X·A_${r}`, { anchor: "middle" });
    s += tx(235, y + 42, naive ? `A_${r} ${MEG_D / T}×${MEG_DFF}` : `A_${r} ${MEG_D}×${MEG_DFF / T}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    s += box(370, y, 56, 60, naive ? "var(--warn-soft)" : "var(--ok-soft)", naive ? "var(--warn)" : "var(--ok)");
    s += tx(398, y + 26, "σ", { anchor: "middle", size: 13 });
    s += tx(398, y + 44, naive ? "full" : "local", { anchor: "middle", size: 9.5, fill: "var(--slate)" });
    s += box(440, y, 150, 60, "var(--bone-elevated)", "var(--ink)");
    s += tx(515, y + 24, `Z_${r}·B_${r}`, { anchor: "middle" });
    s += tx(515, y + 42, `B_${r} ${MEG_DFF / T}×${MEG_D}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    s += box(650, y, 100, 60, "var(--bone-elevated)", "var(--rule-strong)");
    s += tx(700, y + 24, "Y", { anchor: "middle", weight: 600 });
    s += tx(700, y + 42, `${MEG_TOK}×${MEG_D}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    for (const [a, b] of [[136, 160], [310, 370], [426, 440], [590, 650]]) {
      s += `<line x1="${a}" y1="${y + 30}" x2="${b}" y2="${y + 30}" stroke="var(--rule-strong)" stroke-width="1.2"/>`;
    }
    return s;
  }

  function arBar(x, label) {
    return `${box(x, 26, 36, 148, "var(--rubric-soft)", "var(--rubric)")}${tx(x + 18, 96, "AR", { anchor: "middle", weight: 600, fill: "var(--rubric)" })}${tx(x + 18, 112, label, { anchor: "middle", size: 10, fill: "var(--rubric)" })}`;
  }

  function render() {
    const naive = state.mode === "naive";
    const T = state.t;
    const svg = `<svg viewBox="0 0 760 210" role="img" aria-label="Two GPU lanes computing an MLP block with AllReduce bars">
      ${lane(30, 0, naive)}
      ${lane(110, 1, naive)}
      ${naive ? arBar(322, "#1") : ""}
      ${arBar(602, naive ? "#2" : "#1")}
      ${T > 2 ? tx(16, 200, `GPUs 2–${T - 1}: same lane, own slices`, { size: 10, fill: "var(--slate)" }) : ""}
    </svg>`;
    const mb = (n) => fmt((MEG_TOK * n * 2) / 1e6);
    const syncs = naive ? 2 : 1;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.11A</span>`,
      title: "Splitting Y = σ(XA)B Across GPUs",
      controls: detent("mode", [["naive", "Row-split A (naive)"], ["meg", "Column → row (Megatron)"]], state.mode),
      subbar: detent("t", [2, 4, 8].map((t) => [t, `T = ${t}`]), T),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["AllReduces per MLP (forward)", String(syncs), naive ? "is-bad" : "is-ok"],
          ["AllReduce payloads", naive ? `${mb(MEG_DFF)} MB + ${mb(MEG_D)} MB` : `${mb(MEG_D)} MB`],
          ["Weights per GPU", `1/${T} of A and B`],
        ])}
        <div class="plate-note ${naive ? "is-bad" : "is-ok"}">${
          naive
            ? "Splitting A by rows leaves each GPU with a partial sum of XA. Because σ(U₁ + U₂) ≠ σ(U₁) + σ(U₂), the GPUs must AllReduce the wide 4,096 × 28,672 tensor before σ, then again after B."
            : "Splitting A by columns gives each GPU whole, disjoint columns of XA, so the element-wise σ runs locally. B is split by matching rows, and ZB = Z₁B₁ + Z₂B₂ needs one AllReduce (sum) at the end."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "In the column-parallel split, why can <code>σ</code> run without any communication?",
        opts: [["elem", "σ is element-wise on whole columns"], ["linear", "σ is linear"], ["nccl", "NCCL already summed XA"]],
        answer: "elem",
        why: "Each GPU owns complete columns of <code>XA</code>, not partial sums. An element-wise function on a complete column needs nothing from other GPUs.",
      }),
    });

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "t", (v) => {
      state.t = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "meg";
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.11B — TP AllReduce on the critical path, and Sequence Parallelism
   ========================================================================= */
const TP_LINKS = [
  { id: "nvl", label: "NVLink ~400 GB/s", bw: 400 },
  { id: "ib", label: "400G IB ~45 GB/s", bw: 45 },
  { id: "eth", label: "100G Eth ~11 GB/s", bw: 11 },
];
const TP_PAYLOAD_MB = (4096 * 8192 * 2) / 1e6; // 67.1 MB
const TP_TRAFFIC_MB = 2 * 1.75 * TP_PAYLOAD_MB; // two AllReduces per layer, T = 8
const TP_COMPUTE_MS = (2 * 875e6 * 4096) / 8 / 500e12 * 1000; // 1.79 ms
const LN_ACTS_MB = (10 * 4096 * 8192) / 1e6; // 335.5 MB replicated

registerWidget("ai-03-03-tpcomm", (root) => {
  const state = { link: "nvl", sp: false, pred: null };

  function render() {
    const L = TP_LINKS.find((x) => x.id === state.link);
    const comm = TP_TRAFFIC_MB / L.bw; // MB / (GB/s) = ms
    const total = TP_COMPUTE_MS + comm;
    const sc = 590 / total;
    const segs = [
      ["attn", TP_COMPUTE_MS / 2, "c"],
      ...(state.sp ? [["RS", comm / 4, "m"], ["AG", comm / 4, "m"]] : [["AllReduce", comm / 2, "m"]]),
      ["MLP", TP_COMPUTE_MS / 2, "c"],
      ...(state.sp ? [["RS", comm / 4, "m"], ["AG", comm / 4, "m"]] : [["AllReduce", comm / 2, "m"]]),
    ];
    let x = 100;
    let bars = "";
    for (const [name, ms, kind] of segs) {
      const w = ms * sc;
      bars += box(x.toFixed(1), 34, w.toFixed(1), 30, kind === "c" ? "var(--ok-soft)" : "var(--rubric-soft)", kind === "c" ? "var(--ok)" : "var(--rubric)");
      if (w >= name.length * 6.4 + 6) bars += tx((x + w / 2).toFixed(1), 53, name, { anchor: "middle", size: 10 });
      x += w;
    }
    const lnMb = state.sp ? LN_ACTS_MB / 8 : LN_ACTS_MB;
    const svg = `<svg viewBox="0 0 720 170" role="img" aria-label="One-layer forward timeline and LayerNorm activation memory bar">
      ${tx(10, 53, "1 layer", { size: 10.5, fill: "var(--slate)" })}
      ${bars}
      ${tx(100, 80, "0", { size: 10, fill: "var(--slate)" })}
      ${tx(690, 80, `${fmt(total, 2)} ms`, { anchor: "end", size: 10, fill: "var(--slate)" })}
      ${tx(10, 124, "LN acts", { size: 10.5, fill: "var(--slate)" })}
      ${box(100, 108, ((lnMb / LN_ACTS_MB) * 400).toFixed(1), 24, state.sp ? "var(--ok-soft)" : "var(--warn-soft)", state.sp ? "var(--ok)" : "var(--warn)")}
      ${tx(((lnMb / LN_ACTS_MB) * 400 + 108).toFixed(1), 125, `${fmt(lnMb)} MB per GPU`, { size: 10.5 })}
      ${tx(100, 156, state.sp ? "LayerNorm/Dropout on S/T tokens" : "LayerNorm/Dropout replicated on all T", { size: 10, fill: "var(--slate)" })}
    </svg>`;
    const stall = comm / total;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.11B</span>`,
      title: "TP AllReduce on the Critical Path, and SP",
      controls: detent("link", TP_LINKS.map((x) => [x.id, x.label]), state.link),
      subbar: toggle("sp", state.sp, "Sequence Parallelism (ReduceScatter + AllGather)"),
      body: `
        <div class="formula-banner"><span>2 × 2(T − 1)/T × 67.1 MB = ${fmt(TP_TRAFFIC_MB, 0)} MB ÷ ${L.bw} GB/s, T = 8, 4,096 tokens</span><span class="formula-result">${fmt(comm, 2)} ms</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Compute / layer", `${fmt(TP_COMPUTE_MS, 2)} ms`],
          ["TP comm / layer", `${fmt(comm, 2)} ms`],
          ["Time stalled on TP", `${fmt(stall * 100)}%`, stall < 0.3 ? "is-ok" : stall < 0.8 ? "is-warn" : "is-bad"],
          ["LN/Dropout acts per GPU", `${fmt(lnMb)} MB`, state.sp ? "is-ok" : ""],
        ])}
        <div class="plate-note ${stall > 0.5 ? "is-bad" : ""}">${
          state.sp
            ? "SP splits each AllReduce into a ReduceScatter along S and an AllGather. Together they move the same 2(T − 1)/T × M bytes, so the timeline does not change, but LayerNorm and Dropout now hold only S/T tokens."
            : "Each AllReduce blocks the next LayerNorm, so its time adds directly to the layer. On NVLink that is about a quarter of the step; across nodes the GPUs mostly wait."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Turn on Sequence Parallelism. What happens to TP communication per layer?",
        opts: [["double", "Doubles"], ["same", "Unchanged"], ["half", "Halves"]],
        answer: "same",
        why: "An AllReduce is a ReduceScatter plus an AllGather. SP runs those two halves on either side of LayerNorm instead of back to back, so bytes moved are identical and activations shrink by T.",
      }),
    });

    bind(root, "link", (v) => {
      state.link = v;
      render();
    });
    bind(root, "sp", (_, e) => {
      state.sp = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.sp = true;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.11C — GQA ceiling: 8 KV heads across T GPUs
   ========================================================================= */
registerWidget("ai-03-03-gqa", (root) => {
  const state = { t: 8, pred: null };

  function render() {
    const T = state.t;
    const HQ = 64;
    const HKV = 8;
    const colW = Math.min(88, Math.floor(736 / T));
    const kvPer = HKV / T;
    let cols = "";
    for (let r = 0; r < T; r++) {
      const x = 12 + r * colW;
      const w = colW - 6;
      cols += tx(x + w / 2, 20, `G${r}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
      cols += box(x, 28, w, 30, "var(--bone-elevated)", "var(--rule-strong)");
      cols += tx(x + w / 2, 47, `q×${HQ / T}`, { anchor: "middle", size: 10 });
      if (kvPer >= 1) {
        for (let k = 0; k < kvPer; k++) {
          const head = r * kvPer + k;
          cols += box(x, 68 + k * 28, w, 24, "var(--ok-soft)", "var(--ok)");
          cols += tx(x + w / 2, 84 + k * 28, `kv${head}`, { anchor: "middle", size: 10 });
        }
      } else {
        const head = Math.floor(r * kvPer);
        cols += box(x, 68, w, 24, "var(--rubric-soft)", "var(--rubric)");
        cols += tx(x + w / 2, 84, `kv${head}`, { anchor: "middle", size: 10, weight: 600, fill: "var(--rubric)" });
      }
    }
    const svg = `<svg viewBox="0 0 760 140" role="img" aria-label="Query and KV heads assigned to each tensor-parallel GPU">
      ${cols}
      ${tx(12, 132, kvPer >= 1 ? `${HKV} KV heads split evenly, each stored once` : "each KV head stored on 2 GPUs", {
        size: 10.5,
        fill: kvPer >= 1 ? "var(--ok)" : "var(--rubric)",
      })}
    </svg>`;
    const shrink = Math.min(T, HKV);

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.11C</span>`,
      title: "GQA Ceiling: TP Degree vs 8 KV Heads",
      controls: detent("t", [4, 8, 16].map((t) => [t, `T = ${t}`]), T),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Query heads / GPU", `${HQ} / ${T} = ${HQ / T}`],
          ["KV heads / GPU", kvPer >= 1 ? `${HKV} / ${T} = ${kvPer}` : "1 (replicated)", kvPer >= 1 ? "" : "is-bad"],
          ["KV cache per GPU", `1/${shrink} of total`, kvPer >= 1 ? "is-ok" : "is-warn"],
          ["KV copies in the node", kvPer >= 1 ? "1×" : "2×", kvPer >= 1 ? "is-ok" : "is-bad"],
        ])}
        <div class="plate-note ${kvPer >= 1 ? "" : "is-bad"}">${
          kvPer >= 1
            ? "Attention heads are independent, so each GPU runs softmax on its own heads with no communication. Query heads and KV heads both divide evenly."
            : "A KV head cannot be split, so T = 16 gives each GPU one KV head and every head is stored twice. Per-GPU KV cache stops shrinking at T = 8 while the node's total KV HBM doubles."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Llama-3 70B has <code>H_kv = 8</code>. What happens at <code>T = 16</code>?",
        opts: [["half", "Each GPU gets half a head"], ["dup", "Each KV head lives on 2 GPUs"], ["fail", "TP refuses to launch"]],
        answer: "dup",
        why: "Heads are the unit of sharding, and 16 GPUs cannot split 8 heads. Each GPU still needs one KV head for its 4 query heads, so pairs of GPUs hold the same head: 2× KV HBM for no gain.",
      }),
    });

    bind(root, "t", (v) => {
      state.t = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.t = 16;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.12A — GPipe vs 1F1B schedule (p = 4, forward 1 slot, backward 2)
   ========================================================================= */
function pipeSchedule(p, m, kind) {
  const DUR = { F: 1, B: 2 };
  const orders = [];
  for (let s = 0; s < p; s++) {
    const ops = [];
    if (kind === "gpipe") {
      for (let i = 1; i <= m; i++) ops.push(["F", i]);
      for (let i = 1; i <= m; i++) ops.push(["B", i]);
    } else {
      let f = 1;
      let b = 1;
      const warm = Math.min(p - s - 1, m);
      for (let k = 0; k < warm; k++) ops.push(["F", f++]);
      while (f <= m) {
        ops.push(["F", f++]);
        ops.push(["B", b++]);
      }
      while (b <= m) ops.push(["B", b++]);
    }
    orders.push(ops);
  }
  const done = {};
  const free = new Array(p).fill(0);
  const idx = new Array(p).fill(0);
  const cells = [];
  let moved = true;
  while (moved) {
    moved = false;
    for (let s = 0; s < p; s++) {
      while (idx[s] < orders[s].length) {
        const [k, i] = orders[s][idx[s]];
        const dep = k === "F" ? (s === 0 ? 0 : done[`F${s - 1}.${i}`]) : s === p - 1 ? done[`F${s}.${i}`] : done[`B${s + 1}.${i}`];
        if (dep === undefined) break;
        const start = Math.max(free[s], dep);
        const end = start + DUR[k];
        done[`${k}${s}.${i}`] = end;
        free[s] = end;
        cells.push({ s, k, i, start, end });
        idx[s]++;
        moved = true;
      }
    }
  }
  const peak = orders.map((ops) => {
    let live = 0;
    let max = 0;
    for (const [k] of ops) {
      live += k === "F" ? 1 : -1;
      max = Math.max(max, live);
    }
    return max;
  });
  return { cells, total: Math.max(...free), peak };
}

registerWidget("ai-03-04-pipeline", (root) => {
  const state = { kind: "1f1b", m: 8, pred: null };
  const P = 4;

  function render() {
    const sch = pipeSchedule(P, state.m, state.kind);
    const cw = Math.min(26, Math.floor(600 / sch.total));
    let grid = "";
    for (let s = 0; s < P; s++) {
      const y = 30 + s * 40;
      grid += tx(10, y + 20, `Stage ${s}`, { size: 10.5, fill: "var(--slate)" });
      grid += box(80, y, sch.total * cw, 30, "var(--bone-recessed)", "var(--rule)", 'stroke-dasharray="3 3"');
    }
    for (const c of sch.cells) {
      const x = 80 + c.start * cw;
      const y = 30 + c.s * 40;
      const w = (c.end - c.start) * cw;
      const f = c.k === "F";
      grid += box(x, y, w, 30, f ? "var(--bone-elevated)" : "var(--rubric-soft)", f ? "var(--ink)" : "var(--rubric)");
      grid += tx(x + w / 2, y + 19, `${c.k}${c.i}`, { anchor: "middle", size: cw < 22 ? 9 : 10, fill: f ? "var(--ink)" : "var(--rubric)" });
    }
    const svg = `<svg viewBox="0 0 700 200" role="img" aria-label="Pipeline schedule grid for four stages">
      ${grid}
      ${tx(80, 194, "0", { size: 10, fill: "var(--slate)" })}
      ${tx(80 + sch.total * cw, 194, `${sch.total} slots`, { anchor: "end", size: 10, fill: "var(--slate)" })}
    </svg>`;
    const m = state.m;
    const bubble = (P - 1) / (P - 1 + m);
    const measured = 1 - (3 * m) / sch.total;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.12A</span>`,
      title: "GPipe vs 1F1B: Same Bubble, Different Memory",
      controls: detent("kind", [["gpipe", "GPipe"], ["1f1b", "1F1B"]], state.kind),
      subbar: `${detent("m", [4, 8].map((x) => [x, `m = ${x} microbatches`]), m)}<span class="lab-toggle">p = 4 stages · F = 1 slot · B = 2 slots</span>`,
      body: `
        <div class="formula-banner"><span>bubble = (p − 1)/(p − 1 + m) = 3/${3 + m}</span><span class="formula-result">${fmt(bubble * 100)}% idle</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Step time", `${sch.total} slots = 3 × (m + p − 1)`],
          ["Idle share (measured)", `${fmt(measured * 100)}%`],
          ["Stage 0 peak activations", `${sch.peak[0]} microbatches`, sch.peak[0] > P ? "is-bad" : "is-ok"],
        ])}
        <div class="plate-note">${
          state.kind === "gpipe"
            ? `GPipe runs all ${m} forwards before any backward, so Stage 0 holds activations for all ${m} microbatches at once: O(m) memory.`
            : `1F1B runs p − s − 1 warmup forwards on stage s, then alternates one forward and one backward. Each backward frees its activations, so Stage 0 never holds more than p = 4.`
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Switch from GPipe to 1F1B at <code>m = 8</code>. What happens to the bubble?",
        opts: [["less", "Shrinks"], ["same", "Stays the same"], ["more", "Grows"]],
        answer: "same",
        why: "Both schedules need p − 1 slots to fill and drain the pipe, so the bubble is (p − 1)/(p − 1 + m) either way. 1F1B only reorders work to cut Stage 0's live activations from 8 to 4.",
      }),
    });

    bind(root, "kind", (v) => {
      state.kind = v;
      render();
    });
    bind(root, "m", (v) => {
      state.m = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.m = 8;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.12B — Context Parallelism: contiguous vs zig-zag causal load
   ========================================================================= */
const CP_FILLS = ["var(--rubric-soft)", "var(--ok-soft)", "var(--warn-soft)", "var(--bone-recessed)"];
const CP_STROKES = ["var(--rubric)", "var(--ok)", "var(--warn)", "var(--slate)"];

registerWidget("ai-03-04-cpzigzag", (root) => {
  const state = { mode: "contig", pred: null };

  function owner(block) {
    return state.mode === "contig" ? Math.floor(block / 2) : Math.min(block, 7 - block);
  }

  function render() {
    const C = 26;
    const X0 = 50;
    const Y0 = 30;
    let grid = "";
    const work = [0, 0, 0, 0];
    for (let i = 0; i < 8; i++) {
      const g = owner(i);
      work[g] += i + 0.5;
      grid += tx(10, Y0 + i * C + 17, `G${g}`, { size: 10, fill: CP_STROKES[g], weight: 600 });
      for (let j = 0; j <= i; j++) {
        const x = X0 + j * C;
        const y = Y0 + i * C;
        if (j < i) grid += box(x, y, C, C, CP_FILLS[g], "var(--rule)");
        else grid += `<path d="M${x} ${y}L${x} ${y + C}L${x + C} ${y + C}Z" fill="${CP_FILLS[g]}" stroke="var(--rule)" stroke-width="1"/>`;
      }
    }
    const maxW = 14;
    let bars = "";
    work.forEach((w, g) => {
      const y = 40 + g * 46;
      bars += tx(330, y + 16, `G${g}`, { size: 10.5, weight: 600, fill: CP_STROKES[g] });
      bars += box(360, y, ((w / maxW) * 260).toFixed(1), 24, CP_FILLS[g], CP_STROKES[g]);
      bars += tx(((w / maxW) * 260 + 368).toFixed(1), y + 16, `${fmt((w / 32) * 100)}%`, { size: 10.5 });
    });
    const svg = `<svg viewBox="0 0 720 260" role="img" aria-label="Causal attention block triangle colored by owning GPU, with per-GPU work bars">
      ${tx(X0, 20, "query blocks (rows) × key blocks", { size: 10, fill: "var(--slate)" })}
      ${grid}
      ${tx(X0, 252, "block = 16k tokens, S = 128k", { size: 10, fill: "var(--slate)" })}
      ${tx(330, 24, "share of causal attention FLOPs", { size: 10, fill: "var(--slate)" })}
      ${bars}
    </svg>`;
    const ratio = Math.min(...work) / Math.max(...work);

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.12B</span>`,
      title: "Context Parallelism: Balancing Causal Work",
      controls: detent("mode", [["contig", "Contiguous chunks"], ["zig", "Zig-zag blocks"]], state.mode),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["GPU 0 owns", state.mode === "contig" ? "[0..32k)" : "[0..16k) + [112k..128k)"],
          ["Least / most loaded GPU", ratio === 1 ? "1 : 1" : `1 : ${fmt(1 / ratio, 0)}`, ratio === 1 ? "is-ok" : "is-bad"],
          ["Ring steps", "P_cp = 4"],
        ])}
        <div class="plate-note ${ratio === 1 ? "is-ok" : "is-bad"}">${
          ratio === 1
            ? "Each GPU pairs an early block with a late block: (r + ½) + (7 − r + ½) = 8 block units for every r. All four finish each ring step together."
            : "Row i of the triangle has i + ½ blocks of work, so the GPU holding the first 32k tokens does 2 units while the GPU holding the last 32k does 14. Every ring step waits for G3."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Contiguous sharding of a 128k causal sequence on 4 GPUs. GPU 0's attention work is what fraction of GPU 3's?",
        opts: [["eq", "Equal"], ["half", "1/2"], ["seventh", "1/7"]],
        answer: "seventh",
        why: "GPU 0's queries see only the first 32k keys (2 block units); GPU 3's see all 128k (14 units). 2/14 = 1/7.",
      }),
    });

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "contig";
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.12C — Expert Parallelism: hot expert, capacity factor
   ========================================================================= */
const MOE_MODES = [
  { id: "bal", label: "Balanced router" },
  { id: "hot", label: "Collapsed router" },
  { id: "cap", label: "Collapsed + capacity 1.25×" },
];
const MOE_TOTAL = 1120; // token-to-expert assignments in one MoE layer
const MOE_CAP = 175; // 1.25 × (1120 / 8)

function moeLoads(mode) {
  const routed = mode === "bal" ? new Array(8).fill(140) : [96, 96, 96, 448, 96, 96, 96, 96];
  const done = routed.map((n) => (mode === "cap" ? Math.min(n, MOE_CAP) : n));
  return { routed, done };
}

registerWidget("ai-03-04-moe", (root) => {
  const state = { mode: "hot", pred: null };

  function render() {
    const { routed, done } = moeLoads(state.mode);
    const gpu = [0, 1, 2, 3].map((g) => done[2 * g] + done[2 * g + 1]);
    const dropped = routed.reduce((s, n, i) => s + n - done[i], 0);
    const PX = 0.3125;
    const base = 186;
    let bars = "";
    for (let e = 0; e < 8; e++) {
      const g = Math.floor(e / 2);
      const x = 40 + g * 170 + (e % 2) * 62;
      const h = done[e] * PX;
      const hot = routed[e] > 140;
      bars += box(x, (base - h).toFixed(1), 50, h.toFixed(1), hot ? "var(--rubric-soft)" : "var(--ok-soft)", hot ? "var(--rubric)" : "var(--ok)");
      if (routed[e] > done[e]) {
        const h2 = routed[e] * PX;
        bars += box(x, (base - h2).toFixed(1), 50, (h2 - h).toFixed(1), "none", "var(--rubric)", 'stroke-dasharray="4 3"');
        bars += tx(x + 25, (base - h2 - 4).toFixed(1), `−${routed[e] - done[e]}`, { anchor: "middle", size: 10, fill: "var(--rubric)" });
      } else {
        bars += tx(x + 25, (base - h - 4).toFixed(1), String(done[e]), { anchor: "middle", size: 10 });
      }
      bars += tx(x + 25, base + 14, `E${e}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    }
    for (let g = 0; g < 4; g++) {
      const busiest = gpu[g] === Math.max(...gpu) && state.mode !== "bal";
      bars += tx(40 + g * 170 + 56, base + 30, `GPU ${g} · ${gpu[g]}`, { anchor: "middle", size: 10.5, weight: 600, fill: busiest ? "var(--rubric)" : "var(--ink)" });
    }
    const capY = base - MOE_CAP * PX;
    const svg = `<svg viewBox="0 0 720 226" role="img" aria-label="Tokens routed to eight experts on four GPUs">
      ${bars}
      ${state.mode === "cap" ? `<line x1="30" y1="${capY}" x2="700" y2="${capY}" stroke="var(--warn)" stroke-width="1.2" stroke-dasharray="5 3"/>${tx(700, capY - 4, "capacity 175", { anchor: "end", size: 10, fill: "var(--warn)" })}` : ""}
      <line x1="30" y1="${base}" x2="700" y2="${base}" stroke="var(--rule-strong)" stroke-width="1"/>
    </svg>`;
    const wait = Math.max(...gpu) - Math.min(...gpu);
    const notes = {
      bal: "With an auxiliary load-balancing loss the router spreads 1,120 assignments evenly: 140 per expert, 280 per GPU. Every GPU reaches the combine AllToAll together.",
      hot: "Expert 3 now takes 40% of assignments (448), so GPU 1 does 544 token slots while the others do 192. The combine AllToAll cannot finish until GPU 1 does.",
      cap: "Capacity 1.25 × 140 = 175 caps Expert 3's buffer. Its other 273 assignments are dropped and pass through the residual path, which bounds GPU 1 at 271 slots.",
    };

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.12C</span>`,
      title: "Expert Parallelism: Hot Expert Straggler",
      controls: detent("mode", MOE_MODES.map((m) => [m.id, m.label]), state.mode),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Slowest GPU", `${Math.max(...gpu)} token slots`, state.mode === "hot" ? "is-bad" : state.mode === "cap" ? "is-warn" : "is-ok"],
          ["Others wait at combine", `${wait} slots`, wait > 200 ? "is-bad" : wait > 0 ? "is-warn" : "is-ok"],
          ["Dropped assignments", String(dropped), dropped ? "is-warn" : ""],
        ])}
        <div class="plate-note ${state.mode === "hot" ? "is-bad" : state.mode === "cap" ? "is-warn" : "is-ok"}">${esc(notes[state.mode])}</div>`,
      predict: predictBar(state.pred, {
        prompt: "With the collapsed router, what do GPUs 0, 2 and 3 do after their experts finish?",
        opts: [["go", "Continue to the next layer"], ["wait", "Wait at the combine AllToAll"], ["steal", "Take GPU 1's tokens"]],
        answer: "wait",
        why: "Combine is a collective: every GPU needs its tokens' outputs back from every expert, including Expert 3 on GPU 1. The fast GPUs idle until the straggler finishes.",
      }),
    });

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "hot";
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.13A — Diagnose an NCCL incident from per-rank evidence
   ========================================================================= */
const NCCL_CAUSES = [
  ["asym", "Asymmetric collective"],
  ["tcp", "Silent TCP fallback"],
  ["iface", "Wrong bootstrap iface"],
  ["cong", "Congestion / straggler"],
];
const NCCL_SCEN = [
  {
    id: "asym",
    label: "Hang at SeqNum 4812",
    rank: (r) => (r === 19 ? ["4811", "bad"] : ["4812", ""]),
    foot: "nvidia-smi 100% · TENSOR_ACTIVE 0%",
    read: [["nvidia-smi util", "100%"], ["TENSOR_ACTIVE", "0%"], ["Transport", "NET/IB"], ["Watchdog", "timeout 600 s"]],
    symptom: "Every GPU shows 100% utilization, yet no steps complete. The watchdog aborts WorkNCCL(SeqNum=4812, ALLREDUCE) after 600,000 ms.",
    fix: "The Flight Recorder dump shows 31 ranks waiting in collective 4812 while rank 19 stopped at 4811: rank 19 skipped an AllReduce in an if-branch or died on a Python exception. The others spin-wait, which nvidia-smi counts as busy. Fix the divergent control flow.",
  },
  {
    id: "tcp",
    label: "Collectives at 1–2 GB/s",
    rank: () => ["9120", ""],
    foot: "NCCL INFO: NET/Socket · busbw 1.6 GB/s",
    read: [["nvidia-smi util", "100%"], ["TENSOR_ACTIVE", "low"], ["Transport", "NET/Socket"], ["Bus bandwidth", "1.6 GB/s"]],
    symptom: "No hang: every rank advances together, but each collective runs about 30× slower than the fabric allows.",
    fix: "NCCL could not open the RDMA NICs and fell back to host TCP sockets. NCCL_DEBUG=INFO shows NET/Socket instead of NET/IB. Set NCCL_IB_HCA and check the /dev/infiniband mount and the IPC_LOCK ulimit inside the container.",
  },
  {
    id: "iface",
    label: "Hangs at init on 2 nodes",
    rank: () => ["init", "warn"],
    foot: "bootstrap iface: docker0 · 1-node run OK",
    read: [["nvidia-smi util", "0%"], ["Collectives run", "0"], ["1-node run", "works"], ["Bootstrap iface", "docker0"]],
    symptom: "The same job works on one node and hangs immediately at NCCL init on two or more.",
    fix: "NCCL bound its bootstrap to a local, non-routable interface (docker0), or jumbo frames are dropped mid-path. Set NCCL_SOCKET_IFNAME to the data NIC, match MTU end to end, and open the ephemeral ports.",
  },
  {
    id: "cong",
    label: "Intermittent timeout under load",
    rank: (r) => (r === 13 ? ["slow", "warn"] : ["ok", ""]),
    foot: "pause/drop counters rising · r13 throttled",
    read: [["Fails", "only under heavy load"], ["NIC pause frames", "rising"], ["r13 SM clock", "70% of peak"], ["Transport", "NET/IB"]],
    symptom: "The job usually runs at full speed, then times out now and then when traffic peaks.",
    fix: "RoCE congestion drops or pauses packets, or one throttled GPU straggles. Check ethtool -S pause and drop counters on the NICs and per-rank clocks in DCGM or nsys, then fix ECN tuning or cordon the slow GPU.",
  },
];

registerWidget("ai-03-05-ncclhang", (root) => {
  const state = { scen: "asym", pred: null };

  function render() {
    const sc = NCCL_SCEN.find((s) => s.id === state.scen);
    let grid = "";
    for (let n = 0; n < 4; n++) {
      const y = 22 + n * 38;
      grid += tx(8, y + 19, `node ${n}`, { size: 10, fill: "var(--slate)" });
      for (let i = 0; i < 8; i++) {
        const r = n * 8 + i;
        const [val, cls] = sc.rank(r);
        const fill = cls === "bad" ? "var(--rubric-soft)" : cls === "warn" ? "var(--warn-soft)" : "var(--bone-elevated)";
        const stroke = cls === "bad" ? "var(--rubric)" : cls === "warn" ? "var(--warn)" : "var(--rule-strong)";
        grid += box(64 + i * 84, y, 78, 30, fill, stroke);
        grid += tx(64 + i * 84 + 39, y + 19, `r${r} ${val}`, { anchor: "middle", size: 10, weight: cls ? 600 : "" });
      }
    }
    const svg = `<svg viewBox="0 0 740 192" role="img" aria-label="Last collective sequence number per rank across four nodes">
      ${grid}
      ${tx(64, 182, sc.foot, { size: 10.5, fill: "var(--ink-2)" })}
    </svg>`;
    const answered = state.pred !== null;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.13A</span>`,
      title: "Reading a 32-Rank NCCL Incident",
      controls: detent("scen", NCCL_SCEN.map((s) => [s.id, s.label]), state.scen),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts(sc.read)}
        <div class="plate-note ${answered ? "is-ok" : ""}">${esc(answered ? sc.fix : sc.symptom)}</div>`,
      predict: predictBar(state.pred, {
        prompt: "Which root cause fits this evidence?",
        opts: NCCL_CAUSES,
        answer: sc.id,
        why: esc(sc.fix.split(". ")[0] + "."),
      }),
    });

    bind(root, "scen", (v) => {
      state.scen = v;
      state.pred = null;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.13B — Xid triage: software bug or dead hardware
   ========================================================================= */
const XID_ROWS = [
  { codes: [31], name: "Xid 31", cat: "software bug", catCls: "ok", act: "fix kernel / model code", meaning: "GPU memory page fault (MMU fault)", auto: "none: hardware is usually fine" },
  { codes: [48, 63, 64, 95], name: "Xid 48 / 63 / 64 / 95", cat: "HBM ECC hardware", catCls: "bad", act: "cordon, reset to remap row", meaning: "uncorrectable double-bit ECC / row-remap failure", auto: "NPD / DCGM taints and cordons" },
  { codes: [74], name: "Xid 74", cat: "NVLink fabric", catCls: "bad", act: "drain + reboot", meaning: "NVLink error", auto: "NPD / DCGM taints and cordons" },
  { codes: [79], name: "Xid 79", cat: "off the PCIe bus", catCls: "bad", act: "cordon, cold reboot", meaning: "GPU has fallen off the bus", auto: "cordon immediately" },
];

registerWidget("ai-03-05-xid", (root) => {
  const state = { xid: 31, exhausted: false, pred: null };

  function render() {
    const sel = XID_ROWS.findIndex((r) => r.codes.includes(state.xid));
    const row = XID_ROWS[sel];
    let s = "";
    XID_ROWS.forEach((r, i) => {
      const y = 30 + i * 40;
      const on = i === sel;
      const stroke = on ? (r.catCls === "ok" ? "var(--ok)" : "var(--rubric)") : "var(--rule)";
      const fill = on ? (r.catCls === "ok" ? "var(--ok-soft)" : "var(--rubric-soft)") : "var(--bone-elevated)";
      const ink = on ? "var(--ink)" : "var(--slate)";
      const act = on && r.codes[0] === 48 && state.exhausted ? "RMA: remap pool exhausted" : r.act;
      s += box(14, y, 170, 28, on ? "var(--bone)" : "var(--bone-elevated)", on ? "var(--ink)" : "var(--rule)");
      s += tx(24, y + 18, r.name, { size: 10.5, fill: ink, weight: on ? 600 : "" });
      s += box(260, y, 180, 28, fill, stroke);
      s += tx(270, y + 18, r.cat, { size: 10.5, fill: ink });
      s += box(516, y, 190, 28, fill, stroke);
      s += tx(526, y + 18, act, { size: 10.5, fill: ink, weight: on ? 600 : "" });
      const lc = on ? stroke : "var(--rule)";
      s += `<line x1="184" y1="${y + 14}" x2="256" y2="${y + 14}" stroke="${lc}" stroke-width="${on ? 1.6 : 1}" ${on ? 'marker-end="url(#ai-03-05-xid-arr)"' : ""}/>`;
      s += `<line x1="440" y1="${y + 14}" x2="512" y2="${y + 14}" stroke="${lc}" stroke-width="${on ? 1.6 : 1}" ${on ? 'marker-end="url(#ai-03-05-xid-arr)"' : ""}/>`;
    });
    const svg = `<svg viewBox="0 0 720 196" role="img" aria-label="Xid code to fault category to action">
      <defs>
        <marker id="ai-03-05-xid-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
        </marker>
      </defs>
      ${tx(14, 18, "dmesg code", { size: 10, fill: "var(--slate)" })}
      ${tx(260, 18, "root cause", { size: 10, fill: "var(--slate)" })}
      ${tx(516, 18, "action", { size: 10, fill: "var(--slate)" })}
      ${s}
    </svg>`;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.13B</span>`,
      title: "Xid Triage: Your Bug or Dead Hardware?",
      controls: detent("xid", [31, 48, 63, 64, 95, 74, 79].map((c) => [c, `Xid ${c}`]), state.xid),
      subbar: toggle("exh", state.exhausted, "Row-remapping pool exhausted (ECC codes)"),
      body: `
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Meaning", row.meaning],
          ["Category", row.catCls === "ok" ? "software" : "hardware", row.catCls === "ok" ? "is-ok" : "is-bad"],
          ["Cluster automation", row.auto],
        ])}
        <div class="plate-note ${row.catCls === "ok" ? "is-ok" : "is-bad"}">${
          row.catCls === "ok"
            ? "An MMU fault means a kernel touched an address it does not own: an out-of-bounds index or a bad pointer. Cordoning the node would only move the bug to the next node."
            : row.codes[0] === 48
            ? state.exhausted
              ? "Each GPU has a limited pool of spare HBM rows. Once it is used up, a reset can no longer remap the bad row, so the board must be replaced."
              : "A double-bit error is uncorrectable: the data in that row is corrupt. A GPU reset remaps the row to a spare, so cordon first, then reset."
            : row.codes[0] === 74
            ? "A bad NVLink or NVSwitch lane breaks intra-node collectives. Drain the node and reboot; replace the board if the error recurs."
            : "The host can no longer see the GPU at all. Only a cold reboot or host replacement brings it back, so cordon at once to stop new Pods landing there."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "One rank logs <code>Xid 31</code> right after a model-code deploy. Cordon the node?",
        opts: [["rma", "Yes, cordon and RMA"], ["code", "No, fix the code"], ["reset", "Reset to remap rows"]],
        answer: "code",
        why: "Xid 31 is a GPU page fault from an illegal memory access in your kernel or model code. The hardware is usually fine, and the same code will fault on any node.",
      }),
    });

    bind(root, "xid", (v) => {
      state.xid = Number(v);
      render();
    });
    bind(root, "exh", (_, e) => {
      state.exhausted = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.xid = 31;
      render();
    });
  }
  render();
});

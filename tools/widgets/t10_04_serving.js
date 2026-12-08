import { registerWidget, esc } from "./widget_core.js";

/* Track 10, module 04: LLM inference serving and optimization (Plates 10.14–10.18) */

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

function line(x1, y1, x2, y2, stroke, extra = "") {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1" ${extra}/>`;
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

/* Llama-3 70B GQA on 4× H100 (TP = 4), the running example of this module */
const KV_BYTES_PER_TOK = 2 * 80 * 8 * 128 * 2; // 327,680 B = 320 KiB
const PREFILL_FLOPS = 2000e12; // 4 × 500 TFLOP/s effective
const prefillMs = (params, tokens) => ((2 * params * tokens) / PREFILL_FLOPS) * 1000;

/* =========================================================================
   Plate 10.14A — Decode on the H100 roofline, capped by KV capacity
   ========================================================================= */
const RIDGE = 989 / 3.35; // ≈ 295 FLOPs/byte
const ROOF_BS = [1, 15, 64, 120, 295];
const ROOF_CTX = [
  { id: "4k", label: "avg seq 4,096", bmax: 120 },
  { id: "32k", label: "avg seq 32,768", bmax: 15 },
];

registerWidget("ai-04-01-roofline", (root) => {
  const state = { b: 64, ctx: "4k", prefill: false, pred: null };

  function render() {
    const ctx = ROOF_CTX.find((c) => c.id === state.ctx);
    if (state.b > ctx.bmax) state.b = ctx.bmax;
    const B = state.b;
    const PX = (ai) => 70 + Math.log10(ai) * 124;
    const PY = (tf) => 210 - Math.log10(tf) * 63;
    const att = Math.min(989, 3.35 * B);
    const stepMs = Math.max(140 / 13.4, ((2 * 70e9 * B) / (4 * 989e12)) * 1000);
    let ticks = "";
    ["1", "10", "100", "1k", "10k", "100k"].forEach((l, i) => {
      ticks += line(70 + i * 124, 210, 70 + i * 124, 214, "var(--rule-strong)");
      ticks += tx(70 + i * 124, 226, l, { anchor: "middle", size: 10, fill: "var(--slate)" });
    });
    ["1", "10", "100", "1000"].forEach((l, i) => {
      ticks += tx(62, 214 - i * 63, l, { anchor: "end", size: 10, fill: "var(--slate)" });
    });
    const roof = `<polyline points="${PX(1)},${PY(3.35).toFixed(1)} ${PX(RIDGE).toFixed(1)},${PY(989).toFixed(1)} ${PX(1e5)},${PY(989).toFixed(1)}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`;
    const pt = (ai, tf, cls, label) =>
      `${box((PX(ai) - 5).toFixed(1), (PY(tf) - 5).toFixed(1), 10, 10, cls, cls)}${tx((PX(ai) + 9).toFixed(1), (PY(tf) + 16).toFixed(1), label, { size: 10.5, fill: cls, weight: 600 })}`;
    const svg = `<svg viewBox="0 0 720 240" role="img" aria-label="Log-log roofline with the decode batch point">
      ${line(70, 210, 690, 210, "var(--rule-strong)")}
      ${line(70, 20, 70, 210, "var(--rule-strong)")}
      ${ticks}
      ${roof}
      ${line(PX(RIDGE).toFixed(1), PY(989).toFixed(1), PX(RIDGE).toFixed(1), 210, "var(--rule)", 'stroke-dasharray="3 3"')}
      ${tx((PX(RIDGE) + 6).toFixed(1), 200, "ridge 295", { size: 10, fill: "var(--slate)" })}
      ${tx(76, 30, "TFLOP/s per GPU", { size: 10, fill: "var(--slate)" })}
      ${tx(690, 202, "FLOPs/byte", { anchor: "end", size: 10, fill: "var(--slate)" })}
      ${pt(B, att, att < 989 ? "var(--rubric)" : "var(--ok)", `decode B = ${B}`)}
      ${state.prefill ? pt(32768, 989, "var(--ok)", "prefill 32k") : ""}
    </svg>`;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.14A</span>`,
      title: "Decode on the Roofline, Capped by KV Memory",
      controls: detent("b", ROOF_BS.map((b) => [b, `B = ${b}`, b > ctx.bmax]), B),
      subbar: `${detent("ctx", ROOF_CTX.map((c) => [c.id, c.label]), state.ctx)}${toggle("pf", state.prefill, "Show a 32k-token prefill")}`,
      body: `
        <div class="formula-banner"><span>AI ≈ 2 × 70e9 × B FLOPs ÷ 140e9 bytes = B FLOPs/byte</span><span class="formula-result">${B} FLOPs/byte</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Attainable / GPU", `${fmt(att, att < 10 ? 2 : 0)} of 989 TFLOP/s`, att < 989 ? "is-warn" : "is-ok"],
          ["Tensor cores busy", `${fmt((att / 989) * 100)}%`],
          ["Step time (4× H100)", `${fmt(stepMs)} ms`],
          ["Decode throughput", `${fmt((B / stepMs) * 1000, 0)} tok/s`],
          ["KV cap B_max", `${ctx.bmax} sequences`],
        ])}
        <div class="plate-note">Every decode step streams all 140 GB of weights from HBM: 140 GB ÷ 13.4 TB/s ≈ 10.4 ms whether the batch holds 1 sequence or 120. Throughput therefore grows with B, but 150 GiB of KV cache at 320 KiB per token caps B at ${ctx.bmax} sequences for this length, far left of the ridge.</div>`,
      predict: predictBar(state.pred, {
        prompt: "Raise the decode batch from 1 to 64 on 4× H100. What happens to the weight-streaming step time?",
        opts: [["more", "About 64× longer"], ["same", "About the same, ~10.4 ms"], ["less", "About 64× shorter"]],
        answer: "same",
        why: "The step is bound by reading 140 GB of weights once. 64 sequences reuse that one read, so arithmetic intensity rises from 1 to 64 FLOPs/byte while step time stays near 10.4 ms.",
      }),
    });

    bind(root, "b", (v) => {
      state.b = Number(v);
      render();
    });
    bind(root, "ctx", (v) => {
      state.ctx = v;
      render();
    });
    bind(root, "pf", (_, e) => {
      state.prefill = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.ctx = "4k";
      state.b = 64;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.14B — Continuous batching scheduler on a 10-block KV pool
   ========================================================================= */
const KV_STEPS = [
  {
    t: 9,
    blocks: ["A", "A", "A", "B", "B", "B", "B", "C", "C", ""],
    waiting: "D (3 blocks)",
    action: "A, B, C decode; 1 block free",
    note: "A paged KV pool of 10 blocks, 16 tokens each. A holds 3 blocks, B 4, C 2. D waits for 3 free blocks.",
  },
  {
    t: 10,
    blocks: ["", "", "", "B", "B", "B", "B", "C", "C", ""],
    freed: [0, 1, 2],
    waiting: "D (3 blocks)",
    action: "A emits EOS, frees 3 blocks",
    note: "The scheduler runs every iteration. The moment A emits EOS its 3 blocks return to the pool, so 4 are free. A static batch would hold A's slot until B finished.",
  },
  {
    t: 11,
    blocks: ["D", "D", "D", "B", "B", "B", "B", "C", "C", ""],
    added: [0, 1, 2],
    waiting: "empty",
    action: "admit D; B, C decode + D prefill",
    note: "D joins at the very next iteration. Its prefill runs in the same forward pass as B and C's decode tokens.",
  },
  {
    t: 12,
    blocks: ["D", "D", "D", "B", "B", "B", "B", "C", "C", "B"],
    added: [9],
    waiting: "E (2 blocks)",
    action: "B crosses 16 tokens, takes last block",
    note: "B's 65th token starts a new 16-token block, which takes the last free block. E arrives and must wait.",
  },
  {
    t: 13,
    blocks: ["C", "", "", "B", "B", "B", "B", "C", "C", "B"],
    freed: [1, 2],
    added: [0],
    waiting: "D (recompute), E",
    action: "C needs a block: preempt D (LIFO)",
    note: "C needs a block with 0 free, so the scheduler preempts the most recently admitted sequence, D. D's 3 blocks are freed, C takes one, 2 stay free, and D re-queues for recompute ahead of E.",
  },
];

registerWidget("ai-04-01-kvsched", (root) => {
  const state = { step: 0, pred: null };

  function render() {
    const s = KV_STEPS[state.step];
    const used = s.blocks.filter(Boolean).length;
    const cells = s.blocks
      .map((b, i) => {
        const cls = ["byte-cell", (s.added || []).includes(i) ? "is-selected" : "", (s.freed || []).includes(i) ? "is-end-marker" : ""].filter(Boolean).join(" ");
        const lbl = (s.added || []).includes(i) ? "new" : (s.freed || []).includes(i) ? "freed" : "";
        return `<div class="${cls}"><span class="byte-addr">blk ${i}</span><span class="byte-hex">${b || "·"}</span><span class="byte-lbl">${lbl}</span></div>`;
      })
      .join("");
    const running = [...new Set(s.blocks.filter(Boolean))].sort().map((x) => `${x}(${s.blocks.filter((y) => y === x).length})`).join(" ");

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.14B</span>`,
      title: "Iteration-Level Scheduling on a 10-Block KV Pool",
      controls: detent("st", KV_STEPS.map((x, i) => [i, `t = ${x.t}`]), state.step),
      body: `
        <div class="active-code-strip"><span class="step-badge">t = ${s.t}</span><span>${esc(s.action)}</span></div>
        <div class="byte-strip-wrap"><div class="byte-strip" style="grid-template-columns: repeat(10, minmax(44px, 1fr)); min-width: 460px;">${cells}</div></div>
        ${readouts([
          ["Running (blocks)", running],
          ["Waiting queue", s.waiting],
          ["Blocks used", `${used} / 10`, used === 10 ? "is-bad" : ""],
          ["Free blocks", String(10 - used), 10 - used === 0 ? "is-bad" : "is-ok"],
        ])}
        <div class="plate-note ${state.step === 4 ? "is-warn" : ""}">${esc(s.note)}</div>`,
      predict: predictBar(state.pred, {
        prompt: "At <code>t = 13</code>, C needs a new block and 0 are free. Under LIFO preemption, who is evicted?",
        opts: [["B", "B (largest)"], ["C", "C (the requester)"], ["D", "D (newest)"]],
        answer: "D",
        why: "LIFO evicts the most recently admitted sequence, which has the least sunk work. D arrived at t = 11; freeing its 3 blocks lets C grow and leaves 2 free.",
      }),
    });

    bind(root, "st", (v) => {
      state.step = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.step = 4;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.14C — Chunked prefill: the per-step token budget
   ========================================================================= */
const CHUNK_MODES = [
  { id: "none", label: "No chunking", budget: 0, stepMs: 2300 },
  { id: "256", label: "T_budget 256", budget: 256, stepMs: 25 },
  { id: "512", label: "T_budget 512", budget: 512, stepMs: 45 },
  { id: "2048", label: "T_budget 2,048", budget: 2048, stepMs: 150 },
];
const PROMPT = 32768;
const DECODERS = 50;

function chunkPlan(m) {
  if (!m.budget) return { chunk: PROMPT, steps: 1, ttft: m.stepMs };
  const chunk = m.budget - DECODERS;
  const steps = Math.ceil(PROMPT / chunk);
  return { chunk, steps, ttft: steps * m.stepMs };
}

registerWidget("ai-04-01-chunked", (root) => {
  const state = { mode: "512", pred: null };

  function render() {
    const m = CHUNK_MODES.find((x) => x.id === state.mode);
    const plan = chunkPlan(m);
    const SPAN = 4200;
    const X = (ms) => 110 + (ms / SPAN) * 590;
    let pre = "";
    let dec = "";
    for (let k = 0; k < plan.steps; k++) {
      const a = k * m.stepMs;
      const b = Math.min((k + 1) * m.stepMs, plan.ttft);
      pre += `<rect x="${X(a).toFixed(1)}" y="34" width="${Math.max(0.6, X(b) - X(a)).toFixed(1)}" height="26" fill="${k % 2 ? "var(--ok)" : "var(--ok-soft)"}" stroke="none"/>`;
      if (m.budget) dec += line(X(b).toFixed(1), 92, X(b).toFixed(1), 116, "var(--ink-2)");
    }
    if (!m.budget) {
      dec += box(X(0), 92, (X(plan.ttft) - X(0)).toFixed(1), 24, "var(--rubric-soft)", "var(--rubric)", 'stroke-dasharray="4 3"');
      dec += tx(X(plan.ttft / 2).toFixed(1), 108, "decode frozen 2,300 ms", { anchor: "middle", size: 10.5, fill: "var(--rubric)" });
    }
    for (let t = plan.ttft + 15; t <= SPAN; t += 15) dec += line(X(t).toFixed(1), 92, X(t).toFixed(1), 116, "var(--rule-strong)");
    let axis = "";
    for (let s = 0; s <= 4; s++) axis += tx(X(s * 1000).toFixed(1), 146, `${s} s`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    const svg = `<svg viewBox="0 0 720 156" role="img" aria-label="Prefill chunks and decode token ticks over four seconds">
      ${tx(10, 52, "prefill 32k", { size: 10.5, fill: "var(--slate)" })}
      ${tx(10, 109, "50 decoders", { size: 10.5, fill: "var(--slate)" })}
      ${pre}
      ${dec}
      ${line(X(plan.ttft).toFixed(1), 24, X(plan.ttft).toFixed(1), 124, "var(--rubric)", 'stroke-dasharray="4 3"')}
      ${tx(Math.min(X(plan.ttft) + 4, 700).toFixed(1), 20, `TTFT ${fmt(plan.ttft / 1000, 2)} s`, { anchor: X(plan.ttft) > 600 ? "end" : "start", size: 10, fill: "var(--rubric)", weight: 600 })}
      ${line(110, 130, 700, 130, "var(--rule-strong)")}
      ${axis}
    </svg>`;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.14C</span>`,
      title: "Chunked Prefill: Picking the Token Budget",
      controls: detent("mode", CHUNK_MODES.map((x) => [x.id, x.label]), state.mode),
      body: `
        <div class="formula-banner"><span>${
          m.budget ? `steps = ⌈32,768 ÷ (${m.budget} − 50)⌉ = ⌈32,768 ÷ ${plan.chunk}⌉` : "one 32,768-token prefill step, 2 × 70e9 × 32,768 ÷ 2,000 TFLOP/s"
        }</span><span class="formula-result">${plan.steps} step${plan.steps > 1 ? "s" : ""}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Prefill tokens / step", fmt(plan.chunk, 0)],
          ["Decode wait / step", `~${fmt(m.stepMs, 0)} ms`, m.stepMs > 1000 ? "is-bad" : m.stepMs > 100 ? "is-warn" : "is-ok"],
          ["Long-prompt TTFT", `≈ ${fmt(plan.ttft / 1000, 2)} s`],
        ])}
        <div class="plate-note ${m.budget ? "" : "is-bad"}">${
          m.budget
            ? `Each step gives 1 token to each of the 50 decoders and spends the other ${plan.chunk} on the next slice of the prompt, in one fused forward pass. Step latencies are the lesson's estimates, so TTFT is approximate.`
            : "The whole prompt runs as one 2.3-second step, so every decoding user's next token waits 2,300 ms instead of 15 ms."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Raise <code>T_budget</code> from 512 to 2,048. What happens?",
        opts: [["both", "TTFT and TPOT both drop"], ["ttft", "TTFT drops, TPOT rises"], ["tpot", "TTFT rises, TPOT drops"]],
        answer: "ttft",
        why: "Bigger chunks finish the prompt in 17 steps instead of 71 (≈ 2.6 s vs 3.2 s), but each fused step takes ~150 ms instead of ~45 ms, and every decoder waits that long per token.",
      }),
    });

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "2048";
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.15A — Layer-wise pipelined KV transfer, prefill → decode
   ========================================================================= */
const XFER_LINKS = [
  { id: "nvl", label: "NVLink 450 GB/s", bw: 450 },
  { id: "rdma", label: "400G RDMA 45 GB/s", bw: 45 },
  { id: "e100", label: "100G Eth 11 GB/s", bw: 11 },
  { id: "e25", label: "25G Eth 3.1 GB/s", bw: 3.125 },
];
const XFER_PROMPTS = [
  { id: "4k", label: "4,096-token prompt", tokens: 4096 },
  { id: "32k", label: "32,768-token prompt", tokens: 32768 },
];

registerWidget("ai-04-02-kvpipe", (root) => {
  const state = { link: "rdma", prompt: "32k", pipe: true, pred: null };

  function render() {
    const L = XFER_LINKS.find((x) => x.id === state.link);
    const P = XFER_PROMPTS.find((x) => x.id === state.prompt);
    const kvGB = (P.tokens * KV_BYTES_PER_TOK) / 1e9;
    const pre = prefillMs(70e9, P.tokens);
    const tc = pre / 80;
    const tx1 = (kvGB / 80 / L.bw) * 1000;
    const full = (kvGB / L.bw) * 1000;
    const xs = [];
    let prevEnd = state.pipe ? 0 : pre;
    for (let i = 0; i < 80; i++) {
      const start = state.pipe ? Math.max((i + 1) * tc, prevEnd) : prevEnd;
      xs.push([start, start + tx1]);
      prevEnd = start + tx1;
    }
    const end = prevEnd;
    const exposed = end - pre;
    const sc = 590 / end;
    let rows = "";
    for (let i = 0; i < 80; i++) {
      rows += `<rect x="${(110 + i * tc * sc).toFixed(2)}" y="30" width="${Math.max(0.5, tc * sc).toFixed(2)}" height="26" fill="${i % 2 ? "var(--slate)" : "var(--rule-strong)"}" stroke="none"/>`;
      const [a, b] = xs[i];
      rows += `<rect x="${(110 + a * sc).toFixed(2)}" y="76" width="${Math.max(0.5, (b - a) * sc).toFixed(2)}" height="26" fill="${i % 2 ? "var(--rubric)" : "var(--rubric-soft)"}" stroke="none"/>`;
    }
    const svg = `<svg viewBox="0 0 720 150" role="img" aria-label="Prefill layers and KV transfer layers on one timeline">
      ${tx(10, 47, "prefill", { size: 10.5, fill: "var(--slate)" })}
      ${tx(10, 93, "KV send", { size: 10.5, fill: "var(--slate)" })}
      ${rows}
      ${line((110 + pre * sc).toFixed(1), 24, (110 + pre * sc).toFixed(1), 112, "var(--ink)", 'stroke-dasharray="3 3"')}
      ${line(110, 120, 700, 120, "var(--rule-strong)")}
      ${tx(110, 136, "0", { size: 10, fill: "var(--slate)" })}
      ${tx(700, 136, `${fmt(end, 0)} ms`, { anchor: "end", size: 10, fill: "var(--slate)" })}
      ${tx(700, 20, `exposed after prefill: ${fmt(exposed)} ms`, { anchor: "end", size: 10.5, weight: 600, fill: exposed > 100 ? "var(--rubric)" : "var(--ok)" })}
    </svg>`;
    const bound = tx1 > tc;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.15A</span>`,
      title: "Hiding the KV Transfer Layer by Layer",
      controls: detent("link", XFER_LINKS.map((x) => [x.id, x.label]), state.link),
      subbar: `${detent("prompt", XFER_PROMPTS.map((x) => [x.id, x.label]), state.prompt)}${toggle("pipe", state.pipe, "Layer-wise pipelining")}`,
      body: `
        <div class="formula-banner"><span>per layer: send ${fmt(tx1, 2)} ms vs prefill ${fmt(tc, 2)} ms</span><span class="formula-result">${bound ? "link-bound" : "compute-bound"}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["KV cache (320 KiB/tok)", `${fmt(kvGB, 2)} GB`],
          ["Prefill (80 layers)", `${fmt(pre, 0)} ms`],
          ["Full transfer", `${fmt(full)} ms`],
          ["Added to TTFT", `${fmt(exposed)} ms`, exposed < 30 ? "is-ok" : exposed < 300 ? "is-warn" : "is-bad"],
        ])}
        <div class="plate-note ${!state.pipe ? "is-warn" : bound ? "is-bad" : "is-ok"}">${
          !state.pipe
            ? "The decode worker waits for all 80 layers to finish prefill, then for the whole KV cache to cross the link: the full transfer adds to TTFT."
            : bound
            ? "Each layer's KV takes longer to send than the next layer takes to compute, so sends queue up behind each other. Pipelining hides only 79 layers' worth of compute; the rest is exposed."
            : "Layer i's KV ships while layer i + 1 computes. Every send finishes before the next layer does, so only the last layer's send is exposed."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "32k prompt over 400 Gb/s RDMA with layer-wise pipelining. How much does the KV transfer add to TTFT?",
        opts: [["full", "≈ 239 ms (all of it)"], ["last", "≈ 3 ms (last layer)"], ["zero", "0 ms"]],
        answer: "last",
        why: "One layer's KV (134 MB) takes about 3 ms at 45 GB/s, while one layer of prefill takes about 29 ms. Every send but the final layer's overlaps compute.",
      }),
    });

    bind(root, "link", (v) => {
      state.link = v;
      render();
    });
    bind(root, "prompt", (v) => {
      state.prompt = v;
      render();
    });
    bind(root, "pipe", (_, e) => {
      state.pipe = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.link = "rdma";
      state.prompt = "32k";
      state.pipe = true;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.15B — Sizing the xP : yD pool ratio
   ========================================================================= */
const PD_LOADS = [
  { id: "rag", label: "RAG 8,000 in / 200 out", pin: 8000, out: 200 },
  { id: "cot", label: "Reasoning 500 in / 4,000 out", pin: 500, out: 4000 },
];
const DECODE_TPS = 64 / 0.015; // 4,267 output tok/s per decode replica

registerWidget("ai-04-02-pdratio", (root) => {
  const state = { load: "rag", fleet: 13, pred: null };

  function render() {
    const w = PD_LOADS.find((x) => x.id === state.load);
    const p = prefillMs(70e9, w.pin) / 1000;
    const d = w.out / DECODE_TPS;
    const F = state.fleet;
    const x = Math.max(1, Math.min(F - 1, Math.round((F * p) / (p + d))));
    const y = F - x;
    const tput = Math.min(x / p, y / d);
    const mx = Math.max(p, d);
    let sq = "";
    for (let i = 0; i < F; i++) {
      const isP = i < x;
      sq += box(20 + i * 24, 118, 20, 20, isP ? "var(--warn-soft)" : "var(--ok-soft)", isP ? "var(--warn)" : "var(--ok)");
      sq += tx(30 + i * 24, 132, isP ? "P" : "D", { anchor: "middle", size: 9.5 });
    }
    const svg = `<svg viewBox="0 0 720 160" role="img" aria-label="Prefill and decode work per request and the fleet split">
      ${tx(20, 22, `prefill: ${fmt(p, 3)} P-replica-s / req`, { size: 10.5 })}
      ${box(20, 28, ((p / mx) * 660).toFixed(1), 20, "var(--warn-soft)", "var(--warn)")}
      ${tx(20, 70, `decode: ${fmt(d, 3)} D-replica-s / req`, { size: 10.5 })}
      ${box(20, 76, Math.max(2, (d / mx) * 660).toFixed(1), 20, "var(--ok-soft)", "var(--ok)")}
      ${sq}
      ${tx(20, 154, `fleet of ${F} TP=4 replicas: ${x}P : ${y}D`, { size: 10.5, weight: 600 })}
    </svg>`;
    const ratio = p >= d ? `${fmt(p / d, 1)}P : 1D` : `1P : ${fmt(d / p, 1)}D`;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.15B</span>`,
      title: "Sizing the xP : yD Pool Ratio",
      controls: detent("load", PD_LOADS.map((l) => [l.id, l.label]), state.load),
      subbar: detent("fleet", [13, 28].map((n) => [n, `fleet ${n} replicas`]), F),
      body: `
        <div class="formula-banner"><span>prefill 2 × 70e9 × ${fmt(w.pin, 0)} ÷ 2,000 TFLOP/s vs decode ${fmt(w.out, 0)} ÷ 4,267 tok/s</span><span class="formula-result">${ratio}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Per P replica", `${fmt(1 / p)} req/s`],
          ["Per D replica", `${fmt(1 / d)} req/s`],
          ["Fleet split", `${x}P : ${y}D`],
          ["Fleet goodput ceiling", `${fmt(tput)} req/s`],
        ])}
        <div class="plate-note">${
          state.load === "rag"
            ? "Long prompts and short answers make prefill 12× the work of decode. A 1:1 split would leave the decode pool about 92% idle."
            : "Short prompts and long chains of thought flip the balance: decode needs about 27 replicas for every prefill replica."
        } The fleet split rounds F × p/(p + d) and keeps at least one replica in each pool.</div>`,
      predict: predictBar(state.pred, {
        prompt: "RAG traffic (8,000 in, 200 out) on a 1:1 P:D split. Which pool sits mostly idle?",
        opts: [["p", "Prefill"], ["d", "Decode"], ["none", "Neither"]],
        answer: "d",
        why: "Each request needs 0.56 s of prefill but only 0.047 s of decode. With equal pools, decode is busy 0.047/0.56 ≈ 8% of the time.",
      }),
    });

    bind(root, "load", (v) => {
      state.load = v;
      render();
    });
    bind(root, "fleet", (v) => {
      state.fleet = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.load = "rag";
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.16A — Asymmetric 4-bit quantization and the outlier
   ========================================================================= */
function quantize(xs) {
  const lo = Math.min(0, ...xs);
  const hi = Math.max(0, ...xs);
  const s = (hi - lo) / 15;
  const z = Math.round(-lo / s);
  return xs.map((x) => {
    const raw = x / s + z;
    const q = Math.min(15, Math.max(0, Math.round(raw)));
    const xh = s * (q - z);
    return { x, raw, q, xh, err: Math.abs(x - xh), s, z };
  });
}

registerWidget("ai-04-03-quant", (root) => {
  const state = { outlier: false, group: false, pred: null };

  function render() {
    const xs = [-0.6, 0.12, 0.45, state.outlier ? 24.0 : 2.4];
    let res;
    if (state.outlier && state.group) res = [...quantize(xs.slice(0, 3)), ...quantize([xs[3]])];
    else res = quantize(xs);
    const small = res.slice(0, 3);
    const lineSet = state.outlier && state.group ? small : res;
    const X = (q) => 40 + q * 42;
    let marks = "";
    const stack = {};
    lineSet.forEach((r) => {
      const k = stack[r.q] || 0;
      stack[r.q] = k + 1;
      const y = 84 - k * 20;
      marks += box(X(r.q) - 5, y - 5, 10, 10, "var(--rubric)", "var(--rubric)");
      marks += tx(X(r.q) + (r.q > 12 ? -9 : 9), y + 4, fmt(r.x, 2), { size: 10, anchor: r.q > 12 ? "end" : "start", fill: "var(--ink-2)" });
    });
    let axis = line(40, 100, 670, 100, "var(--rule-strong)");
    for (let q = 0; q <= 15; q++) {
      axis += line(X(q), 96, X(q), 104, "var(--rule-strong)");
      axis += tx(X(q), 118, String(q), { anchor: "middle", size: 10, fill: "var(--slate)" });
    }
    const g = lineSet[0];
    const svg = `<svg viewBox="0 0 720 140" role="img" aria-label="Weights placed on the 16 uint4 buckets">
      ${tx(40, 18, `uint4 buckets, s = ${fmt(g.s, 2)}, z = ${g.z}`, { size: 10.5, fill: "var(--slate)" })}
      ${marks}
      ${axis}
    </svg>`;
    const cells = res
      .map(
        (r) => `<div class="byte-cell ${r.err > 0.1 ? "is-oob" : ""}"><span class="byte-addr">x = ${fmt(r.x, 2)}</span><span class="byte-hex">q = ${r.q}</span><span class="byte-lbl">x̂ ${fmt(r.xh, 2)} · err ${fmt(r.err, 2)}</span></div>`
      )
      .join("");
    const worst = Math.max(...small.map((r) => r.err));

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.16A</span>`,
      title: "4-bit Affine Quantization and One Outlier",
      controls: `${toggle("out", state.outlier, "Outlier: 2.40 → 24.0")}${toggle("grp", state.group, "Group-wise: outlier in its own group")}`,
      body: `
        <div class="formula-banner"><span>s = (x_max − x_min) / 15, z = round(−x_min / s), q = clamp(round(x/s) + z, 0, 15)</span><span class="formula-result">s = ${fmt(g.s, 2)}, z = ${g.z}</span></div>
        <div class="svg-stage">${svg}</div>
        <div class="byte-strip-wrap" style="margin-top: 12px;"><div class="byte-strip" style="grid-template-columns: repeat(4, minmax(120px, 1fr)); min-width: 480px;">${cells}</div></div>
        ${readouts([
          ["Worst error, small weights", fmt(worst, 2), worst > 0.1 ? "is-bad" : "is-ok"],
          ["Distinct buckets used", String(new Set(small.map((r) => r.q)).size) + " of 3", new Set(small.map((r) => r.q)).size < 3 ? "is-bad" : "is-ok"],
          ["Scale overhead", state.group ? "+0.125 bits/weight at 128" : "one scale per tensor"],
        ])}
        <div class="plate-note ${state.outlier && !state.group ? "is-bad" : "is-ok"}">${
          !state.outlier
            ? "The range −0.60 to 2.40 spreads over 15 steps of 0.20, and x = 0 lands on integer 3. No weight is off by more than half a step."
            : state.group
            ? "Giving the outlier its own scale lets the three small weights use a 0.07 step. Real kernels use groups of 128 weights, each with an FP16 scale, so an outlier only spoils its own group."
            : "One weight of 24.0 stretches the step to 1.64. The three small weights all land in bucket 0 and dequantize to 0, losing their values entirely."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "Replace 2.40 with an outlier of 24.0, one scale for the tensor. Where do 0.12 and 0.45 land?",
        opts: [["same", "q = 4 and 5, as before"], ["zero", "Both collapse to q = 0"], ["clamp", "Both clamp to 15"]],
        answer: "zero",
        why: "The scale becomes (24.0 + 0.60)/15 = 1.64 and z = round(0.60/1.64) = 0. Then 0.12/1.64 and 0.45/1.64 both round to 0.",
      }),
    });

    bind(root, "out", (_, e) => {
      state.outlier = e.target.checked;
      render();
    });
    bind(root, "grp", (_, e) => {
      state.group = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.outlier = true;
      state.group = false;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.16B — Speculative decoding: lossless rejection sampling
   ========================================================================= */
const SPEC_P = [0.5, 0.3, 0.2];
const SPEC_Q = [0.2, 0.6, 0.2];
const SPEC_TOK = ["A", "B", "C"];

registerWidget("ai-04-03-reject", (root) => {
  const state = { tok: 1, pred: null };

  function render() {
    const acc = SPEC_Q.map((q, i) => Math.min(1, SPEC_P[i] / q));
    const direct = SPEC_Q.map((q, i) => q * acc[i]);
    const rejMass = 1 - direct.reduce((a, b) => a + b, 0);
    const resid = SPEC_P.map((p, i) => Math.max(0, p - SPEC_Q[i]));
    const rs = resid.reduce((a, b) => a + b, 0);
    const r = resid.map((x) => x / rs);
    const H = 200; // px per unit probability
    const base = 160;
    let s = "";
    SPEC_TOK.forEach((t, i) => {
      const gx = 60 + i * 220;
      if (i === state.tok) s += box(gx - 14, 18, 186, 170, "var(--bone-recessed)", "var(--rubric)");
      const bars = [
        ["q", SPEC_Q[i], "var(--warn-soft)", "var(--warn)"],
        ["p", SPEC_P[i], "var(--bone-elevated)", "var(--ink)"],
      ];
      bars.forEach(([name, v, f, st], k) => {
        const x = gx + k * 54;
        s += box(x, (base - v * H).toFixed(1), 40, (v * H).toFixed(1), f, st);
        s += tx(x + 20, (base - v * H - 4).toFixed(1), fmt(v, 2), { anchor: "middle", size: 10 });
        s += tx(x + 20, base + 14, name, { anchor: "middle", size: 10, fill: "var(--slate)" });
      });
      const x = gx + 108;
      const a = direct[i];
      const b = rejMass * r[i];
      s += box(x, (base - a * H).toFixed(1), 40, (a * H).toFixed(1), "var(--ok-soft)", "var(--ok)");
      if (b > 0) s += box(x, (base - (a + b) * H).toFixed(1), 40, (b * H).toFixed(1), "var(--rubric-soft)", "var(--rubric)");
      s += tx(x + 20, (base - (a + b) * H - 4).toFixed(1), fmt(a + b, 2), { anchor: "middle", size: 10, weight: 600 });
      s += tx(x + 20, base + 14, "out", { anchor: "middle", size: 10, fill: "var(--slate)" });
      s += tx(gx + 74, base + 30, `token ${t}`, { anchor: "middle", size: 10.5, weight: 600 });
    });
    const svg = `<svg viewBox="0 0 720 200" role="img" aria-label="Draft q, target p and emitted probability per token">
      ${s}
      ${line(40, base, 700, base, "var(--rule-strong)")}
    </svg>`;
    const i = state.tok;
    const t = SPEC_TOK[i];

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.16B</span>`,
      title: "Rejection Sampling Keeps the Target Distribution",
      controls: detent("tok", SPEC_TOK.map((x, k) => [k, `Draft proposes ${x}`]), i),
      body: `
        <div class="formula-banner"><span>accept ${t} with min(1, p/q) = min(1, ${fmt(SPEC_P[i], 2)} / ${fmt(SPEC_Q[i], 2)})</span><span class="formula-result">${fmt(acc[i], 2)}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Reject chance for this draft", fmt(1 - acc[i], 2), acc[i] < 1 ? "is-warn" : "is-ok"],
          ["Total rejected mass", fmt(rejMass, 2)],
          ["Residual r = norm(max(0, p − q))", r.map((v, k) => `${SPEC_TOK[k]} ${fmt(v, 2)}`).join(", ")],
        ])}
        <div class="plate-note">${
          acc[i] < 1
            ? `The draft overrates ${t} (q ${fmt(SPEC_Q[i], 2)} &gt; p ${fmt(SPEC_P[i], 2)}), so it survives only half the time. On rejection the target samples from the residual, which puts all its mass on A.`
            : `The draft does not overrate ${t} (q ≤ p), so it is always accepted. The green part of each "out" bar is accepted drafts; the red part is the 0.30 of rejected mass, all redirected to A, which brings A from 0.20 up to exactly p = 0.50.`
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "The draft proposes B (q = 0.60, p = 0.30). With what probability is B accepted?",
        opts: [["30", "0.30"], ["50", "0.50"], ["100", "1.00"]],
        answer: "50",
        why: "Since p &lt; q, accept with p/q = 0.30/0.60 = 0.50. The draft samples B 60% of the time and half survive, so B is emitted with 0.30 = p(B).",
      }),
    });

    bind(root, "tok", (v) => {
      state.tok = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.tok = 1;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.16C — Choosing the draft depth K
   ========================================================================= */
const T_TARGET = 10;
const T_DRAFT = 1;
const specE = (a, K) => (1 - Math.pow(a, K + 1)) / (1 - a);
const specSpeed = (a, K) => T_TARGET / ((K * T_DRAFT + T_TARGET) / specE(a, K));

registerWidget("ai-04-03-speck", (root) => {
  const state = { k: 5, a: 0.8, big: false, pred: null };

  function render() {
    const a = state.a;
    const K = state.k;
    const pts = [];
    for (let k = 0; k <= 10; k++) pts.push([k, specSpeed(a, k)]);
    const best = pts.reduce((m, p) => (p[1] > m[1] ? p : m));
    const X = (k) => 70 + k * 60;
    const Y = (s) => 190 - s * 50;
    let axis = line(70, 190, 670, 190, "var(--rule-strong)") + line(70, 15, 70, 190, "var(--rule-strong)");
    for (let k = 0; k <= 10; k++) axis += tx(X(k), 206, String(k), { anchor: "middle", size: 10, fill: "var(--slate)" });
    for (let s = 0; s <= 3; s++) axis += tx(62, Y(s) + 4, `${s}×`, { anchor: "end", size: 10, fill: "var(--slate)" });
    const poly = `<polyline points="${pts.map(([k, s]) => `${X(k)},${Y(s).toFixed(1)}`).join(" ")}" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>`;
    let marks = "";
    pts.forEach(([k, s]) => {
      const sel = k === K;
      const isBest = k === best[0];
      const c = sel ? "var(--rubric)" : isBest ? "var(--ok)" : "var(--ink-2)";
      marks += box(X(k) - (sel ? 5 : 3.5), (Y(s) - (sel ? 5 : 3.5)).toFixed(1), sel ? 10 : 7, sel ? 10 : 7, c, c);
    });
    const svg = `<svg viewBox="0 0 720 214" role="img" aria-label="Speedup versus draft depth K">
      ${axis}
      ${poly}
      ${marks}
      ${tx(X(best[0]), (Y(best[1]) < 32 ? Y(best[1]) + 20 : Y(best[1]) - 12).toFixed(1), `best K = ${best[0]}`, { anchor: best[0] > 8 ? "end" : "middle", size: 10, fill: "var(--ok)", weight: 600 })}
      ${tx(670, 182, "draft depth K", { anchor: "end", size: 10, fill: "var(--slate)" })}
      ${tx(76, 24, "speedup over plain decode", { size: 10, fill: "var(--slate)" })}
    </svg>`;
    const E = specE(a, K);
    const step = K * T_DRAFT + T_TARGET;
    const verify = 64 * (K + 1);

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.16C</span>`,
      title: "Speculative Decoding: How Deep to Draft",
      controls: detent("k", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((k) => [k, `K ${k}`]), K),
      subbar: `${detent("a", [0.6, 0.8, 0.9].map((x) => [x, `α = ${x}`]), a)}${toggle("big", state.big, "Decode batch B = 64")}`,
      body: `
        <div class="formula-banner"><span>E[tokens] = (1 − α^(K+1)) / (1 − α) = ${fmt(E, 2)}; step = K × 1 ms + 10 ms = ${step} ms</span><span class="formula-result">${fmt(specSpeed(a, K), 2)}×</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Tokens per verify pass", fmt(E, 2)],
          ["Effective TPOT", `${fmt(step / E, 2)} ms/tok`],
          ["Chance all K drafts survive", fmt(Math.pow(a, K), 2)],
          ...(state.big ? [["Tokens per verify, B = 64", `64 × ${K + 1} = ${verify}`, verify > 295 ? "is-bad" : "is-ok"]] : []),
        ])}
        <div class="plate-note ${state.big && verify > 295 ? "is-warn" : ""}">${
          state.big && verify > 295
            ? `At B = 64 one verify pass scores ${verify} tokens, past the H100's ~295 FLOPs/byte ridge. Verification now costs real compute, so the speedup above no longer holds; engines shrink or disable K as the batch grows.`
            : "Each extra draft token costs 1 ms of serial draft time but only pays off if every earlier draft survived. The curve is flat near the top: past the peak, tail drafts rarely survive."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "At <code>α = 0.8</code>, go from <code>K = 5</code> to <code>K = 10</code>. What happens to the speedup?",
        opts: [["up", "Rises: more tokens per pass"], ["down", "Falls: tail drafts rarely survive"], ["flat", "Unchanged"]],
        answer: "down",
        why: "E[tokens] only grows from 3.69 to 4.57 because 0.8^10 ≈ 0.11, while each step grows from 15 ms to 20 ms. Speedup drops from 2.46× to 2.28×.",
      }),
    });

    bind(root, "k", (v) => {
      state.k = Number(v);
      render();
    });
    bind(root, "a", (v) => {
      state.a = Number(v);
      render();
    });
    bind(root, "big", (_, e) => {
      state.big = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.a = 0.8;
      state.k = 10;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.17A — KV-aware routing: prefix overlap vs load
   ========================================================================= */
const ROUTE_POLICIES = [
  { id: "overlap", label: "Max prefix overlap" },
  { id: "least", label: "Least loaded" },
  { id: "cost", label: "Overlap vs load (cost)" },
];

registerWidget("ai-04-04-router", (root) => {
  const state = { policy: "cost", w2q: 40, pred: null };

  function render() {
    const ws = [
      { name: "Worker 1", hit: 0.9, hbm: 97, queue: 600 },
      { name: "Worker 2", hit: 0.6, hbm: state.w2q > 40 ? 92 : 50, queue: state.w2q },
      { name: "Worker 3", hit: 0, hbm: 20, queue: 0 },
    ].map((w) => {
      const unmatched = Math.round(8000 * (1 - w.hit));
      const pre = unmatched * 0.07;
      return { ...w, unmatched, pre, total: pre + w.queue };
    });
    let pick;
    if (state.policy === "overlap") pick = ws.reduce((m, w, i) => (w.hit > ws[m].hit ? i : m), 0);
    else if (state.policy === "least") pick = ws.reduce((m, w, i) => (w.queue < ws[m].queue ? i : m), 0);
    else pick = ws.reduce((m, w, i) => (w.total < ws[m].total ? i : m), 0);
    const PX = 0.6;
    let rows = "";
    ws.forEach((w, i) => {
      const y = 30 + i * 44;
      const on = i === pick;
      if (on) rows += box(6, y - 8, 708, 38, "var(--bone-recessed)", "var(--rubric)");
      rows += tx(14, y + 9, `W${i + 1} hit ${Math.round(w.hit * 100)}%`, { size: 10.5, weight: on ? 600 : "" });
      rows += tx(14, y + 23, `HBM ${w.hbm}%`, { size: 10, fill: w.hbm > 90 ? "var(--rubric)" : "var(--slate)" });
      rows += box(130, y, (w.pre * PX).toFixed(1), 22, "var(--bone-elevated)", "var(--ink)");
      if (w.queue) rows += box((130 + w.pre * PX).toFixed(1), y, (w.queue * PX).toFixed(1), 22, "var(--warn-soft)", "var(--warn)");
      rows += tx((136 + w.total * PX).toFixed(1), y + 15, `${fmt(w.total, 0)} ms${on ? "  ◀ routed" : ""}`, { size: 10.5, weight: on ? 600 : "", fill: on ? "var(--rubric)" : "var(--ink)" });
    });
    const svg = `<svg viewBox="0 0 720 166" role="img" aria-label="Per-worker prefill and queue wait bars for an 8,000-token prompt">
      ${box(130, 10, 10, 10, "var(--bone-elevated)", "var(--ink)")}${tx(146, 19, "unmatched prefill", { size: 10, fill: "var(--slate)" })}
      ${box(290, 10, 10, 10, "var(--warn-soft)", "var(--warn)")}${tx(306, 19, "queue wait", { size: 10, fill: "var(--slate)" })}
      ${rows}
    </svg>`;
    const w = ws[pick];

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.17A</span>`,
      title: "KV-Aware Routing: Overlap vs Load",
      controls: detent("pol", ROUTE_POLICIES.map((p) => [p.id, p.label]), state.policy),
      subbar: detent("w2q", [[40, "Worker 2 queue 40 ms"], [400, "Worker 2 queue 400 ms"]], state.w2q),
      body: `
        <div class="formula-banner"><span>cost(w) = unmatched tokens × 0.07 ms + queue wait</span><span class="formula-result">${esc(w.name)}: ${fmt(w.total, 0)} ms</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Routed to", w.name],
          ["Tokens to prefill", fmt(w.unmatched, 0)],
          ["Wait before first token", `${fmt(w.total, 0)} ms`, w.total > 600 ? "is-bad" : w.total > 400 ? "is-warn" : "is-ok"],
        ])}
        <div class="plate-note ${state.policy === "overlap" ? "is-bad" : ""}">${
          state.policy === "overlap"
            ? "Max overlap sends every request with the popular system prompt to Worker 1. Its 600 ms queue and 97% HBM swamp the 7,200 cached tokens, and decode preemption is close."
            : state.policy === "least"
            ? "Least-loaded ignores the cache: Worker 3 must prefill all 8,000 tokens. It beats Worker 1 here but wastes compute that Worker 2's cache would save."
            : state.w2q > 40
            ? "Once Worker 2's queue grows, its 624 ms cost passes Worker 3's 560 ms and traffic spills to Worker 3. Worker 3 then caches the hot prefix and publishes stored events, replicating it."
            : "Converting overlap and load into one unit picks Worker 2: 3,200 tokens to prefill plus a 40 ms queue is the smallest total wait."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "With Worker 2's queue at 40 ms, which worker does the cost-based router pick?",
        opts: [["1", "Worker 1 (90% hit)"], ["2", "Worker 2 (60% hit)"], ["3", "Worker 3 (idle)"]],
        answer: "2",
        why: "Total wait is 56 + 600 = 656 ms on Worker 1, 224 + 40 = 264 ms on Worker 2, and 560 + 0 = 560 ms on Worker 3.",
      }),
    });

    bind(root, "pol", (v) => {
      state.policy = v;
      render();
    });
    bind(root, "w2q", (v) => {
      state.w2q = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.policy = "cost";
      state.w2q = 40;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.17B — Chained prefix-block hashes
   ========================================================================= */
function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0").slice(0, 6);
}
const HASH_EDITS = [
  { id: "none", label: "Identical prompt", block: -1, pos: "" },
  { id: "e10", label: "Edit token 10", block: 0, pos: "token 10" },
  { id: "e40", label: "Edit token 40", block: 2, pos: "token 40" },
];

function blockHashes(edited, chained) {
  const out = [];
  let prev = "seed";
  for (let i = 0; i < 4; i++) {
    const content = `tokens${i}${i === edited ? "-edit" : ""}`;
    const h = fnv(chained ? `${prev}|${content}` : content);
    out.push(h);
    prev = h;
  }
  return out;
}

registerWidget("ai-04-04-chainhash", (root) => {
  const state = { edit: "e10", indep: false, pred: null };

  function render() {
    const e = HASH_EDITS.find((x) => x.id === state.edit);
    const chained = !state.indep;
    const cached = blockHashes(-1, chained);
    const fresh = blockHashes(e.block, chained);
    let s = "";
    let reuse = 0;
    let stop = false;
    let falseHit = false;
    for (let i = 0; i < 4; i++) {
      const x = 20 + i * 172;
      const match = cached[i] === fresh[i];
      const trueMatch = e.block < 0 || i < e.block;
      if (match && !stop) reuse++;
      else stop = true;
      if (match && !trueMatch) falseHit = true;
      s += box(x, 30, 156, 44, "var(--bone-elevated)", "var(--rule-strong)");
      s += tx(x + 8, 48, `blk ${i} · tok ${i * 16}–${i * 16 + 15}`, { size: 10, fill: "var(--slate)" });
      s += tx(x + 8, 66, `h${i} = ${cached[i]}`, { size: 11 });
      const edited = i === e.block;
      s += box(x, 120, 156, 44, edited ? "var(--warn-soft)" : "var(--bone-elevated)", edited ? "var(--warn)" : "var(--rule-strong)");
      s += tx(x + 8, 138, edited ? `blk ${i} · ${e.pos} edited` : `blk ${i} · same tokens`, { size: 10, fill: edited ? "var(--warn)" : "var(--slate)" });
      s += tx(x + 8, 156, `h${i} = ${fresh[i]}`, { size: 11 });
      const lab = match ? (trueMatch ? "match" : "FALSE match") : "differs";
      const col = match ? (trueMatch ? "var(--ok)" : "var(--rubric)") : "var(--slate)";
      s += line(x + 78, 74, x + 78, 120, col, match ? "" : 'stroke-dasharray="3 3"');
      s += box(x + 34, 88, 88, 18, "var(--bone)", col);
      s += tx(x + 78, 101, lab, { anchor: "middle", size: 10, fill: col, weight: 600 });
    }
    const svg = `<svg viewBox="0 0 720 176" role="img" aria-label="Cached and new prompt block hashes compared block by block">
      ${tx(20, 20, "cached on worker", { size: 10, fill: "var(--slate)" })}
      ${tx(20, 116, "new request", { size: 10, fill: "var(--slate)" })}
      ${s}
    </svg>`;
    const naiveReuse = state.indep ? cached.filter((h, i) => h === fresh[i]).length : reuse;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.17B</span>`,
      title: "Chained Block Hashes for Prefix Matching",
      controls: detent("edit", HASH_EDITS.map((x) => [x.id, x.label]), state.edit),
      subbar: toggle("ind", state.indep, "Hash each block independently (bug)"),
      body: `
        <div class="formula-banner"><span>${chained ? "h_i = Hash(h_(i−1), tokens[16i..16i+15])" : "h_i = Hash(tokens[16i..16i+15])"}</span><span class="formula-result">${chained ? "chained" : "independent"}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Blocks the router would reuse", String(naiveReuse)],
          ["Correctly reusable tokens", String((e.block < 0 ? 4 : e.block) * 16)],
          ["Result", falseHit ? "wrong KV reused" : "correct", falseHit ? "is-bad" : "is-ok"],
        ])}
        <div class="plate-note ${falseHit ? "is-bad" : ""}">${
          falseHit
            ? "Blocks after the edit hold the same tokens, so independent hashes match. But causal attention made their K and V depend on every earlier token, including the edited one: reusing them silently corrupts the output."
            : e.block < 0
            ? "Every block matches, so the whole 64-token prefix is reused."
            : `Changing ${e.pos} changes h${e.block}, and because each hash feeds the next, every later hash changes too. A match on h_k proves tokens 0 to 16(k + 1) − 1 are identical.`
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "One token at position 10 changes. With chained hashes, which cached blocks can be reused?",
        opts: [["rest", "Blocks 1–3"], ["none", "None"], ["all", "All 4"]],
        answer: "none",
        why: "Token 10 is in block 0, so h0 changes, and h1, h2, h3 each hash the changed h0 chain. Their KV depended on token 10 anyway, so none of it is valid.",
      }),
    });

    bind(root, "edit", (v) => {
      state.edit = v;
      render();
    });
    bind(root, "ind", (_, e) => {
      state.indep = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.edit = "e10";
      state.indep = false;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.17C — Offloaded KV reload vs recompute
   ========================================================================= */
const OFF_TIERS = [
  { name: "NVLink peer HBM", bw: 450 },
  { name: "Host DRAM (PCIe)", bw: 200 },
  { name: "RDMA, 4 NICs", bw: 180 },
  { name: "RDMA, 1 NIC", bw: 45 },
  { name: "NVMe SSD, fast", bw: 20 },
  { name: "NVMe SSD, slow", bw: 7 },
  { name: "S3 object store", bw: 2 },
];
const OFF_MODELS = [
  { id: "70b", label: "70B (320 KiB/tok)", params: 70e9, kvPerTok: KV_BYTES_PER_TOK },
  { id: "8b", label: "8B (128 KiB/tok)", params: 8e9, kvPerTok: 2 * 32 * 8 * 128 * 2 },
];

registerWidget("ai-04-04-offload", (root) => {
  const state = { model: "70b", tier: 4, pred: null };

  function render() {
    const m = OFF_MODELS.find((x) => x.id === state.model);
    const kvGB = (16384 * m.kvPerTok) / 1e9;
    const rec = prefillMs(m.params, 16384);
    const X = (ms) => 170 + Math.log10(Math.max(1, ms)) * 115;
    let rows = "";
    OFF_TIERS.forEach((t, i) => {
      const y = 30 + i * 26;
      const ms = (kvGB / t.bw) * 1000;
      const win = ms < rec;
      const on = i === state.tier;
      if (on) rows += box(4, y - 5, 712, 26, "var(--bone-recessed)", "var(--rubric)");
      rows += tx(10, y + 12, `${t.name} ${t.bw}`, { size: 10, weight: on ? 600 : "", fill: on ? "var(--ink)" : "var(--ink-2)" });
      rows += box(170, y, (X(ms) - 170).toFixed(1), 16, win ? "var(--ok-soft)" : "var(--rubric-soft)", win ? "var(--ok)" : "var(--rubric)");
      rows += tx((X(ms) + 6).toFixed(1), y + 12, `${fmt(ms, ms < 100 ? 1 : 0)} ms`, { size: 10, fill: win ? "var(--ok)" : "var(--rubric)" });
    });
    let axis = line(170, 214, 630, 214, "var(--rule-strong)");
    ["1", "10", "100", "1k", "10k"].forEach((l, i) => (axis += tx(170 + i * 115, 228, `${l} ms`, { anchor: "middle", size: 10, fill: "var(--slate)" })));
    const svg = `<svg viewBox="0 0 720 236" role="img" aria-label="Reload time per storage tier against the recompute line, log scale">
      ${tx(10, 16, "tier, GB/s", { size: 10, fill: "var(--slate)" })}
      ${rows}
      ${line(X(rec).toFixed(1), 20, X(rec).toFixed(1), 214, "var(--ink)", 'stroke-width="1.4" stroke-dasharray="5 3"')}
      ${tx((X(rec) + 4).toFixed(1), 16, `recompute ${fmt(rec, 0)} ms`, { size: 10, weight: 600 })}
      ${axis}
    </svg>`;
    const t = OFF_TIERS[state.tier];
    const ms = (kvGB / t.bw) * 1000;
    const win = ms < rec;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.17C</span>`,
      title: "Reload Offloaded KV or Recompute Prefill?",
      controls: detent("model", OFF_MODELS.map((x) => [x.id, x.label]), state.model),
      subbar: detent("tier", OFF_TIERS.map((x, i) => [i, x.name]), state.tier),
      body: `
        <div class="formula-banner"><span>${fmt(kvGB, 2)} GB ÷ ${t.bw} GB/s vs 2 × ${m.params / 1e9}B × 16,384 ÷ 2,000 TFLOP/s</span><span class="formula-result">${fmt(ms, 0)} ms vs ${fmt(rec, 0)} ms</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["KV for 16,384 tokens", `${fmt(kvGB, 2)} GB`],
          ["Reload from tier", `${fmt(ms, ms < 100 ? 1 : 0)} ms`],
          ["Recompute prefill", `${fmt(rec, 0)} ms`],
          ["Verdict", win ? `reload, ${fmt(rec / ms)}× faster` : `recompute, ${fmt(ms / rec)}× faster`, win ? "is-ok" : "is-bad"],
        ])}
        <div class="plate-note ${win ? "is-ok" : "is-bad"}">${
          win
            ? "Reloading wins and also frees the prefill FLOPs for other requests. Offload cold blocks HBM → host DRAM → NVMe so hot prefixes stay one PCIe hop away."
            : "Reading the KV back takes longer than recomputing it. A smaller model shifts the crossover: its prefill gets cheaper faster than its KV cache shrinks."
        }</div>`,
      predict: predictBar(state.pred, {
        prompt: "8B model, 16k prompt, KV on an NVMe SSD at 7 GB/s. Reload or recompute?",
        opts: [["reload", "Reload from NVMe"], ["recompute", "Recompute prefill"], ["tie", "About equal"]],
        answer: "recompute",
        why: "The 8B KV cache is still 2.15 GB, which takes about 307 ms at 7 GB/s, while 2 × 8B × 16,384 FLOPs at 2,000 TFLOP/s takes about 131 ms.",
      }),
    });

    bind(root, "model", (v) => {
      state.model = v;
      render();
    });
    bind(root, "tier", (v) => {
      state.tier = Number(v);
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.model = "8b";
      state.tier = 5;
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.18A — CPU scheduling overhead between GPU decode steps
   ========================================================================= */
const ENG_MODES = [
  { id: "gil", label: "One Python process" },
  { id: "sync", label: "Split processes, sync" },
  { id: "async", label: "Async scheduling" },
];

function engineTimeline(mode, eos) {
  const cpu = [];
  const gpu = [];
  const SPAN = 30;
  if (mode === "gil") {
    for (let t = 0; t < SPAN; t += 10) {
      cpu.push({ a: t, b: t + 6, l: "6 ms CPU" });
      gpu.push({ a: t + 6, b: t + 10, l: "step" });
    }
  } else if (mode === "sync") {
    let t = 0;
    while (t < SPAN) {
      cpu.push({ a: t, b: t + 0.8, l: "" });
      gpu.push({ a: t + 0.8, b: t + 4.8, l: "step" });
      cpu.push({ a: t + 4.8, b: t + 5, l: "" });
      t += 5;
    }
  } else {
    cpu.push({ a: 0, b: 0.8, l: "" });
    for (let k = 0; 0.8 + k * 4 < SPAN; k++) {
      const a = 0.8 + k * 4;
      gpu.push({ a, b: a + 4, l: eos && k === 2 ? "+1 dummy" : "step" });
      cpu.push({ a, b: a + 0.8, l: "" });
    }
  }
  return { cpu: cpu.filter((x) => x.a < SPAN), gpu: gpu.filter((x) => x.a < SPAN) };
}

registerWidget("ai-04-05-async", (root) => {
  const state = { mode: "sync", eos: false, pred: null };

  function render() {
    const tl = engineTimeline(state.mode, state.eos && state.mode === "async");
    const X = (ms) => 80 + Math.min(ms, 30) * 20;
    let s = "";
    for (const c of tl.cpu) {
      s += box(X(c.a), 34, (X(c.b) - X(c.a)).toFixed(1), 28, "var(--warn-soft)", "var(--warn)");
      if (c.l) s += tx(((X(c.a) + X(c.b)) / 2).toFixed(1), 52, c.l, { anchor: "middle", size: 10 });
    }
    for (const g of tl.gpu) {
      const dummy = g.l !== "step";
      s += box(X(g.a), 84, (X(g.b) - X(g.a)).toFixed(1), 28, dummy ? "var(--rubric-soft)" : "var(--ok-soft)", dummy ? "var(--rubric)" : "var(--ok)");
      s += tx(((X(g.a) + X(g.b)) / 2).toFixed(1), 102, g.l, { anchor: "middle", size: 10, fill: dummy ? "var(--rubric)" : "var(--ink)" });
    }
    let axis = line(80, 122, 680, 122, "var(--rule-strong)");
    for (let t = 0; t <= 30; t += 5) axis += tx(X(t), 138, `${t}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
    const svg = `<svg viewBox="0 0 720 146" role="img" aria-label="CPU and GPU activity over 30 ms">
      ${tx(10, 52, "CPU", { size: 10.5, fill: "var(--slate)" })}
      ${tx(10, 102, "GPU", { size: 10.5, fill: "var(--slate)" })}
      ${s}
      ${axis}
      ${tx(680, 20, "ms", { anchor: "end", size: 10, fill: "var(--slate)" })}
    </svg>`;
    const cycle = state.mode === "gil" ? 10 : state.mode === "sync" ? 5 : 4;
    const util = 4 / cycle;
    const notes = {
      gil: "HTTP parsing, detokenizing 300 streams and the Python scheduler take 6 ms of GIL time per step, and the GPU waits for all of it.",
      sync: "With HTTP and tokenization in a separate process, each step still waits for 0.8 ms of batch prep and 0.2 ms to read back token IDs: 1 ms idle per 4 ms step.",
      async: state.eos
        ? "A sequence emitted EOS in step 2, but step 3 was already launched with a slot for it. That one dummy token is discarded and its blocks are released at step 4."
        : "The CPU prepares step t + 1 while the GPU runs step t, optimistically assuming every sequence continues. Step t + 1 launches the moment step t ends.",
    };

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.18A</span>`,
      title: "Closing the CPU Gap Between GPU Steps",
      controls: detent("mode", ENG_MODES.map((x) => [x.id, x.label]), state.mode),
      subbar: toggle("eos", state.eos, "A sequence emits EOS in step 2 (async only)"),
      body: `
        <div class="formula-banner"><span>GPU busy = 4 ms step ÷ ${cycle} ms cycle</span><span class="formula-result">${fmt(util * 100, 0)}%</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["CPU time on the critical path", `${fmt(cycle - 4, 0)} ms / step`, cycle > 4 ? "is-warn" : "is-ok"],
          ["GPU utilization", `${fmt(util * 100, 0)}%`, util < 0.5 ? "is-bad" : util < 1 ? "is-warn" : "is-ok"],
          ["Decode steps / s", fmt(1000 / cycle, 0)],
        ])}
        <div class="plate-note">${esc(notes[state.mode])}</div>`,
      predict: predictBar(state.pred, {
        prompt: "Split processes, synchronous loop: 4 ms GPU step plus 1 ms of CPU work between steps. GPU utilization?",
        opts: [["40", "40%"], ["80", "80%"], ["100", "100%"]],
        answer: "80",
        why: "Each cycle is 4 ms of GPU work plus 1 ms where the GPU waits on the CPU: 4/5 = 80%. Overlapping that 1 ms with the GPU step is what async scheduling buys.",
      }),
    });

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "eos", (_, e) => {
      state.eos = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "sync";
      render();
    });
  }
  render();
});

/* =========================================================================
   Plate 10.18B — Grammar-constrained decoding: FSM token mask
   ========================================================================= */
const FSM_VOCAB = ['{"', "ok", '":', "true", "false", "}", "Sure", "EOS"];
const FSM_STEPS = [
  { state: "S0 expect {\"", allow: [0], logits: [2.4, 0.2, -1.0, 0.5, 0.3, -0.5, 3.1, -2.0] },
  { state: "S1 expect key ok", allow: [1], logits: [-1.5, 4.0, 0.1, 0.6, 0.2, -0.8, 0.9, -1.2] },
  { state: "S2 expect \":", allow: [2], logits: [0.3, -0.4, 3.6, 1.1, 0.4, 0.2, -0.9, -1.0] },
  { state: "S3 expect true | false", allow: [3, 4], logits: [-0.7, 0.1, -0.3, 2.2, 1.7, 0.5, 0.8, -0.6] },
  { state: "S4 expect }", allow: [5], logits: [-0.5, -0.2, 0.0, 0.4, 0.1, 1.9, 0.2, 2.3] },
  { state: "S5 done, EOS only", allow: [7], logits: [-1.0, -0.6, -0.3, -0.2, -0.4, 0.6, 0.1, 3.0] },
];
const argmax = (xs) => xs.reduce((m, v, i) => (v > xs[m] ? i : m), 0);

registerWidget("ai-04-05-fsm", (root) => {
  const state = { step: 0, mask: true, pred: null };

  function render() {
    const st = FSM_STEPS[state.step];
    const masked = st.logits.map((v, i) => (st.allow.includes(i) ? v : -Infinity));
    const rawPick = argmax(st.logits);
    const maskPick = argmax(masked);
    const pick = state.mask ? maskPick : rawPick;
    const out = FSM_STEPS.slice(0, state.step).map((s) => FSM_VOCAB[argmax(s.logits.map((v, i) => (s.allow.includes(i) ? v : -Infinity)))]).filter((t) => t !== "EOS").join("");
    const X0 = 96;
    const CW = 82;
    let s = "";
    ["token", "raw logit", "mask bit", "masked"].forEach((l, r) => (s += tx(8, 38 + r * 32, l, { size: 10, fill: "var(--slate)" })));
    FSM_VOCAB.forEach((tok, i) => {
      const x = X0 + i * CW;
      const ok = st.allow.includes(i);
      if (i === pick) s += box(x - 2, 16, CW - 4, 134, "none", "var(--rubric)", 'stroke-width="1.6"');
      else if (i === rawPick && state.mask && rawPick !== maskPick) s += box(x - 2, 16, CW - 4, 134, "none", "var(--warn)", 'stroke-dasharray="4 3"');
      s += box(x, 22, CW - 8, 24, "var(--bone-elevated)", "var(--rule-strong)");
      s += tx(x + (CW - 8) / 2, 38, tok, { anchor: "middle", size: 11, weight: 600 });
      s += tx(x + (CW - 8) / 2, 70, fmt(st.logits[i], 1), { anchor: "middle", size: 10.5 });
      s += box(x, 86, CW - 8, 20, ok ? "var(--ok-soft)" : "var(--bone-recessed)", ok ? "var(--ok)" : "var(--rule)");
      s += tx(x + (CW - 8) / 2, 100, ok ? "1" : "0", { anchor: "middle", size: 10.5, fill: ok ? "var(--ok)" : "var(--slate)" });
      s += tx(x + (CW - 8) / 2, 134, state.mask ? (ok ? fmt(st.logits[i], 1) : "−∞") : fmt(st.logits[i], 1), {
        anchor: "middle",
        size: 10.5,
        fill: state.mask && !ok ? "var(--slate)" : "var(--ink)",
      });
    });
    const svg = `<svg viewBox="0 0 760 160" role="img" aria-label="Logits, grammar mask bits and masked logits for eight tokens">${s}</svg>`;
    const broke = !state.mask && rawPick !== maskPick;

    root.innerHTML = plate({
      code: `<span class="lab-code">Plate 10.18B</span>`,
      title: "Constrained Decoding: The Token Mask",
      controls: detent("st", FSM_STEPS.map((_, i) => [i, `Step ${i + 1}`]), state.step),
      subbar: toggle("mask", state.mask, "Apply grammar mask"),
      body: `
        <div class="active-code-strip"><span class="step-badge">${esc(st.state)}</span><span>output so far: ${esc(out || "(empty)")}</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Sampled token", FSM_VOCAB[pick], broke ? "is-bad" : "is-ok"],
          ["Allowed in this state", `${st.allow.length} of ${FSM_VOCAB.length} shown`],
          ["Bitmask, V = 128,256", "128,256 bits = 16,032 B"],
        ])}
        <div class="plate-note ${broke ? "is-bad" : ""}">${
          broke
            ? `Without the mask the sampler takes the model's favorite, ${esc(FSM_VOCAB[rawPick])}, which no JSON object can contain here. The parse fails.`
            : rawPick !== maskPick
            ? `The model prefers ${esc(FSM_VOCAB[rawPick])}, but the FSM state allows only ${st.allow.map((i) => esc(FSM_VOCAB[i])).join(" or ")}. Masked logits become −∞, so ${esc(FSM_VOCAB[maskPick])} is chosen.`
            : "Here the model's top token is already legal, so the mask changes nothing. It still runs every step, because the grammar cannot know in advance."
        } The schema is <code>{"ok": true | false}</code>; the real mask covers all 128,256 tokens.</div>`,
      predict: predictBar(state.pred, {
        prompt: "What logit does a disallowed token get before softmax?",
        opts: [["zero", "0"], ["ninf", "−∞"], ["temp", "Divided by T"]],
        answer: "ninf",
        why: "exp(−∞) = 0, so the token gets exactly zero probability. A logit of 0 would still give it exp(0) = 1 in the softmax numerator.",
      }),
    });

    bind(root, "st", (v) => {
      state.step = Number(v);
      render();
    });
    bind(root, "mask", (_, e) => {
      state.mask = e.target.checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.step = 0;
      state.mask = true;
      render();
    });
  }
  render();
});

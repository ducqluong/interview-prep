import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 03, Module 03 plates */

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

/* =========================================================================
   Plate 03.07A — First-fit vs. best-fit, splitting and coalescing
   ========================================================================= */
const FL_INITIAL = [
  { start: 0, size: 16, name: "A" },
  { start: 16, size: 32, name: null },
  { start: 48, size: 16, name: "B" },
  { start: 64, size: 24, name: null },
  { start: 88, size: 8, name: "C" },
  { start: 96, size: 32, name: null },
];
const FL_STEPS = [
  { code: "heap after earlier frees: A, B, C in use", op: null },
  { code: "X = malloc(24);", op: { kind: "alloc", size: 24, name: "X" } },
  { code: "p = malloc(40);", op: { kind: "alloc", size: 40, name: "P" } },
  { code: "free(B);", op: { kind: "free", name: "B" } },
  { code: "Y = malloc(40);", op: { kind: "alloc", size: 40, name: "Y" } },
];

function flAlloc(blocks, size, policy, name) {
  let pick = -1;
  blocks.forEach((b, i) => {
    if (b.name || b.size < size) return;
    if (pick < 0) pick = i;
    else if (policy === "best" && b.size < blocks[pick].size) pick = i;
  });
  if (pick < 0) return { blocks, ok: false };
  const b = blocks[pick];
  const out = blocks.slice(0, pick);
  out.push({ start: b.start, size, name, fresh: true });
  if (b.size > size) out.push({ start: b.start + size, size: b.size - size, name: null, remainder: true });
  return { blocks: out.concat(blocks.slice(pick + 1)), ok: true, at: b.start };
}

function flFree(blocks, name, coalesce) {
  let out = blocks.map((b) => (b.name === name ? { start: b.start, size: b.size, name: null, freed: true } : { ...b }));
  if (!coalesce) return out;
  const merged = [];
  for (const b of out) {
    const prev = merged[merged.length - 1];
    if (prev && !prev.name && !b.name && (prev.freed || b.freed)) {
      prev.size += b.size;
      prev.freed = true;
    } else merged.push(b);
  }
  return merged;
}

function flRun(policy, coalesce, step) {
  let blocks = FL_INITIAL.map((b) => ({ ...b }));
  let last = null;
  for (let s = 1; s <= step; s++) {
    blocks = blocks.map((b) => ({ start: b.start, size: b.size, name: b.name }));
    const op = FL_STEPS[s].op;
    if (op.kind === "alloc") {
      const r = flAlloc(blocks, op.size, policy, op.name);
      blocks = r.blocks;
      last = { kind: "alloc", ok: r.ok, size: op.size, at: r.at, name: op.name };
    } else {
      blocks = flFree(blocks, op.name, coalesce);
      last = { kind: "free", name: op.name };
    }
  }
  return { blocks, last };
}

registerWidget("arch-03-01-freelist", (root) => {
  const state = { policy: "first", coalesce: true, step: 0, predicted: null };

  function render() {
    const { blocks, last } = flRun(state.policy, state.coalesce, state.step);
    const frees = blocks.filter((b) => !b.name);
    const totalFree = frees.reduce((a, b) => a + b.size, 0);
    const largest = frees.reduce((a, b) => Math.max(a, b.size), 0);
    const X = (byte) => 20 + byte * 5;

    const rects = blocks
      .map((b) => {
        const used = !!b.name;
        const fill = used ? (b.fresh ? "var(--ok-soft)" : "var(--bone-recessed)") : b.freed ? "var(--warn-soft)" : "var(--bone)";
        const stroke = used ? (b.fresh ? "var(--ok)" : "var(--ink)") : b.freed ? "var(--warn)" : "var(--slate)";
        const label = used ? `${b.name} ${b.size}` : `free ${b.size}`;
        return `
          <rect x="${X(b.start)}" y="40" width="${b.size * 5}" height="44" fill="${fill}" stroke="${stroke}" stroke-width="1.1" ${used ? "" : 'stroke-dasharray="4 3"'}/>
          <text x="${X(b.start) + (b.size * 5) / 2}" y="66" text-anchor="middle" font-family="var(--font-mono)" font-size="${b.size >= 16 ? 10.5 : 9}" font-weight="${used ? 600 : 400}" fill="${used ? "var(--ink)" : "var(--slate)"}">${esc(label)}</text>`;
      })
      .join("");
    const ticks = [0, 16, 32, 48, 64, 80, 96, 112, 128]
      .map(
        (t) => `<line x1="${X(t)}" y1="84" x2="${X(t)}" y2="90" stroke="var(--rule-strong)" stroke-width="1"/>
        <text x="${X(t)}" y="102" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${t}</text>`
      )
      .join("");

    const svg = `
      <svg viewBox="0 0 680 112" role="img" aria-label="128-byte heap with used and free blocks">
        <text x="20" y="26" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">heap bytes 0..127 · ${state.policy === "first" ? "first-fit" : "best-fit"}${state.coalesce ? " · coalescing" : ""}</text>
        ${rects}
        ${ticks}
      </svg>`;

    let result = "—";
    let resultCls = "";
    let note = "Three free gaps totalling 88 bytes. Each request is placed by the policy, and any leftover bytes are split back onto the free list.";
    let noteCls = "";
    if (last && last.kind === "alloc") {
      result = last.ok ? `${last.name === "P" ? "p" : last.name} at ${last.at}` : "NULL";
      resultCls = last.ok ? "is-ok" : "is-bad";
      if (!last.ok) {
        note = `${totalFree} bytes are free, but the largest gap is ${largest}: no single block fits ${last.size}. That is external fragmentation.`;
        noteCls = "is-bad";
      } else if (state.step === 1) {
        note =
          state.policy === "first"
            ? "First-fit takes the first gap that fits, the 32-byte gap at 16, and splits off an 8-byte remainder."
            : "Best-fit scans every gap and takes the smallest that fits: the 24-byte gap at 64, with no remainder.";
        noteCls = "is-ok";
      } else {
        note = "Coalescing merged B with its free neighbors into a 48-byte gap, so <code>malloc(40)</code> succeeds and splits off an 8-byte remainder.";
        noteCls = "is-ok";
      }
    } else if (last && last.kind === "free") {
      note = state.coalesce
        ? "free(B) merges B with its free neighbors into one larger gap. The boundary tag lets the allocator check the previous block in O(1)."
        : "Without coalescing, B becomes a separate 16-byte gap beside the others: lots of free bytes, no large block.";
      noteCls = state.coalesce ? "is-ok" : "is-warn";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.07A</span>
            <h4 class="lab-title">Placement, Splitting, and Coalescing</h4>
          </div>
          <div class="detent-group">
            <button type="button" data-flp="first" class="${state.policy === "first" ? "is-active" : ""}">first-fit</button>
            <button type="button" data-flp="best" class="${state.policy === "best" ? "is-active" : ""}">best-fit</button>
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${FL_STEPS.map(
              (_, i) => `<button type="button" data-fls="${i}" class="${state.step === i ? "is-active" : ""}">${i === 0 ? "Start" : "Step " + i}</button>`
            ).join("")}
          </div>
          <label class="lab-toggle"><input type="checkbox" data-flc ${state.coalesce ? "checked" : ""}>coalesce on free</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${state.step === 0 ? "Start" : "Step " + state.step}</span><span>${esc(FL_STEPS[state.step].code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Total free</div><div class="readout-v">${totalFree} B</div></div>
            <div class="readout-cell"><div class="readout-k">Largest free block</div><div class="readout-v">${largest} B</div></div>
            <div class="readout-cell"><div class="readout-k">Last malloc</div><div class="readout-v ${resultCls}">${esc(result)}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "After step 1, 64 bytes are free, yet <code>malloc(40)</code> returns <code>NULL</code>. Why?",
          [
            { id: "ext", label: "no single gap ≥ 40" },
            { id: "int", label: "size-class rounding" },
            { id: "os", label: "the OS refused" },
          ],
          state.predicted,
          "ext",
          "The free bytes are split into gaps of at most 32. A block must be contiguous, so total free space does not help: external fragmentation."
        )}
      </div>`;

    root.querySelectorAll("[data-flp]").forEach((b) =>
      b.addEventListener("click", () => {
        state.policy = b.dataset.flp;
        render();
      })
    );
    root.querySelectorAll("[data-fls]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.fls);
        render();
      })
    );
    root.querySelector("[data-flc]")?.addEventListener("change", (e) => {
      state.coalesce = e.target.checked;
      render();
    });
    bindPredict(root, state, render, () => {
      state.step = 2;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.07B — Bump arena: align, advance, reset
   ========================================================================= */
const ARENA_STEPS = [
  { code: "Arena a{buf, 64};", op: null },
  { code: "a.alloc(24, 8);", op: { bytes: 24, name: "A" } },
  { code: "a.alloc(10, 8);", op: { bytes: 10, name: "B" } },
  { code: "a.alloc(16, 8);", op: { bytes: 16, name: "C" } },
  { code: "a.alloc(16, 8);", op: { bytes: 16, name: "D" } },
  { code: "a.reset();", op: "reset" },
];

function arenaRun(step) {
  const owner = Array(64).fill(null); // letter or "pad"
  let offset = 0;
  let last = null;
  let reset = false;
  for (let s = 1; s <= step; s++) {
    const op = ARENA_STEPS[s].op;
    if (op === "reset") {
      last = { reset: true, before: offset };
      offset = 0;
      reset = true;
      continue;
    }
    const aligned = (offset + 7) & ~7;
    if (aligned + op.bytes > 64) {
      last = { name: op.name, from: offset, aligned, bytes: op.bytes, fail: true };
      continue;
    }
    for (let b = offset; b < aligned; b++) owner[b] = "pad";
    for (let b = aligned; b < aligned + op.bytes; b++) owner[b] = op.name;
    last = { name: op.name, from: offset, aligned, bytes: op.bytes, fail: false };
    offset = aligned + op.bytes;
  }
  return { owner, offset, last, reset };
}

registerWidget("arch-03-01-arena", (root) => {
  const state = { step: 0, predicted: null };

  function render() {
    const { owner, offset, last, reset } = arenaRun(state.step);
    const padBytes = owner.filter((o) => o === "pad").length;

    const cells = owner
      .map((o, i) => {
        const isNew = !reset && last && !last.fail && o === last.name;
        const cls = [
          "byte-cell",
          isNew ? "is-selected" : "",
          i === offset && offset < 64 ? "is-end-marker" : "",
          reset || o === "pad" || o === null ? "is-past-array" : "",
          (i + 1) % 8 === 0 ? "is-elem-end" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const sym = o === null ? "·" : o === "pad" ? "p" : o;
        return `<div class="${cls}"><span class="byte-addr">${i}</span><span class="byte-hex">${sym}</span><span class="byte-lbl">${i === offset && offset < 64 ? "off" : ""}</span></div>`;
      })
      .join("");

    let banner = `<span>offset = 0</span><span class="formula-result">empty</span>`;
    let note = "A 64-byte buffer and one integer offset. Nothing else is tracked: no headers, no free list.";
    let noteCls = "";
    let ret = "—";
    if (last && last.reset) {
      banner = `<span>offset = 0</span><span class="formula-result">reset: ${last.before} → 0</span>`;
      note = "One store reclaims everything in O(1). The old bytes are still there and no destructors ran, so objects owning resources (file descriptors, <code>std::string</code> buffers) leak unless you call <code>~T()</code> yourself.";
      noteCls = "is-warn";
    } else if (last) {
      banner = `<span>aligned = (${last.from} + 7) &amp; ~7 = ${last.aligned}; ${last.aligned} + ${last.bytes} ${last.fail ? "&gt;" : "≤"} 64</span><span class="formula-result">${
        last.fail ? "nullptr" : `offset = ${last.aligned + last.bytes}`
      }</span>`;
      ret = last.fail ? "nullptr" : `buf + ${last.aligned}`;
      if (last.fail) {
        note = `The aligned start ${last.aligned} plus ${last.bytes} bytes overruns the 64-byte buffer, so <code>alloc</code> returns <code>nullptr</code>. An arena never frees one object early; only <code>reset()</code> makes room.`;
        noteCls = "is-bad";
      } else if (last.aligned > last.from) {
        note = `Offset ${last.from} is not a multiple of 8, so the mask rounds it up to ${last.aligned}: ${last.aligned - last.from} padding bytes, then a plain add.`;
      } else {
        note = `Offset ${last.from} is already 8-aligned: the allocation is one add and one compare.`;
        noteCls = "is-ok";
      }
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.07B</span>
            <h4 class="lab-title">Bump Arena: Align, Advance, Reset</h4>
          </div>
          <div class="detent-group">
            ${ARENA_STEPS.map(
              (_, i) => `<button type="button" data-ars="${i}" class="${state.step === i ? "is-active" : ""}">${i === 0 ? "Start" : "Step " + i}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${state.step === 0 ? "Start" : "Step " + state.step}</span><span>${esc(ARENA_STEPS[state.step].code)}</span></div>
          <div class="formula-banner">${banner}</div>
          <div class="byte-strip-wrap">
            <div class="byte-strip" style="grid-template-columns: repeat(32, minmax(18px, 1fr));">${cells}</div>
          </div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">offset</div><div class="readout-v">${offset}</div></div>
            <div class="readout-cell"><div class="readout-k">Returned</div><div class="readout-v ${ret === "nullptr" ? "is-bad" : ""}">${ret}</div></div>
            <div class="readout-cell"><div class="readout-k">Alignment padding</div><div class="readout-v">${reset ? 0 : padBytes} B</div></div>
            <div class="readout-cell"><div class="readout-k">Bytes left</div><div class="readout-v">${64 - offset}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "After <code>alloc(10, 8)</code> leaves <code>offset = 34</code>, where does <code>alloc(16, 8)</code> start?",
          [
            { id: "34", label: "34" },
            { id: "40", label: "40" },
            { id: "48", label: "48" },
          ],
          state.predicted,
          "40",
          "<code>(34 + 7) &amp; ~7 = 41 &amp; ~7 = 40</code>: adding 7 then clearing the low 3 bits rounds up to the next multiple of 8. Bytes 34..39 become padding."
        )}
      </div>`;

    root.querySelectorAll("[data-ars]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.ars);
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.step = 3;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.08A — Reference counting vs. mark-sweep vs. copying on a cycle
   ========================================================================= */
const RC_MODES = [
  { id: "rc", label: "reference counting" },
  { id: "ms", label: "mark-and-sweep" },
  { id: "copy", label: "copying (semi-space)" },
];
const RC_STEPS = ["root → A, root → D", "root drops A", "reclaim"];
const RC_POS = {
  A: { x: 150, y: 24 },
  B: { x: 330, y: 24 },
  D: { x: 150, y: 116 },
  E: { x: 330, y: 116 },
};
const FROM_ORDER = ["A", "D", "B", "E"];

registerWidget("arch-03-02-refcycle", (root) => {
  const state = { mode: "rc", step: 0, predicted: null };

  function render() {
    const { mode, step } = state;
    const rootHasA = step === 0;
    const counts = { A: rootHasA ? 2 : 1, B: 1, D: 1, E: 1 };
    const collected = step === 2 && mode !== "rc";
    const dead = (n) => collected && (n === "A" || n === "B");
    const leaked = (n) => step >= 1 && mode === "rc" && (n === "A" || n === "B");

    const edge = (x1, y1, x2, y2, on, color = "var(--ink-2)") =>
      on ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.3" marker-end="url(#arch-03-02-refcycle-arr)"/>` : "";

    const node = (n) => {
      const p = RC_POS[n];
      const d = dead(n);
      const l = leaked(n);
      let sub = "";
      if (mode === "rc") sub = `rc = ${counts[n]}`;
      else if (mode === "ms" && step === 2) sub = d ? "unmarked → freed" : "marked";
      else if (mode === "copy" && step === 2) sub = d ? "not copied" : "copied";
      return `
        <rect x="${p.x}" y="${p.y}" width="120" height="44" fill="${d ? "var(--bone)" : l ? "var(--warn-soft)" : "var(--bone-elevated)"}" stroke="${
        d ? "var(--slate)" : l ? "var(--warn)" : "var(--ink)"
      }" stroke-width="1.1" ${d ? 'stroke-dasharray="4 3"' : ""}/>
        <text x="${p.x + 12}" y="${p.y + 19}" font-family="var(--font-mono)" font-size="12" font-weight="600" fill="${d ? "var(--slate)" : "var(--ink)"}">${n}</text>
        <text x="${p.x + 12}" y="${p.y + 35}" font-family="var(--font-mono)" font-size="9.5" fill="${l ? "var(--warn)" : "var(--ink-2)"}">${sub}</text>`;
    };

    const fromSlots = FROM_ORDER.map((n, i) => {
      const x = 500 + i * 42;
      const gone = (mode === "ms" && dead(n)) || (mode === "copy" && collected);
      return `<rect x="${x}" y="40" width="40" height="30" fill="${gone ? "var(--bone)" : "var(--bone-elevated)"}" stroke="${gone ? "var(--slate)" : "var(--ink)"}" stroke-width="1" ${gone ? 'stroke-dasharray="3 2"' : ""}/>
        <text x="${x + 20}" y="60" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="${gone ? "var(--slate)" : "var(--ink)"}">${mode === "ms" && dead(n) ? "free" : n}</text>`;
    }).join("");
    const toSlots =
      mode === "copy"
        ? ["D", "E", null, null]
            .map((n, i) => {
              const x = 500 + i * 42;
              const has = collected && n;
              return `<rect x="${x}" y="128" width="40" height="30" fill="${has ? "var(--ok-soft)" : "var(--bone)"}" stroke="${has ? "var(--ok)" : "var(--rule)"}" stroke-width="1" ${has ? "" : 'stroke-dasharray="3 2"'}/>
            <text x="${x + 20}" y="148" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--ink)">${has ? n : ""}</text>`;
            })
            .join("") +
          `<text x="500" y="120" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">To-space</text>`
        : "";

    const svg = `
      <svg viewBox="0 0 680 176" role="img" aria-label="Object graph with a reference cycle and the heap layout">
        <defs>
          <marker id="arch-03-02-refcycle-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
        </defs>
        <rect x="16" y="66" width="80" height="44" fill="var(--bone-recessed)" stroke="var(--ink)" stroke-width="1.1"/>
        <text x="56" y="86" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">roots</text>
        <text x="56" y="101" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">stack, globals</text>
        ${edge(96, 76, 148, 50, rootHasA)}
        ${edge(96, 100, 148, 132, true)}
        ${edge(270, 40, 328, 40, !collected)}
        ${edge(330, 56, 272, 56, !collected)}
        ${edge(270, 138, 328, 138, true)}
        ${["A", "B", "D", "E"].map(node).join("")}
        <text x="500" y="32" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">${mode === "copy" ? "From-space" : "heap"}</text>
        ${fromSlots}
        ${toSlots}
      </svg>`;

    let note;
    let noteCls = "";
    if (step === 0) {
      note = "A and B point at each other. A's count is 2: one from the roots, one from B.";
    } else if (mode === "rc") {
      note = "Dropping the root's pointer takes A from 2 to 1. Each object in the cycle still holds the other's count at 1, so neither reaches 0: a permanent leak with no collector to notice.";
      noteCls = "is-bad";
    } else if (step === 1) {
      note = "A and B are now unreachable, but nothing happens until the collector traces from the roots.";
      noteCls = "is-warn";
    } else if (mode === "ms") {
      note = "Marking from the roots reaches only D and E. The sweep frees A and B, cycle and all, but leaves two holes between live objects: external fragmentation.";
      noteCls = "is-ok";
    } else {
      note = "The collector copies only the 2 live objects into To-space, packed together, then abandons From-space whole. Work scales with live data; the price is a heap half empty at all times.";
      noteCls = "is-ok";
    }

    const reclaimed = collected ? 2 : 0;
    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.08A</span>
            <h4 class="lab-title">A Cycle Under Three Collectors</h4>
          </div>
          <div class="detent-group">
            ${RC_MODES.map(
              (m) => `<button type="button" data-rcm="${m.id}" class="${state.mode === m.id ? "is-active" : ""}">${m.label}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${RC_STEPS.map(
              (s, i) => `<button type="button" data-rcs="${i}" class="${state.step === i ? "is-active" : ""}">${i + 1}. ${esc(s)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Reclaimed</div><div class="readout-v ${reclaimed ? "is-ok" : ""}">${reclaimed} objects</div></div>
            <div class="readout-cell"><div class="readout-k">Leaked</div><div class="readout-v ${mode === "rc" && step >= 1 ? "is-bad" : ""}">${mode === "rc" && step >= 1 ? "A, B" : "none"}</div></div>
            <div class="readout-cell"><div class="readout-k">Free space after</div><div class="readout-v">${
              !collected ? "—" : mode === "ms" ? "2 separate holes" : "one contiguous run"
            }</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "Under reference counting, after the root drops its pointer to A, the counts of A and B are…",
          [
            { id: "00", label: "0 and 0" },
            { id: "11", label: "1 and 1" },
            { id: "01", label: "0 and 1" },
          ],
          state.predicted,
          "11",
          "Only the root's reference went away. B still points at A and A still points at B, so both stay at 1 and are never freed."
        )}
      </div>`;

    root.querySelectorAll("[data-rcm]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.rcm;
        render();
      })
    );
    root.querySelectorAll("[data-rcs]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.rcs);
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.mode = "rc";
      state.step = 1;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.08B — Tri-color marking: the lost-object race and the write barrier
   ========================================================================= */
const TC_STEPS = [
  { code: "concurrent mark: A scanned (black), B queued (gray)", who: "collector" },
  { code: "A.ref = C;", who: "mutator" },
  { code: "B.ref = null;", who: "mutator" },
  { code: "scan B: its ref field is null", who: "collector" },
  { code: "drain gray queue; marking ends", who: "collector" },
  { code: "sweep: free every white object", who: "collector" },
];

function tcRun(barrier, step) {
  const color = { A: "black", B: "gray", C: "white" };
  const queue = ["B"];
  const edges = { AC: false, BC: true };
  for (let s = 1; s <= step; s++) {
    if (s === 1) {
      edges.AC = true;
      if (barrier && color.C === "white") {
        color.C = "gray";
        queue.push("C");
      }
    } else if (s === 2) {
      edges.BC = false;
    } else if (s === 3) {
      color.B = "black";
      queue.splice(queue.indexOf("B"), 1);
    } else if (s === 4) {
      while (queue.length) color[queue.shift()] = "black";
    } else if (s === 5) {
      if (color.C === "white") color.C = "freed";
    }
  }
  return { color, queue, edges };
}

registerWidget("arch-03-02-tricolor", (root) => {
  const state = { barrier: false, step: 0, predicted: null };

  const STYLE = {
    black: { fill: "var(--ink)", stroke: "var(--ink)", text: "var(--bone)" },
    gray: { fill: "var(--slate)", stroke: "var(--slate)", text: "var(--bone)" },
    white: { fill: "var(--bone-elevated)", stroke: "var(--ink)", text: "var(--ink)" },
    freed: { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" },
  };
  const POS = { A: { x: 180, y: 22 }, B: { x: 180, y: 120 }, C: { x: 440, y: 70 } };

  function render() {
    const { color, queue, edges } = tcRun(state.barrier, state.step);
    const node = (n) => {
      const p = POS[n];
      const st = STYLE[color[n]];
      return `<rect x="${p.x}" y="${p.y}" width="130" height="44" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.2" ${color[n] === "freed" ? 'stroke-dasharray="4 3"' : ""}/>
        <text x="${p.x + 12}" y="${p.y + 19}" font-family="var(--font-mono)" font-size="12" font-weight="600" fill="${st.text}">${n}</text>
        <text x="${p.x + 12}" y="${p.y + 35}" font-family="var(--font-mono)" font-size="9.5" fill="${st.text}">${color[n]}</text>`;
    };
    const danglingC = color.C === "freed";

    const svg = `
      <svg viewBox="0 0 680 180" role="img" aria-label="Objects A, B and C with tri-color marking state">
        <defs>
          <marker id="arch-03-02-tricolor-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
          <marker id="arch-03-02-tricolor-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        <rect x="16" y="66" width="90" height="44" fill="var(--bone-recessed)" stroke="var(--ink)" stroke-width="1.1"/>
        <text x="61" y="92" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">roots</text>
        <line x1="106" y1="78" x2="176" y2="48" stroke="var(--ink-2)" stroke-width="1.3" marker-end="url(#arch-03-02-tricolor-arr)"/>
        <line x1="106" y1="98" x2="176" y2="136" stroke="var(--ink-2)" stroke-width="1.3" marker-end="url(#arch-03-02-tricolor-arr)"/>
        ${
          edges.AC
            ? `<line x1="310" y1="44" x2="436" y2="84" stroke="${danglingC ? "var(--rubric)" : "var(--ink-2)"}" stroke-width="1.5" marker-end="url(#${danglingC ? "arch-03-02-tricolor-bad" : "arch-03-02-tricolor-arr"})"/>
               <text x="352" y="50" font-family="var(--font-mono)" font-size="9.5" fill="${danglingC ? "var(--rubric)" : "var(--ink-2)"}">A.ref</text>`
            : ""
        }
        ${
          edges.BC
            ? `<line x1="310" y1="140" x2="436" y2="104" stroke="var(--ink-2)" stroke-width="1.3" marker-end="url(#arch-03-02-tricolor-arr)"/>
               <text x="352" y="142" font-family="var(--font-mono)" font-size="9.5" fill="var(--ink-2)">B.ref</text>`
            : `<text x="318" y="160" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">B.ref = null</text>`
        }
        ${node("A")}
        ${node("B")}
        ${node("C")}
        ${state.barrier && state.step >= 1 ? `<text x="440" y="134" font-family="var(--font-mono)" font-size="9.5" fill="var(--ok)">barrier shaded C</text>` : ""}
      </svg>`;

    let note;
    let noteCls = "";
    const st = state.step;
    if (st === 0) {
      note = "Invariant to protect: a black object must never point at a white one, because black objects are never rescanned.";
    } else if (st === 1) {
      note = state.barrier
        ? "The write barrier intercepts the store into black A and shades C gray, so C joins the queue."
        : "Black A now points at white C. The collector will not look at A again.";
      noteCls = state.barrier ? "is-ok" : "is-warn";
    } else if (st === 2) {
      note = state.barrier ? "The gray path through B is gone, but C is already queued." : "The only gray path to C is gone. C is live (A points at it) but nothing left to scan leads there.";
      noteCls = state.barrier ? "is-ok" : "is-bad";
    } else if (st === 3) {
      note = "Scanning B finds <code>B.ref = null</code>, so nothing new is queued; B turns black.";
    } else if (st === 4) {
      note = state.barrier ? "C comes off the queue and is scanned: black, live." : "The gray queue is empty, so marking ends with C still white.";
      noteCls = state.barrier ? "is-ok" : "is-bad";
    } else {
      note = state.barrier
        ? "Sweep finds no white objects. C survives because the barrier kept the black→white edge from hiding it."
        : "Sweep frees white C while A.ref still points at it: a live object reclaimed, the next read of A.ref is a use-after-free.";
      noteCls = state.barrier ? "is-ok" : "is-bad";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.08B</span>
            <h4 class="lab-title">Concurrent Marking and the Write Barrier</h4>
          </div>
          <div class="detent-group">
            ${TC_STEPS.map(
              (_, i) => `<button type="button" data-tcs="${i}" class="${state.step === i ? "is-active" : ""}">${i === 0 ? "Start" : "Step " + i}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tcb ${state.barrier ? "checked" : ""}>write barrier (shade target gray)</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${TC_STEPS[st].who}</span><span>${esc(TC_STEPS[st].code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Gray queue</div><div class="readout-v">${queue.length ? queue.join(", ") : "empty"}</div></div>
            <div class="readout-cell"><div class="readout-k">C</div><div class="readout-v ${danglingC ? "is-bad" : color.C === "black" ? "is-ok" : ""}">${color.C}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "No barrier. The mutator runs <code>A.ref = C;</code> then <code>B.ref = null;</code> while A is black and B is gray. What happens to C?",
          [
            { id: "freed", label: "freed while still live" },
            { id: "survives", label: "survives" },
            { id: "rescan", label: "A gets rescanned" },
          ],
          state.predicted,
          "freed",
          "Black A is never rescanned and B no longer leads to C, so C ends marking white and the sweep frees it, even though A points at it."
        )}
      </div>`;

    root.querySelectorAll("[data-tcs]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.tcs);
        render();
      })
    );
    root.querySelector("[data-tcb]")?.addEventListener("change", (e) => {
      state.barrier = e.target.checked;
      render();
    });
    bindPredict(root, state, render, () => {
      state.barrier = false;
      state.step = 5;
    });
  }

  render();
});

import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and frame helpers (module 04: moves, STL, diagnostics) */
const COLORS = { ink: "var(--ink)", rubric: "var(--rubric)", ok: "var(--ok)", slate: "var(--slate)" };

function tx(x, y, s, o = {}) {
  const anchor = o.anchor ? ` text-anchor="${o.anchor}"` : "";
  const weight = o.bold ? ' font-weight="600"' : "";
  return `<text x="${x}" y="${y}"${anchor} font-family="var(--font-mono)" font-size="${o.size || 11}"${weight} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}

function rc(x, y, w, h, o = {}) {
  const dash = o.dash ? ' stroke-dasharray="4 3"' : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--ink)"}" stroke-width="${o.sw || 1}"${dash}/>`;
}

function arrowDefs(base) {
  const marks = Object.entries(COLORS).map(
    ([k, c]) =>
      `<marker id="${base}-${k}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="${c}" stroke-width="1.4"/></marker>`
  );
  return `<defs>${marks.join("")}</defs>`;
}

function ln(base, d, color, o = {}) {
  const dash = o.dash ? ' stroke-dasharray="5 3"' : "";
  const head = o.head === false ? "" : ` marker-end="url(#${base}-${color})"`;
  return `<path d="${d}" fill="none" stroke="${COLORS[color]}" stroke-width="${o.sw || 1.4}"${dash}${head}/>`;
}

function frame(code, title, controls, subbar, body, predict) {
  return `
    <div class="lab-plate">
      <div class="lab-header">
        <div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>
        <div class="lab-controls">${controls}</div>
      </div>
      ${subbar ? `<div class="lab-subbar">${subbar}</div>` : ""}
      <div class="lab-body">${body}</div>
      ${predict}
    </div>`;
}

function detent(attr, items, cur) {
  const btns = items.map(
    ([k, label]) => `<button type="button" data-${attr}="${k}" class="${String(cur) === k ? "is-active" : ""}">${esc(label)}</button>`
  );
  return `<div class="detent-group">${btns.join("")}</div>`;
}

function toggle(attr, label, on) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr}${on ? " checked" : ""}>${esc(label)}</label>`;
}

function stepper(i, n) {
  return `<div class="detent-group">
    <button type="button" data-nav="prev"${i <= 0 ? " disabled" : ""}>Prev</button>
    <button type="button" data-nav="next"${i >= n - 1 ? " disabled" : ""}>Next</button>
    <button type="button" data-nav="reset">Reset</button>
  </div>`;
}

function codeStrip(badge, code) {
  return `<div class="active-code-strip"><span class="step-badge">${esc(badge)}</span><span>${esc(code)}</span></div>`;
}

function readout(cells) {
  const html = cells.map(
    ([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`
  );
  return `<div class="readout-grid">${html.join("")}</div>`;
}

function predictBar(pred, prompt, options, correct, why) {
  const btns = options.map(
    ([k, label]) =>
      `<button type="button" data-pred="${k}" class="${pred === k ? (k === correct ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`
  );
  const ok = pred === correct;
  const verdict = pred
    ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${why}</div>`
    : "";
  return `<div class="predict-bar"><div class="predict-row"><div class="predict-prompt"><strong>Predict</strong>${prompt}</div><div class="detent-group">${btns.join("")}</div></div>${verdict}</div>`;
}

/* Wire every [data-attr] control; checkboxes report their checked state. */
function bind(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((el) => {
    const isBox = el.tagName === "INPUT";
    el.addEventListener(isBox ? "change" : "click", () => fn(isBox ? el.checked : el.dataset[attr]));
  });
}

function bindNav(root, state, n, render) {
  bind(root, "nav", (v) => {
    if (v === "prev") state.step = Math.max(0, state.step - 1);
    else if (v === "next") state.step = Math.min(n - 1, state.step + 1);
    else state.step = 0;
    render();
  });
}

function rowStyle(i, cur, bad) {
  if (i < cur) return { fill: "var(--bone-elevated)", stroke: "var(--ink)", text: "var(--ink)" };
  if (i === cur) return bad
    ? { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" }
    : { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ink)" };
  return { fill: "var(--bone)", stroke: "var(--rule)", text: "var(--slate)", dash: true };
}


function toggleIf(attr, label, on, enabled) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr}${on ? " checked" : ""}${enabled ? "" : " disabled"}>${esc(label)}</label>`;
}

function varBox(x, y, w, title, val, sty) {
  const s = {
    live: { fill: "var(--bone-elevated)", stroke: "var(--ink)", text: "var(--ink)" },
    ok: { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ink)" },
    dead: { fill: "var(--bone)", stroke: "var(--slate)", text: "var(--slate)", dash: true },
    bad: { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" },
    warn: { fill: "var(--warn-soft)", stroke: "var(--warn)", text: "var(--ink)" },
  }[sty];
  return rc(x, y, w, 52, { fill: s.fill, stroke: s.stroke, dash: s.dash }) +
    tx(x + 12, y + 20, title, { size: 10, fill: "var(--slate)" }) +
    tx(x + 12, y + 40, val, { size: 11, bold: true, fill: s.text });
}

/* =========================================================================
   Plate 01.12A — Copy vs move of a 10 MB vector
   ========================================================================= */
const STEAL_CODE = {
  copy: ["std::vector<char> a(10'000'000);", "std::vector<char> b = a;", "}  // ~b(), then ~a()"],
  move: ["std::vector<char> a(10'000'000);", "std::vector<char> b = std::move(a);", "}  // ~b(), then ~a()"],
};

registerWidget("cpp-04-01-steal", (root) => {
  const state = { mode: "move", step: 0, pred: null };
  const base = "cpp-04-01-steal";

  function render() {
    const i = state.step;
    const mv = state.mode === "move";
    const ended = i === 2;
    const aHollow = mv && i >= 1;
    const full = "ptr=0x6000 size=10M cap=10M";
    const aVal = ended ? "destroyed" : aHollow ? "ptr=null size=0 cap=0" : full;
    const bVal = i === 0 ? "not created" : ended ? "destroyed" : mv ? full : "ptr=0x9000 size=10M cap=10M";
    const owner6000 = ended ? "freed" : aHollow ? "owner: b" : "owner: a";

    const svg = `<svg viewBox="0 0 680 196" role="img" aria-label="Stack headers of a and b and the heap blocks they own">
      ${arrowDefs(base)}
      ${tx(16, 22, "stack · 24-byte headers", { bold: true, size: 10.5 })}
      ${varBox(16, 30, 250, "std::vector<char> a", aVal, ended ? "dead" : aHollow ? "warn" : "live")}
      ${varBox(16, 110, 250, "std::vector<char> b", bVal, i === 0 || ended ? "dead" : "live")}
      ${tx(380, 22, "heap", { bold: true, size: 10.5 })}
      ${varBox(380, 30, 284, "0x6000 · 10 MB block", owner6000, ended ? "dead" : "ok")}
      ${!mv && i >= 1 ? varBox(380, 110, 284, "0x9000 · 10 MB block (new)", ended ? "freed" : "10,000,000 bytes copied in", ended ? "dead" : "warn") : ""}
      ${!ended && !aHollow ? ln(base, "M266 56 L376 56", "ink") : ""}
      ${!ended && i >= 1 ? (mv ? ln(base, "M266 136 L320 136 L320 70 L376 70", "ok") : ln(base, "M266 136 L376 136", "ink")) : ""}
      ${ended ? tx(16, 186, mv ? "delete[] 0x6000 once; ~a(): delete[] nullptr" : "delete[] 0x9000, then delete[] 0x6000", { bold: true, size: 10.5 }) : ""}
    </svg>`;

    const notes = mv
      ? [
          "<code>a</code> is 24 bytes on the stack (<code>ptr</code>, <code>size</code>, <code>capacity</code>) pointing at a 10 MB heap block.",
          "The move constructor copies only the 24-byte header into <code>b</code>, then sets <code>a</code> to null, 0, 0. No allocation, O(1).",
          "<code>~b()</code> frees <code>0x6000</code>. <code>~a()</code> calls <code>delete[]</code> on <code>nullptr</code>, a safe no-op.",
        ]
      : [
          "<code>a</code> is 24 bytes on the stack (<code>ptr</code>, <code>size</code>, <code>capacity</code>) pointing at a 10 MB heap block.",
          "The copy constructor allocates a new 10 MB block at <code>0x9000</code> and copies every byte. Both vectors own independent buffers.",
          "Each destructor frees its own block: two <code>delete[]</code> calls, and the 10 MB copy was wasted if <code>a</code> was never used again.",
        ];

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.12A</span>`,
      "Copy vs. Move: Who Owns 0x6000",
      detent("mode", [["copy", "b = a"], ["move", "b = std::move(a)"]], state.mode),
      stepper(i, 3),
      `${codeStrip(`Step ${i + 1}`, STEAL_CODE[state.mode][i])}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${i === 1 ? (mv ? "is-ok" : "is-warn") : ""}">${notes[i]}</div>
       ${readout([
         ["New heap allocations", mv ? "0" : "1 (10 MB)", mv ? "is-ok" : "is-warn"],
         ["Bytes copied", mv ? "24 (the header)" : "10,000,000 + header", mv ? "is-ok" : "is-warn"],
         ["Time", mv ? "O(1)" : "O(n)", ""],
       ])}`,
      predictBar(
        state.pred,
        "How many bytes does <code>std::vector&lt;char&gt; b = std::move(a);</code> copy for a 10 MB vector?",
        [["24", "24"], ["10m", "10,000,000"], ["0", "0"]],
        "24",
        "The move constructor copies the 24-byte header (<code>ptr</code>, <code>size</code>, <code>capacity</code>) and nulls <code>a</code>. The 10 MB block itself never moves."
      )
    );

    bindNav(root, state, 3, render);
    bind(root, "mode", (v) => { state.mode = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.mode = "move"; state.step = 1; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.12B — vector growth: noexcept move vs copy fallback
   ========================================================================= */
const GROW_KIND = {
  nx: { label: "Order(Order&&) noexcept", op: "move" },
  plain: { label: "move ctor without noexcept", op: "copy" },
  hypo: { label: "if vector moved anyway", op: "move" },
};

function growState(kind, thr, step) {
  const op = GROW_KIND[kind].op;
  const fail = thr && step >= 4;
  const old = [0, 1, 2, 3].map((k) => (op === "move" && k < Math.min(step, fail ? 4 : step) ? "moved-from" : `O${k}`));
  if (op === "move" && fail) old[3] = "O3";
  const nw = Array.from({ length: 8 }, (_, k) => {
    if (k < 4 && k < step && !(fail && k === 3)) return op === "move" ? `O${k} (moved)` : `O${k} (copy)`;
    if (k === 4 && step === 5 && !thr) return "O4 (new)";
    return "";
  });
  let outcome = "";
  if (fail) {
    if (kind === "nx") outcome = "terminate";
    else if (kind === "plain") outcome = step === 5 ? "rolledback" : "throwing";
    else outcome = "broken";
  } else if (step === 5) outcome = "done";
  if (outcome === "rolledback") for (let k = 0; k < 8; k++) nw[k] = "";
  return { old, nw, outcome, op };
}

registerWidget("cpp-04-01-noexcept-growth", (root) => {
  const state = { kind: "nx", thr: false, step: 0, pred: null };

  function render() {
    const i = state.step;
    const g = growState(state.kind, state.thr, i);
    const oldFreed = g.outcome === "done";
    const newFreed = g.outcome === "rolledback";

    const cell = (x, y, w, v, hot) => {
      const hollow = v === "moved-from";
      const fill = hot ? "var(--rubric-soft)" : hollow ? "var(--warn-soft)" : v ? "var(--ok-soft)" : "var(--bone)";
      const stroke = hot ? "var(--rubric)" : hollow ? "var(--warn)" : v ? "var(--ok)" : "var(--rule)";
      return rc(x, y, w, 40, { fill, stroke, dash: !v }) +
        tx(x + w / 2, y + 25, v || "raw", { anchor: "middle", size: 10, bold: !!v && !hollow, fill: v ? "var(--ink)" : "var(--slate)" });
    };
    const throwing = state.thr && i === 4;
    const oldRow = g.old.map((v, k) => cell(16 + k * 86, 34, 82, v, throwing && k === 3)).join("");
    const newRow = g.nw.map((v, k) => cell(16 + k * 82, 116, 78, v, false)).join("");

    const svg = `<svg viewBox="0 0 680 186" role="img" aria-label="Old capacity-4 buffer and new capacity-8 buffer during relocation">
      ${tx(16, 26, oldFreed ? "old buffer · cap 4 · freed" : "old buffer · cap 4", { bold: true, size: 10.5, fill: oldFreed ? "var(--slate)" : "var(--ink)" })}
      ${oldRow}
      ${tx(16, 108, newFreed ? "new buffer · cap 8 · freed" : "new buffer · cap 8", { bold: true, size: 10.5, fill: newFreed ? "var(--slate)" : "var(--ink)" })}
      ${newRow}
      ${g.outcome === "terminate" ? tx(16, 178, "noexcept move threw: std::terminate", { bold: true, size: 10.5, fill: "var(--rubric)" }) : ""}
    </svg>`;

    const code = i === 0
      ? "orders.push_back(o4);  // size 4 == capacity 4"
      : i <= 4
      ? `${g.op === "move" ? "move" : "copy"}-construct O${i - 1} into the new buffer${state.thr && i === 4 ? "  // throws" : ""}`
      : g.outcome === "done" ? "construct O4, free the old buffer" : "after the exception";

    let note;
    let cls = "";
    if (i === 0) {
      note = "The vector allocates a capacity-8 buffer and must relocate 4 existing elements. It checks <code>std::is_nothrow_move_constructible_v&lt;Order&gt;</code> at compile time to pick move or copy.";
    } else if (i <= 3 || (i === 4 && !state.thr)) {
      note = g.op === "move"
        ? "Moving steals each element's resources; the old slot is left moved-from."
        : "Without <code>noexcept</code>, the vector copies. The old elements stay intact in case a later copy throws.";
    } else if (g.outcome === "done") {
      note = g.op === "move" ? "All four moved in O(1) each, then <code>O4</code> was built and the old buffer freed." : "All four were deep-copied: correct, but every reallocation pays full copies.";
      cls = g.op === "move" ? "is-ok" : "is-warn";
    } else if (g.outcome === "terminate") {
      note = "A <code>noexcept</code> move that throws does not propagate: the runtime calls <code>std::terminate</code>. The vector relies on the promise.";
      cls = "is-bad";
    } else if (g.outcome === "throwing") {
      note = "Copying <code>O3</code> throws. The old buffer still holds <code>O0</code>–<code>O3</code> untouched.";
      cls = "is-warn";
    } else if (g.outcome === "rolledback") {
      note = "The vector destroys the partial copies and frees the new buffer. The original 4 elements are unchanged: the strong exception guarantee holds.";
      cls = "is-ok";
    } else {
      note = "<code>O0</code>–<code>O2</code> are already hollowed out and <code>O3</code> threw. The vector cannot restore its original state, so <code>push_back</code> would break the strong guarantee. That is why it refuses to use a move that may throw.";
      cls = "is-bad";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.12B</span>`,
      "Growth Relocation: noexcept Move or Copy",
      detent("kind", Object.entries(GROW_KIND).map(([k, v]) => [k, v.label]), state.kind),
      `${stepper(i, 6)}${toggle("thr", "Relocating O3 throws", state.thr)}`,
      `${codeStrip(`Step ${i + 1} of 6`, code)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${cls}">${note}</div>
       ${readout([
         ["Vector relocates by", g.op === "move" ? "move" : "copy", g.op === "move" ? "is-ok" : "is-warn"],
         ["is_nothrow_move_constructible", state.kind === "nx" ? "true" : "false", ""],
       ])}`,
      predictBar(
        state.pred,
        "<code>Order</code> is copyable and has a hand-written move constructor without <code>noexcept</code>. On growth, the vector…",
        [["move", "Moves each element"], ["copy", "Copies each element"], ["error", "Fails to compile"]],
        "copy",
        "A move that may throw could leave the old elements hollowed out mid-relocation. To keep the strong guarantee, the vector falls back to copying."
      )
    );

    bindNav(root, state, 6, render);
    bind(root, "kind", (v) => { state.kind = v; state.step = 0; render(); });
    bind(root, "thr", (v) => { state.thr = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.kind = "plain"; state.thr = false; state.step = 5; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.12C — Forwarding references and std::forward
   ========================================================================= */
const FWD_ARGS = {
  lv: { call: "wrap(s)", cat: "lvalue", T: "T = std::string&", arg: "arg: std::string& (& && → &)", fwdCat: "lvalue", fwdSink: "copy" },
  pr: { call: 'wrap(std::string("hi"))', cat: "prvalue", T: "T = std::string", arg: "arg: std::string&&", fwdCat: "xvalue", fwdSink: "move" },
  xv: { call: "wrap(std::move(s))", cat: "xvalue", T: "T = std::string", arg: "arg: std::string&&", fwdCat: "xvalue", fwdSink: "move" },
};

registerWidget("cpp-04-01-forward", (root) => {
  const state = { arg: "pr", fwd: true, pred: null };
  const base = "cpp-04-01-forward";

  function render() {
    const A = FWD_ARGS[state.arg];
    const passCat = state.fwd ? A.fwdCat : "lvalue";
    const sink = state.fwd ? A.fwdSink : "copy";
    const wasted = sink === "copy" && A.cat !== "lvalue";

    const svg = `<svg viewBox="0 0 680 176" role="img" aria-label="Caller, wrap, and sink with the value category at each hop">
      ${arrowDefs(base)}
      ${varBox(16, 30, 196, "caller", A.call, "live")}
      ${tx(16, 100, A.cat, { size: 10.5, bold: true, fill: "var(--slate)" })}
      ${ln(base, "M212 56 L246 56", "ink")}
      ${rc(250, 30, 236, 52)}
      ${tx(262, 50, A.T, { size: 10, fill: "var(--slate)" })}
      ${tx(262, 70, A.arg, { size: 10.5, bold: true })}
      ${tx(250, 100, "arg has a name: an lvalue", { size: 10.5, bold: true, fill: "var(--slate)" })}
      ${ln(base, "M486 56 L520 56", sink === "move" ? "ok" : wasted ? "rubric" : "ink")}
      ${varBox(524, 30, 140, "sink(...)", sink === "move" ? "move ctor" : "copy ctor", sink === "move" ? "ok" : wasted ? "bad" : "live")}
      ${tx(16, 140, `passes ${state.fwd ? "std::forward<T>(arg)" : "arg"} → ${passCat}`, { bold: true, fill: wasted ? "var(--rubric)" : "var(--ink)" })}
      ${tx(16, 162, "template <typename T> void wrap(T&& arg)", { size: 10.5, fill: "var(--slate)" })}
    </svg>`;

    let note;
    if (!state.fwd && A.cat !== "lvalue") note = "Inside <code>wrap</code>, <code>arg</code> has a name, so passing it plainly is an lvalue. The caller's temporary is copied instead of moved.";
    else if (state.arg === "lv") note = "For an lvalue, <code>T</code> deduces to <code>std::string&amp;</code>, and <code>&amp; &amp;&amp;</code> collapses to <code>&amp;</code>. <code>std::forward</code> keeps it an lvalue, so <code>sink</code> copies and the caller's <code>s</code> stays intact.";
    else note = "For an rvalue, <code>T</code> deduces to plain <code>std::string</code>. <code>std::forward&lt;T&gt;(arg)</code> casts <code>arg</code> back to an rvalue, so <code>sink</code> moves.";

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.12C</span>`,
      "Perfect Forwarding Through wrap(T&& arg)",
      detent("arg", Object.entries(FWD_ARGS).map(([k, a]) => [k, a.call]), state.arg),
      toggle("fwd", "sink(std::forward<T>(arg))", state.fwd),
      `${codeStrip("Body", state.fwd ? "sink(std::forward<T>(arg));" : "sink(arg);")}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${wasted ? "is-bad" : sink === "move" ? "is-ok" : ""}">${note}</div>
       ${readout([
         ["Caller passes", A.cat, ""],
         ["sink receives", passCat, ""],
         ["sink runs", sink === "move" ? "move constructor" : "copy constructor", sink === "move" ? "is-ok" : wasted ? "is-bad" : ""],
       ])}`,
      predictBar(
        state.pred,
        "The body is <code>sink(arg);</code> without <code>std::forward</code>. What does <code>wrap(std::string(\"hi\"))</code> make <code>sink</code> do?",
        [["copy", "Copy"], ["move", "Move"], ["error", "Compile error"]],
        "copy",
        "Inside <code>wrap</code>, <code>arg</code> is a named variable and therefore an lvalue, whatever the caller passed. Only <code>std::forward&lt;T&gt;</code> restores the rvalue."
      )
    );

    bind(root, "arg", (v) => { state.arg = v; render(); });
    bind(root, "fwd", (v) => { state.fwd = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.arg = "pr"; state.fwd = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.13A — push_back reallocation leaves a reference dangling
   ========================================================================= */
registerWidget("cpp-04-02-realloc", (root) => {
  const state = { reserve: false, index: false, step: 0, pred: null };
  const base = "cpp-04-02-realloc";

  function render() {
    const i = state.step;
    const r = state.reserve;
    const moved = !r && i >= 2;
    const vals = (n) => [10, 20, 30, 40, 50].slice(0, n);
    const row = (y, title, cap, values, sty) => {
      const dead = sty === "dead";
      let out = tx(140, y - 8, title, { size: 10.5, bold: true, fill: dead ? "var(--slate)" : "var(--ink)" });
      for (let k = 0; k < cap; k++) {
        const v = values[k];
        const has = v !== undefined;
        out += rc(140 + k * 64, y, 60, 40, { fill: dead ? "var(--bone)" : has ? "var(--bone-elevated)" : "var(--bone)", stroke: dead ? "var(--slate)" : has ? "var(--ink)" : "var(--rule)", dash: dead || !has }) +
          tx(170 + k * 64, y + 25, has ? String(v) : "raw", { anchor: "middle", size: 11, bold: has && !dead, fill: has && !dead ? "var(--ink)" : "var(--slate)" });
      }
      return out;
    };

    const top = r ? "" : row(40, moved ? "0x6000 · capacity 4 · freed" : "0x6000 · capacity 4", 4, vals(4), moved ? "dead" : "live");
    const bottomShown = r || moved;
    const bottom = bottomShown ? row(124, "0x7000 · capacity 8", 8, vals(i >= 2 ? 5 : 4), "live") : "";
    const refTarget = r ? "0x7000" : "0x6000";
    const dangling = !state.index && moved;
    const holder = i >= 1
      ? state.index
        ? varBox(16, 40, 110, "size_t i", "0", "live")
        : varBox(16, 40, 110, "int& first", `→ ${refTarget}`, dangling ? "bad" : "live")
      : "";
    const refArrow = i >= 1 && !state.index
      ? r ? ln(base, "M71 92 L71 144 L136 144", "ok") : ln(base, "M126 60 L136 60", dangling ? "rubric" : "ok", { dash: dangling })
      : "";
    const result = i === 3
      ? state.index ? "x = v[i] reads the current buffer: 10" : dangling ? "x = first reads freed 0x6000: UB" : "x = first: 10"
      : "";

    const svg = `<svg viewBox="0 0 680 196" role="img" aria-label="Vector buffers before and after push_back, and what first refers to">
      ${arrowDefs(base)}
      ${top}
      ${bottom}
      ${holder}
      ${refArrow}
      ${result ? tx(16, 190, result, { bold: true, fill: dangling ? "var(--rubric)" : "var(--ok)" }) : ""}
    </svg>`;

    const codes = [
      r ? "std::vector<int> v = {10, 20, 30, 40}; v.reserve(8);" : "std::vector<int> v = {10, 20, 30, 40};",
      state.index ? "size_t i = 0;" : "int& first = v[0];",
      "v.push_back(50);",
      state.index ? "int x = v[i];" : "int x = first;",
    ];
    const notes = [
      r ? "<code>reserve(8)</code> reallocates once, up front, into <code>0x7000</code>. Capacity 8 now covers the coming push." : "Size 4 equals capacity 4: the buffer at <code>0x6000</code> is full.",
      state.index ? "An index names a position, not an address, so it survives any reallocation." : `<code>first</code> holds the address of <code>v[0]</code>: <code>${refTarget}</code>.`,
      r ? "Size 5 fits within capacity 8, so <code>push_back</code> constructs in place and nothing moves." : "Size would exceed capacity. The vector allocates <code>0x7000</code>, moves the 4 ints, and frees <code>0x6000</code>.",
      state.index ? "<code>v[i]</code> always reads through the vector's current buffer." : dangling ? "<code>first</code> still points into the freed block: use-after-free. It only crashes sometimes, because a vector with spare capacity would not have reallocated here." : "No reallocation happened, so <code>first</code> is still valid.",
    ];
    const cls = i === 3 ? (dangling ? "is-bad" : "is-ok") : i === 2 && moved ? "is-warn" : "";

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.13A</span>`,
      "push_back Past Capacity Moves Every Element",
      stepper(i, 4),
      `${toggle("reserve", "Call v.reserve(8) first", r)}${toggle("index", "Hold index 0 instead of int&", state.index)}`,
      `${codeStrip(`Step ${i + 1}`, codes[i])}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${cls}">${notes[i]}</div>`,
      predictBar(
        state.pred,
        "<code>v</code> has size 4 and capacity 4 at <code>0x6000</code>. On <code>v.push_back(50)</code>, what happens to <code>0x6000</code>?",
        [["extend", "Extended in place"], ["moved", "Copied to a new block, then freed"], ["kept", "Kept; v uses both blocks"]],
        "moved",
        "A vector is one contiguous block. Growing means allocating a bigger block, moving every element, and freeing the old one, which invalidates every pointer, reference and iterator into it."
      )
    );

    bindNav(root, state, 4, render);
    bind(root, "reserve", (v) => { state.reserve = v; render(); });
    bind(root, "index", (v) => { state.index = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.reserve = false; state.index = false; state.step = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.13B — What growth moves in each container
   ========================================================================= */
const CONTAINERS = {
  vector: {
    name: "vector", op: "v.push_back(50) past capacity", it: false, ref: false, lookup: "index O(1)", insert: "end amortized O(1)",
    index: null,
    before: { elems: [{ t: "0x6000 · one contiguous block", c: ["10", "20", "30", "40"] }] },
    after: { elems: [{ t: "0x6000 · freed", c: ["10", "20", "30", "40"], s: "dead" }, { t: "0x7000 · new block", c: ["10", "20", "30", "40", "50"], s: "moved" }] },
    note: "Every element moved to a new address, so iterators, pointers, and references all dangle.",
  },
  deque: {
    name: "deque", op: "d.push_back(50) needs a new chunk", it: false, ref: true, lookup: "index O(1)", insert: "both ends O(1)",
    before: { index: [{ t: "chunk map @ 0x3000", c: ["c0"] }], elems: [{ t: "chunk c0 (full)", c: ["10", "20", "30", "40"] }] },
    after: {
      index: [{ t: "0x3000 · freed", c: ["c0"], s: "dead" }, { t: "chunk map @ 0x3100", c: ["c0", "c1"], s: "moved" }],
      elems: [{ t: "chunk c0 · same address", c: ["10", "20", "30", "40"] }, { t: "chunk c1 · new", c: ["50"], s: "fresh" }],
    },
    note: "The chunk map was reallocated, and iterators point into it, so they are invalidated. The chunks themselves never move, so references to elements stay valid.",
  },
  list: {
    name: "list", op: "l.push_back(50)", it: true, ref: true, lookup: "O(n) scan", insert: "O(1) at iterator",
    before: { elems: [{ t: "separate nodes linked prev/next", c: ["10", "20", "30", "40"], gap: true }] },
    after: { elems: [{ t: "same nodes + one new node", c: ["10", "20", "30", "40", "50"], gap: true, fresh: 4 }] },
    note: "A new node is linked in; no existing node moves. Only iterators and references to an erased node are ever invalidated.",
  },
  map: {
    name: "map", op: "m.insert({50, ...})", it: true, ref: true, lookup: "O(log n)", insert: "O(log n)",
    before: { elems: [{ t: "red-black tree nodes", c: ["10", "20", "30", "40"], gap: true }] },
    after: { elems: [{ t: "same nodes + one; only links rebalance", c: ["10", "20", "30", "40", "50"], gap: true, fresh: 4 }] },
    note: "Rebalancing rewrites parent/child links but never relocates a node, so iterators and references stay valid.",
  },
  umap: {
    name: "unordered_map", op: "insert triggers a rehash", it: false, ref: true, lookup: "avg O(1)", insert: "avg O(1)",
    before: { index: [{ t: "buckets @ 0x3000 · 4", c: ["b0", "b1", "b2", "b3"] }], elems: [{ t: "per-element nodes", c: ["10", "20", "30", "40"], gap: true }] },
    after: {
      index: [{ t: "0x3000 · freed", c: ["b0", "b1", "b2", "b3"], s: "dead" }, { t: "buckets @ 0x3100 · 8", c: ["b0", "b1", "b2", "b3", "b4", "b5", "b6", "b7"], s: "moved" }],
      elems: [{ t: "same nodes, relinked", c: ["10", "20", "30", "40", "50"], gap: true, fresh: 4 }],
    },
    note: "The bucket array was resized and nodes relinked into new buckets, so iterators are invalidated. The nodes themselves never move, so references stay valid.",
  },
};

function groupsSvg(groups, y) {
  let x = 16;
  let out = "";
  groups.forEach((g) => {
    const w = 42;
    const step = g.gap ? 54 : 42;
    const sty = g.s || "";
    out += tx(x, y - 8, g.t, { size: 10, bold: true, fill: sty === "dead" ? "var(--slate)" : "var(--ink)" });
    g.c.forEach((v, k) => {
      const fresh = sty === "fresh" || (g.fresh !== undefined && k >= g.fresh);
      const fill = sty === "dead" ? "var(--bone)" : sty === "moved" ? "var(--rubric-soft)" : fresh ? "var(--ok-soft)" : "var(--bone-elevated)";
      const stroke = sty === "dead" ? "var(--slate)" : sty === "moved" ? "var(--rubric)" : fresh ? "var(--ok)" : "var(--ink)";
      out += rc(x + k * step, y, w, 32, { fill, stroke, dash: sty === "dead" }) +
        tx(x + k * step + w / 2, y + 21, v, { anchor: "middle", size: 10.5, fill: sty === "dead" ? "var(--slate)" : "var(--ink)" });
      if (g.gap && k > 0) out += `<line x1="${x + k * step - 12}" y1="${y + 16}" x2="${x + k * step}" y2="${y + 16}" stroke="var(--ink-2)" stroke-width="1"/>`;
    });
    x += (g.c.length - 1) * step + w + 28;
  });
  return out;
}

registerWidget("cpp-04-02-invalidation", (root) => {
  const state = { c: "umap", grown: false, pred: null };

  function render() {
    const C = CONTAINERS[state.c];
    const view = state.grown ? C.after : C.before;
    const svg = `<svg viewBox="0 0 680 170" role="img" aria-label="Index structure and element storage before and after growth">
      ${tx(16, 18, "INDEX STRUCTURE", { size: 9.5, bold: true, fill: "var(--slate)" })}
      ${view.index ? groupsSvg(view.index, 44) : tx(16, 54, "none: elements are the only allocation", { size: 10.5, fill: "var(--slate)" })}
      ${tx(16, 98, "ELEMENTS", { size: 9.5, bold: true, fill: "var(--slate)" })}
      ${groupsSvg(view.elems, 124)}
    </svg>`;
    const yes = (b) => (b ? "valid" : "invalidated");

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.13B</span>`,
      "What Growth Moves: Iterators vs. References",
      detent("c", Object.entries(CONTAINERS).map(([k, c]) => [k, c.name]), state.c),
      detent("grown", [["0", "Before"], ["1", `After: ${C.op}`]], state.grown ? "1" : "0"),
      `<div class="svg-stage">${svg}</div>
       <div class="plate-note ${state.grown ? (C.ref ? (C.it ? "is-ok" : "is-warn") : "is-bad") : ""}">${state.grown ? C.note : `Before growth: every iterator and reference into the <code>${esc(C.name)}</code> is valid. Switch to After.`}</div>
       ${readout([
         ["Iterators after growth", state.grown ? yes(C.it) : "valid", state.grown ? (C.it ? "is-ok" : "is-bad") : ""],
         ["References after growth", state.grown ? yes(C.ref) : "valid", state.grown ? (C.ref ? "is-ok" : "is-bad") : ""],
         ["Lookup", C.lookup, ""],
         ["Insert", C.insert, ""],
       ])}`,
      predictBar(
        state.pred,
        "An <code>unordered_map</code> insert triggers a rehash. Is a reference to an existing element still valid?",
        [["valid", "Yes, still valid"], ["dangling", "No, it dangles"]],
        "valid",
        "Rehashing resizes the bucket array and relinks nodes, but each element lives in its own heap node that never moves. Iterators are invalidated; references are not."
      )
    );

    bind(root, "c", (v) => { state.c = v; render(); });
    bind(root, "grown", (v) => { state.grown = v === "1"; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.c = "umap"; state.grown = true; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.14A — How a flush_wal() failure reaches main()
   ========================================================================= */
const MECH = {
  code: { label: "error code", sig: "[[nodiscard]]? std::error_code flush_wal();" },
  expected: { label: "std::expected", sig: "std::expected<uint64_t, std::error_code> flush_wal();" },
  exc: { label: "exception", sig: "uint64_t flush_wal();  // throws std::system_error" },
};

registerWidget("cpp-04-03-error-paths", (root) => {
  const state = { mech: "code", ignore: true, nodiscard: false, nx: false, pred: null };
  const base = "cpp-04-03-error-paths";

  function outcome() {
    if (state.mech === "code") {
      if (!state.ignore) return { key: "handled", text: "commit returns the code; main handles it", cls: "is-ok" };
      if (state.nodiscard) return { key: "build", text: "warning: ignoring [[nodiscard]] value", cls: "is-warn" };
      return { key: "silent", text: "commit reports success; WAL not durable", cls: "is-bad" };
    }
    if (state.mech === "expected") return { key: "handled", text: "if (!r) return std::unexpected(r.error());", cls: "is-ok" };
    if (state.nx) return { key: "terminate", text: "exception escapes noexcept: std::terminate", cls: "is-bad" };
    return { key: "caught", text: "unwinds commit(); main's catch runs", cls: "is-ok" };
  }

  function render() {
    const o = outcome();
    const exc = state.mech === "exc";
    const frameBox = (y, name, sub, hot) =>
      rc(16, y, 300, 44, { fill: hot === "bad" ? "var(--rubric-soft)" : hot === "skip" ? "var(--bone)" : "var(--bone-elevated)", stroke: hot === "bad" ? "var(--rubric)" : hot === "skip" ? "var(--slate)" : "var(--ink)", dash: hot === "skip" }) +
      tx(28, y + 19, name, { size: 11, bold: true }) +
      tx(28, y + 35, sub, { size: 10, fill: "var(--slate)" });

    const commitSub = exc ? (state.nx ? "noexcept: cannot let it escape" : "frame unwinds; destructors run") : state.mech === "code" && state.ignore ? "flush_wal();  // result ignored" : "checks the result, returns it";
    const mainSub = o.key === "terminate" ? "catch never reached" : o.key === "silent" ? "sees success" : o.key === "build" ? "never built: -Werror stops it" : "handles the failure";
    const color = o.cls === "is-ok" ? "ok" : o.cls === "is-warn" ? "slate" : "rubric";
    const path = exc
      ? state.nx ? ln(base, "M316 150 L346 150 L346 94 L322 94", "rubric") : ln(base, "M316 150 L356 150 L356 38 L322 38", "ok")
      : state.mech === "code" && state.ignore ? ln(base, "M316 150 L346 150 L346 94 L322 94", color, { dash: true })
      : ln(base, "M316 150 L346 150 L346 94 L322 94", "ok") + ln(base, "M316 94 L366 94 L366 38 L322 38", "ok");

    const svg = `<svg viewBox="0 0 680 200" role="img" aria-label="Call stack main, commit, flush_wal and the path the error takes">
      ${arrowDefs(base)}
      ${frameBox(16, "main()", mainSub, o.key === "terminate" || o.key === "silent" ? "bad" : "")}
      ${frameBox(72, "commit()", commitSub, exc && !state.nx ? "skip" : o.key === "silent" || o.key === "terminate" ? "bad" : "")}
      ${frameBox(128, "flush_wal()", "fails: disk full (ENOSPC)", "")}
      ${path}
      ${rc(392, 16, 272, 156, { fill: "var(--bone)", stroke: "var(--rule)" })}
      ${tx(404, 36, "WHAT TRAVELS UP", { size: 10, bold: true, fill: "var(--slate)" })}
      ${tx(404, 60, exc ? "std::system_error object" : state.mech === "code" ? "std::error_code return value" : "expected holding the error", { size: 10.5 })}
      ${tx(404, 82, exc ? "via unwinding, not returns" : "via each return statement", { size: 10.5 })}
      ${tx(404, 104, exc ? "happy path: zero cost" : "happy path: one check", { size: 10.5 })}
      ${tx(404, 126, exc ? "exception object: runtime-allocated" : "heap allocation: none", { size: 10.5 })}
      ${tx(16, 192, o.text, { bold: true, size: 10.5, fill: o.cls === "is-ok" ? "var(--ok)" : o.cls === "is-warn" ? "var(--warn)" : "var(--rubric)" })}
    </svg>`;

    let note;
    if (state.mech === "code") {
      note = !state.ignore
        ? "Error codes are fast and explicit, but every frame must check and pass the code along by hand."
        : state.nodiscard
        ? "<code>[[nodiscard]]</code> makes the compiler warn on the discarded result, and <code>-Werror</code> turns that into a build failure, before tests even run."
        : "Nothing forces <code>commit()</code> to look at the returned code. It carries on as if the WAL were flushed: a silent durability bug.";
    } else if (state.mech === "expected") {
      note = "The error is part of the return type, so the caller cannot reach the <code>uint64_t</code> without facing the failure case. No heap allocation, and the reason travels with it.";
    } else {
      note = state.nx
        ? "<code>noexcept</code> is a hard contract. An exception reaching its boundary is not propagated: the runtime calls <code>std::terminate</code> and <code>main</code>'s catch never runs."
        : "The throw skips the rest of <code>commit()</code>, running its destructors on the way, and lands in <code>main</code>'s catch. Zero cost until something throws; expensive when it does.";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.14A</span>`,
      "Three Ways a Failure Travels Up the Stack",
      detent("mech", Object.entries(MECH).map(([k, m]) => [k, m.label]), state.mech),
      `${toggleIf("ignore", "commit() ignores the result", state.ignore && state.mech === "code", state.mech === "code")}
       ${toggleIf("nodiscard", "[[nodiscard]] + -Werror", state.nodiscard && state.mech === "code", state.mech === "code")}
       ${toggleIf("nx", "commit() is noexcept", state.nx && exc, exc)}`,
      `${codeStrip("flush_wal", state.mech === "code" ? (state.nodiscard ? "[[nodiscard]] std::error_code flush_wal();" : "std::error_code flush_wal();") : MECH[state.mech].sig)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${o.cls}">${note}</div>`,
      predictBar(
        state.pred,
        "An exception escapes a function marked <code>noexcept</code>. What happens?",
        [["prop", "It propagates to the caller"], ["term", "std::terminate is called"], ["code", "It becomes an error code"]],
        "term",
        "<code>noexcept</code> promises no exception escapes. If one does, C++ does not propagate it; it calls <code>std::terminate</code> immediately."
      )
    );

    bind(root, "mech", (v) => { state.mech = v; render(); });
    bind(root, "ignore", (v) => { state.ignore = v; render(); });
    bind(root, "nodiscard", (v) => { state.nodiscard = v; render(); });
    bind(root, "nx", (v) => { state.nx = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.mech = "exc"; state.nx = true; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.14B — ASan shadow memory: redzones, partial granules, quarantine
   ========================================================================= */
const HEAP_BASE = 0x602000000000n;
const A_ADDR = 0x602000000010n;

function shadowBytes(n, freed) {
  const g = ["fa", "fa", "00", n === 4 ? "00" : "04", "fa", "fa"];
  if (freed) { g[2] = "fd"; g[3] = "fd"; }
  return g;
}

function hex(b, w) {
  return "0x" + b.toString(16).padStart(w, "0");
}

registerWidget("cpp-04-03-asan-shadow", (root) => {
  const state = { n: 3, acc: "over", pred: null };

  function render() {
    const n = state.n;
    const freed = state.acc === "uaf";
    const idx = state.acc === "last" ? n - 1 : state.acc === "over" ? n : 0;
    const addr = A_ADDR + BigInt(idx * 4);
    const gIdx = Number((addr - HEAP_BASE) / 8n);
    const sh = shadowBytes(n, freed);
    const kHex = sh[gIdx];
    const kNum = parseInt(kHex, 16);
    const kSigned = kNum >= 128 ? kNum - 256 : kNum;
    const lowBits = Number(addr & 7n);
    const last = lowBits + 4 - 1;
    const report = kSigned !== 0 && last >= kSigned;
    const kind = !report ? "no report" : freed ? "heap-use-after-free" : "heap-buffer-overflow";
    const shadowAddr = (addr >> 3n) + 0x7fff8000n;

    const lbl = (k) => {
      if (k < 2) return "left rz";
      if (k > 3) return "right rz";
      if (freed) return "freed";
      if (k === 2) return "a[0..1]";
      return n === 4 ? "a[2..3]" : "a[2] + rz";
    };
    const cells = sh.map((b, k) => {
      const hot = k === gIdx;
      const cls = hot ? (report ? "is-oob" : "is-selected") : b === "00" || b === "04" ? "" : "is-past-array";
      return `<div class="byte-cell ${cls}"><span class="byte-addr">…${(HEAP_BASE + BigInt(k * 8)).toString(16).slice(-3)}</span><span class="byte-hex">${b}</span><span class="byte-lbl">${lbl(k)}</span></div>`;
    }).join("");

    const code = freed ? "delete[] a; a[0] = 1;" : `a[${idx}] = 1;  // a = new int[${n}]`;
    const check = kSigned === 0
      ? "shadow 00: all 8 bytes addressable"
      : kSigned < 0
      ? `shadow ${kHex} is negative: every byte poisoned`
      : `(addr & 7) + 4 − 1 = ${lowBits} + 3 = ${last} ${last >= kSigned ? "≥" : "<"} ${kSigned}`;

    let note;
    if (!report) note = n === 3 && idx === 2
      ? "<code>a[2]</code> covers bytes 0–3 of the granule. Shadow <code>04</code> says only the first 4 bytes are addressable, so the access is clean."
      : "The access lands in a granule whose shadow byte is <code>00</code>, so ASan lets it through.";
    else if (freed) note = "<code>delete[]</code> poisoned the block as <code>fd</code> and put it in quarantine instead of reusing it, so the stale write traps on this instruction.";
    else if (kSigned > 0) note = "The granule is only partly valid: shadow <code>04</code> marks the first 4 of its 8 bytes. <code>a[3]</code> starts at byte 4, so ASan reports it even though it shares a granule with valid data.";
    else note = "One past the end lands in the redzone ASan placed after the allocation. Its shadow byte <code>fa</code> is poisoned, so the write aborts with the exact address and allocation stack.";

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.14B</span>`,
      "ASan Shadow Memory: One Byte per 8-Byte Granule",
      detent("n", [["4", "a = new int[4]"], ["3", "a = new int[3]"]], String(n)),
      detent("acc", [["last", `a[${n - 1}] = 1 (last)`], ["over", `a[${n}] = 1 (one past)`], ["uaf", "delete[] a; a[0] = 1"]], state.acc),
      `${codeStrip("Access", code)}
       <div class="formula-banner"><span>shadow = (addr &gt;&gt; 3) + 0x7fff8000 = (${hex(addr, 12)} &gt;&gt; 3) + 0x7fff8000</span><span class="formula-result">${hex(shadowAddr, 12)} → ${kHex}</span></div>
       <div class="byte-strip-wrap"><div class="byte-strip" style="grid-template-columns: repeat(6, minmax(78px, 1fr)); min-width: 0;">${cells}</div></div>
       <div class="plate-note ${report ? "is-bad" : "is-ok"}">${note}</div>
       ${readout([
         ["Access", `4 bytes at ${hex(addr, 12)}`, ""],
         ["Shadow check", check, ""],
         ["ASan", kind, report ? "is-bad" : "is-ok"],
       ])}`,
      predictBar(
        state.pred,
        "<code>a = new int[3]</code> (12 bytes). Does ASan catch <code>a[3] = 1</code>, which lands inside the half-valid granule at <code>…018</code>?",
        [["yes", "Yes"], ["no", "No: granules are 8 bytes"]],
        "yes",
        "The granule's shadow byte is <code>04</code>: only its first 4 bytes are valid. <code>a[3]</code> touches bytes 4–7, so the check <code>4 + 3 ≥ 4</code> reports a heap-buffer-overflow."
      )
    );

    bind(root, "n", (v) => { state.n = Number(v); render(); });
    bind(root, "acc", (v) => { state.acc = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.n = 3; state.acc = "over"; render(); });
  }

  render();
});

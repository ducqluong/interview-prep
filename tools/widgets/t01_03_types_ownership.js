import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and frame helpers (module 03: types and ownership) */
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

/* One .byte-strip row; cells are { addr, hex, lbl, cls }. */
function strip(cells, colW) {
  const html = cells.map(
    (c) => `<div class="byte-cell ${c.cls || ""}"><span class="byte-addr">${esc(c.addr)}</span><span class="byte-hex">${esc(c.hex)}</span><span class="byte-lbl">${esc(c.lbl || "")}</span></div>`
  );
  return `<div class="byte-strip-wrap"><div class="byte-strip" style="grid-template-columns: repeat(${cells.length}, ${colW || "minmax(40px, 1fr)"}); min-width: 0; width: max-content;">${html.join("")}</div></div>`;
}

function label(s) {
  return `<div class="readout-k" style="margin: 10px 0 4px;">${esc(s)}</div>`;
}

/* =========================================================================
   Plate 01.07A — Signed overflow check deleted by -O2
   ========================================================================= */
const UB_FNS = {
  signed: { code: "bool overflowed(int x) { return (x + 1) < x; }", type: "int x", plusLbl: "x + 1" },
  unsigned: { code: "bool overflowed(unsigned u) { return (u + 1u) < u; }", type: "unsigned u", plusLbl: "u + 1u" },
  fixed: { code: "bool will_overflow(int x) { return x == INT_MAX; }", type: "int x", plusLbl: "x == INT_MAX" },
};

function ubEval(fn, input, opt) {
  const max = input === "max";
  if (fn === "signed") {
    const x = max ? ["0x7fffffff", "2147483647"] : ["0x00000005", "5"];
    const plus = max ? ["0x80000000", "-2147483648"] : ["0x00000006", "6"];
    const deleted = opt === "O2";
    return { x, plus, deleted, result: deleted ? "false" : String(max), ub: max };
  }
  if (fn === "unsigned") {
    const x = max ? ["0xffffffff", "4294967295"] : ["0x00000005", "5"];
    const plus = max ? ["0x00000000", "0"] : ["0x00000006", "6"];
    return { x, plus, deleted: false, result: String(max), ub: false };
  }
  const x = max ? ["0x7fffffff", "2147483647"] : ["0x00000005", "5"];
  return { x, plus: [max ? "equal" : "not equal", ""], deleted: false, result: String(max), ub: false };
}

registerWidget("cpp-03-01-ub-opt", (root) => {
  const state = { fn: "signed", opt: "O2", input: "max", pred: null };
  const base = "cpp-03-01-ub-opt";

  function render() {
    const F = UB_FNS[state.fn];
    const r = ubEval(state.fn, state.input, state.opt);
    const o0 = ubEval(state.fn, state.input, "O0");
    const o2 = ubEval(state.fn, state.input, "O2");
    const body = r.deleted ? "compiled body: return false;" : state.fn === "fixed" ? "compiled body: compare x with INT_MAX" : "compiled body: add 1, compare, return";
    const wrong = state.fn === "signed" && state.input === "max";
    const resOk = !wrong;

    const svg = `<svg viewBox="0 0 680 170" role="img" aria-label="Input value, the intermediate value, and what the compiled function returns">
      ${arrowDefs(base)}
      ${rc(16, 16, 648, 34, { fill: r.deleted ? "var(--rubric-soft)" : "var(--bone-recessed)", stroke: r.deleted ? "var(--rubric)" : "var(--ink)" })}
      ${tx(28, 38, `-${state.opt} ${body}`, { bold: true, fill: r.deleted ? "var(--rubric)" : "var(--ink)" })}
      ${rc(16, 78, 200, 60)}
      ${tx(28, 98, F.type, { size: 10, fill: "var(--slate)" })}
      ${tx(28, 122, `${r.x[0]} = ${r.x[1]}`, { size: 11, bold: true })}
      ${ln(base, "M216 108 L250 108", r.deleted ? "slate" : "ink", { dash: r.deleted })}
      ${rc(254, 78, 220, 60, { fill: r.deleted ? "var(--bone)" : wrong ? "var(--warn-soft)" : "var(--bone-elevated)", stroke: r.deleted ? "var(--rule)" : wrong ? "var(--warn)" : "var(--ink)", dash: r.deleted })}
      ${tx(266, 98, F.plusLbl, { size: 10, fill: "var(--slate)" })}
      ${tx(266, 122, r.deleted ? "never computed" : r.plus[1] ? `${r.plus[0]} = ${r.plus[1]}` : r.plus[0], { size: 11, bold: true, fill: r.deleted ? "var(--slate)" : "var(--ink)" })}
      ${ln(base, "M474 108 L508 108", r.deleted ? "slate" : "ink", { dash: r.deleted })}
      ${rc(512, 78, 152, 60, { fill: resOk ? "var(--ok-soft)" : "var(--rubric-soft)", stroke: resOk ? "var(--ok)" : "var(--rubric)" })}
      ${tx(524, 98, "returns", { size: 10, fill: "var(--slate)" })}
      ${tx(524, 122, r.result, { size: 13, bold: true, fill: resOk ? "var(--ok)" : "var(--rubric)" })}
    </svg>`;

    let note;
    let cls = "";
    if (state.fn === "signed") {
      if (state.opt === "O2") {
        note = "Signed overflow is UB, so the optimizer assumes <code>x + 1</code> never overflows. Then <code>(x + 1) &lt; x</code> can never be true, and the whole body becomes <code>return false;</code> for every input.";
        cls = state.input === "max" ? "is-bad" : "is-warn";
      } else {
        note = state.input === "max"
          ? "Here the add runs and the hardware wraps <code>0x7fffffff</code> to <code>0x80000000</code>, so the check seems to work. Nothing guarantees this: the program has UB at every optimization level, and a compiler may fold the check away even at <code>-O0</code>."
          : "For 5 there is no overflow: 6 is not less than 5.";
        cls = state.input === "max" ? "is-warn" : "";
      }
    } else if (state.fn === "unsigned") {
      note = "Unsigned arithmetic wraps modulo 2<sup>32</sup> by definition. <code>UINT_MAX + 1u == 0u</code>, so the check is well-defined and <code>-O2</code> keeps it.";
      cls = "is-ok";
    } else {
      note = "Testing against the limit before adding never overflows, so both builds return the same answer.";
      cls = "is-ok";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.07A</span>`,
      "UB as an Optimizer Assumption",
      `${detent("opt", [["O0", "-O0"], ["O2", "-O2"]], state.opt)}
       ${detent("input", [["small", "x = 5"], ["max", "x = max"]], state.input)}`,
      detent("fn", [["signed", "(x + 1) < x  · int"], ["unsigned", "(u + 1u) < u  · unsigned"], ["fixed", "x == INT_MAX"]], state.fn),
      `${codeStrip("Source", F.code)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${cls}">${note}</div>
       ${readout([
         ["-O0 returns", o0.result, ""],
         ["-O2 returns", o2.result, o0.result !== o2.result ? "is-bad" : ""],
         ["Overflow is", r.ub ? "UB (signed)" : state.fn === "unsigned" && state.input === "max" ? "defined wrap" : "none", r.ub ? "is-bad" : "is-ok"],
       ])}`,
      predictBar(
        state.pred,
        "<code>overflowed(INT_MAX)</code> with <code>return (x + 1) &lt; x;</code>, built with <code>-O2</code>. What does it return?",
        [["true", "true"], ["false", "false"], ["crash", "It crashes"]],
        "false",
        "The optimizer may assume signed <code>x + 1</code> never overflows, so <code>(x + 1) &lt; x</code> is always false. It compiles the function to <code>return false;</code>."
      )
    );

    bind(root, "opt", (v) => { state.opt = v; render(); });
    bind(root, "input", (v) => { state.input = v; render(); });
    bind(root, "fn", (v) => { state.fn = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.fn = "signed"; state.opt = "O2"; state.input = "max"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.07B — Six integer conversion traps, byte by byte
   ========================================================================= */
const FF8 = ["ff", "ff", "ff", "ff", "ff", "ff", "ff", "ff"];
const CONV = [
  {
    id: "neg", label: "-1 < v.size()",
    code: "int n = -1; if (n < v.size())  // v.size() == 3",
    rule: "size_t is wider than int: unsigned wins, n converts to size_t",
    fromT: "int n", from: ["ff", "ff", "ff", "ff"], fromV: "-1",
    toT: "n converted to size_t", to: FF8, toV: "18446744073709551615",
    result: "18446744073709551615 < 3 → false", bad: true,
    fix: { code: "std::cmp_less(n, v.size())", toT: "n, compared as signed", to: ["ff", "ff", "ff", "ff"], toV: "-1", result: "-1 < 3 → true" },
  },
  {
    id: "wide", label: "int64 vs uint32",
    code: "int64_t x = -1; x < uint32_t{1}",
    rule: "int64_t holds every uint32_t value: signed wins",
    fromT: "uint32_t{1}", from: ["00", "00", "00", "01"], fromV: "1",
    toT: "converted to int64_t", to: ["00", "00", "00", "00", "00", "00", "00", "01"], toV: "1",
    result: "-1 < 1 → true", bad: false, fix: null,
  },
  {
    id: "empty", label: "v.size() - 1 (empty)",
    code: "for (size_t i = 0; i < v.size() - 1; ++i)  // v is empty",
    rule: "size_t arithmetic wraps modulo 2^64",
    fromT: "v.size()", from: ["00", "00", "00", "00", "00", "00", "00", "00"], fromV: "0",
    toT: "v.size() - 1", to: FF8, toV: "18446744073709551615 (SIZE_MAX)",
    result: "loop runs out of bounds", bad: true,
    fix: { code: "for (size_t i = 0; i + 1 < v.size(); ++i)", toT: "i + 1 (i == 0)", to: ["00", "00", "00", "00", "00", "00", "00", "01"], toV: "1", result: "1 < 0 → false: no iterations" },
  },
  {
    id: "u8", label: "uint8 200 + 100",
    code: "uint8_t a = 200, b = 100; uint8_t s = a + b;",
    rule: "both promote to int; the store keeps the low 8 bits",
    fromT: "a + b, computed in int", from: ["00", "00", "01", "2c"], fromV: "300",
    toT: "stored in uint8_t s", to: ["2c"], toV: "44",
    result: "s == 44 (300 - 256)", bad: true, fix: null,
  },
  {
    id: "mul", label: "count * item",
    code: "int count = 100000, item = 100000; int64_t total = count * item;",
    rule: "the product is computed in 32-bit int, then widened",
    fromT: "exact product 10^10", from: ["00", "00", "00", "02", "54", "0b", "e4", "00"], fromV: "10000000000",
    toT: "total, if the int product wraps", to: ["00", "00", "00", "00", "54", "0b", "e4", "00"], toV: "1410065408",
    result: "signed overflow: UB", bad: true,
    fix: { code: "int64_t total = std::int64_t{count} * item;", toT: "total, computed in int64_t", to: ["00", "00", "00", "02", "54", "0b", "e4", "00"], toV: "10000000000", result: "total == 10000000000" },
  },
  {
    id: "char", label: "char 0xE9 >= 0x80",
    code: "char c = '\\xe9'; if (c >= 0x80)",
    rule: "plain char is signed on x86-64 and Apple ARM64",
    fromT: "char c", from: ["e9"], fromV: "-23",
    toT: "c promoted to int", to: ["ff", "ff", "ff", "e9"], toV: "-23",
    result: "-23 >= 128 → false", bad: true,
    fix: { code: "unsigned char c = 0xe9; if (c >= 0x80)", toT: "c promoted to int", to: ["00", "00", "00", "e9"], toV: "233", result: "233 >= 128 → true" },
  },
];

const CONV_NOTES = {
  neg: "The bit pattern does not change; only its meaning does. All 64 ones read as unsigned is 2<sup>64</sup> − 1, which is not less than 3.",
  wide: "No trap here: the signed type is strictly wider and holds every <code>uint32_t</code> value, so the comparison happens in <code>int64_t</code>.",
  empty: "<code>0u - 1u</code> wraps to <code>SIZE_MAX</code>, so <code>i &lt; SIZE_MAX</code> stays true and the loop reads far past the end.",
  u8: "The sum 300 is computed correctly in <code>int</code>. Storing it into 8 bits keeps only <code>0x2c</code>.",
  mul: "10<sup>10</sup> needs 34 bits. The 32-bit <code>int</code> multiply overflows first, which is UB; if it wraps, the low 32 bits give 1,410,065,408, and only that wrong value is widened.",
  char: "Byte <code>0xE9</code> in a signed <code>char</code> is −23, and promotion sign-extends it to <code>0xffffffe9</code>. −23 is never ≥ 128.",
};

registerWidget("cpp-03-01-conversions", (root) => {
  const state = { id: "neg", fix: false, pred: null };

  function render() {
    const T = CONV.find((t) => t.id === state.id);
    const useFix = state.fix && T.fix;
    const to = useFix ? T.fix.to : T.to;
    const toT = useFix ? T.fix.toT : T.toT;
    const toV = useFix ? T.fix.toV : T.toV;
    const result = useFix ? T.fix.result : T.result;
    const bad = useFix ? false : T.bad;
    const cells = (bytes, hot) =>
      bytes.map((b, k) => ({
        addr: `b${bytes.length - 1 - k}`,
        hex: b,
        lbl: bytes.length > 1 ? (k === 0 ? "MSB" : k === bytes.length - 1 ? "LSB" : "") : "",
        cls: hot ? (bad ? "is-oob" : "is-selected") : "",
      }));

    const note = useFix
      ? "The fix keeps the value in a type that can represent it, so the comparison or product means what the code says."
      : CONV_NOTES[T.id];

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.07B</span>`,
      "Silent Integer Conversions, Byte by Byte",
      "",
      `${detent("id", CONV.map((t) => [t.id, t.label]), state.id)}
       ${toggleIf("fix", T.fix ? "Apply the safe fix" : "No fix needed or given", state.fix && !!T.fix, !!T.fix)}`,
      `${codeStrip(useFix ? "Fixed" : "Code", useFix ? T.fix.code : T.code)}
       <div class="formula-banner"><span>${esc(T.rule)}</span><span class="formula-result">${esc(result)}</span></div>
       ${label(`Before · ${T.fromT} = ${T.fromV}`)}
       ${strip(cells(T.from, false))}
       ${label(`After · ${toT} = ${toV}`)}
       ${strip(cells(to, true))}
       <div class="plate-note ${bad ? "is-bad" : "is-ok"}">${note}</div>`,
      predictBar(
        state.pred,
        "<code>int n = -1;</code> and <code>v.size() == 3</code>. Is <code>n &lt; v.size()</code> true?",
        [["true", "true"], ["false", "false"], ["error", "Compile error"]],
        "false",
        "<code>size_t</code> is unsigned and wider than <code>int</code>, so <code>n</code> converts to <code>size_t</code>: −1 becomes 18,446,744,073,709,551,615, which is not less than 3."
      )
    );

    bind(root, "id", (v) => { state.id = v; state.fix = false; render(); });
    bind(root, "fix", (v) => { state.fix = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.id = "neg"; state.fix = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.08A — Manual unlock vs RAII during stack unwinding
   ========================================================================= */
function unwindEvents(raii, thr, dthr) {
  const ev = (code, o) => ({ code, conn: "—", lk: "—", mu: "unlocked", sock: "—", exc: "", cls: "", note: "", ...o });
  if (!raii) {
    if (!thr) {
      return [
        ev("mu.lock();", { mu: "locked", note: "The function locks <code>mu</code> by hand." }),
        ev("update_database();", { mu: "locked", note: "The update returns normally." }),
        ev("mu.unlock();", { note: "The cleanup line runs because nothing jumped past it.", cls: "is-ok" }),
      ];
    }
    return [
      ev("mu.lock();", { mu: "locked", note: "The function locks <code>mu</code> by hand." }),
      ev("update_database();  // throws", { mu: "locked", exc: "exception in flight", note: "<code>update_database()</code> throws. Control leaves <code>save_record</code> at once.", cls: "is-warn" }),
      ev("mu.unlock();  // SKIPPED", { mu: "locked forever", exc: "caught by the caller", note: "The exception jumped past <code>mu.unlock()</code>. <code>mu</code> stays locked, and every other thread that locks it waits forever.", cls: "is-bad" }),
    ];
  }
  const open = { conn: "alive", sock: "open" };
  const both = { ...open, lk: "alive", mu: "locked" };
  const head = [
    ev('Connection conn("db:5432");', { ...open, note: "The constructor opens the socket." }),
    ev("std::lock_guard<std::mutex> lk(mu);", { ...both, note: "The constructor calls <code>mu.lock()</code>." }),
  ];
  if (!thr) {
    return [
      ...head,
      ev("update_database();", { ...both, note: "The update returns normally." }),
      ev("}  // ~lk()", { conn: "alive", lk: "destroyed", sock: "open", note: "Leaving the scope runs destructors in reverse order: <code>~lk()</code> unlocks <code>mu</code> first." }),
      ev("}  // ~conn()", { conn: "destroyed", lk: "destroyed", sock: "closed", note: "<code>~conn()</code> closes the socket. Both resources are released.", cls: "is-ok" }),
    ];
  }
  const thrown = ev("update_database();  // throws", { ...both, exc: "exception in flight", note: "<code>update_database()</code> throws, and the runtime starts unwinding this frame.", cls: "is-warn" });
  const unlock = ev("unwinding: ~lk()", { conn: "alive", lk: "destroyed", sock: "open", exc: "exception in flight", note: "Unwinding runs <code>~lk()</code>, which unlocks <code>mu</code>." });
  if (!dthr) {
    return [
      ...head, thrown, unlock,
      ev("unwinding: ~conn()", { conn: "destroyed", lk: "destroyed", sock: "closed", exc: "exception in flight", note: "Unwinding runs <code>~conn()</code>, which closes the socket." }),
      ev("catch (...) { ... }", { conn: "destroyed", lk: "destroyed", sock: "closed", exc: "caught", note: "The caller's catch block runs with <code>mu</code> unlocked and the socket closed. No path skipped cleanup.", cls: "is-ok" }),
    ];
  }
  return [
    ...head, thrown, unlock,
    ev("unwinding: ~conn() throws", { conn: "destroying", lk: "destroyed", sock: "open", exc: "two exceptions active", note: "<code>~conn()</code> throws while the first exception is still unwinding. C++ cannot carry two exceptions at once.", cls: "is-warn" }),
    ev("std::terminate()", { conn: "destroying", lk: "destroyed", sock: "open", exc: "std::terminate: process aborted", note: "The runtime calls <code>std::terminate</code>. The catch block never runs. Destructors must not throw; report close errors through an explicit <code>close()</code>.", cls: "is-bad" }),
  ];
}

registerWidget("cpp-03-02-unwind", (root) => {
  const state = { raii: false, thr: true, dthr: false, step: 0, pred: null };
  const base = "cpp-03-02-unwind";

  function slot(y, name, st) {
    const dead = st === "destroyed" || st === "—";
    const hot = st === "destroying";
    return rc(28, y, 276, 40, { fill: hot ? "var(--rubric-soft)" : dead ? "var(--bone)" : "var(--ok-soft)", stroke: hot ? "var(--rubric)" : dead ? "var(--rule)" : "var(--ok)", dash: dead }) +
      tx(40, y + 25, name, { size: 10.5, fill: dead ? "var(--slate)" : "var(--ink)" }) +
      tx(292, y + 25, st, { anchor: "end", size: 10.5, bold: true, fill: hot ? "var(--rubric)" : dead ? "var(--slate)" : "var(--ok)" });
  }

  function res(y, name, st, badWord) {
    const bad = st === badWord;
    const live = st === "locked" || st === "open";
    const fill = bad ? "var(--rubric-soft)" : live ? "var(--warn-soft)" : "var(--bone)";
    const stroke = bad ? "var(--rubric)" : live ? "var(--warn)" : "var(--ink)";
    return rc(370, y, 294, 40, { fill, stroke }) +
      tx(382, y + 25, name, { size: 10.5 }) +
      tx(652, y + 25, st, { anchor: "end", size: 10.5, bold: true, fill: bad ? "var(--rubric)" : "var(--ink)" });
  }

  function render() {
    const evs = unwindEvents(state.raii, state.thr, state.dthr);
    const i = Math.min(state.step, evs.length - 1);
    const e = evs[i];
    const excBad = e.exc.includes("terminate") || e.exc.includes("two");
    const svg = `<svg viewBox="0 0 680 186" role="img" aria-label="save_record stack frame, the mutex and socket it controls, and exception status">
      ${arrowDefs(base)}
      ${rc(16, 16, 300, 116, { fill: "var(--bone-recessed)" })}
      ${tx(28, 34, "save_record() frame", { bold: true, size: 10.5 })}
      ${state.raii ? slot(42, "Connection conn", e.conn) + slot(86, "lock_guard lk", e.lk) : tx(28, 84, "no RAII objects: cleanup is a line of code", { size: 10.5, fill: "var(--slate)" })}
      ${state.raii ? ln(base, "M304 62 L366 62", e.conn === "alive" ? "ok" : "slate", { dash: e.conn !== "alive" }) + ln(base, "M304 106 L366 106", e.lk === "alive" ? "ok" : "slate", { dash: e.lk !== "alive" }) : ""}
      ${res(42, "socket db:5432", state.raii ? e.sock : "—", "")}
      ${res(86, "std::mutex mu", e.mu, "locked forever")}
      ${rc(16, 146, 648, 30, { fill: excBad ? "var(--rubric-soft)" : e.exc ? "var(--warn-soft)" : "var(--bone)", stroke: excBad ? "var(--rubric)" : e.exc ? "var(--warn)" : "var(--rule)" })}
      ${tx(28, 166, e.exc ? `exception: ${e.exc}` : "no exception", { size: 10.5, bold: !!e.exc, fill: excBad ? "var(--rubric)" : "var(--ink)" })}
    </svg>`;

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.08A</span>`,
      "Cleanup on Every Exit: Manual vs. RAII",
      detent("raii", [["0", "Manual lock()/unlock()"], ["1", "RAII: conn + lock_guard"]], state.raii ? "1" : "0"),
      `${stepper(i, evs.length)}
       ${toggle("thr", "update_database() throws", state.thr)}
       ${toggleIf("dthr", "~conn() also throws", state.dthr && state.raii && state.thr, state.raii && state.thr)}`,
      `${codeStrip(`Step ${i + 1} of ${evs.length}`, e.code)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${e.cls}">${e.note}</div>`,
      predictBar(
        state.pred,
        "In the manual version, <code>update_database()</code> throws. What state is <code>mu</code> left in?",
        [["locked", "Locked forever"], ["runtime", "The runtime unlocks it"], ["catch", "Unlocked when caught"]],
        "locked",
        "The throw jumps past <code>mu.unlock()</code>, and nothing else knows about the lock. Only a destructor, such as <code>~lock_guard()</code>, runs on every exit path."
      )
    );

    bindNav(root, state, evs.length, render);
    bind(root, "raii", (v) => { state.raii = v === "1"; state.step = 0; render(); });
    bind(root, "thr", (v) => { state.thr = v; state.step = 0; render(); });
    bind(root, "dthr", (v) => { state.dthr = v; state.step = 0; render(); });
    bind(root, "pred", (v) => {
      state.pred = v; state.raii = false; state.thr = true; state.dthr = false;
      state.step = unwindEvents(false, true, false).length - 1;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 01.08B — Shallow copy double free
   ========================================================================= */
const DF_CODE = ["RawBuffer a(16);", "RawBuffer b = a;", "}  // ~b() runs first", "}  // ~a() runs second"];

registerWidget("cpp-03-02-double-free", (root) => {
  const state = { step: 0, deep: false, pred: null };
  const base = "cpp-03-02-double-free";

  function render() {
    const i = state.step;
    const d = state.deep;
    const bAddr = d ? "0x5040" : "0x5000";
    const bExists = i >= 1;
    const bDead = i >= 2;
    const aDead = i >= 3;
    const doubleFree = !d && i === 3;
    const b5000 = !d && i >= 2 ? (doubleFree ? "DOUBLE FREE" : "freed by ~b()") : i === 0 ? "owner: a" : d ? "owner: a" : "owners: a AND b";
    const a5000 = d && i >= 3 ? "freed by ~a()" : b5000;
    const blk1 = d ? a5000 : b5000;
    const blk1Bad = !d && i >= 1;
    const blk2 = !bExists ? "" : bDead ? "freed by ~b()" : "owner: b (deep copy)";

    const varBox = (y, name, val, dead, bad) =>
      rc(16, y, 220, 50, { fill: dead ? "var(--bone-recessed)" : "var(--bone-elevated)", stroke: bad ? "var(--rubric)" : dead ? "var(--slate)" : "var(--ink)", dash: dead }) +
      tx(28, y + 20, name, { size: 10, fill: "var(--slate)" }) +
      tx(28, y + 39, val, { size: 11.5, bold: true, fill: bad ? "var(--rubric)" : dead ? "var(--slate)" : "var(--ink)" });

    const heap = (y, title, st, bad, freed) =>
      rc(400, y, 264, 50, { fill: bad ? "var(--rubric-soft)" : freed ? "var(--bone-recessed)" : "var(--ok-soft)", stroke: bad ? "var(--rubric)" : freed ? "var(--slate)" : "var(--ok)", dash: freed && !bad }) +
      tx(412, y + 20, title, { size: 10, fill: "var(--slate)" }) +
      tx(412, y + 39, st, { size: 11.5, bold: true, fill: bad ? "var(--rubric)" : "var(--ink)" });

    const blk1Freed = (!d && i >= 2) || (d && i >= 3);
    const svg = `<svg viewBox="0 0 680 186" role="img" aria-label="Stack objects a and b and the heap blocks their data_ pointers hold">
      ${arrowDefs(base)}
      ${tx(16, 22, "boom() frame", { bold: true, size: 10.5 })}
      ${varBox(32, "RawBuffer a", aDead ? "destroyed" : "data_ = 0x5000", aDead, doubleFree)}
      ${varBox(100, "RawBuffer b", !bExists ? "not created" : bDead ? "destroyed" : `data_ = ${bAddr}`, !bExists || bDead, false)}
      ${tx(400, 22, "heap", { bold: true, size: 10.5 })}
      ${heap(32, "0x5000 · 16 B", blk1, doubleFree || (blk1Bad && !blk1Freed), blk1Freed)}
      ${d && bExists ? heap(100, "0x5040 · 16 B (copy)", blk2, false, bDead) : ""}
      ${!aDead || doubleFree ? ln(base, "M236 57 L396 57", doubleFree ? "rubric" : "ink", { dash: !d && i === 2 }) : ""}
      ${bExists && !bDead ? (d ? ln(base, "M236 125 L396 125", "ok") : ln(base, "M236 125 L320 125 L320 74 L396 74", "rubric")) : ""}
      ${tx(16, 176, doubleFree ? "free(): double free detected → abort" : `delete[] calls: ${i < 2 ? 0 : i === 2 ? 1 : 2}`, { bold: true, fill: doubleFree ? "var(--rubric)" : "var(--ink)" })}
    </svg>`;

    const notes = d
      ? [
          "<code>a</code> allocates 16 bytes at <code>0x5000</code>.",
          "A deep-copying copy constructor allocates a fresh block at <code>0x5040</code> and copies the bytes. Each object owns its own block.",
          "<code>~b()</code> frees <code>0x5040</code>, its own block.",
          "<code>~a()</code> frees <code>0x5000</code>. Two blocks, two frees, no overlap.",
        ]
      : [
          "<code>a</code> allocates 16 bytes at <code>0x5000</code>.",
          "The compiler-generated copy constructor copies each member bit for bit. <code>b.data_</code> is the same <code>0x5000</code>: two owners, one block.",
          "Locals destroy in reverse order, so <code>~b()</code> runs first and frees <code>0x5000</code>. <code>a.data_</code> now dangles.",
          "<code>~a()</code> calls <code>delete[]</code> on <code>0x5000</code> again. A double free corrupts the allocator's free list; glibc usually aborts here.",
        ];
    const cls = d ? (i === 3 ? "is-ok" : "") : i === 1 ? "is-warn" : i === 2 ? "is-warn" : i === 3 ? "is-bad" : "";

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.08B</span>`,
      "Shallow Copy, Two Owners, Double Free",
      stepper(i, 4),
      toggle("deep", "Write a deep-copying copy constructor", d),
      `${codeStrip(`Step ${i + 1}`, i === 1 && d ? "RawBuffer b = a;  // new char[16] at 0x5040" : DF_CODE[i])}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${cls}">${notes[i]}</div>`,
      predictBar(
        state.pred,
        "With the compiler-generated copy, <code>~b()</code> has already freed <code>0x5000</code>. What does <code>~a()</code> do?",
        [["noop", "Nothing: already freed"], ["df", "Frees 0x5000 again: double free"], ["compile", "It never compiled"]],
        "df",
        "<code>a.data_</code> still holds <code>0x5000</code>, and <code>~a()</code> cannot know <code>b</code> freed it. Freeing the same block twice is UB that corrupts the heap."
      )
    );

    bindNav(root, state, 4, render);
    bind(root, "deep", (v) => { state.deep = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.deep = false; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.08C — Which special members the compiler generates
   ========================================================================= */
const SMF = [
  ["ctor", "T(size_t cap)"],
  ["dtor", "~T()"],
  ["cc", "T(const T&)"],
  ["ca", "T& operator=(const T&)"],
  ["mc", "T(T&&)"],
  ["ma", "T& operator=(T&&)"],
];
const SMF_PRESETS = {
  zero: [],
  dtor: ["dtor"],
  five: ["dtor", "cc", "ca", "mc", "ma"],
  ctor: ["ctor"],
};

function smfStatus(u) {
  const any = (...k) => k.some((x) => u[x]);
  const st = {};
  st.def = any("ctor", "cc", "mc") ? "not declared" : "implicit";
  st.dtor = u.dtor ? "user-declared" : "implicit";
  st.cc = u.cc ? "user-declared" : any("mc", "ma") ? "deleted" : "implicit";
  st.ca = u.ca ? "user-declared" : any("mc", "ma") ? "deleted" : "implicit";
  st.mc = u.mc ? "user-declared" : any("cc", "ca", "ma", "dtor") ? "not declared" : "implicit";
  st.ma = u.ma ? "user-declared" : any("cc", "ca", "mc", "dtor") ? "not declared" : "implicit";
  return st;
}

const SMF_STYLE = {
  implicit: { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ok)" },
  "user-declared": { fill: "var(--bone-elevated)", stroke: "var(--ink)", text: "var(--ink)" },
  "not declared": { fill: "var(--warn-soft)", stroke: "var(--warn)", text: "var(--warn)" },
  deleted: { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" },
};

registerWidget("cpp-03-02-specials", (root) => {
  const state = { u: { ctor: false, dtor: true, cc: false, ca: false, mc: false, ma: false }, pred: null };

  function render() {
    const st = smfStatus(state.u);
    const rows = [
      ["Default constructor", "T()", st.def],
      ["Destructor", "~T()", st.dtor],
      ["Copy constructor", "T(const T&)", st.cc],
      ["Copy assignment", "T& operator=(const T&)", st.ca],
      ["Move constructor", "T(T&&)", st.mc],
      ["Move assignment", "T& operator=(T&&)", st.ma],
    ];
    const body = rows
      .map(([name, sig, s], k) => {
        const y = 36 + k * 28;
        const sty = SMF_STYLE[s];
        return rc(16, y, 648, 26, { fill: "var(--bone)", stroke: "var(--rule)" }) +
          tx(26, y + 17, name, { size: 10.5, bold: true }) +
          tx(190, y + 17, sig, { size: 10.5, fill: "var(--ink-2)" }) +
          rc(470, y + 3, 186, 20, { fill: sty.fill, stroke: sty.stroke }) +
          tx(480, y + 17, s, { size: 10.5, bold: true, fill: sty.text });
      })
      .join("");
    const svg = `<svg viewBox="0 0 680 210" role="img" aria-label="The six special member functions and whether each is generated">
      ${tx(26, 26, "FUNCTION", { size: 10, bold: true, fill: "var(--slate)" })}
      ${tx(190, 26, "SIGNATURE", { size: 10, bold: true, fill: "var(--slate)" })}
      ${tx(480, 26, "STATUS", { size: 10, bold: true, fill: "var(--slate)" })}
      ${body}
    </svg>`;

    const moveCalls = st.mc !== "not declared" ? "move constructor" : st.cc !== "deleted" ? "copy constructor (fallback)" : "nothing: ill-formed";
    const copyCalls = st.cc === "deleted" ? "ill-formed (deleted)" : "copy constructor";
    const keys = SMF.map(([k]) => k).filter((k) => state.u[k]);
    const preset = Object.entries(SMF_PRESETS).find(([, ks]) => ks.length === keys.length && ks.every((k) => state.u[k]));

    let note;
    let cls = "";
    if (st.mc === "not declared" && st.cc !== "deleted" && !state.u.mc) {
      note = "No move constructor exists, but the copy constructor does. <code>T b = std::move(a);</code> still compiles and silently deep-copies; <code>std::vector&lt;T&gt;</code> growth copies every element.";
      cls = "is-warn";
    } else if (st.def === "not declared") {
      note = "Declaring any constructor suppresses <code>T()</code>. <code>T t;</code> stops compiling until you add <code>T() = default;</code>.";
      cls = "is-warn";
    } else if (keys.length === 0) {
      note = "Rule of Zero: declare none of the five and all six are generated, with memberwise copy, move, and destruction.";
      cls = "is-ok";
    } else if (st.cc === "deleted") {
      note = "Declaring a move operation makes the implicit copy operations deleted, so the type becomes move-only.";
      cls = "is-warn";
    } else {
      note = "Every operation is either user-declared or implicit, so copies and moves both do what the class says.";
      cls = "is-ok";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.08C</span>`,
      "The Six Special Members: Generated or Suppressed",
      detent("preset", [["zero", "Rule of Zero"], ["dtor", "Only ~T() {}"], ["five", "Rule of Five"], ["ctor", "Only T(size_t)"]], preset ? preset[0] : ""),
      SMF.map(([k, sig]) => toggle(k, sig, state.u[k])).join(""),
      `<div class="svg-stage">${svg}</div>
       <div class="plate-note ${cls}">${note}</div>
       ${readout([
         ["T t;", st.def === "implicit" ? "compiles" : "does not compile", st.def === "implicit" ? "is-ok" : "is-bad"],
         ["T b = a; calls", copyCalls, st.cc === "deleted" ? "is-bad" : ""],
         ["T b = std::move(a); calls", moveCalls, moveCalls.startsWith("move") ? "is-ok" : "is-warn"],
       ])}`,
      predictBar(
        state.pred,
        "A class declares only <code>~Widget() {}</code>. What does <code>Widget b = std::move(a);</code> call?",
        [["move", "Implicit move constructor"], ["copy", "Copy constructor"], ["error", "Compile error"]],
        "copy",
        "A user-declared destructor suppresses the implicit moves but still generates the copies. The rvalue binds to <code>const Widget&amp;</code>, so it silently copies."
      )
    );

    SMF.forEach(([k]) => bind(root, k, (v) => { state.u[k] = v; render(); }));
    bind(root, "preset", (v) => {
      SMF.forEach(([k]) => { state.u[k] = SMF_PRESETS[v].includes(k); });
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      SMF.forEach(([k]) => { state.u[k] = k === "dtor"; });
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 01.09A — make_shared vs shared_ptr(new T): control block lifetime
   ========================================================================= */
const CB_STEPS = [
  { code: "auto a = std::make_shared<T>();", strong: 1, weak: 0, a: 1, b: 0, w: 0 },
  { code: "auto b = a; std::weak_ptr<T> w = a;", strong: 2, weak: 1, a: 1, b: 1, w: 1 },
  { code: "a.reset(); b.reset();", strong: 0, weak: 1, a: 0, b: 0, w: 1 },
  { code: "w.reset();", strong: 0, weak: 0, a: 0, b: 0, w: 0 },
];

registerWidget("cpp-03-03-control-block", (root) => {
  const state = { mode: "make", step: 0, pred: null };
  const base = "cpp-03-03-control-block";

  function render() {
    const i = state.step;
    const s = CB_STEPS[i];
    const make = state.mode === "make";
    const tAlive = i < 2;
    const cbFreed = i === 3;
    const tMemFreed = make ? cbFreed : i >= 2;

    const handle = (y, name, live, kind) =>
      rc(16, y, 150, 36, { fill: live ? "var(--bone-elevated)" : "var(--bone)", stroke: live ? "var(--ink)" : "var(--rule)", dash: !live }) +
      tx(26, y + 15, name, { size: 10, fill: "var(--slate)" }) +
      tx(26, y + 30, live ? kind : "empty", { size: 10.5, bold: live, fill: live ? "var(--ink)" : "var(--slate)" });

    const counts = (x, y) =>
      tx(x, y, "control block", { size: 10, fill: "var(--slate)" }) +
      tx(x, y + 22, `strong: ${s.strong}`, { size: 11.5, bold: true, fill: s.strong ? "var(--ink)" : "var(--rubric)" }) +
      tx(x, y + 42, `weak:   ${s.weak}`, { size: 11.5, bold: true });

    const tBody = (x, y) =>
      tx(x, y, "T object", { size: 10, fill: "var(--slate)" }) +
      tx(x, y + 22, tAlive ? "alive" : "~T() ran", { size: 11.5, bold: true, fill: tAlive ? "var(--ok)" : "var(--rubric)" });

    let heap;
    let arrows = "";
    if (make) {
      heap = rc(250, 16, 414, 150, { fill: cbFreed ? "var(--bone)" : "var(--bone-recessed)", stroke: cbFreed ? "var(--slate)" : "var(--ink)", dash: cbFreed }) +
        tx(262, 34, `0x5000 · one block${cbFreed ? " · freed" : ""}`, { size: 10.5, bold: true, fill: cbFreed ? "var(--slate)" : "var(--ink)" }) +
        rc(262, 44, 180, 110, { fill: "var(--bone-elevated)", stroke: cbFreed ? "var(--slate)" : "var(--ink)", dash: cbFreed }) + counts(274, 66) +
        rc(458, 44, 194, 110, { fill: tAlive ? "var(--ok-soft)" : "var(--bone)", stroke: tAlive ? "var(--ok)" : "var(--slate)", dash: !tAlive }) + tBody(470, 66);
      if (s.a) arrows += ln(base, "M166 42 L246 42", "ink");
      if (s.b) arrows += ln(base, "M166 90 L246 90", "ink");
      if (s.w) arrows += ln(base, "M166 138 L258 138", "slate", { dash: true });
    } else {
      heap = rc(250, 16, 196, 150, { fill: tMemFreed ? "var(--bone)" : tAlive ? "var(--ok-soft)" : "var(--bone)", stroke: tMemFreed ? "var(--slate)" : "var(--ok)", dash: tMemFreed }) +
        tx(262, 34, `0x5000 · new T${tMemFreed ? " · freed" : ""}`, { size: 10.5, bold: true, fill: tMemFreed ? "var(--slate)" : "var(--ink)" }) + tBody(262, 66) +
        rc(468, 16, 196, 150, { fill: cbFreed ? "var(--bone)" : "var(--bone-elevated)", stroke: cbFreed ? "var(--slate)" : "var(--ink)", dash: cbFreed }) +
        tx(480, 34, `0x5040 · block 2${cbFreed ? " · freed" : ""}`, { size: 10.5, bold: true, fill: cbFreed ? "var(--slate)" : "var(--ink)" }) + counts(480, 66);
      if (s.a) arrows += ln(base, "M166 42 L246 42", "ink");
      if (s.b) arrows += ln(base, "M166 90 L246 90", "ink");
      if (s.w) arrows += ln(base, "M166 138 L230 138 L230 180 L566 180 L566 170", "slate", { dash: true });
    }

    const svg = `<svg viewBox="0 0 680 190" role="img" aria-label="shared_ptr and weak_ptr handles, the control block counts, and the T object">
      ${arrowDefs(base)}
      ${handle(24, "shared_ptr a", s.a, "16 B: T* + block*")}
      ${handle(72, "shared_ptr b", s.b, "16 B: T* + block*")}
      ${handle(120, "weak_ptr w", s.w, "observes block")}
      ${heap}
      ${arrows}
    </svg>`;

    const notes = make
      ? [
          "<code>make_shared</code> makes one allocation holding the control block and <code>T</code> side by side.",
          "Copying <code>a</code> into <code>b</code> atomically increments strong. <code>w</code> increments only weak.",
          "Strong reached 0, so <code>~T()</code> runs now. The block cannot be freed: <code>w</code> still points at the control block inside it, so <code>T</code>'s bytes stay allocated too.",
          "Weak reached 0. Only now is the single combined block freed.",
        ]
      : [
          "<code>shared_ptr&lt;T&gt;(new T)</code> makes two allocations: <code>T</code> at <code>0x5000</code>, then a separate control block.",
          "Copying <code>a</code> into <code>b</code> atomically increments strong. <code>w</code> increments only weak.",
          "Strong reached 0, so <code>~T()</code> runs and <code>T</code>'s own block is freed at once. The small control block stays for <code>w</code>.",
          "Weak reached 0, so the control block is freed.",
        ];

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.09A</span>`,
      "Control Block: Strong and Weak Counts",
      detent("mode", [["make", "std::make_shared<T>()"], ["new", "std::shared_ptr<T>(new T)"]], state.mode),
      stepper(i, 4),
      `${codeStrip(`Step ${i + 1}`, make ? s.code : s.code.replace("std::make_shared<T>()", "std::shared_ptr<T>(new T)"))}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${make && i === 2 ? "is-warn" : i === 3 ? "is-ok" : ""}">${notes[i]}</div>
       ${readout([
         ["Heap allocations", make ? "1" : "2", make ? "is-ok" : ""],
         ["T destroyed", tAlive ? "no" : "yes", ""],
         ["Bytes still held", cbFreed ? "none" : make ? (tAlive ? "block (T live)" : "block incl. dead T") : tAlive ? "T + control block" : "control block only", make && i === 2 ? "is-warn" : ""],
       ])}`,
      predictBar(
        state.pred,
        "With <code>make_shared</code>, after <code>a.reset(); b.reset();</code> while <code>w</code> lives, what is true?",
        [["freed", "~T() ran and the block is freed"], ["held", "~T() ran; block stays allocated"], ["none", "Nothing happens until w dies"]],
        "held",
        "Strong 0 destroys <code>T</code>, but the memory is one block shared with the control block, which <code>w</code> still needs. It is freed when weak also reaches 0."
      )
    );

    bindNav(root, state, 4, render);
    bind(root, "mode", (v) => { state.mode = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.mode = "make"; state.step = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.09B — Parent/Child cycle leak and the weak_ptr back-edge
   ========================================================================= */
const CYCLE_CODE = [
  "auto p = std::make_shared<Parent>();",
  "auto c = std::make_shared<Child>();",
  "p->child = c; c->parent = p;",
  "}  // c, then p, leave scope",
];

registerWidget("cpp-03-03-cycle", (root) => {
  const state = { weak: false, step: 0, pred: null };
  const base = "cpp-03-03-cycle";

  function render() {
    const i = state.step;
    const w = state.weak;
    const linked = i >= 2;
    const ended = i === 3;
    const pStrong = [1, 1, w ? 1 : 2, w ? 0 : 1][i];
    const cStrong = [0, 1, 2, w ? 0 : 1][i];
    const pState = ended ? (w ? "destroyed" : "LEAKED") : "alive";
    const cState = i === 0 ? "not created" : ended ? (w ? "destroyed" : "LEAKED") : "alive";

    const node = (y, name, strong, st) => {
      const leak = st === "LEAKED";
      const gone = st === "destroyed" || st === "not created";
      return rc(260, y, 220, 60, { fill: leak ? "var(--rubric-soft)" : gone ? "var(--bone)" : "var(--ok-soft)", stroke: leak ? "var(--rubric)" : gone ? "var(--slate)" : "var(--ok)", dash: gone }) +
        tx(272, y + 22, name, { bold: true, fill: gone ? "var(--slate)" : "var(--ink)" }) +
        tx(468, y + 22, st, { anchor: "end", size: 10.5, bold: true, fill: leak ? "var(--rubric)" : gone ? "var(--slate)" : "var(--ok)" }) +
        tx(272, y + 46, `strong: ${strong}`, { size: 11 });
    };
    const local = (y, name, live) =>
      rc(16, y, 130, 36, { fill: live ? "var(--bone-elevated)" : "var(--bone)", stroke: live ? "var(--ink)" : "var(--rule)", dash: !live }) +
      tx(28, y + 23, live ? name : `${name}: gone`, { size: 10.5, fill: live ? "var(--ink)" : "var(--slate)" });

    const backColor = w ? "slate" : ended ? "rubric" : "ink";
    const svg = `<svg viewBox="0 0 680 196" role="img" aria-label="Parent and Child objects with their owning and back edges">
      ${arrowDefs(base)}
      ${local(30, "shared_ptr p", !ended)}
      ${local(128, "shared_ptr c", i >= 1 && !ended)}
      ${!ended ? ln(base, "M146 48 L256 48", "ink") : ""}
      ${i >= 1 && !ended ? ln(base, "M146 146 L256 146", "ink") : ""}
      ${node(18, "Parent", pStrong, pState)}
      ${node(116, "Child", cStrong, cState)}
      ${linked && !(ended && w) ? ln(base, "M440 78 L440 112", ended ? "rubric" : "ink") + tx(450, 100, "child (shared_ptr)", { size: 10 }) : ""}
      ${linked && !(ended && w) ? ln(base, "M300 116 L300 82", backColor, { dash: w }) + tx(292, 100, w ? "parent (weak_ptr)" : "parent (shared_ptr)", { anchor: "end", size: 10, fill: w ? "var(--slate)" : "var(--ink)" }) : ""}
      ${ended ? tx(16, 190, w ? "both destructors ran" : "strong stuck at 1 and 1: both leak", { bold: true, fill: w ? "var(--ok)" : "var(--rubric)" }) : ""}
    </svg>`;

    const notes = [
      "<code>p</code> owns a new <code>Parent</code>: strong 1.",
      "<code>c</code> owns a new <code>Child</code>: strong 1.",
      w
        ? "<code>p-&gt;child</code> adds a strong owner to <code>Child</code>. The back-edge is a <code>weak_ptr</code>, so <code>Parent</code>'s strong count stays 1. Read it with <code>c-&gt;parent.lock()</code>, which returns an empty pointer once <code>Parent</code> is gone."
        : "Each object now owns the other, so both strong counts are 2.",
      w
        ? "<code>c</code> dies: <code>Child</code> drops to 1. <code>p</code> dies: <code>Parent</code> drops to 0 and is destroyed, which releases <code>child</code>, so <code>Child</code> reaches 0 too."
        : "<code>c</code> and <code>p</code> die and each count drops by one, to 1. The objects keep each other alive and nothing can reach them: both leak.",
    ];

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.09B</span>`,
      "Reference Cycle Leak and the weak_ptr Back-Edge",
      stepper(i, 4),
      toggle("weak", "Make Child::parent a std::weak_ptr<Parent>", w),
      `${codeStrip(`Step ${i + 1}`, CYCLE_CODE[i])}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${ended ? (w ? "is-ok" : "is-bad") : ""}">${notes[i]}</div>`,
      predictBar(
        state.pred,
        "Both edges are <code>shared_ptr</code>. After <code>p</code> and <code>c</code> leave scope, the strong counts are…",
        [["00", "0 and 0: both destroyed"], ["11", "1 and 1: both leak"], ["01", "0 and 1"]],
        "11",
        "Each object holds one strong reference to the other. Dropping the two locals removes one owner each, leaving 1 and 1, so neither destructor runs."
      )
    );

    bindNav(root, state, 4, render);
    bind(root, "weak", (v) => { state.weak = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.weak = false; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.09C — string_view dangling: reallocation and temporaries
   ========================================================================= */
const LONG_HOST = "billing-replica-07.us-east-1.example.com";
const VIEW_B1 = [
  'std::string host = "api.internal.example.com";',
  "std::string_view v = host;",
  "host.append(64, 'x');",
  "use(v);",
];
const VIEW_B2 = [
  "std::string_view h1 = get_host();",
  "const std::string& h2 = get_host();",
  "use(h1);",
];

registerWidget("cpp-03-03-view", (root) => {
  const state = { bug: "realloc", long: false, step: 0, pred: null };
  const base = "cpp-03-03-view";

  function box(x, y, w, title, val, sty) {
    const s = {
      live: { fill: "var(--bone-elevated)", stroke: "var(--ink)", text: "var(--ink)" },
      ok: { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ink)" },
      dead: { fill: "var(--bone)", stroke: "var(--slate)", text: "var(--slate)", dash: true },
      bad: { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" },
    }[sty];
    return rc(x, y, w, 50, { fill: s.fill, stroke: s.stroke, dash: s.dash }) +
      tx(x + 12, y + 20, title, { size: 10, fill: "var(--slate)" }) +
      tx(x + 12, y + 39, val, { size: 11, bold: true, fill: s.text });
  }

  function reallocSvg(i) {
    const moved = i >= 2;
    const reading = i === 3;
    return `<svg viewBox="0 0 680 196" role="img" aria-label="host string, view v, and the old and new heap buffers">
      ${arrowDefs(base)}
      ${box(16, 30, 220, "std::string host", moved ? "ptr 0x7000 · size 88" : "ptr 0x6000 · size 24", "live")}
      ${i >= 1 ? box(16, 110, 220, "std::string_view v", "{0x6000, 24}", moved ? "bad" : "live") : ""}
      ${box(300, 30, 364, "0x6000 · heap", moved ? "FREED" : "api.internal.example.com", moved ? (reading ? "bad" : "dead") : "live")}
      ${moved ? box(300, 110, 364, "0x7000 · heap (new)", "api.internal.example.comxxx… (88)", "ok") : ""}
      ${moved ? ln(base, "M236 55 L262 55 L262 135 L296 135", "ink") : ln(base, "M236 55 L296 55", "ink")}
      ${i >= 1 ? ln(base, "M236 128 L280 128 L280 70 L296 70", moved ? "rubric" : "ink", { dash: moved }) : ""}
      ${reading ? tx(16, 186, "use(v) reads freed 0x6000: use-after-free", { bold: true, fill: "var(--rubric)" }) : ""}
    </svg>`;
  }

  function tempSvg(i) {
    const lg = state.long;
    const hostShown = lg ? LONG_HOST : "localhost";
    const n = lg ? 40 : 9;
    const reading = i === 2;
    return `<svg viewBox="0 0 680 196" role="img" aria-label="Dead temporary string, view h1, extended reference h2">
      ${arrowDefs(base)}
      ${box(16, 30, 250, "temporary std::string · dead at ;", lg ? `ptr 0x6000 · size ${n}` : `inline (SSO): ${hostShown}`, reading ? "bad" : "dead")}
      ${box(16, 110, 250, "std::string_view h1", lg ? `{0x6000, ${n}}` : `{&temp.buf, ${n}}`, "bad")}
      ${lg ? box(300, 30, 364, "0x6000 · heap · freed at ;", reading ? "ASan: heap-use-after-free" : hostShown, reading ? "bad" : "dead") : ""}
      ${i >= 1 ? box(300, 110, 364, "const std::string& h2", "its temporary lives to scope end", "ok") : ""}
      ${lg ? ln(base, "M266 135 L282 135 L282 64 L296 64", "rubric", { dash: true }) : ln(base, "M141 110 L141 84", "rubric", { dash: true })}
      ${reading ? tx(16, 186, lg ? "use(h1) touches freed heap: crash or ASan" : "use(h1) reads stale stack bytes: still UB", { bold: true, fill: "var(--rubric)" }) : ""}
    </svg>`;
  }

  function render() {
    const b1 = state.bug === "realloc";
    const steps = b1 ? VIEW_B1 : VIEW_B2;
    const i = Math.min(state.step, steps.length - 1);
    let note;
    let cls = "";
    if (b1) {
      note = [
        "<code>host</code> owns 24 characters in a heap buffer at <code>0x6000</code>.",
        "<code>v</code> is just a pointer and a length: <code>{0x6000, 24}</code>. It owns nothing.",
        "The append needs 88 characters. <code>host</code> allocates <code>0x7000</code>, copies, and frees <code>0x6000</code>. <code>v</code> is never told.",
        "Reading <code>v</code> dereferences freed memory.",
      ][i];
      cls = i >= 2 ? "is-bad" : "";
    } else {
      note = [
        "<code>get_host()</code> returns a temporary that dies at the end of the full expression. <code>h1</code> keeps pointing at its characters.",
        "Binding a temporary to <code>const std::string&amp;</code> extends its lifetime to <code>h2</code>'s scope, so <code>h2</code> is safe.",
        state.long
          ? "A 40-character host lives on the heap, and the temporary's destructor freed it. Reading <code>h1</code> crashes or trips ASan."
          : "\"localhost\" fits the small-string buffer inside the dead temporary on the stack. The bytes often still read \"localhost\", so tests pass. It is still UB.",
      ][i];
      cls = i === 0 || (i === 2) ? "is-bad" : "is-ok";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.09C</span>`,
      "Views Outliving Their Owner",
      detent("bug", [["realloc", "Bug 1: buffer reallocation"], ["temp", "Bug 2: view of a temporary"]], state.bug),
      `${stepper(i, steps.length)}${b1 ? "" : detent("host", [["0", "localhost (9)"], ["1", "40-char host"]], state.long ? "1" : "0")}`,
      `${codeStrip(`Step ${i + 1}`, steps[i])}
       <div class="svg-stage">${b1 ? reallocSvg(i) : tempSvg(i)}</div>
       <div class="plate-note ${cls}">${note}</div>`,
      predictBar(
        state.pred,
        "Why does <code>std::string_view h1 = get_host();</code> pass tests with \"localhost\" but crash with a 40-character host?",
        [["sso", "SSO kept short text in dead stack bytes"], ["ext", "Lifetime extension covers short strings"], ["copy", "string_view copies short strings"]],
        "sso",
        "Short strings live inline in the dead temporary, so stale stack bytes still read back. A long string's heap block is freed, and reading it crashes. Both are the same UB."
      )
    );

    bindNav(root, state, steps.length, render);
    bind(root, "bug", (v) => { state.bug = v; state.step = 0; render(); });
    bind(root, "host", (v) => { state.long = v === "1"; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.bug = "temp"; state.long = false; state.step = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.10A — One Slot<std::string> across its lifecycle (byte strip)
   ========================================================================= */
const SLOT_STEPS = [
  { code: "Slot<std::string> s;", occ: false, live: 0, bytes: "raw" },
  { code: 'std::construct_at(ptr, "ada");', occ: true, live: 1, bytes: "ada" },
  { code: "*std::launder(ptr)  // reads \"ada\"", occ: true, live: 1, bytes: "ada" },
  { code: "std::destroy_at(ptr);", occ: false, live: 0, bytes: "dead" },
  { code: "~Slot(): if (occupied) std::destroy_at(ptr);", occ: false, live: 0, bytes: "dead" },
];

function slotBytes(step, aligned) {
  const S = SLOT_STEPS[step];
  const off = aligned ? 8 : 1;
  const total = off + 32;
  const cells = [];
  for (let k = 0; k < total; k++) {
    const addr = (0x1000 + k).toString(16).slice(-2);
    if (k === 0) { cells.push({ addr, hex: S.occ ? "01" : "00", lbl: "occ", cls: "is-selected is-elem-end" }); continue; }
    if (k < off) { cells.push({ addr, hex: "??", lbl: k === 1 ? "pad" : "", cls: `is-past-array${k === off - 1 ? " is-elem-end" : ""}` }); continue; }
    const o = k - off;
    let hex = "??";
    if (aligned && S.bytes !== "raw") {
      if (o < 8) hex = ["18", "10", "00", "00", "00", "00", "00", "00"][o];
      else if (o < 16) hex = o === 8 ? "03" : "00";
      else if (o < 20) hex = ["61", "64", "61", "00"][o - 16];
    }
    const lbl = aligned ? { 0: "_M_p", 8: "size", 16: "buf" }[o] || "" : o === 0 ? "UB" : "";
    const end = aligned && (o === 7 || o === 15 || o === 31);
    const cls = !aligned && step >= 1 ? "is-oob" : S.bytes === "dead" ? "is-past-array" : S.bytes === "ada" ? "is-selected" : "";
    cells.push({ addr, hex, lbl, cls: `${cls}${end ? " is-elem-end" : ""}` });
  }
  return cells;
}

registerWidget("cpp-03-04-slot", (root) => {
  const state = { step: 0, aligned: true, del: false, pred: null };

  function render() {
    const i = state.step;
    const S = SLOT_STEPS[i];
    const al = state.aligned;
    const cells = slotBytes(i, al);
    const html = cells
      .map((c) => `<div class="byte-cell ${c.cls}"><span class="byte-addr">${c.addr}</span><span class="byte-hex">${c.hex}</span><span class="byte-lbl">${esc(c.lbl)}</span></div>`)
      .join("");
    const badDelete = state.del && i >= 3;

    let note;
    let cls = "";
    if (!al && i >= 1) {
      note = "Without <code>alignas(T)</code>, <code>storage</code> starts right after the <code>bool</code>, at <code>0x1001</code>. Constructing an 8-byte-aligned <code>std::string</code> there is undefined behavior.";
      cls = "is-bad";
    } else if (badDelete) {
      note = "<code>delete ptr</code> would hand <code>0x1008</code> to the heap allocator as if <code>new</code> had returned it. It did not, so the allocator corrupts its metadata or crashes.";
      cls = "is-bad";
    } else {
      note = [
        "<code>alignas(T)</code> puts <code>storage</code> at offset 8, so <code>sizeof(Slot&lt;std::string&gt;)</code> is 40. No <code>std::string</code> constructor has run: the 32 bytes are raw.",
        "<code>std::construct_at</code> runs the constructor inside <code>storage</code>; no heap allocation. In libstdc++, <code>\"ada\"</code> fits the inline buffer: <code>_M_p</code> = <code>0x1018</code>, size 3.",
        "Reading through a pointer derived from the byte array uses <code>std::launder</code>, telling the optimizer a new object lives at that address.",
        "<code>std::destroy_at</code> runs <code>~string()</code> only. The bytes stay, but no object lives there; <code>storage</code> is ready for reuse. A heap-backed string would free its buffer here.",
        "<code>occupied</code> is false, so <code>~Slot()</code> skips <code>destroy_at</code>. Destroying twice would be UB.",
      ][i];
      cls = i === 1 || i === 4 ? "is-ok" : "";
    }

    const sAddr = al ? "0x1008" : "0x1001";
    const rem = al ? 0 : 1;

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.10A</span>`,
      "One Slot<std::string> Through Its Lifecycle",
      stepper(i, 5),
      `${toggle("aligned", "alignas(T) on storage", al)}${toggleIf("del", "Erase with delete ptr", state.del && i >= 3, i >= 3)}`,
      `${codeStrip(`Step ${i + 1}`, badDelete ? "delete ptr;  // wrong: storage was never new'd" : S.code)}
       <div class="formula-banner"><span>&amp;s.storage = ${sAddr} · ${sAddr} % alignof(std::string) = ${sAddr} % 8 = ${rem}</span><span class="formula-result">${al ? "aligned" : "misaligned"}</span></div>
       <div class="byte-strip-wrap"><div class="byte-strip">${html}</div></div>
       <div class="plate-note ${cls}">${note}</div>
       ${readout([
         ["occupied", S.occ ? "true" : "false", ""],
         ["Live std::string objects", String(S.live), ""],
         ["sizeof(Slot<std::string>)", `${al ? 40 : 33} bytes`, ""],
       ])}`,
      predictBar(
        state.pred,
        "Erasing the entry: why <code>std::destroy_at(ptr)</code> and not <code>delete ptr</code>?",
        [["heap", "delete would free bytes new never gave"], ["skip", "delete skips ~string()"], ["same", "No difference"]],
        "heap",
        "<code>delete</code> runs the destructor and then returns the memory to the heap allocator. <code>storage</code> is part of <code>s</code>, not a heap chunk, so only the destructor may run."
      )
    );

    bindNav(root, state, 5, render);
    bind(root, "aligned", (v) => { state.aligned = v; render(); });
    bind(root, "del", (v) => { state.del = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.aligned = true; state.del = true; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.10B — vector size vs capacity
   ========================================================================= */
const VEC_STEPS = [
  { code: "// v.size() == 3, v.capacity() == 8", size: 3, ctors: 3, dtors: 0, freed: false },
  { code: "v.push_back(x);  // std::construct_at(&data[3], x)", size: 4, ctors: 4, dtors: 0, freed: false },
  { code: "v.pop_back();  // std::destroy_at(&data[3])", size: 3, ctors: 4, dtors: 1, freed: false },
  { code: "}  // ~vector(): destroy 0..2, deallocate once", size: 0, ctors: 4, dtors: 4, freed: true },
];

registerWidget("cpp-03-04-vector", (root) => {
  const state = { step: 0, pred: null };

  function render() {
    const i = state.step;
    const s = VEC_STEPS[i];
    const slots = Array.from({ length: 8 }, (_, k) => {
      const x = 20 + k * 80;
      const live = k < s.size;
      const justDestroyed = (i === 2 && k === 3) || (i === 3 && k < 3);
      const fill = s.freed ? "var(--bone)" : live ? "var(--ok-soft)" : justDestroyed ? "var(--warn-soft)" : "var(--bone)";
      const stroke = s.freed ? "var(--slate)" : live ? "var(--ok)" : justDestroyed ? "var(--warn)" : "var(--rule)";
      const txt = live ? "live T" : justDestroyed ? "destroyed" : "raw";
      return rc(x, 50, 74, 56, { fill, stroke, dash: !live }) +
        tx(x + 37, 70, `[${k}]`, { anchor: "middle", size: 10, fill: "var(--slate)" }) +
        tx(x + 37, 92, txt, { anchor: "middle", size: 10.5, bold: live, fill: live ? "var(--ink)" : "var(--slate)" });
    }).join("");
    const sizeX = 16 + s.size * 80;

    const svg = `<svg viewBox="0 0 680 160" role="img" aria-label="Eight-slot vector buffer with live and raw slots">
      ${rc(14, 40, 652, 76, { fill: "var(--bone-recessed)", stroke: s.freed ? "var(--slate)" : "var(--ink)", dash: s.freed })}
      ${tx(16, 30, s.freed ? "buffer @ 0x6000 · deallocated" : "buffer @ 0x6000 · 8 slots allocated once", { bold: true, size: 10.5, fill: s.freed ? "var(--slate)" : "var(--ink)" })}
      ${slots}
      ${!s.freed ? `<line x1="${sizeX}" y1="40" x2="${sizeX}" y2="132" stroke="var(--rubric)" stroke-width="1.6"/>` + tx(sizeX + 4, 146, `size = ${s.size}`, { size: 10.5, bold: true, fill: "var(--rubric)" }) : ""}
      ${tx(664, 146, "capacity = 8", { anchor: "end", size: 10.5, fill: "var(--slate)" })}
    </svg>`;

    const notes = [
      "The heap block holds raw aligned bytes for 8 elements. Slots 0–2 hold live objects built with <code>std::construct_at</code>; slots 3–7 never ran a constructor.",
      "<code>push_back</code> constructs into slot 3 in place and bumps <code>size</code> to 4. No allocation: capacity was already there.",
      "<code>pop_back</code> runs the destructor of slot 3 only. Capacity stays 8, and slot 3 is raw bytes again.",
      "<code>~vector()</code> destroys only slots 0 to size − 1, then frees the whole 8-slot buffer in one call.",
    ];

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.10B</span>`,
      "std::vector: Size vs. Capacity",
      stepper(i, 4),
      "",
      `${codeStrip(`Step ${i + 1}`, s.code)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${i === 3 ? "is-ok" : ""}">${notes[i]}</div>
       ${readout([
         ["size / capacity", s.freed ? "— / —" : `${s.size} / 8`, ""],
         ["T constructors run", String(s.ctors), ""],
         ["T destructors run", String(s.dtors), ""],
       ])}`,
      predictBar(
        state.pred,
        "<code>v</code> has <code>size() == 3</code> and <code>capacity() == 8</code>. How many <code>T</code> constructors have run in its buffer?",
        [["3", "3"], ["8", "8"], ["0", "0"]],
        "3",
        "Capacity is raw memory from <code>allocate(8)</code>. Only the 3 elements actually inserted were constructed in place."
      )
    );

    bindNav(root, state, 4, render);
    bind(root, "pred", (v) => { state.pred = v; state.step = 0; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.11A — The four named casts on six conversions
   ========================================================================= */
const CASTS = ["static_cast", "const_cast", "reinterpret_cast", "dynamic_cast"];
const CAST_ROWS = [
  { label: "int → double", to: "double", src: "n", cells: ["ok", "err", "err", "err"],
    notes: ["A numeric conversion: 3 becomes 3.0.", "", "<code>reinterpret_cast</code> reinterprets pointers and integers, not <code>int</code> to <code>double</code> values.", ""] },
  { label: "void* → PageHeader*", to: "PageHeader*", src: "raw", cells: ["ok", "err", "ok", "err"],
    notes: ["<code>void*</code> to <code>T*</code> is a standard <code>static_cast</code>. You promise the bytes really hold a <code>PageHeader</code>.", "", "Also compiles and gives the same address; <code>static_cast</code> states the intent more narrowly.", "A <code>void*</code> carries no type information to check."] },
  { label: "const char* → char* (C API)", to: "char*", src: "name", cells: ["err", "ok", "err", "err"],
    notes: ["<code>static_cast</code> cannot remove <code>const</code>.", "Removes <code>const</code> for a legacy C API that does not write. Writing through it is fine only if the original object was not declared <code>const</code>.", "<code>reinterpret_cast</code> cannot cast away <code>const</code> either.", ""] },
  { label: "PageHeader* → unsigned char*", to: "unsigned char*", src: "hdr", cells: ["err", "err", "ok", "err"],
    notes: ["Unrelated pointer types: <code>static_cast</code> refuses.", "", "Views the 16-byte header as raw bytes for inspection or serialization. No conversion code is emitted.", ""] },
  { label: "Base* → Derived* (unsure)", to: "Derived*", src: "base_ptr", cells: ["ub", "err", "ub", "rt"],
    notes: ["Compiles with no check. If the object is not really a <code>Derived</code>, using the result is UB.", "", "Compiles but checks nothing and skips any pointer adjustment. Using the result is UB unless you already know the type.", ""] },
  { label: "const int* → int* (x is const)", to: "int*", src: "p", cells: ["err", "ub", "err", "err"],
    notes: ["<code>static_cast</code> cannot remove <code>const</code>.", "Compiles, but <code>x</code> was declared <code>const int x = 1;</code>. Writing through the result is UB: <code>x</code> may sit in read-only memory or be folded to 1.", "", ""] },
];
const CELL_STYLE = {
  ok: { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ok)", word: "OK" },
  err: { fill: "var(--bone)", stroke: "var(--rule)", text: "var(--slate)", word: "error" },
  ub: { fill: "var(--warn-soft)", stroke: "var(--warn)", text: "var(--warn)", word: "UB risk" },
  rt: { fill: "var(--bone-elevated)", stroke: "var(--ink)", text: "var(--ink)", word: "run time" },
};
const ERR_NOTES = [
  "<code>static_cast</code> rejects this conversion.",
  "<code>const_cast</code> only adds or removes <code>const</code>/<code>volatile</code>; it cannot change the underlying type.",
  "<code>reinterpret_cast</code> rejects this conversion.",
  "<code>dynamic_cast</code> works only on pointers or references to polymorphic classes (at least one <code>virtual</code> function).",
];

registerWidget("cpp-03-05-casts", (root) => {
  const state = { row: 4, cast: 3, real: false, ref: false, pred: null };

  function render() {
    const R = CAST_ROWS[state.row];
    const kind = R.cells[state.cast];
    const isDyn = state.row === 4 && state.cast === 3;
    const cells = CAST_ROWS.map((row, r) => {
      const y = 40 + r * 30;
      const sel = r === state.row;
      return tx(16, y + 18, row.label, { size: 10.5, bold: sel, fill: sel ? "var(--rubric)" : "var(--ink)" }) +
        row.cells.map((c, k) => {
          const x = 232 + k * 110;
          const S = CELL_STYLE[c];
          const hot = sel && k === state.cast;
          return rc(x, y, 106, 26, { fill: S.fill, stroke: hot ? "var(--rubric)" : S.stroke, sw: hot ? 2.2 : 1 }) +
            tx(x + 53, y + 17, S.word, { anchor: "middle", size: 10.5, bold: hot, fill: S.text });
        }).join("");
    }).join("");
    const head = CASTS.map((c, k) => tx(232 + k * 110 + 53, 30, c, { anchor: "middle", size: 10, bold: k === state.cast, fill: k === state.cast ? "var(--rubric)" : "var(--slate)" })).join("");

    const svg = `<svg viewBox="0 0 680 226" role="img" aria-label="Matrix of six conversions against the four named casts">
      ${head}
      ${cells}
    </svg>`;

    let note;
    let cls;
    let expr = `${CASTS[state.cast]}<${R.to}>(${R.src})`;
    let outcome = CELL_STYLE[kind].word;
    if (isDyn) {
      expr = state.ref ? "dynamic_cast<Derived&>(*base_ptr)" : "dynamic_cast<Derived*>(base_ptr)";
      if (state.real) {
        outcome = state.ref ? "Derived&" : "valid Derived*";
        note = "RTTI confirms the object is a <code>Derived</code>, so the cast succeeds.";
        cls = "is-ok";
      } else {
        outcome = state.ref ? "throws std::bad_cast" : "nullptr";
        note = state.ref
          ? "A reference cannot be null, so a failed reference <code>dynamic_cast</code> throws <code>std::bad_cast</code>."
          : "The run-time check fails, and the pointer form reports it by returning <code>nullptr</code>. Test the result before using it.";
        cls = "is-warn";
      }
    } else {
      note = R.notes[state.cast] || ERR_NOTES[state.cast];
      cls = kind === "ok" ? "is-ok" : kind === "ub" ? "is-warn" : "";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.11A</span>`,
      "Four Named Casts, Six Conversions",
      detent("cast", CASTS.map((c, k) => [String(k), c]), String(state.cast)),
      `${detent("row", CAST_ROWS.map((r, k) => [String(k), r.label]), String(state.row))}
       ${toggleIf("real", "Object really is a Derived", state.real, isDyn)}
       ${toggleIf("ref", "Cast a reference (Derived&)", state.ref, isDyn)}`,
      `${codeStrip("Expression", expr)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${cls}">${note}</div>
       ${readout([
         ["Checked", state.cast === 3 ? "at run time (RTTI)" : "at compile time", ""],
         ["Outcome", outcome, cls === "is-ok" ? "is-ok" : cls === "is-warn" ? "is-warn" : ""],
       ])}`,
      predictBar(
        state.pred,
        "<code>dynamic_cast&lt;Derived&amp;&gt;(base_ref)</code>, and <code>base_ref</code> does not refer to a <code>Derived</code>. What happens?",
        [["nptr", "Returns nullptr"], ["throw", "Throws std::bad_cast"], ["ub", "Undefined behavior"]],
        "throw",
        "The pointer form returns <code>nullptr</code> on a mismatch. A reference cannot be null, so the reference form throws <code>std::bad_cast</code>."
      )
    );

    bind(root, "row", (v) => { state.row = Number(v); render(); });
    bind(root, "cast", (v) => { state.cast = Number(v); render(); });
    bind(root, "real", (v) => { state.real = v; render(); });
    bind(root, "ref", (v) => { state.ref = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.row = 4; state.cast = 3; state.real = false; state.ref = true; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.11B — std::variant layout vs a virtual hierarchy
   ========================================================================= */
const ALTS = {
  ping: { name: "Ping", idx: 0, fields: [["seq", 1]], heapSize: 16 },
  put: { name: "Put", idx: 1, fields: [["key", 4], ["val", 4]], heapSize: 72 },
  erase: { name: "Erase", idx: 2, fields: [["key", 4]], heapSize: 40 },
};

registerWidget("cpp-03-05-variant", (root) => {
  const state = { alt: "put", model: "variant", pred: null };

  function fieldCells(A, startOff, total) {
    const cells = [];
    A.fields.forEach(([f, n]) => {
      for (let k = 0; k < n; k++) cells.push({ addr: `+${startOff + cells.length * 8}`, hex: f, lbl: k === 0 ? (n === 1 ? "uint64_t" : "std::string") : "", cls: `is-selected${k === n - 1 ? " is-elem-end" : ""}` });
    });
    while (cells.length < total) cells.push({ addr: `+${startOff + cells.length * 8}`, hex: "—", lbl: cells.length === A.fields.reduce((s, f) => s + f[1], 0) ? "unused" : "", cls: "is-past-array" });
    return cells;
  }

  function render() {
    const A = ALTS[state.alt];
    const v = state.model === "variant";
    let body;
    if (v) {
      const cells = fieldCells(A, 0, 8);
      cells.push({ addr: "+64", hex: `idx ${A.idx}`, lbl: "+7 pad", cls: "is-end-marker" });
      body = `<div class="formula-banner"><span>sizeof(Command) = max(8, 64, 32) + 1 (index), rounded up to alignof 8</span><span class="formula-result">72 B</span></div>
        ${label("Command on the stack · each cell is 8 bytes")}
        ${strip(cells, "minmax(58px, 1fr)")}`;
    } else {
      const fieldsTotal = A.fields.reduce((s, f) => s + f[1], 0);
      const heap = [{ addr: "+0", hex: "vptr", lbl: `${A.name} vt`, cls: "is-end-marker" }, ...fieldCells(A, 8, fieldsTotal)];
      body = `<div class="formula-banner"><span>stack 8 B (unique_ptr) + heap ${A.heapSize} B (vptr + ${A.name} fields)</span><span class="formula-result">1 allocation</span></div>
        ${label("Stack · std::unique_ptr<Message>")}
        ${strip([{ addr: "+0", hex: "ptr", lbl: "→ heap", cls: "is-selected" }], "minmax(58px, 1fr)")}
        ${label(`Heap · ${A.name} object · each cell is 8 bytes`)}
        ${strip(heap, "minmax(58px, 1fr)")}`;
    }

    const note = v
      ? `The active alternative <code>${A.name}</code> lives inside the variant's own 64-byte storage; the index byte at +64 records which one it is. Every alternative fits in the same 72 bytes, with no heap allocation and no vptr. (libstdc++, x86-64: <code>std::string</code> is 32 bytes.)`
      : `A virtual hierarchy stores the message behind an owning pointer: one heap allocation per message, an 8-byte vptr inside it, and an indirect call for every operation.`;

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.11B</span>`,
      "std::variant<Ping, Put, Erase> in Memory",
      detent("model", [["variant", "std::variant"], ["virtual", "virtual hierarchy"]], state.model),
      detent("alt", [["ping", "Ping { uint64_t seq; }"], ["put", "Put { key; val; }"], ["erase", "Erase { key; }"]], state.alt),
      `${body}
       <div class="plate-note ${v ? "is-ok" : "is-warn"}">${note}</div>
       ${readout([
         ["Object size", v ? "72 B, inline" : `8 B + ${A.heapSize} B heap`, ""],
         ["Heap allocations", v ? "0" : "1", v ? "is-ok" : "is-warn"],
         ["Dispatch", v ? "std::visit on the index" : "vptr → vtable → call", ""],
       ])}`,
      predictBar(
        state.pred,
        "With libstdc++ on x86-64 (<code>std::string</code> = 32 bytes), what is <code>sizeof(std::variant&lt;Ping, Put, Erase&gt;)</code>?",
        [["64", "64"], ["72", "72"], ["104", "104"]],
        "72",
        "Storage is the largest alternative, <code>Put</code> at 64 bytes, not the sum (104). The 1-byte index follows, and alignment 8 rounds 65 up to 72."
      )
    );

    bind(root, "model", (v2) => { state.model = v2; render(); });
    bind(root, "alt", (v2) => { state.alt = v2; render(); });
    bind(root, "pred", (v2) => { state.pred = v2; state.model = "variant"; state.alt = "put"; render(); });
  }

  render();
});

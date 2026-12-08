import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and frame helpers (module 02: classes, polymorphism, templates) */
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

/* =========================================================================
   Plate 01.04A — Initializer list vs body assignment, declaration-order trap
   ========================================================================= */
const INIT_MEMBERS = {
  str: { decl: "std::string name_", kind: "a std::string" },
  cstr: { decl: "const std::string name_", kind: "a const member" },
  ref: { decl: "const std::string& name_", kind: "a reference member" },
};

function initUserSteps(mode, member) {
  const alloc = { op: "allocate raw bytes for u", slot: "raw bytes", code: 'User u(n);  // n == "ada"' };
  if (mode === "init") {
    const bind1 = member === "ref"
      ? { op: "name_(n): bind name_ to n, no copy", slot: "→ n (\"ada\")", code: "User(const std::string& n) : name_(n) {}" }
      : { op: "name_(n): copy-construct \"ada\" once", slot: '"ada"', code: "User(const std::string& n) : name_(n) {}" };
    return [alloc, bind1, { op: "body {} runs: nothing left to do", slot: bind1.slot, code: "{}" }];
  }
  if (member === "ref") {
    return [
      alloc,
      { op: "before '{': reference has nothing to bind", slot: "unbound", code: "User(const std::string& n) {", bad: true },
      { op: "compile error: reference never bound", slot: "unbound", code: "name_ = n;", bad: true },
    ];
  }
  return [
    alloc,
    { op: "before '{': std::string() makes name_ \"\"", slot: '""', code: "User(const std::string& n) {  // name_ already built" },
    member === "cstr"
      ? { op: "name_ = n: error, member is const", slot: '""', code: "name_ = n;  // assignment to const", bad: true }
      : { op: "name_.operator=(n) overwrites with \"ada\"", slot: '"ada"', code: "name_ = n;  // second write" },
  ];
}

function initBufSteps(fixed) {
  if (fixed) {
    return [
      { op: "size_(n) runs first (declared first)", size: "16", data: "raw bytes", code: "Buffer b(16);" },
      { op: "data_(size_) reads 16: 16 ints", size: "16", data: "16 ints", code: "data_(size_)" },
      { op: "body {} runs; both members valid", size: "16", data: "16 ints", code: "{}" },
    ];
  }
  return [
    { op: "data_(size_) runs first, size_ unset", size: "garbage", data: "vector(garbage)", code: "Buffer b(16);", bad: true },
    { op: "size_(n) runs second: 16, too late", size: "16", data: "vector(garbage)", code: "size_(n)", bad: true },
    { op: "body {} runs; data_ already broken", size: "16", data: "vector(garbage)", code: "{}", bad: true },
  ];
}

const INIT_NOTES = {
  "body-str": [
    "Construction starts with raw bytes. No member exists yet.",
    "Every member is initialized before the body's <code>{</code>. With no initializer-list entry, <code>name_</code> is default-constructed to <code>\"\"</code>.",
    "The body then runs <code>operator=</code>, a second write over a string that was already built. That is two operations where one would do.",
  ],
  "body-cstr": [
    "Construction starts with raw bytes.",
    "A <code>const std::string</code> can still be default-constructed to <code>\"\"</code> before the body.",
    "It can never be assigned afterwards, so <code>name_ = n;</code> does not compile. A <code>const</code> member must use the initializer list.",
  ],
  "body-ref": [
    "Construction starts with raw bytes.",
    "A reference must be bound at the moment it is created, and there is nothing to bind it to before the body.",
    "Assigning inside the body would write through an unbound reference, so the compiler rejects the constructor. A reference member must use the initializer list.",
  ],
  init: [
    "Construction starts with raw bytes.",
    "The initializer-list entry builds the member directly from <code>n</code>: one copy for a string, a plain binding for a reference.",
    "The body has nothing left to do. One operation total, and <code>const</code> and reference members work.",
  ],
  "buf-bug": [
    "Members initialize in declaration order. <code>data_</code> is declared first, so <code>data_(size_)</code> runs while <code>size_</code> holds garbage and may request a huge allocation.",
    "<code>size_(n)</code> runs only now. The order written in the initializer list changed nothing.",
    "The body runs with <code>data_</code> already built from garbage. <code>-Wall -Wextra</code> enables <code>-Wreorder</code>, which warns about this mismatch.",
  ],
  "buf-fix": [
    "With <code>size_</code> declared first, <code>size_(n)</code> runs first and stores 16.",
    "<code>data_(size_)</code> now reads a valid 16 and allocates 16 ints.",
    "Declaration order and initializer-list order agree, so <code>-Wreorder</code> stays quiet.",
  ],
};

registerWidget("cpp-02-01-initlist", (root) => {
  const state = { mode: "body", member: "str", fixed: false, step: 0, pred: null };

  function render() {
    const isBuf = state.mode === "buf";
    const steps = isBuf ? initBufSteps(state.fixed) : initUserSteps(state.mode, state.member);
    const s = steps[state.step];
    let svg;
    let cells;

    const log = steps
      .map((st, i) => {
        const r = rowStyle(i, state.step, st.bad);
        return rc(300, 34 + i * 40, 364, 30, { fill: r.fill, stroke: r.stroke, dash: r.dash }) +
          tx(312, 54 + i * 40, `${i + 1}. ${st.op}`, { fill: r.text });
      })
      .join("");

    if (isBuf) {
      const order = state.fixed
        ? [["size_t size_", "size"], ["std::vector<int> data_", "data"]]
        : [["std::vector<int> data_", "data"], ["size_t size_", "size"]];
      const slots = order
        .map(([decl, key], k) => {
          const v = s[key];
          const broken = v.includes("garbage");
          return rc(32, 52 + k * 56, 226, 46, { fill: broken ? "var(--rubric-soft)" : "var(--bone)", stroke: broken ? "var(--rubric)" : "var(--ink)" }) +
            tx(44, 70 + k * 56, `${k === 0 ? "1st" : "2nd"} · ${decl}`, { size: 10, fill: "var(--slate)" }) +
            tx(44, 89 + k * 56, v, { size: 12, bold: true, fill: broken ? "var(--rubric)" : "var(--ink)" });
        })
        .join("");
      svg = `<svg viewBox="0 0 680 172" role="img" aria-label="Buffer members in declaration order and the initializer execution log">
        ${rc(20, 24, 250, 140, { fill: "var(--bone-recessed)" })}
        ${tx(32, 42, "Buffer b(16) · declaration order", { bold: true, size: 10.5 })}
        ${slots}
        ${tx(300, 22, "EXECUTED ORDER", { size: 10, bold: true, fill: "var(--slate)" })}
        ${log}
      </svg>`;
      cells = [
        ["size_ when data_ reads it", state.fixed ? "16" : "garbage", state.fixed ? "is-ok" : "is-bad"],
        ["-Wreorder", state.fixed ? "quiet" : "warns", state.fixed ? "is-ok" : "is-warn"],
      ];
    } else {
      const m = INIT_MEMBERS[state.member];
      const bad = steps.some((st) => st.bad);
      const ops = state.mode === "init" ? (state.member === "ref" ? "1 (bind)" : "1 (copy ctor)") : bad ? "does not compile" : "2 (default ctor + operator=)";
      svg = `<svg viewBox="0 0 680 172" role="img" aria-label="User object member slot and constructor execution log">
        ${rc(20, 24, 250, 140, { fill: "var(--bone-recessed)" })}
        ${tx(32, 42, "User u · one member", { bold: true, size: 10.5 })}
        ${rc(32, 70, 226, 56, { fill: s.bad ? "var(--rubric-soft)" : "var(--bone)", stroke: s.bad ? "var(--rubric)" : "var(--ink)" })}
        ${tx(44, 90, m.decl, { size: 10, fill: "var(--slate)" })}
        ${tx(44, 114, s.slot, { size: 13, bold: true, fill: s.bad ? "var(--rubric)" : "var(--ink)" })}
        ${tx(300, 22, "EXECUTED ORDER", { size: 10, bold: true, fill: "var(--slate)" })}
        ${log}
      </svg>`;
      cells = [
        ["Operations on name_", ops, bad ? "is-bad" : state.mode === "init" ? "is-ok" : "is-warn"],
        ["Member kind", m.kind, ""],
      ];
    }

    const key = isBuf ? (state.fixed ? "buf-fix" : "buf-bug") : state.mode === "init" ? "init" : `body-${state.member}`;
    const note = INIT_NOTES[key][state.step];
    const noteCls = s.bad ? "is-bad" : state.step === steps.length - 1 ? (state.mode === "body" ? "is-warn" : "is-ok") : "";

    const subbar = isBuf
      ? `${stepper(state.step, steps.length)}${toggle("fix", "Declare size_ before data_", state.fixed)}`
      : `${stepper(state.step, steps.length)}${detent("member", [["str", "std::string"], ["cstr", "const std::string"], ["ref", "const std::string&"]], state.member)}`;

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.04A</span>`,
      "Initializer List vs. Body Assignment",
      detent("mode", [["body", "User: name_ = n in body"], ["init", "User: : name_(n)"], ["buf", "Buffer: order trap"]], state.mode),
      subbar,
      `${codeStrip(`Step ${state.step + 1}`, s.code)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${noteCls}">${note}</div>
       ${readout(cells)}`,
      predictBar(
        state.pred,
        "<code>Buffer(size_t n) : size_(n), data_(size_) {}</code> with <code>data_</code> declared first. Which initializer runs first?",
        [["size", "size_(n): listed first"], ["data", "data_(size_): declared first"], ["unspec", "Unspecified"]],
        "data",
        "Members always initialize in declaration order. <code>data_</code> is declared first, so <code>data_(size_)</code> reads <code>size_</code> before it holds <code>n</code>."
      )
    );

    bindNav(root, state, steps.length, render);
    bind(root, "mode", (v) => { state.mode = v; state.step = 0; render(); });
    bind(root, "member", (v) => { state.member = v; state.step = 0; render(); });
    bind(root, "fix", (v) => { state.fixed = v; state.step = 0; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.mode = "buf"; state.fixed = false; state.step = 0; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.04B — Construction and destruction order of Derived
   ========================================================================= */
const ORDER_EVENTS = [
  { label: "Base()", code: "Derived d;  // Base subobject first" },
  { label: "a_ : Member()", code: "Derived d;  // then members in declaration order" },
  { label: "b_ : Member()", code: "Derived d;  // b_ is declared after a_" },
  { label: "Derived() body", code: "Derived()  { /* 4: Derived body */ }" },
  { label: "~Derived() body", code: "}  // scope ends: ~Derived() body first" },
  { label: "~b_ : ~Member()", code: "}  // members in reverse declaration order" },
  { label: "~a_ : ~Member()", code: "}  // a_ outlives b_" },
  { label: "~Base()", code: "}  // Base subobject last" },
];

const ORDER_NOTES = [
  "The <code>Base</code> constructor runs before anything in <code>Derived</code>, so <code>Derived</code>'s members can rely on a finished <code>Base</code>.",
  "Members construct in declaration order. <code>a_</code> is declared first.",
  "<code>b_</code> constructs second. If it takes a reference to <code>a_</code>, <code>a_</code> is already alive.",
  "Only now does the <code>Derived()</code> body run, with <code>Base</code>, <code>a_</code> and <code>b_</code> all complete.",
  "When the scope ends, the <code>~Derived()</code> body runs first, while <code>b_</code>, <code>a_</code> and <code>Base</code> are still alive.",
  "Members destroy in reverse declaration order, so <code>~b_</code> runs before <code>~a_</code>.",
  "<code>~a_</code> runs after <code>b_</code> is gone: anything <code>b_</code> pointed at in <code>a_</code> stayed valid through <code>~b_</code>.",
  "<code>~Base()</code> runs last. Destruction was the exact reverse of construction.",
];

function orderState(i, c, d) {
  if (i < c) return "not built";
  if (i === c) return "constructing";
  if (i < d) return "alive";
  if (i === d) return "destroying";
  return "destroyed";
}

const ORDER_STYLE = {
  "not built": { fill: "var(--bone)", stroke: "var(--rule)", text: "var(--slate)", dash: true },
  constructing: { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" },
  alive: { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ok)" },
  destroying: { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" },
  destroyed: { fill: "var(--bone-recessed)", stroke: "var(--slate)", text: "var(--slate)", dash: true },
};

registerWidget("cpp-02-01-order", (root) => {
  const state = { step: 0, refA: false, pred: null };
  const base = "cpp-02-01-order";

  function render() {
    const i = state.step;
    const parts = [
      ["Base subobject", 0, 7, 46],
      ["Member a_", 1, 6, 92],
      ["Member b_", 2, 5, 138],
    ];
    const body = orderState(i, 3, 4);
    const outer = ORDER_STYLE[body];
    const boxes = parts
      .map(([name, c, d, y]) => {
        const st = orderState(i, c, d);
        const sty = ORDER_STYLE[st];
        return rc(44, y, 356, 36, { fill: sty.fill, stroke: sty.stroke, dash: sty.dash }) +
          tx(56, y + 23, name, { bold: true, fill: sty.dash ? "var(--slate)" : "var(--ink)" }) +
          tx(388, y + 23, st, { anchor: "end", size: 10.5, fill: sty.text });
      })
      .join("");

    const timeline = ORDER_EVENTS.map((ev, k) => {
      const y = 22 + k * 21;
      const cur = k === i;
      return (cur ? rc(450, y, 214, 20, { fill: "var(--rubric)", stroke: "var(--rubric)" }) : "") +
        tx(458, y + 14, `${k + 1}. ${ev.label}`, { size: 10.5, bold: cur, fill: cur ? "var(--rubric-ink)" : k < i ? "var(--ink)" : "var(--slate)" });
    }).join("");

    const bState = orderState(i, 2, 5);
    const refArrow = state.refA && bState !== "not built" && bState !== "destroyed"
      ? ln(base, "M44 156 L32 156 L32 110 L40 110", "ok")
      : "";

    const svg = `<svg viewBox="0 0 680 200" role="img" aria-label="Derived object with Base subobject and members, plus the eight-step lifetime timeline">
      ${arrowDefs(base)}
      ${rc(20, 16, 400, 172, { fill: outer.fill, stroke: outer.stroke, dash: outer.dash })}
      ${tx(44, 36, "Derived object", { bold: true })}
      ${tx(400, 36, `body: ${body}`, { anchor: "end", size: 10.5, fill: outer.text })}
      ${boxes}
      ${refArrow}
      ${timeline}
    </svg>`;

    let note = ORDER_NOTES[i];
    let noteCls = i >= 4 ? "is-warn" : "";
    if (state.refA && i === 5) {
      note += " The reference from <code>b_</code> into <code>a_</code> is safe during <code>~b_</code>: <code>a_</code> is still alive.";
      noteCls = "is-ok";
    }
    if (i === 7) noteCls = "is-ok";

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.04B</span>`,
      "Construction and Destruction Order",
      stepper(i, ORDER_EVENTS.length),
      toggle("refa", "b_ holds a reference to a_", state.refA),
      `${codeStrip(`Step ${i + 1} of 8`, ORDER_EVENTS[i].code)}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${noteCls}">${note}</div>`,
      predictBar(
        state.pred,
        "The scope holding <code>Derived d;</code> ends. Which code runs first?",
        [["base", "~Base()"], ["a", "~a_"], ["body", "~Derived() body"]],
        "body",
        "Destruction reverses construction. The <code>Derived()</code> body ran last, so the <code>~Derived()</code> body runs first, while every member and the base are still alive."
      )
    );

    bindNav(root, state, ORDER_EVENTS.length, render);
    bind(root, "refa", (v) => { state.refA = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.step = 4; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.04C — sizeof, the hidden this parameter, and empty members
   ========================================================================= */
const LAYOUTS = {
  counter: {
    name: "Counter",
    call: "c.add(5)  →  Counter::add(&c, 5)",
    fields: [
      { name: "total_", size: 4, bytes: ["05", "00", "00", "00"] },
      { name: "calls_", size: 4, bytes: ["01", "00", "00", "00"] },
    ],
    align: 4,
  },
  table: {
    name: "Table",
    call: "t.size()  →  Table::size(&t)",
    fields: [
      { name: "slots_", size: 8, bytes: ["00", "50", "00", "00", "00", "00", "00", "00"] },
      { name: "cap_", size: 8, bytes: ["10", "00", "00", "00", "00", "00", "00", "00"] },
    ],
    align: 8,
  },
};

registerWidget("cpp-02-01-layout", (root) => {
  const state = { type: "counter", methods: false, hash: "none", pred: null };

  function render() {
    const L = LAYOUTS[state.type];
    const cells = [];
    L.fields.forEach((f) => f.bytes.forEach((b, k) => cells.push({ hex: b, lbl: k === 0 ? f.name : "", end: k === f.size - 1 })));
    const plain = cells.length;
    let pad = 0;
    if (state.hash === "plain") {
      cells.push({ hex: "??", lbl: "hash_", end: true });
      pad = L.align - 1;
      for (let k = 0; k < pad; k++) cells.push({ hex: "??", lbl: k === 0 ? "pad" : "", end: k === pad - 1, pad: true });
    }
    const size = cells.length;
    const strip = cells
      .map(
        (c, k) => `<div class="byte-cell${c.end ? " is-elem-end" : ""}${c.pad ? " is-past-array" : ""}${state.hash === "plain" && k >= plain ? " is-oob" : ""}">
          <span class="byte-addr">+${k}</span><span class="byte-hex">${esc(c.hex)}</span><span class="byte-lbl">${esc(c.lbl)}</span></div>`
      )
      .join("");

    const fieldSum = L.fields.map((f) => f.size).join(" + ");
    const formula = state.hash === "plain" ? `${fieldSum} + 1 (hash_) + ${pad} pad` : state.hash === "nua" ? `${fieldSum} + 0 (hash_ overlaps)` : fieldSum;
    const wasted = state.hash === "plain" ? 1 + pad : 0;

    let note;
    if (state.hash === "plain") {
      note = `An empty <code>Hash</code> member still needs its own address, so it takes 1 byte. Alignment to ${L.align} then rounds <code>sizeof(${L.name})</code> up from ${plain + 1} to ${size}: ${wasted} wasted bytes in every object.`;
    } else if (state.hash === "nua") {
      note = `<code>[[no_unique_address]]</code> lets the empty <code>hash_</code> share an address with another member, so it costs 0 bytes. Inheriting privately from <code>Hash</code> (EBO) gives the same result.`;
    } else if (state.methods) {
      note = `The 50 extra methods compile once into <code>.text</code> and receive the object through the hidden <code>this</code> parameter. The object still holds only its data members.`;
    } else {
      note = `Only non-static data members occupy the object. <code>${esc(L.call.split("  →  ")[0])}</code> passes the object's address as the hidden first parameter <code>this</code>.`;
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.04C</span>`,
      "What Occupies an Object: sizeof and Empty Members",
      detent("type", [["counter", "Counter (2 × int)"], ["table", "Table (pointer + size_t)"]], state.type),
      `${toggle("methods", "+50 non-virtual methods", state.methods)}
       ${detent("hash", [["none", "no hash_"], ["plain", "Hash hash_;"], ["nua", "[[no_unique_address]] Hash hash_;"]], state.hash)}`,
      `<div class="formula-banner"><span>${esc(L.call)}</span><span>sizeof(${L.name}) = ${esc(formula)} = <span class="formula-result">${size} B</span></span></div>
       <div class="byte-strip-wrap"><div class="byte-strip" style="grid-template-columns: repeat(${size}, minmax(26px, 1fr)); min-width: ${Math.max(260, size * 30)}px;">${strip}</div></div>
       <div class="plate-note ${state.hash === "plain" ? "is-warn" : state.hash === "nua" ? "is-ok" : ""}">${note}</div>
       ${readout([
         [`sizeof(${L.name})`, `${size} bytes`, ""],
         ["Bytes from methods", "0", "is-ok"],
         ["Bytes wasted on hash_", String(wasted), wasted ? "is-bad" : "is-ok"],
       ])}`,
      predictBar(
        state.pred,
        "<code>Counter</code> (two <code>int</code>s, <code>static int instances</code>) gains 50 more non-virtual methods. What is <code>sizeof(Counter)</code>?",
        [["8", "8"], ["12", "12"], ["208", "208"]],
        "8",
        "Member functions live once in <code>.text</code> and take <code>this</code> as a hidden parameter; <code>instances</code> lives once in static memory. Each object holds only <code>total_</code> and <code>calls_</code>."
      )
    );

    bind(root, "type", (v) => { state.type = v; render(); });
    bind(root, "methods", (v) => { state.methods = v; render(); });
    bind(root, "hash", (v) => { state.hash = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.type = "counter"; state.methods = true; state.hash = "none"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.05A — vptr / vtable dispatch vs static dispatch
   ========================================================================= */
const SHAPES = {
  circle: { title: "Circle c", field: "r", val: "2.0", fn: "Circle::area()", result: "12.566", vt: "Circle" },
  square: { title: "Square sq", field: "side", val: "3.0", fn: "Square::area()", result: "9.0", vt: "Square" },
};
const VSTEPS = ["load the vptr stored in s", "read slot [0] of that vtable", "indirect call, this = &s"];

registerWidget("cpp-02-02-vtable", (root) => {
  const state = { obj: "circle", virt: true, step: 0, pred: null };
  const base = "cpp-02-02-vtable";

  function render() {
    const S = SHAPES[state.obj];
    const v = state.virt;
    const n = v ? 3 : 1;
    const i = Math.min(state.step, n - 1);
    const isC = state.obj === "circle";
    const size = v ? 16 : 8;

    const objCells = v
      ? rc(16, 40, 110, 46, { fill: i === 0 ? "var(--rubric-soft)" : "var(--bone)", stroke: i === 0 ? "var(--rubric)" : "var(--ink)" }) +
        tx(26, 58, "vptr (8 B)", { size: 10, fill: "var(--slate)" }) +
        tx(26, 77, `→ ${S.vt} vtable`, { size: 10.5, bold: true }) +
        rc(126, 40, 110, 46, { fill: "var(--bone)" }) +
        tx(136, 58, `${S.field} (8 B)`, { size: 10, fill: "var(--slate)" }) +
        tx(136, 77, S.val, { size: 12, bold: true })
      : rc(16, 40, 110, 46, { fill: "var(--bone)" }) +
        tx(26, 58, `${S.field} (8 B)`, { size: 10, fill: "var(--slate)" }) +
        tx(26, 77, S.val, { size: 12, bold: true });

    function vtable(name, y, active) {
      const slot0 = active && i >= 1;
      return rc(290, y, 200, 22, { fill: "var(--bone-recessed)", stroke: active ? "var(--rubric)" : "var(--ink)" }) +
        tx(300, y + 15, `${name} vtable (.rodata)`, { size: 10.5, bold: true }) +
        rc(290, y + 22, 200, 24, { fill: slot0 ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: slot0 ? "var(--rubric)" : "var(--ink)" }) +
        tx(300, y + 38, `[0] &${name}::area`, { size: 10.5 }) +
        rc(290, y + 46, 200, 24) +
        tx(300, y + 62, `[1] &${name}::~${name}`, { size: 10.5 });
    }

    function fnBox(label, y, hot) {
      return rc(540, y, 144, 24, { fill: hot ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: hot ? "var(--ok)" : "var(--ink)" }) +
        tx(552, y + 16, label, { size: 10.5, bold: hot });
    }

    let middle;
    let arrows = "";
    if (v) {
      middle = vtable("Circle", 30, isC) + vtable("Square", 120, !isC) + fnBox("Circle::area()", 52, isC && i === 2) + fnBox("Square::area()", 142, !isC && i === 2);
      arrows += ln(base, `M71 86 L71 108 L266 108 L266 ${isC ? 41 : 131} L286 ${isC ? 41 : 131}`, "rubric");
      if (i === 2) arrows += ln(base, `M490 ${isC ? 64 : 154} L536 ${isC ? 64 : 154}`, "ok");
    } else {
      middle = rc(290, 30, 200, 116, { fill: "var(--bone)", stroke: "var(--rule)", dash: true }) +
        tx(390, 92, "no virtual: no vtable", { anchor: "middle", size: 10.5, fill: "var(--slate)" }) +
        fnBox("Circle::area()", 52, false) + fnBox("Square::area()", 142, false) + fnBox("Shape::area()", 190, true);
      arrows += ln(base, "M236 201 L536 201", "ok");
    }

    const svg = `<svg viewBox="0 0 700 226" role="img" aria-label="Object layout, per-class vtables, and the function the call reaches">
      ${arrowDefs(base)}
      ${tx(16, 30, `${S.title} · ${size} B`, { bold: true })}
      ${objCells}
      ${rc(16, 186, 220, 30, { fill: "var(--bone-recessed)" })}
      ${tx(26, 205, "print_area(s): s.area()", { size: 10.5 })}
      ${middle}
      ${arrows}
    </svg>`;

    const result = v ? (i === 2 ? S.result : "…") : "0.0";
    let note;
    if (!v) {
      note = `Without <code>virtual</code>, the compiler sees only <code>const Shape&amp;</code> and hard-codes a direct jump to <code>Shape::area()</code>. It returns 0.0 for every shape, and the call can be inlined.`;
    } else if (i === 0) {
      note = `The constructor stored a pointer to the ${S.vt} vtable in the object's first 8 bytes. Loading it is the first dependent load.`;
    } else if (i === 1) {
      note = `Slot [0] holds <code>area</code> for every class in this hierarchy, so the same compiled <code>print_area</code> reads <code>&amp;${S.vt}::area</code> here. That is the second dependent load.`;
    } else {
      note = `The indirect call reaches <code>${S.fn}</code> with <code>this = &amp;s</code>. The target is known only at run time, so it is rarely inlined.`;
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.05A</span>`,
      "vptr and vtable Dispatch",
      `${detent("obj", [["circle", "Circle (r = 2.0)"], ["square", "Square (side = 3.0)"]], state.obj)}
       ${detent("virt", [["0", "area() non-virtual"], ["1", "virtual area()"]], v ? "1" : "0")}`,
      v ? stepper(i, n) : "",
      `${codeStrip(v ? `Load ${i + 1} of 3` : "Static", v ? VSTEPS[i] : "call Shape::area directly")}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${!v ? "is-warn" : i === 2 ? "is-ok" : ""}">${note}</div>
       ${readout([
         [`sizeof(${S.title.split(" ")[0]})`, `${size} bytes`, ""],
         ["Loads before the call", v ? "2 (vptr, slot [0])" : "0", ""],
         ["Inlinable", v ? "rarely" : "yes", v ? "is-warn" : "is-ok"],
         ["s.area() returns", result, !v ? "is-bad" : "is-ok"],
       ])}`,
      predictBar(
        state.pred,
        "<code>area()</code> is not <code>virtual</code>. What does <code>print_area(c)</code> compute for <code>Circle c</code> with <code>r = 2.0</code>?",
        [["circle", "Circle::area(): 12.566"], ["shape", "Shape::area(): 0.0"], ["error", "Compile error"]],
        "shape",
        "Static dispatch uses the declared type <code>const Shape&amp;</code>, so the compiler jumps straight to <code>Shape::area()</code>. Only <code>virtual</code> makes the call follow the object's vptr."
      )
    );

    bindNav(root, state, n, render);
    bind(root, "obj", (val) => { state.obj = val; state.step = 0; render(); });
    bind(root, "virt", (val) => { state.virt = val === "1"; state.step = 0; render(); });
    bind(root, "pred", (val) => { state.pred = val; state.obj = "circle"; state.virt = false; state.step = 0; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.05B — Non-virtual destructor leak and object slicing
   ========================================================================= */
const DTOR_STEPS = ["Base* p = new Derived();", "delete p;", "after delete p;"];

registerWidget("cpp-02-02-traps", (root) => {
  const state = { trap: "dtor", virt: false, step: 0, byRef: false, pred: null };
  const base = "cpp-02-02-traps";

  function dtorSvg() {
    const i = state.step;
    const v = state.virt;
    const objDead = i === 2;
    const derivedDone = v && i >= 1;
    const leaked = !v && i === 2;
    const bufFreed = v && i === 2;
    const objStroke = objDead ? "var(--slate)" : "var(--ink)";
    return `<svg viewBox="0 0 680 196" role="img" aria-label="Base pointer to a heap Derived object that owns a vector buffer">
      ${arrowDefs(base)}
      ${rc(16, 34, 150, 40)}
      ${tx(28, 50, "Base* p", { size: 10, fill: "var(--slate)" })}
      ${tx(28, 66, "0x5000", { bold: true })}
      ${ln(base, "M166 54 L214 54", objDead ? "slate" : "ink", { dash: objDead })}
      ${rc(220, 20, 230, 124, { fill: objDead ? "var(--bone-recessed)" : "var(--bone-elevated)", stroke: objStroke, dash: objDead })}
      ${tx(232, 38, `Derived @ 0x5000 · ${v ? 32 : 24} B`, { size: 10.5, bold: true, fill: objDead ? "var(--slate)" : "var(--ink)" })}
      ${rc(232, 46, 206, 26, { fill: "var(--bone)", stroke: objStroke, dash: objDead })}
      ${tx(242, 63, v ? "Base: vptr → Derived vtable" : "Base subobject (no vptr)", { size: 10 })}
      ${rc(232, 80, 206, 52, { fill: derivedDone ? "var(--bone-recessed)" : leaked ? "var(--rubric-soft)" : "var(--bone)", stroke: leaked ? "var(--rubric)" : objStroke, dash: derivedDone || objDead })}
      ${tx(242, 98, "std::vector<int> data", { size: 10, fill: "var(--slate)" })}
      ${tx(242, 118, leaked ? "~Derived() skipped" : "ptr=0x5040 size=3", { size: 10.5, bold: true, fill: leaked ? "var(--rubric)" : "var(--ink)" })}
      ${ln(base, "M438 106 L496 106", leaked ? "rubric" : bufFreed ? "slate" : "ink", { dash: bufFreed })}
      ${rc(500, 80, 164, 52, { fill: leaked ? "var(--rubric-soft)" : bufFreed ? "var(--bone-recessed)" : "var(--bone-elevated)", stroke: leaked ? "var(--rubric)" : bufFreed ? "var(--slate)" : "var(--ink)", dash: bufFreed })}
      ${tx(512, 98, "0x5040 · 12 B heap", { size: 10, fill: "var(--slate)" })}
      ${tx(512, 118, leaked ? "LEAKED {1, 2, 3}" : bufFreed ? "freed" : "{1, 2, 3}", { size: 11.5, bold: true, fill: leaked ? "var(--rubric)" : "var(--ink)" })}
      ${tx(16, 172, i === 0 ? "dtors run: (none yet)" : v ? "dtors run: ~Derived() → ~vector → ~Base()" : "dtors run: ~Base() only", { bold: true, fill: i === 0 ? "var(--slate)" : v ? "var(--ok)" : "var(--rubric)" })}
    </svg>`;
  }

  function sliceSvg() {
    const r = state.byRef;
    return `<svg viewBox="0 0 680 176" role="img" aria-label="Circle object and the parameter s of draw">
      ${arrowDefs(base)}
      ${tx(16, 30, "Circle c · 16 B", { bold: true })}
      ${rc(16, 40, 120, 46, { fill: "var(--bone)" })}
      ${tx(26, 58, "vptr", { size: 10, fill: "var(--slate)" })}
      ${tx(26, 77, "→ Circle vtable", { size: 10.5, bold: true })}
      ${rc(136, 40, 120, 46, { fill: r ? "var(--bone)" : "var(--rubric-soft)", stroke: r ? "var(--ink)" : "var(--rubric)" })}
      ${tx(146, 58, "r", { size: 10, fill: "var(--slate)" })}
      ${tx(146, 77, r ? "2.0" : "2.0 (not copied)", { size: 10.5, bold: true, fill: r ? "var(--ink)" : "var(--rubric)" })}
      ${
        r
          ? `${rc(420, 40, 220, 46, { fill: "var(--ok-soft)", stroke: "var(--ok)" })}
             ${tx(432, 58, "const Shape& s", { size: 10, fill: "var(--slate)" })}
             ${tx(432, 77, "refers to c itself", { size: 10.5, bold: true })}
             ${ln(base, "M420 63 L262 63", "ok")}`
          : `${tx(420, 30, "Shape s · 8 B (by value)", { bold: true })}
             ${rc(420, 40, 160, 46, { fill: "var(--rubric-soft)", stroke: "var(--rubric)" })}
             ${tx(430, 58, "vptr", { size: 10, fill: "var(--slate)" })}
             ${tx(430, 77, "→ Shape vtable", { size: 10.5, bold: true, fill: "var(--rubric)" })}
             ${ln(base, "M256 63 L414 63", "rubric", { dash: true })}
             ${tx(335, 56, "copies Shape part", { anchor: "middle", size: 10, fill: "var(--rubric)" })}`
      }
      ${tx(16, 130, r ? "s.area() → Circle::area() → 12.566" : "s.area() → Shape::area() → 0.0", { bold: true, fill: r ? "var(--ok)" : "var(--rubric)" })}
      ${tx(16, 154, r ? "void draw(const Shape& s)" : "void draw(Shape s)", { size: 10.5, fill: "var(--slate)" })}
    </svg>`;
  }

  function render() {
    const isDtor = state.trap === "dtor";
    let note;
    let noteCls = "";
    if (isDtor) {
      const i = state.step;
      if (i === 0) note = `<code>Derived</code> lives at <code>0x5000</code>; its <code>data</code> owns 12 heap bytes at <code>0x5040</code>. <code>p</code> has declared type <code>Base*</code>.`;
      else if (i === 1) note = state.virt
        ? "<code>delete p</code> reads the vptr and dispatches to <code>~Derived()</code>, exactly like any other virtual call."
        : "<code>~Base()</code> is not virtual, so <code>delete p</code> dispatches statically on <code>Base*</code> and calls <code>~Base()</code> directly.";
      else note = state.virt
        ? "<code>~Derived()</code> destroyed <code>data</code>, which freed <code>0x5040</code>, then <code>~Base()</code> ran. Nothing leaks."
        : "<code>~Derived()</code> never ran, so the vector's 12-byte buffer leaks. The standard calls the whole <code>delete p</code> undefined behavior.";
      noteCls = i === 2 ? (state.virt ? "is-ok" : "is-bad") : "";
    } else {
      note = state.byRef
        ? "A reference copies nothing: <code>s</code> is <code>c</code>, so the call follows <code>c</code>'s vptr to <code>Circle::area()</code>."
        : "<code>s</code> is a Shape-sized box. Copying <code>c</code> into it keeps only the <code>Shape</code> subobject, drops <code>r</code>, and sets <code>s</code>'s vptr to <code>Shape</code>'s vtable.";
      noteCls = state.byRef ? "is-ok" : "is-bad";
    }

    const subbar = isDtor
      ? `${stepper(state.step, 3)}${toggle("virt", "virtual ~Base() = default;", state.virt)}`
      : toggle("byref", "Take const Shape& instead of Shape", state.byRef);

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.05B</span>`,
      "Two Inheritance Traps: Missing Virtual Destructor, Slicing",
      detent("trap", [["dtor", "Trap 1: delete via Base*"], ["slice", "Trap 2: pass by value"]], state.trap),
      subbar,
      `${codeStrip(isDtor ? `Step ${state.step + 1}` : "Call", isDtor ? DTOR_STEPS[state.step] : "Circle c; c.r = 2.0; draw(c);")}
       <div class="svg-stage">${isDtor ? dtorSvg() : sliceSvg()}</div>
       <div class="plate-note ${noteCls}">${note}</div>`,
      predictBar(
        state.pred,
        "<code>~Base()</code> is not virtual and <code>p = new Derived()</code>. Which destructors does <code>delete p</code> run?",
        [["both", "~Derived() then ~Base()"], ["base", "Only ~Base(): data leaks"], ["derived", "Only ~Derived()"]],
        "base",
        "Without <code>virtual</code>, <code>delete p</code> dispatches on the declared type <code>Base*</code>, so <code>~Derived()</code> is skipped and the vector's heap buffer leaks. The standard makes it undefined behavior."
      )
    );

    bindNav(root, state, 3, render);
    bind(root, "trap", (v) => { state.trap = v; state.step = 0; render(); });
    bind(root, "virt", (v) => { state.virt = v; render(); });
    bind(root, "byref", (v) => { state.byRef = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.trap = "dtor"; state.virt = false; state.step = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.06A — Template instantiation and the header-only rule
   ========================================================================= */
registerWidget("cpp-02-03-instantiate", (root) => {
  const state = { where: "cpp", calc: false, dbl: false, pred: null };
  const base = "cpp-02-03-instantiate";

  function symRow(x, y, tag, name) {
    const col = tag === "U" ? "var(--warn)" : tag === "W" ? "var(--ink)" : "var(--ok)";
    const fill = tag === "U" ? "var(--warn-soft)" : "var(--bone)";
    return rc(x + 10, y - 12, 18, 16, { fill, stroke: col }) +
      tx(x + 19, y, tag, { anchor: "middle", size: 10.5, bold: true, fill: col }) +
      tx(x + 36, y, name, { size: 10.5 });
  }

  function objBox(x, title, rows, off) {
    const body = rows.length
      ? rows.map((r, k) => symRow(x, 66 + k * 24, r[0], r[1])).join("")
      : tx(x + 10, 66, off ? "not in this build" : "(no Box<int>::get)", { size: 10.5, fill: "var(--slate)" });
    return rc(x, 20, 200, 96, { fill: off ? "var(--bone)" : "var(--bone-elevated)", stroke: off ? "var(--rule)" : "var(--ink)", dash: off }) +
      rc(x, 20, 200, 24, { fill: "var(--bone-recessed)", stroke: off ? "var(--rule)" : "var(--ink)", dash: off }) +
      tx(x + 10, 36, title, { size: 11, bold: true, fill: off ? "var(--slate)" : "var(--ink)" }) + body;
  }

  function render() {
    const hdr = state.where === "h";
    const tag = hdr ? "W" : "U";
    const mainRows = [[tag, "Box<int>::get() const"]];
    if (state.dbl) mainRows.push([tag, "Box<double>::get() const"]);
    const calcRows = state.calc ? [[tag, "Box<int>::get() const"]] : [];
    const ok = hdr;
    const linkText = ok
      ? state.calc ? "OK · keeps 1 of 2 weak Box<int>::get" : "OK · Box<int>::get() resolved"
      : state.dbl ? "undefined: Box<int>::get, Box<double>::get" : "undefined reference to Box<int>::get()";

    const svg = `<svg viewBox="0 0 680 196" role="img" aria-label="Symbol tables of three object files and the linker result">
      ${arrowDefs(base)}
      ${objBox(16, "ring.o", [], false)}
      ${objBox(240, "main.o", mainRows, false)}
      ${objBox(464, "calc.o", calcRows, !state.calc)}
      ${ln(base, "M116 116 L116 138", "ink")}
      ${ln(base, "M340 116 L340 138", ok ? "ok" : "rubric")}
      ${state.calc ? ln(base, "M564 116 L564 138", ok ? "ok" : "rubric") : ""}
      ${rc(16, 142, 648, 40, { fill: ok ? "var(--ok-soft)" : "var(--rubric-soft)", stroke: ok ? "var(--ok)" : "var(--rubric)" })}
      ${tx(28, 167, "ld", { bold: true, fill: "var(--slate)" })}
      ${tx(60, 167, linkText, { bold: true, fill: ok ? "var(--ok)" : "var(--rubric)" })}
    </svg>`;

    let note;
    if (!hdr) {
      note = "<code>ring.cpp</code> holds the blueprint but never uses <code>Box&lt;int&gt;</code>, so it stamps out nothing. <code>main.cpp</code> calls <code>b.get()</code> but sees only the declaration, so it emits an undefined (<code>U</code>) reference. Neither object file has the code.";
    } else {
      note = "Every file that includes <code>ring.h</code> sees the full body and stamps out the instantiations it uses, one per type. Each copy is a weak (<code>W</code>) symbol, and the linker keeps one.";
      if (state.dbl) note += " <code>Box&lt;double&gt;</code> is a separate type, so it gets its own function.";
    }

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.06A</span>`,
      "Instantiation at the Call Site",
      detent("where", [["cpp", "get() body in ring.cpp"], ["h", "get() body in ring.h"]], state.where),
      `${toggle("dbl", "main.cpp also uses Box<double>", state.dbl)}${toggle("calc", "calc.cpp also calls Box<int>::get()", state.calc)}`,
      `${codeStrip(hdr ? "ring.h" : "ring.cpp", "template <typename T> T Box<T>::get() const { return value; }")}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${ok ? "is-ok" : "is-bad"}">${note}</div>`,
      predictBar(
        state.pred,
        "<code>Box&lt;T&gt;::get()</code> is defined only in <code>ring.cpp</code>, and <code>main.cpp</code> calls <code>b.get()</code> on a <code>Box&lt;int&gt;</code>. What happens?",
        [["compile", "Compile error in main.cpp"], ["link", "Link error: undefined reference"], ["ok", "Links; ring.o has the code"]],
        "link",
        "<code>main.cpp</code> compiles against the declaration and leaves an undefined symbol. <code>ring.cpp</code> never instantiated <code>Box&lt;int&gt;</code>, so the linker finds no definition."
      )
    );

    bind(root, "where", (v) => { state.where = v; render(); });
    bind(root, "dbl", (v) => { state.dbl = v; render(); });
    bind(root, "calc", (v) => { state.calc = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.where = "cpp"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 01.06B — Lambda closure layout and the dangling [&] capture
   ========================================================================= */
const CAPTURES = {
  val: {
    label: "[threshold]",
    code: "auto above = [threshold](int x) { return x > threshold; };",
    decl: "int threshold",
    val: "10 (copied)",
    size: "4 bytes",
    copyable: "yes",
  },
  ref: {
    label: "[&threshold]",
    code: "auto above = [&threshold](int x) { return x > threshold; };",
    decl: "int& threshold",
    val: "→ 0x7fff0fd0",
    size: "8 bytes (typical)",
    copyable: "yes",
  },
  move: {
    label: "[p = std::move(ptr)]",
    code: "auto above = [p = std::move(ptr)](int x) { return x > *p; };",
    decl: "std::unique_ptr<int> p",
    val: "→ 0x5000",
    size: "8 bytes",
    copyable: "no (move-only)",
  },
};
const CLOSURE_STEPS = ["create the lambda inside setup()", "setup() returns; the callback is stored", "the callback runs later: cb(15)"];

registerWidget("cpp-02-03-closure", (root) => {
  const state = { cap: "val", fn: false, step: 0, pred: null };
  const base = "cpp-02-03-closure";

  function render() {
    const C = CAPTURES[state.cap];
    const i = state.step;
    const frameDead = i >= 1;
    const blocked = state.fn && state.cap === "move";
    const dangling = state.cap === "ref" && frameDead;
    const result = blocked
      ? "error: std::function needs copyable callable"
      : i < 2 ? "" : dangling ? "cb(15) reads dead 0x7fff0fd0: UB" : "cb(15) → 15 > 10 → true";

    const svg = `<svg viewBox="0 0 680 200" role="img" aria-label="setup stack frame, closure object, and heap int">
      ${arrowDefs(base)}
      ${rc(16, 30, 210, 92, { fill: frameDead ? "var(--bone-recessed)" : "var(--bone-elevated)", stroke: frameDead ? "var(--slate)" : "var(--ink)", dash: frameDead })}
      ${tx(28, 48, frameDead ? "setup() frame · popped" : "setup() frame", { size: 10.5, bold: true, fill: frameDead ? "var(--slate)" : "var(--ink)" })}
      ${rc(28, 60, 186, 50, { fill: dangling ? "var(--rubric-soft)" : "var(--bone)", stroke: dangling ? "var(--rubric)" : frameDead ? "var(--slate)" : "var(--ink)", dash: frameDead })}
      ${tx(38, 78, "0x7fff0fd0", { size: 10, fill: "var(--slate)" })}
      ${tx(38, 98, frameDead ? "dead stack slot" : "int threshold = 10", { size: 11, bold: true, fill: dangling ? "var(--rubric)" : frameDead ? "var(--slate)" : "var(--ink)" })}
      ${state.fn ? rc(256, 16, 236, 120, { fill: "var(--bone)", stroke: blocked ? "var(--rubric)" : "var(--slate)", dash: true }) : ""}
      ${state.fn ? tx(264, 30, "std::function<bool(int)> cb", { size: 10, fill: blocked ? "var(--rubric)" : "var(--slate)" }) : ""}
      ${rc(266, 38, 216, 84, { fill: "var(--bone-elevated)" })}
      ${tx(278, 56, "closure __lambda_1", { size: 10.5, bold: true })}
      ${rc(278, 64, 192, 48, { fill: "var(--bone)" })}
      ${tx(288, 82, C.decl, { size: 10, fill: "var(--slate)" })}
      ${tx(288, 101, C.val, { size: 11, bold: true, fill: dangling ? "var(--rubric)" : "var(--ink)" })}
      ${state.cap === "ref" ? ln(base, "M278 92 L220 92", dangling ? "rubric" : "ok", { dash: dangling }) : ""}
      ${state.cap === "move" ? rc(524, 64, 140, 48, { fill: "var(--ok-soft)", stroke: "var(--ok)" }) + tx(536, 82, "0x5000 · heap", { size: 10, fill: "var(--slate)" }) + tx(536, 101, "int 10", { size: 11, bold: true }) + ln(base, "M470 88 L520 88", "ok") : ""}
      ${result ? tx(16, 168, result, { bold: true, fill: blocked || dangling ? "var(--rubric)" : "var(--ok)" }) : ""}
    </svg>`;

    let note;
    let noteCls = "";
    if (blocked) {
      note = "<code>std::function</code> requires a copyable callable, and this closure holds a <code>unique_ptr</code>. Keep it as <code>auto</code>, pass it to a template, or use C++23 <code>std::move_only_function</code>.";
      noteCls = "is-bad";
    } else if (i === 0) {
      note = `The compiler lowers the lambda to an unnamed class. Each capture becomes a data member, and the body becomes <code>operator()</code>.`;
    } else if (i === 1) {
      note = state.cap === "ref"
        ? "<code>setup()</code> returned and its frame is gone, but the closure still stores the address <code>0x7fff0fd0</code>."
        : "<code>setup()</code> returned. The closure owns everything it needs, so the dead frame does not matter.";
      noteCls = state.cap === "ref" ? "is-warn" : "";
    } else {
      note = dangling
        ? "Running the callback dereferences a dead stack slot: use-after-free. Capture by value, or move an owner in with an init-capture, whenever a lambda runs asynchronously."
        : "The closure reads its own member, so the late call is safe.";
      noteCls = dangling ? "is-bad" : "is-ok";
    }
    if (state.fn && !blocked && i === 0) note += " Wrapping it in <code>std::function</code> erases the type behind an indirect call, which blocks inlining.";

    root.innerHTML = frame(
      `<span class="lab-code">Plate 01.06B</span>`,
      "What a Lambda Becomes: Closure Members",
      detent("cap", Object.entries(CAPTURES).map(([k, c]) => [k, c.label]), state.cap),
      `${stepper(i, 3)}${toggle("fn", "Store it in std::function<bool(int)>", state.fn)}`,
      `${codeStrip(`Step ${i + 1}`, i === 0 ? C.code : CLOSURE_STEPS[i])}
       <div class="svg-stage">${svg}</div>
       <div class="plate-note ${noteCls}">${note}</div>
       ${readout([
         ["sizeof(closure)", C.size, ""],
         ["Copyable", C.copyable, state.cap === "move" ? "is-warn" : ""],
         ["Safe after setup() returns", state.cap === "ref" ? "no" : "yes", state.cap === "ref" ? "is-bad" : "is-ok"],
       ])}`,
      predictBar(
        state.pred,
        "A <code>[&amp;threshold]</code> lambda is queued and runs after <code>setup()</code> returned. What does it read?",
        [["copy", "10, from a copy"], ["dead", "The dead slot 0x7fff0fd0: UB"], ["error", "Compile error"]],
        "dead",
        "A reference capture is an <code>int&amp;</code> member holding the caller's stack address. Once the frame is popped, reading it is use-after-free."
      )
    );

    bindNav(root, state, 3, render);
    bind(root, "cap", (v) => { state.cap = v; render(); });
    bind(root, "fn", (v) => { state.fn = v; render(); });
    bind(root, "pred", (v) => { state.pred = v; state.cap = "ref"; state.fn = false; state.step = 2; render(); });
  }

  render();
});

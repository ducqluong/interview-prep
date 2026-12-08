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

function stepper(step, count) {
  return `<div class="detent-group">
    <button type="button" data-nav="prev" ${step === 0 ? "disabled" : ""}>Prev</button>
    <button type="button" data-nav="next" ${step >= count - 1 ? "disabled" : ""}>Next</button>
    <button type="button" data-nav="reset">Reset</button>
  </div>`;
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

function bindNav(root, state, count, render) {
  root.querySelectorAll("[data-nav]").forEach((b) =>
    b.addEventListener("click", () => {
      const d = b.dataset.nav;
      if (d === "prev") state.step = Math.max(0, state.step - 1);
      else if (d === "next") state.step = Math.min(count - 1, state.step + 1);
      else state.step = 0;
      render();
    })
  );
}

function T(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${
    o.anchor ? ` text-anchor="${o.anchor}"` : ""
  }${o.weight ? ` font-weight="${o.weight}"` : ""} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}

function R(x, y, w, h, fill, stroke, extra = "") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1" ${extra}/>`;
}

/* Names-and-objects graph shared by Plates 10.01A and 10.01B --------------- */

const OBJ_X = [250, 480];
const OBJ_W = [170, 184];
const objY = (row) => 20 + row * 58;

function refcount(st, id) {
  return st.names.filter((n) => n.to === id).length + (st.edges || []).filter((e) => e.to === id).length;
}

function refGraph(st, marker) {
  const objs = st.objs;
  const byId = Object.fromEntries(objs.map((o) => [o.id, o]));
  let out = "";

  // Names
  st.names.forEach((n) => {
    const y = objY(n.row) + 7;
    out += R(16, y, 140, 30, "var(--bone-elevated)", "var(--ink)");
    out += T(26, y + 20, n.to ? n.n : `${n.n} = None`, { size: 11.5, weight: 600 });
    if (n.to) {
      const o = byId[n.to];
      out += `<path d="M156 ${y + 15} L${OBJ_X[o.col] - 3} ${objY(o.row) + 22}" fill="none" stroke="var(--ink-2)" stroke-width="1.2" marker-end="url(#${marker})"/>`;
    }
  });

  // Object-to-object references
  (st.edges || []).forEach((e) => {
    const a = byId[e.from];
    const b = byId[e.to];
    let d;
    let lx;
    let ly;
    if (a.col === b.col) {
      const x = OBJ_X[a.col] + (e.dx || 60);
      const down = a.row < b.row;
      const y1 = down ? objY(a.row) + 44 : objY(a.row);
      const y2 = down ? objY(b.row) - 3 : objY(b.row) + 47;
      d = `M${x} ${y1} L${x} ${y2}`;
      lx = x + 6;
      ly = (y1 + y2) / 2 + 4;
    } else {
      const x1 = OBJ_X[a.col] + OBJ_W[a.col];
      const y1 = objY(a.row) + (e.dy1 || 22);
      const y2 = objY(b.row) + (e.dy2 || 22);
      d = `M${x1} ${y1} L${OBJ_X[b.col] - 3} ${y2}`;
      lx = null;
    }
    out += `<path d="${d}" fill="none" stroke="var(--ink-2)" stroke-width="1.2" marker-end="url(#${marker})"/>`;
    if (e.label && lx !== null) out += T(lx, ly, e.label, { size: 9.5, fill: "var(--slate)" });
  });

  // Objects
  objs.forEach((o) => {
    const x = OBJ_X[o.col];
    const w = OBJ_W[o.col];
    const y = objY(o.row);
    const rc = refcount(st, o.id);
    let fill = "var(--bone-elevated)";
    let stroke = "var(--ink)";
    let dash = "";
    if (o.dead) {
      fill = "var(--bone-recessed)";
      stroke = "var(--slate)";
      dash = 'stroke-dasharray="4 3"';
    } else if (o.lost) {
      fill = "var(--warn-soft)";
      stroke = "var(--warn)";
    } else if (o.hot) {
      fill = "var(--rubric-soft)";
      stroke = "var(--rubric)";
    }
    out += R(x, y, w, 44, fill, stroke, dash);
    const head = o.dead ? `${o.type} · freed` : `${o.type} · refcount ${rc}`;
    out += T(x + 10, y + 16, head, { size: 10, fill: o.lost ? "var(--warn)" : "var(--slate)" });
    out += T(x + 10, y + 35, o.val, {
      size: 12,
      weight: 600,
      fill: o.dead ? "var(--slate)" : o.hot ? "var(--rubric)" : "var(--ink)",
    });
  });
  return out;
}

/* =========================================================================
   Plate 10.01A — Assignment, Mutation, and Rebinding as Pointer Moves
   ========================================================================= */
const ALIAS_SCENARIOS = {
  copy: {
    label: "b = a",
    steps: [
      {
        code: "a = [1, 2, 3]",
        names: [{ n: "a", to: "L", row: 0 }],
        objs: [{ id: "L", type: "list", val: "[1, 2, 3]", col: 1, row: 0 }],
        out: "—",
        note: "The list object lives on the heap. The name <code>a</code> holds only a pointer to it.",
      },
      {
        code: "b = a",
        names: [
          { n: "a", to: "L", row: 0 },
          { n: "b", to: "L", row: 1 },
        ],
        objs: [{ id: "L", type: "list", val: "[1, 2, 3]", col: 1, row: 0 }],
        out: "—",
        note: "Assignment copies the pointer, not the three integers. The refcount goes to 2.",
      },
      {
        code: "b.append(4)",
        names: [
          { n: "a", to: "L", row: 0 },
          { n: "b", to: "L", row: 1 },
        ],
        objs: [{ id: "L", type: "list", val: "[1, 2, 3, 4]", col: 1, row: 0, hot: true }],
        out: "—",
        note: "<code>append</code> mutates the one shared object through <code>b</code>.",
        cls: "is-warn",
      },
      {
        code: "print(a)",
        names: [
          { n: "a", to: "L", row: 0 },
          { n: "b", to: "L", row: 1 },
        ],
        objs: [{ id: "L", type: "list", val: "[1, 2, 3, 4]", col: 1, row: 0 }],
        out: "[1, 2, 3, 4]",
        note: "<code>a</code> reaches the same object, so the change shows. In C++, <code>std::vector&lt;int&gt; b = a;</code> would have copied the elements into a second buffer.",
        cls: "is-bad",
      },
    ],
  },
  iadd: {
    label: "+= vs. = +",
    steps: [
      {
        code: "x = [1]",
        names: [{ n: "x", to: "L1", row: 0 }],
        objs: [{ id: "L1", type: "list", val: "[1]", col: 1, row: 0 }],
        out: "—",
        note: "One list, one name.",
      },
      {
        code: "y = x",
        names: [
          { n: "x", to: "L1", row: 0 },
          { n: "y", to: "L1", row: 1 },
        ],
        objs: [{ id: "L1", type: "list", val: "[1]", col: 1, row: 0 }],
        out: "—",
        note: "<code>y</code> is a second pointer to the same list.",
      },
      {
        code: "x += [2]",
        names: [
          { n: "x", to: "L1", row: 0 },
          { n: "y", to: "L1", row: 1 },
        ],
        objs: [{ id: "L1", type: "list", val: "[1, 2]", col: 1, row: 0, hot: true }],
        out: "y == [1, 2]",
        note: "On a list, <code>+=</code> calls <code>__iadd__</code>, which extends the same object in place, so <code>y</code> sees <code>[1, 2]</code>. On an <code>int</code>, <code>x += 1</code> would build a new object instead.",
        cls: "is-warn",
      },
      {
        code: "x = x + [3]",
        names: [
          { n: "x", to: "L2", row: 0 },
          { n: "y", to: "L1", row: 1 },
        ],
        objs: [
          { id: "L1", type: "list", val: "[1, 2]", col: 1, row: 1 },
          { id: "L2", type: "list", val: "[1, 2, 3]", col: 1, row: 0, hot: true },
        ],
        out: "y == [1, 2]",
        note: "<code>+</code> builds a new list and rebinds <code>x</code> to it. <code>y</code> keeps the old object, whose refcount drops back to 1.",
        cls: "is-ok",
      },
    ],
  },
  dflt: {
    label: "acc=[]",
    steps: [
      {
        code: "def add(item, acc=[]): ...",
        names: [{ n: "add.__defaults__", to: "D", row: 0 }],
        objs: [{ id: "D", type: "list", val: "[]", col: 1, row: 0 }],
        out: "—",
        note: "The default list is built once, when <code>def</code> runs, and stored on the function object.",
      },
      {
        code: "r1 = add(1)",
        names: [
          { n: "add.__defaults__", to: "D", row: 0 },
          { n: "r1", to: "D", row: 1 },
        ],
        objs: [{ id: "D", type: "list", val: "[1]", col: 1, row: 0, hot: true }],
        out: "r1 == [1]",
        note: "The call appends to the stored default and returns it.",
        cls: "is-warn",
      },
      {
        code: "r2 = add(2)",
        names: [
          { n: "add.__defaults__", to: "D", row: 0 },
          { n: "r1", to: "D", row: 1 },
          { n: "r2", to: "D", row: 2 },
        ],
        objs: [{ id: "D", type: "list", val: "[1, 2]", col: 1, row: 0, hot: true }],
        out: "r1 == r2 == [1, 2]",
        note: "The second call gets the same list, so <code>r1</code> changes too. The fix is <code>acc=None</code> and <code>if acc is None: acc = []</code> in the body.",
        cls: "is-bad",
      },
    ],
  },
  grid: {
    label: "[[0] * 3] * 3",
    steps: [
      {
        code: "grid = [[0] * 3] * 3",
        names: [{ n: "grid", to: "G", row: 1 }],
        objs: [
          { id: "G", type: "outer list", val: "[•, •, •]", col: 0, row: 1 },
          { id: "R", type: "list", val: "[0, 0, 0]", col: 1, row: 1 },
        ],
        edges: [
          { from: "G", to: "R", dy1: 10, dy2: 14 },
          { from: "G", to: "R", dy1: 22, dy2: 22 },
          { from: "G", to: "R", dy1: 34, dy2: 30 },
        ],
        out: "—",
        note: "<code>* 3</code> on the outer list repeats the pointer it holds. One inner list, three references to it.",
      },
      {
        code: "grid[0][0] = 1",
        names: [{ n: "grid", to: "G", row: 1 }],
        objs: [
          { id: "G", type: "outer list", val: "[•, •, •]", col: 0, row: 1 },
          { id: "R", type: "list", val: "[1, 0, 0]", col: 1, row: 1, hot: true },
        ],
        edges: [
          { from: "G", to: "R", dy1: 10, dy2: 14 },
          { from: "G", to: "R", dy1: 22, dy2: 22 },
          { from: "G", to: "R", dy1: 34, dy2: 30 },
        ],
        out: "[[1, 0, 0], [1, 0, 0], [1, 0, 0]]",
        note: "Writing through row 0 changes the only inner list, so all three rows show the 1.",
        cls: "is-bad",
      },
    ],
  },
  comp: {
    label: "for _ in range(3)",
    steps: [
      {
        code: "grid = [[0] * 3 for _ in range(3)]",
        names: [{ n: "grid", to: "G", row: 1 }],
        objs: [
          { id: "G", type: "outer list", val: "[•, •, •]", col: 0, row: 1 },
          { id: "R0", type: "list", val: "[0, 0, 0]", col: 1, row: 0 },
          { id: "R1", type: "list", val: "[0, 0, 0]", col: 1, row: 1 },
          { id: "R2", type: "list", val: "[0, 0, 0]", col: 1, row: 2 },
        ],
        edges: [
          { from: "G", to: "R0", dy1: 10 },
          { from: "G", to: "R1", dy1: 22 },
          { from: "G", to: "R2", dy1: 34 },
        ],
        out: "—",
        note: "The comprehension runs <code>[0] * 3</code> three times, building three separate inner lists.",
      },
      {
        code: "grid[0][0] = 1",
        names: [{ n: "grid", to: "G", row: 1 }],
        objs: [
          { id: "G", type: "outer list", val: "[•, •, •]", col: 0, row: 1 },
          { id: "R0", type: "list", val: "[1, 0, 0]", col: 1, row: 0, hot: true },
          { id: "R1", type: "list", val: "[0, 0, 0]", col: 1, row: 1 },
          { id: "R2", type: "list", val: "[0, 0, 0]", col: 1, row: 2 },
        ],
        edges: [
          { from: "G", to: "R0", dy1: 10 },
          { from: "G", to: "R1", dy1: 22 },
          { from: "G", to: "R2", dy1: 34 },
        ],
        out: "[[1, 0, 0], [0, 0, 0], [0, 0, 0]]",
        note: "Only row 0 changes.",
        cls: "is-ok",
      },
    ],
  },
};

registerWidget("ai-00-01-alias", (root) => {
  const state = { scen: "copy", step: 0, predicted: null };

  function render() {
    const scen = ALIAS_SCENARIOS[state.scen];
    const s = scen.steps[state.step];
    const svg = `
      <svg viewBox="0 0 680 196" role="img" aria-label="Names on the left pointing to heap objects with reference counts">
        <defs>
          <marker id="ai-00-01-alias-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${T(16, 12, "NAMES", { size: 9.5, weight: 600, fill: "var(--slate)" })}
        ${T(250, 12, "HEAP OBJECTS", { size: 9.5, weight: 600, fill: "var(--slate)" })}
        ${refGraph(s, "ai-00-01-alias-arr")}
      </svg>`;

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Step ${state.step + 1}/${scen.steps.length}</span>
        <span>${esc(s.code)}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Result</div><div class="readout-v">${esc(s.out)}</div></div>
      </div>
      <div class="plate-note ${s.cls || ""}">${s.note}</div>`;

    const predict = predictBar(
      "<code>grid = [[0] * 3] * 3</code>, then <code>grid[0][0] = 1</code>. How many rows now start with 1?",
      [
        { k: "one", label: "Only row 0" },
        { k: "all", label: "All 3 rows" },
      ],
      state.predicted,
      "all",
      "Repeating the outer list repeats one pointer, so the three rows are one inner list."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.01A</span><h4 class="lab-title">Names, Objects, and Refcounts</h4>`,
      detent(
        Object.entries(ALIAS_SCENARIOS).map(([k, v]) => ({ k, label: v.label })),
        "scen",
        state.scen
      ),
      stepper(state.step, scen.steps.length),
      body,
      predict
    );

    root.querySelectorAll("[data-scen]").forEach((b) =>
      b.addEventListener("click", () => {
        state.scen = b.dataset.scen;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, scen.steps.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.scen = "grid";
        state.step = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 10.01B — Refcount Free vs. a Cycle That Needs the Collector
   ========================================================================= */
const RC_SCENARIOS = {
  linear: {
    label: "No cycle",
    steps: [
      {
        code: "a = [0] * 1_000_000",
        names: [{ n: "a", to: "L", row: 0 }],
        objs: [{ id: "L", type: "list", val: "[0] * 1_000_000", col: 0, row: 0 }],
        note: "One name points at the list: refcount 1.",
      },
      {
        code: "b = a",
        names: [
          { n: "a", to: "L", row: 0 },
          { n: "b", to: "L", row: 1 },
        ],
        objs: [{ id: "L", type: "list", val: "[0] * 1_000_000", col: 0, row: 0 }],
        note: "A second reference: refcount 2.",
      },
      {
        code: "del a",
        names: [{ n: "b", to: "L", row: 1 }],
        objs: [{ id: "L", type: "list", val: "[0] * 1_000_000", col: 0, row: 0 }],
        note: "<code>del</code> removes the name, not the object. Refcount 1, still alive.",
      },
      {
        code: "b = None",
        names: [{ n: "b", to: null, row: 1 }],
        objs: [{ id: "L", type: "list", val: "[0] * 1_000_000", col: 0, row: 0, dead: true }],
        note: "The count reaches 0 and CPython frees the list on this line, like the last <code>shared_ptr</code> going away.",
        cls: "is-ok",
      },
    ],
  },
  cycle: {
    label: "Cycle",
    steps: [
      {
        code: "x = Node()",
        names: [{ n: "x", to: "X", row: 0 }],
        objs: [{ id: "X", type: "Node", val: "Node()", col: 0, row: 0 }],
        edges: [],
        note: "One name, refcount 1.",
      },
      {
        code: "y = Node()",
        names: [
          { n: "x", to: "X", row: 0 },
          { n: "y", to: "Y", row: 2 },
        ],
        objs: [
          { id: "X", type: "Node", val: "Node()", col: 0, row: 0 },
          { id: "Y", type: "Node", val: "Node()", col: 0, row: 2 },
        ],
        edges: [],
        note: "Two separate objects, each with refcount 1.",
      },
      {
        code: "x.peer = y",
        names: [
          { n: "x", to: "X", row: 0 },
          { n: "y", to: "Y", row: 2 },
        ],
        objs: [
          { id: "X", type: "Node", val: "Node()", col: 0, row: 0 },
          { id: "Y", type: "Node", val: "Node()", col: 0, row: 2 },
        ],
        edges: [{ from: "X", to: "Y", dx: 50, label: "x.peer" }],
        note: "An attribute is a reference too: <code>Y</code> now has 2.",
      },
      {
        code: "y.peer = x",
        names: [
          { n: "x", to: "X", row: 0 },
          { n: "y", to: "Y", row: 2 },
        ],
        objs: [
          { id: "X", type: "Node", val: "Node()", col: 0, row: 0 },
          { id: "Y", type: "Node", val: "Node()", col: 0, row: 2 },
        ],
        edges: [
          { from: "X", to: "Y", dx: 50, label: "x.peer" },
          { from: "Y", to: "X", dx: 128, label: "y.peer" },
        ],
        note: "The cycle is closed: both objects have refcount 2.",
      },
      {
        code: "del x",
        names: [{ n: "y", to: "Y", row: 2 }],
        objs: [
          { id: "X", type: "Node", val: "Node()", col: 0, row: 0 },
          { id: "Y", type: "Node", val: "Node()", col: 0, row: 2 },
        ],
        edges: [
          { from: "X", to: "Y", dx: 50, label: "x.peer" },
          { from: "Y", to: "X", dx: 128, label: "y.peer" },
        ],
        note: "<code>X</code> drops to 1: <code>y.peer</code> still holds it.",
      },
      {
        code: "del y",
        names: [],
        objs: [
          { id: "X", type: "Node", val: "Node()", col: 0, row: 0, lost: true },
          { id: "Y", type: "Node", val: "Node()", col: 0, row: 2, lost: true },
        ],
        edges: [
          { from: "X", to: "Y", dx: 50, label: "x.peer" },
          { from: "Y", to: "X", dx: 128, label: "y.peer" },
        ],
        note: "No name reaches either object, yet each holds the other at refcount 1. Reference counting alone never frees them.",
        cls: "is-warn",
      },
      {
        code: "gc.collect()",
        names: [],
        objs: [
          { id: "X", type: "Node", val: "Node()", col: 0, row: 0, dead: true },
          { id: "Y", type: "Node", val: "Node()", col: 0, row: 2, dead: true },
        ],
        edges: [],
        note: "The cycle collector finds groups reachable only from each other and frees them. It runs from time to time on its own, so a cyclic object's <code>__del__</code> runs at an unpredictable moment. Release files and GPU buffers with <code>with</code> instead.",
        cls: "is-ok",
      },
    ],
  },
};

registerWidget("ai-00-01-refcount", (root) => {
  const state = { scen: "linear", step: 0, predicted: null };

  function render() {
    const scen = RC_SCENARIOS[state.scen];
    const s = scen.steps[state.step];
    const svg = `
      <svg viewBox="0 0 680 196" role="img" aria-label="Reference counts of heap objects as names and attributes change">
        <defs>
          <marker id="ai-00-01-refcount-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${T(16, 12, "NAMES", { size: 9.5, weight: 600, fill: "var(--slate)" })}
        ${T(250, 12, "HEAP OBJECTS", { size: 9.5, weight: 600, fill: "var(--slate)" })}
        ${refGraph(s, "ai-00-01-refcount-arr")}
      </svg>`;

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Step ${state.step + 1}/${scen.steps.length}</span>
        <span>${esc(s.code)}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls || ""}">${s.note}</div>`;

    const predict = predictBar(
      "<code>x.peer = y; y.peer = x</code>, then <code>del x; del y</code>. What are the two refcounts right after?",
      [
        { k: "zero", label: "0 and 0: freed now" },
        { k: "one", label: "1 and 1: still allocated" },
        { k: "two", label: "2 and 2" },
      ],
      state.predicted,
      "one",
      "Each object is referenced by the other's <code>peer</code> attribute, so neither count reaches 0 until the cycle collector runs."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.01B</span><h4 class="lab-title">Refcount Free vs. Cycle Collection</h4>`,
      detent(
        Object.entries(RC_SCENARIOS).map(([k, v]) => ({ k, label: v.label })),
        "scen",
        state.scen
      ),
      stepper(state.step, scen.steps.length),
      body,
      predict
    );

    root.querySelectorAll("[data-scen]").forEach((b) =>
      b.addEventListener("click", () => {
        state.scen = b.dataset.scen;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, scen.steps.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.scen = "cycle";
        state.step = 5;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 10.01C — A Generator Is a Paused Frame
   ========================================================================= */
const GEN_STEPS = [
  {
    code: "g = tokens([7, 9])",
    line: 1,
    status: "created, not started",
    t: "—",
    ret: "generator object",
    yielded: [],
    note: "Calling a generator function runs none of its body. It creates a paused frame and returns it as a generator object.",
  },
  {
    code: "next(g)",
    line: 3,
    status: "paused at yield",
    t: "7",
    ret: '"<7>"',
    yielded: ["<7>"],
    note: "Runs from the top to the first <code>yield</code>. The frame keeps <code>t = 7</code> and its place in the loop.",
  },
  {
    code: "next(g)",
    line: 3,
    status: "paused at yield",
    t: "9",
    ret: '"<9>"',
    yielded: ["<7>", "<9>"],
    note: "Resumes after the <code>yield</code>, takes the next loop item, and pauses at the <code>yield</code> again.",
  },
  {
    code: "next(g)",
    line: 0,
    status: "finished",
    t: "—",
    ret: "raises StopIteration",
    yielded: ["<7>", "<9>"],
    note: "The loop ends and the function returns, so <code>next()</code> raises <code>StopIteration</code>. A <code>for</code> loop catches it as its signal to stop.",
    cls: "is-warn",
  },
];

registerWidget("ai-00-01-generator", (root) => {
  const state = { step: 0, predicted: null };

  function render() {
    const s = GEN_STEPS[state.step];
    const lines = [
      { x: 40, y: 48, s: "def tokens(ids):" },
      { x: 69, y: 74, s: "for t in ids:" },
      { x: 98, y: 100, s: 'yield f"<{t}>"' },
    ];
    const finished = s.line === 0;
    const svg = `
      <svg viewBox="0 0 680 186" role="img" aria-label="Generator source with the paused line marked and its frame state">
        ${R(14, 22, 340, 96, "var(--bone-elevated)", "var(--rule-strong)")}
        ${lines
          .map((l, i) =>
            T(l.x, l.y, l.s, {
              size: 12,
              weight: s.line === i + 1 ? 600 : 400,
              fill: s.line === i + 1 ? "var(--rubric)" : "var(--ink)",
            })
          )
          .join("")}
        ${s.line ? T(22, lines[s.line - 1].y, "▶", { size: 11, fill: "var(--rubric)" }) : ""}
        ${T(14, 146, "caller:", { size: 10, fill: "var(--slate)" })}
        ${T(70, 146, s.code, { size: 12, weight: 600 })}

        ${R(386, 22, 278, 96, finished ? "var(--bone-recessed)" : "var(--bone-elevated)", finished ? "var(--slate)" : "var(--ink)", finished ? 'stroke-dasharray="4 3"' : "")}
        ${T(398, 40, "GENERATOR FRAME", { size: 9.5, weight: 600, fill: "var(--slate)" })}
        ${T(398, 62, `state: ${s.status}`, { size: 11, fill: finished ? "var(--slate)" : "var(--ink)" })}
        ${T(398, 82, "ids = [7, 9]", { size: 11, fill: finished ? "var(--slate)" : "var(--ink)" })}
        ${T(398, 102, `t = ${s.t}`, { size: 11, fill: finished ? "var(--slate)" : "var(--ink)" })}

        ${R(386, 128, 278, 30, "var(--bone)", "var(--rule-strong)")}
        ${T(398, 148, `returns: ${s.ret}`, { size: 11, weight: 600, fill: finished ? "var(--rubric)" : "var(--ink)" })}
        ${T(386, 178, `yielded so far: ${s.yielded.length ? s.yielded.join(", ") : "nothing"}`, { size: 10, fill: "var(--slate)" })}
      </svg>`;

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Call ${state.step + 1}/${GEN_STEPS.length}</span>
        <span>${esc(s.code)}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls || ""}">${s.note}</div>`;

    const predict = predictBar(
      "How much of the body of <code>tokens</code> runs on <code>g = tokens([7, 9])</code>?",
      [
        { k: "none", label: "None of it" },
        { k: "first", label: "Up to the first yield" },
        { k: "all", label: "All of it" },
      ],
      state.predicted,
      "none",
      "A function containing <code>yield</code> returns a paused generator; the body starts only on the first <code>next()</code>."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.01C</span><h4 class="lab-title">Generator Frame Across next() Calls</h4>`,
      stepper(state.step, GEN_STEPS.length),
      "",
      body,
      predict
    );

    bindNav(root, state, GEN_STEPS.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 0;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 10.02A — Who Holds the GIL: Four Threads on a Timeline
   ========================================================================= */
// Segments per thread: [start ms, end ms, kind]; kind: hold | wait | free
const GIL_WORKLOADS = {
  pure: {
    label: "Pure-Python loop",
    free: "",
    threads: [
      [[0, 5, "hold"], [5, 20, "wait"], [20, 25, "hold"]],
      [[0, 5, "wait"], [5, 10, "hold"], [10, 25, "wait"], [25, 30, "hold"]],
      [[0, 10, "wait"], [10, 15, "hold"], [15, 30, "wait"], [30, 35, "hold"]],
      [[0, 15, "wait"], [15, 20, "hold"], [20, 35, "wait"], [35, 40, "hold"]],
    ],
    serial: 40,
    note: "Each thread needs 10 ms of bytecode. Only the GIL holder runs, and the interpreter forces a handoff every 5 ms, so the four threads take turns: 40 ms, the same as running them back to back.",
    cls: "is-bad",
  },
  io: {
    label: "Blocking socket I/O",
    free: "recv() wait",
    threads: [
      [[0, 1, "hold"], [1, 11, "free"], [11, 12, "hold"]],
      [[0, 1, "wait"], [1, 2, "hold"], [2, 12, "free"], [12, 13, "hold"]],
      [[0, 2, "wait"], [2, 3, "hold"], [3, 13, "free"], [13, 14, "hold"]],
      [[0, 3, "wait"], [3, 4, "hold"], [4, 14, "free"], [14, 15, "hold"]],
    ],
    serial: 48,
    note: "Each thread runs 1 ms of bytecode, waits 10 ms on a socket, then runs 1 ms more. The C code drops the GIL before the system call, so the four waits overlap.",
    cls: "is-ok",
  },
  native: {
    label: "CPU torch.matmul",
    free: "C++ kernel",
    threads: [
      [[0, 1, "hold"], [1, 11, "free"], [11, 12, "hold"]],
      [[0, 1, "wait"], [1, 2, "hold"], [2, 12, "free"], [12, 13, "hold"]],
      [[0, 2, "wait"], [2, 3, "hold"], [3, 13, "free"], [13, 14, "hold"]],
      [[0, 3, "wait"], [3, 4, "hold"], [4, 14, "free"], [14, 15, "hold"]],
    ],
    serial: 48,
    note: "PyTorch releases the GIL around large native operations, so the 10 ms C++ kernels run on separate cores at once. Only the short Python dispatch before and after each call is serialized.",
    cls: "is-ok",
  },
};

registerWidget("ai-00-02-gil", (root) => {
  const state = { work: "pure", predicted: null };

  function render() {
    const w = GIL_WORKLOADS[state.work];
    const X = (t) => 96 + t * 12.4;
    const rowY = (i) => 26 + i * 34;
    const wall = Math.max(...w.threads.map((segs) => segs[segs.length - 1][1]));

    let segs = "";
    w.threads.forEach((list, i) => {
      const y = rowY(i);
      segs += T(16, y + 15, `thread ${i + 1}`, { size: 11, fill: "var(--ink-2)" });
      list.forEach(([a, b, kind]) => {
        const x = X(a);
        const wd = X(b) - X(a);
        if (kind === "hold") {
          segs += R(x, y, wd, 22, "var(--ink)", "var(--ink)");
        } else if (kind === "wait") {
          segs += R(x, y, wd, 22, "var(--bone-recessed)", "var(--rule)", 'stroke-dasharray="3 3"');
        } else {
          segs += R(x, y, wd, 22, "var(--ok-soft)", "var(--ok)");
          segs += T(x + wd / 2, y + 15, w.free, { size: 10, anchor: "middle", fill: "var(--ok)" });
        }
      });
    });

    // GIL owner row
    const owners = [];
    w.threads.forEach((list, i) => list.forEach(([a, b, k]) => k === "hold" && owners.push([a, b, i])));
    const gy = rowY(4) + 6;
    let gil = T(16, gy + 15, "GIL owner", { size: 11, weight: 600 });
    gil += R(X(0), gy, X(45) - X(0), 22, "var(--bone)", "var(--rule)");
    owners.forEach(([a, b, i]) => {
      gil += R(X(a), gy, X(b) - X(a), 22, "var(--rubric-soft)", "var(--rubric)");
      if (X(b) - X(a) >= 20) gil += T((X(a) + X(b)) / 2, gy + 15, `T${i + 1}`, { size: 10, anchor: "middle", weight: 600, fill: "var(--rubric)" });
    });

    let axis = `<line x1="${X(0)}" y1="196" x2="${X(45)}" y2="196" stroke="var(--rule-strong)" stroke-width="1"/>`;
    for (let t = 0; t <= 45; t += 5) {
      axis += `<line x1="${X(t)}" y1="196" x2="${X(t)}" y2="200" stroke="var(--rule-strong)" stroke-width="1"/>`;
      axis += T(X(t), 212, t === 45 ? "45 ms" : String(t), { size: 9.5, anchor: "middle", fill: "var(--slate)" });
    }
    axis += `<line x1="${X(wall)}" y1="20" x2="${X(wall)}" y2="196" stroke="var(--rubric)" stroke-width="1.2" stroke-dasharray="4 3"/>`;

    const legend = `
      ${R(96, 228, 14, 10, "var(--ink)", "var(--ink)")}${T(116, 237, "runs bytecode (holds GIL)", { size: 10, fill: "var(--ink-2)" })}
      ${R(310, 228, 14, 10, "var(--bone-recessed)", "var(--rule)", 'stroke-dasharray="3 3"')}${T(330, 237, "waits for GIL", { size: 10, fill: "var(--ink-2)" })}
      ${R(442, 228, 14, 10, "var(--ok-soft)", "var(--ok)")}${T(462, 237, "runs without GIL", { size: 10, fill: "var(--ink-2)" })}`;

    const svg = `
      <svg viewBox="0 0 680 246" role="img" aria-label="Four threads on a timeline with the GIL owner row">
        ${segs}${gil}${axis}${legend}
      </svg>`;

    const speed = w.serial / wall;
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">4 threads, wall time</div><div class="readout-v">${wall} ms</div></div>
        <div class="readout-cell"><div class="readout-k">4 calls in a row</div><div class="readout-v">${w.serial} ms</div></div>
        <div class="readout-cell"><div class="readout-k">Speedup</div><div class="readout-v ${speed > 1.5 ? "is-ok" : "is-bad"}">${speed.toFixed(1)}×</div></div>
      </div>
      <div class="plate-note ${w.cls}">${w.note}</div>`;

    const predict = predictBar(
      "Four threads each run the pure-Python <code>count(50_000_000)</code> on an 8-core machine. Wall time compared with four calls in a row?",
      [
        { k: "quarter", label: "About 1/4" },
        { k: "same", label: "About the same" },
        { k: "eighth", label: "About 1/8" },
      ],
      state.predicted,
      "same",
      "One thread at a time can hold the GIL to run bytecode, so the cores beyond the first sit idle."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.02A</span><h4 class="lab-title">GIL Ownership Across Four Threads</h4>`,
      detent(
        Object.entries(GIL_WORKLOADS).map(([k, v]) => ({ k, label: v.label })),
        "work",
        state.work
      ),
      "",
      body,
      predict
    );

    root.querySelectorAll("[data-work]").forEach((b) =>
      b.addEventListener("click", () => {
        state.work = b.dataset.work;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.work = "pure";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 10.02B — asyncio Event Loop: await vs. a Blocking Call
   ========================================================================= */
// Segments: lane (A | B | loop), kind (run | await | block), t0, t1, label, step at which it appears
const LOOP_MODES = {
  await: {
    steps: [
      { t: 0, code: "A runs until its await", out: "A start" },
      { t: 0, code: "B runs until its await", out: "B start" },
      { t: 1, code: "B resumes: its sleep is done", out: "B done" },
      { t: 2, code: "A resumes", out: "A done" },
    ],
    segs: [
      ["A", "run", 0, 0, "", 0],
      ["A", "await", 0, 2, "await asyncio.sleep(2)", 0],
      ["B", "run", 0, 0, "", 1],
      ["B", "await", 0, 1, "await sleep(1)", 1],
      ["B", "run", 1, 1, "", 2],
      ["A", "run", 2, 2, "", 3],
    ],
    total: 2,
  },
  block: {
    steps: [
      { t: 0, code: "A runs, then calls time.sleep(2)", out: "A start" },
      { t: 2, code: "time.sleep returns; A finishes", out: "A done" },
      { t: 2, code: "B finally runs until its await", out: "B start" },
      { t: 3, code: "B resumes", out: "B done" },
    ],
    segs: [
      ["A", "run", 0, 0, "", 0],
      ["A", "block", 0, 2, "time.sleep(2)", 0],
      ["loop", "block", 0, 2, "loop frozen", 0],
      ["A", "run", 2, 2, "", 1],
      ["B", "run", 2, 2, "", 2],
      ["B", "await", 2, 3, "await sleep(1)", 2],
      ["B", "run", 3, 3, "", 3],
    ],
    total: 3,
  },
};

registerWidget("ai-00-02-eventloop", (root) => {
  const state = { blocking: false, step: 0, predicted: null };

  function render() {
    const m = LOOP_MODES[state.blocking ? "block" : "await"];
    const s = m.steps[state.step];
    const X = (t) => 120 + t * 170;
    const lanes = { A: 30, B: 74, loop: 118 };
    let g = "";
    g += T(16, lanes.A + 15, 'handle("A", 2)', { size: 10.5 });
    g += T(16, lanes.B + 15, 'handle("B", 1)', { size: 10.5 });
    g += T(16, lanes.loop + 15, "loop thread", { size: 10.5, weight: 600 });
    Object.values(lanes).forEach((y) => {
      g += `<line x1="${X(0)}" y1="${y + 11}" x2="${X(3)}" y2="${y + 11}" stroke="var(--rule)" stroke-width="1"/>`;
    });
    m.segs
      .filter((sg) => sg[5] <= state.step)
      .forEach(([lane, kind, t0, t1, label]) => {
        const y = lanes[lane];
        if (kind === "run") {
          g += R(X(t0) - 4, y, 8, 22, "var(--ink)", "var(--ink)");
        } else if (kind === "await") {
          g += R(X(t0) + 5, y + 2, X(t1) - X(t0) - 10, 18, "var(--ok-soft)", "var(--ok)", 'stroke-dasharray="4 3"');
          g += T((X(t0) + X(t1)) / 2, y + 15, label, { size: 10, anchor: "middle", fill: "var(--ok)" });
        } else {
          g += R(X(t0) + 5, y + 2, X(t1) - X(t0) - 10, 18, "var(--rubric-soft)", "var(--rubric)");
          g += T((X(t0) + X(t1)) / 2, y + 15, label, { size: 10, anchor: "middle", fill: "var(--rubric)" });
        }
      });
    let axis = `<line x1="${X(0)}" y1="158" x2="${X(3)}" y2="158" stroke="var(--rule-strong)" stroke-width="1"/>`;
    for (let t = 0; t <= 3; t++) {
      axis += `<line x1="${X(t)}" y1="158" x2="${X(t)}" y2="162" stroke="var(--rule-strong)" stroke-width="1"/>`;
      axis += T(X(t), 176, `${t} s`, { size: 10, anchor: "middle", fill: "var(--slate)" });
    }
    const cursor = `<line x1="${X(s.t)}" y1="22" x2="${X(s.t)}" y2="158" stroke="var(--rubric)" stroke-width="1.2" stroke-dasharray="3 3"/>`;

    const svg = `
      <svg viewBox="0 0 680 186" role="img" aria-label="Two coroutines and the single event-loop thread on a time axis">
        ${g}${axis}${cursor}
      </svg>`;

    const printed = m.steps.slice(0, state.step + 1).map((st) => st.out);
    const done = state.step === m.steps.length - 1;
    let note;
    if (!state.blocking) {
      note = done
        ? "Both coroutines shared one thread and finished in 2 s, not 3 s. Each gave up control only at its <code>await</code>."
        : "At an <code>await</code> the coroutine pauses and hands control back to the loop, which runs whichever coroutine is ready.";
    } else {
      note = done
        ? "Total 3 s. <code>time.sleep</code> never awaits, so it froze every coroutine on the loop. Use <code>await asyncio.sleep(2)</code>, or <code>await asyncio.to_thread(fn)</code> for blocking work you can't rewrite."
        : "<code>time.sleep(2)</code> blocks the only thread without an <code>await</code>, so the loop can't start <code>B</code> until it returns.";
    }

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">t = ${s.t} s</span>
        <span>${esc(s.code)}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        <div class="readout-cell"><div class="readout-k">Printed so far</div><div class="readout-v">${esc(printed.join(" · "))}</div></div>
        <div class="readout-cell"><div class="readout-k">Total run time</div><div class="readout-v ${state.blocking ? "is-bad" : "is-ok"}">${done ? `${m.total} s` : "—"}</div></div>
      </div>
      <div class="plate-note ${state.blocking ? "is-bad" : done ? "is-ok" : ""}">${note}</div>`;

    const predict = predictBar(
      "Inside <code>handle(\"A\", 2)</code>, replace <code>await asyncio.sleep(delay)</code> with <code>time.sleep(delay)</code>. When does <code>B done</code> print?",
      [
        { k: "1", label: "At 1 s" },
        { k: "2", label: "At 2 s" },
        { k: "3", label: "At 3 s" },
      ],
      state.predicted,
      "3",
      "<code>A</code> holds the only thread for 2 s, so <code>B</code> starts at 2 s and its 1 s await ends at 3 s."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.02B</span><h4 class="lab-title">One Event Loop, Two Coroutines</h4>`,
      stepper(state.step, m.steps.length),
      `<label class="lab-toggle"><input type="checkbox" data-opt="blocking" ${state.blocking ? "checked" : ""}>A calls time.sleep(2) instead of awaiting</label>`,
      body,
      predict
    );

    bindNav(root, state, m.steps.length, render);
    root.querySelector("[data-opt='blocking']")?.addEventListener("change", (e) => {
      state.blocking = e.target.checked;
      state.step = 0;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.blocking = true;
        state.step = LOOP_MODES.block.steps.length - 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 10.02C — PyTorch Returns Before the GPU Finishes
   ========================================================================= */
const SYNC_BASE = [
  { code: "t0 = time.perf_counter()", cpu: 0, k: 0 },
  { code: "y = a @ b          # queued; the GPU needs 2 ms", cpu: 0.01, k: 1 },
  { code: "z = y @ b          # queued; 2 ms more", cpu: 0.02, k: 2 },
];

registerWidget("ai-00-02-cudasync", (root) => {
  const state = { sync: false, step: 0, predicted: null };

  function steps() {
    const list = SYNC_BASE.slice();
    if (state.sync) list.push({ code: "torch.cuda.synchronize()", cpu: 4.01, k: 2, waiting: true });
    list.push({ code: "dt = time.perf_counter() - t0", cpu: state.sync ? 4.01 : 0.02, k: 2, read: true });
    return list;
  }

  function render() {
    const list = steps();
    const s = list[state.step];
    const X = (ms) => 110 + ms * 125;
    const cpuY = 34;
    const gpuY = 88;

    let g = "";
    g += T(16, cpuY + 16, "CPU (Python)", { size: 10.5, weight: 600 });
    g += T(16, gpuY + 16, "GPU stream", { size: 10.5, weight: 600 });
    g += `<line x1="${X(0)}" y1="${cpuY + 12}" x2="${X(4.4)}" y2="${cpuY + 12}" stroke="var(--rule)" stroke-width="1"/>`;
    g += `<line x1="${X(0)}" y1="${gpuY + 12}" x2="${X(4.4)}" y2="${gpuY + 12}" stroke="var(--rule)" stroke-width="1"/>`;

    // CPU: the two launches take ~20 µs together
    const launched = Math.min(s.k, 2);
    if (launched > 0) {
      g += R(X(0), cpuY + 1, 5, 22, "var(--ink)", "var(--ink)");
      g += T(X(0) + 12, cpuY - 4, launched === 1 ? "a @ b queued at ~10 µs" : "both calls queued by ~20 µs", { size: 10, fill: "var(--ink-2)" });
    }
    if (state.sync && state.step >= 3) {
      g += R(X(0.02) + 5, cpuY + 1, X(4.01) - X(0.02) - 5, 22, "var(--warn-soft)", "var(--warn)");
      g += T((X(0.02) + X(4.01)) / 2, cpuY + 16, "waits in synchronize()", { size: 10, anchor: "middle", fill: "var(--warn)" });
    }

    // GPU kernels
    if (s.k >= 1) {
      g += R(X(0.01), gpuY, X(2.01) - X(0.01), 24, "var(--ok-soft)", "var(--ok)");
      g += T((X(0.01) + X(2.01)) / 2, gpuY + 16, "kernel 1: a @ b", { size: 10.5, anchor: "middle", fill: "var(--ok)" });
    }
    if (s.k >= 2) {
      g += R(X(2.01), gpuY, X(4.01) - X(2.01), 24, "var(--ok-soft)", "var(--ok)");
      g += T((X(2.01) + X(4.01)) / 2, gpuY + 16, "kernel 2: y @ b", { size: 10.5, anchor: "middle", fill: "var(--ok)" });
    }

    // dt bracket
    if (s.read) {
      const x2 = Math.max(X(s.cpu), X(0) + 4);
      g += `<path d="M${X(0)} 126 L${X(0)} 134 L${x2} 134 L${x2} 126" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>`;
      g += state.sync
        ? T((X(0) + x2) / 2, 147, "dt ≈ 4.0 ms", { size: 11, weight: 600, anchor: "middle", fill: "var(--rubric)" })
        : T(x2 + 8, 138, "dt ≈ 20 µs", { size: 11, weight: 600, fill: "var(--rubric)" });
    }

    // Axis + CPU cursor
    let axis = `<line x1="${X(0)}" y1="152" x2="${X(4.4)}" y2="152" stroke="var(--rule-strong)" stroke-width="1"/>`;
    for (let t = 0; t <= 4; t++) {
      axis += `<line x1="${X(t)}" y1="152" x2="${X(t)}" y2="156" stroke="var(--rule-strong)" stroke-width="1"/>`;
      axis += T(X(t), 170, `${t} ms`, { size: 10, anchor: "middle", fill: "var(--slate)" });
    }
    const cursor = `<line x1="${X(s.cpu)}" y1="24" x2="${X(s.cpu)}" y2="152" stroke="var(--rubric)" stroke-width="1" stroke-dasharray="3 3"/>`;

    const svg = `
      <svg viewBox="0 0 680 180" role="img" aria-label="CPU timeline versus GPU stream timeline for two queued matmuls">
        ${g}${axis}${cursor}
      </svg>`;

    let note;
    let cls = "";
    if (state.step === 0) note = "The clock starts. Nothing is queued yet.";
    else if (s.k === 1 && !s.waiting && !s.read && state.step === 1)
      note = "The call returns after ~10 µs of Python and dispatcher work. The kernel was only queued on the stream.";
    else if (state.step === 2) note = "The second kernel waits behind the first in stream order. The CPU is already free again at ~20 µs.";
    else if (s.waiting) {
      note = "<code>synchronize()</code> blocks the CPU until every queued kernel finishes, at ~4 ms.";
      cls = "is-warn";
    } else if (s.read && !state.sync) {
      note = "<code>dt</code> measures the CPU queueing time: ~20 µs for 4 ms of GPU work. Call <code>torch.cuda.synchronize()</code> before reading the clock.";
      cls = "is-bad";
    } else {
      note = "Now <code>dt</code> covers the GPU work. <code>.item()</code>, <code>.cpu()</code>, <code>.tolist()</code>, and a Python <code>if</code> on a GPU value force the same wait without saying so.";
      cls = "is-ok";
    }

    const body = `
      <div class="active-code-strip">
        <span class="step-badge">Step ${state.step + 1}/${list.length}</span>
        <span>${esc(s.code)}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${note}</div>`;

    const predict = predictBar(
      "Without <code>synchronize()</code>, what does <code>dt</code> report for the two 2 ms matmuls?",
      [
        { k: "20us", label: "~20 µs" },
        { k: "2ms", label: "~2 ms" },
        { k: "4ms", label: "~4 ms" },
      ],
      state.predicted,
      "20us",
      "Each call returns once its kernel is queued, so the clock stops while the GPU is still running kernel 1."
    );

    root.innerHTML = shell(
      `<span class="lab-code">Plate 10.02C</span><h4 class="lab-title">Queued Kernels and a Wrong Timer</h4>`,
      stepper(state.step, list.length),
      `<label class="lab-toggle"><input type="checkbox" data-opt="sync" ${state.sync ? "checked" : ""}>Call torch.cuda.synchronize() before reading the clock</label>`,
      body,
      predict
    );

    bindNav(root, state, list.length, render);
    root.querySelector("[data-opt='sync']")?.addEventListener("change", (e) => {
      state.sync = e.target.checked;
      state.step = Math.min(state.step, steps().length - 1);
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.sync = false;
        state.step = SYNC_BASE.length;
        render();
      })
    );
  }

  render();
});

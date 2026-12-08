import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for this module */
function detent(attr, items, current, cls = "is-active") {
  return `<div class="detent-group">${items
    .map(
      ([val, label, disabled]) =>
        `<button type="button" data-${attr}="${esc(val)}" class="${String(current) === String(val) ? cls : ""}"${
          disabled ? " disabled" : ""
        }>${esc(label)}</button>`
    )
    .join("")}</div>`;
}

function predictBar(prompt, options, picked, correct, verdict) {
  return `
    <div class="predict-bar">
      <div class="predict-row">
        <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
        <div class="detent-group">
          ${options
            .map(
              ([val, label]) =>
                `<button type="button" data-pred="${esc(val)}" class="${
                  picked === val ? (val === correct ? "is-active" : "is-rubric") : ""
                }">${esc(label)}</button>`
            )
            .join("")}
        </div>
      </div>
      ${
        picked
          ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${
              picked === correct ? "Correct — " : "Not quite — "
            }</strong>${verdict}</div>`
          : ""
      }
    </div>`;
}

const T = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${
    o.bold ? ' font-weight="600"' : ""
  } fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;

const R = (x, y, w, h, o = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${
    o.sw || 1
  }"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>`;

function navBar(n, max) {
  return detent(
    "nav",
    [
      ["prev", "Prev", n === 0],
      ["next", "Next", n === max],
      ["reset", "Reset"],
    ],
    ""
  );
}

function bindNav(root, state, key, max, render) {
  root.querySelectorAll("[data-nav]").forEach((b) =>
    b.addEventListener("click", () => {
      const a = b.dataset.nav;
      if (a === "prev") state[key] = Math.max(0, state[key] - 1);
      else if (a === "next") state[key] = Math.min(max(), state[key] + 1);
      else state[key] = 0;
      render();
    })
  );
}

/* Row-reveal table: one row per step, cells filled as steps run */
function traceTable(cols, rows, shown, opts = {}) {
  const x0 = 16;
  const rowH = opts.rowH || 34;
  let x = x0 + 44;
  const xs = cols.map((c) => {
    const at = x;
    x += c.w;
    return at;
  });
  const head = cols.map((c, i) => T(xs[i] + 8, 22, c.title, { size: 10, bold: true, fill: "var(--slate)" })).join("");
  const body = rows
    .map((r, k) => {
      const y = 32 + k * rowH;
      const on = k === shown - 1;
      const vis = k < shown;
      return `${T(x0, y + 21, `${k + 1}`, { size: 10.5, bold: on, fill: on ? "var(--rubric)" : "var(--slate)" })}
        ${cols
          .map((c, i) => {
            const txt = vis ? r.cells[i] || "" : "";
            const bad = vis && r.bad && r.bad.includes(i);
            const good = vis && r.good && r.good.includes(i);
            return `${R(xs[i], y, c.w - 4, rowH - 4, {
              fill: !vis ? "var(--bone)" : bad ? "var(--rubric-soft)" : good ? "var(--ok-soft)" : on ? "var(--bone-elevated)" : "var(--bone-recessed)",
              stroke: on ? "var(--rubric)" : "var(--rule-strong)",
              sw: on ? 1.5 : 1,
            })}${txt ? T(xs[i] + 7, y + 19, txt, { size: 9.5, bold: bad || good, fill: bad ? "var(--rubric)" : "var(--ink)" }) : ""}`;
          })
          .join("")}`;
    })
    .join("");
  return { svg: head + body, width: x + 8, height: 32 + rows.length * rowH + 6 };
}

const MK = (id, color) =>
  `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="${color}" stroke-width="1.5"/></marker>`;

/* =========================================================================
   Plate 04.09A — The flag that lied: publishing data through ready
   ========================================================================= */
const PUB_MODES = {
  plain: {
    label: "plain bool",
    code: "data = 42; ready = true;  |  while (!ready) {}",
    rows: [
      { cells: ["", "data = 0 · ready = false", "loads ready once into a reg"] },
      { cells: ["data = 42; ready = true", "data = 42 · ready = true", ""] },
      { cells: ["", "data = 42 · ready = true", "loops on the register: false"] },
      { cells: ["", "", "spins forever"], bad: [2] },
    ],
    end: ["<code>ready</code> is a plain <code>bool</code> the loop never changes, so the compiler may load it once and loop on the register forever. A plain shared flag is also a data race.", "is-bad"],
  },
  relaxed: {
    label: "atomic, relaxed",
    code: "ready.store(true, relaxed)  |  ready.load(relaxed)",
    rows: [
      { cells: ["data = 42 (still buffered)", "data = 0 · ready = false", ""] },
      { cells: ["ready.store(true, relaxed)", "ready = true visible first", ""], bad: [1] },
      { cells: ["", "data = 0 · ready = true", "ready.load(relaxed): true"] },
      { cells: ["", "", "reads data: 0"], bad: [2] },
    ],
    end: ["The flag is atomic, so the loop reloads it, but <code>relaxed</code> orders nothing else. The flag's store became visible before the payload's, and the consumer printed 0.", "is-bad"],
  },
  relacq: {
    label: "release / acquire",
    code: "ready.store(true, release)  |  ready.load(acquire)",
    rows: [
      { cells: ["1. data = 42", "data = 42 pending", ""] },
      { cells: ["2. ready.store(true, release)", "data, then ready, visible", ""] },
      { cells: ["", "data = 42 · ready = true", "3. ready.load(acquire): true"] },
      { cells: ["", "", "4. reads data: 42"], good: [2] },
    ],
    end: ["1 → 2 in program order, 2 synchronizes-with 3 because 3 read the value 2 wrote, and 3 → 4 in program order. So 1 happens-before 4, and the consumer must see 42.", "is-ok"],
  },
};

registerWidget("os-05-01-publish", (root) => {
  const state = { mode: "plain", step: 0, predicted: null };

  function render() {
    const m = PUB_MODES[state.mode];
    const n = Math.min(state.step, m.rows.length);
    const tbl = traceTable(
      [
        { title: "producer (thread 1)", w: 236 },
        { title: "what other cores see", w: 230 },
        { title: "consumer (thread 2)", w: 236 },
      ],
      m.rows,
      n
    );
    const done = n === m.rows.length;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.09A</span>
            <h4 class="lab-title">Publishing data Through a ready Flag</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(PUB_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">${navBar(n, m.rows.length)}<span class="lab-toggle">step ${n} / ${m.rows.length}</span></div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Flag</span><span>${esc(m.code)}</span></div>
          <div class="svg-stage"><svg viewBox="0 0 780 ${tbl.height}" role="img" aria-label="Producer, visible memory, and consumer, step by step">${tbl.svg}</svg></div>
          <div class="plate-note ${done ? m.end[1] : ""}">${done ? m.end[0] : "The producer writes <code>data</code> before <code>ready</code> in source order. Step through what the consumer can observe."}</div>
        </div>
        ${predictBar(
          "With a release store and an acquire load, the consumer sees <code>ready == true</code>. What can it read from <code>data</code>?",
          [
            ["42", "Only 42"],
            ["either", "0 or 42"],
          ],
          state.predicted,
          "42",
          "Reading the released value creates a happens-before edge: everything the producer wrote before the release store is visible after the acquire load."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => PUB_MODES[state.mode].rows.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "relacq";
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.09B — The store-buffer experiment under three orders
   ========================================================================= */
const SB_MODES = {
  plain: { label: "plain int (x86)", code: "x = 1; r1 = y;  |  y = 1; r2 = x;", drain: false, insn: "store: mov · load: mov" },
  relacq: { label: "release / acquire", code: "x.store(1, release); r1 = y.load(acquire);", drain: false, insn: "store: mov · load: mov (x86)" },
  seqcst: { label: "seq_cst", code: "x.store(1); r1 = y.load();  // seq_cst", drain: true, insn: "store: xchg (drains buffer)" },
};
const SB_STEPS = ["1. both store", "2. both load", "3. buffers drain"];

registerWidget("os-05-01-storebuffer", (root) => {
  const state = { mode: "plain", step: 0, predicted: null };

  function render() {
    const m = SB_MODES[state.mode];
    const st = state.step;
    const cacheX = m.drain || st >= 2 ? 1 : 0;
    const cacheY = cacheX;
    const buffered = !m.drain && st < 2;
    const r = st >= 1 ? (m.drain ? 1 : 0) : null;

    const core = (x, name, storeVar, loadVar, reg) => `
      ${R(x, 16, 220, 96, { stroke: "var(--ink)" })}
      ${T(x + 12, 36, name, { bold: true })}
      ${T(x + 12, 60, `${storeVar}.store(1)`, { size: 10.5, fill: st === 0 ? "var(--rubric)" : "var(--ink-2)" })}
      ${T(x + 12, 80, `${reg} = ${loadVar}.load()`, { size: 10.5, fill: st === 1 ? "var(--rubric)" : "var(--ink-2)" })}
      ${T(x + 12, 102, `${reg} = ${r === null ? "?" : r}`, { size: 11, bold: true, fill: r === 0 ? "var(--rubric)" : "var(--ink)" })}
      ${R(x, 124, 220, 40, { fill: buffered ? "var(--warn-soft)" : "var(--bone)", stroke: buffered ? "var(--warn)" : "var(--rule)", dash: !buffered })}
      ${T(x + 12, 148, buffered ? `store buffer: ${storeVar} = 1` : "store buffer: empty", { size: 10.5, fill: buffered ? "var(--ink)" : "var(--slate)" })}`;

    const svg = `
      <svg viewBox="0 0 780 196" role="img" aria-label="Two cores with store buffers and the shared cache holding x and y">
        <defs>${MK("os-05-01-storebuffer-arr", "var(--rubric)")}</defs>
        ${core(16, "Core 1 (thread 1)", "x", "y", "r1")}
        ${R(300, 40, 180, 100, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${T(390, 62, "shared cache", { size: 10, anchor: "middle", fill: "var(--slate)" })}
        ${T(390, 92, `x = ${cacheX}`, { size: 14, bold: true, anchor: "middle" })}
        ${T(390, 120, `y = ${cacheY}`, { size: 14, bold: true, anchor: "middle" })}
        ${core(544, "Core 2 (thread 2)", "y", "x", "r2")}
        ${
          st === 1
            ? `<path d="M300 90 L242 90" stroke="var(--rubric)" stroke-width="1.5" marker-end="url(#os-05-01-storebuffer-arr)"/>
               <path d="M480 90 L538 90" stroke="var(--rubric)" stroke-width="1.5" marker-end="url(#os-05-01-storebuffer-arr)"/>`
            : ""
        }
        ${
          st === 2 && !m.drain
            ? `<path d="M236 144 L300 120" stroke="var(--warn)" stroke-width="1.5" marker-end="url(#os-05-01-storebuffer-arr)"/>
               <path d="M544 144 L480 120" stroke="var(--warn)" stroke-width="1.5" marker-end="url(#os-05-01-storebuffer-arr)"/>`
            : ""
        }
        ${T(390, 186, st >= 1 ? `result: r1 = ${r}, r2 = ${r}` : "", { size: 11, bold: true, anchor: "middle", fill: r === 0 ? "var(--rubric)" : "var(--ok)" })}
      </svg>`;

    const notes = m.drain
      ? [
          "A <code>seq_cst</code> store compiles to <code>xchg</code> on x86, which drains the store buffer: <code>x = 1</code> is in the cache before the core runs its load.",
          "Each load now sees the other thread's store. Other interleavings give (1, 0) or (0, 1), never (0, 0): all four operations sit in one global order.",
          "Nothing was left to drain.",
        ]
      : [
          "Each store goes into its core's private store buffer. The shared cache still holds <code>x = 0, y = 0</code>.",
          `Each later load reads the cache before its own earlier store is visible: a load passing a store.${
            state.mode === "relacq" ? " Release only keeps earlier operations before the store; it doesn't stop a later load from passing it." : ""
          }`,
          "The buffers drain, too late. Both threads read 0, which intuition says is impossible.",
        ];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.09B</span>
            <h4 class="lab-title">The Store-Buffer Experiment</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(SB_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">${detent(
          "st",
          SB_STEPS.map((l, k) => [k, l]),
          st
        )}</div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${esc(m.insn)}</span><span>${esc(m.code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${st === 2 ? (m.drain ? "is-ok" : "is-bad") : ""}">${notes[st]}</div>
        </div>
        ${predictBar(
          "Release stores and acquire loads, as above. Can <code>r1 == 0 &amp;&amp; r2 == 0</code>?",
          [
            ["yes", "Yes"],
            ["no", "No"],
          ],
          state.predicted,
          "yes",
          "Acquire/release orders one-way publication. Forbidding a later load from passing an earlier store needs <code>seq_cst</code>, which on x86 drains the store buffer."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        render();
      })
    );
    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "relacq";
        state.step = 2;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.10A — Two pushes racing through compare_exchange_weak
   ========================================================================= */
const PUSH_STEPS = [
  { head: "C", next: { A: null, B: null }, t1: "", t2: "", note: "The stack holds C. Thread 1 will push A and thread 2 will push B." },
  { head: "C", next: { A: "C", B: null }, t1: "A->next = C", t2: "", note: "Thread 1 reads the head into <code>A->next</code>: it expects C." },
  { head: "C", next: { A: "C", B: "C" }, t1: "", t2: "B->next = C", note: "Thread 2 reads the same head: it also expects C." },
  { head: "B", next: { A: "C", B: "C" }, t1: "", t2: "CAS(C → B) succeeds", note: "<code>head == C</code>, so thread 2's CAS installs B." },
  { head: "B", next: { A: "B", B: "C" }, t1: "CAS(C → A) fails", t2: "", note: "<code>head</code> is B, not C, so the CAS fails, and it copies the current head into <code>A->next</code>. The empty loop body is ready to retry.", cls: "is-warn" },
  { head: "A", next: { A: "B", B: "C" }, t1: "CAS(B → A) succeeds", t2: "", note: "Now <code>head == B</code> as expected, so A is installed. No push was lost, and no thread waited: thread 1 only retried.", cls: "is-ok" },
];

registerWidget("os-05-02-caspush", (root) => {
  const state = { step: 0, predicted: null };

  function render() {
    const s = PUSH_STEPS[state.step];
    const X = { A: 230, B: 420, C: 610 };
    const linked = (k) => {
      let cur = s.head;
      while (cur) {
        if (cur === k) return true;
        cur = cur === "C" ? null : s.next[cur];
      }
      return false;
    };
    const node = (k) => {
      const on = linked(k);
      const exists = k === "C" || s.next[k] !== null;
      return `${R(X[k], 50, 120, 50, {
        fill: !exists ? "var(--bone)" : on ? "var(--bone-elevated)" : "var(--bone-recessed)",
        stroke: !exists ? "var(--rule)" : on ? "var(--ink)" : "var(--slate)",
        dash: !on,
      })}
        ${T(X[k] + 12, 72, `node ${k}`, { bold: true, fill: exists ? "var(--ink)" : "var(--slate)" })}
        ${T(X[k] + 12, 92, k === "C" ? "next = null" : `next = ${s.next[k] || "—"}`, { size: 10, fill: "var(--ink-2)" })}`;
    };
    const edge = (from, to) => {
      if (!to) return "";
      const x1 = X[from] + 120;
      const x2 = X[to];
      const hot = state.step > 0 && PUSH_STEPS[state.step - 1].next[from] !== to;
      const stroke = hot ? "var(--rubric)" : "var(--slate)";
      const mk = hot ? "os-05-02-caspush-hot" : "os-05-02-caspush-dim";
      if (x2 - x1 < 100) return `<path d="M${x1} 75 L${x2 - 4} 75" stroke="${stroke}" stroke-width="1.4" marker-end="url(#${mk})"/>`;
      return `<path d="M${X[from] + 60} 50 L${X[from] + 60} 32 L${x2 + 60} 32 L${x2 + 60} 46" fill="none" stroke="${stroke}" stroke-width="1.4" marker-end="url(#${mk})"/>`;
    };
    const svg = `
      <svg viewBox="0 0 780 196" role="img" aria-label="Lock-free stack: head pointer and nodes A, B, C">
        <defs>${MK("os-05-02-caspush-hot", "var(--rubric)")}${MK("os-05-02-caspush-dim", "var(--slate)")}</defs>
        ${R(16, 50, 110, 50, { fill: "var(--bone)", stroke: "var(--ink)", sw: 1.4 })}
        ${T(28, 72, "head", { size: 10, fill: "var(--slate)" })}
        ${T(28, 92, s.head, { size: 13, bold: true })}
        <path d="M71 100 L71 126 L${X[s.head] + 60} 126 L${X[s.head] + 60} 104" fill="none" stroke="var(--ink)" stroke-width="1.5" marker-end="url(#os-05-02-caspush-dim)"/>
        ${node("A")}${node("B")}${node("C")}
        ${edge("A", s.next.A)}${edge("B", s.next.B)}
        ${T(16, 160, `thread 1 (push A): ${s.t1 || "…"}`, { size: 10.5, fill: s.t1 ? "var(--ink)" : "var(--slate)" })}
        ${T(16, 182, `thread 2 (push B): ${s.t2 || "…"}`, { size: 10.5, fill: s.t2 ? "var(--ink)" : "var(--slate)" })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.10A</span>
            <h4 class="lab-title">Two Pushes, One CAS Retry</h4>
          </div>
          ${detent(
            "st",
            PUSH_STEPS.map((_, k) => [k, k === 0 ? "Start" : `Step ${k}`]),
            state.step
          )}
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">push</span><span>while (!head.compare_exchange_weak(n-&gt;next, n)) {}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${s.cls || ""}">${s.note}</div>
        </div>
        ${predictBar(
          "At step 4, thread 1's <code>CAS(C → A)</code> fails because the head is B. What does <code>A-&gt;next</code> hold afterwards?",
          [
            ["C", "C"],
            ["B", "B"],
            ["nil", "nullptr"],
          ],
          state.predicted,
          "B",
          "A failed <code>compare_exchange</code> copies the current value into <code>expected</code>, which is <code>A-&gt;next</code> here. The next attempt already expects B."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.10B — ABA: the head comes back, the CAS can't tell
   ========================================================================= */
function abaState(step, tagged) {
  const base = [
    { head: "A", tag: 0, chain: ["A", "B", "C"], freed: [], t1: "", t2: "" },
    { head: "A", tag: 0, chain: ["A", "B", "C"], freed: [], t1: "old = A, next = B, tag 0; paused", t2: "" },
    { head: "C", tag: 2, chain: ["C"], freed: ["B"], t1: "old = A, next = B, tag 0", t2: "pops A, pops B, frees B" },
    { head: "A", tag: 3, chain: ["A", "C"], freed: ["B"], t1: "old = A, next = B, tag 0", t2: "pushes new node at A's address" },
  ];
  if (step < 4) return base[step];
  return tagged
    ? { head: "C", tag: 4, chain: ["C"], freed: ["B"], t1: "{A,0} ≠ {A,3}: fails, retries", t2: "", ok: true }
    : { head: "B", tag: null, chain: ["B"], freed: ["B"], t1: "CAS(A → B): head == A, succeeds", t2: "", bad: true };
}

registerWidget("os-05-02-aba", (root) => {
  const state = { step: 0, tagged: false, predicted: null };

  function render() {
    const s = abaState(state.step, state.tagged);
    const nodes = ["A", "B", "C"];
    const X = { A: 200, B: 380, C: 560 };
    const boxes = nodes
      .map((k) => {
        const inChain = s.chain.includes(k);
        const freed = s.freed.includes(k);
        const reused = k === "A" && state.step === 3;
        const fill = freed && inChain ? "var(--rubric-soft)" : freed ? "var(--bone)" : inChain ? "var(--bone-elevated)" : "var(--bone-recessed)";
        const stroke = freed ? "var(--rubric)" : inChain ? "var(--ink)" : "var(--rule)";
        const sub = freed ? "freed" : reused ? "reused address" : inChain ? "linked" : "popped";
        return `${R(X[k], 50, 130, 50, { fill, stroke, dash: !inChain || freed })}
          ${T(X[k] + 12, 72, `node ${k}`, { bold: true, fill: freed ? "var(--rubric)" : "var(--ink)" })}
          ${T(X[k] + 12, 92, sub, { size: 10, fill: "var(--ink-2)" })}`;
      })
      .join("");
    const links = s.chain
      .slice(0, -1)
      .map((k, i) => {
        const to = s.chain[i + 1];
        const x1 = X[k] + 130;
        if (X[to] - x1 < 60) return `<path d="M${x1} 75 L${X[to] - 4} 75" stroke="var(--slate)" stroke-width="1.3" marker-end="url(#os-05-02-aba-dim)"/>`;
        return `<path d="M${X[k] + 65} 50 L${X[k] + 65} 32 L${X[to] + 65} 32 L${X[to] + 65} 46" fill="none" stroke="var(--slate)" stroke-width="1.3" marker-end="url(#os-05-02-aba-dim)"/>`;
      })
      .join("");
    const svg = `
      <svg viewBox="0 0 780 200" role="img" aria-label="Stack nodes A, B, C, the head pointer, and both threads' state">
        <defs>${MK("os-05-02-aba-dim", "var(--slate)")}${MK("os-05-02-aba-hot", "var(--rubric)")}</defs>
        ${R(16, 46, 150, 58, { fill: s.bad ? "var(--rubric-soft)" : "var(--bone)", stroke: s.bad ? "var(--rubric)" : "var(--ink)", sw: 1.4 })}
        ${T(28, 68, state.tagged ? "head {ptr, tag}" : "head", { size: 10, fill: "var(--slate)" })}
        ${T(28, 90, state.tagged && s.tag !== null ? `{${s.head}, ${s.tag}}` : s.head, { size: 13, bold: true, fill: s.bad ? "var(--rubric)" : "var(--ink)" })}
        <path d="M91 104 L91 126 L${X[s.head] + 65} 126 L${X[s.head] + 65} 104" fill="none" stroke="${s.bad ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.5" marker-end="url(#os-05-02-aba-${
      s.bad ? "hot" : "dim"
    })"/>
        ${boxes}
        ${links}
        ${T(16, 162, `T1 pop(): ${s.t1 || "…"}`, { size: 10.5, fill: s.bad ? "var(--rubric)" : s.t1 ? "var(--ink)" : "var(--slate)" })}
        ${T(16, 186, `T2: ${s.t2 || "…"}`, { size: 10.5, fill: s.t2 ? "var(--ink)" : "var(--slate)" })}
      </svg>`;

    const notes = [
      ["The stack is A → B → C.", ""],
      ["Thread 1 reads <code>old = A</code> and <code>old-&gt;next = B</code>, then is preempted before its CAS.", ""],
      ["Thread 2 pops A and B and frees B. The head is now C.", "is-warn"],
      ["Thread 2 pushes a new node, and the allocator hands it A's old address. The head went A → B → C → A.", "is-warn"],
      state.tagged
        ? ["The tag changed on every successful update, so <code>{A, 0}</code> no longer matches <code>{A, 3}</code>. The CAS fails, thread 1 reloads, and pops the real A. This needs a 16-byte CAS (<code>cmpxchg16b</code>).", "is-ok"]
        : ["The CAS compares only the pointer value, sees A, and succeeds. The head now points at B, a freed node; the next pop reads garbage.", "is-bad"],
    ][state.step];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.10B</span>
            <h4 class="lab-title">The ABA Problem in pop()</h4>
          </div>
          ${detent(
            "st",
            [0, 1, 2, 3, 4].map((k) => [k, k === 0 ? "Start" : `Step ${k}`]),
            state.step
          )}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tag ${state.tagged ? "checked" : ""}>Version tag on head</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${notes[1]}">${notes[0]}</div>
        </div>
        ${predictBar(
          "Plain pointer CAS. At step 4 the head is A again. Does thread 1's <code>CAS(A → B)</code> succeed?",
          [
            ["yes", "Yes"],
            ["no", "No"],
          ],
          state.predicted,
          "yes",
          "CAS checks that the head holds the same value, not that nothing happened in between. It installs B, which was freed at step 2."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelector("[data-tag]")?.addEventListener("change", (e) => {
      state.tagged = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.tagged = false;
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.10C — SPSC ring with N = 4: head, tail, and the full check
   ========================================================================= */
const RING_N = 4;

registerWidget("os-05-02-spsc", (root) => {
  const state = { head: 0, tail: 0, last: "", lastOk: true, predicted: null };

  function render() {
    const { head, tail } = state;
    const used = tail - head;
    const full = used === RING_N;
    const empty = used === 0;
    const slots = Array.from({ length: RING_N }, (_, k) => {
      let idx = null;
      for (let i = head; i < tail; i++) if ((i & (RING_N - 1)) === k) idx = i;
      return idx;
    });

    const cells = slots
      .map((idx, k) => {
        const x = 150 + k * 130;
        const isHead = !empty && (head & (RING_N - 1)) === k;
        const isTail = !full && (tail & (RING_N - 1)) === k;
        return `${R(x, 60, 120, 56, { fill: idx === null ? "var(--bone)" : "var(--ok-soft)", stroke: idx === null ? "var(--rule-strong)" : "var(--ok)" })}
          ${T(x + 60, 52, `slot ${k}`, { size: 10, anchor: "middle", fill: "var(--slate)" })}
          ${T(x + 60, 94, idx === null ? "free" : `item ${idx}`, { size: 12, bold: idx !== null, anchor: "middle", fill: idx === null ? "var(--slate)" : "var(--ink)" })}
          ${isHead ? T(x + 60, 136, "↑ next pop", { size: 10, bold: true, anchor: "middle", fill: "var(--rubric)" }) : ""}
          ${isTail ? T(x + 60, 152, "↑ next push", { size: 10, bold: true, anchor: "middle", fill: "var(--ok)" }) : ""}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 780 168" role="img" aria-label="Four ring slots with head and tail positions">
        ${T(16, 82, `head = ${head}`, { size: 11, bold: true, fill: "var(--rubric)" })}
        ${T(16, 102, `tail = ${tail}`, { size: 11, bold: true, fill: "var(--ok)" })}
        ${cells}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.10C</span>
            <h4 class="lab-title">An SPSC Ring With No CAS</h4>
          </div>
          ${detent(
            "op",
            [
              ["push", "producer: push()"],
              ["pop", "consumer: pop()"],
              ["reset", "Reset"],
            ],
            ""
          )}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>full: tail − head == ${RING_N} · empty: tail == head · slot = index &amp; ${RING_N - 1}</span>
            <span class="formula-result">${tail} − ${head} = ${used}${full ? " (full)" : empty ? " (empty)" : ""}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${state.last ? (state.lastOk ? "is-ok" : "is-warn") : ""}">${
      state.last ||
      "Only the producer writes <code>tail</code> and only the consumer writes <code>head</code>, so no two threads race to update one variable. Indices only grow; <code>&amp; 3</code> maps them onto the four slots."
    }</div>
        </div>
        ${predictBar(
          "N = 4, <code>head = 2</code>, <code>tail = 6</code>. What does the producer's <code>push()</code> do?",
          [
            ["write", "Writes slot 2"],
            ["full", "Returns false: full"],
            ["wrap", "Overwrites item 2"],
          ],
          state.predicted,
          "full",
          "<code>tail − head = 6 − 2 = 4 = N</code>, so every slot holds an unread item. Slot <code>6 &amp; 3 = 2</code> still holds item 2 until the consumer frees it."
        )}
      </div>`;

    root.querySelectorAll("[data-op]").forEach((b) =>
      b.addEventListener("click", () => {
        const op = b.dataset.op;
        if (op === "reset") {
          Object.assign(state, { head: 0, tail: 0, last: "", lastOk: true });
        } else if (op === "push") {
          if (state.tail - state.head === RING_N) {
            state.last = `push: <code>${state.tail} − ${state.head} == ${RING_N}</code>, full. Returns false without touching a slot.`;
            state.lastOk = false;
          } else {
            const t = state.tail;
            state.tail = t + 1;
            state.last = `push: writes item ${t} into slot <code>${t} &amp; 3 = ${t & 3}</code>, then <code>tail.store(${t + 1}, release)</code> publishes it to the consumer's acquire load.`;
            state.lastOk = true;
          }
        } else if (state.tail === state.head) {
          state.last = `pop: <code>tail == head == ${state.head}</code>, empty. Returns false.`;
          state.lastOk = false;
        } else {
          const h = state.head;
          state.head = h + 1;
          state.last = `pop: reads item ${h} from slot <code>${h & 3}</code>, then <code>head.store(${h + 1}, release)</code> tells the producer the slot is free.`;
          state.lastOk = true;
        }
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        Object.assign(state, { head: 2, tail: 6, last: "", lastOk: true });
        render();
      })
    );
  }

  render();
});

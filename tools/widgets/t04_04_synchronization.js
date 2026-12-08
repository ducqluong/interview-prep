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

/* =========================================================================
   Plate 04.07A — ++count as load, add, store: interleavings
   ========================================================================= */
const SCHEDULES = {
  race: { label: "Interleaved", ops: [["A", "load"], ["B", "load"], ["A", "add"], ["B", "add"], ["A", "store"], ["B", "store"]] },
  serial: { label: "A, then B", ops: [["A", "load"], ["A", "add"], ["A", "store"], ["B", "load"], ["B", "add"], ["B", "store"]] },
  mutex: {
    label: "With std::mutex",
    ops: [["A", "lock"], ["A", "load"], ["B", "lock"], ["A", "add"], ["A", "store"], ["A", "unlock"], ["B", "lock"], ["B", "load"], ["B", "add"], ["B", "store"], ["B", "unlock"]],
  },
};

function simulateCounter(ops, upto) {
  const s = { mem: 0, reg: { A: null, B: null }, owner: null, log: [] };
  for (let k = 0; k < upto; k++) {
    const [t, op] = ops[k];
    let text;
    let blocked = false;
    if (op === "lock") {
      if (s.owner && s.owner !== t) {
        blocked = true;
        text = `${t}: lock ✗ waits`;
      } else {
        s.owner = t;
        text = `${t}: lock`;
      }
    } else if (op === "unlock") {
      s.owner = null;
      text = `${t}: unlock`;
    } else if (op === "load") {
      s.reg[t] = s.mem;
      text = `${t}: load ${s.mem}`;
    } else if (op === "add") {
      s.reg[t] += 1;
      text = `${t}: reg = ${s.reg[t]}`;
    } else {
      s.mem = s.reg[t];
      text = `${t}: store ${s.mem}`;
    }
    s.log.push({ t, op, text, blocked });
  }
  return s;
}

registerWidget("os-04-01-race", (root) => {
  const state = { sched: "race", step: 0, predicted: null };

  function render() {
    const sc = SCHEDULES[state.sched];
    const n = Math.min(state.step, sc.ops.length);
    const s = simulateCounter(sc.ops, n);
    const last = s.log[n - 1];
    const cellW = Math.floor(748 / sc.ops.length);

    const thread = (t, x) => {
      const hot = last && last.t === t;
      return `${R(x, 20, 220, 92, { stroke: hot ? "var(--rubric)" : "var(--ink)", sw: hot ? 1.7 : 1 })}
        ${T(x + 12, 42, `Thread ${t}`, { bold: true })}
        ${T(x + 12, 68, `register: ${s.reg[t] === null ? "—" : s.reg[t]}`, { size: 10.5 })}
        ${T(x + 12, 92, last && last.t === t ? `did: ${last.op}${last.blocked ? " (blocked)" : ""}` : "", { size: 10.5, fill: last && last.blocked ? "var(--rubric)" : "var(--ink-2)" })}`;
    };
    const arrow =
      last && (last.op === "load" || last.op === "store")
        ? (() => {
            const toMem = last.op === "store";
            const left = last.t === "A";
            const [x1, x2] = left ? (toMem ? [236, 294] : [294, 240]) : toMem ? [544, 486] : [486, 540];
            return `<path d="M${x1} 66 L${x2} 66" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#os-04-01-race-arr)"/>`;
          })()
        : "";
    const done = n === sc.ops.length;

    const timeline = sc.ops
      .map(([t, op], k) => {
        const x = 16 + k * cellW;
        const ran = k < n;
        const entry = s.log[k];
        return `${R(x, 150, cellW - 4, 30, {
          fill: !ran ? "var(--bone)" : entry.blocked ? "var(--rubric-soft)" : t === "A" ? "var(--bone-recessed)" : "var(--bone-elevated)",
          stroke: k === n - 1 ? "var(--rubric)" : "var(--rule-strong)",
          sw: k === n - 1 ? 1.5 : 1,
        })}${T(x + (cellW - 4) / 2, 169, ran ? entry.text.replace(" waits", "") : `${t} ${op}`, {
          size: 9,
          anchor: "middle",
          fill: ran ? "var(--ink)" : "var(--slate)",
        })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 780 196" role="img" aria-label="Thread A, shared count in memory, thread B, and the step timeline">
        <defs><marker id="os-04-01-race-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/></marker></defs>
        ${thread("A", 16)}
        ${R(300, 20, 180, 92, { fill: done ? (s.mem === 2 ? "var(--ok-soft)" : "var(--rubric-soft)") : "var(--bone)", stroke: "var(--ink)" })}
        ${T(390, 42, "count in memory", { size: 10, anchor: "middle", fill: "var(--slate)" })}
        ${T(390, 90, String(s.mem), { size: 30, bold: true, anchor: "middle", fill: done && s.mem !== 2 ? "var(--rubric)" : "var(--ink)" })}
        ${thread("B", 544)}
        ${arrow}
        ${state.sched === "mutex" ? T(390, 136, `mu: ${s.owner ? `held by ${s.owner}` : "free"}`, { size: 10.5, bold: true, anchor: "middle" }) : ""}
        ${timeline}
      </svg>`;

    let note;
    let cls = "";
    if (n === 0) note = "Each thread runs <code>++count</code> once, starting from <code>count = 0</code>. Each increment is three steps: load, add, store.";
    else if (!done) {
      note =
        last.blocked
          ? "B's <code>lock()</code> blocks: A holds <code>mu</code>, so B can't start its load until A's store is done."
          : state.sched === "race" && n === 2
          ? "B loaded <code>0</code> too. A's increment hasn't reached memory, so B is now working from stale data."
          : {
              lock: `${last.t} takes <code>mu</code>.`,
              unlock: `${last.t} releases <code>mu</code>.`,
              load: `${last.t} copies <code>count</code> (${s.reg[last.t]}) into its register.`,
              add: `${last.t} adds 1 in its register, now ${s.reg[last.t]}. Memory still holds ${s.mem}.`,
              store: `${last.t} writes ${s.mem} back to <code>count</code>.`,
            }[last.op];
      if (last.blocked) cls = "is-warn";
    } else if (s.mem === 2) {
      note =
        state.sched === "mutex"
          ? "The mutex made each load-add-store finish before the other thread's load began: <code>count = 2</code>, every run. Its unlock also publishes A's store to B's later lock."
          : "This order happens to work: A's store landed before B's load. Nothing in the code forces it.";
      cls = "is-ok";
    } else {
      note = "Two increments ran and <code>count</code> went up by one. B's store overwrote A's with a value computed from stale data. No second core is needed: a timer interrupt after A's load produces the same order.";
      cls = "is-bad";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.07A</span>
            <h4 class="lab-title">Losing an Increment</h4>
          </div>
          ${detent(
            "sched",
            Object.entries(SCHEDULES).map(([k, v]) => [k, v.label]),
            state.sched
          )}
        </div>
        <div class="lab-subbar">${navBar(n, sc.ops.length)}<span class="lab-toggle">step ${n} / ${sc.ops.length}</span></div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predictBar(
          "Both threads load <code>0</code> before either stores. After both stores, what is <code>count</code>?",
          [
            ["1", "1"],
            ["2", "2"],
          ],
          state.predicted,
          "1",
          "Each register holds 0 + 1 = 1, and each store writes 1. The second store overwrites the first, so one increment is lost."
        )}
      </div>`;

    root.querySelectorAll("[data-sched]").forEach((b) =>
      b.addEventListener("click", () => {
        state.sched = b.dataset.sched;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => SCHEDULES[state.sched].ops.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.sched = "race";
        state.step = 6;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.07B — Condition-variable wait: if vs while, and no predicate
   ========================================================================= */
const CV_MODES = {
  if: {
    label: "if (pred) after wakeup",
    cols: ["P", "C1", "C2"],
    rows: [
      { cells: ["", "empty; wait: unlock + sleep", "", "[]"] },
      { cells: ["push x; notify_one; unlock", "woken; needs the mutex", "", "[x]"] },
      { cells: ["", "waiting for the mutex", "locks, pops x, unlocks", "[]"] },
      { cells: ["", "if already passed: pops", "", "[] !"], bad: [1, 3] },
    ],
    end: ["C2 stole the item between C1's wakeup and C1's reacquiring the mutex. C1's <code>if</code> ran before it slept, so it pops from an empty queue.", "is-bad"],
  },
  while: {
    label: "while (!pred) wait",
    cols: ["P", "C1", "C2"],
    rows: [
      { cells: ["", "empty; wait: unlock + sleep", "", "[]"] },
      { cells: ["push x; notify_one; unlock", "woken; needs the mutex", "", "[x]"] },
      { cells: ["", "waiting for the mutex", "locks, pops x, unlocks", "[]"] },
      { cells: ["", "rechecks: empty → waits", "", "[]"], good: [1] },
    ],
    end: ["The loop rechecks the predicate after every wakeup, so C1 goes back to sleep. The same recheck absorbs spurious wakeups.", "is-ok"],
  },
  nopred: {
    label: "wait() with no predicate",
    cols: ["P", "C", ""],
    rows: [
      { cells: ["push x; notify_one; unlock", "", "", "[x]"] },
      { cells: ["", "locks; wait() unchecked", "", "[x]"] },
      { cells: ["never notifies again", "sleeps forever", "", "[x] !"], bad: [1, 3] },
    ],
    end: ["The notify came before anyone waited, and a condition variable remembers nothing. C sleeps with <code>x</code> sitting in the queue: a lost wakeup.", "is-bad"],
  },
  pred: {
    label: "check before sleeping",
    cols: ["P", "C", ""],
    rows: [
      { cells: ["push x; notify_one; unlock", "", "", "[x]"] },
      { cells: ["", "locks; pred true: no wait", "", "[x]"], good: [1] },
      { cells: ["", "pops x; unlocks", "", "[]"] },
    ],
    end: ["Checking the predicate under the mutex before sleeping sees <code>x</code>, so C never waits for a notify that already happened.", "is-ok"],
  },
};

registerWidget("os-04-01-condvar", (root) => {
  const state = { mode: "if", step: 0, predicted: null };

  function render() {
    const m = CV_MODES[state.mode];
    const n = Math.min(state.step, m.rows.length);
    const cols = [
      { title: m.cols[0], w: 216 },
      { title: m.cols[1], w: 216 },
      { title: m.cols[2], w: 196 },
      { title: "queue", w: 72 },
    ];
    const tbl = traceTable(cols, m.rows, n);
    const svg = `<svg viewBox="0 0 780 ${tbl.height}" role="img" aria-label="Producer and consumer trace with the queue contents">${tbl.svg}</svg>`;
    const done = n === m.rows.length;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.07B</span>
            <h4 class="lab-title">Why wait() Sits in a Predicate Loop</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(CV_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">${navBar(n, m.rows.length)}<span class="lab-toggle">step ${n} / ${m.rows.length}</span></div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Consumer</span>
            <span>${esc(
              { if: "if (q.empty()) cv.wait(lk);", while: "while (q.empty()) cv.wait(lk);", nopred: "cv.wait(lk);", pred: "cv.wait(lk, [&] { return !q.empty(); });" }[state.mode]
            )}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${done ? m.end[1] : ""}">${done ? m.end[0] : "Step through the trace. Every action on the queue happens with the mutex held."}</div>
        </div>
        ${predictBar(
          "C1 uses <code>if</code>. At step 4 it finally holds the mutex, and C2 already took <code>x</code>. What does C1 do?",
          [
            ["pop", "Pops from an empty queue"],
            ["sleep", "Goes back to sleep"],
            ["notify", "Gets notified again"],
          ],
          state.predicted,
          "pop",
          "The <code>if</code> was evaluated before C1 slept and is never re-evaluated. Only a loop rechecks the predicate after the mutex is reacquired."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => CV_MODES[state.mode].rows.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "if";
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.08A — The futex lock word: fast path and kernel path
   ========================================================================= */
const FUTEX_MODES = {
  contended: {
    label: "B contends",
    rows: [
      { cells: ["CAS 0 → 1 succeeds", "", "1", "no"] },
      { cells: ["in critical section", "CAS 0 → 1 fails; word := 2", "2", "no"] },
      { cells: ["", "FUTEX_WAIT(&word, 2): sleeps", "2", "yes"], bad: [3] },
      { cells: ["unlock: set 0, old value 2", "asleep", "0", "no"] },
      { cells: ["FUTEX_WAKE(&word, 1)", "woken; retries, takes lock", "2", "yes"], bad: [3] },
    ],
    end: "The kernel was entered only twice: by B, which had to sleep, and by A, whose unlock saw a possible sleeper (old value 2).",
  },
  alone: {
    label: "No contention",
    rows: [
      { cells: ["CAS 0 → 1 succeeds", "", "1", "no"], good: [3] },
      { cells: ["in critical section", "", "1", "no"], good: [3] },
      { cells: ["unlock: set 0, old value 1", "", "0", "no"], good: [3] },
    ],
    end: "One atomic instruction to lock and one to unlock, about 20 ns in total. Old value 1 means nobody can be asleep, so no wake call.",
  },
  race: {
    label: "Unlock races the wait",
    rows: [
      { cells: ["CAS 0 → 1 succeeds", "", "1", "no"] },
      { cells: ["", "CAS 0 → 1 fails; word := 2", "2", "no"] },
      { cells: ["unlock: set 0, old value 2", "", "0", "no"] },
      { cells: ["FUTEX_WAKE: nobody asleep", "", "0", "yes"] },
      { cells: ["", "FUTEX_WAIT(&word, 2): word is 0", "0", "yes"], good: [1] },
      { cells: ["", "returns at once; takes lock", "2", "no"], good: [1] },
    ],
    end: "The kernel compares the word with the expected 2 before sleeping. A already unlocked, so the word is 0 and B returns immediately instead of sleeping with nobody left to wake it.",
  },
};

registerWidget("os-04-02-futex", (root) => {
  const state = { mode: "contended", step: 0, predicted: null };

  function render() {
    const m = FUTEX_MODES[state.mode];
    const n = Math.min(state.step, m.rows.length);
    const cols = [
      { title: "Thread A", w: 226 },
      { title: "Thread B", w: 266 },
      { title: "word", w: 70 },
      { title: "syscall?", w: 90 },
    ];
    const tbl = traceTable(cols, m.rows, n);
    const word = n ? m.rows[n - 1].cells[2] : "0";
    const sys = m.rows.slice(0, n).filter((r) => r.cells[3] === "yes").length;
    const meaning = { 0: "unlocked", 1: "locked, no waiters", 2: "locked, maybe sleepers" }[word];
    const svg = `<svg viewBox="0 0 780 ${tbl.height}" role="img" aria-label="Futex trace: thread A, thread B, lock word, syscalls">${tbl.svg}</svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.08A</span>
            <h4 class="lab-title">A Futex Mutex, One Lock Word</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(FUTEX_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">${navBar(n, m.rows.length)}<span class="lab-toggle">step ${n} / ${m.rows.length}</span></div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Lock word</div><div class="readout-v">${word} · ${meaning}</div></div>
            <div class="readout-cell"><div class="readout-k">Syscalls so far</div><div class="readout-v ${sys ? "is-warn" : "is-ok"}">${sys}</div></div>
          </div>
          <div class="plate-note ${n === m.rows.length ? "is-ok" : ""}">${
      n === m.rows.length ? m.end : "The lock is an atomic integer in the process's own memory. User space handles it until a thread must sleep."
    }</div>
        </div>
        ${predictBar(
          "One thread locks and unlocks a free <code>std::mutex</code> with nobody else around. How many syscalls?",
          [
            ["0", "0"],
            ["1", "1"],
            ["2", "2"],
          ],
          state.predicted,
          "0",
          "The fast path is a compare-and-swap to lock and an atomic store to unlock, both in user space. The kernel is only needed to sleep or to wake a sleeper."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => FUTEX_MODES[state.mode].rows.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "alone";
        state.step = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.08B — transfer(X, Y) vs transfer(Y, X): the wait-for cycle
   ========================================================================= */
const DL_FIXES = {
  none: {
    label: "Lock from, then to",
    broken: null,
    steps: [
      { t1: "locks X.mu", t2: "", hold: { T1: ["X"], T2: [] }, want: {} },
      { t1: "", t2: "locks Y.mu", hold: { T1: ["X"], T2: ["Y"] }, want: {} },
      { t1: "wants Y.mu: blocks", t2: "", hold: { T1: ["X"], T2: ["Y"] }, want: { T1: "Y" } },
      { t1: "", t2: "wants X.mu: blocks", hold: { T1: ["X"], T2: ["Y"] }, want: { T1: "Y", T2: "X" } },
    ],
  },
  order: {
    label: "Global order: lower id first",
    broken: "Circular wait",
    steps: [
      { t1: "locks X.mu", t2: "", hold: { T1: ["X"], T2: [] }, want: {} },
      { t1: "", t2: "wants X.mu first: blocks", hold: { T1: ["X"], T2: [] }, want: { T2: "X" } },
      { t1: "locks Y.mu", t2: "", hold: { T1: ["X", "Y"], T2: [] }, want: { T2: "X" } },
      { t1: "transfers; unlocks both", t2: "", hold: { T1: [], T2: [] }, want: { T2: "X" } },
      { t1: "", t2: "locks X.mu, Y.mu; done", hold: { T1: [], T2: ["X", "Y"] }, want: {} },
    ],
  },
  scoped: {
    label: "std::scoped_lock",
    broken: "Hold and wait",
    steps: [
      { t1: "locks X.mu", t2: "", hold: { T1: ["X"], T2: [] }, want: {} },
      { t1: "", t2: "locks Y.mu", hold: { T1: ["X"], T2: ["Y"] }, want: {} },
      { t1: "try_lock(Y) fails: drops X", t2: "", hold: { T1: [], T2: ["Y"] }, want: {} },
      { t1: "", t2: "try_lock(X) ok; transfers", hold: { T1: [], T2: ["Y", "X"] }, want: {} },
      { t1: "locks Y, try_lock(X) ok", t2: "unlocked both", hold: { T1: ["Y", "X"], T2: [] }, want: {} },
    ],
  },
};
const COFFMAN = ["Mutual exclusion", "Hold and wait", "No preemption", "Circular wait"];

registerWidget("os-04-02-deadlock", (root) => {
  const state = { fix: "none", step: 0, predicted: null };

  function render() {
    const f = DL_FIXES[state.fix];
    const n = Math.min(state.step, f.steps.length);
    const s = n ? f.steps[n - 1] : { t1: "", t2: "", hold: { T1: [], T2: [] }, want: {} };
    const cycle = s.want.T1 && s.want.T2 && s.hold.T1.includes(s.want.T2) && s.hold.T2.includes(s.want.T1);
    const id = "os-04-02-deadlock";
    const P = { T1: [210, 72], T2: [570, 72], X: [390, 38], Y: [390, 152] };
    const edges = [];
    for (const t of ["T1", "T2"])
      for (const l of ["X", "Y"]) {
        const [tx, ty] = P[t];
        const [lx, ly] = P[l];
        const side = t === "T1" ? 1 : -1;
        const a = [tx, ty + (l === "X" ? -12 : 12)];
        const b = [lx - side * 62, ly];
        if (s.hold[t].includes(l))
          edges.push(`<path d="M${b[0]} ${b[1]} L${a[0]} ${a[1]}" stroke="var(--ok)" stroke-width="1.6" marker-end="url(#${id}-hold)"/>`);
        else if (s.want[t] === l)
          edges.push(`<path d="M${a[0]} ${a[1]} L${b[0]} ${b[1]}" stroke="var(--rubric)" stroke-width="${cycle ? 2.2 : 1.6}" stroke-dasharray="5 3" marker-end="url(#${id}-want)"/>`);
      }
    const node = (k, label, sub) => {
      const [x, y] = P[k];
      const isT = k.startsWith("T");
      const w = isT ? 180 : 124;
      const x0 = isT ? (k === "T1" ? x - w : x) : x - w / 2;
      return `${R(x0, y - 20, w, 40, { fill: cycle && isT ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: cycle ? "var(--rubric)" : "var(--ink)", sw: cycle ? 1.6 : 1 })}
        ${T(x0 + 10, y - 3, label, { size: 10.5, bold: true })}
        ${T(x0 + 10, y + 13, sub, { size: 9.5, fill: "var(--ink-2)" })}`;
    };
    const svg = `
      <svg viewBox="0 0 780 200" role="img" aria-label="Wait-for graph: threads 1 and 2, locks X and Y">
        <defs>
          <marker id="${id}-hold" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.5"/></marker>
          <marker id="${id}-want" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/></marker>
        </defs>
        ${edges.join("")}
        ${node("T1", "Thread 1: transfer(X, Y)", s.t1)}
        ${node("T2", "Thread 2: transfer(Y, X)", s.t2)}
        ${node("X", "lock X.mu", "")}
        ${node("Y", "lock Y.mu", "")}
        ${T(16, 190, "solid: holds · dashed: waits for", { size: 9.5, fill: "var(--slate)" })}
      </svg>`;

    const done = n === f.steps.length;
    const note = cycle
      ? "Each thread holds the lock the other wants: a cycle, so neither can proceed. <code>thread apply all bt</code> would show both in <code>futex_wait</code> under <code>__pthread_mutex_lock</code>."
      : done
      ? `Both transfers finish. ${f.broken} no longer holds, and deadlock needs all four conditions at once.`
      : "Step through two transfers running at once in opposite directions.";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.08B</span>
            <h4 class="lab-title">Two Transfers, Two Locks</h4>
          </div>
          ${detent(
            "fix",
            Object.entries(DL_FIXES).map(([k, v]) => [k, v.label]),
            state.fix
          )}
        </div>
        <div class="lab-subbar">${navBar(n, f.steps.length)}<span class="lab-toggle">step ${n} / ${f.steps.length}</span></div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${COFFMAN.map(
              (c) =>
                `<div class="readout-cell"><div class="readout-k">${esc(c)}</div><div class="readout-v ${f.broken === c ? "is-ok" : ""}">${
                  f.broken === c ? "broken" : "holds"
                }</div></div>`
            ).join("")}
          </div>
          <div class="plate-note ${cycle ? "is-bad" : done ? "is-ok" : ""}">${note}</div>
        </div>
        ${predictBar(
          "Always locking the lower account id first prevents this deadlock. Which Coffman condition does it break?",
          [
            ["hold", "Hold and wait"],
            ["pre", "No preemption"],
            ["circ", "Circular wait"],
          ],
          state.predicted,
          "circ",
          "Threads still hold one lock while waiting for another, but with one global order both threads ask for X first, so no cycle can form."
        )}
      </div>`;

    root.querySelectorAll("[data-fix]").forEach((b) =>
      b.addEventListener("click", () => {
        state.fix = b.dataset.fix;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => DL_FIXES[state.fix].steps.length, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.fix = "order";
        state.step = 2;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.08C — Mars Pathfinder: priority inversion and inheritance
   ========================================================================= */
const PF = {
  off: {
    cpu: ["low", "high", "medium", "medium", null],
    low: ["takes bus mutex", "holds mutex", "preempted", "still preempted", ""],
    medium: ["", "", "wakes and runs", "keeps running", ""],
    high: ["", "blocks on mutex", "still waiting", "still waiting", "misses deadline"],
    bad: [4],
  },
  on: {
    cpu: ["low", "low", "low", "high", "medium"],
    low: ["takes bus mutex", "inherits high prio", "finishes section", "unlocks; prio low", ""],
    medium: ["", "", "wakes; outranked", "waits", "runs"],
    high: ["", "blocks on mutex", "waiting", "takes mutex, runs", "meets deadline"],
    bad: [],
  },
};
const PF_LANES = [
  ["high", "high: bus mgmt"],
  ["medium", "medium: comms"],
  ["low", "low: weather"],
];

registerWidget("os-04-02-inversion", (root) => {
  const state = { pi: false, t: 0, predicted: null };

  function render() {
    const p = PF[state.pi ? "on" : "off"];
    const t = state.t;
    const lanes = PF_LANES.map(([k, label], li) => {
      const y = 34 + li * 46;
      return `${T(16, y + 24, label, { size: 10, bold: true, fill: "var(--slate)" })}
        ${p[k]
          .map((txt, c) => {
            const x = 132 + c * 128;
            const shown = c <= t;
            const onCpu = shown && p.cpu[c] === k;
            const bad = shown && k === "high" && p.bad.includes(c);
            const good = shown && k === "high" && c === 4 && state.pi;
            return `${R(x, y, 124, 38, {
              fill: !shown ? "var(--bone)" : bad ? "var(--rubric-soft)" : good ? "var(--ok-soft)" : onCpu ? "var(--warn-soft)" : "var(--bone-recessed)",
              stroke: c === t ? "var(--rubric)" : "var(--rule-strong)",
              sw: c === t ? 1.5 : 1,
            })}${shown && txt ? T(x + 6, y + 23, txt, { size: 9.5, bold: bad || good, fill: bad ? "var(--rubric)" : "var(--ink)" }) : ""}`;
          })
          .join("")}`;
    }).join("");
    const svg = `
      <svg viewBox="0 0 780 186" role="img" aria-label="Three tasks over five instants, with the task on the CPU shaded">
        ${[0, 1, 2, 3, 4].map((c) => T(194 + c * 128, 24, `t${c}`, { size: 10.5, bold: c === t, anchor: "middle", fill: c === t ? "var(--rubric)" : "var(--slate)" })).join("")}
        ${lanes}
        ${T(132, 180, "shaded: task on the CPU", { size: 9.5, fill: "var(--slate)" })}
      </svg>`;

    const notesOff = [
      "The low-priority weather task takes the bus mutex.",
      "The high-priority bus task wakes, wants the mutex, and blocks behind low.",
      "The medium communications task wakes. It outranks low, so it preempts the only task that could release the mutex.",
      "Medium keeps running. High is effectively running at the lowest priority.",
      "High misses its deadline and the watchdog resets the lander.",
    ];
    const notesOn = [
      "The low-priority weather task takes the bus mutex.",
      "High blocks on the mutex, so low temporarily runs at high's priority.",
      "Medium wakes but now ranks below low, so low finishes its critical section.",
      "Low releases the mutex and drops back to its own priority. High takes the mutex.",
      "High meets its deadline; medium runs afterwards. This is the fix uploaded to the lander.",
    ];
    const cls = t === 4 ? (state.pi ? "is-ok" : "is-bad") : t === 2 && !state.pi ? "is-warn" : "";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.08C</span>
            <h4 class="lab-title">Priority Inversion on Mars</h4>
          </div>
          <label class="lab-toggle"><input type="checkbox" data-pi ${state.pi ? "checked" : ""}>Priority inheritance</label>
        </div>
        <div class="lab-subbar">${detent(
          "t",
          [0, 1, 2, 3, 4].map((c) => [c, `t${c}`]),
          t
        )}</div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${cls}">${esc((state.pi ? notesOn : notesOff)[t])}</div>
        </div>
        ${predictBar(
          "Medium never touches the bus mutex. Why does it still delay the high-priority task?",
          [
            ["holder", "It preempts the mutex holder"],
            ["holds", "It holds the mutex"],
            ["direct", "It outranks high"],
          ],
          state.predicted,
          "holder",
          "High waits on low, and medium outranks low. Until low runs again, nothing can release the mutex, so high waits as long as medium runs."
        )}
      </div>`;

    root.querySelectorAll("[data-t]").forEach((b) =>
      b.addEventListener("click", () => {
        state.t = Number(b.dataset.t);
        render();
      })
    );
    root.querySelector("[data-pi]")?.addEventListener("change", (e) => {
      state.pi = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.pi = false;
        state.t = 3;
        render();
      })
    );
  }

  render();
});

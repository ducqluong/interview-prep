import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for this module's plates */
const MONO = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  const a = o.anchor ? ` text-anchor="${o.anchor}"` : "";
  const w = o.bold ? ' font-weight="600"' : "";
  return `<text x="${x}" y="${y}" ${MONO} font-size="${o.size || 11}"${a}${w} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}

function box(x, y, w, h, o = {}) {
  const d = o.dash ? ' stroke-dasharray="4 3"' : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${o.sw || 1.1}"${d}/>`;
}

function ln(x1, y1, x2, y2, o = {}) {
  const d = o.dash ? ' stroke-dasharray="5 3"' : "";
  const m = o.marker ? ` marker-end="url(#${o.marker})"` : "";
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || "var(--ink)"}" stroke-width="${o.sw || 1.3}"${d}${m}/>`;
}

function detent(attr, items, active) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${esc(v)}" class="${String(v) === String(active) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function toggle(name, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-tg="${name}" ${on ? "checked" : ""}>${label}</label>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predict(prompt, opts, picked, correct, why) {
  const btns = opts
    .map(([v, label]) => `<button type="button" data-pred="${v}" class="${picked === v ? (v === correct ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`)
    .join("");
  const verdict = picked
    ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${picked === correct ? "Correct — " : "Not quite — "}</strong>${why}</div>`
    : "";
  return `<div class="predict-bar"><div class="predict-row"><div class="predict-prompt"><strong>Predict</strong>${prompt}</div><div class="detent-group">${btns}</div></div>${verdict}</div>`;
}

function frame(code, title, head, sub, body, pred) {
  return `<div class="lab-plate"><div class="lab-header"><div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>${head}</div>${
    sub ? `<div class="lab-subbar">${sub}</div>` : ""
  }<div class="lab-body">${body}</div>${pred || ""}</div>`;
}

function on(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((el) =>
    el.addEventListener(el.tagName === "INPUT" ? "change" : "click", (e) => fn(el.getAttribute(`data-${attr}`), e))
  );
}

/* =========================================================================
   Plate 07.07A — Rebalancing: how much data moves when one node joins
   ========================================================================= */
// The keyspace is drawn as N(N+1) equal slices, so every scheme's moves land on whole slices.
const REB_MODES = [
  ["mod", "hash mod N"],
  ["fixed", "1,000 partitions"],
  ["ring", "Consistent hashing"],
];

function rebOwners(mode, n, k) {
  const before = k % n;
  let after;
  if (mode === "mod") after = k % (n + 1);
  else if (mode === "fixed") after = k >= n * n ? n : before;
  else after = k % (n + 1) === n ? n : before;
  return [before, after];
}

registerWidget("ds-04-01-rebalance", (root) => {
  const state = { mode: "mod", n: 10, pred: null };

  function render() {
    const n = state.n;
    const total = n * (n + 1);
    const cols = n === 10 ? 22 : 20;
    const cw = 32;
    const ch = 28;
    const x0 = (780 - cols * cw) / 2;
    let moved = 0;

    const cells = Array.from({ length: total }, (_, k) => {
      const [b, a] = rebOwners(state.mode, n, k);
      const mv = a !== b;
      if (mv) moved++;
      const x = x0 + (k % cols) * cw;
      const y = 30 + Math.floor(k / cols) * (ch + 4);
      return `${box(x + 1, y, cw - 2, ch, { fill: mv ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: mv ? "var(--rubric)" : "var(--rule)", sw: 1 })}${tx(x + cw / 2, y + 18, `n${a}`, { anchor: "middle", size: 9, bold: mv, fill: mv ? "var(--rubric)" : "var(--slate)" })}`;
    }).join("");

    const rows = Math.ceil(total / cols);
    const h = 30 + rows * (ch + 4) + 10;
    const pct = ((moved / total) * 100).toFixed(1);
    const svg = `
      <svg viewBox="0 0 780 ${h}" role="img" aria-label="Keyspace slices, moved slices highlighted, labeled with their new owner">
        ${tx(x0, 20, `${total} key slices, owner after n${n} joins`, { size: 10, fill: "var(--slate)" })}
        ${cells}
      </svg>`;

    const work =
      state.mode === "mod"
        ? "every key rehashed"
        : state.mode === "fixed"
        ? `≈ ${Math.round(1000 / (n + 1))} of 1,000 partitions copied`
        : "only keys on the new node's arcs";

    const notes = {
      mod: `Going from ${n} to ${n + 1} nodes changes hash(key) mod N for ${n} of every ${n + 1} keys. Almost all the data moves to gain one node of capacity.`,
      fixed: `Keys never change partition; only partition-to-node assignment changes. Each of the ${n} old nodes hands one share of whole partitions to n${n}, copied as files.`,
      ring: `n${n} takes over only the keys between its ring points and their predecessors, about 1/(N+1) of the data. With 100–200 virtual nodes per server, it takes small arcs from every server instead of one neighbor.`,
    };

    const body = `
      <div class="formula-banner"><span>${esc(REB_MODES.find((m) => m[0] === state.mode)[1])}: ${n} → ${n + 1} nodes</span><span class="formula-result">${pct}% of data moves</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Slices moved", `${moved} / ${total}`, state.mode === "mod" ? "is-bad" : "is-ok"],
        ["Minimum possible", `${(100 / (n + 1)).toFixed(1)}%`],
        ["Work", work],
      ])}
      <div class="plate-note ${state.mode === "mod" ? "is-bad" : "is-ok"}">${esc(notes[state.mode])}</div>`;

    const pred = predict(
      "Growing from 10 to 11 nodes with <code>hash(key) mod N</code> moves about what share of the data?",
      [["9", "About 9%"], ["50", "About 50%"], ["91", "About 91%"]],
      state.pred,
      "91",
      "A key stays only if k mod 10 equals k mod 11, which holds for 10 of every 110 keys. The other 100 of 110, about 91%, move."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.07A</span>',
      "Rebalancing: Data Moved When a Node Joins",
      detent("mode", REB_MODES, state.mode),
      detent("n", [[10, "10 → 11 nodes"], [4, "4 → 5 nodes"]], n),
      body,
      pred
    );

    on(root, "mode", (v) => { state.mode = v; render(); });
    on(root, "n", (v) => { state.n = Number(v); render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "mod"; state.n = 10; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.07B — Salting a write-hot key
   ========================================================================= */
registerWidget("ds-04-01-salt", (root) => {
  const state = { k: 32, mat: false, pred: null };

  function render() {
    const k = state.k;
    const per = 5000 / k;
    const perTxt = Number.isInteger(per) ? per.toLocaleString("en-US") : `≈ ${Math.round(per)}`;
    const x0 = 60;
    const width = 700;
    const bw = width / k;
    const base = 190;
    const scale = 150 / 5000;

    const bars = Array.from({ length: k }, (_, i) => {
      const hgt = per * scale;
      const x = x0 + i * bw;
      const label = k === 1 ? "fee" : k <= 8 ? `fee_${i}` : i === 0 || i === k - 1 ? `fee_${i}` : "";
      return `<rect x="${(x + 1).toFixed(1)}" y="${(base - hgt).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${hgt.toFixed(1)}" fill="${k === 1 ? "var(--rubric)" : "var(--ink-2)"}"/>
        ${label ? tx(x + bw / 2, base + 16, label, { anchor: "middle", size: 10, fill: "var(--slate)" }) : ""}`;
    }).join("");

    const svg = `
      <svg viewBox="0 0 780 214" role="img" aria-label="Writes per second on each salted sub-account">
        ${ln(x0, 40, x0, base, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ln(x0, base, x0 + width, base, { stroke: "var(--rule-strong)", sw: 1 })}
        ${ln(x0 - 4, 40, x0 + width, 40, { stroke: "var(--rule)", sw: 1, dash: true })}
        ${tx(x0 - 8, 44, "5000", { anchor: "end", size: 10, fill: "var(--slate)" })}
        ${tx(x0 - 8, base + 4, "0", { anchor: "end", size: 10, fill: "var(--slate)" })}
        ${tx(x0, 24, "writes per second, per row", { size: 10, fill: "var(--slate)" })}
        ${bars}
        ${k > 1 ? tx(x0 + width, base - per * scale - 8, `${perTxt} each`, { anchor: "end", size: 10.5, bold: true }) : ""}
      </svg>`;

    const read = k === 1 ? "1 row" : state.mat ? "1 materialized row" : `sum of ${k} rows`;
    const body = `
      <div class="formula-banner"><span>5,000 credits/s ÷ K = ${k}</span><span class="formula-result">${perTxt} writes/s per row</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Lock waits per row", `${perTxt} /s`, k === 1 ? "is-bad" : "is-ok"],
        ["Shards touched, up to", String(k)],
        ["Balance read", read, k > 1 && !state.mat ? "is-warn" : ""],
      ])}
      <div class="plate-note ${k === 1 ? "is-bad" : "is-ok"}">${esc(
        k === 1
          ? "Every credit locks the single fee row, so 5,000 writes per second serialize on one lock in one shard."
          : `Each credit goes to fee_r with r random in 0–${k - 1}, so each sub-account sees ${perTxt} writes per second, spread over up to ${k} shards. ${
              state.mat
                ? "A materialized total, refreshed on a schedule, makes the read one row again, at the cost of lagging the writes."
                : `Reading the balance now means summing ${k} rows.`
            }`
      )}</div>`;

    const pred = predict(
      "The fee account is salted into 32 sub-accounts. Without a materialized total, what does a balance read cost?",
      [["one", "1 row"], ["sum", "32 rows summed"], ["all", "5,000 rows"]],
      state.pred,
      "sum",
      "Salting splits one logical key into fee_0 … fee_31. The cheap write becomes an expensive read, which is why only known-hot keys are salted."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.07B</span>',
      "Salting the Hot fee Account",
      detent("k", [[1, "K = 1"], [4, "K = 4"], [8, "K = 8"], [32, "K = 32"]], k),
      toggle("mat", state.mat, "Materialized total on a schedule"),
      body,
      pred
    );

    on(root, "k", (v) => { state.k = Number(v); render(); });
    on(root, "tg", (_v, e) => { state.mat = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.k = 32; state.mat = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.08A — Where two-phase commit blocks
   ========================================================================= */
const TPC_CRASH = [
  ["none", "No crash"],
  ["prep", "Before prepares"],
  ["voted", "After A votes YES"],
  ["logged", "After COMMIT logged"],
  ["done", "After phase 2"],
];

// Messages: [from lane, x1, to lane, x2, label, stage]; lanes 0=C, 1=A, 2=B.
const TPC_MSGS = [
  [0, 140, 1, 180, "prepare", 1],
  [0, 160, 2, 220, "prepare", 1],
  [1, 250, 0, 290, "YES", 2],
  [2, 290, 0, 330, "YES", 3],
  [0, 430, 1, 470, "commit", 5],
  [0, 450, 2, 510, "commit", 5],
  [1, 540, 0, 580, "ack", 6],
  [2, 560, 0, 600, "ack", 6],
];
const TPC_CUT = { none: 9, prep: 0, voted: 2, logged: 4, done: 6 };
const TPC_CRASH_X = { prep: 120, voted: 345, logged: 410, done: 630 };

function tpcState(crash, recover) {
  const S = {
    none: { a: "committed", b: "committed", locks: "released", who: "—", note: "Both vote YES, the coordinator logs COMMIT, and phase 2 reaches everyone. Locks are released after each commit.", cls: "is-ok" },
    prep: { a: "work done, no vote", b: "work done, no vote", locks: "until local timeout", who: "each shard alone", note: "No participant has voted, so none has promised anything. Each aborts on its own after a timeout.", cls: "is-ok" },
    voted: { a: "in doubt", b: "vote unknown to A", locks: "held: coordinator down", who: "only the coordinator", note: "A voted YES and is in doubt: B may have voted NO (abort is right) or YES (the coordinator may be about to commit). A can do nothing safe and keeps its row locks.", cls: "is-bad" },
    logged: { a: "in doubt", b: "in doubt", locks: "held: coordinator down", who: "only the coordinator", note: "The decision exists only on the coordinator's disk. Both shards are in doubt and hold their locks; every transaction touching those rows stalls behind them.", cls: "is-bad" },
    done: { a: "committed", b: "committed", locks: "released", who: "—", note: "Phase 2 reached everyone before the crash. Nothing is left to decide.", cls: "is-ok" },
  }[crash];
  if (!recover) return S;
  if (crash === "voted") return { ...S, a: "aborted", b: "aborted", locks: "released", note: "The recovering coordinator finds no decision in its log, so it aborts. A rolls back and releases its locks.", cls: "is-ok" };
  if (crash === "logged") return { ...S, a: "committed", b: "committed", locks: "released", note: "The recovering coordinator finds COMMIT in its log and resends phase 2 until both shards acknowledge.", cls: "is-ok" };
  return S;
}

registerWidget("ds-04-02-2pc", (root) => {
  const state = { crash: "logged", recover: false, pred: null };

  function render() {
    const cut = TPC_CUT[state.crash];
    const s = tpcState(state.crash, state.recover);
    const laneY = [40, 110, 180];

    const msgs = TPC_MSGS.map(([f, x1, t, x2, label, stage], i) => {
      if (stage > cut) return "";
      if (state.crash === "voted" && i === 3) return "";
      const y1 = laneY[f] + (f < t ? 6 : -6);
      const y2 = laneY[t] + (f < t ? -6 : 6);
      const k = t === 2 ? 0.7 : f === 2 ? 0.3 : 0.5;
      const mx = x1 + (x2 - x1) * k + 6;
      const my = y1 + (y2 - y1) * k;
      return `${ln(x1, y1, x2, y2, { sw: 1.2, marker: "ds-04-02-2pc-arr" })}${tx(mx, my, label, { size: 9.5, fill: "var(--ink-2)" })}`;
    }).join("");

    const logged = cut >= 4;
    const crashX = TPC_CRASH_X[state.crash];
    const svg = `
      <svg viewBox="0 0 800 210" role="img" aria-label="Two-phase commit messages between coordinator and two shards">
        <defs>
          <marker id="ds-04-02-2pc-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${["Coord.", "Shard A", "Shard B"].map((n, i) => `${tx(20, laneY[i] + 4, n, { bold: true, size: 10.5 })}${ln(100, laneY[i], 640, laneY[i], { stroke: "var(--rule-strong)", sw: 1 })}`).join("")}
        ${logged ? `<rect x="374" y="34" width="12" height="12" fill="var(--ink)"/>${tx(380, 24, "COMMIT logged", { anchor: "middle", size: 9.5, bold: true })}` : ""}
        ${state.crash === "voted" ? tx(330, 162, "B's vote: ?", { size: 9.5, fill: "var(--rubric)" }) : ""}
        ${msgs}
        ${crashX ? tx(crashX, 45, "✕", { anchor: "middle", size: 18, bold: true, fill: "var(--rubric)" }) : ""}
        ${tx(652, laneY[0] + 4, state.crash === "none" ? "done" : state.recover && state.crash !== "done" ? "recovered" : "crashed", { size: 10.5, fill: state.crash === "none" ? "var(--ok)" : "var(--rubric)" })}
        ${tx(652, laneY[1] + 4, s.a, { size: 10.5, fill: s.a === "in doubt" ? "var(--rubric)" : "var(--ink)" })}
        ${tx(652, laneY[2] + 4, s.b.length > 18 ? "?" : s.b, { size: 10.5, fill: s.b === "in doubt" ? "var(--rubric)" : "var(--ink)" })}
      </svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Shard A", s.a, s.a === "in doubt" ? "is-bad" : ""],
        ["Shard B", s.b, s.b === "in doubt" ? "is-bad" : ""],
        ["Row locks", s.locks, s.locks.startsWith("held") ? "is-bad" : ""],
        ["Can resolve", s.who],
      ])}
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    const pred = predict(
      "The coordinator logged <code>COMMIT</code> and crashed before phase 2. Shard A's timeout fires. What may A do?",
      [["commit", "Commit on its own"], ["abort", "Abort on its own"], ["wait", "Wait, holding locks"]],
      state.pred,
      "wait",
      "A voted YES, a promise it can't take back, and it can't see the decision. Committing could be wrong if B voted NO; aborting contradicts the logged COMMIT."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.08A</span>',
      "Two-Phase Commit: Coordinator Crash Points",
      detent("crash", TPC_CRASH, state.crash),
      toggle("recover", state.recover, "Coordinator recovers and reads its log"),
      body,
      pred
    );

    on(root, "crash", (v) => { state.crash = v; render(); });
    on(root, "tg", (_v, e) => { state.recover = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.crash = "logged"; state.recover = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.08B — An order saga and its compensations
   ========================================================================= */
const SAGA = {
  none: [
    { id: "T1", svc: "Orders", act: "create order PENDING", ok: true, orders: "PENDING", inv: "—", pay: "—" },
    { id: "T2", svc: "Inventory", act: "reserve 2 × A12", ok: true, orders: "PENDING", inv: "2 × A12 reserved", pay: "—" },
    { id: "T3", svc: "Payments", act: "charge card", ok: true, orders: "PENDING", inv: "2 × A12 reserved", pay: "charged" },
  ],
  t2: [
    { id: "T1", svc: "Orders", act: "create order PENDING", ok: true, orders: "PENDING", inv: "—", pay: "—" },
    { id: "T2", svc: "Inventory", act: "reserve 2 × A12", ok: false, orders: "PENDING", inv: "reserve failed", pay: "—" },
    { id: "C1", svc: "Orders", act: "mark order CANCELLED", ok: true, orders: "CANCELLED", inv: "reserve failed", pay: "—" },
  ],
  t3: [
    { id: "T1", svc: "Orders", act: "create order PENDING", ok: true, orders: "PENDING", inv: "—", pay: "—" },
    { id: "T2", svc: "Inventory", act: "reserve 2 × A12", ok: true, orders: "PENDING", inv: "2 × A12 reserved", pay: "—" },
    { id: "T3", svc: "Payments", act: "charge card", ok: false, orders: "PENDING", inv: "2 × A12 reserved", pay: "declined" },
    { id: "C2", svc: "Inventory", act: "release 2 reserved", ok: true, orders: "PENDING", inv: "released", pay: "declined" },
    { id: "C1", svc: "Orders", act: "mark order CANCELLED", ok: true, orders: "CANCELLED", inv: "released", pay: "declined" },
  ],
};

registerWidget("ds-04-02-saga", (root) => {
  const state = { fail: "t3", step: 2, pred: null };

  function render() {
    const seq = SAGA[state.fail];
    const st = Math.min(state.step, seq.length - 1);
    const cur = seq[st];

    const rows = seq
      .map((r, i) => {
        const y = 20 + i * 38;
        const done = i <= st;
        const comp = r.id.startsWith("C");
        const fill = !done ? "var(--bone)" : !r.ok ? "var(--rubric-soft)" : comp ? "var(--warn-soft)" : "var(--ok-soft)";
        const stroke = !done ? "var(--rule)" : !r.ok ? "var(--rubric)" : comp ? "var(--warn)" : "var(--ok)";
        return `${box(20, y, 400, 30, { fill, stroke, dash: !done })}${tx(32, y + 20, r.id, { bold: true, fill: done ? "var(--ink)" : "var(--slate)" })}${tx(70, y + 20, `${r.svc}: ${r.act}`, { size: 10.5, fill: done ? "var(--ink)" : "var(--slate)" })}${
          done ? tx(408, y + 20, r.ok ? "committed" : "failed", { anchor: "end", size: 10, fill: r.ok ? "var(--ink-2)" : "var(--rubric)" }) : ""
        }`;
      })
      .join("");

    const svcBox = (y, name, val) =>
      `${box(460, y, 310, 50)}${tx(472, y + 20, name, { size: 10, fill: "var(--slate)" })}${tx(472, y + 40, val, { bold: true })}`;

    const svg = `
      <svg viewBox="0 0 790 212" role="img" aria-label="Saga steps and each service's visible state">
        ${rows}
        ${svcBox(20, "Orders service", cur.orders)}
        ${svcBox(84, "Inventory service: SKU A12", cur.inv)}
        ${svcBox(148, "Payments service", cur.pay)}
      </svg>`;

    let note;
    let cls = "";
    if (cur.id === "T2" && cur.ok) { note = "T2 commits in Inventory right away. Other customers already see 2 fewer units of A12: a saga has no isolation."; cls = "is-warn"; }
    else if (!cur.ok) { note = `${cur.id} fails. The saga now runs compensations for the committed steps, newest first.`; cls = "is-bad"; }
    else if (cur.id === "C2") { note = "C2 releases the reservation. It is a new forward action, not a rollback, and must be idempotent because it may be retried."; cls = "is-warn"; }
    else if (cur.id === "C1") { note = "C1 marks the order CANCELLED. The saga ends all-compensated: eventual atomicity, not isolation."; cls = "is-ok"; }
    else if (cur.id === "T3") { note = "All three local transactions committed: the saga ends all-done."; cls = "is-ok"; }
    else note = "T1 commits in Orders: the order exists as PENDING, an intermediate state designed to be safe to observe.";

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${esc(note)}</div>`;

    const pred = predict(
      "T1 and T2 committed, then T3 (charge card) is declined. Which compensations run, in what order?",
      [["c1c2", "C1, then C2"], ["c2c1", "C2, then C1"], ["c3", "C3 only"]],
      state.pred,
      "c2c1",
      "Compensations undo committed steps in reverse: release the reservation (C2), then cancel the order (C1). T3 never committed, so it has nothing to undo."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.08B</span>',
      "Order Saga With Compensations",
      detent("fail", [["none", "All succeed"], ["t2", "T2 fails"], ["t3", "T3 fails"]], state.fail),
      detent("st", seq.map((r, i) => [i, r.id]), st),
      body,
      pred
    );

    on(root, "fail", (v) => { state.fail = v; state.step = 0; render(); });
    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "pred", (v) => { state.pred = v; state.fail = "t3"; state.step = 4; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.08C — Dual write vs. transactional outbox
   ========================================================================= */
const OUTBOX_CRASH = {
  dual: [["none", "No crash"], ["between", "Crash between writes"], ["pubfirst", "Publish first, crash"]],
  outbox: [["none", "No crash"], ["intx", "Crash inside tx"], ["relay", "Relay crash before mark"]],
};

function outboxState(mode, crash, dedup) {
  if (mode === "dual") {
    if (crash === "none") return { status: "PAID", outbox: "", kafka: ["OrderPaid 981"], ship: "ships once", note: "Both calls happened. Nothing went wrong this time, but nothing made the pair atomic.", cls: "is-warn" };
    if (crash === "between") return { status: "PAID", outbox: "", kafka: [], ship: "never ships", note: "The process crashed after the UPDATE and before publish. The database says paid; no event exists, so the order never ships.", cls: "is-bad" };
    return { status: "not PAID", outbox: "", kafka: ["OrderPaid 981"], ship: "ships unpaid order", note: "Reversing the order flips the failure: an OrderPaid event for a payment the database never recorded.", cls: "is-bad" };
  }
  if (crash === "none") return { status: "PAID", outbox: "e-5531: sent", kafka: ["e-5531"], ship: "ships once", note: "UPDATE and INSERT commit in one local transaction. The relay publishes e-5531 and marks it sent.", cls: "is-ok" };
  if (crash === "intx") return { status: "not PAID", outbox: "(no row)", kafka: [], ship: "nothing to ship", note: "The crash came before COMMIT, so neither row exists. State and event stay consistent, and the request can be retried.", cls: "is-ok" };
  return {
    status: "PAID",
    outbox: "e-5531: sent",
    kafka: ["e-5531", "e-5531"],
    ship: dedup ? "ships once" : "ships twice",
    note: dedup
      ? "The relay published e-5531, crashed before marking it, and published it again on restart. Consumers drop the second copy by event_id."
      : "The relay's restart published e-5531 a second time, and a consumer that doesn't deduplicate acts on it twice. Delivery is at least once.",
    cls: dedup ? "is-ok" : "is-warn",
  };
}

registerWidget("ds-04-02-outbox", (root) => {
  const state = { mode: "outbox", crash: "relay", dedup: true, pred: null };

  function render() {
    const s = outboxState(state.mode, state.crash, state.dedup);
    const dual = state.mode === "dual";
    const bad = s.cls === "is-bad";

    const kafka = s.kafka.length
      ? s.kafka.map((r, i) => `${box(612, 50 + i * 26, 166, 22, { fill: i > 0 ? "var(--warn-soft)" : "var(--bone)", stroke: i > 0 ? "var(--warn)" : "var(--rule)", sw: 1 })}${tx(620, 65 + i * 26, `${i}: ${r}`, { size: 10 })}`).join("")
      : tx(620, 66, "(empty)", { size: 10, fill: "var(--slate)" });

    const svg = `
      <svg viewBox="0 0 790 210" role="img" aria-label="Service, database, relay, Kafka topic, and shipping consumer">
        <defs>
          <marker id="ds-04-02-outbox-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${box(20, 60, 130, 60)}
        ${tx(85, 85, "checkout", { anchor: "middle", bold: true })}
        ${tx(85, 105, "service", { anchor: "middle", size: 10, fill: "var(--slate)" })}
        ${ln(150, 90, 188, 90, { marker: "ds-04-02-outbox-arr" })}

        ${box(190, 30, 240, 120, { fill: bad ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: bad ? "var(--rubric)" : "var(--rule-strong)" })}
        ${tx(202, 52, "database", { bold: true })}
        ${tx(202, 80, `orders 981: ${s.status}`, { size: 10.5 })}
        ${dual ? tx(202, 108, "no outbox table", { size: 10.5, fill: "var(--slate)" }) : tx(202, 108, `outbox ${s.outbox}`, { size: 10.5 })}

        ${
          dual
            ? `<path d="M85 60 L85 14 L690 14 L690 26" fill="none" stroke="var(--ink)" stroke-width="1.3" marker-end="url(#ds-04-02-outbox-arr)"/>${tx(400, 10, "kafka.publish (separate call)", { anchor: "middle", size: 9.5 })}`
            : `${ln(430, 90, 468, 90, { marker: "ds-04-02-outbox-arr" })}${box(470, 60, 110, 60)}${tx(525, 85, "relay", { anchor: "middle", bold: true })}${tx(525, 105, "polls outbox", { anchor: "middle", size: 10, fill: "var(--slate)" })}${ln(580, 90, 598, 90, { marker: "ds-04-02-outbox-arr" })}`
        }

        ${box(600, 28, 186, 110)}
        ${tx(612, 44, "Kafka: orders", { bold: true, size: 10.5 })}
        ${kafka}
        ${ln(693, 138, 693, 158, { marker: "ds-04-02-outbox-arr" })}
        ${box(600, 160, 186, 44, { fill: s.ship.includes("once") || s.ship.startsWith("nothing") ? "var(--ok-soft)" : "var(--rubric-soft)", stroke: s.ship.includes("once") || s.ship.startsWith("nothing") ? "var(--ok)" : "var(--rubric)" })}
        ${tx(612, 186, `shipping: ${s.ship}`, { size: 10 })}
      </svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    const pred = predict(
      "Outbox mode: the relay publishes e-5531, crashes before marking the row sent, and restarts. What lands in Kafka?",
      [["once", "e-5531 once"], ["twice", "e-5531 twice"], ["none", "Nothing"]],
      state.pred,
      "twice",
      "The row is still unmarked, so the restarted relay publishes it again. The outbox makes state and event atomic; delivery stays at least once, and consumers dedup by event_id."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.08C</span>',
      "Dual Write vs. Transactional Outbox",
      detent("mode", [["dual", "Dual write"], ["outbox", "Outbox"]], state.mode),
      `${detent("crash", OUTBOX_CRASH[state.mode], state.crash)}${dual ? "" : toggle("dedup", state.dedup, "Consumers dedup by event_id")}`,
      body,
      pred
    );

    on(root, "mode", (v) => { state.mode = v; state.crash = "none"; render(); });
    on(root, "crash", (v) => { state.crash = v; render(); });
    on(root, "tg", (_v, e) => { state.dedup = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "outbox"; state.crash = "relay"; render(); });
  }

  render();
});

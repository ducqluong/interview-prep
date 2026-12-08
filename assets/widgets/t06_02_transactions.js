import { registerWidget, esc } from "./widget_core.js";

/* Shared drawing helpers for this module's plates */
function tx(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${
    o.weight ? ` font-weight="${o.weight}"` : ""
  } fill="${o.fill || "var(--ink)"}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}>${esc(s)}</text>`;
}

function box(x, y, w, h, o = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${
    o.stroke || "var(--ink)"
  }" stroke-width="${o.sw || 1}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
}

function predictBar(picked, prompt, options, correct, why) {
  return `
    <div class="predict-bar">
      <div class="predict-row">
        <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
        <div class="detent-group">
          ${options
            .map(
              ([k, label]) =>
                `<button type="button" data-pred="${k}" class="${
                  picked === k ? (k === correct ? "is-active" : "is-rubric") : ""
                }">${esc(label)}</button>`
            )
            .join("")}
        </div>
      </div>
      ${
        picked
          ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${
              picked === correct ? "Correct — " : "Not quite — "
            }</strong>${why}</div>`
          : ""
      }
    </div>`;
}

function readout(k, v, cls = "") {
  return `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls}">${esc(v)}</div></div>`;
}

function stepper(step, n) {
  return `<div class="detent-group">
      <button type="button" data-nav="prev" ${step === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${step >= n - 1 ? "disabled" : ""}>Next</button>
      <button type="button" data-nav="reset">Reset</button>
    </div>`;
}

const KIND_FILL = {
  wait: ["var(--warn-soft)", "var(--warn)"],
  bad: ["var(--rubric-soft)", "var(--rubric)"],
  zero: ["var(--ok-soft)", "var(--ok)"],
  ok: ["var(--ok-soft)", "var(--ok)"],
  "": ["var(--bone-elevated)", "var(--ink)"],
};

/* =========================================================================
   Plate 06.03B — Anomaly × isolation level, traced
   ========================================================================= */
const ISO_LEVELS = [
  { k: "ru", label: "Read uncommitted", short: "RU" },
  { k: "rc", label: "Read committed", short: "RC" },
  { k: "si", label: "Snapshot isolation", short: "SI" },
  { k: "ser", label: "Serializable", short: "SER" },
];

const P = (note, out) => ({ status: "possible", note, out, cls: "is-bad" });
const S = (note, out, at, text, kind = "ok") => ({ status: "prevented", note, out, at, text, kind, cls: "is-ok" });

const DW_STOP = S(
  "Every level holds a row's write lock until commit, so B's write waits until A commits. B then overwrites both rows, and buyer and invoice agree.",
  "car and bill both go to one buyer",
  1,
  "waits for A's row lock",
  "wait"
);
const DR_RC = S("B reads only committed values, so its sum skips A's uncommitted debit.", "report uses committed data", 1, "sums committed values");
const DR_SNAP = S("B reads a snapshot of committed data; A's uncommitted debit is invisible to it.", "report uses committed data", 1, "sums committed values");
const RS_SNAP = S(
  "A reads both accounts from the snapshot taken when it started: 500 + 500 = 1,000, even though B committed in between.",
  "backup records 1,000",
  2,
  "snapshot: acct 2 = 500"
);
const LU_P = P(
  "Both read 100 and both wrote 20. The second write silently replaced the first: $160 left an account that held $100.",
  "$160 dispensed, balance says 20"
);
const WS_P = P(
  "Each transaction saw two doctors on call and updated only its own row. No row was written by both, so no write lock conflicted: nobody is on call.",
  "nobody on call"
);

const ANOMALIES = [
  {
    k: "dw",
    name: "Dirty write",
    steps: [
      ["A", "buyer = Alice"],
      ["B", "buyer = Bob"],
      ["B", "invoice.to = Bob"],
      ["A", "invoice.to = Alice"],
    ],
    levels: [DW_STOP, DW_STOP, DW_STOP, DW_STOP],
  },
  {
    k: "dr",
    name: "Dirty read",
    steps: [
      ["A", "debit account 1 by 100"],
      ["B", "SUM(balance)"],
      ["A", "credit fails: ROLLBACK"],
      ["B", "report the total"],
    ],
    levels: [
      P("B summed a debit that was later rolled back, so it reports a total that never existed.", "report total never existed"),
      DR_RC,
      DR_SNAP,
      DR_SNAP,
    ],
  },
  {
    k: "rs",
    name: "Read skew",
    steps: [
      ["A", "read acct 1: 500"],
      ["B", "move 100; commit"],
      ["A", "read acct 2: 600"],
    ],
    levels: [
      P("Every value A read was committed, but A saw account 1 before the transfer and account 2 after it: 500 + 600 = 1,100.", "backup records 1,100"),
      P("Every value A read was committed, but A saw account 1 before the transfer and account 2 after it: 500 + 600 = 1,100.", "backup records 1,100"),
      RS_SNAP,
      RS_SNAP,
    ],
  },
  {
    k: "ph",
    name: "Phantom",
    steps: [
      ["A", "check room 4: free"],
      ["B", "check room 4: free"],
      ["B", "INSERT booking; commit"],
      ["A", "INSERT booking; commit"],
    ],
    levels: [
      P("No existing row changed: a row matching A's query appeared after A checked. Both inserts commit and room 4 is double-booked.", "room 4 double-booked"),
      P("No existing row changed: a row matching A's query appeared after A checked. Both inserts commit and room 4 is double-booked.", "room 4 double-booked"),
      {
        status: "mostly prevented",
        note:
          "Re-running A's check would still show its snapshot, so reads never see the phantom. That does not save this trace: A inserts on a stale check, the two inserts touch different rows, both commit, and room 4 is double-booked. Stopping it takes serializable or a lock on the scanned range.",
        out: "reads stable, room still double-booked",
        cls: "is-warn",
      },
      S(
        "Each check is invalidated by the other's insert. Serializable aborts one (SSI) or deadlocks the range locks and aborts one (2PL); the retry sees B's booking and declines.",
        "one booking for room 4",
        3,
        "aborted: retry sees B",
        "bad"
      ),
    ],
  },
  {
    k: "lu",
    name: "Lost update",
    steps: [
      ["A", "read balance: 100"],
      ["B", "read balance: 100"],
      ["A", "write 20; commit"],
      ["B", "write 20; commit"],
    ],
    levels: [
      LU_P,
      LU_P,
      {
        status: "engine-dependent",
        note:
          "PostgreSQL's repeatable read sees the row changed after B's snapshot and aborts B. MySQL InnoDB's repeatable read writes against the latest committed row, so B's 20 lands and the update is lost.",
        out: "PostgreSQL aborts B; InnoDB loses it",
        cls: "is-warn",
        at: 3,
        text: "PG: abort · InnoDB: 20",
        kind: "wait",
      },
      S("Serializable aborts B (or makes it wait for A's lock). B's retry reads 20, and 20 < 80 declines the withdrawal.", "$80 dispensed once", 3, "aborts; retry reads 20", "bad"),
    ],
  },
  {
    k: "ws",
    name: "Write skew",
    steps: [
      ["A", "count on call: 2"],
      ["B", "count on call: 2"],
      ["A", "set Alice off call"],
      ["B", "set Bob off call"],
    ],
    levels: [
      WS_P,
      WS_P,
      P(
        "Each snapshot really shows two doctors on call, and the writes touch different rows, so snapshot isolation has no conflict to detect and commits both: nobody is on call.",
        "nobody on call"
      ),
      S(
        "SSI sees that each transaction read the row the other wrote, a dependency cycle, and aborts one with 40001. The retry counts one doctor and keeps Bob on call.",
        "Bob stays on call",
        3,
        "aborts with 40001",
        "bad"
      ),
    ],
  },
];

const STATUS_CELL = {
  prevented: ["prevented", "var(--ok-soft)", "var(--ok)"],
  possible: ["possible", "var(--rubric-soft)", "var(--rubric)"],
  "mostly prevented": ["mostly prevented", "var(--warn-soft)", "var(--warn)"],
  "engine-dependent": ["engine-dependent", "var(--warn-soft)", "var(--warn)"],
};

registerWidget("db-02-01-anomaly", (root) => {
  const state = { a: 5, lv: 1, predicted: null };

  function render() {
    const an = ANOMALIES[state.a];
    const cell = an.levels[state.lv];

    let lanes = tx(16, 63, "Txn A", { weight: 600 }) + tx(16, 117, "Txn B", { weight: 600 });
    an.steps.forEach(([lane, text], i) => {
      const x = 90 + i * 166;
      const y = lane === "A" ? 42 : 96;
      const altered = cell.at === i;
      const [fill, stroke] = altered ? KIND_FILL[cell.kind] : KIND_FILL[""];
      lanes += tx(x + 4, 32, `${i + 1}`, { size: 10, fill: "var(--slate)" });
      lanes += box(x, y, 156, 32, { fill, stroke, sw: altered ? 1.4 : 1 });
      lanes += tx(x + 8, y + 20, altered ? cell.text : text, { size: 10.5, weight: altered ? 600 : 400, fill: altered ? stroke : "var(--ink)" });
    });
    lanes += `<line x1="90" y1="86" x2="${90 + an.steps.length * 166 - 10}" y2="86" stroke="var(--rule)" stroke-dasharray="2 3"/>`;

    // Whole matrix, current cell outlined
    let mx = "";
    ISO_LEVELS.forEach((l, j) => {
      mx += tx(160 + j * 145 + 66, 172, l.label, { size: 10, anchor: "middle", weight: j === state.lv ? 700 : 400, fill: j === state.lv ? "var(--ink)" : "var(--slate)" });
    });
    ANOMALIES.forEach((a, i) => {
      const y = 180 + i * 22;
      mx += tx(16, y + 15, a.name, { size: 10.5, weight: i === state.a ? 700 : 400, fill: i === state.a ? "var(--ink)" : "var(--slate)" });
      a.levels.forEach((c, j) => {
        const [label, fill, stroke] = STATUS_CELL[c.status];
        const cur = i === state.a && j === state.lv;
        mx += box(160 + j * 145, y, 140, 20, { fill, stroke: cur ? "var(--ink)" : "var(--rule)", sw: cur ? 2 : 1 });
        mx += tx(160 + j * 145 + 70, y + 14, label, { size: 10, anchor: "middle", fill: stroke });
      });
    });

    const svg = `
      <svg viewBox="0 0 760 318" role="img" aria-label="Two-transaction interleaving and the anomaly-by-level matrix">
        ${lanes}
        ${mx}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.03B</span>
            <h4 class="lab-title">Which Level Stops Which Anomaly</h4>
          </div>
          <div class="detent-group">
            ${ISO_LEVELS.map((l, j) => `<button type="button" data-lv="${j}" class="${state.lv === j ? "is-active" : ""}">${esc(l.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${ANOMALIES.map((a, i) => `<button type="button" data-an="${i}" class="${state.a === i ? "is-active" : ""}">${esc(a.name)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout(`${an.name} at ${ISO_LEVELS[state.lv].short}`, cell.status, cell.cls === "is-ok" ? "is-ok" : cell.cls === "is-bad" ? "is-bad" : "is-warn")}
            ${readout("Outcome", cell.out)}
          </div>
          <div class="plate-note ${cell.cls}">${esc(cell.note)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Snapshot isolation, on-call doctors: both count 2 doctors, then each takes only itself off call. What happens?`,
          [
            ["both", "Both commit"],
            ["block", "B blocks on A's lock"],
            ["abort", "One aborts"],
          ],
          "both",
          `Each snapshot really shows two doctors, and the two writes touch different rows, so there is no lock conflict and nothing for snapshot isolation to detect. Nobody is left on call.`
        )}
      </div>`;

    root.querySelectorAll("[data-lv]").forEach((b) =>
      b.addEventListener("click", () => {
        state.lv = Number(b.dataset.lv);
        render();
      })
    );
    root.querySelectorAll("[data-an]").forEach((b) =>
      b.addEventListener("click", () => {
        state.a = Number(b.dataset.an);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.a = 5;
        state.lv = 2;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.03A — The $100 account: lost update and three targeted fixes
   ========================================================================= */
const LU_FIXES = {
  none: {
    label: "No fix",
    sql: "SELECT balance …; then UPDATE accounts SET balance = 20 …",
    steps: [
      ["A", "SELECT balance → 100", 100, 0, ""],
      ["B", "SELECT balance → 100", 100, 0, ""],
      ["A", "100 ≥ 80: UPDATE balance = 20", 20, 0, ""],
      ["B", "100 ≥ 80: UPDATE balance = 20", 20, 0, "bad"],
      ["A", "COMMIT; dispense $80", 20, 80, ""],
      ["B", "COMMIT; dispense $80", 20, 160, "bad"],
    ],
    note: "Both checks ran against 100 before either write. $160 left an account that held $100, and the stored balance claims 20 remains.",
  },
  atomic: {
    label: "Atomic write",
    sql: "UPDATE accounts SET balance = balance - 80 WHERE id = 1 AND balance >= 80;",
    steps: [
      ["A", "atomic UPDATE: 1 row → 20", 20, 0, ""],
      ["B", "atomic UPDATE: waits for row lock", 20, 0, "wait"],
      ["A", "COMMIT; dispense $80", 20, 80, ""],
      ["B", "re-check 20 ≥ 80: 0 rows", 20, 80, "zero"],
      ["B", "0 rows updated: decline", 20, 80, "ok"],
    ],
    note: "Read, check, and write happen in one statement under the row's write lock. B waits, then re-checks against 20 and matches zero rows.",
  },
  lock: {
    label: "FOR UPDATE",
    sql: "SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;",
    steps: [
      ["A", "SELECT … FOR UPDATE → 100", 100, 0, ""],
      ["B", "SELECT … FOR UPDATE: waits", 100, 0, "wait"],
      ["A", "UPDATE → 20; COMMIT; dispense", 20, 80, ""],
      ["B", "unblocks: reads 20", 20, 80, "ok"],
      ["B", "20 < 80: decline", 20, 80, "ok"],
    ],
    note: "The locking read takes the row's lock before the check, so B's read waits until A commits and then sees 20.",
  },
  cas: {
    label: "Compare-and-set",
    sql: "UPDATE accounts SET balance = 20, version = 8 WHERE id = 1 AND version = 7;",
    steps: [
      ["A", "SELECT → 100, version 7", 100, 0, ""],
      ["B", "SELECT → 100, version 7", 100, 0, ""],
      ["A", "SET 20, v8 WHERE v = 7: 1 row", 20, 0, ""],
      ["A", "COMMIT; dispense $80", 20, 80, ""],
      ["B", "SET 20, v8 WHERE v = 7: 0 rows", 20, 80, "zero"],
      ["B", "retry: reads 20, v8; decline", 20, 80, "ok"],
    ],
    note: "Nobody waits. A bumped the version, so B's conditional update matches zero rows, and B retries from a fresh read.",
  },
};

registerWidget("db-02-01-lostupdate", (root) => {
  const state = { fix: "none", step: 0, predicted: null };

  function render() {
    const f = LU_FIXES[state.fix];
    const n = f.steps.length;
    const st = Math.min(state.step, n - 1);
    const cur = f.steps[st];

    let rows = tx(56, 22, "Transaction A", { weight: 600, size: 10.5 }) + tx(332, 22, "Transaction B", { weight: 600, size: 10.5 });
    rows += tx(616, 22, "Account 1", { weight: 600, size: 10.5 });
    f.steps.forEach(([lane, text, , , kind], i) => {
      const y = 32 + i * 30;
      const x = lane === "A" ? 56 : 332;
      rows += tx(36, y + 17, String(i + 1), { anchor: "end", size: 10, fill: "var(--slate)" });
      if (i > st) {
        rows += box(x, y, 270, 24, { fill: "var(--bone)", stroke: "var(--rule)", dash: "3 3" });
        return;
      }
      const [fill, stroke] = KIND_FILL[kind];
      rows += box(x, y, 270, 24, { fill, stroke, sw: i === st ? 1.6 : 1 });
      rows += tx(x + 8, y + 16, text, { size: 10.5, weight: i === st ? 600 : 400, fill: kind ? stroke : "var(--ink)" });
    });
    const over = cur[3] > 100;
    rows += box(616, 32, 150, 84, { fill: "var(--bone-elevated)" });
    rows += tx(628, 52, "stored balance", { size: 10, fill: "var(--slate)" });
    rows += tx(628, 74, String(cur[2]), { size: 18, weight: 700 });
    rows += tx(628, 96, "dispensed", { size: 10, fill: "var(--slate)" });
    rows += tx(628, 110, `$${cur[3]}`, { size: 12, weight: 700, fill: over ? "var(--rubric)" : "var(--ink)" });

    const svg = `
      <svg viewBox="0 0 780 ${32 + 6 * 30}" role="img" aria-label="Two withdrawals interleaved step by step">
        ${rows}
      </svg>`;

    const last = st === n - 1;
    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.03A</span>
            <h4 class="lab-title">Two $80 Withdrawals from $100</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(LU_FIXES).map(([k, v]) => `<button type="button" data-fix="${k}" class="${state.fix === k ? "is-active" : ""}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          ${stepper(st, n)}
          <span class="lab-toggle">Step ${st + 1} of ${n}</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">SQL</span>
            <span>${esc(f.sql)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${last ? (over ? "is-bad" : "is-ok") : ""}">${esc(last ? f.note : `${cur[0] === "A" ? "Transaction A" : "Transaction B"}: ${cur[1]}`)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `With the atomic write, B's <code>UPDATE … WHERE id = 1 AND balance &gt;= 80</code> runs after A commits. What does it report?`,
          [
            ["neg", "1 row; balance −60"],
            ["zero", "0 rows updated"],
            ["dl", "Deadlock error"],
          ],
          "zero",
          `B waited on A's row lock, then evaluated <code>balance &gt;= 80</code> against the committed 20. The condition is false, so nothing changes and the app declines.`
        )}
      </div>`;

    root.querySelectorAll("[data-fix]").forEach((b) =>
      b.addEventListener("click", () => {
        state.fix = b.dataset.fix;
        state.step = 0;
        render();
      })
    );
    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.nav;
        if (a === "prev") state.step = Math.max(0, st - 1);
        else if (a === "next") state.step = Math.min(n - 1, st + 1);
        else state.step = 0;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.fix = "atomic";
        state.step = LU_FIXES.atomic.steps.length - 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.04A — Deadlock between two transfers, and lock ordering
   ========================================================================= */
const DL_MODES = {
  free: {
    label: "Any order",
    steps: [
      { code: "A: lock account 1 (X)", held: { 1: "A" }, waits: [], note: "A takes an exclusive lock on account 1." },
      { code: "B: lock account 2 (X)", held: { 1: "A", 2: "B" }, waits: [], note: "B, moving money the other way, starts with account 2." },
      { code: "A: lock account 2 → wait", held: { 1: "A", 2: "B" }, waits: [["A", 2]], note: "A needs account 2, which B holds, so A waits for B.", cls: "is-warn" },
      {
        code: "B: lock account 1 → wait",
        held: { 1: "A", 2: "B" },
        waits: [["A", 2], ["B", 1]],
        note: "B needs account 1, which A holds. A waits for B and B waits for A: neither can ever proceed.",
        cls: "is-bad",
      },
      {
        code: "Deadlock detected: abort B",
        held: { 1: "A", 2: "A" },
        waits: [],
        note: "The database finds the cycle in its waits-for graph and aborts B with a deadlock error. A gets account 2 and commits; the application must retry B.",
        cls: "is-warn",
      },
    ],
  },
  ordered: {
    label: "Ascending account_id",
    steps: [
      { code: "A: lock account 1 (X)", held: { 1: "A" }, waits: [], note: "Both transfers lock the lower id first. A takes account 1." },
      { code: "B: lock account 1 → wait", held: { 1: "A" }, waits: [["B", 1]], note: "B also starts with account 1, so it waits before holding anything.", cls: "is-warn" },
      { code: "A: lock account 2 (X)", held: { 1: "A", 2: "A" }, waits: [["B", 1]], note: "Account 2 is free: no one can hold a higher id while waiting for a lower one." },
      { code: "A: COMMIT, release both", held: { 1: "B" }, waits: [], note: "A commits and releases its locks; B is granted account 1." },
      { code: "B: lock account 2, COMMIT", held: { 1: "B", 2: "B" }, waits: [], note: "B finishes. The second transfer simply waited; nothing was aborted.", cls: "is-ok" },
    ],
  },
};

const DL_GEOM = {
  A: { 1: [160, 104, 280, 50], 2: [160, 116, 280, 170] },
  B: { 1: [520, 104, 400, 50], 2: [520, 116, 400, 170] },
};

registerWidget("db-02-02-deadlock", (root) => {
  const state = { mode: "free", step: 0, predicted: null };

  function render() {
    const m = DL_MODES[state.mode];
    const n = m.steps.length;
    const st = Math.min(state.step, n - 1);
    const s = m.steps[st];
    const wf = s.waits.map(([t, acct]) => [t, s.held[acct]]).filter(([, h]) => h);
    const cycle = wf.length === 2 && wf[0][0] === wf[1][1] && wf[1][0] === wf[0][1];

    let edges = "";
    Object.entries(s.held).forEach(([acct, t]) => {
      const [x1, y1, x2, y2] = DL_GEOM[t][acct];
      edges += `<line x1="${x2}" y1="${y2}" x2="${x1}" y2="${y1}" stroke="var(--ok)" stroke-width="2"/>`;
      edges += tx((x1 + x2) / 2, (y1 + y2) / 2 - 6, "holds X", { anchor: "middle", size: 10, weight: 600, fill: "var(--ok)" });
    });
    s.waits.forEach(([t, acct]) => {
      const [x1, y1, x2, y2] = DL_GEOM[t][acct];
      edges += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--rubric)" stroke-width="1.6" stroke-dasharray="5 3" marker-end="url(#db-02-02-deadlock-arr)"/>`;
      edges += tx((x1 + x2) / 2, (y1 + y2) / 2 + 16, "waits", { anchor: "middle", size: 10, weight: 600, fill: "var(--rubric)" });
    });

    const txnBox = (name, x) => {
      const aborted = state.mode === "free" && st === 4 && name === "B";
      return (
        box(x, 92, 120, 36, { fill: aborted ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: aborted ? "var(--rubric)" : "var(--ink)", sw: 1.3 }) +
        tx(x + 60, 115, aborted ? "Txn B: aborted" : `Txn ${name}`, { anchor: "middle", weight: 700, fill: aborted ? "var(--rubric)" : "var(--ink)" })
      );
    };
    const acctBox = (id, y) =>
      box(280, y, 120, 36, { fill: "var(--bone-recessed)" }) + tx(340, y + 23, `account ${id}`, { anchor: "middle", weight: 600 });

    const svg = `
      <svg viewBox="0 0 680 210" role="img" aria-label="Two transactions, two account rows, lock and wait edges">
        <defs>
          <marker id="db-02-02-deadlock-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${edges}
        ${txnBox("A", 40)}
        ${txnBox("B", 520)}
        ${acctBox(1, 26)}
        ${acctBox(2, 152)}
      </svg>`;

    const wfText = wf.length ? wf.map(([a, b]) => `${a} → ${b}`).join(", ") + (cycle ? " (cycle)" : "") : "empty";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.04A</span>
            <h4 class="lab-title">Opposite Transfers: Deadlock and Lock Ordering</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(DL_MODES).map(([k, v]) => `<button type="button" data-mode="${k}" class="${state.mode === k ? "is-active" : ""}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          ${stepper(st, n)}
          <span class="lab-toggle">Step ${st + 1} of ${n}</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${st + 1}</span>
            <span>${esc(s.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Waits-for graph", wfText, cycle ? "is-bad" : "")}
          </div>
          <div class="plate-note ${s.cls || ""}">${esc(s.note)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Any order, step 4: A waits for B and B waits for A. What does the database do?`,
          [
            ["forever", "Both wait forever"],
            ["abort", "Detects the cycle, aborts one"],
            ["grant", "Grants B account 1"],
          ],
          "abort",
          `It keeps a waits-for graph, finds the cycle A → B → A, and aborts one transaction with a deadlock error that the application retries.`
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.nav;
        if (a === "prev") state.step = Math.max(0, st - 1);
        else if (a === "next") state.step = Math.min(n - 1, st + 1);
        else state.step = 0;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "free";
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.04B — MVCC visibility (xmin/xmax) and what VACUUM may remove
   ========================================================================= */
const MV_VERSIONS = [
  { v: "v1", balance: 150, xmin: 90, xmax: 120 },
  { v: "v2", balance: 50, xmin: 120, xmax: null },
];
const MV_READERS = {
  checkout: { label: "Checkout", sub: "snapshot: 120 committed", committed: new Set([90, 120]) },
  dashboard: { label: "Dashboard", sub: "snapshot: 120 not committed", committed: new Set([90]) },
};

registerWidget("db-02-02-mvcc", (root) => {
  const state = { reader: "dashboard", open: true, predicted: null };

  function render() {
    const r = MV_READERS[state.reader];
    const checks = MV_VERSIONS.map((ver) => {
      const r1 = r.committed.has(ver.xmin);
      const r2 = ver.xmax === null || !r.committed.has(ver.xmax);
      return { r1, r2, vis: r1 && r2 };
    });
    const seen = MV_VERSIONS[checks.findIndex((c) => c.vis)];

    const readerY = { checkout: 50, dashboard: 130 };
    const rowY = [50, 130];
    let svgBody = "";
    Object.entries(MV_READERS).forEach(([k, rd]) => {
      const sel = k === state.reader;
      svgBody += box(20, readerY[k], 200, 44, { fill: sel ? "var(--bone-elevated)" : "var(--bone)", stroke: sel ? "var(--ink)" : "var(--rule)", sw: sel ? 1.5 : 1 });
      svgBody += tx(32, readerY[k] + 18, rd.label, { weight: 700, fill: sel ? "var(--ink)" : "var(--slate)" });
      svgBody += tx(32, readerY[k] + 34, rd.sub, { size: 10, fill: sel ? "var(--ink-2)" : "var(--slate)" });
    });

    const cols = [
      ["version", 280],
      ["balance", 350],
      ["xmin", 425],
      ["xmax", 485],
      ["rule 1", 545],
      ["rule 2", 610],
      ["result", 680],
    ];
    cols.forEach(([h, x]) => (svgBody += tx(x, 34, h, { size: 10, weight: 600, fill: "var(--slate)" })));
    MV_VERSIONS.forEach((ver, i) => {
      const c = checks[i];
      const y = rowY[i];
      svgBody += box(268, y, 494, 44, { fill: c.vis ? "var(--ok-soft)" : "var(--bone)", stroke: c.vis ? "var(--ok)" : "var(--rule-strong)", sw: c.vis ? 1.5 : 1 });
      svgBody += tx(280, y + 27, ver.v, { weight: 700 });
      svgBody += tx(350, y + 27, String(ver.balance), { weight: 600 });
      svgBody += tx(425, y + 27, String(ver.xmin));
      svgBody += tx(485, y + 27, ver.xmax === null ? "—" : String(ver.xmax));
      svgBody += tx(545, y + 27, c.r1 ? "pass" : "fail", { weight: 600, fill: c.r1 ? "var(--ok)" : "var(--rubric)" });
      svgBody += tx(610, y + 27, c.r2 ? "pass" : "fail", { weight: 600, fill: c.r2 ? "var(--ok)" : "var(--rubric)" });
      svgBody += tx(680, y + 27, c.vis ? "visible" : "hidden", { weight: 700, fill: c.vis ? "var(--ok)" : "var(--slate)" });
    });
    const vi = checks.findIndex((c) => c.vis);
    svgBody += `<path d="M220 ${readerY[state.reader] + 22} C244 ${readerY[state.reader] + 22} 244 ${rowY[vi] + 22} 264 ${rowY[vi] + 22}" fill="none" stroke="var(--ok)" stroke-width="1.6" marker-end="url(#db-02-02-mvcc-arr)"/>`;

    const vacOk = !state.open;
    svgBody += box(268, 186, 494, 28, { fill: vacOk ? "var(--ok-soft)" : "var(--warn-soft)", stroke: vacOk ? "var(--ok)" : "var(--warn)" });
    svgBody += tx(280, 204, vacOk ? "VACUUM: v1 removable" : "VACUUM: v1 pinned by the open dashboard", { size: 10.5, weight: 600, fill: vacOk ? "var(--ok)" : "var(--warn)" });

    const svg = `
      <svg viewBox="0 0 780 224" role="img" aria-label="Two row versions with xmin and xmax, and which version each snapshot sees">
        <defs>
          <marker id="db-02-02-mvcc-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${svgBody}
      </svg>`;

    const note =
      state.reader === "dashboard"
        ? "For the dashboard, txn 120 is not committed. v1's creator 90 is committed and its deleter 120 is not, so v1 is visible; v2's creator 120 is not, so v2 is hidden. The dashboard reads 150 for its whole run, with no read lock."
        : "For checkout, txn 120 is committed. v1's deleter 120 is committed, so v1 is hidden; v2's creator 120 is committed and it has no deleter, so v2 is visible: 50.";
    const vacNote = state.open
      ? " v1 cannot be vacuumed while the dashboard, or any snapshot older than txn 120, is still running."
      : " With no snapshot left that treats 120 as uncommitted, no one can see v1, and VACUUM may remove it.";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.04B</span>
            <h4 class="lab-title">Snapshot Visibility: Txn 120 Sets Balance 150 → 50</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(MV_READERS).map(([k, v]) => `<button type="button" data-rd="${k}" class="${state.reader === k ? "is-active" : ""}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-open ${state.open ? "checked" : ""}>Dashboard transaction still open</label>
          <span class="lab-toggle">rule 1: xmin committed · rule 2: xmax empty or not committed</span>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout(`${MV_READERS[state.reader].label} reads`, `balance = ${seen.balance} (${seen.v})`, "is-ok")}
            ${readout("Dead versions pinned", state.open ? "v1" : "none", state.open ? "is-warn" : "is-ok")}
          </div>
          <div class="plate-note ${state.open ? "is-warn" : "is-ok"}">${esc(note + vacNote)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Txn 120 commits while the dashboard is still running. What does the dashboard's next read of account 1 return?`,
          [
            ["150", "150"],
            ["50", "50"],
            ["block", "Blocks until 120 ends"],
          ],
          "150",
          `Visibility is judged against the snapshot taken at the dashboard's start, where 120 is not committed. 120 committing later changes nothing for that snapshot, and readers never wait on writers.`
        )}
      </div>`;

    root.querySelectorAll("[data-rd]").forEach((b) =>
      b.addEventListener("click", () => {
        state.reader = b.dataset.rd;
        render();
      })
    );
    root.querySelector("[data-open]")?.addEventListener("change", (e) => {
      state.open = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.reader = "dashboard";
        state.open = true;
        render();
      })
    );
  }

  render();
});

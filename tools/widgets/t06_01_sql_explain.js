import { registerWidget, esc } from "./widget_core.js";

/* Shared compact helpers for Track 06 Lesson 03 (SQL Patterns & EXPLAIN ANALYZE) */
function tx(x, y, s, o = {}) {
  const anchor = o.anchor ? ` text-anchor="${o.anchor}"` : "";
  const weight = o.bold ? ' font-weight="600"' : "";
  return `<text x="${x}" y="${y}"${anchor} font-family="var(--font-mono)" font-size="${o.size || 11}"${weight} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}

function rc(x, y, w, h, o = {}) {
  const dash = o.dash ? ' stroke-dasharray="4 3"' : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--ink)"}" stroke-width="${o.sw || 1}"${dash}/>`;
}

function detent(attr, items, cur) {
  return `<div class="detent-group">${items
    .map(
      ([k, label]) =>
        `<button type="button" data-${attr}="${k}" class="${String(cur) === k ? "is-active" : ""}">${esc(label)}</button>`
    )
    .join("")}</div>`;
}

function readout(cells) {
  return `<div class="readout-grid">${cells
    .map(
      ([k, v, cls]) =>
        `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`
    )
    .join("")}</div>`;
}

function predictBar(pred, prompt, options, correct, why) {
  const btns = options
    .map(
      ([k, label]) =>
        `<button type="button" data-pred="${k}" class="${pred === k ? (k === correct ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`
    )
    .join("");
  const ok = pred === correct;
  const verdict = pred
    ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${why}</div>`
    : "";
  return `<div class="predict-bar"><div class="predict-row"><div class="predict-prompt"><strong>Predict</strong>${prompt}</div><div class="detent-group">${btns}</div></div>${verdict}</div>`;
}

function bind(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((el) => {
    const isBox = el.tagName === "INPUT";
    el.addEventListener(isBox ? "change" : "click", () => fn(isBox ? el.checked : el.dataset[attr]));
  });
}

/* =========================================================================
   Plate 06.09A — Window Function Partitions & Tie-Rank Explorer
   ========================================================================= */
const WIN_ROWS = [
  { uid: 1, id: 981, date: "Nov 20", cents: 5000, tie: true },
  { uid: 1, id: 982, date: "Nov 21", cents: 5000, tie: true },
  { uid: 1, id: 983, date: "Nov 22", cents: 3000, tie: false },
  { uid: 2, id: 990, date: "Nov 20", cents: 4200, tie: false },
];

const WIN_META = {
  row_number: {
    label: "ROW_NUMBER()",
    col: "rn",
    order: "ORDER BY total_cents DESC, id ASC",
    partVals: ["1", "2", "3", "1"],
    globVals: ["1", "2", "4", "3"],
    notePart:
      "<code>ROW_NUMBER()</code> assigns strictly unique numbers inside each <code>user_id</code> partition (<code>1, 2, 3</code> for user 1; resets to <code>1</code> for user 2). Adding <code>id ASC</code> breaks the <code>5000</code> tie deterministically.",
    noteGlob:
      "Without <code>PARTITION BY user_id</code>, all 4 rows form one window ordered by <code>total_cents DESC</code>, so user 2's <code>4200</code> order gets rank <code>3</code> globally.",
  },
  rank: {
    label: "RANK()",
    col: "rnk",
    order: "ORDER BY total_cents DESC",
    partVals: ["1", "1", "3", "1"],
    globVals: ["1", "1", "4", "3"],
    notePart:
      "<code>RANK()</code> gives both <code>5000</code> rows rank <code>1</code> and <strong>skips</strong> <code>2</code>, assigning rank <code>3</code> to <code>3000</code>.",
    noteGlob:
      "Globally, the two <code>5000</code> orders tie at rank <code>1</code>, rank <code>2</code> is skipped, user 2's <code>4200</code> gets <code>3</code>, and <code>3000</code> gets <code>4</code>.",
  },
  dense_rank: {
    label: "DENSE_RANK()",
    col: "drnk",
    order: "ORDER BY total_cents DESC",
    partVals: ["1", "1", "2", "1"],
    globVals: ["1", "1", "3", "2"],
    notePart:
      "<code>DENSE_RANK()</code> ties both <code>5000</code> rows at <code>1</code> with <strong>no gaps</strong>, so <code>3000</code> gets rank <code>2</code>.",
    noteGlob:
      "Globally, <code>5000</code> ties at <code>1</code>, <code>4200</code> gets <code>2</code>, and <code>3000</code> gets <code>3</code>—no rank numbers skipped.",
  },
  lag: {
    label: "LAG()",
    col: "prev_cents",
    order: "ORDER BY created_at",
    partVals: ["NULL", "5000", "5000", "NULL"],
    globVals: ["NULL", "5000", "4200", "5000"],
    notePart:
      "<code>LAG(total_cents)</code> reads the previous row in the same partition without a self-join. Both user 1's and user 2's first rows return <code>NULL</code>.",
    noteGlob:
      "Without <code>PARTITION BY</code>, <code>LAG()</code> crosses user boundaries—user 2's first order peeks at user 1's prior row!",
  },
  rsum: {
    label: "Running SUM",
    col: "running_cents",
    order: "ORDER BY created_at",
    partVals: ["5000", "10000", "13000", "4200"],
    globVals: ["5000", "10000", "17200", "14200"],
    notePart:
      "<code>SUM(total_cents) OVER (PARTITION BY user_id ORDER BY created_at)</code> accumulates per user and resets to <code>4200</code> for user 2.",
    noteGlob:
      "Without <code>PARTITION BY</code>, the running total accumulates across all users instead of resetting per user.",
  },
};

registerWidget("db-01-03-window", (root) => {
  const state = { fn: "rank", partitioned: true, predicted: null };

  function render() {
    const m = WIN_META[state.fn];
    const vals = state.partitioned ? m.partVals : m.globVals;
    const partClause = state.partitioned ? "PARTITION BY user_id " : "";
    const sqlLine = `${m.label === "Running SUM" ? "SUM(total_cents)" : m.label} OVER (${partClause}${m.order})`;

    const rowsSvg = WIN_ROWS.map((r, i) => {
      const y = 44 + i * 32 + (state.partitioned && i === 3 ? 12 : 0);
      const isTieHighlight = r.tie && (state.fn === "rank" || state.fn === "dense_rank" || state.fn === "row_number");
      const outFill = vals[i] === "NULL" ? "var(--warn-soft)" : isTieHighlight ? "var(--ok-soft)" : "var(--bone-recessed)";
      const outStroke = vals[i] === "NULL" ? "var(--warn)" : isTieHighlight ? "var(--ok)" : "var(--rule-strong)";
      return `
        ${rc(18, y, 520, 26, { fill: "var(--bone-elevated)", stroke: "var(--rule)" })}
        ${tx(32, y + 17, `user=${r.uid}`, { fill: r.uid === 1 ? "var(--ink)" : "var(--slate)", bold: true })}
        ${tx(114, y + 17, `id=${r.id}`, { fill: "var(--slate)" })}
        ${tx(198, y + 17, r.date, { fill: "var(--slate)" })}
        ${tx(286, y + 17, `total=${r.cents}`, { fill: isTieHighlight ? "var(--ok)" : "var(--ink)", bold: isTieHighlight })}
        ${rc(548, y, 114, 26, { fill: outFill, stroke: outStroke, sw: 1.2 })}
        ${tx(605, y + 17, vals[i], { anchor: "middle", bold: true, fill: vals[i] === "NULL" ? "var(--warn)" : "var(--ink)" })}
      `;
    }).join("");

    const partBoxes = state.partitioned
      ? `${rc(10, 38, 660, 104, { fill: "none", stroke: "var(--ink)", dash: true })}
         ${tx(18, 32, "PARTITION: user_id = 1 (3 rows)", { size: 10, fill: "var(--slate)", bold: true })}
         ${rc(10, 148, 660, 38, { fill: "none", stroke: "var(--slate)", dash: true })}
         ${tx(18, 198, "PARTITION: user_id = 2 (1 row — window resets)", { size: 10, fill: "var(--slate)", bold: true })}`
      : `${rc(10, 38, 660, 138, { fill: "none", stroke: "var(--rubric)", dash: true })}
         ${tx(18, 32, "SINGLE GLOBAL WINDOW (all 4 rows combined)", { size: 10, fill: "var(--rubric)", bold: true })}`;

    const svg = `
      <svg viewBox="0 0 680 208" role="img" aria-label="Window function partitions and computed output column">
        ${tx(605, 32, m.col, { anchor: "middle", size: 10.5, bold: true, fill: "var(--rubric)" })}
        ${partBoxes}
        ${rowsSvg}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.09A</span>
            <h4 class="lab-title">Window Function Partitions &amp; Tie Ranks</h4>
          </div>
          <div class="lab-controls">
            ${detent(
              "fn",
              [
                ["row_number", "ROW_NUMBER"],
                ["rank", "RANK"],
                ["dense_rank", "DENSE_RANK"],
                ["lag", "LAG"],
                ["rsum", "Running SUM"],
              ],
              state.fn
            )}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-part${state.partitioned ? " checked" : ""}>PARTITION BY user_id</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">WINDOW</span><span>${esc(sqlLine)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${state.partitioned ? "is-ok" : "is-warn"}">${state.partitioned ? m.notePart : m.noteGlob}</div>
        </div>
        ${predictBar(
          state.predicted,
          "For user 1's orders (<code>5000, 5000, 3000</code>), what value does <code>RANK()</code> assign to the <code>3000</code> row?",
          [
            ["2", "2"],
            ["3", "3"],
          ],
          "3",
          "<code>RANK()</code> ties the two <code>5000</code> rows at <code>1</code> and skips <code>2</code>, giving <code>3000</code> rank <code>3</code>. Use <code>DENSE_RANK()</code> if you want <code>2</code> with no gap."
        )}
      </div>`;

    bind(root, "fn", (v) => {
      state.fn = v;
      render();
    });
    bind(root, "part", (checked) => {
      state.partitioned = checked;
      render();
    });
    bind(root, "pred", (v) => {
      state.predicted = v;
      state.fn = "rank";
      state.partitioned = true;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 06.09B — Reading EXPLAIN (ANALYZE, BUFFERS): Estimates vs. Loops
   ========================================================================= */
const PLAN_SCENARIOS = {
  healthy: {
    label: "Healthy Index Join",
    parent: "Nested Loop",
    outer: "Index Scan on users",
    outerEst: "est=1  act=1  loops=1",
    inner: "Index Scan on orders",
    innerEst: "est=18  act=18  loops=1",
    perLoop: "0.215 ms",
    loops: "1",
    totalTime: "0.285 ms",
    buffers: "hit=58  read=3",
    heapFetches: "N/A (Index Scan)",
    status: "is-ok",
    tone: "ok",
    note: "Estimated rows match actual rows (<code>1</code> and <code>18</code>) and the inner scan runs only once (<code>loops=1</code>). Almost all 8 KB pages came from RAM (<code>shared hit=58</code>).",
  },
  blowup: {
    label: "Stale Stats Blowup",
    parent: "Nested Loop (WRONG PLAN)",
    outer: "Seq Scan on users (stale stats)",
    outerEst: "est=1  act=200,000  loops=1",
    inner: "Index Scan on orders",
    innerEst: "est=1  act=1  loops=200,000",
    perLoop: "0.050 ms",
    loops: "200,000",
    totalTime: "10,040 ms",
    buffers: "hit=620,100  read=19,400",
    heapFetches: "N/A (200k probes)",
    status: "is-bad",
    tone: "bad",
    note: "Because stats were stale, the planner expected <code>1</code> user instead of <code>200,000</code> and chose a <code>Nested Loop</code>. The inner <code>0.05 ms</code> scan looks tiny until multiplied by <code>loops=200,000</code> = <strong>10 seconds</strong>. Run <code>ANALYZE</code> so the planner switches to a <code>Hash Join</code>.",
  },
  vacuum: {
    label: "Index Only + Heap Fetches",
    parent: "Index Only Scan on orders",
    outer: "Covering index (user_id, created_at)",
    outerEst: "est=5000  act=5000  loops=1",
    inner: "Visibility Map miss → Heap Fetches",
    innerEst: "Heap Fetches: 4,820 / 5,000",
    perLoop: "41.2 ms",
    loops: "1",
    totalTime: "41.4 ms",
    buffers: "hit=1,120  read=3,940",
    heapFetches: "4,820 (VACUUM behind)",
    status: "is-warn",
    tone: "warn",
    note: "An <code>Index Only Scan</code> still visits the table heap whenever pages aren't marked all-visible in PostgreSQL's visibility map. Running <code>VACUUM</code> clears those <code>Heap Fetches</code> to <code>0</code> and cuts latency by ~10×.",
  },
};

registerWidget("db-01-03-explain", (root) => {
  const state = { sc: "blowup", predicted: null };

  function render() {
    const s = PLAN_SCENARIOS[state.sc];
    const accent = s.tone === "ok" ? "var(--ok)" : s.tone === "warn" ? "var(--warn)" : "var(--rubric)";
    const soft = s.tone === "ok" ? "var(--ok-soft)" : s.tone === "warn" ? "var(--warn-soft)" : "var(--rubric-soft)";

    const svg = `
      <svg viewBox="0 0 680 186" role="img" aria-label="EXPLAIN ANALYZE plan tree showing estimated vs actual rows and loops">
        <!-- Parent node -->
        ${rc(160, 12, 360, 44, { fill: soft, stroke: accent, sw: 1.3 })}
        ${tx(340, 31, s.parent, { anchor: "middle", bold: true, fill: accent })}
        ${tx(340, 47, `Total Execution: ${s.totalTime}`, { anchor: "middle", size: 10.5, fill: "var(--ink)" })}

        <!-- Connectors -->
        <path d="M260 56 L170 94" fill="none" stroke="var(--ink)" stroke-width="1.2"/>
        <path d="M420 56 L510 94" fill="none" stroke="${accent}" stroke-width="1.4"/>

        <!-- Outer node -->
        ${rc(20, 94, 300, 76, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${tx(32, 114, "OUTER CHILD", { size: 9.5, fill: "var(--slate)", bold: true })}
        ${tx(32, 134, s.outer, { bold: true })}
        ${tx(32, 154, s.outerEst, { size: 10.5, fill: s.tone === "bad" ? "var(--rubric)" : "var(--slate)" })}

        <!-- Inner node -->
        ${rc(360, 94, 300, 76, { fill: soft, stroke: accent, sw: 1.2 })}
        ${tx(372, 114, "INNER CHILD (WATCH LOOPS)", { size: 9.5, fill: accent, bold: true })}
        ${tx(372, 134, s.inner, { bold: true })}
        ${tx(372, 154, s.innerEst, { size: 10.5, fill: accent, bold: true })}
      </svg>`;

    const cells = [
      ["Inner actual time", s.perLoop, ""],
      ["Inner loops", s.loops, s.tone === "bad" ? "is-bad" : "is-ok"],
      ["Real total time", s.totalTime, s.tone === "bad" ? "is-bad" : s.tone === "warn" ? "is-warn" : "is-ok"],
      ["Buffers (8 KB pages)", s.buffers, s.tone === "bad" ? "is-bad" : ""],
    ];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.09B</span>
            <h4 class="lab-title">Dissecting EXPLAIN (ANALYZE, BUFFERS)</h4>
          </div>
          <div class="lab-controls">
            ${detent(
              "sc",
              [
                ["healthy", "Healthy Join"],
                ["blowup", "Stale Stats"],
                ["vacuum", "Heap Fetches"],
              ],
              state.sc
            )}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readout(cells)}
          <div class="plate-note ${s.status}">${s.note}</div>
        </div>
        ${predictBar(
          state.predicted,
          "An inner node prints <code>actual time=0.05..0.05 rows=1 loops=100000</code>. How much total time did that node spend?",
          [
            ["0.05ms", "0.05 ms"],
            ["5s", "5 seconds"],
          ],
          "5s",
          "PostgreSQL reports <code>actual time</code> <strong>per loop</strong>, not across all loops: <code>0.05 ms × 100,000 = 5,000 ms (5 s)</code>."
        )}
      </div>`;

    bind(root, "sc", (v) => {
      state.sc = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.predicted = v;
      state.sc = "blowup";
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 06.09C — Five Index Killers: Broken vs. Fixed Plan Triage
   ========================================================================= */
const TRAPS = {
  sarg: {
    label: "LOWER(email)",
    badSql: "WHERE LOWER(email) = 'ada@x.com'",
    goodSql: "CREATE INDEX ON users (LOWER(email)); -- expression index",
    badOp: "Seq Scan on users",
    goodOp: "Index Scan (users_lower_email_idx)",
    badRows: "5,000,000 scanned",
    goodRows: "1 row probed",
    badBuf: "48,200 pages",
    goodBuf: "4 pages",
    badMs: "640 ms",
    goodMs: "0.14 ms",
    badNote:
      "Wrapping <code>email</code> in <code>LOWER()</code> hides the raw indexed values from the B+ tree, forcing a full <code>Seq Scan</code> across 5M rows.",
    goodNote:
      "An expression index on <code>LOWER(email)</code> stores pre-lowercased keys in the B+ tree, turning 48,200 page reads into 4.",
  },
  wildcard: {
    label: "LIKE '%foo'",
    badSql: "WHERE email LIKE '%@stripe.com'",
    goodSql: "CREATE INDEX ON users USING gin (email gin_trgm_ops);",
    badOp: "Seq Scan on users",
    goodOp: "Bitmap Index Scan (pg_trgm GIN)",
    badRows: "5,000,000 scanned",
    goodRows: "420 matched",
    badBuf: "48,200 pages",
    goodBuf: "180 pages",
    badMs: "890 ms",
    goodMs: "2.4 ms",
    badNote:
      "A B+ tree sorts left-to-right, so <code>'ada%'</code> is one contiguous leaf range, while leading wildcard <code>'%@stripe.com'</code> scatters matches across every leaf.",
    goodNote:
      "A <code>pg_trgm</code> GIN index breaks strings into 3-character trigrams, indexing arbitrary substring and suffix matches directly.",
  },
  offset: {
    label: "OFFSET 500k",
    badSql: "ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 500000",
    goodSql: "WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT 20",
    badOp: "Index Scan + Discard 500,000 rows",
    goodOp: "Index Scan (seek to cursor)",
    badRows: "500,020 walked",
    goodRows: "20 walked",
    badBuf: "14,800 pages",
    goodBuf: "5 pages",
    badMs: "410 ms",
    goodMs: "0.22 ms",
    badNote:
      "<code>OFFSET 500000</code> still has to walk and count 500,000 rows before throwing them away—latency grows linearly with page number.",
    goodNote:
      "Keyset (cursor) pagination jumps straight to <code>(created_at, id) &lt; ($1, $2)</code> in <code>O(log n)</code> time, reading the same 5 pages on page 25,000 as on page 1.",
  },
  partial: {
    label: "Skewed Status",
    badSql: "CREATE INDEX ON orders (status, created_at); -- 50M rows (98% done)",
    goodSql: "CREATE INDEX ON orders (created_at) WHERE status = 'pending';",
    badOp: "Full-table index (1.4 GB RAM)",
    goodOp: "Partial index (28 MB RAM)",
    badRows: "50M index entries",
    goodRows: "1M index entries",
    badBuf: "175,000 index pages",
    goodBuf: "3,500 index pages",
    badMs: "High write amp + cache churn",
    goodMs: "50× smaller, stays in RAM",
    badNote:
      "Indexing all 50M rows when workers only poll 2% <code>'pending'</code> orders bloats the index to 1.4 GB and forces index updates on completed rows.",
    goodNote:
      "A partial index stores only <code>status = 'pending'</code> rows—50× smaller, pinned in the buffer pool, and zero maintenance cost on completed orders.",
  },
};

registerWidget("db-01-03-traps", (root) => {
  const state = { trap: "offset", fixed: false, predicted: null };

  function render() {
    const t = TRAPS[state.trap];
    const ok = state.fixed;
    const accent = ok ? "var(--ok)" : "var(--rubric)";
    const soft = ok ? "var(--ok-soft)" : "var(--rubric-soft)";

    const svg = `
      <svg viewBox="0 0 680 120" role="img" aria-label="Query plan comparison before and after fixing an index killer">
        ${rc(16, 16, 300, 88, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${tx(28, 36, "PLANNER OPERATOR", { size: 9.5, fill: "var(--slate)", bold: true })}
        ${tx(28, 60, ok ? t.goodOp : t.badOp, { bold: true, fill: accent })}
        ${tx(28, 84, ok ? t.goodRows : t.badRows, { size: 10.5, fill: "var(--ink)" })}

        <path d="M316 60 L364 60" fill="none" stroke="${accent}" stroke-width="1.6"/>

        ${rc(364, 16, 300, 88, { fill: soft, stroke: accent, sw: 1.3 })}
        ${tx(376, 36, ok ? "FIXED I/O & LATENCY" : "BROKEN I/O & LATENCY", { size: 9.5, fill: accent, bold: true })}
        ${tx(376, 60, ok ? t.goodBuf : t.badBuf, { bold: true, fill: "var(--ink)" })}
        ${tx(376, 84, ok ? t.goodMs : t.badMs, { bold: true, fill: accent })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.09C</span>
            <h4 class="lab-title">Index Killers: Broken SQL vs. Fixed Plan</h4>
          </div>
          <div class="lab-controls">
            ${detent(
              "trap",
              [
                ["sarg", "LOWER(email)"],
                ["wildcard", "LIKE '%foo'"],
                ["offset", "OFFSET 500k"],
                ["partial", "Partial Index"],
              ],
              state.trap
            )}
          </div>
        </div>
        <div class="lab-subbar">
          ${detent(
            "mode",
            [
              ["0", "Broken SQL"],
              ["1", "Fixed SQL"],
            ],
            state.fixed ? "1" : "0"
          )}
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${ok ? "FIXED" : "SLOW"}</span><span>${esc(ok ? t.goodSql : t.badSql)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${ok ? "is-ok" : "is-bad"}">${ok ? t.goodNote : t.badNote}</div>
        </div>
        ${predictBar(
          state.predicted,
          "Even with a B+ tree index on <code>(created_at, id)</code>, why does <code>LIMIT 20 OFFSET 500000</code> stay slow?",
          [
            ["seek", "Index cannot sort DESC"],
            ["discard", "Must walk & discard 500k rows"],
          ],
          "discard",
          "B+ trees cannot jump directly to the 500,000th leaf entry—the engine still walks and discards 500,000 rows unless you seek with a keyset cursor <code>(created_at, id) &lt; ($1, $2)</code>."
        )}
      </div>`;

    bind(root, "trap", (v) => {
      state.trap = v;
      render();
    });
    bind(root, "mode", (v) => {
      state.fixed = v === "1";
      render();
    });
    bind(root, "pred", (v) => {
      state.predicted = v;
      state.trap = "offset";
      render();
    });
  }

  render();
});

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

/* =========================================================================
   Plate 06.01A — Composite index: which filter columns narrow the run
   ========================================================================= */
const IDX_ROWS = [
  { tenant_id: 41, status: "paid", created_at: "2026-11-03" },
  { tenant_id: 42, status: "open", created_at: "2026-10-28" },
  { tenant_id: 42, status: "open", created_at: "2026-11-02" },
  { tenant_id: 42, status: "open", created_at: "2026-11-15" },
  { tenant_id: 42, status: "paid", created_at: "2026-10-30" },
  { tenant_id: 42, status: "paid", created_at: "2026-11-09" },
  { tenant_id: 43, status: "open", created_at: "2026-11-01" },
];

const IDX_ORDERS = {
  tsc: { label: "(tenant_id, status, created_at)", cols: ["tenant_id", "status", "created_at"] },
  cts: { label: "(created_at, tenant_id, status)", cols: ["created_at", "tenant_id", "status"] },
};

const IDX_FILTERS = [
  { label: "tenant", sql: "tenant_id = 42", p: { tenant_id: ["=", 42] } },
  { label: "tenant+status", sql: "tenant_id = 42 AND status = 'open'", p: { tenant_id: ["=", 42], status: ["=", "open"] } },
  {
    label: "dashboard",
    sql: "tenant_id = 42 AND status = 'open' AND created_at > '2026-11-01'",
    p: { tenant_id: ["=", 42], status: ["=", "open"], created_at: [">", "2026-11-01"] },
  },
  { label: "tenant+date", sql: "tenant_id = 42 AND created_at > '2026-11-01'", p: { tenant_id: ["=", 42], created_at: [">", "2026-11-01"] } },
  { label: "status only", sql: "status = 'open'", p: { status: ["=", "open"] } },
  { label: "tenant>40", sql: "tenant_id > 40 AND status = 'open'", p: { tenant_id: [">", 40], status: ["=", "open"] } },
];

function idxTest(row, col, pred) {
  const [op, v] = pred;
  return op === "=" ? row[col] === v : row[col] > v;
}

registerWidget("db-01-01-leftmost", (root) => {
  const state = { order: "tsc", f: 2, predicted: null };

  function render() {
    const cols = IDX_ORDERS[state.order].cols;
    const filt = IDX_FILTERS[state.f];
    const rows = [...IDX_ROWS].sort((a, b) => {
      for (const c of cols) {
        if (a[c] < b[c]) return -1;
        if (a[c] > b[c]) return 1;
      }
      return 0;
    });

    // Narrowing: walk index columns left to right; stop at a missing column or after a range.
    const narrow = [];
    let stop = "";
    for (const c of cols) {
      const p = filt.p[c];
      if (!p) {
        stop = `<code>${c}</code> is not in the filter, so narrowing stops there.`;
        break;
      }
      narrow.push(c);
      if (p[0] !== "=") {
        if (c !== cols[cols.length - 1]) stop = `<code>${c}</code> is a range, so the next column's values are not contiguous across it.`;
        break;
      }
    }
    const inRun = rows.map((r) => narrow.every((c) => idxTest(r, c, filt.p[c])));
    const match = rows.map((r) => Object.keys(filt.p).every((c) => idxTest(r, c, filt.p[c])));
    const runIdx = inRun.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    const leftover = Object.keys(filt.p).filter((c) => !narrow.includes(c));
    const nMatch = match.filter(Boolean).length;
    const visited = narrow.length ? runIdx.length : rows.length;

    const colX = [110, 250, 390];
    let rowsSvg = "";
    rows.forEach((r, i) => {
      const y = 44 + i * 28;
      const scanned = narrow.length ? inRun[i] : true;
      const fill = scanned ? (match[i] ? "var(--ok-soft)" : "var(--warn-soft)") : "var(--bone)";
      const stroke = scanned ? (match[i] ? "var(--ok)" : "var(--warn)") : "var(--rule)";
      rowsSvg += box(100, y, 420, 24, { fill, stroke });
      cols.forEach((c, j) => {
        rowsSvg += tx(colX[j] + 6, y + 16, String(r[c]), { fill: scanned ? "var(--ink)" : "var(--slate)" });
      });
      const verdict = scanned ? (match[i] ? "match" : "filtered") : "skipped";
      rowsSvg += tx(532, y + 16, verdict, {
        size: 10.5,
        weight: scanned ? 600 : 400,
        fill: scanned ? (match[i] ? "var(--ok)" : "var(--warn)") : "var(--slate)",
      });
    });

    const first = narrow.length ? runIdx[0] : 0;
    const last = narrow.length ? runIdx[runIdx.length - 1] : rows.length - 1;
    const by1 = 44 + first * 28 + 2;
    const by2 = 44 + last * 28 + 22;
    const bracket = `<path d="M88 ${by1} H80 V${by2} H88" fill="none" stroke="var(--rubric)" stroke-width="1.6"/>
      ${tx(72, (by1 + by2) / 2 + 4, narrow.length ? "run" : "all", { anchor: "end", weight: 600, fill: "var(--rubric)" })}`;

    const headSvg = cols
      .map((c, j) => {
        const n = narrow.includes(c);
        const inF = c in filt.p;
        return `${box(colX[j] - 10, 14, 140, 24, {
          fill: n ? "var(--rubric)" : "var(--bone-recessed)",
          stroke: n ? "var(--rubric)" : "var(--rule-strong)",
        })}${tx(colX[j] + 6, 30, c, { weight: 600, fill: n ? "var(--rubric-ink)" : inF ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 640 248" role="img" aria-label="Sorted composite index entries with the contiguous run a filter can jump to">
        ${headSvg}
        ${tx(532, 30, "entry", { weight: 600, fill: "var(--slate)" })}
        ${rowsSvg}
        ${bracket}
      </svg>`;

    const allNarrow = leftover.length === 0;
    const noteCls = narrow.length === 0 ? "is-bad" : allNarrow ? "is-ok" : "is-warn";
    const note =
      narrow.length === 0
        ? `No leftmost prefix is fixed: ${stop} Every entry is read and every filter column is checked row by row.`
        : allNarrow
        ? `Every filter column narrows the search, so the walk lands on one contiguous run of ${runIdx.length} and reads nothing else.`
        : `${stop} The walk reads all ${runIdx.length} entries of the run and checks <code>${leftover.join(
            "</code>, <code>"
          )}</code> on each one, keeping ${nMatch}.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.01A</span>
            <h4 class="lab-title">Leftmost Prefix: Where Narrowing Stops</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(IDX_ORDERS)
              .map(([k, o]) => `<button type="button" data-ord="${k}" class="${state.order === k ? "is-active" : ""}">${esc(o.label)}</button>`)
              .join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${IDX_FILTERS.map((f, i) => `<button type="button" data-f="${i}" class="${state.f === i ? "is-active" : ""}">${esc(f.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">WHERE</span>
            <span>${esc(filt.sql)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Columns that narrow", narrow.length ? narrow.join(", ") : "none", narrow.length ? "" : "is-bad")}
            ${readout("Entries read", `${visited} of ${rows.length}`, visited > nMatch ? "is-warn" : "is-ok")}
            ${readout("Matches", String(nMatch))}
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          state.predicted,
          `On index <code>(tenant_id, status, created_at)</code>, how many entries does <code>tenant_id = 42 AND created_at &gt; '2026-11-01'</code> read?`,
          [
            ["three", "3"],
            ["five", "5"],
            ["seven", "7"],
          ],
          "five",
          `Skipping <code>status</code> stops narrowing after <code>tenant_id</code>: within tenant 42 the dates restart for each status, so all five tenant-42 entries are read to find the 3 matches.`
        )}
      </div>`;

    root.querySelectorAll("[data-ord]").forEach((b) =>
      b.addEventListener("click", () => {
        state.order = b.dataset.ord;
        render();
      })
    );
    root.querySelectorAll("[data-f]").forEach((b) =>
      b.addEventListener("click", () => {
        state.f = Number(b.dataset.f);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.order = "tsc";
        state.f = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.01B — Join strategies: work for users ⋈ orders
   ========================================================================= */
const JOIN_INNER = 10000000;
const JOIN_STRATS = [
  {
    k: "nlidx",
    name: "Nested loop + index",
    unit: "page reads",
    how: "For each outer user, walk the <code>orders.user_id</code> index: about 3 page reads per lookup.",
    best: "Best when the outer side is small and the inner join key is indexed.",
  },
  {
    k: "nlscan",
    name: "Nested loop, no index",
    unit: "row comparisons",
    how: "For each outer user, scan all 10 million orders.",
    best: "Never chosen on purpose: it appears when the inner index is missing or the planner misestimates row counts.",
  },
  {
    k: "hash",
    name: "Hash join",
    unit: "operations",
    how: "Build a hash table on the smaller input's key, then stream the larger input through it once.",
    best: "Best for large inputs, equality joins, and no useful index.",
  },
  {
    k: "merge",
    name: "Sort-merge join",
    unit: "comparisons",
    how: "Sort both inputs by the key (about n·log₂n comparisons each), then walk them together in one pass.",
    best: "Best when an index already returns both inputs sorted, or the query needs sorted output for <code>ORDER BY</code>.",
  },
];

function joinWork(k, outer, indexed) {
  if (k === "nlidx") return indexed ? outer * 3 : null;
  if (k === "nlscan") return outer * JOIN_INNER;
  if (k === "hash") return outer + JOIN_INNER;
  return Math.round(outer * Math.log2(outer) + JOIN_INNER * Math.log2(JOIN_INNER)) + outer + JOIN_INNER;
}

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const supNum = (e) =>
  String(e)
    .split("")
    .map((d) => SUP[Number(d)])
    .join("");
function sci(n) {
  if (n < 1e7) return n.toLocaleString("en-US");
  const e = Math.floor(Math.log10(n));
  const m = n / Math.pow(10, e);
  return Math.abs(m - 1) < 0.05 ? `10${supNum(e)}` : `${m.toFixed(1)} × 10${supNum(e)}`;
}

registerWidget("db-01-01-joins", (root) => {
  const state = { outer: 1000, indexed: true, strat: "nlidx", predicted: null };

  function render() {
    const x0 = 210;
    const W = 360;
    const lo = 3;
    const hi = 14;
    const xs = (v) => x0 + ((Math.log10(v) - lo) / (hi - lo)) * W;

    let bars = "";
    JOIN_STRATS.forEach((s, i) => {
      const y = 22 + i * 46;
      const v = joinWork(s.k, state.outer, state.indexed);
      const sel = state.strat === s.k;
      bars += tx(16, y + 13, s.name, { weight: sel ? 700 : 500, fill: sel ? "var(--rubric)" : "var(--ink)" });
      bars += tx(16, y + 28, s.unit, { size: 10, fill: "var(--slate)" });
      if (v === null) {
        bars += box(x0, y + 2, W, 24, { fill: "var(--bone)", stroke: "var(--rule-strong)", dash: "4 3" });
        bars += tx(x0 + 10, y + 18, "unavailable: no index on orders.user_id", { size: 10.5, fill: "var(--slate)" });
      } else {
        const w = Math.max(4, xs(v) - x0);
        bars += box(x0, y + 2, w, 24, {
          fill: sel ? "var(--rubric-soft)" : "var(--bone-recessed)",
          stroke: sel ? "var(--rubric)" : "var(--rule-strong)",
          sw: sel ? 1.5 : 1,
        });
        bars += tx(x0 + w + 8, y + 18, sci(v), { weight: 600, fill: sel ? "var(--rubric)" : "var(--ink)" });
      }
    });
    let axis = `<line x1="${x0}" y1="206" x2="${x0 + W}" y2="206" stroke="var(--rule-strong)"/>`;
    [3, 6, 9, 12].forEach((e) => {
      const x = xs(Math.pow(10, e));
      axis += `<line x1="${x}" y1="202" x2="${x}" y2="210" stroke="var(--rule-strong)"/>`;
      axis += tx(x, 224, `10${supNum(e)}`, {
        size: 10,
        anchor: "middle",
        fill: "var(--slate)",
      });
    });

    const svg = `
      <svg viewBox="0 0 700 232" role="img" aria-label="Work for four join strategies on a log scale">
        ${bars}
        ${axis}
      </svg>`;

    const s = JOIN_STRATS.find((j) => j.k === state.strat);
    const v = joinWork(s.k, state.outer, state.indexed);
    const bad = s.k === "nlscan";
    const note = `${s.how} ${s.best}`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.01B</span>
            <h4 class="lab-title">Join Strategies: users ⋈ orders</h4>
          </div>
          <div class="detent-group">
            <button type="button" data-outer="1000" class="${state.outer === 1000 ? "is-active" : ""}">1,000 filtered users</button>
            <button type="button" data-outer="1000000" class="${state.outer === 1000000 ? "is-active" : ""}">All 1M users</button>
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${JOIN_STRATS.map((j) => `<button type="button" data-strat="${j.k}" class="${state.strat === j.k ? "is-active" : ""}">${esc(j.name)}</button>`).join("")}
          </div>
          <label class="lab-toggle"><input type="checkbox" data-idx ${state.indexed ? "checked" : ""}>Index on orders.user_id</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Join</span>
            <span>users u JOIN orders o ON o.user_id = u.id</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Outer rows (users)", state.outer.toLocaleString("en-US"))}
            ${readout("Inner rows (orders)", JOIN_INNER.toLocaleString("en-US"))}
            ${readout(s.name, v === null ? "needs the index" : `${sci(v)} ${s.unit}`, v === null || bad ? "is-bad" : "")}
          </div>
          <div class="plate-note ${v === null || bad ? "is-bad" : ""}">${note}</div>
        </div>
        ${predictBar(
          state.predicted,
          `A join ran in milliseconds against 1,000 test orders. In production <code>orders</code> has 10 million rows, the <code>user_id</code> index is gone, and the planner still picks a nested loop for 1,000 users. How many row comparisons?`,
          [
            ["k3", "≈ 3,000"],
            ["m10", "≈ 10 million"],
            ["e10", "10¹⁰"],
          ],
          "e10",
          `Without the index every outer row scans the whole inner table: 1,000 × 10 million = 10¹⁰ comparisons, the milliseconds-to-hours incident.`
        )}
      </div>`;

    root.querySelectorAll("[data-outer]").forEach((b) =>
      b.addEventListener("click", () => {
        state.outer = Number(b.dataset.outer);
        render();
      })
    );
    root.querySelectorAll("[data-strat]").forEach((b) =>
      b.addEventListener("click", () => {
        state.strat = b.dataset.strat;
        render();
      })
    );
    root.querySelector("[data-idx]")?.addEventListener("change", (e) => {
      state.indexed = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.outer = 1000;
        state.indexed = false;
        state.strat = "nlscan";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.02A — Slotted page: delete and compact without touching indexes
   ========================================================================= */
const SLOT_STEPS = [
  {
    label: "Start",
    slots: [8092, 7892, 7742],
    rows: [
      { n: 1, at: 8092, len: 100 },
      { n: 2, at: 7892, len: 200 },
      { n: 3, at: 7742, len: 150 },
    ],
    hole: null,
  },
  {
    label: "Delete slot 2",
    slots: [8092, null, 7742],
    rows: [
      { n: 1, at: 8092, len: 100 },
      { n: 3, at: 7742, len: 150 },
    ],
    hole: { at: 7892, len: 200 },
  },
  {
    label: "Compact",
    slots: [8092, null, 7942],
    rows: [
      { n: 1, at: 8092, len: 100 },
      { n: 3, at: 7942, len: 150 },
    ],
    hole: null,
  },
];

registerWidget("db-01-02-slotted", (root) => {
  const state = { step: 0, offsets: false, predicted: null };

  function render() {
    const s = SLOT_STEPS[state.step];
    const bx = (b) => 360 + (b - 7742) * 0.9;
    const slotX = [92, 162, 232];
    const rowOf = (n) => s.rows.find((r) => r.n === n);
    const row3 = rowOf(3);
    const broken = state.offsets && row3.at !== 7742;

    let page = box(20, 96, 72, 44, { fill: "var(--bone-recessed)" }) + tx(56, 122, "header", { anchor: "middle", size: 10.5 });
    s.slots.forEach((off, i) => {
      page += box(slotX[i], 96, 70, 44, { fill: off === null ? "var(--bone)" : "var(--bone-elevated)", dash: off === null ? "4 3" : "" });
      page += tx(slotX[i] + 35, 114, `slot ${i + 1}`, { anchor: "middle", size: 10, fill: "var(--slate)" });
      page += tx(slotX[i] + 35, 130, off === null ? "empty" : off.toLocaleString("en-US"), {
        anchor: "middle",
        weight: 600,
        fill: off === null ? "var(--slate)" : i === 2 && state.step === 2 ? "var(--rubric)" : "var(--ink)",
      });
    });
    // free space: gap region plus any unoccupied tail bytes
    const freeEnd = Math.min(...s.rows.map((r) => r.at));
    page += box(302, 96, bx(freeEnd) - 302, 44, { fill: "var(--bone)", stroke: "var(--rule-strong)", dash: "4 3" });
    page += tx((302 + bx(freeEnd)) / 2, 122, "free", { anchor: "middle", size: 10.5, fill: "var(--slate)" });
    if (s.hole) {
      page += box(bx(s.hole.at), 96, s.hole.len * 0.9, 44, { fill: "var(--warn-soft)", stroke: "var(--warn)", dash: "4 3" });
      page += tx(bx(s.hole.at) + s.hole.len * 0.45, 122, "hole · 200 B", { anchor: "middle", size: 10.5, fill: "var(--warn)" });
    }
    s.rows.forEach((r) => {
      page += box(bx(r.at), 96, r.len * 0.9, 44, { fill: r.n === 3 ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: r.n === 3 ? "var(--ok)" : "var(--ink)" });
      page += tx(bx(r.at) + r.len * 0.45, 122, `row ${r.n} · ${r.len} B`, { anchor: "middle", size: 10 });
    });

    // slot -> row arrows
    let arrows = "";
    const lift = [80, 70, 60];
    s.slots.forEach((off, i) => {
      if (off === null) return;
      const r = rowOf(i + 1);
      const cx = slotX[i] + 35;
      const rcx = bx(r.at) + r.len * 0.45;
      arrows += `<path d="M${cx} 96 V${lift[i]} H${rcx} V92" fill="none" stroke="var(--slate)" stroke-width="1.1" marker-end="url(#db-01-02-slotted-arr)"/>`;
    });

    // byte ticks
    const bounds = new Set([8192]);
    s.rows.forEach((r) => {
      bounds.add(r.at);
      bounds.add(r.at + r.len);
    });
    if (s.hole) bounds.add(s.hole.at);
    let ticks = "";
    [...bounds]
      .sort((a, b) => a - b)
      .forEach((b) => {
        const x = bx(b);
        ticks += `<line x1="${x}" y1="140" x2="${x}" y2="146" stroke="var(--rule-strong)"/>`;
        ticks += tx(b === 8192 ? x : x + 3, 157, b.toLocaleString("en-US"), { size: 9.5, fill: "var(--slate)", anchor: b === 8192 ? "end" : "" });
      });

    // three index entries pointing at row 3
    let idx = "";
    const target = state.offsets ? { x: bx(7742), y: 140 } : { x: slotX[2] + 35, y: 140 };
    [80, 210, 340].forEach((cx, i) => {
      const lbl = state.offsets ? `idx ${i + 1} → 7,742` : `idx ${i + 1} → (7, 3)`;
      idx += box(cx - 60, 196, 120, 26, { fill: broken ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: broken ? "var(--rubric)" : "var(--ink)" });
      idx += tx(cx, 213, lbl, { anchor: "middle", size: 10.5, fill: broken ? "var(--rubric)" : "var(--ink)" });
      idx += `<line x1="${cx}" y1="196" x2="${target.x}" y2="${target.y + 4}" stroke="${broken ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.2"${
        broken ? ' stroke-dasharray="4 3"' : ""
      } marker-end="url(#db-01-02-slotted-arr2)"/>`;
    });

    const svg = `
      <svg viewBox="0 0 780 232" role="img" aria-label="Slotted 8 KB page: header, slot array, free space, rows at the end">
        <defs>
          <marker id="db-01-02-slotted-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/>
          </marker>
          <marker id="db-01-02-slotted-arr2" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${tx(20, 22, "PAGE 7 · 8 KB", { size: 10, weight: 600, fill: "var(--slate)" })}
        ${arrows}
        ${page}
        ${ticks}
        ${idx}
      </svg>`;

    const updates = broken ? 3 : 0;
    let note;
    let cls = "";
    if (state.step === 0) {
      note = "Rows grow left from the end of the page; the slot array grows right. Each slot holds the current offset of its row.";
    } else if (state.step === 1) {
      note = "Deleting row 2 marks slot 2 empty and leaves a 200-byte hole between rows 1 and 3. Free space is now split in two.";
      cls = "is-warn";
    } else if (!state.offsets) {
      note = "Compaction slid row 3 up by 200 bytes and changed one number: slot 3 now says 7,942. Every index still says (page 7, slot 3), and that still finds the row.";
      cls = "is-ok";
    } else {
      note = "Row 3 now starts at 7,942, but all three indexes still say byte 7,742, which is free space. Fixing them costs three more tree updates for one delete.";
      cls = "is-bad";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.02A</span>
            <h4 class="lab-title">Slotted Page: Delete and Compact Page 7</h4>
          </div>
          <div class="detent-group">
            ${SLOT_STEPS.map((st, i) => `<button type="button" data-st="${i}" class="${state.step === i ? "is-active" : ""}">${i + 1}. ${esc(st.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-off ${state.offsets ? "checked" : ""}>Indexes store byte offsets instead of (page, slot)</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Slot 3 offset", row3.at.toLocaleString("en-US"))}
            ${readout("Index entries to rewrite", String(updates), updates ? "is-bad" : "is-ok")}
            ${readout("Free space", s.hole ? "split by a hole" : "one contiguous gap", s.hole ? "is-warn" : "")}
          </div>
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Compaction moves row 3 by 200 bytes. With indexes storing <code>(page 7, slot 3)</code>, how many index entries must be rewritten?`,
          [
            ["zero", "0"],
            ["one", "1"],
            ["three", "3"],
          ],
          "zero",
          `The slot array is the only thing that records the byte offset, and it lives inside the page. Moving the row changes slot 3 and nothing outside the page.`
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelector("[data-off]")?.addEventListener("change", (e) => {
      state.offsets = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 2;
        state.offsets = false;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.02B — Buffer pool eviction under one large scan
   ========================================================================= */
const BP_SEQ = ["S1", "S2", "S3", "S4", "A", "B", "C", "D"];
const BP_STEPS = ["Start", "S1", "S2", "S3", "S4", "Query A–D"];
const BP_POLICIES = {
  lru: "LRU",
  lru2: "LRU-2",
  clock: "Clock",
  ring: "Scan ring",
};

function bpSimulate(policy, step) {
  let t = 8;
  // Hot history before the scan: A B C D A B C D at t = 1..8
  const frames = [
    { page: "A", hist: [1, 5], ref: 1 },
    { page: "B", hist: [2, 6], ref: 1 },
    { page: "C", hist: [3, 7], ref: 1 },
    { page: "D", hist: [4, 8], ref: 1 },
  ];
  let ring = null;
  let hand = 0;
  const log = [];
  let misses = 0;
  const n = step <= 4 ? step : 8;
  for (let i = 0; i < n; i++) {
    const p = BP_SEQ[i];
    t += 1;
    if (policy === "ring" && p.startsWith("S")) {
      log.push({ p, hit: false, ev: ring ? ring.page : "", ring: true });
      ring = { page: p, hist: [t], ref: 1 };
      continue;
    }
    const f = frames.find((fr) => fr.page === p);
    if (f) {
      f.hist.push(t);
      f.ref = 1;
      log.push({ p, hit: true });
      continue;
    }
    if (i >= 4) misses += 1;
    let v = 0;
    if (policy === "clock") {
      while (frames[hand].ref) {
        frames[hand].ref = 0;
        hand = (hand + 1) % 4;
      }
      v = hand;
      hand = (hand + 1) % 4;
    } else if (policy === "lru2") {
      const key = (fr) => [fr.hist.length < 2 ? -1 : fr.hist[fr.hist.length - 2], fr.hist[fr.hist.length - 1]];
      frames.forEach((fr, j) => {
        const a = key(fr);
        const b = key(frames[v]);
        if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) v = j;
      });
    } else {
      frames.forEach((fr, j) => {
        if (fr.hist[fr.hist.length - 1] < frames[v].hist[frames[v].hist.length - 1]) v = j;
      });
    }
    log.push({ p, hit: false, ev: frames[v].page });
    frames[v] = { page: p, hist: [t], ref: 1 };
  }
  return { frames, ring, hand, log, misses };
}

const BP_NOTES = {
  lru: "Plain LRU evicts the page untouched for longest. Each scan page is the newest, so S1–S4 push out A, B, C, D in turn, and the next normal query misses on all four.",
  lru2: "LRU-2 ranks pages by their second-most-recent access. A scan page touched once has none, so it is evicted first. S1 still needs a frame from a full pool and takes A's; after that each scan page evicts the previous one.",
  clock: "Clock sweeps a hand that clears reference bits and evicts the first frame whose bit is already clear. A–D all have set bits, so S1's sweep clears them all and evicts A; every later scan page finds a cleared bit. Clock removes LRU's locked list; it does not stop flooding.",
  ring: "The scan recycles its own small ring of frames, so each scan page replaces the previous scan page and the four shared frames are never touched.",
};

registerWidget("db-01-02-bufpool", (root) => {
  const state = { policy: "lru", step: 0, predicted: null };

  function render() {
    const sim = bpSimulate(state.policy, state.step);
    const ringMode = state.policy === "ring";

    let frames = tx(20, 28, "SHARED FRAMES", { size: 10, weight: 600, fill: "var(--slate)" });
    sim.frames.forEach((f, i) => {
      const x = 20 + i * 130;
      const scan = f.page.startsWith("S");
      frames += box(x, 38, 120, 70, { fill: scan ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: scan ? "var(--rubric)" : "var(--ok)" });
      frames += tx(x + 60, 72, f.page, { anchor: "middle", size: 18, weight: 700, fill: scan ? "var(--rubric)" : "var(--ok)" });
      const last = f.hist[f.hist.length - 1];
      let sub = `last access t=${last}`;
      if (state.policy === "lru2") sub = f.hist.length >= 2 ? `2nd-last t=${f.hist[f.hist.length - 2]}` : "2nd-last: none";
      if (state.policy === "clock") sub = `ref bit = ${f.ref}`;
      frames += tx(x + 60, 96, sub, { anchor: "middle", size: 10, fill: "var(--ink-2)" });
    });
    if (state.policy === "clock") {
      const hx = 20 + sim.hand * 130 + 60;
      frames += `<path d="M${hx} 132 V114" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#db-01-02-bufpool-arr)"/>`;
      frames += tx(hx, 146, "hand", { anchor: "middle", size: 10, weight: 600, fill: "var(--rubric)" });
    }
    if (ringMode) {
      frames += tx(560, 28, "SCAN RING", { size: 10, weight: 600, fill: "var(--slate)" });
      frames += box(560, 38, 120, 70, { fill: sim.ring ? "var(--rubric-soft)" : "var(--bone)", stroke: "var(--rubric)", dash: "4 3" });
      frames += tx(620, 72, sim.ring ? sim.ring.page : "—", { anchor: "middle", size: 18, weight: 700, fill: "var(--rubric)" });
      frames += tx(620, 96, "private to the scan", { anchor: "middle", size: 10, fill: "var(--ink-2)" });
    }

    // Access sequence after t = 8
    let seq = tx(20, 172, "ACCESSES AFTER HOT HISTORY (t = 9…16)", { size: 10, weight: 600, fill: "var(--slate)" });
    const done = state.step <= 4 ? state.step : 8;
    BP_SEQ.forEach((p, i) => {
      const x = 20 + i * 62 + (i >= 4 ? 16 : 0);
      const entry = sim.log[i];
      const isDone = i < done;
      let fill = "var(--bone)";
      let stroke = "var(--rule)";
      if (isDone) {
        fill = entry.hit ? "var(--ok-soft)" : "var(--rubric-soft)";
        stroke = entry.hit ? "var(--ok)" : "var(--rubric)";
      }
      seq += box(x, 180, 56, 26, { fill, stroke });
      seq += tx(x + 28, 197, p, { anchor: "middle", weight: 600, fill: isDone ? "var(--ink)" : "var(--slate)" });
      if (isDone) seq += tx(x + 28, 222, entry.hit ? "hit" : entry.ev ? `evict ${entry.ev}` : "miss", { anchor: "middle", size: 9.5, fill: entry.hit ? "var(--ok)" : "var(--rubric)" });
    });

    const svg = `
      <svg viewBox="0 0 720 232" role="img" aria-label="Four buffer pool frames during a one-pass scan">
        <defs>
          <marker id="db-01-02-bufpool-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${frames}
        ${seq}
      </svg>`;

    const hot = sim.frames.filter((f) => !f.page.startsWith("S")).length;
    const final = state.step === 5;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.02B</span>
            <h4 class="lab-title">Sequential Flooding in a 4-Frame Pool</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(BP_POLICIES).map(([k, l]) => `<button type="button" data-pol="${k}" class="${state.policy === k ? "is-active" : ""}">${esc(l)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${BP_STEPS.map((l, i) => `<button type="button" data-st="${i}" class="${state.step === i ? "is-active" : ""}">${esc(l)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Hot pages still cached", `${hot} of 4`, hot === 4 ? "is-ok" : hot === 0 ? "is-bad" : "is-warn")}
            ${readout("Misses reading A–D", final ? String(sim.misses) : "—", final ? (sim.misses === 0 ? "is-ok" : sim.misses === 4 ? "is-bad" : "is-warn") : "")}
          </div>
          <div class="plate-note ${final ? (sim.misses === 0 ? "is-ok" : sim.misses === 4 ? "is-bad" : "is-warn") : ""}">${esc(BP_NOTES[state.policy])}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Under LRU-2, after the scan of S1–S4, how many of A, B, C, D miss when the next normal query reads them?`,
          [
            ["zero", "0"],
            ["one", "1"],
            ["four", "4"],
          ],
          "one",
          `The pool is full, so S1 must take a hot frame: A's, the oldest second access. S2–S4 each evict the previous one-touch scan page, so only A misses.`
        )}
      </div>`;

    root.querySelectorAll("[data-pol]").forEach((b) =>
      b.addEventListener("click", () => {
        state.policy = b.dataset.pol;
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
        state.policy = "lru2";
        state.step = 5;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.02C — B+ tree leaf split, and a cascade that adds a level
   ========================================================================= */
const SPLIT_SIMPLE = [
  {
    label: "Before",
    levels: [[{ t: "… 50 …" }], [{ t: "10 20 30 40" }, { t: "50 …", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1]],
    note: "Leaves hold at most 4 keys. The leaf left of separator 50 is full.",
  },
  {
    label: "Insert 25",
    levels: [[{ t: "… 50 …" }], [{ t: "10 20 25 30 40", bad: true }, { t: "50 …", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1]],
    note: "25 goes into the leaf in sorted position. Five keys overflow a 4-key leaf.",
    cls: "is-bad",
  },
  {
    label: "Split",
    levels: [[{ t: "… 50 …" }], [{ t: "10 20" }, { t: "25 30 40", fresh: true }, { t: "50 …", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 2]],
    note: "The leaf splits in half: 10 20 stay, 25 30 40 move to a new leaf linked into the leaf chain. The parent has no pointer to it yet.",
    cls: "is-warn",
  },
  {
    label: "Push 25 up",
    levels: [[{ t: "… 25 50 …", fresh: true }], [{ t: "10 20" }, { t: "25 30 40" }, { t: "50 …", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1], [0, 0, 2]],
    note: "The right leaf's first key, 25, is copied into the parent as a separator. The parent had room, so the split stops here and the height is unchanged.",
    cls: "is-ok",
  },
];

const SPLIT_CASCADE = [
  {
    label: "Before",
    levels: [[{ t: "50 60 70 80" }], [{ t: "10 20 30 40" }, { t: "4 more leaves", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1]],
    note: "Here the parent is the root and already holds 4 separators: it is full too.",
    height: 2,
  },
  {
    label: "Insert 25",
    levels: [[{ t: "50 60 70 80" }], [{ t: "10 20 25 30 40", bad: true }, { t: "4 more leaves", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1]],
    note: "Same overflow as before: five keys in a 4-key leaf.",
    cls: "is-bad",
    height: 2,
  },
  {
    label: "Split leaf",
    levels: [[{ t: "50 60 70 80" }], [{ t: "10 20" }, { t: "25 30 40", fresh: true }, { t: "4 more leaves", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 2]],
    note: "The leaf splits into 10 20 and 25 30 40, exactly as before.",
    cls: "is-warn",
    height: 2,
  },
  {
    label: "Push 25 up",
    levels: [[{ t: "25 50 60 70 80", bad: true }], [{ t: "10 20" }, { t: "25 30 40" }, { t: "4 more leaves", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1], [0, 0, 2]],
    note: "Separator 25 enters the root, which now holds five separators and overflows in turn.",
    cls: "is-bad",
    height: 2,
  },
  {
    label: "Split root",
    levels: [[{ t: "60", fresh: true, ghost: true }], [{ t: "25 50" }, { t: "70 80" }], [{ t: "10 20" }, { t: "25 30 40" }, { t: "50 …", ghost: true }, { t: "3 more", ghost: true }]],
    edges: [[1, 0, 0], [1, 0, 1], [1, 0, 2], [1, 1, 3]],
    note: "An internal node splits around its middle separator: 25 50 stay left, 70 80 go right, and 60 moves up (not copied, since internal keys only route).",
    cls: "is-warn",
    height: 2,
  },
  {
    label: "New root",
    levels: [[{ t: "60", fresh: true }], [{ t: "25 50" }, { t: "70 80" }], [{ t: "10 20" }, { t: "25 30 40" }, { t: "50 …", ghost: true }, { t: "3 more", ghost: true }]],
    edges: [[0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 1], [1, 0, 2], [1, 1, 3]],
    note: "60 has no parent to go to, so it becomes a new root. Only a root split adds a level, which is why every leaf stays at the same depth.",
    cls: "is-ok",
    height: 3,
  },
];

registerWidget("db-01-02-split", (root) => {
  const state = { cascade: false, step: 0, predicted: null };

  function render() {
    const steps = state.cascade ? SPLIT_CASCADE : SPLIT_SIMPLE;
    const s = steps[Math.min(state.step, steps.length - 1)];
    const W = 720;
    const nLv = s.levels.length;
    const yOf = (l) => 24 + l * (nLv === 3 ? 66 : 90);
    const pos = s.levels.map((lv) =>
      lv.map((n, i) => {
        const w = Math.max(64, n.t.length * 7.4 + 20);
        const cx = ((i + 1) * W) / (lv.length + 1);
        return { x: cx - w / 2, w, cx };
      })
    );

    let edges = "";
    s.edges.forEach(([l, pi, ci]) => {
      const p = pos[l][pi];
      const c = pos[l + 1][ci];
      edges += `<line x1="${p.cx}" y1="${yOf(l) + 30}" x2="${c.cx}" y2="${yOf(l + 1)}" stroke="var(--ink-2)" stroke-width="1.1"/>`;
    });

    let nodes = "";
    s.levels.forEach((lv, l) => {
      lv.forEach((n, i) => {
        const p = pos[l][i];
        const fill = n.bad ? "var(--rubric-soft)" : n.fresh ? "var(--ok-soft)" : n.ghost ? "var(--bone)" : "var(--bone-elevated)";
        const stroke = n.bad ? "var(--rubric)" : n.fresh ? "var(--ok)" : n.ghost ? "var(--rule-strong)" : "var(--ink)";
        nodes += box(p.x, yOf(l), p.w, 30, { fill, stroke, dash: n.ghost ? "4 3" : "", sw: n.bad || n.fresh ? 1.4 : 1 });
        nodes += tx(p.cx, yOf(l) + 20, n.t, { anchor: "middle", size: 12, weight: 600, fill: n.bad ? "var(--rubric)" : n.ghost ? "var(--slate)" : "var(--ink)" });
      });
    });

    // leaf-chain links on the bottom level
    const leafL = nLv - 1;
    let links = "";
    for (let i = 0; i + 1 < pos[leafL].length; i++) {
      const a = pos[leafL][i];
      const b = pos[leafL][i + 1];
      links += `<line x1="${a.x + a.w}" y1="${yOf(leafL) + 15}" x2="${b.x - 3}" y2="${yOf(leafL) + 15}" stroke="var(--slate)" stroke-dasharray="3 3" marker-end="url(#db-01-02-split-arr)"/>`;
    }

    const svgH = nLv === 3 ? 196 : 150;
    const svg = `
      <svg viewBox="0 0 ${W} ${svgH}" role="img" aria-label="B+ tree nodes before and after a leaf split">
        <defs>
          <marker id="db-01-02-split-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${edges}
        ${links}
        ${nodes}
      </svg>`;

    const leaf = s.levels[leafL][0].t.split(" ").length;
    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.02C</span>
            <h4 class="lab-title">B+ Tree Leaf Split: Insert 25</h4>
          </div>
          <div class="detent-group">
            ${steps.map((st, i) => `<button type="button" data-st="${i}" class="${state.step === i ? "is-active" : ""}">${i + 1}. ${esc(st.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-casc ${state.cascade ? "checked" : ""}>Parent is a full root (50 60 70 80)</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Leftmost leaf keys", `${leaf} of 4 max`, leaf > 4 ? "is-bad" : "")}
            ${readout("Tree height", state.cascade ? `${s.height} levels` : "unchanged", state.cascade && s.height === 3 ? "is-warn" : "")}
          </div>
          <div class="plate-note ${s.cls || ""}">${esc(s.note)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `After <code>10 20 25 30 40</code> splits into <code>10 20</code> and <code>25 30 40</code>, which key goes into the parent?`,
          [
            ["k20", "20"],
            ["k25", "25"],
            ["k30", "30"],
          ],
          "k25",
          `The separator must route every key ≥ 25 to the right leaf, so the right leaf's first key is copied up. The leaf keeps its own copy, because leaves hold all the keys.`
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelector("[data-casc]")?.addEventListener("change", (e) => {
      state.cascade = e.target.checked;
      state.step = 0;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.cascade = false;
        state.step = 3;
        render();
      })
    );
  }

  render();
});

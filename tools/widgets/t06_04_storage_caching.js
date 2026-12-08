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

function bindNav(root, state, n) {
  root.querySelectorAll("[data-nav]").forEach((b) =>
    b.addEventListener("click", () => {
      const a = b.dataset.nav;
      if (a === "prev") state.step = Math.max(0, state.step - 1);
      else if (a === "next") state.step = Math.min(n - 1, state.step + 1);
      else state.step = 0;
      state.rerender();
    })
  );
}

/* =========================================================================
   Plate 06.07A — Parquet: footer zone maps and column chunks fetched
   ========================================================================= */
const PQ_RGS = [
  ["2026-08-01", "2026-08-31"],
  ["2026-09-01", "2026-09-30"],
  ["2026-10-01", "2026-10-31"],
  ["2026-11-01", "2026-11-29"],
];
const PQ_CUT = "2026-11-01";

registerWidget("db-04-01-parquet", (root) => {
  const state = { proj: true, pred: true, predicted: null };

  function render() {
    const canMatch = PQ_RGS.map(([, max]) => max >= PQ_CUT);
    const rgFetched = PQ_RGS.map((_, i) => !state.pred || canMatch[i]);
    const nRg = rgFetched.filter(Boolean).length;
    const nCols = state.proj ? 2 : 50;
    const frac = (nCols / 50) * (nRg / 4);

    const colsDef = [
      ["sale_date", 180, 110, true],
      ["price", 300, 110, true],
      ["48 other columns", 420, 320, false],
    ];
    let body = "";
    colsDef.forEach(([name, x, w]) => (body += tx(x + w / 2, 26, name, { anchor: "middle", size: 10.5, weight: 600, fill: "var(--slate)" })));
    PQ_RGS.forEach(([min, max], i) => {
      const y = 36 + i * 36;
      body += tx(16, y + 13, `row group ${i + 1}`, { size: 10.5, weight: 600 });
      body += tx(16, y + 26, `${min.slice(5)} … ${max.slice(5)}`, { size: 10, fill: canMatch[i] ? "var(--ok)" : "var(--slate)" });
      colsDef.forEach(([, x, w, needed]) => {
        const got = rgFetched[i] && (needed || !state.proj);
        body += box(x, y, w, 30, {
          fill: got ? (needed ? "var(--ok-soft)" : "var(--warn-soft)") : "var(--bone)",
          stroke: got ? (needed ? "var(--ok)" : "var(--warn)") : "var(--rule)",
          dash: got ? "" : "3 3",
        });
        body += tx(x + w / 2, y + 19, got ? "range GET" : "skipped", { anchor: "middle", size: 10, fill: got ? "var(--ink)" : "var(--slate)" });
      });
    });
    body += box(180, 184, 560, 26, { fill: "var(--bone-recessed)" });
    body += tx(460, 201, "footer: schema + min/max per row group", { anchor: "middle", size: 10.5 });

    const svg = `
      <svg viewBox="0 0 760 220" role="img" aria-label="Parquet file: four row groups by column chunks, with fetched chunks marked">
        ${body}
      </svg>`;

    const pct = frac * 100;
    const notes = [];
    notes.push(
      state.pred
        ? "Predicate pushdown compares each row group's max sale_date with 2026-11-01: groups 1–3 end in October or earlier and are never fetched."
        : "Without predicate pushdown every row group is fetched, though groups 1–3 cannot contain a single matching row."
    );
    notes.push(
      state.proj
        ? "Projection pushdown issues range GETs for the sale_date and price chunks only."
        : "Without projection pushdown all 50 column chunks come back, as a row store would read them."
    );

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.07A</span>
            <h4 class="lab-title">Parquet Pushdown: AVG(price) Since Nov 1</h4>
          </div>
          <div class="lab-controls">
            <label class="lab-toggle"><input type="checkbox" data-opt="pred" ${state.pred ? "checked" : ""}>Predicate pushdown</label>
            <label class="lab-toggle"><input type="checkbox" data-opt="proj" ${state.proj ? "checked" : ""}>Projection pushdown</label>
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>(${nCols} / 50 columns) × (${nRg} / 4 row groups)</span>
            <span class="formula-result">= ${pct.toFixed(0)}% of the file</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Row groups fetched", `${nRg} of 4`, nRg === 1 ? "is-ok" : "is-warn")}
            ${readout("Columns fetched", `${nCols} of 50`, nCols === 2 ? "is-ok" : "is-warn")}
            ${readout("Share of file read", `${pct.toFixed(0)}%`, pct <= 1 ? "is-ok" : pct >= 100 ? "is-bad" : "is-warn")}
          </div>
          <div class="plate-note ${pct <= 1 ? "is-ok" : pct >= 100 ? "is-bad" : "is-warn"}">${esc(notes.join(" "))}</div>
        </div>
        ${predictBar(
          state.predicted,
          `For <code>WHERE sale_date &gt;= '2026-11-01'</code>, which row groups survive the footer's min/max check?`,
          [
            ["all", "All 4"],
            ["three4", "3 and 4"],
            ["four", "Only 4"],
          ],
          "four",
          `A group can match only if its max is ≥ 2026-11-01. Group 3's max is 2026-10-31, so only group 4 (11-01 … 11-29) is fetched.`
        )}
      </div>`;

    root.querySelectorAll("[data-opt]").forEach((el) =>
      el.addEventListener("change", (e) => {
        state[el.dataset.opt] = e.target.checked;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.pred = true;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.07B — Inverted index: intersecting sorted posting lists
   ========================================================================= */
const II_POST = { apple: [1, 2], car: [3], green: [2], red: [1, 3] };
const II_QUERIES = [
  ["red", "apple"],
  ["green", "apple"],
  ["red", "car"],
  ["apple", "car"],
];

function iiSteps(t1, t2) {
  const L1 = II_POST[t1];
  const L2 = II_POST[t2];
  const steps = [];
  const out = [];
  let i = 0;
  let j = 0;
  while (i < L1.length && j < L2.length) {
    const a = L1[i];
    const b = L2[j];
    let msg;
    if (a === b) {
      out.push(a);
      msg = `${a} = ${b}: doc ${a} matches; advance both`;
    } else if (a < b) {
      msg = `${a} < ${b}: doc ${a} cannot be in ${t2}; advance ${t1}`;
    } else {
      msg = `${a} > ${b}: doc ${b} cannot be in ${t1}; advance ${t2}`;
    }
    steps.push({ i, j, msg, out: [...out], match: a === b });
    if (a === b) {
      i += 1;
      j += 1;
    } else if (a < b) i += 1;
    else j += 1;
  }
  steps.push({ i, j, msg: `${i >= L1.length ? t1 : t2} is exhausted: no later doc can match`, out: [...out], done: true });
  return steps;
}

registerWidget("db-04-01-inverted", (root) => {
  const state = { q: 0, step: 0, predicted: null, rerender: null };

  function render() {
    const [t1, t2] = II_QUERIES[state.q];
    const steps = iiSteps(t1, t2);
    const n = steps.length;
    state.step = Math.min(state.step, n - 1);
    const s = steps[state.step];

    let body = "";
    [
      [t1, II_POST[t1], s.i, 40],
      [t2, II_POST[t2], s.j, 110],
    ].forEach(([term, list, ptr, y]) => {
      body += tx(16, y + 20, term, { weight: 700 });
      list.forEach((d, k) => {
        const x = 120 + k * 64;
        const cur = k === ptr && !s.done;
        const passed = k < ptr;
        body += box(x, y, 54, 30, {
          fill: cur ? (s.match ? "var(--ok-soft)" : "var(--rubric-soft)") : "var(--bone-elevated)",
          stroke: cur ? (s.match ? "var(--ok)" : "var(--rubric)") : passed ? "var(--rule)" : "var(--ink)",
          sw: cur ? 1.8 : 1,
        });
        body += tx(x + 27, y + 20, String(d), { anchor: "middle", weight: 700, size: 13, fill: passed ? "var(--slate)" : "var(--ink)" });
      });
      if (!s.done) {
        const px = 120 + ptr * 64 + 27;
        const up = y === 40;
        body += `<path d="M${px} ${up ? 18 : 162} V${up ? 36 : 144}" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#db-04-01-inverted-arr)"/>`;
      }
    });
    body += tx(340, 60, "result", { size: 10.5, weight: 600, fill: "var(--slate)" });
    body += box(340, 70, 200, 40, { fill: s.out.length ? "var(--ok-soft)" : "var(--bone)", stroke: s.out.length ? "var(--ok)" : "var(--rule-strong)" });
    body += tx(352, 95, s.out.length ? `{ ${s.out.join(", ")} }` : "{ }", { weight: 700, size: 13 });

    const svg = `
      <svg viewBox="0 0 560 172" role="img" aria-label="Two sorted posting lists walked by two pointers">
        <defs>
          <marker id="db-04-01-inverted-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${body}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.07B</span>
            <h4 class="lab-title">Posting-List Intersection</h4>
          </div>
          <div class="detent-group">
            ${II_QUERIES.map(([a, b], i) => `<button type="button" data-q="${i}" class="${state.q === i ? "is-active" : ""}">${esc(`${a} AND ${b}`)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          ${stepper(state.step, n)}
          <span class="lab-toggle">docs: 1 red apple · 2 green apple · 3 red car</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${state.step + 1} of ${n}</span>
            <span>${esc(s.msg)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${s.done ? "is-ok" : ""}">${esc(
            s.done
              ? `Each pointer only moves forward, so the merge costs at most one pass over both lists: ${II_POST[t1].length} + ${II_POST[t2].length} entries here.`
              : "Both lists are sorted by document ID, so comparing the two current IDs always tells which one cannot appear in the other list."
          )}</div>
        </div>
        ${predictBar(
          state.predicted,
          `In <code>red AND apple</code>, the pointers sit at red: 3 and apple: 2. Which pointer advances?`,
          [
            ["red", "red"],
            ["apple", "apple"],
            ["both", "both"],
          ],
          "apple",
          `Every remaining ID in red's list is ≥ 3, so doc 2 can never appear there. Skipping it is safe; advancing red could skip a doc that apple still holds.`
        )}
      </div>`;

    root.querySelectorAll("[data-q]").forEach((b) =>
      b.addEventListener("click", () => {
        state.q = Number(b.dataset.q);
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, n);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.q = 0;
        state.step = 1;
        render();
      })
    );
  }

  state.rerender = render;
  render();
});

/* =========================================================================
   Plate 06.08A — The 12:00 stampede and three fixes
   ========================================================================= */
const ST_PHASES = ["11:59:59.999", "12:00:00.000", "12:00:00.050", "12:00:02"];
const HIT = (note, cache = "trending: cached") => ({ cache, kind: "hit", db: 0, workers: "10,000 hits", note, cls: "is-ok" });
const ST_MODES = {
  none: {
    label: "No protection",
    phases: [
      HIT("Every worker hits; the database is idle for this query."),
      { cache: "key expired", kind: "empty", db: 10000, workers: "10,000 misses", note: "The 5-minute TTL ends. Every worker misses at once and does the reasonable thing: query the database and fill the cache.", cls: "is-bad" },
      { cache: "still empty", kind: "empty", db: 10000, workers: "10,000 waiting", note: "Nobody has finished the 400 ms query, so the cache stays empty while the database runs 10,000 concurrent copies.", cls: "is-bad" },
      { cache: "still empty", kind: "empty", db: 10000, workers: "timeouts", note: "Connection pool exhausted, CPU at 100%, queries timing out. No copy finishes, so the cache never refills.", cls: "is-bad" },
    ],
  },
  lease: {
    label: "Lease",
    phases: [
      HIT("Every worker hits; the database is idle for this query."),
      { cache: "miss + lease token 42", kind: "lease", db: 1, workers: "1 lease, 9,999 told retry", note: "The first misser gets lease token 42. Everyone else is told the lease is held and to retry in 10 ms.", cls: "is-warn" },
      { cache: "lease held", kind: "lease", db: 1, workers: "9,999 retrying", note: "One 400 ms query runs. The others retry the cache every 10 ms and keep missing briefly.", cls: "is-warn" },
      HIT("Client 1 set the value with token 42 about 400 ms after expiry, and the retries hit. The database saw one query instead of 10,000."),
    ],
  },
  xfetch: {
    label: "Early recompute",
    phases: [
      HIT("As expiry neared, one reader's random draw crossed the threshold: it recomputed and reset the TTL while everyone else kept hitting.", "refreshed early"),
      HIT("The key no longer expires at 12:00:00, so nobody misses."),
      HIT("The key no longer expires at 12:00:00, so nobody misses."),
      HIT("The key no longer expires at 12:00:00, so nobody misses."),
    ],
  },
  background: {
    label: "Background refresh",
    phases: [
      HIT("A scheduled job recomputed the hot key and rewrote it before its TTL ran out.", "rewritten by job"),
      HIT("Readers never see a miss for this key."),
      HIT("Readers never see a miss for this key."),
      HIT("Readers never see a miss for this key."),
    ],
  },
};

registerWidget("db-04-02-stampede", (root) => {
  const state = { mode: "none", step: 1, predicted: null, rerender: null };

  function render() {
    const ph = ST_MODES[state.mode].phases[state.step];
    const c = { hit: ["var(--ok-soft)", "var(--ok)"], empty: ["var(--rubric-soft)", "var(--rubric)"], lease: ["var(--warn-soft)", "var(--warn)"] }[ph.kind];
    const load = ph.db ? (Math.log10(ph.db) + 1) / 5 : 0;

    let body = "";
    body += box(20, 40, 170, 60) + tx(32, 62, "web workers", { weight: 700 }) + tx(32, 84, ph.workers, { size: 10.5, fill: "var(--ink-2)" });
    body += `<path d="M192 70 H246" stroke="var(--slate)" stroke-width="1.3" marker-end="url(#db-04-02-stampede-arr)"/>`;
    body += box(250, 40, 220, 60, { fill: c[0], stroke: c[1], sw: 1.4 }) + tx(262, 62, "Redis: trending", { weight: 700 }) + tx(262, 84, ph.cache, { size: 10.5, fill: c[1] });
    body += `<path d="M472 70 H526" stroke="${ph.db ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="1.3" ${ph.db ? "" : 'stroke-dasharray="3 3"'} marker-end="url(#db-04-02-stampede-arr)"/>`;
    body += box(530, 40, 210, 60, { fill: "var(--bone-elevated)", stroke: ph.db >= 10000 ? "var(--rubric)" : "var(--ink)" });
    body += tx(542, 62, "database (400 ms query)", { size: 10.5, weight: 700 });
    body += tx(542, 84, `in flight: ${ph.db.toLocaleString("en-US")}`, { size: 10.5, fill: ph.db >= 10000 ? "var(--rubric)" : "var(--ink-2)" });
    body += tx(530, 124, "load", { size: 10, fill: "var(--slate)" });
    body += box(566, 114, 174, 14, { fill: "var(--bone)", stroke: "var(--rule-strong)" });
    if (load) body += box(566, 114, 174 * load, 14, { fill: load >= 1 ? "var(--rubric)" : "var(--warn)", stroke: "none" });

    const svg = `
      <svg viewBox="0 0 760 140" role="img" aria-label="Workers, cache, and database at one instant around the key's expiry">
        <defs>
          <marker id="db-04-02-stampede-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${body}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.08A</span>
            <h4 class="lab-title">Twelve O'Clock: One Key Expires</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(ST_MODES).map(([k, v]) => `<button type="button" data-mode="${k}" class="${state.mode === k ? "is-active" : ""}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${ST_PHASES.map((p, i) => `<button type="button" data-st="${i}" class="${state.step === i ? "is-active" : ""}">${p}</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Copies of the query in flight", ph.db.toLocaleString("en-US"), ph.db >= 10000 ? "is-bad" : ph.db ? "is-warn" : "is-ok")}
            ${readout("Cache", ph.cache)}
          </div>
          <div class="plate-note ${ph.cls}">${esc(ph.note)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `With Memcache leases, how many copies of the 400 ms query reach the database after the key expires?`,
          [
            ["one", "1"],
            ["hundred", "about 100"],
            ["all", "10,000"],
          ],
          "one",
          `Only the holder of lease token 42 may recompute. Every other misser is told to back off and retry the cache, which the holder fills.`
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
        state.mode = "lease";
        state.step = 2;
        render();
      })
    );
  }

  state.rerender = render;
  render();
});

/* =========================================================================
   Plate 06.08B — XFetch: probabilistic early recomputation
   ========================================================================= */
const XF_DELTA = 0.4;
const XF_T = [10, 1, 0.2];
const XF_R = [0.9, 0.5, 0.1, 0.01];
const XF_B = [1, 2];

function sciSmall(p) {
  if (p >= 0.001) return `${(p * 100).toFixed(1)}%`;
  const e = Math.floor(Math.log10(p));
  return `${(p / Math.pow(10, e)).toFixed(1)}e${e}`;
}

registerWidget("db-04-02-xfetch", (root) => {
  const state = { T: 1, r: 0.5, beta: 1, predicted: null };

  function render() {
    const nl = -Math.log(state.r);
    const gap = XF_DELTA * state.beta * nl;
    const refresh = gap >= state.T;
    const prob = Math.exp(-state.T / (XF_DELTA * state.beta));

    const x0 = 40;
    const W = 640;
    const axisMax = Math.max(state.T, gap) * 1.15;
    const xe = x0 + (state.T / axisMax) * W;
    const xg = x0 + (gap / axisMax) * W;
    const fmt = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));

    let body = `<line x1="${x0}" y1="70" x2="${x0 + W}" y2="70" stroke="var(--rule-strong)" stroke-width="1.2"/>`;
    body += `<line x1="${x0}" y1="60" x2="${x0}" y2="80" stroke="var(--ink)" stroke-width="1.5"/>`;
    body += tx(x0, 98, "now", { anchor: "middle", weight: 600 });
    body += `<line x1="${xe}" y1="50" x2="${xe}" y2="90" stroke="var(--rubric)" stroke-width="2"/>`;
    body += tx(xe, 40, `expiry: now + ${state.T} s`, { anchor: xe > 600 ? "end" : "middle", weight: 600, fill: "var(--rubric)" });
    body += box(x0, 64, Math.max(2, xg - x0), 12, { fill: refresh ? "var(--ok-soft)" : "var(--warn-soft)", stroke: refresh ? "var(--ok)" : "var(--warn)" });
    body += tx(Math.max(xg, x0 + 70), 120, `now + δ·β·(−ln r) = now + ${fmt(gap)} s`, {
      anchor: xg > 470 ? "end" : "start",
      size: 10.5,
      fill: refresh ? "var(--ok)" : "var(--warn)",
    });

    const svg = `
      <svg viewBox="0 0 720 132" role="img" aria-label="Timeline from now to expiry with the random early-refresh offset">
        ${body}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.08B</span>
            <h4 class="lab-title">XFetch: Who Refreshes Early</h4>
          </div>
          <div class="lab-controls">
            <div class="detent-group">
              ${XF_T.map((t) => `<button type="button" data-t="${t}" class="${state.T === t ? "is-active" : ""}">${t} s to expiry</button>`).join("")}
            </div>
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${XF_R.map((r) => `<button type="button" data-r="${r}" class="${state.r === r ? "is-active" : ""}">rand() = ${r}</button>`).join("")}
          </div>
          <div class="detent-group">
            ${XF_B.map((b) => `<button type="button" data-b="${b}" class="${state.beta === b ? "is-active" : ""}">β = ${b}</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>now − δ·β·ln(rand) ≥ expiry, δ = 0.4 s</span>
            <span class="formula-result">${refresh ? "refresh now" : "keep serving"}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("−ln(rand)", nl.toFixed(3))}
            ${readout("δ·β·(−ln rand)", `${fmt(gap)} s`)}
            ${readout("This read refreshes?", refresh ? "yes" : "no", refresh ? "is-ok" : "")}
            ${readout("P(a read refreshes)", sciSmall(prob), prob > 0.3 ? "is-warn" : "")}
          </div>
          <div class="plate-note">${esc(
            `A read refreshes when its random offset reaches past expiry, which happens with probability e^(−T/(δ·β)) = ${sciSmall(prob)} at ${state.T} s out. ` +
              (state.T >= 10
                ? "Far from expiry almost no read refreshes."
                : state.T <= 0.2
                ? "Close to expiry most reads would refresh, so in practice one of the earlier reads already has."
                : "Among many readers, typically one crosses the line slightly before expiry while the rest keep hitting.")
          )}</div>
        </div>
        ${predictBar(
          state.predicted,
          `With 1 s to expiry, β = 1 and δ = 0.4 s, about what fraction of reads decide to refresh?`,
          [
            ["zero", "≈ 0%"],
            ["eight", "≈ 8%"],
            ["half", "≈ 50%"],
          ],
          "eight",
          `A read refreshes when −ln(rand) ≥ T/(δ·β) = 2.5, i.e. rand ≤ e^(−2.5) ≈ 0.082. Closer to expiry that threshold shrinks and refreshes become likely.`
        )}
      </div>`;

    root.querySelectorAll("[data-t]").forEach((b) =>
      b.addEventListener("click", () => {
        state.T = Number(b.dataset.t);
        render();
      })
    );
    root.querySelectorAll("[data-r]").forEach((b) =>
      b.addEventListener("click", () => {
        state.r = Number(b.dataset.r);
        render();
      })
    );
    root.querySelectorAll("[data-b]").forEach((b) =>
      b.addEventListener("click", () => {
        state.beta = Number(b.dataset.b);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.T = 1;
        state.beta = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.08C — Cache-aside races: update vs delete, and stale sets
   ========================================================================= */
const RACE_MODES = {
  update: {
    label: "Update cache",
    cols: ["Writer A (x = 1)", "Writer B (x = 2)"],
    steps: [
      ["A", "write DB: x = 1", "1", "old", ""],
      ["B", "write DB: x = 2", "2", "old", ""],
      ["B", "update cache: x = 2", "2", "2", ""],
      ["A", "update cache: x = 1", "2", "1", "bad"],
    ],
    note: "The writes reached the database in one order and the cache in the other. The cache holds 1 with nothing scheduled to fix it until its TTL expires.",
  },
  delete: {
    label: "Delete key",
    cols: ["Writer A (x = 1)", "Writer B (x = 2)"],
    steps: [
      ["A", "write DB: x = 1", "1", "old", ""],
      ["B", "write DB: x = 2", "2", "old", ""],
      ["B", "delete key x", "2", "empty", ""],
      ["A", "delete key x", "2", "empty", ""],
      ["A", "next read: miss, load 2", "2", "2", "ok"],
    ],
    note: "Deletes commute: whichever order they arrive in, the key ends up empty, and the next read loads the database's value.",
  },
  stale: {
    label: "Stale set",
    cols: ["Reader R", "Writer W"],
    steps: [
      ["A", "miss; read DB: v1", "v1", "empty", ""],
      ["A", "pause (GC, slow network)", "v1", "empty", "wait"],
      ["B", "write DB: v2; delete key", "v2", "empty", ""],
      ["A", "wake; set cache = v1", "v2", "v1", "bad"],
    ],
    note: "R's late set installs a value that was already outdated, and it stays until its TTL expires. Deleting on write cannot prevent this.",
  },
  lease: {
    label: "Stale set + lease",
    cols: ["Reader R", "Writer W"],
    steps: [
      ["A", "miss + lease token; read v1", "v1", "empty", ""],
      ["A", "pause (GC, slow network)", "v1", "empty", "wait"],
      ["B", "write DB: v2; delete key", "v2", "empty", ""],
      ["A", "set(v1, token): discarded", "v2", "empty", "ok"],
      ["A", "next read: miss, load v2", "v2", "v2", "ok"],
    ],
    note: "W's delete invalidated R's lease token, so Memcache silently discards R's late set. The next read loads v2.",
  },
};
const RACE_KIND = {
  "": ["var(--bone-elevated)", "var(--ink)"],
  wait: ["var(--warn-soft)", "var(--warn)"],
  bad: ["var(--rubric-soft)", "var(--rubric)"],
  ok: ["var(--ok-soft)", "var(--ok)"],
};

registerWidget("db-04-02-races", (root) => {
  const state = { mode: "update", step: 0, predicted: null, rerender: null };

  function render() {
    const m = RACE_MODES[state.mode];
    const n = m.steps.length;
    state.step = Math.min(state.step, n - 1);
    const st = state.step;

    let body = tx(56, 22, m.cols[0], { size: 10.5, weight: 600 }) + tx(316, 22, m.cols[1], { size: 10.5, weight: 600 });
    body += tx(620, 22, "DB", { size: 10.5, weight: 600, anchor: "middle" }) + tx(715, 22, "Cache", { size: 10.5, weight: 600, anchor: "middle" });
    m.steps.forEach(([lane, text, db, cache, kind], i) => {
      const y = 32 + i * 30;
      const x = lane === "A" ? 56 : 316;
      body += tx(36, y + 17, String(i + 1), { anchor: "end", size: 10, fill: "var(--slate)" });
      if (i > st) {
        body += box(x, y, 250, 24, { fill: "var(--bone)", stroke: "var(--rule)", dash: "3 3" });
        return;
      }
      const [fill, stroke] = RACE_KIND[kind];
      body += box(x, y, 250, 24, { fill, stroke, sw: i === st ? 1.6 : 1 });
      body += tx(x + 8, y + 16, text, { size: 10.5, weight: i === st ? 600 : 400, fill: kind ? stroke : "var(--ink)" });
      const stale = cache !== "empty" && cache !== "old" && cache !== db;
      body += box(585, y, 70, 24, { fill: "var(--bone-elevated)", stroke: "var(--rule-strong)" }) + tx(620, y + 16, db, { anchor: "middle", weight: 600 });
      body += box(670, y, 90, 24, { fill: stale ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: stale ? "var(--rubric)" : "var(--rule-strong)" });
      body += tx(715, y + 16, cache, { anchor: "middle", weight: 600, fill: stale ? "var(--rubric)" : cache === "empty" || cache === "old" ? "var(--slate)" : "var(--ink)" });
    });

    const svg = `
      <svg viewBox="0 0 780 ${32 + 5 * 30}" role="img" aria-label="Two actors' steps with the database and cache value after each">
        ${body}
      </svg>`;

    const last = m.steps[st];
    const stale = last[3] !== "empty" && last[3] !== "old" && last[3] !== last[2];
    const fin = st === n - 1;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.08C</span>
            <h4 class="lab-title">Cache-Aside Races</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(RACE_MODES).map(([k, v]) => `<button type="button" data-mode="${k}" class="${state.mode === k ? "is-active" : ""}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          ${stepper(st, n)}
          <span class="lab-toggle">Step ${st + 1} of ${n}</span>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("DB", last[2])}
            ${readout("Cache", last[3], stale ? "is-bad" : fin ? "is-ok" : "")}
          </div>
          <div class="plate-note ${fin ? (stale ? "is-bad" : "is-ok") : ""}">${esc(fin ? m.note : `${m.cols[last[0] === "A" ? 0 : 1]}: ${last[1]}`)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Two writers update the cache instead of deleting it: A writes the DB first, B second, but A's cache update lands last. What does the cache hold for <code>x</code>?`,
          [
            ["two", "2"],
            ["one", "1"],
            ["empty", "empty"],
          ],
          "one",
          `The cache keeps whichever update arrived last, A's 1, while the DB holds B's 2. Nothing fixes it until the TTL expires, which is why cache-aside deletes instead.`
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, n);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "update";
        state.step = 3;
        render();
      })
    );
  }

  state.rerender = render;
  render();
});

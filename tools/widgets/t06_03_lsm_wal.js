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

const TOMB = "⊗";

/* =========================================================================
   Plate 06.05A — Writes, a delete, flushes, and newest-first lookups
   ========================================================================= */
const LSM_F1 = { n: "F1", kv: [["a", "1"], ["b", "2"], ["c", "3"]] };
const LSM_F2 = { n: "F2", kv: [["a", TOMB], ["b", "20"], ["d", "4"]] };
const LSM_STEPS = [
  { label: "Empty", code: "(empty; memtable flushes after 3 writes)", mem: [], files: [] },
  { label: "put a, c, b", code: "put(a, 1); put(c, 3); put(b, 2);", mem: LSM_F1.kv, files: [] },
  { label: "Flush", code: "flush memtable → F1", mem: [], files: [LSM_F1] },
  { label: "put b, del a, put d", code: "put(b, 20); delete(a); put(d, 4);", mem: LSM_F2.kv, files: [LSM_F1] },
  { label: "Flush", code: "flush memtable → F2", mem: [], files: [LSM_F2, LSM_F1] },
];
const LSM_KEYS = ["b", "c", "a", "z"];

function lsmLookup(step, key) {
  const structs = [{ n: "Memtable", kv: step.mem, mem: true }, ...step.files];
  const probes = [];
  let result = null;
  let blocks = 0;
  for (const s of structs) {
    if (result !== null) {
      probes.push({ s, text: "not checked", cls: "skip" });
      continue;
    }
    const hit = s.kv.find(([k]) => k === key);
    if (s.mem) {
      if (!hit) probes.push({ s, text: "miss", cls: "miss" });
      else if (hit[1] === TOMB) {
        probes.push({ s, text: `${key}=${TOMB}: tombstone`, cls: "tomb" });
        result = "not found";
      } else {
        probes.push({ s, text: `${key}=${hit[1]}: hit`, cls: "hit" });
        result = hit[1];
      }
      continue;
    }
    if (!hit) {
      probes.push({ s, text: "Bloom: definitely not here", cls: "miss" });
      continue;
    }
    blocks += 1;
    if (hit[1] === TOMB) {
      probes.push({ s, text: `block read: ${key}=${TOMB} tombstone`, cls: "tomb" });
      result = "not found";
    } else {
      probes.push({ s, text: `block read: ${key}=${hit[1]} hit`, cls: "hit" });
      result = hit[1];
    }
  }
  return { probes, result: result === null ? "not found" : result, blocks };
}

registerWidget("db-03-01-lsmtrace", (root) => {
  const state = { step: 4, key: "b", predicted: null };

  function render() {
    const st = LSM_STEPS[state.step];
    const lk = lsmLookup(st, state.key);

    let body = tx(20, 20, "NEWEST → OLDEST", { size: 10, weight: 600, fill: "var(--slate)" });
    const n = lk.probes.length;
    lk.probes.forEach((p, i) => {
      const x = 20 + i * 240;
      const isMem = p.s.mem;
      body += box(x, 30, 220, 88, { fill: isMem ? "var(--bone-recessed)" : "var(--bone-elevated)" });
      body += tx(x + 10, 48, isMem ? "Memtable (RAM)" : `L0 · ${p.s.n} (immutable)`, { size: 10.5, weight: 700 });
      if (!p.s.kv.length) body += tx(x + 10, 84, "empty", { size: 10.5, fill: "var(--slate)" });
      p.s.kv.forEach(([k, v], j) => {
        const cx = x + 10 + j * 68;
        const isKey = k === state.key && p.cls !== "skip";
        const tomb = v === TOMB;
        body += box(cx, 62, 62, 28, {
          fill: isKey ? (tomb ? "var(--rubric-soft)" : "var(--ok-soft)") : "var(--bone)",
          stroke: isKey ? (tomb ? "var(--rubric)" : "var(--ok)") : "var(--rule-strong)",
          sw: isKey ? 1.5 : 1,
        });
        body += tx(cx + 31, 81, `${k}=${v}`, { anchor: "middle", weight: 600, fill: tomb ? "var(--rubric)" : "var(--ink)" });
      });
      if (!isMem) body += tx(x + 10, 108, `Bloom + sparse index`, { size: 9.5, fill: "var(--slate)" });
      const pc = { hit: "var(--ok)", tomb: "var(--rubric)", miss: "var(--ink-2)", skip: "var(--slate)" }[p.cls];
      body += tx(x + 10, 140, p.text, { size: 10.5, weight: p.cls === "hit" || p.cls === "tomb" ? 700 : 400, fill: pc });
      if (i + 1 < n) body += `<path d="M${x + 222} 74 H${x + 236}" stroke="var(--slate)" stroke-width="1.2" marker-end="url(#db-03-01-lsmtrace-arr)"/>`;
    });
    if (!st.files.length) {
      body += box(260, 30, 220, 88, { fill: "var(--bone)", stroke: "var(--rule-strong)", dash: "4 3" });
      body += tx(370, 78, "no SSTables yet", { anchor: "middle", size: 10.5, fill: "var(--slate)" });
    }

    const svg = `
      <svg viewBox="0 0 740 156" role="img" aria-label="Memtable and L0 SSTables probed newest first for one key">
        <defs>
          <marker id="db-03-01-lsmtrace-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${body}
      </svg>`;

    const found = lk.result !== "not found";
    let note = `get(${state.key}) checks the memtable, then every L0 file newest first, and stops at the first entry for the key.`;
    if (state.key === "a" && lk.probes.some((p) => p.cls === "tomb"))
      note = "The newest entry for a is a tombstone, so the lookup stops there and reports not found. The older a=1 in F1 is shadowed, not erased.";
    else if (state.key === "z") note = "z is in no structure. Every SSTable's Bloom filter answers definitely not here, so the miss costs no data block reads.";
    else if (found && lk.probes.some((p) => p.cls === "skip"))
      note = `The newest ${state.key} wins; older files are not checked because anything there is shadowed.`;
    else if (state.key === "c" && found && state.step === 4) note = "F2's Bloom filter rules c out without reading a block, so the only block read is F1's.";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.05A</span>
            <h4 class="lab-title">LSM Write Path and Point Lookup</h4>
          </div>
          <div class="detent-group">
            ${LSM_STEPS.map((s, i) => `<button type="button" data-st="${i}" class="${state.step === i ? "is-active" : ""}">${i}. ${esc(s.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${LSM_KEYS.map((k) => `<button type="button" data-key="${k}" class="${state.key === k ? "is-active" : ""}">get(${k})</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${state.step}</span>
            <span>${esc(st.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout(`get(${state.key})`, lk.result, found ? "is-ok" : "")}
            ${readout("Data blocks read", String(lk.blocks))}
          </div>
          <div class="plate-note">${esc(note)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `After both flushes, F2 holds <code>a=⊗</code> and F1 holds <code>a=1</code>. What does <code>get(a)</code> return?`,
          [
            ["one", "1"],
            ["nf", "not found"],
            ["err", "an error"],
          ],
          "nf",
          `Lookups stop at the newest entry for the key. In F2 that is a tombstone, which shadows F1's older <code>a=1</code> exactly as a newer value would.`
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-key]").forEach((b) =>
      b.addEventListener("click", () => {
        state.key = b.dataset.key;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 4;
        state.key = "a";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.05B — Compacting F2 + F1, and when a tombstone may go
   ========================================================================= */
const CP_KEYS = ["a", "b", "c", "d"];
const CP_F2 = { a: TOMB, b: "20", d: "4" };
const CP_F1 = { a: "1", b: "2", c: "3" };
const CP_MODES = {
  keep: { label: "Into L1, keep ⊗" },
  drop: { label: "Into L1, drop ⊗ (bug)" },
  bottom: { label: "Into bottom level" },
};

registerWidget("db-03-01-compaction", (root) => {
  const state = { mode: "keep", step: 0, predicted: null };

  function render() {
    const st = state.step;
    const bottom = state.mode === "bottom";
    const dropTomb = state.mode !== "keep";

    const out = {};
    CP_KEYS.forEach((k, i) => {
      if (i >= st) return;
      const v = k in CP_F2 ? CP_F2[k] : CP_F1[k];
      out[k] = v === TOMB && dropTomb ? "dropped" : v;
    });

    let body = "";
    const rows = [
      ["F2 (newer)", CP_F2, 34],
      ["F1 (older)", CP_F1, 80],
    ];
    CP_KEYS.forEach((k, i) => body += tx(150 + i * 130 + 55, 24, k, { anchor: "middle", weight: 700, fill: "var(--slate)" }));
    rows.forEach(([label, data, y]) => {
      body += tx(16, y + 21, label, { size: 10.5, weight: 600 });
      CP_KEYS.forEach((k, i) => {
        const x = 150 + i * 130;
        const has = k in data;
        const done = i < st;
        const winner = has && (data === CP_F2 || !(k in CP_F2));
        const cur = i === st - 1;
        let fill = "var(--bone)";
        let stroke = "var(--rule)";
        let fc = has ? "var(--ink)" : "var(--slate)";
        if (done && has) {
          fill = winner ? "var(--ok-soft)" : "var(--bone-recessed)";
          stroke = winner ? "var(--ok)" : "var(--rule-strong)";
          fc = winner ? "var(--ink)" : "var(--slate)";
        }
        body += box(x, y, 110, 32, { fill, stroke, sw: cur ? 1.8 : 1, dash: done && has && !winner ? "4 3" : "" });
        body += tx(x + 55, y + 21, has ? `${k}=${data[k]}${done && !winner ? " shadowed" : ""}` : "—", { anchor: "middle", size: 10.5, fill: data[k] === TOMB ? "var(--rubric)" : fc });
      });
    });
    body += tx(16, 157, bottom ? "Output (bottom)" : "Output (L1)", { size: 10.5, weight: 700 });
    CP_KEYS.forEach((k, i) => {
      const x = 150 + i * 130;
      const v = out[k];
      const drop = v === "dropped";
      body += box(x, 136, 110, 32, {
        fill: v === undefined ? "var(--bone)" : drop ? (bottom ? "var(--ok-soft)" : "var(--rubric-soft)") : "var(--bone-elevated)",
        stroke: v === undefined ? "var(--rule)" : drop ? (bottom ? "var(--ok)" : "var(--rubric)") : "var(--ink)",
        dash: v === undefined ? "3 3" : "",
      });
      if (v !== undefined) body += tx(x + 55, 157, drop ? "a dropped" : `${k}=${v}`, { anchor: "middle", weight: 600, fill: v === TOMB || (drop && !bottom) ? "var(--rubric)" : "var(--ink)" });
    });
    if (!bottom) {
      const res = state.mode === "drop" && st >= 1;
      body += box(150, 194, 500, 30, { fill: res ? "var(--rubric-soft)" : "var(--bone-recessed)", stroke: res ? "var(--rubric)" : "var(--rule-strong)", dash: "4 3" });
      body += tx(162, 214, res ? "L2 (deeper): older a, now visible again" : "L2 (deeper): may still hold an older a", { size: 10.5, fill: res ? "var(--rubric)" : "var(--ink-2)" });
    }

    const svg = `
      <svg viewBox="0 0 680 ${bottom ? 182 : 236}" role="img" aria-label="Merging two SSTables key by key into one output file">
        ${body}
      </svg>`;

    let getA = "—";
    let getCls = "";
    if (st >= 1) {
      if (state.mode === "drop") {
        getA = "older a resurrected";
        getCls = "is-bad";
      } else {
        getA = "not found";
        getCls = "is-ok";
      }
    }
    const notes = {
      keep: "Each key keeps only its newest version, so b=2 is gone. The tombstone for a survives because a deeper level might still hold an older a.",
      drop: "Dropping the tombstone before the bottom level lets the older a in L2 become the newest entry. The deleted key reappears on the next lookup.",
      bottom: "Nothing older exists below the bottom level, so the tombstone has nothing left to shadow and is dropped along with a=1.",
    };
    const done = st === CP_KEYS.length;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.05B</span>
            <h4 class="lab-title">Compaction: Merge F2 and F1</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(CP_MODES).map(([k, v]) => `<button type="button" data-mode="${k}" class="${state.mode === k ? "is-active" : ""}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${["Inputs", "Key a", "Key b", "Key c", "Key d"].map((l, i) => `<button type="button" data-st="${i}" class="${st === i ? "is-active" : ""}">${l}</button>`).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Output entries", st ? Object.values(out).filter((v) => v !== "dropped").length + " of " + st + " keys so far" : "—")}
            ${readout("get(a) afterwards", getA, getCls)}
          </div>
          <div class="plate-note ${done || st >= 1 ? (state.mode === "drop" ? "is-bad" : "is-ok") : ""}">${esc(
            st === 0 ? "Both inputs are sorted, so compaction walks them together like the merge step of merge sort, one key at a time." : notes[state.mode]
          )}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Compacting into L1 with deeper levels below it, what happens to <code>a=⊗</code>?`,
          [
            ["drop", "Dropped"],
            ["keep", "Kept in the output"],
            ["merge", "Becomes a=1"],
          ],
          "keep",
          `A tombstone can only be dropped where nothing older can exist. L2 may still hold an older <code>a</code>, so dropping it now would bring that value back.`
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
        state.mode = "keep";
        state.step = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.06A — Steal / no-force: what the disk holds at the crash
   ========================================================================= */
registerWidget("db-03-02-stealforce", (root) => {
  const state = { steal: true, force: false, predicted: null };

  function render() {
    const redo = !state.force;
    const undo = state.steal;

    let body = tx(20, 22, "DISK PAGES AT THE CRASH", { size: 10, weight: 600, fill: "var(--slate)" });
    ["P1", "P2", "P3"].forEach((p, i) => {
      const x = 20 + i * 150;
      body += box(x, 32, 140, 50, { fill: redo ? "var(--warn-soft)" : "var(--ok-soft)", stroke: redo ? "var(--warn)" : "var(--ok)" });
      body += tx(x + 10, 52, `${p} · T1 (committed)`, { size: 10.5, weight: 600 });
      body += tx(x + 10, 71, redo ? "old: lacks T1 change" : "has T1's change", { size: 10, fill: redo ? "var(--warn)" : "var(--ok)" });
    });
    body += box(470, 32, 200, 50, { fill: undo ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: undo ? "var(--rubric)" : "var(--ok)" });
    body += tx(480, 52, "T2's page (uncommitted)", { size: 10.5, weight: 600 });
    body += tx(480, 71, undo ? "stolen: holds T2's change" : "old: never flushed", { size: 10, fill: undo ? "var(--rubric)" : "var(--ok)" });

    body += tx(20, 112, "LOG ON DISK", { size: 10, weight: 600, fill: "var(--slate)" });
    ["T1 updates P1–P3", "T1 COMMIT (fsync)", "T2 update"].forEach((l, i) => {
      body += box(20 + i * 170, 120, 160, 28, { fill: "var(--bone-recessed)" });
      body += tx(30 + i * 170, 138, l, { size: 10.5 });
    });

    body += tx(20, 178, "RECOVERY MUST", { size: 10, weight: 600, fill: "var(--slate)" });
    [
      ["REDO", redo, "restore T1's missing changes"],
      ["UNDO", undo, "remove T2's change from disk"],
    ].forEach(([name, need, why], i) => {
      const x = 20 + i * 330;
      body += box(x, 186, 320, 30, { fill: need ? "var(--bone-elevated)" : "var(--bone)", stroke: need ? "var(--ink)" : "var(--rule)", dash: need ? "" : "4 3" });
      body += tx(x + 10, 205, need ? `${name}: ${why}` : `${name}: not needed`, { size: 10.5, weight: need ? 700 : 400, fill: need ? "var(--ink)" : "var(--slate)" });
    });

    const svg = `
      <svg viewBox="0 0 690 226" role="img" aria-label="Disk pages, log, and recovery work under the chosen buffer policies">
        ${body}
      </svg>`;

    const costs = [];
    if (!state.steal) costs.push("No-steal pins every page a transaction touches until it commits, so one large transaction can exhaust the buffer pool.");
    if (state.force) costs.push("Force makes every commit wait for random writes of every page it touched.");
    if (state.steal && !state.force) costs.push("Steal and no-force keep runtime fast: commit costs one sequential log flush, and frames can be freed at any time. Recovery pays by doing both undo and redo: ARIES.");
    const cls = state.steal && !state.force ? "is-ok" : "is-warn";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.06A</span>
            <h4 class="lab-title">Buffer Policies Decide Recovery Work</h4>
          </div>
          <div class="lab-controls">
            <div class="detent-group">
              <button type="button" data-steal="1" class="${state.steal ? "is-active" : ""}">Steal</button>
              <button type="button" data-steal="0" class="${!state.steal ? "is-active" : ""}">No-steal</button>
            </div>
            <div class="detent-group">
              <button type="button" data-force="0" class="${!state.force ? "is-active" : ""}">No-force</button>
              <button type="button" data-force="1" class="${state.force ? "is-active" : ""}">Force</button>
            </div>
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            ${readout("Redo pass", redo ? "needed" : "not needed", redo ? "is-warn" : "is-ok")}
            ${readout("Undo pass", undo ? "needed" : "not needed", undo ? "is-warn" : "is-ok")}
          </div>
          <div class="plate-note ${cls}">${esc(costs.join(" "))}</div>
        </div>
        ${predictBar(
          state.predicted,
          `T1 committed but none of its pages reached disk; one of T2's uncommitted pages was flushed to free a frame. Under steal + no-force, what must recovery do?`,
          [
            ["undo", "Undo only"],
            ["redo", "Redo only"],
            ["both", "Both"],
          ],
          "both",
          `No-force means committed changes can be missing from disk, so redo restores them from the log. Steal means uncommitted changes can be on disk, so undo removes them.`
        )}
      </div>`;

    root.querySelectorAll("[data-steal]").forEach((b) =>
      b.addEventListener("click", () => {
        state.steal = b.dataset.steal === "1";
        render();
      })
    );
    root.querySelectorAll("[data-force]").forEach((b) =>
      b.addEventListener("click", () => {
        state.force = b.dataset.force === "1";
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.steal = true;
        state.force = false;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 06.06B — ARIES recovery: analysis, redo, undo, record by record
   ========================================================================= */
const AR_LOG = [
  { lsn: 90, text: "checkpoint" },
  { lsn: 100, text: "T1 P1 A 5→6" },
  { lsn: 110, text: "T2 P2 B 7→8" },
  { lsn: 120, text: "T1 P3 C 1→2" },
  { lsn: 130, text: "T1 COMMIT" },
  { lsn: 140, text: "T2 P1 D 3→4" },
  { lsn: 150, text: "CLR P1 D 4→3", clr: true },
  { lsn: 160, text: "CLR P2 B 8→7", clr: true },
  { lsn: 170, text: "T2 END", clr: true },
];
const AR_P0 = { P1: [50, "A=5 D=3"], P2: [110, "B=8"], P3: [50, "C=1"] };
const AR_STEPS = [
  { phase: "Crash", cur: null, written: 140, pages: AR_P0, att: "—", dpt: "—", note: "Disk at the crash: P2 was stolen with T2's change (LSN 110); P1 and P3 still hold page LSN 50. The checkpoint at 90 recorded no active transactions and no dirty pages." },
  { phase: "Analysis", cur: 100, written: 140, pages: AR_P0, att: "T1", dpt: "P1→100", note: "Scan forward from the checkpoint. T1 becomes active; P1 is first dirtied at 100." },
  { phase: "Analysis", cur: 110, written: 140, pages: AR_P0, att: "T1, T2", dpt: "P1→100 P2→110", note: "T2 becomes active; P2's recLSN is 110." },
  { phase: "Analysis", cur: 120, written: 140, pages: AR_P0, att: "T1, T2", dpt: "P1→100 P2→110 P3→120", note: "P3 enters the dirty page table at 120." },
  { phase: "Analysis", cur: 130, written: 140, pages: AR_P0, att: "T2", dpt: "P1→100 P2→110 P3→120", note: "T1's commit record removes it from the active set." },
  { phase: "Analysis", cur: 140, written: 140, pages: AR_P0, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "P1 is already dirty, so its recLSN stays 100. T2 never committed: it is the loser. Redo starts at the smallest recLSN, 100." },
  { phase: "Redo", cur: 100, written: 140, pages: { ...AR_P0, P1: [100, "A=6 D=3"] }, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "P1's page LSN 50 < 100, so apply A = 6 and set page LSN 100." },
  { phase: "Redo", cur: 110, written: 140, pages: { ...AR_P0, P1: [100, "A=6 D=3"] }, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "P2's page LSN 110 ≥ 110: the change is already on disk, so skip it.", cls: "is-ok" },
  { phase: "Redo", cur: 120, written: 140, pages: { ...AR_P0, P1: [100, "A=6 D=3"], P3: [120, "C=2"] }, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "P3's page LSN 50 < 120: apply C = 2." },
  { phase: "Redo", cur: 140, written: 140, pages: { P1: [140, "A=6 D=4"], P2: [110, "B=8"], P3: [120, "C=2"] }, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "Redo repeats history, including the loser's change: D = 4. Every page is now exactly as it was in memory at the crash." },
  { phase: "Undo", cur: 150, written: 150, pages: { P1: [150, "A=6 D=3"], P2: [110, "B=8"], P3: [120, "C=2"] }, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "Undo T2 newest first. Reversing 140 writes CLR 150 (D 4 → 3), whose next-to-undo pointer is 110.", cls: "is-warn" },
  { phase: "Undo", cur: 160, written: 160, pages: { P1: [150, "A=6 D=3"], P2: [160, "B=7"], P3: [120, "C=2"] }, att: "T2 (loser)", dpt: "P1→100 P2→110 P3→120", note: "Reversing 110 writes CLR 160 (B 8 → 7); nothing is left to undo.", cls: "is-warn" },
  { phase: "Undo", cur: 170, written: 170, pages: { P1: [150, "A=6 D=3"], P2: [160, "B=7"], P3: [120, "C=2"] }, att: "—", dpt: "P1→100 P2→110 P3→120", note: "T2 END. A = 6 and C = 2 survive because T1 committed; B = 7 and D = 3 because T2 never did.", cls: "is-ok" },
];

registerWidget("db-03-02-aries", (root) => {
  const state = { step: 0, predicted: null };

  function render() {
    const n = AR_STEPS.length;
    const s = AR_STEPS[state.step];

    let body = tx(12, 18, "LOG", { size: 10, weight: 600, fill: "var(--slate)" });
    AR_LOG.forEach((r, i) => {
      const x = 12 + i * 84;
      const present = r.lsn <= s.written;
      const cur = r.lsn === s.cur;
      const fill = !present ? "var(--bone)" : cur ? "var(--rubric-soft)" : r.clr ? "var(--warn-soft)" : "var(--bone-elevated)";
      body += box(x, 26, 80, 46, { fill, stroke: cur ? "var(--rubric)" : present ? "var(--ink)" : "var(--rule)", sw: cur ? 1.8 : 1, dash: present ? "" : "3 3" });
      if (present) {
        body += tx(x + 6, 43, `LSN ${r.lsn}`, { size: 10, weight: 700, fill: cur ? "var(--rubric)" : "var(--ink)" });
        body += tx(x + 6, 62, r.text, { size: 9.5, fill: "var(--ink-2)" });
      }
    });

    body += tx(12, 98, "PAGES (DISK + BUFFER)", { size: 10, weight: 600, fill: "var(--slate)" });
    ["P1", "P2", "P3"].forEach((p, i) => {
      const x = 12 + i * 254;
      const [lsn, vals] = s.pages[p];
      const changed = state.step > 0 && AR_STEPS[state.step - 1].pages[p][0] !== lsn;
      body += box(x, 106, 240, 48, { fill: changed ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: changed ? "var(--ok)" : "var(--ink)" });
      body += tx(x + 10, 125, `${p} · page LSN ${lsn}`, { size: 10.5, weight: 700 });
      body += tx(x + 10, 144, vals, { size: 11 });
    });

    body += tx(12, 180, "ANALYSIS TABLES", { size: 10, weight: 600, fill: "var(--slate)" });
    body += box(12, 188, 240, 30, { fill: "var(--bone-recessed)" });
    body += tx(22, 207, `active: ${s.att}`, { size: 10.5 });
    body += box(266, 188, 494, 30, { fill: "var(--bone-recessed)" });
    body += tx(276, 207, `dirty pages (recLSN): ${s.dpt}`, { size: 10.5 });

    const svg = `
      <svg viewBox="0 0 772 228" role="img" aria-label="Log records, page LSNs, and analysis tables during ARIES recovery">
        ${body}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 06.06B</span>
            <h4 class="lab-title">ARIES Recovery: Analysis, Redo, Undo</h4>
          </div>
          ${stepper(state.step, n)}
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">${esc(s.phase)}</span>
            <span>${s.cur === null ? "power fails after LSN 140" : `LSN ${s.cur}`} · step ${state.step + 1} of ${n}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${s.cls || ""}">${esc(s.note)}</div>
        </div>
        ${predictBar(
          state.predicted,
          `Power fails again right after CLR 150 is written. Where does the next recovery's undo resume?`,
          [
            ["140", "Undo 140 again"],
            ["110", "At LSN 110"],
            ["none", "Nothing left to undo"],
          ],
          "110",
          `Redo replays CLR 150 like any change (D = 3 again), and undo follows its next-to-undo pointer to 110. CLRs are never undone, so 140 is not reversed twice.`
        )}
      </div>`;

    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.nav;
        if (a === "prev") state.step = Math.max(0, state.step - 1);
        else if (a === "next") state.step = Math.min(n - 1, state.step + 1);
        else state.step = 0;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 10;
        render();
      })
    );
  }

  render();
});

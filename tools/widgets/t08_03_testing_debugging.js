import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and control helpers for this module's plates */
const MONO = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  const a = [`x="${x}"`, `y="${y}"`, MONO, `font-size="${o.size || 11}"`, `fill="${o.fill || "var(--ink)"}"`];
  if (o.weight) a.push(`font-weight="${o.weight}"`);
  if (o.anchor) a.push(`text-anchor="${o.anchor}"`);
  return `<text ${a.join(" ")}>${esc(s)}</text>`;
}

function box(x, y, w, h, fill, stroke, o = {}) {
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${o.sw || 1}"${dash}/>`;
}

function ln(x1, y1, x2, y2, stroke, o = {}) {
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : "";
  const mk = o.marker ? ` marker-end="url(#${o.marker})"` : "";
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${o.sw || 1.2}"${dash}${mk}/>`;
}

function detent(attr, items, cur) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${v}" class="${String(v) === String(cur) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function bind(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(b.dataset[attr])));
}

function toggle(key, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-tog="${key}" ${on ? "checked" : ""}>${label}</label>`;
}

function bindToggles(root, state, render) {
  root.querySelectorAll("[data-tog]").forEach((el) =>
    el.addEventListener("change", (e) => {
      state[el.dataset.tog] = e.target.checked;
      render();
    })
  );
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predict(cur, prompt, choices, why) {
  const pick = choices.find((c) => c.id === cur);
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map((c) => `<button type="button" data-pred="${c.id}" class="${cur === c.id ? (c.ok ? "is-active" : "is-rubric") : ""}">${esc(c.label)}</button>`)
        .join("")}</div>
    </div>
    ${pick ? `<div class="predict-verdict ${pick.ok ? "is-ok" : "is-bad"}"><strong>${pick.ok ? "Correct. " : "Not quite. "}</strong>${why}</div>` : ""}
  </div>`;
}

/* =========================================================================
   Plate 08.05A — Differential test against an oracle, and why shrinking stops at 3
   ========================================================================= */
const SHRINK_OPS = [
  { key: "p0", label: 'put(0, "a")' },
  { key: "e0", label: "erase(0)" },
  { key: "p8", label: 'put(8, "b")' },
];

function runMap(ops, fixed) {
  const cap = 8;
  const slots = new Array(cap).fill(null); // null = empty, "T" = tombstone, {k, v}
  const oracle = new Map();
  let putPath = [];
  const find = (k) => {
    const path = [];
    for (let i = 0; i < cap; i++) {
      const idx = (k + i) % cap;
      const s = slots[idx];
      path.push(idx);
      if (s === null) return { idx: -1, path, why: "empty" };
      if (s === "T") {
        if (!fixed) return { idx: -1, path, why: "tombstone" };
        continue;
      }
      if (s.k === k) return { idx, path, why: "hit" };
    }
    return { idx: -1, path, why: "full" };
  };
  ops.forEach((op) => {
    if (op === "p0" || op === "p8") {
      const k = op === "p0" ? 0 : 8;
      const v = op === "p0" ? "a" : "b";
      oracle.set(k, v);
      const path = [];
      for (let i = 0; i < cap; i++) {
        const idx = (k + i) % cap;
        const s = slots[idx];
        path.push(idx);
        if (s === null || (s !== "T" && s.k === k)) {
          slots[idx] = { k, v };
          break;
        }
      }
      if (k === 8) putPath = path;
    } else {
      oracle.delete(0);
      const f = find(0);
      if (f.idx >= 0) slots[f.idx] = "T";
    }
  });
  const got = find(8);
  const gotVal = got.idx >= 0 ? slots[got.idx].v : null;
  const want = oracle.has(8) ? oracle.get(8) : null;
  return { slots, putPath, getPath: got.path, getWhy: got.why, gotVal, want, fail: gotVal !== want };
}

registerWidget("des-03-01-shrink", (root) => {
  const state = { p0: true, e0: true, p8: true, fixed: false, pred: null };

  function render() {
    const ops = SHRINK_OPS.filter((o) => state[o.key]).map((o) => o.key);
    const r = runMap(ops, state.fixed);
    const show = (v) => (v === null ? "nullopt" : `"${v}"`);
    const P = [];

    r.slots.forEach((s, i) => {
      const x = 80 + i * 80;
      const tomb = s === "T";
      const fill = s === null ? "var(--bone)" : tomb ? "var(--warn-soft)" : "var(--bone-elevated)";
      const stroke = s === null ? "var(--rule-strong)" : tomb ? "var(--warn)" : "var(--ink)";
      P.push(tx(x + 37, 22, `slot ${i}`, { size: 9.5, anchor: "middle", fill: "var(--slate)" }));
      P.push(box(x, 30, 74, 40, fill, stroke, tomb ? { dash: "4 3", sw: 1.4 } : { sw: s === null ? 1 : 1.3 }));
      P.push(tx(x + 37, 55, s === null ? "empty" : tomb ? "tombstone" : `${s.k}: "${s.v}"`, { size: 10.5, anchor: "middle", weight: s === null ? 400 : 600, fill: s === null ? "var(--slate)" : tomb ? "var(--warn)" : "var(--ink)" }));
    });
    P.push(tx(10, 96, "put(8)", { size: 10, weight: 600, fill: "var(--slate)" }));
    P.push(tx(10, 122, "get(8)", { size: 10, weight: 600, fill: "var(--slate)" }));
    r.putPath.forEach((idx, j) => {
      const last = j === r.putPath.length - 1;
      P.push(tx(80 + idx * 80 + 37, 96, last ? "stored" : "probe on", { size: 9.5, anchor: "middle", fill: last ? "var(--ok)" : "var(--slate)" }));
    });
    r.getPath.forEach((idx, j) => {
      const last = j === r.getPath.length - 1;
      const label = !last ? "probe on" : r.getWhy === "hit" ? "found" : r.getWhy === "tombstone" ? "stops" : "empty: stop";
      const color = !last ? "var(--slate)" : r.getWhy === "hit" ? "var(--ok)" : r.getWhy === "tombstone" ? "var(--rubric)" : "var(--slate)";
      P.push(tx(80 + idx * 80 + 37, 122, label, { size: 9.5, anchor: "middle", weight: last ? 600 : 400, fill: color }));
    });
    if (!r.putPath.length) P.push(tx(84, 96, "not in this sequence", { size: 9.5, fill: "var(--slate)" }));

    const svg = `<svg viewBox="0 0 726 134" role="img" aria-label="Eight hash map slots with the probe paths of put(8) and get(8)">${P.join("")}</svg>`;

    const seq = SHRINK_OPS.filter((o) => state[o.key]).map((o) => o.label);
    const missing = SHRINK_OPS.filter((o) => !state[o.key]).map((o) => o.key);
    let note;
    let cls;
    if (r.fail) {
      cls = "is-bad";
      note = "<code>put(8)</code> hashes to slot 0, finds the tombstone left by <code>erase(0)</code>, and probes on to slot 1. <code>get(8)</code> stops at that tombstone as if the slot were empty and returns <code>nullopt</code>; <code>std::unordered_map</code> returns <code>\"b\"</code>.";
    } else if (state.fixed && !missing.length) {
      cls = "is-ok";
      note = "The fixed <code>get</code> treats a tombstone as occupied and keeps probing, so it reaches slot 1 and agrees with the oracle.";
    } else if (missing.length === 1) {
      cls = "is-ok";
      note = {
        e0: "Without the erase, key 0 still occupies slot 0. <code>get(8)</code> probes past it to slot 1 and finds <code>\"b\"</code>, so the test passes and the shrinker must keep <code>erase(0)</code>.",
        p0: "With nothing to erase, no tombstone exists. <code>put(8)</code> takes slot 0 and <code>get(8)</code> finds it, so the shrinker must keep <code>put(0, \"a\")</code>.",
        p8: "Both the map and the oracle return <code>nullopt</code> for key 8, so the test passes and the shrinker must keep <code>put(8, \"b\")</code>.",
      }[missing[0]];
      if (state.fixed) note = "With the fixed <code>get</code>, every sequence agrees with the oracle.";
    } else {
      cls = "is-ok";
      note = "The test passes. The failure needs all three operations, which is why shrinking stops at three.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.05A</span>
            <h4 class="lab-title">Differential Test: Open Addressing vs std::unordered_map</h4>
          </div>
          <div class="lab-controls">${toggle("fixed", state.fixed, "Fixed get(): probe past tombstones")}</div>
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            ${SHRINK_OPS.map((o) => toggle(o.key, state[o.key], esc(o.label))).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${seq.length} ops</span><span>${esc((seq.length ? seq.join("; ") + "; " : "") + "get(8)")}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Capacity, hash", "8, key % 8"],
            ["Oracle get(8)", show(r.want)],
            ["Map get(8)", show(r.gotVal), r.fail ? "is-bad" : "is-ok"],
            ["Test", r.fail ? "falsified" : "passes", r.fail ? "is-bad" : "is-ok"],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "The shrinker tries deleting <code>erase(0)</code>, leaving <code>put(0, \"a\"); put(8, \"b\")</code>. Does the buggy map still fail?",
          [
            { id: "yes", label: "Yes, still fails", ok: false },
            { id: "no", label: "No, it passes", ok: true },
          ],
          "No tombstone is created. Slot 0 holds key 0, so <code>get(8)</code> probes past it to slot 1 and finds <code>\"b\"</code>. The erase is essential, so the shrinker keeps it."
        )}
      </div>`;

    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.p0 = true;
      state.e0 = false;
      state.p8 = true;
      state.fixed = false;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.05B — Deterministic simulation: one seed replays two leaders in term 7
   ========================================================================= */
function dstTrace(seed, fix) {
  const crash = seed === "18446213";
  const ev = [];
  ev.push({ at: 3102, text: "n1 election timer fires: candidate for term 7", touch: [0], f: (n) => Object.assign(n[0], { term: 7, role: "candidate", voted: "n1" }) });
  ev.push({ at: 3105, text: fix ? "n2 fsyncs votedFor = n1, then grants its vote" : "n2 grants n1 its vote; votedFor not yet synced", touch: [1], f: (n) => Object.assign(n[1], { term: 7, voted: "n1", synced: fix }) });
  ev.push({ at: 3107, text: "n3 grants n1 its vote: 3 of 5, n1 leads term 7", touch: [2, 0], f: (n) => { Object.assign(n[2], { term: 7, voted: "n1" }); n[0].role = "leader"; } });
  ev.push(
    crash
      ? { at: 3110, text: "rng() % 10000 == 0: crash_and_restart(n2)", touch: [1], crash: true, f: (n) => { if (!n[1].synced) n[1].voted = null; n[1].restarted = true; } }
      : { at: 3110, text: "rng() picks no crash at this step", touch: [], f: () => {} }
  );
  ev.push({ at: 3114, text: "n1 heartbeats delayed; n4 times out: term 7", touch: [3], f: (n) => Object.assign(n[3], { term: 7, role: "candidate", voted: "n4" }) });
  ev.push({ at: 3116, text: "n5 grants n4 its vote: 2 of 5", touch: [4], f: (n) => Object.assign(n[4], { term: 7, voted: "n4" }) });
  ev.push({
    at: 3117,
    text: crash && !fix ? "n2 lost its vote: grants n4, 3 of 5, n4 leads term 7" : "n2 already voted for n1 in term 7: rejects n4",
    touch: [1, 3],
    f: (n) => {
      if (n[1].voted === null) {
        n[1].voted = "n4";
        n[3].role = "leader";
      }
    },
  });
  ev.push({ at: 3118, text: "check_invariants(nodes): one leader per term", touch: [], check: true, f: () => {} });
  return ev;
}

function dstState(seed, fix, upto) {
  const nodes = [1, 2, 3, 4, 5].map((i) => ({ name: `n${i}`, term: 6, role: "follower", voted: null, synced: false, restarted: false }));
  const ev = dstTrace(seed, fix);
  for (let i = 0; i < upto; i++) ev[i].f(nodes);
  const leaders = nodes.filter((n) => n.role === "leader" && n.term === 7).map((n) => n.name);
  return { nodes, ev, leaders };
}

registerWidget("des-03-01-dst-seed", (root) => {
  const state = { seed: "18446213", fix: false, step: 0, runs: 0, fails: 0, pred: null };

  function render() {
    const { nodes, ev, leaders } = dstState(state.seed, state.fix, state.step);
    const cur = state.step > 0 ? ev[state.step - 1] : null;
    const done = state.step === ev.length;
    const broken = leaders.length > 1;
    const P = [];

    nodes.forEach((n, i) => {
      const x = 14 + i * 146;
      const hot = cur && cur.touch.includes(i);
      const leader = n.role === "leader";
      const crashHere = cur && cur.crash && i === 1;
      const fill = leader ? (broken ? "var(--rubric-soft)" : "var(--ok-soft)") : crashHere ? "var(--warn-soft)" : "var(--bone-elevated)";
      const stroke = hot ? "var(--rubric)" : leader ? (broken ? "var(--rubric)" : "var(--ok)") : "var(--ink)";
      P.push(box(x, 14, 134, 86, fill, stroke, { sw: hot ? 2 : 1.1 }));
      P.push(tx(x + 10, 34, n.name, { size: 12, weight: 600 }));
      if (n.restarted) P.push(tx(x + 124, 34, "restarted", { size: 9, anchor: "end", fill: "var(--warn)", weight: 600 }));
      P.push(tx(x + 10, 56, `term ${n.term} · ${n.role}`, { size: 10 }));
      P.push(tx(x + 10, 76, `votedFor ${n.voted || "none"}`, { size: 10, fill: crashHere && !n.voted ? "var(--rubric)" : "var(--ink-2)" }));
      P.push(tx(x + 10, 92, n.voted && n.term === 7 && i !== 0 && i !== 3 ? (n.synced || state.fix ? "on disk" : "unsynced") : "", { size: 9, fill: "var(--slate)" }));
    });
    ev.forEach((e, i) => {
      const x = 14 + i * 91;
      const past = i < state.step;
      const now = i === state.step - 1;
      P.push(box(x, 118, 86, 24, now ? "var(--rubric-soft)" : past ? "var(--bone-recessed)" : "var(--bone)", now ? "var(--rubric)" : "var(--rule-strong)", { sw: now ? 1.6 : 1 }));
      P.push(tx(x + 43, 134, `step ${e.at}`, { size: 9.5, anchor: "middle", fill: past ? "var(--ink)" : "var(--slate)" }));
    });

    const svg = `<svg viewBox="0 0 746 152" role="img" aria-label="Five simulated Raft nodes and the event steps of one seeded run">${P.join("")}</svg>`;

    let note;
    let cls = "";
    if (!cur) {
      note = "One integer seeds the RNG. Every timer, message delay, drop and crash below is drawn from it, so this run is fixed before it starts.";
    } else if (done) {
      cls = broken ? "is-bad" : "is-ok";
      note = broken
        ? "Two leaders in term 7. n2 lost its unsynced vote in the crash and voted again for n4. The same seed produces this exact run every time, so it can be replayed under a debugger."
        : state.seed === "18446213"
        ? "n2 synced its vote before replying, so after the crash it still remembers n1 and rejects n4. One leader in term 7."
        : "Without a crash at step 3110, n2 still remembers its vote for n1 and rejects n4. This seed never exposes the bug.";
    } else if (cur.crash) {
      cls = "is-warn";
      note = state.fix ? "n2 restarts with <code>votedFor = n1</code> intact: it was fsynced before the reply." : "The simulated disk drops n2's unsynced write, so n2 restarts with no record of its vote in term 7.";
    } else {
      note = `Event at step ${cur.at}: ${esc(cur.text)}.`;
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.05B</span>
            <h4 class="lab-title">run_simulation(seed): Replaying Two Leaders in Term 7</h4>
          </div>
          ${detent("seed", [["7", "seed 7"], ["18446213", "seed 18446213"]], state.seed)}
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-nav="prev" ${state.step === 0 ? "disabled" : ""}>Prev</button>
            <button type="button" data-nav="next" ${done ? "disabled" : ""}>Next</button>
            <button type="button" data-nav="reset">Reset</button>
            <button type="button" data-nav="replay">Replay whole seed</button>
          </div>
          ${toggle("fix", state.fix, "fsync votedFor before granting a vote")}
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${cur ? "Step " + cur.at : "Seed " + esc(state.seed)}</span><span>${esc(cur ? cur.text : "std::mt19937_64 rng(" + state.seed + ");")}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Leaders in term 7", leaders.length ? leaders.join(", ") : "none yet"],
            ["Invariant", !done ? "not checked yet" : broken ? "violated" : "holds", !done ? "" : broken ? "is-bad" : "is-ok"],
            ["Replays of this seed", `${state.runs} runs, ${state.fails} failed`],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "CI reports seed 18446213 failing. You rerun <code>run_simulation(18446213)</code> locally ten times. How many runs fail?",
          [
            { id: "rare", label: "About 1 in 500", ok: false },
            { id: "all", label: "All 10", ok: true },
            { id: "none", label: "None: it was flaky", ok: false },
          ],
          "Every choice in the run comes from <code>rng(seed)</code>: the same messages dropped, the same node crashed at the same step. The failure reproduces on every run of that seed."
        )}
      </div>`;

    bind(root, "seed", (v) => {
      state.seed = v;
      state.step = 0;
      state.runs = 0;
      state.fails = 0;
      render();
    });
    bind(root, "nav", (v) => {
      const total = ev.length;
      if (v === "prev") state.step = Math.max(0, state.step - 1);
      if (v === "next") state.step = Math.min(total, state.step + 1);
      if (v === "reset") state.step = 0;
      if (v === "replay") {
        state.step = total;
        state.runs += 1;
        if (dstState(state.seed, state.fix, total).leaders.length > 1) state.fails += 1;
      }
      render();
    });
    bindToggles(root, state, () => {
      state.runs = 0;
      state.fails = 0;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.seed = "18446213";
      state.fix = false;
      state.step = 8;
      state.runs = 10;
      state.fails = 10;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.06A — git bisect: halving 1,000 commits
   ========================================================================= */
function bisectRun(n) {
  const firstBad = Math.round(n * 0.641);
  let good = 0;
  let bad = n;
  const tests = [];
  while (bad - good > 1) {
    const mid = Math.floor((good + bad) / 2);
    const isBad = mid >= firstBad;
    tests.push({ good, bad, mid, isBad });
    if (isBad) bad = mid;
    else good = mid;
  }
  return { firstBad, tests };
}

const fmtInt = (v) => v.toLocaleString("en-US");

registerWidget("des-03-02-bisect", (root) => {
  const state = { n: 1000, step: 0, pred: null };

  function render() {
    const { firstBad, tests } = bisectRun(state.n);
    const k = state.step;
    const t = k > 0 ? tests[k - 1] : null;
    const good = t ? (t.isBad ? t.good : t.mid) : 0;
    const bad = t ? (t.isBad ? t.mid : t.bad) : state.n;
    const done = k === tests.length;
    const P = [];
    const X0 = 30;
    const W = 680;
    const sx = (c) => X0 + (c / state.n) * W;

    P.push(tx(X0, 20, "v2.14.0 (good)", { size: 9.5, fill: "var(--slate)" }));
    P.push(tx(X0 + W, 20, "HEAD (bad)", { size: 9.5, fill: "var(--slate)", anchor: "end" }));
    P.push(box(X0, 28, W, 26, "var(--bone)", "var(--rule-strong)"));
    P.push(box(X0, 28, Math.max(sx(good) - X0, 1), 26, "var(--ok-soft)", "var(--ok)"));
    P.push(box(sx(bad), 28, Math.max(X0 + W - sx(bad), 1), 26, "var(--rubric-soft)", "var(--rubric)"));
    if (t) {
      P.push(ln(sx(t.mid), 22, sx(t.mid), 60, t.isBad ? "var(--rubric)" : "var(--ok)", { sw: 2 }));
    }

    // Zoom on the current window
    P.push(tx(X0, 84, "remaining window", { size: 9.5, weight: 600, fill: "var(--slate)" }));
    P.push(box(X0, 92, W, 30, "var(--bone-elevated)", "var(--ink)"));
    P.push(box(X0, 92, 44, 30, "var(--ok-soft)", "var(--ok)"));
    P.push(box(X0 + W - 44, 92, 44, 30, "var(--rubric-soft)", "var(--rubric)"));
    P.push(tx(X0 + 22, 111, "good", { size: 9.5, anchor: "middle", fill: "var(--ok)" }));
    P.push(tx(X0 + W - 22, 111, "bad", { size: 9.5, anchor: "middle", fill: "var(--rubric)" }));
    P.push(tx(X0 + W / 2, 111, done ? `first bad = commit ${fmtInt(bad)}` : `${fmtInt(bad - good - 1)} untested commits between`, { size: 10.5, anchor: "middle", weight: 600 }));
    P.push(tx(X0, 138, `commit ${fmtInt(good)}`, { size: 10, fill: "var(--ok)" }));
    P.push(tx(X0 + W, 138, `commit ${fmtInt(bad)}`, { size: 10, fill: "var(--rubric)", anchor: "end" }));

    const svg = `<svg viewBox="0 0 740 146" role="img" aria-label="Commit range with known-good and known-bad regions">${P.join("")}</svg>`;

    const code = !t
      ? "git bisect start; git bisect bad HEAD; git bisect good v2.14.0"
      : `commit ${fmtInt(t.mid)}: bench_items.sh → p99 ${t.isBad ? "≈ 180 ms, exit 1 (bad)" : "≈ 40 ms, exit 0 (good)"}`;

    let note;
    let cls = "";
    if (!t) note = `${fmtInt(state.n)} candidate commits. Each test checks out the midpoint and runs the benchmark; its exit code marks the commit good or bad.`;
    else if (done) {
      cls = "is-ok";
      note = `After ${tests.length} tests one commit remains: <code>3f9c2e1</code>, which keyed the item cache by <code>(tenant_id, item_id, locale)</code> and cut the hit rate.`;
    } else note = `Commit ${fmtInt(t.mid)} is ${t.isBad ? "bad, so the first bad commit is at or before it" : "good, so the first bad commit is after it"}. ${fmtInt(bad - good)} commits remain in range.`;

    const need = Math.ceil(Math.log2(state.n));

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.06A</span>
            <h4 class="lab-title">git bisect: Finding the First Bad Commit</h4>
          </div>
          ${detent("n", [[1000, "1,000 commits"], [100000, "100,000"], [1000000, "1,000,000"]], state.n)}
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-nav="prev" ${k === 0 ? "disabled" : ""}>Prev</button>
            <button type="button" data-nav="next" ${done ? "disabled" : ""}>Test midpoint</button>
            <button type="button" data-nav="end">Run to the end</button>
            <button type="button" data-nav="reset">Reset</button>
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>tests ≈ ⌈log₂ N⌉ = ⌈log₂ ${fmtInt(state.n)}⌉</span>
            <span class="formula-result">${need} builds</span>
          </div>
          <div class="active-code-strip"><span class="step-badge">Test ${k}</span><span>${esc(code)}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Tests run", `${k} of ${tests.length}`],
            ["Candidates for first bad", fmtInt(bad - good)],
            ["First bad (hidden)", done ? `commit ${fmtInt(firstBad)}` : "not found yet", done ? "is-ok" : ""],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "1,000 commits lie between the good release and HEAD. About how many builds does <code>git bisect run</code> need?",
          [
            { id: "10", label: "About 10", ok: true },
            { id: "32", label: "About 32", ok: false },
            { id: "500", label: "About 500", ok: false },
          ],
          "Each yes-or-no test halves the range: 1,000 → 500 → 250 → … → 1 takes ⌈log₂ 1000⌉ = 10 tests."
        )}
      </div>`;

    bind(root, "n", (v) => {
      state.n = Number(v);
      state.step = 0;
      render();
    });
    bind(root, "nav", (v) => {
      if (v === "prev") state.step = Math.max(0, state.step - 1);
      if (v === "next") state.step = Math.min(tests.length, state.step + 1);
      if (v === "end") state.step = tests.length;
      if (v === "reset") state.step = 0;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.n = 1000;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.06B — Reviewing display_name and export_orders in five passes
   ========================================================================= */
const REVIEW_PASSES = [
  {
    id: 1,
    label: "1. Lifetimes",
    bug: 'return u.first + " " + u.last;  // as std::string_view',
    fix: "std::string Service::display_name(int user_id)  // by value",
    noteBug: "On a cache miss the function returns a view of a temporary <code>std::string</code> destroyed at the end of the <code>return</code> statement. The caller holds a view of freed memory; ASan reports a use-after-free or use-after-return.",
    noteFix: "Returning <code>std::string</code> by value hands the caller its own copy of the 12 bytes. Nothing can dangle.",
  },
  {
    id: 2,
    label: "2. Concurrency",
    bug: "lock_guard g(mu_); ... user_client_.fetch(user_id);  // RPC under the lock",
    fix: "lock: find; unlock; fetch (~20 ms); lock again: insert",
    noteBug: "The mutex is held across a 20 ms RPC, so a thread asking for a cached user waits behind the network call. A nanosecond critical section becomes milliseconds, and an RPC client that needs a lock this thread holds deadlocks.",
    noteFix: "Releasing <code>mu_</code> before the RPC keeps every critical section to a hash lookup. The cached lookup finishes immediately.",
  },
  {
    id: 3,
    label: "3. Failure paths",
    bug: "write(fd, line.data(), line.size());  // return value ignored",
    fix: "while (off < n) { r = write(fd, p + off, n - off); if (r < 0) ...; off += r; }",
    noteBug: "On a socket or pipe, <code>write</code> may accept fewer bytes than asked, or fail with <code>EPIPE</code> or <code>EINTR</code>. Ignoring the result silently drops the tail of the line, or keeps exporting after the peer left.",
    noteFix: "Looping until every byte is written, and checking each result, delivers the whole line or reports the error.",
  },
  {
    id: 4,
    label: "4. Hidden costs",
    bug: 'for (int id : order_ids) db_.query("... WHERE id = ?", id);',
    fix: 'db_.query("SELECT * FROM orders WHERE id IN (...)")  // 500 ids per batch',
    noteBug: "One query per order is the N+1 pattern: exporting 10,000 orders makes 10,000 round trips, around 10 seconds. Each query is trivially correct, which is why it hides in review.",
    noteFix: "Batches of 500 ids make 20 round trips for the same 10,000 orders: milliseconds instead of seconds.",
  },
  {
    id: 5,
    label: "5. What tests prove",
    bug: 'EXPECT_EQ(svc.display_name(42), "Ada Lovelace");  // mocked fetch',
    fix: "Add: read after another call; two threads; export of many orders",
    noteBug: "The test compares the result immediately, runs one thread, and exports at most one order. None of the four bugs above would make it fail.",
    noteFix: "Each added test fails if its target bug comes back. Ask of every test: if I break the code the way I'm worried about, does this fail?",
  },
];

function reviewSvg(pass, fixed) {
  const P = [];
  if (pass === 1) {
    P.push(box(20, 24, 300, 70, fixed ? "var(--ok-soft)" : "var(--rubric-soft)", fixed ? "var(--ok)" : "var(--rubric)", fixed ? { sw: 1.3 } : { dash: "4 3", sw: 1.3 }));
    P.push(tx(32, 46, fixed ? "std::string (caller owns it)" : "temporary std::string", { size: 10.5, weight: 600 }));
    P.push(tx(32, 66, '"Ada Lovelace"  (12 bytes)', { size: 10.5 }));
    P.push(tx(32, 84, fixed ? "lives as long as the caller's copy" : "freed at the end of return", { size: 10, fill: fixed ? "var(--ok)" : "var(--rubric)" }));
    if (!fixed) {
      P.push(box(440, 24, 280, 70, "var(--bone-elevated)", "var(--ink)"));
      P.push(tx(452, 46, "std::string_view (returned)", { size: 10.5, weight: 600 }));
      P.push(tx(452, 66, "data → freed bytes, size 12", { size: 10.5 }));
      P.push(ln(440, 60, 324, 60, "var(--rubric)", { sw: 1.6, dash: "5 3", marker: "des-03-02-review-passes-arr" }));
      P.push(tx(382, 52, "dangling", { size: 9.5, anchor: "middle", weight: 600, fill: "var(--rubric)" }));
    }
    return { h: 110, body: P.join("") };
  }
  if (pass === 2) {
    const X = 110;
    const S = 27; // px per ms
    const seg = (row, t0, t1, fill, stroke, label) => {
      const y = row === 1 ? 30 : 84;
      P.push(box(X + t0 * S, y, Math.max((t1 - t0) * S, 3), 28, fill, stroke));
      if (label) P.push(tx(X + ((t0 + t1) / 2) * S, y + 18, label, { size: 9.5, anchor: "middle" }));
    };
    P.push(tx(14, 49, "T1 (miss)", { size: 10, weight: 600 }));
    P.push(tx(14, 103, "T2 (cached)", { size: 10, weight: 600 }));
    if (!fixed) {
      seg(1, 0, 21, "var(--rubric-soft)", "var(--rubric)", "holds mu_: find, fetch RPC ~20 ms, insert");
      seg(2, 1, 21, "var(--warn-soft)", "var(--warn)", "blocked on mu_ for 20 ms");
      seg(2, 21, 21.5, "var(--ok-soft)", "var(--ok)", "");
    } else {
      seg(1, 0, 0.5, "var(--rubric-soft)", "var(--rubric)", "");
      seg(1, 0.5, 20.5, "var(--bone-elevated)", "var(--rule-strong)", "fetch RPC ~20 ms, no lock held");
      seg(1, 20.5, 21, "var(--rubric-soft)", "var(--rubric)", "");
      seg(2, 1, 1.5, "var(--ok-soft)", "var(--ok)", "");
      P.push(tx(X + 1.5 * S + 8, 103, "cache hit, done", { size: 9.5, fill: "var(--ok)" }));
    }
    P.push(ln(X, 128, X + 22 * S, 128, "var(--rule-strong)"));
    [0, 5, 10, 15, 20].forEach((ms) => {
      P.push(ln(X + ms * S, 124, X + ms * S, 132, "var(--rule-strong)"));
      P.push(tx(X + ms * S, 146, `${ms} ms`, { size: 9, anchor: "middle", fill: "var(--slate)" }));
    });
    return { h: 154, body: P.join("") };
  }
  if (pass === 3) {
    const X = 30;
    const B = 28; // px per byte
    for (let i = 0; i < 24; i++) {
      const sent = i < 16 || fixed;
      const second = fixed && i >= 16;
      P.push(box(X + i * B, 40, B, 30, sent ? (second ? "var(--ok-soft)" : "var(--bone-elevated)") : "var(--rubric-soft)", sent ? "var(--rule-strong)" : "var(--rubric)", sent ? {} : { dash: "3 2" }));
    }
    P.push(tx(X, 30, "line: 24 bytes", { size: 10, fill: "var(--slate)" }));
    P.push(tx(X, 92, "write() #1 returned 16", { size: 10, weight: 600 }));
    P.push(tx(X + 16 * B, 92, fixed ? "write() #2 returned 8" : "8 bytes dropped", { size: 10, weight: 600, fill: fixed ? "var(--ok)" : "var(--rubric)" }));
    return { h: 104, body: P.join("") };
  }
  if (pass === 4) {
    P.push(tx(20, 26, "N+1: one query per order", { size: 10, weight: 600, fill: fixed ? "var(--slate)" : "var(--ink)" }));
    P.push(box(20, 34, 680, 26, fixed ? "var(--bone)" : "var(--rubric-soft)", fixed ? "var(--rule)" : "var(--rubric)"));
    P.push(tx(30, 52, "10,000 round trips ≈ 10 s", { size: 10.5, weight: 600, fill: fixed ? "var(--slate)" : "var(--rubric)" }));
    P.push(tx(20, 84, "batched: WHERE id IN (500 ids)", { size: 10, weight: 600, fill: fixed ? "var(--ink)" : "var(--slate)" }));
    P.push(box(20, 92, 4, 26, fixed ? "var(--ok-soft)" : "var(--bone)", fixed ? "var(--ok)" : "var(--rule)"));
    P.push(tx(32, 110, "20 round trips ≈ milliseconds", { size: 10.5, weight: 600, fill: fixed ? "var(--ok)" : "var(--slate)" }));
    return { h: 128, body: P.join("") };
  }
  const rows = [
    ["result equals the name, checked at once", true],
    ["result still valid after another call", fixed],
    ["two threads call display_name at once", fixed],
    ["export of more than one order", fixed],
  ];
  rows.forEach(([label, ok], i) => {
    const y = 14 + i * 30;
    P.push(box(20, y, 560, 24, ok ? "var(--ok-soft)" : "var(--rubric-soft)", ok ? "var(--ok)" : "var(--rubric)"));
    P.push(tx(32, y + 16, label, { size: 10.5 }));
    P.push(tx(568, y + 16, ok ? "covered" : "missing", { size: 10, weight: 600, anchor: "end", fill: ok ? "var(--ok)" : "var(--rubric)" }));
  });
  return { h: 136, body: P.join("") };
}

registerWidget("des-03-02-review-passes", (root) => {
  const state = { pass: 1, fixed: false, pred: null };

  function render() {
    const p = REVIEW_PASSES[state.pass - 1];
    const art = reviewSvg(state.pass, state.fixed);
    const svg = `<svg viewBox="0 0 740 ${art.h}" role="img" aria-label="Review pass ${state.pass} diagram">
      <defs>
        <marker id="des-03-02-review-passes-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
        </marker>
      </defs>${art.body}</svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.06B</span>
            <h4 class="lab-title">One Diff, Five Review Passes</h4>
          </div>
          <div class="lab-controls">${toggle("fixed", state.fixed, "Show the fix")}</div>
        </div>
        <div class="lab-subbar">
          ${detent("pass", REVIEW_PASSES.map((x) => [x.id, x.label]), state.pass)}
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${state.fixed ? "Fixed" : "Diff"}</span><span>${esc(state.fixed ? p.fix : p.bug)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${state.fixed ? "is-ok" : "is-bad"}">${state.fixed ? p.noteFix : p.noteBug}</div>
        </div>
        ${predict(
          state.pred,
          "The test calls <code>display_name(42)</code> on a cache miss and compares the result to \"Ada Lovelace\" right away. Does it catch the dangling view?",
          [
            { id: "yes", label: "Yes, the compare fails", ok: false },
            { id: "no", label: "Not reliably", ok: true },
          ],
          "The temporary's bytes are freed but usually not yet reused, so an immediate comparison often passes. ASan, or a check after more allocations, exposes it."
        )}
      </div>`;

    bind(root, "pass", (v) => {
      state.pass = Number(v);
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.pass = 1;
      state.fixed = false;
      render();
    });
  }

  render();
});

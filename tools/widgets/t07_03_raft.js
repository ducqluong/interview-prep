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
   Plate 07.05A — Randomized timeouts vs. split votes
   ========================================================================= */
// Node tuple: [role, term, info]. S1 is always the crashed old leader.
const DEAD = ["Crashed", 1, "old leader"];
const F = (term, info) => ["Follower", term, info];
const CAND = (term, info) => ["Candidate", term, info];
const LEAD = (term, info) => ["Leader", term, info];

const ELECTION = {
  random: {
    label: "Random timeouts",
    steps: [
      { code: "S1 crashed; heartbeats stop", nodes: [DEAD, F(1, "timeout 210 ms"), F(1, "timeout 162 ms"), F(1, "timeout 288 ms"), F(1, "timeout 245 ms")], leader: "none", note: "S1 crashed. Each follower drew its own timeout between 150 and 300 ms; S3's is the shortest.", cls: "" },
      { code: "162 ms: S3 times out", nodes: [DEAD, F(1, "timeout 210 ms"), CAND(2, "votes 1 (self)"), F(1, "timeout 288 ms"), F(1, "timeout 245 ms")], leader: "none", note: "S3 times out first: it increments to term 2, votes for itself, persists both, and sends RequestVote to every node.", cls: "" },
      { code: "S2, S4, S5 grant", nodes: [DEAD, F(2, "voted S3"), LEAD(2, "votes 4 of 5"), F(2, "voted S3"), F(2, "voted S3")], leader: "S3", note: "Each sees term 2 > 1, adopts it, and grants: none has voted in term 2, and S3's log is as up to date. 4 votes beat the majority of 3.", cls: "is-ok" },
      { code: "S3 sends heartbeats", nodes: [DEAD, F(2, "timer reset"), LEAD(2, "heartbeats"), F(2, "timer reset"), F(2, "timer reset")], leader: "S3", note: "S3's heartbeats reset every follower's timer before it fires. One clean election.", cls: "is-ok" },
    ],
  },
  tie: {
    label: "Two tie",
    steps: [
      { code: "S1 crashed; heartbeats stop", nodes: [DEAD, F(1, "timeout 150 ms"), F(1, "timeout 200 ms"), F(1, "timeout 150 ms"), F(1, "timeout 280 ms")], leader: "none", note: "S2 and S4 happened to draw the same timeout.", cls: "" },
      { code: "150 ms: S2 and S4 time out", nodes: [DEAD, CAND(2, "votes 1 (self)"), F(1, "timeout 200 ms"), CAND(2, "votes 1 (self)"), F(1, "timeout 280 ms")], leader: "none", note: "Both start term 2 and vote for themselves.", cls: "" },
      { code: "S3 votes S2, S5 votes S4", nodes: [DEAD, CAND(2, "votes 2 of 5"), F(2, "voted S2"), CAND(2, "votes 2 of 5"), F(2, "voted S4")], leader: "none", note: "S3 grants the request that reached it first (S2's); S5 grants S4's. Each candidate has 2 votes and needs 3: nobody wins term 2.", cls: "is-warn" },
      { code: "S4 times out first (re-drawn 172 ms)", nodes: [DEAD, CAND(2, "timeout 251 ms"), F(2, "voted S2"), CAND(3, "votes 1 (self)"), F(2, "voted S4")], leader: "none", note: "Each candidate picks a fresh random timeout. S4's fires first, so it starts term 3.", cls: "" },
      { code: "S2, S3, S5 grant term 3", nodes: [DEAD, F(3, "voted S4"), F(3, "voted S4"), LEAD(3, "votes 4 of 5"), F(3, "voted S4")], leader: "S4", note: "Term 3 is higher, so S2 steps down from candidate, clears its vote, and grants with S3 and S5. S4 leads term 3.", cls: "is-ok" },
    ],
  },
  equal: {
    label: "Equal timeouts",
    steps: [
      { code: "S1 crashed; heartbeats stop", nodes: [DEAD, F(1, "timeout 150 ms"), F(1, "timeout 150 ms"), F(1, "timeout 150 ms"), F(1, "timeout 150 ms")], leader: "none", note: "Without randomization every follower uses the same 150 ms timeout.", cls: "" },
      { code: "150 ms: S2–S5 all time out", nodes: [DEAD, CAND(2, "votes 1 (self)"), CAND(2, "votes 1 (self)"), CAND(2, "votes 1 (self)"), CAND(2, "votes 1 (self)")], leader: "none", note: "All four become candidates in term 2 at once, each voting for itself.", cls: "is-warn" },
      { code: "every RequestVote rejected", nodes: [DEAD, CAND(2, "votes 1 of 5"), CAND(2, "votes 1 of 5"), CAND(2, "votes 1 of 5"), CAND(2, "votes 1 of 5")], leader: "none", note: "Each has already voted for itself in term 2, so each rejects the others. 1 vote each; no majority.", cls: "is-warn" },
      { code: "150 ms later: all time out again", nodes: [DEAD, CAND(3, "votes 1 of 5"), CAND(3, "votes 1 of 5"), CAND(3, "votes 1 of 5"), CAND(3, "votes 1 of 5")], leader: "none", note: "Same timeouts, same split, in term 3 and every term after: no leader is ever elected.", cls: "is-bad" },
    ],
  },
};

registerWidget("ds-03-01-election", (root) => {
  const state = { mode: "random", step: 0, pred: null };

  function render() {
    const m = ELECTION[state.mode];
    const s = m.steps[state.step];
    const maxTerm = Math.max(...s.nodes.map((n) => n[1]));

    const nodes = s.nodes
      .map(([role, term, info], i) => {
        const x = 20 + i * 154;
        const fill = role === "Leader" ? "var(--ok-soft)" : role === "Candidate" ? "var(--warn-soft)" : role === "Crashed" ? "var(--bone-recessed)" : "var(--bone-elevated)";
        const stroke = role === "Leader" ? "var(--ok)" : role === "Candidate" ? "var(--warn)" : role === "Crashed" ? "var(--slate)" : "var(--rule-strong)";
        const tfill = role === "Crashed" ? "var(--slate)" : "var(--ink)";
        return `${box(x, 24, 140, 112, { fill, stroke, dash: role === "Crashed" })}
          ${tx(x + 70, 48, `S${i + 1}`, { anchor: "middle", bold: true, size: 13, fill: tfill })}
          ${tx(x + 70, 72, role, { anchor: "middle", fill: tfill })}
          ${tx(x + 70, 96, `term ${term}`, { anchor: "middle", size: 10.5, fill: tfill })}
          ${tx(x + 70, 120, info, { anchor: "middle", size: 10, fill: "var(--ink-2)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 780 150" role="img" aria-label="Five Raft nodes with roles, terms, and votes">
        ${nodes}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step + 1}</span><span>${esc(s.code)}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Majority", "3 of 5"],
        ["Highest term", String(maxTerm)],
        ["Leader", s.leader, s.leader === "none" ? "" : "is-ok"],
      ])}
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    const pred = predict(
      "S1 is dead. S2 and S4 time out together in term 2; S3 votes for S2 and S5 votes for S4. Who leads term 2?",
      [["s2", "S2"], ["s4", "S4"], ["none", "Nobody"]],
      state.pred,
      "none",
      "Each candidate holds 2 votes and a leader needs 3 of 5. The term ends with no leader, and a fresh random timeout breaks the tie in term 3."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.05A</span>',
      "Leader Election: Random vs. Equal Timeouts",
      detent("mode", Object.entries(ELECTION).map(([k, v]) => [k, v.label]), state.mode),
      detent("st", m.steps.map((_, i) => [i, `Step ${i + 1}`]), state.step),
      body,
      pred
    );

    on(root, "mode", (v) => { state.mode = v; state.step = 0; render(); });
    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "tie"; state.step = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.05B — RequestVote receiver rules
   ========================================================================= */
const VOTE_PRESETS = [
  { id: "newer", label: "Newer last term", vTerm: 3, voted: "none", vLog: [1, 1, 2, 2, 2, 2], cTerm: 4, cLog: [1, 1, 2, 3] },
  { id: "shorter", label: "Same term, shorter", vTerm: 3, voted: "none", vLog: [1, 1, 2, 3, 3], cTerm: 4, cLog: [1, 1, 2, 3] },
  { id: "longer", label: "Same term, longer", vTerm: 3, voted: "none", vLog: [1, 1, 2, 3, 3], cTerm: 4, cLog: [1, 1, 2, 3, 3, 3] },
  { id: "stale", label: "Stale term", vTerm: 5, voted: "none", vLog: [1, 1, 2, 3, 3], cTerm: 4, cLog: [1, 1, 2, 3, 3] },
  { id: "voted", label: "Already voted", vTerm: 4, voted: "S2", vLog: [1, 1, 2, 3, 3], cTerm: 4, cLog: [1, 1, 2, 3, 3] },
];

function evalVote(p) {
  const cLast = p.cLog[p.cLog.length - 1];
  const vLast = p.vLog[p.vLog.length - 1];
  const r1 = p.cTerm >= p.vTerm;
  const adopt = p.cTerm > p.vTerm;
  const votedFor = adopt ? "none" : p.voted;
  const r3a = votedFor === "none" || votedFor === "S3";
  const upToDate = cLast > vLast || (cLast === vLast && p.cLog.length >= p.vLog.length);
  return { cLast, vLast, r1, adopt, votedFor, r3a, upToDate, granted: r1 && r3a && upToDate };
}

registerWidget("ds-03-01-vote", (root) => {
  const state = { id: "newer", pred: null };

  function render() {
    const p = VOTE_PRESETS.find((x) => x.id === state.id);
    const e = evalVote(p);

    const row = (log, y) =>
      log
        .map((t, i) => {
          const last = i === log.length - 1;
          return `${box(130 + i * 52, y, 48, 34, { fill: last ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: last ? "var(--rubric)" : "var(--rule-strong)" })}${tx(154 + i * 52, y + 22, String(t), { anchor: "middle", bold: last })}`;
        })
        .join("");

    const idx = [1, 2, 3, 4, 5, 6].map((i) => tx(154 + (i - 1) * 52, 22, String(i), { anchor: "middle", size: 10, fill: "var(--slate)" })).join("");

    const svg = `
      <svg viewBox="0 0 700 150" role="img" aria-label="Candidate and voter logs compared by last term and length">
        ${idx}
        ${tx(20, 52, "S3 cand.", { bold: true })}
        ${row(p.cLog, 30)}
        ${tx(456, 44, `term ${p.cTerm}`, { size: 10.5 })}
        ${tx(456, 60, `last: term ${e.cLast}, idx ${p.cLog.length}`, { size: 10.5 })}
        ${tx(20, 112, "S5 voter", { bold: true })}
        ${row(p.vLog, 90)}
        ${tx(456, 104, `currentTerm ${p.vTerm}, votedFor ${p.voted}`, { size: 10.5 })}
        ${tx(456, 120, `last: term ${e.vLast}, idx ${p.vLog.length}`, { size: 10.5 })}
      </svg>`;

    const skip = !e.r1;
    const cells = [
      ["1. term ≥ currentTerm", e.r1 ? `${p.cTerm} ≥ ${p.vTerm}: pass` : `${p.cTerm} < ${p.vTerm}: reject`, e.r1 ? "is-ok" : "is-bad"],
      ["2. higher term?", skip ? "skipped" : e.adopt ? `adopt ${p.cTerm}, clear vote` : "no change", ""],
      ["3. votedFor free?", skip ? "skipped" : e.r3a ? `${e.votedFor}: pass` : `${e.votedFor}: reject`, skip ? "" : e.r3a ? "is-ok" : "is-bad"],
      ["3. log up to date?", skip ? "skipped" : e.upToDate ? "pass" : "reject", skip ? "" : e.upToDate ? "is-ok" : "is-bad"],
      ["voteGranted", e.granted ? "true" : "false", e.granted ? "is-ok" : "is-bad"],
    ];

    let note;
    if (!e.r1) note = "The candidate's term 4 is older than the voter's term 5, so rule 1 rejects at once.";
    else if (!e.r3a) note = "The voter already voted for S2 in term 4 and has that vote on disk. One vote per term is what keeps two leaders out of one term.";
    else if (e.cLast !== e.vLast) note = `Last terms differ (${e.cLast} vs. ${e.vLast}), so term decides and length is ignored: a short log ending in a newer term reflects a newer leader's decisions.`;
    else note = `Last terms tie at ${e.cLast}, so the longer log wins. The candidate's ${p.cLog.length} entries vs. the voter's ${p.vLog.length}: ${e.upToDate ? "at least as up to date, grant." : "less up to date, reject."}`;

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts(cells)}
      <div class="plate-note ${e.granted ? "is-ok" : "is-bad"}">${esc(note)}</div>`;

    const pred = predict(
      "The voter's log ends at index 6 in term 2. The candidate's ends at index 4 in term 3. Does the voter grant?",
      [["yes", "Yes"], ["no", "No, its log is longer"]],
      state.pred,
      "yes",
      "Up to date compares the last entry's term first. Term 3 beats term 2, so the shorter log is the more up-to-date one."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.05B</span>',
      "RequestVote: The Receiver's Rules",
      detent("preset", VOTE_PRESETS.map((x) => [x.id, x.label]), state.id),
      "",
      body,
      pred
    );

    on(root, "preset", (v) => { state.id = v; render(); });
    on(root, "pred", (v) => { state.pred = v; state.id = "newer"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.05C — Repairing a divergent follower with AppendEntries
   ========================================================================= */
const REPAIR_LEADER = [1, 1, 2, 3, 3];
const REPAIR_F0 = [1, 1, 2, 2, 2, 2];
const REPAIR_FIXED = [1, 1, 2, 3, 3];

const REPAIR = {
  plain: [
    { prev: null, f: REPAIR_F0, next: 6, match: 0, result: "—", note: "The new leader of term 3 sets nextIndex[F] = 6 (its last index + 1) and matchIndex[F] = 0.", cls: "" },
    { prev: [5, 3], f: REPAIR_F0, next: 5, match: 0, result: "reject: F has term 2", note: "prevLogIndex 5, prevLogTerm 3. F's entry 5 has term 2, so the consistency check fails. The leader backs nextIndex[F] up to 5.", cls: "is-warn" },
    { prev: [4, 3], f: REPAIR_F0, next: 4, match: 0, result: "reject: F has term 2", note: "prevLogIndex 4, prevLogTerm 3. F's entry 4 is term 2 again: reject. nextIndex[F] = 4.", cls: "is-warn" },
    { prev: [3, 2], f: REPAIR_FIXED, next: 6, match: 5, result: "match; send 4–5", note: "Entry 3 matches (term 2). Rule 3 finds F's entry 4 (term 2) conflicting with the new entry 4 (term 3), deletes F's 4, 5, 6, and appends the leader's 4 and 5.", cls: "is-ok" },
  ],
  hint: [
    { prev: null, f: REPAIR_F0, next: 6, match: 0, result: "—", note: "The new leader of term 3 sets nextIndex[F] = 6 and matchIndex[F] = 0.", cls: "" },
    { prev: [5, 3], f: REPAIR_F0, next: 4, match: 0, result: "reject: term 2 from idx 3", note: "F rejects and adds a hint: conflict term 2, first index 3. The leader's last term-2 entry is index 3, so it jumps nextIndex[F] straight to 4.", cls: "is-warn" },
    { prev: [3, 2], f: REPAIR_FIXED, next: 6, match: 5, result: "match; send 4–5", note: "prevLogIndex 3, term 2 matches. F deletes 4–6 and appends the leader's 4 and 5, one round sooner than without the hint.", cls: "is-ok" },
  ],
};

registerWidget("ds-03-01-repair", (root) => {
  const state = { hint: false, step: 0 };

  function render() {
    const rounds = REPAIR[state.hint ? "hint" : "plain"];
    const s = rounds[state.step];
    const prevIdx = s.prev ? s.prev[0] : -1;

    const row = (log, y, leader) =>
      [1, 2, 3, 4, 5, 6]
        .map((i) => {
          const t = log[i - 1];
          const x = 120 + (i - 1) * 60;
          const isPrev = i === prevIdx;
          const sending = leader && state.step === rounds.length - 1 && i > prevIdx && t !== undefined;
          const conflict = !leader && t !== undefined && REPAIR_LEADER[i - 1] !== t;
          const fill = t === undefined ? "var(--bone)" : sending ? "var(--ok-soft)" : conflict ? "var(--rubric-soft)" : "var(--bone-elevated)";
          const stroke = isPrev ? "var(--rubric)" : t === undefined ? "var(--rule)" : conflict ? "var(--rubric)" : "var(--rule-strong)";
          return `${box(x, y, 54, 36, { fill, stroke, sw: isPrev ? 2.2 : 1.1, dash: t === undefined })}${tx(x + 27, y + 23, t === undefined ? "—" : String(t), { anchor: "middle", bold: isPrev, fill: t === undefined ? "var(--slate)" : "var(--ink)" })}`;
        })
        .join("");

    const nx = 120 + (s.next - 1) * 60 + 27;
    const svg = `
      <svg viewBox="0 0 520 170" role="img" aria-label="Leader and follower logs by index, entry terms shown">
        ${[1, 2, 3, 4, 5, 6].map((i) => tx(147 + (i - 1) * 60, 34, `idx ${i}`, { anchor: "middle", size: 10, fill: "var(--slate)" })).join("")}
        ${tx(20, 66, "Leader t3", { bold: true })}
        ${row(REPAIR_LEADER, 42, true)}
        ${tx(20, 126, "Follower F", { bold: true })}
        ${row(s.f, 102, false)}
        ${tx(nx, 158, "▲ nextIndex", { anchor: "middle", size: 10, fill: "var(--rubric)" })}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">${state.step === 0 ? "Elected" : `Round ${state.step}`}</span><span>${esc(
        s.prev ? `AppendEntries(prevLogIndex=${s.prev[0]}, prevLogTerm=${s.prev[1]})` : "init nextIndex[F] = 6, matchIndex[F] = 0"
      )}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Result", s.result, s.result.startsWith("match") ? "is-ok" : s.result.startsWith("reject") ? "is-warn" : ""],
        ["nextIndex[F]", String(s.next)],
        ["matchIndex[F]", String(s.match)],
      ])}
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.05C</span>',
      "AppendEntries Repairs a Divergent Follower",
      detent("st", rounds.map((_, i) => [i, i === 0 ? "Elected" : `Round ${i}`]), state.step),
      toggle("hint", state.hint, "Follower returns conflict term and first index"),
      body
    );

    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "tg", (_v, e) => { state.hint = e.target.checked; state.step = 0; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.06A — Figure 8: commit only by counting current-term entries
   ========================================================================= */
const FIG8_AB = [
  {
    label: "(a)",
    logs: [[1, 2], [1, 2], [1], [1], [1]],
    status: ["leader t2, crashes", "follower", "follower", "follower", "follower"],
    commit: "—",
    idx2: "on S1, S2",
    note: "S1 leads term 2, appends index 2 (term 2), replicates it to S2 only, and crashes.",
    cls: "",
  },
  {
    label: "(b)",
    logs: [[1, 2], [1, 2], [1], [1], [1, 3]],
    status: ["down", "follower", "voted S5", "voted S5", "leader t3, crashes"],
    commit: "—",
    idx2: "on S1, S2",
    note: "S5 wins term 3 with votes from S3, S4, and itself (all their logs end in term 1). It appends index 2 (term 3) locally and crashes.",
    cls: "",
  },
];

const FIG8 = {
  off: FIG8_AB.concat([
    {
      label: "(c)",
      logs: [[1, 2], [1, 2], [1, 2], [1], [1, 3]],
      status: ["leader t4", "follower", "follower", "follower", "down"],
      commit: "2 (by counting)",
      idx2: "on 3 of 5",
      note: "S1 restarts, wins term 4, and copies its old index 2 (term 2) to S3. Index 2 is on a majority, so S1 counts it as committed, applies it, and replies to the client.",
      cls: "is-warn",
    },
    {
      label: "(d)",
      logs: [[1, 2], [1, 3], [1, 3], [1, 3], [1, 3]],
      status: ["crashed", "voted S5", "voted S5", "voted S5", "leader t5"],
      commit: "2 was reported",
      idx2: "overwritten",
      note: "S1 crashes. S5's last entry (term 3) beats S2–S4's (term 2 or 1), so they elect it for term 5, and its AppendEntries overwrite index 2 everywhere. A reported-committed entry is gone.",
      cls: "is-bad",
    },
  ]),
  on: FIG8_AB.concat([
    {
      label: "(c)",
      logs: [[1, 2, 4], [1, 2, 4], [1, 2, 4], [1], [1, 3]],
      status: ["leader t4", "follower", "follower", "follower", "down"],
      commit: "3 (covers 2)",
      idx2: "on 3 of 5",
      note: "S1 appends index 3 (term 4) and replicates indices 2 and 3 to S2 and S3. Only when the term-4 entry is on a majority does S1 set commitIndex = 3, which commits index 2 indirectly.",
      cls: "is-ok",
    },
    {
      label: "(d)",
      logs: [[1, 2, 4], [1, 2, 4], [1, 2, 4], [1], [1, 3]],
      status: ["crashed", "refuses S5", "refuses S5", "voted S5", "loses t5: 2 votes"],
      commit: "3",
      idx2: "safe",
      note: "S1 crashes. S5 runs for term 5, but S2 and S3 end in term 4, which beats S5's term 3, so they refuse. S5 gets 2 votes of the 3 it needs, and index 2 stays.",
      cls: "is-ok",
    },
  ]),
};

registerWidget("ds-03-02-fig8", (root) => {
  const state = { rule: false, step: 2, pred: null };

  function render() {
    const s = FIG8[state.rule ? "on" : "off"][state.step];
    const cols = s.logs
      .map((log, i) => {
        const x = 90 + i * 136;
        const st = s.status[i];
        const dead = st === "down" || st === "crashed" || st.endsWith("crashes");
        const head = `${tx(x + 62, 26, `S${i + 1}`, { anchor: "middle", bold: true, size: 12 })}${tx(x + 62, 44, st, { anchor: "middle", size: 10, fill: st.startsWith("leader") ? "var(--ok)" : dead ? "var(--slate)" : "var(--ink-2)" })}`;
        const cells = [0, 1, 2]
          .map((r) => {
            const y = 56 + r * 40;
            const t = log[r];
            const idx2 = r === 1 && t !== undefined;
            const lostEntry = idx2 && t === 3 && !state.rule && state.step === 3 && i < 4;
            const flagged = idx2 && t === 2 && state.step >= 2;
            const fill = t === undefined ? "var(--bone)" : lostEntry ? "var(--rubric-soft)" : flagged ? (state.rule ? "var(--ok-soft)" : "var(--warn-soft)") : "var(--bone-elevated)";
            const stroke = t === undefined ? "var(--rule)" : lostEntry ? "var(--rubric)" : flagged ? (state.rule ? "var(--ok)" : "var(--warn)") : "var(--rule-strong)";
            return `${box(x, y, 124, 32, { fill, stroke, dash: t === undefined })}${tx(x + 62, y + 21, t === undefined ? "—" : `term ${t}`, { anchor: "middle", size: 10.5, fill: t === undefined ? "var(--slate)" : "var(--ink)" })}`;
          })
          .join("");
        return head + cells;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 780 180" role="img" aria-label="Five Raft logs, entry terms at indices 1 to 3">
        ${tx(20, 77, "idx 1", { size: 10, fill: "var(--slate)" })}
        ${tx(20, 117, "idx 2", { size: 10, fill: "var(--slate)" })}
        ${tx(20, 157, "idx 3", { size: 10, fill: "var(--slate)" })}
        ${cols}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${s.label}</span><span>${esc(state.rule ? "commit by counting only current-term entries" : "commit any entry on a majority")}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["commitIndex (S1)", s.commit],
        ["Index 2 (term 2)", s.idx2, s.idx2 === "overwritten" ? "is-bad" : s.idx2 === "safe" ? "is-ok" : ""],
      ])}
      <div class="plate-note ${s.cls}">${esc(s.note)}</div>`;

    const pred = predict(
      "At (c), index 2 (term 2) sits on S1, S2, and S3. May S1, leader of term 4, mark it committed by counting replicas?",
      [["yes", "Yes, a majority holds it"], ["no", "No, it is from term 2"]],
      state.pred,
      "no",
      "A majority holding an old-term entry doesn't stop S5 (last term 3) from winning votes later. Only a current-term entry on a majority blocks every candidate missing it."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.06A</span>',
      "Figure 8: A Counted Commit That Vanishes",
      detent("st", FIG8.off.map((x, i) => [i, x.label]), state.step),
      toggle("rule", state.rule, "Commit only by counting current-term entries"),
      body,
      pred
    );

    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "tg", (_v, e) => { state.rule = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.rule = false; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.06B — Linearizable reads from a partitioned old leader
   ========================================================================= */
const READ_MODES = [
  ["local", "Local read"],
  ["log", "Read through log"],
  ["readindex", "ReadIndex"],
  ["lease", "Leader lease"],
];

function readOutcome(mode, slow) {
  if (mode === "local")
    return { s1: "answers x = 1", answer: "x = 1 (stale)", stale: true, cost: "0 round trips", dep: "nothing: unsafe", note: "S1 hasn't heard of term 2, so it answers from its state machine with a value S3 already overwrote. Not linearizable." };
  if (mode === "log")
    return { s1: "appends read entry", answer: "no reply; retry S3", stale: false, cost: "1 replication + fsync", dep: "a majority", note: "S1 appends the read as a log entry, but only S2 can store it: 2 of 5 never commits, so S1 never answers. Correct, at the price of a replication round and a disk write per read." };
  if (mode === "readindex")
    return { s1: "heartbeat acks: 2/5", answer: "no reply; retry S3", stale: false, cost: "1 heartbeat round", dep: "a majority", note: "S1 records readIndex, then needs a majority to answer a heartbeat round. Only S2 answers, so step 2 fails: a deposed leader can't prove no newer leader exists." };
  return slow
    ? { s1: "lease looks valid", answer: "x = 1 (stale)", stale: true, cost: "0 round trips", dep: "bounded clock drift", note: "S1's clock runs slow, so it still believes its lease is valid after followers timed out and elected S3. It answers x = 1 without asking anyone." }
    : { s1: "lease expired", answer: "refused; retry S3", stale: false, cost: "0 round trips", dep: "bounded clock drift", note: "With clocks running at nearly the same rate, S1's lease ends before followers can time out and elect S3, so it stops serving reads in time." };
}

registerWidget("ds-03-02-reads", (root) => {
  const state = { mode: "local", slow: false, pred: null };

  function render() {
    const o = readOutcome(state.mode, state.slow);
    const node = (x, name, l2, l3, o2 = {}) =>
      `${box(x, 40, 124, 78, { fill: o2.fill, stroke: o2.stroke })}${tx(x + 62, 62, name, { anchor: "middle", bold: true })}${tx(x + 62, 84, l2, { anchor: "middle", size: 10 })}${tx(x + 62, 106, l3, { anchor: "middle", size: 10, fill: o2.l3fill || "var(--ink-2)" })}`;

    const talk = state.mode === "log" || state.mode === "readindex";
    const svg = `
      <svg viewBox="0 0 790 220" role="img" aria-label="Partitioned old leader S1 and new leader S3 serving a read">
        <defs>
          <marker id="ds-03-02-reads-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${ln(335, 20, 335, 210, { stroke: "var(--rubric)", sw: 1.4, dash: true })}
        ${tx(345, 24, "partition", { size: 10, fill: "var(--rubric)" })}
        ${node(30, "S1", "thinks: leader t1", o.s1, { fill: o.stale ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: o.stale ? "var(--rubric)" : "var(--rule-strong)", l3fill: o.stale ? "var(--rubric)" : "var(--ink-2)" })}
        ${node(190, "S2", "term 1", "x = 1")}
        ${node(370, "S3", "leader t2", "x = 2 committed", { fill: "var(--ok-soft)", stroke: "var(--ok)" })}
        ${node(510, "S4", "term 2", "x = 2")}
        ${node(650, "S5", "term 2", "x = 2")}
        ${talk ? `${ln(154, 79, 188, 79, { marker: "ds-03-02-reads-arr" })}` : ""}
        ${box(30, 150, 284, 56, { fill: o.stale ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: o.stale ? "var(--rubric)" : "var(--ok)" })}
        ${tx(42, 172, "client: read x from S1", { size: 10.5 })}
        ${tx(42, 194, `→ ${o.answer}`, { bold: true, fill: o.stale ? "var(--rubric)" : "var(--ink)" })}
        ${ln(92, 150, 92, 120, { stroke: "var(--ink-2)", sw: 1.2, marker: "ds-03-02-reads-arr" })}
      </svg>`;

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Cost per read", o.cost],
        ["Correct only if", o.dep],
        ["Stale answer?", o.stale ? "yes" : "no", o.stale ? "is-bad" : "is-ok"],
      ])}
      <div class="plate-note ${o.stale ? "is-bad" : "is-ok"}">${esc(o.note)}</div>`;

    const pred = predict(
      "Which read path is safe only while every node's clock runs at nearly the same rate?",
      [["local", "Local read"], ["readindex", "ReadIndex"], ["lease", "Leader lease"]],
      state.pred,
      "lease",
      "A lease skips the heartbeat round by assuming no leader can be elected for a time after the last one. A slow clock stretches that time past the followers' real timeout."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.06B</span>',
      "Reading From a Deposed Leader",
      detent("mode", READ_MODES, state.mode),
      toggle("slow", state.slow, "S1's clock runs slow (affects the lease)"),
      body,
      pred
    );

    on(root, "mode", (v) => { state.mode = v; render(); });
    on(root, "tg", (_v, e) => { state.slow = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "lease"; state.slow = true; render(); });
  }

  render();
});

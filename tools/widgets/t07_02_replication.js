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
   Plate 07.03A — Ack mode decides what failover loses
   ========================================================================= */
const FO_STEPS = ["1. Write 103", "2. Writes 104, 105", "3. Leader crashes", "4. F1 promoted"];

function failoverState(mode, f2down, step) {
  const pos = [103, 104, 105];
  const rows = pos.map((p, i) => {
    const later = i > 0;
    const visible = !later || step >= 1;
    if (!visible) return { p, L: null, F1: null, F2: null, ack: null };
    const L = true;
    let F1 = true;
    let F2 = true;
    let ack = "yes";
    if (later) {
      F1 = mode !== "async";
      F2 = mode === "sync" && !f2down;
      if (mode === "sync" && f2down) ack = "waiting";
    }
    return { p, L, F1, F2, ack };
  });
  const acked = rows.filter((r) => r.ack === "yes").map((r) => r.p);
  const onF1 = rows.filter((r) => r.F1).map((r) => r.p);
  const lost = step >= 3 ? acked.filter((p) => !onF1.includes(p)) : [];
  return { rows, acked, onF1, lost };
}

registerWidget("ds-02-01-failover", (root) => {
  const state = { mode: "async", f2down: false, step: 1, pred: null };

  function render() {
    const { rows, acked, onF1, lost } = failoverState(state.mode, state.f2down, state.step);
    const st = state.step;
    const colX = [90, 250, 410, 570];
    const heads = [
      st >= 2 ? "Leader (crashed)" : "Leader",
      st >= 3 ? "F1: new leader" : state.mode === "async" ? "F1 (async)" : "F1 (sync)",
      state.f2down ? "F2 (down)" : state.mode === "sync" ? "F2 (sync)" : "F2 (async)",
      "Acked to client?",
    ];

    const cells = rows
      .map((r, i) => {
        const y = 50 + i * 40;
        const label = tx(20, y + 22, String(r.p), { bold: true });
        if (r.L === null) return label + [0, 1, 2, 3].map((c) => box(colX[c], y, 150, 32, { fill: "var(--bone)", stroke: "var(--rule)", dash: true })).join("");
        const isLost = lost.includes(r.p);
        const cell = (c, has) => {
          const dead = c === 0 && st >= 2;
          const fill = dead ? "var(--bone-recessed)" : has ? "var(--ok-soft)" : "var(--bone)";
          const stroke = dead ? "var(--slate)" : has ? "var(--ok)" : "var(--rule-strong)";
          return `${box(colX[c], y, 150, 32, { fill, stroke, dash: dead || !has })}${tx(colX[c] + 75, y + 21, has ? "stored" : "missing", { anchor: "middle", size: 10.5, fill: dead ? "var(--slate)" : has ? "var(--ink)" : "var(--rubric)" })}`;
        };
        const ackTxt = isLost ? "yes: LOST" : r.ack;
        const ackFill = isLost ? "var(--rubric-soft)" : r.ack === "waiting" ? "var(--warn-soft)" : "var(--bone-elevated)";
        const ackStroke = isLost ? "var(--rubric)" : r.ack === "waiting" ? "var(--warn)" : "var(--rule-strong)";
        return `${label}${cell(0, r.L)}${cell(1, r.F1)}${cell(2, r.F2)}${box(colX[3], y, 150, 32, { fill: ackFill, stroke: ackStroke })}${tx(colX[3] + 75, y + 21, ackTxt, { anchor: "middle", size: 10.5, bold: isLost, fill: isLost ? "var(--rubric)" : "var(--ink)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 740 180" role="img" aria-label="Log positions 103 to 105 on leader and followers">
        ${tx(20, 36, "pos", { size: 10, fill: "var(--slate)" })}
        ${heads.map((h, i) => tx(colX[i] + 75, 36, h, { anchor: "middle", size: 10.5, bold: true, fill: (i === 0 && st >= 2) ? "var(--slate)" : (i === 1 && st >= 3) ? "var(--ok)" : "var(--ink)" })).join("")}
        ${cells}
      </svg>`;

    let note;
    let cls = "";
    if (st === 0) note = "Write 103 reached the leader and both followers and was acknowledged.";
    else if (st === 1) {
      if (state.mode === "async") { note = "Asynchronous: the leader acknowledged 104 and 105 as soon as it stored them. Neither follower has them yet."; cls = "is-warn"; }
      else if (state.mode === "semi") { note = "Semi-synchronous: the leader waited for F1 to persist 104 and 105 before acknowledging. F2 applies them later."; cls = "is-ok"; }
      else if (state.f2down) { note = "Fully synchronous with F2 down: the leader can't acknowledge 104 or 105. One dead follower stalls every write."; cls = "is-warn"; }
      else { note = "Fully synchronous: 104 and 105 are on every node before the client hears ok."; cls = "is-ok"; }
    } else if (st === 2) note = "The leader crashes. Only what reached a follower can survive.";
    else if (lost.length) { note = "F1 is promoted without 104 and 105. Clients were told those writes committed; when the old leader returns, its copies conflict with the new leader's writes and are usually discarded."; cls = "is-bad"; }
    else if (state.mode === "sync" && state.f2down) { note = "Nothing acknowledged is lost: no client was ever told 104 or 105 succeeded, so their timeouts must be treated as unknown outcomes."; cls = "is-warn"; }
    else { note = "F1 is promoted holding every acknowledged write. No acknowledged data is lost."; cls = "is-ok"; }

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Acknowledged", acked.length ? acked.join(", ") : "none"],
        ["On F1", onF1.join(", ")],
        ["Lost after failover", st < 3 ? "—" : lost.length ? lost.join(", ") : "none", st < 3 ? "" : lost.length ? "is-bad" : "is-ok"],
      ])}
      <div class="plate-note ${cls}">${esc(note)}</div>`;

    const pred = predict(
      "Asynchronous mode: the leader acknowledged 104 and 105, then crashed before shipping them. F1 is promoted. What happens to 104 and 105?",
      [["fetch", "F1 fetches them later"], ["lost", "They are lost"], ["error", "Clients get an error"]],
      state.pred,
      "lost",
      "They exist only on the dead leader. Clients already heard ok, and the usual resolution when the old leader returns is to discard its conflicting entries."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.03A</span>',
      "Ack Mode vs. Writes Lost in Failover",
      detent("st", FO_STEPS.map((s, i) => [i, s]), st),
      `${detent("mode", [["sync", "Synchronous"], ["semi", "Semi-sync"], ["async", "Asynchronous"]], state.mode)}${toggle("f2down", state.f2down, "F2 down")}`,
      body,
      pred
    );

    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "mode", (v) => { state.mode = v; render(); });
    on(root, "tg", (_v, e) => { state.f2down = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "async"; state.f2down = false; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.03B — Three replication-lag anomalies and their guarantees
   ========================================================================= */
const LAG_CASES = {
  ryw: {
    label: "Read-your-writes",
    write: ["user writes", 'name = "Ada L."'],
    off: {
      replicas: [["Leader", "0 ms behind", '"Ada L."'], ["Follower", "800 ms behind", '"Ada"']],
      reads: [["reload at 50 ms", 1, 'sees "Ada"', true]],
      note: "The reload went to a follower 800 ms behind. The user's own edit seems to have vanished.",
    },
    on: {
      replicas: [["Leader", "0 ms behind", '"Ada L."'], ["Follower", "800 ms behind", '"Ada"']],
      reads: [["reload at 50 ms", 0, 'sees "Ada L."', false]],
      note: "For a window after a user writes (say 1 minute), that user's reads go to the leader. Remembering the write's log position and reading only from a follower past it works too.",
    },
  },
  mono: {
    label: "Monotonic reads",
    write: ["comments posted", "count reaches 12"],
    off: {
      replicas: [["Follower A", "100 ms behind", "12 comments"], ["Follower B", "5 s behind", "9 comments"]],
      reads: [["refresh 1", 0, "sees 12", false], ["refresh 2", 1, "sees 9", true]],
      note: "Two refreshes landed on two followers with different lag. The page went backward in time, from 12 comments to 9.",
    },
    on: {
      replicas: [["Follower A", "100 ms behind", "12 comments"], ["Follower B", "5 s behind", "9 comments"]],
      reads: [["refresh 1", 0, "sees 12", false], ["refresh 2", 0, "sees 12", false]],
      note: "Hashing the user ID pins this user to follower A. A lagging replica can still be behind, but this user never sees time go backward.",
    },
  },
  prefix: {
    label: "Consistent prefix",
    write: ["Alice asks, then", "Bob replies"],
    off: {
      replicas: [["P1 replica", "5 s behind", "question: not yet"], ["P2 replica", "10 ms behind", 'reply: "Friday."']],
      reads: [["third user reads", 1, '"Friday." alone', true]],
      note: "The question and the answer live on different partitions with different lag, so the answer appears before the question that caused it.",
    },
    on: {
      replicas: [["P1 replica", "5 s behind", "question, reply"]],
      reads: [["read at 1 s", 0, "nothing yet", false], ["read at 6 s", 0, "question, then reply", false]],
      note: "One conversation, one partition: both writes replicate through the same log in order, so any reader sees a prefix of it.",
    },
  },
};

registerWidget("ds-02-01-lag", (root) => {
  const state = { c: "ryw", fix: false };

  function render() {
    const c = LAG_CASES[state.c];
    const v = state.fix ? c.on : c.off;
    const repY = (i) => (v.replicas.length === 1 ? 70 : 30 + i * 84);
    const readY = (i) => (v.reads.length === 1 ? 70 : 30 + i * 84);

    const reps = v.replicas
      .map(([name, lag, val], i) => {
        const y = repY(i);
        return `${ln(200, 98, 278, y + 32, { stroke: "var(--slate)", sw: 1, marker: "ds-02-01-lag-arr" })}
          ${box(280, y, 220, 64)}
          ${tx(292, y + 20, name, { bold: true })}
          ${tx(488, y + 20, lag, { anchor: "end", size: 10, fill: "var(--slate)" })}
          ${tx(292, y + 46, val, { size: 10.5 })}`;
      })
      .join("");

    const reads = v.reads
      .map(([label, from, sees, bad], i) => {
        const y = readY(i);
        const fy = repY(from) + 32;
        return `${ln(500, fy, 568, y + 32, { stroke: bad ? "var(--rubric)" : "var(--ink)", sw: 1.3, marker: bad ? "ds-02-01-lag-arr-r" : "ds-02-01-lag-arr" })}
          ${box(570, y, 200, 64, { fill: bad ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: bad ? "var(--rubric)" : "var(--ok)" })}
          ${tx(582, y + 20, label, { size: 10, fill: "var(--slate)" })}
          ${tx(582, y + 46, sees, { bold: true, fill: bad ? "var(--rubric)" : "var(--ink)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 790 200" role="img" aria-label="Writes, lagging replicas, and what each read sees">
        <defs>
          <marker id="ds-02-01-lag-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
          </marker>
          <marker id="ds-02-01-lag-arr-r" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${box(20, 66, 180, 64)}
        ${tx(32, 92, c.write[0], { size: 10.5 })}
        ${tx(32, 114, c.write[1], { size: 10.5, bold: true })}
        ${reps}
        ${reads}
      </svg>`;

    const anyBad = v.reads.some((r) => r[3]);
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${anyBad ? "is-bad" : "is-ok"}">${esc(v.note)}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.03B</span>',
      "Replication Lag: Three Anomalies",
      detent("case", Object.entries(LAG_CASES).map(([k, x]) => [k, x.label]), state.c),
      toggle("fix", state.fix, "Enforce the guarantee"),
      body
    );

    on(root, "case", (v2) => { state.c = v2; render(); });
    on(root, "tg", (_v, e) => { state.fix = e.target.checked; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.04A — Quorum overlap inspector (W + R > N)
   ========================================================================= */
const Q_NAMES = ["A", "B", "C", "D", "E"];

registerWidget("ds-02-02-quorum", (root) => {
  const state = { n: 3, w: 2, r: 2, pred: null };

  function render() {
    const { n, w, r } = state;
    const overlap = Math.max(0, w + r - n);
    const bw = 110;
    const gap = 30;
    const total = n * bw + (n - 1) * gap;
    const left = (760 - total) / 2;

    const reps = Array.from({ length: n }, (_, i) => {
      const x = left + i * (bw + gap);
      const inW = i < w;
      const inR = i >= n - r;
      const both = inW && inR;
      return `
        ${inW ? `${box(x, 30, bw, 22, { fill: "var(--rubric-soft)", stroke: "var(--rubric)", sw: 1 })}${tx(x + bw / 2, 45, "write ack", { anchor: "middle", size: 10, fill: "var(--rubric)" })}` : ""}
        ${box(x, 60, bw, 64, { fill: both ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: both ? "var(--ok)" : "var(--rule-strong)", sw: both ? 2 : 1.1 })}
        ${tx(x + bw / 2, 84, `replica ${Q_NAMES[i]}`, { anchor: "middle", bold: true })}
        ${tx(x + bw / 2, 110, inW ? "x = 2 (v2)" : "x = 1 (v1)", { anchor: "middle", size: 10.5, fill: inW ? "var(--ink)" : "var(--slate)" })}
        ${inR ? `${box(x, 132, bw, 22, { fill: "var(--bone-recessed)", stroke: "var(--ink-2)", sw: 1 })}${tx(x + bw / 2, 147, "read reply", { anchor: "middle", size: 10, fill: "var(--ink-2)" })}` : ""}`;
    }).join("");

    const svg = `
      <svg viewBox="0 0 760 170" role="img" aria-label="Write set and read set over N replicas">
        ${reps}
      </svg>`;

    const parts = [];
    if (overlap > 0) parts.push(`Any ${w} replicas and any ${r} replicas share at least ${overlap}, so the read always hears v2 and keeps it as the higher version.`);
    else parts.push(`W + R = ${w + r} is not greater than N = ${n}: the read can land entirely on replicas the write skipped and return v1.`);
    if (w === n) parts.push("W = N makes writes fail whenever any replica is down.");
    if (w === 1 && r === 1) parts.push("W = 1, R = 1 makes both operations fast with no overlap at all.");

    const body = `
      <div class="formula-banner"><span>W + R = ${w} + ${r} = ${w + r} vs. N = ${n}</span><span class="formula-result">${w + r > n ? "W + R > N: overlap" : "no guaranteed overlap"}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Overlap, worst case", String(overlap), overlap > 0 ? "is-ok" : "is-bad"],
        ["Writes survive down", `${n - w} replica${n - w === 1 ? "" : "s"}`],
        ["Reads survive down", `${n - r} replica${n - r === 1 ? "" : "s"}`],
        ["Read may return", overlap > 0 ? "v2 only" : "v1 (stale)", overlap > 0 ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${overlap > 0 ? (w === n ? "is-warn" : "is-ok") : "is-bad"}">${esc(parts.join(" "))}</div>`;

    const range = (k) => Array.from({ length: k }, (_, i) => [i + 1, String(i + 1)]);
    const pred = predict(
      "N = 5, W = 3, R = 2. Must every read see the latest acknowledged write?",
      [["yes", "Yes"], ["no", "No"]],
      state.pred,
      "no",
      "3 + 2 = 5 is not greater than 5. The read can reach exactly the 2 replicas the write skipped."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.04A</span>',
      "Quorum Overlap: W + R > N",
      detent("n", [[3, "N = 3"], [5, "N = 5"]], n),
      `<span class="lab-toggle">W</span>${detent("w", range(n), w)}<span class="lab-toggle">R</span>${detent("r", range(n), r)}`,
      body,
      pred
    );

    on(root, "n", (v) => {
      state.n = Number(v);
      state.w = Math.min(state.w, state.n);
      state.r = Math.min(state.r, state.n);
      render();
    });
    on(root, "w", (v) => { state.w = Number(v); render(); });
    on(root, "r", (v) => { state.r = Number(v); render(); });
    on(root, "pred", (v) => { state.pred = v; state.n = 5; state.w = 3; state.r = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.04B — What may C's read return under each consistency model?
   ========================================================================= */
registerWidget("ds-02-02-models", (root) => {
  const state = { c: "0", link: false, pred: null };

  function render() {
    const c0 = state.c === "0";
    const verdicts = [
      ["Linearizable", !c0],
      ["Sequential", true],
      ["Causal", !(c0 && state.link)],
      ["Eventual", true],
    ];

    const bar = (x1, x2, y, label, o = {}) =>
      `${box(x1, y, x2 - x1, 26, { fill: o.fill || "var(--bone-elevated)", stroke: o.stroke || "var(--ink-2)" })}${tx((x1 + x2) / 2, y + 17, label, { anchor: "middle", size: 10.5, bold: !!o.bold, fill: o.tfill || "var(--ink)" })}`;
    const tick = (x, label) =>
      `${ln(x, 160, x, 166, { stroke: "var(--slate)", sw: 1 })}${tx(x, 180, label, { anchor: "middle", size: 10, fill: "var(--slate)" })}`;

    const svg = `
      <svg viewBox="0 0 760 190" role="img" aria-label="Operation intervals for clients A, B, and C">
        <defs>
          <marker id="ds-02-02-models-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
        </defs>
        ${tx(30, 47, "A", { bold: true, size: 13 })}
        ${tx(30, 92, "B", { bold: true, size: 13 })}
        ${tx(30, 137, "C", { bold: true, size: 13 })}
        ${bar(120, 520, 30, "write x = 1")}
        ${bar(200, 380, 75, "read → 1")}
        ${bar(560, 720, 120, `read → ${state.c}`, { bold: true, fill: c0 ? "var(--warn-soft)" : "var(--ok-soft)", stroke: c0 ? "var(--warn)" : "var(--ok)" })}
        ${state.link ? `<path d="M380 101 L470 101 L470 133 L556 133" fill="none" stroke="var(--ink-2)" stroke-width="1.2" stroke-dasharray="4 3" marker-end="url(#ds-02-02-models-arr)"/>${tx(476, 96, "B tells C", { size: 10, fill: "var(--ink-2)" })}` : ""}
        ${ln(70, 160, 740, 160, { stroke: "var(--rule-strong)", sw: 1 })}
        ${tick(120, "t1")}${tick(200, "t2")}${tick(380, "t3")}${tick(520, "t4")}${tick(560, "t5")}
      </svg>`;

    let note;
    if (!c0) note = "Returning 1 is allowed under every model: the write took effect at some instant between t1 and t4.";
    else {
      note = "Linearizability forbids 0: once any client has read 1, every read that starts later must see 1 or newer. Sequential and eventual consistency allow it, because their order needn't match real time.";
      note += state.link
        ? " Causal consistency also forbids it here: C has seen something caused by the write."
        : " Causal consistency allows it while C has seen nothing caused by the write.";
    }

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts(verdicts.map(([m, ok]) => [m, ok ? "allowed" : "forbidden", ok ? "is-ok" : "is-bad"]))}
      <div class="plate-note">${esc(note)}</div>`;

    const pred = predict(
      "C's read starts at t5, after B's read already returned 1. Under linearizability, may C return 0?",
      [["yes", "Yes"], ["no", "No"]],
      state.pred,
      "no",
      "Each operation takes effect at one instant inside its interval. B already observed 1, so the write's instant is before t3, and every later read must see it."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.04B</span>',
      "One History, Four Consistency Models",
      detent("c", [["0", "C reads 0"], ["1", "C reads 1"]], state.c),
      toggle("link", state.link, "B tells C the value before C reads"),
      body,
      pred
    );

    on(root, "c", (v) => { state.c = v; render(); });
    on(root, "tg", (_v, e) => { state.link = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.c = "0"; render(); });
  }

  render();
});

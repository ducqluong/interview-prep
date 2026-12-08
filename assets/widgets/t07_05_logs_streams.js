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
   Plate 07.09A — Consumer group partition assignment
   ========================================================================= */
const GROUP_P = 4;

// Range-style assignment: contiguous partitions, the first P mod n members get one extra.
function assign(members) {
  const n = members.length;
  const out = new Map(members.map((m) => [m, []]));
  let p = 0;
  members.forEach((m, i) => {
    const take = Math.floor(GROUP_P / n) + (i < GROUP_P % n ? 1 : 0);
    for (let j = 0; j < take; j++) out.get(m).push(p++);
  });
  return out;
}

registerWidget("ds-05-01-groups", (root) => {
  const state = { n: 3, crash: false, pred: null };

  function render() {
    const all = Array.from({ length: state.n }, (_, i) => `C${i + 1}`);
    const crashed = state.crash && state.n >= 2 ? "C2" : null;
    const alive = all.filter((c) => c !== crashed);
    const map = assign(alive);
    const owner = new Map();
    map.forEach((ps, c) => ps.forEach((p) => owner.set(p, c)));

    const cy = (i) => 24 + i * 34 + 14;
    const py = (p) => 30 + p * 50 + 18;
    const lines = [...owner.entries()]
      .map(([p, c]) => ln(190, py(p), 518, cy(all.indexOf(c)), { stroke: "var(--ink-2)", sw: 1.2 }))
      .join("");

    const parts = Array.from({ length: GROUP_P }, (_, p) =>
      `${box(40, 30 + p * 50, 150, 36)}${tx(52, 30 + p * 50 + 23, `P${p}`, { bold: true })}${tx(180, 30 + p * 50 + 23, "→ one owner", { anchor: "end", size: 9.5, fill: "var(--slate)" })}`
    ).join("");

    const cons = all
      .map((c, i) => {
        const y = 24 + i * 34;
        const dead = c === crashed;
        const ps = dead ? [] : map.get(c);
        const idle = !dead && ps.length === 0;
        const label = dead ? `${c}: crashed` : idle ? `${c}: idle` : `${c}: ${ps.map((p) => `P${p}`).join(", ")}`;
        return `${box(520, y, 230, 28, {
          fill: dead ? "var(--bone-recessed)" : idle ? "var(--warn-soft)" : "var(--bone-elevated)",
          stroke: dead ? "var(--slate)" : idle ? "var(--warn)" : "var(--rule-strong)",
          dash: dead,
        })}${tx(532, y + 19, label, { size: 10.5, fill: dead ? "var(--slate)" : "var(--ink)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 780 240" role="img" aria-label="Four partitions assigned to consumer group members">
        ${tx(40, 18, "topic: 4 partitions", { size: 10, fill: "var(--slate)" })}
        ${tx(520, 14, "consumer group", { size: 10, fill: "var(--slate)" })}
        ${lines}
        ${parts}
        ${cons}
      </svg>`;

    const idle = alive.filter((c) => map.get(c).length === 0).length;
    let note;
    if (crashed) note = `C2 crashed, so the group rebalances: its partitions move to the survivors, and each partition still has exactly one owner.`;
    else if (idle) note = `${state.n} members but only 4 partitions: each partition is owned by at most one member, so ${idle} sit${idle === 1 ? "s" : ""} idle. Parallelism is capped at the partition count.`;
    else if (state.n === 1) note = "One consumer owns every partition and does all the work.";
    else note = `Work splits ${state.n} ways. One owner per partition keeps each partition's records in order.`;

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Members alive", String(alive.length)],
        ["Active", String(alive.length - idle)],
        ["Idle", String(idle), idle ? "is-warn" : ""],
        ["Max parallelism", "4 = partition count"],
      ])}
      <div class="plate-note ${idle ? "is-warn" : crashed ? "is-warn" : ""}">${esc(note)}</div>`;

    const pred = predict(
      "A group grows to 6 consumers reading a 4-partition topic. How many sit idle?",
      [["0", "0"], ["2", "2"], ["4", "4"]],
      state.pred,
      "2",
      "Each partition has at most one owner in a group, so only 4 members get work. Adding consumers scales a group only up to the partition count."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.09A</span>',
      "Consumer Group: One Owner per Partition",
      detent("n", [1, 2, 3, 4, 5, 6].map((k) => [k, `${k} member${k > 1 ? "s" : ""}`]), state.n),
      toggle("crash", state.crash, "C2 crashes (rebalance)"),
      body,
      pred
    );

    on(root, "n", (v) => { state.n = Number(v); render(); });
    on(root, "tg", (_v, e) => { state.crash = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.n = 6; state.crash = false; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.09B — acks, the ISR, and min.insync.replicas
   ========================================================================= */
function acksState(acks, shrunk, minIsr2) {
  const rejected = shrunk && minIsr2 && acks === "all";
  const has11 = rejected ? [false, false, false] : shrunk ? [true, false, false] : [true, true, false];
  const isr = shrunk ? "{leader}" : "{leader, F1, F2}";
  let acked;
  if (rejected) acked = "rejected: ISR < 2";
  else if (acks === "0") acked = "never waited";
  else if (acks === "1") acked = "yes, on leader append";
  else acked = shrunk ? "yes, ISR = leader only" : "not yet: F2 missing";
  let after, cls, note;
  if (rejected) {
    after = "nothing acked was lost";
    cls = "is-ok";
    note = "With min.insync.replicas=2 the leader refuses acks=all writes while the ISR has fewer than 2 members. The producer gets an error instead of a false promise.";
  } else if (shrunk) {
    after = "acked offset 11 lost";
    cls = "is-bad";
    note =
      acks === "all"
        ? "The ISR shrank to the leader, so every ISR member meant one broker. Losing it loses an acknowledged write."
        : `Offset 11 lived only on the leader. min.insync.replicas applies only to acks=all writes, so acks=${acks} still ${acks === "0" ? "sent and moved on" : "acknowledged"}, and the record is gone.`;
  } else if (acks === "all") {
    after = "11 never acked: no promise broken";
    cls = "is-ok";
    note = "Offset 11 had not reached F2, so it was never acknowledged and sits above the high watermark. F2 leads without it; the producer retries.";
  } else {
    after = "acked offset 11 lost";
    cls = "is-bad";
    note =
      acks === "1"
        ? "acks=1 acknowledged offset 11 as soon as the leader appended it. F2, in the ISR and eligible to lead, never had it."
        : "acks=0 never waited for anything. The record is gone and the producer has no way to know.";
  }
  return { has11, isr, acked, after, cls, note, rejected };
}

registerWidget("ds-05-01-acks", (root) => {
  const state = { acks: "all", shrunk: false, min2: false, step: 0, pred: null };

  function render() {
    const s = acksState(state.acks, state.shrunk, state.min2);
    const crashed = state.step === 1;
    const colX = [110, 280, 450];
    const heads = [crashed ? "Leader (crashed)" : "Leader", state.shrunk ? "F1 (out of ISR)" : "F1 (ISR)", crashed && !state.shrunk ? "F2: new leader" : state.shrunk ? "F2 (out of ISR)" : "F2 (ISR)"];

    const cell = (c, has, y) => {
      const dead = c === 0 && crashed;
      return `${box(colX[c], y, 150, 32, { fill: dead ? "var(--bone-recessed)" : has ? "var(--ok-soft)" : "var(--bone)", stroke: dead ? "var(--slate)" : has ? "var(--ok)" : "var(--rule-strong)", dash: dead || !has })}${tx(colX[c] + 75, y + 21, has ? "stored" : "—", { anchor: "middle", size: 10.5, fill: dead ? "var(--slate)" : "var(--ink)" })}`;
    };

    const ackBad = s.cls === "is-bad";
    const svg = `
      <svg viewBox="0 0 790 160" role="img" aria-label="Offsets 10 and 11 on the partition leader and followers">
        ${tx(20, 34, "offset", { size: 10, fill: "var(--slate)" })}
        ${heads.map((h, i) => tx(colX[i] + 75, 34, h, { anchor: "middle", size: 10.5, bold: true, fill: i === 2 && crashed && !state.shrunk ? "var(--ok)" : i === 0 && crashed ? "var(--slate)" : "var(--ink)" })).join("")}
        ${tx(620 + 75, 34, "producer: 11", { anchor: "middle", size: 10.5, bold: true })}
        ${tx(20, 66, "10", { bold: true })}
        ${cell(0, true, 46)}${cell(1, true, 46)}${cell(2, true, 46)}
        ${box(620, 46, 150, 32, { fill: "var(--bone-elevated)" })}${tx(695, 67, "acked", { anchor: "middle", size: 10.5 })}
        ${tx(20, 108, "11", { bold: true })}
        ${cell(0, s.has11[0], 88)}${cell(1, s.has11[1], 88)}${cell(2, s.has11[2], 88)}
        ${box(620, 88, 150, 32, { fill: crashed && ackBad ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: crashed && ackBad ? "var(--rubric)" : "var(--rule-strong)" })}
        ${tx(695, 109, s.rejected ? "rejected" : s.acked.startsWith("yes") ? "acked" : s.acked.startsWith("never") ? "not awaited" : "waiting", { anchor: "middle", size: 10.5, bold: crashed && ackBad, fill: crashed && ackBad ? "var(--rubric)" : "var(--ink)" })}
        ${tx(20, 148, `ISR = ${s.isr}`, { size: 10.5, fill: "var(--ink-2)" })}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">${crashed ? "Step 2" : "Step 1"}</span><span>${esc(crashed ? "leader crashes; a new leader takes over" : `produce offset 11 with acks=${state.acks}`)}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["ISR", s.isr],
        ["Offset 11 acked", s.acked],
        ["After leader crash", crashed ? s.after : "—", crashed ? s.cls : ""],
      ])}
      <div class="plate-note ${crashed ? s.cls : ""}">${esc(crashed ? s.note : "Offset 10 is on every replica. Offset 11 has reached the leader and, unless the ISR shrank, F1.")}</div>`;

    const pred = predict(
      "<code>acks=all</code>, but the ISR has shrunk to the leader alone and <code>min.insync.replicas=1</code>. Does an acknowledged write survive the leader's crash?",
      [["yes", "Yes, acks=all"], ["no", "No"]],
      state.pred,
      "no",
      "acks=all waits for every ISR member, and the ISR is one broker. min.insync.replicas=2 closes the trap by refusing writes instead."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.09B</span>',
      "acks, the ISR, and a Leader Crash",
      detent("acks", [["0", "acks=0"], ["1", "acks=1"], ["all", "acks=all"]], state.acks),
      `${detent("st", [[0, "1. Produce 11"], [1, "2. Leader crashes"]], state.step)}${toggle("shrunk", state.shrunk, "ISR shrunk to leader")}${toggle("min2", state.min2, "min.insync.replicas=2")}`,
      body,
      pred
    );

    on(root, "acks", (v) => { state.acks = v; render(); });
    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "tg", (v, e) => { state[v] = e.target.checked; render(); });
    on(root, "pred", (v) => { state.pred = v; state.acks = "all"; state.shrunk = true; state.min2 = false; state.step = 1; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.10A — Commit order decides at-most-once vs. at-least-once
   ========================================================================= */
const DELIVERY = {
  commitFirst: {
    label: "Commit, then process",
    steps: [
      ["reads offset 41", 40, "+$0", "", "Reads offset 41: +$20 to account 7. Committed offset is 40.", ""],
      ["commits 41", 41, "+$0", "", "Commits offset 41 before applying the record.", "is-warn"],
      ["crashes", 41, "+$0", "", "Crashes before applying it. The record is marked done but never processed.", "is-warn"],
      ["restarts at 42", 41, "+$0", "", "Resumes after the committed offset, at 42. Record 41 is lost: at-most-once.", "is-bad"],
    ],
  },
  processFirst: {
    label: "Process, then commit",
    steps: [
      ["reads offset 41", 40, "+$0", "", "Reads offset 41: +$20 to account 7. Committed offset is 40.", ""],
      ["applies 41", 40, "+$20", "", "Applies the record. Balance +20; offset not yet committed.", ""],
      ["crashes", 40, "+$20", "", "Crashes before committing 41.", "is-warn"],
      ["restarts at 41", 41, "+$40", "", "Resumes at 41 and applies it again: balance +40. Nothing lost, one record applied twice: at-least-once.", "is-bad"],
    ],
  },
  sameTx: {
    label: "Offset in same DB tx",
    steps: [
      ["reads offset 41", 40, "+$0", "", "Reads offset 41. The database stores the last applied offset, 40.", ""],
      ["one DB commit", 41, "+$20", "same tx as +$20", "One database transaction applies +20 and stores offset 41 together.", "is-ok"],
      ["crashes", 41, "+$20", "Kafka commit: 40", "Crashes before committing the offset to Kafka. That commit no longer matters.", ""],
      ["restarts at 42", 41, "+$20", "read from DB: 41", "On restart it reads offset 41 from the database, not Kafka, and resumes at 42. Applied exactly once.", "is-ok"],
    ],
  },
  upsert: {
    label: "Idempotent upsert",
    steps: [
      ["reads offset 41", 40, "+$0", "", "Reads offset 41, a record with a unique event ID.", ""],
      ["inserts by event ID", 40, "+$20", "event 41 stored", "INSERT keyed by the event ID applies +20.", ""],
      ["crashes", 40, "+$20", "event 41 stored", "Crashes before committing 41.", "is-warn"],
      ["restarts at 41", 41, "+$20", "event 41 stored", "Re-reads 41; ON CONFLICT (event_id) DO NOTHING turns the duplicate into a no-op. Effectively once.", "is-ok"],
    ],
  },
};

registerWidget("ds-05-02-delivery", (root) => {
  const state = { mode: "processFirst", step: 0, pred: null };

  function render() {
    const m = DELIVERY[state.mode];
    const [cons, committed, sink, extra, note, cls] = m.steps[state.step];
    const cur = state.step === 3 ? (state.mode === "commitFirst" || state.mode === "sameTx" ? 42 : 41) : 41;

    const offs = [39, 40, 41, 42]
      .map((o, i) => {
        const x = 30 + i * 72;
        const done = o <= committed;
        const isCur = o === cur;
        return `${box(x, 48, 64, 40, { fill: done ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: isCur ? "var(--rubric)" : done ? "var(--ok)" : "var(--rule-strong)", sw: isCur ? 2.2 : 1.1 })}${tx(x + 32, 73, String(o), { anchor: "middle", bold: isCur })}`;
      })
      .join("");

    const crashed = state.step === 2;
    const sinkBad = cls === "is-bad";
    const svg = `
      <svg viewBox="0 0 780 150" role="img" aria-label="Partition offsets, consumer, and sink balance">
        ${tx(30, 36, "partition offsets", { size: 10, fill: "var(--slate)" })}
        ${offs}
        ${tx(30, 112, `${state.mode === "sameTx" ? "db offset" : "committed"}: ${committed}`, { size: 10.5, fill: "var(--ok)" })}
        ${tx(30, 132, `reading: ${cur}`, { size: 10.5, fill: "var(--rubric)" })}
        ${box(350, 40, 180, 70, { fill: crashed ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: crashed ? "var(--rubric)" : "var(--rule-strong)", dash: crashed })}
        ${tx(440, 64, "consumer", { anchor: "middle", bold: true })}
        ${tx(440, 90, cons, { anchor: "middle", size: 10.5, fill: crashed ? "var(--rubric)" : "var(--ink-2)" })}
        ${box(570, 40, 190, 70, { fill: sinkBad ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: sinkBad ? "var(--rubric)" : "var(--rule-strong)" })}
        ${tx(582, 62, "account 7", { size: 10, fill: "var(--slate)" })}
        ${tx(582, 84, `balance ${sink}`, { bold: true, fill: sinkBad ? "var(--rubric)" : "var(--ink)" })}
        ${extra ? tx(582, 102, extra, { size: 10, fill: "var(--ink-2)" }) : ""}
      </svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.step + 1}</span><span>${esc(m.label)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${cls}">${esc(note)}</div>`;

    const pred = predict(
      "Process, then commit: the consumer applies offset 41 (+$20), then crashes before committing. After the restart, account 7 has gained…",
      [["0", "$0"], ["20", "+$20"], ["40", "+$40"]],
      state.pred,
      "40",
      "The committed offset is still 40, so the new owner re-reads 41 and applies it again. At-least-once trades loss for duplicates."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.10A</span>',
      "Delivery Semantics: Where the Crash Lands",
      detent("mode", Object.entries(DELIVERY).map(([k, v]) => [k, v.label]), state.mode),
      detent("st", [0, 1, 2, 3].map((i) => [i, `Step ${i + 1}`]), state.step),
      body,
      pred
    );

    on(root, "mode", (v) => { state.mode = v; state.step = 0; render(); });
    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "pred", (v) => { state.pred = v; state.mode = "processFirst"; state.step = 3; render(); });
  }

  render();
});

/* =========================================================================
   Plate 07.10B — Watermarks, window closing, and the late subway event
   ========================================================================= */
// Times are seconds after 11:54:00.
const WM_EVENTS = [
  { arr: "12:00:05", ev: 350 },
  { arr: "12:01:30", ev: 440 },
  { arr: "12:02:10", ev: 485 },
  { arr: "12:04:10", ev: 340 },
];
const WM_WINDOWS = [300, 360, 420, 480]; // 11:59, 12:00, 12:01, 12:02

function clock(sec) {
  const t = 11 * 3600 + 54 * 60 + sec;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function runWatermark(upto, allowance, policy) {
  let maxSeen = -Infinity;
  let wm = -Infinity;
  const win = new Map(WM_WINDOWS.map((w) => [w, { count: 0, emitted: false, updated: false }]));
  const evs = [];
  const side = [];
  for (let i = 0; i < upto; i++) {
    const e = WM_EVENTS[i];
    const w = Math.floor(e.ev / 60) * 60;
    const ws = win.get(w);
    const late = ws.emitted;
    if (!late) ws.count++;
    else if (policy === "side") side.push(i);
    else if (policy === "update") { ws.count++; ws.updated = true; }
    evs.push({ i, ev: e.ev, late });
    maxSeen = Math.max(maxSeen, e.ev);
    wm = maxSeen - allowance;
    win.forEach((v, start) => { if (start + 60 <= wm) v.emitted = true; });
  }
  return { maxSeen, wm, win, evs, side };
}

registerWidget("ds-05-02-watermark", (root) => {
  const state = { allow: 120, step: 4, policy: "drop", pred: null };

  function render() {
    const r = runWatermark(state.step, state.allow, state.policy);
    const xOf = (sec) => 60 + (sec / 60) * 80;

    const wins = WM_WINDOWS.map((w) => {
      const v = r.win.get(w);
      const x = xOf(w);
      return `${box(x, 40, 80, 130, { fill: v.emitted ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: v.emitted ? "var(--ok)" : "var(--rule)" })}${tx(x + 40, 56, `n = ${v.count}`, { anchor: "middle", size: 10.5, bold: true })}${tx(x + 40, 162, v.updated ? "re-emitted" : v.emitted ? "emitted" : "open", { anchor: "middle", size: 9.5, fill: v.emitted ? "var(--ok)" : "var(--slate)" })}`;
    }).join("");

    const evs = r.evs
      .map((e) => {
        const x = xOf(e.ev);
        const y = 72 + e.i * 20;
        const late = e.late;
        return `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="${late ? "var(--rubric)" : "var(--ink)"}"/>${tx(x + 9, y + 4, late ? `#${e.i + 1} late` : `#${e.i + 1}`, { size: 9.5, bold: late, fill: late ? "var(--rubric)" : "var(--ink)" })}`;
      })
      .join("");

    const ticks = Array.from({ length: 10 }, (_, m) => `${ln(xOf(m * 60), 170, xOf(m * 60), 176, { stroke: "var(--slate)", sw: 1 })}${tx(xOf(m * 60), 190, clock(m * 60).slice(0, 5), { anchor: "middle", size: 9.5, fill: "var(--slate)" })}`).join("");

    const wmX = r.wm > -Infinity ? xOf(r.wm) : null;
    const svg = `
      <svg viewBox="0 0 800 200" role="img" aria-label="One-minute event-time windows, events, and the watermark">
        ${ln(60, 170, 780, 170, { stroke: "var(--rule-strong)", sw: 1 })}
        ${wins}
        ${ticks}
        ${evs}
        ${wmX !== null ? `${ln(wmX, 28, wmX, 172, { stroke: "var(--rubric)", sw: 1.6, dash: true })}${tx(wmX, 22, `W ${clock(r.wm)}`, { anchor: "middle", size: 10, bold: true, fill: "var(--rubric)" })}` : ""}
      </svg>`;

    const lateCount = r.evs.filter((e) => e.late).length;
    const w1159 = r.win.get(300);
    let note;
    if (state.step === 0) note = "No events yet. Windows are one minute of event time; the watermark is the largest event time seen minus the allowance.";
    else {
      const e = WM_EVENTS[state.step - 1];
      const last = r.evs[state.step - 1];
      note = `Event #${state.step} arrives at ${e.arr} with event time ${clock(e.ev)}. Watermark: ${clock(r.wm)}.`;
      if (last.late) {
        note += state.policy === "drop" ? " Its window was already emitted, so it is late and dropped." : state.policy === "side" ? " Its window was already emitted, so it goes to the side output for a batch job to fold in." : " Its window was already emitted, so the window re-opens and a corrected count is published.";
      } else if (state.step === 4) note += " The 11:59 window is still open, so the subway event is counted on time, at the cost of a result that is still waiting.";
    }

    const body = `
      <div class="active-code-strip"><span class="step-badge">${state.step ? `Arrival ${state.step}` : "Start"}</span><span>${esc(
        state.step ? `arrives ${WM_EVENTS[state.step - 1].arr}, event time ${clock(WM_EVENTS[state.step - 1].ev)}` : "watermark W = max event time seen − allowance"
      )}</span></div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Max event time", r.maxSeen > -Infinity ? clock(r.maxSeen) : "—"],
        ["Watermark", r.wm > -Infinity ? clock(r.wm) : "—"],
        ["11:59 window", `n = ${w1159.count}, ${w1159.updated ? "re-emitted" : w1159.emitted ? "emitted" : "open"}`],
        ["Late events", r.side.length ? `${lateCount} (side output)` : String(lateCount), lateCount ? "is-bad" : ""],
      ])}
      <div class="plate-note ${lateCount ? "is-warn" : ""}">${esc(note)}</div>`;

    const pred = predict(
      "Loosen the allowance from 2 to 5 minutes. What happens to the subway event (event time 11:59:40, arriving 12:04:10)?",
      [["late", "Still late"], ["counted", "Counted in 11:59"], ["dropped", "Dropped earlier"]],
      state.pred,
      "counted",
      "The watermark only reaches 11:57:05, so the 11:59 window is still open. The price: no window has been emitted yet."
    );

    root.innerHTML = frame(
      '<span class="lab-code">Plate 07.10B</span>',
      "Watermarks and the Late Subway Event",
      detent("allow", [[60, "1 min allowance"], [120, "2 min"], [300, "5 min"]], state.allow),
      `${detent("st", [0, 1, 2, 3, 4].map((i) => [i, i ? `#${i}` : "Start"]), state.step)}${detent("policy", [["drop", "Drop late"], ["side", "Side output"], ["update", "Emit update"]], state.policy)}`,
      body,
      pred
    );

    on(root, "allow", (v) => { state.allow = Number(v); render(); });
    on(root, "st", (v) => { state.step = Number(v); render(); });
    on(root, "policy", (v) => { state.policy = v; render(); });
    on(root, "pred", (v) => { state.pred = v; state.allow = 300; state.step = 4; render(); });
  }

  render();
});

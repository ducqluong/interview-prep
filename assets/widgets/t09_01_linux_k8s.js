import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers (local to this module) */
const FM = 'font-family="var(--font-mono)"';

function T(x, y, s, o = {}) {
  const extra = (o.weight ? ` font-weight="${o.weight}"` : "") + (o.anchor ? ` text-anchor="${o.anchor}"` : "");
  return `<text x="${x}" y="${y}" ${FM} font-size="${o.size || 11}" fill="${o.fill || "var(--ink)"}"${extra}>${esc(s)}</text>`;
}

function R(x, y, w, h, fill, stroke, dash) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill || "var(--bone-elevated)"}" stroke="${stroke || "var(--ink)"}" stroke-width="1"${dash ? ' stroke-dasharray="4 3"' : ""}/>`;
}

function Ln(x1, y1, x2, y2, stroke, o = {}) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke || "var(--ink)"}" stroke-width="${o.w || 1.2}"${o.dash ? ' stroke-dasharray="4 3"' : ""}${o.marker ? ` marker-end="url(#${o.marker})"` : ""}/>`;
}

function frame(code, title, ctrls, sub, body, pred) {
  return `<div class="lab-plate">
    <div class="lab-header"><div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>${ctrls ? `<div class="lab-controls">${ctrls}</div>` : ""}</div>
    ${sub ? `<div class="lab-subbar">${sub}</div>` : ""}
    <div class="lab-body">${body}</div>${pred || ""}
  </div>`;
}

function group(attr, items, cur) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${esc(v)}" class="${String(cur) === String(v) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function toggle(attr, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr} ${on ? "checked" : ""}>${label}</label>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predictBar(state, p) {
  const ok = state.pred === p.answer;
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${p.prompt}</div>
      <div class="detent-group">${p.choices
        .map(([v, label]) => `<button type="button" data-pred="${v}" class="${state.pred === v ? (v === p.answer ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`)
        .join("")}</div>
    </div>
    ${state.pred ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${p.why}</div>` : ""}
  </div>`;
}

function onClick(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(b.dataset[attr])));
}

function onToggle(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("change", (e) => fn(e.target.checked)));
}

/* =========================================================================
   Plate 09.01A — Docker build cache: which layers rebuild after an edit
   ========================================================================= */
const DOCKERFILES = {
  good: [
    { ins: "FROM python:3.12-slim", reads: "reads: base image", inputs: [] },
    { ins: "COPY requirements.txt .", reads: "reads: requirements.txt", inputs: ["req"] },
    { ins: "RUN pip install -r requirements.txt", reads: "key: command + parent", inputs: [], pip: true },
    { ins: "COPY . /app", reads: "reads: whole source tree", inputs: ["req", "app"] },
  ],
  bad: [
    { ins: "FROM python:3.12-slim", reads: "reads: base image", inputs: [] },
    { ins: "COPY . /app", reads: "reads: whole source tree", inputs: ["req", "app"] },
    { ins: "RUN pip install -r /app/requirements.txt", reads: "key: command + parent", inputs: [], pip: true },
  ],
};

const LAYER_NOTES = {
  "good-app": ["Only <code>COPY . /app</code> reads <code>app.py</code>. Every instruction above it keeps its cache key, so the gigabyte <code>pip install</code> layer is reused and the edit costs one small copy.", "is-ok"],
  "good-req": ["<code>COPY requirements.txt</code> now copies different bytes, so it and every instruction after it rebuild. The reinstall is correct here: the dependencies really changed.", "is-warn"],
  "bad-app": ["<code>COPY . /app</code> copies the whole source tree, so a one-line edit to <code>app.py</code> changes its input. Every later instruction rebuilds, including <code>pip install</code>.", "is-bad"],
  "bad-req": ["<code>COPY . /app</code> changes, and <code>pip install</code> reruns after it. Here the reinstall is needed, but this order also pays it on every code edit.", "is-warn"],
  "good-none": ["No input changed, so every layer comes from the cache.", ""],
  "bad-none": ["No input changed, so every layer comes from the cache.", ""],
};

registerWidget("ops-01-01-overlayfs", (root) => {
  const state = { order: "good", edit: "app", pred: null };

  function render() {
    const rows = DOCKERFILES[state.order];
    const first = rows.findIndex((r) => r.inputs.includes(state.edit));
    const status = rows.map((_, i) => (first < 0 || i < first ? "CACHED" : i === first ? "INPUT CHANGED" : "REBUILD"));
    const rebuilt = status.filter((s) => s !== "CACHED").length;
    const pipIdx = rows.findIndex((r) => r.pip);
    const h = 34 + rows.length * 44 + 4;

    let svg = `<svg viewBox="0 0 680 ${h}" role="img" aria-label="Dockerfile instructions and their build cache status">`;
    svg += T(24, 22, "DOCKERFILE, TOP TO BOTTOM", { size: 10, fill: "var(--slate)", weight: 600 });
    svg += T(600, 22, "BUILD CACHE", { size: 10, fill: "var(--slate)", weight: 600, anchor: "middle" });
    rows.forEach((r, i) => {
      const y = 34 + i * 44;
      const st = status[i];
      const hot = st !== "CACHED";
      svg += R(20, y, 500, 36, "var(--bone-elevated)", hot ? "var(--rubric)" : "var(--ink)");
      svg += T(32, y + 22, `L${i + 1}`, { fill: "var(--slate)" });
      svg += T(62, y + 22, r.ins, { weight: 600 });
      svg += T(510, y + 22, r.reads, { size: 10, fill: "var(--slate)", anchor: "end" });
      const fill = st === "CACHED" ? "var(--ok-soft)" : "var(--rubric-soft)";
      const stroke = st === "CACHED" ? "var(--ok)" : "var(--rubric)";
      svg += R(540, y, 120, 36, fill, stroke);
      svg += T(600, y + 22, st, { size: 10.5, weight: 600, fill: stroke, anchor: "middle" });
    });
    svg += `</svg>`;

    const [note, cls] = LAYER_NOTES[`${state.order}-${state.edit}`];
    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Edited file", state.edit === "app" ? "app.py" : state.edit === "req" ? "requirements.txt" : "nothing"],
        ["Layers rebuilt", `${rebuilt} of ${rows.length}`, rebuilt ? "is-warn" : "is-ok"],
        ["pip install", status[pipIdx] === "CACHED" ? "cached" : "reruns", status[pipIdx] === "CACHED" ? "is-ok" : "is-bad"],
      ])}
      <div class="plate-note ${cls}">${note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.01A</span>',
      "Layer Cache Invalidation by Instruction Order",
      group("order", [["good", "Dependencies first"], ["bad", "Code first"]], state.order),
      `<span class="lab-toggle">Edit before rebuilding:</span>${group("edit", [["app", "app.py"], ["req", "requirements.txt"], ["none", "nothing"]], state.edit)}`,
      body,
      predictBar(state, {
        prompt: "Code-first Dockerfile. You change one line of <code>app.py</code> and rebuild. Which layers rebuild?",
        choices: [["copy", "Only COPY . /app"], ["both", "COPY and pip install"], ["all", "All three, FROM too"]],
        answer: "both",
        why: "A changed input invalidates its own layer and every layer after it. <code>pip install</code> comes after <code>COPY . /app</code>, so it reruns; <code>FROM</code> comes before and stays cached.",
      })
    );

    onClick(root, "order", (v) => { state.order = v; render(); });
    onClick(root, "edit", (v) => { state.edit = v; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.order = "bad"; state.edit = "app"; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.01B — CFS quota: threads × time vs. the 100 ms period budget
   ========================================================================= */
const THREAD_OPTS = [2, 4, 8];
const LIMIT_OPTS = [1000, 2000, 4000];

registerWidget("ops-01-01-cfs-throttle", (root) => {
  const state = { n: 8, limit: 2000, pred: null };

  function render() {
    const n = state.n;
    const quota = state.limit / 10; // ms of CPU per 100 ms period
    const tEx = quota / n; // wall-clock ms until the quota is spent
    const throttled = tEx < 100;
    const run = Math.min(tEx, 100);
    const stall = throttled ? 100 - tEx : 0;
    const x0 = 70;
    const px = 2.8;
    const X = (ms) => x0 + ms * px;
    const laneTop = 44;
    const axisY = laneTop + n * 20 + 4;
    const h = axisY + 26;

    let svg = `<svg viewBox="0 0 680 ${h}" role="img" aria-label="Per-thread run and throttle timeline over two CFS periods">`;
    svg += T(X(50), 16, "period 1", { size: 10, fill: "var(--slate)", anchor: "middle" });
    svg += T(X(150), 16, "period 2", { size: 10, fill: "var(--slate)", anchor: "middle" });
    if (throttled) svg += T(X(tEx), 34, `quota spent @ ${tEx} ms`, { size: 10, fill: "var(--rubric)", weight: 600, anchor: "middle" });
    for (let i = 0; i < n; i++) {
      const y = laneTop + i * 20;
      svg += T(24, y + 11, `T${i + 1}`, { size: 10, fill: "var(--slate)" });
      for (const p of [0, 100]) {
        svg += R(X(p), y, run * px, 14, "var(--ok-soft)", "var(--ok)");
        if (throttled) svg += R(X(p + tEx), y, stall * px, 14, "var(--rubric-soft)", "var(--rubric)", true);
      }
    }
    svg += Ln(X(100), 22, X(100), axisY, "var(--rule-strong)", { w: 1.4 });
    if (throttled) {
      svg += Ln(X(tEx), 38, X(tEx), axisY, "var(--rubric)", { dash: true });
      svg += Ln(X(100 + tEx), 38, X(100 + tEx), axisY, "var(--rubric)", { dash: true });
    }
    svg += Ln(x0, axisY, X(200), axisY, "var(--ink)", { w: 1 });
    for (let t = 0; t <= 200; t += 25) svg += T(X(t), axisY + 16, String(t), { size: 10, fill: "var(--slate)", anchor: "middle" });
    svg += T(X(200) + 14, axisY + 16, "ms", { size: 10, fill: "var(--slate)" });
    svg += `</svg>`;

    const note = throttled
      ? `All ${n} threads freeze from ${tEx} ms to 100 ms while host cores sit idle. A request in flight at ${tEx} ms gains ${stall} ms of latency, then the budget refills at the next period.`
      : `${n} threads burn ${n} ms of CPU per wall-clock ms, so the ${quota} ms quota lasts the whole 100 ms period. Nothing is throttled.`;

    const body = `
      <div class="formula-banner">
        <span>quota ÷ busy threads = ${quota} ms ÷ ${n} = ${tEx} ms of wall time</span>
        <span class="formula-result">${throttled ? `frozen ${stall} ms / period` : "no throttling"}</span>
      </div>
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["Quota per 100 ms", `${quota} ms CPU`],
        ["Burn rate", `${n} ms CPU per ms`],
        ["Quota spent at", throttled ? `${tEx} ms` : "never", throttled ? "is-warn" : "is-ok"],
        ["Frozen per period", `${stall} ms`, throttled ? "is-bad" : "is-ok"],
      ])}
      <div class="plate-note ${throttled ? "is-bad" : "is-ok"}">${esc(note)}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.01B</span>',
      "CFS Quota: Busy Threads Spend the Period Budget",
      group("threads", THREAD_OPTS.map((v) => [v, `${v} threads`]), n),
      `<span class="lab-toggle">CPU limit (8-core host):</span>${group("limit", LIMIT_OPTS.map((v) => [v, `${v}m`]), state.limit)}`,
      body,
      predictBar(state, {
        prompt: "8 busy threads, <code>2000m</code> CPU limit. How long is the whole cgroup frozen in each 100 ms period?",
        choices: [["0", "0 ms"], ["25", "25 ms"], ["75", "75 ms"]],
        answer: "75",
        why: "The quota is 200 ms of CPU per period, shared by all threads. 8 threads spend it in 200 ÷ 8 = 25 ms of wall time, so the cgroup waits the remaining 75 ms.",
      })
    );

    onClick(root, "threads", (v) => { state.n = Number(v); render(); });
    onClick(root, "limit", (v) => { state.limit = Number(v); render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.n = 8; state.limit = 2000; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.01C — PID 1 and SIGTERM: shell form, exec form, handler, tini
   ========================================================================= */
const PID1_MODES = {
  shell: {
    label: "Shell form",
    code: "CMD python app.py",
    pid1: "/bin/sh -c python app.py",
    child: "python app.py",
    steps: [
      { sig: "not sent yet", app: "running", exit: "—", p1: "", c: "", note: "Shell form wraps the command in <code>/bin/sh -c</code>, so the shell is PID 1 and python is its child, PID 7.", cls: "" },
      { sig: "ignored by sh", app: "never signalled", exit: "—", p1: "warn", c: "", note: "<code>docker stop</code> signals PID 1 only. sh installed no SIGTERM handler, so as PID 1 it ignores the signal, and it does not forward it. python never sees SIGTERM, even if it has a handler.", cls: "is-warn" },
      { sig: "SIGKILL", app: "killed, no cleanup", exit: "137 = 128 + 9", p1: "bad", c: "bad", note: "The grace period runs out and the runtime sends SIGKILL, which PID 1 cannot ignore. Shutdown took the full grace period and still ran no cleanup.", cls: "is-bad" },
    ],
  },
  exec: {
    label: "Exec form",
    code: 'ENTRYPOINT ["python", "app.py"]',
    pid1: "python app.py",
    child: null,
    steps: [
      { sig: "not sent yet", app: "running", exit: "—", p1: "", c: "", note: "Exec form runs python directly as PID 1, with no shell in between. The app installs no SIGTERM handler.", cls: "" },
      { sig: "ignored by PID 1", app: "still running", exit: "—", p1: "warn", c: "", note: "A normal process dies from SIGTERM's default action. PID 1 gets no default action: a signal without an explicit handler is ignored.", cls: "is-warn" },
      { sig: "SIGKILL", app: "killed, no cleanup", exit: "137 = 128 + 9", p1: "bad", c: "", note: "Exec form alone is not enough. Without a handler, PID 1 still waits out the grace period and dies by SIGKILL.", cls: "is-bad" },
    ],
  },
  handler: {
    label: "Exec + handler",
    code: 'ENTRYPOINT ["python", "app.py"] + SIGTERM handler',
    pid1: "python app.py (handler)",
    child: null,
    steps: [
      { sig: "not sent yet", app: "running", exit: "—", p1: "", c: "", note: "Exec form, and the app installs an explicit SIGTERM handler.", cls: "" },
      { sig: "handled", app: "drains, then exits", exit: "0", p1: "ok", c: "", note: "The handler runs: stop taking new work, finish in-flight requests, exit 0. The explicit handler is what PID 1 needs.", cls: "is-ok" },
      { sig: "never needed", app: "already exited", exit: "0", p1: "ok", c: "", note: "The container exited before the grace period ended, so SIGKILL is never sent.", cls: "is-ok" },
    ],
  },
  tini: {
    label: "tini (--init)",
    code: "docker run --init  (tini runs as PID 1)",
    pid1: "tini",
    child: "python app.py",
    steps: [
      { sig: "not sent yet", app: "running", exit: "—", p1: "", c: "", note: "tini is PID 1 and starts the app as its child, PID 7. The app is now an ordinary process.", cls: "" },
      { sig: "forwarded to PID 7", app: "terminated", exit: "143 = 128 + 15", p1: "ok", c: "ok", note: "tini forwards SIGTERM to PID 7. The app is not PID 1, so SIGTERM's default action terminates it, and tini exits with its status.", cls: "is-ok" },
      { sig: "never needed", app: "already exited", exit: "143", p1: "ok", c: "ok", note: "The container is gone before the deadline. tini also calls <code>wait()</code> on every orphan reparented to it, so zombies never pile up.", cls: "is-ok" },
    ],
  },
};

const PID1_STEPS = ["1. Running", "2. docker stop", "3. Grace period ends"];

function toneFill(t) {
  return t === "bad" ? "var(--rubric-soft)" : t === "ok" ? "var(--ok-soft)" : t === "warn" ? "var(--warn-soft)" : "var(--bone-elevated)";
}
function toneStroke(t) {
  return t === "bad" ? "var(--rubric)" : t === "ok" ? "var(--ok)" : t === "warn" ? "var(--warn)" : "var(--ink)";
}

registerWidget("ops-01-01-pid1", (root) => {
  const state = { mode: "shell", step: 0, pred: null };

  function render() {
    const m = PID1_MODES[state.mode];
    const s = m.steps[state.step];
    const sigLabel = state.step === 2 && s.p1 === "bad" ? "SIGKILL" : "SIGTERM";

    let svg = `<svg viewBox="0 0 680 196" role="img" aria-label="Container process tree and signal delivery">
      <defs>
        <marker id="ops-01-01-pid1-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
        </marker>
      </defs>`;
    svg += R(20, 38, 110, 40, "var(--bone-recessed)", "var(--ink)");
    svg += T(75, 62, "docker stop", { anchor: "middle", weight: 600 });
    if (state.step > 0 && !(state.step === 2 && s.p1 === "ok")) {
      svg += Ln(130, 58, 196, 58, "var(--rubric)", { w: 1.6, marker: "ops-01-01-pid1-arr" });
      svg += T(164, 50, sigLabel, { size: 10, fill: "var(--rubric)", weight: 600, anchor: "middle" });
    }
    svg += R(200, 30, 250, 56, toneFill(s.p1), toneStroke(s.p1));
    svg += T(212, 50, "PID 1", { size: 10, fill: "var(--slate)" });
    svg += T(212, 72, m.pid1, { weight: 600 });
    if (m.child) {
      svg += R(200, 120, 250, 56, toneFill(s.c), toneStroke(s.c));
      svg += T(212, 140, "PID 7 · child of PID 1", { size: 10, fill: "var(--slate)" });
      svg += T(212, 162, m.child, { weight: 600 });
      const fwd = state.mode === "tini" && state.step === 1;
      svg += Ln(325, 86, 325, fwd ? 118 : 120, fwd ? "var(--rubric)" : "var(--rule-strong)", fwd ? { w: 1.6, marker: "ops-01-01-pid1-arr" } : {});
      if (fwd) svg += T(335, 107, "SIGTERM forwarded", { size: 10, fill: "var(--rubric)", weight: 600 });
      if (state.mode === "shell" && state.step >= 1) svg += T(335, 107, "not forwarded", { size: 10, fill: "var(--rubric)", weight: 600 });
    }
    svg += R(480, 30, 180, 146, "var(--bone)", "var(--rule-strong)");
    [["signal at PID 1", s.sig], ["app", s.app], ["exit code", s.exit]].forEach(([k, v], i) => {
      svg += T(492, 52 + i * 44, k, { size: 10, fill: "var(--slate)" });
      svg += T(492, 69 + i * 44, v, { weight: 600 });
    });
    svg += `</svg>`;

    const body = `
      <div class="active-code-strip"><span class="step-badge">Dockerfile</span><span>${esc(m.code)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="plate-note ${s.cls}">${s.note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.01C</span>',
      "PID 1 Ignores SIGTERM Without a Handler",
      group("mode", Object.entries(PID1_MODES).map(([k, v]) => [k, v.label]), state.mode),
      group("step", PID1_STEPS.map((l, i) => [i, l]), state.step),
      body,
      predictBar(state, {
        prompt: "Shell-form <code>CMD python app.py</code>, and <code>app.py</code> installs a SIGTERM handler. How does <code>docker stop</code> end?",
        choices: [["clean", "Handler runs, exit 0"], ["kill", "SIGKILL after grace, 137"], ["term", "Exit 143 at once"]],
        answer: "kill",
        why: "SIGTERM goes to PID 1, which is <code>/bin/sh</code>. The shell has no handler, so it ignores the signal and never forwards it; python's handler never runs.",
      })
    );

    onClick(root, "mode", (v) => { state.mode = v; render(); });
    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.mode = "shell"; state.step = 2; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.02A — Startup, readiness, liveness: slow boot and DB blip
   ========================================================================= */
const BOOT_STEPS = {
  off: [
    { t: "t = 0 s", load: 0, startup: ["not configured", ""], ready: ["failing", "warn"], live: ["probing", ""], restarts: 0, phase: "Running (loading)", ep: false, note: "The container starts loading 90 s of weights. With no startup probe, liveness probing begins right away.", cls: "" },
    { t: "t = 15 s", load: 15, startup: ["not configured", ""], ready: ["failing", "warn"], live: ["FAILED: kill", "bad"], restarts: 1, phase: "restarting", ep: false, note: "Liveness fails at 15 s because the process is busy loading. Kubelet kills the container and restarts it; 15 s of loading is thrown away.", cls: "is-bad" },
    { t: "retry, +15 s", load: 15, startup: ["not configured", ""], ready: ["failing", "warn"], live: ["FAILED: kill", "bad"], restarts: 2, phase: "restarting", ep: false, note: "Each restart begins loading from zero and dies at 15 s again. No attempt can reach 90 s.", cls: "is-bad" },
    { t: "backoff", load: 0, startup: ["not configured", ""], ready: ["failing", "warn"], live: ["FAILED: kill", "bad"], restarts: 5, phase: "CrashLoopBackOff", ep: false, note: "Kubelet waits longer between each restart: CrashLoopBackOff. The Pod never becomes Ready.", cls: "is-bad" },
  ],
  on: [
    { t: "t = 0 s", load: 0, startup: ["failing (≤ 120 s)", "warn"], ready: ["suppressed", ""], live: ["suppressed", ""], restarts: 0, phase: "Running (loading)", ep: false, note: "The startup probe may fail for up to 120 s (<code>failureThreshold</code> × <code>periodSeconds</code>). Until it succeeds, kubelet runs neither readiness nor liveness.", cls: "" },
    { t: "t = 15 s", load: 15, startup: ["failing (≤ 120 s)", "warn"], ready: ["suppressed", ""], live: ["suppressed", ""], restarts: 0, phase: "Running (loading)", ep: false, note: "Loading continues. Liveness is not running yet, so nothing kills the busy process.", cls: "is-ok" },
    { t: "t = 90 s", load: 90, startup: ["passed", "ok"], ready: ["probing", ""], live: ["passing", "ok"], restarts: 0, phase: "Running", ep: false, note: "Weights are in GPU memory and the startup probe succeeds. Kubelet now starts readiness and liveness probes.", cls: "is-ok" },
    { t: "t = 90 s +", load: 90, startup: ["passed", "ok"], ready: ["passing", "ok"], live: ["passing", "ok"], restarts: 0, phase: "Running, Ready", ep: true, note: "Readiness passes, so the Pod IP joins the Service Endpoints and traffic starts. Zero restarts.", cls: "is-ok" },
  ],
};

const BLIP_STEPS = {
  on: [
    { t: "t = 0 s", pg: false, pods: "liveness ✗", tone: "warn", restarts: 0, ready: 10, note: "Postgres blips. Every Pod's liveness endpoint queries Postgres, so all 10 liveness probes fail together.", cls: "is-warn" },
    { t: "t = 5 s", pg: true, pods: "restarting", tone: "bad", restarts: 10, ready: 0, note: "The failure threshold is reached on all 10 Pods at once. Kubelet restarts every one, just as Postgres comes back.", cls: "is-bad" },
    { t: "t = 6 s", pg: true, pods: "loading", tone: "bad", restarts: 10, ready: 0, note: "All 10 Pods are reloading at the same time. The Service has zero Ready endpoints: a full outage caused by a healthy app.", cls: "is-bad" },
    { t: "+ minutes", pg: true, pods: "Ready", tone: "ok", restarts: 10, ready: 10, note: "Pods return only after restart and warm-up. A 5 s database blip became a multi-minute outage.", cls: "is-bad" },
  ],
  off: [
    { t: "t = 0 s", pg: false, pods: "running", tone: "", restarts: 0, ready: 10, note: "Postgres blips. Liveness checks only the process itself, so it keeps passing. Requests that need Postgres hit their per-request timeouts.", cls: "is-warn" },
    { t: "t = 5 s", pg: true, pods: "running", tone: "ok", restarts: 0, ready: 10, note: "Postgres is back. No Pod restarted, so service resumes at once.", cls: "is-ok" },
    { t: "t = 6 s", pg: true, pods: "running", tone: "ok", restarts: 0, ready: 10, note: "All 10 Pods stayed up the whole time. The blip cost 5 s of failed database calls, nothing more.", cls: "is-ok" },
    { t: "+ minutes", pg: true, pods: "running", tone: "ok", restarts: 0, ready: 10, note: "Steady state. Keeping liveness local confined the blip to its own 5 s.", cls: "is-ok" },
  ],
};

registerWidget("ops-01-02-probes", (root) => {
  const state = { scen: "boot", startup: false, livedb: true, step: 0, pred: null };

  function bootSvg(s) {
    let svg = `<svg viewBox="0 0 680 190" role="img" aria-label="Model server Pod loading weights and probe states">`;
    svg += R(20, 20, 300, 150);
    svg += T(36, 42, "model server Pod", { weight: 600 });
    svg += T(36, 60, "weights loaded", { size: 10, fill: "var(--slate)" });
    svg += R(36, 66, 268, 14, "var(--bone)", "var(--rule-strong)");
    if (s.load > 0) svg += R(36, 66, (s.load / 90) * 268, 14, "var(--ok-soft)", "var(--ok)");
    svg += T(304, 96, `${s.load} / 90 s`, { size: 10, fill: "var(--slate)", anchor: "end" });
    svg += T(36, 124, `restarts: ${s.restarts}`, { fill: s.restarts ? "var(--rubric)" : "var(--ink)", weight: 600 });
    svg += T(36, 150, `phase: ${s.phase}`, { fill: s.phase === "CrashLoopBackOff" ? "var(--rubric)" : "var(--ink)" });
    svg += R(350, 20, 310, 150, "var(--bone)", "var(--rule-strong)");
    [["startup", s.startup], ["readiness", s.ready], ["liveness", s.live]].forEach(([k, [v, tone]], i) => {
      const y = 48 + i * 30;
      svg += T(366, y, k, { fill: "var(--slate)" });
      svg += T(470, y, v, { weight: 600, fill: tone === "bad" ? "var(--rubric)" : tone === "ok" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : "var(--ink)" });
    });
    svg += Ln(362, 130, 648, 130, "var(--rule)", { w: 1 });
    svg += T(366, 154, s.ep ? "Endpoints: Pod IP present" : "Endpoints: Pod IP absent", { weight: 600, fill: s.ep ? "var(--ok)" : "var(--slate)" });
    return svg + `</svg>`;
  }

  function blipSvg(s) {
    let svg = `<svg viewBox="0 0 680 190" role="img" aria-label="Ten Pods, Postgres, and Service endpoints during a database blip">`;
    svg += R(20, 62, 130, 56, s.pg ? "var(--ok-soft)" : "var(--rubric-soft)", s.pg ? "var(--ok)" : "var(--rubric)");
    svg += T(85, 86, "Postgres", { anchor: "middle", weight: 600 });
    svg += T(85, 104, s.pg ? "UP" : "DOWN", { anchor: "middle", fill: s.pg ? "var(--ok)" : "var(--rubric)", weight: 600 });
    for (let i = 0; i < 10; i++) {
      const x = 180 + (i % 5) * 96;
      const y = i < 5 ? 30 : 96;
      svg += R(x, y, 86, 48, toneFill(s.tone), toneStroke(s.tone));
      svg += T(x + 8, y + 18, `pod-${i}`, { size: 10, fill: "var(--slate)" });
      svg += T(x + 8, y + 36, s.pods, { size: 10, weight: 600 });
    }
    svg += T(180, 172, `Endpoints: ${s.ready}/10 Ready · restarts: ${s.restarts}`, { weight: 600, fill: s.ready ? "var(--ink)" : "var(--rubric)" });
    return svg + `</svg>`;
  }

  function render() {
    const boot = state.scen === "boot";
    const steps = boot ? BOOT_STEPS[state.startup ? "on" : "off"] : BLIP_STEPS[state.livedb ? "on" : "off"];
    const s = steps[state.step];
    const sub = `${boot ? toggle("startup", state.startup, "startupProbe (up to 120 s)") : toggle("livedb", state.livedb, "liveness endpoint queries Postgres")}
      ${group("step", steps.map((st, i) => [i, st.t]), state.step)}`;
    const code = boot
      ? state.startup ? "startupProbe + livenessProbe + readinessProbe" : "livenessProbe fails after 15 s; no startupProbe"
      : state.livedb ? "GET /healthz → SELECT 1 on Postgres (liveness)" : "GET /healthz → process-local check (liveness)";

    const body = `
      <div class="active-code-strip"><span class="step-badge">${esc(s.t)}</span><span>${esc(code)}</span></div>
      <div class="svg-stage">${boot ? bootSvg(s) : blipSvg(s)}</div>
      <div class="plate-note ${s.cls}">${s.note}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.02A</span>',
      "Probe Failure Loops: Slow Boot and Dependency Blip",
      group("scen", [["boot", "Slow boot (90 s load)"], ["blip", "Postgres blip (5 s)"]], state.scen),
      sub,
      body,
      predictBar(state, {
        prompt: "A model server needs 90 s to load weights. Its liveness probe fails after 15 s, and it has no startup probe. What happens?",
        choices: [["ready", "Ready at 90 s"], ["loop", "Killed at 15 s, every time"], ["ep", "Out of Endpoints until 90 s"]],
        answer: "loop",
        why: "A liveness failure kills and restarts the container. Each restart loads from zero, so no attempt reaches 90 s and the Pod lands in CrashLoopBackOff. A startup probe holds liveness off until loading finishes.",
      })
    );

    onClick(root, "scen", (v) => { state.scen = v; state.step = 0; render(); });
    onClick(root, "step", (v) => { state.step = Number(v); render(); });
    onToggle(root, "startup", (on) => { state.startup = on; state.step = 0; render(); });
    onToggle(root, "livedb", (on) => { state.livedb = on; state.step = 0; render(); });
    onClick(root, "pred", (v) => { state.pred = v; state.scen = "boot"; state.startup = false; state.step = 1; render(); });
  }

  render();
});

/* =========================================================================
   Plate 09.02B — Graceful shutdown: preStop, SIGTERM handling, grace period
   ========================================================================= */
const STALE_S = 2; // stale load-balancer routes keep arriving for ~1–2 s
const STREAM_END = 80; // an SSE generation in flight needs until t = 80 s

registerWidget("ops-01-02-shutdown", (root) => {
  const state = { prestop: false, mode: "close", grace: 30 };

  function render() {
    const ts = state.prestop ? 10 : 0;
    const drain = state.mode === "drain";
    const stale502 = ts < STALE_S;
    let exitT;
    let streamCut = null;
    let exitLabel;
    if (!drain) {
      exitT = ts;
      streamCut = ts;
      exitLabel = `exits at ${ts} s`;
    } else if (STREAM_END <= state.grace) {
      exitT = STREAM_END;
      exitLabel = `exit 0 at ${STREAM_END} s`;
    } else {
      exitT = state.grace;
      streamCut = state.grace;
      exitLabel = `SIGKILL at ${state.grace} s`;
    }

    const x0 = 150;
    const X = (s) => x0 + s * 4;
    let svg = `<svg viewBox="0 0 680 206" role="img" aria-label="Pod termination timeline">`;
    const lanes = [["Endpoints", 40], ["preStop hook", 70], ["listener", 100], ["SSE stream", 130]];
    lanes.forEach(([l, y]) => (svg += T(16, y + 11, l, { size: 10.5, fill: "var(--slate)" })));
    // Endpoints: removed at t=0, stale routes 0–2 s
    svg += R(X(0), 40, STALE_S * 4, 14, stale502 ? "var(--rubric-soft)" : "var(--warn-soft)", stale502 ? "var(--rubric)" : "var(--warn)");
    svg += T(X(STALE_S) + 6, 51, stale502 ? "stale routes hit a closed port: 502" : "stale routes, 0–2 s: still served", { size: 10, fill: stale502 ? "var(--rubric)" : "var(--ink-2)" });
    // preStop
    if (state.prestop) {
      svg += R(X(0), 70, 40, 14, "var(--bone-recessed)", "var(--ink)");
      svg += T(X(10) + 6, 81, "sleep 10", { size: 10, fill: "var(--ink-2)" });
    } else {
      svg += T(X(0), 81, "none", { size: 10, fill: "var(--slate)" });
    }
    // listener
    if (ts > 0) svg += R(X(0), 100, ts * 4, 14, "var(--ok-soft)", "var(--ok)");
    if (drain) {
      if (exitT > ts) svg += R(X(ts), 100, (exitT - ts) * 4, 14, "var(--warn-soft)", "var(--warn)");
      svg += T(X(exitT) + 6, 111, "closed: process gone", { size: 10, fill: "var(--slate)" });
      if (exitT - ts > 40) svg += T(X(ts) + 6, 111, "draining: no new conns", { size: 10, fill: "var(--ink-2)" });
    } else {
      svg += T(X(ts) + 6, 111, "closed on SIGTERM, process exits", { size: 10, fill: "var(--rubric)" });
    }
    // stream
    const streamStop = streamCut === null ? STREAM_END : streamCut;
    if (streamStop > 0) svg += R(X(0), 130, streamStop * 4, 14, "var(--ok-soft)", "var(--ok)");
    if (streamCut === null) {
      svg += T(X(STREAM_END) + 6, 141, "completes", { size: 10, fill: "var(--ok)", weight: 600 });
    } else {
      svg += R(X(streamCut), 130, (STREAM_END - streamCut) * 4, 14, "var(--bone)", "var(--rubric)", true);
      svg += T(X(streamCut) + 6, 141, "severed", { size: 10, fill: "var(--rubric)", weight: 600 });
    }
    // markers
    svg += Ln(X(ts), 30, X(ts), 154, "var(--ink)", { dash: true });
    svg += T(X(ts), 24, "SIGTERM", { size: 10, weight: 600, anchor: "middle" });
    svg += Ln(X(state.grace), 30, X(state.grace), 154, "var(--rubric)", { dash: true });
    svg += T(X(state.grace), 24, `grace ends ${state.grace} s`, { size: 10, fill: "var(--rubric)", weight: 600, anchor: "middle" });
    svg += Ln(X(0), 166, X(125), 166, "var(--ink)", { w: 1 });
    [0, 10, 30, 60, 80, 120].forEach((t) => (svg += T(X(t), 182, String(t), { size: 10, fill: "var(--slate)", anchor: "middle" })));
    svg += T(X(125) + 4, 182, "s", { size: 10, fill: "var(--slate)" });
    svg += `</svg>`;

    const parts = [];
    parts.push(stale502
      ? "SIGTERM arrives at the same moment the Endpoint removal starts propagating, so packets already routed by stale kube-proxy or Ingress rules hit a closed port: 502 and ECONNRESET."
      : "The 10 s preStop sleep keeps the app serving while the Endpoint removal propagates, so stale-routed packets still get answers.");
    if (!drain) parts.push(`Closing at once also severs the in-flight SSE stream at ${ts} s.`);
    else if (streamCut === null) parts.push(`After SIGTERM the app stops accepting, finishes the stream at ${STREAM_END} s, and exits 0 before the ${state.grace} s deadline.`);
    else parts.push(`The app drains, but the stream needs until ${STREAM_END} s and the grace period ends at ${state.grace} s: kubelet sends SIGKILL mid-stream.`);
    const good = !stale502 && streamCut === null;
    const cls = good ? "is-ok" : stale502 && streamCut !== null ? "is-bad" : "is-warn";

    const body = `
      <div class="svg-stage">${svg}</div>
      ${readouts([
        ["SIGTERM at", `${ts} s`],
        ["Stale-route requests", stale502 ? "502 / ECONNRESET" : "served", stale502 ? "is-bad" : "is-ok"],
        ["SSE stream", streamCut === null ? `completes at ${STREAM_END} s` : `severed at ${streamCut} s`, streamCut === null ? "is-ok" : "is-bad"],
        ["Pod exit", exitLabel, exitLabel.startsWith("SIGKILL") ? "is-bad" : ""],
      ])}
      <div class="plate-note ${cls}">${esc(parts.join(" "))}</div>`;

    root.innerHTML = frame(
      '<span class="lab-code">Plate 09.02B</span>',
      "Termination Race: preStop, SIGTERM, and the Grace Period",
      group("grace", [[30, "grace 30 s"], [120, "grace 120 s"]], state.grace),
      `${toggle("prestop", state.prestop, "preStop: sleep 10")}
       <span class="lab-toggle">On SIGTERM:</span>${group("mode", [["close", "close at once"], ["drain", "drain in-flight"]], state.mode)}`,
      body
    );

    onClick(root, "grace", (v) => { state.grace = Number(v); render(); });
    onClick(root, "mode", (v) => { state.mode = v; render(); });
    onToggle(root, "prestop", (on) => { state.prestop = on; render(); });
  }

  render();
});

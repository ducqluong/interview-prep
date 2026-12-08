import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 03, Module 04 plates */

function predictBar(prompt, options, picked, correct, why) {
  const ok = picked === correct;
  return `
    <div class="predict-bar">
      <div class="predict-row">
        <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
        <div class="detent-group">
          ${options
            .map(
              (o) =>
                `<button type="button" data-pred="${o.id}" class="${
                  picked === o.id ? (o.id === correct ? "is-active" : "is-rubric") : ""
                }">${o.label}</button>`
            )
            .join("")}
        </div>
      </div>
      ${
        picked
          ? `<div class="predict-verdict ${ok ? "is-ok" : "is-bad"}"><strong>${ok ? "Correct — " : "Not quite — "}</strong>${why}</div>`
          : ""
      }
    </div>`;
}

function bindPredict(root, state, render, after) {
  root.querySelectorAll("[data-pred]").forEach((b) =>
    b.addEventListener("click", () => {
      state.predicted = b.dataset.pred;
      if (after) after();
      render();
    })
  );
}

// Nearest-rank percentile on an ascending array
function nearestRank(sorted, p) {
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.max(0, rank - 1)];
}

/* =========================================================================
   Plate 03.09A — One slow request: mean, percentiles, and fan-out
   ========================================================================= */
const TAIL_SAMPLES = Array.from({ length: 100 }, (_, i) => (i < 99 ? 10 : 2000));
const P99_METHODS = [
  { id: "nearest", label: "nearest-rank", index: 98, value: 10, how: "rank ⌈0.99 × 100⌉ = 99 → 99th value" },
  { id: "interp", label: "interpolated", index: 98.01, value: 29.9, how: "position 0.99 × 99 = 98.01 → 10 + 0.01 × 1,990" },
  { id: "floor", label: "0-based floor index", index: 99, value: 2000, how: "index ⌊0.99 × 100⌋ = 99 → 100th value" },
];
const FANOUTS = [1, 10, 50, 100];

registerWidget("arch-04-01-tail", (root) => {
  const state = { method: "nearest", N: 100, predicted: null };

  // y: log10(ms) from 0 (1 ms) to 4 (10,000 ms) over 140 px, base at 170
  const py = (ms) => 170 - (Math.log10(ms) / 4) * 140;
  const px = (i) => 60 + i * 5;

  function render() {
    const m = P99_METHODS.find((x) => x.id === state.method);
    const mean = TAIL_SAMPLES.reduce((a, b) => a + b, 0) / TAIL_SAMPLES.length;
    const pAny = 1 - Math.pow(0.99, state.N);

    const bars = TAIL_SAMPLES.map(
      (ms, i) => `<rect x="${px(i)}" y="${py(ms)}" width="4" height="${170 - py(ms)}" fill="${ms > 10 ? "var(--rubric)" : "var(--ink-2)"}"/>`
    ).join("");
    const yTicks = [1, 10, 100, 1000, 10000]
      .map(
        (v) => `<line x1="56" y1="${py(v)}" x2="562" y2="${py(v)}" stroke="var(--rule)" stroke-width="0.6"/>
        <text x="50" y="${py(v) + 3}" text-anchor="end" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${v >= 1000 ? v / 1000 + "k" : v}</text>`
      )
      .join("");
    const markX = px(m.index) + 2;

    const svg = `
      <svg viewBox="0 0 680 200" role="img" aria-label="100 request latencies sorted, with mean and p99 markers">
        ${yTicks}
        ${bars}
        <line x1="56" y1="${py(mean)}" x2="562" y2="${py(mean)}" stroke="var(--warn)" stroke-width="1.4" stroke-dasharray="5 3"/>
        <text x="570" y="${py(mean) + 4}" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--warn)">mean 29.9</text>
        <line x1="${markX}" y1="22" x2="${markX}" y2="176" stroke="var(--rubric)" stroke-width="1.4"/>
        <text x="${markX - 6}" y="20" text-anchor="end" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">p99 reads here</text>
        <text x="570" y="${py(m.value) + 4 + (m.value === 10 ? 0 : -14)}" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">p99 ${m.value}</text>
        <text x="60" y="192" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">requests sorted by latency (ms, log scale)</text>
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.09A</span>
            <h4 class="lab-title">99 × 10 ms + 1 × 2,000 ms</h4>
          </div>
          <div class="detent-group">
            ${P99_METHODS.map(
              (x) => `<button type="button" data-p99="${x.id}" class="${state.method === x.id ? "is-active" : ""}">p99: ${x.label}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${FANOUTS.map(
              (n) => `<button type="button" data-fan="${n}" class="${state.N === n ? "is-active" : ""}">fan-out ${n}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>P(at least 1 of ${state.N} calls slow) = 1 − 0.99^${state.N}</span>
            <span class="formula-result">${(pAny * 100).toFixed(1)}%</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Mean</div><div class="readout-v is-warn">29.9 ms</div></div>
            <div class="readout-cell"><div class="readout-k">p50</div><div class="readout-v">${nearestRank(TAIL_SAMPLES, 50)} ms</div></div>
            <div class="readout-cell"><div class="readout-k">p99 (${esc(m.label)})</div><div class="readout-v">${m.value.toLocaleString("en-US")} ms</div></div>
            <div class="readout-cell"><div class="readout-k">Max</div><div class="readout-v is-bad">2,000 ms</div></div>
          </div>
          <div class="plate-note ${pAny >= 0.5 ? "is-bad" : ""}">The mean matches no real request. With 100 samples, p99 falls on the boundary between the 99th and 100th value, so the method alone picks 10 ms or 2 s (${esc(
            m.how
          )}). Report max or p99.9 alongside it. ${
            state.N > 1
              ? `A page that waits for the slowest of ${state.N} calls sees the 1% tail ${(pAny * 100).toFixed(1)}% of the time.`
              : "With one call, the 1% tail stays 1%."
          }</div>
        </div>
        ${predictBar(
          "A page fans out to 100 such backends in parallel and waits for all. How often does at least one hit the 1% tail?",
          [
            { id: "1", label: "≈ 1%" },
            { id: "63", label: "≈ 63%" },
            { id: "100", label: "100%" },
          ],
          state.predicted,
          "63",
          "All 100 must be fast: 0.99<sup>100</sup> ≈ 0.366, so 63.4% of page loads hit the tail. A 1% backend tail becomes the user's median."
        )}
      </div>`;

    root.querySelectorAll("[data-p99]").forEach((b) =>
      b.addEventListener("click", () => {
        state.method = b.dataset.p99;
        render();
      })
    );
    root.querySelectorAll("[data-fan]").forEach((b) =>
      b.addEventListener("click", () => {
        state.N = Number(b.dataset.fan);
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.N = 100;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.09B — Coordinated omission: closed-loop vs. open-loop
   ========================================================================= */
function coSamples(mode) {
  // Each sample: intended send time t (s) and latency (ms)
  const s = [];
  for (let k = 0; k < 100; k++) s.push({ t: k / 100, ms: 1 });
  if (mode === "closed") {
    s.push({ t: 1.0, ms: 1000 });
  } else {
    for (let k = 0; k < 100; k++) s.push({ t: 1 + k / 100, ms: 1000 - k * 10 });
  }
  return s;
}

registerWidget("arch-04-01-coordomission", (root) => {
  const state = { mode: "closed", ghosts: false, predicted: null };

  const px = (t) => 60 + t * 300;
  const py = (ms) => 170 - (ms / 1000) * 130;

  function render() {
    const samples = coSamples(state.mode);
    const sorted = samples.map((x) => x.ms).sort((a, b) => a - b);
    const p50 = nearestRank(sorted, 50);
    const p99 = nearestRank(sorted, 99);
    const max = sorted[sorted.length - 1];
    const closed = state.mode === "closed";

    const dots = samples
      .map(
        (x) => `<rect x="${px(x.t) - 1.5}" y="${py(x.ms) - 1.5}" width="3" height="3" fill="${x.ms > 1 ? "var(--rubric)" : "var(--ink)"}"/>`
      )
      .join("");
    const ghosts =
      closed && state.ghosts
        ? coSamples("open")
            .filter((x) => x.t > 1.0)
            .map(
              (x) => `<rect x="${px(x.t) - 1.5}" y="${py(x.ms) - 1.5}" width="3" height="3" fill="none" stroke="var(--slate)" stroke-width="0.7"/>`
            )
            .join("")
        : "";
    const xTicks = [0, 0.5, 1, 1.5, 2]
      .map(
        (t) => `<line x1="${px(t)}" y1="170" x2="${px(t)}" y2="175" stroke="var(--rule-strong)" stroke-width="1"/>
        <text x="${px(t)}" y="187" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${t.toFixed(1)} s</text>`
      )
      .join("");
    const yTicks = [0, 500, 1000]
      .map(
        (v) => `<line x1="56" y1="${py(v)}" x2="660" y2="${py(v)}" stroke="var(--rule)" stroke-width="0.6"/>
        <text x="50" y="${py(v) + 3}" text-anchor="end" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${v}</text>`
      )
      .join("");

    const svg = `
      <svg viewBox="0 0 680 200" role="img" aria-label="Recorded latency by intended send time across a 1-second server freeze">
        <rect x="${px(1)}" y="30" width="300" height="140" fill="var(--warn-soft)"/>
        <text x="${px(1.5)}" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--warn)">server frozen 1.0–2.0 s</text>
        ${yTicks}
        ${xTicks}
        ${ghosts}
        ${dots}
        <text x="16" y="24" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">ms</text>
        <text x="${px(1.5)}" y="198" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">intended send time</text>
      </svg>`;

    const note = closed
      ? `The generator waits for each response before sending the next, so it froze with the server: it recorded 1 slow sample and never sent the other 99 requests users would have sent.${
          state.ghosts ? " The hollow squares are those omitted requests and the waits they would have seen." : ""
        } Fine for finding maximum throughput, wrong for tail latency.`
      : "Requests leave on a fixed 10 ms schedule whether or not the server answers, and each latency counts from its intended send time. The queue that built up during the freeze shows up as 100 samples from 1,000 ms down to 10 ms.";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.09B</span>
            <h4 class="lab-title">Coordinated Omission at 100 req/s</h4>
          </div>
          <div class="detent-group">
            <button type="button" data-com="closed" class="${closed ? "is-active" : ""}">closed-loop</button>
            <button type="button" data-com="open" class="${!closed ? "is-active" : ""}">open-loop (wrk2, k6)</button>
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-cog ${state.ghosts ? "checked" : ""} ${closed ? "" : "disabled"}>show omitted requests</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Samples recorded</div><div class="readout-v ${closed ? "is-bad" : "is-ok"}">${samples.length} of 200</div></div>
            <div class="readout-cell"><div class="readout-k">p50</div><div class="readout-v">${p50} ms</div></div>
            <div class="readout-cell"><div class="readout-k">p99 (nearest-rank)</div><div class="readout-v ${closed ? "is-bad" : ""}">${p99} ms</div></div>
            <div class="readout-cell"><div class="readout-k">Max</div><div class="readout-v">${max} ms</div></div>
          </div>
          <div class="plate-note ${closed ? "is-bad" : "is-ok"}">${note}</div>
        </div>
        ${predictBar(
          "A closed-loop tool drives 100 req/s for 2 s; the server freezes for the second half. What p99 does it report?",
          [
            { id: "1", label: "≈ 1 ms" },
            { id: "500", label: "≈ 500 ms" },
            { id: "990", label: "≈ 990 ms" },
          ],
          state.predicted,
          "1",
          "It records 100 fast samples and 1 slow one; the 99 requests that would have queued were never sent. 1 slow sample in 101 is under 1%, so p99 stays at 1 ms."
        )}
      </div>`;

    root.querySelectorAll("[data-com]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.com;
        render();
      })
    );
    root.querySelector("[data-cog]")?.addEventListener("change", (e) => {
      state.ghosts = e.target.checked;
      render();
    });
    bindPredict(root, state, render, () => {
      state.mode = "closed";
    });
  }

  render();
});

/* =========================================================================
   Plate 03.10A — Reading a flame graph: width, plateaus, towers
   ========================================================================= */
const FRAMES = [
  { id: "main", from: 0, to: 100, depth: 0, parent: null },
  { id: "handle_request", from: 0, to: 85, depth: 1, parent: "main" },
  { id: "other", from: 85, to: 100, depth: 1, parent: "main" },
  { id: "cache_lookup", from: 0, to: 30, depth: 2, parent: "handle_request" },
  { id: "parse_json", from: 30, to: 80, depth: 2, parent: "handle_request" },
  { id: "hash_key", from: 0, to: 25, depth: 3, parent: "cache_lookup" },
];

function frameSelf(f) {
  const kids = FRAMES.filter((k) => k.parent === f.id).reduce((a, k) => a + (k.to - k.from), 0);
  return f.to - f.from - kids;
}

registerWidget("arch-04-02-flamegraph", (root) => {
  const state = { sel: "parse_json", offcpu: false, predicted: null };

  function render() {
    const f = FRAMES.find((x) => x.id === state.sel);
    const total = f.to - f.from;
    const self = frameSelf(f);
    const plateau = self >= total * 0.5;
    const X = (pct) => 40 + pct * 6;
    const Y = (d) => 150 - d * 32;

    const boxes = FRAMES.map((fr) => {
      const sel = fr.id === state.sel;
      const w = (fr.to - fr.from) * 6;
      return `<rect x="${X(fr.from)}" y="${Y(fr.depth)}" width="${w - 1}" height="30" fill="${sel ? "var(--rubric-soft)" : "var(--warn-soft)"}" stroke="${sel ? "var(--rubric)" : "var(--warn)"}" stroke-width="${sel ? 1.8 : 0.8}"/>
        <text x="${X(fr.from) + 6}" y="${Y(fr.depth) + 19}" font-family="var(--font-mono)" font-size="10.5" font-weight="${sel ? 600 : 400}" fill="var(--ink)">${fr.id} ${fr.to - fr.from}%</text>`;
    }).join("");

    const offH = state.offcpu ? 56 : 0;
    const offPanel = state.offcpu
      ? `<text x="40" y="206" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">one request: 100 ms wall clock</text>
         <rect x="40" y="214" width="30" height="24" fill="var(--warn-soft)" stroke="var(--warn)" stroke-width="1"/>
         <rect x="70" y="214" width="570" height="24" fill="var(--bone)" stroke="var(--slate)" stroke-width="1" stroke-dasharray="4 3"/>
         <text x="44" y="230" font-family="var(--font-mono)" font-size="9" fill="var(--ink)">5</text>
         <text x="355" y="230" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">95 ms off-CPU: locks, fsync, sockets</text>`
      : "";

    const svg = `
      <svg viewBox="0 30 680 ${172 + offH}" role="img" aria-label="Flame graph of sampled stacks">
        ${boxes}
        <line x1="40" y1="184" x2="640" y2="184" stroke="var(--rule-strong)" stroke-width="1"/>
        <text x="40" y="196" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">x: share of samples, A→Z, not time</text>
        <text x="640" y="196" text-anchor="end" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">y: stack depth</text>
        ${offPanel}
      </svg>`;

    const kids = FRAMES.filter((k) => k.parent === f.id).map((k) => k.id);
    let note;
    let noteCls = "";
    if (f.id === "main") {
      note = "The root frame is in every sample, so it is always 100% wide. It does no work itself.";
    } else if (plateau) {
      note = `Flat top: ${self}% of all samples were executing <code>${f.id}</code> itself. A wide plateau is where to optimize first.`;
      noteCls = "is-ok";
    } else {
      note = `Tower: <code>${f.id}</code> is ${total}% wide, but only ${self}% is its own code; the rest is in ${kids
        .map((k) => `<code>${k}</code>`)
        .join(" and ")} above it. Optimizing it directly saves at most ${self}%.`;
      noteCls = "is-warn";
    }
    if (state.offcpu) {
      note += " This graph covers only on-CPU samples: 5 ms of a 100 ms request. The other 95 ms is invisible to <code>perf record</code>; use off-CPU profiling (<code>offcputime</code>) or tracing.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.10A</span>
            <h4 class="lab-title">Reading a Flame Graph</h4>
          </div>
          <label class="lab-toggle"><input type="checkbox" data-fgoff ${state.offcpu ? "checked" : ""}>show wall clock vs. CPU time</label>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${FRAMES.map(
              (x) => `<button type="button" data-fg="${x.id}" class="${state.sel === x.id ? "is-active" : ""}">${x.id}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Total (self + callees)</div><div class="readout-v">${total}%</div></div>
            <div class="readout-cell"><div class="readout-k">Self</div><div class="readout-v ${plateau && f.id !== "main" ? "is-ok" : ""}">${self}%</div></div>
            <div class="readout-cell"><div class="readout-k">Callees</div><div class="readout-v">${kids.length ? kids.join(", ") : "none"}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "Throughput is capped at 4,000 req/s with CPU at 100%. Which frame do you optimize first?",
          [
            { id: "handle_request", label: "handle_request (85%)" },
            { id: "parse_json", label: "parse_json (50%)" },
            { id: "hash_key", label: "hash_key (25%)" },
          ],
          state.predicted,
          "parse_json",
          "<code>parse_json</code> is the widest flat top: 50% of samples are in its own code. <code>handle_request</code> is wider but delegates all but 5% to its callees."
        )}
      </div>`;

    root.querySelectorAll("[data-fg]").forEach((b) =>
      b.addEventListener("click", () => {
        state.sel = b.dataset.fg;
        render();
      })
    );
    root.querySelector("[data-fgoff]")?.addEventListener("change", (e) => {
      state.offcpu = e.target.checked;
      render();
    });
    bindPredict(root, state, render, () => {
      state.sel = state.predicted;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.10B — USE on a disk: utilization averages hide saturation
   ========================================================================= */
const DISK_UTIL = [50, 50, 50, 50, 100, 100, 50, 50, 50, 50];
const DISK_QUEUE = [0, 0, 0, 0, 50, 50, 0, 0, 0, 0];

registerWidget("arch-04-02-use", (root) => {
  const state = { view: "avg", predicted: null };

  function render() {
    const avg = state.view === "avg";
    const uAvg = DISK_UTIL.reduce((a, b) => a + b, 0) / DISK_UTIL.length;
    const qAvg = DISK_QUEUE.reduce((a, b) => a + b, 0) / DISK_QUEUE.length;
    const colW = 54;
    const x0 = 100;
    const uY = (u) => 90 - (u / 100) * 64; // util chart 26..90
    const qY = (q) => 176 - (q / 50) * 56; // queue chart 120..176

    let bars;
    if (avg) {
      bars = `
        <rect x="${x0}" y="${uY(uAvg)}" width="${colW * 10 - 4}" height="${90 - uY(uAvg)}" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="1"/>
        <text x="${x0 + colW * 5}" y="${uY(uAvg) + 16}" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">${uAvg}% over 10 s</text>
        <rect x="${x0}" y="${qY(qAvg)}" width="${colW * 10 - 4}" height="${176 - qY(qAvg)}" fill="var(--warn-soft)" stroke="var(--warn)" stroke-width="1"/>
        <text x="${x0 + colW * 5}" y="${qY(qAvg) - 4}" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">avgqu-sz ${qAvg}</text>`;
    } else {
      bars = DISK_UTIL.map((u, i) => {
        const x = x0 + i * colW;
        const sat = u >= 100;
        const q = DISK_QUEUE[i];
        return `
          <rect x="${x}" y="${uY(u)}" width="${colW - 4}" height="${90 - uY(u)}" fill="${sat ? "var(--rubric-soft)" : "var(--ok-soft)"}" stroke="${sat ? "var(--rubric)" : "var(--ok)"}" stroke-width="1"/>
          <text x="${x + colW / 2 - 2}" y="${uY(u) + 14}" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--ink)">${u}%</text>
          ${q ? `<rect x="${x}" y="${qY(q)}" width="${colW - 4}" height="${176 - qY(q)}" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-width="1"/>
          <text x="${x + colW / 2 - 2}" y="${qY(q) + 14}" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--ink)">${q}</text>` : `<text x="${x + colW / 2 - 2}" y="172" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">0</text>`}
          <text x="${x + colW / 2 - 2}" y="192" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${i + 1}s</text>`;
      }).join("");
    }

    const svg = `
      <svg viewBox="0 0 680 200" role="img" aria-label="Disk utilization and queue depth per second">
        <text x="16" y="60" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">%util</text>
        <text x="16" y="75" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">utilization</text>
        <text x="16" y="146" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">avgqu-sz</text>
        <text x="16" y="161" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">saturation</text>
        <line x1="${x0}" y1="${uY(100)}" x2="${x0 + colW * 10}" y2="${uY(100)}" stroke="var(--rule-strong)" stroke-width="0.8" stroke-dasharray="3 3"/>
        <text x="${x0 + colW * 10 + 4}" y="${uY(100) + 3}" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">100%</text>
        <line x1="${x0}" y1="90" x2="${x0 + colW * 10}" y2="90" stroke="var(--rule-strong)" stroke-width="1"/>
        <line x1="${x0}" y1="176" x2="${x0 + colW * 10}" y2="176" stroke="var(--rule-strong)" stroke-width="1"/>
        ${bars}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.10B</span>
            <h4 class="lab-title">USE on a Disk: Averages Hide Saturation</h4>
          </div>
          <div class="detent-group">
            <button type="button" data-usev="avg" class="${avg ? "is-active" : ""}">iostat -xz 10</button>
            <button type="button" data-usev="1s" class="${!avg ? "is-active" : ""}">iostat -xz 1</button>
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">U · %util</div><div class="readout-v">${avg ? "60%" : "50% / 100% in bursts"}</div></div>
            <div class="readout-cell"><div class="readout-k">S · queue depth</div><div class="readout-v is-bad">${avg ? "10 average" : "50 during bursts"}</div></div>
            <div class="readout-cell"><div class="readout-k">E · dmesg I/O errors</div><div class="readout-v is-ok">0</div></div>
          </div>
          <div class="plate-note ${avg ? "is-warn" : "is-bad"}">${
            avg
              ? "8 s at 50% and 2 s at 100% average to 60%, which looks like headroom. The saturation column disagrees: requests were queuing."
              : "Two seconds of writeback ran the disk at 100% with 50 requests queued. Every I/O issued then waited behind the queue, which is where the p99 went."
          }</div>
        </div>
        ${predictBar(
          "<code>iostat</code> reports 60% <code>%util</code> averaged over 10 s. Is the disk saturated?",
          [
            { id: "no", label: "no, 40% headroom" },
            { id: "check", label: "can't tell: check queue depth" },
          ],
          state.predicted,
          "check",
          "Utilization is a time average and hides bursts. Saturation (<code>avgqu-sz</code>, <code>await</code>) shows the 2-second bursts at 100% with a 50-request queue."
        )}
      </div>`;

    root.querySelectorAll("[data-usev]").forEach((b) =>
      b.addEventListener("click", () => {
        state.view = b.dataset.usev;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.view = "1s";
    });
  }

  render();
});

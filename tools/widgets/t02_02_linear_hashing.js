import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 02 · Module 02 plates */
const FONT = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}"${o.a ? ` text-anchor="${o.a}"` : ""} ${FONT} font-size="${o.fs || 11}"${
    o.w ? ` font-weight="${o.w}"` : ""
  } fill="${o.c || "var(--ink)"}">${esc(s)}</text>`;
}

function rc(x, y, w, h, fill, stroke, extra = "") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1" ${extra}/>`;
}

function detent(key, options, current) {
  return `<div class="detent-group">${options
    .map(([v, l]) => `<button type="button" data-set="${key}:${v}" class="${String(current) === String(v) ? "is-active" : ""}">${esc(l)}</button>`)
    .join("")}</div>`;
}

function navGroup(step, last) {
  return `<div class="detent-group">
    <button type="button" data-set="nav:prev" ${step <= 0 ? "disabled" : ""}>Prev</button>
    <button type="button" data-set="nav:next" ${step >= last ? "disabled" : ""}>Next</button>
    <button type="button" data-set="nav:reset">Reset</button>
  </div>`;
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${v}</div></div>`)
    .join("")}</div>`;
}

function predictBar(picked, prompt, choices, answer, why) {
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map(([v, l]) => `<button type="button" data-set="pred:${v}" class="${picked === v ? (v === answer ? "is-active" : "is-rubric") : ""}">${esc(l)}</button>`)
        .join("")}</div>
    </div>
    ${
      picked
        ? `<div class="predict-verdict ${picked === answer ? "is-ok" : "is-bad"}"><strong>${picked === answer ? "Correct — " : "Not quite — "}</strong>${why}</div>`
        : ""
    }
  </div>`;
}

function bind(root, state, render, hooks = {}) {
  root.querySelectorAll("[data-set]").forEach((b) =>
    b.addEventListener("click", () => {
      const raw = b.dataset.set;
      const i = raw.indexOf(":");
      const k = raw.slice(0, i);
      const v = raw.slice(i + 1);
      const val = v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
      if (hooks[k]) hooks[k](val);
      else state[k] = val;
      render();
    })
  );
  root.querySelectorAll("[data-tog]").forEach((el) =>
    el.addEventListener("change", (e) => {
      const k = el.dataset.tog;
      if (hooks[k]) hooks[k](e.target.checked);
      else state[k] = e.target.checked;
      render();
    })
  );
}

function navHook(state, last) {
  return (v) => {
    if (v === "next") state.step = Math.min(last(), state.step + 1);
    else if (v === "prev") state.step = Math.max(0, state.step - 1);
    else state.step = 0;
  };
}

/* =========================================================================
   Plate 02.04A — Ring buffer with monotonic head/tail counters
   ========================================================================= */
const RING_OPS = [
  ["push", "a"],
  ["push", "b"],
  ["push", "c"],
  ["pop"],
  ["pop"],
  ["push", "d"],
  ["push", "e"],
  ["push", "f"],
  ["push", "g"],
];

function ringFrames(base) {
  let head = base;
  let tail = base;
  const slots = [null, null, null, null];
  const out = [{ head, tail, slots: [...slots], op: "init", touched: -1, code: "head = tail = " + base, rejected: false }];
  for (const [op, v] of RING_OPS) {
    const size = (tail - head) >>> 0;
    let touched = -1;
    let code;
    let rejected = false;
    if (op === "push") {
      if (size === 4) {
        rejected = true;
        code = `push ${v}: size = ${tail} − ${head} = 4 → full`;
      } else {
        touched = tail & 3;
        slots[touched] = v;
        code = `push ${v}: slot = ${tail} & 3 = ${touched}`;
        tail = (tail + 1) >>> 0;
      }
    } else {
      touched = head & 3;
      code = `pop → ${slots[touched]}: slot = ${head} & 3 = ${touched}`;
      slots[touched] = null;
      head = (head + 1) >>> 0;
    }
    out.push({ head, tail, slots: [...slots], op: op === "push" ? `push ${v}` : "pop", touched, code, rejected });
  }
  return out;
}

registerWidget("dsa-02-01-ring", (root) => {
  const state = { step: 0, wrap: false, pred: null };

  function render() {
    const frames = ringFrames(state.wrap ? 4294967294 : 0);
    const f = frames[state.step];
    const size = (f.tail - f.head) >>> 0;
    const hs = f.head & 3;
    const ts = f.tail & 3;

    const slots = f.slots
      .map((v, k) => {
        const x = 130 + k * 120;
        const hot = k === f.touched;
        const fill = hot ? "var(--rubric-soft)" : v ? "var(--bone-recessed)" : "var(--bone-elevated)";
        return `${tx(x + 52, 76, `slot ${k}`, { a: "middle", fs: 10, c: "var(--slate)" })}
          ${rc(x, 84, 104, 50, fill, hot ? "var(--rubric)" : "var(--ink)")}
          ${tx(x + 52, 116, v || "·", { a: "middle", fs: 18, w: 600, c: v ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");
    const hx = 130 + hs * 120 + 52;
    const tX = 130 + ts * 120 + 52;
    const arrows = `<path d="M${hx - 6} 46 L${hx + 6} 46 L${hx} 58 Z" fill="var(--ok)"/>
      ${tx(hx, 38, `head & 3 = ${hs}`, { a: "middle", fs: 10.5, w: 600, c: "var(--ok)" })}
      <path d="M${tX - 6} 172 L${tX + 6} 172 L${tX} 160 Z" fill="var(--rubric)"/>
      ${tx(tX, 190, `tail & 3 = ${ts}`, { a: "middle", fs: 10.5, w: 600, c: "var(--rubric)" })}`;

    const svg = `<svg viewBox="0 0 640 200" role="img" aria-label="Four-slot ring buffer with head and tail slots">
      ${tx(16, 114, "cap 4", { fs: 10.5, c: "var(--slate)" })}
      ${tx(16, 128, "mask 3", { fs: 10.5, c: "var(--slate)" })}
      ${slots}${arrows}
    </svg>`;

    let note;
    if (f.rejected) note = "<code>tail − head == 4 == capacity</code>, so the push is refused. <code>head &amp; 3</code> equals <code>tail &amp; 3</code> here, the same as when empty; only the counter difference tells full from empty.";
    else if (state.step === 0) note = state.wrap ? "Both counters start two below <code>2^32</code>. They will overflow and wrap to 0 within three pushes." : "Both counters start at 0. <code>head</code> counts pops and <code>tail</code> counts pushes; neither ever decreases.";
    else note = `${esc(f.op)} touched slot ${f.touched}. Live size is <code>tail − head = ${size}</code>${state.wrap && f.tail < f.head ? ", exact even though <code>tail</code> has wrapped below <code>head</code>" : ""}.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.04A</span>
            <h4 class="lab-title">Ring Buffer: Monotonic Counters and a Mask</h4>
          </div>
          ${navGroup(state.step, frames.length - 1)}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tog="wrap" ${state.wrap ? "checked" : ""}>uint32 counters start at 2^32 − 2</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Op ${state.step} / ${frames.length - 1}</span>
            <span>${esc(f.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["head (pops)", String(f.head)],
            ["tail (pushes)", String(f.tail)],
            ["size = tail − head", String(size), size === 4 ? "is-warn" : ""],
          ])}
          <div class="plate-note ${f.rejected ? "is-warn" : ""}">${note}</div>
        </div>
        ${predictBar(
          state.pred,
          "With <code>head = 2</code> and <code>tail = 4</code>, <code>push e</code> writes which slot?",
          [["4", "slot 4"], ["0", "slot 0"], ["2", "slot 2"]],
          "0",
          "<code>4 &amp; 3 = 0</code>. The counter keeps growing; the mask wraps it onto the 4 real slots."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => RING_OPS.length),
      wrap: (v) => {
        state.wrap = v;
      },
      pred: (v) => {
        state.pred = String(v);
        state.wrap = false;
        state.step = 7;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.04B — LRU cache: hash map + sentinel list, with TTL
   ========================================================================= */
const LRU_OPS = [
  { t: 0, op: "put", k: "a", v: 1, ttl: 10, code: 'put("a", 1, ttl=10)' },
  { t: 2, op: "put", k: "b", v: 2, ttl: null, code: 'put("b", 2, ttl=none)' },
  { t: 5, op: "get", k: "a", code: 'get("a")' },
  { t: 6, op: "put", k: "c", v: 3, ttl: null, code: 'put("c", 3, ttl=none)' },
  { t: 10, op: "get", k: "a", code: 'get("a")' },
];

function lruFrames(bugTtl, bugEvict) {
  const map = {};
  const nodes = {};
  let list = [];
  let nextId = 1;
  const frames = [];
  for (const o of LRU_OPS) {
    let result;
    let cls = "";
    let freed = null;
    if (o.op === "put") {
      const id = `n${nextId++}`;
      nodes[id] = { id, k: o.k, v: o.v, ttl: o.ttl, exp: o.ttl === null ? null : o.t + o.ttl, live: true };
      list.unshift(id);
      map[o.k] = id;
      result = "Inserted at MRU";
      if (list.length > 2) {
        const lru = list.pop();
        nodes[lru].live = false;
        freed = lru;
        if (!bugEvict) {
          delete map[nodes[lru].k];
          result = `Over capacity: evict LRU "${nodes[lru].k}", map.erase + unlink ${lru}`;
        } else {
          result = `Evicts ${lru} but map still holds "${nodes[lru].k}" → ${lru}`;
          cls = "is-bad";
        }
      }
    } else {
      const id = map[o.k];
      const n = nodes[id];
      if (n.exp !== null && o.t >= n.exp) {
        list = list.filter((x) => x !== id);
        delete map[o.k];
        n.live = false;
        freed = id;
        result = `t (${o.t}) >= exp (${n.exp}): expired, unlink ${id}, return nullopt`;
        cls = "is-ok";
      } else {
        list = [id, ...list.filter((x) => x !== id)];
        if (bugTtl && n.ttl !== null) {
          n.exp = o.t + n.ttl;
          result = `Hit (${n.v}); move to MRU; exp pushed to ${n.exp}`;
          cls = "is-bad";
        } else {
          result = `Hit (${n.v}); move to MRU${n.exp !== null ? `; exp stays ${n.exp}` : ""}`;
        }
        if (o.t === 10 && bugTtl) {
          result = `Hit (${n.v}) at t = 10: stale entry served past its TTL`;
          cls = "is-bad";
        }
      }
    }
    const snapNodes = {};
    Object.values(nodes).forEach((n) => (snapNodes[n.id] = { ...n }));
    frames.push({ op: o, map: { ...map }, list: [...list], nodes: snapNodes, freed, result, cls });
  }
  return frames;
}

registerWidget("dsa-02-01-lru", (root) => {
  const state = { step: 0, bugTtl: false, bugEvict: false, pred: null };

  function render() {
    const frames = lruFrames(state.bugTtl, state.bugEvict);
    const f = frames[state.step];
    const keys = Object.keys(f.map).sort();
    const nodeX = {};
    f.list.forEach((id, j) => (nodeX[id] = 116 + j * 156));
    const dangling = keys.map((k) => f.map[k]).filter((id) => !f.nodes[id].live);
    const tailX = 116 + f.list.length * 156;
    const ghosts = [...new Set([f.freed, ...dangling].filter(Boolean))];
    ghosts.forEach((id, j) => (nodeX[id] = tailX + 98 + j * 150));

    const nodeBox = (id) => {
      const n = f.nodes[id];
      const x = nodeX[id];
      const dead = !n.live;
      return `${rc(x, 118, 134, 46, dead ? "var(--bone-recessed)" : "var(--bone-elevated)", dead ? "var(--rubric)" : "var(--ink)", dead ? 'stroke-dasharray="4 3"' : "")}
        ${tx(x + 10, 138, `${n.k}:${n.v}${n.exp !== null ? ` exp=${n.exp}` : ""}`, { fs: 11.5, w: 600, c: dead ? "var(--slate)" : "var(--ink)" })}
        ${tx(x + 10, 156, `${id}${dead ? " · freed" : ""}`, { fs: 10, c: dead ? "var(--rubric)" : "var(--slate)" })}`;
    };

    const mapBoxes = keys
      .map((k, i) => {
        const x = 116 + i * 156;
        const id = f.map[k];
        const dead = !f.nodes[id].live;
        const tx2 = nodeX[id] + 67;
        return `${rc(x, 30, 96, 30, dead ? "var(--rubric-soft)" : "var(--bone-elevated)", dead ? "var(--rubric)" : "var(--ink-2)")}
          ${tx(x + 48, 50, `${k} → ${id}`, { a: "middle", fs: 11.5, w: 600, c: dead ? "var(--rubric)" : "var(--ink)" })}
          <path d="M${x + 48} 60 L${x + 48} 88 L${tx2} 88 L${tx2} 116" fill="none" stroke="${dead ? "var(--rubric)" : "var(--slate)"}" stroke-width="1.2" ${dead ? 'stroke-dasharray="4 3"' : ""} marker-end="url(#dsa-02-01-lru-arr)"/>`;
      })
      .join("");

    const chain = ["HEAD", ...f.list, "TAIL"];
    const links = chain
      .slice(0, -1)
      .map((a, j) => {
        const x1 = a === "HEAD" ? 92 : nodeX[a] + 134;
        const x2 = j + 1 === chain.length - 1 ? tailX : nodeX[chain[j + 1]];
        return `<line x1="${x1 + 2}" y1="141" x2="${x2 - 2}" y2="141" stroke="var(--ink-2)" stroke-width="1.2" marker-start="url(#dsa-02-01-lru-arr)" marker-end="url(#dsa-02-01-lru-arr)"/>`;
      })
      .join("");

    const svg = `<svg viewBox="0 0 680 196" role="img" aria-label="Hash map entries pointing into a sentinel doubly linked list">
      <defs>
        <marker id="dsa-02-01-lru-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
        </marker>
      </defs>
      ${tx(16, 50, "map", { fs: 10.5, w: 600, c: "var(--slate)" })}
      ${rc(16, 124, 76, 34, "var(--bone-recessed)", "var(--rule-strong)")}
      ${tx(54, 145, "HEAD", { a: "middle", fs: 10.5, c: "var(--slate)" })}
      ${rc(tailX, 124, 76, 34, "var(--bone-recessed)", "var(--rule-strong)")}
      ${tx(tailX + 38, 145, "TAIL", { a: "middle", fs: 10.5, c: "var(--slate)" })}
      ${tx(16, 186, "MRU → LRU", { fs: 10, c: "var(--slate)" })}
      ${f.list.map(nodeBox).join("")}
      ${ghosts.map(nodeBox).join("")}
      ${links}${mapBoxes}
    </svg>`;

    const mapSize = keys.length;
    const bij = mapSize === f.list.length && keys.every((k) => f.list.includes(f.map[k]));

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.04B</span>
            <h4 class="lab-title">LRU Cache: Map + Sentinel List, Capacity 2</h4>
          </div>
          ${detent("step", LRU_OPS.map((o, i) => [i, `t = ${o.t}`]), state.step)}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            <label class="lab-toggle"><input type="checkbox" data-tog="bugTtl" ${state.bugTtl ? "checked" : ""}>Bug: get() refreshes TTL</label>
            <label class="lab-toggle"><input type="checkbox" data-tog="bugEvict" ${state.bugEvict ? "checked" : ""}>Bug: evict skips map.erase</label>
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">t = ${f.op.t}</span>
            <span>${esc(f.op.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["map.size / list.size", `${mapSize} / ${f.list.length}`, bij ? "" : "is-bad"],
            ["Bijection", bij ? "holds" : "broken", bij ? "is-ok" : "is-bad"],
            ["Result", esc(f.result), f.cls],
          ])}
          <div class="plate-note ${f.cls}">${
            !bij
              ? "The map still points at a freed node. A later <code>get</code> on that key reads freed memory: use-after-free."
              : f.cls === "is-bad"
              ? "Reads must never extend a TTL. Pushing <code>exp</code> forward on <code>get</code> keeps a stale value alive for as long as it is read."
              : "Every map entry points at exactly one live list node, and the list holds no node the map cannot reach."
          }</div>
        </div>
        ${predictBar(
          state.pred,
          'At <code>t = 6</code>, <code>put("c")</code> overflows capacity 2. Which key is evicted?',
          [["a", '"a"'], ["b", '"b"']],
          "b",
          '<code>get("a")</code> at <code>t = 5</code> moved <code>a</code> to the MRU end, so <code>b</code> sits at the LRU tail.'
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.bugTtl = false;
        state.bugEvict = false;
        state.step = 3;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.05A — Identity hash + power-of-two mask vs. Fibonacci mixing
   ========================================================================= */
const FIB = 0x9e3779b97f4a7c15n;
const MASK64 = (1n << 64n) - 1n;

function hashRow(k, mix) {
  const kb = BigInt(k);
  const h = mix ? (kb * FIB) & MASK64 : kb;
  const slot = mix ? Number(h >> 54n) : Number(h & 1023n);
  return { k, h: "0x" + h.toString(16).padStart(16, "0"), slot };
}

registerWidget("dsa-02-02-mask", (root) => {
  const state = { keys: "k1024", hash: "id", pred: null };

  function render() {
    const mix = state.hash === "fib";
    const keys = Array.from({ length: 8 }, (_, i) => (state.keys === "k1024" ? 1024 * (i + 1) : i + 1));
    const rows = keys.map((k) => hashRow(k, mix));
    const counts = {};
    rows.forEach((r) => (counts[r.slot] = (counts[r.slot] || 0) + 1));
    const distinct = Object.keys(counts).length;
    const maxc = Math.max(...Object.values(counts));

    const table = rows
      .map((r, i) => {
        const y = 42 + i * 19;
        const clash = counts[r.slot] > 1;
        return `${tx(20, y, String(r.k), { fs: 11 })}
          ${tx(90, y, r.h, { fs: 11, c: "var(--ink-2)" })}
          ${tx(300, y, String(r.slot), { fs: 11, w: 600, c: clash ? "var(--rubric)" : "var(--ok)" })}`;
      })
      .join("");

    const SX = 360;
    const SW = 280;
    const strip = Object.entries(counts)
      .map(([s, c]) => {
        const x = SX + (Number(s) / 1024) * SW;
        const h = c * 16;
        return `<rect x="${x.toFixed(1)}" y="${170 - h}" width="3" height="${h}" fill="${c > 1 ? "var(--rubric)" : "var(--ok)"}" stroke="none"/>`;
      })
      .join("");

    const svg = `<svg viewBox="0 0 660 200" role="img" aria-label="Keys, hashes, and slots in a 1024-slot table">
      ${tx(20, 20, "key", { fs: 10, w: 600, c: "var(--slate)" })}
      ${tx(90, 20, mix ? "h = k × 0x9E37…7C15" : "h = k (identity)", { fs: 10, w: 600, c: "var(--slate)" })}
      ${tx(300, 20, "slot", { fs: 10, w: 600, c: "var(--slate)" })}
      ${table}
      ${tx(SX, 20, "slots 0..1023 (bar height = keys)", { fs: 10, w: 600, c: "var(--slate)" })}
      <line x1="${SX}" y1="170" x2="${SX + SW}" y2="170" stroke="var(--rule-strong)"/>
      ${tx(SX, 186, "0", { fs: 9.5, c: "var(--slate)" })}
      ${tx(SX + SW, 186, "1023", { a: "end", fs: 9.5, c: "var(--slate)" })}
      ${strip}
    </svg>`;

    const bad = maxc > 1;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.05A</span>
            <h4 class="lab-title">Identity Hash Meets a Power-of-Two Mask</h4>
          </div>
          ${detent("hash", [["id", "identity"], ["fib", "Fibonacci mix"]], state.hash)}
        </div>
        <div class="lab-subbar">${detent("keys", [["seq", "keys 1..8"], ["k1024", "keys 1024·i"]], state.keys)}</div>
        <div class="lab-body">
          <div class="formula-banner"><span>${mix ? "slot = (k × 0x9E3779B97F4A7C15) &gt;&gt; 54" : "slot = h &amp; (1024 − 1)"}</span><span class="formula-result">${distinct} distinct slot${distinct === 1 ? "" : "s"}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Distinct slots", `${distinct} / 8`, bad ? "is-bad" : "is-ok"],
            ["Most keys in one slot", String(maxc), bad ? "is-bad" : "is-ok"],
          ])}
          <div class="plate-note ${bad ? "is-bad" : "is-ok"}">${
            bad
              ? "Every key is a multiple of 1024, so its low 10 bits are zero, and the mask keeps only those bits. All 8 keys pile into one probe chain."
              : mix
              ? "Multiplying spreads every input bit into the high bits, and the top 10 bits pick the slot. The low zero bits no longer decide anything."
              : "Sequential keys differ in their low bits, so the identity hash happens to spread them. The trap needs a pattern in the low bits."
          }</div>
        </div>
        ${predictBar(
          state.pred,
          "Identity hash, keys <code>1024, 2048, …, 8192</code>, slot <code>= h &amp; 1023</code>. How many distinct slots?",
          [["1", "1"], ["8", "8"], ["1024", "1,024"]],
          "1",
          "<code>1024·i &amp; 1023 = 0</code> for every <code>i</code>: the mask keeps only the low 10 bits, and they are all zero."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.keys = "k1024";
        state.hash = "id";
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.05B — Linear probing with tombstones (erase-as-Empty bug)
   ========================================================================= */
const TOMB = "☠";
const LP_HOME = { A: 3, B: 3, C: 4, D: 3 };
const LP_OPS = [
  ["insert", "A"],
  ["insert", "B"],
  ["insert", "C"],
  ["erase", "B"],
  ["find", "C"],
  ["insert", "D"],
];

function lpFrames(bug) {
  const slots = Array(8).fill(null);
  const frames = [];
  for (const [op, k] of LP_OPS) {
    const home = LP_HOME[k];
    const probes = [];
    let result = "";
    let cls = "";
    let firstTomb = -1;
    for (let i = 0; i < 8; ++i) {
      const s = (home + i) & 7;
      const v = slots[s];
      probes.push(s);
      if (v === null) {
        if (op === "insert") {
          const at = firstTomb >= 0 ? firstTomb : s;
          slots[at] = k;
          result = firstTomb >= 0 ? `slot ${s} empty: ${k} absent, reuse tombstone ${at}` : `placed at slot ${at}`;
        } else if (op === "find") {
          result = `slot ${s} empty: report ${k} missing`;
          cls = bug ? "is-bad" : "";
        } else result = `${k} not found`;
        break;
      }
      if (v === TOMB) {
        if (op === "insert" && firstTomb < 0) firstTomb = s;
        continue;
      }
      if (v === k) {
        if (op === "erase") {
          slots[s] = bug ? null : TOMB;
          result = bug ? `slot ${s} set to Empty` : `slot ${s} becomes a tombstone`;
          cls = bug ? "is-warn" : "";
        } else if (op === "find") {
          result = `found ${k} at slot ${s}`;
          cls = "is-ok";
        } else result = `${k} already present`;
        break;
      }
    }
    frames.push({ op, k, home, probes, slots: [...slots], result, cls });
  }
  return frames;
}

registerWidget("dsa-02-02-tombstone", (root) => {
  const state = { step: 0, bug: false, pred: null };

  function render() {
    const frames = lpFrames(state.bug);
    const f = frames[state.step];
    const live = f.slots.filter((v) => v !== null && v !== TOMB).length;
    const tombs = f.slots.filter((v) => v === TOMB).length;

    const cells = f.slots
      .map((v, s) => {
        const x = 20 + s * 78;
        const order = f.probes.indexOf(s);
        const probed = order >= 0;
        const fill = v === TOMB ? "var(--warn-soft)" : probed ? "var(--rubric-soft)" : v ? "var(--bone-recessed)" : "var(--bone-elevated)";
        const stroke = probed ? "var(--rubric)" : v === TOMB ? "var(--warn)" : "var(--ink-2)";
        return `${tx(x + 35, 40, String(s), { a: "middle", fs: 10.5, c: s === f.home ? "var(--rubric)" : "var(--slate)", w: s === f.home ? 600 : 400 })}
          ${rc(x, 48, 70, 50, fill, stroke, probed ? 'stroke-width="1.8"' : "")}
          ${tx(x + 35, 80, v === null ? "·" : v, { a: "middle", fs: 18, w: 600, c: v === TOMB ? "var(--warn)" : v ? "var(--ink)" : "var(--slate)" })}
          ${probed ? tx(x + 35, 118, `#${order + 1}`, { a: "middle", fs: 10.5, w: 600, c: "var(--rubric)" }) : ""}`;
      })
      .join("");

    const svg = `<svg viewBox="0 0 660 132" role="img" aria-label="Eight-slot linear-probing table with probe order">
      ${cells}
    </svg>`;

    const alpha = (live + tombs) / 8;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.05B</span>
            <h4 class="lab-title">Linear Probing: Why Erase Leaves a Tombstone</h4>
          </div>
          ${detent("step", LP_OPS.map(([op, k], i) => [i, `${op}(${k})`]), state.step)}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tog="bug" ${state.bug ? "checked" : ""}>Bug: erase writes Empty</label>
          <span class="lab-toggle">home(A) = home(B) = home(D) = 3, home(C) = 4</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">${esc(f.op)}(${esc(f.k)})</span>
            <span>probe ${esc(f.probes.join(" → "))}: ${esc(f.result)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["live", String(live)],
            ["tombstones", String(tombs)],
            ["Load (live + tomb) / 8", alpha.toFixed(3)],
          ])}
          <div class="plate-note ${f.cls}">${
            f.cls === "is-bad"
              ? "C still sits in slot 5, but the probe met Empty at slot 4 and stopped. Empty means no key was ever pushed past this slot, which erase just made false."
              : f.op === "erase" && state.bug
              ? "Slot 4 now reads Empty, which tells every later probe that no key was ever pushed past it. C at slot 5 just became unreachable."
              : f.op === "erase" && !state.bug
              ? "The tombstone says a key used to sit here, so probes for C keep walking. It still counts toward α."
              : f.op === "insert" && f.k === "D" && !state.bug
              ? "Insert remembered tombstone 4 but kept probing to Empty slot 6 to prove D was absent before reusing slot 4."
              : f.op === "find" && !state.bug
              ? "The probe walks past the tombstone at slot 4 and finds C at slot 5."
              : "Linear probing walks forward from the home slot until it finds the key or an Empty slot."
          }</div>
        </div>
        ${predictBar(
          state.pred,
          "If <code>erase(B)</code> writes Empty into slot 4, what does <code>find(C)</code> return?",
          [["found", "C at slot 5"], ["missing", "C missing"], ["loop", "loops forever"]],
          "missing",
          "C's home is slot 4. The probe sees Empty there and stops, so it never reaches slot 5."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.bug = true;
        state.step = 4;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.05C — Knuth's expected probes vs. load factor
   ========================================================================= */
const ALPHAS = [0.5, 0.75, 0.875, 0.9, 0.95];
const r2 = (v) => String(Math.round(v * 100) / 100);
const hitProbes = (a) => 0.5 * (1 + 1 / (1 - a));
const missProbes = (a) => 0.5 * (1 + 1 / ((1 - a) * (1 - a)));

registerWidget("dsa-02-02-knuth", (root) => {
  const state = { alpha: 0.75, pred: null };

  function render() {
    const a = state.alpha;
    const BASE = 190;
    const H = 150;
    const py = (v) => BASE - (Math.log10(v) / Math.log10(300)) * H;
    const groups = ALPHAS.map((x, i) => {
      const gx = 80 + i * 112;
      const sel = x === a;
      const hv = hitProbes(x);
      const mv = missProbes(x);
      const bar = (bx, v, isMiss) =>
        `${rc(bx, py(v).toFixed(1), 34, (BASE - py(v)).toFixed(1), sel ? (isMiss ? "var(--rubric-soft)" : "var(--ok-soft)") : "var(--bone-recessed)", sel ? (isMiss ? "var(--rubric)" : "var(--ok)") : "var(--rule-strong)")}
         ${tx(bx + 17, py(v) - 5, r2(v), { a: "middle", fs: 10, w: sel ? 600 : 400, c: sel ? (isMiss ? "var(--rubric)" : "var(--ok)") : "var(--slate)" })}`;
      return `${bar(gx, hv, false)}${bar(gx + 38, mv, true)}
        ${tx(gx + 36, BASE + 16, `α = ${x}`, { a: "middle", fs: 10.5, w: sel ? 600 : 400, c: sel ? "var(--ink)" : "var(--slate)" })}`;
    }).join("");
    const yt = [1, 10, 100]
      .map((v) => `${tx(52, py(v) + 3, String(v), { a: "end", fs: 9.5, c: "var(--slate)" })}<line x1="58" y1="${py(v)}" x2="640" y2="${py(v)}" stroke="var(--rule)" stroke-dasharray="2 4"/>`)
      .join("");

    const svg = `<svg viewBox="0 0 660 216" role="img" aria-label="Expected probes for hits and misses at each load factor, log scale">
      ${yt}
      ${rc(420, 12, 10, 10, "var(--ok-soft)", "var(--ok)")}${tx(436, 21, "hit", { fs: 10, c: "var(--slate)" })}
      ${rc(480, 12, 10, 10, "var(--rubric-soft)", "var(--rubric)")}${tx(496, 21, "miss (log scale)", { fs: 10, c: "var(--slate)" })}
      ${groups}
    </svg>`;

    const inv = 1 / ((1 - a) * (1 - a));

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.05C</span>
            <h4 class="lab-title">Expected Probes vs. Load Factor</h4>
          </div>
          ${detent("alpha", ALPHAS.map((x) => [x, `α = ${x}`]), a)}
        </div>
        <div class="lab-body">
          <div class="formula-banner"><span>miss = ½(1 + 1/(1 − α)²) = ½(1 + ${inv.toFixed(0)})</span><span class="formula-result">${r2(missProbes(a))} probes</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Hit probes", r2(hitProbes(a))],
            ["Miss probes", r2(missProbes(a)), a >= 0.875 ? "is-bad" : a >= 0.75 ? "is-warn" : "is-ok"],
            ["Slots for 10^6 keys", `${(1 / a).toFixed(2)} M`],
          ])}
          <div class="plate-note ${a >= 0.875 ? "is-bad" : ""}">A miss must walk to the end of its cluster, and cluster length grows as <code>1/(1 − α)²</code>. ${
            a >= 0.875 ? "The memory saved over α = 0.75 is small next to the extra probes." : "Tables resize near α = 0.75 to stay off the steep part of the curve."
          }</div>
        </div>
        ${predictBar(
          state.pred,
          "Raising α from 0.75 to 0.9 takes expected miss probes from 8.5 to?",
          [["a", "~10.2"], ["b", "~17"], ["c", "50.5"]],
          "c",
          "<code>1 − α</code> shrinks from 0.25 to 0.1, and the miss cost goes as its inverse square: <code>½(1 + 100) = 50.5</code>."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.alpha = 0.9;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.06A — Robin Hood: insert swaps, early-exit miss, backward shift
   ========================================================================= */
const RH_START = () => {
  const s = Array(8).fill(null);
  s[3] = { k: "A", h: 3 };
  s[4] = { k: "B", h: 4 };
  s[5] = { k: "C", h: 5 };
  return s;
};
const psl = (slot, home) => (slot - home) & 7;
const cloneSlots = (s) => s.map((e) => (e ? { ...e } : null));

function rhInsert(slots, item, robin) {
  const frames = [];
  let carry = { ...item };
  for (let i = 0; i < 8; ++i) {
    const s = (item.h + i) & 7;
    const res = slots[s];
    const pc = psl(s, carry.h);
    if (!res) {
      slots[s] = carry;
      frames.push({ slots: cloneSlots(slots), carry: null, cur: s, note: `Slot ${s} is empty: place ${carry.k} with PSL ${pc}.` });
      break;
    }
    const pr = psl(s, res.h);
    if (robin && pc > pr) {
      slots[s] = carry;
      frames.push({ slots: cloneSlots(slots), carry: { ...res }, cur: s, cls: "is-warn", note: `Slot ${s}: ${carry.k} PSL ${pc} > ${res.k} PSL ${pr}. Swap: ${carry.k} stays here, ${res.k} is carried onward.` });
      carry = { ...res };
    } else {
      frames.push({ slots: cloneSlots(slots), carry: { ...carry }, cur: s, note: robin ? `Slot ${s}: ${carry.k} PSL ${pc} is not greater than ${res.k} PSL ${pr}, so advance.` : `Slot ${s} holds ${res.k}: plain probing always advances.` });
    }
  }
  return frames;
}

function rhFrames(mode, plain) {
  const robin = !plain;
  const slots = RH_START();
  const first = { slots: cloneSlots(slots), carry: null, cur: -1, note: "Slots 3..5 hold A, B, C, each at its home slot (PSL 0)." };
  if (mode === "insert") {
    first.carry = { k: "D", h: 3 };
    first.note = "Insert D, whose home is slot 3, into a table where A, B, C all sit at PSL 0.";
    return [first, ...rhInsert(slots, { k: "D", h: 3 }, robin)];
  }
  rhInsert(slots, { k: "D", h: 3 }, robin);
  const base = { slots: cloneSlots(slots), carry: null, cur: -1 };
  if (mode === "miss") {
    const frames = [{ ...base, carry: { k: "X", h: 3 }, note: "find(X): X's home is slot 3, and X is not in the table." }];
    for (let d = 0; d < 8; ++d) {
      const s = (3 + d) & 7;
      const res = slots[s];
      if (!res) {
        frames.push({ ...base, cur: s, cls: "is-warn", note: `Probe ${d + 1}: slot ${s} is empty, so X is absent.` });
        break;
      }
      const pr = psl(s, res.h);
      if (robin && pr < d) {
        frames.push({ ...base, cur: s, cls: "is-ok", note: `Probe ${d + 1}: ${res.k} has PSL ${pr} < search distance ${d}. Had X been inserted, it would have taken this slot, so stop: absent.` });
        break;
      }
      frames.push({ ...base, cur: s, note: `Probe ${d + 1}: slot ${s} holds ${res.k} (PSL ${pr}), not X. Search distance ${d}; keep going.` });
    }
    return frames;
  }
  // delete A
  const frames = [{ ...base, note: "Delete A from slot 3." }];
  if (!robin) {
    slots[3] = { k: "☠", h: 3, tomb: true };
    frames.push({ slots: cloneSlots(slots), carry: null, cur: 3, cls: "is-warn", note: "Plain probing marks slot 3 as a tombstone. Every later probe through slot 3 must step over it." });
    return frames;
  }
  slots[3] = null;
  frames.push({ slots: cloneSlots(slots), carry: null, cur: 3, note: "Remove A. Slot 3 is a hole; now walk forward and shift entries back." });
  let hole = 3;
  for (let s = 4; s < 8; ++s) {
    const e = slots[s];
    if (!e || psl(s, e.h) === 0) {
      frames.push({ slots: cloneSlots(slots), carry: null, cur: s, cls: "is-ok", note: `Slot ${s} is ${e ? `${e.k} at its home (PSL 0)` : "empty"}: stop. No tombstone was written.` });
      break;
    }
    slots[hole] = e;
    slots[s] = null;
    frames.push({ slots: cloneSlots(slots), carry: null, cur: hole, note: `${e.k} had PSL ${psl(s, e.h)} > 0: shift it back to slot ${hole}, PSL now ${psl(hole, e.h)}.` });
    hole = s;
  }
  return frames;
}

registerWidget("dsa-02-03-robinhood", (root) => {
  const state = { mode: "insert", plain: false, step: 0, pred: null };

  function render() {
    const frames = rhFrames(state.mode, state.plain);
    if (state.step > frames.length - 1) state.step = frames.length - 1;
    const f = frames[state.step];

    const cells = f.slots
      .map((e, s) => {
        const x = 20 + s * 78;
        const cur = s === f.cur;
        const p = e && !e.tomb ? psl(s, e.h) : null;
        const fill = cur ? "var(--rubric-soft)" : e && e.tomb ? "var(--warn-soft)" : e ? "var(--bone-recessed)" : "var(--bone-elevated)";
        return `${tx(x + 35, 72, String(s), { a: "middle", fs: 10.5, c: "var(--slate)" })}
          ${rc(x, 80, 70, 60, fill, cur ? "var(--rubric)" : "var(--ink-2)", cur ? 'stroke-width="1.8"' : "")}
          ${tx(x + 35, 108, e ? e.k : "·", { a: "middle", fs: 18, w: 600, c: e && e.tomb ? "var(--warn)" : e ? "var(--ink)" : "var(--slate)" })}
          ${e && !e.tomb ? tx(x + 35, 130, `h${e.h} PSL ${p}`, { a: "middle", fs: 10, c: p > 0 ? "var(--rubric)" : "var(--slate)" }) : ""}`;
      })
      .join("");
    const cx = 20 + f.cur * 78 + 35;
    const cursor = f.cur >= 0 ? `<path d="M${cx - 6} 152 L${cx + 6} 152 L${cx} 144 Z" fill="var(--rubric)"/>` : "";
    const carry = f.carry
      ? `${rc(20, 14, 236, 30, "var(--rubric-soft)", "var(--rubric)")}${tx(32, 34, `carrying ${f.carry.k} (home ${f.carry.h})`, { fs: 11.5, w: 600, c: "var(--rubric)" })}`
      : "";

    const svg = `<svg viewBox="0 0 660 162" role="img" aria-label="Eight-slot table showing each entry's home and probe sequence length">
      ${carry}${cells}${cursor}
    </svg>`;

    const maxPsl = Math.max(0, ...f.slots.filter((e) => e && !e.tomb).map((e) => psl(f.slots.indexOf(e), e.h)));

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.06A</span>
            <h4 class="lab-title">Robin Hood: Swap, Early Exit, Backward Shift</h4>
          </div>
          ${detent("mode", [["insert", "insert(D)"], ["miss", "find(X) miss"], ["delete", "erase(A)"]], state.mode)}
        </div>
        <div class="lab-subbar">
          ${navGroup(state.step, frames.length - 1)}
          <label class="lab-toggle"><input type="checkbox" data-tog="plain" ${state.plain ? "checked" : ""}>Plain linear probing</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${state.step} / ${frames.length - 1}</span>
            <span>PSL = (slot − home) &amp; mask</span>
          </div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Max PSL", String(maxPsl), maxPsl > 1 ? "is-warn" : "is-ok"],
            ["Policy", state.plain ? "plain linear probing" : "Robin Hood"],
          ])}
          <div class="plate-note ${f.cls || ""}">${esc(f.note)}</div>
        </div>
        ${predictBar(
          state.pred,
          "Inserting D: at slot 4, D has PSL 1 and resident B has PSL 0. What happens?",
          [["swap", "D takes slot 4, B moves on"], ["adv", "D advances to slot 5"], ["stop", "Insert fails"]],
          "swap",
          "B is richer (closer to home) than D, so Robin Hood gives the slot to D and carries B forward with PSL 1."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => frames.length - 1),
      mode: (v) => {
        state.mode = v;
        state.step = 0;
      },
      plain: (v) => {
        state.plain = v;
        state.step = 0;
      },
      pred: (v) => {
        state.pred = String(v);
        state.mode = "insert";
        state.plain = false;
        state.step = 2;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.06B — SwissTable: H1/H2 split and a 16-byte control group
   ========================================================================= */
const GROUP_21 = [
  [0x1a, "erin"], [0x80], [0x33, "gus"], [0x05, "hal"], [0x80], [0x5c, "alice"], [0xfe], [0x1a, "carol"],
  [0x71, "ivy"], [0x80], [0x2e, "jo"], [0x0c, "kim"], [0x80], [0x49, "lee"], [0x80], [0x66, "max"],
];
const GROUP_42 = [
  [0x12, "nia"], [0x4a, "oz"], [0x07, "pam"], [0xfe], [0x31, "quin"], [0x55, "rae"], [0x6b, "sal"], [0x0e, "ted"],
  [0x23, "uma"], [0x7c, "vic"], [0xfe], [0x40, "wes"], [0x19, "xan"], [0x68, "yul"], [0x2a, "zed"], [0x03, "amy"],
];
const SWISS_KEYS = {
  alice: { h: "f2a74da9735a0adc", group: GROUP_21 },
  carol: { h: "651327134f068a9a", group: GROUP_21 },
  dave: { h: "0c5c7fd351d22abf", group: GROUP_21 },
  frank: { h: "d23f080945979527", group: GROUP_42 },
};
const SWISS_STEPS = ["split hash", "load group", "SIMD compare", "compare keys", "empty check"];
const hex2 = (v) => "0x" + v.toString(16).padStart(2, "0");

registerWidget("dsa-02-03-swiss", (root) => {
  const state = { key: "alice", step: 0, pred: null };

  function render() {
    const kd = SWISS_KEYS[state.key];
    const h = BigInt("0x" + kd.h);
    const h2 = Number(h & 0x7fn);
    const h1 = h >> 7n;
    const g = Number(h1 % 64n);
    const st = state.step;
    const matches = kd.group.map(([c], i) => (c === h2 ? i : -1)).filter((i) => i >= 0);
    const mask = matches.reduce((m, i) => m | (1 << i), 0);
    const hitSlot = matches.find((i) => kd.group[i][1] === state.key);
    const hasEmpty = kd.group.some(([c]) => c === 0x80);

    const cells = kd.group
      .map(([c, name], i) => {
        const show = st >= 1;
        const matched = st >= 2 && matches.includes(i);
        const isHit = st >= 3 && i === hitSlot;
        const emptyMark = st >= 4 && hitSlot === undefined && c === 0x80;
        const cls = ["byte-cell", isHit || matched ? "is-selected" : "", emptyMark ? "is-end-marker" : "", !show ? "is-past-array" : ""].filter(Boolean).join(" ");
        const lbl = !show ? "" : c === 0x80 ? "empty" : c === 0xfe ? "del" : st >= 3 && matched ? (name === state.key ? "✓ key" : "≠ key") : esc(name);
        return `<div class="${cls}"><span class="byte-addr">${i}</span><span class="byte-hex">${show ? hex2(c).slice(2) : "··"}</span><span class="byte-lbl">${lbl}</span></div>`;
      })
      .join("");

    let result;
    let cls = "";
    let note;
    if (st === 0) note = `H2 is the low 7 bits of the hash and H1 is the other 57. H1 picks group ${g} of 64; H2 is the 1-byte tag stored per slot.`;
    else if (st === 1) note = `One 16-byte load brings all control bytes of group ${g} into a SIMD register. No key or value has been touched yet.`;
    else if (st === 2) note = matches.length ? `One byte-compare against ${hex2(h2)} sets ${matches.length} bit${matches.length > 1 ? "s" : ""} in the 16-bit mask. Only those slots are candidates.` : `No control byte equals ${hex2(h2)}: the mask is 0, so no slot needs a key comparison.`;
    else if (st === 3) {
      if (hitSlot !== undefined) {
        note = matches.length > 1 ? `Slot ${matches[0]} holds a different key with the same 7-bit tag (a 1-in-128 false match). Slot ${hitSlot} holds ${state.key}.` : `One full-key comparison at slot ${hitSlot} confirms ${state.key}.`;
        cls = "is-ok";
      } else note = "The mask was empty, so there are zero key comparisons in this group.";
    } else {
      if (hitSlot !== undefined) {
        note = `Already found at slot ${hitSlot}; the empty check never runs on a hit.`;
        cls = "is-ok";
      } else if (hasEmpty) {
        note = "A second SIMD compare against 0x80 finds Empty bytes. An insert would have stopped at one, so the key is definitely absent.";
        cls = "is-ok";
      } else {
        note = `Group ${g} has no Empty byte (only full and deleted), so the key could sit further on. Probe group ${(g + 1) % 64} next.`;
        cls = "is-warn";
      }
    }
    if (st >= 3 && hitSlot !== undefined) result = `hit at slot ${hitSlot}`;
    else if (st >= 4) result = hasEmpty ? "absent" : `next group ${(g + 1) % 64}`;
    else result = "—";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.06B</span>
            <h4 class="lab-title">SwissTable Lookup in One Control Group</h4>
          </div>
          ${detent("key", [["alice", "find(alice)"], ["carol", "find(carol)"], ["dave", "find(dave)"], ["frank", "find(frank)"]], state.key)}
        </div>
        <div class="lab-subbar">
          ${navGroup(st, SWISS_STEPS.length - 1)}
          <span class="lab-toggle">0x80 = Empty · 0xfe = Deleted · 0x00–0x7f = Full (H2)</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">${st + 1}. ${esc(SWISS_STEPS[st])}</span>
            <span>h = 0x${esc(kd.h)}</span>
          </div>
          <div class="formula-banner"><span>H1 = h &gt;&gt; 7 → group = H1 % 64 = ${g}</span><span class="formula-result">H2 = h &amp; 0x7f = ${hex2(h2)}</span></div>
          <div class="byte-strip-wrap">
            <div class="byte-strip" style="grid-template-columns: repeat(16, minmax(34px, 1fr));">${cells}</div>
          </div>
          ${readouts([
            ["Match mask", st >= 2 ? "0x" + mask.toString(16).padStart(4, "0") : "—"],
            ["Full-key compares", st >= 3 ? String(matches.length) : "—"],
            ["Result", esc(result), cls === "is-warn" ? "is-warn" : result === "—" ? "" : "is-ok"],
          ])}
          <div class="plate-note ${cls}">${esc(note)}</div>
        </div>
        ${predictBar(
          state.pred,
          "<code>find(dave)</code>: H2 <code>0x3f</code> matches no control byte, and the group holds <code>0x80</code> bytes. Next?",
          [["absent", "Absent: stop"], ["next", "Probe next group"], ["all", "Compare all 16 keys"]],
          "absent",
          "An Empty byte means the probe chain for any key reaching this group ended here, so a missing match proves the key is absent."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => SWISS_STEPS.length - 1),
      key: (v) => {
        state.key = v;
        state.step = 0;
      },
      pred: (v) => {
        state.pred = String(v);
        state.key = "dave";
        state.step = 4;
      },
    });
  }

  render();
});

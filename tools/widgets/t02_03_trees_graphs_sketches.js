import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 02 · Module 03 plates */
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

/* Shared heap drawing: complete tree (up to 7 nodes) above its flat array */
const HEAP_POS = [
  [320, 34],
  [170, 88],
  [470, 88],
  [95, 142],
  [245, 142],
  [395, 142],
  [545, 142],
];

function heapSvg(a, cur, cmp, label) {
  const edges = a
    .map((_, i) => {
      if (i === 0) return "";
      const p = Math.floor((i - 1) / 2);
      const hot = (i === cur && cmp.includes(p)) || (p === cur && cmp.includes(i));
      return `<line x1="${HEAP_POS[p][0]}" y1="${HEAP_POS[p][1] + 14}" x2="${HEAP_POS[i][0]}" y2="${HEAP_POS[i][1] - 14}" stroke="${hot ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="${hot ? 1.8 : 1}"/>`;
    })
    .join("");
  const nodes = a
    .map((v, i) => {
      const [x, y] = HEAP_POS[i];
      const isCur = i === cur;
      const isCmp = cmp.includes(i);
      return `${rc(x - 22, y - 14, 44, 28, isCur ? "var(--rubric-soft)" : isCmp ? "var(--warn-soft)" : "var(--bone-elevated)", isCur ? "var(--rubric)" : isCmp ? "var(--warn)" : "var(--ink)")}
        ${tx(x, y + 5, String(v), { a: "middle", fs: 13, w: 600 })}`;
    })
    .join("");
  const cells = a
    .map((v, i) => {
      const x = 104 + i * 62;
      const isCur = i === cur;
      const isCmp = cmp.includes(i);
      return `${tx(x + 29, 186, `[${i}]`, { a: "middle", fs: 10, c: "var(--slate)" })}
        ${rc(x, 192, 58, 30, isCur ? "var(--rubric-soft)" : isCmp ? "var(--warn-soft)" : "var(--bone-elevated)", isCur ? "var(--rubric)" : isCmp ? "var(--warn)" : "var(--ink-2)")}
        ${tx(x + 29, 212, String(v), { a: "middle", fs: 13, w: 600 })}`;
    })
    .join("");
  return `<svg viewBox="0 0 640 232" role="img" aria-label="${esc(label)}">
    ${edges}${nodes}
    ${tx(16, 212, "array", { fs: 10, w: 600, c: "var(--slate)" })}
    ${cells}
  </svg>`;
}

/* =========================================================================
   Plate 02.07B — Binary min-heap: push sift-up, pop sift-down
   ========================================================================= */
const HEAP_FRAMES = [
  { a: [1, 4, 2, 9, 8, 7], cur: -1, cmp: [], code: "heap = [1, 4, 2, 9, 8, 7]", note: "Six integers in one array. Slot 0 is the minimum; siblings 4 and 2 have no order between them." },
  { a: [1, 4, 2, 9, 8, 7, 0], cur: 6, cmp: [2], code: "push(0): a[6] = 0", note: "Append at a[6] to keep the tree complete. parent(6) = ⌊5/2⌋ = 2 holds 2, and 0 < 2, so swap." },
  { a: [1, 4, 0, 9, 8, 7, 2], cur: 2, cmp: [0], code: "sift up: swap a[6], a[2]", note: "0 now sits at index 2. parent(2) = ⌊1/2⌋ = 0 holds 1, and 0 < 1, so swap again." },
  { a: [0, 4, 1, 9, 8, 7, 2], cur: 0, cmp: [], code: "sift up: swap a[2], a[0]", note: "Index 0 has no parent: sift-up stops after 2 swaps, one per level. top() is now 0." },
  { a: [2, 4, 1, 9, 8, 7], cur: 0, cmp: [1, 2], code: "pop(): a[0] = a[6]; n = 6", note: "Remove 0 by moving the last element, 2, to the root. Children left(0) = 1 and right(0) = 2 hold 4 and 1; the smaller is 1 < 2, so swap." },
  { a: [1, 4, 2, 9, 8, 7], cur: 2, cmp: [5], code: "sift down: swap a[0], a[2]", note: "At index 2, left(2) = 5 holds 7 ≥ 2 and right(2) = 6 is past n. Sift-down stops; the heap is back to its start." },
];

registerWidget("dsa-03-01-heap", (root) => {
  const state = { step: 0, pred: null };

  function render() {
    const f = HEAP_FRAMES[state.step];
    const c = f.cur;
    const formula =
      c < 0
        ? `<span>parent(i) = ⌊(i − 1)/2⌋ · left(i) = 2i + 1 · right(i) = 2i + 2</span><span class="formula-result">n = ${f.a.length}</span>`
        : `<span>i = ${c}: parent = ${c === 0 ? "none" : Math.floor((c - 1) / 2)} · left = ${2 * c + 1} · right = ${2 * c + 2}</span><span class="formula-result">n = ${f.a.length}</span>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.07B</span>
            <h4 class="lab-title">Binary Heap: Index Math, Sift-Up, Sift-Down</h4>
          </div>
          ${navGroup(state.step, HEAP_FRAMES.length - 1)}
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${state.step} / ${HEAP_FRAMES.length - 1}</span>
            <span>${esc(f.code)}</span>
          </div>
          <div class="formula-banner">${formula}</div>
          <div class="svg-stage">${heapSvg(f.a, f.cur, f.cmp, "Min-heap as a tree and as a flat array")}</div>
          <div class="plate-note">${esc(f.note)}</div>
        </div>
        ${predictBar(
          state.pred,
          "<code>push(0)</code> appends 0 at index 6. Which index holds its parent?",
          [["2", "2"], ["3", "3"], ["5", "5"]],
          "2",
          "<code>parent(6) = ⌊(6 − 1)/2⌋ = 2</code>. The tree is complete, so no pointer is needed to find it."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => HEAP_FRAMES.length - 1),
      pred: (v) => {
        state.pred = String(v);
        state.step = 1;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.07C — Floyd's bottom-up heap build
   ========================================================================= */
const FLOYD_FRAMES = [
  { a: [9, 4, 7, 1, 8, 2], cur: -1, cmp: [], swaps: 0, code: "build([9, 4, 7, 1, 8, 2]), n = 6", note: "Indices 3..5 are leaves, already valid one-node heaps. The walk starts at the last internal node, i = n/2 − 1 = 2." },
  { a: [9, 4, 2, 1, 8, 7], cur: 2, cmp: [5], swaps: 1, code: "i = 2: sift down 7", note: "a[2] = 7 has one child, a[5] = 2. Swap 7 and 2; index 5 is a leaf, so stop." },
  { a: [9, 1, 2, 4, 8, 7], cur: 1, cmp: [3, 4], swaps: 2, code: "i = 1: sift down 4", note: "a[1] = 4 has children 1 and 8. Swap with the smaller, 1; index 3 is a leaf, so stop." },
  { a: [1, 9, 2, 4, 8, 7], cur: 0, cmp: [1, 2], swaps: 3, code: "i = 0: sift down 9", note: "a[0] = 9 has children 1 and 2. Swap with 1; 9 is now at index 1." },
  { a: [1, 4, 2, 9, 8, 7], cur: 1, cmp: [3, 4], swaps: 4, code: "i = 0: continue at index 1", note: "At index 1, 9 has children 4 and 8. Swap with 4; index 3 is a leaf. The heap is [1, 4, 2, 9, 8, 7]." },
];

registerWidget("dsa-03-01-floyd", (root) => {
  const state = { step: 0, pred: null };

  function render() {
    const f = FLOYD_FRAMES[state.step];
    const done = state.step === FLOYD_FRAMES.length - 1;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.07C</span>
            <h4 class="lab-title">Floyd's Bottom-Up Build</h4>
          </div>
          ${navGroup(state.step, FLOYD_FRAMES.length - 1)}
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${state.step} / ${FLOYD_FRAMES.length - 1}</span>
            <span>${esc(f.code)}</span>
          </div>
          <div class="svg-stage">${heapSvg(f.a, f.cur, f.cmp, "Heap being built bottom-up")}</div>
          ${readouts([
            ["Swaps so far", String(f.swaps)],
            ["Height 0 (3 leaves)", "0 moves each"],
            ["Height 1 (idx 1, 2)", "≤ 1 move each"],
            ["Height 2 (root)", "≤ 2 moves"],
            ["Bound Σ nodes × height", "4", done ? "is-ok" : ""],
          ])}
          <div class="plate-note ${done ? "is-ok" : ""}">${esc(f.note)}${done ? " Half the nodes did no work; only the root could travel the full height, so total work stays under n." : ""}</div>
        </div>
        ${predictBar(
          state.pred,
          "Floyd's build on <code>[9, 4, 7, 1, 8, 2]</code>: which index is sifted down first?",
          [["0", "0"], ["2", "2"], ["5", "5"]],
          "2",
          "Indices 3..5 have no children, so the walk starts at the last internal node, <code>6/2 − 1 = 2</code>, and moves backward to 0."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => FLOYD_FRAMES.length - 1),
      pred: (v) => {
        state.pred = String(v);
        state.step = 1;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.07A — Sorted inserts: plain BST chain vs. AVL left rotations
   ========================================================================= */
const N = (k, l = null, r = null) => [k, l, r];
const chain = (n) => {
  let t = null;
  for (let k = n; k >= 1; --k) t = N(k, null, t);
  return t;
};
const ROT_FRAMES = {
  plain: [1, 2, 3, 4, 5].map((n) => ({ t: chain(n), code: `insert(${n})`, bad: -1, rot: [], note: n === 1 ? "1 becomes the root." : `${n} is larger than every key so far, so it becomes the right child of ${n - 1}.` })),
  avl: [
    { t: N(1), code: "insert(1)", bad: -1, rot: [], note: "1 becomes the root." },
    { t: N(1, null, N(2)), code: "insert(2)", bad: -1, rot: [], note: "2 goes right of 1. Heights differ by 1, which AVL allows." },
    { t: N(1, null, N(2, null, N(3))), code: "insert(3)", bad: 1, rot: [], note: "Node 1 now has an empty left subtree and a right subtree of height 1: the difference is 2, so rebalance." },
    { t: N(2, N(1), N(3)), code: "left rotate(1)", bad: -1, rot: [1, 2], note: "x = 1, y = 2: y moves up, x becomes y's left child, and y's old left subtree (empty) becomes x's right. Three links change." },
    { t: N(2, N(1), N(3, null, N(4))), code: "insert(4)", bad: -1, rot: [], note: "4 goes right of 3. Every node's subtree heights still differ by at most 1." },
    { t: N(2, N(1), N(3, null, N(4, null, N(5)))), code: "insert(5)", bad: 3, rot: [], note: "Node 3 has an empty left and a right subtree of height 1: unbalanced again." },
    { t: N(2, N(1), N(4, N(3), N(5))), code: "left rotate(3)", bad: -1, rot: [3, 4], note: "x = 3, y = 4: same three-link rewiring one level down. Height stays 2 for 5 keys." },
  ],
};

function walkTree(t, depth, out, parent) {
  if (!t) return;
  out.push({ k: t[0], depth, parent });
  walkTree(t[1], depth + 1, out, t[0]);
  walkTree(t[2], depth + 1, out, t[0]);
}

registerWidget("dsa-03-01-rotate", (root) => {
  const state = { mode: "plain", step: 0, pred: null };

  function render() {
    const frames = ROT_FRAMES[state.mode];
    const f = frames[state.step];
    const nodes = [];
    walkTree(f.t, 0, nodes, null);
    const pos = {};
    nodes.forEach((n) => (pos[n.k] = [80 + (n.k - 1) * 120, 34 + n.depth * 44]));
    const height = Math.max(...nodes.map((n) => n.depth));
    const d5 = nodes.find((n) => n.k === 5);

    const edges = nodes
      .filter((n) => n.parent !== null)
      .map((n) => {
        const [x1, y1] = pos[n.parent];
        const [x2, y2] = pos[n.k];
        const hot = f.rot.includes(n.k) && f.rot.includes(n.parent);
        return `<line x1="${x1}" y1="${y1 + 14}" x2="${x2}" y2="${y2 - 14}" stroke="${hot ? "var(--ok)" : "var(--rule-strong)"}" stroke-width="${hot ? 2 : 1.2}"/>`;
      })
      .join("");
    const boxes = nodes
      .map((n) => {
        const [x, y] = pos[n.k];
        const bad = n.k === f.bad;
        const rot = f.rot.includes(n.k);
        return `${rc(x - 22, y - 14, 44, 28, bad ? "var(--rubric-soft)" : rot ? "var(--ok-soft)" : "var(--bone-elevated)", bad ? "var(--rubric)" : rot ? "var(--ok)" : "var(--ink)")}
          ${tx(x, y + 5, String(n.k), { a: "middle", fs: 13, w: 600 })}`;
      })
      .join("");
    const svg = `<svg viewBox="0 0 640 252" role="img" aria-label="Binary search tree after each insert">
      ${[1, 2, 3, 4, 5].map((k) => tx(80 + (k - 1) * 120, 246, `rank ${k}`, { a: "middle", fs: 9.5, c: "var(--rule-strong)" })).join("")}
      ${edges}${boxes}
    </svg>`;
    const inorder = nodes.map((n) => n.k).sort((x, y) => x - y);

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.07A</span>
            <h4 class="lab-title">Sorted Inserts: Plain BST vs. AVL Rotations</h4>
          </div>
          ${detent("mode", [["plain", "Plain BST"], ["avl", "AVL"]], state.mode)}
        </div>
        <div class="lab-subbar">
          ${detent("step", frames.map((fr, i) => [i, fr.code]), state.step)}
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Height (edges)", String(height), height >= 3 ? "is-bad" : "is-ok"],
            ["Hops to find 5", d5 ? String(d5.depth) : "—"],
            ["Inorder", inorder.join(" ")],
          ])}
          <div class="plate-note ${f.bad >= 0 ? "is-bad" : f.rot.length ? "is-ok" : ""}">${esc(f.note)} Each key keeps its horizontal rank, so the inorder sequence never changes.</div>
        </div>
        ${predictBar(
          state.pred,
          "Insert <code>1, 2, 3, 4, 5</code> into a plain BST. What is its height?",
          [["2", "2"], ["4", "4"], ["5", "5"]],
          "4",
          "Each key becomes the right child of the previous one: a chain of 5 nodes has 4 edges, so search costs <code>O(n)</code>."
        )}
      </div>`;

    bind(root, state, render, {
      mode: (v) => {
        state.mode = v;
        state.step = 0;
      },
      pred: (v) => {
        state.pred = String(v);
        state.mode = "plain";
        state.step = 4;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.08B — Union-Find: union by rank + path compression
   ========================================================================= */
const DSU_OPS = [
  ["init"],
  ["unite", 0, 1],
  ["unite", 2, 3],
  ["unite", 0, 2],
  ["find", 3],
  ["unite", 1, 3],
];

function dsuFrames(compress) {
  const parent = [0, 1, 2, 3, 4, 5];
  const rank = [0, 0, 0, 0, 0, 0];
  const frames = [];
  const find = (x, path) => {
    path.push(x);
    if (parent[x] === x) return x;
    const r = find(parent[x], path);
    if (compress) parent[x] = r;
    return r;
  };
  for (const op of DSU_OPS) {
    const before = [...parent];
    const rankBefore = [...rank];
    let code;
    let note;
    let path = [];
    if (op[0] === "init") {
      code = "DSU d(6);";
      note = "Every element is its own root: parent[i] = i, rank[i] = 0.";
    } else if (op[0] === "find") {
      const r = find(op[1], path);
      code = `find(${op[1]})`;
      note = compress
        ? `Walks ${path.join(" → ")} to root ${r}, then rewrites parent[3] = ${r}. The next find(3) takes one hop.`
        : `Walks ${path.join(" → ")} to root ${r} and changes nothing. Every later find(3) repeats the walk.`;
    } else {
      let a = find(op[1], path);
      const pb = [];
      let b = find(op[2], pb);
      path = [...path, ...pb];
      code = `unite(${op[1]}, ${op[2]})`;
      if (a === b) note = `find(${op[1]}) = ${a} = find(${op[2]}): already connected, return false. Edge (${op[1]}, ${op[2]}) would close a cycle.`;
      else {
        if (rank[a] < rank[b]) [a, b] = [b, a];
        parent[b] = a;
        const eq = rank[a] === rank[b];
        if (eq) rank[a] += 1;
        note = eq ? `Equal ranks: attach ${b} under ${a}, and rank[${a}] becomes ${rank[a]}.` : `rank[${a}] > rank[${b}]: attach ${b} under ${a}; no rank changes.`;
      }
    }
    frames.push({
      code,
      note,
      parent: [...parent],
      rank: [...rank],
      chP: parent.map((v, i) => v !== before[i]),
      chR: rank.map((v, i) => v !== rankBefore[i]),
    });
  }
  return frames;
}

registerWidget("dsa-03-02-dsu", (root) => {
  const state = { step: 0, compress: true, pred: null };

  function render() {
    const frames = dsuFrames(state.compress);
    const f = frames[state.step];
    const depth = (i) => {
      let d = 0;
      while (f.parent[i] !== i) {
        i = f.parent[i];
        d += 1;
      }
      return d;
    };
    const kids = (r) => [0, 1, 2, 3, 4, 5].filter((i) => i !== r && f.parent[i] === r);
    const pos = {};
    let slot = 0;
    const place = (r, d) => {
      const ch = kids(r);
      ch.forEach((c) => place(c, d + 1));
      const x = ch.length ? (pos[ch[0]][0] + pos[ch[ch.length - 1]][0]) / 2 : 60 + slot++ * 100;
      pos[r] = [x, 36 + d * 56];
    };
    [0, 1, 2, 3, 4, 5].filter((i) => f.parent[i] === i).forEach((r) => place(r, 0));

    const edges = [0, 1, 2, 3, 4, 5]
      .filter((i) => f.parent[i] !== i)
      .map((i) => {
        const [x1, y1] = pos[i];
        const [x2, y2] = pos[f.parent[i]];
        const hot = f.chP[i];
        return `<line x1="${x1}" y1="${y1 - 15}" x2="${x2}" y2="${y2 + 17}" stroke="${hot ? "var(--rubric)" : "var(--ink-2)"}" stroke-width="${hot ? 1.8 : 1.2}" marker-end="url(#dsa-03-02-dsu-arr)"/>`;
      })
      .join("");
    const nodes = [0, 1, 2, 3, 4, 5]
      .map((i) => {
        const [x, y] = pos[i];
        const isRoot = f.parent[i] === i;
        return `${rc(x - 18, y - 14, 36, 28, isRoot ? "var(--ok-soft)" : "var(--bone-elevated)", isRoot ? "var(--ok)" : "var(--ink)")}
          ${tx(x, y + 5, String(i), { a: "middle", fs: 13, w: 600 })}`;
      })
      .join("");
    const svg = `<svg viewBox="0 0 640 200" role="img" aria-label="Union-Find forest with child-to-parent arrows">
      <defs>
        <marker id="dsa-03-02-dsu-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
        </marker>
      </defs>
      ${edges}${nodes}
    </svg>`;

    const strip = (lbl, arr, ch) => `<div class="byte-strip" style="grid-template-columns: repeat(6, minmax(40px, 1fr)); min-width: 0;">${arr
      .map((v, i) => `<div class="byte-cell ${ch[i] ? "is-selected" : ""}"><span class="byte-addr">${lbl}[${i}]</span><span class="byte-hex">${v}</span><span class="byte-lbl">${ch[i] ? "changed" : ""}</span></div>`)
      .join("")}</div>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.08B</span>
            <h4 class="lab-title">Union-Find: Rank and Path Compression</h4>
          </div>
          ${detent("step", frames.map((fr, i) => [i, fr.code]), state.step)}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tog="compress" ${state.compress ? "checked" : ""}>Path compression in find()</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="byte-strip-wrap">${strip("parent", f.parent, f.chP)}</div>
          <div class="byte-strip-wrap">${strip("rank", f.rank, f.chR)}</div>
          ${readouts([
            ["Hops from 3 to root", String(depth(3)), depth(3) > 1 ? "is-warn" : "is-ok"],
            ["rank[0]", String(f.rank[0])],
            ["Tallest tree (edges)", String(Math.max(...[0, 1, 2, 3, 4, 5].map(depth)))],
          ])}
          <div class="plate-note">${esc(f.note)}${state.step >= 4 && state.compress ? " rank[0] stays 2: rank is only an upper bound on height." : ""}</div>
        </div>
        ${predictBar(
          state.pred,
          "<code>find(3)</code> walks <code>3 → 2 → 0</code>. With path compression, what does <code>parent[3]</code> become?",
          [["2", "2"], ["0", "0"], ["3", "3"]],
          "0",
          "Once the root 0 is known, every node on the path is pointed straight at it, so <code>parent[3] = 0</code>."
        )}
      </div>`;

    bind(root, state, render, {
      compress: (v) => {
        state.compress = v;
      },
      pred: (v) => {
        state.pred = String(v);
        state.compress = true;
        state.step = 4;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.08A — Adjacency list vs. matrix vs. CSR on the A→B→C→D DAG
   ========================================================================= */
const V = ["A", "B", "C", "D"];
const ADJ = { A: ["B", "C"], B: ["C"], C: ["D"], D: [] };
const OFFSETS = [0, 2, 3, 4, 4];
const EDGES = ["B", "C", "C", "D"];
const QUERIES = {
  bc: { lbl: "B→C?", u: "B", v: "C" },
  bd: { lbl: "B→D?", u: "B", v: "D" },
  na: { lbl: "nbrs(A)", u: "A" },
  nc: { lbl: "nbrs(C)", u: "C" },
};

registerWidget("dsa-03-02-graphrep", (root) => {
  const state = { mode: "list", q: "bc", pred: null };

  function render() {
    const q = QUERIES[state.q];
    const ui = V.indexOf(q.u);
    const isEdge = !!q.v;
    let body = "";
    let reads = 0;
    let answer;
    let cost;

    if (state.mode === "list") {
      body = V.map((u, r) => {
        const y = 30 + r * 40;
        const touched = u === q.u;
        return `${tx(60, y + 19, `${u}:`, { a: "end", fs: 13, w: 600, c: touched ? "var(--rubric)" : "var(--ink)" })}
          ${ADJ[u].length ? ADJ[u].map((w, j) => `${rc(76 + j * 56, y, 48, 28, touched ? "var(--rubric-soft)" : "var(--bone-elevated)", touched ? "var(--rubric)" : "var(--ink-2)")}${tx(100 + j * 56, y + 19, w, { a: "middle", fs: 12, w: 600 })}`).join("") : tx(76, y + 19, "[ ]", { fs: 12, c: "var(--slate)" })}`;
      }).join("");
      reads = ADJ[q.u].length;
      cost = "O(deg(u))";
    } else if (state.mode === "matrix") {
      body = V.map((c, j) => tx(110 + j * 50, 26, c, { a: "middle", fs: 12, w: 600, c: "var(--slate)" })).join("");
      body += V.map((u, r) => {
        const y = 34 + r * 38;
        return `${tx(70, y + 22, u, { a: "middle", fs: 12, w: 600, c: "var(--slate)" })}${V.map((w, j) => {
          const touched = u === q.u && (!isEdge || w === q.v);
          const one = ADJ[u].includes(w);
          return `${rc(88 + j * 50, y, 44, 32, touched ? "var(--rubric-soft)" : "var(--bone-elevated)", touched ? "var(--rubric)" : "var(--rule-strong)")}${tx(110 + j * 50, y + 21, one ? "1" : "0", { a: "middle", fs: 12, w: one ? 600 : 400, c: one ? "var(--ink)" : "var(--slate)" })}`;
        }).join("")}`;
      }).join("");
      reads = isEdge ? 1 : 4;
      cost = isEdge ? "O(1)" : "O(V)";
    } else {
      const lo = OFFSETS[ui];
      const hi = OFFSETS[ui + 1];
      body = tx(20, 34, "offsets", { fs: 10.5, w: 600, c: "var(--slate)" });
      body += OFFSETS.map((o, i) => {
        const touched = i === ui || i === ui + 1;
        return `${tx(120 + i * 60, 26, i < 4 ? `[${V[i]}]` : "[end]", { a: "middle", fs: 9.5, c: "var(--slate)" })}${rc(96 + i * 60, 32, 48, 28, touched ? "var(--warn-soft)" : "var(--bone-elevated)", touched ? "var(--warn)" : "var(--ink-2)")}${tx(120 + i * 60, 51, String(o), { a: "middle", fs: 12, w: 600 })}`;
      }).join("");
      body += tx(20, 124, "edges", { fs: 10.5, w: 600, c: "var(--slate)" });
      body += EDGES.map((e, i) => {
        const touched = i >= lo && i < hi;
        return `${tx(120 + i * 60, 108, `[${i}]`, { a: "middle", fs: 9.5, c: "var(--slate)" })}${rc(96 + i * 60, 114, 48, 28, touched ? "var(--rubric-soft)" : "var(--bone-elevated)", touched ? "var(--rubric)" : "var(--ink-2)")}${tx(120 + i * 60, 133, e, { a: "middle", fs: 12, w: 600 })}`;
      }).join("");
      body += tx(20, 178, `${q.u}'s edges = edges[${lo}..${hi})`, { fs: 11.5, w: 600, c: "var(--rubric)" });
      reads = 2 + (hi - lo);
      cost = "O(deg(u))";
    }
    answer = isEdge ? (ADJ[q.u].includes(q.v) ? "yes" : "no") : `[${ADJ[q.u].join(", ")}]`;

    const svg = `<svg viewBox="0 0 640 196" role="img" aria-label="Graph representation with the cells a query reads">${body}</svg>`;
    const space = { list: "V + E = 4 + 4", matrix: "V² = 16 cells", csr: "(V + 1) + E = 5 + 4" }[state.mode];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.08A</span>
            <h4 class="lab-title">Adjacency List vs. Matrix vs. CSR</h4>
          </div>
          ${detent("mode", [["list", "Adjacency list"], ["matrix", "Matrix"], ["csr", "CSR"]], state.mode)}
        </div>
        <div class="lab-subbar">
          ${detent("q", Object.entries(QUERIES).map(([k, v]) => [k, v.lbl]), state.q)}
          <span class="lab-toggle">edges: A→B, A→C, B→C, C→D</span>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Answer", esc(answer)],
            ["Cells read", String(reads)],
            ["Query cost", cost],
            ["Space here", space],
          ])}
          <div class="plate-note">${
            state.mode === "matrix"
              ? "An edge check reads one cell, but listing neighbors reads the whole row of V cells. At V = 10^6 the matrix is 10^12 bits, about 125 GB, almost all zeros."
              : state.mode === "list"
              ? "Each vertex stores only its own out-edges, so a query reads deg(u) entries. The social graph with 10^8 edges fits in about 800 MB."
              : "CSR packs every list end to end. Two offset reads bound the slice, and the slice is contiguous in memory, with no per-vertex allocation."
          }</div>
        </div>
        ${predictBar(
          state.pred,
          "In CSR, <code>C</code>'s out-edges are <code>edges[offsets[C] .. offsets[D])</code>. Which slice is that?",
          [["a", "edges[2..3)"], ["b", "edges[3..4)"], ["c", "edges[4..4)"]],
          "b",
          "<code>offsets = [0, 2, 3, 4, 4]</code>, so C spans <code>[3..4)</code>: one edge, to D."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.mode = "csr";
        state.q = "nc";
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.09A — Bloom filter m = 16, k = 3 (and why delete breaks it)
   ========================================================================= */
const BLOOM_OPS = [
  { op: "init", key: "", pos: [] },
  { op: "add", key: "a", pos: [2, 7, 13] },
  { op: "add", key: "b", pos: [5, 7, 11] },
  { op: "query", key: "d", pos: [2, 6, 11] },
  { op: "query", key: "c", pos: [2, 11, 13] },
  { op: "clear", key: "a", pos: [2, 7, 13] },
  { op: "query", key: "b", pos: [5, 7, 11] },
];

function bloomFrames() {
  const bits = Array(16).fill(0);
  return BLOOM_OPS.map((o) => {
    let result = "—";
    let cls = "";
    if (o.op === "add") o.pos.forEach((p) => (bits[p] = 1));
    else if (o.op === "clear") o.pos.forEach((p) => (bits[p] = 0));
    else if (o.op === "query") {
      const all = o.pos.every((p) => bits[p] === 1);
      result = all ? "true" : "false";
      if (o.key === "c") cls = "is-warn";
      if (o.key === "d") cls = "is-ok";
      if (o.key === "b" && !all) cls = "is-bad";
    }
    return { ...o, bits: [...bits], result, cls };
  });
}

registerWidget("dsa-03-03-bloom", (root) => {
  const state = { step: 0, del: false, pred: null };

  function render() {
    const frames = bloomFrames().slice(0, state.del ? 7 : 5);
    if (state.step > frames.length - 1) state.step = frames.length - 1;
    const f = frames[state.step];
    const set = f.bits.filter((b) => b).length;
    const fp = Math.pow(set / 16, 3);

    const cells = f.bits
      .map((b, i) => {
        const probed = f.pos.includes(i);
        const zeroHit = f.op === "query" && probed && b === 0;
        const cls = ["byte-cell", zeroHit ? "is-oob" : probed ? "is-selected" : ""].filter(Boolean).join(" ");
        return `<div class="${cls}"><span class="byte-addr">${i}</span><span class="byte-hex">${b}</span><span class="byte-lbl">${probed ? (f.op === "clear" ? "clr" : "h") : ""}</span></div>`;
      })
      .join("");

    const code =
      f.op === "init" ? "bits = 0000 0000 0000 0000" : f.op === "clear" ? `delete("a"): clear bits ${f.pos.join(", ")}` : `${f.op === "add" ? "add" : "might_contain"}("${f.key}") → bits ${f.pos.join(", ")}`;
    const notes = {
      init: "An m = 16 bit array with k = 3 hash functions. Bits only ever go from 0 to 1.",
      add: `add("${f.key}") sets bits ${f.pos.join(", ")}.${f.key === "b" ? " Bit 7 was already set by a, so a and b now share it." : ""}`,
      query: f.key === "d" ? "Bit 6 is 0, so d was never added: definitely absent." : f.key === "c" ? "Bits 2 and 13 came from a, bit 11 from b. All three are 1, so c reports true without ever being added: a false positive." : "Bit 7 was shared with a and is now 0, so b, which was added, reports false: a false negative.",
      clear: "Clearing a's bits also clears bit 7, which b still needs.",
    };

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.09A</span>
            <h4 class="lab-title">Bloom Filter: m = 16 Bits, k = 3 Hashes</h4>
          </div>
          ${detent("step", frames.map((fr, i) => [i, fr.op === "init" ? "init" : fr.op === "clear" ? `del ${fr.key}` : `${fr.op} ${fr.key}`]), state.step)}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-tog="del" ${state.del ? "checked" : ""}>Try deleting "a" by clearing its bits</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">${esc(f.op)}</span>
            <span>${esc(code)}</span>
          </div>
          <div class="byte-strip-wrap">
            <div class="byte-strip" style="grid-template-columns: repeat(16, minmax(32px, 1fr));">${cells}</div>
          </div>
          ${readouts([
            ["Bits set", `${set} / 16`],
            ["FP rate ≈ (set/16)^3", `${(fp * 100).toFixed(1)}%`],
            ["Result", f.result, f.cls === "is-bad" ? "is-bad" : f.cls === "is-warn" ? "is-warn" : f.cls === "is-ok" ? "is-ok" : ""],
          ])}
          <div class="plate-note ${f.cls}">${esc(notes[f.op])}</div>
        </div>
        ${predictBar(
          state.pred,
          '<code>might_contain("c")</code> probes bits 2, 11, 13 after adding only a and b. Result?',
          [["f", "false"], ["t", "true: c was added"], ["fp", "true: false positive"]],
          "fp",
          "a set bits 2 and 13, b set bit 11. All three are 1, so the filter says maybe, though c was never added."
        )}
      </div>`;

    bind(root, state, render, {
      del: (v) => {
        state.del = v;
        if (v) state.step = 5;
      },
      pred: (v) => {
        state.pred = String(v);
        state.step = 4;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.09B — HyperLogLog registers: rho, max update, merge
   ========================================================================= */
const HLL_ITEMS = [
  ["u1", "00", "00101101110010"],
  ["u2", "01", "00000110100111"],
  ["u3", "11", "00011011001010"],
  ["u4", "01", "01101001110101"],
  ["u5", "00", "10110010011100"],
];
const HLL_A = [3, 6, 0, 4];
const HLL_B = [5, 2, 4, 4];

function hllFrames() {
  const reg = [0, 0, 0, 0];
  const out = [{ reg: [...reg], item: null }];
  HLL_ITEMS.forEach(([name, idx, rest]) => {
    const j = parseInt(idx, 2);
    const rho = rest.indexOf("1") + 1;
    const before = reg[j];
    reg[j] = Math.max(reg[j], rho);
    out.push({ reg: [...reg], item: { name, idx, rest, j, rho, before } });
  });
  return out;
}

registerWidget("dsa-03-03-hll", (root) => {
  const state = { mode: "update", step: 0, pred: null };

  function regHead() {
    return [0, 1, 2, 3].map((j) => tx(172 + j * 96, 16, `reg[${j}]`, { a: "middle", fs: 9.5, c: "var(--slate)" })).join("");
  }

  function regRow(y, lbl, vals, hot, cls = []) {
    return `${tx(20, y + 20, lbl, { fs: 11, w: 600, c: "var(--slate)" })}${vals
      .map((v, j) => {
        const isHot = hot === j || cls[j];
        return `${rc(130 + j * 96, y, 84, 30, isHot ? "var(--rubric-soft)" : "var(--bone-elevated)", isHot ? "var(--rubric)" : "var(--ink-2)")}${tx(172 + j * 96, y + 20, String(v), { a: "middle", fs: 13, w: 600 })}`;
      })
      .join("")}`;
  }

  function render() {
    const upd = state.mode === "update";
    const last = upd ? HLL_ITEMS.length : 4;
    if (state.step > last) state.step = last;
    let body;
    let note;
    let cls = "";

    if (upd) {
      const f = hllFrames()[state.step];
      const it = f.item;
      const bits = it ? (it.idx + it.rest).split("") : Array(16).fill("·");
      const cells = bits
        .map((b, i) => {
          const isIdx = it && i < 2;
          const lz = it && i >= 2 && i < 2 + it.rho - 1;
          const one = it && i === 2 + it.rho - 1;
          const c = ["byte-cell", isIdx ? "is-end-marker" : "", one ? "is-selected" : "", !it ? "is-past-array" : ""].filter(Boolean).join(" ");
          return `<div class="${c}"><span class="byte-addr">${i}</span><span class="byte-hex">${b}</span><span class="byte-lbl">${isIdx ? "idx" : lz ? "0" : one ? "ρ" : ""}</span></div>`;
        })
        .join("");
      const svg = `<svg viewBox="0 0 680 70" role="img" aria-label="Four HyperLogLog registers">
        ${regHead()}
        ${regRow(24, "shard A", f.reg, it ? it.j : -1)}
      </svg>`;
      body = `<div class="active-code-strip"><span class="step-badge">${it ? esc(it.name) : "init"}</span><span>${
        it ? `hash = ${it.idx} ${it.rest} → j = ${it.j}, ρ = ${it.rho}` : "all registers start at 0 (untouched)"
      }</span></div>
        <div class="byte-strip-wrap"><div class="byte-strip" style="grid-template-columns: repeat(16, minmax(32px, 1fr));">${cells}</div></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Register j (first 2 bits)", it ? String(it.j) : "—"],
          ["rho = leading zeros + 1", it ? String(it.rho) : "—"],
          ["reg[j] = max(old, rho)", it ? `max(${it.before}, ${it.rho}) = ${Math.max(it.before, it.rho)}` : "—", it && it.rho <= it.before ? "is-warn" : ""],
          ["Std error 1.04/√m", "m = 4: 52% · m = 16,384: 0.81%"],
        ])}`;
      note = !it
        ? "A toy sketch: 16-bit hashes and b = 2, so m = 4 registers. The lesson's real setup is 64-bit hashes with b = 14."
        : it.rho <= it.before
        ? `ρ = ${it.rho} is not above reg[${it.j}] = ${it.before}, so the register keeps ${it.before}. A register only remembers the longest run of leading zeros seen.`
        : `The first 1 after the index bits sits at position ${it.rho}, so reg[${it.j}] rises from ${it.before} to ${it.rho}.`;
      cls = it && it.rho <= it.before ? "is-warn" : "";
    } else {
      const merged = HLL_A.map((a, j) => (j < state.step ? Math.max(a, HLL_B[j]) : "?"));
      const svg = `<svg viewBox="0 0 680 150" role="img" aria-label="Shard registers merged by element-wise max">
        ${regHead()}
        ${regRow(24, "shard A", HLL_A, state.step - 1)}
        ${regRow(64, "shard B", HLL_B, state.step - 1)}
        ${regRow(104, "max(A, B)", merged, state.step - 1)}
      </svg>`;
      body = `<div class="active-code-strip"><span class="step-badge">merge</span><span>merged[j] = max(A[j], B[j])</span></div>
        <div class="svg-stage">${svg}</div>
        ${readouts([
          ["Registers merged", `${state.step} / 4`],
          ["Result", state.step === 4 ? "[5, 6, 4, 4]" : "—", state.step === 4 ? "is-ok" : ""],
        ])}`;
      note =
        state.step === 4
          ? "Each register is a maximum, and the max over A ∪ B equals the max of the two shard maxima. The merged sketch is bit-for-bit what one sketch fed A ∪ B would hold."
          : "Adding the two shard estimates would count every user seen by both shards twice. Merging takes the max register by register instead.";
      cls = state.step === 4 ? "is-ok" : "";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.09B</span>
            <h4 class="lab-title">HyperLogLog: Register Updates and Merge</h4>
          </div>
          ${detent("mode", [["update", "Update shard A"], ["merge", "Merge A + B"]], state.mode)}
        </div>
        <div class="lab-subbar">${navGroup(state.step, last)}</div>
        <div class="lab-body">
          ${body}
          <div class="plate-note ${cls}">${esc(note)}</div>
        </div>
        ${predictBar(
          state.pred,
          "u4 lands in <code>reg[1]</code>, which holds 6, and has <code>ρ = 2</code>. What does <code>reg[1]</code> become?",
          [["2", "2"], ["6", "6"], ["8", "8"]],
          "6",
          "The update is <code>max(6, 2) = 6</code>. Registers never decrease and never add."
        )}
      </div>`;

    bind(root, state, render, {
      nav: navHook(state, () => (state.mode === "update" ? HLL_ITEMS.length : 4)),
      mode: (v) => {
        state.mode = v;
        state.step = 0;
      },
      pred: (v) => {
        state.pred = String(v);
        state.mode = "update";
        state.step = 4;
      },
    });
  }

  render();
});

/* =========================================================================
   Plate 02.09C — Consistent hashing ring vs. mod N, with virtual nodes
   ========================================================================= */
const RING_KEYS = [3, 17, 28, 39, 52, 61, 70, 88];
const RING_LAYOUTS = {
  ring: { A: [10], B: [45], C: [75], D: [57] },
  vnodes: { A: [10, 42, 85], B: [25, 55, 92], C: [5, 45, 73], D: [33, 64, 97] },
};

function hostsFor(event) {
  return event === "add" ? ["A", "B", "C", "D"] : event === "fail" ? ["A", "C"] : ["A", "B", "C"];
}

function ownerOf(mode, hosts, h) {
  if (mode === "mod") return hosts[h % hosts.length];
  const pts = [];
  hosts.forEach((n) => RING_LAYOUTS[mode][n].forEach((p) => pts.push([p, n])));
  pts.sort((a, b) => a[0] - b[0]);
  const hit = pts.find(([p]) => p >= h);
  return (hit || pts[0])[1];
}

registerWidget("dsa-03-03-ring", (root) => {
  const state = { mode: "ring", event: "base", pred: null };

  function render() {
    const { mode, event } = state;
    const hosts = hostsFor(event);
    const base = RING_KEYS.map((h) => ownerOf(mode, hostsFor("base"), h));
    const now = RING_KEYS.map((h) => ownerOf(mode, hosts, h));
    const moved = now.map((o, i) => o !== base[i]);
    const nMoved = moved.filter(Boolean).length;
    const receivers = [...new Set(now.filter((o, i) => moved[i]))];

    const CX = 150;
    const CY = 132;
    const R = 92;
    const at = (p, r) => {
      const t = (p / 100) * 2 * Math.PI;
      return [CX + r * Math.sin(t), CY - r * Math.cos(t)];
    };
    let ring = `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--rule-strong)" stroke-width="1.2"/>
      ${tx(CX, CY - R - 12, "0", { a: "middle", fs: 9.5, c: "var(--slate)" })}`;
    if (mode === "mod") ring += tx(CX, CY + 4, "no ring: h mod N", { a: "middle", fs: 11, c: "var(--slate)" });
    else {
      ["A", "B", "C", "D"].forEach((n) => {
        const alive = hosts.includes(n);
        const failed = event === "fail" && n === "B";
        if (!alive && !failed) return;
        RING_LAYOUTS[mode][n].forEach((p) => {
          const [x, y] = at(p, R);
          const [lx, ly] = at(p, R - 22);
          ring += `${rc((x - 6).toFixed(1), (y - 6).toFixed(1), 12, 12, failed ? "var(--bone-recessed)" : "var(--ink)", failed ? "var(--rubric)" : "var(--ink)", failed ? 'stroke-dasharray="2 2"' : "")}
            ${tx(lx.toFixed(1), (ly + 4).toFixed(1), n, { a: "middle", fs: 11, w: 600, c: failed ? "var(--rubric)" : "var(--ink)" })}`;
        });
      });
    }
    RING_KEYS.forEach((h, i) => {
      const [x, y] = at(h, R);
      const [lx, ly] = at(h, R + 18);
      ring += `${rc((x - 3.5).toFixed(1), (y - 3.5).toFixed(1), 7, 7, moved[i] ? "var(--rubric)" : "var(--bone-elevated)", moved[i] ? "var(--rubric)" : "var(--ink-2)")}
        ${tx(lx.toFixed(1), (ly + 4).toFixed(1), `k${i + 1}`, { a: "middle", fs: 10, c: moved[i] ? "var(--rubric)" : "var(--slate)" })}`;
    });

    const table = RING_KEYS.map((h, i) => {
      const y = 50 + i * 22;
      const how = mode === "mod" ? `${h} mod ${hosts.length} = ${h % hosts.length}` : `h = ${h}`;
      return `${tx(300, y, `k${i + 1}`, { fs: 11, w: 600 })}
        ${tx(336, y, how, { fs: 11, c: "var(--ink-2)" })}
        ${tx(470, y, moved[i] ? `${base[i]} → ${now[i]}` : now[i], { fs: 11, w: 600, c: moved[i] ? "var(--rubric)" : "var(--ink)" })}`;
    }).join("");

    const svg = `<svg viewBox="0 0 580 250" role="img" aria-label="Keys and server points on a hash ring with an ownership table">
      ${ring}
      ${tx(300, 24, "key", { fs: 10, w: 600, c: "var(--slate)" })}
      ${tx(336, 24, mode === "mod" ? "h mod N" : "position", { fs: 10, w: 600, c: "var(--slate)" })}
      ${tx(470, 24, "owner", { fs: 10, w: 600, c: "var(--slate)" })}
      ${table}
    </svg>`;

    let note;
    if (event === "base") note = mode === "mod" ? "Each key goes to <code>hosts[h mod 3]</code>." : "Each key belongs to the first server point clockwise from its position.";
    else if (mode === "mod") note = `${nMoved} of 8 keys change owner, including keys whose server never changed: <code>h mod ${hosts.length}</code> disagrees with <code>h mod 3</code> for most <code>h</code>.`;
    else if (event === "add") note = `Only keys in the arcs D now claims move: ${nMoved} of 8. Every other arc is untouched.`;
    else note = receivers.length === 1 ? `All of B's keys land on ${receivers[0]}, its clockwise successor. One neighbor absorbs the whole failed load.` : `B's keys scatter to ${receivers.join(" and ")}: each of B's small arcs falls to a different successor.`;
    const warn = event !== "base" && (mode === "mod" || receivers.length === 1);

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 02.09C</span>
            <h4 class="lab-title">Consistent Hashing: Ring, mod N, Virtual Nodes</h4>
          </div>
          ${detent("mode", [["mod", "h mod N"], ["ring", "Ring, 1 point/host"], ["vnodes", "Ring, 3 vnodes/host"]], mode)}
        </div>
        <div class="lab-subbar">${detent("event", [["base", "A, B, C"], ["add", "Add D"], ["fail", "B fails"]], event)}</div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Hosts N", String(hosts.length)],
            ["Keys moved", `${nMoved} / 8`, nMoved > 3 ? "is-bad" : nMoved ? "is-warn" : "is-ok"],
            ["Moved keys went to", receivers.length ? receivers.join(", ") : "—"],
          ])}
          <div class="plate-note ${warn ? "is-bad" : event === "base" ? "" : "is-ok"}">${note}</div>
        </div>
        ${predictBar(
          state.pred,
          "One point per host, and B fails. Where do B's three keys go?",
          [["c", "All to C"], ["ac", "Split across A and C"], ["a", "All to A"]],
          "c",
          "Each key moves to the next point clockwise, and with one point per host that is always C. Virtual nodes spread the load instead."
        )}
      </div>`;

    bind(root, state, render, {
      pred: (v) => {
        state.pred = String(v);
        state.mode = "ring";
        state.event = "fail";
      },
    });
  }

  render();
});

import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for this module */
function detent(attr, items, current, cls = "is-active") {
  return `<div class="detent-group">${items
    .map(
      ([val, label, disabled]) =>
        `<button type="button" data-${attr}="${esc(val)}" class="${String(current) === String(val) ? cls : ""}"${
          disabled ? " disabled" : ""
        }>${esc(label)}</button>`
    )
    .join("")}</div>`;
}

function predictBar(prompt, options, picked, correct, verdict) {
  return `
    <div class="predict-bar">
      <div class="predict-row">
        <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
        <div class="detent-group">
          ${options
            .map(
              ([val, label]) =>
                `<button type="button" data-pred="${esc(val)}" class="${
                  picked === val ? (val === correct ? "is-active" : "is-rubric") : ""
                }">${esc(label)}</button>`
            )
            .join("")}
        </div>
      </div>
      ${
        picked
          ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${
              picked === correct ? "Correct — " : "Not quite — "
            }</strong>${verdict}</div>`
          : ""
      }
    </div>`;
}

const T = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${
    o.bold ? ' font-weight="600"' : ""
  } fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;

const R = (x, y, w, h, o = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${
    o.sw || 1
  }"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>`;

function marker(id, color) {
  return `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
    <path d="M0 1L7 4L0 7" fill="none" stroke="${color}" stroke-width="1.5"/></marker>`;
}

/* =========================================================================
   Plate 04.03A — Split 0x00403a7c, look up the PTE, check its bits
   ========================================================================= */
const ACCESSES = [
  ["load", "Load"],
  ["store", "Store"],
  ["fetch", "Instruction fetch"],
];
const PTE_BITS = [
  ["present", "Present"],
  ["writable", "Writable"],
  ["user", "User-accessible"],
  ["nx", "No-execute"],
];

function pteVerdict(acc, bits) {
  if (!bits.present) return { ok: false, why: "not present", note: "Present is 0: the page is not in RAM yet, or was never mapped. The MMU raises a page fault on any access." };
  if (!bits.user) return { ok: false, why: "user access to kernel page", note: "User-accessible is 0 and the CPU is in user mode. This is how the kernel's half of the address space stays unreadable." };
  if (acc === "store" && !bits.writable) return { ok: false, why: "write to read-only page", note: "Writable is 0 and this is a store. The kernel decides what that means: a bug (<code>SIGSEGV</code>), or a page it left read-only on purpose, such as copy-on-write." };
  if (acc === "fetch" && bits.nx) return { ok: false, why: "execute from no-execute page", note: "No-execute is set and the CPU tried to fetch an instruction here, as an exploit jumping into a stack buffer would." };
  return { ok: true, why: "", note: "Every bit allows this access. The frame number replaces the VPN and the offset is copied through unchanged." };
}

registerWidget("os-02-01-translate", (root) => {
  const state = { acc: "load", bits: { present: true, writable: true, user: true, nx: true }, predicted: null };

  function render() {
    const v = pteVerdict(state.acc, state.bits);
    const vdig = "00403a7c".split("");
    const pdig = "1f2a7c".split("");

    const vCells = vdig
      .map((d, k) => {
        const off = k >= 5;
        return `${R(90 + k * 40, 22, 36, 36, { fill: off ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: off ? "var(--rubric)" : "var(--ink)" })}
          ${T(108 + k * 40, 45, d, { size: 14, bold: true, anchor: "middle" })}`;
      })
      .join("");
    const pCells = pdig
      .map((d, k) => {
        const off = k >= 3;
        const x = 170 + k * 40;
        return `${R(x, 156, 36, 36, {
          fill: !v.ok ? "var(--bone-recessed)" : off ? "var(--rubric-soft)" : "var(--ok-soft)",
          stroke: !v.ok ? "var(--rule)" : off ? "var(--rubric)" : "var(--ok)",
          dash: !v.ok,
        })}
          ${T(x + 18, 179, v.ok ? d : "?", { size: 14, bold: true, anchor: "middle", fill: v.ok ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");
    const bitCells = PTE_BITS.map(([k, l], i) => {
      const on = state.bits[k];
      const short = { present: "P", writable: "W", user: "U", nx: "NX" }[k];
      return `${R(468 + i * 66, 74, 60, 26, { fill: on ? "var(--bone)" : "var(--bone-recessed)" })}
        ${T(498 + i * 66, 92, `${short}=${on ? 1 : 0}`, { size: 10.5, bold: on, anchor: "middle", fill: on ? "var(--ink)" : "var(--slate)" })}`;
    }).join("");

    const svg = `
      <svg viewBox="0 0 760 236" role="img" aria-label="Virtual address split into VPN and offset, PTE lookup, permission check, physical address">
        <defs>${marker("os-02-01-translate-arr", "var(--ink-2)")}</defs>
        ${T(16, 45, "virtual", { size: 10, fill: "var(--slate)" })}
        ${vCells}
        ${T(188, 76, "VPN 0x00403", { size: 10.5, bold: true, anchor: "middle" })}
        ${T(348, 76, "offset 0xa7c", { size: 10.5, bold: true, anchor: "middle", fill: "var(--rubric)" })}
        <path d="M410 40 L452 40" stroke="var(--ink-2)" stroke-width="1.3" marker-end="url(#os-02-01-translate-arr)"/>

        ${R(458, 14, 286, 96, { stroke: "var(--ink)" })}
        ${T(468, 34, "PTE for VPN 0x00403", { size: 10, fill: "var(--slate)" })}
        ${T(468, 58, "PFN 0x1f2", { size: 12, bold: true })}
        ${bitCells}

        ${R(458, 130, 286, 62, {
          fill: v.ok ? "var(--ok-soft)" : "var(--rubric-soft)",
          stroke: v.ok ? "var(--ok)" : "var(--rubric)",
          sw: 1.4,
        })}
        ${T(470, 152, `check: ${state.acc}, user mode`, { size: 10, fill: "var(--slate)" })}
        ${T(470, 176, v.ok ? "allowed → 0x1f2a7c" : `page fault: ${v.why}`, { bold: true, fill: v.ok ? "var(--ok)" : "var(--rubric)" })}

        <path d="M348 82 L348 150" stroke="var(--rubric)" stroke-width="1.3" stroke-dasharray="${v.ok ? "0" : "4 3"}" marker-end="url(#os-02-01-translate-arr)"/>
        ${T(356, 106, "copied", { size: 9.5, fill: "var(--slate)" })}
        <path d="M500 110 L500 122 L228 122 L228 150" fill="none" stroke="var(--ok)" stroke-width="1.3" stroke-dasharray="${
          v.ok ? "0" : "4 3"
        }" marker-end="url(#os-02-01-translate-arr)"/>
        ${T(236, 140, "PFN", { size: 9.5, fill: "var(--slate)" })}
        ${T(16, 179, "physical", { size: 10, fill: "var(--slate)" })}
        ${pCells}
        ${T(230, 214, "PFN 0x1f2 followed by offset 0xa7c", { size: 10, anchor: "middle", fill: v.ok ? "var(--ink-2)" : "var(--slate)" })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.03A</span>
            <h4 class="lab-title">Translating 0x00403a7c Through One PTE</h4>
          </div>
          ${detent("acc", ACCESSES, state.acc)}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            ${PTE_BITS.map(
              ([k, l]) => `<label class="lab-toggle"><input type="checkbox" data-bit="${k}" ${state.bits[k] ? "checked" : ""}>${esc(l)}</label>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${v.ok ? "is-ok" : "is-bad"}">${v.note}${
      v.ok ? "" : " The kernel either fixes the PTE and retries the instruction, or sends <code>SIGSEGV</code>."
    }</div>
        </div>
        ${predictBar(
          "With 4 KB pages, VPN <code>0x00403</code> maps to PFN <code>0x1f2</code>. Where does <code>0x00403a7c</code> land?",
          [
            ["a", "0x1f2a7c"],
            ["b", "0x1f2403"],
            ["c", "0x403a7c"],
          ],
          state.predicted,
          "a",
          "The low 12 bits, the last three hex digits <code>a7c</code>, are the offset and pass through. Only the page number is swapped: <code>0x1f2</code> followed by <code>a7c</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-acc]").forEach((b) =>
      b.addEventListener("click", () => {
        state.acc = b.dataset.acc;
        render();
      })
    );
    root.querySelectorAll("[data-bit]").forEach((el) =>
      el.addEventListener("change", (e) => {
        state.bits[el.dataset.bit] = e.target.checked;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.acc = "load";
        state.bits = { present: true, writable: true, user: true, nx: true };
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.03B — The four-level page walk, and where huge pages stop it
   ========================================================================= */
const WALK_ADDRS = [
  { id: "stack", label: "0x7f3a1c2d5e48 (stack)", hi: 0x7f3a, lo: 0x1c2d5e48 },
  { id: "low", label: "0x00403a7c", hi: 0, lo: 0x00403a7c },
];
const PAGE_SIZES = [
  { id: "4k", label: "4 KB pages", levels: 4, offBits: 12 },
  { id: "2m", label: "2 MB pages", levels: 3, offBits: 21 },
  { id: "1g", label: "1 GB pages", levels: 2, offBits: 30 },
];

function addrBig(a) {
  return (BigInt(a.hi) << 32n) | BigInt(a.lo);
}
function bitsOf(v, lo, n) {
  return Number((v >> BigInt(lo)) & ((1n << BigInt(n)) - 1n));
}

registerWidget("os-02-01-pagewalk", (root) => {
  const state = { addr: "stack", size: "4k", step: 0, tlbHit: false, predicted: null };

  function render() {
    const a = WALK_ADDRS.find((x) => x.id === state.addr);
    const ps = PAGE_SIZES.find((x) => x.id === state.size);
    const v = addrBig(a);
    const idx = [39, 30, 21, 12].map((s) => bitsOf(v, s, 9));
    const off = bitsOf(v, 0, ps.offBits);
    const offHex = "0x" + off.toString(16);
    const lastStep = ps.levels; // steps 0..levels-1 read tables, step levels = add offset
    const step = Math.min(state.step, lastStep);
    const hit = state.tlbHit;
    const reads = hit ? 0 : Math.min(step + 1, ps.levels);

    const names = ["Level 4", "Level 3", "Level 2", "Level 1"];
    const rowYs = idx.map((n) => 52 + Math.round((n / 511) * 84));
    const tables = names
      .map((nm, k) => {
        const x = 96 + k * 132;
        const used = k < ps.levels;
        const visited = !hit && used && k <= step;
        const cur = !hit && k === step && step < lastStep;
        const leaf = used && k === ps.levels - 1;
        const rowY = rowYs[k];
        return `${R(x, 30, 116, 128, {
          fill: !used || hit ? "var(--bone-recessed)" : "var(--bone-elevated)",
          stroke: cur ? "var(--rubric)" : visited ? "var(--ink)" : "var(--rule)",
          sw: cur ? 1.8 : 1,
          dash: !used || hit,
        })}
          ${T(x + 8, 46, nm, { size: 10, bold: true, fill: used && !hit ? "var(--ink)" : "var(--slate)" })}
          ${
            used && !hit
              ? `${R(x + 4, rowY, 108, 18, { fill: visited ? "var(--rubric-soft)" : "var(--bone)", stroke: visited ? "var(--rubric)" : "var(--rule)" })}
                 ${T(x + 10, rowY + 13, `[${idx[k]}]${leaf ? " → frame" : ""}`, { size: 10.5, bold: visited, fill: visited ? "var(--rubric)" : "var(--slate)" })}`
              : T(x + 8, 100, used ? "skipped" : "not used", { size: 10, fill: "var(--slate)" })
          }
          ${
            used && !hit
              ? `<path d="M${x + 112} ${rowY + 9} L${leaf ? 626 : x + 136} ${leaf ? 94 : rowYs[k + 1] + 9}" stroke="${
                  k < step ? "var(--rubric)" : "var(--rule-strong)"
                }" stroke-width="${k < step ? 1.6 : 1}" ${k < step ? "" : 'stroke-dasharray="3 3"'}/>`
              : ""
          }`;
      })
      .join("");

    const done = hit || step === lastStep;
    const svg = `
      <svg viewBox="0 0 780 214" role="img" aria-label="CR3, four page-table levels, and the physical frame">
        <defs>${marker("os-02-01-pagewalk-arr", "var(--rubric)")}</defs>
        ${R(12, 74, 64, 40, { stroke: !hit && step === 0 ? "var(--rubric)" : "var(--ink)" })}
        ${T(44, 98, "CR3", { size: 12, bold: true, anchor: "middle" })}
        <path d="M76 94 L92 94" stroke="var(--ink-2)" stroke-width="1.3" marker-end="url(#os-02-01-pagewalk-arr)"/>
        ${tables}
        ${R(626, 54, 144, 80, {
          fill: done ? "var(--ok-soft)" : "var(--bone)",
          stroke: done ? "var(--ok)" : "var(--rule)",
          sw: done ? 1.5 : 1,
          dash: !done,
        })}
        ${T(636, 74, `${ps.label.replace(" pages", "")} frame`, { size: 10, fill: "var(--slate)" })}
        ${T(636, 98, done ? "frame + offset" : "…", { bold: done })}
        ${T(636, 120, done ? offHex : "", { size: 10.5, fill: "var(--rubric)" })}
        ${
          hit
            ? `<path d="M44 114 L44 190 L698 190 L698 140" fill="none" stroke="var(--ok)" stroke-width="1.5" marker-end="url(#os-02-01-pagewalk-arr)"/>
               ${T(360, 180, "TLB hit: VPN → PTE, no table reads", { size: 10.5, bold: true, anchor: "middle", fill: "var(--ok)" })}`
            : T(360, 190, `extra memory reads so far: ${reads}`, { size: 10.5, anchor: "middle", fill: "var(--ink-2)" })
        }
      </svg>`;

    const groups = [
      ...idx.slice(0, ps.levels).map((n, k) => ({ range: `${47 - 9 * k}–${39 - 9 * k}`, val: String(n), lbl: `L${4 - k} index` })),
      { range: `${ps.offBits - 1}–0`, val: offHex, lbl: "offset" },
    ];
    const strip = groups
      .map(
        (g, k) =>
          `<div class="byte-cell${!hit && k === step ? " is-selected" : ""}"><span class="byte-addr">bits ${esc(g.range)}</span><span class="byte-hex">${esc(
            g.val
          )}</span><span class="byte-lbl">${esc(g.lbl)}</span></div>`
      )
      .join("");

    let note;
    if (hit) note = "The TLB already holds this page's translation, so no table is read. Only the offset is added.";
    else if (step < lastStep) {
      const lvl = 4 - step;
      const leaf = step === ps.levels - 1;
      note = `Read the level ${lvl} table${step === 0 ? " (its address is in CR3)" : ""} at index ${idx[step]}. ${
        leaf
          ? ps.levels === 4
            ? "This entry is the PTE: frame number plus permission bits."
            : `This entry maps a whole ${ps.label.replace(" pages", "")} page, so the walk stops here.`
          : "The entry holds the address of the next table down."
      }`;
    } else note = `Physical address = frame + ${offHex}. That took ${ps.levels} extra memory reads before the real access.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.03B</span>
            <h4 class="lab-title">Walking the Page-Table Tree</h4>
          </div>
          ${detent(
            "addr",
            WALK_ADDRS.map((x) => [x.id, x.label]),
            state.addr
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "size",
            PAGE_SIZES.map((x) => [x.id, x.label]),
            state.size
          )}
          ${detent(
            "nav",
            [
              ["prev", "Prev", hit || step === 0],
              ["next", "Next read", hit || step === lastStep],
              ["reset", "Reset"],
            ],
            ""
          )}
          <label class="lab-toggle"><input type="checkbox" data-tlb ${hit ? "checked" : ""}>TLB hit</label>
        </div>
        <div class="lab-body">
          <div class="byte-strip-wrap">
            <div class="byte-strip" style="grid-template-columns: repeat(${groups.length}, minmax(96px, 1fr)); min-width: ${groups.length * 96}px">${strip}</div>
          </div>
          <div class="svg-stage" style="margin-top: 12px">${svg}</div>
          <div class="plate-note ${hit || step === lastStep ? "is-ok" : ""}">${esc(note)}</div>
        </div>
        ${predictBar(
          "On a TLB miss with 4 KB pages, how many extra memory reads happen before the real access?",
          [
            ["1", "1"],
            ["4", "4"],
            ["512", "512"],
          ],
          state.predicted,
          "4",
          "One read per level: the level 4, 3, 2 and 1 tables. Each level is one 4 KB page of 512 entries indexed by 9 address bits."
        )}
      </div>`;

    root.querySelectorAll("[data-addr]").forEach((b) =>
      b.addEventListener("click", () => {
        state.addr = b.dataset.addr;
        render();
      })
    );
    root.querySelectorAll("[data-size]").forEach((b) =>
      b.addEventListener("click", () => {
        state.size = b.dataset.size;
        state.step = Math.min(state.step, PAGE_SIZES.find((x) => x.id === state.size).levels);
        render();
      })
    );
    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        const n = b.dataset.nav;
        if (n === "prev") state.step = Math.max(0, step - 1);
        else if (n === "next") state.step = Math.min(lastStep, step + 1);
        else state.step = 0;
        render();
      })
    );
    root.querySelector("[data-tlb]")?.addEventListener("change", (e) => {
      state.tlbHit = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.size = "4k";
        state.tlbHit = false;
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.03C — TLB reach against a working set
   ========================================================================= */
const TLB_ENTRIES = 1536;
const REACH_PAGES = [
  { id: "4k", label: "4 KB", mb: 4 / 1024 },
  { id: "2m", label: "2 MB", mb: 2 },
  { id: "1g", label: "1 GB", mb: 1024 },
];
const WORKING_SETS = [
  { id: "6m", label: "6 MB", mb: 6 },
  { id: "1g", label: "1 GB", mb: 1024 },
  { id: "50g", label: "50 GB hash index", mb: 51200 },
];

function fmtMB(mb) {
  if (mb >= 1024 * 1024) return `${+(mb / 1024 / 1024).toFixed(2)} TB`;
  if (mb >= 1024) return `${+(mb / 1024).toFixed(2)} GB`;
  return `${+mb.toFixed(2)} MB`;
}

registerWidget("os-02-01-tlbreach", (root) => {
  const state = { page: "4k", ws: "50g", predicted: null };

  function render() {
    const p = REACH_PAGES.find((x) => x.id === state.page);
    const w = WORKING_SETS.find((x) => x.id === state.ws);
    const reach = TLB_ENTRIES * p.mb;
    const cover = Math.min(1, reach / w.mb);
    const pct = cover >= 1 ? "100%" : cover >= 0.01 ? `${(cover * 100).toFixed(1)}%` : `${(cover * 100).toFixed(3)}%`;
    const X = (mb) => 150 + (Math.log2(mb) / 21) * 560;

    const svg = `
      <svg viewBox="0 0 780 160" role="img" aria-label="TLB reach and working set on a log scale">
        ${T(16, 44, "TLB reach", { size: 10.5, bold: true })}
        ${R(150, 26, (X(reach) - 150).toFixed(1), 28, { fill: cover >= 1 ? "var(--ok-soft)" : "var(--warn-soft)", stroke: cover >= 1 ? "var(--ok)" : "var(--warn)" })}
        ${T(X(reach) + 8, 45, fmtMB(reach), { size: 10.5, bold: true })}
        ${T(16, 94, "working set", { size: 10.5, bold: true })}
        ${R(150, 76, (X(w.mb) - 150).toFixed(1), 28, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}
        ${T(X(w.mb) + 8, 95, fmtMB(w.mb), { size: 10.5, bold: true })}
        <line x1="150" y1="126" x2="710" y2="126" stroke="var(--rule-strong)"/>
        ${[
          [1, "1 MB"],
          [1024, "1 GB"],
          [1024 * 1024, "1 TB"],
        ]
          .map(
            ([mb, l]) => `<line x1="${X(mb)}" y1="122" x2="${X(mb)}" y2="130" stroke="var(--rule-strong)"/>
            ${T(X(mb), 146, l, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`
          )
          .join("")}
      </svg>`;

    const note =
      cover >= 1
        ? "The whole working set fits in the TLB's reach: after warm-up, translations are effectively free."
        : `The TLB covers ${pct} of the working set. Random lookups land on an uncached page almost every time, and each one pays a page walk.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.03C</span>
            <h4 class="lab-title">TLB Reach and Huge Pages</h4>
          </div>
          ${detent(
            "page",
            REACH_PAGES.map((x) => [x.id, `${x.label} pages`]),
            state.page
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "ws",
            WORKING_SETS.map((x) => [x.id, x.label]),
            state.ws
          )}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>reach = 1,536 entries × ${esc(p.label)}</span>
            <span class="formula-result">${esc(fmtMB(reach))}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Pages in working set</div><div class="readout-v">${Math.ceil(w.mb / p.mb).toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Share covered by TLB</div><div class="readout-v ${cover >= 1 ? "is-ok" : cover >= 0.05 ? "is-warn" : "is-bad"}">${pct}</div></div>
          </div>
          <div class="plate-note ${cover >= 1 ? "is-ok" : "is-warn"}">${esc(note)}${
      p.id === "2m" ? " Transparent huge pages get there automatically, but the kernel may stall to compact 512 contiguous frames, and one touched byte becomes 2 MB resident." : ""
    }</div>
        </div>
        ${predictBar(
          "A TLB has 1,536 entries and pages are 4 KB. How much memory can it cover at once?",
          [
            ["6m", "6 MB"],
            ["1536k", "1.5 MB"],
            ["6g", "6 GB"],
          ],
          state.predicted,
          "6m",
          "Reach = entries × page size = 1,536 × 4 KB = 6,144 KB = 6 MB. A 2 MB page multiplies that by 512, to 3 GB."
        )}
      </div>`;

    root.querySelectorAll("[data-page]").forEach((b) =>
      b.addEventListener("click", () => {
        state.page = b.dataset.page;
        render();
      })
    );
    root.querySelectorAll("[data-ws]").forEach((b) =>
      b.addEventListener("click", () => {
        state.ws = b.dataset.ws;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.page = "4k";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.04A — Copy-on-write after fork, frame by frame
   ========================================================================= */
const COW_STEPS = [
  {
    label: "Before fork",
    parent: [[10, "RW"], [11, "RW"], [12, "RW"]],
    child: null,
    frames: { 10: "parent", 11: "parent", 12: "parent", 90: "free" },
    hot: [],
    note: "The parent alone maps pages 1–3 to frames 10, 11 and 12, all writable.",
    cls: "",
  },
  {
    label: "fork()",
    parent: [[10, "RO"], [11, "RO"], [12, "RO"]],
    child: [[10, "RO"], [11, "RO"], [12, "RO"]],
    frames: { 10: "parent + child", 11: "parent + child", 12: "parent + child", 90: "free" },
    hot: [10, 11, 12],
    note: "The kernel copies the page tables, not the pages, and marks every writable page read-only in both. Each frame now has two owners.",
    cls: "",
  },
  {
    label: "Parent writes page 1",
    parent: [[90, "RW"], [11, "RO"], [12, "RO"]],
    child: [[10, "RO"], [11, "RO"], [12, "RO"]],
    frames: { 10: "child", 11: "parent + child", 12: "parent + child", 90: "parent's copy" },
    hot: [90],
    note: "The store faults (write to read-only). The kernel sees a COW page, copies that one 4 KB page into frame 90, and points the parent's PTE at the copy, now writable.",
    cls: "is-warn",
  },
  {
    label: "Child writes page 1",
    parent: [[90, "RW"], [11, "RO"], [12, "RO"]],
    child: [[10, "RW"], [11, "RO"], [12, "RO"]],
    frames: { 10: "child alone", 11: "parent + child", 12: "parent + child", 90: "parent's copy" },
    hot: [10],
    note: "The child faults too, but it is now frame 10's only owner. Nothing is left to protect, so the kernel flips the mapping to writable with no copy.",
    cls: "is-ok",
  },
];
const FRAME_Y = { 10: 34, 11: 82, 12: 130, 90: 178 };
const REWRITE = [0, 20, 50, 100];

registerWidget("os-02-02-cow", (root) => {
  const state = { step: 0, rewrite: 20, thp: false, predicted: null };

  function render() {
    const s = COW_STEPS[state.step];
    const pteRows = (ptes, x, side) =>
      ptes
        .map(([f, perm], k) => {
          const y = 46 + k * 48;
          const changed = state.step > 0 && COW_STEPS[state.step - 1][side] && COW_STEPS[state.step - 1][side][k].join() !== [f, perm].join();
          const fx = side === "parent" ? 300 : 460;
          return `${R(x, y, 200, 34, { fill: changed ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: changed ? "var(--rubric)" : "var(--rule-strong)" })}
            ${T(x + 10, y + 22, `page ${k + 1} → frame ${f}`, { size: 10.5, bold: changed })}
            ${T(x + 190, y + 22, perm, { size: 10.5, bold: true, anchor: "end", fill: perm === "RW" ? "var(--ok)" : "var(--warn)" })}
            <path d="M${side === "parent" ? x + 200 : x} ${y + 17} L${fx} ${FRAME_Y[f] + 17}" stroke="${changed ? "var(--rubric)" : "var(--slate)"}" stroke-width="${
            changed ? 1.6 : 1
          }"/>`;
        })
        .join("");

    const frames = [10, 11, 12, 90]
      .map((f) => {
        const own = s.frames[f];
        const hot = s.hot.includes(f);
        return `${R(300, FRAME_Y[f], 160, 34, {
          fill: own === "free" ? "var(--bone)" : hot ? "var(--rubric-soft)" : "var(--bone-elevated)",
          stroke: hot ? "var(--rubric)" : own === "free" ? "var(--rule)" : "var(--ink)",
          dash: own === "free",
        })}
          ${T(310, FRAME_Y[f] + 15, `frame ${f}`, { size: 10, bold: true })}
          ${T(310, FRAME_Y[f] + 29, own, { size: 9.5, fill: own === "free" ? "var(--slate)" : "var(--ink-2)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 760 226" role="img" aria-label="Parent page table, physical frames 10 11 12 90, child page table">
        ${T(16, 30, "parent page table", { size: 10, bold: true, fill: "var(--slate)" })}
        ${pteRows(s.parent, 16, "parent")}
        ${T(300, 22, "physical frames", { size: 10, bold: true, fill: "var(--slate)" })}
        ${frames}
        ${T(544, 30, "child page table", { size: 10, bold: true, fill: "var(--slate)" })}
        ${s.child ? pteRows(s.child, 544, "child") : `${R(544, 46, 200, 130, { fill: "var(--bone)", stroke: "var(--rule)", dash: true })}${T(644, 116, "no child yet", { size: 10.5, anchor: "middle", fill: "var(--slate)" })}`}
      </svg>`;

    const peak = 10 + (state.rewrite / 100) * 10;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.04A</span>
            <h4 class="lab-title">Copy-on-Write: Who Owns Each Frame</h4>
          </div>
          ${detent(
            "st",
            COW_STEPS.map((x, k) => [k, x.label]),
            state.step
          )}
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${s.cls}">${esc(s.note)}</div>
        </div>
        <div class="lab-subbar">
          ${detent(
            "rw",
            REWRITE.map((r) => [r, `parent rewrites ${r}%`]),
            state.rewrite
          )}
          <label class="lab-toggle"><input type="checkbox" data-thp ${state.thp ? "checked" : ""}>Transparent huge pages</label>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>Redis fork of 10 GB: peak ≈ 10 + ${state.rewrite / 100} × 10 GB</span>
            <span class="formula-result">${peak} GB</span>
          </div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Copied by the parent</div><div class="readout-v">${peak - 10} GB</div></div>
            <div class="readout-cell"><div class="readout-k">One changed byte copies</div><div class="readout-v ${state.thp ? "is-bad" : "is-ok"}">${
      state.thp ? "2 MB (512× more)" : "4 KB"
    }</div></div>
          </div>
        </div>
        ${predictBar(
          "The parent already copied page 1 into frame 90. Now the child writes page 1. What does the kernel do?",
          [
            ["copy", "Copy frame 10 again"],
            ["flip", "Make frame 10 writable"],
            ["segv", "Send SIGSEGV"],
          ],
          state.predicted,
          "flip",
          "The child is frame 10's last owner, so there is nobody to protect. The kernel flips the PTE to writable without copying."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-rw]").forEach((b) =>
      b.addEventListener("click", () => {
        state.rewrite = Number(b.dataset.rw);
        render();
      })
    );
    root.querySelector("[data-thp]")?.addEventListener("change", (e) => {
      state.thp = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.04C — One fault, through the kernel's decision path
   ========================================================================= */
const FAULTS = [
  { id: "touch", label: "First touch of malloc'd page", kind: "zero", cost: "≈ 1 µs", type: "Minor" },
  { id: "cow", label: "Write to a COW page", kind: "cow", cost: "≈ 1 µs", type: "Minor" },
  { id: "cached", label: "mmap'd file page, cached", kind: "pc", cost: "≈ 1 µs", type: "Minor" },
  { id: "swap", label: "Swapped-out page", kind: "disk", cost: "10 µs – 10 ms", type: "Major" },
  { id: "uncached", label: "mmap'd file page, not cached", kind: "disk", cost: "10 µs – 10 ms", type: "Major" },
  { id: "text", label: "Store into the text segment", kind: "segv", cost: "fatal", type: "Invalid" },
  { id: "wild", label: "Pointer to unmapped address", kind: "segv", cost: "fatal", type: "Invalid" },
];
const KIND_BOX = {
  zero: [20, "Minor: map zeroed frame"],
  cow: [206, "Minor: copy or flip RW"],
  disk: [392, "Major: read from storage"],
  pc: [578, "Minor: map cached frame"],
};

registerWidget("os-02-02-faultpath", (root) => {
  const state = { f: "touch", noFrame: false, predicted: null };

  function render() {
    const f = FAULTS.find((x) => x.id === state.f);
    const invalid = f.kind === "segv";
    const needsFrame = f.kind !== "pc" && !invalid;
    const oom = needsFrame && state.noFrame;
    const on = (c) => `stroke="${c ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="${c ? 1.7 : 1}"`;
    const box = (x, y, w, label, active, tone) =>
      `<rect x="${x}" y="${y}" width="${w}" height="36" fill="${
        active ? (tone === "bad" ? "var(--rubric-soft)" : tone === "ok" ? "var(--ok-soft)" : "var(--bone)") : "var(--bone-recessed)"
      }" ${on(active)}/>
      ${T(x + w / 2, y + 23, label, { size: 10.5, bold: active, anchor: "middle", fill: active ? "var(--ink)" : "var(--slate)" })}`;

    const kinds = Object.entries(KIND_BOX)
      .map(([k, [x, l]]) => box(x, 92, 176, l, f.kind === k, f.kind === "disk" ? "warn" : ""))
      .join("");

    const svg = `
      <svg viewBox="0 0 776 280" role="img" aria-label="Page fault decision path from access to retry, SIGSEGV or OOM kill">
        ${box(20, 16, 150, "load / store", true)}
        ${box(206, 16, 150, "PTE allows it? no", true)}
        ${box(392, 16, 176, "mapped, permitted?", true)}
        ${box(604, 16, 152, "SIGSEGV", invalid, "bad")}
        <line x1="170" y1="34" x2="206" y2="34" stroke="var(--rule-strong)"/>
        <line x1="356" y1="34" x2="392" y2="34" stroke="var(--rule-strong)"/>
        <line x1="568" y1="34" x2="604" y2="34" ${on(invalid)}/>
        ${T(586, 28, "no", { size: 9.5, anchor: "middle", fill: "var(--slate)" })}
        <path d="M480 52 L480 72 L108 72 L108 92 M294 72 L294 92 M480 72 L480 92 M666 72 L666 92" fill="none" ${on(!invalid)}/>
        ${T(490, 68, "yes", { size: 9.5, fill: "var(--slate)" })}
        ${kinds}
        <path d="M108 128 L108 148 M294 128 L294 168 M480 128 L480 148 M108 148 L480 148" fill="none" ${on(needsFrame)}/>
        ${box(206, 168, 176, "free frame?", needsFrame)}
        ${box(20, 168, 150, "reclaim or OOM kill", oom, "bad")}
        <line x1="206" y1="186" x2="170" y2="186" ${on(oom)}/>
        ${T(188, 180, "no", { size: 9.5, anchor: "middle", fill: "var(--slate)" })}
        <path d="M294 204 L294 250 L392 250" fill="none" ${on(needsFrame && !oom)}/>
        ${T(302, 228, "yes", { size: 9.5, fill: "var(--slate)" })}
        <path d="M666 128 L666 232" fill="none" ${on(f.kind === "pc")}/>
        ${box(392, 232, 364, "fill PTE, retry the instruction", !invalid && !oom, "ok")}
      </svg>`;

    let note;
    let cls;
    if (invalid) {
      note = "No mapping covers the address, or the access breaks the region's permissions. The kernel sends <code>SIGSEGV</code>, fatal by default.";
      cls = "is-bad";
    } else if (oom) {
      note = "The kernel is mid-fault for memory it already promised under overcommit. It can't fail the old <code>malloc</code>, so it reclaims memory or the OOM killer sends some process <code>SIGKILL</code>, with no error and no cleanup.";
      cls = "is-bad";
    } else {
      note = {
        zero: "Demand paging: the frame is attached on first touch, never sooner. Touching all 262,144 pages of a 1 GB buffer costs about a quarter of a second.",
        cow: "The kernel copies the 4 KB page, or flips the PTE to writable if this process is the only owner left.",
        pc: "The page is already in the page cache, so the kernel points the PTE at that frame. No disk I/O.",
        disk: "The kernel starts disk I/O and puts the thread to sleep, then maps the page when it arrives.",
      }[f.kind];
      cls = f.kind === "disk" ? "is-warn" : "is-ok";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.04C</span>
            <h4 class="lab-title">Classifying a Page Fault</h4>
          </div>
          <label class="lab-toggle"><input type="checkbox" data-noframe ${state.noFrame ? "checked" : ""}>No free frame left</label>
        </div>
        <div class="lab-subbar">${detent(
          "f",
          FAULTS.map((x) => [x.id, x.label]),
          state.f
        )}</div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Fault type</div><div class="readout-v ${
              invalid ? "is-bad" : f.type === "Major" ? "is-warn" : "is-ok"
            }">${esc(f.type)}</div></div>
            <div class="readout-cell"><div class="readout-k">Cost</div><div class="readout-v">${esc(f.cost)}</div></div>
            <div class="readout-cell"><div class="readout-k">Outcome</div><div class="readout-v ${invalid || oom ? "is-bad" : ""}">${
      invalid ? "SIGSEGV" : oom ? "SIGKILL (some process)" : "instruction retried"
    }</div></div>
          </div>
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predictBar(
          "A process reads a page of an <code>mmap</code>'d file that is already in the page cache. Which kind of fault is it?",
          [
            ["minor", "Minor"],
            ["major", "Major"],
            ["invalid", "Invalid"],
          ],
          state.predicted,
          "minor",
          "The data is already in RAM, so the kernel only fills in the PTE to point at the cached frame. A major fault needs storage I/O."
        )}
      </div>`;

    root.querySelectorAll("[data-f]").forEach((b) =>
      b.addEventListener("click", () => {
        state.f = b.dataset.f;
        render();
      })
    );
    root.querySelector("[data-noframe]")?.addEventListener("change", (e) => {
      state.noFrame = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.f = "cached";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.04B — Summing RSS vs summing PSS across forked workers
   ========================================================================= */
const WORKER_COUNTS = [1, 5, 20];
const SHARED_GB = 1;
const PRIVATE_GB = 0.2;
const RAM_GB = 16;

registerWidget("os-02-02-pss", (root) => {
  const state = { n: 20, predicted: null };

  function render() {
    const n = state.n;
    const rssSum = n * (SHARED_GB + PRIVATE_GB);
    const pssSum = n * PRIVATE_GB + SHARED_GB;
    const scale = 560 / 25;
    const g = (v) => `${+v.toFixed(2)} GB`;

    const bar = (y, label, v, tone) => `
      ${T(16, y + 19, label, { size: 10.5, bold: true })}
      ${R(150, y, (v * scale).toFixed(1), 28, {
        fill: tone === "bad" ? "var(--rubric-soft)" : "var(--ok-soft)",
        stroke: tone === "bad" ? "var(--rubric)" : "var(--ok)",
      })}
      ${T(158 + v * scale, y + 19, g(v), { size: 10.5, bold: true })}`;

    const svg = `
      <svg viewBox="0 0 780 150" role="img" aria-label="Sum of RSS and sum of PSS against 16 GB of RAM">
        ${bar(20, "sum of RSS", rssSum, rssSum > RAM_GB ? "bad" : "ok")}
        ${bar(68, "sum of PSS", pssSum, "ok")}
        <line x1="${150 + RAM_GB * scale}" y1="10" x2="${150 + RAM_GB * scale}" y2="112" stroke="var(--ink)" stroke-dasharray="5 3"/>
        ${T(150 + RAM_GB * scale, 132, "16 GB RAM", { size: 10, anchor: "middle", fill: "var(--ink-2)" })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.04B</span>
            <h4 class="lab-title">RSS Double-Counts What Workers Share</h4>
          </div>
          ${detent(
            "n",
            WORKER_COUNTS.map((c) => [c, `${c} worker${c > 1 ? "s" : ""}`]),
            n
          )}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>each worker: 1 GB shared + 0.2 GB private · PSS charges 1 GB / ${n}</span>
            <span class="formula-result">${g(PRIVATE_GB + SHARED_GB / n)} per worker</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">RSS per worker (top)</div><div class="readout-v">1.2 GB</div></div>
            <div class="readout-cell"><div class="readout-k">Shared part per worker (PSS)</div><div class="readout-v">${Math.round((SHARED_GB / n) * 1000)} MB</div></div>
            <div class="readout-cell"><div class="readout-k">RSS overcount</div><div class="readout-v ${n > 1 ? "is-bad" : ""}">${g(rssSum - pssSum)}</div></div>
          </div>
          <div class="plate-note ${rssSum > RAM_GB ? "is-warn" : ""}">${
      n === 1
        ? "With one process, RSS and PSS agree: nobody else maps the shared pages."
        : `RSS counts the shared 1 GB in full in every worker, so the sum counts it ${n} times. PSS splits each shared page among its ${n} sharers, so its sum matches real usage.`
    }</div>
        </div>
        ${predictBar(
          "Twenty workers each show 1.2 GB RSS, and they share 1 GB. By how much does the RSS sum overstate real usage?",
          [
            ["0", "0 GB"],
            ["19", "19 GB"],
            ["23", "23 GB"],
          ],
          state.predicted,
          "19",
          "The shared 1 GB is real once but counted 20 times: 24 GB summed vs 5 GB used, an overcount of 19 GB."
        )}
      </div>`;

    root.querySelectorAll("[data-n]").forEach((b) =>
      b.addEventListener("click", () => {
        state.n = Number(b.dataset.n);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.n = 20;
        render();
      })
    );
  }

  render();
});

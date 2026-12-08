import { registerWidget, esc } from "./widget_core.js";

/* =========================================================================
   Plate 01.02A — Address-Of (&) and Dereference (*) Live Arrow
   ========================================================================= */
const DEREF_STEPS = [
  { label: "1. int x = 42;", xVal: "42", pVal: "—", arrow: false, write: false, note: "Stores 42 into x's 4 bytes at address 0x1000." },
  { label: "2. int* p = &x;", xVal: "42", pVal: "0x1000", arrow: true, write: false, note: "&x evaluates to 0x1000 and stores that 8-byte address inside p at 0x2000." },
  { label: "3. *p = 7;", xVal: "7", pVal: "0x1000", arrow: true, write: true, note: "CPU reads 0x1000 out of p, jumps to 0x1000, and overwrites x from 42 to 7." },
];

registerWidget("cpp-01-deref", (root) => {
  const state = { step: 0 };

  function render() {
    const s = DEREF_STEPS[state.step];
    const svg = `
      <svg viewBox="0 0 680 128" role="img" aria-label="Pointer p at 0x2000 pointing to x at 0x1000">
        <defs>
          <marker id="cpp-arr-deref" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>

        <!-- x box at 0x1000 -->
        <rect x="28" y="24" width="210" height="80" fill="${s.write ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${s.write ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.2"/>
        <text x="42" y="44" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">0x1000 · x (int, 4 bytes)</text>
        <text x="133" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="24" font-weight="600" fill="${s.write ? "var(--rubric)" : "var(--ink)"}">${s.xVal}</text>

        <!-- p box at 0x2000 -->
        <rect x="442" y="24" width="210" height="80" fill="${state.step === 1 ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${state.step === 1 ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.2"/>
        <text x="456" y="44" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">0x2000 · p (int*, 8 bytes)</text>
        <text x="547" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="20" font-weight="600" fill="var(--ink)">${s.pVal}</text>

        <!-- Pointer arrow from p to x -->
        ${
          s.arrow
            ? `<path d="M442 64 L246 64" fill="none" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#cpp-arr-deref)"/>
               <text x="342" y="54" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--rubric)">${s.write ? "*p writes 7" : "points to 0x1000"}</text>`
            : `<text x="340" y="68" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">p not created yet</text>`
        }
      </svg>
    `;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.02A</span>
            <h4 class="lab-title">Address-Of (&amp;) and Dereference (*)</h4>
          </div>
          <div class="detent-group">
            ${DEREF_STEPS.map(
              (st, i) => `<button type="button" data-ds="${i}" class="${state.step === i ? "is-active" : ""}">${esc(st.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note">${esc(s.note)}</div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-ds]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.ds);
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 01.02B — Byte-Addressed Array & Pointer Arithmetic Stride
   ========================================================================= */
const RAW_BYTES = [
  0x0a, 0x00, 0x00, 0x00,
  0x14, 0x00, 0x00, 0x00,
  0x1e, 0x00, 0x00, 0x00,
  0x28, 0x00, 0x00, 0x00,
  null, null, null, null,
];

const TYPES = [
  { id: "char", label: "char*", size: 1 },
  { id: "int16", label: "int16_t*", size: 2 },
  { id: "int32", label: "int32_t*", size: 4 },
  { id: "uint64", label: "uint64_t*", size: 8 },
];

function hexByte(b) {
  return b === null ? "??" : b.toString(16).padStart(2, "0");
}

function readLE(offset, size) {
  if (offset + size > 16) return null;
  let val = 0n;
  for (let i = 0; i < size; i++) val |= BigInt(RAW_BYTES[offset + i]) << BigInt(i * 8);
  return val.toString();
}

registerWidget("cpp-01-pointer-stride", (root) => {
  const state = { typeId: "int32", k: 0, byteCast: false, predicted: null };

  function render() {
    const t = state.byteCast
      ? { id: "char", label: "reinterpret_cast<char*>(a)", size: 1 }
      : TYPES.find((x) => x.id === state.typeId);

    const base = 0x1000;
    const byteOffset = state.k * t.size;
    const addrHex = "0x" + (base + byteOffset).toString(16);
    const isEnd = byteOffset === 16;
    const isOOB = byteOffset > 16;

    const status = isOOB
      ? { cls: "is-bad", text: "UB even to form (past end)" }
      : isEnd
      ? { cls: "is-warn", text: "One-past-the-end: valid to compare, UB to dereference" }
      : { cls: "is-ok", text: `Valid element · *p = ${readLE(byteOffset, t.size)}` };

    const maxK = Math.min(5, Math.ceil(16 / t.size) + 1);
    const kButtons = [];
    for (let i = 0; i <= maxK; i++) {
      const off = i * t.size;
      const suffix = off === 16 ? " (end)" : off > 16 ? " (OOB)" : "";
      kButtons.push({ i, label: `+${i}${suffix}` });
    }

    const cellsHTML = RAW_BYTES.map((b, idx) => {
      const cellAddr = (base + idx).toString(16);
      const isPast = idx >= 16;
      const inSel = !isEnd && !isOOB && idx >= byteOffset && idx < byteOffset + t.size;
      const isEndCell = isEnd && idx === 16;
      const isOOBCell = isOOB && idx === Math.min(byteOffset, 19);
      const isElemEnd = (idx + 1) % t.size === 0;

      let lbl = "";
      if (idx === byteOffset) lbl = "p";
      else if (idx === 16) lbl = "end";
      else if (state.typeId === "int32" && !state.byteCast && idx % 4 === 0 && idx < 16) lbl = `a[${idx / 4}]`;

      const cls = [
        "byte-cell",
        isElemEnd ? "is-elem-end" : "",
        isPast ? "is-past-array" : "",
        inSel ? "is-selected" : "",
        isEndCell ? "is-end-marker" : "",
        isOOBCell ? "is-oob" : "",
      ]
        .filter(Boolean)
        .join(" ");

      return `<div class="${cls}">
        <span class="byte-addr">${cellAddr.slice(-2)}</span>
        <span class="byte-hex">${hexByte(b)}</span>
        <span class="byte-lbl">${lbl}</span>
      </div>`;
    }).join("");

    const pOk = state.predicted === "100c";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.02B</span>
            <h4 class="lab-title">Pointer Arithmetic Scaled by sizeof(T)</h4>
          </div>
          <div class="detent-group">
            ${TYPES.map(
              (x) =>
                `<button type="button" data-type="${x.id}" class="${
                  !state.byteCast && state.typeId === x.id ? "is-active" : ""
                }">${esc(x.label)} (${x.size}B)</button>`
            ).join("")}
          </div>
        </div>

        <div class="lab-subbar">
          <div class="detent-group">
            ${kButtons
              .map((b) => `<button type="button" data-k="${b.i}" class="${state.k === b.i ? "is-active" : ""}">${esc(b.label)}</button>`)
              .join("")}
          </div>
          <label class="lab-toggle">
            <input type="checkbox" data-bytecast ${state.byteCast ? "checked" : ""}>
            reinterpret_cast&lt;char*&gt;(a) byte stride
          </label>
        </div>

        <div class="lab-body">
          <div class="formula-banner">
            <span>addr(${esc(t.label)} + ${state.k}) = 0x1000 + ${state.k} × ${t.size} (0x${byteOffset.toString(16)})</span>
            <span class="formula-result">${addrHex}</span>
          </div>
          <div class="byte-strip-wrap">
            <div class="byte-strip">${cellsHTML}</div>
          </div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Expression</div><div class="readout-v">${state.byteCast ? `reinterpret_cast&lt;char*&gt;(a) + ${state.k}` : `a + ${state.k}`}</div></div>
            <div class="readout-cell"><div class="readout-k">Stride</div><div class="readout-v">${t.size} byte${t.size === 1 ? "" : "s"}</div></div>
            <div class="readout-cell"><div class="readout-k">Status</div><div class="readout-v ${status.cls}">${esc(status.text)}</div></div>
          </div>
        </div>

        <div class="predict-bar">
          <div class="predict-row">
            <div class="predict-prompt"><strong>Predict</strong>Given <code>int32_t a[4]</code> at <code>0x1000</code>, what address is <code>a + 3</code>?</div>
            <div class="detent-group">
              <button type="button" data-pred="1003" class="${state.predicted === "1003" ? "is-rubric" : ""}">0x1003</button>
              <button type="button" data-pred="100c" class="${state.predicted === "100c" ? "is-active" : ""}">0x100c</button>
              <button type="button" data-pred="1012" class="${state.predicted === "1012" ? "is-rubric" : ""}">0x1012</button>
            </div>
          </div>
          ${
            state.predicted
              ? `<div class="predict-verdict ${pOk ? "is-ok" : "is-bad"}"><strong>${
                  pOk ? "Correct — " : "Not quite — "
                }</strong><code>0x1000 + 3 × 4 = 0x1000 + 12 = 0x100c</code>.</div>`
              : ""
          }
        </div>
      </div>
    `;

    root.querySelectorAll("[data-type]").forEach((b) =>
      b.addEventListener("click", () => {
        state.byteCast = false;
        state.typeId = b.dataset.type;
        state.k = Math.min(state.k, Math.ceil(16 / TYPES.find((x) => x.id === state.typeId).size));
        render();
      })
    );
    root.querySelectorAll("[data-k]").forEach((b) =>
      b.addEventListener("click", () => {
        state.k = Number(b.dataset.k);
        render();
      })
    );
    root.querySelector("[data-bytecast]")?.addEventListener("change", (e) => {
      state.byteCast = e.target.checked;
      state.k = state.byteCast ? 1 : 0;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.byteCast = false;
        state.typeId = "int32";
        state.k = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 01.02C — T* vs. T** and r = b vs. p = &b (Live SVG Arrows)
   ========================================================================= */
registerWidget("cpp-01-pointer-ref", (root) => {
  const state = {
    mode: "ref", // "ref" | "tpp"
    refAct: "init", // "init" | "ref_assign" | "ptr_rebind"
    tppStep: 0, // 0: init | 1: bad_clear(ptr) | 2: good_clear(&ptr)
    predicted: null,
  };

  function renderRefSVG() {
    const aVal = state.refAct === "ref_assign" ? "20" : "10";
    const pToB = state.refAct === "ptr_rebind";
    const aMut = state.refAct === "ref_assign";
    return `
      <svg viewBox="0 0 680 184" role="img" aria-label="Reference alias vs pointer re-binding">
        <defs>
          <marker id="cpp-arr-pr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>

        <!-- Variable a -->
        <rect x="440" y="18" width="212" height="62" fill="${aMut ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${aMut ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.2"/>
        <text x="454" y="37" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">0x1000 · int a</text>
        <text x="546" y="66" text-anchor="middle" font-family="var(--font-mono)" font-size="20" font-weight="600" fill="${aMut ? "var(--rubric)" : "var(--ink)"}">${aVal}</text>

        <!-- Variable b -->
        <rect x="440" y="104" width="212" height="62" fill="${pToB ? "var(--ok-soft)" : "var(--bone-elevated)"}" stroke="${pToB ? "var(--ok)" : "var(--ink)"}" stroke-width="1.2"/>
        <text x="454" y="123" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">0x1004 · int b</text>
        <text x="546" y="152" text-anchor="middle" font-family="var(--font-mono)" font-size="20" font-weight="600" fill="var(--ink)">20</text>

        <!-- Reference r -->
        <rect x="24" y="18" width="212" height="62" fill="var(--bone-recessed)" stroke="var(--ok)" stroke-width="1.2"/>
        <text x="38" y="37" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ok)">int&amp; r  (permanent alias)</text>
        <text x="38" y="62" font-family="var(--font-mono)" font-size="12" fill="var(--ink)">bound to a forever</text>
        <!-- Welded double line r === a -->
        <line x1="236" y1="45" x2="440" y2="45" stroke="var(--ok)" stroke-width="1.3"/>
        <line x1="236" y1="51" x2="440" y2="51" stroke="var(--ok)" stroke-width="1.3"/>
        <text x="338" y="37" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ok)">${aMut ? "r = b writes 20 into a" : "cannot re-bind"}</text>

        <!-- Pointer p -->
        <rect x="24" y="104" width="212" height="62" fill="${pToB ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${pToB ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.2"/>
        <text x="38" y="123" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">0x2000 · int* p</text>
        <text x="130" y="152" text-anchor="middle" font-family="var(--font-mono)" font-size="16" font-weight="600" fill="var(--ink)">${pToB ? "0x1004" : "0x1000"}</text>

        <!-- Arrow from p -->
        ${
          pToB
            ? `<path d="M236 135 L432 135" fill="none" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#cpp-arr-pr)"/>
               <text x="338" y="126" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">re-pointed to b</text>`
            : `<path d="M236 135 L330 135 L330 64 L432 64" fill="none" stroke="var(--rubric)" stroke-width="1.5" marker-end="url(#cpp-arr-pr)"/>
               <text x="338" y="154" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">points to a</text>`
        }
      </svg>
    `;
  }

  function renderTppSVG() {
    const st = state.tppStep;
    const ptrNull = st === 2;
    const badDone = st === 1;
    return `
      <svg viewBox="0 0 680 170" role="img" aria-label="bad_clear vs good_clear double pointer diagram">
        <defs>
          <marker id="cpp-arr-tpp" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
          <marker id="cpp-arr-tpp-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/>
          </marker>
        </defs>

        <!-- callee::p -->
        <rect x="14" y="42" width="184" height="76" fill="${st > 0 ? "var(--bone-elevated)" : "var(--bone)"}" stroke="${st > 0 ? "var(--ink)" : "var(--rule)"}" stroke-width="1.1" ${st === 0 ? 'stroke-dasharray="4 3"' : ""}/>
        <text x="26" y="62" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x1fc0 · callee::p</text>
        <text x="106" y="96" text-anchor="middle" font-family="var(--font-mono)" font-size="14" font-weight="600" fill="${badDone ? "var(--rubric)" : "var(--ink)"}">${st === 0 ? "—" : badDone ? "0x0 (copy!)" : "0x2000"}</text>

        <!-- main::ptr -->
        <rect x="248" y="42" width="184" height="76" fill="${ptrNull ? "var(--ok-soft)" : "var(--bone-elevated)"}" stroke="${ptrNull ? "var(--ok)" : "var(--ink)"}" stroke-width="1.2"/>
        <text x="260" y="62" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x2000 · main::ptr</text>
        <text x="340" y="96" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="600" fill="${ptrNull ? "var(--ok)" : "var(--ink)"}">${ptrNull ? "0x0 (nullptr)" : "0x1000"}</text>

        <!-- x -->
        <rect x="482" y="42" width="184" height="76" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
        <text x="494" y="62" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x1000 · int x</text>
        <text x="574" y="96" text-anchor="middle" font-family="var(--font-mono)" font-size="20" font-weight="600" fill="var(--ink)">5</text>

        <!-- Arrows -->
        ${
          ptrNull
            ? `<path d="M198 80 L240 80" fill="none" stroke="var(--ok)" stroke-width="1.6" marker-end="url(#cpp-arr-tpp-ok)"/>
               <text x="223" y="30" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ok)">*p = nullptr</text>
               <text x="457" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">detached</text>`
            : `<path d="M432 80 L474 80" fill="none" stroke="var(--rubric)" stroke-width="1.5" marker-end="url(#cpp-arr-tpp)"/>
               ${
                 badDone
                   ? `<text x="223" y="144" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--rubric)">bad_clear zeroed its copy at 0x1fc0 · main::ptr unchanged</text>`
                   : `<text x="340" y="144" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">main::ptr holds 0x1000 (&amp;x)</text>`
               }`
        }
        ${ptrNull ? `<text x="340" y="144" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ok)">good_clear(&amp;ptr) followed 0x2000 and cleared main::ptr</text>` : ""}
      </svg>
    `;
  }

  function render() {
    const pOk = state.predicted === "mutates";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.02C</span>
            <h4 class="lab-title">References vs. Pointers &amp; Double Pointers (T**)</h4>
          </div>
          <div class="detent-group">
            <button type="button" data-mode="ref" class="${state.mode === "ref" ? "is-active" : ""}">r = b vs p = &amp;b</button>
            <button type="button" data-mode="tpp" class="${state.mode === "tpp" ? "is-active" : ""}">T* vs T** (clear ptr)</button>
          </div>
        </div>

        <div class="lab-subbar">
          ${
            state.mode === "ref"
              ? `<div class="detent-group">
                  <button type="button" data-refact="init" class="${state.refAct === "init" ? "is-active" : ""}">Initial (a=10, b=20)</button>
                  <button type="button" data-refact="ref_assign" class="${state.refAct === "ref_assign" ? "is-active" : ""}">Run r = b</button>
                  <button type="button" data-refact="ptr_rebind" class="${state.refAct === "ptr_rebind" ? "is-active" : ""}">Run p = &amp;b</button>
                </div>`
              : `<div class="detent-group">
                  <button type="button" data-tpp="0" class="${state.tppStep === 0 ? "is-active" : ""}">1. Initial</button>
                  <button type="button" data-tpp="1" class="${state.tppStep === 1 ? "is-active" : ""}">2. bad_clear(ptr)</button>
                  <button type="button" data-tpp="2" class="${state.tppStep === 2 ? "is-active" : ""}">3. good_clear(&amp;ptr)</button>
                </div>`
          }
        </div>

        <div class="lab-body">
          <div class="svg-stage">${state.mode === "ref" ? renderRefSVG() : renderTppSVG()}</div>
        </div>

        <div class="predict-bar">
          <div class="predict-row">
            <div class="predict-prompt"><strong>Predict</strong>With <code>a = 10; b = 20; int&amp; r = a;</code>, what happens on <code>r = b;</code>?</div>
            <div class="detent-group">
              <button type="button" data-pred="mutates" class="${state.predicted === "mutates" ? "is-active" : ""}">a becomes 20, r stays on a</button>
              <button type="button" data-pred="rebinds" class="${state.predicted === "rebinds" ? "is-rubric" : ""}">r re-binds to b</button>
            </div>
          </div>
          ${
            state.predicted
              ? `<div class="predict-verdict ${pOk ? "is-ok" : "is-bad"}"><strong>${
                  pOk ? "Correct — " : "Not quite — "
                }</strong>References can never be rebound; <code>r = b</code> copies <code>20</code> into <code>a</code>.</div>`
              : ""
          }
        </div>
      </div>
    `;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        render();
      })
    );
    root.querySelectorAll("[data-refact]").forEach((b) =>
      b.addEventListener("click", () => {
        state.refAct = b.dataset.refact;
        render();
      })
    );
    root.querySelectorAll("[data-tpp]").forEach((b) =>
      b.addEventListener("click", () => {
        state.tppStep = Number(b.dataset.tpp);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "ref";
        state.refAct = "ref_assign";
        render();
      })
    );
  }

  render();
});

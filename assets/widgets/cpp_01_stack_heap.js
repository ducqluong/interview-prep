import { registerWidget, esc } from "./widget_core.js";

/* =========================================================================
   Plate 01.03A — Downward Stack Frames, rsp Movement & Dangling Pointer
   ========================================================================= */
const STACK_STEPS = [
  {
    label: "1. In read_token()",
    code: "int t = 5; return &t;  // t lives at 0x7fff0fd0",
    rspY: 184,
    rspAddr: "0x7fff0fd0",
    pVal: "waiting…",
    dangling: false,
    frameAlive: true,
    frameOwner: "read_token",
    slotVal: "int t = 5",
    overwritten: false,
    note: "read_token() pushed its frame downward: rsp = 0x7fff0fd0. Local variable t = 5 sits at 0x7fff0fd0.",
    noteCls: "",
  },
  {
    label: "2. After return &t",
    code: "int* p = read_token();  // p = 0x7fff0fd0 (DANGLING)",
    rspY: 46,
    rspAddr: "0x7fff0ff0",
    pVal: "0x7fff0fd0",
    dangling: true,
    frameAlive: false,
    frameOwner: "popped",
    slotVal: "still 5 (NOT wiped!)",
    overwritten: false,
    note: "Popping a frame only adds to rsp (1 instruction). The bytes at 0x7fff0fd0 still hold 5 until another call reuses that stack region.",
    noteCls: "is-warn",
  },
  {
    label: "3. log_value(999)",
    code: "int msg = 999;  // reuses exact address 0x7fff0fd0",
    rspY: 184,
    rspAddr: "0x7fff0fd0",
    pVal: "0x7fff0fd0",
    dangling: true,
    frameAlive: true,
    frameOwner: "log_value",
    slotVal: "int msg = 999 (OVERWROTE!)",
    overwritten: true,
    note: "log_value(999) drops rsp back to 0x7fff0fd0 and overwrites the stale 5 with 999.",
    noteCls: "is-bad",
  },
  {
    label: "4. return *p",
    code: "return *p;  // reads 0x7fff0fd0 → 999 (UB!)",
    rspY: 46,
    rspAddr: "0x7fff0ff0",
    pVal: "0x7fff0fd0",
    dangling: true,
    frameAlive: false,
    frameOwner: "popped",
    slotVal: "stale 999",
    overwritten: true,
    note: "Dereferencing p returns 999 instead of 5. AddressSanitizer traps this immediately as stack-use-after-return.",
    noteCls: "is-bad",
  },
];

registerWidget("cpp-01-stack-dangling", (root) => {
  const state = { step: 0, predicted: null };

  function render() {
    const s = STACK_STEPS[state.step];
    const pOk = state.predicted === "unchanged";

    const svg = `
      <svg viewBox="0 0 680 226" role="img" aria-label="Downward-growing stack frames and dangling pointer arrow">
        <defs>
          <marker id="cpp-arr-rsp" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/>
          </marker>
          <marker id="cpp-arr-dang" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>

        <!-- High -> Low direction indicator -->
        <text x="16" y="20" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">HIGH ADDR</text>
        <text x="16" y="216" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">LOW ADDR ↓</text>

        <!-- rsp live pointer on the left -->
        <rect x="14" y="${s.rspY - 12}" width="78" height="24" fill="var(--rubric)"/>
        <text x="53" y="${s.rspY + 4}" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--rubric-ink)">rsp</text>
        <line x1="92" y1="${s.rspY}" x2="128" y2="${s.rspY}" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#cpp-arr-rsp)"/>

        <!-- Stack slot 1: 0x7fff0ff0 (parse frame — always alive) -->
        <rect x="134" y="26" width="380" height="40" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1.2"/>
        <text x="146" y="50" font-family="var(--font-mono)" font-size="11" fill="var(--slate)">0x7fff0ff0</text>
        <text x="234" y="50" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">parse · int* p = ${esc(s.pVal)}</text>

        <!-- Stack slot 2: 0x7fff0fe8 -->
        <rect x="134" y="72" width="380" height="36" fill="${s.frameAlive ? "var(--bone-elevated)" : "var(--bone-recessed)"}" stroke="${s.frameAlive ? "var(--ink)" : "var(--slate)"}" stroke-width="1" ${s.frameAlive ? "" : 'stroke-dasharray="4 3"'}/>
        <text x="146" y="94" font-family="var(--font-mono)" font-size="11" fill="var(--slate)">0x7fff0fe8</text>
        <text x="234" y="94" font-family="var(--font-mono)" font-size="11" fill="${s.frameAlive ? "var(--ink-2)" : "var(--slate)"}">${esc(s.frameOwner)} · return address</text>

        <!-- Stack slot 3: 0x7fff0fe0 -->
        <rect x="134" y="114" width="380" height="36" fill="${s.frameAlive ? "var(--bone-elevated)" : "var(--bone-recessed)"}" stroke="${s.frameAlive ? "var(--ink)" : "var(--slate)"}" stroke-width="1" ${s.frameAlive ? "" : 'stroke-dasharray="4 3"'}/>
        <text x="146" y="136" font-family="var(--font-mono)" font-size="11" fill="var(--slate)">0x7fff0fe0</text>
        <text x="234" y="136" font-family="var(--font-mono)" font-size="11" fill="${s.frameAlive ? "var(--ink-2)" : "var(--slate)"}">${esc(s.frameOwner)} · saved rbp</text>

        <!-- Stack slot 4: 0x7fff0fd0 (the target!) -->
        <rect x="134" y="156" width="380" height="44" fill="${s.overwritten ? "var(--rubric-soft)" : s.frameAlive ? "var(--ok-soft)" : "var(--bone-recessed)"}" stroke="${s.overwritten ? "var(--rubric)" : s.frameAlive ? "var(--ok)" : "var(--slate)"}" stroke-width="1.2" ${s.frameAlive ? "" : 'stroke-dasharray="4 3"'}/>
        <text x="146" y="182" font-family="var(--font-mono)" font-size="11" fill="var(--slate)">0x7fff0fd0</text>
        <text x="234" y="182" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="${s.overwritten ? "var(--rubric)" : "var(--ink)"}">${esc(s.slotVal)}</text>

        <!-- Dangling arrow on right side from parse::p down to 0x7fff0fd0 -->
        ${
          s.dangling
            ? `<path d="M514 46 L562 46 L562 178 L522 178" fill="none" stroke="var(--rubric)" stroke-width="1.6" stroke-dasharray="5 3" marker-end="url(#cpp-arr-dang)"/>
               <text x="574" y="106" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--rubric)">DANGLING</text>
               <text x="574" y="122" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">p → 0x7fff0fd0</text>`
            : `<text x="530" y="182" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ok)">alive</text>`
        }
      </svg>
    `;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.03A</span>
            <h4 class="lab-title">Stack Pointer (rsp) &amp; Dangling Frame Overwrite</h4>
          </div>
          <div class="detent-group">
            ${STACK_STEPS.map(
              (st, i) => `<button type="button" data-st="${i}" class="${state.step === i ? "is-active" : ""}">${esc(st.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Executing</span>
            <span>${esc(s.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${s.noteCls}">${esc(s.note)}</div>
        </div>
        <div class="predict-bar">
          <div class="predict-row">
            <div class="predict-prompt"><strong>Predict</strong>Right after <code>read_token()</code> returns, what happens to the bytes at <code>0x7fff0fd0</code>?</div>
            <div class="detent-group">
              <button type="button" data-pred="zeroed" class="${state.predicted === "zeroed" ? "is-rubric" : ""}">CPU zeroes them</button>
              <button type="button" data-pred="unchanged" class="${state.predicted === "unchanged" ? "is-active" : ""}">Unchanged until reused</button>
              <button type="button" data-pred="unmapped" class="${state.predicted === "unmapped" ? "is-rubric" : ""}">OS unmaps page</button>
            </div>
          </div>
          ${
            state.predicted
              ? `<div class="predict-verdict ${pOk ? "is-ok" : "is-bad"}"><strong>${
                  pOk ? "Correct — " : "Not quite — "
                }</strong>Returning only moves <code>rsp</code>; the old value <code>5</code> lingers until <code>log_value(999)</code> overwrites that exact frame slot.</div>`
              : ""
          }
        </div>
      </div>
    `;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 01.03B — Heap Block Header (0x4ff8), Free List & Use-After-Free
   ========================================================================= */
const HEAP_STEPS = [
  "int* a = new int(10);",
  "int* b = a;",
  "delete a;",
  "int* c = new int(99);",
  "*b = 42;  // USE-AFTER-FREE!",
];

registerWidget("cpp-01-heap-uaf", (root) => {
  const state = { step: 0, skipC: false, asan: false, predicted: null };

  function render() {
    const st = state.step;
    const aAlive = st <= 1;
    const bExists = st >= 1;
    const bDangling = st >= 2;
    const cExists = st >= 3 && !state.skipC;
    const cAddr = state.asan ? "0x5040" : "0x5000";

    const inUse = st <= 1 || (st >= 3 && !state.skipC && !state.asan);
    let payloadText = "10";
    let payloadStroke = "var(--ok)";
    let payloadFill = "var(--ok-soft)";
    let note = "";
    let noteCls = "";

    if (st === 0) {
      note = "Allocator places an 8-byte header at 0x4ff8 (size=32, IN_USE=1), constructs int(10) at 0x5000, and returns 0x5000.";
    } else if (st === 1) {
      note = "b copies 0x5000. Both stack pointers a and b now alias the same heap chunk.";
    } else if (st === 2) {
      payloadText = state.asan ? "POISONED (quarantine)" : "free_list→next: 0x5080";
      payloadStroke = state.asan ? "var(--rubric)" : "var(--slate)";
      payloadFill = state.asan ? "var(--rubric-soft)" : "var(--bone-recessed)";
      note = state.asan
        ? "delete a reads header 0x4ff8, poisons 0x5000, and holds it in ASan quarantine so the next new() won't silently reuse it."
        : "delete a reads 8 bytes backward at 0x4ff8 for the block size, sets IN_USE=0, and stores the free-list pointer inside 0x5000. b is now dangling.";
      noteCls = "is-warn";
    } else if (st === 3) {
      if (state.skipC) {
        payloadText = state.asan ? "POISONED (quarantine)" : "free_list→next: 0x5080";
        payloadStroke = "var(--slate)";
        payloadFill = "var(--bone-recessed)";
        note = "Step 4 skipped: 0x5000 stays on the free list holding the allocator's intrusive next pointer.";
      } else if (state.asan) {
        payloadText = "POISONED (quarantine)";
        payloadStroke = "var(--rubric)";
        payloadFill = "var(--rubric-soft)";
        note = "ASan keeps 0x5000 quarantined, so c = new int(99) gets a brand-new chunk at 0x5040.";
        noteCls = "is-ok";
      } else {
        payloadText = "99  (owned by c)";
        note = "Allocator pops 0x5000 off the free list, hands it to c, and writes 99. Dangling pointer b still holds 0x5000.";
        noteCls = "is-warn";
      }
    } else if (st === 4) {
      if (state.asan) {
        payloadText = "TRAP: heap-use-after-free!";
        payloadStroke = "var(--rubric)";
        payloadFill = "var(--rubric-soft)";
        note = "ASan halts immediately on *b = 42: ERROR: AddressSanitizer: heap-use-after-free on 0x5000 (WRITE of size 4). c at 0x5040 is unharmed.";
        noteCls = "is-bad";
      } else if (state.skipC) {
        payloadText = "free_list→next = 0x2a (42)!";
        payloadStroke = "var(--rubric)";
        payloadFill = "var(--rubric-soft)";
        note = "Silent allocator corruption! Writing 42 through *b overwrote the free-list pointer—a later unrelated new() will crash dereferencing 0x2a.";
        noteCls = "is-bad";
      } else {
        payloadText = "42  (*c CORRUPTED!)";
        payloadStroke = "var(--rubric)";
        payloadFill = "var(--rubric-soft)";
        note = "Silent data corruption: *b = 42 overwrote c's live memory at 0x5000. Reading *c now returns 42 instead of 99.";
        noteCls = "is-bad";
      }
    }

    const svg = `
      <svg viewBox="0 0 680 206" role="img" aria-label="Heap chunk header, payload, and stack pointer arrows">
        <defs>
          <marker id="cpp-arr-h-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/>
          </marker>
          <marker id="cpp-arr-h-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>

        <!-- Stack pointers row -->
        <text x="16" y="22" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--slate)">STACK POINTERS</text>

        <rect x="16" y="30" width="150" height="40" fill="var(--bone-elevated)" stroke="${aAlive ? "var(--ok)" : "var(--rubric)"}" stroke-width="1.1"/>
        <text x="28" y="54" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">a = 0x5000 ${aAlive ? "" : "(dead)"}</text>

        <rect x="190" y="30" width="174" height="40" fill="${bExists ? "var(--bone-elevated)" : "var(--bone)"}" stroke="${bExists ? (bDangling ? "var(--rubric)" : "var(--ok)") : "var(--rule)"}" stroke-width="1.1" ${bExists ? "" : 'stroke-dasharray="4 3"'}/>
        <text x="202" y="54" font-family="var(--font-mono)" font-size="11.5" fill="${bExists ? "var(--ink)" : "var(--slate)"}">${bExists ? `b = 0x5000 ${bDangling ? "(dangling)" : ""}` : "b = —"}</text>

        <rect x="388" y="30" width="166" height="40" fill="${cExists ? "var(--ok-soft)" : "var(--bone)"}" stroke="${cExists ? "var(--ok)" : "var(--rule)"}" stroke-width="1.1" ${cExists ? "" : 'stroke-dasharray="4 3"'}/>
        <text x="400" y="54" font-family="var(--font-mono)" font-size="11.5" fill="${cExists ? "var(--ink)" : "var(--slate)"}">${cExists ? `c = ${cAddr}` : "c = —"}</text>

        <!-- Pointer arrows down to heap -->
        <path d="M91 70 L91 94 L276 94 L276 122" fill="none" stroke="${aAlive ? "var(--ok)" : "var(--rubric)"}" stroke-width="1.3" ${aAlive ? "" : 'stroke-dasharray="4 3"'} marker-end="url(#${aAlive ? "cpp-arr-h-ok" : "cpp-arr-h-bad"})"/>
        ${
          bExists
            ? `<path d="M277 70 L277 122" fill="none" stroke="${bDangling ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.6" ${bDangling ? 'stroke-dasharray="5 3"' : ""} marker-end="url(#${bDangling ? "cpp-arr-h-bad" : "cpp-arr-h-ok"})"/>`
            : ""
        }
        ${
          cExists && !state.asan
            ? `<path d="M471 70 L471 94 L320 94 L320 122" fill="none" stroke="var(--ok)" stroke-width="1.5" marker-end="url(#cpp-arr-h-ok)"/>`
            : cExists && state.asan
            ? `<path d="M471 70 L471 122" fill="none" stroke="var(--ok)" stroke-width="1.5" marker-end="url(#cpp-arr-h-ok)"/>`
            : ""
        }

        <!-- Heap blocks row -->
        <text x="16" y="116" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--slate)">HEAP MEMORY</text>

        ${
          state.asan
            ? `<rect x="16" y="128" width="24" height="58" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-dasharray="3 2"/>
               <text x="28" y="161" text-anchor="middle" font-family="var(--font-mono)" font-size="9" font-weight="600" fill="var(--rubric)">RZ</text>`
            : ""
        }

        <!-- 0x4ff8 Header -->
        <rect x="${state.asan ? 40 : 16}" y="128" width="164" height="58" fill="var(--bone-recessed)" stroke="var(--ink)" stroke-width="1.1"/>
        <text x="${state.asan ? 50 : 28}" y="148" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x4ff8 · HEADER (8B)</text>
        <text x="${state.asan ? 50 : 28}" y="170" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">size=32, IN_USE=${inUse ? 1 : 0}</text>

        <!-- 0x5000 Payload -->
        <rect x="${state.asan ? 204 : 180}" y="128" width="214" height="58" fill="${payloadFill}" stroke="${payloadStroke}" stroke-width="1.3"/>
        <text x="${state.asan ? 216 : 192}" y="148" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x5000 · PAYLOAD</text>
        <text x="${state.asan ? 216 : 192}" y="170" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">${esc(payloadText)}</text>

        ${
          state.asan
            ? `<rect x="418" y="128" width="24" height="58" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-dasharray="3 2"/>
               <text x="430" y="161" text-anchor="middle" font-family="var(--font-mono)" font-size="9" font-weight="600" fill="var(--rubric)">RZ</text>
               <rect x="454" y="128" width="210" height="58" fill="${cExists ? "var(--ok-soft)" : "var(--bone)"}" stroke="${cExists ? "var(--ok)" : "var(--rule)"}" stroke-width="1.1"/>
               <text x="466" y="148" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x5040 · FRESH CHUNK</text>
               <text x="466" y="170" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">${cExists ? "c · value = 99 (safe)" : "(unused)"}</text>`
            : `<rect x="424" y="128" width="240" height="58" fill="var(--bone-elevated)" stroke="var(--rule)" stroke-width="1"/>
               <text x="436" y="148" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">FREE LIST</text>
               <text x="436" y="170" font-family="var(--font-mono)" font-size="11" fill="${st === 4 && state.skipC ? "var(--rubric)" : "var(--ink-2)"}">${
                 st === 4 && state.skipC
                   ? "head → 0x5000 → 0x2a (BROKEN)"
                   : st === 2 || (st === 3 && state.skipC)
                   ? "head → 0x5000 → 0x5080"
                   : "head → 0x5080"
               }</text>`
        }
      </svg>
    `;

    const pOk = state.predicted === "header";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.03B</span>
            <h4 class="lab-title">Heap Header (0x4ff8), Free List &amp; Use-After-Free</h4>
          </div>
          <div class="detent-group">
            ${HEAP_STEPS.map(
              (_, i) => `<button type="button" data-hs="${i}" class="${state.step === i ? "is-active" : ""}">Step ${i + 1}</button>`
            ).join("")}
          </div>
        </div>

        <div class="lab-subbar">
          <div class="lab-controls">
            <label class="lab-toggle"><input type="checkbox" data-opt="skipC" ${state.skipC ? "checked" : ""}>Skip step 4 (corrupt free list)</label>
            <label class="lab-toggle"><input type="checkbox" data-opt="asan" ${state.asan ? "checked" : ""}>ASan mode (redzones + quarantine)</label>
          </div>
        </div>

        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${st + 1}</span>
            <span>${esc(st === 3 && state.skipC ? "(skipped) int* c = new int(99);" : HEAP_STEPS[st])}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${noteCls}">${esc(note)}</div>
        </div>

        <div class="predict-bar">
          <div class="predict-row">
            <div class="predict-prompt"><strong>Predict</strong><code>delete p;</code> takes only <code>0x5000</code>. Where does the allocator read the block size?</div>
            <div class="detent-group">
              <button type="button" data-pred="type" class="${state.predicted === "type" ? "is-rubric" : ""}">sizeof(int)</button>
              <button type="button" data-pred="header" class="${state.predicted === "header" ? "is-active" : ""}">Header at 0x4ff8</button>
              <button type="button" data-pred="os" class="${state.predicted === "os" ? "is-rubric" : ""}">OS page table</button>
            </div>
          </div>
          ${
            state.predicted
              ? `<div class="predict-verdict ${pOk ? "is-ok" : "is-bad"}"><strong>${
                  pOk ? "Correct — " : "Not quite — "
                }</strong>The allocator looks 8 bytes backward to the chunk header at <code>0x4ff8</code>.</div>`
              : ""
          }
        </div>
      </div>
    `;

    root.querySelectorAll("[data-hs]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.hs);
        render();
      })
    );
    root.querySelector("[data-opt='skipC']")?.addEventListener("change", (e) => {
      state.skipC = e.target.checked;
      render();
    });
    root.querySelector("[data-opt='asan']")?.addEventListener("change", (e) => {
      state.asan = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 2;
        render();
      })
    );
  }

  render();
});

import { registerWidget, esc } from "./widget_core.js";

/* =========================================================================
   Plate 01.01A — Header Guard Scope: Within One TU vs. Across Two TUs
   ========================================================================= */
registerWidget("cpp-01-guards", (root) => {
  const state = {
    scope: "one", // "one" (diamond in main.cpp) | "two" (main.cpp + calc.cpp)
    guard: false,
  };

  function render() {
    let svg = "";
    let noteCls = "";
    let noteText = "";

    if (state.scope === "one") {
      const dup = !state.guard;
      svg = `
        <svg viewBox="0 0 680 184" role="img" aria-label="Header guard inside one translation unit">
          <defs>
            <marker id="arr-g1" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.2"/>
            </marker>
            <marker id="arr-g1-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.2"/>
            </marker>
          </defs>

          <!-- Source box -->
          <rect x="14" y="64" width="124" height="56" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
          <text x="76" y="88" text-anchor="middle" font-family="var(--font-mono)" font-size="12" font-weight="600" fill="var(--ink)">main.cpp</text>
          <text x="76" y="106" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">1 translation unit</text>

          <!-- Branch arrows -->
          <path d="M138 80 L176 44" fill="none" stroke="var(--ink)" stroke-width="1.1" marker-end="url(#arr-g1)"/>
          <path d="M138 104 L176 138" fill="none" stroke="var(--ink)" stroke-width="1.1" marker-end="url(#arr-g1)"/>

          <!-- a.h and b.h -->
          <rect x="180" y="22" width="120" height="44" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
          <text x="240" y="42" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">a.h</text>
          <text x="240" y="57" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">#include "stats.h"</text>

          <rect x="180" y="118" width="120" height="44" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
          <text x="240" y="138" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">b.h</text>
          <text x="240" y="153" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">#include "stats.h"</text>

          <!-- Arrows to TU -->
          <path d="M300 44 L348 44" fill="none" stroke="var(--ink)" stroke-width="1.1" marker-end="url(#arr-g1)"/>
          <path d="M300 140 L348 140" fill="none" stroke="${dup ? "var(--ink)" : "var(--slate)"}" stroke-width="1.1" ${dup ? "" : 'stroke-dasharray="4 3"'} marker-end="url(#${dup ? "arr-g1" : "arr-g1-muted"})"/>

          <!-- Expanded TU -->
          <rect x="354" y="14" width="312" height="156" fill="var(--bone-elevated)" stroke="${dup ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.2"/>
          <text x="368" y="34" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="${dup ? "var(--rubric)" : "var(--ok)"}">EXPANDED TU: main.cpp</text>

          <rect x="368" y="46" width="284" height="36" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="1"/>
          <text x="380" y="68" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">struct Point { int x; int y; };</text>

          ${
            dup
              ? `<rect x="368" y="92" width="284" height="36" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-width="1"/>
                 <text x="380" y="114" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">struct Point { int x; int y; };</text>
                 <text x="368" y="152" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--rubric)">COMPILE ERROR: redefinition of 'Point'</text>`
              : `<rect x="368" y="92" width="284" height="36" fill="var(--bone)" stroke="var(--rule)" stroke-dasharray="4 3" stroke-width="1"/>
                 <text x="380" y="114" font-family="var(--font-mono)" font-size="11" fill="var(--slate)">/* skipped — STATS_H already defined */</text>
                 <text x="368" y="152" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ok)">COMPILES CLEANLY · 1 definition</text>`
          }
        </svg>
      `;
      noteCls = dup ? "is-bad" : "is-ok";
      noteText = dup
        ? "Without a guard, main.cpp receives two copies of struct Point in one pass and fails at Stage 2 (Compile)."
        : "With #pragma once, the second #include \"stats.h\" inside main.cpp is skipped, leaving one clean definition.";
    } else {
      svg = `
        <svg viewBox="0 0 680 184" role="img" aria-label="Header guard resets across two translation units">
          <!-- TU 1 -->
          <rect x="14" y="18" width="292" height="110" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
          <text x="28" y="38" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">PASS 1 · main.cpp</text>
          <text x="28" y="56" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">${state.guard ? "#pragma once: not seen yet → PASTE" : "no guard → PASTE"}</text>
          <rect x="28" y="68" width="264" height="46" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-width="1"/>
          <text x="40" y="88" font-family="var(--font-mono)" font-size="11" fill="var(--ink)">int add(int a, int b) { ... }</text>
          <text x="40" y="104" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">main.o exports T _Z3addii</text>

          <!-- Preprocessor reset wall -->
          <line x1="340" y1="12" x2="340" y2="136" stroke="var(--rubric)" stroke-width="1.3" stroke-dasharray="4 3"/>
          <rect x="296" y="142" width="88" height="24" fill="var(--rubric)" stroke="var(--rubric)" stroke-width="1"/>
          <text x="340" y="158" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric-ink)">GUARD RESETS</text>

          <!-- TU 2 -->
          <rect x="374" y="18" width="292" height="110" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
          <text x="388" y="38" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">PASS 2 · calc.cpp</text>
          <text x="388" y="56" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">${state.guard ? "#pragma once: fresh pass → PASTE AGAIN" : "no guard → PASTE AGAIN"}</text>
          <rect x="388" y="68" width="264" height="46" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-width="1"/>
          <text x="400" y="88" font-family="var(--font-mono)" font-size="11" fill="var(--ink)">int add(int a, int b) { ... }</text>
          <text x="400" y="104" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">calc.o exports T _Z3addii</text>

          <text x="14" y="158" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--rubric)">LINK ERROR: duplicate symbol '_Z3addii'</text>
        </svg>
      `;
      noteCls = "is-bad";
      noteText = state.guard
        ? "Notice that toggling #pragma once ON changes nothing here: the preprocessor starts fresh for calc.cpp, so both .o files still define add()."
        : "Each .cpp file compiles in isolation. Turn #pragma once ON above—you will see both files STILL receive add() because the guard resets per TU.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.01A</span>
            <h4 class="lab-title">Header Guard Scope: One TU vs. Two TUs</h4>
          </div>
          <div class="lab-controls">
            <div class="detent-group">
              <button type="button" data-scope="one" class="${state.scope === "one" ? "is-active" : ""}">Diamond in 1 .cpp</button>
              <button type="button" data-scope="two" class="${state.scope === "two" ? "is-active" : ""}">2 Separate .cpp Files</button>
            </div>
            <div class="detent-group">
              <button type="button" data-guard="0" class="${!state.guard ? "is-active" : ""}">Guard OFF</button>
              <button type="button" data-guard="1" class="${state.guard ? "is-active" : ""}">#pragma once ON</button>
            </div>
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${noteCls}">${esc(noteText)}</div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-scope]").forEach((b) =>
      b.addEventListener("click", () => {
        state.scope = b.dataset.scope;
        render();
      })
    );
    root.querySelectorAll("[data-guard]").forEach((b) =>
      b.addEventListener("click", () => {
        state.guard = b.dataset.guard === "1";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 01.01B — Object Files, Symbol Resolution & Relocation Patching
   ========================================================================= */
registerWidget("cpp-01-reloc", (root) => {
  const state = {
    linked: false,
    missingMath: false,
    demangle: false,
    externC: false,
  };

  function symName() {
    if (state.externC) return "add";
    return state.demangle ? "add(int, int)" : "_Z3addii";
  }

  function render() {
    const sym = symName();
    const ok = state.linked && !state.missingMath;
    const fail = state.linked && state.missingMath;

    const svg = `
      <svg viewBox="0 0 680 232" role="img" aria-label="Object file symbol resolution and relocation address patching">
        <defs>
          <marker id="arr-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/>
          </marker>
          <marker id="arr-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
          </marker>
        </defs>

        <!-- main.o -->
        <rect x="14" y="14" width="280" height="114" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
        <rect x="14" y="14" width="280" height="24" fill="var(--bone-recessed)" stroke="var(--ink)" stroke-width="1"/>
        <text x="26" y="30" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">main.o</text>
        <text x="282" y="30" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">nm + reloc</text>

        <rect x="26" y="48" width="18" height="16" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="1"/>
        <text x="35" y="60" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ok)">T</text>
        <text x="52" y="60" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">${state.demangle || state.externC ? "main" : "_main"}</text>

        <rect x="26" y="70" width="18" height="16" fill="var(--warn-soft)" stroke="var(--warn)" stroke-width="1"/>
        <text x="35" y="82" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--warn)">U</text>
        <text x="52" y="82" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">${esc(sym)}</text>

        <rect x="26" y="94" width="256" height="24" fill="${ok ? "var(--ok-soft)" : "var(--warn-soft)"}" stroke="${ok ? "var(--ok)" : "var(--warn)"}" stroke-width="1"/>
        <text x="36" y="110" font-family="var(--font-mono)" font-size="11" fill="var(--ink)">.text +14: call ${ok ? "0x401040  ✓" : "0x00000000"}</text>

        <!-- Bridge between main.o and math.o -->
        ${
          ok
            ? `<line x1="294" y1="78" x2="380" y2="78" stroke="var(--ok)" stroke-width="1.6" marker-end="url(#arr-ok)"/>
               <text x="339" y="70" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ok)">MATCH</text>`
            : fail
            ? `<line x1="294" y1="78" x2="380" y2="78" stroke="var(--rubric)" stroke-width="1.6" stroke-dasharray="4 3" marker-end="url(#arr-bad)"/>
               <text x="339" y="70" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">MISSING</text>`
            : `<line x1="294" y1="78" x2="380" y2="78" stroke="var(--rule)" stroke-width="1.2" stroke-dasharray="4 3"/>
               <text x="339" y="70" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">unlinked</text>`
        }

        <!-- math.o -->
        <rect x="386" y="14" width="280" height="114" fill="${state.missingMath ? "var(--bone)" : "var(--bone-elevated)"}" stroke="${state.missingMath ? "var(--rubric)" : "var(--ink)"}" stroke-width="1" ${state.missingMath ? 'stroke-dasharray="5 4"' : ""}/>
        ${
          state.missingMath
            ? `<text x="526" y="68" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--rubric)">math.o omitted from link</text>
               <text x="526" y="88" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">clang++ main.cpp -o app</text>`
            : `<rect x="386" y="14" width="280" height="24" fill="var(--bone-recessed)" stroke="var(--ink)" stroke-width="1"/>
               <text x="398" y="30" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">math.o</text>
               <text x="654" y="30" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">nm symbols</text>
               <rect x="398" y="70" width="18" height="16" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="1"/>
               <text x="407" y="82" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ok)">T</text>
               <text x="424" y="82" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">${esc(sym)}</text>
               <text x="398" y="110" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">.text: lea eax, [rdi+rsi]; ret</text>`
        }

        <!-- Connector down to executable -->
        <line x1="340" y1="128" x2="340" y2="152" stroke="${ok ? "var(--ok)" : fail ? "var(--rubric)" : "var(--rule)"}" stroke-width="1.2"/>

        <!-- Final linked app box -->
        <rect x="14" y="152" width="652" height="66" fill="${ok ? "var(--ok-soft)" : fail ? "var(--rubric-soft)" : "var(--bone-recessed)"}" stroke="${ok ? "var(--ok)" : fail ? "var(--rubric)" : "var(--rule)"}" stroke-width="1.2"/>
        ${
          ok
            ? `<text x="28" y="176" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ok)">APP · FINAL ADDRESSES ASSIGNED &amp; RELOCATION PATCHED</text>
               <text x="28" y="198" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">0x401000 main:  call 0x401040    ──▶    0x401040 ${esc(sym)}:  return a + b</text>`
            : fail
            ? `<text x="28" y="176" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--rubric)">LINKER ABORTED · 0 DEFINITIONS FOUND</text>
               <text x="28" y="198" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">Undefined symbols: "${esc(sym)}", referenced from _main in main.o</text>`
            : `<text x="340" y="190" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" fill="var(--slate)">Click "Run Linker" to match U → T symbols and patch call 0x00000000</text>`
        }
      </svg>
    `;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.01B</span>
            <h4 class="lab-title">Symbol Matching &amp; Relocation Patching</h4>
          </div>
          <div class="lab-controls">
            <div class="detent-group">
              <button type="button" data-link="1" class="${state.linked ? "is-rubric" : "is-active"}">${state.linked ? "Reset" : "Run Linker"}</button>
            </div>
          </div>
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            <label class="lab-toggle"><input type="checkbox" data-opt="missingMath" ${state.missingMath ? "checked" : ""}>Omit math.o</label>
            <label class="lab-toggle"><input type="checkbox" data-opt="demangle" ${state.demangle ? "checked" : ""}>Demangle (c++filt)</label>
            <label class="lab-toggle"><input type="checkbox" data-opt="externC" ${state.externC ? "checked" : ""}>extern "C"</label>
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
        </div>
      </div>
    `;

    root.querySelector("[data-link]")?.addEventListener("click", () => {
      state.linked = !state.linked;
      render();
    });
    root.querySelectorAll("[data-opt]").forEach((cb) => {
      cb.addEventListener("change", () => {
        state[cb.dataset.opt] = cb.checked;
        render();
      });
    });
  }

  render();
});

/* =========================================================================
   Plate 01.01C — ODR Violation vs. inline vs. Internal Linkage
   ========================================================================= */
const ODR_MODES = {
  bug: {
    label: "Non-inline in math.h",
    symTag: "T",
    symName: "_Z3addii",
    status: "bad",
    headline: "LINK ERROR: duplicate symbol '_Z3addii'",
    detail: "Both main.o and calc.o export strong global symbol T _Z3addii. Linker aborts under ODR.",
    tagFill: "var(--rubric-soft)",
    tagStroke: "var(--rubric)",
    tagInk: "var(--rubric)",
  },
  inline: {
    label: "inline in math.h",
    symTag: "W",
    symName: "_Z3addii",
    status: "ok",
    headline: "LINKS CLEANLY: coalesced to 1 copy at 0x401040",
    detail: "Marking add() inline emits weak/deduplicatable W symbols; the linker collapses identical copies down to one.",
    tagFill: "var(--ok-soft)",
    tagStroke: "var(--ok)",
    tagInk: "var(--ok)",
  },
  internal: {
    label: "static / anon namespace",
    symTag: "t",
    symName: "helper() [local]",
    status: "ok",
    headline: "LINKS CLEANLY: two private helpers coexist",
    detail: "Lowercase `t` (internal linkage) stays invisible outside its own .o file—neither file can collide with the other.",
    tagFill: "var(--bone-recessed)",
    tagStroke: "var(--slate)",
    tagInk: "var(--slate)",
  },
};

registerWidget("cpp-01-odr", (root) => {
  const state = { mode: "bug", predicted: null };

  function render() {
    const m = ODR_MODES[state.mode];
    const isInternal = state.mode === "internal";
    const isBad = m.status === "bad";

    const svg = `
      <svg viewBox="0 0 680 184" role="img" aria-label="ODR symbol table comparison">
        <!-- main.o -->
        <rect x="14" y="16" width="210" height="72" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
        <text x="26" y="36" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">main.o</text>
        <rect x="26" y="48" width="20" height="18" fill="${m.tagFill}" stroke="${m.tagStroke}" stroke-width="1"/>
        <text x="36" y="61" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="${m.tagInk}">${m.symTag}</text>
        <text x="54" y="61" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">${esc(m.symName)}</text>

        <!-- calc.o -->
        <rect x="456" y="16" width="210" height="72" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
        <text x="468" y="36" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">calc.o</text>
        <rect x="468" y="48" width="20" height="18" fill="${m.tagFill}" stroke="${m.tagStroke}" stroke-width="1"/>
        <text x="478" y="61" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="${m.tagInk}">${m.symTag}</text>
        <text x="496" y="61" font-family="var(--font-mono)" font-size="11.5" fill="var(--ink)">${esc(m.symName)}</text>

        <!-- Center resolution -->
        ${
          isInternal
            ? `<text x="340" y="56" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--slate)">private to each .o</text>
               <line x1="242" y1="24" x2="242" y2="84" stroke="var(--slate)" stroke-dasharray="3 3"/>
               <line x1="438" y1="24" x2="438" y2="84" stroke="var(--slate)" stroke-dasharray="3 3"/>`
            : `<line x1="224" y1="56" x2="316" y2="56" stroke="${isBad ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.5"/>
               <line x1="456" y1="56" x2="364" y2="56" stroke="${isBad ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.5"/>
               <rect x="316" y="40" width="48" height="32" fill="${isBad ? "var(--rubric)" : "var(--ok)"}" stroke="${isBad ? "var(--rubric)" : "var(--ok)"}"/>
               <text x="340" y="60" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--bone)">${isBad ? "CLASH" : "MERGE"}</text>`
        }

        <!-- Outcome banner -->
        <rect x="14" y="112" width="652" height="56" fill="${isBad ? "var(--rubric-soft)" : "var(--ok-soft)"}" stroke="${isBad ? "var(--rubric)" : "var(--ok)"}" stroke-width="1.2"/>
        <text x="28" y="135" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="${isBad ? "var(--rubric)" : "var(--ok)"}">${esc(m.headline)}</text>
        <text x="28" y="155" font-family="var(--font-serif)" font-size="13.5" fill="var(--ink)">${esc(m.detail)}</text>
      </svg>
    `;

    const pOk = state.predicted === "link";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 01.01C</span>
            <h4 class="lab-title">ODR Collision vs. inline vs. Internal Linkage</h4>
          </div>
          <div class="detent-group">
            ${Object.entries(ODR_MODES)
              .map(
                ([k, v]) =>
                  `<button type="button" data-odr="${k}" class="${state.mode === k ? "is-active" : ""}">${esc(v.label)}</button>`
              )
              .join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
        </div>
        <div class="predict-bar">
          <div class="predict-row">
            <div class="predict-prompt"><strong>Predict</strong>Both <code>main.cpp</code> and <code>calc.cpp</code> include a non-inline <code>add()</code> in <code>math.h</code>. Which stage fails?</div>
            <div class="detent-group">
              <button type="button" data-pred="compile" class="${state.predicted === "compile" ? "is-rubric" : ""}">Compile</button>
              <button type="button" data-pred="link" class="${state.predicted === "link" ? "is-active" : ""}">Link</button>
            </div>
          </div>
          ${
            state.predicted
              ? `<div class="predict-verdict ${pOk ? "is-ok" : "is-bad"}"><strong>${
                  pOk ? "Correct — " : "Not quite — "
                }</strong>Both files compile cleanly on their own; only the linker sees two strong <code>T _Z3addii</code> definitions across object files.</div>`
              : ""
          }
        </div>
      </div>
    `;

    root.querySelectorAll("[data-odr]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.odr;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "bug";
        render();
      })
    );
  }

  render();
});

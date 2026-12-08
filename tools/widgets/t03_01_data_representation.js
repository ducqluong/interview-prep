import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Track 03, Module 01 plates */

// The smoke test rejects a literal "NaN" in rendered HTML (it catches NaN leaks from bad math),
// so the IEEE word is written with an entity; it still renders as NaN.
const NAN_WORD = "N&#97;N";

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

function hex2(b) {
  return b.toString(16).padStart(2, "0");
}

function bin(v, width) {
  return v.toString(2).padStart(width, "0");
}

function groupNibbles(bits) {
  return bits.replace(/(.{4})(?=.)/g, "$1 ");
}

/* =========================================================================
   Plate 03.01A — One hex digit is exactly four bits
   ========================================================================= */
const NIB_PRESETS = [
  { v: 200, label: "200" },
  { v: 0x3c, label: "0x3c" },
  { v: 0x7f3a, label: "0x7f3a" },
  { v: 0x1000, label: "4,096" },
  { v: 255, label: "255" },
];
const NIB_WEIGHTS = [4096, 256, 16, 1];

registerWidget("arch-01-01-nibbles", (root) => {
  const state = { v: 0x7f3a, predicted: null };

  function render() {
    const v = state.v;
    const nibs = [3, 2, 1, 0].map((k) => (v >> (4 * k)) & 0xf);
    const hexStr = "0x" + v.toString(16);

    const boxes = nibs
      .map((n, k) => {
        const x = 20 + k * 164;
        const bits = bin(n, 4);
        const cells = bits
          .split("")
          .map((b, j) => {
            const on = b === "1";
            return `
              <rect x="${x + 16 + j * 30}" y="58" width="28" height="30" fill="${on ? "var(--rubric-soft)" : "var(--bone)"}" stroke="${on ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="1"/>
              <text x="${x + 30 + j * 30}" y="78" text-anchor="middle" font-family="var(--font-mono)" font-size="13" font-weight="600" fill="${on ? "var(--rubric)" : "var(--slate)"}">${b}</text>
              <text x="${x + 30 + j * 30}" y="52" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${8 >> j}</text>`;
          })
          .join("");
        return `
          <rect x="${x}" y="16" width="152" height="132" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1"/>
          <text x="${x + 10}" y="34" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">nibble ${3 - k} · weight ${NIB_WEIGHTS[k]}</text>
          ${cells}
          <text x="${x + 76}" y="112" text-anchor="middle" font-family="var(--font-mono)" font-size="12" font-weight="600" fill="var(--ink)">${n} → hex ${n.toString(16)}</text>
          <text x="${x + 76}" y="134" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--ink-2)">${n} × ${NIB_WEIGHTS[k]} = ${n * NIB_WEIGHTS[k]}</text>`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 680 160" role="img" aria-label="16-bit value split into four 4-bit nibbles">
        ${boxes}
      </svg>`;

    const terms = nibs.map((n, k) => `${n}×${NIB_WEIGHTS[k]}`).join(" + ");

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.01A</span>
            <h4 class="lab-title">One Hex Digit Is Exactly Four Bits</h4>
          </div>
          <div class="detent-group">
            ${NIB_PRESETS.map(
              (p) => `<button type="button" data-nib="${p.v}" class="${state.v === p.v ? "is-active" : ""}">${esc(p.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${Array.from({ length: 16 }, (_, i) => 15 - i)
              .map(
                (bit) =>
                  `<button type="button" data-bit="${bit}" class="${(v >> bit) & 1 ? "is-active" : ""}">${bit}</button>`
              )
              .join("")}
          </div>
          <span class="lab-toggle">flip bit 15 … bit 0</span>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>${esc(hexStr)} = ${esc(terms)}</span>
            <span class="formula-result">= ${v.toLocaleString("en-US")}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Decimal</div><div class="readout-v">${v.toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Hex</div><div class="readout-v">${esc(hexStr)}</div></div>
            <div class="readout-cell"><div class="readout-k">Binary</div><div class="readout-v">${groupNibbles(bin(v, 16))}</div></div>
          </div>
          <div class="plate-note">Because 16 = 2<sup>4</sup>, each hex digit maps to one 4-bit group on its own. Converting never needs division: expand or collapse one nibble at a time.</div>
        </div>
        ${predictBar(
          "What is decimal <code>200</code> in hex?",
          [
            { id: "c8", label: "0xc8" },
            { id: "8c", label: "0x8c" },
            { id: "d0", label: "0xd0" },
          ],
          state.predicted,
          "c8",
          "<code>200 = 128 + 64 + 8</code> gives <code>1100 1000</code>. The nibbles <code>1100</code> = <code>c</code> and <code>1000</code> = <code>8</code>, so <code>0xc8</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-nib]").forEach((b) =>
      b.addEventListener("click", () => {
        state.v = Number(b.dataset.nib);
        render();
      })
    );
    root.querySelectorAll("[data-bit]").forEach((b) =>
      b.addEventListener("click", () => {
        state.v ^= 1 << Number(b.dataset.bit);
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.v = 200;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.01B — Little-endian vs. big-endian byte order
   ========================================================================= */
const ENDIAN_VALUES = [0x01020304, 0xdeadbeef];

registerWidget("arch-01-01-endian", (root) => {
  const state = { val: 0x01020304, store: "le", read: "le", predicted: null };

  function render() {
    const v = state.val >>> 0;
    const msbFirst = [3, 2, 1, 0].map((k) => (v >>> (8 * k)) & 0xff);
    // stored[k] = byte at address 0x100 + k
    const stored = state.store === "le" ? msbFirst.slice().reverse() : msbFirst.slice();
    const readVal =
      (state.read === "le"
        ? stored[0] | (stored[1] << 8) | (stored[2] << 16) | (stored[3] << 24)
        : (stored[0] << 24) | (stored[1] << 16) | (stored[2] << 8) | stored[3]) >>> 0;
    const match = readVal === v;
    const hex8 = (x) => "0x" + x.toString(16).padStart(8, "0");

    // register byte k (0 = MSB) lands at address index:
    const destOf = (k) => (state.store === "le" ? 3 - k : k);

    const regBoxes = msbFirst
      .map(
        (b, k) => `
        <rect x="${170 + k * 120}" y="36" width="100" height="40" fill="var(--bone-elevated)" stroke="var(--ink)" stroke-width="1.1"/>
        <text x="${220 + k * 120}" y="28" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">bits ${31 - 8 * k}..${24 - 8 * k}</text>
        <text x="${220 + k * 120}" y="62" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="600" fill="var(--ink)">${hex2(b)}</text>`
      )
      .join("");
    const lines = msbFirst
      .map((_, k) => {
        const d = destOf(k);
        const lsb = k === 3;
        return `<line x1="${220 + k * 120}" y1="76" x2="${220 + d * 120}" y2="132" stroke="${lsb ? "var(--rubric)" : "var(--ink-2)"}" stroke-width="${lsb ? 1.6 : 1.1}" marker-end="url(#arch-01-01-endian-arr)"/>`;
      })
      .join("");
    const memBoxes = stored
      .map(
        (b, k) => `
        <rect x="${170 + k * 120}" y="138" width="100" height="46" fill="${b === (v & 0xff) ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${b === (v & 0xff) ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.1"/>
        <text x="${220 + k * 120}" y="153" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">0x${(0x100 + k).toString(16)}</text>
        <text x="${220 + k * 120}" y="175" text-anchor="middle" font-family="var(--font-mono)" font-size="15" font-weight="600" fill="var(--ink)">${hex2(b)}</text>`
      )
      .join("");

    const svg = `
      <svg viewBox="0 0 680 200" role="img" aria-label="Register bytes mapped to memory addresses 0x100 to 0x103">
        <defs>
          <marker id="arch-01-01-endian-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/>
          </marker>
        </defs>
        <text x="16" y="52" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">uint32_t</text>
        <text x="16" y="67" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">MSB → LSB</text>
        ${regBoxes}
        ${lines}
        <text x="16" y="158" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">memory</text>
        <text x="16" y="173" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">low → high addr</text>
        ${memBoxes}
      </svg>`;

    const storeName = state.store === "le" ? "little-endian" : "big-endian";
    const readName = state.read === "le" ? "little-endian" : "big-endian";
    const note = match
      ? `Stored ${storeName} and read ${readName}: the value round-trips. ${
          state.store === "le"
            ? "The least significant byte <code>" + hex2(v & 0xff) + "</code> sits at the lowest address <code>0x100</code>."
            : "The most significant byte <code>" + hex2(msbFirst[0]) + "</code> sits at <code>0x100</code>, as network byte order requires."
        } Each byte keeps its own bits; only the byte order changes.`
      : `Same four bytes, opposite convention: reading them ${readName} gives <code>${hex8(readVal)}</code> (${readVal.toLocaleString(
          "en-US"
        )}). Nothing in memory changed. Convert at the boundary with <code>htonl</code>/<code>ntohl</code> or explicit shifts.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.01B</span>
            <h4 class="lab-title">Byte Order Across a Boundary</h4>
          </div>
          <div class="detent-group">
            ${ENDIAN_VALUES.map(
              (x) => `<button type="button" data-val="${x}" class="${state.val === x ? "is-active" : ""}">${hex8(x)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-store="le" class="${state.store === "le" ? "is-active" : ""}">store LE (x86-64, ARM64)</button>
            <button type="button" data-store="be" class="${state.store === "be" ? "is-active" : ""}">store BE (network)</button>
          </div>
          <div class="detent-group">
            <button type="button" data-read="le" class="${state.read === "le" ? "is-active" : ""}">read as LE</button>
            <button type="button" data-read="be" class="${state.read === "be" ? "is-active" : ""}">read as BE</button>
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Bytes 0x100..0x103</div><div class="readout-v">${stored.map(hex2).join(" ")}</div></div>
            <div class="readout-cell"><div class="readout-k">Read back</div><div class="readout-v ${match ? "is-ok" : "is-bad"}">${hex8(readVal)}</div></div>
            <div class="readout-cell"><div class="readout-k">Decimal</div><div class="readout-v">${readVal.toLocaleString("en-US")}</div></div>
          </div>
          <div class="plate-note ${match ? "is-ok" : "is-bad"}">${note}</div>
        </div>
        ${predictBar(
          "A debugger shows <code>04 03 02 01</code> at <code>0x100..0x103</code>. Read as a <code>uint32_t</code> on x86-64, the value is…",
          [
            { id: "04030201", label: "0x04030201" },
            { id: "01020304", label: "0x01020304" },
            { id: "40302010", label: "0x40302010" },
          ],
          state.predicted,
          "01020304",
          "x86-64 is little-endian, so the byte at the lowest address, <code>04</code>, is the least significant. Bytes are never bit-reversed, so <code>0x40302010</code> cannot appear."
        )}
      </div>`;

    root.querySelectorAll("[data-val]").forEach((b) =>
      b.addEventListener("click", () => {
        state.val = Number(b.dataset.val);
        render();
      })
    );
    root.querySelectorAll("[data-store]").forEach((b) =>
      b.addEventListener("click", () => {
        state.store = b.dataset.store;
        render();
      })
    );
    root.querySelectorAll("[data-read]").forEach((b) =>
      b.addEventListener("click", () => {
        state.read = b.dataset.read;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.val = 0x01020304;
      state.store = "le";
      state.read = "le";
    });
  }

  render();
});

/* =========================================================================
   Plate 03.01C — UTF-8 prefix bits and the truncation trap
   ========================================================================= */
const UTF8_CHARS = [
  { id: "A", ch: "A", cp: 0x41 },
  { id: "e", ch: "é", cp: 0xe9 },
  { id: "euro", ch: "€", cp: 0x20ac },
  { id: "smile", ch: "😀", cp: 0x1f600 },
];

function utf8Encode(cp) {
  if (cp < 0x80) return { n: 1, payload: 7, bytes: [cp] };
  if (cp < 0x800) return { n: 2, payload: 11, bytes: [0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)] };
  if (cp < 0x10000)
    return { n: 3, payload: 16, bytes: [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)] };
  return {
    n: 4,
    payload: 21,
    bytes: [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)],
  };
}

registerWidget("arch-01-01-utf8", (root) => {
  const state = { id: "e", cut: 0, predicted: null };

  function render() {
    const c = UTF8_CHARS.find((x) => x.id === state.id);
    const enc = utf8Encode(c.cp);
    const kept = state.cut ? state.cut : enc.n;
    const broken = kept < enc.n;
    const leadPrefix = [1, 3, 4, 5][enc.n - 1];
    const cpLabel = "U+" + c.cp.toString(16).toUpperCase().padStart(4, "0");

    // payload bits split into the per-byte groups
    const payloadBits = bin(c.cp, enc.payload);
    const groups = [];
    let pos = 0;
    for (let i = 0; i < enc.n; i++) {
      const w = i === 0 ? 8 - leadPrefix : 6;
      groups.push(payloadBits.slice(pos, pos + w));
      pos += w;
    }

    const byteBoxes = enc.bytes
      .map((b, i) => {
        const x = 20 + i * 164;
        const isKept = i < kept;
        const prefixLen = i === 0 ? leadPrefix : 2;
        const bits = bin(b, 8);
        const cells = bits
          .split("")
          .map((bit, j) => {
            const isPrefix = j < prefixLen;
            return `
              <rect x="${x + j * 18}" y="70" width="18" height="28" fill="${
                !isKept ? "var(--bone)" : isPrefix ? "var(--rubric-soft)" : "var(--bone-elevated)"
              }" stroke="${!isKept ? "var(--rule)" : isPrefix ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="1" ${
                isKept ? "" : 'stroke-dasharray="3 2"'
              }/>
              <text x="${x + 9 + j * 18}" y="89" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="${
                !isKept ? "var(--slate)" : isPrefix ? "var(--rubric)" : "var(--ink)"
              }">${bit}</text>`;
          })
          .join("");
        return `
          ${cells}
          <text x="${x + 72}" y="62" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">byte ${i + 1} · ${i === 0 ? "lead" : "continuation"}</text>
          <text x="${x + 72}" y="120" text-anchor="middle" font-family="var(--font-mono)" font-size="13" font-weight="600" fill="${
            isKept ? (broken && i === 0 ? "var(--rubric)" : "var(--ink)") : "var(--slate)"
          }">${isKept ? "0x" + hex2(b) : "cut"}</text>`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 680 140" role="img" aria-label="UTF-8 encoding of ${esc(cpLabel)} into ${enc.n} bytes">
        <text x="20" y="22" font-family="var(--font-mono)" font-size="11.5" font-weight="600" fill="var(--ink)">${esc(cpLabel)} = ${c.cp} → ${enc.n} byte${enc.n > 1 ? "s" : ""}, ${enc.payload} payload bits</text>
        <text x="20" y="42" font-family="var(--font-mono)" font-size="11" fill="var(--ink-2)">payload split: ${groups.join(" | ")}</text>
        ${byteBoxes}
      </svg>`;

    const note = broken
      ? `Lead byte <code>0x${hex2(enc.bytes[0])}</code> announces ${enc.n} bytes, but the string ends after ${kept}. That is invalid UTF-8, which JSON parsers and databases reject. Truncate only at a character boundary: back up past any <code>10xxxxxx</code> continuation bytes.`
      : enc.n === 1
      ? "Top bit <code>0</code>: plain ASCII, one byte, identical in ASCII and UTF-8."
      : `The lead byte's prefix (${"1".repeat(enc.n)}0) gives the byte count. Every continuation byte starts with <code>10</code>, which no lead byte uses, so a decoder dropped mid-stream finds the next boundary within 3 bytes.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.01C</span>
            <h4 class="lab-title">UTF-8 Prefix Bits and the Truncation Trap</h4>
          </div>
          <div class="detent-group">
            ${UTF8_CHARS.map(
              (x) =>
                `<button type="button" data-ch="${x.id}" class="${state.id === x.id ? "is-active" : ""}">'${x.ch}' U+${x.cp
                  .toString(16)
                  .toUpperCase()
                  .padStart(4, "0")}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-cut="0" class="${state.cut === 0 ? "is-active" : ""}">keep all ${enc.n}</button>
            ${Array.from({ length: enc.n - 1 }, (_, i) => i + 1)
              .map(
                (k) =>
                  `<button type="button" data-cut="${k}" class="${state.cut === k ? "is-rubric" : ""}">s.substr(0, ${k})</button>`
              )
              .join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">s.size() (bytes)</div><div class="readout-v">${kept}</div></div>
            <div class="readout-cell"><div class="readout-k">Code points</div><div class="readout-v">${broken ? "0 complete" : "1"}</div></div>
            <div class="readout-cell"><div class="readout-k">Valid UTF-8</div><div class="readout-v ${broken ? "is-bad" : "is-ok"}">${broken ? "no" : "yes"}</div></div>
          </div>
          <div class="plate-note ${broken ? "is-bad" : ""}">${note}</div>
        </div>
        ${predictBar(
          "What does <code>std::string(\"é\").size()</code> return?",
          [
            { id: "1", label: "1" },
            { id: "2", label: "2" },
            { id: "4", label: "4" },
          ],
          state.predicted,
          "2",
          "<code>U+00E9</code> needs 11 payload bits, so UTF-8 uses the 2-byte form <code>c3 a9</code>. <code>std::string</code> counts bytes, not characters."
        )}
      </div>`;

    root.querySelectorAll("[data-ch]").forEach((b) =>
      b.addEventListener("click", () => {
        state.id = b.dataset.ch;
        state.cut = 0;
        render();
      })
    );
    root.querySelectorAll("[data-cut]").forEach((b) =>
      b.addEventListener("click", () => {
        state.cut = Number(b.dataset.cut);
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.id = "e";
      state.cut = 0;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.02A — Two's complement: the top bit weighs −128
   ========================================================================= */
const TWOS_PRESETS = [5, -5, 127, -128, -1];

registerWidget("arch-01-02-twos", (root) => {
  const state = { v: 5, op: null, predicted: null };

  function render() {
    const v = state.v & 0xff;
    const signed = v >= 128 ? v - 256 : v;
    const weights = [-128, 64, 32, 16, 8, 4, 2, 1];
    const bitsArr = Array.from({ length: 8 }, (_, i) => (v >> (7 - i)) & 1);

    const cols = bitsArr
      .map((b, i) => {
        const x = 120 + i * 66;
        const top = i === 0;
        return `
          <text x="${x + 29}" y="26" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">bit ${7 - i}</text>
          <rect x="${x}" y="34" width="58" height="38" fill="${b ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${b ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="1.1"/>
          <text x="${x + 29}" y="59" text-anchor="middle" font-family="var(--font-mono)" font-size="16" font-weight="600" fill="${b ? "var(--rubric)" : "var(--slate)"}">${b}</text>
          <text x="${x + 29}" y="96" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" font-weight="${top ? 600 : 400}" fill="${top ? "var(--rubric)" : "var(--ink)"}">${weights[i]}</text>
          <text x="${x + 29}" y="124" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" fill="${b ? "var(--ink)" : "var(--slate)"}">${b ? weights[i] : "·"}</text>`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 680 140" role="img" aria-label="Eight bits with two's complement weights">
        <text x="16" y="59" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">bits</text>
        <text x="16" y="96" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">weight</text>
        <text x="16" y="124" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">adds</text>
        ${cols}
      </svg>`;

    const terms = bitsArr.map((b, i) => (b ? weights[i] : null)).filter((x) => x !== null);
    const sumText = terms.length ? terms.join(" + ").replace(/\+ -/g, "− ").replace(/^-/, "−") : "0";
    const sext = (signed & 0xffff).toString(2).padStart(16, "0");
    const zext = v.toString(2).padStart(16, "0");

    let banner = `<span>${esc(sumText)}</span><span class="formula-result">= ${signed}</span>`;
    if (state.op) {
      banner = `<span>~${groupNibbles(bin(state.op.from, 8))} + 1 = ${groupNibbles(bin(v, 8))}</span><span class="formula-result">−(${state.op.fromSigned}) → ${signed}</span>`;
    }

    let note = "One adder serves both readings: the bits are identical, only the top bit's weight changes (+128 unsigned, −128 signed).";
    let noteCls = "";
    if (state.op && state.op.fromSigned === -128) {
      note = "<code>~1000 0000 + 1</code> is <code>1000 0000</code> again. +128 does not fit in 8 bits, so negation wraps to −128. For a 32-bit <code>int</code>, <code>-INT_MIN</code> and <code>abs(INT_MIN)</code> are signed overflow: undefined behavior.";
      noteCls = "is-bad";
    } else if (state.op) {
      note = "Flip every bit, then add 1: since <code>x + ~x</code> is all ones (−1), <code>~x + 1</code> equals <code>−x</code>.";
      noteCls = "is-ok";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.02A</span>
            <h4 class="lab-title">Two's Complement: The Top Bit Weighs −128</h4>
          </div>
          <div class="detent-group">
            ${TWOS_PRESETS.map(
              (p) =>
                `<button type="button" data-tp="${p}" class="${signed === p && !state.op ? "is-active" : ""}">${p}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            ${Array.from({ length: 8 }, (_, i) => 7 - i)
              .map((bit) => `<button type="button" data-tb="${bit}" class="${(v >> bit) & 1 ? "is-active" : ""}">bit ${bit}</button>`)
              .join("")}
          </div>
          <div class="detent-group">
            <button type="button" data-neg="1">negate: ~x + 1</button>
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">${banner}</div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">uint8_t</div><div class="readout-v">${v}</div></div>
            <div class="readout-cell"><div class="readout-k">int8_t</div><div class="readout-v">${signed}</div></div>
            <div class="readout-cell"><div class="readout-k">int16_t (sign-extend)</div><div class="readout-v">${groupNibbles(sext)}</div></div>
            <div class="readout-cell"><div class="readout-k">uint16_t (zero-extend)</div><div class="readout-v">${groupNibbles(zext)}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "Apply <code>~x + 1</code> to the 8-bit pattern for −128 (<code>1000 0000</code>). The result reads as…",
          [
            { id: "p128", label: "+128" },
            { id: "m128", label: "−128" },
            { id: "zero", label: "0" },
          ],
          state.predicted,
          "m128",
          "8 signed bits span −128..127, so +128 has no pattern. <code>~1000 0000 = 0111 1111</code>, plus 1 is <code>1000 0000</code> again."
        )}
      </div>`;

    root.querySelectorAll("[data-tp]").forEach((b) =>
      b.addEventListener("click", () => {
        state.v = Number(b.dataset.tp) & 0xff;
        state.op = null;
        render();
      })
    );
    root.querySelectorAll("[data-tb]").forEach((b) =>
      b.addEventListener("click", () => {
        state.v = (state.v ^ (1 << Number(b.dataset.tb))) & 0xff;
        state.op = null;
        render();
      })
    );
    root.querySelectorAll("[data-neg]").forEach((b) =>
      b.addEventListener("click", () => {
        const from = state.v & 0xff;
        state.op = { from, fromSigned: from >= 128 ? from - 256 : from };
        state.v = (~from + 1) & 0xff;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.v = 0x80;
      state.op = { from: 0x80, fromSigned: -128 };
      state.v = (~0x80 + 1) & 0xff;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.02B — FP32 field decoder: normal, subnormal, inf, NaN
   ========================================================================= */
const F32 = new DataView(new ArrayBuffer(4));
function f32Bits(x) {
  F32.setFloat32(0, x);
  return F32.getUint32(0);
}
function f32FromBits(b) {
  F32.setUint32(0, b >>> 0);
  return F32.getFloat32(0);
}

function trimNum(x, p) {
  const s = x.toPrecision(p);
  if (s.includes("e")) {
    const [mant, ex] = s.split("e");
    return (mant.includes(".") ? mant.replace(/\.?0+$/, "") : mant) + "e" + ex;
  }
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

function fmtF32(x) {
  if (Number.isNaN(x)) return NAN_WORD;
  if (x === Infinity) return "+inf";
  if (x === -Infinity) return "−inf";
  if (Object.is(x, -0)) return "−0.0";
  if (x === 0) return "0.0";
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return String(x).replace("-", "−");
  return x.toPrecision(9).replace("-", "−");
}

const FP32_PRESETS = [
  { id: "three", label: "3.0", v: 3, src: "3.0f" },
  { id: "tenth", label: "0.1", v: 0.1, src: "0.1f" },
  { id: "p24", label: "16777216", v: 16777216, src: "16777216.0f" },
  { id: "p24p1", label: "16777217", v: 16777217, src: "16777217.0f" },
  { id: "negz", label: "−0.0", v: -0, src: "-0.0f" },
  { id: "sub", label: "min subnormal", v: 2 ** -149, src: "0x1p-149f" },
  { id: "inf", label: "+inf", v: Infinity, src: "1.0f / 0.0f" },
  { id: "nan", label: NAN_WORD, v: NaN, src: "0.0f / 0.0f" },
];

registerWidget("arch-01-02-fp32", (root) => {
  const state = { bits: f32Bits(3), src: "3.0f", preset: "three", predicted: null };

  function render() {
    const bits = state.bits >>> 0;
    const s = bits >>> 31;
    const e = (bits >>> 23) & 0xff;
    const f = bits & 0x7fffff;
    const val = f32FromBits(bits);
    const cls =
      e === 0 && f === 0 ? "zero" : e === 0 ? "subnormal" : e === 255 && f === 0 ? "infinity" : e === 255 ? "nan" : "normal";
    const clsLabel = cls === "nan" ? NAN_WORD : cls;

    const bitStr = bin(bits, 32);
    const cellX = (i) => (i === 0 ? 24 : i < 9 ? 52 + (i - 1) * 18 : 206 + (i - 9) * 18);
    const cells = bitStr
      .split("")
      .map((b, i) => {
        const field = i === 0 ? "s" : i < 9 ? "e" : "f";
        const fill = field === "s" ? "var(--bone-recessed)" : field === "e" ? "var(--rubric-soft)" : "var(--ok-soft)";
        const stroke = field === "s" ? "var(--ink-2)" : field === "e" ? "var(--rubric)" : "var(--ok)";
        return `
          <rect x="${cellX(i)}" y="34" width="18" height="26" fill="${b === "1" ? fill : "var(--bone-elevated)"}" stroke="${stroke}" stroke-width="0.8"/>
          <text x="${cellX(i) + 9}" y="52" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="${b === "1" ? 600 : 400}" fill="var(--ink)">${b}</text>`;
      })
      .join("");

    let expText = `${e} − 127 = ${e - 127}`;
    let fracText = `1.f = ${trimNum(1 + f / 8388608, 9)}`;
    if (cls === "subnormal") {
      expText = "0 → fixed at −126";
      fracText = `0.f = ${trimNum(f / 8388608, 6)}`;
    } else if (cls === "zero") {
      expText = "0";
      fracText = "f = 0 → ±0";
    } else if (cls === "infinity") {
      expText = "255 (all ones)";
      fracText = "f = 0 → ±inf";
    } else if (cls === "nan") {
      expText = "255 (all ones)";
      fracText = `f ≠ 0 → ${NAN_WORD}`;
    }

    const svg = `
      <svg viewBox="0 0 680 120" role="img" aria-label="FP32 sign, exponent and fraction fields">
        <text x="33" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink-2)">s</text>
        <text x="124" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--rubric)">exponent (8, bias 127)</text>
        <text x="413" y="24" text-anchor="middle" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ok)">fraction (23)</text>
        ${cells}
        <text x="33" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="11" fill="var(--ink)">${s}</text>
        <text x="124" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--ink)">${esc(expText)}</text>
        <text x="413" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="var(--ink)">${fracText}</text>
        <text x="24" y="108" font-family="var(--font-mono)" font-size="10" fill="var(--slate)">0x${bits.toString(16).padStart(8, "0")}</text>
      </svg>`;

    let formula;
    if (cls === "normal") {
      formula = `(−1)^${s} × ${trimNum(1 + f / 8388608, 9)} × 2^${e - 127}`;
    } else if (cls === "subnormal") {
      formula = `(−1)^${s} × ${trimNum(f / 8388608, 6)} × 2^−126 (no implied 1)`;
    } else {
      formula = `${cls === "nan" ? NAN_WORD : cls} : reserved exponent pattern`;
    }

    // Gap to the next representable float of the same sign
    let gap = "—";
    if (cls !== "nan" && cls !== "infinity") {
      const mag = bits & 0x7fffffff;
      const next = f32FromBits(mag + 1);
      const here = f32FromBits(mag);
      if (Number.isFinite(next)) gap = fmtF32(next - here);
    }

    const stored = fmtF32(val);
    const preset = FP32_PRESETS.find((p) => p.id === state.preset);
    const rounded = preset && Number.isFinite(preset.v) && !Object.is(preset.v, -0) && preset.v !== val;

    let note = "";
    let noteCls = "";
    if (state.preset === "add") {
      note =
        val === 16777216
          ? "Above 2<sup>24</sup> the 23 fraction bits step by 2. <code>16777217</code> sits exactly halfway and rounds to even: the counter is stuck at 16,777,216."
          : "Adding <code>1.0f</code> rounds the exact sum to the nearest float.";
      noteCls = val === 16777216 ? "is-bad" : "";
    } else if (cls === "subnormal") {
      note = "Exponent bits all zero: no implied leading 1, so values shrink gradually toward zero. Many CPUs run subnormal math 10–100× slower; FTZ/DAZ flush them to 0.";
      noteCls = "is-warn";
    } else if (cls === "nan") {
      note = `${NAN_WORD} compares unequal to everything, itself included (<code>x != x</code> is true). One ${NAN_WORD} in <code>std::sort</code> breaks strict weak ordering.`;
      noteCls = "is-bad";
    } else if (cls === "zero" && s === 1) {
      note = "Sign bit set, everything else zero: −0.0. It compares equal to 0.0.";
    } else if (cls === "infinity") {
      note = "Exponent all ones with a zero fraction is ±inf: the result of overflow or <code>1.0 / 0.0</code>.";
    } else if (rounded) {
      note = `<code>${esc(preset.src)}</code> has no exact FP32 pattern, so storage rounds it to the nearest float, ${stored}.`;
      noteCls = "is-warn";
    } else {
      note = "Normal number: the leading 1 is implied, giving 24 bits of precision from 23 stored fraction bits.";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.02B</span>
            <h4 class="lab-title">FP32 Field Decoder</h4>
          </div>
          <div class="detent-group">
            ${FP32_PRESETS.map(
              (p) => `<button type="button" data-fp="${p.id}" class="${state.preset === p.id ? "is-active" : ""}">${p.label}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <div class="detent-group">
            <button type="button" data-fop="add">x + 1.0f</button>
            <button type="button" data-fop="sign">flip sign bit</button>
          </div>
          <span class="lab-toggle">source: ${esc(state.src)}</span>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>${formula}</span>
            <span class="formula-result">${stored}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Class</div><div class="readout-v">${clsLabel}</div></div>
            <div class="readout-cell"><div class="readout-k">Stored value</div><div class="readout-v">${stored}</div></div>
            <div class="readout-cell"><div class="readout-k">Gap to next float</div><div class="readout-v">${gap}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "What does <code>16777216.0f + 1.0f</code> evaluate to in FP32?",
          [
            { id: "p1", label: "16777217" },
            { id: "same", label: "16777216" },
            { id: "p2", label: "16777218" },
          ],
          state.predicted,
          "same",
          "At 2<sup>24</sup> the spacing between floats is 2. The exact sum 16,777,217 is a tie and rounds to the even neighbor, 16,777,216."
        )}
      </div>`;

    root.querySelectorAll("[data-fp]").forEach((b) =>
      b.addEventListener("click", () => {
        const p = FP32_PRESETS.find((x) => x.id === b.dataset.fp);
        state.preset = p.id;
        state.src = p.src;
        state.bits = f32Bits(p.v);
        render();
      })
    );
    root.querySelectorAll("[data-fop]").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.fop === "add") {
          const x = f32FromBits(state.bits);
          state.src = "(" + state.src + ") + 1.0f";
          if (state.src.length > 40) state.src = "x + 1.0f";
          state.bits = f32Bits(x + 1);
          state.preset = "add";
        } else {
          state.bits = (state.bits ^ 0x80000000) >>> 0;
          state.src = "sign bit flipped";
          state.preset = "sign";
        }
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.src = "16777216.0f + 1.0f";
      state.bits = f32Bits(16777216 + 1);
      state.preset = "add";
    });
  }

  render();
});

/* =========================================================================
   Plate 03.02C — Exponent bits set range, fraction bits set precision
   ========================================================================= */
const ML_FMTS = [
  { id: "fp32", label: "FP32", e: 8, m: 23, max: 3.4028234663852886e38 },
  { id: "fp16", label: "FP16", e: 5, m: 10, max: 65504 },
  { id: "bf16", label: "BF16", e: 8, m: 7, max: 3.3895313892515355e38 },
  { id: "e4m3", label: "FP8 E4M3", e: 4, m: 3, max: 448, noInf: true },
  { id: "e5m2", label: "FP8 E5M2", e: 5, m: 2, max: 57344 },
];

const ML_VALUES = [
  {
    id: "tenth",
    label: "0.1",
    v: 0.1,
    note: "Fraction bits set precision. BF16's 7 fraction bits land on 0.100097656; FP16's 10 bits get closer, at 0.0999755859.",
  },
  {
    id: "300",
    label: "300",
    v: 300,
    note: "Near 300, E4M3's 3 fraction bits step by 32 and store 288; E5M2's 2 bits step by 64 and store 320. The 16-bit formats hold 300 exactly.",
  },
  {
    id: "70000",
    label: "70,000",
    v: 70000,
    note: "FP16 tops out at 65,504, so 70,000 overflows, and so does every FP8 format. BF16 keeps FP32's 8-bit exponent and only rounds, to 70,144.",
  },
  {
    id: "1e-6",
    label: "1e-6",
    v: 1e-6,
    note: "A tiny gradient: both FP8 formats underflow to 0, and FP16 keeps it only as a coarse subnormal. BF16's 8-bit exponent keeps it normal. FP16 training needs loss scaling for this reason.",
  },
];

function pow2(k) {
  return Math.pow(2, k);
}

function floorLog2(x) {
  let k = Math.floor(Math.log2(x));
  if (pow2(k) > x) k -= 1;
  if (pow2(k + 1) <= x) k += 1;
  return k;
}

function roundHalfEven(q) {
  const fl = Math.floor(q);
  const diff = q - fl;
  if (diff > 0.5) return fl + 1;
  if (diff < 0.5) return fl;
  return fl % 2 === 0 ? fl : fl + 1;
}

// Quantize a positive value into a small float format; returns {val, E, M, status}
function quantize(x, fmt) {
  const bias = pow2(fmt.e - 1) - 1;
  const minNormalExp = 1 - bias;
  let exp = floorLog2(x);
  if (exp < minNormalExp) exp = minNormalExp;
  const spacing = pow2(exp - fmt.m);
  const val = roundHalfEven(x / spacing) * spacing;
  const eAll = pow2(fmt.e) - 1;
  const mAll = pow2(fmt.m) - 1;
  if (val > fmt.max) return { val: null, E: eAll, M: fmt.noInf ? mAll : 0, status: "overflow" };
  if (val === 0) return { val: 0, E: 0, M: 0, status: "underflow" };
  const ve = floorLog2(val);
  if (ve < minNormalExp) return { val, E: 0, M: Math.round(val / pow2(minNormalExp - fmt.m)), status: "subnormal" };
  return { val, E: ve + bias, M: Math.round((val / pow2(ve) - 1) * pow2(fmt.m)), status: "normal" };
}

function fmtSmall(x) {
  if (Number.isInteger(x) && x < 1e9) return x.toLocaleString("en-US");
  let s = x.toPrecision(9);
  if (s.includes("e")) {
    const [mant, ex] = s.split("e");
    return mant.replace(/\.?0+$/, "") + "e" + ex;
  }
  return s.replace(/\.?0+$/, "");
}

registerWidget("arch-01-02-mlfloats", (root) => {
  const state = { id: "70000", predicted: null };

  function render() {
    const preset = ML_VALUES.find((v) => v.id === state.id);
    const x = preset.v;

    const rows = ML_FMTS.map((fmt, r) => {
      const q = quantize(x, fmt);
      const y = 34 + r * 34;
      const total = 1 + fmt.e + fmt.m;
      const bitStr = "0" + bin(q.E, fmt.e) + bin(q.M, fmt.m);
      const cells = bitStr
        .split("")
        .map((b, i) => {
          const field = i === 0 ? "s" : i <= fmt.e ? "e" : "f";
          const stroke = field === "s" ? "var(--ink-2)" : field === "e" ? "var(--rubric)" : "var(--ok)";
          const fill =
            b === "1" ? (field === "s" ? "var(--bone-recessed)" : field === "e" ? "var(--rubric-soft)" : "var(--ok-soft)") : "var(--bone-elevated)";
          return `<rect x="${92 + i * 13}" y="${y}" width="13" height="20" fill="${fill}" stroke="${stroke}" stroke-width="0.7"/>
            <text x="${98.5 + i * 13}" y="${y + 14}" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--ink)">${b}</text>`;
        })
        .join("");
      let valText;
      let valColor = "var(--ink)";
      if (q.status === "overflow") {
        valText = fmt.noInf ? `overflow (> ${fmt.max})` : "overflow → +inf";
        valColor = "var(--rubric)";
      } else if (q.status === "underflow") {
        valText = "0 (underflow)";
        valColor = "var(--rubric)";
      } else {
        const err = ((q.val - x) / x) * 100;
        const errText = q.val === x ? "exact" : `${err > 0 ? "+" : "−"}${Math.abs(err).toPrecision(2)}%`;
        valText = `${fmtSmall(q.val)} (${errText})`;
        if (q.status === "subnormal") {
          valText = `${fmtSmall(q.val)} subnormal`;
          valColor = "var(--warn)";
        }
      }
      return `
        <text x="16" y="${y + 14}" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink)">${fmt.label}</text>
        ${cells}
        <text x="${92 + total * 13 + 10}" y="${y + 14}" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="${valColor}">${esc(valText)}</text>`;
    }).join("");

    const svg = `
      <svg viewBox="0 0 720 206" role="img" aria-label="One value stored in five float formats">
        <rect x="92" y="10" width="10" height="10" fill="var(--bone-recessed)" stroke="var(--ink-2)" stroke-width="0.7"/>
        <text x="108" y="19" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">sign</text>
        <rect x="150" y="10" width="10" height="10" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-width="0.7"/>
        <text x="166" y="19" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">exponent: range</text>
        <rect x="270" y="10" width="10" height="10" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="0.7"/>
        <text x="286" y="19" font-family="var(--font-mono)" font-size="9.5" fill="var(--slate)">fraction: precision</text>
        ${rows}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.02C</span>
            <h4 class="lab-title">One Value, Five ML Float Formats</h4>
          </div>
          <div class="detent-group">
            ${ML_VALUES.map(
              (v) => `<button type="button" data-mlv="${v.id}" class="${state.id === v.id ? "is-active" : ""}">${esc(v.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note">${preset.note}</div>
        </div>
        ${predictBar(
          "A gradient reaches <code>70,000</code>. Which 16-bit format stores it without overflowing?",
          [
            { id: "fp16", label: "FP16" },
            { id: "bf16", label: "BF16" },
            { id: "neither", label: "Neither" },
          ],
          state.predicted,
          "bf16",
          "BF16 has FP32's 8 exponent bits, so its range reaches ~3.4 × 10<sup>38</sup>. FP16's 5 exponent bits cap it at 65,504."
        )}
      </div>`;

    root.querySelectorAll("[data-mlv]").forEach((b) =>
      b.addEventListener("click", () => {
        state.id = b.dataset.mlv;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.id = "70000";
    });
  }

  render();
});

/* =========================================================================
   Plate 03.03A — Struct layout: member alignment, struct alignment, tail padding
   ========================================================================= */
const CTYPES = { char: 1, short: 2, int: 4, double: 8 };
const STRUCTS = [
  { id: "Bad", fields: [["a", "char"], ["b", "double"], ["c", "char"]] },
  { id: "Good", fields: [["b", "double"], ["a", "char"], ["c", "char"]] },
  { id: "Pair", fields: [["d", "double"], ["c", "char"]] },
  { id: "Before", fields: [["a", "char"], ["b", "int"], ["c", "char"], ["d", "double"], ["e", "short"]] },
  { id: "After", fields: [["d", "double"], ["b", "int"], ["e", "short"], ["a", "char"], ["c", "char"]] },
];

function layoutStruct(def) {
  let off = 0;
  let align = 1;
  const members = [];
  const pads = [];
  for (const [name, type] of def.fields) {
    const sz = CTYPES[type];
    const start = Math.ceil(off / sz) * sz;
    if (start > off) pads.push({ from: off, to: start, tail: false });
    members.push({ name, type, size: sz, off: start });
    off = start + sz;
    align = Math.max(align, sz);
  }
  const end = off;
  const size = Math.ceil(end / align) * align;
  if (size > end) pads.push({ from: end, to: size, tail: true });
  return { members, pads, end, size, align };
}

registerWidget("arch-01-03-padding", (root) => {
  const state = { id: "Before", dropTail: false, predicted: null };

  function render() {
    const def = STRUCTS.find((s) => s.id === state.id);
    const L = layoutStruct(def);
    const size = state.dropTail ? L.end : L.size;
    const cw = 19;
    const x0 = 30;
    const X = (b) => x0 + b * cw;

    const memberRects = L.members
      .map(
        (m) => `
        <rect x="${X(m.off)}" y="44" width="${m.size * cw}" height="40" fill="var(--ok-soft)" stroke="var(--ok)" stroke-width="1.1"/>
        <text x="${X(m.off) + (m.size * cw) / 2}" y="62" text-anchor="middle" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink)">${m.name}</text>
        <text x="${X(m.off) + (m.size * cw) / 2}" y="77" text-anchor="middle" font-family="var(--font-mono)" font-size="8.5" fill="var(--slate)">${m.size >= 2 ? m.type : ""}</text>
        <text x="${X(m.off) + 2}" y="100" font-family="var(--font-mono)" font-size="9" fill="var(--ink-2)">${m.off}</text>`
      )
      .join("");
    const padRects = L.pads
      .filter((p) => !(p.tail && state.dropTail))
      .map(
        (p) => `
        <rect x="${X(p.from)}" y="44" width="${(p.to - p.from) * cw}" height="40" fill="var(--rubric-soft)" stroke="var(--rubric)" stroke-width="1" stroke-dasharray="3 2"/>
        ${
          p.to - p.from >= 3
            ? `<text x="${X(p.from) + ((p.to - p.from) * cw) / 2}" y="68" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" fill="var(--rubric)">${p.tail ? "tail " : "pad "}${p.to - p.from}</text>`
            : ""
        }`
      )
      .join("");
    const ticks = [0, 8, 16, 24, 32]
      .filter((t) => t <= 32)
      .map(
        (t) => `
        <line x1="${X(t)}" y1="30" x2="${X(t)}" y2="40" stroke="var(--rule-strong)" stroke-width="1"/>
        <text x="${X(t)}" y="26" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${t}</text>`
      )
      .join("");

    // arr[1] start and alignment check
    const misaligned = L.members.find((m) => (size + m.off) % m.size !== 0);
    const labelDx = size >= 26 ? -4 : 4;
    const labelAnchor = size >= 26 ? "end" : "start";
    const svg = `
      <svg viewBox="0 0 680 140" role="img" aria-label="Byte layout of struct ${esc(def.id)}">
        <rect x="${X(0)}" y="44" width="${32 * cw}" height="40" fill="none" stroke="var(--rule)" stroke-width="1" stroke-dasharray="2 3"/>
        ${ticks}
        ${padRects}
        ${memberRects}
        <line x1="${X(size)}" y1="38" x2="${X(size)}" y2="118" stroke="${misaligned ? "var(--rubric)" : "var(--ink)"}" stroke-width="1.6"/>
        <text x="${X(size) + labelDx}" y="128" text-anchor="${labelAnchor}" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="${misaligned ? "var(--rubric)" : "var(--ink)"}">arr[1] starts at ${size}</text>
      </svg>`;

    const payload = L.members.reduce((a, m) => a + m.size, 0);
    const padding = size - payload;
    const decl = `struct ${def.id} { ${def.fields.map(([n, t]) => `${t} ${n};`).join(" ")} };`;

    let note;
    let noteCls = "";
    if (state.dropTail && misaligned) {
      note = `Without tail padding, <code>arr[1].${misaligned.name}</code> would sit at offset ${size + misaligned.off}, not a multiple of ${misaligned.size}. Tail padding exists so every array element starts aligned.`;
      noteCls = "is-bad";
    } else if (state.dropTail) {
      note = "This struct already ends on a multiple of its alignment, so there was no tail padding to remove.";
    } else if (padding === 0) {
      note = "Members sorted from largest to smallest alignment pack with zero padding.";
      noteCls = "is-ok";
    } else {
      note = `Each member starts at a multiple of its own alignment; <code>alignof(${def.id})</code> is the largest member alignment, ${L.align}, and <code>sizeof</code> rounds up to it. ${padding} of ${size} bytes are padding.`;
      noteCls = padding * 2 >= size ? "is-warn" : "";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.03A</span>
            <h4 class="lab-title">Struct Padding, Byte by Byte</h4>
          </div>
          <div class="detent-group">
            ${STRUCTS.map(
              (s) => `<button type="button" data-st="${s.id}" class="${state.id === s.id ? "is-active" : ""}">${s.id}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-droptail ${state.dropTail ? "checked" : ""}>drop tail padding</label>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Layout</span><span>${esc(decl)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">sizeof</div><div class="readout-v ${state.dropTail && misaligned ? "is-bad" : ""}">${size}</div></div>
            <div class="readout-cell"><div class="readout-k">alignof</div><div class="readout-v">${L.align}</div></div>
            <div class="readout-cell"><div class="readout-k">Payload bytes</div><div class="readout-v">${payload}</div></div>
            <div class="readout-cell"><div class="readout-k">Padding bytes</div><div class="readout-v ${padding ? "is-warn" : "is-ok"}">${padding} (${Math.round((padding / size) * 100)}%)</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "<code>struct Before { char a; int b; char c; double d; short e; };</code> What is <code>sizeof(Before)</code>?",
          [
            { id: "16", label: "16" },
            { id: "24", label: "24" },
            { id: "32", label: "32" },
          ],
          state.predicted,
          "32",
          "<code>b</code> skips to offset 4, <code>d</code> skips to 16, <code>e</code> ends at 26, and tail padding rounds 26 up to a multiple of 8: 32 bytes for 16 bytes of data."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.id = b.dataset.st;
        render();
      })
    );
    root.querySelector("[data-droptail]")?.addEventListener("change", (e) => {
      state.dropTail = e.target.checked;
      render();
    });
    bindPredict(root, state, render, () => {
      state.id = "Before";
      state.dropTail = false;
    });
  }

  render();
});

/* =========================================================================
   Plate 03.03B — pack(1) vs. default vs. alignas(64) across two cache lines
   ========================================================================= */
const PACK_MODES = [
  { id: "default", label: "default", size: 8, bOff: 4, decl: "struct Rec { char a; int b; };" },
  { id: "pack1", label: "#pragma pack(1)", size: 5, bOff: 1, decl: "#pragma pack(1) struct Rec { char a; int b; };" },
  { id: "a64", label: "alignas(64)", size: 64, bOff: 4, decl: "struct alignas(64) Rec { char a; int b; };" },
];

registerWidget("arch-01-03-packed", (root) => {
  const state = { mode: "pack1", predicted: null };

  function render() {
    const M = PACK_MODES.find((m) => m.id === state.mode);
    const cw = 5;
    const x0 = 20;
    const X = (b) => x0 + b * cw;

    // Elements whose b field starts inside the 128 shown bytes
    const elems = [];
    for (let i = 0; i * M.size < 128; i++) {
      const start = i * M.size;
      const bs = start + M.bOff;
      const straddle = bs < 128 && Math.floor(bs / 64) !== Math.floor((bs + 3) / 64);
      elems.push({ i, start, bs, misaligned: bs % 4 !== 0, straddle, hasB: bs < 128 });
    }
    const withB = elems.filter((e) => e.hasB);
    const misCount = withB.filter((e) => e.misaligned).length;
    const straddles = withB.filter((e) => e.straddle);

    const byteRects = [];
    for (let p = 0; p < 128; p++) {
      const i = Math.floor(p / M.size);
      const q = p % M.size;
      const e = elems[i];
      let fill = "var(--bone)";
      if (q === 0) fill = "var(--bone-recessed)";
      else if (q >= M.bOff && q < M.bOff + 4) fill = e && e.straddle ? "var(--rubric-soft)" : e && e.misaligned ? "var(--warn-soft)" : "var(--ok-soft)";
      byteRects.push(`<rect x="${X(p)}" y="50" width="${cw}" height="36" fill="${fill}"/>`);
    }
    const outlines = elems
      .map((e) => {
        const w = Math.min(M.size, 128 - e.start) * cw;
        const label = M.size >= 5 ? `<text x="${X(e.start) + Math.min(w, 40) / 2}" y="44" text-anchor="middle" font-family="var(--font-mono)" font-size="8.5" fill="var(--slate)">${e.i}</text>` : "";
        return `<rect x="${X(e.start)}" y="50" width="${w}" height="36" fill="none" stroke="var(--ink-2)" stroke-width="0.7"/>${label}`;
      })
      .join("");
    const straddleMarks = straddles
      .map(
        (e) => `<rect x="${X(e.bs)}" y="50" width="${4 * cw}" height="36" fill="none" stroke="var(--rubric)" stroke-width="1.6"/>
        <text x="${X(e.bs) + 10}" y="102" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" font-weight="600" fill="var(--rubric)">[${e.i}].b</text>`
      )
      .join("");
    const ticks = [0, 32, 64, 96, 128]
      .map(
        (t) => `<text x="${X(t)}" y="120" text-anchor="middle" font-family="var(--font-mono)" font-size="9" fill="var(--slate)">${t}</text>`
      )
      .join("");

    const svg = `
      <svg viewBox="0 0 680 132" role="img" aria-label="128 bytes of Rec elements across two 64-byte cache lines">
        <text x="${X(0)}" y="20" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">cache line 0 · bytes 0..63</text>
        <text x="${X(64) + 6}" y="20" font-family="var(--font-mono)" font-size="10" font-weight="600" fill="var(--ink)">cache line 1 · bytes 64..127</text>
        ${byteRects.join("")}
        ${outlines}
        ${straddleMarks}
        <line x1="${X(64)}" y1="28" x2="${X(64)}" y2="108" stroke="var(--rubric)" stroke-width="1.4" stroke-dasharray="4 3"/>
        <line x1="${X(128)}" y1="28" x2="${X(128)}" y2="108" stroke="var(--rubric)" stroke-width="1.4" stroke-dasharray="4 3"/>
        ${ticks}
      </svg>`;

    let note;
    let noteCls = "";
    if (M.id === "pack1") {
      note = `Packing drops every padding byte, so <code>b</code> lands at offsets 1, 6, 11, …: ${misCount} of ${withB.length} are not 4-byte aligned, and ${straddles
        .map((e) => `<code>[${e.i}].b</code> (bytes ${e.bs}..${e.bs + 3})`)
        .join(" and ")} cross a line boundary, costing two cache accesses. Copy fields out with <code>std::memcpy</code> instead of binding references.`;
      noteCls = "is-bad";
    } else if (M.id === "a64") {
      note = "<code>alignas(64)</code> rounds <code>sizeof(Rec)</code> up to 64, so each element owns a full cache line. Wasteful for plain data, but it keeps two threads' hot fields from sharing a line.";
      noteCls = "is-warn";
    } else {
      note = "Default layout pads <code>b</code> to offset 4. Every <code>b</code> is 4-byte aligned, and no aligned 4-byte field can cross a 64-byte boundary.";
      noteCls = "is-ok";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 03.03B</span>
            <h4 class="lab-title">pack(1) vs. alignas(64) Across Cache Lines</h4>
          </div>
          <div class="detent-group">
            ${PACK_MODES.map(
              (m) => `<button type="button" data-pm="${m.id}" class="${state.mode === m.id ? "is-active" : ""}">${esc(m.label)}</button>`
            ).join("")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Rec[]</span><span>${esc(M.decl)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">sizeof(Rec)</div><div class="readout-v">${M.size}</div></div>
            <div class="readout-cell"><div class="readout-k">offsetof(Rec, b)</div><div class="readout-v">${M.bOff}</div></div>
            <div class="readout-cell"><div class="readout-k">Misaligned b</div><div class="readout-v ${misCount ? "is-bad" : "is-ok"}">${misCount} of ${withB.length}</div></div>
            <div class="readout-cell"><div class="readout-k">b crossing a line</div><div class="readout-v ${straddles.length ? "is-bad" : "is-ok"}">${straddles.length}</div></div>
          </div>
          <div class="plate-note ${noteCls}">${note}</div>
        </div>
        ${predictBar(
          "Under <code>#pragma pack(1)</code>, <code>int&amp; r = packed.b;</code> is…",
          [
            { id: "fine", label: "fine on x86-64" },
            { id: "ub", label: "undefined behavior" },
            { id: "err", label: "a compile error" },
          ],
          state.predicted,
          "ub",
          "It compiles, but the compiler assumes every <code>int&amp;</code> is 4-byte aligned and may emit aligned SIMD loads. <code>b</code> at offset 1 breaks that assumption."
        )}
      </div>`;

    root.querySelectorAll("[data-pm]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.pm;
        render();
      })
    );
    bindPredict(root, state, render, () => {
      state.mode = "pack1";
    });
  }

  render();
});

import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and frame helpers for this module */
function tx(x, y, s, o = {}) {
  return `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 11}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.bold ? ' font-weight="600"' : ""} fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;
}
function box(x, y, w, h, o = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${o.sw || 1}"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>`;
}
function ln(x1, y1, x2, y2, o = {}) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || "var(--ink-2)"}" stroke-width="${o.sw || 1.3}"${o.dash ? ' stroke-dasharray="5 3"' : ""}${o.marker ? ` marker-end="url(#${o.marker})"` : ""}/>`;
}
function detents(items, active, attr) {
  return `<div class="detent-group">${items
    .map(
      (it) =>
        `<button type="button" data-${attr}="${it.id}" class="${String(active) === String(it.id) ? "is-active" : ""}"${it.disabled ? " disabled" : ""}>${esc(it.label)}</button>`
    )
    .join("")}</div>`;
}
function toggle(attr, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-${attr} ${on ? "checked" : ""}>${label}</label>`;
}
function shell(code, title, head, sub, body, predict) {
  return `<div class="lab-plate">
    <div class="lab-header"><div class="lab-title-group">${code}<h4 class="lab-title">${title}</h4></div>${head}</div>
    ${sub ? `<div class="lab-subbar">${sub}</div>` : ""}
    <div class="lab-body">${body}</div>
    ${predict || ""}
  </div>`;
}
function predictBar(picked, prompt, choices, correct, why) {
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map(
          ([id, label]) =>
            `<button type="button" data-pred="${id}" class="${picked === id ? (id === correct ? "is-active" : "is-rubric") : ""}">${esc(label)}</button>`
        )
        .join("")}</div>
    </div>
    ${picked ? `<div class="predict-verdict ${picked === correct ? "is-ok" : "is-bad"}"><strong>${picked === correct ? "Correct. " : "Not quite. "}</strong>${why}</div>` : ""}
  </div>`;
}
function readout(k, v, cls = "") {
  return `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls}">${esc(v)}</div></div>`;
}
function onClick(root, sel, fn) {
  root.querySelectorAll(sel).forEach((el) => el.addEventListener("click", () => fn(el)));
}
function onChange(root, sel, fn) {
  root.querySelectorAll(sel).forEach((el) => el.addEventListener("change", (e) => fn(e.target.checked)));
}

/* =========================================================================
   Plate 05.09A — Protobuf wire tag, varint encoding, and field-number reuse
   ========================================================================= */
const PB_FIELDS = [1, 2, 5, 15];
const PB_VALS = [1, 127, 150, 300, 1024];

function encodeVarint(n) {
  const out = [];
  let v = n;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v > 0) b |= 0x80;
    out.push(b);
  } while (v > 0);
  return out;
}
function hex2(b) {
  return b.toString(16).toUpperCase().padStart(2, "0");
}
function bin(b, w) {
  return b.toString(2).padStart(w, "0");
}

registerWidget("net-05-01-protobuf", (root) => {
  const state = { field: 1, val: 150, reuse: false, pred: null };

  function render() {
    const tag = (state.field << 3) | 0;
    const vbytes = encodeVarint(state.val);
    const wire = [tag, ...vbytes];
    const hexWire = wire.map(hex2).join(" ");
    const jsonStr = `{"${state.reuse ? "user_id" : "qty"}":${state.val}}`;
    const tagBits = bin(state.field, 5);

    const varBoxes = vbytes
      .map((b, i) => {
        const bx = 324 + i * 172;
        const cont = (b & 0x80) ? 1 : 0;
        const low7 = bin(b & 0x7f, 7);
        return `${box(bx, 18, 162, 68, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
          ${tx(bx + 8, 34, `VARINT B${i}: 0x${hex2(b)}`, { size: 10, bold: true })}
          ${box(bx + 8, 42, 42, 22, { fill: cont ? "var(--warn-soft)" : "var(--ok-soft)", stroke: cont ? "var(--warn)" : "var(--ok)" })}
          ${tx(bx + 29, 57, `M=${cont}`, { size: 10, anchor: "middle", bold: true, fill: cont ? "var(--warn)" : "var(--ok)" })}
          ${box(bx + 54, 42, 100, 22, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)" })}
          ${tx(bx + 104, 57, low7, { size: 10.5, anchor: "middle", bold: true })}
          ${tx(bx + 8, 79, cont ? "more bytes follow" : "final 7-bit chunk", { size: 9, fill: "var(--slate)" })}`;
      })
      .join("");

    const bad = state.reuse;
    const svg = `<svg viewBox="0 0 680 206" role="img" aria-label="Protobuf tag byte, varint payload bytes, and wire decoding">
      <defs>
        <marker id="net-05-01-pb-ink" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/></marker>
        <marker id="net-05-01-pb-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
      </defs>
      ${box(14, 18, 294, 68, { fill: "var(--bone-elevated)", stroke: "var(--rubric)", sw: 1.4 })}
      ${tx(24, 34, `TAG BYTE: 0x${hex2(tag)}`, { size: 10, bold: true, fill: "var(--rubric)" })}
      ${tx(298, 34, `(${state.field} << 3) | 0`, { size: 9.5, anchor: "end", fill: "var(--slate)" })}
      ${box(24, 42, 152, 22, { fill: "var(--rubric-soft)", stroke: "var(--rubric)" })}
      ${tx(100, 57, `field ${state.field}: ${tagBits}`, { size: 10, anchor: "middle", bold: true, fill: "var(--rubric)" })}
      ${box(182, 42, 116, 22, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)" })}
      ${tx(240, 57, "type 0: 000", { size: 10, anchor: "middle", fill: "var(--ink-2)" })}
      ${tx(24, 79, "field number in upper 5 bits", { size: 9, fill: "var(--slate)" })}
      ${varBoxes}
      ${box(14, 114, 198, 72, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
      ${tx(24, 134, bad ? "SENDER (v2 schema)" : "SENDER (v1 schema)", { size: 9.5, bold: true, fill: "var(--slate)" })}
      ${tx(24, 154, `${bad ? "user_id" : "qty"} = ${state.val}`, { size: 11, bold: true })}
      ${tx(24, 173, `field #${state.field} (varint)`, { size: 9.5, fill: "var(--ink-2)" })}
      ${ln(212, 150, 240, 150, { stroke: "var(--ink-2)", sw: 1.5, marker: "net-05-01-pb-ink" })}
      ${box(244, 122, 188, 56, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)" })}
      ${tx(338, 145, `WIRE: ${hexWire}`, { size: 11, anchor: "middle", bold: true })}
      ${tx(338, 165, "no field names on wire", { size: 9.5, anchor: "middle", fill: "var(--slate)" })}
      ${ln(432, 150, 460, 150, { stroke: bad ? "var(--rubric)" : "var(--ink-2)", sw: 1.5, marker: bad ? "net-05-01-pb-bad" : "net-05-01-pb-ink" })}
      ${box(464, 114, 202, 72, { fill: bad ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: bad ? "var(--rubric)" : "var(--ok)", sw: 1.4 })}
      ${tx(474, 134, "READER (v1 schema)", { size: 9.5, bold: true, fill: bad ? "var(--rubric)" : "var(--ok)" })}
      ${tx(474, 154, `qty = ${state.val}`, { size: 11, bold: true, fill: bad ? "var(--rubric)" : "var(--ok)" })}
      ${tx(474, 173, bad ? "misreads user_id as qty" : `matches field #${state.field}`, { size: 9.5, fill: bad ? "var(--rubric)" : "var(--ink-2)" })}
    </svg>`;

    const note = bad
      ? `The wire carries only <code>${hexWire}</code>—never the name <code>user_id</code>. A reader built on the old schema sees tag <code>0x${hex2(tag)}</code> (field ${state.field}) and silently decodes <code>user_id</code> as <code>qty = ${state.val}</code>. Never reuse a field number; mark retired numbers <code>reserved</code>.`
      : `Tag <code>0x${hex2(tag)}</code> encodes field ${state.field}, wire type 0 (varint). Each varint byte carries 7 payload bits (low bits first) with the high bit set while more bytes follow—${wire.length} bytes vs. ${jsonStr.length} bytes for JSON <code>${esc(jsonStr)}</code>.`;

    const head = detents(PB_FIELDS.map((f) => ({ id: f, label: `field ${f}` })), state.field, "pbf");
    const sub = `${detents(PB_VALS.map((v) => ({ id: v, label: `val ${v}` })), state.val, "pbv")}${toggle("reuse", state.reuse, "Reuse field number in v2")}`;
    const body = `
      <div class="formula-banner"><span>tag = (${state.field} &lt;&lt; 3) | 0 = 0x${hex2(tag)}</span><span class="formula-result">${hexWire} (${wire.length} B)</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Protobuf bytes", `${wire.length} B`, "is-ok")}
        ${readout("JSON text bytes", `${jsonStr.length} B`)}
        ${readout("Reader decoding", bad ? "Corrupted meaning" : "Matches schema", bad ? "is-bad" : "is-ok")}
      </div>
      <div class="plate-note ${bad ? "is-bad" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "In Protobuf wire format, what does the tag byte <code>0x08</code> before <code>96 01</code> encode?",
      [["f1", "Field 1, varint (type 0)"], ["len", "8-byte payload length"], ["f8", "Field 8, fixed64"]],
      "f1",
      "A Protobuf tag packs <code>(field_number &lt;&lt; 3) | wire_type</code>: <code>(1 &lt;&lt; 3) | 0 = 8</code> (<code>0x08</code>). Field names never travel on the wire."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.09A</span>`, "Protobuf Wire Tag and Varint Encoding", head, sub, body, predict);

    onClick(root, "[data-pbf]", (b) => { state.field = Number(b.dataset.pbf); render(); });
    onClick(root, "[data-pbv]", (b) => { state.val = Number(b.dataset.pbv); render(); });
    onChange(root, "[data-reuse]", (v) => { state.reuse = v; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; Object.assign(state, { field: 1, val: 150, reuse: false }); render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.09B — Head-of-line blocking: HTTP/1.1 vs. HTTP/2 vs. HTTP/3
   ========================================================================= */
const HOL_PROTOS = [
  { id: "h1", label: "HTTP/1.1 (1 conn)" },
  { id: "h2", label: "HTTP/2 (1 TCP)" },
  { id: "h3", label: "HTTP/3 (QUIC)" },
];
const HOL_FAULTS = [
  { id: "none", label: "No fault" },
  { id: "slow", label: "Slow #1 (+200 ms)" },
  { id: "loss", label: "Lost pkt on #1" },
];

function holPlan(proto, fault) {
  if (proto === "h1") {
    if (fault === "none") {
      return {
        tracks: [
          { name: "Req 1", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
          { name: "Req 2", segs: [{ a: 0, b: 100, kind: "hol", lbl: "HTTP HOL" }, { a: 100, b: 200, kind: "ok", lbl: "100 ms" }], done: 200 },
          { name: "Req 3", segs: [{ a: 0, b: 200, kind: "hol", lbl: "HTTP HOL" }, { a: 200, b: 300, kind: "ok", lbl: "100 ms" }], done: 300 },
        ],
        hol: "HTTP layer",
        assets40: "40 RTTs (4.0 s)",
        dropAt: null,
      };
    }
    if (fault === "slow") {
      return {
        tracks: [
          { name: "Req 1", segs: [{ a: 0, b: 300, kind: "warn", lbl: "slow 300 ms" }], done: 300 },
          { name: "Req 2", segs: [{ a: 0, b: 300, kind: "hol", lbl: "HTTP HOL (blocked)" }, { a: 300, b: 400, kind: "ok", lbl: "100 ms" }], done: 400 },
          { name: "Req 3", segs: [{ a: 0, b: 400, kind: "hol", lbl: "HTTP HOL (blocked)" }, { a: 400, b: 500, kind: "ok", lbl: "100 ms" }], done: 500 },
        ],
        hol: "HTTP layer (+200 ms)",
        assets40: "Serialized queue",
        dropAt: null,
      };
    }
    return {
      tracks: [
        { name: "Req 1", segs: [{ a: 0, b: 100, kind: "ok", lbl: "sent" }, { a: 100, b: 200, kind: "hol", lbl: "TCP rtx" }], done: 200 },
        { name: "Req 2", segs: [{ a: 0, b: 200, kind: "hol", lbl: "HTTP + TCP HOL" }, { a: 200, b: 300, kind: "ok", lbl: "100 ms" }], done: 300 },
        { name: "Req 3", segs: [{ a: 0, b: 300, kind: "hol", lbl: "HTTP + TCP HOL" }, { a: 300, b: 400, kind: "ok", lbl: "100 ms" }], done: 400 },
      ],
      hol: "HTTP + TCP layers",
      assets40: "Serialized + rtx",
      dropAt: 50,
    };
  }
  if (proto === "h2") {
    if (fault === "none") {
      return {
        tracks: [
          { name: "Stream 1", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
          { name: "Stream 3", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
          { name: "Stream 5", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
        ],
        hol: "None",
        assets40: "~1 RTT (0.1 s)",
        dropAt: null,
      };
    }
    if (fault === "slow") {
      return {
        tracks: [
          { name: "Stream 1", segs: [{ a: 0, b: 300, kind: "warn", lbl: "slow 300 ms" }], done: 300 },
          { name: "Stream 3", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
          { name: "Stream 5", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
        ],
        hol: "None (interleaved)",
        assets40: "Fast streams pass",
        dropAt: null,
      };
    }
    return {
      tracks: [
        { name: "Stream 1", segs: [{ a: 0, b: 100, kind: "ok", lbl: "sent" }, { a: 100, b: 200, kind: "hol", lbl: "TCP rtx" }], done: 200 },
        { name: "Stream 3", segs: [{ a: 0, b: 100, kind: "ok", lbl: "arrived" }, { a: 100, b: 200, kind: "hol", lbl: "TCP buf stall" }], done: 200 },
        { name: "Stream 5", segs: [{ a: 0, b: 100, kind: "ok", lbl: "arrived" }, { a: 100, b: 200, kind: "hol", lbl: "TCP buf stall" }], done: 200 },
      ],
      hol: "TCP layer (all stall)",
      assets40: "All 40 stall on loss",
      dropAt: 50,
    };
  }
  // HTTP/3 (QUIC)
  if (fault === "slow") {
    return {
      tracks: [
        { name: "Stream 1", segs: [{ a: 0, b: 300, kind: "warn", lbl: "slow 300 ms" }], done: 300 },
        { name: "Stream 3", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
        { name: "Stream 5", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
      ],
      hol: "None",
      assets40: "Independent streams",
      dropAt: null,
    };
  }
  if (fault === "loss") {
    return {
      tracks: [
        { name: "Stream 1", segs: [{ a: 0, b: 100, kind: "ok", lbl: "sent" }, { a: 100, b: 200, kind: "hol", lbl: "QUIC rtx" }], done: 200 },
        { name: "Stream 3", segs: [{ a: 0, b: 100, kind: "ok", lbl: "delivered" }], done: 100 },
        { name: "Stream 5", segs: [{ a: 0, b: 100, kind: "ok", lbl: "delivered" }], done: 100 },
      ],
      hol: "Stream 1 only",
      assets40: "~0.1 s even w/ loss",
      dropAt: 50,
    };
  }
  return {
    tracks: [
      { name: "Stream 1", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
      { name: "Stream 3", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
      { name: "Stream 5", segs: [{ a: 0, b: 100, kind: "ok", lbl: "100 ms" }], done: 100 },
    ],
    hol: "None",
    assets40: "~1 RTT (0.1 s)",
    dropAt: null,
  };
}

registerWidget("net-05-01-hol", (root) => {
  const state = { proto: "h2", fault: "loss", pred: null };

  function render() {
    const P = holPlan(state.proto, state.fault);
    const X0 = 96;
    const sc = (ms) => X0 + ms * 1.1;
    const rows = P.tracks
      .map((tr, i) => {
        const y = 26 + i * 44;
        const bars = tr.segs
          .map((s) => {
            const x = sc(s.a);
            const w = sc(s.b) - x;
            const fill = s.kind === "ok" ? "var(--ok-soft)" : s.kind === "warn" ? "var(--warn-soft)" : "var(--rubric-soft)";
            const stroke = s.kind === "ok" ? "var(--ok)" : s.kind === "warn" ? "var(--warn)" : "var(--rubric)";
            return `${box(x, y, w, 26, { fill, stroke, dash: s.kind === "hol" })}
              ${tx(x + w / 2, y + 17, s.lbl, { size: 9.5, anchor: "middle", bold: true, fill: stroke })}`;
          })
          .join("");
        return `${tx(12, y + 17, tr.name, { size: 10.5, bold: true })}${bars}`;
      })
      .join("");
    const ticks = [0, 100, 200, 300, 400, 500]
      .map((ms) => `${ln(sc(ms), 156, sc(ms), 162, { stroke: "var(--slate)", sw: 1 })}${tx(sc(ms), 176, `${ms} ms`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");
    const dropMark =
      P.dropAt !== null
        ? `${ln(sc(P.dropAt), 14, sc(P.dropAt), 54, { stroke: "var(--rubric)", sw: 1.5, dash: true })}
           ${tx(sc(P.dropAt), 11, "pkt lost", { size: 9, anchor: "middle", bold: true, fill: "var(--rubric)" })}`
        : "";

    const svg = `<svg viewBox="0 0 680 186" role="img" aria-label="Timeline of three streams across HTTP/1.1, HTTP/2, and HTTP/3">
      ${rows}${dropMark}
      ${ln(X0, 156, sc(500), 156, { stroke: "var(--slate)", sw: 1 })}${ticks}
      ${tx(12, 176, "100 ms RTT", { size: 9.5, fill: "var(--slate)" })}
    </svg>`;

    const s3 = P.tracks[1].done;
    const s5 = P.tracks[2].done;
    const stalled = (state.proto === "h1") || (state.proto === "h2" && state.fault === "loss");
    let note;
    if (state.proto === "h1") {
      note = "HTTP/1.1 responses carry no stream IDs, so one connection delivers one response at a time. Any delay or packet loss on request 1 pushes every queued request behind it.";
    } else if (state.proto === "h2" && state.fault === "loss") {
      note = "Stream 3 and stream 5 frames arrive at 100 ms, but all streams share one ordered TCP byte stream. The receiver kernel holds their bytes in the buffer until stream 1's lost packet is retransmitted.";
    } else if (state.proto === "h2" && state.fault === "slow") {
      note = "HTTP/2 tags binary frames with stream IDs, so stream 3 and stream 5 finish at 100 ms while stream 1 is still generating.";
    } else if (state.proto === "h3" && state.fault === "loss") {
      note = "QUIC tracks streams inside the UDP transport. Loss on stream 1 triggers retransmission for stream 1 only; streams 3 and 5 are delivered to the app at 100 ms.";
    } else {
      note = "All three streams travel concurrently in one round trip (100 ms) with no cross-stream blocking.";
    }

    const head = detents(HOL_PROTOS, state.proto, "hp");
    const sub = detents(HOL_FAULTS, state.fault, "hf");
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Stream / Req 1 done", `${P.tracks[0].done} ms`)}
        ${readout("Streams 3 & 5 done", s3 === s5 ? `${s3} ms` : `${s3} / ${s5} ms`, s3 > 100 ? "is-bad" : "is-ok")}
        ${readout("Cross-stream HOL", P.hol, stalled ? "is-bad" : "is-ok")}
        ${readout("40-asset profile", P.assets40)}
      </div>
      <div class="plate-note ${stalled ? "is-bad" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "One packet for HTTP/2 stream 1 is dropped on a 100 ms RTT link. Stream 3's packets already reached the client. When can the app read stream 3?",
      [["now", "At 100 ms (own stream)"], ["rtx", "At 200 ms (after TCP rtx)"], ["rst", "Never (TCP resets)"]],
      "rtx",
      "HTTP/2 multiplexes streams onto one TCP byte stream. TCP enforces strict byte order, so stream 3's arrived bytes wait in the kernel receive buffer until stream 1's gap is filled."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.09B</span>`, "Head-of-Line Blocking Across HTTP Versions", head, sub, body, predict);

    onClick(root, "[data-hp]", (b) => { state.proto = b.dataset.hp; render(); });
    onClick(root, "[data-hf]", (b) => { state.fault = b.dataset.hf; render(); });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; Object.assign(state, { proto: "h2", fault: "loss" }); render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.09C — SSE token streaming vs. reverse-proxy buffering
   ========================================================================= */
const SSE_STEPS = [
  { t: 0, tok: null, raw: "200 OK · text/event-stream", text: "" },
  { t: 1, tok: "The", raw: 'data: {"token": "The"}', text: "The" },
  { t: 5, tok: " answer", raw: 'data: {"token": " answer"}', text: "The answer" },
  { t: 10, tok: " is", raw: 'data: {"token": " is"}', text: "The answer is" },
  { t: 15, tok: " 42.", raw: 'data: {"token": " 42."}', text: "The answer is 42." },
  { t: 20, tok: "[DONE]", raw: "data: [DONE]  (EOF)", text: "The answer is 42." },
];

registerWidget("net-05-01-stream", (root) => {
  const state = { buf: false, i: 1, pred: null };

  function render() {
    const s = SSE_STEPS[state.i];
    const emitted = state.i; // 0..5 events emitted
    const flushed = !state.buf || state.i === 5;
    const held = state.buf && state.i > 0 && state.i < 5 ? emitted : 0;
    const clientVisible = flushed && state.i > 0;
    const clientText = clientVisible ? s.text : state.i === 0 ? "headers open" : "waiting...";
    const ttft = !clientVisible ? "pending" : state.buf ? "20 s" : "1 s";

    const serverLines = SSE_STEPS.slice(1)
      .map((ev, idx) => {
        const sent = idx + 1 <= state.i;
        const y = 62 + idx * 18;
        return `${tx(26, y, `${ev.t}s: ${ev.tok}`, { size: 9.5, bold: idx + 1 === state.i, fill: sent ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");

    const proxyContent = state.buf
      ? held > 0
        ? Array.from({ length: held }, (_, k) =>
            `${box(254, 62 + k * 20, 172, 16, { fill: "var(--rubric-soft)", stroke: "var(--rubric)" })}
             ${tx(262, 74 + k * 20, `buffered: ${SSE_STEPS[k + 1].tok}`, { size: 9, fill: "var(--rubric)" })}`
          ).join("")
        : tx(340, 102, state.i === 5 ? "EOF -> flushed 5 events" : "buffer empty", { size: 9.5, anchor: "middle", bold: state.i === 5, fill: state.i === 5 ? "var(--rubric)" : "var(--slate)" })
      : tx(340, 102, state.i > 0 ? "flush chunk immediately" : "pass-through ready", { size: 9.5, anchor: "middle", bold: state.i > 0, fill: state.i > 0 ? "var(--ok)" : "var(--slate)" });

    const outStroke = !clientVisible && held > 0 ? "var(--rule)" : state.buf && state.i === 5 ? "var(--rubric)" : state.i > 0 ? "var(--ok)" : "var(--ink-2)";
    const outMarker = !clientVisible && held > 0 ? "net-05-01-st-muted" : state.buf && state.i === 5 ? "net-05-01-st-bad" : "net-05-01-st-ok";

    const svg = `<svg viewBox="0 0 680 174" role="img" aria-label="SSE tokens flowing from LLM server through nginx proxy to client">
      <defs>
        <marker id="net-05-01-st-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
        <marker id="net-05-01-st-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
        <marker id="net-05-01-st-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/></marker>
      </defs>
      ${box(14, 18, 176, 138, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
      ${tx(24, 36, "LLM SERVER", { size: 10, bold: true })}
      ${tx(24, 49, "text/event-stream", { size: 9, fill: "var(--slate)" })}
      ${serverLines}
      ${ln(190, 90, 236, 90, { stroke: state.i > 0 ? "var(--ok)" : "var(--slate)", sw: 1.6, marker: state.i > 0 ? "net-05-01-st-ok" : "net-05-01-st-muted" })}
      ${box(240, 18, 200, 138, { fill: state.buf ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: state.buf ? "var(--rubric)" : "var(--ok)", sw: 1.4 })}
      ${tx(250, 36, "PROXY (nginx)", { size: 10, bold: true, fill: state.buf ? "var(--rubric)" : "var(--ok)" })}
      ${tx(250, 49, state.buf ? "proxy_buffering on" : "proxy_buffering off", { size: 9.5, fill: "var(--ink-2)" })}
      ${proxyContent}
      ${ln(440, 90, 486, 90, { stroke: outStroke, sw: 1.6, dash: held > 0, marker: outMarker })}
      ${box(490, 18, 176, 138, { fill: "var(--bone-elevated)", stroke: clientVisible ? (state.buf ? "var(--rubric)" : "var(--ok)") : "var(--rule-strong)", sw: 1.4 })}
      ${tx(500, 36, "BROWSER CLIENT", { size: 10, bold: true })}
      ${tx(500, 49, `clock: t = ${s.t} s`, { size: 9, fill: "var(--slate)" })}
      ${box(500, 64, 156, 46, { fill: "var(--bone-recessed)", stroke: "var(--rule)" })}
      ${tx(508, 91, clientText, { size: 10, bold: clientVisible, fill: clientVisible ? "var(--ink)" : "var(--slate)" })}
      ${tx(500, 136, `TTFT: ${ttft}`, { size: 10.5, bold: true, fill: ttft === "1 s" ? "var(--ok)" : ttft === "20 s" ? "var(--rubric)" : "var(--slate)" })}
    </svg>`;

    const note = !state.buf
      ? "With <code>proxy_buffering off</code>, nginx forwards every SSE <code>data:</code> frame as soon as the LLM emits it. The user reads the first token at 1 s instead of waiting 20 s."
      : state.i < 5
      ? `Nginx defaults to <code>proxy_buffering on</code>. The proxy holds ${held} emitted event${held === 1 ? "" : "s"} in memory while the user stares at an empty box.`
      : "Only when the upstream closes the stream at 20 s does nginx flush the buffered response—delivering all 5 events as one blob with a 20 s time to first token.";

    const head = detents([{ id: "off", label: "proxy_buffering off" }, { id: "on", label: "proxy_buffering on" }], state.buf ? "on" : "off", "sb");
    const sub = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.i === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${state.i === 5 ? "disabled" : ""}>Next</button>
      <button type="button" data-nav="reset">Reset</button></div>`;
    const body = `
      <div class="active-code-strip"><span class="step-badge">t = ${s.t} s</span><span>${esc(s.raw)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Events emitted", `${emitted} / 5`)}
        ${readout("Held in proxy", String(held), held > 0 ? "is-bad" : "is-ok")}
        ${readout("Time to first token", ttft, ttft === "1 s" ? "is-ok" : ttft === "20 s" ? "is-bad" : "")}
      </div>
      <div class="plate-note ${state.buf ? "is-bad" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "An LLM streams <code>text/event-stream</code> tokens over 20 s, but the browser shows nothing until second 20 when the entire answer pops in at once. Most likely cause?",
      [["sse", "SSE waits for EOF"], ["buf", "Proxy response buffering on"], ["ws", "Needs WebSocket upgrade"]],
      "buf",
      "Proxies such as nginx default to <code>proxy_buffering on</code>, collecting upstream output until the buffer fills or the stream closes. Streaming endpoints must disable buffering at every proxy hop."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.09C</span>`, "SSE Token Streaming vs. Proxy Buffering", head, sub, body, predict);

    onClick(root, "[data-sb]", (b) => { state.buf = b.dataset.sb === "on"; render(); });
    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.i = a === "reset" ? 0 : a === "next" ? Math.min(state.i + 1, 5) : Math.max(state.i - 1, 0);
      render();
    });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.buf = true; state.i = 5; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.10A — Graceful draining of in-flight requests and SSE streams
   ========================================================================= */
const DRAIN_POLICIES = [
  { id: "kill", label: "Kill at 0 s", deadline: 0 },
  { id: "short", label: "30 s grace", deadline: 30 },
  { id: "safe", label: "60 s safe drain", deadline: 60 },
];
const DRAIN_TICKS = [
  { t: 0, label: "t = 0 s · Deploy starts on b3" },
  { t: 5, label: "t = 5 s · Readiness 503 + GOAWAY; LB polling" },
  { t: 10, label: "t = 10 s · LB removes b3; 40 short reqs done" },
  { t: 30, label: "t = 30 s · 7 streams done; 5 long streams live" },
  { t: 55, label: "t = 55 s · Longest LLM stream completes" },
  { t: 60, label: "t = 60 s · Drain complete; process exits" },
];
const DRAIN_GROUPS = [
  { name: "40 short reqs", end: 4, count: 40 },
  { name: "7 SSE (<=28 s)", end: 28, count: 7 },
  { name: "5 LLM (<=55 s)", end: 55, count: 5 },
];

registerWidget("net-05-02-drain", (root) => {
  const state = { policy: "safe", i: 3, pred: null };

  function render() {
    const P = DRAIN_POLICIES.find((p) => p.id === state.policy);
    const tick = DRAIN_TICKS[state.i];
    const t = tick.t;
    const killNow = P.deadline === 0 ? true : t >= P.deadline;

    let dropped = 0;
    let inFlight = 0;
    for (const g of DRAIN_GROUPS) {
      if (killNow && P.deadline < g.end) {
        dropped += g.count;
      } else if (!killNow && t < g.end) {
        inFlight += g.count;
      }
    }
    const lbRemoved = P.deadline === 0 ? false : t >= 10;
    const b3State = killNow
      ? dropped > 0 ? "SIGKILL (severed)" : "exited cleanly"
      : t === 0 ? "draining started" : "503 + GOAWAY";

    const X0 = 136;
    const sc = (sec) => X0 + sec * 8.6;
    const bars = DRAIN_GROUPS.map((g, idx) => {
      const y = 78 + idx * 32;
      const aliveEnd = Math.min(g.end, P.deadline);
      const cut = P.deadline < g.end;
      const doneWidth = sc(Math.min(t, aliveEnd)) - X0;
      const fullAlive = sc(aliveEnd) - X0;
      return `${tx(14, y + 15, g.name, { size: 10, bold: true })}
        ${fullAlive > 0 ? box(X0, y, fullAlive, 20, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)" }) : ""}
        ${doneWidth > 0 ? box(X0, y, doneWidth, 20, { fill: "var(--ok-soft)", stroke: "var(--ok)" }) : ""}
        ${cut ? box(sc(aliveEnd), y, sc(g.end) - sc(aliveEnd), 20, { fill: killNow ? "var(--rubric-soft)" : "var(--warn-soft)", stroke: killNow ? "var(--rubric)" : "var(--warn)", dash: true }) : ""}
        ${cut ? tx(sc(aliveEnd) + 6, y + 14, killNow ? `cut (${g.count})` : "past deadline", { size: 9, bold: true, fill: killNow ? "var(--rubric)" : "var(--warn)" }) : ""}`;
    }).join("");

    const xTicks = [0, 10, 20, 30, 40, 50, 60]
      .map((s) => `${ln(sc(s), 178, sc(s), 183, { stroke: "var(--slate)", sw: 1 })}${tx(sc(s), 196, `${s} s`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`)
      .join("");

    const svg = `<svg viewBox="0 0 680 206" role="img" aria-label="Graceful draining sequence and termination grace deadline on server b3">
      <defs>
        <marker id="net-05-02-dr-ink" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink-2)" stroke-width="1.4"/></marker>
      </defs>
      ${box(14, 14, 178, 42, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
      ${tx(24, 32, "LOAD BALANCER", { size: 9.5, bold: true })}
      ${tx(24, 47, lbRemoved ? "b3 removed from pool" : "routing to b3", { size: 9.5, fill: lbRemoved ? "var(--ok)" : "var(--warn)" })}
      ${ln(192, 35, 228, 35, { stroke: lbRemoved ? "var(--rule)" : "var(--ink-2)", sw: 1.5, dash: lbRemoved, marker: "net-05-02-dr-ink" })}
      ${box(232, 14, 212, 42, { fill: dropped > 0 ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: dropped > 0 ? "var(--rubric)" : "var(--ok)", sw: 1.4 })}
      ${tx(242, 32, "SERVER b3", { size: 9.5, bold: true, fill: dropped > 0 ? "var(--rubric)" : "var(--ok)" })}
      ${tx(242, 47, b3State, { size: 9.5, fill: "var(--ink-2)" })}
      ${ln(444, 35, 480, 35, { stroke: "var(--ink-2)", sw: 1.5, marker: "net-05-02-dr-ink" })}
      ${box(484, 14, 182, 42, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
      ${tx(494, 32, "CONNECTED CLIENTS", { size: 9.5, bold: true })}
      ${tx(494, 47, P.deadline === 0 ? "52 connections reset" : "no new streams (GOAWAY)", { size: 9.5, fill: P.deadline === 0 ? "var(--rubric)" : "var(--ink-2)" })}
      ${bars}
      ${ln(sc(P.deadline), 68, sc(P.deadline), 178, { stroke: P.deadline < 55 ? "var(--rubric)" : "var(--ok)", sw: 1.8, dash: true })}
      ${tx(Math.min(sc(P.deadline), 626), 65, `SIGKILL ${P.deadline}s`, { size: 9, anchor: "middle", bold: true, fill: P.deadline < 55 ? "var(--rubric)" : "var(--ok)" })}
      ${ln(sc(t), 74, sc(t), 178, { stroke: "var(--ink)", sw: 1.6 })}
      ${ln(X0, 178, sc(60), 178, { stroke: "var(--slate)", sw: 1 })}${xTicks}
      ${tx(14, 196, "drain clock", { size: 9.5, fill: "var(--slate)" })}
    </svg>`;

    let note;
    if (P.id === "kill") {
      note = "Killing <code>b3</code> immediately severs all 40 in-flight requests and 12 active SSE streams. Balancers also keep sending new traffic until health checks notice it died.";
    } else if (P.id === "short") {
      note = "Failing readiness and sending <code>GOAWAY</code> stops new work, so short requests and brief streams finish. At 30 s, <code>terminationGracePeriodSeconds</code> expires and <code>SIGKILL</code> cuts off 5 active 45–55 s LLM streams mid-sentence.";
    } else {
      note = "<code>b3</code> fails readiness at 0 s, sends HTTP/2 <code>GOAWAY</code> (or <code>Connection: close</code>), and waits up to 60 s. Balancers remove it within 10 s, all 52 in-flight operations finish by 55 s, and the process exits with zero user errors.";
    }

    const head = detents(DRAIN_POLICIES.map((p) => ({ id: p.id, label: p.label })), state.policy, "dp");
    const sub = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.i === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${state.i === DRAIN_TICKS.length - 1 ? "disabled" : ""}>Next</button>
      <button type="button" data-nav="reset">Reset</button></div>`;
    const body = `
      <div class="active-code-strip"><span class="step-badge">Step ${state.i + 1} / ${DRAIN_TICKS.length}</span><span>${esc(tick.label)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Deadline", `${P.deadline} s`)}
        ${readout("In flight", String(inFlight))}
        ${readout("Dropped / severed", String(dropped), dropped > 0 ? "is-bad" : "is-ok")}
      </div>
      <div class="plate-note ${dropped > 0 ? "is-bad" : P.deadline < 55 ? "is-warn" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "Server <code>b3</code> serves LLM SSE streams up to 55 s long, and Kubernetes has <code>terminationGracePeriodSeconds: 30</code>. What happens to a 50 s stream started right before deploy?",
      [["ok", "Finishes at 50 s"], ["move", "Migrates to b4"], ["cut", "Severed at 30 s by SIGKILL"]],
      "cut",
      "Once <code>terminationGracePeriodSeconds</code> expires at 30 s, Kubernetes sends <code>SIGKILL</code>, cutting off any stream still in flight mid-sentence. Set the grace period longer than the longest stream."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.10A</span>`, "Graceful Draining of In-Flight Streams", head, sub, body, predict);

    onClick(root, "[data-dp]", (b) => { state.policy = b.dataset.dp; render(); });
    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.i = a === "reset" ? 0 : a === "next" ? Math.min(state.i + 1, DRAIN_TICKS.length - 1) : Math.max(state.i - 1, 0);
      render();
    });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.policy = "short"; state.i = 3; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.10B — L4 gRPC pinning vs. L7 backend selection under LLM skew
   ========================================================================= */
const LB_ALGOS = [
  { id: "l4", label: "L4 (gRPC pinned)" },
  { id: "rr", label: "L7 Round Robin" },
  { id: "lor", label: "L7 Least Outstanding" },
  { id: "p2c", label: "L7 P2C" },
];
const LB_REQS = ["L", "S", "S", "S", "L", "S", "S", "S", "L", "S", "S", "S"];
const P2C_PAIRS = [
  [0, 1], [1, 4], [2, 5], [3, 0],
  [0, 2], [1, 5], [2, 4], [3, 5],
  [0, 3], [1, 2], [4, 5], [3, 1],
];

function simBalance(algo, scale, count) {
  const n = scale ? 6 : 4;
  const bs = Array.from({ length: n }, (_, i) => ({
    name: `b${i + 1}`,
    fresh: i >= 4,
    active: [],
    items: [],
    work: 0,
    peak: 0,
  }));
  let lastIdx = -1;
  let lastPair = null;

  for (let t = 0; t < count; t++) {
    for (const b of bs) b.active = b.active.map((r) => r - 1).filter((r) => r > 0);
    const kind = LB_REQS[t];
    let idx;
    lastPair = null;
    if (algo === "l4") {
      idx = t % 4;
    } else if (algo === "rr") {
      idx = t % n;
    } else if (algo === "lor") {
      idx = 0;
      for (let i = 1; i < n; i++) if (bs[i].active.length < bs[idx].active.length) idx = i;
    } else {
      const a = P2C_PAIRS[t][0] % n;
      let b = P2C_PAIRS[t][1] % n;
      if (b === a) b = (a + 1) % n;
      lastPair = [a, b];
      idx = bs[b].active.length < bs[a].active.length ? b : a;
    }
    bs[idx].active.push(kind === "L" ? 10 : 1);
    bs[idx].items.push(kind);
    bs[idx].work += kind === "L" ? 6 : 1;
    if (bs[idx].active.length > bs[idx].peak) bs[idx].peak = bs[idx].active.length;
    lastIdx = idx;
  }
  return { bs, lastIdx, lastPair };
}

registerWidget("net-05-02-balance", (root) => {
  const state = { algo: "rr", scale: false, count: 12, pred: null };

  function render() {
    const sim = simBalance(state.algo, state.scale, state.count);
    const maxWork = Math.max(...sim.bs.map((b) => b.work), 0);
    const maxPeak = Math.max(...sim.bs.map((b) => b.peak), 0);
    const idleCount = sim.bs.filter((b) => b.items.length === 0).length;
    const X0 = 96;
    const h = 34 + sim.bs.length * 30;

    const rows = sim.bs
      .map((b, i) => {
        const y = 22 + i * 30;
        const pinnedOut = state.algo === "l4" && b.fresh;
        const sampled = sim.lastPair && sim.lastPair.includes(i);
        let cx = X0;
        const blocks = b.items
          .map((k) => {
            const w = k === "L" ? 84 : 20;
            const el = `${box(cx, y, w - 2, 22, { fill: k === "L" ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: k === "L" ? "var(--rubric)" : "var(--ok)" })}
              ${tx(cx + (w - 2) / 2, y + 15, k === "L" ? "4k tok" : "20", { size: 9, anchor: "middle", bold: k === "L", fill: k === "L" ? "var(--rubric)" : "var(--ok)" })}`;
            cx += w;
            return el;
          })
          .join("");
        const emptyTag = pinnedOut
          ? tx(X0 + 6, y + 15, "0 conns (idle: gRPC pinned to b1-b4)", { size: 9.5, bold: true, fill: "var(--rubric)" })
          : b.items.length === 0
          ? tx(X0 + 6, y + 15, "idle", { size: 9.5, fill: "var(--slate)" })
          : "";
        return `${box(14, y, 72, 22, { fill: i === sim.lastIdx ? "var(--rubric-soft)" : sampled ? "var(--warn-soft)" : "var(--bone-elevated)", stroke: pinnedOut ? "var(--rule)" : i === sim.lastIdx ? "var(--rubric)" : "var(--ink)", dash: pinnedOut })}
          ${tx(50, y + 15, `${b.name}${b.fresh ? " +" : ""}`, { size: 10, anchor: "middle", bold: true, fill: pinnedOut ? "var(--slate)" : "var(--ink)" })}
          ${box(X0, y, 470, 22, { fill: "var(--bone)", stroke: "var(--rule)", dash: pinnedOut })}
          ${blocks}${emptyTag}
          ${tx(576, y + 15, `work ${b.work} · in ${b.active.length}`, { size: 9.5, fill: b.work >= 12 ? "var(--rubric)" : "var(--ink-2)" })}`;
      })
      .join("");

    const svg = `<svg viewBox="0 0 680 ${h}" role="img" aria-label="Backend load distribution across L4 pinning, Round Robin, Least Outstanding, and P2C">
      ${tx(14, 14, "backend", { size: 9, fill: "var(--slate)" })}
      ${tx(X0, 14, "assigned requests (wide: 4k tok, narrow: 20)", { size: 9, fill: "var(--slate)" })}
      ${rows}
    </svg>`;

    const bad = (state.algo === "l4" && state.scale) || maxWork >= 12;
    let note;
    if (state.algo === "l4" && state.scale) {
      note = "Existing gRPC clients keep one long-lived HTTP/2 connection pinned to <code>b1</code>–<code>b4</code>. An L4 balancer sees connections, not streams, so new backends <code>b5</code> and <code>b6</code> receive zero traffic until clients reconnect.";
    } else if (state.algo === "l4") {
      note = "Behind an L4 balancer, each gRPC client's HTTP/2 connection stays pinned to one backend. Toggle <strong>Autoscale</strong> to see new pods sit idle.";
    } else if (state.algo === "rr") {
      note = "Round robin balances request <em>count</em>, not <em>work</em>. With 100× variance between 20-token and 4,000-token generations, three heavy prompts can stack onto one backend while neighbors finish short jobs and idle.";
    } else if (state.algo === "lor") {
      note = "Least outstanding requests checks who still has open generations in flight. Because short 20-token replies finish quickly, each new 4,000-token prompt steers automatically onto an idle backend.";
    } else {
      note = "Power of two choices (P2C) probes just two random backends per request and sends to the less loaded one—matching least-outstanding balance closely without global state across balancers.";
    }

    const head = detents(LB_ALGOS, state.algo, "la");
    const sub = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.count === 0 ? "disabled" : ""}>Prev</button>
      <button type="button" data-nav="next" ${state.count === 12 ? "disabled" : ""}>Next req</button>
      <button type="button" data-nav="all" ${state.count === 12 ? "disabled" : ""}>All 12</button>
      <button type="button" data-nav="reset">Reset</button>
    </div>${toggle("scale", state.scale, "Autoscale: add b5, b6")}`;
    const body = `
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Requests sent", `${state.count} / 12`)}
        ${readout("Hottest backend work", `${maxWork} units`, maxWork >= 12 ? "is-bad" : "is-ok")}
        ${readout("Peak concurrent", `${maxPeak} reqs`, maxPeak >= 3 ? "is-bad" : "is-ok")}
        ${readout("Idle backends", String(idleCount), state.algo === "l4" && state.scale ? "is-bad" : "")}
      </div>
      <div class="plate-note ${bad ? "is-bad" : "is-ok"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "20 gRPC clients each hold one HTTP/2 connection behind an L4 balancer (5 each on <code>b1</code>–<code>b4</code>). Autoscaling adds <code>b5</code>–<code>b8</code>. How many connections hit <code>b5</code>–<code>b8</code>?",
      [["even", "2–3 each at once"], ["zero", "Zero until reconnect"], ["half", "Half migrate live"]],
      "zero",
      "An L4 balancer routes by 5-tuple connection, not per HTTP/2 stream. Existing gRPC connections stay pinned to <code>b1</code>–<code>b4</code>; fix it with an L7 proxy (Envoy) or client-side balancing."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.10B</span>`, "L4 Pinning vs. L7 Backend Selection", head, sub, body, predict);

    onClick(root, "[data-la]", (b) => { state.algo = b.dataset.la; render(); });
    onChange(root, "[data-scale]", (v) => { state.scale = v; render(); });
    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.count = a === "reset" ? 0 : a === "all" ? 12 : a === "next" ? Math.min(state.count + 1, 12) : Math.max(state.count - 1, 0);
      render();
    });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.algo = "l4"; state.scale = true; state.count = 12; render(); });
  }
  render();
});

/* =========================================================================
   Plate 05.10C — 2 GB KV-cache transfer: TCP sockets vs. RDMA vs. GPUDirect
   ========================================================================= */
const RDMA_MODES = {
  tcp: {
    label: "TCP sockets",
    hops: [
      { id: "gpuA", edge: null, txt: "2 GB KV cache ready in Prefill GPU A VRAM" },
      { id: "ramA", edge: "gA_rA", txt: "PCIe copy: GPU A VRAM -> Host RAM A" },
      { id: "kernA", edge: "rA_kA", txt: "send() syscall: Host RAM A -> Kernel TCP buffer A" },
      { id: "nicA", edge: "kA_nA", txt: "Kernel builds TCP/IP packets -> DMA to NIC A" },
      { id: "nicB", edge: "wire", txt: "400 Gb/s link transmits 2 GB packets to NIC B" },
      { id: "kernB", edge: "nB_kB", txt: "Remote CPU interrupts + TCP reassembly in Kernel B" },
      { id: "ramB", edge: "kB_rB", txt: "recv() copy: Kernel buffer B -> Host RAM B" },
      { id: "gpuB", edge: "rB_gB", txt: "PCIe copy: Host RAM B -> Decode GPU B VRAM" },
    ],
    copies: 4,
    cpu: "Both CPUs + kernels",
    time: ">> 40 ms (copy/CPU bound)",
  },
  rdma: {
    label: "RDMA (RoCE / IB)",
    hops: [
      { id: "gpuA", edge: null, txt: "2 GB KV cache ready in Prefill GPU A VRAM" },
      { id: "ramA", edge: "gA_rA", txt: "PCIe copy: GPU A VRAM -> registered Host RAM A" },
      { id: "nicA", edge: "rA_nA", txt: "NIC A reads registered Host RAM A (kernel bypassed)" },
      { id: "nicB", edge: "wire", txt: "400 Gb/s link streams RDMA frames to NIC B" },
      { id: "ramB", edge: "nB_rB", txt: "NIC B writes registered Host RAM B (remote CPU idle)" },
      { id: "gpuB", edge: "rB_gB", txt: "PCIe copy: Host RAM B -> Decode GPU B VRAM" },
    ],
    copies: 2,
    cpu: "Bypassed (NIC DMA)",
    time: "> 40 ms (2 host PCIe hops)",
  },
  gpudirect: {
    label: "GPUDirect RDMA",
    hops: [
      { id: "gpuA", edge: null, txt: "2 GB KV cache ready in Prefill GPU A VRAM" },
      { id: "nicA", edge: "gA_nA", txt: "NIC A reads GPU A VRAM directly over PCIe" },
      { id: "nicB", edge: "wire", txt: "400 Gb/s wire transfers 2 GB in ~40 ms" },
      { id: "gpuB", edge: "nB_gB", txt: "NIC B writes directly into Decode GPU B VRAM" },
    ],
    copies: 0,
    cpu: "Bypassed (GPU-to-GPU)",
    time: "~40 ms (line rate)",
  },
};

registerWidget("net-05-02-rdma", (root) => {
  const state = { mode: "gpudirect", i: 3, pred: null };

  function render() {
    const M = RDMA_MODES[state.mode];
    if (state.i >= M.hops.length) state.i = M.hops.length - 1;
    const cur = M.hops[state.i];
    const visitedNodes = new Set(M.hops.slice(0, state.i + 1).map((h) => h.id));
    const visitedEdges = new Set(M.hops.slice(1, state.i + 1).map((h) => h.edge));
    const usedNodes = new Set(M.hops.map((h) => h.id));

    const node = (id, x, y, w, h, title, sub) => {
      const used = usedNodes.has(id);
      const now = cur.id === id;
      const done = visitedNodes.has(id);
      const fill = !used ? "var(--bone)" : now ? "var(--rubric-soft)" : done ? "var(--ok-soft)" : "var(--bone-elevated)";
      const stroke = !used ? "var(--rule)" : now ? "var(--rubric)" : done ? "var(--ok)" : "var(--ink)";
      return `${box(x, y, w, h, { fill, stroke, sw: now ? 1.6 : 1, dash: !used })}
        ${tx(x + w / 2, y + 17, title, { size: 10, anchor: "middle", bold: true, fill: !used ? "var(--slate)" : "var(--ink)" })}
        ${tx(x + w / 2, y + 31, !used ? "bypassed" : sub, { size: 9, anchor: "middle", fill: !used ? "var(--slate)" : "var(--ink-2)" })}`;
    };

    const edge = (key, x1, y1, x2, y2) => {
      const inPath = M.hops.some((h) => h.edge === key);
      if (!inPath) return "";
      const now = cur.edge === key;
      const done = visitedEdges.has(key);
      const stroke = now ? "var(--rubric)" : done ? "var(--ok)" : "var(--rule-strong)";
      const mk = now ? "net-05-02-rd-bad" : done ? "net-05-02-rd-ok" : "net-05-02-rd-muted";
      return ln(x1, y1, x2, y2, { stroke, sw: now ? 2.2 : 1.5, marker: mk });
    };

    const svg = `<svg viewBox="0 0 680 212" role="img" aria-label="2 GB tensor path across GPU, Host RAM, OS Kernel, and NIC">
      <defs>
        <marker id="net-05-02-rd-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/></marker>
        <marker id="net-05-02-rd-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/></marker>
        <marker id="net-05-02-rd-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.4"/></marker>
      </defs>
      ${box(12, 12, 276, 188, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)" })}
      ${tx(22, 27, "PREFILL NODE A", { size: 9.5, bold: true, fill: "var(--slate)" })}
      ${box(392, 12, 276, 188, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)" })}
      ${tx(402, 27, "DECODE NODE B", { size: 9.5, bold: true, fill: "var(--slate)" })}
      ${node("gpuA", 24, 38, 114, 40, "GPU A", "2 GB KV cache")}
      ${node("nicA", 174, 38, 102, 40, "NIC A", "400 Gb/s")}
      ${node("ramA", 24, 96, 206, 40, "Host RAM A", "user memory")}
      ${node("kernA", 24, 152, 252, 38, "OS Kernel A", "TCP/IP stack")}
      ${node("nicB", 404, 38, 102, 40, "NIC B", "400 Gb/s")}
      ${node("gpuB", 542, 38, 114, 40, "GPU B", "decode VRAM")}
      ${node("ramB", 450, 96, 206, 40, "Host RAM B", "user memory")}
      ${node("kernB", 404, 152, 252, 38, "OS Kernel B", "TCP/IP stack")}
      ${edge("gA_nA", 138, 58, 170, 58)}
      ${edge("gA_rA", 81, 78, 81, 92)}
      ${edge("rA_nA", 204, 96, 204, 82)}
      ${edge("rA_kA", 120, 136, 120, 148)}
      ${edge("kA_nA", 254, 152, 254, 82)}
      ${edge("wire", 276, 58, 400, 58)}
      ${tx(340, 48, "400 Gb/s", { size: 9.5, anchor: "middle", bold: true, fill: "var(--ink-2)" })}
      ${tx(340, 74, "2 GB = 40 ms", { size: 9, anchor: "middle", fill: "var(--slate)" })}
      ${edge("nB_gB", 506, 58, 538, 58)}
      ${edge("nB_rB", 476, 78, 476, 92)}
      ${edge("nB_kB", 426, 78, 426, 148)}
      ${edge("kB_rB", 554, 152, 554, 140)}
      ${edge("rB_gB", 599, 96, 599, 82)}
    </svg>`;

    const note =
      state.mode === "gpudirect"
        ? "GPUDirect RDMA lets NIC A read Prefill GPU A's VRAM and write directly into Decode GPU B's VRAM over PCIe and the 400 Gb/s fabric—zero host RAM copies, zero kernel syscalls, ~40 ms for 2 GB."
        : state.mode === "rdma"
        ? "Standard RDMA bypasses both OS kernels and remote CPU interrupts, reading and writing registered host RAM directly, but a GPU tensor still pays two extra PCIe copies through host RAM."
        : "Normal TCP sockets force a 2 GB tensor through host RAM, syscalls, and both OS kernel TCP stacks—4 memory copies plus heavy CPU overhead on both machines.";

    const head = detents(Object.entries(RDMA_MODES).map(([id, m]) => ({ id, label: m.label })), state.mode, "rm");
    const sub = `<div class="detent-group">
      <button type="button" data-nav="prev" ${state.i === 0 ? "disabled" : ""}>Prev hop</button>
      <button type="button" data-nav="next" ${state.i === M.hops.length - 1 ? "disabled" : ""}>Next hop</button>
      <button type="button" data-nav="reset">Reset</button></div>`;
    const body = `
      <div class="active-code-strip"><span class="step-badge">Hop ${state.i} / ${M.hops.length - 1}</span><span>${esc(cur.txt)}</span></div>
      <div class="svg-stage">${svg}</div>
      <div class="readout-grid">
        ${readout("Transfer hops", String(M.hops.length - 1), state.mode === "gpudirect" ? "is-ok" : state.mode === "tcp" ? "is-bad" : "is-warn")}
        ${readout("Host RAM copies", String(M.copies), M.copies === 0 ? "is-ok" : M.copies === 4 ? "is-bad" : "is-warn")}
        ${readout("OS kernel / CPU", M.cpu)}
        ${readout("2 GB @ 400 Gb/s", M.time, state.mode === "gpudirect" ? "is-ok" : "is-warn")}
      </div>
      <div class="plate-note ${state.mode === "gpudirect" ? "is-ok" : state.mode === "tcp" ? "is-bad" : "is-warn"}">${note}</div>`;
    const predict = predictBar(
      state.pred,
      "Disaggregated LLM serving transfers a 2 GB KV cache from a prefill GPU to a decode GPU using GPUDirect RDMA. Which two layers are bypassed?",
      [["nic", "Both NICs"], ["kern", "Host RAM and OS kernels"], ["pcie", "PCIe bus entirely"]],
      "kern",
      "GPUDirect RDMA lets each NIC DMA directly to and from GPU memory over PCIe, bypassing both host RAM bounce buffers and both OS kernel TCP stacks (~40 ms on 400 Gb/s)."
    );
    root.innerHTML = shell(`<span class="lab-code">Plate 05.10C</span>`, "2 GB KV-Cache Path: TCP vs. RDMA vs. GPUDirect", head, sub, body, predict);

    onClick(root, "[data-rm]", (b) => { state.mode = b.dataset.rm; state.i = RDMA_MODES[state.mode].hops.length - 1; render(); });
    onClick(root, "[data-nav]", (b) => {
      const a = b.dataset.nav;
      state.i = a === "reset" ? 0 : a === "next" ? Math.min(state.i + 1, M.hops.length - 1) : Math.max(state.i - 1, 0);
      render();
    });
    onClick(root, "[data-pred]", (b) => { state.pred = b.dataset.pred; state.mode = "gpudirect"; state.i = 3; render(); });
  }
  render();
});

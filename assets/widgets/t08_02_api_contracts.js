import { registerWidget, esc } from "./widget_core.js";

/* Shared SVG and control helpers for this module's plates */
const MONO = 'font-family="var(--font-mono)"';

function tx(x, y, s, o = {}) {
  const a = [`x="${x}"`, `y="${y}"`, MONO, `font-size="${o.size || 11}"`, `fill="${o.fill || "var(--ink)"}"`];
  if (o.weight) a.push(`font-weight="${o.weight}"`);
  if (o.anchor) a.push(`text-anchor="${o.anchor}"`);
  return `<text ${a.join(" ")}>${esc(s)}</text>`;
}

function box(x, y, w, h, fill, stroke, o = {}) {
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${o.sw || 1}"${dash}/>`;
}

function ln(x1, y1, x2, y2, stroke, o = {}) {
  const dash = o.dash ? ` stroke-dasharray="${o.dash}"` : "";
  const mk = o.marker ? ` marker-end="url(#${o.marker})"` : "";
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${o.sw || 1.2}"${dash}${mk}/>`;
}

function detent(attr, items, cur) {
  return `<div class="detent-group">${items
    .map(([v, label]) => `<button type="button" data-${attr}="${v}" class="${String(v) === String(cur) ? "is-active" : ""}">${esc(label)}</button>`)
    .join("")}</div>`;
}

function bind(root, attr, fn) {
  root.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => fn(b.dataset[attr])));
}

function toggle(key, on, label) {
  return `<label class="lab-toggle"><input type="checkbox" data-tog="${key}" ${on ? "checked" : ""}>${label}</label>`;
}

function bindToggles(root, state, render) {
  root.querySelectorAll("[data-tog]").forEach((el) =>
    el.addEventListener("change", (e) => {
      state[el.dataset.tog] = e.target.checked;
      render();
    })
  );
}

function readouts(cells) {
  return `<div class="readout-grid">${cells
    .map(([k, v, cls]) => `<div class="readout-cell"><div class="readout-k">${esc(k)}</div><div class="readout-v ${cls || ""}">${esc(v)}</div></div>`)
    .join("")}</div>`;
}

function predict(cur, prompt, choices, why) {
  const pick = choices.find((c) => c.id === cur);
  return `<div class="predict-bar">
    <div class="predict-row">
      <div class="predict-prompt"><strong>Predict</strong>${prompt}</div>
      <div class="detent-group">${choices
        .map((c) => `<button type="button" data-pred="${c.id}" class="${cur === c.id ? (c.ok ? "is-active" : "is-rubric") : ""}">${esc(c.label)}</button>`)
        .join("")}</div>
    </div>
    ${pick ? `<div class="predict-verdict ${pick.ok ? "is-ok" : "is-bad"}"><strong>${pick.ok ? "Correct. " : "Not quite. "}</strong>${why}</div>` : ""}
  </div>`;
}

/* =========================================================================
   Plate 08.03A — Offset vs cursor pagination while the feed changes
   ========================================================================= */
const FEED_BASE = [112, 111, 110, 109, 108, 107, 106, 105, 104, 103];
const PAGE = 4;

registerWidget("des-02-01-pagination", (root) => {
  const state = { mode: "offset", change: "insert", step: 1, pred: null };

  function render() {
    const page1 = FEED_BASE.slice(0, PAGE);
    const changed = state.step >= 2;
    // Display list: for delete, keep 110 visible but without a position
    const display = !changed
      ? FEED_BASE.map((id) => ({ id, gone: false, isNew: false }))
      : state.change === "insert"
      ? [114, 113].map((id) => ({ id, gone: false, isNew: true })).concat(FEED_BASE.map((id) => ({ id, gone: false, isNew: false })))
      : FEED_BASE.map((id) => ({ id, gone: id === 110, isNew: false }));
    const live = display.filter((d) => !d.gone).map((d) => d.id);
    const cursorId = page1[PAGE - 1];
    const page2 =
      state.step < 3 ? [] : state.mode === "offset" ? live.slice(PAGE, PAGE * 2) : live.filter((id) => id < cursorId).slice(0, PAGE);
    const dups = page2.filter((id) => page1.includes(id));
    const lowestShown = page2.length ? Math.min(...page2) : null;
    const skipped = state.step < 3 ? [] : live.filter((id) => !page1.includes(id) && !page2.includes(id) && id > lowestShown && id < cursorId);

    const P = [];
    let pos = 0;
    const xOf = (i) => 14 + i * 60;
    display.forEach((d, i) => {
      const x = xOf(i);
      const seen = page1.includes(d.id);
      const inP2 = page2.includes(d.id);
      const dup = dups.includes(d.id);
      const skip = skipped.includes(d.id);
      let fill = "var(--bone-elevated)";
      let stroke = "var(--rule-strong)";
      let sw = 1;
      if (d.gone) {
        fill = "var(--bone-recessed)";
        stroke = "var(--slate)";
      } else if (dup) {
        fill = "var(--rubric-soft)";
        stroke = "var(--rubric)";
        sw = 2;
      } else if (skip) {
        fill = "var(--warn-soft)";
        stroke = "var(--warn)";
        sw = 2;
      } else if (inP2) {
        stroke = "var(--ink)";
        sw = 2;
      } else if (seen) {
        fill = "var(--ok-soft)";
        stroke = "var(--ok)";
      }
      if (!d.gone) P.push(tx(x + 27, 30, `pos ${pos++}`, { size: 9, anchor: "middle", fill: "var(--slate)" }));
      P.push(box(x, 38, 54, 40, fill, stroke, d.gone ? { dash: "4 3", sw } : { sw }));
      P.push(tx(x + 27, 63, String(d.id), { size: 12, weight: 600, anchor: "middle", fill: d.gone ? "var(--slate)" : "var(--ink)" }));
      const tag = d.gone ? "deleted" : dup ? "dup" : skip ? "skipped" : d.isNew ? "new" : "";
      if (tag) P.push(tx(x + 27, 94, tag, { size: 9.5, anchor: "middle", weight: 600, fill: dup ? "var(--rubric)" : skip ? "var(--warn)" : "var(--slate)" }));
    });

    const span = (ids, y, label, color) => {
      const idx = display.map((d, i) => (ids.includes(d.id) ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return;
      const x1 = xOf(Math.min(...idx));
      const x2 = xOf(Math.max(...idx)) + 54;
      P.push(ln(x1, y, x2, y, color, { sw: 2 }));
      P.push(ln(x1, y - 5, x1, y, color, { sw: 2 }));
      P.push(ln(x2, y - 5, x2, y, color, { sw: 2 }));
      P.push(tx(x1, y + 15, label, { size: 10, weight: 600, fill: color }));
    };
    span(page1, 112, "page 1 (seen)", "var(--ok)");
    if (page2.length) span(page2, 142, "page 2", state.mode === "offset" ? "var(--rubric)" : "var(--ink)");

    const svg = `<svg viewBox="0 0 740 166" role="img" aria-label="Feed posts in order, with the rows page 1 and page 2 returned">${P.join("")}</svg>`;

    let code;
    if (state.step === 1) code = "SELECT * FROM posts ORDER BY created_at DESC, id DESC LIMIT 4";
    else if (state.step === 2) code = state.change === "insert" ? "INSERT INTO posts ...  -- posts 113 and 114 published" : "DELETE FROM posts WHERE id = 110";
    else if (state.mode === "offset") code = "SELECT * FROM posts ORDER BY created_at DESC LIMIT 4 OFFSET 4";
    else code = "SELECT * FROM posts WHERE (created_at, id) < (t109, 109) ORDER BY created_at DESC, id DESC LIMIT 4";

    let note;
    let cls = "";
    if (state.step === 1) {
      note = "Page 1 returns posts 112 to 109. The offset client will ask for position 4 next; the cursor client holds an opaque encoding of <code>(created_at, id)</code> for post 109.";
    } else if (state.step === 2) {
      note =
        state.change === "insert"
          ? "Two posts are published at the top. Every older post moves down two positions, but nothing moves relative to post 109."
          : "Post 110, already shown on page 1, is deleted. Every older post moves up one position.";
    } else if (state.mode === "offset") {
      cls = "is-bad";
      note =
        state.change === "insert"
          ? "<code>OFFSET 4</code> now lands on 110 and 109 again. The contract named positions, and positions moved."
          : "<code>OFFSET 4</code> now starts at 107, so 108 is never shown to this client.";
    } else {
      cls = "is-ok";
      note = "The keyset query returns 108 to 105 whether posts were added or removed above the cursor. With <code>id</code> as the tiebreak, the cursor names exactly one position.";
    }

    const fmtIds = (a) => (a.length ? a.join(", ") : "none");

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.03A</span>
            <h4 class="lab-title">Paging a Live Feed: OFFSET vs Cursor</h4>
          </div>
          ${detent("mode", [["offset", "OFFSET"], ["cursor", "Cursor (keyset)"]], state.mode)}
        </div>
        <div class="lab-subbar">
          ${detent("step", [[1, "1. GET page 1"], [2, "2. Feed changes"], [3, "3. GET page 2"]], state.step)}
          ${detent("change", [["insert", "2 posts published"], ["delete", "Post 110 deleted"]], state.change)}
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Step ${state.step}</span><span>${esc(code)}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Page 2 returned", state.step < 3 ? "not requested" : fmtIds(page2)],
            ["Duplicates", state.step < 3 ? "n/a" : fmtIds(dups), dups.length ? "is-bad" : state.step === 3 ? "is-ok" : ""],
            ["Skipped", state.step < 3 ? "n/a" : fmtIds(skipped), skipped.length ? "is-warn" : state.step === 3 ? "is-ok" : ""],
            ["Page 2,000 at limit 50 reads", state.mode === "offset" ? "100,050 rows" : "50 rows after a seek", state.mode === "offset" ? "is-warn" : "is-ok"],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "Two posts are published between page 1 and page 2. With <code>offset=4&amp;limit=4</code>, which post does page 2 start with?",
          [
            { id: "108", label: "108, the next unseen", ok: false },
            { id: "110", label: "110, already seen", ok: true },
            { id: "114", label: "114, the newest", ok: false },
          ],
          "Both inserts land above page 1, pushing every older post down two positions. Positions 4 and 5 now hold 110 and 109, which page 1 already returned."
        )}
      </div>`;

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "step", (v) => {
      state.step = Number(v);
      render();
    });
    bind(root, "change", (v) => {
      state.change = v;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "offset";
      state.change = "insert";
      state.step = 3;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.03B — Idempotency-Key: one transaction vs two
   ========================================================================= */
const IDEM_KEY = "8b1f0c6e";
const IDEM_BODIES = {
  1: { cents: 5000, hash: "91ac" },
  2: { cents: 5000, hash: "91ac" },
  3: { cents: 50000, hash: "5be0" },
};

function idemRun(txMode, upto, checkHash) {
  const keys = new Map();
  const ledger = [];
  let nextTx = 901;
  let resp = null;
  for (let i = 1; i <= upto; i++) {
    const b = IDEM_BODIES[i];
    if (i === 1) {
      const tid = `tx_${nextTx++}`;
      if (txMode !== "keyfirst") ledger.push({ tid, cents: b.cents });
      if (txMode !== "payfirst") keys.set(IDEM_KEY, { hash: b.hash, tid });
      resp = txMode === "one" ? { code: "201 " + tid, lost: true } : { code: "crash", lost: true };
      continue;
    }
    const k = keys.get(IDEM_KEY);
    if (k) {
      if (checkHash && k.hash !== b.hash) resp = { code: "409 Conflict", lost: false, kind: "conflict" };
      else resp = { code: "201 " + k.tid, lost: false, kind: "replay", mismatch: k.hash !== b.hash };
    } else {
      const tid = `tx_${nextTx++}`;
      ledger.push({ tid, cents: b.cents });
      keys.set(IDEM_KEY, { hash: b.hash, tid });
      resp = { code: "201 " + tid, lost: false, kind: "new" };
    }
  }
  return { keys, ledger, resp };
}

registerWidget("des-02-01-idempotency", (root) => {
  const state = { txm: "one", req: 1, hash: true, pred: null };

  function render() {
    const { keys, ledger, resp } = idemRun(state.txm, state.req, state.hash);
    const body = IDEM_BODIES[state.req];
    const charged = ledger.reduce((a, l) => a + l.cents, 0);
    const P = [];

    P.push(`<defs>
      <marker id="des-02-01-idempotency-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
      </marker>
      <marker id="des-02-01-idempotency-arr-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
      </marker>
    </defs>`);

    // Client
    P.push(box(14, 24, 200, 92, "var(--bone-elevated)", "var(--ink)"));
    P.push(tx(26, 44, "client", { size: 10, fill: "var(--slate)" }));
    P.push(tx(26, 64, "POST /v1/payments", { size: 10.5, weight: 600 }));
    P.push(tx(26, 82, `Idempotency-Key: ${IDEM_KEY}`, { size: 9.5 }));
    P.push(tx(26, 100, `amount_cents: ${body.cents}`, { size: 10, fill: state.req === 3 ? "var(--rubric)" : "var(--ink)" }));

    // Server
    P.push(box(290, 24, 150, 92, "var(--bone-elevated)", "var(--ink)"));
    P.push(tx(302, 44, "payments server", { size: 10, fill: "var(--slate)" }));
    P.push(tx(302, 64, state.txm === "one" ? "BEGIN; key; pay;" : state.txm === "payfirst" ? "pay; COMMIT;" : "key; COMMIT;", { size: 10 }));
    P.push(tx(302, 82, state.txm === "one" ? "COMMIT;" : state.txm === "payfirst" ? "(crash) key;" : "(crash) pay;", { size: 10, fill: state.txm === "one" ? "var(--ink)" : "var(--rubric)" }));
    P.push(tx(302, 100, state.hash ? "checks request_hash" : "ignores request_hash", { size: 9.5, fill: state.hash ? "var(--ink-2)" : "var(--rubric)" }));

    // Request and response arrows
    P.push(ln(214, 50, 286, 50, "var(--ink)", { sw: 1.4, marker: "des-02-01-idempotency-arr" }));
    P.push(tx(250, 44, `req ${state.req}`, { size: 9.5, anchor: "middle", fill: "var(--slate)" }));
    const bad = resp.lost || resp.kind === "conflict";
    P.push(ln(290, 92, 218, 92, bad ? "var(--rubric)" : "var(--ok)", { sw: 1.4, dash: resp.lost ? "4 3" : "", marker: bad ? "des-02-01-idempotency-arr-bad" : "des-02-01-idempotency-arr" }));
    P.push(tx(252, 110, resp.lost ? (resp.code === "crash" ? "crash" : "lost") : resp.code.split(" ")[0], { size: 9.5, anchor: "middle", weight: 600, fill: bad ? "var(--rubric)" : "var(--ok)" }));

    // DB tables
    P.push(box(500, 10, 230, 64, "var(--bone)", "var(--ink)"));
    P.push(tx(510, 26, "idempotency_keys  UNIQUE(key)", { size: 9.5, fill: "var(--slate)" }));
    const k = keys.get(IDEM_KEY);
    P.push(tx(510, 48, k ? `${IDEM_KEY}  sha256:${k.hash}  ${k.tid}` : "(no row)", { size: 10, fill: k ? "var(--ink)" : "var(--slate)" }));
    P.push(box(500, 84, 230, 86, "var(--bone)", "var(--ink)"));
    P.push(tx(510, 100, "ledger_lines (card_42 charges)", { size: 9.5, fill: "var(--slate)" }));
    if (!ledger.length) P.push(tx(510, 122, "(no charge)", { size: 10, fill: "var(--slate)" }));
    ledger.forEach((l, i) => {
      const dupCharge = i > 0;
      P.push(tx(510, 122 + i * 20, `${l.tid}  card_42  −${l.cents}`, { size: 10, weight: dupCharge ? 600 : 400, fill: dupCharge ? "var(--rubric)" : "var(--ink)" }));
    });
    P.push(ln(440, 70, 498, 44, "var(--rule-strong)", { dash: "3 3" }));
    P.push(ln(440, 70, 498, 120, "var(--rule-strong)", { dash: "3 3" }));

    const svg = `<svg viewBox="0 0 744 180" role="img" aria-label="Client, payments server and the two tables it writes">${P.join("")}</svg>`;

    let note;
    let cls;
    let verdict;
    if (state.req === 1) {
      if (state.txm === "one") {
        note = "The key row and the charge commit together. The <code>201</code> is lost on the way back, so the client will retry with the same key.";
        cls = "";
        verdict = ["charged once; response lost", ""];
      } else if (state.txm === "payfirst") {
        note = "The charge commits, then the server crashes before storing the key. Nothing records that this key was handled.";
        cls = "is-warn";
        verdict = ["charge without a key", "is-warn"];
      } else {
        note = "The key commits, then the server crashes before charging. The key now claims a payment that never happened.";
        cls = "is-warn";
        verdict = ["key without a charge", "is-warn"];
      }
    } else if (state.req === 2) {
      if (resp.kind === "replay" && ledger.length === 1) {
        note = "The key insert hits <code>UNIQUE(key)</code>, the stored hash matches, and the server returns the original <code>201</code> with <code>tx_901</code> without charging again.";
        cls = "is-ok";
        verdict = ["charged exactly once", "is-ok"];
      } else if (resp.kind === "new") {
        note = "No key row exists, so the retry looks new and charges the card a second time: $100.00 for one $50.00 payment.";
        cls = "is-bad";
        verdict = ["double charge", "is-bad"];
      } else {
        note = "The key row exists, so the retry gets <code>201 tx_901</code>, but no money ever moved. The client believes a payment succeeded that never happened.";
        cls = "is-bad";
        verdict = ["success reported, nothing charged", "is-bad"];
      }
    } else if (resp.kind === "conflict") {
      note = "Same key, different body: the stored <code>request_hash</code> doesn't match, so the server answers <code>409 Conflict</code> instead of guessing.";
      cls = "is-ok";
      verdict = ["key reuse caught", "is-ok"];
    } else {
      note = "Without the hash check, the $500.00 request silently receives the stored result of the $50.00 payment.";
      cls = "is-bad";
      verdict = ["wrong result returned", "is-bad"];
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.03B</span>
            <h4 class="lab-title">Idempotency-Key: Retrying POST /v1/payments</h4>
          </div>
          ${detent("req", [[1, "1. POST, response lost"], [2, "2. Retry, same body"], [3, "3. Same key, $500 body"]], state.req)}
        </div>
        <div class="lab-subbar">
          ${detent("txm", [["one", "One transaction"], ["payfirst", "Charge, crash, key"], ["keyfirst", "Key, crash, charge"]], state.txm)}
          ${toggle("hash", state.hash, "Compare request_hash on duplicate key")}
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Response to request " + state.req, resp.lost ? (resp.code === "crash" ? "none (crash)" : resp.code + " (lost)") : resp.code],
            ["card_42 charged", `$${(charged / 100).toFixed(2)}`, ledger.length > 1 ? "is-bad" : ""],
            ["Outcome", verdict[0], verdict[1]],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "With key and charge in one transaction, the retry arrives with the same key and body. What does the server return?",
          [
            { id: "replay", label: "201 with tx_901", ok: true },
            { id: "409", label: "409 Conflict", ok: false },
            { id: "new", label: "201 with a new tx_902", ok: false },
          ],
          "The key insert violates <code>UNIQUE(key)</code> and the stored hash matches, so the server replays the original response. The card is charged once."
        )}
      </div>`;

    bind(root, "req", (v) => {
      state.req = Number(v);
      render();
    });
    bind(root, "txm", (v) => {
      state.txm = v;
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.txm = "one";
      state.req = 2;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.04A — Protobuf field-number reuse on the wire
   ========================================================================= */
const PB_SCHEMAS = {
  v1: (res) => [
    ["int64 id = 1", 1, "id"],
    ["string owner = 2", 2, "owner"],
    ["int64 balance_cents = 3", 3, "balance_cents"],
  ],
  v2: (res) => [
    ["int64 id = 1", 1, "id"],
    ["string owner = 2", 2, "owner"],
    [res ? "reserved 3;" : "(field 3 deleted)", null, null],
  ],
  v3: (res) => [
    ["int64 id = 1", 1, "id"],
    ["string owner = 2", 2, "owner"],
    [`int64 loyalty_points = ${res ? 4 : 3}`, res ? 4 : 3, "loyalty_points"],
  ].concat(res ? [["reserved 3;", null, null]] : []),
};

function pbBytes(writer, res) {
  const head = [
    [0x08, "tag 1"],
    [0x07, "id=7"],
    [0x12, "tag 2"],
    [0x03, "len 3"],
    [0x61, "'a'"],
    [0x6e, "'n'"],
    [0x6e, "'n'"],
  ];
  if (writer === "v1") return head.concat([[0x18, "tag 3"], [0x88, "5000"], [0x27, ""]]);
  const num = res ? 4 : 3;
  return head.concat([[(num << 3) | 0, `tag ${num}`], [0x78, "120"]]);
}

registerWidget("des-02-02-proto-reuse", (root) => {
  const state = { writer: "v1", reader: "v3", res: false, pred: null };

  function render() {
    const res = state.res;
    const wFields = PB_SCHEMAS[state.writer](res);
    const rFields = PB_SCHEMAS[state.reader](res);
    const wNum = state.writer === "v1" ? 3 : res ? 4 : 3;
    const wName = state.writer === "v1" ? "balance_cents" : "loyalty_points";
    const value = state.writer === "v1" ? 5000 : 120;
    const rIdx = rFields.findIndex((f) => f[1] === wNum);
    const rName = rIdx >= 0 ? rFields[rIdx][2] : null;
    const missing = rFields.filter((f) => f[1] && f[1] > 2 && f[1] !== wNum).map((f) => f[2]);

    let verdict;
    let cls;
    let note;
    if (rName === wName) {
      verdict = [`${rName} = ${value}`, "is-ok"];
      cls = "is-ok";
      note = "Writer and reader agree on what this field number means.";
    } else if (rName) {
      verdict = [`${rName} = ${value}`, "is-bad"];
      cls = "is-bad";
      note =
        state.writer === "v1"
          ? "The v3 reader decodes tag 3 as <code>loyalty_points</code>: a customer gains 5,000 points from an old balance. Same wire type, so no parse error and no exception."
          : "A rolled-back v1 decodes tag 3 as <code>balance_cents</code>: a balance silently becomes $1.20.";
    } else if (missing.length) {
      verdict = [`tag ${wNum} skipped; ${missing[0]} = 0`, "is-warn"];
      cls = "is-warn";
      note = `The reader skips the unknown tag ${wNum} and sees <code>${esc(missing[0])}</code> missing, so it gets the default 0. Safe on the wire; a reader that still needs a deleted field is the remaining risk.`;
    } else {
      verdict = [`tag ${wNum} unknown: skipped`, "is-ok"];
      cls = "is-ok";
      note = `The reader has no field ${wNum}, so it skips the tag using its wire type and keeps parsing.`;
    }
    if (res && state.reader === "v3") note += " <code>reserved 3;</code> made the compiler reject reusing 3, so v3 took field 4.";

    const bytes = pbBytes(state.writer, res);
    const tagIdx = 7;
    const cells = bytes
      .map(
        ([b, lbl], i) => `<div class="byte-cell ${i >= tagIdx ? "is-selected" : ""} ${[0, 2, 4, 7].includes(i + 1) || i === bytes.length - 1 ? "is-elem-end" : ""}">
          <span class="byte-addr">${i}</span>
          <span class="byte-hex">${b.toString(16).padStart(2, "0")}</span>
          <span class="byte-lbl">${esc(lbl)}</span>
        </div>`
      )
      .join("");

    // Schema mapping SVG
    const P = [];
    const rowY = (i) => 48 + i * 24;
    P.push(box(14, 10, 290, 36 + Math.max(wFields.length, 3) * 24, "var(--bone-elevated)", "var(--ink)"));
    P.push(tx(26, 30, `writer ${state.writer}: message Account`, { size: 10, weight: 600, fill: "var(--slate)" }));
    wFields.forEach((f, i) => {
      const hot = f[1] === wNum;
      P.push(tx(26, rowY(i) + 14, f[0], { size: 10.5, weight: hot ? 600 : 400, fill: hot ? "var(--rubric)" : f[1] ? "var(--ink)" : "var(--slate)" }));
    });
    P.push(box(436, 10, 290, 36 + Math.max(rFields.length, 3) * 24, "var(--bone-elevated)", "var(--ink)"));
    P.push(tx(448, 30, `reader ${state.reader}: message Account`, { size: 10, weight: 600, fill: "var(--slate)" }));
    rFields.forEach((f, i) => {
      const hot = f[1] === wNum;
      P.push(tx(448, rowY(i) + 14, f[0], { size: 10.5, weight: hot ? 600 : 400, fill: hot ? (rName === wName ? "var(--ok)" : "var(--rubric)") : f[1] ? "var(--ink)" : "var(--slate)" }));
    });
    [0, 1].forEach((i) => P.push(ln(304, rowY(i) + 10, 436, rowY(i) + 10, "var(--rule-strong)")));
    const wRow = wFields.findIndex((f) => f[1] === wNum);
    if (rIdx >= 0) {
      const color = rName === wName ? "var(--ok)" : "var(--rubric)";
      P.push(ln(304, rowY(wRow) + 10, 436, rowY(rIdx) + 10, color, { sw: 2 }));
      P.push(tx(370, rowY(wRow) + 4 + (rowY(rIdx) - rowY(wRow)) / 2, `tag ${wNum}`, { size: 9.5, anchor: "middle", weight: 600, fill: color }));
    } else {
      P.push(ln(304, rowY(wRow) + 10, 360, rowY(wRow) + 10, "var(--warn)", { sw: 2, dash: "4 3" }));
      P.push(tx(366, rowY(wRow) + 14, "skipped", { size: 9.5, weight: 600, fill: "var(--warn)" }));
    }
    const h = 50 + Math.max(wFields.length, rFields.length, 3) * 24;
    const svg = `<svg viewBox="0 0 740 ${h}" role="img" aria-label="Writer and reader schemas, matched by field number">${P.join("")}</svg>`;

    const tagByte = (wNum << 3) | 0;
    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.04A</span>
            <h4 class="lab-title">Protobuf Tags: Reusing Field Number 3</h4>
          </div>
          ${detent("writer", [["v1", "Writer v1: balance 5000"], ["v3", "Writer v3: points 120"]], state.writer)}
        </div>
        <div class="lab-subbar">
          ${detent("reader", [["v1", "Reader v1"], ["v2", "Reader v2"], ["v3", "Reader v3"]], state.reader)}
          ${toggle("res", state.res, "v2 declares reserved 3;")}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>tag byte = (${wNum} &lt;&lt; 3) | wire type 0 (varint) = 0x${tagByte.toString(16)}</span>
            <span class="formula-result">${state.writer === "v1" ? "88 27 = 8 + 39 × 128 = 5000" : "78 = 120"}</span>
          </div>
          <div class="byte-strip-wrap">
            <div class="byte-strip" style="grid-template-columns: repeat(${bytes.length}, minmax(48px, 1fr)); min-width: ${bytes.length * 48}px">${cells}</div>
          </div>
          <div class="svg-stage" style="margin-top: 12px">${svg}</div>
          ${readouts([
            ["Bytes on the wire", String(bytes.length)],
            ["Field names on the wire", "none"],
            ["Reader decodes", verdict[0], verdict[1]],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "A v3 server reads a v1 message still queued in Kafka, ending in bytes <code>18 88 27</code>. v3 reused number 3 for <code>loyalty_points</code>. What happens?",
          [
            { id: "error", label: "Parse error", ok: false },
            { id: "points", label: "loyalty_points = 5000", ok: true },
            { id: "skip", label: "Tag skipped as unknown", ok: false },
          ],
          "On the wire, field 3 is only tag <code>0x18</code> and varint 5000. v3 knows a varint field 3, so it decodes cleanly into the wrong field."
        )}
      </div>`;

    bind(root, "writer", (v) => {
      state.writer = v;
      render();
    });
    bind(root, "reader", (v) => {
      state.reader = v;
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.writer = "v1";
      state.reader = "v3";
      state.res = false;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.04B — Expand-contract rename of fullname to display_name
   ========================================================================= */
const EC_STEPS = [
  { label: "0. One-step rename", code: "ALTER TABLE users RENAME COLUMN fullname TO display_name;", run: "v1 → v2 rolling", prev: "v1", reads: "fullname", writes: ["fullname"], cols: ["display_name"] },
  { label: "1. Expand", code: "ALTER TABLE users ADD COLUMN display_name TEXT NULL;", run: "v1", prev: null, reads: "fullname", writes: ["fullname"], cols: ["fullname", "display_name"] },
  { label: "2. Dual-write", code: "UPDATE users SET fullname = $1, display_name = $1 WHERE id = $2", run: "v1 → v2 rolling", prev: "v1", reads: "fullname", writes: ["fullname", "display_name"], cols: ["fullname", "display_name"] },
  { label: "3. Backfill", code: "UPDATE users SET display_name = fullname WHERE display_name IS NULL AND id <= 1000", run: "v2 + backfill job", prev: "v1", reads: "fullname", writes: ["fullname", "display_name"], cols: ["fullname", "display_name"] },
  { label: "4. Switch reads", code: "SELECT display_name FROM users WHERE id = $1", run: "v3", prev: "v2", reads: "display_name", writes: ["fullname", "display_name"], cols: ["fullname", "display_name"] },
  { label: "5. Stop old writes", code: "UPDATE users SET display_name = $1 WHERE id = $2", run: "v4", prev: "v3", reads: "display_name", writes: ["display_name"], cols: ["fullname", "display_name"] },
  { label: "6. Contract", code: "ALTER TABLE users DROP COLUMN fullname;", run: "v4", prev: "v3", reads: "display_name", writes: ["display_name"], cols: ["display_name"] },
];
const EC_ROWS = [
  [1, "Ada Lovelace"],
  [2, "Alan Turing"],
  [3, "Grace Hopper"],
];

registerWidget("des-02-02-expand-contract", (root) => {
  const state = { step: 1, rollback: false, nodual: false, early: false, pred: null };

  function render() {
    const s = EC_STEPS[state.step];
    const st = state.step;
    let writes = s.writes.slice();
    if (st === 4 && state.nodual) writes = ["display_name"];
    const backfilled = st >= 3 && !(state.early && st >= 4);

    // Cell values per row and column ("" = column absent)
    const val = (row, col) => {
      if (!s.cols.includes(col) && !(st === 0 && col === "display_name")) return null;
      const [id, name] = row;
      const fresh = id === 3; // written by the code running at this step
      if (st === 0) return col === "display_name" ? name : null;
      if (col === "fullname") {
        if (!fresh) return name;
        return writes.includes("fullname") ? name : "NULL (stale)";
      }
      if (fresh) return writes.includes("display_name") ? name : "NULL";
      return backfilled ? name : "NULL";
    };

    // Which version reads, and what it sees
    const reader = state.rollback && s.prev ? s.prev : s.run;
    let readCol = s.reads;
    let rbWrites = null;
    if (state.rollback && s.prev) {
      const prevStep = { v1: 1, v2: 2, v3: 4 }[s.prev];
      readCol = EC_STEPS[prevStep].reads;
      rbWrites = EC_STEPS[prevStep].writes;
    }
    const colExists = (c) => (st === 0 ? c === "display_name" : s.cols.includes(c));
    let verdict;
    let cls;
    let note;
    if (st === 0) {
      verdict = ["column \"fullname\" does not exist", "is-bad"];
      cls = "is-bad";
      note = state.rollback
        ? "Rolling back to v1 doesn't help: the column is already renamed, so v1's query still fails. There is no instant at which a one-step rename is safe."
        : "The migration runs at minute 0. For the next ten minutes every v1 server still queries <code>fullname</code> and fails; running it after the deploy would break v2 instead.";
    } else if (state.rollback && !s.prev) {
      verdict = ["nothing deployed yet", "is-ok"];
      cls = "is-ok";
      note = "Expand changes only the schema. v1 never reads the new nullable column, so there is no code to roll back.";
    } else if (state.rollback && rbWrites.some((c) => !colExists(c))) {
      verdict = ["v3 writes a dropped column", "is-bad"];
      cls = "is-bad";
      note = "v3 still dual-writes <code>fullname</code>, which no longer exists. Drop the old column only once no running binary, and no binary you might roll back to, uses it.";
    } else {
      const seen = EC_ROWS.map((r) => val(r, readCol));
      const broken = seen.some((v) => v === null || String(v).startsWith("NULL"));
      verdict = broken ? [`${reader} reads NULL names`, "is-bad"] : [`${reader} reads current names`, "is-ok"];
      if (broken && state.rollback) {
        note = "v3 stopped dual-writing, so Grace Hopper's <code>fullname</code> was never written. The rolled-back v2 reads it and serves a missing name. Keeping v3 dual-writing is the step most often skipped.";
        cls = "is-bad";
      } else if (broken) {
        note = "Reads moved to <code>display_name</code> before the backfill finished, so old rows return NULL. Switch reads only after every row is copied and every server dual-writes.";
        cls = "is-bad";
      } else {
        cls = "is-ok";
        note = [
          "",
          "Expand adds a nullable column. v1 doesn't know it exists, so nothing breaks.",
          "During the v1 → v2 rollout, v1 writes only <code>fullname</code> and v2 reads only <code>fullname</code>: the two versions are compatible both ways.",
          "A background job copies <code>fullname</code> into <code>display_name</code> for old rows, in batches, while v2 keeps dual-writing new ones.",
          "v3 reads <code>display_name</code> but still writes both columns, so a rollback to v2 finds <code>fullname</code> current.",
          "v4 writes only <code>display_name</code>. Rolling back to v3 is still safe: v3 reads the new column.",
          "Nothing that might run again reads <code>fullname</code>, so it can be dropped.",
        ][st];
        if (state.rollback) note = `Rolled back to ${esc(reader)}: it reads <code>${esc(readCol)}</code>, which every row still has current.`;
        else if (st === 4 && state.nodual) {
          note = "v3 reads fine, but Grace Hopper's <code>fullname</code> is never written. Nothing breaks until a rollback to v2 reads that column.";
          cls = "is-warn";
        }
      }
    }

    const P = [];
    P.push(`<defs>
      <marker id="des-02-02-expand-contract-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ink)" stroke-width="1.4"/>
      </marker>
    </defs>`);
    P.push(box(14, 30, 200, 76, "var(--bone-elevated)", state.rollback && s.prev ? "var(--warn)" : "var(--ink)", { sw: 1.2 }));
    P.push(tx(26, 50, state.rollback && s.prev ? "running (rolled back)" : "running", { size: 10, fill: "var(--slate)" }));
    P.push(tx(26, 72, state.rollback && s.prev ? s.prev : s.run, { size: 13, weight: 600 }));
    P.push(tx(26, 94, `reads ${readCol}`, { size: 10, fill: "var(--ink-2)" }));
    P.push(ln(214, 68, 268, 68, "var(--ink)", { sw: 1.4, marker: "des-02-02-expand-contract-arr" }));

    const colX = { id: 276, fullname: 326, display_name: 530 };
    const colW = { id: 50, fullname: 204, display_name: 204 };
    P.push(tx(276, 18, "users", { size: 10, weight: 600, fill: "var(--slate)" }));
    ["id", "fullname", "display_name"].forEach((c) => {
      const exists = c === "id" || colExists(c);
      const tags = c === "id" ? "" : `${readCol === c ? " R" : ""}${(rbWrites || writes).includes(c) ? " W" : ""}`;
      P.push(box(colX[c], 24, colW[c], 24, exists ? "var(--bone-recessed)" : "var(--bone)", exists ? "var(--ink)" : "var(--slate)", exists ? {} : { dash: "4 3" }));
      const label = exists ? c + tags : c + (st === 0 ? " (renamed)" : " (dropped)");
      P.push(tx(colX[c] + 8, 40, label, { size: 10.5, weight: 600, fill: exists ? "var(--ink)" : "var(--slate)" }));
    });
    EC_ROWS.forEach((r, i) => {
      const y = 48 + i * 26;
      P.push(box(colX.id, y, colW.id, 26, "var(--bone)", "var(--rule-strong)"));
      P.push(tx(colX.id + 8, y + 17, String(r[0]), { size: 10.5 }));
      ["fullname", "display_name"].forEach((c) => {
        const v = val(r, c);
        const exists = colExists(c);
        const isNull = v !== null && String(v).startsWith("NULL");
        const isRead = c === readCol && exists;
        P.push(box(colX[c], y, colW[c], 26, !exists ? "var(--bone)" : isNull && isRead ? "var(--rubric-soft)" : isRead ? "var(--ok-soft)" : "var(--bone)", exists ? "var(--rule-strong)" : "var(--rule)", exists ? {} : { dash: "4 3" }));
        if (exists) P.push(tx(colX[c] + 8, y + 17, v === null ? "" : v, { size: 10.5, fill: isNull ? "var(--rubric)" : "var(--ink)" }));
      });
    });
    P.push(tx(colX.id + 8, 146, "rows 1-2 are old; row 3 is written now", { size: 9.5, fill: "var(--slate)" }));

    const svg = `<svg viewBox="0 0 744 156" role="img" aria-label="Running code version and the users table columns it reads and writes">${P.join("")}</svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.04B</span>
            <h4 class="lab-title">Expand-Contract: Renaming fullname to display_name</h4>
          </div>
          <div class="lab-controls">
            ${toggle("rollback", state.rollback, "Roll back to the previous code")}
          </div>
        </div>
        <div class="lab-subbar">
          ${detent("step", EC_STEPS.map((x, i) => [i, x.label]), state.step)}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            ${toggle("nodual", state.nodual, "v3 stops writing fullname")}
            ${toggle("early", state.early, "Switch reads before the backfill finishes")}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">Step ${st}</span><span>${esc(s.code)}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Reads", readCol],
            ["Writes", (rbWrites || writes).join(" + ")],
            ["Result", verdict[0], verdict[1]],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "At step 4, v3 reads only <code>display_name</code>. Why does it keep writing <code>fullname</code>?",
          [
            { id: "backfill", label: "The backfill needs it", ok: false },
            { id: "rollback", label: "So a rollback to v2 still works", ok: true },
            { id: "index", label: "To keep its index valid", ok: false },
          ],
          "If v3 is rolled back, v2 reads <code>fullname</code> again. Without dual-writes, every row v3 created or changed would be stale there."
        )}
      </div>`;

    bind(root, "step", (v) => {
      state.step = Number(v);
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.step = 4;
      state.rollback = true;
      state.nodual = true;
      state.early = false;
      render();
    });
  }

  render();
});

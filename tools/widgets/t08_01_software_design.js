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

const fmtCents = (n) => (n < 0 ? "−" + Math.abs(n) : n > 0 ? "+" + n : "0");

/* =========================================================================
   Plate 08.01A — One new config field: shallow classes vs one deep module
   ========================================================================= */
const CFG_STEPS = ["read", "parse", "valid", "dflt", "cache"];
const CFG_CLASSES = [
  { name: "ParsedConfig", api: "struct of fields", edited: true },
  { name: "ConfigFileReader", api: "read()", edited: false },
  { name: "ConfigParser", api: "parse(raw)", edited: true },
  { name: "ConfigValidator", api: "validate(parsed)", edited: true },
  { name: "ConfigDefaults", api: "apply(parsed)", edited: true },
  { name: "ConfigCache", api: "store(parsed)", edited: false },
];

registerWidget("des-01-01-config-depth", (root) => {
  const state = { design: "shallow", add: false, skip: false, pred: null };

  function render() {
    const shallow = state.design === "shallow";
    const parts = [];

    parts.push(tx(10, 18, "CALLERS", { size: 10, weight: 600, fill: "var(--slate)" }));
    for (let c = 0; c < 3; c++) {
      const x = 10 + c * 244;
      const edited = shallow && state.add;
      const skipHere = shallow && state.skip && c === 2;
      parts.push(box(x, 26, 232, 82, "var(--bone-elevated)", edited ? "var(--rubric)" : "var(--ink)", { sw: edited ? 1.6 : 1 }));
      parts.push(tx(x + 10, 44, `call site ${c + 1}`, { size: 10.5, fill: "var(--slate)" }));
      if (edited) parts.push(tx(x + 222, 44, "edited", { size: 10, weight: 600, fill: "var(--rubric)", anchor: "end" }));
      if (shallow) {
        CFG_STEPS.forEach((s, i) => {
          const cx = x + 10 + i * 43;
          const skipped = skipHere && s === "dflt";
          parts.push(box(cx, 54, 40, 24, skipped ? "var(--rubric-soft)" : "var(--bone)", skipped ? "var(--rubric)" : "var(--rule-strong)", skipped ? { dash: "3 2" } : {}));
          parts.push(tx(cx + 20, 70, skipped ? "skip" : s, { size: 9.5, anchor: "middle", fill: skipped ? "var(--rubric)" : "var(--ink-2)" }));
        });
      } else {
        parts.push(box(x + 10, 54, 212, 24, "var(--ok-soft)", "var(--ok)"));
        parts.push(tx(x + 116, 70, "Config::load(path)", { size: 10.5, anchor: "middle" }));
      }
      if (state.add) {
        const zero = skipHere;
        parts.push(tx(x + 10, 98, zero ? "max_batch_size = 0" : "max_batch_size: set", { size: 10, weight: zero ? 600 : 400, fill: zero ? "var(--rubric)" : "var(--ok)" }));
      }
    }

    parts.push(tx(10, 134, "MODULES", { size: 10, weight: 600, fill: "var(--slate)" }));
    if (shallow) {
      CFG_CLASSES.forEach((k, i) => {
        const x = 10 + i * 120;
        const hit = state.add && k.edited;
        parts.push(box(x, 142, 114, 60, hit ? "var(--rubric-soft)" : "var(--bone-elevated)", hit ? "var(--rubric)" : "var(--ink)", { sw: hit ? 1.5 : 1 }));
        parts.push(tx(x + 7, 162, k.name, { size: 9.5, weight: 600 }));
        parts.push(tx(x + 7, 180, k.api, { size: 9.5, fill: "var(--ink-2)" }));
        if (hit) parts.push(tx(x + 7, 195, "edited", { size: 9.5, weight: 600, fill: "var(--rubric)" }));
      });
    } else {
      const hit = state.add;
      parts.push(box(10, 142, 714, 60, hit ? "var(--rubric-soft)" : "var(--bone-elevated)", hit ? "var(--rubric)" : "var(--ink)", { sw: hit ? 1.5 : 1 }));
      parts.push(tx(22, 162, "class Config", { size: 11, weight: 600 }));
      parts.push(tx(22, 180, "load(path): read, parse, validate, defaults", { size: 10, fill: "var(--ink-2)" }));
      parts.push(tx(22, 195, "max_batch_size(), request_timeout(), ...", { size: 10, fill: "var(--ink-2)" }));
      if (hit) parts.push(tx(712, 162, "edited", { size: 10, weight: 600, fill: "var(--rubric)", anchor: "end" }));
    }

    const svg = `<svg viewBox="0 0 734 212" role="img" aria-label="Three call sites and the config modules they depend on">${parts.join("")}</svg>`;

    let note;
    let cls = "";
    if (shallow) {
      if (state.add && state.skip) {
        note = "Call site 3 never runs <code>ConfigDefaults::apply</code>, so <code>max_batch_size</code> stays 0 on that path. No interface says the step is required: an unknown unknown that ships as a bug.";
        cls = "is-bad";
      } else if (state.add) {
        note = "One field touches <code>ParsedConfig</code>, <code>ConfigParser</code>, <code>ConfigValidator</code>, <code>ConfigDefaults</code> and all three call sites: seven files. That is change amplification.";
        cls = "is-warn";
      } else if (state.skip) {
        note = "Call site 3 skips <code>ConfigDefaults::apply</code>. Every field that relies on a default is wrong on that path, and nothing fails at compile time.";
        cls = "is-warn";
      } else {
        note = "Each class is small, but each one hides almost nothing. Every caller must know five classes, their order, and a global cache.";
      }
    } else {
      note = state.add
        ? "<code>max_batch_size</code> becomes one accessor plus its parsing inside <code>Config</code>, and one test. No call site changes."
        : "<code>Config::load</code> hides reading, parsing, validation and defaults. Callers learn one function and the accessors.";
      if (state.skip) note += " No caller can skip a step, because callers no longer know the steps exist.";
      cls = state.add ? "is-ok" : "";
    }

    const files = !state.add ? "no change yet" : shallow ? "7, plus a test per class" : "1, plus its test";
    const zeroPath = shallow && state.add && state.skip;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.01A</span>
            <h4 class="lab-title">Adding max_batch_size: Five Classes vs One Deep Module</h4>
          </div>
          ${detent("design", [["shallow", "Shallow: 5 classes"], ["deep", "Deep: Config"]], state.design)}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            ${toggle("add", state.add, "Add max_batch_size")}
            ${toggle("skip", state.skip, "Call site 3 skips the defaults step")}
          </div>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          ${readouts([
            ["Interface callers learn", shallow ? "5 classes + order + cache" : "Config::load + accessors"],
            ["Files edited", files, state.add ? (shallow ? "is-warn" : "is-ok") : ""],
            ["Call site 3 max_batch_size", !state.add ? "field not added" : zeroPath ? "0" : "correct", zeroPath ? "is-bad" : state.add ? "is-ok" : ""],
          ])}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "In the shallow design, call site 3 forgets one of the five steps. What does <code>max_batch_size</code> hold on that path?",
          [
            { id: "zero", label: "0", ok: true },
            { id: "default", label: "Its default", ok: false },
            { id: "compile", label: "Compile error", ok: false },
          ],
          "The forgotten step is <code>ConfigDefaults::apply</code>, so the field keeps its zero value. The five interfaces compile in any order; the required sequence lives only in each caller's head."
        )}
      </div>`;

    bind(root, "design", (v) => {
      state.design = v;
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.design = "shallow";
      state.add = true;
      state.skip = true;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.01B — Fragile base class: counting writes by override vs wrapper
   ========================================================================= */
registerWidget("des-01-01-fragile-base", (root) => {
  const state = { mode: "inherit", opt: false, pred: null };

  function render() {
    const inherit = state.mode === "inherit";
    const lost = inherit && state.opt;
    const count = lost ? 1 : 4;
    const P = [];

    P.push(`<defs>
      <marker id="des-01-01-fragile-base-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
      </marker>
      <marker id="des-01-01-fragile-base-arr-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0 1L7 4L0 7" fill="none" stroke="var(--ok)" stroke-width="1.4"/>
      </marker>
    </defs>`);

    // Caller
    P.push(box(230, 10, 300, 30, "var(--bone-recessed)", "var(--ink)"));
    P.push(tx(380, 30, "s.put_all({a, b, c});  s.put(d);", { size: 10.5, anchor: "middle" }));
    if (inherit) P.push(ln(480, 40, 590, 78, "var(--rubric)", { sw: 1.4, marker: "des-01-01-fragile-base-arr" }));
    else P.push(ln(280, 40, 170, 78, "var(--ok)", { sw: 1.4, marker: "des-01-01-fragile-base-arr-ok" }));

    // CountingStore
    P.push(box(20, 80, 290, 140, "var(--bone-elevated)", "var(--ink)", { sw: 1.2 }));
    P.push(tx(32, 100, inherit ? "CountingStore : public Store" : "CountingStore { Store& backing_; }", { size: 10.5, weight: 600 }));
    const cPutIdle = lost;
    P.push(box(30, 110, 270, 28, cPutIdle ? "var(--bone-recessed)" : "var(--bone)", cPutIdle ? "var(--slate)" : "var(--rule-strong)", cPutIdle ? { dash: "4 3" } : {}));
    P.push(tx(40, 128, inherit ? "put: ++count_; Store::put(item)" : "put: ++count_; backing_.put(item)", { size: 10, fill: cPutIdle ? "var(--slate)" : "var(--ink)" }));
    P.push(box(30, 146, 270, 28, inherit ? "var(--bone-recessed)" : "var(--ok-soft)", inherit ? "var(--slate)" : "var(--ok)", inherit ? { dash: "4 3" } : {}));
    P.push(tx(40, 164, inherit ? "put_all: inherited, not overridden" : "put_all: count_ += n; backing_.put_all", { size: 10, fill: inherit ? "var(--slate)" : "var(--ink)" }));
    P.push(box(30, 182, 270, 30, lost ? "var(--rubric-soft)" : "var(--ok-soft)", lost ? "var(--rubric)" : "var(--ok)", { sw: 1.3 }));
    P.push(tx(40, 202, `count_ = ${count}   (items written: 4)`, { size: 11, weight: 600, fill: lost ? "var(--rubric)" : "var(--ink)" }));

    // Store
    P.push(box(450, 80, 290, 140, "var(--bone-elevated)", "var(--ink)", { sw: 1.2 }));
    P.push(tx(462, 100, inherit ? "Store (base class)" : "Store (held by reference)", { size: 10.5, weight: 600 }));
    P.push(box(460, 110, 270, 28, "var(--bone)", "var(--rule-strong)"));
    P.push(tx(470, 128, "put(item): write one item", { size: 10 }));
    P.push(box(460, 146, 270, 28, inherit ? "var(--rubric-soft)" : "var(--ok-soft)", inherit ? "var(--rubric)" : "var(--ok)"));
    P.push(tx(470, 164, state.opt ? "put_all: write_batch(items)" : "put_all: for each item, put(item)", { size: 10 }));
    P.push(box(460, 182, 270, 30, state.opt ? "var(--bone)" : "var(--bone-recessed)", state.opt ? "var(--rule-strong)" : "var(--rule)", state.opt ? {} : { dash: "4 3" }));
    P.push(tx(470, 201, state.opt ? "write_batch(items): one I/O" : "write_batch: not added yet", { size: 10, fill: state.opt ? "var(--ink)" : "var(--slate)" }));

    // Cross-box calls for put_all
    if (inherit && !state.opt) {
      P.push(ln(460, 158, 302, 128, "var(--rubric)", { sw: 1.4, marker: "des-01-01-fragile-base-arr" }));
      P.push(tx(380, 176, "virtual put() x3", { size: 9.5, anchor: "middle", fill: "var(--rubric)" }));
    } else if (inherit) {
      P.push(tx(380, 150, "no put() calls", { size: 9.5, anchor: "middle", fill: "var(--rubric)", weight: 600 }));
    } else {
      P.push(ln(300, 160, 458, 160, "var(--ok)", { sw: 1.4, marker: "des-01-01-fragile-base-arr-ok" }));
      P.push(tx(380, 152, "backing_.put_all", { size: 9.5, anchor: "middle", fill: "var(--ok)" }));
    }
    P.push(ln(300, 118, 458, 118, "var(--slate)", { sw: 1, dash: "3 3" }));

    const svg = `<svg viewBox="0 0 760 230" role="img" aria-label="CountingStore and Store, with the calls put_all makes">${P.join("")}</svg>`;

    let note;
    let cls;
    if (inherit && !state.opt) {
      note = "<code>Store::put_all</code> loops and calls <code>put()</code>; the virtual call lands in <code>CountingStore::put</code>, so <code>count_</code> = 3 + 1 = 4. The count is right only because of how the base class happens to be written.";
      cls = "is-warn";
    } else if (inherit) {
      note = "The optimized <code>put_all</code> writes one batch and never calls <code>put()</code>. The override never runs for a, b and c: <code>count_</code> = 1 while 4 items were written. Neither class's interface changed.";
      cls = "is-bad";
    } else {
      note = "The wrapper counts at its own boundary and forwards to <code>backing_.put_all</code>, so <code>count_</code> = 4 however <code>Store</code> implements it." + (state.opt ? " The batch optimization inside <code>Store</code> is invisible here." : "");
      cls = "is-ok";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.01B</span>
            <h4 class="lab-title">Fragile Base Class: Counting Writes</h4>
          </div>
          ${detent("mode", [["inherit", "Inheritance"], ["compose", "Composition"]], state.mode)}
        </div>
        <div class="lab-subbar">
          ${toggle("opt", state.opt, "Optimize Store::put_all to one batch write")}
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "With inheritance, <code>Store::put_all</code> is optimized to one batch write. What does <code>count_</code> read after <code>put_all({a, b, c}); put(d);</code>?",
          [
            { id: "4", label: "4", ok: false },
            { id: "1", label: "1", ok: true },
            { id: "0", label: "0", ok: false },
          ],
          "The subclass depended on <code>put_all</code> calling <code>put()</code>, an implementation detail. The batch path skips <code>put()</code>, so only <code>put(d)</code> is counted."
        )}
      </div>`;

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "inherit";
      state.opt = true;
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.02A — Order lifecycle: one enum + next() vs four booleans
   ========================================================================= */
const FSM = {
  Created: { AuthorizeOk: "Authorized", AuthorizeFail: "Failed" },
  Authorized: { CaptureOk: "Captured", Void: "Voided" },
  Captured: { Ship: "Shipped", Refund: "Refunded" },
  Shipped: { Refund: "Refunded" },
};
const FSM_EVENTS = ["AuthorizeOk", "AuthorizeFail", "CaptureOk", "Void", "Ship", "Refund"];
const FSM_POS = {
  Created: [20, 40],
  Authorized: [220, 40],
  Captured: [420, 40],
  Shipped: [620, 40],
  Failed: [20, 130],
  Voided: [220, 130],
  Refunded: [620, 130],
};
// edge key "From>To": [x1, y1, x2, y2, labelX, labelY, anchor]
const FSM_EDGES = {
  "Created>Authorized": [130, 58, 218, 58, 174, 50, "middle"],
  "Authorized>Captured": [330, 58, 418, 58, 374, 50, "middle"],
  "Captured>Shipped": [530, 58, 618, 58, 574, 50, "middle"],
  "Created>Failed": [75, 76, 75, 128, 81, 106, "start"],
  "Authorized>Voided": [275, 76, 275, 128, 281, 106, "start"],
  "Captured>Refunded": [510, 76, 618, 140, 518, 126, "start"],
  "Shipped>Refunded": [675, 76, 675, 128, 681, 106, "start"],
};
const BOOL_ACTIONS = {
  pay: { label: "Pay", code: "order.is_paid = true;" },
  cancel: { label: "Support tool: cancel", code: "order.is_cancelled = true;  // no is_shipped check" },
  ship: { label: "Warehouse: ship", code: "if (order.is_paid) order.is_shipped = true;" },
  refund: { label: "Refund", code: "order.is_refunded = true;" },
};
const BOOL_FLAGS = ["paid", "shipped", "cancelled", "refunded"];

registerWidget("des-01-02-order-fsm", (root) => {
  const fresh = () => ({ paid: false, shipped: false, cancelled: false, refunded: false });
  const state = { mode: "enum", st: "Created", last: null, rejected: 0, flags: fresh(), lastBool: null, pred: null };

  function fire(ev) {
    const from = state.st;
    const to = (FSM[from] || {})[ev] || null;
    state.last = { from, ev, to };
    if (to) state.st = to;
    else state.rejected += 1;
  }

  function render() {
    const isEnum = state.mode === "enum";
    const P = [];
    let code;
    let note;
    let cls = "";
    let cells;
    let controls;

    if (isEnum) {
      const last = state.last;
      const takenKey = last && last.to ? `${last.from}>${last.to}` : null;
      P.push(`<defs>
        <marker id="des-01-02-order-fsm-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rule-strong)" stroke-width="1.4"/>
        </marker>
        <marker id="des-01-02-order-fsm-arr-hot" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.4"/>
        </marker>
      </defs>`);
      Object.entries(FSM_EDGES).forEach(([key, e]) => {
        const hot = key === takenKey;
        const ev = Object.entries(FSM[key.split(">")[0]]).find(([, to]) => to === key.split(">")[1])[0];
        P.push(ln(e[0], e[1], e[2], e[3], hot ? "var(--rubric)" : "var(--rule-strong)", { sw: hot ? 2 : 1.2, marker: hot ? "des-01-02-order-fsm-arr-hot" : "des-01-02-order-fsm-arr" }));
        P.push(tx(e[4], e[5], ev, { size: 9.5, anchor: e[6], fill: hot ? "var(--rubric)" : "var(--slate)", weight: hot ? 600 : 400 }));
      });
      Object.entries(FSM_POS).forEach(([name, [x, y]]) => {
        const cur = name === state.st;
        const blocked = last && !last.to && name === last.from;
        const fill = cur ? (blocked ? "var(--rubric-soft)" : "var(--ok-soft)") : "var(--bone-elevated)";
        const stroke = cur ? (blocked ? "var(--rubric)" : "var(--ok)") : "var(--ink)";
        P.push(box(x, y, 110, 36, fill, stroke, { sw: cur ? 1.8 : 1 }));
        P.push(tx(x + 55, y + 23, name, { size: 11, anchor: "middle", weight: cur ? 600 : 400 }));
      });

      if (!last) {
        code = "OrderState s = OrderState::Created;";
        note = "One column holds one of seven values. Send events: <code>next(state, event)</code> returns the new state, or <code>std::nullopt</code> when no edge leaves the state on that event.";
      } else if (last.to) {
        code = `UPDATE orders SET state = '${last.to}' WHERE id = 981 AND state = '${last.from}'`;
        note = `<code>next(${esc(last.from)}, ${esc(last.ev)})</code> returns <code>${esc(last.to)}</code>. The <code>UPDATE</code> applies only while the row is still <code>${esc(last.from)}</code>; zero rows updated means another writer moved it first.`;
        cls = "is-ok";
      } else {
        code = `next(OrderState::${last.from}, Event::${last.ev})  // std::nullopt`;
        note = `No edge leaves <code>${esc(last.from)}</code> on <code>${esc(last.ev)}</code>, so <code>next</code> returns <code>std::nullopt</code>. The request fails loudly here and the stored state stays <code>${esc(last.from)}</code>.`;
        cls = "is-bad";
      }
      cells = [
        ["State", state.st],
        ["Representable states", "7, all legal"],
        ["Illegal requests rejected", String(state.rejected), state.rejected ? "is-warn" : ""],
      ];
      controls = `<div class="detent-group">${FSM_EVENTS.map((e) => `<button type="button" data-ev="${e}">${e}</button>`).join("")}<button type="button" data-reset="1">Reset</button></div>`;
    } else {
      const f = state.flags;
      BOOL_FLAGS.forEach((k, i) => {
        const x = 20 + i * 176;
        const bad = f.shipped && f.cancelled && (k === "shipped" || k === "cancelled");
        P.push(box(x, 24, 164, 58, bad ? "var(--rubric-soft)" : f[k] ? "var(--ok-soft)" : "var(--bone-elevated)", bad ? "var(--rubric)" : f[k] ? "var(--ok)" : "var(--ink)", { sw: bad ? 1.6 : 1 }));
        P.push(tx(x + 12, 44, `is_${k}`, { size: 10.5, fill: "var(--slate)" }));
        P.push(tx(x + 12, 70, f[k] ? "true" : "false", { size: 15, weight: 600, fill: bad ? "var(--rubric)" : "var(--ink)" }));
      });
      const act = state.lastBool;
      P.push(box(20, 104, 340, 48, act === "cancel" ? "var(--rubric-soft)" : "var(--bone)", act === "cancel" ? "var(--rubric)" : "var(--rule-strong)"));
      P.push(tx(32, 124, "support tool", { size: 10, fill: "var(--slate)" }));
      P.push(tx(32, 142, "is_cancelled = true (no is_shipped check)", { size: 10 }));
      P.push(box(372, 104, 340, 48, act === "ship" ? "var(--rubric-soft)" : "var(--bone)", act === "ship" ? "var(--rubric)" : "var(--rule-strong)"));
      P.push(tx(384, 124, "warehouse", { size: 10, fill: "var(--slate)" }));
      P.push(tx(384, 142, "if (is_paid) ship  (checks only is_paid)", { size: 10 }));

      const contradictory = f.shipped && f.cancelled;
      code = act ? BOOL_ACTIONS[act].code : "Order order{};  // four bools, all false";
      if (contradictory) {
        note = "The data now says paid, shipped and cancelled. Each writer checked the one flag it cared about, and no code path knows what this combination means.";
        cls = "is-bad";
      } else if (act) {
        note = "Each writer sets its own flag. Nothing stops a combination the lifecycle never allows; try cancelling, then shipping.";
      } else {
        note = "Four flags give 2<sup>4</sup> = 16 combinations for about five legal states. Every function must remember which combinations are legal.";
      }
      cells = [
        ["Representable states", "2^4 = 16"],
        ["Flags set", BOOL_FLAGS.filter((k) => f[k]).join(", ") || "none"],
        ["Meaning", contradictory ? "contradictory" : "consistent so far", contradictory ? "is-bad" : "is-ok"],
      ];
      controls = `<div class="detent-group">${Object.entries(BOOL_ACTIONS).map(([k, a]) => `<button type="button" data-act="${k}">${esc(a.label)}</button>`).join("")}<button type="button" data-reset="1">Reset</button></div>`;
    }

    const svg = `<svg viewBox="0 0 744 ${isEnum ? 186 : 166}" role="img" aria-label="${isEnum ? "Order state machine with seven states" : "Four boolean order flags"}">${P.join("")}</svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.02A</span>
            <h4 class="lab-title">Order Lifecycle: One State and next() vs Four Flags</h4>
          </div>
          ${detent("mode", [["enum", "enum + next()"], ["bools", "4 bools"]], state.mode)}
        </div>
        <div class="lab-subbar">${controls}</div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${isEnum ? "Transition" : "Write"}</span><span>${esc(code)}</span></div>
          <div class="svg-stage">${svg}</div>
          ${readouts(cells)}
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predict(
          state.pred,
          "An order is <code>Voided</code>. The warehouse sends <code>Ship</code>. What does <code>next()</code> do?",
          [
            { id: "shipped", label: "Returns Shipped", ok: false },
            { id: "nullopt", label: "Returns std::nullopt", ok: true },
            { id: "throws", label: "Ships, then logs", ok: false },
          ],
          "<code>Voided</code> has no outgoing edges, so every event falls through to <code>return std::nullopt</code>. The illegal request fails in the one transition function instead of corrupting data downstream."
        )}
      </div>`;

    bind(root, "mode", (v) => {
      state.mode = v;
      render();
    });
    bind(root, "ev", (v) => {
      fire(v);
      render();
    });
    bind(root, "act", (v) => {
      const f = state.flags;
      if (v === "pay") f.paid = true;
      if (v === "cancel") f.cancelled = true;
      if (v === "ship" && f.paid) f.shipped = true;
      if (v === "refund") f.refunded = true;
      state.lastBool = v;
      render();
    });
    bind(root, "reset", () => {
      state.st = "Created";
      state.last = null;
      state.rejected = 0;
      state.flags = fresh();
      state.lastBool = null;
      render();
    });
    bind(root, "pred", (v) => {
      state.pred = v;
      state.mode = "enum";
      state.st = "Voided";
      state.last = null;
      fire("Ship");
      render();
    });
  }

  render();
});

/* =========================================================================
   Plate 08.02B — Ledger: zero-sum entries, append-only refund, integer cents
   ========================================================================= */
const TX901 = [
  ["tx_901", "alice", -5000],
  ["tx_901", "merchant_17", 4850],
  ["tx_901", "platform_fees", 150],
];
const TX902 = [
  ["tx_902", "alice", 5000],
  ["tx_902", "merchant_17", -4850],
  ["tx_902", "platform_fees", -150],
];
const LEDGER_ACCOUNTS = ["alice", "merchant_17", "platform_fees"];

registerWidget("des-01-02-ledger", (root) => {
  const state = { view: "charge", bug: false, dbl: false, pred: null };

  function render() {
    const edit = state.view === "edit";
    const posting = state.view === "refund" ? TX902 : TX901;
    const attempt = state.bug && !edit ? posting.filter((l) => l[1] !== "merchant_17") : posting;
    const sum = attempt.reduce((a, l) => a + l[2], 0);
    const rejected = sum !== 0;

    // entries shown: [{lines, status}]
    const entries = [];
    if (state.view === "charge") entries.push({ lines: attempt, ok: !rejected, sum });
    if (state.view === "refund") {
      entries.push({ lines: TX901, ok: true, sum: 0 });
      entries.push({ lines: attempt, ok: !rejected, sum });
    }
    if (edit) entries.push({ lines: TX901.map((l) => [l[0], l[1], 0, l[2]]), ok: true, sum: 0, edited: true });

    const bal = Object.fromEntries(LEDGER_ACCOUNTS.map((a) => [a, 0]));
    entries.forEach((e) => {
      if (e.ok) e.lines.forEach((l) => (bal[l[1]] += l[2]));
    });

    const P = [];
    P.push(tx(20, 22, "tx_id", { size: 10, weight: 600, fill: "var(--slate)" }));
    P.push(tx(110, 22, "account_id", { size: 10, weight: 600, fill: "var(--slate)" }));
    P.push(tx(330, 22, "amount_cents", { size: 10, weight: 600, fill: "var(--slate)", anchor: "end" }));
    P.push(tx(352, 22, "entry check", { size: 10, weight: 600, fill: "var(--slate)" }));
    let y = 32;
    entries.forEach((e) => {
      const top = y;
      e.lines.forEach((l) => {
        const fill = !e.ok ? "var(--rubric-soft)" : e.edited ? "var(--warn-soft)" : "var(--bone-elevated)";
        const stroke = !e.ok ? "var(--rubric)" : e.edited ? "var(--warn)" : "var(--rule-strong)";
        P.push(box(12, y, 328, 24, fill, stroke, !e.ok ? { dash: "4 3" } : {}));
        P.push(tx(20, y + 16, l[0], { size: 10.5 }));
        P.push(tx(110, y + 16, l[1], { size: 10.5 }));
        P.push(tx(330, y + 16, e.edited ? `0 (was ${fmtCents(l[3])})` : fmtCents(l[2]), { size: 10.5, anchor: "end", weight: 600, fill: e.edited ? "var(--warn)" : "var(--ink)" }));
        y += 28;
      });
      const mid = top + (y - 4 - top) / 2;
      P.push(ln(346, top + 2, 346, y - 6, e.ok ? "var(--ok)" : "var(--rubric)", { sw: 1.4 }));
      const label = e.edited ? "edited in place" : e.ok ? "sum 0: commit" : `sum ${fmtCents(e.sum)}: reject`;
      P.push(tx(354, mid + 4, label, { size: 10.5, weight: 600, fill: e.edited ? "var(--warn)" : e.ok ? "var(--ok)" : "var(--rubric)" }));
    });
    const h = Math.max(y + 8, 150);
    P.push(box(520, 32, 210, 112, "var(--bone)", "var(--ink)"));
    P.push(tx(532, 52, "balance = sum of lines", { size: 10, fill: "var(--slate)" }));
    LEDGER_ACCOUNTS.forEach((a, i) => {
      P.push(tx(532, 78 + i * 22, a, { size: 10.5 }));
      P.push(tx(718, 78 + i * 22, fmtCents(bal[a]), { size: 10.5, weight: 600, anchor: "end" }));
    });

    const svg = `<svg viewBox="0 0 744 ${h}" role="img" aria-label="Ledger lines, entry checks and account balances">${P.join("")}</svg>`;

    const shownSum = edit ? null : attempt.map((l) => fmtCents(l[2])).join(" ") + ` = ${sum === 0 ? "0" : fmtCents(sum)}`;
    let note;
    let cls;
    if (edit) {
      note = "<code>UPDATE ledger_lines SET amount_cents = 0 WHERE tx_id = 'tx_901'</code> also zeroes the balances, but the record that alice was charged $50.00 is gone. Ledger tables forbid <code>UPDATE</code> and <code>DELETE</code> for this reason.";
      cls = "is-bad";
    } else if (rejected) {
      note = `${state.view === "refund" ? "<code>tx_902</code>" : "<code>tx_901</code>"} is missing its <code>merchant_17</code> line, so it sums to ${fmtCents(sum)}. The zero-sum check rejects it before commit; one side of a movement can't be written alone.`;
      cls = "is-bad";
    } else if (state.view === "refund") {
      note = "The refund appends <code>tx_902</code>, three offsetting lines that also sum to zero. Balances return to 0 and both entries stay, so every balance can be replayed from the lines.";
      cls = "is-ok";
    } else {
      note = "<code>tx_901</code> moves $50.00 from alice to the merchant ($48.50) and the platform fee ($1.50). The signed amounts sum to zero, so the entry commits.";
      cls = "is-ok";
    }

    const money = state.dbl
      ? `<span>double: 0.10 + 0.20 = ${esc(String(0.1 + 0.2))}</span><span class="formula-result">drifts</span>`
      : `<span>int64_t cents, USD: 10 + 20 = ${10 + 20}</span><span class="formula-result">exact</span>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 08.02B</span>
            <h4 class="lab-title">Ledger Invariants: Zero-Sum, Append-Only, Integer Cents</h4>
          </div>
          ${detent("view", [["charge", "1. Post tx_901"], ["refund", "2. Refund: append tx_902"], ["edit", "Refund by UPDATE"]], state.view)}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            ${toggle("bug", state.bug, "Bug: entry drops its merchant_17 line")}
            ${toggle("dbl", state.dbl, "Store amounts as double dollars")}
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">${money}</div>
          ${shownSum ? `<div class="formula-banner"><span>${esc(state.view === "refund" ? "tx_902" : "tx_901")}: ${esc(shownSum)}</span><span class="formula-result">${rejected ? "rejected" : "commits"}</span></div>` : ""}
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${cls}">${note}${state.dbl ? " Binary floating point can't represent 0.10 exactly; ledgers keep integer minor units with the currency code." : ""}</div>
        </div>
        ${predict(
          state.pred,
          "Alice is refunded for <code>tx_901</code>. What happens to <code>tx_901</code>'s three lines?",
          [
            { id: "delete", label: "Deleted", ok: false },
            { id: "zero", label: "Amounts set to 0", ok: false },
            { id: "append", label: "Kept; tx_902 appended", ok: true },
          ],
          "A refund appends an offsetting entry that also sums to zero. Both entries remain, so the history shows the charge and its reversal."
        )}
      </div>`;

    bind(root, "view", (v) => {
      state.view = v;
      render();
    });
    bindToggles(root, state, render);
    bind(root, "pred", (v) => {
      state.pred = v;
      state.view = "refund";
      state.bug = false;
      render();
    });
  }

  render();
});

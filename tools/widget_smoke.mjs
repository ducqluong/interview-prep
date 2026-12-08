// Runtime smoke test for Lab Plate widgets, run by tools/verify_widgets.py.
//
//   node tools/widget_smoke.mjs <script.js> <widget_id> [<widget_id> ...]
//
// Mounts each widget into a minimal fake DOM, fires every control's listeners
// (round-robin, then each control repeatedly from a fresh mount), and checks every
// rendered HTML string. Prints one violation per line and exits 1 if any were found.

import { pathToFileURL } from "node:url";
import path from "node:path";

const SVG_TEXT_MAX = 58;
const [scriptArg, ...widgetIds] = process.argv.slice(2);
const problems = [];

function parseAttrs(src) {
  const attrs = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(src))) attrs[m[1]] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}

function camel(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

class FakeEl {
  constructor(tag = "div", attrs = {}, onRender = null) {
    this.tagName = tag.toUpperCase();
    this.attrs = attrs;
    this.dataset = {};
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith("data-")) this.dataset[camel(k.slice(5))] = v;
    this.handlers = {};
    this.checked = "checked" in attrs;
    this.disabled = "disabled" in attrs;
    this.value = attrs.value ?? "";
    this.style = {};
    this.textContent = "";
    this._html = "";
    this._children = [];
    this._onRender = onRender;
    const cls = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
    this.classList = {
      add: (...c) => c.forEach((x) => cls.add(x)),
      remove: (...c) => c.forEach((x) => cls.delete(x)),
      toggle: (c, force) => ((force ?? !cls.has(c)) ? cls.add(c) : cls.delete(c)),
      contains: (c) => cls.has(c),
    };
    this._cls = cls;
  }
  set innerHTML(h) {
    this._html = String(h);
    this._children = [];
    const re = /<([a-zA-Z][\w-]*)\b([^>]*)>/g;
    let m;
    while ((m = re.exec(this._html))) this._children.push(new FakeEl(m[1], parseAttrs(m[2]), this._onRender));
    if (this._onRender) this._onRender(this._html);
  }
  get innerHTML() {
    return this._html;
  }
  _all() {
    return this._children.flatMap((c) => [c, ...c._all()]);
  }
  _matchesCompound(sel) {
    const tag = sel.match(/^[a-zA-Z][\w-]*/);
    if (tag && tag[0].toUpperCase() !== this.tagName) return false;
    for (const c of sel.matchAll(/\.([\w-]+)/g)) if (!this._cls.has(c[1])) return false;
    for (const c of sel.matchAll(/#([\w-]+)/g)) if (this.attrs.id !== c[1]) return false;
    for (const c of sel.matchAll(/\[([\w-]+)(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\]/g)) {
      if (!(c[1] in this.attrs)) return false;
      const want = c[3] ?? c[4] ?? c[5];
      if (want !== undefined && this.attrs[c[1]] !== want) return false;
    }
    return true;
  }
  matches(selector) {
    return selector.split(",").some((part) => {
      const last = part.trim().split(/\s+|>/).filter(Boolean).pop() || "";
      return this._matchesCompound(last.replace(/:[\w-]+(\([^)]*\))?/g, ""));
    });
  }
  querySelectorAll(selector) {
    return this._all().filter((e) => e.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  addEventListener(type, fn) {
    (this.handlers[type] ||= []).push(fn);
  }
  removeEventListener() {}
  getAttribute(k) {
    return this.attrs[k] ?? null;
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  hasAttribute(k) {
    return k in this.attrs;
  }
  closest(selector) {
    return this.matches(selector) ? this : null;
  }
  focus() {}
  blur() {}
}

let currentId = "";
function checkRender(html) {
  const tag = (msg) => problems.push(`${currentId}: ${msg}`);
  for (const m of html.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)) {
    const visible = m[1].replace(/<[^>]+>/g, "").replace(/&[a-zA-Z#0-9]+;/g, "x").replace(/\s+/g, " ").trim();
    if (visible.length > SVG_TEXT_MAX) tag(`rendered SVG <text> is ${visible.length} chars (> ${SVG_TEXT_MAX}): "${visible.slice(0, 70)}"`);
  }
  const text = html.replace(/<[^>]+>/g, " ");
  if (/\bNaN\b/.test(html)) tag(`rendered "NaN": ${snippet(html, "NaN")}`);
  if (html.includes("[object Object]")) tag("rendered [object Object]");
  if (/(?:>|=")\s*(?:undefined|null)\s*(?:<|")/.test(html)) tag(`rendered bare undefined/null: ${snippet(html, /(?:>|=")\s*(?:undefined|null)\s*(?:<|")/)}`);
  if (text.includes("`")) tag(`raw backtick in rendered text: ${snippet(text, "`")}`);
  if (/\*\*[^*]+\*\*/.test(text)) tag("raw Markdown **bold** in rendered text");
}

function snippet(s, needle) {
  const i = typeof needle === "string" ? s.indexOf(needle) : s.search(needle);
  return JSON.stringify(s.slice(Math.max(0, i - 40), i + 40).replace(/\s+/g, " "));
}

function fire(el) {
  const ev = (type) => ({ type, target: el, currentTarget: el, preventDefault() {}, stopPropagation() {}, key: "Enter" });
  if (el.tagName === "INPUT" && (el.attrs.type === "checkbox" || el.attrs.type === "radio")) el.checked = !el.checked;
  if (el.tagName === "INPUT" && el.attrs.type === "range") {
    const lo = Number(el.attrs.min ?? 0), hi = Number(el.attrs.max ?? 100);
    el.value = String(Math.random() < 0.5 ? lo : hi);
  }
  if (el.tagName === "SELECT") {
    // values are unknown to the fake DOM; keep whatever value the attrs offered
  }
  for (const [type, fns] of Object.entries(el.handlers)) for (const fn of fns) fn.call(el, ev(type));
}

globalThis.document = {
  readyState: "complete",
  _mounts: new Map(),
  querySelectorAll(sel) {
    const m = sel.match(/data-widget="([^"]+)"/);
    if (!m) return [];
    const el = this._mounts.get(m[1]);
    return el ? [el] : [];
  },
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  },
  addEventListener() {},
  createElement: (tag) => new FakeEl(tag),
  documentElement: new FakeEl("html", { "data-theme": "light" }),
};
globalThis.window = globalThis;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });

// Register without auto-mounting ("loading"), then mount through widget_core's own registry:
// mountAll() mounts whatever element document._mounts holds, so every run starts fresh.
const core = await import(pathToFileURL(path.resolve(path.dirname(scriptArg), "widget_core.js")).href);
globalThis.document.readyState = "loading";
await import(pathToFileURL(path.resolve(scriptArg)).href);

function freshMount(id) {
  const el = new FakeEl("section", { "data-widget": id }, checkRender);
  globalThis.document._mounts = new Map([[id, el]]);
  globalThis.document.readyState = "complete";
  core.mountAll();
  return el;
}

function controls(root) {
  return root._all().filter((e) => Object.keys(e.handlers).length && !e.disabled);
}

for (const id of widgetIds) {
  currentId = id;
  try {
    const root = freshMount(id);
    if (!root._html) {
      problems.push(`${id}: widget did not render (not registered in this script?)`);
      continue;
    }
    if (!/class="lab-plate"/.test(root._html)) problems.push(`${id}: root is missing .lab-plate`);
    if (!/class="lab-code">Plate \d\d\.\d\d[A-Z]</.test(root._html)) problems.push(`${id}: missing "Plate TT.LLX" lab-code`);
    const initial = controls(root);
    if (!initial.length) problems.push(`${id}: no interactive controls`);
    for (let i = 0; i < 90; i++) {
      const cs = controls(root);
      if (!cs.length) break;
      fire(cs[(i * 7) % cs.length]);
    }
    for (let j = 0; j < initial.length; j++) {
      const r = freshMount(id);
      for (let k = 0; k < 14; k++) {
        const cs = controls(r);
        if (j >= cs.length) break;
        fire(cs[j]);
      }
    }
  } catch (e) {
    problems.push(`${id}: runtime error: ${e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e}`);
  }
}

const seen = new Set();
for (const p of problems) {
  if (seen.has(p)) continue;
  seen.add(p);
  console.log(p);
}
process.exit(problems.length ? 1 : 0);

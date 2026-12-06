/* Shared registry and helpers for interactive reference plates */

const registry = new Map();

export function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function registerWidget(id, mountFn) {
  registry.set(id, mountFn);
  if (document.readyState !== "loading") {
    mountOne(id, mountFn);
  }
}

function mountOne(id, mountFn) {
  document.querySelectorAll(`[data-widget="${id}"]`).forEach((el) => {
    if (el.dataset.mounted === "1") return;
    el.dataset.mounted = "1";
    mountFn(el);
  });
}

export function mountAll() {
  registry.forEach((fn, id) => mountOne(id, fn));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountAll);
} else {
  mountAll();
}

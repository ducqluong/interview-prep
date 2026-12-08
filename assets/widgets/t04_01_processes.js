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

/* =========================================================================
   Plate 04.01A — The read() syscall trap, step by step
   ========================================================================= */
const TRAP_MODES = [
  ["ok", "fd = 3, buf in user memory"],
  ["badfd", "fd = 7 (not open)"],
  ["badptr", "buf points into the kernel"],
];

const TRAP_STEPS = [
  { box: "libc", band: "user", code: "mov rax,0; mov rdi,fd; mov rsi,buf; mov rdx,64" },
  { box: "entry", band: "cross", code: "syscall" },
  { box: "kstack", band: "kernel", code: "switch to kernel stack; push user regs" },
  { box: "table", band: "kernel", code: "sys_call_table[rax] → sys_read" },
  { box: "fdt", band: "kernel", code: "look up fd in this process's fd table" },
  { box: "data", band: "kernel", code: "find the 64 bytes (RAM cache or disk)" },
  { box: "buf", band: "kernel", code: "copy_to_user(buf, data, 64)" },
  { box: "libc", band: "cross", code: "rax = result; restore regs; sysret" },
  { box: "app", band: "user", code: "libc returns to the caller" },
];

const KERNEL_BUF = "0xffffffff81000000";

function trapNote(mode, i) {
  const notes = [
    "libc loads the syscall number and arguments into fixed registers: <code>rax = 0</code> (read), then fd, buf and 64.",
    "One instruction raises the CPU to kernel mode and jumps to the entry address the kernel registered at boot. User code can't pick where it lands.",
    "The kernel switches to this thread's private kernel stack and saves the user registers there, so it can restore them exactly.",
    "<code>rax = 0</code> indexes the syscall table, which selects <code>sys_read</code>.",
    mode === "badfd"
      ? "fd 7 has no entry in this process's fd table, so <code>sys_read</code> stops here with <code>-EBADF</code> (−9). Steps 6 and 7 never run."
      : "fd 3 names an open file in this process's fd table.",
    "The data is in the kernel's RAM cache, or the thread blocks until the disk delivers it.",
    mode === "badptr"
      ? `<code>copy_to_user</code> sees that <code>${KERNEL_BUF}</code> is not user memory and returns <code>-EFAULT</code>. A plain <code>memcpy</code> would have overwritten the kernel.`
      : "<code>copy_to_user</code> checks that <code>0x7ffd1000</code> lies in user memory, then copies the 64 bytes into <code>buf</code>.",
    mode === "ok"
      ? "The kernel puts <code>64</code> in <code>rax</code>, restores the user registers, and <code>sysret</code> drops back to user mode."
      : `The kernel puts the negative error <code>${mode === "badfd" ? "-9 (-EBADF)" : "-EFAULT"}</code> in <code>rax</code> and returns with <code>sysret</code>.`,
    mode === "ok"
      ? "<code>read</code> returns <code>64</code> and <code>buf</code> holds the data."
      : `libc sees a negative <code>rax</code>, returns <code>-1</code>, and stores <code>${
          mode === "badfd" ? "EBADF (9)" : "EFAULT"
        }</code> in the thread-local <code>errno</code>.`,
  ];
  return notes[i];
}

registerWidget("os-01-01-syscall", (root) => {
  const state = { mode: "ok", step: 0, predicted: null };

  function skipped(i) {
    return state.mode === "badfd" && (i === 5 || i === 6);
  }

  function render() {
    const i = state.step;
    const s = TRAP_STEPS[i];
    const m = state.mode;
    const fd = m === "badfd" ? 7 : 3;
    const bufAddr = m === "badptr" ? KERNEL_BUF : "0x7ffd1000";
    const failed = (m === "badfd" && i >= 4) || (m === "badptr" && i >= 6);
    const errName = m === "badfd" ? "-EBADF" : "-EFAULT";
    const rax = i >= 7 ? (m === "ok" ? "64" : m === "badfd" ? "-9 (-EBADF)" : "-EFAULT") : "0";
    const userOn = s.band !== "kernel";
    const kernOn = s.band !== "user";
    const hot = (b) => s.box === b;
    const bad = (b) => (b === "fdt" && m === "badfd" && i >= 4) || (b === "buf" && m === "badptr" && i >= 6);
    const box = (b, x, y, w, h, l1, l2) => {
      const stroke = bad(b) ? "var(--rubric)" : hot(b) ? "var(--rubric)" : "var(--ink)";
      const fill = bad(b) ? "var(--rubric-soft)" : hot(b) ? "var(--bone)" : "var(--bone-elevated)";
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${hot(b) ? 1.8 : 1}"/>
        ${T(x + 10, y + 20, l1, { size: 10, fill: "var(--slate)" })}
        ${T(x + 10, y + 40, l2, { bold: hot(b), fill: bad(b) ? "var(--rubric)" : "var(--ink)" })}`;
    };

    const appLine = i === 8 ? (m === "ok" ? "n = 64" : "n = -1, errno set") : `n = read(${fd}, buf, 64)`;
    const bufLine = m === "badptr" ? "kernel address" : i >= 6 ? "64 bytes copied" : "empty";
    const fdLine = m === "badfd" ? (i >= 4 ? "7 → none: -EBADF" : "7 → ?") : "3 → open file";
    const dataLine = skipped(5) ? "never reached" : i >= 5 ? "64 bytes found" : "waiting";

    const svg = `
      <svg viewBox="0 0 760 262" role="img" aria-label="User mode and kernel mode bands with the read syscall path">
        <defs>
          <marker id="os-01-01-syscall-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/>
          </marker>
        </defs>
        <rect x="8" y="8" width="744" height="118" fill="${userOn ? "var(--bone-elevated)" : "var(--bone-recessed)"}" stroke="${
      s.band === "user" ? "var(--rubric)" : "var(--rule-strong)"
    }" stroke-width="${s.band === "user" ? 1.6 : 1}"/>
        ${T(18, 26, "USER MODE", { size: 10, bold: true, fill: userOn ? "var(--rubric)" : "var(--slate)" })}
        <rect x="8" y="144" width="744" height="110" fill="${kernOn ? "var(--bone-elevated)" : "var(--bone-recessed)"}" stroke="${
      s.band === "kernel" ? "var(--rubric)" : "var(--rule-strong)"
    }" stroke-width="${s.band === "kernel" ? 1.6 : 1}"/>
        ${T(18, 162, "KERNEL MODE", { size: 10, bold: true, fill: kernOn ? "var(--rubric)" : "var(--slate)" })}

        ${box("app", 20, 36, 168, 52, "your code", appLine)}
        ${box("libc", 200, 36, 120, 52, "libc", "read() wrapper")}
        <rect x="332" y="34" width="190" height="84" fill="var(--bone)" stroke="var(--rule-strong)"/>
        ${T(342, 52, `rax = ${rax}`, { bold: i >= 7, fill: i >= 7 && m !== "ok" ? "var(--rubric)" : "var(--ink)" })}
        ${T(342, 70, `rdi = ${fd}`)}
        ${T(342, 88, m === "badptr" ? "rsi = 0xffffffff8100…" : `rsi = ${bufAddr}`)}
        ${T(342, 106, "rdx = 64")}
        ${box("buf", 534, 36, 206, 52, `buf @ ${bufAddr}`, bufLine)}

        ${box("entry", 20, 176, 124, 60, "entry point", "fixed address")}
        ${box("kstack", 156, 176, 132, 60, "kernel stack", i >= 2 ? "user regs saved" : "idle")}
        ${box("table", 300, 176, 136, 60, "syscall table", "[0] → sys_read")}
        ${box("fdt", 448, 176, 140, 60, "fd table", fdLine)}
        ${box("data", 600, 176, 140, 60, "page cache / SSD", dataLine)}

        ${
          i === 1
            ? `<path d="M260 88 L260 132 L82 132 L82 170" fill="none" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#os-01-01-syscall-arr)"/>
               ${T(268, 112, "syscall", { size: 10, bold: true, fill: "var(--rubric)" })}`
            : ""
        }
        ${
          i === 6 && m !== "badfd"
            ? `<path d="M670 176 L670 94" fill="none" stroke="var(--rubric)" stroke-width="1.6" ${
                m === "badptr" ? 'stroke-dasharray="4 3"' : ""
              } marker-end="url(#os-01-01-syscall-arr)"/>
               ${T(680, 140, m === "badptr" ? "refused" : "copy_to_user", { size: 10, bold: true, fill: "var(--rubric)" })}`
            : ""
        }
        ${
          i === 7
            ? `<path d="M222 176 L222 132 L260 132 L260 94" fill="none" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#os-01-01-syscall-arr)"/>
               ${T(272, 140, "sysret", { size: 10, bold: true, fill: "var(--rubric)" })}`
            : ""
        }
      </svg>`;

    const stepItems = TRAP_STEPS.map((_, k) => [k, `${k + 1}`, skipped(k)]);
    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.01A</span>
            <h4 class="lab-title">One read() Through the Syscall Door</h4>
          </div>
          ${detent("st", stepItems, i)}
        </div>
        <div class="lab-subbar">${detent("mode", TRAP_MODES, m)}</div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${i + 1} · ${s.band === "cross" ? "mode switch" : s.band}</span>
            <span>${esc(s.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${failed ? "is-bad" : i === 8 ? "is-ok" : ""}">${trapNote(m, i)}</div>
        </div>
        ${predictBar(
          "With <code>fd = 7</code>, the raw syscall leaves <code>-9</code> in <code>rax</code>. What does <code>read()</code> return to your code?",
          [
            ["m9", "-9"],
            ["m1", "-1, errno = 9"],
            ["zero", "0"],
          ],
          state.predicted,
          "m1",
          "The kernel reports errors as negative numbers; the libc wrapper converts that to the C convention: return <code>-1</code> and store <code>9</code> (<code>EBADF</code>) in the thread-local <code>errno</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        if (skipped(state.step)) state.step = 7;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "badfd";
        state.step = 8;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.01B — Trap overhead of writing 1 MB, by buffer size
   ========================================================================= */
const TOTAL_BYTES = 1000000;
const SYSCALL_NS = 100;
const BUFFERS = [
  { id: "1", bytes: 1, label: "1 B (write per byte)" },
  { id: "64", bytes: 64, label: "64 B" },
  { id: "4096", bytes: 4096, label: "4 KB (stdio)" },
  { id: "65536", bytes: 65536, label: "64 KB" },
];

function fmtNs(ns) {
  if (ns >= 1e8) return `${(ns / 1e9).toFixed(1)} s`;
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)} ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(1)} µs`;
  return `${ns} ns`;
}

registerWidget("os-01-01-batching", (root) => {
  const state = { buf: "1", predicted: null };

  function render() {
    const sel = BUFFERS.find((b) => b.id === state.buf);
    const calls = Math.ceil(TOTAL_BYTES / sel.bytes);
    const ns = calls * SYSCALL_NS;

    const rows = BUFFERS.map((b, k) => {
      const c = Math.ceil(TOTAL_BYTES / b.bytes);
      const w = Math.max(6, (Math.log10(c) / 6) * 460);
      const y = 22 + k * 40;
      const on = b.id === state.buf;
      return `
        ${T(16, y + 17, b.label, { size: 10.5, bold: on, fill: on ? "var(--rubric)" : "var(--ink-2)" })}
        <rect x="170" y="${y}" width="${w.toFixed(1)}" height="24" fill="${on ? "var(--rubric-soft)" : "var(--bone-recessed)"}" stroke="${
        on ? "var(--rubric)" : "var(--rule-strong)"
      }"/>
        ${T(178 + w, y + 17, `${c.toLocaleString("en-US")} calls · ${fmtNs(c * SYSCALL_NS)}`, {
          size: 10.5,
          fill: on ? "var(--ink)" : "var(--slate)",
        })}`;
    }).join("");

    const svg = `
      <svg viewBox="0 0 800 206" role="img" aria-label="Number of write syscalls on a log scale for each buffer size">
        ${rows}
        <line x1="170" y1="182" x2="630" y2="182" stroke="var(--rule-strong)"/>
        ${[0, 2, 4, 6]
          .map(
            (e) => `<line x1="${170 + (e / 6) * 460}" y1="178" x2="${170 + (e / 6) * 460}" y2="186" stroke="var(--rule-strong)"/>
            ${T(170 + (e / 6) * 460, 196, `10^${e}`, { size: 9, anchor: "middle", fill: "var(--slate)" })}`
          )
          .join("")}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.01B</span>
            <h4 class="lab-title">Batching Writes to Pay Fewer Traps</h4>
          </div>
          ${detent(
            "buf",
            BUFFERS.map((b) => [b.id, b.label]),
            state.buf
          )}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>⌈1,000,000 B ÷ ${sel.bytes.toLocaleString("en-US")} B⌉ = ${calls.toLocaleString("en-US")} write() × 100 ns</span>
            <span class="formula-result">≈ ${fmtNs(ns)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Bytes per write()</div><div class="readout-v">${sel.bytes.toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Traps</div><div class="readout-v">${calls.toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Trap overhead alone</div><div class="readout-v ${
              ns >= 1e8 ? "is-bad" : ns >= 1e6 ? "is-warn" : "is-ok"
            }">${fmtNs(ns)}</div></div>
          </div>
          <div class="plate-note">The bar axis is logarithmic. Each <code>write</code> pays about 100 ns of mode switch, register save and entry checks no matter how many bytes it moves, so the cost scales with the number of calls, not the number of bytes.</div>
        </div>
        ${predictBar(
          "A syscall costs about 100 ns. Writing 1 MB one byte at a time spends how long on traps alone?",
          [
            ["us", "≈ 100 µs"],
            ["s01", "≈ 0.1 s"],
            ["s10", "≈ 10 s"],
          ],
          state.predicted,
          "s01",
          "1,000,000 calls × 100 ns = 0.1 s. A 4 KB stdio buffer turns that into 245 calls, about 25 µs."
        )}
      </div>`;

    root.querySelectorAll("[data-buf]").forEach((b) =>
      b.addEventListener("click", () => {
        state.buf = b.dataset.buf;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.buf = "1";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.01C — Context switch: same process vs another process
   ========================================================================= */
const SWITCH_STEPS = ["1. Save outgoing", "2. Page-table root", "3. Restore incoming"];
const SWITCH_RATES = [1000, 10000, 100000];

registerWidget("os-01-01-ctxswitch", (root) => {
  const state = { other: true, step: 0, rate: 10000, predicted: null };

  function render() {
    const st = state.step;
    const other = state.other;
    const inName = other ? "B1 (process B)" : "T2 (process A)";
    const cr3 = other && st >= 1 ? "B" : "A";
    const flushed = other && st >= 1;
    const running = st >= 2 ? (other ? "B1" : "T2") : st === 0 ? "kernel (saving T1)" : "kernel";
    const regs = st >= 2 ? (other ? "B1's registers" : "T2's registers") : st === 0 ? "T1's, being saved" : "T1's saved";

    const tlb = [0, 1, 2, 3]
      .map((k) => {
        const x = 296 + k * 52;
        const warmB = other && st >= 2 && k === 0;
        const label = flushed ? (warmB ? "B ✱" : "—") : "A";
        const fill = flushed ? (warmB ? "var(--warn-soft)" : "var(--bone-recessed)") : "var(--ok-soft)";
        return `<rect x="${x}" y="160" width="46" height="28" fill="${fill}" stroke="var(--rule-strong)"/>
          ${T(x + 23, 178, label, { size: 10.5, anchor: "middle", fill: flushed && !warmB ? "var(--slate)" : "var(--ink)" })}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 760 214" role="img" aria-label="Outgoing thread, CPU core with CR3 and TLB, incoming thread">
        <defs>
          <marker id="os-01-01-ctxswitch-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/>
          </marker>
        </defs>
        <rect x="16" y="40" width="220" height="84" fill="var(--bone-elevated)" stroke="${st === 0 ? "var(--rubric)" : "var(--ink)"}" stroke-width="${
      st === 0 ? 1.8 : 1
    }"/>
        ${T(28, 60, "outgoing", { size: 10, fill: "var(--slate)" })}
        ${T(28, 82, "T1 (process A)", { bold: true })}
        ${T(28, 104, "regs + IP → kernel bookkeeping", { size: 10, fill: "var(--ink-2)" })}

        <rect x="280" y="16" width="232" height="186" fill="var(--bone-elevated)" stroke="var(--ink)"/>
        ${T(292, 36, "CPU core", { size: 10, bold: true, fill: "var(--slate)" })}
        ${T(292, 60, `running: ${running}`)}
        ${T(292, 82, `regs: ${regs}`)}
        <rect x="290" y="96" width="212" height="30" fill="${st === 1 && other ? "var(--rubric-soft)" : "var(--bone)"}" stroke="${
      st === 1 ? "var(--rubric)" : "var(--rule-strong)"
    }"/>
        ${T(300, 116, `CR3 = ${cr3}'s page-table root`, { bold: st === 1, fill: st === 1 && other ? "var(--rubric)" : "var(--ink)" })}
        ${T(292, 150, flushed ? "TLB: flushed" : "TLB: A's translations", { size: 10, fill: "var(--slate)" })}
        ${tlb}

        <rect x="556" y="40" width="190" height="84" fill="var(--bone-elevated)" stroke="${st === 2 ? "var(--rubric)" : "var(--ink)"}" stroke-width="${
      st === 2 ? 1.8 : 1
    }"/>
        ${T(568, 60, "incoming", { size: 10, fill: "var(--slate)" })}
        ${T(568, 82, inName, { bold: true })}
        ${T(568, 104, st >= 2 ? "regs restored, IP jumped" : "waiting", { size: 10, fill: "var(--ink-2)" })}

        ${
          st === 0
            ? `<path d="M236 82 L272 82" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#os-01-01-ctxswitch-arr)"/>`
            : st === 2
            ? `<path d="M556 82 L520 82" stroke="var(--rubric)" stroke-width="1.6" marker-end="url(#os-01-01-ctxswitch-arr)"/>`
            : ""
        }
      </svg>`;

    const notes = [
      "The kernel saves T1's registers and instruction pointer into T1's kernel bookkeeping.",
      other
        ? "B1 lives in another address space, so the kernel loads B's page-table root into CR3. Without hardware tags the TLB's entries belong to A and must be flushed."
        : "T2 shares A's address space, so CR3 doesn't change and the TLB's translations stay valid. This step is skipped.",
      other
        ? "B1 resumes with an empty TLB and caches full of A's data. Each early access misses and refills (✱): that indirect cost is larger than the direct 1–5 µs."
        : "T2 resumes with a warm TLB. Its caches may still hold T1's data, but no translations were thrown away.",
    ];

    const lo = state.rate * 1;
    const hi = state.rate * 5;
    const pct = (us) => `${((us / 1e6) * 100).toFixed(1).replace(/\.0$/, "")}%`;
    const ms = (us) => `${(us / 1000).toFixed(0)} ms`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.01C</span>
            <h4 class="lab-title">What a Context Switch Changes</h4>
          </div>
          ${detent(
            "other",
            [
              ["0", "Thread → thread, same process"],
              ["1", "Process A → process B"],
            ],
            other ? "1" : "0"
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "st",
            SWITCH_STEPS.map((l, k) => [k, l]),
            st
          )}
          ${detent(
            "rate",
            SWITCH_RATES.map((r) => [r, `${r.toLocaleString("en-US")} switches/s`]),
            state.rate
          )}
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${st === 1 && !other ? "is-ok" : st === 2 && other ? "is-warn" : ""}">${esc(notes[st])}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Switches per core</div><div class="readout-v">${state.rate.toLocaleString("en-US")} / s</div></div>
            <div class="readout-cell"><div class="readout-k">Direct cost (1–5 µs each)</div><div class="readout-v">${ms(lo)}–${ms(hi)} per s</div></div>
            <div class="readout-cell"><div class="readout-k">Share of the core</div><div class="readout-v ${
              hi >= 1e5 ? "is-bad" : hi >= 5e4 ? "is-warn" : "is-ok"
            }">${pct(lo)}–${pct(hi)}</div></div>
          </div>
        </div>
        ${predictBar(
          "T1 hands the core to T2, a thread of the same process. Must the TLB be flushed?",
          [
            ["yes", "Yes, every switch"],
            ["no", "No, same page tables"],
          ],
          state.predicted,
          "no",
          "Both threads use one address space, so CR3 keeps the same page-table root and the cached translations stay correct."
        )}
      </div>`;

    root.querySelectorAll("[data-other]").forEach((b) =>
      b.addEventListener("click", () => {
        state.other = b.dataset.other === "1";
        render();
      })
    );
    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-rate]").forEach((b) =>
      b.addEventListener("click", () => {
        state.rate = Number(b.dataset.rate);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.other = false;
        state.step = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.02A — fork, dup2, execve: the child's fd table for ls > out.txt
   ========================================================================= */
const SHELL_STEPS = [
  { label: "fork()", code: "pid_t pid = fork();" },
  { label: "open", code: "int fd = open(\"out.txt\", O_WRONLY|O_CREAT|O_TRUNC, 0644);  // 3" },
  { label: "dup2", code: "dup2(fd, 1);" },
  { label: "close", code: "close(fd);" },
  { label: "execve", code: "execve(\"/bin/ls\", argv, envp);" },
  { label: "ls writes", code: "ls: write(1, listing, n)" },
  { label: "exit(0)", code: "ls: exit(0)" },
  { label: "waitpid", code: "waitpid(pid, &status, 0);" },
];

registerWidget("os-01-02-forkexec", (root) => {
  const state = { step: 0, skipDup: false, noWait: false, predicted: null };

  function fdTable(st) {
    if (st >= 6) return [null, null, null, null];
    const t = ["term", "term", "term", null];
    if (st >= 1) t[3] = "file";
    if (st >= 2 && !state.skipDup) t[1] = "file";
    if (st >= 3) t[3] = null;
    return t;
  }

  function render() {
    const st = state.step;
    const fds = fdTable(st);
    const isLs = st >= 4;
    const zombie = st === 6 || (st === 7 && state.noWait);
    const reaped = st === 7 && !state.noWait;
    const changed = { 1: [3], 2: [1], 3: [3] }[st] || [];
    const lsOut = st >= 5 ? (state.skipDup ? "terminal" : "out.txt") : null;

    const childTitle = reaped ? "child: reaped" : zombie ? "child: Z (zombie)" : isLs ? "child: ls" : "child: shell copy";
    const childLine = reaped ? "PID and status freed" : zombie ? "keeps PID + status 0" : isLs ? "same PID, new program" : "fork() returned 0";
    const parentLine =
      st === 7 ? (state.noWait ? "never calls waitpid" : "waitpid: status 0") : st >= 1 ? "waitpid: blocked" : "fork() returned PID";

    const rows = [0, 1, 2, 3]
      .map((k) => {
        const y = 108 + k * 30;
        const tgt = fds[k];
        const hl = changed.includes(k);
        const txt = tgt === "term" ? "terminal" : tgt === "file" ? "out.txt" : "—";
        return `<rect x="270" y="${y}" width="170" height="30" fill="${hl ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${
          hl ? "var(--rubric)" : "var(--rule-strong)"
        }"/>
          ${T(280, y + 20, `fd ${k}`, { size: 10.5, fill: "var(--slate)" })}
          ${T(330, y + 20, txt, { bold: hl, fill: tgt ? "var(--ink)" : "var(--slate)" })}
          ${
            tgt
              ? `<path d="M440 ${y + 15} L${tgt === "term" ? "556 96" : "556 196"}" fill="none" stroke="${
                  hl ? "var(--rubric)" : "var(--slate)"
                }" stroke-width="${hl ? 1.6 : 1}" marker-end="url(#${hl ? "os-01-02-forkexec-arr" : "os-01-02-forkexec-arr2"})"/>`
              : ""
          }`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 760 252" role="img" aria-label="Parent and child processes, the child's fd table, and the open files it points at">
        <defs>
          <marker id="os-01-02-forkexec-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/>
          </marker>
          <marker id="os-01-02-forkexec-arr2" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.3"/>
          </marker>
        </defs>
        <rect x="16" y="16" width="220" height="64" fill="var(--bone-elevated)" stroke="var(--ink)"/>
        ${T(28, 38, "parent: shell", { bold: true })}
        ${T(28, 62, parentLine, { size: 10.5, fill: st === 7 && state.noWait ? "var(--rubric)" : "var(--ink-2)" })}

        <rect x="16" y="108" width="220" height="64" fill="${zombie ? "var(--warn-soft)" : "var(--bone-elevated)"}" stroke="${
      zombie ? "var(--warn)" : reaped ? "var(--slate)" : "var(--ink)"
    }" ${reaped ? 'stroke-dasharray="4 3"' : ""}/>
        ${T(28, 130, childTitle, { bold: true, fill: reaped ? "var(--slate)" : "var(--ink)" })}
        ${T(28, 154, childLine, { size: 10.5, fill: "var(--ink-2)" })}
        <path d="M126 80 L126 108" stroke="var(--rule-strong)" stroke-dasharray="3 3"/>

        ${T(270, 98, "child's fd table", { size: 10, bold: true, fill: "var(--slate)" })}
        ${rows}
        ${st >= 6 ? T(355, 244, "closed at exit", { size: 10, anchor: "middle", fill: "var(--slate)" }) : ""}

        <rect x="560" y="72" width="184" height="48" fill="${lsOut === "terminal" ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="var(--ink)"/>
        ${T(572, 92, "terminal", { bold: true })}
        ${T(572, 110, lsOut === "terminal" ? "ls output lands here" : "tty", { size: 10, fill: "var(--ink-2)" })}
        <rect x="560" y="172" width="184" height="48" fill="${st >= 1 ? (lsOut === "out.txt" ? "var(--ok-soft)" : "var(--bone-elevated)") : "var(--bone)"}" stroke="${
      st >= 1 ? "var(--ink)" : "var(--rule)"
    }" ${st >= 1 ? "" : 'stroke-dasharray="4 3"'}/>
        ${T(572, 192, "out.txt", { bold: true, fill: st >= 1 ? "var(--ink)" : "var(--slate)" })}
        ${T(572, 210, lsOut === "out.txt" ? "ls output lands here" : st >= 1 ? "open file, empty" : "not opened", {
          size: 10,
          fill: "var(--ink-2)",
        })}
      </svg>`;

    const notes = [
      ["The child is a copy of the shell, including its fd table: 0, 1 and 2 all name the terminal. <code>fork</code> returned 0 here and the child's PID in the parent.", ""],
      ["<code>open</code> takes the lowest free number, 3, for <code>out.txt</code>.", ""],
      state.skipDup
        ? ["Skipped: fd 1 still names the terminal.", "is-warn"]
        : ["<code>dup2(3, 1)</code> makes fd 1 name the same open file as fd 3.", ""],
      ["<code>close(3)</code> drops the extra name. fd 1 keeps <code>out.txt</code> open.", ""],
      ["<code>execve</code> replaces code, heap and stack but keeps the PID and the open descriptors.", "is-ok"],
      state.skipDup
        ? ["<code>ls</code> writes to fd 1 as always, and the listing goes to the terminal. <code>out.txt</code> stays empty.", "is-bad"]
        : ["<code>ls</code> writes to fd 1 as always, and the bytes go to <code>out.txt</code>. It never learns a file was involved.", "is-ok"],
      ["Memory and descriptors are freed at once. The kernel keeps a small record, PID and exit status, until the parent collects it.", "is-warn"],
      state.noWait
        ? ["The zombie stays in the process table. One leaked entry per child; after enough of them <code>fork</code> fails with <code>EAGAIN</code>.", "is-bad"]
        : ["<code>waitpid</code> collects status 0 and the kernel frees the last record.", "is-ok"],
    ][st];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.02A</span>
            <h4 class="lab-title">fork, dup2, execve: Running ls &gt; out.txt</h4>
          </div>
          ${detent(
            "st",
            SHELL_STEPS.map((s, k) => [k, `${k + 1}. ${s.label}`]),
            st
          )}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            <label class="lab-toggle"><input type="checkbox" data-opt="skipDup" ${state.skipDup ? "checked" : ""}>Skip dup2(fd, 1)</label>
            <label class="lab-toggle"><input type="checkbox" data-opt="noWait" ${state.noWait ? "checked" : ""}>Parent never calls waitpid</label>
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${st + 1}</span>
            <span>${esc(st === 2 && state.skipDup ? "// dup2(fd, 1);  skipped" : SHELL_STEPS[st].code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${notes[1]}">${notes[0]}</div>
        </div>
        ${predictBar(
          "After <code>execve(\"/bin/ls\", ...)</code>, where does the child's fd 1 point?",
          [
            ["term", "The terminal"],
            ["file", "out.txt"],
            ["closed", "Closed by exec"],
          ],
          state.predicted,
          "file",
          "<code>execve</code> keeps open descriptors, so the <code>dup2</code> done between <code>fork</code> and <code>exec</code> survives and <code>ls</code> writes into <code>out.txt</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-opt]").forEach((el) =>
      el.addEventListener("change", (e) => {
        state[el.dataset.opt] = e.target.checked;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.skipDup = false;
        state.step = 4;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.02B — printf in a SIGTERM handler vs setting a flag
   ========================================================================= */
const SIG_STEPS = ["t0", "t1", "t2", "t3"];

function sigRows(flag) {
  return [
    { main: "malloc() takes lock", handler: "—", owner: "main", note: "The main thread is inside <code>malloc</code> and holds the allocator's internal lock." },
    { main: "diverted to handler", handler: "starts", owner: "main", note: "<code>SIGTERM</code> arrives. On the next return to user mode the kernel resumes the thread inside the handler, between two arbitrary instructions of <code>malloc</code>." },
    flag
      ? { main: "suspended under handler", handler: "stop = 1; return", owner: "main", note: "The handler only stores to a <code>volatile sig_atomic_t</code> flag, which takes no lock, and returns." }
      : { main: "suspended under handler", handler: "printf → malloc → lock?", owner: "main", wait: true, note: "<code>printf</code> calls <code>malloc</code> for a buffer, which tries to take the lock the same thread already holds." },
    flag
      ? { main: "malloc finishes, unlocks", handler: "done", owner: "free", note: "<code>malloc</code> finishes and releases the lock. The main loop sees <code>stop == 1</code> and shuts down with ordinary code.", cls: "is-ok" }
      : { main: "stuck under handler", handler: "waits forever", owner: "main", wait: true, note: "The process hangs during shutdown. Only async-signal-safe calls (<code>write</code>, <code>_exit</code>, setting a flag) belong in a handler.", cls: "is-bad" },
  ];
}

registerWidget("os-01-02-sighandler", (root) => {
  const state = { flag: false, step: 0, predicted: null };

  function render() {
    const rows = sigRows(state.flag);
    const st = state.step;
    const cells = rows
      .map((r, k) => {
        const x = 96 + k * 166;
        const on = k === st;
        const shown = k <= st;
        const cell = (y, txt, bad) =>
          `<rect x="${x}" y="${y}" width="160" height="40" fill="${!shown ? "var(--bone)" : bad ? "var(--rubric-soft)" : on ? "var(--bone-elevated)" : "var(--bone-recessed)"}" stroke="${
            on ? "var(--rubric)" : "var(--rule-strong)"
          }" stroke-width="${on ? 1.6 : 1}"/>
          ${shown ? T(x + 8, y + 24, txt, { size: 9.5, fill: bad ? "var(--rubric)" : "var(--ink)" }) : ""}`;
        return `${T(x + 80, 26, SIG_STEPS[k], { size: 10.5, bold: on, anchor: "middle", fill: on ? "var(--rubric)" : "var(--slate)" })}
          ${cell(38, r.main, r.wait && k === 3)}
          ${cell(92, r.handler, r.wait)}`;
      })
      .join("");
    const owner = rows[st].owner;

    const svg = `
      <svg viewBox="0 0 770 196" role="img" aria-label="Main thread and handler lanes over four instants, with the allocator lock owner">
        ${T(12, 62, "main", { size: 10.5, bold: true, fill: "var(--slate)" })}
        ${T(12, 116, "handler", { size: 10.5, bold: true, fill: "var(--slate)" })}
        ${cells}
        <rect x="96" y="148" width="326" height="36" fill="${owner === "free" ? "var(--ok-soft)" : rows[st].wait ? "var(--rubric-soft)" : "var(--bone-elevated)"}" stroke="${
      owner === "free" ? "var(--ok)" : rows[st].wait ? "var(--rubric)" : "var(--rule-strong)"
    }"/>
        ${T(108, 171, owner === "free" ? "allocator lock: free" : "allocator lock: held by main thread", { size: 10.5, bold: true })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.02B</span>
            <h4 class="lab-title">A SIGTERM Handler That Hangs the Process</h4>
          </div>
          ${detent(
            "flag",
            [
              ["0", "Handler calls printf"],
              ["1", "Handler sets a flag"],
            ],
            state.flag ? "1" : "0"
          )}
        </div>
        <div class="lab-subbar">${detent(
          "st",
          SIG_STEPS.map((l, k) => [k, l]),
          st
        )}</div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${rows[st].cls || ""}">${rows[st].note}</div>
        </div>
        ${predictBar(
          "At t2 the handler's <code>printf</code> needs the allocator lock. What happens next?",
          [
            ["brief", "It waits briefly, then runs"],
            ["hang", "The process hangs"],
            ["defer", "The kernel defers the signal"],
          ],
          state.predicted,
          "hang",
          "The lock's owner is the same thread, now stuck in the handler. It can't release the lock until the handler returns, and the handler can't return until it gets the lock."
        )}
      </div>`;

    root.querySelectorAll("[data-flag]").forEach((b) =>
      b.addEventListener("click", () => {
        state.flag = b.dataset.flag === "1";
        render();
      })
    );
    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.flag = false;
        state.step = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.02C — CFS virtual runtime, slice by slice
   ========================================================================= */
const SLICE_MS = 4;
const MAX_SLICES = 12;
const WEIGHTS = { 0: 1024, 5: 335 };

function cfsTrace(niceB) {
  const wB = WEIGHTS[niceB];
  let a = 0;
  let b = 0;
  const out = [{ pick: null, a, b }];
  for (let k = 0; k < MAX_SLICES; k++) {
    const pick = a <= b ? "A" : "B";
    if (pick === "A") a += SLICE_MS;
    else b += (SLICE_MS * 1024) / wB;
    out.push({ pick, a, b });
  }
  return out;
}

registerWidget("os-01-02-vruntime", (root) => {
  const state = { niceB: 5, slice: 0, predicted: null };

  function render() {
    const tr = cfsTrace(state.niceB);
    const n = state.slice;
    const cur = tr[n];
    const ranA = tr.slice(1, n + 1).filter((r) => r.pick === "A").length;
    const ranB = n - ranA;
    const scale = 560 / 40;
    const next = cur.a <= cur.b ? "A" : "B";
    const f = (v) => v.toFixed(2);

    const timeline = tr
      .slice(1)
      .map((r, k) => {
        const x = 120 + k * 50;
        const done = k < n;
        return `<rect x="${x}" y="150" width="46" height="30" fill="${
          !done ? "var(--bone)" : r.pick === "B" ? "var(--rubric-soft)" : "var(--bone-recessed)"
        }" stroke="${k === n - 1 ? "var(--rubric)" : "var(--rule-strong)"}" stroke-width="${k === n - 1 ? 1.6 : 1}"/>
        ${done ? T(x + 23, 170, r.pick, { size: 11, bold: true, anchor: "middle", fill: r.pick === "B" ? "var(--rubric)" : "var(--ink)" }) : ""}`;
      })
      .join("");

    const bar = (y, label, v, nice, isNext) => `
      ${T(16, y + 17, `${label} · nice ${nice}`, { size: 10.5, bold: true })}
      <rect x="120" y="${y}" width="${Math.max(1, v * scale).toFixed(1)}" height="26" fill="${isNext ? "var(--ok-soft)" : "var(--bone-recessed)"}" stroke="${
      isNext ? "var(--ok)" : "var(--rule-strong)"
    }"/>
      ${T(128 + v * scale, y + 18, `${f(v)}${isNext ? "  ← smallest" : ""}`, { size: 10.5, fill: isNext ? "var(--ok)" : "var(--ink-2)" })}`;

    const svg = `
      <svg viewBox="0 0 780 196" role="img" aria-label="Virtual runtime bars for threads A and B, and the slice timeline">
        ${T(120, 18, "vruntime (ms, weighted)", { size: 10, fill: "var(--slate)" })}
        ${bar(30, "A", cur.a, 0, next === "A")}
        ${bar(74, "B", cur.b, state.niceB, next === "B")}
        ${T(16, 138, "slice", { size: 10, fill: "var(--slate)" })}
        ${T(16, 170, "ran", { size: 10.5, bold: true, fill: "var(--slate)" })}
        ${tr
          .slice(1)
          .map((_, k) => T(143 + k * 50, 138, String(k + 1), { size: 9.5, anchor: "middle", fill: "var(--slate)" }))
          .join("")}
        ${timeline}
      </svg>`;

    const incB = (SLICE_MS * 1024) / WEIGHTS[state.niceB];
    const share = n ? `${Math.round((ranA / n) * 100)}% / ${Math.round((ranB / n) * 100)}%` : "—";
    const note =
      n === 0
        ? "Both start at 0.0. On a tie the scheduler picks A."
        : `Slice ${n} ran ${cur.pick} for 4 ms. ${
            cur.pick === "A" ? "A's vruntime grows by 4.00." : `B's vruntime grows by 4 × 1024 / ${WEIGHTS[state.niceB]} = ${f(incB)}.`
          } Next pick: ${next}, the smaller value.`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.02C</span>
            <h4 class="lab-title">Always Run the Smallest vruntime</h4>
          </div>
          ${detent(
            "nice",
            [
              [5, "B nice 5 (weight 335)"],
              [0, "B nice 0 (weight 1024)"],
            ],
            state.niceB
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "nav",
            [
              ["prev", "Prev", n === 0],
              ["next", "Next slice", n === MAX_SLICES],
              ["reset", "Reset"],
            ],
            ""
          )}
          <span class="lab-toggle">slice ${n} / ${MAX_SLICES}</span>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>Δvruntime = 4 ms × 1024 / weight</span>
            <span class="formula-result">A +4.00 · B +${f(incB)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note">${esc(note)}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">CPU time A / B</div><div class="readout-v">${ranA * SLICE_MS} ms / ${ranB * SLICE_MS} ms</div></div>
            <div class="readout-cell"><div class="readout-k">Share so far A / B</div><div class="readout-v">${share}</div></div>
            <div class="readout-cell"><div class="readout-k">Long-run share A</div><div class="readout-v">1024 / (1024 + ${WEIGHTS[state.niceB]}) ≈ ${Math.round(
      (1024 / (1024 + WEIGHTS[state.niceB])) * 100
    )}%</div></div>
          </div>
        </div>
        ${predictBar(
          "B is nice 5. After slice 3, A = 8.00 and B = 12.23. Who runs slice 4?",
          [
            ["A", "A"],
            ["B", "B"],
          ],
          state.predicted,
          "A",
          "The scheduler always runs the smallest vruntime. B's grows about 3× faster per real millisecond, so A runs slices 3, 4 and 5 before B's turn comes back."
        )}
      </div>`;

    root.querySelectorAll("[data-nice]").forEach((b) =>
      b.addEventListener("click", () => {
        state.niceB = Number(b.dataset.nice);
        render();
      })
    );
    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.nav;
        if (a === "prev") state.slice = Math.max(0, state.slice - 1);
        else if (a === "next") state.slice = Math.min(MAX_SLICES, state.slice + 1);
        else state.slice = 0;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.niceB = 5;
        state.slice = 4;
        render();
      })
    );
  }

  render();
});

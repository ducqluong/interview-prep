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

const R = (x, y, w, h, o = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${
    o.sw || 1
  }"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>`;

function wire(id, x1, y1, x2, y2, hot) {
  return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${hot ? "var(--rubric)" : "var(--slate)"}" stroke-width="${hot ? 1.6 : 1}" marker-end="url(#${id}${
    hot ? "" : "-dim"
  })"/>`;
}

function markers(id) {
  return `<defs>
    <marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--rubric)" stroke-width="1.5"/></marker>
    <marker id="${id}-dim" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="var(--slate)" stroke-width="1.3"/></marker>
  </defs>`;
}

/* =========================================================================
   Plate 04.05B — fd table → open file description → inode, across fork
   ========================================================================= */
const FD_STEPS = [
  { code: "int a = open(\"data.bin\", O_RDONLY);  // 3", offA: 0, offB: null, child: false, hot: "p3", note: "<code>open</code> creates open file description A with offset 0, and fd 3 in the parent's table points at it." },
  { code: "int b = open(\"data.bin\", O_RDONLY);  // 4", offA: 0, offB: 0, child: false, hot: "p4", note: "A second <code>open</code> of the same file creates a second description, B, with its own offset. Both point at inode 812." },
  { code: "read(a, buf, 4096);", offA: 4096, offB: 0, child: false, hot: "A", note: "The offset lives in the description, not the fd: A moves to 4096 and B stays at 0. The two fds have independent offsets." },
  { code: "pid_t pid = fork();", offA: 4096, offB: 0, child: true, hot: "child", note: "<code>fork</code> copies only the descriptor table. Child fd 3 points at the same description A, so the child shares the parent's offset." },
  { code: "child: read(3, buf, 100);", offA: 4196, offB: 0, child: true, hot: "c3", note: "The child's read advances the shared description A from 4096 to 4196." },
  { code: "parent: read(3, buf, 100);", offA: 4296, offB: 0, child: true, hot: "p3", note: "The parent's read starts at 4196, where the child left off, and moves A to 4296. Shell redirection relies on this sharing." },
];

registerWidget("os-03-01-fdtables", (root) => {
  const state = { step: 0, predicted: null };

  function render() {
    const s = FD_STEPS[state.step];
    const id = "os-03-01-fdtables-arr";
    const fdRow = (x, y, label, exists, hot) =>
      exists
        ? `${R(x, y, 130, 30, { fill: hot ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: hot ? "var(--rubric)" : "var(--ink)" })}${T(x + 12, y + 20, label, {
            bold: hot,
          })}`
        : `${R(x, y, 130, 30, { fill: "var(--bone)", stroke: "var(--rule)", dash: true })}${T(x + 12, y + 20, `${label} —`, { fill: "var(--slate)" })}`;
    const ofd = (y, name, off, hot) =>
      off === null
        ? `${R(300, y, 220, 62, { fill: "var(--bone)", stroke: "var(--rule)", dash: true })}${T(312, y + 36, `description ${name}: none`, { size: 10.5, fill: "var(--slate)" })}`
        : `${R(300, y, 220, 62, { fill: hot ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: hot ? "var(--rubric)" : "var(--ink)", sw: hot ? 1.6 : 1 })}
           ${T(312, y + 22, `open file description ${name}`, { size: 10, fill: "var(--slate)" })}
           ${T(312, y + 46, `offset ${off} · O_RDONLY`, { bold: true, fill: hot ? "var(--rubric)" : "var(--ink)" })}`;
    const st = state.step;
    const aHot = st === 0 || st === 2 || st === 4 || st === 5;

    const svg = `
      <svg viewBox="0 0 780 252" role="img" aria-label="Parent and child fd tables, open file descriptions A and B, inode 812">
        ${markers(id)}
        ${T(16, 22, "parent fd table", { size: 10, bold: true, fill: "var(--slate)" })}
        ${fdRow(16, 32, "fd 3", true, s.hot === "p3")}
        ${fdRow(16, 70, "fd 4", st >= 1, s.hot === "p4")}
        ${T(16, 142, "child fd table", { size: 10, bold: true, fill: "var(--slate)" })}
        ${fdRow(16, 152, "fd 3", s.child, s.hot === "child" || s.hot === "c3")}
        ${fdRow(16, 190, "fd 4", s.child, s.hot === "child")}
        ${ofd(36, "A", s.offA, aHot)}
        ${ofd(150, "B", s.offB, st === 1)}
        ${R(600, 96, 164, 62, { stroke: "var(--ink)" })}
        ${T(612, 120, "inode 812", { bold: true })}
        ${T(612, 142, "data.bin", { size: 10.5, fill: "var(--ink-2)" })}
        ${wire(id, 146, 47, 294, 62, s.hot === "p3")}
        ${st >= 1 ? wire(id, 146, 85, 294, 176, s.hot === "p4") : ""}
        ${s.child ? wire(id, 146, 167, 294, 80, s.hot === "child" || s.hot === "c3") : ""}
        ${s.child ? wire(id, 146, 205, 294, 194, s.hot === "child") : ""}
        ${wire(id, 520, 67, 594, 118, false)}
        ${st >= 1 ? wire(id, 520, 181, 594, 138, false) : ""}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.05B</span>
            <h4 class="lab-title">Where the File Offset Lives</h4>
          </div>
          ${detent(
            "st",
            FD_STEPS.map((_, k) => [k, `Step ${k + 1}`]),
            st
          )}
        </div>
        <div class="lab-body">
          <div class="active-code-strip">
            <span class="step-badge">Step ${st + 1}</span>
            <span>${esc(s.code)}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${st === 5 ? "is-warn" : ""}">${s.note}</div>
        </div>
        ${predictBar(
          "After <code>fork</code>, the child reads 100 bytes from fd 3. Where does the parent's next read from fd 3 start?",
          [
            ["0", "0"],
            ["4096", "4096"],
            ["4196", "4196"],
          ],
          state.predicted,
          "4196",
          "<code>fork</code> copies descriptors, not descriptions. Both fd 3s point at description A, so they share one offset, which the child moved from 4096 to 4196."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.step = 5;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.05A — rm on an open file: link count and open count
   ========================================================================= */
const UNLINK_STEPS = ["1. App writes huge.log", "2. rm huge.log", "3. : > /proc/4242/fd/4", "4. Restart app"];

registerWidget("os-03-01-unlink", (root) => {
  const state = { step: 0, hardLink: false, predicted: null };

  function render() {
    const st = state.step;
    const links = (st >= 1 ? 0 : 1) + (state.hardLink ? 1 : 0);
    const open = st >= 3 ? 0 : 1;
    const alive = links > 0 || open > 0;
    const sizeGB = !alive ? 0 : st >= 2 ? 0 : 10;
    const used = 82 + sizeGB;
    const id = "os-03-01-unlink-arr";

    const svg = `
      <svg viewBox="0 0 780 232" role="img" aria-label="Directory rows, the app's fd 4, inode 812, and disk usage">
        ${markers(id)}
        ${R(16, 20, 240, 104, { stroke: "var(--ink)" })}
        ${T(28, 40, "dir /var/log/app", { size: 10, bold: true, fill: "var(--slate)" })}
        ${R(26, 50, 220, 28, { fill: st >= 1 ? "var(--bone)" : "var(--bone-elevated)", stroke: st >= 1 ? "var(--rule)" : "var(--ink)", dash: st >= 1 })}
        ${T(36, 69, st >= 1 ? "huge.log (row removed)" : "huge.log → 812", { size: 10.5, fill: st >= 1 ? "var(--slate)" : "var(--ink)" })}
        ${
          state.hardLink
            ? `${R(26, 86, 220, 28)}${T(36, 105, "keep.log → 812", { size: 10.5 })}`
            : ""
        }
        ${R(16, 146, 240, 66, { fill: open ? "var(--bone-elevated)" : "var(--bone)", stroke: open ? "var(--ink)" : "var(--rule)", dash: !open })}
        ${T(28, 168, st >= 3 ? "app restarted" : "app (PID 4242)", { size: 10, bold: true, fill: "var(--slate)" })}
        ${T(28, 194, open ? "fd 4 → inode 812" : "fd 4 closed", { size: 10.5, fill: open ? "var(--ink)" : "var(--slate)" })}

        ${R(340, 60, 200, 110, {
          fill: alive ? (links === 0 ? "var(--warn-soft)" : "var(--bone-elevated)") : "var(--bone)",
          stroke: alive ? (links === 0 ? "var(--warn)" : "var(--ink)") : "var(--rule)",
          dash: !alive,
          sw: 1.3,
        })}
        ${T(352, 82, alive ? "inode 812" : "inode 812: freed", { bold: true, fill: alive ? "var(--ink)" : "var(--slate)" })}
        ${T(352, 106, `link count ${links}`, { size: 10.5, fill: links ? "var(--ink)" : "var(--rubric)" })}
        ${T(352, 128, `open fds ${open}`, { size: 10.5, fill: open ? "var(--ink)" : "var(--slate)" })}
        ${T(352, 150, `size ${sizeGB === 10 ? "10.2G" : "0"}`, { size: 10.5 })}
        ${st === 0 ? wire(id, 246, 64, 334, 90, false) : ""}
        ${state.hardLink ? wire(id, 246, 100, 334, 110, false) : ""}
        ${open ? wire(id, 256, 180, 334, 150, st === 2) : ""}

        ${T(580, 50, "df /var (100G)", { size: 10, bold: true, fill: "var(--slate)" })}
        ${R(580, 60, 60, 150, { fill: "var(--bone)" })}
        ${R(580, 60 + 150 - used * 1.5, 60, used * 1.5, { fill: used > 90 ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: used > 90 ? "var(--rubric)" : "var(--ok)" })}
        ${T(652, 60 + 150 - used * 1.5 + 14, `${used}G used`, { bold: true })}
        ${T(652, 210, `${100 - used}G avail`, { size: 10.5, fill: "var(--ink-2)" })}
      </svg>`;

    const notes = [
      ["The name <code>huge.log</code> is one row in directory <code>/var/log/app</code>. The file itself is inode 812, held open by the app as fd 4.", ""],
      [
        state.hardLink
          ? "<code>unlink</code> removed one row; <code>keep.log</code> still names inode 812. Link count 1, so the data stays reachable by name."
          : "<code>unlink</code> removed the only row: link count 0. The app still holds fd 4, so the inode and its 10 GB stay allocated and keep growing. <code>lsof +L1</code> lists it as <code>(deleted)</code>.",
        state.hardLink ? "" : "is-bad",
      ],
      ["Truncating through the process's own descriptor drops the file to zero bytes. The inode is still alive, but its blocks are free.", "is-ok"],
      [
        alive
          ? "The open count is 0, but a name still points at the inode, so it survives."
          : "Both counts are zero, so the kernel frees the inode and its blocks.",
        "is-ok",
      ],
    ][st];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.05A</span>
            <h4 class="lab-title">Deleting a File That Doesn't Go Away</h4>
          </div>
          ${detent(
            "st",
            UNLINK_STEPS.map((l, k) => [k, l]),
            st
          )}
        </div>
        <div class="lab-subbar">
          <label class="lab-toggle"><input type="checkbox" data-hard ${state.hardLink ? "checked" : ""}>Hard link: ln huge.log keep.log</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${notes[1]}">${notes[0]}</div>
        </div>
        ${predictBar(
          "Right after <code>rm huge.log</code>, the app still has fd 4 open. What does <code>df</code> show for <code>/var</code>?",
          [
            ["92", "92G used"],
            ["82", "82G used"],
          ],
          state.predicted,
          "92",
          "The kernel frees an inode only when its link count and its open-descriptor count are both zero. The open fd keeps all 10 GB allocated."
        )}
      </div>`;

    root.querySelectorAll("[data-st]").forEach((b) =>
      b.addEventListener("click", () => {
        state.step = Number(b.dataset.st);
        render();
      })
    );
    root.querySelector("[data-hard]")?.addEventListener("change", (e) => {
      state.hardLink = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.hardLink = false;
        state.step = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.06B — Atomic file replacement, with a power cut at any step
   ========================================================================= */
const REPLACE_MODES = {
  full: { label: "All four steps", steps: ["write tmp", "fsync(tmp_fd)", "rename", "fsync(dir_fd)"] },
  skip2: { label: "Skip step 2", steps: ["write tmp", "rename", "fsync(dir_fd)"] },
  skip4: { label: "Skip step 4", steps: ["write tmp", "fsync(tmp_fd)", "rename"] },
  inplace: { label: "Write in place", steps: ["write half", "write rest"] },
};

function replaceState(mode, done) {
  const steps = REPLACE_MODES[mode].steps.slice(0, done);
  if (mode === "inplace") {
    return {
      items: [["config.json data", done ? "ram" : "disk"]],
      outcome: done ? ["A torn mix of old and new content", "is-bad"] : ["Old config.json, intact", "is-ok"],
    };
  }
  const wrote = steps.includes("write tmp");
  const tmpDur = steps.includes("fsync(tmp_fd)");
  const ren = steps.includes("rename");
  const renDur = steps.includes("fsync(dir_fd)");
  const items = [
    ["config.json → old inode", ren ? (renDur ? "gone" : "disk") : "disk"],
    ["tmp data (new bytes)", !wrote ? "none" : tmpDur ? "disk" : "ram"],
    ["row: config.json → new", !ren ? "none" : renDur ? "disk" : "ram"],
  ];
  let outcome;
  if (!ren) outcome = ["Old config.json, intact", "is-ok"];
  else if (!tmpDur) outcome = ["config.json exists with zero length", "is-bad"];
  else if (!renDur) outcome = ["Old config.json is back: the saved change is lost", "is-warn"];
  else outcome = ["New config.json, complete and durable", "is-ok"];
  return { items, outcome };
}

registerWidget("os-03-02-replace", (root) => {
  const state = { mode: "full", done: 0, crash: false, predicted: null };

  function render() {
    const m = REPLACE_MODES[state.mode];
    const done = Math.min(state.done, m.steps.length);
    const { items, outcome } = replaceState(state.mode, done);
    const crash = state.crash;

    const stepBoxes = m.steps
      .map((s, k) => {
        const x = 16 + k * 150;
        const ran = k < done;
        return `${R(x, 16, 140, 34, { fill: ran ? "var(--ok-soft)" : "var(--bone)", stroke: ran ? "var(--ok)" : "var(--rule)", dash: !ran })}
          ${T(x + 70, 38, s, { size: 10.5, bold: ran, anchor: "middle", fill: ran ? "var(--ink)" : "var(--slate)" })}`;
      })
      .join("");

    const col = (where, x, title) => {
      const rows = items.filter(([, w]) => w === where);
      const lost = crash && where === "ram";
      return `${R(x, 82, 300, 118, { fill: lost ? "var(--rubric-soft)" : "var(--bone-elevated)", stroke: lost ? "var(--rubric)" : "var(--ink)", dash: lost })}
        ${T(x + 12, 102, lost ? `${title}: lost in power cut` : title, { size: 10, bold: true, fill: lost ? "var(--rubric)" : "var(--slate)" })}
        ${rows
          .map(([nm], k) => `${R(x + 10, 112 + k * 28, 280, 24, { fill: "var(--bone)" })}${T(x + 20, 128 + k * 28, nm, { size: 10.5, fill: lost ? "var(--slate)" : "var(--ink)" })}`)
          .join("")}
        ${rows.length ? "" : T(x + 12, 132, "(nothing)", { size: 10.5, fill: "var(--slate)" })}`;
    };

    const svg = `
      <svg viewBox="0 0 780 212" role="img" aria-label="Replacement steps, what is dirty in RAM, and what is durable on disk">
        ${stepBoxes}
        ${col("ram", 16, "dirty in RAM")}
        ${col("disk", 340, "durable on disk")}
      </svg>`;

    const crashNote = crash
      ? `After reboot, worst case: ${esc(outcome[0])}.${
          outcome[0].startsWith("config.json exists")
            ? " The filesystem may persist the rename before the data it points at."
            : outcome[0].startsWith("Old config.json is back")
            ? " The rename was only a dirty directory row in RAM."
            : outcome[0].startsWith("A torn")
            ? " Writeback flushes pages in whatever order suits the device, so some new pages may land and others not."
            : ""
        }`
      : "Run steps, then cut the power to see what survives.";

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.06B</span>
            <h4 class="lab-title">Replacing config.json Through a Power Cut</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(REPLACE_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "nav",
            [
              ["next", "Run next step", done === m.steps.length || crash],
              ["reset", "Reset"],
            ],
            ""
          )}
          <label class="lab-toggle"><input type="checkbox" data-crash ${crash ? "checked" : ""}>Power cut now</label>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${crash ? outcome[1] : ""}">${crashNote}</div>
        </div>
        ${predictBar(
          "Skip step 2: write the tmp file, then <code>rename</code> it without <code>fsync(tmp_fd)</code>. A crash after the rename can leave what?",
          [
            ["old", "The old config"],
            ["zero", "A zero-length config.json"],
            ["torn", "A torn mix"],
          ],
          state.predicted,
          "zero",
          "The rename can reach disk before the data blocks, so the name points at an empty file. ext4 applications lost files this way in 2009."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.done = 0;
        state.crash = false;
        render();
      })
    );
    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.nav === "next") state.done = Math.min(m.steps.length, done + 1);
        else {
          state.done = 0;
          state.crash = false;
        }
        render();
      })
    );
    root.querySelector("[data-crash]")?.addEventListener("change", (e) => {
      state.crash = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "skip2";
        state.done = 2;
        state.crash = true;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.06A — fsync latency and group commit
   ========================================================================= */
const DEVICES = [
  { id: "ssd", label: "Consumer SSD · 2 ms", us: 2000 },
  { id: "hdd", label: "Spinning disk · 10 ms", us: 10000 },
  { id: "plp", label: "NVMe with PLP · 50 µs", us: 50 },
];
const GROUPS = [1, 10, 50];

function fmtUs(us) {
  return us >= 1000 ? `${+(us / 1000).toFixed(2)} ms` : `${us} µs`;
}

registerWidget("os-03-02-groupcommit", (root) => {
  const state = { dev: "ssd", group: 1, predicted: null };

  function render() {
    const d = DEVICES.find((x) => x.id === state.dev);
    const g = state.group;
    const perSec = Math.round((g * 1e6) / d.us);

    const flushes = [0, 1, 2, 3, 4]
      .map((k) => {
        const x = 40 + k * 140;
        return `${R(x, 40, 132, 34, { fill: "var(--bone-recessed)", stroke: "var(--ink)" })}
          ${T(x + 66, 62, `fsync #${k + 1}`, { size: 10.5, bold: true, anchor: "middle" })}
          ${T(x + 66, 96, `${g} commit${g > 1 ? "s" : ""}`, { size: 10.5, anchor: "middle", fill: g > 1 ? "var(--ok)" : "var(--ink-2)" })}
          ${Array.from({ length: Math.min(g, 10) }, (_, i) => `<rect x="${x + 6 + i * 12.5}" y="108" width="9" height="9" fill="${g > 1 ? "var(--ok)" : "var(--ink-2)"}"/>`).join("")}`;
      })
      .join("");

    const svg = `
      <svg viewBox="0 0 780 150" role="img" aria-label="Five back-to-back fsyncs, each carrying a batch of commits">
        ${T(40, 26, `each fsync: ${fmtUs(d.us)}`, { size: 10, fill: "var(--slate)" })}
        ${flushes}
        ${T(40, 140, g > 10 ? "each square = one commit (first 10 shown)" : "each square = one commit", { size: 9.5, fill: "var(--slate)" })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.06A</span>
            <h4 class="lab-title">Group Commit Against the fsync Ceiling</h4>
          </div>
          ${detent(
            "dev",
            DEVICES.map((x) => [x.id, x.label]),
            state.dev
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "g",
            GROUPS.map((n) => [n, n === 1 ? "1 commit per fsync" : `${n} commits per fsync`]),
            g
          )}
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>${g} commit${g > 1 ? "s" : ""} ÷ ${fmtUs(d.us)} per fsync</span>
            <span class="formula-result">${perSec.toLocaleString("en-US")} commits/s</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Commit ceiling</div><div class="readout-v">${perSec.toLocaleString("en-US")} / s</div></div>
            <div class="readout-cell"><div class="readout-k">Worst wait per commit</div><div class="readout-v">${g > 1 ? `≈ ${fmtUs(2 * d.us)} (2 flushes)` : `${fmtUs(d.us)} (1 flush)`}</div></div>
          </div>
          <div class="plate-note">${
            g === 1
              ? "Every commit pays its own flush, so the device's flush latency caps commits per second no matter how many cores run."
              : "Commits that arrive during a running <code>fsync</code> wait, then all ride the next single <code>fsync</code>. Throughput scales with batch size; each commit waits at most about two flush times."
          }${d.id === "plp" ? " Power-loss protection lets the drive acknowledge a flush once data reaches its capacitor-backed cache." : ""}</div>
        </div>
        ${predictBar(
          "Each <code>fsync</code> takes 2 ms and every commit flushes alone. What is the most commits per second?",
          [
            ["500", "500"],
            ["2000", "2,000"],
            ["25000", "25,000"],
          ],
          state.predicted,
          "500",
          "1 s ÷ 2 ms = 500 flushes, one commit each. Batching 50 commits per flush raises that to 25,000."
        )}
      </div>`;

    root.querySelectorAll("[data-dev]").forEach((b) =>
      b.addEventListener("click", () => {
        state.dev = b.dataset.dev;
        render();
      })
    );
    root.querySelectorAll("[data-g]").forEach((b) =>
      b.addEventListener("click", () => {
        state.group = Number(b.dataset.g);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.dev = "ssd";
        state.group = 1;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.06C — WAL recovery scan over a torn tail
   ========================================================================= */
const REC_LEN = 1032; // 4 B length + 4 B crc32 + 1,024 B payload
const SCALE = 0.17;
const CRASHES = [
  { id: "torn", label: "Record 4 torn (2 sectors)", fileEnd: 4128, written4: 4096 },
  { id: "short", label: "File ends inside record 4", fileEnd: 3584, written4: 3584 },
  { id: "clean", label: "Crash before record 4", fileEnd: 3096, written4: 3096 },
  { id: "whole", label: "Record 4 complete", fileEnd: 4128, written4: 4128 },
];

function recoveryChecks(c) {
  const out = [];
  for (let k = 0; k < 4; k++) {
    const start = k * REC_LEN;
    const end = start + REC_LEN;
    if (start >= c.fileEnd) {
      out.push({ k, res: "EOF: done", ok: true, stop: true });
      break;
    }
    if (end > c.fileEnd) {
      out.push({ k, res: "length past EOF: stop", ok: false, stop: true });
      break;
    }
    if (end > c.written4) {
      out.push({ k, res: "CRC mismatch: stop", ok: false, stop: true });
      break;
    }
    out.push({ k, res: "CRC match: replay", ok: true });
  }
  return out;
}

registerWidget("os-03-02-walrecovery", (root) => {
  const state = { crash: "torn", cursor: 0, predicted: null };

  function render() {
    const c = CRASHES.find((x) => x.id === state.crash);
    const checks = recoveryChecks(c);
    const cur = Math.min(state.cursor, checks.length);
    const X = (b) => 30 + b * SCALE;
    const finished = cur === checks.length;
    const last = checks[checks.length - 1];
    const truncAt = finished && !last.ok ? last.k * REC_LEN : null;

    const recs = [0, 1, 2, 3]
      .map((k) => {
        const s = k * REC_LEN;
        const e = s + REC_LEN;
        const exists = s < c.fileEnd;
        if (!exists) return `${R(X(s), 46, REC_LEN * SCALE, 40, { fill: "var(--bone)", stroke: "var(--rule)", dash: true })}${T(X(s) + 10, 71, "(not written)", { size: 10, fill: "var(--slate)" })}`;
        const goodEnd = Math.min(e, c.written4, c.fileEnd);
        const zeroEnd = Math.min(e, c.fileEnd);
        const check = checks[k];
        const checked = check && k < cur;
        const bad = checked && !check.ok;
        return `${R(X(s), 46, (goodEnd - s) * SCALE, 40, { fill: bad ? "var(--rubric-soft)" : checked ? "var(--ok-soft)" : "var(--bone-elevated)", stroke: "var(--ink)" })}
          ${zeroEnd > goodEnd ? R(X(goodEnd), 46, (zeroEnd - goodEnd) * SCALE, 40, { fill: "var(--bone-recessed)", stroke: "var(--rubric)", dash: true }) : ""}
          ${T(X(s) + 8, 63, `record ${k + 1}`, { size: 10.5, bold: true })}
          ${T(X(s) + 8, 79, "len 1024", { size: 9.5, fill: "var(--slate)" })}
          ${checked ? T(X(s) + 4, 118, check.res, { size: 9.5, bold: true, fill: check.ok ? "var(--ok)" : "var(--rubric)" }) : ""}
          ${k === (finished ? cur - 1 : cur) ? `<path d="M${X(s) + 87} 108 L${X(s) + 81} 98 L${X(s) + 93} 98 Z" fill="var(--rubric)"/>` : ""}`;
      })
      .join("");

    const ticks = Array.from({ length: 9 }, (_, k) => `<line x1="${X(k * 512)}" y1="88" x2="${X(k * 512)}" y2="94" stroke="var(--slate)"/>`).join("");
    const eofOnly = checks.some((ch) => ch.res.startsWith("EOF"));

    const svg = `
      <svg viewBox="0 0 780 178" role="img" aria-label="WAL file with four 1,032-byte records, 512-byte sector ticks, and the recovery cursor">
        ${[0, 1032, 2064, 3096, 4128].map((b) => T(X(b), 36, b.toLocaleString("en-US"), { size: 9.5, anchor: "middle", fill: "var(--slate)" })).join("")}
        ${recs}
        ${ticks}
        <line x1="${X(c.fileEnd)}" y1="40" x2="${X(c.fileEnd)}" y2="92" stroke="var(--ink)" stroke-width="2"/>
        ${T(X(c.fileEnd) - 4, 106, "EOF", { size: 9.5, bold: true, anchor: "end" })}
        ${
          truncAt !== null
            ? `<line x1="${X(truncAt)}" y1="20" x2="${X(truncAt)}" y2="140" stroke="var(--rubric)" stroke-width="1.6" stroke-dasharray="5 3"/>
               ${T(X(truncAt) - 6, 156, `truncate to ${truncAt.toLocaleString("en-US")}`, { size: 10, bold: true, anchor: "end", fill: "var(--rubric)" })}`
            : finished
            ? T(30, 156, eofOnly ? "clean end: nothing to truncate" : "all 4 records replayed", { size: 10, bold: true, fill: "var(--ok)" })
            : ""
        }
        ${T(30, 170, "ticks: 512-byte sectors", { size: 9, fill: "var(--slate)" })}
      </svg>`;

    let note;
    let cls = "";
    if (cur === 0) note = "Recovery reads records in order from offset 0, checking each one's length and CRC before replaying it.";
    else {
      const ch = checks[cur - 1];
      const s = ch.k * REC_LEN;
      if (ch.ok && !ch.stop) note = `Record ${ch.k + 1} at offset ${s.toLocaleString("en-US")}: the CRC over its 1,024-byte payload matches, so it is replayed.`;
      else if (ch.res.startsWith("EOF")) {
        note = "The file ends exactly after record 3. Every record was whole; nothing to discard.";
        cls = "is-ok";
      } else if (ch.res.startsWith("length")) {
        note = `Record 4's length says it ends at 4,128, past the end of the file at ${c.fileEnd.toLocaleString("en-US")}. Recovery stops and truncates to 3,096.`;
        cls = "is-warn";
      } else {
        note = "Only the first two sectors of record 4 reached disk; the rest are zeros, so the CRC fails. Recovery stops and truncates to 3,096. Record 4's fsync never returned, so no client was told it committed.";
        cls = "is-warn";
      }
    }
    if (finished && checks.every((ch) => ch.ok && !ch.stop)) {
      note = "All four records check out and are replayed.";
      cls = "is-ok";
    }

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.06C</span>
            <h4 class="lab-title">Finding the Last Whole WAL Record</h4>
          </div>
          ${detent(
            "crash",
            CRASHES.map((x) => [x.id, x.label]),
            state.crash
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "nav",
            [
              ["next", "Check next record", finished],
              ["reset", "Reset"],
            ],
            ""
          )}
          <span class="lab-toggle">checked ${cur} / ${checks.length}</span>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>record = length (4 B) + crc32 (4 B) + payload (1,024 B)</span>
            <span class="formula-result">1,032 B</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${cls}">${note}</div>
        </div>
        ${predictBar(
          "Record 4's CRC doesn't match its payload. What does recovery do?",
          [
            ["skip", "Skip it, keep reading"],
            ["trunc", "Truncate at 3,096"],
            ["fail", "Refuse to start"],
          ],
          state.predicted,
          "trunc",
          "Everything before the first bad record was fully written; the tail is discarded. Its <code>fsync</code> never returned, so dropping it breaks no promise."
        )}
      </div>`;

    root.querySelectorAll("[data-crash]").forEach((b) =>
      b.addEventListener("click", () => {
        state.crash = b.dataset.crash;
        state.cursor = 0;
        render();
      })
    );
    root.querySelectorAll("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => {
        state.cursor = b.dataset.nav === "next" ? Math.min(checks.length, cur + 1) : 0;
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.crash = "torn";
        state.cursor = 4;
        render();
      })
    );
  }

  render();
});

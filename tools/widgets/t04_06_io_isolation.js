import { registerWidget, esc } from "./widget_core.js";

/* Shared helpers for Module 06 plates */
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
  `<text x="${x}" y="${y}" font-family="var(--font-mono)" font-size="${o.size || 10.5}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${
    o.bold ? ' font-weight="600"' : ""
  } fill="${o.fill || "var(--ink)"}">${esc(s)}</text>`;

const R = (x, y, w, h, o = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.fill || "var(--bone-elevated)"}" stroke="${o.stroke || "var(--rule-strong)"}" stroke-width="${
    o.sw || 1
  }"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>`;

const MK = (id, color) =>
  `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L7 4L0 7" fill="none" stroke="${color}" stroke-width="1.5"/></marker>`;

function navBar(n, max) {
  return detent(
    "nav",
    [
      ["prev", "Prev", n === 0],
      ["next", "Next", n === max],
      ["reset", "Reset"],
    ],
    ""
  );
}

function bindNav(root, state, key, maxFn, render) {
  root.querySelectorAll("[data-nav]").forEach((b) =>
    b.addEventListener("click", () => {
      const a = b.dataset.nav;
      if (a === "prev") state[key] = Math.max(0, state[key] - 1);
      else if (a === "next") state[key] = Math.min(maxFn(), state[key] + 1);
      else state[key] = 0;
      render();
    })
  );
}

/* =========================================================================
   Plate 04.11A — select / poll scan vs. epoll ready list
   ========================================================================= */
const WAIT_APIS = {
  select: { label: "select()", call: "select(maxfd+1, &rfds)" },
  poll: { label: "poll()", call: "poll(fds, N, -1)" },
  epoll: { label: "epoll_wait()", call: "epoll_wait(epfd, ev, max)" },
};

registerWidget("os-06-01-epoll-vs-poll", (root) => {
  const state = { api: "epoll", n: 10000, ready: 10, predicted: null };

  function render() {
    const { api, n, ready } = state;
    const maxFd = n + 50;
    const overflow = api === "select" && maxFd >= 1024;
    const fmtN = n.toLocaleString("en-US");
    const slots = 16;
    const readySlots = Math.max(1, Math.min(slots, Math.round((ready / Math.min(n, 200)) * 4)));

    let kernelSvg = "";
    if (api === "select") {
      const cells = Array.from({ length: slots }, (_, k) => {
        const cx = 278 + k * 23;
        const past = overflow && k >= 8;
        const hit = !past && k < readySlots;
        return `${R(cx, 54, 21, 30, {
          fill: past ? "var(--rubric-soft)" : hit ? "var(--ok-soft)" : "var(--warn-soft)",
          stroke: past ? "var(--rubric)" : hit ? "var(--ok)" : "var(--rule-strong)",
          dash: past,
        })}${T(cx + 10.5, 73, past ? "X" : hit ? "1" : "0", {
          size: 9.5,
          bold: past || hit,
          anchor: "middle",
          fill: past ? "var(--rubric)" : hit ? "var(--ok)" : "var(--slate)",
        })}`;
      }).join("");
      kernelSvg = `
        ${T(278, 46, overflow ? `bitmask cap: 1024 (max fd ${maxFd})` : `bitmask: 0..${maxFd} scanned`, {
          size: 10,
          bold: overflow,
          fill: overflow ? "var(--rubric)" : "var(--ink-2)",
        })}
        ${cells}
        ${R(278, 100, 366, 56, {
          fill: overflow ? "var(--rubric-soft)" : "var(--bone)",
          stroke: overflow ? "var(--rubric)" : "var(--rule)",
        })}
        ${T(290, 122, overflow ? "FD_SETSIZE (1024) EXCEEDED" : `Copy + scan ${fmtN} bits every call`, {
          size: 10.5,
          bold: true,
          fill: overflow ? "var(--rubric)" : "var(--ink)",
        })}
        ${T(290, 142, overflow ? `fd ${maxFd} cannot fit in fd_set` : `Cost per wait: O(n), ${ready} ready`, {
          size: 10,
          fill: "var(--ink-2)",
        })}`;
    } else if (api === "poll") {
      const cells = Array.from({ length: slots }, (_, k) => {
        const cx = 278 + k * 23;
        const hit = k === 2 || (readySlots > 1 && k === 9) || (readySlots > 2 && k === 13);
        return `${R(cx, 54, 21, 30, {
          fill: hit ? "var(--ok-soft)" : "var(--warn-soft)",
          stroke: hit ? "var(--ok)" : "var(--rule-strong)",
        })}${T(cx + 10.5, 73, hit ? "R" : ".", {
          size: 9.5,
          bold: hit,
          anchor: "middle",
          fill: hit ? "var(--ok)" : "var(--slate)",
        })}`;
      }).join("");
      kernelSvg = `
        ${T(278, 46, `pollfd[${fmtN}] copied + scanned`, { size: 10, fill: "var(--ink-2)" })}
        ${cells}
        ${R(278, 100, 366, 56, { fill: "var(--bone)", stroke: "var(--rule)" })}
        ${T(290, 122, `Linear scan: all ${fmtN} entries`, { size: 10.5, bold: true })}
        ${T(290, 142, `No 1024 cap, still O(n) per wait`, { size: 10, fill: "var(--ink-2)" })}`;
    } else {
      kernelSvg = `
        ${R(278, 44, 166, 112, { fill: "var(--bone)", stroke: "var(--rule-strong)" })}
        ${T(288, 64, "Interest list", { size: 10, bold: true })}
        ${T(288, 82, "RB-tree in kernel", { size: 9.5, fill: "var(--slate)" })}
        ${T(288, 106, `${fmtN} fds`, { size: 13, bold: true })}
        ${T(288, 126, "added once via", { size: 9.5, fill: "var(--ink-2)" })}
        ${T(288, 142, "epoll_ctl()", { size: 9.5, fill: "var(--ink-2)" })}
        <path d="M444 100 L488 100" stroke="var(--ok)" stroke-width="1.5" marker-end="url(#os-06-01-epoll-arr-ok)"/>
        ${T(466, 92, "cb", { size: 9.5, anchor: "middle", bold: true, fill: "var(--ok)" })}
        ${R(492, 44, 152, 112, { fill: "var(--ok-soft)", stroke: "var(--ok)", sw: 1.4 })}
        ${T(502, 64, "Ready list", { size: 10, bold: true, fill: "var(--ok)" })}
        ${T(502, 82, "wakeup appends", { size: 9.5, fill: "var(--ink-2)" })}
        ${T(502, 108, `${ready} ready`, { size: 13, bold: true, fill: "var(--ok)" })}
        ${T(502, 128, "returned directly", { size: 9.5, fill: "var(--ink-2)" })}
        ${T(502, 144, "Cost: O(ready)", { size: 9.5, bold: true, fill: "var(--ok)" })}`;
    }

    const callColor = overflow ? "var(--rubric)" : api === "epoll" ? "var(--ok)" : "var(--ink)";
    const callMk = overflow ? "os-06-01-epoll-arr-rubric" : api === "epoll" ? "os-06-01-epoll-arr-ok" : "os-06-01-epoll-arr-ink";
    const downLabel = api === "epoll" ? "0 copy in" : `copy ${fmtN}`;
    const upLabel = overflow ? "error" : `ret ${ready}`;

    const svg = `
      <svg viewBox="0 0 680 184" role="img" aria-label="User space calling select, poll, or epoll_wait across the kernel boundary">
        <defs>
          ${MK("os-06-01-epoll-arr-ink", "var(--ink)")}
          ${MK("os-06-01-epoll-arr-ok", "var(--ok)")}
          ${MK("os-06-01-epoll-arr-rubric", "var(--rubric)")}
        </defs>
        ${T(14, 18, "USER SPACE", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${T(224, 18, "SYSCALL", { size: 9.5, bold: true, anchor: "middle", fill: "var(--slate)" })}
        ${T(264, 18, "KERNEL SPACE", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${R(14, 28, 170, 142, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${T(24, 52, "Event loop", { size: 10.5, bold: true })}
        ${T(24, 74, WAIT_APIS[api].label, { size: 11, bold: true, fill: callColor })}
        ${T(24, 102, `watched: ${fmtN}`, { size: 10, fill: "var(--ink-2)" })}
        ${T(24, 120, `active: ${ready}`, { size: 10, fill: "var(--ink-2)" })}
        ${T(24, 146, overflow ? "fails: fd >= 1024" : `returns: ${ready} fds`, {
          size: 10,
          bold: overflow || api === "epoll",
          fill: callColor,
        })}
        <line x1="224" y1="26" x2="224" y2="174" stroke="var(--rule-strong)" stroke-dasharray="4 3"/>
        <path d="M184 74 L260 74" stroke="${callColor}" stroke-width="1.5" marker-end="url(#${callMk})"/>
        ${T(224, 66, downLabel, { size: 9.5, anchor: "middle", bold: true, fill: callColor })}
        <path d="M264 130 L188 130" stroke="${callColor}" stroke-width="1.5" marker-end="url(#${callMk})"/>
        ${T(224, 122, upLabel, { size: 9.5, anchor: "middle", bold: true, fill: callColor })}
        ${R(264, 28, 402, 142, { fill: "var(--bone-recessed)", stroke: overflow ? "var(--rubric)" : "var(--ink)" })}
        ${kernelSvg}
      </svg>`;

    const note = overflow
      ? [
          `<code>select()</code> uses a fixed bitmask of <code>FD_SETSIZE</code> (1,024) bits. With highest descriptor <code>${maxFd}</code>, the bit falls past the mask even if fewer than 1,024 sockets were watched.`,
          "is-bad",
        ]
      : api === "select"
      ? [
          `<code>select()</code> fits while every fd is below 1,024, but still copies and scans all ${fmtN} bits into and out of the kernel on every single wait call.`,
          "is-warn",
        ]
      : api === "poll"
      ? [
          `<code>poll()</code> removes the 1,024 descriptor cap with an array, but still copies and linearly scans all ${fmtN} <code>pollfd</code> entries every call just to return ${ready} active sockets.`,
          "is-warn",
        ]
      : [
          `<code>epoll_ctl</code> registers each socket once in a kernel red-black tree. Network wakeups append only active sockets to the ready list, so <code>epoll_wait</code> touches just ${ready} entries — O(ready).`,
          "is-ok",
        ];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.11A</span>
            <h4 class="lab-title">select / poll Scan vs. epoll Ready List</h4>
          </div>
          ${detent(
            "api",
            Object.entries(WAIT_APIS).map(([k, v]) => [k, v.label]),
            api
          )}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            <span class="lab-toggle">Connections:</span>
            ${detent(
              "n",
              [
                [500, "500"],
                [2000, "2,000"],
                [10000, "10,000"],
              ],
              n
            )}
          </div>
          <div class="lab-controls">
            <span class="lab-toggle">Active:</span>
            ${detent(
              "ready",
              [
                [2, "2"],
                [10, "10"],
                [50, "50"],
              ],
              ready
            )}
          </div>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${esc(api)}</span><span>${esc(WAIT_APIS[api].call)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Scanned per wait</div><div class="readout-v ${
              overflow ? "is-bad" : api === "epoll" ? "is-ok" : "is-warn"
            }">${overflow ? "Blocked (FD_SETSIZE)" : api === "epoll" ? `${ready} ready` : `${fmtN} fds`}</div></div>
            <div class="readout-cell"><div class="readout-k">Complexity</div><div class="readout-v ${api === "epoll" ? "is-ok" : "is-warn"}">${
      api === "epoll" ? "O(ready)" : "O(n)"
    }</div></div>
            <div class="readout-cell"><div class="readout-k">Max fd number</div><div class="readout-v ${overflow ? "is-bad" : ""}">${maxFd}</div></div>
            <div class="readout-cell"><div class="readout-k">Hard fd cap</div><div class="readout-v">${api === "select" ? "1,024" : "None"}</div></div>
          </div>
          <div class="plate-note ${note[1]}">${note[0]}</div>
        </div>
        ${predictBar(
          "A process has 2,000 open files and wants to wait on just 1 socket whose descriptor number is <code>fd = 1,500</code>. Can <code>select()</code> watch it?",
          [
            ["no", "No: exceeds FD_SETSIZE"],
            ["yes", "Yes: only 1 socket"],
          ],
          state.predicted,
          "no",
          "<code>FD_SETSIZE</code> (usually 1,024) caps the highest descriptor number in the bitmask, not the count of watched sockets. Use <code>poll</code> or <code>epoll</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-api]").forEach((b) =>
      b.addEventListener("click", () => {
        state.api = b.dataset.api;
        render();
      })
    );
    root.querySelectorAll("[data-n]").forEach((b) =>
      b.addEventListener("click", () => {
        state.n = Number(b.dataset.n);
        render();
      })
    );
    root.querySelectorAll("[data-ready]").forEach((b) =>
      b.addEventListener("click", () => {
        state.ready = Number(b.dataset.ready);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.api = "select";
        state.n = 2000;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.11B — Level-Triggered vs. Edge-Triggered epoll (10 KB / 4 KB)
   ========================================================================= */
const ET_MODES = {
  et_hang: {
    label: "EPOLLET (1 read)",
    code: "epoll_ctl(..., EPOLLIN | EPOLLET);  n = read(fd, buf, 4096); // bug",
    steps: [
      {
        arrived: false,
        readKB: 0,
        wakeups: 0,
        epoll: "Sleeping in epoll_wait",
        epollCls: "",
        handler: "Waiting for readable fd",
        client: "About to send 10 KB",
        status: "Idle",
        note: "Socket registered with <code>EPOLLET</code>. The client is about to send a 10 KB request, and this buggy handler reads only one 4 KB chunk per wakeup.",
        cls: "",
      },
      {
        arrived: true,
        readKB: 4,
        wakeups: 1,
        epoll: "FIRES once (new edge)",
        epollCls: "ok",
        handler: "read(4 KB) -> returns to loop",
        client: "Sent 10 KB, waits reply",
        status: "6 KB left",
        note: "10 KB arrives: the empty-to-nonempty edge triggers <code>epoll_wait</code>. The handler reads 4 KB and returns to the loop with 6 KB still unread.",
        cls: "is-warn",
      },
      {
        arrived: true,
        readKB: 4,
        wakeups: 1,
        epoll: "SILENT (no new edge)",
        epollCls: "bad",
        handler: "Blocked in epoll_wait()",
        client: "Still waiting for reply",
        status: "Stalled",
        note: "6 KB sits in the receive buffer, but no <em>new</em> bytes arrived. <code>EPOLLET</code> does not fire again.",
        cls: "is-warn",
      },
      {
        arrived: true,
        readKB: 4,
        wakeups: 1,
        epoll: "SILENT forever",
        epollCls: "bad",
        handler: "Waits for event forever",
        client: "Waits for reply forever",
        status: "Deadlocked hang",
        note: "Silent hang: the client waits for a reply that will never come, and the server waits for an edge event that will never fire, with 6 KB still sitting unread.",
        cls: "is-bad",
      },
    ],
  },
  et_drain: {
    label: "EPOLLET (drain)",
    code: "while ((n = read(fd, buf, 4096)) > 0) { ... } // stop at EAGAIN",
    steps: [
      {
        arrived: false,
        readKB: 0,
        wakeups: 0,
        epoll: "Sleeping in epoll_wait",
        epollCls: "",
        handler: "Waiting for readable fd",
        client: "About to send 10 KB",
        status: "Idle",
        note: "Socket registered with <code>EPOLLET</code> and <code>O_NONBLOCK</code>. On wakeup, the handler loops <code>read()</code> until <code>EAGAIN</code>.",
        cls: "",
      },
      {
        arrived: true,
        readKB: 10,
        wakeups: 1,
        epoll: "FIRES once (new edge)",
        epollCls: "ok",
        handler: "Reads 4 + 4 + 2 KB in loop",
        client: "Sent 10 KB, waits reply",
        status: "0 KB left",
        note: "10 KB arrives and fires one edge event. The handler drains all three chunks (4 KB, 4 KB, 2 KB) on that single wakeup.",
        cls: "",
      },
      {
        arrived: true,
        readKB: 10,
        wakeups: 1,
        epoll: "Rearmed on empty buf",
        epollCls: "ok",
        handler: "4th read() -> -1 (EAGAIN)",
        client: "Waiting for reply",
        status: "Drained",
        note: "The next <code>read()</code> returns <code>-1</code> with <code>errno == EAGAIN</code>, proving the socket buffer is empty. Now returning to <code>epoll_wait</code> is safe.",
        cls: "is-ok",
      },
      {
        arrived: true,
        readKB: 10,
        wakeups: 1,
        epoll: "Ready for next request",
        epollCls: "ok",
        handler: "Parses 10 KB, sends reply",
        client: "Reply received",
        status: "Done (1 wakeup)",
        note: "All 10 KB processed in one wakeup. Under floods, real servers cap reads per tick (e.g., 64 KB) and requeue the socket locally to avoid starving peers.",
        cls: "is-ok",
      },
    ],
  },
  lt: {
    label: "Level-triggered",
    code: "epoll_ctl(..., EPOLLIN);  n = read(fd, buf, 4096); // safe in LT",
    steps: [
      {
        arrived: false,
        readKB: 0,
        wakeups: 0,
        epoll: "Sleeping in epoll_wait",
        epollCls: "",
        handler: "Waiting for readable fd",
        client: "About to send 10 KB",
        status: "Idle",
        note: "Default level-triggered mode reports a socket on every <code>epoll_wait</code> call as long as unread bytes remain in its receive buffer.",
        cls: "",
      },
      {
        arrived: true,
        readKB: 4,
        wakeups: 1,
        epoll: "FIRES (10 KB unread)",
        epollCls: "ok",
        handler: "read(4 KB) -> 6 KB left",
        client: "Sent 10 KB, waits reply",
        status: "6 KB left",
        note: "Wakeup 1: 10 KB is buffered, so <code>epoll_wait</code> returns the socket. The handler reads 4 KB and returns to the loop.",
        cls: "",
      },
      {
        arrived: true,
        readKB: 8,
        wakeups: 2,
        epoll: "FIRES again (6 KB > 0)",
        epollCls: "ok",
        handler: "read(4 KB) -> 2 KB left",
        client: "Waiting for reply",
        status: "2 KB left",
        note: "Wakeup 2: 6 KB is still unread, so level-triggered mode reports the socket again immediately. Handler reads the second 4 KB chunk.",
        cls: "",
      },
      {
        arrived: true,
        readKB: 10,
        wakeups: 3,
        epoll: "FIRES again (2 KB > 0)",
        epollCls: "ok",
        handler: "read(2 KB), sends reply",
        client: "Reply received",
        status: "Done (3 wakeups)",
        note: "Wakeup 3 drains the final 2 KB and sends the reply. Partial reads never hang in level-triggered mode, at the cost of extra wakeups.",
        cls: "is-ok",
      },
    ],
  },
};

registerWidget("os-06-01-et-vs-lt", (root) => {
  const state = { mode: "et_hang", step: 0, predicted: null };

  function render() {
    const m = ET_MODES[state.mode];
    const st = Math.min(state.step, m.steps.length - 1);
    const s = m.steps[st];
    const unread = s.arrived ? 10 - s.readKB : 0;
    const hung = state.mode === "et_hang" && st >= 2;

    const chunks = [
      { kb: 4, start: 0, x: 20, w: 156 },
      { kb: 4, start: 4, x: 180, w: 156 },
      { kb: 2, start: 8, x: 340, w: 78 },
    ];
    const bufRects = chunks
      .map((c) => {
        const drained = s.arrived && s.readKB >= c.start + c.kb;
        const fill = !s.arrived
          ? "var(--bone)"
          : drained
          ? "var(--ok-soft)"
          : hung
          ? "var(--rubric-soft)"
          : "var(--warn-soft)";
        const stroke = !s.arrived
          ? "var(--rule)"
          : drained
          ? "var(--ok)"
          : hung
          ? "var(--rubric)"
          : "var(--warn)";
        const lbl = !s.arrived ? `${c.kb} KB slot` : drained ? `${c.kb} KB read` : `${c.kb} KB unread`;
        return `${R(c.x, 38, c.w, 40, { fill, stroke, dash: !s.arrived })}
          ${T(c.x + c.w / 2, 62, lbl, {
            size: 10,
            bold: s.arrived,
            anchor: "middle",
            fill: !s.arrived ? "var(--slate)" : drained ? "var(--ok)" : hung ? "var(--rubric)" : "var(--ink)",
          })}`;
      })
      .join("");

    const epFill = s.epollCls === "bad" ? "var(--rubric-soft)" : s.epollCls === "ok" ? "var(--ok-soft)" : "var(--bone-elevated)";
    const epStroke = s.epollCls === "bad" ? "var(--rubric)" : s.epollCls === "ok" ? "var(--ok)" : "var(--rule-strong)";
    const epText = s.epollCls === "bad" ? "var(--rubric)" : s.epollCls === "ok" ? "var(--ok)" : "var(--ink)";

    const svg = `
      <svg viewBox="0 0 680 182" role="img" aria-label="Socket receive buffer chunks, epoll_wait status, handler action, and client state">
        ${T(20, 26, `SOCKET RECEIVE BUFFER (unread: ${unread} KB)`, { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${bufRects}
        ${T(442, 26, "EPOLL_WAIT()", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${R(442, 38, 222, 40, { fill: epFill, stroke: epStroke, sw: s.epollCls ? 1.4 : 1 })}
        ${T(553, 62, s.epoll, { size: 10.5, bold: true, anchor: "middle", fill: epText })}
        ${R(20, 102, 312, 64, { fill: "var(--bone-elevated)", stroke: hung ? "var(--rubric)" : "var(--ink)" })}
        ${T(32, 122, "SERVER HANDLER", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${T(32, 146, s.handler, { size: 11, bold: true, fill: hung ? "var(--rubric)" : "var(--ink)" })}
        ${R(352, 102, 312, 64, { fill: "var(--bone-elevated)", stroke: hung ? "var(--rubric)" : "var(--ink)" })}
        ${T(364, 122, "CLIENT", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${T(364, 146, s.client, { size: 11, bold: true, fill: hung ? "var(--rubric)" : "var(--ink)" })}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.11B</span>
            <h4 class="lab-title">Level-Triggered vs. Edge-Triggered epoll</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(ET_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">
          ${navBar(st, m.steps.length - 1)}
          <span class="lab-toggle">step ${st} / ${m.steps.length - 1}</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${esc(m.label)}</span><span>${esc(m.code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Unread buffer</div><div class="readout-v ${hung ? "is-bad" : ""}">${unread} KB</div></div>
            <div class="readout-cell"><div class="readout-k">epoll wakeups</div><div class="readout-v">${s.wakeups}</div></div>
            <div class="readout-cell"><div class="readout-k">State</div><div class="readout-v ${
              s.cls === "is-bad" ? "is-bad" : s.cls === "is-ok" ? "is-ok" : s.cls === "is-warn" ? "is-warn" : ""
            }">${esc(s.status)}</div></div>
          </div>
          <div class="plate-note ${s.cls}">${s.note}</div>
        </div>
        ${predictBar(
          "Under <code>EPOLLET</code>, 10 KB arrives and the handler reads one 4 KB chunk then returns. No more packets arrive. What does the next <code>epoll_wait</code> return?",
          [
            ["nothing", "Nothing (hangs)"],
            ["fires", "Reports fd again"],
            ["eagain", "Returns EAGAIN"],
          ],
          state.predicted,
          "nothing",
          "Edge-triggered mode fires only when new bytes arrive. The 6 KB still in the buffer emits no edge, so you must loop <code>read()</code> until <code>EAGAIN</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => ET_MODES[state.mode].steps.length - 1, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "et_hang";
        state.step = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.11C — io_uring shared SQ and CQ ring buffers
   ========================================================================= */
const URING_N = 4;
const URING_OPS = {
  sock: { label: "read(sock)", res: "+4096 B", desc: "non-blocking socket read" },
  file: { label: "read(file)", res: "+8192 B", desc: "async regular-file read" },
  fsync: { label: "fsync(fd)", res: "0 (ok)", desc: "async file flush" },
};

registerWidget("os-06-01-io-uring", (root) => {
  const state = {
    sq: [null, null, null, null],
    cq: [null, null, null, null],
    sqHead: 0,
    sqTail: 0,
    cqHead: 0,
    cqTail: 0,
    syscalls: 0,
    completed: 0,
    sqpoll: false,
    last: "",
    lastCls: "",
    predicted: null,
  };

  function render() {
    const sqPending = state.sqTail - state.sqHead;
    const cqReady = state.cqTail - state.cqHead;

    const ringRow = (slots, head, tail, y, title, accent) => {
      const boxes = slots
        .map((item, k) => {
          const x = 186 + k * 78;
          const isH = tail > head && (head & (URING_N - 1)) === k;
          const isT = tail - head < URING_N && (tail & (URING_N - 1)) === k;
          const active = item !== null;
          return `${R(x, y, 72, 46, {
            fill: active ? (accent === "ok" ? "var(--ok-soft)" : "var(--warn-soft)") : "var(--bone)",
            stroke: active ? (accent === "ok" ? "var(--ok)" : "var(--warn)") : "var(--rule-strong)",
          })}
            ${T(x + 36, y + 16, `#${k}${isH ? " H" : ""}${isT ? " T" : ""}`, { size: 9, anchor: "middle", fill: "var(--slate)" })}
            ${T(x + 36, y + 34, active ? item.short : "free", {
              size: 9.5,
              bold: active,
              anchor: "middle",
              fill: active ? "var(--ink)" : "var(--slate)",
            })}`;
        })
        .join("");
      return `${T(186, y - 8, `${title}  (H=${head}, T=${tail})`, { size: 9.5, bold: true, fill: "var(--slate)" })}${boxes}`;
    };

    const svg = `
      <svg viewBox="0 0 680 212" role="img" aria-label="User process, shared submission and completion ring buffers, and kernel I/O worker">
        <defs>
          ${MK("os-06-01-uring-arr-ink", "var(--ink)")}
          ${MK("os-06-01-uring-arr-ok", "var(--ok)")}
        </defs>
        ${R(12, 26, 128, 166, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${T(76, 52, "User process", { size: 10.5, bold: true, anchor: "middle" })}
        ${T(76, 72, "Event loop", { size: 9.5, anchor: "middle", fill: "var(--slate)" })}
        ${T(76, 108, "writes SQEs", { size: 9.5, anchor: "middle", fill: "var(--ink-2)" })}
        ${T(76, 126, "reads CQEs", { size: 9.5, anchor: "middle", fill: "var(--ink-2)" })}
        ${T(76, 162, `syscalls: ${state.syscalls}`, { size: 10, bold: true, anchor: "middle", fill: "var(--rubric)" })}

        ${R(174, 14, 332, 186, { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)", dash: true })}
        ${T(340, 28, "SHARED USER / KERNEL MEMORY", { size: 9.5, bold: true, anchor: "middle", fill: "var(--slate)" })}
        ${ringRow(state.sq, state.sqHead, state.sqTail, 48, "SUBMISSION QUEUE (SQ)", "warn")}
        ${ringRow(state.cq, state.cqHead, state.cqTail, 134, "COMPLETION QUEUE (CQ)", "ok")}

        ${R(540, 26, 128, 166, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${T(604, 52, "Kernel", { size: 10.5, bold: true, anchor: "middle" })}
        ${T(604, 72, state.sqpoll ? "SQPOLL thread" : "io_uring_enter", { size: 9.5, anchor: "middle", fill: state.sqpoll ? "var(--ok)" : "var(--slate)" })}
        ${T(604, 108, "Sockets &", { size: 9.5, anchor: "middle", fill: "var(--ink-2)" })}
        ${T(604, 124, "regular files", { size: 9.5, anchor: "middle", fill: "var(--ink-2)" })}
        ${T(604, 162, `done: ${state.completed}`, { size: 10, bold: true, anchor: "middle", fill: "var(--ok)" })}

        <path d="M140 71 L182 71" stroke="var(--ink)" stroke-width="1.4" marker-end="url(#os-06-01-uring-arr-ink)"/>
        <path d="M500 71 L536 71" stroke="var(--ink)" stroke-width="1.4" marker-end="url(#os-06-01-uring-arr-ink)"/>
        <path d="M540 157 L502 157" stroke="var(--ok)" stroke-width="1.4" marker-end="url(#os-06-01-uring-arr-ok)"/>
        <path d="M184 157 L144 157" stroke="var(--ok)" stroke-width="1.4" marker-end="url(#os-06-01-uring-arr-ok)"/>
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.11C</span>
            <h4 class="lab-title">io_uring Shared Submission &amp; Completion Rings</h4>
          </div>
          ${detent(
            "op",
            [
              ["sock", "+ read(sock)"],
              ["file", "+ read(file)"],
              ["fsync", "+ fsync"],
            ],
            ""
          )}
        </div>
        <div class="lab-subbar">
          ${detent(
            "act",
            [
              ["submit", state.sqpoll ? "Poll & run SQ (0 syscalls)" : "io_uring_enter() (1 syscall)", sqPending === 0],
              ["reap", "Reap CQ (0 syscalls)", cqReady === 0],
              ["reset", "Reset"],
            ],
            ""
          )}
          <label class="lab-toggle"><input type="checkbox" data-sqpoll ${state.sqpoll ? "checked" : ""}>SQPOLL kernel thread</label>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>SQ pending: ${sqPending} / ${URING_N} · CQ ready: ${cqReady} / ${URING_N}</span>
            <span class="formula-result">${state.completed} ops in ${state.syscalls} syscall${state.syscalls === 1 ? "" : "s"}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${state.lastCls}">${
      state.last ||
      "Queue several operations (including regular-file reads) into the shared SQ with zero syscalls, then submit the entire batch at once and reap completed results from the CQ."
    }</div>
        </div>
        ${predictBar(
          "You queue 3 socket reads and 1 regular-file read into the SQ, then call <code>io_uring_enter</code> once (no <code>SQPOLL</code>). How many syscalls execute all 4 operations?",
          [
            ["one", "1 syscall"],
            ["four", "4 syscalls"],
            ["eperm", "EPERM on file"],
          ],
          state.predicted,
          "one",
          "One <code>io_uring_enter</code> submits the entire SQ batch, and because the kernel performs the I/O itself, regular-file reads complete asynchronously without <code>EPERM</code>."
        )}
      </div>`;

    root.querySelectorAll("[data-op]").forEach((b) =>
      b.addEventListener("click", () => {
        const op = URING_OPS[b.dataset.op];
        if (state.sqTail - state.sqHead >= URING_N) {
          state.last = "Submission queue is full (4/4). Call <code>io_uring_enter()</code> to submit the batch first.";
          state.lastCls = "is-warn";
        } else {
          const idx = state.sqTail & (URING_N - 1);
          state.sq[idx] = { short: op.label, res: op.res, desc: op.desc };
          state.sqTail += 1;
          state.last = `Wrote <code>${op.label}</code> (${op.desc}) to SQ slot ${idx} and bumped <code>sq_tail</code>. Zero syscalls made yet.`;
          state.lastCls = "";
        }
        render();
      })
    );
    root.querySelectorAll("[data-act]").forEach((b) =>
      b.addEventListener("click", () => {
        const a = b.dataset.act;
        if (a === "reset") {
          Object.assign(state, {
            sq: [null, null, null, null],
            cq: [null, null, null, null],
            sqHead: 0,
            sqTail: 0,
            cqHead: 0,
            cqTail: 0,
            syscalls: 0,
            completed: 0,
            last: "",
            lastCls: "",
          });
        } else if (a === "submit") {
          let ran = 0;
          while (state.sqHead < state.sqTail && state.cqTail - state.cqHead < URING_N) {
            const sIdx = state.sqHead & (URING_N - 1);
            const cIdx = state.cqTail & (URING_N - 1);
            const item = state.sq[sIdx];
            state.sq[sIdx] = null;
            state.sqHead += 1;
            state.cq[cIdx] = { short: item.res, label: item.short };
            state.cqTail += 1;
            ran += 1;
          }
          if (ran === 0) {
            state.last = "Completion queue is full (4/4). Reap CQ entries before submitting more work.";
            state.lastCls = "is-warn";
          } else {
            if (!state.sqpoll) state.syscalls += 1;
            state.last = state.sqpoll
              ? `SQPOLL kernel thread picked up ${ran} op${ran === 1 ? "" : "s"} and wrote ${ran} CQE${ran === 1 ? "" : "s"} with 0 syscalls.`
              : `1 <code>io_uring_enter()</code> syscall submitted ${ran} op${ran === 1 ? "" : "s"}; the kernel completed them into the CQ.`;
            state.lastCls = "is-ok";
          }
        } else if (a === "reap") {
          let reaped = 0;
          while (state.cqHead < state.cqTail) {
            const cIdx = state.cqHead & (URING_N - 1);
            state.cq[cIdx] = null;
            state.cqHead += 1;
            state.completed += 1;
            reaped += 1;
          }
          state.last = `Reaped ${reaped} completed result${reaped === 1 ? "" : "s"} straight from shared CQ memory (0 syscalls). Bytes are already in user buffers.`;
          state.lastCls = "is-ok";
        }
        render();
      })
    );
    root.querySelector("[data-sqpoll]")?.addEventListener("change", (e) => {
      state.sqpoll = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.sqpoll = false;
        state.sq = [
          { short: "read(sock)", res: "+4096 B", desc: "socket" },
          { short: "read(sock)", res: "+4096 B", desc: "socket" },
          { short: "read(sock)", res: "+4096 B", desc: "socket" },
          { short: "read(file)", res: "+8192 B", desc: "file" },
        ];
        state.cq = [null, null, null, null];
        state.sqHead = 0;
        state.sqTail = 4;
        state.cqHead = 0;
        state.cqTail = 0;
        state.syscalls = 0;
        state.completed = 0;
        state.last = "Loaded 3 socket reads + 1 regular-file read into the SQ. Click <code>io_uring_enter()</code> to execute all 4 in 1 syscall.";
        state.lastCls = "";
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.12A — Unbounded queue collapse vs. bounded backpressure
   ========================================================================= */
const BP_POLICIES = {
  unbounded: { label: "Unbounded queue", badge: "No limit" },
  reject: { label: "Reject (503)", badge: "cap = 1,000" },
  block: { label: "Block submitter", badge: "cap = 1,000" },
  drop: { label: "Drop oldest", badge: "cap = 1,000" },
};

registerWidget("os-06-02-backpressure", (root) => {
  const state = { policy: "unbounded", sec: 30, predicted: null };

  function render() {
    const { policy, sec } = state;
    const isUnb = policy === "unbounded";
    const queued = sec === 0 ? 0 : isUnb ? sec * 1000 : 1000;
    const memMB = Math.round((queued * 50) / 1000);
    const waitS = queued / 1000;
    const oom = isUnb && sec >= 60;
    const stale = waitS > 5;
    const excess = sec === 0 ? 0 : isUnb || policy === "block" ? 0 : sec * 1000 - 1000;

    const memPct = Math.min(1, memMB / 3000);
    const waitPct = Math.min(1, waitS / 60);
    const timeoutX = 362 + (5 / 60) * 290;

    const qFill = oom ? "var(--rubric-soft)" : stale ? "var(--warn-soft)" : "var(--ok-soft)";
    const qStroke = oom ? "var(--rubric)" : stale ? "var(--warn)" : "var(--ok)";
    const outcome =
      sec === 0
        ? ["IDLE", "var(--slate)", "var(--bone)"]
        : oom
        ? ["OOM KILL", "var(--rubric)", "var(--rubric-soft)"]
        : stale
        ? ["STALE WORK", "var(--rubric)", "var(--rubric-soft)"]
        : policy === "reject"
        ? ["503 FAST", "var(--ok)", "var(--ok-soft)"]
        : policy === "block"
        ? ["PACED", "var(--ok)", "var(--ok-soft)"]
        : ["FRESH ONLY", "var(--ok)", "var(--ok-soft)"];

    const submitRate = policy === "block" && sec > 0 ? "1,000/s (paced)" : "2,000/s spike";
    const qBarW = Math.round((isUnb ? memPct : queued / 1000) * 196);

    const svg = `
      <svg viewBox="0 0 680 198" role="img" aria-label="Request arrival rate, queue depth, worker completion rate, memory usage, and wait latency">
        <defs>
          ${MK("os-06-02-bp-arr-ink", "var(--ink)")}
          ${MK("os-06-02-bp-arr-rubric", "var(--rubric)")}
        </defs>
        ${R(14, 22, 134, 64, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${T(81, 44, "Submitters", { size: 10.5, bold: true, anchor: "middle" })}
        ${T(81, 66, submitRate, { size: 10, anchor: "middle", fill: policy === "block" && sec > 0 ? "var(--ok)" : "var(--rubric)" })}

        <path d="M148 54 L178 54" stroke="var(--ink)" stroke-width="1.4" marker-end="url(#os-06-02-bp-arr-ink)"/>

        ${R(182, 22, 216, 64, { fill: "var(--bone)", stroke: qStroke, sw: 1.4 })}
        ${T(192, 40, isUnb ? "Unbounded std::queue" : "Bounded queue (cap 1,000)", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${R(192, 50, 196, 22, { fill: "var(--bone-recessed)", stroke: "var(--rule)" })}
        ${qBarW > 0 ? R(192, 50, qBarW, 22, { fill: qFill, stroke: qStroke }) : ""}
        ${T(290, 65, `${queued.toLocaleString("en-US")} queued`, { size: 10, bold: true, anchor: "middle", fill: oom ? "var(--rubric)" : "var(--ink)" })}

        <path d="M398 54 L428 54" stroke="var(--ink)" stroke-width="1.4" marker-end="url(#os-06-02-bp-arr-ink)"/>

        ${R(432, 22, 122, 64, { fill: "var(--bone-elevated)", stroke: "var(--ink)" })}
        ${T(493, 44, "Workers", { size: 10.5, bold: true, anchor: "middle" })}
        ${T(493, 66, "1,000 req/s", { size: 10, anchor: "middle", fill: "var(--ink-2)" })}

        ${R(568, 22, 98, 64, { fill: outcome[2], stroke: outcome[1], sw: 1.4 })}
        ${T(617, 48, "STATUS", { size: 9, anchor: "middle", fill: "var(--slate)" })}
        ${T(617, 68, outcome[0], { size: 10.5, bold: true, anchor: "middle", fill: outcome[1] })}

        ${R(14, 110, 316, 74, { fill: "var(--bone-elevated)", stroke: "var(--rule-strong)" })}
        ${T(26, 130, `QUEUE MEMORY (${memMB} MB / 3,000 MB OOM)`, { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${R(26, 142, 290, 22, { fill: "var(--bone)", stroke: "var(--rule)" })}
        ${memPct > 0 ? R(26, 142, Math.max(4, Math.round(memPct * 290)), 22, { fill: oom ? "var(--rubric-soft)" : stale ? "var(--warn-soft)" : "var(--ok-soft)", stroke: qStroke }) : ""}
        ${T(316, 176, "3 GB OOM", { size: 9, anchor: "end", fill: "var(--rubric)" })}

        ${R(350, 110, 316, 74, { fill: "var(--bone-elevated)", stroke: "var(--rule-strong)" })}
        ${T(362, 130, `NEWEST WAIT (${waitS} s vs 5 s timeout)`, { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${R(362, 142, 290, 22, { fill: "var(--bone)", stroke: "var(--rule)" })}
        ${waitPct > 0 ? R(362, 142, Math.max(4, Math.round(waitPct * 290)), 22, { fill: stale ? "var(--rubric-soft)" : "var(--ok-soft)", stroke: stale ? "var(--rubric)" : "var(--ok)" }) : ""}
        <line x1="${timeoutX}" y1="138" x2="${timeoutX}" y2="170" stroke="var(--rubric)" stroke-width="1.5"/>
        ${T(timeoutX + 4, 176, "5 s client timeout", { size: 9, fill: "var(--rubric)" })}
      </svg>`;

    const excessLabel =
      sec === 0
        ? "None yet"
        : policy === "unbounded"
        ? "All queued in RAM"
        : policy === "reject"
        ? `${excess.toLocaleString("en-US")} fast 503s`
        : policy === "block"
        ? "Producer slowed"
        : `${excess.toLocaleString("en-US")} oldest dropped`;

    const note =
      sec === 0
        ? ["At t = 0 s the spike starts: 2,000 req/s arriving into a 1,000 req/s pool (50 KB per queued request). Advance time to compare policies.", ""]
        : oom
        ? ["At 60 s, 60,000 requests occupy 3 GB of RAM and wait 60 s (12× past the 5 s timeout). The container hits <code>memory.max</code> and the OOM killer terminates it.", "is-bad"]
        : isUnb
        ? [`Backlog grows by 1,000 req/s: ${queued.toLocaleString("en-US")} requests sit in ${memMB} MB of RAM, waiting ${waitS} s. Every client already timed out at 5 s and retried, so workers burn CPU on discarded answers.`, "is-warn"]
        : policy === "reject"
        ? ["<code>try_submit()</code> caps the queue at 1,000 slots (50 MB, 1 s wait). Excess requests receive an immediate <code>503</code> so the load balancer can shed or reroute load while this host stays at full useful throughput.", "is-ok"]
        : policy === "block"
        ? ["Blocking <code>submit()</code> sleeps on <code>not_full</code> until a slot frees, pacing the producer to 1,000 req/s. Memory stays capped at 50 MB and wait stays at 1 s — ideal for internal batch pipelines.", "is-ok"]
        : ["Dropping the oldest entry keeps memory capped at 50 MB and latency at 1 s while ensuring workers always process the freshest items — ideal for telemetry and metrics.", "is-ok"];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.12A</span>
            <h4 class="lab-title">Unbounded Queue Collapse vs. Bounded Backpressure</h4>
          </div>
          ${detent(
            "policy",
            Object.entries(BP_POLICIES).map(([k, v]) => [k, v.label]),
            policy
          )}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            <span class="lab-toggle">Seconds into 2,000/s spike:</span>
            ${detent(
              "sec",
              [
                [0, "0 s"],
                [10, "10 s"],
                [30, "30 s"],
                [60, "60 s"],
              ],
              sec
            )}
          </div>
          <span class="lab-toggle">${esc(BP_POLICIES[policy].badge)} · 50 KB/req</span>
        </div>
        <div class="lab-body">
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Queued</div><div class="readout-v ${oom ? "is-bad" : ""}">${queued.toLocaleString("en-US")}</div></div>
            <div class="readout-cell"><div class="readout-k">Queue memory</div><div class="readout-v ${oom ? "is-bad" : stale ? "is-warn" : "is-ok"}">${memMB} MB</div></div>
            <div class="readout-cell"><div class="readout-k">Newest wait</div><div class="readout-v ${stale ? "is-bad" : "is-ok"}">${waitS} s</div></div>
            <div class="readout-cell"><div class="readout-k">Excess traffic</div><div class="readout-v">${excessLabel}</div></div>
          </div>
          <div class="plate-note ${note[1]}">${note[0]}</div>
        </div>
        ${predictBar(
          "2,000 req/s hit a 1,000 req/s pool with an unbounded queue (50 KB/req). At 30 s, what are the queue memory and newest request wait?",
          [
            ["1500", "1.5 GB, 30 s"],
            ["500", "500 MB, 5 s"],
            ["50", "50 MB, 1 s"],
          ],
          state.predicted,
          "1500",
          "The net backlog grows by 1,000 req/s: 30,000 queued × 50 KB = 1.5 GB, and draining 30,000 requests at 1,000/s takes 30 s — six times past the 5 s client timeout."
        )}
      </div>`;

    root.querySelectorAll("[data-policy]").forEach((b) =>
      b.addEventListener("click", () => {
        state.policy = b.dataset.policy;
        render();
      })
    );
    root.querySelectorAll("[data-sec]").forEach((b) =>
      b.addEventListener("click", () => {
        state.sec = Number(b.dataset.sec);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.policy = "unbounded";
        state.sec = 30;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.12B — Carrier thread scheduling: co_await vs. blocking syscall
   ========================================================================= */
const CORO_MODES = {
  async: {
    label: "co_await (non-blocking)",
    code: "User u = co_await db.load_user(req.id);  // suspends frame, frees carrier",
    steps: [
      {
        carrier: ["idle", "", "", ""],
        rows: [
          ["ready", "", "", ""],
          ["ready", "", "", ""],
          ["ready", "", "", ""],
        ],
        note: "Three requests (Coroutines A, B, C) share 1 carrier thread. Each awaits a 40 ms database call.",
        cls: "",
      },
      {
        carrier: ["run A", "", "", ""],
        rows: [
          ["run -> await", "", "", ""],
          ["ready", "", "", ""],
          ["ready", "", "", ""],
        ],
        note: "Coro A starts, hits <code>co_await db.load_user()</code>, saves its frame on the heap, and hands the carrier thread right back to the scheduler.",
        cls: "",
      },
      {
        carrier: ["run A", "run B, C", "", ""],
        rows: [
          ["run -> await", "suspended (DB)", "", ""],
          ["ready", "run -> await", "", ""],
          ["ready", "run -> await", "", ""],
        ],
        note: "Without waiting for A's database reply, the carrier runs B and C. Both start their DB queries and suspend.",
        cls: "",
      },
      {
        carrier: ["run A", "run B, C", "epoll_wait", ""],
        rows: [
          ["run -> await", "suspended (DB)", "DB in flight", ""],
          ["ready", "run -> await", "DB in flight", ""],
          ["ready", "run -> await", "DB in flight", ""],
        ],
        note: "All three 40 ms DB queries overlap in flight concurrently while the single carrier thread sleeps in <code>epoll_wait</code>.",
        cls: "",
      },
      {
        carrier: ["run A", "run B, C", "epoll_wait", "resume A,B,C"],
        rows: [
          ["run -> await", "suspended (DB)", "DB in flight", "done (42 ms)"],
          ["ready", "run -> await", "DB in flight", "done (44 ms)"],
          ["ready", "run -> await", "DB in flight", "done (46 ms)"],
        ],
        note: "All three replies arrive around 40 ms; the carrier resumes A, B, and C from their saved frames. Total wall time is ~46 ms instead of 125 ms.",
        cls: "is-ok",
      },
    ],
  },
  blocking: {
    label: "Raw blocking read()",
    code: "ssize_t n = read(blocking_fd, buf, 4096); // sleeps the carrier thread!",
    steps: [
      {
        carrier: ["idle", "", "", ""],
        rows: [
          ["ready", "", "", ""],
          ["ready", "", "", ""],
          ["ready", "", "", ""],
        ],
        note: "Same three coroutines on 1 carrier thread, but Coro A calls a raw blocking OS <code>read()</code> the coroutine runtime cannot intercept.",
        cls: "",
      },
      {
        carrier: ["BLOCKED (A)", "", "", ""],
        rows: [
          ["blocking read", "", "", ""],
          ["starved", "", "", ""],
          ["starved", "", "", ""],
        ],
        note: "Coro A enters blocking <code>read()</code>. The OS kernel puts the entire carrier thread to sleep.",
        cls: "is-warn",
      },
      {
        carrier: ["BLOCKED (A)", "BLOCKED (A)", "", ""],
        rows: [
          ["blocking read", "sleeping 40ms", "", ""],
          ["starved", "STALLED", "", ""],
          ["starved", "STALLED", "", ""],
        ],
        note: "Coroutines B and C are runnable in the queue, but the carrier thread is asleep in the kernel — the scheduler cannot touch them.",
        cls: "is-bad",
      },
      {
        carrier: ["BLOCKED (A)", "BLOCKED (A)", "BLOCKED (A)", ""],
        rows: [
          ["blocking read", "sleeping 40ms", "sleeping 40ms", ""],
          ["starved", "STALLED", "STALLED", ""],
          ["starved", "STALLED", "STALLED", ""],
        ],
        note: "20 ms in: B and C have not even sent their DB requests yet. One blocking call stalls every coroutine on that carrier.",
        cls: "is-bad",
      },
      {
        carrier: ["BLOCKED (A)", "BLOCKED (A)", "BLOCKED (A)", "A done, B starts"],
        rows: [
          ["blocking read", "sleeping 40ms", "sleeping 40ms", "done (42 ms)"],
          ["starved", "STALLED", "STALLED", "starts late!"],
          ["starved", "STALLED", "STALLED", "still waiting"],
        ],
        note: "Only after A's syscall returns at 40 ms can B begin, and C waits behind B. Blocking work must go to a bounded thread pool.",
        cls: "is-bad",
      },
    ],
  },
};

registerWidget("os-06-02-coroutines", (root) => {
  const state = { mode: "async", step: 0, predicted: null };

  function render() {
    const m = CORO_MODES[state.mode];
    const st = Math.min(state.step, m.steps.length - 1);
    const s = m.steps[st];
    const cols = ["0–5 ms", "5–10 ms", "10–40 ms", "40–46 ms"];
    const x0 = 122;
    const cw = 136;

    const cellStyle = (txt) => {
      if (!txt) return { fill: "var(--bone)", stroke: "var(--rule)", text: "var(--slate)" };
      if (txt.includes("BLOCKED") || txt.includes("STALLED") || txt.includes("blocking"))
        return { fill: "var(--rubric-soft)", stroke: "var(--rubric)", text: "var(--rubric)" };
      if (txt.includes("starved") || txt.includes("late") || txt.includes("waiting") || txt.includes("sleeping"))
        return { fill: "var(--warn-soft)", stroke: "var(--warn)", text: "var(--ink)" };
      if (txt.includes("done") || txt.includes("run") || txt.includes("resume"))
        return { fill: "var(--ok-soft)", stroke: "var(--ok)", text: "var(--ok)" };
      return { fill: "var(--bone-recessed)", stroke: "var(--rule-strong)", text: "var(--ink-2)" };
    };

    const head = cols
      .map((c, i) => T(x0 + i * cw + cw / 2, 18, c, { size: 9.5, bold: true, anchor: "middle", fill: "var(--slate)" }))
      .join("");

    const rowSvg = (label, cells, y, boldLabel) => `
      ${T(14, y + 21, label, { size: 10, bold: boldLabel, fill: boldLabel ? "var(--ink)" : "var(--ink-2)" })}
      ${cells
        .map((txt, i) => {
          const stc = cellStyle(txt);
          const cur = i === st - 1;
          return `${R(x0 + i * cw, y, cw - 4, 32, {
            fill: stc.fill,
            stroke: cur ? "var(--ink)" : stc.stroke,
            sw: cur ? 1.5 : 1,
          })}${txt ? T(x0 + i * cw + (cw - 4) / 2, y + 20, txt, { size: 9.5, bold: true, anchor: "middle", fill: stc.text }) : ""}`;
        })
        .join("")}`;

    const svg = `
      <svg viewBox="0 0 680 186" role="img" aria-label="Single carrier thread and three coroutines across four time slices">
        ${head}
        ${rowSvg("Carrier thread", s.carrier, 26, true)}
        <line x1="14" y1="67" x2="664" y2="67" stroke="var(--rule)" stroke-dasharray="3 3"/>
        ${rowSvg("Coro A", s.rows[0], 76, false)}
        ${rowSvg("Coro B", s.rows[1], 112, false)}
        ${rowSvg("Coro C", s.rows[2], 148, false)}
      </svg>`;

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.12B</span>
            <h4 class="lab-title">Carrier Thread Scheduling: co_await vs. Blocking Syscall</h4>
          </div>
          ${detent(
            "mode",
            Object.entries(CORO_MODES).map(([k, v]) => [k, v.label]),
            state.mode
          )}
        </div>
        <div class="lab-subbar">
          ${navBar(st, m.steps.length - 1)}
          <span class="lab-toggle">step ${st} / ${m.steps.length - 1}</span>
        </div>
        <div class="lab-body">
          <div class="active-code-strip"><span class="step-badge">${esc(state.mode === "async" ? "async" : "blocking")}</span><span>${esc(m.code)}</span></div>
          <div class="svg-stage">${svg}</div>
          <div class="plate-note ${s.cls}">${s.note}</div>
        </div>
        ${predictBar(
          "Three coroutines share one carrier thread. Coroutine A calls a raw blocking <code>read()</code> for 40 ms. What happens to Coroutines B and C?",
          [
            ["stall", "Both stall for 40 ms"],
            ["preempt", "Scheduler switches to B"],
            ["only_a", "Only A waits"],
          ],
          state.predicted,
          "stall",
          "An unintercepted blocking syscall puts the OS carrier thread itself to sleep, so the coroutine scheduler cannot run B or C until <code>read()</code> returns."
        )}
      </div>`;

    root.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.mode;
        state.step = 0;
        render();
      })
    );
    bindNav(root, state, "step", () => CORO_MODES[state.mode].steps.length - 1, render);
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        state.mode = "blocking";
        state.step = 3;
        render();
      })
    );
  }

  render();
});

/* =========================================================================
   Plate 04.12C — cgroup v2 cpu.max throttling timeline
   ========================================================================= */
registerWidget("os-06-02-cpu-throttle", (root) => {
  const state = { cores: 2, threads: 8, arrival: 30, predicted: null };

  function render() {
    const { cores, threads, arrival } = state;
    const quotaMs = cores * 100;
    const burnMs = Math.min(100, quotaMs / threads);
    const frozenMs = 100 - burnMs;
    const throttled = frozenMs > 0;
    const reqWait = arrival < burnMs ? 0 : 100 - arrival;

    const x0 = 76;
    const scale = 5.6; /* 100 ms = 560 px -> x = 76..636 */
    const burnX = x0 + burnMs * scale;
    const arrX = x0 + arrival * scale;
    const endX = x0 + 560;

    const ticks = [0, 25, 50, 75, 100]
      .map((t) => {
        const tx = x0 + t * scale;
        return `<line x1="${tx}" y1="24" x2="${tx}" y2="176" stroke="var(--rule)"/>
          ${T(tx, 18, `${t} ms`, { size: 9.5, anchor: "middle", fill: "var(--slate)" })}`;
      })
      .join("");

    const laneH = 14;
    const laneGap = 4;
    const topY = 30;
    const totalH = threads * (laneH + laneGap) - laneGap;

    const lanes = Array.from({ length: threads }, (_, k) => {
      const y = topY + k * (laneH + laneGap);
      return `${T(14, y + 11, `Thread ${k + 1}`, { size: 9.5, fill: "var(--ink-2)" })}
        ${R(x0, y, burnMs * scale, laneH, { fill: "var(--ok-soft)", stroke: "var(--ok)" })}`;
    }).join("");

    const frozenOverlay = throttled
      ? `${R(burnX, topY, endX - burnX, totalH, { fill: "var(--rubric-soft)", stroke: "var(--rubric)", dash: true })}
         <line x1="${burnX}" y1="24" x2="${burnX}" y2="178" stroke="var(--rubric)" stroke-width="1.5"/>
         ${T((burnX + endX) / 2, topY + totalH / 2 + 4, `THROTTLED (${frozenMs} ms frozen)`, {
           size: 10.5,
           bold: true,
           anchor: "middle",
           fill: "var(--rubric)",
         })}`
      : "";

    const reqBar =
      reqWait > 0
        ? `<path d="M${arrX} 196 L${endX - 4} 196" stroke="var(--rubric)" stroke-width="2" marker-end="url(#os-06-02-cpu-arr-rubric)"/>
           <line x1="${arrX}" y1="${topY}" x2="${arrX}" y2="200" stroke="var(--rubric)" stroke-dasharray="3 2"/>
           ${T(Math.min(endX - 80, arrX + 4), 212, `req @ ${arrival} ms: waits ${reqWait} ms`, { size: 10, bold: true, fill: "var(--rubric)" })}`
        : `<line x1="${arrX}" y1="${topY}" x2="${arrX}" y2="200" stroke="var(--ok)" stroke-dasharray="3 2"/>
           ${T(Math.min(endX - 140, arrX + 4), 212, `req @ ${arrival} ms: 0 ms wait`, { size: 10, bold: true, fill: "var(--ok)" })}`;

    const svg = `
      <svg viewBox="0 0 680 222" role="img" aria-label="100 ms cgroup CPU period showing thread execution and throttling freeze window">
        <defs>${MK("os-06-02-cpu-arr-rubric", "var(--rubric)")}</defs>
        ${ticks}
        ${lanes}
        ${frozenOverlay}
        ${T(14, 200, "Arrival", { size: 9.5, bold: true, fill: "var(--slate)" })}
        ${reqBar}
      </svg>`;

    const note = throttled
      ? [
          `On an idle 32-core host, all ${threads} threads run at once and burn ${threads} × ${burnMs} ms = ${quotaMs} ms of quota in ${burnMs} ms. Every thread freezes for ${frozenMs} ms; <code>cpu.stat</code> records rising <code>nr_throttled</code> and <code>throttled_usec</code>. Fix: match thread count to quota (${cores}) or raise <code>cpu.max</code>.`,
          reqWait > 0 ? "is-bad" : "is-warn",
        ]
      : [
          `With ${threads} busy thread${threads === 1 ? "" : "s"} and a ${cores}-core quota (${quotaMs} ms per 100 ms), threads never exhaust the quota early. Zero throttling stalls and <code>nr_throttled</code> stays flat.`,
          "is-ok",
        ];

    root.innerHTML = `
      <div class="lab-plate">
        <div class="lab-header">
          <div class="lab-title-group">
            <span class="lab-code">Plate 04.12C</span>
            <h4 class="lab-title">cgroup v2 cpu.max Throttling Timeline</h4>
          </div>
          ${detent(
            "cores",
            [
              [1, "1 core"],
              [2, "2 cores"],
              [4, "4 cores"],
            ],
            cores
          )}
        </div>
        <div class="lab-subbar">
          <div class="lab-controls">
            <span class="lab-toggle">Busy threads:</span>
            ${detent(
              "threads",
              [
                [2, "2"],
                [4, "4"],
                [8, "8"],
              ],
              threads
            )}
          </div>
          <div class="lab-controls">
            <span class="lab-toggle">Req arrives:</span>
            ${detent(
              "arrival",
              [
                [10, "10 ms"],
                [30, "30 ms"],
                [60, "60 ms"],
              ],
              arrival
            )}
          </div>
        </div>
        <div class="lab-body">
          <div class="formula-banner">
            <span>cpu.max = ${cores * 100000} 100000 (${quotaMs} ms / 100 ms) · 32 idle host cores</span>
            <span class="formula-result">${throttled ? `frozen ${frozenMs} ms / period` : "no throttling"}</span>
          </div>
          <div class="svg-stage">${svg}</div>
          <div class="readout-grid">
            <div class="readout-cell"><div class="readout-k">Quota burned in</div><div class="readout-v ${throttled ? "is-warn" : "is-ok"}">${burnMs} ms</div></div>
            <div class="readout-cell"><div class="readout-k">Frozen window</div><div class="readout-v ${throttled ? "is-bad" : "is-ok"}">${frozenMs} ms</div></div>
            <div class="readout-cell"><div class="readout-k">Request wait</div><div class="readout-v ${reqWait > 0 ? "is-bad" : "is-ok"}">${reqWait} ms</div></div>
            <div class="readout-cell"><div class="readout-k">cpu.stat</div><div class="readout-v ${throttled ? "is-bad" : "is-ok"}">${
      throttled ? "nr_throttled ++" : "nr_throttled = 0"
    }</div></div>
          </div>
          <div class="plate-note ${note[1]}">${note[0]}</div>
        </div>
        ${predictBar(
          "A container with <code>cpu.max = 200000 100000</code> (2 cores) runs 8 busy threads on an idle 32-core host. When is quota exhausted, and how long does a request at 30 ms wait?",
          [
            ["25_70", "25 ms; waits 70 ms"],
            ["50_50", "50 ms; waits 50 ms"],
            ["100_0", "100 ms; waits 0 ms"],
          ],
          state.predicted,
          "25_70",
          "All 8 threads run simultaneously on the idle host, spending 8 × 25 ms = 200 ms of quota in 25 ms. The group freezes for 75 ms, stalling a 30 ms arrival for 70 ms."
        )}
      </div>`;

    root.querySelectorAll("[data-cores]").forEach((b) =>
      b.addEventListener("click", () => {
        state.cores = Number(b.dataset.cores);
        render();
      })
    );
    root.querySelectorAll("[data-threads]").forEach((b) =>
      b.addEventListener("click", () => {
        state.threads = Number(b.dataset.threads);
        render();
      })
    );
    root.querySelectorAll("[data-arrival]").forEach((b) =>
      b.addEventListener("click", () => {
        state.arrival = Number(b.dataset.arrival);
        render();
      })
    );
    root.querySelectorAll("[data-pred]").forEach((b) =>
      b.addEventListener("click", () => {
        state.predicted = b.dataset.pred;
        Object.assign(state, { cores: 2, threads: 8, arrival: 30 });
        render();
      })
    );
  }

  render();
});

/* Client runtime for Rubric Reference Setting study site */
(function () {
  "use strict";

  const VISITED_KEY = "ip-visited-v1";
  const LAST_KEY = "ip-last-reading-v1";
  const THEME_KEY = "ip-theme";
  const FOCUS_KEY = "ip-focus";

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  /* ---------- Theme & Mermaid sync ---------- */
  const themeBtn = document.querySelector("[data-toggle-theme]");
  const themeLabel = document.querySelector("[data-theme-label]");

  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function syncThemeLabel() {
    if (themeLabel) {
      themeLabel.textContent = currentTheme() === "dark" ? "Paper" : "Night";
    }
  }

  let mermaidCounter = 0;

  async function renderMermaid() {
    if (typeof window.mermaid === "undefined") return;
    const isDark = currentTheme() === "dark";
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: "loose",
      theme: "base",
      fontFamily: '"Source Serif 4", Georgia, serif',
      flowchart: {
        htmlLabels: true,
        padding: 16,
        subGraphTitleMargin: { top: 6, bottom: 18 },
        nodeSpacing: 44,
        rankSpacing: 48,
      },
      themeVariables: isDark
        ? {
            fontSize: "13px",
            background: "#201d19",
            primaryColor: "#2a2620",
            primaryTextColor: "#ede8dc",
            primaryBorderColor: "#736b5e",
            lineColor: "#a49d8f",
            secondaryColor: "#2e1d1a",
            tertiaryColor: "#1a1815",
            edgeLabelBackground: "#201d19",
            clusterBkg: "#1a1815",
            clusterBorder: "#736b5e",
          }
        : {
            fontSize: "13px",
            background: "#faf7f0",
            primaryColor: "#f3eee3",
            primaryTextColor: "#1a1a1a",
            primaryBorderColor: "#1a1a1a",
            lineColor: "#1a1a1a",
            secondaryColor: "#f2e1da",
            tertiaryColor: "#ebe4d5",
            edgeLabelBackground: "#faf7f0",
            clusterBkg: "#f3eee3",
            clusterBorder: "#59554d",
          },
    });

    const hosts = Array.from(document.querySelectorAll(".mermaid-host[data-mermaid-src]"));
    for (const host of hosts) {
      const src = host.getAttribute("data-mermaid-src") || "";
      if (!src.trim()) continue;
      try {
        mermaidCounter += 1;
        const { svg } = await window.mermaid.render(`mmd-plate-${mermaidCounter}`, src);
        host.innerHTML = svg;
      } catch (_) {
        // Keep readable fallback text if Mermaid cannot parse or CDN is offline
      }
    }
  }

  if (themeBtn) {
    syncThemeLabel();
    themeBtn.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_) {}
      syncThemeLabel();
      renderMermaid();
      document.dispatchEvent(new CustomEvent("ip:theme", { detail: { theme: next } }));
    });
  }

  /* ---------- Focus mode & Mobile rail ---------- */
  const focusBtn = document.querySelector("[data-toggle-focus]");
  function syncFocusBtn() {
    if (!focusBtn) return;
    const on = document.documentElement.classList.contains("is-focus");
    focusBtn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  if (focusBtn) {
    syncFocusBtn();
    focusBtn.addEventListener("click", () => {
      const on = document.documentElement.classList.toggle("is-focus");
      try {
        localStorage.setItem(FOCUS_KEY, on ? "1" : "0");
      } catch (_) {}
      syncFocusBtn();
    });
  }

  const railToggle = document.querySelector("[data-toggle-rail]");
  if (railToggle) {
    railToggle.addEventListener("click", () => {
      const open = document.body.classList.toggle("rail-open");
      railToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  /* ---------- Visited lessons & Current Reading folio ---------- */
  const pageId = document.body.dataset.pageId || "";
  const pageMeta = (() => {
    try {
      return JSON.parse(document.body.dataset.pageMeta || "{}");
    } catch (_) {
      return {};
    }
  })();

  const visited = new Set(readJSON(VISITED_KEY, []));

  if (pageMeta.isLesson && pageId) {
    writeJSON(LAST_KEY, {
      id: pageId,
      title: pageMeta.title || document.title,
      running: pageMeta.running || "",
    });
  }

  function paintVisited() {
    document.querySelectorAll("[data-page-id]").forEach((el) => {
      if (el.tagName === "A") {
        el.classList.toggle("is-visited", visited.has(el.dataset.pageId));
      }
    });
    document.querySelectorAll("[data-track-lessons]").forEach((row) => {
      try {
        const ids = JSON.parse(row.dataset.trackLessons || "[]");
        const done = ids.filter((id) => visited.has(id)).length;
        const target = row.querySelector("[data-track-visited]");
        if (target) target.textContent = `${done} / ${ids.length} read`;
      } catch (_) {}
    });
    const markBtn = document.querySelector("[data-mark-read]");
    const statusBox = document.querySelector("[data-folio-status]");
    if (markBtn && statusBox && pageMeta.isLesson) {
      statusBox.hidden = false;
      const isRead = visited.has(pageId);
      markBtn.innerHTML = isRead
        ? '<span class="btn-detent" aria-hidden="true"></span><span>Read (unmark)</span>'
        : "Mark lesson read";
      markBtn.classList.toggle("is-active", isRead);
    }
  }

  const markBtn = document.querySelector("[data-mark-read]");
  if (markBtn && pageMeta.isLesson) {
    markBtn.addEventListener("click", () => {
      if (visited.has(pageId)) visited.delete(pageId);
      else visited.add(pageId);
      writeJSON(VISITED_KEY, Array.from(visited));
      paintVisited();
    });
  }

  // Update Home "Current Reading" folio box if user has opened a lesson before
  const resumeBox = document.querySelector("[data-resume-box]");
  if (resumeBox) {
    const last = readJSON(LAST_KEY, null);
    if (last && last.id) {
      const rTitle = resumeBox.querySelector("[data-resume-title]");
      const rSub = resumeBox.querySelector("[data-resume-sub]");
      const rLink = resumeBox.querySelector("[data-resume-link]");
      if (rTitle) rTitle.textContent = last.title;
      if (rSub && last.running) rSub.textContent = last.running;
      if (rLink) rLink.setAttribute("href", last.id);
    }
  }
  paintVisited();

  // Keep active sidebar link visible inside the rail
  const activeNav = document.querySelector(".left-rail .is-active");
  if (activeNav) {
    activeNav.scrollIntoView({ block: "nearest" });
  }

  /* ---------- Right-rail scroll spy ---------- */
  const tocLinks = Array.from(document.querySelectorAll(".toc-link[data-toc-target]"));
  if (tocLinks.length > 0) {
    const headings = tocLinks
      .map((link) => ({ link, el: document.getElementById(link.dataset.tocTarget) }))
      .filter((x) => x.el);

    function updateActiveToc() {
      const threshold = 110;
      let active = headings[0];
      for (const h of headings) {
        if (h.el.getBoundingClientRect().top <= threshold) {
          active = h;
        } else {
          break;
        }
      }
      for (const h of headings) {
        h.link.classList.toggle("is-active", h === active);
      }
    }

    let ticking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(() => {
            updateActiveToc();
            ticking = false;
          });
        }
      },
      { passive: true }
    );
    updateActiveToc();
  }

  /* ---------- Copy code buttons ---------- */
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.closest(".code-frame")?.querySelector("pre code")?.textContent || "";
      navigator.clipboard?.writeText(code).then(() => {
        btn.textContent = "Copied";
        btn.classList.add("is-copied");
        setTimeout(() => {
          btn.textContent = "Copy";
          btn.classList.remove("is-copied");
        }, 1400);
      });
    });
  });

  /* ---------- Q&A Flashcard Drill Toolbar ---------- */
  const qaToolbar = document.querySelector("[data-qa-toolbar]");
  if (qaToolbar) {
    const cards = Array.from(document.querySelectorAll(".qa-card"));
    const tally = qaToolbar.querySelector("[data-qa-tally]");
    let activeFilter = "all";
    let studyMode = false;

    function updateTally() {
      const visible = cards.filter((c) => !c.classList.contains("is-hidden"));
      if (!studyMode) {
        tally.textContent = `${visible.length} of ${cards.length} cards shown`;
        return;
      }
      const got = visible.filter((c) => c.dataset.recall === "got").length;
      const missed = visible.filter((c) => c.dataset.recall === "missed").length;
      const left = visible.length - got - missed;
      tally.textContent = `Drill Mode · Recalled: ${got} · Missed: ${missed} · Remaining: ${left}`;
    }

    function applyFilter(prio) {
      activeFilter = prio;
      cards.forEach((c) => {
        const show = prio === "all" || c.dataset.prio === prio;
        c.classList.toggle("is-hidden", !show);
      });
      qaToolbar.querySelectorAll("[data-filter]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.filter === prio);
      });
      updateTally();
    }

    qaToolbar.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => applyFilter(btn.dataset.filter));
    });

    qaToolbar.querySelectorAll("[data-qa-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.qaAction;
        if (act === "reveal") {
          cards.forEach((c) => {
            if (!c.classList.contains("is-hidden")) c.open = true;
          });
        } else if (act === "hide") {
          cards.forEach((c) => {
            c.open = false;
          });
        } else if (act === "study") {
          studyMode = !studyMode;
          btn.classList.toggle("is-active", studyMode);
          cards.forEach((c) => {
            c.open = false;
            delete c.dataset.recall;
            c.querySelectorAll(".qa-mark").forEach((m) => m.classList.remove("is-picked"));
            const bar = c.querySelector(".qa-self-check");
            if (bar) bar.hidden = !studyMode;
          });
          updateTally();
        } else if (act === "shuffle") {
          const parent = cards[0]?.parentElement;
          if (!parent) return;
          for (let i = cards.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cards[i], cards[j]] = [cards[j], cards[i]];
          }
          cards.forEach((c) => parent.appendChild(c));
        }
      });
    });

    cards.forEach((card) => {
      card.querySelectorAll(".qa-mark").forEach((btn) => {
        btn.addEventListener("click", () => {
          card.dataset.recall = btn.dataset.mark;
          card.querySelectorAll(".qa-mark").forEach((m) => m.classList.toggle("is-picked", m === btn));
          updateTally();
        });
      });
    });

    updateTally();
  }

  /* ---------- Search Index Drawer ---------- */
  const drawer = document.getElementById("search-drawer");
  const searchInput = document.getElementById("search-input");
  const searchResults = document.getElementById("search-results");
  const rootPrefix = document.body.dataset.rootPrefix || "";
  let indexCache = null;
  let selectedIdx = 0;

  async function ensureIndex() {
    if (indexCache) return indexCache;
    try {
      const res = await fetch(document.body.dataset.searchIndex);
      indexCache = await res.json();
    } catch (_) {
      indexCache = [];
    }
    return indexCache;
  }

  function renderHits(query) {
    const q = query.trim().toLowerCase();
    const list = indexCache || [];
    let hits;
    if (!q) {
      hits = list.slice(0, 14);
    } else {
      const terms = q.split(/\s+/);
      hits = list
        .map((item) => {
          const hay = `${item.title} ${item.context} ${item.headings.join(" ")} ${item.excerpt}`.toLowerCase();
          if (!terms.every((t) => hay.includes(t))) return null;
          let score = 0;
          if (item.title.toLowerCase().includes(q)) score += 10;
          if (item.context.toLowerCase().includes(q)) score += 4;
          if (item.headings.some((h) => h.toLowerCase().includes(q))) score += 3;
          return { item, score };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20)
        .map((x) => x.item);
    }
    selectedIdx = 0;
    if (!hits.length) {
      searchResults.innerHTML = `<div class="search-empty">No lessons match "${query.replace(/[<>&"]/g, "")}".</div>`;
      return;
    }
    searchResults.innerHTML = hits
      .map(
        (h, i) => `
      <a class="search-hit${i === 0 ? " is-selected" : ""}" href="${rootPrefix}${h.url}">
        <div class="search-hit-ctx">${h.context}${h.cards ? ` · ${h.cards} cards` : ""}</div>
        <div class="search-hit-title">${h.title}</div>
        ${h.excerpt ? `<div class="search-hit-excerpt">${h.excerpt}</div>` : ""}
      </a>`
      )
      .join("");
  }

  async function openSearch() {
    if (!drawer) return;
    drawer.hidden = false;
    await ensureIndex();
    renderHits(searchInput.value);
    searchInput.focus();
    searchInput.select();
  }

  function closeSearch() {
    if (drawer) drawer.hidden = true;
  }

  document.querySelectorAll("[data-open-search]").forEach((b) => b.addEventListener("click", openSearch));
  document.querySelectorAll("[data-close-search]").forEach((b) => b.addEventListener("click", closeSearch));

  if (searchInput) {
    searchInput.addEventListener("input", () => renderHits(searchInput.value));
    searchInput.addEventListener("keydown", (e) => {
      const items = Array.from(searchResults.querySelectorAll(".search-hit"));
      if (!items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle("is-selected", i === selectedIdx));
        items[selectedIdx].scrollIntoView({ block: "nearest" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + items.length) % items.length;
        items.forEach((el, i) => el.classList.toggle("is-selected", i === selectedIdx));
        items[selectedIdx].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        items[selectedIdx]?.click();
      }
    });
  }

  /* ---------- Global keyboard shortcuts ---------- */
  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    const inField = tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable;
    if (e.key === "Escape") {
      closeSearch();
      document.body.classList.remove("rail-open");
      return;
    }
    if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/") {
      e.preventDefault();
      openSearch();
    } else if (e.key === "[") {
      const prev = document.querySelector("[data-prev-link]");
      if (prev) prev.click();
    } else if (e.key === "]") {
      const next = document.querySelector("[data-next-link]");
      if (next) next.click();
    }
  });

  /* ---------- Progressive enhancement: KaTeX, Highlight.js, Mermaid ---------- */
  window.addEventListener("DOMContentLoaded", () => {
    if (typeof window.renderMathInElement === "function") {
      window.renderMathInElement(document.getElementById("main-content"), {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
      });
    }
    if (typeof window.hljs !== "undefined") {
      document.querySelectorAll(".code-frame pre code").forEach((block) => {
        window.hljs.highlightElement(block);
      });
    }
    renderMermaid();
  });
})();

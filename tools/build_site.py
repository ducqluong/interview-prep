#!/usr/bin/env python3
"""Build a local static HTML study site in build/site/ from the Markdown notes.

    .venv/bin/python tools/build_site.py
    python3 tools/build_site.py --serve

Never modifies any file under courses/ and leaves tools/build.py untouched.
"""

from __future__ import annotations

import argparse
import glob
import html
import http.server
import json
import os
import re
import shutil
import socketserver
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Allow running with system python3 when dependencies live in .venv
try:
    import markdown
except ModuleNotFoundError:
    for site_pkg in sorted((ROOT / ".venv").glob("lib/python*/site-packages")):
        sys.path.insert(0, str(site_pkg))
    import markdown  # noqa: E402

SITE_SRC = ROOT / "tools" / "site"
WIDGETS_SRC = ROOT / "tools" / "widgets"
OUT = ROOT / "build" / "site"

# Widget injection manifests: one JSON list per track under tools/widgets/manifests/,
# each entry mapping a lesson file + target heading to a focused micro-plate.
MANIFESTS_SRC = WIDGETS_SRC / "manifests"
WIDGETS: list[dict] = []
MOUNTED: set[str] = set()


def load_widgets(tracks: list[str] | None = None) -> list[dict]:
    """Load and validate every manifest; raise on any broken entry.

    tracks restricts loading to manifests whose filename starts with one of the given
    two-digit track numbers (e.g. ["04"]), so one track can be verified in isolation.
    """
    entries: list[dict] = []
    seen: dict[str, str] = {}
    errors: list[str] = []
    for mf in sorted(MANIFESTS_SRC.glob("*.json")):
        if tracks and not any(mf.name.startswith(f"{t}-") for t in tracks):
            continue
        try:
            items = json.loads(mf.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"{mf.name}: invalid JSON ({exc})")
            continue
        for i, w in enumerate(items):
            where = f"{mf.name}[{i}]"
            missing = [k for k in ("file", "section_heading", "widget_id", "script") if not w.get(k)]
            if missing:
                errors.append(f"{where}: missing keys {missing}")
                continue
            if not (ROOT / w["file"]).is_file():
                errors.append(f"{where}: lesson file not found: {w['file']}")
            if not (WIDGETS_SRC / w["script"]).is_file():
                errors.append(f"{where}: script not found: tools/widgets/{w['script']}")
            if w["widget_id"] in seen:
                errors.append(f"{where}: duplicate widget_id {w['widget_id']!r} (also in {seen[w['widget_id']]})")
            seen[w["widget_id"]] = where
            entries.append({**w, "_where": where})
    if errors:
        raise RuntimeError("Broken widget manifest entries:\n  " + "\n  ".join(errors))
    return entries


ARENAS = [
    ("A1", "algorithms", "Algorithms", "One template per category and timed unaided problems."),
    ("A2", "practical-coding", "Practical Coding & LLD", "45-minute machine coding, class design, and live debugging."),
    ("A3", "system-design", "System Design", "45-minute blank-page architecture, patterns, and 12 worked breakdowns."),
]

CARD_RE = re.compile(
    r"(?:<!--\s*id:\s*([a-z0-9-]+)(?:\s+(p[012]))?\s*-->\s*)?<details>\s*<summary>(.*?)</summary>(.*?)</details>",
    re.S,
)
FENCE_RE = re.compile(r"^([ \t]*)(`{3,}|~{3,})([^\n]*)\n(.*?)^\1\2[ \t]*$", re.M | re.S)
INLINE_CODE_RE = re.compile(r"(`+)([^`\n]+?)\1")
DISPLAY_MATH_RE = re.compile(r"\$\$(.+?)\$\$", re.S)
INLINE_MATH_RE = re.compile(r"(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$")
HTML_TAG_RE = re.compile(r"<[^>]+>")
PRIO_SPAN_RE = re.compile(r'<span\s+style="[^"]*">\s*(P[012])\s*</span>')


def strip_tags(text: str) -> str:
    return html.unescape(HTML_TAG_RE.sub("", text)).strip()


def slugify(text: str) -> str:
    clean = strip_tags(text).lower()
    clean = re.sub(r"[^a-z0-9\s-]", "", clean)
    clean = re.sub(r"\s+", "-", clean).strip("-")
    return clean or "section"


def first_heading(text: str, fallback: str) -> str:
    m = re.search(r"^#\s+(.+)$", text, re.M)
    if m:
        return re.sub(r"`([^`]+)`", r"\1", m.group(1).strip())
    return fallback


def first_paragraph(text: str) -> str:
    body = re.sub(r"^#\s+.+\n+", "", text.strip(), count=1)
    for block in re.split(r"\n\s*\n", body):
        b = block.strip()
        if not b or b.startswith(("#", "|", "-", "*", ">", "```", "---", "<")):
            continue
        clean = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", b)
        clean = re.sub(r"[*_`]", "", clean)
        clean = " ".join(clean.split())
        if len(clean) > 220:
            clean = clean[:217].rsplit(" ", 1)[0] + "…"
        return clean
    return ""


def slug_title(name: str) -> str:
    stripped = re.sub(r"^\d\d-", "", name)
    return stripped.replace("-", " ").title()


def rel_html_for(md_path: Path) -> str:
    rel = md_path.relative_to(ROOT)
    if rel == Path("README.md"):
        return "index.html"
    if rel == Path("ROADMAP.md"):
        return "roadmap.html"
    return rel.with_suffix(".html").as_posix()


def rel_url(from_html: str, to_html: str) -> str:
    from_dir = Path(from_html).parent
    return Path(os.path.relpath(to_html, from_dir)).as_posix()


def parse_roadmap_focus() -> dict[str, str]:
    roadmap = ROOT / "ROADMAP.md"
    focus: dict[str, str] = {}
    if not roadmap.exists():
        return focus
    for line in roadmap.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\|\s*(\d\d)\s*\|\s*\[[^\]]+\]\([^)]+\)\s*\|\s*(.+?)\s*\|$", line)
        if m:
            txt = re.sub(r"`([^`]+)`", r"\1", m.group(2).strip())
            focus[m.group(1)] = txt
    return focus


def discover_corpus() -> dict:
    roadmap_focus = parse_roadmap_focus()
    tracks = []
    linear_lessons = []
    all_md_paths: set[Path] = set()

    for track_dir in sorted(ROOT.glob("courses/[0-9][0-9]-*")):
        if not track_dir.is_dir():
            continue
        track_num = track_dir.name[:2]
        readme = track_dir / "README.md"
        readme_text = readme.read_text(encoding="utf-8") if readme.exists() else ""
        track_title = first_heading(readme_text, slug_title(track_dir.name))
        if readme.exists():
            all_md_paths.add(readme)

        modules = []
        direct_lessons = []
        track_cards = 0
        track_lessons = 0

        # Map module number -> exact title from track README table when available
        mod_titles_from_readme: dict[str, str] = {}
        for line in readme_text.splitlines():
            mm = re.match(r"^\|\s*(\d\d)\s*\|\s*([^|]+?)\s*\|", line)
            if mm:
                mod_titles_from_readme[mm.group(1)] = mm.group(2).strip()

        for entry in sorted(track_dir.iterdir()):
            if entry.is_file() and re.match(r"^\d\d-.*\.md$", entry.name):
                text = entry.read_text(encoding="utf-8")
                card_count = text.count("<details>")
                track_cards += card_count
                track_lessons += 1
                all_md_paths.add(entry)
                item = {
                    "path": entry,
                    "html": rel_html_for(entry),
                    "num": entry.name[:2],
                    "code": f"{track_num}.{entry.name[:2]}",
                    "title": first_heading(text, slug_title(entry.stem)),
                    "cards": card_count,
                    "track_num": track_num,
                    "track_title": track_title,
                    "module_title": None,
                }
                direct_lessons.append(item)
                linear_lessons.append(item)
            elif entry.is_dir() and re.match(r"^\d\d-", entry.name):
                mod_num = entry.name[:2]
                mod_readme = entry / "README.md"
                if mod_readme.exists():
                    mod_title = first_heading(mod_readme.read_text(encoding="utf-8"), slug_title(entry.name))
                    all_md_paths.add(mod_readme)
                else:
                    mod_title = mod_titles_from_readme.get(mod_num) or slug_title(entry.name)
                mod_lessons = []
                for sub in sorted(entry.glob("[0-9][0-9]-*.md")):
                    text = sub.read_text(encoding="utf-8")
                    card_count = text.count("<details>")
                    track_cards += card_count
                    track_lessons += 1
                    all_md_paths.add(sub)
                    item = {
                        "path": sub,
                        "html": rel_html_for(sub),
                        "num": sub.name[:2],
                        "code": f"{track_num}.{mod_num}.{sub.name[:2]}",
                        "title": first_heading(text, slug_title(sub.stem)),
                        "cards": card_count,
                        "track_num": track_num,
                        "track_title": track_title,
                        "module_num": mod_num,
                        "module_title": mod_title,
                    }
                    mod_lessons.append(item)
                    linear_lessons.append(item)
                modules.append({
                    "num": mod_num,
                    "title": mod_title,
                    "readme_html": rel_html_for(mod_readme) if mod_readme.exists() else None,
                    "lessons": mod_lessons,
                })

        tracks.append({
            "num": track_num,
            "slug": track_dir.name,
            "title": track_title,
            "focus": roadmap_focus.get(track_num) or first_paragraph(readme_text),
            "readme_html": rel_html_for(readme) if readme.exists() else None,
            "modules": modules,
            "direct_lessons": direct_lessons,
            "lesson_count": track_lessons,
            "card_count": track_cards,
        })

    arenas = []
    for code, folder, label, summary in ARENAS:
        arena_dir = ROOT / "courses" / folder
        if not arena_dir.exists():
            continue
        readme = arena_dir / "README.md"
        pages = []
        for md in sorted(arena_dir.rglob("*.md")):
            all_md_paths.add(md)
            if md == readme or md.name == "AGENTS.md":
                continue
            rel_sub = md.relative_to(arena_dir)
            text = md.read_text(encoding="utf-8")
            title = first_heading(text, slug_title(md.stem))
            if md.name in ("GUIDE.md", "PRACTICE.md") and len(rel_sub.parts) >= 2:
                parent_name = " / ".join(slug_title(p) for p in rel_sub.parts[:-1])
                group = parent_name
                short = "Guide" if md.name == "GUIDE.md" else "Practice"
                display = f"{parent_name} — {short}"
            elif len(rel_sub.parts) >= 2:
                group = slug_title(rel_sub.parts[0])
                display = title
            else:
                group = "Overview"
                display = title
            pages.append({
                "path": md,
                "html": rel_html_for(md),
                "group": group,
                "title": display,
                "raw_title": title,
                "arena_code": code,
                "arena_label": label,
            })
        arenas.append({
            "code": code,
            "slug": folder,
            "label": label,
            "summary": summary,
            "readme_html": rel_html_for(readme) if readme.exists() else None,
            "pages": pages,
        })

    for extra in (ROOT / "ROADMAP.md", ROOT / "resources" / "README.md"):
        if extra.exists():
            all_md_paths.add(extra)

    return {
        "tracks": tracks,
        "arenas": arenas,
        "linear_lessons": linear_lessons,
        "all_md_paths": sorted(all_md_paths),
    }


def render_inline_md(text: str) -> str:
    # Protect raw HTML <code>...</code> spans (e.g. sizeof(int*) and sizeof(char*))
    # so Markdown does not pair asterisks/underscores across separate <code> tags.
    stashed: dict[str, str] = {}

    def _keep(m: re.Match) -> str:
        k = f"@@HCODE_{len(stashed)}@@"
        stashed[k] = m.group(0)
        return k

    safe = re.sub(r"<code>.*?</code>", _keep, text.strip(), flags=re.S)
    rendered = markdown.markdown(safe, extensions=["fenced_code", "tables", "sane_lists"])
    for k, v in stashed.items():
        rendered = rendered.replace(k, v)
    m = re.fullmatch(r"<p>(.*)</p>", rendered.strip(), re.S)
    return m.group(1) if m else rendered


def render_markdown_body(md_text: str, source_path: Path, page_html: str) -> tuple[str, str, list[dict], int, list[str]]:
    """Convert lesson Markdown to HTML, returning (title, html_body, toc_items, card_count, widget_scripts)."""
    title = first_heading(md_text, slug_title(source_path.stem))
    # Strip the leading H1 since the page header renders it cleanly above the rubric rule
    body = re.sub(r"^\s*#\s+.+\n?", "", md_text, count=1)

    # Normalize Track README inline-styled priority pills to semantic badges
    body = PRIO_SPAN_RE.sub(lambda m: f'<span class="prio-badge prio-{m.group(1).lower()}">{m.group(1)}</span>', body)

    tokens: dict[str, str] = {}

    def stash(html_snippet: str) -> str:
        key = f"@@STASH_{len(tokens)}@@"
        tokens[key] = html_snippet
        return key

    # 1. Extract <details> Q&A cards first so their inner Markdown renders cleanly
    card_count = 0

    def replace_card(m: re.Match) -> str:
        nonlocal card_count
        card_count += 1
        card_id = m.group(1) or f"card-{card_count}"
        prio = (m.group(2) or "p0").lower()
        q_html = render_inline_md(m.group(3))
        a_html = markdown.markdown(m.group(4).strip(), extensions=["fenced_code", "tables", "sane_lists"])
        snippet = (
            f'<details class="qa-card" data-card-id="{html.escape(card_id)}" data-prio="{prio}">'
            f'<summary class="qa-summary">'
            f'<span class="qa-detent" aria-hidden="true"></span>'
            f'<span class="qa-question">{q_html}</span>'
            f'<span class="prio-badge prio-{prio}">{prio.upper()}</span>'
            f'</summary>'
            f'<div class="qa-answer">'
            f'<div class="qa-answer-body">{a_html}</div>'
            f'<div class="qa-self-check" hidden>'
            f'<span class="qa-check-label">Recall verdict</span>'
            f'<button type="button" class="qa-mark" data-mark="got">Recalled</button>'
            f'<button type="button" class="qa-mark" data-mark="missed">Missed</button>'
            f'</div>'
            f'</div>'
            f'</details>'
        )
        return "\n\n" + stash(snippet) + "\n\n"

    body = CARD_RE.sub(replace_card, body)

    # 2. Protect fenced code blocks (and turn mermaid fences into <figure class="mermaid-plate">)
    def replace_fence(m: re.Match) -> str:
        indent, fence, info, code = m.group(1), m.group(2), m.group(3).strip(), m.group(4)
        lang = info.split()[0].lower() if info else ""
        if lang == "mermaid":
            escaped = html.escape(code.strip(), quote=True)
            return (
                f"\n\n{indent}"
                + stash(
                    f'<figure class="mermaid-plate">'
                    f'<figcaption class="plate-caption">Diagram</figcaption>'
                    f'<div class="mermaid-host" data-mermaid-src="{escaped}"><pre class="mermaid-fallback">{escaped}</pre></div>'
                    f"</figure>"
                )
                + "\n\n"
            )
        # Keep non-mermaid code block stashed as pre/code so math scanner never touches $ in code
        lang_attr = f' class="language-{html.escape(lang)}"' if lang else ""
        lang_label = html.escape(lang) if lang else "text"
        # Dedent fenced block content by fence indent if indented inside a list item
        if indent:
            lines = [ln[len(indent):] if ln.startswith(indent) else ln for ln in code.splitlines()]
            code = "\n".join(lines)
        escaped = html.escape(code.rstrip("\n"))
        return (
            f"\n\n{indent}"
            + stash(
                f'<div class="code-frame" data-lang="{lang_label}">'
                f'<div class="code-bar">'
                f'<span class="code-lang">{lang_label}</span>'
                f'<button type="button" class="copy-btn" aria-label="Copy code">Copy</button>'
                f'</div>'
                f'<pre><code{lang_attr}>{escaped}</code></pre>'
                f'</div>'
            )
            + "\n\n"
        )

    body = FENCE_RE.sub(replace_fence, body)

    # 3. Protect inline code spans before scanning for LaTeX
    inline_codes: dict[str, str] = {}

    def stash_inline_code(m: re.Match) -> str:
        key = f"@@ICODE_{len(inline_codes)}@@"
        inline_codes[key] = m.group(0)
        return key

    body = INLINE_CODE_RE.sub(stash_inline_code, body)

    # 4. Protect display and inline LaTeX math from Markdown emphasis/underscore parsing
    def stash_display_math(m: re.Match) -> str:
        raw = html.escape(m.group(1).strip())
        return "\n\n" + stash(f'<div class="math-display">$${raw}$$</div>') + "\n\n"

    def stash_inline_math(m: re.Match) -> str:
        raw = html.escape(m.group(1).strip())
        return stash(f'<span class="math-inline">${raw}$</span>')

    body = DISPLAY_MATH_RE.sub(stash_display_math, body)
    body = INLINE_MATH_RE.sub(stash_inline_math, body)

    # Restore inline code spans so Markdown renders them as <code>...</code>
    for k, v in inline_codes.items():
        body = body.replace(k, v)

    # 5. Convert Markdown to HTML (tab_length=2 preserves 2/3-space nested lists)
    md_conv = markdown.Markdown(extensions=["tables", "sane_lists"], tab_length=2)
    rendered = md_conv.convert(body)

    # Restore stashed blocks
    for k, v in tokens.items():
        rendered = rendered.replace(f"<p>{k}</p>", v).replace(k, v)

    # 6. Assign unique heading IDs and collect TOC items (h2 and h3)
    toc_items: list[dict] = []
    used_ids: dict[str, int] = {}

    def add_heading_id(m: re.Match) -> str:
        tag = m.group(1)
        inner = m.group(2)
        plain = strip_tags(inner)
        base = slugify(plain)
        count = used_ids.get(base, 0)
        used_ids[base] = count + 1
        hid = base if count == 0 else f"{base}-{count}"
        level = int(tag[1])
        if level in (2, 3):
            toc_items.append({"id": hid, "level": level, "text": plain})
        return f'<{tag} id="{hid}">{inner}</{tag}>'

    rendered = re.sub(r"<(h[2-4])>(.*?)</\1>", add_heading_id, rendered, flags=re.S)

    # 7. Wrap tables for clean horizontal scrolling, bind step numbers before code,
    # and keep short parenthetical units inside <th> cleanly grouped.
    rendered = re.sub(r"(<td>\d+\.)\s+(<code>)", r"\1&nbsp;\2", rendered)

    def format_th(m: re.Match) -> str:
        inner = m.group(1)
        # Keep short parenthetical notes (e.g. "(x, 4 bytes)", "(nm)") together on a calm sub-span
        inner = re.sub(
            r"\s*(\([^()]{1,28}\))",
            lambda pm: f' <span class="th-note">{pm.group(1)}</span>',
            inner,
        )
        return f"<th>{inner}</th>"

    rendered = re.sub(r"<th>(.*?)</th>", format_th, rendered, flags=re.S)
    rendered = re.sub(r"<table>(.*?)</table>", r'<div class="table-wrap"><table>\1</table></div>', rendered, flags=re.S)

    # 8. Rewrite relative Markdown links (.md -> .html)
    def rewrite_href(m: re.Match) -> str:
        href = m.group(1)
        if href.startswith(("http://", "https://", "mailto:", "#")):
            if href.startswith(("http://", "https://")):
                return f'href="{href}" target="_blank" rel="noopener"'
            return f'href="{href}"'
        target, sep, frag = href.partition("#")
        if target.endswith(".md"):
            resolved = (source_path.parent / target).resolve()
            try:
                resolved.relative_to(ROOT)
                dest_html = rel_html_for(resolved)
                new_href = rel_url(page_html, dest_html) + (f"#{frag}" if sep else "")
                return f'href="{html.escape(new_href)}"'
            except ValueError:
                pass
        return f'href="{href}"'

    rendered = re.sub(r'href="([^"]+)"', rewrite_href, rendered)

    # 9. Inject Q&A drill toolbar right after the Q&A h2 heading
    if card_count > 0:
        qa_bar = (
            '<div class="qa-toolbar" data-qa-toolbar>'
            '<div class="qa-filters" role="group" aria-label="Filter flashcards by priority">'
            '<button type="button" class="detent-btn is-active" data-filter="all">All</button>'
            '<button type="button" class="detent-btn" data-filter="p0">P0</button>'
            '<button type="button" class="detent-btn" data-filter="p1">P1</button>'
            '<button type="button" class="detent-btn" data-filter="p2">P2</button>'
            '</div>'
            '<div class="qa-actions">'
            '<button type="button" class="detent-btn" data-qa-action="study">Drill Mode</button>'
            '<button type="button" class="detent-btn" data-qa-action="reveal">Reveal All</button>'
            '<button type="button" class="detent-btn" data-qa-action="hide">Hide All</button>'
            '<button type="button" class="detent-btn" data-qa-action="shuffle">Shuffle</button>'
            '</div>'
            '<div class="qa-tally" data-qa-tally aria-live="polite"></div>'
            '</div>'
        )
        rendered = re.sub(r'(<h2 id="qa">.*?</h2>)', r"\1\n" + qa_bar, rendered, count=1, flags=re.S)

    # 10. Inject interactive widget mounts at the end of matching sections
    rel_src = source_path.relative_to(ROOT).as_posix()
    page_widgets = [w for w in WIDGETS if w["file"] == rel_src]
    widget_scripts: list[str] = []

    for w in page_widgets:
        target_slug = slugify(w["section_heading"])
        # Find the heading tag with id == target_slug
        h_match = re.search(rf'<h([2-4])\s+id="{re.escape(target_slug)}">.*?</h\1>', rendered, flags=re.S)
        if not h_match:
            raise RuntimeError(
                f"{w['_where']}: widget {w['widget_id']!r} heading {w['section_heading']!r} "
                f"(slug {target_slug!r}) matches no h2-h4 in {rel_src}"
            )
        level = int(h_match.group(1))
        # Insert before the next heading of same or higher level (or <hr> right before it)
        rest = rendered[h_match.end():]
        boundary_re = re.compile(rf'(?:<hr\s*/?>\s*)?<h[2-{level}]\s+id="', re.S)
        b_match = boundary_re.search(rest)
        mount = f'\n<section class="lab-mount" data-widget="{html.escape(w["widget_id"])}" aria-label="Interactive apparatus"></section>\n'
        if b_match:
            insert_at = h_match.end() + b_match.start()
            rendered = rendered[:insert_at] + mount + rendered[insert_at:]
        else:
            rendered = rendered + mount
        if w["script"] not in widget_scripts:
            widget_scripts.append(w["script"])
        MOUNTED.add(w["widget_id"])

    return title, rendered, toc_items, card_count, widget_scripts


def render_sidebar(corpus: dict, current_html: str) -> str:
    parts = [
        '<nav class="rail-nav" aria-label="Curriculum">',
        '<div class="rail-section-label">Foundations · 10 Tracks</div>',
    ]

    for track in corpus["tracks"]:
        track_active = (
            current_html == track["readme_html"]
            or any(l["html"] == current_html for l in track["direct_lessons"])
            or any(l["html"] == current_html for m in track["modules"] for l in m["lessons"])
            or any(m["readme_html"] == current_html for m in track["modules"])
        )
        open_attr = " open" if track_active else ""
        t_href = rel_url(current_html, track["readme_html"]) if track["readme_html"] else "#"
        parts.append(f'<details class="nav-track"{open_attr} data-track="{track["num"]}">')
        parts.append(
            f'<summary class="nav-track-head{" is-current-track" if track_active else ""}">'
            f'<span class="nav-key">{track["num"]}</span>'
            f'<span class="nav-track-name">{html.escape(track["title"])}</span>'
            f'<span class="nav-chevron" aria-hidden="true"></span>'
            f'</summary>'
        )
        parts.append('<div class="nav-track-body">')
        if track["readme_html"]:
            is_cur = current_html == track["readme_html"]
            parts.append(
                f'<a class="nav-overview{" is-active" if is_cur else ""}" href="{html.escape(t_href)}" data-page-id="{html.escape(track["readme_html"])}">'
                f'Track overview</a>'
            )
        for lesson in track["direct_lessons"]:
            is_cur = current_html == lesson["html"]
            href = rel_url(current_html, lesson["html"])
            parts.append(
                f'<a class="nav-lesson{" is-active" if is_cur else ""}" href="{html.escape(href)}" data-page-id="{html.escape(lesson["html"])}">'
                f'<span class="visit-tick" aria-hidden="true"></span>'
                f'<span class="nav-lesson-num">{lesson["num"]}</span>'
                f'<span class="nav-lesson-title">{html.escape(lesson["title"])}</span>'
                f'</a>'
            )
        for mod in track["modules"]:
            parts.append(f'<div class="nav-module">')
            parts.append(
                f'<div class="nav-module-head"><span class="nav-mod-num">{mod["num"]}</span>'
                f'<span>{html.escape(mod["title"])}</span></div>'
            )
            for lesson in mod["lessons"]:
                is_cur = current_html == lesson["html"]
                href = rel_url(current_html, lesson["html"])
                parts.append(
                    f'<a class="nav-lesson{" is-active" if is_cur else ""}" href="{html.escape(href)}" data-page-id="{html.escape(lesson["html"])}">'
                    f'<span class="visit-tick" aria-hidden="true"></span>'
                    f'<span class="nav-lesson-num">{lesson["num"]}</span>'
                    f'<span class="nav-lesson-title">{html.escape(lesson["title"])}</span>'
                    f'</a>'
                )
            parts.append("</div>")
        parts.append("</div></details>")

    parts.append('<div class="rail-section-label rail-section-spaced">Practice Arenas</div>')
    for arena in corpus["arenas"]:
        arena_active = current_html == arena["readme_html"] or any(p["html"] == current_html for p in arena["pages"])
        open_attr = " open" if arena_active else ""
        parts.append(f'<details class="nav-track"{open_attr}>')
        parts.append(
            f'<summary class="nav-track-head{" is-current-track" if arena_active else ""}">'
            f'<span class="nav-key">{arena["code"]}</span>'
            f'<span class="nav-track-name">{html.escape(arena["label"])}</span>'
            f'<span class="nav-chevron" aria-hidden="true"></span>'
            f'</summary>'
        )
        parts.append('<div class="nav-track-body">')
        if arena["readme_html"]:
            is_cur = current_html == arena["readme_html"]
            href = rel_url(current_html, arena["readme_html"])
            parts.append(
                f'<a class="nav-overview{" is-active" if is_cur else ""}" href="{html.escape(href)}" data-page-id="{html.escape(arena["readme_html"])}">'
                f'Arena guide</a>'
            )
        for p in arena["pages"]:
            is_cur = current_html == p["html"]
            href = rel_url(current_html, p["html"])
            parts.append(
                f'<a class="nav-lesson{" is-active" if is_cur else ""}" href="{html.escape(href)}" data-page-id="{html.escape(p["html"])}">'
                f'<span class="visit-tick" aria-hidden="true"></span>'
                f'<span class="nav-lesson-title">{html.escape(p["title"])}</span>'
                f'</a>'
            )
        parts.append("</div></details>")

    parts.append('<div class="rail-section-label rail-section-spaced">Reference</div>')
    for label, target in (("Roadmap", "roadmap.html"), ("Books & Resources", "resources/README.html")):
        if (OUT / target).exists() or target in ("roadmap.html", "resources/README.html"):
            is_cur = current_html == target
            href = rel_url(current_html, target)
            parts.append(
                f'<a class="nav-ref-link{" is-active" if is_cur else ""}" href="{html.escape(href)}">{label}</a>'
            )
    parts.append("</nav>")
    return "\n".join(parts)


def render_toc(toc_items: list[dict]) -> str:
    if not toc_items:
        return '<div class="toc-empty">Single-section page</div>'
    lines = ['<nav class="toc-list" aria-label="On this page">']
    for item in toc_items:
        sub = " toc-sub" if item["level"] == 3 else ""
        lines.append(
            f'<a class="toc-link{sub}" href="#{html.escape(item["id"])}" data-toc-target="{html.escape(item["id"])}">'
            f'<span class="toc-detent" aria-hidden="true"></span>'
            f'<span class="toc-text">{html.escape(item["text"])}</span>'
            f'</a>'
        )
    lines.append("</nav>")
    return "\n".join(lines)


def page_shell(
    *,
    title: str,
    running_head: str,
    current_html: str,
    sidebar_html: str,
    main_html: str,
    toc_html: str,
    widget_scripts: list[str],
    prev_item: dict | None = None,
    next_item: dict | None = None,
    is_home: bool = False,
    lesson_meta: dict | None = None,
) -> str:
    assets_prefix = rel_url(current_html, "assets/style.css").rsplit("style.css", 1)[0]
    home_href = rel_url(current_html, "index.html")
    search_index_href = rel_url(current_html, "assets/search-index.json")

    prev_link = ""
    next_link = ""
    if prev_item:
        p_href = rel_url(current_html, prev_item["html"])
        prev_link = (
            f'<a class="folio-nav-link folio-prev" href="{html.escape(p_href)}" data-prev-link>'
            f'<span class="folio-dir">Previous · <kbd>[</kbd></span>'
            f'<span class="folio-title">{html.escape(prev_item["title"])}</span>'
            f'</a>'
        )
    if next_item:
        n_href = rel_url(current_html, next_item["html"])
        next_link = (
            f'<a class="folio-nav-link folio-next" href="{html.escape(n_href)}" data-next-link>'
            f'<span class="folio-dir">Next · <kbd>]</kbd></span>'
            f'<span class="folio-title">{html.escape(next_item["title"])}</span>'
            f'</a>'
        )

    footer_nav = f'<nav class="folio-nav" aria-label="Lesson navigation">{prev_link}{next_link}</nav>' if (prev_link or next_link) else ""

    widget_tags = []
    if widget_scripts:
        widget_tags.append(f'<link rel="stylesheet" href="{assets_prefix}widgets/widgets.css">')
    widget_script_tags = []
    if widget_scripts:
        widget_script_tags.append(f'<script type="module" src="{assets_prefix}widgets/widget_core.js"></script>')
        for s in widget_scripts:
            widget_script_tags.append(f'<script type="module" src="{assets_prefix}widgets/{s}"></script>')

    page_meta_json = html.escape(json.dumps(lesson_meta or {"id": current_html, "title": title, "running": running_head}))
    body_cls = "page-home" if is_home else "page-doc"

    return f"""<!doctype html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(title)} — Interview Prep</title>
  <script>
    (function () {{
      if (localStorage.getItem("ip-theme") === "dark") {{
        document.documentElement.setAttribute("data-theme", "dark");
      }}
      if (localStorage.getItem("ip-focus") === "1") {{
        document.documentElement.classList.add("is-focus");
      }}
    }})();
  </script>
  <link rel="stylesheet" href="{assets_prefix}style.css">
  {"".join(widget_tags)}
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" crossorigin="anonymous">
</head>
<body class="{body_cls}" data-page-id="{html.escape(current_html)}" data-page-meta="{page_meta_json}" data-search-index="{html.escape(search_index_href)}" data-root-prefix="{html.escape(rel_url(current_html, 'index.html').rsplit('index.html', 1)[0])}">
  <a class="skip-link" href="#main-content">Skip to reading column</a>

  <header class="top-bar">
    <div class="top-left">
      <button type="button" class="icon-btn rail-toggle" data-toggle-rail aria-label="Toggle curriculum rail" aria-expanded="false">
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 3.5h12M2 8h12M2 12.5h12"/></svg>
      </button>
      <a class="edition-mark" href="{html.escape(home_href)}">
        <svg class="reg-mark" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true">
          <circle cx="8" cy="8" r="4.2"/>
          <path d="M8 1v14M1 8h14"/>
        </svg>
        <span>INTERVIEW PREP</span>
      </a>
    </div>

    <div class="top-center">
      <span class="running-head">{html.escape(running_head)}</span>
    </div>

    <div class="top-right">
      <button type="button" class="bar-btn" data-open-search aria-label="Search curriculum">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L14 14"/></svg>
        <span>Index</span>
        <kbd>/</kbd>
      </button>
      <button type="button" class="bar-btn" data-toggle-focus aria-pressed="false" title="Hide side rails for uninterrupted reading">
        <span>Focus</span>
      </button>
      <button type="button" class="bar-btn" data-toggle-theme aria-label="Toggle light and dark theme">
        <span data-theme-label>Night</span>
      </button>
    </div>
  </header>

  <div class="frame-grid">
    <aside class="left-rail" id="left-rail">
      <div class="rail-inner">
        {sidebar_html}
      </div>
    </aside>

    <main class="reading-column" id="main-content" tabindex="-1">
      <div class="reading-inner">
        {main_html}
        {footer_nav}
      </div>
    </main>

    <aside class="right-rail" aria-label="Page outline">
      <div class="right-inner">
        <div class="rail-section-label">Margin Keys</div>
        {toc_html}
        <div class="folio-status" data-folio-status hidden>
          <button type="button" class="detent-btn" data-mark-read>Mark lesson read</button>
        </div>
      </div>
    </aside>
  </div>

  <div class="search-drawer" id="search-drawer" hidden>
    <div class="search-backdrop" data-close-search></div>
    <div class="search-panel" role="dialog" aria-modal="true" aria-label="Search curriculum">
      <div class="search-head">
        <input type="search" class="search-input" id="search-input" placeholder="Search 108 lessons, tracks, and practice arenas…" autocomplete="off" spellcheck="false">
        <button type="button" class="bar-btn" data-close-search>Esc</button>
      </div>
      <div class="search-results" id="search-results"></div>
    </div>
  </div>

  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/core.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/cpp.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/c.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/python.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/bash.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/sql.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/yaml.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/json.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/go.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/highlight.js@11.10.0/lib/languages/x86asm.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js" crossorigin="anonymous"></script>
  <script defer src="{assets_prefix}app.js"></script>
  {"".join(widget_script_tags)}
</body>
</html>
"""


ARROW_RIGHT_SVG = (
    '<svg class="ic-arrow" viewBox="0 0 12 12" width="11" height="11" fill="none" '
    'stroke="currentColor" stroke-width="1.2" aria-hidden="true">'
    '<path d="M1.5 6h8.5M6.5 2.5L10 6l-3.5 3.5"/></svg>'
)
RUBRIC_STAR_SVG = (
    '<svg class="rubric-cross" viewBox="0 0 14 14" width="12" height="12" fill="none" '
    'stroke="currentColor" stroke-width="1.15" aria-hidden="true">'
    '<path d="M7 1v12M1 7h12"/>'
    '<circle cx="7" cy="7" r="1.6" fill="currentColor" stroke="none"/></svg>'
)


def build_home_html(corpus: dict) -> str:
    total_lessons = sum(t["lesson_count"] for t in corpus["tracks"])
    total_cards = sum(t["card_count"] for t in corpus["tracks"])
    pilot_href = "courses/01-cpp/01-compilation-memory-and-pointers/01-compilation-and-linking.html"

    track_rows = []
    for t in corpus["tracks"]:
        href = t["readme_html"] or "#"
        first_lesson = (
            t["direct_lessons"][0]["html"]
            if t["direct_lessons"]
            else (t["modules"][0]["lessons"][0]["html"] if t["modules"] and t["modules"][0]["lessons"] else href)
        )
        lesson_ids = [l["html"] for l in t["direct_lessons"]] + [
            l["html"] for m in t["modules"] for l in m["lessons"]
        ]
        lesson_ids_json = html.escape(json.dumps(lesson_ids))
        track_rows.append(
            f'<article class="catalogue-row" id="track-{t["num"]}" data-track-lessons="{lesson_ids_json}">'
            f'<div class="cat-key">{t["num"]}</div>'
            f'<div class="cat-main">'
            f'<h3 class="cat-title"><a href="{html.escape(href)}">{html.escape(t["title"])}</a></h3>'
            f'<p class="cat-focus">{html.escape(t["focus"])}</p>'
            f'</div>'
            f'<div class="cat-meta">'
            f'<span class="cat-stat">{t["lesson_count"]} lessons</span>'
            f'<span class="cat-stat">{t["card_count"]} cards</span>'
            f'<span class="cat-visited" data-track-visited>0 / {t["lesson_count"]} read</span>'
            f'<a class="cat-start" href="{html.escape(first_lesson)}"><span>Open</span>{ARROW_RIGHT_SVG}</a>'
            f'</div>'
            f'</article>'
        )

    arena_rows = []
    for a in corpus["arenas"]:
        href = a["readme_html"] or "#"
        arena_rows.append(
            f'<article class="catalogue-row" id="arena-{a["code"].lower()}">'
            f'<div class="cat-key">{a["code"]}</div>'
            f'<div class="cat-main">'
            f'<h3 class="cat-title"><a href="{html.escape(href)}">{html.escape(a["label"])}</a></h3>'
            f'<p class="cat-focus">{html.escape(a["summary"])}</p>'
            f'</div>'
            f'<div class="cat-meta">'
            f'<span class="cat-stat">{len(a["pages"])} guides</span>'
            f'<a class="cat-start" href="{html.escape(href)}"><span>Enter</span>{ARROW_RIGHT_SVG}</a>'
            f'</div>'
            f'</article>'
        )

    return f"""
<header class="edition-masthead">
  <h1>Technical Interview Preparation</h1>
  <div class="rubric-divider" aria-hidden="true">
    <span class="rubric-rule"></span>
    {RUBRIC_STAR_SVG}
    <span class="rubric-rule"></span>
  </div>
  <div class="doc-colophon">{len(corpus["tracks"])} Tracks · {total_lessons} Lessons · {total_cards:,} Recall Cards · 3 Practice Arenas</div>
  <p class="edition-intro">First-principles systems notes compiled from this repository's Markdown corpus—from C++ compilation and memory layout through kernels, networking, storage engines, consensus, and GPU inference clusters.</p>
</header>

<section class="folio-resume" data-resume-box>
  <div class="resume-left">
    <span class="resume-label">Current Reading</span>
    <div class="resume-title" data-resume-title>01.01 · Compilation and Linking</div>
    <div class="resume-sub" data-resume-sub>Track 01 · C++ · Interactive apparatus pilot ready</div>
  </div>
  <div class="resume-actions">
    <a class="primary-btn" href="{pilot_href}" data-resume-link><span>Continue Reading</span>{ARROW_RIGHT_SVG}</a>
    <a class="secondary-btn" href="roadmap.html">Full Roadmap</a>
  </div>
</section>

<section class="catalogue-section" id="foundations">
  <h2 id="ten-tracks">Ten Foundation Tracks</h2>
  <div class="catalogue-list">
    {"".join(track_rows)}
  </div>
</section>

<section class="catalogue-section" id="practice-arenas">
  <h2 id="arenas">Practice Arenas</h2>
  <div class="catalogue-list">
    {"".join(arena_rows)}
  </div>
</section>
"""


def build_site(tracks: list[str] | None = None) -> int:
    WIDGETS[:] = load_widgets(tracks)
    MOUNTED.clear()
    corpus = discover_corpus()
    OUT.mkdir(parents=True, exist_ok=True)
    for child in OUT.iterdir():
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()
    (OUT / "assets").mkdir(parents=True, exist_ok=True)

    # Copy static assets (fonts, style.css, app.js, widgets)
    if (SITE_SRC / "fonts").exists():
        shutil.copytree(SITE_SRC / "fonts", OUT / "assets" / "fonts")
    for name in ("style.css", "app.js"):
        src = SITE_SRC / name
        if src.exists():
            shutil.copy2(src, OUT / "assets" / name)
    if WIDGETS_SRC.exists():
        shutil.copytree(WIDGETS_SRC, OUT / "assets" / "widgets", ignore=shutil.ignore_patterns("manifests"))

    # Map lesson html -> prev/next neighbors
    linear = corpus["linear_lessons"]
    neighbors: dict[str, tuple[dict | None, dict | None]] = {}
    for idx, item in enumerate(linear):
        prev_i = linear[idx - 1] if idx > 0 else None
        next_i = linear[idx + 1] if idx + 1 < len(linear) else None
        neighbors[item["html"]] = (prev_i, next_i)

    lesson_lookup = {item["html"]: item for item in linear}
    search_index = []
    pages_written = 0

    # Render Home Catalogue
    home_sidebar = render_sidebar(corpus, "index.html")
    home_toc_items = [{"id": "ten-tracks", "level": 2, "text": "Ten Foundation Tracks"}]
    for t in corpus["tracks"]:
        home_toc_items.append({"id": f"track-{t['num']}", "level": 3, "text": f"{t['num']} · {t['title']}"})
    home_toc_items.append({"id": "arenas", "level": 2, "text": "Practice Arenas"})
    for a in corpus["arenas"]:
        home_toc_items.append({"id": f"arena-{a['code'].lower()}", "level": 3, "text": f"{a['code']} · {a['label']}"})
    home_toc = render_toc(home_toc_items)
    home_page = page_shell(
        title="Catalogue",
        running_head="Reference Edition · 10 Tracks & 3 Practice Arenas",
        current_html="index.html",
        sidebar_html=home_sidebar,
        main_html=build_home_html(corpus),
        toc_html=home_toc,
        widget_scripts=[],
        is_home=True,
    )
    (OUT / "index.html").write_text(home_page, encoding="utf-8")
    pages_written += 1

    # Render every Markdown page in corpus
    for md_path in corpus["all_md_paths"]:
        page_html = rel_html_for(md_path)
        md_text = md_path.read_text(encoding="utf-8")
        title, body_html, toc_items, card_count, widget_scripts = render_markdown_body(md_text, md_path, page_html)

        lesson_info = lesson_lookup.get(page_html)
        if lesson_info:
            mod_part = f" · {lesson_info['module_title']}" if lesson_info.get("module_title") else ""
            running = f"Track {lesson_info['track_num']} · {lesson_info['track_title']}{mod_part}"
            meta_line_parts = [f"Lesson {lesson_info['code']}"]
            if card_count:
                meta_line_parts.append(f"{card_count} Q&A cards")
            if widget_scripts:
                meta_line_parts.append("Interactive apparatus")
            doc_header = (
                f'<header class="doc-header">'
                f'<h1>{html.escape(title)}</h1>'
                f'<div class="rubric-divider" aria-hidden="true">'
                f'<span class="rubric-rule"></span>'
                f'{RUBRIC_STAR_SVG}'
                f'<span class="rubric-rule"></span>'
                f'</div>'
                f'<div class="doc-colophon">{" · ".join(meta_line_parts)}</div>'
                f'</header>'
            )
            page_meta = {
                "id": page_html,
                "title": f"{lesson_info['code']} · {title}",
                "running": running,
                "isLesson": True,
            }
        else:
            rel_posix = md_path.relative_to(ROOT).as_posix()
            if rel_posix == "ROADMAP.md":
                running = "Curriculum Roadmap"
            elif rel_posix == "resources/README.md":
                running = "Books & Supplemental References"
            else:
                parts = md_path.relative_to(ROOT / "courses").parts
                running = slug_title(parts[0])
            doc_header = (
                f'<header class="doc-header">'
                f'<h1>{html.escape(title)}</h1>'
                f'<div class="rubric-divider" aria-hidden="true">'
                f'<span class="rubric-rule"></span>'
                f'{RUBRIC_STAR_SVG}'
                f'<span class="rubric-rule"></span>'
                f'</div>'
                f'</header>'
            )
            page_meta = {"id": page_html, "title": title, "running": running, "isLesson": False}

        prev_item, next_item = neighbors.get(page_html, (None, None))
        sidebar_html = render_sidebar(corpus, page_html)
        toc_html = render_toc(toc_items)
        full_html = page_shell(
            title=title,
            running_head=running,
            current_html=page_html,
            sidebar_html=sidebar_html,
            main_html=doc_header + f'<article class="prose">{body_html}</article>',
            toc_html=toc_html,
            widget_scripts=widget_scripts,
            prev_item=prev_item,
            next_item=next_item,
            lesson_meta=page_meta,
        )

        dest = OUT / page_html
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(full_html, encoding="utf-8")
        pages_written += 1

        search_index.append({
            "title": title,
            "context": running,
            "url": page_html,
            "headings": [t["text"] for t in toc_items[:12]],
            "excerpt": first_paragraph(md_text),
            "cards": card_count,
        })

    (OUT / "assets" / "search-index.json").write_text(json.dumps(search_index, ensure_ascii=False), encoding="utf-8")
    unmounted = [w["_where"] + " " + w["widget_id"] for w in WIDGETS if w["widget_id"] not in MOUNTED]
    if unmounted:
        raise RuntimeError("Widgets never mounted (lesson not rendered?):\n  " + "\n  ".join(unmounted))
    print(f"wrote {OUT}: {pages_written} HTML pages, {len(search_index)} search entries, {len(MOUNTED)} widgets mounted")
    return pages_written


def serve(port: int) -> None:
    os.chdir(OUT)

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, format: str, *args) -> None:
            pass

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", port), QuietHandler) as httpd:
        print(f"serving build/site/ at http://127.0.0.1:{port}/  (Ctrl+C to stop)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nstopped")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build local HTML study site from Markdown notes.")
    parser.add_argument("--serve", action="store_true", help="Serve build/site/ locally after building.")
    parser.add_argument("--port", type=int, default=8000, help="Port for --serve (default: 8000).")
    parser.add_argument("--out", type=Path, help="Output directory (default: build/site/).")
    parser.add_argument("--tracks", help="Comma-separated track numbers whose widget manifests to load (default: all).")
    args = parser.parse_args()
    global OUT
    if args.out:
        OUT = args.out.resolve()
    build_site([t.strip() for t in args.tracks.split(",")] if args.tracks else None)
    if args.serve:
        serve(args.port)


if __name__ == "__main__":
    main()

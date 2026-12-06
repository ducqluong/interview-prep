#!/usr/bin/env python3
"""Build build/anki.apkg and build/notebooklm/<track>.md from the track notes.

    python3 tools/build.py

Reads only the lesson notes under courses/NN-<track>/. courses/algorithms/ is never read.
Each card's Anki GUID comes from its <!-- id: ... --> alone, so re-importing
build/anki.apkg updates edited cards in place and keeps their review history.
An optional priority after the ID (<!-- id: os-foo p1 -->; unmarked means p0)
becomes an Anki tag (prio::p0, prio::p1, prio::p2), alongside a track:: tag.

It fails on a missing or duplicate card ID and prints warnings for the other
AGENTS.md rules it can check mechanically.
"""

import hashlib
import html
import re
import sys
from pathlib import Path

import genanki
import markdown

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build"
CARD = re.compile(r"<!--\s*id:\s*([a-z0-9-]+)(?:\s+(p[012]))?\s*-->\s*<details>\s*<summary>(.*?)</summary>(.*?)</details>", re.S)
DETAILS = re.compile(r"<details>\s*<summary>(.*?)</summary>(.*?)</details>", re.S)
ID_COMMENT = re.compile(r"[ \t]*<!--\s*id:[^>]*-->[ \t]*\n?")
RELATIVE_LINK = re.compile(r"\[([^\]\n]+)\]\((?![a-z]+:)[^)\s]+\)")
LINK_TARGET = re.compile(r"\]\(((?![a-z]+:)[^)\s#]+)(?:#[^)\s]*)?\)")
MAX_BACK_WORDS = 22
MIN_CARDS = 10

CSS = """
.card { --fg:#1f2328; --bg:#fff; --muted:#656d76; --line:#d0d7de; --code:#f6f8fa;
  font: 18px/1.5 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif;
  color: var(--fg); background: var(--bg); text-align: left; max-width: 44em; margin: 0 auto; }
.card.nightMode, .card.night_mode, .nightMode .card { --fg:#e6edf3; --bg:#0d1117; --muted:#8d96a0;
  --line:#30363d; --code:#161b22; }
.front { font-weight: 600; }
code { font: 0.88em ui-monospace, Menlo, monospace; background: var(--code); padding: 0.1em 0.3em; border-radius: 4px; }
pre { background: var(--code); border: 1px solid var(--line); border-radius: 6px; padding: 10px; overflow-x: auto; }
pre code { background: none; padding: 0; }
table { border-collapse: collapse; } th, td { border: 1px solid var(--line); padding: 4px 10px; }
hr { border: none; border-top: 1px solid var(--line); }
.source { margin-top: 1.5em; font-size: 0.75em; color: var(--muted); }
"""


def stable_id(name: str) -> int:
    return int(hashlib.sha1(name.encode()).hexdigest()[:8], 16) | (1 << 30)


MODEL = genanki.Model(
    stable_id("Interview Prep Card"), "Interview Prep Card",
    fields=[{"name": "CardId"}, {"name": "Front"}, {"name": "Back"}, {"name": "Source"}],
    templates=[{
        "name": "Card 1",
        "qfmt": '<div class="front">{{Front}}</div>',
        "afmt": '<div class="front">{{Front}}</div><hr id="answer">{{Back}}<div class="source">{{Source}}</div>',
    }],
    css=CSS, sort_field_index=1,
)


def heading(text: str, fallback: str) -> str:
    m = re.search(r"^# (.+)$", text, re.M)
    return m.group(1).strip() if m else fallback


def slug_title(name: str) -> str:
    return name[3:].replace("-", " ").title() if re.match(r"^\d\d-", name) else name


def load_topic(path: Path, module: str | None = None) -> dict:
    text = path.read_text(encoding="utf-8")
    if len(CARD.findall(text)) != text.count("<details>"):
        sys.exit(f"{path.relative_to(ROOT)}: every <details> needs an <!-- id: ... --> line right before it")
    return {"path": path, "number": path.name[:2], "title": heading(text, path.stem),
            "module": module, "body": text, "cards": CARD.findall(text)}


def load_tracks() -> list[dict]:
    tracks = []
    for track_dir in sorted(ROOT.glob("courses/[0-9][0-9]-*")):
        readme = track_dir / "README.md"
        readme_text = readme.read_text(encoding="utf-8") if readme.exists() else ""
        topics = []
        for entry in sorted(track_dir.iterdir()):
            if entry.is_file() and re.match(r"^\d\d-.*\.md$", entry.name):
                topics.append(load_topic(entry))
            elif entry.is_dir() and re.match(r"^\d\d-", entry.name):
                mod_readme = entry / "README.md"
                mod_title = heading(mod_readme.read_text(encoding="utf-8"), slug_title(entry.name)) if mod_readme.exists() else slug_title(entry.name)
                mod_label = f"{entry.name[:2]} {mod_title}"
                for sub in sorted(entry.glob("[0-9][0-9]-*.md")):
                    topics.append(load_topic(sub, module=mod_label))
        tracks.append({"dir": track_dir, "title": heading(readme_text, track_dir.name),
                       "readme": readme_text, "topics": topics})
    return tracks


def to_html(text: str) -> str:
    return markdown.markdown(text.strip(), extensions=["fenced_code", "tables", "sane_lists"])


def build_anki(tracks: list[dict]) -> int:
    seen: dict[str, Path] = {}
    decks: dict[str, genanki.Deck] = {}
    for track in tracks:
        for topic in track["topics"]:
            for card_id, priority, front, back in topic["cards"]:
                if card_id in seen:
                    sys.exit(f"duplicate card id '{card_id}' in {topic['path'].relative_to(ROOT)} "
                             f"and {seen[card_id].relative_to(ROOT)}")
                seen[card_id] = topic["path"]
                parts = ["Interview Prep", track["title"]]
                if topic["module"]:
                    parts.append(topic["module"])
                parts.append(f"{topic['number']} {topic['title']}")
                name = "::".join(parts)
                deck = decks.setdefault(name, genanki.Deck(stable_id(name), name))
                source_parts = [track["title"]]
                if topic["module"]:
                    source_parts.append(topic["module"])
                source_parts.append(f"{topic['number']} {topic['title']}")
                source = " · ".join(source_parts)
                tags = [f"prio::{priority or 'p0'}", f"track::{track['dir'].name}"]
                note = genanki.Note(model=MODEL, fields=[card_id, to_html(front), to_html(back), source],
                                    guid=genanki.guid_for("interview-prep-v1", card_id), tags=tags)
                deck.add_note(note)
    count = sum(len(d.notes) for d in decks.values())
    if count:
        OUT.mkdir(exist_ok=True)
        genanki.Package(list(decks.values())).write_to_file(str(OUT / "anki.apkg"))
        print(f"wrote build/anki.apkg: {count} cards in {len(decks)} decks")
    else:
        print("no cards found in any topic note")
    return count


def unwrap(match: re.Match) -> str:
    question = re.sub(r"<code>(.*?)</code>", lambda m: "`" + html.unescape(m.group(1)) + "`", match.group(1))
    question = re.sub(r"<[^>]+>", "", question)
    return f"**Q:** {' '.join(question.split())}\n\n**A:** {match.group(2).strip()}\n"


def build_notebooklm(tracks: list[dict]) -> None:
    (OUT / "notebooklm").mkdir(parents=True, exist_ok=True)
    for track in tracks:
        if not track["topics"]:
            continue
        parts = [track["readme"]] + [t["body"] for t in track["topics"]]
        text = "\n\n---\n\n".join(p.strip() for p in parts) + "\n"
        text = RELATIVE_LINK.sub(r"\1", DETAILS.sub(unwrap, ID_COMMENT.sub("", text)))
        (OUT / "notebooklm" / f"{track['dir'].name}.md").write_text(text, encoding="utf-8")
        print(f"wrote build/notebooklm/{track['dir'].name}.md: {len(text.split()):,} words")


def lint(tracks: list[dict]) -> list[str]:
    """Warn on AGENTS.md rules that a script can check; build.py exits 0 regardless."""
    warnings = []
    for track in tracks:
        for topic in track["topics"]:
            path, text = topic["path"], topic["body"]
            rel = path.relative_to(ROOT)
            for section in ("## Further Reading", "## Q&A"):
                if section not in text:
                    warnings.append(f"{rel}: missing `{section}`")
            if len(topic["cards"]) < MIN_CARDS:
                warnings.append(f"{rel}: {len(topic['cards'])} cards (aim for {MIN_CARDS}+)")
            if re.search(r"^```text\s*$", text, re.M):
                warnings.append(f"{rel}: `text` code block (use Mermaid or a table)")
            for card_id, _, front, back in topic["cards"]:
                words = len(re.sub(r"<[^>]+>", " ", back).split())
                if words > MAX_BACK_WORDS:
                    warnings.append(f"{rel}: card {card_id} back has {words} words (cap ~{MAX_BACK_WORDS})")
                if "$" in front or "$" in back:
                    warnings.append(f"{rel}: card {card_id} uses LaTeX, which Anki won't render")
            prose = DETAILS.sub("", text)
            for target in LINK_TARGET.findall(prose):
                resolved = (path.parent / target).resolve()
                if not resolved.exists():
                    warnings.append(f"{rel}: broken link `{target}`")
                    continue
                try:
                    parts = resolved.relative_to(ROOT / "courses").parts
                except ValueError:
                    continue
                if parts and parts[0] != track["dir"].name and parts[-1] != "README.md":
                    warnings.append(f"{rel}: links into another track (`{target}`)")
    for w in warnings:
        print(f"warning: {w}")
    if warnings:
        print(f"{len(warnings)} warning(s)")
    return warnings


if __name__ == "__main__":
    loaded = load_tracks()
    build_anki(loaded)
    build_notebooklm(loaded)
    lint(loaded)

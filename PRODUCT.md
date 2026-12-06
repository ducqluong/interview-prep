# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the repository owner, studying for backend and systems technical interviews (C++, data structures, OS, networking, databases, distributed systems, AI inference). The site is a private, local tool. It is never published, and it has no other audience.

## Product Purpose

A local study site that renders the repository's Markdown lesson notes into a reading environment with flashcard review and interactive widgets. Success means long, focused study sessions where every concept is understood from first principles and can be recalled under interview pressure.

## Positioning

Built from the learner's own first-principles notes. The interactive widgets reproduce each lesson's exact code, addresses, symbols and error messages, and they make the reader predict or manipulate rather than watch. No general-purpose course site is tied to this one set of notes.

## Operating Context

- Desktop only: laptop or monitor sessions at a desk.
- Deep reading comes first. When reading and review pull in different directions, reading wins; flashcards and quick drills are secondary.
- Built with `python3 tools/build_site.py` into `build/site/`, browsed via `--serve` on localhost:8000 or opened straight from disk.
- Flashcards are also exported to Anki by `tools/build.py`. The site is the reading and drilling surface; Anki handles spaced repetition.

## Capabilities and Constraints

- The Markdown files under `courses/` are the only source of truth. The site never edits them, and `tools/build.py` (Anki deck, NotebookLM exports, lint) must keep working unchanged.
- No Node or bundler build chain: a Python generator (stdlib + `markdown`), vanilla JS and CSS, with pinned CDN copies of KaTeX, Mermaid and highlight.js.
- Content: ten tracks, three practice arenas, around 108 lessons and about 1,650 flashcards with P0/P1/P2 priorities, plus Mermaid diagrams, LaTeX math, code blocks and tables.
- Interactive widgets are mounted after specific lesson headings through the `WIDGETS` manifest in `tools/build_site.py`. They have been piloted on Track 01 Module 01.
- Every widget must support step-by-step inspection and active prediction or manipulation. Passive-only animation is not allowed.

## Evidence on Hand

- Lesson notes: `courses/` (tracks `01`–`10`, arenas `algorithms/`, `practical-coding/`, `system-design/`).
- Writing and lesson rules: `AGENTS.md`, `courses/algorithms/AGENTS.md`.
- Site code: `tools/build_site.py`, `tools/site/`, `tools/widgets/`.

## Product Principles

- Reading comes first. Layout, typography and pacing serve long, focused sessions.
- Active recall over passive viewing. Interactions make the learner commit to an answer before the reveal.
- Fidelity to the notes: widgets and rendering show exactly what the lesson says, with no invented values.
- Markdown stays the source. The site is a lens on the notes and never a second copy of them.
- Low ceremony: one Python command builds it, and it runs offline from disk apart from the pinned CDN libraries.

# Writing

Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.

- When a table, trace, or code block already shows something, don't repeat it in an arrow comment, a caption, or an extra column.
- Don't add bold lead-in labels ("**What goes wrong:**") or parenthetical restatements when the sentence or heading already says it.
- Keep a label only when the reader would misread the layout without it.

```
>= 9 ?   F  F  F  F  T  T    ← flips once, lands on index 4, the 9 itself
```

becomes

```
>= 9 ?   F  F  F  F  T  T
```

with any point the trace doesn't make on its own said once, in the prose.

# Tracks

[ROADMAP.md](ROADMAP.md) orders ten tracks under `courses/NN-<slug>/` (`01`–`10`) and three practice arenas.

- The Markdown notes are the primary reading source; books and papers are supplemental. Each lesson note (`courses/0N-<track>/NN-<slug>.md` or `courses/0N-<track>/NN-<module>/NN-<lesson>.md`) is self-contained and teaches from first principles to deep mechanics. There is no line cap: write as long as clarity needs, and keep the prose tight and filler-free.
- Build bottom-up in a coherent flow: start from a small concrete code snippet or problem, introduce one mechanism at a time with zero unexplained jargon up front, trace real values/bytes/states step by step, and place big-picture architecture maps *after* the pieces make sense.
- Prioritize depth on core mechanics over breadth. Do not pad lessons with side-quest trivia; split multi-part topics into module subfolders (`NN-<module>/01-<lesson>.md`, `02-...`) so each file focuses deeply on one coherent pillar.
- Use analogies sparingly—only where a physical picture genuinely clarifies a hard mental model, never layered on every concept.
- Never link across tracks or topics inside lesson prose; each note stands on its own.
- Lesson notes have no frontmatter. Titles come from the folder and the `# ` heading.
- Note layout: two or three opening lines of context; numbered first-principles teaching sections with worked examples; `## Further Reading` (bare supplemental list of verified local PDF chapters/sections or free specs, zero throat-clearing filler); then `## Q&A` containing strictly `<details>` flashcards (no numbered draw/trace prompts).
- Use Mermaid (`mermaid`) for memory layouts, ownership graphs, timelines, state machines, and architectures; Markdown tables for step-by-step state traces; LaTeX (`$...$` / `$$...$$`) for multi-term formulas in prose (never inside `<details>`, since Anki builds from plain Markdown). Avoid plain `text` ASCII-art blocks.
- State each point once. A sentence under a heading adds a mechanism, a boundary, or a failure consequence; it never restates the heading.
- No filler lead-ins (`**Why it matters:**`) and no table columns that restate what another column shows.
- Cards (`<details>`) are for lightning-fast, atomic technical recall (2–5 seconds each):
  - Strictly one retrieval target per card—never bundle two separate questions (`X and Y?`) or open-ended lists (`Name 3 reasons...`, except fixed technical sets like Raft's 3 persisted fields).
  - Concrete trigger on the front (code snippet, real error, symptom, exact axis of comparison, or number/formula) over dry glossary definitions.
  - Punchline back: **5–16 words** (hard cap ~22 words), one crisp sentence or fragment—no multi-sentence mini-paragraphs.
  - Zero procedural, process, culture, or interview-meta cards (no interview stages, debugging-loop steps, RFC-section trivia, or soft slogans).
  - Cover every distinct technical mechanism, number, invariant, and failure mode in the lesson (typically ~12–20 zero-overlap cards per focused lesson). Never use `<details>` for anything but a card.
- Put `<!-- id: <prefix>-<slug> -->` on the line before each `<details>`. IDs are unique across the repo and never renamed, because Anki keeps review history on them. Prefixes by track: `cpp`, `dsa`, `arch`, `os`, `net`, `db`, `ds`, `des`, `ops`, `ai` (existing IDs migrated between tracks keep their original IDs).
- Mark a card's priority after its ID when it isn't core: `<!-- id: os-vm-pcid p2 -->`. Judge every card strictly on merit with no per-lesson quota: unmarked (`p0`) is reserved for load-bearing fundamentals you cannot reason without and high-frequency interview staples; `p1` is strong-hire fluency, real-world failure traps, and level-2 follow-ups; `p2` is niche/role-specific depth, library-author minutiae, or lookup trivia (CLI flags, symbol codes). The build turns these into Anki tags (`prio::p0`–`prio::p2`), so changing a priority never touches review history.
- Use standard relative Markdown links (only for local PDFs/specs and track READMEs), never `[[wikilinks]]`. Link a file only once it exists.
- When ready, spin up an AI agent to grill you on the track's topics. Turn each gap it exposes into a new card.
- Run `.venv/bin/python tools/build.py` (or `python3 tools/build.py`) after editing notes; it fails on a duplicate or missing card ID and warns on rule breaks it can check (long card backs, LaTeX in cards, `text` blocks, broken or cross-track links, missing sections, lessons under 10 cards). Fix every warning in files you touched.
- `courses/algorithms/`, `courses/practical-coding/`, and `courses/system-design/` are standalone practice arenas and are never read by `tools/build.py`.

# Algorithms

@courses/algorithms/AGENTS.md

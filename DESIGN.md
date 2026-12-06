---
name: "Interview Prep — Rubric Reference Setting"
description: "A 1px hairline ruling-engine study edition in unbleached bone, iron-black ink, and single rubric vermilion for long-form technical reading and active recall."
colors:
  rubric: "#b82d1f"
  rubric-hover: "#992317"
  rubric-soft: "#f2e1da"
  rubric-ink: "#f8f4ec"
  ok: "#1f6342"
  ok-soft: "#e2efe7"
  warn: "#8a5108"
  warn-soft: "#f4ead2"
  bone: "#f3eee3"
  bone-recessed: "#ebe4d5"
  bone-elevated: "#faf7f0"
  ink: "#1a1a1a"
  ink-2: "#302d29"
  slate: "#59554d"
  rule: "#c8c1b3"
  rule-strong: "#1a1a1a"
  tok-kw: "#8b2419"
  tok-type: "#1b4d72"
  tok-str: "#235c3e"
  tok-com: "#6e695f"
  tok-meta: "#6e4514"
  dark-rubric: "#f07462"
  dark-rubric-hover: "#f58a7a"
  dark-rubric-soft: "#261714"
  dark-ok: "#67c792"
  dark-ok-soft: "#172a20"
  dark-warn: "#e5ae4e"
  dark-warn-soft: "#2c2313"
  dark-bone: "#141311"
  dark-bone-recessed: "#1a1815"
  dark-bone-elevated: "#201d19"
  dark-ink: "#ede8dc"
  dark-ink-2: "#d3cdc0"
  dark-slate: "#a49d8f"
  dark-rule: "#34302a"
  dark-rule-strong: "#736b5e"
  dark-tok-kw: "#e57968"
  dark-tok-type: "#84b4d8"
  dark-tok-str: "#83c49d"
  dark-tok-com: "#8d8679"
  dark-tok-meta: "#d9a066"
typography:
  display:
    fontFamily: "\"Source Serif 4\", Georgia, \"Times New Roman\", serif"
    fontSize: "clamp(2.4rem, 3.6vw, 3.1rem)"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "\"Source Serif 4\", Georgia, \"Times New Roman\", serif"
    fontSize: "1.65rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  title:
    fontFamily: "\"Source Serif 4\", Georgia, \"Times New Roman\", serif"
    fontSize: "1.28rem"
    fontWeight: 600
    lineHeight: 1.28
  body:
    fontFamily: "\"Source Serif 4\", Georgia, \"Times New Roman\", serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.68
  body-lead:
    fontFamily: "\"Source Serif 4\", Georgia, \"Times New Roman\", serif"
    fontSize: "1.15rem"
    fontWeight: 400
    lineHeight: 1.65
  code:
    fontFamily: "\"JetBrains Mono\", ui-monospace, \"SF Mono\", Menlo, Consolas, monospace"
    fontSize: "0.78rem"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "tnum"
  label:
    fontFamily: "\"JetBrains Mono\", ui-monospace, \"SF Mono\", Menlo, Consolas, monospace"
    fontSize: "0.72rem"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0.08em"
    fontFeature: "tnum"
rounded:
  none: "0px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  topbar-h: "48px"
  left-w: "284px"
  right-w: "240px"
  measure: "54rem"
components:
  button-primary:
    backgroundColor: "{colors.rubric}"
    textColor: "{colors.rubric-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.rubric-hover}"
    textColor: "{colors.rubric-ink}"
  button-detent:
    backgroundColor: "{colors.bone}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "6px 12px"
  button-detent-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone}"
  button-bar:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "5px 8px"
  button-bar-active:
    backgroundColor: "{colors.rubric}"
    textColor: "{colors.rubric-ink}"
  badge-p0:
    backgroundColor: "{colors.rubric-soft}"
    textColor: "{colors.rubric}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "1px 6px"
  badge-p1:
    backgroundColor: "{colors.bone-recessed}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "1px 6px"
  badge-p2:
    backgroundColor: "transparent"
    textColor: "{colors.slate}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "1px 6px"
  card-resume:
    backgroundColor: "{colors.bone-elevated}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "18px 20px"
  card-qa:
    backgroundColor: "{colors.bone-elevated}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "13px 16px"
  plate-lab:
    backgroundColor: "{colors.bone-elevated}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "16px"
  input-search:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "4px 2px"
  nav-topbar:
    backgroundColor: "{colors.bone}"
    textColor: "{colors.ink}"
    height: "48px"
---

# Design System: Interview Prep — Rubric Reference Setting

## Overview

**Creative North Star: "The Rubric Reference Setting"**

Every page in the local study site renders as a critical reference edition drawn by a 1px hairline ruling engine—warm unbleached bone paper, iron-black ink, and a single rubric vermilion accent. Built for 60–90 minute desktop deep-reading sessions on systems engineering topics (C++, operating systems, networking, storage engines, distributed consensus, and AI inference), the visual grammar prioritizes calm typographic authority and uninterrupted linear flow over decorative chrome.

The system rejects rounded SaaS documentation aesthetics, multi-card dashboard walls, drop-shadowed panels, and eyebrow/kicker labels stacked above headings. Structure is drawn exclusively with sharp zero-radius corners, hairline rules, three closely stepped paper surfaces, and printed geometric marks—hollow squares at rest, solid filled detents when active, struck-through labels when disabled, and 9px rubric corner registration ticks framing inline interactive apparatus plates.

Both day (unbleached bone) and night (warm lamp-black vellum) themes preserve the exact same hairline hierarchy and single-accent discipline, switching cleanly via `[data-theme="light"]` and `[data-theme="dark"]` with zero layout shift.

**Key Characteristics:**
- Zero border-radius universally across every surface, control, badge, table, and diagram frame.
- Three-step warm paper tonal layering (`bone-recessed`, `bone`, `bone-elevated`) divided by crisp 1px rules instead of drop shadows.
- Editorial serif reading prose (`Source Serif 4`) paired strictly with technical monospace apparatus and code (`JetBrains Mono`) using tabular numerals.
- One rubric vermilion accent reserved for active states, registration marks, links, priority-zero badges, and diagnostic faults.
- Printed geometric state vocabulary: hollow squares at rest, filled squares when active or visited, line-through when disabled, and corner registration marks on interactive plates.

## Colors

A warm archival ink-on-paper palette built around three paper steps, neutral slate/ash rules, and one high-authority rubric vermilion, mirrored into a warm lamp-black vellum dark theme with tuned contrast.

### Primary
- **Rubric Vermilion** (`#b82d1f` light / `#f07462` dark): The sole brand accent. Used for the edition registration mark, masthead divider cross, active margin detents, active lesson indicators, inline prose links, primary call-to-action fills, P0 priority badges, interactive plate corner ticks, and fault/miss diagnostics. Note: dark-mode `--rubric` was raised to `#f07462` in the shipped CSS for legibility against `#141311` vellum.
- **Rubric Deep / Bright Hover** (`#992317` light / `#f58a7a` dark): Hover state for primary buttons and prose links.
- **Rubric Wash** (`#f2e1da` light / `#261714` dark): Subtle tinted ground for P0 badges, selected byte-strip cells, active code-stepper lines, out-of-bounds memory slots, and missed-prediction verdicts.
- **Rubric Ink** (`#f8f4ec` light / `#141311` dark): High-contrast foreground text placed directly atop solid rubric fills.

### Neutral
- **Unbleached Bone / Lamp-Black Vellum** (`#f3eee3` light / `#141311` dark): Primary page canvas, reading column ground, top running bar, right margin rail, revealed Q&A answer wells, and resting detent buttons.
- **Recessed Paper** (`#ebe4d5` light / `#1a1815` dark): Secondary ground for the left curriculum rail, blockquotes, code-plate toolbars, table headers, Q&A drill toolbar, lab headers, and predict-before-reveal prompt strips.
- **Elevated Paper** (`#faf7f0` light / `#201d19` dark): Crisp foreground sheet for code plates, Mermaid figure plates, display math strips, Q&A flashcard faces, interactive lab plates, catalogue row hovers, and the Current Reading folio resume box.
- **Iron-Black / Bone Ink** (`#1a1a1a` light / `#ede8dc` dark): Primary display headings, strong prose emphasis, active detent button fills, and visited lesson square ticks.
- **Body Ink** (`#302d29` light / `#d3cdc0` dark): Long-form paragraph prose, navigation lesson titles, and revealed flashcard answers—slightly softened from full ink for low-glare reading.
- **Slate Ink** (`#59554d` light / `#a49d8f` dark): Secondary apparatus metadata—running heads, colophons, margin keys at rest, disabled button text, table captions, and memory slot addresses. (Shipped light value `#59554d` supersedes the `#5A5752` draft in the surface brief.)
- **Ash Hairline Rule** (`#c8c1b3` light / `#34302a` dark): Internal dividers—table row borders, catalogue row separators, nav track dividers, code bar bottoms, and P2 badge outlines. (Shipped light value `#c8c1b3` supersedes the `#B7B3AA` draft in the surface brief.)
- **Strong Structural Rule** (`#1a1a1a` light / `#736b5e` dark): Primary grid boundaries—top bar bottom rule, left/right rail dividers, H2 underlines, table top/bottom borders, code/diagram/lab plate frames, and detent button borders.

### Semantic & Syntax Inks
- **Verification Emerald** (`#1f6342` / soft `#e2efe7` light; `#67c792` / soft `#172a20` dark): Reserved strictly for successful prediction verdicts, recalled flashcard checks, defined ELF symbol tags (`T`), patched build states, and copy-code confirmation.
- **Caution Ochre** (`#8a5108` / soft `#f4ead2` light; `#e5ae4e` / soft `#2c2313` dark): Reserved strictly for undefined ELF symbol references (`U`), one-past-the-end array pointer markers, and numeric syntax literals (`--tok-num`).
- **Printed-Ink Syntax Tokens** (Highlight.js): Harmonized low-glare code ink mapped to keywords (`#8b2419` / `#e57968`), types (`#1b4d72` / `#84b4d8`), strings (`#235c3e` / `#83c49d`), numbers (`#8a5108` / `#e5ae4e`), italicized comments (`#6e695f` / `#8d8679`), preprocessor/meta (`#6e4514` / `#d9a066`), and function identifiers (`#1a1a1a` / `#ede8dc`).
- **Text Selection & Backdrop**: Light text selection uses `rgba(184, 45, 31, 0.16)`; modal search backdrop uses `rgba(20, 19, 17, 0.56)`.

### Named Rules
**The One-Rubric Rule.** Rubric vermilion is the sole brand accent; reserve it for active detents, registration marks, primary actions, inline links, P0 badges, and error diagnostics so its rarity guides the eye immediately.

**The Three-Paper Rule.** Differentiate recessed chrome, primary reading canvas, and framed plates solely through the three stepped paper neutrals (`bone-recessed`, `bone`, `bone-elevated`) and 1px rules—never with gradients or tinted card walls.

## Typography

**Display Font:** Source Serif 4 (self-hosted variable WOFF2, weights 400–700, fallback `Georgia, "Times New Roman", serif`)
**Body Font:** Source Serif 4 (self-hosted variable WOFF2, weights 400–700, `font-optical-sizing: auto`)
**Label/Mono Font:** JetBrains Mono (self-hosted variable WOFF2, weights 400–600, fallback `ui-monospace, "SF Mono", Menlo, Consolas, monospace`)

**Character:** Scholarly editorial serif paired with crisp engineering monospace. Source Serif 4 carries all reading authority from calm regular-weight display mastheads to high-legibility body paragraphs, while JetBrains Mono handles every apparatus key, code listing, hex byte, symbol table, and button label in strict tabular alignment.

### Hierarchy
- **Display** (400, `clamp(2.4rem, 3.6vw, 3.1rem)`, line-height `1.08`, tracking `-0.025em`, `text-wrap: balance`): Page and catalogue `<h1>` mastheads set in regular weight for classical reference poise.
- **Headline** (700, `1.65rem`, line-height `1.2`, tracking `-0.015em`): Numbered lesson `<h2>` sections underlined by a full-width `1px solid var(--rule-strong)` rule. Catalogue `<h2>` headers tighten to `1.38rem` with a `2px` bottom rule.
- **Title** (600, `1.28rem`, line-height `1.28`): Lesson `<h3>` subsections; interactive lab titles use `1rem` weight `700`.
- **Body Lead** (400, `1.15rem`, line-height `1.65`, full `--ink`): Opening paragraph (`.prose > p:first-child`) introducing each lesson directly beneath the rubric divider.
- **Body** (400, `1.09375rem` / `17.5px`, line-height `1.68`, `--ink-2`): Long-form prose constrained to a `46rem` (~68–70ch) reading measure for comfortable 60–90 minute sessions. Strong emphasis uses weight `650`.
- **Code** (400, `0.78rem`, line-height `1.6`, `tabular-nums`): Fenced code blocks inside `.code-frame pre`; inline prose code scales to `0.82em` inside a 1px ash-bordered elevated chip. Interactive widget code steppers and memory slots step tightly at `0.76rem`–`0.77rem`, with hex byte labels at `0.69rem`–`0.75rem`.
- **Label** (600, `0.72rem`, line-height `1.45`, tracking `0.06em`–`0.14em`, uppercase, `tabular-nums`): Universal apparatus register for running heads, colophons, rail section labels, table headers, priority badges, detent buttons, folio direction labels, and plate captions. Lesson `<h4>` headings adopt this mono uppercase register at `0.82rem` in rubric ink.

### Named Rules
**The Bare-Masthead Rule.** Open every page directly on the display `<h1>`, followed beneath by the hairline rubric divider and colophon—never stack an uppercase eyebrow or category kicker above a page or section heading.

**The Tabular-Apparatus Rule.** Set every track key, lesson number, card count, memory address, hex byte, and data table cell with `font-variant-numeric: tabular-nums` so columns align vertically across every row and state step.

## Layout

The site runs on a full-bleed three-column hairline frame directly beneath a sticky `48px` top running bar (`grid-template-columns: 284px minmax(0, 1fr) 240px`). Note: the shipped left rail settled at `284px` (4px wider than the `280px` draft in the surface brief) to accommodate numbered module titles cleanly.

- **Reading Column:** Centered inside the fluid middle track with `max-width: 46rem` (`--measure`) and generous breathing room (`padding: 40px clamp(18px, 4.5vw, 68px) 96px`), using `overflow-x: clip` so sticky side rails and wide scrollable code/table wrappers stay well-behaved.
- **Focus Mode (`html.is-focus`):** Toggled from the top bar; collapses the frame to a single `minmax(0, 1fr)` track, hides both side rails, and softens top-bar cell dividers from `--rule-strong` to `--rule`.
- **Sticky Rails:** Both left curriculum rail (`height: calc(100vh - 48px)`) and right margin outline (`max-height: calc(100vh - 48px)`) scroll independently with thin 8px custom-styled scrollbars.
- **Spacing Rhythm:** Built on tight 4px/8px structural increments (`4px` control gaps, `8px` slot/action spacing, `16px` plate and card internal padding, `24px` scroll-margin and empty-state padding, `40px` reading-column top lead-in).
- **Responsive Breakpoints:**
  - `<= 1220px`: Right margin rail hides; left rail narrows to `256px` (`grid-template-columns: 256px minmax(0, 1fr)`).
  - `<= 880px`: Center running head, Focus toggle, and keyboard hints hide; left rail becomes a fixed `min(310px, 86vw)` slide-over drawer (`transform: translateX(-100%)` to `0` in `200ms cubic-bezier(0.16, 1, 0.3, 1)`); catalogue metadata wraps below track titles; Prev/Next folio footer stacks to 1 column.
  - `<= 760px`: Interactive lab split-view stacks vertically, 4-column build-pipeline phase bars wrap to `2 × 2`, and memory slots collapse from 3 columns to 2 with tags beneath values.

## Elevation & Depth

All in-flow surfaces sit completely flat on a single drafting plane. Hierarchy is communicated exclusively through `1px` and `2px` hairline borders and the three-step paper surface shift (`bone-recessed` → `bone` → `bone-elevated`), never through ambient cards or raised panels.

### Shadow Vocabulary
- **Modal Panel** (`box-shadow: 0 22px 48px rgba(0, 0, 0, 0.28)`): Applied exclusively to `.search-panel` floating above its dimmed backdrop (`rgba(20, 19, 17, 0.56)`).
- **Mobile Rail Drawer** (`box-shadow: 12px 0 32px rgba(0, 0, 0, 0.2)`): Applied exclusively to `.left-rail` when opened as a fixed slide-over sheet below `880px`.
- **Inset Rule Accent** (`box-shadow: inset 0 -2px 0 var(--rubric)` / `inset 3px 0 0 var(--rubric)` / `inset 0 2px 0 var(--rubric)`): Zero-blur interior stroke markers indicating the active pipeline phase, current stepped code line, focused search header, or selected byte cell. Primary buttons use a double-rule inset (`inset 0 0 0 2px var(--rubric), inset 0 0 0 3px color-mix(in srgb, var(--rubric-ink) 45%, transparent)`) to evoke a printed frame stamp.

### Named Rules
**The Hairline-Over-Shadow Rule.** In-flow plates, flashcards, tables, and rails are strictly flat at rest and on hover; drop shadows are permitted only on true floating overlays (the search dialog and the mobile slide-over rail).

## Shapes

The entire form language is orthogonal, drafted, and mechanical—zero curvature anywhere.

- **Universal Zero Radius:** `border-radius: 0` is enforced globally via `*, *::before, *::after`. Pills, rounded cards, and soft checkboxes are forbidden.
- **Printed Geometric State Marks:** Status indicators are bare 1px squares rather than circles or icon-font glyphs:
  - `7px × 7px` hollow squares (`.visit-tick`, `.toc-detent`) fill with solid ink when visited or rubric vermilion when active.
  - `9px × 9px` hollow squares (`.qa-detent`) fill with rubric when expanded/missed or emerald when recalled.
  - `8px × 8px` phase marks (`.phase-mark`) fill with rubric when active or emerald when passing.
  - `12px × 12px` custom checkboxes (`.lab-toggle input`) fill solid rubric when checked.
  - `7px × 7px` CSS right-angle border chevrons rotate cleanly from `-45deg` (closed) to `45deg` (open) in `160ms`.
- **Corner Registration Marks:** Every interactive `.lab-plate` carries crisp 9px × 1px horizontal and 1px × 9px vertical rubric registration ticks in all four corners drawn via CSS `linear-gradient` pseudo-elements.
- **Border Line-Style Grammar:** Solid `1px` (`--rule` / `--rule-strong`) for structure; `2px solid` for major horizontal anchors (table top, catalogue H2, blockquote left accent, active nav left bar); `1px dotted` separating Q&A question from revealed answer; `1px dashed` marking dead stack frames, ASan redzones, and out-of-bounds memory cells.
- **Focus Ring:** Crisp `1.5px solid var(--rubric)` outline with `2px` offset on `:focus-visible`.

## Components

Every component feels like calibrated printed apparatus: crisp hairline edges, instant tonal or inverted-ink state shifts (`120ms`–`140ms cubic-bezier(0.16, 1, 0.3, 1)`), and zero decorative bounce. All motion collapses to `0.01ms` under `prefers-reduced-motion: reduce`.

### Buttons
- **Shape:** Sharp orthogonal rectangle (`0px` radius), `1px solid var(--rule-strong)` border, mono uppercase `0.72rem` label.
- **Primary (`.primary-btn`):** Solid rubric fill (`#b82d1f`), rubric-ink text (`#f8f4ec`), `8px 16px` padding, and a crisp inner double-rule frame via inset `box-shadow`. Hover darkens to `#992317`.
- **Detent / Secondary (`.detent-btn`, `.secondary-btn`):** Bone ground (`#f3eee3`), ink text (`#1a1a1a`), `6px 12px` padding. Hover shifts to recessed paper (`#ebe4d5`); active `.is-active` inverts completely to ink ground with bone text.
- **Segmented Detent Group (`.detent-group`):** Connected button strip sharing a single `1px solid var(--rule-strong)` outer frame and internal right hairlines (`5px 10px` padding). Supports `.is-active` (ink inversion), `.is-rubric` (rubric fill), and `:disabled` (slate ink with `text-decoration: line-through`).
- **Top Bar Control (`.bar-btn`, `.icon-btn`):** Transparent borderless ground (`5px 8px` padding) that reveals a `1px solid var(--rule-strong)` frame on hover and fills solid rubric when `aria-pressed="true"`. Hosts inline 1px-bordered `<kbd>` shortcut keys.
- **Copy Button (`.copy-btn`):** Compact `2px 8px` hairline control inside code plate headers; shifts border and label to verification emerald (`--ok`) on `.is-copied`.

### Badges
- **Priority Badges (`.prio-badge`):** Sharp `0px` inline mono tags (`0.72rem`, weight `600`, `1px 6px` padding, `1px` border). `P0` uses rubric border/text on rubric-soft wash; `P1` uses ink border/text on recessed paper; `P2` uses ash border and slate text on transparent ground.
- **Symbol & Memory Slot Tags (`.sym-tag`, `.slot-tag`):** Monospace semantic indicators inside interactive widgets mapping ELF symbol classes (`T` emerald, `U` ochre, `W` ink, duplicate rubric) and stack registers (`RSP` solid rubric).

### Cards / Containers
- **Current Reading Folio Box (`.folio-resume`):** Elevated paper (`#faf7f0`), `1px solid var(--rule-strong)`, `18px 20px` padding, flex row pairing resume title/subtitle with Primary and Secondary buttons.
- **Catalogue Rows (`.catalogue-row`):** Flat hairline-separated list rows (`44px | 1fr | auto` grid, `14px 8px` padding, `1px solid var(--rule)` bottom border) with rubric tabular track keys (`01`–`10`, `A1`–`A3`), title/focus prose, read counts, and inline-SVG arrow entry links. Hover shifts row ground to elevated paper.
- **Q&A Flashcard Accordion (`.qa-card`):** Vertically stacked `<details>` cards sharing collapsed 1px rules on elevated paper. Clicking the `13px 16px` summary expands the `12px 16px 15px 40px` answer on bone ground beneath a `1px dotted var(--rule)` line, filling the `9px` square detent with rubric. Drill mode reveals self-check `Recalled` (emerald) and `Missed` (rubric) buttons and live tally updates.
- **Code & Mermaid Plates (`.code-frame`, `.mermaid-plate`):** Framed in `1px solid var(--rule-strong)` on elevated paper with a recessed-paper top header bar (`5px–6px 12px` padding) holding the uppercase mono language/caption label and Copy control.
- **Ruled Reference Tables (`.prose table`):** Border-collapsed tables anchored by a `2px solid var(--rule-strong)` top rule, `1.5px` bottom rule, recessed mono uppercase `<thead>`, and `1px solid var(--rule)` row dividers with subtle elevated-paper row hover.

### Inputs / Fields
- **Search Drawer (`.search-drawer`, `.search-panel`):** Centered modal (`min(640px, 100%)`, `1px solid var(--rule-strong)`, elevated header) opened via `/` or the top bar `Index` button. `.search-input` is borderless `1.05rem` serif on transparent ground; focusing triggers an inset `2px` bottom rubric rule on `.search-head`. Results list in hairline-divided rows with rubric context labels and recessed-paper hover/selection states.
- **Lab Checkboxes (`.lab-toggle`):** Custom `12px × 12px` square inputs (`1px solid var(--rule-strong)` on elevated paper) filling solid rubric when checked.

### Navigation
- **Top Running Bar (`.top-bar`):** Sticky `48px` three-column grid aligned directly to the page rails (`284px | 1fr | 240px`), separated by `1px solid var(--rule-strong)`. Left cell holds the inline-SVG registration mark + `INTERVIEW PREP` wordmark; center cell shows the truncated uppercase mono running head; right cell holds `Index /`, `Focus`, and `Night/Day` toggles.
- **Left Curriculum Rail (`.left-rail`):** Recessed paper (`#ebe4d5`) housing collapsible `<details class="nav-track">` accordions with rubric track keys, CSS border chevrons, module subheaders, and lesson links bearing `7px` visited square ticks and a `2px` rubric left border when active.
- **Right Margin Apparatus (`.right-rail`):** Bone canvas listing H2 and indented H3 (`padding-left: 16px`) outline links with `7px` square detents that fill rubric as scroll crosses each heading, plus a bottom `Mark lesson read` detent control.
- **Folio Footer (`.folio-nav`):** Two-column Prev (`[`) / Next (`]`) card grid separated from the lesson by a `1px solid var(--rule-strong)` top rule (`margin-top: 56px`), highlighting border to rubric on hover.

### Interactive Reference Plates
- **Signature Component (`.lab-plate`):** Mounted inline after lesson headings via `WIDGETS` in `tools/build_site.py`. Combines a `1px solid var(--rule-strong)` elevated-paper frame with four `9px` rubric corner registration ticks, a recessed header bar containing the rubric lab code (`01.01`), serif title, and segmented `.detent-group` controls, an optional `.lab-subbar` for mode toggles, a main `.lab-body` workspace (4-phase build pipeline, 20-byte pointer-arithmetic strip, or split code-stepper + live memory-slot stage), and a bottom `.predict-bar` that forces learner prediction before revealing `.predict-verdict` (`is-ok` emerald or `is-bad` rubric).

## Do's and Don'ts

### Do:
- **Do** enforce `border-radius: 0` on every new element, control, diagram container, and widget plate without exception.
- **Do** separate adjacent surfaces with `1px solid var(--rule)` or `1px solid var(--rule-strong)` and the three stepped paper neutrals (`bone-recessed`, `bone`, `bone-elevated`).
- **Do** keep rubric vermilion (`#b82d1f` light / `#f07462` dark) as the sole accent across interactive states, registration marks, links, and P0 priority indicators.
- **Do** open every page and section directly with its heading, placing dividing rules and colophons beneath `<h1>` rather than above it.
- **Do** set all indices, lesson codes, memory addresses, hex bytes, and tables in `JetBrains Mono` with `font-variant-numeric: tabular-nums`.
- **Do** pair every interactive widget with step-by-step inspection and a predict-before-reveal prompt strip using the lesson's exact code, addresses, and symbols.
- **Do** preserve full dual-theme parity by referencing CSS custom properties (`--bone`, `--ink`, `--rule-strong`, `--rubric`, etc.) rather than hardcoding light-only hex values in new components.

### Don't:
- **Don't** introduce rounded corners, pill badges, circular status dots, or soft SaaS card elevations anywhere in the interface.
- **Don't** apply drop shadows to in-flow cards, code plates, flashcards, or interactive widgets; reserve shadows strictly for floating overlays (`.search-panel` and mobile `.left-rail`).
- **Don't** stack uppercase eyebrows or category kickers above `<h1>`, `<h2>`, or `<h3>` headings.
- **Don't** introduce a second brand accent color or decorative gradients; keep semantic emerald (`--ok`) and ochre (`--warn`) strictly scoped to verification verdicts, symbol classes, and syntax tokens.
- **Don't** use external icon fonts or raster icons when crisp 1px inline SVG marks or geometric CSS squares express the state cleanly.
- **Don't** build passive autoplay animations in widgets; every interactive plate must require learner prediction or direct state manipulation.

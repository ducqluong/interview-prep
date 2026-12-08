#!/usr/bin/env python3
"""Verify the interactive Lab Plate widgets; exit non-zero on any violation.

    py tools/verify_widgets.py            # every track
    py tools/verify_widgets.py --track 04 # one track's manifest and scripts only

Checks:
  1. tools/build_site.py builds cleanly (into a temp dir) with the selected manifests,
     which proves every manifest file, heading and script mounts.
  2. node --check passes on every widget script.
  3. Every manifest widget_id is registered verbatim in its script, and every
     registerWidget() id in a script is listed in a manifest.
  4. Static layout and theme lint on every widget script (widget_core.js excluded):
     long static text in SVG <text>, raw Markdown backticks in prose strings,
     hardcoded hex colors, border-radius / rx / ry, box-shadow, gradients,
     autoplay timers or SVG animation, inline on* handlers, element ids that are
     not track-prefixed or not unique, and duplicate or malformed plate codes.
  5. tools/widget_smoke.mjs mounts each widget in a fake DOM, fires every control,
     and checks each render for runtime errors, long rendered SVG <text>, NaN,
     bare undefined/null, and raw backticks or **bold**.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WIDGETS = ROOT / "tools" / "widgets"
MANIFESTS = WIDGETS / "manifests"

SVG_TEXT_MAX = 58
TRACK_PREFIX = {
    "01": "cpp", "02": "dsa", "03": "arch", "04": "os", "05": "net",
    "06": "db", "07": "ds", "08": "des", "09": "ops", "10": "ai",
}

errors: list[str] = []


def err(where: str, msg: str) -> None:
    errors.append(f"{where}: {msg}")


def strip_expressions(text: str) -> str:
    """Remove ${...} expressions (brace-balanced) from template text."""
    out, i = [], 0
    while i < len(text):
        if text.startswith("${", i):
            depth, i = 1, i + 2
            while i < len(text) and depth:
                depth += {"{": 1, "}": -1}.get(text[i], 0)
                i += 1
        else:
            out.append(text[i])
            i += 1
    return "".join(out)


def js_string_literals(src: str):
    """Yield (line, quote, body) for every '...' and "..." literal in JS code context.

    A small lexer: tracks comments, template literals (with nested ${} code), and
    plain strings, so quotes inside template text are not mistaken for JS strings.
    Regex literals are not handled; widget scripts do not use them in code that matters here.
    """
    i, n, line = 0, len(src), 1
    stack = ["code"]  # "code" or "tpl"; code frames inside ${} track brace depth
    depth = [0]
    while i < n:
        c = src[i]
        if c == "\n":
            line += 1
        mode = stack[-1]
        if mode == "tpl":
            if c == "\\":
                i += 2
                continue
            if c == "`":
                stack.pop(); depth.pop()
                i += 1
                continue
            if src.startswith("${", i):
                stack.append("code"); depth.append(0)
                i += 2
                continue
            i += 1
            continue
        # code mode
        if src.startswith("//", i):
            j = src.find("\n", i)
            i = n if j < 0 else j
            continue
        if src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            line += src.count("\n", i, j)
            i = j
            continue
        if c in "'\"":
            j, start_line = i + 1, line
            while j < n and src[j] != c and src[j] != "\n":
                j += 2 if src[j] == "\\" else 1
            yield start_line, c, src[i + 1 : j]
            i = j + 1
            continue
        if c == "`":
            stack.append("tpl"); depth.append(0)
            i += 1
            continue
        if c == "{":
            depth[-1] += 1
        elif c == "}":
            if len(stack) > 1 and depth[-1] == 0:
                stack.pop(); depth.pop()  # end of ${...}
                i += 1
                continue
            depth[-1] -= 1
        i += 1


def line_of(src: str, pos: int) -> int:
    return src.count("\n", 0, pos) + 1


def lint_script(path: Path, prefix: str | None, all_ids: dict[str, str], plate_codes: dict[str, str]) -> None:
    src = path.read_text(encoding="utf-8")
    name = path.name

    # SVG <text> with long static content
    for m in re.finditer(r"<text\b[^>]*>(.*?)</text>", src, re.S):
        visible = strip_expressions(m.group(1))
        visible = re.sub(r"<[^>]+>", "", visible)  # <tspan> etc.
        visible = re.sub(r"&[a-zA-Z#0-9]+;", "x", visible)
        visible = " ".join(visible.split())
        if len(visible) > SVG_TEXT_MAX:
            err(f"{name}:{line_of(src, m.start())}",
                f"SVG <text> has {len(visible)} static chars (> {SVG_TEXT_MAX}); move prose to .plate-note: {visible[:70]!r}")

    # Raw Markdown backticks inside plain JS strings (prose rendered as HTML)
    for ln, _q, body in js_string_literals(src):
        if "`" in body:
            err(f"{name}:{ln}", f"raw backtick in string literal; use <code>…</code>: {body[:70]!r}")

    for m in re.finditer(r"(?<![&\w])#[0-9a-fA-F]{3,8}(?![\w-])", src):
        err(f"{name}:{line_of(src, m.start())}", f"hardcoded hex color {m.group(0)}; use a CSS custom property")
    for m in re.finditer(r"border-radius\s*:\s*([^;\"'`]+)", src):
        if m.group(1).strip() not in ("0", "0px"):
            err(f"{name}:{line_of(src, m.start())}", "border-radius must be 0")
    for m in re.finditer(r"\br[xy]\s*=\s*[\"']?([0-9.]+)", src):
        if float(m.group(1)) != 0:
            err(f"{name}:{line_of(src, m.start())}", "rounded SVG rect (rx/ry); corners must be square")
    for pat, msg in [
        (r"box-shadow", "box-shadow is not allowed"),
        (r"(?:linear|radial|conic)-gradient|<(?:linear|radial)Gradient", "gradients are not allowed"),
        (r"\bsetInterval\s*\(|\brequestAnimationFrame\s*\(|<animate\w*\b|@keyframes", "autoplay animation is not allowed"),
        (r"\son[a-z]+\s*=\s*[\"']", "inline on* handler; attach listeners in render()"),
    ]:
        for m in re.finditer(pat, src):
            err(f"{name}:{line_of(src, m.start())}", msg)

    # Literal element ids: track-prefixed and unique across every widget script
    for m in re.finditer(r"\bid=\"([^\"$]+)\"", src):
        ident = m.group(1)
        where = f"{name}:{line_of(src, m.start())}"
        if prefix and not ident.startswith(prefix + "-"):
            err(where, f"element id {ident!r} must start with the track prefix '{prefix}-'")
        if ident in all_ids and all_ids[ident] != where:
            err(where, f"element id {ident!r} also defined at {all_ids[ident]}")
        all_ids.setdefault(ident, where)

    # Plate codes
    for m in re.finditer(r"lab-code\">Plate (\d\d)\.(\d\d)([A-Z])\b", src):
        code = m.group(0).split(">", 1)[1]
        where = f"{name}:{line_of(src, m.start())}"
        if m.group(1) not in TRACK_PREFIX:
            err(where, f"{code}: unknown track number")
        if code in plate_codes and plate_codes[code] != where:
            err(where, f"{code} also used at {plate_codes[code]}")
        plate_codes.setdefault(code, where)


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--track", help="Two-digit track number to verify alone (e.g. 04).")
    args = ap.parse_args()
    track = args.track

    # Manifests
    manifest_files = sorted(MANIFESTS.glob("*.json"))
    script_prefix: dict[str, str] = {}
    script_ids: dict[str, set[str]] = {}
    manifest_ids: set[str] = set()
    selected_scripts: set[str] = set()
    for mf in manifest_files:
        tt = mf.name[:2]
        try:
            items = json.loads(mf.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            err(mf.name, f"invalid JSON ({exc})")
            continue
        if tt not in TRACK_PREFIX:
            err(mf.name, "manifest name must start with a track number 01-10")
            continue
        for i, w in enumerate(items):
            script, wid = w.get("script", ""), w.get("widget_id", "")
            manifest_ids.add(wid)
            other = script_prefix.setdefault(script, TRACK_PREFIX[tt])
            if other != TRACK_PREFIX[tt]:
                err(f"{mf.name}[{i}]", f"script {script} is shared across tracks")
            if not track or tt == track:
                selected_scripts.add(script)
                if not wid.startswith(TRACK_PREFIX[tt] + "-"):
                    err(f"{mf.name}[{i}]", f"widget_id {wid!r} must start with '{TRACK_PREFIX[tt]}-'")
                script_ids.setdefault(script, set()).add(wid)

    # Scripts in scope: those the selected manifests reference, plus orphans named for the track
    all_scripts = sorted(p for p in WIDGETS.glob("*.js") if p.name != "widget_core.js")
    if track:
        scope = [p for p in all_scripts if p.name in selected_scripts or p.name.startswith(f"t{track}_")]
    else:
        scope = all_scripts

    # 1. Site build
    with tempfile.TemporaryDirectory(prefix="verify-widgets-") as tmp:
        cmd = [sys.executable, str(ROOT / "tools" / "build_site.py"), "--out", tmp]
        if track:
            cmd += ["--tracks", track]
        res = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT)
        if res.returncode != 0:
            tail = (res.stderr or res.stdout).strip().splitlines()[-12:]
            err("build_site.py", "build failed:\n    " + "\n    ".join(tail))
        else:
            print(res.stdout.strip())

    # 2. Syntax
    node = shutil.which("node")
    if not node:
        err("node", "node not found on PATH; cannot syntax-check widget scripts")
    else:
        for p in scope + [WIDGETS / "widget_core.js"]:
            res = subprocess.run([node, "--check", str(p)], capture_output=True, text=True)
            if res.returncode != 0:
                err(p.name, "node --check failed:\n    " + "\n    ".join(res.stderr.strip().splitlines()[:6]))

    # 3. Registration
    for p in scope:
        src = p.read_text(encoding="utf-8")
        registered = set(re.findall(r"registerWidget\(\s*[\"']([^\"']+)[\"']", src))
        for wid in sorted(script_ids.get(p.name, set()) - registered):
            err(p.name, f"manifest widget_id {wid!r} is not registered in this script")
        for wid in sorted(registered - manifest_ids):
            err(p.name, f"registerWidget({wid!r}) has no manifest entry")
        if p.name not in script_prefix:
            err(p.name, "script is not referenced by any manifest")

    # 5. Runtime smoke test: mount each widget in a fake DOM and click through its controls
    if node:
        for p in scope:
            ids = sorted(script_ids.get(p.name, set()))
            if not ids:
                continue
            res = subprocess.run([node, str(ROOT / "tools" / "widget_smoke.mjs"), str(p), *ids],
                                 capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
            for line in (res.stdout + res.stderr).strip().splitlines():
                err(p.name, "smoke: " + line)
            if res.returncode != 0 and not (res.stdout + res.stderr).strip():
                err(p.name, f"smoke test exited {res.returncode}")

    # 4. Static lint (ids and plate codes are checked against every script)
    all_ids: dict[str, str] = {}
    plate_codes: dict[str, str] = {}
    scope_names = {p.name for p in scope}
    for p in all_scripts:
        before = len(errors)
        lint_script(p, script_prefix.get(p.name), all_ids, plate_codes)
        if p.name not in scope_names:
            # Out-of-scope scripts only contribute ids/codes; drop their own findings.
            del errors[before:]

    if errors:
        print(f"\n{len(errors)} widget violation(s):", file=sys.stderr)
        for e in errors:
            print(f"  {e}", file=sys.stderr)
        return 1
    print(f"verify_widgets: OK ({len(scope)} scripts{' in track ' + track if track else ''})")
    return 0


if __name__ == "__main__":
    sys.exit(main())

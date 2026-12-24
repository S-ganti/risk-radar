#!/usr/bin/env python3
"""Join site/src into one self-contained index.html.   python scripts/build_site.py"""
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "site" / "src"
ORDER = ["engine.js", "icons.js", "core.js", "stream.js", "overview.js", "companies.js", "markets.js", "stress.js", "hedge.js",
         "board.js", "method.js", "boot.js"]


def build(stamp=None):
    js = "\n".join((SRC / f).read_text(encoding="utf-8") for f in ORDER)
    if "</script" in js.lower():
        raise SystemExit("a script tag inside the JavaScript would end the page early")
    html = (SRC / "shell.html").read_text(encoding="utf-8")
    return (html.replace("{{BUILD}}", stamp or f"{date.today().isoformat()}-v2")
            .replace("{{CSS}}", (SRC / "style.css").read_text(encoding="utf-8")).replace("{{JS}}", "'use strict';\n" + js))


if __name__ == "__main__":
    out = build()
    (ROOT / "index.html").write_text(out, encoding="utf-8", newline="\n")
    print(f"index.html {len(out) // 1024} KB")

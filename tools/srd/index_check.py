#!/usr/bin/env python3
"""Check the data against the PDF's own lists: its contents page and its index of stat blocks.

    python3 -I index_check.py raw.json data_dir
"""
import glob
import json
import os
import re
import sys


def clean(t):
    return t.replace("\u00ad", "").replace("\u200b", "").replace("\u00a0", " ").replace("\x07", "")


def listing(pages, first, last):
    """(name, page number) for every dotted line on these pages, column by column."""
    out = []
    for p in pages:
        if not first <= p["page"] <= last:
            continue
        spans = [s for s in p["spans"] if clean(s["t"]).strip() and s["s"] < 10 and 40 < s["oy"] < p["height"] - 45]
        cols = sorted({round(s["x0"] / 40) for s in spans})
        for c in cols:
            pending = ""
            for s in sorted((s for s in spans if round(s["x0"] / 40) == c), key=lambda s: s["oy"]):
                t = clean(s["t"]).strip()
                m = re.match(r"^(.*?)\s*\.+\s*(\d+)$", t)
                if m:
                    out.append(((pending + " " + m.group(1)).strip(), int(m.group(2)), p["page"]))
                    pending = ""
                else:
                    pending = (pending + " " + t).strip()
    return out


def main():
    raw = json.load(open(sys.argv[1], encoding="utf-8"))
    pages = raw if isinstance(raw, list) else raw["pages"]
    data = sys.argv[2]
    sections = [s for f in sorted(glob.glob(os.path.join(data, "sections", "*.json"))) for s in json.load(open(f, encoding="utf-8"))]
    creatures = json.load(open(os.path.join(data, "entries", "creatures.json"), encoding="utf-8"))
    lines = listing(pages, 2, 4)
    # the index of stat blocks starts where the names begin again from A after the contents
    start = next(i for i, (n, _, pg) in enumerate(lines) if n == "Aboleth" and pg >= 2 and not any(s["title"] == "Aboleth" and s["level"] < 2 for s in sections))
    contents, index = lines[:start], lines[start:]
    bad = 0
    titles = {}
    for s in sections:
        titles.setdefault(re.sub(r"\s+", " ", s["title"]).lower(), set()).add(s["page"])
    for s in sections:
        for b in s["blocks"]:
            if b["type"] == "sidebar":  # the contents page lists one boxed text by its title
                titles.setdefault(b["title"].lower(), set()).add(b["page"])
    for name, page, _ in contents:
        if page not in titles.get(name.lower(), set()):
            bad += 1
            print(f"contents: {name!r} on page {page}: the data has {sorted(titles.get(name.lower(), []))}")
    have = {(c["name"].lower(), c["page"]) for c in creatures}
    for name, page, _ in index:
        if (name.lower(), page) not in have:
            bad += 1
            print(f"stat block index: {name!r} on page {page} is not in the data on that page")
    listed = {n.lower() for n, _, _ in index}
    for c in creatures:
        if c["bestiary"] and c["name"].lower() not in listed:
            bad += 1
            print(f"creature {c['name']!r} (page {c['page']}) is not in the PDF's index")
    print(f"contents lines checked: {len(contents)}; stat block index lines checked: {len(index)}; creatures in the two creature chapters: {sum(1 for c in creatures if c['bestiary'])}; elsewhere: {sum(1 for c in creatures if not c['bestiary'])}")
    print("all of them match" if not bad else f"{bad} do not match")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

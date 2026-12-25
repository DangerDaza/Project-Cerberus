"""Nothing lost, nothing doubled: count every letter and digit in the PDF's
text and in the converted blocks, and compare.

Usage: python3 -I check.py <raw.json> <blocks.json>

Left out of the PDF's side on purpose: page footers, the contents pages and
index (pages 2 to 4), the tiny "MOD SAVE" labels over each stat block's
ability table, the numbers of numbered lists (kept as the list's order), and
a table's header where it is printed a second time because the table carries
on in the next column or on the next page.
"""
import collections
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import structure as S  # noqa: E402


def letters(text, into):
    for ch in text:
        if ch.isalnum() or ch in "½⅓×÷†+−":
            into[ch] += 1


def walk(blocks, into, numbers):
    for b in blocks:
        t = b["type"]
        if t == "heading":
            letters(b["text"], into)
        elif t == "p":
            letters(b["text"], into)
        elif t == "list":
            for it in b["items"]:
                letters(it, into)
            if b["ordered"]:
                for n in range(b.get("start", 1), b.get("start", 1) + len(b["items"])):
                    letters(str(n), numbers)
        elif t == "props":
            for it in b["items"]:
                letters(it["label"], into)
                letters(it["value"], into)
        elif t == "table":
            letters(b["title"], into)
            for c in b["columns"]:
                letters(c, into)
            for sp in b.get("spanning", []):
                letters(sp["text"], into)
            for r in b["rows"]:
                for c in r:
                    letters(c, into)
            for n in b.get("notes", []):
                letters(n, into)
            for c in b.get("_repeated", []):
                letters(c, numbers)  # a header printed again where the table carries on
        elif t == "sidebar":
            letters(b["title"], into)
            walk(b["blocks"], into, numbers)
        elif t == "statblock":
            letters(b["name"], into)
            letters(b["meta"], into)
            for f in b["fields"]:
                letters(f["label"], into)
                letters(f["value"], into)
            letters(b.get("_abil_text", ""), into)
            for sec in b["sections"]:
                letters(sec["title"], into)
                letters(sec.get("intro", ""), into)
                for e in sec["entries"]:
                    letters(e["name"], into)
                    letters(e["text"], into)


def main():
    pages = json.load(open(sys.argv[1], encoding="utf-8"))
    blocks = json.load(open(sys.argv[2], encoding="utf-8"))
    raw = collections.Counter()
    for p in pages:
        if p["page"] in S.SKIP_PAGES:
            continue
        for s in p["spans"]:
            k = S.kind_of(s)
            if k in ("footer", "sbhdr"):
                continue
            letters(S.clean(s["t"]), raw)
    got, numbers = collections.Counter(), collections.Counter()
    walk(blocks, got, numbers)
    got_plus = got + numbers
    total_raw, total_got = sum(raw.values()), sum(got_plus.values())
    print(f"letters and digits in the PDF text: {total_raw}")
    print(f"letters and digits in the blocks:   {total_got}")
    diff = {ch: got_plus[ch] - raw[ch] for ch in set(raw) | set(got_plus) if got_plus[ch] != raw[ch]}
    if diff:
        print("differences (blocks minus PDF):")
        for ch, d in sorted(diff.items(), key=lambda kv: -abs(kv[1])):
            print(f"   {ch!r}: {d:+d}")
        sys.exit(1)
    print("every letter and digit is accounted for")


if __name__ == "__main__":
    main()

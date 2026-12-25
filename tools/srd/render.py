"""Blocks to one readable Markdown file, for checking the conversion by eye.

Usage: python3 -I render.py <blocks.json> <out.md> [<first page> <last page>]
"""
import json
import sys


def cell(t):
    return t.replace("|", "\\|").replace("\n", "<br>")


def render(blocks, out, depth=0):
    pre = "> " * depth
    for b in blocks:
        t = b["type"]
        if t == "heading":
            out.append(f"\n{pre}{'#' * b['level']} {b['text']}  <!-- p{b['page']} -->\n")
        elif t == "p":
            out.append(f"{pre}{b['text']}\n")
        elif t == "list":
            for n, item in enumerate(b["items"], b.get("start", 1)):
                mark = f"{n}." if b["ordered"] else "-"
                out.append(f"{pre}{mark} {item}")
            out.append(pre)
        elif t == "props":
            for it in b["items"]:
                out.append(f"{pre}**{it['label']}:** {it['value']}  ")
            out.append(pre)
        elif t == "table":
            if b["title"]:
                out.append(f"{pre}**Table: {b['title']}**  <!-- p{b['page']} -->\n")
            ncol = max([len(b["columns"])] + [len(r) for r in b["rows"]])
            cols = b["columns"] or [""] * ncol
            for sp in b.get("spanning", []):
                out.append(f"{pre}_(columns {sp['from'] + 1}–{sp['to'] + 1}: {sp['text']})_\n")
            out.append(pre + "| " + " | ".join(cell(c) for c in cols) + " |")
            out.append(pre + "|" + "---|" * ncol)
            for r in b["rows"]:
                out.append(pre + "| " + " | ".join(cell(c) for c in r) + " |")
            for n in b.get("notes", []):
                out.append(f"{pre}\n{pre}{n}")
            out.append(pre)
        elif t == "sidebar":
            out.append(f"{pre}> **{b['title']}**\n{pre}>")
            render(b["blocks"], out, depth + 1)
            out.append(pre)
        elif t == "statblock":
            out.append(f"{pre}> #### {b['name']}  <!-- stat block, p{b['page']} -->")
            out.append(f"{pre}> *{b['meta']}*\n{pre}>")
            for f in b["fields"]:
                out.append(f"{pre}> **{f['label']}** {f['value']}  ")
            if b["abilities"]:
                ab = b["abilities"]
                out.append(f"{pre}>\n{pre}> | | Score | Mod | Save |\n{pre}> |---|---|---|---|")
                for k in ("str", "dex", "con", "int", "wis", "cha"):
                    if k in ab:
                        out.append(f"{pre}> | {k.upper()} | {ab[k]['score']} | {ab[k]['mod']:+d} | {ab[k]['save']:+d} |")
            for sec in b["sections"]:
                out.append(f"{pre}>\n{pre}> ##### {sec['title']}")
                if sec.get("intro"):
                    out.append(f"{pre}> {sec['intro']}\n{pre}>")
                for e in sec["entries"]:
                    text = e["text"].replace("\n", f"  \n{pre}> ")
                    out.append(f"{pre}> ***{e['name']}.*** {text}\n{pre}>")
            out.append(pre)


def main():
    blocks = json.load(open(sys.argv[1], encoding="utf-8"))
    if len(sys.argv) > 4:
        lo, hi = int(sys.argv[3]), int(sys.argv[4])
        blocks = [b for b in blocks if lo <= b["page"] <= hi]
    out = []
    render(blocks, out)
    open(sys.argv[2], "w", encoding="utf-8").write("\n".join(out) + "\n")


if __name__ == "__main__":
    main()

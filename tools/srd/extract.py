"""Step 1: pull every piece of text out of the PDF with its font, size and place.

Usage: python3 -I extract.py <pdf> <out.json>
Writes one record per page: {page, width, height, spans:[{t, f, s, fl, c, x0, y0, x1, y1, bl, ln}], rects:[...]}.
Nothing is interpreted here; the later steps read this file.
"""
import json
import sys

import pymupdf


def main() -> None:
    pdf_path, out_path = sys.argv[1], sys.argv[2]
    doc = pymupdf.open(pdf_path)
    pages = []
    for pno in range(doc.page_count):
        page = doc[pno]
        d = page.get_text("dict", flags=pymupdf.TEXT_PRESERVE_LIGATURES | pymupdf.TEXT_PRESERVE_WHITESPACE)
        spans = []
        for bi, block in enumerate(d["blocks"]):
            if block.get("type") != 0:
                continue
            for li, line in enumerate(block["lines"]):
                for span in line["spans"]:
                    if span["text"] == "":
                        continue
                    x0, y0, x1, y1 = span["bbox"]
                    spans.append(
                        {
                            "t": span["text"],
                            "f": span["font"],
                            "s": round(span["size"], 2),
                            "fl": span["flags"],
                            "c": span["color"],
                            "x0": round(x0, 2),
                            "y0": round(y0, 2),
                            "x1": round(x1, 2),
                            "y1": round(y1, 2),
                            "oy": round(span["origin"][1], 2),
                            "bl": bi,
                            "ln": li,
                        }
                    )
        # Filled boxes and ruled lines: table shading, sidebars, stat block rules.
        rects = []
        for dr in page.get_drawings():
            fill = dr.get("fill")
            stroke = dr.get("color")
            for item in dr.get("items", []):
                kind = item[0]
                if kind == "re":
                    r = item[1]
                    box = (r.x0, r.y0, r.x1, r.y1)
                elif kind == "l":
                    a, b = item[1], item[2]
                    box = (min(a.x, b.x), min(a.y, b.y), max(a.x, b.x), max(a.y, b.y))
                elif kind == "qu":
                    r = item[1].rect
                    box = (r.x0, r.y0, r.x1, r.y1)
                else:
                    continue
                rects.append(
                    {
                        "k": kind,
                        "x0": round(box[0], 2),
                        "y0": round(box[1], 2),
                        "x1": round(box[2], 2),
                        "y1": round(box[3], 2),
                        "fill": [round(v, 3) for v in fill] if fill else None,
                        "stroke": [round(v, 3) for v in stroke] if stroke else None,
                    }
                )
        pages.append({"page": pno + 1, "width": page.rect.width, "height": page.rect.height, "spans": spans, "rects": rects})
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(pages, f, ensure_ascii=False)
    print(f"{len(pages)} pages, {sum(len(p['spans']) for p in pages)} spans, {sum(len(p['rects']) for p in pages)} drawings")


if __name__ == "__main__":
    main()

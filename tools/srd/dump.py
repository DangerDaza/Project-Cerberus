"""Debug view: print one page's lines, column by column, with font tags.

Usage: python3 -I dump.py <raw.json> <page> [<page> ...]
"""
import json
import sys

ABBR = {
    "Cambria": "C", "Cambria-Italic": "Ci", "Cambria-Bold": "Cb", "Cambria-BoldItalic": "Cbi",
    "GillSans": "G", "GillSans-SemiBold": "Gs", "GillSans-Italic": "Gi", "GillSans-Bold": "Gb",
    "GillSans-BoldItalic": "Gbi", "GillSans-Light": "Gl", "GillSans-SemiBold-SC700": "Gsc", "GillSans-Bold-SC700": "Gbsc",
    "Optima-Regular": "O", "Optima-Italic": "Oi", "Optima-Bold": "Ob", "Optima-BoldItalic": "Obi",
    "ScalaSansOffc": "S", "ScalaSansOffc-Bold": "Sb",
}


def lines_of(spans):
    spans = sorted(spans, key=lambda s: (round(s["oy"]), s["x0"]))
    out = []
    for s in spans:
        if out and abs(out[-1][0]["oy"] - s["oy"]) < 2.0:
            out[-1].append(s)
        else:
            out.append([s])
    return out


def main():
    pages = json.load(open(sys.argv[1]))
    for arg in sys.argv[2:]:
        p = pages[int(arg) - 1]
        print(f"===== page {p['page']} =====")
        for col, (lo, hi) in enumerate(((0, 301.5), (301.5, 9999))):
            print(f"--- column {col + 1} ---")
            spans = [s for s in p["spans"] if lo <= s["x0"] < hi and s["y0"] < 730]
            for ln in lines_of(spans):
                ln.sort(key=lambda s: s["x0"])
                parts = []
                for s in ln:
                    tag = f"{ABBR.get(s['f'], s['f'])}{s['s']:g}"
                    if s["c"] not in (0x231F20,):
                        tag += f"#{s['c']:06x}"
                    parts.append(f"[{tag}@{s['x0']:.0f}]{s['t']!r}")
                print(f"y{ln[0]['oy']:6.1f} " + " ".join(parts))


if __name__ == "__main__":
    main()

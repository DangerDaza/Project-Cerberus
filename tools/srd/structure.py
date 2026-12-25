"""Step 2: turn the raw spans into blocks in reading order.

Usage: python3 -I structure.py <raw.json> <blocks.json> [<diagnostics.txt>]

The PDF is set in two columns with a fixed set of type styles, so every piece
of text can be told apart by its font, size and colour:

  GillSans-SemiBold 26/18/14/12, red   headings, four levels
  Cambria 10                           running text
  GillSans 9.5 on shaded cells         tables (each shaded cell is its own box)
  GillSans 9 in a grey box             sidebars
  Optima, and GillSans in dark red     monster stat blocks

Blocks written out: heading, p, list, props, table, sidebar, statblock.
Inline text is Markdown: **bold**, *italic*.
"""
import collections
import json
import re
import sys

RED = 0x8C2220
SB_RED = 0x540000
FOOT_GRAY = 0x808285
SHADES = {(0.903, 0.907, 0.91), (0.937, 0.94, 0.942), (0.914, 0.923, 0.932)}
GUTTER = 301.5
SKIP_PAGES = {2, 3, 4}  # contents and the index of stat blocks: navigation only
TERMINAL = tuple(".!?:”)…")

diag = collections.defaultdict(list)


def note(kind, msg):
    diag[kind].append(msg)


# ---------------------------------------------------------------- spans


def clean(t):
    return t.replace("\x07", "").replace("\xad", "").replace("\u200b", "").replace("\xa0", " ")


def kind_of(s):
    f, sz, c = s["f"], s["s"], s["c"]
    if sz == 11.0 and c == FOOT_GRAY:
        return "footer"
    if f.startswith("GillSans-SemiBold") and c == RED:
        if f.endswith("SC700"):
            return "h4"  # one spell name is set in small capitals
        if sz == 26.0:
            return "h1"
        if sz == 18.0:
            return "h2"
        if sz == 14.0:
            return "h3"
        if sz == 12.0:
            return "h4"
        if abs(sz - 14.77) < 0.02:
            return "sbname"
    if f == "GillSans-BoldItalic" and c == RED:
        return "sbname"
    if f == "GillSans" and sz == 12.0 and c == RED:
        return "sbsec"
    if f.startswith("Optima"):
        return "sb"
    if c == SB_RED:
        return "sbabil"
    if f == "GillSans" and sz == 6.0:
        return "sbhdr"
    if f == "GillSans-Bold-SC700":
        return "sidetitle"
    if f.startswith("ScalaSans"):
        return "side"
    if f.startswith("GillSans"):
        if sz == 9.0:
            return "side"
        if sz == 10.5:
            return "ttitle"
        if sz == 9.25:
            return "thead"
        if sz == 9.5:
            return "tcell"
        if sz == 8.0 or sz < 6:
            return "tnote"
        if sz == 10.0:
            return "gill10"
    if f.startswith("Cambria"):
        if sz == 10.0:
            return "body"
        if sz == 9.5:
            return "cprops"
        if sz == 9.0:
            return "toc"
    return "other"


def is_bold(s):
    return "Bold" in s["f"]  # SemiBold too


def is_italic(s):
    return "Italic" in s["f"]


# ---------------------------------------------------------------- words broken at a line end

WORD = re.compile(r"[A-Za-z]+(?:[-’][A-Za-z]+)*")
vocab = collections.Counter()


def learn_words(pages):
    for p in pages:
        if p["page"] in SKIP_PAGES:
            continue
        for s in p["spans"]:
            t = clean(s["t"])
            words = WORD.findall(t)
            if t.rstrip().endswith("-") and words:
                words = words[:-1]
            for w in words:
                vocab[w.lower()] += 1
                if "-" in w:
                    for part in w.split("-"):
                        vocab[part.lower()] += 0  # known as a part, not counted as a word


SPELL_PROP = re.compile(r"^(Casting Time|Range|Components?|Duration): \S")
HYPHEN_KEEP = {("long", "dead"), ("nine", "course"), ("real", "world")}
HYPHEN_DROP = {("foul-smell", "ing")}


def join_text(a, b):
    """Join the text of one line to the next. Returns (a, b) adjusted."""
    if not a:
        return a, b.lstrip()
    a_r = a.rstrip()
    b_l = b.lstrip()
    if not b_l:
        return a, b
    # "long- or short-range" keeps its space; any other hyphen at a line's end joins two halves,
    # also where the line was set with a stray space after it ("shape- " + "shifting")
    hangs = a != a_r and re.match(r"(or|and|to)\b", b_l)
    if a_r.endswith("-") and len(a_r) >= 2 and a_r[-2].isalnum() and not hangs:
        m = re.search(r"([A-Za-z]+)-$", a_r)
        n = re.match(r"[A-Za-z]+", b_l)
        if m and n:
            x, y = m.group(1), n.group(0)
            # the whole hyphenated word so far, e.g. "10-foot-" + "square"
            whole_m = re.search(r"([A-Za-z]+(?:[-’][A-Za-z]+)*)-$", a_r)
            whole = whole_m.group(1) if whole_m else x
            joined = (x + y).lower()
            hyph = (whole + "-" + y).lower()
            hyph_short = (x + "-" + y).lower()
            if y[0].isupper():
                return a_r, b_l  # "Two-" + "Handed"
            # Read against the page: the four line-break hyphens the word list
            # cannot decide and the rule below would get wrong.
            if (whole.lower(), y.lower()) in HYPHEN_KEEP:
                return a_r, b_l
            if (whole.lower(), y.lower()) in HYPHEN_DROP:
                return a_r[:-1], b_l
            n_join = vocab.get(joined, 0)
            n_hyph = max(vocab.get(hyph, 0), vocab.get(hyph_short, 0))
            if n_join >= n_hyph and n_join > 0:
                return a_r[:-1], b_l
            if n_hyph > 0:
                note("hyphen-kept-by-word-list", f"{whole}-|{y}")
                return a_r, b_l
            # Neither form is seen elsewhere. A hyphen inside a word that already
            # has one ("shin-" + "and") stays; otherwise it is a line-break hyphen.
            if whole != x:
                note("hyphen-kept-unknown", f"{whole}-|{y}")
                return a_r, b_l
            note("hyphen-dropped-unknown", f"{x}|{y}")
            return a_r[:-1], b_l
        return a_r, b_l  # "5-" + "foot", "1d4-" ...
    if a_r.endswith(("—", "–", "/")) and a == a_r:
        return a_r, b_l
    return a_r + " ", b_l


# ---------------------------------------------------------------- inline text


def runs_of_line(spans, plain_kinds=()):
    """[(text, bold, italic)] for one line, tabs turned into spaces."""
    out = []
    for s in spans:
        s["seen"] = True
        t = clean(s["t"]).replace("\t", " ")
        if not t:
            continue
        b, i = is_bold(s), is_italic(s)
        if s.get("k") in plain_kinds:
            b = False
        out.append((t, b, i))
    return out


def join_runs(lines):
    """Join the run lists of consecutive lines into one run list."""
    acc = []
    for runs in lines:
        runs = [r for r in runs]
        if not runs:
            continue
        if acc:
            a_text = acc[-1][0]
            b_text = runs[0][0]
            # look past trailing whitespace-only runs of acc
            new_a, new_b = join_text("".join(r[0] for r in acc), "".join(r[0] for r in runs))
            # apply the change to the edges only
            old_a = "".join(r[0] for r in acc)
            old_b = "".join(r[0] for r in runs)
            cut_a = len(old_a) - len(new_a)  # >0: trim from a's end; <0: a space was added
            if cut_a > 0:
                acc = trim_end(acc, cut_a)
            elif cut_a < 0:
                acc.append((" " * (-cut_a), acc[-1][1], acc[-1][2]))
            cut_b = len(old_b) - len(new_b)
            if cut_b > 0:
                runs = trim_start(runs, cut_b)
        acc.extend(runs)
    return acc


def trim_end(runs, n):
    runs = list(runs)
    while n > 0 and runs:
        t, b, i = runs[-1]
        if len(t) <= n:
            n -= len(t)
            runs.pop()
        else:
            runs[-1] = (t[:-n], b, i)
            n = 0
    return runs


def trim_start(runs, n):
    runs = list(runs)
    while n > 0 and runs:
        t, b, i = runs[0]
        if len(t) <= n:
            n -= len(t)
            runs.pop(0)
        else:
            runs[0] = (t[n:], b, i)
            n = 0
    return runs


def esc(t):
    return t.replace("\\", "\\\\").replace("*", "\\*").replace("_", "\\_")


def md(runs):
    """Run list to Markdown, with whitespace kept outside the markers."""
    # merge neighbours of the same style
    merged = []
    for t, b, i in runs:
        if not t:
            continue
        if merged and merged[-1][1] == b and merged[-1][2] == i:
            merged[-1] = (merged[-1][0] + t, b, i)
        else:
            merged.append((t, b, i))
    # a whitespace-only run takes the style of what is around it
    for idx, (t, b, i) in enumerate(merged):
        if not t.strip():
            merged[idx] = (t, False, False)
    out = []
    for t, b, i in merged:
        if not (b or i):
            out.append(esc(t))
            continue
        lead = t[: len(t) - len(t.lstrip())]
        trail = t[len(t.rstrip()) :]
        core = t.strip()
        if not core:
            out.append(t)
            continue
        mark = "***" if (b and i) else ("**" if b else "*")
        out.append(f"{lead}{mark}{esc(core)}{mark}{trail}")
    text = "".join(out)
    text = re.sub(r"\*\*\*\*\*\*|\*\*\*\*", "", text)  # "**a****b**" -> "**ab**"
    text = re.sub(r"[ ]{2,}", " ", text).strip()
    return text


def plain(runs):
    return re.sub(r"\s+", " ", "".join(r[0] for r in runs)).strip()


# ---------------------------------------------------------------- lines


def group_lines(spans, tol=3.6):
    spans = sorted(spans, key=lambda s: (s["oy"], s["x0"]))
    lines = []
    for s in spans:
        if lines and abs(lines[-1][0]["oy"] - s["oy"]) <= tol:
            lines[-1].append(s)
        else:
            lines.append([s])
    out = []
    for ln in lines:
        ln.sort(key=lambda s: s["x0"])
        out.append(make_line(ln))
    return out


def make_line(spans):
    inked = [s for s in spans if clean(s["t"]).strip()]
    ref = inked[0] if inked else spans[0]
    # the kind of a line is the kind that holds most of its letters
    tally = collections.Counter()
    for s in inked:
        tally[s["k"]] += len(s["t"].strip())
    kind = tally.most_common(1)[0][0] if tally else ref["k"]
    if ref["k"] in ("h1", "h2", "h3", "h4", "sbname", "sbsec", "sidetitle", "ttitle"):
        kind = ref["k"]
    return {
        "spans": spans,
        "oy": max(s["oy"] for s in inked) if inked else spans[0]["oy"],
        "y0": min(s["y0"] for s in spans),
        "y1": max(s["y1"] for s in spans),
        "x0": ref["x0"],
        "x1": max(s["x1"] for s in spans),
        "kind": kind,
        "blank": not inked,
    }


def inside(s, box, pad=1.5):
    cx = (s["x0"] + s["x1"]) / 2
    cy = (s["y0"] + s["y1"]) / 2
    return box[0] - pad <= cx <= box[2] + pad and box[1] - pad <= cy <= box[3] + pad


# ---------------------------------------------------------------- tables


def find_tables(page, spans, sidebars):
    """Tables are found from their shaded cells: one box per cell, row by row."""
    cells = []
    for r in page["rects"]:
        if r["k"] != "re" or not r["fill"] or tuple(r["fill"]) not in SHADES:
            continue
        if r["y1"] - r["y0"] < 8 or r["x1"] - r["x0"] < 6:
            continue
        if any(abs(r["x0"] - sb["box"][0]) < 1 and abs(r["y0"] - sb["box"][1]) < 1 and abs(r["y1"] - sb["box"][3]) < 1 for sb in sidebars):
            continue
        box = (r["x0"], r["y0"], r["x1"], r["y1"])
        if any(s["k"] in ("sbabil", "sbhdr", "sb", "sbname") and inside(s, box, 0.5) for s in spans):
            continue  # the ability table inside a stat block
        cells.append(r)
    bands = {}
    for r in cells:
        bands.setdefault((round(r["y0"], 1), round(r["y1"], 1)), []).append(r)
    band_list = []
    for (y0, y1), rs in sorted(bands.items()):
        rs.sort(key=lambda r: r["x0"])
        # one page can hold two tables side by side: split a band where its cells stop touching
        group = [rs[0]]
        for r in rs[1:]:
            if r["x0"] - group[-1]["x1"] > 3:
                band_list.append(band_from(group, y0, y1))
                group = [r]
            else:
                group.append(r)
        band_list.append(band_from(group, y0, y1))
    band_list.sort(key=lambda b: (b["x0"], b["y0"]))

    free = [s for s in spans if not s.get("in_sidebar")]

    def lines_in(x0, x1, y0, y1):
        got = [s for s in free if x0 - 3 <= s["x0"] <= x1 + 3 and y0 <= s["oy"] <= y1]
        return group_lines(got)

    tables = []
    used = set()
    for bi, b in enumerate(band_list):
        if bi in used:
            continue
        t = {"x0": b["x0"], "x1": b["x1"], "bands": [b]}
        used.add(bi)
        # a grid of terms set in the text sans (the abbreviations box) has rows of that face
        gill = any(s["k"] == "gill10" and inside(s, (b["x0"], b["y0"], b["x1"], b["y1"]), 0.5) for s in free)
        t["row_kinds"] = ("tcell", "thead", "gill10") if gill else ("tcell", "thead")
        while True:
            last = t["bands"][-1]
            nxt = None
            for bj, c in enumerate(band_list):
                if bj in used:
                    continue
                if abs(c["x0"] - t["x0"]) < 2 and abs(c["x1"] - t["x1"]) < 2 and c["y0"] >= last["y1"] - 0.5:
                    if nxt is None or c["y0"] < band_list[nxt]["y0"]:
                        nxt = bj
            if nxt is None:
                break
            c = band_list[nxt]
            gap = c["y0"] - last["y1"]
            between = [ln for ln in lines_in(t["x0"], t["x1"], last["y1"], c["y0"]) if not ln["blank"]]
            if any(ln["kind"] not in t["row_kinds"] + ("tnote",) for ln in between):
                break
            if gap > 4 and not between:
                break
            # the lines of the unshaded row between two bands follow each other closely
            oys = sorted(ln["oy"] for ln in between)
            if any(b2 - a2 > 16.5 for a2, b2 in zip(oys, oys[1:])):
                break
            if oys and (oys[0] - last["y1"] > 16.5 or c["y0"] - oys[-1] > 12):
                break
            t["bands"].append(c)
            used.add(nxt)
        tables.append(t)

    for t in tables:
        first, last = t["bands"][0], t["bands"][-1]
        # upward: an unshaded first row, the header lines, the title
        above = [ln for ln in lines_in(t["x0"], t["x1"], first["y0"] - 400, first["y0"] + 0.5) if not ln["blank"]]
        above.sort(key=lambda ln: -ln["oy"])
        top = first["y0"]
        prev_oy = first["y0"] + 10.5
        head_lines, title_lines = [], []
        for ln in above:
            if ln["kind"] in t["row_kinds"] and prev_oy - ln["oy"] <= 16.5 and not title_lines:
                head_lines.append(ln)
                prev_oy = ln["oy"]
                top = min(top, ln["y0"])
            elif ln["kind"] == "ttitle" and prev_oy - ln["oy"] <= 19 and len(title_lines) < 2:
                title_lines.append(ln)
                prev_oy = ln["oy"]
                top = min(top, ln["y0"])
            else:
                break
        # downward: an unshaded last row, then footnotes
        below = [ln for ln in lines_in(t["x0"], t["x1"], last["y1"] - 0.5, last["y1"] + 500) if not ln["blank"]]
        below.sort(key=lambda ln: ln["oy"])
        bottom = last["y1"]
        in_last = [ln for ln in lines_in(t["x0"], t["x1"], last["y0"], last["y1"]) if not ln["blank"]]
        prev_oy = max([ln["oy"] for ln in in_last], default=last["y1"] - 4)
        tail_lines, note_lines = [], []
        for ln in below:
            if ln["kind"] in t["row_kinds"] and ln["oy"] - prev_oy <= 16.5 and not note_lines:
                tail_lines.append(ln)
            elif ln["kind"] == "tnote" and ln["oy"] - prev_oy <= 22:
                note_lines.append(ln)
            else:
                break
            prev_oy = ln["oy"]
            bottom = max(bottom, ln["y1"])
        t["top"], t["bottom"] = top, bottom
        t["box"] = (t["x0"] - 3, top - 1, t["x1"] + 3, bottom + 1)
        t["title_lines"] = sorted(title_lines, key=lambda ln: ln["oy"])
        t["head_oy"] = [ln["oy"] for ln in head_lines]
        t["note_oy"] = [ln["oy"] for ln in note_lines]
        t["wide"] = t["x0"] < 290 and t["x1"] > 320
    return tables


def band_from(rs, y0, y1):
    edges = [rs[0]["x0"]] + [r["x1"] for r in rs]
    return {"y0": y0, "y1": y1, "x0": rs[0]["x0"], "x1": rs[-1]["x1"], "edges": edges}


def build_table(t, spans, page_no):
    mine = [s for s in spans if not s.get("in_sidebar") and t["box"][0] <= s["x0"] <= t["box"][2] and t["box"][1] <= s["oy"] <= t["box"][3] + 1]
    for s in mine:
        s["taken"] = True
    # column edges: the row with the most cells
    edges = max((b["edges"] for b in t["bands"]), key=len)
    ncol = len(edges) - 1

    def col_of(s):
        w = s["x1"] - s["x0"]
        x = (s["x0"] + s["x1"]) / 2 if w < 40 else s["x0"] + 3
        for i in range(ncol):
            if x < edges[i + 1] - 0.5:
                return i
        return ncol - 1

    title = " ".join(plain(runs_of_line(ln["spans"])) for ln in t["title_lines"]).strip()
    title_oys = {ln["oy"] for ln in t["title_lines"]}
    lines = [ln for ln in group_lines(mine) if not ln["blank"]]
    head, body, notes = [], [], []
    for ln in lines:
        if any(abs(ln["oy"] - y) < 1 for y in title_oys):
            continue
        if any(abs(ln["oy"] - y) < 1 for y in t["note_oy"]):
            notes.append(ln)
        elif ln["kind"] == "tnote" and ln["oy"] > t["bands"][-1]["y1"]:
            notes.append(ln)
        elif any(abs(ln["oy"] - y) < 1 for y in t["head_oy"]):
            head.append(ln)
        else:
            body.append(ln)
    # header lines are those above the first band set wholly in the heading weight
    real_head = []
    for ln in head:
        inked = [s for s in ln["spans"] if clean(s["t"]).strip()]
        if all(is_bold(s) for s in inked):
            real_head.append(ln)
        else:
            body.append(ln)
    if real_head and any(ln["oy"] < max(h["oy"] for h in real_head) for ln in body):
        # a data row above a header line: not a header after all
        low = min(ln["oy"] for ln in body)
        body.extend(h for h in real_head if h["oy"] > low)
        real_head = [h for h in real_head if h["oy"] < low]
    body.sort(key=lambda ln: ln["oy"])
    real_head.sort(key=lambda ln: ln["oy"])

    # header cells; a label that stretches over several columns is kept apart
    columns = [[] for _ in range(ncol)]
    spanning = []
    for ln in real_head:
        for s in ln["spans"]:
            if not clean(s["t"]).strip():
                continue
            a = None
            for i in range(ncol):
                if s["x0"] + 1 < edges[i + 1]:
                    a = i
                    break
            a = ncol - 1 if a is None else a
            b = a
            for i in range(ncol):
                if s["x1"] - 1 > edges[i]:
                    b = i
            width = s["x1"] - s["x0"]
            if b > a and width > (edges[a + 1] - edges[a]) + 6 and (edges[a + 1] - s["x0"]) > 4 and (s["x1"] - edges[b]) > 4:
                spanning.append({"text": plain(runs_of_line([s])), "from": a, "to": b})
            else:
                columns[col_of(s)].append((ln["oy"], s))
    header = []
    for cells in columns:
        by_line = collections.defaultdict(list)
        for oy, s in cells:
            by_line[round(oy)].append(s)
        parts = [runs_of_line(sorted(v, key=lambda s: s["x0"]), plain_kinds=("thead", "tcell")) for _, v in sorted(by_line.items())]
        header.append(md([(tx, False, i) for tx, _, i in join_runs(parts)]))

    # rows: every shaded band is one row, and so is each run of lines between two bands
    def band_index(oy):
        for i, b in enumerate(t["bands"]):
            if b["y0"] - 0.5 <= oy - 3.5 <= b["y1"] + 0.5 or b["y0"] <= oy <= b["y1"]:
                return i
        return None

    rows = []
    cur, cur_key, prev_oy = None, None, None
    for ln in body:
        bi = band_index(ln["oy"])
        if bi is not None:
            key = ("band", bi)
        else:
            after = sum(1 for b in t["bands"] if b["y1"] < ln["oy"])
            key = ("gap", after)
        new_row = cur is None or key != cur_key or (key[0] == "gap" and ln["oy"] - prev_oy > 13.9)
        if new_row:
            cur = []
            rows.append(cur)
            cur_key = key
        cur.append(ln)
        prev_oy = ln["oy"]
    out_rows = []
    for row in rows:
        cells = [[] for _ in range(ncol)]
        for ln in row:
            per_col = collections.defaultdict(list)
            for s in ln["spans"]:
                if clean(s["t"]).strip() or per_col:
                    per_col[col_of(s)].append(s)
            for c, ss in per_col.items():
                cells[c].append(runs_of_line(ss))
        out_rows.append([md(join_runs(parts)) for parts in cells])
    note_text = []
    if notes:
        notes.sort(key=lambda ln: ln["oy"])
        cur_note = []
        for ln in notes:
            text = plain(runs_of_line(ln["spans"]))
            starts = bool(re.match(r"^[*†‡]", text))
            if starts and cur_note:
                note_text.append(md(join_runs(cur_note)))
                cur_note = []
            cur_note.append(runs_of_line(ln["spans"]))
        if cur_note:
            note_text.append(md(join_runs(cur_note)))
    # a band can be shaded past its last column: an empty column at the end is not a column
    while header and len(header) > 1 and not header[-1] and all(not r[-1] for r in out_rows):
        header.pop()
        for r in out_rows:
            r.pop()
    blk = {"type": "table", "title": title, "columns": header, "rows": out_rows, "page": page_no}
    if spanning:
        blk["spanning"] = spanning
    if note_text:
        blk["notes"] = note_text
    if not any(header):
        blk["columns"] = []
    widths = {len(r) for r in out_rows}
    if not out_rows:
        note("table-empty", f"p{page_no} {title!r}")
    return blk


# ---------------------------------------------------------------- sidebars


def find_sidebars(page, spans):
    out = []
    for r in page["rects"]:
        if r["k"] != "re" or not r["fill"] or tuple(r["fill"]) not in SHADES:
            continue
        if r["y1"] - r["y0"] < 28 or r["x1"] - r["x0"] < 100:
            continue
        box = (r["x0"], r["y0"], r["x1"], r["y1"])
        inner = [s for s in spans if inside(s, box)]
        if not any(s["k"] in ("sidetitle", "side") for s in inner):
            continue
        if any(o["box"] == box for o in out):
            continue
        out.append({"box": box})
    for sb in out:
        for s in spans:
            if inside(s, sb["box"]):
                s["in_sidebar"] = True
    return out


# ---------------------------------------------------------------- the flow: lines to blocks


class Flow:
    """Builds blocks from items in reading order. Floats that fall in the middle
    of a paragraph are held back until the paragraph is finished."""

    def __init__(self, left_of, body_kinds=("body",)):
        self.blocks = []
        self.left_of = left_of
        self.body_kinds = body_kinds
        self.para = None
        self.held = []
        self.props = None
        self.stat = None
        self.simple = None

    # -- helpers
    def emit(self, blk):
        last = self.blocks[-1] if self.blocks else None
        if blk["type"] == "table" and last and last["type"] == "table" and not blk["title"] and blk["columns"] == last["columns"] and (blk["columns"] or (not last["title"] and last["page"] == blk["page"])):
            # the same table carried on in the next column or on the next page
            last["rows"].extend(blk["rows"])
            last.setdefault("_repeated", []).extend(blk["columns"] + [sp["text"] for sp in blk.get("spanning", [])])
            if blk.get("notes"):
                last.setdefault("notes", []).extend(blk["notes"])
            return
        self.blocks.append(blk)

    def end_para(self):
        p = self.para
        if p is not None:
            text = md(join_runs(p["lines"]))
            if p["type"] == "p":
                if text:
                    self.emit({"type": "p", "text": text, "page": p["page"]})
            else:
                last = self.blocks[-1] if self.blocks else None
                ordered = p["type"] == "oli"
                joins = last and last["type"] == "list" and last["ordered"] == ordered and last.get("open")
                if joins and ordered and p.get("num") != last["start"] + len(last["items"]):
                    joins = False
                if joins:
                    last["items"].append(text)
                else:
                    blk = {"type": "list", "ordered": ordered, "items": [text], "page": p["page"], "open": True}
                    if ordered:
                        blk["start"] = p.get("num", 1)
                    self.emit(blk)
            self.para = None
        for blk in self.held:
            self.emit(blk)
        self.held = []

    def end_all(self):
        self.end_para()
        self.end_props()
        self.end_stat()
        self.end_simple()

    def close_list(self):
        if self.blocks and self.blocks[-1]["type"] == "list":
            self.blocks[-1].pop("open", None)

    def end_props(self):
        if self.props is not None:
            items = [{"label": lab, "value": md(join_runs(val))} for lab, val in self.props["items"]]
            self.emit({"type": "props", "items": items, "page": self.props["page"]})
            self.props = None

    def end_simple(self):
        if self.simple is not None:
            cells = sorted(self.simple["cells"], key=lambda c: (round(c[0] / 20), c[1]))
            self.emit({"type": "list", "ordered": False, "items": [c[2] for c in cells], "page": self.simple["page"]})
            self.simple = None

    def end_stat(self):
        if self.stat is not None:
            self.emit(build_statblock(self.stat))
            self.stat = None
            for blk in self.held:
                self.emit(blk)
            self.held = []

    # -- items
    def float(self, blk):
        if self.para is not None or self.stat is not None:
            self.held.append(blk)
            if self.para is not None:
                self.para["floated"] = True
        else:
            self.end_props()
            self.end_simple()
            self.close_list()
            self.emit(blk)

    def line(self, ln, page, col):
        k = ln["kind"]
        if ln["blank"]:
            return
        if k in ("sbname", "sb", "sbsec", "sbhdr", "sbabil"):
            if self.stat is None or k == "sbname" and not self.stat_name_continues(ln, page, col):
                self.end_para()
                self.end_props()
                self.end_simple()
                self.end_stat()
                self.close_list()
                if k != "sbname":
                    note("stat-without-name", f"p{page} {plain(runs_of_line(ln['spans']))[:60]!r}")
                self.stat = {"lines": [], "page": page}
            self.stat["lines"].append((ln, page, col))
            return
        if self.stat is not None:
            self.end_stat()
        if k in ("h1", "h2", "h3", "h4"):
            self.end_para()
            self.end_props()
            self.end_simple()
            self.close_list()
            text = plain(runs_of_line(ln["spans"]))
            last = self.blocks[-1] if self.blocks else None
            level = int(k[1])
            if last and last["type"] == "heading" and last["level"] == level and last["page"] == page and last["_col"] == col and 0 < ln["oy"] - last["_oy"] < [0, 34, 24, 19, 16][level]:
                last["text"] = (last["text"] + " " + text).strip()
                last["_oy"] = ln["oy"]
            else:
                self.emit({"type": "heading", "level": level, "text": text, "page": page, "_col": col, "_oy": ln["oy"]})
            return
        if k in self.body_kinds and SPELL_PROP.match(plain(runs_of_line(ln["spans"])).strip()):
            # one spell (Chill Touch) has its four lines set in the text face
            self.end_para()
            self.prop_line(ln, page, col)
            return
        if k in self.body_kinds:
            self.end_props()
            self.end_simple()
            self.body_line(ln, page, col)
            return
        if k in ("tcell", "gill10", "cprops"):
            self.prop_line(ln, page, col)
            return
        if k == "tnote":
            # a footnote that stands by itself under running text
            self.end_para()
            self.end_props()
            self.emit({"type": "p", "text": md(runs_of_line(ln["spans"])), "page": page, "small": True})
            return
        note("unplaced-line", f"p{page} [{k}] {plain(runs_of_line(ln['spans']))[:70]!r}")
        self.end_para()
        self.emit({"type": "p", "text": md(runs_of_line(ln["spans"])), "page": page})

    def stat_name_continues(self, ln, page, col):
        # a stat block's name set on two lines
        if not self.stat["lines"]:
            return False
        last, lpage, lcol = self.stat["lines"][-1]
        return last["kind"] == "sbname" and lpage == page and lcol == col and ln["oy"] - last["oy"] < 20

    def body_line(self, ln, page, col):
        left = self.left_of(ln, col)
        spans = ln["spans"]
        raw = "".join(clean(s["t"]) for s in spans)
        has_tab_indent = raw.lstrip(" ").startswith("\t")
        bullet = raw.lstrip().startswith("•")
        num = re.match(r"^\s*(\d+):\t", raw)
        runs = runs_of_line(spans)
        # drop the leading tab, bullet or number
        if bullet:
            runs = strip_prefix(runs, re.compile(r"^\s*•\s*"))
        elif num:
            runs = strip_prefix(runs, re.compile(r"^\s*\d+:\s*"))
        else:
            runs = strip_prefix(runs, re.compile(r"^\s+"))
        text_x = ln["x0"]
        for s in spans:
            if clean(s["t"]).strip(" \t•"):
                text_x = s["x0"]
                break
        if bullet or num:
            self.end_para_keep_list()
            self.para = {"type": "oli" if num else "li", "lines": [runs], "page": page, "col": col, "oy": ln["oy"], "hang": True}
            if num:
                self.para["num"] = int(num.group(1))
            return
        if has_tab_indent:
            self.end_para()
            self.close_list()
            self.para = {"type": "p", "lines": [runs], "page": page, "col": col, "oy": ln["oy"], "hang": False}
            return
        p = self.para
        indented = text_x > left + 4
        first = next((s for s in spans if clean(s["t"]).strip()), spans[0])
        first_text = clean(first["t"]).strip()
        run_in = is_bold(first) and first_text.endswith((".", ":", ".”", "?", "!")) and first_text[:1].isupper()
        if p is None:
            self.close_list()
            self.para = {"type": "p", "lines": [runs], "page": page, "col": col, "oy": ln["oy"], "hang": False}
            return
        last_text = "".join(r[0] for r in p["lines"][-1]).rstrip()
        ended = last_text.endswith(TERMINAL)
        same_place = p["page"] == page and p["col"] == col
        gap = ln["oy"] - p["oy"] if same_place else None
        cont = None
        if indented:
            # a hanging line: it belongs to the list item or run-in paragraph above it
            cont = True
            if p["type"] == "p":
                p["hang"] = True
        elif p["type"] in ("li", "oli") or p.get("hang"):
            cont = False
        elif p.get("floated"):
            cont = not ended and not run_in
            if cont:
                note("joined-across-float", f"p{page}: …{last_text[-40:]!r} + {plain(runs)[:40]!r}")
        elif same_place:
            cont = gap <= 13.6 and not (run_in and ended)
        else:
            cont = not (run_in and ended)
            if ended and cont:
                pass
        if cont:
            p["lines"].append(runs)
            p["oy"], p["page"], p["col"] = ln["oy"], page, col
            p["floated"] = False
        else:
            self.end_para()
            self.close_list()
            self.para = {"type": "p", "lines": [runs], "page": page, "col": col, "oy": ln["oy"], "hang": False}

    def end_para_keep_list(self):
        """Finish the paragraph, but leave an open list open so the next item joins it."""
        p = self.para
        if p is not None and p["type"] == "p":
            self.end_para()
            self.close_list()
        else:
            self.end_para()

    def prop_line(self, ln, page, col):
        spans = [s for s in ln["spans"] if clean(s["t"]).strip()]
        first = spans[0]
        first_text = clean(first["t"]).strip()
        raw = "".join(clean(s["t"]) for s in ln["spans"])
        k = ln["kind"]
        if raw.lstrip().startswith("•"):
            # a bulleted list set in the sans face
            self.end_props()
            self.end_simple()
            self.end_para_keep_list()
            runs = strip_prefix(runs_of_line(ln["spans"]), re.compile(r"^\s*•\s*"))
            self.para = {"type": "li", "lines": [runs], "page": page, "col": col, "oy": ln["oy"], "hang": True}
            return
        if self.para is not None and self.para["type"] == "li" and ln["x0"] > self.left_of(ln, col) + 4 and not is_bold(first):
            self.para["lines"].append(runs_of_line(ln["spans"]))
            self.para["oy"] = ln["oy"]
            return
        if is_bold(first) and first_text.endswith(":"):
            self.end_para()
            self.end_simple()
            self.close_list()
            if self.props is None:
                self.props = {"items": [], "page": page}
            rest = runs_of_line([s for s in ln["spans"] if s is not first and s["x0"] >= first["x0"]])
            first["seen"] = True
            self.props["items"].append((first_text[:-1].strip(), [rest]))
            self.props["oy"] = ln["oy"]
            return
        if self.props is not None and not is_bold(first):
            self.props["items"][-1][1].append(runs_of_line(ln["spans"]))
            self.props["oy"] = ln["oy"]
            return
        if k == "gill10" and is_bold(first):
            # a formula: "Base AC = 10 + ..."
            self.end_para()
            self.end_props()
            self.end_simple()
            self.close_list()
            self.para = {"type": "p", "lines": [runs_of_line(ln["spans"])], "page": page, "col": col, "oy": ln["oy"], "hang": True, "formula": True}
            return
        if k == "gill10" and self.para is not None and self.para.get("formula"):
            self.para["lines"].append(runs_of_line(ln["spans"]))
            self.para["oy"] = ln["oy"]
            return
        if k == "gill10":
            # a short list of terms set in columns
            self.end_para()
            self.end_props()
            self.close_list()
            if self.simple is None:
                self.simple = {"cells": [], "page": page}
            for s in spans:
                self.simple["cells"].append((s["x0"], ln["oy"], md(runs_of_line([s]))))
            return
        note("unplaced-line", f"p{page} [{k}] {plain(runs_of_line(ln['spans']))[:70]!r}")
        self.end_para()
        self.end_props()
        self.emit({"type": "p", "text": md(runs_of_line(ln["spans"])), "page": page})


def strip_prefix(runs, pattern):
    text = "".join(r[0] for r in runs)
    m = pattern.match(text)
    if not m or m.end() == 0:
        return runs
    return trim_start(runs, m.end())


# ---------------------------------------------------------------- stat blocks

# One stat block prints a saving throw with its sign missing; the number is kept as printed.
ABIL = re.compile(r"(Str|Dex|Con|Int|Wis|Cha)(\d+)([+−-]\d+)([+−-]?\d+)", re.I)


def build_statblock(stat):
    lines = stat["lines"]
    name_parts, meta_parts = [], []
    fields = []  # [label, [run lists]]
    abil_text = []
    sections = []
    cur_sec = None
    cur_entry = None
    prev = None

    def close_entry():
        nonlocal cur_entry
        if cur_entry is not None and cur_sec is not None:
            paras = [md(join_runs(par)) for par in cur_entry["paras"] if par]
            text = "\n".join(t for t in paras if t)
            if cur_entry["name"] is None:
                if text:
                    cur_sec["intro"] = (cur_sec.get("intro", "") + ("\n" if cur_sec.get("intro") else "") + text)
            else:
                cur_sec["entries"].append({"name": cur_entry["name"], "text": text})
        cur_entry = None

    for ln, page, col in lines:
        k = ln["kind"]
        spans = [s for s in ln["spans"] if clean(s["t"]).strip()]
        if not spans:
            continue
        first = spans[0]
        if k == "sbname":
            name_parts.append(plain(runs_of_line(ln["spans"])))
            continue
        if k == "sbhdr":
            continue
        if k == "sbsec":
            close_entry()
            cur_sec = {"title": plain(runs_of_line(ln["spans"])), "entries": []}
            sections.append(cur_sec)
            continue
        if k == "sbabil":
            abil_text.append(plain(runs_of_line(ln["spans"])))
            continue
        # Optima text
        if cur_sec is None:
            if first["f"] == "Optima-Italic" and first["c"] != SB_RED and not fields and not is_bold(first):
                meta_parts.append(plain(runs_of_line(ln["spans"])))
                continue
            # field lines: "AC 13   Initiative +3 (13)"
            started = False
            for s in ln["spans"]:
                s["seen"] = True
                t = clean(s["t"])
                if not t.strip():
                    if fields and started:
                        fields[-1][1][-1].append((t.replace("\t", " "), False, is_italic(s)))
                    continue
                if s["f"] == "Optima-Bold":
                    fields.append([t.strip(), [[]]])
                    started = True
                else:
                    if not fields:
                        meta_parts.append(t.strip())
                        continue
                    if not started:
                        fields[-1][1].append([])  # a wrapped line of the field above
                        started = True
                    fields[-1][1][-1].append((t.replace("\t", " "), False, is_italic(s)))
            continue
        # inside a section
        starts_entry = first["f"] == "Optima-BoldItalic"
        starts_subline = first["f"] == "Optima-Bold"
        runs = runs_of_line(ln["spans"])
        raw = "".join(clean(s["t"]) for s in ln["spans"])
        if starts_entry:
            close_entry()
            name_spans = []
            rest = []
            seen_other = False
            for s in ln["spans"]:
                if s["f"] == "Optima-BoldItalic" and not seen_other:
                    name_spans.append(s)
                else:
                    if clean(s["t"]).strip():
                        seen_other = True
                    rest.append(s)
            cur_entry = {"name": plain(runs_of_line(name_spans)).rstrip(".").strip(), "paras": [[runs_of_line(rest)]], "open_name": not seen_other}
            # paras is a list of paragraphs; each paragraph is a list of run lists
            cur_entry["paras"] = [[runs_of_line(rest)]]
        else:
            if cur_entry is None:
                cur_entry = {"name": None, "paras": [[]], "open_name": False}
            if cur_entry.get("open_name") and first["f"] == "Optima-BoldItalic":
                pass
            if starts_subline or raw.startswith("\t"):
                cur_entry["paras"].append([strip_prefix(runs, re.compile(r"^\s+"))])
            else:
                cur_entry["paras"][-1].append(runs)
            cur_entry["open_name"] = False
    close_entry()

    name = " ".join(name_parts).strip()
    blk = {"type": "statblock", "name": name, "meta": " ".join(meta_parts).strip(), "page": stat["page"]}
    blk["fields"] = [{"label": lab, "value": md(join_runs([v for v in vals if v]))} for lab, vals in fields]
    abil = {}
    for m in ABIL.finditer(re.sub(r"\s+", "", "".join(abil_text))):
        abil[m.group(1).lower()] = {
            "score": int(m.group(2)),
            "mod": int(m.group(3).replace("−", "-").replace(" ", "")),
            "save": int(m.group(4).replace("−", "-").replace(" ", "")),
        }
    blk["abilities"] = abil
    if len(abil) != 6:
        note("stat-abilities", f"p{stat['page']} {name!r}: {len(abil)} abilities from {' | '.join(abil_text)!r}")
    blk["sections"] = sections
    blk["_abil_text"] = " ".join(abil_text)
    return blk


# ---------------------------------------------------------------- pages


def main_left(ln, col):
    return 63.0 if col == 0 else 313.5


def process(pages):
    flow = Flow(main_left)
    page_spans = []
    for p in pages:
        pno = p["page"]
        if pno in SKIP_PAGES:
            continue
        spans = []
        for s in p["spans"]:
            s = dict(s)
            s["k"] = kind_of(s)
            if s["k"] == "footer":
                continue
            if s["k"] == "other":
                note("unknown-font", f"p{pno} {s['f']} {s['s']} #{s['c']:06x} {s['t'][:30]!r}")
            spans.append(s)
        sidebars = find_sidebars(p, spans)
        tables = find_tables(p, spans, sidebars)
        table_blocks = []
        for t in tables:
            blk = build_table(t, spans, pno)
            table_blocks.append((t, blk))
        side_blocks = []
        for sb in sidebars:
            side_blocks.append((sb, build_sidebar(sb, spans, pno)))
        rest = [s for s in spans if not s.get("taken") and not s.get("in_sidebar")]

        single = pno == 1
        wides = sorted([(t, blk) for t, blk in table_blocks if t["wide"]], key=lambda x: x[0]["top"])
        cuts = [0.0] + [w[0]["top"] for w in wides] + [9999.0]
        for seg in range(len(cuts) - 1):
            lo = cuts[seg]
            hi = cuts[seg + 1]
            if seg > 0:
                flow.float(wides[seg - 1][1])
                lo = wides[seg - 1][0]["bottom"]
            for col in ((0,) if single else (0, 1)):
                items = []
                col_spans = [s for s in rest if lo - 2 <= s["oy"] < hi + 2 and (single or (s["x0"] < GUTTER) == (col == 0))]
                # a line just above a wide table belongs to the segment above it
                col_spans = [s for s in col_spans if not (seg > 0 and s["oy"] < lo - 0.5) and not (s["oy"] >= hi - 0.5 and hi < 9000)] if False else col_spans
                for ln in group_lines(col_spans):
                    items.append((ln["oy"], "line", ln))
                for t, blk in table_blocks:
                    if t["wide"]:
                        continue
                    if (t["x0"] < GUTTER) == (col == 0) and lo - 2 <= t["top"] < hi + 2:
                        items.append((t["top"] + 7, "float", blk))
                for sb, blk in side_blocks:
                    if (sb["box"][0] < GUTTER) == (col == 0) and lo - 2 <= sb["box"][1] < hi + 2:
                        items.append((sb["box"][1] + 7, "float", blk))
                items.sort(key=lambda it: it[0])
                for _, what, obj in items:
                    if what == "line":
                        flow.line(obj, pno, col)
                    else:
                        flow.float(obj)
        page_spans.append((pno, spans))
    flow.end_all()
    for pno, spans in page_spans:
        for sp in spans:
            if not sp.get("seen") and sp["k"] != "sbhdr" and clean(sp["t"]).strip():
                note("dropped-span", f"p{pno} [{sp['k']}] x{sp['x0']:.0f} y{sp['oy']:.0f} {clean(sp['t'])[:60]!r}")
    return flow.blocks


def build_sidebar(sb, spans, page_no):
    mine = [s for s in spans if s.get("in_sidebar") and inside(s, sb["box"])]
    left = sb["box"][0] + 9
    title_parts = []
    inner = Flow(lambda ln, col: left, body_kinds=("side", "body"))
    for ln in group_lines(mine):
        if ln["blank"]:
            continue
        if ln["kind"] == "sidetitle":
            title_parts.append(plain(runs_of_line(ln["spans"])))
            continue
        inner.line(ln, page_no, 0)
    inner.end_all()
    for b in inner.blocks:
        b.pop("open", None)
    return {"type": "sidebar", "title": " ".join(title_parts).strip(), "blocks": inner.blocks, "page": page_no}


def strip_private(blocks):
    for b in blocks:
        for key in [k for k in b if k.startswith("_")]:
            if key not in ("_abil_text", "_repeated"):
                del b[key]
        b.pop("open", None)
        if b["type"] == "sidebar":
            strip_private(b["blocks"])


def main():
    raw_path, out_path = sys.argv[1], sys.argv[2]
    pages = json.load(open(raw_path, encoding="utf-8"))
    learn_words(pages)
    blocks = process(pages)
    strip_private(blocks)
    json.dump(blocks, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    tally = collections.Counter(b["type"] for b in blocks)
    print(dict(tally))
    if len(sys.argv) > 3:
        with open(sys.argv[3], "w", encoding="utf-8") as f:
            for k in sorted(diag):
                f.write(f"== {k}: {len(diag[k])}\n")
                for m in diag[k]:
                    f.write(f"   {m}\n")
    print({k: len(v) for k, v in sorted(diag.items())})


if __name__ == "__main__":
    main()

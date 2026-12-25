# From the SRD's PDF to the rule book's files

These scripts made `rulebooks/srd-5.2.1` out of the publisher's PDF. They are
only needed to make those files again, for instance after a mistake in the
conversion is found. The app never runs them.

They need Python 3.10 or newer and PyMuPDF (`pip install pymupdf`). The PDF is
not in this repository: download `SRD_CC_v5.2.1.pdf` from
https://www.dndbeyond.com/srd and check that its SHA-256 is the one in
`rulebooks/srd-5.2.1/manifest.json`.

```
mkdir work
python3 tools/srd/extract.py SRD_CC_v5.2.1.pdf work/raw.json
python3 tools/srd/structure.py work/raw.json work/blocks.json work/doubts.txt
python3 tools/srd/check.py work/raw.json work/blocks.json
python3 tools/srd/build.py work/blocks.json rulebooks/srd-5.2.1 <the PDF's SHA-256>
python3 tools/srd/index_check.py work/raw.json rulebooks/srd-5.2.1
npm test
```

| Script | What it does |
| --- | --- |
| `extract.py` | Pulls every piece of text out of the PDF with its typeface, size, colour and place, and every shaded box. Reads nothing into it |
| `structure.py` | Turns that into the book in reading order: headings, paragraphs, lists, tables, boxed asides, stat blocks. It tells them apart by typeface and by the shaded boxes, which is why it only fits this one PDF |
| `check.py` | Counts every letter and digit in the PDF and in the result, and fails on any difference |
| `build.py` | Cuts the book into sections and reads the typed records out of it. Fails if anything it expects to read cannot be read |
| `index_check.py` | Holds the result against the PDF's own contents page and index of stat blocks |
| `render.py` | Writes the book as one Markdown file, for reading it beside the PDF |
| `dump.py` | Prints one page line by line with its typefaces, for finding out why something was read wrongly |

`structure.py` writes down every place where it had to decide something the
page does not say outright (a word broken across two lines that appears
nowhere else in one piece, a sentence that carries on after a table). That
list was read through by hand; the few it got wrong are set right by name near
the top of the script.

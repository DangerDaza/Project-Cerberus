#!/usr/bin/env python3
"""Step 3: the ordered blocks of the book -> the data set the app reads.

    python3 -I build.py blocks.json out_dir [pdf_sha256]

Writes, under out_dir:
    manifest.json            what this is, what it was made from, and the counts
    sections/<chapter>.json  the whole book, chapter by chapter, as a list of sections
    entries/<kind>.json      the same text again as typed records (spells, creatures, ...)

Every section keeps its blocks exactly as the structurer made them, so the book can be
rebuilt from the sections alone. The typed records only add fields read out of that text.
"""
import collections
import json
import os
import re
import sys
import unicodedata

SIZES = ("Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan")
ABILITIES = ("str", "dex", "con", "int", "wis", "cha")
BESTIARY = ("Monsters A–Z", "Animals")
problems = []


def slug(text):
    text = unicodedata.normalize("NFKD", text.replace("’", "").replace("'", ""))
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "x"


def bare(text):
    """Inline marks off: **bold**, *italic*, and the backslash in front of a kept sign."""
    text = re.sub(r"(?<!\\)\*+", "", text)
    return re.sub(r"\\([\\*_])", r"\1", text).strip()


def tidy(block):
    """A block as it is saved: the structurer's own working notes left out."""
    out = {}
    for k, v in block.items():
        if k.startswith("_") or k == "open":
            continue
        if k == "start" and (v == 1 or not block.get("ordered")):
            continue
        if k == "blocks":
            v = [tidy(b) for b in v]
        out[k] = v
    return out


def text_of(blocks):
    """Plain words of a run of blocks, for search and for counting."""
    parts = []
    for b in blocks:
        t = b["type"]
        if t == "p":
            parts.append(bare(b["text"]))
        elif t == "list":
            parts.extend(bare(i) for i in b["items"])
        elif t == "props":
            parts.extend(f"{i['label']}: {bare(i['value'])}" if i.get("label") else bare(i["value"]) for i in b["items"])
        elif t == "table":
            if b.get("title"):
                parts.append(b["title"])
            parts.append(" | ".join(bare(c) for c in b["columns"]))
            parts.extend(" | ".join(bare(c) for c in r) for r in b["rows"])
            parts.extend(bare(n) for n in b.get("notes", []))
        elif t == "sidebar":
            parts.append(b.get("title", ""))
            parts.append(text_of(b["blocks"]))
        elif t == "statblock":
            parts.append(b["name"])
            parts.append(bare(b["meta"]))
            parts.extend(f"{f['label']} {bare(f['value'])}" for f in b["fields"])
            for s in b["sections"]:
                parts.append(s["title"])
                if s.get("intro"):
                    parts.append(bare(s["intro"]))
                parts.extend(f"{e['name']}. {bare(e['text'])}" if e.get("name") else bare(e["text"]) for e in s["entries"])
    return "\n".join(p for p in parts if p)


# ------------------------------------------------------------------ sections

def make_sections(blocks):
    sections = []
    stack = []  # open sections, outermost first
    taken = collections.Counter()
    for b in blocks:
        if b["type"] == "heading":
            while stack and stack[-1]["level"] >= b["level"]:
                stack.pop()
            parent = stack[-1] if stack else None
            base = (parent["id"] + "/" if parent else "") + slug(b["text"])
            taken[base] += 1
            sid = base if taken[base] == 1 else f"{base}-{taken[base]}"
            sec = {
                "id": sid,
                "title": b["text"],
                "level": b["level"],
                "page": b["page"],
                "parent": parent["id"] if parent else None,
                "chapter": stack[0]["title"] if stack else b["text"],
                "blocks": [],
            }
            sections.append(sec)
            stack.append(sec)
        else:
            if not stack:
                problems.append(f"block before any heading on page {b['page']}")
                continue
            stack[-1]["blocks"].append(tidy(b))
    return sections


def children_of(sections):
    kids = collections.defaultdict(list)
    for s in sections:
        kids[s["parent"]].append(s)
    return kids


def under(sections, kids, sec):
    """Every section below this one, in book order."""
    out = []
    for k in kids[sec["id"]]:
        out.append(k)
        out.extend(under(sections, kids, k))
    return out


def find(sections, title, level=None, chapter=None):
    got = [s for s in sections if s["title"] == title and (level is None or s["level"] == level) and (chapter is None or s["chapter"] == chapter)]
    if len(got) != 1:
        problems.append(f"expected one section called {title!r}, found {len(got)}")
    return got[0] if got else None


# ------------------------------------------------------------------ spells

def read_components(value):
    m = re.match(r"^([VSM](?:, [VSM])*)(?: \((.*)\))?$", value)
    if not m:
        problems.append(f"spell components not read: {value!r}")
        return {"text": value}
    letters = m.group(1).split(", ")
    out = {"verbal": "V" in letters, "somatic": "S" in letters, "material": "M" in letters, "text": value}
    if m.group(2):
        out["materials"] = m.group(2)
    return out


def make_spells(sections, kids):
    home = find(sections, "Spell Descriptions", 2, "Spells")
    out = []
    for s in kids[home["id"]]:
        blocks = s["blocks"]
        meta = bare(blocks[0]["text"]) if blocks and blocks[0]["type"] == "p" else ""
        m = re.match(r"^Level (\d) (\w+) \((.+)\)$", meta)
        c = re.match(r"^(\w+) Cantrip \((.+)\)$", meta)
        if m:
            level, school, classes = int(m.group(1)), m.group(2), m.group(3)
        elif c:
            level, school, classes = 0, c.group(1), c.group(2)
        else:
            problems.append(f"spell line not read: {s['title']}: {meta!r}")
            continue
        props = next((b for b in blocks[:3] if b["type"] == "props"), None)
        if not props:
            problems.append(f"spell without its four lines: {s['title']}")
            continue
        p = {i["label"].rstrip("s") if i["label"].startswith("Component") else i["label"]: bare(i["value"]) for i in props["items"]}
        missing = [k for k in ("Casting Time", "Range", "Component", "Duration") if k not in p]
        if missing:
            problems.append(f"spell {s['title']} lacks {missing}")
            continue
        higher = [bare(b["text"]) for b in blocks if b["type"] == "p" and re.match(r"^\*\*\*(Using a Higher-Level Spell Slot|Cantrip Upgrade)\.\*\*\*", b["text"])]
        entry = {
            "id": "spell:" + slug(s["title"]),
            "kind": "spell",
            "name": s["title"],
            "section": s["id"],
            "page": s["page"],
            "level": level,
            "school": school,
            "classes": [x.strip() for x in classes.split(",")],
            "castingTime": p["Casting Time"],
            "ritual": bool(re.search(r"\bRitual\b", p["Casting Time"])),
            "range": p["Range"],
            "components": read_components(p["Component"]),
            "duration": p["Duration"],
            "concentration": p["Duration"].startswith("Concentration"),
        }
        if higher:
            entry["scaling"] = higher[0]
        out.append(entry)
    return out


# ------------------------------------------------------------------ creatures

def number(text):
    return int(text.replace(",", "").replace("−", "-").replace("+", ""))


def read_cr(value):
    out = {"text": value}
    m = re.match(r"^(\d+(?:/\d+)?|None)", value)
    if m and m.group(1) != "None":
        cr = m.group(1)
        out["rating"] = cr
        out["value"] = (int(cr.split("/")[0]) / int(cr.split("/")[1])) if "/" in cr else int(cr)
    x = re.search(r"XP (\d[\d,]*\d|\d)(?:, or (\d[\d,]*\d) in lair)?", value)
    y = re.search(r"\(([\d,]+) XP", value)  # one stat block prints the number first
    if x:
        out["xp"] = number(x.group(1))
        if x.group(2):
            out["xpInLair"] = number(x.group(2))
    elif y:
        out["xp"] = number(y.group(1))
    elif m and m.group(1) != "None":
        problems.append(f"experience points not read: {value!r}")
    pb = re.search(r"PB \+(\d+)", value)
    if pb:
        out["proficiencyBonus"] = int(pb.group(1))
    return out


def read_meta(meta, name):
    meta = bare(meta)
    head, _, alignment = meta.rpartition(", ")
    words = head.split(" ")
    sizes = []
    i = 0
    while i < len(words):
        w = words[i]
        if w in SIZES:
            sizes.append(w)
            i += 1
        elif w == "or" and sizes and i + 1 < len(words) and (words[i + 1] in SIZES or words[i + 1] == "Smaller"):
            i += 1
        elif w == "Smaller" and sizes:
            sizes = list(SIZES[: SIZES.index(sizes[-1]) + 1])
            i += 1
        else:
            break
    kind = " ".join(words[i:])
    if not sizes or not kind or not alignment:
        problems.append(f"creature line not read: {name}: {meta!r}")
    return {"sizes": sizes, "type": kind, "alignment": alignment, "text": meta}


def make_creatures(sections):
    out = []
    taken = collections.Counter()
    for s in sections:
        for b in s["blocks"]:
            if b["type"] != "statblock":
                continue
            fields = {f["label"]: bare(f["value"]) for f in b["fields"]}
            meta = read_meta(b["meta"], b["name"])
            base = "creature:" + slug(b["name"])
            taken[base] += 1
            entry = {
                "id": base if taken[base] == 1 else f"{base}-{taken[base]}",
                "kind": "creature",
                "name": b["name"],
                "section": s["id"],
                "page": b["page"],
                "bestiary": s["chapter"] in BESTIARY,
                "group": s["title"],
                "sizes": meta["sizes"],
                "type": meta["type"],
                "alignment": meta["alignment"],
                "line": meta["text"],
                "abilities": b["abilities"],
                "challenge": read_cr(fields.get("CR", "")),
                "fields": fields,
                "parts": [sec["title"] for sec in b["sections"]],
            }
            ac = re.match(r"^(\d+)", fields.get("AC", ""))
            if ac:
                entry["armorClass"] = int(ac.group(1))
            hp = re.match(r"^(\d+)(?: \((.+)\))?$", fields.get("HP", ""))
            if hp:
                entry["hitPoints"] = {"average": int(hp.group(1))}
                if hp.group(2):
                    entry["hitPoints"]["dice"] = hp.group(2)
            ini = re.match(r"^([+−-]\d+) \((\d+)\)$", fields.get("Initiative", ""))
            if ini:
                entry["initiative"] = {"bonus": number(ini.group(1)), "score": int(ini.group(2))}
            elif "Initiative" in fields:
                problems.append(f"initiative not read: {b['name']}: {fields['Initiative']!r}")
            if set(b["abilities"]) != set(ABILITIES):
                problems.append(f"ability scores not read: {b['name']}")
            out.append(entry)
    return out


# ------------------------------------------------------------------ magic items

def split_outside_brackets(text):
    depth = 0
    for i, ch in enumerate(text):
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == "," and depth == 0:
            return text[:i].strip(), text[i + 1 :].strip()
    return text.strip(), ""


def make_items(sections, kids):
    home = find(sections, "Magic Items A–Z", 2, "Magic Items")
    out = []
    for s in kids[home["id"]]:
        blocks = s["blocks"]
        meta = bare(blocks[0]["text"]) if blocks and blocks[0]["type"] == "p" else ""
        attune = re.search(r" \(Requires Attunement([^)]*)\)$", meta)
        line = meta[: attune.start()] if attune else meta
        category, rarity = split_outside_brackets(line)
        if not category or not rarity:
            problems.append(f"magic item line not read: {s['title']}: {meta!r}")
            continue
        detail = re.match(r"^(.+?) \((.+)\)$", category)
        entry = {
            "id": "item:" + slug(s["title"]),
            "kind": "magic-item",
            "name": s["title"],
            "section": s["id"],
            "page": s["page"],
            "category": detail.group(1) if detail else category,
            "rarity": rarity,
            "attunement": bool(attune),
            "line": meta,
        }
        if detail:
            entry["categoryDetail"] = detail.group(2)
        if attune and attune.group(1).strip():
            entry["attunementBy"] = attune.group(1).strip()
        out.append(entry)
    return out


# ------------------------------------------------------------------ feats, species, backgrounds

def make_feats(sections, kids):
    home = find(sections, "Feat Descriptions", 2, "Feats")
    out = []
    for group in kids[home["id"]]:
        for s in kids[group["id"]]:
            meta = bare(s["blocks"][0]["text"]) if s["blocks"] and s["blocks"][0]["type"] == "p" else ""
            m = re.match(r"^(.+?) Feat(?: \(Prerequisite: (.+)\))?$", meta)
            if not m:
                problems.append(f"feat line not read: {s['title']}: {meta!r}")
                continue
            entry = {
                "id": "feat:" + slug(s["title"]),
                "kind": "feat",
                "name": s["title"],
                "section": s["id"],
                "page": s["page"],
                "category": m.group(1),
                "repeatable": any(b["type"] == "p" and b["text"].startswith("***Repeatable.***") for b in s["blocks"]),
            }
            if m.group(2):
                entry["prerequisite"] = m.group(2)
            out.append(entry)
    return out


def props_of(sec):
    props = next((b for b in sec["blocks"] if b["type"] == "props"), None)
    return {i["label"]: bare(i["value"]) for i in props["items"]} if props else {}


def traits_of(sec):
    names = []
    for b in sec["blocks"]:
        m = re.match(r"^\*\*\*(.+?)\.\*\*\*", b["text"]) if b["type"] == "p" else None
        if m:
            names.append(m.group(1))
    return names


def make_origins(sections, kids):
    species, backgrounds = [], []
    home = find(sections, "Species Descriptions", 3, "Character Origins")
    for s in kids[home["id"]]:
        p = props_of(s)
        if set(p) != {"Creature Type", "Size", "Speed"}:
            problems.append(f"species lines not read: {s['title']}: {sorted(p)}")
        species.append({"id": "species:" + slug(s["title"]), "kind": "species", "name": s["title"], "section": s["id"], "page": s["page"],
                        "creatureType": p.get("Creature Type"), "size": p.get("Size"), "speed": p.get("Speed"), "traits": traits_of(s)})
    home = find(sections, "Background Descriptions", 3, "Character Origins")
    for s in kids[home["id"]]:
        p = props_of(s)
        want = {"Ability Scores", "Feat", "Skill Proficiencies", "Tool Proficiency", "Equipment"}
        if set(p) != want:
            problems.append(f"background lines not read: {s['title']}: {sorted(p)}")
        backgrounds.append({"id": "background:" + slug(s["title"]), "kind": "background", "name": s["title"], "section": s["id"], "page": s["page"],
                            "abilityScores": [x.strip() for x in p.get("Ability Scores", "").split(",")], "feat": p.get("Feat"),
                            "skillProficiencies": p.get("Skill Proficiencies"), "toolProficiency": p.get("Tool Proficiency"), "equipment": p.get("Equipment")})
    return species, backgrounds


# ------------------------------------------------------------------ classes

def make_classes(sections, kids):
    chapter = find(sections, "Classes", 1)
    out = []
    for c in kids[chapter["id"]]:
        below = under(sections, kids, c)
        core = next((b for b in c["blocks"] if b["type"] == "table" and b.get("title", "").startswith("Core ")), None)
        if core is None:
            core = next((b for s in below for b in s["blocks"] if b["type"] == "table" and b.get("title", "").startswith("Core ")), None)
        if core is None:
            problems.append(f"class without its core traits table: {c['title']}")
        features, subclasses = [], []
        for s in below:
            sub = re.match(r"^" + re.escape(c["title"]) + r" Subclass: (.+)$", s["title"])
            if sub and s["level"] == 3:
                subclasses.append({"id": "subclass:" + slug(sub.group(1)), "name": sub.group(1), "section": s["id"], "page": s["page"], "features": []})
                continue
            m = re.match(r"^Level (\d+): (.+)$", s["title"])
            if not m:
                continue
            feature = {"level": int(m.group(1)), "name": m.group(2), "section": s["id"]}
            owner = next((x for x in subclasses if s["parent"] == x["section"]), None)
            (owner["features"] if owner else features).append(feature)
        table = next((b for s in [c] + below for b in s["blocks"] if b["type"] == "table" and b.get("title") == f"{c['title']} Features"), None)
        if table is None:
            problems.append(f"class without its features table: {c['title']}")
        if not features or not subclasses or any(not x["features"] for x in subclasses):
            problems.append(f"class features not read: {c['title']}")
        out.append({
            "id": "class:" + slug(c["title"]),
            "kind": "class",
            "name": c["title"],
            "section": c["id"],
            "page": c["page"],
            "coreTraits": {bare(r[0]): bare(r[1]) for r in core["rows"]} if core else {},
            "features": features,
            "subclasses": subclasses,
        })
    return out


# ------------------------------------------------------------------ glossary

def make_glossary(sections, kids):
    home = find(sections, "Rules Definitions", 2, "Rules Glossary")
    out = []
    for s in kids[home["id"]]:
        m = re.match(r"^(.*?)(?: \[(.+)\])?$", s["title"])
        entry = {"id": "rule:" + slug(m.group(1)), "kind": "rule", "name": m.group(1), "section": s["id"], "page": s["page"]}
        if m.group(2):
            entry["tag"] = m.group(2)
        see = next((bare(b["text"]) for b in s["blocks"] if b["type"] == "p" and b["text"].startswith("*See also*")), None)
        if see:
            entry["seeAlso"] = re.sub(r"^See also\s*", "", see).rstrip(".")
        out.append(entry)
    return out


# ------------------------------------------------------------------ weapons and armor

def rows_in_groups(table):
    group = None
    for r in table["rows"]:
        if r[0] and not any(r[1:]):
            group = bare(r[0])
            continue
        yield group, [bare(c) for c in r]


def make_gear(sections):
    weapons, armor = [], []
    tables = {b["title"]: (s, b) for s in sections if s["chapter"] == "Equipment" for b in s["blocks"] if b["type"] == "table" and b.get("title") in ("Weapons", "Armor")}
    if set(tables) != {"Weapons", "Armor"}:
        problems.append(f"weapons or armor table not found: {sorted(tables)}")
        return weapons, armor
    # A table set across both columns sits where the page has room for it, which can be
    # under a later heading. A weapon or an armor belongs to the part of the chapter named after it.
    home = {x["title"]: x for x in sections if x["chapter"] == "Equipment" and x["level"] == 2}
    if "Weapons" not in home or "Armor" not in home:
        problems.append("the Equipment chapter has no Weapons or no Armor part")
        return weapons, armor
    _, t = tables["Weapons"]
    s = home["Weapons"]
    if [bare(c) for c in t["columns"]] != ["Name", "Damage", "Properties", "Mastery", "Weight", "Cost"]:
        problems.append("weapons table has other columns than expected")
    for group, r in rows_in_groups(t):
        weapons.append({"id": "weapon:" + slug(r[0]), "kind": "weapon", "name": r[0], "section": s["id"], "page": t["page"], "category": group,
                        "damage": r[1], "properties": [] if r[2] == "—" else split_properties(r[2]), "mastery": r[3], "weight": r[4], "cost": r[5]})
    _, t = tables["Armor"]
    s = home["Armor"]
    if [bare(c) for c in t["columns"]] != ["Armor", "Armor Class (AC)", "Strength", "Stealth", "Weight", "Cost"]:
        problems.append("armor table has other columns than expected")
    for group, r in rows_in_groups(t):
        armor.append({"id": "armor:" + slug(r[0]), "kind": "armor", "name": r[0], "section": s["id"], "page": t["page"], "category": group,
                      "armorClass": r[1], "strength": None if r[2] == "—" else r[2], "stealthDisadvantage": r[3] == "Disadvantage", "weight": r[4], "cost": r[5]})
    return weapons, armor


def split_properties(text):
    out, depth, cur = [], 0, ""
    for ch in text:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip())
            cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out


# ------------------------------------------------------------------ main

def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    sha = sys.argv[3] if len(sys.argv) > 3 else None
    blocks = json.load(open(src, encoding="utf-8"))
    sections = make_sections(blocks)
    kids = children_of(sections)

    spells = make_spells(sections, kids)
    creatures = make_creatures(sections)
    items = make_items(sections, kids)
    feats = make_feats(sections, kids)
    species, backgrounds = make_origins(sections, kids)
    classes = make_classes(sections, kids)
    rules = make_glossary(sections, kids)
    weapons, armor = make_gear(sections)
    entries = {"spells": spells, "creatures": creatures, "magic-items": items, "feats": feats, "species": species,
               "backgrounds": backgrounds, "classes": classes, "rules": rules, "weapons": weapons, "armor": armor}

    seen = collections.Counter(e["id"] for group in entries.values() for e in group)
    for k, n in seen.items():
        if n > 1:
            problems.append(f"two entries share the id {k}")
    ids = collections.Counter(s["id"] for s in sections)
    for k, n in ids.items():
        if n > 1:
            problems.append(f"two sections share the id {k}")

    chapters = []
    for top in kids[None]:
        mine = [top] + under(sections, kids, top)
        name = f"{len(chapters) + 1:02d}-{slug(top['title'])}"
        save(os.path.join(out_dir, "sections", name + ".json"), mine)
        chapters.append({"file": f"sections/{name}.json", "title": top["title"], "page": top["page"], "sections": len(mine)})
    for kind, group in entries.items():
        save(os.path.join(out_dir, "entries", kind + ".json"), group)

    words = sum(len(text_of(s["blocks"]).split()) + len(s["title"].split()) for s in sections)
    kinds = collections.Counter(b["type"] for s in sections for b in s["blocks"])
    manifest = {
        "name": "System Reference Document 5.2.1",
        "short": "SRD 5.2.1",
        "publisher": "Wizards of the Coast LLC",
        "licence": "CC-BY-4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/legalcode",
        "sourceUrl": "https://www.dndbeyond.com/srd",
        "attribution": "This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.",
        "source": {"file": "SRD_CC_v5.2.1.pdf", "pages": 364, "sha256": sha},
        "chapters": chapters,
        "counts": {"sections": len(sections), "words": words, "blocks": dict(sorted(kinds.items())), **{k: len(v) for k, v in entries.items()}},
    }
    save(os.path.join(out_dir, "manifest.json"), manifest)
    print(json.dumps(manifest["counts"], ensure_ascii=False))
    for p in problems:
        print("PROBLEM:", p)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()

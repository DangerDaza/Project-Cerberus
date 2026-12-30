// The rule book, read from its files and held ready for looking things up.
//
// The book is the SRD 5.2.1 (the 2024 rules), every page of it, in
// rulebooks/srd-5.2.1. Nothing here plays by those rules: this part only
// answers "what does the book say about ...". Whether a world plays by them is
// a choice for later (docs/rulebook.md).

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  RuleBlock,
  RuleEntry,
  RuleEntryView,
  RuleHit,
  RuleKind,
  RuleOutline,
  RuleSection,
  RuleSectionView,
  RuleStatBlock,
  RulebookInfo,
  SpellEntry,
} from "../../shared/rulebook.ts";
import type { SpellListed } from "../../shared/rulebook-spell-list.ts";
import { isOwnSpell, ownSpell, ownSpellEntry, ownSpellsNow, ownSpellText } from "../../shared/rulebook-own-now.ts";

const here = dirname(fileURLToPath(import.meta.url));
// From src/server/rulebook (run directly) or dist/server/rulebook (built), the project is three folders up.
export const SRD_DIR = resolve(here, "..", "..", "..", "rulebooks", "srd-5.2.1");

/** The files of typed records, and the kind each one holds. */
const ENTRY_FILES: Record<string, RuleKind> = {
  spells: "spell",
  creatures: "creature",
  "magic-items": "magic-item",
  feats: "feat",
  species: "species",
  backgrounds: "background",
  classes: "class",
  rules: "rule",
  weapons: "weapon",
  armor: "armor",
};

export const RULE_KINDS: RuleKind[] = Object.values(ENTRY_FILES);

interface Manifest {
  name: string;
  short: string;
  publisher: string;
  licence: string;
  licenceUrl: string;
  sourceUrl: string;
  attribution: string;
  source: { file: string; pages: number; sha256: string | null };
  chapters: { file: string; title: string; page: number; sections: number }[];
  counts: Record<string, unknown>;
}

// ---- text -------------------------------------------------------------------

/** Inline marks off: the words as they read aloud. */
export function bare(text: string): string {
  return text
    .replace(/(?<!\\)\*+/g, "")
    .replace(/\\([\\*_])/g, "$1")
    .trim();
}

/** The plain words of a run of blocks, one line for each paragraph, row or item. */
export function blocksToText(blocks: RuleBlock[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case "p":
        out.push(bare(b.text));
        break;
      case "list":
        b.items.forEach((item, i) => out.push(`${b.ordered ? `${(b.start ?? 1) + i}.` : "-"} ${bare(item)}`));
        break;
      case "props":
        for (const item of b.items) out.push(item.label ? `${item.label}: ${bare(item.value)}` : bare(item.value));
        break;
      case "table":
        if (b.title) out.push(b.title);
        if (b.columns.length) out.push(b.columns.map(bare).join(" | "));
        for (const row of b.rows) out.push(row.map(bare).join(" | "));
        for (const note of b.notes ?? []) out.push(bare(note));
        break;
      case "sidebar":
        out.push(b.title, blocksToText(b.blocks));
        break;
      case "statblock":
        out.push(statBlockToText(b));
        break;
    }
  }
  return out.filter((line) => line !== "").join("\n");
}

const ABILITY_ORDER = ["str", "dex", "con", "int", "wis", "cha"] as const;

function signed(n: number): string {
  return n < 0 ? `−${-n}` : `+${n}`;
}

export function statBlockToText(b: RuleStatBlock): string {
  const out = [b.name, bare(b.meta)];
  for (const f of b.fields) out.push(`${f.label} ${bare(f.value)}`);
  out.push(
    ABILITY_ORDER.map((a) => `${a.toUpperCase()} ${b.abilities[a].score} (${signed(b.abilities[a].mod)}, save ${signed(b.abilities[a].save)})`).join("  "),
  );
  for (const s of b.sections) {
    out.push(s.title);
    if (s.intro) out.push(bare(s.intro));
    for (const e of s.entries) out.push(e.name ? `${e.name}. ${bare(e.text)}` : bare(e.text));
  }
  return out.join("\n");
}

/** Text made easy to compare: small letters, no accents, signs turned into spaces. */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function countOf(haystack: string, needle: string): number {
  let n = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + needle.length)) n++;
  return n;
}

// ---- the book ---------------------------------------------------------------

interface Indexed {
  section: RuleSection;
  /** Where it stands in the book, counted from the first section. */
  order: number;
  title: string;
  /** Its own words, folded, without the sections under it. */
  text: string;
  plain: string;
}

export interface SearchOptions {
  /** Only this kind of thing. "section" means text that is no typed record. */
  kind?: RuleKind | "section";
  /** How many to answer with. 20 unless said, 100 at most. */
  limit?: number;
}

export class Rulebook {
  readonly manifest: Manifest;
  readonly sections: RuleSection[];
  readonly entries: RuleEntry[];
  private readonly byId = new Map<string, Indexed>();
  private readonly kids = new Map<string | null, RuleSection[]>();
  private readonly entryById = new Map<string, RuleEntry>();
  private readonly entriesAt = new Map<string, RuleEntry[]>();
  private readonly names: { entry: RuleEntry; name: string }[];
  private readonly statBlocks = new Map<string, { block: RuleStatBlock; order: number; text: string; plain: string }>();

  constructor(manifest: Manifest, sections: RuleSection[], entries: RuleEntry[]) {
    this.manifest = manifest;
    this.sections = sections;
    this.entries = entries;
    sections.forEach((section, order) => {
      // A stat block is found through its creature, so its words are kept out of the section's own.
      const plain = blocksToText(section.blocks.filter((b) => b.type !== "statblock"));
      this.byId.set(section.id, { section, order, title: fold(section.title), text: fold(plain), plain });
      const list = this.kids.get(section.parent);
      if (list) list.push(section);
      else this.kids.set(section.parent, [section]);
    });
    for (const entry of entries) {
      this.entryById.set(entry.id, entry);
      const list = this.entriesAt.get(entry.section);
      if (list) list.push(entry);
      else this.entriesAt.set(entry.section, [entry]);
    }
    this.names = entries.map((entry) => ({ entry, name: fold(entry.name) }));
    for (const entry of entries) {
      if (entry.kind !== "creature") continue;
      const at = this.byId.get(entry.section);
      const block = at?.section.blocks.find((b): b is RuleStatBlock => b.type === "statblock" && b.name === entry.name && b.page === entry.page);
      if (!at || !block) continue;
      const plain = statBlockToText(block);
      this.statBlocks.set(entry.id, { block, order: at.order, text: fold(plain), plain });
    }
  }

  /** Reads the book from its folder. Throws, in plain words, when the folder is not whole. */
  static load(dir: string = SRD_DIR): Rulebook {
    const manifestPath = join(dir, "manifest.json");
    if (!existsSync(manifestPath)) throw new Error(`The rule book was not found in ${dir}.`);
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
    const sections: RuleSection[] = [];
    for (const chapter of manifest.chapters) {
      sections.push(...(JSON.parse(readFileSync(join(dir, chapter.file), "utf8")) as RuleSection[]));
    }
    const entries: RuleEntry[] = [];
    const have = new Set(readdirSync(join(dir, "entries")));
    for (const file of Object.keys(ENTRY_FILES)) {
      if (!have.has(`${file}.json`)) throw new Error(`The rule book is missing its ${file} file.`);
      entries.push(...(JSON.parse(readFileSync(join(dir, "entries", `${file}.json`), "utf8")) as RuleEntry[]));
    }
    return new Rulebook(manifest, sections, entries);
  }

  info(): RulebookInfo {
    const counts: Record<string, number> = {};
    for (const [key, value] of Object.entries(this.manifest.counts)) {
      if (typeof value === "number") counts[key] = value;
    }
    const outline = (s: RuleSection, deep: boolean): RuleOutline => ({
      id: s.id,
      title: s.title,
      level: s.level,
      page: s.page,
      children: deep ? (this.kids.get(s.id) ?? []).map((k) => outline(k, false)) : [],
    });
    return {
      name: this.manifest.name,
      short: this.manifest.short,
      publisher: this.manifest.publisher,
      licence: this.manifest.licence,
      licenceUrl: this.manifest.licenceUrl,
      sourceUrl: this.manifest.sourceUrl,
      attribution: this.manifest.attribution,
      counts,
      chapters: (this.kids.get(null) ?? []).map((s) => outline(s, true)),
    };
  }

  section(id: string): RuleSectionView | null {
    const found = this.byId.get(id);
    if (!found) return null;
    const path: { id: string; title: string }[] = [];
    for (let s: RuleSection | undefined = found.section; s; s = s.parent === null ? undefined : this.byId.get(s.parent)?.section) {
      path.unshift({ id: s.id, title: s.title });
    }
    return { section: found.section, path, below: this.below(id) };
  }

  /** Everything under a section, in the order of the book. */
  private below(id: string): RuleSection[] {
    const out: RuleSection[] = [];
    for (const kid of this.kids.get(id) ?? []) {
      out.push(kid, ...this.below(kid.id));
    }
    return out;
  }

  entry(id: string): RuleEntryView | null {
    const entry = this.entryById.get(id);
    if (!entry) return null;
    const at = this.section(entry.section);
    if (!at) return null;
    const view: RuleEntryView = { entry, at };
    // Several creatures can share one heading; each has its own stat block there.
    const own = this.statBlocks.get(entry.id);
    if (own) view.statBlock = own.block;
    return view;
  }

  ofKind(kind: RuleKind): RuleEntry[] {
    return this.entries.filter((e) => e.kind === kind);
  }

  /** The words of an entry or a section and all that is under it, as plain text. */
  textOf(view: RuleEntryView | RuleSectionView): string {
    if ("entry" in view && view.statBlock) return statBlockToText(view.statBlock);
    const at = "entry" in view ? view.at : view;
    const parts = [at.section.title, blocksToText(at.section.blocks)];
    for (const s of at.below) parts.push("", s.title, blocksToText(s.blocks));
    return parts.join("\n").trim();
  }

  /**
   * Looks a thing up by its name first and by the words of its text second.
   * A name that is exactly what was typed comes first, then a name that starts
   * with it, then a name that holds every word, then text that holds every word.
   */
  search(query: string, options: SearchOptions = {}): RuleHit[] {
    const q = fold(query);
    if (!q) return [];
    const words = q.split(" ");
    const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 20)));
    const wanted = (kind: RuleKind | "section"): boolean => !options.kind || options.kind === kind;
    const scored: { hit: RuleHit; score: number; order: number }[] = [];
    const named = new Set<string>();

    const byName = (name: string): number => {
      if (name === q) return 1000;
      if (name.startsWith(`${q} `) || name.startsWith(q)) return name.startsWith(`${q} `) ? 720 : 700;
      const parts = new Set(name.split(" "));
      if (words.every((w) => parts.has(w))) return 500;
      if (words.every((w) => name.includes(w))) return 300;
      return 0;
    };

    for (const { entry, name } of this.names) {
      if (!wanted(entry.kind)) continue;
      const score = byName(name);
      if (!score) continue;
      const at = this.byId.get(entry.section);
      if (!at) continue;
      named.add(entry.id);
      if (name === at.title) named.add(entry.section);
      scored.push({ hit: this.hit(entry.id, entry.kind, entry.name, at, entry.page, words), score, order: at.order });
    }
    // A creature is read by its own stat block, wherever that is printed.
    if (wanted("creature")) {
      for (const [id, own] of this.statBlocks) {
        if (named.has(id) || !words.every((w) => own.text.includes(w))) continue;
        const entry = this.entryById.get(id);
        const at = entry && this.byId.get(entry.section);
        if (!entry || !at) continue;
        const score = 100 + Math.min(40, words.reduce((n, w) => n + countOf(own.text, w), 0));
        scored.push({ hit: { ...this.hit(id, "creature", entry.name, at, entry.page, words), snippet: snippet(own.plain, words) }, score, order: own.order });
      }
    }
    for (const at of this.byId.values()) {
      const here = (this.entriesAt.get(at.section.id) ?? []).filter((e) => e.kind !== "creature");
      // A section that is one typed record is found through that record. Any other can be found by its title.
      const standsFor = here.length === 1 || (this.entriesAt.get(at.section.id) ?? []).some((e) => fold(e.name) === at.title);
      if (!standsFor && wanted("section")) {
        const score = byName(at.title);
        if (score) {
          named.add(at.section.id);
          scored.push({ hit: this.hit(at.section.id, "section", at.section.title, at, at.section.page, words), score: score - 50, order: at.order });
          continue;
        }
      }
      if (named.has(at.section.id)) continue;
      if (!words.every((w) => at.text.includes(w))) continue;
      const score = 100 + Math.min(40, words.reduce((n, w) => n + countOf(at.text, w), 0));
      const only = here.length === 1 ? here[0] : undefined;
      if (only) {
        if (wanted(only.kind) && !named.has(only.id)) scored.push({ hit: this.hit(only.id, only.kind, only.name, at, only.page, words), score, order: at.order });
      } else if (wanted("section")) {
        scored.push({ hit: this.hit(at.section.id, "section", at.section.title, at, at.section.page, words), score, order: at.order });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    return scored.slice(0, limit).map((s) => s.hit);
  }

  private hit(id: string, kind: RuleKind | "section", name: string, at: Indexed, page: number, words: string[]): RuleHit {
    return { id, kind, name, section: at.section.id, chapter: at.section.chapter, page, snippet: snippet(at.plain, words) };
  }
}

/** A line or so of the text around what was looked for, or its opening when it is not there word for word. */
function snippet(plain: string, words: string[]): string {
  const flat = plain.replace(/\s+/g, " ");
  const lower = flat.toLowerCase();
  // The words together if they stand together; otherwise the longest of them, which says the most.
  let at = lower.indexOf(words.join(" "));
  if (at === -1) {
    const longest = [...words].sort((a, b) => b.length - a.length)[0] ?? "";
    at = lower.indexOf(longest);
  }
  const from = at <= 60 ? 0 : flat.lastIndexOf(" ", at - 60) + 1;
  const to = Math.min(flat.length, from + 200);
  const end = to === flat.length ? to : flat.lastIndexOf(" ", to);
  return `${from > 0 ? "…" : ""}${flat.slice(from, end > from ? end : to)}${to < flat.length ? "…" : ""}`;
}

let loaded: Rulebook | undefined;

/** The one rule book the app carries, read the first time it is asked for. */
export function srd(): Rulebook {
  loaded ??= Rulebook.load();
  return loaded;
}

let spellsByName: Map<string, SpellEntry> | undefined;
/** A spell's name for comparing: no capitals, and one kind of apostrophe. */
export const spellKey = (name: string): string => name.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");

/** Every spell there is: the book's, and the world's own beside them (docs/rulebook.md R200). */
export const allSpells = (book: Rulebook = srd()): SpellEntry[] => {
  const mine = ownSpellsNow();
  const printed = book.ofKind("spell") as SpellEntry[];
  return mine.length === 0 ? printed : [...printed, ...mine.map(ownSpellEntry)];
};

/** A spell by its name, however it is capitalised and whichever apostrophe it is typed with: the book's, or the world's own. */
export function spellNamed(name: string): SpellEntry | undefined {
  const mine = ownSpell(name);
  return bookSpell(name) ?? (mine ? ownSpellEntry(mine) : undefined);
}
/** One of the rule book's own. */
export function bookSpell(name: string): SpellEntry | undefined {
  spellsByName ??= new Map((srd().ofKind("spell") as SpellEntry[]).map((e) => [spellKey(e.name), e]));
  return spellsByName.get(spellKey(name));
}

/** A spell's text as the book prints it, plain words. */
export function spellText(entry: SpellEntry): string {
  if (isOwnSpell(entry)) {
    const mine = ownSpell(entry.name);
    return mine ? ownSpellText(mine) : "";
  }
  const view = srd().entry(entry.id);
  return view ? srd().textOf(view) : "";
}

/**
 * What a spell does, for a list of spells: the first paragraph of the book's
 * description, in plain words. A spell's section opens with its kind in
 * italics and its casting time, range, components and duration; what comes
 * after those is the description. Where its first paragraph only leads into
 * choices (it ends on a colon), the choices follow, each on a line of its own.
 */
export function spellAbout(blocks: readonly RuleBlock[]): string {
  const rest = blocks.slice(blocks.findIndex((b) => b.type === "props") + 1);
  const first = rest[0];
  if (!first || first.type !== "p") return "";
  const out = [bare(first.text)];
  if (out[0]!.endsWith(":")) {
    for (const b of rest.slice(1)) {
      if (b.type === "list") {
        out.push(...b.items.map((item) => `- ${bare(item)}`));
        break;
      }
      // A choice is a paragraph that opens with its name in bold; "Using a Higher-Level Spell Slot" is bold italics, and ends them.
      if (b.type !== "p" || !/^\*\*[^*]/.test(b.text)) break;
      out.push(bare(b.text));
    }
  }
  return out.join("\n");
}

const listedBy = new WeakMap<Rulebook, SpellListed[]>();

/** Every spell of the book with the start of what it does, for the list spells are chosen from. Worked out once for a book. */
export function spellsListed(book: Rulebook = srd()): SpellListed[] {
  let list = listedBy.get(book);
  if (!list) {
    list = (book.ofKind("spell") as SpellEntry[]).map((e) => ({ ...e, about: spellAbout(book.section(e.section)?.section.blocks ?? []) }));
    listedBy.set(book, list);
  }
  return list;
}

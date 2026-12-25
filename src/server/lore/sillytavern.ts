// Books written for SillyTavern: reading one in, and writing one back out.
//
// Two kinds of file hold such a book: a lorebook file of its own (SillyTavern
// calls it World Info), and a character card that carries a book inside it,
// as a JSON file or as a picture with the card tucked into it.
//
// The promise is that nothing is lost and nothing is lost quietly:
//
//   - Every entry's record is kept exactly as the file had it, beside what
//     Cerberus made of it. Writing the book back out starts from that
//     record and changes only what was changed here, so a setting Cerberus
//     has no use for is still there afterwards.
//   - Wherever Cerberus does something differently from SillyTavern, the
//     reading says so, with how many entries it touches (`notes`).
//   - What Cerberus adds that SillyTavern has no place for (who knows an
//     entry, where it is told) goes back out under `extensions.cerberus`,
//     where SillyTavern leaves it alone, and is read from there on the way
//     back in.
//
// SillyTavern's field names and numbers are used here as a file format.
// None of its code is: this was written from its documentation and from
// files it wrote.

import type { LoreAlsoRule, LoreFields, LoreKind, LorePlace } from "../../shared/lore.ts";
import { DEFAULT_GROUP_WEIGHT, DEFAULT_ORDER, LORE_LIMITS, blankFields, cleanFields, cleanKeys } from "../../shared/lore.ts";
import { cardInPng, isPng, textsInPng } from "../../shared/stcard.ts";
import { whatBytesAre, whatItIs, whatTextIs } from "../../shared/stkind.ts";
import { UserError } from "../errors.ts";
import { unknownDecorators, unknownMacros } from "./macros.ts";

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * An entry's settings as they travel in a file: people are named, since a
 * file knows nothing of the numbers one world gives its people.
 */
export type PortableFields = Omit<LoreFields, "knowerIds" | "whoIds" | "whoMissing"> & {
  whoNames: string[];
  knowerNames: string[];
};

export function blankPortable(): PortableFields {
  const { knowerIds: _k, whoIds: _w, whoMissing: _m, ...rest } = blankFields();
  return { ...rest, whoNames: [], knowerNames: [] };
}

/** "1 entry" or "3 entries", to begin a sentence about them. */
const some = (n: number): string => (n === 1 ? "1 entry" : `${n} entries`);

/**
 * The things Cerberus does differently, each as the sentences the player
 * reads, said of one entry or of several.
 */
const NOTES = {
  depth: (n: number) =>
    `${some(n)} sat at a depth inside the chat in SillyTavern. Cerberus never rewrites the story so far, so ${n === 1 ? "it is" : "they are"} told with the things for this reply, in ${n === 1 ? "its" : "their"} order. The depth is kept and goes back out with the book.`,
  note: (n: number) => `${some(n)} sat in SillyTavern's author's note. Cerberus has no such note, so ${n === 1 ? "it is" : "they are"} told with the things for this reply.`,
  examples: (n: number) => `${some(n)} sat with SillyTavern's example messages. Cerberus has none, so ${n === 1 ? "it is" : "they are"} told with the world or with this reply.`,
  outlet: (n: number) =>
    `${some(n)} ${n === 1 ? "was" : "were"} sent to a named outlet, to be placed by a prompt of your own in SillyTavern. Cerberus has no outlets yet, so ${n === 1 ? "it is" : "they are"} told with the things for this reply. The outlet's name is kept.`,
  automation: (n: number) => `${some(n)} ${n === 1 ? "carries" : "carry"} an automation ID for SillyTavern's Quick Replies. Cerberus runs no scripts. The ID is kept.`,
  tags: (n: number) => `${some(n)} ${n === 1 ? "is" : "are"} kept to characters by tag. Cerberus has no tags on people, so that part of the filter is kept and not applied.`,
  personas: (n: number) =>
    `${some(n)} ${n === 1 ? "is" : "are"} kept to some of your personas in SillyTavern. In Cerberus you are one character of the world, so that part of the filter is kept and not applied.`,
  bothWays: (n: number) =>
    `${some(n)} ${n === 1 ? "is" : "are"} for some characters and also barred from others. Cerberus keeps an entry to people or away from them, not both, so ${n === 1 ? "it is" : "they are"} kept to the ones named. The rest of the filter is kept and goes back out.`,
  creator: (n: number) => `${some(n)} also ${n === 1 ? "looks for its" : "look for their"} keywords in a card's creator notes or depth prompt. Cerberus has neither. Kept, not used.`,
  secondOff: (n: number) => `${some(n)} ${n === 1 ? "has" : "have"} a second list of keywords that is switched off in the file. It is kept as it is, and not used, as in SillyTavern.`,
  kinds: (n: number) =>
    `${some(n)} ${n === 1 ? "is" : "are"} only for kinds of request Cerberus never makes (impersonating the player, quiet requests). ${n === 1 ? "It is" : "They are"} switched off here and ${n === 1 ? "goes" : "go"} back out as ${n === 1 ? "it" : "they"} came.`,
  macros: (n: number) =>
    `${some(n)} ${n === 1 ? "uses" : "use"} marks Cerberus does not fill in (anything beyond the player's name, the character's name, random choices and dice). Those marks are sent as written. ${n === 1 ? "The entry lists them." : "Each entry lists its own."}`,
  decorators: (n: number) => `${some(n)} ${n === 1 ? "begins" : "begin"} with a line of at-signs that Cerberus does not know. The line is sent as part of the text.`,
  long: (n: number) =>
    `${some(n)} ${n === 1 ? "was" : "were"} longer than Cerberus keeps in one entry and ${n === 1 ? "was" : "were"} cut for the narrator. The whole text is still in the book as it came in, and goes back out whole.`,
  manyKeys: (n: number) =>
    `${some(n)} ${n === 1 ? "has" : "have"} more keywords than Cerberus looks for (100 to an entry, 300 letters to a keyword). The rest are kept in the book and go back out.`,
  role: (n: number) =>
    `${some(n)} ${n === 1 ? "was" : "were"} to be spoken as the player or as the AI in SillyTavern. Cerberus tells all lore as the narrator's own knowledge. The setting is kept.`,
} as const;

type NoteKey = keyof typeof NOTES;

export interface ReadEntry {
  uid: number;
  fields: PortableFields;
  /** The entry's record as SillyTavern would hold it, untouched. What goes back out is built on it. */
  original: Rec;
  /** What the file said that Cerberus keeps and does not act on, in plain lines. */
  kept: string[];
}

export interface ReadBook {
  name: string;
  about: string;
  origin: "sillytavern" | "card";
  /** The top of the file, without its entries. */
  original: Rec;
  entries: ReadEntry[];
  /** The character a card is of. */
  cardName: string | null;
  notes: { text: string; count: number }[];
}

// ---- the numbers SillyTavern writes -------------------------------------------------

const ALSO_RULES: readonly LoreAlsoRule[] = ["any", "notAll", "none", "all"];

const POSITIONS = [
  "before the character's description",
  "after the character's description",
  "at the top of the author's note",
  "at the bottom of the author's note",
  "at a depth inside the chat",
  "before the example messages",
  "after the example messages",
  "in a named outlet",
] as const;

const ROLES = ["the system", "the player", "the AI"] as const;

const KIND_OF: Record<string, LoreKind | null> = {
  normal: "send",
  continue: "continue",
  regenerate: "again",
  swipe: "again",
  impersonate: null,
  quiet: null,
};

/** A new entry as SillyTavern writes one. A file format, set out as its files have it. */
export function blankSt(uid: number): Rec {
  return {
    uid,
    key: [],
    keysecondary: [],
    comment: "",
    content: "",
    constant: false,
    vectorized: false,
    selective: true,
    selectiveLogic: 0,
    addMemo: true,
    order: DEFAULT_ORDER,
    position: 0,
    disable: false,
    ignoreBudget: false,
    excludeRecursion: false,
    preventRecursion: false,
    matchPersonaDescription: false,
    matchCharacterDescription: false,
    matchCharacterPersonality: false,
    matchCharacterDepthPrompt: false,
    matchScenario: false,
    matchCreatorNotes: false,
    delayUntilRecursion: false,
    probability: 100,
    useProbability: true,
    depth: 4,
    outletName: "",
    group: "",
    groupOverride: false,
    groupWeight: DEFAULT_GROUP_WEIGHT,
    scanDepth: null,
    caseSensitive: null,
    matchWholeWords: null,
    useGroupScoring: null,
    automationId: "",
    role: 0,
    sticky: null,
    cooldown: null,
    delay: null,
    triggers: [],
    displayIndex: uid,
    characterFilter: { isExclude: false, names: [], tags: [] },
  };
}

// ---- reading one entry ----------------------------------------------------------------

const num = (v: unknown, fallback: number): number => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
};

const strings = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  // Older files wrote keywords as one line with commas.
  if (typeof v === "string") return v.split(",");
  return [];
};

/** One line of an entry's filter: a character, a tag or a persona, and what it does. */
interface FilterItem {
  type: string;
  name: string;
  state: "oneOf" | "required" | "excluded";
}

/**
 * Who an entry is for, in the one form SillyTavern's files have now: a list
 * with a state to each item. Older files have a single record of names and
 * tags with one switch over all of them, and for a while the list said
 * "exclude" where it now has a state.
 */
function filterItems(filter: unknown): FilterItem[] {
  if (Array.isArray(filter)) {
    return filter.filter(isRec).flatMap((item): FilterItem[] => {
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!name || typeof item.type !== "string") return [];
      const state = item.state === "required" || item.state === "excluded" || item.state === "oneOf" ? item.state : item.exclude === true ? "excluded" : "oneOf";
      return [{ type: item.type, name, state }];
    });
  }
  if (!isRec(filter)) return [];
  const names = strings(filter.names);
  const tags = strings(filter.tags);
  const all = (type: string, list: string[], state: FilterItem["state"]): FilterItem[] => list.flatMap((n) => (n.trim() ? [{ type, name: n.trim(), state }] : []));
  if (filter.isExclude === true) return [...all("character", names, "excluded"), ...all("tag", tags, "excluded")];
  // Names and tags together: one of the names, and the tags as well.
  return [...all("character", names, "oneOf"), ...all("tag", tags, names.length > 0 ? "required" : "oneOf")];
}

function placeOf(st: Rec): LorePlace {
  const position = num(st.position, 0);
  if (position === 4) return num(st.depth, 4) <= 1 ? "last" : "reply";
  if (st.constant === true && (position === 0 || position === 1 || position === 5 || position === 6)) return "world";
  return "reply";
}

/** What an entry's own text carries that is sent as written. */
function textRemarks(content: string): { lines: string[]; macros: boolean; decorators: boolean } {
  const lines: string[] = [];
  const marks = unknownMacros(content);
  if (marks.length > 0) lines.push(`Marks sent as written: ${marks.join(" ")}.`);
  const tops = unknownDecorators(content);
  if (tops.length > 0) lines.push(`Lines of at-signs sent as written: ${tops.join(" ")}.`);
  return { lines, macros: marks.length > 0, decorators: tops.length > 0 };
}

/**
 * What is kept about an entry and not acted on, in plain lines: what the
 * record it came in with says, and what its text as it stands now carries.
 */
export function keptLines(original: Rec | null, content: string): string[] {
  if (!original) return textRemarks(content).lines;
  return fromSt({ ...original, content }).kept;
}

/**
 * What Cerberus makes of one SillyTavern entry. `flags` says which of the
 * differences it touches.
 */
export function fromSt(st: Rec): { fields: PortableFields; kept: string[]; flags: Set<NoteKey> } {
  const flags = new Set<NoteKey>();
  const kept: string[] = [];
  const f = blankPortable();

  f.title = typeof st.comment === "string" ? st.comment.replace(/\s+/g, " ").trim().slice(0, LORE_LIMITS.title) : "";
  const content = typeof st.content === "string" ? st.content.replace(/\r\n?/g, "\n") : "";
  if (content.length > LORE_LIMITS.content) flags.add("long");
  f.content = content.slice(0, LORE_LIMITS.content);
  f.enabled = st.disable !== true;
  f.always = st.constant === true;
  f.keys = cleanKeys(strings(st.key));
  const second = cleanKeys(strings(st.keysecondary));
  const tooMany = (raw: string[], kept: string[]): boolean => new Set(raw.map((k) => k.trim()).filter(Boolean)).size > kept.length || raw.some((k) => k.trim().length > LORE_LIMITS.key);
  if (tooMany(strings(st.key), f.keys) || tooMany(strings(st.keysecondary), second)) flags.add("manyKeys");
  if (st.selective === false && second.length > 0) flags.add("secondOff");
  else f.alsoKeys = second;
  f.alsoRule = ALSO_RULES[num(st.selectiveLogic, 0)] ?? "any";
  f.byMeaning = st.vectorized === true;
  f.place = placeOf(st);
  f.order = Math.round(num(st.order, DEFAULT_ORDER));
  f.chance = st.useProbability === false ? 100 : Math.min(100, Math.max(0, Math.round(num(st.probability, 100))));

  const filter = filterItems(st.characterFilter);
  const named = (type: string, ...states: FilterItem["state"][]): string[] => [...new Set(filter.filter((i) => i.type === type && states.includes(i.state)).map((i) => i.name))];
  const barred = named("character", "excluded");
  const required = named("character", "required");
  const only = (required.length > 0 ? required : named("character", "oneOf")).filter((n) => !barred.includes(n));
  if (only.length > 0 || barred.length > 0) {
    f.who = only.length > 0 ? "only" : "never";
    f.whoNames = (only.length > 0 ? only : barred).slice(0, LORE_LIMITS.people);
  }
  if (only.length > 0 && barred.length > 0) {
    flags.add("bothWays");
    kept.push(`Also barred from these characters in SillyTavern: ${barred.join(", ")}.`);
  }
  for (const [type, flag, what] of [
    ["tag", "tags", "Kept to characters by tag"],
    ["persona", "personas", "Kept to your own personas"],
  ] as const) {
    const lets = named(type, "oneOf", "required");
    const bars = named(type, "excluded");
    if (lets.length + bars.length === 0) continue;
    flags.add(flag);
    if (lets.length > 0) kept.push(`${what} in SillyTavern: ${lets.join(", ")}.`);
    if (bars.length > 0) kept.push(`${what} in SillyTavern: ${bars.join(", ")} (all but these).`);
  }

  f.groups = [
    ...new Set(
      (typeof st.group === "string" ? st.group : "")
        .split(",")
        .map((g) => g.trim().slice(0, LORE_LIMITS.group))
        .filter(Boolean),
    ),
  ].slice(0, LORE_LIMITS.groups);
  f.groupWeight = Math.max(1, Math.round(num(st.groupWeight, DEFAULT_GROUP_WEIGHT)));
  f.groupFirst = st.groupOverride === true;
  f.groupScoring = typeof st.useGroupScoring === "boolean" ? st.useGroupScoring : null;
  f.sticky = Math.max(0, Math.round(num(st.sticky, 0)));
  f.cooldown = Math.max(0, Math.round(num(st.cooldown, 0)));
  f.delay = Math.max(0, Math.round(num(st.delay, 0)));
  f.notByOthers = st.excludeRecursion === true;
  f.bringsNoOthers = st.preventRecursion === true;
  f.onlyByOthers = st.delayUntilRecursion === true ? 1 : Math.max(0, Math.round(num(st.delayUntilRecursion, 0)));
  f.scanDepth = st.scanDepth === null || st.scanDepth === undefined || st.scanDepth === "" ? null : Math.max(0, Math.round(num(st.scanDepth, 0)));
  f.caseSensitive = typeof st.caseSensitive === "boolean" ? st.caseSensitive : null;
  f.wholeWords = typeof st.matchWholeWords === "boolean" ? st.matchWholeWords : null;
  f.ignoreBudget = st.ignoreBudget === true;
  f.lookAtPlayer = st.matchPersonaDescription === true;
  f.lookAtCast = st.matchCharacterDescription === true || st.matchCharacterPersonality === true;
  f.lookAtWorld = st.matchScenario === true;
  if (st.matchCreatorNotes === true || st.matchCharacterDepthPrompt === true) {
    flags.add("creator");
    kept.push("Also looked for in a card's creator notes or depth prompt in SillyTavern.");
  }

  const triggers = strings(st.triggers);
  if (triggers.length > 0) {
    const kinds = new Set<LoreKind>();
    for (const t of triggers) {
      const kind = KIND_OF[t];
      if (kind) kinds.add(kind);
    }
    f.kinds = (["send", "continue", "again"] as const).filter((k) => kinds.has(k));
    if (kinds.size === 0) {
      // Only for requests Cerberus never makes. With no kind left it would be told every time, so it is off.
      flags.add("kinds");
      f.enabled = false;
      kept.push(`Only for these kinds of request in SillyTavern: ${triggers.join(", ")}.`);
    }
  }

  // Where it sat. Cerberus uses it to choose a place and to order, and otherwise only keeps it.
  const position = num(st.position, 0);
  const role = num(st.role, 0);
  if (position === 4) {
    if (num(st.depth, 4) > 1) flags.add("depth");
    if (role === 1 || role === 2) flags.add("role");
    kept.push(`In SillyTavern it sits ${num(st.depth, 4)} deep inside the chat, spoken as ${ROLES[role] ?? "the system"}.`);
  } else {
    if (position === 2 || position === 3) flags.add("note");
    if ((position === 5 || position === 6) && st.constant !== true) flags.add("examples");
    if (position === 7) flags.add("outlet");
    const outlet = typeof st.outletName === "string" && st.outletName.trim() ? ` called "${st.outletName.trim()}"` : "";
    kept.push(`In SillyTavern it sits ${POSITIONS[position] ?? "somewhere Cerberus does not know"}${position === 7 ? outlet : ""}.`);
  }
  if (typeof st.automationId === "string" && st.automationId.trim()) {
    flags.add("automation");
    kept.push(`Automation ID for SillyTavern: ${st.automationId.trim()}.`);
  }
  const inText = textRemarks(f.content);
  if (inText.macros) flags.add("macros");
  if (inText.decorators) flags.add("decorators");
  kept.push(...inText.lines);

  // What Cerberus itself wrote into the file the last time it sent the book out.
  const ours = isRec(st.extensions) && isRec(st.extensions.cerberus) ? st.extensions.cerberus : null;
  if (ours) {
    const read = cleanFields(ours, { ...blankFields(), ...f, knowerIds: [], whoIds: [], whoMissing: [] });
    const { knowerIds: _k, whoIds: _w, whoMissing: _m, ...rest } = read;
    Object.assign(f, rest);
    f.knowerNames = [...new Set(strings(ours.knowers).map((n) => n.trim()).filter(Boolean))].slice(0, LORE_LIMITS.people);
  }

  return { fields: f, kept, flags };
}

// ---- writing one entry ---------------------------------------------------------------

/**
 * One entry as SillyTavern holds it. Starts from the record the entry came
 * in with, if it had one, and changes only the settings that are no longer
 * what that record says. So a book that was not touched goes out exactly
 * as it came in, and a setting Cerberus does not use survives a change to
 * one it does.
 */
export function toSt(fields: PortableFields, base: Rec | null, uid: number): Rec {
  const st: Rec = base ? structuredClone(base) : blankSt(uid);
  st.uid = uid;
  const was = fromSt(st).fields;
  const changed = (k: keyof PortableFields): boolean => !same(fields[k], was[k]);

  if (changed("title")) st.comment = fields.title;
  if (changed("content")) st.content = fields.content;
  if (changed("enabled")) {
    st.disable = !fields.enabled;
    // Switched on here, though the file kept it to requests Cerberus never makes: then it is for every kind.
    if (fields.enabled && fromSt({ ...st, disable: false }).fields.enabled === false) st.triggers = [];
  }
  if (changed("always")) st.constant = fields.always;
  if (changed("keys")) st.key = [...fields.keys];
  if (changed("alsoKeys")) {
    st.keysecondary = [...fields.alsoKeys];
    if (fields.alsoKeys.length > 0) st.selective = true;
  }
  if (changed("alsoRule")) st.selectiveLogic = ALSO_RULES.indexOf(fields.alsoRule);
  if (changed("byMeaning")) st.vectorized = fields.byMeaning;
  if (changed("order")) st.order = fields.order;
  if (changed("chance")) {
    st.probability = fields.chance;
    st.useProbability = true;
  }
  if (changed("who") || changed("whoNames")) {
    const names = fields.who === "any" ? [] : [...fields.whoNames];
    if (Array.isArray(st.characterFilter)) {
      // Tags and personas stay as they are. Only the characters are said again.
      const others = st.characterFilter.filter((i) => !(isRec(i) && i.type === "character"));
      st.characterFilter = [...others, ...names.map((name) => ({ type: "character", name, state: fields.who === "never" ? "excluded" : "oneOf" }))];
    } else {
      const filter = isRec(st.characterFilter) ? st.characterFilter : {};
      st.characterFilter = { ...filter, isExclude: fields.who === "never", names, tags: Array.isArray(filter.tags) ? filter.tags : [] };
    }
  }
  if (changed("groups")) st.group = fields.groups.join(", ");
  if (changed("groupWeight")) st.groupWeight = fields.groupWeight;
  if (changed("groupFirst")) st.groupOverride = fields.groupFirst;
  if (changed("groupScoring")) st.useGroupScoring = fields.groupScoring;
  if (changed("sticky")) st.sticky = fields.sticky === 0 ? null : fields.sticky;
  if (changed("cooldown")) st.cooldown = fields.cooldown === 0 ? null : fields.cooldown;
  if (changed("delay")) st.delay = fields.delay === 0 ? null : fields.delay;
  if (changed("notByOthers")) st.excludeRecursion = fields.notByOthers;
  if (changed("bringsNoOthers")) st.preventRecursion = fields.bringsNoOthers;
  if (changed("onlyByOthers")) st.delayUntilRecursion = fields.onlyByOthers === 0 ? false : fields.onlyByOthers;
  if (changed("scanDepth")) st.scanDepth = fields.scanDepth;
  if (changed("caseSensitive")) st.caseSensitive = fields.caseSensitive;
  if (changed("wholeWords")) st.matchWholeWords = fields.wholeWords;
  if (changed("ignoreBudget")) st.ignoreBudget = fields.ignoreBudget;
  if (changed("lookAtPlayer")) st.matchPersonaDescription = fields.lookAtPlayer;
  if (changed("lookAtCast")) {
    st.matchCharacterDescription = fields.lookAtCast;
    if (!fields.lookAtCast) st.matchCharacterPersonality = false;
  }
  if (changed("lookAtWorld")) st.matchScenario = fields.lookAtWorld;
  if (changed("kinds")) {
    const out: string[] = [];
    if (fields.kinds.includes("send")) out.push("normal");
    if (fields.kinds.includes("continue")) out.push("continue");
    if (fields.kinds.includes("again")) out.push("regenerate", "swipe");
    st.triggers = out;
  }
  if (changed("place")) {
    // Only as far as SillyTavern needs to put it somewhere that reads back as the same place.
    const position = num(st.position, 0);
    if (fields.place === "last") {
      st.position = 4;
      st.depth = 0;
    } else if (position === 4 && num(st.depth, 4) <= 1) {
      st.depth = 4;
    }
    if (fields.place === "world" && position !== 0 && position !== 1 && position !== 5 && position !== 6) st.position = 0;
  }

  // Whatever SillyTavern's own settings cannot say goes where it leaves things alone.
  const extensions: Rec = isRec(st.extensions) ? { ...st.extensions } : {};
  delete extensions.cerberus;
  st.extensions = extensions;
  const back = fromSt(st).fields;
  const ours: Rec = {};
  for (const k of Object.keys(fields) as (keyof PortableFields)[]) {
    if (k === "knowerNames" || k === "whoNames") continue;
    if (!same(fields[k], back[k])) ours[k] = fields[k];
  }
  if (fields.knowerNames.length > 0) ours.knowers = [...fields.knowerNames];
  if (Object.keys(ours).length > 0) extensions.cerberus = ours;
  if (Object.keys(extensions).length === 0 && !(base && "extensions" in base)) delete st.extensions;
  return st;
}

// ---- a character card's entry, as SillyTavern would hold it ---------------------------

/** The settings a card keeps under an entry's `extensions`, and what a lorebook file calls each. */
const CARD_EXT: readonly [string, string][] = [
  ["position", "position"],
  ["exclude_recursion", "excludeRecursion"],
  ["prevent_recursion", "preventRecursion"],
  ["delay_until_recursion", "delayUntilRecursion"],
  ["probability", "probability"],
  ["useProbability", "useProbability"],
  ["depth", "depth"],
  ["selectiveLogic", "selectiveLogic"],
  ["outlet_name", "outletName"],
  ["group", "group"],
  ["group_override", "groupOverride"],
  ["group_weight", "groupWeight"],
  ["scan_depth", "scanDepth"],
  ["case_sensitive", "caseSensitive"],
  ["match_whole_words", "matchWholeWords"],
  ["use_group_scoring", "useGroupScoring"],
  ["automation_id", "automationId"],
  ["role", "role"],
  ["vectorized", "vectorized"],
  ["sticky", "sticky"],
  ["cooldown", "cooldown"],
  ["delay", "delay"],
  ["display_index", "displayIndex"],
  ["match_persona_description", "matchPersonaDescription"],
  ["match_character_description", "matchCharacterDescription"],
  ["match_character_personality", "matchCharacterPersonality"],
  ["match_character_depth_prompt", "matchCharacterDepthPrompt"],
  ["match_scenario", "matchScenario"],
  ["match_creator_notes", "matchCreatorNotes"],
  ["triggers", "triggers"],
  ["ignore_budget", "ignoreBudget"],
];

const CARD_OWN = new Set(["keys", "secondary_keys", "comment", "content", "constant", "selective", "insertion_order", "enabled", "position", "extensions", "id"]);

function cardEntryToSt(e: Rec, index: number): Rec {
  const ext = isRec(e.extensions) ? e.extensions : {};
  const st = blankSt(Number.isInteger(e.id) ? (e.id as number) : index);
  st.key = strings(e.keys);
  st.keysecondary = strings(e.secondary_keys);
  st.comment = typeof e.comment === "string" && e.comment ? e.comment : typeof e.name === "string" ? e.name : "";
  st.content = typeof e.content === "string" ? e.content : "";
  st.constant = e.constant === true;
  st.selective = e.selective === true;
  st.order = num(e.insertion_order, DEFAULT_ORDER);
  st.disable = e.enabled === false;
  st.position = e.position === "before_char" ? 0 : 1;
  st.displayIndex = index;
  if (typeof e.case_sensitive === "boolean") st.caseSensitive = e.case_sensitive;
  for (const [theirs, ours] of CARD_EXT) if (theirs in ext && ext[theirs] !== undefined) st[ours] = ext[theirs];
  // A card can say things no lorebook file has a place for. They are kept beside the rest.
  const extensions: Rec = { ...ext };
  for (const [theirs] of CARD_EXT) delete extensions[theirs];
  const more: Rec = {};
  for (const k of Object.keys(e)) if (!CARD_OWN.has(k)) more[k] = e[k];
  if (Object.keys(more).length > 0) extensions.card = more;
  if (Object.keys(extensions).length > 0) st.extensions = extensions;
  return st;
}

// ---- reading a file -------------------------------------------------------------------

const baseName = (fileName: string): string =>
  (fileName.split(/[\\/]/).pop() ?? "")
    .replace(/\.(json|png|jsonl|txt|lorebook)$/i, "")
    .replace(/\s+/g, " ")
    .trim();

function parse(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new UserError(whatTextIs(text, "lorebook", "card") ?? "That file could not be read. A lorebook is a JSON file, and a character card is a JSON file or a PNG picture.");
  }
}

function inPicture(bytes: Uint8Array): unknown {
  const { carries, parsed } = cardInPng(bytes);
  if (parsed !== undefined) return parsed;
  if (carries) throw new UserError("That picture carries a character card, but the card is damaged and can't be read. Export the character from SillyTavern again.");
  if (textsInPng(bytes).has("naidata")) {
    throw new UserError("That picture carries a lorebook from NovelAI. Cerberus reads only SillyTavern's own files: bring it into SillyTavern, export it from there, and bring that file in here.");
  }
  throw new UserError("That picture carries no character card. A card's picture is the PNG file SillyTavern exports.");
}

/**
 * A lorebook out of a file's bytes: a SillyTavern lorebook, or the book a
 * character card carries. Says in plain words when the file is neither.
 */
export function readLoreFile(bytes: Uint8Array, fileName: string): ReadBook {
  if (bytes.length > LORE_LIMITS.fileBytes) throw new UserError("That file is too large to be a lorebook or a character card.");
  const notText = whatBytesAre(bytes);
  if (notText) throw new UserError(notText);
  const data = isPng(bytes) ? inPicture(bytes) : parse(Buffer.from(bytes).toString("utf8"));
  // Asked before anything is read: books of other apps have a list of entries too, with their words under other names.
  const other = whatItIs(data, "lorebook", "card");
  if (other) throw new UserError(other);
  if (!isRec(data)) throw new UserError("That file is not a lorebook or a character card.");

  // The newest form of a book saved by itself: the book is under "data", with its entries as a card has them.
  if (data.spec === "lorebook_v3" && isRec(data.data)) {
    return readBook(data.data, "card", (typeof data.data.name === "string" && data.data.name.trim()) || baseName(fileName), null);
  }

  // A character card: the book is inside it.
  const inner = isRec(data.data) ? data.data : null;
  const looksLikeCard = typeof data.spec === "string" || (inner !== null && ("character_book" in inner || "first_mes" in inner)) || "first_mes" in data;
  if (looksLikeCard) {
    const cardName = String((inner?.name ?? data.name ?? "") as string).trim();
    // A book with no list of entries at all is an empty place for one, and not a damaged book.
    const book = [inner?.character_book, data.character_book].filter(isRec).find((b) => "entries" in b);
    if (!book) {
      const extensions = isRec(inner?.extensions) ? inner.extensions : {};
      const tied = typeof extensions.world === "string" ? extensions.world.trim() : "";
      throw new UserError(
        `${cardName || "That character card"} carries no lorebook. ${
          tied ? `The card only names one, "${tied}", which SillyTavern keeps apart from it: export that one from SillyTavern's own list of lorebooks, and bring that file in.` : "Only the book inside a card is brought in here, not the character."
        }`,
      );
    }
    return readBook(book, "card", (typeof book.name === "string" && book.name.trim()) || cardName || baseName(fileName), cardName || null);
  }

  if (!("entries" in data)) {
    throw new UserError("That file is not a SillyTavern lorebook: it has no entries. Cerberus reads SillyTavern lorebook files and character cards.");
  }
  // A card's book saved by itself has entries with "keys"; a lorebook file's have "key".
  const first = Array.isArray(data.entries) ? data.entries[0] : isRec(data.entries) ? Object.values(data.entries)[0] : null;
  const cardShaped = isRec(first) && !("key" in first) && "keys" in first;
  return readBook(data, cardShaped ? "card" : "sillytavern", (typeof data.name === "string" && data.name.trim()) || baseName(fileName), null);
}

function readBook(top: Rec, origin: "sillytavern" | "card", name: string, cardName: string | null): ReadBook {
  if (!Array.isArray(top.entries) && !isRec(top.entries)) {
    throw new UserError("That lorebook is damaged: where its entries should be there is something else. Export it from SillyTavern again.");
  }
  const raw: unknown[] = Array.isArray(top.entries) ? top.entries : Object.values(top.entries);
  const records = raw.filter(isRec);
  // An app with a file of its own may call these by other names, and then every entry would come in without a word.
  if (raw.length > 0 && !records.some((r) => ["content", "key", "keys"].some((k) => k in r))) {
    throw new UserError("That file has a list of entries, but not one of them is written the way SillyTavern writes them, so there would be nothing to read. If it came from another app, bring it into SillyTavern, export it from there, and bring that file in here.");
  }
  if (records.length > LORE_LIMITS.entries) {
    throw new UserError(`That book has ${records.length} entries. Cerberus takes up to ${LORE_LIMITS.entries} in one book.`);
  }

  const { entries: _entries, ...rest } = top;
  const counts = new Map<NoteKey, number>();
  const taken = new Set<number>();
  const entries: ReadEntry[] = [];
  const shaped = records.map((r, i) => (origin === "card" ? cardEntryToSt(r, i) : r));
  // In the order the book's own list showed them.
  const order = shaped
    .map((st, i) => ({ st, i, show: num(st.displayIndex, i) }))
    .sort((a, b) => a.show - b.show || a.i - b.i);
  let free = 0;
  for (const { st } of order) {
    let uid = Number.isInteger(st.uid) && (st.uid as number) >= 0 ? (st.uid as number) : -1;
    if (uid < 0 || taken.has(uid)) {
      while (taken.has(free) || shaped.some((s) => s.uid === free)) free++;
      uid = free;
    }
    taken.add(uid);
    const read = fromSt(st);
    for (const k of read.flags) counts.set(k, (counts.get(k) ?? 0) + 1);
    entries.push({ uid, fields: read.fields, original: st, kept: read.kept });
  }

  const notes: { text: string; count: number }[] = [];
  for (const key of Object.keys(NOTES) as NoteKey[]) {
    const count = counts.get(key);
    if (count) notes.push({ text: NOTES[key](count), count });
  }
  const damaged = raw.length - records.length;
  if (damaged > 0) notes.push({ text: `${some(damaged)} in the file ${damaged === 1 ? "was" : "were"} damaged, with nothing in ${damaged === 1 ? "it" : "them"} to read, and ${damaged === 1 ? "was" : "were"} left out.`, count: damaged });
  if (origin === "card") {
    const asks: string[] = [];
    if (typeof top.scan_depth === "number") asks.push(`looking ${top.scan_depth} messages back`);
    if (typeof top.token_budget === "number") asks.push(`room for ${top.token_budget} tokens`);
    if (typeof top.recursive_scanning === "boolean") asks.push(top.recursive_scanning ? "entries bringing in entries" : "no entries bringing in entries");
    if (asks.length > 0) {
      notes.push({
        text: `The card's book asks for ${asks.join(", ")}. In Cerberus those are settings of the world, under "How books are read", and were left as they are. What the card asked for is kept.`,
        count: 0,
      });
    }
    notes.push({
      text: "This book came out of a character card. It goes back out as a SillyTavern lorebook file, which SillyTavern can attach to a character.",
      count: 0,
    });
  }

  return {
    name: name.slice(0, LORE_LIMITS.name) || "A lorebook",
    about: typeof top.description === "string" ? top.description.slice(0, LORE_LIMITS.about) : "",
    origin,
    original: rest,
    entries,
    cardName,
    notes,
  };
}

// ---- writing a file -------------------------------------------------------------------

export interface BookToWrite {
  name: string;
  about: string;
  origin: "cerberus" | "sillytavern" | "card";
  /** The top of the file it came from, if it came from one. */
  original: Rec | null;
  /** In the book's own order. */
  entries: { uid: number; fields: PortableFields; original: Rec | null }[];
}

/** A book as a SillyTavern lorebook file. */
export function writeLoreFile(book: BookToWrite): Rec {
  const entries: Rec = {};
  book.entries.forEach((e, i) => {
    const st = toSt(e.fields, e.original, e.uid);
    // A book made or re-ordered here shows its entries in the order they stand in here.
    if (!e.original || !("displayIndex" in e.original)) st.displayIndex = i;
    entries[String(e.uid)] = st;
  });
  if (book.origin === "sillytavern" && book.original) return { ...book.original, entries };
  const out: Rec = { entries, name: book.name };
  if (book.about) out.description = book.about;
  if (book.origin === "card" && book.original && Object.keys(book.original).length > 0) {
    out.extensions = { cerberus: { card: book.original } };
  }
  return out;
}

/** A file name for a book that any computer will take. */
export function fileNameFor(name: string): string {
  const safe = name
    .normalize("NFKD")
    .replace(/[^\w\s.-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${safe || "lorebook"}.json`;
}

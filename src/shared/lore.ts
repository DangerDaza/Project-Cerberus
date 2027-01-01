// Lorebooks: what was written about a world before any story began.
//
// A book is a list of entries. An entry is a piece of text the narrator is
// told when it matters: with every reply, or when one of its keywords comes
// up, or when what was just said means nearly the same. Everything here is
// shared by the server and the screen, so nothing in it reads a file or asks
// anyone anything.
//
// The words are Cerberus's own. Where SillyTavern has another word for the
// same setting, the comment beside the field says so, because books written
// for SillyTavern come in whole and go back out whole (sillytavern.ts).

/** How an entry's second list of keywords narrows it. */
export type LoreAlsoRule = "any" | "all" | "none" | "notAll";

/**
 * Where in the narrator's prompt an entry is told.
 *
 *   world  with the world's own description, at the top. Only an entry that is
 *          told with every reply, to everyone, with nothing left to chance
 *          can stay there, because that part of the prompt is re-read at the
 *          cached price only while it does not change.
 *   reply  with the things that are for this reply only, ahead of memory.
 *   last   last before the narrator writes, where it is heard loudest.
 */
export type LorePlace = "world" | "reply" | "last";

/** Who knows what an entry says: everyone, only the people named, or nobody at all. */
export type LoreKnown = "all" | "some" | "none";

/** Whether an entry cares who is in the scene. */
export type LoreWho = "any" | "only" | "never";

/** The kinds of reply an entry can be kept to: a reply to the player, the scene carried on, another version. */
export type LoreKind = "send" | "continue" | "again";

export const LORE_ALSO_RULES: readonly LoreAlsoRule[] = ["any", "all", "none", "notAll"];
export const LORE_PLACES: readonly LorePlace[] = ["world", "reply", "last"];
export const LORE_KNOWN: readonly LoreKnown[] = ["all", "some", "none"];
export const LORE_WHO: readonly LoreWho[] = ["any", "only", "never"];
export const LORE_KINDS: readonly LoreKind[] = ["send", "continue", "again"];

export const LORE_LIMITS = {
  books: 400,
  entries: 5000,
  name: 120,
  about: 2000,
  title: 200,
  content: 200_000,
  keys: 100,
  key: 300,
  groups: 12,
  group: 80,
  people: 60,
  /** The largest file that is read as a lorebook or a character card. */
  fileBytes: 24 * 1024 * 1024,
} as const;

export const DEFAULT_ORDER = 100;
export const DEFAULT_GROUP_WEIGHT = 100;

/** Everything about an entry that can be set. */
export interface LoreFields {
  /** For finding it again. The narrator is never sent it; Sibyl reads it, to know one entry from another. (SillyTavern: the memo.) */
  title: string;
  /** What the narrator is told. */
  content: string;
  enabled: boolean;
  /** Told with every reply, keywords or not. (SillyTavern: constant.) */
  always: boolean;
  /** Any one of these in what was just said brings the entry in. A key written /like this/i is a pattern. */
  keys: string[];
  /** A second list that narrows it, by `alsoRule`. (SillyTavern: the optional filter.) */
  alsoKeys: string[];
  alsoRule: LoreAlsoRule;
  /** Also found by what it means, when search by meaning is on. (SillyTavern: vectorized.) */
  byMeaning: boolean;
  place: LorePlace;
  /** Among entries told in the same place, a higher number is told later, and wins when room runs short. */
  order: number;
  /** The chance out of 100 that it is told when it would be. (SillyTavern: trigger %.) */
  chance: number;
  known: LoreKnown;
  /** The people who know it, when `known` is "some". */
  knowerIds: number[];
  who: LoreWho;
  /** The people `who` is about. */
  whoIds: number[];
  /** Names a file gave for `who` that are nobody in this world. */
  whoMissing: string[];
  /** Entries that share a group compete: one of them is told. (SillyTavern: inclusion group.) */
  groups: string[];
  groupWeight: number;
  /** In its group the highest order wins, with no dice. (SillyTavern: prioritize inclusion.) */
  groupFirst: boolean;
  /** Whether the group keeps only the entries with the most keywords found. null goes by the world's setting. */
  groupScoring: boolean | null;
  /** Once told, it stays for this many more messages. 0 for none. */
  sticky: number;
  /** After it was told, it cannot come up again for this many messages. 0 for none. */
  cooldown: number;
  /** It cannot come up until the story has this many messages. 0 for none. */
  delay: number;
  /** Other entries cannot bring it in. (SillyTavern: non-recursable.) */
  notByOthers: boolean;
  /** It brings no other entries in. (SillyTavern: prevent further recursion.) */
  bringsNoOthers: boolean;
  /** Only another entry can bring it in. 0 for no; otherwise the level, lowest looked at first. (SillyTavern: delay until recursion.) */
  onlyByOthers: number;
  /** How many of the last messages are looked at for its keywords. null goes by the world's setting. */
  scanDepth: number | null;
  caseSensitive: boolean | null;
  wholeWords: boolean | null;
  /** It is told even when the room for lore is used up. */
  ignoreBudget: boolean;
  /** Its keywords are also looked for in the card of the player's character. (SillyTavern: match persona description.) */
  lookAtPlayer: boolean;
  /** ... and in the cards of the other people in the scene. (SillyTavern: match character description or personality.) */
  lookAtCast: boolean;
  /** ... and in what the world and the story's opening say. (SillyTavern: match scenario.) */
  lookAtWorld: boolean;
  /** The kinds of reply it is for. Empty means every kind. (SillyTavern: triggers.) */
  kinds: LoreKind[];
}

export interface LoreEntry extends LoreFields {
  id: number;
  bookId: number;
  /** Its number inside its book. It never changes, and no other entry of the book is given it later. */
  uid: number;
  /** Where it stands in the book's own list. */
  sort: number;
  /** About how many tokens its text takes. A guess from its length, since every AI counts its own way. */
  tokens: number;
  /** What its SillyTavern file said that Cerberus keeps and does not act on, in plain lines. */
  kept: string[];
  updatedAt: string;
}

/** Where a book is in use. With no link at all a book is on the shelf and nothing in it is told. */
export type LoreLink = { kind: "world" } | { kind: "story"; id: number } | { kind: "person"; id: number };

export interface LoreBook {
  id: number;
  name: string;
  /** A note for the player. Never sent to an AI. */
  about: string;
  enabled: boolean;
  links: LoreLink[];
  /** Where it came from: written here, a SillyTavern lorebook file, or a character card. */
  origin: "cerberus" | "sillytavern" | "card";
  entryCount: number;
  /** How many of its entries are switched on. */
  onCount: number;
  /** About how many tokens all its entries would take together. */
  tokens: number;
  updatedAt: string;
}

/** How lorebooks are read in one world. */
export interface LoreSettings {
  /** How many of the last messages are looked at for keywords. 0 looks at none. */
  scanDepth: number;
  /** About how many tokens lore may take in one reply. 0 for no limit. */
  budget: number;
  /** Whether the text of an entry that is told can bring in other entries. */
  recursive: boolean;
  /** The most rounds of that. 0 for as many as the room allows. */
  maxSteps: number;
  caseSensitive: boolean;
  wholeWords: boolean;
  groupScoring: boolean;
  /** Look further back until at least this many entries are told. 0 for off. */
  minTold: number;
  /** How far back that may go. 0 for the whole story. */
  maxDepth: number;
  /** Whether where the scene is and who is in it count as said, so an entry about someone comes up while they are there. */
  lookAtScene: boolean;
  /** Which entries may be found by meaning, once search by meaning is on: none, the marked ones, or all. */
  meaning: "off" | "marked" | "all";
  /** The most entries that meaning alone may add to one reply. */
  meaningLines: number;
  /**
   * Whether an entry keeps up with the story: lines under it that say what a
   * story has changed since the book was written ("Since then"). Off, nothing
   * of the kind is shown or told.
   */
  sinceThen: boolean;
}

export const DEFAULT_LORE_SETTINGS: LoreSettings = {
  scanDepth: 2,
  budget: 4000,
  recursive: true,
  maxSteps: 0,
  caseSensitive: false,
  wholeWords: true,
  groupScoring: false,
  minTold: 0,
  maxDepth: 0,
  lookAtScene: true,
  meaning: "all",
  meaningLines: 4,
  sinceThen: false,
};

export const LORE_SETTING_LIMITS = {
  scanDepth: 200,
  budget: 200_000,
  maxSteps: 20,
  minTold: 50,
  maxDepth: 1000,
  meaningLines: 20,
} as const;

/** What bringing a file in did, and what Cerberus does differently from where the file came from. */
export interface LoreReport {
  from: "sillytavern" | "card";
  fileName: string;
  entries: number;
  /** Where the book was put to use, in words. */
  usedBy: string;
  /** One line for each difference, with how many entries it touches. 0 where it is about the book itself. */
  notes: { text: string; count: number }[];
}

/** One line of what the last reply of a story was told from the books. */
export interface LoreTold {
  entryId: number;
  bookId: number;
  /** What the entry is called in a list, and its book's name. */
  title: string;
  bookName: string;
  /** In a word: always, a keyword, meaning, another entry, still told, looked further back. */
  how: LoreHow;
  tokens: number;
}

export type LoreHow = "always" | "key" | "meaning" | "other" | "sticky" | "more";

export interface LoreView {
  world: { id: string; name: string };
  books: LoreBook[];
  settings: LoreSettings;
  people: { id: number; name: string; role: "player" | "cast" }[];
  stories: { id: number; title: string }[];
  /**
   * People and stories that were deleted and can still be put back. A book
   * kept for one of them stays kept for them, unseen, and is theirs again
   * when they come back.
   */
  gone: { people: { id: number; name: string }[]; stories: { id: number; title: string }[] };
  /** Whether search by meaning is switched on in Settings. */
  meaningOn: boolean;
  /** What the newest reply of the story played last was told. */
  last: { storyId: number; storyTitle: string; told: LoreTold[]; tokens: number } | null;
}

export interface LoreBookView {
  book: LoreBook;
  entries: LoreEntry[];
  /** What was said when the book came in from a file, if it did. */
  report: LoreReport | null;
}

/** A memory note that touches what an entry says, so a clash between the book and the story can be seen. */
export interface LoreTouch {
  factId: number;
  text: string;
  since: string;
  /** It has ended: the story has shown it is no longer so. */
  ended: boolean;
  storyTitle: string;
}

/**
 * A line under an entry that says what a story has changed since the book was
 * written. The entry's own text is left as it was; the line is newer, and is
 * told with it to every story of the world whose clock has reached `since`.
 */
export interface LoreSince {
  id: number;
  entryId: number;
  text: string;
  /** Story time it became true, as "YYYY-MM-DDTHH:MM" or in words. Empty for a line that holds whenever a story is set. */
  since: string;
  /** The memory note it was taken from, when it was. Such a line follows its note: undone with it, and over when the note has ended. */
  factId: number | null;
  /** The story that showed it, when a note says so. */
  storyTitle: string;
  /**
   * "told": in force. "ended": its note has ended, so the story has moved on
   * again. "undone": its note's reply was undone or the note was removed.
   * "away": the story it came from is deleted for now.
   */
  state: "told" | "ended" | "undone" | "away";
  createdAt: string;
}

export const LORE_SINCE_LIMITS = { text: 600, since: 60, lines: 12 } as const;

/** Trying a line of text against the books without playing anything. */
export interface LoreTryInput {
  text: string;
  /** The story to try it in. Its scene, its people and what it has been told lately all count. null tries it with nobody there. */
  storyId: number | null;
}

export interface LoreTryLine {
  entryId: number;
  bookId: number;
  bookName: string;
  title: string;
  /** Why it would be told, or why it would not, as a sentence. */
  why: string;
  tokens: number;
}

export interface LoreTry {
  told: LoreTryLine[];
  /** Entries that came up and were then held back: chance, a group, a cooldown, no room. */
  held: LoreTryLine[];
  tokens: number;
  budget: number;
  /** Whether meaning was asked too. False when it is off or was not ready. */
  meaning: boolean;
}

// ---- small things both sides need ------------------------------------------------

/**
 * About how many tokens a text takes. Every AI counts its own way and none of
 * them can be asked for free, so this is the usual rule of thumb: four
 * letters to a token. It is only ever used to share out room, never to bill.
 */
export function aboutTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** A keyword written as a pattern, such as /dra(gon|ke)s?/i. Its commas are its own. */
export function isPattern(key: string): boolean {
  return /^\/.+\/[a-z]*$/is.test(key.trim());
}

/** Keywords as a list: trimmed, each once, none empty. */
export function cleanKeys(raw: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const k of raw) {
    const key = typeof k === "string" ? k.trim().slice(0, LORE_LIMITS.key) : "";
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= LORE_LIMITS.keys) break;
  }
  return out;
}

/** Keywords typed as "dragon, the old king, /wyr(m|ms)/i". A pattern keeps the commas inside it. */
export function keysFromText(text: string): string[] {
  const out: string[] = [];
  let open = "";
  for (const part of text.split(",")) {
    if (open) {
      open += `,${part}`;
      if (isPattern(open)) {
        out.push(open.trim());
        open = "";
      }
      continue;
    }
    const piece = part.trim();
    if (piece.startsWith("/") && !isPattern(piece)) {
      open = part;
      continue;
    }
    if (piece) out.push(piece);
  }
  // Never closed: plain words after all.
  if (open) out.push(...open.split(",").map((p) => p.trim()).filter(Boolean));
  return cleanKeys(out);
}

export function keysToText(keys: readonly string[]): string {
  return keys.join(", ");
}

/** A new entry as it starts out. */
export function blankFields(): LoreFields {
  return {
    title: "",
    content: "",
    enabled: true,
    always: false,
    keys: [],
    alsoKeys: [],
    alsoRule: "any",
    byMeaning: false,
    place: "reply",
    order: DEFAULT_ORDER,
    chance: 100,
    known: "all",
    knowerIds: [],
    who: "any",
    whoIds: [],
    whoMissing: [],
    groups: [],
    groupWeight: DEFAULT_GROUP_WEIGHT,
    groupFirst: false,
    groupScoring: null,
    sticky: 0,
    cooldown: 0,
    delay: 0,
    notByOthers: false,
    bringsNoOthers: false,
    onlyByOthers: 0,
    scanDepth: null,
    caseSensitive: null,
    wholeWords: null,
    ignoreBudget: false,
    lookAtPlayer: false,
    lookAtCast: false,
    lookAtWorld: false,
    kinds: [],
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

function whole(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

function maybeWhole(v: unknown, min: number, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
}

const maybeFlag = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

function idList(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<number>();
  for (const x of v) if (typeof x === "number" && Number.isInteger(x) && x > 0) out.add(x);
  return [...out].slice(0, LORE_LIMITS.people);
}

function nameList(v: unknown, max: number, length: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const name = typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, length) : "";
    if (name && !out.includes(name)) out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * An entry's fields made safe, whatever came in. Anything missing or
 * malformed takes the value in `base`, so the same function reads a whole
 * entry and lays a change over one.
 */
export function cleanFields(raw: unknown, base: LoreFields = blankFields()): LoreFields {
  const r = isObj(raw) ? raw : {};
  const has = (k: keyof LoreFields): boolean => k in r;
  const text = (k: "title" | "content", max: number, oneLine: boolean): string => {
    const v = r[k];
    if (typeof v !== "string") return base[k];
    const s = v.replace(/\r\n?/g, "\n");
    return (oneLine ? s.replace(/\s+/g, " ").trim() : s).slice(0, max);
  };
  const flag = (k: keyof LoreFields): boolean => (typeof r[k] === "boolean" ? (r[k] as boolean) : (base[k] as boolean));
  const pick = <T extends string>(k: keyof LoreFields, allowed: readonly T[]): T =>
    typeof r[k] === "string" && (allowed as readonly string[]).includes(r[k] as string) ? (r[k] as T) : (base[k] as T);
  const out: LoreFields = {
    title: text("title", LORE_LIMITS.title, true),
    content: text("content", LORE_LIMITS.content, false),
    enabled: flag("enabled"),
    always: flag("always"),
    keys: has("keys") && Array.isArray(r.keys) ? cleanKeys(r.keys) : base.keys,
    alsoKeys: has("alsoKeys") && Array.isArray(r.alsoKeys) ? cleanKeys(r.alsoKeys) : base.alsoKeys,
    alsoRule: pick("alsoRule", LORE_ALSO_RULES),
    byMeaning: flag("byMeaning"),
    place: pick("place", LORE_PLACES),
    order: has("order") ? whole(r.order, -1_000_000, 1_000_000, base.order) : base.order,
    chance: has("chance") ? whole(r.chance, 0, 100, base.chance) : base.chance,
    known: pick("known", LORE_KNOWN),
    knowerIds: has("knowerIds") ? idList(r.knowerIds) : base.knowerIds,
    who: pick("who", LORE_WHO),
    whoIds: has("whoIds") ? idList(r.whoIds) : base.whoIds,
    whoMissing: has("whoMissing") ? nameList(r.whoMissing, LORE_LIMITS.people, 120) : base.whoMissing,
    groups: has("groups") ? nameList(r.groups, LORE_LIMITS.groups, LORE_LIMITS.group) : base.groups,
    groupWeight: has("groupWeight") ? whole(r.groupWeight, 1, 1_000_000, base.groupWeight) : base.groupWeight,
    groupFirst: flag("groupFirst"),
    groupScoring: has("groupScoring") ? maybeFlag(r.groupScoring) : base.groupScoring,
    sticky: has("sticky") ? whole(r.sticky, 0, 100_000, base.sticky) : base.sticky,
    cooldown: has("cooldown") ? whole(r.cooldown, 0, 100_000, base.cooldown) : base.cooldown,
    delay: has("delay") ? whole(r.delay, 0, 100_000, base.delay) : base.delay,
    notByOthers: flag("notByOthers"),
    bringsNoOthers: flag("bringsNoOthers"),
    onlyByOthers: has("onlyByOthers") ? whole(r.onlyByOthers, 0, 1000, base.onlyByOthers) : base.onlyByOthers,
    scanDepth: has("scanDepth") ? maybeWhole(r.scanDepth, 0, LORE_SETTING_LIMITS.scanDepth) : base.scanDepth,
    caseSensitive: has("caseSensitive") ? maybeFlag(r.caseSensitive) : base.caseSensitive,
    wholeWords: has("wholeWords") ? maybeFlag(r.wholeWords) : base.wholeWords,
    ignoreBudget: flag("ignoreBudget"),
    lookAtPlayer: flag("lookAtPlayer"),
    lookAtCast: flag("lookAtCast"),
    lookAtWorld: flag("lookAtWorld"),
    kinds: has("kinds") && Array.isArray(r.kinds) ? LORE_KINDS.filter((k) => (r.kinds as unknown[]).includes(k)) : base.kinds,
  };
  return out;
}

export function cleanSettings(raw: unknown, base: LoreSettings = DEFAULT_LORE_SETTINGS): LoreSettings {
  const r = isObj(raw) ? raw : {};
  const flag = (k: keyof LoreSettings): boolean => (typeof r[k] === "boolean" ? (r[k] as boolean) : (base[k] as boolean));
  const num = (k: keyof typeof LORE_SETTING_LIMITS, min = 0): number => (k in r ? whole(r[k], min, LORE_SETTING_LIMITS[k], base[k]) : base[k]);
  const out: LoreSettings = {
    scanDepth: num("scanDepth"),
    budget: num("budget"),
    recursive: flag("recursive"),
    maxSteps: num("maxSteps"),
    caseSensitive: flag("caseSensitive"),
    wholeWords: flag("wholeWords"),
    groupScoring: flag("groupScoring"),
    minTold: num("minTold"),
    maxDepth: num("maxDepth"),
    lookAtScene: flag("lookAtScene"),
    meaning: r.meaning === "off" || r.meaning === "marked" || r.meaning === "all" ? r.meaning : base.meaning,
    meaningLines: num("meaningLines"),
    sinceThen: flag("sinceThen"),
  };
  // A limit on rounds and "look further back until enough is told" pull against
  // each other, so it is one or the other: the one just set stays.
  if (out.maxSteps > 0 && out.minTold > 0) {
    if ("maxSteps" in r && !("minTold" in r)) out.minTold = 0;
    else out.maxSteps = 0;
  }
  return out;
}

/** Whether two links are the same place. */
export function sameLink(a: LoreLink, b: LoreLink): boolean {
  return a.kind === b.kind && (a.kind === "world" || (b.kind !== "world" && a.id === b.id));
}

/**
 * What an entry is called in a list: its title, or failing that its first
 * keyword, or the start of what it says.
 */
export function entryName(e: Pick<LoreFields, "title" | "keys" | "content">): string {
  if (e.title.trim()) return e.title.trim();
  if (e.keys[0]) return e.keys[0];
  const start = e.content.replace(/\s+/g, " ").trim();
  return start ? (start.length > 60 ? `${start.slice(0, 57)}...` : start) : "An empty entry";
}

/** In a few words, when an entry is told. */
export function whenTold(e: Pick<LoreFields, "always" | "keys" | "byMeaning" | "onlyByOthers">): string {
  if (e.always) return "Always";
  if (e.onlyByOthers > 0) return "By another entry";
  if (e.keys.length > 0) return "By keyword";
  if (e.byMeaning) return "By meaning";
  return "Never (no keywords)";
}

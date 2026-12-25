// Which lorebook entries the narrator is told for one reply.
//
// This is the whole of the matching, and it asks nobody anything: the
// entries, what was just said, the dice and what the story was told before
// all come in, and a list comes out. So a test can load the dice and say
// exactly what must be told.
//
// It follows how lorebooks are documented to behave where they came from
// (SillyTavern's World Info), because books written for it must read the
// same here: keywords and patterns, a second list that narrows, entries told
// always, chance, groups that compete, entries that stay or rest for some
// messages, entries bringing other entries in, looking further back until
// enough is told, and a limit on how much room it all may take. The code is
// Cerberus's own, written from that description.
//
// The rounds, in order:
//
//   0. Entries that may stay with the world's description are taken first.
//      They are told with every reply to everyone, with nothing left to
//      chance, so that part of the prompt stays the same from reply to
//      reply and is re-read at the cached price.
//   1. "first": what was just said is looked through for each entry's
//      keywords. Entries still staying from an earlier reply and entries
//      told always come in here too.
//   2. "others": the text of what is told so far is looked through as well,
//      so one entry can bring in another. Repeated while it brings in more.
//   3. "further": if fewer entries are told than the world asks for at
//      least, one more message back is looked at, again and again.
//
// In every round: entries that share a group compete and one is kept, then
// each entry left rolls its chance, then it is told if there is room.

import { createContext, Script } from "node:vm";
import type { LoreFields, LoreHow, LoreKind, LorePlace, LoreSettings } from "../../shared/lore.ts";
import { isPattern } from "../../shared/lore.ts";

export interface Candidate {
  id: number;
  bookId: number;
  /** Where it stands among all entries: books in their order, entries in theirs. Settles ties. */
  rank: number;
  fields: LoreFields;
  /** Its keywords as they are looked for: names filled in for {{user}} and {{char}}. */
  keys: string[];
  alsoKeys: string[];
  /** What would be sent, and what other entries are found in. */
  text: string;
  tokens: number;
  /** A line at the top of its text that says it is told whatever its keywords say, or never. */
  force: "on" | "off" | null;
  /** It may stay with the world's description. See `canStayWithWorld`. */
  stable: boolean;
  /** How many messages the story had when it last came up afresh, or null if it never did. */
  lastAt: number | null;
}

export interface MatchInput {
  entries: readonly Candidate[];
  settings: LoreSettings;
  /** The story's last messages, newest first, each with its speaker's name in front. */
  messages: readonly string[];
  /** Where the scene is and who is in it. Counts as said when the world's setting says so. */
  scene: string;
  /** The card of the player's character, of the others in the scene, and what the world and the opening say. */
  player: string;
  cast: string;
  world: string;
  /** How many messages the story has, the player's new one included. */
  count: number;
  kind: LoreKind;
  /** Everyone in the scene, the player's character included. */
  present: readonly number[];
  /** Entries that mean nearly what was just said, already chosen. */
  meaning: ReadonlySet<number>;
  /** A number from 0 up to but not 1. */
  random: () => number;
}

export type HeldWhy = "chance" | "group" | "cooldown" | "delay" | "room" | "slow";

export interface ToldEntry {
  id: number;
  bookId: number;
  how: LoreHow;
  /** Where it goes. "world" only for an entry that may stay there. */
  place: LorePlace;
  tokens: number;
  text: string;
  /** The keyword that brought it in, if one did. */
  key: string | null;
  /** It came up now, and is not only staying from before. Timing counts from here. */
  fresh: boolean;
  order: number;
  rank: number;
}

export interface MatchResult {
  /** In the order they are told within each place: lower order first, so the highest is heard last. */
  told: ToldEntry[];
  /** Entries that came up and were then held back, each once. */
  held: { id: number; bookId: number; why: HeldWhy }[];
  tokens: number;
  rounds: number;
}

type Round = "first" | "others" | "further";

/** However the settings are, a reply is never held up by more rounds than this. */
const MOST_ROUNDS = 250;

/**
 * Nor for longer than this, in thousandths of a second. A book can be made,
 * by accident or on purpose, so that its entries bring each other in for
 * hundreds of rounds over thousands of entries. Past this, what has come up
 * so far is what is told.
 */
export const MOST_MATCH_MS = 1500;

interface Found {
  c: Candidate;
  how: LoreHow;
  key: string | null;
}

// ---- looking for a keyword --------------------------------------------------------

interface Hay {
  raw: string;
  low: string;
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** A key written /like this/i, as a pattern, or null if it is not one that can be read. */
function patternOf(key: string, cache: Map<string, RegExp | null>): RegExp | null {
  const known = cache.get(key);
  if (known !== undefined) return known;
  let made: RegExp | null = null;
  if (isPattern(key)) {
    const trimmed = key.trim();
    const end = trimmed.lastIndexOf("/");
    try {
      // "g" and "y" make a pattern remember where it stopped, which is no use for a yes or no.
      made = new RegExp(trimmed.slice(1, end), trimmed.slice(end + 1).replace(/[gy]/g, ""));
    } catch {
      made = null;
    }
  }
  cache.set(key, made);
  return made;
}

function wholeWordIn(hay: string, needle: string): boolean {
  let from = 0;
  for (;;) {
    const at = hay.indexOf(needle, from);
    if (at < 0) return false;
    const before = at > 0 ? hay[at - 1]! : "";
    const after = at + needle.length < hay.length ? hay[at + needle.length]! : "";
    // A key that itself begins or ends with a sign ("#7", "c++") is its own word there.
    const openEdge = !WORD_CHAR.test(needle[0]!) || !before || !WORD_CHAR.test(before);
    const closeEdge = !WORD_CHAR.test(needle[needle.length - 1]!) || !after || !WORD_CHAR.test(after);
    if (openEdge && closeEdge) return true;
    from = at + 1;
  }
}

// A pattern comes from a file anyone can write, and a pattern can be written
// (by accident as easily as on purpose) so that it takes hours to say no:
// /(a+)+$/ doubles its time with every letter. Nothing else runs while a
// pattern does, so one such key would freeze the whole app before every
// reply. So a pattern is run with a clock on it. One that runs out of time
// counts as not found, is remembered as slow and is not tried again while
// the app is up; the entry it belongs to is shown as held back for that
// reason. Only patterns pay for the clock, which costs about a tenth of a
// thousandth of a second a time; plain keywords never come here.

/** How long one pattern may take on one text, in thousandths of a second. */
export const PATTERN_MS = 50;
/** Once this many patterns have run out of time within SLOW_WINDOW_MS, no pattern not yet known to be quick is tried until the window has passed. */
const MOST_SLOW = 6;
const SLOW_WINDOW_MS = 5000;
const MOST_SLOW_KEPT = 5000;

const box: { re: RegExp | null; text: string } = { re: null, text: "" };
const boxContext = createContext(box);
const boxTest = new Script("re.test(text)");
const slowKeys = new Set<string>();
let slowAt: number[] = [];

/** Whether a key is a pattern that ran out of time and is no longer tried. */
export function isSlowKey(key: string): boolean {
  return slowKeys.has(key);
}

/** Forget which patterns were slow. For tests, and for when the books change under them. */
export function forgetSlowKeys(): void {
  slowKeys.clear();
  slowAt = [];
}

function patternFound(key: string, pattern: RegExp, text: string): boolean {
  if (slowKeys.has(key)) return false;
  const now = performance.now();
  if (slowAt.length >= MOST_SLOW) {
    slowAt = slowAt.filter((at) => now - at < SLOW_WINDOW_MS);
    // Too many have just run out of time: a file full of such patterns must not add up to a long wait either.
    if (slowAt.length >= MOST_SLOW) return false;
  }
  box.re = pattern;
  box.text = text;
  try {
    return boxTest.runInContext(boxContext, { timeout: PATTERN_MS }) === true;
  } catch {
    if (slowKeys.size >= MOST_SLOW_KEPT) slowKeys.clear();
    slowKeys.add(key);
    slowAt.push(performance.now());
    return false;
  } finally {
    box.re = null;
    box.text = "";
  }
}

/** Whether one keyword is in what was said. */
export function keyIn(
  key: string,
  hay: Hay,
  caseSensitive: boolean,
  wholeWords: boolean,
  cache: Map<string, RegExp | null> = new Map(),
): boolean {
  const pattern = patternOf(key, cache);
  if (pattern) return patternFound(key, pattern, hay.raw);
  const needle = caseSensitive ? key.trim() : key.trim().toLowerCase();
  if (!needle) return false;
  const text = caseSensitive ? hay.raw : hay.low;
  // Whole words are asked only of a single word. A key of several words is found as written.
  if (wholeWords && !/\s/.test(needle)) return wholeWordIn(text, needle);
  return text.includes(needle);
}

// ---- small questions about one entry ---------------------------------------------

/**
 * Whether an entry may stay with the world's description at the top of the
 * prompt. That part must read the same from reply to reply, so the entry
 * has to be told every time, to everyone, in every kind of reply, with no
 * dice, no group and no timing of its own.
 */
export function canStayWithWorld(
  f: LoreFields,
  about: { personOnly: boolean; varies: boolean; force: "on" | "off" | null },
): boolean {
  return (
    f.enabled &&
    f.always &&
    f.place === "world" &&
    f.chance >= 100 &&
    f.sticky === 0 &&
    f.cooldown === 0 &&
    f.delay === 0 &&
    f.who === "any" &&
    f.kinds.length === 0 &&
    f.known !== "some" &&
    f.groups.length === 0 &&
    f.onlyByOthers === 0 &&
    !about.personOnly &&
    !about.varies &&
    about.force !== "off"
  );
}

/** Whether an entry is still staying, or resting, from the last time it came up. */
export function timingOf(f: LoreFields, lastAt: number | null, count: number): { staying: boolean; resting: boolean } {
  if (lastAt === null || count <= lastAt) return { staying: false, resting: false };
  const since = count - lastAt;
  const staying = f.sticky > 0 && since <= f.sticky;
  const resting = !staying && f.cooldown > 0 && since <= f.sticky + f.cooldown;
  return { staying, resting };
}

/** How many of the last messages the matching may want to look at. */
export function messagesNeeded(entries: readonly Candidate[], settings: LoreSettings, storyLength: number): number {
  let most = settings.scanDepth;
  for (const c of entries) if (c.fields.scanDepth !== null && c.fields.scanDepth > most) most = c.fields.scanDepth;
  if (settings.minTold > 0) most = settings.maxDepth > 0 ? Math.max(most, settings.maxDepth) : storyLength;
  return Math.min(most, storyLength);
}

// ---- the matching ------------------------------------------------------------------

export function matchLore(input: MatchInput): MatchResult {
  const { settings, count, kind } = input;
  const present = new Set(input.present);
  const patterns = new Map<string, RegExp | null>();

  const told = new Map<number, ToldEntry>();
  const toldGroups = new Set<string>();
  /** Out for this reply: lost a group, failed its chance, found no room. */
  const out = new Set<number>();
  const held = new Map<number, { id: number; bookId: number; why: HeldWhy }>();
  let used = 0;
  let full = false;
  /** The text of what is told so far that may bring other entries in. */
  let othersText = "";
  /** Whether that text grew since it was last looked through. */
  let othersNew = false;

  const hold = (c: Candidate, why: HeldWhy): void => {
    if (!held.has(c.id)) held.set(c.id, { id: c.id, bookId: c.bookId, why });
  };

  const tell = (c: Candidate, how: LoreHow, key: string | null): boolean => {
    const f = c.fields;
    if (settings.budget > 0 && !f.ignoreBudget) {
      if (full || used + c.tokens > settings.budget) {
        // Once one entry finds no room, nothing behind it in line is squeezed in ahead of it.
        full = true;
        out.add(c.id);
        hold(c, "room");
        return false;
      }
    }
    used += c.tokens;
    told.set(c.id, {
      id: c.id,
      bookId: c.bookId,
      how,
      place: c.stable ? "world" : f.place === "world" ? "reply" : f.place,
      tokens: c.tokens,
      text: c.text,
      key,
      fresh: how !== "sticky",
      order: f.order,
      rank: c.rank,
    });
    held.delete(c.id);
    for (const g of f.groups) toldGroups.add(g);
    if (!f.bringsNoOthers && c.text.trim()) {
      othersText += `\n${c.text}`;
      othersNew = true;
    }
    return true;
  };

  const byOrder = (a: Candidate, b: Candidate): number => b.fields.order - a.fields.order || a.rank - b.rank;

  // Round 0: what stays with the world's description.
  for (const c of input.entries.filter((e) => e.stable).sort(byOrder)) tell(c, "always", null);

  // The levels of "only another entry can bring it in", lowest first.
  const levels = [...new Set(input.entries.map((c) => c.fields.onlyByOthers).filter((n) => n > 0))].sort((a, b) => a - b);
  let level = levels.shift() ?? 0;

  let round: Round | null = "first";
  let rounds = 0;
  /** How many more messages back the "further" rounds have gone. */
  let further = 0;
  let hays = new Map<string, Hay>();

  const hayFor = (c: Candidate, now: Round): Hay => {
    const f = c.fields;
    const depth = (f.scanDepth ?? settings.scanDepth) + further;
    const withOthers = now === "others" && othersText !== "";
    const which = `${depth}|${f.lookAtPlayer ? 1 : 0}${f.lookAtCast ? 1 : 0}${f.lookAtWorld ? 1 : 0}${withOthers ? 1 : 0}`;
    const known = hays.get(which);
    if (known) return known;
    const parts: string[] = depth > 0 ? input.messages.slice(0, depth) : [];
    if (settings.lookAtScene && input.scene) parts.push(input.scene);
    if (f.lookAtPlayer && input.player) parts.push(input.player);
    if (f.lookAtCast && input.cast) parts.push(input.cast);
    if (f.lookAtWorld && input.world) parts.push(input.world);
    if (withOthers) parts.push(othersText);
    const raw = parts.join("\n");
    const hay = { raw, low: raw.toLowerCase() };
    hays.set(which, hay);
    return hay;
  };

  const caseOf = (f: LoreFields): boolean => f.caseSensitive ?? settings.caseSensitive;
  const wordsOf = (f: LoreFields): boolean => f.wholeWords ?? settings.wholeWords;

  /** The second list's say. `byMeaning` asks only the rules that keep an entry out. */
  const alsoAllows = (c: Candidate, hay: Hay, byMeaning: boolean): boolean => {
    const f = c.fields;
    if (c.alsoKeys.length === 0) return true;
    const hit = (k: string): boolean => keyIn(k, hay, caseOf(f), wordsOf(f), patterns);
    switch (f.alsoRule) {
      case "any":
        return byMeaning || c.alsoKeys.some(hit);
      case "all":
        return byMeaning || c.alsoKeys.every(hit);
      case "none":
        return !c.alsoKeys.some(hit);
      case "notAll":
        return !c.alsoKeys.every(hit);
    }
  };

  /** The first of its keywords that is in what was said, with the second list's leave. */
  const keyFound = (c: Candidate, hay: Hay): string | null => {
    const f = c.fields;
    const first = c.keys.find((k) => keyIn(k, hay, caseOf(f), wordsOf(f), patterns));
    if (first === undefined) return null;
    return alsoAllows(c, hay, false) ? first : null;
  };

  /** How many of its keywords are in what was said: what a group that scores goes by. */
  const scoreOf = (c: Candidate, now: Round): number => {
    const f = c.fields;
    const hay = hayFor(c, now);
    const hit = (k: string): boolean => keyIn(k, hay, caseOf(f), wordsOf(f), patterns);
    let score = c.keys.filter(hit).length;
    if (c.alsoKeys.length > 0) {
      if (f.alsoRule === "any") score += c.alsoKeys.filter(hit).length;
      else if (f.alsoRule === "all" && c.alsoKeys.every(hit)) score += c.alsoKeys.length;
    }
    return score;
  };

  const whoAllows = (f: LoreFields): boolean => {
    if (f.who === "any") return true;
    const here = f.whoIds.some((id) => present.has(id));
    if (f.who === "only") {
      // Told only for people who are nobody in this world: never, since none of them can be here.
      if (f.whoIds.length === 0) return f.whoMissing.length === 0;
      return here;
    }
    return !here;
  };

  const giveUpAt = performance.now() + MOST_MATCH_MS;
  while (round !== null && rounds < MOST_ROUNDS) {
    if (settings.maxSteps > 0 && settings.minTold === 0 && rounds >= settings.maxSteps) break;
    // The first round is always run. After it, the clock decides whether there is time for another.
    if (rounds > 0 && performance.now() > giveUpAt) break;
    rounds++;
    const now: Round = round;
    hays = new Map();
    othersNew = false;

    // 1. Which entries come up.
    const found: Found[] = [];
    for (const c of input.entries) {
      if (told.has(c.id) || out.has(c.id)) continue;
      const f = c.fields;
      if (!f.enabled || c.force === "off") continue;
      if (f.kinds.length > 0 && !f.kinds.includes(kind)) continue;
      if (!whoAllows(f)) continue;

      const { staying, resting } = timingOf(f, c.lastAt, count);
      if (!staying) {
        if (f.onlyByOthers > 0 && !(now === "others" && f.onlyByOthers <= level)) continue;
        if (f.notByOthers && now === "others") continue;
      }

      let got: Found | null = null;
      if (staying) got = { c, how: "sticky", key: null };
      else if (f.always || c.force === "on") got = { c, how: "always", key: null };
      else {
        const hay = hayFor(c, now);
        const key = c.keys.length > 0 ? keyFound(c, hay) : null;
        if (key !== null) got = { c, how: now === "first" ? "key" : now === "others" ? "other" : "more", key };
        else if (now === "first" && input.meaning.has(c.id) && alsoAllows(c, hay, true)) got = { c, how: "meaning", key: null };
      }
      if (!got) continue;

      // It came up. Its own timing can still keep it back.
      if (!staying && count < f.delay) {
        hold(c, "delay");
        continue;
      }
      if (resting) {
        hold(c, "cooldown");
        continue;
      }
      found.push(got);
    }

    // 2. Groups: of the entries that came up together, each group keeps one.
    const alive = new Set(found.map((x) => x.c.id));
    const drop = (x: Found): void => {
      alive.delete(x.c.id);
      out.add(x.c.id);
      hold(x.c, "group");
    };
    const groups = new Map<string, Found[]>();
    for (const x of found) {
      for (const g of x.c.fields.groups) {
        const list = groups.get(g);
        if (list) list.push(x);
        else groups.set(g, [x]);
      }
    }
    for (const [name, everyone] of groups) {
      let members = everyone.filter((x) => alive.has(x.c.id));
      if (members.length === 0) continue;
      if (toldGroups.has(name)) {
        // One of this group is told already. It stays the only one.
        members.forEach(drop);
        continue;
      }
      if (members.length < 2) continue;
      const staying = members.filter((x) => x.how === "sticky");
      if (staying.length > 0) {
        // An entry still staying from before keeps its place over newcomers.
        members.filter((x) => x.how !== "sticky").forEach(drop);
        continue;
      }
      // Scoring: an entry that asks for it goes out if another found more of its keywords.
      const scores = new Map(members.map((x) => [x.c.id, scoreOf(x.c, now)]));
      const best = Math.max(...scores.values());
      for (const x of members) {
        const scoring = x.c.fields.groupScoring ?? settings.groupScoring;
        if (scoring && (scores.get(x.c.id) ?? 0) < best) drop(x);
      }
      members = members.filter((x) => alive.has(x.c.id));
      if (members.length < 2) continue;
      // An entry marked to go first wins with no dice: the highest order among them.
      const firsts = members.filter((x) => x.c.fields.groupFirst);
      let winner: Found;
      if (firsts.length > 0) {
        winner = [...firsts].sort((a, b) => byOrder(a.c, b.c))[0]!;
      } else {
        const total = members.reduce((sum, x) => sum + Math.max(1, x.c.fields.groupWeight), 0);
        let roll = input.random() * total;
        winner = members[members.length - 1]!;
        for (const x of members) {
          roll -= Math.max(1, x.c.fields.groupWeight);
          if (roll < 0) {
            winner = x;
            break;
          }
        }
      }
      for (const x of members) if (x !== winner) drop(x);
    }

    // 3. In line for the room: what is staying, what is told always, then the highest order.
    const line = found
      .filter((x) => alive.has(x.c.id))
      .sort((a, b) => {
        const weight = (x: Found): number => (x.how === "sticky" ? 0 : x.how === "always" ? 1 : 2);
        return weight(a) - weight(b) || byOrder(a.c, b.c);
      });
    for (const x of line) {
      const f = x.c.fields;
      // 4. Chance. An entry that is staying was already rolled when it came up.
      if (x.how !== "sticky" && f.chance < 100 && input.random() * 100 >= f.chance) {
        out.add(x.c.id);
        hold(x.c, "chance");
        continue;
      }
      tell(x.c, x.how, x.key);
    }

    // 5. What comes next.
    let next: Round | null = null;
    if (settings.recursive) {
      if (othersNew && othersText !== "") next = "others";
      else if (now === "first" && othersText !== "") next = "others";
      else if (levels.length > 0) {
        // Nothing more at this level: let the next level of "only by another entry" be looked at.
        level = levels.shift()!;
        next = "others";
      }
    }
    if (next === null && settings.minTold > 0 && told.size < settings.minTold) {
      const reach = settings.scanDepth + further;
      const end = settings.maxDepth > 0 ? Math.min(settings.maxDepth, input.messages.length) : input.messages.length;
      if (reach < end) {
        further++;
        next = "further";
      }
    }
    round = next;
  }

  // An entry that did not come up, and has a pattern that was given up on, says so.
  for (const c of input.entries) {
    if (told.has(c.id) || held.has(c.id)) continue;
    if (c.keys.some(isSlowKey) || c.alsoKeys.some(isSlowKey)) hold(c, "slow");
  }

  const places: LorePlace[] = ["world", "reply", "last"];
  const list = [...told.values()].sort(
    (a, b) => places.indexOf(a.place) - places.indexOf(b.place) || a.order - b.order || a.rank - b.rank,
  );
  return { told: list, held: [...held.values()], tokens: used, rounds };
}

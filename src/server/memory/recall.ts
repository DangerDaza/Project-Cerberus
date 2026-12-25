// Chooses which facts the narrator is reminded of for one reply.
//
// No AI is involved. A fact earns its place by being pinned, by sharing words
// with what was just said (uncommon words count for more), or by being about
// someone who is present or the place the scene is in. A fact's words are its
// own, the names it is about, and the words it is "found by": what someone
// might say when asking about it. Those were written by the note-taker when it
// took the note, because a question rarely uses the words of its answer. (In
// the second test with a real AI, "what work did he do before he retired"
// shared nothing but a name with "was a signalman on the railway", and the
// note came 62nd.) What was just said
// counts for most: a story about the same few people soon has more facts about
// them than fit, and the ones that bear on this moment must not be crowded out.
// What came just before it counts for a little, and only up to a limit. A real
// narrator's reply is long and shares words with a great many notes, and if it
// had an equal say the notes about the last thing talked about would push out
// the note that answers the question just asked. (They did, in the first test
// with a real AI.) Facts whose own message the narrator is about to reread
// anyway are left out, so nothing is said twice.
//
// Words are not the whole of it. When search by meaning is switched on, the
// caller also says how close each note's meaning is to what was just said
// (meaning.ts). The word search still chooses first and is not changed by
// it. A few more notes that it passed over, and that stand out by meaning,
// are then added on top. With nothing said about meaning the result is
// exactly what it always was.

import { isLater } from "../../shared/time.ts";
import type { Fact } from "../../shared/types.ts";
import { MEANING_RULE, standingOut, type MeaningRule } from "./meaning.ts";
import { words } from "./words.ts";

/** How many notes the narrator is handed for one reply. */
export const MEMORY_LINES = 40;
/** How many lines of the record the note-taker is shown beside a passage. */
export const ON_RECORD_LIMIT = 40;
/** How many of those are chosen by the player's own words alone. */
const ON_RECORD_BY_PLAYER = 16;

export interface RecallInput {
  /** Facts that count right now. Ended and removed ones are skipped here. */
  facts: Fact[];
  storyId: number;
  presentIds: number[];
  place: string;
  /** Where the story's clock stands, so a story set earlier is not told the future. */
  storyTime: string;
  /** What was just said: the newest message, and any private note sent with it. */
  recentText: string;
  /** What came just before it. It counts for less: it says what the talk was about, not what is asked now. */
  contextText?: string;
  /** Messages the narrator will reread word for word in this prompt. */
  inViewMessageIds: ReadonlySet<number>;
  limit: number;
  /**
   * How close each note's meaning is to what was just said, by the note's
   * number. Left out when search by meaning is off or not ready: then only
   * words choose. A note that is not in it is simply never added by meaning.
   */
  meaning?: ReadonlyMap<number, number> | null;
  /** How many notes meaning may add and how far they must stand out. The app's own rule unless a test says otherwise. */
  meaningRule?: MeaningRule;
}

export interface Recalled {
  fact: Fact;
  score: number;
  /** What put it among the notes handed over. */
  by: "words" | "meaning";
}

/** How rare each word is across the facts: rare words say more about relevance. */
function rarity(factWords: Map<number, Set<string>>): Map<string, number> {
  const seen = new Map<string, number>();
  for (const set of factWords.values()) for (const w of set) seen.set(w, (seen.get(w) ?? 0) + 1);
  const n = Math.max(1, factWords.size);
  const out = new Map<string, number>();
  // Never less than a half, so one shared word is enough when little is on record yet.
  for (const [w, count] of seen) out.set(w, 0.5 + Math.log(1 + n / count));
  return out;
}

/** How much a word from the message before counts, next to a word from the newest one. */
const CONTEXT_SHARE = 0.3;
/** The most the message before can add in all: about one uncommon word of the newest message. */
const CONTEXT_LIMIT = 3;

export function recall(input: RecallInput): Recalled[] {
  const present = new Set(input.presentIds);
  const candidates = input.facts.filter((f) => {
    if (!f.live || f.removed || f.ended) return false;
    if (f.pinned) return true;
    if (f.source?.messageId != null && input.inViewMessageIds.has(f.source.messageId)) return false;
    const fromHere = f.source === null || f.source.storyId === input.storyId;
    if (!fromHere) {
      // Another story's fact reaches this one only through someone who was there.
      if (!f.knowerIds.some((id) => present.has(id))) return false;
      if (isLater(f.since, input.storyTime)) return false;
    }
    return true;
  });
  if (candidates.length === 0) return [];

  const factWords = new Map<number, Set<string>>();
  for (const f of candidates) factWords.set(f.id, new Set(words(`${f.text} ${f.about.join(" ")} ${f.foundBy.join(" ")}`)));
  const weight = rarity(factWords);
  const recent = new Set(words(input.recentText));
  const before = new Set(words(input.contextText ?? ""));
  const placeWords = new Set(words(input.place));

  const scored: Recalled[] = [];
  const byId = new Map(candidates.map((f) => [f.id, f]));
  for (const f of candidates) {
    const mine = factWords.get(f.id)!;
    let score = 0;
    let shared = 0;
    let sharedBefore = 0;
    for (const w of mine) {
      if (recent.has(w)) shared += weight.get(w) ?? 0;
      else if (before.has(w)) sharedBefore += weight.get(w) ?? 0;
    }
    score += 2 * (shared + Math.min(CONTEXT_LIMIT, CONTEXT_SHARE * sharedBefore));
    score += Math.min(3, 1.5 * f.aboutIds.filter((id) => present.has(id)).length);
    if (f.knowerIds.some((id) => present.has(id))) score += 0.5;
    if (placeWords.size > 0 && [...placeWords].every((w) => mine.has(w))) score += 1.5;
    if (f.pinned || score >= 1.5) scored.push({ fact: f, score, by: "words" });
  }

  // Pinned ones first, then the strongest, when choosing. Then in the order they happened, for reading.
  scored.sort((a, b) => Number(b.fact.pinned) - Number(a.fact.pinned) || b.score - a.score || b.fact.id - a.fact.id);
  const chosen = scored.slice(0, input.limit);

  // What the words passed over and the meaning points at. These are added
  // beyond the limit, so no note the words chose ever gives up its place.
  if (input.meaning && input.meaning.size > 0) {
    const among = new Map<number, number>();
    for (const f of candidates) {
      const c = input.meaning.get(f.id);
      if (c !== undefined) among.set(f.id, c);
    }
    const taken = new Set(chosen.map((r) => r.fact.id));
    for (const id of standingOut(among, taken, input.meaningRule ?? MEANING_RULE)) {
      chosen.push({ fact: byId.get(id)!, score: among.get(id) ?? 0, by: "meaning" });
    }
  }
  return chosen.sort((a, b) => a.fact.id - b.fact.id);
}

/**
 * The part of the record the note-taker is shown beside a passage, so it can say
 * which older facts the passage has ended and avoid writing one twice.
 *
 * It is chosen twice over: once by the player's own words, once by the whole
 * passage. The narrator's reply is many times longer than the player's message
 * and shares words with a great many notes. Chosen by the passage alone, the
 * note that the player has just made untrue ("my van is parked behind the
 * chapel", against an old note that it is on Mill Lane) came 83rd in the first
 * test with a real AI, was never shown, and so was never ended.
 */
export function recallForNotes(input: Omit<RecallInput, "recentText" | "contextText" | "inViewMessageIds" | "limit"> & { playerText: string; passageText: string }): Fact[] {
  const base = { ...input, inViewMessageIds: new Set<number>() };
  const byPlayer = input.playerText.trim() ? recall({ ...base, recentText: input.playerText, limit: ON_RECORD_BY_PLAYER }) : [];
  const picked = new Map(byPlayer.map((r) => [r.fact.id, r.fact]));
  for (const r of recall({ ...base, recentText: input.passageText, limit: Number.MAX_SAFE_INTEGER }).sort(
    (a, b) => Number(b.fact.pinned) - Number(a.fact.pinned) || b.score - a.score || b.fact.id - a.fact.id,
  )) {
    if (picked.size >= ON_RECORD_LIMIT) break;
    picked.set(r.fact.id, r.fact);
  }
  return [...picked.values()].sort((a, b) => a.id - b.id);
}

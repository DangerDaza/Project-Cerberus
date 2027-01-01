// A reply that opens by handing the player's own words back as a question
// ("The harbor?") has that opening cut before anyone sees it.
//
// Only the very beginning is looked at, and only a question is cut, and only
// when nearly all it says was in the player's message. A question that asks
// for something ("Which harbor?", "Is the harbor far?") is a question and
// stays. What is cut is kept in the prompt log, because code can be wrong:
// someone hard of hearing really would ask.

import { words } from "../memory/words.ts";

export interface EchoCut {
  text: string;
  /** What was cut, in order. */
  cuts: string[];
  /** False while more of the reply is needed before it can be told. */
  settled: boolean;
}

/** How much of a question has to be the player's own words. */
const MOSTLY = 0.6;
/** One opening can hold several echoes in a row ("The harbor? Tonight?"). */
const MOST_CUTS = 3;
/** A first sentence longer than this is no echo, and is not waited for. */
const LONGEST = 240;
/** "she asks, setting down the cup" goes with the question. Longer than this it is a sentence worth keeping, and then the question stays too. */
const LONGEST_ASIDE = 12;

/** Words that ask for something new. */
const ASKS = new Set("what which who whom whose where when why how".split(" "));
/** A question that begins with one of these is a real one. */
const OPENS = new Set("do does did is are was were am have has had can could will would shall should may might must don doesn didn isn aren wasn weren haven hasn hadn won wouldn couldn shouldn".split(" "));
const LEADS = new Set("and so but oh ah well then hm hmm".split(" "));
const SAYS = /^(?:\p{Lu}[\p{L}'’-]*(?:\s\p{Lu}[\p{L}'’-]*)?)\s(?:asks?|says?|repeats?|echoes|murmurs?|mutters?|asked|said|repeated|echoed|murmured|muttered)\b/u;

const plain = (text: string): string[] => text.toLowerCase().normalize("NFKD").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Whether a question only hands back what was said. */
export function isEcho(question: string, said: string): boolean {
  const its = [...new Set(words(question))];
  if (its.length === 0) return false;
  const theirs = new Set(words(said));
  if (its.filter((w) => theirs.has(w)).length / its.length < MOSTLY) return false;
  const spoken = new Set(plain(said));
  const raw = plain(question);
  if (raw.some((w) => ASKS.has(w) && !spoken.has(w))) return false;
  const first = raw.find((w) => !LEADS.has(w));
  return !(first && OPENS.has(first) && !spoken.has(first));
}

type Look = { cut: string; text: string } | "none" | "more";

const hasWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text.replace(/<[^>]*>?/g, " ").replace(/^\s*\[[^\]]*\]?/, " "));

/** Looks for one echo at the very beginning. */
function look(text: string, said: string, done: boolean): Look {
  const wait: Look = done ? "none" : "more";
  const open = /^\s*/.exec(text)![0].length;
  if (text.length === open) return wait;
  if (text[open] === "[" && !text.includes("]", open)) return text.length - open > 80 ? "none" : wait;
  const lead = /^\s*(?:\[[^\]\n]*\][ \t]*)?/.exec(text)![0];
  const rest = text.slice(lead.length);
  if (!rest) return wait;
  const quoted = /^["\u201c]/.test(rest);
  const ends = /[.!?\u2026\n]+/.exec(rest);
  if (!ends) return rest.length > LONGEST ? "none" : wait;
  if (!ends[0].includes("?") || ends.index > LONGEST) return "none";
  // The end of the sentence may still be arriving: "?" and then "!".
  const at = ends.index + ends[0].trimEnd().length;
  const question = rest.slice(0, at);
  if (!isEcho(question, said)) return "none";
  const after = rest.slice(at);
  if (!after && !done) return "more";

  const cutTo = (kept: string, cut: string): Look => (hasWords(kept) ? { cut: cut.trim(), text: kept } : wait);

  if (!quoted || !/^["\u201d]/.test(after)) {
    // More is said in the same breath.
    if (after && !/^\s/.test(after)) return "none";
    const goesOn = after.replace(/^[ \t]+/, "");
    if (!goesOn) return wait;
    if (/^\s/.test(goesOn)) return quoted ? "none" : cutTo(goesOn.trimStart(), lead + question);
    return cutTo(`${lead}${quoted ? rest[0] : ""}${goesOn}`, question.replace(/^["\u201c]/, ""));
  }

  const closed = after.slice(1);
  const spoken = `${question}${after[0]}`;
  if (!closed.trim()) return closed.includes("\n") || done ? wait : "more";
  // The question was a paragraph of its own.
  if (/^[ \t]*\n/.test(closed)) return cutTo(closed.trimStart(), lead + spoken);
  const aside = closed.trimStart();
  const named = SAYS.test(aside);
  // A name may still be on its way to "asks".
  if (!done && !named && /^\p{Lu}[\p{L}'’-]*(?:\s[\p{L}'’-]*){0,2}$/u.test(aside)) return "more";
  if (!named && !/^(?:\p{Ll}|(?:He|She|They)\s(?:asks?|says?|repeats?|echoes|asked|said|repeated|echoed)\b)/u.test(aside)) return cutTo(lead + aside, spoken);
  // "she asks" belongs to the question and goes with it.
  const stops = /["\u201c]|[.!?\u2026]+(?=\s|$)|\n/.exec(aside);
  if (!stops) return aside.length > LONGEST ? "none" : wait;
  const through = /["\u201c\n]/.test(stops[0]) ? stops.index : stops.index + stops[0].length;
  const words = aside.slice(0, through);
  if (words.trim().split(/\s+/).length > LONGEST_ASIDE) return "none";
  const kept = aside.slice(through);
  if (!kept.trim()) return wait;
  return cutTo(/^[ \t]*\n/.test(kept) ? kept.trimStart() : lead + kept.trimStart(), `${spoken} ${words}`);
}

/**
 * Takes an echo of `said` off the beginning of a reply. While a reply is still
 * arriving (`done` is false) the answer may be that it can't be told yet, and
 * then nothing of it should be shown.
 */
export function cutEcho(reply: string, said: string, done = true): EchoCut {
  const cuts: string[] = [];
  let text = reply;
  while (said.trim() && cuts.length < MOST_CUTS) {
    const found = look(text, said, done);
    if (found === "more") return { text, cuts, settled: false };
    if (found === "none") break;
    cuts.push(found.cut);
    text = found.text;
  }
  return { text, cuts, settled: true };
}

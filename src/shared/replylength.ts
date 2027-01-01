// How long a reply should be: a range of words, asked for in the prompt and
// never enforced by cutting. Only a reply that runs far past it is stopped.

export interface WordRange {
  minWords: number;
  maxWords: number;
}

export const WORDS_LOWEST = 20;
export const WORDS_HIGHEST = 1000;
export const WORDS_STEP = 10;
export const USUAL_RANGE: WordRange = { minWords: 120, maxWords: 220 };

/** What the three lengths of before stood for. */
const FROM_BEFORE: Record<string, WordRange> = {
  short: { minWords: 40, maxWords: 90 },
  medium: USUAL_RANGE,
  long: { minWords: 250, maxWords: 450 },
};

/** A paragraph of this kind of story, in words. */
const A_PARAGRAPH = 60;
/** A reply this many times as long as the most that was asked for has run away. */
const RUNAWAY = 3;
/** Below this nothing has run away, however short a reply was asked for. */
const RUNAWAY_FLOOR = 600;

const whole = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(WORDS_HIGHEST, Math.max(WORDS_LOWEST, Math.round(v))) : null;

/** A range out of what was saved or sent: the numbers, or the word an earlier version kept. */
export function rangeFrom(raw: { minWords?: unknown; maxWords?: unknown; replyLength?: unknown }): WordRange {
  const before = typeof raw.replyLength === "string" && Object.hasOwn(FROM_BEFORE, raw.replyLength) ? FROM_BEFORE[raw.replyLength]! : USUAL_RANGE;
  const min = whole(raw.minWords);
  const max = whole(raw.maxWords);
  if (min === null && max === null) return { ...before };
  const a = min ?? Math.min(before.minWords, max!);
  const b = max ?? Math.max(before.maxWords, a);
  return { minWords: Math.min(a, b), maxWords: Math.max(a, b) };
}

/** About how many paragraphs fit the range. */
export const paragraphsFor = (r: WordRange): number => Math.max(1, Math.round((r.minWords + r.maxWords) / 2 / A_PARAGRAPH));

/** What the narrator is told about length. */
export function lengthLine(r: WordRange): string {
  const n = paragraphsFor(r);
  const words = r.minWords === r.maxWords ? `about ${r.maxWords}` : `${r.minWords} to ${r.maxWords}`;
  return `Write ${words} words, in about ${n === 1 ? "one paragraph" : `${n} paragraphs`}.`;
}

/** The number of words at which a reply is stopped as a runaway. */
export const runawayAt = (r: WordRange): number => Math.max(RUNAWAY_FLOOR, r.maxWords * RUNAWAY);

/** Whether a reply has run away. Cheap enough to ask of every piece as it comes. */
export function ranAway(text: string, r: WordRange): boolean {
  const most = runawayAt(r);
  return text.length > most * 2 && text.trim().split(/\s+/).length > most;
}

/** A text up to its last finished sentence, or as it is when it has none. */
export function toLastSentence(text: string): string {
  const end = /^[\s\S]*[.!?\u2026]["\u201d')\]]*(?=\s|$)/.exec(text);
  return end ? end[0] : text;
}

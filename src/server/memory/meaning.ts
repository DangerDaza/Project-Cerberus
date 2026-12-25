// Comparing texts by what they mean. No AI is asked anything in here and
// nothing is read from disk: it is arithmetic on fingerprints that were made
// elsewhere (see embedder.ts), so every choice can be tested exactly.
//
// A fingerprint is a list of a few hundred numbers that a small model makes
// from a text. Two texts that mean nearly the same get nearly the same
// numbers, whatever words they use. "What work did he do before he retired"
// and "was a signalman on the railway" share no word and still come out
// close. That is all search by meaning is: the note whose fingerprint lies
// closest to the fingerprint of what was just said.
//
// It never replaces the word search (recall.ts). The word search chooses
// first, exactly as it always has. Then a few more places may go to notes
// that the word search passed over and that stand out by meaning. So turning
// it on can add a note to what the narrator is handed and can never take one
// away.

/** A fingerprint brought to length one, so that how alike two of them are is a plain sum. */
export function unit(v: ArrayLike<number>): Float32Array {
  const out = new Float32Array(v.length);
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i]! * v[i]!;
  const length = Math.sqrt(sum);
  if (!(length > 0) || !Number.isFinite(length)) return out;
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / length;
  return out;
}

/** How alike two fingerprints of length one are: 1 the same, 0 unrelated. Different sizes are never alike. */
export function alike(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return Number.isFinite(sum) ? sum : 0;
}

/** How many more places notes found by meaning alone may take, beyond those the word search fills. */
export const MEANING_LINES = 6;

/**
 * How far above the ordinary a note has to stand to be taken by meaning:
 * this many times the usual spread above the average closeness of all the
 * notes to what was just said.
 *
 * A fixed closeness would not do. Every model has a scale of its own (with one
 * model unrelated texts sit at 0.1, with another at 0.6), and a question full
 * of names is close to every note about those people. What says "this note
 * answers the question" is that it is much closer than the notes around it.
 */
export const MEANING_STANDS_OUT = 1.5;

export interface MeaningRule {
  /** The most notes that may be added by meaning. */
  lines: number;
  /** How many spreads above the average a note must be. */
  standsOut: number;
}

export const MEANING_RULE: MeaningRule = { lines: MEANING_LINES, standsOut: MEANING_STANDS_OUT };

/** The most notes the search box on the Memory page shows as close in meaning. It can afford more than a reply can. */
export const SEARCH_LINES = 12;

/**
 * Of the notes the word search did not choose, the ones that stand out by
 * meaning, closest first.
 *
 * `closeness` holds every note that could have been chosen, chosen or not,
 * because standing out is judged against all of them.
 */
export function standingOut(closeness: ReadonlyMap<number, number>, alreadyChosen: ReadonlySet<number>, rule: MeaningRule = MEANING_RULE): number[] {
  if (rule.lines <= 0 || closeness.size < 2) return [];
  let sum = 0;
  for (const c of closeness.values()) sum += c;
  const mean = sum / closeness.size;
  let squares = 0;
  for (const c of closeness.values()) squares += (c - mean) * (c - mean);
  const spread = Math.sqrt(squares / closeness.size);
  // Every note equally close: nothing stands out.
  if (!(spread > 1e-6)) return [];
  const bar = mean + rule.standsOut * spread;
  return [...closeness.entries()]
    .filter(([id, c]) => c >= bar && !alreadyChosen.has(id))
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])
    .slice(0, rule.lines)
    .map(([id]) => id);
}

// Small helpers for comparing text by its words. No AI and no database: the
// same input always gives the same answer, so recall can be tested exactly.

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have he her hers him his how i if in into is it its " +
    "just me my no not of off on or our out she so some than that the their them then there these they this to too up us was we " +
    "were what when where which who whom why will with would you your about after again all also any because before being between " +
    "both down during each few further here more most once only other over own same should such those through under until very " +
    "while said says say tell tells told ask asks asked get gets got go goes went"
  ).split(" "),
);

/** Cuts common endings off a word so "barking", "barked" and "barks" all meet at "bark". */
export function stem(word: string): string {
  let w = word;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ied")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith("es") && /(?:s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  // "stopped" -> "stopp" -> "stop"
  if (w.length > 3 && /([bdfgklmnprt])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** The words of a text that carry meaning, lower-cased and stemmed. Numbers are kept. */
export function words(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().normalize("NFKD").split(/[^\p{L}\p{N}]+/u)) {
    if (!raw) continue;
    if (/^\p{N}+$/u.test(raw)) {
      out.push(raw);
      continue;
    }
    if (raw.length < 3 || STOPWORDS.has(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

// Making text comparable and finding a quote in it are shared with the screens.
export { containsQuote, flatten } from "../../shared/quote.ts";

/** How many extra words a note may be found by. */
export const MAX_FOUND_BY = 8;

/**
 * The words a note is also found by, put in shape: single everyday words, lower
 * case, each once, and none that the note's own words already give.
 */
export function cleanFoundBy(raw: readonly string[], noteText: string): string[] {
  const own = new Set(words(noteText));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    for (const piece of item.toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}'-]+/u)) {
      const word = piece.replace(/^['-]+|['-]+$/g, "");
      if (word.length < 2 || word.length > 24) continue;
      const key = words(word)[0];
      // A word that carries no meaning, or that the note already has, adds nothing.
      if (key === undefined || own.has(key) || seen.has(key)) continue;
      seen.add(key);
      out.push(word);
      if (out.length >= MAX_FOUND_BY) return out;
    }
  }
  return out;
}

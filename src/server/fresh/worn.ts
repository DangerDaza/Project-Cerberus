// Worn phrases: runs of words the narrator has written in reply after reply,
// and taking them out of the copy of the story it reads back.
//
// An AI that rereads its own stock gesture ten times writes it an eleventh.
// Telling it "do not write X" only swaps X for its cousin. So nothing here is
// ever told to the narrator: a worn phrase is cut from the copy of the story
// that is sent, and the story itself, as the player reads it and as it is
// saved, is never changed.
//
// Four rules hold in here:
//
//   1. Only narration is counted and cut. What a person says is theirs, and
//      so is anything written inside the story (a letter, a sign).
//   2. A phrase from someone's own way of talking (their voice, their sample
//      lines) is never worn: a catchphrase is the point of them.
//   3. A cut takes the whole clause the phrase sits in, so what is left reads
//      as a sentence. A cut never empties a paragraph: its last clause stays.
//   4. Once a phrase is worn it stays worn, so the copy that is sent changes
//      only when a new phrase wears out, and is otherwise the same from one
//      reply to the next.
//
// Everything here is plain code with no AI in it.

/** How many replies a phrase must be in before it is worn. */
export const WORN_AFTER = 3;
/** The shortest and longest run of words that is counted. */
export const WORN_MIN_WORDS = 3;
export const WORN_MAX_WORDS = 6;
/** The most worn phrases kept for one story. */
export const WORN_KEPT = 60;

const STOP = new Set(
  "a an the and or but nor so yet of to in on at by for from with without into onto over under up down out off as is was are were be been being it its he she they them his her their him you your i me my we our us that this these those there here then than not no do does did has have had will would can could if while when where who what which just only very more most some any all one two each other again still".split(
    " ",
  ),
);

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;

/** The words of a piece of text, small letters, apostrophes made plain. */
export function wordsIn(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).map((w) => w.replace(/’/g, "'"));
}

/** The paragraphs of a reply that are narration: not a spoken line, not something written inside the story. */
export function narrationOf(reply: string): string[] {
  const out: string[] = [];
  for (const para of reply.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const p = para.trim();
    // A paragraph that starts with a mark in square brackets is a spoken line or something written inside the story.
    if (p && !p.startsWith("[")) out.push(p);
  }
  return out;
}

/** Narration with what is said inside quotation marks taken out, so a quoted line is never counted. */
function unquoted(text: string): string {
  return text.replace(/"[^"\n]*"|“[^”\n]*”/g, " | ");
}

/** Every run of words in a piece of narration that could be a phrase: no name in it, not only small words, never across a full stop or a quote. */
function runsIn(text: string, names: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const piece of unquoted(text).split(/[.!?;:,|\n]+|\s[–—-]\s/)) {
    const words = wordsIn(piece);
    for (let size = WORN_MIN_WORDS; size <= WORN_MAX_WORDS; size++) {
      for (let i = 0; i + size <= words.length; i++) {
        const run = words.slice(i, i + size);
        if (run.some((w) => names.has(w))) continue;
        if (run.filter((w) => !STOP.has(w) && w.length > 2).length < 2) continue;
        // A phrase begins and ends on a word that carries something.
        if (STOP.has(run[0]!) || STOP.has(run.at(-1)!)) continue;
        out.push(run.join(" "));
      }
    }
  }
  return out;
}

export interface WornOptions {
  /** Every word of every name in the world: a phrase with a name in it is about someone, not a habit. */
  names?: readonly string[];
  /** Text that is someone's own way of talking: their voice and sample lines. Nothing in it is ever worn. */
  theirs?: readonly string[];
  /** Phrases already worn, which stay worn. */
  already?: readonly string[];
}

/**
 * The phrases the narrator has worn out: runs of three to six words that
 * stand in the narration of three or more replies. Where a longer phrase and
 * a shorter one inside it are both worn in the same replies, only the longer
 * is kept. Oldest worn first; at most WORN_KEPT.
 */
export function wornPhrases(replies: readonly string[], opts: WornOptions = {}): string[] {
  const names = new Set((opts.names ?? []).flatMap((n) => wordsIn(n)));
  const theirs = (opts.theirs ?? []).map((t) => ` ${wordsIn(t).join(" ")} `);
  const seenIn = new Map<string, Set<number>>();
  replies.forEach((reply, at) => {
    const here = new Set<string>();
    for (const para of narrationOf(reply)) for (const run of runsIn(para, names)) here.add(run);
    for (const run of here) {
      let set = seenIn.get(run);
      if (!set) seenIn.set(run, (set = new Set()));
      set.add(at);
    }
  });
  const worn = [...seenIn].filter(([run, at]) => at.size >= WORN_AFTER && !theirs.some((t) => t.includes(` ${run} `)));
  // Longest first, so a phrase inside a longer worn one, worn in no more replies than it, is dropped.
  worn.sort((a, b) => b[0].split(" ").length - a[0].split(" ").length || a[0].localeCompare(b[0]));
  const kept: [string, Set<number>][] = [];
  for (const [run, at] of worn) {
    if (kept.some(([longer, where]) => ` ${longer} `.includes(` ${run} `) && where.size >= at.size)) continue;
    kept.push([run, at]);
  }
  // In the order they wore out: by the reply that made each one worn.
  const wornAt = (at: Set<number>): number => [...at].sort((x, y) => x - y)[WORN_AFTER - 1]!;
  kept.sort((a, b) => wornAt(a[1]) - wornAt(b[1]) || a[0].localeCompare(b[0]));
  const out = [...(opts.already ?? [])];
  for (const [run] of kept) {
    if (out.length >= WORN_KEPT) break;
    if (!out.some((have) => ` ${have} `.includes(` ${run} `))) out.push(run);
  }
  return out.slice(0, WORN_KEPT);
}

/** A pattern that finds a worn phrase in running text, whatever stands between its words. */
function finder(phrase: string): RegExp {
  const words = phrase.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]"));
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[^\\p{L}\\p{N}.!?;:"“”\\n]+')}(?![\\p{L}\\p{N}])`, "iu");
}

/** One paragraph of narration with every clause that holds a worn phrase taken out. The last clause left is never taken. */
function trimParagraph(para: string, finders: readonly RegExp[]): string {
  // Sentences, each kept with what ends it.
  const sentences = para.match(/[^.!?]+(?:[.!?]+["”']?\s*|$)/g) ?? [para];
  const kept: string[] = [];
  let left = sentences.length;
  for (const sentence of sentences) {
    if (!finders.some((f) => f.test(sentence)) || /["“”]/.test(sentence)) {
      kept.push(sentence);
      continue;
    }
    // Clauses of the sentence: between commas, dashes and semicolons.
    const end = /[.!?]+["”']?\s*$/.exec(sentence)?.[0] ?? "";
    const body = end ? sentence.slice(0, -end.length) : sentence;
    const clauses = body.split(/\s*(?:,|;|\s[–—-]\s)\s*/).filter((c) => c.trim());
    // Who did it is kept: a few words before the phrase, at the head of the sentence, go on to lead the next clause.
    let lead = "";
    const first = clauses[0] ?? "";
    const hit = finders.map((f) => f.exec(first)).find((m) => m);
    if (hit) {
      const before = first.slice(0, hit.index).trim();
      const count = wordsIn(before).length;
      if (count >= 1 && count <= 4) lead = before;
    }
    const good = clauses.filter((c) => !finders.some((f) => f.test(c)));
    // A clause that only leads into the one that was cut cannot stand alone.
    const stands = good.filter((c) => wordsIn(c).length >= 3);
    if (stands.length === 0) {
      left--;
      if (left === 0 && kept.length === 0) kept.push(sentence);
      continue;
    }
    if (lead) stands[0] = `${lead} ${stands[0]!.replace(/^\s*(?:and|but|then)\s+/i, "")}`;
    let text = stands.join(", ").replace(/^\s*(?:and|but|as|while|then)\s+/i, "");
    text = text.charAt(0).toUpperCase() + text.slice(1);
    kept.push(text + (end || ". "));
  }
  return kept.join("").replace(/\s+$/g, "").replace(/ {2,}/g, " ");
}

/**
 * A reply as the narrator is given it to read back: its narration without the
 * clauses that hold a worn phrase. Spoken lines, anything written inside the
 * story, and sentences with a quotation in them are left as they are. With no
 * worn phrase in it, the reply comes back unchanged, letter for letter.
 */
export function trimWorn(reply: string, worn: readonly string[]): string {
  if (worn.length === 0) return reply;
  const finders = worn.map(finder);
  if (!finders.some((f) => f.test(reply))) return reply;
  const paras = reply.replace(/\r\n/g, "\n").split(/(\n{2,})/);
  const out = paras.map((para) => {
    if (/^\n+$/.test(para)) return para;
    const p = para.trim();
    if (p.startsWith("[")) return para;
    return finders.some((f) => f.test(p)) ? trimParagraph(p, finders) : para;
  });
  return out.join("");
}

/** How worn a telling is: phrases that stand in three or more of its replies, for each thousand words of narration. For measuring, never for the narrator. */
export function wearOf(replies: readonly string[], opts: WornOptions = {}): { phrases: number; perThousand: number; words: number } {
  const words = replies.reduce((n, r) => n + narrationOf(r).reduce((m, p) => m + wordsIn(p).length, 0), 0);
  const phrases = wornPhrases(replies, { ...opts, already: [] }).length;
  return { phrases, words, perThousand: words ? (phrases * 1000) / words : 0 };
}

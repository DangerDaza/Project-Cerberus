// How the notes of a run read, by counting alone. Nothing here judges what a
// note says: it counts words, names and sentences. A change to how the
// note-taker is told to write can then be seen on a saved run, with no AI,
// beside the score that says whether the notes still do their job.

export interface Wording {
  notes: number;
  /** Words in the note that stands in the middle by length, and in the longest. */
  middle: number;
  longest: number;
  /** Notes of more than 30 words. */
  long: number;
  /** Notes that give one person's name three times or more. */
  nameThrice: number;
  /** Notes of what someone said that name who was told inside the sentence: "A told B that". */
  namesHearer: number;
  /** Notes that are more than one sentence. */
  manySentences: number;
}

const LONG = 30;
const TITLES = /\b(?:Mr|Mrs|Ms|Dr|St|Mt|Capt|Sgt|Rev)\.$/;

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function sentenceCount(text: string): number {
  let count = 1;
  const breaks = /[.!?]["”’']?\s+(?=["“‘']?[A-Z])/g;
  for (let m = breaks.exec(text); m !== null; m = breaks.exec(text)) {
    // "Mr. Hale" and "St. Agnes" do not end a sentence.
    if (!TITLES.test(text.slice(0, m.index + 1))) count += 1;
  }
  return count;
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Counts how a set of notes reads. `people` are the names the world knows. */
export function wordingOf(notes: readonly string[], people: readonly { name: string }[]): Wording {
  const firsts = [...new Set(people.map((p) => p.name.trim().split(/\s+/)[0] ?? "").filter((n) => n.length > 1))];
  const lengths = notes.map(wordCount).sort((a, b) => a - b);
  const thrice = (text: string): boolean => firsts.some((name) => (text.match(new RegExp(`\\b${escaped(name)}\\b`, "gi")) ?? []).length >= 3);
  return {
    notes: notes.length,
    middle: lengths[Math.floor((lengths.length - 1) / 2)] ?? 0,
    longest: lengths.at(-1) ?? 0,
    long: lengths.filter((n) => n > LONG).length,
    nameThrice: notes.filter(thrice).length,
    namesHearer: notes.filter((text) => /\b(?:tells?|told) [^.]+? that /i.test(text)).length,
    manySentences: notes.filter((text) => sentenceCount(text) > 1).length,
  };
}

/** The counts as lines for a report. */
export function wordingLines(w: Wording): string[] {
  if (w.notes === 0) return ["How the notes read, by count: there are none."];
  const row = (label: string, value: string): string => `  ${`${label}:`.padEnd(37)}${value}`;
  return [
    "How the notes read, by count alone:",
    row("Words in a note", `${w.middle} in the middle one, ${w.longest} in the longest`),
    row(`Notes of more than ${LONG} words`, `${w.long} of ${w.notes}`),
    row("Notes of more than one sentence", `${w.manySentences} of ${w.notes}`),
    row("One name three times or more", `${w.nameThrice} of ${w.notes}`),
    row('Naming who was told, "told X that"', `${w.namesHearer} of ${w.notes}`),
  ];
}

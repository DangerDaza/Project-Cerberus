// The search in Settings: which settings a few typed words mean, the best first.
// It is handed what the page says (SettingsSearch.tsx reads it) and knows no page itself.

export interface Setting {
  /** The id of the part of Settings it is in. */
  part: string;
  /** What it is called. For a part, the word the column shows. */
  name: string;
  /** Where it is, said under its name: the part's word, and whose setting it is when the part has several alike. */
  where: string;
  /** What the page says about it. */
  about: string;
  /** Other words for it. Only a part has them. */
  also: string;
  /** True for a part of Settings as a whole. */
  whole: boolean;
}

export interface FoundSetting<S extends Setting = Setting> {
  setting: S;
  /** The words of the description that were found, when the name doesn't hold what was typed. */
  why: string;
}

/** Words that say nothing about which setting is meant ("how do I change the font"). */
const SMALL = new Set("a an the of to in on off for is it i me my do does how can where what change set turn make setting settings".split(" "));

const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2019]/g, "")
    .toLowerCase();

const wordsOf = (text: string): string[] => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** What was typed, as the words to look for. */
export function lookedFor(typed: string): string[] {
  const all = wordsOf(typed);
  const telling = all.filter((w) => !SMALL.has(w));
  return telling.length > 0 ? telling : all;
}

/** "voices" finds "voice" as well. */
const starts = (word: string, typed: string): boolean => word.startsWith(typed) || (typed.length > 3 && typed.endsWith("s") && word.startsWith(typed.slice(0, -1)));

/** How well a word is met, 0 the best, or null when it isn't. */
function rank(typed: string, s: { name: string[]; also: string[]; about: string[] }): number | null {
  if (s.name.includes(typed)) return 0;
  if (s.name.some((w) => starts(w, typed))) return 1;
  if (s.also.some((w) => starts(w, typed))) return 2;
  // One or two letters are in every description there is.
  if (typed.length < 3) return null;
  if (s.name.some((w) => w.includes(typed))) return 3;
  return s.about.some((w) => starts(w, typed)) ? 5 : null;
}

/** A few words of a description, round the first one that was looked for. */
function around(about: string, looked: string[]): string {
  const words = about.split(/\s+/);
  const at = words.findIndex((w) => wordsOf(w).some((one) => looked.some((l) => starts(one, l))));
  if (at < 0) return "";
  const from = Math.max(0, at - 4);
  const to = Math.min(words.length, at + 6);
  return `${from > 0 ? "\u2026" : ""}${to < words.length ? `${words.slice(from, to).join(" ").replace(/[.,;:]+$/, "")}\u2026` : words.slice(from).join(" ")}`;
}

/** The settings that have every word typed, the best first. Nothing typed finds nothing. */
export function searchSettings<S extends Setting>(settings: S[], typed: string): FoundSetting<S>[] {
  const looked = lookedFor(typed);
  if (looked.length === 0) return [];
  const partWords = new Map(settings.filter((s) => s.whole).map((s) => [s.part, wordsOf(`${s.name} ${s.also}`)]));
  const met: { setting: S; score: number; why: string }[] = [];
  for (const setting of settings) {
    const said = { name: wordsOf(setting.name), also: wordsOf(setting.also), about: wordsOf(setting.about) };
    const own = looked.map((l) => rank(l, said));
    // "voice speed": the part may answer for some of the words, but a setting has to answer for one itself.
    if (own.every((r) => r === null)) continue;
    const helped = own.map((r, i) => r ?? (partWords.get(setting.part)?.some((w) => starts(w, looked[i]!)) ? 4 : null));
    if (helped.includes(null)) continue;
    // A part whose own name was typed comes before the settings that have the word in theirs.
    const named = setting.whole && own.every((r) => r !== null && r <= 1);
    const score = named ? -1 : helped.reduce<number>((sum, r) => sum + r!, 0);
    const inAbout = looked.filter((_, i) => own[i] === 5);
    met.push({ setting, score, why: inAbout.length > 0 ? around(setting.about, inAbout) : "" });
  }
  // A part found only by its description steps aside for a setting of it that was found too.
  const settled = met.filter((m) => !(m.setting.whole && m.why) || !met.some((o) => !o.setting.whole && o.setting.part === m.setting.part));
  return settled
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.score - b.m.score || Number(b.m.setting.whole) - Number(a.m.setting.whole) || a.i - b.i)
    .map(({ m }) => ({ setting: m.setting, why: m.why }));
}

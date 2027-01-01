// The Search action against somebody hidden, in a fight (docs/rulebook.md R202).
//
// rules-glossary/rules-definitions/search-action: "When you take the Search action, you make a Wisdom check to discern
// something that isn't obvious." Its table has Perception for a "Concealed creature or object".
// rules-glossary/rules-definitions/hide-action: "Make note of your check's total, which is the DC for a creature to
// find you with a Wisdom (Perception) check." "You stop being hidden immediately after any of the following occurs:
// you make a sound louder than a whisper, an enemy finds you".
//
// The total stands on the line of whoever hid, and is read back from there (rulebook-tell.ts). One search is one
// check, and it is held against the total of every enemy who is hidden. Whom it found stands on its own line
// (`use.found`), and from there on they are hidden from nobody.

/** The name its line goes by. */
export const SEARCH = "Search";
/** What its line calls itself, among the things done with an action (`use.action`). */
export const SEARCH_ID = "search";

/** Somebody hidden, and what a check has to come to for finding them. */
export interface Hider {
  personId: number;
  name: string;
  dc: number;
}

/** What one of them could find by searching now. */
export interface SearchView {
  personId: number;
  /** The enemies who are hidden, the easiest to find first. */
  whom: (Hider & { /** How likely the check is to find them, from 0 to 1. */ chance: number })[];
}

/** "A", "A and B", "A, B and C". */
const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** What the button on the fight's screen says it takes. */
export const searchDoes = (whom: readonly Pick<Hider, "name" | "dc">[]): string =>
  `Their action: a Wisdom (Perception) check against ${listed(whom.map((h) => `${h.dc} for ${h.name}`))}. Whoever is found is hidden no longer`;

/** The line it writes, before the check and after it. */
export const searchTries = (who: string): string => `${who} looks and listens for whoever is out of sight.`;
export function searchCame(who: string, found: readonly string[], missed: readonly string[]): string {
  if (found.length === 0) return `${who} finds nobody.`;
  return `${who} finds ${listed(found)}, who ${found.length === 1 ? "is" : "are"} out of sight no longer.${missed.length > 0 ? ` ${listed(missed)} ${missed.length === 1 ? "stays" : "stay"} out of sight.` : ""}`;
}

export const searchNobody = (who: string): string => `Nobody against ${who} is hidden, so there is nobody to search for.`;

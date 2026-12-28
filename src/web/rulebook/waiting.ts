/**
 * Something chosen on a sheet's page that is not in the sheet's boxes yet: a
 * class, the answers of the steps, a new level. Saving the sheet as it stands
 * would lose it without a word, so Save is told of it: Save puts it on the
 * sheet first, or stops and says what is still in the way.
 */
export interface Waiting {
  /** What it is, in a few words that fit a sentence: "a level 3 Fighter", "level 4". */
  words: string;
  /** What Save does with it, as a whole sentence. */
  does: string;
  /** What still stops it from going onto the sheet. With any, Save stops and says the first. */
  problems: string[];
  /** Puts it into the sheet's boxes, as its own button does. */
  take: () => void;
}

// The truth file: one mystery a story can have, whose answer is settled before
// anybody looks for it. Off until it is switched on in Settings.

export const MYSTERY_LINE = 300;

/** What the player may know of it. */
export interface MysteryView {
  /** What there is to find out. */
  question: string;
  /** What the story has shown the player's character of it, oldest first. */
  found: { what: string; quote: string; at: string }[];
  /** The answer, and who it is about: once it has come out in the story, or the player asked to be told. */
  answer: { who: string; truth: string; because: string } | null;
  /** Whether the story itself has brought it out. */
  solved: boolean;
}

export interface TruthNow {
  mystery: MysteryView | null;
  /** One is being thought up right now. */
  making: boolean;
  /** Why the last try came to nothing. Never says anything of what was thought up. */
  failed: string;
}

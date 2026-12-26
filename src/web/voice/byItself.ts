// What reading by itself keeps for one visit to the page: how much it has
// read, and which story this screen has just begun.
//
// A visit lasts until the page is closed or loaded again. None of this is
// saved anywhere: a new visit starts from nothing.

import { LETTERS_A_MINUTE, withinLimit } from "../../shared/voice.ts";

/** Letters asked of a voice service by readings that started by themselves, this visit. */
let spent = 0;
/** True once this visit has said that the limit is reached. It is said once, not after every reply. */
let told = false;

export const allowance = {
  /** Whether a reply of that many letters may still be read by itself. */
  room(letters: number, limit: number): boolean {
    return withinLimit(spent, letters, limit);
  },
  /** Counts letters that were asked of a voice service without a press. */
  count(letters: number): void {
    spent += letters;
  },
  spent: (): number => spent,
  /** True the first time it is asked in a visit, and never again. */
  tellOnce(): boolean {
    if (told) return false;
    told = true;
    return true;
  },
};

/**
 * The reply that was last read by itself or left alone for good. Kept here
 * and not on the story's page, so that going to another page of the story
 * and back never reads the same reply a second time.
 */
let settled: string | null = null;

export const asked = {
  isSettled: (key: string): boolean => settled === key,
  settle(key: string): void {
    settled = key;
  },
};

/** A limit in words: about how long a voice reads that many letters. */
export function limitInWords(limit: number): string {
  if (limit <= 0) return "No limit";
  const minutes = limit / LETTERS_A_MINUTE;
  const about =
    minutes < 45 ? `About ${Math.max(5, Math.round(minutes / 5) * 5)} minutes` : minutes < 90 ? "About an hour" : `About ${Math.round(minutes / 60)} hours`;
  return `${about} (${limit.toLocaleString("en-GB")} letters)`;
}

/** What is said, once a visit, when a reply is not read by itself because of the limit. */
export function limitSentence(limit: number): string {
  return `Reading by itself has stopped for this visit: it has read as much as it is allowed, ${limitInWords(limit).toLowerCase()}. The play button still reads any line. The limit is in Settings, under Voices.`;
}

/** The story this screen has just begun. Its opening is a reply this screen asked for. */
let begun: { worldId: string; storyId: number } | null = null;

/** Says that this screen has just begun a story, before its page is opened. */
export function storyBegunHere(worldId: string, storyId: number): void {
  begun = { worldId, storyId };
}

/** True once, on the page of the story this screen has just begun. */
export function takeBegunHere(worldId: string, storyId: number): boolean {
  if (!begun || begun.worldId !== worldId || begun.storyId !== storyId) return false;
  begun = null;
  return true;
}

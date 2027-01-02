// Which of a world's people are only enemies out of a fight.
//
// A fight needs sheets, and a sheet belongs to a person, so every Bandit the
// rule book lends a fight is a person of the world like any other. That is how
// the app keeps their Hit Points. It is not who lives in the world: a list of
// people the player reads or picks from has no use for "Bandit 4".
//
// Nothing extra is stored. Whoever was made for a fight says so in the first
// words of their private notes, and has since the first of them, so a world
// played before this reads the same way. They count as an enemy and no more
// until somebody makes something of them: writes about them, gives them a
// picture, makes them playable, or presses "Keep in Characters".

import type { Person } from "./types.ts";

const MADE = "Brought in from the rule book";
const KEPT = "Kept in Characters. ";

/** The private note of someone made from a stat block. The narrator is never told it. */
export const madeForFight = (block: string, page: number): string => `${MADE}: the stat block "${block}", page ${page}.`;

/** That of the half of an ooze that came apart in a fight. */
export const madeByParting = (name: string): string => `${MADE}: half of ${name}, which came apart in a fight.`;

/** That of a limb cut off somebody in a fight, which goes on by itself. */
export const madeBySevering = (name: string): string => `${MADE}: a limb of ${name}, cut off in a fight.`;

/** That of a spirit a Wraith raised out of somebody's body in a fight. */
export const madeByRaising = (name: string): string => `${MADE}: the spirit of ${name}, raised in a fight.`;

/** That of what rose out of somebody's body hours after they died. */
export const madeByRising = (name: string): string => `${MADE}: risen out of the body of ${name}.`;

/** Whether the app made them out of a stat block, and nobody has said they are to be kept. */
export const isMadeForFight = (p: Pick<Person, "privateNotes">): boolean => p.privateNotes.startsWith(MADE);

/** Whether they are an enemy out of a fight and nothing more. */
export function isOnlyEnemy(p: Person): boolean {
  if (p.role === "player" || !isMadeForFight(p)) return false;
  return ![p.look, p.voice, p.sampleLines, p.want, p.refuses, p.notes, p.picture].some((words) => words.trim() !== "");
}

/** The people of a world, without the enemies its fights were given. */
export const withoutEnemies = (people: readonly Person[]): Person[] => people.filter((p) => !isOnlyEnemy(p));

/** Their private note once they are kept: what it said, and that they stay. */
export const keptNote = (privateNotes: string): string => (privateNotes.startsWith(MADE) ? KEPT + privateNotes : privateNotes);

// What a monster's touch leaves in somebody that goes on for days (docs/rulebook.md R260).
//
// monsters-a-z/werewolf: "The target is cursed. If the cursed target drops to 0 Hit Points, it instead becomes a
// Werewolf under the GM's control and has 10 Hit Points." And a mummy: "While cursed, the target can't regain Hit
// Points". Such a thing outlasts the fight, a new scene and every rest. What it does is read from the stat block's own
// words here; the lines keep it on whoever has it (src/shared/rulebook-lasting.ts), and src/server/rulebook/curses.ts
// does what the days bring.
//
// Pure, and brings in nothing but the abilities' names.

import type { Ability } from "./rulebook.ts";

/** What it does for as long as it is in them. */
export interface Curse {
  /** It is no curse but a poison they have until it is thrown off or cured, so nothing that lifts curses does anything for it (docs/rulebook.md R261). */
  sick?: true;
  /** In place of dropping to 0 Hit Points they become this creature of the book, with so many Hit Points. */
  into?: { name: string; hp: number };
  /** They regain no Hit Points. */
  shuts?: true;
  /** A Long Rest does not give them back their Hit Point maximum. */
  keeps?: true;
  /** The rests that do nothing for them. */
  idle?: readonly ("short" | "long")[];
  /**
   * Their skin is slimy: they breathe water as well as air, nothing heals them but under water, and ten minutes out of it
   * with nobody to wet their skin deal them these dice of Acid damage (an Aboleth's Mucus Cloud; docs/rulebook.md R287).
   */
  dries?: { count: number; sides: number };
  /** Every 24 hours, or with each Long Rest they finish: these dice off their Hit Point maximum. With a saving throw first, a success ends all of it. */
  each?: { when: "day" | "rest"; dice: { count: number; sides: number }; save?: { ability: Ability; dc: number } };
}

/** The hours of a day, which the book counts in full: "every 24 hours that elapse". */
export const DAY_HOURS = 24;

const a = (name: string): string => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
const list = (parts: readonly string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** "nothing heals them", "a Short Rest does nothing for them": what it does, a part at a time. */
function parts(c: Curse): string[] {
  const idle = c.idle ?? [];
  const die = c.each && `${c.each.dice.count}d${c.each.dice.sides} less`;
  return [
    ...(c.shuts ? ["they can't regain Hit Points"] : []),
    ...(c.dries ? ["they breathe water as well as air", "they can't regain Hit Points unless they are under water", `ten minutes with a dry skin deal them ${c.dries.count}d${c.dries.sides} Acid damage`] : []),
    ...(idle.length > 1 ? ["no rest does anything for them"] : idle[0] === "short" ? ["a Short Rest does nothing for them"] : idle[0] === "long" ? ["a Long Rest does nothing for them"] : []),
    ...(c.keeps ? ["a Long Rest doesn't give back their Hit Point maximum"] : []),
    ...(c.each ? [`their Hit Point maximum is ${die} ${c.each.when === "day" ? "every 24 hours" : "with each Long Rest"}${c.each.save ? ", unless a saving throw ends it" : ""}`] : []),
  ];
}

/** What it does, for the player: "brought to 0 Hit Points, they become a Werewolf that the app plays". */
export const curseDoes = (c: Curse): string => (c.into ? `brought to 0 Hit Points, they become ${a(c.into.name)} that the app plays` : list(parts(c)));

/** In two or three words, beside their name. */
export const curseShort = (c: Curse | undefined, turned: boolean): string => (turned && c?.into ? `${c.into.name} now` : "cursed");

/** What is said as a poison takes hold that no turn and no hour ends, and as it goes further into somebody who has it already. */
export const sickSays = (who: string): string => `${who} is sick with it, and it will not pass by itself.`;
export const sickerSays = (who: string): string => `It goes deeper into ${who}, and more of their life goes with it.`;
/** What ends it, for the player: "until they throw it off, with a saving throw every 24 hours". */
export const sickUntil = (c: Curse): string => `until they throw it off, with a saving throw ${c.each?.when === "rest" ? "as they finish a Long Rest" : "every 24 hours"}`;
/** How a day or a night of it went, after the saving throws. */
export const sickGoes = (who: string, over: boolean): string => (over ? `${who} is over it.` : `It takes more of ${who}'s life.`);
/** The time that went by with it. */
export const dayWords = (days: number, rest: boolean): string => (rest ? "The night is over." : days > 1 ? `${days} days have gone by.` : "A day has gone by.");

/** What is said as it takes hold of them, with what ends it in `until`. The narrator reads it, so it holds no number of Hit Points. */
export function curseSays(c: Curse, who: string, until = "until the curse is lifted"): string {
  if (c.into) return `The curse of it is in ${who} now: if they fall, they get up again as ${a(c.into.name)}, and no longer themselves.`;
  const idle = c.idle ?? [];
  const does = [
    ...(c.shuts ? ["nothing heals them"] : []),
    ...(c.dries ? ["their skin turns slimy and burns where it dries", "they breathe water as well as air", "nothing heals them out of the water"] : []),
    ...(idle.length > 1 ? ["no rest does them any good"] : idle[0] === "short" ? ["an hour's rest does them no good"] : idle[0] === "long" ? ["a night's rest does them no good"] : []),
    ...(c.each ? ["they waste away a little more every day"] : []),
  ];
  return `${who} is cursed: ${list(does)}, ${until}.`;
}

/** What is said as they turn, in place of falling. */
export const turnsSays = (who: string, name: string): string => `It should have brought ${who} down, and it does not. The curse takes them: ${who} is ${a(name)} now, no longer themselves, and no friend of those they came with.`;

/** What is said as it is lifted off them. */
export const liftedSays = (who: string, source: string, was?: string): string => `The curse of ${source} is lifted off ${who}${was ? `, who is no longer ${a(was)} and has their own shape and mind again` : ""}.`;

/** The same where the line has said already that they are no longer cursed (Greater Restoration). */
export const selfAgain = (who: string, was: string): string => `${who} is no longer ${a(was)} either, and has their own shape and mind again.`;
/** Said to the narrator before each reply, for as long as it is so: the player doesn't play them, and nobody is given a number. */
export const turnedNow = (was: string): string => `${a(was)} now, by a curse. They are not themselves, know no friend and answer to nobody here, and it is you who says what they do, until the curse is lifted`;

/** What a day of it takes, and what a saving throw of theirs made of it. */
export const wastesSays = (who: string, source: string, days: number): string => `${source}. ${days > 1 ? `${days} days have gone by, and with them` : "A day has gone by, and with it"} goes more of ${who}'s life.`;
/** The same for the one a world spares, who is left with the last of it. */
export const wasteStays = (who: string, source: string): string => `${source}. Hardly anything of ${who}'s life is left, and they hang on to that.`;
export const wasteEnds = (who: string, source: string): string => `${source}. ${who} has wasted away, and dies of it.`;
/** What is pressed for somebody whose slimy skin was left dry. Whether anybody wet it is for whoever tells the story. */
export const DRY = "Ten minutes dry";
export const dryText = (source: string, dice: { count: number; sides: number }): string =>
  `${source}: while they are out of the water, every 10 minutes deal them ${dice.count}d${dice.sides} Acid damage unless their skin was wet before those were over. Press it for ten minutes in which nobody did that.`;
export const DRY_LONG = "A fight is over long before ten minutes are.";
export const dryWhy = (source: string, dice: readonly number[], sides: number): string => `${source}, ten minutes with a dry skin: ${dice.length}d${sides}, ${dice.join(" + ")}.`;
/** Why a rest did nothing for somebody. */
export const idleSays = (who: string, source: string): string => `${who} rests as well and has no good of it: ${source}.`;

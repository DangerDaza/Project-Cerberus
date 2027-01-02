// A Ghost's Possession (docs/rulebook.md R276): somebody goes into the body of somebody else, and has it.
//
// What lasts is one thing on whoever's body it is, "possessed", by whoever is in it, with Incapacitated riding on it.
// From that everything else is read: that the one inside is out of everybody's reach (rulebook-wards.ts), that they
// stand where the body does (rulebook-board.ts) and have its Speed and its Strength, Dexterity and Constitution
// (`inBody`, src/server/rulebook/shape.ts and used.ts), and that the body fights on their side (rulebook-mind.ts).
//
// Pure. src/server/rulebook/possess.ts does what ends it.

import { vitalsOf } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { Sheet } from "./rulebook-play.ts";

/** Who has somebody's body, or nothing. */
export const possessorOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "possessed" && g.personId === personId);
/** Whose body somebody is in, or nothing. */
export const bodyOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "possessed" && g.by === personId);

/** What it leaves on whoever's body it is. It lasts past the fight: the book has it last until the body drops to 0 Hit Points or the ghost leaves. */
export const seizeGives = (base: Pick<Given, "personId" | "who" | "by" | "source">, by: string, stuns: boolean): Given[] => [
  { what: "possessed", ...base, until: "fight", lasts: true, as: by },
  ...(stuns ? [{ what: "incapacitated" as const, ...base, until: "fight" as const, lasts: true as const, upon: "possessed" as const }] : []),
];

/**
 * The sheet of whoever is in a body. monsters-a-z/ghost: "The ghost's game statistics are the same, except it uses the
 * possessed target's Speed, as well as the target's Strength, Dexterity, and Constitution modifiers." Its Speed is asked
 * where everybody's is as it stands now (`vitalsNow`, src/server/rulebook/used.ts); here it is as that sheet has it.
 */
export function inBody(sheet: Sheet, body: Sheet): Sheet {
  const scores = { ...sheet.scores, str: body.scores.str, dex: body.scores.dex, con: body.scores.con };
  if (!sheet.vitals) return { ...sheet, scores };
  const { fly: _fly, swim: _swim, afoot: _afoot, ...rest } = sheet.vitals;
  const { speed, fly, swim, afoot } = vitalsOf(body);
  return { ...sheet, scores, vitals: { ...rest, speed, ...(fly ? { fly } : {}), ...(swim ? { swim } : {}), ...(afoot !== undefined ? { afoot } : {}) } };
}

/** What a body does nothing with, whoever is in it, by the book's name for it. */
export const LIMP: readonly string[] = ["paralyzed", "petrified", "stunned", "unconscious"];

/** How the button that ends it is named. */
export const LEAVE = "Leave the body";
export const LEAVE_TEXT = "The possession ends. They appear in an unoccupied space within 5 feet of the body, and whoever's it is cannot be possessed by them again for 24 hours.";

// ---- in words ------------------------------------------------------------------------------------

export const seizedSays = (by: string, who: string): string => `${by} goes into ${who} and is gone from sight. ${who} sees and feels all of it, and has no say in what their own body does.`;
export type Ends = "leaves" | "falls" | "drops" | "freed";
/** As it ends, by what ended it: they left, the body dropped to 0 Hit Points, they did themselves, or a spell did it. */
export const endsSays = (by: string, who: string, how: Ends): string =>
  how === "leaves"
    ? `${by} comes out of ${who}, who has their own body again.`
    : how === "falls"
      ? `${who}'s body can carry ${by} no longer, and ${by} comes out of it.`
      : how === "drops"
        ? `${by} has no hold on ${who} any longer, who has their own body again.`
        : `${by} is driven out of ${who}, who has their own body again.`;

/** Why nobody gets at whoever is in a body. */
export const inBodyWhy = (who: string, body: string): string => `${who} is inside ${body}, and nothing gets at it there but what is meant for the Undead.`;
/** What takes whoever casts it out of this world or to another place, which a body around them does not go along on. */
export const GOES_AWAY = ["Etherealness", "Blink", "Plane Shift", "Gate"];
export const leaveFirst = (who: string, body: string): string => `${who} is inside ${body}, and leaves that body first.`;
/** Who it is that walks when somebody else does the walking. */
export const bodyWalks = (body: string, who: string): string => `${body}'s body, with ${who} in it,`;
/** Why whoever's body it is does not walk. */
export const possessedWalk = (who: string, by: string): string => `${by} has ${who}'s body, and it goes where ${by} wants.`;
/** Why whoever is in a body that cannot move does nothing with it. */
export const limpSays = (why: string, body: string, who: string): string => `${why}: ${body}'s body cannot move, and all ${who} can do is leave it.`;
/** For the narrator, outside a fight. */
export const possessedTold = (by: string): string => `${by} is inside them and has their body: it moves and speaks as ${by} wants, while they see and feel all of it and can do nothing`;

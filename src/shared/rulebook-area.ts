// A spell's area that stays where it was cast, and whoever stands in it, in a fight of a world played the Full way
// (docs/rulebook.md R107).
//
// spells/spell-descriptions/web: "The webs fill a 20-foot Cube there for the duration. The webs are Difficult Terrain,
// and the area within them is Lightly Obscured." "The first time a creature enters the webs on a turn or starts its
// turn there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the webs or until
// it breaks free." "A creature Restrained by the webs can take an action to make a Strength (Athletics) check against
// your spell save DC. If it succeeds, it is no longer Restrained."
//
// The app has no map. A casting in a fight says who stands in the area, and from then on a line of the fight keeps
// that they do ("within", src/shared/rulebook-lasting.ts) until they walk out of it or the spell ends. Nobody makes
// the saving throw at the casting: the spell asks for it of whoever starts a turn there, and the app rolls it as that
// turn begins (src/server/rulebook/area.ts).
//
// Getting out. rules-glossary/rules-definitions/difficult-terrain: "If a space is Difficult Terrain, every foot of
// movement in that space costs 1 extra foot." From the middle of a 20-foot Cube it is 10 feet to its edge, so 20 feet
// of movement take somebody out, wherever in it they stand: with no map the app takes the longest way for everyone.

import type { Given } from "./rulebook-lasting.ts";

/** What an area is called in a sentence, by the spell's name in the book. */
const AREA_NAMES: Readonly<Record<string, string>> = {
  Web: "the webs",
  Grease: "the grease",
};

/** "the webs"; for a spell with no name of its own for it, "the area of" the spell. */
export const areaOf = (source: string): string => AREA_NAMES[source] ?? `the area of ${source}`;

/** The areas somebody stands in. */
export const standsIn = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.what === "within" && g.personId === personId);

/**
 * Whether what the area's saving throw leaves is on them already: "or have the Restrained condition while in the webs
 * or until it breaks free". Held by it, they make no saving throw again; the check that breaks them free ends it.
 */
export const caught = (on: readonly Given[], within: Given): boolean =>
  (within.enters?.then ?? []).some((t) => on.some((g) => g.personId === within.personId && g.by === within.by && g.source === within.source && g.what === t.what));

/** What the saving throw of a turn's beginning is against, as its line says it. */
export const beginsLabel = (source: string): string => `${source}, as their turn begins in ${areaOf(source)}`;
/** And of a turn's end (Grease: "A creature that enters the area or ends its turn there must also succeed on that save or fall Prone."). */
export const endsLabel = (source: string): string => `${source}, as their turn ends in ${areaOf(source)}`;

const list = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** What the saving throw of a turn's beginning brought, under its line: `conditions` are the book's names for what a failure leaves. */
export const beginsCame = (who: string, source: string, success: boolean, conditions: readonly string[], breaks: boolean): string =>
  success
    ? conditions.includes("Prone")
      ? `${who} keeps their feet in ${areaOf(source)}.`
      : `Nothing holds ${who}, who stands in ${areaOf(source)} still.`
    : `${who} is ${list(conditions)} in ${areaOf(source)}${breaks ? ", until an action and a Strength (Athletics) check breaks them free" : ""}.`;

/** What a casting in a fight says of those it was cast around. */
export const standsWords = (names: readonly string[], source: string, ability: string, when: "start" | "end" = "start"): string =>
  names.length === 0
    ? `Nobody stands in ${areaOf(source)}.`
    : `${list(names)} ${names.length === 1 ? "stands" : "stand"} in ${areaOf(source)}: ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns ${when === "end" ? "ends" : "begins"} there.`;

/** The line of somebody who walks out. */
export const leavesWords = (who: string, source: string, feet: number, dash: boolean): string =>
  `${who} gets out of ${areaOf(source)}${dash ? " with the Dash action" : ""}: ${feet} feet of movement, since every foot there costs 1 extra.`;

/** Why somebody cannot walk out now: what holds them, or the feet their turn has left. */
export const heldIn = (who: string, source: string, condition: string, breaks = true): string =>
  `${condition}: ${who} cannot move, and stays in ${areaOf(source)}.${breaks ? " An action and a Strength (Athletics) check break free." : ""}`;
export const tooFar = (who: string, source: string, need: number, left: number, dash: boolean): string =>
  `Getting out of ${areaOf(source)} takes ${need} feet of movement (every foot there costs 1 extra), and ${who} has ${left} left this turn.${dash ? " The Dash action gives more." : ""}`;
export const notIn = (who: string): string => `${who} stands in no spell's area that the app keeps.`;

/** Why a move told to the narrator has to wait: the app does not know how far through the area it goes. */
export const moveFirst = (who: string, source: string, out: number): string =>
  `${who} stands in ${areaOf(source)}, where every foot of movement costs 1 extra. Get out first: "Leave ${areaOf(source)}" on the fight's screen takes ${out} feet of movement.`;

/** Why a blow by hand at somebody out of reach has to wait. */
export const walkFirst = (who: string, target: string, source: string, out: number): string =>
  `${who} stands in ${areaOf(source)}, and ${target} is not within their reach. Get out first ("Leave ${areaOf(source)}", ${out} feet of movement), or use a shot, a spell or a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight's screen has under "Cover, range and the rest".`;

/** The app's own casting again is refused in a fight: the saving throw is the turn's beginning's. */
export const noAgain = (source: string, when: "start" | "end" = "start"): string => `The app rolls ${source}'s saving throw itself, as the turn of whoever stands in ${areaOf(source)} ${when === "end" ? "ends" : "begins"}.`;

/**
 * What the form of a spell says besides, when its saving throw is made at the casting and whoever it was cast around
 * stands in its area afterwards (Grease).
 */
export const standsKeeps = (source: string, ability: string, out: number, held: boolean): string =>
  `Whoever it is cast around stands in ${areaOf(source)} ${held ? `while ${source} is held` : "for a minute"}, and makes the ${ability} saving throw again as each of their turns ends there. Getting out takes ${out} feet of movement.`;

/** What the form of a spell that fills an area says the app keeps, before anyone is chosen. */
export const areaKeeps = (source: string, ability: string, out: number, breaks: boolean, held: boolean): string =>
  `In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in ${areaOf(source)}${held ? ` while ${source} is held` : ""}, and makes ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns begins there. On a failed one they are Restrained while they are there${breaks ? ", until an action and a Strength (Athletics) check against the caster's spell save DC breaks them free" : ""}. Getting out takes ${out} feet of movement.`;

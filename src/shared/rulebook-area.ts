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

import { ownDoes } from "./rulebook-own-now.ts";
import { spillOf } from "./rulebook-spills.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { SpellEffect } from "./rulebook-spells.ts";

/** What an area is called in a sentence, by the spell's name in the book. */
/** Water on the ground itself, as an area that hurts whom it hurts (docs/rulebook.md R259). */
export const WATER = "water";

const AREA_NAMES: Readonly<Record<string, string>> = {
  [WATER]: "the water",
  Web: "the webs",
  Grease: "the grease",
  Entangle: "the plants",
  Moonbeam: "the beam",
  "Gust of Wind": "the wind",
  "Spirit Guardians": "the spirits",
  "Stinking Cloud": "the cloud",
  "Fog Cloud": "the fog",
  Darkness: "the darkness",
  "Darkness Aura": "the darkness",
  "Ink Cloud": "the ink",
  "Sleet Storm": "the sleet",
  "Spike Growth": "the spikes",
  "Guardian of Faith": "the guardian's reach",
  "Flaming Sphere": "the heat of the sphere",
};

/** "the webs"; for a spell with no name of its own for it, "the area of" the spell. */
export const areaOf = (source: string): string => AREA_NAMES[source] ?? spillOf(source)?.area ?? ownDoes(source)?.areaName ?? `the area of ${source}`;

/** Somebody is in a spell's area, goes into it and comes out of it; what is spilled on the ground they are on. */
export const inArea = (source: string): string => `${spillOf(source) ? "on" : "in"} ${areaOf(source)}`;
export const intoArea = (source: string): string => `${spillOf(source) ? "onto" : "into"} ${areaOf(source)}`;
export const outOfArea = (source: string): string => `${spillOf(source) ? "off" : "out of"} ${areaOf(source)}`;

/** "Web's", "Spirit Guardians'". */
const whose = (source: string): string => (source.endsWith("s") ? `${source}'` : `${source}'s`);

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

/**
 * What the saving throw of a turn's beginning brought, under its line: `conditions` are the book's names for what a
 * failure leaves. `now`: they have only just come into it.
 */
export const beginsCame = (who: string, source: string, success: boolean, conditions: readonly string[], breaks: boolean, now = false): string =>
  success
    ? conditions.includes("Prone")
      ? `${who} keeps their feet in ${areaOf(source)}.`
      : `Nothing holds ${who}, who stands in ${areaOf(source)} ${now ? "now" : "still"}.`
    : `${who} is ${list(conditions)} in ${areaOf(source)}${breaks ? ", until an action and a Strength (Athletics) check breaks them free" : ""}.`;

/**
 * The same where a failure lasts only the turn it began (Stinking Cloud: "or have the Poisoned condition until the
 * end of the current turn"). `barred`: that turn holds no action and no Bonus Action for them.
 */
export const turnCame = (who: string, source: string, success: boolean, conditions: readonly string[], barred: boolean): string =>
  success
    ? `${areaOf(source)[0]!.toUpperCase()}${areaOf(source).slice(1)} does nothing to ${who} this turn. They stand in it still.`
    : `${who} is ${list(conditions)} until this turn ends${barred ? ", and can take no action and no Bonus Action in it. Their move is theirs still" : ""}.`;

/** What a casting in a fight says of those it was cast around. */
export const standsWords = (names: readonly string[], source: string, ability: string, when: "start" | "end" = "start"): string =>
  names.length === 0
    ? `Nobody stands in ${areaOf(source)}.`
    : `${list(names)} ${names.length === 1 ? "stands" : "stand"} in ${areaOf(source)}: ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns ${when === "end" ? "ends" : "begins"} there.`;

/** And where it hurts them without one, as a spell of the world's own can. */
export const standsHurt = (names: readonly string[], source: string): string =>
  names.length === 0 ? `Nobody stands in ${areaOf(source)}.` : `${list(names)} ${names.length === 1 ? "stands" : "stand"} in ${areaOf(source)}, which hurts them with no saving throw.`;

/** And where the area asks no saving throw of whoever stays (Entangle): it is Difficult Terrain, and no more. */
export const standsPlain = (names: readonly string[], source: string): string =>
  names.length === 0 ? `Nobody stands in ${areaOf(source)}.` : `${list(names)} ${names.length === 1 ? "stands" : "stand"} in ${areaOf(source)}, where every foot of movement costs 1 extra.`;

/** The line of somebody who walks out. `flat`: the area is no Difficult Terrain, and a foot there costs a foot. */
export const leavesWords = (who: string, source: string, feet: number, dash: boolean, flat = false): string =>
  `${who} gets out of ${areaOf(source)}${dash ? " with the Dash action" : ""}: ${feet} feet of movement${flat ? "" : ", since every foot there costs 1 extra"}.`;

/** Why somebody cannot walk out now: what holds them, or the feet their turn has left. */
export const heldIn = (who: string, source: string, condition: string, breaks = true): string =>
  `${condition}: ${who} cannot move, and stays in ${areaOf(source)}.${breaks ? " An action and a Strength (Athletics) check break free." : ""}`;
export const tooFar = (who: string, source: string, need: number, left: number, dash: boolean, flat = false): string =>
  `Getting out of ${areaOf(source)} takes ${need} feet of movement${flat ? "" : " (every foot there costs 1 extra)"}, and ${who} has ${left} left this turn.${dash ? " The Dash action gives more." : ""}`;
export const notIn = (who: string): string => `${who} stands in no spell's area that the app keeps.`;

/** Why a move told to the narrator has to wait: the app does not know how far through the area it goes. */
export const moveFirst = (who: string, source: string, out: number, flat = false): string =>
  `${who} stands in ${areaOf(source)}${flat ? "" : ", where every foot of movement costs 1 extra"}. Get out first: "Leave ${areaOf(source)}" on the fight's screen takes ${out} feet of movement.`;

/** Why a blow by hand at somebody out of reach has to wait. */
export const walkFirst = (who: string, target: string, source: string, out: number): string =>
  `${who} stands in ${areaOf(source)}, and ${target} is not within their reach. Get out first ("Leave ${areaOf(source)}", ${out} feet of movement), or use a shot, a spell or a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight's screen has under "Cover, range and the rest".`;

// ---- walking in (docs/rulebook.md R109)
//
// spells/spell-descriptions/web: "The first time a creature enters the webs on a turn or starts its turn there, it
// must succeed on a Dexterity saving throw". With no map, the one time the app knows somebody enters an area is when
// they walk up to strike another who stands in it. Whoever stands in one is taken to stand where getting out costs
// `out`, which in Difficult Terrain is twice the way to its edge. So a blow that reaches `reach` feet is struck from
// `out / 2 - reach` feet inside it, and each of those feet costs 2 of movement.

/** How far a blow by hand reaches, in feet, from how its sheet says it ("reach 10 ft."): 5 where it says nothing. */
export const reachFeet = (span: string): number => {
  const said = /reach\s+(\d+)/i.exec(span);
  return said ? Number(said[1]) : 5;
};

/**
 * The feet of movement that take somebody within `reach` feet of another who stands in an area that costs `out` to
 * leave. 0 when the blow is struck from its edge: at somebody in a 10-foot square with a reach of 5 feet, or at
 * somebody in a 20-foot Cube with a reach of 10.
 */
export const walkInFeet = (out: number, reach: number, flat = false): number => Math.max(0, flat ? out - reach : out - 2 * reach);

/**
 * What the saving throw of whoever comes into an area is against, as its line says it. `around`: the area moves with
 * its caster, and they are in it whether they walked into it or it came over them.
 */
export const entersLabel = (source: string, around = false): string => `${source}, as they ${spillOf(source) ? "come onto" : around ? "come into" : "enter"} ${areaOf(source)}`;

/** The line of somebody who walks in to strike. */
export const goesInWords = (who: string, target: string, source: string, feet: number, flat = false): string =>
  `${who} goes into ${areaOf(source)} after ${target}: ${feet} feet of movement${flat ? "" : ", since every foot there costs 1 extra"}.`;

/** Why they cannot: the feet their turn has left. */
export const tooFarIn = (who: string, target: string, source: string, need: number, left: number, flat = false): string =>
  `${target} stands in ${areaOf(source)}, and going in after them takes ${need} feet of movement${flat ? "" : " (every foot there costs 1 extra)"}. ${who} has ${left} left this turn. A shot, a spell or a weapon that strikes from farther off still reaches.`;

/** Under a saving throw that failed on the way in: the blow they went in for is still theirs to make. */
export const notStruck = (who: string): string => `${who} has not struck yet.`;

/** The app's own casting again is refused in a fight: the saving throw is the turn's beginning's. */
export const noAgain = (source: string, when: "start" | "end" = "start"): string => `The app rolls ${whose(source)} saving throw itself, as the turn of whoever stands in ${areaOf(source)} ${when === "end" ? "ends" : "begins"}.`;

/**
 * What the form of a spell says besides, when its saving throw is made at the casting and whoever it was cast around
 * stands in its area afterwards (Grease).
 */
export const standsKeeps = (source: string, ability: string, out: number, held: boolean, hurts?: { half?: true }): string =>
  `Whoever it is cast around stands in ${areaOf(source)} ${held ? `while ${source} is held` : "for a minute"}, and makes the ${ability} saving throw again as each of their turns ends there${
    hurts ? `, for the spell's damage again${hurts.half ? " or half of it on a success" : ""}` : ""
  }. Getting out takes ${out} feet of movement.`;

// ---- an area whose saving throw is for damage (docs/rulebook.md R112)
//
// spells/spell-descriptions/moonbeam: "On a failed save, a creature takes 2d10 Radiant damage". "On a successful
// save, a creature takes half as much damage only. A creature also makes this save when the spell's area moves into
// its space and when it enters the spell's area or ends its turn there. A creature makes this save only once per
// turn." The damage is thrown with the saving throw and stands in the saving throw's own line.

/** What an area deals, before it is thrown: "2d10", or a number with no dice, "20". */
export const hurtsDice = (h: { count: number; sides: number; plus?: number }): string => [h.count > 0 ? `${h.count}d${h.sides}` : "", h.plus ? String(h.plus) : ""].filter(Boolean).join(" + ");
/** The same reason for damage of a number with no dice. */
export const hurtsPlain = (source: string, amount: number, kind: string, halved?: number): string => `${source}: ${amount} ${kind} damage${halved !== undefined ? `, and half of it after a saving throw that succeeded: ${halved}` : ""}.`;

// ---- an area that is only for the caster's enemies, and wears out (docs/rulebook.md R153)
//
// spells/spell-descriptions/guardian-of-faith: "Any enemy that moves to a space within 10 feet of the guardian for the
// first time on a turn or starts its turn there makes a Dexterity saving throw, taking 20 Radiant damage on a failed
// save or half as much damage on a successful one. The guardian vanishes when it has dealt a total of 60 damage."

export const GUARDIAN = "Guardian of Faith";
export const GUARDIAN_KEEPS =
  "In a fight nobody makes the saving throw at the casting. Whichever enemies it is cast around stand within the guardian's reach, and make the Dexterity saving throw as each of their turns begins there, for 20 Radiant damage or half as much; whoever goes in after them makes it on the way in, once a turn. It leaves the caster's own side alone: whoever of them is named has it beside them, and an enemy who comes at them comes into its reach. Getting out takes 10 feet of movement. The guardian vanishes once it has dealt 60 damage in all.";
/** What is rolled for it outside a fight, where the story says who comes near it: the saving throw it asks later. */
export const GUARDIAN_EFFECT: SpellEffect = { attack: null, save: "dex", half: true, when: "later", damage: [{ count: 0, sides: 0, plus: 20, kind: "Radiant", mod: false }], heal: null, perSlot: null, cantrip: null };
/** Under the saving throw whose damage was the last it had. */
export const vanishesWords = (dealt: number): string => `The guardian has dealt ${dealt} damage in all, and vanishes.`;

/** The damage dice of an area's saving throw, as the reason under its line: `halved` is what a success leaves of them. */
export const hurtsWhy = (source: string, dice: readonly number[], sides: number, kind: string, halved?: number): string =>
  `${source}: ${dice.length}d${sides} ${kind} damage, ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}${halved !== undefined ? `, and half of it after a saving throw that succeeded: ${halved}` : ""}.`;

/** Under such a line when nothing is left of the damage. */
export const noHarm = (who: string): string => `It does ${who} no harm.`;

// ---- an area its caster moves (docs/rulebook.md R112)
//
// spells/spell-descriptions/moonbeam: "Until the spell ends, Dim Light fills the Cylinder, and you can take a Magic
// action on later turns to move the Cylinder up to 60 feet." "A creature also makes this save when the spell's area
// moves into its space". With no map, whoever moves it says who it is on afterwards.

/** The ones whose words have it move "As a Bonus Action" and not with a Magic action. */
const STEERS_BONUS: ReadonlySet<string> = new Set(["Gust of Wind", "Flaming Sphere"]);
export const steersBonus = (source: string): boolean => STEERS_BONUS.has(source);

// ---- a sphere of fire that rolls (docs/rulebook.md R247)
//
// spells/spell-descriptions/flaming-sphere: "Any creature that ends its turn within 5 feet of the sphere makes a Dexterity
// saving throw, taking 2d6 Fire damage on a failed save or half as much damage on a successful one."

export const ROLLING = "Flaming Sphere";
export const ROLLING_KEEPS =
  "In a fight nobody makes the saving throw as it is cast. Whoever ends a turn within 5 feet of the sphere makes the Dexterity saving throw then, for the spell's damage or half of it on a success, friends and its caster as well. On a later turn, casting it again from the fight's screen rolls it up to 30 feet for a Bonus Action: whoever's space it rolls into makes the saving throw at once, and it stops there. It gives light for as long as it is held.";
/** The line under its rolling: whose space it came into, and who is beside it now. */
export const rollsWords = (into: readonly string[], beside: readonly string[], off: readonly string[]): string =>
  [
    into.length > 0 ? `The sphere rolls into the space of ${list(into)}, and stops there.` : "The sphere rolls on.",
    beside.length > 0 ? `${list(beside)} ${beside.length === 1 ? "is" : "are"} within 5 feet of it.` : "",
    off.length > 0 ? `${list(off)} ${off.length === 1 ? "is" : "are"} no longer near it.` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** What the form says of it before the casting. */
export const steersKeeps = (source: string): string =>
  `On a later turn, casting ${source} again from the fight's screen moves ${areaOf(source)} for a ${steersBonus(source) ? "Bonus Action" : "Magic action"}: it is on whoever is pressed then, and whoever it moves onto makes the saving throw.`;

/** The line under the move: who it is on now, and who stands in it no more. */
export const steersWords = (source: string, onto: readonly string[], kept: readonly string[], off: readonly string[]): string =>
  [
    `${areaOf(source)[0]!.toUpperCase()}${areaOf(source).slice(1)} moves${onto.length > 0 ? ` onto ${list(onto)}` : " on, and nobody new is in it"}.`,
    kept.length > 0 ? `${list(kept)} ${kept.length === 1 ? "stands" : "stand"} in it still, and ${kept.length === 1 ? "makes" : "make"} no saving throw for the move.` : "",
    off.length > 0 ? `${list(off)} ${off.length === 1 ? "stands" : "stand"} in it no more.` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** Why it does not move in the turn it was cast in. */
export const steerLater = (who: string, source: string): string => `${who} cast ${source} this turn, and ${areaOf(source)} moves "on later turns". Wait for their next turn.`;
/** Why a move that names nobody new is none. */
export const steerNowhere = (source: string, kept: readonly string[]): string =>
  kept.length > 0 ? `${areaOf(source)[0]!.toUpperCase()}${areaOf(source).slice(1)} is on ${list(kept)} already. Say who it moves onto.` : `Say who ${areaOf(source)} moves onto.`;

/** The same for an area that asks no saving throw again (Entangle). */
export const standsOnly = (source: string, out: number, held: boolean): string =>
  `Whoever it is cast around stands in ${areaOf(source)} ${held ? `while ${source} is held` : "for a minute"}, where every foot of movement costs 1 extra. Getting out takes ${out} feet of movement.`;

/** What the form of a spell that fills an area says the app keeps, before anyone is chosen. */
export const areaKeeps = (source: string, ability: string, out: number, breaks: boolean, held: boolean): string =>
  `In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in ${areaOf(source)}${held ? ` while ${source} is held` : ""}, and makes ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns begins there. On a failed one they are Restrained while they are there${breaks ? ", until an action and a Strength (Athletics) check against the caster's spell save DC breaks them free" : ""}. Getting out takes ${out} feet of movement.`;

/**
 * The same for an area that throws whoever fails to the ground (Sleet Storm): "it must succeed on a Dexterity saving
 * throw or have the Prone condition and lose Concentration". `drops`: a failure ends their Concentration.
 */
export const fallsKeeps = (source: string, ability: string, out: number, held: boolean, drops: boolean): string =>
  `In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in ${areaOf(source)}${held ? ` while ${source} is held` : ""}, and makes ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns begins there, as does whoever goes in after them. On a failed one they are Prone until their next turn begins${
    drops ? ", and a spell they are concentrating on ends" : ""
  }. Getting out takes ${out} feet of movement, since every foot there costs 1 extra.`;

/** Under a failed saving throw that ended somebody's Concentration: which spell, and why. */
export const dropsCame = (who: string, spell: string, source: string): string => `${who} was concentrating on ${spell}: a failed saving throw in ${areaOf(source)} ends it.`;

/**
 * The same for an area whose saving throw is only for whoever starts a turn there, and whose hold lasts that turn
 * (Stinking Cloud). `conditions` are the book's names for what a failure leaves; `barred`: that turn holds no
 * action and no Bonus Action for them.
 */
export const beginsKeeps = (source: string, ability: string, out: number, held: boolean, conditions: readonly string[], barred: boolean): string =>
  `In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in ${areaOf(source)}${held ? ` while ${source} is held` : ""}, and makes ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns begins there. On a failed one they are ${list(conditions)} until that turn ends${
    barred ? ", and can take no action and no Bonus Action in it; their move is theirs still" : ""
  }. Coming into ${areaOf(source)} asks no saving throw. Getting out takes ${out} feet of movement.`;

// ---- an area around its caster (docs/rulebook.md R113)
//
// spells/spell-descriptions/spirit-guardians: "Protective spirits flit around you in a 15-foot Emanation for the
// duration." "When you cast this spell, you can designate creatures to be unaffected by it. Any other creature's
// Speed is halved in the Emanation, and whenever the Emanation enters a creature's space and whenever a creature
// enters the Emanation or ends its turn there, the creature must make a Wisdom saving throw." The spell asks no
// saving throw as it is cast: the spirits appearing around somebody is none of the three moments it names.
//
// With no map, the casting says who the spirits are around, and those stand "within" them, taken to be beside their
// caster: 15 feet take them out, past the three steps the Emanation covers. Whoever comes at the caster with a blow
// that reaches 5 feet walks those three steps in. The caster's own line ("emanates") keeps what the spirits ask, so
// that whoever comes into them later has it too.

/** The feet from the caster's own space to the first step outside a 15-foot Emanation, for the way in to them. */
export const AROUND_STEP = 5;

/** What the form of such a spell says the app keeps, before anyone is chosen. */
export const aroundKeeps = (source: string, ability: string, out: number, hurts: { half?: true } | undefined, slows: boolean): string =>
  `In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in ${areaOf(source)} while ${source} is held${slows ? ", with their Speed halved" : ""}, and makes ${ability === "Intelligence" ? "an" : "a"} ${ability} saving throw as each of their turns ends there${
    hurts ? `, for the spell's damage${hurts.half ? " or half of it on a success" : ""}` : ""
  }. Whoever is not pressed is spared. ${areaOf(source)[0]!.toUpperCase()}${areaOf(source).slice(1)} move with their caster: an enemy who comes at the caster or at somebody in ${areaOf(source)} with a blow by hand, and an enemy the caster walks up to, makes the saving throw at once and stands in ${areaOf(source)} too, once in a turn at most. Getting out takes ${out} feet of movement.`;

/** What a casting in a fight says of those it was cast around, after who stands in it. */
export const slowsWords = (names: readonly string[]): string => (names.length === 0 ? "" : `${names.length === 1 ? "Their" : "Each one's"} Speed is halved there.`);

/** The line of an area that comes over somebody as its caster walks up to them. */
export const comesOverWords = (caster: string, target: string, source: string): string => `${caster} closes with ${target}, who is in ${areaOf(source)} now.`;

// ---- an area that hurts whoever travels in it (docs/rulebook.md R119)
//
// spells/spell-descriptions/spike-growth: "The area becomes Difficult Terrain for the duration. When a creature moves
// into or within the area, it takes 2d4 Piercing damage for every 5 feet it travels." With no map the app knows two
// ways somebody travels in an area: they get out of it, or they go into it after somebody with a blow by hand. In
// Difficult Terrain the feet travelled are half the feet of movement the way costs.

/** What such an area deals, as the spell that left it has it. */
export interface Walks {
  count: number;
  sides: number;
  kind: string;
  per: number;
}

/** The feet somebody travels on a way through an area that costs `feet` of movement. */
export const travelled = (feet: number, flat = false): number => (flat ? feet : Math.floor(feet / 2));

/** How many times the area's damage is thrown on a way of `feet` of movement: once for every `per` feet travelled. */
export const walkTimes = (walks: Walks, feet: number, flat = false): number => Math.floor(travelled(feet, flat) / walks.per);

/** The most such a way can do. */
export const walkWorst = (walks: Walks, feet: number, flat = false): number => walkTimes(walks, feet, flat) * walks.count * walks.sides;

/** "4 × 2d4", for a button that takes somebody on such a way. */
export const walkShort = (walks: Walks, feet: number, flat = false): string => `${walkTimes(walks, feet, flat)} \u00d7 ${walks.count}d${walks.sides}`;

/** The same as a reason: "and 2d4 Piercing damage 4 times on the way". */
export const walkCosts = (walks: Walks, feet: number, flat = false): string => {
  const times = walkTimes(walks, feet, flat);
  return `${walks.count}d${walks.sides} ${walks.kind} damage ${times === 1 ? "once" : `${times} times`} on the way`;
};

/** Under each line of that damage: which stretch of the way it is for, and the dice. */
export const walksWhy = (source: string, dice: readonly number[], walks: Walks, n: number, of: number): string =>
  `${source}: ${dice.length}d${walks.sides} ${walks.kind} damage for ${walks.per} feet travelled in ${areaOf(source)} (${n} of ${of}), ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}.`;

/** What a casting in a fight says of those it was cast around. */
export const standsWalks = (names: readonly string[], source: string, walks: Walks): string =>
  names.length === 0
    ? `Nobody stands in ${areaOf(source)}.`
    : `${list(names)} ${names.length === 1 ? "stands" : "stand"} in ${areaOf(source)}, where every foot of movement costs 1 extra: ${walks.count}d${walks.sides} ${walks.kind} damage for every ${walks.per} feet they travel there.`;

/** What the form of such a spell says the app keeps, before anyone is chosen. */
export const walksKeeps = (source: string, out: number, held: boolean, walks: Walks): string =>
  `Whoever it is cast around stands in ${areaOf(source)} ${held ? `while ${source} is held` : "for a minute"}, where every foot of movement costs 1 extra, and takes ${walks.count}d${walks.sides} ${walks.kind} damage for every ${walks.per} feet they travel there. Getting out takes ${out} feet of movement, and ${walkCosts(walks, out)}. Whoever goes in after them with a blow by hand takes it on the way in. Each ${walks.per} feet are damage of their own, and whoever is brought down goes no farther.`;

/** Somebody the way out brought down. */
export const fellOut = (who: string, source: string): string => `${who} goes down in ${areaOf(source)} before they get out.`;

/** Somebody the way in brought down. */
export const fellIn = (who: string, source: string): string => `${who} goes down in ${areaOf(source)}, and strikes nobody.`;

// ---- a move a spell has somebody make (docs/rulebook.md R123)
//
// spells/spell-descriptions/command: "Flee. The target spends its turn moving away from you by the fastest available
// means." "Approach. The target moves toward you by the shortest and most direct route, ending its turn if it moves
// within 5 feet of you." Such a move is made by the app, and it goes through what lies on its way: out of the areas
// they stand in, and for an approach into the ones whoever commanded them stands in. Every area costs the feet its
// own way costs, the nearest edge first, out of the feet the move has.

/** Under the move's own line: an area it takes them out of, and the feet of the way that went on it. */
export const takenOut = (who: string, source: string, feet: number, flat = false): string =>
  `That takes ${who} out of ${areaOf(source)}: ${feet} feet of the way${flat ? "" : ", since every foot there costs 1 extra"}.`;

/** An area it does not take them out of: what the way out costs, and what the move had left for it. */
export const notOut = (who: string, source: string, need: number, left: number, flat = false): string =>
  `${who} does not get out of ${areaOf(source)}: that takes ${need} feet of movement${flat ? "" : " (every foot there costs 1 extra)"}, and the way has ${left} left.`;

/** An area on the way to somebody that the move has not the feet for: they stop at its edge. */
export const stopsShort = (who: string, target: string, source: string, need: number, left: number, flat = false): string =>
  `${who} stops at the edge of ${areaOf(source)}: going in after ${target} takes ${need} feet of movement${flat ? "" : " (every foot there costs 1 extra)"}, and the way has ${left} left.`;

/** Somebody the way to another brought down. */
export const fellOnWay = (who: string, target: string, source: string): string => `${who} goes down in ${areaOf(source)} before they reach ${target}.`;

/** Why the app's own fighter does not take such a way: its damage at its most would leave them no Hit Points. */
export const staysOff = (who: string, source: string, way: "out" | "in"): string =>
  way === "out" ? `${who} stays in ${areaOf(source)}: the way out could bring them down.` : `${who} does not go into ${areaOf(source)}: the way in could bring them down.`;

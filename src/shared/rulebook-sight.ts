// Who sees whom where a spell's area is Heavily Obscured, in a fight of a world played the Full way
// (docs/rulebook.md R116).
//
// rules-glossary/rules-definitions/heavily-obscured: "You have the Blinded condition while trying to see something in
// a Heavily Obscured space." playing-the-game/exploration/vision-and-light/obscured-areas: "A Heavily Obscured
// area—such as an area with Darkness, heavy fog, or dense foliage—is opaque." So nobody sees whoever stands in one,
// and whoever stands in one sees nobody: sight passes out of what is opaque no more than into it.
//
// What that does is said elsewhere in the book, and the app holds to each:
// - playing-the-game/combat/making-an-attack: "When you make an attack roll against a target you can't see, you have
//   Disadvantage on the roll." "When a creature can't see you, you have Advantage on attack rolls against it."
// - playing-the-game/combat/melee-attacks/opportunity-attacks: "You can make an Opportunity Attack when a creature
//   that you can see leaves your reach".
// - playing-the-game/combat/ranged-attacks/ranged-attacks-in-close-combat: "an enemy who can see you".
// - A Reaction that answers "an attacker that you can see" (Uncanny Dodge) or "a creature that you can see" (Cutting
//   Words).
//
// Who sees all the same:
// - rules-glossary/rules-definitions/blindsight: "Within that range, you can see anything that isn't behind Total
//   Cover even if you have the Blinded condition or are in Darkness."
// - rules-glossary/rules-definitions/truesight: "You can see in normal and magical Darkness." And a Warlock's Devil's
//   Sight (classes/warlock/eldritch-invocation-options/devils-sight): "You can see normally in Dim Light and
//   Darkness—both magical and nonmagical—within 120 feet of yourself." Neither says anything of fog.
// - rules-glossary/rules-definitions/immunity: "If you have Immunity to a damage type or a condition, it doesn't
//   affect you in any way." Whoever cannot be Blinded is not Blinded by looking into a cloud.
//
// The app has no map. Who stands in an area is what a line of the fight left on them ("within",
// src/shared/rulebook-lasting.ts). Blindsight has a range, and the app keeps no distances: one of 10 feet is taken to
// reach whoever stands beside them or trades a blow by hand with them, and one of 30 feet or more to reach across the
// fight.

import { ownDoes } from "./rulebook-own-now.ts";
import { areaOf, standsIn } from "./rulebook-area.ts";
import type { Given } from "./rulebook-lasting.ts";

/** The spells whose area is Heavily Obscured, by name in the book. `dark`: it is magical Darkness, which more senses see in. */
export const OBSCURED: Readonly<Record<string, { dark?: true }>> = {
  // spells/spell-descriptions/fog-cloud: "The Sphere is Heavily Obscured."
  "Fog Cloud": {},
  // spells/spell-descriptions/stinking-cloud: "The cloud is Heavily Obscured."
  "Stinking Cloud": {},
  // spells/spell-descriptions/darkness: "magical Darkness spreads from a point within range and fills a
  // 15-foot-radius Sphere." rules-glossary/rules-definitions/darkness: "An area of Darkness is Heavily Obscured."
  Darkness: { dark: true },
  // And what is no spell: monsters-a-z/darkmantle, "Magical Darkness fills a 15-foot Emanation originating from the
  // darkmantle." "Darkvision can't penetrate this area, and no light can illuminate it."
  "Darkness Aura": { dark: true },
  // spells/spell-descriptions/sleet-storm: "The area is Heavily Obscured, and exposed flames in the area are doused."
  "Sleet Storm": {},
  // monsters-a-z/giant-octopus: "The Cube is Heavily Obscured for 1 minute or until a strong current or similar effect
  // disperses the ink."
  "Ink Cloud": {},
};

const hiding = (source: string): { dark?: true } | undefined => {
  const own = ownDoes(source)?.hides;
  return OBSCURED[source] ?? (own === "dark" ? { dark: true } : own ? {} : undefined);
};

/** Whether a spell's area hides whoever stands in it. */
export const isObscured = (source: string): boolean => hiding(source) !== undefined;
/** Whether it is magical Darkness that does. */
export const isDark = (source: string): boolean => hiding(source)?.dark === true;

/** What keeps somebody from being seen where no light falls on them (rulebook-lit.ts, docs/rulebook.md R244). Nobody is in the area of any spell there. */
export const DARK = "dark";
const whereIn = (source: string): string => (source === DARK ? "the dark" : areaOf(source));

/** What somebody has to see with where others see nothing. */
export interface Sight {
  /** Blindsight of 30 feet or more, or Immunity to the Blinded condition: wherever the other stands. */
  all: boolean;
  /** Blindsight of 10 feet: whoever is within their reach. */
  close: boolean;
  /** Truesight or Devil's Sight: in magical Darkness, and not in fog. */
  dark: boolean;
}

export const NO_SIGHT: Sight = { all: false, close: false, dark: false };

/** The Heavily Obscured areas somebody stands in. */
export const obscuring = (on: readonly Given[], personId: number): Given[] => standsIn(on, personId).filter((g) => isObscured(g.source));

/** Whether somebody's senses see in an area. `close`: the one they look at is within their reach. */
const seesIn = (sight: Sight, source: string, close: boolean): boolean => sight.all || (sight.close && close) || (sight.dark && hiding(source)?.dark === true);

/** The area that keeps one from seeing another, and which of the two stands in it. */
export interface Unseen {
  source: string;
  inside: "seen" | "looker";
}

/**
 * What keeps `looker` from seeing `seen`: the first Heavily Obscured area either of them stands in that the looker's
 * senses do not see in. Undefined when nothing does. `close`: the two are within the looker's reach of each other.
 */
export function unseenIn(on: readonly Given[], looker: number, seen: number, sight: Sight, close: boolean): Unseen | undefined {
  const theirs = obscuring(on, seen).find((g) => !seesIn(sight, g.source, close));
  if (theirs) return { source: theirs.source, inside: "seen" };
  const own = obscuring(on, looker).find((g) => !seesIn(sight, g.source, close));
  return own ? { source: own.source, inside: "looker" } : undefined;
}

/** "Sarah cannot see Walter Brask in the fog", "Walter Brask cannot see Sarah from inside the fog": with no full stop, for a reason that goes on. */
export const unseenWhy = (looker: string, seen: string, u: Unseen): string => (u.inside === "seen" ? `${looker} cannot see ${seen} in ${whereIn(u.source)}` : `${looker} cannot see ${seen} from inside ${areaOf(u.source)}`);

/** Under an attack roll made at somebody its maker cannot see. */
export const unseenTargetWhy = (attacker: string, target: string, u: Unseen): string => `${unseenWhy(attacker, target, u)}: Disadvantage.`;
/** And at somebody who cannot see its maker. */
export const unseenAttackerWhy = (attacker: string, target: string, u: Unseen): string => `${unseenWhy(target, attacker, u)}: Advantage.`;

/** Why nobody strikes as somebody leaves their reach: "Walter Brask cannot see Sarah in the fog, and makes no Opportunity Attack." */
export const noOpening = (foe: string, mover: string, u: Unseen): string => `${unseenWhy(foe, mover, u)}, and makes no Opportunity Attack.`;
/** The same, said to whoever asked for the blow. */
export const noOpeningAsked = (foe: string, mover: string, u: Unseen): string => `${unseenWhy(foe, mover, u)}, and an Opportunity Attack is for someone they can see leave.`;

const capital = (s: string): string => `${s[0]!.toUpperCase()}${s.slice(1)}`;

/** What such an area does, in a sentence for the player's screen. */
export const hidesWords = (source: string): string => `${capital(areaOf(source))} is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.`;

/**
 * What a casting in a fight says where the area asks nothing else of those it was cast around (Fog Cloud, Darkness).
 * Who stands in it is said by what the line leaves on each of them.
 */
export const hiddenWords = (names: readonly string[], source: string): string => (names.length === 0 ? `Nobody stands in ${areaOf(source)}.` : hidesWords(source));

/** What the form of such a spell says the app keeps, after what else it keeps of it. */
export const hidesKeeps = (source: string): string =>
  `Nobody sees who stands in ${areaOf(source)}, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same${
    hiding(source)?.dark ? ", and so do Truesight and Devil's Sight" : ""
  }.`;

/**
 * The spells that are cast at "a creature you can see", by name in the book (docs/rulebook.md R117): each says so of
 * whom it is cast at, in its own words. tests/unit/rulebook-seen.test.ts holds every one against its sentence, and
 * every other spell of the book that says "you can see" of a point, a space, an object or something it does later.
 *
 * rules-glossary/rules-definitions/blinded-condition: "You can't see". rules-glossary/rules-definitions/invisible-condition:
 * "You aren't affected by any effect that requires its target to be seen unless the effect's creator can somehow see
 * you."
 */
export const SEEN_SPELLS: ReadonlySet<string> = new Set([
  // Cantrips.
  "Sacred Flame",
  // Level 1.
  "Animal Friendship",
  "Bane",
  "Charm Person",
  "Command",
  "Dissonant Whispers",
  "Healing Word",
  "Hellish Rebuke",
  "Hex",
  "Hideous Laughter",
  "Hunter's Mark",
  "Magic Missile",
  // Level 2.
  "Animal Messenger",
  "Blindness/Deafness",
  "Enlarge/Reduce",
  "Enthrall",
  "Hold Person",
  "Levitate",
  "Mind Spike",
  "Phantasmal Force",
  "Suggestion",
  // Level 3.
  "Haste",
  "Mass Healing Word",
  // Level 4.
  "Banishment",
  "Blight",
  "Charm Monster",
  "Compulsion",
  "Dominate Beast",
  "Phantasmal Killer",
  "Polymorph",
  // Level 5.
  "Dominate Person",
  "Geas",
  "Hold Monster",
  "Modify Memory",
  "Seeming",
  "Telekinesis",
  // Level 6.
  "Chain Lightning",
  "Disintegrate",
  "Eyebite",
  "Flesh to Stone",
  "Harm",
  "Heal",
  "Irresistible Dance",
  "Mass Suggestion",
  // Level 7.
  "Finger of Death",
  "Teleport",
  // Level 8.
  "Animal Shapes",
  "Befuddlement",
  "Dominate Monster",
  "Maze",
  "Power Word Stun",
  // Level 9.
  "Imprisonment",
  "Mass Heal",
  "Power Word Heal",
  "Power Word Kill",
  "True Polymorph",
]);

/** Whether a spell is cast at somebody its caster has to see. */
export const needsSight = (spell: string): boolean => SEEN_SPELLS.has(spell.replace(/\u2019/g, "'")) || ownDoes(spell)?.sees === true;

/** spells/spell-descriptions/suggestion and mass-suggestion: "that can hear and understand you" (docs/rulebook.md R268). */
const HEARD_SPELLS: ReadonlySet<string> = new Set(["Mass Suggestion", "Suggestion"]);
/** Whether a spell is cast only at somebody who can hear its caster. */
export const needsHearing = (spell: string): boolean => HEARD_SPELLS.has(spell);

/** Why its caster cannot see somebody, apart from fog: with no full stop, for a sentence that goes on. */
export const blindedWhy = (looker: string): string => `${looker} is Blinded`;
export const invisibleWhy = (seen: string): string => `${seen} is Invisible`;
export const hidWhy = (seen: string): string => `${seen} is hidden`;

/** The refusal: "Hold Person is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the fog." */
export const unseenSpell = (spell: string, why: string): string => `${spell} is for somebody its caster can see, and ${why}.`;

/** What the form of such a spell says before it is cast. */
export const SEEN_KEEPS = "It is for somebody its caster can see: not cast at whoever is Invisible, hidden or in fog to them, nor by a caster who is Blinded.";

/** The same for a spell whose area does nothing else: who stands in it, and the way out. `more`: the feet it grows by for each spell slot level above its own. */
export const hiddenKeeps = (source: string, out: number, held: boolean, more = 0): string =>
  `Whoever it is cast around stands in ${areaOf(source)} ${held ? `while ${source} is held` : "for as long as it lasts"}. ${hidesKeeps(source)} Getting out takes ${out} feet of movement${more > 0 ? `, and ${more} more for each spell slot level above the spell's own` : ""}.`;

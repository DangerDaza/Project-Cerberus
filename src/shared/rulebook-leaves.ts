// What a class feature leaves on somebody in a fight, before the server says who did it to whom, and what somebody has
// done since the turn that is on began. What is left is kept by the line that did it (src/shared/rulebook-lasting.ts).

import type { Curse } from "./rulebook-curses.ts";
import type { Given, GivenCondition, GivenId, Until } from "./rulebook-lasting.ts";

/** One thing a feature leaves on its target, as the feature's own rule has it. */
export interface Leaves {
  what: GivenId;
  until: Until;
  /** For Armor Class and Speed. "half" takes half of their Speed away, and "all" the whole of it. */
  amount?: number | "half" | "all";
  /** They make the same saving throw again as each turn of theirs ends, or one of the ability named, and a success ends it. */
  again?: true | string;
  /** Three of those saving throws that succeed end it, and three that fail bring what `then` says (Flesh to Stone). */
  thrice?: true;
  /** The damage one that fails deals; `more` dice for each spell slot level above the spell's own (Phantasmal Killer). */
  wounds?: { count: number; sides: number; kind: string; more?: number };
  /** A success ends the spell for its caster too: it was on nobody else. */
  over?: true;
  /** The ability of the saving throw made as the next turn of whoever did it begins, which ends it and, failed, sends them away (Prismatic Spray). */
  banishes?: string;
  /** A saving throw like the casting's that the app has them make at a moment of its own (src/shared/rulebook-mind.ts). */
  tries?: "hurt" | "move" | "start" | "unseen";
  /** Damage to them ends it. */
  hurt?: true;
  /** It ends as a turn of theirs does with whoever did it out of their line of sight (a Nalfeshnee's Horror Nimbus). */
  hides?: true;
  /** It is a curse's, which Remove Curse lifts (docs/rulebook.md R260). A Lamia: "the target is cursed for 1 hour. Until the curse ends, the target has the Charmed and Poisoned conditions." */
  cursed?: true;
  /** For "accursed": what the curse does (docs/rulebook.md R260). */
  curse?: Curse;
  /** So does somebody within 5 feet who takes an action to wake them (a stat block's own sleep). */
  shakes?: true;
  /** Damage to them from whoever did it, or from someone on that one's side of a fight, ends it. */
  allies?: true;
  /** It ends when whoever did it goes down or is kept from acting. */
  bound?: true;
  /** An attack roll of theirs, damage they deal or a spell they cast ends it. */
  shows?: true;
  /** When the saving throw made again fails, these take its place. */
  then?: readonly Leaves[];
  /**
   * It is theirs only while they have this condition from the same source: kept off whoever that is kept off, and
   * taken off with it. Hypnotic Pattern: "While Charmed, the creature has the Incapacitated condition and a Speed of 0."
   */
  with?: GivenId;
  /** It goes when they no longer have this condition from the same one by the same thing, however that ended (`Given.upon`). */
  upon?: GivenCondition;
  /** What takes hold of them the moment it ends, while the fight is still on (Haste's wave of lethargy). */
  after?: readonly Leaves[];
  /** It lasts this many minutes of the story, past the fight and outside one (src/shared/rulebook-lasting.ts). */
  minutes?: number;
  /** The word it was given with (Command; src/shared/rulebook-command.ts). */
  word?: string;
  /** For "resists": the damage types they have Resistance to, by the book's names. */
  kinds?: readonly string[];
  /** For "braced": the condition their saving throws to avoid or end have Advantage on, by key. */
  against?: string;
  /** For "enhanced": the ability their checks have Advantage with, by key. */
  ability?: string;
  /** An action and a Wisdom (Medicine) check against this closes it (src/shared/rulebook-wound.ts). */
  stanch?: number;
  /** An action and a Strength (Athletics) check against the spell save DC of whoever did it ends it (src/shared/rulebook-breakfree.ts). A number is the DC itself: a Net's 10. */
  breaks?: true | number;
  /**
   * Damage they take as each of their turns begins while it lasts; `more` dice for each spell slot level above the
   * spell's own. `save`: after that damage they make this saving throw against the spell save DC of whoever did it,
   * and a success ends what that casting left on them (Searing Smite: "the target takes 1d6 Fire damage and then
   * makes a Constitution saving throw").
   */
  starts?: { count: number; sides: number; kind: string; more?: number; save?: string };
  /**
   * For "within", a spell's area that stays (src/shared/rulebook-area.ts): the saving throw each of their turns begins
   * with there, against the spell save DC of whoever did it, and what a failed one leaves on them. With
   * `when: "end"` it is the saving throw each of their turns ends with there.
   */
  enters?: { ability: string; leaves: readonly Leaves[]; when?: "end"; hurts?: AreaHurts & { more?: number }; once?: true; begins?: true; comes?: true; drops?: true; pushes?: number; times?: number; timesMore?: number };
  /** For "within": the feet of movement that take them out of it. */
  out?: number;
  /** For "within": the feet more that it takes for each spell slot level above the spell's own (Fog Cloud). */
  outMore?: number;
  /** For "within": the area is no Difficult Terrain, and a foot of movement there costs a foot (Moonbeam). */
  flat?: true;
  /** For "within": the area is around its caster and moves with them (Spirit Guardians' Emanation). */
  around?: true;
  /** For "within": it asks its saving throw only of the caster's enemies, and nobody else is said to be in it (Guardian of Faith: "Any enemy that moves to a space"). */
  foes?: true;
  /** For "within": the area is gone once it has dealt this much damage in all (Guardian of Faith: "when it has dealt a total of 60 damage"). */
  most?: number;
  /**
   * For "within": the damage the area deals to whoever travels in it, for every `per` feet of the way
   * (src/shared/rulebook-area.ts). Spike Growth: "When a creature moves into or within the area, it takes 2d4
   * Piercing damage for every 5 feet it travels."
   */
  walks?: { count: number; sides: number; kind: string; per: number };
  /**
   * It is not the spell's to end: left by a spell that is held, it stays when that spell ends, and lasts by its own
   * rule. Sleet Storm: "it must succeed on a Dexterity saving throw or have the Prone condition", which is theirs
   * until they get up, whatever becomes of the storm.
   */
  loose?: true;
  /** This much more `amount` for each spell slot level above the spell's own. Here and below: for spells of the world's own (docs/rulebook.md R200). */
  amountMore?: number;
  /** The dice it takes off a roll, or adds to a damage roll. */
  dice?: { count: number; sides: number };
  /** Nothing but what lifts it ends it: no end of a fight, no rest and no new scene (`Given.lasts`; rulebook-bonds.ts). */
  lasts?: true;
  /** With `until: "minute"`: it lasts so many rounds in place of ten, and to the end of that turn (`Given.rounds`). */
  rounds?: number;
  /** It stays until they finish a Long Rest, and adds up (`Given.rest`). */
  rest?: true;
  /** An attack roll of whoever did it, damage they deal or a saving throw they ask for ends it. "others": only at somebody else, and so does damage from an ally of theirs. */
  fades?: "any" | "others";
  /** On a map it holds only within this many feet of whoever did it. */
  near?: number;
  /** It is theirs for as long as they are in the same spell's area. */
  rides?: true;
  /** For "reshaped": how it ends before its time, or does not end at all (`Given.frail`, `Given.endures`). */
  frail?: true;
  endures?: true;
  /** For "charged": it is used up by a hit, or by the shot (Basic Poison; `Given.coat`). */
  coat?: Given["coat"];
}

/**
 * The damage a spell's area deals with its saving throw to whoever stays in it (src/shared/rulebook-area.ts).
 * Moonbeam: "On a failed save, a creature takes 2d10 Radiant damage", and "On a successful save, a creature takes
 * half as much damage only" (`half`). On a spell as it is written, `more` is the dice it gains for each spell slot
 * level above its own: "The damage increases by 1d10 for each spell slot level above 2."
 */
export interface AreaHurts {
  count: number;
  sides: number;
  /** Damage of a number with no dice: "taking 20 Radiant damage on a failed save" (Guardian of Faith). */
  plus?: number;
  kind: string;
  half?: true;
  /** As much again of another type, thrown apart. */
  and?: string;
}

/** What a spell's casting adds to what it leaves: that it is a spell's, and the spell it lasts with while that is held. */
export interface FromSpell {
  held: boolean;
  /** The caster's spell save DC, for what is rolled against it later. */
  dc?: number;
  /** How many levels above the spell's own the spell slot was. */
  above?: number;
}

/** What is left on one person by one use, as the line keeps it. */
export function givenFrom(leaves: readonly Leaves[], to: { personId: number; who: string; speed: number; dex?: number }, by: number, source: string, save?: { ability: string; dc: number; worse?: true }, spell?: FromSpell): Given[] {
  return leaves.map((l) => ({
    what: l.what,
    personId: to.personId,
    who: to.who,
    by,
    source,
    until: l.until,
    // rules-glossary/rules-definitions/round-down: half of a Speed of 25 is 12, so 13 feet come off it.
    ...(l.amount === "half" ? { amount: -(to.speed - Math.floor(to.speed / 2)) } : l.amount === "all" ? { amount: -to.speed } : l.amount !== undefined ? { amount: l.amount + (l.amountMore ?? 0) * (spell?.above ?? 0) } : {}),
    ...(l.dice ? { dice: { ...l.dice, plus: 0 } } : {}),
    ...(l.rest ? { rest: true as const } : {}),
    ...(l.fades ? { fades: l.fades } : {}),
    ...(l.near !== undefined ? { near: l.near } : {}),
    ...(l.rides ? { rides: true as const } : {}),
    ...(l.what === "ac-base" && to.dex !== undefined ? { dex: to.dex } : {}),
    // A spell with no roll as it is cast names the ability itself (Power Word Stun): against its own save DC.
    ...(l.again && (save || (l.again !== true && spell?.dc !== undefined))
      ? {
          save: {
            ...(save ?? { ability: String(l.again), dc: spell!.dc! }),
            ...(l.again === true ? {} : { ability: l.again }),
            ...(l.thrice ? { thrice: true as const } : {}),
            ...(l.wounds ? { wounds: { count: l.wounds.count + (l.wounds.more ?? 0) * (spell?.above ?? 0), sides: l.wounds.sides, kind: l.wounds.kind } } : {}),
            ...(l.over ? { over: true as const } : {}),
          },
        }
      : {}),
    ...(l.banishes ? { banishes: { ability: l.banishes, dc: spell?.dc ?? save?.dc ?? 0 } } : {}),
    ...(l.tries ? { tries: { ability: save?.ability ?? "wis", dc: spell?.dc ?? save?.dc ?? 0, when: l.tries } } : {}),
    ...(l.hurt ? { hurt: true as const } : {}),
    ...(l.hides ? { hides: true as const } : {}),
    ...(l.curse ? { curse: l.curse } : l.cursed ? { curse: {} } : {}),
    ...(l.shakes ? { shakes: true as const } : {}),
    ...(l.allies ? { allies: true as const } : {}),
    ...(l.bound ? { bound: true as const } : {}),
    ...(l.shows ? { shows: true as const } : {}),
    ...(l.minutes !== undefined ? { minutes: l.minutes } : {}),
    ...(l.lasts ? { lasts: true as const } : {}),
    ...(l.frail ? { frail: true as const } : {}),
    ...(l.endures ? { endures: true as const } : {}),
    ...(l.rounds !== undefined ? { rounds: l.rounds } : {}),
    ...(l.word !== undefined ? { word: l.word } : {}),
    ...(l.kinds !== undefined ? { kinds: [...l.kinds] } : {}),
    ...(l.against !== undefined ? { against: l.against } : {}),
    ...(l.ability !== undefined ? { ability: l.ability } : {}),
    ...(l.stanch ? { stanch: l.stanch } : {}),
    ...(l.breaks ? { breaks: l.breaks === true ? (spell?.dc ?? save?.dc ?? 0) : l.breaks } : {}),
    ...(l.coat ? { coat: { ...l.coat } } : {}),
    ...(l.starts
      ? { starts: { count: l.starts.count + (l.starts.more ?? 0) * (spell?.above ?? 0), sides: l.starts.sides, kind: l.starts.kind, ...(l.starts.save ? { save: { ability: l.starts.save, dc: spell?.dc ?? save?.dc ?? 0 } } : {}) } }
      : {}),
    ...(l.enters
      ? {
          enters: {
            ability: l.enters.ability,
            dc: spell?.dc ?? save?.dc ?? 0,
            then: givenFrom(l.enters.leaves, to, by, source, undefined, spell),
            ...(l.enters.when ? { when: l.enters.when } : {}),
            ...(l.enters.hurts ? { hurts: { count: l.enters.hurts.count + (l.enters.hurts.more ?? 0) * (spell?.above ?? 0), sides: l.enters.hurts.sides, ...(l.enters.hurts.plus ? { plus: l.enters.hurts.plus } : {}), kind: l.enters.hurts.kind, ...(l.enters.hurts.half ? { half: true as const } : {}), ...(l.enters.hurts.and ? { and: l.enters.hurts.and } : {}) } } : {}),
            ...(l.enters.times ? { times: l.enters.times + (l.enters.timesMore ?? 0) * (spell?.above ?? 0) } : {}),
            ...(l.enters.once ? { once: true as const } : {}),
            ...(l.enters.begins ? { begins: true as const } : {}),
            ...(l.enters.comes ? { comes: true as const } : {}),
            ...(l.enters.pushes ? { pushes: l.enters.pushes } : {}),
            ...(l.enters.drops ? { drops: true as const } : {}),
          },
        }
      : {}),
    ...(l.out !== undefined ? { out: l.out + (l.outMore ?? 0) * (spell?.above ?? 0) } : {}),
    ...(l.flat ? { flat: true as const } : {}),
    ...(l.around ? { around: true as const } : {}),
    ...(l.foes ? { foes: true as const } : {}),
    ...(l.most !== undefined ? { most: l.most } : {}),
    ...(l.walks ? { walks: { ...l.walks } } : {}),
    ...(spell ? { cast: true as const, ...(spell.held && !l.loose ? { spell: source } : {}) } : {}),
    ...(l.upon ? { upon: l.upon } : {}),
    // What a second failure brings can ask for saves of its own: a Silver Dragon's Paralyzing Breath.
    ...(l.then && save ? { then: l.then.flatMap((t) => givenFrom([t], to, by, source, t.again ? save : undefined, spell)) } : {}),
    // What follows a spell's end is the spell's still, and is held by nobody: it lasts by its own rule.
    ...(l.after ? { after: givenFrom(l.after, to, by, source, undefined, spell ? { held: false } : undefined) } : {}),
  }));
}

/**
 * The weapons a Monk's features follow a hit with (classes/monk/monk-class-features/level-1-martial-arts): "Simple
 * Melee weapons" and "Martial Melee weapons that have the Light property", by the book's own weapon table
 * (equipment/weapons). An Unarmed Strike is named beside them wherever they are.
 */
export const MONK_WEAPONS: readonly string[] = ["Club", "Dagger", "Greatclub", "Handaxe", "Javelin", "Light Hammer", "Mace", "Quarterstaff", "Sickle", "Spear", "Scimitar", "Shortsword"];
/** The book's other weapons, which are none of a Monk's. */
export const OTHER_WEAPONS: readonly string[] = [
  "Dart",
  "Light Crossbow",
  "Shortbow",
  "Sling",
  "Battleaxe",
  "Flail",
  "Glaive",
  "Greataxe",
  "Greatsword",
  "Halberd",
  "Lance",
  "Longsword",
  "Maul",
  "Morningstar",
  "Pike",
  "Rapier",
  "Trident",
  "War Pick",
  "Warhammer",
  "Whip",
  "Blowgun",
  "Hand Crossbow",
  "Heavy Crossbow",
  "Longbow",
  "Musket",
  "Pistol",
];
const named = (list: readonly string[], name: string): boolean => list.some((w) => w.toLowerCase() === name.trim().toLowerCase());
/** Whether a hit with an attack of this name can be followed by what follows "a Monk weapon or an Unarmed Strike". An attack the book has no weapon for is the sheet's own, and counts. */
export const monkHit = (name: string): boolean => !named(OTHER_WEAPONS, name);
/** Whether a hit was a strike of a Flurry of Blows: one of the Unarmed Strikes the Flurry gave the turn (src/shared/rulebook-turn.ts). */
export const flurryHit = (h: HitDone): boolean => h.strike;

export interface DoneLine {
  fight?: { type: string; turn?: number; next?: string; over?: boolean };
  attack?: { personId: number; targetId: number; name: string; how: string; hit: boolean; extras?: readonly string[] };
  /** A spell's attack roll that hits is a hit like any other. */
  cast?: { personId: number; spell: string; results: readonly { targetId: number; attack?: { hit: boolean; how: string } }[] };
  use?: { personId: number; action: string; what?: string };
  /** What the line cost of the turn: "strike" is one of the Unarmed Strikes a Flurry of Blows gave. */
  spends?: { costs: readonly string[] };
}

/** A hit somebody landed since the turn that is on began. */
export interface HitDone {
  targetId: number;
  /** The attack's name. */
  name: string;
  how: string;
  /** The class's ticks that counted in it. */
  extras: readonly string[];
  /** It was one of the Unarmed Strikes a Flurry of Blows gave. */
  strike: boolean;
}

/** What somebody has done since the turn that is on began, whoever's turn it is. */
export interface TurnDone {
  /** The hits they landed. */
  hits: HitDone[];
  /** The features they used, by the action's id, as often as they used each. */
  used: string[];
}

/** Read from the lines of the scene. Null when no fight is on: then nothing is counted by turns. */
export function turnDone(lines: readonly (DoneLine | null | undefined)[], personId: number): TurnDone | null {
  let fighting = false;
  let done: TurnDone = { hits: [], used: [] };
  for (const l of lines) {
    const f = l?.fight;
    if (f?.type === "start") fighting = true;
    if (f?.type === "end" || (f?.type === "leave" && f.over)) fighting = false;
    if (f && (f.type === "start" || f.type === "end" || f.type === "turn" || f.type === "leave")) done = { hits: [], used: [] };
    if (!fighting) continue;
    const a = l?.attack;
    if (a && a.personId === personId && a.hit) done.hits.push({ targetId: a.targetId, name: a.name, how: a.how, extras: a.extras ?? [], strike: l?.spends?.costs.includes("strike") === true });
    if (l?.cast?.personId === personId) for (const r of l.cast.results) if (r.attack?.hit) done.hits.push({ targetId: r.targetId, name: l.cast.spell, how: r.attack.how, extras: [], strike: false });
    if (l?.use && l.use.personId === personId) done.used.push(l.use.action);
  }
  return fighting ? done : null;
}

/** How often something was used this turn. */
export const timesUsed = (done: TurnDone, action: string): number => done.used.filter((a) => a === action).length;

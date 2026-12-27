// Playing by the rule book, the Full way: what a spell does to whom it was cast on for as long as its caster holds it
// with Concentration.
//
// Pure rules. A spell that is held is read back from the story's lines (heldSpells, src/shared/rulebook-spells.ts),
// with whom its casting named and what was chosen with it. So it holds outside a fight as well as in one, and ends
// when the Concentration does: another spell held, a failed saving throw, a new scene, a Long Rest.
//
// Every entry is held against the spell's sentence in the book by tests/unit/rulebook-held.test.ts.

import type { DamagePart } from "./rulebook-attack.ts";
import { classKeyOf, markDie, type ClassState } from "./rulebook-classes.ts";
import type { DamageType } from "./rulebook-full.ts";
import { ABILITIES, ABILITY_NAME, SKILLS } from "./rulebook-play.ts";
import type { HeldSpell } from "./rulebook-spells.ts";

export interface HeldRule {
  /** The most creatures one casting is for, at the spell's own level. */
  most: number;
  /** "You can target one additional creature for each spell slot level above" its own. */
  more?: true;
  /** Cast on nobody, it is on its caster: a spell of touch on "a willing creature". */
  self?: true;
  /** It is for another creature, and has to be said which. */
  other?: true;
  /** What its words have the caster choose with the casting. */
  choice?: { what: string; options: readonly string[] };
  /** What the app does while it is held, in words for the form it is cast from. */
  keeps: string;
}

/** The types Resistance names: every one but Force and Psychic. */
export const RESISTANCE_TYPES: readonly DamageType[] = ["Acid", "Bludgeoning", "Cold", "Fire", "Lightning", "Necrotic", "Piercing", "Poison", "Radiant", "Slashing", "Thunder"];

/** By the spell's name in the book. */
export const HELD_RULES: Readonly<Record<string, HeldRule>> = {
  // "You touch a willing creature and choose a skill. Until the spell ends, the creature adds 1d4 to any ability check
  // using the chosen skill."
  Guidance: { most: 1, self: true, choice: { what: "skill", options: SKILLS.map((s) => s.name) }, keeps: "While it is held, the app adds 1d4 to their ability checks with the chosen skill." },
  // "A willing creature you touch is imbued with bravery. Until the spell ends, the creature is immune to the
  // Frightened condition and gains Temporary Hit Points equal to your spellcasting ability modifier at the start of
  // each of its turns." "You can target one additional creature for each spell slot level above 1."
  Heroism: { most: 1, more: true, self: true, keeps: "While it is held, nothing Frightened counts for them, and the app gives them the Temporary Hit Points as each of their turns begins. Outside a fight they have them at once." },
  // "You place a curse on a creature that you can see within range. Until the spell ends, you deal an extra 1d6
  // Necrotic damage to the target whenever you hit it with an attack roll. Also, choose one ability when you cast the
  // spell. The target has Disadvantage on ability checks made with the chosen ability."
  Hex: { most: 1, other: true, choice: { what: "ability", options: ABILITIES.map((a) => ABILITY_NAME[a]) }, keeps: "While it is held, the app adds 1d6 Necrotic damage to every attack roll of theirs that hits the creature it is on, and that creature has Disadvantage on checks with the chosen ability." },
  // "You magically mark one creature you can see within range as your quarry. Until the spell ends, you deal an extra
  // 1d6 Force damage to the target whenever you hit it with an attack roll."
  "Hunter's Mark": { most: 1, other: true, keeps: "While it is held, the app adds 1d6 Force damage to every attack roll of theirs that hits the creature it is on." },
  // "You touch a willing creature and choose a damage type: Acid, Bludgeoning, Cold, Fire, Lightning, Necrotic,
  // Piercing, Poison, Radiant, Slashing, or Thunder. When the creature takes damage of the chosen type before the
  // spell ends, the creature reduces the total damage taken by 1d4. A creature can benefit from this spell only once
  // per turn."
  Resistance: { most: 1, self: true, choice: { what: "damage type", options: RESISTANCE_TYPES }, keeps: "While it is held, the app takes 1d4 off damage of the chosen type that they take, once a turn." },
};

/** A spell's name with a plain apostrophe: the book writes "Hunter\u2019s Mark". */
export const plainName = (name: string): string => name.replace(/\u2019/g, "'");

export const heldRule = (name: string): HeldRule | undefined => HELD_RULES[plainName(name)];

/** The most creatures a casting of it is for with a spell slot of a level. */
export const heldMost = (rule: HeldRule, level: number, slot: number): number => rule.most + (rule.more && level > 0 ? Math.max(0, slot - level) : 0);

/**
 * The spells that mark one creature for more damage from their caster's hits. Both say the same of moving on: "If the
 * target drops to 0 Hit Points before this spell ends, you can take a Bonus Action" to put it on a new creature.
 */
export const MARKS: Readonly<Record<string, { sides: number; kind: DamageType }>> = {
  Hex: { sides: 6, kind: "Necrotic" },
  "Hunter's Mark": { sides: 6, kind: "Force" },
};
export const isMark = (spell: string): boolean => MARKS[plainName(spell)] !== undefined;

/** The mark someone holds, when the app knows whom it is on. */
export const markOf = (held: readonly HeldSpell[], by: number): HeldSpell | undefined => held.find((h) => h.by === by && isMark(h.spell) && h.on.length > 0);

/** What a hit on the creature someone's mark is on deals besides, and why. Nothing against anyone else. */
export function markStrike(held: readonly HeldSpell[], by: number, target: number, cls: ClassState | null | undefined): { damage: DamagePart; why: string; advantage?: string } | null {
  const mine = markOf(held, by);
  const mark = mine ? MARKS[plainName(mine.spell)] : undefined;
  if (!mine || !mark || !mine.on.includes(target)) return null;
  const ranger = plainName(mine.spell) === "Hunter's Mark" && cls && classKeyOf(cls.cls) === "ranger" ? cls.level : 0;
  // classes/ranger/ranger-class-features/level-20-foe-slayer: "The damage die of your Hunter's Mark is a d10 rather than a d6."
  const sides = ranger > 0 ? markDie(ranger) : mark.sides;
  return {
    damage: { count: 1, sides, plus: 0, kind: mark.kind },
    why: `${plainName(mine.spell)}: 1d${sides} ${mark.kind} damage more.`,
    // classes/ranger/ranger-class-features/level-17-precise-hunter: "You have Advantage on attack rolls against the creature currently marked by your Hunter's Mark."
    ...(ranger >= 17 ? { advantage: "Precise Hunter: Advantage against the creature they marked." } : {}),
  };
}

/** Why someone's check with an ability has Disadvantage: every Hex on them that chose it. */
export const hexedChecks = (held: readonly HeldSpell[], personId: number, ability: string): string[] =>
  held.some((h) => h.spell === "Hex" && h.on.includes(personId) && h.choice === ability) ? [`Hex: Disadvantage on ${ability} checks.`] : [];

/** Whether a Guidance held on someone is for this skill. One d4, however many hold one: the same spell does not add up. */
export const guided = (held: readonly HeldSpell[], personId: number, skill: string): boolean => skill !== "" && held.some((h) => h.spell === "Guidance" && h.on.includes(personId) && h.choice === skill);

/** Whether a Resistance held on someone is for one of these damage types, and which. */
export const wardedAgainst = (held: readonly HeldSpell[], personId: number, kinds: readonly string[]): string => held.find((h) => h.spell === "Resistance" && h.on.includes(personId) && kinds.includes(h.choice))?.choice ?? "";

/** Everyone whose Heroism is on someone. */
export const heartenedBy = (held: readonly HeldSpell[], personId: number): number[] => held.filter((h) => h.spell === "Heroism" && h.on.includes(personId)).map((h) => h.by);

/** The conditions a held spell keeps from counting for someone, by key. */
export const heldProof = (held: readonly HeldSpell[], personId: number): string[] => (heartenedBy(held, personId).length > 0 ? ["frightened"] : []);

/** A change to someone's Hit Points inside a line. */
interface Blow {
  book?: { personId?: number; eased?: number };
  stood?: { before: { hp: number }; after: { hp: number } };
}
export interface TurnLine extends Blow {
  fight?: { type: string; over?: boolean; next?: string };
  cast?: { results: readonly Blow[] };
  use?: { results?: readonly Blow[] };
}

/** Whether somebody dropped to 0 Hit Points in the turn of a fight that is on now. Outside a fight there are no turns: never. */
export function droppedThisTurn(lines: readonly (TurnLine | null | undefined)[], personId: number): boolean {
  let fighting = false;
  let dropped = false;
  for (const l of lines) {
    if (!l) continue;
    const f = l.fight;
    if (f?.type === "start") fighting = true;
    if (f?.type === "end" || (f?.type === "leave" && f.over)) fighting = false;
    // A new turn begins with the line that hands it on.
    if (f?.type === "start" || f?.type === "turn" || (f?.type === "leave" && f.next !== "")) dropped = false;
    for (const b of [l, ...(l.cast?.results ?? []), ...(l.use?.results ?? [])]) if (b.book?.personId === personId && b.stood && b.stood.before.hp > 0 && b.stood.after.hp === 0) dropped = true;
  }
  return fighting && dropped;
}

/** Whether a Resistance has eased a blow for somebody in the turn of a fight that is on now: "only once per turn". Outside a fight there are no turns: never. */
export function easedThisTurn(lines: readonly (TurnLine | null | undefined)[], personId: number): boolean {
  let fighting = false;
  let eased = false;
  for (const l of lines) {
    if (!l) continue;
    const f = l.fight;
    if (f?.type === "start") fighting = true;
    if (f?.type === "end" || (f?.type === "leave" && f.over)) fighting = false;
    if (f?.type === "start" || f?.type === "turn" || (f?.type === "leave" && f.next !== "")) eased = false;
    for (const b of [l, ...(l.cast?.results ?? []), ...(l.use?.results ?? [])]) if (b.book?.personId === personId && (b.book.eased ?? 0) > 0) eased = true;
  }
  return fighting && eased;
}

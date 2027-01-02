// Attacks, for a world played the Full way by the rule book (SRD 5.2.1).
//
// Pure rules: no database and no dice of its own. Whoever calls hands the dice
// in, so that the server's die is the only one ever thrown. Each rule names
// the section of the book it comes from, and tests/unit/rulebook-attack.test.ts
// holds each one against the book's own words and numbers.
//
// An attack is three things (playing-the-game/d20-tests/attack-rolls):
//
// 1. a d20 with a bonus, against the target's Armor Class;
// 2. on a hit, damage dice and a modifier, of a type;
// 3. whatever else the book prints after the damage ("If the target is a
//    Large or smaller creature, it has the Prone condition"). The app shows
//    that to the player and does not play it.

import { groundStrikes } from "./rulebook-subpath.ts";
import { readMultiattack } from "./rulebook-multiattack.ts";
import { actsFromStatBlock, usesOf, type ActWords } from "./rulebook-acts.ts";
import { martialArtsEnded } from "./rulebook-armor.ts";
import type { MasteryDone } from "./rulebook-mastery.ts";
import { imageSays, type ImageHit } from "./rulebook-image.ts";
import type { Ability, RuleStatBlock, WeaponEntry } from "./rulebook.ts";
import { hasFeature, withLuck } from "./rulebook-features.ts";
import { damageAgainst, damageTypeFrom, type DamageType, type Standing, type Vitals } from "./rulebook-full.ts";
import { ABILITY_NAME, BOOK_EFFECTS, abilityModifier, bookCondition, signed, type RollMode, type Sheet } from "./rulebook-play.ts";

// ---- an attack on a sheet -----------------------------------------------------------

/** One lot of damage a hit deals: dice and a number added once, of one type. */
export interface DamagePart {
  /** How many dice. 0 for an amount that is not rolled, such as a Blowgun's 1. */
  count: number;
  /** Sides of each die. 0 when no die is rolled. */
  sides: number;
  /** Added once after the dice; may be below 0. The whole of an amount that is not rolled. */
  plus: number;
  kind: DamageType | "";
}

/** Whether it is made hand to hand, from a distance, or either way (a Dagger, a Spear). */
export type AttackReach = "melee" | "ranged" | "either";

export interface Attack {
  name: string;
  reach: AttackReach;
  /** How far it reaches, as the book writes it: "reach 5 ft.", "range 80/320 ft.". For the player to read. */
  span: string;
  /** Added to the d20. */
  bonus: number;
  /** What a hit deals, in the order the book prints it. May be empty: some attacks only take hold. */
  damage: DamagePart[];
  /** What else the book says of it. Shown to the player; the app does not play it. */
  rider: string;
}

export const ATTACKS_MOST = 12;
export const ATTACK_NAME_MOST = 60;
export const ATTACK_SPAN_MOST = 60;
export const ATTACK_RIDER_MOST = 700;
export const ATTACK_BONUS_LOW = -10;
export const ATTACK_BONUS_HIGH = 30;
export const DAMAGE_PARTS_MOST = 4;
export const DICE_MOST = 40;
export const SIDES_MOST = 100;
export const PLUS_LOW = -20;
export const PLUS_HIGH = 200;

const MINUS = /[-\u2212\u2013]/;
const DICE = /^(\d+)d(\d+)(?:\s*([+\-\u2212\u2013])\s*(\d+))?$/;
const whole = (n: unknown, low: number, high: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= low && n <= high;

/** Reads the attacks of a sheet as they were sent. Anything out of bounds is refused in words, never mended quietly. */
export function readAttacks(raw: unknown): { attacks: Attack[] } | { problem: string } {
  if (raw === undefined || raw === null) return { attacks: [] };
  if (!Array.isArray(raw)) return { problem: "A sheet's attacks are a list." };
  if (raw.length > ATTACKS_MOST) return { problem: `A sheet holds at most ${ATTACKS_MOST} attacks.` };
  const attacks: Attack[] = [];
  const names = new Set<string>();
  for (const one of raw) {
    if (typeof one !== "object" || one === null) return { problem: "Each attack has a name, a bonus and its damage." };
    const a = one as Record<string, unknown>;
    const name = typeof a.name === "string" ? a.name.trim() : "";
    if (!name) return { problem: "Each attack needs a name." };
    if (name.length > ATTACK_NAME_MOST) return { problem: `An attack's name can be ${ATTACK_NAME_MOST} letters at most.` };
    if (names.has(name.toLowerCase())) return { problem: `There are two attacks called "${name}". Give each its own name.` };
    names.add(name.toLowerCase());
    if (a.reach !== "melee" && a.reach !== "ranged" && a.reach !== "either") return { problem: `"${name}" must be melee, ranged or either.` };
    if (!whole(a.bonus, ATTACK_BONUS_LOW, ATTACK_BONUS_HIGH)) return { problem: `The bonus of "${name}" must be a whole number from ${ATTACK_BONUS_LOW} to ${ATTACK_BONUS_HIGH}.` };
    const span = typeof a.span === "string" ? a.span.trim() : "";
    if (span.length > ATTACK_SPAN_MOST) return { problem: `How far "${name}" reaches can be ${ATTACK_SPAN_MOST} letters at most.` };
    const rider = typeof a.rider === "string" ? a.rider.trim() : "";
    if (rider.length > ATTACK_RIDER_MOST) return { problem: `What else "${name}" does can be ${ATTACK_RIDER_MOST} letters at most.` };
    if (!Array.isArray(a.damage)) return { problem: `"${name}" needs its damage, even if that is none.` };
    if (a.damage.length > DAMAGE_PARTS_MOST) return { problem: `"${name}" can deal at most ${DAMAGE_PARTS_MOST} kinds of damage.` };
    const damage: DamagePart[] = [];
    for (const p of a.damage) {
      const part = (typeof p === "object" && p !== null ? p : {}) as Record<string, unknown>;
      if (!whole(part.count, 0, DICE_MOST)) return { problem: `The damage of "${name}" rolls from 0 to ${DICE_MOST} dice.` };
      if (!whole(part.sides, 0, SIDES_MOST)) return { problem: `A die of "${name}" has at most ${SIDES_MOST} sides.` };
      if (part.count > 0 && part.sides < 2) return { problem: `A die of "${name}" needs at least 2 sides.` };
      if (!whole(part.plus, PLUS_LOW, PLUS_HIGH)) return { problem: `What is added to the damage of "${name}" must be a whole number from ${PLUS_LOW} to ${PLUS_HIGH}.` };
      const kind = part.kind === "" || part.kind === undefined ? "" : typeof part.kind === "string" ? damageTypeFrom(part.kind) : undefined;
      if (kind === undefined) return { problem: `"${String(part.kind)}" is not one of the rule book's types of damage.` };
      damage.push({ count: part.count, sides: part.count === 0 ? 0 : part.sides, plus: part.plus, kind });
    }
    attacks.push({ name, reach: a.reach, span, bonus: a.bonus, damage, rider });
  }
  return { attacks };
}

/** "1d8 + 3 Slashing", "2d6 Fire", "1 Piercing". */
export function partWords(p: DamagePart): string {
  const dice = p.count > 0 ? `${p.count}d${p.sides}` : "";
  const plus = p.count > 0 ? (p.plus > 0 ? ` + ${p.plus}` : p.plus < 0 ? ` - ${Math.abs(p.plus)}` : "") : String(p.plus);
  return `${dice}${plus}${p.kind ? ` ${p.kind}` : ""}`.trim();
}

/** "1d8 + 3 Slashing plus 1d6 Fire", or "no damage". */
export function damageWords(parts: readonly DamagePart[]): string {
  return parts.length === 0 ? "no damage" : parts.map(partWords).join(" plus ");
}

/** "Longsword: +5 to hit, reach 5 ft. 1d8 + 3 Slashing." */
export function attackWords(a: Attack): string {
  return `${a.name}: ${signed(a.bonus)} to hit${a.span ? `, ${a.span.replace(/\.$/, "")}` : ""}. ${damageWords(a.damage)}.`;
}

/**
 * Damage as a person types it: "1d8 + 3", "2d6", "1d4 - 1", or a plain "1"
 * for an amount that is not rolled.
 */
export function readDice(text: string, kind: DamageType | "" = ""): DamagePart | undefined {
  const t = text.trim();
  if (/^\d+$/.test(t)) return whole(Number(t), 0, PLUS_HIGH) ? { count: 0, sides: 0, plus: Number(t), kind } : undefined;
  const d = DICE.exec(t);
  if (!d) return undefined;
  const part: DamagePart = { count: Number(d[1]), sides: Number(d[2]), plus: Number(d[4] ?? 0) * (d[3] && MINUS.test(d[3]) ? -1 : 1), kind };
  return whole(part.count, 1, DICE_MOST) && whole(part.sides, 2, SIDES_MOST) && whole(part.plus, PLUS_LOW, PLUS_HIGH) ? part : undefined;
}

/** What the book prints as the average of some dice: half the dice's faces, rounded down, and the number added. */
export function averageOf(p: DamagePart): number {
  return Math.floor((p.count * (p.sides + 1)) / 2) + p.plus;
}

// ---- attacks read from one of the book's stat blocks ---------------------------------

// Capitals as the book prints them: "a melee attack roll" inside a sentence is not the start of an attack.
const HEAD = /\*{0,2}(Melee or Ranged|Melee|Ranged)\*?\s*\*?Attack Roll:?\*{0,2}:?\s*/;
const BONUS = /^([+\-\u2212\u2013])\s?(\d+)(?:\s+to hit)?/;
const HIT = /\*{0,2}Hit\*{0,2}:\*{0,2}\s*/;
const FIRST = /^(\d+)(?:\s*\(([^)]*)\))?\s+([A-Za-z]+)\s+damage/;
const MORE = /^\s*,?\s*(?:plus|and)\s+(\d+)(?:\s*\(([^)]*)\))?\s+([A-Za-z]+)\s+damage/;
const ASIDE = /^\u2014or [^\u2014]*\u2014/;

function readPart(average: string, dice: string | undefined, type: string): DamagePart | undefined {
  const kind = damageTypeFrom(type);
  if (!kind) return undefined;
  if (dice === undefined) return { count: 0, sides: 0, plus: Number(average), kind };
  const d = DICE.exec(dice.trim());
  if (!d) return undefined;
  const plus = Number(d[4] ?? 0) * (d[3] && MINUS.test(d[3]) ? -1 : 1);
  return { count: Number(d[1]), sides: Number(d[2]), plus, kind };
}

const plain = (text: string): string => text.replace(/\*+/g, "").replace(/\s+/g, " ").trim();
const clip = (text: string, most: number): string => (text.length <= most ? text : `${text.slice(0, most - 1).trimEnd()}\u2026`);

/**
 * The attacks a stat block prints under its Actions, as attacks a sheet can
 * keep. The book writes each one the same way:
 *
 *   *Melee Attack Roll:* +6, reach 5 ft. *Hit:* 9 (1d10 + 4) Slashing damage
 *   plus 3 (1d6) Fire damage. If the target is ...
 *
 * - The number after the kind of attack is the bonus, already worked out. A
 *   monster "is proficient with any weapon in its stat block"
 *   (equipment/weapons/weapon-proficiency), so nothing is added to it.
 * - The dice in brackets are what is rolled; the number in front of them is
 *   only their average, which the book prints for those who would rather not
 *   roll.
 * - Damage that only sometimes applies ("plus 2 (1d4) Slashing damage if the
 *   attack roll had Advantage", "or 6 (1d8 + 2) Piercing damage if the target
 *   is Bloodied") is not among the damage here: it stays in the words, with
 *   everything else the book says after the damage. rulebook-rider.ts reads
 *   those, and what the app can do of them is done when the blow is struck.
 *
 * Six attacks in the book have no bonus of their own (five belong to creatures
 * a spell calls up and use the caster's, one hits without a roll). Those come
 * back as a note, not as an attack.
 */
export function attacksFromStatBlock(block: Pick<RuleStatBlock, "name" | "sections">): { attacks: Attack[]; notes: string[]; multiattack?: string; acts: ActWords[]; unplayed: string[] } {
  const attacks: Attack[] = [];
  const { acts, unplayed } = actsFromStatBlock(block);
  let multiattack = "";
  const notes: string[] = [];
  for (const section of block.sections) {
    for (const entry of section.entries) {
      const head = HEAD.exec(entry.text);
      if (!head) {
        if (/^multiattack\b/i.test(entry.name.trim())) multiattack = plain(entry.text);
        continue;
      }
      const name = clip(plain(entry.name), ATTACK_NAME_MOST);
      const rest = entry.text.slice(head.index + head[0].length);
      const bonus = BONUS.exec(rest);
      if (!bonus) {
        notes.push(
          /automatic hit/i.test(rest)
            ? `${name} hits without a roll, so it is not an attack the app can roll. Deal its damage from "Hit Points".`
            : `The rule book gives ${name} no bonus of its own: it uses the spell attack modifier of whoever called ${block.name} up. Add it by hand with that number.`,
        );
        continue;
      }
      const hit = HIT.exec(rest);
      const between = plain(rest.slice(bonus[0].length, hit ? hit.index : undefined)).replace(/^,\s*/, "");
      // "(with Advantage if the target is Grappled by the bugbear), reach 10 ft."
      const aside = /^\(([^)]*)\),?\s*/.exec(between);
      const span = clip((aside ? between.slice(aside[0].length) : between).replace(/\bfeet\b/g, "ft.").replace(/\bft\b(?!\.)/g, "ft.").replace(/\.\.$/, "."), ATTACK_SPAN_MOST);
      const reach: AttackReach = head[1] === "Melee" ? "melee" : head[1] === "Ranged" ? "ranged" : "either";
      const damage: DamagePart[] = [];
      let after = hit ? rest.slice(hit.index + hit[0].length) : "";
      const said: string[] = [];
      if (aside) said.push(`${aside[1]![0]!.toUpperCase()}${aside[1]!.slice(1)}.`);
      const first = FIRST.exec(after);
      const one = first ? readPart(first[1]!, first[2], first[3]!) : undefined;
      if (first && one) {
        damage.push(one);
        after = after.slice(first[0].length);
        for (;;) {
          const dashed = ASIDE.exec(after);
          if (dashed) {
            said.push(`${plain(dashed[0].replace(/\u2014/g, " "))}.`.replace(/^or /, "Or "));
            after = after.slice(dashed[0].length);
          }
          const more = MORE.exec(after);
          if (!more) break;
          // Damage with an "if" behind it is dealt only sometimes: it stays in the words.
          if (/^\s+if\b/.test(after.slice(more[0].length))) break;
          const part = readPart(more[1]!, more[2], more[3]!);
          if (!part || damage.length >= DAMAGE_PARTS_MOST) break;
          damage.push(part);
          after = after.slice(more[0].length);
        }
      }
      const tail = plain(after).replace(/^[.,]\s*/, "");
      if (tail) said.push(`${tail[0]!.toUpperCase()}${tail.slice(1)}`);
      attacks.push({ name, reach, span, bonus: Number(bonus[2]) * (MINUS.test(bonus[1]!) ? -1 : 1), damage, rider: clip(said.join(" "), ATTACK_RIDER_MOST) });
    }
  }
  const kept = attacks.slice(0, ATTACKS_MOST);
  // A Multiattack that names none of those (it "uses" other things) stays a note.
  if (multiattack && readMultiattack(multiattack, kept, usesOf({ acts })).length === 0) {
    notes.push(`Multiattack: ${multiattack}`);
    multiattack = "";
  }
  return { attacks: kept, notes, acts, unplayed, ...(multiattack ? { multiattack } : {}) };
}

// ---- attacks worked out from a weapon ------------------------------------------------

export type WeaponLike = Pick<WeaponEntry, "name" | "category" | "damage" | "properties">;

const has = (w: WeaponLike, property: string): boolean => w.properties.some((p) => p.toLowerCase().startsWith(property.toLowerCase()));

/**
 * Which ability a weapon is used with
 * (playing-the-game/d20-tests/attack-rolls/ability-modifier): Strength for a
 * melee weapon, Dexterity for a ranged one, and with a Finesse weapon "your
 * choice of your Strength or Dexterity modifier" (equipment/weapons/properties/finesse),
 * which is taken here as the better of the two. A melee weapon that is thrown
 * keeps the ability it is used with in the hand (equipment/weapons/properties/thrown).
 */
export function weaponAbility(w: WeaponLike, sheet: Pick<Sheet, "scores">): Ability {
  const ranged = /ranged/i.test(w.category);
  if (has(w, "Finesse")) return sheet.scores.dex > sheet.scores.str ? "dex" : "str";
  return ranged ? "dex" : "str";
}

/**
 * A weapon from the book's table as an attack on a sheet.
 *
 * - The bonus is the ability's modifier, and the Proficiency Bonus too when
 *   they are proficient with it (equipment/weapons/weapon-proficiency).
 * - The damage is the weapon's dice and the same modifier
 *   (playing-the-game/damage-and-healing/damage-rolls), except that nothing is
 *   added to "a fixed damage amount that doesn't use a roll, such as the
 *   damage of a Blowgun".
 * - Held in two hands, a Versatile weapon deals the damage in its brackets
 *   (equipment/weapons/properties/versatile).
 * - A Heavy weapon in hands too weak for it is rolled with Disadvantage
 *   (equipment/weapons/properties/heavy). The app gives it when the attack is
 *   made (src/shared/rulebook-wield.ts); the words shown with it say so.
 */
export function attackFromWeapon(w: WeaponLike, sheet: Pick<Sheet, "scores" | "proficiency">, opts: { proficient: boolean; twoHands?: boolean }): Attack {
  const ranged = /ranged/i.test(w.category);
  const ability = weaponAbility(w, sheet);
  const modifier = abilityModifier(sheet.scores[ability]);
  const versatile = w.properties.map((p) => /^Versatile \((\d+d\d+)\)/i.exec(p)?.[1]).find(Boolean);
  const two = !!opts.twoHands && !!versatile;
  const printed = /^(\d+d\d+|\d+)\s+(\S+)/.exec(w.damage.trim());
  const dice = two ? versatile! : (printed?.[1] ?? "1");
  const kind = damageTypeFrom(printed?.[2] ?? "") ?? "";
  const d = /^(\d+)d(\d+)$/.exec(dice);
  const damage: DamagePart = d ? { count: Number(d[1]), sides: Number(d[2]), plus: modifier, kind } : { count: 0, sides: 0, plus: Number(dice), kind };
  const range = w.properties.map((p) => /\(Range (\d+)\/(\d+)/i.exec(p)).find(Boolean);
  const reachFeet = has(w, "Reach") ? 10 : 5;
  const thrown = has(w, "Thrown");
  const reach: AttackReach = ranged ? "ranged" : thrown ? "either" : "melee";
  const span = reach === "melee" ? `reach ${reachFeet} ft.` : reach === "ranged" ? `range ${range?.[1]}/${range?.[2]} ft.` : `reach ${reachFeet} ft. or range ${range?.[1]}/${range?.[2]} ft.`;
  const said: string[] = [];
  if (w.properties.length > 0) said.push(`${w.properties.join(", ")}.`);
  if (versatile) said.push(two ? "Held in two hands." : `In two hands it deals ${versatile}.`);
  if (has(w, "Heavy") && sheet.scores[ranged ? "dex" : "str"] < 13) {
    said.push(`Heavy, and their ${ABILITY_NAME[ranged ? "dex" : "str"]} is under 13${HEAVY_BY_APP}`);
  }
  if (!opts.proficient) said.push("Not proficient with it: no Proficiency Bonus on the roll.");
  return {
    name: two ? `${w.name} (two hands)` : w.name,
    reach,
    span,
    bonus: modifier + (opts.proficient ? sheet.proficiency : 0),
    damage: [damage],
    rider: said.join(" "),
  };
}

/** What an attack with a Warlock's pact weapon says of itself on the sheet. */
export const PACT_WORDS = "Pact weapon";

/**
 * A Warlock's pact weapon as an attack on a sheet (classes/warlock/eldritch-invocation-options/pact-of-the-blade):
 * "you have proficiency with the weapon", and "you can use your Charisma modifier for the attack and damage rolls
 * instead of using Strength or Dexterity; and you can cause the weapon to deal Necrotic, Psychic, or Radiant damage or
 * its normal damage type". Charisma is used where it is the better of the two; `kind` is the type chosen in place of
 * the weapon's own.
 */
export function pactAttack(w: WeaponLike, sheet: Pick<Sheet, "scores" | "proficiency">, kind?: DamageType): Attack {
  const plain = attackFromWeapon(w, sheet, { proficient: true });
  const by = Math.max(0, abilityModifier(sheet.scores.cha) - abilityModifier(sheet.scores[weaponAbility(w, sheet)]));
  const said = `${PACT_WORDS}${by > 0 ? ", made with their Charisma" : ""}${kind ? `, dealing ${kind} damage` : ""}.`;
  return {
    ...plain,
    bonus: plain.bonus + by,
    damage: plain.damage.map((d, i) => (i === 0 ? { ...d, plus: d.plus + by, ...(kind ? { kind } : {}) } : d)),
    rider: [plain.rider, said].filter(Boolean).join(" "),
  };
}

export const UNARMED = "Unarmed Strike";

const HEAVY_BY_HAND = ": tick Disadvantage on every attack with it.";
const HEAVY_BY_APP = ": every attack with it is rolled with Disadvantage.";

/**
 * The blow anyone can make with their body
 * (rules-glossary/rules-definitions/unarmed-strike): "Your bonus to the roll
 * equals your Strength modifier plus your Proficiency Bonus. On a hit, the
 * target takes Bludgeoning damage equal to 1 plus your Strength modifier."
 * It is never kept on a sheet: everyone always has it.
 */
export function unarmedStrike(sheet: Pick<Sheet, "scores" | "proficiency"> & Partial<Pick<Sheet, "character">>): Attack {
  const modifier = abilityModifier(sheet.scores.str);
  // A feat a background gave them can make it better, whatever they wear (rulebook-background.ts).
  const taught = groundStrikes(sheet).find((a) => a.name.toLowerCase() === UNARMED.toLowerCase());
  if (taught) return taught;
  return {
    name: UNARMED,
    reach: "melee",
    span: "reach 5 ft.",
    bonus: modifier + sheet.proficiency,
    damage: [{ count: 0, sides: 0, plus: 1 + modifier, kind: "Bludgeoning" }],
    rider: "",
  };
}

/**
 * Everything someone can attack with: what their sheet holds, and the Unarmed Strike unless the sheet has one of its
 * own. A Monk's own is their Martial Arts, which they do not have in armour or with a Shield
 * (src/shared/rulebook-armor.ts): theirs is then the one everyone has.
 */
export function attacksOf(sheet: Sheet): Attack[] {
  // A sheet from before the app gave a Heavy weapon's Disadvantage itself still says to tick it.
  const own = (sheet.attacks ?? []).map((a) => (a.rider.includes(HEAVY_BY_HAND) ? { ...a, rider: a.rider.replace(HEAVY_BY_HAND, HEAVY_BY_APP) } : a));
  // A companion is told to use the attacks its subclass gives it, and has no other.
  if (sheet.companion && own.length > 0) return [...own];
  const bare = (a: Attack): boolean => a.name.toLowerCase() === UNARMED.toLowerCase();
  const ended = martialArtsEnded(sheet);
  if (ended) return [...own.filter((a) => !bare(a)), { ...unarmedStrike(sheet), rider: `They wear ${ended}: no Martial Arts, so this is the Unarmed Strike everyone has.` }];
  const mine = own.find(bare);
  if (!mine) return [...own, unarmedStrike(sheet)];
  // Of two ways to make it they have the one that hurts more: a Monk's Martial Arts, or what a feat taught them.
  const taught = groundStrikes(sheet).find(bare);
  return taught && meanOf(taught) > meanOf(mine) ? own.map((a) => (a === mine ? taught : a)) : [...own];
}
const meanOf = (a: Attack): number => a.damage.reduce((t, d) => t + (d.count * (d.sides + 1)) / 2 + d.plus, 0);

// ---- what the book's conditions do to an attack -------------------------------------

export interface AttackEffect {
  /**
   * On their own attack rolls. "disadvantage-in-sight": only while what they
   * fear is in sight. "disadvantage-on-others": on any target but the one who
   * has hold of them.
   */
  own?: "advantage" | "disadvantage" | "disadvantage-in-sight" | "disadvantage-on-others";
  /** They cannot take an action, so they cannot attack. */
  noAction?: true;
  /**
   * On attack rolls against them. "prone": Advantage from within 5 feet,
   * Disadvantage from farther off.
   */
  against?: "advantage" | "disadvantage" | "prone";
  /** A hit on them from within 5 feet is a Critical Hit. */
  critClose?: true;
  /** They cannot see, which matters to a ranged attack made beside them. */
  blind?: true;
  /** It lays them down as well: "You have the Incapacitated and Prone conditions". */
  prone?: true;
}

/**
 * The fifteen conditions of rules-glossary/rules-definitions (each
 * "<name>-condition"), with what each does to an attack. The four that leave
 * someone helpless each say "You have the Incapacitated condition", and
 * Incapacitated says "You can't take any action", which is `noAction`.
 *
 * Left to the player, because the app does not know it: whom a Charmed person
 * is charmed by (they "can't attack the charmer"), and whether an attacker
 * "can somehow see" an Invisible target.
 */
export const ATTACK_EFFECTS: Record<string, AttackEffect> = {
  blinded: { own: "disadvantage", against: "advantage", blind: true },
  charmed: {},
  deafened: {},
  exhaustion: {},
  frightened: { own: "disadvantage-in-sight" },
  grappled: { own: "disadvantage-on-others" },
  incapacitated: { noAction: true },
  invisible: { own: "advantage", against: "disadvantage" },
  paralyzed: { noAction: true, against: "advantage", critClose: true },
  petrified: { noAction: true, against: "advantage" },
  poisoned: { own: "disadvantage" },
  prone: { own: "disadvantage", against: "prone" },
  restrained: { own: "disadvantage", against: "advantage" },
  stunned: { noAction: true, against: "advantage" },
  unconscious: { noAction: true, against: "advantage", critClose: true, prone: true },
};

/**
 * The conditions that count for an attack: those someone is under, and
 * Unconscious as well while they are down. Someone at 0 Hit Points, or knocked
 * out, "has the Unconscious condition"
 * (playing-the-game/damage-and-healing/dropping-to-0-hit-points,
 * rules-glossary/rules-definitions/knocking-out-a-creature), and that is read
 * from the story, not kept as a card.
 */
export function conditionsFor(names: readonly string[], standing: Pick<Standing, "state"> | undefined): string[] {
  const down = standing !== undefined && (standing.state === "out" || standing.state === "dying" || standing.state === "stable");
  if (!down || names.some((n) => bookCondition(n)?.key === "unconscious")) return [...names];
  return [...names, "Unconscious"];
}

// ---- planning an attack -------------------------------------------------------------

export type Cover = "none" | "half" | "three-quarters" | "total";

export const COVERS: readonly { id: Cover; name: string }[] = [
  { id: "none", name: "No cover" },
  { id: "half", name: "Half cover" },
  { id: "three-quarters", name: "Three-quarters cover" },
  { id: "total", name: "Total cover" },
];

/** playing-the-game/combat/cover: what each degree adds to the target's Armor Class. Total cover "can't be targeted directly". */
export const COVER_AC: Record<Cover, number> = { none: 0, half: 2, "three-quarters": 5, total: 0 };

export interface AttackInput {
  /** Which way an attack that can go either way is made. Ignored by one that cannot. */
  how: "melee" | "ranged";
  /** The attacker is within 5 feet of the target. */
  close: boolean;
  /** A ranged attack beyond its normal range (equipment/weapons/properties/range). */
  longRange: boolean;
  /** A ranged attack with some other enemy within 5 feet who can see them and can act. */
  crowded: boolean;
  /** In this world an enemy within 5 feet makes no ranged attack worse. */
  closeFree?: boolean;
  cover: Cover;
  /** Advantage or Disadvantage the player gives for a reason the app does not know. */
  advantage: boolean;
  disadvantage: boolean;
  /** What a Frightened attacker fears is out of sight. */
  fearOutOfSight: boolean;
  /** The target is the one who has hold of a Grappled attacker. */
  onGrappler: boolean;
  /** Knock them out rather than bring them to 0 Hit Points. Only a melee attack can. */
  knockOut: boolean;
}

export const PLAIN_ATTACK: AttackInput = {
  how: "melee",
  close: true,
  longRange: false,
  crowded: false,
  cover: "none",
  advantage: false,
  disadvantage: false,
  fearOutOfSight: false,
  onGrappler: false,
  knockOut: false,
};

export interface AttackPlan {
  how: "melee" | "ranged";
  /** Added to the d20. */
  bonus: number;
  /** Taken off the d20: Exhaustion. */
  penalty: number;
  mode: RollMode;
  /** The number to reach: the target's Armor Class, with cover. */
  ac: number;
  /** A hit, however it comes, is a Critical Hit. */
  critOnHit: boolean;
  knockOut: boolean;
  /** Why no attack can be made at all. Empty when one can. */
  cannot: string;
  because: string[];
  /** The lowest d20 that makes a hit a Critical Hit: 20, or 19 or 18 with the Champion's features. */
  critFrom: number;
  /** Luck: a 1 on the d20 is rolled again. */
  lucky: boolean;
}

/** What else an attack's plan may be told: the attacker's always-on features, and whether it is a weapon or an Unarmed Strike. */
export interface AttackExtras {
  /** The feature of a subclass of the world's own by which no attack has Advantage against the target. */
  plain?: string;
  features?: readonly string[];
  /** False for a spell's attack, which the Champion's features do not touch. */
  weapon?: boolean;
  /** The target's always-on features: nothing has Advantage against a Rogue who is Elusive. */
  targetFeatures?: readonly string[];
  /** Why the attacker's class gives this attack Advantage: a Ranger's Precise Hunter against the creature they marked. */
  advantage?: string;
  /** A Barbarian's Brutal Strike: any Advantage is given up, and the attack cannot be made with Disadvantage. */
  forgo?: boolean;
  /** The attacker wears armour they lack training with, in words (src/shared/rulebook-armor.ts): Disadvantage on a weapon's attack roll. */
  untrained?: string;
  /** The weapon is Heavy and they are too weak for it, in words (src/shared/rulebook-wield.ts): Disadvantage on its attack roll. */
  heavy?: string;
  /** Why the water they are in gives it Disadvantage (rulebook-water.ts). */
  drags?: string;
  /** The attacker cannot see the target where an area is Heavily Obscured, in words (src/shared/rulebook-sight.ts): Disadvantage. */
  unseenTarget?: string;
  /** The target cannot see the attacker there, in words: Advantage, and a shot beside them is not hindered by them. */
  unseenAttacker?: string;
}

/** The way an attack is made, given what it can do and what was asked. */
export function howOf(attack: Pick<Attack, "reach">, asked: "melee" | "ranged"): "melee" | "ranged" {
  return attack.reach === "either" ? asked : attack.reach;
}

/**
 * Works out how an attack is to be rolled, before any die is thrown.
 *
 * - Conditions on the attacker and on the target (ATTACK_EFFECTS).
 * - Exhaustion: "When you make a D20 Test, the roll is reduced by 2 times your
 *   Exhaustion level" (rules-glossary/rules-definitions/exhaustion-condition).
 * - A ranged attack beyond normal range has Disadvantage
 *   (equipment/weapons/properties/range), and so has one made "within 5 feet
 *   of an enemy who can see you and doesn't have the Incapacitated condition"
 *   (playing-the-game/combat/ranged-attacks/ranged-attacks-in-close-combat).
 * - Cover adds to the Armor Class; behind total cover there is no attack
 *   (playing-the-game/combat/cover).
 * - Any number of reasons for Advantage and any number for Disadvantage come
 *   to one die when there is at least one of each
 *   (playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack).
 * - Only a melee attack can knock someone out
 *   (rules-glossary/rules-definitions/knocking-out-a-creature).
 */
export function planAttack(attack: Attack, own: readonly string[], theirs: readonly string[], targetAc: number, input: AttackInput, extras: AttackExtras = {}): AttackPlan {
  const how = howOf(attack, input.how);
  const because: string[] = [];
  let better = input.advantage;
  let worse = input.disadvantage;
  let penalty = 0;
  let cannot = "";
  let critOnHit = false;
  let attackerUnseen = false;
  let targetHelpless = false;
  let targetBlind = false;
  let targetProne = false;
  if (input.advantage) because.push("Advantage, as asked.");
  if (input.disadvantage) because.push("Disadvantage, as asked.");
  if (input.cover === "total") cannot = "Behind total cover they cannot be attacked directly.";

  for (const name of own) {
    const found = bookCondition(name);
    if (!found) continue;
    const e = ATTACK_EFFECTS[found.key] ?? {};
    const shown = name.trim();
    if (e.noAction) cannot ||= `${shown}: they cannot act, so they cannot attack.`;
    if (e.own === "advantage") {
      better = true;
      because.push(`${shown}: Advantage on their attacks.`);
      attackerUnseen = attackerUnseen || found.key === "invisible";
    }
    if (e.own === "disadvantage" || (e.own === "disadvantage-in-sight" && !input.fearOutOfSight) || (e.own === "disadvantage-on-others" && !input.onGrappler)) {
      worse = true;
      because.push(`${shown}: Disadvantage on their attacks.`);
    }
    const off = BOOK_EFFECTS[found.key]?.offPerLevel;
    if (off) {
      penalty += off * found.level;
      because.push(`${shown}: ${off * found.level} off the roll.`);
    }
  }
  // equipment/armor/armor-training: "Disadvantage on any D20 Test that involves Strength or Dexterity". A weapon's
  // attack roll is made with one or the other.
  if (extras.untrained && extras.weapon !== false) {
    worse = true;
    because.push(`${extras.untrained}: Disadvantage on every roll made with Strength or Dexterity.`);
  }
  // playing-the-game/combat/underwater-combat/impeded-weapons (rulebook-water.ts).
  if (extras.drags) {
    worse = true;
    because.push(extras.drags);
  }
  // equipment/weapons/properties/heavy: "You have Disadvantage on attack rolls with a Heavy weapon if it's a Melee
  // weapon and your Strength score isn't at least 13 or if it's a Ranged weapon and your Dexterity score isn't at least 13."
  if (extras.heavy) {
    worse = true;
    because.push(extras.heavy);
  }

  for (const name of theirs) {
    const found = bookCondition(name);
    if (!found) continue;
    const e = ATTACK_EFFECTS[found.key] ?? {};
    const shown = name.trim();
    if (e.noAction) targetHelpless = true;
    if (e.blind) targetBlind = true;
    if (e.against === "advantage") {
      better = true;
      because.push(`The target is ${shown}: Advantage.`);
    } else if (e.against === "disadvantage") {
      worse = true;
      because.push(`The target is ${shown}: Disadvantage.`);
    }
    // Prone, or laid out by being Unconscious: counted once, however they came to be on the ground.
    if ((e.against === "prone" || e.prone) && !targetProne) {
      targetProne = true;
      if (input.close) {
        better = true;
        because.push("The target is on the ground and within 5 feet: Advantage.");
      } else {
        worse = true;
        because.push("The target is on the ground and more than 5 feet away: Disadvantage.");
      }
    }
    if (e.critClose && input.close && !critOnHit) {
      critOnHit = true;
      because.push(`The target is ${shown} and within 5 feet: a hit is a Critical Hit.`);
    }
  }

  // playing-the-game/combat/making-an-attack: "When you make an attack roll against a target you can't see, you have
  // Disadvantage on the roll." "When a creature can't see you, you have Advantage on attack rolls against it." Who
  // sees whom where a spell's area is Heavily Obscured is worked out before this (src/shared/rulebook-sight.ts).
  if (extras.unseenTarget) {
    worse = true;
    because.push(extras.unseenTarget);
  }
  if (extras.unseenAttacker) {
    better = true;
    attackerUnseen = true;
    because.push(extras.unseenAttacker);
  }

  if (how === "ranged") {
    if (input.longRange) {
      worse = true;
      because.push("Beyond normal range: Disadvantage.");
    }
    const besideTarget = input.close && !targetHelpless && !targetBlind && !attackerUnseen;
    if ((besideTarget || input.crowded) && !input.closeFree) {
      worse = true;
      because.push("A ranged attack with an enemy within 5 feet: Disadvantage.");
    }
  }

  if (extras.advantage) {
    better = true;
    because.push(extras.advantage);
  }
  // classes/rogue/rogue-class-features/level-18-elusive: "No attack roll can have Advantage against you unless you have the Incapacitated condition."
  if (better && !targetHelpless && hasFeature(extras.targetFeatures, "elusive")) {
    better = false;
    because.push("The target is Elusive: no attack has Advantage against them.");
  }

  if (better && extras.plain) {
    better = false;
    because.push(`${extras.plain}: no attack has Advantage against the target.`);
  }

  const cover = COVER_AC[input.cover];
  if (cover > 0) because.push(`${input.cover === "half" ? "Half" : "Three-quarters"} cover: ${cover} more Armor Class.`);
  const knockOut = input.knockOut && how === "melee";
  if (input.knockOut && how !== "melee") because.push("Only a melee attack can knock someone out: this one cannot.");
  if (better && worse) because.push("Advantage and Disadvantage cancel: one die.");
  let mode: RollMode = better && worse ? "normal" : better ? "advantage" : worse ? "disadvantage" : "normal";
  // classes/barbarian/barbarian-class-features/level-9-brutal-strike: "you can forgo any Advantage on one Strength-based
  // attack roll of your choice on your turn. The chosen attack roll mustn't have Disadvantage."
  if (extras.forgo && mode === "advantage") {
    mode = "normal";
    because.push("Brutal Strike: the Advantage is given up.");
  } else if (extras.forgo && mode === "disadvantage") {
    cannot ||= "A Brutal Strike cannot be made with Disadvantage: take that tick off.";
  }
  // "Your attack rolls with weapons and Unarmed Strikes can score a Critical Hit on a roll of 19 or 20 on the d20", and at level 15 "18-20".
  const weapon = extras.weapon !== false;
  const critFrom = weapon && hasFeature(extras.features, "superior-critical") ? 18 : weapon && hasFeature(extras.features, "improved-critical") ? 19 : 20;
  if (critFrom < 20) because.push(`${critFrom === 18 ? "Superior Critical: an 18, 19 or 20" : "Improved Critical: a 19 or 20"} on the die that hits is a Critical Hit.`);
  if (cannot) because.push(cannot);
  return { how, bonus: attack.bonus, penalty, mode, ac: targetAc + cover, critOnHit, knockOut, cannot, because, critFrom, lucky: hasFeature(extras.features, "luck") };
}

// ---- throwing it --------------------------------------------------------------------

export interface AttackThrow {
  dice: number[];
  /** The die that counts. */
  used: number;
  total: number;
  hit: boolean;
  crit: boolean;
  /** What a feature did once the dice were down, each in a line for the screen. */
  notes: string[];
}

/**
 * Throws the d20 a plan calls for.
 *
 * "An attack roll hits if the roll equals or exceeds the target's Armor
 * Class" (playing-the-game/d20-tests/attack-rolls). A 20 on the die hits
 * "regardless of any modifiers or the target's AC" and is a Critical Hit; a 1
 * on the die misses "regardless of any modifiers or the target's AC"
 * (playing-the-game/d20-tests/attack-rolls/rolling-20-or-1).
 */
export function throwAttack(plan: AttackPlan, d20: () => number): AttackThrow {
  if (plan.cannot) return { dice: [], used: 0, total: 0, hit: false, crit: false, notes: [] };
  const notes: string[] = [];
  const die = withLuck(d20, plan.lucky, notes);
  const dice = plan.mode === "normal" ? [die()] : [die(), die()];
  const used = plan.mode === "advantage" ? Math.max(...dice) : plan.mode === "disadvantage" ? Math.min(...dice) : dice[0]!;
  const total = used + plan.bonus - plan.penalty;
  const hit = used === 20 ? true : used === 1 ? false : total >= plan.ac;
  // Only a 20 hits whatever the Armor Class: a 19 or an 18 is a Critical Hit when it hits.
  return { dice, used, total, hit, crit: hit && (used >= plan.critFrom || plan.critOnHit), notes };
}

/** One lot of damage as it was rolled. */
export interface DamageRolled {
  kind: DamageType | "";
  dice: number[];
  sides: number;
  plus: number;
  /** The dice and the number added, never below 0. */
  total: number;
}

/**
 * Rolls what a hit deals. On a Critical Hit "roll the attack's damage dice
 * twice, add them together, and add any relevant modifiers as normal"
 * (playing-the-game/damage-and-healing/critical-hits): twice the dice, the
 * modifier once. "If there's a penalty to the damage, it's possible to deal 0
 * damage but not negative damage" (.../damage-rolls).
 */
export function rollDamage(parts: readonly DamagePart[], crit: boolean, die: (sides: number) => number): DamageRolled[] {
  return parts.map((p) => {
    const dice: number[] = [];
    for (let i = 0; i < p.count * (crit ? 2 : 1); i++) dice.push(die(p.sides));
    return { kind: p.kind, dice, sides: p.sides, plus: p.plus, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + p.plus) };
  });
}

/**
 * A damage roll with a number taken off it: off its first lot, and off the next where the first does not hold it
 * all. "If there's a penalty to the damage, it's possible to deal 0 damage but not negative damage"
 * (playing-the-game/damage-and-healing/damage-rolls). The dice stay as they fell: the number goes off what is added.
 */
export function lessDamage(rolled: readonly DamageRolled[], off: number): DamageRolled[] {
  let left = Math.max(0, off);
  return rolled.map((r) => {
    const take = Math.min(left, r.total);
    left -= take;
    return take > 0 ? { ...r, plus: r.plus - take, total: r.total - take } : r;
  });
}

/**
 * What rolled damage comes to against someone: each type is taken through
 * their Immunity, Resistance and Vulnerability by itself, then added up.
 */
export function damageTaken(rolled: readonly DamageRolled[], v: Pick<Vitals, "resist" | "immune" | "vulnerable">): { dealt: number; taken: number; because: string[] } {
  let dealt = 0;
  let taken = 0;
  const because: string[] = [];
  for (const r of rolled) {
    const got = damageAgainst(v, r.total, r.kind);
    dealt += r.total;
    taken += got.taken;
    for (const line of got.because) if (!because.includes(line)) because.push(line);
  }
  return { dealt, taken, because };
}

// ---- an attack as it was made, kept in the story -------------------------------------

/** One attack that was rolled. Kept as part of the data of a dice event. */
export interface AttackRoll {
  /** Who attacked. */
  personId: number;
  who: string;
  targetId: number;
  target: string;
  /** The attack's name. */
  name: string;
  how: "melee" | "ranged";
  mode: RollMode;
  dice: number[];
  bonus: number;
  penalty: number;
  /** The number it had to reach. */
  ac: number;
  hit: boolean;
  crit: boolean;
  because: string[];
  /** What the hit dealt. Empty on a miss. */
  damage: DamageRolled[];
  /** What else the book says of the attack, for the player to act on after a hit. */
  rider: string;
  /** The weapon's mastery property, when it did something: Graze on a miss, the others on a hit. */
  mastery?: MasteryDone;
  /** Why it was made outside what a turn holds: "An Opportunity Attack, as Sam leaves their reach." */
  chance?: string;
  /** The class's ticks that counted in it, by id: what is once a turn is read back from here. */
  extras?: string[];
  /** What the attack's own words did to whoever it hit, done by the app: held, or on the ground. What a Barbarian's Brutal Strike effect did is told here too. */
  lays?: string;
  /** The feats that changed its damage: "savage-attacker", "great-weapon-fighting". */
  feats?: string[];
  /** What a Champion's Critical Hit lets them do at once. */
  step?: string;
  /** The piece of ammunition the shot took, as their belongings name it ("Arrows"). What they carry is one less for every line that has it (docs/rulebook.md R81). */
  shot?: string;
  /** That piece of ammunition is destroyed by what it hit, and nobody finds it again after the fight (docs/rulebook.md R226). */
  shotGone?: true;
  /**
   * The attack roll hit, and a duplicate of a Mirror Image was hit instead of the target (docs/rulebook.md R103).
   * `hit` is then false: nothing a hit does was done, and nothing a miss sets off either.
   */
  image?: ImageHit;
}

/** What an attack request looks like when it reaches the server. */
export interface AttackRequest extends Partial<AttackInput> {
  personId: number;
  targetId: number;
  /** The attack's name, as on the sheet, or "Unarmed Strike". */
  attack: string;
  /** What their class adds to it, by the ticks of src/shared/rulebook-strikes.ts: "sneak-attack", "rage-damage" and the rest. */
  extras?: string[];
  /** A Fighter's Tactical Master: Push, Sap or Slow in place of the weapon's own mastery. */
  mastery?: string;
  /** A melee attack for a Reaction: an Opportunity Attack at an enemy who runs, or a Barbarian's Retaliation. */
  back?: boolean;
  /** Whom a swing that carries on is for, when a tick of a subclass has one. */
  secondId?: number;
}

const usedOf = (a: Pick<AttackRoll, "dice" | "mode">): number => (a.mode === "advantage" ? Math.max(...a.dice) : a.mode === "disadvantage" ? Math.min(...a.dice) : (a.dice[0] ?? 0));

/**
 * The attack roll as the narrator reads it: who, at whom, with what, the die
 * and whether it hit. What the hit did to the target follows in words from
 * the damage (eventLine); no number of Hit Points is in either.
 */
export function attackLine(a: AttackRoll): string {
  const used = usedOf(a);
  const two = a.dice.length === 2 ? ` (the ${a.mode === "advantage" ? "higher" : "lower"} of ${a.dice[0]} and ${a.dice[1]})` : "";
  const net = a.bonus - a.penalty;
  const bonus = net === 0 ? "" : net > 0 ? `, plus ${net}` : `, minus ${Math.abs(net)}`;
  const head = `Attack roll for ${a.who} against ${a.target}, with ${a.name}: d20 rolled ${used}${two}${bonus}, total ${used + net} against Armor Class ${a.ac}.`;
  if (a.image) return `${head} ${imageSays(a.target, a.image.left)}`;
  if (!a.hit) return `${head} ${used === 1 ? "A 1 on the die: it misses, whatever the total." : "It misses."}`;
  if (used === 20) return `${head} A 20 on the die: a Critical Hit.`;
  return `${head} ${a.crit ? "It hits, and it is a Critical Hit." : "It hits."}`;
}

/** The damage dice as they fell, for the player's screen: "1d8 + 3 Slashing: 5 + 3 = 8". */
export function damageNumbers(rolled: readonly DamageRolled[]): string {
  return rolled
    .map((r) => {
      const dice = r.dice.length > 0 ? `${r.dice.length}d${r.sides}` : "";
      const plus = r.dice.length > 0 ? (r.plus > 0 ? ` + ${r.plus}` : r.plus < 0 ? ` - ${Math.abs(r.plus)}` : "") : String(r.plus);
      const fell = r.dice.length > 0 ? `: ${r.dice.join(" + ")}${r.plus > 0 ? ` + ${r.plus}` : r.plus < 0 ? ` - ${Math.abs(r.plus)}` : ""} = ${r.total}` : "";
      return `${dice}${plus}${r.kind ? ` ${r.kind}` : ""}${fell}`.trim();
    })
    .join("; ");
}

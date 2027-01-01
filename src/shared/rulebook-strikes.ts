// Playing by the rule book, the Full way: what a class adds to an attack.
//
// Pure rules. Each is a tick on the Attack panel, offered only to someone
// whose class, level and choices give it, and only while what it needs is
// switched on (a Barbarian's Rage, a Paladin's Sacred Weapon). The app rolls
// the extra dice with the attack's own, so a Critical Hit doubles them as it
// doubles the weapon's ("roll the attack's damage dice twice",
// playing-the-game/damage-and-healing/critical-hits).

import type { DamagePart } from "./rulebook-attack.ts";
import { HIT_GIFTS, giftOf } from "./rulebook-born.ts";
import { BRUTAL_EFFECTS, BRUTAL_LEVEL, FOLLOW, FOLLOW_NAME, FOLLOW_SAYS, brutalAsk, brutalDice, brutalMost, brutalNames, type BrutalId } from "./rulebook-brutal.ts";
import { GIANT, SUBCLASS_LEVEL, classKeyOf, markDie, rageDamage, sneakDice, type ClassState } from "./rulebook-classes.ts";
import type { DamageType } from "./rulebook-full.ts";
import { pactWeaponOf, weaponOf } from "./rulebook-mastery.ts";
import { isCudgel, trueStrikeDice } from "./rulebook-spell-weapons.ts";
import { abilityModifier, signed } from "./rulebook-play.ts";

export const STRIKE_IDS = [
  "reckless-attack",
  "rage-damage",
  "frenzy",
  "brutal-strike",
  "brutal-forceful",
  "brutal-follow",
  "brutal-hamstring",
  "brutal-staggering",
  "brutal-sundering",
  "sneak-attack",
  "cunning-strike",
  "cunning-strike-2",
  "cunning-stealth",
  "cunning-daze",
  "cunning-knock-out",
  "cunning-obscure",
  "colossus-slayer",
  "hunters-mark",
  "sacred-weapon",
  "radiant-strikes",
  "divine-strike",
  "primal-strike",
  "empowered-strikes",
  "true-strike",
  "true-strike-radiant",
  "shillelagh-force",
  "eldritch-smite",
  "eldritch-smite-prone",
  "lifedrinker",
  "lifedrinker-heal",
  GIANT,
] as const;
export type StrikeId = (typeof STRIKE_IDS)[number];

export interface StrikeTick {
  id: StrikeId;
  name: string;
  /** What ticking it does, and when the book allows it. */
  says: string;
  /** Ticked when the panel opens. */
  start: boolean;
  /** Only while this one goes with the blow as well, or has gone with one of this turn: a Frenzy follows a Reckless Attack. */
  after?: StrikeId;
  /** The damage types to choose among, the first unless another is named: a request says "primal-strike:Fire". */
  kinds?: readonly DamageType[];
}

/** Whether a tick is ticked before anybody touches it. `had`: what they had of it this turn. `on`: whether another one is ticked. */
export const startsOn = (t: { id: string; start: boolean; after?: string }, had: readonly string[], on: (id: string) => boolean): boolean => t.start && !had.includes(t.id) && (!t.after || had.includes(t.after) || on(t.after));

/**
 * What goes with a blow by itself, where nobody was asked what should: told to the narrator, or struck by the app. It is
 * what starts ticked, which costs nothing and is theirs with every such blow (docs/rulebook.md R216).
 */
export const freeTicks = (ticks: readonly StrikeTick[]): string[] => ticks.filter((t) => t.start).map((t) => (t.kinds ? `${t.id}:${t.kinds[0]}` : t.id));

/** What an attack is, as far as a class's ticks care. */
export interface StrikeScene {
  /** The attack's name on the sheet: a Monk's Empowered Strikes are for their Unarmed Strike alone. */
  attack?: string;
  /** A fight is on, where the app knows who stands beside whom: a Sneak Attack starts ticked there, and is held to the book. */
  fighting?: boolean;
  /** The spell the attacker is concentrating on: Hunter's Mark adds to a hit only while it lasts. */
  holding?: string;
  /** What is left of a Goliath's gift before a Long Rest. */
  gifts?: number;
  /** The app knows whom their Hunter's Mark is on, and adds its damage by itself: no tick for it. */
  markKnown?: boolean;
  /** They have the cantrip True Strike. */
  trueStrike?: boolean;
  /** Shillelagh is on their weapon now. */
  shillelagh?: boolean;
  /** Their level as a caster: what a cantrip grows by. Their class's level when it is not said. */
  casterLevel?: number;
  /** The level of a Pact Magic slot they have left, which is what an Eldritch Smite is paid with. Left out with none left. */
  pactSlot?: number;
  /** How many Hit Point Dice they have left, which is what Lifedrinker's healing is paid with. Left out where it is not known. */
  hitDice?: number;
}

/** An Eldritch Smite, as its tick and the hit's line name it. A Pact Magic slot is read back as spent from the line of a hit that kept it. */
export const SMITE = "eldritch-smite";
/** How many d8 an Eldritch Smite rolls for a Pact Magic slot of a level: "an extra 1d8 Force damage to the target, plus another 1d8 per level of the spell slot". */
export const smiteDice = (slot: number): number => 1 + Math.max(1, Math.trunc(slot));

/** A Warlock's Lifedrinker, as its tick and the hit's line name it; and the Hit Point Die that can be spent with it. */
export const LIFEDRINKER = "lifedrinker";
export const LIFEDRINKER_HEAL = "lifedrinker-heal";
/** "an extra 1d6 Necrotic, Psychic, or Radiant damage (your choice)". */
export const LIFEDRINKER_KINDS: readonly DamageType[] = ["Necrotic", "Psychic", "Radiant"];

/** How many Hit Point Dice someone has left, out of what the play screen is given for a rest. Nothing where it does not say. */
export const hitDiceOf = (book: { rest?: readonly { personId: number; hitDice: { left: number } | null }[] }, personId: number): { hitDice?: number } => {
  const mine = book.rest?.find((p) => p.personId === personId);
  return mine ? { hitDice: mine.hitDice?.left ?? 0 } : {};
};

/** The character's own level, of somebody with more than one class. */
const totalIn = (s: ClassState): number => s.parts?.at(-1)?.level ?? s.level;
const has = (s: ClassState, pick: string, option: string): boolean => (s.picks?.[pick] ?? []).includes(option);
const plain = (text: string): string => text.replace(/\u2019/g, "'").trim().toLowerCase();

/** The Cunning Strike effects that cost Sneak Attack dice, with the level that brings each (a Thief's own needs the subclass). */
const CUNNING: readonly { id: StrikeId; name: string; cost: number; from: number; thief?: true; says: string }[] = [
  // classes/rogue/rogue-class-features/level-5-cunning-strike
  { id: "cunning-strike", name: "Cunning Strike", cost: 1, from: 5, says: "Poison, Trip or Withdraw in place of one Sneak Attack die. Say which; the saving throw Poison or Trip asks of the target is rolled under Features." },
  // classes/rogue/rogue-class-features/level-11-improved-cunning-strike: "up to two Cunning Strike effects ... paying the die cost for each effect".
  { id: "cunning-strike-2", name: "A second Cunning Strike", cost: 1, from: 11, says: "Another of Poison, Trip or Withdraw with the same Sneak Attack, for one more die." },
  // classes/rogue/rogue-subclass-thief/level-9-supreme-sneak
  { id: "cunning-stealth", name: "Stealth Attack", cost: 1, from: 9, thief: true, says: "For one die: hidden, the attack does not give them away if they end the turn behind Three-Quarters or Total Cover." },
  // classes/rogue/rogue-class-features/level-14-devious-strikes
  { id: "cunning-daze", name: "Daze", cost: 2, from: 14, says: "For two dice: a Constitution saving throw, rolled under Features, or on its next turn the target only moves, or takes an action, or takes a Bonus Action." },
  { id: "cunning-knock-out", name: "Knock Out", cost: 6, from: 14, says: "For six dice: a Constitution saving throw, rolled under Features, or the target is Unconscious for a minute or until it takes damage." },
  { id: "cunning-obscure", name: "Obscure", cost: 3, from: 14, says: "For three dice: a Dexterity saving throw, rolled under Features, or the target is Blinded until the end of its next turn." },
];

/** A Divine Strike's or a Primal Strike's dice: "increases to 2d8" at Cleric level 14 and Druid level 15. */
const blessedDice = (L: number, from: number): number => (L >= from ? 2 : 1);

/** How many of a Goliath's gifts are left to someone, out of what the play screen is given. None in a Beast's form, which keeps no trait of a species. */
export const giftsLeft = (uses: { counted: { id: string; left: number }[]; on: { id: string }[] } | undefined): number => uses?.on.some((o) => o.id === "wild-shape") ? 0 : uses?.counted.find((c) => c.id === GIANT)?.left ?? 0;

/** A Goliath's gift that goes with a hit, as a tick beside an attack or a spell attack. Nothing for anyone else, or with none left. */
export function giftTick(s: ClassState | null, left: number): StrikeTick | null {
  // A species' gift grows with the character and not with any class of theirs.
  const gift = s?.species === "goliath" && left > 0 ? giftOf(s.born?.gift) : undefined;
  if (!gift || !HIT_GIFTS.includes(gift.id)) return null;
  return { id: GIANT, name: gift.name, says: `${gift.does} Spent only if it does. ${left} left before a Long Rest.`, start: false };
}

/** The ticks an attacker is offered, for an attack made hand to hand or from a distance. */
export function strikeTicks(s: ClassState | null, on: readonly string[], how: "melee" | "ranged", scene: StrikeScene = {}): StrikeTick[] {
  if (s?.parts) {
    // Each class's in turn. What goes with a cantrip or a species is offered once, and a cantrip grows by the character's own level.
    const seen = new Set<string>();
    return [s.parts.flatMap((p) => strikeTicks(p, on, how, { casterLevel: totalIn(s), ...scene, gifts: 0 })), giftTick(s, scene.gifts ?? 0) ?? []].flat().filter((t) => !seen.has(t.id) && !!seen.add(t.id));
  }
  const key = classKeyOf(s?.cls);
  if (!s || !key) return [];
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const sub = s.sub && L >= SUBCLASS_LEVEL;
  const out: StrikeTick[] = [];
  /** The book's weapon the attack is made with, when its name says. */
  const weapon = scene.attack === undefined ? undefined : weaponOf({ name: scene.attack });
  if (key === "barbarian" && L >= 2 && weapon?.with !== "dex") {
    // classes/barbarian/barbarian-class-features/level-2-reckless-attack
    out.push({
      id: "reckless-attack",
      name: "Reckless Attack",
      says: "Decided with the first attack roll of their turn: Advantage on their attacks made with Strength until their next turn begins, and attack rolls against them have Advantage for as long.",
      start: false,
    });
  }
  if (key === "barbarian" && on.includes("rage")) {
    // classes/barbarian/barbarian-class-features/level-1-rage, "Rage Damage".
    // A weapon the book has made with Dexterity alone gets none, and one made with Strength always does, thrown or swung.
    if (weapon?.with !== "dex") out.push({ id: "rage-damage", name: "Made with Strength", says: `Rage Damage: ${rageDamage(L)} more on a hit with a weapon or an Unarmed Strike that uses Strength.`, start: how === "melee" || weapon?.with === "str" });
    // classes/barbarian/barbarian-subclass-path-of-the-berserker/level-3-frenzy
    if (sub) out.push({ id: "frenzy", name: "Frenzy", says: `After a Reckless Attack, the first hit of their turn made with Strength deals ${rageDamage(L)}d6 more.`, start: true, after: "reckless-attack" });
  }
  if (key === "barbarian" && L >= BRUTAL_LEVEL) {
    // classes/barbarian/barbarian-class-features/level-9-brutal-strike
    out.push({
      id: "brutal-strike",
      name: "Brutal Strike",
      says: `After a Reckless Attack, one attack made with Strength gives up its Advantage and deals ${brutalDice(L)}d10 more on a hit. It cannot be made with Disadvantage. ${brutalMost(L) === 2 ? "Two different effects can go" : "One effect can go"} with it: tick ${brutalMost(L) === 2 ? "them" : "it"} below.`,
      start: false,
    });
    // Its effects, each a tick of its own (src/shared/rulebook-brutal.ts): the two of level 9, and the two more of level 13.
    for (const e of BRUTAL_EFFECTS) {
      if (L >= e.from) out.push({ id: e.id, name: e.name, says: e.says, start: false });
      if (e.id === "brutal-forceful") out.push({ id: FOLLOW, name: FOLLOW_NAME, says: FOLLOW_SAYS, start: false });
    }
  }
  // classes/rogue/rogue-class-features/level-1-sneak-attack: "the attack uses a Finesse or a Ranged weapon". An attack whose
  // name is none of the book's weapons is the player's to know.
  const sneaks = scene.attack === undefined || (plain(scene.attack) !== "unarmed strike" && weapon?.with !== "str");
  if (key === "rogue" && sneaks) {
    out.push({
      id: "sneak-attack",
      name: "Sneak Attack",
      says: `Once a turn, with a Finesse or a Ranged weapon: ${sneakDice(L)}d6 more when they have Advantage, or an ally who can act is within 5 feet of the target and they have no Disadvantage.`,
      start: scene.fighting === true,
    });
    for (const c of CUNNING) if (L >= c.from && (!c.thief || sub)) out.push({ id: c.id, name: c.name, says: c.says, start: false });
  }
  if (key === "ranger" && sub && has(s, "prey", "colossus-slayer")) {
    // classes/ranger/ranger-subclass-hunter/level-3-hunters-prey
    out.push({ id: "colossus-slayer", name: "Colossus Slayer", says: "Once a turn, a hit with a weapon deals 1d8 more to a creature that is missing any of its Hit Points.", start: true });
  }
  if (key === "ranger" && plain(scene.holding ?? "") === "hunter's mark" && !scene.markKnown) {
    // spells/spell-descriptions/hunters-mark: "you deal an extra 1d6 Force damage to the target whenever you hit it with an attack roll".
    out.push({
      id: "hunters-mark",
      name: "Against the creature they marked",
      says: `Hunter's Mark: 1d${markDie(L)} Force damage more on a hit.${L >= 17 ? " Precise Hunter: the attack has Advantage." : ""}`,
      start: false,
    });
  }
  if (key === "paladin" && sub && on.includes("sacred-weapon")) {
    // classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon
    out.push({ id: "sacred-weapon", name: "With the Sacred Weapon", says: `${signed(Math.max(1, abilityModifier(s.scores.cha)))} on the attack roll, their Charisma modifier.`, start: true });
  }
  if (key === "paladin" && L >= 11 && how === "melee") {
    // classes/paladin/paladin-class-features/level-11-radiant-strikes
    out.push({ id: "radiant-strikes", name: "Radiant Strikes", says: "A hit with a Melee weapon or an Unarmed Strike deals 1d8 more Radiant damage.", start: true });
  }
  if (key === "cleric" && L >= 7 && has(s, "blessed-strikes", "divine-strike")) {
    // classes/cleric/cleric-class-features/level-7-blessed-strikes
    out.push({ id: "divine-strike", name: "Divine Strike", says: `Once on each of their turns, a hit with a weapon deals ${blessedDice(L, 14)}d8 more Radiant or Necrotic damage.`, start: true, kinds: ["Radiant", "Necrotic"] });
  }
  if (key === "druid" && L >= 7 && has(s, "elemental-fury", "primal-strike")) {
    // classes/druid/druid-class-features/level-7-elemental-fury
    out.push({
      id: "primal-strike",
      name: "Primal Strike",
      says: `Once on each of their turns, a hit with a weapon or a Beast form's attack deals ${blessedDice(L, 15)}d8 more Cold, Fire, Lightning or Thunder damage.`,
      start: true,
      kinds: ["Cold", "Fire", "Lightning", "Thunder"],
    });
  }
  if (key === "monk" && L >= 6 && plain(scene.attack ?? "") === "unarmed strike") {
    // classes/monk/monk-class-features/level-6-empowered-strikes
    out.push({ id: "empowered-strikes", name: "Empowered Strikes", says: "Their Unarmed Strike deals Force damage in place of its own type.", start: false });
  }
  // spells/spell-descriptions/true-strike: one attack with a weapon, made with the spellcasting ability; "it can be
  // Radiant damage or the weapon's normal damage type (your choice)".
  if (scene.trueStrike && weapon) {
    const more = trueStrikeDice(scene.casterLevel ?? L);
    out.push({ id: "true-strike", name: "True Strike", says: `The cantrip: this one attack is made with their spellcasting ability, and takes the Magic action.${more > 0 ? ` ${more}d6 Radiant damage more on a hit.` : ""}`, start: false });
    out.push({ id: "true-strike-radiant", name: "True Strike: its damage is Radiant", says: "In place of the weapon's own type.", start: false });
  }
  // spells/spell-descriptions/shillelagh: "it can be Force damage or the weapon's normal damage type (your choice)".
  if (scene.shillelagh && how === "melee" && scene.attack !== undefined && isCudgel({ name: scene.attack })) {
    out.push({ id: "shillelagh-force", name: "Shillelagh: its damage is Force", says: "In place of the weapon's own type.", start: false });
  }
  // classes/warlock/eldritch-invocation-options/eldritch-smite: "Prerequisite: Level 5+ Warlock, Pact of the Blade Invocation".
  // "Once per turn when you hit a creature with your pact weapon, you can expend a Pact Magic spell slot": with none left it is not offered.
  const smites = key === "warlock" && L >= 5 && has(s, "invocations", "eldritch-smite") && has(s, "invocations", "pact-of-the-blade");
  if (smites && (scene.pactSlot ?? 0) > 0 && scene.attack !== undefined && pactWeaponOf(s.picks, { name: scene.attack })) {
    out.push({
      id: "eldritch-smite",
      name: "Eldritch Smite",
      says: `Once a turn, on a hit with the pact weapon: a Pact Magic slot is spent for ${smiteDice(scene.pactSlot!)}d8 Force damage more, 1d8 and another for each level of the slot. Nothing is spent on a miss.`,
      start: false,
    });
    out.push({ id: "eldritch-smite-prone", name: "Eldritch Smite: knock them down", says: "With the smite, a target that is Huge or smaller has the Prone condition.", start: false });
  }
  // classes/warlock/eldritch-invocation-options/lifedrinker: "Prerequisite: Level 9+ Warlock, Pact of the Blade Invocation".
  // "Once per turn when you hit a creature with your pact weapon". The damage costs nothing, so its tick starts ticked.
  const drinks = key === "warlock" && L >= 9 && has(s, "invocations", LIFEDRINKER) && has(s, "invocations", "pact-of-the-blade");
  if (drinks && scene.attack !== undefined && pactWeaponOf(s.picks, { name: scene.attack })) {
    out.push({ id: LIFEDRINKER, name: "Lifedrinker", says: "Once a turn, on a hit with the pact weapon: 1d6 more Necrotic, Psychic or Radiant damage.", start: true, kinds: LIFEDRINKER_KINDS });
    // "and you can expend one of your Hit Point Dice": with none left it is not offered.
    if (scene.hitDice !== 0) {
      out.push({
        id: LIFEDRINKER_HEAL,
        name: "Lifedrinker: spend a Hit Point Die",
        says: `With Lifedrinker's damage, on a hit: one of their Hit Point Dice is rolled, and they regain that many Hit Points and their Constitution modifier, at least 1. Nothing is spent on a miss, or at their Hit Point maximum.${scene.hitDice === undefined ? "" : ` ${scene.hitDice} left.`}`,
        start: false,
      });
    }
  }
  const gift = giftTick(s, scene.gifts ?? 0);
  if (gift) out.push(gift);
  return out;
}

export interface Strike {
  /** Added to the d20. */
  toHit: number;
  /** More damage on a hit, of the attack's own type unless it says another. */
  damage: DamagePart[];
  /** What was added to the attack roll, a line each. */
  hitWhy: string[];
  /** What was added to the damage, a line each. Said only when the attack hits. */
  damageWhy: string[];
  /** The attack's own damage is of this type instead: a Monk's Empowered Strikes. */
  kind?: DamageType;
  /** Why the attack has Advantage: a Ranger's Precise Hunter. */
  advantage?: string;
  /** Any Advantage is given up, and the attack cannot be made with Disadvantage: a Brutal Strike. */
  forgo?: true;
  /** The effects that go with a Brutal Strike that hits, and whether they follow a Forceful Blow. */
  brutal?: { effects: BrutalId[]; follow: boolean };
  /** On a hit a Pact Magic slot is spent: an Eldritch Smite. `prone` when it also knocks down a target that is Huge or smaller. */
  smite?: { slot: number; prone: boolean };
  /** On a hit one of their Hit Point Dice is spent and heals them: Lifedrinker. */
  drink?: true;
}

/** A tick as a request names it: "sneak-attack", or "primal-strike:Fire" for one with a damage type to choose. */
const tickId = (ticked: string): string => ticked.split(":")[0] ?? "";

/**
 * What the ticks come to for one attack. A tick the attacker is not offered
 * is left out without a word, so a request cannot give anyone what their
 * class does not.
 */
export function strikeOf(
  s: ClassState | null,
  on: readonly string[],
  ticked: readonly string[],
  ctx: { how: "melee" | "ranged"; kind: DamageType | ""; targetHurt: boolean } & StrikeScene,
): Strike {
  const out: Strike = { toHit: 0, damage: [], hitWhy: [], damageWhy: [] };
  if (!s) return out;
  if (s.parts) {
    const had = new Set<string>();
    for (const p of s.parts) {
      const scene = { casterLevel: totalIn(s), ...ctx };
      const mine = strikeTicks(p, on, ctx.how, scene).map((t) => t.id as string);
      const one = strikeOf(p, on, ticked.filter((t) => !had.has(tickId(t))), scene);
      for (const id of mine) had.add(id);
      out.toHit += one.toHit;
      out.damage.push(...one.damage);
      out.hitWhy.push(...one.hitWhy);
      out.damageWhy.push(...one.damageWhy);
      const { toHit: _toHit, damage: _damage, hitWhy: _hitWhy, damageWhy: _damageWhy, ...more } = one;
      Object.assign(out, more);
    }
    return out;
  }
  const offered = strikeTicks(s, on, ctx.how, ctx);
  const want = (id: StrikeId): boolean => offered.some((t) => t.id === id) && ticked.some((t) => tickId(t) === id);
  /** The damage type chosen for a tick that offers some: the one named, or the first. */
  const kindOf = (id: StrikeId): DamageType | "" => {
    const kinds = offered.find((t) => t.id === id)?.kinds ?? [];
    const named = ticked.find((t) => tickId(t) === id)?.split(":")[1];
    return kinds.find((k) => k === named) ?? kinds[0] ?? "";
  };
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const dice = (count: number, sides: number, kind: DamageType | "" = ctx.kind): DamagePart => ({ count, sides, plus: 0, kind });
  if (want("reckless-attack")) out.advantage = "Reckless Attack: Advantage on an attack made with Strength.";
  if (want("true-strike")) {
    const more = trueStrikeDice(ctx.casterLevel ?? L);
    if (more > 0) {
      out.damage.push(dice(more, 6, "Radiant"));
      out.damageWhy.push(`True Strike: ${more}d6 Radiant damage more.`);
    }
    if (want("true-strike-radiant")) out.kind = "Radiant";
  }
  if (want("shillelagh-force")) out.kind = "Force";
  if (want("rage-damage")) {
    out.damage.push({ count: 0, sides: 0, plus: rageDamage(L), kind: ctx.kind });
    out.damageWhy.push(`Rage Damage: ${rageDamage(L)} more.`);
  }
  if (want("frenzy")) {
    out.damage.push(dice(rageDamage(L), 6));
    out.damageWhy.push(`Frenzy: ${rageDamage(L)}d6 more.`);
  }
  if (want("brutal-strike")) {
    out.forgo = true;
    out.damage.push(dice(brutalDice(L), 10));
    // "and you can cause one Brutal Strike effect of your choice": the ones ticked with it, as many as their level lets go with one blow.
    const asked = brutalAsk(
      L,
      offered.filter((t) => t.id.startsWith("brutal-") && want(t.id)).map((t) => t.id),
    );
    out.damageWhy.push(`Brutal Strike: ${brutalDice(L)}d10 more${asked.effects.length > 0 ? `, with ${brutalNames(asked.effects)}` : ", and none of its effects: none was ticked"}.`, ...asked.why);
    if (asked.effects.length > 0) out.brutal = { effects: asked.effects, follow: asked.follow };
  }
  if (want("sneak-attack")) {
    // "Each effect has a die cost, which is the number of Sneak Attack damage dice you must forgo to add the effect."
    const most = L >= 11 ? 2 : 1;
    let left = sneakDice(L);
    const taken: string[] = [];
    const not: string[] = [];
    for (const c of CUNNING) {
      if (!want(c.id)) continue;
      if (taken.length >= most) not.push(`${c.name} was left out: ${most === 1 ? "one Cunning Strike effect goes" : "two Cunning Strike effects go"} with a Sneak Attack.`);
      else if (c.cost > left) not.push(`${c.name} was left out: it costs ${c.cost}d6, and ${left}d6 of the Sneak Attack ${left === 1 ? "is" : "are"} left.`);
      else {
        left -= c.cost;
        taken.push(c.name);
      }
    }
    if (left > 0) out.damage.push(dice(left, 6));
    const given = sneakDice(L) - left;
    out.damageWhy.push(
      taken.length === 0
        ? `Sneak Attack: ${left}d6 more.`
        : taken.length === 1 && taken[0] === "Cunning Strike"
          ? `Sneak Attack: ${left}d6 more, one die given up for a Cunning Strike.`
          : left === 0
            ? `Sneak Attack: all ${given}d6 given up for ${taken.join(" and ")}.`
            : `Sneak Attack: ${left}d6 more, ${given}d6 given up for ${taken.join(" and ")}.`,
      ...not,
    );
  }
  if (want("colossus-slayer")) {
    if (ctx.targetHurt) {
      out.damage.push(dice(1, 8));
      out.damageWhy.push("Colossus Slayer: 1d8 more.");
    } else {
      out.damageWhy.push("Colossus Slayer adds nothing: the target was missing none of its Hit Points.");
    }
  }
  if (want("hunters-mark")) {
    out.damage.push(dice(1, markDie(L), "Force"));
    out.damageWhy.push(`Hunter's Mark: 1d${markDie(L)} Force damage more.`);
    // classes/ranger/ranger-class-features/level-17-precise-hunter
    if (L >= 17) out.advantage = "Precise Hunter: Advantage against the creature they marked.";
  }
  if (want("sacred-weapon")) {
    out.toHit = Math.max(1, abilityModifier(s.scores.cha));
    out.hitWhy.push(`Sacred Weapon: ${signed(out.toHit)}.`);
  }
  if (want("eldritch-smite") && (ctx.pactSlot ?? 0) > 0) {
    const count = smiteDice(ctx.pactSlot!);
    out.damage.push(dice(count, 8, "Force"));
    out.damageWhy.push(`Eldritch Smite: ${count}d8 Force damage more, for a Pact Magic slot of level ${ctx.pactSlot}.`);
    out.smite = { slot: ctx.pactSlot!, prone: want("eldritch-smite-prone") };
  }
  if (want(LIFEDRINKER)) {
    const kind = kindOf(LIFEDRINKER);
    out.damage.push(dice(1, 6, kind));
    out.damageWhy.push(`Lifedrinker: 1d6 ${kind} damage more.`);
    if (want(LIFEDRINKER_HEAL)) out.drink = true;
  }
  if (want("radiant-strikes")) {
    out.damage.push(dice(1, 8, "Radiant"));
    out.damageWhy.push("Radiant Strikes: 1d8 Radiant damage more.");
  }
  if (want("divine-strike")) {
    const kind = kindOf("divine-strike");
    out.damage.push(dice(blessedDice(L, 14), 8, kind));
    out.damageWhy.push(`Divine Strike: ${blessedDice(L, 14)}d8 ${kind} damage more.`);
  }
  if (want("primal-strike")) {
    const kind = kindOf("primal-strike");
    out.damage.push(dice(blessedDice(L, 15), 8, kind));
    out.damageWhy.push(`Primal Strike: ${blessedDice(L, 15)}d8 ${kind} damage more.`);
  }
  if (want("empowered-strikes")) {
    out.kind = "Force";
    out.damageWhy.push("Empowered Strikes: Force damage.");
  }
  return out;
}

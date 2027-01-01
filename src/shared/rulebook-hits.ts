// What happens in an attack's damage without anyone saying so, and what a class's ticks are held to
// (docs/rulebook.md R60). The owner: "we start with the rules as rigid as possible then make them lose not the
// other way around".
//
// - Great Weapon Fighting and Savage Attacker change the weapon's own dice by themselves.
// - What the book gives "once a turn" is given once a turn while a fight is on.
// - A Barbarian's Reckless Attack is decided with the first attack of their turn and lasts until their next.
//
// What was used is read back from the attacks' own lines, so Undo gives it back with the line.

import type { Attack, AttackRoll, DamageRolled } from "./rulebook-attack.ts";
import { isBrutalTick } from "./rulebook-brutal.ts";
import { classStateOf } from "./rulebook-classes.ts";
import { bookFeat } from "./rulebook-background.ts";
import { stylesTaken } from "./rulebook-featlist.ts";
import { featsPlayed } from "./rulebook-feats.ts";
import type { FightEvent } from "./rulebook-fight.ts";
import { weaponOf } from "./rulebook-mastery.ts";
import { abilityModifier, type Sheet } from "./rulebook-play.ts";
import { classLevel, partsOf } from "./rulebook-multi.ts";

// ---- how a weapon is held ------------------------------------------------------------------

/**
 * equipment/weapons: the Melee weapons with the Two-Handed property, and the
 * die a Versatile one deals in two hands. A test holds this against the
 * book's Weapons table.
 */
export const GRIPS: readonly { name: string; two: boolean; versatile: number }[] = [
  { name: "Greatclub", two: true, versatile: 0 },
  { name: "Quarterstaff", two: false, versatile: 8 },
  { name: "Spear", two: false, versatile: 8 },
  { name: "Battleaxe", two: false, versatile: 10 },
  { name: "Glaive", two: true, versatile: 0 },
  { name: "Greataxe", two: true, versatile: 0 },
  { name: "Greatsword", two: true, versatile: 0 },
  { name: "Halberd", two: true, versatile: 0 },
  { name: "Lance", two: true, versatile: 0 },
  { name: "Longsword", two: false, versatile: 10 },
  { name: "Maul", two: true, versatile: 0 },
  { name: "Pike", two: true, versatile: 0 },
  { name: "Trident", two: false, versatile: 10 },
  { name: "Warhammer", two: false, versatile: 10 },
  { name: "War Pick", two: false, versatile: 10 },
];

/**
 * Whether an attack is made with a Melee weapon held in two hands. A
 * Two-Handed weapon always is. A Versatile one is when the attack on the sheet
 * deals the die in the weapon's brackets, which is how a sheet writes
 * "Longsword (two hands)".
 */
export function twoHands(attack: Pick<Attack, "name" | "damage">, how: "melee" | "ranged"): boolean {
  if (how !== "melee") return false;
  const grip = GRIPS.find((g) => g.name === weaponOf(attack)?.name);
  if (!grip) return false;
  return grip.two || (grip.versatile > 0 && (attack.damage[0]?.sides === grip.versatile || /\(two hands\)/i.test(attack.name)));
}

/**
 * Whether an attack is made with Strength, where the sheet can say: one of
 * the book's weapons goes by its own ability (the better of the two where
 * either may be used), and an Unarmed Strike is made with Strength. An attack
 * by any other name is not known, and answers nothing.
 */
export function strengthKnown(sheet: Pick<Sheet, "scores" | "character">, attack: Pick<Attack, "name">): boolean | undefined {
  const weapon = weaponOf(attack);
  if (weapon?.with === "str") return true;
  if (weapon?.with === "dex") return false;
  const unarmed = /^unarmed strike$/i.test(attack.name.trim());
  if (!weapon && !unarmed) return undefined;
  // classes/monk/monk-class-features/level-1-martial-arts: Dexterity in place of Strength, when it is the better.
  if (weapon || classLevel(sheet.character, "monk") > 0) return abilityModifier(sheet.scores.str) >= abilityModifier(sheet.scores.dex);
  return true;
}

/** Whether an attack is made with Strength. What the sheet cannot say goes by the reach: a blow by hand is, a shot is not. */
export function withStrength(sheet: Pick<Sheet, "scores" | "character">, attack: Pick<Attack, "name">, how: "melee" | "ranged"): boolean {
  return strengthKnown(sheet, attack) ?? how === "melee";
}

/**
 * A sheet while some of its scores are lower than it has them, until a Long Rest (docs/rulebook.md R219). Checks and
 * saving throws go by the scores themselves; an attack made with Strength keeps its numbers on the sheet, so what the
 * lower score takes off them is taken off here. monsters-a-z/shadow: "the target's Strength score decreases by 1d4."
 */
export function weakened(sheet: Sheet, lower: Readonly<Record<string, number>>): Sheet {
  const by = lower.str ?? 0;
  if (by <= 0) return sheet;
  const scores = { ...sheet.scores, str: Math.max(0, sheet.scores.str - by) };
  const [was, now, dex] = [abilityModifier(sheet.scores.str), abilityModifier(scores.str), abilityModifier(sheet.scores.dex)];
  if (was === now || !sheet.attacks) return { ...sheet, scores };
  const attacks = sheet.attacks.map((a) => {
    const first = a.damage[0]?.plus;
    // An attack by a name the book has for no weapon, a Bite or a Claw: what its damage adds says which of the two it is made with.
    if (!(strengthKnown(sheet, a) ?? (a.reach !== "ranged" && (first === was || first !== dex)))) return a;
    // What can be made with Dexterity as well is, once that is the better of the two.
    const less = strengthKnown({ ...sheet, scores }, a) === false ? was - dex : was - now;
    if (less === 0) return a;
    // The blow of a second weapon has no modifier on its damage, and so has none to lose.
    return { ...a, bonus: a.bonus - less, damage: a.damage.map((d, i) => (i > 0 || (d.plus === 0 && was !== 0) ? d : { ...d, plus: d.count === 0 ? Math.max(0, d.plus - less) : d.plus - less })) };
  });
  return { ...sheet, scores, attacks };
}

// ---- feats -----------------------------------------------------------------------------------

/**
 * The feats a sheet has that the app plays in an attack: the Origin feat of
 * their background, the one a species lets them choose (a Human's
 * Versatile, kept as `born.feat`), those a Warlock's Lessons of the First
 * Ones and their levels give, and the Fighting Style chosen for their class. Whatever else gives someone a feat is added here.
 */
export function featsOf(sheet: Pick<Sheet, "character">): string[] {
  const c = sheet.character;
  if (!c) return [];
  const out: string[] = [];
  const from = bookFeat(c)?.book;
  if (from) out.push(from);
  const born = (c as { born?: { feat?: unknown } }).born?.feat;
  if (typeof born === "string" && born !== "" && !out.includes(born)) out.push(born);
  for (const { feat } of featsPlayed(c)) if (feat && !out.includes(feat)) out.push(feat);
  for (const style of [...partsOf(c).flatMap((p) => p.choices?.picks?.style ?? []), ...stylesTaken(c)]) if (!out.includes(style)) out.push(style);
  return out;
}

export const GREAT = "great-weapon-fighting";
export const SAVAGE = "savage-attacker";

/**
 * feats/feat-descriptions/fighting-style-feats/great-weapon-fighting: "you can
 * treat any 1 or 2 on a damage die as a 3". The book says "can", and there is
 * no case in which a 1 is the better choice, so it is done.
 */
export function greatWeapon(r: DamageRolled): { rolled: DamageRolled; raised: number } {
  const raised = r.dice.filter((d) => d < 3).length;
  if (raised === 0) return { rolled: r, raised };
  const dice = r.dice.map((d) => Math.max(3, d));
  return { rolled: { ...r, dice, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + r.plus) }, raised };
}

export const greatWhy = (raised: number): string => `Great Weapon Fighting: ${raised === 1 ? "a die of the weapon that fell under 3 counts" : `${raised} dice of the weapon that fell under 3 count`} as 3.`;

/**
 * feats/feat-descriptions/origin-feats/savage-attacker: "you can roll the
 * weapon's damage dice twice and use either roll against the target". The
 * better of the two stands.
 */
export function savage(first: DamageRolled, second: DamageRolled): { rolled: DamageRolled; why: string } {
  const rolled = second.total > first.total ? second : first;
  return { rolled, why: `Savage Attacker: the weapon's dice were rolled twice, for ${first.total} and for ${second.total}, and ${first.total === second.total ? "they came to the same" : "the better roll stands"}.` };
}

/** What the feats will do to a hit, said before the roll. */
export function hitWords(sheet: Pick<Sheet, "character">, attack: Pick<Attack, "name" | "damage">, how: "melee" | "ranged"): string[] {
  const feats = featsOf(sheet);
  const out: string[] = [];
  if (feats.includes(GREAT) && twoHands(attack, how) && (attack.damage[0]?.count ?? 0) > 0) out.push("Great Weapon Fighting: a 1 or a 2 on the weapon's dice counts as 3.");
  if (feats.includes(SAVAGE) && weaponOf(attack) && (attack.damage[0]?.count ?? 0) > 0) out.push("Savage Attacker: once a turn the weapon's dice are rolled twice, and the better roll stands.");
  return out;
}

// ---- once a turn -------------------------------------------------------------------------------

/** What the book gives once a turn, by the tick's id; and the first hit of a turn, which is the same count. */
export const ONCE_A_TURN: Readonly<Record<string, string>> = {
  "sneak-attack": "Sneak Attack",
  "colossus-slayer": "Colossus Slayer",
  "divine-strike": "Divine Strike",
  "primal-strike": "Primal Strike",
  frenzy: "Frenzy",
  "brutal-strike": "Brutal Strike",
  // classes/warlock/eldritch-invocation-options/eldritch-smite: "Once per turn when you hit a creature with your pact weapon".
  "eldritch-smite": "Eldritch Smite",
  // classes/warlock/eldritch-invocation-options/lifedrinker: "Once per turn when you hit a creature with your pact weapon".
  lifedrinker: "Lifedrinker",
};

export const RECKLESS = "reckless-attack";
/** Why an attack roll against someone who attacked recklessly has Advantage: a weapon's, a fist's or a spell's. */
export const wildAgainst = (name: string): string => `Reckless Attack: attack rolls against ${name} have Advantage until their next turn begins.`;
export const SPARED = "own-spared";
/** Before the id of something that was switched on this turn. */
export const BEGUN = "own-begun-";
/** Before the id of something of the class itself that was pressed this turn. */
export const DID = "own-did-";
/** After the id of a use that made a blow miss. */
export const TURNED = "-turned";
export const RAGE_DAMAGE = "rage-damage";

/** A line of the story, as far as this reads it. */
export interface HitLine {
  fight?: FightEvent;
  attack?: Pick<AttackRoll, "personId"> & { extras?: readonly string[]; feats?: readonly string[] };
  own?: readonly { personId: number; spared?: true; done?: readonly { id: string }[] }[];
  cast?: { personId: number; spell: string; how: string; slot?: number; level?: number; meta?: readonly { id: string; free?: true }[] };
  use?: { personId: number; action?: string; on?: string; spared?: true; turned?: true; what?: string; saves?: readonly { success: boolean }[] };
}

/** One casting of the turn that is on. */
export interface TurnCast {
  spell: string;
  /** A spell slot paid for it. */
  slot: boolean;
  /** The level it was cast at. */
  level: number;
  /** The spell's own level: 0 for a cantrip. */
  of: number;
  /** Quickened Spell was used on it. */
  quick?: true;
  /** A Metamagic option on it cost no Sorcery Points (Arcane Apotheosis). */
  free?: true;
}

export interface HitsNow {
  /** A fight is on. Outside one nothing is counted. */
  fighting: boolean;
  /** What someone has used since the turn that is on began. */
  used: (personId: number) => readonly string[];
  /** The spells someone has cast since then. */
  casts: (personId: number) => readonly TurnCast[];
  /** Who attacked recklessly, until their own next turn begins. */
  reckless: ReadonlySet<number>;
}

/** What has been used this turn and who is reckless, read from the story's lines since the scene began. */
export function hitsNow(lines: readonly (HitLine | null | undefined)[]): HitsNow {
  let fighting = false;
  const used = new Map<number, string[]>();
  const reckless = new Set<number>();
  const casts = new Map<number, TurnCast[]>();
  for (const line of lines) {
    const f = line?.fight;
    if (f?.type === "start") {
      fighting = true;
      used.clear();
      reckless.clear();
    } else if (f?.type === "end" || (f?.type === "leave" && f.over)) {
      fighting = false;
      used.clear();
      reckless.clear();
    } else if (f?.type === "turn" || (f?.type === "leave" && f.next !== "")) {
      // A turn begins: once a turn is there again for everyone, and whoever's turn it is stops being reckless.
      used.clear();
      reckless.delete(f.turn);
    }
    if (f && f.type !== "join" && f.type !== "side" && !(f.type === "leave" && f.next === "" && !f.over)) casts.clear();
    if (fighting && line?.cast && line.cast.how !== "again") casts.set(line.cast.personId, [...(casts.get(line.cast.personId) ?? []), {
        spell: line.cast.spell,
        slot: line.cast.how === "slot" || line.cast.how === "pact",
        level: line.cast.slot ?? 0,
        of: line.cast.level ?? line.cast.slot ?? 0,
        ...(line.cast.meta?.some((m) => m.id === "quickened-spell") ? { quick: true as const } : {}),
        ...(line.cast.meta?.some((m) => m.free) ? { free: true as const } : {}),
      }]);
    // Whoever is out of the fight is nobody's easier mark any more.
    if (f?.type === "leave") reckless.delete(f.personId);
    // The free die a subclass of the world's own gives once a turn, whatever it was rolled for.
    const frees = [...(line?.own ?? []), ...(line?.use ? [line.use] : [])].filter((x) => x.spared).map((x) => x.personId);
    if (fighting) for (const free of frees) used.set(free, [...(used.get(free) ?? []), SPARED]);
    // What such a subclass added to a spell by itself: some of it is once a turn.
    if (fighting && line?.cast) for (const o of line.own ?? []) used.set(o.personId, [...(used.get(o.personId) ?? []), ...(o.done ?? []).map((d) => d.id)]);
    // What of such a subclass was pressed: some of it is once a turn.
    const pressed = line?.use;
    if (fighting && pressed?.action?.startsWith("own-")) used.set(pressed.personId, [...(used.get(pressed.personId) ?? []), pressed.action]);
    else if (fighting && pressed?.action) used.set(pressed.personId, [...(used.get(pressed.personId) ?? []), `${DID}${pressed.action}`]);
    if (fighting && pressed?.action && pressed.turned) used.set(pressed.personId, [...used.get(pressed.personId)!, `${pressed.action}${TURNED}`]);
    // Which of several it was, and whether somebody failed the saving throw it asked for.
    if (fighting && pressed?.action && pressed.what && !pressed.action.startsWith("own-")) {
      const which = `${DID}${pressed.action}-${pressed.what.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      used.set(pressed.personId, [...used.get(pressed.personId)!, which, ...(pressed.saves?.some((x) => !x.success) ? [`${which}-failed`] : [])]);
    }
    if (fighting && pressed?.on) used.set(pressed.personId, [...(used.get(pressed.personId) ?? []), `${BEGUN}${pressed.on}`]);
    const a = line?.attack;
    if (!a || !fighting) continue;
    const mine = [...(a.extras ?? []), ...(a.feats ?? [])];
    // What goes with a companion's attack is its holder's, and it is they who have had it this turn.
    const whose = line?.own?.find((o) => o.done?.some((d) => a.extras?.includes(d.id)))?.personId ?? a.personId;
    if (mine.length > 0) used.set(whose, [...(used.get(whose) ?? []), ...mine]);
    if (a.extras?.includes(RECKLESS)) reckless.add(a.personId);
  }
  return { fighting, used: (personId) => used.get(personId) ?? [], casts: (personId) => casts.get(personId) ?? [], reckless };
}

export interface TickScene {
  /** A fight is on and the attacker is in it. */
  fighting: boolean;
  /** It is the attacker's own turn. */
  mine: boolean;
  /** They have attacked already this turn. */
  attacked: boolean;
  /** What they used since the turn began. */
  used: readonly string[];
  /** They attacked recklessly, and it still lasts. */
  reckless: boolean;
  /** This attack is made with Strength. */
  strength: boolean;
  /** They are raging. */
  raging?: boolean;
  /** Frenzy is theirs, and they are raging. */
  berserk?: boolean;
  /** Whether it is made with Strength, where the sheet can say (`strengthKnown`). */
  known?: boolean;
}

/**
 * The ticks of a request that the rules let stand, and a line for each that
 * they do not. A tick is left out and the attack is still made: what was
 * asked for one blow should not cost the blow.
 */
export function heldTicks(ticked: readonly string[], scene: TickScene): { ticks: string[]; why: string[] } {
  const id = (t: string): string => t.split(":")[0] ?? "";
  const why: string[] = [];
  let ticks = [...ticked];
  const drop = (name: string, because: string): void => {
    // What only goes with it goes with it: a Cunning Strike with its Sneak Attack, the fall an Eldritch Smite can bring with the smite,
    // the Hit Point Die that Lifedrinker's damage lets them spend, a Brutal Strike's effects.
    ticks = ticks.filter(
      (t) =>
        id(t) !== name &&
        !(name === "sneak-attack" && id(t).startsWith("cunning-")) &&
        !(name === "eldritch-smite" && id(t).startsWith("eldritch-smite-")) &&
        !(name === "lifedrinker" && id(t).startsWith("lifedrinker-")) &&
        !(name === "brutal-strike" && isBrutalTick(id(t))),
    );
    why.push(because);
  };
  const has = (name: string): boolean => ticks.some((t) => id(t) === name);

  // classes/barbarian/barbarian-class-features/level-2-reckless-attack: "When you make your first attack roll on your turn, you can decide to attack recklessly."
  if (has(RECKLESS)) {
    if (scene.reckless) drop(RECKLESS, "");
    else if (!scene.strength) drop(RECKLESS, "Reckless Attack was left out: it is for attacks made with Strength.");
    else if (scene.fighting && (!scene.mine || scene.attacked)) drop(RECKLESS, "Reckless Attack was left out: it is decided with the first attack roll of their own turn.");
  }
  const reckless = scene.strength && (scene.reckless || has(RECKLESS));
  // .../barbarian-subclass-path-of-the-berserker/level-3-frenzy: "If you use Reckless Attack while your Rage is active"; level-9-brutal-strike: "If you use Reckless Attack".
  // Frenzy is nothing to decide: "you deal extra damage to the first target you hit on your turn with a Strength-based attack".
  if (scene.berserk && reckless && scene.mine && !has("frenzy") && !scene.used.includes("frenzy")) ticks.push("frenzy");
  for (const name of ["frenzy", "brutal-strike"]) {
    // Nobody asks for a Frenzy, so nobody is told that there was none.
    if (has(name) && !reckless) drop(name, name === "frenzy" ? "" : `${ONCE_A_TURN[name]} was left out: it follows a Reckless Attack made with Strength.`);
  }
  // .../level-9-brutal-strike: "you can cause one Brutal Strike effect of your choice". An effect ticked without the Brutal Strike is
  // nothing, and says so. (One whose Brutal Strike was left out above went with it, under that reason.)
  const lone = has("brutal-strike") ? [] : ticks.filter((t) => isBrutalTick(id(t)));
  if (lone.length > 0) {
    ticks = ticks.filter((t) => !lone.includes(t));
    why.push(`${lone.length === 1 ? "A Brutal Strike's effect was left out: it goes" : "A Brutal Strike's effects were left out: they go"} with a Brutal Strike, and that was not ticked.`);
  }
  // classes/barbarian/barbarian-class-features/level-1-rage, "Rage Damage": "When you make an attack using Strength ... you gain a bonus to the damage".
  // Where the weapon says which ability it is made with, the app adds it or leaves it out; an attack by another name goes by the tick.
  if (scene.raging && scene.known === true && !has(RAGE_DAMAGE)) ticks.push(RAGE_DAMAGE);
  if (has(RAGE_DAMAGE) && scene.known === false) drop(RAGE_DAMAGE, "Rage Damage was left out: this attack is not made with Strength.");
  // .../level-3-frenzy: "on your turn"; classes/cleric/cleric-class-features/level-7-blessed-strikes and
  // classes/druid/druid-class-features/level-7-elemental-fury: "Once on each of your turns". Not with a blow struck in somebody else's.
  for (const name of scene.fighting && !scene.mine ? ["frenzy", "divine-strike", "primal-strike"] : []) {
    if (has(name)) drop(name, `${ONCE_A_TURN[name]} was left out: it is for their own turn.`);
  }
  if (scene.fighting) {
    for (const [name, words] of Object.entries(ONCE_A_TURN)) {
      if (has(name) && scene.used.includes(name)) drop(name, `${words} was left out: it is once a turn, and this turn has had it.`);
    }
  }
  return { ticks, why: why.filter((line) => line !== "") };
}

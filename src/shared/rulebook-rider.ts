// What a stat block's attack does beyond the damage it always deals, read from its own words (docs/rulebook.md R218).
//
// An attack out of the book keeps what follows its damage as words, its rider: "Plus 2 (1d4) Slashing damage if the
// attack roll had Advantage." Those the app can do are read here, one part each, and everything else stays words for
// whoever plays. A grip, and being knocked down with nothing asked, are read in rulebook-grapple.ts.
//
// Pure: src/server/rulebook/attack.ts does them, and the Attack panel says beforehand which the app sees to.

import type { Ability } from "./rulebook.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import { DAMAGE_TYPES, type DamageType } from "./rulebook-full.ts";
import { ABILITY_NAME, CREATURE_SIZES, type CreatureSize } from "./rulebook-play.ts";
import type { Curse } from "./rulebook-curses.ts";
import type { Gone, Rises } from "./rulebook-remains.ts";
import { riderDone } from "./rulebook-grapple.ts";
import { GIVEN_CONDITIONS, type GivenCondition, type Until } from "./rulebook-lasting.ts";

/** What one of them asks for before it does anything. */
export type RiderIf =
  /** The roll had Advantage, and no Disadvantage against it. */
  | { is: "advantage" }
  /** Whoever attacks is Bloodied, or whoever is hit is. */
  | { is: "worn" }
  | { is: "bloodied" }
  /** Whoever is hit is missing any of their Hit Points. */
  | { is: "hurt" }
  /** Whoever is hit is in the attacker's grip. */
  | { is: "held" }
  /** It is the first round of the fight. */
  | { is: "opening" }
  /** The attacker came so many feet straight at them right before. Only a map can say. */
  | { is: "charge"; feet: number };

export type RiderDoes =
  /** The attack roll has Advantage. */
  | { does: "better"; if: RiderIf }
  /** More damage, or that damage in place of the attack's first. */
  | { does: "more" | "instead"; if: RiderIf; dice: DamagePart }
  /** A run at somebody: more damage, the ground, or both. `then`: the other attack it may make at once, which stays with whoever plays. */
  | { does: "charge"; feet: number; size: CreatureSize; dice?: DamagePart; then?: string }
  /**
   * Conditions on whoever is hit, behind a saving throw or not. `spares`: an Undead is left alone, or an elf as well.
   * `again`: they make the saving throw again as their next turn ends, and a failed one brings that in its place for so
   * many minutes. `deep`: a saving throw failed by so much leaves the same for a minute, and another with it that any
   * damage ends.
   */
  | { does: "leaves"; what: GivenCondition[]; until: Until; save?: { ability: Ability; dc: number }; spares?: ("Undead" | "elf")[]; again?: { what: GivenCondition; minutes: number }; deep?: { by: number; what: GivenCondition }; wastes?: { count: number; sides: number; kind: DamageType } }
  /** For as long as the poisoning the same hit gave, they regain no Hit Points. */
  | { does: "festers" }
  /**
   * Something is in them that goes on for days (docs/rulebook.md R260). `humanoid`: in nobody else. `save`: behind a saving
   * throw, and with `day` a success keeps this one's off them for 24 hours. `minutes` and `mortal`: how long it is there,
   * and that it goes with whoever did it. One that is `sick` is no curse but the Poisoned condition (R261).
   */
  | { does: "curses"; curse: Curse; humanoid?: true; save?: { ability: Ability; dc: number }; day?: true; minutes?: number; mortal?: true }
  /** They are on fire. */
  | { does: "burns" }
  /** They bleed from it, one wound at a time, behind a saving throw: what goes as each of their turns begins, and what the check that closes it is against. */
  | { does: "wounds"; save: { ability: Ability; dc: number }; starts: { count: number; sides: number }; stanch: number }
  /** Their Hit Point maximum is lower by the damage they took, or by what they took of one type. */
  | { does: "drains"; kind?: string }
  /** Their score of an ability is lower by these dice, and they die where that leaves nothing of it. */
  | { does: "weakens"; ability: Ability; dice: { count: number; sides: number } }
  /** Armor they wear is the worse for it, and gone once it offers no more than none would (docs/rulebook.md R226). */
  | { does: "eats" }
  /** What becomes of whoever it reduces to 0 Hit Points: dead, or Stable and poisoned for so many minutes, with another condition for as long. */
  | { does: "fells"; at0: "dies"; /** And how the body goes, where nothing is left of it (rulebook-remains.ts). */ gone?: Gone }
  /** Out of the body of a Humanoid it kills something rises, hours later. */
  | ({ does: "rises" } & Rises)
  | { does: "fells"; at0: "stable"; what: GivenCondition; minutes: number }
  /** Getting out of the grip the same hit took is harder. */
  | { does: "tight" }
  /** The next attack roll against them has Advantage; they are slower; their own next attack roll has Disadvantage; they can take no Reaction. */
  | { does: "opens" }
  | { does: "slows"; feet: number }
  /** Until their next turn ends: no Bonus Action, no Reaction, less Speed, and a move or an action, not both (an Ice Devil's Ice Spear). */
  | { does: "numbs"; feet: number }
  | { does: "hinders"; feet?: number }
  | { does: "stills" }
  /** The attacker's own next attack roll in this turn has Advantage. */
  | { does: "follows" }
  /** Driven straight away from the attacker, or drawn straight toward them. */
  | { does: "push" | "pull"; feet: number; size: CreatureSize; prone?: true }
  /**
   * The attacker clings to whoever it hit (docs/rulebook.md R222). `size`: no larger than this, or it does not. `ties`:
   * what it can do meanwhile. `what` and `chokes`: what they have for as long as it does, with `covers` only where the
   * roll had Advantage and they are no larger than that. `saps`: damage as each of its turns begins. `shares`: it takes
   * half of any damage and they as much. `dc`: what getting it off is rolled against, 0 where nothing is rolled.
   */
  | { does: "clings"; ties: "self" | "others" | "only"; dc: number; size?: CreatureSize; what?: GivenCondition[]; chokes?: true; covers?: CreatureSize; saps?: DamagePart; shares?: true }
  /** In place of its damage it closes around whoever it hit, who is in its grip and hurt as each of their own turns begins. */
  | { does: "smothers"; size: CreatureSize; escape: number; starts: DamagePart }
  /**
   * Nothing to do: what is thrown is in the thrower's hand again, as the app has it anyway; or the words are about a
   * thing that lies there, and an attack in the app is always at somebody.
   */
  | { does: "returns" };

/** One part of a rider: its own words, and what the app does for them. */
export interface RiderPart {
  words: string;
  does?: RiderDoes;
}

const DICE = String.raw`\d+ \((\d+)d(\d+)(?: ([+\u2212-]) (\d+))?\) (\w+) damage`;
const WHOSE = String.raw`(its|the [\w ]+?[\u2019']s)`;

const dice = (m: readonly (string | undefined)[], at: number): DamagePart | null => {
  const kind = DAMAGE_TYPES.find((k) => k === m[at + 4]);
  return kind ? { count: Number(m[at]), sides: Number(m[at + 1]), plus: Number(m[at + 3] ?? 0) * (m[at + 2] && m[at + 2] !== "+" ? -1 : 1), kind } : null;
};
const sizeOf = (word: string | undefined): CreatureSize | undefined => CREATURE_SIZES.find((s) => s === word?.toLowerCase());
/** "until the start of its next turn" is whoever was hit's own; "the centipede's" is the attacker's. */
const untilOf = (edge: string | undefined, whose: string | undefined): Until => (whose === "its" ? (edge === "start" ? "their-start" : "their-end") : edge === "start" ? "start" : "end");
const abilityOf = (word: string | undefined): Ability | undefined => (Object.keys(ABILITY_NAME) as Ability[]).find((a) => ABILITY_NAME[a] === word);
const conditionsOf = (words: string): GivenCondition[] | null => {
  const all = words.split(" and ").map((w) => GIVEN_CONDITIONS.find((c) => c === w.toLowerCase()));
  return all.every((c): c is GivenCondition => c !== undefined) ? all : null;
};

/** Each shape of sentence the book uses, and what it comes to. One that does not come to anything the app knows stays words. */
const SHAPES: readonly { says: RegExp; reads: (m: RegExpExecArray) => RiderDoes | null }[] = [
  {
    says: /With Advantage (?:if the target (doesn[\u2019']t have all its Hit Points|is Grappled by the [\w ]+?)|during the (first round of each combat))\./,
    reads: (m) => ({ does: "better", if: { is: m[2] ? "opening" : m[1]!.startsWith("doesn") ? "hurt" : "held" } }),
  },
  {
    says: new RegExp(String.raw`Plus ${DICE} if the attack roll had Advantage\.`),
    reads: (m) => {
      const more = dice(m, 1);
      return more && { does: "more", if: { is: "advantage" }, dice: more };
    },
  },
  {
    says: new RegExp(String.raw`Or ${DICE} if (?:the swarm is (Bloodied)|the target is (Bloodied)|the target is (Grappled) by the [\w ]+?|the [\w ]+? had (Advantage) on the attack roll|the [\w ]+? moved (\d+)\+ feet straight toward the target immediately before the hit)\.`),
    reads: (m) => {
      const other = dice(m, 1);
      return other && { does: "instead", if: m[6] ? { is: "worn" } : m[7] ? { is: "bloodied" } : m[8] ? { is: "held" } : m[9] ? { is: "advantage" } : { is: "charge", feet: Number(m[10]) }, dice: other };
    },
  },
  {
    says: new RegExp(String.raw`If (?:the )?target is (?:an? )?(\w+) or smaller(?: creature)? and the [\w ]+? moved (\d+)\+ feet straight toward it immediately before the hit, the target (?:takes an extra ${DICE} and )?has the Prone condition(?:, and (the \w+ can make one \w+ attack against it))?\.`),
    reads: (m) => {
      const size = sizeOf(m[1]);
      const more = m[3] ? dice(m, 3) : undefined;
      return size && more !== null ? { does: "charge", feet: Number(m[2]), size, ...(more ? { dice: more } : {}), ...(m[8] ? { then: `${m[8][0]!.toUpperCase()}${m[8].slice(1)}.` } : {}) } : null;
    },
  },
  {
    says: new RegExp(String.raw`(?:And the|The) target has the (\w+(?: and \w+)*) conditions? until the (start|end) of ${WHOSE} next turn\.`),
    reads: (m) => {
      const what = conditionsOf(m[1]!);
      return what && { does: "leaves", what, until: untilOf(m[2], m[3]) };
    },
  },
  {
    // A longer one goes on after this ("Failure by 5 or More: ..."), and is left whole to whoever plays.
    says: new RegExp(String.raw`If the target is (a creature|a creature that isn[\u2019']t an Undead or elf|a non-Undead creature), it is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. Failure: The target has the (\w+) condition until the (start|end) of ${WHOSE} next turn\.(?! (?:Failure|Success|While))`),
    reads: (m) => {
      const what = conditionsOf(m[4]!);
      const ability = abilityOf(m[2]);
      if (!what || !ability) return null;
      const spares: ("Undead" | "elf")[] = [...(m[1]!.includes("Undead") ? (["Undead"] as const) : []), ...(m[1]!.includes("elf") ? (["elf"] as const) : [])];
      return { does: "leaves", what, until: untilOf(m[5], m[6]), save: { ability, dc: Number(m[3]) }, ...(spares.length > 0 ? { spares } : {}) };
    },
  },
  {
    // A Cockatrice's Petrifying Bite.
    says: /If the target is a creature, it is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. First Failure: The target has the (\w+) condition\. The target repeats the save at the end of its next turn if it is still \3, ending the effect on itself on a success\. Second Failure: The target has the (\w+) condition, instead of the \3 condition, for (\d+) hours?\./,
    reads: (m) => {
      const [first, then] = [conditionsOf(m[3]!), conditionsOf(m[4]!)];
      const ability = abilityOf(m[1]);
      return first && then && ability ? { does: "leaves", what: first, until: "their-end", save: { ability, dc: Number(m[2]) }, again: { what: then[0]!, minutes: Number(m[5]) * 60 } } : null;
    },
  },
  {
    // A Pit Fiend's Bite (docs/rulebook.md R263): a poison that eats at them, and a saving throw as each of their turns ends.
    says: /If the target is a creature, it must make the following saving throw\. (\w+) Saving Throw: DC (\d+)\. Failure: The target has the (\w+) condition\. While \3, the target can[\u2019']t regain Hit Points and takes \d+ \((\d+)d(\d+)\) (\w+) damage at the start of each of its turns, and it repeats the save at the end of each of its turns, ending the effect on itself on a success\. After 1 minute, it succeeds automatically\./,
    reads: (m) => {
      const [what, ability] = [conditionsOf(m[3]!), abilityOf(m[1])];
      return what && ability && (DAMAGE_TYPES as readonly string[]).includes(m[6]!) ? { does: "leaves", what, until: "minute", save: { ability, dc: Number(m[2]) }, wastes: { count: Number(m[4]), sides: Number(m[5]), kind: m[6] as DamageType } } : null;
    },
  },
  {
    // A Homunculus's Bite.
    says: new RegExp(String.raw`And the target is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. Failure: The target has the (\w+) condition until the (start|end) of ${WHOSE} next turn\. Failure by (\d+) or More: The target has the \3 condition for 1 minute\. While \3, the target has the (\w+) condition, which ends early if the target takes any damage\.`),
    reads: (m) => {
      const [what, more] = [conditionsOf(m[3]!), conditionsOf(m[7]!)];
      const ability = abilityOf(m[1]);
      return what && more && ability ? { does: "leaves", what, until: untilOf(m[4], m[5]), save: { ability, dc: Number(m[2]) }, deep: { by: Number(m[6]), what: more[0]! } } : null;
    },
  },
  {
    // A Werewolf's Bite, and every lycanthrope's.
    says: /If the target is a Humanoid, it is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. Failure: The target is cursed\. If the cursed target drops to 0 Hit Points, it instead becomes an? ([\w ]+?) under the GM[\u2019']s control and has (\d+) Hit Points\. Success: The target is immune to this [\w ]+?[\u2019']s curse for 24 hours\./,
    reads: (m) => {
      const ability = abilityOf(m[1]);
      return ability ? { does: "curses", curse: { into: { name: m[3]!, hp: Number(m[4]) } }, humanoid: true, save: { ability, dc: Number(m[2]) }, day: true } : null;
    },
  },
  {
    // A Mummy's and a Mummy Lord's Rotting Fist, and a Rakshasa's Cursed Touch.
    says: /If the target is a creature, it is cursed\. While cursed, (the target can[\u2019']t regain Hit Points, )?(?:(its Hit Point maximum doesn[\u2019']t return to normal when finishing a Long Rest)|(?:it|the target) gains no benefit from finishing a (Short or )?Long Rest)(?:, and its Hit Point maximum decreases by \d+ \((\d+)d(\d+)\) every 24 hours that elapse)?\./,
    reads: (m) => ({
      does: "curses",
      curse: {
        ...(m[1] ? { shuts: true as const } : {}),
        ...(m[2] ? { keeps: true as const } : { idle: m[3] ? (["short", "long"] as const) : (["long"] as const) }),
        ...(m[4] ? { each: { when: "day" as const, dice: { count: Number(m[4]), sides: Number(m[5]) } } } : {}),
      },
    }),
  },
  {
    // A Death Dog's Bite: a poison of days (docs/rulebook.md R261).
    says: /If the target is a creature, it is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. First Failure: The target has the Poisoned condition\. While Poisoned, the target[\u2019']s Hit Point maximum doesn[\u2019']t return to normal when finishing a Long Rest, and it repeats the save every 24 hours that elapse, ending the effect on itself on a success\. Subsequent Failures: The Poisoned target[\u2019']s Hit Point maximum decreases by \d+ \((\d+)d(\d+)\)\./,
    reads: (m) => {
      const ability = abilityOf(m[1]);
      if (!ability) return null;
      const save = { ability, dc: Number(m[2]) };
      return { does: "curses", curse: { sick: true, keeps: true, each: { when: "day", dice: { count: Number(m[3]), sides: Number(m[4]) }, save } }, save };
    },
  },
  {
    // An Otyugh's.
    says: /And the target has the Poisoned condition\. Whenever the Poisoned target finishes a Long Rest, it is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. Failure: The target[\u2019']s Hit Point maximum decreases by \d+ \((\d+)d(\d+)\) and doesn[\u2019']t return to normal until the Poisoned condition ends on the target\. Success: The Poisoned condition ends\./,
    reads: (m) => {
      const ability = abilityOf(m[1]);
      return ability ? { does: "curses", curse: { sick: true, each: { when: "rest", dice: { count: Number(m[3]), sides: Number(m[4]) }, save: { ability, dc: Number(m[2]) } } } } : null;
    },
  },
  {
    // A Bearded Devil's Infernal Glaive (docs/rulebook.md R262).
    says: /If the target is a creature and doesn[\u2019']t already have an infernal wound, it is subjected to the following effect\. (\w+) Saving Throw: DC (\d+)\. Failure: The target receives an infernal wound\. While wounded, the target loses \d+ \((\d+)d(\d+)\) Hit Points at the start of each of its turns\. The wound closes after 1 minute, after a spell restores Hit Points to the target, or after the target or a creature within 5 feet of it takes an action to stanch the wound, doing so by succeeding on a DC (\d+) Wisdom \(Medicine\) check\./,
    reads: (m) => {
      const ability = abilityOf(m[1]);
      return ability ? { does: "wounds", save: { ability, dc: Number(m[2]) }, starts: { count: Number(m[3]), sides: Number(m[4]) }, stanch: Number(m[5]) } : null;
    },
  },
  {
    // An Incubus's Restless Touch.
    says: /And the target is cursed for (\d+) hours or until the [\w ]+? dies\. Until the curse ends, the target gains no benefit from finishing (Short|Long) Rests\./,
    reads: (m) => ({ does: "curses", curse: { idle: [m[2] === "Short" ? "short" : "long"] }, minutes: Number(m[1]) * 60, mortal: true }),
  },
  { says: /(?:Until this poison ends|While Poisoned), the target can[\u2019']t regain Hit Points\./, reads: () => ({ does: "festers" }) },
  { says: /If the target is a creature or a flammable object(?: that isn[\u2019']t being worn or carried)?, it starts burning\./, reads: () => ({ does: "burns" }) },
  { says: /If the target is a flammable object that isn[\u2019']t being worn or carried, it starts burning\./, reads: () => ({ does: "returns" }) },
  {
    says: /(?:If the target is a creature, its|And the target[\u2019']s) Hit Point maximum decreases by an amount equal to the (?:(\w+) )?damage taken\./,
    reads: (m) => ({ does: "drains", ...(m[1] ? { kind: m[1] } : {}) }),
  },
  {
    says: /Nonmagical armor worn by the target takes a [\u2212-]1 penalty to the AC it offers\. The armor is destroyed if the penalty reduces its AC to 10\. The penalty can be removed by casting the \*?Mending\*? spell on the armor\./,
    reads: () => ({ does: "eats" }),
  },
  {
    says: /And the target[\u2019']s (\w+) score decreases by (\d+)d(\d+)\. The target dies if this reduces that score to 0\./,
    reads: (m) => {
      const ability = abilityOf(m[1]);
      return ability ? { does: "weakens", ability, dice: { count: Number(m[2]), sides: Number(m[3]) } } : null;
    },
  },
  { says: /The target dies if it is reduced to 0 Hit Points by this attack\.( Its body is then absorbed into the [\w ]+?, leaving only equipment behind\.)?/, reads: (m) => ({ does: "fells", at0: "dies", ...(m[1] ? { gone: "eaten" as const } : {}) }) },
  { says: /A creature dies and turns to dust if reduced to 0 Hit Points by this attack\./, reads: () => ({ does: "fells", at0: "dies", gone: "dust" }) },
  { says: /If a Humanoid is slain by this attack, an? \**(\w+)\** rises from the corpse (\d+)d(\d+) hours later\./, reads: (m) => ({ does: "rises", into: m[1]!, hours: { count: Number(m[2]), sides: Number(m[3]) } }) },
  {
    says: /If (?:this damage reduces the target to 0 Hit Points|the target is reduced to 0 Hit Points by this attack), the target becomes Stable,? (?:and it|but) has the Poisoned condition for (\d+) hours?\. While (?:Poisoned|it has the Poisoned condition), the target (?:also )?has the (\w+) condition\./,
    reads: (m) => {
      const what = conditionsOf(m[2]!);
      return what && { does: "fells", at0: "stable", what: what[0]!, minutes: Number(m[1]) * 60 };
    },
  },
  { says: /Ability checks made to escape this grapple have Disadvantage\./, reads: () => ({ does: "tight" }) },
  { says: new RegExp(String.raw`And the next attack roll made against the target before the start of ${WHOSE} next turn has Advantage\.`), reads: () => ({ does: "opens" }) },
  { says: /Until the end of its next turn, the target can[\u2019']t take a Bonus Action or Reaction, its Speed decreases by (\d+) feet, and it can move or take one action on its turn, not both\./, reads: (m) => ({ does: "numbs", feet: Number(m[1]) }) },
  // A Dragon Turtle's Bite. Nobody here has Resistance to fire for being under water, so there is nothing to take from them.
  { says: /Being underwater doesn[\u2019']t grant Resistance to this \w+ damage\./, reads: () => ({ does: "returns" }) },
  { says: /(?:If the target is a creature, its|And the target[\u2019']s) Speed decreases by (\d+) feet until the end of its next turn\./, reads: (m) => ({ does: "slows", feet: Number(m[1]) }) },
  {
    says: /And the target (?:is pushed up to (\d+) feet straight away from the [\w ]+? and )?has Disadvantage on the next attack roll it makes before the end of its next turn\./,
    reads: (m) => ({ does: "hinders", ...(m[1] ? { feet: Number(m[1]) } : {}) }),
  },
  { says: new RegExp(String.raw`And the target can[\u2019']t take Reactions until the start of ${WHOSE} next turn\.`), reads: () => ({ does: "stills" }) },
  { says: /And the [\w ]+? has Advantage on the next attack roll it makes before the end of this turn\./, reads: () => ({ does: "follows" }) },
  {
    says: /If the target is an? (\w+) or smaller creature, the [\w ]+? (pushes|pulls) the target (?:up to )?(\d+) feet straight (?:away from|toward) itself(, and the target has the Prone condition)?\./,
    reads: (m) => {
      const size = sizeOf(m[1]);
      return size ? { does: m[2] === "pushes" ? "push" : "pull", feet: Number(m[3]), size, ...(m[4] ? { prone: true as const } : {}) } : null;
    },
  },
  {
    // A Stirge's Proboscis.
    says: new RegExp(
      String.raw`And the [\w ]+? attaches to the target\. While attached, the [\w ]+? can[\u2019']t make \w+ attacks, and the target takes ${DICE} at the start of each of the [\w ]+?[\u2019']s turns\. The [\w ]+? can detach itself by spending 5 feet of its movement\. The target or a creature within 5 feet of it can detach the [\w ]+? as an action\.`,
    ),
    reads: (m) => {
      const saps = dice(m, 1);
      return saps && { does: "clings", ties: "self", dc: 0, saps };
    },
  },
  {
    // A Darkmantle's Crush.
    says: /And the [\w ]+? attaches to the target\. If the target is an? (\w+) or smaller creature and the [\w ]+? had Advantage on the attack roll, it covers the target, which has the (\w+) condition and is suffocating while the [\w ]+? is attached in this way\. While attached to a target, the [\w ]+? can attack only the target but has Advantage on its attack rolls\. Its Speed becomes 0, it can[\u2019']t benefit from any bonus to its Speed, and it moves with the target\. A creature can take an action to try to detach the [\w ]+? from itself, doing so with a successful DC (\d+) Strength \(Athletics\) check\. On its turn, the [\w ]+? can detach itself by using 5 feet of movement\./,
    reads: (m) => {
      const [covers, what] = [sizeOf(m[1]), conditionsOf(m[2]!)];
      return covers && what ? { does: "clings", ties: "only", dc: Number(m[3]), covers, what, chokes: true } : null;
    },
  },
  {
    // A Cloaker's Attach.
    says: /If the target is an? (\w+) or smaller creature, the [\w ]+? attaches to it\. While the [\w ]+? is attached, the target has the (\w+) condition, and the [\w ]+? can[\u2019']t make \w+ attacks against other targets\. In addition, the [\w ]+? halves the damage it takes \(round down\), and the target takes the same amount of damage\. The [\w ]+? can detach itself by spending 5 feet of movement\. The target or a creature within 5 feet of it can take an action to try to detach the [\w ]+?, doing so by succeeding on a DC (\d+) Strength \(Athletics\) check\./,
    reads: (m) => {
      const [size, what] = [sizeOf(m[1]), conditionsOf(m[2]!)];
      return size && what ? { does: "clings", ties: "others", dc: Number(m[3]), size, what, shares: true } : null;
    },
  },
  {
    // An Animated Rug's Smother.
    says: new RegExp(
      String.raw`If the target is an? (\w+) or smaller creature, the [\w ]+? can give it the Grappled condition \(escape DC (\d+)\) instead of dealing damage\. Until the grapple ends, the target has the Blinded and Restrained conditions, is suffocating, and takes ${DICE} at the start of each of its turns\. The [\w ]+? can smother only one creature at a time\. While grappling the target, the [\w ]+? can[\u2019']t take this action, the [\w ]+? halves the damage it takes \(round down\), and the target takes the same amount of damage\.`,
    ),
    reads: (m) => {
      const [size, starts] = [sizeOf(m[1]), dice(m, 3)];
      return size && starts ? { does: "smothers", size, escape: Number(m[2]), starts } : null;
    },
  },
  { says: /Hit or Miss: The \w+ magically returns to the [\w ]+?[\u2019']s hand (?:or hovers within 5 feet of the [\w ]+? )?immediately after a ranged attack\./, reads: () => ({ does: "returns" }) },
];

/** A rider in its parts, in the order the book has them: what the app does, and between them the words it does not know. */
export function readRider(rider: string): RiderPart[] {
  const found: { at: number; to: number; does: RiderDoes }[] = [];
  for (const s of SHAPES) {
    const all = new RegExp(s.says.source, "g");
    for (let m = all.exec(rider); m; m = all.exec(rider)) {
      // A part is a sentence of its own, and never the end of another's.
      if (m.index > 0 && !rider.slice(0, m.index).endsWith(". ")) continue;
      const does = s.reads(m);
      if (does) found.push({ at: m.index, to: m.index + m[0].length, does });
    }
  }
  found.sort((a, b) => a.at - b.at);
  const out: RiderPart[] = [];
  let done = 0;
  const words = (to: number): void => {
    const between = rider.slice(done, to).trim();
    if (between) out.push({ words: between });
  };
  for (const f of found) {
    if (f.at < done) continue;
    words(f.at);
    out.push({ words: rider.slice(f.at, f.to), does: f.does });
    done = f.to;
  }
  words(rider.length);
  return out;
}

/** What the app knows of an attack that one of them can ask about. Left out is what nobody can say, and that part stays words. */
export interface RiderScene {
  advantage?: boolean;
  /** Whoever attacks is Bloodied. */
  worn?: boolean;
  bloodied?: boolean;
  hurt?: boolean;
  held?: boolean;
  opening?: boolean;
  /** How many feet they came straight at whoever is attacked, right before. */
  ran?: number;
}

/** Whether what it asks for is so, or nothing where nobody can say. */
export function riderHolds(asks: RiderIf, scene: RiderScene): boolean | undefined {
  if (asks.is !== "charge") return scene[asks.is];
  return scene.ran === undefined ? undefined : scene.ran >= asks.feet;
}

/** Whether the app can do a part where the attack is made: what lasts asks for a fight, and a run at somebody for a map. */
export const riderPlayed = (does: RiderDoes, at: { fighting: boolean; map: boolean }): boolean => {
  const asks = does.does === "charge" ? { is: "charge" as const } : "if" in does ? does.if : undefined;
  if (asks) return asks.is === "charge" ? at.fighting && at.map : asks.is === "held" || asks.is === "opening" ? at.fighting : true;
  return does.does === "returns" || does.does === "eats" || does.does === "curses" || at.fighting;
};

/** A rider as the Attack panel says it beforehand: what the app sees to by itself, and what it leaves to whoever plays. */
export function riderSplit(rider: string, at: { fighting: boolean; map: boolean }): { app: string; yours: string } {
  const parts = readRider(rider);
  const played = (p: RiderPart): boolean => p.does !== undefined && riderPlayed(p.does, at);
  const rest = parts.filter((p) => !played(p)).map((p) => p.words).join(" ");
  const laid = at.fighting ? riderDone(rest) : null;
  return { app: [...(laid ? [laid.words] : []), ...parts.filter(played).map((p) => p.words)].join(" "), yours: laid ? laid.left : rest };
}

/** The damage as the book writes it: "1d8 + 2 Piercing". */
export const partWords = (d: DamagePart): string => `${d.count}d${d.sides}${d.plus > 0 ? ` + ${d.plus}` : d.plus < 0 ? ` \u2212 ${Math.abs(d.plus)}` : ""} ${d.kind}`;

/** Why it did what it did, for the line beside the roll. */
export function riderWhy(asks: RiderIf, who: string, target: string): string {
  if (asks.is === "advantage") return "The attack roll had Advantage";
  if (asks.is === "worn") return `${who} is Bloodied`;
  if (asks.is === "bloodied") return `${target} is Bloodied`;
  if (asks.is === "hurt") return `${target} is hurt already`;
  if (asks.is === "held") return `${who} has hold of ${target}`;
  if (asks.is === "opening") return "It is the first round of the fight";
  return `${who} came ${asks.feet} feet or more straight at ${target}`;
}

const PLAIN: Readonly<Record<GivenCondition, (who: string, by: string) => string>> = {
  blinded: (who) => `${who} cannot see`,
  charmed: (who, by) => `${who} is charmed by ${by} and cannot bring themself to attack them`,
  deafened: (who) => `${who} cannot hear`,
  frightened: (who, by) => `${who} is afraid of ${by}`,
  grappled: (who, by) => `${who} is held by ${by}`,
  incapacitated: (who) => `${who} cannot act`,
  invisible: (who) => `${who} cannot be seen`,
  paralyzed: (who) => `${who} cannot move, speak or act`,
  petrified: (who) => `${who} is turned to stone`,
  poisoned: (who) => `${who} is sick with poison`,
  prone: (who) => `${who} is on the ground`,
  restrained: (who) => `${who} is held fast`,
  stunned: (who) => `${who} is stunned and cannot act`,
  unconscious: (who) => `${who} is unconscious`,
};
/** What a hit leaves on somebody, in plain words: "Sam is sick with poison". */
export const stateSays = (what: readonly GivenCondition[], who: string, by: string): string =>
  what
    .map((w, i) => {
      const words = PLAIN[w](i === 0 ? who : "", by).trim();
      if (i === 0) return words;
      // "cannot see or hear", and "is sick with poison and cannot act".
      return words.startsWith("cannot") && PLAIN[what[i - 1]!]("", by).trim().startsWith("cannot") ? words.replace("cannot", "or") : `and ${words}`;
    })
    .join(" ");
/** The same, and until when. */
export const leavesSays = (what: readonly GivenCondition[], until: Until, who: string, by: string): string => `${`${stateSays(what, who, by)} ${untilSays(until, who, by)}`.trim()}.`;
const untilSays = (until: Until, who: string, by: string): string => {
  if (until === "start" || until === "end") return `until ${by}'s next turn ${until === "start" ? "begins" : "ends"}`;
  if (until === "minute") return "for a minute";
  if (until === "their-start" || until === "their-end") return `until ${who}'s own next turn ${until === "their-start" ? "begins" : "ends"}`;
  return "";
};

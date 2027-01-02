// The Traits of a stat block that do something by themselves (docs/rulebook.md R239): a Zombie's Undead Fortitude, a
// Troll's Regeneration, a Flesh Golem's Lightning Absorption, a Magmin's Death Burst. They are kept on the sheet beside
// its actions, by their words, and nobody presses anything for them: the app looks for them where a blow lands, where a
// turn begins and where somebody dies (src/server/rulebook/traits.ts). Those that change nothing but a roll of their
// own, as Magic Resistance does, are features of a sheet (rulebook-features.ts).
//
// Pure: no database, no AI.

import { words, type ActWords } from "./rulebook-actwords.ts";
import { ABILITIES } from "./rulebook-play.ts";
import type { Ability } from "./rulebook.ts";

export type Does =
  /** What would bring them to 0 Hit Points leaves them 1 on a saving throw, unless it was damage of one of these kinds or a Critical Hit. The DC is this much and the damage taken. */
  | { is: "stands"; ability: Ability; dc: number; unless: string[] }
  /** So many Hit Points back as each turn of theirs begins. Damage of one of `stops` keeps it from them on their next turn. `lasts`: 0 Hit Points alone do not kill them. */
  | { is: "regains"; amount: number; stops: string[]; lasts: boolean }
  /** Damage of this kind gives them as many Hit Points as it would have taken. */
  | { is: "absorbs"; kind: string }
  /** It goes off as they die, in words an action is read from (rulebook-acts.ts). */
  | { is: "bursts"; burst: string }
  /** Advantage on attack rolls, and on saving throws with `saves`: while they are Bloodied themselves, or against whoever has lost any Hit Points. `melee`: only for what they strike with by hand. */
  | { is: "fierce"; when: "bloodied" | "hurt"; melee?: true; saves?: true }
  /** They and their allies no farther off than this have Advantage on attack rolls and saving throws, while they can act. */
  | { is: "leads"; feet: number }
  /** Attack rolls against them have Disadvantage, while they can act. */
  | { is: "blurs" }
  /** Damage of this kind gives them Disadvantage on attack rolls and ability checks until the end of their next turn. */
  | { is: "shuns"; kind: string };

export interface Trait {
  /** Its name, without how often it can be used. */
  name: string;
  does: Does;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";
const abilityOf = (name: string): Ability => ABILITIES.find((a) => a === name.slice(0, 3).toLowerCase())!;

const READS: readonly { says: RegExp; reads: (m: RegExpExecArray) => Does }[] = [
  {
    says: new RegExp(
      `^If damage reduces the ${IT} to 0 Hit Points, it makes a (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw \\(DC (\\d+) plus the damage taken\\) unless the damage is (\\w+) or from a Critical Hit\\. On a successful save, the ${IT} drops to 1 Hit Point instead\\.$`,
    ),
    reads: (m) => ({ is: "stands", ability: abilityOf(m[1]!), dc: Number(m[2]), unless: [m[3]!] }),
  },
  {
    says: new RegExp(`^The ${IT} regains (\\d+) Hit Points at the start of each of its turns if it has at least 1 Hit Point\\.$`),
    reads: (m) => ({ is: "regains", amount: Number(m[1]), stops: [], lasts: false }),
  },
  {
    says: new RegExp(
      `^The ${IT} regains (\\d+) Hit Points at the start of each of its turns\\. If the ${IT} takes (\\w+) or (\\w+) damage, this trait doesn't function on the ${IT}'s next turn\\. The ${IT} dies only if it starts its turn with 0 Hit Points and doesn't regenerate\\.$`,
    ),
    reads: (m) => ({ is: "regains", amount: Number(m[1]), stops: [m[2]!, m[3]!], lasts: true }),
  },
  {
    says: new RegExp(`^Whenever the ${IT} is subjected to (\\w+) damage, it (?:takes no damage and instead )?regains a number of Hit Points equal to the \\w+ damage dealt\\.$`),
    reads: (m) => ({ is: "absorbs", kind: m[1]! }),
  },
  { says: new RegExp(`^The ${IT} explodes when it dies\\. (.+)$`), reads: (m) => ({ is: "bursts", burst: m[1]! }) },
  { says: new RegExp(`^The ${IT} has Advantage on melee attack rolls while it is Bloodied\\.$`), reads: () => ({ is: "fierce", when: "bloodied", melee: true }) },
  { says: new RegExp(`^While Bloodied, the ${IT} has Advantage on attack rolls( and saving throws)?\\.$`), reads: (m) => ({ is: "fierce", when: "bloodied", ...(m[1] ? { saves: true as const } : {}) }) },
  { says: new RegExp(`^The ${IT} has Advantage on attack rolls against any creature that doesn't have all its Hit Points\\.$`), reads: () => ({ is: "fierce", when: "hurt" }) },
  {
    says: new RegExp(`^While in a (\\d+)-foot Emanation originating from the ${IT}, the ${IT} and its allies have Advantage on attack rolls and saving throws, provided the ${IT} doesn't have the Incapacitated condition\\.$`),
    reads: (m) => ({ is: "leads", feet: Number(m[1]) }),
  },
  { says: new RegExp(`^Attack rolls against the ${IT} are made with Disadvantage unless the ${IT} has the Incapacitated condition\\.$`), reads: () => ({ is: "blurs" }) },
  { says: new RegExp(`^If the ${IT} takes (\\w+) damage, it has Disadvantage on attack rolls and ability checks until the end of its next turn\\.$`), reads: (m) => ({ is: "shuns", kind: m[1]! }) },
];

/** Reads one of them, or nothing when the app does not play it. */
export function readTrait(act: ActWords): Trait | undefined {
  if (!act.trait) return undefined;
  const text = words(act.text);
  for (const { says, reads } of READS) {
    const m = says.exec(text);
    if (m) return { name: words(act.name).replace(/\s*\([^)]*\)$/, ""), does: reads(m), text };
  }
  return undefined;
}

const known = new Map<string, Trait | undefined>();
/** Those of a sheet that the app plays. Read once for each, since a fight asks often. */
export function traitsOf(sheet: { acts?: readonly ActWords[] }): Trait[] {
  return (sheet.acts ?? []).flatMap((a) => {
    if (!a.trait) return [];
    const key = `${a.name}/${a.text}`;
    if (!known.has(key)) known.set(key, readTrait(a));
    return known.get(key) ?? [];
  });
}

/** The first of a sheet's traits that does this. */
export const traitOf = <K extends Does["is"]>(sheet: { acts?: readonly ActWords[] }, is: K): (Trait & { does: Extract<Does, { is: K }> }) | undefined =>
  traitsOf(sheet).find((t): t is Trait & { does: Extract<Does, { is: K }> } => t.does.is === is);

/** "Acid or Fire". */
export const either = (kinds: readonly string[]): string => kinds.join(" or ");

export const closesSays = (who: string): string => `${who}'s wounds close by themselves.`;
export const opensStill = (who: string, kinds: readonly string[]): string => `${who}'s wounds do not close this time: ${either(kinds)} damage has seen to that.`;
export const perishesSays = (who: string, why: string): string => `${who} lies where they fell, and their wounds do not close: ${why}. That is the end of them.`;

// Why a roll is tilted, as its line says it.
export const fierceWhy = (name: string, when: "bloodied" | "hurt", target: string): string => (when === "hurt" ? `${name}: Advantage, since ${target} is hurt.` : `${name}: Advantage while they are Bloodied.`);
export const leadsWhy = (name: string, who: string): string => `${name}: Advantage near ${who}.`;
export const blursWhy = (name: string, target: string): string => `${name}: ${target} is hard to make out. Disadvantage.`;
export const shunsWhy = (name: string, kind: string): string => `${name}: the ${kind} that got to them leaves them with Disadvantage until their next turn is over.`;

export const burstSays = (who: string): string => `${who} bursts apart as they die.`;

// The Reactions of a stat block that answer a blow: a Bandit Captain's Parry, a Pirate Captain's Riposte (docs/rulebook.md
// R230), a Goblin Boss's Redirect Attack, a Rust Monster's Reflexive Antennae, a Stone Giant's Deflect Missile (R232),
// and an ooze's Split, which answers whatever harm was done to it (R233). One answers no blow at all but a roll that
// somebody makes, and mends it where it failed (rulebook-mend.ts): a Sphinx of Wonder's Burst of Ingenuity (R237). And
// three answer what somebody does on their feet (R253): a Chain Devil's Unnerving Gaze, a Nalfeshnee's Pursuit and a
// Shrieker Fungus's Shriek. An octopus's Ink Cloud answers harm, or somebody who stays beside it (R287).
// They are kept on the sheet beside its other actions, by their words, and each is a row of the table every Reaction to
// a hit is in (rulebook-reactions.ts), so they are offered, paid for and carried out as Shield and Uncanny Dodge are.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";

export type Answers =
  /** More Armor Class against a blow by hand, with a weapon held. `blow`: the attack of theirs that follows at once, when it misses for that. */
  | { is: "parries"; guard: number; blow?: string }
  /** One of their own actions, at once. */
  | { is: "uses"; act: string }
  /** An ally no farther off than this changes places with them, and the blow is on the ally then. */
  | { is: "swaps"; feet: number }
  /** A missile loses this much of its damage. With all of it gone it goes to somebody else, in words an action is read from (rulebook-acts.ts). */
  | { is: "catches"; off: { count: number; sides: number; plus: number }; back: string }
  /** It comes apart in two while it is of one of these sizes and has so many Hit Points: once it becomes Bloodied, or damage of one of these kinds gets at it. */
  | { is: "splits"; sizes: string[]; least: number; kinds: string[] }
  /** An ability check or a saving throw of theirs, or of anybody no farther off than this, is so much the better. */
  | { is: "helps"; plus: number; feet: number }
  /** More Armor Class against the blow, and then somewhere else at once, so many feet off at the most: whoever is this near there is Blinded. */
  | { is: "whirls"; guard: number; feet: number; near: number }
  /** More Armor Class for whoever wears its amulet and is this near, from that blow on until its own next turn begins. */
  | { is: "shields"; plus: number; feet: number }
  /** Whoever begins a turn this near goes through what `act` says, in words an action is read from. */
  | { is: "stares"; feet: number; act: string }
  /** Whoever ends their move no farther off than `feet` has it beside them, within `near` of where they are. */
  | { is: "follows"; feet: number; near: number }
  /** Whoever walks no farther off than `feet` has it shriek, and it is heard `heard` feet away. */
  | { is: "shrieks"; feet: number; heard: number }
  /** Ink in a Cube with sides of `cube` feet about itself, and up to its Swim Speed away from there: when it is hurt under water, or somebody ends a turn no farther off than `near`. */
  | { is: "inks"; cube: number; near?: number };

export interface Retort {
  /** Its name, without how often it can be used. */
  name: string;
  limit?: ActLimit;
  does: Answers;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";
const READS: readonly { says: RegExp; reads: (m: RegExpExecArray) => Answers }[] = [
  {
    says: new RegExp(
      `^Trigger: The ${IT} is hit by a melee attack roll while holding a weapon\\. Response: The ${IT} adds (\\d+) to its AC against that attack, possibly causing it to miss\\.(?: On a miss, the ${IT} makes one (${IT}) attack against the triggering creature if within range\\.)?$`,
    ),
    reads: (m) => ({ is: "parries", guard: Number(m[1]), ...(m[2] ? { blow: m[2] } : {}) }),
  },
  { says: new RegExp(`^Trigger: An attack roll hits the ${IT}\\. Response: The ${IT} uses (${IT})\\.$`), reads: (m) => ({ is: "uses", act: m[1]! }) },
  {
    says: new RegExp(
      `^Trigger: A creature the ${IT} can see makes an attack roll against it\\. Response: The ${IT} chooses a Small or Medium ally within (\\d+) feet of itself\\. The ${IT} and that ally swap places, and the ally becomes the target of the attack instead\\.$`,
    ),
    reads: (m) => ({ is: "swaps", feet: Number(m[1]) }),
  },
  {
    says: new RegExp(
      `^Trigger: The ${IT} is hit by a ranged attack roll and takes Bludgeoning, Piercing, or Slashing damage from it\\. Response: The ${IT} reduces the damage it takes from the attack by \\d+ \\((\\d+)d(\\d+) \\+ (\\d+)\\), and if that damage is reduced to 0, the ${IT} can redirect some of the attack's force\\. (.+)$`,
    ),
    reads: (m) => ({ is: "catches", off: { count: Number(m[1]), sides: Number(m[2]), plus: Number(m[3]) }, back: m[4]! }),
  },
  {
    says: new RegExp(
      `^Trigger: While the ${IT} is (\\w+) or (\\w+) and has (\\d+)\\+ Hit Points, it becomes Bloodied or is subjected to (\\w+) or (\\w+) damage\\. Response: The ${IT} splits into two new [\\w -]+?\\. Each new ${IT} is one size smaller than the original ${IT} and acts on its Initiative\\. The original ${IT}'s Hit Points are divided evenly between the new [\\w -]+? \\(round down\\)\\.$`,
    ),
    reads: (m) => ({ is: "splits", sizes: [m[1]!.toLowerCase(), m[2]!.toLowerCase()], least: Number(m[3]), kinds: [m[4]!, m[5]!] }),
  },
  {
    says: new RegExp(`^Trigger: The ${IT} or another creature within (\\d+) feet makes an ability check or a saving throw\\. Response: The ${IT} adds (\\d+) to the roll\\.$`),
    reads: (m) => ({ is: "helps", plus: Number(m[2]), feet: Number(m[1]) }),
  },
  {
    says: new RegExp(
      `^Trigger: The ${IT} is hit by an attack roll\\. Response: The ${IT} adds (\\d+) to its AC against the attack, possibly causing the attack to miss, and the ${IT} teleports up to (\\d+) feet to an unoccupied space it can see\\. Each creature of its choice that it can see within (\\d+) feet of its destination space has the Blinded condition until the end of the ${IT}'s next turn\\.$`,
    ),
    reads: (m) => ({ is: "whirls", guard: Number(m[1]), feet: Number(m[2]), near: Number(m[3]) }),
  },
  {
    says: new RegExp(
      `^Trigger: An attack roll hits the wearer of the ${IT}'s amulet while the wearer is within (\\d+) feet of the ${IT}\\. Response: The wearer gains a \\+(\\d+) bonus to AC, including against the triggering attack and possibly causing it to miss, until the start of the ${IT}'s next turn\\.$`,
    ),
    reads: (m) => ({ is: "shields", plus: Number(m[2]), feet: Number(m[1]) }),
  },
  {
    says: new RegExp(`^Trigger: A creature the ${IT} can see starts its turn within (\\d+) feet of the ${IT} and can see the ${IT}\\. Response\u2014(\\w+ Saving Throw: DC \\d+), the triggering creature\\. (Failure: .+)$`),
    reads: (m) => ({ is: "stares", feet: Number(m[1]), act: `${m[2]}, one creature within ${m[1]} feet. ${m[3]}` }),
  },
  {
    says: new RegExp(`^Trigger: Another creature the ${IT} can see ends its move within (\\d+) feet of the ${IT}\\. Response: The ${IT} uses Teleport, but its destination space must be within (\\d+) feet of the triggering creature\\.$`),
    reads: (m) => ({ is: "follows", feet: Number(m[1]), near: Number(m[2]) }),
  },
  {
    says: new RegExp(`^Trigger: A creature or a source of Bright Light moves within (\\d+) feet of the ${IT}\\. Response: The ${IT} emits a shriek audible within (\\d+) feet of itself for 1 minute or until the ${IT} dies\\.$`),
    reads: (m) => ({ is: "shrieks", feet: Number(m[1]), heard: Number(m[2]) }),
  },
  {
    says: new RegExp(
      `^Trigger: (?:The ${IT} takes damage|A creature ends its turn within (\\d+) feet of the ${IT}) while underwater\\. Response: The ${IT} releases ink that fills a (\\d+)-foot Cube centered on itself, and the ${IT} moves up to its Swim Speed\\. The Cube is Heavily Obscured for 1 minute or until a strong current or similar effect disperses the ink\\.$`,
    ),
    reads: (m) => ({ is: "inks", cube: Number(m[2]), ...(m[1] ? { near: Number(m[1]) } : {}) }),
  },
];

/** Reads one of them, or nothing when the app does not play it. */
export function readRetort(act: ActWords): Retort | undefined {
  if (!act.reaction) return undefined;
  const text = words(act.text);
  for (const { says, reads } of READS) {
    const m = says.exec(text);
    if (m) return { ...limitOf(act.name), does: reads(m), text };
  }
  return undefined;
}

const known = new Map<string, Retort | undefined>();
/** Those of a sheet that the app plays. Read once for each, since a fight asks often. */
export function retortsOf(sheet: { acts?: readonly ActWords[] }): Retort[] {
  return (sheet.acts ?? []).flatMap((a) => {
    if (!a.reaction) return [];
    const key = `${a.name}/${a.text}`;
    if (!known.has(key)) known.set(key, readRetort(a));
    return known.get(key) ?? [];
  });
}

// The Traits of a stat block that do something by themselves (docs/rulebook.md R239): a Zombie's Undead Fortitude, a
// Troll's Regeneration, a Flesh Golem's Lightning Absorption, a Magmin's Death Burst. They are kept on the sheet beside
// its actions, by their words, and nobody presses anything for them: the app looks for them where a blow lands, where a
// turn begins and where somebody dies (src/server/rulebook/traits.ts). Those that change nothing but a roll of their
// own, as Magic Resistance does, are features of a sheet (rulebook-features.ts).
//
// Pure: no database, no AI.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import { WINDS } from "./rulebook-mind.ts";
import { ABILITIES, SKILLS, type CreatureSize, type Sheet, type SkillId } from "./rulebook-play.ts";
import { goneAs, type Gone } from "./rulebook-remains.ts";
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
  /** Whoever wears its amulet and is no farther off than this takes half of any damage, and it takes the other half. */
  | { is: "bound"; feet: number }
  /** They can take one Reaction in every turn of a fight, and not one between two of their own. */
  | { is: "reactive" }
  /** Attack rolls against them have Disadvantage, while they can act. */
  | { is: "blurs" }
  /** A spell with a ranged attack roll, or Magic Missile, never gets to them: on a 6 on 1d6 it goes for its caster (docs/rulebook.md R288). */
  | { is: "reflects" }
  /** Nothing gives them another shape. */
  | { is: "fixed" }
  /** Damage of this kind gives them Disadvantage on attack rolls and ability checks until the end of their next turn. */
  | { is: "shuns"; kind: string }
  /**
   * Whoever starts their turn no farther off than this goes through what `act` says, in words an action is read from.
   * `foes`: only enemies. `kinds`: only these. `sees`: only whoever sees them. `idle`: not while they are Incapacitated.
   * `answers`: it is a Reaction of theirs, and takes it.
   */
  | { is: "reeks"; feet: number; act: string; foes?: true; kinds?: string[]; sees?: true; idle?: true; answers?: true }
  /**
   * As each turn of theirs ends, everybody this near takes the damage, or goes through what `act` says. `foes`: only whom
   * they choose, which is their enemies. `burns`: and is on fire. `wet`: only while they are under water.
   */
  | { is: "glows"; feet: number; part?: DamagePart; act?: string; foes?: true; idle?: true; burns?: true; wet?: true }
  /** As each turn of theirs begins, whoever holds them or is held by them takes the damage. */
  | { is: "pricks"; part: DamagePart }
  /** Whoever starts their turn this near and fails the saving throw throws a d8 for what they do with it, while they themselves can act. */
  | { is: "babbles"; ability: Ability; dc: number; feet: number }
  /** Damage of this kind takes so many feet of their Speed until the end of their next turn. */
  | { is: "chills"; kind: string; feet: number }
  /** The ground this near them is Difficult Terrain. */
  | { is: "mires"; feet: number }
  /** They give nobody an opening as they leave. */
  | { is: "agile" }
  /** They go through other creatures and through objects as through Difficult Terrain. A turn of theirs that ends inside an object deals them this. */
  | { is: "passes"; part: DamagePart }
  /** No web slows them or holds them. */
  | { is: "webs" }
  /**
   * They can stop in another creature's space: an enemy's alone with `foes`. `swarm`: they are many, anybody can stop
   * among them as well, and nothing gives them Hit Points back. `sears`: what it does to whoever's space they enter,
   * the first time on a turn.
   */
  | { is: "shares"; foes?: true; swarm?: true; sears?: DamagePart }
  /** Whoever they hold comes along at no cost. */
  | { is: "hauls" }
  /** Every so many feet they move in water deal them this. */
  | { is: "douses"; part: DamagePart; feet: number }
  /** They give light: Bright Light so many feet round them, and Dim Light for so many more (rulebook-lit.ts). */
  | { is: "shines"; bright: number; dim: number }
  /**
   * In the sun, or in any Bright Light, they have Disadvantage on attack rolls, and on ability checks and saving throws
   * where it says so. `takes`: so much damage as a turn of theirs begins in it.
   */
  | { is: "wilts"; in: "sun" | "bright"; checks?: true; saves?: true; takes?: { amount: number; kind: string }; /** And where their turn ends in water that runs. */ water?: { amount: number; kind: string } }
  /** A turn, anybody's, that ends with them Bloodied and that dealt them so much damage of this kind takes a limb off them, which fights on as one of these (src/server/rulebook/limbs.ts). */
  | { is: "sheds"; least: number; kind: string; into: string }
  /** So many heads: `least` damage in one turn and one of them dies, and as its own turn ends it grows `grows` for each that did and regains `amount` Hit Points, unless damage of one of these kinds got to it. */
  | { is: "heads"; count: number; least: number; grows: number; amount: number; stops: string[] }
  /** A Reaction more for each head beyond one, for Opportunity Attacks alone. */
  | { is: "snaps" }
  /** As a turn of theirs begins with them Bloodied they roll a d6, and on a 6 go for whoever is nearest from then on (src/server/rulebook/raves.ts). */
  | { is: "raves" }
  /** A saving throw they fail they can succeed on instead, so many times a day (src/server/rulebook/legends.ts). */
  | { is: "defies" }
  /** Whatever touches them sticks to them: whoever is this large at the most is in a grip that is hard to get out of. */
  | { is: "sticks"; size: CreatureSize; dc: number }
  /** One skill somebody chose for them: they are proficient in it, and every check made with it has Advantage (`trainedIn`). */
  | { is: "trained" }
  /** Dead away from home they leave no body (rulebook-remains.ts). */
  | { is: "parts"; gone: Gone; home: string };

export interface Trait {
  /** Its name, without how often it can be used. */
  name: string;
  /** How often a day. */
  limit?: ActLimit;
  does: Does;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";
const HOW_MANY: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const partOf = (count: string, sides: string, kind: string): DamagePart => ({ count: Number(count), sides: Number(sides), plus: 0, kind: kind as DamagePart["kind"] });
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
  { says: new RegExp(`^If the ${IT} is targeted by a Magic Missile spell or a spell that requires a ranged attack roll, roll 1d6\\. On a 1[\u2013-]5, the ${IT} is unaffected\\. On a 6, the ${IT} is unaffected and reflects the spell, turning the caster into the target\\.$`), reads: () => ({ is: "reflects" }) },
  { says: new RegExp(`^The ${IT} can't shape-shift\\.$`), reads: () => ({ is: "fixed" }) },
  { says: new RegExp(`^Attack rolls against the ${IT} are made with Disadvantage unless the ${IT} has the Incapacitated condition\\.$`), reads: () => ({ is: "blurs" }) },
  { says: new RegExp(`^If the ${IT} takes (\\w+) damage, it has Disadvantage on attack rolls and ability checks until the end of its next turn\\.$`), reads: (m) => ({ is: "shuns", kind: m[1]! }) },
  {
    says: new RegExp(`^(The ${IT} emanates an aura in a (\\d+)-foot Emanation while it doesn't have the Incapacitated condition\\. )?(\\w+) Saving Throw: DC (\\d+), any (creature|enemy|(\\w+) or (\\w+)) that starts its turn (?:in the aura|in a (\\d+)-foot Emanation originating from the ${IT}|within (\\d+) feet of the ${IT} and can see the ${IT}'s true form)\\. (Failure: .+)$`),
    reads: (m) => {
      const feet = Number(m[2] ?? m[8] ?? m[9]);
      return {
        is: "reeks",
        feet,
        act: `${m[3]} Saving Throw: DC ${m[4]}, one creature within ${feet} feet. ${m[10]}`,
        ...(m[5] === "enemy" ? { foes: true as const } : {}),
        ...(m[6] ? { kinds: [m[6], m[7]!] } : {}),
        ...(m[9] ? { sees: true as const } : {}),
        ...(m[1] ? { idle: true as const } : {}),
      };
    },
  },
  {
    says: new RegExp(`^At the end of each of the ${IT}'s turns, each creature( of the ${IT}'s choice)? in a (\\d+)-foot Emanation originating from the ${IT} takes \\d+ \\((\\d+)d(\\d+)\\) (\\w+) damage( unless the ${IT} has the Incapacitated condition)?\\.( Creatures and flammable objects in the Emanation start burning\\.)?$`),
    reads: (m) => ({
      is: "glows",
      feet: Number(m[2]),
      part: partOf(m[3]!, m[4]!, m[5]!),
      ...(m[1] ? { foes: true as const } : {}),
      ...(m[6] ? { idle: true as const } : {}),
      ...(m[7] ? { burns: true as const } : {}),
    }),
  },
  {
    says: new RegExp(`^While underwater, the ${IT} is surrounded by mucus\\. (\\w+ Saving Throw: DC \\d+), (each creature in a (\\d+)-foot Emanation originating from the ${IT}) at the end of the ${IT}'s turn\\. (Failure: The target is cursed\\. .+)$`),
    reads: (m) => ({ is: "glows", feet: Number(m[3]), act: `${m[1]}, ${m[2]}. ${m[4]}`, wet: true }),
  },
  {
    says: new RegExp(`^At the start of each of its turns, the ${IT} deals \\d+ \\((\\d+)d(\\d+)\\) (\\w+) damage to any creature it is grappling or any creature grappling it\\.$`),
    reads: (m) => ({ is: "pricks", part: partOf(m[1]!, m[2]!, m[3]!) }),
  },
  {
    says: new RegExp(
      `^The ${IT} babbles incoherently while it doesn't have the Incapacitated condition\\. (\\w+) Saving Throw: DC (\\d+), any creature that starts its turn within (\\d+) feet of the ${IT} while it is babbling\\. Failure: The target rolls 1d8 to determine what it does during the current turn: 1.4\\. The target does nothing\\. 5.6\\. The target takes no action or Bonus Action and uses all its movement to move in a random direction\\. 7.8\\. The target makes a melee attack against a randomly determined creature within its reach or does nothing if it can't make such an attack\\.$`,
    ),
    reads: (m) => ({ is: "babbles", ability: abilityOf(m[1]!), dc: Number(m[2]), feet: Number(m[3]) }),
  },
  { says: new RegExp(`^If the ${IT} takes (\\w+) damage, its Speed decreases by (\\d+) feet until the end of its next turn\\.$`), reads: (m) => ({ is: "chills", kind: m[1]!, feet: Number(m[2]) }) },
  { says: new RegExp(`^The ground in a (\\d+)-foot Emanation originating from the ${IT} is Difficult Terrain\\.$`), reads: (m) => ({ is: "mires", feet: Number(m[1]) }) },
  { says: new RegExp(`^The ${IT} doesn't provoke an Opportunity Attack when it moves out of an enemy's reach\\.$`), reads: () => ({ is: "agile" }) },
  {
    says: new RegExp(`^The ${IT} can move through other creatures and objects as if they were Difficult Terrain\\. It takes \\d+ \\((\\d+)d(\\d+)\\) (\\w+) damage if it ends its turn inside an object\\.$`),
    reads: (m) => ({ is: "passes", part: partOf(m[1]!, m[2]!, m[3]!) }),
  },
  { says: new RegExp(`^The ${IT} ignores movement restrictions caused by webs, and (?:it|the ${IT}) knows the location of any other creature in contact with the same web\\.$`), reads: () => ({ is: "webs" }) },
  {
    says: new RegExp(`^The ${IT} can occupy another creature's space and vice versa, and the ${IT} can move through any opening large enough for a Tiny \\w+\\. The ${IT} can't regain Hit Points or gain Temporary Hit Points\\.$`),
    reads: () => ({ is: "shares", swarm: true }),
  },
  {
    says: new RegExp(`^The ${IT} can enter (a creature|an enemy)'s space and stop there\\. It can move through a space as narrow as 1 inch without expending extra movement to do so\\.$`),
    reads: (m) => ({ is: "shares", ...(m[1] === "an enemy" ? { foes: true as const } : {}) }),
  },
  {
    says: new RegExp(
      `^The ${IT} can move through a space as narrow as 1 inch without expending extra movement to do so, and it can enter a creature's space and stop there\\. The first time it enters a creature's space on a turn, that creature takes \\d+ \\((\\d+)d(\\d+)\\) (\\w+) damage\\.$`,
    ),
    reads: (m) => ({ is: "shares", sears: partOf(m[1]!, m[2]!, m[3]!) }),
  },
  { says: new RegExp(`^The ${IT} needn't spend extra movement to move a creature it is grappling\\.$`), reads: () => ({ is: "hauls" }) },
  {
    says: new RegExp(`^The ${IT} takes \\d+ \\((\\d+)d(\\d+)\\) (\\w+) damage for every (\\d+) feet the ${IT} moves in water or for every gallon of water splashed on it\\.$`),
    reads: (m) => ({ is: "douses", part: partOf(m[1]!, m[2]!, m[3]!), feet: Number(m[4]) }),
  },
  { says: new RegExp(`^The ${IT} sheds Bright Light in a (\\d+)-foot radius and Dim Light for an additional (\\d+) feet\\.$`), reads: (m) => ({ is: "shines", bright: Number(m[1]), dim: Number(m[2]) }) },
  { says: new RegExp(`^While in sunlight, the ${IT} has Disadvantage on ability checks and attack rolls\\.$`), reads: () => ({ is: "wilts", in: "sun", checks: true }) },
  { says: new RegExp(`^While in sunlight, the ${IT} has Disadvantage on D20 Tests\\.$`), reads: () => ({ is: "wilts", in: "sun", checks: true, saves: true }) },
  { says: new RegExp(`^While in Bright Light, the ${IT} has Disadvantage on attack rolls\\.$`), reads: () => ({ is: "wilts", in: "bright" }) },
  {
    says: new RegExp(
      `^If the ${IT} ends any turn Bloodied and took (\\d+)\\+ (\\w+) damage during that turn, one of the ${IT}'s limbs is severed, falls into the ${IT}'s space, and becomes a ([\\w ]+)\\. The limb acts immediately after the ${IT}'s turn\\. The ${IT} has 1 Exhaustion level for each missing limb, and it grows replacement limbs the next time it regains Hit Points\\.$`,
    ),
    reads: (m) => ({ is: "sheds", least: Number(m[1]), kind: m[2]!, into: m[3]! }),
  },
  {
    says: new RegExp(
      `^The ${IT} has (\\w+) heads\\. Whenever the ${IT} takes (\\d+) damage or more on a single turn, one of its heads dies\\. The ${IT} dies if all its heads are dead\\. At the end of each of its turns when it has at least one living head, the ${IT} grows (\\w+) heads for each of its heads that died since its last turn, unless it has taken (\\w+) damage since its last turn\\. The ${IT} regains (\\d+) Hit Points when it grows new heads\\.$`,
    ),
    reads: (m) => ({ is: "heads", count: HOW_MANY[m[1]!] ?? 1, least: Number(m[2]), grows: HOW_MANY[m[3]!] ?? 1, amount: Number(m[5]), stops: [m[4]!] }),
  },
  { says: new RegExp(`^For each head the ${IT} has beyond one, it gets an extra Reaction that can be used only for Opportunity Attacks\\.$`), reads: () => ({ is: "snaps" }) },
  // That its maker can talk a Flesh Golem round is left to the story: the app keeps nothing of who made it.
  {
    says: new RegExp(
      `^Whenever the ${IT} starts its turn Bloodied, roll 1d6\\. On a 6, the ${IT} goes berserk\\. On each of its turns while berserk, the ${IT} attacks the nearest creature it can see\\. If no creature is near enough to move to and attack, the ${IT} attacks an object\\. Once the ${IT} goes berserk, it (?:continues to be berserk|remains so) until it is destroyed or it is no longer Bloodied\\.`,
    ),
    reads: () => ({ is: "raves" }),
  },
  // That it can be called from afar is left to the story.
  {
    says: new RegExp(`^The ${IT} is magically bound to an amulet\\..* If the ${IT} is within (\\d+) feet of the amulet's wearer, half of any damage the wearer takes \\(round up\\) is transferred to the ${IT}\\.$`),
    reads: (m) => ({ is: "bound", feet: Number(m[1]) }),
  },
  { says: new RegExp(`^The ${IT} can take one Reaction on every turn of combat\\.$`), reads: () => ({ is: "reactive" }) },
  { says: new RegExp(`^If the ${IT} fails a saving throw, it can choose to succeed instead\\.$`), reads: () => ({ is: "defies" }) },
  {
    says: new RegExp(`^The ${IT} adheres to anything that touches it\\. A (\\w+) or smaller creature adhered to the ${IT} has the Grappled condition \\(escape DC (\\d+)\\)\\. Ability checks made to escape this grapple have Disadvantage\\.$`),
    reads: (m) => ({ is: "sticks", size: m[1]!.toLowerCase() as CreatureSize, dc: Number(m[2]) }),
  },
  // A Commoner's Training.
  { says: new RegExp(`^The ${IT} has proficiency in one skill of the GM's choice and has Advantage whenever it makes an ability check using that skill\\.$`), reads: () => ({ is: "trained" }) },
  // That it lives on with a new body, at home, is the story's to tell.
  {
    says: new RegExp(`^If the ${IT} dies outside (.+?), its body (disappears[^,]*|dissolves into \\w+|turns to \\w+), and it gains a new body (?:instantly|in 1d4 days), reviving with all its Hit Points somewhere (?:in|on) .+\\.$`),
    reads: (m) => ({ is: "parts", gone: goneAs(m[2]!), home: m[1]! }),
  },
  // Two of several weaknesses under one name. Of a stake and a threshold the app keeps nothing.
  {
    says: new RegExp(`Sunlight\\. The ${IT} takes (\\d+) (\\w+) damage if it starts its turn in sunlight\\. While in sunlight, it has Disadvantage on attack rolls and ability checks\\.`),
    reads: (m) => {
      const runs = /Running Water\. The [\w ]+? takes (\d+) (\w+) damage if it ends its turn in running water\./.exec(m.input);
      return { is: "wilts", in: "sun", checks: true, takes: { amount: Number(m[1]), kind: m[2]! }, ...(runs ? { water: { amount: Number(runs[1]), kind: runs[2]! } } : {}) };
    },
  },
];

/** Reads one of them, or nothing when the app does not play it. */
export function readTrait(act: ActWords): Trait | undefined {
  if (!act.trait) return undefined;
  const text = words(act.text);
  for (const { says, reads } of READS) {
    const m = says.exec(text);
    if (m) return { name: words(act.name).replace(/\s*\([^)]*\)$/, ""), ...(limitOf(act.name).limit ? { limit: limitOf(act.name).limit } : {}), does: reads(m), text };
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

/**
 * The one skill a Commoner was trained in: the book leaves it to whoever runs the game, and on the sheet it is the one
 * that is ticked. Of several the first as the book lists them is taken, since the trait is for one.
 */
export const trainedIn = (sheet: Pick<Sheet, "acts" | "skills">): SkillId | undefined => (traitOf(sheet, "trained") ? SKILLS.find((s) => sheet.skills.includes(s.id))?.id : undefined);
export const TRAIN_ASKS = "Training: tick the one skill you choose for them under Skills. They have Advantage on every check with it.";
export const trainedWhy = (name: string): string => `${name}: the skill they were trained in. Advantage.`;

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

export const nearSays = (who: string, whom: string): string => `${who} starts their turn near ${whom}.`;
export const staresSays = (who: string, whom: string): string => `${whom} looks ${who} in the eye as their turn begins.`;
/** On this on the d6, what a shell turns away goes back to whoever cast it. */
export const REFLECTS_AT = 6;
export const reflectsWhy = (name: string, rolled: number, who: string, caster: string): string =>
  `${name}: a ${rolled} on 1d6, and ${rolled >= REFLECTS_AT ? `the spell flies back from ${who} at ${caster}` : `the spell glances off ${who}`}.`;
/** Why a roll at it is no hit, whatever the die says. */
export const shellWhy = (name: string): string => `${name}: no such spell touches it.`;
export const SPELL_PROOF_MISS = "Greater Magic Resistance: the attack roll of a spell misses it.";
/** The spells that give somebody another shape against a saving throw. */
export const SHAPING: ReadonlySet<string> = new Set(["Polymorph", "True Polymorph"]);
export const fixedWhy = (name: string): string => `${name}: nothing gives it another shape, and it succeeds without a roll.`;
export const glowSays = (who: string, foes: boolean): string => `${who}'s turn ends, and it reaches ${foes ? "every enemy" : "everybody"} near them.`;
/** What a d8 comes to for whoever listened to the babbling, in the words a Command is told in (rulebook-command.ts). */
export const babble = (d: number): "Halt" | "Wander" | "Lash" => (d <= 4 ? "Halt" : d <= 6 ? "Wander" : "Lash");
export function babbleSays(who: string, d: number, wind: number): string {
  const head = `${who} throws a ${d} on 1d8.`;
  if (d <= 4) return `${head} They do nothing this turn.`;
  if (d <= 6) return `${head} They take no action, and use all their movement to wander ${WINDS[wind - 1] ?? "off"}.`;
  return `${head} They strike at somebody within their reach, whoever it is.`;
}
export const babbleKept = (who: string): string => `${who} keeps their head.`;

/** Under a roll somebody makes in light they cannot bear. */
export const wiltsWhy = (name: string, light: "sun" | "bright"): string => `${name}: they are in ${light === "sun" ? "the sun" : "bright light"}. Disadvantage.`;
export const sticksSays = (who: string, to: string): string => `${who} sticks fast to ${to}.`;
export const sunWhy = (name: string): string => `${name}: their turn begins in the sun.`;
export const runsWhy = (name: string): string => `${name}: their turn ends in running water.`;

/** What keeps a swarm from being healed, as the line that says so has it. */
export const SWARM = "being a swarm";
export const swarmKeeps = (who: string): string => `${who} gains no Temporary Hit Points: a swarm never does.`;
export const walksWebs = (who: string, act: string): string => `${act} does nothing to ${who}: a web holds nobody who walks on webs.`;
/** What entering somebody's space did to them, or ending a turn inside something solid to whoever did. */
export const searsWhy = (name: string, part: DamagePart, dice: readonly number[], into: string): string =>
  `${name}: ${into} comes into their space, ${part.count}d${part.sides} ${part.kind} damage, ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}.`;
export const dousedWhy = (name: string, part: DamagePart, dice: readonly number[]): string =>
  `${name}: ${part.count}d${part.sides} ${part.kind} damage for 5 feet of water, ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}.`;
export const stuckWhy = (name: string, part: DamagePart, dice: readonly number[]): string =>
  `${name}: their turn ends inside something solid, ${part.count}d${part.sides} ${part.kind} damage, ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}.`;
/** What the screen says beside a square that something solid fills. */
export const solidSays = "It is inside something solid: a turn that ends there hurts them.";

export const burstSays = (who: string): string => `${who} bursts apart as they die.`;

// What a Troll's Loathsome Limbs and a golem's Berserk say (docs/rulebook.md R250).
export const shedSays = (who: string, limb: string): string => `One of ${who}'s limbs is cut off, and goes on by itself: ${limb}.`;
export const regrownSays = (who: string, limbs: number): string => `${limbs > 1 ? `${limbs} limbs grow` : "A limb grows"} on ${who} again.`;
export const ravesSays = (who: string, d: number): string => (d >= 6 ? `${who} is Bloodied and throws a ${d} on 1d6: berserk. From now on they go for whoever is nearest.` : `${who} is Bloodied and throws a ${d} on 1d6. They keep to what they were told.`);
/** Why somebody berserk cannot strike at whom they were sent at. */
export const ravesWhy = (who: string, nearest: string): string => `${who} is berserk, and attacks the nearest creature they can see: ${nearest}.`;
export const ravesAlone = (who: string): string => `${who} is berserk with nobody near enough to get at, and beats at whatever stands there.`;

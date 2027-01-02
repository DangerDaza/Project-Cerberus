// Playing by the rule book: the features of a class, a species or a stat
// block that are always on and change a roll.
//
// Only features that need no choice in the moment are here: nothing that is
// spent, and nothing that needs to know where people stand but Pack Tactics,
// which is there only in a fight, where the app does know. A feature that
// depends on what a roll is against (a Halfling's Brave) reads the conditions
// the roll was said to avoid or end. Each is one sentence of the book,
// named beside it, and a test holds the list against those sentences and
// against each class's own table of features.
//
// A sheet lists the ones its person has, by id. This file holds no rule of
// its own: the check, the attack, Initiative and a casting each read the
// list where the feature's sentence touches them.

export interface Feature {
  id: string;
  name: string;
  /** Where it comes from, in a few words. */
  from: string;
  /** The class and level that give it, when a class does. */
  cls?: { id: string; level: number };
  /** The species that gives it. */
  species?: string;
  /** Where the book says it. Empty for a stat block's trait, which is printed in each stat block that has it. */
  section: string;
  /** What it does to a roll, in a line, for the sheet. */
  does: string;
  /** It touches only what a world played the Full way has: Initiative, an attack's Critical Hit, a spell's saving throw. */
  full?: boolean;
}

export const FEATURES = [
  {
    id: "jack-of-all-trades",
    name: "Jack of All Trades",
    from: "Bard, level 2",
    cls: { id: "bard", level: 2 },
    section: "classes/bard/bard-class-features/level-2-jack-of-all-trades",
    does: "Half the Proficiency Bonus, rounded down, on an ability check with a skill they are not proficient in.",
  },
  {
    id: "reliable-talent",
    name: "Reliable Talent",
    from: "Rogue, level 7",
    cls: { id: "rogue", level: 7 },
    section: "classes/rogue/rogue-class-features/level-7-reliable-talent",
    does: "On an ability check with a skill or tool they are proficient in, a 9 or lower on the d20 counts as 10.",
  },
  {
    id: "danger-sense",
    name: "Danger Sense",
    from: "Barbarian, level 2",
    cls: { id: "barbarian", level: 2 },
    section: "classes/barbarian/barbarian-class-features/level-2-danger-sense",
    does: "Advantage on Dexterity saving throws, unless Incapacitated.",
  },
  {
    id: "primal-knowledge",
    name: "Primal Knowledge",
    from: "Barbarian, level 3",
    cls: { id: "barbarian", level: 3 },
    section: "classes/barbarian/barbarian-class-features/level-3-primal-knowledge",
    does: "While their Rage is on, an Acrobatics, Intimidation, Perception, Stealth or Survival check is made with Strength when that gives the better chance.",
    full: true,
  },
  {
    id: "feral-instinct",
    name: "Feral Instinct",
    from: "Barbarian, level 7",
    cls: { id: "barbarian", level: 7 },
    section: "classes/barbarian/barbarian-class-features/level-7-feral-instinct",
    does: "Advantage on Initiative rolls.",
    full: true,
  },
  {
    id: "indomitable-might",
    name: "Indomitable Might",
    from: "Barbarian, level 18",
    cls: { id: "barbarian", level: 18 },
    section: "classes/barbarian/barbarian-class-features/level-18-indomitable-might",
    does: "A Strength check or Strength saving throw that totals less than their Strength score counts as the score.",
  },
  {
    id: "aura-of-protection",
    name: "Aura of Protection",
    from: "Paladin, level 6",
    cls: { id: "paladin", level: 6 },
    section: "classes/paladin/paladin-class-features/level-6-aura-of-protection",
    does: "Their Charisma modifier, at least +1, on their own saving throws, unless Incapacitated.",
  },
  {
    id: "evasion",
    name: "Evasion",
    from: "Monk or Rogue, level 7",
    section: "classes/rogue/rogue-class-features/level-7-evasion",
    does: "Where a spell's Dexterity saving throw halves its damage: none on a success and half on a failure, unless Incapacitated.",
    full: true,
  },
  {
    id: "remarkable-athlete",
    name: "Remarkable Athlete",
    from: "Fighter (Champion), level 3",
    section: "classes/fighter/fighter-subclass-champion/level-3-remarkable-athlete",
    does: "Advantage on Initiative rolls and on Strength (Athletics) checks. After a Critical Hit on their turn, half their Speed to move at once with no Opportunity Attack.",
  },
  {
    id: "improved-critical",
    name: "Improved Critical",
    from: "Fighter (Champion), level 3",
    section: "classes/fighter/fighter-subclass-champion/level-3-improved-critical",
    does: "An attack with a weapon or an Unarmed Strike that hits on a 19 or 20 is a Critical Hit.",
    full: true,
  },
  {
    id: "superior-critical",
    name: "Superior Critical",
    from: "Fighter (Champion), level 15",
    section: "classes/fighter/fighter-subclass-champion/level-15-superior-critical",
    does: "An attack with a weapon or an Unarmed Strike that hits on an 18, 19 or 20 is a Critical Hit.",
    full: true,
  },
  {
    id: "defy-death",
    name: "Defy Death",
    from: "Fighter (Champion), level 18",
    section: "classes/fighter/fighter-subclass-champion/level-18-survivor",
    does: "Death Saving Throws are rolled with Advantage, and an 18 or higher on one counts as a 20.",
    full: true,
  },
  {
    id: "elusive",
    name: "Elusive",
    from: "Rogue, level 18",
    cls: { id: "rogue", level: 18 },
    section: "classes/rogue/rogue-class-features/level-18-elusive",
    does: "No attack roll has Advantage against them, unless they are Incapacitated.",
    full: true,
  },
  {
    id: "thaumaturge",
    name: "Thaumaturge",
    from: "Cleric (Divine Order), level 1",
    section: "classes/cleric/cleric-class-features/level-1-divine-order",
    does: "Their Wisdom modifier, at least 1, on Intelligence (Arcana or Religion) checks.",
  },
  {
    id: "magician",
    name: "Magician",
    from: "Druid (Primal Order), level 1",
    section: "classes/druid/druid-class-features/level-1-primal-order",
    does: "Their Wisdom modifier, at least 1, on Intelligence (Arcana or Nature) checks.",
  },
  {
    id: "gnomish-cunning",
    name: "Gnomish Cunning",
    from: "Gnome",
    species: "gnome",
    section: "character-origins/character-species/species-descriptions/gnome",
    does: "Advantage on Intelligence, Wisdom and Charisma saving throws.",
  },
  {
    id: "luck",
    name: "Luck",
    from: "Halfling",
    species: "halfling",
    section: "character-origins/character-species/species-descriptions/halfling",
    does: "A 1 on the d20 of a check, a saving throw or an attack roll is rolled again, and the new roll stands.",
  },
  {
    id: "brave",
    name: "Brave",
    from: "Halfling",
    species: "halfling",
    section: "character-origins/character-species/species-descriptions/halfling",
    does: "Advantage on saving throws to avoid or end the Frightened condition.",
  },
  {
    id: "fey-ancestry",
    name: "Fey Ancestry",
    from: "Elf",
    species: "elf",
    section: "character-origins/character-species/species-descriptions/elf",
    does: "Advantage on saving throws to avoid or end the Charmed condition.",
  },
  {
    id: "dwarven-resilience",
    name: "Dwarven Resilience",
    from: "Dwarf",
    species: "dwarf",
    section: "character-origins/character-species/species-descriptions/dwarf",
    does: "Advantage on saving throws to avoid or end the Poisoned condition. The Resistance to Poison damage is with their Hit Points.",
  },
  {
    id: "powerful-build",
    name: "Powerful Build",
    from: "Goliath",
    species: "goliath",
    section: "character-origins/character-species/species-descriptions/goliath",
    does: "Advantage on an ability check to end the Grappled condition.",
  },
  {
    id: "magic-resistance",
    name: "Magic Resistance",
    from: "A stat block's trait",
    section: "",
    does: "Advantage on a saving throw against a spell.",
    full: true,
  },
  {
    id: "greater-magic-resistance",
    name: "Greater Magic Resistance",
    from: "A Rakshasa's trait",
    section: "",
    does: "A saving throw against a spell succeeds without a roll, and the attack roll of a spell misses.",
    full: true,
  },
  {
    id: "pack-tactics",
    name: "Pack Tactics",
    from: "A stat block's trait",
    section: "",
    does: "In a fight, Advantage on an attack roll against somebody who has an ally of theirs who can act within 5 feet.",
    full: true,
  },
  {
    id: "breathes-water",
    name: "Breathes water",
    from: "A stat block's trait",
    section: "",
    does: "Water keeps no air from them: a Water Elemental that has them does not suffocate them, and in a fight under water their breath never runs out.",
    full: true,
  },
  {
    id: "water-only",
    name: "Breathes only water",
    from: "A stat block's trait",
    section: "",
    does: "In a fight on a map it holds its breath out of the water, and suffocates when that has run out.",
    full: true,
  },
  {
    id: "long-breath",
    name: "Holds its breath",
    from: "A stat block's trait",
    section: "",
    does: "It holds its breath for so long that no fight outlasts it.",
    full: true,
  },
  {
    id: "flyby",
    name: "Flyby",
    from: "A stat block's trait",
    section: "",
    does: "It gives nobody an Opportunity Attack when it flies out of their reach.",
    full: true,
  },
  {
    id: "corrosive",
    name: "Corrosive Form",
    from: "A stat block's trait",
    section: "",
    does: "A nonmagical weapon that deals it damage is eaten away, 1 off its attack rolls each time and gone at 5. Ammunition that hit it is not found again.",
    full: true,
  },
  {
    id: "stinging",
    name: "Acid skin",
    from: "A stat block's trait",
    section: "",
    does: "Whoever hits it with a melee attack roll takes 1d8 Acid damage.",
    full: true,
  },
  {
    id: "quick-dash",
    name: "Dash as a Bonus Action",
    from: "A stat block's Bonus Action",
    section: "",
    does: "In a fight, they can take the Dash action for their Bonus Action.",
    full: true,
  },
  {
    id: "quick-slip",
    name: "Disengage as a Bonus Action",
    from: "A stat block's Bonus Action",
    section: "",
    does: "In a fight, they can take the Disengage action for their Bonus Action.",
    full: true,
  },
  {
    id: "quick-hide",
    name: "Hide as a Bonus Action",
    from: "A stat block's Bonus Action",
    section: "",
    does: "In a fight, they can take the Hide action for their Bonus Action.",
    full: true,
  },
  {
    id: "gloom-hide",
    name: "Hide as a Bonus Action, out of bright light",
    from: "A Shadow's Shadow Stealth",
    section: "",
    does: "In a fight, they can take the Hide action for their Bonus Action while they are in dim light or darkness.",
    full: true,
  },
  {
    id: "true-senses",
    name: "Blindsight or Truesight",
    from: "A stat block's Senses",
    section: "spells/spell-descriptions/mirror-image",
    does: "Mirror Image's duplicates do nothing against their attack rolls, and they see in magical Darkness.",
    full: true,
  },
  {
    id: "blindsight",
    name: "Blindsight (30 feet or more)",
    from: "A stat block's Senses",
    section: "rules-glossary/rules-definitions/blindsight",
    does: "They see whoever stands in fog, a cloud or magical Darkness, and see out of one themselves.",
    full: true,
  },
  {
    id: "blindsight-close",
    name: "Blindsight (10 feet)",
    from: "A stat block's Senses",
    section: "rules-glossary/rules-definitions/blindsight",
    does: "The same for whoever stands beside them or trades a blow by hand with them, and nobody farther off.",
    full: true,
  },
] as const satisfies readonly Feature[];

export type FeatureId = (typeof FEATURES)[number]["id"];

export const FEATURES_MOST = FEATURES.length;

const BY_ID: ReadonlyMap<string, Feature> = new Map(FEATURES.map((f) => [f.id, f]));

export function featureOf(id: string): Feature | undefined {
  return BY_ID.get(id);
}

/** Whether a sheet's list names a feature. */
export function hasFeature(features: readonly string[] | undefined, id: FeatureId): boolean {
  return features?.includes(id) ?? false;
}

/** A list of features from outside put in shape, in the book's order and each once, or what is wrong with it. */
export function readFeatures(raw: unknown): { features: FeatureId[] } | { problem: string } {
  if (raw === undefined || raw === null) return { features: [] };
  if (!Array.isArray(raw)) return { problem: "A sheet's features should be a list." };
  for (const one of raw) {
    if (typeof one !== "string" || !BY_ID.has(one)) return { problem: `"${String(one)}" is not a feature the app knows.` };
  }
  return { features: FEATURES.filter((f) => raw.includes(f.id)).map((f) => f.id) };
}

/** The features a class at a level and a species give for certain. A subclass's are left to the player. */
export function featuresFor(classId: string, level: number, speciesId: string | null | undefined): FeatureId[] {
  const out: FeatureId[] = [];
  for (const f of FEATURES as readonly Feature[]) {
    const fromClass = f.cls && f.cls.id === classId && level >= f.cls.level;
    const evasion = f.id === "evasion" && (classId === "monk" || classId === "rogue") && level >= 7;
    const fromSpecies = f.species && f.species === speciesId;
    if (fromClass || evasion || fromSpecies) out.push(f.id as FeatureId);
  }
  return out;
}

/** The feet from which a stat block's Blindsight is taken to reach across a fight, with no map to measure on. */
export const BLINDSIGHT_FAR = 30;

/**
 * The features a stat block's own traits name: Magic Resistance, Evasion, Pack Tactics and Corrosive Form are the four
 * here, and what it takes as a Bonus Action in place of its action (docs/rulebook.md R227). `senses` is
 * the stat block's Senses line ("Blindsight 60 ft.; Passive Perception 6"): Blindsight or Truesight there is a
 * feature too. The app keeps no distances, so how far the sense reaches is not kept.
 */
export function featuresFromStatBlock(block: { sections: readonly { title?: string; entries: readonly { name: string; text?: string }[] }[] } | null | undefined, senses = ""): FeatureId[] {
  const entries = (block?.sections ?? []).flatMap((s) => s.entries);
  const names = new Set(entries.map((e) => e.name.replace(/\s*\(.*$/, "").trim()));
  const out: FeatureId[] = [];
  if (names.has("Evasion")) out.push("evasion");
  if (names.has("Magic Resistance")) out.push("magic-resistance");
  if (names.has("Greater Magic Resistance")) out.push("greater-magic-resistance");
  if (names.has("Pack Tactics")) out.push("pack-tactics");
  // "The dragon can breathe air and water." "The shark can breathe only underwater."
  if (["Amphibious", "Limited Amphibiousness", "Water Breathing"].some((n) => names.has(n))) out.push("breathes-water");
  // "It can hold its breath for 1 hour outside water": an octopus' is part of what it breathes, and a hippopotamus' is a trait of its own.
  const breath = entries.filter((e) => e.name === "Water Breathing" || e.name === "Hold Breath").map((e) => e.text ?? "");
  if (breath.some((t) => /\bcan breathe only underwater\./.test(t))) out.push("water-only");
  if (breath.some((t) => /\bcan hold its breath for (?:\d+ minutes|\d+ hours?)\b/.test(t))) out.push("long-breath");
  // "The owl doesn't provoke an Opportunity Attack when it flies out of an enemy's reach."
  if (names.has("Flyby")) out.push("flyby");
  // monsters-a-z/black-pudding and gray-ooze. Only the pudding's says what touching it does: "A creature that hits the
  // pudding with a melee attack roll takes 4 (1d8) Acid damage."
  if (names.has("Corrosive Form")) out.push("corrosive");
  if (entries.some((e) => e.name === "Corrosive Form" && /takes \d+ \(1d8\) Acid damage/.test(e.text ?? ""))) out.push("stinging");
  // "The goblin takes the Disengage or Hide action." A Clay Golem's Hasten is both at once and has to come back, and a
  // Shadow hides only out of the light, which is the next: neither is this.
  const quick = (block?.sections ?? []).filter((s) => s.title === "Bonus Actions").flatMap((s) => s.entries).flatMap((e) => /^The [\w ]+? takes the ((?:Dash|Disengage|Hide|, | or |or )+) action\.$/.exec((e.text ?? "").trim())?.[1] ?? []).join(" ");
  if (quick.includes("Dash")) out.push("quick-dash");
  if (quick.includes("Disengage")) out.push("quick-slip");
  if (quick.includes("Hide")) out.push("quick-hide");
  // monsters-a-z/shadow: "While in Dim Light or Darkness, the shadow takes the Hide action."
  if (entries.some((e) => /^While in Dim Light or Darkness, the [\w ]+? takes the Hide action\.$/.test((e.text ?? "").trim()))) out.push("gloom-hide");
  if (/\b(?:Blindsight|Truesight)\b/.test(senses)) out.push("true-senses");
  // rules-glossary/rules-definitions/blindsight: "you can see within a specific range". The book's stat blocks have it
  // to 10, 30, 60 or 120 feet: the shortest is for whoever is within their reach (src/shared/rulebook-sight.ts).
  const blind = /\bBlindsight\s+(\d+)\s*ft/.exec(senses);
  if (blind) out.push(Number(blind[1]) >= BLINDSIGHT_FAR ? "blindsight" : "blindsight-close");
  return out;
}

/** "Jack of All Trades, Luck." for a list of sheets. */
export function featureWords(features: readonly string[] | undefined): string {
  const names = (FEATURES as readonly Feature[]).filter((f) => features?.includes(f.id)).map((f) => f.name);
  return names.length > 0 ? `Features: ${names.join(", ")}.` : "";
}

/**
 * The d20 of someone with Luck: "When you roll a 1 on the d20 of a D20 Test,
 * you can reroll the die, and you must use the new roll"
 * (character-origins/character-species/species-descriptions/halfling). A die
 * that came up 1 is thrown once more, and a line says so. Made anew for every
 * roll, because with Advantage or Disadvantage "you can reroll or replace only
 * one die, not both" (playing-the-game/d20-tests/advantage-disadvantage/
 * interactions-with-rerolls): of two that both came up 1, the second stands.
 */
export function withLuck(d20: () => number, lucky: boolean, notes: string[]): () => number {
  if (!lucky) return d20;
  let spent = false;
  return () => {
    const first = d20();
    if (first !== 1 || spent) return first;
    spent = true;
    const second = d20();
    notes.push(`Luck: a 1 on the die was rolled again, and came up ${second}.`);
    return second;
  };
}

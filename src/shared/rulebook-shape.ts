// Playing by the rule book: a Druid's Wild Shape, with the Beast's own numbers.
//
// Pure rules, with no server and no screen in them. Three things are here:
//
// - Which Beasts there are to become. The rule book's stat blocks whose
//   creature type is Beast are listed by name, with the Challenge Rating,
//   size and Speed each prints, so that the
//   steps and the Features panel can offer them without opening the book. A
//   test holds the list against the book's stat blocks, both ways.
// - Which of them a Druid knows: as many as the Beast Shapes table gives
//   their level, chosen in the steps like any other choice of the class
//   (the pick "forms" of src/shared/rulebook-picks.ts).
// - What the form changes. `shapedSheet` lays the Beast's stat block over the
//   Druid's sheet as the book says, and the server reads that sheet wherever
//   a story rolls for them while the form lasts (src/server/rulebook/shape.ts).
//
// Every sentence quoted here is from
// classes/druid/druid-class-features/level-2-wild-shape unless it says otherwise.

import { featureOf, type FeatureId } from "./rulebook-features.ts";
import { flyWords, swimWords, INITIATIVE_HIGH, vitalsOf } from "./rulebook-full.ts";
import { ABILITIES, SKILLS, abilityModifier, type BeastShape, type Sheet } from "./rulebook-play.ts";

// ---- the Beasts ----------------------------------------------------------------------------------

/** A Beast there is to become, as its stat block prints it. */
export interface Beast {
  /** Its stat block in the rule book. */
  id: string;
  name: string;
  /** Its Challenge Rating as printed: "0", "1/8", "1/4", "1/2", "1". */
  cr: string;
  /** The same as a number: 0.25 for "1/4". */
  value: number;
  size: string;
  /** Its Speed line as printed: "30 ft., Climb 30 ft.". */
  speed: string;
  /** Its Speed line names a Fly Speed. */
  fly: boolean;
}

const valueOf = (cr: string): number => (cr.includes("/") ? 1 / Number(cr.split("/")[1]) : Number(cr));

/**
 * Every stat block of the rule book's bestiary whose creature type is Beast.
 * The Beast Shapes table goes as far as Challenge Rating 1; those above it
 * are for a subclass of a world's own that allows them. A swarm is not among
 * them: the book prints a swarm as a "Swarm of Tiny Beasts", many creatures
 * in one stat block, and Wild Shape gives the form of one.
 */
export const BEASTS: readonly Beast[] = (
  [
    ["creature:ape", "Ape", "1/2", "Medium", "30 ft., Climb 30 ft."],
    ["creature:baboon", "Baboon", "0", "Small", "30 ft., Climb 30 ft."],
    ["creature:badger", "Badger", "0", "Tiny", "20 ft., Burrow 5 ft."],
    ["creature:bat", "Bat", "0", "Tiny", "5 ft., Fly 30 ft."],
    ["creature:black-bear", "Black Bear", "1/2", "Medium", "30 ft., Climb 30 ft., Swim 30 ft."],
    ["creature:blood-hawk", "Blood Hawk", "1/8", "Small", "10 ft., Fly 60 ft."],
    ["creature:boar", "Boar", "1/4", "Medium", "40 ft."],
    ["creature:brown-bear", "Brown Bear", "1", "Large", "40 ft., Climb 30 ft."],
    ["creature:camel", "Camel", "1/8", "Large", "50 ft."],
    ["creature:cat", "Cat", "0", "Tiny", "40 ft., Climb 40 ft."],
    ["creature:constrictor-snake", "Constrictor Snake", "1/4", "Large", "30 ft., Swim 30 ft."],
    ["creature:crab", "Crab", "0", "Tiny", "20 ft., Swim 20 ft."],
    ["creature:crocodile", "Crocodile", "1/2", "Large", "20 ft., Swim 30 ft."],
    ["creature:deer", "Deer", "0", "Medium", "50 ft."],
    ["creature:dire-wolf", "Dire Wolf", "1", "Large", "50 ft."],
    ["creature:draft-horse", "Draft Horse", "1/4", "Large", "40 ft."],
    ["creature:eagle", "Eagle", "0", "Small", "10 ft., Fly 60 ft."],
    ["creature:elk", "Elk", "1/4", "Large", "50 ft."],
    ["creature:frog", "Frog", "0", "Tiny", "20 ft., Swim 20 ft."],
    ["creature:giant-badger", "Giant Badger", "1/4", "Medium", "30 ft., Burrow 10 ft."],
    ["creature:giant-bat", "Giant Bat", "1/4", "Large", "10 ft., Fly 60 ft."],
    ["creature:giant-centipede", "Giant Centipede", "1/4", "Small", "30 ft., Climb 30 ft."],
    ["creature:giant-crab", "Giant Crab", "1/8", "Medium", "30 ft., Swim 30 ft."],
    ["creature:giant-fire-beetle", "Giant Fire Beetle", "0", "Small", "30 ft., Climb 30 ft."],
    ["creature:giant-frog", "Giant Frog", "1/4", "Medium", "30 ft., Swim 30 ft."],
    ["creature:giant-goat", "Giant Goat", "1/2", "Large", "40 ft., Climb 30 ft."],
    ["creature:giant-hyena", "Giant Hyena", "1", "Large", "50 ft."],
    ["creature:giant-lizard", "Giant Lizard", "1/4", "Large", "40 ft., Climb 40 ft."],
    ["creature:giant-octopus", "Giant Octopus", "1", "Large", "10 ft., Swim 60 ft."],
    ["creature:giant-rat", "Giant Rat", "1/8", "Small", "30 ft., Climb 30 ft."],
    ["creature:giant-seahorse", "Giant Seahorse", "1/2", "Large", "5 ft., Swim 40 ft."],
    ["creature:giant-spider", "Giant Spider", "1", "Large", "30 ft., Climb 30 ft."],
    ["creature:giant-toad", "Giant Toad", "1", "Large", "30 ft., Swim 30 ft."],
    ["creature:giant-venomous-snake", "Giant Venomous Snake", "1/4", "Medium", "40 ft., Swim 40 ft."],
    ["creature:giant-wasp", "Giant Wasp", "1/2", "Medium", "10 ft., Fly 50 ft."],
    ["creature:giant-weasel", "Giant Weasel", "1/8", "Medium", "40 ft., Climb 30 ft."],
    ["creature:giant-wolf-spider", "Giant Wolf Spider", "1/4", "Medium", "40 ft., Climb 40 ft."],
    ["creature:goat", "Goat", "0", "Medium", "40 ft., Climb 30 ft."],
    ["creature:hawk", "Hawk", "0", "Tiny", "10 ft., Fly 60 ft."],
    ["creature:hyena", "Hyena", "0", "Medium", "50 ft."],
    ["creature:jackal", "Jackal", "0", "Small", "40 ft."],
    ["creature:lion", "Lion", "1", "Large", "50 ft."],
    ["creature:lizard", "Lizard", "0", "Tiny", "20 ft., Climb 20 ft."],
    ["creature:mastiff", "Mastiff", "1/8", "Medium", "40 ft."],
    ["creature:mule", "Mule", "1/8", "Medium", "40 ft."],
    ["creature:octopus", "Octopus", "0", "Small", "5 ft., Swim 30 ft."],
    ["creature:owl", "Owl", "0", "Tiny", "5 ft., Fly 60 ft."],
    ["creature:panther", "Panther", "1/4", "Medium", "50 ft., Climb 40 ft."],
    ["creature:piranha", "Piranha", "0", "Tiny", "5 ft., Swim 40 ft."],
    ["creature:pony", "Pony", "1/8", "Medium", "40 ft."],
    ["creature:pteranodon", "Pteranodon", "1/4", "Medium", "10 ft., Fly 60 ft."],
    ["creature:rat", "Rat", "0", "Tiny", "20 ft., Climb 20 ft."],
    ["creature:raven", "Raven", "0", "Tiny", "10 ft., Fly 50 ft."],
    ["creature:reef-shark", "Reef Shark", "1/2", "Medium", "5 ft., Swim 30 ft."],
    ["creature:riding-horse", "Riding Horse", "1/4", "Large", "60 ft."],
    ["creature:scorpion", "Scorpion", "0", "Tiny", "10 ft."],
    ["creature:seahorse", "Seahorse", "0", "Tiny", "5 ft., Swim 20 ft."],
    ["creature:spider", "Spider", "0", "Tiny", "20 ft., Climb 20 ft."],
    ["creature:tiger", "Tiger", "1", "Large", "40 ft."],
    ["creature:venomous-snake", "Venomous Snake", "1/8", "Tiny", "30 ft., Swim 30 ft."],
    ["creature:vulture", "Vulture", "0", "Medium", "10 ft., Fly 50 ft."],
    ["creature:warhorse", "Warhorse", "1/2", "Large", "60 ft."],
    ["creature:weasel", "Weasel", "0", "Tiny", "30 ft., Climb 30 ft."],
    ["creature:wolf", "Wolf", "1/4", "Medium", "40 ft."],
    ["creature:allosaurus", "Allosaurus", "2", "Large", "60 ft."],
    ["creature:ankylosaurus", "Ankylosaurus", "3", "Huge", "30 ft."],
    ["creature:archelon", "Archelon", "4", "Huge", "20 ft., Swim 80 ft."],
    ["creature:elephant", "Elephant", "4", "Huge", "40 ft."],
    ["creature:giant-ape", "Giant Ape", "7", "Huge", "40 ft., Climb 40 ft."],
    ["creature:giant-boar", "Giant Boar", "2", "Large", "40 ft."],
    ["creature:giant-constrictor-snake", "Giant Constrictor Snake", "2", "Huge", "30 ft., Swim 30 ft."],
    ["creature:giant-crocodile", "Giant Crocodile", "5", "Huge", "30 ft., Swim 50 ft."],
    ["creature:giant-scorpion", "Giant Scorpion", "3", "Large", "40 ft."],
    ["creature:giant-shark", "Giant Shark", "5", "Huge", "5 ft., Swim 60 ft."],
    ["creature:hippopotamus", "Hippopotamus", "4", "Large", "30 ft., Swim 30 ft."],
    ["creature:hunter-shark", "Hunter Shark", "2", "Large", "5 ft., Swim 40 ft."],
    ["creature:killer-whale", "Killer Whale", "3", "Huge", "5 ft., Swim 60 ft."],
    ["creature:mammoth", "Mammoth", "6", "Huge", "50 ft."],
    ["creature:plesiosaurus", "Plesiosaurus", "2", "Large", "20 ft., Swim 40 ft."],
    ["creature:polar-bear", "Polar Bear", "2", "Large", "40 ft., Swim 40 ft."],
    ["creature:rhinoceros", "Rhinoceros", "2", "Large", "40 ft."],
    ["creature:saber-toothed-tiger", "Saber-Toothed Tiger", "2", "Large", "40 ft."],
    ["creature:triceratops", "Triceratops", "5", "Huge", "50 ft."],
    ["creature:tyrannosaurus-rex", "Tyrannosaurus Rex", "8", "Huge", "50 ft."],
  ] as const
).map(([id, name, cr, size, speed]) => ({ id, name, cr, value: valueOf(cr), size, speed, fly: /\bFly\b/.test(speed) }));

/** A Beast by its stat block's id, or by its name however it is capitalised. */
export function beastNamed(text: string): Beast | undefined {
  const t = text.trim().toLowerCase();
  return t === "" ? undefined : BEASTS.find((b) => b.id === t || b.name.toLowerCase() === t);
}

// ---- which of them a Druid knows -----------------------------------------------------------------

/**
 * The Beast Shapes table: from which Druid level, how many forms are known,
 * the highest Challenge Rating among them, and whether a form may have a Fly
 * Speed ("starting at level 8, you can adopt a form that has a Fly Speed").
 */
export const BEAST_SHAPES: readonly { from: number; forms: number; cr: string; fly: boolean }[] = [
  { from: 2, forms: 4, cr: "1/4", fly: false },
  { from: 4, forms: 6, cr: "1/2", fly: false },
  { from: 8, forms: 8, cr: "1", fly: true },
];

/** The table's row for a Druid level, or nothing below level 2. */
export function shapesAt(level: number): { forms: number; cr: string; fly: boolean } | null {
  const row = BEAST_SHAPES.filter((r) => level >= r.from).at(-1);
  return row ? { forms: row.forms, cr: row.cr, fly: row.fly } : null;
}

/**
 * The Beasts a Druid of a level can know: "Beast stat blocks that have a maximum Challenge Rating of 1/4 and that lack a
 * Fly Speed" at first. `most`: a higher Challenge Rating that a subclass of a world's own allows. What flies still waits
 * for the level the table gives it.
 */
export function formsFor(level: number, most = 0): Beast[] {
  const row = shapesAt(level);
  return row ? BEASTS.filter((b) => b.value <= Math.max(most, valueOf(row.cr)) && (row.fly || !b.fly)) : [];
}

/** "The Rat, Riding Horse, Spider, and Wolf are recommended." */
export const RECOMMENDED: readonly string[] = ["creature:rat", "creature:riding-horse", "creature:spider", "creature:wolf"];

/**
 * The forms a Druid knows: those chosen in the steps that their level allows,
 * and no more of them than the table gives. A sheet that has chosen none
 * knows the four the book recommends, so that a Druid made before there was
 * anything to choose can still take a form.
 */
export function formsKnown(level: number, chosen: readonly string[] | undefined, most = 0): Beast[] {
  const row = shapesAt(level);
  if (!row) return [];
  const may = formsFor(level, most);
  const mine = may.filter((b) => (chosen ?? []).includes(b.id));
  return mine.length > 0 ? mine.slice(0, row.forms) : may.filter((b) => RECOMMENDED.includes(b.id));
}

/**
 * "You stay in that form for a number of hours equal to half your Druid
 * level". Half of an odd level is rounded down, as the book rounds
 * (rules-glossary/rules-definitions/round-down).
 */
export const shapeHours = (level: number): number => Math.max(1, Math.floor(level / 2));

// ---- what the form changes ------------------------------------------------------------------------

/** A Beast's stat block as a form takes it: the sheet it works out to, and the saving throw and skill modifiers it prints. */
export interface BeastForm extends BeastShape {
  sheet: Sheet;
}

/**
 * A Druid's sheet as it is played in a Beast's form.
 *
 * "Your game statistics are replaced by the Beast's stat block, but you
 * retain your creature type; Hit Points; Hit Point Dice; Intelligence,
 * Wisdom, and Charisma scores; class features; languages; and feats. You
 * also retain your skill and saving throw proficiencies and use your
 * Proficiency Bonus for them, in addition to gaining the proficiencies of the
 * creature. If a skill or saving throw modifier in the Beast's stat block is
 * higher than yours, use the one in the stat block."
 *
 * So Strength, Dexterity and Constitution, Armor Class, Speed, size, the
 * attacks and what the Beast resists are the Beast's; Hit Points, Hit Point
 * Dice, the three scores of the mind, the Proficiency Bonus, their class and
 * its features and their spellcasting stay their own; skills and saving
 * throws they or the Beast are proficient in count as theirs; and the
 * modifiers the stat block prints ride along in `shape`, for the check to
 * take where they are higher (planCheck). What their species gives is no
 * class feature and no feat, so the always-on traits of a species are left
 * out. What they wore is taken as merged into the form: "Equipment that
 * merges with the form has no effect while you're in that form."
 *
 * Never save this one: it is the sheet as a story plays it, for as long as
 * the form lasts.
 */
export function shapedSheet(own: Sheet, form: BeastForm): Sheet {
  const beast = form.sheet;
  // Which conditions never take hold is the body's: the Beast's own, and none of theirs.
  const { proof: _theirOwn, fly: _noWings, swim: _noFins, ...mine } = vitalsOf(own);
  const theirs = vitalsOf(beast);
  // A feat goes with them: whatever their own sheet adds to Initiative beyond their Dexterity modifier (Alert) is still added.
  const more = Math.max(0, mine.initiative - abilityModifier(own.scores.dex));
  const features: FeatureId[] = [...new Set([...(own.features ?? []).filter((id) => !featureOf(id)?.species), ...(beast.features ?? [])])];
  return {
    scores: { str: beast.scores.str, dex: beast.scores.dex, con: beast.scores.con, int: own.scores.int, wis: own.scores.wis, cha: own.scores.cha },
    proficiency: own.proficiency,
    skills: SKILLS.map((s) => s.id).filter((id) => own.skills.includes(id) || beast.skills.includes(id)),
    expertise: own.expertise,
    saves: ABILITIES.filter((a) => own.saves.includes(a) || beast.saves.includes(a)),
    tools: [],
    vitals: { ...mine, ac: theirs.ac, speed: theirs.speed, ...(theirs.fly ? { fly: theirs.fly } : {}), ...(theirs.swim ? { swim: theirs.swim } : {}), initiative: Math.min(INITIATIVE_HIGH, theirs.initiative + more), resist: theirs.resist, immune: theirs.immune, vulnerable: theirs.vulnerable, ...(theirs.proof ? { proof: theirs.proof } : {}) },
    ...(beast.attacks ? { attacks: beast.attacks } : {}),
    ...(beast.multiattack ? { multiattack: beast.multiattack } : {}),
    ...(beast.acts ? { acts: beast.acts } : {}),
    ...(own.casting ? { casting: own.casting } : {}),
    ...(features.length > 0 ? { features } : {}),
    ...(beast.size ? { size: beast.size } : {}),
    // "Your game statistics are replaced by the Beast's stat block, but you retain your creature type".
    ...(own.kind ? { kind: own.kind } : {}),
    ...(own.character ? { character: own.character } : {}),
    ...(own.experience !== undefined ? { experience: own.experience } : {}),
    shape: { id: form.id, name: form.name, saves: form.saves, skills: form.skills },
  };
}

/** What the form is, in a line for the player's screen: "As a Wolf: Armor Class 12, Speed 40 feet. Attacks: Bite +4." */
export function shapeWords(name: string, shaped: Sheet): string {
  const v = vitalsOf(shaped);
  const attacks = (shaped.attacks ?? []).map((a) => `${a.name} ${a.bonus < 0 ? "\u2212" : "+"}${Math.abs(a.bonus)}`);
  return `As ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}: Armor Class ${v.ac}, Speed ${v.speed} feet${v.fly ? `, ${flyWords(v.fly)}` : ""}${v.swim ? `, ${swimWords(v.swim)}` : ""}.${attacks.length > 0 ? ` Attacks: ${attacks.join(", ")}.` : ""}`;
}

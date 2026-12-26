// Playing by the rule book: what a class gives, feature by feature.
//
// Pure rules, with no server and no screen in them. Three things are here:
//
// - A note for every feature a class of the rule book has, by the name the
//   class's own table gives it, saying how the app plays it: put on the sheet,
//   added in a roll, counted and spent, chosen in the steps, or left to the
//   player and the story. A test holds the list against the book's own list
//   of features, so no feature is forgotten and none is made up.
// - What is counted: Rage, Second Wind, Focus Points, Channel Divinity and
//   the rest, with how many a character of a level has and which rest brings
//   them back. The numbers are the columns of each class's table, and a test
//   holds them against those columns.
// - Using one: what it spends, what it rolls and what it does. Nothing of it
//   is stored. What someone has left is read back from the story's lines in
//   order, as Hit Points and spell slots are, so Undo needs nothing more.
//
// The notes run to level 5 for now (NOTES_TO); the numbers run to level 20.

import type { Ability } from "./rulebook.ts";
import { abilityModifier } from "./rulebook-play.ts";
import type { BookEvent, DamageType, Stood } from "./rulebook-full.ts";
import type { Sheet } from "./rulebook-play.ts";
import type { Held } from "./rulebook-spells.ts";

export const CLASS_KEYS = ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard"] as const;
export type ClassKey = (typeof CLASS_KEYS)[number];

/** "class:rogue" or "Rogue" gives "rogue"; anything that is no class of the book gives nothing. */
export function classKeyOf(id: string | null | undefined): ClassKey | null {
  const key = (id ?? "").trim().toLowerCase().replace(/^class:/, "");
  return CLASS_KEYS.find((k) => k === key) ?? null;
}

/** The highest level whose features have a note. */
export const NOTES_TO = 5;

// ---- the notes ---------------------------------------------------------------------------

/**
 * How the app plays a feature:
 * - sheet: it is a number or a tick on the sheet, and the steps put it there.
 * - roll: the app counts it in a roll it makes.
 * - counted: it is spent, the app counts what is left, and a rest brings it back.
 * - choice: something is chosen for it in the steps.
 * - spells: it gives spells or spell slots, which are on the sheet.
 * - yours: the app does not play it. The player says when it happens.
 * - story: it changes no number. It is for the story to tell.
 */
export type Way = "sheet" | "roll" | "counted" | "choice" | "spells" | "yours" | "story";

export const WAY_WORDS: Readonly<Record<Way, string>> = {
  sheet: "On the sheet",
  roll: "In the roll",
  counted: "Counted",
  choice: "Chosen in the steps",
  spells: "Spells",
  yours: "Yours to call",
  story: "For the story",
};

export interface FeatureNote {
  level: number;
  /** As the class's table names it, with a plain apostrophe. */
  name: string;
  ways: Way[];
  /** What it gives and how it is played here, in the app's own words. */
  does: string;
}

export interface ClassNotes {
  own: FeatureNote[];
  /** The one subclass the rule book prints for the class. */
  sub: { id: string; name: string; features: FeatureNote[] };
}

const n = (level: number, name: string, ways: Way[], does: string): FeatureNote => ({ level, name, ways, does });
const improvement = n(4, "Ability Score Improvement", ["choice"], "Two points for their scores, placed in the steps, and no score above 20. A feat taken in its place is added by hand.");
const extraAttack = n(5, "Extra Attack", ["yours"], "Two attacks with one Attack action: press Attack twice on their turn.");
const subclassNote = (cls: string, name: string): FeatureNote => n(3, `${cls} Subclass`, ["choice"], `The rule book prints one: ${name}. Take it in the steps, and its features come with each level.`);
const mastery = (kinds: string): FeatureNote =>
  n(1, "Weapon Mastery", ["choice", "yours"], `They use the mastery property of ${kinds} kinds of weapon, chosen in the steps. What each property does is written on the attack; saying that it happens is yours.`);
const casting = (cls: string, ability: string, how: string): FeatureNote =>
  n(1, "Spellcasting", ["spells", "choice"], `Cantrips, prepared spells and spell slots by the ${cls}'s table, chosen in the steps from the ${cls}'s own list and only at levels they have slots for. ${ability} casts them. ${how}`);

export const CLASS_NOTES: Readonly<Record<ClassKey, ClassNotes>> = {
  barbarian: {
    own: [
      n(1, "Rage", ["counted", "roll"], "Enter it under Features while playing, and end it there. While it lasts the app halves the Bludgeoning, Piercing and Slashing damage they take, adds Rage Damage to a hit made with Strength, and gives Advantage on Strength checks and saving throws. It ends with the fight, a rest or a new scene. No spells and no Concentration while it lasts: that is yours to keep."),
      n(1, "Unarmored Defense", ["sheet"], "With no armour, their Armor Class is 10 plus their Dexterity and Constitution modifiers. The steps work it out."),
      mastery("two"),
      n(2, "Danger Sense", ["roll"], "Advantage on Dexterity saving throws, in every roll the app makes for them."),
      n(2, "Reckless Attack", ["yours"], "Tick Advantage on their attacks with Strength this turn, and on attacks made against them until their next turn."),
      subclassNote("Barbarian", "Path of the Berserker"),
      n(3, "Primal Knowledge", ["choice", "yours"], "One more skill from the Barbarian's list, chosen in the steps. While raging, an Acrobatics, Intimidation, Perception, Stealth or Survival check can be made with Strength: choose Strength when you roll it."),
      improvement,
      extraAttack,
      n(5, "Fast Movement", ["sheet"], "Their Speed is 10 feet more while they wear no Heavy armor. The steps add it."),
    ],
    sub: {
      id: "subclass:path-of-the-berserker",
      name: "Path of the Berserker",
      features: [n(3, "Frenzy", ["roll"], "Raging and attacking recklessly, the first hit of their turn with Strength deals extra d6s, as many as their Rage Damage. It is a tick on the attack.")],
    },
  },
  bard: {
    own: [
      n(1, "Bardic Inspiration", ["counted"], "As many uses as their Charisma modifier, at least one. Give a die to someone under Features; within the hour they roll it there when a d20 of theirs fails. The uses come back with a Long Rest."),
      casting("Bard", "Charisma", "The spells of the day can be changed on the sheet after a Long Rest."),
      n(2, "Expertise", ["choice", "sheet"], "The Proficiency Bonus counts twice in two of their skills, chosen in the steps."),
      n(2, "Jack of All Trades", ["roll"], "Half the Proficiency Bonus on a check with a skill they are not proficient in, in every roll the app makes for them."),
      subclassNote("Bard", "College of Lore"),
      improvement,
      n(5, "Font of Inspiration", ["counted"], "Bardic Inspiration now comes back with a Short Rest too, and a spell slot can be spent under Features to get one use back."),
    ],
    sub: {
      id: "subclass:college-of-lore",
      name: "College of Lore",
      features: [
        n(3, "Bonus Proficiencies", ["choice", "sheet"], "Three more skills of their choice, chosen in the steps."),
        n(3, "Cutting Words", ["counted"], "Spends a use of Bardic Inspiration under Features and rolls the die: that much comes off a creature's attack roll, check or damage. Changing the roll it was is yours."),
      ],
    },
  },
  cleric: {
    own: [
      casting("Cleric", "Wisdom", "The spells of the day can be changed on the sheet after a Long Rest."),
      n(1, "Divine Order", ["choice", "sheet"], "Protector or Thaumaturge, chosen in the steps. A Protector is trained with Martial weapons and Heavy armor. A Thaumaturge knows one more cantrip and adds their Wisdom modifier, at least 1, to Arcana and Religion checks: the app adds it."),
      n(2, "Channel Divinity", ["counted"], "Two uses at first. Under Features, Divine Spark rolls d8s plus their Wisdom modifier and heals who you choose, or harms them after a Constitution saving throw the app rolls. Turn Undead rolls a Wisdom saving throw for each Undead you choose. One use comes back with a Short Rest, all with a Long Rest."),
      subclassNote("Cleric", "Life Domain"),
      improvement,
      n(5, "Sear Undead", ["counted"], "Turn Undead also rolls d8s, as many as their Wisdom modifier: each Undead that fails takes that much Radiant damage, and the app deals it."),
    ],
    sub: {
      id: "subclass:life-domain",
      name: "Life Domain",
      features: [
        n(3, "Disciple of Life", ["roll"], "A spell cast with a spell slot that gives back Hit Points gives 2 more, plus the slot's level. The app adds it when the spell is cast."),
        n(3, "Life Domain Spells", ["spells"], "Always prepared, beyond the ones they choose: Aid, Bless, Cure Wounds and Lesser Restoration, and from level 5 Mass Healing Word and Revivify. The steps put them on the sheet."),
        n(3, "Preserve Life", ["counted"], "Spends a use of Channel Divinity under Features: five times their level in Hit Points, shared as you say among those who are Bloodied, and none of them above half their maximum."),
      ],
    },
  },
  druid: {
    own: [
      casting("Druid", "Wisdom", "The spells of the day can be changed on the sheet after a Long Rest."),
      n(1, "Druidic", ["spells", "story"], "The secret language of Druids is for the story. Speak with Animals is always prepared: the steps put it on the sheet."),
      n(1, "Primal Order", ["choice", "sheet"], "Magician or Warden, chosen in the steps. A Magician knows one more cantrip and adds their Wisdom modifier, at least 1, to Arcana and Nature checks: the app adds it. A Warden is trained with Martial weapons and Medium armor."),
      n(2, "Wild Shape", ["counted", "yours"], "Two uses at first. Under Features, name the Beast: they gain Temporary Hit Points equal to their level, and the line tells the narrator what they have become. The Beast's own numbers are in its stat block in the rule book, and using them is yours. One use comes back with a Short Rest, all with a Long Rest."),
      n(2, "Wild Companion", ["counted"], "Spends a use of Wild Shape under Features to cast Find Familiar. Spending a spell slot for it instead is done by casting the spell."),
      subclassNote("Druid", "Circle of the Land"),
      improvement,
      n(5, "Wild Resurgence", ["counted"], "Under Features: with no use of Wild Shape left, a spell slot buys one. And once before a Long Rest, a use of Wild Shape buys a level 1 spell slot."),
    ],
    sub: {
      id: "subclass:circle-of-the-land",
      name: "Circle of the Land",
      features: [
        n(3, "Circle of the Land Spells", ["spells", "choice"], "A kind of land, chosen in the steps: arid, polar, temperate or tropical. Its spells are always prepared, and the steps put them on the sheet. The book lets the land change with each Long Rest: change it on the sheet."),
        n(3, "Land's Aid", ["counted"], "Spends a use of Wild Shape under Features and rolls 2d6: one creature you choose regains that many Hit Points, and each one you name for the thorns makes a Constitution saving throw the app rolls and takes the Necrotic damage, or half."),
      ],
    },
  },
  fighter: {
    own: [
      n(1, "Fighting Style", ["choice", "sheet"], "One of the book's four, chosen in the steps. Archery adds 2 to their attacks with Ranged weapons and Defense adds 1 to their Armor Class in armour: both are put on the sheet. Great Weapon Fighting and Two-Weapon Fighting change damage dice as they fall, and those are yours to call."),
      n(1, "Second Wind", ["counted"], "Under Features: they regain 1d10 plus their Fighter level in Hit Points. Two uses at first; one comes back with a Short Rest, all with a Long Rest."),
      mastery("three"),
      n(2, "Action Surge", ["counted", "yours"], "One more action on their turn: press it under Features, then act again. It comes back with a Short or a Long Rest."),
      n(2, "Tactical Mind", ["counted"], "After a check that failed, under Features: say how far short it fell, and the app rolls 1d10 for it. A use of Second Wind is spent only if that turns the check into a success."),
      subclassNote("Fighter", "Champion"),
      improvement,
      extraAttack,
      n(5, "Tactical Shift", ["yours"], "When they use Second Wind they can also move up to half their Speed without provoking Opportunity Attacks. The line says so to the narrator."),
    ],
    sub: {
      id: "subclass:champion",
      name: "Champion",
      features: [
        n(3, "Improved Critical", ["roll"], "A 19 or a 20 on the d20 of their attack roll is a Critical Hit, in every attack the app rolls for them."),
        n(3, "Remarkable Athlete", ["roll", "yours"], "Advantage on Initiative rolls and on Strength (Athletics) checks, in every roll the app makes for them. Moving half their Speed after a Critical Hit is yours."),
      ],
    },
  },
  monk: {
    own: [
      n(1, "Martial Arts", ["sheet", "yours"], "Their Unarmed Strike and their Monk weapons use Dexterity and the Martial Arts die: the steps write those attacks. The Unarmed Strike as a Bonus Action is yours to take: press Attack once more."),
      n(1, "Unarmored Defense", ["sheet"], "With no armour and no Shield, their Armor Class is 10 plus their Dexterity and Wisdom modifiers. The steps work it out."),
      n(2, "Monk's Focus", ["counted"], "As many Focus Points as their Monk level, all back with a Short or a Long Rest. Flurry of Blows, Patient Defense and Step of the Wind each spend one under Features, and the line tells the narrator what they do."),
      n(2, "Unarmored Movement", ["sheet"], "Their Speed is 10 feet more with no armour and no Shield. The steps add it."),
      n(2, "Uncanny Metabolism", ["counted"], "Once before a Long Rest, when Initiative is rolled: all Focus Points come back, and they regain their Monk level plus a roll of the Martial Arts die in Hit Points. Under Features."),
      n(3, "Deflect Attacks", ["counted"], "After a hit on them with Bludgeoning, Piercing or Slashing damage in it, under Features: the app rolls 1d10 plus their Dexterity modifier and Monk level and gives that much of the hit back. Turning the blow on someone else spends a Focus Point, and the app rolls their saving throw and the damage."),
      subclassNote("Monk", "Warrior of the Open Hand"),
      improvement,
      n(4, "Slow Fall", ["counted"], "After a fall, under Features: five times their Monk level of its damage is given back."),
      extraAttack,
      n(5, "Stunning Strike", ["counted"], "After a hit with a Monk weapon or an Unarmed Strike, under Features: spends a Focus Point, and the app rolls the target's Constitution saving throw and says what follows. The Stunned card is yours to give."),
    ],
    sub: {
      id: "subclass:warrior-of-the-open-hand",
      name: "Warrior of the Open Hand",
      features: [n(3, "Open Hand Technique", ["yours"], "A hit of their Flurry of Blows can also Addle, Push or Topple. The saving throw the target makes for Push or Topple is rolled like any other, against 8 plus their Wisdom modifier and Proficiency Bonus.")],
    },
  },
  paladin: {
    own: [
      n(1, "Lay On Hands", ["counted"], "A pool of five Hit Points for each Paladin level, back with a Long Rest. Under Features, say who is touched and how many are given; 5 of them end the Poisoned condition instead."),
      casting("Paladin", "Charisma", "The spells of the day can be changed on the sheet after a Long Rest."),
      mastery("two"),
      n(2, "Fighting Style", ["choice", "sheet"], "One of the book's four, or Blessed Warrior for two Cleric cantrips, chosen in the steps. Archery adds 2 to their attacks with Ranged weapons and Defense adds 1 to their Armor Class in armour: both are put on the sheet. The other two are yours to call."),
      n(2, "Paladin's Smite", ["spells", "counted"], "Divine Smite is always prepared, and once before a Long Rest it is cast without a spell slot. The steps put it on the sheet, and the app counts the free casting when it is cast."),
      n(3, "Channel Divinity", ["counted"], "Two uses. Under Features, Divine Sense tells the narrator they know where Celestials, Fiends and Undead are. One use comes back with a Short Rest, all with a Long Rest."),
      subclassNote("Paladin", "Oath of Devotion"),
      improvement,
      extraAttack,
      n(5, "Faithful Steed", ["spells", "counted"], "Find Steed is always prepared, and once before a Long Rest it is cast without a spell slot. The steps put it on the sheet, and the app counts the free casting when it is cast."),
    ],
    sub: {
      id: "subclass:oath-of-devotion",
      name: "Oath of Devotion",
      features: [
        n(3, "Oath of Devotion Spells", ["spells"], "Always prepared, beyond the ones they choose: Protection from Evil and Good and Shield of Faith, and from level 5 Aid and Zone of Truth. The steps put them on the sheet."),
        n(3, "Sacred Weapon", ["counted", "roll"], "Spends a use of Channel Divinity under Features. While it lasts, the app adds their Charisma modifier, at least 1, to attack rolls with the weapon: a tick on the attack. It ends with a rest or a new scene, or when you end it."),
      ],
    },
  },
  ranger: {
    own: [
      casting("Ranger", "Wisdom", "The spells of the day can be changed on the sheet after a Long Rest."),
      n(1, "Favored Enemy", ["spells", "counted"], "Hunter's Mark is always prepared, and twice before a Long Rest it is cast without a spell slot (more often at higher levels). The steps put it on the sheet, and the app counts the free castings when it is cast."),
      mastery("two"),
      n(2, "Deft Explorer", ["choice", "sheet", "story"], "Expertise in one of their skills, chosen in the steps. The two languages are for the story."),
      n(2, "Fighting Style", ["choice", "sheet"], "One of the book's four, or Druidic Warrior for two Druid cantrips, chosen in the steps. Archery adds 2 to their attacks with Ranged weapons and Defense adds 1 to their Armor Class in armour: both are put on the sheet. The other two are yours to call."),
      subclassNote("Ranger", "Hunter"),
      improvement,
      extraAttack,
    ],
    sub: {
      id: "subclass:hunter",
      name: "Hunter",
      features: [
        n(3, "Hunter's Lore", ["story"], "They know the Immunities, Resistances and Vulnerabilities of a creature marked by their Hunter's Mark. They are on its sheet for you to read."),
        n(3, "Hunter's Prey", ["choice", "roll"], "Colossus Slayer or Horde Breaker, chosen in the steps. Colossus Slayer is a tick on the attack: 1d8 more against a creature that is already hurt, once a turn. Horde Breaker's second attack is yours: press Attack again."),
      ],
    },
  },
  rogue: {
    own: [
      n(1, "Expertise", ["choice", "sheet"], "The Proficiency Bonus counts twice in two of their skills, chosen in the steps."),
      n(1, "Sneak Attack", ["roll"], "Once a turn, a hit with a Finesse or a Ranged weapon deals extra d6s when they have Advantage, or an ally stands next to the target. It is a tick on the attack, and the app rolls the dice their level gives."),
      n(1, "Thieves' Cant", ["story"], "A secret mix of dialect, jargon and code, and one more language. For the story."),
      mastery("two"),
      n(2, "Cunning Action", ["yours"], "Dash, Disengage or Hide as a Bonus Action. Say it in what you write."),
      subclassNote("Rogue", "Thief"),
      n(3, "Steady Aim", ["yours"], "A Bonus Action for Advantage on their next attack this turn, if they have not moved: tick Advantage on the attack."),
      improvement,
      n(5, "Cunning Strike", ["roll", "yours"], "Poison, Trip or Withdraw in place of one Sneak Attack die: choose it beside the Sneak Attack tick, and the app rolls one d6 fewer. The saving throw it asks of the target is rolled like any other, against 8 plus their Dexterity modifier and Proficiency Bonus."),
      n(5, "Uncanny Dodge", ["counted"], "After a hit on them by an attacker they can see, under Features: half of the hit's damage is given back."),
    ],
    sub: {
      id: "subclass:thief",
      name: "Thief",
      features: [
        n(3, "Fast Hands", ["yours"], "A Sleight of Hand check, or using an object, as a Bonus Action. Roll the check as any other."),
        n(3, "Second-Story Work", ["story"], "They climb as fast as they walk, and jump by their Dexterity. For the story."),
      ],
    },
  },
  sorcerer: {
    own: [
      casting("Sorcerer", "Charisma", "A spell is swapped for another when they gain a level."),
      n(1, "Innate Sorcery", ["counted", "roll"], "Twice before a Long Rest, for a minute: switch it on under Features. While it is on the app raises the spell save DC of their spells by 1 and gives Advantage on their spell attacks. It ends with the fight, a rest or a new scene."),
      n(2, "Font of Magic", ["counted"], "As many Sorcery Points as their Sorcerer level, back with a Long Rest. Under Features a spell slot is turned into points, or points into a spell slot, at the book's prices."),
      n(2, "Metamagic", ["choice", "counted"], "Two options, chosen in the steps. Using one under Features spends its Sorcery Points and tells the narrator; what it changes about the spell is yours to apply."),
      subclassNote("Sorcerer", "Draconic Sorcery"),
      improvement,
      n(5, "Sorcerous Restoration", ["counted"], "Once before a Long Rest, after a Short Rest: under Features, up to half their Sorcerer level in Sorcery Points come back."),
    ],
    sub: {
      id: "subclass:draconic-sorcery",
      name: "Draconic Sorcery",
      features: [
        n(3, "Draconic Resilience", ["sheet"], "3 more Hit Points at level 3 and 1 more with each level after it, and with no armour an Armor Class of 10 plus their Dexterity and Charisma modifiers. The steps work both out."),
        n(3, "Draconic Spells", ["spells"], "Always prepared, beyond the ones they choose: Alter Self, Chromatic Orb, Command and Dragon's Breath, and from level 5 Fear and Fly. The steps put them on the sheet."),
      ],
    },
  },
  warlock: {
    own: [
      n(1, "Eldritch Invocations", ["choice", "yours"], "One at first, three from level 2 and five from level 5, chosen in the steps from those their level allows. What each gives is written on the sheet; a spell it lets them cast without a slot is put among their spells."),
      n(1, "Pact Magic", ["spells", "choice"], "Cantrips, prepared spells and Pact Magic slots by the Warlock's table, chosen in the steps from the Warlock's own list. Charisma casts them, every slot is of one level, and they come back with a Short or a Long Rest."),
      n(2, "Magical Cunning", ["counted"], "Once before a Long Rest: under Features, half their Pact Magic slots, rounded up, come back."),
      subclassNote("Warlock", "Fiend Patron"),
      improvement,
    ],
    sub: {
      id: "subclass:fiend-patron",
      name: "Fiend Patron",
      features: [
        n(3, "Dark One's Blessing", ["counted"], "When an enemy drops to 0 Hit Points by their hand or next to them, under Features: they gain Temporary Hit Points equal to their Charisma modifier plus their Warlock level."),
        n(3, "Fiend Spells", ["spells"], "Always prepared, beyond the ones they choose: Burning Hands, Command, Scorching Ray and Suggestion, and from level 5 Fireball and Stinking Cloud. The steps put them on the sheet."),
      ],
    },
  },
  wizard: {
    own: [
      casting("Wizard", "Intelligence", "The app keeps the prepared spells, not the whole spellbook: what else is in the book is for your notes."),
      n(1, "Ritual Adept", ["yours"], "A spell in their spellbook with the Ritual tag can be cast as a Ritual without being prepared. Casting as a Ritual is a tick when a spell is cast."),
      n(1, "Arcane Recovery", ["counted"], "Once before a Long Rest, after a Short Rest: under Features, choose spent spell slots to get back, with levels that add up to no more than half their Wizard level, rounded up."),
      n(2, "Scholar", ["choice", "sheet"], "Expertise in Arcana, History, Investigation, Medicine, Nature or Religion, chosen in the steps."),
      subclassNote("Wizard", "Evoker"),
      improvement,
      n(5, "Memorize Spell", ["yours"], "After a Short Rest one prepared spell can be swapped for another from the spellbook: change it on the sheet."),
    ],
    sub: {
      id: "subclass:evoker",
      name: "Evoker",
      features: [
        n(3, "Evocation Savant", ["story"], "Two Evocation spells of level 2 or lower go into their spellbook for free, and one more with each new level of spell slots. The app keeps the prepared spells, not the book."),
        n(3, "Potent Cantrip", ["roll"], "A damaging cantrip of theirs that misses, or that its target saves against, still deals half its damage. The app deals it when the cantrip is cast."),
      ],
    },
  },
};

/** What a class gives up to a level, in the order the levels bring it. With `sub`, the features of the book's subclass too. */
export function featuresAt(cls: string, level: number, sub: boolean): FeatureNote[] {
  const key = classKeyOf(cls);
  if (!key) return [];
  const notes = CLASS_NOTES[key];
  const own = notes.own.filter((f) => f.level <= level);
  const more = sub ? notes.sub.features.filter((f) => f.level <= level) : [];
  return [...own, ...more].sort((a, b) => a.level - b.level);
}

/** The subclass the rule book prints for a class. A class takes it at level 3. */
export function subclassOf(cls: string): { id: string; name: string } | null {
  const key = classKeyOf(cls);
  return key ? { id: CLASS_NOTES[key].sub.id, name: CLASS_NOTES[key].sub.name } : null;
}
export const SUBCLASS_LEVEL = 3;

// ---- the columns of the class tables ---------------------------------------------------------

const at = (row: readonly number[], level: number): number => row[Math.min(20, Math.max(1, Math.trunc(level))) - 1] ?? 0;
/** Twenty numbers from "from this level on, this many". */
const steps = (...from: [level: number, value: number][]): number[] => Array.from({ length: 20 }, (_, i) => from.filter(([l]) => l <= i + 1).at(-1)?.[1] ?? 0);

/** Each class's own columns, level 1 to 20, as its table prints them. */
export const CLASS_COLUMNS = {
  rages: steps([1, 2], [3, 3], [6, 4], [12, 5], [17, 6]),
  rageDamage: steps([1, 2], [9, 3], [16, 4]),
  barbarianMastery: steps([1, 2], [4, 3], [10, 4]),
  bardicDie: steps([1, 6], [5, 8], [10, 10], [15, 12]),
  clericChannel: steps([2, 2], [6, 3], [18, 4]),
  wildShape: steps([2, 2], [6, 3], [17, 4]),
  secondWind: steps([1, 2], [4, 3], [10, 4]),
  fighterMastery: steps([1, 3], [4, 4], [10, 5], [16, 6]),
  martialArts: steps([1, 6], [5, 8], [11, 10], [17, 12]),
  focus: steps(...Array.from({ length: 19 }, (_, i): [number, number] => [i + 2, i + 2])),
  unarmoredMovement: steps([2, 10], [6, 15], [10, 20], [14, 25], [18, 30]),
  paladinChannel: steps([3, 2], [11, 3]),
  favoredEnemy: steps([1, 2], [5, 3], [9, 4], [13, 5], [17, 6]),
  sneakDice: Array.from({ length: 20 }, (_, i) => Math.ceil((i + 1) / 2)),
  sorceryPoints: steps(...Array.from({ length: 19 }, (_, i): [number, number] => [i + 2, i + 2])),
  invocations: steps([1, 1], [2, 3], [5, 5], [7, 6], [9, 7], [12, 8], [15, 9], [18, 10]),
} as const;

export const rageDamage = (level: number): number => at(CLASS_COLUMNS.rageDamage, level);
export const sneakDice = (level: number): number => at(CLASS_COLUMNS.sneakDice, level);
export const bardicDie = (level: number): number => at(CLASS_COLUMNS.bardicDie, level);
export const martialDie = (level: number): number => at(CLASS_COLUMNS.martialArts, level);
/** What a Barbarian or a Monk walks faster by, with no armour that forbids it. */
export function speedBonus(cls: string, level: number): number {
  const key = classKeyOf(cls);
  if (key === "barbarian") return level >= 5 ? 10 : 0;
  if (key === "monk") return at(CLASS_COLUMNS.unarmoredMovement, level);
  return 0;
}
/** How many kinds of weapon a class uses the mastery property of. */
export function masteryCount(cls: string, level: number): number {
  const key = classKeyOf(cls);
  if (key === "barbarian") return at(CLASS_COLUMNS.barbarianMastery, level);
  if (key === "fighter") return at(CLASS_COLUMNS.fighterMastery, level);
  return key === "paladin" || key === "ranger" || key === "rogue" ? 2 : 0;
}
/** The d8s of a Cleric's Divine Spark: "an additional d8 when you reach Cleric levels 7 (2d8), 13 (3d8), and 18 (4d8)". */
const sparkDice = (level: number): number => (level >= 18 ? 4 : level >= 13 ? 3 : level >= 7 ? 2 : 1);
/** The d6s of Land's Aid: "increase by 1d6 when you reach Druid levels 10 (3d6) and 14 (4d6)". */
const landDice = (level: number): number => (level >= 14 ? 4 : level >= 10 ? 3 : 2);

/** Font of Magic's Creating Spell Slots table: the cost in Sorcery Points and the Sorcerer level it takes. */
export const SLOT_PRICES: readonly { level: number; cost: number; from: number }[] = [
  { level: 1, cost: 2, from: 2 },
  { level: 2, cost: 3, from: 3 },
  { level: 3, cost: 5, from: 5 },
  { level: 4, cost: 6, from: 7 },
  { level: 5, cost: 7, from: 9 },
];

/** The Sorcerer's Metamagic options, with what each costs and a line on what it changes. */
export const METAMAGIC: readonly { id: string; name: string; cost: number; does: string }[] = [
  { id: "careful-spell", name: "Careful Spell", cost: 1, does: "As many creatures as their Charisma modifier, at least one, succeed on the spell's saving throw without rolling, and take no damage where a success would halve it." },
  { id: "distant-spell", name: "Distant Spell", cost: 1, does: "The spell's range is doubled, or a spell of Touch reaches 30 feet." },
  { id: "empowered-spell", name: "Empowered Spell", cost: 1, does: "As many of the spell's damage dice as their Charisma modifier, at least one, are rolled again, and the new rolls stand." },
  { id: "extended-spell", name: "Extended Spell", cost: 1, does: "A spell that lasts a minute or longer lasts twice as long, up to 24 hours, and they have Advantage on saving throws to keep Concentration on it." },
  { id: "heightened-spell", name: "Heightened Spell", cost: 2, does: "One target of the spell has Disadvantage on saving throws against it." },
  { id: "quickened-spell", name: "Quickened Spell", cost: 2, does: "A spell that takes an action is cast as a Bonus Action instead." },
  { id: "seeking-spell", name: "Seeking Spell", cost: 1, does: "A spell attack that missed is rolled again, and the new roll stands." },
  { id: "subtle-spell", name: "Subtle Spell", cost: 1, does: "The spell is cast without Verbal, Somatic or Material components, except ones that are consumed or have a price." },
  { id: "transmuted-spell", name: "Transmuted Spell", cost: 1, does: "Acid, Cold, Fire, Lightning, Poison or Thunder damage of the spell becomes another of those." },
  { id: "twinned-spell", name: "Twinned Spell", cost: 1, does: "A spell that a higher slot lets reach one more creature counts as cast one level higher." },
];

// ---- who they are ------------------------------------------------------------------------

/** What the rules here need to know of a character. */
export interface ClassState {
  /** The class, as "fighter" or "class:fighter". */
  cls: string;
  level: number;
  /** They took the subclass the rule book prints for the class. It gives nothing before level 3. */
  sub: boolean;
  scores: Record<Ability, number>;
  proficiency: number;
  /** The Metamagic options chosen in the steps, by id. Empty: any of them may be named. */
  metamagic?: readonly string[];
  /** The class's own choices as the steps kept them, by pick: "prey", "style" and the rest. */
  picks?: Readonly<Record<string, readonly string[] | undefined>>;
}

/** What a sheet says its character is, or nothing for a sheet that names no class of the book. */
export function classStateOf(sheet: Pick<Sheet, "character" | "scores" | "proficiency">): ClassState | null {
  const c = sheet.character;
  if (!c || !classKeyOf(c.cls)) return null;
  const picks = c.choices?.picks ?? {};
  return { cls: c.cls, level: c.level, sub: c.choices?.subclass === true, scores: sheet.scores, proficiency: sheet.proficiency, metamagic: picks.metamagic ?? [], picks };
}

const mod = (s: ClassState, a: Ability): number => abilityModifier(s.scores[a]);
const hasSub = (s: ClassState): boolean => s.sub && s.level >= SUBCLASS_LEVEL;

// ---- what is counted -----------------------------------------------------------------------

/**
 * Which rest brings something back: "short" a Short or a Long Rest brings all
 * of it back; "long" only a Long Rest does; "one-short" a Short Rest brings
 * one back and a Long Rest all ("You regain one expended use when you finish
 * a Short Rest, and you regain all expended uses when you finish a Long Rest").
 */
export type Back = "short" | "long" | "one-short";

export interface Resource {
  id: string;
  name: string;
  /** The feature it comes from, as the class's table names it. */
  feature: string;
  max: number;
  /** Counted in uses, or in points that are spent several at a time. */
  unit: "use" | "point";
  back: Back;
}

export const BACK_WORDS: Readonly<Record<Back, string>> = {
  short: "All back with a Short or a Long Rest.",
  long: "All back with a Long Rest.",
  "one-short": "One back with a Short Rest, all with a Long Rest.",
};

/** Everything a character of this class and level counts. */
export function resourcesOf(s: ClassState): Resource[] {
  const key = classKeyOf(s.cls);
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const out: Resource[] = [];
  const add = (id: string, name: string, feature: string, max: number, unit: Resource["unit"], back: Back): void => {
    if (max > 0) out.push({ id, name, feature, max, unit, back });
  };
  switch (key) {
    case "barbarian":
      add("rage", "Rage", "Rage", at(CLASS_COLUMNS.rages, L), "use", "one-short");
      break;
    case "bard":
      add("bardic-inspiration", "Bardic Inspiration", "Bardic Inspiration", Math.max(1, mod(s, "cha")), "use", L >= 5 ? "short" : "long");
      break;
    case "cleric":
      add("channel-divinity", "Channel Divinity", "Channel Divinity", at(CLASS_COLUMNS.clericChannel, L), "use", "one-short");
      break;
    case "druid":
      add("wild-shape", "Wild Shape", "Wild Shape", at(CLASS_COLUMNS.wildShape, L), "use", "one-short");
      if (L >= 5) add("wild-resurgence", "Wild Resurgence's spell slot", "Wild Resurgence", 1, "use", "long");
      break;
    case "fighter":
      add("second-wind", "Second Wind", "Second Wind", at(CLASS_COLUMNS.secondWind, L), "use", "one-short");
      if (L >= 2) add("action-surge", "Action Surge", "Action Surge", L >= 17 ? 2 : 1, "use", "short");
      break;
    case "monk":
      add("focus", "Focus Points", "Monk's Focus", at(CLASS_COLUMNS.focus, L), "point", "short");
      if (L >= 2) add("uncanny-metabolism", "Uncanny Metabolism", "Uncanny Metabolism", 1, "use", "long");
      break;
    case "paladin":
      add("lay-on-hands", "Lay On Hands", "Lay On Hands", 5 * L, "point", "long");
      add("channel-divinity", "Channel Divinity", "Channel Divinity", at(CLASS_COLUMNS.paladinChannel, L), "use", "one-short");
      break;
    case "sorcerer":
      add("innate-sorcery", "Innate Sorcery", "Innate Sorcery", 2, "use", "long");
      add("sorcery-points", "Sorcery Points", "Font of Magic", at(CLASS_COLUMNS.sorceryPoints, L), "point", "long");
      if (L >= 5) add("sorcerous-restoration", "Sorcerous Restoration", "Sorcerous Restoration", 1, "use", "long");
      break;
    case "warlock":
      if (L >= 2) add("magical-cunning", "Magical Cunning", "Magical Cunning", 1, "use", "long");
      break;
    case "wizard":
      add("arcane-recovery", "Arcane Recovery", "Arcane Recovery", 1, "use", "long");
      break;
    default:
      break;
  }
  return out;
}

/** "2 uses", "1 use", "15 points". */
export function countWords(r: Pick<Resource, "unit">, count: number): string {
  return `${count} ${r.unit}${count === 1 ? "" : "s"}`;
}

// ---- what lasts for a while ------------------------------------------------------------------

/** Something a feature switches on, and what ends it besides the player. */
export const STATES: Readonly<Record<string, { name: string; ends: readonly ("fight" | "scene" | "short" | "long")[] }>> = {
  rage: { name: "Rage", ends: ["fight", "scene", "short", "long"] },
  "innate-sorcery": { name: "Innate Sorcery", ends: ["fight", "scene", "short", "long"] },
  "sacred-weapon": { name: "Sacred Weapon", ends: ["scene", "short", "long"] },
  "wild-shape": { name: "Wild Shape", ends: ["long"] },
};

// ---- a feature used, as the story keeps it ---------------------------------------------------------

/** A saving throw a feature asked of someone, as it came out. */
export interface UseSave {
  targetId: number;
  target: string;
  ability: Ability;
  dc: number;
  /** The d20s as they fell: two with Advantage or Disadvantage, none when it failed without a roll. */
  dice: number[];
  mode: "normal" | "advantage" | "disadvantage";
  bonus: number;
  success: boolean;
  because: string[];
}

/** A class feature used, kept with the dice line it made. */
export interface UseRoll {
  personId: number;
  who: string;
  /** Which use it was: "second-wind", "rage", "rage-end", "flurry-of-blows". */
  action: string;
  /** What the screen calls it. */
  name: string;
  /** What it took from what they count, and what it gave back (a number below 0). */
  spent: { id: string; by: number }[];
  /** Spell slots it spent (above 0) or gave back (below 0), by level. */
  slots?: { level: number; by: number; pact?: true }[];
  /** What it switched on or off: a key of STATES. */
  on?: string;
  off?: string;
  /** The dice it rolled, and what they came to with what was added. */
  dice?: number[];
  sides?: number;
  plus?: number;
  total?: number;
  /** A word the player gave: the Beast's name, the Metamagic option. */
  what?: string;
  /** Saving throws it asked for. */
  saves?: UseSave[];
  /** What it did to Hit Points, person by person. `held`: what became of a spell they were concentrating on. */
  results?: { book: BookEvent; stood: Stood; held?: Held }[];
  /** The numbers and what is left to do, for the player's screen only. */
  notes: string[];
}

/** What changes what someone has left, in the order it happened. */
export type UseEvent =
  | { type: "use"; personId: number; spent: readonly { id: string; by: number }[]; on?: string; off?: string }
  | { type: "rest"; personId: number; kind: "short" | "long" }
  | { type: "scene" }
  | { type: "fight-end" };

export interface UseState {
  /** How much of each counted thing is spent, by its id. */
  spent: Record<string, number>;
  /** What is switched on now: keys of STATES. */
  on: string[];
}

/** Reads what one person has spent and switched on back from everything that happened in the story. */
export function usesOf(events: readonly UseEvent[], personId: number, resources: readonly Resource[]): UseState {
  const spent: Record<string, number> = {};
  let on: string[] = [];
  const ending = (what: "fight" | "scene" | "short" | "long"): void => {
    on = on.filter((id) => !STATES[id]?.ends.includes(what));
  };
  for (const e of events) {
    if (e.type === "scene") ending("scene");
    else if (e.type === "fight-end") ending("fight");
    else if (e.personId !== personId) continue;
    else if (e.type === "rest") {
      ending(e.kind);
      for (const r of resources) {
        const now = spent[r.id] ?? 0;
        if (e.kind === "long" || r.back === "short") spent[r.id] = 0;
        else if (r.back === "one-short") spent[r.id] = Math.max(0, now - 1);
      }
    } else {
      for (const s of e.spent) spent[s.id] = Math.max(0, (spent[s.id] ?? 0) + s.by);
      if (e.off) on = on.filter((id) => id !== e.off);
      if (e.on && !on.includes(e.on)) on = [...on, e.on];
    }
  }
  return { spent, on };
}

/** What is left of each counted thing. */
export function leftOf(resources: readonly Resource[], state: UseState): Record<string, number> {
  return Object.fromEntries(resources.map((r) => [r.id, Math.max(0, r.max - (state.spent[r.id] ?? 0))]));
}

/** What a rest brings back, in words for the player's screen: "Second Wind: 1 use back". Empty when nothing was spent. */
export function backWords(resources: readonly Resource[], state: UseState, kind: "short" | "long"): string[] {
  const out: string[] = [];
  for (const r of resources) {
    const spent = state.spent[r.id] ?? 0;
    if (spent <= 0) continue;
    const back = kind === "long" || r.back === "short" ? spent : r.back === "one-short" ? 1 : 0;
    if (back > 0) out.push(`${r.name}: ${back >= spent ? "all" : countWords(r, back)} back`);
  }
  return out;
}

// ---- using one --------------------------------------------------------------------------------

/** Someone in the scene, as a feature that touches them needs to know them. */
export interface UsePerson {
  personId: number;
  name: string;
  hp: number;
  max: number;
  /** Dead, or down at 0 Hit Points. */
  down: boolean;
  dead: boolean;
}

/** How things stand when a feature is about to be used. */
export interface UseNow {
  who: string;
  personId: number;
  /** What is left of each counted thing. */
  left: Record<string, number>;
  on: readonly string[];
  /** Spell slots, level by level: how many are left of how many. Pact Magic's are marked. */
  slots: readonly { level: number; left: number; of: number; pact: boolean }[];
  /** Everyone in the scene, themselves included. */
  people: readonly UsePerson[];
  /** The damage of the last thing that hurt them, when nothing has happened to their Hit Points since. */
  lastHit: number;
}

/** What the form of a use asks for. */
export type Ask =
  | { kind: "target"; label: string; self: boolean; others: boolean }
  | { kind: "targets"; label: string }
  | { kind: "amount"; label: string; min: number; max: number; start: number }
  | { kind: "share"; label: string; total: number }
  | { kind: "choice"; label: string; options: { id: string; name: string }[] }
  | { kind: "slots"; label: string; budget: number; levels: { level: number; spent: number }[] }
  | { kind: "text"; label: string };

export interface UseInput {
  target?: number;
  targets?: number[];
  amount?: number;
  share?: { personId: number; amount: number }[];
  choice?: string;
  slots?: number[];
  text?: string;
}

/** One thing that can be used, as the play screen shows it. */
export interface ActionView {
  id: string;
  name: string;
  feature: string;
  /** What pressing it does, in a sentence. */
  says: string;
  /** What it takes, for the button: "1 use of Second Wind". Empty when it takes nothing. */
  costs: string;
  asks: Ask[];
  /** Why it cannot be pressed now, or nothing. */
  why: string;
}

/** A saving throw the app is to roll for someone, and what follows from it. */
export interface SaveAsk {
  target: number;
  ability: Ability;
  dc: number;
  /** What follows a failure and a success, as the narrator reads it. Each begins after the name. */
  fail: string;
  pass: string;
  /** Damage that goes with it: all of it on a failure, and half or none on a success. */
  damage?: { amount: number; kind: DamageType | ""; onPass: "half" | "none" };
}

/** What using something comes to, before the server gives it to the story. */
export interface UseOutcome {
  action: string;
  name: string;
  spent: { id: string; by: number }[];
  slots?: { level: number; by: number; pact?: true }[];
  on?: string;
  off?: string;
  dice?: number[];
  sides?: number;
  plus?: number;
  total?: number;
  what?: string;
  /** What it does to Hit Points. "back" gives back what a hit took, and is told as a hit that did less. */
  effects: { type: "heal" | "temp" | "back"; target: number; amount: number }[];
  saves: SaveAsk[];
  /** The line as the narrator reads it. What it did to Hit Points and how saving throws came out follow it. */
  line: string;
  notes: string[];
}

type Run = { s: ClassState; now: UseNow; input: UseInput; roll: (sides: number) => number; L: number };
type Ran = Partial<Omit<UseOutcome, "action" | "name">> & { line: string };

interface ActionDef {
  id: string;
  name: string;
  feature: string;
  has: (s: ClassState, L: number) => boolean;
  /** What it always takes. A use that takes an amount the player names says so in `run`. */
  cost?: { id: string; by: number };
  says: (s: ClassState, L: number) => string;
  asks?: (s: ClassState, now: UseNow, L: number) => Ask[];
  /** Why it cannot be used now, beyond what it costs. */
  blocked?: (s: ClassState, now: UseNow, L: number) => string;
  run: (r: Run) => Ran | { problem: string };
}

const signed = (x: number): string => (x < 0 ? `\u2212 ${Math.abs(x)}` : `+ ${x}`);
const sumOf = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
const rollMany = (roll: (sides: number) => number, count: number, sides: number): number[] => Array.from({ length: count }, () => roll(sides));
const diceWords = (dice: readonly number[], sides: number, plus = 0): string =>
  `${dice.length}d${sides}${plus === 0 ? "" : ` ${signed(plus)}`}: ${dice.join(" + ")}${plus === 0 ? "" : ` ${signed(plus)}`}${dice.length > 1 || plus !== 0 ? ` = ${sumOf(dice) + plus}` : ""}`;
const personOf = (now: UseNow, id: number | undefined): UsePerson | undefined => now.people.find((p) => p.personId === id);
const whom = (now: UseNow, p: UsePerson): string => (p.personId === now.personId ? "themself" : p.name);
/** The spell save DC of a class's Spellcasting: 8 plus the ability's modifier plus the Proficiency Bonus. */
const saveDc = (s: ClassState, a: Ability): number => 8 + mod(s, a) + s.proficiency;
const spentSlots = (now: UseNow, pact: boolean): { level: number; spent: number }[] => now.slots.filter((x) => x.pact === pact && x.of > x.left).map((x) => ({ level: x.level, spent: x.of - x.left }));
const openSlots = (now: UseNow): { id: string; name: string }[] =>
  now.slots.filter((x) => x.left > 0).map((x) => ({ id: `${x.pact ? "pact" : "slot"}-${x.level}`, name: `Level ${x.level}${x.pact ? " (Pact Magic)" : ""}: ${x.left} left` }));
/** Reads "slot-2" or "pact-3" as the form sent it, and only a slot they still have. */
const slotChosen = (now: UseNow, choice: string | undefined): { level: number; pact: boolean } | null => {
  const m = /^(slot|pact)-(\d)$/.exec(choice ?? "");
  if (!m) return null;
  const found = now.slots.find((x) => x.level === Number(m[2]) && x.pact === (m[1] === "pact") && x.left > 0);
  return found ? { level: found.level, pact: found.pact } : null;
};
const slotLine = (c: { level: number; pact: boolean }, by: number): { level: number; by: number; pact?: true } => ({ level: c.level, by, ...(c.pact ? { pact: true as const } : {}) });

const is = (key: ClassKey, from = 1) => (s: ClassState, L: number): boolean => classKeyOf(s.cls) === key && L >= from;
const subOf = (key: ClassKey, from = SUBCLASS_LEVEL) => (s: ClassState, L: number): boolean => classKeyOf(s.cls) === key && hasSub(s) && L >= from;

/** A reaction that takes some of a hit back: Deflect Attacks, Slow Fall, Uncanny Dodge. */
const hitAsk = (now: UseNow, label: string): Ask[] => [{ kind: "amount", label, min: 1, max: 999, start: now.lastHit }];

const ACTIONS: readonly ActionDef[] = [
  // ---- Barbarian
  {
    id: "rage",
    name: "Rage",
    feature: "Rage",
    has: is("barbarian"),
    cost: { id: "rage", by: 1 },
    says: (_s, L) => `A Bonus Action, with no Heavy armor on. Until it ends: half damage from Bludgeoning, Piercing and Slashing, ${signed(rageDamage(L)).replace(" ", "")} damage on a hit made with Strength, and Advantage on Strength checks and saving throws. No spells, and no Concentration.`,
    blocked: (_s, now) => (now.on.includes("rage") ? "They are raging already." : ""),
    run: ({ now }) => ({ on: "rage", line: `${now.who} enters a Rage.`, notes: ["It ends with the fight, a rest or a new scene, or when you end it. The book ends it sooner if a round goes by in which they neither attack, force a saving throw nor spend a Bonus Action on it: that is yours to call."] }),
  },
  {
    id: "rage-end",
    name: "End the Rage",
    feature: "Rage",
    has: is("barbarian"),
    says: () => "The Rage ends now.",
    blocked: (_s, now) => (now.on.includes("rage") ? "" : "They are not raging."),
    run: ({ now }) => ({ off: "rage", line: `${now.who}'s Rage ends.` }),
  },
  // ---- Bard
  {
    id: "bardic-inspiration",
    name: "Give Bardic Inspiration",
    feature: "Bardic Inspiration",
    has: is("bard"),
    cost: { id: "bardic-inspiration", by: 1 },
    says: (_s, L) => `A Bonus Action: another creature within 60 feet who can see or hear them gains a Bardic Inspiration die, a d${bardicDie(L)}. Within the hour they can add it to one d20 roll of theirs that failed. A creature holds only one at a time.`,
    asks: () => [{ kind: "target", label: "Who is inspired", self: false, others: true }],
    run: ({ now, input, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId) return { problem: "Say who is inspired: someone other than themself." };
      return { line: `${now.who} inspires ${p.name}: for the next hour ${p.name} can add a Bardic Inspiration die to one d20 roll of theirs that fails.`, notes: [`${p.name} holds a d${bardicDie(L)}. Roll it here, with "Roll a Bardic Inspiration die", when they use it.`] };
    },
  },
  {
    id: "inspiration-die",
    name: "Roll a Bardic Inspiration die",
    feature: "Bardic Inspiration",
    has: is("bard"),
    says: (_s, L) => `Whoever holds a die of theirs rolls the d${bardicDie(L)} and adds it to the d20 roll that failed. It costs nothing more: the use was spent when the die was given.`,
    run: ({ now, roll, L }) => {
      const d = roll(bardicDie(L));
      return { dice: [d], sides: bardicDie(L), total: d, line: `A Bardic Inspiration die given by ${now.who} is rolled: ${d} is added to the roll that failed.`, notes: [`1d${bardicDie(L)}: ${d}. If that reaches the number the roll needed, it succeeds after all.`] };
    },
  },
  {
    id: "cutting-words",
    name: "Cutting Words",
    feature: "Cutting Words",
    has: subOf("bard"),
    cost: { id: "bardic-inspiration", by: 1 },
    says: (_s, L) => `A Reaction when a creature within 60 feet rolls damage, or succeeds on a check or an attack roll: the d${bardicDie(L)} is rolled and comes off that roll.`,
    run: ({ now, roll, L }) => {
      const d = roll(bardicDie(L));
      return { dice: [d], sides: bardicDie(L), total: d, line: `${now.who} uses Cutting Words on the roll just made: ${d} is taken off it.`, notes: [`1d${bardicDie(L)}: ${d}. If that takes a check or an attack below what it needed, it fails after all; off damage, it is that much less.`] };
    },
  },
  {
    id: "font-of-inspiration",
    name: "A spell slot for Bardic Inspiration",
    feature: "Font of Inspiration",
    has: is("bard", 5),
    says: () => "Spends a spell slot of any level, with no action, to get one spent use of Bardic Inspiration back.",
    asks: (_s, now) => [{ kind: "choice", label: "The spell slot spent", options: openSlots(now) }],
    blocked: (s, now) => ((now.left["bardic-inspiration"] ?? 0) >= Math.max(1, mod(s, "cha")) ? "No use of Bardic Inspiration is spent." : now.slots.every((x) => x.left === 0) ? "They have no spell slot left." : ""),
    run: ({ now, input }) => {
      const c = slotChosen(now, input.choice);
      if (!c) return { problem: "Say which spell slot is spent: one they still have." };
      return { spent: [{ id: "bardic-inspiration", by: -1 }], slots: [slotLine(c, 1)], line: `${now.who} draws on their magic for fresh inspiration.`, notes: [`A level ${c.level} spell slot is spent, and one use of Bardic Inspiration is back.`] };
    },
  },
  // ---- Cleric
  {
    id: "divine-spark-heal",
    name: "Divine Spark: heal",
    feature: "Channel Divinity",
    has: is("cleric", 2),
    cost: { id: "channel-divinity", by: 1 },
    says: (s, L) => `A Magic action: another creature within 30 feet regains ${sparkDice(L)}d8 ${signed(mod(s, "wis"))} Hit Points.`,
    asks: () => [{ kind: "target", label: "Who is healed", self: false, others: true }],
    run: ({ s, now, input, roll, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId) return { problem: "Divine Spark is pointed at another creature. Say who." };
      if (p.dead) return { problem: `${p.name} is dead, and Divine Spark does not mend that.` };
      const dice = rollMany(roll, sparkDice(L), 8);
      const total = Math.max(0, sumOf(dice) + mod(s, "wis"));
      if (total < 1) return { dice, sides: 8, plus: mod(s, "wis"), total, line: `${now.who} points their Holy Symbol at ${p.name}, and the spark is too faint to mend anything.`, notes: [diceWords(dice, 8, mod(s, "wis"))] };
      return { dice, sides: 8, plus: mod(s, "wis"), total, effects: [{ type: "heal", target: p.personId, amount: total }], line: `${now.who} points their Holy Symbol at ${p.name}, and a Divine Spark mends them.`, notes: [diceWords(dice, 8, mod(s, "wis"))] };
    },
  },
  {
    id: "divine-spark-harm",
    name: "Divine Spark: harm",
    feature: "Channel Divinity",
    has: is("cleric", 2),
    cost: { id: "channel-divinity", by: 1 },
    says: (s, L) => `A Magic action: another creature within 30 feet makes a Constitution saving throw against DC ${saveDc(s, "wis")}. It takes ${sparkDice(L)}d8 ${signed(mod(s, "wis"))} Necrotic or Radiant damage, or half on a success.`,
    asks: () => [
      { kind: "target", label: "Who is harmed", self: false, others: true },
      { kind: "choice", label: "The damage", options: [{ id: "Radiant", name: "Radiant" }, { id: "Necrotic", name: "Necrotic" }] },
    ],
    run: ({ s, now, input, roll, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId) return { problem: "Divine Spark is pointed at another creature. Say who." };
      if (p.dead) return { problem: `${p.name} is dead.` };
      const kind: DamageType = input.choice === "Necrotic" ? "Necrotic" : "Radiant";
      const dice = rollMany(roll, sparkDice(L), 8);
      const total = Math.max(0, sumOf(dice) + mod(s, "wis"));
      return {
        dice,
        sides: 8,
        plus: mod(s, "wis"),
        total,
        saves: [{ target: p.personId, ability: "con", dc: saveDc(s, "wis"), fail: "takes the full force of it", pass: "takes half of it", ...(total > 0 ? { damage: { amount: total, kind, onPass: "half" as const } } : {}) }],
        line: `${now.who} points their Holy Symbol at ${p.name}, and a Divine Spark sears them.`,
        notes: [diceWords(dice, 8, mod(s, "wis"))],
      };
    },
  },
  {
    id: "turn-undead",
    name: "Turn Undead",
    feature: "Channel Divinity",
    has: is("cleric", 2),
    cost: { id: "channel-divinity", by: 1 },
    says: (s, L) =>
      `A Magic action: each Undead they choose within 30 feet makes a Wisdom saving throw against DC ${saveDc(s, "wis")}. One that fails is Frightened and Incapacitated for a minute and flees, until it takes damage.${L >= 5 ? ` Sear Undead: each that fails also takes ${Math.max(1, mod(s, "wis"))}d8 Radiant damage.` : ""}`,
    asks: () => [{ kind: "targets", label: "The Undead turned" }],
    run: ({ s, now, input, roll, L }) => {
      const targets = (input.targets ?? []).map((id) => personOf(now, id)).filter((p): p is UsePerson => !!p && p.personId !== now.personId && !p.dead);
      const sear = L >= 5 ? rollMany(roll, Math.max(1, mod(s, "wis")), 8) : [];
      const fail = "is turned: Frightened and Incapacitated for a minute, fleeing as far as it can, until it takes damage";
      return {
        ...(sear.length > 0 ? { dice: sear, sides: 8, total: sumOf(sear) } : {}),
        saves: targets.map((p) => ({ target: p.personId, ability: "wis" as const, dc: saveDc(s, "wis"), fail, pass: "stands its ground", ...(sear.length > 0 ? { damage: { amount: sumOf(sear), kind: "Radiant" as const, onPass: "none" as const } } : {}) })),
        line: `${now.who} presents their Holy Symbol and censures the Undead.`,
        notes: [
          ...(sear.length > 0 ? [`Sear Undead, ${diceWords(sear, 8)} Radiant damage to each that fails.`] : []),
          targets.length === 0 ? `No one was named. Each Undead they choose makes a Wisdom saving throw against DC ${saveDc(s, "wis")}: roll it under Roll.` : "Give each one that failed the Frightened and Incapacitated cards. Damage ends it for that one.",
        ],
      };
    },
  },
  {
    id: "preserve-life",
    name: "Preserve Life",
    feature: "Preserve Life",
    has: subOf("cleric"),
    cost: { id: "channel-divinity", by: 1 },
    says: (_s, L) => `A Magic action: ${5 * L} Hit Points, shared among Bloodied creatures within 30 feet, themself included. None of them is brought above half their Hit Point maximum.`,
    asks: (_s, _now, L) => [{ kind: "share", label: "Hit Points for each", total: 5 * L }],
    run: ({ now, input, L }) => {
      const given = (input.share ?? []).filter((x) => x.amount > 0);
      if (given.length === 0) return { problem: "Say who is healed, and by how much." };
      if (sumOf(given.map((x) => x.amount)) > 5 * L) return { problem: `Preserve Life has ${5 * L} Hit Points to share, and ${sumOf(given.map((x) => x.amount))} were given.` };
      const effects: UseOutcome["effects"] = [];
      for (const g of given) {
        const p = personOf(now, g.personId);
        if (!p || p.dead) return { problem: "Preserve Life heals those in the scene who are alive." };
        const half = Math.floor(p.max / 2);
        if (p.hp > half) return { problem: `${p.name} is not Bloodied: Preserve Life is for those at half their Hit Points or fewer.` };
        if (p.hp + g.amount > half) return { problem: `Preserve Life brings no one above half their Hit Point maximum: ${p.name} can take ${half - p.hp} at most.` };
        effects.push({ type: "heal", target: p.personId, amount: g.amount });
      }
      return { effects, line: `${now.who} presents their Holy Symbol, and healing flows to the badly hurt.` };
    },
  },
  // ---- Druid
  {
    id: "wild-shape",
    name: "Wild Shape",
    feature: "Wild Shape",
    has: is("druid", 2),
    cost: { id: "wild-shape", by: 1 },
    says: (_s, L) => `A Bonus Action: they take the form of a Beast they know, for up to ${Math.max(1, Math.floor(L / 2))} ${Math.floor(L / 2) > 1 ? "hours" : "hour"}, and gain ${L} Temporary Hit Points. The Beast's numbers are in its stat block; they keep their own Hit Points, and cannot cast spells in the form.`,
    asks: () => [{ kind: "text", label: "The Beast" }],
    run: ({ now, input, L }) => {
      const beast = (input.text ?? "").trim().slice(0, 60);
      if (!beast) return { problem: "Say which Beast they become." };
      return { on: "wild-shape", what: beast, effects: [{ type: "temp", target: now.personId, amount: L }], line: `${now.who} takes the shape of a Beast: ${beast}.`, notes: ["Its attacks, Armor Class and Speed are in its stat block in the rule book: put them on the sheet by hand if you want the app to roll them."] };
    },
  },
  {
    id: "wild-shape-end",
    name: "Leave the Beast's form",
    feature: "Wild Shape",
    has: is("druid", 2),
    says: () => "A Bonus Action: they are themself again.",
    blocked: (_s, now) => (now.on.includes("wild-shape") ? "" : "They are in no Beast's form."),
    run: ({ now }) => ({ off: "wild-shape", line: `${now.who} returns to their own shape.` }),
  },
  {
    id: "wild-companion",
    name: "Wild Companion",
    feature: "Wild Companion",
    has: is("druid", 2),
    cost: { id: "wild-shape", by: 1 },
    says: () => "A Magic action: Find Familiar is cast without its Material components. The familiar is Fey, and is gone after a Long Rest.",
    run: ({ now }) => ({ line: `${now.who} calls a nature spirit to them, and it takes an animal's form as their familiar.` }),
  },
  {
    id: "wild-resurgence-shape",
    name: "A spell slot for Wild Shape",
    feature: "Wild Resurgence",
    has: is("druid", 5),
    says: () => "With no use of Wild Shape left: a spell slot of any level is spent, with no action, for one use.",
    asks: (_s, now) => [{ kind: "choice", label: "The spell slot spent", options: openSlots(now) }],
    blocked: (_s, now) => ((now.left["wild-shape"] ?? 0) > 0 ? "They still have a use of Wild Shape." : now.slots.every((x) => x.left === 0) ? "They have no spell slot left." : ""),
    run: ({ now, input }) => {
      const c = slotChosen(now, input.choice);
      if (!c) return { problem: "Say which spell slot is spent: one they still have." };
      return { spent: [{ id: "wild-shape", by: -1 }], slots: [slotLine(c, 1)], line: `${now.who} turns their magic inward, towards the wild.`, notes: [`A level ${c.level} spell slot is spent, and one use of Wild Shape is back.`] };
    },
  },
  {
    id: "wild-resurgence-slot",
    name: "Wild Shape for a spell slot",
    feature: "Wild Resurgence",
    has: is("druid", 5),
    says: () => "A use of Wild Shape is spent, with no action, for a level 1 spell slot. Once before a Long Rest.",
    blocked: (_s, now) => ((now.left["wild-resurgence"] ?? 0) < 1 ? "Done once already. It comes back with a Long Rest." : (now.left["wild-shape"] ?? 0) < 1 ? "They have no use of Wild Shape left." : ""),
    run: ({ now }) => ({
      spent: [
        { id: "wild-shape", by: 1 },
        { id: "wild-resurgence", by: 1 },
      ],
      slots: [{ level: 1, by: -1 }],
      line: `${now.who} gives up a shape for a spell.`,
      notes: ["A use of Wild Shape is spent, and they have one more level 1 spell slot."],
    }),
  },
  {
    id: "lands-aid",
    name: "Land's Aid",
    feature: "Land's Aid",
    has: subOf("druid"),
    cost: { id: "wild-shape", by: 1 },
    says: (s, L) => `A Magic action, at a point within 60 feet: one creature there regains ${landDice(L)}d6 Hit Points, and each creature they choose there makes a Constitution saving throw against DC ${saveDc(s, "wis")}, taking ${landDice(L)}d6 Necrotic damage or half.`,
    asks: () => [
      { kind: "target", label: "Who the flowers heal", self: true, others: true },
      { kind: "targets", label: "Who the thorns catch" },
    ],
    run: ({ s, now, input, roll, L }) => {
      const healed = personOf(now, input.target);
      const caught = (input.targets ?? []).map((id) => personOf(now, id)).filter((p): p is UsePerson => !!p && !p.dead);
      if (!healed && caught.length === 0) return { problem: "Say who the flowers heal, who the thorns catch, or both." };
      if (healed?.dead) return { problem: `${healed.name} is dead.` };
      const heal = rollMany(roll, landDice(L), 6);
      const harm = rollMany(roll, landDice(L), 6);
      return {
        dice: heal,
        sides: 6,
        total: sumOf(heal),
        effects: healed ? [{ type: "heal", target: healed.personId, amount: sumOf(heal) }] : [],
        saves: caught.map((p) => ({ target: p.personId, ability: "con" as const, dc: saveDc(s, "wis"), fail: "is torn by the thorns", pass: "is only grazed by the thorns", damage: { amount: sumOf(harm), kind: "Necrotic" as const, onPass: "half" as const } })),
        line: `${now.who} calls on the land: flowers and thorns burst from the ground for a moment.`,
        notes: [...(healed ? [`Healing, ${diceWords(heal, 6)}.`] : []), ...(caught.length > 0 ? [`Necrotic damage, ${diceWords(harm, 6)}.`] : [])],
      };
    },
  },
  // ---- Fighter
  {
    id: "second-wind",
    name: "Second Wind",
    feature: "Second Wind",
    has: is("fighter"),
    cost: { id: "second-wind", by: 1 },
    says: (_s, L) => `A Bonus Action: they regain 1d10 ${signed(L)} Hit Points.${L >= 5 ? " Tactical Shift: they can also move up to half their Speed without provoking Opportunity Attacks." : ""}`,
    run: ({ now, roll, L }) => {
      const d = roll(10);
      return { dice: [d], sides: 10, plus: L, total: d + L, effects: [{ type: "heal", target: now.personId, amount: d + L }], line: `${now.who} draws on a Second Wind.${L >= 5 ? ` ${now.who} can move up to half their Speed as they do, without provoking Opportunity Attacks.` : ""}`, notes: [diceWords([d], 10, L)] };
    },
  },
  {
    id: "tactical-mind",
    name: "Tactical Mind",
    feature: "Tactical Mind",
    has: is("fighter", 2),
    says: () => "After an ability check of theirs fails: 1d10 is added to it. A use of Second Wind is spent only if that makes the check succeed.",
    asks: () => [{ kind: "amount", label: "How far short the check fell", min: 1, max: 30, start: 1 }],
    blocked: (_s, now) => ((now.left["second-wind"] ?? 0) < 1 ? "It takes a use of Second Wind, and none is left." : ""),
    run: ({ now, input, roll }) => {
      const short = input.amount ?? 0;
      if (!(short >= 1 && short <= 30)) return { problem: "Say how far short of its DC the check fell: a number from 1 to 30." };
      const d = roll(10);
      const made = d >= short;
      return {
        dice: [d],
        sides: 10,
        total: d,
        spent: made ? [{ id: "second-wind", by: 1 }] : [],
        line: made ? `${now.who} thinks it through again (Tactical Mind), and the check that failed succeeds after all.` : `${now.who} thinks it through again (Tactical Mind), and the check still fails.`,
        notes: [`1d10: ${d}, and the check was ${short} short. ${made ? "It succeeds, and a use of Second Wind is spent." : "It still fails, so no use of Second Wind is spent."}`],
      };
    },
  },
  {
    id: "action-surge",
    name: "Action Surge",
    feature: "Action Surge",
    has: is("fighter", 2),
    cost: { id: "action-surge", by: 1 },
    says: () => "On their turn: one more action, any but the Magic action. Take it next.",
    run: ({ now }) => ({ line: `${now.who} pushes past their limits (Action Surge) and acts once more on this turn.` }),
  },
  // ---- Monk
  {
    id: "flurry-of-blows",
    name: "Flurry of Blows",
    feature: "Monk's Focus",
    has: is("monk", 2),
    cost: { id: "focus", by: 1 },
    says: () => "A Bonus Action: two Unarmed Strikes. Roll each under Attack.",
    run: ({ s, now }) => ({ line: `${now.who} spends their focus on a Flurry of Blows: two Unarmed Strikes, one after the other.`, notes: ["Roll the two Unarmed Strikes under Attack.", ...(hasSub(s) ? [`Open Hand Technique: each one that hits can Addle, Push (Strength saving throw, DC ${saveDc(s, "wis")}) or Topple (Dexterity saving throw, DC ${saveDc(s, "wis")}).`] : [])] }),
  },
  {
    id: "patient-defense",
    name: "Patient Defense",
    feature: "Monk's Focus",
    has: is("monk", 2),
    cost: { id: "focus", by: 1 },
    says: () => "A Bonus Action: both the Disengage and the Dodge action. Disengage alone costs nothing and needs no button.",
    run: ({ now }) => ({ line: `${now.who} spends their focus on Patient Defense: they Disengage and Dodge. Until their next turn attacks against them have Disadvantage, and their moving provokes no Opportunity Attack.`, notes: ["Tick Disadvantage on attacks made against them until their next turn."] }),
  },
  {
    id: "step-of-the-wind",
    name: "Step of the Wind",
    feature: "Monk's Focus",
    has: is("monk", 2),
    cost: { id: "focus", by: 1 },
    says: () => "A Bonus Action: both the Disengage and the Dash action, and their jump distance is doubled for the turn. Dash alone costs nothing and needs no button.",
    run: ({ now }) => ({ line: `${now.who} spends their focus on Step of the Wind: they Disengage and Dash, and leap twice as far this turn.` }),
  },
  {
    id: "uncanny-metabolism",
    name: "Uncanny Metabolism",
    feature: "Uncanny Metabolism",
    has: is("monk", 2),
    cost: { id: "uncanny-metabolism", by: 1 },
    says: (_s, L) => `When Initiative is rolled: every spent Focus Point comes back, and they regain 1d${martialDie(L)} ${signed(L)} Hit Points.`,
    run: ({ now, roll, L }) => {
      const d = roll(martialDie(L));
      const back = at(CLASS_COLUMNS.focus, L) - (now.left.focus ?? 0);
      return {
        dice: [d],
        sides: martialDie(L),
        plus: L,
        total: d + L,
        spent: [
          { id: "uncanny-metabolism", by: 1 },
          { id: "focus", by: -back },
        ],
        effects: [{ type: "heal", target: now.personId, amount: d + L }],
        line: `${now.who} steadies their breath as the fight begins (Uncanny Metabolism).`,
        notes: [diceWords([d], martialDie(L), L), `Focus Points: ${back > 0 ? `${back} back, all ${at(CLASS_COLUMNS.focus, L)} to spend` : "none was spent"}.`],
      };
    },
  },
  {
    id: "deflect-attacks",
    name: "Deflect Attacks",
    feature: "Deflect Attacks",
    has: is("monk", 3),
    says: (s, L) => `A Reaction to a hit with Bludgeoning, Piercing or Slashing damage in it: 1d10 ${signed(mod(s, "dex") + L)} of its damage is given back.`,
    asks: (_s, now) => hitAsk(now, "The damage the hit dealt"),
    run: ({ s, now, input, roll, L }) => {
      const hit = input.amount ?? 0;
      if (!(hit >= 1)) return { problem: "Say how much damage the hit dealt." };
      const d = roll(10);
      const plus = mod(s, "dex") + L;
      const off = Math.min(hit, Math.max(0, d + plus));
      return {
        dice: [d],
        sides: 10,
        plus,
        total: d + plus,
        effects: off > 0 ? [{ type: "back", target: now.personId, amount: off }] : [],
        line: `${now.who} deflects the blow${off >= hit ? ", and it does them no harm at all" : ", and it does less harm than it seemed"}.`,
        notes: [diceWords([d], 10, plus), `${off} of the hit's ${hit} damage is given back.${off >= hit ? " The whole of it: a Focus Point can turn it on someone else, with Redirect the blow." : ""}`],
      };
    },
  },
  {
    id: "deflect-redirect",
    name: "Redirect the blow",
    feature: "Deflect Attacks",
    has: is("monk", 3),
    cost: { id: "focus", by: 1 },
    says: (s, L) => `After Deflect Attacks took a hit down to nothing: a creature within 5 feet (60 feet for a ranged attack) makes a Dexterity saving throw against DC ${saveDc(s, "wis")}, or takes 2d${martialDie(L)} ${signed(mod(s, "dex"))} damage of the attack's own type.`,
    asks: () => [
      { kind: "target", label: "Who it is turned on", self: false, others: true },
      { kind: "choice", label: "The attack's damage", options: [{ id: "Bludgeoning", name: "Bludgeoning" }, { id: "Piercing", name: "Piercing" }, { id: "Slashing", name: "Slashing" }] },
    ],
    run: ({ s, now, input, roll, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who the blow is turned on: someone else in the scene." };
      const kind: DamageType = input.choice === "Piercing" ? "Piercing" : input.choice === "Slashing" ? "Slashing" : "Bludgeoning";
      const dice = rollMany(roll, 2, martialDie(L));
      const total = Math.max(0, sumOf(dice) + mod(s, "dex"));
      return {
        dice,
        sides: martialDie(L),
        plus: mod(s, "dex"),
        total,
        saves: [{ target: p.personId, ability: "dex", dc: saveDc(s, "wis"), fail: "is struck by it", pass: "gets out of its way", ...(total > 0 ? { damage: { amount: total, kind, onPass: "none" as const } } : {}) }],
        line: `${now.who} turns the force of the blow on ${p.name}.`,
        notes: [diceWords(dice, martialDie(L), mod(s, "dex"))],
      };
    },
  },
  {
    id: "slow-fall",
    name: "Slow Fall",
    feature: "Slow Fall",
    has: is("monk", 4),
    says: (_s, L) => `A Reaction to a fall: ${5 * L} of its damage is given back.`,
    asks: (_s, now) => hitAsk(now, "The damage the fall dealt"),
    run: ({ now, input, L }) => {
      const hit = input.amount ?? 0;
      if (!(hit >= 1)) return { problem: "Say how much damage the fall dealt." };
      const off = Math.min(hit, 5 * L);
      return { effects: [{ type: "back", target: now.personId, amount: off }], line: `${now.who} slows their fall${off >= hit ? " and lands unhurt" : " and lands less hard than they might have"}.`, notes: [`${off} of the fall's ${hit} damage is given back.`] };
    },
  },
  {
    id: "stunning-strike",
    name: "Stunning Strike",
    feature: "Stunning Strike",
    has: is("monk", 5),
    cost: { id: "focus", by: 1 },
    says: (s) => `Once a turn, after a hit with a Monk weapon or an Unarmed Strike: the target makes a Constitution saving throw against DC ${saveDc(s, "wis")}. Failed, it is Stunned until the start of their next turn. Succeeded, its Speed is halved and the next attack against it has Advantage.`,
    asks: () => [{ kind: "target", label: "Who was hit", self: false, others: true }],
    run: ({ s, now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who was hit: someone else in the scene." };
      return {
        saves: [{ target: p.personId, ability: "con", dc: saveDc(s, "wis"), fail: `is Stunned until the start of ${now.who}'s next turn`, pass: `keeps its feet, but its Speed is halved until the start of ${now.who}'s next turn, and the next attack against it before then has Advantage` }],
        line: `${now.who} follows the hit on ${p.name} with a Stunning Strike.`,
        notes: ["If it failed, give it the Stunned card until the start of their next turn. If it succeeded, tick Advantage on the next attack against it."],
      };
    },
  },
  // ---- Paladin
  {
    id: "lay-on-hands",
    name: "Lay On Hands",
    feature: "Lay On Hands",
    has: is("paladin"),
    says: () => "A Bonus Action: a creature they touch, or themself, regains as many Hit Points as they give from the pool.",
    asks: (_s, now) => [
      { kind: "target", label: "Who is touched", self: true, others: true },
      { kind: "amount", label: "Hit Points given", min: 1, max: Math.max(1, now.left["lay-on-hands"] ?? 0), start: Math.min(5, Math.max(1, now.left["lay-on-hands"] ?? 0)) },
    ],
    blocked: (_s, now) => ((now.left["lay-on-hands"] ?? 0) < 1 ? "The pool is empty. It fills again with a Long Rest." : ""),
    run: ({ now, input }) => {
      const p = personOf(now, input.target);
      const amount = input.amount ?? 0;
      const pool = now.left["lay-on-hands"] ?? 0;
      if (!p) return { problem: "Say who is touched." };
      if (p.dead) return { problem: `${p.name} is dead, and Lay On Hands does not mend that.` };
      if (!(amount >= 1 && amount <= pool)) return { problem: `The pool holds ${pool}. Give from 1 to ${pool} Hit Points.` };
      return { spent: [{ id: "lay-on-hands", by: amount }], effects: [{ type: "heal", target: p.personId, amount }], line: `${now.who} lays their hands on ${whom(now, p)}.`, notes: [`${amount} from the pool, ${pool - amount} left in it.`] };
    },
  },
  {
    id: "lay-on-hands-poison",
    name: "Lay On Hands: end Poisoned",
    feature: "Lay On Hands",
    has: is("paladin"),
    cost: { id: "lay-on-hands", by: 5 },
    says: () => "A Bonus Action: 5 Hit Points of the pool end the Poisoned condition on a creature they touch. No Hit Points are regained by those.",
    asks: () => [{ kind: "target", label: "Who is touched", self: true, others: true }],
    run: ({ now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.dead) return { problem: "Say who is touched: someone in the scene who is alive." };
      return { line: `${now.who} lays their hands on ${whom(now, p)} and draws the poison out: ${p.personId === now.personId ? "they are" : `${p.name} is`} no longer Poisoned.`, notes: ["Take the Poisoned card off them."] };
    },
  },
  {
    id: "divine-sense",
    name: "Divine Sense",
    feature: "Channel Divinity",
    has: is("paladin", 3),
    cost: { id: "channel-divinity", by: 1 },
    says: () => "A Bonus Action: for 10 minutes they know where every Celestial, Fiend and Undead within 60 feet is, and what kind it is, and whether a place or a thing there is consecrated or desecrated.",
    run: ({ now }) => ({ line: `${now.who} opens their awareness (Divine Sense): for the next 10 minutes they know where any Celestial, Fiend or Undead within 60 feet is and what kind of creature it is, and sense any place or object there that is consecrated or desecrated. Tell them what they sense.` }),
  },
  {
    id: "sacred-weapon",
    name: "Sacred Weapon",
    feature: "Sacred Weapon",
    has: subOf("paladin"),
    cost: { id: "channel-divinity", by: 1 },
    says: (s) => `With the Attack action: a Melee weapon they hold shines for 10 minutes. They add ${signed(Math.max(1, mod(s, "cha")))} to attack rolls with it, and its hits can deal Radiant damage.`,
    run: ({ now }) => ({ on: "sacred-weapon", line: `${now.who} imbues their weapon with holy power (Sacred Weapon): it shines with bright light for 20 feet around.`, notes: ["While it lasts, the attack has a tick that adds their Charisma modifier. It ends with a rest or a new scene, or when you end it."] }),
  },
  {
    id: "sacred-weapon-end",
    name: "End Sacred Weapon",
    feature: "Sacred Weapon",
    has: subOf("paladin"),
    says: () => "The weapon's light goes out, with no action.",
    blocked: (_s, now) => (now.on.includes("sacred-weapon") ? "" : "No weapon of theirs is imbued."),
    run: ({ now }) => ({ off: "sacred-weapon", line: `The holy light on ${now.who}'s weapon goes out.` }),
  },
  // ---- Rogue
  {
    id: "uncanny-dodge",
    name: "Uncanny Dodge",
    feature: "Uncanny Dodge",
    has: is("rogue", 5),
    says: () => "A Reaction to a hit by an attacker they can see: half of its damage is given back.",
    asks: (_s, now) => hitAsk(now, "The damage the hit dealt"),
    run: ({ now, input }) => {
      const hit = input.amount ?? 0;
      if (!(hit >= 1)) return { problem: "Say how much damage the hit dealt." };
      const off = hit - Math.floor(hit / 2);
      return { effects: [{ type: "back", target: now.personId, amount: off }], line: `${now.who} twists away from the worst of the blow, and it does less harm than it seemed.`, notes: [`Half of the hit's ${hit} damage, rounded down, stands: ${off} is given back.`] };
    },
  },
  // ---- Sorcerer
  {
    id: "innate-sorcery",
    name: "Innate Sorcery",
    feature: "Innate Sorcery",
    has: is("sorcerer"),
    cost: { id: "innate-sorcery", by: 1 },
    says: () => "A Bonus Action, for a minute: the spell save DC of their Sorcerer spells is 1 higher, and their spell attacks have Advantage.",
    blocked: (_s, now) => (now.on.includes("innate-sorcery") ? "It is on already." : ""),
    run: ({ now }) => ({ on: "innate-sorcery", line: `${now.who} lets the magic in their blood loose (Innate Sorcery).`, notes: ["It lasts a minute: the app ends it with the fight, a rest or a new scene, or when you end it."] }),
  },
  {
    id: "innate-sorcery-end",
    name: "End Innate Sorcery",
    feature: "Innate Sorcery",
    has: is("sorcerer"),
    says: () => "The minute is over.",
    blocked: (_s, now) => (now.on.includes("innate-sorcery") ? "" : "It is not on."),
    run: ({ now }) => ({ off: "innate-sorcery", line: `The surge of ${now.who}'s Innate Sorcery fades.` }),
  },
  {
    id: "slot-to-points",
    name: "A spell slot into Sorcery Points",
    feature: "Font of Magic",
    has: is("sorcerer", 2),
    says: () => "With no action: a spell slot is spent for as many Sorcery Points as its level. They never hold more points than their level gives.",
    asks: (_s, now) => [{ kind: "choice", label: "The spell slot spent", options: openSlots(now) }],
    blocked: (_s, now, L) => ((now.left["sorcery-points"] ?? 0) >= at(CLASS_COLUMNS.sorceryPoints, L) ? "They hold all the Sorcery Points their level gives." : now.slots.every((x) => x.left === 0) ? "They have no spell slot left." : ""),
    run: ({ now, input, L }) => {
      const c = slotChosen(now, input.choice);
      if (!c) return { problem: "Say which spell slot is spent: one they still have." };
      const room = at(CLASS_COLUMNS.sorceryPoints, L) - (now.left["sorcery-points"] ?? 0);
      const gained = Math.min(c.level, room);
      return { spent: [{ id: "sorcery-points", by: -gained }], slots: [slotLine(c, 1)], line: `${now.who} burns a spell down into raw magic.`, notes: [`A level ${c.level} spell slot is spent for ${gained} Sorcery ${gained === 1 ? "Point" : "Points"}${gained < c.level ? ": they can hold no more" : ""}.`] };
    },
  },
  {
    id: "points-to-slot",
    name: "Sorcery Points into a spell slot",
    feature: "Font of Magic",
    has: is("sorcerer", 2),
    says: (_s, L) => `A Bonus Action: ${SLOT_PRICES.filter((p) => p.from <= L).map((p) => `${p.cost} points for a level ${p.level} slot`).join(", ")}. A slot made this way is gone after a Long Rest.`,
    asks: (_s, now, L) => [{ kind: "choice", label: "The spell slot made", options: SLOT_PRICES.filter((p) => p.from <= L && p.cost <= (now.left["sorcery-points"] ?? 0)).map((p) => ({ id: String(p.level), name: `Level ${p.level}, for ${p.cost} points` })) }],
    blocked: (_s, now) => ((now.left["sorcery-points"] ?? 0) < (SLOT_PRICES[0]?.cost ?? 2) ? "It takes at least 2 Sorcery Points." : ""),
    run: ({ now, input, L }) => {
      const price = SLOT_PRICES.find((p) => String(p.level) === input.choice && p.from <= L);
      if (!price) return { problem: "Say which level of spell slot is made: one their level allows." };
      if (price.cost > (now.left["sorcery-points"] ?? 0)) return { problem: `A level ${price.level} slot costs ${price.cost} Sorcery Points, and they have ${now.left["sorcery-points"] ?? 0}.` };
      return { spent: [{ id: "sorcery-points", by: price.cost }], slots: [{ level: price.level, by: -1 }], line: `${now.who} shapes raw magic into a spell held ready.`, notes: [`${price.cost} Sorcery Points are spent, and they have one more level ${price.level} spell slot until a Long Rest.`] };
    },
  },
  {
    id: "metamagic",
    name: "Metamagic",
    feature: "Metamagic",
    has: is("sorcerer", 2),
    says: () => "As a spell is cast: one of their options changes it, for its price in Sorcery Points. Use it here, then cast the spell.",
    asks: (s, now) => [{ kind: "choice", label: "The option", options: metamagicOf(s).filter((m) => m.cost <= (now.left["sorcery-points"] ?? 0)).map((m) => ({ id: m.id, name: `${m.name}, ${m.cost} ${m.cost === 1 ? "point" : "points"}` })) }],
    blocked: (_s, now) => ((now.left["sorcery-points"] ?? 0) < 1 ? "They have no Sorcery Points left." : ""),
    run: ({ s, now, input }) => {
      const m = metamagicOf(s).find((x) => x.id === input.choice);
      if (!m) return { problem: "Say which Metamagic option is used: one of those they have." };
      if (m.cost > (now.left["sorcery-points"] ?? 0)) return { problem: `${m.name} costs ${m.cost} Sorcery Points, and they have ${now.left["sorcery-points"] ?? 0}.` };
      return { spent: [{ id: "sorcery-points", by: m.cost }], what: m.name, line: `${now.who} bends the spell they are casting (Metamagic, ${m.name}).`, notes: [m.does, "Now cast the spell under Cast, and apply the change yourself."] };
    },
  },
  {
    id: "sorcerous-restoration",
    name: "Sorcerous Restoration",
    feature: "Sorcerous Restoration",
    has: is("sorcerer", 5),
    cost: { id: "sorcerous-restoration", by: 1 },
    says: (_s, L) => `After a Short Rest: up to ${Math.floor(L / 2)} spent Sorcery Points come back.`,
    blocked: (_s, now, L) => ((now.left["sorcery-points"] ?? 0) >= at(CLASS_COLUMNS.sorceryPoints, L) ? "No Sorcery Point is spent." : ""),
    run: ({ now, L }) => {
      const back = Math.min(Math.floor(L / 2), at(CLASS_COLUMNS.sorceryPoints, L) - (now.left["sorcery-points"] ?? 0));
      return {
        spent: [
          { id: "sorcerous-restoration", by: 1 },
          { id: "sorcery-points", by: -back },
        ],
        line: `Rested, ${now.who} feels their magic well up again.`,
        notes: [`${back} Sorcery ${back === 1 ? "Point is" : "Points are"} back.`],
      };
    },
  },
  // ---- Warlock
  {
    id: "magical-cunning",
    name: "Magical Cunning",
    feature: "Magical Cunning",
    has: is("warlock", 2),
    cost: { id: "magical-cunning", by: 1 },
    says: () => "A rite of one minute: spent Pact Magic slots come back, no more than half of all they have, rounded up.",
    blocked: (_s, now) => (spentSlots(now, true).length === 0 ? "No Pact Magic slot is spent." : ""),
    run: ({ now }) => {
      const pact = now.slots.find((x) => x.pact);
      if (!pact) return { problem: "They have no Pact Magic slots on their sheet." };
      const back = Math.min(pact.of - pact.left, Math.ceil(pact.of / 2));
      return { slots: [{ level: pact.level, by: -back, pact: true }], line: `${now.who} works a short rite over a minute, and their patron's power returns to them.`, notes: [`${back} Pact Magic ${back === 1 ? "slot is" : "slots are"} back.`] };
    },
  },
  {
    id: "dark-ones-blessing",
    name: "Dark One's Blessing",
    feature: "Dark One's Blessing",
    has: subOf("warlock"),
    says: (s, L) => `When they bring an enemy to 0 Hit Points, or someone does within 10 feet of them: they gain ${Math.max(1, mod(s, "cha") + L)} Temporary Hit Points.`,
    run: ({ s, now, L }) => ({ effects: [{ type: "temp", target: now.personId, amount: Math.max(1, mod(s, "cha") + L) }], line: `As the enemy falls, ${now.who}'s patron rewards them (Dark One's Blessing).` }),
  },
  // ---- Wizard
  {
    id: "arcane-recovery",
    name: "Arcane Recovery",
    feature: "Arcane Recovery",
    has: is("wizard"),
    cost: { id: "arcane-recovery", by: 1 },
    says: (_s, L) => `After a Short Rest: spent spell slots come back, with levels that add up to ${Math.ceil(L / 2)} at most, and none of level 6 or higher.`,
    asks: (_s, now, L) => [{ kind: "slots", label: "The spell slots that come back", budget: Math.ceil(L / 2), levels: spentSlots(now, false).filter((x) => x.level <= 5) }],
    blocked: (_s, now) => (spentSlots(now, false).filter((x) => x.level <= 5).length === 0 ? "No spell slot of level 5 or lower is spent." : ""),
    run: ({ now, input, L }) => {
      const levels = (input.slots ?? []).filter((x) => Number.isInteger(x));
      if (levels.length === 0) return { problem: "Say which spent spell slots come back." };
      if (levels.some((x) => x < 1 || x > 5)) return { problem: "Arcane Recovery brings back no slot of level 6 or higher." };
      if (sumOf(levels) > Math.ceil(L / 2)) return { problem: `The levels of the slots add up to ${sumOf(levels)}, and half their Wizard level, rounded up, is ${Math.ceil(L / 2)}.` };
      const spent = spentSlots(now, false);
      const byLevel = new Map<number, number>();
      for (const x of levels) byLevel.set(x, (byLevel.get(x) ?? 0) + 1);
      for (const [level, count] of byLevel) {
        const have = spent.find((x) => x.level === level)?.spent ?? 0;
        if (count > have) return { problem: `They have ${have === 0 ? "no" : `only ${have}`} spent level ${level} ${have === 1 ? "slot" : "slots"} to get back.` };
      }
      return { slots: [...byLevel].sort((a, b) => a[0] - b[0]).map(([level, count]) => ({ level, by: -count })), line: `Rested, ${now.who} studies their spellbook and gathers some of their magic back.`, notes: [`Back: ${[...byLevel].sort((a, b) => a[0] - b[0]).map(([level, count]) => `${count} of level ${level}`).join(", ")}.`] };
    },
  },
];

/** The Metamagic options someone may name: the ones chosen in the steps, or all of them when none was. */
function metamagicOf(s: ClassState): readonly { id: string; name: string; cost: number; does: string }[] {
  const chosen = METAMAGIC.filter((m) => s.metamagic?.includes(m.id));
  return chosen.length > 0 ? chosen : METAMAGIC;
}

const costWords = (resources: readonly Resource[], cost: { id: string; by: number } | undefined): string => {
  if (!cost) return "";
  const r = resources.find((x) => x.id === cost.id);
  if (!r) return "";
  return r.unit === "point" ? `${cost.by} of their ${r.name}` : `${cost.by === 1 ? "1 use" : `${cost.by} uses`} of ${r.name}`;
};

/** Everything a character can use now, with why not where they cannot. */
export function actionsOf(s: ClassState, now: UseNow): ActionView[] {
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const resources = resourcesOf(s);
  return ACTIONS.filter((a) => a.has(s, L)).map((a) => {
    const short = a.cost && (now.left[a.cost.id] ?? 0) < a.cost.by;
    const r = a.cost ? resources.find((x) => x.id === a.cost?.id) : undefined;
    const why = short && r ? `${r.unit === "point" ? `Not enough ${r.name}` : `No use of ${r.name}`} left. ${BACK_WORDS[r.back]}` : (a.blocked?.(s, now, L) ?? "");
    return { id: a.id, name: a.name, feature: a.feature, says: a.says(s, L), costs: costWords(resources, a.cost), asks: a.asks?.(s, now, L) ?? [], why };
  });
}

/** Uses one. Nothing is changed here: what comes back is for the server to give to the story. */
export function useAction(s: ClassState, now: UseNow, id: string, input: UseInput, roll: (sides: number) => number): UseOutcome | { problem: string } {
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const a = ACTIONS.find((x) => x.id === id && x.has(s, L));
  if (!a) return { problem: "That is not something their class and level give them." };
  const view = actionsOf(s, now).find((x) => x.id === id);
  if (view?.why) return { problem: view.why };
  const ran = a.run({ s, now, input, roll, L });
  if ("problem" in ran) return ran;
  return {
    action: a.id,
    name: a.name,
    ...ran,
    spent: ran.spent ?? (a.cost ? [a.cost] : []),
    effects: ran.effects ?? [],
    saves: ran.saves ?? [],
    notes: ran.notes ?? [],
  };
}

/** The ids of everything that can be used by some class at some level. For tests and for reading what a screen sent. */
export const ACTION_IDS: readonly string[] = ACTIONS.map((a) => a.id);

// ---- what the play screen is told ------------------------------------------------------------

/** One person's class features while playing: what is counted, what is on, and what can be used. */
export interface UsesView {
  personId: number;
  name: string;
  own: boolean;
  /** "Level 3 Fighter". */
  title: string;
  counted: { id: string; name: string; left: number; max: number; unit: Resource["unit"]; back: string }[];
  on: { id: string; name: string }[];
  actions: ActionView[];
}

/** What the screen sends to use something. */
export interface UseRequest extends UseInput {
  personId: number;
  action: string;
}

/** The numbers of a saving throw a feature asked for, as the narrator and the player read them. */
export function useSaveLine(s: UseSave, abilityName: string): string {
  if (s.dice.length === 0) return `Saving throw for ${s.target}, ${abilityName}: failed without a roll.`;
  const used = s.mode === "advantage" ? Math.max(...s.dice) : s.mode === "disadvantage" ? Math.min(...s.dice) : (s.dice[0] ?? 0);
  const two = s.dice.length === 2 ? ` (the ${s.mode === "advantage" ? "higher" : "lower"} of ${s.dice[0]} and ${s.dice[1]})` : "";
  const bonus = s.bonus === 0 ? "" : s.bonus > 0 ? `, plus ${s.bonus}` : `, minus ${Math.abs(s.bonus)}`;
  return `Saving throw for ${s.target}, ${abilityName}: d20 rolled ${used}${two}${bonus}, total ${used + s.bonus} against ${s.dc}. ${s.success ? "Succeeded" : "Failed"}.`;
}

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
// The notes and the numbers both run to level 20.

import { bornMissing, dragonOf, giftOf, type Born, type GiantGift } from "./rulebook-born.ts";
import type { Character } from "./rulebook-levels.ts";
import { classLevel, isMulti, partsOf, totalLevel } from "./rulebook-multi.ts";
import { CLASS_KEYS, classKeyOf, type ClassKey } from "./rulebook-classkeys.ts";
import { DODGE_WORDS, type Apart, type CompanionOrder } from "./rulebook-tell.ts";
import type { Ability } from "./rulebook.ts";
import { ABILITIES, ABILITY_NAME, SKILLS, abilityModifier } from "./rulebook-play.ts";
import { UNARMED } from "./rulebook-attack.ts";
import type { LampTurn } from "./rulebook-lamps.ts";
import { notNow, type Just, type Moment, type Takes, type When } from "./rulebook-takes.ts";
import { DAMAGE_TYPES, type BookEvent, type DamageType, type Stood } from "./rulebook-full.ts";
import type { Sheet, SkillId } from "./rulebook-play.ts";
import { CARRIED_ID, carriedActions, type Carrying } from "./rulebook-carried.ts";
import type { Thing } from "./rulebook-goods.ts";
import type { Held } from "./rulebook-spells.ts";
import type { HitAnswer } from "./rulebook-answers.ts";
import type { Inspires } from "./rulebook-mend.ts";
import { clad, hindersOf } from "./rulebook-armor.ts";
import type { AreaAt, Square } from "./rulebook-map.ts";
import type { Given, GivenId } from "./rulebook-lasting.ts";
import { flurryHit, monkHit, timesUsed, type HitDone, type Leaves, type TurnDone } from "./rulebook-leaves.ts";
import { featFeatures } from "./rulebook-featlist.ts";
import { ownForms, ownFormSpells, type OwnSubclass } from "./rulebook-subclass.ts";
import { OWN, ownActions, ownResources, ownStates } from "./rulebook-subplay.ts";
import { formsKnown, shapeHours } from "./rulebook-shape.ts";
import { CHAIN_RESISTANCE, FAMILIAR_FORMS, castAgain, chainGuards, hasInvestment } from "./rulebook-familiar.ts";
import { PAGE, PAGE_ERASE, PAGE_WRITE, cannotWrite, hasPage, pageErased, pageGuards, pageRoom, pageWrote, type PageChange } from "./rulebook-page.ts";
import { AURA_OF_COURAGE_LEVEL, AURA_OF_DEVOTION_LEVEL, RESTORES, SELF_RESTORATION, SELF_RESTORATION_LEVEL, cardName, ragesMindless, restorable, type Restored } from "./rulebook-proof.ts";
import { AURA, AURA_CLEAR, AURA_LEVEL, AURA_MEASURED, auraBonus, auraFeet, listed } from "./rulebook-aura.ts";
import { inReach, namedIn, type Reach, type Reaches } from "./rulebook-reach.ts";
import { NONE_TURNED, SENSED, TURNED, aKind, wrongKind, type CreatureKind } from "./rulebook-kind.ts";

export { CLASS_KEYS, classKeyOf, type ClassKey };

/** The highest level whose features have a note. */
export const NOTES_TO = 20;

// ---- the notes ---------------------------------------------------------------------------

/**
 * How the app plays a feature:
 * - sheet: it is a number or a tick on the sheet, and the steps put it there.
 * - roll: the app counts it in a roll it makes.
 * - counted: it is spent, the app counts what is left, and a rest brings it back.
 * - choice: something is chosen for it in the steps.
 * - spells: it gives spells or spell slots, which are on the sheet.
 * - turn: in a fight the app holds their turn to it: what it gives a turn, or takes of one, is counted there.
 * - yours: the app does not play it. The player says when it happens.
 * - story: it changes no number. It is for the story to tell.
 */
export type Way = "sheet" | "roll" | "counted" | "choice" | "spells" | "turn" | "yours" | "story";

export const WAY_WORDS: Readonly<Record<Way, string>> = {
  sheet: "On the sheet",
  roll: "In the roll",
  counted: "Counted",
  choice: "Chosen in the steps",
  spells: "Spells",
  turn: "In a fight's turn",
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
const improvement = n(4, "Ability Score Improvement", ["choice"], "Two points for their scores, placed in the steps, and no score above 20. Or a feat in its place, picked from the list there.");
const extraAttack = n(5, "Extra Attack", ["turn"], "Two attacks with one Attack action. In a fight the app counts them, and refuses a third.");
const subclassNote = (cls: string, name: string): FeatureNote => n(3, `${cls} Subclass`, ["choice"], `The rule book prints one: ${name}. Take it in the steps, and its features come with each level.`);
const mastery = (kinds: string): FeatureNote =>
  n(1, "Weapon Mastery", ["choice", "roll"], `They use the mastery property of ${kinds} kinds of weapon, chosen from the list of weapons. The app has each property happen when an attack with the weapon calls for it.`);
const casting = (cls: string, ability: string, how: string): FeatureNote =>
  n(1, "Spellcasting", ["spells", "choice"], `Cantrips, prepared spells and spell slots by the ${cls}'s table, chosen in the steps from the ${cls}'s own list and only at levels they have slots for. ${ability} casts them. ${how}`);

const epicBoon = n(19, "Epic Boon", ["choice"], "An Epic Boon feat, or another feat they qualify for, picked in the steps. What it gives is played by the app and told under the feat.");

/** Levels 1 to 5. */
const NOTES_LOW: Readonly<Record<ClassKey, ClassNotes>> = {
  barbarian: {
    own: [
      n(1, "Rage", ["counted", "roll"], "Enter it under Features while playing, and end it there. While it lasts the app halves the Bludgeoning, Piercing and Slashing damage they take, adds Rage Damage to a hit made with Strength, and gives Advantage on Strength checks and saving throws. Entering it lets go of a spell they were concentrating on, and no spell is cast while it lasts. In a fight it lasts to the end of their next turn, and each turn in which they attack an enemy or make one roll a saving throw keeps it up for another; a turn with neither takes their Bonus Action for it, and with that spent the Rage ends. It also ends when they are knocked out or cannot act, with the fight, a rest or a new scene."),
      n(1, "Unarmored Defense", ["sheet"], "With no armour, their Armor Class is 10 plus their Dexterity and Constitution modifiers. The steps work it out."),
      mastery("two"),
      n(2, "Danger Sense", ["roll"], "Advantage on Dexterity saving throws, in every roll the app makes for them."),
      n(2, "Reckless Attack", ["roll"], "A tick on the first attack of their turn. In a fight the app then gives Advantage to their attacks made with Strength, and to every attack made against them, until their next turn begins."),
      subclassNote("Barbarian", "Path of the Berserker"),
      n(3, "Primal Knowledge", ["choice", "roll"], "One more skill from the Barbarian's list, chosen in the steps. While raging, an Acrobatics, Intimidation, Perception, Stealth or Survival check is made with Strength whenever that gives the better chance: the app works out both and says which it took."),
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
      n(1, "Bardic Inspiration", ["counted"], "As many uses as their Charisma modifier, at least one. Give a die to someone under Features. The app keeps who holds it, and offers it the moment an attack roll, a check or a saving throw of theirs fails within the hour. The uses come back with a Long Rest."),
      casting("Bard", "Charisma", "One prepared spell and one cantrip can be replaced when they gain a level."),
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
      casting("Cleric", "Wisdom", "The prepared spells can be changed on the sheet after a Long Rest, and one cantrip when they gain a level."),
      n(1, "Divine Order", ["choice", "sheet"], "Protector or Thaumaturge, chosen in the steps. A Protector is trained with Martial weapons and Heavy armor. A Thaumaturge knows one more cantrip and adds their Wisdom modifier, at least 1, to Arcana and Religion checks: the app adds it."),
      n(2, "Channel Divinity", ["counted"], "Two uses at first. Under Features, Divine Spark rolls d8s plus their Wisdom modifier and heals who you choose, or harms them after a Constitution saving throw the app rolls. Turn Undead rolls a Wisdom saving throw for each Undead you choose, and only someone who is an Undead by their sheet can be chosen. In a fight the app keeps each one that failed Frightened and Incapacitated for a minute, until it takes damage or the Cleric goes down. One use comes back with a Short Rest, all with a Long Rest."),
      subclassNote("Cleric", "Life Domain"),
      improvement,
      n(5, "Sear Undead", ["counted"], "Turn Undead also rolls d8s, as many as their Wisdom modifier: each Undead that fails takes that much Radiant damage, and the app deals it."),
    ],
    sub: {
      id: "subclass:life-domain",
      name: "Life Domain",
      features: [
        n(3, "Disciple of Life", ["roll"], "A spell cast with a spell slot that gives back Hit Points gives 2 more, plus the slot's level. The app adds it when the spell is cast."),
        n(3, "Life Domain Spells", ["spells"], "Always prepared, beyond the ones they choose: Aid, Bless, Cure Wounds and Lesser Restoration, from level 5 Mass Healing Word and Revivify, from level 7 Aura of Life and Death Ward, and from level 9 Greater Restoration and Mass Cure Wounds. The steps put them on the sheet."),
        n(3, "Preserve Life", ["counted"], "Spends a use of Channel Divinity under Features: five times their level in Hit Points, shared as you say among those who are Bloodied, and none of them above half their maximum."),
      ],
    },
  },
  druid: {
    own: [
      casting("Druid", "Wisdom", "The prepared spells can be changed on the sheet after a Long Rest, and one cantrip when they gain a level."),
      n(1, "Druidic", ["spells", "story"], "The secret language of Druids is for the story. Speak with Animals is always prepared: the steps put it on the sheet."),
      n(1, "Primal Order", ["choice", "sheet"], "Magician or Warden, chosen in the steps. A Magician knows one more cantrip and adds their Wisdom modifier, at least 1, to Arcana and Nature checks: the app adds it. A Warden is trained with Martial weapons and Medium armor."),
      n(2, "Wild Shape", ["choice", "counted", "roll"], "Two uses at first. The Beast forms they know are chosen in the steps. Under Features, choose one of them: they gain Temporary Hit Points equal to their level, and for as long as the form lasts the app plays the Beast's stat block, with its Strength, Dexterity and Constitution, its Armor Class, Speed and attacks, and casts no spell for them. The form ends after half their level in hours, at 0 Hit Points, or when they leave it. One use comes back with a Short Rest, all with a Long Rest."),
      n(2, "Wild Companion", ["counted"], "Under Features, for a use of Wild Shape or a spell slot: Find Familiar is cast, in the form chosen there. The familiar joins the scene as someone of its own, makes no attack, and is gone when they finish a Long Rest."),
      subclassNote("Druid", "Circle of the Land"),
      improvement,
      n(5, "Wild Resurgence", ["counted"], "Under Features: with no use of Wild Shape left, a spell slot buys one. And once before a Long Rest, a use of Wild Shape buys a level 1 spell slot."),
    ],
    sub: {
      id: "subclass:circle-of-the-land",
      name: "Circle of the Land",
      features: [
        n(3, "Circle of the Land Spells", ["spells", "choice"], "A kind of land, chosen in the steps: arid, polar, temperate or tropical. Its spells are always prepared, and the steps put them on the sheet. After a Long Rest the land can be chosen again, under Choices of the class on the sheet."),
        n(3, "Land's Aid", ["counted"], "Spends a use of Wild Shape under Features and rolls 2d6: one creature you choose regains that many Hit Points, and each one you name for the thorns makes a Constitution saving throw the app rolls and takes the Necrotic damage, or half."),
      ],
    },
  },
  fighter: {
    own: [
      n(1, "Fighting Style", ["choice", "sheet"], "One of the book's four, chosen in the steps. Archery adds 2 to their attacks with Ranged weapons and Defense adds 1 to their Armor Class in armour: both are put on the sheet. Great Weapon Fighting counts a 1 or a 2 on the dice of a weapon held in two hands as 3, and Two-Weapon Fighting adds the ability modifier to the extra attack of a Light weapon: the app does both."),
      n(1, "Second Wind", ["counted"], "Under Features: they regain 1d10 plus their Fighter level in Hit Points. Two uses at first; one comes back with a Short Rest, all with a Long Rest."),
      mastery("three"),
      n(2, "Action Surge", ["counted", "turn"], "One more action on their turn, for anything but the Magic action: press it under Features, then act again. In a fight the app gives the turn that action, and no second one for magic. It comes back with a Short or a Long Rest."),
      n(2, "Tactical Mind", ["counted"], "The moment an ability check of theirs fails, the app offers it: 1d10 is rolled and added to the check. A use of Second Wind is spent only if that turns the check into a success."),
      subclassNote("Fighter", "Champion"),
      improvement,
      extraAttack,
      n(5, "Tactical Shift", ["roll"], "When they use Second Wind they can also move up to half their Speed without provoking Opportunity Attacks. The app adds it to how far they can move."),
    ],
    sub: {
      id: "subclass:champion",
      name: "Champion",
      features: [
        n(3, "Improved Critical", ["roll"], "A 19 or a 20 on the d20 of their attack roll is a Critical Hit, in every attack the app rolls for them."),
        n(3, "Remarkable Athlete", ["roll"], "Advantage on Initiative rolls and on Strength (Athletics) checks, in every roll the app makes for them. In a fight, a Critical Hit with an attack of their own turn lets them move half their Speed at once, and nobody gets an Opportunity Attack for it: tell the narrator where they go."),
      ],
    },
  },
  monk: {
    own: [
      n(1, "Martial Arts", ["sheet", "turn"], "Their Unarmed Strike and their Monk weapons use Dexterity and the Martial Arts die: the steps write those attacks. The Unarmed Strike as a Bonus Action is there under Attack once the action is used."),
      n(1, "Unarmored Defense", ["sheet"], "With no armour and no Shield, their Armor Class is 10 plus their Dexterity and Wisdom modifiers. The steps work it out."),
      n(2, "Monk's Focus", ["counted"], "As many Focus Points as their Monk level, all back with a Short or a Long Rest. Flurry of Blows, Patient Defense and Step of the Wind each spend one under Features, and the line tells the narrator what they do."),
      n(2, "Unarmored Movement", ["sheet"], "Their Speed is 10 feet more with no armour and no Shield. The steps add it."),
      n(2, "Uncanny Metabolism", ["counted"], "Once before a Long Rest, when Initiative is rolled: all Focus Points come back, and they regain their Monk level plus a roll of the Martial Arts die in Hit Points. Under Features."),
      n(3, "Deflect Attacks", ["counted"], "After a hit on them with Bludgeoning, Piercing or Slashing damage in it, under Features: the app rolls 1d10 plus their Dexterity modifier and Monk level and gives that much of the hit back. Turning the blow on someone else spends a Focus Point, and the app rolls their saving throw and the damage."),
      subclassNote("Monk", "Warrior of the Open Hand"),
      improvement,
      n(4, "Slow Fall", ["counted"], "After a fall, under Features: five times their Monk level of its damage is given back."),
      extraAttack,
      n(5, "Stunning Strike", ["counted", "roll"], "After a hit with a Monk weapon or an Unarmed Strike, under Features: spends a Focus Point, and the app rolls the target's Constitution saving throw. In a fight it is once a turn and only after such a hit, and the app keeps what follows: Stunned until their next turn begins, or half Speed and Advantage for the next attack against the target."),
    ],
    sub: {
      id: "subclass:warrior-of-the-open-hand",
      name: "Warrior of the Open Hand",
      features: [n(3, "Open Hand Technique", ["roll"], "A hit of their Flurry of Blows can also Addle, Push or Topple: under Features, after the hit. The app rolls the saving throw Push or Topple asks, against 8 plus their Wisdom modifier and Proficiency Bonus. In a fight it keeps the target from Opportunity Attacks after Addle and Prone after Topple; where a push leaves them is for the telling.")],
    },
  },
  paladin: {
    own: [
      n(1, "Lay On Hands", ["counted"], "A pool of five Hit Points for each Paladin level, back with a Long Rest. Under Features, say who is touched and how many are given; 5 of them end the Poisoned condition instead, and the app takes it off them, card and all."),
      casting("Paladin", "Charisma", "One prepared spell can be replaced on the sheet after a Long Rest."),
      mastery("two"),
      n(2, "Fighting Style", ["choice", "sheet"], "One of the book's four, or Blessed Warrior for two Cleric cantrips, chosen in the steps. Archery adds 2 to their attacks with Ranged weapons and Defense adds 1 to their Armor Class in armour: both are put on the sheet. The app plays the other two in an attack's damage."),
      n(2, "Paladin's Smite", ["spells", "counted"], "Divine Smite is always prepared, and once before a Long Rest it is cast without a spell slot. The steps put it on the sheet, and the app counts the free casting when it is cast. It is cast straight after a hit of theirs, and the app rolls its damage with the casting."),
      n(3, "Channel Divinity", ["counted"], "Two uses. Under Features, Divine Sense tells the narrator they know where Celestials, Fiends and Undead are, and says who in the scene is one by their sheet. One use comes back with a Short Rest, all with a Long Rest."),
      subclassNote("Paladin", "Oath of Devotion"),
      improvement,
      extraAttack,
      n(5, "Faithful Steed", ["spells", "counted"], "Find Steed is always prepared, and once before a Long Rest it is cast without a spell slot. The steps put it on the sheet, and the app counts the free casting when it is cast."),
    ],
    sub: {
      id: "subclass:oath-of-devotion",
      name: "Oath of Devotion",
      features: [
        n(3, "Oath of Devotion Spells", ["spells"], "Always prepared, beyond the ones they choose: Protection from Evil and Good and Shield of Faith, from level 5 Aid and Zone of Truth, from level 9 Beacon of Hope and Dispel Magic, from level 13 Freedom of Movement and Guardian of Faith, and from level 17 Commune and Flame Strike. The steps put them on the sheet."),
        n(3, "Sacred Weapon", ["counted", "roll"], "Spends a use of Channel Divinity under Features. While it lasts, the app adds their Charisma modifier, at least 1, to attack rolls with the weapon: a tick on the attack. It ends with a rest or a new scene, or when you end it."),
      ],
    },
  },
  ranger: {
    own: [
      casting("Ranger", "Wisdom", "One prepared spell can be replaced on the sheet after a Long Rest."),
      n(1, "Favored Enemy", ["spells", "counted", "roll"], "Hunter's Mark is always prepared, and twice before a Long Rest it is cast without a spell slot (more often at higher levels). The steps put it on the sheet, and the app counts the free castings when it is cast. The app knows whom it is on, and adds its extra damage to every hit against that creature by itself."),
      mastery("two"),
      n(2, "Deft Explorer", ["choice", "sheet", "story"], "Expertise in one of their skills, chosen in the steps. The two languages are for the story."),
      n(2, "Fighting Style", ["choice", "sheet"], "One of the book's four, or Druidic Warrior for two Druid cantrips, chosen in the steps. Archery adds 2 to their attacks with Ranged weapons and Defense adds 1 to their Armor Class in armour: both are put on the sheet. The app plays the other two in an attack's damage."),
      subclassNote("Ranger", "Hunter"),
      improvement,
      extraAttack,
    ],
    sub: {
      id: "subclass:hunter",
      name: "Hunter",
      features: [
        n(3, "Hunter's Lore", ["story"], "They know the Immunities, Resistances and Vulnerabilities of a creature marked by their Hunter's Mark. They are on its sheet for you to read."),
        n(3, "Hunter's Prey", ["choice", "roll"], "Colossus Slayer or Horde Breaker, chosen in the steps. Colossus Slayer is a tick on the attack: 1d8 more against a creature that is already hurt, once a turn. Horde Breaker's second attack is there under Attack, at somebody else."),
      ],
    },
  },
  rogue: {
    own: [
      n(1, "Expertise", ["choice", "sheet"], "The Proficiency Bonus counts twice in two of their skills, chosen in the steps."),
      n(1, "Sneak Attack", ["roll"], "Once a turn, a hit with a Finesse or a Ranged weapon deals extra d6s when they have Advantage, or an ally who can act stands next to the target. The app rolls the dice their level gives. In a fight it goes with the first hit that allows it by itself, once a turn, and the line says why when it did not. Outside a fight it is a tick on the attack."),
      n(1, "Thieves' Cant", ["story"], "A secret mix of dialect, jargon and code, and one more language. For the story."),
      mastery("two"),
      n(2, "Cunning Action", ["counted"], "Dash, Disengage or Hide as a Bonus Action. Press it under Features in a fight. Hiding is rolled there, and asks for something to hide behind."),
      subclassNote("Rogue", "Thief"),
      n(3, "Steady Aim", ["counted"], "A Bonus Action for Advantage on their next attack this turn, if they have not moved, and they do not move after it. Press it under Features in a fight."),
      improvement,
      n(5, "Cunning Strike", ["roll", "counted"], "Poison, Trip or Withdraw in place of one Sneak Attack die: a tick beside the Sneak Attack tick, and the app rolls one d6 fewer. The saving throw Poison or Trip asks of the target is rolled under Features, against 8 plus their Dexterity modifier and Proficiency Bonus. In a fight the app keeps what a failure gives: Poisoned for a minute, with the saving throw made again as each of the target's turns ends, or Prone."),
      n(5, "Uncanny Dodge", ["counted"], "After a hit on them by an attacker they can see, under Features: half of the hit's damage is given back."),
    ],
    sub: {
      id: "subclass:thief",
      name: "Thief",
      features: [
        n(3, "Fast Hands", ["turn"], "A Sleight of Hand check, or using an object, as a Bonus Action. In a fight, tell the narrator what they do: it takes the Bonus Action."),
        n(3, "Second-Story Work", ["story"], "They climb as fast as they walk, and jump by their Dexterity. For the story."),
      ],
    },
  },
  sorcerer: {
    own: [
      casting("Sorcerer", "Charisma", "One prepared spell and one cantrip can be replaced when they gain a level."),
      n(1, "Innate Sorcery", ["counted", "roll"], "Twice before a Long Rest, for a minute: switch it on under Features. While it is on the app raises the spell save DC of their spells by 1 and gives Advantage on their spell attacks. It ends with the fight, a rest or a new scene."),
      n(2, "Font of Magic", ["counted"], "As many Sorcery Points as their Sorcerer level, back with a Long Rest. Under Features a spell slot is turned into points, or points into a spell slot, at the book's prices."),
      n(2, "Metamagic", ["choice", "counted", "roll"], "Two options, chosen in the steps. Each is a tick on Cast: the app spends its Sorcery Points and does what it says to the spell. Seeking Spell is offered when a spell's attack roll misses."),
      subclassNote("Sorcerer", "Draconic Sorcery"),
      improvement,
      n(5, "Sorcerous Restoration", ["counted"], "Once before a Long Rest, after a Short Rest: under Features, up to half their Sorcerer level in Sorcery Points come back."),
    ],
    sub: {
      id: "subclass:draconic-sorcery",
      name: "Draconic Sorcery",
      features: [
        n(3, "Draconic Resilience", ["sheet"], "3 more Hit Points at level 3 and 1 more with each level after it, and with no armour an Armor Class of 10 plus their Dexterity and Charisma modifiers. The steps work both out."),
        n(3, "Draconic Spells", ["spells"], "Always prepared, beyond the ones they choose: Alter Self, Chromatic Orb, Command and Dragon's Breath, from level 5 Fear and Fly, from level 7 Arcane Eye and Charm Monster, and from level 9 Legend Lore and Summon Dragon. The steps put them on the sheet."),
      ],
    },
  },
  warlock: {
    own: [
      n(1, "Eldritch Invocations", ["choice", "roll", "counted"], "One at first, three from level 2 and five from level 5, chosen in the steps from those their level allows. What each gives is written on the sheet; a spell it lets them cast without a slot is put among their spells. Pact of the Blade asks for the pact weapon and writes its attack, Pact of the Tome asks for the cantrips and rituals of the Book of Shadows, Lessons of the First Ones asks for its Origin feat, Eldritch Mind's Advantage is given by the app, Eldritch Smite is a tick beside an attack with the pact weapon, and Repelling Blast drives back whoever its cantrip hits. Agonizing Blast, Eldritch Spear and Repelling Blast are chosen with the cantrip they are for, and again for another. Gaze of Two Minds is under Features, and a tick beside Cast while it lasts. Pact of the Chain's familiar comes with the casting of Find Familiar, in the form chosen there, and its attack is offered in their turn in a fight, in place of one of theirs; Investment of the Chain Master's Quick Attack and its Necrotic or Radiant damage are ticks beside that attack, and its Resistance is offered when the familiar is hit. Lifedrinker is a tick beside an attack with the pact weapon, with a second tick that spends a Hit Point Die on its healing. Gift of the Protectors is under Features, where a name is written on the page or erased from it: a blow that would bring whoever is on it to 0 Hit Points leaves them at 1, once before a Long Rest."),
      n(1, "Pact Magic", ["spells", "choice"], "Cantrips, prepared spells and Pact Magic slots by the Warlock's table, chosen in the steps from the Warlock's own list. Charisma casts them, every slot is of one level, and they come back with a Short or a Long Rest. One prepared spell and one cantrip can be replaced when they gain a level."),
      n(2, "Magical Cunning", ["counted"], "Once before a Long Rest: under Features, half their Pact Magic slots, rounded up, come back."),
      subclassNote("Warlock", "Fiend Patron"),
      improvement,
    ],
    sub: {
      id: "subclass:fiend-patron",
      name: "Fiend Patron",
      features: [
        n(3, "Dark One's Blessing", ["counted"], "When an enemy drops to 0 Hit Points by their hand or next to them, under Features: they gain Temporary Hit Points equal to their Charisma modifier plus their Warlock level."),
        n(3, "Fiend Spells", ["spells"], "Always prepared, beyond the ones they choose: Burning Hands, Command, Scorching Ray and Suggestion, from level 5 Fireball and Stinking Cloud, from level 7 Fire Shield and Wall of Fire, and from level 9 Geas and Insect Plague. The steps put them on the sheet."),
      ],
    },
  },
  wizard: {
    own: [
      casting("Wizard", "Intelligence", "Their spellbook is on the sheet: six level 1 spells at first and two more with each level, chosen in the steps, and their prepared spells are chosen from it. The prepared spells can be changed after a Long Rest, and one cantrip with them. A spell copied into the book in the story is added on the sheet."),
      n(1, "Ritual Adept", ["spells"], "A spell in their spellbook with the Ritual tag can be cast as a Ritual without being prepared: Cast lists it, marked as from the spellbook, and casts it as a Ritual and no other way."),
      n(1, "Arcane Recovery", ["counted"], "Once before a Long Rest, after a Short Rest: under Features, choose spent spell slots to get back, with levels that add up to no more than half their Wizard level, rounded up."),
      n(2, "Scholar", ["choice", "sheet"], "Expertise in Arcana, History, Investigation, Medicine, Nature or Religion, chosen in the steps."),
      subclassNote("Wizard", "Evoker"),
      improvement,
      n(5, "Memorize Spell", ["counted", "spells"], "Once after each Short Rest, under Features: one prepared spell of level 1 or higher is swapped for another spell of their spellbook, and their sheet is changed with it."),
    ],
    sub: {
      id: "subclass:evoker",
      name: "Evoker",
      features: [
        n(3, "Evocation Savant", ["spells", "choice"], "Two Evocation spells of level 2 or lower go into their spellbook for free, and one more with each new level of spell slots from level 5 on: the steps count them into the spellbook."),
        n(3, "Potent Cantrip", ["roll"], "A damaging cantrip of theirs that misses, or that its target saves against, still deals half its damage. The app deals it when the cantrip is cast."),
      ],
    },
  },
};

/** Levels 6 to 20: what each class's table brings after level 5, and the later features of its subclass. */
const NOTES_HIGH: Readonly<Record<ClassKey, { own: FeatureNote[]; sub: FeatureNote[] }>> = {
  barbarian: {
    own: [
      n(7, "Feral Instinct", ["roll"], "Advantage on Initiative rolls, in every Initiative roll the app makes for them."),
      n(7, "Instinctive Pounce", ["turn"], "As they enter a Rage they can move up to half their Speed. In a fight the app adds it to how far they can move that turn."),
      n(
        9,
        "Brutal Strike",
        ["roll"],
        "After a Reckless Attack, one attack made with Strength gives up its Advantage and deals 1d10 more on a hit: a tick on the attack, with Advantage left unticked. One effect can go with it, a tick of its own. A Forceful Blow pushes the target 15 feet back, away from everyone, and with one more tick they follow it without an Opportunity Attack. A Hamstring Blow takes 15 feet off the target's Speed until their next turn begins.",
      ),
      n(11, "Relentless Rage", ["counted"], "Dropped to 0 Hit Points while raging: under Features the app rolls their Constitution saving throw against DC 10, and on a success sets their Hit Points to twice their Barbarian level, with the Rage still on. The DC is 5 higher each time, until a Short or a Long Rest."),
      n(
        13,
        "Improved Brutal Strike",
        ["roll"],
        "Two more effects to tick with a Brutal Strike. A Staggering Blow: the target's next saving throw is rolled with Disadvantage, and they make no Opportunity Attack until the Barbarian's next turn begins. A Sundering Blow: the next attack roll somebody else makes against the target before then gains +5. The app adds both where they belong.",
      ),
      n(15, "Persistent Rage", ["counted"], "Once before a Long Rest, when Initiative is rolled: under Features every spent use of Rage comes back. A Rage now lasts ten minutes with nothing needed to keep it going: no turn takes their Bonus Action for it, and of the conditions only being Unconscious ends it. It still ends with the fight, a rest or a new scene."),
      n(17, "Improved Brutal Strike", ["roll"], "The Brutal Strike tick rolls 2d10, and two different effects can be ticked with it."),
      n(18, "Indomitable Might", ["roll"], "A Strength check or Strength saving throw that totals less than their Strength score counts as the score, in every roll the app makes for them."),
      epicBoon,
      n(20, "Primal Champion", ["sheet"], "Strength and Constitution are each 4 higher, to no more than 25. The steps add it."),
    ],
    sub: [
      n(6, "Mindless Rage", ["roll"], "While raging they cannot be Charmed or Frightened. Entering a Rage ends either on them. While it lasts neither card is given them, neither counts for a roll, and the narrator is not told either."),
      n(10, "Retaliation", ["roll"], "A Reaction when a creature within 5 feet damages them: one melee attack against it. The fight's screen offers it after the blow."),
      n(
        14,
        "Intimidating Presence",
        ["counted", "roll"],
        "Once before a Long Rest, or again for a use of Rage: under Features each creature chosen within 30 feet makes a Wisdom saving throw against DC 8 plus their Strength modifier and Proficiency Bonus, rolled by the app. One that fails is Frightened for a minute. In a fight the app keeps that on them, rolls the saving throw again as each of their turns ends, and takes it off on a success.",
      ),
    ],
  },
  bard: {
    own: [
      n(
        7,
        "Countercharm",
        ["roll"],
        "A Reaction when they or a creature within 30 feet fails a saving throw against something that would leave them Charmed or Frightened: the saving throw is rolled again with Advantage. The app offers it the moment such a saving throw fails, while their Reaction is there, and the new roll stands with all that hangs on it. The app keeps no map: take it for someone within 30 feet of them.",
      ),
      n(10, "Magical Secrets", ["spells", "choice"], "From this level the steps offer the Cleric's, the Druid's and the Wizard's spells beside the Bard's own when prepared spells are chosen or changed."),
      n(18, "Superior Inspiration", ["counted"], "When Initiative is rolled with fewer than two uses of Bardic Inspiration left: under Features they are back to two."),
      epicBoon,
      n(20, "Words of Creation", ["spells", "yours"], "Power Word Heal and Power Word Kill are always prepared: the steps put them on the sheet. Either can take a second target within 10 feet of the first, which is yours to say."),
    ],
    sub: [
      n(6, "Magical Discoveries", ["choice", "spells"], "Two spells from the Cleric's, the Druid's or the Wizard's list, cantrips or of a level they have slots for, chosen in the steps. They are always prepared, and a new Bard level lets one be changed."),
      n(14, "Peerless Skill", ["counted"], "The moment an ability check or an attack roll of theirs fails, the app offers it: a Bardic Inspiration die is rolled and added. The use is spent only if that makes the roll succeed."),
    ],
  },
  cleric: {
    own: [
      n(7, "Blessed Strikes", ["choice", "roll"], "Divine Strike or Potent Spellcasting, chosen in the steps. Divine Strike is a tick on the attack: once a turn a hit with a weapon deals 1d8 more Necrotic or Radiant damage. With Potent Spellcasting the app adds their Wisdom modifier to the damage of a Cleric cantrip."),
      n(10, "Divine Intervention", ["counted"], "Once before a Long Rest any Cleric spell of level 5 or lower, on their sheet or not, is cast with one Magic action and no spell slot: under Cast. A spell that takes a Reaction is not among them."),
      n(14, "Improved Blessed Strikes", ["roll", "counted"], "Divine Strike rolls 2d8. With Potent Spellcasting, a Cleric cantrip that deals damage also gives them or a creature within 60 feet Temporary Hit Points equal to twice their Wisdom modifier: under Features."),
      epicBoon,
      n(20, "Greater Divine Intervention", ["counted", "yours"], "Divine Intervention can cast Wish. After that it does not come back until 2d4 Long Rests have gone by: the app rolls how many and counts them. What the Wish does is yours to tell."),
    ],
    sub: [
      n(6, "Blessed Healer", ["roll"], "A spell cast with a spell slot that heals someone else also heals them, by 2 plus the slot's level. The app adds it when the spell is cast."),
      n(17, "Supreme Healing", ["roll"], "Dice that would be rolled to restore Hit Points with a spell or with Channel Divinity all count as their highest number. The app does so when the spell is cast, and for Divine Spark."),
    ],
  },
  druid: {
    own: [
      n(7, "Elemental Fury", ["choice", "roll"], "Potent Spellcasting or Primal Strike, chosen in the steps. With Potent Spellcasting the app adds their Wisdom modifier to the damage of a Druid cantrip. Primal Strike is a tick on the attack: once a turn a hit with a weapon, or with a Beast form's attack, deals 1d8 more Cold, Fire, Lightning or Thunder damage."),
      n(15, "Improved Elemental Fury", ["roll", "story"], "Primal Strike rolls 2d8. With Potent Spellcasting, a Druid cantrip with a range of 10 feet or more reaches 300 feet farther: for the story."),
      n(18, "Beast Spells", ["roll"], "In a Beast's form they can cast spells, except ones with a Material component that has a price or is used up: the app refuses only those. Cast them under Cast as ever."),
      epicBoon,
      n(20, "Archdruid", ["counted", "story"], "When Initiative is rolled with no use of Wild Shape left, one comes back; and once before a Long Rest, uses of Wild Shape are turned into one spell slot, two levels for each use. Both are under Features. They age one year for every ten: for the story."),
    ],
    sub: [
      n(6, "Natural Recovery", ["counted"], "Once before a Long Rest, one of their Circle spells is cast without a spell slot: under Cast, where it is chosen for the spell. And once before a Long Rest, after a Short Rest, spent spell slots come back there, with levels that add up to no more than half their Druid level, rounded up, and none of level 6 or higher."),
      n(10, "Nature's Ward", ["sheet", "roll"], "Resistance to the damage of their land: Fire for arid, Cold for polar, Lightning for temperate, Poison for tropical. The steps put it on the sheet, and the app halves that damage. They cannot be Poisoned: that card is not given them, and one they have does not count."),
      n(14, "Nature's Sanctuary", ["counted", "yours"], "Spends a use of Wild Shape under Features: spectral trees and vines fill a 15-foot Cube within 120 feet for a minute. Half Cover for them and their allies there is a choice on an attack against them, and the allies' Resistance is yours to apply."),
    ],
  },
  fighter: {
    own: [
      n(9, "Indomitable", ["counted"], "The moment a saving throw of theirs fails, the app offers it: the saving throw is rolled again with their Fighter level added, and the new roll stands with all that hangs on it. Once before a Long Rest, twice from level 13 and three times from level 17."),
      n(9, "Tactical Master", ["roll"], "An attack with a weapon whose mastery property they use can use Push, Sap or Slow in its place: pressed on the fight screen, under Attack."),
      n(11, "Two Extra Attacks", ["turn"], "Three attacks with one Attack action. In a fight the app counts them."),
      n(13, "Studied Attacks", ["yours"], "After an attack of theirs misses a creature, their next attack against it before the end of their next turn has Advantage: tick Advantage on it."),
      epicBoon,
      n(20, "Three Extra Attacks", ["turn"], "Four attacks with one Attack action. In a fight the app counts them."),
    ],
    sub: [
      n(7, "Additional Fighting Style", ["choice", "sheet"], "A second Fighting Style, chosen in the steps beside the first."),
      n(10, "Heroic Warrior", ["yours"], "In a fight they can give themself Heroic Inspiration at the start of any turn on which they hold none. Keeping and spending Heroic Inspiration is yours."),
      n(15, "Superior Critical", ["roll"], "An attack with a weapon or an Unarmed Strike that hits on an 18, 19 or 20 is a Critical Hit, in every attack the app rolls for them."),
      n(18, "Survivor", ["roll", "counted"], "Defy Death: the app rolls their Death Saving Throws with Advantage, and an 18 or higher counts as a 20. Heroic Rally: at the start of their turn, Bloodied and with at least 1 Hit Point, they regain 5 plus their Constitution modifier under Features."),
    ],
  },
  monk: {
    own: [
      n(6, "Empowered Strikes", ["roll"], "Their Unarmed Strike can deal Force damage in place of its own type: a tick on the attack."),
      n(7, "Evasion", ["roll"], "Where a spell's Dexterity saving throw halves its damage, they take none on a success and half on a failure, unless Incapacitated. The app does so when the spell is cast."),
      n(9, "Acrobatic Movement", ["story"], "With no armour and no Shield they move along walls and across liquids on their turn without falling. For the story."),
      n(10, "Heightened Focus", ["counted"], "Flurry of Blows makes three Unarmed Strikes, Patient Defense also gives Temporary Hit Points of two rolls of their Martial Arts die, which the app rolls, and Step of the Wind can carry a willing creature along."),
      n(10, "Self-Restoration", ["turn", "story"], "As each of their turns ends in a fight, the app ends Charmed, Frightened or Poisoned on them, one a turn and in that order. Under Features they choose which before the turn is ended, and outside a fight it is used there. Going without food and drink gives them no Exhaustion, which is for the story."),
      n(13, "Deflect Energy", ["counted"], "Deflect Attacks now works against a hit of any damage type, and a blow turned on someone else keeps that type."),
      n(14, "Disciplined Survivor", ["sheet", "counted"], "Proficient in every saving throw: the steps put it on the sheet. The moment a saving throw of theirs fails, the app offers to roll it again for a Focus Point, and the new roll stands."),
      n(15, "Perfect Focus", ["counted"], "When Initiative is rolled and Uncanny Metabolism is not used, with 3 Focus Points or fewer left: under Features they are back to 4."),
      n(18, "Superior Defense", ["counted", "roll"], "3 Focus Points under Features, for a minute: the app halves all damage they take except Force. It ends with the fight, a rest or a new scene, or when you end it."),
      epicBoon,
      n(20, "Body and Mind", ["sheet"], "Dexterity and Wisdom are each 4 higher, to no more than 25. The steps add it."),
    ],
    sub: [
      n(6, "Wholeness of Body", ["counted"], "As many times before a Long Rest as their Wisdom modifier, at least once: under Features they regain a roll of their Martial Arts die plus their Wisdom modifier in Hit Points."),
      n(11, "Fleet Step", ["roll"], "After any other Bonus Action they can also use Step of the Wind at once. Press it under Features, right after the other: it takes no Bonus Action then."),
      n(17, "Quivering Palm", ["counted"], "4 Focus Points under Features after a hit with an Unarmed Strike set vibrations in the target, for as many days as their Monk level. Ending them there makes the target roll a Constitution saving throw: 10d12 Force damage, or half on a success. One creature at a time."),
    ],
  },
  paladin: {
    own: [
      n(6, "Aura of Protection", ["roll"], "Their Charisma modifier, at least 1, on their own saving throws, in every roll the app makes for them, unless Incapacitated. Their allies within 10 feet add it too, a Death Saving Throw among them. In a fight on a map the app sees who stands that near. Anywhere else, under Features, say who stands in the aura: it counts until that is said anew or the scene ends."),
      n(
        9,
        "Abjure Foes",
        ["counted", "roll", "turn"],
        "Spends a use of Channel Divinity under Features: as many creatures as their Charisma modifier, at least one, each make a Wisdom saving throw against their spell save DC, rolled by the app. One that fails is Frightened for a minute or until it takes damage: in a fight the app keeps that on them and takes it off with the first damage. On its turn such a one can only move, take an action or take a Bonus Action, one of the three: once one is had, the app refuses the other two.",
      ),
      n(10, "Aura of Courage", ["roll"], "They cannot be Frightened unless they are Incapacitated: that card is not given them, and one they have does not count. Nor can the allies who stand in their aura: a Frightened card of theirs does not count while they stand there, and a spell or a feature leaves none on them."),
      n(11, "Radiant Strikes", ["roll"], "A hit with a Melee weapon or an Unarmed Strike deals 1d8 more Radiant damage: a tick on the attack, ticked from the start for an attack made hand to hand."),
      n(14, "Restoring Touch", ["counted"], "With Lay On Hands, 5 Hit Points of the pool for each also end Blinded, Charmed, Deafened, Frightened, Paralyzed or Stunned on the creature touched: under Features. The app takes off those they have, in that order, as many as are asked for."),
      n(18, "Aura Expansion", ["roll"], "The Aura of Protection reaches 30 feet: that is how far off an ally can stand in it."),
      epicBoon,
    ],
    sub: [
      n(7, "Aura of Devotion", ["roll"], "They cannot be Charmed unless they are Incapacitated: that card is not given them, and one they have does not count. Nor can the allies who stand in their aura: a Charmed card of theirs does not count while they stand there, and a spell or a feature leaves none on them."),
      n(15, "Smite of Protection", ["yours"], "After they cast Divine Smite, they and their allies in the aura are behind Half Cover until the start of their next turn: choose Half Cover on attacks made against them."),
      n(20, "Holy Nimbus", ["counted", "yours"], "Once before a Long Rest, or again for a level 5 spell slot: under Features, for ten minutes. An enemy that starts its turn in the aura takes Radiant damage equal to their Charisma modifier plus their Proficiency Bonus, dealt there by the app. Advantage on a saving throw a Fiend or an Undead forces on them is yours to tick."),
    ],
  },
  ranger: {
    own: [
      n(6, "Roving", ["sheet", "story"], "Their Speed is 10 feet more while they wear no Heavy armor: the steps add it. They swim as fast as they walk, and the map of a fight reckons with it. They climb as fast as well: for the story."),
      n(9, "Expertise", ["choice", "sheet"], "Expertise in two more of their skills, chosen in the steps."),
      n(10, "Tireless", ["counted"], "As many times before a Long Rest as their Wisdom modifier, at least once: under Features they gain 1d8 plus their Wisdom modifier in Temporary Hit Points. A Short Rest takes one level of Exhaustion off them: the app changes the card as the rest ends."),
      n(13, "Relentless Hunter", ["roll"], "Damage cannot break their Concentration on Hunter's Mark: the app asks no saving throw to keep it."),
      n(14, "Nature's Veil", ["counted", "roll"], "As many times before a Long Rest as their Wisdom modifier, at least once: under Features they are Invisible until the end of their next turn. In a fight the app keeps that on them until then."),
      n(17, "Precise Hunter", ["roll"], "Advantage on attack rolls against the creature marked by their Hunter's Mark: the app knows whom the mark is on, and rolls those attacks with Advantage."),
      n(18, "Feral Senses", ["roll", "story"], "Blindsight within 30 feet. A Mirror Image's duplicates do nothing against their attack rolls: the app throws no d6 for them. The rest is for the story."),
      epicBoon,
      n(20, "Foe Slayer", ["roll"], "Their Hunter's Mark adds a d10 to a hit in place of a d6: the app rolls it."),
    ],
    sub: [
      n(7, "Defensive Tactics", ["choice", "yours"], "Escape the Horde or Multiattack Defense, chosen in the steps. Either means Disadvantage on certain attacks against them: tick Disadvantage on those."),
      n(11, "Superior Hunter's Prey", ["counted"], "Once a turn, when they damage the creature marked by their Hunter's Mark, the mark's extra damage also strikes another creature within 30 feet of it: under Features the app rolls it and deals it."),
      n(15, "Superior Hunter's Defense", ["counted"], "A Reaction when they take damage: under Features half of it is given back, as Resistance to it would."),
    ],
  },
  rogue: {
    own: [
      n(7, "Evasion", ["roll"], "Where a spell's Dexterity saving throw halves its damage, they take none on a success and half on a failure, unless Incapacitated. The app does so when the spell is cast."),
      n(7, "Reliable Talent", ["roll"], "On a check with a skill or a tool they are proficient in, a 9 or lower on the d20 counts as 10, in every roll the app makes for them."),
      n(11, "Improved Cunning Strike", ["roll"], "Two Cunning Strike effects with one Sneak Attack, each paid for in dice: tick both on the attack."),
      n(14, "Devious Strikes", ["roll", "counted"], "Daze for 2d6, Knock Out for 6d6 and Obscure for 3d6 join the Cunning Strike ticks on the attack. The saving throw each asks of the target is rolled under Features. In a fight the app keeps Unconscious and Blinded for as long as the book has them; Daze is told in the line."),
      n(15, "Slippery Mind", ["sheet"], "Proficient in Wisdom and Charisma saving throws. The steps put it on the sheet."),
      n(18, "Elusive", ["roll"], "No attack roll has Advantage against them unless they are Incapacitated. The app takes the Advantage off an attack it rolls against them."),
      epicBoon,
      n(20, "Stroke of Luck", ["counted"], "Once before a Short or a Long Rest, after a d20 roll of theirs fails: under Features the die counts as a 20."),
    ],
    sub: [
      n(9, "Supreme Sneak", ["roll", "yours"], "Stealth Attack joins the Cunning Strike ticks, for 1d6: hidden, the attack does not give them away if they end the turn behind Three-Quarters or Total Cover. Staying hidden is yours to say."),
      n(13, "Use Magic Device", ["yours"], "They attune to four magic items, a 6 on a d6 saves an item's charges, and any Spell Scroll can be used, one above level 1 after an Intelligence (Arcana) check against DC 10 plus the spell's level. Roll those under Roll."),
      n(17, "Thief's Reflexes", ["roll"], "Two turns in the first round of a fight, the second at their Initiative minus 10. The app gives them both."),
    ],
  },
  sorcerer: {
    own: [
      n(7, "Sorcery Incarnate", ["counted"], "With no use of Innate Sorcery left, 2 Sorcery Points switch it on under Features. While it is on, Cast takes two Metamagic options for one spell."),
      epicBoon,
      n(20, "Arcane Apotheosis", ["counted"], "While Innate Sorcery is on, one Metamagic option on each of their turns costs no Sorcery Points: the app leaves the dearest one on a casting unpaid."),
    ],
    sub: [
      n(6, "Elemental Affinity", ["choice", "sheet", "roll"], "Acid, Cold, Fire, Lightning or Poison, chosen in the steps. Resistance to it is put on the sheet, and the app adds their Charisma modifier to one damage roll of a spell that deals it."),
      n(14, "Dragon Wings", ["counted"], "Once before a Long Rest, or again for 3 Sorcery Points: under Features, wings and a Fly Speed of 60 feet for an hour."),
      n(18, "Dragon Companion", ["spells", "counted", "yours"], "Summon Dragon is cast once before a Long Rest without a spell slot, and the app counts that casting. Cast so, it can last a minute without Concentration: that is yours to say."),
    ],
  },
  warlock: {
    own: [
      n(9, "Contact Patron", ["spells", "counted"], "Contact Other Plane is always prepared, and once before a Long Rest it is cast without a spell slot to reach their patron, its saving throw succeeding by itself. The steps put it on the sheet, and the app counts the free casting."),
      n(11, "Mystic Arcanum", ["choice", "spells", "counted"], "One Warlock spell of level 6, and one of level 7, 8 and 9 at levels 13, 15 and 17, chosen in the steps. Each is cast once before a Long Rest without a spell slot, and the app counts it."),
      epicBoon,
      n(20, "Eldritch Master", ["counted"], "Magical Cunning brings back every spent Pact Magic slot."),
    ],
    sub: [
      n(6, "Dark One's Own Luck", ["counted"], "As many times before a Long Rest as their Charisma modifier, at least once: under Features 1d10 is added to an ability check or a saving throw of theirs just rolled."),
      n(10, "Fiendish Resilience", ["counted", "roll"], "After a Short or a Long Rest, one damage type other than Force is chosen under Features, and the app halves that damage until another is chosen."),
      n(14, "Hurl Through Hell", ["counted"], "Once before a Long Rest, or again for a Pact Magic slot, after a hit: under Features the target makes a Charisma saving throw against their spell save DC, rolled by the app. Failed, it takes 8d10 Psychic damage unless it is a Fiend by its sheet, and is gone and Incapacitated until the end of their next turn."),
    ],
  },
  wizard: {
    own: [
      n(18, "Spell Mastery", ["choice", "spells"], "One level 1 and one level 2 spell with a casting time of an action, chosen in the steps. Both are always prepared and are cast at their own level without a spell slot, as often as they like."),
      epicBoon,
      n(20, "Signature Spells", ["choice", "spells", "counted"], "Two level 3 spells, chosen in the steps. Both are always prepared, and each is cast once at level 3 without a spell slot before a Short or a Long Rest: under Cast, and the app counts it."),
    ],
    sub: [
      n(6, "Sculpt Spells", ["yours"], "As many creatures as 1 plus the spell's level are safe from an Evocation spell of theirs: leave them out of its targets."),
      n(10, "Empowered Evocation", ["roll"], "The app adds their Intelligence modifier to one damage roll of a Wizard spell of the Evocation school."),
      n(14, "Overchannel", ["roll", "counted"], "A tick when a Wizard spell that deals damage is cast with a slot of level 1 to 5: its damage dice all count as their highest number. From the second time before a Long Rest it costs them Necrotic damage, 2d12 for each level of the slot and 1d12 more each time after, which the app rolls and deals."),
    ],
  },
};

/** What each class gives, level 1 to 20, with the features of the one subclass the rule book prints for it. */
export const CLASS_NOTES: Readonly<Record<ClassKey, ClassNotes>> = Object.fromEntries(
  CLASS_KEYS.map((key) => [key, { own: [...NOTES_LOW[key].own, ...NOTES_HIGH[key].own], sub: { ...NOTES_LOW[key].sub, features: [...NOTES_LOW[key].sub.features, ...NOTES_HIGH[key].sub] } }]),
) as Record<ClassKey, ClassNotes>;

/** What a class gives up to a level, in the order the levels bring it. With `sub`, the features of the book's subclass too. */
export function featuresAt(cls: string, level: number, sub: boolean, mine?: OwnSubclass, feat: readonly OwnSubclass["features"][number][] = []): FeatureNote[] {
  const key = classKeyOf(cls);
  if (!key) return [];
  const notes = CLASS_NOTES[key];
  const own = notes.own.filter((f) => f.level <= level);
  const more = mine?.cls === key ? mine.features.filter((f) => f.level <= level).map(ownNote) : sub ? notes.sub.features.filter((f) => f.level <= level) : [];
  return [...own, ...more, ...feat.filter((f) => f.level <= level).map(ownNote)].sort((a, b) => a.level - b.level);
}

/** A feature of a subclass a world made for itself, as a note beside the book's. */
function ownNote(f: OwnSubclass["features"][number]): FeatureNote {
  const ways: Way[] = [
    ...(f.gives ? (["sheet"] as const) : []),
    ...(f.hits || f.checks || f.uses ? (["roll"] as const) : []),
    ...(f.counts ? (["counted"] as const) : []),
    ...(f.picks || f.gives?.skills || f.gives?.tools ? (["choice"] as const) : []),
    ...(f.gives?.spells ? (["spells"] as const) : []),
    ...(f.yours ? (["yours"] as const) : []),
  ];
  return { level: f.level, name: f.name, ways: ways.length > 0 ? ways : ["story"], does: f.yours ? `${f.does} Left to you: ${f.yours}` : f.does };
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
/** What a Barbarian, a Monk or a Ranger walks faster by, with no armour that forbids it. */
export function speedBonus(cls: string, level: number): number {
  const key = classKeyOf(cls);
  if (key === "barbarian") return level >= 5 ? 10 : 0;
  // classes/ranger/ranger-class-features/level-6-roving
  if (key === "ranger") return level >= 6 ? 10 : 0;
  if (key === "monk") return at(CLASS_COLUMNS.unarmoredMovement, level);
  return 0;
}
/** How many attacks one Attack action gives them: "If you gain the Extra Attack feature from more than one class, the features don’t stack." */
export const attacksOf = (c: Pick<Character, "cls" | "level" | "also"> | null | undefined): number => (c ? Math.max(...partsOf(c).map((p) => attacksATurn(p.cls, p.level))) : 1);
/** How many kinds of weapon they use the mastery property of, by every class that gives it. */
export const masteriesOf = (c: Pick<Character, "cls" | "level" | "also">): number => partsOf(c).reduce((n, p) => n + masteryCount(p.cls, p.level), 0);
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
  /** The species of the rule book whose traits count for them, as its table names it: "orc". Left out for none. */
  species?: string;
  /** What they chose of what that species offers. */
  born?: Born;
  /** The subclass their world made for itself, when they took one in place of the book's. */
  own?: OwnSubclass;
  /** The features of a feat the rule book does not print, which a background of their world gave them (rulebook-background.ts). */
  feat?: readonly OwnSubclass["features"][number][];
  /** The tools they are proficient with, for what is made with one. */
  tools?: readonly string[];
  /** The Heavy armor they wear, by its name (src/shared/rulebook-armor.ts). Left out for none, or for a sheet that does not say what is worn. */
  heavy?: string;
  /** Their sheet says they wear armour or carry a Shield. */
  clad?: true;
  /** They carry a Shield, by what the sheet says is worn. */
  shield?: true;
  /**
   * Of somebody with levels in more than one class: one of these for each of them, with the level in it and nothing of
   * the others, and last one of the person, of no class and of the character's level, with the species and the feats.
   * What is asked here of somebody is asked of each. The rest of this record is then the first class's.
   */
  parts?: readonly ClassState[];
  /** In one of several classes, what it counts under another name, because another class counts one called the same. */
  renames?: Readonly<Record<string, string>>;
}

/** Each of somebody's classes by itself, and the person: one and the same for somebody of one class. */
export const statesOf = (s: ClassState | null | undefined): readonly ClassState[] => (s ? (s.parts ?? [s]) : []);
/** Them as one of that class, or nothing when they have no level in it. */
export const stateIn = <S extends Pick<ClassState, "cls"> & { parts?: readonly ClassState[] }>(s: S | null | undefined, key: ClassKey): S | ClassState | undefined => (s?.parts ? s.parts.find((p) => p.cls === key) : s && classKeyOf(s.cls) === key ? s : undefined);

/**
 * Which of the book's species counts for a character: the one the sheet
 * names, or for a species a world made for itself the one it plays as, which
 * the server works out each time it reads a sheet and keeps in `kin`.
 */
export function kinOf(c: { species: string | null; kin?: string }): string | undefined {
  if (c.kin) return c.kin;
  return c.species?.startsWith("species:") ? c.species.slice("species:".length) : undefined;
}

/** What a sheet says its character is, or nothing for a sheet that names no class of the book. */
export function classStateOf(sheet: Pick<Sheet, "character" | "scores" | "proficiency" | "worn"> & Partial<Pick<Sheet, "tools">>): ClassState | null {
  const c = sheet.character;
  if (!c || !classKeyOf(c.cls)) return null;
  if (isMulti(c)) {
    const whole = oneState(sheet)!;
    const { own: _own, metamagic: _metamagic, picks: _picks, ...person } = whole;
    const both = classLevel(c, "cleric") > 0 && classLevel(c, "paladin") > 0;
    const parts = partsOf(c).map((p): ClassState => {
      const { species: _s, born: _b, feat: _f, ...mine } = oneState({ ...sheet, character: p })!;
      const key = classKeyOf(p.cls)!;
      // Each class's Channel Divinity is its own, with the uses its table gives and the effects it names, so the two are counted apart.
      return { ...mine, cls: key, ...(both && key === "paladin" ? { renames: { "channel-divinity": "channel-divinity:paladin" } } : {}) };
    });
    // What they chose in any of their classes is theirs, for whatever asks no more than that.
    const chosen: Record<string, readonly string[]> = {};
    for (const p of parts) for (const [id, list] of Object.entries(p.picks ?? {})) chosen[id] = [...new Set([...(chosen[id] ?? []), ...(list ?? [])])];
    return { ...whole, picks: chosen, parts: [...parts, { ...person, cls: "", level: totalLevel(c), sub: false }] };
  }
  return oneState(sheet);
}
function oneState(sheet: Parameters<typeof classStateOf>[0]): ClassState | null {
  const c = sheet.character;
  if (!c || !classKeyOf(c.cls)) return null;
  const picks: Record<string, readonly string[] | undefined> = { ...(c.choices?.picks ?? (c.masteries ? { masteries: c.masteries } : {})) };
  // What a subclass of their world lets them choose stands beside the class's own choices under names that cannot be theirs.
  if (c.own) for (const [id, list] of Object.entries(c.path?.picks ?? {})) picks[`${OWN}${id}`] = list;
  const species = kinOf(c);
  const heavy = hindersOf(sheet).heavy;
  const feat = featFeatures(c);
  return {
    cls: c.cls,
    level: c.level,
    sub: c.choices?.subclass === true && !c.own,
    scores: sheet.scores,
    proficiency: sheet.proficiency,
    metamagic: picks.metamagic ?? [],
    picks,
    ...(species ? { species } : {}),
    ...(c.born ? { born: c.born } : {}),
    ...(c.own ? { own: c.own } : {}),
    ...(feat.length > 0 ? { feat } : {}),
    ...(sheet.tools ? { tools: sheet.tools } : {}),
    ...(heavy ? { heavy } : {}),
    ...(clad(sheet) ? { clad: true as const } : {}),
    ...(sheet.worn?.shield ? { shield: true as const } : {}),
  };
}

/**
 * How many attacks someone's class gives them with one Attack action:
 * "You can attack twice instead of once whenever you take the Attack action
 * on your turn" at level 5 for five classes, and a Fighter's Two and Three
 * Extra Attacks at 11 and 20.
 */
export function attacksATurn(cls: string | undefined, level: number): number {
  const key = classKeyOf(cls);
  if (level < 5 || !key || !["barbarian", "fighter", "monk", "paladin", "ranger"].includes(key)) return 1;
  if (key !== "fighter") return 2;
  return level >= 20 ? 4 : level >= 11 ? 3 : 2;
}

const mod = (s: ClassState, a: Ability): number => abilityModifier(s.scores[a]);
const hasSub = (s: ClassState): boolean => s.sub && s.level >= SUBCLASS_LEVEL;

// ---- what is counted -----------------------------------------------------------------------

/**
 * Which rest brings something back: "short" a Short or a Long Rest brings all
 * of it back; "long" only a Long Rest does; "one-short" a Short Rest brings
 * one back and a Long Rest all ("You regain one expended use when you finish
 * a Short Rest, and you regain all expended uses when you finish a Long Rest").
 * "one-long" a Long Rest takes one off what is spent, however much that is: it
 * is there again when nothing is ("until you finish 2d4 Long Rests").
 * "state" is for a subclass of the world's own: all of it when `with` begins.
 * "after-short" is for what is done as a Short Rest ends ("Whenever you finish
 * a Short Rest, you can study your spellbook"): there is none of it until a
 * Short Rest fills it, and a Long Rest empties it again.
 * "given" is for what somebody else gives them: there is none of it until then,
 * and no rest does anything to it.
 * "turn" is there again when a turn of theirs begins, and outside a fight at once.
 */
export type Back = "short" | "long" | "one-short" | "one-long" | "state" | "after-short" | "given" | "turn";

export interface Resource {
  id: string;
  name: string;
  /** The feature it comes from, as the class's table names it. */
  feature: string;
  max: number;
  /** Counted in uses, or in points that are spent several at a time. */
  unit: "use" | "point" | "die";
  back: Back;
  /** What brings it back when it begins, for "state": "rage". */
  with?: string;
  /** Only kept count of, never run out of: how often Relentless Rage was used since a rest. The screen does not list it. */
  tally?: true;
  /** There is none of it until something fills it, and a Long Rest empties it: a ward. */
  empty?: true;
  /** All of it is back when they roll Initiative, too. */
  fight?: true;
}

/** The level a Wizard's Memorize Spell comes at (classes/wizard/wizard-class-features/level-5-memorize-spell). */
export const MEMORIZE_LEVEL = 5;

export const BACK_WORDS: Readonly<Record<Back, string>> = {
  short: "All back with a Short or a Long Rest.",
  long: "All back with a Long Rest.",
  "one-short": "One back with a Short Rest, all with a Long Rest.",
  "one-long": "Back with a Long Rest.",
  state: "All back the next time that begins, and with a Long Rest.",
  given: "Somebody gives it to them.",
  turn: "Back when their next turn starts.",
  "after-short": "It is there again when a Short Rest ends, until it is used or a Long Rest ends.",
};

/** What an Orc's Relentless Endurance is counted as. Nothing presses it: a blow that would bring them to 0 Hit Points spends it. */
export const ENDURE = "relentless-endurance";

/**
 * What a species gives that is counted (character-origins/character-species/species-descriptions).
 * An Orc's Adrenaline Rush: "a number of times equal to your Proficiency
 * Bonus, and you regain all expended uses when you finish a Short or Long
 * Rest". Relentless Endurance: "Once you use this trait, you can't do so
 * again until you finish a Long Rest." A Dwarf's Stonecunning: "a number of
 * times equal to your Proficiency Bonus, and you regain all expended uses when
 * you finish a Long Rest." A Goliath's Large Form and a Dragonborn's Draconic
 * Flight, both from character level 5: "Once you use this trait, you can't
 * use it again until you finish a Long Rest."
 */
/** What a Goliath's Giant Ancestry is counted as, whichever gift it is. */
export const GIANT = "giant-ancestry";
/** What a Human regains with each Long Rest, and spends to roll a die again. */
export const INSPIRATION = "heroic-inspiration";

function speciesResources(s: ClassState, L: number): Resource[] {
  const one = (id: string, name: string, max: number, back: Back): Resource => ({ id, name, feature: name, max, unit: "use", back });
  switch (s.species) {
    case "orc":
      return [one("adrenaline-rush", "Adrenaline Rush", s.proficiency, "short"), one(ENDURE, "Relentless Endurance", 1, "long")];
    case "dwarf":
      return [one("stonecunning", "Stonecunning", s.proficiency, "long")];
    case "goliath": {
      const gift = giftOf(s.born?.gift);
      return [...(gift ? [one(GIANT, gift.name, s.proficiency, "long")] : []), ...(L >= 5 ? [one("large-form", "Large Form", 1, "long")] : [])];
    }
    case "dragonborn":
      return [...(dragonOf(s.born?.ancestry) ? [one("breath-weapon", "Breath Weapon", s.proficiency, "long")] : []), ...(L >= 5 ? [one("draconic-flight", "Draconic Flight", 1, "long")] : [])];
    case "gnome":
      // "You can have three such devices in existence at a time, and each falls apart 8 hours after its creation": no longer than a Long Rest.
      return s.born?.lineage === "rock" ? [one("clockwork", "Clockwork devices", 3, "long")] : [];
    case "human":
      // "You gain Heroic Inspiration whenever you finish a Long Rest."
      return [one(INSPIRATION, "Heroic Inspiration", 1, "long")];
    default:
      return [];
  }
}

/** Heroic Inspiration for somebody whose species does not bring it: there once somebody has given it to them. */
export const GIVEN_INSPIRATION: Resource = { id: INSPIRATION, name: "Heroic Inspiration", feature: "Heroic Inspiration", max: 1, unit: "use", back: "given" };

/** The level somebody has in one class: 0 for none. */
export const levelIn = (s: ClassState | null | undefined, key: ClassKey): number => stateIn(s, key)?.level ?? 0;

/** Everything a character of this class, level and species counts. */
export function resourcesOf(s: ClassState): Resource[] {
  if (s.parts) {
    const twice = s.parts.some((p) => p.renames);
    return s.parts.flatMap((p) => resourcesOf(p).map((r) => ({ ...r, id: p.renames?.[r.id] ?? r.id, ...(twice && r.id === "channel-divinity" ? { name: `${r.name} (${p.renames ? "Paladin" : "Cleric"})` } : {}) })));
  }
  const key = classKeyOf(s.cls);
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const out: Resource[] = [];
  const add = (id: string, name: string, feature: string, max: number, unit: Resource["unit"], back: Back): void => {
    if (max > 0) out.push({ id, name, feature, max, unit, back });
  };
  const tally = (id: string, name: string, back: Back): void => {
    out.push({ id, name, feature: name, max: TALLY_MOST, unit: "use", back, tally: true });
  };
  const sub = hasSub(s);
  switch (key) {
    case "barbarian":
      add("rage", "Rage", "Rage", at(CLASS_COLUMNS.rages, L), "use", "one-short");
      // "Each time you use this feature after the first, the DC increases by 5. When you finish a Short or Long Rest, the DC resets to 10."
      if (L >= 11) tally("relentless-rage", "Relentless Rage", "short");
      if (L >= 15) add("persistent-rage", "Persistent Rage", "Persistent Rage", 1, "use", "long");
      if (sub && L >= 14) add("intimidating-presence", "Intimidating Presence", "Intimidating Presence", 1, "use", "long");
      break;
    case "bard":
      add("bardic-inspiration", "Bardic Inspiration", "Bardic Inspiration", Math.max(1, mod(s, "cha")), "use", L >= 5 ? "short" : "long");
      break;
    case "cleric":
      add("channel-divinity", "Channel Divinity", "Channel Divinity", at(CLASS_COLUMNS.clericChannel, L), "use", "one-short");
      if (L >= 10) add("divine-intervention", "Divine Intervention", "Divine Intervention", 1, "use", "one-long");
      break;
    case "druid":
      add("wild-shape", "Wild Shape", "Wild Shape", at(CLASS_COLUMNS.wildShape, L), "use", "one-short");
      if (L >= 5) add("wild-resurgence", "Wild Resurgence's spell slot", "Wild Resurgence", 1, "use", "long");
      if (sub && L >= 6) {
        add("natural-recovery-spell", "Natural Recovery's Circle spell", "Natural Recovery", 1, "use", "long");
        add("natural-recovery", "Natural Recovery's spell slots", "Natural Recovery", 1, "use", "long");
      }
      if (L >= 20) add("nature-magician", "Nature Magician", "Archdruid", 1, "use", "long");
      break;
    case "fighter":
      add("second-wind", "Second Wind", "Second Wind", at(CLASS_COLUMNS.secondWind, L), "use", "one-short");
      if (L >= 2) add("action-surge", "Action Surge", "Action Surge", L >= 17 ? 2 : 1, "use", "short");
      // "You can use this feature twice before a Long Rest starting at level 13 and three times before a Long Rest starting at level 17."
      if (L >= 9) add("indomitable", "Indomitable", "Indomitable", L >= 17 ? 3 : L >= 13 ? 2 : 1, "use", "long");
      break;
    case "monk":
      add("focus", "Focus Points", "Monk's Focus", at(CLASS_COLUMNS.focus, L), "point", "short");
      if (L >= 2) add("uncanny-metabolism", "Uncanny Metabolism", "Uncanny Metabolism", 1, "use", "long");
      if (sub && L >= 6) add("wholeness-of-body", "Wholeness of Body", "Wholeness of Body", Math.max(1, mod(s, "wis")), "use", "long");
      break;
    case "paladin":
      add("lay-on-hands", "Lay On Hands", "Lay On Hands", 5 * L, "point", "long");
      add("channel-divinity", "Channel Divinity", "Channel Divinity", at(CLASS_COLUMNS.paladinChannel, L), "use", "one-short");
      if (sub && L >= 20) add("holy-nimbus", "Holy Nimbus", "Holy Nimbus", 1, "use", "long");
      break;
    case "ranger":
      if (L >= 10) add("tireless", "Tireless", "Tireless", Math.max(1, mod(s, "wis")), "use", "long");
      if (L >= 14) add("natures-veil", "Nature's Veil", "Nature's Veil", Math.max(1, mod(s, "wis")), "use", "long");
      break;
    case "rogue":
      if (L >= 20) add("stroke-of-luck", "Stroke of Luck", "Stroke of Luck", 1, "use", "short");
      break;
    case "sorcerer":
      add("innate-sorcery", "Innate Sorcery", "Innate Sorcery", 2, "use", "long");
      add("sorcery-points", "Sorcery Points", "Font of Magic", at(CLASS_COLUMNS.sorceryPoints, L), "point", "long");
      if (L >= 5) add("sorcerous-restoration", "Sorcerous Restoration", "Sorcerous Restoration", 1, "use", "long");
      if (sub && L >= 14) add("dragon-wings", "Dragon Wings", "Dragon Wings", 1, "use", "long");
      break;
    case "warlock":
      if (L >= 2) add("magical-cunning", "Magical Cunning", "Magical Cunning", 1, "use", "long");
      if (sub && L >= 6) add("dark-ones-own-luck", "Dark One's Own Luck", "Dark One's Own Luck", Math.max(1, mod(s, "cha")), "use", "long");
      if (sub && L >= 14) add("hurl-through-hell", "Hurl Through Hell", "Hurl Through Hell", 1, "use", "long");
      // classes/warlock/eldritch-invocation-options/gift-of-the-protectors: "Once this magic is triggered, no creature can
      // benefit from it until you finish a Long Rest." Nothing presses it: the blow it answers spends it.
      if (hasPage(s)) add(PAGE, "Gift of the Protectors", "Eldritch Invocations", 1, "use", "long");
      break;
    case "wizard":
      add("arcane-recovery", "Arcane Recovery", "Arcane Recovery", 1, "use", "long");
      // classes/wizard/wizard-class-features/level-5-memorize-spell: "Whenever you finish a Short Rest".
      if (L >= MEMORIZE_LEVEL) add("memorize-spell", "Memorize Spell", "Memorize Spell", 1, "use", "after-short");
      // "you can't cast them in this way again until you finish a Short or Long Rest"
      if (L >= 20) {
        add("signature-spell-1", "First Signature Spell", "Signature Spells", 1, "use", "short");
        add("signature-spell-2", "Second Signature Spell", "Signature Spells", 1, "use", "short");
      }
      // "Each time you use this feature again before finishing a Long Rest, the Necrotic damage per spell level increases by 1d12."
      if (sub && L >= 14) tally("overchannel", "Overchannel", "long");
      break;
    default:
      break;
  }
  out.push(...ownResources(s), ...speciesResources(s, L));
  return out;
}

/** "2 uses", "1 use", "15 points". */
export function countWords(r: Pick<Resource, "unit">, count: number): string {
  return r.unit === "die" ? `${count} ${count === 1 ? "die" : "dice"}` : `${count} ${r.unit}${count === 1 ? "" : "s"}`;
}

// ---- what lasts for a while ------------------------------------------------------------------

/** Something a feature switches on, and what ends it besides the player. */
export const STATES: Readonly<Record<string, { name: string; ends: readonly ("fight" | "scene" | "short" | "long")[]; /** It also ends when they have the Incapacitated condition, as someone at 0 Hit Points has. */ out?: true }>> = {
  // classes/barbarian/barbarian-class-features/level-1-rage: "it ends early if you don Heavy armor or have the Incapacitated condition".
  rage: { name: "Rage", ends: ["fight", "scene", "short", "long"], out: true },
  "innate-sorcery": { name: "Innate Sorcery", ends: ["fight", "scene", "short", "long"] },
  "sacred-weapon": { name: "Sacred Weapon", ends: ["scene", "short", "long"] },
  // classes/druid/druid-class-features/level-2-wild-shape: "or until you use Wild Shape again, have the Incapacitated condition, or die".
  "wild-shape": { name: "Wild Shape", ends: ["long"], out: true },
  // classes/monk/monk-class-features/level-18-superior-defense: "for 1 minute or until you have the Incapacitated condition".
  "superior-defense": { name: "Superior Defense", ends: ["fight", "scene", "short", "long"], out: true },
  "holy-nimbus": { name: "Holy Nimbus", ends: ["scene", "short", "long"] },
  "dragon-wings": { name: "Dragon Wings", ends: ["short", "long"] },
  // A Goliath's Large Form and a Dragonborn's Draconic Flight: "lasts for 10 minutes", "last for 10 minutes".
  "large-form": { name: "Large Form", ends: ["scene", "short", "long"] },
  // Draconic Flight besides: "or until you retract the wings (no action required) or have the Incapacitated condition".
  "draconic-flight": { name: "Draconic Flight", ends: ["scene", "short", "long"], out: true },
  // "which last for a number of days equal to your Monk level": nothing but the Monk ends it.
  "quivering-palm": { name: "Quivering Palm's vibrations", ends: [] },
};

// ---- a feature used, as the story keeps it ---------------------------------------------------------

/** A saving throw a feature asked of someone, as it came out. */
export interface UseSave {
  targetId: number;
  target: string;
  ability: Ability;
  /** Set when it was a check with a skill, and no saving throw. */
  skill?: SkillId;
  dc: number;
  /** The d20s as they fell: two with Advantage or Disadvantage, none when it failed without a roll. */
  dice: number[];
  mode: "normal" | "advantage" | "disadvantage";
  bonus: number;
  /** What it came to, where that is more than the die and the bonus: a feature counted a low die, or a low total, as higher. */
  total?: number;
  success: boolean;
  because: string[];
}

/** What a saving throw or a check came to: the die that counted and what was added, or what a feature counts that as. */
export function saveTotal(s: Pick<UseSave, "dice" | "mode" | "bonus" | "total">): number {
  return s.total ?? (s.mode === "advantage" ? Math.max(...s.dice) : s.mode === "disadvantage" ? Math.min(...s.dice) : (s.dice[0] ?? 0)) + s.bonus;
}

/** How a use takes somebody elsewhere: in a blink, in one jump with their legs, or out of a tree and into another (rulebook-board.ts). */
export type Jump = { feet: number; leaps?: true; trees?: number; unseen?: true };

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
  /** It takes them somewhere else, this many feet away at the most: in a blink, or in one jump (rulebook-rushes.ts). */
  jump?: Jump;
  /** What they concentrate on from then on that is no spell: a Harpy's song, by its name (rulebook-song.ts). */
  sings?: string;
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
  /** How long what it switched on lasts, where the book counts that in hours: the hours, and what the story's clock read when it began. */
  lasts?: { hours: number; since: string };
  /** A prepared spell it swapped for another of their spellbook, on the sheet that is kept. */
  swaps?: { out: string; into: string };
  /** Saving throws it asked for. */
  saves?: UseSave[];
  /** Whom a Search found, who are hidden no longer (rulebook-search.ts). */
  found?: { personId: number; who: string }[];
  /** What it did to Hit Points, person by person. `held`: what became of a spell they were concentrating on. */
  results?: { book: BookEvent; stood: Stood; held?: Held }[];
  /** How many of their Hit Point Dice it spent outside a rest: Lifedrinker's one, on the line of the hit it went with. */
  hitDice?: number;
  /** A name written on the page of their Book of Shadows, or erased from it. Who is on the page is read back from these (rulebook-page.ts). */
  page?: PageChange;
  /** Who is said to stand in their Aura of Protection from now on, all of them: the newest saying of a scene is how things stand (rulebook-aura.ts). */
  aura?: number[];
  /** What it did to the hit it answered, which the attack made again carries out. */
  answer?: Pick<HitAnswer, "halve" | "less" | "off" | "resist" | "guard">;
  /** It answered the last blow they took: one Reaction for one blow. */
  answered?: true;
  /** Whose blow it answered, when it was somebody else's. */
  answeredFor?: number;
  /** It answered with no Reaction of theirs, so the Reaction they have can still answer the same blow. */
  goesOn?: true;
  /** What the blow it answered still does, once it has. */
  left?: number;
  /** The attack roll it answered, as that counts now. */
  rollNow?: { mode: "normal" | "advantage" | "disadvantage"; used: number; ac: number };
  /** It rolled the free die a subclass gives once a turn. */
  spared?: true;
  /** Its number is one of the dice another use kept: which use, and the number. `all`: the others are gone with it. */
  drew?: { from: string; n: number; all?: true };
  /** It threw the Bardic Inspiration die this person held, which is gone (rulebook-mend.ts). */
  dieOf?: number;
  /** It threw and spent one Hit Point Die of this person. */
  hitDieOf?: number;
  /** The thing it took a use of. */
  kit?: string;
  /** The thing it made, theirs until their next Long Rest ends. */
  made?: string;
  /** What their companion was told to do with it. */
  order?: CompanionOrder;
  /** A Bard's inspiring: who holds the Bardic Inspiration die now, and what the story's clock read (rulebook-mend.ts). */
  inspires?: Inspires;
  /** The numbers and what is left to do, for the player's screen only. */
  notes: string[];
}

/** What changes what someone has left, in the order it happened. */
export type UseEvent =
  | { type: "use"; personId: number; spent: readonly { id: string; by: number }[]; on?: string; off?: string }
  | { type: "rest"; personId: number; kind: "short" | "long" }
  /** They can no longer act: dropped to 0 Hit Points, or under a condition that leaves them Incapacitated. `unconscious`: it is that one, or 0 Hit Points, which gives it. */
  | { type: "out"; personId: number; unconscious: boolean }
  /** They threw a d20 for an attack roll, a check or a saving throw. */
  | { type: "rolled"; personId: number }
  | { type: "scene" }
  /** Initiative was rolled: a fight began. */
  | { type: "fight-start" }
  /** Whose turn it is from here on, in a fight. */
  | { type: "turn"; personId: number }
  | { type: "fight-end" };

export interface UseState {
  /** How much of each counted thing is spent, by its id. */
  spent: Record<string, number>;
  /** What is switched on now: keys of STATES. */
  on: string[];
  /** Their Rage ended with the blow that brought them down, and they have done nothing since: what Relentless Rage answers. */
  fell?: true;
}

/** Reads what one person has spent and switched on back from everything that happened in the story. */
export function usesOf(events: readonly UseEvent[], personId: number, resources: readonly Resource[], own: ReturnType<typeof ownStates> = {}): UseState {
  const spent: Record<string, number> = Object.fromEntries(resources.filter((r) => r.empty || r.back === "after-short" || r.back === "given").map((r) => [r.id, r.max]));
  let on: string[] = [];
  let fell = false;
  const ending = (what: "fight" | "scene" | "short" | "long" | "roll"): void => {
    on = on.filter((id) => !((STATES[id] ?? own[id])?.ends as readonly string[] | undefined)?.includes(what));
    together();
  };
  /** What lasts only as long as something else does. */
  const together = (): void => {
    on = on.filter((id) => !own[id]?.with || on.includes(own[id].with));
  };
  let fighting = false;
  const fill = (which: (r: Resource) => boolean): void => {
    for (const r of resources) if (which(r)) spent[r.id] = 0;
  };
  for (const e of events) {
    if (e.type === "scene") {
      ending("scene");
      fell = false;
      fighting = false;
      fill((r) => r.back === "turn");
    } else if (e.type === "fight-start") {
      fighting = true;
      fill((r) => r.back === "turn" || r.fight === true);
    } else if (e.type === "fight-end") {
      ending("fight");
      fighting = false;
      fill((r) => r.back === "turn");
    }
    else if (e.personId !== personId) continue;
    else if (e.type === "turn") fill((r) => r.back === "turn");
    else if (e.type === "rolled") ending("roll");
    else if (e.type === "out") {
      // Persistent Rage, from level 15: "Your Rage ends early if you have the Unconscious condition (not just the Incapacitated condition)".
      const rageHolds = !e.unconscious && resources.some((r) => r.id === "persistent-rage");
      fell ||= on.includes("rage") && !rageHolds;
      on = on.filter((id) => !(STATES[id] ?? own[id])?.out || (id === "rage" && rageHolds));
      together();
    } else if (e.type === "rest") {
      fell = false;
      ending(e.kind);
      for (const r of resources) {
        const now = spent[r.id] ?? 0;
        if (r.back === "given") continue;
        else if (r.back === "after-short") spent[r.id] = e.kind === "short" ? 0 : r.max;
        else if (r.empty) spent[r.id] = e.kind === "long" ? r.max : now;
        else if (r.back === "one-long") spent[r.id] = e.kind === "long" ? Math.max(0, now - 1) : now;
        else if (e.kind === "long" || r.back === "short") spent[r.id] = 0;
        else if (r.back === "one-short") spent[r.id] = Math.max(0, now - 1);
      }
    } else {
      fell = false;
      for (const s of e.spent) if (fighting || resources.find((r) => r.id === s.id)?.back !== "turn") spent[s.id] = Math.max(0, (spent[s.id] ?? 0) + s.by);
      if (e.off) on = on.filter((id) => id !== e.off);
      if (e.on && !on.includes(e.on)) {
        const group = own[e.on]?.group;
        on = [...on.filter((id) => (group === undefined || own[id]?.group !== group) && !(e.on === "wild-shape" && SPECIES_STATES.includes(id))), e.on];
        for (const r of resources) if (r.back === "state" && r.with === e.on) spent[r.id] = 0;
      }
      together();
    }
  }
  return { spent, on, ...(fell ? { fell: true as const } : {}) };
}

/** What is left of each counted thing. */
export function leftOf(resources: readonly Resource[], state: UseState): Record<string, number> {
  return Object.fromEntries(resources.map((r) => [r.id, Math.max(0, r.max - (state.spent[r.id] ?? 0))]));
}

/** What is not back before several Long Rests have gone by: how many are left of them. */
export const restsWords = (rests: number): string => `back after ${rests} more Long Rest${rests === 1 ? "" : "s"}`;

/** What a rest brings back, in words for the player's screen: "Second Wind: 1 use back". Empty when nothing was spent. */
export function backWords(resources: readonly Resource[], state: UseState, kind: "short" | "long"): string[] {
  const out: string[] = [];
  for (const r of resources) {
    const spent = state.spent[r.id] ?? 0;
    // What a Short Rest readies is said whether or not it was used before.
    if (r.back === "after-short") {
      if (kind === "short" && !r.tally) out.push(`${r.name}: ready, once`);
      continue;
    }
    if (spent <= 0 || r.tally || r.empty || r.back === "given") continue;
    if (r.back === "one-long") {
      if (kind === "long") out.push(`${r.name}: ${spent === 1 ? "all back" : restsWords(spent - 1)}`);
      continue;
    }
    const back = kind === "long" || r.back === "short" ? spent : r.back === "one-short" ? 1 : 0;
    if (back > 0) out.push(`${r.name}: ${back >= spent ? "all" : countWords(r, back)} back`);
  }
  return out;
}

// ---- using one --------------------------------------------------------------------------------

/** A Warlock's Gaze of Two Minds, the invocation and its use by one id. */
export const GAZE = "gaze-of-two-minds";

/** Someone in the scene, as a feature that touches them needs to know them. */
export interface UsePerson {
  personId: number;
  name: string;
  hp: number;
  max: number;
  /** Dead, or down at 0 Hit Points. */
  down: boolean;
  dead: boolean;
  /** What has just hurt them, when it is still the last thing that happened to them: how it came. */
  blow?: { how?: "melee" | "ranged"; taken?: number; past?: true; used?: readonly string[] };
  /** What damage does less, nothing or twice as much to them, for a feature that reads it. */
  defences?: { resist: readonly DamageType[]; immune: readonly DamageType[]; vulnerable: readonly DamageType[] };
  /** The book's conditions they have, by key: what a card says and what a line of the fight left on them. */
  conditions?: readonly string[];
  /** They hold a Bardic Inspiration die of this many sides (rulebook-mend.ts), and who gave it. */
  die?: number;
  dieBy?: number;
  /** Their Hit Point Dice: the size of one, and how many are left. Left out with none on the sheet. */
  hitDice?: { die: number; left: number };
  /** What kind of creature they are by their sheet (src/shared/rulebook-kind.ts). Left out where the app does not know: such a one is held to nothing. */
  kind?: CreatureKind;
  /** Their sheet says that kind itself. Without this they are only taken as one. */
  kindSaid?: boolean;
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
  /** That blow, when it is still the last thing that happened to them and the story has not moved on: who dealt it, and what it was taken for. */
  blow?: { by: number | null; byName: string; how?: "melee" | "ranged"; taken?: number; kind?: string; /** What of somebody's own has turned it already, as "own-id/person". */ used?: readonly string[]; /** An attack of a fight, and something has followed it: a Goliath's gift is too late for it. */ past?: true; /** The app has stopped at it. */ held?: true };
  /** The last thing they did this turn was an attack of the Attack action or something done with an action: what follows right after one. */
  acted?: boolean;
  /** This turn a melee attack of theirs was a Critical Hit, or brought someone to 0 Hit Points. */
  felled?: boolean;
  /** What of the story's lines so far bears on when something may be used. */
  just?: Just;
  /** The free die a subclass of their world gives once a turn has been had. */
  spared?: boolean;
  /** What of a subclass of the world's own they used since this turn began. */
  used?: readonly string[];
  /** What they have done to others that still lasts. */
  did?: readonly { personId: number; what: string }[];
  /** The spells they have cast since this turn began. */
  casts?: readonly { spell: string; school: string; slot: boolean; level?: number; action?: boolean }[];
  /** What they carry, where that was ever written down. */
  pack?: readonly Thing[];
  /** How often each thing that wears out has been used in this world: a Healer's Kit has ten uses. */
  kits?: Readonly<Record<string, number>>;
  /** What of their belongings a button uses, and how everyone stands to them for it. Left out where there is nothing of the kind. */
  carries?: Carrying;
  /** The dice a use of the subclass kept since a Long Rest that nothing has drawn yet, by its id. */
  kept?: Readonly<Record<string, readonly number[]>>;
  /** The newest line is an attack that hit and did damage: whose, at whom, and of what type. */
  struck?: { by: number; at: number; kind: string };
  /** The spell they concentrate on, with what was chosen as it was cast. */
  holds?: { spell: string; choice: string };
  /** Their Rage ended with the blow that brought them down, and they have done nothing since. */
  fell?: boolean;
  /** Set while they are in a fight: whether they have moved this turn, whether they are behind enough to hide, and what they have done since the turn that is on began. */
  fight?: { moved: boolean; covered: boolean; mine: boolean; done?: TurnDone };
  /** The companion of theirs that is in the scene: a subclass of the world's own gave it to them. */
  companion?: { personId: number; name: string; id: string; up: boolean; dead: boolean; /** What it did this turn already: what it was told to do, and what it did with its Bonus Action. */ told: boolean; quick: boolean; /** Whoever it is up against in the fight that is on: it helps none of them. */ foes: readonly number[] };
  /** Their familiar, wherever it is: a Warlock's Investment of the Chain Master answers what hurts it. `here`: it is in the scene now. */
  familiar?: { personId: number; name: string; here: boolean; invested: boolean };
  /** The names on the page of their Book of Shadows, in the order they were written: a Warlock's Gift of the Protectors. */
  page?: readonly { personId: number; name: string }[];
  /** Who stands in their Aura of Protection, besides themself: a Paladin's. Measured on a fight's map, and said by the player elsewhere. */
  aura?: readonly { personId: number; name: string }[];
  /** In a fight that is on, who fights on the other side from them. */
  foes?: readonly number[];
  /** The app holds the hit this answers, and makes the attack again with the answer in it (src/shared/rulebook-answers.ts): nothing is typed in and nothing is given back here. */
  answering?: true;
  /** The kinds of damage that hit did. */
  kinds?: readonly string[];
  /** What the fight's map says of who is near enough (src/shared/rulebook-reach.ts). Left out where nothing is measured. */
  reaches?: Reaches;
  /** Their aura is measured on the fight's map, and who stands in it is not for anybody to say. */
  measured?: true;
  /**
   * A Wizard with Memorize Spell: the level 1+ spells they chose to prepare, and the spells of their spellbook that
   * are not prepared and of a level they have spell slots for. What Memorize Spell swaps.
   */
  study?: { prepared: readonly { name: string; level: number }[]; unprepared: readonly { name: string; level: number }[] };
}

/** What the form of a use asks for. */
export type Ask =
  // `first` is who the app already knows it is about (the one just hit, in a fight): the form starts on them.
  | { kind: "target"; label: string; self: boolean; others: boolean; /** Nobody but these. */ only?: number[]; first?: number }
  // `only`: nobody but these can be ticked. `none`: what the form says where that leaves nobody.
  | { kind: "targets"; label: string; only?: number[]; none?: string; /** Whoever does it can be one of them. */ self?: true; most?: number }
  | { kind: "amount"; label: string; min: number; max: number; start: number }
  | { kind: "share"; label: string; total: number; /** Nobody but these. */ only?: number[] }
  | { kind: "choice"; label: string; options: { id: string; name: string }[] }
  // A second thing chosen beside the first: the spell that comes in for the one that goes.
  | { kind: "other"; label: string; options: { id: string; name: string }[] }
  | { kind: "slots"; label: string; budget: number; levels: { level: number; spent: number }[] }
  | { kind: "text"; label: string }
  // A place on the map of a fight, pointed at there. `spill`: what is laid on it, and `at` where that goes when nobody says.
  | { kind: "place"; label: string; spill: string; at: AreaAt };

export interface UseInput {
  target?: number;
  targets?: number[];
  amount?: number;
  share?: { personId: number; amount: number }[];
  choice?: string;
  other?: string;
  slots?: number[];
  text?: string;
  /** The point on the map what is laid goes about. */
  place?: Square;
}

/** One thing that can be used, as the play screen shows it. */
export interface ActionView {
  id: string;
  name: string;
  feature: string;
  /** What pressing it does, in a sentence. */
  says: string;
  /** What it takes of a turn. */
  takes: Takes;
  /** What it takes, for the button: "1 use of Second Wind". Empty when it takes nothing. */
  costs: string;
  asks: Ask[];
  /** Why it cannot be pressed now, or nothing. */
  why: string;
  /** On a fight's map: who is left out of the questions, being too far away or out of sight. */
  beyond?: string[];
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
  /** Added to their total besides, and why: a Fighter's level on the roll Indomitable makes again. */
  plus?: { amount: number; why: string };
  /** Hit Points they regain on a success: Relentless Rage brings a Barbarian at 0 back to twice their level. */
  heal?: number;
  /** The book's conditions a failure gives, by key, so that whoever is good at avoiding one is (a Halfling's Brave against Frightened). */
  against?: readonly string[];
  /** It is a check with this skill, and no saving throw: Hide is a Dexterity (Stealth) check. */
  skill?: SkillId;
  /** What a failure leaves on them until a turn comes round. */
  gives?: Given[];
  /** Who is somewhere else after a failure. */
  away?: Apart[];
  /** Who lies dying and no longer does after a success: first aid. */
  aids?: number;
  /** Whom a success ties up, what that leaves on them, and the thing of theirs that is on them now (rulebook-bonds.ts). */
  binds?: { target: number; leaves: readonly Leaves[]; uses: string };
  /** What a failure, and a success, leaves on them while a fight is on. The app keeps it and ends it (src/shared/rulebook-lasting.ts). */
  leaves?: { fail?: readonly Leaves[]; pass?: readonly Leaves[] };
}

/** "turn": the last blow is another one now. A miss, held against more Armor Class, rolled with Disadvantage, or half of it. */
export type UseEffect = { type: "turn"; target: number; amount: number; how: "miss" | "armor" | "again" | "half" } | { type: "heal" | "temp" | "back" | "less" | "stand" | "aid"; target: number; amount: number } | { type: "harm"; target: number; amount: number; /** Resistance does nothing against it. */ pierces?: true; kind: DamageType | "" };

/** What using something comes to, before the server gives it to the story. */
export interface UseOutcome {
  action: string;
  name: string;
  /** What the panel says of it. */
  says: string;
  /** What it takes of a turn. */
  takes: Takes;
  spent: { id: string; by: number }[];
  slots?: { level: number; by: number; pact?: true }[];
  on?: string;
  off?: string;
  dice?: number[];
  sides?: number;
  plus?: number;
  total?: number;
  what?: string;
  /** What is laid on the map, and where: nearest to an enemy when nobody says (docs/rulebook.md R238). */
  lays?: { name: string; place?: Square };
  /** The oil on the ground it sets alight, by who poured it and the name it lies there under (docs/rulebook.md R271). */
  lights?: { by: number; source: string };
  /** What becomes of a torch, a lantern or a candle of theirs (src/shared/rulebook-lamps.ts). */
  lamp?: LampTurn;
  /** A weapon of theirs that lies on the ground, taken up again (src/shared/rulebook-drops.ts). */
  picks?: string;
  /** How long what it switches on lasts, where the book counts that in hours. */
  hours?: number;
  /** A prepared spell swapped for another of their spellbook: the server changes the sheet that is kept. */
  swaps?: { out: string; into: string };
  /** What it does to Hit Points. "back" gives back what a hit took, and is told as a hit that did less; "less" takes that much off the last blow and works out anew how it left them, on their feet or not; "harm" is damage with no roll to avoid it. */
  effects: UseEffect[];
  saves: SaveAsk[];
  /** What it leaves on anyone until a turn comes round. */
  given?: Given[];
  /** What becomes of whoever dealt the blow it answers: a saving throw first, when there is one. `guards`: their success keeps the blow as it was. `back`: they take what the blow still does. */
  foe?: { target: number; save?: SaveAsk; guards?: true; back?: DamageType };
  /** It answered the last blow they took, and nothing else does. */
  answered?: true;
  /** Whose blow it answered, when it was somebody else's. */
  answeredFor?: number;
  /** It took no Reaction of theirs. */
  goesOn?: true;
  /** Who is somewhere else after it. */
  away?: Apart[];
  /** The free die of the turn was the one rolled. */
  spared?: true;
  /** It drew one of the dice another use kept. */
  drew?: { from: string; n: number; all?: true };
  /** It gave someone a Bardic Inspiration die of this many sides, which the app keeps for them (rulebook-mend.ts). */
  inspires?: { personId: number; who: string; sides: number };
  /** What it does to the turn besides what it costs. */
  turn?: { dash?: true; feet?: number; gives?: { action?: number; attacks?: number; strikes?: number; quick?: boolean } };
  /** Somebody else makes one attack at once, with these dice on its damage. */
  orders?: { ally: number; target: number; dice: { count: number; sides: number; plus: number }; source: string };
  /** The companion that comes to them with it, by its id in the subclass. */
  brings?: string;
  /** The familiar that comes to them with it, by the stat block of the form chosen: a Druid's Wild Companion (rulebook-familiar.ts). */
  familiar?: string;
  /** What their companion does on their word. */
  order?: CompanionOrder & { strikes?: number };
  /** Whose Bardic Inspiration die it threw, which is gone. */
  dieOf?: number;
  /** Whose Hit Point Die it threw, which is spent. */
  hitDieOf?: number;
  /** The thing it took a use of. `emptied`: that was its last. */
  kit?: string;
  emptied?: true;
  /** The thing it made, which they carry now. */
  made?: string;
  /** The thing out of their belongings it used up, by the name it has there: one of it is gone (src/shared/rulebook-carried.ts). */
  uses?: string;
  /** Whose Reaction it takes, when that is not the one who uses it. */
  reacts?: number;
  /** Whose action it takes, in their own turn: whoever writes their name on a Warlock's page. */
  acts?: number;
  /** A name written on the page of their Book of Shadows, or erased from it. */
  page?: PageChange;
  /** Who stands in their Aura of Protection from now on, besides themself: all of them, or nobody. */
  aura?: number[];
  /** What it leaves on someone with no roll to avoid it, while a fight is on. */
  gives?: { target: number; leaves: readonly Leaves[] }[];
  /** The conditions it takes off someone: what a line of the fight left, and a card that says the same. */
  lifts?: { target: number; what: GivenId[] }[];
  /** What it does to the hit it answers, when the app holds that hit. */
  answer?: Pick<HitAnswer, "halve" | "less" | "off" | "resist">;
  /** The line as the narrator reads it. What it did to Hit Points and how saving throws came out follow it. */
  line: string;
  notes: string[];
}

type Run = { s: ClassState; now: UseNow; input: UseInput; roll: (sides: number) => number; L: number };
type Ran = Partial<Omit<UseOutcome, "action" | "name" | "says">> & { line: string };

/** rules-glossary/rules-definitions/reach: a hand reaches as far as a blow without a weapon. */
const TOUCH: Reach = { feet: 5, touch: true };

export interface ActionDef {
  id: string;
  name: string;
  feature: string;
  has: (s: ClassState, L: number) => boolean;
  /** What it takes of a turn, and what has to have just happened (src/shared/rulebook-takes.ts). */
  takes: Takes;
  when?: When;
  /** What it always takes. A use that takes an amount the player names says so in `run`. */
  cost?: { id: string; by: number };
  /** What it takes, in words, where that is nothing the app counts for a class: "a Bonus Action". */
  price?: string;
  says: (s: ClassState, L: number) => string;
  asks?: (s: ClassState, now: UseNow, L: number) => Ask[];
  /** How far from them whoever it is used on may be, for what the book holds to a distance (docs/rulebook.md R221). */
  reach?: (s: ClassState, L: number, now: UseNow) => Reach | undefined;
  /** Why it cannot be used now, beyond what it costs. */
  blocked?: (s: ClassState, now: UseNow, L: number) => string;
  /** It is used at 0 Hit Points: Relentless Rage, and Stone's Endurance against the blow that brought them there. Everything else needs them on their feet. */
  down?: true;
  /** It takes no action, Bonus Action or Reaction, and nothing they do: being kept from acting does not stop it. A Monk's Self-Restoration. */
  still?: true;
  run: (r: Run) => Ran | { problem: string };
}

const signed = (x: number): string => (x < 0 ? `\u2212 ${Math.abs(x)}` : `+ ${x}`);
const sumOf = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
const rollMany = (roll: (sides: number) => number, count: number, sides: number): number[] => Array.from({ length: count }, () => roll(sides));
const diceWords = (dice: readonly number[], sides: number, plus = 0): string =>
  `${dice.length}d${sides}${plus === 0 ? "" : ` ${signed(plus)}`}: ${dice.join(" + ")}${plus === 0 ? "" : ` ${signed(plus)}`}${dice.length > 1 || plus !== 0 ? ` = ${sumOf(dice) + plus}` : ""}`;
const personOf = (now: UseNow, id: number | undefined): UsePerson | undefined => now.people.find((p) => p.personId === id);
/** What a Paladin's aura keeps off those who stand in it, as the end of a sentence: Aura of Courage, and an Oath of Devotion's Aura of Devotion. */
const auraKept = (s: ClassState, L: number, lead: string): string => {
  const off = [...(classKeyOf(s.cls) === "paladin" && hasSub(s) && L >= AURA_OF_DEVOTION_LEVEL ? ["Charmed"] : []), ...(L >= AURA_OF_COURAGE_LEVEL ? ["Frightened"] : [])];
  return off.length === 0 ? "" : `${lead}while they stand there they cannot be ${off.join(" or ")}`;
};

/** In a fight, the one their latest hit of this turn that fits landed on, if they still stand: who a feature that follows a hit starts on. */
const firstHit = (now: UseNow, fits: (h: HitDone) => boolean): { first?: number } => {
  const hit = (now.fight?.done?.hits ?? []).filter(fits).at(-1);
  const p = hit ? personOf(now, hit.targetId) : undefined;
  return p && !p.dead && p.personId !== now.personId ? { first: p.personId } : {};
};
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

const FIGHT_ONLY = "Only in a fight, on their turn.";

/** Dash, Disengage or Hide for a Bonus Action. Which of them it was goes into `what`, and the turn reads it there. */
const quickMove = (now: UseNow, choice: string | undefined): Ran | { problem: string } => {
  if (choice === "Dash") return { what: "Dash", line: `${now.who} runs, twice as far as they otherwise could this turn.` };
  if (choice === "Disengage") return { what: "Disengage", line: `${now.who} slips clear: their moving gives nobody an opening this turn.` };
  if (choice === "Hide" && now.fight?.covered) {
    // rules-glossary/rules-definitions/hide-action: "you must succeed on a DC 15 Dexterity (Stealth) check while you're Heavily Obscured or behind Three-Quarters Cover or Total Cover".
    return { what: "Hide", line: `${now.who} tries to slip out of sight.`, saves: [{ target: now.personId, ability: "dex", skill: "stealth", dc: 15, pass: "is out of sight, and nobody against them knows quite where", fail: "is still seen" }] };
  }
  return { problem: choice === "Hide" ? "There is nothing to hide behind, and no fog or darkness that no enemy sees into. Tell the narrator where they go first." : "Say which of them." };
};

const is = (key: ClassKey, from = 1) => (s: ClassState, L: number): boolean => classKeyOf(s.cls) === key && L >= from;
/** Of a species of the rule book, or of one a world made that plays as it. The level is the character's. */
const kin = (species: string, from = 1) => (s: ClassState, L: number): boolean => s.species === species && L >= from;
/** A Goliath with one giant's gift. */
const gift = (id: GiantGift) => (s: ClassState): boolean => s.species === "goliath" && s.born?.gift === id;
const rockGnome = (s: ClassState): boolean => s.species === "gnome" && s.born?.lineage === "rock";
/** dragonborn, Breath Weapon: "1d10 ... This damage increases by 1d10 when you reach character levels 5 (2d10), 11 (3d10), and 17 (4d10)." */
const breathDice = (level: number): number => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);
/** What a dragon's breath is, by its damage type, for the narrator. */
const BREATH: Readonly<Partial<Record<DamageType | "", string>>> = { Acid: "a spray of acid", Lightning: "crackling lightning", Fire: "a roar of fire", Poison: "a cloud of poison", Cold: "a freezing blast" };
const subOf = (key: ClassKey, from = SUBCLASS_LEVEL) => (s: ClassState, L: number): boolean => classKeyOf(s.cls) === key && hasSub(s) && L >= from;

/** The book's conditions on whoever uses something, by key. */
const conditionsOf = (now: UseNow): readonly string[] => now.people.find((p) => p.personId === now.personId)?.conditions ?? [];
/** What a Berserker's Rage ends as it is entered, as the narrator reads it: never by the condition's name. */
const RAGED_OFF: Readonly<Record<"charmed" | "frightened", string>> = { charmed: "the charm on them is broken", frightened: "their fear is gone" };
/** What a Monk's Self-Restoration ends, as the narrator reads it. */
const WILLED_OFF: Readonly<Record<Restored, string>> = { charmed: "breaks the charm on them", frightened: "masters their fear", poisoned: "drives the poison out of their blood" };

/** A reaction that takes some of a hit back: Deflect Attacks, Slow Fall, Uncanny Dodge. */
const hitAsk = (now: UseNow, label: string): Ask[] => [{ kind: "amount", label, min: 1, max: 999, start: now.lastHit }];

/** A Barbarian of the Berserker from level 10: Retaliation. */
const lateIn = (s: ClassState | null, key: ClassKey, from: number): boolean => statesOf(s).some((p) => subOf(key, from)(p, p.level));
export const retaliates = (s: ClassState | null): boolean => lateIn(s, "barbarian", 10);
/** A Monk of the Open Hand from level 11: Step of the Wind right after any other Bonus Action. */
export const fleetSteps = (s: ClassState | null): boolean => lateIn(s, "monk", 11);
/** A Thief from level 17: two turns in the first round. */
export const actsTwice = (s: ClassState | null): boolean => lateIn(s, "rogue", 17);
/** A Thief from level 3: Sleight of Hand, or using an object, as a Bonus Action. */
export const fastHands = (s: ClassState | null): boolean => lateIn(s, "rogue", 3);

// ---- what the later levels' uses share -------------------------------------------------------

/** The most that something only kept count of is counted to: how often Relentless Rage or Overchannel was used since the rest that clears it. */
export const TALLY_MOST = 99;
const tallyOf = (now: UseNow, id: string): number => TALLY_MOST - (now.left[id] ?? TALLY_MOST);
const othersOf = (now: UseNow, ids: readonly number[] | undefined): UsePerson[] => (ids ?? []).map((id) => personOf(now, id)).filter((p): p is UsePerson => !!p && p.personId !== now.personId && !p.dead);
const picked = (s: ClassState, pick: string, option: string): boolean => (s.picks?.[pick] ?? []).includes(option);
/** classes/ranger/ranger-class-features/level-20-foe-slayer: "The damage die of your Hunter's Mark is a d10 rather than a d6." */
export const markDie = (level: number): number => (level >= 20 ? 10 : 6);
/** Something switched on that is Resistance to one damage type, as "resist:Fire". It lasts until another is chosen. */
export const RESIST = "resist:";

/** What the screen calls something that is switched on. */
export function stateName(id: string, own: ReturnType<typeof ownStates> = {}): string {
  return (STATES[id] ?? own[id])?.name ?? (id.startsWith(RESIST) ? `Resistance to ${id.slice(RESIST.length)} damage` : id);
}

// Arcane Recovery and Natural Recovery: "The spell slots can have a combined level equal to no more than half your
// Wizard level (round up), and none of the slots can be level 6 or higher."
const recoveryAsks = (now: UseNow, L: number): Ask[] => [{ kind: "slots", label: "The spell slots that come back", budget: Math.ceil(L / 2), levels: spentSlots(now, false).filter((x) => x.level <= 5) }];
const recoveryBlocked = (now: UseNow): string => (spentSlots(now, false).filter((x) => x.level <= 5).length === 0 ? "No spell slot of level 5 or lower is spent." : "");
function recoveryRun(now: UseNow, input: UseInput, L: number, name: string, cls: string, line: string): Ran | { problem: string } {
  const levels = (input.slots ?? []).filter((x) => Number.isInteger(x));
  if (levels.length === 0) return { problem: "Say which spent spell slots come back." };
  if (levels.some((x) => x < 1 || x > 5)) return { problem: `${name} brings back no slot of level 6 or higher.` };
  if (sumOf(levels) > Math.ceil(L / 2)) return { problem: `The levels of the slots add up to ${sumOf(levels)}, and half their ${cls} level, rounded up, is ${Math.ceil(L / 2)}.` };
  const spent = spentSlots(now, false);
  const byLevel = new Map<number, number>();
  for (const x of levels) byLevel.set(x, (byLevel.get(x) ?? 0) + 1);
  for (const [level, count] of byLevel) {
    const have = spent.find((x) => x.level === level)?.spent ?? 0;
    if (count > have) return { problem: `They have ${have === 0 ? "no" : `only ${have}`} spent level ${level} ${have === 1 ? "slot" : "slots"} to get back.` };
  }
  const sorted = [...byLevel].sort((a, b) => a[0] - b[0]);
  return { slots: sorted.map(([level, count]) => ({ level, by: -count })), line, notes: [`Back: ${sorted.map(([level, count]) => `${count} of level ${level}`).join(", ")}.`] };
}

/**
 * The Cunning Strike effects that ask a saving throw of the target
 * (classes/rogue/rogue-class-features/level-5-cunning-strike and level-14-devious-strikes):
 * "the DC equals 8 plus your Dexterity modifier and Proficiency Bonus".
 */
const CUNNING: readonly { id: string; name: string; from: number; ability: Ability; tick: string; fail: string; pass: string; after: string; gives?: string; leaves?: readonly Leaves[] }[] = [
  // "On a failed save, the target has the Poisoned condition for 1 minute. At the end of each of its turns, the Poisoned target repeats the save, ending the effect on itself on a success."
  { id: "poison", name: "Poison", from: 5, ability: "con", tick: "cunning-strike", gives: "poisoned", fail: "is Poisoned for a minute", pass: "shrugs the toxin off", after: "", leaves: [{ what: "poisoned", until: "minute", again: true }] },
  // "If the target is Large or smaller, it must succeed on a Dexterity saving throw or have the Prone condition."
  { id: "trip", name: "Trip", from: 5, ability: "dex", tick: "cunning-strike", gives: "prone", fail: "is knocked Prone", pass: "keeps its feet", after: "Trip works on a Large or smaller creature.", leaves: [{ what: "prone", until: "their-start" }] },
  { id: "daze", name: "Daze", from: 14, ability: "con", tick: "cunning-daze", fail: "is dazed: on its next turn it can only move, take an action or take a Bonus Action", pass: "keeps its wits", after: "If it failed, hold it to one of the three on its next turn." },
  // "it has the Unconscious condition for 1 minute or until it takes any damage. The Unconscious target repeats the save at the end of each of its turns, ending the effect on itself on a success."
  { id: "knock-out", name: "Knock Out", from: 14, ability: "con", tick: "cunning-knock-out", gives: "unconscious", fail: "is Unconscious for a minute or until it takes damage", pass: "stays awake", after: "", leaves: [{ what: "unconscious", until: "minute", again: true, hurt: true }] },
  // "it has the Blinded condition until the end of its next turn."
  { id: "obscure", name: "Obscure", from: 14, ability: "dex", tick: "cunning-obscure", gives: "blinded", fail: "is Blinded until the end of its next turn", pass: "keeps its eyes clear", after: "", leaves: [{ what: "blinded", until: "their-end" }] },
];
/** The ticks on an attack that are a Cunning Strike with a saving throw to it. */
const CUNNING_TICKS: readonly string[] = ["cunning-strike", "cunning-strike-2", "cunning-daze", "cunning-knock-out", "cunning-obscure"];

/**
 * A Warrior of the Open Hand's three ways to follow a strike of their Flurry of Blows
 * (classes/monk/monk-subclass-warrior-of-the-open-hand/level-3-open-hand-technique).
 */
const OPEN_HAND: readonly { id: string; name: string; ability?: Ability; fail: string; pass: string; leaves?: readonly Leaves[] }[] = [
  // "The target can't make Opportunity Attacks until the start of its next turn."
  { id: "addle", name: "Addle", fail: "", pass: "", leaves: [{ what: "addled", until: "their-start" }] },
  // "The target must succeed on a Strength saving throw or be pushed up to 15 feet away from you."
  { id: "push", name: "Push", ability: "str", fail: "is pushed up to 15 feet away", pass: "holds its ground" },
  // "The target must succeed on a Dexterity saving throw or have the Prone condition."
  { id: "topple", name: "Topple", ability: "dex", fail: "is knocked Prone", pass: "keeps its feet", leaves: [{ what: "prone", until: "their-start" }] },
];
/** The conditions a Paladin's Restoring Touch ends, in the book's order (classes/paladin/paladin-class-features/level-14-restoring-touch). */
const RESTORED: readonly GivenId[] = ["blinded", "charmed", "deafened", "frightened", "paralyzed", "stunned"];
const conditionName = (key: string): string => `${key[0]!.toUpperCase()}${key.slice(1)}`;

const ACTIONS: readonly ActionDef[] = [
  // ---- Barbarian
  {
    id: "rage",
    name: "Rage",
    feature: "Rage",
    has: is("barbarian"),
    cost: { id: "rage", by: 1 },
    takes: "bonus",
    says: (_s, L) => `A Bonus Action, with no Heavy armor on. Until it ends: half damage from Bludgeoning, Piercing and Slashing, ${signed(rageDamage(L)).replace(" ", "")} damage on a hit made with Strength, and Advantage on Strength checks and saving throws. No spells, and no Concentration.${L >= 7 ? " Instinctive Pounce: with it they can move up to half their Speed." : ""}`,
    // "You can enter it as a Bonus Action if you aren't wearing Heavy armor."
    blocked: (s, now) => (now.on.includes("rage") ? "They are raging already." : s.heavy ? `They wear ${s.heavy}, and a Rage is not entered in Heavy armor.` : ""),
    run: ({ s, now, L }) => {
      // classes/barbarian/barbarian-subclass-path-of-the-berserker/level-6-mindless-rage: "If you're Charmed or
      // Frightened when you enter your Rage, the condition ends on you."
      const ended = ragesMindless(s) ? (["charmed", "frightened"] as const).filter((key) => conditionsOf(now).includes(key)) : [];
      return {
        on: "rage",
        line: `${now.who} enters a Rage${ended.length > 0 ? `, and ${ended.map((key) => RAGED_OFF[key]).join(" and ")}` : ""}.`,
        notes: [
          // classes/barbarian/barbarian-class-features/level-7-instinctive-pounce: the move itself is added to their turn (rulebook-turn.ts).
          ...(L >= 7 ? ["Instinctive Pounce: in a fight, half their Speed is added to how far they can move this turn."] : []),
          "In a fight it lasts to the end of their next turn. Each turn in which they attack an enemy or make one roll a saving throw keeps it up for another; a turn with neither takes their Bonus Action for it, and with that spent the Rage ends. It also ends when they are knocked out or cannot act, with the fight, a rest or a new scene, or when you end it.",
          ...(ragesMindless(s) ? ["Mindless Rage: while it lasts they cannot be Charmed or Frightened. Neither card is given them, and neither counts."] : []),
        ],
        ...(ended.length > 0 ? { lifts: [{ target: now.personId, what: [...ended] }] } : {}),
      };
    },
  },
  {
    id: "rage-end",
    name: "End the Rage",
    feature: "Rage",
    has: is("barbarian"),
    takes: "free",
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
    takes: "bonus",
    says: (_s, L) => `A Bonus Action: another creature within 60 feet who can see or hear them gains a Bardic Inspiration die, a d${bardicDie(L)}. The app keeps it for them, and offers it the moment an attack roll, a check or a saving throw of theirs fails within the hour. A creature holds only one at a time.`,
    reach: () => ({ feet: 60 }),
    asks: () => [{ kind: "target", label: "Who is inspired", self: false, others: true }],
    run: ({ now, input, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId) return { problem: "Say who is inspired: someone other than themself." };
      // "A creature can have only one Bardic Inspiration die at a time."
      if (p.die) return { problem: `${p.name} holds a Bardic Inspiration die already, and a creature can have only one at a time.` };
      return {
        inspires: { personId: p.personId, who: p.name, sides: bardicDie(L) },
        line: `${now.who} inspires ${p.name}: for the next hour ${p.name} can add a Bardic Inspiration die to one d20 roll of theirs that fails.`,
        notes: [`${p.name} holds a d${bardicDie(L)}. The app offers it the moment an attack roll, a check or a saving throw of theirs fails.`],
      };
    },
  },
  {
    id: "cutting-words",
    name: "Cutting Words",
    feature: "Cutting Words",
    has: subOf("bard"),
    cost: { id: "bardic-inspiration", by: 1 },
    takes: "reaction",
    when: "roll",
    says: (_s, L) => `A Reaction when a creature within 60 feet rolls damage, or succeeds on a check or an attack roll: the d${bardicDie(L)} is rolled and comes off that roll.`,
    run: ({ now, roll, L }) => {
      const d = roll(bardicDie(L));
      // In a fight the app holds the attack roll that just hit, and makes it again with the die off it.
      if (now.answering) return { dice: [d], sides: bardicDie(L), total: d, answer: { off: d }, line: `${now.who} uses Cutting Words on the attack: ${d} is taken off the roll.`, notes: [`1d${bardicDie(L)}: ${d}.`] };
      return { dice: [d], sides: bardicDie(L), total: d, line: `${now.who} uses Cutting Words on the roll just made: ${d} is taken off it.`, notes: [`1d${bardicDie(L)}: ${d}. If that takes a check or an attack below what it needed, it fails after all; off damage, it is that much less.`] };
    },
  },
  {
    id: "font-of-inspiration",
    name: "A spell slot for Bardic Inspiration",
    feature: "Font of Inspiration",
    has: is("bard", 5),
    takes: "free",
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
    takes: "magic",
    says: (s, L) => `A Magic action: another creature within 30 feet regains ${sparkDice(L)}d8 ${signed(mod(s, "wis"))} Hit Points.${hasSub(s) && L >= 17 ? " Supreme Healing: every die counts as 8." : ""}`,
    reach: () => ({ feet: 30, sees: true }),
    asks: () => [{ kind: "target", label: "Who is healed", self: false, others: true }],
    run: ({ s, now, input, roll, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId) return { problem: "Divine Spark is pointed at another creature. Say who." };
      if (p.dead) return { problem: `${p.name} is dead, and Divine Spark does not mend that.` };
      // classes/cleric/cleric-subclass-life-domain/level-17-supreme-healing: "use the highest number possible for each die".
      const dice = hasSub(s) && L >= 17 ? Array.from({ length: sparkDice(L) }, () => 8) : rollMany(roll, sparkDice(L), 8);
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
    takes: "magic",
    says: (s, L) => `A Magic action: another creature within 30 feet makes a Constitution saving throw against DC ${saveDc(s, "wis")}. It takes ${sparkDice(L)}d8 ${signed(mod(s, "wis"))} Necrotic or Radiant damage, or half on a success.`,
    reach: () => ({ feet: 30, sees: true }),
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
    takes: "magic",
    says: (s, L) =>
      `A Magic action: each Undead they choose within 30 feet makes a Wisdom saving throw against DC ${saveDc(s, "wis")}. One that fails is Frightened and Incapacitated for a minute and flees, until it takes damage.${L >= 5 ? ` Sear Undead: each that fails also takes ${Math.max(1, mod(s, "wis"))}d8 Radiant damage.` : ""}`,
    // Whoever is an Undead by their sheet, and whoever has a sheet that says no kind at all.
    reach: () => ({ feet: 30 }),
    asks: (_s, now) => [{ kind: "targets", label: "The Undead turned", only: now.people.filter((p) => p.personId !== now.personId && !p.dead && (p.kind === undefined || p.kind === "Undead")).map((p) => p.personId), none: NONE_TURNED }],
    run: ({ s, now, input, roll, L }) => {
      const targets = (input.targets ?? []).map((id) => personOf(now, id)).filter((p): p is UsePerson => !!p && p.personId !== now.personId && !p.dead);
      if (targets.length === 0) return { problem: "Say which Undead are turned: each of them in the scene they choose." };
      // "Each Undead of your choice": nobody else is turned, and nothing is spent on them.
      const wrong = targets.map((p) => wrongKind("Turn Undead", TURNED, p.name, p.kind, p.kindSaid === true)).find((why) => why !== "");
      if (wrong) return { problem: wrong };
      const unsaid = targets.filter((p) => p.kind === undefined).map((p) => p.name);
      const sear = L >= 5 ? rollMany(roll, Math.max(1, mod(s, "wis")), 8) : [];
      const fail = "is turned: Frightened and Incapacitated for a minute, fleeing as far as it can, until it takes damage";
      // "This effect ends early on the creature if it takes any damage, if you have the Incapacitated condition, or if you die."
      const turned: Leaves[] = (["frightened", "incapacitated"] as const).map((what) => ({ what, until: "minute", hurt: true, bound: true }));
      return {
        ...(sear.length > 0 ? { dice: sear, sides: 8, total: sumOf(sear) } : {}),
        saves: targets.map((p) => ({
          target: p.personId,
          ability: "wis" as const,
          dc: saveDc(s, "wis"),
          fail,
          pass: "stands its ground",
          against: ["frightened", "incapacitated"],
          leaves: { fail: turned },
          ...(sear.length > 0 ? { damage: { amount: sumOf(sear), kind: "Radiant" as const, onPass: "none" as const } } : {}),
        })),
        line: `${now.who} presents their Holy Symbol and censures the Undead.`,
        notes: [
          ...(sear.length > 0 ? [`Sear Undead, ${diceWords(sear, 8)} Radiant damage to each that fails. That damage does not end the turning.`] : []),
          ...(unsaid.length > 0 ? [`${listed(unsaid)}: no kind of creature is on ${unsaid.length === 1 ? "that sheet" : "those sheets"}, so that ${unsaid.length === 1 ? "it is" : "they are"} Undead is taken on their word.`] : []),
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
    takes: "magic",
    says: (_s, L) => `A Magic action: ${5 * L} Hit Points, shared among Bloodied creatures within 30 feet, themself included. None of them is brought above half their Hit Point maximum.`,
    reach: () => ({ feet: 30 }),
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
    takes: "bonus",
    says: (s, L) =>
      `A Bonus Action: they take the form of a Beast they know, for up to ${shapeHours(L)} ${shapeHours(L) > 1 ? "hours" : "hour"}, and gain ${L} Temporary Hit Points. While the form lasts the app plays the Beast's stat block: its Strength, Dexterity and Constitution, its Armor Class, Speed and attacks. They keep their own Hit Points, ${L >= 18 ? "and cast spells in the form but for one whose Material component has a price or is used up" : ownFormSpells(s.own, L).length > 0 ? "and cast no spell in the form but the ones their subclass prepares" : "and cast no spell in the form"}.`,
    asks: (s, _now, L) => [{ kind: "choice", label: "The Beast", options: formsKnown(L, s.picks?.forms, ownForms(s.own, L)).map((b) => ({ id: b.id, name: `${b.name} (CR ${b.cr})` })) }],
    run: ({ s, now, input, L }) => {
      const beast = formsKnown(L, s.picks?.forms, ownForms(s.own, L)).find((b) => b.id === input.choice);
      if (!beast) return { problem: "Choose one of the Beast forms they know. Which forms those are is chosen on their sheet." };
      return { on: "wild-shape", what: beast.name, hours: shapeHours(L), effects: [{ type: "temp", target: now.personId, amount: L }], line: `${now.who} takes the shape of a Beast: ${beast.name}.` };
    },
  },
  {
    id: "wild-shape-end",
    name: "Leave the Beast's form",
    feature: "Wild Shape",
    has: is("druid", 2),
    takes: "bonus",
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
    takes: "magic",
    says: () => "A Magic action: Find Familiar is cast without its Material components, for a use of Wild Shape. The familiar is Fey, and is gone after a Long Rest.",
    asks: () => [{ kind: "choice", label: "The form it takes", options: FAMILIAR_FORMS.map((f) => ({ id: f.id, name: f.name })) }],
    // classes/druid/druid-class-features/level-2-wild-shape: "You can't cast spells", until Beast Spells at level 18.
    blocked: (_s, now, L) => (now.on.includes("wild-shape") && L < 18 ? "They cast no spell in a Beast's form." : ""),
    run: ({ now, input }) => {
      const form = FAMILIAR_FORMS.find((f) => f.id === input.choice);
      if (!form) return { problem: "Choose the form the familiar takes." };
      return { what: form.name, familiar: form.id, line: `${now.who} calls a nature spirit to them.` };
    },
  },
  {
    // classes/druid/druid-class-features/level-2-wild-companion: "you can expend a spell slot or a use of Wild Shape".
    id: "wild-companion-slot",
    name: "Wild Companion, for a spell slot",
    feature: "Wild Companion",
    has: is("druid", 2),
    takes: "magic",
    says: () => "A Magic action: the same, with a spell slot spent in place of a use of Wild Shape.",
    asks: (_s, now) => [
      { kind: "choice", label: "The form it takes", options: FAMILIAR_FORMS.map((f) => ({ id: f.id, name: f.name })) },
      { kind: "other", label: "The spell slot spent", options: openSlots(now) },
    ],
    blocked: (_s, now, L) => (now.on.includes("wild-shape") && L < 18 ? "They cast no spell in a Beast's form." : now.slots.every((x) => x.left === 0) ? "They have no spell slot left." : ""),
    run: ({ now, input }) => {
      const form = FAMILIAR_FORMS.find((f) => f.id === input.choice);
      if (!form) return { problem: "Choose the form the familiar takes." };
      const c = slotChosen(now, input.other);
      if (!c) return { problem: "Say which spell slot is spent: one they still have." };
      return { what: form.name, familiar: form.id, slots: [slotLine(c, 1)], line: `${now.who} calls a nature spirit to them.`, notes: [`A level ${c.level} spell slot is spent.`] };
    },
  },
  {
    id: "wild-resurgence-shape",
    name: "A spell slot for Wild Shape",
    feature: "Wild Resurgence",
    has: is("druid", 5),
    takes: "free",
    when: "own-turn-once",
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
    takes: "free",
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
    takes: "magic",
    says: (s, L) => `A Magic action, at a point within 60 feet: one creature there regains ${landDice(L)}d6 Hit Points, and each creature they choose there makes a Constitution saving throw against DC ${saveDc(s, "wis")}, taking ${landDice(L)}d6 Necrotic damage or half.`,
    // "choose a point within 60 feet of yourself": whoever is in a Sphere of 10 feet about it can be 70 feet away.
    reach: () => ({ feet: 70 }),
    asks: () => [
      { kind: "target", label: "Who the flowers heal", self: true, others: true },
      { kind: "targets", label: "Who the thorns catch" },
    ],
    run: ({ s, now, input, roll, L }) => {
      const healed = personOf(now, input.target);
      const caught = (input.targets ?? []).map((id) => personOf(now, id)).filter((p): p is UsePerson => !!p && !p.dead);
      if (!healed && caught.length === 0) return { problem: "Say who the flowers heal, who the thorns catch, or both." };
      if (healed?.dead) return { problem: `${healed.name} is dead.` };
      const laid = now.reaches?.caught({ shape: "sphere", feet: 10 }, 60, [...(healed ? [healed.personId] : []), ...caught.map((p) => p.personId)]);
      if (laid && "problem" in laid) return laid;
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
    takes: "bonus",
    says: (_s, L) => `A Bonus Action: they regain 1d10 ${signed(L)} Hit Points.${L >= 5 ? " Tactical Shift: they can also move up to half their Speed without provoking Opportunity Attacks." : ""}`,
    run: ({ now, roll, L }) => {
      const d = roll(10);
      return { dice: [d], sides: 10, plus: L, total: d + L, effects: [{ type: "heal", target: now.personId, amount: d + L }], line: `${now.who} draws on a Second Wind.${L >= 5 ? ` ${now.who} can move up to half their Speed as they do, without provoking Opportunity Attacks.` : ""}`, notes: [diceWords([d], 10, L)] };
    },
  },
  {
    id: "action-surge",
    name: "Action Surge",
    feature: "Action Surge",
    has: is("fighter", 2),
    cost: { id: "action-surge", by: 1 },
    takes: "free",
    when: "own-turn-once",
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
    takes: "bonus",
    says: (_s, L) => `A Bonus Action: ${L >= 10 ? "three" : "two"} Unarmed Strikes. Roll each under Attack.`,
    run: ({ s, now, L }) => ({ line: `${now.who} spends their focus on a Flurry of Blows: ${L >= 10 ? "three" : "two"} Unarmed Strikes, one after the other.`, notes: [`Roll the ${L >= 10 ? "three" : "two"} Unarmed Strikes under Attack.`, ...(hasSub(s) ? ["Open Hand Technique: each one that hits can Addle, Push or Topple. Press it under Features after the hit."] : [])] }),
  },
  {
    id: "open-hand-technique",
    name: "Open Hand Technique",
    feature: "Open Hand Technique",
    has: subOf("monk"),
    takes: "free",
    says: (s) =>
      `After a hit with a strike of their Flurry of Blows: Addle (the target makes no Opportunity Attack until its next turn begins), Push (a Strength saving throw against DC ${saveDc(s, "wis")}, or it is pushed up to 15 feet away) or Topple (a Dexterity saving throw against DC ${saveDc(s, "wis")}, or it is Prone).`,
    asks: (_s, now) => [
      { kind: "target", label: "Who was hit", self: false, others: true, ...firstHit(now, flurryHit) },
      { kind: "choice", label: "The effect", options: OPEN_HAND.map((o) => ({ id: o.id, name: o.ability ? `${o.name} (${ABILITY_NAME[o.ability]})` : o.name })) },
    ],
    // "Whenever you hit a creature with an attack granted by your Flurry of Blows". In a fight the app knows the Flurry and the hits after it.
    blocked: (_s, now, L) => {
      const done = now.fight?.done;
      if (!done) return "";
      if (!done.used.includes("flurry-of-blows")) return "It follows a hit with a strike of their Flurry of Blows, and they have made no Flurry this turn.";
      const hits = Math.min(L >= 10 ? 3 : 2, done.hits.filter(flurryHit).length);
      if (hits === 0) return "No strike of their Flurry of Blows has hit this turn.";
      return timesUsed(done, "open-hand-technique") >= hits ? "Each strike of the Flurry that hit has had its effect." : "";
    },
    run: ({ s, now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who was hit: someone else in the scene." };
      const o = OPEN_HAND.find((x) => x.id === input.choice);
      if (!o) return { problem: "Say which effect: Addle, Push or Topple." };
      const done = now.fight?.done;
      if (done && !done.hits.some((h) => h.targetId === p.personId && flurryHit(h))) return { problem: `No strike of their Flurry of Blows has hit ${p.name} this turn.` };
      const line = `${now.who}'s open hand follows the strike on ${p.name} (Open Hand Technique, ${o.name}).`;
      if (!o.ability) return { what: o.name, gives: [{ target: p.personId, leaves: o.leaves ?? [] }], line: `${line} ${p.name} can make no Opportunity Attack until their next turn begins.`, notes: [] };
      return {
        what: o.name,
        saves: [{ target: p.personId, ability: o.ability, dc: saveDc(s, "wis"), fail: o.fail, pass: o.pass, ...(o.id === "topple" ? { against: ["prone"] } : {}), ...(o.leaves ? { leaves: { fail: o.leaves } } : {}) }],
        line,
        notes: o.id === "push" ? ["The app keeps no map: where a push leaves them is for the telling."] : [],
      };
    },
  },
  {
    id: "patient-defense",
    name: "Patient Defense",
    feature: "Monk's Focus",
    has: is("monk", 2),
    cost: { id: "focus", by: 1 },
    takes: "bonus",
    says: (_s, L) => `A Bonus Action: both the Disengage and the Dodge action. Disengage alone takes no Focus Point: that is Dash or Disengage.${L >= 10 ? ` Heightened Focus: they also gain Temporary Hit Points of two rolls of their d${martialDie(L)}.` : ""}`,
    run: ({ now, roll, L }) => {
      // classes/monk/monk-class-features/level-10-heightened-focus: "a number of Temporary Hit Points equal to two rolls of your Martial Arts die".
      const dice = L >= 10 ? rollMany(roll, 2, martialDie(L)) : [];
      return {
        ...(dice.length > 0 ? { dice, sides: martialDie(L), total: sumOf(dice), effects: [{ type: "temp" as const, target: now.personId, amount: sumOf(dice) }] } : {}),
        line: `${now.who} spends their focus on Patient Defense: they Disengage and Dodge. Until their next turn ${DODGE_WORDS.gives}, and their moving provokes no Opportunity Attack.`,
        notes: [`Until their next turn ${DODGE_WORDS.gives}.`, ...(dice.length > 0 ? [`Temporary Hit Points, ${diceWords(dice, martialDie(L))}.`] : [])],
      };
    },
  },
  {
    id: "step-of-the-wind",
    name: "Step of the Wind",
    feature: "Monk's Focus",
    has: is("monk", 2),
    cost: { id: "focus", by: 1 },
    takes: "bonus",
    says: (_s, L) => `A Bonus Action: both the Disengage and the Dash action, and their jump distance is doubled for the turn. Dash alone takes no Focus Point: that is Dash or Disengage.${L >= 10 ? " Heightened Focus: a willing Large or smaller creature within 5 feet can be carried along." : ""}`,
    run: ({ now }) => ({ line: `${now.who} spends their focus on Step of the Wind: they Disengage and Dash, and leap twice as far this turn.` }),
  },
  {
    // The half of Patient Defense and of Step of the Wind that takes no Focus Point.
    id: "monk-step",
    name: "Dash or Disengage",
    feature: "Monk's Focus",
    has: is("monk", 2),
    takes: "bonus",
    says: () => "A Bonus Action: Dash, or Disengage. It takes no Focus Point.",
    asks: () => [{ kind: "choice", label: "Which", options: ["Dash", "Disengage"].map((x) => ({ id: x, name: x })) }],
    blocked: (_s, now) => (now.fight ? "" : FIGHT_ONLY),
    run: ({ now, input }) => quickMove(now, input.choice),
  },
  {
    // classes/rogue/rogue-class-features/level-2-cunning-action
    id: "cunning-action",
    name: "Cunning Action",
    feature: "Cunning Action",
    has: is("rogue", 2),
    takes: "bonus",
    says: () => "A Bonus Action: Dash, Disengage or Hide. To hide they have to be behind three-quarters cover from every enemy, or in fog or darkness none of them sees into: tell the narrator where they go first. It is a Dexterity (Stealth) check against 15, and once hidden their next attack has Advantage.",
    asks: (_s, now) => [{ kind: "choice", label: "Which", options: ["Dash", "Disengage", ...(now.fight?.covered ? ["Hide"] : [])].map((x) => ({ id: x, name: x })) }],
    blocked: (_s, now) => (now.fight ? "" : FIGHT_ONLY),
    run: ({ now, input }) => quickMove(now, input.choice),
  },
  {
    // classes/rogue/rogue-class-features/level-3-steady-aim
    id: "steady-aim",
    name: "Steady Aim",
    feature: "Steady Aim",
    has: is("rogue", 3),
    takes: "bonus",
    says: () => "A Bonus Action: Advantage on their next attack this turn. Only when they have not moved, and they cannot move after it.",
    blocked: (_s, now) => (!now.fight ? FIGHT_ONLY : now.fight.moved ? "They have moved this turn." : ""),
    run: ({ now }) => ({ line: `${now.who} stands still and takes careful aim.` }),
  },
  {
    id: "uncanny-metabolism",
    name: "Uncanny Metabolism",
    feature: "Uncanny Metabolism",
    has: is("monk", 2),
    cost: { id: "uncanny-metabolism", by: 1 },
    takes: "free",
    when: "initiative",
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
    takes: "reaction",
    when: "hit",
    says: (s, L) => `A Reaction to a hit${L >= 13 ? " of any damage type" : " with Bludgeoning, Piercing or Slashing damage in it"}: 1d10 ${signed(mod(s, "dex") + L)} of its damage is given back.`,
    asks: (_s, now) => hitAsk(now, "The damage the hit dealt"),
    run: ({ s, now, input, roll, L }) => {
      if (now.answering) {
        const d = roll(10);
        const plus = mod(s, "dex") + L;
        return { dice: [d], sides: 10, plus, total: d + plus, answer: { less: Math.max(0, d + plus) }, line: `${now.who} deflects the blow.`, notes: [diceWords([d], 10, plus), "That much comes off the attack's damage."] };
      }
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
    takes: "free",
    when: "deflected",
    says: (s, L) => `After Deflect Attacks took a hit down to nothing: a creature within 5 feet (60 feet for a ranged attack) makes a Dexterity saving throw against DC ${saveDc(s, "wis")}, or takes 2d${martialDie(L)} ${signed(mod(s, "dex"))} damage of the attack's own type.`,
    // "a creature you can see within 5 feet of yourself if the attack was a melee attack or a creature you can see within
    // 60 feet of yourself that isn't behind Total Cover if the attack was a ranged attack". Typed in by hand, the blow may have been either.
    reach: (_s, _L, now) => ({ feet: now.just?.turned === "melee" ? 5 : 60, sees: true }),
    asks: (_s, _now, L) => [
      { kind: "target", label: "Who it is turned on", self: false, others: true },
      // classes/monk/monk-class-features/level-13-deflect-energy: "against attacks that deal any damage type".
      { kind: "choice", label: "The attack's damage", options: (L >= 13 ? DAMAGE_TYPES : (["Bludgeoning", "Piercing", "Slashing"] as const)).map((t) => ({ id: t, name: t })) },
    ],
    run: ({ s, now, input, roll, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who the blow is turned on: someone else in the scene." };
      const kind: DamageType = (L >= 13 ? DAMAGE_TYPES : (["Bludgeoning", "Piercing", "Slashing"] as const)).find((t) => t === input.choice) ?? "Bludgeoning";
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
    takes: "reaction",
    when: "fall",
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
    // classes/monk/monk-class-features/level-10-self-restoration: "you can remove one of the following conditions
    // from yourself at the end of each of your turns: Charmed, Frightened, or Poisoned."
    id: SELF_RESTORATION,
    name: "Self-Restoration",
    feature: "Self-Restoration",
    has: is("monk", SELF_RESTORATION_LEVEL),
    still: true,
    takes: "free",
    says: () => "As their turn ends: one of Charmed, Frightened or Poisoned ends on them. In a fight the app does it by itself as the turn is ended, in that order. Used here before then, the choice is theirs.",
    asks: (_s, now) => [{ kind: "choice", label: "Which ends", options: restorable(conditionsOf(now)).map((key) => ({ id: key, name: cardName(key) })) }],
    blocked: (_s, now) =>
      restorable(conditionsOf(now)).length === 0
        ? "They are not Charmed, Frightened or Poisoned."
        : now.fight && !now.fight.mine
          ? "It is theirs as their own turn ends."
          : now.fight?.done && timesUsed(now.fight.done, SELF_RESTORATION) > 0
            ? "This turn has had it."
            : "",
    run: ({ now, input }) => {
      const which = restorable(conditionsOf(now)).find((key) => key === input.choice);
      if (!which) return { problem: `Say which ends: ${RESTORES.map(cardName).join(", ")}.` };
      return { lifts: [{ target: now.personId, what: [which] }], line: `${now.who} gathers their will and ${WILLED_OFF[which]} (Self-Restoration).` };
    },
  },
  {
    id: "stunning-strike",
    name: "Stunning Strike",
    feature: "Stunning Strike",
    has: is("monk", 5),
    cost: { id: "focus", by: 1 },
    takes: "free",
    says: (s) => `Once a turn, after a hit with a Monk weapon or an Unarmed Strike: the target makes a Constitution saving throw against DC ${saveDc(s, "wis")}. Failed, it is Stunned until the start of their next turn. Succeeded, its Speed is halved and the next attack against it has Advantage.`,
    asks: (_s, now) => [{ kind: "target", label: "Who was hit", self: false, others: true, ...firstHit(now, (h) => monkHit(h.name)) }],
    // "Once per turn when you hit a creature with a Monk weapon or an Unarmed Strike". In a fight the app knows both.
    blocked: (_s, now) => {
      const done = now.fight?.done;
      if (!done) return "";
      if (timesUsed(done, "stunning-strike") > 0) return "Once a turn, and it is used this turn.";
      return done.hits.some((h) => monkHit(h.name)) ? "" : "It follows a hit with a Monk weapon or an Unarmed Strike, and they have landed none this turn.";
    },
    run: ({ s, now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who was hit: someone else in the scene." };
      const done = now.fight?.done;
      if (done && !done.hits.some((h) => h.targetId === p.personId && monkHit(h.name))) return { problem: `${p.name} was not hit by them with a Monk weapon or an Unarmed Strike this turn.` };
      return {
        saves: [
          {
            target: p.personId,
            ability: "con",
            dc: saveDc(s, "wis"),
            fail: `is Stunned until the start of ${now.who}'s next turn`,
            pass: `keeps its feet, but its Speed is halved until the start of ${now.who}'s next turn, and the next attack against it before then has Advantage`,
            against: ["stunned"],
            leaves: { fail: [{ what: "stunned", until: "start" }], pass: [{ what: "speed", until: "start", amount: "half" }, { what: "marked", until: "start" }] },
          },
        ],
        line: `${now.who} follows the hit on ${p.name} with a Stunning Strike.`,
        notes: [],
      };
    },
  },
  // ---- Paladin
  {
    id: "lay-on-hands",
    name: "Lay On Hands",
    feature: "Lay On Hands",
    has: is("paladin"),
    takes: "bonus",
    says: () => "A Bonus Action: a creature they touch, or themself, regains as many Hit Points as they give from the pool.",
    reach: () => TOUCH,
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
    takes: "bonus",
    says: () => "A Bonus Action: 5 Hit Points of the pool end the Poisoned condition on a creature they touch. No Hit Points are regained by those.",
    reach: () => TOUCH,
    asks: () => [{ kind: "target", label: "Who is touched", self: true, others: true }],
    run: ({ now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.dead) return { problem: "Say who is touched: someone in the scene who is alive." };
      // The pool is not spent on someone who has nothing for it to end.
      if (p.conditions && !p.conditions.includes("poisoned")) return { problem: `${p.name} is not Poisoned: no card and no line of the fight says so.` };
      return { lifts: [{ target: p.personId, what: ["poisoned"] }], line: `${now.who} lays their hands on ${whom(now, p)} and draws the poison out: ${p.personId === now.personId ? "they are" : `${p.name} is`} no longer Poisoned.`, notes: [] };
    },
  },
  {
    id: "divine-sense",
    name: "Divine Sense",
    feature: "Channel Divinity",
    has: is("paladin", 3),
    cost: { id: "channel-divinity", by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action: for 10 minutes they know where every Celestial, Fiend and Undead within 60 feet is, and what kind it is, and whether a place or a thing there is consecrated or desecrated.",
    run: ({ now }) => {
      // "you know the location of any creature of those types within 60 feet of yourself, and you know its creature type"
      const others = now.people.filter((p) => p.personId !== now.personId && !p.dead);
      const sensed = others.filter((p) => p.kind !== undefined && SENSED.includes(p.kind));
      const unsaid = others.filter((p) => p.kind === undefined).map((p) => p.name);
      // Said in the line itself, which the narrator reads: what the sheets settle, and what is left to tell.
      const bySheet = sensed.length > 0 ? `By their sheets, ${listed(sensed.map((p) => `${p.name} is ${aKind(p.kind!)}`))}.` : "By their sheets, nobody else in the scene is a Celestial, a Fiend or an Undead.";
      const open = unsaid.length > 0 ? ` No kind of creature is on the ${unsaid.length === 1 ? "sheet" : "sheets"} of ${listed(unsaid)}: what ${unsaid.length === 1 ? "it is" : "they are"} is the narrator's to tell.` : "";
      return {
        line: `${now.who} opens their awareness (Divine Sense): for the next 10 minutes they know where any Celestial, Fiend or Undead within 60 feet is and what kind of creature it is, and sense any place or object there that is consecrated or desecrated. ${bySheet}${open} Tell them what they sense.`,
      };
    },
  },
  {
    id: "sacred-weapon",
    name: "Sacred Weapon",
    feature: "Sacred Weapon",
    has: subOf("paladin"),
    cost: { id: "channel-divinity", by: 1 },
    takes: "attack-action",
    says: (s) => `With the Attack action: a Melee weapon they hold shines for 10 minutes. They add ${signed(Math.max(1, mod(s, "cha")))} to attack rolls with it, and its hits can deal Radiant damage.`,
    run: ({ now }) => ({ on: "sacred-weapon", line: `${now.who} imbues their weapon with holy power (Sacred Weapon): it shines with bright light for 20 feet around.`, notes: ["While it lasts, the attack has a tick that adds their Charisma modifier. It ends with a rest or a new scene, or when you end it."] }),
  },
  {
    id: "sacred-weapon-end",
    name: "End Sacred Weapon",
    feature: "Sacred Weapon",
    has: subOf("paladin"),
    takes: "free",
    says: () => "The weapon's light goes out, with no action.",
    blocked: (_s, now) => (now.on.includes("sacred-weapon") ? "" : "No weapon of theirs is imbued."),
    run: ({ now }) => ({ off: "sacred-weapon", line: `The holy light on ${now.who}'s weapon goes out.` }),
  },
  {
    // classes/paladin/paladin-class-features/level-6-aura-of-protection: "You and your allies in the aura gain a bonus
    // to saving throws equal to your Charisma modifier (minimum bonus of +1)." The app has no map, so who is in it is
    // said here, and the app does the rest from what was last said (rulebook-aura.ts).
    id: AURA,
    name: "Aura of Protection: who stands in it",
    feature: "Aura of Protection",
    has: is("paladin", AURA_LEVEL),
    still: true,
    takes: "free",
    says: (s, L) => `No action, and at any time: tick the allies who stand within ${auraFeet(L)} feet of them. From then on the app adds ${signed(auraBonus(s.scores.cha))} to every saving throw it rolls for each of them${auraKept(s, L, ", and ")}. It stands until it is said anew or the scene ends.`,
    asks: () => [{ kind: "targets", label: "Who stands in it" }],
    blocked: (_s, now) => (now.measured ? AURA_MEASURED : ""),
    run: ({ s, now, input, L }) => {
      const picked = [...new Set(input.targets ?? [])].filter((id) => id !== now.personId).map((id) => personOf(now, id));
      if (picked.length === 0 || picked.some((p) => !p)) return { problem: "Tick who stands in it: people in the scene, other than themself." };
      const people = picked.flatMap((p) => (p ? [p] : []));
      const dead = people.find((p) => p.dead);
      if (dead) return { problem: `${dead.name} is dead, and the aura does nothing for them.` };
      const foe = people.find((p) => now.foes?.includes(p.personId));
      if (foe) return { problem: `${foe.name} fights against them, and the aura is for their allies.` };
      const names = listed(people.map((p) => p.name));
      const before = listed((now.aura ?? []).filter((a) => !people.some((p) => p.personId === a.personId)).map((a) => a.name));
      return {
        aura: people.map((p) => p.personId),
        line: `${names} ${people.length === 1 ? "stands" : "stand"} within ${auraFeet(L)} feet of ${now.who}, in their Aura of Protection${before ? `. ${before} no longer ${before.includes(" and ") ? "do" : "does"}` : ""}.`,
        notes: [`${people.length === 1 ? "They add" : "Each adds"} ${signed(auraBonus(s.scores.cha))} to every saving throw the app rolls for them, a Death Saving Throw among them${auraKept(s, L, ", and ")}. The aura is out while ${now.who} has the Incapacitated condition or is down.`],
      };
    },
  },
  {
    id: AURA_CLEAR,
    name: "Aura of Protection: nobody stands in it",
    feature: "Aura of Protection",
    has: is("paladin", AURA_LEVEL),
    still: true,
    takes: "free",
    says: () => "No action, and at any time: nobody but themself stands in their aura any more.",
    blocked: (_s, now) => (now.measured ? AURA_MEASURED : (now.aura?.length ?? 0) > 0 ? "" : "Nobody is said to stand in it."),
    run: ({ now }) => ({ aura: [], line: `Nobody but ${now.who} stands in their Aura of Protection now.`, notes: [] }),
  },
  // ---- Rogue
  {
    id: "uncanny-dodge",
    name: "Uncanny Dodge",
    feature: "Uncanny Dodge",
    has: is("rogue", 5),
    takes: "reaction",
    when: "hit",
    says: () => "A Reaction to a hit by an attacker they can see: half of its damage is given back.",
    asks: (_s, now) => hitAsk(now, "The damage the hit dealt"),
    run: ({ now, input }) => {
      if (now.answering) return { answer: { halve: true }, line: `${now.who} twists away from the worst of the blow.`, notes: ["The attack's damage against them is halved, rounded down."] };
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
    takes: "bonus",
    says: () => "A Bonus Action, for a minute: the spell save DC of their Sorcerer spells is 1 higher, and their spell attacks have Advantage.",
    blocked: (_s, now) => (now.on.includes("innate-sorcery") ? "It is on already." : ""),
    run: ({ now }) => ({ on: "innate-sorcery", line: `${now.who} lets the magic in their blood loose (Innate Sorcery).`, notes: ["It lasts a minute: the app ends it with the fight, a rest or a new scene, or when you end it."] }),
  },
  {
    id: "innate-sorcery-end",
    name: "End Innate Sorcery",
    feature: "Innate Sorcery",
    has: is("sorcerer"),
    takes: "free",
    says: () => "The minute is over.",
    blocked: (_s, now) => (now.on.includes("innate-sorcery") ? "" : "It is not on."),
    run: ({ now }) => ({ off: "innate-sorcery", line: `The surge of ${now.who}'s Innate Sorcery fades.` }),
  },
  {
    id: "slot-to-points",
    name: "A spell slot into Sorcery Points",
    feature: "Font of Magic",
    has: is("sorcerer", 2),
    takes: "free",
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
    takes: "bonus",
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
    id: "sorcerous-restoration",
    name: "Sorcerous Restoration",
    feature: "Sorcerous Restoration",
    has: is("sorcerer", 5),
    cost: { id: "sorcerous-restoration", by: 1 },
    takes: "free",
    when: "short-rest",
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
    takes: "free",
    when: "minute",
    says: (_s, L) => (L >= 20 ? "A rite of one minute: every spent Pact Magic slot comes back (Eldritch Master)." : "A rite of one minute: spent Pact Magic slots come back, no more than half of all they have, rounded up."),
    blocked: (_s, now) => (spentSlots(now, true).length === 0 ? "No Pact Magic slot is spent." : ""),
    run: ({ now, L }) => {
      const pact = now.slots.find((x) => x.pact);
      if (!pact) return { problem: "They have no Pact Magic slots on their sheet." };
      // classes/warlock/warlock-class-features/level-20-eldritch-master: "you regain all your expended Pact Magic spell slots".
      const back = L >= 20 ? pact.of - pact.left : Math.min(pact.of - pact.left, Math.ceil(pact.of / 2));
      return { slots: [{ level: pact.level, by: -back, pact: true }], line: `${now.who} works a short rite over a minute, and their patron's power returns to them.`, notes: [`${back} Pact Magic ${back === 1 ? "slot is" : "slots are"} back.`] };
    },
  },
  {
    id: "dark-ones-blessing",
    name: "Dark One's Blessing",
    feature: "Dark One's Blessing",
    has: subOf("warlock"),
    takes: "free",
    when: "downed",
    says: (s, L) => `When they bring an enemy to 0 Hit Points, or someone does within 10 feet of them: they gain ${Math.max(1, mod(s, "cha") + L)} Temporary Hit Points.`,
    // "You also gain this benefit if someone else reduces an enemy within 10 feet of you to 0 Hit Points."
    blocked: (_s, now) => {
      const fallen = now.just?.fallen;
      if (!fallen) return "";
      if (now.foes && !now.foes.includes(fallen.personId)) return "It is for an enemy who falls, and that was none of theirs.";
      // Who brought them down by a number typed in is not known.
      return fallen.by === now.personId || fallen.by === undefined ? "" : (now.reaches?.far(fallen.personId, { feet: 10 }) ?? "");
    },
    run: ({ s, now, L }) => ({ effects: [{ type: "temp", target: now.personId, amount: Math.max(1, mod(s, "cha") + L) }], line: `As the enemy falls, ${now.who}'s patron rewards them (Dark One's Blessing).` }),
  },
  {
    // classes/warlock/eldritch-invocation-options/investment-of-the-chain-master: "Resistance. When the familiar takes
    // damage, you can take a Reaction to grant it Resistance against that damage."
    id: CHAIN_RESISTANCE,
    name: "Investment of the Chain Master",
    feature: "Eldritch Invocations",
    has: (s) => hasInvestment(s),
    takes: "reaction",
    says: () => "A Reaction when their familiar takes damage: it has Resistance to that damage, so half of it is given back.",
    asks: () => [{ kind: "amount", label: "The damage it took", min: 1, max: 999, start: 1 }],
    blocked: (_s, now) => (!now.familiar ? "They have no familiar." : now.familiar.invested ? "" : castAgain(now.who, now.familiar.name)),
    run: ({ now, input }) => {
      const it = now.familiar;
      if (!it) return { problem: "They have no familiar." };
      if (!it.invested) return { problem: castAgain(now.who, it.name) };
      if (now.answering) return { answer: { resist: true }, line: chainGuards(now.who, it.name), notes: ["It has Resistance to the attack's damage."] };
      if (!it.here) return { problem: `${it.name} is not here.` };
      const hit = input.amount ?? 0;
      if (!(hit >= 1)) return { problem: "Say how much damage it took." };
      const off = hit - Math.floor(hit / 2);
      return { effects: [{ type: "back", target: it.personId, amount: off }], line: chainGuards(now.who, it.name), notes: [`Half of the ${hit} damage, rounded down, stands: ${off} is given back.`] };
    },
  },
  {
    // classes/warlock/eldritch-invocation-options/gaze-of-two-minds: "You can use a Bonus Action to touch a willing
    // creature and perceive through its senses until the end of your next turn." And: "you can take a Bonus Action on
    // subsequent turns to maintain this connection".
    id: GAZE,
    name: "Gaze of Two Minds",
    feature: "Eldritch Invocations",
    has: (s, L) => is("warlock", 5)(s, L) && (s.picks?.invocations ?? []).includes(GAZE),
    takes: "bonus",
    says: () => "A Bonus Action: they touch a willing creature and perceive through its senses until the end of their next turn. Another Bonus Action keeps it up, with no touch. While the two are within 60 feet of each other they can cast from its space.",
    asks: () => [{ kind: "target", label: "Whose senses", self: false, others: true }],
    run: ({ now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say whose senses: someone other than themself, who is alive." };
      return { line: `${now.who} perceives through ${p.name}'s senses.`, gives: [{ target: p.personId, leaves: [{ what: "gazed", until: "end", alone: true }] }], notes: [] };
    },
  },
  {
    // classes/warlock/eldritch-invocation-options/gift-of-the-protectors: "With your permission, a creature can take an
    // action to write its name on that page, which can contain a number of names equal to your Charisma modifier".
    id: PAGE_WRITE,
    name: "Gift of the Protectors: a name is written",
    feature: "Eldritch Invocations",
    has: (s) => hasPage(s),
    takes: "free",
    says: (s) => `With the action of whoever writes it: their name goes on the page of the Book of Shadows, which holds ${pageRoom(s) === 1 ? "one name" : `${pageRoom(s)} names`}.`,
    asks: () => [{ kind: "target", label: "Who writes their name", self: true, others: true }],
    blocked: (s, now) => ((now.page?.length ?? 0) >= pageRoom(s) ? `The page holds ${pageRoom(s) === 1 ? "one name" : `${pageRoom(s)} names`}, and it is full. Erase one first.` : ""),
    run: ({ s, now, input }) => {
      const p = personOf(now, input.target ?? now.personId);
      if (!p) return { problem: "Say who writes their name." };
      if (p.down) return { problem: `${p.name} is down, and writes nothing.` };
      const on = now.page ?? [];
      const why = cannotWrite(pageRoom(s), on.map((n) => n.personId), p);
      if (why) return { problem: why };
      return { page: { wrote: p.personId }, acts: p.personId, line: pageWrote(now.who, p, now.personId), notes: [pageGuards([...on.map((n) => n.name), p.name], pageRoom(s), (now.left[PAGE] ?? 0) > 0)] };
    },
  },
  {
    // "As a Magic action, you can erase a name on the page by touching it."
    id: PAGE_ERASE,
    name: "Gift of the Protectors: erase a name",
    feature: "Eldritch Invocations",
    has: (s) => hasPage(s),
    takes: "magic",
    says: () => "A Magic action: they touch a name on the page of their Book of Shadows, and it is erased.",
    asks: (_s, now) => [{ kind: "choice", label: "Whose name", options: (now.page ?? []).map((n) => ({ id: String(n.personId), name: n.name })) }],
    blocked: (_s, now) => ((now.page?.length ?? 0) === 0 ? "No name is on the page." : ""),
    run: ({ s, now, input }) => {
      const on = now.page ?? [];
      const gone = on.find((n) => String(n.personId) === input.choice);
      if (!gone) return { problem: "Say whose name." };
      return { page: { erased: gone.personId }, line: pageErased(now.who, gone.name), notes: [pageGuards(on.filter((n) => n !== gone).map((n) => n.name), pageRoom(s), (now.left[PAGE] ?? 0) > 0)] };
    },
  },
  // ---- Wizard
  {
    id: "arcane-recovery",
    name: "Arcane Recovery",
    feature: "Arcane Recovery",
    has: is("wizard"),
    cost: { id: "arcane-recovery", by: 1 },
    takes: "free",
    when: "short-rest",
    says: (_s, L) => `After a Short Rest: spent spell slots come back, with levels that add up to ${Math.ceil(L / 2)} at most, and none of level 6 or higher.`,
    asks: (_s, now, L) => recoveryAsks(now, L),
    blocked: (_s, now) => recoveryBlocked(now),
    run: ({ now, input, L }) => recoveryRun(now, input, L, "Arcane Recovery", "Wizard", `Rested, ${now.who} studies their spellbook and gathers some of their magic back.`),
  },
  {
    // classes/wizard/wizard-class-features/level-5-memorize-spell: "Whenever you finish a Short Rest, you can study your
    // spellbook and replace one of the level 1+ Wizard spells you have prepared for your Spellcasting feature with another
    // level 1+ spell from the book."
    id: "memorize-spell",
    name: "Memorize Spell",
    feature: "Memorize Spell",
    has: is("wizard", MEMORIZE_LEVEL),
    cost: { id: "memorize-spell", by: 1 },
    takes: "free",
    when: "short-rest",
    says: () => "As a Short Rest ends: they study their spellbook, and one spell of level 1 or higher they have prepared is swapped for another spell of the book. Their sheet is changed with it, and Undo does not change it back.",
    asks: (_s, now) => [
      { kind: "choice", label: "The prepared spell that goes", options: (now.study?.prepared ?? []).map((x) => ({ id: x.name, name: `${x.name} (level ${x.level})` })) },
      { kind: "other", label: "The spell of the book that takes its place", options: (now.study?.unprepared ?? []).map((x) => ({ id: x.name, name: `${x.name} (level ${x.level})` })) },
    ],
    blocked: (_s, now) =>
      !now.study
        ? "Their sheet has no spells on it."
        : now.study.prepared.length === 0
          ? "They have no prepared spell of level 1 or higher to swap."
          : now.study.unprepared.length === 0
            ? "Every spell of their spellbook that they have spell slots for is prepared already."
            : "",
    run: ({ now, input }) => {
      const out = now.study?.prepared.find((x) => x.name === input.choice);
      const into = now.study?.unprepared.find((x) => x.name === input.other);
      if (!out || !into) return { problem: "Choose the prepared spell that goes and the spell of the book that takes its place." };
      return { what: `${into.name} for ${out.name}`, swaps: { out: out.name, into: into.name }, line: `As the rest ends ${now.who} studies their spellbook, and has ${into.name} ready in place of ${out.name}.` };
    },
  },
  // ---- levels 6 to 20 --------------------------------------------------------------------
  // ---- Barbarian
  {
    id: "relentless-rage",
    name: "Relentless Rage",
    feature: "Relentless Rage",
    has: is("barbarian", 11),
    down: true,
    takes: "free",
    says: (_s, L) => `Dropped to 0 Hit Points while raging, and not killed outright: a Constitution saving throw against DC 10, and 5 more for each time since a rest. On a success their Hit Points are ${2 * L}.`,
    blocked: (_s, now) => {
      const me = personOf(now, now.personId);
      // The blow that brought them down ended the Rage, as being Incapacitated does: "while your Rage is active" is the moment of the blow.
      return !(now.on.includes("rage") || now.fell) ? "They were not raging when they went down." : me?.down && !me.dead ? "" : "They are not at 0 Hit Points.";
    },
    run: ({ now, L }) => {
      const dc = 10 + 5 * tallyOf(now, "relentless-rage");
      return {
        spent: [{ id: "relentless-rage", by: 1 }],
        saves: [{ target: now.personId, ability: "con", dc, fail: "stays down", pass: "is back on their feet, kept up by rage alone", heal: 2 * L }],
        line: `${now.who} will not go down (Relentless Rage).`,
        notes: [`The DC is ${dc} this time and ${dc + 5} the next. A Short or a Long Rest puts it back to 10.`],
      };
    },
  },
  {
    id: "persistent-rage",
    name: "Persistent Rage",
    feature: "Persistent Rage",
    has: is("barbarian", 15),
    cost: { id: "persistent-rage", by: 1 },
    takes: "free",
    when: "initiative",
    says: () => "When Initiative is rolled: every spent use of Rage comes back. Once before a Long Rest.",
    blocked: (_s, now, L) => ((now.left.rage ?? 0) >= at(CLASS_COLUMNS.rages, L) ? "No use of Rage is spent." : ""),
    run: ({ now, L }) => {
      const back = at(CLASS_COLUMNS.rages, L) - (now.left.rage ?? 0);
      return {
        spent: [
          { id: "persistent-rage", by: 1 },
          { id: "rage", by: -back },
        ],
        line: `As the fight begins, ${now.who}'s fury is whole again (Persistent Rage).`,
        notes: [`${back} ${back === 1 ? "use of Rage is" : "uses of Rage are"} back.`],
      };
    },
  },
  {
    id: "intimidating-presence",
    name: "Intimidating Presence",
    feature: "Intimidating Presence",
    has: subOf("barbarian", 14),
    cost: { id: "intimidating-presence", by: 1 },
    takes: "bonus",
    says: (s) => `A Bonus Action: each creature they choose within 30 feet makes a Wisdom saving throw against DC ${8 + mod(s, "str") + s.proficiency}. One that fails is Frightened for a minute, and rolls again at the end of each of its turns.`,
    reach: () => ({ feet: 30, around: true }),
    asks: () => [{ kind: "targets", label: "Who is to be frightened" }],
    run: ({ s, now, input }) => {
      const targets = othersOf(now, input.targets);
      if (targets.length === 0) return { problem: "Say who is to be frightened: someone else in the scene." };
      const dc = 8 + mod(s, "str") + s.proficiency;
      return {
        // "At the end of each of the Frightened creature's turns, the creature repeats the save, ending the effect on itself on a success."
        saves: targets.map((p) => ({ target: p.personId, ability: "wis" as const, dc, fail: "is Frightened for a minute", pass: "is not cowed", against: ["frightened"], leaves: { fail: [{ what: "frightened" as const, until: "minute" as const, again: true as const }] } })),
        line: `${now.who} lets their menace loose on those around them (Intimidating Presence).`,
        notes: [],
      };
    },
  },
  {
    id: "intimidating-presence-again",
    name: "A Rage for Intimidating Presence",
    feature: "Intimidating Presence",
    has: subOf("barbarian", 14),
    takes: "free",
    says: () => "With no action: a use of Rage is spent to have Intimidating Presence back.",
    blocked: (_s, now) => ((now.left["intimidating-presence"] ?? 0) > 0 ? "Intimidating Presence is not spent." : (now.left.rage ?? 0) < 1 ? "They have no use of Rage left." : ""),
    run: ({ now }) => ({
      spent: [
        { id: "rage", by: 1 },
        { id: "intimidating-presence", by: -1 },
      ],
      line: `${now.who} gathers their fury for another show of menace.`,
      notes: ["A use of Rage is spent, and Intimidating Presence is back."],
    }),
  },
  // ---- Bard
  {
    id: "superior-inspiration",
    name: "Superior Inspiration",
    feature: "Superior Inspiration",
    has: is("bard", 18),
    takes: "free",
    when: "initiative",
    says: () => "When Initiative is rolled with fewer than two uses of Bardic Inspiration left: they are back to two.",
    blocked: (s, now) => ((now.left["bardic-inspiration"] ?? 0) >= Math.min(2, Math.max(1, mod(s, "cha"))) ? "They have two uses or more." : ""),
    run: ({ now }) => {
      const back = 2 - (now.left["bardic-inspiration"] ?? 0);
      return { spent: [{ id: "bardic-inspiration", by: -back }], line: `As the fight begins, ${now.who} finds fresh inspiration (Superior Inspiration).`, notes: [`${back} ${back === 1 ? "use of Bardic Inspiration is" : "uses of Bardic Inspiration are"} back: they have two.`] };
    },
  },
  // ---- Cleric
  {
    id: "potent-vitality",
    name: "Potent Spellcasting: vitality",
    feature: "Improved Blessed Strikes",
    has: (s, L) => classKeyOf(s.cls) === "cleric" && L >= 14 && picked(s, "blessed-strikes", "potent-spellcasting"),
    takes: "free",
    when: "cantrip",
    says: (s) => `After a Cleric cantrip of theirs deals damage: they or a creature within 60 feet gain ${2 * Math.max(0, mod(s, "wis"))} Temporary Hit Points.`,
    reach: () => ({ feet: 60 }),
    asks: () => [{ kind: "target", label: "Who gains them", self: true, others: true }],
    blocked: (s) => (mod(s, "wis") < 1 ? "Twice their Wisdom modifier is nothing to give." : ""),
    run: ({ s, now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.dead) return { problem: "Say who gains them: someone in the scene who is alive." };
      return { effects: [{ type: "temp", target: p.personId, amount: 2 * mod(s, "wis") }], line: `The power of ${now.who}'s spell spills over and steadies ${whom(now, p)}.` };
    },
  },
  // ---- Druid
  {
    id: "natural-recovery",
    name: "Natural Recovery: spell slots",
    feature: "Natural Recovery",
    has: subOf("druid", 6),
    cost: { id: "natural-recovery", by: 1 },
    takes: "free",
    when: "short-rest",
    says: (_s, L) => `After a Short Rest: spent spell slots come back, with levels that add up to ${Math.ceil(L / 2)} at most, and none of level 6 or higher. Once before a Long Rest.`,
    asks: (_s, now, L) => recoveryAsks(now, L),
    blocked: (_s, now) => recoveryBlocked(now),
    run: ({ now, input, L }) => recoveryRun(now, input, L, "Natural Recovery", "Druid", `Rested, ${now.who} sits with the land a while and gathers some of their magic back.`),
  },
  {
    id: "evergreen-wild-shape",
    name: "Evergreen Wild Shape",
    feature: "Archdruid",
    has: is("druid", 20),
    takes: "free",
    when: "initiative",
    says: () => "When Initiative is rolled with no use of Wild Shape left: one comes back.",
    blocked: (_s, now) => ((now.left["wild-shape"] ?? 0) > 0 ? "They still have a use of Wild Shape." : ""),
    run: ({ now }) => ({ spent: [{ id: "wild-shape", by: -1 }], line: `As the fight begins, the wild stirs in ${now.who} again (Evergreen Wild Shape).`, notes: ["One use of Wild Shape is back."] }),
  },
  {
    id: "nature-magician",
    name: "Nature Magician",
    feature: "Archdruid",
    has: is("druid", 20),
    takes: "free",
    says: () => "With no action: uses of Wild Shape are turned into one spell slot, two levels for each use. Once before a Long Rest.",
    asks: (_s, now) => [{ kind: "amount", label: "Uses of Wild Shape given up", min: 1, max: Math.max(1, Math.min(4, now.left["wild-shape"] ?? 0)), start: 1 }],
    blocked: (_s, now) => ((now.left["nature-magician"] ?? 0) < 1 ? "Done once already. It comes back with a Long Rest." : (now.left["wild-shape"] ?? 0) < 1 ? "They have no use of Wild Shape left." : ""),
    run: ({ now, input }) => {
      const given = input.amount ?? 0;
      const have = Math.min(4, now.left["wild-shape"] ?? 0);
      if (!(given >= 1 && given <= have)) return { problem: `Give up from 1 to ${have} uses of Wild Shape.` };
      return {
        spent: [
          { id: "wild-shape", by: given },
          { id: "nature-magician", by: 1 },
        ],
        slots: [{ level: 2 * given, by: -1 }],
        line: `${now.who} gives up their shapes for one great spell.`,
        notes: [`${given} ${given === 1 ? "use" : "uses"} of Wild Shape spent, and they have one more level ${2 * given} spell slot.`],
      };
    },
  },
  {
    id: "natures-sanctuary",
    name: "Nature's Sanctuary",
    feature: "Nature's Sanctuary",
    has: subOf("druid", 14),
    cost: { id: "wild-shape", by: 1 },
    takes: "magic",
    says: () => "A Magic action: spectral trees and vines fill a 15-foot Cube within 120 feet for a minute. They and their allies have Half Cover in it, and their allies the Resistance of Nature's Ward.",
    run: ({ now }) => ({
      line: `${now.who} raises a grove of spectral trees and vines in a 15-foot cube nearby (Nature's Sanctuary). For a minute it shelters ${now.who} and their allies who stand in it.`,
      notes: ["Choose Half Cover on attacks against those who stand in it. Their allies' Resistance there is yours to apply. A Bonus Action moves the Cube up to 60 feet."],
    }),
  },
  // ---- Fighter
  {
    id: "heroic-rally",
    name: "Heroic Rally",
    feature: "Survivor",
    has: subOf("fighter", 18),
    takes: "free",
    when: "turn-start",
    says: (s) => `At the start of their turn, Bloodied and with at least 1 Hit Point: they regain ${Math.max(1, 5 + mod(s, "con"))} Hit Points.`,
    blocked: (_s, now) => {
      const me = personOf(now, now.personId);
      return !me || me.hp < 1 ? "They have no Hit Points left." : me.hp > Math.floor(me.max / 2) ? "They are not Bloodied: more than half their Hit Points are left." : "";
    },
    run: ({ s, now }) => ({ effects: [{ type: "heal", target: now.personId, amount: Math.max(1, 5 + mod(s, "con")) }], line: `${now.who} rallies, hurt as they are (Heroic Rally).` }),
  },
  // ---- Monk
  {
    id: "wholeness-of-body",
    name: "Wholeness of Body",
    feature: "Wholeness of Body",
    has: subOf("monk", 6),
    cost: { id: "wholeness-of-body", by: 1 },
    takes: "bonus",
    says: (s, L) => `A Bonus Action: they regain 1d${martialDie(L)} ${signed(mod(s, "wis"))} Hit Points, at least 1.`,
    run: ({ s, now, roll, L }) => {
      const d = roll(martialDie(L));
      const total = Math.max(1, d + mod(s, "wis"));
      return { dice: [d], sides: martialDie(L), plus: mod(s, "wis"), total, effects: [{ type: "heal", target: now.personId, amount: total }], line: `${now.who} stills themself and mends their own hurts (Wholeness of Body).`, notes: [diceWords([d], martialDie(L), mod(s, "wis"))] };
    },
  },
  {
    id: "perfect-focus",
    name: "Perfect Focus",
    feature: "Perfect Focus",
    has: is("monk", 15),
    takes: "free",
    when: "initiative",
    says: () => "When Initiative is rolled and Uncanny Metabolism is not used, with 3 Focus Points or fewer left: they are back to 4.",
    blocked: (_s, now) => ((now.left.focus ?? 0) >= 4 ? "They have 4 Focus Points or more." : ""),
    run: ({ now }) => {
      const back = 4 - (now.left.focus ?? 0);
      return { spent: [{ id: "focus", by: -back }], line: `As the fight begins, ${now.who} finds their focus again (Perfect Focus).`, notes: [`${back} Focus ${back === 1 ? "Point is" : "Points are"} back: they have 4.`] };
    },
  },
  {
    id: "superior-defense",
    name: "Superior Defense",
    feature: "Superior Defense",
    has: is("monk", 18),
    cost: { id: "focus", by: 3 },
    takes: "free",
    when: "turn-start",
    says: () => "At the start of their turn, for a minute or until they are Incapacitated: Resistance to all damage except Force.",
    blocked: (_s, now) => (now.on.includes("superior-defense") ? "It is on already." : ""),
    run: ({ now }) => ({ on: "superior-defense", line: `${now.who} bolsters themself against harm (Superior Defense).`, notes: ["While it lasts the app halves all damage they take except Force. It ends with the fight, a rest or a new scene, or when you end it."] }),
  },
  {
    id: "superior-defense-end",
    name: "End Superior Defense",
    feature: "Superior Defense",
    has: is("monk", 18),
    takes: "free",
    says: () => "The minute is over, or they are Incapacitated.",
    blocked: (_s, now) => (now.on.includes("superior-defense") ? "" : "It is not on."),
    run: ({ now }) => ({ off: "superior-defense", line: `${now.who}'s guard against harm lapses.` }),
  },
  {
    id: "quivering-palm",
    name: "Quivering Palm",
    feature: "Quivering Palm",
    has: subOf("monk", 17),
    cost: { id: "focus", by: 4 },
    takes: "free",
    when: "bare-hit",
    says: (_s, L) => `After a hit with an Unarmed Strike: vibrations are set in the target, harmless for ${L} days until they are ended. One creature at a time.`,
    asks: () => [{ kind: "target", label: "Who was hit", self: false, others: true }],
    run: ({ now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who was hit: someone else in the scene." };
      return { on: "quivering-palm", what: p.name, line: `${now.who}'s strike leaves a vibration in ${p.name}'s body that ${p.name} cannot feel (Quivering Palm).`, notes: ["End the vibrations under Features, with an action or in place of one attack: the target then makes its saving throw. Setting them in someone else ends these."] };
    },
  },
  {
    id: "quivering-palm-end",
    name: "End the vibrations",
    feature: "Quivering Palm",
    has: subOf("monk", 17),
    takes: "attack",
    says: (s) => `An action, or one attack of the Attack action: the target makes a Constitution saving throw against DC ${saveDc(s, "wis")}, and takes 10d12 Force damage or half. Or they end harmlessly, with no action.`,
    asks: () => [
      { kind: "choice", label: "How they end", options: [{ id: "harm", name: "With their full force" }, { id: "harmless", name: "Harmlessly" }] },
      { kind: "target", label: "Who carries them", self: false, others: true },
    ],
    blocked: (_s, now) => (now.on.includes("quivering-palm") ? "" : "No one carries their vibrations."),
    run: ({ s, now, input, roll }) => {
      if (input.choice === "harmless") return { off: "quivering-palm", takes: "free", line: `${now.who} lets the vibrations they set fade away, harmlessly.` };
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who carries the vibrations: someone else in the scene." };
      const dice = rollMany(roll, 10, 12);
      return {
        off: "quivering-palm",
        dice,
        sides: 12,
        total: sumOf(dice),
        saves: [{ target: p.personId, ability: "con", dc: saveDc(s, "wis"), fail: "takes the full force of it", pass: "withstands half of it", damage: { amount: sumOf(dice), kind: "Force", onPass: "half" } }],
        line: `${now.who} ends the vibrations they set in ${p.name}'s body (Quivering Palm).`,
        notes: [`Force damage, ${diceWords(dice, 12)}.`],
      };
    },
  },
  // ---- Paladin
  {
    id: "abjure-foes",
    name: "Abjure Foes",
    feature: "Abjure Foes",
    has: is("paladin", 9),
    cost: { id: "channel-divinity", by: 1 },
    takes: "magic",
    says: (s) =>
      `A Magic action: up to ${Math.max(1, mod(s, "cha"))} of the creatures they can see within 60 feet each make a Wisdom saving throw against DC ${saveDc(s, "cha")}. One that fails is Frightened for a minute or until it takes damage, and can only move, act or take a Bonus Action on its turn.`,
    reach: () => ({ feet: 60, sees: true }),
    asks: () => [{ kind: "targets", label: "The foes" }],
    run: ({ s, now, input }) => {
      const most = Math.max(1, mod(s, "cha"));
      const targets = othersOf(now, input.targets);
      if (targets.length === 0) return { problem: "Say which foes: someone else in the scene." };
      if (targets.length > most) return { problem: `Abjure Foes reaches ${most} ${most === 1 ? "creature" : "creatures"} at most: their Charisma modifier.` };
      return {
        // "have the Frightened condition for 1 minute or until it takes any damage"
        saves: targets.map((p) => ({
          target: p.personId,
          ability: "wis" as const,
          dc: saveDc(s, "cha"),
          fail: "is Frightened for a minute or until it takes damage, and on its turn can only move, take an action or take a Bonus Action",
          pass: "is not overawed",
          against: ["frightened"],
          // "While Frightened in this way, a target can do only one of the following on its turns: move, take an action, or take a Bonus Action."
          leaves: {
            fail: [
              { what: "frightened" as const, until: "minute" as const, hurt: true as const },
              { what: "one-thing" as const, until: "minute" as const, hurt: true as const, with: "frightened" as const },
            ],
          },
        })),
        line: `${now.who} presents their Holy Symbol and overwhelms their foes with awe (Abjure Foes).`,
        notes: [],
      };
    },
  },
  {
    id: "restoring-touch",
    name: "Restoring Touch",
    feature: "Restoring Touch",
    has: is("paladin", 14),
    takes: "bonus",
    says: () => "With Lay On Hands: 5 Hit Points of the pool for each end Blinded, Charmed, Deafened, Frightened, Paralyzed or Stunned on the creature touched. No Hit Points are regained by those.",
    reach: () => TOUCH,
    asks: (_s, now) => [
      { kind: "target", label: "Who is touched", self: true, others: true },
      { kind: "amount", label: "Conditions ended", min: 1, max: Math.max(1, Math.min(6, Math.floor((now.left["lay-on-hands"] ?? 0) / 5))), start: 1 },
    ],
    blocked: (_s, now) => ((now.left["lay-on-hands"] ?? 0) < 5 ? "It takes 5 Hit Points of the pool for each condition, and fewer are left." : ""),
    run: ({ now, input }) => {
      const p = personOf(now, input.target);
      const ended = input.amount ?? 0;
      const pool = now.left["lay-on-hands"] ?? 0;
      if (!p || p.dead) return { problem: "Say who is touched: someone in the scene who is alive." };
      if (!(ended >= 1 && ended <= 6 && 5 * ended <= pool)) return { problem: `Each condition takes 5 from the pool, which holds ${pool}. End from 1 to ${Math.min(6, Math.floor(pool / 5))}.` };
      // Those of the six they have, in the book's order, as many as were asked for: the pool pays only for what is ended.
      const has = p.conditions ? RESTORED.filter((c) => p.conditions!.includes(c)) : RESTORED.slice(0, ended);
      if (has.length === 0) return { problem: `${p.name} has none of Blinded, Charmed, Deafened, Frightened, Paralyzed and Stunned: no card and no line of the fight says so.` };
      const what = has.slice(0, ended);
      const names = what.map(conditionName).join(", ");
      return {
        spent: [{ id: "lay-on-hands", by: 5 * what.length }],
        ...(p.conditions ? { lifts: [{ target: p.personId, what }] } : {}),
        line: `${now.who} lays their hands on ${whom(now, p)} and lifts what afflicts them: ${p.conditions ? `${names} ${what.length === 1 ? "ends" : "end"}` : what.length === 1 ? "one condition ends" : `${what.length} conditions end`}.`,
        notes: [`${5 * what.length} from the pool, ${pool - 5 * what.length} left in it.`],
      };
    },
  },
  {
    id: "holy-nimbus",
    name: "Holy Nimbus",
    feature: "Holy Nimbus",
    has: subOf("paladin", 20),
    cost: { id: "holy-nimbus", by: 1 },
    takes: "bonus",
    says: (s) => `A Bonus Action, for ten minutes: their aura is filled with sunlight, an enemy that starts its turn in it takes ${Math.max(0, mod(s, "cha") + s.proficiency)} Radiant damage, and they have Advantage on saving throws a Fiend or an Undead forces on them.`,
    blocked: (_s, now) => (now.on.includes("holy-nimbus") ? "It is on already." : ""),
    run: ({ now }) => ({ on: "holy-nimbus", line: `${now.who}'s aura blazes with holy light, bright as the sun (Holy Nimbus).`, notes: ["Deal its Radiant damage under Features when an enemy starts its turn in the aura. Tick Advantage on a saving throw a Fiend or an Undead forces on them. It ends with a rest or a new scene, or when you end it."] }),
  },
  {
    id: "holy-nimbus-burn",
    name: "Holy Nimbus: Radiant damage",
    feature: "Holy Nimbus",
    has: subOf("paladin", 20),
    takes: "free",
    says: (s) => `An enemy that starts its turn in the aura takes ${Math.max(0, mod(s, "cha") + s.proficiency)} Radiant damage.`,
    reach: (_s, L) => ({ feet: auraFeet(L), around: true }),
    asks: () => [{ kind: "target", label: "Who starts their turn in the aura", self: false, others: true }],
    blocked: (s, now) => (!now.on.includes("holy-nimbus") ? "Holy Nimbus is not on." : mod(s, "cha") + s.proficiency < 1 ? "It would deal no damage." : ""),
    run: ({ s, now, input }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who starts their turn in the aura: someone else in the scene." };
      return { effects: [{ type: "harm", target: p.personId, amount: mod(s, "cha") + s.proficiency, kind: "Radiant" }], line: `The holy light around ${now.who} sears ${p.name}.` };
    },
  },
  {
    id: "holy-nimbus-end",
    name: "End Holy Nimbus",
    feature: "Holy Nimbus",
    has: subOf("paladin", 20),
    takes: "free",
    says: () => "The light fades, with no action.",
    blocked: (_s, now) => (now.on.includes("holy-nimbus") ? "" : "It is not on."),
    run: ({ now }) => ({ off: "holy-nimbus", line: `The holy light around ${now.who} fades.` }),
  },
  {
    id: "holy-nimbus-again",
    name: "A spell slot for Holy Nimbus",
    feature: "Holy Nimbus",
    has: subOf("paladin", 20),
    takes: "free",
    says: () => "With no action: a level 5 spell slot is spent to have Holy Nimbus back.",
    blocked: (_s, now) => ((now.left["holy-nimbus"] ?? 0) > 0 ? "Holy Nimbus is not spent." : now.slots.some((x) => x.level === 5 && !x.pact && x.left > 0) ? "" : "They have no level 5 spell slot left."),
    run: ({ now }) => ({ spent: [{ id: "holy-nimbus", by: -1 }], slots: [{ level: 5, by: 1 }], line: `${now.who} gives up a great spell to call the holy light again.`, notes: ["A level 5 spell slot is spent, and Holy Nimbus is back."] }),
  },
  // ---- Ranger
  {
    id: "tireless",
    name: "Tireless",
    feature: "Tireless",
    has: is("ranger", 10),
    cost: { id: "tireless", by: 1 },
    takes: "magic",
    says: (s) => `A Magic action: they gain 1d8 ${signed(mod(s, "wis"))} Temporary Hit Points, at least 1.`,
    run: ({ s, now, roll }) => {
      const d = roll(8);
      const total = Math.max(1, d + mod(s, "wis"));
      return { dice: [d], sides: 8, plus: mod(s, "wis"), total, effects: [{ type: "temp", target: now.personId, amount: total }], line: `${now.who} draws on the wild to keep going (Tireless).`, notes: [diceWords([d], 8, mod(s, "wis"))] };
    },
  },
  {
    id: "natures-veil",
    name: "Nature's Veil",
    feature: "Nature's Veil",
    has: is("ranger", 14),
    cost: { id: "natures-veil", by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action: they are Invisible until the end of their next turn.",
    // "you can give yourself the Invisible condition until the end of your next turn"
    run: ({ now }) => ({
      line: `${now.who} calls on the spirits of nature and fades from sight (Nature's Veil): they cannot be seen until the end of their next turn.`,
      gives: [{ target: now.personId, leaves: [{ what: "invisible", until: "end" }] }],
      notes: [],
    }),
  },
  {
    id: "superior-hunters-prey",
    name: "Superior Hunter's Prey",
    feature: "Superior Hunter's Prey",
    has: subOf("ranger", 11),
    takes: "free",
    when: "hit-once",
    says: (_s, L) => `Once a turn, when they damage the creature marked by their Hunter's Mark: another creature they can see within 30 feet of it takes the mark's 1d${markDie(L)} Force damage too.`,
    // "a different creature that you can see within 30 feet of the first creature"
    reach: (_s, _L, now) => {
      const first = now.fight?.done?.hits.at(-1)?.targetId;
      return { feet: 30, sees: true, ...(first === undefined ? {} : { from: first }) };
    },
    asks: () => [{ kind: "target", label: "The other creature", self: false, others: true }],
    run: ({ now, input, roll, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say which other creature: someone else in the scene." };
      if (p.personId === now.fight?.done?.hits.at(-1)?.targetId) return { problem: `${p.name} is who they hit. The mark leaps to a different creature.` };
      const d = roll(markDie(L));
      return { dice: [d], sides: markDie(L), total: d, effects: [{ type: "harm", target: p.personId, amount: d, kind: "Force" }], line: `The force of ${now.who}'s mark leaps to ${p.name} as well.`, notes: [`1d${markDie(L)}: ${d} Force damage.`] };
    },
  },
  {
    id: "superior-hunters-defense",
    name: "Superior Hunter's Defense",
    feature: "Superior Hunter's Defense",
    has: subOf("ranger", 15),
    takes: "reaction",
    when: "hurt",
    says: () => "A Reaction when they take damage: Resistance to it, and to other damage of its type until the end of the turn. Half of it is given back.",
    asks: (_s, now) => hitAsk(now, "The damage they took"),
    run: ({ now, input }) => {
      // "Resistance to that damage and any other damage of the same type until the end of the current turn": kept by the
      // app for as long as a fight says when that is. A hit it answers is made again, and meets it like any other.
      const kinds = (now.kinds ?? [now.blow?.kind ?? ""]).filter((k) => k !== "");
      const gives = now.fight && kinds.length > 0 ? { gives: [{ target: now.personId, leaves: [{ what: "resists" as const, until: "turn" as const, kinds }] }] } : {};
      if (now.answering) return { ...gives, ...(kinds.length > 0 ? {} : { answer: { resist: true as const } }), line: `${now.who} turns with the blow.`, notes: ["They have Resistance to the attack's damage."] };
      const hit = input.amount ?? now.lastHit;
      if (!(hit >= 1)) return { problem: "Say how much damage they took." };
      const off = hit - Math.floor(hit / 2);
      return { ...gives, effects: [{ type: "back", target: now.personId, amount: off }], line: `${now.who} turns with the blow, and it does less harm than it seemed.`, notes: [`Half of the ${hit} damage, rounded down, stands: ${off} is given back.`] };
    },
  },
  // ---- Rogue
  {
    id: "cunning-strike-save",
    name: "Cunning Strike: the saving throw",
    feature: "Cunning Strike",
    has: is("rogue", 5),
    takes: "free",
    when: "cunning-hit",
    says: (s) => `After a hit with a Cunning Strike effect that asks for one: the target makes its saving throw against DC ${8 + mod(s, "dex") + s.proficiency}.`,
    asks: (_s, now, L) => [
      { kind: "target", label: "Who was hit", self: false, others: true, ...firstHit(now, (h) => h.extras.some((x) => CUNNING_TICKS.includes(x))) },
      { kind: "choice", label: "The effect", options: CUNNING.filter((c) => c.from <= L).map((c) => ({ id: c.id, name: `${c.name} (${ABILITY_NAME[c.ability]})` })) },
    ],
    run: ({ s, now, input, L }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who was hit: someone else in the scene." };
      const c = CUNNING.find((x) => x.id === input.choice && x.from <= L);
      if (!c) return { problem: "Say which effect: one their level gives." };
      // "the effect occurs immediately after the attack's damage is dealt": in a fight it follows a hit of this turn that had its tick, once for each tick.
      const done = now.fight?.done;
      if (done) {
        const ticked = done.hits.filter((h) => h.targetId === p.personId).flatMap((h) => h.extras.filter((x) => (c.tick === "cunning-strike" ? x === "cunning-strike" || x === "cunning-strike-2" : x === c.tick)));
        if (ticked.length === 0) return { problem: `No hit of theirs on ${p.name} this turn had ${c.tick === "cunning-strike" ? "a Cunning Strike" : c.name} ticked: tick it on the attack first.` };
        const all = done.hits.flatMap((h) => h.extras.filter((x) => CUNNING_TICKS.includes(x))).length;
        if (timesUsed(done, "cunning-strike-save") >= all) return { problem: "Each Cunning Strike ticked this turn has had its saving throw." };
      }
      return {
        saves: [{ target: p.personId, ability: c.ability, dc: 8 + mod(s, "dex") + s.proficiency, fail: c.fail, pass: c.pass, ...(c.gives ? { against: [c.gives] } : {}), ...(c.leaves ? { leaves: { fail: c.leaves } } : {}) }],
        what: c.name,
        line: `${now.who}'s strike on ${p.name} had more than a blade's edge to it (Cunning Strike, ${c.name}).`,
        notes: c.after ? [c.after] : [],
      };
    },
  },
  {
    id: "stroke-of-luck",
    name: "Stroke of Luck",
    feature: "Stroke of Luck",
    has: is("rogue", 20),
    cost: { id: "stroke-of-luck", by: 1 },
    takes: "free",
    when: "failed",
    says: () => "After a d20 roll of theirs fails: the die counts as a 20.",
    run: ({ now }) => ({ line: `${now.who}'s luck turns at the last moment (Stroke of Luck): the roll that failed counts as a 20 on the die.`, notes: ["Count the die as 20 and add what they add to it. An attack with a 20 on the die is a Critical Hit: deal its damage under Hit Points, with the dice doubled."] }),
  },
  // ---- Sorcerer
  {
    id: "innate-sorcery-points",
    name: "Innate Sorcery, for Sorcery Points",
    feature: "Sorcery Incarnate",
    has: is("sorcerer", 7),
    cost: { id: "sorcery-points", by: 2 },
    takes: "bonus",
    says: () => "With no use of Innate Sorcery left: 2 Sorcery Points switch it on, as a Bonus Action.",
    blocked: (_s, now) => (now.on.includes("innate-sorcery") ? "It is on already." : (now.left["innate-sorcery"] ?? 0) > 0 ? "They still have a use of Innate Sorcery." : ""),
    run: ({ now }) => ({ on: "innate-sorcery", line: `${now.who} lets the magic in their blood loose (Innate Sorcery).`, notes: ["It lasts a minute: the app ends it with the fight, a rest or a new scene, or when you end it."] }),
  },
  {
    id: "dragon-wings",
    name: "Dragon Wings",
    feature: "Dragon Wings",
    has: subOf("sorcerer", 14),
    cost: { id: "dragon-wings", by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action: draconic wings and a Fly Speed of 60 feet, for an hour or until they dismiss them.",
    blocked: (_s, now) => (now.on.includes("dragon-wings") ? "They have their wings already." : ""),
    run: ({ now }) => ({ on: "dragon-wings", line: `Draconic wings unfold from ${now.who}'s back (Dragon Wings): for the next hour they can fly.`, notes: ["In a fight they go by them, up and down as well. They last an hour: the app ends them with a rest, or when you end them."] }),
  },
  {
    id: "dragon-wings-end",
    name: "Dismiss the wings",
    feature: "Dragon Wings",
    has: subOf("sorcerer", 14),
    takes: "free",
    says: () => "The wings are gone, with no action.",
    blocked: (_s, now) => (now.on.includes("dragon-wings") ? "" : "They have no wings."),
    run: ({ now }) => ({ off: "dragon-wings", line: `${now.who}'s draconic wings fold away and are gone.` }),
  },
  {
    id: "dragon-wings-again",
    name: "Sorcery Points for Dragon Wings",
    feature: "Dragon Wings",
    has: subOf("sorcerer", 14),
    takes: "free",
    says: () => "With no action: 3 Sorcery Points are spent to have Dragon Wings back.",
    blocked: (_s, now) => ((now.left["dragon-wings"] ?? 0) > 0 ? "Dragon Wings is not spent." : (now.left["sorcery-points"] ?? 0) < 3 ? "It takes 3 Sorcery Points." : ""),
    run: ({ now }) => ({
      spent: [
        { id: "sorcery-points", by: 3 },
        { id: "dragon-wings", by: -1 },
      ],
      line: `${now.who} spends raw magic to call their wings again.`,
      notes: ["3 Sorcery Points are spent, and Dragon Wings is back."],
    }),
  },
  // ---- Warlock
  {
    id: "dark-ones-own-luck",
    name: "Dark One's Own Luck",
    feature: "Dark One's Own Luck",
    has: subOf("warlock", 6),
    cost: { id: "dark-ones-own-luck", by: 1 },
    takes: "free",
    when: "tested",
    says: () => "When they make an ability check or a saving throw, after seeing the roll: 1d10 is added to it. Once for a roll.",
    run: ({ now, roll }) => {
      const d = roll(10);
      return { dice: [d], sides: 10, total: d, line: `${now.who}'s patron tips the scales (Dark One's Own Luck): ${d} is added to the roll just made.`, notes: [`1d10: ${d}. If that reaches the number the roll needed, it succeeds after all.`] };
    },
  },
  {
    id: "fiendish-resilience",
    name: "Fiendish Resilience",
    feature: "Fiendish Resilience",
    has: subOf("warlock", 10),
    takes: "free",
    when: "rest",
    says: () => "After a Short or a Long Rest: one damage type other than Force. They have Resistance to it until another is chosen.",
    asks: () => [{ kind: "choice", label: "The damage type", options: DAMAGE_TYPES.filter((t) => t !== "Force").map((t) => ({ id: t, name: t })) }],
    run: ({ now, input }) => {
      const kind = DAMAGE_TYPES.find((t) => t === input.choice && t !== "Force");
      if (!kind) return { problem: "Say which damage type: any but Force." };
      const before = now.on.find((id) => id.startsWith(RESIST));
      return { ...(before ? { off: before } : {}), on: `${RESIST}${kind}`, what: kind, line: `${now.who}'s patron hardens them against ${kind.toLowerCase()} damage (Fiendish Resilience).`, notes: [`The app halves ${kind} damage they take, until another type is chosen here.`] };
    },
  },
  {
    id: "hurl-through-hell",
    name: "Hurl Through Hell",
    feature: "Hurl Through Hell",
    has: subOf("warlock", 14),
    cost: { id: "hurl-through-hell", by: 1 },
    takes: "free",
    when: "hit-once",
    says: (s) => `Once a turn, after a hit with an attack roll: the target makes a Charisma saving throw against DC ${saveDc(s, "cha")}. Failed, it takes 8d10 Psychic damage unless it is a Fiend, and is gone and Incapacitated until the end of their next turn.`,
    asks: () => [
      { kind: "target", label: "Who was hit", self: false, others: true },
      { kind: "choice", label: "If their sheet says no kind of creature", options: [{ id: "other", name: "Is no Fiend" }, { id: "fiend", name: "Is a Fiend: no damage" }] },
    ],
    run: ({ s, now, input, roll }) => {
      const p = personOf(now, input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who was hit: someone else in the scene." };
      // "The target takes 8d10 Psychic damage if it isn't a Fiend": their sheet says it, and the choice only where it says no kind.
      const fiend = p.kind !== undefined ? p.kind === "Fiend" : input.choice === "fiend";
      const bySheet = p.kind !== undefined && fiend !== (input.choice === "fiend") ? [`By their sheet ${p.name} is ${aKind(p.kind)}${fiend ? ": no damage" : ", and no Fiend"}.`] : [];
      const dice = fiend ? [] : rollMany(roll, 8, 10);
      return {
        ...(fiend ? {} : { dice, sides: 10, total: sumOf(dice) }),
        saves: [
          {
            target: p.personId,
            ability: "cha",
            dc: saveDc(s, "cha"),
            fail: `vanishes, hurled through a nightmare landscape, and is Incapacitated until the end of ${now.who}'s next turn, when it returns to where it was`,
            pass: "stays where it is",
            ...(fiend ? {} : { damage: { amount: sumOf(dice), kind: "Psychic" as const, onPass: "none" as const } }),
          },
        ],
        line: `${now.who} tries to hurl ${p.name} through the Lower Planes (Hurl Through Hell).`,
        notes: [...bySheet, ...(fiend ? [] : [`Psychic damage, ${diceWords(dice, 10)}.`]), "If it failed, it is gone until the end of their next turn: give it the Incapacitated card until then."],
      };
    },
  },
  {
    id: "hurl-through-hell-again",
    name: "A Pact Magic slot for Hurl Through Hell",
    feature: "Hurl Through Hell",
    has: subOf("warlock", 14),
    takes: "free",
    says: () => "With no action: a Pact Magic slot is spent to have Hurl Through Hell back.",
    blocked: (_s, now) => ((now.left["hurl-through-hell"] ?? 0) > 0 ? "Hurl Through Hell is not spent." : now.slots.some((x) => x.pact && x.left > 0) ? "" : "They have no Pact Magic slot left."),
    run: ({ now }) => {
      const pact = now.slots.find((x) => x.pact && x.left > 0);
      if (!pact) return { problem: "They have no Pact Magic slot left." };
      return { spent: [{ id: "hurl-through-hell", by: -1 }], slots: [{ level: pact.level, by: 1, pact: true }], line: `${now.who} gives up a spell to their patron for another such cast.`, notes: ["A Pact Magic slot is spent, and Hurl Through Hell is back."] };
    },
  },
  // ---- what a species gives (character-origins/character-species/species-descriptions)
  {
    // Nothing of a choice that was not made is guessed at: it is said where it would be used.
    id: "born-choice",
    name: "What their species lets them choose",
    feature: "Species",
    has: (s) => bornMissing(s.species, s.born) !== "",
    takes: "free",
    says: (s) => `${bornMissing(s.species, s.born)}: it is not chosen yet, so none of what it gives is theirs.`,
    blocked: (s) => `${bornMissing(s.species, s.born)} is not chosen yet. It is on their sheet, which opens from their own page under Characters.`,
    run: () => ({ problem: "It is chosen on their sheet." }),
  },
  {
    id: "clouds-jaunt",
    name: "Cloud's Jaunt",
    feature: "Giant Ancestry",
    has: gift("cloud"),
    cost: { id: GIANT, by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action: they teleport up to 30 feet to an empty space they can see. It takes none of their movement, and nobody gets an Opportunity Attack for it.",
    run: ({ now }) => ({ line: `${now.who} vanishes, and stands somewhere else they could see, no more than 30 feet away.` }),
  },
  {
    id: "stones-endurance",
    name: "Stone's Endurance",
    feature: "Giant Ancestry",
    has: gift("stone"),
    cost: { id: GIANT, by: 1 },
    takes: "reaction",
    says: (s) => `A Reaction to the damage they just took: 1d12 ${signed(mod(s, "con"))} of it does not reach them. If it had brought them down, it may leave them standing.`,
    blocked: (_s, now) => (now.answering || (now.blow && !now.blow.past && now.lastHit > 0) ? "" : "It answers damage at once, and nothing has just hurt them."),
    down: true,
    run: ({ s, now, roll }) => {
      const d = roll(12);
      const plus = mod(s, "con");
      // The hit has not landed yet: what comes off it comes off the attack as it is made again.
      if (now.answering) return { dice: [d], sides: 12, plus, total: d + plus, answer: { less: Math.max(0, d + plus) }, line: `${now.who} takes the blow like stone.`, notes: [diceWords([d], 12, plus), "That much comes off the attack's damage."] };
      const off = Math.min(now.lastHit, Math.max(0, d + plus));
      return {
        dice: [d],
        sides: 12,
        plus,
        total: d + plus,
        effects: off > 0 ? [{ type: "less", target: now.personId, amount: off }] : [],
        line: `${now.who} takes the blow like stone${off >= now.lastHit ? ", and it does them no harm at all" : ", and it does less harm than it seemed"}.`,
        notes: [diceWords([d], 12, plus), `The damage was ${now.lastHit}, and is ${now.lastHit - off}.`],
      };
    },
  },
  {
    id: "storms-thunder",
    name: "Storm's Thunder",
    feature: "Giant Ancestry",
    has: gift("storm"),
    cost: { id: GIANT, by: 1 },
    takes: "reaction",
    says: () => "A Reaction to damage from someone within 60 feet: 1d8 Thunder damage to whoever did it.",
    asks: (_s, now) => (now.blow && now.blow.by === null ? [{ kind: "target", label: "Who hurt them", self: false, others: true }] : []),
    blocked: (_s, now) => (!now.blow || now.blow.past || now.lastHit <= 0 ? "It answers damage at once, and nothing has just hurt them." : now.blow.by === now.personId ? "They hurt themself." : ""),
    run: ({ now, input, roll }) => {
      const p = personOf(now, now.blow?.by ?? input.target);
      if (!p || p.personId === now.personId || p.dead) return { problem: "Say who hurt them: someone else in the scene, and alive." };
      const d = roll(8);
      return { dice: [d], sides: 8, total: d, effects: [{ type: "harm", target: p.personId, amount: d, kind: "Thunder" }], line: `Thunder answers for ${now.who}, and rolls over ${p.name}.`, notes: [`Thunder damage, ${diceWords([d], 8)}.`] };
    },
  },
  {
    id: "breath-weapon",
    name: "Breath Weapon",
    feature: "Breath Weapon",
    has: (s) => s.species === "dragonborn" && dragonOf(s.born?.ancestry) !== undefined,
    cost: { id: "breath-weapon", by: 1 },
    takes: "attack",
    says: (s, L) => `One attack of the Attack action: ${breathDice(L)}d10 ${dragonOf(s.born?.ancestry)?.kind} damage to everyone in a 15-foot Cone, or in a Line 30 feet long and 5 feet wide. A Dexterity saving throw against DC ${saveDc(s, "con")} takes half.`,
    reach: () => ({ feet: 30 }),
    asks: () => [
      { kind: "choice", label: "Its shape", options: [{ id: "cone", name: "A 15-foot Cone" }, { id: "line", name: "A Line, 30 feet long and 5 feet wide" }] },
      { kind: "targets", label: "Who is in it" },
    ],
    run: ({ s, now, input, roll, L }) => {
      const kind = dragonOf(s.born?.ancestry)?.kind ?? "";
      const meant = othersOf(now, input.targets);
      if (meant.length === 0) return { problem: "Say who is in it: someone else in the scene, and alive." };
      // "Each creature in that area must make a Dexterity saving throw": on a map whoever else stands in it as well.
      const laid = now.reaches?.caught(input.choice === "line" ? { shape: "line", feet: 30, wide: 5, self: true } : { shape: "cone", feet: 15, self: true }, null, meant.map((p) => p.personId));
      if (laid && "problem" in laid) return laid;
      const caught = laid ? othersOf(now, laid.ids) : meant;
      const dice = rollMany(roll, breathDice(L), 10);
      const line = input.choice === "line";
      return {
        dice,
        sides: 10,
        total: sumOf(dice),
        saves: caught.map((p) => ({ target: p.personId, ability: "dex" as const, dc: saveDc(s, "con"), fail: "is caught in the full force of it", pass: "is out of the worst of it", damage: { amount: sumOf(dice), kind, onPass: "half" as const } })),
        line: `${now.who} breathes out ${BREATH[kind] ?? "a dragon's breath"} in ${line ? "a line 30 feet long" : "a cone 15 feet long"}.`,
        notes: [`${kind} damage, ${diceWords(dice, 10)}.`],
      };
    },
  },
  {
    id: "clockwork-make",
    name: "Make a clockwork device",
    feature: "Gnomish Lineage",
    has: rockGnome,
    cost: { id: "clockwork", by: 1 },
    takes: "free",
    when: "minute",
    says: () => "Ten minutes, casting Prestidigitation: a Tiny clockwork toy, fire starter or music box, with Armor Class 5 and 1 Hit Point. It does one effect of Prestidigitation when it is set going, and falls apart after 8 hours. Three at a time at most.",
    asks: () => [{ kind: "text", label: "What it is, and which effect it does" }],
    blocked: (_s, now) => (now.fight ? "It takes ten minutes, and a turn is six seconds." : ""),
    run: ({ now, input }) => {
      const what = (input.text ?? "").trim();
      if (!what) return { problem: "Say what the device is, and which effect of Prestidigitation it does." };
      return { what, line: `Over ten minutes ${now.who} puts together a tiny clockwork device: ${what}. It will hold together for eight hours.` };
    },
  },
  {
    id: "clockwork-start",
    name: "Set a device going",
    feature: "Gnomish Lineage",
    has: rockGnome,
    takes: "bonus",
    says: () => "A Bonus Action, by touch, for them or anyone else: a device of theirs does its effect.",
    asks: () => [{ kind: "text", label: "Which device" }],
    blocked: (_s, now) => ((now.left.clockwork ?? 3) >= 3 ? "They have no device." : ""),
    run: ({ now, input }) => {
      const what = (input.text ?? "").trim();
      return what ? { what, line: `${now.who} touches a tiny clockwork device and sets it going: ${what}.` } : { problem: "Say which device." };
    },
  },
  {
    id: "clockwork-dismantle",
    name: "Take a device apart",
    feature: "Gnomish Lineage",
    has: rockGnome,
    takes: "action",
    says: () => "An action, Utilize, by touch: a device of theirs is taken apart, and another can be made in its place.",
    blocked: (_s, now) => ((now.left.clockwork ?? 3) >= 3 ? "They have no device." : ""),
    run: ({ now }) => ({ spent: [{ id: "clockwork", by: -1 }], line: `${now.who} takes one of their tiny clockwork devices apart.` }),
  },
  {
    id: "adrenaline-rush",
    name: "Adrenaline Rush",
    feature: "Adrenaline Rush",
    has: kin("orc"),
    cost: { id: "adrenaline-rush", by: 1 },
    takes: "bonus",
    says: (s) => `A Bonus Action: they take the Dash action, and gain ${s.proficiency} Temporary Hit Points, their Proficiency Bonus.`,
    run: ({ s, now }) => ({
      effects: [{ type: "temp", target: now.personId, amount: s.proficiency }],
      line: `${now.who} takes the Dash action on a rush of adrenaline: this turn they can cover twice the ground.`,
      notes: [`Temporary Hit Points: ${s.proficiency}, their Proficiency Bonus.`],
    }),
  },
  {
    id: "stonecunning",
    name: "Stonecunning",
    feature: "Stonecunning",
    has: kin("dwarf"),
    cost: { id: "stonecunning", by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action, on a stone surface or touching one: Tremorsense out to 60 feet for 10 minutes. They pinpoint creatures and moving things in contact with the same surface. It finds nothing in the air, and it is not sight.",
    run: ({ now }) => ({
      line: `${now.who} feels through the stone: for ten minutes, while they stand on stone or touch it, they can pinpoint every creature and moving thing within 60 feet that is in contact with the same surface. Nothing in the air is felt, and it is not sight.`,
    }),
  },
  {
    id: "large-form",
    name: "Large Form",
    feature: "Large Form",
    has: kin("goliath", 5),
    cost: { id: "large-form", by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action, in a big enough space: they are Large for 10 minutes or until they end it. Advantage on Strength checks and 10 feet more Speed, both of which the app gives.",
    blocked: (_s, now) => (now.on.includes("large-form") ? "They are Large already." : ""),
    run: ({ now }) => ({
      on: "large-form",
      line: `${now.who} grows to a Large size for ten minutes or until they end it: stronger in every test of Strength, and 10 feet faster.`,
      notes: ["Advantage on their Strength checks is given by the app while it lasts. It ends with a rest or a new scene, or when you end it."],
    }),
  },
  {
    id: "large-form-end",
    name: "End Large Form",
    feature: "Large Form",
    has: kin("goliath", 5),
    takes: "free",
    says: () => "No action: they go back to their own size now.",
    blocked: (_s, now) => (now.on.includes("large-form") ? "" : "They are their own size."),
    run: ({ now }) => ({ off: "large-form", line: `${now.who} goes back to their own size.` }),
  },
  {
    id: "draconic-flight",
    name: "Draconic Flight",
    feature: "Draconic Flight",
    has: kin("dragonborn", 5),
    cost: { id: "draconic-flight", by: 1 },
    takes: "bonus",
    says: () => "A Bonus Action: spectral wings for 10 minutes, or until they retract them or are Incapacitated. A Fly Speed equal to their Speed.",
    blocked: (_s, now) => (now.on.includes("draconic-flight") ? "Their wings are out already." : ""),
    run: ({ now }) => ({
      on: "draconic-flight",
      line: `${now.who} sprouts spectral wings on their back: for ten minutes, or until they retract them or cannot act, they can fly as fast as they walk.`,
      notes: ["In a fight they go by them, up and down as well. It ends with a rest or a new scene, when they cannot act, or when you end it."],
    }),
  },
  {
    id: "draconic-flight-end",
    name: "Retract the wings",
    feature: "Draconic Flight",
    has: kin("dragonborn", 5),
    takes: "free",
    says: () => "No action: the spectral wings are gone now.",
    blocked: (_s, now) => (now.on.includes("draconic-flight") ? "" : "Their wings are not out."),
    run: ({ now }) => ({ off: "draconic-flight", line: `${now.who}'s spectral wings fade.` }),
  },
];

/** The Metamagic options someone may name: the ones chosen in the steps, or all of them when none was. */
export function metamagicOf(s: Pick<ClassState, "metamagic"> & { parts?: readonly ClassState[] }): readonly { id: string; name: string; cost: number; does: string }[] {
  const mine = s.parts ? s.parts.find((p) => p.cls === "sorcerer")?.metamagic : s.metamagic;
  const chosen = METAMAGIC.filter((m) => mine?.includes(m.id));
  return chosen.length > 0 ? chosen : METAMAGIC;
}

const costWords = (resources: readonly Resource[], cost: { id: string; by: number } | undefined, renames?: ClassState["renames"]): string => {
  if (!cost) return "";
  const r = resources.find((x) => x.id === cost.id || renames?.[x.id] === cost.id);
  if (!r) return "";
  return r.unit !== "use" ? `${cost.by} of their ${r.name}` : `${cost.by === 1 ? "1 use" : `${cost.by} uses`} of ${r.name}`;
};

/** The features here that a species gives, and no class. */
const OF_SPECIES: ReadonlySet<string> = new Set(["Giant Ancestry", "Large Form", "Breath Weapon", "Draconic Flight", "Gnomish Lineage", "Adrenaline Rush", "Stonecunning"]);
/** What a species switches on. Neither outlasts the shape it belongs to. */
export const SPECIES_STATES: readonly string[] = ["large-form", "draconic-flight"];

/**
 * classes/druid/druid-class-features/level-2-wild-shape: "Your game statistics are replaced by the Beast's stat block,
 * but you retain your creature type; Hit Points; Hit Point Dice; Intelligence, Wisdom, and Charisma scores; class
 * features; languages; and feats." The traits of a species are not among them.
 */
export const NOT_IN_FORM = "They are in a Beast's form, which keeps nothing of what their species gives.";

/** What has just happened, as whatever waits for it asks. Nobody who asks without the story's lines is held to it. */
const momentOf = (now: UseNow, id: string): Moment => ({
  just: now.just ?? { fight: false, mine: false, initiative: true, turnStart: true, rested: "short", downed: true, failed: true, tested: true, roll: true, deflected: true },
  ...(now.answering ? { answering: true } : {}),
  ...(now.just ? (now.blow ? { blow: now.blow } : {}) : { blow: { by: null } }),
  hits: (now.fight?.done?.hits ?? []).map((h) => ({ bare: h.name === UNARMED, cunning: h.extras.some((x) => CUNNING_TICKS.includes(x)) })),
  times: now.fight?.done ? timesUsed(now.fight.done, id) : 0,
  cantrip: (now.casts ?? []).some((c) => c.level === 0),
});
/** What a use of this id waits for, for reading the lines back. */
export const waitsFor = (id: string): When | undefined => ACTIONS.find((a) => a.id === id)?.when;

/** What is left, by the names one of several classes knows it by. */
function nowIn(s: ClassState, now: UseNow): UseNow {
  return s.renames ? { ...now, left: { ...now.left, ...Object.fromEntries(Object.entries(s.renames).map(([id, as]) => [id, now.left[as] ?? 0])) } } : now;
}

/** The same, with nothing of what they carry. */
const emptyHanded = ({ carries: _carries, ...rest }: UseNow): UseNow => rest;

/** Everything a character can use now, with why not where they cannot. */
export function actionsOf(s: ClassState, now: UseNow): ActionView[] {
  // What they carry belongs to none of their classes, so it is asked about once.
  if (s.parts) return s.parts.flatMap((p, i) => actionsOf(p, i === s.parts!.length - 1 ? now : emptyHanded(now)));
  const mine = nowIn(s, now);
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const resources = resourcesOf(s);
  // A subclass of the world's own names what it takes as the whole character counts it, and the class's own uses as the class does.
  const views = (actions: readonly ActionDef[], now: UseNow): ActionView[] => actions.map((a) => {
    const short = a.cost && (now.left[a.cost.id] ?? 0) < a.cost.by;
    const r = a.cost ? resources.find((x) => x.id === a.cost?.id || s.renames?.[x.id] === a.cost?.id) : undefined;
    const why = OF_SPECIES.has(a.feature) && now.on.includes("wild-shape") ? NOT_IN_FORM : short && r ? `${r.unit !== "use" ? `Not enough ${r.name}` : `No use of ${r.name}`} left. ${BACK_WORDS[r.back]}` : (notNow(a.when, momentOf(now, a.id)) || (a.blocked?.(s, now, L) ?? ""));
    const asks = a.asks?.(s, now, L) ?? [];
    // On a fight's map: nobody who is out of its reach is asked about.
    const reach = now.reaches ? a.reach?.(s, L, now) : undefined;
    const near = reach && now.reaches ? inReach(asks, now.people, { personId: now.personId, who: "them" }, reach, now.reaches.far) : undefined;
    return { id: a.id, name: a.name, feature: a.feature, says: a.says(s, L), takes: a.takes, costs: costWords(resources, a.cost, s.renames) || (a.price ?? ""), asks: near?.asks ?? asks, why: why || (near?.why ?? ""), ...(near && near.beyond.length > 0 ? { beyond: near.beyond } : {}) };
  });
  return [...views(ACTIONS.filter((a) => a.has(s, L)), mine), ...views([...ownActions(s, now), ...carriedActions(s, now)], now)];
}

/** Uses one. Nothing is changed here: what comes back is for the server to give to the story. */
export function useAction(s: ClassState, now: UseNow, id: string, input: UseInput, roll: (sides: number) => number, /** It happens by itself, because something else began. */ auto = false): UseOutcome | { problem: string } {
  if (s.parts) {
    const part = id.startsWith(CARRIED_ID) ? s.parts.at(-1) : s.parts.find((p) => ACTIONS.some((a) => a.id === id && a.has(p, Math.min(20, p.level))) || ownActions(p, now, auto).some((a) => a.id === id));
    return part ? useAction(part, now, id, input, roll, auto) : { problem: "That is not something their classes and levels give them." };
  }
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const booked = ACTIONS.find((x) => x.id === id && x.has(s, L));
  const a = booked ?? ownActions(s, now, auto).find((x) => x.id === id) ?? carriedActions(s, now).find((x) => x.id === id);
  if (!a) return { problem: id.startsWith(CARRIED_ID) ? "They do not carry that, or nobody needs it now." : "That is not something their class and level give them." };
  const view = actionsOf(s, now).find((x) => x.id === id);
  if (view?.why) return { problem: view.why };
  // What happens by itself has nobody to send nearer first.
  const reach = auto ? undefined : a.reach?.(s, L, now);
  if (reach && now.reaches) for (const other of namedIn(input)) {
    const far = now.reaches.far(other, reach);
    if (far) return { problem: far };
  }
  const ran = a.run({ s, now: booked ? nowIn(s, now) : now, input, roll, L });
  if ("problem" in ran) return ran;
  return {
    action: a.id,
    name: a.name,
    says: a.says(s, L),
    takes: a.takes,
    ...ran,
    spent: (ran.spent ?? (a.cost ? [a.cost] : [])).map((x) => (s.renames?.[x.id] ? { ...x, id: s.renames[x.id]! } : x)),
    effects: ran.effects ?? [],
    saves: ran.saves ?? [],
    notes: ran.notes ?? [],
  };
}

/** What a Short Rest lets somebody get back once between Long Rests. The app does it for them as the rest ends (docs/rulebook.md R178). */
const RECOVERIES = ["arcane-recovery", "natural-recovery", "sorcerous-restoration"];

/** Everything of the kind somebody can do now that their Short Rest is over: `pick` says which slots come back, of those that may. */
export function recoveries(s: ClassState, now: UseNow, pick: (ask: Extract<Ask, { kind: "slots" }>) => number[]): { id: string; name: string; spent: { id: string; by: number }[]; slots?: { level: number; by: number }[]; says: string }[] {
  if (s.parts) return s.parts.flatMap((p) => recoveries(p, now, pick));
  const rested: UseNow = { ...now, just: { fight: false, mine: false, initiative: false, turnStart: false, rested: "short", downed: false, failed: false, tested: false, roll: false, deflected: false } };
  return RECOVERIES.flatMap((id) => {
    const view = actionsOf(s, rested).find((a) => a.id === id);
    if (!view || view.why) return [];
    const ask = view.asks.find((a) => a.kind === "slots");
    const slots = ask?.kind === "slots" ? pick(ask) : [];
    if (ask && slots.length === 0) return [];
    const ran = useAction(s, rested, id, { slots }, () => 0);
    return "problem" in ran ? [] : [{ id, name: view.feature, spent: ran.spent.map((x) => ({ ...x })), ...(ran.slots ? { slots: ran.slots.map((x) => ({ level: x.level, by: x.by })) } : {}), says: ran.notes.join(" ") }];
  });
}

/** Whether something is used at 0 Hit Points, where everything else needs them on their feet. */
export const usableDown = (id: string): boolean => ACTIONS.some((a) => a.id === id && a.down === true);

/** Whether something is used by someone kept from acting: it takes no action of any kind. */
export const usableStill = (id: string): boolean => ACTIONS.some((a) => a.id === id && a.still === true);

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
  /** `note`: what the screen says beside it, as how a Rage stands this turn. */
  on: { id: string; name: string; note?: string }[];
  actions: ActionView[];
  /** What of a subclass of the world's own was used since this turn began, by tick: what is once a turn is offered once. */
  used?: string[];
}

/** What the screen sends to use something. */
export interface UseRequest extends UseInput {
  personId: number;
  action: string;
}

/** The numbers of a saving throw a feature asked for, as the narrator and the player read them. */
export function useSaveLine(s: UseSave, abilityName: string): string {
  const what = s.skill ? `Check for ${s.target}, ${abilityName} (${SKILLS.find((x) => x.id === s.skill)?.name})` : `Saving throw for ${s.target}, ${abilityName}`;
  if (s.dice.length === 0) return `${what}: ${s.success ? "succeeded" : "failed"} without a roll.`;
  const used = s.mode === "advantage" ? Math.max(...s.dice) : s.mode === "disadvantage" ? Math.min(...s.dice) : (s.dice[0] ?? 0);
  const two = s.dice.length === 2 ? ` (the ${s.mode === "advantage" ? "higher" : "lower"} of ${s.dice[0]} and ${s.dice[1]})` : "";
  const bonus = s.bonus === 0 ? "" : s.bonus > 0 ? `, plus ${s.bonus}` : `, minus ${Math.abs(s.bonus)}`;
  return `${what}: d20 rolled ${used}${two}${bonus}, total ${saveTotal(s)} against ${s.dc}. ${s.success ? "Succeeded" : "Failed"}.`;
}

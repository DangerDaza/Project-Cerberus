// What each choice of a new character is, in a sentence or two of the app's
// own words, for the pages that make one (src/web/rulebook/CreateCharacter.tsx).
//
// The rule book says what a species or a class can do and seldom what it is
// like to be one, and some of its options are only a name. These words are
// read before anything is chosen; the book's own text is a press away. A test
// holds that nothing the book offers is left without them, and that what they
// say about the book is what the book says.

import type { Ability } from "./rulebook.ts";
import type { SkillId } from "./rulebook-play.ts";

/** The book's species, by id. */
export const SPECIES_PITCH: Readonly<Record<string, string>> = {
  "species:dragonborn": "People with dragon blood and scales to match. They breathe fire, frost, acid, lightning or poison at whoever stands in front of them, and shrug off half of that same harm. From level 5 they can fly for a while.",
  "species:dwarf": "Sturdy folk of stone and forge. They have more Hit Points than others, resist poison, see far in the dark, and can feel what moves through stone.",
  "species:elf": "Long-lived and touched by magic. They see in the dark, are hard to charm, rest in a four-hour trance in place of sleep, and know a little magic that depends on where their people come from.",
  "species:gnome": "Small, clever and stubborn. Magic that attacks the mind slides off them more easily, they see in the dark, and each knows a few small tricks of magic.",
  "species:goliath": "Towering people descended from giants. They are fast, strong and hard to hold, and each carries one gift of the giant they come from. From level 5 they can grow Large for a while.",
  "species:halfling": "Small, brave and lucky. A 1 on their d20 is rolled again, they are hard to frighten, and they slip past and hide behind bigger folk.",
  "species:human": "Good at anything. They choose one more skill and one more feat than others do, and start each day with Heroic Inspiration, which lets them roll a die again.",
  "species:orc": "Tireless and tough. They rush forward when it counts and are harder to hurt for it, see far in the dark, and once a day stay standing at 1 Hit Point when a blow should have dropped them.",
  "species:tiefling": "People with a trace of the lower planes in their blood. They see in the dark, resist one kind of harm, and know magic that grows with their level, by the legacy they choose.",
};

export interface ClassPitch {
  pitch: string;
  /** How much there is to keep in mind, as the book's Class Overview table has it. */
  complexity: "Low" | "Average" | "High";
}

/** The book's classes, by id. */
export const CLASS_PITCH: Readonly<Record<string, ClassPitch>> = {
  "class:barbarian": { complexity: "Average", pitch: "A fierce fighter who flies into a Rage: harder to hurt and hitting harder while it lasts. Stands in front and takes the blows. No spells." },
  "class:bard": { complexity: "High", pitch: "A performer whose music and words are magic. Lifts allies with Bardic Inspiration, casts spells that charm and heal, and is good at nearly every skill." },
  "class:cleric": { complexity: "Average", pitch: "A champion of a god. Heals and protects better than anyone, turns the undead away, and can choose to be a front-line fighter in heavy armour or more of a caster." },
  "class:druid": { complexity: "High", pitch: "A keeper of nature's magic. Casts spells of storm, plant and healing, and from level 2 turns into animals." },
  "class:fighter": { complexity: "Low", pitch: "A master of weapons and armour. Simple to play and strong in every fight: catches their breath in the middle of one, and from level 2 can act twice in a turn. No spells." },
  "class:monk": { complexity: "High", pitch: "Fights with bare hands, speed and discipline, and wears no armour. Strikes more often than most and, from level 2, spends Focus Points to strike again, dodge or dash." },
  "class:paladin": { complexity: "Average", pitch: "A knight held up by an oath. Wears heavy armour, heals with a touch, and pours magic into a weapon's hit for a burst of radiant damage." },
  "class:ranger": { complexity: "Average", pitch: "A hunter and scout of the wilds. Fights with a bow or two blades, marks a quarry to hurt it more, and has some nature magic." },
  "class:rogue": { complexity: "Low", pitch: "Quick, quiet and precise. Hits hard once a turn with Sneak Attack, slips away from danger, and has more skills than anyone, locks and traps among them. No spells." },
  "class:sorcerer": { complexity: "High", pitch: "Magic is in their blood. Knows fewer spells than a Wizard and bends them as they are cast: farther, faster, or at two creatures at once." },
  "class:warlock": { complexity: "High", pitch: "Made a pact with something powerful for their magic. Has few spell slots, but all of them come back after a Short Rest, casts Eldritch Blast all day long, and picks Eldritch Invocations that make each Warlock different." },
  "class:wizard": { complexity: "Average", pitch: "A scholar of magic with a spellbook. Has the widest choice of spells there is and can change what they have ready every day, but is easily hurt." },
};

/** The book's backgrounds, by id. */
export const BACKGROUND_PITCH: Readonly<Record<string, string>> = {
  "background:acolyte": "They served in a temple, and learned its rites and a little of its magic. Suits a Cleric, a Druid or anyone who casts with Intelligence, Wisdom or Charisma.",
  "background:criminal": "They lived outside the law, by quick hands and quiet feet, and are hard to catch off guard. Suits a Rogue or anyone who relies on Dexterity.",
  "background:sage": "They spent years among books and scrolls, and picked up some of a Wizard's magic there. Suits a Wizard and most other casters.",
  "background:soldier": "They trained for war and fought in one, and know how to make a hit count. Suits a Fighter, a Barbarian, a Paladin or anyone who fights with weapons.",
};

/** What each ability is for. */
export const ABILITY_PITCH: Readonly<Record<Ability, string>> = {
  str: "Muscle. Hits and damage with most melee weapons, climbing, jumping, lifting and forcing things open.",
  dex: "Speed and balance. Armor Class, going first in a fight, bows and light blades, sneaking, and jumping clear of explosions.",
  con: "Toughness. Hit Points at every level, and keeping a spell going when they are hurt. Good for everyone.",
  int: "Learning and reasoning. What they know and can work out. Wizards cast with it.",
  wis: "Awareness and good sense. Noticing things, reading people, and withstanding much of the magic that attacks the mind. Clerics, Druids and Rangers cast with it.",
  cha: "Presence. Persuading, lying and frightening people. Bards, Paladins, Sorcerers and Warlocks cast with it.",
};

/** When each skill is rolled. */
export const SKILL_PITCH: Readonly<Record<SkillId, string>> = {
  acrobatics: "Keeping their feet on ice, a rope or a pitching deck, and tumbling out of trouble.",
  "animal-handling": "Calming a frightened horse, training a dog, or sensing what a beast means to do.",
  arcana: "Knowing about spells, magic items, strange symbols and other planes.",
  athletics: "Climbing, swimming, long jumps, and breaking things by force.",
  deception: "Lying convincingly, bluffing, and passing for someone else.",
  history: "Knowing about old wars, rulers, nations and the ruins they left.",
  insight: "Telling whether someone is lying, and what they are really after.",
  intimidation: "Frightening someone into giving way.",
  investigation: "Searching for clues, researching, and working out how a thing was done.",
  medicine: "Telling what an illness or a wound is, steadying the dying, and saying what killed someone.",
  nature: "Knowing about plants, animals, weather and the land.",
  perception: "Spotting, hearing or smelling what is easy to miss, such as an ambush. It comes up more than any other skill.",
  performance: "Playing, singing, acting or telling a story well enough to hold a crowd.",
  persuasion: "Winning someone over honestly: bargaining, asking a favour, making peace.",
  religion: "Knowing about gods, rites, holy symbols and cults.",
  "sleight-of-hand": "Picking pockets, hiding a small thing in the hand, and tricks of the fingers.",
  stealth: "Moving without a sound and staying out of sight.",
  survival: "Following tracks, finding food and shelter, and not getting lost in the wild.",
};

/** What a skill or a tool of their own means in a roll. */
export const PROFICIENT_WORDS = "Being proficient adds their Proficiency Bonus to the roll whenever it comes up.";
export const EXPERTISE_WORDS = "Expertise adds their Proficiency Bonus twice in place of once.";

const DAMAGE: Readonly<Record<string, string>> = {
  acid: "Acid: spit, slime and corrosive clouds. Black and copper dragons breathe it.",
  cold: "Cold: ice and killing frost. White and silver dragons breathe it.",
  fire: "Fire: flames, from a torch to a Fireball. Red, gold and brass dragons breathe it.",
  lightning: "Lightning: storms and sparks. Blue and bronze dragons breathe it.",
  poison: "Poison: venom and toxic gas. Common on beasts and assassins, though many undead and fiends cannot be hurt by it.",
};

/**
 * What an option means where the tables of the rules have only its name: a question's id, then the option's. The
 * questions are a class's (rulebook-picks.ts) and a species' or a feat's (rulebook-born.ts).
 */
const OPTION_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  size: {
    medium: "The size of most people. A horse or another Large animal can carry them.",
    small: "About half a grown person's height. A Medium animal, such as a mastiff, can carry them. They move as fast and use the same weapons as someone Medium.",
  },
  ability: {
    int: "Best for a Wizard, or anyone whose Intelligence is the highest of the three.",
    wis: "Best for a Cleric, a Druid or a Ranger, or anyone whose Wisdom is the highest of the three.",
    cha: "Best for a Bard, a Paladin, a Sorcerer or a Warlock, or anyone whose Charisma is the highest of the three.",
  },
  list: {
    cleric: "Healing, protection, light and radiant harm.",
    druid: "Plants, animals, weather and healing.",
    wizard: "The widest choice: illusions, wards, force and fire.",
  },
  affinity: DAMAGE,
  "pact-damage": {
    necrotic: "Withering, deathly harm. Some undead resist it.",
    psychic: "Harm to the mind. Few creatures resist it.",
    radiant: "Searing holy light. Few creatures resist it.",
  },
};

/** The words for an option that has none of its own: by its question, or because it is a skill. Empty when there are none. */
export function optionWords(question: string, option: string): string {
  return OPTION_WORDS[question]?.[option] ?? SKILL_PITCH[option as SkillId] ?? "";
}

/** The one subclass the book prints for each class, by the class's id. */
export const SUBCLASS_PITCH: Readonly<Record<string, string>> = {
  "class:barbarian": "The most violent of Barbarians: their Rage makes the first hit of a turn far worse, and later nothing can charm or frighten them out of it.",
  "class:bard": "The learned Bard: more skills than other Bards, and words sharp enough to spoil an enemy's roll. Later they borrow spells from other classes.",
  "class:cleric": "The healer. Every healing spell they cast gives back more, and they can share healing out among everyone who is badly hurt.",
  "class:druid": "The Druid who stays a caster. The kind of land they choose gives them more spells, and they get some of their magic back in a Short Rest.",
  "class:fighter": "The plain and dependable one: critical hits come more often, and there is little to keep track of.",
  "class:monk": "The master of the bare hand. Their flurry of blows also knocks people down, pushes them away or leaves them open.",
  "class:paladin": "The knight in shining armour. They make a weapon holy so that it hits more often, and guard those near them against being charmed.",
  "class:ranger": "The slayer of monsters. They learn what a marked quarry is weak to, and choose how to fight one big enemy or many small ones.",
  "class:rogue": "The burglar. They use things and pick pockets faster than anyone, climb as easily as they walk, and later use magic items meant for others.",
  "class:sorcerer": "Dragon blood. They are tougher and harder to hit without armour, and later one kind of damage is theirs above the others, and then wings.",
  "class:warlock": "A bargain with a power of the lower planes. Those they drop leave them with extra Hit Points, their spells burn, and luck turns their way.",
  "class:wizard": "The Wizard of fire and force. Their damaging spells hurt more, and can be shaped around the friends who stand in the way.",
};

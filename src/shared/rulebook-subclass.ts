// The subclasses a world makes for itself, beside the one the rule book prints for each class.
//
// A subclass is data and nothing else: numbers, names, words and references to things the app knows how to do. A file
// that is brought in is read here, piece by piece, into exactly the shape below. Whatever is not in that shape is
// refused with a sentence saying where, and nothing in a file is ever run.
//
// What the app can do with one is written once, in rulebook-subplay.ts (what is counted, used and added to a hit) and
// rulebook-lasting.ts (what lasts until a turn). The app ships no subclass of this kind.

import { ABILITIES, CREATURE_SIZES, SKILLS, TOOLS, TOOL_GROUPS, type CreatureSize, type SkillId } from "./rulebook-play.ts";
import { FEATURES } from "./rulebook-features.ts";
import { DAMAGE_TYPES, type DamageType } from "./rulebook-full.ts";
import { CLASS_KEYS, type ClassKey } from "./rulebook-classkeys.ts";
import { GIVEN_CONDITIONS, GIVEN_IDS, UNTILS, type GivenCondition, type GivenId, type Until } from "./rulebook-lasting.ts";
import type { Mastery } from "./rulebook-mastery.ts";
import type { StrikeId } from "./rulebook-strikes.ts";
import type { Ability } from "./rulebook.ts";

/** What a file says it is, and the version of the shape. A later version is refused by name. */
export const SUBCLASS_FILE = "cerberus-subclass";
export const SUBCLASS_FORMAT = 1;
export const SUBCLASSES_MOST = 80;
/** The most a file may weigh, in letters. */
export const SUBCLASS_FILE_MOST = 200_000;

// ---- a number that a level or a score decides -------------------------------------------------------

/**
 * A number, or how it is worked out:
 * - steps: from this level on, this much. Nothing below the first.
 * - mod: an ability modifier, the best of them when there are several, and never less than `least`.
 * - level, proficiency: the class level or the Proficiency Bonus, times this, rounded down.
 * - sum: all of them together.
 */
export type Num = number | { steps: [level: number, value: number][] } | { mod: Ability[]; least?: number } | { level: number } | { proficiency: number } | { sum: Num[] };

export interface NumState {
  level: number;
  proficiency: number;
  scores: Record<Ability, number>;
}

export function numOf(n: Num | undefined, s: NumState): number {
  if (n === undefined) return 0;
  if (typeof n === "number") return n;
  if ("steps" in n) return n.steps.filter(([from]) => from <= s.level).at(-1)?.[1] ?? 0;
  if ("mod" in n) return Math.max(n.least ?? -20, ...n.mod.map((a) => Math.floor((s.scores[a] - 10) / 2)));
  if ("level" in n) return Math.floor(s.level * n.level);
  if ("proficiency" in n) return Math.floor(s.proficiency * n.proficiency);
  return n.sum.reduce<number>((t, x) => t + numOf(x, s), 0);
}

// ---- the shape ------------------------------------------------------------------------------------

export interface Dice {
  count: Num;
  sides: Num;
  plus?: Num;
  /** What they come to counts this many times over. */
  times?: number;
}

/** What something costs of what is counted: one of the subclass's own by its id, or one the class counts already ("focus"). */
export interface Price {
  id: string;
  by: Num;
  /** They say how many of it to spend, from `by` up to this many, and that many times the dice are thrown. */
  most?: Num;
  /** What is spent when there is none of the first left. "slot" is a spell slot, and `by` its lowest level. */
  or?: { id: string; by: Num };
  /** This is spent besides, and has to be there. */
  and?: { id: string; by: Num };
  /** Each one spent is worth what is added to the dice, and throws none: a pool of points. */
  points?: boolean;
  /** Nobody says how many: as many as the blow it answers did damage, or all there are. */
  fit?: boolean;
}

/** What is counted that comes back with a use. */
export interface SubBack {
  id: string;
  by: Num;
  /** That many for each one of the price that was spent. */
  each?: boolean;
  /** That many for each level of the spell slot that paid for it. */
  slot?: boolean;
  /** Whatever was left of it is gone first. */
  anew?: boolean;
}

export interface SubSave {
  ability: Ability;
  /** The DC is 8, the Proficiency Bonus and the best of these modifiers. */
  dc: Ability[];
  /** What follows a failure and a success, after the name: "is knocked off their feet". */
  fail: string;
  pass: string;
  /** A success takes half of the damage and not none of it. */
  half?: boolean;
}

/** Something that lasts for a while, given by a line. */
export interface SubGives {
  what: GivenId;
  to: "self" | "target";
  until: Until;
  /** How much, for Armor Class and Speed. "roll" is what the dice of the same line came to. */
  amount?: Num | "roll";
  /** The dice of the same line go with the damage of the attack it waits for, and are thrown then: for "feinted" and "more". */
  dice?: boolean;
  /** Whoever failed the saving throw makes it again as each turn of theirs ends, and a success ends it. */
  repeats?: boolean;
  /** Damage to whoever has it ends it, and so does whoever did it going down or being kept from acting. */
  hurt?: boolean;
  bound?: boolean;
  /** Only one at a time: given to someone else, the last one ends. */
  alone?: boolean;
  /** An attack roll, damage or a spell of whoever has it ends it. */
  shows?: boolean;
  /** An action, a Bonus Action or a Reaction of whoever has it ends it. */
  stirs?: boolean;
  /** It lasts only while whoever did it holds this spell. */
  holds?: string;
  /** For "jinxed": the ability whose saving throws it is about. "pick": the player says which. */
  ability?: Ability | "pick";
  /** Given whatever the saving throw came to. Otherwise only a failure gives it. */
  always?: boolean;
}

export interface SubCount {
  id: string;
  name: string;
  max: Num;
  unit: "use" | "point" | "die";
  /** "state": all of it is back when `with` begins, and with a Long Rest. */
  /** "turn": it is there again when a turn of theirs begins. */
  back: "short" | "long" | "one-short" | "state" | "turn";
  with?: string;
  /** All of it is back when they roll Initiative, too. */
  fight?: boolean;
  /** From this level a Short Rest brings it all back as well. */
  short?: number;
  /** There is none of it until something fills it, and a Long Rest empties it: a ward. */
  empty?: boolean;
}

/** What of their attack rolls has Advantage without anything being used. */
export interface SubAim extends Needs {
  /** Only in the first round of a fight, against whoever has not had a turn in it. */
  opening?: boolean;
  /** Only against whoever they have hold of. */
  holds?: boolean;
}

/** An attack of the subclass's own, worked out for their level and put with the attacks of their sheet. */
export interface SubStrike {
  name: string;
  reach: "melee" | "ranged" | "either";
  span: string;
  /** The ability it is made with, the best when there are several. Their Proficiency Bonus is always added. */
  mod: Ability[];
  dice: Dice;
  kind: DamageType;
  /** Nothing of the ability goes on the damage. */
  bare?: boolean;
  /** Only while this is on. */
  on?: string;
  /** It is made with a Bonus Action, and not with the Attack action. */
  bonus?: boolean;
  /** Only right after this other attack, in the same turn. */
  second?: string;
  /** Only with no armour on and no Shield. */
  unclad?: boolean;
  /** The mastery property it has, for whoever makes it. */
  mastery?: Mastery;
  says?: string;
}

/** A spell cast this turn that something follows. */
export interface SubAfter {
  schools?: string[];
  spells?: string[];
  /** Only one that took a spell slot. */
  slot?: boolean;
  /** Only one that is cast with an action. */
  action?: boolean;
}

/** Another way they have to cast one spell. */
export interface SubWay extends Needs {
  spell: string;
  /** What it takes in place of its casting time. "usual" leaves that as it is. */
  takes: "reaction" | "bonus" | "free" | "usual";
  /** No spell slot is spent. */
  free?: boolean;
  /** Only at once after a spell of theirs. */
  after?: SubAfter;
  /** Only when something has just hurt them. */
  hurt?: boolean;
}

/** Hit Points of a kind that a spell of one school fills: made by the first one cast with a spell slot, and mended by the next. */
export interface SubWard {
  /** What it is counted as, one that is `empty` to begin with. */
  count: string;
  /** What is on once it was made, until a Long Rest. */
  state: string;
  school: string;
  /** What each level of the slot mends. */
  each: number;
}

/** Something that is so for as long as something else is on, and is never pressed. */
export interface SubWhile extends Needs {
  resist?: DamageType[];
  speed?: Num;
  ac?: Num;
  /** Their Armor Class is at least this. */
  acLeast?: Num;
  /** What it does to the attacks of others in a fight, against whoever stands beside them. */
  beside?: Beside;
  /** Others have Disadvantage on saving throws against their spells and what the subclass lets them do: against all of it, only their spells, or only what deals one of these. */
  burdens?: DamageType[] | "all" | "spells";
  /** No attack roll has Advantage against them. */
  plain?: boolean;
}
/** allies: their friends have Advantage against an enemy beside them. guards: an enemy beside them has Disadvantage against anybody else. */
export type Beside = "allies" | "guards";

/** What is always so of some of their checks or saving throws, or while something is on. */
export interface SubLean extends Needs {
  kind: "check" | "save" | "initiative" | "attack";
  /** Only with these. Left out: with any. */
  abilities?: Ability[];
  skills?: SkillId[];
  /** Only a saving throw against one of these conditions, against a spell, or to keep a spell they concentrate on. */
  against?: string[];
  spells?: boolean;
  holds?: boolean;
  /** Only while a fight is on. */
  fights?: boolean;
  /** What it does: Advantage, something added, a lowest number the die counts as. */
  better?: boolean;
  plus?: Num;
  floor?: number;
}

export interface SubState {
  id: string;
  name: string;
  /** "roll": their next attack roll, ability check or saving throw uses it up. */
  ends: ("fight" | "scene" | "short" | "long" | "roll")[];
  /** It lasts no longer than this does, one of the class's own: "rage". */
  with?: string;
  /** It ends when they are Incapacitated. */
  bound?: boolean;
  /** Only one of these is on at a time: the next one ends the last. */
  group?: string;
  /** What it gives while it lasts. */
  resist?: DamageType[];
  vulnerable?: DamageType[];
  speed?: Num;
  ac?: Num;
  beside?: Beside;
}

export interface SubOption {
  id: string;
  name: string;
  does: string;
}

export const SWAPS = ["level", "grows", "long", "short"] as const;
/** A choice the subclass asks for: maneuvers, a totem, a kind of armour. */
export interface SubPick {
  id: string;
  says: string;
  count: Num;
  options: SubOption[];
  /** When what was chosen may change: one with a new level, one when a level adds to the count, or anew after a rest. Left out, it is chosen once. */
  swaps?: (typeof SWAPS)[number];
}

/** When something is there to be used at all. `pick`: "maneuver:parry", only for whoever chose it. `on`: only while that lasts. */
interface Needs {
  pick?: string;
  on?: string;
  /** Not while any of these last. */
  not?: string[];
  /** Only in their own turn, while a fight is on. */
  mine?: boolean;
  /** Only with no armour on and no Shield. A sheet that does not say what is worn is taken to have none. */
  unclad?: boolean;
  /** Only with a Shield, by what the sheet says is worn. */
  shielded?: boolean;
  /** Only in the turn that began what it waits for: what comes with a Rage as it begins. */
  fresh?: boolean;
  /** From this level, when it comes later than the feature it belongs to. */
  from?: number;
  /** Only below this level, when a later one brings something better in its place. */
  below?: number;
}

/** Who is somewhere else after it, and so beside nobody: whoever does it, whoever it is done to, or that one, drawn to stand beside whoever does it. */
export type Away = "self" | "target" | "drawn";

/** "strike" is one of the Unarmed Strikes that something gave them this turn. */
export type Takes = "action" | "magic" | "bonus" | "reaction" | "attack" | "strike" | "free";

/** Something used by pressing it under Features. */
export interface SubUse extends Needs {
  id: string;
  name: string;
  takes: Takes;
  /** What it does, for the player. The app puts what it costs of a turn before it. */
  says: string;
  /** What happens, for the story. {who} and {target} are names. */
  line: string;
  cost?: Price;
  /** Once in a turn. */
  once?: boolean;
  /** In a fight only right after they took the Attack action or did something with an action, and once for it. */
  acted?: boolean;
  /** In a fight only in a turn in which a melee attack of theirs was a Critical Hit or brought someone to 0 Hit Points. */
  fells?: boolean;
  /** Of those of one group that are once a turn, only one is used in a turn. */
  group?: string;
  /** The dice it throws are kept until a Long Rest, for something else to draw on. */
  keeps?: boolean;
  /** Its roll is one of the dice another use kept, the one the player says. "all": the others are gone with it. */
  draws?: { from: string; all?: boolean };
  /** They say which row of the table it is, and no die decides. */
  chooses?: boolean;
  /** A spell slot they spent comes back: of a lower level than that of the spell it follows, and no higher than this. */
  slotBack?: number;
  /** It happens by itself when this begins, and is never pressed. */
  auto?: string;
  /** A saving throw of theirs is made again with this much more, offered the moment it fails, and the new roll stands. */
  again?: Num;
  /** Only after something else they used this turn, once for each time: one of the subclass's own uses, or one of the class's ("flurry-of-blows"). */
  follows?: string;
  /** Only right after a spell of theirs, in the same turn. */
  after?: SubAfter;
  /** Only when somebody they have done this to is down, and then it goes on to whoever it is used on, for as long as was left of it. */
  passes?: GivenId;
  /** Only against a blow that has just hurt whoever it is used on: "melee" by hand, "any" however it came. */
  answers?: "melee" | "any";
  who?: "self" | "other" | "any" | "many";
  /** Of several: so many at most, and whoever does it can be one of them. */
  upTo?: number;
  /** How many feet away whoever it is used on may be (docs/rulebook.md R221). Left out, it is read from what `says` says of it; 0 is no distance at all. */
  within?: number;
  roll?: Dice;
  /** What the roll does to whom it is used on. "raise" brings someone dead back to life with that many Hit Points. "less" takes it off the blow that has just hurt them, and "stand" leaves someone it brought down with that many Hit Points. Of an attack roll that hit them, "miss" makes it a miss, "armor" holds it against that much more Armor Class, "again" has it rolled with Disadvantage, and "half" halves the damage of any blow. */
  does?: "heal" | "temp" | "harm" | "raise" | "less" | "stand" | "miss" | "armor" | "again" | "half" | /** Someone down has half of their most Hit Points again. */ "rouse";
  kinds?: DamageType[];
  /** One of these conditions ends, the one the player says. "all": every one of them. */
  lifts?: { what: GivenCondition[]; all?: boolean };
  /** What the dice came to says what happens: the first row that is no lower. A row can begin something of the subclass's own. */
  table?: { to: number; says: string; starts?: string; /** Not one that can be chosen. */ never?: boolean }[];
  /** An ability check of whoever it is used on, offered the moment it fails: the roll is added to it. "kept": what it costs is only spent when the check succeeds by it. */
  mends?: "spent" | "kept";
  /** With `mends`: it is for a roll of an enemy's that has just succeeded, and is taken off it. */
  spoils?: boolean;
  /** Which rolls that failed it is offered for, when it is not only an ability check. An attack roll fails when it misses. */
  rolls?: ("check" | "save" | "attack")[];
  /** Only for a check with their Proficiency Bonus in it. */
  skilled?: boolean;
  /** It throws a Bardic Inspiration die of theirs that somebody holds, and that die is gone. With `answers`, for the Reaction of whoever holds it, against a blow to them. Without, on top of a hit the holder has just landed. */
  inspired?: boolean;
  /** What becomes of whoever dealt the blow it answers. With a saving throw, a success keeps the blow as it was, or keeps the damage from them. */
  foe?: { save?: SubSave; /** They take as much damage as the blow still does, of this type. */ back?: DamageType; /** Only when the blow did one of these. */ kinds?: DamageType[] };
  save?: SubSave;
  gives?: SubGives[];
  /** Something of the subclass's own that begins or ends with it. */
  starts?: string;
  stops?: string;
  /** The damage it does passes Resistance by. */
  pierces?: boolean;
  /** Of a roll for several: it is divided among them, and not given to each. */
  share?: boolean;
  /** What it does to the turn besides what it costs. */
  turn?: { /** The next spell this turn that takes an action takes a Bonus Action. */ quick?: boolean; dash?: boolean; disengage?: boolean; action?: number; attacks?: number; /** Unarmed Strikes, or the attacks of the subclass that take a Bonus Action. */ strikes?: number; /** Feet of their movement it takes. */ feet?: number };
  /** An ally makes one attack at once with their Reaction, and what is rolled goes on its damage: how a commander's order is played. */
  orders?: boolean;
  /** Who is moved by it. With a saving throw, only on a failure. */
  away?: Away;
  /** The player is told what damage the target resists, is immune to and is vulnerable to. */
  tells?: boolean;
  /** What is counted that comes back with it. */
  back?: SubBack;
  /** One of the subclass's companions comes to them with all of its Hit Points, and any other companion of theirs is gone. The player says which when there are several. */
  brings?: string[];
  /** The companion that fell stands up again with all of its Hit Points. */
  wakes?: boolean;
  /** They tell their companion what to do: what it may be told, and how often it strikes when it is told to. */
  commands?: { acts: Order[]; strikes?: Num; /** It does it with its own Bonus Action, besides what it does with its action. */ bonus?: boolean };
  /** A 1 that its dice show is thrown again, once, and the new roll stands. */
  rethrows?: boolean;
  /** The die it throws is a Hit Point Die of whoever it is used on, of that one's size, and it is spent. */
  theirs?: boolean;
  /** It takes one use of a thing they carry, which is gone after so many: "Healer's Kit", 10. */
  kit?: { thing: string; uses: number };
  /** They make one of these things, the one the player says, with a tool they are proficient with and have with them. It falls apart when their next Long Rest ends. */
  makes?: { tool: string; things: string[] }[];
}

/** What a companion can be told to do in its owner's turn. */
export const ORDERS = ["strike", "dash", "disengage", "dodge", "help"] as const;
export type Order = (typeof ORDERS)[number];

/**
 * Somebody who comes with the subclass and fights beside its holder, in the holder's own turn. Everything is worked out
 * from the holder's level and scores each time it is asked for, so it grows as they do.
 */
export interface SubCompanion {
  id: string;
  name: string;
  /** What it looks like, for the story. */
  look: string;
  size: CreatureSize;
  /** Its own scores. The numbers below go by its holder's. */
  scores: Record<Ability, number>;
  hp: Num;
  ac: Num;
  speed: Num;
  /** The die of its Hit Point Dice, of which it has as many as its holder has levels. */
  die?: number;
  /** Its holder's Proficiency Bonus goes on every ability check and saving throw it makes. */
  trained?: boolean;
  /** It gives nobody an opening when it leaves their reach. */
  flyby?: boolean;
  strikes: SubStrike[];
}

/** Something that goes with an attack: a tick beside it. */
export interface SubHit extends Needs {
  id: string;
  name: string;
  says: string;
  cost?: Price;
  /** hit: with a hit. miss: added to an attack roll that missed. riposte: an attack at once against someone who just missed them, for their Reaction. answer: the same against whoever has just attacked anybody, hit or miss. */
  when: "hit" | "miss" | "riposte" | "answer";
  /** Only when one of the class's own goes with the same attack: "sneak-attack". */
  ticks?: StrikeId[];
  /** Only with these attacks. */
  names?: string[];
  /** Only against someone they have done this to. */
  marks?: GivenId;
  /** Only against someone this spell of theirs is kept on. */
  holds?: string;
  /** It goes by itself with an Opportunity Attack that hits, and with nothing else. */
  flees?: boolean;
  /** Only after something else they used, once for each time, and then it takes no Reaction. */
  follows?: string;
  /** A miss is a hit, whatever was rolled. */
  sure?: boolean;
  /** A failed saving throw doubles the damage of the attack. */
  double?: boolean;
  /** Attacks it gives them besides, this turn. */
  attacks?: number;
  reach?: "melee" | "ranged";
  /** Only with a weapon or an Unarmed Strike of this kind. */
  with?: "weapon" | "unarmed";
  /** Only with a weapon that has one of these properties: "Heavy", "Versatile". */
  props?: string[];
  /** It is ticked until the player takes the tick away. */
  start?: boolean;
  /** Once in a turn of theirs. */
  once?: boolean;
  /** Only in the first round of a fight. */
  opening?: boolean;
  roll?: Dice;
  /** The damage types it may be. Left out: the attack's own. */
  kinds?: DamageType[];
  save?: SubSave;
  /** Its saving throw and what it gives are for a Large or smaller target. */
  large?: boolean;
  gives?: SubGives[];
  /** What happens to whoever was hit, for the story: "{target} is driven ten feet back." */
  line?: string;
  /** Who is moved by it. With a saving throw, only on a failure. */
  away?: Away;
  /** The target is grappled too, unless it makes the saving throw a grapple asks for. */
  grabs?: boolean;
  /** What is rolled goes on someone else beside the target, when the same attack roll would have hit them. */
  second?: boolean;
  /** The attack's own damage is of the type picked instead. */
  as?: boolean;
  /** Only one of this group goes with an attack, and of those that are once a turn only one in a turn. */
  group?: string;
  /** Only with an attack whose own damage is of one of these types. */
  deals?: DamageType[];
  /** Only with a Critical Hit, and no die of it is doubled. */
  crit?: boolean;
  /** One more of the attack's own damage dice. */
  die?: boolean;
  /** One damage die of the attack that shows less than its average is thrown again, and the new roll stands. With none, it is not used up. */
  redo?: boolean;
  /** Only against someone no more than one size larger than they are. */
  near?: boolean;
  /** Only with a weapon that has none of these properties. */
  lacks?: string[];
}

/** Something added to a check or to Initiative. */
export interface SubCheck extends Needs {
  id: string;
  name: string;
  says: string;
  cost?: Price;
  /** The skills it may go with. */
  skills: SkillId[];
  initiative?: boolean;
  roll: Dice;
}

/** What is simply theirs, put on the sheet. */
export interface SubGift {
  /** Skills to choose, from these or from any. */
  skills?: { count: number; from?: SkillId[]; /** One they are proficient in already can be chosen, and they gain Expertise in it. */ deepen?: boolean };
  /** Tools to choose, by the ids the app knows them by. */
  tools?: { count: number; from?: string[] };
  hp?: Num;
  speed?: Num;
  initiative?: Num;
  saves?: Ability[];
  resist?: DamageType[];
  /** The lowest d20 that makes an attack a Critical Hit is one of the app's own ticks: these are their ids. */
  features?: string[];
  /** Attacks in one Attack action. */
  attacks?: Num;
  /** Armor Class with no armour on and no Shield: 10 and these modifiers. */
  unarmored?: Ability[];
  /** Spells always prepared, by the level that brings them. */
  spells?: [level: number, names: string[]][];
  /** Spells they can cast this often without a spell slot, until a Long Rest. */
  free?: { spell: string; times: Num }[];
  strikes?: SubStrike[];
  /** One attack of the Attack action can be a cantrip that takes an action. */
  cantrip?: boolean;
  /** So many of the attacks of the Attack action can be a spell of theirs that takes an action, of these levels. */
  warcast?: { attacks: number; most: number };
  /** Steady Aim leaves them their movement. */
  steady?: boolean;
  /** Other ways to cast a spell of theirs. */
  casts?: SubWay[];
  /** These spells can be cast for as many of something counted as their level, in place of a spell slot. */
  points?: { id: string; spells: string[] };
  /** The damage of their spells can be of this type instead. */
  turns?: DamageType;
  /** Once a turn, a spell of theirs that deals one of these deals this much more to one of its targets. */
  spellPlus?: { kinds: DamageType[]; plus: Num };
  /** They take half of the damage of spells. */
  spellproof?: boolean;
  ward?: SubWard;
  /** For a Druid's Wild Shape: the highest Challenge Rating of the forms they can know, by level, when it is above the class's own; and that the spells the subclass prepares can be cast in a form. */
  shapes?: { most?: Num; casts?: boolean };
  /** Armour and Shields they are trained with besides their class's. */
  armor?: ArmorTraining[];
  /** For a Wizard: spells of this school are written into their spellbook for free, two at level 3 and one with each new level of spell slots. */
  scribes?: (typeof SCHOOLS)[number];
  /** A 1 on these dice of theirs is thrown again, once, and the new roll stands: the healing of their spells, the damage of their Unarmed Strikes. */
  rethrows?: (typeof RETHROWS)[number][];
  /** As a rest of theirs ends, so many of those who rested with them gain Heroic Inspiration, when they have a tool of this kind they are proficient with. */
  heartens?: { count: Num; group: ToolGroup };
  /** What of it only the story can hold, in a sentence for the narrator that begins after the name: "is given a fair price by any merchant". */
  told?: string;
  /** Dragging somebody they have hold of costs no extra movement when that one is their own size or smaller. */
  drags?: boolean;
  /** Damage of these types that they deal ignores Resistance. */
  pierces?: DamageType[];
  /** A 20 on the d20 of an attack roll of theirs that hits: extra damage of the attack's type, as much as this score. */
  fury?: Ability;
  /** A d4 with each spell cast with a slot of level 1 to 4: when it shows the level, the slot is not spent. */
  recalls?: boolean;
  /** What does not trouble a ranged attack of theirs: an enemy within 5 feet, long range, cover short of total. */
  shots?: { for: (typeof SHOTS)[number]; close?: boolean; far?: boolean; cover?: boolean; /** For spells: so many feet more for one with an attack roll and a range of 10 feet or more. */ reach?: number };
  /** They ignore the Loading property of crossbows. */
  loads?: boolean;
  /** The extra attack with a second Light weapon adds the ability modifier when it is made with a crossbow. */
  adds?: boolean;
  /** In Heavy armor, Bludgeoning, Piercing and Slashing damage of an attack that hits them is this much less. */
  soaks?: Num;
  /** In Medium armor, 3 of the Dexterity modifier counts. */
  lighter?: boolean;
  /** Proficiency in every skill. */
  every?: boolean;
  /** Expertise in so many skills they are proficient in and lack it in: from these, or from any. */
  expert?: { count: number; from?: SkillId[] };
  /** Spells always prepared, cast with this score, each with how often a day it costs no slot. */
  taught?: { by: Ability; spells: [name: string, free: number][] };
  /** The same for spells they choose: of this level, of these schools or any, rituals alone or any. */
  learns?: { by: Ability; count: Num; level: number; schools?: string[]; ritual?: boolean; free?: number };
  /** Damage types they choose: to have Resistance to, or whose Resistance their spells pass by. */
  types?: { count: number; from: DamageType[]; does: "resist" | "spells"; /** They are chosen anew after a Long Rest. */ anew?: boolean };
  /** The mastery property of so many kinds of weapon they choose. */
  masters?: number;
  /** Proficiency with Martial weapons. */
  martial?: boolean;
  /** Death Saving Throws of theirs have Advantage. */
  dogged?: boolean;
  /** Whoever they damage has Disadvantage on the saving throw to keep Concentration. */
  breaks?: boolean;
  /** Opportunity Attacks against them have Disadvantage. */
  fleet?: boolean;
}
/** Attacks with weapons, attacks with crossbows, or the attack rolls of spells. */
export const SHOTS = ["weapons", "crossbows", "spells"] as const;
export const RETHROWS = ["healing", "unarmed"] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number]["id"];
export const ARMOR_TRAINING = ["light", "medium", "heavy", "shield"] as const;
export type ArmorTraining = (typeof ARMOR_TRAINING)[number];

export interface SubFeature {
  level: number;
  name: string;
  /** What it gives, in the maker's own words. */
  does: string;
  /** What of it the app does not do, so that nobody waits for it. */
  yours?: string;
  counts?: SubCount[];
  states?: SubState[];
  whiles?: SubWhile[];
  leans?: SubLean[];
  aims?: SubAim[];
  picks?: SubPick[];
  uses?: SubUse[];
  hits?: SubHit[];
  checks?: SubCheck[];
  gives?: SubGift;
  companions?: SubCompanion[];
}

export interface OwnSubclass {
  /** "battle-of-reeds": small letters, digits and dashes. The sheet names it by this. */
  id: string;
  name: string;
  cls: ClassKey;
  about: string;
  /** Spells of another class's list, cast by a class that has none: a third of a full caster's slots. */
  casting?: { list: ClassKey; ability: Ability; cantrips: Num; spells: Num; /** Cantrips that are theirs without choosing. */ with?: string[] };
  /** One of what is counted can be left unspent once a turn, for this die in its place. */
  spare?: { id: string; name: string; from: number; sides: number };
  features: SubFeature[];
}

/** What the subclass gives at a level, feature by feature. */
const giftsAt = (own: OwnSubclass | undefined, cls: ClassKey, level: number): SubGift[] => (own?.cls === cls && level >= 3 ? own.features.flatMap((f) => (f.gives && f.level <= level ? [f.gives] : [])) : []);

/** The highest Challenge Rating a Druid's own subclass allows their forms, or 0 for no word on it. */
export const ownForms = (own: OwnSubclass | undefined, level: number): number =>
  Math.max(0, ...giftsAt(own, "druid", level).map((g) => numOf(g.shapes?.most, { level, proficiency: 0, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } })));

/** The spells a Druid's own subclass lets them cast in a Beast's form: the ones it prepares. By name. */
export function ownFormSpells(own: OwnSubclass | undefined, level: number): string[] {
  const gives = giftsAt(own, "druid", level);
  return gives.some((g) => g.shapes?.casts) ? gives.flatMap((g) => (g.spells ?? []).filter(([from]) => from <= level).flatMap(([, names]) => names)) : [];
}

export interface SubclassFile {
  kind: typeof SUBCLASS_FILE;
  format: number;
  subclass: OwnSubclass;
}

// ---- reading one from outside ----------------------------------------------------------------------

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
export class Bad extends Error {}
export const bad = (where: string, what: string): never => {
  throw new Bad(`${where}: ${what}`);
};
export type Raw = Record<string, unknown>;
export const objectAt = (raw: unknown, where: string): Raw => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Raw) : bad(where, "this should be a group of named values."));
export const known = (r: Raw, where: string, keys: readonly string[]): Raw => {
  const extra = Object.keys(r).find((k) => !keys.includes(k));
  return extra === undefined ? r : bad(where, `"${extra.slice(0, 40)}" is not something the app knows.`);
};
/** Plain words: no line breaks and no letters that cannot be seen. */
export const words = (raw: unknown, where: string, most: number, empty = false): string => {
  if (typeof raw !== "string") return bad(where, "words are missing here.");
  const text = raw.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  if (text === "" && !empty) return bad(where, "words are missing here.");
  return text.length > most ? bad(where, `that is longer than ${most} letters.`) : text;
};
export const idAt = (raw: unknown, where: string): string => (typeof raw === "string" && ID.test(raw) ? raw : bad(where, "an id is small letters, digits and dashes."));
export const oneOf = <T extends string>(raw: unknown, list: readonly T[], where: string): T => list.find((x) => x === raw) ?? bad(where, `"${String(raw).slice(0, 40)}" should be one of ${list.join(", ")}.`);
export const whole = (raw: unknown, where: string, low: number, high: number): number =>
  typeof raw === "number" && Number.isInteger(raw) && raw >= low && raw <= high ? raw : bad(where, `a whole number from ${low} to ${high} is needed.`);
export const listAt = <T>(raw: unknown, where: string, most: number, read: (x: unknown, where: string) => T): T[] => {
  if (!Array.isArray(raw)) return bad(where, "this should be a list.");
  if (raw.length > most) return bad(where, `no more than ${most} go here.`);
  return raw.map((x, i) => read(x, `${where}, number ${i + 1}`));
};
export const several = <T extends string>(raw: unknown, list: readonly T[], where: string): T[] => {
  const out = [...new Set(listAt(raw, where, list.length, (x, w) => oneOf(x, list, w)))];
  return out.length > 0 ? out : bad(where, "at least one is needed.");
};
const LEVELS = [1, 20] as const;

function numAt(raw: unknown, where: string, deep = 0): Num {
  if (typeof raw === "number") return whole(raw, where, -200, 200);
  const r = objectAt(raw, where);
  const key = Object.keys(r)[0];
  if ("steps" in r) {
    known(r, where, ["steps"]);
    const steps = listAt(r.steps, where, 20, (x, w): [number, number] => (Array.isArray(x) && x.length === 2 ? [whole(x[0], w, ...LEVELS), whole(x[1], w, -20, 200)] : bad(w, "a level and a number are needed.")));
    return steps.length > 0 && steps.every(([l], i) => i === 0 || l > steps[i - 1]![0]) ? { steps } : bad(where, "the levels should go up.");
  }
  if ("mod" in r) {
    known(r, where, ["mod", "least"]);
    return { mod: several(r.mod, ABILITIES, where), ...(r.least === undefined ? {} : { least: whole(r.least, where, 0, 20) }) };
  }
  if (key === "level" || key === "proficiency") {
    known(r, where, [key]);
    const by = r[key];
    if (typeof by !== "number" || !Number.isFinite(by) || by <= 0 || by > 10) return bad(where, "a number above 0 and up to 10 is needed.");
    return key === "level" ? { level: by } : { proficiency: by };
  }
  if ("sum" in r && deep === 0) {
    known(r, where, ["sum"]);
    return { sum: listAt(r.sum, where, 5, (x, w) => numAt(x, w, 1)) };
  }
  return bad(where, "a number was not understood.");
}

/** Reads the parts of an object that may be left out: only what is there comes back. */
export function maybe<T extends object>(r: Raw, where: string, parts: { [K in keyof T]?: (raw: unknown, where: string) => T[K] }): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(parts) as (keyof T & string)[]) {
    if (r[key] === undefined) continue;
    out[key] = parts[key]!(r[key], `${where}, ${key}`);
  }
  return out;
}
const yes = (raw: unknown, where: string): boolean => (typeof raw === "boolean" ? raw : bad(where, "yes or no (true or false) is needed."));

const SIDES = [4, 6, 8, 10, 12, 20, 100];
const NUMBER_HOLDERS = (n: Num): number[] => (typeof n === "number" ? [n] : "steps" in n ? n.steps.map(([, v]) => v) : []);
const diceAt = (raw: unknown, where: string): Dice => {
  const r = known(objectAt(raw, where), where, ["count", "sides", "plus", "times"]);
  const sides = numAt(r.sides, `${where}, sides`);
  const faces = NUMBER_HOLDERS(sides);
  if (faces.length === 0 || faces.some((f) => !SIDES.includes(f))) return bad(where, "a die has 4, 6, 8, 10, 12, 20 or 100 sides.");
  const count = numAt(r.count, `${where}, count`);
  if (NUMBER_HOLDERS(count).some((c) => c < 0 || c > 20)) return bad(where, "no more than 20 dice are thrown at once.");
  return { count, sides, ...maybe<Dice>(r, where, { plus: numAt, times: (x, w) => whole(x, w, 2, 10) }) };
};
const otherAt = (raw: unknown, where: string): { id: string; by: Num } => {
  const o = known(objectAt(raw, where), where, ["id", "by"]);
  return { id: idAt(o.id, where), by: numAt(o.by ?? 1, where) };
};
const priceAt = (raw: unknown, where: string): Price => {
  const r = known(objectAt(raw, where), where, ["id", "by", "most", "or", "and", "points", "fit"]);
  return {
    id: idAt(r.id, where),
    by: numAt(r.by ?? 1, where),
    ...maybe<Price>(r, where, {
      most: numAt,
      points: yes,
      fit: yes,
      or: otherAt,
      and: otherAt,
    }),
  };
};
const saveAt = (raw: unknown, where: string): SubSave => {
  const r = known(objectAt(raw, where), where, ["ability", "dc", "fail", "pass", "half"]);
  return { ability: oneOf(r.ability, ABILITIES, where), dc: several(r.dc, ABILITIES, where), fail: words(r.fail, where, 200), pass: words(r.pass, where, 200), ...maybe<SubSave>(r, where, { half: yes }) };
};
const givesAt = (raw: unknown, where: string): SubGives => {
  const r = known(objectAt(raw, where), where, ["what", "to", "until", "amount", "dice", "always", "repeats", "hurt", "bound", "alone", "shows", "stirs", "holds", "ability"]);
  const what = oneOf(r.what, GIVEN_IDS, where);
  const amount = r.amount === undefined ? undefined : r.amount === "roll" ? ("roll" as const) : numAt(r.amount, where);
  if ((what === "ac" || what === "speed" || what === "foretold") !== (amount !== undefined)) return bad(where, "Armor Class, Speed and a die foretold say how much, and nothing else does.");
  if ((what === "jinxed") !== (r.ability !== undefined)) return bad(where, "saving throws made worse say of which ability, and nothing else does.");
  return { what, to: oneOf(r.to, ["self", "target"], where), until: oneOf(r.until, UNTILS, where), ...(amount === undefined ? {} : { amount }), ...maybe<SubGives>(r, where, { always: yes, dice: yes, repeats: yes, hurt: yes, bound: yes, alone: yes, shows: yes, stirs: yes, holds: (x, w) => words(x, w, 60), ability: (x, w) => oneOf<Ability | "pick">(x, [...ABILITIES, "pick"], w) }) };
};
const kindsAt = (raw: unknown, where: string): DamageType[] => several(raw, DAMAGE_TYPES, where);
const skillIds = SKILLS.map((s) => s.id);
const needs = {
  pick: (raw: unknown, where: string): string => (typeof raw === "string" && /^[a-z0-9-]+:[a-z0-9-]+$/.test(raw) ? raw : bad(where, 'a choice is named as "choice:answer".')),
  on: idAt,
  not: (raw: unknown, where: string): string[] => listAt(raw, where, 6, idAt),
  mine: yes,
  fresh: yes,
  from: (raw: unknown, where: string): number => whole(raw, where, 3, 20),
  below: (raw: unknown, where: string): number => whole(raw, where, 4, 20),
  unclad: yes,
  shielded: yes,
};
const NEEDS = ["pick", "on", "not", "mine", "fresh", "from", "below", "unclad", "shielded"];
const AWAY = ["self", "target", "drawn"] as const;
const awayAt = (raw: unknown, where: string): Away => oneOf(raw, AWAY, where);
const BESIDE = ["allies", "guards"] as const;
const besideAt = (raw: unknown, where: string): Beside => oneOf(raw, BESIDE, where);
const PROPERTIES = ["Heavy", "Versatile", "Light", "Finesse", "Thrown", "Two-Handed", "Reach", "Loading"] as const;
const SCHOOLS = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"] as const;
const TAKES = ["action", "magic", "bonus", "reaction", "attack", "strike", "free"] as const;
const ENDS = ["fight", "scene", "short", "long", "roll"] as const;
const afterAt = (raw: unknown, where: string): SubAfter => {
  const a = known(objectAt(raw, where), where, ["schools", "spells", "slot", "action"]);
  return maybe<SubAfter>(a, where, { schools: (y, v) => several(y, SCHOOLS, v), spells: (y, v) => listAt(y, v, 12, (z, u) => words(z, u, 60)), slot: yes, action: yes });
};

const countAt = (raw: unknown, where: string): SubCount => {
  const r = known(objectAt(raw, where), where, ["id", "name", "max", "unit", "back", "with", "short", "empty", "fight"]);
  if ((r.back === "state") !== (r.with !== undefined)) return bad(where, "what comes back when something begins says what that is, and nothing else does.");
  return { id: idAt(r.id, where), name: words(r.name, where, 60), max: numAt(r.max, where), unit: oneOf(r.unit, ["use", "point", "die"], where), back: oneOf(r.back, ["short", "long", "one-short", "state", "turn"], where), ...maybe<SubCount>(r, where, { with: idAt, short: (x, w) => whole(x, w, 3, 20), empty: yes, fight: yes }) };
};
const stateAt = (raw: unknown, where: string): SubState => {
  const r = known(objectAt(raw, where), where, ["id", "name", "ends", "with", "bound", "group", "resist", "vulnerable", "speed", "ac", "beside"]);
  return { id: idAt(r.id, where), name: words(r.name, where, 60), ends: r.with !== undefined && Array.isArray(r.ends) && r.ends.length === 0 ? [] : several(r.ends, ENDS, where), ...maybe<SubState>(r, where, { with: idAt, bound: yes, group: idAt, resist: kindsAt, vulnerable: kindsAt, speed: numAt, ac: numAt, beside: besideAt }) };
};
const whileAt = (raw: unknown, where: string): SubWhile => maybe<SubWhile>(known(objectAt(raw, where), where, [...NEEDS, "resist", "speed", "ac", "acLeast", "beside", "burdens", "plain"]), where, { ...needs, resist: kindsAt, speed: numAt, ac: numAt, acLeast: numAt, beside: besideAt, plain: yes, burdens: (x, w) => (x === "all" || x === "spells" ? x : kindsAt(x, w)) });
const leanAt = (raw: unknown, where: string): SubLean => {
  const r = known(objectAt(raw, where), where, [...NEEDS, "kind", "abilities", "skills", "against", "spells", "holds", "fights", "better", "plus", "floor"]);
  const out: SubLean = {
    kind: oneOf(r.kind, ["check", "save", "initiative", "attack"], where),
    ...maybe<SubLean>(r, where, {
      ...needs,
      abilities: (x, w) => several(x, ABILITIES, w),
      skills: (x, w) => several(x, skillIds, w),
      against: (x, w) => several(x, GIVEN_CONDITIONS, w),
      spells: yes,
      holds: yes,
      fights: yes,
      better: yes,
      plus: numAt,
      floor: (x, w) => whole(x, w, 2, 20),
    }),
  };
  if (!out.better && out.plus === undefined && out.floor === undefined) return bad(where, "it says which rolls, and not what happens to them.");
  if (out.kind === "initiative" && (out.abilities || out.skills || out.floor !== undefined || out.plus !== undefined)) return bad(where, "Initiative can only have Advantage here. What is added to it goes under what the feature gives.");
  if (out.kind === "attack" && (out.abilities || out.skills || out.better || out.plus !== undefined)) return bad(where, "an attack roll can only have a lowest number here.");
  if (out.kind !== "save" && (out.against || out.spells || out.holds)) return bad(where, "only a saving throw is made against something.");
  if (out.kind === "save" && out.skills) return bad(where, "a saving throw uses no skill.");
  return out;
};
const pickAt = (raw: unknown, where: string): SubPick => {
  const r = known(objectAt(raw, where), where, ["id", "says", "count", "options", "swaps"]);
  const options = listAt(r.options, where, 40, (x, w): SubOption => {
    const o = known(objectAt(x, w), w, ["id", "name", "does"]);
    return { id: idAt(o.id, w), name: words(o.name, w, 60), does: words(o.does, w, 600) };
  });
  return options.length > 0 ? { id: idAt(r.id, where), says: words(r.says, where, 300), count: numAt(r.count, where), options, ...(r.swaps === undefined ? {} : { swaps: oneOf(r.swaps, SWAPS, where) }) } : bad(where, "a choice needs something to choose from.");
};
const useAt = (raw: unknown, where: string): SubUse => {
  const r = known(objectAt(raw, where), where, [...NEEDS, "id", "name", "takes", "says", "line", "once", "acted", "spoils", "group", "keeps", "draws", "chooses", "slotBack", "auto", "again", "cost", "follows", "passes", "after", "answers", "who", "roll", "does", "kinds", "lifts", "table", "mends", "foe", "save", "gives", "starts", "stops", "turn", "orders", "away", "tells", "back", "pierces", "share", "inspired", "rolls", "skilled", "brings", "wakes", "commands", "rethrows", "theirs", "kit", "makes", "upTo", "within", "fells"]);
  const out: SubUse = {
    id: idAt(r.id, where),
    name: words(r.name, where, 60),
    takes: oneOf(r.takes, TAKES, where),
    says: words(r.says, where, 700),
    line: words(r.line, where, 400),
    ...maybe<SubUse>(r, where, {
      ...needs,
      once: yes,
      acted: yes,
      fells: yes,
      spoils: yes,
      group: idAt,
      keeps: yes,
      draws: (x, w) => {
        const d = known(objectAt(x, w), w, ["from", "all"]);
        return { from: idAt(d.from, w), ...maybe<NonNullable<SubUse["draws"]>>(d, w, { all: yes }) };
      },
      chooses: yes,
      slotBack: (x, w) => whole(x, w, 1, 9),
      auto: idAt,
      again: numAt,
      cost: priceAt,
      follows: idAt,
      passes: (x, w) => oneOf(x, GIVEN_IDS, w),
      after: afterAt,
      answers: (x, w) => oneOf(x, ["melee", "any"], w),
      lifts: (x, w) => {
        const l = known(objectAt(x, w), w, ["what", "all"]);
        return { what: several(l.what, GIVEN_CONDITIONS, w), ...maybe<NonNullable<SubUse["lifts"]>>(l, w, { all: yes }) };
      },
      table: (x, w) =>
        listAt(x, w, 100, (y, v) => {
          const t = known(objectAt(y, v), v, ["to", "says", "starts", "never"]);
          return { to: whole(t.to, v, 1, 100), says: words(t.says, v, 400), ...(t.starts === undefined ? {} : { starts: idAt(t.starts, v) }), ...(t.never === undefined ? {} : { never: yes(t.never, v) }) };
        }),
      mends: (x, w) => oneOf(x, ["spent", "kept"], w),
      rolls: (x, w) => several(x, ["check", "save", "attack"] as const, w),
      foe: (x, w) => maybe(known(objectAt(x, w), w, ["save", "back", "kinds"]), w, { save: saveAt, kinds: kindsAt, back: (y, v) => oneOf(y, DAMAGE_TYPES, v) }),
      who: (x, w) => oneOf(x, ["self", "other", "any", "many"], w),
      roll: diceAt,
      does: (x, w) => oneOf(x, ["heal", "temp", "harm", "raise", "less", "stand", "miss", "armor", "again", "half", "rouse"], w),
      kinds: kindsAt,
      save: saveAt,
      gives: (x, w) => listAt(x, w, 6, givesAt),
      starts: idAt,
      stops: idAt,
      turn: (x, w) => {
        const t = known(objectAt(x, w), w, ["quick", "dash", "disengage", "action", "attacks", "strikes", "feet"]);
        return maybe<NonNullable<SubUse["turn"]>>(t, w, { quick: yes, dash: yes, disengage: yes, action: (y, v) => whole(y, v, 1, 1), attacks: (y, v) => whole(y, v, 1, 3), strikes: (y, v) => whole(y, v, 1, 4), feet: (y, v) => whole(y, v, 5, 60) });
      },
      orders: yes,
      pierces: yes,
      share: yes,
      upTo: (x, w) => whole(x, w, 1, 12),
      within: (x, w) => whole(x, w, 0, 5280),
      inspired: yes,
      skilled: yes,
      away: awayAt,
      tells: yes,
      back: (x, w) => {
        const b = known(objectAt(x, w), w, ["id", "by", "each", "slot", "anew"]);
        return { id: idAt(b.id, w), by: numAt(b.by ?? 1, w), ...maybe<SubBack>(b, w, { each: yes, slot: yes, anew: yes }) };
      },
      brings: (x, w) => listAt(x, w, 6, idAt),
      wakes: yes,
      rethrows: yes,
      theirs: yes,
      kit: (x, w) => {
        const k = known(objectAt(x, w), w, ["thing", "uses"]);
        return { thing: words(k.thing, w, 60), uses: whole(k.uses, w, 1, 100) };
      },
      makes: (x, w) =>
        listAt(x, w, TOOLS.length, (y, v) => {
          const m = known(objectAt(y, v), v, ["tool", "things"]);
          const things = listAt(m.things, v, 12, (z, u) => words(z, u, 60));
          return things.length > 0 ? { tool: oneOf<string>(m.tool, TOOLS.map((t) => t.id), v), things } : bad(v, "at least one is needed.");
        }),
      commands: (x, w) => {
        const c = known(objectAt(x, w), w, ["acts", "strikes", "bonus"]);
        return { acts: several(c.acts, ORDERS, w), ...(c.strikes === undefined ? {} : { strikes: numAt(c.strikes, w) }), ...(c.bonus === undefined ? {} : { bonus: yes(c.bonus, w) }) };
      },
    }),
  };
  if (out.brings || out.wakes || out.commands) {
    if ([out.brings, out.wakes, out.commands].filter(Boolean).length > 1) return bad(where, "calling a companion, waking it and telling it what to do are three things to use.");
    if (out.brings?.length === 0) return bad(where, "it calls a companion, and names none.");
    if ((out.who ?? "self") !== "self" || out.roll || out.save || out.does || out.table || out.draws || out.lifts || out.orders || out.auto || out.turn || out.again !== undefined || out.slotBack !== undefined || (out.kinds?.length ?? 0) > 0 || out.gives) return bad(where, "what is done with a companion does nothing else.");
  }
  if (out.rethrows && !out.roll) return bad(where, "it throws a 1 again, and throws no dice.");
  if (out.theirs && (out.roll?.count !== 1 || out.does !== "heal" || out.who === "many" || out.cost?.most !== undefined)) return bad(where, "one Hit Point Die of one person is thrown, to heal.");
  if (out.makes && (out.makes.length === 0 || (out.who ?? "self") !== "self" || out.roll || out.does || out.save || out.table || out.draws || out.lifts || out.brings || out.commands || out.auto || out.kit || out.slotBack !== undefined || (out.kinds?.length ?? 0) > 0 || out.gives)) return bad(where, "what makes a thing does nothing else.");
  const turns = out.does === "miss" || out.does === "again" || out.does === "half";
  const rouses = out.does === "rouse";
  if (out.does && !out.roll && !turns && !rouses) return bad(where, "it does something with a roll, and has none.");
  if (out.foe && (!out.answers || (out.who ?? "self") !== "self" || (!out.foe.save && !out.foe.back))) return bad(where, "what becomes of whoever dealt a blow goes with a blow against themselves.");
  if (rouses && (out.roll || out.save)) return bad(where, "half of their Hit Points come back, and nothing is rolled.");
  if (out.table && ((!out.roll && !out.draws && !out.chooses) || out.does || out.save || out.starts || out.table.some((t, i) => i > 0 && t.to <= out.table![i - 1]!.to))) return bad(where, "a table goes with a roll and nothing else, and its rows go up.");
  if (out.draws && (out.roll || out.does || out.save || out.chooses || (out.kinds?.length ?? 0) > 1 || out.orders)) return bad(where, "a die that was kept takes the place of a roll, and there is only one choice.");
  if (out.chooses && (!out.table || out.roll)) return bad(where, "a row is chosen from a table, and no die is thrown.");
  if (out.keeps && (!out.roll || out.does || out.save || out.table)) return bad(where, "dice that are kept are thrown and do nothing yet.");
  if (out.slotBack !== undefined && !out.after) return bad(where, "a spell slot comes back after a spell, and it says after none.");
  if (out.group && !out.once) return bad(where, "a group shares one time in a turn, and it is not once a turn.");
  if (out.back?.each && out.cost?.most === undefined) return bad(where, "it gives back for each one spent, and does not say how many may be.");
  if (out.back?.slot && out.cost?.id !== "slot") return bad(where, "it gives back by the level of a spell slot, and takes none.");
  if (out.cost?.fit && (!out.cost.points || out.does !== "less")) return bad(where, "as many as a blow did are only spent on taking that much off it.");
  if (out.gives?.some((g) => g.ability === "pick") && (out.draws || out.chooses || (out.kinds?.length ?? 0) > 1 || (out.lifts && !out.lifts.all) || out.orders || out.slotBack !== undefined)) return bad(where, "it asks for more than one choice.");
  if (out.lifts && !out.lifts.all && ((out.kinds?.length ?? 0) > 1 || out.orders)) return bad(where, "it asks for more than one choice.");
  if (out.does === "raise" && (out.who ?? "self") !== "other") return bad(where, "somebody else is brought back to life.");
  if (out.pierces && out.does !== "harm") return bad(where, "only damage passes Resistance by.");
  if (out.share && (out.who !== "many" || (out.does !== "heal" && out.does !== "temp"))) return bad(where, "only Hit Points for several are divided.");
  if (out.upTo !== undefined && (out.who !== "many" || out.share)) return bad(where, "only what is used on several says how many at most.");
  if (out.mends && (!out.roll || out.does || out.save || out.who === "many" || out.cost?.most !== undefined)) return bad(where, "it adds a roll to one that failed, and does nothing else.");
  if (out.skilled && (!out.mends || out.rolls)) return bad(where, "only a check that failed can have their Proficiency Bonus in it.");
  if (out.rolls && !out.mends) return bad(where, "it says which rolls it is added to, and is added to none.");
  if (out.mends && !(typeof out.roll?.count === "number" && out.roll.count >= 1 && out.roll.count <= 4)) return bad(where, "one to four dice are added to a roll that failed.");
  if (out.spoils && !out.mends) return bad(where, "it is taken off a roll that succeeded, and says of none.");
  if (out.acted && out.takes !== "free") return bad(where, "what comes with an action takes nothing more.");
  if (out.inspired && (out.who !== "other" || !out.roll || out.takes !== "free" || out.save || (out.answers ? out.does !== "armor" && out.does !== "less" : out.does !== "harm"))) return bad(where, "a Bardic Inspiration die somebody holds goes on their Armor Class, off a blow to them, or on the damage of a hit of theirs.");
  if (turns && out.roll) return bad(where, "it changes the blow itself, and rolls nothing.");
  if (out.does === "harm" && !out.kinds) return bad(where, "damage needs a type.");
  if (out.auto && ((out.who ?? "self") !== "self" || out.again !== undefined || (out.kinds?.length ?? 0) > 1 || out.cost?.most !== undefined)) return bad(where, "what happens by itself has nothing to ask, and is their own.");
  if (out.again !== undefined && ((out.who ?? "self") !== "self" || out.save || out.does)) return bad(where, "a saving throw made again is their own, and does nothing else.");
  if (out.cost?.points && (out.cost.most === undefined || out.roll?.plus === undefined || out.roll.count !== 0)) return bad(where, "a pool of points says how many may be spent, throws no dice, and says what one is worth.");
  if (out.cost?.most !== undefined && !out.roll && !out.back?.each) return bad(where, "spending more of it throws more dice, and it has none.");
  if ((out.does === "less" || out.does === "stand" || out.does === "armor" || turns) && !out.answers) return bad(where, "only a blow that has just landed can be made less.");
  if ((out.save || out.does === "harm" || out.orders || out.tells) && (out.who ?? "self") === "self") return bad(where, "it is used on somebody else, and does not say so.");
  return out;
};
/** The class's own ticks that something of a subclass may go with. */
const TICKS: readonly StrikeId[] = ["sneak-attack", "cunning-strike", "divine-strike", "primal-strike"];
const hitAt = (raw: unknown, where: string): SubHit => {
  const out = hitRead(raw, where);
  if (out.sure && (out.when !== "miss" || out.roll)) return bad(where, "it turns a miss into a hit, and rolls nothing.");
  if (out.double && !out.save) return bad(where, "a saving throw decides whether damage is doubled, and there is none.");
  if (out.flees && (out.when !== "hit" || out.cost)) return bad(where, "what goes with an Opportunity Attack by itself goes with a hit and costs nothing.");
  if (((out.when === "miss" && !out.sure) || out.second) && !out.roll) return bad(where, "it adds dice, and has none.");
  if ((out.crit || out.die || out.redo) && out.when !== "hit") return bad(where, "what goes by the damage of an attack goes with a hit.");
  if (out.die && out.roll) return bad(where, "it adds one of the attack's own dice or dice of its own, not both.");
  return out;
};
const hitRead = (raw: unknown, where: string): SubHit => {
  const r = known(objectAt(raw, where), where, [...NEEDS, "id", "name", "says", "cost", "when", "reach", "with", "props", "start", "once", "opening", "roll", "kinds", "save", "large", "gives", "line", "away", "second", "as", "group", "ticks", "names", "marks", "holds", "flees", "follows", "sure", "double", "attacks", "grabs", "deals", "crit", "die", "redo", "near", "lacks"]);
  return {
    id: idAt(r.id, where),
    name: words(r.name, where, 60),
    says: words(r.says, where, 700),
    when: oneOf(r.when, ["hit", "miss", "riposte", "answer"], where),
    ...maybe<SubHit>(r, where, {
      ...needs,
      cost: priceAt,
      reach: (x, w) => oneOf(x, ["melee", "ranged"], w),
      with: (x, w) => oneOf(x, ["weapon", "unarmed"], w),
      props: (x, w) => several(x, PROPERTIES, w),
      start: yes,
      once: yes,
      opening: yes,
      roll: diceAt,
      kinds: kindsAt,
      save: saveAt,
      large: yes,
      gives: (x, w) => listAt(x, w, 6, givesAt),
      line: (x, w) => words(x, w, 300),
      away: awayAt,
      second: yes,
      as: yes,
      ticks: (x, w) => several(x, TICKS, w),
      names: (x, w) => listAt(x, w, 6, (y, v) => words(y, v, 60)),
      marks: (x, w) => oneOf(x, GIVEN_IDS, w),
      holds: (x, w) => words(x, w, 60),
      flees: yes,
      follows: idAt,
      sure: yes,
      double: yes,
      grabs: yes,
      deals: kindsAt,
      crit: yes,
      die: yes,
      redo: yes,
      near: yes,
      lacks: (x, w) => several(x, PROPERTIES, w),
      attacks: (x, w) => whole(x, w, 1, 2),
      group: idAt,
    }),
  };
};
const checkAt = (raw: unknown, where: string): SubCheck => {
  const r = known(objectAt(raw, where), where, [...NEEDS, "id", "name", "says", "cost", "skills", "initiative", "roll"]);
  return {
    id: idAt(r.id, where),
    name: words(r.name, where, 60),
    says: words(r.says, where, 400),
    skills: listAt(r.skills, where, skillIds.length, (x, w) => oneOf(x, skillIds, w)),
    roll: diceAt(r.roll, where),
    ...maybe<SubCheck>(r, where, { ...needs, cost: priceAt, initiative: yes }),
  };
};
const MASTERIES: readonly Mastery[] = ["Cleave", "Graze", "Nick", "Push", "Sap", "Slow", "Topple", "Vex"];

const strikeAt = (raw: unknown, where: string): SubStrike => {
  const r = known(objectAt(raw, where), where, ["name", "reach", "span", "mod", "dice", "kind", "bare", "bonus", "second", "on", "mastery", "says", "unclad"]);
  return {
    name: words(r.name, where, 60),
    reach: oneOf(r.reach, ["melee", "ranged", "either"], where),
    span: words(r.span, where, 60),
    mod: several(r.mod, ABILITIES, where),
    dice: diceAt(r.dice, where),
    kind: oneOf(r.kind, DAMAGE_TYPES, where),
    ...maybe<SubStrike>(r, where, { bare: yes, on: idAt, bonus: yes, unclad: yes, second: (x, w) => words(x, w, 60), mastery: (x, w) => oneOf(x, MASTERIES, w), says: (x, w) => words(x, w, 600) }),
  };
};
const giftAt = (raw: unknown, where: string): SubGift => {
  const r = known(objectAt(raw, where), where, ["skills", "tools", "hp", "speed", "initiative", "saves", "resist", "features", "attacks", "unarmored", "spells", "free", "strikes", "cantrip", "warcast", "steady", "casts", "points", "turns", "spellPlus", "spellproof", "ward", "shapes", "armor", "scribes", "rethrows", "heartens", "told", "drags", "pierces", "fury", "recalls", "shots", "loads", "adds", "soaks", "lighter", "every", "expert", "taught", "learns", "types", "masters", "martial", "dogged", "breaks", "fleet"]);
  return maybe<SubGift>(r, where, {
    drags: yes,
    pierces: kindsAt,
    fury: (x, w) => oneOf(x, ABILITIES, w),
    recalls: yes,
    shots: (x, w) => {
      const h = known(objectAt(x, w), w, ["for", "close", "far", "cover", "reach"]);
      return { for: oneOf(h.for, SHOTS, w), ...maybe<Omit<NonNullable<SubGift["shots"]>, "for">>(h, w, { close: yes, far: yes, cover: yes, reach: (y, v) => whole(y, v, 5, 120) }) };
    },
    loads: yes,
    adds: yes,
    soaks: numAt,
    lighter: yes,
    every: yes,
    martial: yes,
    dogged: yes,
    breaks: yes,
    fleet: yes,
    masters: (x, w) => whole(x, w, 1, 3),
    expert: (x, w) => {
      const e = known(objectAt(x, w), w, ["count", "from"]);
      return { count: whole(e.count, w, 1, 3), ...(e.from === undefined ? {} : { from: several(e.from, skillIds, w) }) };
    },
    taught: (x, w) => {
      const e = known(objectAt(x, w), w, ["by", "spells"]);
      return { by: oneOf(e.by, ABILITIES, w), spells: listAt(e.spells, w, 6, (y, v): [string, number] => (Array.isArray(y) && y.length === 2 ? [words(y[0], v, 60), whole(y[1], v, 0, 6)] : bad(v, "a spell and how often a day it costs no slot are needed."))) };
    },
    learns: (x, w) => {
      const e = known(objectAt(x, w), w, ["by", "count", "level", "schools", "ritual", "free"]);
      return { by: oneOf(e.by, ABILITIES, w), count: numAt(e.count, w), level: whole(e.level, w, 0, 9), ...maybe<Omit<NonNullable<SubGift["learns"]>, "by" | "count" | "level">>(e, w, { schools: (y, v) => several<string>(y, SCHOOLS, v), ritual: yes, free: (y, v) => whole(y, v, 1, 6) }) };
    },
    types: (x, w) => {
      const e = known(objectAt(x, w), w, ["count", "from", "does", "anew"]);
      return { count: whole(e.count, w, 1, 3), from: kindsAt(e.from, w), does: oneOf(e.does, ["resist", "spells"], w), ...(e.anew === undefined ? {} : { anew: yes(e.anew, w) }) };
    },
    rethrows: (x, w) => several(x, RETHROWS, w),
    heartens: (x, w) => {
      const h = known(objectAt(x, w), w, ["count", "group"]);
      return { count: numAt(h.count, w), group: oneOf(h.group, TOOL_GROUPS.map((g) => g.id), w) };
    },
    told: (x, w) => words(x, w, 200),
    casts: (x, w) =>
      listAt(x, w, 6, (y, v) => {
        const c = known(objectAt(y, v), v, [...NEEDS, "spell", "takes", "free", "after", "hurt"]);
        const way: SubWay = { spell: words(c.spell, v, 60), takes: oneOf(c.takes, ["reaction", "bonus", "free", "usual"], v), ...maybe<SubWay>(c, v, { ...needs, free: yes, after: afterAt, hurt: yes }) };
        return way.takes === "reaction" && !way.hurt ? bad(v, "a Reaction answers something: what hurt them.") : way.takes === "usual" && !way.free ? bad(v, "it changes neither the casting time nor the spell slot.") : way;
      }),
    points: (x, w) => {
      const p = known(objectAt(x, w), w, ["id", "spells"]);
      return { id: idAt(p.id, w), spells: listAt(p.spells, w, 20, (y, v) => words(y, v, 60)) };
    },
    turns: (x, w) => oneOf(x, DAMAGE_TYPES, w),
    spellPlus: (x, w) => {
      const p = known(objectAt(x, w), w, ["kinds", "plus"]);
      return { kinds: kindsAt(p.kinds, w), plus: numAt(p.plus, w) };
    },
    spellproof: yes,
    ward: (x, w) => {
      const d = known(objectAt(x, w), w, ["count", "state", "school", "each"]);
      return { count: idAt(d.count, w), state: idAt(d.state, w), school: oneOf(d.school, SCHOOLS, w), each: whole(d.each, w, 1, 10) };
    },
    shapes: (x, w) => {
      const p = known(objectAt(x, w), w, ["most", "casts"]);
      const most = p.most === undefined ? undefined : numAt(p.most, w);
      // The forms are chosen on the sheet before their scores are settled, so only the level decides.
      if (most !== undefined && typeof most !== "number" && !("steps" in most)) return bad(w, "the highest Challenge Rating goes by level: a number, or steps.");
      return { ...(most === undefined ? {} : { most }), ...(p.casts === undefined ? {} : { casts: yes(p.casts, w) }) };
    },
    armor: (x, w) => several(x, ARMOR_TRAINING, w),
    scribes: (x, w) => oneOf(x, SCHOOLS, w),
    skills: (x, w) => {
      const s = known(objectAt(x, w), w, ["count", "from", "deepen"]);
      return { count: whole(s.count, w, 1, 6), ...(s.from === undefined ? {} : { from: several(s.from, skillIds, w) }), ...(s.deepen === undefined ? {} : { deepen: yes(s.deepen, w) }) };
    },
    tools: (x, w) => {
      const t = known(objectAt(x, w), w, ["count", "from"]);
      return { count: whole(t.count, w, 1, 6), ...(t.from === undefined ? {} : { from: several<string>(t.from, TOOLS.map((y) => y.id), w) }) };
    },
    hp: numAt,
    speed: numAt,
    initiative: numAt,
    saves: (x, w) => several(x, ABILITIES, w),
    resist: kindsAt,
    features: (x, w) => several<string>(x, FEATURES.map((y) => y.id), w),
    attacks: numAt,
    unarmored: (x, w) => several(x, ABILITIES, w),
    free: (x, w) =>
      listAt(x, w, 6, (y, v) => {
        const s = known(objectAt(y, v), v, ["spell", "times"]);
        return { spell: words(s.spell, v, 60), times: numAt(s.times, v) };
      }),
    strikes: (x, w) => listAt(x, w, 4, strikeAt),
    cantrip: yes,
    warcast: (x, w) => {
      const c = known(objectAt(x, w), w, ["attacks", "most"]);
      return { attacks: whole(c.attacks, w, 1, 4), most: whole(c.most, w, 1, 9) };
    },
    steady: yes,
    spells: (x, w) => listAt(x, w, 10, (y, v): [number, string[]] => (Array.isArray(y) && y.length === 2 ? [whole(y[0], v, 3, 20), listAt(y[1], v, 12, (z, u) => words(z, u, 60))] : bad(v, "a level and a list of spells are needed."))),
  });
};
const companionAt = (raw: unknown, where: string): SubCompanion => {
  const r = known(objectAt(raw, where), where, ["id", "name", "look", "size", "scores", "hp", "ac", "speed", "die", "trained", "flyby", "strikes"]);
  const scores = known(objectAt(r.scores, `${where}, scores`), `${where}, scores`, ABILITIES);
  const strikes = listAt(r.strikes, `${where}, strikes`, 4, strikeAt);
  if (strikes.length === 0) return bad(where, "a companion needs something to attack with.");
  if (strikes.some((x) => x.on || x.bonus || x.second || x.unclad || x.mastery)) return bad(where, "an attack of a companion waits for nothing and has no mastery.");
  if (doubled(strikes.map((x) => x.name))) return bad(where, "two of its attacks have the same name.");
  return {
    id: idAt(r.id, where),
    name: words(r.name, where, 60),
    look: words(r.look, where, 400),
    size: oneOf(r.size, CREATURE_SIZES, where),
    scores: Object.fromEntries(ABILITIES.map((a) => [a, whole(scores[a], `${where}, scores`, 1, 30)])) as Record<Ability, number>,
    hp: numAt(r.hp, `${where}, hp`),
    ac: numAt(r.ac, `${where}, ac`),
    speed: numAt(r.speed, `${where}, speed`),
    strikes,
    ...maybe<SubCompanion>(r, where, { die: (x, w) => (x === 6 || x === 8 || x === 10 || x === 12 ? x : bad(w, "a Hit Point Die has 6, 8, 10 or 12 sides.")), trained: yes, flyby: yes }),
  };
};
export const doubled = (ids: readonly string[]): string | undefined => ids.find((x, i) => ids.indexOf(x) !== i);
/** Reads a feature. `low`: the lowest level one can come at. */
export const featureFrom = (low: number) => (raw: unknown, _where: string): SubFeature => {
  const r = known(objectAt(raw, "A feature"), "A feature", ["level", "name", "does", "yours", "counts", "states", "whiles", "leans", "aims", "picks", "uses", "hits", "checks", "gives", "companions"]);
  const name = words(r.name, "A feature's name", 80);
  const where = `"${name}"`;
  return {
    level: whole(r.level, where, low, 20),
    name,
    does: words(r.does, where, 1500),
    ...maybe<SubFeature>(r, where, {
      yours: (x, w) => words(x, w, 600),
      counts: (x, w) => listAt(x, w, 6, countAt),
      states: (x, w) => listAt(x, w, 6, stateAt),
      whiles: (x, w) => listAt(x, w, 6, whileAt),
      leans: (x, w) => listAt(x, w, 6, leanAt),
      aims: (x, w) => listAt(x, w, 4, (y, v) => maybe<SubAim>(known(objectAt(y, v), v, [...NEEDS, "opening", "holds"]), v, { ...needs, opening: yes, holds: yes })),
      picks: (x, w) => listAt(x, w, 4, pickAt),
      uses: (x, w) => listAt(x, w, 24, useAt),
      hits: (x, w) => listAt(x, w, 24, hitAt),
      checks: (x, w) => listAt(x, w, 12, checkAt),
      gives: giftAt,
      companions: (x, w) => listAt(x, w, 6, companionAt),
    }),
  };
};
const featureAt = featureFrom(3);

/** What each class counts already, which a subclass may spend. */
export const CLASS_COUNTS: Readonly<Partial<Record<ClassKey, readonly string[]>>> = {
  barbarian: ["rage"],
  bard: ["bardic-inspiration"],
  cleric: ["channel-divinity"],
  druid: ["wild-shape"],
  fighter: ["second-wind", "action-surge"],
  monk: ["focus"],
  paladin: ["channel-divinity", "lay-on-hands"],
  sorcerer: ["sorcery-points", "innate-sorcery"],
};
/** What a class switches on, which something of a subclass may wait for. */
export const CLASS_STATES: Readonly<Partial<Record<ClassKey, readonly string[]>>> = { barbarian: ["rage"], druid: ["wild-shape"], sorcerer: ["innate-sorcery"] };

/** What a class can press, which something of a subclass may follow. */
export const CLASS_USES: Readonly<Partial<Record<ClassKey, readonly string[]>>> = {
  bard: ["bardic-inspiration", "cutting-words"],
  cleric: ["divine-spark-heal", "divine-spark-harm", "turn-undead"],
  druid: ["wild-shape"],
  fighter: ["second-wind", "action-surge"],
  monk: ["flurry-of-blows", "patient-defense", "step-of-the-wind", "deflect-attacks"],
  paladin: ["lay-on-hands"],
  rogue: ["cunning-action", "steady-aim", "uncanny-dodge", "cunning-strike-save", "cunning-strike-save-poison-failed", "cunning-strike-save-trip"],
  sorcerer: ["innate-sorcery"],
  warlock: ["magical-cunning"],
  wizard: ["arcane-recovery"],
};

/** What is so of them now with nobody switching it on, for what holds while something is on: the first round of a fight, and being Invisible. */
export const NOW_STATES = ["opening", "invisible"] as const;

/** Everything named in one place is there in another. */
export function joined(s: OwnSubclass): void {
  const all = <T>(get: (f: SubFeature) => T[] | undefined): T[] => s.features.flatMap((f) => get(f) ?? []);
  const uses = all((f) => f.uses);
  const hits = all((f) => f.hits);
  const checks = all((f) => f.checks);
  const counts = all((f) => f.counts).map((c) => c.id);
  const states = all((f) => f.states).map((x) => x.id);
  const picks = all((f) => f.picks);
  for (const [what, ids] of [["things to use", [...uses, ...hits, ...checks].map((x) => x.id)], ["things that are counted", counts], ["things that last", states], ["choices", picks.map((p) => p.id)]] as const) {
    const twice = doubled(ids);
    if (twice) bad(s.name, `two ${what} have the id "${twice}".`);
  }
  const mayPay = [...counts, ...(CLASS_COUNTS[s.cls] ?? [])];
  const lost = states.find((x) => (NOW_STATES as readonly string[]).includes(x));
  if (lost) bad(s.name, `"${lost}" is something the app sees by itself. Give it another id.`);
  const taken = counts.find((c) => Object.values(CLASS_COUNTS).flat().includes(c));
  if (taken) bad(s.name, `"${taken}" is counted by a class already. Give it another id.`);
  for (const x of all((f) => f.states)) if (x.with && (x.with === x.id || ![...states, ...(CLASS_STATES[s.cls] ?? [])].includes(x.with))) bad(`"${x.name}"`, `it lasts with "${x.with}", and nothing begins that.`);
  const mayWait = [...states, ...(CLASS_STATES[s.cls] ?? [])];
  const known_ = (id: string, where: string): void => {
    if (!mayWait.includes(id)) bad(where, `it waits for "${id}", and nothing begins that.`);
  };
  for (const c of all((f) => f.counts)) if (c.with) known_(c.with, `"${c.name}"`);
  const answers = picks.flatMap((p) => p.options.map((o) => `${p.id}:${o.id}`));
  for (const x of [...all((f) => f.leans), ...all((f) => f.aims)]) {
    if (x.pick && !answers.includes(x.pick)) bad(s.name, `something belongs to the choice "${x.pick}", and there is none.`);
    for (const id of [...(x.on ? [x.on] : []), ...(x.not ?? [])]) known_(id, s.name);
  }
  const strikes = all((f) => f.gives?.strikes);
  const companions = all((f) => f.companions);
  const twin = doubled(companions.map((c) => c.id));
  if (twin) bad(s.name, `two companions have the id "${twin}".`);
  /** The attacks something that goes with a hit may name: their own, and those of whoever fights beside them. */
  const named = [...strikes, ...companions.flatMap((c) => c.strikes)].map((x) => x.name);
  for (const x of uses) {
    for (const id of x.brings ?? []) if (!companions.some((c) => c.id === id)) bad(`"${x.name}"`, `it calls "${id}", and the subclass has no such companion.`);
    if ((x.wakes || x.commands) && companions.length === 0) bad(`"${x.name}"`, "it is about a companion, and the subclass has none.");
  }
  for (const x of uses) if (x.draws && !uses.some((y) => y.id === x.draws!.from && y.keeps)) bad(`"${x.name}"`, `it draws on "${x.draws.from}", and that keeps no dice.`);
  for (const x of all((f) => f.gives?.casts)) for (const id of [...(x.on ? [x.on] : []), ...(x.not ?? [])]) known_(id, `"${x.spell}"`);
  const scribes = s.features.filter((f) => f.gives?.scribes);
  if (scribes.length > 0 && (s.cls !== "wizard" || scribes.length > 1 || scribes[0]!.level !== 3)) bad(`"${scribes[0]!.name}"`, "free spells for a spellbook are a Wizard's, from one feature of level 3.");
  for (const f of s.features) {
    if (f.gives?.points && !mayPay.includes(f.gives.points.id)) bad(`"${f.name}"`, `nothing called "${f.gives.points.id}" is counted for this class.`);
    const ward = f.gives?.ward;
    if (ward && (!states.includes(ward.state) || !all((y) => y.counts).some((c) => c.id === ward.count && c.empty))) bad(`"${f.name}"`, "a ward names something counted that begins empty, and something that lasts.");
  }
  for (const x of strikes) if (x.second && (!x.bonus || x.second === x.name || !strikes.some((y) => y.name === x.second))) bad(`"${x.name}"`, "an attack that comes second takes a Bonus Action, and names another attack of the subclass.");
  for (const x of strikes) if (x.on) known_(x.on, `"${x.name}"`);
  for (const x of all((f) => f.whiles)) {
    if (!x.on) bad(s.name, "what holds while something is on says what that is.");
    if (x.pick && !answers.includes(x.pick)) bad(s.name, `something belongs to the choice "${x.pick}", and there is none.`);
    for (const id of [x.on!, ...(x.not ?? [])]) if (!(NOW_STATES as readonly string[]).includes(id)) known_(id, s.name);
  }
  for (const x of [...uses, ...hits]) if (x.follows && ![...uses, ...(uses.includes(x as SubUse) ? hits : [])].some((y) => y.id === x.follows) && !(CLASS_USES[s.cls] ?? []).includes(x.follows)) bad(`"${x.name}"`, `it follows "${x.follows}", and nothing of this class is called that.`);
  for (const x of [...uses, ...hits, ...checks]) {
    const where = `"${x.name}"`;
    if ("names" in x) for (const n of x.names ?? []) if (!named.includes(n)) bad(where, `it goes with "${n}", and the subclass has no such attack.`);
    if (x.fresh && !x.on) bad(where, "it goes with the beginning of something, and does not say of what.");
    for (const id of [...(x.not ?? []), ...("auto" in x && x.auto ? [x.auto] : [])]) known_(id, where);
    if (x.cost?.and && !mayPay.includes(x.cost.and.id)) bad(where, `nothing called "${x.cost.and.id}" is counted for this class.`);
    if (x.cost?.and && !uses.includes(x as SubUse)) bad(where, "two things are only spent on something that is pressed.");
    if ("table" in x) for (const t of x.table ?? []) if (t.starts && !states.includes(t.starts)) bad(where, `it begins "${t.starts}", and that is not described.`);
    if (x.cost?.or && x.cost.or.id !== "slot" && !mayPay.includes(x.cost.or.id)) bad(where, `nothing called "${x.cost.or.id}" is counted for this class.`);
    if (x.cost?.or?.id === "slot" && !uses.includes(x as SubUse)) bad(where, "a spell slot is only spent on something that is pressed.");
    if (x.cost?.most !== undefined && !uses.includes(x as SubUse)) bad(where, "how many are spent is only asked for something that is pressed.");
    const back = "back" in x ? x.back : undefined;
    if (x.cost?.id === "slot" && (!uses.includes(x as SubUse) || x.cost.most !== undefined || x.cost.or)) bad(where, "one spell slot is only spent on something that is pressed.");
    for (const price of [x.cost, back]) if (price && !(price === x.cost && price.id === "slot") && !mayPay.includes(price.id)) bad(where, `nothing called "${price.id}" is counted for this class.`);
    if (x.on && !mayWait.includes(x.on)) bad(where, `it waits for "${x.on}", and nothing begins that.`);
    if (x.pick && !answers.includes(x.pick)) bad(where, `it belongs to the choice "${x.pick}", and there is none.`);
    if ("gives" in x && x.gives?.some((g) => g.repeats) && !x.save) bad(where, "a saving throw is made again each turn, and there is none.");
    if ("starts" in x && x.starts && !states.includes(x.starts)) bad(where, `it begins "${x.starts}", and that is not described.`);
    if ("stops" in x && x.stops && !states.includes(x.stops)) bad(where, `it ends "${x.stops}", and that is not described.`);
  }
  if (s.spare && !counts.includes(s.spare.id)) bad(s.name, `"${s.spare.id}" is not counted.`);
}

/** Which subclass of the world's own someone took, and what they chose of what it lets them choose. */
export interface Path {
  id: string;
  picks: Record<string, string[]>;
}

export function readPath(raw: unknown): Path | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Raw;
  if (typeof r.id !== "string" || !ID.test(r.id)) return undefined;
  const picks: Record<string, string[]> = {};
  const from = r.picks && typeof r.picks === "object" && !Array.isArray(r.picks) ? Object.entries(r.picks as Raw).slice(0, 30) : [];
  for (const [id, list] of from) if (ID.test(id) && Array.isArray(list)) picks[id] = [...new Set(list.filter((x): x is string => typeof x === "string" && x.length <= 80))].slice(0, 40);
  return { id: r.id, picks };
}

/** Reads one subclass. Says in plain words what is wrong with it, and where. */
export function readSubclass(raw: unknown): { subclass?: OwnSubclass; error?: string } {
  try {
    const r = known(objectAt(raw, "The subclass"), "The subclass", ["id", "name", "cls", "about", "casting", "spare", "features"]);
    const name = words(r.name, "The subclass's name", 80);
    const subclass: OwnSubclass = {
      id: idAt(r.id, name),
      name,
      cls: oneOf(r.cls, CLASS_KEYS, name),
      about: words(r.about ?? "", name, 600, true),
      ...maybe<OwnSubclass>(r, name, {
        casting: (x, w) => {
          const c = known(objectAt(x, w), w, ["list", "ability", "cantrips", "spells", "with"]);
          return { list: oneOf(c.list, CLASS_KEYS, w), ability: oneOf(c.ability, ABILITIES, w), cantrips: numAt(c.cantrips, w), spells: numAt(c.spells, w), ...(c.with === undefined ? {} : { with: listAt(c.with, w, 4, (y, v) => words(y, v, 60)) }) };
        },
        spare: (x, w) => {
          const c = known(objectAt(x, w), w, ["id", "name", "from", "sides"]);
          return { id: idAt(c.id, w), name: words(c.name, w, 60), from: whole(c.from, w, 3, 20), sides: SIDES.includes(c.sides as number) ? (c.sides as number) : bad(w, "a die has 4, 6, 8, 10, 12, 20 or 100 sides.") };
        },
      }),
      features: listAt(r.features, name, 40, featureAt).sort((a, b) => a.level - b.level),
    };
    if (subclass.features.length === 0) bad(name, "it has no features.");
    joined(subclass);
    return { subclass };
  } catch (e) {
    if (e instanceof Bad) return { error: e.message };
    throw e;
  }
}

/** Reads the text of a file. */
export function readSubclassFile(text: string): { subclass?: OwnSubclass; error?: string } {
  if (text.length > SUBCLASS_FILE_MOST) return { error: "That file is too large to be a subclass." };
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { error: "That file could not be read. A subclass file is made by Cerberus, with \"Save as a file\"." };
  }
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Raw) : {};
  if (r.kind !== SUBCLASS_FILE) return { error: "That file is not a Cerberus subclass." };
  if (typeof r.format !== "number" || r.format < 1) return { error: "That file does not say which form it has." };
  if (r.format > SUBCLASS_FORMAT) return { error: "That file was made by a newer Cerberus. Update this one, then bring it in again." };
  return readSubclass(r.subclass);
}

export const subclassFile = (subclass: OwnSubclass): string => `${JSON.stringify({ kind: SUBCLASS_FILE, format: SUBCLASS_FORMAT, subclass } satisfies SubclassFile, null, 2)}\n`;
export const subclassFileName = (subclass: Pick<OwnSubclass, "id">): string => `${subclass.id}.cerberus-subclass.json`;

/** Reads a world's whole list. */
export function readOwnSubclasses(raw: unknown): { subclasses: OwnSubclass[]; error?: string } {
  if (!Array.isArray(raw)) return { subclasses: [], error: "The subclasses should come as a list." };
  if (raw.length > SUBCLASSES_MOST) return { subclasses: [], error: `A world holds up to ${SUBCLASSES_MOST} subclasses of its own.` };
  const subclasses: OwnSubclass[] = [];
  for (const x of raw) {
    const read = readSubclass(x);
    if (!read.subclass) return { subclasses: [], error: read.error ?? "A subclass was not understood." };
    if (subclasses.some((s) => s.id === read.subclass!.id)) return { subclasses: [], error: `Two subclasses have the id "${read.subclass.id}".` };
    subclasses.push(read.subclass);
  }
  return { subclasses };
}

// What a line of a fight leaves on somebody until a turn comes round: a condition, more Armor Class, an opening for the
// next attack. Nothing of it is kept anywhere else. It is read back from the lines, so Undo takes it back with them.
//
// What a spell leaves for ten minutes or longer (`minutes`) is kept past the fight and outside one: a rest, the story's
// clock, or for an hour or less the end of its scene ends it.
//
// What ends it is read from the lines as well: the turn it lasts until, a minute of rounds, damage to whoever has it,
// the spell it hangs on being let go, whoever did it going down, and a line that lifts it (a saving throw made again
// that succeeds, a Paladin's hands).

import { ownDoes } from "./rulebook-own-now.ts";
import { DAMAGE_TYPES } from "./rulebook-full.ts";
import { armorNamed, eatenTo } from "./rulebook-armor.ts";
import { BOND_PLUS, ETHEREAL, bondOf, bondShared, outside, owesFor, shieldBurns, takenIn, unboundOf, wardSpent, whereGone } from "./rulebook-wards.ts";
import { AQUATIC, LOOKS } from "./rulebook-alter.ts";
import { RIDES } from "./rulebook-mind.ts";
import { isSung } from "./rulebook-song.ts";
import { bondOn, bondStands } from "./rulebook-bonds.ts";
import { breakAsks, breakRule } from "./rulebook-breakfree.ts";
import { areaOf, hurtsDice, inArea, intoArea } from "./rulebook-area.ts";
import { spillOf } from "./rulebook-spills.ts";
import { isObscured } from "./rulebook-sight.ts";
import { commandWords, onlyRuns } from "./rulebook-command.ts";
import { turnTakers } from "./rulebook-fight.ts";
import { headCount } from "./rulebook-heads.ts";
import { curseDoes, sickUntil, type Curse } from "./rulebook-curses.ts";
import type { AreaAt, Square } from "./rulebook-map.ts";
import { UNTIL_DISPELLED, glowsWords, sameLight } from "./rulebook-lamps.ts";

/** The rule book's conditions, by the key the app knows each by, and what is no condition but lasts all the same. */
export const GIVEN_CONDITIONS = ["blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"] as const;
export const GIVEN_IDS = [
  ...GIVEN_CONDITIONS,
  /** Armor Class and Speed, by an amount. */
  "ac",
  "speed",
  /** Their attack rolls against anyone but whoever did it have Disadvantage. */
  "goaded",
  /** The next attack roll against them by anyone but whoever did it has Advantage. */
  "open",
  /** The next attack roll against them by whoever did it has Advantage. */
  "feinted",
  /** Their next melee attack that hits deals more. */
  "more",
  /** Their next attack roll has Disadvantage, or Advantage. */
  "hindered",
  "helped",
  /** They can take no Reaction. */
  "no-reaction",
  /**
   * They can take no action and no Bonus Action; their move and their Reaction are theirs still (Stinking Cloud:
   * "While Poisoned in this way, the creature can't take an action or a Bonus Action."). It rides on the Poisoned
   * that came with it, and goes when that goes (src/shared/rulebook-turn.ts).
   */
  "no-action",
  /** All their attack rolls have Advantage, and all their saving throws. */
  "bold",
  "steeled",
  /** All attack rolls against them by whoever did it have Advantage. */
  "sworn",
  /** All attack rolls against them have Advantage. */
  "exposed",
  /** Their next saving throw against a spell of whoever did it has Disadvantage. */
  "cursed",
  /** The next attack roll against them by anyone has Advantage. */
  "marked",
  /** They can make no Opportunity Attack. */
  "addled",
  /** They add a d4 to their attack rolls and saving throws, or take one off. */
  "blessed",
  "baned",
  /** Attack rolls against them have Advantage, or Disadvantage. */
  "lit",
  "blurred",
  // Light and sight (docs/rulebook.md R245). Neither is a condition.
  /** They shed light: a torch in their hand, or a spell. `word` says how they have the torch and `lies` where they set it down (rulebook-lamps.ts). */
  "glows",
  /** They have Darkvision of `amount` feet. */
  "darksight",
  /** Their attack rolls against whoever did it have Disadvantage. */
  "awed",
  /** Their saving throws of one ability have Disadvantage. */
  "jinxed",
  /** The die of their next attack roll, check or saving throw is known already: `amount`. */
  "foretold",
  /** Their next attack roll, check or saving throw has neither Advantage nor Disadvantage. */
  "evened",
  /** Their attacks with weapons deal 1d4 Radiant damage more on a hit (Divine Favor). */
  "favored",
  /** Their Club or Quarterstaff strikes with their spellcasting ability, for a bigger die (Shillelagh). */
  "cudgel",
  /** Their next saving throw has Disadvantage, whatever it is against (a Barbarian's Staggering Blow). */
  "staggered",
  /** The next attack roll against them by anyone but whoever did it gains `amount` (a Barbarian's Sundering Blow). */
  "sundered",
  /**
   * On their turns they can do only one of three things: move, take an action, or take a Bonus Action (a Paladin's
   * Abjure Foes). It rides on the Frightened that came with it, and goes when that goes (src/shared/rulebook-turn.ts).
   */
  "one-thing",
  /** On their turns they can take no Bonus Action, and move or take an action, not both (an Ice Devil's Ice Spear; docs/rulebook.md R263). */
  "numbed",
  /**
   * What Slow does besides their Speed, their Armor Class and their Reactions: 2 off their Dexterity saving throws,
   * an action or a Bonus Action on their turns and not both, one attack in an Attack action, and a spell with a
   * Somatic component that fails one time in four (src/shared/rulebook-turn.ts, src/server/rulebook/cast.ts).
   */
  "slowed",
  /** An action or a Bonus Action on their turns, and not both: a Copper Dragon's Slowing Breath, a Chain Devil's Unnerving Gaze (src/shared/rulebook-turn.ts). */
  "either",
  /** They have stood up to something a creature does by only looking, and it does nothing to them for a day: `source` says what, `by` whose (docs/rulebook.md R225). */
  "unmoved",
  /**
   * What Haste does besides their Armor Class: Advantage on Dexterity saving throws. Their doubled Speed and the
   * action it gives are the turn's (src/shared/rulebook-turn.ts), and go when this goes.
   */
  "hasted",
  /**
   * Their base Armor Class is at least this much plus their Dexterity modifier while they wear no armor (Mage Armor:
   * "the target's base AC becomes 13 plus its Dexterity modifier"). What adds to Armor Class adds to it.
   */
  "ac-base",
  /** Their Armor Class is at least this much, whatever else it comes to (Barkskin: "an Armor Class of 17 if its AC is lower than that"). */
  "ac-least",
  /**
   * Whoever aims an attack roll or a damaging spell at them must first succeed on a Wisdom saving throw against
   * `amount`, or it goes to somebody else or is lost (Sanctuary; src/server/rulebook/ward.ts).
   */
  "warded",
  /**
   * `amount` illusory duplicates stand around them: an attack roll that hits them throws a d6 for each, and on a 3
   * or higher a duplicate is hit instead and is destroyed (Mirror Image; src/shared/rulebook-image.ts).
   */
  "duplicates",
  /**
   * They follow a one-word command (`word`) on their next turn (Command; src/shared/rulebook-command.ts). Given
   * until that turn begins, it waits; it is then on them for that turn, which holds nothing else
   * (src/shared/rulebook-turn.ts), and is gone with it.
   */
  "commanded",
  /**
   * Their D20 Tests made with Strength have Disadvantage, and they take 1d8 off every damage roll of theirs (Ray of
   * Enfeeblement: "the target has Disadvantage on Strength-based D20 Tests for the duration. During that time, it
   * also subtracts 1d8 from all its damage rolls.").
   */
  "enfeebled",
  /**
   * They stand in the area of a spell that stays where it was cast (Web, Grease; src/shared/rulebook-area.ts).
   * `enters` is the saving throw each of their turns begins or ends with there and what a failure leaves on them, and
   * `out` the feet of movement that take them out of it. It is no condition and changes no roll: it says where they are.
   */
  "within",
  /**
   * A spell's area is around them and moves with them (Spirit Guardians' Emanation; src/shared/rulebook-area.ts).
   * It is its caster's own, and does nothing to them: `enters`, `out` and `flat` are what whoever comes into it has
   * on them from then on, as a "within".
   */
  "emanates",
  /**
   * On a map: a spell's area lies on the ground where it was put (`at`; src/shared/rulebook-zone.ts). It is its
   * caster's own and does nothing to them: `enters`, `out` and `flat` are what whoever comes into it has on them from
   * then on, as a "within". With no `out` nobody has: the map only shows where it is.
   */
  "lays",
  /**
   * They have Resistance to damage of the types in `kinds` (Protection from Energy, Protection from Poison,
   * Stoneskin). It is with their Hit Points wherever damage is dealt them (src/server/rulebook/used.ts).
   */
  "resists",
  /**
   * Their saving throws to avoid or end one condition, `against`, have Advantage (Protection from Poison: "the target
   * has Advantage on saving throws to avoid or end the Poisoned condition").
   */
  "braced",
  /**
   * A spell's fire is on them (Searing Smite). It is no condition and changes no roll: `starts` is the damage each of
   * their turns begins with, and the saving throw after it that ends the spell.
   */
  "seared",
  /**
   * They are protected against creatures of the kinds in `kinds` (Protection from Evil and Good: "Creatures of those
   * types have Disadvantage on attack rolls against the target. The target also can't be possessed by or gain the
   * Charmed or Frightened conditions from them."). It is no condition: it is asked wherever such a creature attacks
   * them or would leave one of the two on them (src/server/rulebook/stance.ts, proof.ts, lean.ts).
   */
  "guarded",
  /** Creatures of the kinds in `kinds` have Disadvantage on attack rolls against them, and no more than that; `amount` is the spell save DC (Dispel Evil and Good, src/shared/rulebook-dismiss.ts). */
  "shunned",
  /**
   * The weapon named in `word` is a magic weapon while they wield it, with `amount` added to its attack rolls and
   * damage rolls (Magic Weapon: "Until the spell ends, that weapon becomes a magic weapon with a +1 bonus to attack
   * rolls and damage rolls."). It is no condition: an attack made with that weapon asks for it
   * (src/shared/rulebook-spell-weapons.ts, src/server/rulebook/attack.ts).
   */
  "honed",
  /**
   * The next attack roll against them by an ally of whoever did it has Advantage (the Help action: "You momentarily
   * distract an enemy within 5 feet of you, giving Advantage to the next attack roll by one of your allies against
   * that enemy."). An ally is somebody else on that one's side of the fight; the roll uses it up.
   */
  "distracted",
  /**
   * Their Bonus Action takes the Dash action (Expeditious Retreat: "until the spell ends, you can take that action
   * again as a Bonus Action"). What a turn's feet come to with it is the turn's (src/shared/rulebook-turn.ts).
   */
  "sprints",
  /**
   * They hold `amount` berries of one casting of Goodberry: "Ten berries appear in your hand and are infused with
   * magic for the duration." It is no condition and changes no roll. Eating one lowers the count
   * (src/shared/rulebook-berries.ts), and a casting's berries go as its Duration does: "Uneaten berries disappear when
   * the spell ends." Each casting's berries are kept apart, by the story's time it was cast at.
   */
  "berries",
  /**
   * Their ability checks with one ability have Advantage: `ability` (Enhance Ability, "For the duration, the target
   * has Advantage on ability checks using the chosen ability."). Checks only: no saving throw and no attack roll.
   */
  "enhanced",
  /**
   * The thing named in `word`, theirs, glows red-hot (Heat Metal). `amount` is 1 while they hold or wear it, and 0
   * once they have let go of it and it lies on the ground (src/shared/rulebook-heat-metal.ts).
   */
  "heated",
  /** They let go of the weapon named in `word`, and it lies on the ground at `lies` (src/shared/rulebook-drops.ts). It is no condition. */
  "dropped",
  /** Their attack rolls and ability checks have Disadvantage, for keeping hold of red-hot metal (Heat Metal). */
  "scorched",
  /** Disadvantage on every attack roll they make, and on nothing else. */
  "maimed",
  /** They believe in the illusion of a Phantasmal Force, which its caster can have hurt them (src/shared/rulebook-phantasm.ts). It is no condition. */
  "phantasm",
  /**
   * They dance on the spot (Irresistible Dance: "While Charmed, the target dances comically, must use all its movement
   * to dance in place, and has Disadvantage on Dexterity saving throws and attack rolls"). Their Speed and the
   * Advantage others have against them are kept beside it.
   */
  "dances",
  /** A Fly Speed, in feet, from a spell (Fly). In the air is something else: "aloft". */
  "flies",
  /** They are in the air, `amount` feet above the ground (src/shared/rulebook-aloft.ts). */
  "aloft",
  /** What kept them up ended, and the app has their fall from `amount` feet still to deal. */
  "falls",
  // The spells that rule a mind, and two that work on a body (src/shared/rulebook-mind.ts, docs/rulebook.md R162 to R166).
  /** They do as whoever did it says (Dominate): `word` is the order, and `foe` whom they were told to go for. */
  "ruled",
  /** They follow a suggestion, `word` (Suggestion). */
  "swayed",
  /** As their next turn begins they go the way `word` says, away from whoever did it or toward them (Compulsion). */
  "driven",
  /** Each of their turns goes on walking to whoever sings (src/shared/rulebook-song.ts). */
  "lured",
  /** They take no Bonus Action, and a d10 says what each of their turns is (Confusion). */
  "confused",
  /** Each of their turns goes on running from whoever did it (Eyebite, Fear). */
  "panicked",
  /** They cannot be Charmed or Frightened, and what is on them already does nothing meanwhile (Calm Emotions). */
  "calmed",
  /** They leave the side of whoever did it alone (Calm Emotions). */
  "indifferent",
  /** Their ability checks with one ability, `ability`, have Disadvantage (Bestow Curse). */
  "dulled",
  /** A saving throw as each of their turns begins, and a failed one leaves them only the Dodge action (Bestow Curse). */
  "dithers",
  /** They failed that one: they guard themselves until their next turn begins, and take no other action. */
  "cowed",
  /** An attack roll or a spell of whoever did it that damages them deals 1d8 Necrotic damage more (Bestow Curse). */
  "withered",
  /** One size larger, or smaller, with what that does to Strength and to the damage of their attacks (Enlarge/Reduce). */
  "enlarged",
  "reduced",
  /** The first blow that would bring them to 0 Hit Points leaves them 1, and ends this (Death Ward; src/shared/rulebook-wards.ts). */
  "deathward",
  /** +1 to Armor Class and saving throws and Resistance to all damage, and whoever did it takes what damage they take (Warding Bond). */
  "bonded",
  /** Flames around them burn whoever hits them by hand; `word` is which shield it is (Fire Shield). */
  "flames",
  /** Advantage on their saving throws, Disadvantage on attack rolls against them, and `amount` the spell save DC a Fiend or an Undead that hits them by hand is held to (Holy Aura). */
  "hallowed",
  /** No Difficult Terrain, no Speed taken off by a spell, never Paralyzed or Restrained, and out of a grip with no roll (Freedom of Movement). */
  "unbound",
  /** Advantage on Wisdom saving throws and Death Saving Throws, and all healing at its highest (Beacon of Hope). */
  "hopeful",
  /** They are on another plane: nothing here gets at them, and they at nothing here (Banishment, Maze, Blink). */
  "gone",
  /** They are shut in a sphere nothing passes through (Resilient Sphere). */
  "enclosed",
  /** A d6 as each of their turns ends says whether they are gone until the next begins (Blink). */
  "blinks",
  /** They are in another form of theirs: `word` is which (a Werewolf's Shape-Shift; src/shared/rulebook-forms.ts; docs/rulebook.md R274). It is no condition. */
  "formed",
  /** Whoever did it perceives through their senses, and can cast from their space (a Warlock's Gaze of Two Minds; docs/rulebook.md R190). It is no condition. */
  "gazed",
  // Left by spells of the world's own (docs/rulebook.md R200).
  /** Whoever makes an attack roll against them takes `dice` off it. */
  "fended",
  /** Their next saving throw is `dice` less. */
  "rattled",
  /** Their attack rolls, ability checks and saving throws to keep Concentration are `dice` less. With `word` "checks" no saving throw is (docs/rulebook.md R252). */
  "muddled",
  /** Their attacks deal `dice` more of the type in `kinds`. `word`: "strikes" for weapons and Unarmed Strikes, "melee" for melee attacks, or the one weapon it is on. */
  "charged",
  /** Whoever hits them with a melee attack roll takes `amount` damage of the type in `kinds`, while they have Temporary Hit Points. */
  "barbed",
  /** Advantage on saving throws against spells, and none of the damage where a successful one would leave half. */
  "proofed",
  /** They cast no spell with a Verbal component. */
  "hushed",
  /**
   * Their Hit Point maximum is `amount` higher (Aid: "Each target's Hit Point maximum and current Hit Points increase
   * by 5 for the duration."). The Hit Points themselves are the casting's own line; this is the room for them, and
   * when it ends nobody has more Hit Points than their maximum (src/shared/rulebook-full.ts, `standingOf`).
   */
  "hp-max",
  // What a hit leaves that goes on working (docs/rulebook.md R219).
  /** They cannot regain Hit Points (Chill Touch: "it can't regain Hit Points until the end of your next turn"). Every healing asks for it (src/server/rulebook/mends.ts). */
  "unhealed",
  /** They are on fire: `starts` is what it does as each of their turns begins, and an action on the ground puts it out. It is no condition. */
  "burning",
  /** They bleed from a devil's wound: `starts` is what they lose as each of their turns begins, and `stanch` what closes it by hand (src/shared/rulebook-wound.ts). It is no condition. */
  "bleeding",
  /** Their score of `ability` is `amount` lower, a number under 0 (a Shadow's Draining Swipe). What is made with it goes by the lower one (src/server/rulebook/shape.ts). */
  "drained",
  /** They are covered in oil: the next Fire damage they take does 5 more, and the oil is gone with it (docs/rulebook.md R220). It is no condition. */
  "oiled",
  // What a monster that clings leaves (docs/rulebook.md R222).
  /** Whoever did it clings to them and goes where they go (a Stirge, a Darkmantle, a Cloaker). `breaks` is what getting it off is rolled against, `ties` what it can do meanwhile. It is no condition. */
  "attached",
  /** They cannot breathe: a level of Exhaustion as each of their turns ends, `amount` of them so far, all gone when they can breathe again. It is no condition. */
  "choking",
  /** They hold their breath where there is no air for them: `amount` is the last round of the fight it lasts (src/shared/rulebook-water.ts; docs/rulebook.md R284). It is no condition. */
  "breath",
  /** They breathe under water as they do in the air (Water Breathing). It is no condition. */
  "breathes",
  /** Their Alter Self: `word` is the option they have now (src/shared/rulebook-alter.ts; docs/rulebook.md R285). It is no condition. */
  "altered",
  /** A spell has made something else of them: `word` is what, by the book's name (Polymorph and its like; src/shared/rulebook-polymorph.ts; docs/rulebook.md R289). It is no condition. */
  "reshaped",
  /** A moonbeam shows them as they are: no shape but their own for as long as they are in it (docs/rulebook.md R292). It is no condition. */
  "trueform",
  /** They are inside whoever did it, who swallowed them whole (docs/rulebook.md R234): nothing outside gets to them, and they at nothing outside. It is no condition; what goes with it rides on it. */
  "swallowed",
  /** Whoever did it is inside them and has their body (a Ghost's Possession; src/shared/rulebook-possess.ts; docs/rulebook.md R276). `as`: that one's name. It is no condition; Incapacitated rides on it. */
  "possessed",
  /** They are in the space of whoever has hold of them, and go where that one goes (docs/rulebook.md R235): a Water Elemental's, a Shambling Mound's. Others get at them as at that one. It is no condition, and rides on the grip. `breaks`: what somebody else's pull out of it is rolled against. */
  "swept",
  // What acid and rust leave (docs/rulebook.md R226).
  /** Armor of theirs, or a weapon (`word`, by the book's name), is `amount` the worse for it, until it is mended. What is done to the same thing later adds up. It is no condition. */
  "eaten",
  /** They hit something by hand that burns whoever does, `dice` of damage of the kind in `kinds`, which the app deals as soon as the blow is done. It is no condition. */
  "stung",
  // What an ooze's Split leaves on the half it was (docs/rulebook.md R233).
  /** They came apart in two and are `amount` sizes smaller, for good. It is no condition. */
  "split",
  // What a stat block's own Traits leave on it (docs/rulebook.md R250).
  /** A Troll is short of `amount` limbs, and has a level of Exhaustion for each. They grow again the next time it regains Hit Points. It is no condition. */
  "limbs",
  /** A Hydra has `amount` heads now, more or fewer than it began with (docs/rulebook.md R254). It is no condition. */
  "heads",
  // What Legendary Actions leave (docs/rulebook.md R252).
  /** Disadvantage on their saving throws to keep Concentration. */
  "unsettled",
  /** `amount` levels of Exhaustion, one of which each Long Rest takes off. It is no condition by itself: the levels are (src/shared/rulebook-clings.ts). */
  "aged",
  /** A golem has gone berserk, and goes for whoever is nearest until it is no longer Bloodied. It is no condition. */
  "berserk",
  // What a monster's touch leaves for days (docs/rulebook.md R260).
  /** They are cursed: `curse` says what it does to them, and it is there until it is lifted. It is no condition. */
  "accursed",
] as const;
/** What stays after a fight and a scene without any time to run, and adds up when it is given again. */
const STAYS: ReadonlySet<GivenId> = new Set(["eaten", "split"]);
/** What the next d20 of whoever has it uses up. It lasts outside a fight as well. */
const FOR_A_ROLL: ReadonlySet<GivenId> = new Set(["foretold", "evened"]);
export type GivenId = (typeof GIVEN_IDS)[number];
export type GivenCondition = (typeof GIVEN_CONDITIONS)[number];

/**
 * When it ends:
 * - turn: with the turn it is given in.
 * - start, end: as the next turn of whoever did it begins, or ends.
 * - their-start, their-end: as the next turn of whoever has it begins, or ends.
 * - minute: ten rounds on, as the turn of whoever did it comes round ("1 minute", and a round is about 6 seconds).
 * - fight: with the fight.
 */
export const UNTILS = ["turn", "start", "end", "their-start", "their-end", "minute", "fight"] as const;
/** The rounds in a minute. */
export const MINUTE_ROUNDS = 10;
export type Until = (typeof UNTILS)[number];

/** One thing given, as the line keeps it. */
/** What more hangs on a saving throw made as each of somebody's turns ends. */
export interface SaveMore {
  /** Three that succeed end it and three that fail bring what comes after; one alone does neither (Flesh to Stone). */
  thrice?: true;
  /** The damage a failed one deals (Phantasmal Killer: "On a failed save, it takes the Psychic damage again"). */
  wounds?: { count: number; sides: number; kind: string };
  /** A success ends the spell, and its caster holds it no longer. */
  over?: true;
}

export interface Given {
  what: GivenId;
  personId: number;
  who: string;
  by: number;
  /** The name of what gave it, for the reason beside a roll. */
  source: string;
  until: Until;
  /** With `until: "minute"`: it lasts this many rounds in place of ten, and to the end of that turn of whoever did it (docs/rulebook.md R271). */
  rounds?: number;
  amount?: number;
  /**
   * For "ac-base": their Dexterity modifier as it was given, so that every line can say the whole number. Only for the
   * words: an attack rolls against what the sheet says now (vitalsNow). A line from before this was kept has none.
   */
  dex?: number;
  /** Dice the attack it waits for deals besides on a hit, thrown when it hits. */
  dice?: { count: number; sides: number; plus: number };
  /** An attack roll of whoever did it, damage they deal or a saving throw they ask for ends it; "others": see `Leaves.fades`. */
  fades?: "any" | "others";
  /** On a map it holds only within this many feet of whoever did it. */
  near?: number;
  /** It is theirs for as long as they are in the same spell's area. */
  rides?: true;
  /**
   * Whoever has it makes this saving throw again as each turn of theirs ends, and a success ends it. The app rolls it
   * as the turn passes. `worse`: with Disadvantage, as a Sorcerer's Heightened Spell has it ("Disadvantage on saves
   * against the spell").
   */
  save?: { ability: string; dc: number; worse?: true } & SaveMore;
  /**
   * The saving throw they make as the next turn of whoever did it begins, which ends this either way; a failed one
   * sends them out of the fight (Prismatic Spray's violet ray).
   */
  banishes?: { ability: string; dc: number };
  /**
   * A saving throw the app has them make at a moment of its own, which ends everything that casting left on them
   * (src/server/rulebook/mind.ts): whenever they take damage (Dominate Person), after they were made to move
   * (Compulsion), as a turn of theirs ends out of sight of whoever did it (Fear); or, as each of their turns begins, one
   * that ends nothing (Bestow Curse).
   */
  tries?: { ability: string; dc: number; when: "hurt" | "move" | "start" | "unseen" };
  /** It ends as a turn of theirs does with whoever did it out of their line of sight, and no saving throw is made for it. */
  hides?: true;
  /** For `tries` when they are hurt: how many times they were since, with that saving throw still to make. Read from the lines, never written. */
  shaken?: number;
  /**
   * For "bonded": the damage they took that whoever did it still has to take. For "flames" and "hallowed": who hit them by hand
   * and has had no answer yet. Read from the lines, never written; a line's `settled` takes the first off.
   */
  owed?: number[];
  /** For "barbed": the last of their Temporary Hit Points is gone. Read from the lines, never written. */
  bare?: true | false;
  /** For "ruled": whom they were told to go for. */
  foe?: number;
  /** Damage to whoever has it ends it. */
  hurt?: true;
  /** Somebody within 5 feet who takes an action to wake them ends it: what no spell of Sleep's kind put on them (docs/rulebook.md R227). */
  shakes?: true;
  /**
   * Damage to whoever has it ends it when whoever did it dealt that damage, or someone on that one's side of the
   * fight that is on: "until you or your allies damage it" (Charm Person).
   */
  allies?: true;
  /** It lasts only while whoever did it holds this spell. */
  spell?: string;
  /** It ends when whoever did it goes down or is kept from acting. */
  bound?: true;
  /** An attack roll of theirs, damage they deal or a spell they cast ends it. */
  shows?: true;
  /** For what ends as they show themselves: it ends with this action of their stat block too, whatever comes of that (rulebook-veils.ts). */
  spoils?: string;
  /** An action, a Bonus Action or a Reaction of theirs ends it. */
  stirs?: true;
  /** For "jinxed": the ability whose saving throws it is about. For "enhanced": the ability whose checks it is about. */
  ability?: string;
  /** For "resists": the damage types they have Resistance to, by the book's names. For "guarded" and "shunned": the kinds of creature they are protected against. */
  kinds?: readonly string[];
  /** For "braced": the condition their saving throws to avoid or end have Advantage on, by key. */
  against?: string;
  /** Only one at a time: given to someone else by the same person, the last one ends. */
  alone?: true;
  /** Only one of this name on someone at a time, whoever gave it: the newest takes the place of the others (a Hamstring Blow). */
  single?: true;
  /** It is the last one passed on, and has only as long as that had left. */
  passed?: true;
  /** When the saving throw it asks for fails, these take its place (Sleep: "If the target fails the second save"). */
  then?: readonly Given[];
  /**
   * It is a grip, and this is what getting out of it is rolled against (rulebook-grapple.ts). It ends when the two are
   * no longer beside each other: "if the distance between the Grappled target and the grappler exceeds the grapple's range".
   */
  escape?: number;
  /** A spell's casting gave it: the same spell cast twice does not add up (spells/casting-spells/effects/combining-spell-effects). */
  cast?: true;
  /**
   * What takes hold of them the moment this ends while the fight is still on, however it ended (Haste: "When the
   * spell ends, the target is Incapacitated and has a Speed of 0 until the end of its next turn").
   */
  after?: readonly Given[];
  /**
   * It lasts this many minutes of the story: past the fight it was given in, and outside one. A rest as long ends it,
   * and so does the story's clock when it tells the hour; where it does not as a new scene begins, what lasts an
   * hour or less ends with the scene it was in.
   */
  minutes?: number;
  /** The story's time when it was given, for `minutes`. */
  since?: string;
  /**
   * It lasts until they finish a Long Rest: past the fight, a new scene and whatever the clock says. What comes on top
   * of it adds up. rules-glossary/rules-definitions/long-rest: "If your Hit Point maximum was reduced, it returns to
   * normal." "If any of your ability scores were reduced, they return to normal."
   */
  rest?: true;
  /**
   * It rides on this condition, from the same one by the same thing, and goes when that goes, however it ended: "While
   * Poisoned, the target also has the Paralyzed condition." (a Phase Spider's Bite). Or on whoever did it clinging to
   * them: "While the cloaker is attached, the target has the Blinded condition".
   */
  upon?: GivenCondition | "attached" | "swallowed" | "possessed";
  /**
   * What whoever did it can do for as long as it lasts (docs/rulebook.md R222). "self": not the attack it came of at all
   * ("While attached, the stirge can't make Proboscis attacks"). "others": not that attack at anybody else ("the cloaker
   * can't make Attach attacks against other targets"). "only": no attack at anybody else ("the darkmantle can attack
   * only the target but has Advantage on its attack rolls").
   */
  ties?: "self" | "others" | "only";
  /** Damage they take as each turn of whoever did it begins (a Stirge: "takes 5 (2d4) Necrotic damage at the start of each of the stirge's turns"). */
  saps?: { count: number; sides: number; plus?: number; kind: string };
  /** Whoever did it takes half of any damage, and they take as much ("the cloaker halves the damage it takes (round down), and the target takes the same amount of damage"). What of that is still to come is `owed`. */
  shares?: true;
  /** Whoever did it is down, and it is there only for what is still `owed`. Read from the lines, never written. */
  loose?: true;
  /** For a grip: the attack whoever has hold of them cannot aim at them meanwhile, by its name ("While Grappled, the target ... can't be targeted by the crocodile's Tail."). */
  bars?: string;
  /** For "swallowed": what it does to them as each turn of whoever did it ends. `once`: as the next one ends, and then they are out of it (a Giant Frog's). */
  digests?: { count: number; sides: number; plus?: number; kind: string; once?: true };
  /** For "swallowed": so much damage from inside in one turn, and whoever did it makes a Constitution saving throw against `dc` as that turn ends, or has to let everybody out. */
  spits?: { damage: number; dc: number };
  /** What it does to them as the days go by (src/shared/rulebook-curses.ts; docs/rulebook.md R260). */
  curse?: Curse;
  /** Nothing but what lifts it ends it: it outlasts the fight, a new scene and every rest. */
  lasts?: true;
  /** It is over when whoever did it dies ("until the incubus dies"). */
  mortal?: true;
  /** For "accursed": they have become what the curse makes of them. Read from the lines, never written. */
  turned?: true;
  /** For what goes on by the day: how many days of it have been dealt with already. Read from the lines, never written. */
  days?: number;
  /** For "swallowed": they "can't teleport" out of it (the Tarrasque's). */
  stays?: true;
  /** For "swallowed": how many feet of movement it takes to get out of whoever did it once that one is dead. */
  climbs?: number;
  /** For "swallowed" by something that hands can get them out of: what that does to whoever reaches in for them (a Gelatinous Cube's; docs/rulebook.md R235). */
  stings?: { count: number; sides: number; plus?: number; kind: string };
  /** For "swept": whoever has them is no slower for it. */
  light?: true;
  /** For "swallowed": whoever did it is down, and they can climb out. Read from the lines, never written. */
  slain?: true;
  /** For "swallowed": they died in there. Read from the lines, never written. */
  eaten?: true;
  /** For a grip: "Ability checks made to escape this grapple have Disadvantage" (a Mimic's). */
  tight?: true;
  /** What holds them has an Armor Class and Hit Points of its own, and it is over once those are gone: `hp` is what is left of them (a Giant Spider's Web; src/server/rulebook/acts.ts). */
  web?: { ac: number; hp: number; vulnerable: readonly string[]; immune: readonly string[]; /** It is no web but a limb of whoever did it, by its name: a Roper's "tentacle" (docs/rulebook.md R273). */ limb?: string };
  /** For "glows": the light of their own they give, when no lamp and no spell says how much. */
  glow?: { bright: number; dim: number };
  /**
   * For "charged": Basic Poison on a weapon, by the name of the attack it is made with. "Once applied, the poison
   * retains potency for 1 minute or until its damage is dealt": a hit uses it up. `flies`: it is on that many pieces
   * of ammunition, and each shot takes one of them, hit or miss.
   */
  coat?: { with: string; left: number; flies?: true };
  /** For "commanded": the word they follow, one of the book's five. For "honed": the weapon it is on, by the book's name. For "heated": the weapon or the armor. */
  word?: string;
  /** For "reshaped": it is over once they have no Temporary Hit Points left. */
  frail?: true;
  /** For "reshaped": held for as long as it can be, it lasts until it is dispelled. */
  endures?: true;
  /** For "formed": what that is in words ("a wolf"). For "possessed": the name of whoever has their body. */
  as?: string;
  /** For "eaten": nothing is left of it with this, and it was among what they carry, where it is one less from then on. */
  gone?: true;
  /**
   * They can take an action to make a Strength (Athletics) check against this, the spell save DC of whoever did it,
   * and a success ends it (Entangle, Ensnaring Strike; src/shared/rulebook-breakfree.ts). 0 where no number is known
   * yet: the words a form says beforehand.
   */
  breaks?: number;
  /** For "bleeding": an action and a Wisdom (Medicine) check against this closes it, by them or by somebody within 5 feet. */
  stanch?: number;
  /**
   * Damage they take as each of their turns begins while it lasts (Ensnaring Strike's vines). `save`: the saving
   * throw they make after it, and a success ends everything that casting left on them (Searing Smite). A `dc` of 0
   * where no number is known yet: the words a form says beforehand.
   */
  starts?: { count: number; sides: number; plus?: number; kind: string; save?: { ability: string; dc: number } };
  /**
   * For "within": the saving throw they make as each of their turns begins there, against the spell save DC of whoever
   * did it, and what a failure leaves on them (Web: "starts its turn there, it must succeed on a Dexterity saving
   * throw or have the Restrained condition while in the webs or until it breaks free"). With `when: "end"` it is made
   * as each of their turns ends there instead (Grease: "A creature that enters the area or ends its turn there must
   * also succeed on that save or fall Prone").
   */
  enters?: {
    ability: string;
    dc: number;
    then: readonly Given[];
    when?: "end";
    /**
     * The damage the saving throw is for, thrown with it (Moonbeam: "On a failed save, a creature takes 2d10 Radiant
     * damage", and with `half` "On a successful save, a creature takes half as much damage only").
     */
    hurts?: { count: number; sides: number; plus?: number; kind: string; half?: true; and?: string };
    /** It is spent once it has asked this many saving throws. */
    times?: number;
    /** "A creature makes this save only once per turn." */
    once?: true;
    /**
     * It is asked only of whoever starts a turn there, and never on the way in (Stinking Cloud: "Each creature that
     * starts its turn in the Sphere must succeed on a Constitution saving throw").
     */
    begins?: true;
    /**
     * It is asked only of whoever comes in, and never of whoever stays there (Caltrops: "A creature that enters this area
     * for the first time on a turn"; docs/rulebook.md R238).
     */
    comes?: true;
    /** A failed one drives them this many feet from whoever did it (Gust of Wind: "or be pushed 15 feet away from you"). */
    pushes?: number;
    /** A failed one ends their Concentration (Sleet Storm: "or have the Prone condition and lose Concentration"). */
    drops?: true;
  };
  /** For "within": the feet of movement that take them out of it. */
  out?: number;
  /** For "within": the area is no Difficult Terrain, and a foot of movement there costs a foot. */
  flat?: true;
  /**
   * For "within": the damage they take for every `per` feet they travel in it (Spike Growth: "it takes 2d4 Piercing
   * damage for every 5 feet it travels"). Each throw of the dice is damage of its own.
   */
  walks?: { count: number; sides: number; kind: string; per: number };
  /**
   * For "within": the area is around whoever did it and moves with them (an Emanation). Whoever stands in it is
   * within 15 feet of its caster and of everybody else in it, and walks up to any of them without leaving it.
   */
  around?: true;
  /** For "within" and "lays": only the caster's enemies are in it (Guardian of Faith). */
  foes?: true;
  /** For "within": they are on its caster's side, and it does nothing to them; an enemy who comes at them comes into it. */
  safe?: true;
  /** For "within" and "lays": it is gone once it has dealt this much damage in all, counted from the lines (area.ts). */
  most?: number;
  /** For "lays": where it was put. */
  at?: AreaAt;
  /** For "lays": it is around whoever this is wherever they go, and no longer where it was put (rulebook-zone.ts, `liesAt`). */
  carrier?: number;
  /** For "glows" and "dropped": the square of the map the light or the weapon lies on. */
  lies?: Square;
  /**
   * For "within" in an area of a minute: they came into it after it was made, beside this one who stood in it
   * already, and theirs has only as long as that one's had left. A spell's minute is over for everybody at once. On a
   * map it is the caster, for the area itself ("lays").
   */
  joins?: number;
}

/** What a line takes off someone: everything given that fits every part named. */
export interface Lift {
  personId: number;
  what?: GivenId;
  by?: number;
  source?: string;
  /** For what is on one thing of theirs: that thing. */
  word?: string;
  /** For "glows": the one that stands there, and no other. */
  lies?: Square;
}

/** What was held for as long as it can be, and is nobody's to hold any longer: it lasts until something ends it. */
function lastsOn(g: Kept): Kept {
  const { minutes: _hour, spell: _held, since: _began, endures: _whole, rested: _rested, ...on } = g;
  return { ...on, lasts: true };
}

interface Kept extends Given {
  /** For what ends with a turn: that turn has begun. */
  begun: boolean;
  /** The round it was given in. */
  round: number;
  /** For what lasts by the minute: the minutes of rest since it was given. */
  rested?: number;
}

/** Where a new scene began in a story's lines, with the story's time as it began where that is known. */
export type SceneMark = "scene" | { newScene: string };

/** A Short Rest is "a 1-hour period of downtime" and a Long Rest "at least 8 hours" (rules-glossary/rules-definitions). */
const REST_MINUTES: Readonly<Record<string, number>> = { short: 60, long: 480 };

/** A change to someone's Hit Points inside a line, and what became of a spell they held. */
interface Blow {
  book?: { type: string; personId?: number; taken?: number; ward?: true; kind?: string; bled?: true };
  stood?: { before: { state: string; hp?: number; temp?: number }; after: { state: string; hp?: number; temp?: number; turned?: string }; max?: number };
  held?: { personId: number; kept: boolean; dice?: readonly number[] };
}

/** What a line of the app's own settles of what one of the wards owes (src/server/rulebook/wards.ts). */
export interface Settled {
  what: GivenId;
  personId: number;
  by: number;
  /** For what goes on by the day: how many more of them this line deals with (src/server/rulebook/curses.ts). */
  days?: number;
  /** For "reshaped": the spell, which is over for them, and the line gives them their own shape (src/server/rulebook/reshape.ts). */
  source?: string;
}

export interface LastingLine extends Blow {
  settled?: Settled;
  stops?: readonly number[];
  gives?: readonly Given[];
  lifts?: readonly Lift[];
  /** Somebody takes a Legendary Action, right after the turn of somebody else is over. */
  legend?: unknown;
  fight?: {
    type: string;
    turn?: number;
    round?: number;
    next?: string;
    over?: boolean;
    personId?: number;
    /** The side someone is on from now on, on a line that changes it. */
    side?: string;
    fighters?: readonly { personId: number; of?: number; side?: string }[];
    fighter?: { personId: number; of?: number; side?: string };
    /** Whose turn came and was passed over, because they can take none. */
    skipped?: readonly { personId: number }[];
  };
  attack?: { personId?: number; targetId?: number; name?: string; how?: string; hit?: boolean; damage?: readonly { kind: string; total: number }[]; mastery?: { name: string; save?: unknown } };
  cast?: { personId: number; spell?: string; concentration?: boolean; how?: string; fizzled?: unknown; results: readonly ({ targetId: number; attack?: unknown; save?: unknown; damage?: readonly { kind: string; total: number }[] } & Blow)[] };
  spends?: { personId: number; costs?: readonly string[] };
  use?: { personId?: number; action?: string; sings?: string; jump?: { leaps?: true }; results?: readonly Blow[]; saves?: readonly { targetId: number; dice?: readonly number[]; skill?: string }[] };
  check?: { personId: number; dice?: readonly number[]; kind?: string; due?: { by: number; source?: string }; dealer?: number };
  /** The damage is a spell area's, dealt with no saving throw. */
  harms?: { by: number; source: string };
  /** A ward turned the attack or the spell of this line from whoever it was aimed at: whose it was. */
  turned?: { personId: number };
  /** What a subclass of the world's own did with an attack, and the saving throws it asked of whoever was hit. */
  own?: readonly { done: readonly { save?: unknown }[] }[];
  rest?: { kind?: string; lasted?: number; results?: readonly (Blow & { personId?: number })[]; people?: readonly number[]; broken?: unknown };
  /** Who was moved, and beside whom they are now. */
  away?: readonly { personId: number; near?: number; along?: number }[];
}

/** The conditions that keep someone from acting, as rulebook-play.ts has them. */
const NO_ACTION: ReadonlySet<string> = new Set(["incapacitated", "paralyzed", "stunned", "unconscious"]);

const blowsOf = (l: LastingLine): Blow[] => [l, ...(l.cast?.results ?? []), ...(l.use?.results ?? []), ...(l.rest?.results ?? [])];

/** Everyone a line dealt damage to. */
export const hurtIn = (l: LastingLine): number[] => blowsOf(l).flatMap((b) => (b.book?.type === "damage" && !b.book.bled && b.book.personId !== undefined && (b.book.taken ?? 0) > 0 ? [b.book.personId] : []));

/** Everyone a line gave Hit Points back to. */
const gainedIn = (l: LastingLine): number[] => blowsOf(l).flatMap((b) => (b.book?.personId !== undefined && b.stood?.before.hp !== undefined && (b.stood.after.hp ?? 0) > b.stood.before.hp ? [b.book.personId] : []));
/** Everyone a line left with more than half their Hit Points, or dead: no longer Bloodied, either way. */
const wholeIn = (l: LastingLine): number[] =>
  blowsOf(l).flatMap((b) => (b.book?.personId !== undefined && b.stood?.max !== undefined && b.stood.after.hp !== undefined && (b.stood.after.hp * 2 > b.stood.max || b.stood.after.state === "dead") ? [b.book.personId] : []));

/** Everyone a line took from their feet: down at 0 Hit Points, or dead. */
const downIn = (l: LastingLine): number[] => blowsOf(l).flatMap((b) => (b.book?.personId !== undefined && b.stood && b.stood.before.state === "up" && b.stood.after.state !== "up" ? [b.book.personId] : []));

/** Whoever is Unconscious once a line has been read and was not before: down at 0 Hit Points and alive, or put to sleep. */
export const limpIn = (l: LastingLine): number[] => [
  ...new Set([
    ...blowsOf(l).flatMap((b) => (b.book?.personId !== undefined && b.stood?.before.state === "up" && b.stood.after.state !== "up" && b.stood.after.state !== "dead" ? [b.book.personId] : [])),
    ...(l.gives ?? []).flatMap((g) => (g.what === "unconscious" ? [g.personId] : [])),
  ]),
];

/** Whether somebody is dead once a line has been read. */
const diesIn = (l: LastingLine, personId: number): boolean => blowsOf(l).some((b) => b.book?.personId === personId && b.stood?.after.state === "dead");

/** Everyone who threw a d20 in a line: an attack roll, a check or a saving throw, a spell held on to among them. */
export const rolledIn = (l: LastingLine): number[] => [
  ...new Set([
    ...(l.check && l.check.dice?.length !== 0 ? [l.check.personId] : []),
    ...(l.turned ? [l.turned.personId] : []),
    ...(l.attack?.personId !== undefined ? [l.attack.personId] : []),
    ...blowsOf(l).flatMap((b) => (b.book?.type === "death-save" && b.book.personId !== undefined ? [b.book.personId] : [])),
    ...(l.cast?.results ?? []).flatMap((r) => [...(r.attack ? [l.cast!.personId] : []), ...(r.save ? [r.targetId] : [])]),
    ...(l.use?.saves ?? []).flatMap((x) => (x.dice?.length === 0 ? [] : [x.targetId])),
    ...blowsOf(l).flatMap((b) => (b.held?.dice && b.held.dice.length > 0 ? [b.held.personId] : [])),
  ]),
];

/**
 * Everyone who made a saving throw in a line, however it came out: one asked of them, one that a spell, a blow or a
 * class feature brought, and the one to hold on to a spell. A Death Saving Throw is not among them: the app rolls
 * it by itself, and nothing a blow left waiting is on it.
 */
export const savedIn = (l: LastingLine): number[] => [
  ...new Set([
    ...(l.check?.kind === "save" ? [l.check.personId] : []),
    // A ward turned their attack or their spell: the saving throw against it was theirs.
    ...(l.turned ? [l.turned.personId] : []),
    ...(l.cast?.results ?? []).flatMap((r) => (r.save ? [r.targetId] : [])),
    ...(l.use?.saves ?? []).flatMap((x) => (x.skill ? [] : [x.targetId])),
    ...(l.attack?.targetId !== undefined && (l.attack.mastery?.save || (l.own ?? []).some((o) => o.done.some((d) => d.save))) ? [l.attack.targetId] : []),
    ...blowsOf(l).flatMap((b) => (b.held?.dice && b.held.dice.length > 0 ? [b.held.personId] : [])),
  ]),
];

/** Whether a blow dealt damage to someone other than whoever struck it. */
const harms = (b: Blow, by: number): boolean => b.book?.type === "damage" && b.book.personId !== by && (b.book.taken ?? 0) > 0;

/**
 * Whoever attacked, cast a spell or did damage in a line, and can be seen by it: "after the target makes an attack
 * roll, deals damage, or casts a spell" (Invisibility). A spell rolled again is no new casting, but its damage is damage.
 */
export const shownIn = (l: LastingLine): number[] => [
  ...(l.attack?.personId !== undefined ? [l.attack.personId] : []),
  ...(l.cast && (l.cast.how !== "again" || l.cast.results.some((r) => harms(r, l.cast!.personId))) ? [l.cast.personId] : []),
  ...(l.use?.personId !== undefined && l.use.results?.some((r) => r.book?.type === "damage" && r.book.personId !== l.use!.personId) ? [l.use.personId] : []),
];

/** Whether a line has somebody using the one action that ends what they have about them (`Given.spoils`). */
export const spoilt = (g: Pick<Given, "personId" | "spoils">, l: LastingLine): boolean => g.spoils !== undefined && l.use?.personId === g.personId && l.use.action === `act/${g.spoils}`;

const STIRS: ReadonlySet<string> = new Set(["action", "magic", "bonus", "reaction", "parting", "attack", "strike", "given", "nick", "horde", "cleave", "haste"]);
/** Whoever a line has taking an action, a Bonus Action or a Reaction, or nobody. */
export const stirredIn = (l: LastingLine): number | undefined => (l.spends?.costs?.some((c) => STIRS.has(c)) ? l.spends.personId : undefined);

/**
 * Everyone who has someone Charmed by a line of the story, which says who did it: "You can't attack the charmer or
 * target the charmer with damaging abilities or magical effects" (rules-glossary/rules-definitions/charmed-condition).
 */
export const charmersOf = (on: readonly Given[], personId: number): number[] => [...new Set(on.filter((g) => g.what === "charmed" && g.personId === personId && g.by !== personId).map((g) => g.by))];

/** The side each fighter stands on once a line of the fight has been read: a fight that begins or ends forgets the last one's. */
function sidesAfter(sides: Map<number, string>, f: LastingLine["fight"]): void {
  if (!f) return;
  if (f.type === "start" || f.type === "end" || (f.type === "leave" && f.over)) sides.clear();
  for (const x of f.type === "start" ? (f.fighters ?? []) : f.type === "join" && f.fighter ? [f.fighter] : []) if (x.side) sides.set(x.personId, x.side);
  if (f.type === "side" && f.personId !== undefined && f.side) sides.set(f.personId, f.side);
  if (f.type === "leave" && f.personId !== undefined) sides.delete(f.personId);
}

/** The side each fighter of the fight that is on stands on, read from the lines of its scene. Nobody, with no fight on. */
export function sidesIn(lines: readonly (LastingLine | null | undefined)[]): Map<number, string> {
  const sides = new Map<number, string>();
  for (const l of lines) sidesAfter(sides, l?.fight);
  return sides;
}

/**
 * Whether damage this person dealt to whoever has it ends something that lasts "until you or your allies damage it":
 * whoever did it, or someone on their side of the fight that is on. Their own damage to themselves ends nothing.
 */
export function brokenBy(g: Given, dealer: number, sideOf: (personId: number) => string | undefined): boolean {
  if (!g.allies || dealer === g.personId) return false;
  const side = sideOf(dealer);
  return dealer === g.by || (side !== undefined && side === sideOf(g.by));
}

/**
 * Whoever dealt the damage a line holds: the attacker, the caster, or whoever used the feature; and for the damage a
 * spell's area deals with its saving throw as a turn ends there, the spell's caster. Nobody, for damage set by hand.
 */
export const dealtBy = (l: LastingLine): number | undefined => l.attack?.personId ?? l.cast?.personId ?? l.use?.personId ?? (l.book?.type === "damage" ? (l.harms?.by ?? l.check?.due?.by ?? l.check?.dealer) : undefined);

/** Everyone whose held spell a line ended: let go, lost to a blow, or given up for another. */
export const letGoIn = (l: LastingLine): number[] => [
  ...(l.stops ?? []),
  ...blowsOf(l).flatMap((b) => (b.held && !b.held.kept ? [b.held.personId] : [])),
  ...(l.cast?.concentration && l.cast.how !== "again" ? [l.cast.personId] : []),
  ...(l.use?.sings !== undefined && l.use.personId !== undefined ? [l.use.personId] : []),
];

/** Spells that take someone away without crossing what lies between: nobody gets an opening, and nobody keeps hold of them. */
export const BLINKS: ReadonlySet<string> = new Set(["Misty Step", "Dimension Door", "Teleport", "Plane Shift", "Word of Recall", "Tree Stride"]);
/** Whether a casting of it puts its caster somewhere else. */
export const blinksWith = (spell: string): boolean => BLINKS.has(spell) || ownDoes(spell)?.jumps !== undefined;

/** Whether a line ended something that lasts until whoever did it turns on somebody (`Leaves.fades`). */
function fadesIn(g: Given, l: LastingLine, hurt: readonly number[], dealer: number | undefined, sideOf: (personId: number) => string | undefined): boolean {
  if (!g.fades) return false;
  const other = (id: number | undefined): boolean => id !== undefined && id !== g.by && (g.fades === "any" || (id !== g.personId && (sideOf(id) === undefined || sideOf(id) !== sideOf(g.by))));
  if (l.attack?.personId === g.by && other(l.attack.targetId)) return true;
  if (l.cast?.personId === g.by && (l.cast.results ?? []).some((r) => (r.attack || r.save || r.book?.type === "damage" || g.fades === "others") && other(r.targetId))) return true;
  if (l.use?.personId === g.by && (l.use.saves ?? []).some((x) => other(x.targetId))) return true;
  if (dealer === g.by && g.fades === "any" && hurt.some(other)) return true;
  return g.fades === "others" && dealer !== undefined && dealer !== g.by && hurt.includes(g.personId) && allied(sideOf, dealer, g.by);
}

/** Whether a use took whoever did it somewhere else in a blink: a Goliath's Cloud's Jaunt, a Blink Dog's Teleport. A leap does not. */
export const vanishes = (use: { action?: string; jump?: { leaps?: true } }): boolean => use.action === "clouds-jaunt" || (use.jump !== undefined && !use.jump.leaps);

/** Whether a line took two people from beside each other: one was pushed, was somewhere else in a blink, or left the fight. */
function parts(l: LastingLine, a: number, b: number): boolean {
  const gone = (id: number | undefined): boolean => id === a || id === b;
  return (
    (l.away ?? []).some((x) => gone(x.personId) && !(x.near !== undefined && gone(x.near))) ||
    (l.attack?.mastery?.name === "Push" && gone(l.attack.targetId)) ||
    (l.cast !== undefined && !l.cast.fizzled && blinksWith(l.cast.spell ?? "") && gone(l.cast.personId)) ||
    (l.use !== undefined && vanishes(l.use) && gone(l.use.personId)) ||
    (l.fight?.type === "leave" && gone(l.fight.personId))
  );
}

/**
 * Whether a line took whoever clings to somebody off them (docs/rulebook.md R222): it was driven away itself, one of the
 * two was somewhere else in a blink, or one of them left the fight. A shove of the one it clings to takes it along.
 */
function torn(l: LastingLine, by: number, on: number): boolean {
  const doer = l.attack?.personId ?? l.cast?.personId ?? l.use?.personId;
  const { attack, ...rest } = l;
  const away = (l.away ?? []).filter((x) => x.personId !== on || x.along !== undefined || x.personId === doer);
  return parts({ ...rest, away, ...(attack && attack.targetId !== on ? { attack } : {}) }, by, on);
}

/**
 * What swallowed somebody has come to (docs/rulebook.md R234). "If the toad dies, a swallowed creature is no longer
 * Restrained and can escape from the corpse": they are inside still, and nothing of it does them harm any more. Whoever
 * died in there stays there until it is down as well, and is no longer one it has swallowed. And nobody is inside any
 * more who was somewhere else in a blink, or once one of the two has left the fight.
 */
function stillInside(on: Kept[], l: LastingLine): Kept[] {
  if (!on.some((g) => g.what === "swallowed")) return on;
  const fell = downIn(l);
  const left = l.fight?.type === "leave" ? l.fight.personId : undefined;
  for (const g of on) {
    if (g.what !== "swallowed") continue;
    if (fell.includes(g.by)) g.slain = true;
    if (diesIn(l, g.personId)) g.eaten = true;
  }
  const inside = on.filter((g) => g.what === "swallowed" && left !== g.by && left !== g.personId && !parts({ ...l, away: (l.away ?? []).filter((x) => x.personId === g.personId) }, g.personId, g.personId));
  const with_ = (g: Given): Kept | undefined => inside.find((s) => s.personId === g.personId && s.by === g.by && s.source === g.source);
  return on.flatMap((g) => {
    if (g.what !== "swallowed" && g.upon !== "swallowed") return [g];
    const s = with_(g);
    if (!s || (s.eaten && g !== s) || (s.slain && g.what === "restrained")) return [];
    if (!s.slain && !s.eaten) return [g];
    const { saps: _saps, starts: _starts, digests: _digests, spits: _spits, bars: _bars, ...rest } = g;
    return [rest];
  });
}

/** The conditions that say "Your Speed is 0 and can't increase" (rules-glossary/rules-definitions). */
export const SPEED_ZERO: ReadonlySet<string> = new Set(["grappled", "paralyzed", "petrified", "restrained", "unconscious"]);
/** Whether something left on somebody holds their Speed at 0. Prone is then not got rid of: "If your Speed is 0, you can't right yourself." */
export const pinned = (on: readonly Given[], personId: number): boolean => on.some((g) => g.personId === personId && (SPEED_ZERO.has(g.what) || (g.what === "gone" && g.word !== ETHEREAL) || g.what === "enclosed" || (g.what === "speed" && (g.amount ?? 0) <= -200 && !(g.cast && unboundOf(on, personId)))));

/** Every light that was set down, in the hand of whoever did it, and of each kind no more than one. */
const handedBack = (on: readonly Kept[]): Kept[] =>
  on.filter((g, i) => g.what !== "glows" || g.word !== "down" || !on.some((x, j) => x.what === "glows" && x.personId === g.personId && x.source === g.source && (x.word !== "down" || j > i)))
    .map((g) => (g.what === "glows" && g.word === "down" ? { ...g, word: "up", lies: undefined } : g));

const lifted = (g: Given, x: Lift): boolean => g.personId === x.personId && (x.what === undefined || g.what === x.what) && (x.by === undefined || g.by === x.by) && (x.source === undefined || g.source === x.source) && (x.word === undefined || g.word === x.word) && (x.lies === undefined || (g.lies?.x === x.lies.x && g.lies.y === x.lies.y));

/**
 * Everything given that still lasts, the oldest first: what a fight's lines gave while that fight is on, and what
 * lasts by the minute for as long as it does. A mark stands where a new scene began. `hours` says how long after a
 * time on the story's clock another one is (now, when it is left out), or null when the clock cannot tell; without
 * it nothing is ended by the clock.
 */
export function lastingOf(lines: readonly (LastingLine | SceneMark | null)[], hours?: (since: string, at?: string) => number | null): Given[] {
  let on: Kept[] = [];
  let takers = turnTakers();
  let round = 1;
  // Without a fight there are no turns for anything to end with: what a line did there is for the story to tell.
  let fighting = false;
  // The side each fighter of the fight that is on stands on: whose damage counts as "you or your allies".
  const sides = new Map<number, string>();
  for (const l of lines) {
    if (!l) continue;
    if (l === "scene" || "newScene" in l) {
      // A new scene ends whatever fight was on and all Concentration (src/server/rulebook/hold.ts). What lasts by the
      // minute and is held by nobody goes on: by the story's clock as the scene begins where it tells the hour, and
      // where it does not, only what lasts longer than an hour. What has ended stays ended, whatever a later clock says.
      const began = l === "scene" ? "" : l.newScene;
      on = on.filter((g) => {
        if (g.rest || g.lasts || STAYS.has(g.what)) return true;
        if (g.minutes === undefined || g.spell !== undefined) return false;
        const gone = hours && g.since && began ? hours(g.since, began) : null;
        return gone === null ? g.minutes > 60 : gone * 60 <= g.minutes;
      });
      on = handedBack(on);
      takers = turnTakers();
      round = 1;
      fighting = false;
      sides.clear();
      continue;
    }
    const f = l.fight;
    if (f?.type === "start" || f?.type === "end" || (f?.type === "leave" && f.over)) on = on.filter((g) => g.minutes !== undefined || g.rest || g.lasts || STAYS.has(g.what));
    // The map a light was set down on is gone with the fight, and whoever set it down has it in hand again.
    if (f?.type === "start" || f?.type === "end" || (f?.type === "leave" && f.over)) on = handedBack(on);
    if (f?.type === "start") fighting = true;
    if (f?.type === "end" || (f?.type === "leave" && f.over)) fighting = false;
    sidesAfter(sides, f);
    // A rest takes its time for everyone: what lasts no longer than the rest is over with it.
    const rest = l.rest ? (l.rest.lasted ?? REST_MINUTES[l.rest.kind ?? ""] ?? 0) : 0;
    if (rest > 0) {
      for (const g of on) if (g.minutes !== undefined) g.rested = (g.rested ?? 0) + rest;
      // spells/spell-descriptions/true-polymorph: held for its whole hour, "the spell lasts until dispelled". A Long Rest
      // is slept through, and nobody holds a spell asleep.
      if (l.rest?.kind !== "long") on = on.map((g) => (g.endures && g.rested! >= g.minutes! ? lastsOn(g) : g));
      on = on.filter((g) => g.minutes === undefined || (g.rested ?? 0) < g.minutes);
    }
    // "When you finish the rest": one that was broken off was never finished.
    if (l.rest?.kind === "long" && !l.rest.broken) {
      const rests = l.rest.people ?? [];
      // rules-glossary/rules-definitions/exhaustion-condition: "Finishing a Long Rest removes 1 of your Exhaustion levels."
      // A mummy's curse: "its Hit Point maximum doesn't return to normal when finishing a Long Rest".
      const keeps = (id: number): boolean => on.some((g) => g.personId === id && g.curse?.keeps === true);
      on = on.flatMap((g) => (!g.rest || !rests.includes(g.personId) || (g.what === "hp-max" && keeps(g.personId)) ? [g] : g.what === "aged" && (g.amount ?? 1) > 1 ? [{ ...g, amount: g.amount! - 1 }] : []));
    }
    // What something leaves behind as it ends: looked for once the line has ended what it ends.
    const leaving = on.filter((g) => g.after !== undefined);
    // Who stood in which area before the line took anybody out of one: whoever joins them takes their round.
    const was = on;
    // "This benefit expires at the start of your next turn" (the Help action): a turn that is passed over, because
    // whoever helped can take none, is their turn all the same.
    const passed = (f?.skipped ?? []).map((s) => s.personId);
    if (passed.length > 0) on = on.filter((g) => !(g.what === "distracted" && passed.includes(g.by)));
    // Whoever's turn begins, and the companions who act in it.
    const turn = takers(f);
    if (f && turn.length > 0) {
      round = f.type === "start" ? 1 : (f.round ?? round);
      on = on.filter((g) => {
        const whose = g.until === "their-start" || g.until === "their-end" ? g.personId : g.by;
        if (g.until === "fight") return true;
        // Ten rounds on, as the turn of whoever did it comes round; a round later when they are no longer there to have one.
        // Oil that burns: "until the end of the turn 2 rounds from when the oil was lit".
        if (g.rounds !== undefined) {
          if (g.begun || round > g.round + g.rounds) return false;
          if (round === g.round + g.rounds && turn.includes(whose)) g.begun = true;
          return true;
        }
        if (g.until === "minute") return !(round > g.round + MINUTE_ROUNDS || (round === g.round + MINUTE_ROUNDS && turn.includes(whose)));
        if (g.until === "turn") return false;
        if (g.until === "start" || g.until === "their-start") return !turn.includes(whose);
        if (g.begun) return false;
        if (turn.includes(whose)) g.begun = true;
        return true;
      });
      // Whoever is Prone gets up as their own turn begins, as the app has everyone do; unless a spell or a grip holds them down.
      const rise = turn.filter((id) => !pinned(on, id));
      on = on.filter((g) => !(g.what === "prone" && rise.includes(g.personId) && !g.spell && !g.save));
    }
    // A Legendary Action comes "immediately after another creature's turn": what lasted until the end of that one is over
    // (docs/rulebook.md R252), though the next has not begun.
    if (l.legend) on = on.filter((g) => !g.begun && g.until !== "turn");
    // An attack roll uses up what was waiting for it.
    const by = l.attack?.personId ?? l.cast?.personId;
    const struck = l.attack ? [l.attack.targetId] : (l.cast?.results ?? []).filter((r) => r.attack).map((r) => r.targetId);
    if (by !== undefined && struck.length > 0) {
      on = on.filter((g) => {
        if (g.what === "hindered" || g.what === "helped") return g.personId !== by;
        // Basic Poison: a piece of ammunition is gone with its shot, and what is on a blade with the hit that deals it.
        if (g.what === "charged" && g.coat && g.personId === by && l.attack?.name === g.coat.with) {
          if (!g.coat.flies) return !l.attack.hit;
          g.coat = { ...g.coat, left: g.coat.left - 1 };
          return g.coat.left > 0;
        }
        if (g.what === "more") return !(g.personId === by && l.attack?.how === "melee" && l.attack.hit);
        if (g.what === "feinted") return !(g.by === by && struck.includes(g.personId));
        if (g.what === "open" || g.what === "sundered") return !(g.by !== by && struck.includes(g.personId));
        // "the next attack roll by one of your allies against that enemy": an ally's attack roll uses it up, hit or miss.
        if (g.what === "distracted") return !(struck.includes(g.personId) && allied((id) => sides.get(id), by, g.by));
        if (g.what === "marked") return !struck.includes(g.personId);
        return true;
      });
    }
    // A saving throw uses up what was waiting for the next one.
    if (on.some((g) => g.what === "staggered" || g.what === "rattled")) {
      const saved = savedIn(l);
      on = on.filter((g) => !((g.what === "staggered" || g.what === "rattled") && saved.includes(g.personId)));
    }
    if (on.length > 0) {
      const rolled = rolledIn(l);
      const shown = shownIn(l);
      on = on.filter((g) => !(FOR_A_ROLL.has(g.what) && rolled.includes(g.personId)) && !(g.shows && (shown.includes(g.personId) || spoilt(g, l))) && !(g.stirs && stirredIn(l) === g.personId));
    }
    if (l.cast) on = on.filter((g) => !(g.what === "cursed" && g.by === l.cast!.personId && l.cast!.results.some((r) => r.targetId === g.personId && r.save)));
    // What the line ended before it gave anything: damage, a spell let go, whoever did it going down, and what it lifts.
    if (on.length > 0) {
      const hurt = hurtIn(l);
      const letGo = letGoIn(l);
      const fell = downIn(l);
      const down = [...fell, ...(l.gives ?? []).filter((g) => NO_ACTION.has(g.what)).map((g) => g.personId)];
      // Whoever goes halves with what clings to them takes their half of the very blow that brings it down, and only then is it off them.
      const halves = (g: Given): boolean => g.shares === true && fell.includes(g.by) && takenIn(l, g.by).length > 0;
      on = on.filter((g) => !(g.hurt && hurt.includes(g.personId)) && !(g.spell !== undefined && letGo.includes(g.by)) && !(g.bound && down.includes(g.by) && !halves(g)) && !(g.what === "attached" && ((fell.includes(g.by) && !halves(g)) || diesIn(l, g.personId))) && !(l.lifts ?? []).some((x) => lifted(g, x)));
      // "Until you or your allies damage it": whoever did it, or someone on their side of the fight that is on.
      // Damage nobody is named for (set by hand) ends nothing, and neither does their own.
      const dealer = dealtBy(l);
      if (dealer !== undefined && hurt.length > 0) on = on.filter((g) => !(hurt.includes(g.personId) && brokenBy(g, dealer, (id) => sides.get(id))));
      on = on.filter((g) => !fadesIn(g, l, hurt, dealer, (id) => sides.get(id)));
      // spells/spell-descriptions/calm-emotions: "if the target takes damage or witnesses its allies taking damage".
      if (hurt.length > 0) on = on.filter((g) => !(g.what === "indifferent" && hurt.some((id) => allied((x) => sides.get(x), id, g.personId))));
      // Death Ward: "the target instead drops to 1 Hit Point, and the spell ends."
      on = on.filter((g) => !(g.what === "deathward" && wardSpent(l, g.personId)));
      // monsters-a-z/troll: "it grows replacement limbs the next time it regains Hit Points." And monsters-a-z/clay-golem:
      // "it continues to be berserk until it is destroyed or it is no longer Bloodied."
      // monsters-a-z/bearded-devil: "The wound closes after 1 minute, after a spell restores Hit Points to the target".
      if (l.cast && on.some((g) => g.what === "bleeding")) {
        const gained = gainedIn(l);
        on = on.filter((g) => !(g.what === "bleeding" && gained.includes(g.personId)));
      }
      if (on.some((g) => g.what === "limbs" || g.what === "berserk")) {
        const [gained, whole] = [gainedIn(l), wholeIn(l)];
        on = on.filter((g) => !(g.what === "limbs" && gained.includes(g.personId)) && !(g.what === "berserk" && whole.includes(g.personId)));
      }
      // monsters-a-z/incubus: "the target is cursed for 24 hours or until the incubus dies."
      on = on.filter((g) => !(g.mortal && diesIn(l, g.by)));
      // spells/spell-descriptions/true-polymorph: "until the target dies or is destroyed".
      // rules-glossary/rules-definitions/shape-shifting: "You revert to your true form if you die." A mimic's is the blob.
      on = on.filter((g) => !((g.what === "reshaped" || (g.what === "formed" && g.word !== "blob")) && diesIn(l, g.personId)));
      // monsters-a-z/werewolf: "If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf".
      for (const b of blowsOf(l)) if (b.stood?.after.turned) for (const g of on) if (g.personId === b.book?.personId && g.curse?.into) g.turned = true;
      if (l.settled?.days) for (const g of on) if (g.what === l.settled.what && g.personId === l.settled.personId && g.by === l.settled.by) g.days = (g.days ?? 0) + l.settled.days;
      // Warding Bond: "The spell ends if you drop to 0 Hit Points".
      on = on.filter((g) => !(g.what === "bonded" && fell.includes(g.by)));
      for (const g of on) {
        if (halves(g)) g.loose = true;
        const more = owesFor(g, l);
        if (more.length > 0) g.owed = [...(g.owed ?? []), ...more];
        if (l.settled && g.owed && l.settled.what === g.what && l.settled.personId === g.personId && l.settled.by === g.by) g.owed = g.owed.slice(1);
        if (g.what !== "barbed" && !g.frail) continue;
        // Barbs are there for as long as the Temporary Hit Points are, and the blow that took the last of them is answered yet.
        for (const b of blowsOf(l)) if (b.book?.personId === g.personId && b.stood?.after.temp !== undefined) g.bare = b.stood.after.temp === 0;
      }
      on = on.filter((g) => !((((g.what === "barbed" || g.frail) && g.bare) || g.loose) && (g.owed?.length ?? 0) === 0));
      // The oil burns once, and so does what burns whoever touched it: the line that says so is Fire damage as well, and sets off nothing more.
      if (l.settled?.what === "oiled" || l.settled?.what === "stung") on = on.filter((g) => !(g.what === l.settled!.what && g.personId === l.settled!.personId && g.by === l.settled!.by));
      // Dominate: "Whenever the target takes damage, it repeats the save", once for each time.
      const due = l.check?.due;
      for (const g of on) {
        if (g.tries?.when !== "hurt") continue;
        // A song: "whenever it takes damage from a source other than the harpy, the target repeats the save".
        if (dealer === g.by && isSung(on, g)) continue;
        const times = hurt.filter((id) => id === g.personId).length;
        if (times > 0) g.shaken = (g.shaken ?? 0) + times;
        if (due && l.check?.personId === g.personId && due.by === g.by && due.source === g.source) g.shaken = Math.max(0, (g.shaken ?? 0) - 1);
      }
    }
    if (on.some((g) => g.escape !== undefined)) on = on.filter((g) => g.escape === undefined || !parts(l, g.by, g.personId));
    if (on.some((g) => g.what === "attached")) on = on.filter((g) => g.what !== "attached" || !torn(l, g.by, g.personId));
    on = stillInside(on, l);
    // Whoever is in somebody's body is out of it once one of the two has left the fight.
    if (f?.type === "leave" && on.some((g) => g.what === "possessed")) on = on.filter((g) => g.what !== "possessed" || (g.by !== f.personId && g.personId !== f.personId));
    // "When the spell ends": what follows it takes hold as it goes, and lasts by its own rule from here.
    for (const g of leaving) if (!on.includes(g)) on.push(...g.after!.map((a) => ({ ...a, begun: false, round })));
    // The same thing given again by the same person with the same means takes the place of the first.
    {
      for (const g of l.gives ?? []) {
        const adds = g.rest || STAYS.has(g.what) || (g.lasts === true && g.what === "hp-max");
        if (!fighting && !FOR_A_ROLL.has(g.what) && g.what !== "stung" && g.minutes === undefined && !g.lasts && !adds) continue;
        // What only a Long Rest gives back, or only mending, adds up, whoever took it.
        const before = adds ? on.find((x) => x.rest === g.rest && x.what === g.what && x.personId === g.personId && x.ability === g.ability && x.word === g.word && (g.upon === undefined || (x.by === g.by && x.source === g.source))) : undefined;
        if (before) {
          on = on.map((x) => (x === before ? { ...x, by: g.by, source: g.source, amount: (x.amount ?? 0) + (g.amount ?? 0) } : x));
          continue;
        }
        const last = on.filter(
          (x) =>
            x.what === g.what &&
            // Berries of another casting are another ten: only the same casting's count is written anew.
            (g.what !== "berries" || x.since === g.since) &&
            // A torch that stands on the ground is another one than the torch in their hand.
            (g.what !== "glows" || sameLight(x, g)) &&
            // Each weapon they let fall lies there by itself.
            (g.what !== "dropped" || x.word === g.word) &&
            // A Hit Point maximum raised higher by an earlier casting stays beside the new one, and counts while it
            // lasts: "the most potent effect ... from those castings applies while their durations overlap".
            (g.what !== "hp-max" || (x.amount ?? 0) <= (g.amount ?? 0)) &&
            ((x.by === g.by && ((x.personId === g.personId && x.source === g.source) || (g.alone === true && x.alone === true))) || (g.single === true && x.single === true && x.personId === g.personId && x.source === g.source)),
        );
        const joined = g.joins === undefined ? undefined : was.find((x) => (x.what === "within" || x.what === "lays") && x.personId === g.joins && x.by === g.by && x.source === g.source);
        on = on.filter((x) => !last.includes(x) && !bondShared(x, g));
        // The last berry eaten: nothing of that casting is left to hold.
        if (g.what === "berries" && !((g.amount ?? 0) > 0)) continue;
        // What is passed on has only as long as it had left, by the round and by the minutes of rest behind it.
        // A torch taken up off the ground is the one that was set down there.
        const earlier = !g.passed ? undefined : (last.at(-1) ?? (g.what === "glows" ? was.find((x) => x.what === "glows" && x.personId === g.personId && x.source === g.source) : undefined));
        const rested = earlier?.rested;
        on.push({ ...g, begun: g.rounds !== undefined && joined?.begun === true, round: earlier?.round ?? joined?.round ?? round, ...(rested ? { rested } : {}) });
      }
    }
    // Whoever is taken to another plane or shut in a sphere is in nobody's grip, and has nobody in theirs.
    if (on.some((g) => g.escape !== undefined || g.what === "attached")) on = on.filter((g) => (g.escape === undefined && g.what !== "attached") || (!outside(on, g.personId) && !outside(on, g.by)));
    // "While Frightened in this way": what rides on a fright goes with it, however that ended.
    if (on.some((g) => g.what === "one-thing")) on = on.filter((g) => g.what !== "one-thing" || on.some((h) => h.what === "frightened" && h.personId === g.personId && h.by === g.by && h.source === g.source));
    // "While Charmed", "the Frightened target": and with what a spell that rules a mind has ride on one of the two.
    if (on.some((g) => RIDES[g.what] !== undefined)) on = on.filter((g) => RIDES[g.what] === undefined || on.some((h) => h.what === RIDES[g.what] && h.personId === g.personId && h.by === g.by && h.source === g.source));
    // And whoever is no longer frightened by it has their turn back.
    if (on.some((g) => g.what === "commanded" && onlyRuns(g.source))) on = on.filter((g) => g.what !== "commanded" || !onlyRuns(g.source) || on.some((h) => h.what === "panicked" && h.personId === g.personId && h.by === g.by && h.source === g.source));
    if (on.some((g) => g.rides)) on = on.filter((g) => !g.rides || on.some((h) => h.what === "within" && h.personId === g.personId && h.by === g.by && h.source === g.source));
    if (on.some((g) => g.upon)) on = on.filter((g) => !g.upon || on.some((h) => h.what === g.upon && h.personId === g.personId && h.by === g.by && h.source === g.source));
    // "While Poisoned in this way": and so with what rides on a poisoning.
    if (on.some((g) => g.what === "no-action")) on = on.filter((g) => g.what !== "no-action" || on.some((h) => h.what === "poisoned" && h.personId === g.personId && h.by === g.by && h.source === g.source));
  }
  // And by the story's clock as it stands now, which can move within a scene.
  const over = (g: Kept): boolean => {
    const gone = g.minutes !== undefined && hours && g.since ? hours(g.since) : null;
    return gone !== null && gone * 60 > g.minutes!;
  };
  return on.map((g) => (g.endures && over(g) ? lastsOn(g) : g)).filter((g) => !over(g)).map(({ begun: _begun, round: _round, rested: _rested, ...g }) => g);
}

/** A saving throw someone has to make again as their turn ends: what a success lifts, and what a failure puts in its place. */
export interface SaveDue extends SaveMore {
  ability: string;
  dc: number;
  worse?: true;
  by: number;
  source: string;
  what: GivenId[];
  then: Given[];
}

/** What someone has to roll again as their turn ends, one for each thing that did it. */
export function savesDue(on: readonly Given[], personId: number): SaveDue[] {
  const due: SaveDue[] = [];
  for (const g of on) {
    if (!g.save || g.personId !== personId) continue;
    const same = due.find((d) => d.by === g.by && d.source === g.source && d.ability === g.save!.ability && d.dc === g.save!.dc);
    if (same) {
      same.what.push(g.what);
      same.then.push(...(g.then ?? []));
    } else due.push({ ...g.save, by: g.by, source: g.source, what: [g.what], then: [...(g.then ?? [])] });
  }
  return due;
}

/** Two fighters are allies: two people on one side of the fight that is on. Nobody is their own ally. */
export const allied = (sideOf: (id: number) => string | undefined, a: number, b: number): boolean => a !== b && sideOf(a) !== undefined && sideOf(a) === sideOf(b);

/**
 * The Help action that waits for this attack roll, or nothing: somebody distracted the target, and the attacker is an
 * ally of theirs. "giving Advantage to the next attack roll by one of your allies against that enemy"
 * (rules-glossary/rules-definitions/help-action).
 */
export const lastingHelp = (on: readonly Given[], by: number, target: number, sideOf: (id: number) => string | undefined): Given | undefined =>
  on.find((g) => g.what === "distracted" && g.personId === target && allied(sideOf, by, g.by));

/**
 * Whether their Bonus Action takes the Dash action now: Expeditious Retreat is on them. "until the spell ends, you can
 * take that action again as a Bonus Action" (spells/spell-descriptions/expeditious-retreat).
 */
export const lastingSprint = (on: readonly Given[], personId: number): boolean => on.some((g) => g.what === "sprints" && g.personId === personId);

/** Whose senses somebody perceives through now, as well as their own: Gaze of Two Minds. */
export const gazedBy = (on: readonly Given[], by: number): Given | undefined => on.find((g) => g.what === "gazed" && g.by === by);
/** "if the two of you are within 60 feet of each other" (classes/warlock/eldritch-invocation-options/gaze-of-two-minds). */
export const GAZE_FEET = 60;

/** What of it an attack roll gains or loses, each with why. */
export function lastingLean(on: readonly Given[], by: number, target: number, targetName: string): { better: string[]; worse: string[] } {
  const better: string[] = [];
  const worse: string[] = [];
  for (const g of on) {
    if (g.what === "helped" && g.personId === by) better.push(`${g.source}: Advantage.`);
    if (g.what === "open" && g.personId === target && g.by !== by) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "bold" && g.personId === by) better.push(`${g.source}: Advantage.`);
    if (g.what === "exposed" && g.personId === target) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "sworn" && g.personId === target && g.by === by) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "marked" && g.personId === target) better.push(`${g.source}: Advantage on the next attack against ${targetName}.`);
    if (g.what === "feinted" && g.personId === target && g.by === by) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "lit" && g.personId === target) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "hallowed" && g.personId === target) worse.push(`${g.source}: Disadvantage against ${targetName}.`);
    if (g.what === "blurred" && g.personId === target) worse.push(`${g.source}: Disadvantage against ${targetName}.`);
    if (g.what === "hindered" && g.personId === by) worse.push(`${g.source}: Disadvantage.`);
    if (g.what === "maimed" && g.personId === by) worse.push(`${g.source}: Disadvantage.`);
    if (g.what === "scorched" && g.personId === by) worse.push(scorchedWhy(g.source));
    if (g.what === "dances" && g.personId === by) worse.push(`${g.source}: Disadvantage.`);
    if (g.what === "awed" && g.personId === by && g.by === target) worse.push(`${g.source}: Disadvantage against ${targetName}.`);
    if (g.what === "goaded" && g.personId === by && g.by !== target) worse.push(`${g.source}: Disadvantage against anyone but whoever goaded them.`);
  }
  return { better, worse };
}

/**
 * What a blow left on someone for the next attack roll against them by somebody else: the number that roll gains, and
 * why. One at most: "An attack roll can gain only one Sundering Blow bonus"
 * (classes/barbarian/barbarian-class-features/level-13-improved-brutal-strike).
 */
export function lastingPlus(on: readonly Given[], by: number, target: number, targetName: string): { amount: number; why: string } | null {
  const g = on.find((x) => x.what === "sundered" && x.personId === target && x.by !== by);
  return g ? { amount: g.amount ?? 0, why: `${g.source}: +${g.amount ?? 0} on the next attack roll against ${targetName}.` } : null;
}

/** What of it helps or hinders someone's saving throws, each with why. `caster`: whose spell it is against, when it is one. */
export const lastingSaves = (on: readonly Given[], personId: number, caster?: number, ability?: string, spell = caster !== undefined): { better: string[]; worse: string[] } => ({
  better: [
    ...(spell ? [...new Set(on.filter((g) => g.what === "proofed" && g.personId === personId).map((g) => `${g.source}: Advantage against spells.`))] : []),
    ...on.filter((g) => g.what === "steeled" && g.personId === personId).map((g) => `${g.source}: Advantage.`),
    // Holy Aura: "creatures of your choice have Advantage on all saving throws". Beacon of Hope: "Advantage on Wisdom saving throws".
    ...[...new Set(on.filter((g) => g.personId === personId && (g.what === "hallowed" || (g.what === "hopeful" && ability === "wis"))).map((g) => `${g.source}: Advantage.`))],
    // spells/spell-descriptions/haste: "it has Advantage on Dexterity saving throws". The same spell twice says it once.
    ...[...new Set(on.filter((g) => g.what === "hasted" && g.personId === personId && ability === "dex").map((g) => g.source))].map((source) => `${source}: Advantage on Dexterity saving throws.`),
  ],
  worse: on
    .filter((g) => g.personId === personId && ((g.what === "cursed" && g.by === caster) || (g.what === "jinxed" && g.ability === ability) || (g.what === "dances" && ability === "dex") || g.what === "staggered"))
    .map((g) => (g.what === "staggered" ? `${g.source}: Disadvantage on their next saving throw.` : `${g.source}: Disadvantage.`)),
});
/** "Bludgeoning, Piercing and Slashing". */
const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const conditionName = (key: string): string => (key ? `${key[0]!.toUpperCase()}${key.slice(1)}` : "");
/** "Aberrations, Celestials, Fey or Undead": the kinds of creature, in the plural as the book writes them. */
const kindsListed = (kinds: readonly string[]): string => {
  const each = kinds.map((k) => (/^(Fey|Undead)$/.test(k) ? k : `${k}s`));
  return each.length <= 1 ? (each[0] ?? "creatures of some kinds") : `${each.slice(0, -1).join(", ")} or ${each.at(-1)}`;
};

/**
 * The damage types something left on someone gives them Resistance to, each once. "Multiple instances of Resistance
 * or Vulnerability that affect the same damage type count as only one instance"
 * (playing-the-game/damage-and-healing/resistance-and-vulnerability/no-stacking).
 */
export const lastingResists = (on: readonly Given[], personId: number): string[] => [
  ...new Set(on.filter((g) => g.personId === personId).flatMap((g) => (g.what === "resists" ? (g.kinds ?? []) : g.what === "bonded" ? DAMAGE_TYPES : []))),
  // "the cloaker halves the damage it takes (round down)": whoever it clings to takes the other half (docs/rulebook.md R222).
  ...(on.some((g) => g.shares && !g.loose && g.by === personId) ? DAMAGE_TYPES : []),
];

/**
 * Why a saving throw of theirs to avoid or end these conditions has Advantage from what was left on them, each
 * source once.
 */
export const lastingBraced = (on: readonly Given[], personId: number, against: readonly string[]): string[] => [
  ...new Set(
    on
      .filter((g) => g.what === "braced" && g.personId === personId && g.against !== undefined && against.includes(g.against))
      .map((g) => `${g.source}: Advantage on a saving throw to avoid or end the ${conditionName(g.against!)} condition.`),
  ),
];

/**
 * Why an ability check of theirs with this ability has Advantage from what was left on them (Enhance Ability), each
 * source once. Initiative is such a check, made with Dexterity (src/shared/rulebook-fight.ts).
 */
export const lastingEnhanced = (on: readonly Given[], personId: number, ability: string): string[] => [
  ...new Set(on.filter((g) => g.what === "enhanced" && g.personId === personId && (g.ability === ability || g.ability === "any")).map((g) => `${g.source}: Advantage on ${ABILITY_WORDS[ability] ?? ability} checks.`)),
];

/** Why, by what left it on them: red-hot metal they hold on to, or a spell that says it plainly (Phantasmal Killer). */
const scorchedWhy = (source: string): string => (source === "Heat Metal" ? `${source}: Disadvantage while they keep hold of red-hot metal.` : `${source}: Disadvantage.`);
/** Why their ability checks have Disadvantage, each source once: "it has Disadvantage on attack rolls and ability checks" (spells/spell-descriptions/heat-metal). */
export const lastingScorched = (on: readonly Given[], personId: number): string[] => [
  ...new Set(on.filter((g) => g.what === "scorched" && g.personId === personId).map((g) => scorchedWhy(g.source))),
];

/** What protects somebody against a creature of one kind now (Protection from Evil and Good), or nothing: of a kind the app does not know, nothing. */
export const lastingGuard = (on: readonly Given[], personId: number, kind: string | undefined): Given | undefined =>
  kind === undefined ? undefined : on.find((g) => g.what === "guarded" && g.personId === personId && (g.kinds ?? []).includes(kind));
/** And what has the attack rolls of such a creature against them at Disadvantage: that, or Dispel Evil and Good, which keeps off nothing else. */
export const lastingShuns = (on: readonly Given[], personId: number, kind: string | undefined): Given | undefined =>
  lastingGuard(on, personId, kind) ?? (kind === undefined ? undefined : on.find((g) => g.what === "shunned" && g.personId === personId && (g.kinds ?? []).includes(kind)));

/** spells/spell-descriptions/protection-from-evil-and-good: "The target also can't be possessed by or gain the Charmed or Frightened conditions from them." */
export const GUARD_OFF: readonly string[] = ["charmed", "frightened"];
/** And all that Protection from Evil and Good keeps off them: Calm Emotions is for the two alone. */
export const GUARDED_OFF: readonly string[] = [...GUARD_OFF, "possessed"];

/** Why an attack roll against them by such a creature has Disadvantage. */
export const guardLean = (source: string, targetName: string, aKind: string): string => `${source}: Disadvantage against ${targetName} for ${aKind}.`;

/**
 * Why a new saving throw of theirs has Advantage: "If the target is already possessed, Charmed, or Frightened by such
 * a creature, the target has Advantage on any new saving throw against the relevant effect." `kindOf` says what kind
 * of creature somebody is; `label` is what the saving throw is asked for by, which is the name of what did it, and
 * `by` who did it, where the roll knows.
 */
export function lastingGuardSave(on: readonly Given[], personId: number, label: string, kindOf: (personId: number) => string | undefined, by?: number): string[] {
  const out: string[] = [];
  for (const g of on) {
    if (g.personId !== personId || !GUARD_OFF.includes(g.what) || g.source !== label || (by !== undefined && g.by !== by)) continue;
    const guard = lastingGuard(on, personId, kindOf(g.by));
    const why = guard ? `${guard.source}: Advantage on a new saving throw against what left them ${conditionName(g.what)}.` : "";
    if (why && !out.includes(why)) out.push(why);
  }
  return out;
}

/** What a saving throw of theirs loses outright, and why. spells/spell-descriptions/slow: "it takes a −2 penalty to AC and Dexterity saving throws". */
export function lastingPenalty(on: readonly Given[], personId: number, ability: string): { amount: number; why: string } | null {
  const g = ability === "dex" ? on.find((x) => x.what === "slowed" && x.personId === personId) : undefined;
  return g ? { amount: -SLOWED_SAVE, why: `${g.source}: ${SLOWED_SAVE} less on a Dexterity saving throw.` } : null;
}
/** What Slow takes off a Dexterity saving throw. The same spell cast twice takes it off once. */
export const SLOWED_SAVE = 2;

/** spells/spell-descriptions/ray-of-enfeeblement: "it also subtracts 1d8 from all its damage rolls". */
export const ENFEEBLED_DIE = 8;
/**
 * What enfeebles someone, if anything does. One at most: "the effects of the same spell cast multiple times don't
 * combine" (spells/casting-spells/effects/combining-spell-effects).
 */
export const lastingFeeble = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "enfeebled" && g.personId === personId);
/** Why a roll of theirs made with Strength has Disadvantage. */
export const feebleRollWhy = (source: string): string => `${source}: Disadvantage on a roll made with Strength.`;
/** The die that comes off their damage rolls: the spell's own, or the one a Gold Dragon's Weakening Breath names. */
export const feebleDie = (g: Pick<Given, "dice">): number => g.dice?.sides ?? ENFEEBLED_DIE;
/** Why their damage roll came to less, with that die as it fell. */
export const feebleDamageWhy = (g: Pick<Given, "source" | "dice">, off: number): string => `${g.source}: 1d${feebleDie(g)} off the damage roll, a ${off}.`;

/** What a roll is, for the dice something left on somebody takes off it. `target`: who an attack roll is against. */
export interface DiceFor {
  kind: "attack" | "save" | "check" | "hold";
  target?: number;
}
/** The dice other than d4s of Bless and Bane that come off a roll of theirs, once for each spell. */
export function lastingLess(on: readonly Given[], personId: number, roll: DiceFor): { source: string; count: number; sides: number }[] {
  const save = roll.kind === "save" || roll.kind === "hold";
  const mine = on.filter(
    (g) => g.dice && ((g.what === "fended" && roll.kind === "attack" && g.personId === roll.target) || (g.personId === personId && ((g.what === "rattled" && save) || (g.what === "muddled" && roll.kind !== "save" && !(roll.kind === "hold" && g.word === "checks"))))),
  );
  return mine.filter((g, i) => mine.findIndex((x) => x.source === g.source) === i).map((g) => ({ source: g.source, count: g.dice!.count, sides: g.dice!.sides }));
}

/** Why a saving throw of theirs to keep Concentration has Disadvantage, once for each thing that has it so. */
export const unsettledWhy = (on: readonly Given[], personId: number): string[] => [...new Set(on.filter((g) => g.what === "unsettled" && g.personId === personId).map((g) => `${g.source}: Disadvantage on saving throws to keep Concentration.`))];

/** What an attack of theirs deals more, once for each spell: with a weapon or an Unarmed Strike, by hand, or with one weapon. */
export function lastingCharge(on: readonly Given[], personId: number, attack: { how: string; weapon?: string; unarmed: boolean }): { source: string; count: number; sides: number; kind: string }[] {
  const fits = (word: string | undefined): boolean => (word === "strikes" ? attack.weapon !== undefined || attack.unarmed : word === "melee" ? attack.how === "melee" : word !== undefined && word === attack.weapon);
  const mine = on.filter((g) => g.what === "charged" && g.personId === personId && g.dice && fits(g.word));
  return mine.filter((g, i) => mine.findIndex((x) => x.source === g.source) === i).map((g) => ({ source: g.source, count: g.dice!.count, sides: g.dice!.sides, kind: g.kinds?.[0] ?? "" }));
}
export const chargeWhy = (c: { source: string; count: number; sides: number; kind: string }): string => `${c.source}: ${c.count}d${c.sides} ${c.kind} damage more.`;

/** The d4s someone adds to an attack roll or a saving throw, and those they take off, each by the name of what gave it. */
export function lastingDice(on: readonly Given[], personId: number): { adds: string[]; takes: string[] } {
  const mine = on.filter((g) => g.personId === personId);
  // "If two Clerics cast Bless on the same target, that target gains the spell's benefit only once" (spells/casting-spells/effects/combining-spell-effects).
  const names = (what: GivenId): string[] => [...new Set(mine.filter((g) => g.what === what).map((g) => g.source))];
  return { adds: names("blessed"), takes: names("baned") };
}

/** The conditions someone has from it. */
export const lastingConditions = (on: readonly Given[], personId: number): GivenCondition[] => [
  ...new Set(on.filter((g) => g.personId === personId).flatMap((g) => GIVEN_CONDITIONS.filter((c) => c === g.what))),
];
/** What keeps somebody from regaining Hit Points, by its name, or nothing. `sunk`: they are under water, where one curse lets them. */
export const unhealedBy = (on: readonly Given[], personId: number, sunk = false): string | undefined => on.find((g) => (g.what === "unhealed" || g.curse?.shuts === true || (g.curse?.dries !== undefined && !sunk)) && g.personId === personId)?.source;
/** How much lower their scores are than their sheet has them, by ability, until a Long Rest. */
export function drainedOf(on: readonly Given[], personId: number): Readonly<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const g of on) if (g.what === "drained" && g.personId === personId && g.ability) out[g.ability] = (out[g.ability] ?? 0) + Math.max(0, -(g.amount ?? 0));
  return out;
}
/** How much more, or less, Armor Class or Speed someone has from it, or how much higher a Hit Point maximum. */
export function lastingAmount(on: readonly Given[], personId: number, what: "ac" | "speed" | "hp-max"): number {
  const mine = on.filter((g) => g.what === what && g.personId === personId);
  // "The effects of the same spell cast multiple times don't combine. Instead, the most potent effect ... applies".
  const spells = new Map<string, number>();
  // spells/spell-descriptions/freedom-of-movement: "spells and other magical effects can neither reduce the target's Speed".
  const free = what === "speed" && unboundOf(on, personId) !== undefined;
  for (const g of mine.filter((x) => x.cast)) {
    const amount = g.amount ?? 0;
    if (free && amount < 0) continue;
    if (Math.abs(amount) >= Math.abs(spells.get(g.source) ?? 0)) spells.set(g.source, amount);
  }
  return mine.filter((g) => !g.cast).reduce((n, g) => n + (g.amount ?? 0), 0) + [...spells.values()].reduce((n, x) => n + x, 0) + (what === "ac" && bondOf(on, personId) ? BOND_PLUS : 0);
}

/** The highest base Armor Class, before their Dexterity modifier, that something left gives them with no armor on; 0 with none. */
export const lastingBase = (on: readonly Given[], personId: number): number => on.reduce((n, g) => (g.what === "ac-base" && g.personId === personId ? Math.max(n, g.amount ?? 0) : n), 0);
/** How a base Armor Class came about: "13 + 3 for Dexterity". */
export const baseSum = (amount: number, dex: number): string => `${amount} ${dex < 0 ? "-" : "+"} ${Math.abs(dex)} for Dexterity`;
/** The least their Armor Class can be, whatever else it comes to; 0 with none. */
export const lastingLeast = (on: readonly Given[], personId: number): number => on.reduce((n, g) => (g.what === "ac-least" && g.personId === personId ? Math.max(n, g.amount ?? 0) : n), 0);

const ABILITY_WORDS: Readonly<Record<string, string>> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const WORDS: Readonly<Record<Exclude<GivenId, GivenCondition>, (g: Given) => string>> = {
  ac: (g) => ((g.amount ?? 0) < 0 ? `${g.who} has ${-(g.amount ?? 0)} less Armor Class` : `${g.who} has ${g.amount} more Armor Class`),
  speed: (g) => ((g.amount ?? 0) <= -200 ? `${g.who} cannot move` : (g.amount ?? 0) < 0 ? `${g.who} has ${-(g.amount ?? 0)} feet less Speed` : `${g.who} has ${g.amount} feet more Speed`),
  goaded: (g) => `${g.who} has Disadvantage on attacks against anyone but whoever goaded them`,
  open: (g) => `the next attack by somebody else against ${g.who} has Advantage`,
  feinted: (g) => `the next attack against ${g.who} by whoever feinted has Advantage`,
  more: (g) => `${g.who}'s next melee attack that hits deals more damage`,
  hindered: (g) => `${g.who}'s next attack has Disadvantage`,
  helped: (g) => `${g.who}'s next attack has Advantage`,
  "no-reaction": (g) => `${g.who} can take no Reaction`,
  "no-action": (g) => `${g.who} can take no action and no Bonus Action`,
  bold: (g) => `${g.who} has Advantage on attacks`,
  steeled: (g) => `${g.who} has Advantage on saving throws`,
  exposed: (g) => `attacks against ${g.who} have Advantage`,
  cursed: (g) => `${g.who}'s next saving throw against a spell of whoever did it has Disadvantage`,
  sworn: (g) => `whoever swore it has Advantage on attacks against ${g.who}`,
  marked: (g) => `the next attack against ${g.who} has Advantage`,
  addled: (g) => `${g.who} can make no Opportunity Attack`,
  blessed: (g) => `${g.who} adds 1d4 to their attack rolls and saving throws`,
  baned: (g) => `${g.who} takes 1d4 off their attack rolls and saving throws`,
  lit: (g) => `attack rolls against ${g.who} have Advantage`,
  blurred: (g) => `attack rolls against ${g.who} have Disadvantage`,
  glows: (g) => glowsWords(g),
  darksight: (g) => `${g.who} has Darkvision with a range of ${g.amount ?? 0} feet`,
  awed: (g) => `${g.who} has Disadvantage on attacks against whoever did it`,
  jinxed: (g) => `${g.who} has Disadvantage on ${ABILITY_WORDS[g.ability ?? ""] ?? "some"} saving throws`,
  foretold: (g) => `the die of ${g.who}'s next roll is a ${g.amount}`,
  evened: (g) => `${g.who}'s next roll has neither Advantage nor Disadvantage`,
  favored: (g) => `${g.who}'s attacks with weapons deal 1d4 Radiant damage more`,
  cudgel: (g) => `${g.who}'s Club or Quarterstaff strikes with their spellcasting ability, for a bigger die`,
  staggered: (g) => `${g.who}'s next saving throw has Disadvantage`,
  sundered: (g) => `the next attack roll by somebody else against ${g.who} gains +${g.amount ?? 0}`,
  numbed: (g) => `${g.who} can take no Bonus Action, and moves or takes an action on their turn, not both`,
  "one-thing": (g) => `${g.who} can do only one thing on their turn (move, take an action or take a Bonus Action)`,
  slowed: (g) => `${g.who} takes ${SLOWED_SAVE} off Dexterity saving throws, takes an action or a Bonus Action on their turn and not both, makes one attack with an Attack action, and fails one time in four at a spell that needs gestures`,
  hasted: (g) => `${g.who} has Advantage on Dexterity saving throws, twice their Speed and one action more on their turn, and loses their next turn when it ends`,
  "ac-base": (g) => `${g.who}, wearing no armor, has a base Armor Class of ${g.dex === undefined ? `${g.amount ?? 0} plus their Dexterity modifier` : `${(g.amount ?? 0) + g.dex} (${baseSum(g.amount ?? 0, g.dex)})`}`,
  "ac-least": (g) => `${g.who} has an Armor Class of at least ${g.amount ?? 0}`,
  duplicates: (g) => `${g.who} has ${g.amount ?? 0} illusory duplicate${g.amount === 1 ? "" : "s"} (an attack roll that hits them throws a d6 for each, and on a 3 or higher a duplicate is hit instead and is destroyed)`,
  commanded: (g) => commandWords(g.who, g.word, g.until !== "turn", g.source),
  enfeebled: (g) => `${g.who} has Disadvantage on attack rolls, checks and saving throws made with Strength, and takes 1d${feebleDie(g)} off every damage roll`,
  either: (g) => `${g.who} takes an action or a Bonus Action on their turn, and not both`,
  unmoved: (g) => `${g.who} has withstood ${g.source}, and it does nothing to them for a day`,
  within: (g) => `${g.who} stands ${inArea(g.source)}`,
  emanates: (g) => `${g.who} has ${areaOf(g.source)} around them`,
  lays: (g) => `${spillOf(g.source) ? `${g.who}'s ${areaOf(g.source).replace(/^the /, "")}` : `${areaOf(g.source)} of ${g.who}'s casting`} ${/s$/.test(areaOf(g.source)) ? "lie" : "lies"} on the map`,
  resists: (g) => `${g.who} has Resistance to ${listed(g.kinds ?? []) || "one type of"} damage`,
  braced: (g) => `${g.who} has Advantage on saving throws to avoid or end the ${conditionName(g.against ?? "")} condition`,
  seared: (g) => `${g.source}'s fire is on ${g.who}`,
  distracted: (g) => `${g.who} is distracted: the next attack roll against them by an ally of whoever did it has Advantage`,
  formed: (g) => `${g.who} has the shape of ${g.as ?? "something else"}`,
  gazed: (g) => `somebody perceives through ${g.who}'s senses`,
  sprints: (g) => `${g.who} can take the Dash action as a Bonus Action`,
  enhanced: (g) => (g.ability === "any" ? `${g.who} has Advantage on ability checks` : `${g.who} has Advantage on ${ABILITY_WORDS[g.ability ?? ""] ?? "some"} checks`),
  phantasm: (g) => `${g.who} believes in the illusion of ${g.source}, which can deal them 2d8 Psychic damage on each turn of its caster's`,
  dances: (g) => `${g.who} dances on the spot, with Disadvantage on attack rolls and Dexterity saving throws`,
  flies: (g) => `${g.who} has a Fly Speed of ${g.amount ?? 0} feet`,
  aloft: (g) => ((g.amount ?? 0) > 0 ? `${g.who} is ${g.amount} feet up in the air` : `${g.who} is on the ground`),
  ruled: (g) => `${g.who} does as whoever rules them says${g.word === "stay" ? ", and stands still" : g.word === "leave" ? ", and goes away" : ", and fights on their side"}`,
  swayed: (g) => `${g.who} follows a suggestion${g.word ? `: ${g.word[0]!.toLowerCase()}${g.word.slice(1)}` : ""}`,
  driven: (g) => `${g.who} goes ${g.word === "toward" ? "toward" : "away from"} whoever compels them as their next turn begins`,
  lured: (g) => `${g.who} walks toward whoever sings on each of their turns, by the shortest way, until they are within 5 feet`,
  confused: (g) => `${g.who} can take no Bonus Action, and throws a d10 as each of their turns begins for what they do in it`,
  panicked: (g) => `${g.who} runs from whoever did it in each of their turns, with the Dash action`,
  calmed: (g) => `${g.who} cannot be Charmed or Frightened, and what is on them already does nothing`,
  indifferent: (g) => `${g.who} leaves the side of whoever did it alone`,
  dulled: (g) => `${g.who} has Disadvantage on ${ABILITY_WORDS[g.ability ?? ""] ?? "some"} checks`,
  dithers: (g) => `${g.who} makes a ${ABILITY_WORDS[g.tries?.ability ?? "wis"] ?? "Wisdom"} saving throw as each of their turns begins, and does no more than guard themselves in a turn when it fails`,
  cowed: (g) => `${g.who} does no more than guard themselves (the Dodge action)`,
  withered: (g) => `${g.who} takes 1d8 Necrotic damage more whenever whoever did it damages them with an attack roll or a spell`,
  enlarged: (g) => `${g.who} is one size larger, with Advantage on Strength checks and saving throws and 1d4 more damage with each attack that hits`,
  reduced: (g) => `${g.who} is one size smaller, with Disadvantage on Strength checks and saving throws and 1d4 less damage with each attack that hits`,
  deathward: (g) => `the next blow that would bring ${g.who} down leaves them 1 Hit Point`,
  bonded: (g) => `${g.who} has +${BOND_PLUS} to Armor Class and saving throws and Resistance to all damage, and whoever did it takes the damage they take`,
  flames: (g) => `flames burn whoever hits ${g.who} by hand for 2d8 ${shieldBurns(g.word ?? "")} damage`,
  hallowed: (g) => `${g.who} has Advantage on saving throws, attack rolls against them have Disadvantage, and a Fiend or an Undead that hits them by hand can be Blinded`,
  unbound: (g) => `nothing slows ${g.who}: no Difficult Terrain and no spell, and none leaves them Paralyzed or Restrained`,
  hopeful: (g) => `${g.who} has Advantage on Wisdom and Death Saving Throws, and all healing restores the most it can`,
  gone: (g) => `${g.who} is ${whereGone(g)}`,
  enclosed: (g) => `${g.who} is shut in a sphere that nothing passes through`,
  fended: (g) => `attack rolls against ${g.who} are ${diceOf(g)} less`,
  rattled: (g) => `${g.who}'s next saving throw is ${diceOf(g)} less`,
  muddled: (g) => `${g.who}'s attack rolls${g.word === "checks" ? " and ability checks" : ", ability checks and saving throws to keep Concentration"} are ${diceOf(g)} less`,
  unsettled: (g) => `${g.who} has Disadvantage on saving throws to keep Concentration`,
  aged: (g) => `${g.who} has ${(g.amount ?? 1) > 1 ? `${g.amount} levels` : "a level"} of Exhaustion more`,
  charged: (g) => `${g.who}'s ${g.word === "strikes" ? "attacks with weapons and Unarmed Strikes deal" : g.word === "melee" ? "melee attacks deal" : `${g.word ?? "weapon"} deals`} ${diceOf(g)} ${g.kinds?.[0] ?? ""} damage more${!g.coat ? "" : g.coat.flies ? `, for ${g.coat.left} ${g.coat.left === 1 ? "shot" : "shots"}` : " on the next hit"}`,
  barbed: (g) => `whoever hits ${g.who} with a melee attack takes ${g.amount ?? 0} ${g.kinds?.[0] ?? ""} damage while ${g.who} has Temporary Hit Points`,
  proofed: (g) => `${g.who} has Advantage on saving throws against spells, and takes no damage where a success would leave half`,
  hushed: (g) => `${g.who} casts no spell with a Verbal component`,
  blinks: (g) => `${g.who} may vanish into the Ethereal Plane as each of their turns ends`,
  falls: (g) => `${g.who} falls ${g.amount ?? 0} feet`,
  dropped: (g) => `${g.who}'s ${g.word ?? "weapon"} lies on the ground where they let go of it`,
  heated: (g) => ((g.amount ?? 0) > 0 ? `${g.who}'s ${g.word ?? "metal"} glows red-hot` : `${g.who}'s ${g.word ?? "weapon"} lies on the ground, red-hot`),
  maimed: (g) => `${g.who} has Disadvantage on attack rolls`,
  scorched: (g) => `${g.who} has Disadvantage on attack rolls and ability checks`,
  "hp-max": (g) => `${g.who}'s Hit Point maximum is ${Math.abs(g.amount ?? 0)} ${(g.amount ?? 0) < 0 ? "lower" : "higher"}`,
  unhealed: (g) => `${g.who} cannot regain Hit Points`,
  bleeding: (g) => `${g.who} bleeds as each of their turns begins${g.starts ? `, for ${g.starts.count}d${g.starts.sides} Hit Points` : ""}, until a spell heals them or the wound is stanched`,
  burning: (g) => `${g.who} is on fire, and can put it out with an action, going to the ground`,
  oiled: (g) => `${g.who} is covered in oil, and the next Fire damage they take does 5 more`,
  attached: (g) => `something clings to ${g.who} and goes where they go`,
  swallowed: (g) => `${g.who} has been ${g.breaks !== undefined ? "engulfed" : "swallowed whole"}, and nothing outside gets to them`,
  possessed: (g) => `${g.as ?? "somebody"} is inside ${g.who} and has their body`,
  swept: (g) => `${g.who} is in the space of whoever holds them, and goes where that one goes`,
  choking: (g) => `${g.who} cannot breathe, and takes a level of Exhaustion as each of their turns ends${g.amount ? ` (${g.amount} so far)` : ""}`,
  breath: (g) => `${g.who} holds their breath, which lasts to the end of round ${g.amount ?? 0}`,
  breathes: (g) => `${g.who} breathes under water`,
  altered: (g) => (g.word === AQUATIC ? `${g.who} breathes under water and swims as fast as they walk` : g.word === LOOKS ? `${g.who} looks like somebody else` : `${g.who} has ${(g.word ?? "claws").toLowerCase()} to strike with`),
  trueform: (g) => `${g.who} cannot shape-shift`,
  reshaped: (g) => `${g.who} is ${/^[aeiou]/i.test(g.word ?? "") ? "an" : "a"} ${g.word ?? "something else"}`,
  eaten: (g) => (allEaten(g) ? `nothing is left of ${g.who}'s ${g.word}` : `${g.who}'s ${g.word} gives ${eatenTo(g.word ?? "", g.amount ?? 0).by} less to ${armorNamed(g.word ?? "") ? "their Armor Class" : "its attack rolls"}`),
  split: (g) => `${g.who} came apart, and is ${(g.amount ?? 1) > 1 ? `${g.amount} sizes` : "one size"} smaller`,
  limbs: (g) => `${g.who} is short of ${(g.amount ?? 1) > 1 ? `${g.amount} limbs` : "a limb"}, with a level of Exhaustion for ${(g.amount ?? 1) > 1 ? "each" : "it"}`,
  heads: (g) => `${g.who} has ${headCount(g.amount ?? 1)} head${g.amount === 1 ? "" : "s"}`,
  berserk: (g) => `${g.who} is berserk, and goes for the nearest creature they can see`,
  accursed: (g) => (g.turned && g.curse?.into ? `${g.who} is ${/^[aeiou]/i.test(g.curse.into.name) ? "an" : "a"} ${g.curse.into.name} now, and the app plays them` : `${g.who} is cursed${g.curse ? `: ${curseDoes(g.curse)}` : ""}`),
  stung: (g) => `${g.who} is burned for ${diceOf(g)} ${g.kinds?.[0] ?? ""} damage`,
  drained: (g) => `${g.who}'s ${ABILITY_WORDS[g.ability ?? ""] ?? ""} is ${Math.abs(g.amount ?? 0)} lower`,
  berries: (g) => `${g.who} holds ${g.amount ?? 0} ${g.amount === 1 ? "berry" : "berries"} (eating one takes a Bonus Action and restores 1 Hit Point)`,
  honed: (g) => `${g.who}'s ${g.word ?? "weapon"} is a magic weapon, with +${g.amount ?? 1} to its attack rolls and damage rolls`,
  guarded: (g) => `${g.who} is protected against ${kindsListed(g.kinds ?? [])}: their attack rolls against ${g.who} have Disadvantage, and they cannot leave ${g.who} Charmed or Frightened`,
  shunned: (g) => `attack rolls of ${kindsListed(g.kinds ?? [])} against ${g.who} have Disadvantage`,
  warded: (g) => `${g.who} is warded (an attack roll or a damaging spell aimed at them first takes a Wisdom saving throw against ${g.amount ? g.amount : "the caster's spell save DC"}, or it goes to somebody else or is lost)`,
};
/** Acid or rust has had all of it: no spell mends what is not there. */
export const allEaten = (g: Pick<Given, "what" | "word" | "amount">): boolean => g.what === "eaten" && eatenTo(g.word ?? "", g.amount ?? 0).gone;
const diceOf = (g: Given): string => `${g.dice?.count ?? 1}d${g.dice?.sides ?? 4}`;
const UNTIL_WORDS: Readonly<Record<Until, string>> = {
  turn: "until this turn ends",
  start: "until the next turn of whoever did it begins",
  end: "until the next turn of whoever did it ends",
  "their-start": "until their next turn begins",
  "their-end": "until their next turn ends",
  minute: "for a minute",
  fight: "while the fight lasts",
};
/** One thing given, as a sentence for the player's screen. */
export function givenWords(g: Given): string {
  // A rope, a chain or manacles: two ways out of their own, and one more by somebody else (docs/rulebook.md R270).
  const bond = bondOn(g);
  if (bond) return g.breaks === undefined ? `${g.who} is Restrained as well: what ${bond.is} are on will not move.` : bondStands(bond, g.who, g.what === "restrained");
  const condition = GIVEN_CONDITIONS.find((c) => c === g.what);
  const what = condition ? `${g.who} is ${condition[0]!.toUpperCase()}${condition.slice(1)}` : WORDS[g.what as Exclude<GivenId, GivenCondition>](g);
  const ends = [
    g.fades === "any" ? "until whoever did it attacks, does damage or asks somebody for a saving throw" : g.fades ? "until whoever did it turns on somebody else, or an ally of theirs damages them" : "",
    g.near !== undefined ? `within ${g.near} feet of whoever did it` : "",
    g.rides ? `while they are in ${areaOf(g.source)}` : "",
    g.shows ? "until they attack, do damage or cast a spell" : "",
    g.stirs ? "until they take an action, a Bonus Action or a Reaction" : "",
    g.hurt ? "until they take damage" : "",
    g.hides ? "until a turn of theirs ends out of sight of whoever did it" : "",
    g.allies ? "until whoever did it or someone on their side damages them" : "",
    g.spell ? `while ${g.spell} is held` : "",
    g.tries && g.tries.when !== "start" ? `with a ${ABILITY_WORDS[g.tries.ability] ?? ""} saving throw to end it ${g.tries.when === "hurt" ? "whenever they take damage" : g.tries.when === "unseen" ? "whenever a turn of theirs ends out of sight of whoever did it" : "each time it has made them move"}` : "",
    g.save
      ? g.save.thrice
        ? "with a saving throw as each of their turns ends, of which three that succeed end it"
        : `with a saving throw to end it as each of their turns ends${g.save.wounds ? `, and ${g.save.wounds.count}d${g.save.wounds.sides} ${g.save.wounds.kind} damage on a failed one` : ""}`
      : "",
    g.banishes ? `with a ${ABILITY_WORDS[g.banishes.ability] ?? ""} saving throw as the next turn of whoever did it begins, which ends it, and sends them to another plane if it fails` : "",
    g.saps ? `taking ${hurtsDice(g.saps)} ${g.saps.kind} damage as each turn of whoever did it begins` : "",
    g.digests ? `taking ${hurtsDice(g.digests)} ${g.digests.kind} damage as ${g.digests.once ? "the next turn of whoever did it ends, and coming out of it then" : "each turn of whoever did it ends"}` : "",
    g.spits ? `until ${g.spits.damage} damage or more from inside in one turn has whoever did it fail a Constitution saving throw against ${g.spits.dc}` : "",
    g.stings ? `and ${hurtsDice(g.stings)} ${g.stings.kind} damage to whoever pulls them out of it` : "",
    g.climbs !== undefined ? `and a way out for ${g.climbs} feet of movement once whoever did it is dead` : "",
    g.shares ? "taking as much as whoever did it takes, which is half of any damage dealt to that one" : "",
    g.what === "attached"
      ? breakRule(g.source).sure
        ? "until an action pulls it off, with no roll"
        : `with an action and ${breakAsks(g.source)} against ${g.breaks ?? 0} to get it off`
      : g.what === "swept"
        ? g.breaks !== undefined
          ? `with an action of somebody within 5 feet and ${breakAsks(g.source)} against ${g.breaks} to pull them out`
          : ""
      : g.breaks !== undefined
        ? `with an action and ${breakAsks(g.source)} against ${g.breaks || "the caster's spell save DC"} to ${breakRule(g.source).tries ? "end it" : "break free"}`
        : "",
    g.starts
      ? `taking ${hurtsDice(g.starts)} ${g.starts.kind} damage as each of their turns begins${
          g.starts.save ? `, and then making ${g.starts.save.ability === "int" ? "an" : "a"} ${ABILITY_WORDS[g.starts.save.ability] ?? ""} saving throw against ${g.starts.save.dc || "the caster's spell save DC"} that ends it on a success` : ""
        }`
      : "",
  ].filter(Boolean);
  if (g.escape !== undefined) {
    const meanwhile = [
      g.starts ? `They take ${hurtsDice(g.starts)} ${g.starts.kind} damage as each of their turns begins.` : "",
      g.shares ? "Whoever holds them takes half of any damage, and they take as much." : "",
      g.bars ? `Whoever holds them cannot aim ${g.bars} at them.` : "",
      g.web ? `The ${g.web.limb ?? "web"} that holds them can be struck at by itself (Armor Class ${g.web.ac}, ${g.web.hp} Hit Point${g.web.hp === 1 ? "" : "s"}).` : "",
    ].filter(Boolean);
    return [`${what} until they get free, against ${g.escape}, or are let go.`, ...meanwhile].join(" ");
  }
  // What holds them can be struck itself (rulebook-web.ts), and nothing else ends it.
  if (g.web) return `${what} until the web is cut away (Armor Class ${g.web.ac}, ${g.web.hp} Hit Point${g.web.hp === 1 ? "" : "s"}).`;
  // A command says its own turn, and what that turn holds.
  if (g.what === "commanded") return what;
  // Where they stand, and what standing there asks of them.
  // What was spilled on the ground asks nothing of whoever stays on it, and its saving throw of whoever comes (rulebook-spills.ts).
  const spill = g.what === "within" || g.what === "lays" ? spillOf(g.source) : undefined;
  if (spill?.plain) return `${what[0]!.toUpperCase()}${what.slice(1)}: ${spill.plain[0]!.toLowerCase()}${spill.plain.slice(1)}${/\.$/.test(spill.plain) ? "" : "."}`;
  if (spill && g.what === "within") return `${what}, and nothing happens to them for staying there.`;
  if (spill) return `${what[0]!.toUpperCase()}${what.slice(1)}: a Dexterity saving throw against ${spill.dc} for whoever comes ${intoArea(g.source)}, or they ${spill.risks}.`;
  if (g.what === "within" && g.safe) return `${what}, which does them no harm. An enemy who comes at them comes into it.`;
  if (g.what === "within") {
    const asks = [
      g.starts ? `${g.starts.count}d${g.starts.sides} ${g.starts.kind} damage as each of their turns begins there` : "",
      g.enters && !g.enters.ability && g.enters.hurts ? `${hurtsDice(g.enters.hurts)} ${g.enters.hurts.kind} damage as each of their turns ${g.enters.when === "end" ? "ends" : "begins"} there` : "",
      g.enters && g.enters.ability
        ? `${g.enters.ability === "int" ? "an" : "a"} ${ABILITY_WORDS[g.enters.ability] ?? ""} saving throw against ${g.enters.dc || "the caster's spell save DC"} as each of their turns ${g.enters.when === "end" ? "ends" : "begins"} there${
            g.enters.hurts ? `, for ${hurtsDice(g.enters.hurts)} ${g.enters.hurts.kind}${g.enters.hurts.and ? ` and as much ${g.enters.hurts.and}` : ""} damage${g.enters.hurts.half ? " or half as much" : ""}` : ""
          }${g.enters.pushes ? `, or they are driven ${g.enters.pushes} feet back` : ""}${g.enters.drops ? " (a failed one ends their Concentration)" : ""}`
        : "",
      g.out !== undefined ? `${g.out} feet of movement to get out` : "",
      g.walks ? `${g.walks.count}d${g.walks.sides} ${g.walks.kind} damage for every ${g.walks.per} feet they travel there` : "",
    ].filter(Boolean);
    // An area that is Heavily Obscured hides them (src/shared/rulebook-sight.ts).
    return `${what}${g.spell ? ` while ${g.spell} is held` : g.until === "minute" ? " for a minute" : ""}${asks.length > 0 ? `: ${asks.join(", and ")}` : ""}.${isObscured(g.source) ? " Nobody sees them there, and they see nobody." : ""}`;
  }
  // Their own area, around them: what it asks of whoever is in it.
  if (g.what === "emanates") {
    const asks = g.enters
      ? `: ${g.enters.ability === "int" ? "an" : "a"} ${ABILITY_WORDS[g.enters.ability] ?? ""} saving throw against ${g.enters.dc || "their spell save DC"} for whoever comes into ${areaOf(g.source)} or ends a turn there${
          g.enters.hurts ? `, for ${hurtsDice(g.enters.hurts)} ${g.enters.hurts.kind} damage${g.enters.hurts.half ? " or half as much" : ""}` : ""
        }`
      : "";
    return `${what}${g.spell ? ` while ${g.spell} is held` : ""}${asks}.`;
  }
  // What is gone altogether is never whole again: whoever had it has to come by another.
  if (allEaten(g)) return `${what[0]!.toUpperCase()}${what.slice(1)}.`;
  const s = `${what} ${condition === "prone" ? "until their next turn begins" : g.rest ? "until they finish a Long Rest" : g.what === "eaten" ? "until it is mended" : g.what === "split" ? "for good" : g.what === "limbs" ? "until they next regain Hit Points" : g.what === "berserk" ? "until they are no longer Bloodied" : g.curse?.sick ? sickUntil(g.curse) : g.lasts ? (g.what === "accursed" ? "until the curse is lifted" : g.upon ? `for as long as they are ${g.upon[0]!.toUpperCase()}${g.upon.slice(1)}` : "until it is ended") : g.minutes !== undefined ? (g.minutes >= UNTIL_DISPELLED ? "until it is dispelled" : minutesWords(g.minutes)) : UNTIL_WORDS[g.until]}${ends.length > 0 ? `, ${ends.join(", ")}` : ""}.`;
  return s[0]!.toUpperCase() + s.slice(1);
}

/** "for 10 minutes", "for an hour", "for 8 hours". */
export function minutesWords(minutes: number): string {
  if (minutes < 60) return `for ${minutes} minutes`;
  const whole = minutes / 60;
  return whole === 1 ? "for an hour" : `for ${Number.isInteger(whole) ? whole : whole.toFixed(1)} hours`;
}

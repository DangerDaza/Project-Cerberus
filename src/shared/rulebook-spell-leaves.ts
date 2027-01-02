// What a spell of the rule book leaves on whom it takes hold of, for the spells whose own words say it in a way the
// app can keep: a condition, Armor Class, Speed, a d4 on their rolls, an opening for an attack. In a fight the line of
// the casting keeps it (src/shared/rulebook-lasting.ts) and the app ends it: with a turn, with the minute, with the
// spell being let go, with damage, or with the saving throw the spell has made again.
//
// A spell that lasts ten minutes or longer says how many minutes (`long`): the line keeps it outside a fight too, and
// past the end of one, until a rest, the story's clock or the end of its scene is past its time. What a spell's own
// words end it with goes with it there: an attack by whoever is Invisible, damage from the side of whoever charmed them.
//
// Every entry is held against the spell's sentence in the book by tests/unit/rulebook-spell-leaves.test.ts. A spell
// that is not here is still cast, rolled and told as before.

import { ownDoes, ownLeaves } from "./rulebook-own-now.ts";
import { COMMAND_KEEPS, COMMANDS, commandLeaves } from "./rulebook-command.ts";
import { GUARDIAN_KEEPS, ROLLING, ROLLING_KEEPS, areaKeeps, aroundKeeps, beginsKeeps, fallsKeeps, standsKeeps, standsOnly, steersKeeps, walksKeeps } from "./rulebook-area.ts";
import { hiddenKeeps, hidesKeeps, isObscured } from "./rulebook-sight.ts";
import { UNTIL_DISPELLED } from "./rulebook-lamps.ts";
import { GIVEN_CONDITIONS, givenWords, type GivenId } from "./rulebook-lasting.ts";
import { givenFrom, type Leaves } from "./rulebook-leaves.ts";
import { ALTERS, ALTER_KEEPS, ALTER_SELF, AQUATIC } from "./rulebook-alter.ts";
import { SHAPERS, keepsOfShaper, shapeLeaves } from "./rulebook-polymorph.ts";
import { DISPEL_EVIL, DISPEL_KEEPS, DISPEL_KINDS } from "./rulebook-dismiss.ts";
import { GUARDED_KINDS } from "./rulebook-kind.ts";
import { FLY, FLY_FEET, FLY_KEEPS, LEVITATE, LEVITATE_KEEPS, LIFT_FEET } from "./rulebook-aloft.ts";
import {
  CALM, CALMS, CALM_KEEPS, COMPULSION, COMPULSION_KEEPS, CONFUSION, CURSE, CURSES, CURSE_KEEPS, DOMINATE_KEEPS, EYEBITE, EYEBITE_KEEPS, EYES, FEAR, FEAR_KEEPS, MASS_SUGGESTION, RESIZE, SIZE_KEEPS, SIZINGS, SUGGESTION, SUGGESTION_KEEPS, SUGGESTS,
  beastLasts, calmLeaves, compelLeaves, confusedLeaves, curseLasts, curseLeaves, eyeLeaves, massLasts, monsterLasts, monsterLeaves, personLasts, ruleLeaves, sizeLeaves, swayLeaves, type Lasts,
} from "./rulebook-mind.ts";
import { AURA, AURA_KEEPS, BANISH, BANISH_KEEPS, BLINK, BLINK_KEEPS, BOND, BOND_KEEPS, DEATH_WARD, FLAMES, FLAMES_KEEPS, HOPE, HOPE_KEEPS, MAZE, MAZE_KEEPS, SHIELDS, SPHERE, SPHERE_KEEPS, UNBOUND, UNBOUND_KEEPS, WARD_KEEPS, shieldKeeps } from "./rulebook-wards.ts";
import { PHANTASM_KEEPS } from "./rulebook-phantasm.ts";
import { DIVINE_WORD, POWER_KEEPS, POWER_STUN, stunLeaves, wordLeaves } from "./rulebook-power.ts";

const ABILITY_WORDS: Readonly<Record<string, string>> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

export interface SpellLeaves {
  /**
   * When it takes hold: on a failed saving throw, on a spell attack that hits, on everyone it is cast on with no
   * roll at all, or on the caster.
   */
  on: "fail" | "hit" | "target" | "self";
  leaves: readonly Leaves[];
  /** The most creatures one casting is for, at the spell's own level. Left out for a spell that fills an area. */
  most?: number;
  /** "You can target one additional creature for each spell slot level above" its own. */
  more?: true;
  /** Cast on someone with no roll, it has to be said on whom: it follows a hit on them. */
  named?: true;
  /** Its saving throw is made with Advantage by someone the caster's side is fighting: "It does so with Advantage if you or your allies are fighting it." */
  fought?: true;
  /**
   * What is chosen with the casting, where what it leaves hangs on the choice: the options, and what the spell leaves
   * with each. One choice is for everyone the casting is for.
   */
  choice?: { what: string; options: readonly string[]; leaves: (choice: string) => readonly Leaves[] };
  /** What it leaves goes by the Hit Points they have as it reaches them, in place of `leaves` (Power Word Stun, Divine Word). */
  byHp?: (hp: number) => readonly Leaves[];
  /** How long it lasts with this spell slot, where that hangs on the slot (Dominate Person, Bestow Curse). */
  lasts?: (slot: number) => Lasts | undefined;
  /** What the form says the app keeps, in place of the words of each thing left. */
  says?: string;
  /** What a saving throw that succeeds leaves on them all the same, at the casting and not when it is made again. */
  saved?: readonly Leaves[];
  /** "On a successful save, the vines shrivel away, and the spell ends": cast at people who all made the saving throw, it is over at once, and nobody concentrates on it. */
  endsSaved?: true;
  /**
   * It fills an area that stays where it was cast (src/shared/rulebook-area.ts). In a fight nobody makes its saving
   * throw at the casting: whoever it is cast around stands in the area, and the spell asks for the saving throw as
   * each of their turns begins there. Outside a fight the saving throw is made at the casting, and nothing is kept.
   */
  area?: true;
  /**
   * What everyone it is cast around has on them in a fight whatever their saving throw came to: where they stand
   * (src/shared/rulebook-area.ts). Grease: "When the grease appears, each creature standing in its area must succeed
   * on a Dexterity saving throw", and then "A creature that enters the area or ends its turn there must also succeed
   * on that save or fall Prone".
   */
  stands?: readonly Leaves[];
  /**
   * Its caster moves the area on a later turn, for what the spell's words say that takes (Moonbeam: "you can take a
   * Magic action on later turns to move the Cylinder up to 60 feet"). In a fight the spell rolled again is that move:
   * it is on whoever is named from then on, and whoever it moved onto makes its saving throw.
   */
  steers?: true;
  /** "You take the Dash action": in a fight the casting is that action as well, and the turn has its feet (Expeditious Retreat). */
  dashes?: true;
}

const minute = (what: Leaves["what"], more: Partial<Leaves> = {}): Leaves => ({ what, until: "minute", ...more });
/** For a spell of ten minutes or longer: its Duration in minutes. In a fight it outlasts the fight. */
const long = (what: Leaves["what"], minutes: number, more: Partial<Leaves> = {}): Leaves => ({ what, until: "fight", minutes, ...more });

/** Haste: "When the spell ends, the target is Incapacitated and has a Speed of 0 until the end of its next turn, as a wave of lethargy washes over it." */
const LETHARGY: readonly Leaves[] = [
  { what: "incapacitated", until: "their-end" },
  { what: "speed", until: "their-end", amount: "all" },
];

/** What the form says the app keeps of Magic Weapon (src/shared/rulebook-spell-weapons.ts). */
export const MAGIC_WEAPON_KEEPS =
  "The weapon it is cast on is a magic weapon for an hour: the app adds 1 to its attack rolls and its damage rolls, 2 with a level 3 to 5 spell slot and 3 with a level 6 or higher one. Cast on nobody, it is on its caster's own weapon. Cast again by the same caster, the first one ends.";

/** Protection from Energy: "Resistance to one damage type of your choice: Acid, Cold, Fire, Lightning, or Thunder." */
export const ENERGIES = ["Acid", "Cold", "Fire", "Lightning", "Thunder"] as const;
/** What it leaves with the type chosen: "Concentration, up to 1 hour". */
const energyLeaves = (kind = ""): readonly Leaves[] => [long("resists", 60, { kinds: kind ? [kind] : [] })];
/** What the form says the app keeps of it, before a type is chosen. */
export const ENERGY_KEEPS = "The target has Resistance to damage of the type chosen with the casting, for an hour at most, while Protection from Energy is held: the app halves that damage by itself.";

/** Aid: "Each target's Hit Point maximum and current Hit Points increase by 5 for the duration." */
export const AID = "Aid";
/** The Hit Points it is for: 5, and "Each target's Hit Points increase by 5 for each spell slot level above 2." */
export const aidAmount = (slot: number): number => 5 + 5 * Math.max(0, slot - 2);
/** What the form says the app keeps of it. */
export const AID_KEEPS =
  "Each target's Hit Point maximum and Hit Points are 5 higher for 8 hours, and 5 more for each spell slot level above 2: the app adds them by itself, and when the spell ends nobody keeps more Hit Points than their maximum. Cast again on somebody who has it, only what the new casting gives beyond the first is added.";

/** Enhance Ability: "You touch a creature and choose Strength, Dexterity, Intelligence, Wisdom, or Charisma." */
export const ENHANCES = ["Strength", "Dexterity", "Intelligence", "Wisdom", "Charisma"] as const;
/** What it leaves with the ability chosen: "Concentration, up to 1 hour". */
const enhanceLeaves = (name = ""): readonly Leaves[] => [long("enhanced", 60, { ability: Object.entries(ABILITY_WORDS).find(([, word]) => word === name)?.[0] ?? "" })];
/** What the form says the app keeps of it, before an ability is chosen. */
export const ENHANCE_KEEPS =
  "The target has Advantage on ability checks with the ability chosen with the casting, for an hour at most, while Enhance Ability is held: the app rolls those checks with Advantage by itself, Initiative among them where the ability is Dexterity. Saving throws and attack rolls are no ability checks, and gain nothing.";

/** Alter Self with the option chosen: "Concentration, up to 1 hour". */
const alterLeaves = (word: string = AQUATIC): readonly Leaves[] => [long("altered", 60, { word })];

/** Fire Shield: "a warm shield or a chill shield, as you choose." */
const shieldLeaves = (word = ""): readonly Leaves[] => [long("flames", 10, { word }), long("resists", 10, { kinds: word ? [shieldKeeps(word)] : [] })];

/** What the form says the app keeps of Protection from Evil and Good. */
export const GUARD_KEEPS =
  'The target is protected against Aberrations, Celestials, Elementals, Fey, Fiends and Undead for 10 minutes at most, while Protection from Evil and Good is held. The app rolls their attack rolls against the target with Disadvantage, leaves nothing of theirs on the target that is Charmed or Frightened, and gives a saving throw made again against what one of them already left Advantage. What somebody is, "Kind of creature" on their sheet says.';

/** By the spell's name in the book. "minute" is a spell of "up to 1 minute"; one that lasts longer says its minutes. */
export const SPELL_LEAVES: Readonly<Record<string, SpellLeaves>> = {
  // ---- cantrips
  "Ray of Frost": { on: "hit", leaves: [{ what: "speed", until: "start", amount: -10 }], most: 1 },
  Shillelagh: { on: "self", leaves: [minute("cudgel")] },
  "Chill Touch": { on: "hit", leaves: [{ what: "unhealed", until: "end" }], most: 1 },
  "Shocking Grasp": { on: "hit", leaves: [{ what: "addled", until: "their-start" }], most: 1 },
  "Vicious Mockery": { on: "fail", leaves: [{ what: "hindered", until: "their-end" }], most: 1 },
  // ---- level 1
  "Animal Friendship": { on: "fail", leaves: [long("charmed", 24 * 60, { allies: true })], most: 1, more: true },
  Bane: { on: "fail", leaves: [minute("baned")], most: 3, more: true },
  Bless: { on: "target", leaves: [minute("blessed")], most: 3, more: true },
  "Charm Person": { on: "fail", leaves: [long("charmed", 60, { allies: true })], most: 1, more: true, fought: true },
  "Divine Favor": { on: "self", leaves: [minute("favored")] },
  "Color Spray": { on: "fail", leaves: [{ what: "blinded", until: "end" }] },
  // "The target must succeed on a Wisdom saving throw or follow the command on its next turn." The word is chosen with
  // the casting, and the turn is held to it (src/shared/rulebook-command.ts, src/shared/rulebook-turn.ts).
  Command: { on: "fail", leaves: commandLeaves(), most: 1, more: true, choice: { what: "command", options: COMMANDS, leaves: commandLeaves }, says: COMMAND_KEEPS },
  "Ensnaring Strike": { on: "fail", leaves: [minute("restrained", { breaks: true, starts: { count: 1, sides: 6, kind: "Piercing", more: 1 } })], most: 1, endsSaved: true },
  // "Grasping plants sprout from the ground in a 20-foot square within range. For the duration, these plants turn the
  // ground in the area into Difficult Terrain." From its middle it is 10 feet to the edge, and every foot costs 1
  // extra: 20 feet of movement take somebody out. Its saving throw is asked once, "when you cast the spell".
  Entangle: { on: "fail", leaves: [minute("restrained", { breaks: true })], stands: [minute("within", { out: 20 })] },
  // "You take the Dash action, and until the spell ends, you can take that action again as a Bonus Action." The
  // casting is that first Dash (src/server/rulebook/cast.ts). After it their Bonus Action takes the action for as long
  // as the spell is held: ten minutes at most, so it outlasts the fight.
  "Expeditious Retreat": { on: "self", leaves: [long("sprints", 10)], dashes: true },
  "Faerie Fire": { on: "fail", leaves: [minute("lit")] },
  // The spells that give light (docs/rulebook.md R245): what each sheds is in rulebook-lamps.ts. "You touch one Large or
  // smaller object that isn't being worn or carried by someone else": it is on something of their own, and goes with them.
  Light: { on: "self", leaves: [long("glows", 60)] },
  "Continual Flame": { on: "self", leaves: [long("glows", UNTIL_DISPELLED)] },
  // "A flickering flame appears in your hand and remains there for the duration." Ten minutes.
  "Produce Flame": { on: "self", leaves: [long("glows", 10)] },
  // "You evoke a fiery blade in your free hand." "it lasts for the duration": as long as it is held, ten minutes at most.
  "Flame Blade": { on: "self", leaves: [long("glows", 10)] },
  // "until the end of your next turn, it emits Dim Light in a 10-foot radius and can't benefit from the Invisible condition"
  "Starry Wisp": { on: "hit", leaves: [{ what: "glows", until: "end" }] },
  // "For the duration, a willing creature you touch has Darkvision with a range of 150 feet." 8 hours.
  Darkvision: { on: "target", leaves: [long("darksight", 8 * 60, { amount: 150 })], most: 1 },
  // "Ten berries appear in your hand and are infused with magic for the duration." They are their caster's to hold
  // for the spell's 24 hours, and what is left of the ten is the count (src/shared/rulebook-berries.ts).
  Goodberry: { on: "self", leaves: [long("berries", 24 * 60, { amount: 10 })] },
  // "You create a 20-foot-radius Sphere of fog centered on a point within range. The Sphere is Heavily Obscured."
  // Nobody makes a saving throw for it: whoever it is cast around stands in it, where nobody sees them and they see
  // nobody (src/shared/rulebook-sight.ts). Fog is no Difficult Terrain, and it is 20 feet from its middle to its
  // edge. "The fog's radius increases by 20 feet for each spell slot level above 1." Held for up to an hour, it
  // outlasts the fight.
  "Fog Cloud": { on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 20, outMore: 20, flat: true }] },
  // "Nonflammable grease covers the ground in a 10-foot square centered on a point within range and turns it into
  // Difficult Terrain for the duration." From its middle it is 5 feet to the edge, and every foot costs 1 extra: 10
  // feet of movement take somebody out.
  Grease: {
    on: "fail",
    leaves: [{ what: "prone", until: "their-start" }],
    stands: [{ what: "within", until: "minute", out: 10, enters: { ability: "dex", when: "end", leaves: [{ what: "prone", until: "their-start" }] } }],
  },
  "Guiding Bolt": { on: "hit", leaves: [{ what: "marked", until: "end" }], most: 1 },
  "Hideous Laughter": { on: "fail", leaves: [minute("prone", { again: true }), minute("incapacitated", { again: true })], most: 1, more: true },
  Longstrider: { on: "target", leaves: [long("speed", 60, { amount: 10 })], most: 1, more: true },
  "Mage Armor": { on: "target", leaves: [long("ac-base", 480, { amount: 13 })], most: 1 },
  "Ray of Sickness": { on: "hit", leaves: [{ what: "poisoned", until: "end" }], most: 1 },
  Shield: { on: "self", leaves: [{ what: "ac", until: "start", amount: 5 }] },
  // "You ward a creature within range." Whoever attacks them rolls for it then (src/server/rulebook/ward.ts).
  Sanctuary: { on: "target", leaves: [minute("warded", { shows: true })], most: 1 },
  "Shield of Faith": { on: "target", leaves: [long("ac", 10, { amount: 2 })], most: 1 },
  // "You touch a nonmagical weapon. Until the spell ends, that weapon becomes a magic weapon with a +1 bonus to attack
  // rolls and damage rolls." Duration: 1 hour. The casting says which weapon and how big the bonus is
  // (src/shared/rulebook-spell-weapons.ts): cast on nobody, it is on a weapon of its caster's.
  // "A Large spectral guardian appears and hovers for the duration in an unoccupied space": 8 hours, with no
  // Concentration, of which the app keeps the fight it was cast in.
  "Guardian of Faith": {
    on: "target",
    area: true,
    leaves: [{ what: "within", until: "fight", out: 10, flat: true, foes: true, most: 60, enters: { ability: "dex", leaves: [], hurts: { count: 0, sides: 0, plus: 20, kind: "Radiant", half: true } } }],
    says: GUARDIAN_KEEPS,
  },
  "Magic Weapon": { on: "target", leaves: [long("honed", 60, { amount: 1 })], most: 1, says: MAGIC_WEAPON_KEEPS },
  Sleep: { on: "fail", leaves: [{ what: "incapacitated", until: "their-end", again: true, hurt: true, then: [minute("unconscious", { hurt: true })] }] },
  // ---- level 2
  // "On a failed save, you create a phantasmal object, creature, or other phenomenon" (src/shared/rulebook-phantasm.ts).
  "Phantasmal Force": { on: "fail", leaves: [minute("phantasm", { breaks: true })], most: 1, endsSaved: true, says: PHANTASM_KEEPS },
  // "One creature or loose object of your choice that you can see within range rises vertically up to 20 feet and
  // remains suspended there for the duration." It "can move only by pushing or pulling against a fixed object".
  [LEVITATE]: { on: "fail", leaves: [long("aloft", 10, { amount: LIFT_FEET }), long("speed", 10, { amount: "all" })], most: 1, endsSaved: true, says: LEVITATE_KEEPS },
  // "Choose up to three creatures within range. Each target's Hit Point maximum and current Hit Points increase by 5
  // for the duration." 8 hours, and nobody concentrates on it. The Hit Points are the casting's own line (cast.ts).
  Aid: { on: "target", leaves: [long("hp-max", 8 * 60, { amount: 5, amountMore: 5 })], most: 3, says: AID_KEEPS },
  Barkskin: { on: "target", leaves: [long("ac-least", 60, { amount: 17 })], most: 1 },
  "Blindness/Deafness": { on: "fail", leaves: [minute("blinded", { again: true })], most: 1, more: true },
  Blur: { on: "self", leaves: [minute("blurred")] },
  // "For the duration, magical Darkness spreads from a point within range and fills a 15-foot-radius Sphere.
  // Darkvision can't see through it, and nonmagical light can't illuminate it." An area of Darkness is Heavily
  // Obscured (rules-glossary/rules-definitions/darkness), as the fog is. Held for up to 10 minutes.
  Darkness: { on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 15, flat: true }] },
  // "You touch a creature and choose Strength, Dexterity, Intelligence, Wisdom, or Charisma. For the duration, the
  // target has Advantage on ability checks using the chosen ability." The ability is chosen with the casting, and
  // "You can target one additional creature for each spell slot level above 2." Cast on nobody, it is its caster's.
  // "You alter your physical form. Choose one of the following options."
  [ALTER_SELF]: { on: "self", leaves: alterLeaves(), choice: { what: "form", options: ALTERS, leaves: alterLeaves }, says: ALTER_KEEPS },
  // "The target must succeed on a Wisdom saving throw or shape-shift into a Beast form for the duration." Which form is
  // chosen with the casting, out of the book's own creatures (src/server/rulebook/reshape.ts), and so is that of the
  // three that follow: "The creature shape-shifts into a different creature", "You shape-shift into another creature for
  // the duration", and "Each target shape-shifts into a Large or smaller Beast of your choice".
  ...Object.fromEntries(
    SHAPERS.map((s) => [s.spell, { on: s.again === "self" ? "self" : s.again ? "target" : "fail", leaves: shapeLeaves(s)(), ...(s.again ? {} : { most: 1 }), choice: { what: "form", options: [], leaves: shapeLeaves(s) }, says: keepsOfShaper[s.spell]! } satisfies SpellLeaves]),
  ),
  "Enhance Ability": { on: "target", leaves: enhanceLeaves(), most: 1, more: true, choice: { what: "ability", options: ENHANCES, leaves: enhanceLeaves }, says: ENHANCE_KEEPS },
  "Mirror Image": { on: "self", leaves: [minute("duplicates", { amount: 3 })] },
  // "A silvery beam of pale light shines down in a 5-foot-radius, 40-foot-high Cylinder centered on a point within
  // range." Its saving throw and damage are the casting's own ("When the Cylinder appears, each creature in it makes a
  // Constitution saving throw"), and again those of whoever "ends its turn there". It is 5 feet from its middle to its
  // edge, and the beam is no Difficult Terrain: 5 feet of movement take somebody out.
  // "Each creature in the Line must succeed on a Strength saving throw or be pushed 15 feet away from you", and "A
  // creature that ends its turn in the Line must make the same save." Nothing is asked on the way in. "As a Bonus
  // Action on your later turns, you can change the direction in which the Line blasts from you." It is 5 feet from the
  // middle of a Line 10 feet wide to its edge.
  "Gust of Wind": {
    on: "fail",
    leaves: [],
    stands: [{ what: "within", until: "minute", out: 5, flat: true, enters: { ability: "str", when: "end", leaves: [], begins: true, pushes: 15 } }],
    steers: true,
  },
  // "Any creature that ends its turn within 5 feet of the sphere makes a Dexterity saving throw, taking 2d6 Fire damage on
  // a failed save or half as much damage on a successful one." Nobody makes it as the sphere is made, nor on the way past.
  // "As a Bonus Action, you can move the sphere up to 30 feet": rulebook-zone.ts has how it rolls.
  [ROLLING]: {
    on: "fail",
    leaves: [],
    stands: [{ what: "within", until: "minute", out: 5, flat: true, enters: { ability: "dex", when: "end", leaves: [], begins: true, hurts: { count: 2, sides: 6, kind: "Fire", half: true, more: 1 } } }],
    steers: true,
    says: ROLLING_KEEPS,
  },
  Moonbeam: {
    on: "fail",
    leaves: [],
    stands: [{ what: "within", until: "minute", out: 5, flat: true, enters: { ability: "con", when: "end", leaves: [], hurts: { count: 2, sides: 10, kind: "Radiant", half: true, more: 1 }, once: true } }],
    steers: true,
  },
  "Hold Person": { on: "fail", leaves: [minute("paralyzed", { again: true })], most: 1, more: true },
  // "On a successful save, the target has Disadvantage on the next attack roll it makes until the start of your next turn."
  "Ray of Enfeeblement": { on: "fail", leaves: [minute("enfeebled", { again: true })], most: 1, saved: [{ what: "hindered", until: "start" }] },
  // "The first time a creature enters the webs on a turn or starts its turn there, it must succeed on a Dexterity
  // saving throw or have the Restrained condition while in the webs or until it breaks free." Up to an hour: longer
  // than a fight. Out: 10 feet from the middle of "a 20-foot Cube" to its edge, and "The webs are Difficult Terrain".
  // "The ground in a 20-foot-radius Sphere centered on a point within range sprouts hard spikes and thorns. The area
  // becomes Difficult Terrain for the duration. When a creature moves into or within the area, it takes 2d4 Piercing
  // damage for every 5 feet it travels." No saving throw at all. Out: 20 feet from its middle to its edge, and every
  // foot costs 1 extra: 40 feet of movement, and the damage four times.
  "Spike Growth": { on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 40, walks: { count: 2, sides: 4, kind: "Piercing", per: 5 } }] },
  Web: { on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 20, enters: { ability: "dex", leaves: [{ what: "restrained", until: "fight", breaks: true }] } }] },
  // The spells that rule a mind each have their own handling (src/shared/rulebook-mind.ts).
  // "The target must succeed on a Wisdom saving throw or have the Charmed condition for the duration or until you or
  // your allies deal damage to the target." Up to 8 hours.
  [SUGGESTION]: { on: "fail", leaves: swayLeaves(480)(), most: 1, choice: { what: "suggestion", options: SUGGESTS, leaves: swayLeaves(480) }, says: SUGGESTION_KEEPS },
  // "Each Humanoid in a 20-foot-radius Sphere centered on a point you choose within range must succeed on a Charisma
  // saving throw or be affected by one of the following effects (choose for each creature)".
  [CALM]: { on: "fail", leaves: [], choice: { what: "mood", options: CALMS, leaves: calmLeaves }, says: CALM_KEEPS },
  // "If the target is an unwilling creature, it can make a Constitution saving throw. On a successful save, the spell
  // has no effect."
  [RESIZE]: { on: "fail", leaves: [], most: 1, choice: { what: "change", options: SIZINGS, leaves: sizeLeaves }, endsSaved: true, says: SIZE_KEEPS },
  Invisibility: { on: "target", leaves: [long("invisible", 60, { shows: true })], most: 1, more: true },
  // "For the duration, the target has Advantage on saving throws to avoid or end the Poisoned condition, and it has
  // Resistance to Poison damage." An hour, and nobody concentrates on it. "You touch a creature and end the Poisoned
  // condition on it" is the casting's own doing (src/shared/rulebook-restore.ts).
  // "Until the spell ends, one willing creature you touch is protected against creatures that are Aberrations,
  // Celestials, Elementals, Fey, Fiends, or Undead." Up to 10 minutes, while it is held. "Creatures of those types
  // have Disadvantage on attack rolls against the target. The target also can't be possessed by or gain the Charmed
  // or Frightened conditions from them." The app asks it wherever one of them attacks or would leave one of the two.
  "Protection from Evil and Good": { on: "target", leaves: [long("guarded", 10, { kinds: GUARDED_KINDS })], most: 1, named: true, says: GUARD_KEEPS },
  "Protection from Poison": { on: "target", leaves: [long("resists", 60, { kinds: ["Poison"] }), long("braced", 60, { against: "poisoned" })], most: 1, named: true },
  "Shining Smite": { on: "target", leaves: [minute("lit")], most: 1, named: true },
  // "At the start of each of its turns until the spell ends, the target takes 1d6 Fire damage and then makes a
  // Constitution saving throw. On a failed save, the spell continues. On a successful save, the spell ends." The app
  // rolls both as each of their turns begins (src/server/rulebook/breakfree.ts). "All the damage increases by 1d6 for
  // each spell slot level above 1."
  "Searing Smite": { on: "target", leaves: [minute("seared", { starts: { count: 1, sides: 6, kind: "Fire", more: 1, save: "con" } })], most: 1, named: true },
  // "While the target is within 60 feet of you, it gains a +1 bonus to AC and saving throws, and it has Resistance to
  // all damage. Also, each time it takes damage, you take the same amount of damage."
  [BOND]: { on: "target", leaves: [long("bonded", 60)], most: 1, named: true, says: BOND_KEEPS },
  // ---- level 3
  // "A Frightened creature takes the Dash action and moves away from you by the safest route on each of its turns unless
  // there is nowhere to move. If the creature ends its turn in a space where it doesn't have line of sight to you, the
  // creature makes a Wisdom saving throw. On a successful save, the spell ends on that creature."
  [FEAR]: { on: "fail", leaves: [minute("frightened", { tries: "unseen" }), minute("panicked", { with: "frightened" })], says: FEAR_KEEPS },
  // "whenever the Emanation enters a creature's space and whenever a creature enters the Emanation or ends its turn
  // there, the creature must make a Wisdom saving throw": none as it is cast (src/shared/rulebook-area.ts).
  "Spirit Guardians": {
    on: "target",
    area: true,
    leaves: [
      { what: "within", until: "fight", out: 15, flat: true, around: true, enters: { ability: "wis", when: "end", leaves: [], hurts: { count: 3, sides: 8, kind: "Radiant", half: true, more: 1 }, once: true } },
      { what: "speed", until: "fight", amount: "half" },
    ],
  },
  // "Each creature that starts its turn in the Sphere must succeed on a Constitution saving throw or have the Poisoned
  // condition until the end of the current turn. While Poisoned in this way, the creature can't take an action or a
  // Bonus Action." Nobody makes it as the spell is cast or on the way in. Out: 20 feet from the middle of "a
  // 20-foot-radius Sphere" to its edge, and the cloud is no Difficult Terrain (src/shared/rulebook-area.ts). "Up to 1
  // minute": the cloud is gone ten rounds on, for everybody in it at once.
  "Stinking Cloud": {
    on: "target",
    area: true,
    leaves: [{ what: "within", until: "minute", out: 20, flat: true, enters: { ability: "con", begins: true, leaves: [{ what: "poisoned", until: "turn" }, { what: "no-action", until: "turn", with: "poisoned" }] } }],
  },
  // "Until the spell ends, sleet falls in a 40-foot-tall, 20-foot-radius Cylinder centered on a point you choose
  // within range. The area is Heavily Obscured". "Ground in the Cylinder is Difficult Terrain. When a creature enters
  // the Cylinder for the first time on a turn or starts its turn there, it must succeed on a Dexterity saving throw or
  // have the Prone condition and lose Concentration." Nobody makes it as the spell is cast. Out: 20 feet from its
  // middle to its edge, and every foot costs 1 extra: 40 feet of movement. The Prone condition is theirs until they
  // get up, whatever becomes of the storm (`loose`).
  "Sleet Storm": {
    on: "target",
    area: true,
    leaves: [{ what: "within", until: "minute", out: 40, enters: { ability: "dex", drops: true, leaves: [{ what: "prone", until: "their-start", loose: true }] } }],
  },
  // "You touch a creature, which must succeed on a Wisdom saving throw or become cursed for the duration. Until the
  // curse ends, the target suffers one of the following effects of your choice".
  [CURSE]: { on: "fail", leaves: [], most: 1, choice: { what: "curse", options: CURSES, leaves: curseLeaves }, lasts: curseLasts, endsSaved: true, says: CURSE_KEEPS },
  "Hypnotic Pattern": { on: "fail", leaves: [minute("charmed", { hurt: true }), minute("incapacitated", { hurt: true, with: "charmed" }), minute("speed", { amount: "all", hurt: true, with: "charmed" })] },
  // "For the duration, the target gains a Fly Speed of 60 feet and can hover. When the spell ends, the target falls if
  // it is still aloft unless it can stop the fall."
  [FLY]: { on: "target", leaves: [long("flies", 10, { amount: FLY_FEET })], most: 1, more: true, says: FLY_KEEPS },
  Haste: { on: "target", leaves: [minute("ac", { amount: 2 }), minute("hasted", { after: LETHARGY })], most: 1 },
  // "For the duration, the willing creature you touch has Resistance to one damage type of your choice: Acid, Cold,
  // Fire, Lightning, or Thunder." The type is chosen with the casting. Cast on nobody, it is its caster's.
  "Protection from Energy": { on: "target", leaves: energyLeaves(), most: 1, choice: { what: "damage type", options: ENERGIES, leaves: energyLeaves }, says: ENERGY_KEEPS },
  // "This spell grants up to ten willing creatures of your choice within range the ability to breathe underwater until the spell ends."
  "Water Breathing": { on: "target", leaves: [long("breathes", 1440)], most: 10 },
  Slow: { on: "fail", leaves: [minute("speed", { amount: "half", again: true }), minute("ac", { amount: -2, again: true }), minute("no-reaction", { again: true }), minute("slowed", { again: true })], most: 6 },
  // "For the duration, each target has Advantage on Wisdom saving throws and Death Saving Throws and regains the
  // maximum number of Hit Points possible from any healing."
  [HOPE]: { on: "target", leaves: [minute("hopeful")], says: HOPE_KEEPS },
  // "Roll 1d6 at the end of each of your turns for the duration."
  [BLINK]: { on: "self", leaves: [minute("blinks")], says: BLINK_KEEPS },
  // ---- level 4
  // "be transported to a harmless demiplane for the duration. While there, the target has the Incapacitated condition."
  [BANISH]: { on: "fail", leaves: [minute("gone"), minute("incapacitated")], most: 1, more: true, endsSaved: true, says: BANISH_KEEPS },
  // "The first time the target would drop to 0 Hit Points before the spell ends, the target instead drops to 1 Hit Point, and the spell ends."
  [DEATH_WARD]: { on: "target", leaves: [long("deathward", 480)], most: 1, says: WARD_KEEPS },
  // "whenever a creature within 5 feet of you hits you with a melee attack roll, the shield erupts with flame."
  [FLAMES]: { on: "self", leaves: shieldLeaves(), choice: { what: "shield", options: SHIELDS, leaves: shieldLeaves }, says: FLAMES_KEEPS },
  // "the target’s movement is unaffected by Difficult Terrain, and spells and other magical effects can neither reduce
  // the target’s Speed nor cause the target to have the Paralyzed or Restrained conditions."
  // "The target also has a Swim Speed equal to its Speed."
  [UNBOUND]: { on: "target", leaves: [long("unbound", 60)], most: 1, more: true, says: UNBOUND_KEEPS },
  // "An unwilling creature must succeed on a Dexterity saving throw or be enclosed for the duration."
  [SPHERE]: { on: "fail", leaves: [minute("enclosed")], most: 1, endsSaved: true, says: SPHERE_KEEPS },
  "Charm Monster": { on: "fail", leaves: [long("charmed", 60, { allies: true })], most: 1, more: true, fought: true },
  // "Each creature of your choice that you can see within range must succeed on a Wisdom saving throw or have the
  // Charmed condition until the spell ends."
  [COMPULSION]: { on: "fail", leaves: compelLeaves, says: COMPULSION_KEEPS },
  // "that target can't take Bonus Actions or Reactions and must roll 1d10 at the start of each of its turns to determine
  // its behavior for that turn". "At the end of each of its turns, an affected target repeats the save".
  [CONFUSION]: { on: "fail", leaves: confusedLeaves },
  // "One Beast you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the
  // duration. The target has Advantage on the save if you or your allies are fighting it."
  "Dominate Beast": { on: "fail", leaves: ruleLeaves, most: 1, fought: true, lasts: beastLasts, endsSaved: true, says: DOMINATE_KEEPS },
  "Greater Invisibility": { on: "target", leaves: [minute("invisible")], most: 1 },
  // "On a failed save, the target takes 4d10 Psychic damage and has Disadvantage on ability checks and attack rolls for
  // the duration. On a successful save, the target takes half as much damage, and the spell ends." Then a Wisdom saving
  // throw as each of their turns ends: "On a failed save, it takes the Psychic damage again. On a successful save, the
  // spell ends."
  "Phantasmal Killer": { on: "fail", leaves: [minute("scorched", { again: true, over: true, wounds: { count: 4, sides: 10, kind: "Psychic", more: 1 } })], most: 1, endsSaved: true },
  // "Until the spell ends, one willing creature you touch has Resistance to Bludgeoning, Piercing, and Slashing damage."
  Stoneskin: { on: "target", leaves: [long("resists", 60, { kinds: ["Bludgeoning", "Piercing", "Slashing"] })], most: 1 },
  // ---- level 5
  // "For the duration, Celestials, Elementals, Fey, Fiends, and Undead have Disadvantage on attack rolls against you."
  // Its two functions are buttons of their own (src/server/rulebook/dismiss.ts).
  [DISPEL_EVIL]: { on: "self", leaves: [minute("shunned", { kinds: DISPEL_KINDS })], says: DISPEL_KEEPS },
  "Dominate Person": { on: "fail", leaves: ruleLeaves, most: 1, fought: true, lasts: personLasts, endsSaved: true, says: DOMINATE_KEEPS },
  "Hold Monster": { on: "fail", leaves: [minute("paralyzed", { again: true })], most: 1, more: true },
  // ---- level 6
  // "One creature of your choice within 60 feet of you that you can see must succeed on a Wisdom saving throw or be
  // affected by one of the following effects of your choice for the duration."
  [EYEBITE]: { on: "fail", leaves: [], most: 1, choice: { what: "effect", options: EYES, leaves: eyeLeaves }, says: EYEBITE_KEEPS },
  // "to twelve or fewer creatures you can see within range that can hear and understand you". 24 hours, held by nobody.
  [MASS_SUGGESTION]: { on: "fail", leaves: swayLeaves(1440)(), most: 12, choice: { what: "suggestion", options: SUGGESTS, leaves: swayLeaves(1440) }, lasts: massLasts, says: SUGGESTION_KEEPS },
  // "On a failed save, it has the Restrained condition for the duration. On a successful save, its Speed is 0 until the
  // start of your next turn." "If it successfully saves against this spell three times, the spell ends. If it fails its
  // saves three times, it is turned to stone and has the Petrified condition for the duration." Held for all of that
  // minute it lasts on, "until the condition is ended by Greater Restoration or similar magic": so not a minute here.
  "Flesh to Stone": { on: "fail", leaves: [minute("restrained", { again: true, thrice: true, over: true, then: [{ what: "petrified", until: "fight" }] })], most: 1, saved: [{ what: "speed", until: "start", amount: "all" }], endsSaved: true },
  // "On a successful save, the target dances comically until the end of its next turn, during which it must spend all
  // its movement to dance in place." "On a failed save, the target has the Charmed condition for the duration."
  "Irresistible Dance": {
    on: "fail",
    leaves: [minute("charmed", { breaks: true }), minute("dances", { with: "charmed" }), minute("speed", { amount: "all", with: "charmed" }), minute("exposed", { with: "charmed" })],
    most: 1,
    saved: [{ what: "speed", until: "their-end", amount: "all" }],
    endsSaved: true,
  },
  // ---- level 7
  [DIVINE_WORD]: { on: "fail", leaves: [], byHp: wordLeaves, says: POWER_KEEPS[DIVINE_WORD]! },
  // ---- level 8
  // "While in the aura, creatures of your choice have Advantage on all saving throws, and other creatures have
  // Disadvantage on attack rolls against them."
  [AURA]: { on: "target", leaves: [minute("hallowed")], says: AURA_KEEPS },
  // "You banish a creature that you can see within range into a labyrinthine demiplane. The target remains there for the
  // duration or until it escapes the maze."
  [MAZE]: { on: "target", leaves: [long("gone", 10, { breaks: true })], most: 1, named: true, says: MAZE_KEEPS },
  "Dominate Monster": { on: "fail", leaves: monsterLeaves, most: 1, fought: true, lasts: monsterLasts, endsSaved: true, says: DOMINATE_KEEPS },
  [POWER_STUN]: { on: "target", leaves: [], byHp: stunLeaves, most: 1, named: true, says: POWER_KEEPS[POWER_STUN]! },
  // ---- level 9
  // "For the duration, the target has Advantage on D20 Tests, and other creatures have Disadvantage on attack rolls
  // against it. The spell ends early if you cast it again." Eight hours, and nobody concentrates on it.
  Foresight: { on: "target", leaves: [long("bold", 480), long("steeled", 480), long("enhanced", 480, { ability: "any" }), long("blurred", 480)], most: 1 },
};

const byName = new Map(Object.entries(SPELL_LEAVES).map(([name, l]) => [name.toLowerCase(), l]));

const ownLeft = new WeakMap<object, SpellLeaves | undefined>();
/** What one of the world's own leaves (docs/rulebook.md R200). */
function ownLeavesOf(name: string): SpellLeaves | undefined {
  const does = ownDoes(name);
  if (!does) return undefined;
  if (!ownLeft.has(does)) ownLeft.set(does, ownLeaves(does));
  return ownLeft.get(does);
}

/** What a spell leaves, by its name; nothing for a spell the app does not keep anything of. */
export const spellLeaves = (name: string): SpellLeaves | undefined => byName.get(name.trim().toLowerCase()) ?? ownLeavesOf(name);

/** What a casting's line says where the casting is the Dash action as well (Expeditious Retreat). */
export const dashesSays = (who: string): string => `${who} takes the Dash action with it.`;

/**
 * Whether what a spell of this name leaves asks a saving throw after its damage as each of their turns begins
 * (Searing Smite). In a fight the app rolls it by itself; outside one there are no turns, and it is rolled by hand.
 */
export const savedAtStart = (name: string): boolean => (spellLeaves(name)?.leaves ?? []).some((l) => l.starts?.save !== undefined);
/** What the Cast form says of such a saving throw, in place of sending the player to "It is already cast" for it. */
export const SAVED_AT_START = 'Its saving throw comes as each of their turns begins. In a fight the app deals that damage and rolls the saving throw by itself; outside one, tick "It is already cast" for it.';

/** The same for one that takes hold with no roll, and asks a saving throw as each of their turns ends (Power Word Stun). */
export const savedAtEnd = (name: string): boolean => (spellLeaves(name)?.byHp?.(1) ?? []).some((l) => l.again !== undefined) && spellLeaves(name)?.on === "target";
export const SAVED_AT_END = 'It asks no roll as it is cast. The saving throw that ends it comes as each of their turns ends: in a fight the app rolls it by itself; outside one, tick "It is already cast" for it.';

/** What a spell of this name has ride on a condition it leaves: taken off whoever that condition is taken off. */
export const ridersOf = (name: string, what: GivenId): GivenId[] => (spellLeaves(name)?.leaves ?? []).filter((l) => l.with === what).map((l) => l.what);

/** The most creatures a casting with this spell slot is for; 0 when the spell names no number. */
export function spellMost(name: string, spellLevel: number, slot: number): number {
  const l = spellLeaves(name);
  if (!l?.most) return 0;
  return l.most + (l.more && spellLevel > 0 ? Math.max(0, slot - spellLevel) : 0);
}

const WHEN: Readonly<Record<SpellLeaves["on"], string>> = {
  fail: "On a failed saving throw: ",
  hit: "On a hit: ",
  target: "",
  self: "",
};

/**
 * What the app will keep of a casting in a fight, in words for the form it is cast from, before anyone is chosen.
 * `held` is whether this casting is held with Concentration.
 */
export function spellKeeps(name: string, caster: string, held: boolean): string {
  const l = spellLeaves(name);
  if (!l) return "";
  if (l.says) return l.says;
  const within = l.area ? l.leaves.find((leave) => leave.what === "within" && leave.enters) : undefined;
  if (within?.enters && within.around) return aroundKeeps(name, ABILITY_WORDS[within.enters.ability] ?? "", within.out ?? 0, within.enters.hurts, l.leaves.some((leave) => leave.what === "speed" && leave.amount === "half"));
  if (within?.enters?.begins) {
    const fails = within.enters.leaves;
    const conditions = fails.filter((x) => (GIVEN_CONDITIONS as readonly string[]).includes(x.what)).map((x) => `${x.what[0]!.toUpperCase()}${x.what.slice(1)}`);
    // Stinking Cloud: "The cloud is Heavily Obscured."
    return `${beginsKeeps(name, ABILITY_WORDS[within.enters.ability] ?? "", within.out ?? 0, held, conditions, fails.some((x) => x.what === "no-action"))}${isObscured(name) ? ` ${hidesKeeps(name)}` : ""}`;
  }
  // An area that hurts whoever travels in it (Spike Growth).
  const walks = l.area ? l.leaves.find((leave) => leave.what === "within" && leave.walks) : undefined;
  if (walks?.walks) return walksKeeps(name, walks.out ?? 0, held, walks.walks);
  // An area that only hides whoever stands in it (Fog Cloud, Darkness).
  const hides = l.area && isObscured(name) ? l.leaves.find((leave) => leave.what === "within" && !leave.enters) : undefined;
  if (hides) return hiddenKeeps(name, hides.out ?? 0, held, hides.outMore ?? 0);
  // An area that throws to the ground whoever fails (Sleet Storm), which is Heavily Obscured besides.
  if (within?.enters?.leaves.some((x) => x.what === "prone")) return `${fallsKeeps(name, ABILITY_WORDS[within.enters.ability] ?? "", within.out ?? 0, held, within.enters.drops === true)}${isObscured(name) ? ` ${hidesKeeps(name)}` : ""}`;
  if (within?.enters) return areaKeeps(name, ABILITY_WORDS[within.enters.ability] ?? "", within.out ?? 0, within.enters.leaves.some((x) => x.breaks), held);
  const who = l.on === "self" ? caster : "the target";
  const Who = `${who[0]!.toUpperCase()}${who.slice(1)}`;
  const said = l.leaves.map((leave) => {
    const [g] = givenFrom([{ ...leave, ...(leave.amount !== undefined ? { amount: typeof leave.amount === "number" ? leave.amount : 0 } : {}) }], { personId: 0, who, speed: 0 }, 0, name, leave.again ? { ability: "", dc: 0 } : undefined, { held });
    const words = givenWords(g!);
    if (leave.amount === "half") return words.replace(`${Who} has 0 feet more Speed`, `${Who}'s Speed is halved`);
    if (leave.amount === "all") return words.replace(`${Who} has 0 feet more Speed`, `${Who}'s Speed is 0`);
    return words;
  });
  const then = l.leaves.flatMap((leave) => leave.then ?? []).map((t) => givenWords(givenFrom([t], { personId: 0, who, speed: 0 }, 0, name, undefined, { held })[0]!));
  const saved = (l.saved ?? []).map((s) => givenWords(givenFrom([s], { personId: 0, who, speed: 0 }, 0, name, undefined, { held: false })[0]!));
  const stands = l.stands?.find((s) => s.what === "within");
  const stays = stands?.enters ? ` ${standsKeeps(name, ABILITY_WORDS[stands.enters.ability] ?? "", stands.out ?? 0, held, stands.enters.hurts)}` : stands ? ` ${standsOnly(name, stands.out ?? 0, held)}` : "";
  // A spell that leaves nothing but where they stand says only that.
  if (l.leaves.length === 0 && !l.saved && !l.endsSaved) return `${stays.trim()}${l.steers ? ` ${steersKeeps(name)}` : ""}`;
  const runs = l.dashes ? ` In a fight ${who} takes the Dash action as it is cast.` : "";
  return `${WHEN[l.on]}${said.join(" ")}${then.length > 0 ? ` If that saving throw fails: ${then.join(" ")}` : ""}${saved.length > 0 ? ` On a successful one: ${saved.join(" ")}` : ""}${l.endsSaved ? ` On a successful one ${name} ends.` : ""}${stays}${runs}`;
}

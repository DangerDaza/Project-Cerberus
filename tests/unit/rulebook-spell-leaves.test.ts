// What a spell leaves on whom it takes hold of (docs/rulebook.md R64): a
// condition, Armor Class, Speed, a d4 on their rolls, an opening for an
// attack; how long it lasts and what ends it. Each entry of the list is held
// against the spell's own sentence in the book.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { givenWords, lastingAmount, lastingDice, lastingLean, lastingOf, savesDue, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { UNTIL_DISPELLED } from "../../src/shared/rulebook-lamps.ts";
import { SPELL_LEAVES, spellKeeps, spellLeaves, spellMost } from "../../src/shared/rulebook-spell-leaves.ts";
import type { SpellEntry } from "../../src/shared/rulebook.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView, effectOf } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (what: string): never => {
  throw new Error(what);
};
const spells = book.ofKind("spell") as SpellEntry[];
const entryOf = (name: string): SpellEntry => spells.find((s) => s.name === name) ?? fail(`no spell ${name}`);
const words = (name: string): string =>
  JSON.stringify(book.section(entryOf(name).section)?.section.blocks ?? fail(`no section for ${name}`))
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-");

describe("what the book says of each spell on the list", () => {
  /** The sentence of each spell that says what it leaves, and for how long. */
  const SAID: Record<string, string[]> = {
    "Ray of Frost": ["On a hit, it takes 1d8 Cold damage, and its Speed is reduced by 10 feet until the start of your next turn."],
    Polymorph: [
      "The target must succeed on a Wisdom saving throw or shape-shift into a Beast form for the duration.",
      "The target gains a number of Temporary Hit Points equal to the Hit Points of the Beast form. These Temporary Hit Points vanish if any remain when the spell ends. The spell ends early on the target if it has no Temporary Hit Points left.",
    ],
    "True Polymorph": [
      "The transformation lasts for the duration or until the target dies or is destroyed, but if you maintain Concentration on this spell for the full duration, the spell lasts until dispelled.",
    ],
    Shapechange: ["You shape-shift into another creature for the duration or until you take a Magic action to shape-shift into a different eligible form."],
    "Animal Shapes": ["Each target shape-shifts into a Large or smaller Beast of your choice that has a Challenge Rating of 4 or lower.", "The transformation lasts for the duration or until the target ends it as a Bonus Action."],
    "Chill Touch": ["On a hit, the target takes 1d10 Necrotic damage, and it can't regain Hit Points until the end of your next turn."],
    "Shocking Grasp": ["On a hit, the target takes 1d8 Lightning damage, and it can't make Opportunity Attacks until the start of its next turn."],
    "Vicious Mockery": ["The target must succeed on a Wisdom saving throw or take 1d6 Psychic damage and have Disadvantage on the next attack roll it makes before the end of its next turn."],
    "Animal Friendship": ["The target must succeed on a Wisdom saving throw or have the Charmed condition for the duration.", "If you or one of your allies deals damage to the target, the spells ends."],
    "Charm Person": [
      "One Humanoid you can see within range makes a Wisdom saving throw. It does so with Advantage if you or your allies are fighting it.",
      "On a failed save, the target has the Charmed condition until the spell ends or until you or your allies damage it.",
    ],
    "Charm Monster": [
      "One creature you can see within range makes a Wisdom saving throw. It does so with Advantage if you or your allies are fighting it.",
      "On a failed save, the target has the Charmed condition until the spell ends or until you or your allies damage it.",
    ],
    Invisibility: ["A creature you touch has the Invisible condition until the spell ends. The spell ends early immediately after the target makes an attack roll, deals damage, or casts a spell."],
    "Greater Invisibility": ["A creature you touch has the Invisible condition until the spell ends."],
    Bane: ["Up to three creatures of your choice", "Whenever a target that fails this save makes an attack roll or a saving throw before the spell ends, the target must subtract 1d4 from the attack roll or save."],
    Bless: ["You bless up to three creatures within range. Whenever a target makes an attack roll or a saving throw before the spell ends, the target adds 1d4 to the attack roll or save."],
    "Color Spray": ["must succeed on a Constitution saving throw or have the Blinded condition until the end of your next turn."],
    Command: ["You speak a one-word command to a creature you can see within range. The target must succeed on a Wisdom saving throw or follow the command on its next turn."],
    "Ensnaring Strike": [
      "On a failed save, the target has the Restrained condition until the spell ends.",
      "While Restrained, the target takes 1d6 Piercing damage at the start of each of its turns.",
      "The target or a creature within reach of it can take an action to make a Strength (Athletics) check against your spell save DC. On a success, the spell ends.",
      "The damage increases by 1d6 for each spell slot level above 1.",
    ],
    Entangle: [
      "Grasping plants sprout from the ground in a 20-foot square within range. For the duration, these plants turn the ground in the area into Difficult Terrain.",
      "must succeed on a Strength saving throw or have the Restrained condition until the spell ends.",
      "A Restrained creature can take an action to make a Strength (Athletics) check against your spell save DC. On a success, it frees itself from the grasping plants and is no longer Restrained by them.",
    ],
    "Expeditious Retreat": ["You take the Dash action, and until the spell ends, you can take that action again as a Bonus Action."],
    "Faerie Fire": ["Each creature in the Cube is also outlined if it fails a Dexterity saving throw.", "Attack rolls against an affected creature or object have Advantage if the attacker can see it."],
    Goodberry: ["Ten berries appear in your hand and are infused with magic for the duration.", "Uneaten berries disappear when the spell ends."],
    Grease: [
      "Nonflammable grease covers the ground in a 10-foot square centered on a point within range and turns it into Difficult Terrain for the duration.",
      "each creature standing in its area must succeed on a Dexterity saving throw or have the Prone condition.",
      "A creature that enters the area or ends its turn there must also succeed on that save or fall Prone.",
    ],
    "Guiding Bolt": ["On a hit, it takes 4d6 Radiant damage, and the next attack roll made against it before the end of your next turn has Advantage."],
    "Hideous Laughter": [
      "One creature of your choice that you can see within range makes a Wisdom saving throw. On a failed save, it has the Prone and Incapacitated conditions for the duration.",
      "it can't end the Prone condition on itself",
      "At the end of each of its turns and each time it takes damage, it makes another Wisdom saving throw.",
      "On a successful save, the spell ends.",
    ],
    Longstrider: ["You touch a creature. The target's Speed increases by 10 feet until the spell ends."],
    Fly: ["You touch a willing creature. For the duration, the target gains a Fly Speed of 60 feet and can hover. When the spell ends, the target falls if it is still aloft unless it can stop the fall."],
    Levitate: [
      "One creature or loose object of your choice that you can see within range rises vertically up to 20 feet and remains suspended there for the duration.",
      "An unwilling creature that succeeds on a Constitution saving throw is unaffected.",
      "The target can move only by pushing or pulling against a fixed object or surface within reach",
    ],
    "Gust of Wind": [
      "Each creature in the Line must succeed on a Strength saving throw or be pushed 15 feet away from you in a direction following the Line. A creature that ends its turn in the Line must make the same save.",
      "As a Bonus Action on your later turns, you can change the direction in which the Line blasts from you.",
    ],
    "Flaming Sphere": [
      "Any creature that ends its turn within 5 feet of the sphere makes a Dexterity saving throw, taking 2d6 Fire damage on a failed save or half as much damage on a successful one.",
      "As a Bonus Action, you can move the sphere up to 30 feet, rolling it along the ground.",
      "The damage increases by 1d6 for each spell slot level above 2.",
    ],
    Moonbeam: [
      "When the Cylinder appears, each creature in it makes a Constitution saving throw. On a failed save, a creature takes 2d10 Radiant damage",
      "On a successful save, a creature takes half as much damage only.",
      "A creature also makes this save when the spell's area moves into its space and when it enters the spell's area or ends its turn there. A creature makes this save only once per turn.",
      "you can take a Magic action on later turns to move the Cylinder up to 60 feet.",
    ],
    "Spirit Guardians": [
      "Protective spirits flit around you in a 15-foot Emanation for the duration.",
      "When you cast this spell, you can designate creatures to be unaffected by it.",
      "Any other creature's Speed is halved in the Emanation, and whenever the Emanation enters a creature's space and whenever a creature enters the Emanation or ends its turn there, the creature must make a Wisdom saving throw.",
      "On a failed save, the creature takes 3d8 Radiant damage (if you are good or neutral) or 3d8 Necrotic damage (if you are evil). On a successful save, the creature takes half as much damage. A creature makes this save only once per turn.",
    ],
    "Sleet Storm": [
      "Until the spell ends, sleet falls in a 40-foot-tall, 20-foot-radius Cylinder centered on a point you choose within range. The area is Heavily Obscured, and exposed flames in the area are doused.",
      "Ground in the Cylinder is Difficult Terrain. When a creature enters the Cylinder for the first time on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Prone condition and lose Concentration.",
    ],
    "Spike Growth": [
      "The ground in a 20-foot-radius Sphere centered on a point within range sprouts hard spikes and thorns. The area becomes Difficult Terrain for the duration. When a creature moves into or within the area, it takes 2d4 Piercing damage for every 5 feet it travels.",
    ],
    "Stinking Cloud": [
      "You create a 20-foot-radius Sphere of yellow, nauseating gas centered on a point within range.",
      "Each creature that starts its turn in the Sphere must succeed on a Constitution saving throw or have the Poisoned condition until the end of the current turn.",
      "While Poisoned in this way, the creature can't take an action or a Bonus Action.",
    ],
    "Mage Armor": ["Until the spell ends, the target's base AC becomes 13 plus its Dexterity modifier.", "The spell ends early if the target dons armor."],
    Aid: [
      "Choose up to three creatures within range. Each target's Hit Point maximum and current Hit Points increase by 5 for the duration.",
      "Each target's Hit Points increase by 5 for each spell slot level above 2.",
    ],
    Barkskin: ["Until the spell ends, the target's skin assumes a bark-like appearance, and the target has an Armor Class of 17 if its AC is lower than that."],
    "Ray of Sickness": ["On a hit, the target takes 2d8 Poison damage and has the Poisoned condition until the end of your next turn."],
    Sanctuary: [
      "You ward a creature within range. Until the spell ends, any creature who targets the warded creature with an attack roll or a damaging spell must succeed on a Wisdom saving throw or either choose a new target or lose the attack or spell.",
      "The spell ends if the warded creature makes an attack roll, casts a spell, or deals damage.",
    ],
    Shield: ["Until the start of your next turn, you have a +5 bonus to AC"],
    "Shield of Faith": ["A shimmering field surrounds a creature of your choice within range, granting it a +2 bonus to AC for the duration."],
    Sleep: [
      "must succeed on a Wisdom saving throw or have the Incapacitated condition until the end of its next turn, at which point it must repeat the save.",
      "If the target fails the second save, the target has the Unconscious condition for the duration.",
      "The spell ends on a target if it takes damage",
    ],
    "Blindness/Deafness": [
      "One creature that you can see within range must succeed on a Constitution saving throw, or it has the Blinded or Deafened condition (your choice) for the duration.",
      "At the end of each of its turns, the target repeats the save, ending the spell on itself on a success.",
    ],
    Blur: ["For the duration, any creature has Disadvantage on attack rolls against you."],
    Darkness: ["For the duration, magical Darkness spreads from a point within range and fills a 15-foot-radius Sphere. Darkvision can't see through it, and nonmagical light can't illuminate it."],
    "Enhance Ability": [
      "You touch a creature and choose Strength, Dexterity, Intelligence, Wisdom, or Charisma. For the duration, the target has Advantage on ability checks using the chosen ability.",
      "You can target one additional creature for each spell slot level above 2.",
    ],
    "Fog Cloud": ["You create a 20-foot-radius Sphere of fog centered on a point within range. The Sphere is Heavily Obscured.", "The fog's radius increases by 20 feet for each spell slot level above 1."],
    "Mirror Image": [
      "Three illusory duplicates of yourself appear in your space.",
      "Each time a creature hits you with an attack roll during the spell's duration, roll a d6 for each of your remaining duplicates.",
      "If any of the d6s rolls a 3 or higher, one of the duplicates is hit instead of you, and the duplicate is destroyed.",
      "The spell ends when all three duplicates are destroyed.",
    ],
    "Divine Favor": ["Until the spell ends, your attacks with weapons deal an extra 1d4 Radiant damage on a hit."],
    "Guardian of Faith": ["Any enemy that moves to a space within 10 feet of the guardian for the first time on a turn or starts its turn there makes a Dexterity saving throw, taking 20 Radiant damage on a failed save or half as much damage on a successful one."],
    "Magic Weapon": ["You touch a nonmagical weapon. Until the spell ends, that weapon becomes a magic weapon with a +1 bonus to attack rolls and damage rolls."],
    Shillelagh: ["A Club or Quarterstaff you are holding is imbued with nature's power. For the duration, you can use your spellcasting ability instead of Strength for the attack and damage rolls of melee attacks using that weapon, and the weapon's damage die becomes a d8."],
    "Hold Person": [
      "Choose a Humanoid that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration.",
      "At the end of each of its turns, the target repeats the save, ending the spell on itself on a success.",
    ],
    "Ray of Enfeeblement": [
      "On a successful save, the target has Disadvantage on the next attack roll it makes until the start of your next turn.",
      "On a failed save, the target has Disadvantage on Strength-based D20 Tests for the duration. During that time, it also subtracts 1d8 from all its damage rolls. The target repeats the save at the end of each of its turns, ending the spell on a success.",
    ],
    Web: [
      "The webs fill a 20-foot Cube there for the duration. The webs are Difficult Terrain, and the area within them is Lightly Obscured.",
      "The first time a creature enters the webs on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the webs or until it breaks free.",
      "A creature Restrained by the webs can take an action to make a Strength (Athletics) check against your spell save DC. If it succeeds, it is no longer Restrained.",
    ],
    "Shining Smite": ["The target hit by the strike", "Until the spell ends, the target sheds Bright Light in a 5-foot radius, attack rolls against it have Advantage"],
    "Searing Smite": [
      "At the start of each of its turns until the spell ends, the target takes 1d6 Fire damage and then makes a Constitution saving throw. On a failed save, the spell continues. On a successful save, the spell ends.",
      "All the damage increases by 1d6 for each spell slot level above 1.",
    ],
    Fear: ["must succeed on a Wisdom saving throw or drop whatever it is holding and have the Frightened condition for the duration."],
    "Hypnotic Pattern": [
      "must succeed on a Wisdom saving throw or have the Charmed condition for the duration. While Charmed, the creature has the Incapacitated condition and a Speed of 0.",
      "The spell ends for an affected creature if it takes any damage",
    ],
    Haste: [
      "Choose a willing creature that you can see within range.",
      "Until the spell ends, the target's Speed is doubled, it gains a +2 bonus to Armor Class, it has Advantage on Dexterity saving throws, and it gains an additional action on each of its turns.",
      "When the spell ends, the target is Incapacitated and has a Speed of 0 until the end of its next turn, as a wave of lethargy washes over it.",
    ],
    Slow: [
      "up to six creatures of your choice",
      "An affected target's Speed is halved, it takes a -2 penalty to AC and Dexterity saving throws, and it can't take Reactions.",
      "On its turns, it can take either an action or a Bonus Action, not both, and it can make only one attack if it takes the Attack action.",
      "An affected target repeats the save at the end of each of its turns, ending the spell on itself on a success.",
    ],
    "Protection from Evil and Good": [
      "Until the spell ends, one willing creature you touch is protected against creatures that are Aberrations, Celestials, Elementals, Fey, Fiends, or Undead.",
      "Creatures of those types have Disadvantage on attack rolls against the target. The target also can't be possessed by or gain the Charmed or Frightened conditions from them.",
    ],
    "Protection from Poison": ["For the duration, the target has Advantage on saving throws to avoid or end the Poisoned condition, and it has Resistance to Poison damage."],
    "Protection from Energy": ["For the duration, the willing creature you touch has Resistance to one damage type of your choice: Acid, Cold, Fire, Lightning, or Thunder."],
    Stoneskin: ["Until the spell ends, one willing creature you touch has Resistance to Bludgeoning, Piercing, and Slashing damage."],
    "Phantasmal Force": [
      "On a failed save, you create a phantasmal object, creature, or other phenomenon that is no larger than a 10-foot Cube and that is perceivable only to the target for the duration.",
      "If the check succeeds, the target realizes that the phantasm is an illusion, and the spell ends.",
    ],
    "Phantasmal Killer": [
      "On a failed save, the target takes 4d10 Psychic damage and has Disadvantage on ability checks and attack rolls for the duration. On a successful save, the target takes half as much damage, and the spell ends.",
      "For the duration, the target makes a Wisdom saving throw at the end of each of its turns. On a failed save, it takes the Psychic damage again. On a successful save, the spell ends.",
    ],
    "Flesh to Stone": [
      "On a failed save, it has the Restrained condition for the duration. On a successful save, its Speed is 0 until the start of your next turn.",
      "If it successfully saves against this spell three times, the spell ends. If it fails its saves three times, it is turned to stone and has the Petrified condition for the duration.",
      "If you maintain your Concentration on this spell for the entire possible duration, the target is Petrified until the condition is ended by",
    ],
    "Irresistible Dance": [
      "On a successful save, the target dances comically until the end of its next turn, during which it must spend all its movement to dance in place.",
      "On a failed save, the target has the Charmed condition for the duration. While Charmed, the target dances comically, must use all its movement to dance in place, and has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it.",
    ],
    "Divine Word": ["On a failed save, a target that has 50 Hit Points or fewer suffers an effect based on its current Hit Points"],
    "Power Word Stun": ["If the target has 150 Hit Points or fewer, it has the Stunned condition. Otherwise, its Speed is 0 until the start of your next turn."],
    Foresight: ["For the duration, the target has Advantage on D20 Tests, and other creatures have Disadvantage on attack rolls against it. The spell ends early if you cast it again."],
    Suggestion: ["The target must succeed on a Wisdom saving throw or have the Charmed condition for the duration or until you or your allies deal damage to the target. The Charmed target pursues the suggestion to the best of its ability."],
    "Mass Suggestion": ["Each target must succeed on a Wisdom saving throw or have the Charmed condition for the duration or until you or your allies deal damage to the target.", "to twelve or fewer creatures you can see within range that can hear and understand you"],
    "Dominate Beast": ["One Beast you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the duration. The target has Advantage on the save if you or your allies are fighting it. Whenever the target takes damage, it repeats the save, ending the spell on itself on a success."],
    "Dominate Person": ["One Humanoid you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the duration. The target has Advantage on the save if you or your allies are fighting it. Whenever the target takes damage, it repeats the save, ending the spell on itself on a success."],
    "Dominate Monster": ["One creature you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the duration. The target has Advantage on the save if you or your allies are fighting it. Whenever the target takes damage, it repeats the save, ending the spell on itself on a success."],
    Compulsion: ["Each creature of your choice that you can see within range must succeed on a Wisdom saving throw or have the Charmed condition until the spell ends.", "After moving in this way, a target repeats the save, ending the spell on itself on a success."],
    Confusion: ["that target can't take Bonus Actions or Reactions and must roll 1d10 at the start of each of its turns to determine its behavior for that turn", "At the end of each of its turns, an affected target repeats the save, ending the spell on itself on a success."],
    Eyebite: ["One creature of your choice within 60 feet of you that you can see must succeed on a Wisdom saving throw or be affected by one of the following effects of your choice for the duration.", "It wakes up if it takes any damage or if another creature takes an action to shake it awake."],
    "Calm Emotions": ["must succeed on a Charisma saving throw or be affected by one of the following effects (choose for each creature)", "This indifference ends if the target takes damage or witnesses its allies taking damage."],
    "Warding Bond": ["While the target is within 60 feet of you, it gains a +1 bonus to AC and saving throws, and it has Resistance to all damage. Also, each time it takes damage, you take the same amount of damage.", "The spell ends if you drop to 0 Hit Points or if you and the target become separated by more than 60 feet. It also ends if the spell is cast again on either of the connected creatures."],
    "Beacon of Hope": ["Choose any number of creatures within range. For the duration, each target has Advantage on Wisdom saving throws and Death Saving Throws and regains the maximum number of Hit Points possible from any healing."],
    Blink: ["Roll 1d6 at the end of each of your turns for the duration. On a roll of 4–6, you vanish from your current plane of existence and appear in the Ethereal Plane", "You return to the other plane at the start of your next turn"],
    Banishment: ["must succeed on a Charisma saving throw or be transported to a harmless demiplane for the duration. While there, the target has the Incapacitated condition.", "If the target is an Aberration, a Celestial, an Elemental, a Fey, or a Fiend, the target doesn't return if the spell lasts for 1 minute.", "You can target one additional creature for each spell slot level above 4."],
    "Death Ward": ["The first time the target would drop to 0 Hit Points before the spell ends, the target instead drops to 1 Hit Point, and the spell ends.", "that effect is negated against the target, and the spell ends."],
    "Alter Self": ["You alter your physical form. Choose one of the following options. Its effects last for the duration, during which you can take a Magic action to replace the option you chose with a different one."],
    "Water Breathing": ["This spell grants up to ten willing creatures of your choice within range the ability to breathe underwater until the spell ends."],
    "Fire Shield": ["The warm shield grants you Resistance to Cold damage, and the chill shield grants you Resistance to Fire damage.", "whenever a creature within 5 feet of you hits you with a melee attack roll, the shield erupts with flame. The attacker takes 2d8 Fire damage from a warm shield or 2d8 Cold damage from a chill shield."],
    "Freedom of Movement": ["the target's movement is unaffected by Difficult Terrain, and spells and other magical effects can neither reduce the target's Speed nor cause the target to have the Paralyzed or Restrained conditions.", "the target can spend 5 feet of movement to automatically escape from nonmagical restraints, such as manacles or a creature imposing the Grappled condition on it.", "You can target one additional creature for each spell slot level above 4."],
    "Resilient Sphere": ["encloses a Large or smaller creature or object within range. An unwilling creature must succeed on a Dexterity saving throw or be enclosed for the duration.", "can pass through the barrier, in or out"],
    "Holy Aura": ["While in the aura, creatures of your choice have Advantage on all saving throws, and other creatures have Disadvantage on attack rolls against them.", "when a Fiend or an Undead hits an affected creature with a melee attack roll, the attacker must succeed on a Constitution saving throw or have the Blinded condition until the end of its next turn."],
    Maze: ["The target remains there for the duration or until it escapes the maze.", "it makes a DC 20 Intelligence (Investigation) check. If it succeeds, it escapes, and the spell ends."],
    "Bestow Curse": ["You touch a creature, which must succeed on a Wisdom saving throw or become cursed for the duration."],
    "Enlarge/Reduce": ["If the target is an unwilling creature, it can make a Constitution saving throw. On a successful save, the spell has no effect."],
    Light: ["You touch one Large or smaller object that isn't being worn or carried by someone else. Until the spell ends, the object sheds Bright Light in a 20-foot radius and Dim Light for an additional 20 feet."],
    "Continual Flame": ["A flame springs from an object that you touch.", "casts Bright Light in a 20-foot radius and Dim Light for an additional 20 feet"],
    "Produce Flame": ["A flickering flame appears in your hand and remains there for the duration.", "it sheds Bright Light in a 20-foot radius and Dim Light for an additional 20 feet."],
    "Flame Blade": ["You evoke a fiery blade in your free hand.", "it lasts for the duration", "The flaming blade sheds Bright Light in a 10-foot radius and Dim Light for an additional 10 feet."],
    "Starry Wisp": ["until the end of your next turn, it emits Dim Light in a 10-foot radius and can't benefit from the Invisible condition."],
    Darkvision: ["For the duration, a willing creature you touch has Darkvision with a range of 150 feet."],
    "Dispel Evil and Good": ["For the duration, Celestials, Elementals, Fey, Fiends, and Undead have Disadvantage on attack rolls against you."],
    "Hold Monster": [
      "Choose a creature that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration.",
      "At the end of each of its turns, the target repeats the save, ending the spell on itself on a success.",
    ],
  };

  it("has a sentence for every spell on the list, and every sentence is in the book", () => {
    expect(Object.keys(SAID).sort()).toEqual(Object.keys(SPELL_LEAVES).sort());
    for (const [name, said] of Object.entries(SAID)) for (const s of said) expect(words(name), `${name}: ${s}`).toContain(s);
  });

  it("lasts as long as the spell's Duration: a minute for a spell of up to a minute, and its own minutes for a longer one", () => {
    // "Concentration, up to 10 minutes", "1 hour", "8 hours", in minutes.
    const minutesOf = (duration: string): number => {
      if (duration === "Until dispelled") return UNTIL_DISPELLED;
      const m = /(\d+) (minute|hour)s?$/.exec(duration) ?? fail(`no time in ${duration}`);
      return Number(m[1]) * (m[2] === "hour" ? 60 : 1);
    };
    for (const [name, l] of Object.entries(SPELL_LEAVES)) {
      const duration = entryOf(name).duration;
      // Where everyone it was cast around stands afterwards lasts as long as the spell does, too.
      for (const leave of [...l.leaves, ...l.leaves.flatMap((x) => x.then ?? []), ...l.leaves.flatMap((x) => x.enters?.leaves ?? []), ...(l.stands ?? [])]) {
        if (leave.until === "minute") expect(duration, name).toMatch(/^(Concentration, up to )?1 minute$/);
        // Longer than a minute: it outlasts the fight, and says for how long. An area that stays is kept only in a
        // fight, where the turns are that begin in it: it lasts the fight, and says no minutes.
        // Stone stays stone past the minute, "until the condition is ended by Greater Restoration or similar magic".
        if (name === "Flesh to Stone" && leave.what === "petrified") {
          expect(leave, name).toEqual({ what: "petrified", until: "fight" });
          continue;
        }
        if (leave.until === "fight" && !l.area) expect(leave.minutes, name).toBe(minutesOf(duration));
        if (leave.until === "fight" && l.area) expect(minutesOf(duration), name).toBeGreaterThan(1);
        if (l.area) expect(leave.minutes, name).toBeUndefined();
        if (leave.minutes !== undefined) expect(leave.until, name).toBe("fight");
      }
      // What ends with a turn is said in the spell's own sentence, read above; such a spell is over at once or in a round.
      // A spell that leaves nothing but where they stand (Moonbeam) lasts as long as that does, checked above.
      if (l.leaves.length > 0 && l.leaves.every((x) => x.until !== "minute" && x.until !== "fight") && name !== "Sleep" && name !== "Grease") expect(duration, name).toMatch(/^(Instantaneous|1 round)$/);
    }
  });

  it("is for as many creatures as the spell says, with one more for each spell slot level above its own where it says so", () => {
    for (const [name, l] of Object.entries(SPELL_LEAVES)) {
      const more = /one additional (creature|Humanoid|Beast) for each spell slot level above/.test(words(name));
      expect(!!l.more, name).toBe(more);
    }
    expect(spellMost("Bless", 1, 1)).toBe(3);
    expect(spellMost("Bless", 1, 3)).toBe(5);
    expect(spellMost("Hold Person", 2, 2)).toBe(1);
    expect(spellMost("Hold Person", 2, 4)).toBe(3);
    expect(spellMost("Slow", 3, 5)).toBe(6);
    expect(spellMost("Entangle", 1, 1)).toBe(0);
    expect(spellMost("Fireball", 3, 3)).toBe(0);
  });

  it("takes hold the way the app rolls the spell: a saving throw for one that fails, a spell attack for one that hits, no roll for the rest", () => {
    for (const [name, l] of Object.entries(SPELL_LEAVES)) {
      const effect = effectOf(entryOf(name));
      if (l.on === "fail") expect(effect?.save, name).toBeTruthy();
      if (l.on === "fail") expect(effect?.when, name).toBe("cast");
      if (l.on === "hit") expect(effect?.attack, name).toBeTruthy();
      // Nothing is rolled as it is cast. Sanctuary's saving throw is made later, by whoever attacks its target (ward.ts).
      if ((l.on === "target" || l.on === "self") && !l.area) expect(effect === null || effect.when === "later", name).toBe(true);
      // An area that stays: the saving throw the app rolls at the casting outside a fight is the one a turn begins with in one.
      if (l.area) expect(effect?.save, name).toBe(l.leaves.find((x) => x.enters)?.enters?.ability);
      // What is made again is the spell's own saving throw.
      if (l.leaves.some((x) => x.again)) expect(effect?.save, name).toBeTruthy();
    }
    expect(spellLeaves("hold person")).toBe(SPELL_LEAVES["Hold Person"]);
    expect(spellLeaves("Fireball")).toBeUndefined();
  });

  it("the same spell cast twice does not add up", () => {
    expect(JSON.stringify(book.section("spells/casting-spells/effects/combining-spell-effects")?.section.blocks).replace(/\u2019/g, "'")).toContain(
      "The effects of different spells add together while their durations overlap. In contrast, the effects of the same spell cast multiple times don't combine. Instead, the most potent effect",
    );
  });
});

describe("what a line keeps of a spell", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const start: LastingLine = { fight: { type: "start", turn: ann } };
  const turn = (who: number, round: number): LastingLine => ({ fight: { type: "turn", turn: who, round } });

  it("what a casting gives is marked as a spell's, and lasts with the spell while it is held", () => {
    const held = givenFrom(SPELL_LEAVES["Hold Person"]!.leaves, to, ann, "Hold Person", { ability: "wis", dc: 14 }, { held: true });
    expect(held).toEqual([{ what: "paralyzed", personId: bo, who: "Bo", by: ann, source: "Hold Person", until: "minute", save: { ability: "wis", dc: 14 }, cast: true, spell: "Hold Person" }]);
    expect(givenWords(held[0]!)).toBe("Bo is Paralyzed for a minute, while Hold Person is held, with a saving throw to end it as each of their turns ends.");
    // Not held: Blindness/Deafness lasts its minute whatever its caster does.
    expect(givenFrom(SPELL_LEAVES["Blindness/Deafness"]!.leaves, to, ann, "Blindness/Deafness", { ability: "con", dc: 14 }, { held: false })[0]).not.toHaveProperty("spell");
    // Letting the spell go ends it; casting another spell that needs Concentration does too.
    const on = (after: LastingLine[]): Given[] => lastingOf([start, { gives: held }, ...after]);
    expect(on([])).toHaveLength(1);
    expect(on([{ held: { personId: ann, kept: false } }])).toEqual([]);
    expect(on([{ cast: { personId: ann, concentration: true, how: "slot", results: [] } }])).toEqual([]);
    expect(on([{ cast: { personId: ann, concentration: true, how: "again", results: [] } }])).toHaveLength(1);
    expect(on([{ cast: { personId: cy, concentration: true, how: "slot", results: [] } }])).toHaveLength(1);
  });

  it("Speed halved and Speed of 0 are worked out from the Speed they have", () => {
    const slowed = givenFrom(SPELL_LEAVES.Slow!.leaves, to, ann, "Slow", { ability: "wis", dc: 14 }, { held: true });
    expect(slowed.map((g) => [g.what, g.amount])).toEqual([["speed", -15], ["ac", -2], ["no-reaction", undefined], ["slowed", undefined]]);
    const stilled = givenFrom(SPELL_LEAVES["Hypnotic Pattern"]!.leaves, to, ann, "Hypnotic Pattern", { ability: "wis", dc: 14 }, { held: true });
    expect(stilled.map((g) => [g.what, g.amount, g.hurt])).toEqual([["charmed", undefined, true], ["incapacitated", undefined, true], ["speed", -30, true]]);
  });

  it("Sleep's second saving throw brings Unconscious in its place when it fails", () => {
    const [drowsy] = givenFrom(SPELL_LEAVES.Sleep!.leaves, to, ann, "Sleep", { ability: "wis", dc: 14 }, { held: true });
    expect(drowsy).toMatchObject({ what: "incapacitated", until: "their-end", hurt: true, save: { ability: "wis", dc: 14 } });
    expect(drowsy!.then).toEqual([{ what: "unconscious", personId: bo, who: "Bo", by: ann, source: "Sleep", until: "minute", hurt: true, cast: true, spell: "Sleep" }]);
    const due = savesDue([drowsy!], bo);
    expect(due).toEqual([{ ability: "wis", dc: 14, by: ann, source: "Sleep", what: ["incapacitated"], then: drowsy!.then }]);
    // The line of the failed saving throw takes the first off and gives the second.
    const after = lastingOf([start, { gives: [drowsy!] }, turn(bo, 1), { lifts: [{ personId: bo, by: ann, source: "Sleep", what: "incapacitated" }], gives: [...drowsy!.then!] }]);
    expect(after.map((g) => g.what)).toEqual(["unconscious"]);
    // And damage wakes them.
    expect(lastingOf([start, { gives: [...drowsy!.then!] }, { book: { type: "damage", personId: bo, taken: 1 } }])).toEqual([]);
  });

  it("someone a spell holds on the ground does not get up as their turn begins", () => {
    const laughing = givenFrom(SPELL_LEAVES["Hideous Laughter"]!.leaves, to, ann, "Hideous Laughter", { ability: "wis", dc: 14 }, { held: true });
    expect(lastingOf([start, { gives: laughing }, turn(bo, 1)]).map((g) => g.what)).toEqual(["prone", "incapacitated"]);
    // Grease only puts them there.
    const slipped = givenFrom(SPELL_LEAVES.Grease!.leaves, to, ann, "Grease", { ability: "dex", dc: 14 }, { held: false });
    expect(lastingOf([start, { gives: slipped }]).map((g) => g.what)).toEqual(["prone"]);
    expect(lastingOf([start, { gives: slipped }, turn(bo, 1)])).toEqual([]);
  });

  it("different spells add up, the same spell twice does not, and two things of one giver stand side by side", () => {
    const faith = (by: number): Given => ({ what: "ac", personId: bo, who: "Bo", by, source: "Shield of Faith", until: "fight", amount: 2, cast: true, spell: "Shield of Faith" });
    const shield: Given = { what: "ac", personId: bo, who: "Bo", by: bo, source: "Shield", until: "start", amount: 5, cast: true };
    const stance: Given = { what: "ac", personId: bo, who: "Bo", by: bo, source: "A fighting stance", until: "fight", amount: 1 };
    expect(lastingAmount([faith(ann), faith(cy)], bo, "ac")).toBe(2);
    expect(lastingAmount([faith(ann), shield, stance], bo, "ac")).toBe(8);
    // Given by one person with two means, neither takes the other's place.
    const own = lastingOf([start, { gives: [{ ...faith(bo) }] }, { gives: [shield] }]);
    expect(own.map((g) => g.source)).toEqual(["Shield of Faith", "Shield"]);
    // The same again by the same means still takes the place of the first.
    expect(lastingOf([start, { gives: [shield] }, { gives: [shield] }])).toHaveLength(1);
  });

  it("Bless and Bane are a d4 each, once however many cast them", () => {
    const bless = (by: number): Given => ({ what: "blessed", personId: bo, who: "Bo", by, source: "Bless", until: "minute", cast: true, spell: "Bless" });
    const bane: Given = { what: "baned", personId: bo, who: "Bo", by: cy, source: "Bane", until: "minute", cast: true, spell: "Bane" };
    expect(lastingDice([bless(ann), bless(cy), bane], bo)).toEqual({ adds: ["Bless"], takes: ["Bane"] });
    expect(lastingDice([bless(ann)], ann)).toEqual({ adds: [], takes: [] });
    expect(givenWords(bless(ann))).toBe("Bo adds 1d4 to their attack rolls and saving throws for a minute, while Bless is held.");
    expect(givenWords(bane)).toBe("Bo takes 1d4 off their attack rolls and saving throws for a minute, while Bane is held.");
  });

  it("Faerie Fire gives every attack against them Advantage for as long as it lasts, and Blur Disadvantage", () => {
    const lit: Given = { what: "lit", personId: bo, who: "Bo", by: ann, source: "Faerie Fire", until: "minute", cast: true, spell: "Faerie Fire" };
    const blurred: Given = { what: "blurred", personId: ann, who: "Ann", by: ann, source: "Blur", until: "minute", cast: true, spell: "Blur" };
    expect(lastingLean([lit, blurred], cy, bo, "Bo")).toEqual({ better: ["Faerie Fire: Advantage against Bo."], worse: [] });
    expect(lastingLean([lit, blurred], bo, ann, "Ann")).toEqual({ better: [], worse: ["Blur: Disadvantage against Ann."] });
    // An attack does not use it up.
    expect(lastingOf([start, { gives: [lit] }, { attack: { personId: cy, targetId: bo, how: "melee", hit: true } }])).toHaveLength(1);
    expect(givenWords(lit)).toBe("Attack rolls against Bo have Advantage for a minute, while Faerie Fire is held.");
  });

  it("the form is told in words what the app will keep", () => {
    expect(spellKeeps("Hold Person", "Ann", true)).toBe("On a failed saving throw: The target is Paralyzed for a minute, while Hold Person is held, with a saving throw to end it as each of their turns ends.");
    expect(spellKeeps("Shield", "Ann", false)).toBe("Ann has 5 more Armor Class until the next turn of whoever did it begins.");
    expect(spellKeeps("Guiding Bolt", "Ann", false)).toBe("On a hit: The next attack against the target has Advantage until the next turn of whoever did it ends.");
    expect(spellKeeps("Slow", "Ann", true)).toContain("The target has 2 less Armor Class for a minute");
    expect(spellKeeps("Slow", "Ann", true)).toContain("The target's Speed is halved for a minute, while Slow is held");
    expect(spellKeeps("Hypnotic Pattern", "Ann", true)).toContain("The target's Speed is 0 for a minute, until they take damage, while Hypnotic Pattern is held.");
    expect(spellKeeps("Sleep", "Ann", true)).toContain("If that saving throw fails: The target is Unconscious for a minute, until they take damage, while Sleep is held.");
    expect(spellKeeps("Fireball", "Ann", false)).toBe("");
  });

  it("a card and a short line say what lasts in a word or two", () => {
    const of = (name: string, at: number): string[] => givenFrom(spellLeaves(name)!.leaves, { personId: 2, who: "Bo", speed: 30 }, at, name, { ability: "wis", dc: 13 }, { held: true }).map(givenShort);
    expect(of("Hold Person", 1)).toEqual(["paralyzed"]);
    expect(of("Bless", 1)).toEqual(["blessed, +1d4"]);
    expect(of("Bane", 1)).toEqual(["baned, -1d4"]);
    expect(of("Faerie Fire", 1)).toEqual(["outlined, easier to hit"]);
    expect(of("Shield of Faith", 1)).toEqual(["Armor Class +2"]);
    expect(of("Slow", 1)).toEqual(["Speed \u221215", "Armor Class \u22122", "no Reaction", "slowed"]);
    expect(of("Haste", 1)).toEqual(["Armor Class +2", "hasted"]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number) => dice(storyId).at(-1)!;
  // Wisdom 16 and a Proficiency Bonus of 3: a spell save DC of 14 and +6 on a spell attack.
  const scores = { str: 10, dex: 10, con: 12, int: 10, wis: 16, cha: 10 };
  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  // A sheet holds 60 spells at most: the highest are tried in rulebook-power.test.ts, those that move people in rulebook-aloft.test.ts, and Aid in rulebook-aid.test.ts.
  const KNOWN = Object.keys(SPELL_LEAVES).filter((name) => entryOf(name).level < 6 && !["Aid", "Chill Touch", "Warding Bond", "Beacon of Hope", "Blink", "Banishment", "Death Ward", "Fire Shield", "Freedom of Movement", "Resilient Sphere", "Fly", "Levitate", "Gust of Wind", "Suggestion", "Dominate Beast", "Dominate Person", "Compulsion", "Confusion", "Calm Emotions", "Bestow Curse", "Enlarge/Reduce"].includes(name));
  /** Sam casts everything on the list, with slots to spare; Sarah and Walter have their fists. Walter has Hit Points to spare. */
  const people = (): void => {
    setSheet(t.world, sam(), {
      scores,
      proficiency: 3,
      vitals: vitals(60, 9),
      attacks: [fists],
      casting: { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [...KNOWN, "Fireball"].map((name) => ({ name, per: 0, asLevel: 0 })) },
    } as never);
    setSheet(t.world, sarah(), { scores: plain, vitals: vitals(40, 5), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(200, 1), attacks: [fists] } as never);
  };
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, { writing: false });
  const cast = (storyId: number, spell: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell, targets, ...more }, { writing: false });
  const refusal = (storyId: number, spell: string, targets: number[], more: Record<string, unknown> = {}): string => {
    try {
      cast(storyId, spell, targets, more);
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const strike = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, { writing: false });
  const has = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);
  /** Sam's turn comes round again from Sarah's: hers and Walter's pass. */
  const round2 = (storyId: number): void => {
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  };
  /** Sam's turn comes round again: Sarah's and Walter's pass. */
  const round = (storyId: number): void => {
    next(storyId);
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  };

  it("Hold Person: Paralyzed on a failed saving throw, the saving throw again as each of their turns ends, and over when it succeeds", async () => {
    people();
    const storyId = await brawl();
    // Walter rolls 10 against DC 14.
    const made = cast(storyId, "Hold Person", [walter()]);
    expect(made.cast!.results[0]!.save).toMatchObject({ success: false, dc: 14 });
    expect(made.gives).toEqual([{ what: "paralyzed", personId: walter(), who: "Walter Brask", by: sam(), source: "Hold Person", until: "minute", save: { ability: "wis", dc: 14 }, cast: true, spell: "Hold Person" }]);
    expect(made.gives!.map(givenWords)).toEqual(["Walter Brask is Paralyzed for a minute, while Hold Person is held, with a saving throw to end it as each of their turns ends."]);
    expect(has(storyId, walter())).toEqual(["Paralyzed"]);
    // An attack on someone Paralyzed has Advantage.
    next(storyId);
    expect(strike(storyId, sarah(), walter()).attack!.mode).toBe("advantage");
    // His turn ends with the saving throw again: a 10 fails, and he stays held.
    next(storyId);
    next(storyId);
    const again = dice(storyId).filter((d) => d.dice.check?.personId === walter());
    expect(again).toHaveLength(1);
    expect(again[0]!.text).toContain("Saving throw for Walter Brask, Wisdom, against: Hold Person. Difficulty: 14.");
    expect(again[0]!.dice.lifts).toBeUndefined();
    expect(has(storyId, walter())).toEqual(["Paralyzed"]);
    // A round on he rolls 15, and it is over.
    next(storyId);
    next(storyId);
    bookDice.d20 = () => 15;
    next(storyId);
    expect(last(storyId).text).not.toBe("");
    expect(dice(storyId).filter((d) => d.dice.check?.personId === walter()).at(-1)!.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: "Hold Person" }]);
    expect(has(storyId, walter())).toEqual([]);
  });

  it("Hold Person ends when the caster lets it go, and is for one creature unless a higher spell slot is spent", async () => {
    people();
    const storyId = await brawl();
    expect(refusal(storyId, "Hold Person", [walter(), sarah()])).toBe("Hold Person is for one creature with a level 2 spell slot.");
    cast(storyId, "Hold Person", [walter(), sarah()], { slot: 3 });
    expect(has(storyId, walter())).toEqual(["Paralyzed"]);
    expect(has(storyId, sarah())).toEqual(["Paralyzed"]);
    castSpell(t.world, storyId, { personId: sam(), stop: true }, { writing: false });
    expect(has(storyId, walter())).toEqual([]);
    expect(has(storyId, sarah())).toEqual([]);
  });

  it("Sleep: Incapacitated until their next turn ends, then Unconscious when the second saving throw fails, until damage", async () => {
    people();
    const storyId = await brawl();
    const made = cast(storyId, "Sleep", [walter()]);
    expect(made.gives![0]).toMatchObject({ what: "incapacitated", until: "their-end", hurt: true });
    expect(has(storyId, walter())).toEqual(["Incapacitated"]);
    // His turn comes and ends: the second saving throw is a 10 against 14.
    next(storyId);
    next(storyId);
    next(storyId);
    const second = dice(storyId).filter((d) => d.dice.check?.personId === walter()).at(-1)!;
    expect(second.dice.check!.success).toBe(false);
    expect(second.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: "Sleep", what: "incapacitated" }]);
    expect(second.dice.gives).toEqual([{ what: "unconscious", personId: walter(), who: "Walter Brask", by: sam(), source: "Sleep", until: "minute", hurt: true, cast: true, spell: "Sleep" }]);
    expect(has(storyId, walter())).toEqual(["Unconscious"]);
    // No more saving throws; a blow wakes him.
    round(storyId);
    expect(dice(storyId).filter((d) => d.dice.check?.personId === walter())).toHaveLength(1);
    expect(has(storyId, walter())).toEqual(["Unconscious"]);
    strike(storyId, sam(), walter());
    expect(has(storyId, walter())).toEqual([]);
  });

  it("Sleep: a second saving throw that succeeds ends it", async () => {
    people();
    const storyId = await brawl();
    cast(storyId, "Sleep", [walter()]);
    next(storyId);
    next(storyId);
    bookDice.d20 = () => 15;
    next(storyId);
    expect(dice(storyId).filter((d) => d.dice.check?.personId === walter()).at(-1)!.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: "Sleep" }]);
    expect(has(storyId, walter())).toEqual([]);
  });

  it("Bless: a d4 on the attack rolls and saving throws of up to three, and one more for each spell slot level above the first", async () => {
    people();
    const storyId = await startStory(t, ["Sarah", "Walter Brask", "Callum Reyes", "Dawn Reyes"]);
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah, Callum Reyes, Dawn Reyes; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    const callum = personId(t.world, "Callum Reyes");
    const dawn = personId(t.world, "Dawn Reyes");
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(refusal(storyId, "Bless", [sam(), sarah(), callum, dawn])).toBe("Bless is for at most 3 creatures with a level 1 spell slot.");
    const made = cast(storyId, "Bless", [sam(), sarah(), callum]);
    expect(made.gives!.map((g) => [g.what, g.personId, g.spell])).toEqual([["blessed", sam(), "Bless"], ["blessed", sarah(), "Bless"], ["blessed", callum, "Bless"]]);
    // Sarah's attack: a 10 on the d20, +5, and the d4 comes up 2.
    const turnOf = (who: number): void => {
      for (let i = 0; i < 6 && fightNow(t.world, storyId)!.turn !== who; i++) next(storyId);
      expect(fightNow(t.world, storyId)!.turn).toBe(who);
    };
    turnOf(sarah());
    const blow = strike(storyId, sarah(), walter());
    expect(blow.attack!.bonus).toBe(7);
    expect(blow.attack!.because).toContain("Bless: 1d4 more on the roll, a 2.");
    // Her saving throw as well; Dawn's is as it was.
    const saved = rollCheckNow(t.world, storyId, { personId: sarah(), kind: "save", ability: "dex", dc: 12 }, { writing: false });
    expect(saved.total).toBe(12);
    expect(saved.check!.because).toContain("Bless: 1d4 more on the roll, a 2.");
    expect(rollCheckNow(t.world, storyId, { personId: dawn, kind: "save", ability: "dex", dc: 12 }, { writing: false }).total).toBe(10);
    // An ability check is neither.
    expect(rollCheckNow(t.world, storyId, { personId: sarah(), kind: "check", ability: "dex", skill: "", dc: 12 }, { writing: false }).total).toBe(10);
    // Let go, it is over.
    castSpell(t.world, storyId, { personId: sam(), stop: true }, { writing: false });
    next(storyId);
    turnOf(sarah());
    expect(strike(storyId, sarah(), walter()).attack!.bonus).toBe(5);
  });

  it("Bane: a d4 off the attack rolls and saving throws of whoever fails", async () => {
    people();
    const storyId = await brawl();
    const made = cast(storyId, "Bane", [walter()]);
    expect(made.gives!.map((g) => g.what)).toEqual(["baned"]);
    next(storyId);
    next(storyId);
    const blow = strike(storyId, walter(), sam());
    expect(blow.attack!.bonus).toBe(3);
    expect(blow.attack!.because).toContain("Bane: 1d4 less on the roll, a 2.");
    // His saving throw against the next spell: 10 less 2.
    next(storyId);
    const burned = cast(storyId, "Faerie Fire", [walter()]);
    expect(burned.cast!.results[0]!.save!.because).toContain("Bane: 1d4 less on the roll, a 2.");
    expect(burned.cast!.results[0]!.save!.bonus).toBe(-2);
  });

  it("Guiding Bolt: the next attack roll against whoever it hit has Advantage, once", async () => {
    people();
    const storyId = await brawl();
    expect(refusal(storyId, "Guiding Bolt", [walter(), sarah()])).toBe("Guiding Bolt is for one creature.");
    const made = cast(storyId, "Guiding Bolt", [walter()]);
    expect(made.cast!.results[0]!.attack!.hit).toBe(true);
    expect(made.gives).toEqual([{ what: "marked", personId: walter(), who: "Walter Brask", by: sam(), source: "Guiding Bolt", until: "end", cast: true }]);
    next(storyId);
    const first = strike(storyId, sarah(), walter());
    expect(first.attack!.mode).toBe("advantage");
    expect(first.attack!.because).toContain("Guiding Bolt: Advantage on the next attack against Walter Brask.");
    // It was for that one attack: Sam's own, when their turn comes round, has none.
    round2(storyId);
    expect(strike(storyId, sam(), walter()).attack!.mode).toBe("normal");
  });

  it("Guiding Bolt that misses leaves nothing", async () => {
    people();
    const storyId = await brawl();
    bookDice.d20 = () => 2;
    const made = cast(storyId, "Guiding Bolt", [walter()]);
    expect(made.cast!.results[0]!.attack!.hit).toBe(false);
    expect(made.gives).toBeUndefined();
  });

  it("Faerie Fire: every attack against whoever failed has Advantage while it is held", async () => {
    people();
    const storyId = await brawl();
    cast(storyId, "Faerie Fire", [walter()]);
    next(storyId);
    const lit = strike(storyId, sarah(), walter());
    expect(lit.attack!.because).toContain("Faerie Fire: Advantage against Walter Brask.");
    expect(lit.attack!.mode).toBe("advantage");
    // It is not used up: Sam's attack has it too. Then another spell that needs Concentration ends it.
    round2(storyId);
    expect(strike(storyId, sam(), walter()).attack!.mode).toBe("advantage");
    cast(storyId, "Shield of Faith", [sarah()]);
    next(storyId);
    expect(strike(storyId, sarah(), walter()).attack!.mode).toBe("normal");
  });

  it("Shield and Shield of Faith: Armor Class, the one until the caster's next turn begins, the other while it is held", async () => {
    people();
    const storyId = await brawl();
    const ac = (who: number): number => vitalsNow(t.world, storyId, who).ac;
    expect(refusal(storyId, "Shield of Faith", [sarah(), walter()])).toBe("Shield of Faith is for one creature.");
    cast(storyId, "Shield of Faith", [sarah()]);
    expect(ac(sarah())).toBe(12);
    // A turn holds one spell slot: the Shield is for the next.
    round(storyId);
    // It is a Reaction, cast as something hits them (rulebook-reactions.test.ts); here only what it leaves is looked at.
    castSpell(t.world, storyId, { personId: sam(), spell: "Shield", targets: [] }, { writing: false, answering: true });
    expect(ac(sam())).toBe(15);
    expect(last(storyId).dice.gives!.map(givenWords)).toEqual(["Sam Calloway has 5 more Armor Class until the next turn of whoever did it begins."]);
    // An attack on them is against 15: a 10 on the d20 and +5 only just hits.
    next(storyId);
    next(storyId);
    expect(strike(storyId, walter(), sam()).attack!.ac).toBe(15);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(ac(sam())).toBe(10);
    expect(ac(sarah())).toBe(12);
    // With nobody named it is for the caster, and the first casting has ended with its Concentration.
    cast(storyId, "Shield of Faith", []);
    expect(ac(sarah())).toBe(10);
    expect(ac(sam())).toBe(12);
  });

  it("Ray of Frost takes 10 feet of Speed until the caster's next turn; Vicious Mockery spoils their next attack", async () => {
    people();
    const storyId = await brawl();
    cast(storyId, "Ray of Frost", [walter()]);
    expect(vitalsNow(t.world, storyId, walter()).speed).toBe(20);
    round(storyId);
    expect(vitalsNow(t.world, storyId, walter()).speed).toBe(30);
    cast(storyId, "Vicious Mockery", [walter()]);
    next(storyId);
    next(storyId);
    const spoiled = strike(storyId, walter(), sam());
    expect(spoiled.attack!.mode).toBe("disadvantage");
    expect(spoiled.attack!.because).toContain("Vicious Mockery: Disadvantage.");
  });

  it("Hideous Laughter keeps them on the ground through their own turn, and rolled again a saving throw that succeeds ends it", async () => {
    people();
    const storyId = await brawl();
    cast(storyId, "Hideous Laughter", [walter()]);
    expect(has(storyId, walter()).sort()).toEqual(["Incapacitated", "Prone"]);
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    expect(has(storyId, walter()).sort()).toEqual(["Incapacitated", "Prone"]);
    // He takes damage and the player rolls the saving throw again: a 15 ends it.
    bookDice.d20 = () => 15;
    const again = cast(storyId, "Hideous Laughter", [walter()], { again: true });
    expect(again.lifts).toEqual([{ personId: walter(), by: sam(), source: "Hideous Laughter" }]);
    expect(has(storyId, walter())).toEqual([]);
  });

  it("rolled again, a saving throw that fails leaves what they have as it is: nothing is put on them a second time", async () => {
    people();
    const storyId = await brawl();
    const first = cast(storyId, "Hideous Laughter", [walter()]);
    expect(first.gives!.map((g) => g.what)).toEqual(["prone", "incapacitated"]);
    next(storyId);
    next(storyId);
    // He takes damage and the player rolls the saving throw again: a 10 fails, as the first did.
    const again = cast(storyId, "Hideous Laughter", [walter()], { again: true });
    expect(again.cast).toMatchObject({ how: "again", results: [{ save: { success: false } }] });
    expect(again.gives).toBeUndefined();
    expect(again.lifts).toBeUndefined();
    expect(has(storyId, walter()).sort()).toEqual(["Incapacitated", "Prone"]);
  });

  it("Hypnotic Pattern ends for whoever takes damage; Slow takes Armor Class, half their Speed and their Reaction", async () => {
    people();
    const storyId = await brawl();
    cast(storyId, "Hypnotic Pattern", [walter()]);
    expect(has(storyId, walter()).sort()).toEqual(["Charmed", "Incapacitated"]);
    expect(vitalsNow(t.world, storyId, walter()).speed).toBe(0);
    changeHitPoints(t.world, storyId, { action: "damage", personId: walter(), amount: 3 }, { writing: false });
    expect(has(storyId, walter())).toEqual([]);
    expect(vitalsNow(t.world, storyId, walter()).speed).toBe(30);
    round(storyId);
    const slowed = cast(storyId, "Slow", [walter()]);
    expect(slowed.gives!.map((g) => [g.what, g.amount])).toEqual([["speed", -15], ["ac", -2], ["no-reaction", undefined], ["slowed", undefined]]);
    expect(vitalsNow(t.world, storyId, walter())).toMatchObject({ speed: 15, ac: 8 });
  });

  it("outside a fight nothing is kept: there are no turns to end it with", async () => {
    people();
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    const made = cast(storyId, "Hold Person", [walter()]);
    expect(made.cast!.results[0]!.save!.success).toBe(false);
    expect(made.gives).toBeUndefined();
    expect(made.cast!.own).toBeUndefined();
    expect(has(storyId, walter())).toEqual([]);
  });

  it("cast with nothing rolled, nothing is kept; and the form is told what will be", async () => {
    people();
    const storyId = await brawl();
    expect(cast(storyId, "Hold Person", [walter()], { plain: true }).gives).toBeUndefined();
    const view = castingView(t.world, storyId).find((c) => c.personId === sam())!;
    const hold = view.spells.find((s) => s.name === "Hold Person")!;
    expect(hold).toMatchObject({ most: 1, more: true });
    expect(hold.named).toBeUndefined();
    expect(hold.keeps).toBe("On a failed saving throw: The target is Paralyzed for a minute, while Hold Person is held, with a saving throw to end it as each of their turns ends.");
    expect(view.spells.find((s) => s.name === "Fireball")!.keeps).toBeUndefined();
    expect(view.spells.find((s) => s.name === "Entangle")!.most).toBeUndefined();
  });
});

// Playing by the rule book: the choices a class gives beyond its skills,
// scores and spells, and the spells a class always has.
//
// Pure rules, with no server and no screen in them. A Fighter's Fighting
// Style, the kinds of weapon whose mastery property someone uses, a Cleric's
// Divine Order, a Sorcerer's Metamagic, a Warlock's Eldritch Invocations and
// the like are each one "pick": a question with a number of answers to give
// and a list to give them from. The steps ask them, the choices are kept on
// the sheet beside the others, and going up a level asks only the new ones.
//
// What each option does is said in the app's own words, a line each. A test
// holds every option against the rule book: that the book has it, at the
// level and with the prerequisite written here.

import type { SpellEntry, WeaponEntry } from "./rulebook.ts";
import { CLASS_COLUMNS, METAMAGIC, SUBCLASS_LEVEL, classKeyOf, masteryCount, type ClassKey } from "./rulebook-classes.ts";
import { LESSONS_MOST } from "./rulebook-classkeys.ts";
import { ownDoes } from "./rulebook-own-now.ts";
import type { DamageType } from "./rulebook-full.ts";
import { OWN_FEAT, type OwnFeat } from "./rulebook-own-feat.ts";
import { SKILLS } from "./rulebook-play.ts";
import { formsFor, shapesAt } from "./rulebook-shape.ts";
import { ownForms, type OwnSubclass } from "./rulebook-subclass.ts";

export const PICK_IDS = [
  "style",
  "style-cantrips",
  "masteries",
  "order",
  "lore-skills",
  "metamagic",
  "invocations",
  "pact-weapon",
  "pact-damage",
  "tome-cantrips",
  "tome-rituals",
  "prey",
  "land",
  "forms",
  // Levels 6 to 20.
  "blessed-strikes",
  "elemental-fury",
  "tactics",
  "affinity",
  "discoveries",
  "arcanum-6",
  "arcanum-7",
  "arcanum-8",
  "arcanum-9",
  "mastery-1",
  "mastery-2",
  "signature",
] as const;
export type PickId = (typeof PICK_IDS)[number];
/** The answers given, by pick. Each answer is an option's id. */
export type Picks = Partial<Record<PickId, string[]>>;

const OPTION_ID = /^[a-z0-9][a-z0-9:-]{0,79}$/;
export const PICK_ANSWERS_MOST = 12;

/** Puts picks in shape as they come from outside. Anything not understood is dropped: whether an answer follows the book is `pickProblems`'s to say. */
export function readPicks(raw: unknown): Picks {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: Picks = {};
  for (const id of PICK_IDS) {
    const list = r[id];
    if (!Array.isArray(list)) continue;
    const answers = [...new Set(list.filter((x): x is string => typeof x === "string" && OPTION_ID.test(x)))].slice(0, PICK_ANSWERS_MOST);
    if (answers.length > 0) out[id] = answers;
  }
  return out;
}

export interface PickOption {
  id: string;
  name: string;
  /** What it gives, in a line. */
  does: string;
  /** Why it cannot be chosen now. Left out when it can. */
  why?: string;
}

export interface ClassPick {
  id: PickId;
  /** The feature it belongs to, as the class's table names it. */
  feature: string;
  /** What is asked, in a line. */
  says: string;
  /** How many answers it takes. */
  count: number;
  options: PickOption[];
}

// ---- the options -----------------------------------------------------------------------------

/** feats/feat-descriptions/fighting-style-feats: the four the rule book prints. */
export const STYLES: readonly PickOption[] = [
  { id: "archery", name: "Archery", does: "2 more on attack rolls with Ranged weapons. The steps add it to those attacks." },
  { id: "defense", name: "Defense", does: "1 more Armor Class while they wear armour. The steps add it." },
  { id: "great-weapon-fighting", name: "Great Weapon Fighting", does: "With a Melee weapon held in two hands, a 1 or a 2 on the weapon's damage dice counts as a 3. The app does it." },
  { id: "two-weapon-fighting", name: "Two-Weapon Fighting", does: "The extra attack of a Light weapon adds their ability modifier to its damage. The app does it." },
];
/** classes/paladin/paladin-class-features/level-2-fighting-style and the Ranger's: one more option each. */
const BLESSED: PickOption = { id: "blessed-warrior", name: "Blessed Warrior", does: "Two Cleric cantrips, cast with Charisma. They are chosen next." };
const DRUIDIC: PickOption = { id: "druidic-warrior", name: "Druidic Warrior", does: "Two Druid cantrips, cast with Wisdom. They are chosen next." };

/** equipment/weapons/mastery-properties: what each does, written on the attack. */
export const MASTERY_WORDS: Readonly<Record<string, string>> = {
  Cleave: "Once a turn after a hit, one more attack with it against a second creature within 5 feet of the first and in reach. That hit adds no ability modifier to its damage.",
  Graze: "A miss still deals damage equal to the ability modifier used, of the weapon's type.",
  Nick: "The extra attack of a Light weapon is made as part of the Attack action and not as a Bonus Action, once a turn.",
  Push: "A hit can push a Large or smaller creature up to 10 feet straight away.",
  Sap: "A hit gives the target Disadvantage on its next attack roll before the start of their next turn.",
  Slow: "A hit that deals damage can lower the target's Speed by 10 feet until the start of their next turn.",
  Topple: "A hit can force a Constitution saving throw, DC 8 plus the ability modifier used and the Proficiency Bonus. On a failure the target is Prone.",
  Vex: "A hit that deals damage gives Advantage on their next attack roll against that creature before the end of their next turn.",
};

/** classes/cleric/cleric-class-features/level-1-divine-order. */
const DIVINE_ORDERS: readonly PickOption[] = [
  { id: "protector", name: "Protector", does: "Trained with Martial weapons and Heavy armor." },
  { id: "thaumaturge", name: "Thaumaturge", does: "One more Cleric cantrip, and their Wisdom modifier (at least 1) on Arcana and Religion checks, which the app adds." },
];
/** classes/druid/druid-class-features/level-1-primal-order. */
const PRIMAL_ORDERS: readonly PickOption[] = [
  { id: "magician", name: "Magician", does: "One more Druid cantrip, and their Wisdom modifier (at least 1) on Arcana and Nature checks, which the app adds." },
  { id: "warden", name: "Warden", does: "Trained with Martial weapons and Medium armor." },
];

/** classes/ranger/ranger-subclass-hunter/level-3-hunters-prey. */
const PREY: readonly PickOption[] = [
  { id: "colossus-slayer", name: "Colossus Slayer", does: "Once a turn, a hit with a weapon deals 1d8 more to a creature that is already hurt. It is a tick on the attack." },
  { id: "horde-breaker", name: "Horde Breaker", does: "Once a turn, one more attack with the same weapon against another creature within 5 feet of the first. It is there under Attack." },
];

/** classes/cleric/cleric-class-features/level-7-blessed-strikes */
const BLESSED_STRIKES: readonly PickOption[] = [
  { id: "divine-strike", name: "Divine Strike", does: "Once a turn, a hit with a weapon deals 1d8 more Necrotic or Radiant damage, 2d8 from level 14. It is a tick on the attack." },
  { id: "potent-spellcasting", name: "Potent Spellcasting", does: "Their Wisdom modifier on the damage of a Cleric cantrip: the app adds it. From level 14 such a cantrip also gives Temporary Hit Points, under Features." },
];
/** classes/druid/druid-class-features/level-7-elemental-fury */
const ELEMENTAL_FURY: readonly PickOption[] = [
  { id: "potent-spellcasting", name: "Potent Spellcasting", does: "Their Wisdom modifier on the damage of a Druid cantrip: the app adds it. From level 15 such a cantrip reaches 300 feet farther." },
  { id: "primal-strike", name: "Primal Strike", does: "Once a turn, a hit with a weapon or a Beast form's attack deals 1d8 more Cold, Fire, Lightning or Thunder damage, 2d8 from level 15. It is a tick on the attack." },
];
/** classes/ranger/ranger-subclass-hunter/level-7-defensive-tactics */
const TACTICS: readonly PickOption[] = [
  { id: "escape-the-horde", name: "Escape the Horde", does: "Opportunity Attacks have Disadvantage against them. Tick Disadvantage on those." },
  { id: "multiattack-defense", name: "Multiattack Defense", does: "A creature that hits them has Disadvantage on its other attack rolls against them that turn. Tick Disadvantage on those." },
];
/** classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-6-elemental-affinity: "Acid, Cold, Fire, Lightning, or Poison". */
export const AFFINITIES = ["Acid", "Cold", "Fire", "Lightning", "Poison"] as const;
/** classes/druid/druid-subclass-circle-of-the-land/level-10-natures-ward: the Nature's Ward table. */
export const WARDS: Readonly<Record<string, DamageType>> = { arid: "Fire", polar: "Cold", temperate: "Lightning", tropical: "Poison" };
/** A Warlock's Mystic Arcanum: the level of spell, and the Warlock level that brings it. */
export const ARCANA: readonly { id: PickId; spell: number; from: number }[] = [
  { id: "arcanum-6", spell: 6, from: 11 },
  { id: "arcanum-7", spell: 7, from: 13 },
  { id: "arcanum-8", spell: 8, from: 15 },
  { id: "arcanum-9", spell: 9, from: 17 },
];
/** The spell lists a Lore Bard's Magical Discoveries and a Bard's Magical Secrets reach into. */
export const SECRET_LISTS = ["Cleric", "Druid", "Wizard"] as const;
/** The highest level of spell a Bard has spell slots for: the Bard Features table, as every full caster's. */
const bardSlotLevel = (level: number): number => Math.min(9, Math.ceil(level / 2));

/** classes/druid/druid-subclass-circle-of-the-land/level-3-circle-of-the-land-spells: each land's table, by Druid level. */
export const LANDS: readonly { id: string; name: string; spells: readonly [level: number, names: readonly string[]][] }[] = [
  { id: "arid", name: "Arid", spells: [[3, ["Blur", "Burning Hands", "Fire Bolt"]], [5, ["Fireball"]], [7, ["Blight"]], [9, ["Wall of Stone"]]] },
  { id: "polar", name: "Polar", spells: [[3, ["Fog Cloud", "Hold Person", "Ray of Frost"]], [5, ["Sleet Storm"]], [7, ["Ice Storm"]], [9, ["Cone of Cold"]]] },
  { id: "temperate", name: "Temperate", spells: [[3, ["Misty Step", "Shocking Grasp", "Sleep"]], [5, ["Lightning Bolt"]], [7, ["Freedom of Movement"]], [9, ["Tree Stride"]]] },
  { id: "tropical", name: "Tropical", spells: [[3, ["Acid Splash", "Ray of Sickness", "Web"]], [5, ["Stinking Cloud"]], [7, ["Polymorph"]], [9, ["Insect Plague"]]] },
];

/** The spells the book's subclass of a class always has prepared, by class level. */
export const SUBCLASS_SPELLS: Readonly<Partial<Record<ClassKey, { feature: string; spells: readonly [level: number, names: readonly string[]][] }>>> = {
  cleric: {
    feature: "Life Domain Spells",
    spells: [[3, ["Aid", "Bless", "Cure Wounds", "Lesser Restoration"]], [5, ["Mass Healing Word", "Revivify"]], [7, ["Aura of Life", "Death Ward"]], [9, ["Greater Restoration", "Mass Cure Wounds"]]],
  },
  paladin: {
    feature: "Oath of Devotion Spells",
    spells: [
      [3, ["Protection from Evil and Good", "Shield of Faith"]],
      [5, ["Aid", "Zone of Truth"]],
      [9, ["Beacon of Hope", "Dispel Magic"]],
      [13, ["Freedom of Movement", "Guardian of Faith"]],
      [17, ["Commune", "Flame Strike"]],
    ],
  },
  sorcerer: {
    feature: "Draconic Spells",
    spells: [[3, ["Alter Self", "Chromatic Orb", "Command", "Dragon\u2019s Breath"]], [5, ["Fear", "Fly"]], [7, ["Arcane Eye", "Charm Monster"]], [9, ["Legend Lore", "Summon Dragon"]]],
  },
  warlock: {
    feature: "Fiend Spells",
    spells: [[3, ["Burning Hands", "Command", "Scorching Ray", "Suggestion"]], [5, ["Fireball", "Stinking Cloud"]], [7, ["Fire Shield", "Wall of Fire"]], [9, ["Geas", "Insect Plague"]]],
  },
};

export interface Invocation {
  id: string;
  name: string;
  /** The Warlock level it asks for. 1 when it asks for none. */
  from: number;
  /** Another invocation it asks for, by id. */
  needs?: string;
  does: string;
  /**
   * "You can gain this invocation more than once. Each time you do so, choose a different eligible cantrip.": which of
   * their Warlock cantrips it can be for. One that deals damage, one that does so with an attack roll, or one that
   * deals damage and has a range of 10 feet or more (docs/rulebook.md R190).
   */
  cantrip?: "damage" | "attack" | "far";
  /** A spell it lets them cast without a spell slot: at will (-1), or so many times before a Long Rest. `self`: on themselves alone, and `dim`: where the light is no better than dim (docs/rulebook.md R255). */
  spell?: { name: string; per: number; self?: true; dim?: true };
}

/** classes/warlock/eldritch-invocation-options. */
export const INVOCATIONS: readonly Invocation[] = [
  { id: "agonizing-blast", name: "Agonizing Blast", from: 2, cantrip: "damage", does: "One of their Warlock cantrips that deals damage adds their Charisma modifier to its damage rolls. It can be taken again for another cantrip. The app adds it." },
  { id: "armor-of-shadows", name: "Armor of Shadows", from: 1, does: "Mage Armor on themselves without a spell slot.", spell: { name: "Mage Armor", per: -1, self: true } },
  { id: "ascendant-step", name: "Ascendant Step", from: 5, does: "Levitate on themselves without a spell slot.", spell: { name: "Levitate", per: -1, self: true } },
  { id: "devils-sight", name: "Devil's Sight", from: 2, does: "They see normally in Dim Light and Darkness, magical or not, within 120 feet." },
  { id: "devouring-blade", name: "Devouring Blade", from: 12, needs: "thirsting-blade", does: "Thirsting Blade gives two more attacks with the pact weapon in place of one." },
  { id: "eldritch-mind", name: "Eldritch Mind", from: 1, does: "Advantage on Constitution saving throws to keep Concentration. The app gives it to the throw it rolls for them when they are hurt while they concentrate." },
  { id: "eldritch-smite", name: "Eldritch Smite", from: 5, needs: "pact-of-the-blade", does: "Once a turn on a hit with the pact weapon, a Pact Magic slot deals 1d8 Force damage and 1d8 more for each level of the slot, and can knock a Huge or smaller target Prone. A tick beside the attack while a slot is left: the app rolls it, spends the slot on a hit and holds it to once a turn." },
  { id: "eldritch-spear", name: "Eldritch Spear", from: 2, cantrip: "far", does: "One of their Warlock cantrips that deals damage reaches 30 feet farther for each Warlock level. It can be taken again for another cantrip. The app reckons with it on a map." },
  { id: "fiendish-vigor", name: "Fiendish Vigor", from: 2, does: "False Life on themselves without a spell slot, for the highest number its die can show.", spell: { name: "False Life", per: -1, self: true } },
  { id: "gaze-of-two-minds", name: "Gaze of Two Minds", from: 5, does: "As a Bonus Action they touch a willing creature and perceive through its senses until the end of their next turn, and another Bonus Action keeps it up. Within 60 feet of it they can cast spells from its space. It is under Features, and a tick beside Cast in a fight." },
  { id: "gift-of-the-depths", name: "Gift of the Depths", from: 5, does: "They breathe underwater and swim as fast as they walk, and the map of a fight reckons with both. Water Breathing once before a Long Rest without a spell slot.", spell: { name: "Water Breathing", per: 1 } },
  { id: "gift-of-the-protectors", name: "Gift of the Protectors", from: 9, needs: "pact-of-the-tome", does: "A creature whose name is in their Book of Shadows drops to 1 Hit Point in place of 0, once before a Long Rest. Names are written and erased under Features, as many as their Charisma modifier, and the app answers the blow." },
  { id: "investment-of-the-chain-master", name: "Investment of the Chain Master", from: 5, needs: "pact-of-the-chain", does: "A familiar called with it attacks for their Bonus Action, deals Necrotic or Radiant damage in place of Bludgeoning, Piercing or Slashing when they say so, and has Resistance against a hit for their Reaction." },
  { id: "lessons-of-the-first-ones", name: "Lessons of the First Ones", from: 2, does: "One Origin feat of their choice, chosen beside the choices of the class and played by the app. It can be taken again, for a different Origin feat each time." },
  { id: "lifedrinker", name: "Lifedrinker", from: 9, needs: "pact-of-the-blade", does: "Once a turn on a hit with the pact weapon, 1d6 more Necrotic, Psychic or Radiant damage, and they can spend a Hit Point Die to heal. Two ticks beside the attack: the app rolls both, spends the die on a hit and holds it to once a turn." },
  { id: "mask-of-many-faces", name: "Mask of Many Faces", from: 2, does: "Disguise Self without a spell slot.", spell: { name: "Disguise Self", per: -1 } },
  { id: "master-of-myriad-forms", name: "Master of Myriad Forms", from: 5, does: "Alter Self without a spell slot.", spell: { name: "Alter Self", per: -1 } },
  { id: "misty-visions", name: "Misty Visions", from: 2, does: "Silent Image without a spell slot.", spell: { name: "Silent Image", per: -1 } },
  { id: "one-with-shadows", name: "One with Shadows", from: 5, does: "In Dim Light or Darkness, Invisibility on themselves without a spell slot.", spell: { name: "Invisibility", per: -1, self: true, dim: true } },
  { id: "otherworldly-leap", name: "Otherworldly Leap", from: 2, does: "Jump on themselves without a spell slot.", spell: { name: "Jump", per: -1, self: true } },
  { id: "pact-of-the-blade", name: "Pact of the Blade", from: 1, does: "As a Bonus Action they conjure a pact weapon, a Simple or Martial Melee weapon they are proficient with while it is theirs. The weapon is chosen in the steps, and its attack is written with their Charisma modifier where that is the better one, in the damage type chosen with it." },
  { id: "pact-of-the-chain", name: "Pact of the Chain", from: 1, does: "Find Familiar as a Magic action without a spell slot, with special forms to choose from at its casting. In their turn the familiar makes one attack in place of one of theirs, with its Reaction.", spell: { name: "Find Familiar", per: -1 } },
  { id: "pact-of-the-tome", name: "Pact of the Tome", from: 1, does: "A Book of Shadows with three cantrips and two level 1 Ritual spells from any class's list, chosen in the steps and always prepared. A Short or a Long Rest lets them be chosen again." },
  { id: "repelling-blast", name: "Repelling Blast", from: 2, cantrip: "attack", does: "One of their Warlock cantrips that attacks pushes a Large or smaller creature it hits up to 10 feet away. It can be taken again for another cantrip. The app does it." },
  { id: "thirsting-blade", name: "Thirsting Blade", from: 5, needs: "pact-of-the-blade", does: "Two attacks with the pact weapon with one Attack action. In a fight the app counts them." },
  { id: "visions-of-distant-realms", name: "Visions of Distant Realms", from: 9, does: "Arcane Eye without a spell slot.", spell: { name: "Arcane Eye", per: -1 } },
  { id: "whispers-of-the-grave", name: "Whispers of the Grave", from: 7, does: "Speak with Dead without a spell slot.", spell: { name: "Speak with Dead", per: -1 } },
  { id: "witch-sight", name: "Witch Sight", from: 15, does: "Truesight within 30 feet. A Mirror Image's duplicates do nothing against their attack rolls." },
];

/** A cantrip as the answer about an invocation names it: "spell:eldritch-blast" is "eldritch-blast". */
const cantripKey = (spellId: string): string => spellId.replace(/^spell:/, "");
/** The answer that takes such an invocation for one cantrip: "agonizing-blast:eldritch-blast". */
export const blastPick = (invocation: string, spellId: string): string => `${invocation}:${cantripKey(spellId)}`;

/**
 * The book's cantrips that deal damage of their own, and by what: an attack roll or a saving throw. The screen has no
 * spell's words to read it from; tests/unit/rulebook-invocations.test.ts holds the list against them. True Strike is
 * an attack with a weapon, and its damage is the weapon's (pick 1202).
 */
export const HURTING_CANTRIPS: Readonly<Record<string, "attack" | "save">> = {
  "Acid Splash": "save",
  "Chill Touch": "attack",
  "Eldritch Blast": "attack",
  "Fire Bolt": "attack",
  "Poison Spray": "attack",
  "Produce Flame": "attack",
  "Ray of Frost": "attack",
  "Sacred Flame": "save",
  "Shocking Grasp": "attack",
  "Sorcerous Burst": "attack",
  "Starry Wisp": "attack",
  "Vicious Mockery": "save",
};

/** How a cantrip deals damage of its own, or undefined: the book's by the list, one of the world's own by what its file says (docs/rulebook.md R200). */
export function hurtsBy(name: string): "attack" | "save" | undefined {
  const own = ownDoes(name)?.effect;
  if (own && own.damage.length > 0) return own.attack ? "attack" : own.save ? "save" : undefined;
  return HURTING_CANTRIPS[name];
}

/** Whether a cantrip is one such an invocation can be for. */
export function blastFits(kind: NonNullable<Invocation["cantrip"]>, spell: SpellEntry): boolean {
  if (spell.level !== 0) return false;
  const by = hurtsBy(spell.name);
  if (!by) return false;
  if (kind === "attack") return by === "attack";
  return kind === "damage" || Number(/^(\d+) feet$/.exec(spell.range.trim())?.[1] ?? 0) >= 10;
}

/**
 * Whether an invocation of theirs is for this cantrip. A sheet from before the cantrip was asked for keeps the
 * invocation alone: it is then for Eldritch Blast when they have it, otherwise for the first of `cantrips` it fits.
 */
export function blastIsFor(picks: Picks | undefined, id: string, spell: SpellEntry, cantrips: readonly SpellEntry[]): boolean {
  const mine = picks?.invocations ?? [];
  if (mine.includes(blastPick(id, spell.id))) return true;
  const kind = INVOCATIONS.find((i) => i.id === id)?.cantrip;
  if (!kind || !mine.includes(id)) return false;
  const fits = cantrips.filter((s) => blastFits(kind, s));
  return (fits.find((s) => s.name === "Eldritch Blast") ?? fits[0])?.id === spell.id;
}

/** "Your range increases by a number of feet equal to 30 times your Warlock level": the range as the book writes one. */
export const spearRange = (range: string, level: number): string => fartherBy(range, 30 * level);
/** A range the book writes in feet, so many feet farther. */
export const fartherBy = (range: string, feet: number): string => range.replace(/^(\d+) feet$/, (_, had: string) => `${Number(had) + feet} feet`);

/** What an answer about Eldritch Invocations is: the invocation, and the cantrip it is for. */
const invocationOf = (answer: string): Invocation | undefined => INVOCATIONS.find((i) => i.id === answer.split(":")[0]);

/**
 * classes/warlock/eldritch-invocation-options/lessons-of-the-first-ones: "You can gain this invocation more than once.
 * Each time you do so, choose a different Origin feat." Each further one is an answer of its own, "lessons-of-the-first-ones-2",
 * so that each has its own feat (rulebook-feats.ts). One more than they have is offered at a time.
 */
export const LESSONS = "lessons-of-the-first-ones";
export const lessonsId = (n: number): string => (n <= 1 ? LESSONS : `${LESSONS}-${n}`);
/** Which of their Lessons an answer is, or 0 for another invocation. */
export const lessonsAt = (id: string): number => (id === LESSONS ? 1 : id.startsWith(`${LESSONS}-`) ? Number(id.slice(LESSONS.length + 1)) || 0 : 0);
function lessonsAgain(mine: readonly string[]): PickOption[] {
  const out: PickOption[] = [];
  for (let n = 2; n <= LESSONS_MOST && (mine.includes(lessonsId(n - 1)) || mine.includes(lessonsId(n))); n += 1) {
    const kept = mine.includes(lessonsId(n - 1));
    out.push({ id: lessonsId(n), name: `Lessons of the First Ones, feat ${n}`, does: "Another Origin feat, different from the ones before.", ...(kept ? {} : { why: `It asks for the ${n === 2 ? "first" : "one before"}.` }) });
  }
  return out;
}

/**
 * classes/warlock/eldritch-invocation-options/pact-of-the-blade: "you can cause the weapon to deal Necrotic, Psychic,
 * or Radiant damage or its normal damage type". `own` is the weapon's normal type.
 */
export const PACT_DAMAGE: readonly PickOption[] = [
  { id: "own", name: "The weapon's own", does: "The damage type the weapon deals by itself." },
  { id: "necrotic", name: "Necrotic", does: "" },
  { id: "psychic", name: "Psychic", does: "" },
  { id: "radiant", name: "Radiant", does: "" },
];
const PACT_KINDS: Readonly<Record<string, DamageType>> = { necrotic: "Necrotic", psychic: "Psychic", radiant: "Radiant" };
/** A pact weapon is "a Simple or Martial Melee weapon of your choice". */
export const pactWeapons = (weapons: readonly WeaponEntry[]): WeaponEntry[] => weapons.filter((w) => /Melee/i.test(w.category));
/** The pact weapon a Warlock with Pact of the Blade chose, by the weapon's id, or nothing. */
export const pactWeaponId = (picks: Picks | undefined): string | undefined => ((picks?.invocations ?? []).includes("pact-of-the-blade") ? picks?.["pact-weapon"]?.[0] : undefined);

/** How many Metamagic options a Sorcerer has: two at level 2, "two more options" at levels 10 and 17. */
export const metamagicCount = (level: number): number => (level >= 17 ? 6 : level >= 10 ? 4 : level >= 2 ? 2 : 0);

// ---- what there is to choose -------------------------------------------------------------------

export interface PickBook {
  weapons: readonly WeaponEntry[];
  spells: readonly SpellEntry[];
  /** The feats the world has of its own: a Fighting Style among them is chosen as the book's are. */
  feats?: readonly OwnFeat[];
}

export interface PickInput {
  /** The class, as "fighter", "class:fighter" or "Fighter". */
  cls: string;
  level: number;
  /** They took the subclass the rule book prints for the class. */
  sub: boolean;
  picks: Picks;
  /** Whether the class is proficient with a weapon. */
  proficient: (weapon: WeaponEntry) => boolean;
  /** The cantrips of their class they have chosen, by name, and how many they choose in all. Left out where nobody knows. */
  cantrips?: { names: readonly string[]; of: number };
  /** Skills they are proficient in already, by id. */
  skills: readonly string[];
  /** A subclass of their world, for what it changes of the class's own choices. */
  own?: OwnSubclass;
  /** Fighting Styles they have as feats of a level (rulebook-featlist.ts): a feat is taken once. */
  styles?: readonly string[];
}

const chosen = (picks: Picks, id: PickId): string[] => picks[id] ?? [];
const has = (picks: Picks, id: PickId, option: string): boolean => chosen(picks, id).includes(option);
const listed = (items: readonly string[], last: "or" | "and" = "and"): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`);
const times = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
/** Spells as options to tick, by level and name. */
const spellOptions = (book: PickBook, keep: (s: SpellEntry) => boolean, opts: { levels?: boolean } = {}): PickOption[] =>
  book.spells
    .filter(keep)
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
    // A list that runs over several levels says each spell's level beside its name, so it can be read down.
    .map((s) => ({ id: s.id, name: opts.levels ? `${s.name} (${s.level === 0 ? "cantrip" : `level ${s.level}`})` : s.name, does: s.level === 0 ? `${s.school} cantrip.` : `Level ${s.level} ${s.school}.` }));
const cantripsOf = (book: PickBook, cls: string): PickOption[] =>
  book.spells
    .filter((s) => s.level === 0 && s.classes.includes(cls))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, name: s.name, does: `${s.school} cantrip.` }));

/** Every pick a class asks for at a level, in the order the levels bring them. */
export function classPicks(input: PickInput, book: PickBook): ClassPick[] {
  const key = classKeyOf(input.cls);
  if (!key) return [];
  const L = Math.min(20, Math.max(1, Math.trunc(input.level)));
  const sub = input.sub && L >= SUBCLASS_LEVEL;
  const out: ClassPick[] = [];

  const kinds = masteryCount(key, L);
  if (kinds > 0) {
    const mayUse = (w: WeaponEntry): boolean =>
      key === "barbarian" ? /Melee/i.test(w.category) : key === "fighter" ? true : input.proficient(w);
    out.push({
      id: "masteries",
      feature: "Weapon Mastery",
      says: `They use the mastery property of ${times(kinds, "kind", "kinds")} of weapon. A Long Rest lets one be changed.`,
      count: kinds,
      options: book.weapons.filter(mayUse).map((w) => ({ id: w.id, name: `${w.name} (${w.mastery})`, does: MASTERY_WORDS[w.mastery] ?? "" })),
    });
  }

  const styleFrom = key === "fighter" ? 1 : key === "paladin" || key === "ranger" ? 2 : 0;
  if (styleFrom > 0 && L >= styleFrom) {
    // classes/fighter/fighter-subclass-champion/level-7-additional-fighting-style: "You gain another Fighting Style feat of your choice."
    const count = key === "fighter" && sub && L >= 7 ? 2 : 1;
    out.push({
      id: "style",
      feature: "Fighting Style",
      says: count === 1 ? "One Fighting Style." : "Two Fighting Styles: the Champion has a second from level 7.",
      count,
      options: ([...STYLES, ...(book.feats ?? []).filter((f) => f.kind === "style").map((f): PickOption => ({ id: `${OWN_FEAT}:${f.id}`, name: f.name, does: f.does }))] as PickOption[]).map((s) => (input.styles?.includes(s.id) ? { ...s, why: "They have it already, as a feat of a level." } : s)).concat(key === "paladin" ? [BLESSED] : key === "ranger" ? [DRUIDIC] : []),
    });
    const other = has(input.picks, "style", BLESSED.id) && key === "paladin" ? "Cleric" : has(input.picks, "style", DRUIDIC.id) && key === "ranger" ? "Druid" : "";
    if (other) out.push({ id: "style-cantrips", feature: "Fighting Style", says: `Two ${other} cantrips. They count as ${key === "paladin" ? "Paladin" : "Ranger"} spells for them.`, count: 2, options: cantripsOf(book, other) });
  }

  if (key === "cleric") out.push({ id: "order", feature: "Divine Order", says: "One sacred role.", count: 1, options: [...DIVINE_ORDERS] });
  if (key === "druid") out.push({ id: "order", feature: "Primal Order", says: "One sacred role.", count: 1, options: [...PRIMAL_ORDERS] });
  const shapes = key === "druid" ? shapesAt(L) : null;
  const mostCr = key === "druid" ? ownForms(input.own, L) : 0;
  if (shapes) {
    // classes/druid/druid-class-features/level-2-wild-shape, Known Forms and the Beast Shapes table.
    out.push({
      id: "forms",
      feature: "Wild Shape",
      says: `${times(shapes.forms, "Beast form", "Beast forms")} they know, of Challenge Rating ${mostCr >= 1 ? mostCr : shapes.cr} or lower${shapes.fly ? "" : " and without a Fly Speed"}. Until one is chosen they know the Rat, the Riding Horse, the Spider and the Wolf, which the book recommends. A Long Rest lets one be changed.`,
      count: shapes.forms,
      options: formsFor(L, mostCr).map((b) => ({ id: b.id, name: `${b.name} (CR ${b.cr})`, does: `${b.size}. Speed ${b.speed}` })),
    });
  }

  if (key === "sorcerer" && metamagicCount(L) > 0) {
    out.push({
      id: "metamagic",
      feature: "Metamagic",
      says: `${times(metamagicCount(L), "option", "options")}. Each is a tick on Cast while playing, for Sorcery Points.`,
      count: metamagicCount(L),
      options: METAMAGIC.map((m) => ({ id: m.id, name: `${m.name} (${times(m.cost, "point", "points")})`, does: m.does })),
    });
  }

  if (key === "warlock") {
    const count = CLASS_COLUMNS.invocations[L - 1] ?? 0;
    const mine = chosen(input.picks, "invocations");
    out.push({
      id: "invocations",
      feature: "Eldritch Invocations",
      says: `${times(count, "invocation", "invocations")}. Each new Warlock level lets one be changed.`,
      count,
      options: INVOCATIONS.flatMap((i): PickOption[] => {
        const needs = i.needs ? INVOCATIONS.find((x) => x.id === i.needs) : undefined;
        const why = L < i.from ? `It asks for a Warlock of level ${i.from}.` : needs && !mine.includes(needs.id) ? `It asks for ${needs.name}.` : "";
        const plain = { id: i.id, name: i.name, does: i.does, ...(why ? { why } : {}) };
        if (!i.cantrip || why) return [plain, ...(i.id === LESSONS ? lessonsAgain(mine) : [])];
        // Once for each cantrip it can be for. The cantrips of a Book of Shadows "function as Warlock spells for you".
        const tome = mine.includes("pact-of-the-tome") ? chosen(input.picks, "tome-cantrips") : [];
        const known = input.cantrips;
        const fits = book.spells.filter((s) => blastFits(i.cantrip!, s) && (s.classes.includes("Warlock") || tome.includes(s.id)));
        const each = fits.map((s): PickOption => {
          const theirs = !known || known.names.length < known.of || tome.includes(s.id) || known.names.some((n) => n.toLowerCase() === s.name.toLowerCase());
          return { id: blastPick(i.id, s.id), name: `${i.name} (${s.name})`, does: i.does, ...(theirs ? {} : { why: `${s.name} is not one of their cantrips.` }) };
        });
        // One taken before the cantrip was asked for stands until it is given one.
        return mine.includes(i.id) || each.length === 0 ? [plain, ...each] : each;
      }),
    });
    if (mine.includes("pact-of-the-blade")) {
      // classes/warlock/eldritch-invocation-options/pact-of-the-blade
      out.push({
        id: "pact-weapon",
        feature: "Pact of the Blade",
        says: "The pact weapon: one Simple or Martial Melee weapon. They are proficient with it, and its attack is written with their Charisma modifier where that is the better one. A Bonus Action conjures another, so it can be changed at any time.",
        count: 1,
        options: pactWeapons(book.weapons).map((w) => ({ id: w.id, name: w.name, does: `${w.category.replace(/ Weapons$/, "")}. ${w.damage}.` })),
      });
      out.push({
        id: "pact-damage",
        feature: "Pact of the Blade",
        says: "The damage the pact weapon deals: its own type, or Necrotic, Psychic or Radiant. It is theirs to choose with every attack, so it can be changed at any time.",
        count: 1,
        options: [...PACT_DAMAGE],
      });
    }
    if (mine.includes("pact-of-the-tome")) {
      // classes/warlock/eldritch-invocation-options/pact-of-the-tome
      out.push({
        id: "tome-cantrips",
        feature: "Pact of the Tome",
        says: "Three cantrips of the Book of Shadows, from any class's list. They are always prepared and count as Warlock spells. A Short or a Long Rest lets them be chosen again.",
        count: 3,
        options: spellOptions(book, (s) => s.level === 0),
      });
      out.push({
        id: "tome-rituals",
        feature: "Pact of the Tome",
        says: "Two level 1 spells of the Book of Shadows that have the Ritual tag, from any class's list. They are always prepared and count as Warlock spells. A Short or a Long Rest lets them be chosen again.",
        count: 2,
        options: spellOptions(book, (s) => s.level === 1 && s.ritual),
      });
    }
  }

  if (key === "bard" && sub) {
    out.push({
      id: "lore-skills",
      feature: "Bonus Proficiencies",
      says: "Three more skills of their choice.",
      count: 3,
      options: SKILLS.filter((s) => !input.skills.includes(s.id)).map((s) => ({ id: s.id, name: s.name, does: "" })),
    });
  }
  if (key === "ranger" && sub) out.push({ id: "prey", feature: "Hunter's Prey", says: "One of the two. A Short or a Long Rest lets it be changed.", count: 1, options: [...PREY] });
  if (key === "ranger" && sub && L >= 7) out.push({ id: "tactics", feature: "Defensive Tactics", says: "One of the two. A Short or a Long Rest lets it be changed.", count: 1, options: [...TACTICS] });
  if (key === "cleric" && L >= 7) out.push({ id: "blessed-strikes", feature: "Blessed Strikes", says: "One of the two.", count: 1, options: [...BLESSED_STRIKES] });
  if (key === "druid" && L >= 7) out.push({ id: "elemental-fury", feature: "Elemental Fury", says: "One of the two.", count: 1, options: [...ELEMENTAL_FURY] });
  if (key === "sorcerer" && sub && L >= 6) {
    out.push({
      id: "affinity",
      feature: "Elemental Affinity",
      says: "One damage type. They have Resistance to it, and their Charisma modifier goes on one damage roll of a spell that deals it.",
      count: 1,
      options: AFFINITIES.map((kind) => ({ id: kind.toLowerCase(), name: kind, does: "" })),
    });
  }
  if (key === "bard" && sub && L >= 6) {
    // classes/bard/bard-subclass-college-of-lore/level-6-magical-discoveries
    out.push({
      id: "discoveries",
      feature: "Magical Discoveries",
      says: "Two spells from the Cleric's, the Druid's or the Wizard's list: cantrips, or spells of a level they have spell slots for. They are always prepared. A new Bard level lets one be changed.",
      count: 2,
      options: spellOptions(book, (s) => s.level <= bardSlotLevel(L) && SECRET_LISTS.some((c) => s.classes.includes(c)), { levels: true }),
    });
  }
  if (key === "warlock") {
    // classes/warlock/warlock-class-features/level-11-mystic-arcanum
    for (const a of ARCANA) {
      if (L < a.from) continue;
      out.push({
        id: a.id,
        feature: "Mystic Arcanum",
        says: `One Warlock spell of level ${a.spell}. It is cast once before a Long Rest, without a spell slot. A new Warlock level lets it be changed.`,
        count: 1,
        options: spellOptions(book, (s) => s.level === a.spell && s.classes.includes("Warlock")),
      });
    }
  }
  if (key === "wizard" && L >= 18) {
    // classes/wizard/wizard-class-features/level-18-spell-mastery: "a level 1 and a level 2 spell in your spellbook that have a casting time of an action".
    for (const [id, level] of [["mastery-1", 1], ["mastery-2", 2]] as const) {
      out.push({
        id,
        feature: "Spell Mastery",
        says: `One level ${level} spell of their spellbook with a casting time of an action. It is always prepared, and is cast at level ${level} without a spell slot as often as they like. A Long Rest lets it be changed.`,
        count: 1,
        options: spellOptions(book, (s) => s.level === level && s.classes.includes("Wizard") && /^Action/.test(s.castingTime)),
      });
    }
  }
  if (key === "wizard" && L >= 20) {
    // classes/wizard/wizard-class-features/level-20-signature-spells
    out.push({
      id: "signature",
      feature: "Signature Spells",
      says: "Two level 3 spells of their spellbook. They are always prepared, and each is cast once at level 3 without a spell slot before a Short or a Long Rest: under Features.",
      count: 2,
      options: spellOptions(book, (s) => s.level === 3 && s.classes.includes("Wizard")),
    });
  }
  if (key === "druid" && sub) {
    out.push({
      id: "land",
      feature: "Circle of the Land Spells",
      says: "One kind of land. Its spells are always prepared. A Long Rest lets it be changed.",
      count: 1,
      options: LANDS.map((l) => ({ id: l.id, name: l.name, does: `${listed(l.spells.filter(([from]) => from <= L).flatMap(([, names]) => [...names]))}.` })),
    });
  }
  return out;
}

/** What is still to choose, and what goes against the book, for the picks as they stand. */
export function pickState(list: readonly ClassPick[], picks: Picks): { open: string[]; problems: string[] } {
  const open: string[] = [];
  const problems: string[] = [];
  for (const pick of list) {
    const mine = chosen(picks, pick.id);
    const unknown = mine.filter((id) => !pick.options.some((o) => o.id === id));
    const barred = pick.options.filter((o) => o.why && mine.includes(o.id));
    if (unknown.length > 0) problems.push(`${pick.feature}: something chosen is not among its options. Choose again.`);
    for (const o of barred) problems.push(`${pick.feature}: ${o.name} cannot be chosen. ${o.why}`);
    if (mine.length > pick.count) problems.push(`${pick.feature} takes ${pick.count}, and ${mine.length} are ticked.`);
    else if (mine.length < pick.count) open.push(`${pick.feature}: ${times(pick.count - mine.length, "more", "more")} to choose.`);
  }
  return { open, problems };
}

/** The picks with every answer that is no longer asked for, or no longer allowed, taken out. */
export function keptPicks(list: readonly ClassPick[], picks: Picks): Picks {
  const out: Picks = {};
  for (const pick of list) {
    const mine = chosen(picks, pick.id).filter((id) => pick.options.some((o) => o.id === id && !o.why));
    if (mine.length > 0) out[pick.id] = mine.slice(0, pick.count);
  }
  return out;
}

// ---- what the answers give ---------------------------------------------------------------------

export interface Gifts {
  /** Added to Armor Class while armour is worn: the Defense style. */
  acInArmor: number;
  /** Added to attack rolls with Ranged weapons: the Archery style. */
  ranged: number;
  /** More skills, by id: the College of Lore's three. */
  skills: string[];
  /** More cantrips from the class's own list than its table gives: a Thaumaturge's or a Magician's one. */
  moreCantrips: number;
  /** Cantrips of another class's list, by name: Blessed Warrior and Druidic Warrior. */
  cantrips: string[];
  /** Proficient with Martial weapons whatever the class says: a Protector and a Warden. */
  martial: boolean;
  /** Always-on features the answers switch on, by their id among the sheet's features. */
  features: string[];
  /** The mastery property used with each kind of weapon chosen, by the weapon's id. */
  masteries: Record<string, string>;
  /** What was chosen and what it gives, a line each, for the sheet's notes. */
  lines: string[];
  /** Damage they have Resistance to: a Land Druid's Nature's Ward, a Draconic Sorcerer's Elemental Affinity. */
  resist: DamageType[];
  /** Why, a line each, for the sheet's notes. */
  resistWhy: string[];
  /** A Warlock's pact weapon, by the weapon's id, and the damage it deals when that is not the weapon's own. */
  pact?: { weapon: string; kind?: DamageType };
}

export function giftsOf(input: Pick<PickInput, "cls" | "level" | "sub" | "picks">, book: PickBook): Gifts {
  const key = classKeyOf(input.cls);
  const L = Math.min(20, Math.max(1, Math.trunc(input.level)));
  const sub = input.sub && L >= SUBCLASS_LEVEL;
  const p = input.picks;
  const out: Gifts = { acInArmor: 0, ranged: 0, skills: [], moreCantrips: 0, cantrips: [], martial: false, features: [], masteries: {}, lines: [], resist: [], resistWhy: [] };
  if (!key) return out;

  const styles = chosen(p, "style");
  const styleFrom = key === "fighter" ? 1 : key === "paladin" || key === "ranger" ? 2 : 0;
  if (styleFrom > 0 && L >= styleFrom && styles.length > 0) {
    if (styles.includes("defense")) out.acInArmor = 1;
    if (styles.includes("archery")) out.ranged = 2;
    const named = [...STYLES, BLESSED, DRUIDIC].filter((s) => styles.includes(s.id));
    for (const s of named) out.lines.push(`Fighting Style, ${s.name}: ${s.does}`);
    if ((styles.includes(BLESSED.id) && key === "paladin") || (styles.includes(DRUIDIC.id) && key === "ranger")) {
      out.cantrips = chosen(p, "style-cantrips").flatMap((id) => book.spells.filter((s) => s.id === id && s.level === 0).map((s) => s.name));
    }
  }

  if (masteryCount(key, L) > 0) {
    const mine = chosen(p, "masteries").flatMap((id) => book.weapons.filter((w) => w.id === id));
    for (const w of mine) out.masteries[w.id] = w.mastery;
    if (mine.length > 0) out.lines.push(`Weapon Mastery: ${listed(mine.map((w) => `${w.name} (${w.mastery})`))}. The app has each property happen when an attack with the weapon calls for it.`);
  }

  const order = chosen(p, "order")[0];
  if (key === "cleric" && order) {
    const o = DIVINE_ORDERS.find((x) => x.id === order);
    if (o) out.lines.push(`Divine Order, ${o.name}: ${o.does}`);
    if (order === "protector") out.martial = true;
    if (order === "thaumaturge") {
      out.moreCantrips = 1;
      out.features.push("thaumaturge");
    }
  }
  if (key === "druid" && order) {
    const o = PRIMAL_ORDERS.find((x) => x.id === order);
    if (o) out.lines.push(`Primal Order, ${o.name}: ${o.does}`);
    if (order === "warden") out.martial = true;
    if (order === "magician") {
      out.moreCantrips = 1;
      out.features.push("magician");
    }
  }

  if (key === "sorcerer" && metamagicCount(L) > 0) {
    const mine = METAMAGIC.filter((m) => has(p, "metamagic", m.id));
    if (mine.length > 0) out.lines.push(`Metamagic: ${listed(mine.map((m) => m.name))}. Each is a tick on Cast while playing, and the app does what it says to the spell.`);
  }
  if (key === "warlock") {
    for (const i of INVOCATIONS)
      for (const answer of chosen(p, "invocations").filter((x) => invocationOf(x) === i)) {
        const spell = answer === i.id ? undefined : book.spells.find((s) => blastPick(i.id, s.id) === answer);
        out.lines.push(`Eldritch Invocation, ${i.name}${spell ? ` (${spell.name})` : ""}: ${i.does}`);
      }
    const weapon = pactWeaponId(p);
    if (weapon && pactWeapons(book.weapons).some((w) => w.id === weapon)) {
      const kind = PACT_KINDS[chosen(p, "pact-damage")[0] ?? ""];
      out.pact = { weapon, ...(kind ? { kind } : {}) };
    }
  }
  if (key === "bard" && sub) out.skills = chosen(p, "lore-skills").filter((id) => SKILLS.some((s) => s.id === id));
  if (key === "ranger" && sub) {
    const prey = PREY.find((x) => has(p, "prey", x.id));
    if (prey) out.lines.push(`Hunter's Prey, ${prey.name}: ${prey.does}`);
  }
  if (key === "druid" && sub) {
    const land = LANDS.find((x) => has(p, "land", x.id));
    if (land) out.lines.push(`Circle of the Land, ${land.name}: its spells are always prepared and are among their spells.`);
    const ward = land && L >= 10 ? WARDS[land.id] : undefined;
    if (ward) {
      out.resist.push(ward);
      out.resistWhy.push(`Resistance to ${ward} damage: Nature's Ward, for the ${land!.name.toLowerCase()} land they chose. It follows the land when the land is chosen again under Choices of the class.`);
    }
  }
  if (key === "ranger" && sub && L >= 7) {
    const tactic = TACTICS.find((x) => has(p, "tactics", x.id));
    if (tactic) out.lines.push(`Defensive Tactics, ${tactic.name}: ${tactic.does}`);
  }
  if (key === "cleric" && L >= 7) {
    const o = BLESSED_STRIKES.find((x) => has(p, "blessed-strikes", x.id));
    if (o) out.lines.push(`Blessed Strikes, ${o.name}: ${o.does}`);
  }
  if (key === "druid" && L >= 7) {
    const o = ELEMENTAL_FURY.find((x) => has(p, "elemental-fury", x.id));
    if (o) out.lines.push(`Elemental Fury, ${o.name}: ${o.does}`);
  }
  if (key === "sorcerer" && sub && L >= 6) {
    const kind = AFFINITIES.find((x) => has(p, "affinity", x.toLowerCase()));
    if (kind) {
      out.resist.push(kind);
      out.resistWhy.push(`Resistance to ${kind} damage: Elemental Affinity. The app also adds their Charisma modifier to one damage roll of a spell that deals ${kind} damage.`);
    }
  }
  return out;
}

// ---- the spells a class always has --------------------------------------------------------------

export interface AlwaysSpell {
  /** The spell's name in the rule book. */
  name: string;
  /** The feature that gives it. */
  from: string;
  /** How it is cast: 0 with a spell slot, -1 at will, or so many times before a Long Rest and never with a slot. */
  per: number;
  /** Castings without a spell slot before a Long Rest, for a spell that is otherwise cast with one. */
  free: number;
  /** It is cast on themselves alone, so choosing the same spell to cast on anybody is no waste (docs/rulebook.md R255). */
  self?: true;
}

/** The invocation that lets a Warlock cast this spell on themselves without a spell slot, when they have it. */
export function selfCasting(level: number, picks: Picks, spell: string): { feature: string; dim: boolean } | undefined {
  const i = INVOCATIONS.find((x) => x.spell?.self && x.spell.name.toLowerCase() === spell.toLowerCase() && level >= x.from && has(picks, "invocations", x.id));
  return i && { feature: i.name, dim: i.spell!.dim === true };
}
export const selfCastWhy = (who: string, feature: string, spell: string): string => `${feature} casts ${spell} on ${who} and on nobody else.`;
export const dimCastWhy = (feature: string): string => `${feature} waits for Dim Light or Darkness, and it is brighter than that where they are.`;

/**
 * The spells someone has prepared whatever they choose: "You always have the
 * ... spell prepared", and the ones an invocation lets a Warlock cast
 * without a spell slot. They do not count against the spells a class
 * prepares.
 */
export function alwaysPrepared(input: Pick<PickInput, "cls" | "level" | "sub" | "picks">, book?: Pick<PickBook, "spells">): AlwaysSpell[] {
  const key = classKeyOf(input.cls);
  if (!key) return [];
  const L = Math.min(20, Math.max(1, Math.trunc(input.level)));
  const sub = input.sub && L >= SUBCLASS_LEVEL;
  const out: AlwaysSpell[] = [];
  const add = (name: string, from: string, per = 0, free = 0, self = false): void => {
    if (!out.some((s) => s.name === name)) out.push({ name, from, per, free, ...(self ? { self: true as const } : {}) });
  };
  // classes/druid/druid-class-features/level-1-druidic
  if (key === "druid") add("Speak with Animals", "Druidic");
  // classes/paladin/paladin-class-features/level-2-paladins-smite and level-5-faithful-steed
  if (key === "paladin" && L >= 2) add("Divine Smite", "Paladin's Smite", 0, 1);
  if (key === "paladin" && L >= 5) add("Find Steed", "Faithful Steed", 0, 1);
  // classes/ranger/ranger-class-features/level-1-favored-enemy
  // The names are spelled as the rule book's spell list spells them, with its own apostrophe: a sheet keeps a spell under that spelling.
  if (key === "ranger") add("Hunter\u2019s Mark", "Favored Enemy", 0, CLASS_COLUMNS.favoredEnemy[L - 1] ?? 0);
  // A spell chosen in the steps is kept by its id; its name is the book's to give. With no book at hand they are left out.
  const named = (pick: PickId): string[] => (input.picks[pick] ?? []).flatMap((id) => (book?.spells ?? []).filter((s) => s.id === id).map((s) => s.name));
  // classes/bard/bard-class-features/level-20-words-of-creation: "You always have the Power Word Heal and Power Word Kill spells prepared."
  if (key === "bard" && L >= 20) for (const name of ["Power Word Heal", "Power Word Kill"]) add(name, "Words of Creation");
  // classes/bard/bard-subclass-college-of-lore/level-6-magical-discoveries: "You always have the chosen spells prepared".
  if (key === "bard" && sub && L >= 6) for (const name of named("discoveries")) add(name, "Magical Discoveries");
  // classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-18-dragon-companion: "You can also cast it once without a spell slot".
  if (key === "sorcerer" && sub && L >= 18) add("Summon Dragon", "Dragon Companion", 0, 1);
  // classes/warlock/warlock-class-features/level-9-contact-patron
  if (key === "warlock" && L >= 9) add("Contact Other Plane", "Contact Patron", 0, 1);
  // classes/warlock/warlock-class-features/level-11-mystic-arcanum: "You can cast your arcanum spell once without expending a spell slot".
  if (key === "warlock") for (const a of ARCANA) if (L >= a.from) for (const name of named(a.id)) add(name, "Mystic Arcanum", 1);
  // classes/wizard/wizard-class-features/level-18-spell-mastery: "you can cast them at their lowest level without expending a spell slot".
  if (key === "wizard" && L >= 18) for (const name of [...named("mastery-1"), ...named("mastery-2")]) add(name, "Spell Mastery", -1);
  // classes/wizard/wizard-class-features/level-20-signature-spells: "You always have these spells prepared".
  if (key === "wizard" && L >= 20) for (const name of named("signature")) add(name, "Signature Spells");
  if (sub) {
    const table = SUBCLASS_SPELLS[key];
    for (const [from, names] of table?.spells ?? []) if (L >= from) for (const name of names) add(name, table!.feature);
    if (key === "druid") {
      const land = LANDS.find((x) => has(input.picks, "land", x.id));
      for (const [from, names] of land?.spells ?? []) if (L >= from) for (const name of names) add(name, "Circle of the Land Spells");
    }
  }
  if (key === "warlock") {
    for (const i of INVOCATIONS) {
      if (i.spell && L >= i.from && has(input.picks, "invocations", i.id)) add(i.spell.name, i.name, i.spell.per, 0, i.spell.self);
    }
    // classes/warlock/eldritch-invocation-options/pact-of-the-tome: "While the book is on your person, you have the
    // chosen spells prepared, and they function as Warlock spells for you."
    if (has(input.picks, "invocations", "pact-of-the-tome")) for (const name of [...named("tome-cantrips"), ...named("tome-rituals")]) add(name, "Pact of the Tome");
  }
  return out;
}

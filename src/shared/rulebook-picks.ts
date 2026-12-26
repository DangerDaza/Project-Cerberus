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
import { SKILLS } from "./rulebook-play.ts";

export const PICK_IDS = ["style", "style-cantrips", "masteries", "order", "lore-skills", "metamagic", "invocations", "prey", "land"] as const;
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
  { id: "great-weapon-fighting", name: "Great Weapon Fighting", does: "With a Melee weapon held in two hands, a 1 or a 2 on a damage die counts as a 3. That is yours to call." },
  { id: "two-weapon-fighting", name: "Two-Weapon Fighting", does: "The extra attack of a Light weapon adds their ability modifier to its damage, as the attack on the sheet already does." },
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
  { id: "horde-breaker", name: "Horde Breaker", does: "Once a turn, one more attack with the same weapon against another creature within 5 feet of the first. Press Attack again." },
];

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
  /** A spell it lets them cast without a spell slot: at will (-1), or so many times before a Long Rest. */
  spell?: { name: string; per: number };
}

/** classes/warlock/eldritch-invocation-options. */
export const INVOCATIONS: readonly Invocation[] = [
  { id: "agonizing-blast", name: "Agonizing Blast", from: 2, does: "One of their Warlock cantrips that deals damage adds their Charisma modifier to its damage. Add it by hand when it hits." },
  { id: "armor-of-shadows", name: "Armor of Shadows", from: 1, does: "Mage Armor on themselves without a spell slot.", spell: { name: "Mage Armor", per: -1 } },
  { id: "ascendant-step", name: "Ascendant Step", from: 5, does: "Levitate on themselves without a spell slot.", spell: { name: "Levitate", per: -1 } },
  { id: "devils-sight", name: "Devil's Sight", from: 2, does: "They see normally in Dim Light and Darkness, magical or not, within 120 feet." },
  { id: "devouring-blade", name: "Devouring Blade", from: 12, needs: "thirsting-blade", does: "Thirsting Blade gives two more attacks with the pact weapon in place of one." },
  { id: "eldritch-mind", name: "Eldritch Mind", from: 1, does: "Advantage on Constitution saving throws to keep Concentration. Tick Advantage when that throw is theirs to roll." },
  { id: "eldritch-smite", name: "Eldritch Smite", from: 5, needs: "pact-of-the-blade", does: "Once a turn on a hit with the pact weapon, a Pact Magic slot deals 1d8 Force damage and 1d8 more for each level of the slot, and can knock a Huge or smaller target Prone." },
  { id: "eldritch-spear", name: "Eldritch Spear", from: 2, does: "One of their Warlock cantrips that deals damage reaches 30 feet farther for each Warlock level." },
  { id: "fiendish-vigor", name: "Fiendish Vigor", from: 2, does: "False Life on themselves without a spell slot, for the highest number its die can show.", spell: { name: "False Life", per: -1 } },
  { id: "gaze-of-two-minds", name: "Gaze of Two Minds", from: 5, does: "As a Bonus Action they touch a willing creature and perceive through its senses until the end of their next turn." },
  { id: "gift-of-the-depths", name: "Gift of the Depths", from: 5, does: "They breathe underwater and swim as fast as they walk. Water Breathing once before a Long Rest without a spell slot.", spell: { name: "Water Breathing", per: 1 } },
  { id: "gift-of-the-protectors", name: "Gift of the Protectors", from: 9, needs: "pact-of-the-tome", does: "A creature whose name is in their Book of Shadows drops to 1 Hit Point in place of 0, once before a Long Rest." },
  { id: "investment-of-the-chain-master", name: "Investment of the Chain Master", from: 5, needs: "pact-of-the-chain", does: "Their familiar flies or swims 40 feet, attacks on their Bonus Action, and uses their spell save DC." },
  { id: "lessons-of-the-first-ones", name: "Lessons of the First Ones", from: 2, does: "One Origin feat of their choice. Add what it gives by hand." },
  { id: "lifedrinker", name: "Lifedrinker", from: 9, needs: "pact-of-the-blade", does: "Once a turn on a hit with the pact weapon, 1d6 more Necrotic, Psychic or Radiant damage, and they can spend a Hit Point Die to heal." },
  { id: "mask-of-many-faces", name: "Mask of Many Faces", from: 2, does: "Disguise Self without a spell slot.", spell: { name: "Disguise Self", per: -1 } },
  { id: "master-of-myriad-forms", name: "Master of Myriad Forms", from: 5, does: "Alter Self without a spell slot.", spell: { name: "Alter Self", per: -1 } },
  { id: "misty-visions", name: "Misty Visions", from: 2, does: "Silent Image without a spell slot.", spell: { name: "Silent Image", per: -1 } },
  { id: "one-with-shadows", name: "One with Shadows", from: 5, does: "In Dim Light or Darkness, Invisibility on themselves without a spell slot.", spell: { name: "Invisibility", per: -1 } },
  { id: "otherworldly-leap", name: "Otherworldly Leap", from: 2, does: "Jump on themselves without a spell slot.", spell: { name: "Jump", per: -1 } },
  { id: "pact-of-the-blade", name: "Pact of the Blade", from: 1, does: "As a Bonus Action they conjure a pact weapon they are proficient with, and may attack with Charisma. Write its attack on the sheet with their Charisma modifier." },
  { id: "pact-of-the-chain", name: "Pact of the Chain", from: 1, does: "Find Familiar without a spell slot, with special forms to choose from. The familiar can attack in place of one of their attacks.", spell: { name: "Find Familiar", per: -1 } },
  { id: "pact-of-the-tome", name: "Pact of the Tome", from: 1, does: "A Book of Shadows with three cantrips and two level 1 Ritual spells from any class's list. Add those spells to the sheet by hand." },
  { id: "repelling-blast", name: "Repelling Blast", from: 2, does: "One of their Warlock cantrips that attacks pushes a Large or smaller creature it hits up to 10 feet away." },
  { id: "thirsting-blade", name: "Thirsting Blade", from: 5, needs: "pact-of-the-blade", does: "Two attacks with the pact weapon with one Attack action: press Attack twice." },
  { id: "visions-of-distant-realms", name: "Visions of Distant Realms", from: 9, does: "Arcane Eye without a spell slot.", spell: { name: "Arcane Eye", per: -1 } },
  { id: "whispers-of-the-grave", name: "Whispers of the Grave", from: 7, does: "Speak with Dead without a spell slot.", spell: { name: "Speak with Dead", per: -1 } },
  { id: "witch-sight", name: "Witch Sight", from: 15, does: "Truesight within 30 feet." },
];

/** How many Metamagic options a Sorcerer has: two at level 2, "two more options" at levels 10 and 17. */
export const metamagicCount = (level: number): number => (level >= 17 ? 6 : level >= 10 ? 4 : level >= 2 ? 2 : 0);

// ---- what there is to choose -------------------------------------------------------------------

export interface PickBook {
  weapons: readonly WeaponEntry[];
  spells: readonly SpellEntry[];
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
  /** Skills they are proficient in already, by id. */
  skills: readonly string[];
}

const chosen = (picks: Picks, id: PickId): string[] => picks[id] ?? [];
const has = (picks: Picks, id: PickId, option: string): boolean => chosen(picks, id).includes(option);
const listed = (items: readonly string[], last: "or" | "and" = "and"): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`);
const times = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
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
      says: `They use the mastery property of ${times(kinds, "kind", "kinds")} of weapon. A Long Rest lets one be changed: change it here.`,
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
      options: [...STYLES, ...(key === "paladin" ? [BLESSED] : key === "ranger" ? [DRUIDIC] : [])],
    });
    const other = has(input.picks, "style", BLESSED.id) && key === "paladin" ? "Cleric" : has(input.picks, "style", DRUIDIC.id) && key === "ranger" ? "Druid" : "";
    if (other) out.push({ id: "style-cantrips", feature: "Fighting Style", says: `Two ${other} cantrips. They count as ${key === "paladin" ? "Paladin" : "Ranger"} spells for them.`, count: 2, options: cantripsOf(book, other) });
  }

  if (key === "cleric") out.push({ id: "order", feature: "Divine Order", says: "One sacred role.", count: 1, options: [...DIVINE_ORDERS] });
  if (key === "druid") out.push({ id: "order", feature: "Primal Order", says: "One sacred role.", count: 1, options: [...PRIMAL_ORDERS] });

  if (key === "sorcerer" && metamagicCount(L) > 0) {
    out.push({
      id: "metamagic",
      feature: "Metamagic",
      says: `${times(metamagicCount(L), "option", "options")}. Each is used under Features while playing, for Sorcery Points.`,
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
      says: `${times(count, "invocation", "invocations")}. Each new Warlock level lets one be changed: change it here.`,
      count,
      options: INVOCATIONS.map((i) => {
        const needs = i.needs ? INVOCATIONS.find((x) => x.id === i.needs) : undefined;
        const why = L < i.from ? `It asks for a Warlock of level ${i.from}.` : needs && !mine.includes(needs.id) ? `It asks for ${needs.name}.` : "";
        return { id: i.id, name: i.name, does: i.does, ...(why ? { why } : {}) };
      }),
    });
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
  if (key === "ranger" && sub) out.push({ id: "prey", feature: "Hunter's Prey", says: "One of the two. A Short or a Long Rest lets it be changed: change it here.", count: 1, options: [...PREY] });
  if (key === "druid" && sub) {
    out.push({
      id: "land",
      feature: "Circle of the Land Spells",
      says: "One kind of land. Its spells are always prepared. A Long Rest lets it be changed: change it here.",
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
}

export function giftsOf(input: Pick<PickInput, "cls" | "level" | "sub" | "picks">, book: PickBook): Gifts {
  const key = classKeyOf(input.cls);
  const L = Math.min(20, Math.max(1, Math.trunc(input.level)));
  const sub = input.sub && L >= SUBCLASS_LEVEL;
  const p = input.picks;
  const out: Gifts = { acInArmor: 0, ranged: 0, skills: [], moreCantrips: 0, cantrips: [], martial: false, features: [], masteries: {}, lines: [] };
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
    if (mine.length > 0) out.lines.push(`Weapon Mastery: ${listed(mine.map((w) => `${w.name} (${w.mastery})`))}. What each property does is written on the attack, and saying that it happens is yours.`);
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
    if (mine.length > 0) out.lines.push(`Metamagic: ${listed(mine.map((m) => m.name))}. Use one under Features while playing; what it changes about the spell is yours to apply.`);
  }
  if (key === "warlock") {
    for (const i of INVOCATIONS.filter((x) => has(p, "invocations", x.id))) out.lines.push(`Eldritch Invocation, ${i.name}: ${i.does}`);
  }
  if (key === "bard" && sub) out.skills = chosen(p, "lore-skills").filter((id) => SKILLS.some((s) => s.id === id));
  if (key === "ranger" && sub) {
    const prey = PREY.find((x) => has(p, "prey", x.id));
    if (prey) out.lines.push(`Hunter's Prey, ${prey.name}: ${prey.does}`);
  }
  if (key === "druid" && sub) {
    const land = LANDS.find((x) => has(p, "land", x.id));
    if (land) out.lines.push(`Circle of the Land, ${land.name}: its spells are always prepared and are among their spells.`);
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
}

/**
 * The spells someone has prepared whatever they choose: "You always have the
 * ... spell prepared", and the ones an invocation lets a Warlock cast
 * without a spell slot. They do not count against the spells a class
 * prepares.
 */
export function alwaysPrepared(input: Pick<PickInput, "cls" | "level" | "sub" | "picks">): AlwaysSpell[] {
  const key = classKeyOf(input.cls);
  if (!key) return [];
  const L = Math.min(20, Math.max(1, Math.trunc(input.level)));
  const sub = input.sub && L >= SUBCLASS_LEVEL;
  const out: AlwaysSpell[] = [];
  const add = (name: string, from: string, per = 0, free = 0): void => {
    if (!out.some((s) => s.name === name)) out.push({ name, from, per, free });
  };
  // classes/druid/druid-class-features/level-1-druidic
  if (key === "druid") add("Speak with Animals", "Druidic");
  // classes/paladin/paladin-class-features/level-2-paladins-smite and level-5-faithful-steed
  if (key === "paladin" && L >= 2) add("Divine Smite", "Paladin's Smite", 0, 1);
  if (key === "paladin" && L >= 5) add("Find Steed", "Faithful Steed", 0, 1);
  // classes/ranger/ranger-class-features/level-1-favored-enemy
  // The names are spelled as the rule book's spell list spells them, with its own apostrophe: a sheet keeps a spell under that spelling.
  if (key === "ranger") add("Hunter\u2019s Mark", "Favored Enemy", 0, CLASS_COLUMNS.favoredEnemy[L - 1] ?? 0);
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
      if (i.spell && L >= i.from && has(input.picks, "invocations", i.id)) add(i.spell.name, i.name, i.spell.per);
    }
  }
  return out;
}

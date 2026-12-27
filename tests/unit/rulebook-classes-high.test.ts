// Levels 6 to 20 of the twelve classes: what is counted there, and what
// each thing under Features does when it is used. Every number written into
// src/shared/rulebook-classes.ts for those levels is held against the
// sentence of the rule book it comes from.

import { describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import {
  ACTION_IDS,
  CLASS_KEYS,
  NOTES_TO,
  RESIST,
  STATES,
  TALLY_MOST,
  actionsOf,
  backWords,
  featuresAt,
  leftOf,
  markDie,
  resourcesOf,
  speedBonus,
  stateName,
  usableDown,
  useAction,
  usesOf,
  type ClassState,
  type UseEvent,
  type UseNow,
  type UseOutcome,
} from "../../src/shared/rulebook-classes.ts";
import { DAMAGE_TYPES } from "../../src/shared/rulebook-full.ts";
import { MEND_IDS, mendLabel, mendersOf } from "../../src/shared/rulebook-mend.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plain = (text: string): string => text.replace(/\u2019/g, "'").replace(/\u2013/g, "-");
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => plain(JSON.stringify(blocksOf(id))).replace(/\*/g, "");

const scores = (over: Partial<ClassState["scores"]> = {}): ClassState["scores"] => ({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...over });
const proficiency = (level: number): number => 2 + Math.floor((level - 1) / 4);
const who = (key: string, level: number, more: Partial<ClassState> = {}): ClassState => ({ cls: key, level, sub: false, scores: scores(), proficiency: proficiency(level), ...more });
const people = [
  { personId: 1, name: "Sam Calloway", hp: 20, max: 60, down: false, dead: false },
  { personId: 2, name: "Ruth Vane", hp: 4, max: 20, down: false, dead: false },
  { personId: 3, name: "A Ghoul", hp: 22, max: 22, down: false, dead: false },
];
const nowFor = (s: ClassState, more: Partial<UseNow> = {}): UseNow => ({
  who: "Sam Calloway",
  personId: 1,
  left: leftOf(resourcesOf(s), { spent: {}, on: [] }),
  on: [],
  slots: [],
  people,
  lastHit: 0,
  ...more,
});
/** What is left with some of it spent. */
const leftWith = (s: ClassState, spent: Record<string, number>): Record<string, number> => leftOf(resourcesOf(s), { spent, on: [] });
const falls = (...dice: number[]): ((sides: number) => number) => {
  let i = 0;
  return () => dice[i++ % dice.length]!;
};
const used = (s: ClassState, id: string, input = {}, now = nowFor(s), roll = falls(4)): UseOutcome => {
  const out = useAction(s, now, id, input, roll);
  if ("problem" in out) throw new Error(out.problem);
  return out;
};
const refused = (s: ClassState, id: string, input = {}, now = nowFor(s)): string => {
  const out = useAction(s, now, id, input, falls(4));
  return "problem" in out ? out.problem : fail(`${id} was not refused`);
};
const names = (s: ClassState): string[] => actionsOf(s, nowFor(s)).map((a) => a.id);
const ids = (s: ClassState): string[] => resourcesOf(s).map((r) => `${r.id} ${r.max} ${r.back}${r.tally ? " tally" : ""}`);
const NOT_THEIRS = "That is not something their class and level give them.";

describe("levels 6 to 20: the notes and what belongs to them", () => {
  it("has a note for every feature up to level 20, and every use and counted thing belongs to one", () => {
    expect(NOTES_TO).toBe(20);
    for (const key of CLASS_KEYS) {
      const s = who(key, 20, { sub: true, scores: scores({ str: 16, dex: 16, con: 16, int: 16, wis: 16, cha: 16 }) });
      const noted = new Set(featuresAt(key, 20, true).map((f) => f.name));
      for (const a of actionsOf(s, nowFor(s))) expect(noted.has(a.feature), `${key}: ${a.id} belongs to ${a.feature}`).toBe(true);
      for (const r of resourcesOf(s)) expect(noted.has(r.feature), `${key}: ${r.id} belongs to ${r.feature}`).toBe(true);
    }
    expect(new Set(ACTION_IDS).size).toBe(ACTION_IDS.length);
    // What mends a roll that failed is offered by the app at the roll, and is no button among the features
    // (giving a Bardic Inspiration die still is).
    expect(MEND_IDS.filter((id) => id !== "bardic-inspiration" && (ACTION_IDS as readonly string[]).includes(id))).toEqual([]);
  });

  it("offers each use from the level the book gives it, and not a level sooner", () => {
    const from: [string, number, boolean, string][] = [
      ["barbarian", 11, false, "relentless-rage"],
      ["barbarian", 15, false, "persistent-rage"],
      ["barbarian", 14, true, "intimidating-presence"],
      ["bard", 18, false, "superior-inspiration"],
      ["cleric", 10, false, "divine-intervention"],
      ["druid", 6, true, "natural-recovery"],
      ["druid", 14, true, "natures-sanctuary"],
      ["druid", 20, false, "nature-magician"],
      ["fighter", 18, true, "heroic-rally"],
      ["monk", 6, true, "wholeness-of-body"],
      ["monk", 15, false, "perfect-focus"],
      ["monk", 17, true, "quivering-palm"],
      ["monk", 18, false, "superior-defense"],
      ["paladin", 9, false, "abjure-foes"],
      ["paladin", 14, false, "restoring-touch"],
      ["paladin", 20, true, "holy-nimbus"],
      ["ranger", 10, false, "tireless"],
      ["ranger", 14, false, "natures-veil"],
      ["ranger", 11, true, "superior-hunters-prey"],
      ["ranger", 15, true, "superior-hunters-defense"],
      ["rogue", 5, false, "cunning-strike-save"],
      ["rogue", 20, false, "stroke-of-luck"],
      ["sorcerer", 7, false, "innate-sorcery-points"],
      ["sorcerer", 20, false, "metamagic-free"],
      ["sorcerer", 14, true, "dragon-wings"],
      ["warlock", 6, true, "dark-ones-own-luck"],
      ["warlock", 10, true, "fiendish-resilience"],
      ["warlock", 14, true, "hurl-through-hell"],
      ["wizard", 20, false, "signature-spell-1"],
    ];
    for (const [key, level, sub, id] of from) {
      expect(names(who(key, level, { sub })), `${key} ${level}: ${id}`).toContain(id);
      expect(names(who(key, level - 1, { sub })), `${key} ${level - 1}: ${id}`).not.toContain(id);
      // A subclass's own needs the subclass.
      if (sub) expect(names(who(key, level)), `${key} ${level} with no subclass: ${id}`).not.toContain(id);
      // And the feature it names is one the class's table has at that level.
      const feature = actionsOf(who(key, level, { sub }), nowFor(who(key, level, { sub }))).find((a) => a.id === id)!.feature;
      expect(featuresAt(key, level, sub).some((f) => f.name === feature && f.level <= level), `${key} ${level}: ${feature}`).toBe(true);
    }
  });
});

describe("levels 6 to 20: what is counted, and which rest brings it back", () => {
  it("counts what each class's features say, by level", () => {
    expect(words("classes/fighter/fighter-class-features/level-9-indomitable")).toContain("You can use this feature twice before a Long Rest starting at level 13 and three times before a Long Rest starting at level 17.");
    expect(ids(who("fighter", 8))).toEqual(["second-wind 3 one-short", "action-surge 1 short"]);
    expect(ids(who("fighter", 9))).toEqual(["second-wind 3 one-short", "action-surge 1 short", "indomitable 1 long"]);
    expect(ids(who("fighter", 13))).toContain("indomitable 2 long");
    expect(ids(who("fighter", 17))).toContain("indomitable 3 long");

    expect(ids(who("barbarian", 10))).toEqual(["rage 4 one-short"]);
    expect(ids(who("barbarian", 11))).toEqual(["rage 4 one-short", `relentless-rage ${TALLY_MOST} short tally`]);
    expect(ids(who("barbarian", 17, { sub: true }))).toEqual(["rage 6 one-short", `relentless-rage ${TALLY_MOST} short tally`, "persistent-rage 1 long", "intimidating-presence 1 long"]);

    expect(ids(who("cleric", 10))).toEqual(["channel-divinity 3 one-short", "divine-intervention 1 long"]);
    expect(ids(who("druid", 6, { sub: true }))).toEqual(["wild-shape 3 one-short", "wild-resurgence 1 long", "natural-recovery-spell 1 long", "natural-recovery 1 long"]);
    expect(ids(who("druid", 20))).toEqual(["wild-shape 4 one-short", "wild-resurgence 1 long", "nature-magician 1 long"]);

    // "a number of times equal to your Wisdom modifier (minimum of once)"
    for (const section of ["classes/monk/monk-subclass-warrior-of-the-open-hand/level-6-wholeness-of-body", "classes/ranger/ranger-class-features/level-10-tireless", "classes/ranger/ranger-class-features/level-14-natures-veil"]) {
      expect(words(section), section).toMatch(/a number of times equal to your Wisdom modifier \(minimum of once\), and you regain all expended uses when you finish a Long Rest/);
    }
    expect(ids(who("monk", 6, { sub: true }))).toEqual(["focus 6 short", "uncanny-metabolism 1 long", "wholeness-of-body 1 long"]);
    expect(ids(who("monk", 6, { sub: true, scores: scores({ wis: 16 }) }))).toContain("wholeness-of-body 3 long");
    expect(ids(who("ranger", 9))).toEqual([]);
    expect(ids(who("ranger", 14, { scores: scores({ wis: 14 }) }))).toEqual(["tireless 2 long", "natures-veil 2 long"]);
    expect(ids(who("ranger", 14, { scores: scores({ wis: 8 }) }))).toEqual(["tireless 1 long", "natures-veil 1 long"]);

    expect(ids(who("paladin", 20, { sub: true }))).toEqual(["lay-on-hands 100 long", "channel-divinity 3 one-short", "holy-nimbus 1 long"]);
    expect(ids(who("paladin", 20))).not.toContain("holy-nimbus 1 long");
    expect(ids(who("rogue", 19))).toEqual([]);
    expect(ids(who("rogue", 20))).toEqual(["stroke-of-luck 1 short"]);
    expect(ids(who("sorcerer", 14, { sub: true }))).toContain("dragon-wings 1 long");
    expect(words("classes/warlock/warlock-subclass-fiend-patron/level-6-dark-ones-own-luck")).toContain("a number of times equal to your Charisma modifier (minimum of once)");
    expect(ids(who("warlock", 14, { sub: true, scores: scores({ cha: 18 }) }))).toEqual(["magical-cunning 1 long", "dark-ones-own-luck 4 long", "hurl-through-hell 1 long"]);
    expect(ids(who("wizard", 20, { sub: true }))).toEqual(["arcane-recovery 1 long", "signature-spell-1 1 short", "signature-spell-2 1 short", `overchannel ${TALLY_MOST} long tally`]);
    expect(ids(who("wizard", 14))).toEqual(["arcane-recovery 1 long"]);
  });

  it("only keeps count of what grows with each use, and says nothing of it after a rest", () => {
    const s = who("barbarian", 11);
    const resources = resourcesOf(s);
    const use = (id: string): UseEvent => ({ type: "use", personId: 1, spent: [{ id, by: 1 }] });
    const twice = usesOf([use("relentless-rage"), use("relentless-rage"), use("rage")], 1, resources);
    expect(twice.spent["relentless-rage"]).toBe(2);
    // A rest brings Rage back and is told so; the count of Relentless Rage is cleared without a word.
    expect(backWords(resources, twice, "short")).toEqual(["Rage: all back"]);
    expect(usesOf([use("relentless-rage"), { type: "rest", personId: 1, kind: "short" }], 1, resources).spent["relentless-rage"]).toBe(0);
    // An Evoker's Overchannel is counted until a Long Rest.
    const wizard = resourcesOf(who("wizard", 14, { sub: true }));
    expect(usesOf([use("overchannel"), { type: "rest", personId: 1, kind: "short" }], 1, wizard).spent.overchannel).toBe(1);
    expect(usesOf([use("overchannel"), { type: "rest", personId: 1, kind: "long" }], 1, wizard).spent.overchannel).toBe(0);
  });

  it("ends what the later levels switch on when the book would", () => {
    const none = resourcesOf(who("monk", 18));
    const on = (id: string): UseEvent => ({ type: "use", personId: 1, spent: [], on: id });
    // Superior Defense: "for 1 minute".
    expect(usesOf([on("superior-defense"), { type: "fight-end" }], 1, none).on).toEqual([]);
    expect(usesOf([on("superior-defense"), { type: "scene" }], 1, none).on).toEqual([]);
    // Holy Nimbus: "for 10 minutes". It outlasts a fight, and not a rest.
    expect(usesOf([on("holy-nimbus"), { type: "fight-end" }], 1, none).on).toEqual(["holy-nimbus"]);
    expect(usesOf([on("holy-nimbus"), { type: "rest", personId: 1, kind: "short" }], 1, none).on).toEqual([]);
    // Dragon Wings: "for 1 hour". A new scene does not end them, a rest does.
    expect(usesOf([on("dragon-wings"), { type: "scene" }], 1, none).on).toEqual(["dragon-wings"]);
    expect(usesOf([on("dragon-wings"), { type: "rest", personId: 1, kind: "short" }], 1, none).on).toEqual([]);
    // Quivering Palm's vibrations last days, and Fiendish Resilience "until you choose a different one": neither ends by itself.
    const lasting = [on("quivering-palm"), on(`${RESIST}Fire`), { type: "fight-end" }, { type: "scene" }, { type: "rest", personId: 1, kind: "long" }] satisfies UseEvent[];
    expect(usesOf(lasting, 1, none).on).toEqual(["quivering-palm", `${RESIST}Fire`]);
    expect(STATES["quivering-palm"]?.ends).toEqual([]);
    expect(stateName("superior-defense")).toBe("Superior Defense");
    expect(stateName(`${RESIST}Fire`)).toBe("Resistance to Fire damage");
  });

  it("gives a Ranger their Roving speed from level 6", () => {
    expect(words("classes/ranger/ranger-class-features/level-6-roving")).toContain("Your Speed increases by 10 feet while you aren't wearing Heavy armor.");
    expect(speedBonus("ranger", 5)).toBe(0);
    expect(speedBonus("ranger", 6)).toBe(10);
    expect(speedBonus("ranger", 20)).toBe(10);
  });
});

describe("levels 6 to 20: using a feature", () => {
  it("a Barbarian's Relentless Rage is used at 0 Hit Points, against a DC that grows", () => {
    const text = words("classes/barbarian/barbarian-class-features/level-11-relentless-rage");
    expect(text).toContain("you can make a DC 10 Constitution saving throw. If you succeed, your Hit Points instead change to a number equal to twice your Barbarian level.");
    expect(text).toContain("Each time you use this feature after the first, the DC increases by 5. When you finish a Short or Long Rest, the DC resets to 10.");
    const s = who("barbarian", 11);
    const downed = people.map((p) => (p.personId === 1 ? { ...p, hp: 0, down: true } : p));
    expect(refused(s, "relentless-rage", {}, nowFor(s, { people: downed }))).toBe("They were not raging when they went down.");
    // The blow that brought them down ended the Rage: that is the moment the book means by "while your Rage is active".
    expect(used(s, "relentless-rage", {}, nowFor(s, { fell: true, people: downed })).saves).toHaveLength(1);
    expect(refused(s, "relentless-rage", {}, nowFor(s, { on: ["rage"] }))).toBe("They are not at 0 Hit Points.");
    const first = used(s, "relentless-rage", {}, nowFor(s, { on: ["rage"], people: downed }));
    expect(first.spent).toEqual([{ id: "relentless-rage", by: 1 }]);
    expect(first.saves).toEqual([{ target: 1, ability: "con", dc: 10, fail: "stays down", pass: "is back on their feet, kept up by rage alone", heal: 22 }]);
    const third = used(s, "relentless-rage", {}, nowFor(s, { on: ["rage"], people: downed, left: leftWith(s, { "relentless-rage": 2 }) }));
    expect(third.saves[0]?.dc).toBe(20);
    expect(third.notes[0]).toBe("The DC is 20 this time and 25 the next. A Short or a Long Rest puts it back to 10.");
    // Two things are used by someone who is down: this, and a Stone Goliath's answer to the blow that did it.
    expect(usableDown("relentless-rage")).toBe(true);
    expect(ACTION_IDS.filter(usableDown)).toEqual(["relentless-rage", "stones-endurance"]);
  });

  it("Persistent Rage brings every use of Rage back, once before a Long Rest", () => {
    expect(words("classes/barbarian/barbarian-class-features/level-15-persistent-rage")).toContain("When you roll Initiative, you can regain all expended uses of Rage. After you regain uses of Rage in this way, you can't do so again until you finish a Long Rest.");
    const s = who("barbarian", 15);
    expect(refused(s, "persistent-rage")).toBe("No use of Rage is spent.");
    const out = used(s, "persistent-rage", {}, nowFor(s, { left: leftWith(s, { rage: 3 }) }));
    expect(out.spent).toEqual([
      { id: "persistent-rage", by: 1 },
      { id: "rage", by: -3 },
    ]);
    expect(refused(s, "persistent-rage", {}, nowFor(s, { left: leftWith(s, { rage: 3, "persistent-rage": 1 }) }))).toContain("No use of Persistent Rage left");
  });

  it("a Berserker's Intimidating Presence asks a Wisdom saving throw, and a Rage buys it back", () => {
    const text = words("classes/barbarian/barbarian-subclass-path-of-the-berserker/level-14-intimidating-presence");
    expect(text).toContain("must make a Wisdom saving throw (DC 8 plus your Strength modifier and Proficiency Bonus)");
    expect(text).toContain("unless you expend a use of your Rage (no action required) to restore your use of it");
    const s = who("barbarian", 14, { sub: true, scores: scores({ str: 18 }) });
    const out = used(s, "intimidating-presence", { targets: [2, 3, 1] });
    // 8 + 4 + 5; they are not their own target.
    expect(out.saves.map((x) => [x.target, x.ability, x.dc])).toEqual([
      [2, "wis", 17],
      [3, "wis", 17],
    ]);
    expect(refused(s, "intimidating-presence", { targets: [1] })).toContain("someone else in the scene");
    expect(refused(s, "intimidating-presence-again")).toBe("Intimidating Presence is not spent.");
    expect(used(s, "intimidating-presence-again", {}, nowFor(s, { left: leftWith(s, { "intimidating-presence": 1 }) })).spent).toEqual([
      { id: "rage", by: 1 },
      { id: "intimidating-presence", by: -1 },
    ]);
  });

  it("a Bard's later features give inspiration back, and spend it only on a success", () => {
    expect(words("classes/bard/bard-class-features/level-18-superior-inspiration")).toContain("you regain expended uses of Bardic Inspiration until you have two if you have fewer than that");
    const s = who("bard", 18, { sub: true, scores: scores({ cha: 18 }) });
    expect(refused(s, "superior-inspiration")).toBe("They have two uses or more.");
    expect(used(s, "superior-inspiration", {}, nowFor(s, { left: leftWith(s, { "bardic-inspiration": 4 }) })).spent).toEqual([{ id: "bardic-inspiration", by: -2 }]);
    expect(words("classes/bard/bard-subclass-college-of-lore/level-14-peerless-skill")).toContain("On a failure, the Bardic Inspiration isn't expended.");
    // Peerless Skill is offered by the app the moment an ability check or an attack roll of theirs fails:
    // a d12 at level 18, and the use goes only when the roll then succeeds.
    expect(refused(s, "peerless-skill", {})).toBe("That is not something their class and level give them.");
    const ways = mendersOf({ key: "bard", level: 18, sub: true }, leftWith(s, {}), undefined);
    expect(ways).toEqual([{ id: "peerless-skill", name: "Peerless Skill", kinds: ["check", "attack"], die: 12, spent: { id: "bardic-inspiration", by: 1 }, ifMade: true }]);
    expect(mendLabel(ways[0]!)).toBe("Peerless Skill: add 1d12");
    // Not a level sooner, not without the College of Lore, and not with no use left.
    expect(mendersOf({ key: "bard", level: 13, sub: true }, leftWith(s, {}), undefined)).toEqual([]);
    expect(mendersOf({ key: "bard", level: 18, sub: false }, leftWith(s, {}), undefined)).toEqual([]);
    expect(mendersOf({ key: "bard", level: 18, sub: true }, leftWith(s, { "bardic-inspiration": 4 }), undefined)).toEqual([]);
  });

  it("a Cleric's Divine Intervention gives a spell slot to cast with, and at level 20 a Wish", () => {
    expect(words("classes/cleric/cleric-class-features/level-10-divine-intervention")).toContain("choose any Cleric spell of level 5 or lower that doesn't require a Reaction to cast. As part of the same action, you cast that spell without expending a spell slot or needing Material components.");
    expect(words("classes/cleric/cleric-class-features/level-20-greater-divine-intervention")).toContain("you can't use Divine Intervention again until you finish 2d4 Long Rests");
    const s = who("cleric", 10);
    const out = used(s, "divine-intervention", { text: "Flame Strike", choice: "slot-5" });
    expect(out.spent).toEqual([{ id: "divine-intervention", by: 1 }]);
    expect(out.slots).toEqual([{ level: 5, by: -1 }]);
    expect(out.what).toBe("Flame Strike");
    expect(used(s, "divine-intervention", { text: "Hallow", choice: "told" }).slots).toBeUndefined();
    expect(refused(s, "divine-intervention", { choice: "slot-5" })).toBe("Say which spell their god casts for them.");
    expect(refused(s, "divine-intervention", { text: "Wish", choice: "wish" })).toBe("Say how it is cast.");
    expect(refused(s, "divine-intervention", { text: "Heal", choice: "slot-6" })).toBe("Say how it is cast.");
    const wish = used(who("cleric", 20), "divine-intervention", { choice: "wish" }, nowFor(who("cleric", 20)), falls(3, 2));
    expect(wish.dice).toEqual([3, 2]);
    expect(wish.notes[0]).toContain("does not come back until 5 Long Rests have gone by");
  });

  it("Potent Spellcasting's vitality goes to a Cleric who chose it, from level 14", () => {
    expect(words("classes/cleric/cleric-class-features/level-14-improved-blessed-strikes")).toContain("granting a number of Temporary Hit Points equal to twice your Wisdom modifier");
    const chose = (option: string, level = 14): ClassState => who("cleric", level, { scores: scores({ wis: 18 }), picks: { "blessed-strikes": [option] } });
    expect(used(chose("potent-spellcasting"), "potent-vitality", { target: 2 }).effects).toEqual([{ type: "temp", target: 2, amount: 8 }]);
    expect(refused(chose("divine-strike"), "potent-vitality", { target: 2 })).toBe(NOT_THEIRS);
    expect(refused(chose("potent-spellcasting", 13), "potent-vitality", { target: 2 })).toBe(NOT_THEIRS);
  });

  it("a Land Druid's Natural Recovery brings slots back as Arcane Recovery does, and a Circle spell is cast for nothing", () => {
    const text = words("classes/druid/druid-subclass-circle-of-the-land/level-6-natural-recovery");
    expect(text).toContain("The spell slots can have a combined level that is equal to or less than half your Druid level (round up), and none of them can be level 6+.");
    expect(text).toContain("You can cast one of the level 1+ spells that you have prepared from your Circle Spells feature without expending a spell slot, and you must finish a Long Rest before you do so again.");
    const s = who("druid", 6, { sub: true });
    const slots = [
      { level: 1, left: 1, of: 4, pact: false },
      { level: 2, left: 0, of: 3, pact: false },
      { level: 3, left: 0, of: 3, pact: false },
    ];
    const out = used(s, "natural-recovery", { slots: [2, 1] }, nowFor(s, { slots }));
    expect(out.spent).toEqual([{ id: "natural-recovery", by: 1 }]);
    expect(out.slots).toEqual([
      { level: 1, by: -1 },
      { level: 2, by: -1 },
    ]);
    expect(refused(s, "natural-recovery", { slots: [3, 1] }, nowFor(s, { slots }))).toBe("The levels of the slots add up to 4, and half their Druid level, rounded up, is 3.");
    expect(refused(s, "natural-recovery", { slots: [1] })).toBe("No spell slot of level 5 or lower is spent.");
    // A Druid of level 6 has Circle spells of level 3 at most: one more slot of that level to cast it with.
    const spell = used(s, "natural-recovery-spell", { choice: "3" });
    expect(spell.spent).toEqual([{ id: "natural-recovery-spell", by: 1 }]);
    expect(spell.slots).toEqual([{ level: 3, by: -1 }]);
    expect(refused(s, "natural-recovery-spell", { choice: "4" })).toBe("Say which level the Circle spell has.");
    expect(used(who("druid", 9, { sub: true }), "natural-recovery-spell", { choice: "5" }).slots).toEqual([{ level: 5, by: -1 }]);
  });

  it("an Archdruid's Wild Shape comes back, and turns into a spell slot of two levels a use", () => {
    const text = words("classes/druid/druid-class-features/level-20-archdruid");
    expect(text).toContain("Whenever you roll Initiative and have no uses of Wild Shape left, you regain one expended use of it.");
    expect(text).toContain("convert them into a single spell slot, with each use contributing 2 spell levels");
    const s = who("druid", 20);
    expect(refused(s, "evergreen-wild-shape")).toBe("They still have a use of Wild Shape.");
    expect(used(s, "evergreen-wild-shape", {}, nowFor(s, { left: leftWith(s, { "wild-shape": 4 }) })).spent).toEqual([{ id: "wild-shape", by: -1 }]);
    const out = used(s, "nature-magician", { amount: 3 });
    expect(out.spent).toEqual([
      { id: "wild-shape", by: 3 },
      { id: "nature-magician", by: 1 },
    ]);
    expect(out.slots).toEqual([{ level: 6, by: -1 }]);
    expect(refused(s, "nature-magician", { amount: 5 })).toBe("Give up from 1 to 4 uses of Wild Shape.");
    expect(refused(s, "nature-magician", { amount: 1 }, nowFor(s, { left: leftWith(s, { "nature-magician": 1 }) }))).toContain("Done once already");
    // Nature's Sanctuary costs a use of Wild Shape.
    expect(words("classes/druid/druid-subclass-circle-of-the-land/level-14-natures-sanctuary")).toContain("you can expend a use of your Wild Shape");
    expect(used(who("druid", 14, { sub: true }), "natures-sanctuary").spent).toEqual([{ id: "wild-shape", by: 1 }]);
  });

  it("a Fighter's Indomitable makes the saving throw again with their level added", () => {
    expect(words("classes/fighter/fighter-class-features/level-9-indomitable")).toContain("If you fail a saving throw, you can reroll it with a bonus equal to your Fighter level. You must use the new roll");
    const s = who("fighter", 13);
    // The app offers it the moment a saving throw of theirs fails; nothing is typed in about the throw.
    expect(refused(s, "indomitable", { choice: "wis", amount: 15 })).toBe("That is not something their class and level give them.");
    const left = leftWith(s, {});
    // Their level is added too (Tactical Mind stays theirs, for a check).
    const again = mendersOf({ key: "fighter", level: 13, sub: false }, left, undefined).find((m) => m.id === "indomitable")!;
    expect(again).toEqual({ id: "indomitable", name: "Indomitable", kinds: ["save"], anew: true, plus: 13, spent: { id: "indomitable", by: 1 } });
    expect(mendLabel(again)).toBe("Indomitable: roll it again with 13 more");
    expect(mendersOf({ key: "fighter", level: 8, sub: false }, left, undefined).map((m) => m.id)).toEqual(["tactical-mind"]);
    expect(mendersOf({ key: "fighter", level: 13, sub: false }, { ...left, indomitable: 0 }, undefined).map((m) => m.id)).toEqual(["tactical-mind"]);
    // A Champion's Heroic Rally: "if you are Bloodied and have at least 1 Hit Point".
    expect(words("classes/fighter/fighter-subclass-champion/level-18-survivor")).toContain("you regain Hit Points equal to 5 plus your Constitution modifier if you are Bloodied and have at least 1 Hit Point");
    const champion = who("fighter", 18, { sub: true, scores: scores({ con: 16 }) });
    expect(used(champion, "heroic-rally").effects).toEqual([{ type: "heal", target: 1, amount: 8 }]);
    const hale = people.map((p) => (p.personId === 1 ? { ...p, hp: 31 } : p));
    expect(refused(champion, "heroic-rally", {}, nowFor(champion, { people: hale }))).toContain("not Bloodied");
    const out0 = people.map((p) => (p.personId === 1 ? { ...p, hp: 0, down: true } : p));
    expect(refused(champion, "heroic-rally", {}, nowFor(champion, { people: out0 }))).toBe("They have no Hit Points left.");
  });

  it("a Monk's Focus Points pay for more at the later levels", () => {
    const heightened = words("classes/monk/monk-class-features/level-10-heightened-focus");
    expect(heightened).toContain("make three Unarmed Strikes with it instead of two");
    expect(heightened).toContain("you gain a number of Temporary Hit Points equal to two rolls of your Martial Arts die");
    expect(used(who("monk", 9), "flurry-of-blows").line).toContain("two Unarmed Strikes");
    expect(used(who("monk", 10), "flurry-of-blows").line).toContain("three Unarmed Strikes");
    expect(used(who("monk", 9), "patient-defense").effects).toEqual([]);
    // A d8 at level 10: two rolls of it.
    const patient = used(who("monk", 10), "patient-defense", {}, nowFor(who("monk", 10)), falls(5, 7));
    expect(patient.effects).toEqual([{ type: "temp", target: 1, amount: 12 }]);
    expect(patient.sides).toBe(8);
    expect(actionsOf(who("monk", 10), nowFor(who("monk", 10))).find((a) => a.id === "step-of-the-wind")?.says).toContain("carried along");

    // Deflect Energy: any damage type from level 13.
    expect(words("classes/monk/monk-class-features/level-13-deflect-energy")).toContain("against attacks that deal any damage type");
    const kindsAt = (level: number): string[] => {
      const ask = actionsOf(who("monk", level), nowFor(who("monk", level))).find((a) => a.id === "deflect-redirect")?.asks.find((x) => x.kind === "choice");
      return ask?.kind === "choice" ? ask.options.map((o) => o.id) : [];
    };
    expect(kindsAt(12)).toEqual(["Bludgeoning", "Piercing", "Slashing"]);
    expect(kindsAt(13)).toEqual([...DAMAGE_TYPES]);
    expect(used(who("monk", 13), "deflect-redirect", { target: 3, choice: "Fire" }).saves[0]?.damage?.kind).toBe("Fire");
    expect(used(who("monk", 12), "deflect-redirect", { target: 3, choice: "Fire" }).saves[0]?.damage?.kind).toBe("Bludgeoning");

    // Disciplined Survivor, Perfect Focus, Superior Defense.
    expect(words("classes/monk/monk-class-features/level-14-disciplined-survivor")).toContain("whenever you make a saving throw and fail, you can expend 1 Focus Point to reroll it, and you must use the new roll");
    // Offered by the app the moment a saving throw of theirs fails, for 1 Focus Point.
    const survivor = who("monk", 14);
    expect(refused(survivor, "disciplined-survivor", { choice: "con", amount: 16 })).toBe("That is not something their class and level give them.");
    const again = mendersOf({ key: "monk", level: 14, sub: false }, leftWith(survivor, {}), undefined);
    expect(again).toEqual([{ id: "disciplined-survivor", name: "Disciplined Survivor", kinds: ["save"], anew: true, spent: { id: "focus", by: 1 } }]);
    expect(mendLabel(again[0]!)).toBe("Disciplined Survivor: roll it again");
    expect(mendersOf({ key: "monk", level: 13, sub: false }, leftWith(survivor, {}), undefined)).toEqual([]);
    expect(mendersOf({ key: "monk", level: 14, sub: false }, leftWith(survivor, { focus: 14 }), undefined)).toEqual([]);
    expect(words("classes/monk/monk-class-features/level-15-perfect-focus")).toContain("you regain expended Focus Points until you have 4 if you have 3 or fewer");
    const s = who("monk", 18);
    expect(refused(s, "perfect-focus")).toBe("They have 4 Focus Points or more.");
    expect(used(s, "perfect-focus", {}, nowFor(s, { left: leftWith(s, { focus: 17 }) })).spent).toEqual([{ id: "focus", by: -3 }]);
    expect(words("classes/monk/monk-class-features/level-18-superior-defense")).toContain("you can expend 3 Focus Points to bolster yourself against harm for 1 minute");
    const guard = used(s, "superior-defense");
    expect(guard.spent).toEqual([{ id: "focus", by: 3 }]);
    expect(guard.on).toBe("superior-defense");
    expect(refused(s, "superior-defense", {}, nowFor(s, { on: ["superior-defense"] }))).toBe("It is on already.");
    expect(used(s, "superior-defense-end", {}, nowFor(s, { on: ["superior-defense"] })).off).toBe("superior-defense");
  });

  it("an Open Hand Monk heals themself, and sets vibrations that end in 10d12 Force damage", () => {
    expect(words("classes/monk/monk-subclass-warrior-of-the-open-hand/level-6-wholeness-of-body")).toContain("You regain a number of Hit Points equal to the number rolled plus your Wisdom modifier (minimum of 1 Hit Point regained).");
    const s = who("monk", 17, { sub: true, scores: scores({ wis: 16 }) });
    const whole = used(s, "wholeness-of-body", {}, nowFor(s), falls(9));
    expect(whole.sides).toBe(12);
    expect(whole.effects).toEqual([{ type: "heal", target: 1, amount: 12 }]);
    expect(used(who("monk", 6, { sub: true, scores: scores({ wis: 6 }) }), "wholeness-of-body", {}, undefined, falls(1)).effects).toEqual([{ type: "heal", target: 1, amount: 1 }]);
    const text = words("classes/monk/monk-subclass-warrior-of-the-open-hand/level-17-quivering-palm");
    expect(text).toContain("you can expend 4 Focus Points to start these imperceptible vibrations, which last for a number of days equal to your Monk level");
    expect(text).toContain("the target must make a Constitution saving throw, taking 10d12 Force damage on a failed save or half as much damage on a successful one");
    const set = used(s, "quivering-palm", { target: 3 });
    expect(set.spent).toEqual([{ id: "focus", by: 4 }]);
    expect(set.on).toBe("quivering-palm");
    expect(refused(s, "quivering-palm-end", { choice: "harm", target: 3 })).toBe("No one carries their vibrations.");
    const ended = used(s, "quivering-palm-end", { choice: "harm", target: 3 }, nowFor(s, { on: ["quivering-palm"] }), falls(6));
    expect(ended.off).toBe("quivering-palm");
    expect(ended.dice).toHaveLength(10);
    // DC 8 + Wisdom 3 + Proficiency Bonus 6.
    expect(ended.saves).toEqual([{ target: 3, ability: "con", dc: 17, fail: "takes the full force of it", pass: "withstands half of it", damage: { amount: 60, kind: "Force", onPass: "half" } }]);
    const harmless = used(s, "quivering-palm-end", { choice: "harmless" }, nowFor(s, { on: ["quivering-palm"] }));
    expect(harmless.off).toBe("quivering-palm");
    expect(harmless.saves).toEqual([]);
  });

  it("a Paladin abjures foes, lifts conditions with Lay On Hands, and at level 20 burns with Holy Nimbus", () => {
    expect(words("classes/paladin/paladin-class-features/level-9-abjure-foes")).toContain("you can target a number of creatures equal to your Charisma modifier (minimum of one creature)");
    const s = who("paladin", 20, { sub: true, scores: scores({ cha: 14 }) });
    const abjured = used(s, "abjure-foes", { targets: [2, 3] });
    expect(abjured.spent).toEqual([{ id: "channel-divinity", by: 1 }]);
    // DC 8 + Charisma 2 + Proficiency Bonus 6.
    expect(abjured.saves.map((x) => [x.target, x.ability, x.dc])).toEqual([
      [2, "wis", 16],
      [3, "wis", 16],
    ]);
    expect(refused(who("paladin", 9), "abjure-foes", { targets: [2, 3] })).toBe("Abjure Foes reaches 1 creature at most: their Charisma modifier.");

    expect(words("classes/paladin/paladin-class-features/level-14-restoring-touch")).toContain("You must expend 5 Hit Points from the healing pool of Lay On Hands for each of these conditions you remove; those points don't also restore Hit Points to the creature.");
    const touch = used(s, "restoring-touch", { target: 2, amount: 2 });
    expect(touch.spent).toEqual([{ id: "lay-on-hands", by: 10 }]);
    expect(touch.effects).toEqual([]);
    expect(refused(s, "restoring-touch", { target: 2, amount: 2 }, nowFor(s, { left: leftWith(s, { "lay-on-hands": 93 }) }))).toBe("Each condition takes 5 from the pool, which holds 7. End from 1 to 1.");

    const text = words("classes/paladin/paladin-subclass-oath-of-devotion/level-20-holy-nimbus");
    expect(text).toContain("that creature takes Radiant damage equal to your Charisma modifier plus your Proficiency Bonus");
    expect(text).toContain("You can also restore your use of it by expending a level 5 spell slot (no action required).");
    const lit = used(s, "holy-nimbus");
    expect(lit.on).toBe("holy-nimbus");
    expect(lit.spent).toEqual([{ id: "holy-nimbus", by: 1 }]);
    expect(refused(s, "holy-nimbus-burn", { target: 3 })).toBe("Holy Nimbus is not on.");
    expect(used(s, "holy-nimbus-burn", { target: 3 }, nowFor(s, { on: ["holy-nimbus"] })).effects).toEqual([{ type: "harm", target: 3, amount: 8, kind: "Radiant" }]);
    expect(used(s, "holy-nimbus-end", {}, nowFor(s, { on: ["holy-nimbus"] })).off).toBe("holy-nimbus");
    const spentIt = leftWith(s, { "holy-nimbus": 1 });
    expect(refused(s, "holy-nimbus-again", {}, nowFor(s, { left: spentIt }))).toBe("They have no level 5 spell slot left.");
    const again = used(s, "holy-nimbus-again", {}, nowFor(s, { left: spentIt, slots: [{ level: 5, left: 1, of: 2, pact: false }] }));
    expect(again.spent).toEqual([{ id: "holy-nimbus", by: -1 }]);
    expect(again.slots).toEqual([{ level: 5, by: 1 }]);
  });

  it("a Ranger's later features: Temporary Hit Points, a veil, and the mark's damage on a second creature", () => {
    expect(words("classes/ranger/ranger-class-features/level-10-tireless")).toContain("a number of Temporary Hit Points equal to 1d8 plus your Wisdom modifier (minimum of 1)");
    const s = who("ranger", 20, { sub: true, scores: scores({ wis: 16 }) });
    expect(used(s, "tireless", {}, nowFor(s), falls(6)).effects).toEqual([{ type: "temp", target: 1, amount: 9 }]);
    expect(used(s, "natures-veil").spent).toEqual([{ id: "natures-veil", by: 1 }]);
    expect(words("classes/ranger/ranger-class-features/level-20-foe-slayer")).toContain("The damage die of your Hunter's Mark is a d10 rather than a d6.");
    expect([markDie(19), markDie(20)]).toEqual([6, 10]);
    const leapt = used(s, "superior-hunters-prey", { target: 3 }, nowFor(s), falls(7));
    expect(leapt.sides).toBe(10);
    expect(leapt.effects).toEqual([{ type: "harm", target: 3, amount: 7, kind: "Force" }]);
    expect(used(who("ranger", 11, { sub: true }), "superior-hunters-prey", { target: 3 }).sides).toBe(6);
    expect(refused(s, "superior-hunters-prey", { target: 1 })).toContain("someone else in the scene");
    // Superior Hunter's Defense: Resistance to the damage, so half of it, rounded down, stands.
    expect(words("classes/ranger/ranger-subclass-hunter/level-15-superior-hunters-defense")).toContain("you can take a Reaction to give yourself Resistance to that damage");
    expect(used(s, "superior-hunters-defense", { amount: 13 }).effects).toEqual([{ type: "back", target: 1, amount: 7 }]);
  });

  it("a Rogue's Cunning Strike asks the saving throw its effect names, and Stroke of Luck is once a rest", () => {
    expect(words("classes/rogue/rogue-class-features/level-5-cunning-strike")).toContain("the DC equals 8 plus your Dexterity modifier and Proficiency Bonus");
    const s = who("rogue", 14, { scores: scores({ dex: 18 }) });
    const effects = (level: number): string[] => {
      const ask = actionsOf(who("rogue", level), nowFor(who("rogue", level))).find((a) => a.id === "cunning-strike-save")?.asks.find((x) => x.kind === "choice");
      return ask?.kind === "choice" ? ask.options.map((o) => o.id) : [];
    };
    expect(effects(5)).toEqual(["poison", "trip"]);
    expect(effects(13)).toEqual(["poison", "trip"]);
    expect(effects(14)).toEqual(["poison", "trip", "daze", "knock-out", "obscure"]);
    const devious = words("classes/rogue/rogue-class-features/level-14-devious-strikes");
    expect(devious).toContain("Daze (Cost: 2d6). The target must succeed on a Constitution saving throw");
    expect(devious).toContain("Knock Out (Cost: 6d6). The target must succeed on a Constitution saving throw");
    expect(devious).toContain("Obscure (Cost: 3d6). The target must succeed on a Dexterity saving throw");
    // DC 8 + Dexterity 4 + Proficiency Bonus 5.
    // Each says which condition a failure gives, so that a Dwarf's resilience counts against the poison.
    expect(used(s, "cunning-strike-save", { target: 3, choice: "poison" }).saves).toEqual([{ target: 3, ability: "con", dc: 17, fail: "is Poisoned for a minute", pass: "shrugs the toxin off", against: ["poisoned"], leaves: { fail: [{ what: "poisoned", until: "minute", again: true }] } }]);
    expect(used(s, "cunning-strike-save", { target: 3, choice: "obscure" }).saves[0]).toMatchObject({ ability: "dex", against: ["blinded"] });
    expect(refused(who("rogue", 13), "cunning-strike-save", { target: 3, choice: "daze" })).toBe("Say which effect: one their level gives.");
    const luck = words("classes/rogue/rogue-class-features/level-20-stroke-of-luck");
    expect(luck).toContain("If you fail a D20 Test, you can turn the roll into a 20.");
    expect(luck).toContain("Once you use this feature, you can't use it again until you finish a Short or Long Rest.");
    expect(used(who("rogue", 20), "stroke-of-luck").spent).toEqual([{ id: "stroke-of-luck", by: 1 }]);
  });

  it("a Sorcerer switches Innate Sorcery on with points, uses Metamagic for nothing at level 20, and grows wings", () => {
    expect(words("classes/sorcerer/sorcerer-class-features/level-7-sorcery-incarnate")).toContain("If you have no uses of Innate Sorcery left, you can use it if you spend 2 Sorcery Points");
    const s = who("sorcerer", 20, { sub: true });
    expect(refused(s, "innate-sorcery-points")).toBe("They still have a use of Innate Sorcery.");
    const on = used(s, "innate-sorcery-points", {}, nowFor(s, { left: leftWith(s, { "innate-sorcery": 2 }) }));
    expect(on.on).toBe("innate-sorcery");
    expect(on.spent).toEqual([{ id: "sorcery-points", by: 2 }]);
    expect(words("classes/sorcerer/sorcerer-class-features/level-20-arcane-apotheosis")).toContain("you can use one Metamagic option on each of your turns without spending Sorcery Points on it");
    expect(refused(s, "metamagic-free", { choice: "quickened-spell" })).toBe("Innate Sorcery is not on.");
    const free = used(s, "metamagic-free", { choice: "quickened-spell" }, nowFor(s, { on: ["innate-sorcery"] }));
    expect(free.spent).toEqual([]);
    expect(free.what).toBe("Quickened Spell");
    const text = words("classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-14-dragon-wings");
    expect(text).toContain("unless you spend 3 Sorcery Points (no action required) to restore your use of it");
    expect(used(s, "dragon-wings").on).toBe("dragon-wings");
    expect(used(s, "dragon-wings-end", {}, nowFor(s, { on: ["dragon-wings"] })).off).toBe("dragon-wings");
    expect(refused(s, "dragon-wings-again")).toBe("Dragon Wings is not spent.");
    expect(used(s, "dragon-wings-again", {}, nowFor(s, { left: leftWith(s, { "dragon-wings": 1 }) })).spent).toEqual([
      { id: "sorcery-points", by: 3 },
      { id: "dragon-wings", by: -1 },
    ]);
  });

  it("a Fiend Warlock's luck, Resistance and Hurl Through Hell, and all Pact slots back at level 20", () => {
    expect(words("classes/warlock/warlock-subclass-fiend-patron/level-6-dark-ones-own-luck")).toContain("you can use this feature to add 1d10 to your roll");
    const s = who("warlock", 20, { sub: true, scores: scores({ cha: 20 }) });
    const luck = used(s, "dark-ones-own-luck", {}, nowFor(s), falls(8));
    expect([luck.sides, luck.total]).toEqual([10, 8]);
    expect(words("classes/warlock/warlock-subclass-fiend-patron/level-10-fiendish-resilience")).toContain("Choose one damage type, other than Force, whenever you finish a Short or Long Rest.");
    expect(used(s, "fiendish-resilience", { choice: "Fire" }).on).toBe(`${RESIST}Fire`);
    const changed = used(s, "fiendish-resilience", { choice: "Cold" }, nowFor(s, { on: [`${RESIST}Fire`] }));
    expect([changed.off, changed.on]).toEqual([`${RESIST}Fire`, `${RESIST}Cold`]);
    expect(refused(s, "fiendish-resilience", { choice: "Force" })).toBe("Say which damage type: any but Force.");
    const text = words("classes/warlock/warlock-subclass-fiend-patron/level-14-hurl-through-hell");
    expect(text).toContain("The target must succeed on a Charisma saving throw against your spell save DC");
    expect(text).toContain("The target takes 8d10 Psychic damage if it isn't a Fiend");
    const hurled = used(s, "hurl-through-hell", { target: 3, choice: "other" }, nowFor(s), falls(5));
    expect(hurled.dice).toHaveLength(8);
    // DC 8 + Charisma 5 + Proficiency Bonus 6.
    expect(hurled.saves[0]).toMatchObject({ target: 3, ability: "cha", dc: 19, damage: { amount: 40, kind: "Psychic", onPass: "none" } });
    const fiend = used(s, "hurl-through-hell", { target: 3, choice: "fiend" });
    expect(fiend.dice).toBeUndefined();
    expect(fiend.saves[0]?.damage).toBeUndefined();
    const pact = [{ level: 5, left: 1, of: 4, pact: true }];
    expect(used(s, "hurl-through-hell-again", {}, nowFor(s, { left: leftWith(s, { "hurl-through-hell": 1 }), slots: pact })).slots).toEqual([{ level: 5, by: 1, pact: true }]);
    // Eldritch Master.
    expect(words("classes/warlock/warlock-class-features/level-20-eldritch-master")).toContain("When you use your Magical Cunning feature, you regain all your expended Pact Magic spell slots.");
    expect(used(s, "magical-cunning", {}, nowFor(s, { slots: pact })).slots).toEqual([{ level: 5, by: -3, pact: true }]);
    expect(used(who("warlock", 19), "magical-cunning", {}, nowFor(who("warlock", 19), { slots: pact })).slots).toEqual([{ level: 5, by: -2, pact: true }]);
  });

  it("a Wizard's Signature Spells each give a level 3 slot to cast with, once a rest", () => {
    expect(words("classes/wizard/wizard-class-features/level-20-signature-spells")).toContain("you can cast each of them once at level 3 without expending a spell slot. When you do so, you can't cast them in this way again until you finish a Short or Long Rest.");
    const s = who("wizard", 20);
    for (const id of ["signature-spell-1", "signature-spell-2"]) {
      const out = used(s, id);
      expect(out.spent).toEqual([{ id, by: 1 }]);
      expect(out.slots).toEqual([{ level: 3, by: -1 }]);
    }
    expect(refused(s, "signature-spell-1", {}, nowFor(s, { left: leftWith(s, { "signature-spell-1": 1 }) }))).toContain("No use of First Signature Spell left");
    // The second is still theirs.
    expect(used(s, "signature-spell-2", {}, nowFor(s, { left: leftWith(s, { "signature-spell-1": 1 }) })).slots).toEqual([{ level: 3, by: -1 }]);
  });

  it("a Life Cleric's Divine Spark heals with every die at its highest from level 17", () => {
    expect(words("classes/cleric/cleric-subclass-life-domain/level-17-supreme-healing")).toContain("instead use the highest number possible for each die");
    const life = who("cleric", 17, { sub: true, scores: scores({ wis: 16 }) });
    const out = used(life, "divine-spark-heal", { target: 2 }, nowFor(life), falls(1));
    // 3d8 at level 17 (the table's 13), each an 8, plus Wisdom 3.
    expect(out.dice?.every((d) => d === 8)).toBe(true);
    expect(out.effects).toEqual([{ type: "heal", target: 2, amount: 8 * out.dice!.length + 3 }]);
    const other = who("cleric", 17, { scores: scores({ wis: 16 }) });
    expect(used(other, "divine-spark-heal", { target: 2 }, nowFor(other), falls(1)).dice?.every((d) => d === 1)).toBe(true);
  });
});

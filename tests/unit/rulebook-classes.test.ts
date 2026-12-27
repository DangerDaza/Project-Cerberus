// What a class gives, feature by feature: the notes, the numbers and the
// uses in src/shared/rulebook-classes.ts, each held against the rule book's
// own list of features, its class tables and its sentences.

import { describe, expect, it } from "vitest";
import type { ClassEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import {
  ACTION_IDS,
  CLASS_COLUMNS,
  CLASS_KEYS,
  CLASS_NOTES,
  METAMAGIC,
  NOTES_TO,
  SLOT_PRICES,
  STATES,
  actionsOf,
  backWords,
  classKeyOf,
  featuresAt,
  leftOf,
  masteryCount,
  resourcesOf,
  speedBonus,
  subclassOf,
  useAction,
  usesOf,
  type ClassState,
  type UseEvent,
  type UseNow,
  type UseOutcome,
} from "../../src/shared/rulebook-classes.ts";
import { mendLabel, mendersOf } from "../../src/shared/rulebook-mend.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plain = (text: string): string => text.replace(/\u2019/g, "'").replace(/\u2013/g, "-");
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => plain(JSON.stringify(blocksOf(id)));
const classes = book.ofKind("class") as ClassEntry[];
const cls = (key: string): ClassEntry => classes.find((c) => c.id === `class:${key}`) ?? fail(`no class ${key}`);

/** A column of a class's table, level 1 to 20, as the book prints it. */
function column(key: string, title: string): string[] {
  for (const f of cls(key).features) {
    for (const b of book.section(f.section)?.section.blocks ?? []) {
      if (b.type !== "table" || !/ Features$/.test(b.title ?? "")) continue;
      const i = b.columns.indexOf(title);
      if (i >= 0) return b.rows.map((r) => r[i] ?? "");
    }
  }
  // The Monk's table stands under the class's own heading.
  for (const b of book.section(`classes/${key}/${key}-class-features`)?.section.blocks ?? []) {
    if (b.type !== "table") continue;
    const i = b.columns.indexOf(title);
    if (i >= 0) return b.rows.map((r) => r[i] ?? "");
  }
  return fail(`The ${key}'s table has no column ${title}.`);
}
/** The number in each cell: "+10 ft." is 10, "D8" and "1d8" are 8, and a dash is 0. */
const numbers = (cells: string[]): number[] => cells.map((c) => (/\d/.test(c) ? Number(/\d+$/.exec(c.replace(/ ft\.$/, ""))?.[0]) : 0));
/** How many dice each cell rolls: "3d6" is 3. */
const counts = (cells: string[]): number[] => cells.map((c) => Number(/^(\d+)d/.exec(c)?.[1] ?? 0));

const scores = (over: Partial<ClassState["scores"]> = {}): ClassState["scores"] => ({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...over });
const who = (key: string, level: number, more: Partial<ClassState> = {}): ClassState => ({ cls: key, level, sub: false, scores: scores(), proficiency: level >= 5 ? 3 : 2, ...more });
const people = [
  { personId: 1, name: "Sam Calloway", hp: 20, max: 30, down: false, dead: false },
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

describe("the notes, against the rule book's list of features", () => {
  it("has the book's twelve classes and no other", () => {
    expect([...CLASS_KEYS].sort()).toEqual(classes.map((c) => c.id.replace(/^class:/, "")).sort());
    expect(classKeyOf("class:rogue")).toBe("rogue");
    expect(classKeyOf("Rogue")).toBe("rogue");
    expect(classKeyOf("class:artificer")).toBeNull();
  });

  it.each(CLASS_KEYS)("%s: every feature up to the level the notes reach has a note, and no note is made up", (key) => {
    const entry = cls(key);
    const notes = CLASS_NOTES[key];
    const inBook = entry.features.filter((f) => f.level <= NOTES_TO).map((f) => `${f.level} ${plain(f.name)}`);
    expect(notes.own.map((f) => `${f.level} ${f.name}`).sort()).toEqual([...inBook].sort());
    // The levels come in order, as the sheet lists them.
    expect(notes.own.map((f) => f.level)).toEqual([...notes.own.map((f) => f.level)].sort((a, b) => a - b));
    // One subclass is printed for each class, and its features are noted too.
    expect(entry.subclasses).toHaveLength(1);
    const sub = entry.subclasses[0]!;
    expect(notes.sub.id).toBe(sub.id);
    expect(notes.sub.name).toBe(sub.name);
    expect(subclassOf(key)).toEqual({ id: sub.id, name: sub.name });
    expect(notes.sub.features.map((f) => `${f.level} ${f.name}`).sort()).toEqual(sub.features.filter((f) => f.level <= NOTES_TO).map((f) => `${f.level} ${plain(f.name)}`).sort());
    for (const f of [...notes.own, ...notes.sub.features]) {
      expect(f.ways.length, f.name).toBeGreaterThan(0);
      expect(f.does.length, f.name).toBeGreaterThan(20);
      // The app's own words: never the book's "you".
      expect(f.does, f.name).not.toMatch(/\byou gain\b|\byou have\b/i);
    }
    // The note on the subclass names the one the book prints.
    expect(notes.own.find((f) => f.name === `${entry.name} Subclass`)?.does).toContain(sub.name);
  });

  it("lists what a class has at a level, the subclass's features only when it was taken", () => {
    expect(featuresAt("fighter", 1, false).map((f) => f.name)).toEqual(["Fighting Style", "Second Wind", "Weapon Mastery"]);
    expect(featuresAt("class:fighter", 3, false).map((f) => f.name)).not.toContain("Improved Critical");
    expect(featuresAt("class:fighter", 3, true).map((f) => f.name)).toContain("Improved Critical");
    expect(featuresAt("fighter", 2, true).map((f) => f.name)).not.toContain("Improved Critical");
    expect(featuresAt("no-such-class", 5, true)).toEqual([]);
  });

  it("names the always-prepared spells of each subclass as its table does", () => {
    const table = (id: string, upTo: number): string[] =>
      blocksOf(id)
        .filter((b) => b.type === "table")
        .flatMap((b) => (b.type === "table" ? b.rows.filter((r) => Number(r[0]) <= upTo).flatMap((r) => plain(r[1] ?? "").replace(/\*/g, "").split(/,\s*/)) : []))
        .map((x) => x.replace(/Cure Wounds?s?/, "Cure Wounds").trim());
    const note = (key: (typeof CLASS_KEYS)[number], name: string): string => CLASS_NOTES[key].sub.features.find((f) => f.name === name)?.does ?? fail(`no note ${name}`);
    for (const [key, name, section] of [
      ["cleric", "Life Domain Spells", "classes/cleric/cleric-subclass-life-domain/level-3-life-domain-spells"],
      ["paladin", "Oath of Devotion Spells", "classes/paladin/paladin-subclass-oath-of-devotion/level-3-oath-of-devotion-spells"],
      ["sorcerer", "Draconic Spells", "classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-3-draconic-spells"],
      ["warlock", "Fiend Spells", "classes/warlock/warlock-subclass-fiend-patron/level-3-fiend-spells"],
    ] as const) {
      for (const spell of table(section, NOTES_TO)) expect(note(key, name), `${name}: ${spell}`).toContain(spell);
    }
  });
});

describe("the numbers, against the columns of the class tables", () => {
  it("has each class's own column, level 1 to 20", () => {
    expect([...CLASS_COLUMNS.rages]).toEqual(numbers(column("barbarian", "Rages")));
    expect([...CLASS_COLUMNS.rageDamage]).toEqual(numbers(column("barbarian", "Rage Damage")));
    expect([...CLASS_COLUMNS.barbarianMastery]).toEqual(numbers(column("barbarian", "Weapon Mastery")));
    expect([...CLASS_COLUMNS.bardicDie]).toEqual(numbers(column("bard", "Bardic Die")));
    expect([...CLASS_COLUMNS.clericChannel]).toEqual(numbers(column("cleric", "Channel Divinity")));
    expect([...CLASS_COLUMNS.wildShape]).toEqual(numbers(column("druid", "Wild Shape")));
    expect([...CLASS_COLUMNS.secondWind]).toEqual(numbers(column("fighter", "Second Wind")));
    expect([...CLASS_COLUMNS.fighterMastery]).toEqual(numbers(column("fighter", "Weapon Mastery")));
    expect([...CLASS_COLUMNS.martialArts]).toEqual(numbers(column("monk", "Martial Arts")));
    expect([...CLASS_COLUMNS.focus]).toEqual(numbers(column("monk", "Focus Points")));
    expect([...CLASS_COLUMNS.unarmoredMovement]).toEqual(numbers(column("monk", "Unarmored Movement")));
    expect([...CLASS_COLUMNS.paladinChannel]).toEqual(numbers(column("paladin", "Channel Divinity")));
    expect([...CLASS_COLUMNS.favoredEnemy]).toEqual(numbers(column("ranger", "Favored Enemy")));
    expect([...CLASS_COLUMNS.sneakDice]).toEqual(counts(column("rogue", "Sneak Attack")));
    expect([...CLASS_COLUMNS.sorceryPoints]).toEqual(numbers(column("sorcerer", "Sorcery Points")));
    expect([...CLASS_COLUMNS.invocations]).toEqual(numbers(column("warlock", "Eldritch Invocations")));
  });

  it("has the Sorcerer's prices as the book prints them", () => {
    const table = blocksOf("classes/sorcerer/sorcerer-class-features/level-2-font-of-magic").find((b) => b.type === "table");
    expect(table?.type === "table" ? table.rows.map((r) => r.map(Number)) : []).toEqual(SLOT_PRICES.map((p) => [p.level, p.cost, p.from]));
    const options = (book.section("classes/sorcerer/metamagic-options")?.below ?? []).filter((s) => s.parent === "classes/sorcerer/metamagic-options");
    expect(METAMAGIC.map((m) => m.id).sort()).toEqual(options.map((s) => s.id.split("/").at(-1)).sort());
    for (const m of METAMAGIC) {
      const said = words(`classes/sorcerer/metamagic-options/${m.id}`);
      expect(said, m.name).toContain(`Cost: ${m.cost} Sorcery Point${m.cost === 1 ? "" : "s"}`);
      expect(book.section(`classes/sorcerer/metamagic-options/${m.id}`)?.section.title).toBe(m.name);
    }
  });

  it("gives the speed and the kinds of mastered weapons the features say", () => {
    expect(words("classes/barbarian/barbarian-class-features/level-5-fast-movement")).toContain("Your speed increases by 10 feet while you aren't wearing Heavy armor.");
    expect([4, 5, 20].map((l) => speedBonus("barbarian", l))).toEqual([0, 10, 10]);
    expect([1, 2, 6, 18].map((l) => speedBonus("monk", l))).toEqual([0, 10, 15, 30]);
    expect(speedBonus("fighter", 20)).toBe(0);
    for (const key of ["paladin", "ranger", "rogue"]) {
      expect(words(`classes/${key}/${key}-class-features/level-1-weapon-mastery`), key).toContain("two kinds of weapons");
      expect(masteryCount(key, 1)).toBe(2);
    }
    expect([1, 4, 10].map((l) => masteryCount("barbarian", l))).toEqual([2, 3, 4]);
    expect([1, 4, 10, 16].map((l) => masteryCount("fighter", l))).toEqual([3, 4, 5, 6]);
    expect(masteryCount("wizard", 20)).toBe(0);
  });
});

describe("what is counted, and which rest brings it back", () => {
  const ids = (s: ClassState): string[] => resourcesOf(s).map((r) => `${r.id} ${r.max} ${r.back}`);

  it("counts what each class's features say, by level", () => {
    // "You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest."
    for (const section of [
      "classes/barbarian/barbarian-class-features/level-1-rage",
      "classes/cleric/cleric-class-features/level-2-channel-divinity",
      "classes/druid/druid-class-features/level-2-wild-shape",
      "classes/paladin/paladin-class-features/level-3-channel-divinity",
    ]) {
      expect(words(section), section).toMatch(/regain one (of its )?expended uses? when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest/);
    }
    expect(words("classes/fighter/fighter-class-features/level-1-second-wind")).toContain("You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest.");
    expect(ids(who("barbarian", 1))).toEqual(["rage 2 one-short"]);
    expect(ids(who("barbarian", 3))).toEqual(["rage 3 one-short"]);
    expect(ids(who("fighter", 1))).toEqual(["second-wind 2 one-short"]);
    expect(words("classes/fighter/fighter-class-features/level-2-action-surge")).toContain("Once you use this feature, you can't do so again until you finish a Short or Long Rest. Starting at level 17, you can use it twice before a rest");
    expect(ids(who("fighter", 5))).toEqual(["second-wind 3 one-short", "action-surge 1 short"]);
    expect(ids(who("fighter", 17))).toEqual(["second-wind 4 one-short", "action-surge 2 short", "indomitable 3 long"]);
    expect(words("classes/monk/monk-class-features/level-2-monks-focus")).toContain("it is unavailable until you finish a Short or Long Rest, at the end of which you regain all your expended points");
    expect(ids(who("monk", 1))).toEqual([]);
    expect(ids(who("monk", 5))).toEqual(["focus 5 short", "uncanny-metabolism 1 long"]);
    expect(words("classes/paladin/paladin-class-features/level-1-lay-on-hands")).toContain("a total number of Hit Points equal to five times your Paladin level");
    expect(ids(who("paladin", 2))).toEqual(["lay-on-hands 10 long"]);
    expect(ids(who("paladin", 3))).toEqual(["lay-on-hands 15 long", "channel-divinity 2 one-short"]);
    expect(ids(who("cleric", 1))).toEqual([]);
    expect(ids(who("cleric", 2))).toEqual(["channel-divinity 2 one-short"]);
    expect(ids(who("druid", 5))).toEqual(["wild-shape 2 one-short", "wild-resurgence 1 long"]);
    expect(words("classes/sorcerer/sorcerer-class-features/level-1-innate-sorcery")).toContain("You can use this feature twice, and you regain all expended uses of it when you finish a Long Rest.");
    expect(ids(who("sorcerer", 1))).toEqual(["innate-sorcery 2 long"]);
    expect(ids(who("sorcerer", 5))).toEqual(["innate-sorcery 2 long", "sorcery-points 5 long", "sorcerous-restoration 1 long"]);
    expect(ids(who("warlock", 1))).toEqual([]);
    expect(ids(who("warlock", 2))).toEqual(["magical-cunning 1 long"]);
    expect(ids(who("wizard", 1))).toEqual(["arcane-recovery 1 long"]);
    expect(ids(who("rogue", 5))).toEqual([]);
    expect(ids(who("ranger", 5))).toEqual([]);
  });

  it("gives a Bard as many uses as their Charisma modifier, at least one, and a Short Rest brings them back from level 5", () => {
    expect(words("classes/bard/bard-class-features/level-1-bardic-inspiration")).toContain("a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses when you finish a Long Rest");
    expect(words("classes/bard/bard-class-features/level-5-font-of-inspiration")).toContain("You now regain all your expended uses of Bardic Inspiration when you finish a Short or Long Rest.");
    expect(ids(who("bard", 1, { scores: scores({ cha: 16 }) }))).toEqual(["bardic-inspiration 3 long"]);
    expect(ids(who("bard", 1, { scores: scores({ cha: 8 }) }))).toEqual(["bardic-inspiration 1 long"]);
    expect(ids(who("bard", 5, { scores: scores({ cha: 18 }) }))).toEqual(["bardic-inspiration 4 short"]);
  });

  it("reads what is spent back from the story, rest by rest", () => {
    const fighter = resourcesOf(who("fighter", 5));
    const spend = (id: string, by = 1): UseEvent => ({ type: "use", personId: 1, spent: [{ id, by }] });
    const events: UseEvent[] = [spend("second-wind"), spend("second-wind"), spend("action-surge")];
    expect(leftOf(fighter, usesOf(events, 1, fighter))).toEqual({ "second-wind": 1, "action-surge": 0 });
    // Someone else's uses are their own.
    expect(leftOf(fighter, usesOf(events, 2, fighter))).toEqual({ "second-wind": 3, "action-surge": 1 });
    expect(backWords(fighter, usesOf(events, 1, fighter), "short")).toEqual(["Second Wind: 1 use back", "Action Surge: all back"]);
    expect(backWords(fighter, usesOf(events, 1, fighter), "long")).toEqual(["Second Wind: all back", "Action Surge: all back"]);
    // A Short Rest: one Second Wind back, and Action Surge whole.
    events.push({ type: "rest", personId: 1, kind: "short" });
    expect(leftOf(fighter, usesOf(events, 1, fighter))).toEqual({ "second-wind": 2, "action-surge": 1 });
    // Someone else's rest brings nothing back.
    events.push(spend("second-wind"), { type: "rest", personId: 2, kind: "long" });
    expect(leftOf(fighter, usesOf(events, 1, fighter))).toEqual({ "second-wind": 1, "action-surge": 1 });
    events.push({ type: "rest", personId: 1, kind: "long" });
    expect(leftOf(fighter, usesOf(events, 1, fighter))).toEqual({ "second-wind": 3, "action-surge": 1 });
    // What only a Long Rest brings back stays spent through a Short Rest.
    const paladin = resourcesOf(who("paladin", 3));
    const hands: UseEvent[] = [spend("lay-on-hands", 7), { type: "rest", personId: 1, kind: "short" }];
    expect(leftOf(paladin, usesOf(hands, 1, paladin))["lay-on-hands"]).toBe(8);
    // Given back is never more than was spent.
    expect(usesOf([spend("focus", 2), spend("focus", -5)], 1, resourcesOf(who("monk", 5))).spent.focus).toBe(0);
  });

  it("ends what was switched on when the book would", () => {
    const on = (id: string): UseEvent => ({ type: "use", personId: 1, spent: [], on: id });
    const none = [] as never[];
    expect(usesOf([on("rage")], 1, none).on).toEqual(["rage"]);
    expect(usesOf([on("rage"), { type: "use", personId: 1, spent: [], off: "rage" }], 1, none).on).toEqual([]);
    expect(usesOf([on("rage"), { type: "fight-end" }], 1, none).on).toEqual([]);
    expect(usesOf([on("rage"), { type: "scene" }], 1, none).on).toEqual([]);
    expect(usesOf([on("rage"), { type: "rest", personId: 1, kind: "short" }], 1, none).on).toEqual([]);
    // Ten minutes outlast a fight; hours outlast a scene and a Short Rest.
    expect(usesOf([on("sacred-weapon"), { type: "fight-end" }], 1, none).on).toEqual(["sacred-weapon"]);
    expect(usesOf([on("sacred-weapon"), { type: "scene" }], 1, none).on).toEqual([]);
    expect(usesOf([on("wild-shape"), { type: "fight-end" }, { type: "scene" }, { type: "rest", personId: 1, kind: "short" }], 1, none).on).toEqual(["wild-shape"]);
    expect(usesOf([on("wild-shape"), { type: "rest", personId: 1, kind: "long" }], 1, none).on).toEqual([]);
    expect(Object.keys(STATES).sort()).toEqual(["draconic-flight", "dragon-wings", "holy-nimbus", "innate-sorcery", "large-form", "quivering-palm", "rage", "sacred-weapon", "superior-defense", "wild-shape"]);
    // A Goliath's Large Form and a Dragonborn's Draconic Flight last 10 minutes: a fight does not end them, a new scene or a rest does.
    for (const id of ["large-form", "draconic-flight"]) {
      expect(usesOf([on(id), { type: "fight-end" }], 1, []).on, id).toEqual([id]);
      expect(usesOf([on(id), { type: "scene" }], 1, []).on, id).toEqual([]);
      expect(usesOf([on(id), { type: "rest", personId: 1, kind: "short" }], 1, []).on, id).toEqual([]);
    }
  });
});

describe("using a feature", () => {
  it("offers what the class and level give, and nothing else", () => {
    const names = (s: ClassState): string[] => actionsOf(s, nowFor(s)).map((a) => a.id);
    expect(names(who("fighter", 1))).toEqual(["second-wind"]);
    // Tactical Mind is not among them: the app offers it the moment an ability check of theirs fails.
    expect(names(who("fighter", 2))).toEqual(["second-wind", "action-surge"]);
    expect(names(who("monk", 1))).toEqual([]);
    expect(names(who("monk", 5))).toEqual(["flurry-of-blows", "patient-defense", "step-of-the-wind", "monk-step", "uncanny-metabolism", "deflect-attacks", "deflect-redirect", "slow-fall", "stunning-strike"]);
    expect(names(who("cleric", 3))).toEqual(["divine-spark-heal", "divine-spark-harm", "turn-undead"]);
    expect(names(who("cleric", 3, { sub: true }))).toContain("preserve-life");
    // A subclass gives nothing before level 3.
    expect(names(who("cleric", 2, { sub: true }))).not.toContain("preserve-life");
    expect(names(who("rogue", 1))).toEqual([]);
    expect(names(who("rogue", 4))).toEqual(["cunning-action", "steady-aim"]);
    expect(names(who("rogue", 5))).toEqual(["cunning-action", "steady-aim", "uncanny-dodge", "cunning-strike-save"]);
    // Every use belongs to a feature that has a note.
    for (const key of CLASS_KEYS) {
      const s = who(key, NOTES_TO, { sub: true });
      const noted = featuresAt(key, NOTES_TO, true).map((f) => f.name);
      for (const a of actionsOf(s, nowFor(s))) expect(noted, `${key}: ${a.id}`).toContain(a.feature);
      for (const r of resourcesOf(s)) expect(noted, `${key}: ${r.id}`).toContain(r.feature);
    }
    expect(new Set(ACTION_IDS).size).toBe(ACTION_IDS.length);
  });

  it("Second Wind heals 1d10 plus the Fighter level and spends a use", () => {
    expect(words("classes/fighter/fighter-class-features/level-1-second-wind")).toContain("regain Hit Points equal to 1d10 plus your Fighter level");
    const s = who("fighter", 3);
    const out = used(s, "second-wind", {}, nowFor(s), falls(7));
    expect(out.spent).toEqual([{ id: "second-wind", by: 1 }]);
    expect(out.effects).toEqual([{ type: "heal", target: 1, amount: 10 }]);
    expect(out.line).toBe("Sam Calloway draws on a Second Wind.");
    expect(out.notes[0]).toBe("1d10 + 3: 7 + 3 = 10");
    // With none left it says which rest brings it back.
    expect(refused(s, "second-wind", {}, nowFor(s, { left: { "second-wind": 0, "action-surge": 1 } }))).toBe("No use of Second Wind left. One back with a Short Rest, all with a Long Rest.");
    // Tactical Shift, from level 5, is told to the narrator.
    expect(words("classes/fighter/fighter-class-features/level-5-tactical-shift")).toContain("you can move up to half your Speed without provoking Opportunity Attacks");
    expect(used(who("fighter", 5), "second-wind").line).toContain("half their Speed");
  });

  it("Tactical Mind spends a Second Wind only when the check then succeeds", () => {
    expect(words("classes/fighter/fighter-class-features/level-2-tactical-mind")).toContain("you roll 1d10 and add the number rolled to the ability check, potentially turning it into a success. If the check still fails, this use of Second Wind isn't expended.");
    const s = who("fighter", 2);
    expect(words("classes/fighter/fighter-class-features/level-2-tactical-mind")).toContain("When you fail an ability check, you can expend a use of your Second Wind to push yourself toward success.");
    // It is no button among the features any more: the app offers it the moment an ability check of theirs
    // fails, and only then (tests/unit/rulebook-mend.test.ts plays it in a story).
    expect(refused(s, "tactical-mind", {})).toBe("That is not something their class and level give them.");
    const left = leftOf(resourcesOf(s), { spent: {}, on: [] });
    const ways = mendersOf({ key: "fighter", level: 2, sub: false }, left, undefined);
    // A d10, for an ability check alone, and the Second Wind goes only when the check then succeeds.
    expect(ways).toEqual([{ id: "tactical-mind", name: "Tactical Mind", kinds: ["check"], die: 10, spent: { id: "second-wind", by: 1 }, ifMade: true }]);
    expect(mendLabel(ways[0]!)).toBe("Tactical Mind: add 1d10");
    // With no Second Wind left there is nothing to offer, and neither at level 1.
    expect(mendersOf({ key: "fighter", level: 2, sub: false }, { ...left, "second-wind": 0 }, undefined)).toEqual([]);
    expect(mendersOf({ key: "fighter", level: 1, sub: false }, left, undefined)).toEqual([]);
  });

  it("Rage is switched on and off, and not twice", () => {
    const s = who("barbarian", 1);
    const out = used(s, "rage");
    expect(out.on).toBe("rage");
    expect(out.spent).toEqual([{ id: "rage", by: 1 }]);
    expect(refused(s, "rage", {}, nowFor(s, { on: ["rage"] }))).toBe("They are raging already.");
    expect(refused(s, "rage-end")).toBe("They are not raging.");
    const ended = used(s, "rage-end", {}, nowFor(s, { on: ["rage"] }));
    expect(ended.off).toBe("rage");
    expect(ended.spent).toEqual([]);
    // The damage the table gives is said before it is pressed.
    expect(actionsOf(s, nowFor(s))[0]?.says).toContain("+2 damage");
    expect(actionsOf(who("barbarian", 9), nowFor(who("barbarian", 9)))[0]?.says).toContain("+3 damage");
  });

  it("Lay On Hands gives what is asked from the pool, and five of it end Poisoned", () => {
    expect(words("classes/paladin/paladin-class-features/level-1-lay-on-hands")).toContain("You can also expend 5 Hit Points from the pool of healing power to remove the Poisoned condition");
    const s = who("paladin", 2);
    const out = used(s, "lay-on-hands", { target: 2, amount: 6 });
    expect(out.spent).toEqual([{ id: "lay-on-hands", by: 6 }]);
    expect(out.effects).toEqual([{ type: "heal", target: 2, amount: 6 }]);
    expect(out.line).toBe("Sam Calloway lays their hands on Ruth Vane.");
    expect(used(s, "lay-on-hands", { target: 1, amount: 1 }).line).toBe("Sam Calloway lays their hands on themself.");
    expect(refused(s, "lay-on-hands", { target: 2, amount: 11 })).toBe("The pool holds 10. Give from 1 to 10 Hit Points.");
    expect(refused(s, "lay-on-hands", { amount: 3 })).toBe("Say who is touched.");
    const poison = used(s, "lay-on-hands-poison", { target: 2 });
    expect(poison.spent).toEqual([{ id: "lay-on-hands", by: 5 }]);
    expect(poison.effects).toEqual([]);
    expect(refused(s, "lay-on-hands-poison", { target: 2 }, nowFor(s, { left: { "lay-on-hands": 4 } }))).toContain("Not enough Lay On Hands left");
  });

  it("a Monk's Focus Points pay for what the book says they pay for", () => {
    const said = words("classes/monk/monk-class-features/level-2-monks-focus");
    expect(said).toContain("You can expend 1 Focus Point to make two Unarmed Strikes as a Bonus Action.");
    expect(said).toContain("you can expend 1 Focus Point to take both the Disengage and the Dodge actions as a Bonus Action");
    expect(said).toContain("you can expend 1 Focus Point to take both the Disengage and Dash actions as a Bonus Action, and your jump distance is doubled for the turn");
    expect(said).toContain("The save DC equals 8 plus your Wisdom modifier and Proficiency Bonus.");
    const s = who("monk", 5, { scores: scores({ dex: 16, wis: 14 }) });
    for (const id of ["flurry-of-blows", "patient-defense", "step-of-the-wind"]) expect(used(s, id).spent, id).toEqual([{ id: "focus", by: 1 }]);
    // Uncanny Metabolism: all Focus Points back, and the Martial Arts die plus the level in Hit Points.
    expect(words("classes/monk/monk-class-features/level-2-uncanny-metabolism")).toContain("roll your Martial Arts die, and regain a number of Hit Points equal to your Monk level plus the number rolled");
    const breath = used(s, "uncanny-metabolism", {}, nowFor(s, { left: { focus: 1, "uncanny-metabolism": 1 } }), falls(6));
    expect(breath.spent).toEqual([
      { id: "uncanny-metabolism", by: 1 },
      { id: "focus", by: -4 },
    ]);
    expect(breath.effects).toEqual([{ type: "heal", target: 1, amount: 11 }]);
    expect(breath.sides).toBe(8);
    // Stunning Strike: a Constitution saving throw against 8 + Wisdom + Proficiency Bonus.
    const stun = used(s, "stunning-strike", { target: 3 });
    expect(stun.saves).toHaveLength(1);
    expect(stun.saves[0]).toMatchObject({ target: 3, ability: "con", dc: 13 });
    expect(stun.saves[0]?.fail).toContain("Stunned");
    expect(refused(s, "stunning-strike", { target: 1 })).toContain("someone else");
  });

  it("Deflect Attacks, Slow Fall and Uncanny Dodge give back part of a hit, never more than it dealt", () => {
    expect(words("classes/monk/monk-class-features/level-3-deflect-attacks")).toContain("The reduction equals 1d10 plus your Dexterity modifier and Monk level.");
    const s = who("monk", 4, { scores: scores({ dex: 16 }) });
    const some = used(s, "deflect-attacks", { amount: 20 }, nowFor(s), falls(2));
    expect(some.effects).toEqual([{ type: "back", target: 1, amount: 9 }]);
    const all = used(s, "deflect-attacks", { amount: 5 }, nowFor(s), falls(2));
    expect(all.effects).toEqual([{ type: "back", target: 1, amount: 5 }]);
    expect(all.line).toContain("no harm at all");
    // The form starts from the last hit they took.
    expect(actionsOf(s, nowFor(s, { lastHit: 7 })).find((a) => a.id === "deflect-attacks")?.asks[0]).toMatchObject({ kind: "amount", start: 7 });
    expect(words("classes/monk/monk-class-features/level-4-slow-fall")).toContain("an amount equal to five times your Monk level");
    expect(used(s, "slow-fall", { amount: 30 }).effects).toEqual([{ type: "back", target: 1, amount: 20 }]);
    expect(used(s, "slow-fall", { amount: 12 }).effects).toEqual([{ type: "back", target: 1, amount: 12 }]);
    expect(words("classes/rogue/rogue-class-features/level-5-uncanny-dodge")).toContain("halve the attack's damage against you (round down)");
    expect(used(who("rogue", 5), "uncanny-dodge", { amount: 9 }).effects).toEqual([{ type: "back", target: 1, amount: 5 }]);
    // Turning the blow on someone: two Martial Arts dice plus Dexterity, after a Dexterity saving throw.
    expect(words("classes/monk/monk-class-features/level-3-deflect-attacks")).toContain("That creature must succeed on a Dexterity saving throw or take damage equal to two rolls of your Martial Arts die plus your Dexterity modifier.");
    const turned = used(s, "deflect-redirect", { target: 3, choice: "Piercing" }, nowFor(s), falls(3, 5));
    expect(turned.spent).toEqual([{ id: "focus", by: 1 }]);
    expect(turned.saves[0]).toMatchObject({ target: 3, ability: "dex", damage: { amount: 11, kind: "Piercing", onPass: "none" } });
  });

  it("a Cleric's Channel Divinity heals, harms and turns as the book says", () => {
    const said = words("classes/cleric/cleric-class-features/level-2-channel-divinity");
    expect(said).toContain("Roll 1d8 and add your Wisdom modifier.");
    expect(said).toContain("You roll an additional d8 when you reach Cleric levels 7 (2d8), 13 (3d8), and 18 (4d8).");
    expect(said).toContain("Each Undead of your choice within 30 feet of you must make a Wisdom saving throw.");
    const s = who("cleric", 5, { scores: scores({ wis: 16 }), sub: true });
    const heal = used(s, "divine-spark-heal", { target: 2 }, nowFor(s), falls(5));
    expect(heal.effects).toEqual([{ type: "heal", target: 2, amount: 8 }]);
    expect(refused(s, "divine-spark-heal", { target: 1 })).toContain("another creature");
    const harm = used(s, "divine-spark-harm", { target: 3, choice: "Necrotic" }, nowFor(s), falls(5));
    expect(harm.saves).toEqual([{ target: 3, ability: "con", dc: 14, fail: "takes the full force of it", pass: "takes half of it", damage: { amount: 8, kind: "Necrotic", onPass: "half" } }]);
    expect(used(who("cleric", 7, { scores: scores({ wis: 16 }) }), "divine-spark-heal", { target: 2 }, nowFor(s), falls(5, 2)).dice).toEqual([5, 2]);
    // Sear Undead: as many d8s as the Wisdom modifier, only to those that fail.
    expect(words("classes/cleric/cleric-class-features/level-5-sear-undead")).toContain("roll a number of d8s equal to your Wisdom modifier (minimum of 1d8)");
    const turn = used(s, "turn-undead", { targets: [3] }, nowFor(s), falls(4, 6, 1));
    expect(turn.dice).toEqual([4, 6, 1]);
    expect(turn.saves[0]).toMatchObject({ target: 3, ability: "wis", dc: 14, damage: { amount: 11, kind: "Radiant", onPass: "none" } });
    expect(used(who("cleric", 4, { scores: scores({ wis: 16 }) }), "turn-undead", { targets: [3] }).saves[0]?.damage).toBeUndefined();
    // Preserve Life: five times the level, the Bloodied only, and none above half.
    expect(words("classes/cleric/cleric-subclass-life-domain/level-3-preserve-life")).toContain("This feature can restore a creature to no more than half its Hit Point maximum.");
    expect(used(s, "preserve-life", { share: [{ personId: 2, amount: 6 }] }).effects).toEqual([{ type: "heal", target: 2, amount: 6 }]);
    expect(refused(s, "preserve-life", { share: [{ personId: 2, amount: 7 }] })).toContain("can take 6 at most");
    expect(refused(s, "preserve-life", { share: [{ personId: 1, amount: 2 }] })).toContain("not Bloodied");
    expect(refused(s, "preserve-life", { share: [{ personId: 2, amount: 26 }] })).toContain("25 Hit Points to share");
  });

  it("a Druid's Wild Shape gives Temporary Hit Points equal to their level, and trades with spell slots from level 5", () => {
    expect(words("classes/druid/druid-class-features/level-2-wild-shape")).toContain("you gain a number of Temporary Hit Points equal to your Druid level");
    const s = who("druid", 5, { scores: scores({ wis: 16 }), sub: true });
    // The Beast is one of the forms they know (tests/unit/rulebook-shape.test.ts), and the form lasts half their level in hours.
    const shape = used(s, "wild-shape", { choice: "creature:wolf" });
    expect(shape.on).toBe("wild-shape");
    expect(shape.what).toBe("Wolf");
    expect(shape.hours).toBe(2);
    expect(shape.effects).toEqual([{ type: "temp", target: 1, amount: 5 }]);
    expect(refused(s, "wild-shape", {})).toBe("Choose one of the Beast forms they know. Which forms those are is chosen on their sheet.");
    expect(refused(s, "wild-shape", { text: "Wolf" })).toBe("Choose one of the Beast forms they know. Which forms those are is chosen on their sheet.");
    const slots = [
      { level: 1, left: 2, of: 4, pact: false },
      { level: 2, left: 0, of: 3, pact: false },
    ];
    expect(refused(s, "wild-resurgence-shape", { choice: "slot-1" }, nowFor(s, { slots }))).toBe("They still have a use of Wild Shape.");
    const bought = used(s, "wild-resurgence-shape", { choice: "slot-1" }, nowFor(s, { slots, left: { "wild-shape": 0, "wild-resurgence": 1 } }));
    expect(bought.spent).toEqual([{ id: "wild-shape", by: -1 }]);
    expect(bought.slots).toEqual([{ level: 1, by: 1 }]);
    // A slot they do not have left cannot be the one spent.
    expect(refused(s, "wild-resurgence-shape", { choice: "slot-2" }, nowFor(s, { slots, left: { "wild-shape": 0, "wild-resurgence": 1 } }))).toContain("one they still have");
    const sold = used(s, "wild-resurgence-slot", {}, nowFor(s, { slots }));
    expect(sold.spent).toEqual([
      { id: "wild-shape", by: 1 },
      { id: "wild-resurgence", by: 1 },
    ]);
    expect(sold.slots).toEqual([{ level: 1, by: -1 }]);
    // Land's Aid: 2d6 to heal one, 2d6 to harm the others after a Constitution saving throw.
    const aid = used(s, "lands-aid", { target: 2, targets: [3] }, nowFor(s), falls(3, 4, 6, 6));
    expect(aid.effects).toEqual([{ type: "heal", target: 2, amount: 7 }]);
    expect(aid.saves[0]).toMatchObject({ target: 3, ability: "con", dc: 14, damage: { amount: 12, kind: "Necrotic", onPass: "half" } });
  });

  it("a Bard gives a die, and rolls it when it is used", () => {
    const s = who("bard", 5, { scores: scores({ cha: 16 }), sub: true });
    const given = used(s, "bardic-inspiration", { target: 2 });
    expect(given.spent).toEqual([{ id: "bardic-inspiration", by: 1 }]);
    expect(given.line).toContain("Ruth Vane");
    expect(refused(s, "bardic-inspiration", { target: 1 })).toContain("other than themself");
    // Whoever was given it holds a d8 at level 5, and the app offers it when a roll of theirs fails.
    expect(given.inspires).toEqual({ personId: 2, who: "Ruth Vane", sides: 8 });
    expect(refused(s, "inspiration-die", {})).toBe("That is not something their class and level give them.");
    // "A creature can have only one Bardic Inspiration die at a time."
    const holding = people.map((p) => (p.personId === 2 ? { ...p, die: 6 } : p));
    expect(refused(s, "bardic-inspiration", { target: 2 }, nowFor(s, { people: holding }))).toBe("Ruth Vane holds a Bardic Inspiration die already, and a creature can have only one at a time.");
    expect(used(s, "cutting-words", {}, nowFor(s), falls(3)).spent).toEqual([{ id: "bardic-inspiration", by: 1 }]);
    // Font of Inspiration: a spell slot for a use, only when one is spent.
    const slots = [{ level: 1, left: 1, of: 4, pact: false }];
    expect(refused(s, "font-of-inspiration", { choice: "slot-1" }, nowFor(s, { slots }))).toBe("No use of Bardic Inspiration is spent.");
    const back = used(s, "font-of-inspiration", { choice: "slot-1" }, nowFor(s, { slots, left: { "bardic-inspiration": 1 } }));
    expect(back.spent).toEqual([{ id: "bardic-inspiration", by: -1 }]);
    expect(back.slots).toEqual([{ level: 1, by: 1 }]);
  });

  it("a Sorcerer trades spell slots and Sorcery Points at the book's prices", () => {
    const s = who("sorcerer", 5, { scores: scores({ cha: 16 }) });
    const slots = [
      { level: 1, left: 4, of: 4, pact: false },
      { level: 3, left: 1, of: 2, pact: false },
    ];
    // "You can't have more Sorcery Points than the number shown in the table for your level."
    expect(refused(s, "slot-to-points", { choice: "slot-1" }, nowFor(s, { slots }))).toBe("They hold all the Sorcery Points their level gives.");
    const burnt = used(s, "slot-to-points", { choice: "slot-3" }, nowFor(s, { slots, left: { "sorcery-points": 3, "innate-sorcery": 2, "sorcerous-restoration": 1 } }));
    expect(burnt.spent).toEqual([{ id: "sorcery-points", by: -2 }]);
    expect(burnt.slots).toEqual([{ level: 3, by: 1 }]);
    const made = used(s, "points-to-slot", { choice: "3" }, nowFor(s, { slots }));
    expect(made.spent).toEqual([{ id: "sorcery-points", by: 5 }]);
    expect(made.slots).toEqual([{ level: 3, by: -1 }]);
    // A level 4 slot needs Sorcerer level 7.
    expect(refused(s, "points-to-slot", { choice: "4" }, nowFor(s, { slots }))).toContain("one their level allows");
    expect(refused(s, "points-to-slot", { choice: "2" }, nowFor(s, { slots, left: { "sorcery-points": 2 } }))).toContain("costs 3 Sorcery Points");
    // Metamagic is no card of its own: it is asked for with the casting (tests/unit/rulebook-metamagic.test.ts).
    expect(refused(s, "metamagic", { choice: "quickened-spell" })).toBe("That is not something their class and level give them.");
    // Sorcerous Restoration: half the level, rounded down, and no more than was spent.
    expect(words("classes/sorcerer/sorcerer-class-features/level-5-sorcerous-restoration")).toContain("no more than a number equal to half your Sorcerer level (round down)");
    const rest = used(s, "sorcerous-restoration", {}, nowFor(s, { left: { "sorcery-points": 1, "sorcerous-restoration": 1 } }));
    expect(rest.spent).toEqual([
      { id: "sorcerous-restoration", by: 1 },
      { id: "sorcery-points", by: -2 },
    ]);
    expect(used(s, "innate-sorcery").on).toBe("innate-sorcery");
  });

  it("a Warlock's rite and a Wizard's study bring back the slots the book allows", () => {
    expect(words("classes/warlock/warlock-class-features/level-2-magical-cunning")).toContain("no more than a number equal to half your maximum (round up)");
    const lock = who("warlock", 5, { scores: scores({ cha: 16 }), sub: true });
    const pact = [{ level: 3, left: 0, of: 2, pact: true }];
    expect(used(lock, "magical-cunning", {}, nowFor(lock, { slots: pact })).slots).toEqual([{ level: 3, by: -1, pact: true }]);
    expect(refused(lock, "magical-cunning", {}, nowFor(lock, { slots: [{ level: 3, left: 2, of: 2, pact: true }] }))).toBe("No Pact Magic slot is spent.");
    expect(used(lock, "dark-ones-blessing").effects).toEqual([{ type: "temp", target: 1, amount: 8 }]);
    expect(used(who("warlock", 3, { scores: scores({ cha: 3 }), sub: true }), "dark-ones-blessing").effects).toEqual([{ type: "temp", target: 1, amount: 1 }]);
    // Arcane Recovery: levels that add up to half the Wizard level, rounded up; none of level 6 or higher.
    expect(words("classes/wizard/wizard-class-features/level-1-arcane-recovery")).toContain("if you're a level 4 Wizard, you can recover up to two levels' worth of spell slots, regaining either one level 2 spell slot or two level 1 spell slots");
    const wiz = who("wizard", 4);
    const slots = [
      { level: 1, left: 1, of: 4, pact: false },
      { level: 2, left: 2, of: 3, pact: false },
    ];
    expect(used(wiz, "arcane-recovery", { slots: [1, 1] }, nowFor(wiz, { slots })).slots).toEqual([{ level: 1, by: -2 }]);
    expect(used(wiz, "arcane-recovery", { slots: [2] }, nowFor(wiz, { slots })).slots).toEqual([{ level: 2, by: -1 }]);
    expect(refused(wiz, "arcane-recovery", { slots: [2, 1] }, nowFor(wiz, { slots }))).toContain("add up to 3");
    expect(refused(who("wizard", 9), "arcane-recovery", { slots: [2, 2] }, nowFor(who("wizard", 9), { slots }))).toContain("only 1 spent level 2 slot");
    expect(refused(wiz, "arcane-recovery", { slots: [1] }, nowFor(wiz, { slots: [{ level: 1, left: 4, of: 4, pact: false }] }))).toBe("No spell slot of level 5 or lower is spent.");
  });

  it("a Paladin's Channel Divinity pays for Divine Sense, and for Sacred Weapon when the oath is taken", () => {
    expect(words("classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon")).toContain("you add your Charisma modifier to attack rolls you make with that weapon (minimum bonus of +1)");
    const s = who("paladin", 3, { scores: scores({ cha: 14 }), sub: true });
    expect(used(s, "divine-sense").spent).toEqual([{ id: "channel-divinity", by: 1 }]);
    const lit = used(s, "sacred-weapon");
    expect(lit.on).toBe("sacred-weapon");
    expect(actionsOf(s, nowFor(s)).find((a) => a.id === "sacred-weapon")?.says).toContain("+ 2");
    expect(used(s, "sacred-weapon-end", {}, nowFor(s, { on: ["sacred-weapon"] })).off).toBe("sacred-weapon");
    expect(actionsOf(who("paladin", 3), nowFor(who("paladin", 3))).map((a) => a.id)).not.toContain("sacred-weapon");
    expect(actionsOf(who("paladin", 2), nowFor(who("paladin", 2))).map((a) => a.id)).not.toContain("divine-sense");
  });
});

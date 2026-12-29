// The shared base of everything a turn is spent on (docs/rulebook.md R149): what each feature takes and when it may be
// used at all are said beside it, and one gate holds them to both.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACTION_IDS, actionsOf, resourcesOf, waitsFor, type ClassState, type UseNow } from "../../src/shared/rulebook-classes.ts";
import { notNow, takesOf, type Just, type Moment, type Takes, type When } from "../../src/shared/rulebook-takes.ts";
import { STRIKES, turnsLeft } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const said = (section: string): string =>
  JSON.stringify(book.section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

const SCORES = { str: 16, dex: 14, con: 14, int: 14, wis: 14, cha: 16 };
const CLASSES = ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard"];
const state = (cls: string, level = 20): ClassState => ({ cls: `class:${cls}`, level, sub: true, scores: SCORES, proficiency: 6, metamagic: [] });

/** What waits for something, and the book's own words for what that is. */
const WAITS: readonly [id: string, when: When, section: string, words: string][] = [
  ["uncanny-dodge", "hit", "classes/rogue/rogue-class-features/level-5-uncanny-dodge", "When an attacker that you can see hits you with an attack roll, you can take a Reaction to halve the attack's damage against you (round down)."],
  ["deflect-attacks", "hit", "classes/monk/monk-class-features/level-3-deflect-attacks", "When an attack roll hits you and its damage includes Bludgeoning, Piercing, or Slashing damage, you can take a Reaction to reduce the attack's total damage against you."],
  ["deflect-redirect", "deflected", "classes/monk/monk-class-features/level-3-deflect-attacks", "If you reduce the damage to 0, you can expend 1 Focus Point to redirect some of the attack's force."],
  ["superior-hunters-defense", "hurt", "classes/ranger/ranger-subclass-hunter/level-15-superior-hunters-defense", "When you take damage, you can take a Reaction to give yourself Resistance to that damage and any other damage of the same type until the end of the current turn."],
  ["slow-fall", "fall", "classes/monk/monk-class-features/level-4-slow-fall", "You can take a Reaction when you fall to reduce any damage you take from the fall by an amount equal to five times your Monk level."],
  ["cutting-words", "roll", "classes/bard/bard-subclass-college-of-lore/level-3-cutting-words", "When a creature that you can see within 60 feet of yourself makes a damage roll or succeeds on an ability check or attack roll, you can take a Reaction to expend one use of your Bardic Inspiration"],
  ["uncanny-metabolism", "initiative", "classes/monk/monk-class-features/level-2-uncanny-metabolism", "When you roll Initiative, you can regain all expended Focus Points."],
  ["perfect-focus", "initiative", "classes/monk/monk-class-features/level-15-perfect-focus", "When you roll Initiative and don't use Uncanny Metabolism, you regain expended Focus Points until you have 4 if you have 3 or fewer."],
  ["persistent-rage", "initiative", "classes/barbarian/barbarian-class-features/level-15-persistent-rage", "When you roll Initiative, you can regain all expended uses of Rage."],
  ["superior-inspiration", "initiative", "classes/bard/bard-class-features/level-18-superior-inspiration", "When you roll Initiative, you regain expended uses of Bardic Inspiration until you have two if you have fewer than that."],
  ["evergreen-wild-shape", "initiative", "classes/druid/druid-class-features/level-20-archdruid", "Whenever you roll Initiative and have no uses of Wild Shape left, you regain one expended use of it."],
  ["superior-defense", "turn-start", "classes/monk/monk-class-features/level-18-superior-defense", "At the start of your turn, you can expend 3 Focus Points"],
  ["heroic-rally", "turn-start", "classes/fighter/fighter-subclass-champion/level-18-survivor", "At the start of each of your turns, you regain Hit Points"],
  ["action-surge", "own-turn-once", "classes/fighter/fighter-class-features/level-2-action-surge", "you can use it twice before a rest but only once on a turn."],
  ["wild-resurgence-shape", "own-turn-once", "classes/druid/druid-class-features/level-5-wild-resurgence", "Once on each of your turns, if you have no uses of Wild Shape left, you can give yourself one use by expending a spell slot (no action required)."],
  ["arcane-recovery", "short-rest", "classes/wizard/wizard-class-features/level-1-arcane-recovery", "When you finish a Short Rest, you can choose expended spell slots to recover."],
  ["memorize-spell", "short-rest", "classes/wizard/wizard-class-features/level-5-memorize-spell", "Whenever you finish a Short Rest, you can study your spellbook"],
  ["natural-recovery", "short-rest", "classes/druid/druid-subclass-circle-of-the-land/level-6-natural-recovery", "when you finish a Short Rest, you can choose expended spell slots to recover."],
  ["sorcerous-restoration", "short-rest", "classes/sorcerer/sorcerer-class-features/level-5-sorcerous-restoration", "When you finish a Short Rest, you can regain expended Sorcery Points"],
  ["fiendish-resilience", "rest", "classes/warlock/warlock-subclass-fiend-patron/level-10-fiendish-resilience", "Choose one damage type, other than Force, whenever you finish a Short or Long Rest."],
  ["magical-cunning", "minute", "classes/warlock/warlock-class-features/level-2-magical-cunning", "You can perform an esoteric rite for 1 minute."],
  ["dark-ones-blessing", "downed", "classes/warlock/warlock-subclass-fiend-patron/level-3-dark-ones-blessing", "When you reduce an enemy to 0 Hit Points, you gain Temporary Hit Points"],
  ["dark-ones-own-luck", "tested", "classes/warlock/warlock-subclass-fiend-patron/level-6-dark-ones-own-luck", "You can do so after seeing the roll but before any of the roll's effects occur."],
  ["stroke-of-luck", "failed", "classes/rogue/rogue-class-features/level-20-stroke-of-luck", "If you fail a D20 Test, you can turn the roll into a 20."],
  ["quivering-palm", "bare-hit", "classes/monk/monk-subclass-warrior-of-the-open-hand/level-17-quivering-palm", "When you hit a creature with an Unarmed Strike, you can expend 4 Focus Points"],
  ["hurl-through-hell", "hit-once", "classes/warlock/warlock-subclass-fiend-patron/level-14-hurl-through-hell", "Once per turn when you hit a creature with an attack roll"],
  ["superior-hunters-prey", "hit-once", "classes/ranger/ranger-subclass-hunter/level-11-superior-hunters-prey", "Once per turn when you deal damage to a creature marked by your Hunter's Mark"],
  ["cunning-strike-save", "cunning-hit", "classes/rogue/rogue-class-features/level-5-cunning-strike", "the effect occurs immediately after the attack's damage is dealt."],
];

describe("what waits for something", () => {
  it("is named beside each feature, and is what the book says", () => {
    for (const [id, when, section, words] of WAITS) {
      expect([id, waitsFor(id)]).toEqual([id, when]);
      expect(said(section), id).toContain(words);
    }
    // Two more, whose words the lists of their own classes hold.
    const rest = ACTION_IDS.filter((id) => waitsFor(id) && !WAITS.some((w) => w[0] === id));
    expect(rest.sort()).toEqual(["clockwork-make", "potent-vitality"]);
  });

  const nothing: Just = { fight: true, mine: true, initiative: false, turnStart: false, downed: false, failed: false, tested: false, roll: false, deflected: false };
  const at = (more: Partial<Just> = {}, m: Partial<Moment> = {}): Moment => ({ just: { ...nothing, ...more }, hits: [], times: 0, cantrip: false, ...m });
  const RIGHT: Record<When, Moment> = {
    hit: at({}, { blow: { by: 2 } }),
    hurt: at({}, { blow: { by: 2 } }),
    fall: at({}, { blow: { by: null } }),
    roll: at({ roll: true }),
    initiative: at({ initiative: true }),
    "turn-start": at({ turnStart: true }),
    "own-turn-once": at(),
    "short-rest": at({ fight: false, rested: "short" }),
    rest: at({ fight: false, rested: "long" }),
    minute: at({ fight: false }),
    downed: at({ downed: true }),
    failed: at({ failed: true }),
    tested: at({ tested: true }),
    "hit-once": at({}, { hits: [{ bare: false, cunning: false }] }),
    "bare-hit": at({}, { hits: [{ bare: true, cunning: false }] }),
    "cunning-hit": at({}, { hits: [{ bare: false, cunning: true }] }),
    cantrip: at({}, { cantrip: true }),
    deflected: at({ deflected: true }),
  };
  it("is refused with a reason when it has not happened, and is there when it has", () => {
    for (const when of Object.keys(RIGHT) as When[]) {
      expect([when, notNow(when, RIGHT[when])]).toEqual([when, ""]);
      const wrong = when === "own-turn-once" ? at({}, { times: 1 }) : at();
      expect(notNow(when, wrong), when).toMatch(/^[A-Z].*\.$/);
    }
    expect(notNow("own-turn-once", at({ mine: false }))).toBe("It is not their turn yet.");
    expect(notNow("hit-once", at({}, { hits: [{ bare: false, cunning: false }], times: 1 }))).toBe("Once a turn, and it is used this turn.");
    expect(notNow("short-rest", at({ fight: false, rested: "long" }))).not.toBe("");
    // A blow somebody dealt is no fall, and one that is past answers nothing.
    expect(notNow("fall", RIGHT.hit)).not.toBe("");
    expect(notNow("hit", at({}, { blow: { by: 2, past: true } }))).not.toBe("");
  });
});

describe("what a feature takes", () => {
  it("is what its sentence on the screen says it takes", () => {
    const SAYS: [RegExp, Takes][] = [
      [/^A Bonus Action\b/, "bonus"],
      [/^A Reaction\b/, "reaction"],
      [/^A Magic action\b/, "magic"],
      [/^One attack of the Attack action\b/, "attack"],
      [/^With no action\b/, "free"],
    ];
    const now = (s: ClassState): UseNow => ({ who: "Sam", personId: 1, left: Object.fromEntries(resourcesOf(s).map((r) => [r.id, 9])), on: [], slots: [], people: [], lastHit: 0 }) as unknown as UseNow;
    let seen = 0;
    for (const cls of CLASSES) {
      for (const a of actionsOf(state(cls), now(state(cls)))) {
        const row = SAYS.find(([r]) => r.test(a.says));
        if (!row) continue;
        seen++;
        expect([a.id, a.takes]).toEqual([a.id, row[1]]);
      }
    }
    expect(seen).toBeGreaterThan(40);
  });

  it("Sacred Weapon goes with the Attack action, which it begins when none is on", () => {
    expect(said("classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon")).toContain("When you take the Attack action, you can expend one use of your Channel Divinity");
    const fresh = turnsLeft([])(1);
    expect(takesOf("attack-action", fresh, 2)).toEqual({ costs: ["action"], gives: { attacks: 2 } });
    expect(takesOf("attack-action", turnsLeft([{ spends: { personId: 1, costs: ["attack"], attacks: 2 } }])(1), 2)).toEqual({ costs: [] });
  });
});

describe("strikes outside one's own attacks", () => {
  it("each take a Reaction, and none is left once it is spent", () => {
    const spent = turnsLeft([{ spends: { personId: 1, costs: ["reaction"] } }])(1);
    for (const way of ["opening", "back", "miss"] as const) expect(STRIKES[way]({ left: spent, me: 1, targetId: 2 }), way).toHaveProperty("problem");
    expect(STRIKES.opening({ left: turnsLeft([])(1), me: 1, targetId: 2 })).not.toHaveProperty("problem");
    expect(STRIKES.back({ left: turnsLeft([])(1), me: 1, targetId: 2 })).toHaveProperty("problem");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const { d20, die } = bookDice;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 12;
    bookDice.die = () => 3;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");
  const walter = (): number => personId(t.world, "Walter Brask");
  const quiet = { writing: false };
  const blade = { name: "Shortsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" as const }], rider: "" };
  const fist = { ...blade, name: "Unarmed Strike", damage: [{ count: 0, sides: 0, plus: 4, kind: "Bludgeoning" as const }] };
  const vitals = (initiative: number) => ({ hpMax: 100, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false, hitDice: { count: 20, die: 8 } });
  const brawl = async (cls: string, level = 20, fight = true): Promise<number> => {
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 6, vitals: vitals(9), attacks: [blade, fist], character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, subclass: true } } } as never);
    setSheet(t.world, walter(), { scores: SCORES, proficiency: 2, vitals: vitals(1), attacks: [blade] } as never);
    const s = await startStory(t, ["Walter Brask"]);
    if (fight) fightDo(t.world, s, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    return s;
  };
  const why = (s: number, id: string): string | undefined => usesView(t.world, s).find((u) => u.personId === sam())!.actions.find((a) => a.id === id)?.why;
  const use = (s: number, action: string, more = {}): DiceRoll => useFeature(t.world, s, { personId: sam(), action, ...more }, quiet);
  const strike = (s: number, attack = "Shortsword", more = {}): DiceRoll => attackWith(t.world, s, { personId: sam(), targetId: walter(), attack, how: "melee", ...more }, quiet);
  const next = (s: number): void => void fightDo(t.world, s, { do: "next" }, quiet);
  const blow = (s: number): void => void fightDo(t.world, s, { do: "play", personId: walter() }, quiet);
  const hp = (s: number): number => standingIn(t.world, s, sam()).standing.hp;

  it("on their own turn, with nothing having happened, nothing that waits for a moment can be used, whatever the class", async () => {
    for (const cls of CLASSES) {
      const s = await brawl(cls);
      expect(fightNow(t.world, s)!.turn).toBe(sam());
      // One turn of each has gone by: nothing goes with rolling Initiative any more.
      next(s);
      next(s);
      const open = usesView(t.world, s).find((u) => u.personId === sam())!.actions.filter((a) => a.why === "");
      expect([cls, open.filter((a) => a.takes === "reaction").map((a) => a.id)]).toEqual([cls, []]);
      const waiting = open.map((a) => waitsFor(a.id)).filter((w) => w !== undefined && w !== "turn-start" && w !== "own-turn-once");
      expect([cls, waiting]).toEqual([cls, []]);
      fightDo(t.world, s, { do: "end" }, quiet);
    }
  });

  it("Uncanny Dodge is refused on their own turn, by the server as well", async () => {
    const s = await brawl("rogue", 5);
    expect(why(s, "uncanny-dodge")).toBe("It is a Reaction to a hit, and nothing has just hit them.");
    expect(() => use(s, "uncanny-dodge")).toThrow("It is a Reaction to a hit, and nothing has just hit them.");
    expect(turnLeftNow(t.world, s, sam())!.left.reaction).toBe(true);
  });

  it("Slow Fall waits for a fall, and a blow is none", async () => {
    const s = await brawl("monk", 5);
    expect(why(s, "slow-fall")).toMatch(/^It is a Reaction to a fall/);
    changeHitPoints(t.world, s, { action: "damage", personId: sam(), amount: 20, kind: "Bludgeoning" }, quiet);
    expect(why(s, "slow-fall")).toBe("");
  });

  it("what goes with rolling Initiative is there until they do something, and Superior Defense at the start of each turn", async () => {
    const s = await brawl("monk", 18);
    expect(why(s, "superior-defense")).toBe("");
    strike(s);
    expect(why(s, "superior-defense")).toBe("It is for the start of their turn, and they have done something in it already.");
    expect(why(s, "uncanny-metabolism")).toBe("It goes with rolling Initiative: as a fight begins, before they have done anything in it.");
    next(s);
    expect(why(s, "superior-defense")).toBe("It is for the start of their own turn.");
    next(s);
    expect(why(s, "superior-defense")).toBe("");
  });

  it("Quivering Palm follows an Unarmed Strike that hit, and no other hit", async () => {
    const s = await brawl("monk", 17);
    strike(s);
    expect(why(s, "quivering-palm")).toMatch(/^It follows a hit with an Unarmed Strike/);
    strike(s, "Unarmed Strike");
    expect(why(s, "quivering-palm")).toBe("");
  });

  it("Action Surge is once on a turn, though there are two of it at level 17", async () => {
    const s = await brawl("fighter", 17);
    use(s, "action-surge");
    expect(why(s, "action-surge")).toBe("It is once a turn, and it is used this turn.");
    next(s);
    next(s);
    expect(why(s, "action-surge")).toBe("");
  });

  it("a minute's rite does not fit in a turn, and a Short Rest brings what it brings until they do something else", async () => {
    let s = await brawl("warlock", 5);
    expect(why(s, "magical-cunning")).toBe("It takes a minute or longer, and a turn is six seconds.");
    fightDo(t.world, s, { do: "end" }, quiet);
    expect(why(s, "magical-cunning")).not.toMatch(/minute/);
    s = await brawl("sorcerer", 6, false);
    expect(why(s, "sorcerous-restoration")).toBe("It is for the end of a Short Rest, before they do anything else.");
    takeRest(t.world, s, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(why(s, "sorcerous-restoration")).not.toMatch(/Short Rest, before/);
    strike(s);
    expect(why(s, "sorcerous-restoration")).toBe("It is for the end of a Short Rest, before they do anything else.");
  });

  it("Superior Hunter's Defense is offered at a hit, halves it, and halves more of the same kind until that turn ends", async () => {
    const s = await brawl("ranger", 15);
    next(s);
    blow(s);
    // A 3 on the d6 and 3 more, or a 12 on the d20 against Armor Class 12: 6 Piercing.
    const whole = 100 - hp(s);
    expect(whole).toBeGreaterThan(1);
    expect(why(s, "superior-hunters-defense")).toBe("");
    const offer = answersNow(t.world, s)!.answers.find((a) => a.id === "superior-hunters-defense")!;
    expect(offer.would).toBe(`Resistance against its ${whole} damage, which halves it.`);
    answerHit(t.world, s, { answer: offer.id, personId: sam() }, quiet);
    expect(100 - hp(s)).toBe(Math.floor(whole / 2));
    const left = hp(s);
    if (fightNow(t.world, s)!.turn === walter()) {
      changeHitPoints(t.world, s, { action: "damage", personId: sam(), amount: 10, kind: "Piercing" }, quiet);
      expect(left - hp(s)).toBe(5);
      next(s);
    }
    const now = hp(s);
    changeHitPoints(t.world, s, { action: "damage", personId: sam(), amount: 10, kind: "Piercing" }, quiet);
    expect(now - hp(s)).toBe(10);
  });
});

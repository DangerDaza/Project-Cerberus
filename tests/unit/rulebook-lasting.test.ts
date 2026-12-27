// What a line of a fight leaves on somebody until a turn comes round (src/shared/rulebook-lasting.ts): when it ends,
// what uses it up, and that rolls, Armor Class, Speed and Reactions go by it while it lasts.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GIVEN_IDS, UNTILS, givenWords, lastingLean, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const [ann, bo, cy] = [1, 2, 3];
const given = (more: Partial<Given>): Given => ({ what: "frightened", personId: bo, who: "Bo", by: ann, source: "Shout", until: "end", ...more });
const start: LastingLine = { fight: { type: "start", turn: ann } };
const turn = (who: number): LastingLine => ({ fight: { type: "turn", turn: who } });
const left = (lines: (LastingLine | null)[]): string[] => lastingOf(lines).map((g) => g.what);

describe("how long it lasts", () => {
  const after = (until: Given["until"], ...turns: number[]): number => lastingOf([start, { gives: [given({ until })] }, ...turns.map(turn)]).length;
  it("ends with the turn it names", () => {
    expect([after("turn"), after("turn", bo)]).toEqual([1, 0]);
    expect([after("start", bo, cy), after("start", bo, cy, ann)]).toEqual([1, 0]);
    expect([after("end", bo, cy, ann), after("end", bo, cy, ann, bo)]).toEqual([1, 0]);
    expect([after("their-start"), after("their-start", bo)]).toEqual([1, 0]);
    expect([after("their-end", bo), after("their-end", bo, cy)]).toEqual([1, 0]);
    expect(after("fight", bo, cy, ann, bo)).toBe(1);
  });

  it("lasts only while a fight is on", () => {
    const gives = [given({ until: "fight" })];
    expect(left([{ gives }])).toEqual([]);
    expect(left([start, { gives }, { fight: { type: "end" } }])).toEqual([]);
    expect(left([start, { gives }, { fight: { type: "leave", over: true, next: "" } }])).toEqual([]);
    expect(left([start, { gives }, start])).toEqual([]);
  });

  it("has whoever is Prone get up as their turn begins, however long it was given for", () => {
    const gives = [given({ what: "prone", until: "fight" })];
    expect(left([start, { gives }, turn(cy)])).toEqual(["prone"]);
    expect(left([start, { gives }, turn(bo)])).toEqual([]);
  });

  it("is used up by the attack it waited for, and by no other", () => {
    const with_ = (what: Given["what"], attack: LastingLine["attack"], more: Partial<Given> = {}): string[] => left([start, { gives: [given({ what, ...more })] }, { attack: attack! }]);
    expect(with_("feinted", { personId: cy, targetId: bo })).toEqual(["feinted"]);
    expect(with_("feinted", { personId: ann, targetId: bo })).toEqual([]);
    expect(with_("open", { personId: ann, targetId: bo })).toEqual(["open"]);
    expect(with_("open", { personId: cy, targetId: bo })).toEqual([]);
    expect(with_("hindered", { personId: bo, targetId: cy })).toEqual([]);
    expect(with_("goaded", { personId: bo, targetId: cy })).toEqual(["goaded"]);
    expect(with_("more", { personId: bo, targetId: cy, how: "melee", hit: false })).toEqual(["more"]);
    expect(with_("more", { personId: bo, targetId: cy, how: "melee", hit: true })).toEqual([]);
    // A spell with an attack roll is an attack too, and one with none is not.
    const cast = (attack?: unknown): LastingLine => ({ cast: { personId: ann, results: [{ targetId: bo, ...(attack ? { attack } : {}) }] } });
    expect(left([start, { gives: [given({ what: "feinted" })] }, cast()])).toEqual(["feinted"]);
    expect(left([start, { gives: [given({ what: "feinted" })] }, cast({})])).toEqual([]);
  });

  it("is given once by one person, the later in place of the earlier", () => {
    expect(lastingOf([start, { gives: [given({ what: "ac", amount: 2 })] }, { gives: [given({ what: "ac", amount: 5 })] }]).map((g) => g.amount)).toEqual([5]);
    expect(lastingOf([start, { gives: [given({}), given({ by: cy })] }])).toHaveLength(2);
  });

  it("has words for each of it", () => {
    for (const what of GIVEN_IDS) for (const until of UNTILS) expect(givenWords(given({ what, until, amount: 3 }))).toMatch(/^[A-Z].*\.$/);
  });
});

it("gives and takes Advantage as it says", () => {
  const lean = (what: Given["what"], by: number, target: number): [number, number] => {
    const l = lastingLean([given({ what })], by, target, "them");
    return [l.better.length, l.worse.length];
  };
  expect(lean("goaded", bo, cy)).toEqual([0, 1]);
  expect(lean("goaded", bo, ann)).toEqual([0, 0]);
  expect(lean("open", cy, bo)).toEqual([1, 0]);
  expect(lean("open", ann, bo)).toEqual([0, 0]);
  expect(lean("feinted", ann, bo)).toEqual([1, 0]);
  expect(lean("hindered", bo, ann)).toEqual([0, 1]);
  expect(lean("helped", bo, ann)).toEqual([1, 0]);
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  it("counts for conditions, Armor Class, Speed, Reactions and attacks, and goes when it ends", async () => {
    const sam = personId(t.world, "Sam Calloway");
    const walter = personId(t.world, "Walter Brask");
    const vitals = (initiative: number) => ({ hpMax: 40, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
    const attacks = [{ name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" }];
    setSheet(t.world, sam, { vitals: vitals(9), attacks } as never);
    setSheet(t.world, walter, { vitals: vitals(1), attacks } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }] }, { writing: false });
    expect(fightNow(t.world, storyId)!.turn).toBe(sam);
    const to = { personId: walter, who: "Walter Brask", by: sam, source: "Shout", until: "end" as const };
    const gives: Given[] = [
      { ...to, what: "blinded" },
      { ...to, what: "ac", amount: 3 },
      { ...to, what: "speed", amount: -40 },
      { ...to, what: "no-reaction" },
    ];
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Sam shouts.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives } });

    expect(countedConditions(t.world, storyId, walter).map((c) => c.name)).toEqual(["Blinded"]);
    expect(vitalsNow(t.world, storyId, walter)).toMatchObject({ ac: 13, speed: 0 });
    expect(turnLeftNow(t.world, storyId, walter)!.left.reaction).toBe(false);
    const made = attackWith(t.world, storyId, { personId: sam, targetId: walter, attack: "Fists" }, { writing: false }).attack!;
    expect(made).toMatchObject({ mode: "advantage", ac: 13 });

    for (let i = 0; i < 3; i++) fightDo(t.world, storyId, { do: "next" }, { writing: false });
    expect(countedConditions(t.world, storyId, walter)).toEqual([]);
    expect(vitalsNow(t.world, storyId, walter)).toMatchObject({ ac: 10, speed: 30 });
    expect(turnLeftNow(t.world, storyId, walter)!.left.reaction).toBe(true);
  });
});

// A companion that a subclass of the world's own gives: a person of its own with its holder's numbers in it, that acts in
// its holder's turn and does what it is told (docs/rulebook.md R79). The subclass is made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { companionSheet } from "../../src/shared/rulebook-companion.ts";
import { fightBlock } from "../../src/shared/rulebook-fight.ts";
import { readSubclass, readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { experienceView } from "../../src/server/rulebook/levels.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { changeHitPoints, sceneIds, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { usesNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { kennelKeeper } from "../helpers/subclass.ts";

const wrong = (change: (s: OwnSubclass) => void): string => {
  const s = structuredClone(kennelKeeper);
  change(s);
  return readSubclass(s).error ?? "nothing was said";
};

it("comes back from a file as it went in, and is refused when it does not hold together", () => {
  expect(readSubclassFile(subclassFile(kennelKeeper))).toEqual({ subclass: kennelKeeper });
  expect(wrong((s) => (s.features[0]!.uses![0]!.brings = ["cat"]))).toContain("no such companion");
  expect(wrong((s) => (s.features[0]!.companions = []))).toContain("companion");
  expect(wrong((s) => (s.features[0]!.companions![1]!.id = "mastiff"))).toContain('two companions have the id "mastiff"');
  expect(wrong((s) => (s.features[0]!.uses![0]!.wakes = true))).toContain("three things");
  expect(wrong((s) => (s.features[0]!.uses![2]!.does = "heal"))).toContain("does nothing else");
  expect(wrong((s) => (s.features[0]!.companions![0]!.strikes[0]!.mastery = "Topple"))).toContain("no mastery");
  expect(wrong((s) => (s.features[0]!.hits![0]!.names = ["Claws"]))).toContain("no such attack");
});

it("goes by its holder's level and scores", () => {
  const holder = (level: number, wis: number) => ({ scores: { str: 10, dex: 10, con: 10, int: 10, wis, cha: 10 }, proficiency: 2, character: { cls: "class:ranger", level, own: kennelKeeper, path: { id: kennelKeeper.id, picks: {} } } }) as never;
  const three = companionSheet(holder(3, 16), 7, "mastiff")!;
  expect(three.vitals).toMatchObject({ hpMax: 16, ac: 15, speed: 40 });
  expect(three.attacks).toMatchObject([{ name: "Jaws", bonus: 5, damage: [{ count: 1, sides: 8, plus: 4, kind: "Piercing" }] }]);
  expect(three.companion).toMatchObject({ of: 7, id: "mastiff", trained: true });
  expect(companionSheet(holder(9, 20), 7, "mastiff")!.vitals).toMatchObject({ hpMax: 40, ac: 17 });
  expect(companionSheet(holder(2, 16), 7, "mastiff")).toBeNull();
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    importSubclasses(t.world, [{ name: kennelKeeper.name, text: subclassFile(kennelKeeper) }]);
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const hound = (name = "Mastiff"): number => personId(t.world, `Sam Calloway's ${name}`);
  const vitals = (hpMax: number, initiative: number, ac = 10) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const blow = (name: string) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Slashing" }], rider: "" });
  const people = (level: number): void => {
    const casting = { ability: "wis", level, slots: [4, 3], pact: null, dc: null, attack: null, spells: [{ name: "Hunter's Mark", per: 0, asLevel: 0 }] };
    const character = { cls: "class:ranger", level, species: null, background: null, choices: null, path: { id: kennelKeeper.id, picks: {} } };
    setSheet(t.world, sam(), { scores: { str: 16, dex: 14, con: 14, int: 10, wis: 16, cha: 10 }, proficiency: 3, vitals: vitals(40, 9, 12), attacks: [blow("Axe")], casting, character } as never);
    setSheet(t.world, sarah(), { vitals: vitals(30, 5, 12), attacks: [blow("Staff")] } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [blow("Fists")] } as never);
  };
  const use = (s: number, action: string, more: object = {}): DiceRoll => useFeature(t.world, s, { personId: sam(), action: `own-${action}`, ...more }, quiet);
  /** Sam first with the hound, then Sarah, then Walter. */
  const brawl = async (level: number, which = "mastiff"): Promise<number> => {
    people(level);
    const s = await startStory(t, ["Sarah", "Walter Brask"]);
    use(s, "call", { choice: which });
    fightDo(t.world, s, { do: "start", fighters: [{ personId: sam(), side: "with" }, { personId: sarah(), side: "with" }, { personId: walter(), side: "against" }] }, quiet);
    return s;
  };
  const next = (s: number, n = 1): void => {
    for (let i = 0; i < n; i++) fightDo(t.world, s, { do: "next" }, quiet);
  };
  const hit = (s: number, by: number, at: number, attack: string, more: object = {}): DiceRoll => attackWith(t.world, s, { personId: by, targetId: at, attack, extras: [], ...more }, quiet);
  const hp = (s: number, who: number): number => standingIn(t.world, s, who).standing.hp;
  const left = (s: number, who: number) => turnLeftNow(t.world, s, who)!.left;
  const why = (s: number, id: string): string | undefined => usesView(t.world, s).find((u) => u.personId === sam())?.actions.find((a) => a.id === `own-${id}`)?.why;

  it("is called into the scene as a person with a sheet, and the other one leaves", async () => {
    people(5);
    const s = await startStory(t, ["Sarah", "Walter Brask"]);
    expect(use(s, "call", { choice: "mastiff" }).use).toMatchObject({ action: "own-call" });
    expect(sceneIds(t.world, s)).toContain(hound());
    expect(sheetOf(t.world, hound()).vitals).toMatchObject({ hpMax: 24, ac: 15 });
    expect(() => use(s, "call", { choice: "lurcher" })).toThrow();
    changeHitPoints(t.world, s, { personId: hound(), action: "damage", amount: 5, kind: "Slashing" }, quiet);
    t.play.undo(t.world, s);
    expect(hp(s, hound())).toBe(24);
    // Its numbers follow its holder's level.
    people(9);
    expect(sheetOf(t.world, hound()).vitals).toMatchObject({ hpMax: 40 });
  });

  it("acts in its holder's turn, and strikes for a Bonus Action or for one of their attacks", async () => {
    const s = await brawl(5);
    const fight = fightNow(t.world, s)!;
    expect(fight.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sam Calloway's Mastiff", "Sarah", "Walter Brask"]);
    expect(fight.fighters[1]).toMatchObject({ of: sam(), dice: [], side: "with" });
    expect(fightBlock(fight)).toContain("in the same turn as Sam Calloway");
    // Its attack is the word: it takes the Bonus Action, and nothing of the Attack action.
    hit(s, hound(), walter(), "Jaws");
    expect(hp(s, walter())).toBe(200 - 8);
    expect(left(s, sam())).toMatchObject({ bonus: false, actions: 1, attacked: false });
    expect(left(s, hound())).toMatchObject({ actions: 0, strikes: 0 });
    expect(why(s, "point")).toContain("has done this turn");
    expect(() => hit(s, hound(), walter(), "Jaws")).toThrow();
    hit(s, sam(), walter(), "Axe");
    hit(s, sam(), walter(), "Axe");
    expect(() => hit(s, sam(), walter(), "Axe")).toThrow();
    next(s);
    expect(fightNow(t.world, s)!.turn).toBe(sarah());
    expect(() => hit(s, hound(), walter(), "Jaws")).toThrow();
    next(s, 2);
    // The other way: one attack of two is given up.
    use(s, "point");
    expect(left(s, sam())).toMatchObject({ bonus: true, attacks: 1 });
    hit(s, hound(), walter(), "Jaws");
    hit(s, sam(), walter(), "Axe");
    expect(() => hit(s, sam(), walter(), "Axe")).toThrow();
  });

  it("strikes twice at a word from level 11, and what goes with its attack is once a turn", async () => {
    const s = await brawl(11);
    castSpell(t.world, s, { personId: sam(), spell: "Hunter's Mark", targets: [walter()], slot: 1 }, quiet);
    next(s, 3);
    const one = hit(s, hound(), walter(), "Jaws", { extras: ["own-scent", "own-drag"] });
    expect(one.attack!.extras).toEqual(["own-drag", "own-scent"]);
    expect(one.gives).toMatchObject([{ what: "prone", personId: walter() }]);
    const two = hit(s, hound(), walter(), "Jaws", { extras: ["own-scent", "own-drag"] });
    expect(two.attack!.extras).toBeUndefined();
    expect(two.attack!.because.join(" ")).toContain("once a turn");
    expect(() => hit(s, hound(), walter(), "Jaws")).toThrow();
    next(s, 3);
    // Not against anyone the spell is not on, and never with an attack of theirs.
    expect(hit(s, hound(), sarah(), "Jaws", { extras: ["own-scent"] }).attack!.extras).toBeUndefined();
    expect(hit(s, sam(), walter(), "Axe", { extras: ["own-scent"] }).attack!.extras).toBeUndefined();
  });

  it("does what else it is told: it guards itself, helps, runs and slips away", async () => {
    const s = await brawl(7);
    use(s, "word", { choice: "dodge" });
    expect(stanceNow(t.world, s).guard.has(hound())).toBe(true);
    expect(why(s, "word")).not.toBe("");
    expect(() => use(s, "more", { choice: `help-${walter()}` })).toThrow();
    use(s, "more", { choice: `help-${sarah()}` });
    expect(why(s, "more")).not.toBe("");
    expect(stanceNow(t.world, s).next.get(sarah())).toBe("advantage");
    next(s, 3);
    expect(stanceNow(t.world, s).guard.has(hound())).toBe(false);
    use(s, "word", { choice: "dash" });
    expect(left(s, hound()).dashes).toBe(1);
    use(s, "more", { choice: "disengage" });
    expect(stanceNow(t.world, s).slips.has(hound())).toBe(true);
    // Told nothing, it does no more than guard itself.
    next(s, 3);
    next(s);
    expect(stanceNow(t.world, s).guard.has(hound())).toBe(true);
  });

  it("needs no word to answer with its Reaction, and nobody gets an opening from one that flies past", async () => {
    const s = await brawl(5, "lurcher");
    hit(s, hound("Lurcher"), walter(), "Nip");
    const send = (how = ""): Promise<void> => tellInFight(t.app, t.world, s, { text: `I send the dog behind the cart${how}` }, quiet);
    await send();
    expect(left(s, hound("Lurcher")).feet).toBe(15);
    expect(left(s, sam()).feet).toBe(0);
    expect(stanceNow(t.world, s).places.get(hound("Lurcher"))).toMatchObject({ place: "behind the cart" });
    expect(left(s, walter()).reaction).toBe(true);
    await send();
    await send();
    await send();
    await expect(send()).rejects.toThrow("0 more feet");
    await expect(send(", on guard")).rejects.toThrow("Features");
    next(s, 2);
    // Walter's turn: its own Reaction.
    attackWith(t.world, s, { personId: hound("Lurcher"), targetId: walter(), attack: "Nip" }, { writing: false, chance: "An Opportunity Attack." });
    expect(left(s, hound("Lurcher")).reaction).toBe(false);
    expect(left(s, sam()).reaction).toBe(true);
  });

  it("has a turn of its own when its holder cannot act, and is gone when they die", async () => {
    const s = await brawl(5);
    next(s, 2);
    changeHitPoints(t.world, s, { personId: sam(), action: "damage", amount: 45, kind: "Slashing" }, quiet);
    next(s);
    while (fightNow(t.world, s)!.turn !== hound()) next(s);
    hit(s, hound(), walter(), "Jaws");
    expect(() => hit(s, hound(), walter(), "Jaws")).toThrow();
    next(s);
    expect(fightNow(t.world, s)!.turn).toBe(sarah());
  });

  it("falls at 0 Hit Points, and is brought back with a slot once the fight is over", async () => {
    const s = await brawl(5);
    expect(why(s, "wake")).toContain("longer than a fight");
    changeHitPoints(t.world, s, { personId: hound(), action: "damage", amount: 30, kind: "Slashing" }, quiet);
    expect(standingIn(t.world, s, hound()).standing.state).toBe("dead");
    expect(() => hit(s, hound(), walter(), "Jaws")).toThrow();
    expect(why(s, "word")).toContain("is down");
    next(s);
    fightDo(t.world, s, { do: "end" }, quiet);
    use(s, "wake");
    expect(hp(s, hound())).toBe(24);
    expect(why(s, "wake")).toContain("has not fallen");
    expect(usesNow(t.world, s, sam())).toBeTruthy();
  });

  it("can be held, gets free at a word for a Bonus Action, and takes hold of nobody", async () => {
    const s = await brawl(5);
    const does = (by: number, at: number, what: string): DiceRoll => grab(t.world, s, { personId: by, targetId: at, does: what }, quiet);
    expect(() => does(hound(), walter(), "grapple")).toThrow(/only what Sam Calloway can tell it/);
    next(s, 2);
    bookDice.d20 = () => 2;
    expect(does(walter(), hound(), "grapple").gives).toMatchObject([{ what: "grappled", personId: hound() }]);
    next(s);
    bookDice.d20 = () => 20;
    const free = does(hound(), walter(), "escape");
    expect(free.spends).toMatchObject({ personId: sam(), costs: ["bonus"], to: { personId: hound() } });
    expect(free.lifts).toMatchObject([{ personId: hound() }]);
    expect(left(s, sam())).toMatchObject({ bonus: false, actions: 1 });
    expect(left(s, hound()).actions).toBe(0);
    expect(() => use(s, "send", { choice: "dash" })).toThrow();
  });

  it("gets up as its holder's turn begins, unless it is held down", async () => {
    const s = await brawl(5);
    next(s, 2);
    bookDice.d20 = () => 2;
    grab(t.world, s, { personId: walter(), targetId: hound(), does: "prone" }, quiet);
    expect(stanceNow(t.world, s).prone.has(hound()) || lastingNow(t.world, s).some((g) => g.what === "prone" && g.personId === hound())).toBe(true);
    next(s);
    expect(lastingNow(t.world, s).some((g) => g.what === "prone")).toBe(false);
    expect(left(s, hound()).gotUp).toBe(true);
  });

  it("takes no share of the Experience Points", async () => {
    const s = await brawl(5);
    expect(fightNow(t.world, s)!.fighters).toHaveLength(4);
    expect(experienceView(t.world, s)!.sharers).toBe(2);
  });

  it("goes with its holder when they leave, and is no side of its own", async () => {
    const s = await brawl(5);
    fightDo(t.world, s, { do: "leave", personId: sarah() }, quiet);
    fightDo(t.world, s, { do: "leave", personId: hound() }, quiet);
    fightDo(t.world, s, { do: "join", fighter: { personId: hound(), side: "against", surprised: false } }, quiet);
    expect(fightNow(t.world, s)!.fighters.find((f) => f.personId === hound())).toMatchObject({ of: sam(), side: "with" });
    fightDo(t.world, s, { do: "leave", personId: sam() }, quiet);
    expect(fightNow(t.world, s)).toBeNull();
  });
});

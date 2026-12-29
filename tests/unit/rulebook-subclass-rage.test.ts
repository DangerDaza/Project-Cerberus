// What a world's own subclass does with something its class switches on, for somebody else, and with a pool spent
// several at a time (docs/rulebook.md R68). The subclass here is made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { readSubclass, readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import { planCheck, throwCheck } from "../../src/shared/rulebook-play.ts";
import { ownLeans } from "../../src/shared/rulebook-subplay.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { stormHerder } from "../helpers/subclass.ts";

const wrong = (change: (s: OwnSubclass) => void): string => {
  const s = structuredClone(stormHerder);
  change(s);
  return readSubclass(s).error ?? "nothing was said";
};

describe("a file with what begins with something of the class", () => {
  it("comes back as it went in", () => {
    expect(readSubclassFile(subclassFile(stormHerder))).toEqual({ subclass: stormHerder });
  });

  it("is refused when what it waits for is never begun, or it asks what it cannot", () => {
    expect(wrong((s) => (s.features[0]!.counts![1]!.with = "wild-shape"))).toContain("nothing begins that");
    expect(wrong((s) => delete s.features[0]!.counts![1]!.with)).toContain("comes back when something begins");
    expect(wrong((s) => (s.features[0]!.uses![1]!.not = ["sun"]))).toContain("nothing begins that");
    expect(wrong((s) => (s.features[0]!.whiles![0]!.on = "sun"))).toContain("nothing begins that");
    expect(wrong((s) => (s.features[0]!.uses![0]!.who = "other"))).toContain("happens by itself");
    expect(wrong((s) => delete s.features[0]!.uses![4]!.roll)).toContain("and has none");
    expect(wrong((s) => (s.features[0]!.uses![7]!.cost!.or = { id: "focus", by: 1 }))).toContain('nothing called "focus" is counted');
    expect(wrong((s) => delete s.features[0]!.uses![9]!.answers)).toContain("blow that has just landed");
    expect(wrong((s) => (s.features[0]!.hits![1]!.props = ["Sharp"]))).toContain("should be one of Heavy, Versatile");
    expect(wrong((s) => delete s.features[0]!.uses![10]!.on)).toContain("does not say of what");
    expect(wrong((s) => ((s.features[0]!.uses![10] as { away: string }).away = "home"))).toContain("should be one of self, target, drawn");
    expect(wrong((s) => delete s.features[0]!.leans![0]!.better)).toContain("not what happens to them");
    expect(wrong((s) => (s.features[0]!.leans![1]!.against = ["charmed"]))).toContain("only a saving throw is made against something");
    expect(wrong((s) => (s.features[0]!.leans![2]!.on = "sun"))).toContain("nothing begins that");
  });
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
    importSubclasses(t.world, [{ name: "a", text: subclassFile(stormHerder) }]);
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const scores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, initiative: number, ac = 10) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const blow = (name: string, sides: number) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides, plus: 3, kind: "Slashing" }], rider: "" });
  const herder = (level = 3): void => {
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: vitals(40, 9), attacks: [blow("Greataxe", 12), blow("Handaxe", 6)], character: { cls: "class:barbarian", level, species: null, background: null, choices: null, path: { id: "storm-herder", picks: {} } } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(8, 5), attacks: [blow("Staff", 6)] } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [blow("Fists", 4)] } as never);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const said = (storyId: number, back = 1): string => state(storyId).messages.at(-back)!.text;
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    return storyId;
  };
  const next = (storyId: number, times = 1): void => {
    for (let i = 0; i < times; i++) fightDo(t.world, storyId, { do: "next" }, { writing: false });
  };
  const hit = (storyId: number, by: number, at: number, attack: string, extras: string[] = []): AttackRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, extras }, { writing: false }).attack!;
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false });
  const standing = (storyId: number, who: number) => standingIn(t.world, storyId, who).standing;
  const spent = (storyId: number, id: string): number => usesNow(t.world, storyId, sam())!.state.spent[id] ?? 0;

  it("begins by itself with the Rage, with a line of its own, and is not there to press", async () => {
    herder(5);
    const storyId = await brawl();
    expect(usesView(t.world, storyId)[0]!.actions.map((a) => a.id)).not.toContain("own-shelter");
    expect(() => use(storyId, "own-shelter")).toThrow("not something their class");
    use(storyId, "rage");
    expect(standing(storyId, sam()).temp).toBe(5);
    expect(said(storyId)).toContain("Sam Calloway is sheltered by the storm.");
  });

  it("gives one of several for as long as the Rage lasts, and no second", async () => {
    herder();
    const storyId = await brawl();
    expect(() => use(storyId, "own-fog")).toThrow();
    use(storyId, "rage");
    use(storyId, "own-fog");
    expect(vitalsNow(t.world, storyId, sam()).resist).toEqual(["Cold", "Fire", "Bludgeoning", "Piercing", "Slashing"]);
    expect(() => use(storyId, "own-wind")).toThrow();
    use(storyId, "rage-end");
    expect(vitalsNow(t.world, storyId, sam()).resist).toEqual([]);
  });

  it("holds what is simply so while the Rage lasts, from the level that brings it", async () => {
    herder(5);
    const storyId = await brawl();
    use(storyId, "rage");
    const slow = vitalsNow(t.world, storyId, sam()).speed;
    herder(6);
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(slow + 10);
    use(storyId, "rage-end");
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(slow);
  });

  it("has once in a Rage again with the next one", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "rage");
    const save = (): void => {
      bookDice.d20 = () => 3;
      expect(rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", skill: "", dc: 12 }, { writing: false }).check!.success).toBe(false);
      bookDice.d20 = () => 10;
    };
    save();
    const offer = mendView(t.world, storyId)[0]!;
    expect(offer).toMatchObject({ how: "own-stubborn", personId: sam() });
    mendRoll(t.world, storyId, { ...offer }, { writing: false });
    expect(t.play.getState(t.world, storyId).messages.at(-1)!.dice!.mended).toMatchObject({ plus: 2, anew: true, made: true });
    expect(spent(storyId, "own-gale")).toBe(1);
    save();
    expect(mendView(t.world, storyId)).toEqual([]);
    use(storyId, "rage-end");
    next(storyId, 3);
    use(storyId, "rage");
    expect(spent(storyId, "own-gale")).toBe(0);
  });

  it("spends several of a pool at once, and no more than are left", async () => {
    herder();
    const storyId = await brawl();
    next(storyId, 2);
    bookDice.d20 = () => 19;
    for (let i = 0; i < 4; i++) {
      hit(storyId, walter(), sam(), "Fists");
      next(storyId, 3);
    }
    next(storyId);
    expect(standing(storyId, sam()).hp).toBe(12);
    const made = use(storyId, "own-mend", { amount: 3 });
    expect(made.use!.dice).toEqual([4, 4, 4]);
    expect(standing(storyId, sam()).hp).toBe(24);
    expect(spent(storyId, "own-crooks")).toBe(3);
    next(storyId, 3);
    expect(() => use(storyId, "own-mend", { amount: 2 })).toThrow("from 1 to 1");
  });

  it("is paid for another way when the first is gone", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "own-calm");
    next(storyId, 3);
    expect(usesView(t.world, storyId)[0]!.actions.find((a) => a.id === "own-calm")!.says).toContain("It takes 1 rage now.");
    use(storyId, "own-calm");
    expect([spent(storyId, "own-calm"), spent(storyId, "rage")]).toEqual([1, 1]);
  });

  it("is once a turn, and only in their own", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "rage");
    use(storyId, "own-gust", { target: sarah() });
    expect(standing(storyId, sarah()).temp).toBe(8);
    expect(() => use(storyId, "own-gust", { target: sarah() })).toThrow("once a turn");
    next(storyId);
    expect(() => use(storyId, "own-gust", { target: sarah() })).toThrow("their own turn");
  });

  it("answers a blow to somebody else, and asks only for whoever was hurt", async () => {
    herder();
    const storyId = await brawl();
    expect(() => use(storyId, "own-shield", { target: sarah() })).toThrow("Nobody it could be used on");
    next(storyId, 2);
    bookDice.d20 = () => 15;
    hit(storyId, walter(), sarah(), "Fists");
    expect(standing(storyId, sarah()).hp).toBe(1);
    expect(usesView(t.world, storyId)[0]!.actions.find((a) => a.id === "own-shield")!.asks).toEqual([{ kind: "target", label: "Who it is used on", self: false, others: true, only: [sarah()] }]);
    expect(() => use(storyId, "own-shield", { target: walter() })).toThrow("Nothing of that kind has just hurt Walter Brask.");
    use(storyId, "own-shield", { target: sarah() });
    expect(standing(storyId, sarah()).hp).toBe(5);
    expect(() => use(storyId, "own-shield", { target: sarah() })).toThrow();
  });

  it("keeps somebody a blow brought down on their feet", async () => {
    herder(6);
    const storyId = await brawl();
    next(storyId, 2);
    bookDice.d20 = () => 20;
    hit(storyId, walter(), sarah(), "Fists");
    expect(standing(storyId, sarah()).state).not.toBe("up");
    use(storyId, "own-hold-up", { target: sarah() });
    expect(standing(storyId, sarah())).toMatchObject({ state: "up", hp: 6 });
  });

  it("goes with the first hit of a turn, and only while raging", async () => {
    herder(5);
    const storyId = await brawl();
    expect(hit(storyId, sam(), walter(), "Handaxe", ["own-thunder"]).damage).toHaveLength(1);
    use(storyId, "rage");
    const made = hit(storyId, sam(), walter(), "Handaxe", ["own-thunder"]);
    expect(made.damage.at(-1)).toMatchObject({ kind: "Thunder", plus: 2, sides: 6 });
  });

  it("goes only with a weapon of the right kind", async () => {
    herder(5);
    const storyId = await brawl();
    expect(hit(storyId, sam(), walter(), "Handaxe", ["own-shove"]).because).toContain("Shove was left out: it does not go with this attack.");
    hit(storyId, sam(), walter(), "Greataxe", ["own-shove"]);
    expect(state(storyId).messages.at(-1)!.dice!.gives).toMatchObject([{ what: "prone", personId: walter() }]);
  });

  it("helps a friend against an enemy beside them", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "rage");
    use(storyId, "own-wind");
    next(storyId);
    expect(hit(storyId, sarah(), walter(), "Staff").mode).toBe("normal");
    next(storyId, 2);
    hit(storyId, sam(), walter(), "Handaxe");
    next(storyId);
    const made = hit(storyId, sarah(), walter(), "Staff");
    expect(made.mode).toBe("advantage");
    expect(made.because).toContain("Wind: Advantage against Walter Brask, who is beside Sam Calloway.");
  });

  it("keeps an enemy beside them from striking anybody else well", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "rage");
    use(storyId, "own-wall");
    hit(storyId, sam(), walter(), "Handaxe");
    next(storyId, 2);
    expect(hit(storyId, walter(), sarah(), "Fists").mode).toBe("disadvantage");
    next(storyId, 3);
    expect(hit(storyId, walter(), sam(), "Fists").mode).toBe("normal");
  });

  it("takes somebody away from beside another, and a failed saving throw brings them there", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "rage");
    use(storyId, "own-wall");
    hit(storyId, sam(), walter(), "Handaxe", ["own-blast"]);
    expect(said(storyId)).toContain("Walter Brask is blown away from Sam Calloway.");
    next(storyId, 2);
    expect(hit(storyId, walter(), sarah(), "Fists").mode).toBe("normal");
    bookDice.d20 = () => 19;
    expect(use(storyId, "own-snatch", { target: walter() }).away).toBeUndefined();
    next(storyId, 3);
    bookDice.d20 = () => 2;
    expect(use(storyId, "own-snatch", { target: walter() }).away).toEqual([{ personId: walter(), near: sam() }]);
    expect(hit(storyId, walter(), sarah(), "Fists").mode).toBe("disadvantage");
  });

  it("goes only with the turn the Rage began in", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "rage");
    expect(use(storyId, "own-leap").away).toEqual([{ personId: sam() }]);
    expect(() => use(storyId, "own-leap")).toThrow("once a turn");
    next(storyId, 3);
    expect(() => use(storyId, "own-leap")).toThrow("that is over");
  });

  it("helps the rolls it names, and no others", async () => {
    herder();
    const storyId = await brawl();
    const roll = (more: Record<string, unknown>) => rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", dc: 12, ...more }, { writing: false }).check!;
    expect(roll({ against: ["frightened"] })).toMatchObject({ mode: "advantage" });
    expect(roll({ against: ["frightened"] }).because).toContain("Weather Sense: Advantage.");
    expect(roll({ against: ["charmed"] }).mode).toBe("normal");
    expect(roll({ kind: "check", skill: "survival" }).because).toContain("Weather Sense: +1.");
    expect(roll({ kind: "check", skill: "insight" }).because).not.toContain("Weather Sense: +1.");
  });

  it("counts a low die as more, only for what it is said of and while it is on", () => {
    herder();
    const cls = { cls: "class:barbarian", level: 3, scores, proficiency: 2, own: stormHerder, picks: {} } as unknown as Parameters<typeof ownLeans>[0];
    const at = { kind: "save", ability: "con", holds: true } as const;
    expect(ownLeans(cls, [], at).floor).toBeUndefined();
    const lean = ownLeans(cls, ["rage"], at);
    expect(lean.floor).toEqual({ at: 11, name: "Weather Sense" });
    expect(ownLeans(cls, ["rage"], { kind: "save", ability: "con" }).floor).toBeUndefined();
    const plan = planCheck(sheetOf(t.world, sam()), [], { kind: "save", ability: "con", skill: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, lean });
    expect(throwCheck(plan, 13, () => 2)).toMatchObject({ used: 11, success: true, notes: ["Weather Sense: the 2 on the die counts as 11."] });
  });

  it("gives everybody named Advantage on attacks and saving throws until its next turn begins", async () => {
    herder();
    const storyId = await brawl();
    use(storyId, "own-rally", { targets: [sarah(), walter()] });
    // Sworn against as well, so its own attacks at them have Advantage for the whole fight.
    expect(hit(storyId, sam(), walter(), "Handaxe").mode).toBe("advantage");
    next(storyId);
    expect(hit(storyId, sarah(), walter(), "Staff").mode).toBe("advantage");
    const save = () => rollCheckNow(t.world, storyId, { personId: sarah(), kind: "save", ability: "wis", dc: 12 }, { writing: false }).check!;
    expect(save().because).toContain("Rally: Advantage.");
    next(storyId, 2);
    expect(save().mode).toBe("normal");
    expect(hit(storyId, sam(), walter(), "Handaxe").mode).toBe("advantage");
    next(storyId);
    expect(hit(storyId, sarah(), walter(), "Staff").mode).toBe("normal");
  });
});

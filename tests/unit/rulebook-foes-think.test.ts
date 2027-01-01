// What an enemy does with a turn of its own (docs/rulebook.md R210): each after its nature, and none of them a fool.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { getSetting, setSetting } from "../../src/server/rulebook/light.ts";
import { hasEnough, mayRun, natureOf, seenHp } from "../../src/shared/rulebook-nature.ts";
import { HIDE, HIDE_ID } from "../../src/shared/rulebook-hide.ts";
import { BOOK_CONDITIONS, plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
const scores = (int: number): Sheet["scores"] => ({ str: 14, dex: 12, con: 12, int, wis: 10, cha: 8 });
const WOLF = { scores: scores(3), kind: "Beast", challenge: { rating: "1/4", xp: 50 }, vitals: vitals(40), attacks: [blow("Bite", 6, "Piercing")] };
const ZOMBIE = { ...WOLF, kind: "Undead", attacks: [blow("Slam", 6, "Bludgeoning")] };
const BANDIT = { ...WOLF, kind: "Humanoid", scores: scores(10), attacks: [blow("Scimitar", 6)] };
const MAGE = { ...WOLF, kind: "Humanoid", scores: scores(17), attacks: [blow("Dagger", 4, "Piercing")] };

let f: SpellFight;
beforeEach(() => void (f = spellFight([])));
afterEach(() => f.done());

const hurt = (who: number, amount: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount }, quiet);
/** Walter Brask's turn, played by the app, and the lines that came of it. */
const turn = (): { text: string; dice: DiceRoll }[] => {
  f.until(f.walter);
  const before = f.lines().length;
  f.play();
  return f.lines().slice(before);
};
const struck = (lines: { dice: DiceRoll }[]): number[] => lines.flatMap((l) => (l.dice.attack?.personId === f.walter ? [l.dice.attack.targetId] : []));
const why = (lines: { dice: DiceRoll }[]): string[] => lines.flatMap((l) => (l.dice.tell?.thinks ? [l.dice.tell.says] : []));
const isIn = (who: number): boolean => fightNow(f.t.world, f.storyId)?.fighters.some((x) => x.personId === who) === true;

describe("their nature", () => {
  const of = (kind: string | undefined, int: number): string => natureOf({ ...plainSheet(), scores: scores(int), ...(kind ? { kind: kind as never, challenge: { rating: "1", xp: 200 } as never } : {}) });
  it("is read off what they are and how clever they are", () => {
    expect([of("Undead", 3), of("Ooze", 1), of("Construct", 6)]).toEqual(["mindless", "mindless", "mindless"]);
    expect([of("Beast", 3), of("Beast", 8), of("Monstrosity", 3)]).toEqual(["beast", "beast", "beast"]);
    expect([of("Humanoid", 5), of("Giant", 5), of(undefined, 10), of("Undead", 11)]).toEqual(["plain", "plain", "plain", "plain"]);
    expect([of("Humanoid", 17), of("Undead", 18), of("Dragon", 16)]).toEqual(["clever", "clever", "clever"]);
  });
  it("says who would never run", () => {
    const sheet = (kind: string, more: object = {}): Sheet => ({ ...plainSheet(), kind: kind as never, ...more });
    expect(mayRun(sheet("Undead"))).toBe(false);
    expect(mayRun(sheet("Construct"))).toBe(false);
    expect(mayRun(sheet("Beast"))).toBe(true);
    expect(mayRun(plainSheet())).toBe(true);
  });
  it("says when they have had enough", () => {
    const now = { hp: 10, max: 40, came: 4, stand: 2, against: 3 };
    expect(hasEnough("plain", now)).toBe(true);
    expect(hasEnough("plain", { ...now, stand: 3 })).toBe(false);
    expect(hasEnough("plain", { ...now, hp: 21 })).toBe(false);
    expect(hasEnough("clever", { ...now, against: 1 })).toBe(false);
    expect(hasEnough("plain", { ...now, came: 1, stand: 1 })).toBe(false);
    expect(hasEnough("beast", { ...now, came: 1, stand: 1 })).toBe(true);
    expect(hasEnough("beast", { ...now, hp: 11 })).toBe(false);
    expect(hasEnough("mindless", now)).toBe(false);
  });
  it("sees that somebody is Bloodied, and no number", () => {
    expect(seenHp(39, 40)).toBe(seenHp(21, 40));
    expect(seenHp(20, 40)).toBe(seenHp(1, 40));
    expect(seenHp(20, 40)).toBeLessThan(seenHp(21, 40));
    expect(seenHp(0, 40)).toBe(0);
  });
});

describe("whoever is Stunned", () => {
  it("neither goes on guard nor runs, though they have had enough", async () => {
    f.sheet("walter", WOLF);
    await f.begin();
    hurt(f.walter, 35);
    f.until(f.walter);
    const card = BOOK_CONDITIONS.find((c) => c.name === "Stunned")!;
    giveCondition(f.t.world, { ...card, cause: "", target: "", how: "", strength: 2, seen: "open" }, { personId: f.walter, origin: "player", since: "" });
    const lines = turn();
    expect(lines.map((l) => l.text).join(" ")).toContain("Walter Brask cannot attack this turn.");
    expect([why(lines), struck(lines), lines.filter((l) => l.dice.tell?.guard)]).toEqual([[], [], []]);
    expect(isIn(f.walter)).toBe(true);
  });
});

describe("a beast", () => {
  beforeEach(() => f.sheet("walter", WOLF));
  it("stays with whoever struck at it last, though somebody else is nearly down", async () => {
    await f.begin();
    hurt(f.sam, 40);
    f.until(f.sarah);
    f.hit(f.sarah, f.walter);
    expect(new Set(struck(turn()))).toEqual(new Set([f.sarah]));
  });
  it("does not let go of whom it holds", async () => {
    await f.begin();
    const gives = [{ what: "grappled" as const, personId: f.sam, who: "Sam Calloway", by: f.walter, source: "Grapple", until: "fight" as const, bound: true, escape: 12 }];
    f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Walter Brask has hold of Sam Calloway.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives } as DiceRoll });
    f.until(f.sarah);
    f.hit(f.sarah, f.walter);
    hurt(f.walter, 30);
    const lines = turn();
    expect(new Set(struck(lines))).toEqual(new Set([f.sam]));
    expect(isIn(f.walter)).toBe(true);
  });
  it("runs once it is badly hurt, and says why", async () => {
    await f.begin();
    hurt(f.walter, 29);
    expect(struck(turn()).length).toBeGreaterThan(0);
    f.until(f.sam);
    hurt(f.walter, 1);
    const lines = turn();
    expect(why(lines)).toEqual(["Walter Brask has had enough, and runs."]);
    expect(struck(lines)).toEqual([]);
    expect(isIn(f.walter)).toBe(false);
  });
});

describe("a thing without a mind", () => {
  it("never runs, and explains nothing", async () => {
    f.sheet("walter", ZOMBIE);
    await f.begin();
    hurt(f.walter, 39);
    const lines = turn();
    expect(struck(lines).length).toBeGreaterThan(0);
    expect(why(lines)).toEqual([]);
  });
});

describe("somebody who thinks", () => {
  it("goes for whoever is badly hurt, and says so without a number", async () => {
    f.sheet("walter", MAGE);
    f.sheet("sarah", { vitals: vitals(14) });
    await f.begin();
    hurt(f.sarah, 10);
    const lines = turn();
    expect(struck(lines)[0]).toBe(f.sarah);
    expect(why(lines)).toEqual(["Walter Brask goes for Sarah, who is badly hurt already."]);
  });
  it("leaves whoever is down alone", async () => {
    f.sheet("walter", MAGE);
    f.sheet("sarah", { vitals: vitals(20, { deathSaves: true }) });
    await f.begin();
    hurt(f.sarah, 20);
    expect(struck(turn())).not.toContain(f.sarah);
  });
  it("gives no reason where there is none to give", async () => {
    f.sheet("walter", BANDIT);
    await f.begin();
    const lines = turn();
    expect(struck(lines).length).toBeGreaterThan(0);
    expect(why(lines)).toEqual([]);
  });
  it("came alone, and stands to the end", async () => {
    f.sheet("walter", BANDIT);
    await f.begin();
    hurt(f.walter, 38);
    turn();
    expect(isIn(f.walter)).toBe(true);
  });
});

describe("somebody hidden", () => {
  /** The line of a Hide action that came to 17. */
  const hide = (who: number): void => {
    const use = { personId: who, who: "", what: HIDE, action: HIDE_ID, name: HIDE, spent: [], notes: [], saves: [{ personId: who, who: "", ability: "dex", skill: "stealth", dc: 15, mode: "normal", dice: [17], kept: 17, bonus: 0, parts: [], success: true }] };
    f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Out of sight.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use } as unknown as DiceRoll });
  };
  it("is passed over while somebody in sight is left", async () => {
    f.sheet("walter", MAGE);
    await f.begin();
    hide(f.sam);
    expect(new Set(struck(turn()))).toEqual(new Set([f.sarah]));
  });
  it.each([false, true])("is looked for when nobody else is left (the plain rules: %s)", async (foesPlain) => {
    setSetting(f.t.world, { foesPlain });
    // Two left to come at him: what his own side gains by finding her is his own blows alone, so his must be worth it.
    f.sheet("walter", { ...MAGE, scores: { ...MAGE.scores, wis: 30 }, attacks: [{ ...blow("Dagger", 4, "Piercing"), bonus: 3 }] });
    await f.begin();
    hide(f.sam);
    hide(f.sarah);
    const lines = turn();
    expect(lines.some((l) => l.dice.use?.action === "search")).toBe(true);
    expect(struck(lines)).toEqual([]);
    if (!foesPlain) expect(why(lines)[0]).toMatch(/has lost sight of .*, and looks for them\.$/);
  });
});

describe("in the world", () => {
  it("can be switched off: then they turn on whoever struck last, and never run", async () => {
    f.sheet("walter", WOLF);
    expect(getSetting(f.t.world).foesPlain).toBeUndefined();
    expect(setSetting(f.t.world, { foesPlain: true }).foesPlain).toBe(true);
    await f.begin();
    hurt(f.walter, 39);
    const lines = turn();
    expect(why(lines)).toEqual([]);
    expect(isIn(f.walter)).toBe(true);
    expect(setSetting(f.t.world, { mode: "full" }).foesPlain).toBe(true);
    expect(setSetting(f.t.world, { foesPlain: false }).foesPlain).toBeUndefined();
  });
  it("Take it back goes to what the player did, not to what an enemy thought of", async () => {
    f.sheet("walter", MAGE);
    f.sheet("sarah", { vitals: vitals(14) });
    await f.begin();
    hurt(f.sarah, 10);
    f.until(f.sarah);
    f.hit(f.sarah, f.walter);
    f.until(f.walter);
    const mine = f.lines().length;
    f.play();
    const came = f.lines().length - mine;
    expect(linesToTakeBack(f.t.world, f.storyId)).toBeGreaterThan(came);
    f.takeBack();
    expect(fightNow(f.t.world, f.storyId)?.turn).toBe(f.sarah);
  });
});

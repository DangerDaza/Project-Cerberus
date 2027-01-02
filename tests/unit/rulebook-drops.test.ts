// What somebody holds and lets fall, and the Fear that has them do it and run (docs/rulebook.md R280).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { FEET_TO_PICK, lostWhy, wieldedNow } from "../../src/shared/rulebook-drops.ts";
import { coverOf, feetApart, type Stand } from "../../src/shared/rulebook-map.ts";
import { boardNow, mapView } from "../../src/server/rulebook/board.ts";
import { setGoods } from "../../src/server/rulebook/goods.ts";
import { carriedId } from "../../src/shared/rulebook-carried.ts";
import { usesView, useFeature } from "../../src/server/rulebook/uses.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;
const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const at = (who: number): Stand => standOf(boardNow(f.t.world, f.storyId)!, who)!;
const texts = (): string => f.lines().map((l) => l.text).join("\n");
const fell = (who: number) => lastingNow(f.t.world, f.storyId).filter((g) => g.what === "dropped" && g.personId === who);
const said = (from: number): string => f.lines().slice(from).map((l) => l.text).join("\n");

beforeEach(() => {
  f = spellFight(["Fear", "Command", "Calm Emotions", "Sleep"]);
});
afterEach(() => f.done());

describe("the book's words", () => {
  it("are what the app goes by", () => {
    const fear = spellSays("fear");
    expect(fear).toContain("Each creature in a 30-foot Cone must succeed on a Wisdom saving throw or drop whatever it is holding and have the Frightened condition for the duration.");
    expect(fear).toContain("A Frightened creature takes the Dash action and moves away from you by the safest route on each of its turns unless there is nowhere to move.");
    expect(fear).toContain("If the creature ends its turn in a space where it doesn't have line of sight to you, the creature makes a Wisdom saving throw. On a successful save, the spell ends on that creature.");
    expect(spellSays("command")).toContain("The target drops whatever it is holding and then ends its turn.");
    expect(spellSays("eyebite")).toContain("by the safest and shortest route available");
  });
  it("what is in hand is what they last struck with, two Light weapons together", () => {
    const has = ["Longsword", "Shortsword", "Dagger", "Claw"].map((name) => ({ name }));
    expect(wieldedNow(has, [])).toEqual(["Longsword"]);
    expect(wieldedNow(has, ["Shortsword"])).toEqual(["Shortsword"]);
    expect(wieldedNow(has, ["Dagger", "Longsword", "Shortsword"])).toEqual(["Dagger", "Shortsword"]);
    expect(wieldedNow(has, ["Claw", "Longsword"])).toEqual(["Longsword"]);
    expect(wieldedNow(has, [], ["Longsword"])).toEqual(["Shortsword"]);
    expect(wieldedNow([{ name: "Claw" }, { name: "Unarmed Strike" }], ["Claw"])).toEqual([]);
  });
  it("says how far off it lies", () => {
    const g = { what: "dropped", personId: 1, who: "Bo", by: 2, source: "Fear", until: "fight", word: "Longsword", lies: { x: 1, y: 1 } } as const;
    expect(FEET_TO_PICK).toBe(5);
    expect(lostWhy([g], 1, { name: "Longsword" }, { personId: 1, x: 2, y: 2, size: "medium" })).toBe("");
    expect(lostWhy([g], 1, { name: "Longsword" }, { personId: 1, x: 2, y: 2, size: "medium" }, false)).toMatch(/lies on the ground/);
    expect(lostWhy([g], 1, { name: "Longsword" }, { personId: 1, x: 5, y: 1, size: "medium" })).toBe("Bo let go of their Longsword, and it lies 20 feet away.");
    expect(lostWhy([g], 1, { name: "Dagger" }, { personId: 1, x: 5, y: 1, size: "medium" })).toBe("");
    expect(lostWhy([g], 1, { name: "Longsword" }, undefined)).toBe("");
  });
});

/** Walter Brask with a longsword and a dagger, 20 feet from Sam, in the open. */
async function afraid(more: Record<string, unknown> = {}, ground = "open"): Promise<void> {
  f.sheet("walter", { scores: plain, attacks: [blow("Longsword"), blow("Dagger", 4, "Piercing")], vitals: vitals(200), ...more });
  await f.begin(ground);
  if (ground !== "open") return;
  f.put(f.sam, 2, 9);
  f.put(f.sarah, 1, 9);
  f.put(f.walter, 6, 9);
  f.cast("Fear", [f.walter], { area: { x: 6.5, y: 9.5 } });
}

describe("Fear", () => {
  it("has them drop what they fight with, where they stand", async () => {
    await afraid();
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["frightened", "panicked", "dropped"]));
    expect(fell(f.walter)).toMatchObject([{ word: "Longsword", source: "Dropped", lies: { x: 6, y: 9 } }]);
    expect(f.last().text).toContain("Walter Brask drops their Longsword.");
    expect(mapView(f.t.world, f.storyId)?.fallen).toEqual([{ x: 6, y: 9, who: "Walter Brask", name: "Longsword" }]);
  });
  it("has them run with the Dash action in each of their turns, and do nothing else", async () => {
    await afraid();
    f.until(f.walter);
    const was = feetApart(at(f.walter), at(f.sam));
    const hurt = f.hp(f.sam) + f.hp(f.sarah);
    f.play();
    expect(feetApart(at(f.walter), at(f.sam))).toBeGreaterThanOrEqual(was + 40);
    expect(f.hp(f.sam) + f.hp(f.sarah)).toBe(hurt);
    expect(texts()).toContain("Walter Brask is panicked, and can only run.");
    // In the open they are still in plain sight, and no saving throw is asked for.
    expect(f.whats(f.walter)).toContain("frightened");
    expect(texts().match(/Saving throw for Walter Brask/g)).toHaveLength(1);
  });
  it("leaves somebody who runs their Bonus Action", async () => {
    f.sheet("walter", { scores: plain, attacks: [blow("Claw")], vitals: vitals(200), casting: { ability: "cha", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: 15, attack: null, spells: [{ name: "Fear", per: 0, asLevel: 0 }] } });
    await f.begin("open");
    f.put(f.walter, 2, 9);
    f.put(f.sam, 6, 9);
    f.put(f.sarah, 1, 2);
    f.until(f.walter);
    f.cast("Fear", [f.sam], { area: { x: 6.5, y: 9.5 } }, f.walter);
    f.until(f.sam);
    expect(f.left(f.sam)).toMatchObject({ actions: 0, bonus: true, still: true });
    expect(() => f.cast("Command", [f.walter], { choice: "Halt" })).toThrow("Fear: nothing else fits in this turn but a Bonus Action and a Reaction. They go away from the caster as far as they can, with the Dash action.");
    const was = feetApart(at(f.sam), at(f.walter));
    f.next();
    expect(feetApart(at(f.sam), at(f.walter))).toBeGreaterThan(was + 20);
  });
  it("leaves claws and fists alone, and takes a torch out of a hand", async () => {
    f.sheet("walter", { scores: plain, attacks: [blow("Claw")], vitals: vitals(200) });
    setGoods(f.t.world, f.walter, "Torch x2\nTinderbox");
    await f.begin("open", "dark");
    f.put(f.sam, 2, 9);
    f.put(f.walter, 6, 9);
    f.until(f.walter);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: carriedId("Torch") }, quiet);
    f.until(f.sam);
    f.cast("Fear", [f.walter], { area: { x: 6.5, y: 9.5 } });
    expect(fell(f.walter)).toEqual([]);
    expect(f.last().text).toContain("Walter Brask drops their lit torch.");
    expect(f.held(f.walter).find((g) => g.what === "glows")).toMatchObject({ word: "down", lies: { x: 6, y: 9 } });
  });
  it("asks the saving throw again only as a turn ends out of sight, and a success ends it", async () => {
    await afraid({}, "cave");
    const ground = boardNow(f.t.world, f.storyId)!.ground;
    const all = ground.rows.flatMap((row, y) => [...row].map((_, x) => ({ x, y })));
    const pair = all.flatMap((s) => all.map((w) => ({ s, w }))).find(({ s, w }) => ground.rows[s.y]![s.x] === "." && ground.rows[w.y]![w.x] === "." && coverOf(ground, { ...s, size: "medium" }, { ...w, size: "medium" }) === "total")!;
    const open = all.find((w) => ground.rows[w.y]![w.x] === "." && feetApart({ ...pair.s, size: "medium" }, { ...w, size: "medium" }) === 15 && coverOf(ground, { ...pair.s, size: "medium" }, { ...w, size: "medium" }) === "none")!;
    f.put(f.sam, pair.s.x, pair.s.y);
    f.put(f.walter, open.x, open.y);
    f.cast("Fear", [f.walter], { area: { x: open.x + 0.5, y: open.y + 0.5 } });
    f.until(f.walter);
    const from = f.lines().length;
    f.play();
    // They ran behind the rocks, and a 10 is no 11.
    expect(coverOf(ground, at(f.walter), at(f.sam))).toBe("total");
    expect(said(from)).toContain("Saving throw for Walter Brask, Wisdom, against: Fear. Difficulty: 11. d20 rolled 10, total 10. Failed.");
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["frightened", "panicked"]));
    f.until(f.walter);
    f.d20s(11);
    f.play();
    expect(f.whats(f.walter)).toEqual(["dropped"]);
  });
});

describe("a weapon on the ground", () => {
  it("is out of reach until they go back for it, and an attack with it picks it up", async () => {
    await afraid();
    // The spell is over, and the sword still lies there.
    f.next();
    f.until(f.sam);
    f.put(f.walter, 12, 9);
    f.cast("Calm Emotions", [f.sarah], { choice: "Calm", area: { x: 1.5, y: 9.5 } });
    expect(f.whats(f.walter)).toEqual(["dropped"]);
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sarah, "Longsword")).toThrow(/let go of their Longsword, and it lies 30 feet away/);
    f.play();
    expect(texts()).toContain("Walter Brask goes back for their Longsword.");
  });
  it("is picked up for nothing by whoever stands beside it, and Undo lays it down again", async () => {
    f.sheet("sam", { scores: plain, attacks: [blow("Longsword")], vitals: vitals(60) });
    f.sheet("walter", { scores: plain, attacks: [blow("Longsword")], vitals: vitals(200), casting: { ability: "cha", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: 15, attack: null, spells: [{ name: "Command", per: 0, asLevel: 0 }] } });
    await f.begin("open");
    f.until(f.walter);
    f.cast("Command", [f.sam], { choice: "Drop" }, f.walter);
    f.until(f.sam);
    f.next();
    expect(texts()).toContain("drop what they hold: it is on the ground, and the turn ends. Sam Calloway drops their Longsword.");
    expect(fell(f.sam)).toMatchObject([{ word: "Longsword" }]);
    f.until(f.sam);
    const view = usesView(f.t.world, f.storyId).find((u) => u.personId === f.sam)!;
    expect(view.actions.find((a) => a.name === "Pick up the Longsword")).toMatchObject({ takes: "free" });
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: view.actions.find((a) => a.name === "Pick up the Longsword")!.id }, quiet);
    expect(fell(f.sam)).toEqual([]);
    f.takeBack();
    expect(fell(f.sam)).toHaveLength(1);
    f.put(f.sam, 10, 10);
    f.put(f.walter, 11, 10);
    expect(fightNow(f.t.world, f.storyId)?.turn).toBe(f.sam);
  });
});

describe("whoever falls Unconscious", () => {
  const armed = (more: Record<string, unknown> = {}) => ({ scores: plain, attacks: [blow("Longsword"), blow("Javelin", 6, "Piercing")], vitals: vitals(60, { deathSaves: true }), ...more });
  const hurt = (who: number, amount: number, more: Record<string, unknown> = {}) => changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind: "Cold", ...more }, quiet);
  const heal = (who: number) => changeHitPoints(f.t.world, f.storyId, { personId: who, action: "heal", amount: 9 }, quiet);

  it("drops whatever they hold, as the book says", () => {
    const words = JSON.stringify(srd().section("rules-glossary/rules-definitions/unconscious-condition")!.section.blocks).replace(/\u2019/g, "'");
    expect(words).toContain("You have the Incapacitated and Prone conditions, and you drop whatever you're holding.");
  });
  it("has nothing in hand until a turn of their own, in which an attack picks it up", async () => {
    f.sheet("sarah", armed());
    await f.begin("open");
    f.put(f.sarah, 3, 9);
    f.put(f.walter, 4, 9);
    hurt(f.sarah, 60);
    expect(f.last().text).toContain("Sarah drops their Longsword.");
    expect(fell(f.sarah)).toMatchObject([{ word: "Longsword", lies: { x: 3, y: 9 } }]);
    heal(f.sarah);
    expect(() => f.hit(f.sarah, f.walter, "Longsword")).toThrow("lies on the ground");
    f.until(f.sarah);
    f.hit(f.sarah, f.walter, "Longsword");
    expect(JSON.stringify(f.last().dice)).toContain("Sarah picks up their Longsword again.");
    expect(fell(f.sarah)).toEqual([]);
  });
  it("drops once: with empty hands there is nothing more to let go of", async () => {
    f.sheet("sarah", armed());
    await f.begin("open");
    hurt(f.sarah, 60);
    heal(f.sarah);
    hurt(f.sarah, 60);
    expect(fell(f.sarah)).toHaveLength(1);
    // Who took the other weapon in hand meanwhile lets go of that.
    heal(f.sarah);
    f.until(f.sarah);
    f.put(f.walter, at(f.sarah).x + 1, at(f.sarah).y);
    f.hit(f.sarah, f.walter, "Javelin");
    hurt(f.sarah, 60);
    expect(fell(f.sarah).map((g) => g.word)).toEqual(["Longsword", "Javelin"]);
  });
  it("is the same when they are knocked out, and not when they are dead", async () => {
    f.sheet("walter", armed({ vitals: vitals(20) }));
    await f.begin("open");
    f.put(f.sarah, 3, 9);
    f.put(f.walter, 4, 9);
    hurt(f.walter, 20, { knockOut: true });
    expect(fell(f.walter)).toHaveLength(1);
    f.takeBack();
    expect(fell(f.walter)).toEqual([]);
    hurt(f.walter, 20);
    expect(fell(f.walter)).toEqual([]);
  });
  it("goes for a magical sleep as well", async () => {
    f.sheet("walter", armed());
    await f.begin("open");
    f.put(f.sam, 2, 9);
    f.put(f.walter, 6, 9);
    f.d20s(2);
    f.cast("Sleep", [f.walter], { area: { x: 6.5, y: 9.5 } });
    expect(fell(f.walter)).toEqual([]);
    f.until(f.walter);
    f.d20s(2);
    f.next();
    expect(f.whats(f.walter)).toContain("unconscious");
    expect(fell(f.walter)).toHaveLength(1);
  });
  it("lets go of a torch too, which burns on where it fell", async () => {
    f.sheet("sam", armed());
    setGoods(f.t.world, f.sam, "Torch x2\nTinderbox");
    await f.begin("open", "dark");
    f.put(f.sam, 2, 9);
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: carriedId("Torch") }, quiet);
    hurt(f.sam, 60);
    expect(f.last().text).toContain("Sam Calloway drops their Longsword and their lit torch.");
    expect(f.held(f.sam).find((g) => g.what === "glows")).toMatchObject({ word: "down", lies: { x: 2, y: 9 } });
  });
  it("matters in a fight alone", async () => {
    f.sheet("sarah", armed());
    await f.story();
    hurt(f.sarah, 60);
    expect(f.last().text).not.toContain("drops");
  });
});

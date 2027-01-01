// Spike Growth on a map (docs/rulebook.md R136): its damage is dealt for every square of it somebody walks onto, as
// the step is taken. Every rule is held against the rule book's own sentence.

import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hurtsOf, hurtsSays, standOf, strikePlan, waysOf, wayTo, worstOn } from "../../src/shared/rulebook-board.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow, mapView, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = readdirSync("rulebooks/srd-5.2.1/sections")
  .map((f) => readFileSync(`rulebooks/srd-5.2.1/sections/${f}`, "utf8"))
  .join("\n")
  .replace(/\u2019/g, "'")
  .replace(/\*/g, "");

let t: TestApp;
let storyId: number;
let sam: number;
let walter: number;
let sally: number;
const kept = { ...bookDice };
const SG = "Spike Growth";
const WALKS = { count: 2, sides: 4, kind: "Piercing", per: 5 };
const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
const bow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const vitals = (initiative: number, hpMax = 60) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
const opts = { writing: false };
const casting = { ability: "int", saveDc: 13, attack: 5, slots: [4, 4, 4, 4, 4], spells: [SG, "Web"].map((name) => ({ name, how: "slot" })) };

/** Sam casts, with Sally at his side; Walter is the one they fight. Sam goes first, then Walter, then Sally. */
async function ready(places: { sam?: Square; walter?: Square; sally?: Square }, more: { walterHp?: number; samHp?: number; walterAttacks?: unknown[] } = {}): Promise<void> {
  setSheet(t.world, sam, { vitals: vitals(9, more.samHp), attacks: [fists], casting } as never);
  setSheet(t.world, walter, { vitals: vitals(5, more.walterHp), attacks: more.walterAttacks ?? [fists] } as never);
  setSheet(t.world, sally, { vitals: vitals(1), attacks: [fists] } as never);
  storyId = await startStory(t, ["Walter Brask", "Sarah"]);
  fightDo(t.world, storyId, { do: "start", ground: "open", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }, { personId: sally, side: "with", surprised: false }] }, opts);
  put(places);
}
function put(places: { sam?: Square; walter?: Square; sally?: Square }): void {
  const stands = [[sam, places.sam], [walter, places.walter], [sally, places.sally]].flatMap(([id, at]) => (at ? [{ personId: id as number, size: "medium" as const, ...(at as Square) }] : []));
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
  t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
}
const at = (id: number): Square => {
  const s = standOf(boardNow(t.world, storyId)!, id)!;
  return { x: s.x, y: s.y };
};
/** The spikes are put on the corner at 9, 4: they fill the squares from 5 to 12 across and from 0 to 7 down, less their corners. */
const spikes = (): DiceRoll => castSpell(t.world, storyId, { personId: sam, spell: SG, targets: [], area: { x: 9, y: 4 } }, opts);
const walk = (to: Square, more: Record<string, unknown> = {}): void => walkTo(t.world, storyId, { personId: sam, to, ...more }, opts);
const pass = (): void => fightDo(t.world, storyId, { do: "next" }, opts);
const play = (): void => fightDo(t.world, storyId, { do: "play" }, opts);
const texts = (): string[] => t.world.listMessages(storyId).filter((m) => m.kind === "dice").map((m) => m.text);
const hp = (id: number): number => standingIn(t.world, storyId, id).standing.hp;
const inside = (): number[] => lastingNow(t.world, storyId).filter((g) => g.what === "within" && g.source === SG).map((g) => g.personId);
const stung = (name: string): string[] => texts().filter((x) => x.includes(`${name} takes Piercing damage`) && x.includes("Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes"));
const takeBack = (): void => {
  for (let n = linesToTakeBack(t.world, storyId); n > 0; n--) t.world.db.remove("Message", t.world.listMessages(storyId).at(-1)!.id);
};

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  bookDice.d20 = () => 12;
  bookDice.die = () => 2;
  // Enemies go by the plain rules for a turn here, which are what these tests are about (docs/rulebook.md R210).
  setSetting(t.world, { mode: "full", foesPlain: true });
  sam = personId(t.world, "Sam Calloway");
  walter = personId(t.world, "Walter Brask");
  sally = personId(t.world, "Sarah");
});
afterEach(() => {
  Object.assign(bookDice, kept);
  t.cleanup();
});

describe("what the book says", () => {
  it("the spikes hurt for every 5 feet travelled in them, and a square is 5 feet", () => {
    expect(book).toContain("When a creature moves into or within the area, it takes 2d4 Piercing damage for every 5 feet it travels.");
    expect(book).toContain("Each square represents 5 feet.");
    expect(book).toContain("The area becomes Difficult Terrain for the duration.");
  });
});

describe("a way on a map through the spikes", () => {
  it("names every step that comes onto a square of them, from outside or from another square of them", async () => {
    await ready({ sam: { x: 9, y: 10 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    spikes();
    const v = mapView(t.world, storyId)!;
    const w = v.walks[0]!;
    expect(w.areas).toMatchObject([{ source: SG, rough: true, asks: false, hurts: WALKS }]);
    const way = wayTo(waysOf(v.ground, w, w.feet), w, { x: 9, y: 6 })!;
    // Two squares of open ground cost 5 feet each, and two of the spikes 10 each.
    expect(way.path).toEqual([{ x: 9, y: 9 }, { x: 9, y: 8 }, { x: 9, y: 7 }, { x: 9, y: 6 }]);
    expect(way.feet).toBe(30);
    expect(way.hurts).toEqual([{ by: sam, source: SG, step: 2 }, { by: sam, source: SG, step: 3 }]);
    expect(hurtsOf(w, way.path)).toEqual(way.hurts);
    expect(worstOn(w, way.hurts)).toBe(16);
    expect(hurtsSays(w.areas, way.hurts)).toBe("2d4 Piercing damage twice in the spikes");
    expect(hurtsSays(w.areas, way.hurts.slice(0, 1))).toBe("2d4 Piercing damage once in the spikes");
    expect(hurtsSays(w.areas, [])).toBe("");
  });
  it("goes round them where the feet allow it, and through them only where they do not", async () => {
    await ready({ sam: { x: 4, y: 3 }, walter: { x: 1, y: 14 }, sally: { x: 1, y: 15 } });
    spikes();
    const v = mapView(t.world, storyId)!;
    const w = v.walks[0]!;
    // Along their edge to a square beside them: the way stays off every square of them.
    const round = wayTo(waysOf(v.ground, w, w.feet), w, { x: 4, y: 8 })!;
    expect(round.hurts).toEqual([]);
    // Into them there is no way round.
    const into = wayTo(waysOf(v.ground, w, w.feet), w, { x: 6, y: 3 })!;
    expect(into.hurts.map((h) => h.step)).toEqual([0, 1]);
  });
  it("is told with a blow that needs it", async () => {
    await ready({ sam: { x: 9, y: 9 }, walter: { x: 9, y: 6 }, sally: { x: 1, y: 14 } });
    spikes();
    const v = mapView(t.world, storyId)!;
    const w = v.walks[0]!;
    const plan = strikePlan(v.ground, w, waysOf(v.ground, w, w.feet), standOf(boardNow(t.world, storyId)!, walter)!, { span: "reach 5 ft." }, "melee", new Set([walter]), { target: "Walter Brask" });
    expect(plan.problem).toBe("");
    // Every square beside them is one of the spikes: the nearest of them is one step in.
    expect(plan.way?.path).toHaveLength(2);
    expect(plan.way?.hurts).toHaveLength(1);
    expect(plan.hurt).toBe("2d4 Piercing damage once in the spikes");
  });
});

describe("walking on a map", () => {
  it("deals 2d4 for every square of the spikes somebody comes onto, as the step is taken", async () => {
    await ready({ sam: { x: 9, y: 10 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    spikes();
    const before = texts().length;
    walk({ x: 9, y: 6 });
    expect(at(sam)).toEqual({ x: 9, y: 6 });
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(0);
    // Two dice of 2 each, twice.
    expect(hp(sam)).toBe(52);
    const lines = texts().slice(before);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/Sam Calloway walks 15 feet \(20 feet of movement\), into the spikes\./);
    expect(lines[1]).toMatch(/Sam Calloway takes Piercing damage.*Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes \(1 of 2\), 2 \+ 2 = 4\./);
    expect(lines[2]).toMatch(/Sam Calloway walks 5 feet \(10 feet of movement\)\./);
    expect(lines[3]).toMatch(/Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes \(2 of 2\), 2 \+ 2 = 4\./);
    expect(inside().sort()).toEqual([sam, walter].sort());
  });
  it("counts a square inside them like any other of them, and none outside", async () => {
    await ready({ sam: { x: 9, y: 6 }, walter: { x: 1, y: 14 }, sally: { x: 1, y: 15 } });
    spikes();
    expect(inside()).toEqual([sam]);
    // Two squares within the spikes and the third out of them.
    walk({ x: 9, y: 8 });
    expect(at(sam)).toEqual({ x: 9, y: 8 });
    expect(stung("Sam Calloway")).toHaveLength(1);
    expect(hp(sam)).toBe(56);
    expect(inside()).toEqual([]);
    expect(texts().at(-1)).toMatch(/out of the spikes/);
  });
  it("is one doing: Take it back takes the walk and its damage off together", async () => {
    await ready({ sam: { x: 9, y: 10 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    spikes();
    const before = texts().length;
    walk({ x: 9, y: 6 });
    expect(linesToTakeBack(t.world, storyId)).toBe(4);
    takeBack();
    expect(texts()).toHaveLength(before);
    expect(at(sam)).toEqual({ x: 9, y: 10 });
    expect(hp(sam)).toBe(60);
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(30);
  });
  it("stops whoever it brings down on that square, with the feet spent as far as they got", async () => {
    await ready({ sam: { x: 9, y: 10 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } }, { samHp: 6 });
    spikes();
    bookDice.die = () => 3;
    walk({ x: 9, y: 6 });
    // The first square of the spikes deals 6, which is all they had.
    expect(at(sam)).toEqual({ x: 9, y: 7 });
    expect(hp(sam)).toBe(0);
    expect(stung("Sam Calloway")).toHaveLength(1);
    expect(texts().some((x) => /walks 5 feet \(10 feet of movement\)\.$/.test(x))).toBe(false);
  });
  it("tries the Concentration of whoever walks there, at each of them", async () => {
    await ready({ sam: { x: 9, y: 10 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    spikes();
    bookDice.d20 = () => 2;
    walk({ x: 9, y: 6 });
    // The first square ends the spell, and with it the spikes: the second is plain ground, and costs what that does.
    expect(texts().some((x) => /Sam Calloway loses concentration on Spike Growth\. It ends\./.test(x))).toBe(true);
    expect(stung("Sam Calloway")).toHaveLength(1);
    expect(mapView(t.world, storyId)!.zones).toEqual([]);
    expect(at(sam)).toEqual({ x: 9, y: 6 });
    expect(hp(sam)).toBe(56);
    expect(texts().at(-1)).toMatch(/Sam Calloway walks 5 feet\.$/);
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(5);
  });
});

describe("the app's own fighter on a map", () => {
  it("walks out of the spikes when that cannot bring them down, and takes what the squares deal", async () => {
    await ready({ sam: { x: 9, y: 12 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    spikes();
    pass();
    play();
    expect(inside()).toEqual([]);
    const n = stung("Walter Brask").length;
    expect(n).toBeGreaterThan(0);
    expect(hp(walter)).toBe(60 - 4 * n);
  });
  it("stays in them where the way out could bring them down", async () => {
    await ready({ sam: { x: 9, y: 12 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } }, { walterHp: 12 });
    spikes();
    pass();
    play();
    expect(inside()).toEqual([walter]);
    expect(at(walter)).toEqual({ x: 9, y: 4 });
    expect(stung("Walter Brask")).toHaveLength(0);
    expect(hp(walter)).toBe(12);
  });
  it("comes at nobody through them when that could bring them down, and shoots from where they stand", async () => {
    await ready({ sam: { x: 9, y: 4 }, walter: { x: 9, y: 9 }, sally: { x: 1, y: 14 } }, { walterHp: 12, walterAttacks: [fists, bow] });
    castSpell(t.world, storyId, { personId: sam, spell: SG, targets: [], area: { x: 9, y: 4 } }, opts);
    pass();
    play();
    expect(at(walter)).toEqual({ x: 9, y: 9 });
    expect(stung("Walter Brask")).toHaveLength(0);
    expect(texts().some((x) => /Walter Brask.*Shortbow/.test(x))).toBe(true);
  });
  it("comes through them at the only one there is when it cannot bring them down", async () => {
    await ready({ sam: { x: 9, y: 4 }, walter: { x: 9, y: 9 }, sally: { x: 1, y: 14 } });
    castSpell(t.world, storyId, { personId: sam, spell: SG, targets: [], area: { x: 9, y: 4 } }, opts);
    pass();
    play();
    expect(stung("Walter Brask").length).toBeGreaterThan(0);
    expect(texts().some((x) => /Walter Brask.*Fists/.test(x))).toBe(true);
  });
});

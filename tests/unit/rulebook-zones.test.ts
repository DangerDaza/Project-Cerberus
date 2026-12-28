// The areas of spells in a fight on a map (src/server/rulebook/zones.ts, docs/rulebook.md R132).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standOf, waysOf, wayTo } from "../../src/shared/rulebook-board.ts";
import { squaresApart, type Square } from "../../src/shared/rulebook-map.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow, mapView, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { unseenNow } from "../../src/server/rulebook/sight.ts";
import { lastingNow, linesNow } from "../../src/server/rulebook/stance.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let storyId: number;
let sam: number;
let walter: number;
let sally: number;
const kept = { ...bookDice };
const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
const vitals = (initiative: number) => ({ hpMax: 60, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
const opts = { writing: false };
const SPELLS = ["Fireball", "Web", "Moonbeam", "Spirit Guardians", "Spike Growth", "Entangle", "Burning Hands", "Mass Cure Wounds", "Fog Cloud", "Thunderwave", "Stinking Cloud", "Sleet Storm"];
const casting = { ability: "int", saveDc: 13, attack: 5, slots: [4, 4, 4, 4, 4], spells: SPELLS.map((name) => ({ name, how: "slot" })) };

/** Sam casts, with Sally at his side; Walter is the one they fight. Sam goes first, then Walter, then Sally. */
async function ready(places: { sam?: Square; walter?: Square; sally?: Square }, ground = "open", first = 9): Promise<void> {
  setSheet(t.world, sam, { vitals: vitals(first), attacks: [fists], casting } as never);
  setSheet(t.world, walter, { vitals: vitals(5), attacks: [fists] } as never);
  setSheet(t.world, sally, { vitals: vitals(1), attacks: [fists] } as never);
  storyId = await startStory(t, ["Walter Brask", "Sarah"]);
  fightDo(t.world, storyId, { do: "start", ground, fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }, { personId: sally, side: "with", surprised: false }] }, opts);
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
const cast = (spell: string, more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam, spell, targets: [], ...more }, opts);
const walk = (to: Square, more: Record<string, unknown> = {}): void => walkTo(t.world, storyId, { personId: sam, to, ...more }, opts);
const pass = (): void => fightDo(t.world, storyId, { do: "next" }, opts);
const play = (): void => fightDo(t.world, storyId, { do: "play" }, opts);
const texts = (): string[] => t.world.listMessages(storyId).filter((m) => m.kind === "dice").map((m) => m.text);
const inside = (source: string): number[] => lastingNow(t.world, storyId).filter((g) => g.what === "within" && g.source === source).map((g) => g.personId);
const has = (id: number, what: string): boolean => lastingNow(t.world, storyId).some((g) => g.personId === id && g.what === what);
const takeBack = (): void => {
  for (let n = linesToTakeBack(t.world, storyId); n > 0; n--) t.world.db.run("DELETE FROM messages WHERE id = ?", t.world.listMessages(storyId).at(-1)!.id);
};

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  bookDice.d20 = () => 10;
  bookDice.die = () => 2;
  setSetting(t.world, { mode: "full" });
  sam = personId(t.world, "Sam Calloway");
  walter = personId(t.world, "Walter Brask");
  sally = personId(t.world, "Sarah");
});
afterEach(() => {
  Object.assign(bookDice, kept);
  t.cleanup();
});

describe("casting on a map", () => {
  it("catches everyone in the squares, friend or not, and says where it lay", async () => {
    await ready({ sam: { x: 9, y: 14 }, walter: { x: 9, y: 4 }, sally: { x: 7, y: 5 } });
    const line = cast("Fireball", { area: { x: 9.2, y: 4.1 } });
    expect(line.board?.area).toMatchObject({ shape: "sphere", feet: 20, from: { x: 9, y: 4 } });
    expect(line.cast!.results.map((x) => x.targetId).sort()).toEqual([walter, sally].sort());
  });
  it("is refused out of range, behind a wall and where nobody stands, and costs nothing then", async () => {
    await ready({ sam: { x: 9, y: 15 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    const before = texts().length;
    expect(() => cast("Fireball", { area: { x: 15, y: 9 } })).toThrow(/Nobody Fireball is for stands in it there/);
    expect(() => cast("Web", { area: { x: 9, y: 0 } })).toThrow(/feet away, and the spell reaches 60 feet/);
    expect(texts()).toHaveLength(before);
  });
  it("finds the place by itself when only people are named, sparing friends where it can", async () => {
    await ready({ sam: { x: 9, y: 14 }, walter: { x: 9, y: 4 }, sally: { x: 9, y: 7 } });
    expect(cast("Fireball", { targets: [walter] }).cast!.results.map((x) => x.targetId)).toEqual([walter]);
  });
  it("heals whom its caster chooses of those in it, and nobody outside", async () => {
    await ready({ sam: { x: 9, y: 14 }, walter: { x: 9, y: 12 }, sally: { x: 7, y: 12 } });
    expect(cast("Mass Cure Wounds", { targets: [sally], area: { x: 9, y: 12 } }).cast!.results.map((x) => x.targetId)).toEqual([sally]);
    put({ sally: { x: 0, y: 0 } });
    pass(); pass(); pass();
    expect(() => cast("Mass Cure Wounds", { targets: [sally], area: { x: 9, y: 12 } })).toThrow(/is not in it there/);
  });
  it("gives cover from the point it goes out from", async () => {
    await ready({ sam: { x: 9, y: 14 }, walter: { x: 9, y: 4 }, sally: { x: 9, y: 5 } });
    const line = cast("Fireball", { area: { x: 9, y: 7 } });
    const of = (id: number): string => JSON.stringify(line.cast!.results.find((x) => x.targetId === id));
    expect(of(walter)).toMatch(/Half Cover: 2 more/);
    expect(of(sally)).not.toMatch(/Cover/);
  });
});

describe("an area that stays", () => {
  it("may be put where nobody stands, and takes in whoever walks into it", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 1, y: 1 }, sally: { x: 9, y: 14 } });
    cast("Web", { area: { x: 9, y: 8 } });
    expect(inside("Web")).toEqual([]);
    expect(mapView(t.world, storyId)!.zones).toMatchObject([{ source: "Web", by: sam, rough: true }]);
    expect(mapView(t.world, storyId)!.zones[0]!.squares).toHaveLength(16);
    const lines = texts().length;
    bookDice.d20 = () => 2;
    walk({ x: 9, y: 7 });
    // Round it as far as it goes. On the first square of it the saving throw is failed, and they are held there.
    expect(at(sam)).toEqual({ x: 10, y: 8 });
    expect(inside("Web")).toEqual([sam]);
    expect(has(sam, "restrained")).toBe(true);
    expect(texts().slice(lines).join("\n")).toMatch(/walks 15 feet \(20 feet of movement\), into the webs/);
    expect(linesToTakeBack(t.world, storyId)).toBe(texts().length - lines);
    takeBack();
    expect(at(sam)).toEqual({ x: 9, y: 11 });
    expect(inside("Web")).toEqual([]);
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(30);
  });
  it("lets go of whoever walks out of its squares", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 1, y: 1 }, sally: { x: 9, y: 14 } });
    cast("Web", { area: { x: 9, y: 8 } });
    bookDice.d20 = () => 19;
    walk({ x: 9, y: 9 });
    expect(inside("Web")).toEqual([sam]);
    expect(has(sam, "restrained")).toBe(false);
    walk({ x: 9, y: 10 });
    expect(inside("Web")).toEqual([]);
    expect(texts().at(-1)).toMatch(/out of the webs/);
  });
  it("catches whoever is shoved into it", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 9, y: 10 }, sally: { x: 1, y: 14 } }, "open");
    bookDice.d20 = () => 2;
    cast("Web", { area: { x: 9, y: 8 } });
    pass(); pass(); pass();
    grab(t.world, storyId, { personId: sam, targetId: walter, does: "push" }, opts);
    if (at(walter).y === 9) {
      expect(inside("Web")).toEqual([walter]);
      expect(has(walter, "restrained")).toBe(true);
    } else throw new Error(`${texts().at(-1)}`);
  });
  it("is gone round by whoever the app plays, when there is a way round", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 9, y: 5 }, sally: { x: 1, y: 15 } });
    cast("Web", { area: { x: 8, y: 8 } });
    pass();
    play();
    expect(inside("Web")).toEqual([]);
    expect(squaresApart(standOf(boardNow(t.world, storyId)!, walter)!, standOf(boardNow(t.world, storyId)!, sam)!)).toBeLessThan(6);
  });
  it("costs every foot twice where it is Difficult Terrain, and the screen shows the same way", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 1, y: 1 }, sally: { x: 1, y: 15 } });
    cast("Spike Growth", { area: { x: 9, y: 9 } });
    const v = mapView(t.world, storyId)!;
    expect(v.zones).toMatchObject([{ source: "Spike Growth", rough: true }]);
    const way = wayTo(waysOf(v.ground, v.walks[0]!, v.walks[0]!.feet), v.walks[0]!, { x: 9, y: 8 })!;
    expect(way.feet).toBe(30);
    const before = texts().length;
    walk({ x: 9, y: 8 });
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(0);
    // Each square of the spikes is walked by itself, with what it deals told after it (R136).
    const told = texts().slice(before);
    expect(told.filter((x) => /walks 5 feet \(10 feet of movement\)/.test(x))).toHaveLength(3);
    expect(told.filter((x) => /2d4 Piercing damage for 5 feet travelled in the spikes/.test(x))).toHaveLength(3);
    expect(standingIn(t.world, storyId, sam).standing.hp).toBe(48);
    // The squares keep who stands in the spikes, with what travelling there costs (R119).
    expect(inside("Spike Growth")).toEqual([sam]);
    expect(lastingNow(t.world, storyId).find((g) => g.what === "within" && g.personId === sam)?.walks).toEqual({ count: 2, sides: 4, kind: "Piercing", per: 5 });
  });
  it("shows a fog as easy ground, and nobody sees whoever walks into its squares (R116)", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 1, y: 1 }, sally: { x: 1, y: 15 } });
    cast("Fog Cloud", { area: { x: 9, y: 5 } });
    expect(mapView(t.world, storyId)!.zones).toMatchObject([{ source: "Fog Cloud", rough: false }]);
    expect(unseenNow(t.world, storyId, walter, sam)).toBeUndefined();
    walk({ x: 9, y: 6 });
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(5);
    expect(inside("Fog Cloud")).toEqual([sam]);
    // rules-glossary/rules-definitions/heavily-obscured: "You have the Blinded condition while trying to see something in a Heavily Obscured space."
    expect(unseenNow(t.world, storyId, walter, sam)).toBeDefined();
    expect(unseenNow(t.world, storyId, sam, walter)).toBeDefined();
  });
  it("gives nobody an opening at somebody they cannot see through the fog (R116)", async () => {
    await ready({ sam: { x: 9, y: 6 }, walter: { x: 10, y: 6 }, sally: { x: 1, y: 15 } });
    expect(walkOf(t.world, storyId, sam)!.strikers.map((s) => s.personId)).toEqual([walter]);
    cast("Fog Cloud", { area: { x: 9, y: 6 } });
    expect(inside("Fog Cloud").sort()).toEqual([sam, walter].sort());
    expect(walkOf(t.world, storyId, sam)!.strikers).toEqual([]);
    walk({ x: 9, y: 9 });
    expect(texts().some((x) => /Opportunity Attack/.test(x))).toBe(false);
    expect(at(sam)).toEqual({ x: 9, y: 9 });
  });
  it("asks Sleet Storm's saving throw on the way into its squares, and a failed one ends their Concentration (R118)", async () => {
    await ready({ sam: { x: 9, y: 10 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    bookDice.d20 = () => 2;
    // spells/spell-descriptions/sleet-storm: "When a creature enters the Cylinder for the first time on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Prone condition and lose Concentration."
    const line = cast("Sleet Storm", { area: { x: 9, y: 4 } });
    expect(line.cast?.results.some((x) => x.save)).toBeFalsy();
    expect(mapView(t.world, storyId)!.zones).toMatchObject([{ source: "Sleet Storm", rough: true }]);
    expect(inside("Sleet Storm")).toEqual([walter]);
    // "The area is Heavily Obscured": nobody sees who stands in its squares (R116).
    expect(unseenNow(t.world, storyId, sam, walter)).toBeDefined();
    walk({ x: 9, y: 7 });
    expect(texts().at(-2)).toMatch(/walks 15 feet \(20 feet of movement\), into the sleet/);
    expect(texts().at(-1)).toMatch(/Saving throw for Sam Calloway, Dexterity, .*as they enter the sleet.*Failed\. Sam Calloway is no longer concentrating on Sleet Storm\. It ends\./);
    expect(has(sam, "prone")).toBe(true);
    expect(mapView(t.world, storyId)!.zones).toEqual([]);
    expect(inside("Sleet Storm")).toEqual([]);
  });
  it("throws down whoever begins their turn in Sleet Storm's squares, and the storm stays (R118)", async () => {
    await ready({ sam: { x: 9, y: 14 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    bookDice.d20 = () => 2;
    cast("Sleet Storm", { area: { x: 9, y: 4 } });
    expect(has(walter, "prone")).toBe(false);
    pass();
    expect(texts().some((x) => /Saving throw for Walter Brask, Dexterity, .*Failed/.test(x))).toBe(true);
    expect(has(walter, "prone")).toBe(true);
    expect(inside("Sleet Storm")).toEqual([walter]);
    expect(mapView(t.world, storyId)!.zones).toMatchObject([{ source: "Sleet Storm", rough: true }]);
  });
  it("asks nothing on the way into a cloud, and what a turn that began there left goes out of it with them", async () => {
    await ready({ sam: { x: 9, y: 15 }, walter: { x: 9, y: 2 }, sally: { x: 9, y: 11 } });
    bookDice.d20 = () => 2;
    const line = cast("Stinking Cloud", { area: { x: 9, y: 5 } });
    expect(line.cast?.results.some((x) => x.save)).toBeFalsy();
    expect(inside("Stinking Cloud")).toEqual([walter]);
    pass();
    expect(has(walter, "no-action")).toBe(true);
    pass();
    walk({ x: 9, y: 8 }, { personId: sally });
    expect(at(sally)).toEqual({ x: 9, y: 8 });
    expect(inside("Stinking Cloud")).toEqual([walter, sally]);
    expect(has(sally, "poisoned")).toBe(false);
    for (let n = 0; n < 3; n++) pass();
    expect(has(sally, "poisoned") && has(sally, "no-action")).toBe(true);
    walk({ x: 9, y: 10 }, { personId: sally });
    expect(inside("Stinking Cloud")).toEqual([walter]);
    expect(has(sally, "poisoned") && has(sally, "no-action")).toBe(true);
    pass();
    expect(has(sally, "poisoned") || has(sally, "no-action")).toBe(false);
  });
  it("of a minute is over for everybody at once, whenever they came into it", async () => {
    await ready({ sam: { x: 9, y: 15 }, walter: { x: 1, y: 1 }, sally: { x: 9, y: 11 } });
    bookDice.d20 = () => 19;
    // Nobody stands in it as it is cast, and Sally comes in rounds later.
    cast("Stinking Cloud", { area: { x: 9, y: 5 } });
    for (let n = 0; n < 5 * 3 + 2; n++) pass();
    walk({ x: 9, y: 8 }, { personId: sally });
    expect(inside("Stinking Cloud")).toEqual([sally]);
    for (let n = 0; n < 4 * 3; n++) pass();
    expect(inside("Stinking Cloud")).toEqual([sally]);
    pass();
    expect(mapView(t.world, storyId)!.zones).toEqual([]);
    expect(inside("Stinking Cloud")).toEqual([]);
  });
  it("is as large as its spell slot makes it", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 1, y: 1 }, sally: { x: 1, y: 15 } });
    const wide = (): number => new Set(mapView(t.world, storyId)!.zones[0]!.squares.map((s) => s.split(",")[0])).size;
    cast("Fog Cloud", { area: { x: 9, y: 5 }, slot: 1 });
    expect(wide()).toBe(8);
    takeBack();
    cast("Fog Cloud", { area: { x: 9, y: 5 }, slot: 2 });
    expect(wide()).toBe(16);
  });
  it("lies about the same people when the fight goes to another map, and asks nobody anything for it", async () => {
    await ready({ sam: { x: 9, y: 13 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    bookDice.d20 = () => 19;
    cast("Web", { area: { x: 9, y: 4 } });
    expect(inside("Web")).toEqual([walter]);
    const rolls = linesNow(t.world, storyId).filter((l) => l.check).length;
    fightDo(t.world, storyId, { do: "map", ground: "yard" }, opts);
    expect(inside("Web")).toContain(walter);
    expect(inside("Web")).not.toContain(sam);
    expect(linesNow(t.world, storyId).filter((l) => l.check)).toHaveLength(rolls);
    fightDo(t.world, storyId, { do: "map", ground: "none" }, opts);
    expect(inside("Web")).toContain(walter);
    expect(has(sam, "lays")).toBe(false);
  });
});

describe("an area about its caster", () => {
  it("goes with them, over whoever it comes to, once a turn", async () => {
    await ready({ sam: { x: 9, y: 13 }, walter: { x: 9, y: 6 }, sally: { x: 9, y: 15 } });
    cast("Spirit Guardians", { targets: [walter] });
    expect(inside("Spirit Guardians")).toEqual([]);
    const hp = standingIn(t.world, storyId, walter).standing.hp;
    walk({ x: 9, y: 8 });
    expect(at(sam)).toEqual({ x: 9, y: 8 });
    expect(inside("Spirit Guardians")).toContain(walter);
    const now = standingIn(t.world, storyId, walter).standing.hp;
    expect(now).toBeLessThan(hp);
    walk({ x: 9, y: 9 });
    expect(standingIn(t.world, storyId, walter).standing.hp).toBe(now);
  });
});

describe("Moonbeam", () => {
  it("is moved up to 60 feet, onto somebody or onto nobody", async () => {
    await ready({ sam: { x: 9, y: 14 }, walter: { x: 9, y: 4 }, sally: { x: 1, y: 14 } });
    cast("Moonbeam", { area: { x: 9, y: 4 } });
    expect(inside("Moonbeam")).toEqual([walter]);
    pass(); pass(); pass();
    cast("Moonbeam", { how: "again", area: { x: 3, y: 8 } });
    expect(inside("Moonbeam")).toEqual([]);
    expect(mapView(t.world, storyId)!.zones).toHaveLength(1);
    pass(); pass(); pass();
    const hp = standingIn(t.world, storyId, walter).standing.hp;
    cast("Moonbeam", { how: "again", area: { x: 9, y: 5 } });
    expect(inside("Moonbeam")).toEqual([walter]);
    expect(standingIn(t.world, storyId, walter).standing.hp).toBeLessThan(hp);
  });
});

describe("Entangle", () => {
  it("spares its caster the saving throw, and holds whoever else is in it", async () => {
    await ready({ sam: { x: 9, y: 11 }, walter: { x: 9, y: 9 }, sally: { x: 1, y: 14 } });
    bookDice.d20 = () => 2;
    const line = cast("Entangle", { area: { x: 9, y: 10 } });
    expect(line.cast!.results.map((x) => x.targetId)).toEqual([walter]);
    expect(has(walter, "restrained")).toBe(true);
    expect(inside("Entangle").sort()).toEqual([sam, walter].sort());
  });
});

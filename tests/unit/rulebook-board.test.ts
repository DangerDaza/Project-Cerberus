// A fight on a map, played by the server (src/server/rulebook/board.ts, docs/rulebook.md R131).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lastMoved, standOf, waysOf, wayTo } from "../../src/shared/rulebook-board.ts";
import { feetApart, squaresApart, type Square } from "../../src/shared/rulebook-map.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, groundBefore, mapView, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { linesNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let storyId: number;
let sam: number;
let walter: number;
const kept = { ...bookDice };
const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
const bow = { name: "Shortbow", reach: "ranged", span: "range 20/60 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const vitals = (initiative: number) => ({ hpMax: 60, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
const opts = { writing: false };

/** Sam begins at 9,11 and Walter at 9,4 of the open ground, unless they are put elsewhere. */
async function ready(samMore: Record<string, unknown> = {}, walterMore: Record<string, unknown> = {}, places?: { sam?: Square; walter?: Square }, ground: string | undefined = "open"): Promise<void> {
  setSheet(t.world, sam, { vitals: vitals(9), attacks: [fists], ...samMore } as never);
  setSheet(t.world, walter, { vitals: vitals(1), attacks: [fists], ...walterMore } as never);
  storyId = await startStory(t, ["Walter Brask"]);
  fightDo(t.world, storyId, { do: "start", ...(ground ? { ground } : {}), fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }] }, opts);
  if (places) put(places);
}

/** Puts people on other squares, by a line as a shove writes one. */
function put(places: { sam?: Square; walter?: Square }): void {
  const stands = [[sam, places.sam], [walter, places.walter]].flatMap(([id, at]) => (at ? [{ personId: id as number, size: "medium" as const, ...(at as Square) }] : []));
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
  t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
}

const at = (id: number): Square => {
  const s = standOf(boardNow(t.world, storyId)!, id)!;
  return { x: s.x, y: s.y };
};
const walk = (to: Square, more: Record<string, unknown> = {}): void => walkTo(t.world, storyId, { personId: sam, to, ...more }, opts);
const pass = (): void => fightDo(t.world, storyId, { do: "next" }, opts);
const play = (): void => fightDo(t.world, storyId, { do: "play" }, opts);
const strike = (by: number, target: number, attack = "Fists", more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: target, attack, how: attack === "Shortbow" ? "ranged" : "melee", ...more }, opts);
const texts = (): string[] => t.world.listMessages(storyId).filter((m) => m.kind === "dice").map((m) => m.text);
const near = (id: number): number[] => [...(stanceNow(t.world, storyId).near.get(id) ?? [])];

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  bookDice.d20 = () => 10;
  bookDice.die = () => 2;
  setSetting(t.world, { mode: "full" });
  sam = personId(t.world, "Sam Calloway");
  walter = personId(t.world, "Walter Brask");
});
afterEach(() => {
  Object.assign(bookDice, kept);
  t.cleanup();
});

describe("a fight begins on a ground", () => {
  it("with each side where it begins there, and none without being asked for", async () => {
    await ready();
    expect(at(sam)).toEqual({ x: 9, y: 11 });
    expect(at(walter)).toEqual({ x: 9, y: 4 });
    expect(near(sam)).toEqual([]);
    expect(groundBefore(t.world)).toBe("open");
    const view = mapView(t.world, storyId)!;
    expect(view.walks.map((w) => w.personId)).toEqual([sam]);
    expect(view.walks[0]).toMatchObject({ feet: 30, dashed: 60, hurry: ["action"], cannot: "" });
  });
  it("and without one is played as it always was", async () => {
    await ready({}, {}, undefined, "");
    expect(boardNow(t.world, storyId)).toBeNull();
    expect(mapView(t.world, storyId)).toBeNull();
    // Nobody has said how this world is fought, so the next one is drawn from the story.
    expect(groundBefore(t.world)).toBe("story");
    expect(strike(sam, walter).attack!.hit).toBe(true);
    expect(near(sam)).toEqual([walter]);
    // Put on a map in the middle of it, whoever stands beside somebody still does; taken off it, it goes on as before.
    fightDo(t.world, storyId, { do: "map", ground: "yard" }, opts);
    expect(near(sam)).toEqual([walter]);
    expect(groundBefore(t.world)).toBe("yard");
    expect(() => fightDo(t.world, storyId, { do: "map", ground: "yard" }, opts)).toThrow(/already/);
    fightDo(t.world, storyId, { do: "map", ground: "none" }, opts);
    expect(boardNow(t.world, storyId)).toBeNull();
    expect(near(sam)).toEqual([walter]);
    expect(groundBefore(t.world)).toBe("none");
    expect(() => fightDo(t.world, storyId, { do: "map", ground: "moon" }, opts)).toThrow(/no such map/);
  });
});

describe("a walk", () => {
  it("costs its feet, is a line of the story, and comes off with it", async () => {
    await ready();
    walk({ x: 9, y: 7 });
    expect(at(sam)).toEqual({ x: 9, y: 7 });
    expect(texts().at(-1)).toBe("Sam Calloway walks 20 feet.");
    expect(walkOf(t.world, storyId, sam)).toMatchObject({ feet: 10, dashed: 40 });
    expect(() => walk({ x: 9, y: 0 })).toThrow(/cannot get there.*10 feet/);
    const last = t.world.listMessages(storyId).at(-1)!;
    expect(linesToTakeBack(t.world, storyId)).toBe(1);
    t.world.db.remove("Message", last.id);
    expect(at(sam)).toEqual({ x: 9, y: 11 });
    expect(walkOf(t.world, storyId, sam)!.feet).toBe(30);
  });
  it("goes farther with the Dash action, which is spent only where it is needed", async () => {
    await ready();
    walk({ x: 9, y: 9 }, { dash: true });
    expect(turnLeftNow(t.world, storyId, sam)!.left.actions).toBe(1);
    walk({ x: 1, y: 11 }, { dash: true });
    expect(turnLeftNow(t.world, storyId, sam)!.left.actions).toBe(0);
    expect(texts().at(-1)).toMatch(/runs/);
    expect(() => walk({ x: 1, y: 2 }, { dash: true })).toThrow(/cannot get there/);
  });
  it("is nobody's out of their turn, and not the player's for the other side", async () => {
    await ready();
    expect(() => walkTo(t.world, storyId, { personId: walter, to: { x: 9, y: 5 } }, opts)).toThrow(/not on the player's side/);
    pass();
    expect(() => walk({ x: 9, y: 9 })).toThrow(/not their turn/);
  });
  it("is stopped by a blow right before it leaves somebody's reach, or gives none after a Disengage", async () => {
    await ready({}, {}, { walter: { x: 9, y: 10 } });
    walk({ x: 9, y: 14 });
    const lines = linesNow(t.world, storyId);
    const blow = lines.findIndex((l) => l.attack?.personId === walter);
    expect(blow).toBeGreaterThan(0);
    expect(texts().join("\n")).toMatch(/Opportunity Attack, as Sam Calloway leaves their reach/);
    expect(at(sam)).toEqual({ x: 9, y: 14 });
    expect(near(sam)).toEqual([]);
    // The whole walk is one thing the player did.
    expect(linesToTakeBack(t.world, storyId)).toBe(lines.length - 2);
  });
  it("ends where a blow brings them down", async () => {
    await ready({ vitals: { ...vitals(9), hpMax: 3 } }, {}, { walter: { x: 9, y: 10 } });
    walk({ x: 9, y: 14 });
    expect(at(sam)).toEqual({ x: 9, y: 11 });
    expect(texts().join("\n")).toMatch(/gets no farther/);
  });
  it("with the Disengage action gives nobody an opening", async () => {
    await ready({}, {}, { walter: { x: 9, y: 10 } });
    walk({ x: 9, y: 14 }, { slips: true });
    expect(linesNow(t.world, storyId).some((l) => l.attack)).toBe(false);
    expect(turnLeftNow(t.world, storyId, sam)!.left.actions).toBe(0);
    expect(at(sam)).toEqual({ x: 9, y: 14 });
  });
  it("around somebody beside them gives none either", async () => {
    await ready({}, {}, { walter: { x: 9, y: 10 } });
    walk({ x: 10, y: 9 });
    expect(linesNow(t.world, storyId).some((l) => l.attack)).toBe(false);
    expect(near(sam)).toEqual([walter]);
  });
});

describe("a blow on a map", () => {
  it("is refused out of reach, and lands from beside them", async () => {
    await ready({}, {}, { walter: { x: 9, y: 8 } });
    expect(() => strike(sam, walter)).toThrow(/15 feet away, and this strikes 5 feet far/);
    expect(turnLeftNow(t.world, storyId, sam)!.left.actions).toBe(1);
    walk({ x: 9, y: 9 });
    expect(strike(sam, walter).attack!.hit).toBe(true);
  });
  it("shot past normal range has Disadvantage, beyond long range is none, and beside somebody is worse", async () => {
    await ready({ attacks: [bow] }, {}, { walter: { x: 9, y: 4 } });
    expect(strike(sam, walter, "Shortbow").attack).toMatchObject({ mode: "disadvantage" });
    pass();
    pass();
    put({ walter: { x: 9, y: 8 } });
    expect(strike(sam, walter, "Shortbow", { longRange: true, crowded: true }).attack).toMatchObject({ mode: "normal" });
    pass();
    pass();
    put({ walter: { x: 9, y: 10 } });
    expect(strike(sam, walter, "Shortbow").attack).toMatchObject({ mode: "disadvantage" });
  });
  it("has the cover the ground gives", async () => {
    await ready({ attacks: [bow] }, {}, { sam: { x: 2, y: 10 }, walter: { x: 4, y: 10 } }, "yard");
    expect(strike(sam, walter, "Shortbow").attack!.ac).toBe(12);
  });
  it("shoves somebody 5 feet straight away, and only from beside them", async () => {
    await ready({}, {}, { walter: { x: 9, y: 9 } });
    const shove = () => grab(t.world, storyId, { personId: sam, targetId: walter, does: "push" }, opts);
    expect(shove).toThrow(/10 feet away/);
    put({ walter: { x: 9, y: 10 } });
    bookDice.d20 = () => 1;
    shove();
    expect(at(walter)).toEqual({ x: 9, y: 9 });
    expect(near(sam)).toEqual([]);
  });
  it("drags whoever is held along, at twice the feet", async () => {
    await ready({}, {}, { walter: { x: 9, y: 10 } });
    bookDice.d20 = () => 1;
    grab(t.world, storyId, { personId: sam, targetId: walter, does: "grapple" }, opts);
    expect(() => walk({ x: 9, y: 15 })).toThrow(/cannot get there/);
    walk({ x: 9, y: 14 });
    expect(at(walter)).toEqual({ x: 9, y: 13 });
    expect(texts().at(-1)).toBe("Sam Calloway walks 15 feet (30 feet of movement), dragging Walter Brask along, and stands beside Walter Brask.");
  });
});

describe("the app's own fighter", () => {
  it("walks up and strikes", async () => {
    await ready({}, {}, { walter: { x: 9, y: 6 } });
    pass();
    play();
    expect(squaresApart(standOf(boardNow(t.world, storyId)!, walter)!, standOf(boardNow(t.world, storyId)!, sam)!)).toBe(1);
    expect(linesNow(t.world, storyId).find((l) => l.attack)?.attack).toMatchObject({ personId: walter, targetId: sam });
    expect(fightNow(t.world, storyId)!.turn).toBe(sam);
    // None of it is the player's to take back by itself.
    expect(linesToTakeBack(t.world, storyId)).toBe(linesNow(t.world, storyId).length - 2);
  });
  it("runs nearer when that is all it can do", async () => {
    await ready({}, {}, { sam: { x: 9, y: 15 }, walter: { x: 9, y: 0 } });
    pass();
    play();
    expect(linesNow(t.world, storyId).some((l) => l.attack)).toBe(false);
    expect(at(walter).y).toBe(12);
    expect(texts().join("\n")).toMatch(/Walter Brask runs 60 feet/);
  });
  it("shoots from where its shot is a good one, and stays out of the way", async () => {
    await ready({}, { attacks: [bow] });
    pass();
    play();
    const shot = linesNow(t.world, storyId).find((l) => l.attack)!;
    expect(shot.attack).toMatchObject({ how: "ranged", mode: "normal" });
    expect(feetApart(standOf(boardNow(t.world, storyId)!, walter)!, standOf(boardNow(t.world, storyId)!, sam)!)).toBe(20);
  });
  it("never walks out of somebody's reach", async () => {
    await ready({}, { attacks: [bow] }, { walter: { x: 9, y: 10 } });
    pass();
    play();
    expect(linesNow(t.world, storyId).filter((l) => l.attack).every((l) => l.attack!.personId === walter)).toBe(true);
    expect(near(sam)).toEqual([walter]);
  });
});

describe("a spell on a map", () => {
  const caster = (spells: string[]) => ({
    vitals: vitals(9),
    attacks: [fists],
    casting: { ability: "int", saveDc: 13, attack: 5, slots: [4, 3], spells: spells.map((name) => ({ name, how: "slot" })) },
  });
  it("is refused beyond its range, and cast within it", async () => {
    await ready(caster(["Magic Missile", "Burning Hands"]), {}, { sam: { x: 9, y: 11 }, walter: { x: 9, y: 4 } });
    const cast = (spell: string): DiceRoll => castSpell(t.world, storyId, { personId: sam, spell, targets: [walter] }, opts);
    expect(() => cast("Burning Hands")).toThrow(/15-foot Cone, and from here none catches Walter Brask/);
    cast("Magic Missile");
    expect(linesNow(t.world, storyId).some((l) => l.cast?.spell === "Magic Missile")).toBe(true);
  });
  it("Misty Step lets them choose a square they see within 30 feet, at no more cost", async () => {
    await ready(caster(["Misty Step"]), {}, { walter: { x: 9, y: 10 } });
    expect(() => walk({ x: 9, y: 15 }, { blink: true })).toThrow(/has not vanished/);
    castSpell(t.world, storyId, { personId: sam, spell: "Misty Step", targets: [] }, opts);
    expect(walkOf(t.world, storyId, sam)!.blink).toEqual({ feet: 30 });
    expect(() => walk({ x: 9, y: 3 }, { blink: true })).toThrow(/reaches 30/);
    walk({ x: 9, y: 5 }, { blink: true });
    expect(at(sam)).toEqual({ x: 9, y: 5 });
    expect(walkOf(t.world, storyId, sam)).toMatchObject({ feet: 30 });
    expect(walkOf(t.world, storyId, sam)!.blink).toBeUndefined();
    expect(linesNow(t.world, storyId).some((l) => l.attack)).toBe(false);
  });
});

describe("the way the screen shows", () => {
  it("is the way the server walks", async () => {
    await ready();
    const v = mapView(t.world, storyId)!;
    const way = wayTo(waysOf(v.ground, v.walks[0]!, v.walks[0]!.feet), v.walks[0]!, { x: 5, y: 8 })!;
    walk({ x: 5, y: 8 });
    expect(linesNow(t.world, storyId).at(-1)!.tell!.moved!.path).toEqual(way.path);
  });
  it("is drawn from where they stood before they walked", async () => {
    await ready();
    walk({ x: 9, y: 8 });
    expect(lastMoved(linesNow(t.world, storyId))).toEqual([[{ x: 9, y: 11 }, { x: 9, y: 10 }, { x: 9, y: 9 }, { x: 9, y: 8 }]]);
    put({ walter: { x: 3, y: 3 } });
    expect(lastMoved(linesNow(t.world, storyId))).toEqual([[{ x: 9, y: 4 }, { x: 3, y: 3 }]]);
  });
});

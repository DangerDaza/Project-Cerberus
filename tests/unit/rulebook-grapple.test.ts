// Grabbing, shoving, getting free and letting go (src/shared/rulebook-grapple.ts), and a weapon that has to be loaded.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GRAPPLE, dragCost, grabDc, grabWhy, handsWhy, heldBy, riderDone, type Grab } from "../../src/shared/rulebook-grapple.ts";
import { lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { LOADING } from "../../src/shared/rulebook-mastery.ts";
import { plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import { attackCost, feetLeft, turnsLeft, type Spends } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, linesNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const sheet = (more: Record<string, unknown> = {}): Sheet => ({ ...plainSheet(), ...more }) as Sheet;
const [ann, bo, cy] = [1, 2, 3];
const grip = (more: Partial<Given> = {}): Given => ({ what: "grappled", personId: bo, who: "Bo", by: ann, source: GRAPPLE, until: "fight", bound: true, escape: 13, ...more });
const start: LastingLine = { fight: { type: "start", turn: ann } };
const turn = (who: number): LastingLine => ({ fight: { type: "turn", turn: who } });
const weapon = (name: string) => ({ name, rider: "", damage: [] });

describe("the book's words", () => {
  const weapons = (() => {
    const raw = JSON.parse(readFileSync("rulebooks/srd-5.2.1/entries/weapons.json", "utf8")) as { entries?: unknown };
    return (Array.isArray(raw) ? raw : raw.entries) as { name: string; properties: string[] }[];
  })();
  const having = (p: string): string[] => weapons.filter((w) => w.properties.some((x) => x.startsWith(p))).map((w) => w.name);
  it("are the Weapons table's for Loading, and no Ammunition weapon is shot with one hand while the other holds somebody", () => {
    expect([...LOADING].sort()).toEqual(having("Loading").sort());
    for (const name of having("Ammunition")) expect(handsWhy(sheet(), [grip()], ann, weapon(name), "ranged"), name).toMatch(/two hands/);
  });

  it("set the number to beat: Strength, or a Monk's Dexterity while they have Martial Arts", () => {
    const scores = { ...plainSheet().scores, str: 14, dex: 18 };
    expect(grabDc(sheet({ scores, proficiency: 2 }))).toBe(12);
    const monk = { scores, proficiency: 2, character: { cls: "class:monk", level: 1 } };
    expect(grabDc(sheet(monk))).toBe(14);
    expect(grabDc(sheet({ ...monk, worn: { armor: "", shield: true } }))).toBe(12);
  });

  it("let nobody more than one size larger be grabbed or shoved, and ask for a free hand to hold with", () => {
    const at = (size: string, prone = false) => ({ sheet: sheet({ size }), name: "Bo", personId: bo, prone });
    const why = (does: "grapple" | "prone" | "push", target: ReturnType<typeof at>, on: Given[] = [], worn?: unknown) => grabWhy(does, sheet({ size: "medium", ...(worn ? { worn } : {}) }), target, on, ann);
    expect(why("grapple", at("large"))).toBe("");
    for (const does of ["grapple", "prone", "push"] as const) expect(why(does, at("huge"))).toMatch(/too large/);
    expect(why("prone", at("medium", true))).toMatch(/on the ground already/);
    expect(why("grapple", at("medium"), [grip()])).toMatch(/hold Bo already/);
    const other = grip({ personId: cy, who: "Cy" });
    expect(why("grapple", at("medium"), [other])).toBe("");
    expect(why("grapple", at("medium"), [other], { armor: "", shield: true })).toMatch(/no hand free/);
    expect(why("push", at("medium"), [other], { armor: "", shield: true })).toBe("");
  });

  it("leave one hand for a weapon while the other holds somebody", () => {
    const why = (name: string, how: "melee" | "ranged" = "melee", worn?: unknown) => handsWhy(sheet(worn ? { worn } : {}), [grip()], ann, weapon(name), how);
    expect(why("Longsword")).toBe("");
    expect(why("Greatsword")).toMatch(/two hands/);
    expect(why("Shortbow", "ranged")).toMatch(/two hands/);
    expect(why("Longsword", "melee", { armor: "", shield: true })).toMatch(/a hand/);
    expect(why("Unarmed Strike", "melee", { armor: "", shield: true })).toBe("");
    expect(handsWhy(sheet(), [grip()], cy, weapon("Greatsword"), "melee")).toBe("");
  });

  it("make dragging somebody cost twice, unless they are Tiny or two sizes smaller", () => {
    const by = sheet({ size: "large" });
    expect([dragCost(by, [sheet({ size: "medium" })]), dragCost(by, [sheet({ size: "small" })]), dragCost(sheet(), [sheet({ size: "tiny" })]), dragCost(by, [])]).toEqual([2, 1, 1, 1]);
  });

  it("are read from a stat block's own attack, and left alone where they ask for more", () => {
    expect(riderDone("If the target is a Large or smaller creature, it has the Grappled condition (escape DC 13) from one of two claws.")).toMatchObject({ does: { what: "grappled", size: "large", escape: 13, most: 2 }, left: "" });
    expect(riderDone("The target has the Grappled condition (escape DC 16), and it has the Restrained condition until the grapple ends.")?.does).toEqual({ what: "grappled", escape: 16, restrained: true });
    expect(riderDone("If the target is a Medium or smaller creature, it has the Prone condition. More.")).toEqual({ words: "If the target is a Medium or smaller creature, it has the Prone condition.", does: { what: "prone", size: "medium" }, left: "More." });
    expect(riderDone("If the target is a Medium or smaller creature, it has the Grappled condition (escape DC 13) from all eight tentacles.")?.does.most).toBe(1);
    // The Crocodile says in a sentence of its own that whoever it holds is held fast; what else it says stays words.
    expect(riderDone("If the target is a Medium or smaller creature, it has the Grappled condition (escape DC 12). While Grappled, the target has the Restrained condition.")).toMatchObject({ does: { what: "grappled", escape: 12, restrained: true }, left: "" });
    expect(riderDone("If the target is a Large or smaller creature, it has the Grappled condition (escape DC 15). While Grappled, the target has the Restrained condition and can’t be targeted by the crocodile’s Tail.")).toMatchObject({ does: { restrained: true }, left: "While Grappled, the target can’t be targeted by the crocodile’s Tail." });
    expect(riderDone("And the target has the Grappled condition (escape DC 20). Until the grapple ends, the target has the Restrained condition and can’t teleport.")).toMatchObject({ does: { what: "grappled", escape: 20, restrained: true }, left: "Until the grapple ends, the target can’t teleport." });
    expect(riderDone("If the boar moved 20+ feet straight toward it immediately before the hit, the target takes an extra 3 (1d6) Piercing damage and has the Prone condition.")).toBeNull();
    expect(riderDone("If the target is a Medium or smaller creature, the rug can give it the Grappled condition (escape DC 13) instead of dealing damage.")).toBeNull();
  });
});

describe("a grip", () => {
  const holds = (...lines: LastingLine[]): boolean => heldBy(lastingOf([start, { gives: [grip()] }, ...lines]), bo).length > 0;
  it("lasts from turn to turn, and ends when the two are parted", () => {
    expect(holds(turn(bo), turn(ann), turn(bo))).toBe(true);
    expect(holds({ away: [{ personId: bo }] })).toBe(false);
    expect(holds({ away: [{ personId: ann }] })).toBe(false);
    expect(holds({ away: [{ personId: bo, near: ann }] })).toBe(true);
    expect(holds({ attack: { personId: cy, targetId: bo, mastery: { name: "Push" } } })).toBe(false);
    expect(holds({ cast: { personId: bo, spell: "Misty Step", results: [] } })).toBe(false);
    expect(holds({ fight: { type: "leave", personId: ann, turn: cy, next: "Cy" } })).toBe(false);
  });
  it("ends when whoever has it goes down or is kept from acting, and not for a wound", () => {
    const blow = (state: string): LastingLine => ({ book: { type: "damage", personId: ann, taken: 5 }, stood: { before: { state: "up" }, after: { state } } });
    expect([holds(blow("up")), holds(blow("dying"))]).toEqual([true, false]);
    expect(holds({ gives: [grip({ what: "stunned", personId: ann, who: "Ann", by: cy })] })).toBe(false);
  });
  it("keeps whoever is on the ground there", () => {
    const down: LastingLine = { gives: [grip(), { ...grip({ what: "prone" }), escape: undefined } as unknown as Given] };
    expect(lastingOf([start, down, turn(bo)]).map((g) => g.what)).toContain("prone");
    expect(turnsLeft([start, down, turn(bo)] as never)(bo).gotUp).toBe(false);
    const freed: LastingLine = { lifts: [{ personId: bo, what: "grappled" }] };
    expect(lastingOf([start, down, freed, turn(bo)])).toEqual([]);
    expect(turnsLeft([start, down, freed, turn(bo)] as never)(bo).gotUp).toBe(true);
  });
});

describe("a weapon with Loading", () => {
  const five = sheet({ character: { cls: "class:fighter", level: 5 } });
  const shot = (spends: Omit<Spends, "personId">, name = "Heavy Crossbow") => ({ spends: { personId: ann, ...spends }, attack: { personId: ann, targetId: bo, name, how: "ranged" as const } });
  const next = (lines: Parameters<typeof turnsLeft>[0], name = "Heavy Crossbow") => attackCost(turnsLeft(lines)(ann), true, five, weapon(name), bo);
  it("shoots once in an Attack action, and leaves the rest of it to another", () => {
    const one = shot({ costs: ["attack"], attacks: 2 });
    expect(next([one])).toHaveProperty("problem", expect.stringMatching(/loaded again/));
    expect(next([one], "Longsword")).toEqual({ costs: ["attack"] });
    expect(next([shot({ costs: ["attack"], attacks: 2 }, "Longbow")], "Longbow")).toEqual({ costs: ["attack"] });
  });
  it("shoots again with another action, which is a whole new one", () => {
    const lines = [shot({ costs: ["attack"], attacks: 2 }), { spends: { personId: ann, costs: [], gives: { action: 1 } } }];
    const again = next(lines) as Omit<Spends, "personId">;
    expect(again).toEqual({ costs: ["attack"], attacks: 2, fresh: true });
    const after = turnsLeft([...lines, shot(again)])(ann);
    expect([after.actions, after.attacks, after.shot]).toEqual([0, 1, ["Heavy Crossbow"]]);
  });
  it("shoots as often as a stat block's own Multiattack says", () => {
    const captain = sheet({ multiattack: "The bandit makes two attacks, using Scimitar and Pistol in any combination.", attacks: [weapon("Scimitar"), weapon("Pistol")] });
    const first = attackCost(turnsLeft([])(ann), true, captain, weapon("Pistol"), bo) as Omit<Spends, "personId">;
    expect(attackCost(turnsLeft([shot(first, "Pistol")])(ann), true, captain, weapon("Pistol"), bo)).toMatchObject({ costs: ["attack"] });
  });
});

describe("in a fight", () => {
  let t: TestApp;
  let storyId: number;
  let sam: number;
  let walter: number;
  const kept = { ...bookDice };
  const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  const vitals = (initiative: number) => ({ hpMax: 60, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const opts = { writing: false };
  const ready = async (samMore: Record<string, unknown> = {}, walterMore: Record<string, unknown> = {}): Promise<void> => {
    setSheet(t.world, sam, { vitals: vitals(9), attacks: [fists], ...samMore } as never);
    setSheet(t.world, walter, { vitals: vitals(1), attacks: [fists], ...walterMore } as never);
    storyId = await startStory(t, ["Walter Brask"]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }] }, opts);
  };
  const does = (personId: number, targetId: number, way: Grab): DiceRoll => grab(t.world, storyId, { personId, targetId, does: way }, opts);
  const pass = (): void => fightDo(t.world, storyId, { do: "next" }, opts);
  const has = (id: number): string[] => countedConditions(t.world, storyId, id).map((c) => c.name);
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 5;
    bookDice.die = () => 2;
    // Enemies go by the plain rules for a turn here, which are what these tests are about (docs/rulebook.md R210).
    setSetting(t.world, { mode: "full", foesPlain: true });
    sam = personId(t.world, "Sam Calloway");
    walter = personId(t.world, "Walter Brask");
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  it("holds somebody in place of a blow, until they get free with their action", async () => {
    await ready();
    const line = does(sam, walter, "grapple");
    expect(line.spends).toMatchObject({ personId: sam, costs: ["attack"] });
    expect(line.use!.saves![0]).toMatchObject({ targetId: walter, dc: 10, success: false });
    expect(has(walter)).toEqual(["Grappled"]);
    expect(vitalsNow(t.world, storyId, walter).speed).toBe(0);
    // The narrator's line has no name of a condition in it.
    expect(t.play.getState(t.world, storyId).messages.at(-1)!.text).not.toMatch(/grappled|condition/i);
    expect(() => does(sam, walter, "prone")).toThrow(/one attack/);
    pass();
    expect(does(walter, sam, "escape").use!.saves![0]!.success).toBe(false);
    expect(turnLeftNow(t.world, storyId, walter)!.left.actions).toBe(0);
    expect(() => does(walter, sam, "escape")).toThrow(/action is used/);
    pass();
    pass();
    bookDice.d20 = () => 15;
    does(walter, sam, "escape");
    expect(has(walter)).toEqual([]);
    expect(vitalsNow(t.world, storyId, walter).speed).toBe(30);
  });

  it("does nothing when the saving throw is made, made with the better of the two abilities", async () => {
    await ready({}, { scores: { ...plainSheet().scores, dex: 20 } });
    const save = does(sam, walter, "grapple").use!.saves![0]!;
    expect(save).toMatchObject({ ability: "dex", bonus: 5, success: true });
    expect(has(walter)).toEqual([]);
  });

  it("is let go at any time, for nothing, and only by whoever holds", async () => {
    await ready();
    does(sam, walter, "grapple");
    pass();
    expect(() => does(walter, sam, "release")).toThrow(/not holding/);
    expect(does(sam, walter, "release").spends).toBeUndefined();
    expect(has(walter)).toEqual([]);
  });

  it("knows whom a held one strikes worse, without being told", async () => {
    await ready();
    does(sam, walter, "grapple");
    pass();
    expect(attackWith(t.world, storyId, { personId: walter, targetId: sam, attack: "Fists" }, opts).attack!.mode).toBe("normal");
  });

  it("puts somebody on the ground, who gets up as their turn begins unless they are held", async () => {
    await ready({ character: { cls: "class:fighter", level: 5, background: null, species: null, choices: null } });
    does(sam, walter, "grapple");
    does(sam, walter, "prone");
    expect(has(walter).sort()).toEqual(["Grappled", "Prone"]);
    pass();
    expect(has(walter).sort()).toEqual(["Grappled", "Prone"]);
    does(sam, walter, "release");
    pass();
    expect(attackWith(t.world, storyId, { personId: sam, targetId: walter, attack: "Fists" }, opts).attack!.mode).toBe("advantage");
    pass();
    expect(has(walter)).toEqual([]);
    expect(feetLeft(turnLeftNow(t.world, storyId, walter)!.left, 30)).toBe(15);
  });

  it("drives somebody off, out of any grip", async () => {
    await ready({ character: { cls: "class:fighter", level: 5, background: null, species: null, choices: null } });
    does(sam, walter, "grapple");
    does(sam, walter, "push");
    expect(lastingNow(t.world, storyId)).toEqual([]);
  });

  it("is refused outside a fight, on somebody else's turn, and at nobody's grip", async () => {
    await ready();
    expect(() => does(walter, sam, "grapple")).toThrow(/not their turn/);
    expect(() => does(sam, walter, "escape")).toThrow(/not holding/);
    fightDo(t.world, storyId, { do: "end" }, opts);
    expect(() => does(sam, walter, "grapple")).toThrow(/not in a fight/);
  });

  it("comes of a stat block's own attack by itself", async () => {
    const claw = { ...fists, name: "Claw", rider: "If the target is a Large or smaller creature, it has the Grappled condition (escape DC 14) from one of two claws." };
    bookDice.d20 = () => 12;
    await ready({}, { attacks: [claw] });
    pass();
    const line = attackWith(t.world, storyId, { personId: walter, targetId: sam, attack: "Claw" }, opts);
    expect(line.attack).toMatchObject({ rider: "", lays: "Walter Brask has hold of Sam Calloway, who cannot move away." });
    expect(line.gives).toMatchObject([{ what: "grappled", escape: 14 }]);
    pass();
    expect(does(sam, walter, "escape").use!.saves![0]).toMatchObject({ dc: 14, targetId: sam });
  });

  it("has the app shoot a crossbow once, and stop", async () => {
    const crossbow = { ...fists, name: "Heavy Crossbow", reach: "ranged", span: "range 100/400 ft." };
    await ready({}, { attacks: [crossbow], character: { cls: "class:fighter", level: 5, background: null, species: null, choices: null } });
    pass();
    fightDo(t.world, storyId, { do: "play", personId: walter }, opts);
    expect(linesNow(t.world, storyId).filter((l) => l.attack).map((l) => l.attack!.name)).toEqual(["Heavy Crossbow"]);
  });
});

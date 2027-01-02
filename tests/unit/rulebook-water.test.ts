// A fight under water (docs/rulebook.md R284), by the words of playing-the-game/combat/underwater-combat, of swimming,
// suffocation and burning in the rules glossary, and of the stat blocks that breathe water.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { srd } from "../../src/server/rulebook/library.ts";
import { tells } from "../../src/server/rulebook/clings.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { onFire } from "../../src/shared/rulebook-fire.ts";
import { boardNow, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { isSunk } from "../../src/server/rulebook/water.ts";
import { UNARMED } from "../../src/shared/rulebook-attack.ts";
import { groundFromWords } from "../../src/shared/rulebook-ground-make.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { runningOf, waterOf } from "../../src/shared/rulebook-map.ts";
import { AIRLESS, breathRounds, lacksAir } from "../../src/shared/rulebook-water.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const says = (id: string): string => plain(JSON.stringify(book.section(id)!.section));
const entry = (name: string): CreatureEntry => (book.ofKind("creature") as CreatureEntry[]).find((e) => e.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Water Breathing", "Fly", "Fire Bolt"])));
afterEach(() => f.done());

const vit = (id: number) => vitalsNow(f.t.world, f.storyId, id);
const walks = (id: number) => walkOf(f.t.world, f.storyId, id)!;
const airless = (id: number): string[] => lastingNow(f.t.world, f.storyId).filter((g) => g.personId === id && g.source === AIRLESS).map((g) => g.what);
/** Sam and Walter side by side, and Sarah by Sam. */
async function stands(ground: string, at: [number, number] = [4, 5]): Promise<void> {
  await f.begin(ground);
  const [x, y] = at;
  f.put(f.sam, x, y);
  f.put(f.sarah, x, y + 1);
  f.put(f.walter, x + 1, y);
}
const swords = [blow("Longsword"), blow("Spear", 6, "Piercing"), blow("Light Crossbow", 8, "Piercing", "ranged")];

describe("the book on fighting under water", () => {
  it("says what the code follows", () => {
    const combat = ["impeded-weapons", "fire-resistance"].map((s) => says(`playing-the-game/combat/underwater-combat/${s}`)).join(" ");
    for (const words of [
      "When making a melee attack roll with a weapon underwater, a creature that lacks a Swim Speed has Disadvantage on the attack roll unless the weapon deals Piercing damage.",
      "A ranged attack roll with a weapon underwater automatically misses a target beyond the weapon's normal range, and the attack roll has Disadvantage against a target within normal range.",
      "Anything underwater has Resistance to Fire damage",
    ])
      expect(combat).toContain(words);
    expect(says("rules-glossary/rules-definitions/swimming")).toContain("While you're swimming, each foot of movement costs 1 extra foot (2 extra feet in Difficult Terrain). You ignore this extra cost if you have a Swim Speed and use it to swim.");
    const choking = says("rules-glossary/rules-definitions/suffocation-hazard");
    expect(choking).toContain("A creature can hold its breath for a number of minutes equal to 1 plus its Constitution modifier (minimum of 30 seconds) before suffocation begins.");
    expect(choking).toContain("When a creature can breathe again, it removes all levels of Exhaustion it gained from suffocating.");
    expect(says("rules-glossary/rules-definitions/burning-hazard")).toContain("The fire also goes out if it is doused, submerged, or suffocated.");
  });
  it("gives a breath its length", () => {
    expect([1, 8, 10, 14, 20].map(breathRounds)).toEqual([5, 5, 10, 30, 60]);
  });
  it("has whoever breathes only water lack air out of it, and the rest under it", () => {
    const lungs = { water: false, gills: false, holds: false };
    expect([undefined, "in" as const, "under" as const].map((d) => lacksAir(lungs, d))).toEqual([false, false, true]);
    expect([undefined, "in" as const, "under" as const].map((d) => lacksAir({ ...lungs, water: true, gills: true }, d))).toEqual([true, false, false]);
    expect(lacksAir({ ...lungs, holds: true }, "under")).toBe(false);
  });
});

describe("in deep water", () => {
  it("each foot costs one more, and none with a Swim Speed", async () => {
    f.sheet("sarah", { vitals: vitals(60, { speed: 20, swim: 40 }) });
    await stands("shore");
    expect(isSunk(f.t.world, f.storyId, f.sam)).toBe(true);
    const sam = walks(f.sam);
    const to = { x: 1, y: 5 };
    expect(wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, sam, sam.feet), sam, to)!.feet).toBe(30);
    f.next();
    const sarah = walks(f.sarah);
    expect([vit(f.sarah).speed, sarah.feet, sarah.gaits]).toEqual([40, 40, { land: [20, 40], water: [40, 80] }]);
    walkTo(f.t.world, f.storyId, { personId: f.sarah, to: { x: 1, y: 6 } }, quiet);
    expect(walks(f.sarah).feet).toBe(25);
  });

  it("whoever swims faster than they walk goes no farther on land than they walk", async () => {
    f.sheet("sam", { vitals: vitals(60, { speed: 20, swim: 40 }) });
    await stands("shore", [7, 0]);
    f.put(f.sam, 11, 8);
    f.put(f.walter, 15, 14);
    const v = walks(f.sam);
    const ways = waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet);
    expect(wayTo(ways, v, { x: 15, y: 7 })!.feet).toBe(20);
    expect(wayTo(ways, v, { x: 16, y: 7 })).toBeNull();
  });

  it("a weapon drags there, unless it pierces or its bearer swims", async () => {
    f.sheet("sam", { attacks: swords });
    f.sheet("walter", { attacks: swords, vitals: vitals(200, { swim: 30 }) });
    await stands("shore");
    const cut = f.hit(f.sam, f.walter, "Longsword");
    expect(cut.attack?.mode).toBe("disadvantage");
    expect(JSON.stringify(cut.attack)).toContain("Longsword: under water it has Disadvantage, with no Swim Speed and no Piercing damage.");
    f.next();
    f.until(f.sam);
    expect(f.hit(f.sam, f.walter, "Spear").attack?.mode).toBe("normal");
    f.next();
    f.until(f.sam);
    expect(f.hit(f.sam, f.walter, UNARMED).attack?.mode).toBe("normal");
    f.next();
    f.until(f.walter);
    expect(f.hit(f.walter, f.sam, "Longsword").attack?.mode).toBe("normal");
  });

  it("no weapon drags for whoever is on dry land, or in the shallows", async () => {
    f.sheet("sam", { attacks: swords });
    await stands("shore", [7, 0]);
    expect(isSunk(f.t.world, f.storyId, f.sam)).toBe(false);
    expect(f.hit(f.sam, f.walter, "Longsword").attack?.mode).toBe("normal");
  });

  it("a shot has Disadvantage, and gets nowhere past its normal range", async () => {
    f.sheet("sam", { attacks: [{ ...blow("Light Crossbow", 8, "Piercing", "ranged"), span: "range 30/320 ft." }] });
    await stands("shore");
    f.put(f.sarah, 0, 15);
    f.put(f.walter, 10, 5);
    expect(f.hit(f.sam, f.walter, "Light Crossbow").attack?.mode).toBe("disadvantage");
    f.next();
    f.until(f.sam);
    f.put(f.walter, 12, 5);
    expect(() => f.hit(f.sam, f.walter, "Light Crossbow")).toThrow("Walter Brask is 40 feet away, and under water a Light Crossbow misses everybody more than 30 feet away.");
  });

  it("halves fire, and puts it out", async () => {
    await stands("shore");
    const was = f.hp(f.walter);
    f.dies(7);
    f.cast("Fire Bolt", [f.walter]);
    const roll = f.last().dice;
    expect(JSON.stringify(roll)).toContain("Resists Fire damage: halved.");
    expect(was - f.hp(f.walter)).toBe(Math.floor((4 * 7) / 2));
  });

  it("whoever is set on fire there burns no longer, and whoever walks in with it neither", async () => {
    await stands("shore", [7, 0]);
    f.put(f.sam, 8, 5);
    const burns = (id: number): boolean => onFire(lastingNow(f.t.world, f.storyId), id);
    const alight = (id: number, who: string) => tells(f.t.world, f.storyId, `${who} burns.`, { gives: [{ what: "burning", personId: id, who, by: f.walter, source: "Burning", until: "fight" }] });
    alight(f.sam, "Sam Calloway");
    expect(burns(f.sam)).toBe(true);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 5, y: 5 } }, quiet);
    expect(burns(f.sam)).toBe(false);
    expect(f.last().text).toBe("The water puts out the fire on Sam Calloway.");
    f.put(f.sarah, 2, 2);
    alight(f.sarah, "Sarah");
    f.next();
    expect(burns(f.sarah)).toBe(false);
  });

  it("nobody runs out of breath where there is air over the water", async () => {
    await stands("shore");
    for (let n = 0; n < 4; n++) f.next();
    expect(airless(f.sam)).toEqual([]);
  });

  it("whoever flies is over it, and no weapon drags", async () => {
    f.sheet("sam", { attacks: swords, vitals: vitals(60, { fly: { feet: 60, hover: true } }) });
    await stands("shore");
    expect(isSunk(f.t.world, f.storyId, f.sam)).toBe(false);
    expect(walks(f.sam).feet).toBe(60);
    expect(f.hit(f.sam, f.walter, "Longsword").attack?.mode).toBe("normal");
  });
});

describe("where all of it is under water", () => {
  it("nobody flies, and everybody swims", async () => {
    f.sheet("sam", { vitals: vitals(60, { fly: { feet: 60, hover: true } }) });
    await stands("under", [9, 9]);
    expect(isSunk(f.t.world, f.storyId, f.sam)).toBe(true);
    expect(vit(f.sam).speed).toBe(30);
    const v = walks(f.sam);
    expect(v.feet).toBe(30);
    expect(wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet), v, { x: 6, y: 9 })!.feet).toBe(30);
  });

  it("breath runs out, and comes back with Water Breathing", async () => {
    f.sheet("sarah", { scores: { str: 10, dex: 10, con: 8, int: 10, wis: 10, cha: 10 } });
    f.sheet("walter", { features: ["breathes-water"] });
    await stands("under", [9, 9]);
    f.next();
    expect(f.lines().some((l) => l.text === "Sam Calloway holds their breath: it lasts a minute.")).toBe(true);
    f.next();
    expect(f.lines().some((l) => l.text === "Sarah holds their breath: it lasts half a minute.")).toBe(true);
    expect([airless(f.sam), airless(f.sarah), airless(f.walter)]).toEqual([["breath"], ["breath"], []]);
    // Five rounds from the first on, and the first level as the sixth turn ends.
    for (let n = 0; n < 4; n++) {
      f.until(f.sam);
      f.next();
      f.until(f.sarah);
      f.next();
      expect(airless(f.sarah)).toEqual(["breath"]);
    }
    f.until(f.sam);
    f.next();
    f.until(f.sarah);
    f.next();
    expect(airless(f.sarah)).toContain("choking");
    expect(f.lines().some((l) => l.text.includes("Sarah has no breath left."))).toBe(true);
    expect(f.held(f.sarah).find((g) => g.what === "choking")?.amount).toBe(1);
    expect(f.lines().some((l) => l.text.includes("Sarah cannot breathe, and begins to weaken."))).toBe(true);
    f.until(f.sam);
    f.cast("Water Breathing", [f.sam, f.sarah]);
    f.next();
    expect([airless(f.sam), airless(f.sarah)]).toEqual([[], []]);
    expect(vit(f.sarah).speed).toBe(30);
  });

});

describe("stat blocks in the water", () => {
  it("begin where they can breathe, and hold their breath out of it", async () => {
    f.sheet("walter", beast("Hunter Shark") as never);
    await f.begin("shore");
    expect(isSunk(f.t.world, f.storyId, f.walter)).toBe(true);
    expect(walks(f.walter).walker.swims).toBe(true);
    f.until(f.walter);
    f.next();
    expect(airless(f.walter)).toEqual([]);
    f.put(f.walter, 13, 3);
    f.until(f.walter);
    f.next();
    expect(airless(f.walter)).toEqual(["breath"]);
    expect(f.lines().some((l) => l.text === "Walter Brask is out of the water and holds its breath: it lasts 3 minutes.")).toBe(true);
  });

  it("have the swim of the book, and the breath", () => {
    expect(beast("Hunter Shark").features).toEqual(expect.arrayContaining(["breathes-water", "water-only"]));
    expect(beast("Crocodile").features).toContain("long-breath");
    expect(beast("Giant Octopus").features).toEqual(expect.arrayContaining(["breathes-water", "water-only", "long-breath"]));
    expect(beast("Crocodile").vitals?.swim).toBe(30);
  });

  it("scald in the water as they do out of it, with steam", async () => {
    f.sheet("walter", beast("Steam Mephit") as never);
    await stands("shore");
    f.until(f.walter);
    f.d20s(1);
    f.dies(4);
    const { useFeature, usesView } = await import("../../src/server/rulebook/uses.ts");
    const act = usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.name.startsWith("Steam Breath"))!;
    const was = f.hp(f.sam);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: act.id, targets: [f.sam] }, quiet);
    expect(vit(f.sam).doused).toBe(true);
    expect(was - f.hp(f.sam)).toBe(8);
  });
});

describe("a ground drawn from the story's words", () => {
  it("has deep water by a shore, which does not run", () => {
    const shore = groundFromWords({ place: "The beach below the cliff" }, 3);
    expect(shore.rows.join("")).toMatch(/D/);
    expect(waterOf(shore).length).toBeGreaterThan(40);
    expect(runningOf(shore)).toEqual(new Set());
  });
  it("is under water only where the place is", () => {
    expect(groundFromWords({ place: "A coral reef under the waves" }, 3).deep).toBe(true);
    expect(groundFromWords({ place: "The mill", told: "The coin sank under the water." }, 3).deep).toBeUndefined();
  });
});

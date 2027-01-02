// What a stat block leaves to whoever runs the game, and the water a Fire Elemental cannot bear (docs/rulebook.md R259).
// Each is held against the rule book's own sentence, then played by people with names.

import { afterEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { withFilled } from "../../src/shared/rulebook-encounter.ts";
import { DRAGONS } from "../../src/shared/rulebook-born.ts";
import { hurtsSays, standOf, wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import { gmChoice, namedChoice, withChoice } from "../../src/shared/rulebook-gm-choice.ts";
import { GROUNDS } from "../../src/shared/rulebook-grounds.ts";
import { groundFromWords } from "../../src/shared/rulebook-ground-make.ts";
import { waterOf } from "../../src/shared/rulebook-map.ts";
import { readOwnGround } from "../../src/shared/rulebook-own-ground.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import { useAct } from "../../src/server/rulebook/acts.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetOf } from "../../src/server/rulebook/light.ts";
import { bringOpponents } from "../../src/server/rulebook/opponents.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const beast = (name: string, choice?: string): Sheet => ((as) => sheetFromStatBlock(as.entry, as.block).sheet as Sheet)(withChoice(entry(name), block(name), choice));
const says = (name: string, line: string): string => plain(block(name).sections.flatMap((s) => s.entries).find((e) => e.name.startsWith(line))!.text);
const quiet = { writing: false };
const BREATH = "Dragon's Breath";

describe("what the book leaves open", () => {
  it("is a Half-Dragon's dragon and how a Swarm of Insects gets about, and a Commoner's trade is the one left to the story", () => {
    expect(says("Half-Dragon", "Draconic Origin")).toBe(
      "The half-dragon is related to a type of dragon associated with one of the following damage types (GM's choice): Acid, Cold, Fire, Lightning, or Poison. This choice affects other aspects of the stat block.",
    );
    expect(plain(entry("Swarm of Insects").fields.Speed!)).toBe("20 ft., Climb or Fly 20 ft. (GM's choice)");
    const open = (book.ofKind("creature") as CreatureEntry[]).filter((e) => {
      const words = JSON.stringify([e.fields, book.entry(e.id)?.statBlock?.sections ?? []]);
      return /GM.s choice/.test(words);
    });
    expect(open.map((e) => e.name).sort()).toEqual(["Commoner", "Half-Dragon", "Swarm of Insects"]);
    expect(open.filter((e) => gmChoice(e.id)).map((e) => e.name).sort()).toEqual(["Half-Dragon", "Swarm of Insects"]);
    expect(gmChoice(entry("Half-Dragon").id)!.options.map((o) => o.id)).toEqual(["Acid", "Cold", "Fire", "Lightning", "Poison"]);
    expect(gmChoice(entry("Half-Dragon").id)!.options.flatMap((o) => DRAGONS.filter((d) => o.name.includes(d.name))).length).toBe(DRAGONS.length);
  });

  it("gives a Half-Dragon its Resistance, its claw and its breath", () => {
    for (const kind of ["Acid", "Cold", "Fire", "Lightning", "Poison"]) {
      const s = beast("Half-Dragon", kind);
      expect(s.vitals!.resist).toEqual([kind]);
      expect(s.attacks!.find((a) => a.name === "Claw")!.damage).toMatchObject([{ count: 1, sides: 4, plus: 4, kind: "Slashing" }, { count: 2, sides: 6, plus: 0, kind }]);
      expect(actsOf(s).find((a) => plain(a.name) === BREATH)).toMatchObject({ ability: "dex", dc: 14, half: true, damage: [{ count: 8, sides: 6, kind }] });
    }
    // Nothing chosen: the stat block is as the book prints it.
    expect(beast("Half-Dragon").vitals!.resist).toEqual([]);
    expect(beast("Half-Dragon", "Thunder")).toEqual(beast("Half-Dragon"));
  });

  it("gives a Swarm of Insects its wings, or none", () => {
    expect(beast("Swarm of Insects", "Fly").vitals!.fly).toMatchObject({ feet: 20 });
    expect(beast("Swarm of Insects", "Climb").vitals!.fly).toBeUndefined();
  });

  it("is read off the story's own words where they say it", () => {
    const [half, swarm] = [entry("Half-Dragon").id, entry("Swarm of Insects").id];
    expect(namedChoice(half, "the red half-dragon who runs the quarry")).toBe("Fire");
    expect(namedChoice(half, "Copper-scaled sentries")).toBe("Acid");
    expect(namedChoice(half, "a half-dragon that breathes frost")).toBe("Cold");
    expect(namedChoice(half, "a half-dragon warming his hands at the fire")).toBeUndefined();
    expect(namedChoice(swarm, "a cloud of hornets")).toBe("Fly");
    expect(namedChoice(swarm, "centipedes under the floor")).toBe("Climb");
    expect(namedChoice("creature:ogre", "a red ogre that flies")).toBeUndefined();
    const filled = withFilled([], { list: [{ id: half, name: "Half-Dragon", challenge: null, count: 1, why: "the white half-dragon at the gate" }], missing: [] } as never);
    expect(filled.list[0]!.choice).toBe("Cold");
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  afterEach(() => f.done());
  const bring = (list: unknown) => bringOpponents(f.t.world, f.storyId, { list }, quiet, { book, setCast: (input) => f.t.play.setCast(f.t.world, f.storyId, input) });

  it("a Half-Dragon is brought in with what was picked, and with what the dice say where nothing was", async () => {
    f = spellFight([]);
    await f.begin("open", "sun");
    const [red] = bring([{ id: entry("Half-Dragon").id, count: 1, choice: "Fire" }]);
    expect(sheetOf(f.t.world, red!.id).vitals!.resist).toEqual(["Fire"]);
    expect(f.t.world.getPerson(red!.id)!.summary).toBe("A half-dragon: medium dragon. It has the blood of a dragon that breathes fire.");
    // Every other die is a 2: the second of the five.
    const two = bring([{ id: entry("Half-Dragon").id, count: 2 }]);
    expect(two.map((m) => sheetOf(f.t.world, m.id).vitals!.resist)).toEqual([["Cold"], ["Cold"]]);
    expect(() => bring([{ id: entry("Half-Dragon").id, count: 1, choice: "Thunder" }])).toThrow("The rule book leaves no such choice for Half-Dragon.");
    expect(() => bring([{ id: entry("Ogre").id, count: 1, choice: "Fire" }])).toThrow("The rule book leaves no such choice for Ogre.");
  });

  it("its claw and its breath burn, and whoever resists fire takes half of that", async () => {
    f = spellFight([]);
    f.sheet("sam", { ...beast("Half-Dragon", "Fire"), casting: undefined });
    f.sheet("walter", { vitals: vitals(200, { resist: ["Fire"] }), attacks: [blow("Club", 4, "Bludgeoning")] });
    await f.begin("open", "sun");
    f.put(f.sam, 5, 5);
    f.put(f.walter, 6, 5);
    f.d20s(15);
    const was = f.hp(f.walter);
    f.hit(f.sam, f.walter, "Claw");
    // 1d4 + 4 Slashing with a 2 is 6, and 2d6 Fire with two 2s is 4, halved to 2.
    expect(was - f.hp(f.walter)).toBe(8);
    f.next();
    f.until(f.sam);
    f.d20s(2);
    useAct(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}${BREATH}`, targets: [f.walter] }, quiet);
    // 8d6 of 2 each is 16, halved for whoever resists it.
    expect(was - f.hp(f.walter)).toBe(16);
  });
});

describe("what hurts a Fire Elemental", () => {
  it("is the book's own sentence, and the map's own water", () => {
    expect(says("Fire Elemental", "Water Susceptibility")).toBe("The elemental takes 3 (1d6) Cold damage for every 5 feet the elemental moves in water or for every gallon of water splashed on it.");
    expect(traitOf(beast("Fire Elemental"), "douses")).toMatchObject({ name: "Water Susceptibility", does: { part: { count: 1, sides: 6, kind: "Cold" }, feet: 5 } });
    const ford = GROUNDS.find((g) => g.id === "ford")!;
    expect(waterOf(ford).length).toBeGreaterThan(40);
    expect(GROUNDS.filter((g) => waterOf(g).length > 0).map((g) => g.id)).toEqual(["ford", "shore", "under"]);
    expect(waterOf(groundFromWords({ place: "The riverbank below the mill" }, 1)).length).toBeGreaterThan(20);
    expect(waterOf(groundFromWords({ place: "A garden with a pond" }, 1)).length).toBeGreaterThan(0);
    const own = { name: "The weir", rows: ["......", "..ww..", "..ww..", "......", "......", "......"], begins: { with: { x: 0, y: 0 }, against: { x: 5, y: 5 } } };
    expect(waterOf(readOwnGround(own).ground!)).toEqual(["2,1", "3,1", "2,2", "3,2"]);
  });
});

describe("a Fire Elemental and water", () => {
  let f: SpellFight;
  afterEach(() => f.done());
  const at = (who: number) => ((s) => s && [s.x, s.y])(standOf(boardNow(f.t.world, f.storyId)!, who));
  const way = (who: number, x: number, y: number) => ((v) => wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet), v, { x, y })!)(walkOf(f.t.world, f.storyId, who)!);
  const walks = (who: number, x: number, y: number): boolean => walkWay(f.t.world, f.storyId, who, way(who, x, y));
  const fire = (hp?: number): Sheet => ((s) => ({ ...s, casting: undefined, vitals: { ...s.vitals!, initiative: 0, ...(hp ? { hpMax: hp } : {}) } }))(beast("Fire Elemental"));

  it("each 5 feet through the ford deal it 1d6, and a way round is taken where there is one", async () => {
    f = spellFight([]);
    f.sheet("sam", { ...fire() });
    await f.begin("ford", "sun");
    f.put(f.sam, 12, 4, "large");
    f.put(f.sarah, 1, 1);
    f.put(f.walter, 1, 14);
    const through = way(f.sam, 12, 6);
    expect(through.hurts).toHaveLength(2);
    expect(hurtsSays(walkOf(f.t.world, f.storyId, f.sam)!.areas, through.hurts)).toBe("1d6 Cold damage twice in the water");
    const was = f.hp(f.sam);
    expect(walks(f.sam, 12, 6)).toBe(true);
    expect(at(f.sam)).toEqual([12, 6]);
    expect(was - f.hp(f.sam)).toBe(4);
    expect(f.lines().map((l) => l.text).join("\n")).toContain("Water Susceptibility: 1d6 Cold damage for 5 feet of water, 2.");
    // Nobody else minds.
    expect(walkOf(f.t.world, f.storyId, f.walter)!.areas).toEqual([]);
  });

  it("the dry way over the ford costs it nothing", async () => {
    f = spellFight([]);
    f.sheet("sam", { ...fire() });
    await f.begin("ford", "sun");
    f.put(f.sam, 6, 4, "large");
    f.put(f.sarah, 1, 1);
    f.put(f.walter, 1, 14);
    expect(way(f.sam, 6, 10).hurts).toEqual([]);
    const was = f.hp(f.sam);
    expect(walks(f.sam, 6, 10)).toBe(true);
    expect(f.hp(f.sam)).toBe(was);
  });

  it("goes out in the water when that is the last of it, and gets no farther", async () => {
    f = spellFight([]);
    f.sheet("walter", { ...fire(3) });
    await f.begin("ford", "sun");
    f.put(f.walter, 12, 4, "large");
    f.put(f.sam, 1, 1);
    f.put(f.sarah, 1, 2);
    f.until(f.walter);
    expect(walks(f.walter, 12, 7)).toBe(false);
    expect(at(f.walter)).toEqual([12, 6]);
    expect(f.hp(f.walter)).toBe(0);
  });
});

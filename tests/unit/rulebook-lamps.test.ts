// Torches, lamps and candles, and the spells that give light (src/shared/rulebook-lamps.ts,
// src/server/rulebook/lamps.ts; docs/rulebook.md R245). Each against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { UseRequest } from "../../src/shared/rulebook-classes.ts";
import { AREA_GLOWS, DARK_ENDS, DAY_ENDS, LAMPS, SPELL_GLOWS, glowWords, lampNamed } from "../../src/shared/rulebook-lamps.ts";
import { litBy } from "../../src/shared/rulebook-lit.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { darkvisionOf, inSun, lightView, lightWhere } from "../../src/server/rulebook/lit.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { sightOf, unseenNow } from "../../src/server/rulebook/sight.ts";
import { stanceNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const gear = (id: string): string =>
  book
    .section(`equipment/adventuring-gear/${id}`)!
    .section.blocks.map((b: RuleBlock) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const quiet = { writing: false };

describe("what the book says", () => {
  const lamp = (name: string) => lampNamed(name)!;
  it("of what is carried to see by", () => {
    const [torch, oil, hooded, bulls, candle] = LAMPS.map((l) => l.glow) as [(typeof LAMPS)[0]["glow"], (typeof LAMPS)[0]["glow"], (typeof LAMPS)[0]["glow"], (typeof LAMPS)[0]["glow"], (typeof LAMPS)[0]["glow"]];
    expect(gear("torch-1-cp")).toContain(`A Torch burns for 1 hour, casting Bright Light in a ${torch.bright}-foot radius and Dim Light for an additional ${torch.dim} feet.`);
    expect(gear("torch-1-cp")).toContain("you can attack with the Torch, using it as a Simple Melee weapon. On a hit, the target takes 1 Fire damage.");
    expect(gear("lamp-5-sp")).toContain(`Bright Light in a ${oil.bright}-foot radius and Dim Light for an additional ${oil.dim} feet.`);
    expect(gear("lantern-hooded-5-gp")).toContain(`Bright Light in a ${hooded.bright}-foot radius and Dim Light for an additional ${hooded.dim} feet.`);
    expect(gear("lantern-hooded-5-gp")).toContain(`As a Bonus Action, you can lower the hood, reducing the light to Dim Light in a ${lamp("Lantern").low!.dim}-foot radius, or raise it again.`);
    expect(gear("lantern-bullseye-10-gp")).toContain(`Bright Light in a ${bulls.bright}-foot Cone and Dim Light for an additional ${bulls.dim} feet.`);
    expect(gear("candle-1-cp")).toContain(`For 1 hour, a lit Candle sheds Bright Light in a ${candle.bright}-foot radius and Dim Light for an additional ${candle.dim} feet.`);
    expect(gear("oil-1-sp")).toContain("Once lit, a flask of Oil burns for 6 hours in a Lamp or Lantern.");
    expect(gear("oil-1-sp")).toContain("you can extinguish the burning Oil (as a Utilize action)");
    expect(gear("tinderbox-5-sp")).toContain("takes a Bonus Action");
    expect(LAMPS.map((l) => l.minutes)).toEqual([60, 360, 360, 360, 60]);
  });
  it("of the spells that give light", () => {
    const radius = (s: { bright: number; dim: number }): string => `Bright Light in a ${s.bright}-foot radius and Dim Light for an additional ${s.dim} feet`;
    for (const [name, id] of [["Light", "light"], ["Continual Flame", "continual-flame"], ["Produce Flame", "produce-flame"], ["Fire Shield", "fire-shield"], ["Flame Blade", "flame-blade"], ["Sunbeam", "sunbeam"]] as const) expect(spellSays(id), name).toContain(radius(SPELL_GLOWS[name]!));
    for (const [name, id] of [["Starry Wisp", "starry-wisp"], ["Faerie Fire", "faerie-fire"]] as const) {
      expect(spellSays(id), name).toContain(`Dim Light in a ${SPELL_GLOWS[name]!.dim}-foot radius and can't benefit from the Invisible condition`);
      expect(SPELL_GLOWS[name]!.shows).toBe(true);
    }
    expect(spellSays("shining-smite")).toContain("it can't benefit from the Invisible condition");
    expect(spellSays("sunbeam")).toContain("This light is sunlight.");
    expect(spellSays("daylight")).toContain(`The sunlight's area is Bright Light and sheds Dim Light for an additional ${AREA_GLOWS.Daylight!.dim} feet.`);
    expect(spellSays("moonbeam")).toContain("Dim Light fills the Cylinder");
    expect(spellSays("dancing-lights")).toContain(`each light sheds Dim Light in a ${AREA_GLOWS["Dancing Lights"]!.dim}-foot radius`);
    expect(spellSays("darkness")).toContain(`created by a spell of level ${DARK_ENDS} or lower, that other spell is dispelled.`);
    expect(spellSays("daylight")).toContain(`created by a spell of level ${DAY_ENDS} or lower, that other spell is dispelled.`);
    expect(spellSays("darkvision")).toContain("has Darkvision with a range of 150 feet");
  });
});

describe("what a light comes to", () => {
  const ground = { id: "open" as never, name: "", rows: Array.from({ length: 12 }, () => ".".repeat(12)) } as never;
  it("an area lights its own squares, and magical Darkness takes no light", () => {
    const lit = litBy(ground, { level: "dark" }, [{ at: { x: 0, y: 0 }, bright: 10, dim: 0 }], [{ squares: ["5,5"], level: "bright", sun: true }], new Set(["1,1"]));
    expect(lit.squares.get("0,0")).toBe("bright");
    expect(lit.squares.get("1,1")).toBeUndefined();
    expect(lit.squares.get("5,5")).toBe("bright");
    expect([...lit.sunny]).toEqual(["5,5"]);
    expect(litBy(ground, { level: "dim" }, [], [], new Set(["1,1"])).squares.get("1,1")).toBe("dark");
  });
  it("is said in words", () => {
    expect(glowWords({ bright: 20, dim: 20 })).toBe("Bright Light for 20 feet and Dim Light for 20 more");
    expect(glowWords({ bright: 0, dim: 10 })).toBe("Dim Light for 10 feet");
    expect(glowWords({ bright: 60, dim: 60 }, true)).toContain("in a Cone");
  });
});

describe("a light in somebody's hand", () => {
  let f: SpellFight;
  const fighter = (more: Record<string, unknown> = {}): Record<string, unknown> => ({ character: { cls: "class:fighter", level: 5 }, attacks: [blow("Spear", 6), blow("Greatsword", 6), blow("Shortsword", 6, "Piercing")], ...more });
  beforeEach(() => {
    f = spellFight([]);
  });
  afterEach(() => f.done());
  /** In the dark: Sam with a pack at (2,13), Sarah at (4,13), Walter Brask 30 feet away at (2,7). */
  const begun = async (pack: string, sam: Record<string, unknown> = {}): Promise<void> => {
    f.sheet("sam", fighter(sam));
    f.sheet("walter", { attacks: [blow("Club", 4, "Bludgeoning")] });
    setGoods(f.t.world, f.sam, pack);
    await f.begin("open", "dark");
    f.put(f.sam, 2, 13);
    f.put(f.sarah, 4, 13);
    f.put(f.walter, 2, 7);
  };
  const actions = () => (usesView(f.t.world, f.storyId).find((u) => u.personId === f.sam)?.actions ?? []).filter((a) => a.id.startsWith("carried-"));
  const ids = (): string[] => actions().map((a) => a.id);
  const why = (id: string): string => actions().find((a) => a.id === id)!.why;
  const use = (action: string) => useFeature(f.t.world, f.storyId, { personId: f.sam, action } satisfies UseRequest, quiet);
  const where = (id: number) => lightWhere(f.t.world, f.storyId, id);
  const sees = (a: number, b: number): boolean => unseenNow(f.t.world, f.storyId, a, b) === undefined;
  const pack = (): string => JSON.stringify(goodsOf(f.t.world, f.sam));

  it("a torch is lit with a Tinderbox for a Bonus Action, and lights up 20 feet and 20 more", async () => {
    await begun("Torches x3, Tinderbox");
    expect(sees(f.sam, f.walter)).toBe(false);
    expect(ids()).toEqual(["carried-torch"]);
    use("carried-torch");
    expect(f.last().text).toContain("Sam Calloway lights a torch.");
    expect(f.left(f.sam).bonus).toBe(false);
    expect(where(f.sam)).toBe("bright");
    expect(where(f.sarah)).toBe("bright");
    expect(where(f.walter)).toBe("dim");
    expect(sees(f.sam, f.walter)).toBe(true);
    // Whoever holds the light is seen by it as well.
    expect(sees(f.walter, f.sam)).toBe(true);
    expect(pack()).toContain('"count":2');
    expect(f.held(f.sam)).toMatchObject([{ what: "glows", source: "Torch", word: "up", minutes: 60 }]);
    f.takeBack();
    expect(f.held(f.sam)).toEqual([]);
    expect(where(f.sam)).toBe("dark");
    expect(pack()).toContain('"count":3');
  });

  it("with nothing to light it there is no light, until something burns beside them", async () => {
    await begun("Torch");
    expect(why("carried-torch")).toContain("nothing to light it with");
    expect(() => use("carried-torch")).toThrow(/nothing to light it with/);
    // "While there, the flame emits no heat and ignites nothing".
    expect(spellSays("produce-flame")).toContain("the flame emits no heat and ignites nothing");
    f.sheet("sarah", fighter());
    setGoods(f.t.world, f.sarah, "Candle, Tinderbox");
    f.until(f.sarah);
    useFeature(f.t.world, f.storyId, { personId: f.sarah, action: "carried-candle" }, quiet);
    f.put(f.sarah, 3, 13);
    f.until(f.sam);
    expect(why("carried-torch")).toBe("");
  });

  it("it takes a hand: no Greatsword until it is set down, and it is an attack of its own", async () => {
    await begun("Torch, Tinderbox");
    use("carried-torch");
    f.put(f.walter, 2, 12);
    expect(() => f.hit(f.sam, f.walter, "Greatsword")).toThrow(/Greatsword takes two hands, and only one is free while they hold a lit torch\. Set it down first/);
    expect(sheetIn(f.t.world, f.storyId, f.sam).attacks!.at(-1)).toMatchObject({ name: "Torch", damage: [{ count: 0, plus: 1, kind: "Fire" }] });
    f.hit(f.sam, f.walter, "Torch");
    expect(f.hp(f.walter)).toBe(199);
    use("carried-torch-down");
    expect(f.last().text).toContain("sets the torch down, still burning");
    expect(sheetIn(f.t.world, f.storyId, f.sam).attacks!.some((a) => a.name === "Torch")).toBe(false);
    f.hit(f.sam, f.walter, "Greatsword");
    // It burns on where it stands, whoever goes where.
    f.put(f.sam, 15, 1);
    expect(where(f.sam)).toBe("dark");
    expect(where(f.sarah)).toBe("bright");
    expect(lightView(f.t.world, f.storyId, new Map(), (id) => sightOf(f.t.world, f.storyId, id))!.lies).toEqual([{ x: 2, y: 13, name: "Torch" }]);
    expect(why("carried-torch-up")).toContain("out of their reach");
    f.put(f.sam, 3, 13);
    use("carried-torch-up");
    expect(f.held(f.sam)).toMatchObject([{ word: "up" }]);
    expect(f.held(f.sam)[0]!.lies).toBeUndefined();
  });

  it("with a shield and a light there is no hand for a weapon", async () => {
    await begun("Torch, Candle, Tinderbox", { worn: { armor: null, shield: true } });
    use("carried-torch");
    f.put(f.walter, 2, 12);
    expect(() => f.hit(f.sam, f.walter, "Spear")).toThrow(/takes a hand, and none is free while they hold a lit torch/);
    expect(why("carried-candle")).toContain("no hand free");
    expect(() => grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "grapple" }, quiet)).toThrow(/no hand free/);
  });

  it("a lantern burns Oil, and its hood is lowered and raised for a Bonus Action", async () => {
    await begun("Hooded Lantern, Tinderbox");
    expect(why("carried-hooded-lantern")).toContain("It burns Oil");
    setGoods(f.t.world, f.sam, "Hooded Lantern, Tinderbox, Oil x2");
    use("carried-hooded-lantern");
    expect(pack()).toContain("Lantern");
    expect(pack()).toMatch(/"name":"Oil","count":1/);
    expect(where(f.walter)).toBe("bright");
    expect(ids()).not.toContain("carried-hooded-lantern");
    f.until(f.sarah);
    f.next();
    f.until(f.sam);
    use("carried-hooded-lantern-hood");
    expect(f.last().text).toContain("lowers the hood");
    expect(where(f.walter)).toBe("dark");
    expect(where(f.sam)).toBe("dim");
    expect(f.held(f.sam)).toHaveLength(1);
    use("carried-hooded-lantern-out");
    expect(f.held(f.sam)).toEqual([]);
    expect(f.left(f.sam).actions).toBe(0);
  });

  it("a Bullseye Lantern shines 60 feet ahead, at the nearest enemy", async () => {
    await begun("Bullseye Lantern, Tinderbox, Oil");
    use("carried-bullseye-lantern");
    expect(where(f.walter)).toBe("bright");
    // Sarah stands beside its Cone, and not in it.
    expect(where(f.sarah)).toBe("dark");
    f.put(f.walter, 12, 13);
    expect(where(f.sarah)).toBe("bright");
  });

  it("after the fight it is in hand again, and it burns for an hour", async () => {
    await begun("Torch, Tinderbox");
    use("carried-torch");
    use("carried-torch-down");
    fightDo(f.t.world, f.storyId, { do: "end" } as never, quiet);
    expect(f.held(f.sam)).toMatchObject([{ word: "up" }]);
    expect(ids()).toEqual(["carried-torch-out"]);
  });
});

describe("spells that give light", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Light", "Continual Flame", "Produce Flame", "Starry Wisp", "Faerie Fire", "Darkness", "Daylight", "Moonbeam", "Dancing Lights", "Flame Blade", "Sunbeam", "Darkvision", "Fire Shield", "Sleet Storm", "Invisibility"]);
  });
  afterEach(() => f.done());
  const where = (id: number) => lightWhere(f.t.world, f.storyId, id);
  const begun = async (): Promise<void> => {
    await f.begin("open", "dark");
    f.put(f.sam, 2, 13);
    f.put(f.sarah, 4, 13);
    f.put(f.walter, 2, 7);
  };

  it("Light goes along with whoever cast it, and takes no hand", async () => {
    await begun();
    f.cast("Light");
    expect(f.held(f.sam)).toMatchObject([{ what: "glows", source: "Light", minutes: 60 }]);
    expect([where(f.sam), where(f.walter)]).toEqual(["bright", "dim"]);
    f.put(f.sam, 2, 9);
    expect(where(f.walter)).toBe("bright");
  });

  it("no torch is lit from Produce Flame, which ignites nothing", async () => {
    f.sheet("sarah", { character: { cls: "class:fighter", level: 5 } });
    setGoods(f.t.world, f.sarah, "Torch");
    await begun();
    f.cast("Produce Flame");
    f.put(f.sarah, 3, 13);
    f.until(f.sarah);
    expect(usesView(f.t.world, f.storyId).find((u) => u.personId === f.sarah)!.actions.find((a) => a.id === "carried-torch")!.why).toContain("nothing to light it with");
  });

  it("Continual Flame, Flame Blade and Sunbeam shed theirs, and a Sunbeam's is sunlight", async () => {
    await begun();
    f.cast("Continual Flame");
    expect(where(f.sam)).toBe("bright");
    expect(f.lines().at(-1)!.text + JSON.stringify(f.held(f.sam))).toContain("Continual Flame");
    f.takeBack();
    f.cast("Flame Blade");
    expect(where(f.sam)).toBe("bright");
    expect(inSun(f.t.world, f.storyId, f.sam)).toBe(false);
    f.takeBack();
    f.cast("Sunbeam", [], { area: { x: 2, y: 7 } });
    expect(inSun(f.t.world, f.storyId, f.sam)).toBe(true);
  });

  it("Daylight and Dancing Lights light up where they are put", async () => {
    await begun();
    f.cast("Dancing Lights", [], { area: { x: 3, y: 7 } });
    expect([where(f.walter), where(f.sam)]).toEqual(["dim", "dark"]);
    f.takeBack();
    f.cast("Daylight", [], { area: { x: 9, y: 2 } });
    expect(where(f.walter)).toBe("bright");
    expect(inSun(f.t.world, f.storyId, f.walter)).toBe(true);
    expect(where(f.sam)).not.toBe("dark");
  });

  it("magical Darkness swallows a small spell's light, whoever comes to whom", async () => {
    await begun();
    f.cast("Light");
    f.until(f.sarah);
    f.next();
    f.until(f.sam);
    f.cast("Darkness", [], { area: { x: 2, y: 7 } });
    expect(f.lines().at(-1)!.text).toContain("swallows the light of Light");
    expect(f.held(f.sam).some((g) => g.what === "glows")).toBe(false);
    expect(where(f.walter)).toBe("dark");
  });

  it("and Daylight that reaches it ends it", async () => {
    await begun();
    f.cast("Darkness", [], { area: { x: 2, y: 7 } });
    expect(f.holding()).toBe("Darkness");
    f.until(f.sarah);
    f.next();
    f.until(f.sam);
    f.cast("Daylight", [], { area: { x: 9, y: 7 } });
    expect(f.lines().at(-1)!.text).toContain("Daylight falls on the darkness");
    expect(f.holding()).toBe("");
    expect(where(f.walter)).toBe("bright");
  });

  it("nobody hides, and nobody is Invisible to any use, with Faerie Fire or a Starry Wisp on them", async () => {
    f.sheet("walter", { attacks: [blow("Club")] });
    await begun();
    f.cast("Starry Wisp", [f.walter]);
    expect(f.held(f.walter)).toMatchObject([{ what: "glows", source: "Starry Wisp", until: "end" }]);
    expect(where(f.walter)).toBe("dim");
    f.until(f.walter);
    expect(() => grab(f.t.world, f.storyId, { personId: f.walter, does: "hide" }, quiet)).toThrow(/clings to Walter Brask/);
    f.until(f.sam);
    f.next();
    expect(f.held(f.walter)).toEqual([]);
    f.d20s(20);
    f.until(f.walter);
    grab(f.t.world, f.storyId, { personId: f.walter, does: "hide" }, quiet);
    expect(stanceNow(f.t.world, f.storyId).hidden.has(f.walter)).toBe(true);
    f.until(f.sam);
    f.d20s(2);
    f.cast("Faerie Fire", [f.walter], { area: { x: 2, y: 7 } });
    expect(stanceNow(f.t.world, f.storyId).hidden.has(f.walter)).toBe(false);
    expect(where(f.walter)).toBe("dim");
  });

  it("Darkvision lets somebody see 150 feet in the dark", async () => {
    await begun();
    f.put(f.sam, 3, 13);
    expect(unseenNow(f.t.world, f.storyId, f.sarah, f.walter)).toBeDefined();
    f.cast("Darkvision", [f.sarah]);
    expect(darkvisionOf(f.t.world, f.storyId, f.sarah).feet).toBe(150);
    expect(unseenNow(f.t.world, f.storyId, f.sarah, f.walter)).toBeUndefined();
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toBeDefined();
    expect(boardNow(f.t.world, f.storyId)).not.toBeNull();
  });
});

describe("somebody the app plays, in the dark", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight([]);
  });
  afterEach(() => f.done());
  /** Walter Brask sees in the dark and is 20 feet from Sarah, whose turn it is. Nobody on her side sees anything. */
  const begun = async (pack: string, sarah: Record<string, unknown> = {}, walter: Record<string, unknown> = { darkvision: { feet: 60 } }): Promise<string[]> => {
    f.sheet("sarah", { attacks: [blow("Mace", 6, "Bludgeoning")], ...sarah });
    f.sheet("walter", { attacks: [blow("Club", 4, "Bludgeoning")], vitals: vitals(200, walter) });
    setGoods(f.t.world, f.sarah, pack);
    await f.begin("open", "dark");
    f.put(f.sam, 2, 13);
    f.put(f.sarah, 4, 13);
    f.put(f.walter, 4, 9);
    f.until(f.sarah);
    const before = f.lines().length;
    f.play();
    return f.lines().slice(before).map((l) => l.text);
  };
  const lit = (lines: string[]): string[] => lines.filter((x) => /lights a torch|sets the torch/.test(x));

  it("lights the torch they carry before they strike, and everybody sees by it", async () => {
    const lines = await begun("Torches x2, Tinderbox");
    expect(lit(lines)).toHaveLength(1);
    expect(lines.findIndex((x) => x.includes("lights a torch"))).toBeLessThan(lines.findIndex((x) => x.includes("Mace")));
    expect(f.held(f.sarah)).toMatchObject([{ what: "glows", source: "Torch", word: "up" }]);
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toBeUndefined();
    expect(JSON.stringify(goodsOf(f.t.world, f.sarah))).toContain('"count":1');
  });
  it("sets it down at once where both hands are needed", async () => {
    const lines = await begun("Torch, Tinderbox", { attacks: [blow("Maul", 6, "Bludgeoning")] });
    expect(lit(lines)).toHaveLength(2);
    expect(f.held(f.sarah)).toMatchObject([{ what: "glows", source: "Torch", word: "down", lies: { x: 4, y: 13 } }]);
    expect(lines.some((x) => x.includes("Maul"))).toBe(true);
  });
  it("lights none without a Tinderbox", async () => {
    expect(lit(await begun("Torch"))).toEqual([]);
  });
  it("lights none where whoever they fight sees no better than they do", async () => {
    expect(lit(await begun("Torch, Tinderbox", {}, {}))).toEqual([]);
  });
  it("lights none beside a friend who is hiding in the dark", async () => {
    f.sheet("sarah", { attacks: [blow("Mace", 6, "Bludgeoning")] });
    f.sheet("walter", { attacks: [blow("Club", 4, "Bludgeoning")], vitals: vitals(200, { darkvision: { feet: 30 } }) });
    setGoods(f.t.world, f.sarah, "Torch, Tinderbox");
    await f.begin("open", "dark");
    f.put(f.sam, 2, 2);
    f.put(f.sarah, 4, 13);
    f.put(f.walter, 4, 9);
    f.d20s(20);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, quiet);
    f.d20s(10);
    const hid = stanceNow(f.t.world, f.storyId).hidden.has(f.sam);
    f.until(f.sarah);
    const before = f.lines().length;
    f.play();
    expect([hid, lit(f.lines().slice(before).map((l) => l.text))]).toEqual([true, []]);
  });
  it("casts Light where that is what they have", async () => {
    const lines = await begun("", { attacks: [{ ...blow("Mace", 4, "Bludgeoning"), bonus: 0 }], casting: { ability: "wis", level: 3, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Light", per: 0, asLevel: 0 }] } });
    expect(f.held(f.sarah)).toMatchObject([{ what: "glows", source: "Light" }]);
    expect(lines.some((x) => x.includes("Light"))).toBe(true);
  });
});

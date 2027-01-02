// What a spell takes of its caster: the thing with a price, a focus or a pouch for everything else, a free hand, and a
// voice (docs/rulebook.md R267 to R269).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asksOf, askedSpells, BOOK_COSTS, focusWhy, provide, worthOf } from "../../src/shared/rulebook-costly.ts";
import { coinWords, readGoods, type Goods } from "../../src/shared/rulebook-goods.ts";
import type { SpellEntry } from "../../src/shared/rulebook.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { countedConditions, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
const spells = srd().ofKind("spell").filter((e): e is SpellEntry => e.kind === "spell");
const spell = (name: string): SpellEntry => spells.find((s) => s.name.replace(/\u2019/g, "'") === name)!;
const has = (text: string): Goods => readGoods(text);
const gives = (name: string, goods: string, targets = 1) => provide("Sam", name, asksOf(spell(name)), has(goods), targets);
const left = (goods: string, name: string, targets = 1): string[] => {
  const got = gives(name, goods, targets);
  const all = [...has(goods).things, ...(got.takes?.things ?? [])];
  return [...new Set(all.map((t) => t.name))].map((n) => `${all.filter((t) => t.name === n).reduce((sum, t) => sum + t.count, 0)} ${n}`).filter((x) => !x.startsWith("0 "));
};

describe("what a spell asks for, against the book", () => {
  const priced = spells.filter((s) => /\b[GSC]P\b|Copper Pieces|consume/.test(s.components.materials ?? ""));

  it("stands here for every spell with a price, and for no other", () => {
    expect(priced).toHaveLength(58);
    expect(askedSpells().sort()).toEqual(priced.map((s) => s.name).sort());
  });

  it("has each thing with the price and the using up its Components entry gives it", () => {
    for (const s of priced) {
      if (s.name === "True Strike") continue;
      const said = s.components.materials!;
      const asks = asksOf(s);
      for (const a of asks) expect(said, s.name).toContain(a.what);
      const prices = [...said.matchAll(/([\d,]+)\+ GP/g)].map((m) => Number(m[1]!.replace(/,/g, "")) * 100);
      if (!asks.some((a) => a.coins)) expect(asks.map((a) => a.worth), s.name).toEqual(prices);
      // "all of which the spell consumes", or what the words come right after.
      const parts = /all of which the spell consumes/.test(said) ? asks.map(() => true) : asks.map((a) => /^(?: worth [\d,]+\+ GP)?, which the spell consumes/.test(said.slice(said.indexOf(a.what) + a.what.length)));
      expect(asks.map((a) => a.uses), s.name).toEqual(parts);
    }
  });

  it("knows each thing again by its own words, and by what people call it", () => {
    for (const s of priced) for (const a of asksOf(s)) if (!a.coins) expect(a.is(a.what.replace(/^(?:an?|one|four) /, "")), `${s.name}: ${a.what}`).toBe(s.name !== "Clairvoyance" && s.name !== "Scrying" ? true : a.is(a.what));
    expect(asksOf(spell("Clairvoyance"))[0]!.is("Jeweled horn worth 100 GP")).toBe(true);
    expect(asksOf(spell("Scrying"))[0]!.is("Crystal ball worth 1,000 GP")).toBe(true);
  });

  it("takes the ordinary things' prices from the book", () => {
    const gear = srd().sections.filter((s) => s.id.startsWith("equipment/adventuring-gear/"));
    const rows = gear.flatMap((s) => s.blocks.flatMap((b) => (b.type === "table" && /Focuses|Holy Symbols/.test(b.title ?? "") ? b.rows : [])));
    for (const [name, copper] of Object.entries(BOOK_COSTS)) {
      const title = gear.find((s) => s.title.startsWith(`${name} (`))?.title ?? "";
      const row = rows.find((r) => r[0]!.replace(/ \(.*$/, "") === name);
      // A Holy Symbol is one of three, which all cost the same.
      const said = name === "Holy Symbol" ? [...new Set(rows.filter((r) => /^(?:Amulet|Emblem|Reliquary)/.test(r[0]!)).map((r) => r.at(-1)))].join() : (row?.at(-1) ?? /\((.*)\)$/.exec(title)?.[1] ?? "");
      expect(said, name).toBe(coinWords(copper));
    }
  });
});

describe("whether they have it", () => {
  it("says what it is and what it has to be worth", () => {
    expect(gives("Revivify", "Rope").why).toBe("Revivify asks for a diamond worth 300 GP or more, and uses it up, and Sam has none. It has to be among their Belongings.");
    expect(gives("Revivify", "Diamond worth 50 GP").why).toContain("the Diamond worth 50 GP Sam has is worth too little");
    expect(gives("Revivify", "Diamond").why).toBe("Revivify asks for a diamond worth 300 GP or more, and uses it up. Sam has Diamond, and nothing says what it is worth. Write that beside it in their Belongings, such as Diamond worth 300 GP.");
    expect(gives("Warding Bond", "Platinum ring worth 50 GP").why).toContain("is not enough of them");
    expect(gives("Identify", "").why).toContain("Identify asks for a pearl worth 100 GP or more, and Sam has none");
  });

  it("uses up the least that will do", () => {
    expect(left("2 diamonds worth 300 GP\nDiamond worth 5,000 GP\nRope", "Revivify")).toEqual(["1 diamonds worth 300 GP", "1 Diamond worth 5,000 GP", "1 Rope"]);
    expect(gives("Revivify", "Diamond worth 500 GP").says).toBe("Diamond worth 500 GP, used up");
  });

  it("uses nothing up that the spell only asks to be there", () => {
    const got = gives("Chromatic Orb", "Diamond worth 50 GP");
    expect(got).toMatchObject({ why: "", says: "Diamond worth 50 GP", gone: [] });
    expect(got.takes).toBeUndefined();
    expect(gives("Chromatic Orb", "Diamond dust worth 100 GP").why).not.toBe("");
  });

  it("takes no more of a dust than it asks for, and puts smaller ones together", () => {
    expect(left("Diamond dust worth 500 GP", "Stoneskin")).toEqual(["1 Diamond dust worth 400 GP"]);
    expect(gives("Stoneskin", "Diamond dust worth 500 GP").gone).toEqual(["100 GP worth of Diamond dust"]);
    expect(left("3 Powdered diamond worth 40 GP", "Greater Restoration")).toEqual(["1 Powdered diamond worth 20 GP"]);
    expect(left("3 diamonds worth 10,000 GP", "True Resurrection")).toEqual([]);
    expect(gives("True Resurrection", "2 diamonds worth 10,000 GP").why).toContain("is worth too little");
  });

  it("counts a pair as two, one for each target, and four where it asks for four", () => {
    expect(gives("Warding Bond", "Pair of platinum rings worth 50 GP each").why).toBe("");
    expect(gives("Warding Bond", "2 platinum rings worth 60 GP").why).toBe("");
    expect(left("3 jacinths worth 1,000 GP\n3 silver bars worth 100 GP", "Astral Projection", 2)).toEqual(["1 jacinths worth 1,000 GP", "1 silver bars worth 100 GP"]);
    expect(gives("Legend Lore", "Incense worth 250 GP\n3 ivory strips worth 50 GP").why).toContain("four ivory strips");
    expect(gives("Legend Lore", "Incense worth 250 GP\n4 ivory strips worth 50 GP").why).toBe("");
  });

  it("goes by the book's own price for what has one, in a pack too", () => {
    expect(gives("Bless", "Holy Symbol (amulet)").why).toBe("");
    expect(gives("Holy Aura", "Reliquary").why).toContain("is worth too little");
    expect(worthOf("flask of Holy Water")).toBe(2500);
    expect(gives("Protection from Evil and Good", "Priest's Pack").opened).toEqual(["Priest's Pack"]);
    expect(left("Priest's Pack", "Protection from Evil and Good")).toContain("1 Blanket");
    expect(left("Priest's Pack", "Protection from Evil and Good").join()).not.toContain("Holy Water");
  });

  it("takes coins where it asks for coins", () => {
    expect(gives("Gentle Repose", "1 GP").takes).toEqual({ things: [], copper: -2 });
    expect(gives("Gentle Repose", "Rope").why).toContain("no such coins");
  });

  it("reads a price from the words of a world's own spell", () => {
    const own = (material: string) => asksOf({ name: "Lantern of Ash", components: { verbal: true, somatic: true, material: true, materials: material, text: "" } });
    expect(own("a pinch of soot")).toEqual([]);
    const [bead] = own("a glass bead worth at least 75 GP, which the spell consumes");
    expect(bead).toMatchObject({ what: "a glass bead", worth: 7500, uses: true });
    expect(bead!.is("Glass beads worth 80 GP")).toBe(true);
    expect(bead!.is("Glass eye worth 80 GP")).toBe(false);
    expect(own("a brass key worth 20+ GP and a candle worth 1+ GP, which the spell consumes").map((a) => [a.what, a.worth, a.uses])).toEqual([["a brass key", 2000, false], ["a candle", 100, true]]);
  });

  it("reads a stone with its price said before it", () => {
    expect(readGoods("300 GP diamond")).toEqual({ things: [{ name: "diamond worth 300 GP", count: 1 }], copper: 0 });
    expect(readGoods("300 GP")).toEqual({ things: [], copper: 30_000 });
    expect(readGoods("12 gold pieces")).toEqual({ things: [], copper: 1200 });
  });
});

describe("a focus or a pouch for the rest", () => {
  const sheet = (cls: string | null) => ({ character: cls ? { cls: `class:${cls}`, level: 3, background: null, species: null } : null, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, worn: undefined }) as unknown as Parameters<typeof focusWhy>[2];
  const why = (cls: string | null, goods: string, name = "Fireball"): string => focusWhy("Sam", spell(name), sheet(cls), has(goods).things);

  it("says what the spell asks for and what stands for it", () => {
    expect(why("wizard", "Rope")).toBe("Fireball asks for a ball of bat guano and sulfur, or an Arcane Focus or a Component Pouch in its place, and Sam has none of them among their Belongings.");
    expect(why("cleric", "Arcane Focus (orb)", "Light")).toContain("a Holy Symbol");
  });

  it("is a focus of their class, a pouch, or the very thing", () => {
    for (const goods of ["Arcane Focus (Quarterstaff)", "Staff", "Wand of Magic Missiles", "Component Pouch", "Spellbook"]) expect(why("wizard", goods), goods).toBe("");
    expect(why("wizard", "Quarterstaff")).not.toBe("");
    expect(why("bard", "Lute", "Sleep")).toBe("");
    expect(why("ranger", "Druidic Focus (sprig of mistletoe)", "Longstrider")).toBe("");
    expect(why("fighter", "A feather", "Feather Fall")).toBe("");
    expect(why(null, "Holy Symbol")).toBe("");
    expect(why("wizard", "", "Misty Step")).toBe("");
  });
});

// ---- in a fight -------------------------------------------------------------------------------------

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight(["Chromatic Orb", "Revivify", "Stoneskin", "Fireball", "Fire Bolt", "Cure Wounds", "Mage Armor", "Silence", "Suggestion", "Shatter", "Misty Step", "Counterspell", "Shield"])));
  afterEach(() => f.done());
  const carries = (who: number): string[] => goodsOf(f.t.world, who).things.map((t) => `${t.count} ${t.name}`);
  /** Sam's turn in the open, with Sarah beside them and Walter some way off. */
  async function start(goods: string | null): Promise<void> {
    await f.begin("open");
    f.put(f.sam, 4, 9);
    f.put(f.sarah, 5, 9);
    f.put(f.walter, 10, 9);
    if (goods !== null) setGoods(f.t.world, f.sam, goods);
  }

  it("is not cast without the thing it asks for, and nothing is spent on it", async () => {
    await start("Component Pouch");
    const untouched = f.left(f.sam);
    expect(f.view("Chromatic Orb").barred).toContain("Chromatic Orb asks for a diamond worth 50 GP or more, and Sam Calloway has none.");
    expect(() => f.cast("Chromatic Orb", [f.walter])).toThrow(/diamond worth 50 GP or more/);
    expect(f.left(f.sam)).toEqual(untouched);
    setGoods(f.t.world, f.sam, "Diamond worth 50 GP");
    expect(f.view("Chromatic Orb")).toMatchObject({ asks: "Diamond worth 50 GP" });
    f.cast("Chromatic Orb", [f.walter], { kind: "Fire" });
    expect(carries(f.sam)).toEqual(["1 Diamond worth 50 GP"]);
  });

  it("uses up what the spell consumes, and gives it back with Take it back", async () => {
    await start("2 Diamond worth 300 GP, Rope");
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "dead" }, quiet);
    f.cast("Revivify", [f.sarah]);
    expect(standingNow(f.t.world, f.storyId, f.sarah).state).toBe("up");
    expect(carries(f.sam)).toEqual(["1 Diamond worth 300 GP", "1 Rope"]);
    expect(f.last().text).toContain("It uses up what Sam Calloway had for it: Diamond worth 300 GP.");
    expect(f.last().dice.cast!.own).toContain("Material component: Diamond worth 300 GP, used up.");
    f.takeBack();
    expect(carries(f.sam)).toEqual(["2 Diamond worth 300 GP", "1 Rope"]);
  });

  const caster = (...names: string[]) => ({ casting: { ability: "int", level: 7, slots: [4, 3, 3, 1, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) } });

  it("uses nothing up when the spell fails as it is cast", async () => {
    f.sheet("walter", { vitals: vitals(200), ...caster("Slow") });
    await start("Diamond dust worth 100 GP");
    f.until(f.walter);
    f.d20s(2);
    f.cast("Slow", [f.sam], {}, f.walter);
    f.until(f.sam);
    f.dies(10);
    f.cast("Stoneskin", [f.sam]);
    expect(f.last().text).toContain("Nothing comes of the spell.");
    expect(carries(f.sam)).toEqual(["1 Diamond dust worth 100 GP"]);
  });

  it("uses nothing up when a Counterspell unmakes it", async () => {
    f.sheet("walter", { vitals: vitals(200), ...caster("Counterspell") });
    await start("Diamond dust worth 100 GP");
    f.d20s(2);
    const made = f.cast("Stoneskin", [f.sam]);
    expect(made.cast!.countered).toBeDefined();
    expect(carries(f.sam)).toEqual(["1 Diamond dust worth 100 GP"]);
  });

  it("asks nobody whose belongings were never written down, nor a stat block", async () => {
    await start(null);
    expect(f.view("Chromatic Orb").barred).toBeUndefined();
    expect(f.view("Fireball").barred).toBeUndefined();
    const { casting } = sheetOf(f.t.world, f.sam);
    setGoods(f.t.world, f.sam, "Rope");
    expect(f.view("Fireball").barred).toContain("Component Pouch");
    setSheet(f.t.world, f.sam, { ...sheetOf(f.t.world, f.sam), casting: { ...casting!, dc: 15 } });
    expect(f.view("Fireball").barred).toBeUndefined();
    expect(f.view("Chromatic Orb").barred).toBeUndefined();
  });

  it("takes a free hand for gestures, and none for a spell that is only said", async () => {
    const { casting } = sheetOf(f.t.world, f.sam);
    f.sheet("sam", { casting, worn: { armor: "", shield: true }, attacks: [blow("Club", 4, "Bludgeoning")] });
    await start("Component Pouch, Torch, Tinderbox");
    expect(f.view("Fireball").barred).toBeUndefined();
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: "carried-torch" }, quiet);
    expect(f.view("Fireball").barred).toBe("Fireball takes a free hand, and Sam Calloway has none while they hold a shield and a lit torch.");
    expect(() => f.cast("Fireball", [], { area: { x: 12, y: 9 } })).toThrow(/free hand/);
    expect(f.view("Misty Step").barred).toBeUndefined();
  });

  it("lets Subtle Spell do without all but what has a price", async () => {
    const { casting } = sheetOf(f.t.world, f.sam);
    f.sheet("sam", { casting, character: { cls: "class:sorcerer", level: 5, background: null, species: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 }, picks: {} }, metamagic: ["subtle-spell", "quickened-spell"] } });
    await start("Rope");
    expect(f.view("Fireball").barred).toBeUndefined();
    expect(() => f.cast("Fireball", [], { area: { x: 12, y: 9 } })).toThrow(/Arcane Focus or a Component Pouch/);
    expect(() => f.cast("Chromatic Orb", [f.walter], { meta: ["subtle-spell"], kind: "Fire" })).toThrow(/diamond/);
    f.cast("Fireball", [], { area: { x: 12, y: 9 }, meta: ["subtle-spell"] });
    expect(f.last().dice.cast!.spell).toBe("Fireball");
  });

  it("is asked for in the story as well, and the line says what is missing", async () => {
    await f.story();
    setGoods(f.t.world, f.sam, "Component Pouch");
    const told = async (): Promise<string[]> => {
      const before = f.t.world.listMessages(f.storyId).length;
      f.t.play.send(f.t.world, f.storyId, { text: "This is cast: Stoneskin at Sarah.", note: "" });
      await f.t.play.settled(f.t.world, f.storyId);
      return f.t.world.listMessages(f.storyId).slice(before).map((m) => m.text);
    };
    expect((await told()).join(" ")).toContain("Stoneskin asks for diamond dust worth 100 GP or more, and uses it up, and Sam Calloway has none.");
    expect(carries(f.sam)).toEqual(["1 Component Pouch"]);
    setGoods(f.t.world, f.sam, "Diamond dust worth 100 GP");
    expect((await told()).join(" ")).toContain("It uses up what Sam Calloway had for it: Diamond dust worth 100 GP.");
    expect(carries(f.sam)).toEqual([]);
  });

  describe("a Silence", () => {
    it("lets nobody in it cast what is said out loud, its caster among them", async () => {
      await start(null);
      f.cast("Silence", [], { area: { x: 9, y: 9 } });
      f.until(f.walter);
      f.until(f.sam);
      expect(f.view("Fireball").barred).toBeUndefined();
      f.put(f.sam, 8, 9);
      expect(f.view("Fireball").barred).toBe("Sam Calloway is in their own Silence, and no spell with a Verbal component is cast there. They have to be out of it first.");
      expect(() => f.cast("Fireball", [], { area: { x: 12, y: 9 } })).toThrow(/Verbal component/);
      // Counterspell is gestures alone: what keeps it from them now is only that nobody casts anything.
      expect(f.view("Counterspell").reacts).toBe(true);
    });

    it("leaves whoever is entirely in it deaf, and Thunder does them no harm", async () => {
      await start(null);
      expect(f.cast("Shatter", [], { area: { x: 10, y: 9 } }).cast!.results[0]!.damage.length).toBeGreaterThan(0);
      const hurt = f.hp(f.walter);
      expect(hurt).toBeLessThan(200);
      f.until(f.sarah);
      f.until(f.sam);
      f.cast("Silence", [], { area: { x: 10, y: 9 } });
      expect(countedConditions(f.t.world, f.storyId, f.walter).map((c) => c.name)).toEqual(["Deafened"]);
      expect(countedConditions(f.t.world, f.storyId, f.sam)).toEqual([]);
      f.until(f.sarah);
      f.until(f.sam);
      expect(() => f.cast("Suggestion", [f.walter])).toThrow("Suggestion is for somebody who can hear it, and Walter Brask cannot hear.");
      f.cast("Shatter", [], { area: { x: 10, y: 9 } });
      expect(f.hp(f.walter)).toBe(hurt);
    });

    it("asks for all of them to be in it", async () => {
      await start(null);
      f.cast("Silence", [], { area: { x: 9, y: 9 } });
      f.put(f.walter, 12, 9, "huge");
      expect(countedConditions(f.t.world, f.storyId, f.walter)).toEqual([]);
      f.put(f.walter, 8, 9, "huge");
      expect(countedConditions(f.t.world, f.storyId, f.walter).map((c) => c.name)).toEqual(["Deafened"]);
    });

    it("is left first of all by whoever the app plays and fights with spells", async () => {
      f.sheet("walter", { vitals: vitals(200), ...caster("Fire Bolt") });
      await start(null);
      f.cast("Silence", [], { area: { x: 11, y: 9 } });
      f.until(f.walter);
      const before = f.lines().length;
      f.play();
      const made = f.lines().slice(before);
      expect(made.flatMap((l) => (l.dice.tell?.thinks ? [l.dice.tell.says] : []))[0]).toBe("Walter Brask gets out of the silence, to cast again.");
      expect(made.some((l) => l.dice.cast?.spell === "Fire Bolt")).toBe(true);
    });
  });
});

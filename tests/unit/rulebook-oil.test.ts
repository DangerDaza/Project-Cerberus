// Oil poured out on the ground of a fight's map and set alight (docs/rulebook.md R271): what the flask, the tinderbox
// and the spells of fire say of it, who takes its damage and when, and how long it burns. Each against the rule book's
// own sentence.

import { afterEach, describe, expect, it } from "vitest";
import type { ActionView } from "../../src/shared/rulebook-classes.ts";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { carriedNamed } from "../../src/shared/rulebook-carried.ts";
import { FIRE_HURTS, FIRE_ROUNDS, IGNITES, LIGHT_OIL_ID, OIL_FIRE, OIL_SPILL, spillOf } from "../../src/shared/rulebook-spills.ts";
import { walkWay } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { gatherShots, goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES } from "../../src/server/rulebook/tellwords.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const words = (id: string): string =>
  (book.section(id)?.section.blocks ?? book.entry(id)!.at.section.blocks)
    .map((b: RuleBlock) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const gear = (id: string): string => words(`equipment/adventuring-gear/${id}`);
const quiet = { writing: false };
const POUR = carriedNamed(OIL_SPILL)!;

let f: SpellFight;
afterEach(() => f?.done());

const has = (who: number, goods: string): void => void setGoods(f.t.world, who, goods);
const shown = (who: number, id: string): ActionView | undefined => usesView(f.t.world, f.storyId).find((u) => u.personId === who)?.actions.find((a) => a.id === id);
const pour = (who: number, x: number, y: number): void => void useFeature(f.t.world, f.storyId, { personId: who, action: POUR, place: { x, y } }, quiet);
const light = (who: number): void => void useFeature(f.t.world, f.storyId, { personId: who, action: LIGHT_OIL_ID }, quiet);
const lies = (): string[] => lastingNow(f.t.world, f.storyId).filter((g) => g.what === "lays").map((g) => g.source);
const on = (who: number): string[] => lastingNow(f.t.world, f.storyId).filter((g) => g.what === "within" && g.personId === who).map((g) => g.source);

describe("what the book says", () => {
  it("of oil on the ground, of a tinderbox and of the spells that set things alight", () => {
    const oil = gear("oil-1-sp");
    const fire = spillOf(OIL_SPILL)!;
    expect(oil).toContain(`You can take the Utilize action to pour an Oil flask on level ground to cover a ${fire.feet}-foot-square area within ${fire.within} feet of yourself.`);
    expect(oil).toContain(`If lit, the oil burns until the end of the turn ${FIRE_ROUNDS} rounds from when the oil was lit (or 12 seconds) and deals ${FIRE_HURTS} Fire damage to any creature that enters the area or ends its turn there.`);
    expect(oil).toContain("A creature can take this damage only once per turn.");
    expect(gear("tinderbox-5-sp")).toContain("or anything else with exposed fuel—takes a Bonus Action.");
    for (const name of IGNITES) {
      const id = `spells/spell-descriptions/${name.toLowerCase().replace(/\s+/g, "-")}`;
      expect(words(id), name).toMatch(/[Ff]lammable objects|starts burning if it's flammable/);
    }
  });
});

describe("oil on the ground", () => {
  const walk = (who: number, ...path: [number, number][]): boolean => walkWay(f.t.world, f.storyId, who, { path: path.map(([x, y]) => ({ x, y })), feet: path.length * 5, to: { x: path.at(-1)![0], y: path.at(-1)![1] }, past: [], into: [], hurts: [] } as never);
  const begun = async (goods: string, sam: Parameters<SpellFight["sheet"]>[1] = {}): Promise<void> => {
    f = spellFight(["Fireball", "Sleep"]);
    f.sheet("sam", { vitals: vitals(60), ...sam });
    f.sheet("walter", { vitals: vitals(200) });
    has(f.sam, goods);
    await f.begin("open");
    f.put(f.sam, 4, 4);
    f.put(f.sarah, 1, 12);
    f.put(f.walter, 9, 4);
    await f.until(f.sam);
  };

  it("takes the Utilize action and a flask, and does nothing until somebody lights it", async () => {
    await begun("2 flasks of Oil, Tinderbox");
    expect(shown(f.sam, LIGHT_OIL_ID)).toBeUndefined();
    const view = shown(f.sam, POUR)!;
    expect(view.name).toBe("Pour out oil");
    expect(view.says).toContain("It does nothing by itself.");
    expect(view.asks[0]).toMatchObject({ kind: "place", spill: OIL_SPILL });
    expect(() => pour(f.sam, 8, 4)).toThrow(/5 feet/);
    pour(f.sam, 5, 4);
    expect(f.last().text).toContain("Sam Calloway pours a flask of oil over the ground.");
    expect(lies()).toEqual([OIL_SPILL]);
    expect(goodsOf(f.t.world, f.sam).things.find((t) => /oil/i.test(t.name))!.count).toBe(1);
    expect(f.left(f.sam).actions).toBe(0);
    f.until(f.walter);
    walk(f.walter, [8, 4], [7, 4], [6, 4], [5, 4]);
    expect(f.last().text).toContain("onto the spilled oil");
    expect(on(f.walter)).toEqual([OIL_SPILL]);
    f.next();
    expect(f.hp(f.walter)).toBe(200);
  });

  it("is lit with a Bonus Action and a Tinderbox, and does 5 Fire damage once in a turn until the end of the turn 2 rounds on", async () => {
    await begun("Oil, Tinderbox");
    pour(f.sam, 5, 4);
    expect(shown(f.sam, LIGHT_OIL_ID)).toMatchObject({ name: "Light the oil", takes: "bonus", why: "" });
    light(f.sam);
    expect(f.last().text).toContain("Sam Calloway sets the oil on the ground alight.");
    expect(lies()).toEqual([OIL_FIRE]);
    expect(f.left(f.sam).bonus).toBe(false);
    expect(shown(f.sam, LIGHT_OIL_ID)).toBeUndefined();
    f.until(f.walter);
    // Coming into it, and then ending the turn there: once.
    walk(f.walter, [8, 4], [7, 4], [6, 4], [5, 4]);
    expect(f.hp(f.walter)).toBe(195);
    f.next();
    expect(f.hp(f.walter)).toBe(195);
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(195);
    f.next();
    expect(f.hp(f.walter)).toBe(190);
    // The second round on from Sam's: it burns to the end of that turn of Sam's, and no longer.
    expect(lies()).toEqual([OIL_FIRE]);
    f.until(f.sam);
    expect(lies()).toEqual([OIL_FIRE]);
    walk(f.sam, [5, 4]);
    expect(f.hp(f.sam)).toBe(55);
  });

  it("burns whoever ends their turn in it in its last turn, and is gone for the next", async () => {
    await begun("Oil, Tinderbox");
    pour(f.sam, 5, 4);
    light(f.sam);
    f.put(f.walter, 12, 12);
    f.next();
    f.until(f.sam);
    f.next();
    f.until(f.sam);
    expect(lies()).toEqual([OIL_FIRE]);
    walk(f.sam, [5, 4]);
    expect(f.hp(f.sam)).toBe(55);
    f.next();
    expect(f.hp(f.sam)).toBe(55);
    expect(lies()).toEqual([]);
    expect(on(f.sam)).toEqual([]);
  });

  it("lit under somebody, it gets them as their turn ends and not before", async () => {
    await begun("Oil, Tinderbox");
    f.put(f.walter, 5, 4);
    pour(f.sam, 5, 4);
    expect(on(f.walter)).toEqual([OIL_SPILL]);
    light(f.sam);
    expect(on(f.walter)).toEqual([OIL_FIRE]);
    expect(f.hp(f.walter)).toBe(200);
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(200);
    f.next();
    expect(f.hp(f.walter)).toBe(195);
    expect(f.lines().some((l) => l.dice.label?.includes("as their turn ends in the burning oil"))).toBe(true);
  });

  it("takes something to light it with, within 5 feet", async () => {
    await begun("Oil");
    pour(f.sam, 5, 4);
    expect(shown(f.sam, LIGHT_OIL_ID)!.why).toContain("nothing to light it with");
    has(f.sarah, "Tinderbox");
    f.until(f.sarah);
    expect(shown(f.sarah, LIGHT_OIL_ID)!.why).toContain("out of their reach");
    f.put(f.sarah, 5, 5);
    expect(shown(f.sarah, LIGHT_OIL_ID)!.why).toBe("");
    light(f.sarah);
    expect(lies()).toEqual([OIL_FIRE]);
  });

  it("is lit from a torch in a hand as well", async () => {
    await begun("Oil, Torch, Tinderbox");
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: carriedNamed("Torch")! }, quiet);
    has(f.sam, "Oil, Torch");
    pour(f.sam, 5, 4);
    f.next();
    f.until(f.sam);
    expect(shown(f.sam, LIGHT_OIL_ID)!.why).toBe("");
  });

  it("goes up in a Fireball, and does nothing in a spell that is no fire", async () => {
    await begun("2 Oil, Component Pouch");
    pour(f.sam, 5, 4);
    f.next();
    f.until(f.sam);
    f.put(f.walter, 6, 4);
    f.cast("Sleep", [f.walter], { area: { x: 6, y: 4 } });
    expect(f.last().text + f.lines().at(-2)!.text).toContain("Sleep");
    expect(lies()).toContain(OIL_SPILL);
    f.next();
    f.until(f.sam);
    f.cast("Fireball", [], { area: { x: 9, y: 4 } });
    expect(lies()).toContain(OIL_FIRE);
    expect(lies()).not.toContain(OIL_SPILL);
  });

  it("cannot be gathered up again, and is out with the fight", async () => {
    await begun("Oil");
    pour(f.sam, 5, 4);
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(() => gatherShots(f.t.world, f.storyId, { personId: f.sam }, quiet)).toThrow();
    expect(lies()).toEqual([]);
  });

  it("is poured out and lit in words, and still thrown where somebody is named", async () => {
    expect(TELL_RULES).toContain("Oil with no \"target\" is poured out over the ground");
    await begun("2 Oil, Tinderbox");
    expect(carriedNamed("Oil")).not.toBe(POUR);
    expect(carriedNamed("Tinderbox")).toBe(LIGHT_OIL_ID);
    await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I pour out the oil." }, quiet);
    expect(lies()).toEqual([OIL_SPILL]);
    await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I light the oil." }, quiet);
    expect(lies()).toEqual([OIL_FIRE]);
  });
});

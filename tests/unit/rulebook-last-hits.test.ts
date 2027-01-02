// The last hits in the book that were left to whoever plays (docs/rulebook.md R263): a Pit Fiend's poison, an Ice
// Devil's spear, a Tarrasque's jaws and a Dragon Turtle's fire. Each is held against the rule book's own sentence,
// then played by people with names.

import { afterEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { riderSplit } from "../../src/shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { walkTo } from "../../src/server/rulebook/board.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), block(name)).sheet;
const says = (name: string, line: string): string => plain(block(name).sections.flatMap((s) => s.entries).find((e) => e.name.startsWith(line))!.text);
const quiet = { writing: false };

let f: SpellFight | undefined;
afterEach(() => f?.done());

/** A fight in which Walter is a creature of the book, with his turn. */
async function against(name: string, sheets: Partial<Record<"sam" | "sarah", Record<string, unknown>>> = {}, spells: string[] = []): Promise<SpellFight> {
  const x = spellFight(spells);
  f = x;
  x.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, hpMax: 400, initiative: 0 } });
  for (const who of ["sam", "sarah"] as const) x.sheet(who, { vitals: vitals(200), attacks: [blow("Spear", 6, "Piercing")], ...sheets[who] });
  await x.begin("open");
  x.put(x.walter, 9, 9);
  x.put(x.sarah, 10, 9);
  x.put(x.sam, 10, 10);
  x.until(x.walter);
  return x;
}

describe("a Pit Fiend's poison", () => {
  it("eats at them, lets nothing heal them, and is thrown off by a saving throw as their turn ends", async () => {
    expect(says("Pit Fiend", "Bite")).toContain("While Poisoned, the target can't regain Hit Points and takes 21 (6d6) Poison damage at the start of each of its turns, and it repeats the save at the end of each of its turns, ending the effect on itself on a success. After 1 minute, it succeeds automatically.");
    const x = await against("Pit Fiend");
    x.hit(x.walter, x.sarah, "Bite");
    expect(x.last().text).toContain("against 21. Failed. Sarah is sick with poison. It eats at them as each of their turns begins, nothing heals them, and they make the saving throw again as each of their turns ends, for a minute at most.");
    // Its Fear Aura is on them besides.
    const sick = () => x.held(x.sarah).filter((g) => g.what !== "frightened");
    expect(sick()).toMatchObject([
      { what: "poisoned", until: "minute", save: { ability: "con", dc: 21 }, starts: { count: 6, sides: 6, kind: "Poison" } },
      { what: "unhealed", upon: "poisoned" },
    ]);
    const before = x.hp(x.sarah);
    x.until(x.sarah);
    expect(x.hp(x.sarah)).toBe(before - 12);
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "heal", amount: 9 }, quiet);
    expect(x.hp(x.sarah)).toBe(before - 12);
    x.d20s(10, 20);
    x.until(x.walter);
    expect(x.whats(x.sarah)).toContain("poisoned");
    // Bitten once more, it is the one poison and not two.
    x.hit(x.walter, x.sarah, "Bite");
    x.d20s(1);
    expect(x.whats(x.sarah).filter((w) => w === "poisoned")).toHaveLength(1);
    x.until(x.sarah);
    x.sheet("sarah", { vitals: vitals(200), attacks: [blow("Spear", 6, "Piercing")], scores: { str: 10, dex: 10, con: 30, int: 10, wis: 10, cha: 10 } });
    x.d20s(19);
    x.until(x.walter);
    expect(sick()).toEqual([]);
  });
});

describe("an Ice Devil's spear", () => {
  const WORDS = "Until the end of its next turn, the target can't take a Bonus Action or Reaction, its Speed decreases by 10 feet, and it can move or take one action on its turn, not both.";
  const left = (x: SpellFight) => turnLeftNow(x.t.world, x.storyId, x.sarah)!.left;

  it("leaves them a move or an action, and is no worse for a second one", async () => {
    expect(says("Ice Devil", "Ice Spear")).toContain(WORDS);
    const x = await against("Ice Devil");
    x.hit(x.walter, x.sarah, "Ice Spear");
    x.hit(x.walter, x.sarah, "Ice Spear");
    expect(x.last().text).toContain("The cold goes deep into Sarah. Until their next turn ends they can take no Reaction and no Bonus Action, have 10 feet less Speed, and move or take an action, not both.");
    expect(x.whats(x.sarah).sort()).toEqual(["no-reaction", "numbed", "speed"]);
    expect(x.held(x.sarah).find((g) => g.what === "speed")!.amount).toBe(-10);
    x.until(x.sarah);
    expect(left(x)).toMatchObject({ actions: 1, bonus: false });
    x.put(x.walter, 2, 2);
    walkTo(x.t.world, x.storyId, { personId: x.sarah, to: { x: 12, y: 9 } }, quiet);
    expect(left(x).actions).toBe(0);
    x.put(x.sam, 13, 9);
    expect(() => x.hit(x.sarah, x.sam, "Spear")).toThrow("Ice Spear: on their turn they can move or take an action, and not both, and they have moved.");
    x.until(x.walter);
    expect(x.held(x.sarah)).toEqual([]);
  });

  it("and whoever has struck stays where they are", async () => {
    const x = await against("Ice Devil");
    x.hit(x.walter, x.sarah, "Ice Spear");
    x.until(x.sarah);
    x.hit(x.sarah, x.walter, "Spear");
    expect(() => walkTo(x.t.world, x.storyId, { personId: x.sarah, to: { x: 12, y: 9 } }, quiet)).toThrow(/Sarah cannot get there this turn: 0 feet/);
  });
});

describe("a Tarrasque's jaws", () => {
  it("hold them fast, and keep them from teleporting until they are free", async () => {
    expect(says("Tarrasque", "Bite")).toContain("the target has the Grappled condition (escape DC 20). Until the grapple ends, the target has the Restrained condition and can't teleport.");
    const x = await against("Tarrasque", {}, ["Misty Step"]);
    x.hit(x.walter, x.sam, "Bite");
    expect(x.whats(x.sam).sort()).toEqual(["grappled", "restrained"]);
    x.until(x.sam);
    expect(() => x.cast("Misty Step", [])).toThrow("Walter Brask has hold of Sam Calloway, who cannot teleport until they are free.");
    // Nor by a Goliath's own, nor along with a friend.
    x.sheet("sam", { character: { cls: "class:fighter", level: 5, background: null, species: "species:goliath", choices: { gift: "cloud" } } });
    expect(() => useFeature(x.t.world, x.storyId, { personId: x.sam, action: "clouds-jaunt" }, quiet)).toThrow("who cannot teleport until they are free.");
    x.until(x.sarah);
    x.sheet("sarah", { vitals: vitals(200), casting: { ability: "int", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Dimension Door", per: 0, asLevel: 0 }] } });
    expect(() => x.cast("Dimension Door", [x.sam], {}, x.sarah)).toThrow("who cannot teleport until they are free.");
    x.sheet("sam", {});
    x.until(x.sam);
    // Free of it, they can.
    x.put(x.walter, 2, 2);
    changeHitPoints(x.t.world, x.storyId, { personId: x.walter, action: "dead" }, quiet);
    x.cast("Misty Step", []);
    expect(x.last().text).toContain("Misty Step");
  });
});

describe("a Dragon Turtle's bite", () => {
  it("leaves nothing to whoever plays", () => {
    const rider = beast("Dragon Turtle").attacks!.find((a) => a.name === "Bite")!.rider!;
    expect(plain(rider)).toBe("Being underwater doesn't grant Resistance to this Fire damage.");
    expect(riderSplit(rider, { fighting: true, map: true }).yours).toBe("");
  });
});

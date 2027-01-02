// Spells whose good is not in their dice, cast by whoever the app plays (docs/rulebook.md R265).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { heartenedBy } from "../../src/shared/rulebook-held.ts";
import { feetApart } from "../../src/shared/rulebook-map.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { personId } from "../helpers/app.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;
beforeEach(() => void (f = spellFight([])));
afterEach(() => f.done());

const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
const hurt = (who: number, amount: number, kind = ""): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind }, quiet);
const gives = (...list: Partial<Given>[]): void => {
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives: list.map((g) => ({ by: f.walter, source: "a blow", until: "fight", who: "", ...g }) as Given) };
  f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Something happens.", data });
};
const has = (who: number, what: string): boolean => lastingNow(f.t.world, f.storyId).some((g) => g.personId === who && g.what === what);
const plays = (): { text: string; dice: DiceRoll }[] => {
  const before = f.lines().length;
  f.play();
  return f.lines().slice(before);
};
const why = (lines: { dice: DiceRoll }[]): string[] => lines.flatMap((l) => (l.dice.tell?.thinks ? [l.dice.tell.says] : []));
const cast = (lines: { dice: DiceRoll }[]): string[] => lines.flatMap((l) => (l.dice.cast ? [l.dice.cast.spell] : []));
const CASTS = (spells: string[], level = 5, slots = [4, 3, 2]) => ({ ability: "wis", level, slots: [...slots, ...Array.from({ length: 9 - slots.length }, () => 0)], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
const WISE = { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 };
const MACE = blow("Mace", 6, "Bludgeoning");

/** Sarah knows these and it is her turn, with Walter at arm's length of Sam. */
async function knows(spells: string[], more: { sarah?: Record<string, unknown>; sam?: Record<string, unknown>; walter?: Record<string, unknown>; slots?: number[] } = {}): Promise<void> {
  f.sheet("walter", { vitals: vitals(200), attacks: [{ ...blow("Maul", 8, "Bludgeoning"), damage: [{ count: 3, sides: 8, plus: 4, kind: "Bludgeoning" }] }], ...more.walter });
  f.sheet("sarah", { vitals: vitals(40), scores: WISE, attacks: [MACE], casting: CASTS(spells, 5, more.slots), ...more.sarah });
  f.sheet("sam", { vitals: vitals(40), attacks: [blow("Battleaxe", 10, "Slashing")], ...more.sam });
  await f.begin("open");
  f.put(f.walter, 7, 9);
  f.put(f.sam, 6, 9);
  f.put(f.sarah, 4, 9);
}

describe("a blow that has just landed", () => {
  it("has a Divine Smite go with it, at once, and the second blow after that", async () => {
    await knows(["Divine Smite"], { sarah: { attacks: [blow("Longsword", 8, "Slashing")], character: { cls: "class:paladin", level: 5, background: null, species: null, choices: { method: "own", scores: WISE, picks: {} } } } });
    f.put(f.sarah, 6, 10);
    f.until(f.sarah);
    f.d20s(15);
    const lines = plays();
    const what = lines.flatMap((l) => (l.dice.attack ? ["blow"] : l.dice.cast ? [l.dice.cast.spell] : []));
    expect(what).toEqual(["blow", "Divine Smite", "blow"]);
  });

  it("and none where the blow goes wide", async () => {
    await knows(["Divine Smite"], { sarah: { attacks: [blow("Longsword", 8, "Slashing")] } });
    f.put(f.sarah, 6, 10);
    f.until(f.sarah);
    f.d20s(2);
    expect(cast(plays())).toEqual([]);
  });
});

describe("somebody who is down", () => {
  it("is steadied by a cantrip from where they stand, with no check", async () => {
    await knows(["Spare the Dying"]);
    hurt(f.sam, 40);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah reaches out to Sam Calloway, who is dying."]);
    expect(standingNow(f.t.world, f.storyId, f.sam).state).toBe("stable");
  });

  it("is up again with an Aid, and the rest of them with it", async () => {
    await knows(["Aid"]);
    hurt(f.sam, 40);
    f.until(f.sarah);
    expect(cast(plays())).toEqual(["Aid"]);
    expect(standingNow(f.t.world, f.storyId, f.sam)).toMatchObject({ state: "up", hp: 5 });
  });
});

describe("what keeps a friend from fighting", () => {
  it("is taken off them with a Lesser Restoration, for a Bonus Action", async () => {
    await knows(["Lesser Restoration"], { sam: { attacks: [blow("Greataxe", 12, "Slashing"), blow("Battleaxe", 10, "Slashing")] } });
    gives({ what: "paralyzed", personId: f.sam, source: "a touch", until: "minute" });
    f.until(f.sarah);
    const lines = plays();
    expect(cast(lines)).toEqual(["Lesser Restoration"]);
    expect(has(f.sam, "paralyzed")).toBe(false);
  });
});

describe("what keeps somebody standing", () => {
  it("is put on whoever needs it: Mage Armor on one who wears none", async () => {
    await knows(["Mage Armor"], { sarah: { scores: { ...WISE, dex: 18 }, vitals: vitals(20, { ac: 10 }) } });
    f.put(f.walter, 5, 9);
    f.put(f.sam, 14, 9);
    f.until(f.sarah);
    expect(cast(plays())).toEqual(["Mage Armor"]);
    expect(has(f.sarah, "ac-base")).toBe(true);
  });

  it("Heroism on whoever is struck at", async () => {
    await knows(["Heroism"]);
    f.until(f.sarah);
    const lines = plays();
    expect(cast(lines)).toEqual(["Heroism"]);
    expect(why(lines)[0]).toBe("Sarah puts heart into Sam Calloway.");
    expect(heartenedBy(heldNow(f.t.world, f.storyId), f.sam)).toHaveLength(1);
  });
});

describe("a spell that is held", () => {
  it("is cast by whoever nobody gets at, and not by somebody who would lose it with the next blow", async () => {
    await knows(["Haste"], { slots: [4, 3, 3] });
    f.put(f.sarah, 1, 9);
    f.put(f.sam, 9, 9);
    f.put(f.walter, 10, 9);
    f.until(f.sarah);
    expect(cast(plays())).toEqual(["Haste"]);
    expect(has(f.sam, "hasted")).toBe(true);
    await knows(["Haste"], { slots: [4, 3, 3] });
    f.put(f.sarah, 7, 10);
    f.put(f.sam, 15, 15);
    f.until(f.sarah);
    expect(cast(plays())).toEqual([]);
  });
});

describe("somebody whose wounds nothing closes", () => {
  it("has no potion and no spell spent on them", async () => {
    await knows(["Cure Wounds"]);
    setGoods(f.t.world, f.sarah, "Potion of Healing");
    hurt(f.sarah, 30);
    gives({ what: "unhealed", personId: f.sarah, source: "Beard", until: "minute" });
    f.until(f.sarah);
    const lines = plays();
    expect(cast(lines)).toEqual([]);
    expect(goodsOf(f.t.world, f.sarah).things.some((t) => t.name.includes("Healing") && t.count > 0)).toBe(true);
  });
});

describe("ground that is held against them", () => {
  it("is around its caster with Spirit Guardians, where somebody is near enough", async () => {
    await knows(["Spirit Guardians"]);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah calls up Spirit Guardians."]);
    expect(has(f.sarah, "emanates")).toBe(true);
  });

  it("is not cast where nobody is", async () => {
    await knows(["Spirit Guardians"]);
    f.put(f.walter, 17, 15);
    f.put(f.sam, 16, 15);
    f.until(f.sarah);
    expect(cast(plays())).toEqual([]);
  });

  it("is a Web over them, and never over a friend", async () => {
    await knows(["Web"]);
    f.put(f.walter, 15, 9);
    f.put(f.sam, 2, 9);
    f.until(f.sarah);
    expect(cast(plays())).toEqual(["Web"]);
    expect(has(f.walter, "within")).toBe(true);
  });

  it("and is laid past a friend who stands beside them, or not at all", async () => {
    await knows(["Web"]);
    f.until(f.sarah);
    plays();
    expect(has(f.walter, "within")).toBe(true);
    expect(has(f.sam, "within")).toBe(false);
    // With them between two friends there is no such place.
    f.sheet("sarah", { vitals: vitals(40), scores: WISE, attacks: [MACE], casting: CASTS(["Web"]) });
    await f.begin("open");
    f.put(f.walter, 7, 9);
    f.put(f.sam, 6, 9);
    f.put(f.sarah, 8, 9);
    f.until(f.sarah);
    expect(cast(plays())).toEqual([]);
  });
});

describe("a Misty Step", () => {
  it("takes them out of a grip, and away", async () => {
    await knows(["Misty Step"]);
    f.put(f.sarah, 8, 9);
    hurt(f.sarah, 25);
    hurt(f.walter, 190);
    gives({ what: "grappled", personId: f.sarah, who: "Sarah", source: "Grapple", bound: true, escape: 15 });
    f.until(f.sarah);
    const lines = plays();
    // What they can do from where they are comes first.
    const first = lines.findIndex((l) => l.dice.attack !== undefined || l.text.includes("Help action"));
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(lines.findIndex((l) => l.dice.cast !== undefined));
    expect(cast(lines)).toEqual(["Misty Step"]);
    expect(has(f.sarah, "grappled")).toBe(false);
    expect(feetApart(at(f.sarah), at(f.walter))).toBeGreaterThan(15);
  });
});

describe("Polymorph, cast by somebody the app plays", () => {
  const SEVENTH = [4, 3, 3, 1];

  it("gives a friend who is in danger the mightiest shape they can have", async () => {
    await knows(["Polymorph"], { slots: SEVENTH, sam: { attacks: [blow("Battleaxe", 10, "Slashing")], vitals: vitals(40, { hitDice: { count: 7, die: 10 } }) } });
    hurt(f.sam, 25);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah gives Sam Calloway the shape of the Giant Ape."]);
    expect(cast(lines)).toEqual(["Polymorph"]);
    expect(standingNow(f.t.world, f.storyId, f.sam)).toMatchObject({ hp: 15, temp: 168 });
  });

  it("makes something harmless of the worst of several enemies, and lets it be while there is another", async () => {
    await knows(["Polymorph"], { slots: SEVENTH, sam: { vitals: vitals(200, { hitDice: { count: 1, die: 10 } }), attacks: [blow("Battleaxe", 10, "Slashing")] }, sarah: { vitals: vitals(200, { hitDice: { count: 1, die: 8 } }) }, walter: { challenge: { rating: "8", xp: 3900 } } });
    const callum = personId(f.t.world, "Callum Reyes");
    setSheet(f.t.world, callum, { scores: WISE, proficiency: 2, vitals: vitals(60), attacks: [blow("Cudgel", 6, "Bludgeoning")] } as never);
    f.t.world.setCastMember(f.t.world.currentScene(f.storyId)!.id, callum, true, "");
    fightDo(f.t.world, f.storyId, { do: "join", fighter: { personId: callum, side: "against", surprised: false } }, quiet);
    f.put(callum, 6, 10);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)[0]).toMatch(/^Sarah means to make a [A-Z][a-z ]+ of Walter Brask, and have them out of the fight\.$/);
    expect(has(f.walter, "reshaped")).toBe(true);
    // Nobody of theirs touches it: the next turns go at the other one.
    f.until(f.sam);
    f.until(f.sarah);
    plays();
    expect(has(f.walter, "reshaped")).toBe(true);
  });
});

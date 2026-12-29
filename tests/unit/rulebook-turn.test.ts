// What a turn in a fight holds, read back from what its lines cost.

import { describe, expect, it } from "vitest";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import type { FightEvent } from "../../src/shared/rulebook-fight.ts";
import { plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import { WEAPONS, masteryOf } from "../../src/shared/rulebook-mastery.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { takesOf } from "../../src/shared/rulebook-takes.ts";
import { attackCost, feetLeft, missing, spellCost, strikeBack, turnsLeft, useGives, type Cost, type Spends } from "../../src/shared/rulebook-turn.ts";

const as = (cls: string, level: number, picks: Record<string, string[]> = {}): Sheet => ({ ...plainSheet(), character: { cls, level, choices: { picks } } }) as unknown as Sheet;
const weapon = (name: string, rider = ""): Pick<Attack, "name" | "rider"> => ({ name, rider });
const sword = weapon("Longsword");
const fist = weapon("Unarmed Strike");

/** Attacks with these until the turn holds no more, and says what each cost. */
function strike(sheet: Sheet, attacks: Pick<Attack, "name" | "rider">[], before: Spends[] = []): Cost[][] {
  const lines = before.map((spends) => ({ spends }));
  const out: Cost[][] = [];
  for (const a of attacks) {
    const cost = attackCost(turnsLeft(lines)(1), true, sheet, a);
    if ("problem" in cost) break;
    out.push(cost.costs);
    lines.push({ spends: { personId: 1, ...cost } });
  }
  return out;
}
describe("what a class makes of a turn", () => {
  const blow = (by: number, at: number) => ({ attack: { personId: by, targetId: at, how: "melee" as const, name: "Claw" }, book: { type: "damage", taken: 3 } });
  const turn = (id: number): { fight: FightEvent } => ({ fight: { type: "turn", turn: id, who: "", round: 1, fresh: false, skipped: [], note: "" } });
  it("moves farther with Dash and Tactical Shift, and not at all after Steady Aim", () => {
    const after = (...uses: [string, number, string][]): number => feetLeft(turnsLeft(uses.map(([id, level, what]) => ({ spends: { personId: 1, costs: ["bonus" as const], ...useGives(id, level, what) } })))(1), 30);
    expect([after(["cunning-action", 2, "Dash"]), after(["cunning-action", 2, "Disengage"]), after(["second-wind", 5, ""]), after(["second-wind", 4, ""]), after(["adrenaline-rush", 1, ""]), after(["steady-aim", 3, ""])]).toEqual([60, 30, 45, 30, 60, 0]);
  });
  it("gives up one attack for a breath weapon", () => {
    expect(takesOf("attack", turnsLeft([])(1), 2)).toEqual({ costs: ["attack"], attacks: 2 });
    const one = [{ spends: { personId: 1, costs: ["attack" as const], attacks: 2 } }];
    expect(missing(turnsLeft(one)(1), true, ["attack"])).toBe("");
    expect(missing(turnsLeft([...one, ...one])(1), true, ["attack"])).toMatch(/no attack left/);
  });
  it("lets a blow be answered with the Reaction, or before anything else once their own turn has begun", () => {
    const answer = (lines: Parameters<typeof turnsLeft>[0], at = 9) => strikeBack(turnsLeft(lines)(1), at);
    expect(answer([turn(9), blow(9, 1)])).toEqual({ costs: ["reaction"] });
    expect(answer([turn(9), blow(9, 1), turn(1)])).toEqual({ costs: [] });
    expect(answer([turn(9), blow(9, 1)], 8)).toHaveProperty("problem");
    expect(answer([turn(9), blow(9, 1), turn(1), turn(9)])).toHaveProperty("problem");
    expect(answer([turn(9), blow(9, 1), turn(1), { spends: { personId: 1, costs: ["attack"], attacks: 1 } }])).toHaveProperty("problem");
    expect(answer([turn(9), { spends: { personId: 1, costs: ["reaction"] } }, blow(9, 1)])).toHaveProperty("problem");
  });
});

const many = (a: Pick<Attack, "name" | "rider">): Pick<Attack, "name" | "rider">[] => Array.from({ length: 12 }, () => a);

describe("attacks in a turn", () => {
  it("are as many as class and level give", () => {
    const count = (cls: string, level: number): number => strike(as(cls, level), many(sword)).length;
    expect([count("Wizard", 20), count("Fighter", 4), count("Fighter", 5), count("Fighter", 11), count("Fighter", 20), count("Paladin", 11), count("Rogue", 20)]).toEqual([1, 1, 2, 3, 4, 2, 1]);
    expect(strike(plainSheet(), many(sword))).toHaveLength(1);
  });
  it("are a whole Attack action more with Action Surge", () => {
    expect(strike(as("Fighter", 5), many(sword), [{ personId: 1, costs: [], gives: { action: 1 } }])).toHaveLength(4);
  });
  it("have one more with a second Light weapon, for the Bonus Action, or for nothing with Nick", () => {
    expect(strike(as("Rogue", 1), [weapon("Shortsword"), ...many(weapon("Dagger"))])).toEqual([["attack"], ["bonus", "nick"]]);
    expect(strike(as("Rogue", 1), [weapon("Shortsword"), ...many(weapon("Dagger", "Mastery, Nick: one more."))])).toEqual([["attack"], ["nick"]]);
    expect(strike(as("Rogue", 1), many(weapon("Shortsword")))).toHaveLength(1);
    expect(strike(as("Rogue", 1), [sword, weapon("Dagger")])).toHaveLength(1);
    expect(strike(as("Rogue", 1), many(weapon("Greatclub")))).toHaveLength(1);
  });
  it("have a Monk's Unarmed Strike as a Bonus Action, and those of Flurry of Blows", () => {
    expect(strike(as("Monk", 1), many(fist))).toEqual([["attack"], ["bonus"]]);
    expect(strike(as("Monk", 5), many(fist), [{ personId: 1, costs: ["bonus"], ...useGives("flurry-of-blows", 5, "") }])).toHaveLength(4);
    expect(strike(as("Monk", 1), many(sword))).toHaveLength(1);
  });
  it("have a Hunter's Horde Breaker, and a Warlock's Thirsting Blade", () => {
    const hit = { spends: { personId: 1, costs: ["attack" as const], attacks: 1 }, attack: { personId: 1, targetId: 7, name: "Longsword" } };
    const hunter = as("Ranger", 3, { prey: ["horde-breaker"] });
    expect(attackCost(turnsLeft([hit])(1), true, hunter, sword, 8)).toEqual({ costs: ["horde"] });
    expect(attackCost(turnsLeft([hit])(1), true, hunter, sword, 7)).toHaveProperty("problem");
    expect(strike(as("Warlock", 5, { invocations: ["thirsting-blade"] }), many(sword))).toHaveLength(2);
  });
  it("are none once the action went on something else", () => {
    expect(strike(as("Fighter", 5), many(sword), [{ personId: 1, costs: ["action"] }])).toHaveLength(0);
  });
});

describe("the rest of a turn", () => {
  const after = (...spends: Omit<Spends, "personId">[]) => turnsLeft(spends.map((s) => ({ spends: { personId: 1, ...s } })))(1);
  it("holds one action, one Bonus Action, one Reaction and one spell slot", () => {
    expect(missing(after(), true, ["magic", "slot"])).toBe("");
    expect(missing(after({ costs: ["attack"], attacks: 2 }), true, ["magic"])).toMatch(/action is used/);
    expect(missing(after({ costs: ["magic", "slot"] }), true, ["bonus", "slot"])).toMatch(/one is the most/);
    expect(missing(after({ costs: ["magic", "slot"] }), true, ["bonus"])).toBe("");
    expect(missing(after({ costs: ["magic"], gives: { action: 1 } }), true, ["magic"])).toMatch(/second one cannot/);
    expect(missing(after({ costs: ["reaction"] }), false, ["reaction"])).toMatch(/Reaction is used/);
    expect(missing(after(), false, ["bonus"])).toMatch(/not their turn/);
  });
  it("prices a spell by its casting time and a feature by what it says it takes", () => {
    expect(spellCost(after(), "Bonus Action", true)).toEqual(["bonus", "slot"]);
    expect(spellCost(after(), "Reaction, which you take when you are hit", true)).toEqual(["reaction", "slot"]);
    expect(spellCost(after({ costs: [], gives: { quick: true } }), "Action", true)).toEqual(["bonus", "slot"]);
    expect((["bonus", "reaction", "magic", "free"] as const).map((takes) => takesOf(takes, after(), 1).costs)).toEqual([["bonus"], ["reaction"], ["magic"], []]);
  });
  it("holds moving as far as their speed, and twice that with Dash", () => {
    expect(feetLeft(after({ costs: [], feet: 20 }), 30)).toBe(10);
    expect(feetLeft(after({ costs: ["action"], feet: 40, dash: true }), 30)).toBe(20);
  });
  it("is whole again when the turn comes round", () => {
    const turn = { type: "turn", turn: 1, round: 2 } as unknown as FightEvent;
    const left = turnsLeft([{ spends: { personId: 1, costs: ["action", "bonus", "reaction"], feet: 30 } }, { fight: turn }])(1);
    expect([left.actions, left.bonus, left.reaction, left.feet]).toEqual([1, true, true, 0]);
  });
});

describe("masteries", () => {
  it("are the book's, weapon by weapon", async () => {
    const book = JSON.parse(await (await import("node:fs/promises")).readFile("rulebooks/srd-5.2.1/entries/weapons.json", "utf8")) as { name: string; mastery: string; properties: string[] }[] | { entries: { name: string; mastery: string; properties: string[] }[] };
    const list = Array.isArray(book) ? book : book.entries;
    expect(WEAPONS.map((w) => [w.name, w.mastery, w.light])).toEqual(list.map((w) => [w.name, w.mastery, w.properties.includes("Light")]));
    expect(srd()).toBeTruthy();
  });
  it("are used by whoever has them: as written on the attack, as chosen, or the first weapons of a sheet that never chose", () => {
    const greatsword = weapon("Greatsword");
    const armed = (cls: string, level: number, names: string[], picks: Record<string, string[]> = {}): Sheet => ({ ...as(cls, level, picks), attacks: names.map((n) => weapon(n)) }) as unknown as Sheet;
    expect(masteryOf(plainSheet(), greatsword)).toBeUndefined();
    expect(masteryOf(plainSheet(), weapon("Greatsword", "Mastery, Graze: x"))).toBe("Graze");
    expect(masteryOf(armed("Wizard", 5, ["Greatsword"]), greatsword)).toBeUndefined();
    expect(masteryOf(armed("Fighter", 1, ["Greatsword +1"]), weapon("Greatsword +1"))).toBe("Graze");
    expect(masteryOf(armed("Paladin", 1, ["Mace", "Flail", "Greatsword"]), greatsword)).toBeUndefined();
    expect(masteryOf(armed("Paladin", 1, ["Mace", "Greatsword"], { masteries: ["weapon:greatsword"] }), greatsword)).toBe("Graze");
    expect(masteryOf(armed("Paladin", 1, ["Mace", "Greatsword"], { masteries: ["weapon:greatsword"] }), weapon("Mace"))).toBeUndefined();
  });
  it("let Cleave have one more attack, at somebody else, once", () => {
    const spends: Spends = { personId: 1, costs: ["attack"], attacks: 1 };
    const hit = { spends, attack: { personId: 1, targetId: 7, name: "Greataxe", mastery: { name: "Cleave" as const, says: "" } } };
    const axe = weapon("Greataxe");
    expect(attackCost(turnsLeft([hit])(1), true, plainSheet(), axe, 7)).toHaveProperty("problem");
    expect(attackCost(turnsLeft([hit])(1), true, plainSheet(), axe, 8)).toEqual({ costs: ["cleave"] });
    expect(attackCost(turnsLeft([hit, { spends: { personId: 1, costs: ["cleave"] } }])(1), true, plainSheet(), axe, 9)).toHaveProperty("problem");
  });
  it("and Haste gives one attack more while it is kept up", () => {
    const cast = { cast: { personId: 2, spell: "Haste", dropped: "", results: [{ targetId: 1 }] } };
    const turn = { fight: { type: "turn", turn: 1, round: 2 } as unknown as FightEvent };
    const used = { spends: { personId: 1, costs: ["attack" as const], attacks: 1 } };
    expect(attackCost(turnsLeft([cast, turn, used])(1), true, plainSheet(), sword)).toEqual({ costs: ["haste"] });
    expect(feetLeft(turnsLeft([cast, turn])(1), 30)).toBe(60);
    expect(attackCost(turnsLeft([cast, turn, used, { held: { personId: 2, spell: "Haste", kept: false } }])(1), true, plainSheet(), sword)).toHaveProperty("problem");
  });
});

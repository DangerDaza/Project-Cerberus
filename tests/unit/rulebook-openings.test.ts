// What the Hit Points and Rest screens are filled in with, and that nothing
// is filled in where nothing says so.

import { describe, expect, it } from "vitest";
import { freshStanding, type Standing, type StandingView } from "../../src/shared/rulebook-full.ts";
import { diceWanted, fillHp, fillRest } from "../../src/shared/rulebook-openings.ts";
import type { RestView } from "../../src/shared/rulebook-rest.ts";

const one = (personId: number, name: string, over: Partial<Standing> = {}): StandingView => ({ personId, name, max: 20, standing: { ...freshStanding(20), ...over }, words: "", own: personId === 1, fate: personId === 1 ? "spared" : "dies" }) as StandingView;
const at = (line = "", fighting = false) => ({ line, fighting });
const sam = one(1, "Sam Calloway");
const sarah = one(2, "Sarah");

describe("the Hit Points screen", () => {
  it("opens on the player's own character, with nothing said of an amount", () => {
    expect(fillHp([sarah, sam], at())).toEqual({ personId: 1, action: "damage", amount: "", kind: "", why: "" });
    expect(fillHp([sam, sarah], at("I wave at Sarah."))).toMatchObject({ personId: 2, amount: "", why: "" });
    expect(fillHp([], at())).toMatchObject({ personId: 0 });
  });

  it("opens on the Death Saving Throw that is due, your own first, and on healing in a fight", () => {
    const dying = one(2, "Sarah", { hp: 0, state: "dying" });
    expect(fillHp([sam, dying], at())).toMatchObject({ personId: 2, action: "death-save", why: "Sarah is dying: a Death Saving Throw is next." });
    expect(fillHp([dying, one(1, "Sam Calloway", { hp: 0, state: "dying" })], at())).toMatchObject({ personId: 1, action: "death-save" });
    expect(fillHp([sam, dying], at("", true))).toMatchObject({ personId: 2, action: "heal" });
    expect(fillHp([sam, one(2, "Sarah", { hp: 0, state: "stable" })], at())).toMatchObject({ personId: 2, action: "heal" });
  });

  it("takes an amount from the line the player has begun, before anything else", () => {
    expect(fillHp([sam, sarah], at("The fall costs me 7 bludgeoning damage."))).toMatchObject({ personId: 1, action: "damage", amount: "7", kind: "Bludgeoning" });
    expect(fillHp([sam, sarah], at("Sarah takes 12 damage."))).toMatchObject({ personId: 2, action: "damage", amount: "12", kind: "" });
    expect(fillHp([sam, sarah], at("I drink the potion and regain 5 Hit Points."))).toMatchObject({ personId: 1, action: "heal", amount: "5" });
    expect(fillHp([sam, sarah], at("I drink the potion."))).toMatchObject({ personId: 1, action: "heal", amount: "" });
  });

  it("guesses at nobody: two people in the line, a word that only looks like a name, a number of something else", () => {
    expect(fillHp([sam, sarah], at("Sam deals Sarah 7 damage.")).amount).toBe("");
    const hope = one(2, "Hope");
    expect(fillHp([sam, hope], at("I hope for the best."))).toMatchObject({ personId: 1 });
    expect(fillHp([sam, one(2, "The Miller")], at("The door gives way."))).toMatchObject({ personId: 1 });
    expect(fillHp([sam, sarah], at("I pay 5 gold.")).amount).toBe("");
    expect(fillHp([sam, sarah], at("0 damage")).amount).toBe("");
  });

  it("never fills in a hurt for the dead", () => {
    const dead = one(2, "Sarah", { hp: 0, state: "dead" });
    expect(fillHp([sam, dead], at("Sarah takes 3 damage."))).toMatchObject({ personId: 1 });
    expect(fillHp([one(1, "Sam", { hp: 0, state: "dead" })], at())).toMatchObject({ personId: 1, action: "revive" });
  });
});

const rests = (over: Partial<RestView> = {}): RestView => ({ personId: 1, name: "Sam", own: true, why: "", hp: 10, max: 30, hitDice: { die: 8, left: 5, of: 5, con: 2 }, ...over });
const NOON = "2024-05-03T12:00";

describe("the Rest screen", () => {
  it("fills in the dice that would make someone whole, and never more than are left", () => {
    expect(diceWanted(rests())).toBe(4);
    expect(diceWanted(rests({ hp: 29 }))).toBe(1);
    expect(diceWanted(rests({ hp: 30 }))).toBe(0);
    expect(diceWanted(rests({ hitDice: { die: 8, left: 2, of: 5, con: 2 } }))).toBe(2);
    expect(diceWanted(rests({ hitDice: { die: 4, left: 50, of: 50, con: -5 } }))).toBe(20);
    expect(diceWanted(rests({ hitDice: null }))).toBe(0);
    expect(diceWanted(rests({ why: "Sam is dead, and does not rest." }))).toBe(0);
  });

  it("goes by the line, then the hour, then whether anyone has a die left", () => {
    const kind = (line: string, storyTime: string, people = [rests()]) => fillRest(people, { line, storyTime }).kind;
    expect(kind("", NOON)).toBe("short");
    expect(kind("", "2024-05-03T20:00")).toBe("long");
    expect(kind("", "2024-05-03T04:59")).toBe("long");
    expect(kind("", "2024-05-03T05:00")).toBe("short");
    expect(kind("We make camp.", NOON)).toBe("long");
    expect(kind("We stop to catch our breath.", "2024-05-03T23:00")).toBe("short");
    expect(kind("", NOON, [rests({ hitDice: { die: 8, left: 0, of: 5, con: 2 } })])).toBe("long");
    // Nobody hurt: a short stop, for what else it brings back.
    expect(kind("", NOON, [rests({ hp: 30, hitDice: null })])).toBe("short");
  });

  it("says nothing of the hour when the story does not tell it", () => {
    expect(fillRest([rests()], { line: "", storyTime: "" })).toEqual({ kind: "short", dice: { 1: 4 }, why: "" });
    expect(fillRest([rests()], { line: "", storyTime: "2024-05-03" }).why).toBe("");
  });
});

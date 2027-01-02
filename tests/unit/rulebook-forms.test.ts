// Whoever changes shape by their own stat block (docs/rulebook.md R274): what a werewolf can do as a person, as a wolf and
// as something between them, a vampire as a bat and as mist, a mimic that holds on to whoever touches it, and a vampire in
// running water (R275).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { asForm, betterForm, fitsForm, formNow, formTitle, formsOf, shiftOf } from "../../src/shared/rulebook-forms.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import { runningOf } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, walkOf } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, hurtLines } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const named = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const sheetOf = (name: string): Sheet => sheetFromStatBlock(named(name), book.entry(named(name).id)!.statBlock!).sheet as Sheet;
const printed = (name: string, entry: string): string => plain(book.entry(named(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(entry))!.text);
const quiet = { writing: false };
const SHIFT = `${ACT_ID}Shape-Shift`;

/** A sheet of the book in one form of its own. */
const as = (name: string, id: string): Sheet => ((s) => ((shift) => asForm(s, shift, formsOf(shift).find((x) => x.id === id)!))(shiftOf(s)!))(sheetOf(name));
const names = (s: Sheet): string[] => (s.attacks ?? []).map((a) => a.name.replace(/ \(.*$/, ""));

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt"])));
afterEach(() => f.done());

const now = (id = f.walter): Sheet => sheetIn(f.t.world, f.storyId, id);
const given = (id = f.walter): Given[] => lastingNow(f.t.world, f.storyId).filter((g) => g.personId === id);
const at = (id = f.walter) => boardNow(f.t.world, f.storyId)!.stands.find((s) => s.personId === id)!;
const shift = (choice: string, id = f.walter): string => {
  useFeature(f.t.world, f.storyId, { personId: id, action: SHIFT, choice }, quiet);
  return f.last().text;
};
const button = (id = f.walter) => usesView(f.t.world, f.storyId).find((u) => u.personId === id)?.actions.find((a) => a.id === SHIFT);
const begins = async (name: string, more: Record<string, unknown> = {}, ground: Parameters<SpellFight["begin"]>[0] = "open", light: Parameters<SpellFight["begin"]>[1] = "dim", rules: Record<string, unknown> = {}): Promise<void> => {
  const own = sheetOf(name);
  f.sheet("sam", { attacks: [blow("Longsword", 8)], vitals: vitals(400) });
  f.sheet("sarah", { attacks: [blow("Longsword", 8)], vitals: vitals(400) });
  f.sheet("walter", { ...own, vitals: { ...own.vitals!, hpMax: 200, initiative: 0 }, ...more });
  await f.begin(ground, light, rules);
  f.put(f.walter, 2, 8);
  f.put(f.sam, 10, 8);
  f.put(f.sarah, 10, 10);
};

describe("what the book says", () => {
  it("is read for everybody in it who shape-shifts", () => {
    const all = creatures.filter((c) => /shape-shifts (?:into|to resemble)/.test(JSON.stringify(book.entry(c.id)!.statBlock)));
    expect(all.map((c) => c.name).filter((name) => !shiftOf(sheetOf(name)))).toEqual([]);
    expect(all).toHaveLength(13);
  });

  it("gives a werewolf three shapes, and each its own", () => {
    expect(printed("Werewolf", "Shape-Shift")).toBe(
      "The werewolf shape-shifts into a Large wolf-humanoid hybrid or a Medium wolf, or it returns to its true humanoid form. Its game statistics, other than its size, are the same in each form. Any equipment it is wearing or carrying isn't transformed.",
    );
    const s = shiftOf(sheetOf("Werewolf"))!;
    expect(s).toMatchObject({ name: "Shape-Shift", bonus: true, begins: "humanoid" });
    expect(formsOf(s).map(formTitle)).toEqual(["Half wolf, half human (Large)", "A wolf (Medium)", "A person"]);
    expect(names(as("Werewolf", "humanoid"))).toEqual(["Scratch", "Longbow"]);
    expect(names(as("Werewolf", "wolf"))).toEqual(["Bite", "Scratch"]);
    expect(names(as("Werewolf", "hybrid"))).toEqual(["Bite", "Scratch", "Longbow"]);
    expect([as("Werewolf", "humanoid"), as("Werewolf", "wolf"), as("Werewolf", "hybrid")].map((x) => x.vitals!.speed)).toEqual([30, 40, 30]);
    expect(as("Werewolf", "hybrid").size).toBe("large");
  });

  it("gives an imp the legs or the wings of what it looks like", () => {
    expect(printed("Imp", "Shape-Shift")).toContain("Its game statistics are the same in each form, except for its Speed.");
    expect(as("Imp", "rat").vitals).toMatchObject({ speed: 20 });
    expect(as("Imp", "rat").vitals!.fly).toBeUndefined();
    expect(as("Imp", "raven").vitals!.fly).toEqual({ feet: 60 });
    expect(as("Imp", "own").vitals!.fly).toEqual({ feet: 40 });
    expect(shiftOf(sheetOf("Imp"))!.bonus).toBeUndefined();
  });

  it("leaves a succubus her wings in her true form alone", () => {
    expect(printed("Succubus", "Shape-Shift")).toContain("its Fly Speed is available only in its true form");
    expect(as("Succubus", "humanoid").vitals!.fly).toBeUndefined();
    expect(as("Succubus", "own").vitals!.fly).toEqual({ feet: 60 });
  });

  it("gives a vampire as mist no action and no voice, and as a bat its bite", () => {
    const says = printed("Vampire", "Shape-Shift");
    for (const words of ["While in bat form, the vampire can't speak.", "While in mist form, the vampire can't take any actions, speak, or manipulate objects.", "It has Resistance to all damage, except the damage it takes from sunlight."]) expect(says).toContain(words);
    const bat = as("Vampire", "bat");
    expect(bat).toMatchObject({ size: "tiny", vitals: { speed: 5, fly: { feet: 30 } } });
    expect(names(bat)).toEqual([]);
    expect(bat.multiattack).toBeUndefined();
    expect(bat.acts!.some((a) => a.name.startsWith("Bite"))).toBe(true);
    const mist = as("Vampire", "mist");
    expect(mist.attacks).toEqual([]);
    expect(mist.acts!.some((a) => a.name.startsWith("Bite") || a.name === "Beguile")).toBe(false);
    expect(mist.vitals!.resist).toHaveLength(13);
    expect(names(as("Vampire", "own"))).toEqual(["Grave Strike"]);
  });

  it("knows which form a name is for", () => {
    expect(fitsForm("Bite (Wolf or Hybrid Form Only)", { tag: "wolf" })).toBe(true);
    expect(fitsForm("Bite (Wolf or Hybrid Form Only)", { tag: "humanoid" })).toBe(false);
    expect(fitsForm("Scare (1/Day)", { tag: "bat" })).toBe(true);
  });

  it("has a werewolf fight as something between, and a vampire as itself", () => {
    const best = (name: string, from: string): string | undefined => ((s) => ((x) => betterForm(s, x, formsOf(x).find((y) => y.id === from)!)?.id)(shiftOf(s)!))(sheetOf(name));
    for (const name of ["Werebear", "Wereboar", "Wererat", "Weretiger", "Werewolf"]) expect(best(name, "humanoid")).toBe("hybrid");
    expect(best("Werewolf", "hybrid")).toBeUndefined();
    expect(best("Vampire", "mist")).toBe("own");
    expect(best("Mimic", "object")).toBeUndefined();
    expect(best("Succubus", "humanoid")).toBe("own");
  });
});

describe("in a fight", () => {
  it("there is no bite in a person's shape, and there is in a wolf's, for a Bonus Action", async () => {
    await begins("Werewolf");
    f.until(f.walter);
    f.put(f.walter, 9, 8);
    expect(names(now())).toEqual(["Scratch", "Longbow"]);
    expect(() => attackWith(f.t.world, f.storyId, { personId: f.walter, targetId: f.sam, attack: "Bite (Wolf or Hybrid Form Only)" }, quiet)).toThrow("Walter Brask has the shape of a person now, and no Bite in it. Shape-Shift comes first.");
    expect(button()).toMatchObject({ takes: "bonus", why: "", asks: [{ kind: "choice", label: "Into what. Now: a person", options: [{ id: "hybrid", name: "Half wolf, half human (Large)" }, { id: "wolf", name: "A wolf (Medium)" }] }] });
    expect(shift("wolf")).toBe("Special action. Walter Brask uses Shape-Shift. Walter Brask becomes a wolf.");
    expect(turnLeftNow(f.t.world, f.storyId, f.walter)!.left).toMatchObject({ bonus: false, actions: 1 });
    expect(names(now())).toEqual(["Bite", "Scratch"]);
    expect(now().vitals!.speed).toBe(40);
    f.hit(f.walter, f.sam, "Bite (Wolf or Hybrid Form Only)");
    expect(f.last().text).toContain("Bite");
    expect(() => shift("hybrid")).toThrow("Their Bonus Action is used this turn.");
    const g = given().find((x) => x.what === "formed")!;
    expect(givenWords(g)).toBe("Walter Brask has the shape of a wolf until it is ended.");
    expect(givenShort(g)).toBe("as a wolf");
    expect(hurtLines(f.t.world, f.storyId)).toContain("- Walter Brask: has the shape of a wolf now, and not their own.");
  });

  it("is their own again by the same way, and comes off with Undo", async () => {
    await begins("Werewolf");
    f.sheet("sam", { ...sheetOf("Werewolf") });
    f.until(f.sam);
    shift("wolf", f.sam);
    expect(names(now(f.sam))).toEqual(["Bite", "Scratch"]);
    f.takeBack();
    expect(names(now(f.sam))).toEqual(["Scratch", "Longbow"]);
    f.until(f.walter);
    shift("wolf");
    f.next();
    f.until(f.walter);
    expect(() => shift("wolf")).toThrow("Walter Brask has the shape of a wolf already.");
    expect(() => shift("bear")).toThrow("Say what Walter Brask changes into: half wolf, half human, or a person.");
    expect(shift("humanoid")).toBe("Special action. Walter Brask uses Shape-Shift. Walter Brask is a person again.");
    expect(given().some((g) => g.what === "formed")).toBe(false);
    expect(names(now())).toEqual(["Scratch", "Longbow"]);
  });

  it("takes up as much of the map as its size does, where there is room", async () => {
    await begins("Werewolf");
    f.until(f.walter);
    expect(at().size).toBe("medium");
    shift("hybrid");
    expect(at()).toMatchObject({ x: 2, y: 8, size: "large" });
    f.next();
    f.until(f.walter);
    shift("humanoid");
    expect(at()).toMatchObject({ x: 2, y: 8, size: "medium" });
  });

  it("outlasts the fight and a new scene, and is theirs outside a fight as well", async () => {
    await begins("Werewolf");
    f.until(f.walter);
    shift("wolf");
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(names(now())).toEqual(["Bite", "Scratch"]);
    expect(button()).toMatchObject({ why: "" });
    expect(shift("humanoid")).toContain("is a person again");
    expect(names(now())).toEqual(["Scratch", "Longbow"]);
  });

  it("an enemy takes the shape it fights best in by itself, and then bites", async () => {
    await begins("Werewolf", {}, "open", "dim", { foesPlain: true });
    f.put(f.sam, 4, 8);
    f.until(f.walter);
    const from = f.lines().length;
    f.play();
    const mine = f.lines().slice(from).map((l) => l.text);
    expect(mine.findIndex((l) => l.includes("becomes half wolf, half human"))).toBeGreaterThan(-1);
    expect(mine.findIndex((l) => l.includes("becomes half wolf, half human"))).toBeLessThan(mine.findIndex((l) => l.includes("Bite")));
    expect(mine.filter((l) => l.includes("Shape-Shift"))).toHaveLength(1);
  });

  it("nobody beside the player gives themselves away by it", async () => {
    await begins("Werewolf");
    const own = sheetOf("Werewolf");
    f.sheet("sarah", { ...own, vitals: { ...own.vitals!, hpMax: 200 } });
    f.sheet("walter", { attacks: [blow("Club")], vitals: vitals(200) });
    await f.begin("open", "dim");
    f.put(f.sarah, 4, 8);
    f.put(f.walter, 6, 8);
    f.until(f.sarah);
    const from = f.lines().length;
    f.play();
    expect(f.lines().slice(from).some((l) => l.text.includes("Shape-Shift"))).toBe(false);
  });
});

describe("a vampire", () => {
  it("does nothing with its action as mist, resists everything, and is itself again for a Bonus Action", async () => {
    await begins("Vampire");
    f.until(f.walter);
    expect(shift("mist")).toBe("Special action. Walter Brask uses Shape-Shift. Walter Brask becomes a cloud of mist.");
    expect(turnLeftNow(f.t.world, f.storyId, f.walter)!.left).toMatchObject({ actions: 0, less: { why: "As mist they can take no action. Shape-Shift gives them their own shape again." } });
    const had = f.hp(f.walter);
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 20, kind: "Fire" }, quiet);
    expect(had - f.hp(f.walter)).toBe(10);
    f.next();
    f.until(f.walter);
    expect(shift("own")).toBe("Special action. Walter Brask uses Shape-Shift. Walter Brask is back in their own shape.");
    expect(turnLeftNow(f.t.world, f.storyId, f.walter)!.left.actions).toBe(1);
  });

  it("does not change in the sun, which burns it as mist as well", async () => {
    await begins("Vampire", {}, "open", "sun");
    f.until(f.walter);
    expect(button()!.why).toBe("Not in sunlight.");
    expect(() => shift("bat")).toThrow("Walter Brask: Not in sunlight.");
  });

  it("takes 20 Acid damage for a turn that ends in running water, does not change there, and goes round it", async () => {
    expect(printed("Vampire Spawn", "Vampire Weakness")).toContain("The vampire takes 20 Acid damage if it ends its turn in running water.");
    expect(traitOf(sheetOf("Vampire"), "wilts")!.does.water).toEqual({ amount: 20, kind: "Acid" });
    expect(traitOf(sheetOf("Vampire Spawn"), "wilts")!.does.water).toEqual({ amount: 20, kind: "Acid" });
    await begins("Vampire", {}, "ford");
    const ground = boardNow(f.t.world, f.storyId)!.ground;
    const runs = [...runningOf(ground)].map((k) => k.split(",").map(Number) as [number, number]);
    expect(runs.length).toBeGreaterThan(0);
    const [x, y] = runs[Math.floor(runs.length / 2)]!;
    f.put(f.walter, x, y);
    f.until(f.walter);
    expect(button()!.why).toBe("Not in running water.");
    expect(walkOf(f.t.world, f.storyId, f.walter)!.areas.some((a) => a.shun)).toBe(true);
    const had = f.hp(f.walter);
    f.next();
    expect(had - f.hp(f.walter)).toBe(20);
    expect(f.lines().some((l) => l.text.includes("Vampire Weakness: their turn ends in running water."))).toBe(true);
  });

  it("a pool does not run", () => {
    for (const rows of [["......", ".ww...", ".ww...", "......"], ["www...", "www...", "......"]]) expect(runningOf({ id: "x", name: "x", rows } as never).size).toBe(0);
    expect(runningOf({ id: "x", name: "x", rows: ["......", "wwwwww", "......"] } as never).size).toBe(6);
  });
});

describe("a mimic", () => {
  it("is a thing to begin with, and holds on to whoever lays a hand on it", async () => {
    expect(printed("Mimic", "Adhesive")).toBe("The mimic adheres to anything that touches it. A Huge or smaller creature adhered to the mimic has the Grappled condition (escape DC 13). Ability checks made to escape this grapple have Disadvantage.");
    const s = sheetOf("Mimic");
    expect(formNow(shiftOf(s)!, [], 1).id).toBe("object");
    expect(traitOf(as("Mimic", "object"), "sticks")!.does).toEqual({ is: "sticks", size: "huge", dc: 13 });
    expect(traitOf(as("Mimic", "blob"), "sticks")).toBeUndefined();
    await begins("Mimic");
    f.put(f.sam, 3, 8);
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    expect(f.last().text).toContain("Sam Calloway sticks fast to Walter Brask.");
    expect(given(f.sam)).toMatchObject([{ what: "grappled", by: f.walter, escape: 13, tight: true, source: "Adhesive" }]);
  });

  it("lets a weapon go, and holds nobody in its true form", async () => {
    await begins("Mimic");
    f.put(f.sam, 3, 8);
    f.put(f.sarah, 3, 9);
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Longsword");
    expect(given(f.sam)).toEqual([]);
    f.until(f.walter);
    expect(shift("blob")).toContain("Walter Brask becomes a shapeless thing.");
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    expect(given(f.sam)).toEqual([]);
  });

  it("holds whoever takes hold of it", async () => {
    await begins("Mimic");
    f.put(f.sam, 3, 8);
    f.until(f.sam);
    f.d20s(1);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "grapple" }, quiet);
    if (given(f.walter).some((g) => g.what === "grappled")) expect(given(f.sam).map((g) => g.source)).toEqual(["Adhesive"]);
    else expect(given(f.sam)).toEqual([]);
  });
});

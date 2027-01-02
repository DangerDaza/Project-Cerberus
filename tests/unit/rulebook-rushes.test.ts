// The Bonus Actions of a stat block that move somebody, or follow a blow with another (docs/rulebook.md R229): a Blink
// Dog is gone and back, a Troll runs at somebody, a gnoll strikes again at the sight of blood.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf, readActs } from "../../src/shared/rulebook-acts.ts";
import { standOf, treePairs } from "../../src/shared/rulebook-board.ts";
import { straightTo } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { bloodOn, readRush, rushesOf, type Rush } from "../../src/shared/rulebook-rushes.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };
const printed = book.ofKind("creature").flatMap((c) =>
  (book.entry(c.id)!.statBlock?.sections ?? []).filter((s) => ["Actions", "Bonus Actions"].includes(s.title)).flatMap((s) => s.entries.map((e) => ({ creature: c.name, name: plain(e.name), text: plain(e.text) }))),
);

describe("what the book says", () => {
  it("is read for every creature that has one of them, and for no other", () => {
    const all = book.ofKind("creature").flatMap((c) => rushesOf(beast(c.name)).map((r) => `${c.name}: ${r.name}`)).sort();
    expect(all).toEqual([
      "Balor: Teleport", "Blink Dog: Teleport", "Bulette: Leap", "Clay Golem: Hasten", "Dryad: Tree Stride", "Ettercap: Reel", "Giant Ape: Leap", "Giant Hyena: Rampage", "Giant Seahorse: Bubble Dash", "Gnoll Warrior: Rampage",
      "Half-Dragon: Leap", "Hezrou: Leap", "Lamia: Leap", "Marilith: Teleport", "Roc: Swoop", "Roper: Reel", "Sahuagin Warrior: Aquatic Charge", "Seahorse: Bubble Dash", "Troll: Charge", "Weretiger: Prowl", "Xorn: Charge",
    ]);
    // None of them is among what asks for a saving throw, and none is left out of the sheet.
    for (const c of ["Blink Dog", "Troll", "Ettercap"]) expect(actsOf(beast(c)).some((a) => rushesOf(beast(c)).some((r) => r.name === a.name))).toBe(false);
  });

  const each: readonly [string, string, string, Partial<Rush>][] = [
    ["Blink Dog", "Teleport", "The dog teleports up to 40 feet to an unoccupied space it can see.", { does: { is: "teleports", feet: 40 }, limit: { is: "recharge", from: 4 }, yours: "" }],
    ["Dryad", "Tree Stride", "If within 5 feet of a Large or bigger tree, the dryad teleports to an unoccupied space within 5 feet of a second Large or bigger tree that is within 60 feet of the previous tree.", { does: { is: "teleports", feet: 70, trees: 60 }, yours: "" }],
    ["Balor", "Teleport", "The balor teleports itself or a willing demon within 10 feet of itself up to 60 feet to an unoccupied space the balor can see.", { does: { is: "teleports", feet: 60 }, yours: "It can send a willing demon within 10 feet of itself instead of itself." }],
    ["Bulette", "Leap", "The bulette jumps up to 30 feet by spending 10 feet of movement.", { does: { is: "leaps", feet: 30, costs: 10 } }],
    ["Troll", "Charge", "The troll moves up to half its Speed straight toward an enemy it can see.", { does: { is: "charges", half: true } }],
    ["Xorn", "Charge", "The xorn moves up to its Speed or Burrow Speed straight toward an enemy it can sense.", { does: { is: "charges", half: false } }],
    ["Gnoll Warrior", "Rampage", "Immediately after dealing damage to a creature that is already Bloodied, the gnoll moves up to half its Speed, and it makes one Rend attack.", { does: { is: "rampages", attack: "Rend" }, limit: { is: "day", times: 1 } }],
    ["Giant Hyena", "Rampage", "Immediately after dealing damage to a creature that was already Bloodied, the hyena can move up to half its Speed, and it makes one Bite attack.", { does: { is: "rampages", attack: "Bite" } }],
    ["Ettercap", "Reel", "The ettercap pulls one creature within 30 feet of itself that is Restrained by its Web Strand up to 25 feet straight toward itself.", { does: { is: "reels", within: 30, feet: 25, by: "Web Strand" } }],
    ["Giant Seahorse", "Bubble Dash", "While underwater, the seahorse moves up to half its Swim Speed without provoking Opportunity Attacks.", { does: { is: "darts", half: true } }],
    ["Seahorse", "Bubble Dash", "While underwater, the seahorse moves up to its Swim Speed without provoking Opportunity Attacks.", { does: { is: "darts", half: false }, action: true }],
    ["Sahuagin Warrior", "Aquatic Charge", "The sahuagin swims up to its Swim Speed straight toward an enemy it can see.", { does: { is: "charges", half: false, swims: true } }],
    ["Roc", "Swoop", "If the roc has a creature Grappled, the roc flies up to half its Fly Speed without provoking Opportunity Attacks and drops that creature.", { does: { is: "swoops" }, limit: { is: "recharge", from: 5 } }],
    ["Clay Golem", "Hasten", "The golem takes the Dash and Disengage actions.", { does: { is: "hastens" }, limit: { is: "recharge", from: 5 } }],
  ];
  it.each(each)("%s: %s", (creature, name, sentence, is) => {
    expect(printed.find((p) => p.creature === creature && p.name.startsWith(name))!.text).toBe(sentence);
    expect(rushesOf(beast(creature))).toEqual([expect.objectContaining({ name, ...is })]);
  });

  it("is kept on a sheet with its words, and is none without the mark of a Bonus Action", () => {
    const acts = beast("Ettercap").acts!;
    expect(acts.map((a) => a.name)).toContain("Reel");
    expect(readActs(JSON.parse(JSON.stringify(acts)))).toEqual(acts);
    expect(readRush({ name: "Charge", text: "The troll moves up to half its Speed straight toward an enemy it can see." })).toBeUndefined();
  });
});

describe("read from the lines", () => {
  it("the blood is fresh while the blow is the last thing they did", () => {
    const stood = (before: number, max = 20) => ({ before: { hp: before, temp: 0, state: "up" as const, successes: 0, failures: 0, spared: false }, after: { hp: 1, temp: 0, state: "up" as const, successes: 0, failures: 0, spared: false }, max });
    const hit = (by: number, at: number, before: number) => ({ attack: { personId: by }, spends: { personId: by }, book: { type: "damage" as const, personId: at, who: "", amount: 4, taken: 4 } as never, stood: stood(before) });
    expect(bloodOn([hit(1, 2, 10)], 1)).toBe(2);
    expect(bloodOn([hit(1, 2, 11)], 1)).toBeUndefined();
    // Somebody else's Reaction comes between, and changes nothing.
    expect(bloodOn([hit(1, 2, 10), hit(3, 1, 20)], 1)).toBe(2);
    expect(bloodOn([hit(1, 2, 10), { tell: { moved: { personId: 1 } } }], 1)).toBeUndefined();
    expect(bloodOn([hit(1, 2, 10), { attack: { personId: 1 } }], 1)).toBeUndefined();
    expect(bloodOn([hit(1, 2, 10), { fight: { type: "turn" } }], 1)).toBeUndefined();
  });

  it("a straight line has as many squares as there are between two places", () => {
    expect(straightTo({ x: 0, y: 0 }, { x: 3, y: 0 })).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]);
    expect(straightTo({ x: 4, y: 4 }, { x: 0, y: 2 })).toHaveLength(4);
    expect(straightTo({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([]);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight([])));
  afterEach(() => f.done());

  /** Walter Brask is the whole creature, on his own turn, with 200 Hit Points. Sam and Sarah are against it. */
  const begun = async (creature: string, more: { sam?: Record<string, unknown>; ground?: string } = {}): Promise<void> => {
    const c = beast(creature);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 } });
    if (more.sam) f.sheet("sam", more.sam);
    await f.begin(more.ground);
    f.until(f.walter);
  };
  /** Sam is the creature, on the player's side, and acts first. */
  const ours = async (creature: string, ground = "open"): Promise<void> => {
    const c = beast(creature);
    f.sheet("sam", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 9 } });
    await f.begin(ground);
  };
  const use = (name: string, by: number, target?: number): DiceRoll => useFeature(f.t.world, f.storyId, { personId: by, action: ACT_ID + name, ...(target ? { target } : {}) }, quiet);
  const view = (name: string, who: number) => usesView(f.t.world, f.storyId).find((u) => u.personId === who)!.actions.find((a) => a.id === ACT_ID + name)!;
  const hurt = (who: number, amount: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount }, quiet);
  const at = (who: number): [number, number] => ((s) => [s.x, s.y] as [number, number])(standOf(boardNow(f.t.world, f.storyId)!, who)!);
  const feet = (who: number): number => walkOf(f.t.world, f.storyId, who)!.feet;
  const mine = (who = f.walter): DiceRoll[] => f.lines().map((l) => l.dice).filter((d) => d.attack?.personId === who || d.use?.personId === who || d.spends?.personId === who);
  const struckBy = (who: number): boolean => f.lines().some((l) => l.dice.attack?.personId === who);

  it("Bubble Dash goes half a Swim Speed with no opening for anyone, and under water only", async () => {
    await ours("Giant Seahorse", "shore");
    f.put(f.sam, 13, 8);
    f.put(f.walter, 14, 8);
    expect(view("Bubble Dash", f.sam).why).toBe("They do that under water only.");
    f.put(f.sam, 3, 5, "large");
    f.put(f.walter, 5, 5);
    expect(view("Bubble Dash", f.sam)).toMatchObject({ why: "", takes: "bonus" });
    expect(feet(f.sam)).toBe(40);
    use("Bubble Dash", f.sam);
    expect([feet(f.sam), walkOf(f.t.world, f.storyId, f.sam)!.slip, f.left(f.sam).bonus]).toEqual([60, 20, false]);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 1, y: 5 } }, quiet);
    expect([feet(f.sam), struckBy(f.walter)]).toEqual([40, false]);
  });

  it("a small Seahorse's takes its action, for its whole Swim Speed", async () => {
    await ours("Seahorse", "shore");
    f.put(f.sam, 3, 5, "tiny");
    f.put(f.walter, 4, 5);
    expect(view("Bubble Dash", f.sam)).toMatchObject({ why: "", takes: "action" });
    use("Bubble Dash", f.sam);
    expect([f.left(f.sam).actions, f.left(f.sam).bonus, feet(f.sam), walkOf(f.t.world, f.storyId, f.sam)!.slip]).toEqual([0, true, 40, 20]);
    expect(f.left(f.sam).prowls).toBeUndefined();
  });

  it("Aquatic Charge swims straight at somebody, and no farther than the water goes", async () => {
    await ours("Sahuagin Warrior", "shore");
    f.put(f.sam, 1, 5);
    f.put(f.sarah, 0, 14);
    f.put(f.walter, 12, 5);
    expect(view("Aquatic Charge", f.sam).asks).toMatchObject([{ label: "Who they swim at", only: [f.walter] }]);
    use("Aquatic Charge", f.sam, f.walter);
    // Deep water ends at the sixth square of that row.
    expect(at(f.sam)).toEqual([5, 5]);
    expect([f.left(f.sam).bonus, feet(f.sam)]).toEqual([false, 40]);
    f.put(f.sam, 7, 5);
    f.next();
    f.until(f.sam);
    expect(view("Aquatic Charge", f.sam).why).toBe("They do that under water only.");
  });

  it("the app's own sahuagin charges through the water to strike", async () => {
    await begun("Sahuagin Warrior", { ground: "under" });
    f.put(f.walter, 9, 15);
    f.put(f.sam, 9, 0);
    f.put(f.sarah, 8, 0);
    f.play();
    expect(mine().some((d) => d.use?.name === "Aquatic Charge")).toBe(true);
  });

  it("a Blink Dog is somewhere else for its Bonus Action, with its feet and its action left, and nobody strikes at it", async () => {
    await ours("Blink Dog");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 6, 5);
    expect(view("Teleport", f.sam)).toMatchObject({ takes: "bonus", costs: "a Bonus Action", asks: [], why: "" });
    use("Teleport", f.sam);
    expect(f.last().dice.use!.jump).toEqual({ feet: 40 });
    expect(() => walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 15, y: 5 }, blink: true }, quiet)).toThrow("That is 45 feet away, and it reaches 40.");
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 14, y: 5 }, blink: true }, quiet);
    expect(at(f.sam)).toEqual([14, 5]);
    expect(struckBy(f.walter)).toBe(false);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    expect(feet(f.sam)).toBe(40);
    expect(view("Teleport", f.sam).why).toBe("Teleport is used up. As each of their turns begins a d6 is rolled, and a 4 or higher brings it back.");
  });

  it("a Dryad steps into one tree and out of another, which she need not see", async () => {
    await ours("Dryad", "road");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 9, 6);
    expect(view("Tree Stride", f.sam).why).toBe("There is no tree within 5 feet of them to step into.");
    expect(() => use("Tree Stride", f.sam)).toThrow("There is no tree within 5 feet of them to step into.");
    // Beside the tree at 4, 4.
    f.put(f.sam, 3, 5);
    expect(view("Tree Stride", f.sam).why).toBe("");
    use("Tree Stride", f.sam);
    expect(f.last().text).toContain("Sam Calloway steps into a tree, and out of another no more than 60 feet from it.");
    const to = (x: number, y: number) => () => walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x, y }, blink: true }, quiet);
    expect(to(9, 6)).toThrow("Sam Calloway comes out within 5 feet of another tree, no more than 60 feet from the one they stepped into.");
    // By the same tree again is by no second one.
    expect(to(5, 5)).toThrow("Sam Calloway comes out within 5 feet of another tree");
    to(13, 6)();
    expect(at(f.sam)).toEqual([13, 6]);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    expect(feet(f.sam)).toBe(30);
  });

  it("and has nowhere to step with no tree about, or under the earth", async () => {
    await ours("Dryad", "room");
    expect(view("Tree Stride", f.sam).why).toBe("There is no tree within 5 feet of them to step into.");
    const rows = ["....", ".T..", "...T"];
    const at = { x: 0, y: 0, size: "medium" as const };
    expect(treePairs({ id: "wood", name: "", rows }, at, 60)).toEqual([{ into: { x: 1, y: 1 }, out: [{ x: 3, y: 2 }] }]);
    expect(treePairs({ id: "wood", name: "", rows }, at, 5)).toEqual([{ into: { x: 1, y: 1 }, out: [] }]);
    expect(treePairs({ id: "dungeon:1", name: "", rows }, at, 60)).toEqual([]);
  });

  it("a leap takes ten feet of their movement, goes over whoever stands there, and whoever they leave strikes", async () => {
    await ours("Lamia");
    f.put(f.walter, 7, 5);
    f.put(f.sam, 4, 5);
    const before = feet(f.sam);
    use("Leap", f.sam);
    expect(feet(f.sam)).toBe(before - 10);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 9, y: 5 }, blink: true }, quiet);
    // It goes through Walter's reach and out of it again: he strikes as it springs.
    expect(struckBy(f.walter)).toBe(true);
    expect(at(f.sam)).toEqual([9, 5]);
    expect(feet(f.sam)).toBe(before - 10);
    expect(f.last().text).toContain("leaps 25 feet");
  });

  it("has no leap left when too few feet are", async () => {
    await ours("Lamia");
    f.put(f.walter, 15, 14);
    f.put(f.sam, 1, 1);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 8, y: 1 } }, quiet);
    expect(view("Leap", f.sam).why).toBe("It takes 10 feet of their movement, and they have 5 left.");
  });

  it("a Troll runs straight at somebody, and has all of its own feet left", async () => {
    await ours("Troll");
    f.put(f.walter, 12, 5);
    f.put(f.sam, 4, 5);
    const before = feet(f.sam);
    expect(view("Charge", f.sam).asks).toMatchObject([{ kind: "target", only: [f.walter] }]);
    expect(() => use("Charge", f.sam)).toThrow("Say who Charge is for.");
    use("Charge", f.sam, f.walter);
    expect(at(f.sam)).toEqual([7, 5]);
    expect(feet(f.sam)).toBe(before);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    // One thing the player did, and one press takes it back.
    f.takeBack();
    expect(at(f.sam)).toEqual([4, 5]);
    expect(f.left(f.sam)).toMatchObject({ bonus: true });
  });

  it("a gnoll strikes again right after it hurts somebody Bloodied, and not otherwise", async () => {
    await begun("Gnoll Warrior", { ground: "open" });
    f.put(f.walter, 5, 5);
    f.put(f.sam, 6, 5);
    f.put(f.sarah, 9, 5);
    f.hit(f.walter, f.sam, "Rend");
    expect(view("Rampage", f.walter).why).toBe("It comes right after they damage somebody who was Bloodied already.");
    f.takeBack();
    f.until(f.walter);
    f.put(f.walter, 5, 5);
    f.put(f.sam, 6, 5);
    hurt(f.sam, 30);
    f.hit(f.walter, f.sam, "Rend");
    const had = feet(f.walter);
    expect(view("Rampage", f.walter).why).toBe("");
    use("Rampage", f.walter);
    expect(f.left(f.walter)).toMatchObject({ bonus: false, blow: "Rend" });
    expect(feet(f.walter)).toBe(had + 15);
    f.hit(f.walter, f.sam, "Rend");
    expect(f.left(f.walter).blow).toBe("");
    expect(f.last().dice.spends!.costs).toEqual(["given"]);
    expect(view("Rampage", f.walter).why).toBe("Rampage is used up until they finish a Long Rest.");
  });

  it("an Ettercap pulls in whoever hangs in its web, and nobody else", async () => {
    await begun("Ettercap", { ground: "open" });
    f.put(f.walter, 4, 5);
    f.put(f.sam, 10, 5);
    f.put(f.sarah, 4, 12);
    expect(view("Reel", f.walter).why).toBe("Nobody within 30 feet of them is held by their Web Strand.");
    f.d20s(3);
    use("Web Strand", f.walter, f.sam);
    expect(lastingNow(f.t.world, f.storyId).some((g) => g.what === "restrained" && g.personId === f.sam)).toBe(true);
    expect(() => use("Reel", f.walter, f.sarah)).toThrow("Sarah is not held by Walter Brask's Web Strand, or is more than 30 feet away.");
    use("Reel", f.walter, f.sam);
    expect(at(f.sam)).toEqual([5, 5]);
    expect(lastingNow(f.t.world, f.storyId).some((g) => g.what === "restrained" && g.personId === f.sam)).toBe(true);
  });

  it("a Clay Golem runs and slips away at once", async () => {
    await ours("Clay Golem");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 6, 5);
    const before = feet(f.sam);
    use("Hasten", f.sam);
    expect(feet(f.sam)).toBe(before * 2);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 12, y: 5 } }, quiet);
    expect(struckBy(f.walter)).toBe(false);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
  });

  describe("whoever the app plays", () => {
    it("a Blink Dog gets at somebody its feet would not reach", async () => {
      await begun("Blink Dog", { ground: "open" });
      f.put(f.walter, 1, 5);
      f.put(f.sam, 15, 5);
      f.put(f.sarah, 17, 14);
      f.play();
      expect(mine().some((d) => d.use?.name === "Teleport")).toBe(true);
      expect(mine().some((d) => d.attack?.targetId === f.sam)).toBe(true);
    });

    it("and is gone again once it has bitten", async () => {
      await begun("Blink Dog", { ground: "open", sam: { vitals: vitals(60, { speed: 15, initiative: 9 }) } });
      f.put(f.walter, 5, 5);
      f.put(f.sam, 6, 5);
      f.put(f.sarah, 17, 14);
      f.play();
      const did = mine().map((d) => d.use?.name ?? (d.attack ? "strikes" : "")).filter(Boolean);
      expect(did.at(-1)).toBe("Teleport");
      expect(Math.abs(at(f.walter)[0] - 6)).toBeGreaterThan(3);
    });

    it("a Dryad comes out of a tree beside somebody her feet would not reach", async () => {
      const dryad = beast("Dryad");
      await begun("Dryad", { ground: "road" });
      expect(dryad.attacks!.length).toBeGreaterThan(0);
      f.sheet("walter", { ...dryad, attacks: dryad.attacks!.filter((a) => a.reach === "melee"), casting: undefined, vitals: { ...dryad.vitals!, hpMax: 200, initiative: 0 } });
      f.put(f.walter, 3, 5);
      f.put(f.sam, 13, 7);
      f.put(f.sarah, 17, 15);
      f.play();
      expect(mine().some((d) => d.use?.name === "Tree Stride")).toBe(true);
      expect(mine().some((d) => d.attack?.targetId === f.sam)).toBe(true);
    });

    it("a Troll charges where its feet alone fall short, and strikes", async () => {
      await begun("Troll", { ground: "open" });
      f.put(f.walter, 1, 5);
      f.put(f.sam, 11, 5);
      f.put(f.sarah, 17, 14);
      f.play();
      expect(mine().some((d) => d.use?.name === "Charge")).toBe(true);
      expect(mine().some((d) => d.attack?.targetId === f.sam)).toBe(true);
    });

    it("a Bulette leaps the rest of the way", async () => {
      await begun("Bulette", { ground: "open" });
      f.put(f.walter, 0, 5);
      f.put(f.sam, 13, 5);
      f.put(f.sarah, 17, 14);
      f.play();
      expect(mine().some((d) => d.use?.name === "Leap")).toBe(true);
      expect(mine().some((d) => d.attack?.targetId === f.sam)).toBe(true);
    });

    it("a gnoll goes on at the sight of blood", async () => {
      await begun("Gnoll Warrior");
      hurt(f.sam, 35);
      hurt(f.sarah, 35);
      f.d20s(15, 15, 15, 15);
      f.play();
      const did = mine().filter((d) => d.use || d.attack).map((d) => d.use?.name ?? d.attack!.name);
      expect(did).toContain("Rampage");
      expect(did[did.indexOf("Rampage") + 1]).toBe("Rend");
    });

    it("an Ettercap draws in whoever it has caught", async () => {
      await begun("Ettercap", { ground: "open" });
      f.put(f.walter, 1, 5);
      f.put(f.sam, 7, 5);
      f.put(f.sarah, 17, 14);
      f.d20s(3);
      f.play();
      expect(mine().filter((d) => d.use).map((d) => d.use!.name)).toEqual(["Web Strand", "Reel"]);
      expect(at(f.sam)).toEqual([2, 5]);
    });
  });
});

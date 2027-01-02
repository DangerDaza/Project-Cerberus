// Polymorph, True Polymorph, Shapechange and Animal Shapes (docs/rulebook.md R289 to R291), held against the book's own
// sentences and played on a map.

import { afterEach, describe, expect, it } from "vitest";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { SHAPERS, canBe, ratingValue, reshapedOf, shaperOf } from "../../src/shared/rulebook-polymorph.ts";
import { BEASTS } from "../../src/shared/rulebook-shape.ts";
import { hoursBetween } from "../../src/shared/time.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { castingView } from "../../src/server/rulebook/cast.ts";
import { creatureNamed, allCreatures } from "../../src/server/rulebook/creatures.ts";
import { settleDays } from "../../src/server/rulebook/curses.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, hurtLines, standingNow } from "../../src/server/rulebook/full.ts";
import { countedConditions } from "../../src/server/rulebook/light.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { sheetIn, sheetsIn } from "../../src/server/rulebook/shape.ts";
import { shapesOf } from "../../src/server/rulebook/reshape.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { addHours } from "../../src/shared/time.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const plain = (t: string): string => t.replace(/\u2019/g, "'").replace(/\*/g, "");
const quiet = { writing: false };
let f: SpellFight;
afterEach(() => f?.done());

const ALL = ["Polymorph", "True Polymorph", "Shapechange", "Animal Shapes", "Fire Bolt", "Dispel Magic", "Fly"];
const wizard = (more: Record<string, unknown> = {}) => ({ vitals: vitals(60, { hitDice: { count: 17, die: 6 } }), ...more });
const worth = (rating: string) => ({ challenge: { rating, xp: 100 } });
const sheet = (id: number) => sheetIn(f.t.world, f.storyId, id);
const stand = (id: number) => standingNow(f.t.world, f.storyId, id);
const where = (id: number) => boardNow(f.t.world, f.storyId)!.stands.find((s) => s.personId === id)!;
const shape = (id: number) => reshapedOf(f.held(id), id)?.word;
const button = (id: number, name: string) => usesView(f.t.world, f.storyId).find((u) => u.personId === id)?.actions.find((a) => a.id === `${ACT_ID}${name}`);
const passes = (hours: number): void => {
  const scene = f.t.world.currentScene(f.storyId)!;
  f.t.world.updateScene(scene.id, { place: scene.place, storyTime: addHours(scene.storyTime, hours), weather: scene.weather });
  settleDays(f.t.world, f.storyId);
};

async function begins(ground = "open", walter: Record<string, unknown> = worth("5")): Promise<void> {
  f = spellFight(ALL);
  f.sheet("sam", wizard({ attacks: [blow("Staff")] }));
  f.sheet("sarah", { vitals: vitals(60, { hitDice: { count: 5, die: 8 } }), attacks: [blow("Sword")] });
  f.sheet("walter", { vitals: vitals(200), attacks: [blow("Axe")], ...walter });
  await f.begin(ground);
  f.put(f.sam, 2, 8);
  f.put(f.sarah, 2, 10);
  f.put(f.walter, 7, 8);
}

describe("what the book says of the four", () => {
  it("has each of them as the rules here have it", () => {
    const poly = spellSays("polymorph");
    for (const words of [
      "The target must succeed on a Wisdom saving throw or shape-shift into a Beast form for the duration.",
      "a Challenge Rating equal to or less than the target's (or the target's level if it doesn't have a Challenge Rating)",
      "but the target retains its alignment, personality, creature type, Hit Points, and Hit Point Dice.",
      "The target gains a number of Temporary Hit Points equal to the Hit Points of the Beast form.",
      "These Temporary Hit Points vanish if any remain when the spell ends. The spell ends early on the target if it has no Temporary Hit Points left.",
      "and it can't speak or cast spells.",
      "The creature can't use or otherwise benefit from any of that equipment.",
    ]) expect(poly).toContain(words);
    const mighty = spellSays("true-polymorph");
    expect(mighty).toContain("if you maintain Concentration on this spell for the full duration, the spell lasts until dispelled.");
    expect(mighty).toContain("but it retains its Hit Points, Hit Point Dice, alignment, and personality.");
    const change = spellSays("shapechange");
    expect(change).toContain("and it can't be a Construct or an Undead.");
    expect(change).toContain("you gain a number of Temporary Hit Points equal to the Hit Points of the first form into which you shape-shift");
    expect(change).toContain("proficiencies; and ability to communicate. If you have the Spellcasting feature, you retain it too.");
    const many = spellSays("animal-shapes");
    expect(many).toContain("Each target shape-shifts into a Large or smaller Beast of your choice that has a Challenge Rating of 4 or lower. You can choose a different form for each target.");
    expect(many).toContain("The transformation lasts for the duration or until the target ends it as a Bonus Action.");
  });

  it("gives each of them its own creatures of the book", () => {
    const names = (spell: string) => shapesOf(shaperOf(spell)!).map((s) => s.name);
    expect([...names("Polymorph")].sort()).toEqual(BEASTS.map((b) => b.name).sort());
    expect(names("Polymorph")[0]).toBe("Tyrannosaurus Rex");
    expect(names("Animal Shapes")).toContain("Polar Bear");
    expect(names("Animal Shapes")).not.toContain("Elephant");
    expect(names("Animal Shapes")).not.toContain("Giant Ape");
    expect(names("Shapechange")).toContain("Adult Red Dragon");
    expect(names("Shapechange")).not.toContain("Iron Golem");
    expect(names("Shapechange")).not.toContain("Lich");
    expect(names("True Polymorph")).toContain("Iron Golem");
    for (const s of SHAPERS) for (const shape of shapesOf(s)) expect(creatureNamed(shape.name), shape.name).not.toBeNull();
    expect(allCreatures().filter((c) => /^Swarm/.test(c.type)).every((c) => SHAPERS.every((s) => !canBe(s, c)))).toBe(true);
    expect(ratingValue("1/4")).toBe(0.25);
  });
});

describe("Polymorph", () => {
  it("makes them that Beast, with its numbers, its attacks, its Temporary Hit Points and its size, and nothing of their own but their Hit Points", async () => {
    await begins();
    f.cast("Polymorph", [f.walter], { choice: "Brown Bear" });
    const bear = creatureNamed("Brown Bear")!.sheet;
    expect(sheet(f.walter)).toMatchObject({ scores: bear.scores, attacks: bear.attacks, size: "large", multiattack: bear.multiattack, challenge: { rating: "5" } });
    expect(sheet(f.walter).vitals).toMatchObject({ ac: bear.vitals!.ac, speed: bear.vitals!.speed, hpMax: 200 });
    expect(sheetsIn(f.t.world, f.storyId)[f.walter]!.attacks).toEqual(bear.attacks);
    expect(stand(f.walter)).toMatchObject({ hp: 200, temp: bear.vitals!.hpMax });
    expect(where(f.walter).size).toBe("large");
    expect(f.last().text).toContain("Walter Brask becomes a Brown Bear.");
    expect(f.holding()).toBe("Polymorph");
    expect(hurtLines(f.t.world, f.storyId)).toContain("Walter Brask: a Brown Bear now, by a spell, in body and in wits. They are still who they are at heart, and know their friends, and cannot speak. What they wore and carried is gone into that shape.");
  });

  it("asks for a form that is none too mighty for them, by their Challenge Rating or their level", async () => {
    await begins();
    expect(() => f.cast("Polymorph", [f.walter], { choice: "Giant Ape" })).toThrow("Giant Ape has a Challenge Rating of 7, and Walter Brask can become nothing above 5, their own.");
    expect(() => f.cast("Polymorph", [f.sarah], { choice: "Mammoth" })).toThrow("Mammoth has a Challenge Rating of 6, and Sarah can become nothing above 5, their level.");
    expect(() => f.cast("Polymorph", [f.walter])).toThrow("Say what Walter Brask becomes: a Beast of the rule book.");
    expect(() => f.cast("Polymorph", [f.walter], { choice: "Unicorn" })).toThrow("a Beast of the rule book");
    // Nothing was paid for any of it.
    expect(f.view("Polymorph").choice).toMatchObject({ what: "form", limits: { [f.sarah]: 5, [f.walter]: 5, [f.sam]: 17 } });
    expect(f.left(f.sam).actions).toBe(1);
    const view = f.view("Polymorph").choice!;
    expect(view.ratings![view.options.indexOf("Wolf")]).toBe("1/4");
  });

  it("does nothing to whoever makes the saving throw, and asks none of a friend", async () => {
    await begins();
    f.d20s(15);
    f.cast("Polymorph", [f.walter], { choice: "Rat" });
    expect(shape(f.walter)).toBeUndefined();
    expect(stand(f.walter).temp).toBe(0);
    await begins();
    f.d20s(20);
    f.cast("Polymorph", [f.sarah], { choice: "Giant Crocodile" });
    expect(shape(f.sarah)).toBe("Giant Crocodile");
    expect(f.last().dice.cast!.results[0]!.save!.because.join(" ")).toContain("Sarah is willing, and makes no saving throw.");
  });

  it("ends when the Temporary Hit Points are gone, with what is over of the blow on their own, and frees its caster", async () => {
    await begins();
    f.cast("Polymorph", [f.walter], { choice: "Rat" });
    expect(stand(f.walter)).toMatchObject({ hp: 200, temp: 1 });
    expect(where(f.walter).size).toBe("tiny");
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 5, kind: "Fire" }, quiet);
    expect(stand(f.walter)).toMatchObject({ hp: 196, temp: 0 });
    expect(shape(f.walter)).toBeUndefined();
    expect(f.lines().at(-1)!.text).toContain("Walter Brask has their own shape again.");
    expect(sheet(f.walter).attacks!.map((a) => a.name)).toEqual(["Axe"]);
    expect(where(f.walter).size).toBe("medium");
    expect(f.holding()).toBe("");
  });

  it("takes what is left of them with it when its caster lets go, and not those of something else since", async () => {
    await begins();
    f.cast("Polymorph", [f.walter], { choice: "Wolf" });
    expect(stand(f.walter).temp).toBe(11);
    f.cast("", [], { stop: true });
    expect(stand(f.walter)).toMatchObject({ hp: 200, temp: 0 });
    expect(f.lines().at(-1)!.text).toContain("What shielded Walter Brask against harm is gone.");
    await begins();
    f.cast("Polymorph", [f.sarah], { choice: "Wolf" });
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "temp", amount: 30 }, quiet);
    f.cast("", [], { stop: true });
    expect(shape(f.sarah)).toBeUndefined();
    expect(stand(f.sarah).temp).toBe(30);
  });

  it("is over with the blow that breaks its caster's Concentration, once", async () => {
    await begins();
    f.cast("Polymorph", [f.sarah], { choice: "Wolf" });
    f.d20s(1);
    changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 20, kind: "Fire" }, quiet);
    expect(f.holding()).toBe("");
    expect(f.lines().filter((l) => l.text.includes("Sarah has their own shape again."))).toHaveLength(1);
  });

  it("lets a caster it is on cast nothing, and let go of it all the same", async () => {
    await begins();
    f.cast("Polymorph", [f.sam], { choice: "Tyrannosaurus Rex" });
    expect(stand(f.sam).temp).toBe(creatureNamed("Tyrannosaurus Rex")!.sheet.vitals!.hpMax);
    expect(where(f.sam).size).toBe("huge");
    f.until(f.sam);
    const me = castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!;
    expect(me.barred).toBe("Sam Calloway is a Tyrannosaurus Rex by a spell, and casts nothing in that shape.");
    expect(() => f.cast("Fire Bolt", [f.walter])).toThrow("casts nothing in that shape");
    expect(sheet(f.sam).attacks!.map((a) => a.name)).toEqual(["Bite", "Tail"]);
    f.cast("", [], { stop: true });
    expect(sheet(f.sam).attacks!.map((a) => a.name)).toEqual(["Staff"]);
    expect(where(f.sam).size).toBe("medium");
  });

  it("goes with its hour, on the story's clock as well, and is taken back whole", async () => {
    await begins();
    f.cast("Polymorph", [f.sarah], { choice: "Wolf" });
    f.takeBack();
    expect(shape(f.sarah)).toBeUndefined();
    expect(stand(f.sarah).temp).toBe(0);
    f.cast("Polymorph", [f.sarah], { choice: "Wolf" });
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(shape(f.sarah)).toBe("Wolf");
    passes(0.5);
    expect(shape(f.sarah)).toBe("Wolf");
    passes(1);
    expect(shape(f.sarah)).toBeUndefined();
    expect(stand(f.sarah).temp).toBe(0);
    expect(f.holding()).toBe("");
    expect(hoursBetween("2026-03-03T19:40", f.t.world.currentScene(f.storyId)!.storyTime)).toBe(1.5);
  });

  it("ends on them alone by Dispel Magic", async () => {
    await begins();
    f.cast("Polymorph", [f.sarah], { choice: "Wolf" });
    f.next();
    f.until(f.sam);
    f.d20s(20);
    f.cast("Dispel Magic", [f.sarah]);
    expect(shape(f.sarah)).toBeUndefined();
    expect(stand(f.sarah).temp).toBe(0);
    expect(f.holding()).toBe("");
  });

  it("brings whoever flew on its wings down when it ends", async () => {
    await begins();
    f.cast("Polymorph", [f.sarah], { choice: "Pteranodon" });
    expect(sheet(f.sarah).vitals!.fly).toMatchObject({ feet: 60 });
  });
});

describe("True Polymorph", () => {
  it("makes anything of them, asks no Temporary Hit Points to last, and stays when it was held for its hour", async () => {
    await begins();
    giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === "Poisoned")!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: f.walter, origin: "player", since: "" });
    const counted = () => countedConditions(f.t.world, f.storyId, f.walter).map((c) => c.name);
    expect(counted()).toEqual(["Poisoned"]);
    f.cast("True Polymorph", [f.walter], { choice: "Flesh Golem" });
    expect(sheet(f.walter)).toMatchObject({ kind: "Construct", size: "medium" });
    // The golem's Immunity to being poisoned is theirs for as long as they are one: what they had waits.
    expect(counted()).toEqual([]);
    const temp = stand(f.walter).temp;
    expect(temp).toBeGreaterThan(50);
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: temp, kind: "Fire" }, quiet);
    expect(stand(f.walter)).toMatchObject({ hp: 200, temp: 0 });
    expect(shape(f.walter)).toBe("Flesh Golem");
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    passes(1.5);
    expect(f.lines().at(-1)!.text).toContain("True Polymorph was held for its whole hour: Walter Brask stays a Flesh Golem until the spell is dispelled.");
    expect(shape(f.walter)).toBe("Flesh Golem");
    expect(f.holding()).toBe("");
    // Another spell held, a day gone by and a new scene end none of it.
    f.cast("Fly", [f.sam]);
    passes(30);
    f.t.play.endScene(f.t.world, f.storyId, { scene: { place: "The yard", storyTime: "", weather: "" }, castIds: [f.sam, f.sarah, f.walter] });
    expect(shape(f.walter)).toBe("Flesh Golem");
    expect(f.lines().filter((l) => l.text.includes("stays a Flesh Golem"))).toHaveLength(1);
    f.d20s(20);
    f.cast("Dispel Magic", [f.walter]);
    expect(shape(f.walter)).toBeUndefined();
    expect(f.lines().at(-1)!.text).toContain("Walter Brask has their own shape again.");
    expect(counted()).toEqual(["Poisoned"]);
  });

  it("ends like any other when its caster lets go before that", async () => {
    await begins();
    f.cast("True Polymorph", [f.walter], { choice: "Goblin Minion" });
    expect(stand(f.walter).temp).toBe(7);
    f.cast("", [], { stop: true });
    expect(shape(f.walter)).toBeUndefined();
    expect(stand(f.walter).temp).toBe(0);
  });
});

describe("Shapechange", () => {
  it("leaves its caster their wits, their proficiencies and their spells, and another shape takes a Magic action", async () => {
    await begins();
    f.sheet("sam", wizard({ scores: { str: 8, dex: 10, con: 10, int: 18, wis: 12, cha: 10 }, skills: ["arcana"] }));
    f.cast("Shapechange", [], { choice: "Adult Red Dragon" });
    const dragon = creatureNamed("Adult Red Dragon")!.sheet;
    expect(sheet(f.sam)).toMatchObject({ scores: { str: dragon.scores.str, int: 18, wis: 12 }, size: "huge" });
    expect(sheet(f.sam).skills).toContain("arcana");
    expect(stand(f.sam).temp).toBe(dragon.vitals!.hpMax);
    expect(castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!.barred ?? "").toBe("");
    f.next();
    f.until(f.sam);
    f.cast("Fire Bolt", [f.walter]);
    f.next();
    f.until(f.sam);
    const again = button(f.sam, "Another shape")!;
    expect(again).toMatchObject({ why: "", costs: "a Magic action" });
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: again.id, choice: "Unicorn" }, quiet);
    expect(shape(f.sam)).toBe("Unicorn");
    expect(stand(f.sam).temp).toBe(dragon.vitals!.hpMax);
    expect(where(f.sam).size).toBe("large");
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.sam, action: again.id, choice: "Wolf" }, quiet)).toThrow();
    f.cast("", [], { stop: true });
    expect(stand(f.sam).temp).toBe(0);
    expect(button(f.sam, "Another shape")).toBeUndefined();
  });

  it("gives nothing above its caster's level, no Construct and no Undead", async () => {
    await begins();
    expect(() => f.cast("Shapechange", [], { choice: "Ancient Red Dragon" })).toThrow("can become nothing above 17, their level");
    expect(() => f.cast("Shapechange", [], { choice: "Iron Golem" })).toThrow("any creature but a Construct or an Undead");
  });
});

describe("a creature's own Shapechange", () => {
  const NOTE = "(Beast or Humanoid form only, no Temporary Hit Points gained from the spell, and no Concentration or Temporary Hit Points required to maintain the spell)";

  it("is the same with every creature that has it", () => {
    const has = allCreatures().map((c) => plain(JSON.stringify(srd().entry(c.id)!.statBlock ?? ""))).filter((t) => t.includes("Shapechange"));
    expect(has.length).toBeGreaterThan(8);
    for (const t of has) expect(t).toContain(`Shapechange ${NOTE}`);
  });

  it("makes a Beast or a Humanoid of it, with no Temporary Hit Points and nothing to concentrate on, until it lets it end", async () => {
    const deva = srd().ofKind("creature").find((x) => x.name === "Deva") as CreatureEntry;
    await begins();
    f.sheet("sarah", sheetFromStatBlock(deva, srd().entry(deva.id)!.statBlock!).sheet as unknown as Record<string, unknown>);
    f.until(f.sarah);
    expect(f.view("Shapechange", f.sarah).concentration).toBe(false);
    expect(() => f.cast("Shapechange", [], { choice: "Unicorn" }, f.sarah)).toThrow("Say what Sarah becomes: a Beast or a Humanoid of the rule book.");
    f.cast("Shapechange", [], { choice: "Lion" }, f.sarah);
    expect(shape(f.sarah)).toBe("Lion");
    expect(stand(f.sarah).temp).toBe(0);
    expect(f.holding(f.sarah)).toBe("");
    f.next();
    f.until(f.sarah);
    useFeature(f.t.world, f.storyId, { personId: f.sarah, action: button(f.sarah, "Another shape")!.id, choice: "Bandit" }, quiet);
    expect(shape(f.sarah)).toBe("Bandit");
    f.cast("", [], { dismiss: "Shapechange" }, f.sarah);
    expect(shape(f.sarah)).toBeUndefined();
    expect(f.lines().at(-1)!.text).toContain("Sarah has their own shape again.");
  });
});

describe("Animal Shapes", () => {
  it("gives a golem no form, whose own cannot change", async () => {
    const golem = srd().ofKind("creature").find((x) => x.name === "Clay Golem") as CreatureEntry;
    await begins();
    f.sheet("sarah", sheetFromStatBlock(golem, srd().entry(golem.id)!.statBlock!).sheet as unknown as Record<string, unknown>);
    expect(() => f.cast("Animal Shapes", [f.sarah], { choice: "Wolf" })).toThrow("Sarah cannot shape-shift: Immutable Form.");
  });

  it("gives each who is willing a form of their own for a day, which a Bonus Action of theirs ends", async () => {
    await begins();
    expect(() => f.cast("Animal Shapes", [f.walter], { choice: "Wolf" })).toThrow("Walter Brask is not willing");
    f.cast("Animal Shapes", [f.sam, f.sarah], { choice: "Wolf", choices: { [f.sarah]: "Polar Bear" } });
    expect([shape(f.sam), shape(f.sarah)]).toEqual(["Wolf", "Polar Bear"]);
    expect(f.holding()).toBe("");
    expect([stand(f.sam).temp, stand(f.sarah).temp]).toEqual([11, creatureNamed("Polar Bear")!.sheet.vitals!.hpMax]);
    f.until(f.sarah);
    useFeature(f.t.world, f.storyId, { personId: f.sarah, action: button(f.sarah, "Own shape again")!.id }, quiet);
    expect([shape(f.sam), shape(f.sarah)]).toEqual(["Wolf", undefined]);
    expect(stand(f.sarah).temp).toBe(0);
    expect(f.left(f.sarah).bonus).toBe(false);
    f.until(f.sam);
    const again = button(f.sam, "Another shape")!;
    expect(again.asks[0]).toMatchObject({ kind: "targets", only: [f.sam] });
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: again.id, targets: [f.sam], choice: "Panther" }, quiet);
    expect(shape(f.sam)).toBe("Panther");
    // Its Temporary Hit Points gone, it goes on: only Polymorph hangs on them.
    changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 11, kind: "Fire" }, quiet);
    expect(shape(f.sam)).toBe("Panther");
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    passes(20);
    expect(shape(f.sam)).toBe("Panther");
    passes(5);
    expect(shape(f.sam)).toBeUndefined();
  });
});

describe("the room somebody takes up", () => {
  it("is theirs on the map as soon as they are another size, and where nothing is in the way", async () => {
    f = spellFight(["Enlarge/Reduce"]);
    f.sheet("sarah", { vitals: vitals(60), attacks: [blow("Sword")] });
    await f.begin("open");
    f.put(f.sam, 2, 8);
    f.put(f.sarah, 4, 8);
    f.put(f.walter, 12, 8);
    f.cast("Enlarge/Reduce", [f.sarah], { choice: "Enlarge" });
    expect(where(f.sarah).size).toBe("large");
    f.cast("", [], { stop: true });
    expect(where(f.sarah)).toMatchObject({ size: "medium" });
  });
});

describe("a moonbeam", () => {
  const MOON = ["Polymorph", "Moonbeam", "Animal Shapes"];
  const beam = (at: number, more: Record<string, unknown> = {}) => f.cast("Moonbeam", [], { area: { x: where(at).x, y: where(at).y }, ...more }, f.sarah);
  const CASTS = { ability: "wis", level: 17, slots: [4, 3, 3, 3, 2, 1, 1, 1, 1], pact: null, dc: null, attack: null, spells: [{ name: "Moonbeam", per: 0, asLevel: 0 }] };

  async function lit(walter: Record<string, unknown>): Promise<void> {
    f = spellFight(MOON);
    f.sheet("sarah", { vitals: vitals(60), attacks: [blow("Sword")], casting: CASTS });
    f.sheet("walter", { vitals: vitals(200), attacks: [blow("Axe")], ...walter });
    await f.begin("open");
    f.put(f.sam, 2, 8);
    f.put(f.sarah, 2, 12);
    f.put(f.walter, 9, 8);
  }

  it("says so in the book", () => {
    expect(spellSays("moonbeam")).toContain("if the creature is shape-shifted (as a result of the Polymorph spell, for example), it reverts to its true form and can't shape-shift until it leaves the Cylinder.");
  });

  it("takes a spell's shape off whoever fails, and lets none come while they are in it", async () => {
    await lit(worth("5"));
    f.cast("Polymorph", [f.walter], { choice: "Brown Bear" });
    f.until(f.sarah);
    f.d20s(1);
    beam(f.walter);
    expect(shape(f.walter)).toBeUndefined();
    expect(f.holding()).toBe("");
    expect(where(f.walter).size).toBe("medium");
    expect(f.lines().some((l) => l.text.includes("Walter Brask is shown in the beam as they are: they have their true form, and cannot shape-shift until they are out of it."))).toBe(true);
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Polymorph", [f.walter], { choice: "Wolf" })).toThrow("Walter Brask cannot shape-shift until they are out of the beam.");
    f.until(f.walter);
    const v = walkOf(f.t.world, f.storyId, f.walter)!;
    walkWay(f.t.world, f.storyId, f.walter, wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet), v, { x: 14, y: 8 })!);
    expect(f.held(f.walter).some((g) => g.what === "trueform")).toBe(false);
    f.next();
    f.until(f.sam);
    f.cast("Polymorph", [f.walter], { choice: "Wolf" });
    expect(shape(f.walter)).toBe("Wolf");
  });

  it("gives a werewolf and a Druid their own shape back, and asks its saving throw again every turn", async () => {
    const wolf = srd().ofKind("creature").find((x) => x.name === "Werewolf") as CreatureEntry;
    await lit(sheetFromStatBlock(wolf, srd().entry(wolf.id)!.statBlock!).sheet as unknown as Record<string, unknown>);
    f.until(f.walter);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Shape-Shift`, choice: "wolf" }, quiet);
    f.next();
    f.until(f.sarah);
    expect(sheet(f.walter).attacks!.map((a) => a.name).join()).toContain("Bite");
    f.d20s(1);
    beam(f.walter);
    expect(f.held(f.walter).some((g) => g.what === "formed")).toBe(false);
    f.next();
    f.until(f.walter);
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Shape-Shift`, choice: "wolf" }, quiet)).toThrow("cannot shape-shift until they are out of the beam");
    const before = f.lines().length;
    f.d20s(1);
    f.next();
    expect(f.lines().slice(before).filter((l) => l.dice.check?.kind === "save")).toHaveLength(1);
    expect(f.lines().slice(before).some((l) => l.text.includes("is shown in"))).toBe(false);
  });

  it("ends a Druid's Wild Shape, and they can have none again before they are out of it", async () => {
    const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 };
    await lit({ scores, character: { cls: "class:druid", level: 5, background: null, species: null, choices: { method: "own", scores, picks: { forms: ["creature:wolf", "creature:brown-bear", "creature:giant-badger", "creature:cat"] } } } });
    f.until(f.walter);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: "wild-shape", choice: "creature:wolf" }, quiet);
    expect(sheet(f.walter).attacks!.map((a) => a.name)).toEqual(["Bite"]);
    f.next();
    f.until(f.sarah);
    f.d20s(1);
    beam(f.walter);
    expect(sheet(f.walter).attacks!.map((a) => a.name)).toEqual(["Axe"]);
    f.next();
    f.until(f.walter);
    const wild = usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.id === "wild-shape")!;
    expect(wild.why).toBe("Walter Brask cannot shape-shift until they are out of the beam.");
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: "wild-shape", choice: "creature:wolf" }, quiet)).toThrow(wild.why);
  });

  it("does nothing to the shape of whoever makes the saving throw", async () => {
    await lit(worth("5"));
    f.cast("Polymorph", [f.walter], { choice: "Giant Crocodile" });
    f.until(f.sarah);
    f.d20s(20);
    beam(f.walter);
    expect(shape(f.walter)).toBe("Giant Crocodile");
  });
});

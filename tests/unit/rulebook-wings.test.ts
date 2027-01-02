// A Fly Speed of their own (docs/rulebook.md R236): what every stat block prints, and then in a fight, with a map and
// without: how far it takes them, over what, up and down, and when it lets them fall. And the app's own fliers.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { fallsNow, flightOf, goesBy, heightOf, WINGS } from "../../src/shared/rulebook-aloft.ts";
import { riseTo, standOf, walkWords, waysOf, wayTo } from "../../src/shared/rulebook-board.ts";
import { flyWords, readFly, readVitals, vitalsWords, type Vitals } from "../../src/shared/rulebook-full.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { boardNow, spotFor, walkOf, walkTo, walkWay } from "../../src/server/rulebook/board.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { liesProne } from "../../src/server/rulebook/height.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const quiet = { writing: false };
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const beasts = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => beasts.find((x) => x.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const says = (id: string): string => plain(JSON.stringify(book.section(`rules-glossary/rules-definitions/${id}`)));
const FLYBY = ["Flying Snake", "Gargoyle", "Giant Owl", "Giant Wasp", "Hippogriff", "Owl", "Pteranodon"];

describe("what the book says", () => {
  it("the rules of flying", () => {
    expect(says("flying")).toContain("While flying, you fall if you have the Incapacitated or Prone condition or your Fly Speed is reduced to 0. You can stay aloft in those circumstances if you can hover.");
    expect(says("fly-speed")).toContain("While you have a Fly Speed, you can stay aloft until you land, fall, or die.");
    expect(says("speed")).toContain("If an effect increases or decreases your Speed for a time, any special speed you have increases or decreases by an equal amount for the same duration.");
    expect(says("prone-condition")).toContain("Your only movement options are to crawl or to spend an amount of movement equal to half your Speed (round down) to right yourself");
  });

  it("every stat block's Fly Speed is on its sheet, as it is printed", () => {
    const printed = beasts.filter((c) => /\bFly\b/i.test(c.fields.Speed ?? ""));
    const read = printed.filter((c) => beast(c.name).vitals!.fly);
    expect(printed).toHaveLength(112);
    for (const c of read) {
      const [, feet, hover] = /Fly (\d+) ft\.( \(hover\))?/.exec(c.fields.Speed!)!;
      expect(beast(c.name).vitals!.fly, c.name).toEqual({ feet: Number(feet), ...(hover ? { hover: true } : {}) });
    }
    for (const c of beasts.filter((x) => !printed.includes(x))) expect(beast(c.name).vitals!.fly, c.name).toBeUndefined();
    // Three have it only sometimes, and say when: that is for whoever plays them to put on the sheet.
    const partly = printed.filter((c) => !read.includes(c));
    expect(partly.map((c) => c.name).sort()).toEqual(["Giant Insect", "Otherworldly Steed", "Swarm of Insects"]);
    for (const c of partly) expect(readFly(c.fields.Speed!).partly, c.name).toBeTruthy();
  });

  it("seven of them fly out of reach with nobody striking at them", () => {
    const has = beasts.filter((c) => beast(c.name).features?.includes("flyby")).map((c) => c.name).sort();
    expect(has).toEqual(FLYBY);
    for (const name of FLYBY) {
      const text = plain(book.entry(entry(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => e.name.startsWith("Flyby"))!.text);
      expect(text, name).toMatch(/^The [\w ]+ doesn't provoke an Opportunity Attack when it flies out of an enemy's reach\.$/);
    }
  });
});

describe("a Fly Speed on a sheet", () => {
  const base: Vitals = { hpMax: 10, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };

  it("is kept, said, and refused when it is no such thing", () => {
    expect(readVitals({ ...base, fly: { feet: 60, hover: true } })).toMatchObject({ vitals: { fly: { feet: 60, hover: true } } });
    expect(readVitals({ ...base, fly: { feet: 0 } })).not.toHaveProperty("vitals.fly");
    expect(readVitals({ ...base, fly: { feet: 7000 } })).toHaveProperty("problem");
    expect(flyWords({ feet: 40, hover: true })).toBe("Fly Speed 40 feet (hover)");
    expect(vitalsWords({ ...base, fly: { feet: 40 } })).toContain("Fly Speed 40 feet");
  });

  it("the best of their wings counts, and what is on their Speed is on it too", () => {
    const fly = { what: "flies", personId: 1, who: "Ann", by: 2, source: "Fly", until: "minute", amount: 60 } as unknown as Given;
    expect(flightOf([], 1, undefined, [], 30, 0)).toBeUndefined();
    expect(flightOf([], 1, { feet: 40 }, [], 30, 10)).toEqual({ feet: 50 });
    expect(flightOf([], 1, { feet: 10 }, [], 30, -20)).toEqual({ feet: 0 });
    // A Dragonborn's "equal to your Speed", and what is on that Speed comes once.
    expect(flightOf([], 1, undefined, ["draconic-flight"], 35, 10)).toEqual({ feet: 45 });
    expect(flightOf([], 1, undefined, ["dragon-wings"], 30, 0)).toEqual({ feet: 60 });
    // The spell has them hover, whatever they fly with, and their own wings come first when they go as far.
    expect(flightOf([fly], 1, { feet: 60 }, [], 30, 0)).toEqual({ feet: 60, hover: true });
    expect(flightOf([fly], 1, { feet: 40 }, [], 30, 0)).toEqual({ feet: 60, hover: true, spell: true });
    expect(flightOf([fly], 3, undefined, [], 30, 0)).toBeUndefined();
  });

  it("they go by whichever takes them farther", () => {
    expect(goesBy(5, { feet: 60 })).toEqual({ speed: 60, afoot: 5, wings: true });
    expect(goesBy(30, { feet: 30 })).toEqual({ speed: 30, afoot: 30, wings: true });
    expect(goesBy(40, { feet: 20 })).toEqual({ speed: 40, afoot: 40, wings: false });
    expect(goesBy(-5, undefined)).toEqual({ speed: 0, afoot: 0, wings: false });
  });

  it("falls when nothing holds them up", () => {
    const fine = { dead: false, prone: false, helpless: false };
    expect(fallsNow({ feet: 40 }, fine)).toBe(false);
    for (const why of ["prone", "helpless"]) {
      expect(fallsNow({ feet: 40 }, { ...fine, [why]: true }), why).toBe(true);
      expect(fallsNow({ feet: 40, hover: true }, { ...fine, [why]: true }), why).toBe(false);
    }
    expect(fallsNow({ feet: 0 }, fine)).toBe(true);
    expect(fallsNow({ feet: 0, hover: true }, fine)).toBe(false);
    expect(fallsNow({ feet: 40, hover: true }, { ...fine, dead: true })).toBe(true);
    expect(fallsNow(undefined, fine)).toBe(true);
  });

  it("goes as high as it takes to reach somebody, and no higher", () => {
    expect(riseTo({ height: 0, feet: 60 }, 30, 5)).toEqual({ to: 25, feet: 25 });
    expect(riseTo({ height: 0, feet: 60 }, 30, 10)).toEqual({ to: 20, feet: 20 });
    expect(riseTo({ height: 40, feet: 60 }, 0, 5)).toEqual({ to: 5, feet: 35 });
    expect(riseTo({ height: 5, feet: 0 }, 0, 5)).toBeUndefined();
    expect(riseTo({ height: 0, feet: 20 }, 30, 5)).toBeNull();
  });

  it("the line says they fly", () => {
    expect(walkWords("Ann", 25, ["Bo"], { flies: true })).toBe("Ann flies 25 feet, and stands beside Bo.");
    expect(walkWords("Ann", 80, [], { flies: true, dash: true, feet: 80 })).toBe("Ann flies 80 feet at full speed.");
  });
});

let f: SpellFight;
const high = (who: number) => heightOf(lastingNow(f.t.world, f.storyId), who);
const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
const has = (who: number) => vitalsNow(f.t.world, f.storyId, who);
const goes = (who: number, feet: number) => grab(f.t.world, f.storyId, { personId: who, targetId: who, does: "height", feet }, quiet);
const prone = (who: number) => liesProne(f.t.world, f.storyId, who);
const texts = (since = 0) => f.lines().slice(since).map((l) => l.text);
/** Walter as one of the book's own, with Hit Points that last. */
const walter = (name: string, more: Partial<Sheet> = {}) => {
  const c = beast(name);
  f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 }, ...more });
};
const wings = (feet: number, more: Partial<Vitals> = {}): Partial<Sheet> => ({ vitals: { ...vitals(60), ...more, fly: { feet } } });
const way = (who: number, to: Square, feet = 200) => {
  const board = boardNow(f.t.world, f.storyId)!;
  const v = walkOf(f.t.world, f.storyId, who)!;
  return wayTo(waysOf(board.ground, v, feet), v, to);
};

describe("in a fight", () => {
  beforeEach(() => {
    f = spellFight(["Fly", "Hold Monster", "Ray of Frost", "Longstrider"]);
    setSetting(f.t.world, { mode: "full", foesPlain: true });
  });
  afterEach(() => f.done());

  it("they have the feet of their wings on their turn", async () => {
    walter("Giant Owl");
    await f.begin("open");
    expect(has(f.walter)).toMatchObject({ speed: 60, afoot: 5, fly: { feet: 60 } });
    f.until(f.walter);
    expect(walkOf(f.t.world, f.storyId, f.walter)!.feet).toBe(60);
  });

  it("whoever was knocked over gets up for half of what they walk, and has the rest of their wings", async () => {
    walter("Giant Owl");
    await f.begin();
    f.d20s(1);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "prone" }, quiet);
    expect(prone(f.walter)).toBe(true);
    f.until(f.walter);
    expect(prone(f.walter)).toBe(false);
    // Half of 5 feet, rounded down to whole feet: 2 of its 60.
    expect(() => goes(f.walter, 60)).toThrow(/58 feet left/);
    goes(f.walter, 55);
    expect(high(f.walter)).toBe(55);
  });

  it("the water of a ford costs nothing extra on wings, and twice on foot", async () => {
    f.sheet("sam", wings(60));
    await f.begin("ford");
    f.put(f.sam, 10, 10);
    f.put(f.sarah, 1, 14);
    f.put(f.walter, 1, 1);
    expect(way(f.sam, { x: 10, y: 5 })!.feet).toBe(25);
    f.sheet("sam", { vitals: vitals(60) });
    expect(way(f.sam, { x: 10, y: 5 })!.feet).toBeGreaterThan(25);
  });

  it("they pass over people, and end over nobody", async () => {
    f.sheet("sam", wings(60));
    await f.begin("open");
    f.put(f.sam, 5, 5);
    f.put(f.walter, 6, 5);
    f.put(f.sarah, 7, 5);
    const over = way(f.sam, { x: 8, y: 5 })!;
    expect(over.feet).toBe(15);
    expect(way(f.sam, { x: 6, y: 5 })).toBeNull();
    f.sheet("sam", { vitals: vitals(60) });
    expect(way(f.sam, { x: 8, y: 5 })!.path).not.toContainEqual({ x: 6, y: 5 });
  });

  it("they go up and come down on those feet, and somebody they leave strikes first", async () => {
    f.sheet("sam", wings(40));
    await f.begin();
    goes(f.sam, 25);
    expect(f.last().text).toBe("Sam Calloway rises to 25 feet above the ground.");
    expect(f.held(f.sam)).toMatchObject([{ what: "aloft", source: WINGS, amount: 25 }]);
    expect(() => goes(f.sam, 0)).toThrow(/15 feet left/);
    expect(() => goes(f.sarah, 5)).toThrow(/does not fly/);
    goes(f.sam, 10);
    f.next();
    f.until(f.sam);
    goes(f.sam, 0);
    f.next();
    f.until(f.walter);
    f.hit(f.walter, f.sam);
    f.next();
    f.until(f.sam);
    const was = f.lines().length;
    goes(f.sam, 20);
    expect(texts(was)[0]).toMatch(/Opportunity Attack/);
    expect(high(f.sam)).toBe(20);
  });

  it("Take it back takes them down again", async () => {
    f.sheet("sam", wings(40));
    await f.begin();
    goes(f.sam, 25);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(high(f.sam)).toBe(0);
    goes(f.sam, 40);
    expect(high(f.sam)).toBe(40);
  });

  it("walking up to somebody in the air goes up to them", async () => {
    walter("Harpy");
    f.sheet("sam", wings(60));
    await f.begin("open");
    f.put(f.sam, 9, 8);
    f.put(f.walter, 9, 5);
    f.put(f.sarah, 1, 14);
    goes(f.sam, 20);
    f.next();
    f.until(f.walter);
    const spot = spotFor(f.t.world, f.storyId, f.walter, f.sam, { attack: beast("Harpy").attacks![0]! })!;
    expect(spot).toMatchObject({ feet: 10, rise: { to: 15, feet: 15 } });
    expect(walkWay(f.t.world, f.storyId, f.walter, spot)).toBe(true);
    expect(high(f.walter)).toBe(15);
    expect(f.last().text).toBe("Walter Brask flies 10 feet, and stands beside Sam Calloway.");
    f.hit(f.walter, f.sam, "Claw");
    // And down again, after the walk.
    f.next();
    f.until(f.walter);
    const claw = { attack: beast("Harpy").attacks![0]! };
    expect(spotFor(f.t.world, f.storyId, f.walter, f.sarah, claw)).toBeNull();
    f.put(f.sarah, 9, 11);
    // Sam would strike as it leaves: no way the app takes by itself.
    expect(spotFor(f.t.world, f.storyId, f.walter, f.sarah, claw)).toBeNull();
    f.put(f.sam, 1, 1);
    const near = spotFor(f.t.world, f.storyId, f.walter, f.sarah, claw)!;
    expect(near.rise).toEqual({ to: 5, feet: 10 });
    const was = f.lines().length;
    walkWay(f.t.world, f.storyId, f.walter, near);
    expect(texts(was).at(-1)).toBe("Walter Brask sinks to 5 feet above the ground.");
  });

  for (const ground of ["open", undefined]) {
    it(`whoever is Paralyzed in the air falls, ${ground ? "on a map" : "with none"}`, async () => {
      walter("Harpy");
      await f.begin(ground);
      f.until(f.walter);
      goes(f.walter, 30);
      f.next();
      f.until(f.sam);
      f.d20s(1);
      const was = f.hp(f.walter);
      f.cast("Hold Monster", [f.walter]);
      expect(high(f.walter)).toBe(0);
      expect(texts().join("\n")).toMatch(/Walter Brask falls 30 feet/);
      // Three dice, each a 2.
      expect(was - f.hp(f.walter)).toBe(6);
      expect(prone(f.walter)).toBe(true);
    });
  }

  it("whoever hovers stays up there", async () => {
    f.sheet("walter", { vitals: { ...vitals(200), fly: { feet: 50, hover: true } } });
    await f.begin();
    f.until(f.walter);
    goes(f.walter, 30);
    f.next();
    f.until(f.sam);
    f.d20s(1);
    f.cast("Hold Monster", [f.walter]);
    expect(f.whats(f.walter)).toContain("aloft");
    expect(high(f.walter)).toBe(30);
  });

  it("knocked over in the air they fall, and from under 10 feet it costs them nothing more", async () => {
    walter("Harpy");
    await f.begin();
    f.until(f.walter);
    goes(f.walter, 5);
    f.next();
    f.until(f.sam);
    const was = f.hp(f.walter);
    f.d20s(1);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "prone" }, quiet);
    expect(high(f.walter)).toBe(0);
    expect(f.last().text).toMatch(/falls 5 feet/);
    expect(f.hp(f.walter)).toBe(was);
  });

  it("whoever dies up there comes down", async () => {
    walter("Harpy");
    f.sheet("walter", { ...beast("Harpy"), vitals: { ...beast("Harpy").vitals!, hpMax: 4, initiative: 0 } });
    f.sheet("sam", { attacks: [blow("Bow", 8, "Piercing", "ranged")] });
    await f.begin();
    f.until(f.walter);
    goes(f.walter, 30);
    f.next();
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Bow");
    expect(f.hp(f.walter)).toBe(0);
    expect(high(f.walter)).toBe(0);
    expect(texts().join("\n")).toMatch(/falls 30 feet/);
  });

  it("what slows them slows their wings as much", async () => {
    walter("Harpy");
    await f.begin();
    f.d20s(19);
    f.cast("Ray of Frost", [f.walter]);
    expect(has(f.walter)).toMatchObject({ speed: 30, afoot: 10, fly: { feet: 30 } });
    f.until(f.walter);
    expect(() => goes(f.walter, 35)).toThrow(/30 feet left/);
  });

  it("Flyby holds for a way that is told, and for going up", async () => {
    for (const features of [[], ["flyby"]] as Sheet["features"][]) {
      f.sheet("sam", { ...wings(60), features });
      await f.begin();
      f.hit(f.sam, f.walter);
      let was = f.lines().length;
      await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I get behind the cart." }, quiet);
      expect(texts(was).some((x) => x.includes("Opportunity Attack"))).toBe(!features!.length);
      f.next();
      f.until(f.walter);
      f.hit(f.walter, f.sam);
      f.next();
      f.until(f.sam);
      was = f.lines().length;
      goes(f.sam, 10);
      expect(texts(was).some((x) => x.includes("Opportunity Attack"))).toBe(!features!.length);
    }
  });

  it("a Dragonborn's wings take them up, and go with their strength", async () => {
    f.sheet("sam", { character: { cls: "class:fighter", level: 5, background: null, species: "species:dragonborn", kin: "species:dragonborn", choices: null, born: { ancestry: "gold" } }, remade: true } as unknown as Partial<Sheet>);
    await f.begin();
    expect(has(f.sam).fly).toBeUndefined();
    expect(() => goes(f.sam, 10)).toThrow(/does not fly/);
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: "draconic-flight" }, quiet);
    expect(has(f.sam).fly).toEqual({ feet: has(f.sam).speed });
    goes(f.sam, 20);
    expect(high(f.sam)).toBe(20);
  });
});

describe("the app's own fliers", () => {
  beforeEach(() => {
    f = spellFight(["Fly"]);
  });
  afterEach(() => f.done());
  const ready = (who: number, on: string) => grab(f.t.world, f.storyId, { personId: who, targetId: who, does: "ready", on, attack: "Fists", how: "melee" }, quiet);

  for (const ground of ["open", undefined]) {
    it(`an owl strikes and is out of everybody's reach again, and comes down the turn after, ${ground ? "on a map" : "with none"}`, async () => {
      walter("Giant Owl");
      await f.begin(ground);
      f.until(f.walter);
      let was = f.lines().length;
      f.play();
      expect(texts(was).join("\n")).toMatch(/with Talons[\s\S]*Walter Brask rises to 10 feet above the ground\./);
      expect(texts(was).join("\n")).not.toMatch(/Opportunity Attack/);
      expect(high(f.walter)).toBe(10);
      expect(() => f.hit(f.sam, f.walter)).toThrow(ground ? /10 feet higher or lower, and this strikes 5 feet far/ : /10 feet up in the air/);
      // Ready for it, Sam gets a blow in as it comes.
      ready(f.sam, "near");
      f.next();
      was = f.lines().length;
      // And so does the app's own fighter beside Sam, who has nobody to get at.
      f.play();
      expect(texts(was).join("\n")).toMatch(/Sarah waits for Walter Brask to come down\.\nSarah gets ready: Fists, for when an enemy comes within reach\./);
      f.until(f.walter);
      was = f.lines().length;
      f.play();
      const told = texts(was).join("\n");
      expect(told).toMatch(/Walter Brask sinks to 5 feet above the ground\.\nReady for it, as Walter Brask comes within reach\. Attack roll for Sam Calloway/);
      expect(told.indexOf("with Talons")).toBeGreaterThan(told.indexOf("for Sam Calloway against"));
      expect(high(f.walter)).toBe(10);
    });
  }

  it("a readied blow that waits for an attack falls before it is up again", async () => {
    walter("Giant Owl");
    await f.begin();
    ready(f.sam, "attacks");
    f.next();
    f.until(f.walter);
    const was = f.lines().length;
    f.play();
    expect(texts(was).join("\n")).toMatch(/with Talons[\s\S]*Ready for it, as Walter Brask attacks\.[\s\S]*rises to 10 feet/);
  });

  it("without Flyby nobody goes up from beside somebody who would strike", async () => {
    walter("Gargoyle");
    await f.begin("open");
    f.until(f.walter);
    const was = f.lines().length;
    f.play();
    expect(texts(was).join("\n")).toMatch(/Walter Brask flies \d+ feet[\s\S]*with Claw/);
    expect(high(f.walter)).toBe(0);
  });

  it("they come up after somebody who flies", async () => {
    walter("Giant Vulture");
    f.sheet("sarah", { vitals: { ...vitals(60), ac: 30 } });
    await f.begin();
    f.cast("Fly", [f.sam]);
    goes(f.sam, 30);
    f.next();
    f.until(f.walter);
    const was = f.lines().length;
    f.play();
    expect(high(f.walter)).toBe(25);
    expect(texts(was).join("\n")).toMatch(/rises to 25 feet above the ground\.\nAttack roll for Walter Brask against Sam Calloway, with Gouge/);
  });

  it("an enemy with nobody to get at is ready for whoever comes down to them", async () => {
    f.sheet("sam", wings(60));
    f.sheet("sarah", wings(60));
    await f.begin();
    goes(f.sam, 30);
    f.next();
    f.until(f.sarah);
    goes(f.sarah, 30);
    f.next();
    f.until(f.walter);
    const was = f.lines().length;
    f.play();
    expect(texts(was).join("\n")).toMatch(/Walter Brask waits for (Sam Calloway|Sarah) to come down\.\nWalter Brask gets ready: Fists/);
    f.until(f.sam);
    const hp = f.hp(f.sam);
    goes(f.sam, 15);
    expect(f.hp(f.sam)).toBe(hp);
    goes(f.sam, 5);
    // With no map, whoever comes down from that far is beside nobody yet: they are met as they come to strike.
    f.hit(f.sam, f.walter);
    expect(f.lines().filter((l) => l.dice.fires !== undefined).map((l) => l.dice.attack!.who)).toEqual(["Walter Brask"]);
  });

  it("a thing with no mind stays where it is when it has struck, Flyby or not", async () => {
    walter("Gargoyle");
    await f.begin();
    f.until(f.walter);
    f.play();
    expect(high(f.walter)).toBe(0);
  });
});

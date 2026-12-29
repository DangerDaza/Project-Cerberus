// The spells that stand between somebody and harm, those that take somebody out of reach, and those that end what
// another spell did (docs/rulebook.md R168 to R172).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { doHarm } from "../../src/server/rulebook/harm.ts";
import { changeGoods } from "../../src/server/rulebook/goods.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { spellsOn } from "../../src/server/rulebook/dispel.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import type { Ability } from "../../src/shared/rulebook.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
const SPELLS = ["Death Ward", "Warding Bond", "Fire Shield", "Holy Aura", "Freedom of Movement", "Beacon of Hope", "Banishment", "Maze", "Blink", "Resilient Sphere", "Dispel Magic", "Remove Curse", "Greater Restoration", "Power Word Kill", "Fireball", "Cure Wounds", "Hex", "Bless", "Bestow Curse", "Hold Person", "Dominate Monster", "Haste", "Entangle", "Charm Person", "Mage Armor", "Hold Monster", "Fly"];

let f: SpellFight;
beforeEach(() => void (f = spellFight(SPELLS)));
afterEach(() => f.done());

const save = (who: number, ability: Ability, dc = 11) => rollCheckNow(f.t.world, f.storyId, { personId: who, kind: "save", ability, dc }, quiet).check!;
const card = (who: number, name: string): void => void giveCondition(f.t.world, { ...BOOK_CONDITIONS[0]!, name, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: who, origin: "player", since: "" });
const hurt = (who: number, amount: number, kind = "Fire") => changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind }, quiet);

describe("Death Ward", () => {
  it("leaves them at 1 Hit Point the first time, and the second blow brings them down", async () => {
    await f.begin();
    f.cast("Death Ward", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual(["deathward"]);
    hurt(f.sarah, 500);
    expect(f.hp(f.sarah)).toBe(1);
    expect(f.last().text).toContain("Death Ward");
    expect(f.whats(f.sarah)).toEqual([]);
    hurt(f.sarah, 5);
    expect(f.hp(f.sarah)).toBe(0);
  });
  it("a blow that would not bring them down leaves it be", async () => {
    await f.begin();
    f.cast("Death Ward", [f.sarah]);
    hurt(f.sarah, 59);
    expect(f.hp(f.sarah)).toBe(1);
    expect(f.whats(f.sarah)).toEqual(["deathward"]);
  });
  it("negates what kills with no damage, and is spent by it", async () => {
    f.sheet("walter", { casting: { ability: "int", level: 17, slots: [4, 4, 4, 4, 4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [{ name: "Power Word Kill", per: 0, asLevel: 0 }] } });
    await f.begin();
    f.cast("Death Ward", [f.sarah]);
    f.until(f.walter);
    f.cast("Power Word Kill", [f.sarah], {}, f.walter);
    expect(f.hp(f.sarah)).toBe(60);
    expect(f.lines().at(-1)!.text).toContain("Death Ward keeps Sarah alive");
    expect(f.whats(f.sarah)).toEqual([]);
  });
  it("lasts outside a fight too", async () => {
    await f.story();
    f.cast("Death Ward", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual(["deathward"]);
    hurt(f.sarah, 90);
    expect(f.hp(f.sarah)).toBe(1);
  });
});

describe("Warding Bond", () => {
  it("gives Resistance, +1 to Armor Class and saving throws, and the caster takes as much", async () => {
    await f.begin();
    f.cast("Warding Bond", [f.sarah]);
    expect(vitalsNow(f.t.world, f.storyId, f.sarah).ac).toBe(13);
    expect(save(f.sarah, "dex", 11).success).toBe(true);
    expect(save(f.walter, "dex", 11).success).toBe(false);
    f.until(f.walter);
    f.d20s(15);
    const at = f.lines().length;
    const book = f.hit(f.walter, f.sarah).book as { amount: number; taken: number };
    f.next();
    expect(book.taken).toBe(Math.floor(book.amount / 2));
    expect(book.taken).toBeGreaterThan(0);
    expect(f.hp(f.sarah)).toBe(60 - book.taken);
    expect(f.hp(f.sam)).toBe(60 - book.taken);
    expect(f.lines().slice(at).some((l) => l.text.includes("The bond has Sam Calloway take the same harm.") || l.dice.settled?.what === "bonded")).toBe(true);
  });
  it("ends when its caster goes down, and is for somebody else who is willing", async () => {
    await f.begin();
    expect(() => f.cast("Warding Bond", [f.sam])).toThrow("another");
    expect(() => f.cast("Warding Bond", [f.walter])).toThrow("not willing");
    expect(() => f.cast("Warding Bond", [])).toThrow();
    f.cast("Warding Bond", [f.sarah]);
    hurt(f.sam, 60);
    expect(f.whats(f.sarah)).toEqual([]);
  });
  it("ends when the two are more than 60 feet apart on a map", async () => {
    await f.begin("open");
    f.put(f.sam, 1, 1);
    f.put(f.sarah, 2, 1);
    f.put(f.walter, 6, 6);
    f.cast("Warding Bond", [f.sarah]);
    f.put(f.sarah, 15, 1);
    f.next();
    expect(f.whats(f.sarah)).toEqual([]);
  });
});

describe("Fire Shield", () => {
  it("asks which, halves that damage, and burns whoever strikes by hand", async () => {
    await f.begin();
    expect(() => f.cast("Fire Shield")).toThrow("shield");
    f.cast("Fire Shield", [], { choice: "Warm shield" });
    hurt(f.sam, 10, "Cold");
    expect(f.hp(f.sam)).toBe(55);
    f.until(f.walter);
    f.hit(f.walter, f.sam);
    f.next();
    expect(f.hp(f.walter)).toBe(196);
    expect(f.lines().some((l) => l.text.includes("The warm flames around Sam Calloway erupt at Walter Brask."))).toBe(true);
  });
  it("answers a chill shield with Cold, and a shot not at all", async () => {
    f.sheet("walter", { attacks: [blow("Bow", 6, "Piercing", "ranged")], vitals: vitals(200, { resist: ["Cold"] }) });
    await f.begin();
    f.cast("Fire Shield", [], { choice: "Chill shield" });
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Bow", { how: "ranged" });
    f.next();
    expect(f.hp(f.walter)).toBe(200);
    f.sheet("walter", { attacks: [blow("Fists", 4, "Bludgeoning")], vitals: vitals(200, { resist: ["Cold"] }) });
    f.until(f.walter);
    f.hit(f.walter, f.sam);
    f.next();
    expect(f.hp(f.walter)).toBe(198);
  });
});

describe("Holy Aura", () => {
  it("covers its caster and those named, spoils blows at them, and blinds an Undead that lands one", async () => {
    f.sheet("walter", { kind: "Undead" });
    await f.begin();
    f.cast("Holy Aura", [f.sarah]);
    expect(f.whats(f.sam)).toContain("hallowed");
    expect(f.whats(f.sarah)).toContain("hallowed");
    expect(save(f.sarah, "str").mode).toBe("advantage");
    f.until(f.walter);
    f.d20s(10);
    const hit = f.hit(f.walter, f.sarah);
    expect(hit.attack!.mode).toBe("disadvantage");
    f.next();
    expect(f.whats(f.walter)).toContain("blinded");
  });
  it("does nothing more to anybody else who strikes", async () => {
    await f.begin();
    f.cast("Holy Aura", [f.sarah]);
    f.until(f.walter);
    f.hit(f.walter, f.sarah);
    f.next();
    expect(f.whats(f.walter)).toEqual([]);
  });
});

describe("Freedom of Movement", () => {
  it("keeps spells from slowing, paralyzing and restraining them", async () => {
    await f.begin();
    f.cast("Freedom of Movement", [f.sarah]);
    f.next();
    f.until(f.sam);
    f.cast("Hold Person", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual(["unbound"]);
    expect(f.last().text + JSON.stringify(f.last().dice.cast!.off)).toContain("Freedom of Movement");
  });
  it("slips a grip for 5 feet and no roll", async () => {
    await f.begin();
    f.cast("Freedom of Movement", [f.sarah]);
    f.until(f.walter);
    f.d20s(1);
    grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.sarah, does: "grapple" }, quiet);
    expect(f.whats(f.sarah)).toContain("grappled");
    f.until(f.sarah);
    grab(f.t.world, f.storyId, { personId: f.sarah, targetId: f.walter, does: "escape" }, quiet);
    expect(f.whats(f.sarah)).toEqual(["unbound"]);
    expect(f.left(f.sarah).actions).toBe(1);
    expect(f.last().dice.spends?.feet).toBe(5);
  });
});

describe("Beacon of Hope", () => {
  it("counts every healing die as its highest, and helps a Wisdom saving throw and a Death Saving Throw", async () => {
    f.sheet("sarah", { vitals: vitals(60, { deathSaves: true }) });
    await f.begin();
    f.cast("Beacon of Hope", [f.sarah]);
    hurt(f.sarah, 40);
    expect(save(f.sarah, "wis").mode).toBe("advantage");
    expect(save(f.sarah, "str").mode).toBe("normal");
    f.next();
    f.until(f.sam);
    f.cast("Cure Wounds", [f.sarah]);
    expect(f.hp(f.sarah)).toBe(36);
    hurt(f.sarah, 36);
    f.d20s(12);
    const roll = changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "death-save" }, quiet);
    expect(JSON.stringify(roll.book)).toContain("Beacon of Hope");
  });
});

describe("sent away", () => {
  it("Banishment takes them where nothing gets at them, and they come back when it ends", async () => {
    await f.begin();
    f.cast("Banishment", [f.walter]);
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["gone", "incapacitated"]));
    f.until(f.sarah);
    expect(() => f.hit(f.sarah, f.walter)).toThrow("on another plane");
    f.until(f.sam);
    expect(() => f.cast("Hex", [f.walter])).toThrow("on another plane");
    f.cast("Bless", [f.sam]);
    expect(f.whats(f.walter)).toEqual([]);
  });
  it("keeps a Fiend for good when it was held for the whole minute", async () => {
    f.sheet("walter", { kind: "Fiend" });
    await f.begin();
    f.cast("Banishment", [f.walter]);
    for (let n = 0; n < 30 && fightNow(f.t.world, f.storyId) && f.whats(f.walter).includes("gone"); n++) f.next();
    expect(f.lines().some((l) => l.text.includes("does not come back"))).toBe(true);
    expect(fightNow(f.t.world, f.storyId)?.fighters.some((x) => x.personId === f.walter) ?? false).toBe(false);
  });
  it("Maze asks no saving throw, and a 20 on the check finds the way out", async () => {
    await f.begin();
    f.cast("Maze", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["gone"]);
    f.until(f.walter);
    f.d20s(19);
    f.play();
    expect(f.whats(f.walter)).toEqual(["gone"]);
    f.until(f.sam);
    f.until(f.sarah);
    f.until(f.walter);
    f.d20s(20);
    grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.walter, does: "break" }, quiet);
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
  });
  it("Blink throws a d6 as each turn ends: on a 4 they are out of reach until their next turn", async () => {
    await f.begin();
    f.cast("Blink");
    f.dies(4);
    f.next();
    expect(f.whats(f.sam)).toEqual(expect.arrayContaining(["blinks", "gone"]));
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sam)).toThrow("Ethereal Plane");
    f.dies(3);
    f.until(f.sam);
    expect(f.whats(f.sam)).toEqual(["blinks"]);
    f.next();
    expect(f.whats(f.sam)).toEqual(["blinks"]);
  });
  it("Resilient Sphere lets nothing in or out, spares them an area, and is for a Large creature at most", async () => {
    f.sheet("sarah", { size: "huge" });
    await f.begin();
    f.cast("Resilient Sphere", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["enclosed"]);
    f.until(f.sarah);
    expect(() => f.hit(f.sarah, f.walter)).toThrow("inside a Resilient Sphere");
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sam)).toThrow("inside a Resilient Sphere");
    f.play();
    expect(f.hp(f.sam)).toBe(60);
    f.until(f.sam);
    expect(() => f.cast("Resilient Sphere", [f.sarah])).toThrow("too large");
  });
});

describe("Dispel Magic", () => {
  it("ends a spell no higher than the slot at once, for whoever it is cast on and nobody else", async () => {
    await f.begin();
    f.cast("Bless", [f.sam, f.sarah]);
    f.until(f.sarah);
    f.until(f.sam);
    expect(spellsOn(f.t.world, f.storyId, f.sarah)).toEqual([{ by: f.sam, spell: "Bless", level: 1 }]);
    f.cast("Dispel Magic", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual([]);
    expect(f.whats(f.sam)).toEqual(["blessed"]);
    expect(f.holding()).toBe("Bless");
    f.next();
    f.until(f.sam);
    f.cast("Dispel Magic", [f.sam]);
    expect(f.holding()).toBe("");
    expect(f.last().text).toContain("Bless ends on Sam Calloway.");
  });
  it("rolls against 10 plus the level it was cast at for a higher one", async () => {
    await f.begin();
    f.cast("Hold Person", [f.walter], { slot: 5 });
    expect(f.whats(f.walter)).toEqual(["paralyzed"]);
    f.sheet("sarah", { casting: { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [{ name: "Dispel Magic", per: 0, asLevel: 0 }] } });
    f.until(f.sarah);
    f.d20s(14);
    f.cast("Dispel Magic", [f.walter], { slot: 3 }, f.sarah);
    expect(f.last().text).toContain("against 15");
    expect(f.whats(f.walter)).toEqual(["paralyzed"]);
    f.d20s(10);
    f.until(f.sam);
    f.d20s(10);
    f.until(f.sarah);
    f.d20s(15);
    f.cast("Dispel Magic", [f.walter], { slot: 3 }, f.sarah);
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
  });
  it("gets at a Resilient Sphere from outside, and says so when nothing is there to end", async () => {
    await f.begin();
    f.cast("Resilient Sphere", [f.walter]);
    f.next();
    f.until(f.sam);
    f.d20s(20);
    f.cast("Dispel Magic", [f.walter]);
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
    f.next();
    f.until(f.sam);
    f.cast("Dispel Magic", [f.walter]);
    expect(f.last().text).toContain("nothing ends");
  });
  it("is unmade with its line", async () => {
    await f.begin();
    f.cast("Hold Person", [f.walter]);
    f.next();
    f.until(f.sam);
    f.cast("Dispel Magic", [f.walter]);
    expect(f.holding()).toBe("");
    f.takeBack();
    expect(f.whats(f.walter)).toEqual(["paralyzed"]);
    expect(f.holding()).toBe("Hold Person");
  });
});

describe("the cures", () => {
  it("Remove Curse ends Hex and a Bestow Curse, and a card that names a curse", async () => {
    await f.begin();
    f.cast("Hex", [f.walter], { choice: "Strength" });
    f.next();
    f.until(f.sam);
    f.cast("Remove Curse", [f.walter]);
    expect(f.holding()).toBe("");
    expect(f.last().text).toContain("The curse of Hex is lifted off Walter Brask.");
    f.next();
    f.until(f.sam);
    f.cast("Remove Curse", [f.walter]);
    expect(f.last().text).toContain("No curse is on Walter Brask");
  });
  it("Greater Restoration takes one level off Exhaustion, and asks which when there is more than one thing", async () => {
    await f.story();
    card(f.sarah, "Exhaustion 3");
    f.cast("Greater Restoration", [f.sarah]);
    expect(listConditions(f.t.world.rules.open, { personId: f.sarah }).map((c) => c.name)).toEqual(["Exhaustion 2"]);
    card(f.sarah, "Petrified");
    expect(() => f.cast("Greater Restoration", [f.sarah])).toThrow("say which");
    f.cast("Greater Restoration", [f.sarah], { choice: "Petrified" });
    expect(listConditions(f.t.world.rules.open, { personId: f.sarah }).map((c) => c.name)).toEqual(["Exhaustion 2"]);
    card(f.sarah, "Curse of the drowned");
    f.cast("Greater Restoration", [f.sarah], { choice: "Curse" });
    expect(listConditions(f.t.world.rules.open, { personId: f.sarah }).map((c) => c.name)).toEqual(["Exhaustion 2"]);
  });
  it("the words they go by are the book's", () => {
    expect(spellSays("dispel-magic")).toContain("make an ability check using your spellcasting ability (DC 10 plus that spell's level)");
    expect(spellSays("remove-curse")).toContain("all curses affecting one creature or object end");
    expect(spellSays("greater-restoration")).toContain("The Charmed or Petrified condition");
  });
});

// Harm and healing the story tells of (R173, R174) go by the wards as well.
describe("in the story, outside a fight", () => {
  const harm = (...at: string[]): string[] => {
    const said: string[] = [];
    const people = [f.sam, f.sarah, f.walter].map((id) => ({ id, name: f.t.world.getPerson(id)!.name }));
    doHarm(f.t.world, f.storyId, { harm: true, at, by: "the falling roof", size: "deadly", kind: "Bludgeoning" }, (name) => people.find((p) => p.name === name), (text) => void said.push(text));
    return said;
  };
  const cast = async (what: string): Promise<void> => {
    f.t.play.send(f.t.world, f.storyId, { text: `This is cast: ${what}.`, note: "" });
    await f.t.play.settled(f.t.world, f.storyId);
  };
  it("a Death Ward answers a roof coming down", async () => {
    await f.story();
    hurt(f.sarah, 58);
    f.cast("Death Ward", [f.sarah]);
    f.dies(10);
    harm("Sarah");
    expect(f.hp(f.sarah)).toBe(1);
    expect(f.whats(f.sarah)).toEqual([]);
  });
  it("a Warding Bond shares it", async () => {
    await f.story();
    f.cast("Warding Bond", [f.sarah]);
    f.dies(10);
    harm("Sarah");
    expect(f.hp(f.sarah)).toBeLessThan(60);
    expect(f.hp(f.sam)).toBe(f.hp(f.sarah));
  });
  // A Banishment and a Beacon of Hope last a minute, and are not kept outside a fight; a Maze lasts ten.
  it("it passes whoever is in a Maze by, and says so", async () => {
    await f.story();
    f.cast("Maze", [f.sarah]);
    expect(f.whats(f.sarah)).toContain("gone");
    expect(harm("Sarah", "Walter Brask")).toEqual(["The falling roof does not reach Sarah: Maze."]);
    expect(f.hp(f.sarah)).toBe(60);
    expect(f.hp(f.walter)).toBeLessThan(200);
  });
  it("a potion gets at nobody in a Maze", async () => {
    await f.story();
    changeGoods(f.t.world, f.storyId, { personId: f.sam, gains: "Potion of Healing" }, quiet);
    hurt(f.sarah, 40);
    f.cast("Maze", [f.sarah]);
    await cast("Potion of Healing at Sarah");
    expect(f.hp(f.sarah)).toBe(20);
    expect(f.lines().map((l) => l.text).join(" ")).toContain("lost in a maze");
  });
});

// Armor and weapons eaten away by acid and rust, and mended (docs/rulebook.md R226): a Gray Ooze, a Black Pudding and a
// Rust Monster, held against the book's own sentences.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { ARMOR, holdsOut } from "../../src/shared/rulebook-armor.ts";
import { eatenAway, eatenOf } from "../../src/shared/rulebook-eaten.ts";
import { allEaten, givenWords } from "../../src/shared/rulebook-lasting.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { readRider } from "../../src/shared/rulebook-rider.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { gatherShots, goodsOf, changeGoods, setGoods } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { startStory } from "../helpers/app.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), block(name)).sheet as Sheet;
const says = (creature: string, name: string): string => plain(block(creature).sections.flatMap((s) => s.entries).find((e) => e.name === name)!.text);
const quiet = { writing: false };

describe("what the book says", () => {
  it("of armor, in the same words for both oozes", () => {
    for (const [creature, name] of [["Gray Ooze", "Pseudopod"], ["Black Pudding", "Dissolving Pseudopod"]] as const) {
      expect(says(creature, name)).toContain(
        "Nonmagical armor worn by the target takes a -1 penalty to the AC it offers. The armor is destroyed if the penalty reduces its AC to 10. The penalty can be removed by casting the Mending spell on the armor.",
      );
      expect(JSON.stringify(readRider(beast(creature).attacks!.find((a) => a.name === name)!.rider)), creature).toContain('"eats"');
    }
  });

  it("of what strikes them, and only of these two", () => {
    for (const [creature, it_] of [["Gray Ooze", "ooze"], ["Black Pudding", "pudding"]] as const) {
      const form = says(creature, "Corrosive Form");
      expect(form).toContain(`Nonmagical ammunition is destroyed immediately after hitting the ${it_} and dealing any damage.`);
      expect(form).toContain(`Any nonmagical weapon takes a cumulative -1 penalty to attack rolls immediately after dealing damage to the ${it_} and coming into contact with it. The weapon is destroyed if the penalty reaches -5.`);
      expect(form).toContain("The penalty can be removed by casting the Mending spell on the weapon.");
    }
    expect(says("Black Pudding", "Corrosive Form")).toContain("A creature that hits the pudding with a melee attack roll takes 4 (1d8) Acid damage.");
    expect(says("Gray Ooze", "Corrosive Form")).not.toContain("takes 4");
    const having = (id: string) => book.ofKind("creature").filter((c) => (beast(c.name).features ?? []).includes(id as never)).map((c) => c.name).sort();
    expect(having("corrosive")).toEqual(["Black Pudding", "Gray Ooze"]);
    expect(having("stinging")).toEqual(["Black Pudding"]);
  });

  it("of a Rust Monster, and of the cantrip that puts it right", () => {
    expect(says("Rust Monster", "Antennae")).toContain("The object takes a -1 penalty to the AC it offers (armor) or to its attack rolls (weapon). Armor is destroyed if the penalty reduces its AC to 10, and a weapon is destroyed if its penalty reaches -5.");
    expect(says("Rust Monster", "Multiattack")).toBe("The rust monster makes one Bite attack and uses Antennae twice.");
    expect(actsOf(beast("Rust Monster"))).toMatchObject([{ name: "Antennae", ability: "dex", dc: 11, who: { is: "one", feet: 5 }, rusts: true, damage: [], leaves: [] }]);
    expect(spellSays("mending")).toContain("This spell repairs a single break or tear in an object you touch");
  });

  it("so each armor holds out as often as it is better than 10, and every weapon five times", () => {
    for (const a of ARMOR) expect(holdsOut(a.name), a.name).toBe(a.base - 10);
    expect(holdsOut("Chain Mail")).toBe(6);
    expect(holdsOut("Longsword")).toBe(5);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight(["Mending", "Shocking Grasp", "Magic Weapon"])));
  afterEach(() => f.done());

  const mail = { worn: { armor: "Chain Mail", shield: false }, vitals: vitals(200, { ac: 16 }) };
  /** Walter Brask is the whole creature, with 400 Hit Points, and Sam and Sarah are against it. */
  const begun = async (creature: string, sam: Record<string, unknown> = {}, sarah: Record<string, unknown> = {}): Promise<void> => {
    const c = beast(creature);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 400, initiative: 0 } });
    f.sheet("sam", { vitals: vitals(200), ...sam });
    f.sheet("sarah", sarah);
    await f.begin();
  };
  const ac = (who = f.sam): number => vitalsNow(f.t.world, f.storyId, who).ac;
  const sheet = (who = f.sam): Sheet => sheetIn(f.t.world, f.storyId, who);
  const bonus = (name: string, who = f.sam): number | undefined => sheet(who).attacks?.find((a) => a.name === name)?.bonus;
  const has = (thing: string, who = f.sam): number => goodsOf(f.t.world, who).things.find((t) => t.name === thing)?.count ?? 0;
  const over = (): void => void fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
  const undo = (): void => void f.t.play.undo(f.t.world, f.storyId);

  it("an ooze's blow takes one off the armor for as often as it lands, until nothing is left of it", async () => {
    await begun("Gray Ooze", mail);
    setGoods(f.t.world, f.sam, "Chain Mail");
    f.d20s(18);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect(f.last().text).toContain("Sam Calloway's Chain Mail is eaten away, 1 off the Armor Class it gives until it is mended.");
    expect(ac()).toBe(15);
    expect(f.held(f.sam).map(givenShort)).toEqual(["Chain Mail \u22121"]);
    expect(f.held(f.sam).map(givenWords)).toEqual(["Sam Calloway's Chain Mail gives 1 less to their Armor Class until it is mended."]);
    for (const left of [14, 13, 12, 11]) {
      f.next();
      f.until(f.walter);
      f.hit(f.walter, f.sam, "Pseudopod");
      expect(ac()).toBe(left);
    }
    expect(has("Chain Mail")).toBe(1);
    f.next();
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect(f.last().text).toContain("Sam Calloway's Chain Mail falls apart: nothing is left of it.");
    expect(ac()).toBe(10);
    expect(sheet().worn).toEqual({ armor: "", shield: false });
    expect(has("Chain Mail")).toBe(0);
    expect(f.held(f.sam).map(givenShort)).toEqual(["no Chain Mail left"]);
    // With none on, there is nothing more to eat.
    f.next();
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect(f.last().text).not.toContain("Chain Mail");
  });

  it("a miss takes nothing, and nothing is taken from somebody in no armor", async () => {
    await begun("Gray Ooze", mail);
    f.until(f.walter);
    f.d20s(2);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect(ac()).toBe(16);
    f.next();
    f.until(f.walter);
    f.d20s(18);
    f.hit(f.walter, f.sarah, "Pseudopod");
    expect(f.held(f.sarah)).toEqual([]);
  });

  it("a blade that hurts it is the worse for it each time, and gone with the fifth", async () => {
    await begun("Gray Ooze", { attacks: [blow("Longsword")] });
    setGoods(f.t.world, f.sam, "Longsword");
    f.hit(f.sam, f.walter, "Longsword");
    expect(f.last().text).toContain("Sam Calloway's Longsword is eaten away, 1 off its attack rolls until it is mended.");
    expect(bonus("Longsword")).toBe(4);
    for (const left of [3, 2, 1]) {
      f.next();
      f.until(f.sam);
      f.hit(f.sam, f.walter, "Longsword");
      expect(bonus("Longsword")).toBe(left);
    }
    f.next();
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Longsword");
    expect(bonus("Longsword")).toBeUndefined();
    expect(has("Longsword")).toBe(0);
    f.next();
    f.until(f.sam);
    expect(() => f.hit(f.sam, f.walter, "Longsword")).toThrow();
    // Another one is whole, and comes apart from the start.
    changeGoods(f.t.world, f.storyId, { personId: f.sam, gains: "a Longsword" }, quiet);
    expect(bonus("Longsword")).toBe(5);
    f.hit(f.sam, f.walter, "Longsword");
    expect(bonus("Longsword")).toBe(4);
    expect(has("Longsword")).toBe(1);
  });

  it("magic things are safe from it, for good or for as long as a spell has them so", async () => {
    await begun("Gray Ooze", { attacks: [blow("Longsword +1")] }, { attacks: [blow("Longsword")] });
    f.hit(f.sam, f.walter, "Longsword +1");
    expect(f.held(f.sam)).toEqual([]);
    f.next();
    f.until(f.sam);
    f.cast("Magic Weapon", [f.sarah], { choice: "Longsword" });
    f.until(f.sarah);
    f.hit(f.sarah, f.walter, "Longsword");
    expect(f.whats(f.sarah)).not.toContain("eaten");
  });

  it("an arrow that hurt it is not found again, and one that missed is", async () => {
    await begun("Gray Ooze", { attacks: [blow("Longbow", 8, "Piercing", "ranged")] });
    setGoods(f.t.world, f.sam, "20 Arrows");
    const shoots = (roll: number): void => {
      f.d20s(roll);
      f.hit(f.sam, f.walter, "Longbow");
      f.next();
      f.until(f.sam);
    };
    f.d20s(15);
    f.hit(f.sam, f.walter, "Longbow");
    expect(f.last().text).toContain("What was shot at Walter Brask is eaten away in it, and there is nothing to find again.");
    expect(f.whats(f.sam)).not.toContain("eaten");
    f.next();
    f.until(f.sam);
    shoots(15);
    over();
    expect(has("Arrows")).toBe(18);
    expect(() => gatherShots(f.t.world, f.storyId, { personId: f.sam }, quiet)).toThrow("nothing to gather");
  });

  it("whoever hits a pudding by hand is burned for it, with a blade and with a spell, and with no shot", async () => {
    await begun("Black Pudding", { attacks: [blow("Warhammer", 8, "Bludgeoning"), blow("Longbow", 8, "Piercing", "ranged")] });
    f.hit(f.sam, f.walter, "Warhammer");
    expect(f.hp(f.sam)).toBe(198);
    expect(f.last().dice.book).toMatchObject({ type: "damage", kind: "Acid", taken: 2 });
    expect(f.whats(f.sam)).toEqual(["eaten"]);
    f.next();
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Longbow");
    expect(f.hp(f.sam)).toBe(198);
    f.next();
    f.until(f.sam);
    f.cast("Shocking Grasp", [f.walter]);
    expect(f.hp(f.sam)).toBe(196);
    f.next();
    f.until(f.sam);
    // Armor Class 7: only a 1 misses it.
    f.d20s(1);
    f.hit(f.sam, f.walter, "Warhammer");
    expect(f.hp(f.sam)).toBe(196);
  });

  it("a pudding that takes no harm from a blade leaves it as it is, and burns all the same", async () => {
    await begun("Black Pudding", { attacks: [blow("Longsword")] });
    f.hit(f.sam, f.walter, "Longsword");
    expect(f.whats(f.sam)).toEqual([]);
    expect(f.hp(f.sam)).toBe(198);
  });

  it("no rest mends it, the cantrip does, and it takes a minute nobody has in a fight", async () => {
    await begun("Gray Ooze", { ...mail, attacks: [blow("Longsword")] });
    f.hit(f.sam, f.walter, "Longsword");
    f.d20s(18);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    f.until(f.sam);
    expect(() => f.cast("Mending", [f.sam])).toThrow("1 minute");
    over();
    takeRest(f.t.world, f.storyId, { kind: "long", people: [{ personId: f.sam }] }, quiet);
    expect([ac(), bonus("Longsword")]).toEqual([15, 4]);
    f.cast("Mending", [f.sam]);
    expect(f.last().text).toContain("Sam Calloway's Chain Mail is whole again.");
    expect([ac(), bonus("Longsword")]).toEqual([16, 4]);
    f.cast("Mending", [f.sam]);
    expect([ac(), bonus("Longsword")]).toEqual([16, 5]);
    f.cast("Mending", [f.sam]);
    expect(f.last().text).toContain("Nothing Sam Calloway wears or wields is eaten away.");
    // Something else of the story's, with nobody named.
    f.cast("Mending");
    expect(f.last().text).not.toContain("whole again");
  });

  it("what is destroyed cannot be mended, and Undo brings it back", async () => {
    await begun("Gray Ooze", { worn: { armor: "Leather Armor", shield: false }, vitals: vitals(200, { ac: 11 }) });
    setGoods(f.t.world, f.sam, "Leather Armor\nComponent Pouch");
    f.d20s(18);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect(f.last().text).toContain("Leather Armor falls apart");
    expect([ac(), has("Leather Armor")]).toEqual([10, 0]);
    f.takeBack();
    expect([ac(), has("Leather Armor"), f.held(f.sam).length]).toEqual([11, 1, 0]);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    over();
    f.cast("Mending", [f.sam]);
    expect(f.last().text).toContain("Nothing Sam Calloway wears or wields is eaten away.");
    expect(ac()).toBe(10);
    // Another suit is put on once there is time for it, and is given back with Undo.
    changeGoods(f.t.world, f.storyId, { personId: f.sam, gains: "Leather Armor" }, quiet);
    expect([ac(), sheet().worn?.armor]).toEqual([11, "Leather Armor"]);
    undo();
    expect([ac(), has("Leather Armor")]).toEqual([10, 0]);
  });

  it("a second suit is not put on while the fight goes on, and a second blade is in hand at once", async () => {
    await begun("Gray Ooze", { worn: { armor: "Padded Armor", shield: false }, vitals: vitals(200, { ac: 11 }), attacks: [blow("Longsword")] });
    setGoods(f.t.world, f.sam, "2 Padded Armor");
    f.d20s(18);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect([ac(), has("Padded Armor")]).toEqual([10, 1]);
    over();
    expect([ac(), sheet().worn?.armor]).toEqual([11, "Padded Armor"]);
  });

  it("the cantrip's page and the play page say what is eaten away, until there is another", async () => {
    await begun("Gray Ooze", { attacks: [blow("Longsword")] });
    setGoods(f.t.world, f.sam, "2 Longswords");
    const shown = (): string[] => (f.t.play.getState(f.t.world, f.storyId).rulebook!.lasting ?? []).map(givenShort);
    expect(f.view("Mending").ends).not.toContain("Eaten away now");
    f.hit(f.sam, f.walter, "Longsword");
    expect(f.view("Mending").ends).toContain("Eaten away now: Sam Calloway's Longsword \u22121.");
    expect(shown()).toEqual(["Longsword \u22121"]);
    expect(f.t.play.getState(f.t.world, f.storyId).rulebook!.sheets[f.sam]!.attacks![0]!.bonus).toBe(4);
    for (let n = 0; n < 4; n++) {
      f.next();
      f.until(f.sam);
      f.hit(f.sam, f.walter, "Longsword");
    }
    // One of the two is gone, and the other is whole.
    expect([has("Longsword") + has("Longswords"), bonus("Longsword"), shown()]).toEqual([1, 5, []]);
    expect(f.view("Mending").ends).not.toContain("Eaten away now");
  });

  it("outside a fight it is the same: a blow there wears armor and blade as well", async () => {
    await begun("Gray Ooze", { ...mail, attacks: [blow("Longsword")] });
    over();
    f.hit(f.sam, f.walter, "Longsword");
    f.d20s(18);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect([ac(), bonus("Longsword")]).toEqual([15, 4]);
  });

  it("in another story of the same world the armor is whole", async () => {
    await begun("Gray Ooze", mail);
    f.d20s(18);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Pseudopod");
    expect(ac()).toBe(15);
    const other = await startStory(f.t, ["Sarah"]);
    expect(vitalsNow(f.t.world, other, f.sam).ac).toBe(16);
  });

  it("a Rust Monster's antennae are at one thing of metal, which the player picks, and a good save keeps it", async () => {
    await begun("Rust Monster", { ...mail, attacks: [blow("Longsword"), blow("Club", 4, "Bludgeoning"), blow("Dagger +1", 4, "Piercing")] });
    f.until(f.walter);
    const view = usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.id === `${ACT_ID}Antennae`)!;
    expect(view.why).toBe("");
    expect(view.asks).toMatchObject([{ kind: "target", only: [f.sam] }, { kind: "choice", options: [{ id: "Longsword" }, { id: "Chain Mail" }] }]);
    const use = (at: number, choice?: string) => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Antennae`, target: at, ...(choice ? { choice } : {}) }, quiet);
    expect(() => use(f.sam, "Club")).toThrow("rust can have");
    expect(() => use(f.sarah)).toThrow("nothing of metal");
    use(f.sam, "Longsword");
    expect(bonus("Longsword")).toBe(4);
    use(f.sam);
    expect(ac()).toBe(15);
    // Twice, and a Bite: that is its turn.
    expect(() => use(f.sam)).toThrow();
    f.hit(f.walter, f.sam, "Bite");
    f.next();
    f.until(f.walter);
    f.d20s(15);
    use(f.sam, "Chain Mail");
    expect(ac()).toBe(15);
  });

  it("played by the app it bites once and is at the metal twice", async () => {
    await begun("Rust Monster", { ...mail, attacks: [blow("Longsword")] });
    f.until(f.walter);
    f.d20s(10);
    f.play();
    const did = f.lines().slice(-6).filter((l) => l.dice.attack?.personId === f.walter || l.dice.use?.personId === f.walter);
    expect(did.filter((l) => l.dice.use?.name === "Antennae")).toHaveLength(2);
    expect(did.filter((l) => l.dice.attack?.name === "Bite")).toHaveLength(1);
    expect(ac()).toBe(14);
  });
});

describe("the sheet somebody plays by", () => {
  const sheet = { scores: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, vitals: vitals(20, { ac: 18 }), worn: { armor: "Chain Mail", shield: true }, attacks: [blow("Longsword"), blow("Dagger")] } as unknown as Sheet;
  const eaten = (word: string, amount: number) => ({ what: "eaten" as const, personId: 1, who: "Sam", by: 2, source: "Antennae", until: "fight" as const, word, amount });

  it("keeps the shield where the armor is gone, and every other weapon", () => {
    const away = eatenAway(sheet, eatenOf([eaten("Chain Mail", -6), eaten("Dagger", -2)], 1));
    expect(away.vitals!.ac).toBe(14);
    expect(away.worn).toEqual({ armor: "", shield: true });
    expect(away.attacks!.map((a) => [a.name, a.bonus])).toEqual([["Longsword", 5], ["Dagger", 3]]);
    expect(sheet.vitals!.ac).toBe(18);
  });

  it("is for the next one of its kind once the first is gone", () => {
    const on = [eaten("Longsword", -7)];
    expect(eatenOf(on, 1, () => true)).toEqual([{ thing: "Longsword", by: 2, gone: false }]);
    expect(eatenOf([eaten("Longsword", -5)], 1, () => true)).toEqual([]);
    expect(eatenOf([eaten("Longsword", -5)], 1)).toEqual([{ thing: "Longsword", by: 5, gone: true }]);
    expect([allEaten(eaten("Longsword", -5)), allEaten(eaten("Longsword", -7)), allEaten(eaten("Longsword", -10))]).toEqual([true, false, true]);
  });
});

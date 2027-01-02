// An enemy's Reaction to a spell that the player's side casts in a fight (docs/rulebook.md R231): a Mage's Protective
// Magic, which is Counterspell or Shield, three times a day; and whatever else of the table of Reactions a spell sets off.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { quickFromStatBlock, quickSays, readCasting } from "../../src/shared/rulebook-spells.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { castingView, castSpell } from "../../src/server/rulebook/cast.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;

describe("Protective Magic on a sheet", () => {
  it("is a Mage's, an Archmage's and a Lich's, and a Reaction", () => {
    const all = book.ofKind("creature").flatMap((c) => quickFromStatBlock(book.entry(c.id)!.statBlock!).filter((q) => q.cast.reaction).map((q) => ({ of: c.name, ...q.cast, spells: q.spells.map((s) => s.name) })));
    const spells = ["Counterspell", "Shield"];
    expect(all.sort((a, b) => a.of.localeCompare(b.of))).toEqual([
      { of: "Archmage", name: "Protective Magic", day: 3, reaction: true, spells },
      { of: "Lich", name: "Protective Magic", reaction: true, spells },
      { of: "Mage", name: "Protective Magic", day: 3, reaction: true, spells },
    ]);
  });

  it("is read off the sheet again as it was, and says what it is", () => {
    const { casting } = beast("Mage");
    expect(readCasting(JSON.parse(JSON.stringify(casting)))).toEqual({ casting });
    expect(quickSays(casting!, casting!.spells.find((s) => s.name === "Shield")!)).toBe("As a Reaction, Protective Magic: 3 times a day for all its spells together");
    expect(quickSays(casting!, casting!.spells.find((s) => s.name === "Misty Step")!)).toContain("As a Bonus Action");
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight(["Fireball", "Magic Missile", "Fire Bolt", "Mage Armor", "Mass Healing Word"])));
  afterEach(() => f.done());

  const mage = (name = "Mage"): void => {
    const c = beast(name);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, ac: 12, hpMax: 200, initiative: 0 } } as never);
  };
  const names = (): string[] => f.lines().map((l) => l.dice).flatMap((d) => (d.use ? [d.use.name] : d.attack ? [`${d.attack.who}: ${d.attack.hit ? "hit" : "miss"}`] : d.cast ? [`${d.cast.who}: ${d.cast.spell}`] : []));
  const left = (): number | null | undefined => castingView(f.t.world, f.storyId).find((c) => c.personId === f.walter)!.spells.find((s) => s.name === "Counterspell")!.quick?.left;
  const slots = (level: number): number | undefined => castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!.slots.find((s) => s.level === level)?.left;

  it("a Mage has a Fireball come to nothing: no slot is spent, and the action is", async () => {
    mage();
    await f.begin();
    const had = slots(3);
    f.d20s(3);
    f.cast("Fireball", [f.walter]);
    expect(names()).toEqual(["Walter Brask: Counterspell", "Sam Calloway: Fireball"]);
    expect(f.last().dice).toMatchObject({ answered: "Counterspell", cast: { spell: "Fireball", results: [] } });
    expect(f.hp(f.walter)).toBe(200);
    expect(slots(3)).toBe(had);
    expect(f.left(f.sam).actions).toBe(0);
    expect([left(), f.left(f.walter).reaction]).toEqual([2, false]);
    // All of it goes back in one go.
    f.takeBack();
    expect(names()).toEqual([]);
    expect([left(), f.left(f.walter).reaction, f.left(f.sam).actions]).toEqual([3, true, 1]);
  });

  it("one whose saving throw holds goes on with the same dice", async () => {
    mage();
    await f.begin();
    f.dies(4);
    const had = slots(3)!;
    f.d20s(3, 19);
    f.cast("Fireball", [f.walter]);
    expect(names()).toEqual(["Walter Brask: Counterspell", "Sam Calloway: Fireball"]);
    expect(f.last().dice.cast!.results[0]!.save).toMatchObject({ success: false });
    expect(f.hp(f.walter)).toBe(200 - 32);
    expect(slots(3)).toBe(had - 1);
  });

  it("a small spell is let by, by whoever has three of these a day, and not by a Lich", async () => {
    mage();
    await f.begin();
    f.cast("Mage Armor", [f.sam]);
    expect(names()).toEqual(["Sam Calloway: Mage Armor"]);
    expect(left()).toBe(3);
  });

  it("a Lich counters any spell, and no cantrip", async () => {
    mage("Lich");
    await f.begin();
    f.d20s(19);
    f.cast("Fire Bolt", [f.walter]);
    expect(names()).toEqual(["Sam Calloway: Fire Bolt"]);
    f.next();
    f.until(f.sam);
    const was = names().length;
    f.cast("Mage Armor", [f.sam]);
    expect(names().slice(was)).toEqual(["Walter Brask: Counterspell", "Sam Calloway: Mage Armor"]);
  });

  it("darts of Magic Missile break on a Shield, and so does a ray that only just hits", async () => {
    mage();
    await f.begin();
    f.cast("Magic Missile", [f.walter]);
    expect(names()).toEqual(["Walter Brask: Shield", "Sam Calloway: Magic Missile"]);
    expect(f.hp(f.walter)).toBe(200);
    expect(left()).toBe(2);
    f.takeBack();
    f.d20s(10);
    f.cast("Fire Bolt", [f.walter]);
    expect(names()).toEqual(["Walter Brask: Shield", "Sam Calloway: Fire Bolt"]);
    expect(f.last().dice.cast!.results[0]!.attack).toMatchObject({ hit: false, ac: 17 });
  });

  it("is used up after three in a day", async () => {
    mage();
    await f.begin();
    for (let i = 0; i < 3; i++) {
      f.until(f.sam);
      f.d20s(3);
      f.cast("Magic Missile", [f.walter]);
      expect(f.hp(f.walter)).toBe(200);
      f.next();
    }
    f.until(f.sam);
    expect(left()).toBe(0);
    f.cast("Magic Missile", [f.walter]);
    expect(f.hp(f.walter)).toBeLessThan(200);
  });

  it("whoever the spell hurt answers it once it is done, each of them for itself", async () => {
    const rebuke = { ability: "cha", level: 5, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Hellish Rebuke", per: null }] };
    f.sheet("walter", { casting: rebuke });
    await f.begin();
    f.cast("Fireball", [f.walter]);
    expect(names()).toEqual(["Sam Calloway: Fireball", "Walter Brask: Hellish Rebuke"]);
    expect(f.hp(f.sam)).toBeLessThan(60);
    f.takeBack();
    expect(names()).toEqual([]);
    expect(f.hp(f.sam)).toBe(60);
  });

  it("nobody answers where enemies fight plainly", async () => {
    mage();
    await f.begin();
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    f.cast("Fireball", [f.walter]);
    expect(names()).toEqual(["Sam Calloway: Fireball"]);
  });

  it("a spell that was ready comes too late for a Counterspell, and a Shield still meets it", async () => {
    mage("Lich");
    await f.begin();
    castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "Magic Missile", targets: [f.walter] }, { writing: false, releases: { slot: 3, why: "Ready" } });
    expect(names()).toEqual(["Walter Brask: Shield", "Sam Calloway: Magic Missile"]);
  });

  it("on the player's side it is offered as any other answer is, and counted", async () => {
    const c = beast("Mage");
    f.sheet("sam", { ...c, vitals: { ...c.vitals!, ac: 12, hpMax: 60, initiative: 20 } } as never);
    await f.begin();
    f.until(f.walter);
    f.hit(f.walter, f.sam);
    expect(answersNow(f.t.world, f.storyId)!.answers.map((a) => a.name)).toEqual(["Shield"]);
    answerHit(f.t.world, f.storyId, { answer: "shield", personId: f.sam }, { writing: false });
    expect(names()).toEqual(["Sam Calloway: Shield", "Walter Brask: miss"]);
    expect(castingView(f.t.world, f.storyId).find((x) => x.personId === f.sam)!.spells.find((s) => s.name === "Shield")!.quick?.left).toBe(2);
  });

  it("a Reaction of the player's side to an enemy's spell is not countered in its turn", async () => {
    mage();
    f.sheet("sam", { casting: { ability: "int", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Counterspell", per: null }] } });
    await f.begin();
    f.until(f.walter);
    castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "Counterspell", targets: [f.walter] }, { writing: false, answering: true });
    expect(names().filter((n) => n.includes("Counterspell"))).toEqual(["Sam Calloway: Counterspell"]);
  });
});

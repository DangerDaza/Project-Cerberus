// Divine Intervention casts a Cleric spell in the one Magic action it takes, on the sheet or not (docs/rulebook.md R151).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACTION_IDS } from "../../src/shared/rulebook-classes.ts";
import { divineSpells } from "../../src/shared/rulebook-free.ts";
import type { SpellEntry } from "../../src/shared/rulebook.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { usesView } from "../../src/server/rulebook/uses.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const said = (section: string): string =>
  JSON.stringify(srd().section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 };

describe("Divine Intervention", () => {
  let t: TestApp;
  const { d20, die } = bookDice;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 1;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");
  const walter = (): number => personId(t.world, "Walter Brask");
  const quiet = { writing: false };
  const cleric = async (level: number, spells = ["Bless"], cls = "cleric"): Promise<number> => {
    const vitals = { hpMax: 200, ac: 12, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: false, hitDice: { count: level, die: 8 } };
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: 4,
      vitals,
      casting: { ability: "wis", level, slots: [4, 3, 3, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) },
      character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, subclass: true, picks: {} } },
    } as never);
    setSheet(t.world, walter(), { scores: SCORES, proficiency: 2, vitals: { ...vitals, initiative: 1 }, attacks: [] } as never);
    return startStory(t, ["Walter Brask"]);
  };
  const view = (s: number) => castingView(t.world, s).find((c) => c.personId === sam())!;
  const slots = (s: number): number[] => view(s).slots.map((x) => x.left);
  const counted = (s: number) => usesView(t.world, s).find((u) => u.personId === sam())!.counted.find((c) => c.id === "divine-intervention")!;
  const cast = (s: number, name: string, more = {}): DiceRoll => castSpell(t.world, s, { personId: sam(), spell: name, targets: [walter()], divine: true, ...more }, quiet);
  const sleep = (s: number): unknown => takeRest(t.world, s, { kind: "long", people: [{ personId: sam() }] }, quiet);

  it("says what the book says, and is no spell slot under Features any more", () => {
    expect(said("classes/cleric/cleric-class-features/level-10-divine-intervention")).toContain(
      "choose any Cleric spell of level 5 or lower that doesn't require a Reaction to cast. As part of the same action, you cast that spell without expending a spell slot or needing Material components. You can't use this feature again until you finish a Long Rest.",
    );
    expect(said("classes/cleric/cleric-class-features/level-20-greater-divine-intervention")).toContain("you can choose Wish when you select a spell. If you do so, you can't use Divine Intervention again until you finish 2d4 Long Rests.");
    expect(ACTION_IDS).not.toContain("divine-intervention");
  });

  it("is for every Cleric spell to level 5, and Wish at level 20", () => {
    const all = srd().ofKind("spell") as SpellEntry[];
    const at = divineSpells(10, all);
    expect(at.length).toBe(all.filter((s) => s.level <= 5 && s.classes.some((c) => /^cleric$/i.test(c)) && !/^reaction/i.test(s.castingTime)).length);
    expect(at.length).toBeGreaterThan(50);
    expect(at.map((s) => s.name)).toContain("Flame Strike");
    expect(at.map((s) => s.name)).not.toContain("Wish");
    expect(divineSpells(20, all).filter((s) => !at.includes(s)).map((s) => s.name)).toEqual(["Wish"]);
  });

  it("casts one that is not on the sheet for no slot, once before a Long Rest", async () => {
    const s = await cleric(10);
    expect(view(s).spells.map((x) => x.name)).toEqual(["Bless"]);
    expect(view(s).divine!.map((x) => x.name)).toContain("Flame Strike");
    const made = cast(s, "Flame Strike");
    expect(made.cast).toMatchObject({ spell: "Flame Strike", slot: 5, level: 5, how: "will" });
    expect(made.cast!.results.map((r) => r.targetId)).toEqual([walter()]);
    expect(slots(s)).toEqual([4, 3, 3, 3, 2]);
    expect(counted(s).left).toBe(0);
    expect(view(s).divine).toBeUndefined();
    expect(() => cast(s, "Bless")).toThrow("has called on Divine Intervention already. It comes back with a Long Rest.");
    takeRest(t.world, s, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(counted(s).left).toBe(0);
    sleep(s);
    expect(counted(s).left).toBe(1);
  });

  it("refuses what the book does not let it cast, and spends nothing then", async () => {
    const s = await cleric(10);
    expect(() => cast(s, "Fireball")).toThrow("Fireball is no Cleric spell");
    expect(() => cast(s, "Heal")).toThrow("Heal is a level 6 spell");
    expect(() => cast(s, "Wish")).toThrow("only for a Cleric of level 20");
    expect(() => cast(s, "Flame Strike", { divine: false })).toThrow("does not have that spell");
    expect(counted(s).left).toBe(1);
  });

  it("is nobody else's", async () => {
    const s = await cleric(9);
    expect(view(s).divine).toBeUndefined();
    expect(() => cast(s, "Flame Strike")).toThrow("has no Divine Intervention");
    const druid = await cleric(12, ["Entangle"], "druid");
    expect(() => cast(druid, "Flame Strike")).toThrow("has no Divine Intervention");
  });

  it("takes one Magic action in a fight, whatever the spell takes by itself", async () => {
    const s = await cleric(10);
    fightDo(t.world, s, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    expect(fightNow(t.world, s)!.turn).toBe(sam());
    // Hallow takes 24 hours by itself.
    const made = cast(s, "Hallow", { targets: [] });
    expect(made.spends?.costs).toEqual(["magic"]);
    expect(counted(s).left).toBe(0);
    expect(slots(s)).toEqual([4, 3, 3, 3, 2]);
  });

  it("does not go on a turn whose action is gone", async () => {
    const s = await cleric(10);
    fightDo(t.world, s, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    castSpell(t.world, s, { personId: sam(), spell: "Bless", targets: [sam()] }, quiet);
    expect(() => cast(s, "Healing Word")).toThrow();
    expect(counted(s).left).toBe(1);
  });

  it("leaves a spell that lasts there to be rolled again, though it is not on the sheet", async () => {
    const s = await cleric(10);
    cast(s, "Spiritual Weapon");
    expect(view(s).holding).toBe("Spiritual Weapon");
    expect(view(s).spells.find((x) => x.name === "Spiritual Weapon")).toMatchObject({ lent: "roll" });
    expect(cast(s, "Spiritual Weapon", { divine: false, again: true }).cast).toMatchObject({ how: "again" });
    expect(() => cast(s, "Spiritual Weapon", { divine: false })).toThrow("does not have that spell");
    castSpell(t.world, s, { personId: sam(), stop: true }, quiet);
    expect(view(s).spells.map((x) => x.name)).toEqual(["Bless"]);
  });

  it("casts Wish at level 20, and is gone for 2d4 Long Rests", async () => {
    const s = await cleric(20);
    bookDice.die = () => 2;
    const made = cast(s, "Wish", { targets: [] });
    expect(made.cast).toMatchObject({ spell: "Wish", slot: 9 });
    expect(JSON.stringify(made)).toContain("2d4 (2, 2): it comes back when 4 Long Rests have gone by.");
    expect(counted(s)).toMatchObject({ left: 0, back: "Back after 4 more Long Rests." });
    for (let i = 0; i < 3; i++) {
      sleep(s);
      expect(counted(s).left).toBe(0);
      hoursLater(t, s);
    }
    expect(() => cast(s, "Bless")).toThrow("It comes back with a Long Rest.");
    sleep(s);
    expect(counted(s).left).toBe(1);
  });

  it("is gone for one Long Rest after any other spell at level 20", async () => {
    const s = await cleric(20);
    cast(s, "Flame Strike");
    sleep(s);
    expect(counted(s).left).toBe(1);
  });
});

// A casting without a spell slot goes on the spell the book gives it to, and on no other (docs/rulebook.md R150).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACTION_IDS } from "../../src/shared/rulebook-classes.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const said = (section: string): string =>
  JSON.stringify(srd().section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

const SCORES = { str: 10, dex: 10, con: 10, int: 18, wis: 18, cha: 10 };

describe("castings without a spell slot", () => {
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
  const begin = async (cls: string, level: number, picks: Record<string, string[]>, spells: string[], slots: number[]): Promise<number> => {
    const vitals = { hpMax: 200, ac: 12, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: false, hitDice: { count: level, die: 8 } };
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: 4,
      vitals,
      casting: { ability: cls === "wizard" ? "int" : "wis", level, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) },
      character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, subclass: true, picks } },
    } as never);
    setSheet(t.world, walter(), { scores: SCORES, proficiency: 2, vitals: { ...vitals, initiative: 1 }, attacks: [] } as never);
    return startStory(t, ["Walter Brask"]);
  };
  const wizard = () => begin("wizard", 20, { signature: ["spell:fireball", "spell:fly"] }, ["Fireball", "Fly", "Lightning Bolt"], [4, 3, 3, 3]);
  const druid = () => begin("druid", 6, { land: ["arid"] }, ["Blur", "Burning Hands", "Fireball", "Entangle"], [4, 3, 3]);
  const view = (s: number) => castingView(t.world, s).find((c) => c.personId === sam())!;
  const spell = (s: number, name: string) => view(s).spells.find((x) => x.name === name)!;
  const slots = (s: number): number[] => view(s).slots.map((x) => x.left);
  const left = (s: number, id: string): number => usesView(t.world, s).find((u) => u.personId === sam())!.counted.find((c) => c.id === id)!.left;
  const cast = (s: number, name: string, more = {}): DiceRoll => castSpell(t.world, s, { personId: sam(), spell: name, targets: [walter()], free: true, ...more }, quiet);

  it("say what the book says", () => {
    expect(said("classes/wizard/wizard-class-features/level-20-signature-spells")).toContain(
      "you can cast each of them once at level 3 without expending a spell slot. When you do so, you can't cast them in this way again until you finish a Short or Long Rest. To cast either spell at a higher level, you must expend a spell slot.",
    );
    expect(said("classes/druid/druid-subclass-circle-of-the-land/level-6-natural-recovery")).toContain(
      "You can cast one of the level 1+ spells that you have prepared from your Circle Spells feature without expending a spell slot, and you must finish a Long Rest before you do so again.",
    );
  });

  it("are no spell slot under Features any more", () => {
    expect(ACTION_IDS.filter((id) => /^signature-spell|^natural-recovery-spell$/.test(id))).toEqual([]);
  });

  it("a Signature Spell is cast once at level 3 for nothing, each by itself, and a Short Rest brings it back", async () => {
    const s = await wizard();
    expect(spell(s, "Fireball")).toMatchObject({ free: 1, freeBy: { feature: "Signature Spells", back: "a Short or a Long Rest" } });
    expect(spell(s, "Fireball").freeBy).not.toHaveProperty("shared");
    const made = cast(s, "Fireball");
    expect(made.cast).toMatchObject({ slot: 3, level: 3 });
    expect(slots(s)).toEqual([4, 3, 3, 3]);
    expect(spell(s, "Fireball").free).toBe(0);
    expect(spell(s, "Fly").free).toBe(1);
    expect([left(s, "signature-spell-1"), left(s, "signature-spell-2")]).toEqual([0, 1]);
    expect(() => cast(s, "Fireball")).toThrow("Sam Calloway has had the casting without a spell slot that Signature Spells gives. That comes back with a Short or a Long Rest; a spell slot still casts it.");
    // A slot still casts it, at a higher level too.
    cast(s, "Fireball", { free: false, slot: 4 });
    expect(slots(s)).toEqual([4, 3, 3, 2]);
    takeRest(t.world, s, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(spell(s, "Fireball").free).toBe(1);
  });

  it("no other spell can have it", async () => {
    const s = await wizard();
    expect(spell(s, "Lightning Bolt").free).toBeUndefined();
    expect(() => cast(s, "Lightning Bolt")).toThrow("Sam Calloway has no way to cast Lightning Bolt without a spell slot.");
    const d = await druid();
    expect(spell(d, "Entangle").free).toBeUndefined();
    expect(() => cast(d, "Entangle")).toThrow("Sam Calloway has no way to cast Entangle without a spell slot.");
  });

  it("Natural Recovery is one casting for all the Circle spells, until a Long Rest", async () => {
    const s = await druid();
    for (const name of ["Blur", "Burning Hands", "Fireball"]) expect(spell(s, name)).toMatchObject({ free: 1, freeBy: { feature: "Natural Recovery", back: "a Long Rest", shared: true } });
    cast(s, "Fireball");
    expect(slots(s)).toEqual([4, 3, 3]);
    expect(left(s, "natural-recovery-spell")).toBe(0);
    for (const name of ["Blur", "Burning Hands", "Fireball"]) expect(spell(s, name).free).toBe(0);
    expect(() => cast(s, "Burning Hands")).toThrow("That comes back with a Long Rest");
    takeRest(t.world, s, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(spell(s, "Fireball").free).toBe(0);
    takeRest(t.world, s, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(spell(s, "Fireball").free).toBe(1);
  });

  it("below level 6 there is none", async () => {
    const s = await begin("druid", 5, { land: ["arid"] }, ["Fireball"], [4, 3, 2]);
    expect(spell(s, "Fireball").free).toBeUndefined();
  });

  it("with no land chosen there is none", async () => {
    const none = await begin("druid", 6, {}, ["Fireball"], [4, 3, 3]);
    expect(spell(none, "Fireball").free).toBeUndefined();
  });

  it("in a fight it takes the action and no slot, and is given back when the line is taken back", async () => {
    const s = await wizard();
    fightDo(t.world, s, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    expect(fightNow(t.world, s)!.turn).toBe(sam());
    const made = cast(s, "Fireball");
    expect(made.spends!.costs).toEqual(["magic"]);
    expect(made.own).toMatchObject([{ personId: sam(), spent: [{ id: "signature-spell-1", by: 1 }] }]);
    expect(() => cast(s, "Fly", { targets: [sam()] })).toThrow();
    expect(left(s, "signature-spell-2")).toBe(1);
    t.world.markMessageUndone(t.world.listMessages(s).at(-1)!.id);
    expect(left(s, "signature-spell-1")).toBe(1);
  });
});

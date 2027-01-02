// A Warlock's invocations that cast a spell on the Warlock and on nobody else (docs/rulebook.md R255): Armor of
// Shadows, Ascendant Step, Fiendish Vigor, One with Shadows and Otherworldly Leap. Each is held against the rule
// book's own sentence, then played on people with names, not one from the book.

import { afterEach, describe, expect, it } from "vitest";
import type { ArmorEntry, ClassEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { characterOf, withPicks } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import { alwaysPrepared, selfCasting, type Picks } from "../../src/shared/rulebook-picks.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const words = (id: string): string => JSON.stringify(book.section(id)?.section.blocks ?? "").replace(/\u2019/g, "'").replace(/\*/g, "");
const SELF: [string, string, string, number][] = [
  ["armor-of-shadows", "Armor of Shadows", "Mage Armor", 1],
  ["ascendant-step", "Ascendant Step", "Levitate", 5],
  ["fiendish-vigor", "Fiendish Vigor", "False Life", 2],
  ["one-with-shadows", "One with Shadows", "Invisibility", 5],
  ["otherworldly-leap", "Otherworldly Leap", "Jump", 2],
];

describe("the rule book's invocations that cast on yourself", () => {
  it("say so, each in its own words, and the app holds all five and no other", () => {
    for (const [id, name, spell, from] of SELF) {
      expect(words(`classes/warlock/eldritch-invocation-options/${id}`)).toContain(`cast ${spell} on yourself without expending a spell slot.`);
      expect(selfCasting(from, { invocations: [id] }, spell)).toEqual({ feature: name, dim: id === "one-with-shadows" });
      expect(selfCasting(20, { invocations: [] }, spell)).toBeUndefined();
      if (from > 1) expect(selfCasting(from - 1, { invocations: [id] }, spell)).toBeUndefined();
      expect(alwaysPrepared({ cls: "class:warlock", level: 20, sub: false, picks: { invocations: [id] } }).find((s) => s.name === spell)).toEqual({ name: spell, from: name, per: -1, free: 0, self: true });
    }
    expect(words("classes/warlock/eldritch-invocation-options/one-with-shadows")).toContain("While you're in an area of Dim Light or Darkness, you can cast Invisibility on yourself");
    const book = words("classes/warlock/eldritch-invocation-options") + SELF.map(([id]) => words(`classes/warlock/eldritch-invocation-options/${id}`)).join("");
    expect(book.match(/on yourself without expending a spell slot/g)).toHaveLength(SELF.length);
  });
});

describe("the spell on a Warlock's sheet", () => {
  const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[] };
  const warlock = (book.ofKind("class") as ClassEntry[]).find((c) => c.name === "Warlock")!;
  const made = (picks: Picks, spells: string[]) => {
    const choices = { ...startChoices(makerPlan(warlock, 5, null, null, tables)), subclass: false, picks, spells };
    return { ...makeCharacter(warlock, 5, null, null, choices, tables, { full: true }).sheet, character: characterOf(warlock, 5, null, null, choices) };
  };
  const invisible = (sheet: ReturnType<typeof made>) => sheet.casting!.spells.filter((s) => s.name === "Invisibility");

  it("is on themselves at will, and the same spell can be chosen as well, to cast on anybody", () => {
    expect(invisible(made({ invocations: ["one-with-shadows"] }, []))).toMatchObject([{ per: -1 }]);
    expect(invisible(made({ invocations: ["one-with-shadows"] }, ["Invisibility"]))).toMatchObject([{ per: 0 }]);
    // The invocation replaced, the chosen spell stays; taken, it is still one spell.
    const origin = { cls: warlock, background: null, species: null, book: tables };
    expect(invisible(withPicks(made({ invocations: ["one-with-shadows"] }, ["Invisibility"]), origin, { invocations: ["devils-sight"] }, true) as ReturnType<typeof made>)).toMatchObject([{ per: 0 }]);
    expect(invisible(withPicks(made({ invocations: ["devils-sight"] }, ["Invisibility"]), origin, { invocations: ["one-with-shadows"] }, true) as ReturnType<typeof made>)).toMatchObject([{ per: 0 }]);
    expect(invisible(withPicks(made({ invocations: ["one-with-shadows"] }, []), origin, { invocations: ["devils-sight"] }, true) as ReturnType<typeof made>)).toEqual([]);
  });
});

describe("casting it", () => {
  let f: SpellFight;
  afterEach(() => f.done());
  /** Sam, a Warlock of level 5 with these invocations, in an open field with Sarah beside them and Walter against them. */
  const ready = async (invocations: string[], spells: { name: string; per: number }[], light: "sun" | "bright" | "dim" | "dark" = "sun") => {
    f = spellFight([]);
    f.sheet("sam", {
      casting: { ability: "cha", level: 5, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: { level: 3, count: 2 }, dc: null, attack: null, spells: spells.map((s) => ({ ...s, asLevel: 0 })) },
      character: { cls: "class:warlock", level: 5, background: null, species: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, picks: { invocations } } },
    });
    f.sheet("sarah", {});
    f.sheet("walter", { attacks: [blow("Club", 4, "Bludgeoning")] });
    await f.begin("open", light);
    f.put(f.sam, 5, 5);
    f.put(f.sarah, 6, 5);
    f.put(f.walter, 12, 5);
  };
  /** The Pact Magic slots they have spent. */
  const spent = (): number => 2 - castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!.slots.find((x) => x.pact)!.left;

  it("puts Mage Armor on the Warlock for no spell slot, and on nobody else", async () => {
    await ready(["armor-of-shadows"], [{ name: "Mage Armor", per: -1 }]);
    expect(f.view("Mage Armor")).toMatchObject({ how: "will", onSelf: "Armor of Shadows" });
    expect(() => f.cast("Mage Armor", [f.sarah])).toThrow("Armor of Shadows casts Mage Armor on Sam Calloway and on nobody else.");
    // With nobody named it is the Warlock's own.
    expect(f.cast("Mage Armor").cast).toMatchObject({ how: "will", slot: 1 });
    expect(f.whats(f.sam)).toContain("ac-base");
    expect(f.whats(f.sarah)).toEqual([]);
    expect(spent()).toBe(0);
  });

  it("casts Jump and Levitate the same way", async () => {
    await ready(["otherworldly-leap", "ascendant-step"], [{ name: "Jump", per: -1 }, { name: "Levitate", per: -1 }]);
    for (const name of ["Jump", "Levitate"]) expect(() => f.cast(name, [f.sarah])).toThrow(`casts ${name} on Sam Calloway and on nobody else.`);
    expect(f.cast("Levitate", [f.sam]).cast).toMatchObject({ how: "will" });
    expect(spent()).toBe(0);
  });

  it("waits for Dim Light or Darkness with One with Shadows", async () => {
    await ready(["one-with-shadows"], [{ name: "Invisibility", per: -1 }]);
    const why = "One with Shadows waits for Dim Light or Darkness, and it is brighter than that where they are.";
    expect(f.view("Invisibility").barred).toBe(why);
    expect(() => f.cast("Invisibility", [f.sam])).toThrow(why);
    f.done();
    await ready(["one-with-shadows"], [{ name: "Invisibility", per: -1 }], "dim");
    expect(f.view("Invisibility").barred).toBeUndefined();
    expect(() => f.cast("Invisibility", [f.sarah])).toThrow("on nobody else");
    f.cast("Invisibility", [f.sam]);
    expect(f.whats(f.sam)).toContain("invisible");
    expect(spent()).toBe(0);
  });

  it("casts a spell chosen as well on themselves for nothing, and on a friend with a spell slot", async () => {
    await ready(["one-with-shadows"], [{ name: "Invisibility", per: 0 }], "dim");
    expect(f.view("Invisibility")).toMatchObject({ how: "slot", free: 1, freeBy: { feature: "One with Shadows", shared: true, self: true } });
    expect(() => f.cast("Invisibility", [f.sarah], { free: true })).toThrow("One with Shadows casts Invisibility on Sam Calloway and on nobody else.");
    expect(f.cast("Invisibility", [f.sam], { free: true }).cast).toMatchObject({ how: "will" });
    expect(spent()).toBe(0);
    f.next();
    f.until(f.sam);
    expect(f.cast("Invisibility", [f.sarah]).cast).toMatchObject({ how: "pact", slot: 3 });
    expect(f.whats(f.sarah)).toContain("invisible");
    expect(spent()).toBe(1);
  });

  it("offers only the spell slot for it in bright light", async () => {
    await ready(["one-with-shadows"], [{ name: "Invisibility", per: 0 }], "bright");
    expect(f.view("Invisibility").free ?? 0).toBe(0);
    expect(f.view("Invisibility").barred).toBeUndefined();
    expect(() => f.cast("Invisibility", [f.sam], { free: true })).toThrow("waits for Dim Light or Darkness");
    expect(f.cast("Invisibility", [f.sam]).cast).toMatchObject({ how: "pact" });
  });

  it("is how somebody the app plays turns Invisible, with their spell slots left alone", async () => {
    await ready([], [], "dim");
    f.sheet("sarah", {
      attacks: [blow("Twig", 4, "Bludgeoning")],
      casting: { ability: "cha", level: 5, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: { level: 3, count: 2 }, dc: null, attack: null, spells: [{ name: "Invisibility", per: 0, asLevel: 0 }] },
      character: { cls: "class:warlock", level: 5, background: null, species: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, picks: { invocations: ["one-with-shadows"] } } },
    });
    f.sheet("walter", { attacks: [blow("Maul", 20, "Bludgeoning")] });
    f.put(f.walter, 16, 5);
    f.until(f.sarah);
    f.play();
    const cast = f.lines().findLast((l) => l.dice.cast)?.dice.cast;
    expect(cast).toMatchObject({ personId: f.sarah, spell: "Invisibility", how: "will" });
    expect(f.whats(f.sarah)).toContain("invisible");
  });

  it("is told in the story the same way: on themselves for nothing, on a friend with a slot, and on nobody else at all", async () => {
    await ready(["one-with-shadows", "armor-of-shadows"], [{ name: "Invisibility", per: 0 }, { name: "Mage Armor", per: -1 }], "dim");
    fightDo(f.t.world, f.storyId, { do: "end" }, { writing: false });
    const say = async (text: string): Promise<void> => {
      f.t.play.send(f.t.world, f.storyId, { text, note: "" });
      await f.t.play.settled(f.t.world, f.storyId);
    };
    await say("This is cast: Mage Armor at Sarah.");
    expect(f.whats(f.sarah)).toEqual([]);
    await say("This is cast: Mage Armor at the baker.");
    expect(f.lines().some((l) => l.dice.cast)).toBe(false);
    await say("This is cast: Mage Armor at Sam Calloway.");
    expect(f.lines().filter((l) => l.dice.cast).map((l) => l.dice.cast!.how)).toEqual(["will"]);
    await say("This is cast: Invisibility at Sam Calloway.");
    expect(spent()).toBe(0);
    await say("This is cast: Invisibility at Sarah.");
    expect(f.lines().filter((l) => l.dice.cast).map((l) => l.dice.cast!.how)).toEqual(["will", "will", "pact"]);
    expect(spent()).toBe(1);
  });
});

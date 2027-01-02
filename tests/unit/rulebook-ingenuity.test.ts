// A Sphinx of Wonder helps a roll along with its Burst of Ingenuity, and what an enemy has for a roll of its own is taken
// by the app (docs/rulebook.md R237).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { mendLabel, mendWords, testFor, type Mender, type Tested } from "../../src/shared/rulebook-mend.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { retortsOf } from "../../src/shared/rulebook-retorts.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendTheirs, mendView } from "../../src/server/rulebook/mend.ts";
import { retortViews } from "../../src/server/rulebook/retorts.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };
const BURST = "Burst of Ingenuity";

describe("what the book says", () => {
  it("a Sphinx of Wonder adds 2 to a check or a saving throw within 30 feet, twice a day, and nobody else does", () => {
    const printed = book.entry(entry("Sphinx of Wonder").id)!.statBlock!.sections.find((s) => s.title === "Reactions")!.entries[0]!;
    expect(plain(printed.name)).toBe("Burst of Ingenuity (2/Day)");
    expect(plain(printed.text)).toBe("Trigger: The sphinx or another creature within 30 feet makes an ability check or a saving throw. Response: The sphinx adds 2 to the roll.");
    expect(retortsOf(beast("Sphinx of Wonder"))).toMatchObject([{ name: BURST, limit: { is: "day", times: 2 }, does: { is: "helps", plus: 2, feet: 30 } }]);
    const all = book.ofKind("creature").filter((c) => retortsOf(beast(c.name)).some((r) => r.does.is === "helps"));
    expect(all.map((c) => c.name)).toEqual(["Sphinx of Wonder"]);
  });
});

describe("the offer", () => {
  const burst: Mender = { id: "burst-of-ingenuity", name: BURST, kinds: ["check", "save"], plus: 2, reaction: true, feet: 30, act: BURST };
  const save = (short: number, more: Partial<Tested> = {}): Tested => ({ who: 1, kind: "save", what: "the Wisdom saving throw", at: 0, count: 1, ok: false, short, ...more });

  it("is for a roll that 2 is enough for, and for no attack roll", () => {
    expect([1, 2, 3].map((short) => testFor([save(short)], 1, burst))).toEqual([0, 0, -1]);
    expect(testFor([save(1, { kind: "check", what: "the Strength check" })], 1, burst)).toBe(0);
    expect(testFor([save(1, { kind: "attack", what: "the attack roll" })], 1, burst)).toBe(-1);
    expect(testFor([save(-1, { ok: true })], 1, burst)).toBe(-1);
    // What throws a die, or the d20 again, is no number known before.
    expect(testFor([save(9)], 1, { id: "bardic-inspiration", name: "Bardic Inspiration", kinds: ["save"], die: 6 })).toBe(0);
  });

  it("says whose Reaction it is", () => {
    expect(mendLabel({ ...burst, by: 2, from: "Sarah" })).toBe("Burst of Ingenuity: add 2, Sarah's Reaction");
    expect(mendLabel(burst)).toBe("Burst of Ingenuity: add 2, their Reaction");
    const done = { personId: 1, who: "Sam Calloway", how: "burst-of-ingenuity" as const, name: BURST, test: 0, kind: "save" as const, what: "the Wisdom saving throw", plus: 2, act: BURST, reaction: true as const, made: true };
    expect(mendWords({ ...done, by: 2, from: "Sarah" })).toBe("Burst of Ingenuity (Sarah's Reaction): 2 more for Sam Calloway's Wisdom saving throw, and it succeeds after all.");
    expect(mendWords(done)).toBe("Burst of Ingenuity (their Reaction): 2 more for Sam Calloway's Wisdom saving throw, and it succeeds after all.");
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Fireball", "Hold Person"]);
  });
  afterEach(() => f.done());

  const sphinx = (): Record<string, unknown> => ({ ...beast("Sphinx of Wonder"), vitals: { ...beast("Sphinx of Wonder").vitals!, initiative: 0, hpMax: 60 } });
  const offers = () => mendView(f.t.world, f.storyId);
  const take = (who: number): void => {
    const o = offers().find((x) => x.personId === who)!;
    mendRoll(f.t.world, f.storyId, { messageId: o.messageId, personId: o.personId, how: o.how, ...(o.by === undefined ? {} : { by: o.by }) }, quiet);
  };
  /** Walter, of the enemy's side, casts at somebody. */
  const caster = { attacks: [blow("Axe")], casting: { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: 12, attack: 4, spells: ["Hold Person", "Fireball"].map((name) => ({ name, per: 0, asLevel: 0 })) } };

  it("helps somebody near it: the saving throw holds after all, for its Reaction and one of two a day", async () => {
    f.sheet("walter", caster);
    f.sheet("sarah", sphinx());
    await f.begin();
    f.until(f.walter);
    const was = f.cast("Hold Person", [f.sam], {}, f.walter);
    expect(was.cast!.results[0]).toMatchObject({ targetId: f.sam, save: { success: false, dice: [10], bonus: 0, dc: 12 } });
    expect(f.held(f.sam).length).toBe(1);
    expect(offers()).toMatchObject([{ personId: f.sam, by: f.sarah, how: "burst-of-ingenuity", label: "Burst of Ingenuity: add 2, Sarah's Reaction", words: "Sam Calloway's Wisdom saving throw failed by 2." }]);
    take(f.sam);
    expect(f.last().dice.cast!.results[0]).toMatchObject({ save: { success: true, dice: [10], bonus: 2 } });
    expect(f.last().text).toContain("Burst of Ingenuity (Sarah's Reaction): 2 more for Sam Calloway's Wisdom saving throw, and it succeeds after all.");
    expect(f.held(f.sam)).toEqual([]);
    expect(f.left(f.sarah).reaction).toBe(false);
    // Its Reaction is back with its own turn, and it has one more for the day.
    f.next();
    f.until(f.walter);
    f.cast("Hold Person", [f.sam], {}, f.walter);
    take(f.sam);
    f.next();
    f.until(f.walter);
    f.cast("Hold Person", [f.sam], {}, f.walter);
    expect(f.left(f.sarah).reaction).toBe(true);
    expect(offers()).toEqual([]);
  });

  it("helps itself too, and only where 2 is enough", async () => {
    f.sheet("walter", caster);
    f.sheet("sarah", sphinx());
    await f.begin();
    f.until(f.walter);
    // 8 and the 3 of its Dexterity: 11 against 12. Eight dice of 2 each.
    f.d20s(8);
    f.cast("Fireball", [f.sarah], {}, f.walter);
    expect(f.hp(f.sarah)).toBe(44);
    expect(offers()).toMatchObject([{ personId: f.sarah, label: "Burst of Ingenuity: add 2, their Reaction" }]);
    take(f.sarah);
    expect(f.hp(f.sarah)).toBe(52);
    expect(f.left(f.sarah).reaction).toBe(false);
    f.next();
    f.until(f.walter);
    f.d20s(6);
    f.cast("Fireball", [f.sarah], {}, f.walter);
    expect(offers()).toEqual([]);
  });

  it("reaches 30 feet on the map, and no farther", async () => {
    f.sheet("walter", caster);
    f.sheet("sarah", sphinx());
    await f.begin("open");
    f.put(f.sam, 10, 10);
    f.put(f.sarah, 16, 10);
    f.put(f.walter, 12, 10);
    f.until(f.walter);
    f.cast("Hold Person", [f.sam], {}, f.walter);
    expect(offers().length).toBe(1);
    f.put(f.sarah, 17, 10);
    f.next();
    f.until(f.walter);
    f.cast("Hold Person", [f.sam], {}, f.walter);
    expect(offers()).toEqual([]);
  });

  it("is no button among its features, and says where it is offered", async () => {
    f.sheet("sarah", sphinx());
    await f.begin();
    const [view] = retortViews(f.t.world, f.storyId, { id: f.sarah, name: "Sarah" });
    expect(view).toMatchObject({ name: BURST, why: "It is for a roll that fails by no more than it adds, and is offered there." });
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.sarah, action: `act/${BURST}` }, quiet)).toThrow("is offered there");
  });

  it("an enemy's is the app's to take: nobody is asked, and it is taken back with the spell", async () => {
    f.sheet("walter", sphinx());
    await f.begin();
    // 6 and the 3 of its Dexterity: 9 against Sam's 11.
    f.d20s(6);
    f.cast("Fireball", [f.walter]);
    expect(f.hp(f.walter)).toBe(44);
    expect(offers()).toEqual([]);
    mendTheirs(f.t.world, f.storyId);
    expect(f.hp(f.walter)).toBe(52);
    expect(f.last().text).toContain("Burst of Ingenuity (their Reaction): 2 more for Walter Brask's Dexterity saving throw, and it succeeds after all.");
    expect(f.left(f.walter).reaction).toBe(false);
    // Once mended the roll stands.
    mendTheirs(f.t.world, f.storyId);
    expect(f.hp(f.walter)).toBe(52);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.hp(f.walter)).toBe(60);
    expect(f.left(f.walter).reaction).toBe(true);
  });
});

describe("what an enemy's class has for its rolls", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Hold Person"]);
    f.sheet("walter", { vitals: vitals(90), character: { cls: "class:fighter", level: 9, species: null, background: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, subclass: false } } });
  });
  afterEach(() => f.done());

  it("a Fighter's Indomitable is taken for it", async () => {
    await f.begin();
    f.d20s(5, 16);
    expect(f.cast("Hold Person", [f.walter]).cast!.results[0]!.save!.success).toBe(false);
    expect(mendView(f.t.world, f.storyId)).toEqual([]);
    mendTheirs(f.t.world, f.storyId);
    expect(f.last().dice.cast!.results[0]!.save!.success).toBe(true);
    expect(f.last().text).toContain("Indomitable: Walter Brask makes the Wisdom saving throw again with 9 more, and holds after all.");
    expect(f.held(f.walter)).toEqual([]);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.lines().some((l) => l.dice.cast)).toBe(false);
  });

  it("where enemies fight plainly they let it stand, and nobody is asked", async () => {
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    await f.begin();
    f.d20s(5, 16);
    f.cast("Hold Person", [f.walter]);
    expect(mendView(f.t.world, f.storyId)).toEqual([]);
    mendTheirs(f.t.world, f.storyId);
    expect(f.last().dice.mended).toBeUndefined();
  });
});

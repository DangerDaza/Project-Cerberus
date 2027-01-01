// The feats taken with a level: who may take which, what each raises, and what the app plays of it (docs/rulebook.md R185 to R188).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { FEAT_KINDS, IMPROVE, bookFeats, featOptions, featWhy, readTaken, type FeatHolder, type TakenFeats } from "../../src/shared/rulebook-featlist.ts";
import { featsBeside } from "../../src/shared/rulebook-feats.ts";
import { levelUp, characterOf } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import { INVOCATIONS, classPicks, lessonsId } from "../../src/shared/rulebook-picks.ts";
import { classStateOf, resourcesOf, usesOf } from "../../src/shared/rulebook-classes.ts";
import { featsOf } from "../../src/shared/rulebook-hits.ts";
import { dragCost } from "../../src/shared/rulebook-grapple.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { lastingNow, linesNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { mendersNow } from "../../src/server/rulebook/menders.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { offMap } from "../helpers/offmap.ts";

const book = srd();
const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[] };
const cls = (id: string): ClassEntry => (book.ofKind("class") as ClassEntry[]).find((c) => c.id === `class:${id}`)!;
const soldier = (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Soldier")!;
const orc = (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === "Orc")!;
const ten = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const who = (more: Partial<FeatHolder> = {}): FeatHolder => ({ cls: "fighter", level: 4, scores: { ...ten, str: 16 }, had: [], ...more });
const why = (id: string, more: Partial<FeatHolder> = {}): string => featWhy(bookFeats().find((f) => f.id === id)!, who(more));

describe("the list", () => {
  it("is every feat the rule book prints, and nothing else", () => {
    const printed = ["origin", "general", "fighting-style", "epic-boon"].flatMap((k) => book.section(`feats/feat-descriptions/${k}-feats`)!.below.map((c) => c.title));
    expect(["Ability Score Improvement", ...bookFeats().map((f) => f.name)].sort()).toEqual(printed.sort());
    expect(Object.keys(FEAT_KINDS)).toHaveLength(4);
  });

  it("holds each feat to what it asks for", () => {
    expect(why("grappler")).toBe("");
    expect(why("grappler", { scores: ten })).toBe("It asks for Strength or Dexterity of 13 or more.");
    expect(why("archery")).toBe("");
    expect(why("archery", { cls: "wizard" })).toContain("Fighting Style feature");
    expect(why("alert", { had: ["alert"] })).toContain("taken once");
    expect([why("skilled", { had: ["skilled"] }), why("magic-initiate", { had: ["magic-initiate"] })]).toEqual(["", ""]);
    expect(why("boon-of-fate")).toBe("It asks for level 19.");
    expect(why("boon-of-spell-recall", { level: 19 })).toContain("Spellcasting feature");
    expect(why("boon-of-spell-recall", { level: 19, cls: "warlock" })).toContain("Pact Magic");
    expect(why("boon-of-spell-recall", { level: 19, cls: "wizard" })).toBe("");
  });

  it("asks for the improvement first, and at level 19 for the boons", () => {
    expect(featOptions(who())[0]!.id).toBe(IMPROVE);
    expect(featOptions(who()).some((o) => o.id.startsWith("boon-"))).toBe(false);
    expect(featOptions(who({ level: 19 })).slice(0, 7).every((o) => o.id.startsWith("boon-"))).toBe(true);
  });

  it("drops what it does not know as it reads them", () => {
    expect(readTaken({ 4: { id: "grappler", ability: "cha" }, 6: { id: "flying" }, 19: { id: IMPROVE, points: ["str", "nose"] }, 30: { id: "alert" } })).toEqual({ 4: { id: "grappler" }, 19: { id: IMPROVE, points: ["str", null] } });
    expect(readTaken({ 4: { id: IMPROVE } })).toBeUndefined();
  });
});

const made = (id: string, level: number, feats: TakenFeats | undefined, more: Partial<MakerChoices> = {}) => {
  const choices: MakerChoices = { ...startChoices(makerPlan(cls(id), level, soldier, orc, tables)), ...(feats ? { feats } : {}), ...more };
  const character = characterOf(cls(id), level, soldier, orc, choices);
  const m = makeCharacter(cls(id), level, soldier, orc, choices, tables, { full: true, had: featsBeside(character) });
  return { ...m, sheet: { ...m.sheet, character } as Sheet };
};

describe("a character made with them", () => {
  it("has the score a feat raises, in place of the improvement of that level", () => {
    const plain = made("fighter", 6, undefined);
    const m = made("fighter", 6, { 4: { id: "grappler", ability: "str" } });
    expect(m.scores.str).toBe(plain.scores.str + 1);
    expect(m.problems).toEqual([]);
    expect(m.open.join(" ")).toContain("2 points of 1 Ability Score Improvement (level 6)");
    expect(made("fighter", 4, { 4: { id: "grappler" } }).open.join(" ")).toContain("Grappler (level 4) raises Strength or Dexterity by 1");
  });

  it("is told what is wrong with a feat they cannot have", () => {
    expect(made("fighter", 4, { 4: { id: "savage-attacker" } }).problems.join(" ")).toContain("They have it already");
    expect(made("wizard", 4, { 4: { id: "defense" } }).problems.join(" ")).toContain("Fighting Style feature");
  });

  it("goes past 20 with a boon only, and is asked for one at level 19", () => {
    const at20 = { method: "points" as const, scores: { ...ten, str: 15 } };
    const up = (feats?: TakenFeats) => made("fighter", 19, feats, { ...at20, raise: { pattern: "2-1", two: "str", one: "dex" }, improvements: [["str", "str"], ["str", "con"], ["con", "con"], ["dex", "dex"], ["dex", "dex"], ["con", "dex"]] });
    expect(up().scores.str).toBe(20);
    expect(up().open.join(" ")).toContain("level 19 gives an Epic Boon or another feat");
    expect(up({ 19: { id: "boon-of-truesight", ability: "str" } }).scores.str).toBe(21);
    expect(up({ 19: { id: IMPROVE, points: ["str", "wis"] } }).problems.join(" ")).toContain("No score can be raised above 20");
  });

  it("takes one as they go up a level", () => {
    const m = made("fighter", 3, undefined);
    const choices = { ...startChoices(makerPlan(cls("fighter"), 4, soldier, orc, tables)), feats: { 4: { id: "grappler", ability: "dex" as const } } };
    const up = levelUp(m.sheet, { cls: cls("fighter"), background: soldier, species: orc, book: tables }, choices, { full: true });
    expect(up.sheet.scores.dex).toBe(m.scores.dex + 1);
    expect(up.sheet.character?.choices?.feats).toEqual(choices.feats);
  });
});

it("Lessons of the First Ones is taken more than once, one after the other", () => {
  const asked = (mine: string[]) => classPicks({ cls: "class:warlock", level: 9, sub: false, picks: { invocations: mine }, proficient: () => true, skills: [] }, tables).find((p) => p.id === "invocations")!.options.filter((o) => o.id.startsWith("lessons"));
  expect(asked([]).map((o) => o.id)).toEqual([lessonsId(1)]);
  expect(asked([lessonsId(1)]).map((o) => o.id)).toEqual([lessonsId(1), lessonsId(2)]);
  expect(asked([lessonsId(1), lessonsId(2)]).every((o) => !o.why)).toBe(true);
  expect(INVOCATIONS.filter((i) => i.id.startsWith("lessons"))).toHaveLength(1);
  const c = { background: null, level: 9, choices: { picks: { invocations: [lessonsId(1), lessonsId(2)] } }, feats: { lessons: { feat: "alert" }, "lessons-2": { feat: "savage-attacker" } } } as never;
  expect(featsBeside(c)).toEqual(["alert", "savage-attacker"]);
});

it("a use that comes back with a turn is only ever spent in a fight, and one with Initiative is back as a fight begins", () => {
  const list = [{ id: "a", name: "A", max: 1, unit: "use", back: "turn" }, { id: "b", name: "B", max: 1, unit: "use", back: "short", fight: true }] as never;
  const use = { type: "use" as const, personId: 1, spent: [{ id: "a", by: 1 }, { id: "b", by: 1 }] };
  const left = (...e: Parameters<typeof usesOf>[0]) => usesOf(e, 1, list, {}).spent;
  expect(left(use)).toMatchObject({ b: 1 });
  expect(left(use).a ?? 0).toBe(0);
  expect(left({ type: "fight-start" }, use)).toMatchObject({ a: 1, b: 1 });
  expect(left({ type: "fight-start" }, use, { type: "turn", personId: 2 })).toMatchObject({ a: 1, b: 1 });
  expect(left({ type: "fight-start" }, use, { type: "turn", personId: 1 })).toMatchObject({ a: 0, b: 1 });
  expect(left(use, { type: "fight-start" })).toMatchObject({ b: 0 });
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, initiative: number, ac: number, resist: string[] = []) => ({ hpMax, ac, speed: 30, initiative, resist, immune: [], vulnerable: [], deathSaves: true });
  const blow = (name: string, kind = "Slashing") => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 3, kind }], rider: "" });
  const people = (id: string, level: number, feats: TakenFeats, more: Record<string, unknown> = {}, foe: { ac?: number; resist?: string[] } = {}): void => {
    const { sheet } = made(id, level, feats);
    setSheet(t.world, sam(), { ...sheet, scores: { ...sheet.scores, str: 22 }, vitals: vitals(80, 9, 12), attacks: [blow("Mace"), blow("Unarmed Strike", "Bludgeoning")], ...more } as never);
    setSheet(t.world, sarah(), { vitals: vitals(30, 5, 12), attacks: [blow("Staff")] } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, 1, foe.ac ?? 10, foe.resist), attacks: [blow("Fists")] } as never);
  };
  const brawl = async (): Promise<number> => {
    const s = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, s, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, s);
    offMap(t.world, s);
    return s;
  };
  const next = (s: number, times = 1): void => {
    for (let i = 0; i < times; i++) fightDo(t.world, s, { do: "next" }, quiet);
  };
  const hit = (s: number, attack: string, extras: string[] = [], by = sam(), at = walter()): DiceRoll => attackWith(t.world, s, { personId: by, targetId: at, attack, extras }, quiet);
  const said = (s: number): string => linesNow(t.world, s).length + t.play.getState(t.world, s).messages.at(-1)!.text;
  const use = (s: number, action: string): DiceRoll => useFeature(t.world, s, { personId: sam(), action }, quiet);

  it("a Grappler hits and grapples at once, once a turn, and strikes whom they hold with Advantage", async () => {
    people("fighter", 5, { 4: { id: "grappler", ability: "str" } });
    const s = await brawl();
    bookDice.d20 = (() => { const n = [15, 2, 2]; return () => n.shift() ?? 10; })();
    const roll = hit(s, "Unarmed Strike", ["own-feat-punch-and-grab"]);
    expect(roll.attack!.hit).toBe(true);
    expect(roll.gives).toMatchObject([{ what: "grappled", personId: walter(), by: sam(), source: "Grapple" }]);
    expect(roll.book).toMatchObject({ type: "damage" });
    const again = hit(s, "Mace");
    expect(again.attack!.mode).toBe("advantage");
    expect(again.attack!.because.join(" ")).toContain("Grappler: Advantage.");
    // The same hold is there for the turn's cost of dragging.
    expect(dragCost({ size: "medium" }, [{ size: "medium" }], true)).toBe(1);
    expect(dragCost({ size: "medium" }, [{ size: "large" }], true)).toBe(2);
    grab(t.world, s, { does: "release", personId: sam(), targetId: walter() }, quiet);
    expect(lastingNow(t.world, s).some((g) => g.what === "grappled")).toBe(false);
  });

  it("a Fighting Style taken with a level counts, beside the one of the class", () => {
    const own = { picks: { style: ["archery"] }, equipment: ["A", "A"] };
    const ac = (feats?: TakenFeats) => made("fighter", 6, feats, own).sheet.vitals!.ac;
    expect(ac({ 6: { id: "defense" } })).toBe(ac() + 1);
    expect(made("fighter", 6, { 6: { id: "archery" } }, own).problems.join(" ")).toContain("They have it already");
    expect(featsOf(made("fighter", 6, { 6: { id: "great-weapon-fighting" } }, own).sheet)).toContain("great-weapon-fighting");
  });

  it("a feat is taken for good, and none can be sent that they do not qualify for", () => {
    people("fighter", 5, { 4: { id: "grappler", ability: "str" } });
    const sheet = sheetOf(t.world, sam());
    const other = (feats: TakenFeats | undefined): Sheet => {
      const { feats: _was, ...rest } = sheet.character!.choices!;
      return { ...sheet, character: { ...sheet.character!, choices: feats ? { ...rest, feats } : rest } };
    };
    expect(() => setSheet(t.world, sam(), other({ 4: { id: "alert" } }))).toThrow("taken for good");
    expect(() => setSheet(t.world, sam(), other(undefined))).toThrow("taken for good");
    expect(() => setSheet(t.world, sam(), other({ 4: { id: "grappler", ability: "str" }, 5: { id: "alert" } }))).toThrow("gives them no feat");
    expect(() => setSheet(t.world, sam(), { ...other({ 4: { id: "savage-attacker" } }), remade: true } as never)).toThrow("They have it already");
    setSheet(t.world, sam(), { ...other({ 4: { id: "alert" } }), remade: true } as never);
    expect(sheetOf(t.world, sam()).character?.choices?.feats).toEqual({ 4: { id: "alert" } });
  });

  it("Combat Prowess makes a miss a hit, and is there again with their next turn", async () => {
    people("fighter", 19, { 19: { id: "boon-of-combat-prowess", ability: "str" } }, {}, { ac: 25 });
    const s = await brawl();
    expect(hit(s, "Mace").attack!.hit).toBe(false);
    const roll = hit(s, "Mace", ["own-feat-peerless-aim"]);
    expect(roll.attack!.hit).toBe(true);
    const spent = () => usesNow(t.world, s, sam())!.state.spent["own-feat-peerless-aim"] ?? 0;
    expect(spent()).toBe(1);
    next(s, 2);
    expect(spent()).toBe(1);
    next(s);
    expect(spent()).toBe(0);
  });

  it("Irresistible Offense goes through Resistance, and a 20 adds the score", async () => {
    people("fighter", 19, { 19: { id: "boon-of-irresistible-offense", ability: "str" } }, {}, { resist: ["Slashing"] });
    const s = await brawl();
    // 1d4 (2) + 3, and nothing halved.
    const plain = hit(s, "Mace");
    expect(plain.book).toMatchObject({ taken: 5 });
    expect(JSON.stringify(plain.book)).toContain("is ignored");
    bookDice.d20 = () => 20;
    // Two dice of 2, 3, and a Strength of 22.
    expect(hit(s, "Mace").book).toMatchObject({ taken: 29 });
  });

  it("Fate is added to a friend's miss, and taken off an enemy's hit", async () => {
    people("fighter", 19, { 19: { id: "boon-of-fate", ability: "str" } }, {}, { ac: 17 });
    const s = await brawl();
    // 10 + 5 is 15 against 17, and 2d4 is 4.
    hit(s, "Mace");
    const offer = mendView(t.world, s).find((o) => o.how.includes("fate"))!;
    expect(offer).toMatchObject({ personId: sam() });
    mendRoll(t.world, s, offer, quiet);
    expect(linesNow(t.world, s).at(-1)).toMatchObject({ mended: { made: true, plus: 4 }, attack: { hit: true } });
    // It is spent until they rest or roll Initiative.
    hit(s, "Mace");
    expect(mendView(t.world, s)).toEqual([]);
  });

  it("Fate taken off an enemy's hit makes it miss", async () => {
    people("fighter", 19, { 19: { id: "boon-of-fate", ability: "str" } });
    const s = await brawl();
    next(s, 2);
    // 10 + 5 is 15 against 12.
    hit(s, "Fists", [], walter(), sarah());
    const offer = mendView(t.world, s).find((o) => o.personId === walter())!;
    expect(offer).toMatchObject({ by: sam() });
    expect(offer.label).toContain("take off 2d4");
    mendRoll(t.world, s, offer, quiet);
    expect(linesNow(t.world, s).at(-1)).toMatchObject({ mended: { made: false, plus: -4, spoils: true }, attack: { hit: false } });
    expect(said(s)).toContain("it misses after all");
  });

  it("Fate reaches 60 feet on a fight's map, and no farther", async () => {
    people("fighter", 19, { 19: { id: "boon-of-fate", ability: "str" } });
    const s = await startStory(t, ["Sarah", "Walter Brask"]);
    fightDo(t.world, s, { do: "start", ground: "open", fighters: [[sam(), "with"], [sarah(), "with"], [walter(), "against"]].map(([personId, side]) => ({ personId, side, surprised: false })) } as never, quiet);
    const stand = (x: number): void => {
      const stands = [{ personId: sam(), x: 1, y: 8 }, { personId: sarah(), x: 2, y: 8 }, { personId: walter(), x, y: 8 }].map((p) => ({ ...p, size: "medium" as const }));
      t.world.addMessage({ storyId: s, sceneId: t.world.currentScene(s)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } } });
    };
    const fate = (who: number, spoils: boolean): string[] => mendersNow(t.world, s, who, { spoils }).map((m) => m.id).filter((id) => id.includes("fate"));
    stand(13);
    expect(fate(walter(), true)).toHaveLength(1);
    expect(fate(sarah(), false)).toHaveLength(1);
    stand(14);
    expect(fate(walter(), true)).toEqual([]);
    expect(fate(sarah(), false)).toHaveLength(1);
  });

  it("Spell Recall keeps the slot when the d4 shows its level", async () => {
    const casting = { ability: "int", level: 19, slots: [4, 3], pact: null, dc: 15, attack: 7, spells: [{ name: "Magic Missile", per: 0, asLevel: 0 }] };
    people("wizard", 19, { 19: { id: "boon-of-spell-recall", ability: "int" } }, { casting });
    const s = await brawl();
    const cast = (slot: number) => castSpell(t.world, s, { personId: sam(), spell: "Magic Missile", targets: [walter()], slot }, quiet);
    const kept_ = cast(2);
    expect(kept_.cast).toMatchObject({ recalled: true, slot: 2 });
    expect(kept_.spends?.costs).not.toContain("slot");
    next(s, 3);
    expect(cast(1).cast?.recalled).toBeUndefined();
  });

  it("Dimensional Travel is for right after an action", async () => {
    people("fighter", 19, { 19: { id: "boon-of-dimensional-travel", ability: "str" } });
    const s = await brawl();
    expect(() => use(s, "own-feat-blink-steps")).toThrow("right after they take the Attack action");
    hit(s, "Mace");
    use(s, "own-feat-blink-steps");
    expect(() => use(s, "own-feat-blink-steps")).toThrow();
  });

  it("the Night Spirit hides them until they do something, and guards them in the dark", async () => {
    people("fighter", 19, { 19: { id: "boon-of-the-night-spirit", ability: "str" } });
    const s = await brawl();
    expect(() => use(s, "own-feat-merge-with-shadows")).toThrow();
    use(s, "own-feat-into-the-dark");
    expect(vitalsNow(t.world, s, sam()).resist).toContain("Fire");
    expect(vitalsNow(t.world, s, sam()).resist).not.toContain("Radiant");
    use(s, "own-feat-merge-with-shadows");
    const unseen = () => lastingNow(t.world, s).some((g) => g.what === "invisible" && g.personId === sam());
    expect(unseen()).toBe(true);
    expect(turnLeftNow(t.world, s, sam())!.left.bonus).toBe(false);
    expect(hit(s, "Mace").attack!.mode).toBe("advantage");
    expect(unseen()).toBe(false);
  });

  it("Truesight is on the sheet as it is played, and never saved into it", async () => {
    people("fighter", 19, { 19: { id: "boon-of-truesight", ability: "str" } });
    const s = await brawl();
    expect(sheetIn(t.world, s, sam()).features).toContain("true-senses");
    expect(usesView(t.world, s).length).toBeGreaterThan(0);
    expect(resourcesOf(classStateOf(sheetIn(t.world, s, sam()))!).some((r) => r.id.includes("peerless"))).toBe(false);
  });
});

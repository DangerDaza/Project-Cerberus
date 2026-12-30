// What a world's own feat has someone choose besides a skill or a tool: Expertise, spells, damage types, the mastery of a
// weapon; and the saving throw it gives (docs/rulebook.md R189). The feats here are made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bornWith } from "../../src/shared/rulebook-born.ts";
import { characterOf } from "../../src/shared/rulebook-levels.ts";
import { askedOf, type Feats } from "../../src/shared/rulebook-feats.ts";
import type { TakenFeats } from "../../src/shared/rulebook-featlist.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import { masteryOf } from "../../src/shared/rulebook-mastery.ts";
import { SKILLS, TOOLS, type Sheet } from "../../src/shared/rulebook-play.ts";
import { featFile, readOwnFeat } from "../../src/shared/rulebook-own-feat.ts";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { rollLean } from "../../src/server/rulebook/lean.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { importFeats } from "../../src/server/rulebook/ownfeats.ts";
import { usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { askingFeats } from "../helpers/feats.ts";

const book = srd();
const spells = book.ofKind("spell") as SpellEntry[];
const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells, feats: askingFeats };
const cls = (id: string): ClassEntry => (book.ofKind("class") as ClassEntry[]).find((c) => c.id === `class:${id}`)!;
const criminal = (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Criminal")!;
const orc = (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === "Orc")!;
const make = (id: string, level: number, feats: TakenFeats, answers?: Feats) => {
  const choices = { ...startChoices(makerPlan(cls(id), level, criminal, orc, tables)), feats };
  const m = makeCharacter(cls(id), level, criminal, orc, choices, tables, { full: true });
  const character = { ...characterOf(cls(id), level, criminal, orc, choices), ...(answers ? { feats: answers } : {}) };
  return { ...m, sheet: { ...m.sheet, character } as Sheet };
};
const asked = (sheet: Sheet, level: number) => askedOf({ ...sheet.character!, ownFeats: askingFeats }, "orc", `level-${level}`, { spells, trades: [...SKILLS, ...TOOLS], has: [...sheet.skills, ...sheet.tools], expert: sheet.expertise });
const own = (id: string): `own-feat:${string}` => `own-feat:${id}`;

it("is refused where it could not be asked", () => {
  const knot = askingFeats.find((f) => f.id === "knot-tier")!;
  expect(readOwnFeat({ ...knot, kind: "origin" }).error).toContain("taken with a level");
  expect(readOwnFeat({ ...knot, lacking: true }).error).toContain("raises no score");
  expect(readOwnFeat({ ...knot, features: [knot.features[0], knot.features[0]] }).error).toBeDefined();
});

it("asks for what it gives, and an answer of one is kept as a list", () => {
  const history = make("fighter", 4, { 4: { id: own("clock-mender") } }).sheet;
  expect(asked(history, 4)[0]).toMatchObject({ id: "trained", count: 1, options: [{ id: "history" }, { id: "nature" }] });
  expect(bornWith(undefined, { id: "trained", count: 1 }, ["history"])).toEqual({ trained: ["history"] });
  const knot = make("fighter", 4, { 4: { id: own("knot-tier") } }).sheet;
  const [skill, expert] = asked(knot, 4);
  expect(skill!.options.some((o) => knot.skills.includes(o.id as never))).toBe(false);
  expect(expert!.options.map((o) => o.id)).toEqual(SKILLS.map((s) => s.id).filter((s) => knot.skills.includes(s)));
  const listener = asked(make("wizard", 5, { 4: { id: own("well-listener"), ability: "int" } }).sheet, 4);
  // As many as the Proficiency Bonus of level 5.
  expect(listener).toMatchObject([{ id: "learned", count: 3 }]);
  expect(listener[0]!.options.every((o) => { const s = spells.find((x) => x.name === o.id)!; return s.level === 1 && s.school === "Divination"; })).toBe(true);
});

it("raises only a score whose saving throw their class does not give", () => {
  expect(make("fighter", 4, { 4: { id: own("iron-nerve"), ability: "con" } }).problems.join(" ")).toContain("proficient in Constitution saving throws");
  expect(make("fighter", 4, { 4: { id: own("iron-nerve"), ability: "wis" } }).problems.join(" ")).not.toContain("saving throws");
});

describe("on a sheet", () => {
  let t: TestApp;
  const dice = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    importFeats(t.world, askingFeats.map((f) => ({ name: `${f.id}.json`, text: featFile(f) })));
  });
  afterEach(() => {
    Object.assign(bookDice, dice);
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");
  const put = (id: string, level: number, feats: TakenFeats, answers?: Feats, more: Partial<Sheet> = {}): Sheet => {
    setSheet(t.world, sam(), { ...make(id, level, feats, answers).sheet, ...more, remade: true });
    return sheetOf(t.world, sam());
  };

  it("gives Expertise in a skill they had, and proficiency in one they had not", () => {
    const had = { skills: ["history"] as never, expertise: [] };
    expect(put("fighter", 4, { 4: { id: own("clock-mender") } }, { "level-4": { trained: ["history"] } }, had).expertise).toEqual(["history"]);
    const fresh = put("fighter", 4, { 4: { id: own("clock-mender") } }, { "level-4": { trained: ["nature"] } }, had);
    expect([fresh.skills, fresh.expertise]).toEqual([["history", "nature"], []]);
    const knot = put("fighter", 4, { 4: { id: own("knot-tier") } }, { "level-4": { trained: ["arcana"], expert: ["arcana"] } }, had);
    expect([knot.skills, knot.expertise]).toEqual([["arcana", "history"], ["arcana"]]);
    // None for a skill they lack.
    expect(put("fighter", 4, { 4: { id: own("knot-tier") } }, { "level-4": { expert: ["stealth"] } }, had).expertise).toEqual([]);
    const all = put("fighter", 19, { 19: { id: own("boon-of-the-almanac"), ability: "int" } }, { "level-19": { expert: ["stealth"] } }, had);
    expect(all.skills).toHaveLength(SKILLS.length);
    expect(all.expertise).toEqual(["stealth"]);
    expect(put("fighter", 4, { 4: { id: own("iron-nerve"), ability: "wis" } }).saves).toEqual(["str", "con", "wis"]);
  });

  it("does not let them choose Expertise again", () => {
    put("fighter", 4, { 4: { id: own("knot-tier") } }, { "level-4": { trained: ["arcana"], expert: ["arcana"] } });
    const other = make("fighter", 4, { 4: { id: own("knot-tier") } }, { "level-4": { trained: ["arcana"], expert: ["athletics"] } }).sheet;
    expect(() => setSheet(t.world, sam(), other)).toThrow("Expertise was chosen once");
  });

  it("gives its spells, cast by the score raised, once without a slot", () => {
    const sheet = put("fighter", 4, { 4: { id: own("well-listener"), ability: "wis" } }, { "level-4": { learned: ["Detect Magic", "Identify", "Speak with Animals"] } });
    // Two at level 4, and the one that is given.
    expect(sheet.casting!.spells.map((s) => [s.name, s.free, s.ability])).toEqual([["Detect Thoughts", 1, "wis"], ["Detect Magic", 1, "wis"], ["Identify", 1, "wis"]]);
  });

  it("passes Resistance to its type by with spells, and counts a 1 as a 2", async () => {
    const casting = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Fire Bolt", per: 0, asLevel: 0 }] };
    put("wizard", 5, { 4: { id: own("frost-friend") } }, { "level-4": { types: ["Fire"] } }, { casting } as never);
    const walter = personId(t.world, "Walter Brask");
    setSheet(t.world, walter, { vitals: { hpMax: 100, ac: 5, speed: 30, initiative: 0, resist: ["Fire"], immune: [], vulnerable: [], deathSaves: true } } as never);
    const story = await startStory(t, ["Walter Brask"]);
    bookDice.d20 = () => 15;
    const faces = [1, 6];
    bookDice.die = () => faces.shift() ?? 4;
    const r = castSpell(t.world, story, { personId: sam(), spell: "Fire Bolt", targets: [walter] }, { writing: false }).cast!.results[0]!;
    expect(r.damage[0]!.dice).toEqual([2, 6]);
    expect(r.book).toMatchObject({ taken: 8 });
  });

  it("resists the types that were chosen, and those can change", () => {
    expect(put("fighter", 4, { 4: { id: own("lime-coat") } }, { "level-4": { types: ["Acid", "Cold"] } }).vitals!.resist).toEqual(["Acid", "Cold"]);
    setSheet(t.world, sam(), make("fighter", 4, { 4: { id: own("lime-coat") } }, { "level-4": { types: ["Acid", "Fire"] } }).sheet);
    expect(sheetOf(t.world, sam()).vitals!.resist).toEqual(["Acid", "Fire"]);
  });

  it("uses the mastery of the weapon chosen, and is proficient with Martial weapons", () => {
    const attack = { name: "Quarterstaff", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Bludgeoning" }], rider: "" };
    const sheet = put("wizard", 4, { 4: { id: own("stave-hand") } }, { "level-4": { weapons: ["Quarterstaff"] } }, { attacks: [attack] } as never);
    expect(masteryOf(sheet, sheet.attacks!.find((a) => a.name === "Quarterstaff")!)).toBe("Topple");
    expect(masteryOf(sheet, { name: "Mace", rider: "" })).toBeUndefined();
  });

  it("is used only behind a Shield", async () => {
    put("fighter", 4, { 4: { id: own("gate-keeper") } }, undefined, { worn: { armor: "", shield: false } });
    const story = await startStory(t, []);
    const gate = () => usesView(t.world, story).find((u) => u.personId === sam())?.actions.find((a) => a.id === "own-feat-gate");
    expect(gate()).toBeUndefined();
    put("fighter", 4, { 4: { id: own("gate-keeper") } }, undefined, { worn: { armor: "", shield: true } });
    expect(gate()).toBeDefined();
  });

  it("leans the four rolls a feat can say something of", async () => {
    const quiet = { writing: false };
    put("fighter", 4, { 4: { id: own("burr-coat") } });
    const [walter, sarah] = [personId(t.world, "Walter Brask"), personId(t.world, "Sarah")];
    const someone = (more: object = {}) => ({ vitals: { hpMax: 100, ac: 5, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true }, attacks: [{ name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 3, kind: "Bludgeoning" }], rider: "" }], ...more }) as never;
    const casting = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Bless", per: 0, asLevel: 0 }] };
    setSheet(t.world, walter, someone({ casting }));
    setSheet(t.world, sarah, someone());
    const story = await startStory(t, ["Walter Brask", "Sarah"]);
    const stealth = { kind: "check", ability: "dex", skill: "stealth" } as const;
    expect(rollLean(t.world, story, sam(), stealth).better).toEqual([]);
    bookDice.d20 = () => 12;
    bookDice.die = () => 2;
    fightDo(t.world, story, { do: "start", fighters: [{ personId: sam(), side: "with" }, { personId: sarah, side: "against" }, { personId: walter, side: "against" }] }, quiet);
    expect(rollLean(t.world, story, sam(), stealth).better).toEqual(["Burr Coat: Advantage."]);
    const till = (id: number): void => { for (let i = 0; i < 4 && fightNow(t.world, story)!.turn !== id; i++) fightDo(t.world, story, { do: "next" }, quiet); };
    till(walter);
    castSpell(t.world, story, { personId: walter, spell: "Bless", targets: [walter] }, quiet);
    till(sam());
    const held = attackWith(t.world, story, { personId: sam(), targetId: walter, attack: "Unarmed Strike" }, quiet).held!;
    expect(held).toMatchObject({ mode: "disadvantage", because: expect.arrayContaining(["Burr Coat: Disadvantage."]) });
    // Who runs from two is struck at by each: the one with the feat is hard to catch.
    const run = attackWith(t.world, story, { personId: sarah, targetId: sam(), attack: "Fists" }, { ...quiet, chance: "An Opportunity Attack." });
    expect(run.attack).toMatchObject({ mode: "disadvantage" });
    fightDo(t.world, story, { do: "end" }, quiet);
    changeHitPoints(t.world, story, { action: "damage", personId: sam(), amount: 1, kind: "Fire" }, quiet);
    while (standingIn(t.world, story, sam()).standing.state === "up") changeHitPoints(t.world, story, { action: "damage", personId: sam(), amount: standingIn(t.world, story, sam()).standing.hp, kind: "Fire" }, quiet);
    const faces = [3, 15];
    bookDice.d20 = () => faces.shift() ?? 1;
    expect(changeHitPoints(t.world, story, { action: "death-save", personId: sam() }, quiet).book).toMatchObject({ rolled: 15, better: "Burr Coat" });
  });
});

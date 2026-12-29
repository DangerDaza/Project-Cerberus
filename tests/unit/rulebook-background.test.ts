// The backgrounds a world has of its own: read from a file, offered like the book's, and their feats played
// (docs/rulebook.md R110). Every background here is made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attacksOf } from "../../src/shared/rulebook-attack.ts";
import { backgroundEntry, backgroundFile, backgroundsIn, readBackground, readBackgroundFile, type OwnBackground } from "../../src/shared/rulebook-background.ts";
import { featuresAt } from "../../src/shared/rulebook-classes.ts";
import { askedOf, featTitle, takenBeside } from "../../src/shared/rulebook-feats.ts";
import { characterOf, grownChoices, levelUp } from "../../src/shared/rulebook-levels.ts";
import { makerPlan, makeCharacter, startChoices } from "../../src/shared/rulebook-maker.ts";
import { featsOf } from "../../src/shared/rulebook-hits.ts";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { importBackgrounds, ownBackgrounds, removeBackground } from "../../src/server/rulebook/backgrounds.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { inspired } from "../../src/server/rulebook/dice.ts";
import { hitDiceSpentIn, standingIn } from "../../src/server/rulebook/full.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, keptSheet, setSetting, setSheet, sheetOf, worldView } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { sheetLines } from "../../src/server/rulebook/told.ts";
import { usesNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { bellringer, lamplighter, mapInker, pikeRow, reedWitch } from "../helpers/background.ts";

const all = [lamplighter, bellringer, mapInker, reedWitch, pikeRow];
const files = all.map((b) => ({ name: b.name, text: backgroundFile(b) }));
const book = srd();
const ofKind = <T>(kind: string): T[] => book.ofKind(kind as never) as unknown as T[];
const makerBook = { armor: ofKind<ArmorEntry>("armor"), weapons: ofKind<WeaponEntry>("weapon"), spells: ofKind<SpellEntry>("spell") };
const cls = (id: string): ClassEntry => ofKind<ClassEntry>("class").find((c) => c.id === `class:${id}`)!;
const spells = makerBook.spells;
const trades = [{ id: "arcana", name: "Arcana" }, { id: "history", name: "History" }, { id: "lute", name: "Lute" }];

const wrong = (change: (b: OwnBackground & { feat: { features: any[] } }) => void): string => {
  const b = structuredClone(lamplighter) as never as OwnBackground & { feat: { features: any[] } };
  change(b);
  return readBackground(b).error ?? "nothing was said";
};

describe("a file", () => {
  it("comes back as it went in", () => {
    for (const b of all) expect(readBackgroundFile(backgroundFile(b))).toEqual({ background: b });
  });
  it("is refused with a sentence that says where", () => {
    expect(readBackgroundFile("{}").error).toContain("not a Cerberus background");
    expect(readBackgroundFile("no").error).toContain("could not be read");
    expect(readBackgroundFile('{"kind":"cerberus-background","format":2}').error).toContain("newer Cerberus");
    expect(wrong((b) => (b.abilities = ["str", "str", "con"]))).toContain("three different abilities");
    expect(wrong((b) => (b.skills = ["history"]))).toContain("two different skills");
    expect(wrong((b) => (b.tool = { group: "other" }))).not.toBe("nothing was said");
    expect(wrong((b) => (b.equipment.things = ["Rope, Tent"]))).toContain("more than one thing");
    expect(wrong((b) => (b.equipment.things = ["12 GP"]))).toContain("gold");
    expect(wrong((b) => (b.feat = { book: "alert", list: "druid" } as never))).toContain("only Magic Initiate");
    expect(wrong((b) => (b.feat.features[0].gives.ac = 1))).not.toBe("nothing was said");
    expect(wrong((b) => (b.feat.features[0].gives.masteries = 2))).toContain('"masteries" is not something');
    expect(wrong((b) => (b.feat.features[5].counts[0].id = "luck"))).toContain('begins with "feat-"');
    expect(wrong((b) => (b.feat.features[5].uses[0].cost.id = "feat-none"))).toContain("feat-none");
    expect(wrong((b) => (b.feat.features[1].gives.skills = { count: 1 }))).toContain("once");
    expect(wrong((b) => (b.feat.features[3].uses[0].does = "temp"))).toContain("to heal");
    expect(wrong((b) => (b.feat.features[4].uses[0].does = "heal"))).not.toBe("nothing was said");
    expect(wrong((b) => ((b as unknown as Record<string, unknown>).run = "x"))).not.toBe("nothing was said");
  });
});

describe("beside the book's", () => {
  it("is read by the steps as the book's own are", () => {
    const list = backgroundsIn(ofKind<BackgroundEntry>("background"), all);
    expect(list).toHaveLength(9);
    const entry = backgroundEntry(lamplighter);
    expect(entry).toMatchObject({ id: "own-background:lamplighter", feat: "Steady Flame", about: "They lit the quay every dusk." });
    const plan = makerPlan(cls("fighter"), 1, entry, null, makerBook);
    expect(plan.raises).toEqual(["str", "con", "cha"]);
    expect(plan.tools.find((t) => t.from === "background")).toMatchObject({ count: 1, among: ["dice", "dragonchess", "playing-cards", "three-dragon-ante"] });
    const kit = plan.equipment.find((e) => e.from === "background")!.options;
    expect(kit.map((o) => [o.items, o.gold])).toEqual([[["Spear", "3 Candles"], 7], [[], 40]]);
    expect(kit[0]!.gear.weapons[0]!.weapon.name).toBe("Spear");
    const { sheet, left } = makeCharacter(cls("fighter"), 1, backgroundEntry(bellringer), null, startChoices(makerPlan(cls("fighter"), 1, backgroundEntry(bellringer), null, makerBook)), makerBook, { full: true });
    expect(sheet.skills).toEqual(expect.arrayContaining(["history", "survival"]));
    expect(sheet.tools).toContain("smiths-tools");
    expect(sheet.vitals!.initiative).toBe(Math.floor((sheet.scores.dex - 10) / 2) + 2);
    expect(left.join(" ")).toContain("Alert");
  });

  it("asks what its feat asks", () => {
    const of = (b: OwnBackground) => characterOf(cls("fighter"), 1, backgroundEntry(b), null, null);
    const asks = (b: OwnBackground, has: string[] = []) => askedOf(of(b), undefined, "background", { spells, trades, has });
    expect(asks(mapInker, ["history"]).map((a) => [a.id, a.count, a.options.map((o) => o.id)])).toEqual([["trained", 3, ["arcana", "lute"]]]);
    expect(asks(reedWitch).map((a) => a.id)).toEqual(["spells", "spell", "ability"]);
    expect(asks(reedWitch)[0]!.options.map((o) => o.name)).toContain("Druidcraft");
    expect(asks(lamplighter, ["drum"]).map((a) => [a.id, a.label, a.count, a.options.map((o) => o.name)])).toEqual([["trained", "Evening Songs: 2 tools", 2, ["Flute", "Lute"]]]);
    expect(asks(bellringer)).toEqual([]);
    expect(featTitle(of(lamplighter), "background", "Lamplighter")).toBe("Steady Flame, from being a Lamplighter");
    expect(featTitle(of(mapInker), "background", "Map Inker")).toBe("Skilled, from being a Map Inker");
    expect(takenBeside(of(bellringer), "human", "species").feats).toEqual(["alert"]);
    expect(takenBeside(of(reedWitch), "human", "species").lists).toEqual(["druid"]);
    expect(featsOf({ character: of(pikeRow) })).toEqual(["savage-attacker"]);
    expect(featuresAt("class:fighter", 1, false, undefined, "features" in lamplighter.feat ? lamplighter.feat.features : []).map((f) => f.name)).toEqual(expect.arrayContaining(["Second Wind", "Fortune"]));
  });
});

describe("in a story", () => {
  let t: TestApp;
  let faces: number[] = [];
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    faces = [];
    bookDice.d20 = () => 15;
    bookDice.die = () => faces.shift() ?? 4;
    setSetting(t.world, { mode: "full" });
    importBackgrounds(t.world, files);
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, die = 8) => ({ hpMax, ac: 10, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 3, die } });
  const as = (id: number, ground: string | null, more: object = {}, trained?: string[], of = "fighter"): void => {
    setSheet(t.world, id, { scores: { str: 16, dex: 12, con: 12, int: 10, wis: 10, cha: 14 }, proficiency: 2, saves: ["str"], tools: ["smiths-tools"], vitals: vitals(20), character: { cls: `class:${of}`, level: 3, species: null, background: ground && `own-background:${ground}`, choices: null, ...(trained ? { feats: { background: { trained } } } : {}) }, remade: true, ...more } as never);
  };
  const story = async (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  const use = (s: number, action: string, more: object = {}): DiceRoll => useFeature(t.world, s, { personId: sam(), action: `own-${action}`, ...more }, { writing: false });
  const why = (s: number, action: string): string => usesView(t.world, s).find((u) => u.personId === sam())!.actions.find((a) => a.id === `own-${action}`)!.why;
  const last = (s: number): string => t.world.listMessages(s).at(-1)!.text;

  it("keeps a world's list, replaces one by its id, and takes one out", () => {
    expect(worldView(t.world).backgrounds.map((b) => b.name)).toEqual(["Bellringer", "Lamplighter", "Map Inker", "Pike Row", "Reed Witch"]);
    expect(importBackgrounds(t.world, [{ name: "a", text: backgroundFile({ ...bellringer, name: "Bell Ringer" }) }])).toEqual({ added: [], replaced: ["Bell Ringer"] });
    expect(() => importBackgrounds(t.world, [files[0]!, { name: "bad.json", text: "{}" }])).toThrow("bad.json");
    as(sam(), "bellringer");
    expect(keptSheet(t.world, sam()).character!.ground!.name).toBe("Bell Ringer");
    removeBackground(t.world, "bellringer");
    expect(ownBackgrounds(t.world)).toHaveLength(4);
    expect(keptSheet(t.world, sam()).character).toMatchObject({ background: "own-background:bellringer" });
    expect(keptSheet(t.world, sam()).character!.ground).toBeUndefined();
  });

  it("puts what the feat gives on the sheet as it is played, and never on the one that is kept", async () => {
    as(sam(), "lamplighter", {}, ["lute", "drum", "flute", "arcana"]);
    const sheet = sheetOf(t.world, sam());
    expect(sheet.vitals).toMatchObject({ hpMax: 29, speed: 35, initiative: 1, resist: ["Cold"] });
    expect(sheet.saves).toEqual(["str", "wis"]);
    expect(sheet.tools).toEqual(expect.arrayContaining(["lute", "drum", "smiths-tools"]));
    expect(sheet.tools).not.toContain("flute");
    expect(attacksOf(sheet).map((a) => [a.name, a.bonus, a.damage[0]!.sides, a.damage[0]!.plus])).toEqual([["Lamp pole", 5, 4, 3], ["Unarmed Strike", 5, 6, 3]]);
    expect(keptSheet(t.world, sam()).vitals!.hpMax).toBe(20);
    expect(sheetLines(t.world, await story())).toContain("a Lamplighter by background. This one is let in at every tavern on the quay.");
    // A Monk keeps the better of the two, armour or none.
    as(sam(), "lamplighter", { attacks: [{ name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Bludgeoning" }], rider: "" }], worn: { armor: "", shield: false } }, [], "monk");
    expect(attacksOf(sheetOf(t.world, sam())).find((a) => a.name === "Unarmed Strike")!.damage[0]!.sides).toBe(8);
    as(sam(), "map-inker", {}, ["arcana", "lute"]);
    expect(sheetOf(t.world, sam()).skills).toContain("arcana");
    setSetting(t.world, { mode: "light" });
    as(sam(), "lamplighter", {}, ["lute"]);
    expect(sheetOf(t.world, sam()).tools).toContain("lute");
  });

  it("heals with one of the other's own Hit Point Dice, throws a 1 again, and wears the jar out", async () => {
    as(sam(), "lamplighter");
    as(sarah(), null, { vitals: vitals(30, 10) });
    as(walter(), null);
    const s = await story();
    attackWith(t.world, s, { personId: walter(), targetId: sarah(), attack: "Unarmed Strike" }, { writing: false });
    setGoods(t.world, sam(), "Rope");
    expect(why(s, "feat-salve")).toBe("They carry no Salve Jar.");
    setGoods(t.world, sam(), "Salve Jar\nRope");
    faces = [1, 6];
    const roll = use(s, "feat-salve", { target: sarah() });
    expect(roll.use).toMatchObject({ dice: [6], sides: 10, plus: 2, total: 8, hitDieOf: sarah(), kit: "Salve Jar" });
    expect(roll.use!.notes.join(" ")).toContain("a 1 was thrown again");
    expect([hitDiceSpentIn(t.world, s, sarah()), hitDiceSpentIn(t.world, s, sam())]).toEqual([1, 0]);
    expect(standingIn(t.world, s, sarah()).standing.hp).toBe(30);
    expect(goodsOf(t.world, sam()).things).toHaveLength(2);
    use(s, "feat-salve", { target: sarah() });
    expect(last(s)).toContain("That was the last of the Salve Jar.");
    expect(goodsOf(t.world, sam()).things.map((x) => x.name)).toEqual(["Rope"]);
    setGoods(t.world, sam(), "2 Salve Jar");
    use(s, "feat-salve", { target: sarah() });
    expect(() => use(s, "feat-salve", { target: sarah() })).toThrow("no Hit Point Die left");
    takeRest(t.world, s, { kind: "long", people: [{ personId: sarah() }] }, { writing: false });
    expect(hitDiceSpentIn(t.world, s, sarah())).toBe(0);
  });

  it("throws a 1 again on an Unarmed Strike and on a spell's healing, once", async () => {
    as(sam(), "lamplighter", { casting: { ability: "wis", level: 3, slots: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Cure Wounds", per: 0, asLevel: 0 }] } }, [], "cleric");
    as(walter(), null, { vitals: vitals(60) });
    const s = await story();
    faces = [1, 1];
    const hit = attackWith(t.world, s, { personId: sam(), targetId: walter(), attack: "Unarmed Strike" }, { writing: false }).attack!;
    expect(hit.damage[0]!.dice).toEqual([1]);
    faces = [1, 5, 3];
    const cast = castSpell(t.world, s, { personId: sam(), spell: "Cure Wounds", how: "slot", slot: 1, targets: [walter()] }, { writing: false }).cast!;
    expect(cast.results[0]!.book).toMatchObject({ type: "heal", amount: 8 });
    // Not on any other attack.
    faces = [1, 6];
    expect(attackWith(t.world, s, { personId: sam(), targetId: walter(), attack: "Lamp pole" }, { writing: false }).attack!.damage[0]!.dice).toEqual([1]);
  });

  it("gives heart as a rest ends, to as many as the feature allows, who have none", async () => {
    as(sam(), "lamplighter", {}, ["lute", "drum"]);
    as(sarah(), null);
    const s = await story();
    const rest = (kind: string, people = [sam(), sarah(), walter()]): DiceRoll => takeRest(t.world, s, { kind, people: people.map((personId) => ({ personId })) }, { writing: false });
    expect(inspired(t.world, s, sarah())).toBe(false);
    // Walter has no class, so no sheet of his counts it.
    expect(rest("short").rest!.results.map((r) => r.heart?.who)).toEqual([undefined, "Sam Calloway", undefined]);
    expect(last(s)).toContain("Sam Calloway plays for Sarah");
    expect(inspired(t.world, s, sarah())).toBe(true);
    expect(inspired(t.world, s, sam())).toBe(false);
    expect(usesNow(t.world, s, sarah())!.resources.find((r) => r.id === "heroic-inspiration")!.max).toBe(1);
    // One who has it is given no second, and a rest without the player gives none and takes none away.
    expect(rest("long").rest!.results.some((r) => r.heart)).toBe(false);
    hoursLater(t, s);
    rest("long", [sarah()]);
    expect(inspired(t.world, s, sarah())).toBe(true);
    // With what they carry written down, the instrument has to be there.
    setGoods(t.world, sam(), "Rope");
    as(walter(), null);
    expect(rest("short").rest!.results.some((r) => r.heart)).toBe(false);
    setGoods(t.world, sam(), "Lute");
    expect(rest("short").rest!.results.map((r) => !!r.heart)).toEqual([false, false, true]);
  });

  it("makes a thing that falls apart with the next Long Rest", async () => {
    as(sam(), "lamplighter", {}, ["drum"]);
    const s = await story();
    setGoods(t.world, sam(), "Rope");
    expect(why(s, "feat-make")).toContain("no tool with them");
    setGoods(t.world, sam(), "Rope\nSmith's Tools");
    expect(() => use(s, "feat-make", { choice: "lute-0" })).toThrow("Say what they make");
    use(s, "feat-make", { choice: "smiths-tools-0" });
    expect(last(s)).toContain("makes something: Bucket.");
    expect(goodsOf(t.world, sam()).things.map((x) => x.name)).toContain("Bucket");
    expect(why(s, "feat-make")).not.toBe("");
    // Taken back, it was never made.
    t.play.undo(t.world, s);
    expect(goodsOf(t.world, sam()).things.map((x) => x.name)).not.toContain("Bucket");
    use(s, "feat-make", { choice: "smiths-tools-0" });
    takeRest(t.world, s, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(goodsOf(t.world, sam()).things.map((x) => x.name)).toContain("Bucket");
    takeRest(t.world, s, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(last(s)).toContain("falls apart: Bucket");
    expect(goodsOf(t.world, sam()).things.map((x) => x.name)).not.toContain("Bucket");
    expect(why(s, "feat-make")).toBe("");
  });

  it("has the very tool they chose in their starting equipment, and keeps it all through a new level", () => {
    const own = { ...lamplighter, equipment: { ...lamplighter.equipment, things: ["Gaming Set (same as above)", "Rope"] } };
    importBackgrounds(t.world, [{ name: "a", text: backgroundFile(own) }]);
    const background = backgroundEntry(own);
    const fighter = cls("fighter");
    const plan = makerPlan(fighter, 1, background, null, makerBook);
    const choices = { ...startChoices(plan), tools: [["dragonchess" as const]], equipment: plan.equipment.map((e) => e.options[0]!.key) };
    const { sheet } = makeCharacter(fighter, 1, background, null, choices, makerBook, { full: true });
    setSheet(t.world, sam(), { ...sheet, character: characterOf(fighter, 1, { id: background.id }, null, choices), remade: true } as never);
    expect(goodsOf(t.world, sam()).things.map((x) => x.name)).toEqual(expect.arrayContaining(["Dragonchess", "Rope"]));
    const before = keptSheet(t.world, sam());
    const played = sheetOf(t.world, sam()).vitals!.hpMax;
    expect(played).toBe(before.vitals!.hpMax + 3);
    const up = levelUp(before, { cls: fighter, background, species: null, book: makerBook }, grownChoices(choices, makerPlan(fighter, 2, background, null, makerBook)), { full: true });
    setSheet(t.world, sam(), up.sheet as never);
    const con = Math.floor((sheet.scores.con - 10) / 2);
    expect(sheetOf(t.world, sam()).vitals!.hpMax).toBe(played + 6 + con + 3);
    expect(keptSheet(t.world, sam()).character).toMatchObject({ level: 2, background: "own-background:lamplighter" });
  });

  it("counts what a feat counts, and plays it on the next roll", async () => {
    as(sam(), "lamplighter");
    as(walter(), null, { vitals: vitals(60) });
    const s = await story();
    use(s, "feat-wish");
    const roll = attackWith(t.world, s, { personId: sam(), targetId: walter(), attack: "Lamp pole" }, { writing: false }).attack!;
    expect(roll.mode).toBe("advantage");
    expect(attackWith(t.world, s, { personId: sam(), targetId: walter(), attack: "Lamp pole" }, { writing: false }).attack!.mode).toBe("normal");
    use(s, "feat-wish");
    expect(why(s, "feat-wish")).not.toBe("");
  });
});

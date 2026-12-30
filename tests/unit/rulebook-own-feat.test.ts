// The feats a world has of its own: read from a file, offered wherever a feat is chosen, and played (docs/rulebook.md R189).
// Every feat here is made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { trainingOf } from "../../src/shared/rulebook-armor.ts";
import type { Born } from "../../src/shared/rulebook-born.ts";
import { featEntry, featFeatures, featOptions, featWhy, readTaken, type FeatHolder, type TakenFeats } from "../../src/shared/rulebook-featlist.ts";
import { askedOf, featsAsking, ownOrigins, takenBeside, type Feats } from "../../src/shared/rulebook-feats.ts";
import { bornAsks, readBorn } from "../../src/shared/rulebook-born.ts";
import { characterOf } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import { featFile, ownFeatFeatures, readFeatFile, readOwnFeat, type OwnFeat } from "../../src/shared/rulebook-own-feat.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, keptSheet, setSetting, setSheet, sheetOf, worldView } from "../../src/server/rulebook/light.ts";
import { importFeats, ownFeats, removeFeat } from "../../src/server/rulebook/ownfeats.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { boonOfTheTide, gongStriker, kiteRunner, ownFeatsAll, plateWearer, stoneStance } from "../helpers/feats.ts";

const book = srd();
const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[], feats: ownFeatsAll };
const cls = (id: string): ClassEntry => (book.ofKind("class") as ClassEntry[]).find((c) => c.id === `class:${id}`)!;
const soldier = (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Soldier")!;
const kinds = book.ofKind("species") as SpeciesEntry[];
const orc = kinds.find((s) => s.name === "Orc")!;
const human = kinds.find((s) => s.name === "Human")!;
const files = ownFeatsAll.map((f) => ({ name: `${f.id}.json`, text: featFile(f) }));

const wrong = (change: (f: any) => void): string => {
  const f = structuredClone(gongStriker) as any;
  change(f);
  return readOwnFeat(f).error ?? "nothing was said";
};

const made = (id: string, level: number, feats: TakenFeats | undefined, more: Partial<MakerChoices> = {}, species = orc, rest: { born?: Born; feats?: Feats } = {}) => {
  const choices: MakerChoices = { ...startChoices(makerPlan(cls(id), level, soldier, species, tables)), ...(feats ? { feats } : {}), ...more };
  const character = { ...characterOf(cls(id), level, soldier, species, choices), ...rest };
  const m = makeCharacter(cls(id), level, soldier, species, choices, tables, { full: true });
  return { ...m, sheet: { ...m.sheet, character } as Sheet };
};

describe("a file", () => {
  it("comes back as it went in", () => {
    for (const f of ownFeatsAll) expect(readFeatFile(featFile(f))).toEqual({ feat: f });
  });
  it("is refused with a sentence that says where", () => {
    expect(readFeatFile("{}").error).toContain("not a Cerberus feat");
    expect(readFeatFile("no").error).toContain("could not be read");
    expect(readFeatFile('{"kind":"cerberus-feat","format":2}').error).toContain("newer Cerberus");
    expect(wrong((f) => (f.kind = "epic"))).toContain("should be one of");
    expect(wrong((f) => delete f.raises)).toContain("raises none");
    expect(wrong((f) => (f.kind = "origin"))).toContain("raise no score");
    expect(wrong((f) => (f.needs = "wings"))).toContain("should be one of");
    expect(wrong((f) => (f.features[0].uses[0].id = "gong"))).toContain('begins with "feat-"');
    expect(wrong((f) => (f.features[0].uses[0].cost.id = "feat-none"))).toContain("feat-none");
    expect(wrong((f) => (f.features[0].gives = { attacks: 2 }))).toContain('cannot give "attacks"');
    expect(wrong((f) => (f.run = "x"))).toContain('"run" is not something');
    expect(wrong((f) => { delete f.raises; f.features = []; })).toContain("gives nothing");
  });
  it("puts the raised score where it says so", () => {
    expect(ownFeatFeatures(gongStriker, "wis")[0]!.uses![0]!.save!.dc).toEqual(["wis"]);
    expect(ownFeatFeatures(gongStriker, undefined)[0]!.uses![0]!.save!.dc).toEqual(["str"]);
    expect(ownFeatFeatures(boonOfTheTide, "cha")[0]!.gives!.fury).toBe("cha");
  });
});

describe("beside the book's", () => {
  const who = (more: Partial<FeatHolder> = {}): FeatHolder => ({ cls: "fighter", level: 4, scores: { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, had: [], feats: ownFeatsAll, ...more });
  const why = (f: OwnFeat, more: Partial<FeatHolder> = {}): string => featWhy(featEntry(`own-feat:${f.id}`, ownFeatsAll)!, who(more));
  it("is held to what it asks for", () => {
    expect([why(gongStriker), why(plateWearer), why(kiteRunner), why(stoneStance)]).toEqual(["", "", "", ""]);
    expect(why(gongStriker, { level: 1 })).toContain("level 4");
    expect(why(plateWearer, { cls: "wizard" })).toBe("It asks for training with Medium armor.");
    expect(why(stoneStance, { cls: "wizard" })).toContain("Fighting Style feature");
    expect(why(boonOfTheTide)).toContain("level 19");
    expect(why(kiteRunner, { had: ["own-feat:kite-runner"] })).toContain("taken once");
    expect(featOptions(who()).map((o) => o.id)).toContain("own-feat:gong-striker");
    expect(featOptions(who({ feats: [] })).some((o) => o.id.startsWith("own-"))).toBe(false);
  });
  it("keeps its name on a sheet when the world has it no more", () => {
    expect(readTaken({ 4: { id: "own-feat:gone", ability: "wis" }, 6: { id: "own-feat:NO" } })).toEqual({ 4: { id: "own-feat:gone", ability: "wis" } });
    expect(readBorn({ feat: "own-feat:kite-runner" })).toEqual({ feat: "own-feat:kite-runner" });
  });
  it("raises its score as a character is made, and trains them", () => {
    const m = made("fighter", 4, { 4: { id: "own-feat:gong-striker", ability: "wis" } });
    expect(m.sheet.scores.wis).toBe(made("fighter", 4, { 4: { id: "own-feat:gong-striker" } }).sheet.scores.wis + 1);
    const c = { ...made("barbarian", 4, { 4: { id: "own-feat:plate-wearer", ability: "con" } }).sheet.character!, ownFeats: ownFeatsAll };
    expect([trainingOf({ character: c }).heavy, trainingOf({ character: { ...c, level: 3 } }).heavy, trainingOf({ character: { ...c, ownFeats: [] } }).heavy]).toEqual([true, false, false]);
  });
  it("is a Fighting Style of the class like the book's", () => {
    const m = made("fighter", 4, undefined, { picks: { style: ["own-feat:stone-stance"] } });
    expect(m.problems).toEqual([]);
    expect(m.picks.find((p) => p.id === "style")!.options.map((o) => o.id)).toContain("own-feat:stone-stance");
    expect(featFeatures({ ...m.sheet.character!, ownFeats: ownFeatsAll }).map((f) => f.name)).toEqual(["Stone Stance"]);
    expect(featFeatures(m.sheet.character!)).toEqual([]);
  });
  it("is offered to a Human and by Lessons of the First Ones, with its own question", () => {
    const trades = [{ id: "acrobatics", name: "Acrobatics" }];
    const asks = bornAsks("human", { feat: "own-feat:kite-runner" }, { spells: [], trades, has: ["athletics"], own: ownOrigins(ownFeatsAll) });
    expect(asks.find((a) => a.id === "feat")!.options.map((o) => o.id)).toEqual(["alert", "magic-initiate", "savage-attacker", "skilled", "own-feat:drum-caller", "own-feat:kite-runner"]);
    expect(asks.find((a) => a.id === "trained")).toMatchObject({ count: 2 });
    expect(asks.find((a) => a.id === "trained")!.options.map((o) => o.id)).toEqual(["acrobatics", "nature", "survival"]);
    const c = { ...made("warlock", 4, undefined, { picks: { invocations: ["lessons-of-the-first-ones", "lessons-of-the-first-ones-2"] } }, human, { born: { feat: "own-feat:kite-runner" } }).sheet.character!, ownFeats: ownFeatsAll };
    const lessons = askedOf(c, "human", "lessons", { spells: [], trades, has: [] });
    // A Human has it already, and it is taken once.
    expect(lessons.find((a) => a.id === "feat")!.options.map((o) => o.id)).not.toContain("own-feat:kite-runner");
    expect(takenBeside({ ...c, born: undefined } as never, "human", "lessons").feats).not.toContain("own-feat:kite-runner");
  });
  it("asks at a level only for what it lets someone choose", () => {
    const c = { ...made("fighter", 6, { 4: { id: "own-feat:kite-runner" }, 6: { id: "own-feat:gong-striker", ability: "str" } }).sheet.character!, ownFeats: ownFeatsAll };
    expect(featsAsking(c, true)).toEqual(["level-4"]);
    expect(askedOf(c, "orc", "level-4", { spells: [], trades: [], has: [] })).toMatchObject([{ id: "trained", count: 2 }]);
  });
});

describe("in a world", () => {
  let t: TestApp;
  const dice = { ...bookDice };
  const sam = (): number => personId(t.world, "Sam Calloway");
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    importFeats(t.world, files);
    bookDice.d20 = () => 1;
    bookDice.die = () => 4;
  });
  afterEach(() => {
    Object.assign(bookDice, dice);
    t.cleanup();
  });

  it("comes in, is replaced and goes out, and one bad file changes nothing", () => {
    expect(ownFeats(t.world).map((f) => f.name)).toEqual(["Boon of the Tide", "Drum Caller", "Gong Striker", "Kite Runner", "Plate Wearer", "Stone Stance"]);
    expect(importFeats(t.world, [files[0]])).toEqual({ added: [], replaced: ["Boon of the Tide"] });
    expect(() => importFeats(t.world, [files[0], { name: "letter.json", text: "{}" }])).toThrow("letter.json");
    removeFeat(t.world, "kite-runner");
    expect(worldView(t.world).feats).toHaveLength(5);
    expect(() => removeFeat(t.world, "kite-runner")).toThrow();
  });

  it("is played by the sheet that names it, and kept by its name alone", async () => {
    const m = made("fighter", 6, { 4: { id: "own-feat:gong-striker", ability: "wis" }, 6: { id: "own-feat:kite-runner" } }, {}, human, { feats: { "level-6": { trained: ["nature", "survival", "acrobatics"] } } });
    setSheet(t.world, sam(), { ...m.sheet, remade: true });
    const kept = keptSheet(t.world, sam());
    expect(kept.character!.ownFeats!.map((f) => f.id)).toEqual(["gong-striker", "kite-runner"]);
    const played = sheetOf(t.world, sam());
    expect(played.vitals!.speed).toBe(kept.vitals!.speed + 5);
    // Two of the three that were sent: no more than it lets them choose.
    expect(["nature", "survival", "acrobatics"].filter((s) => played.skills.includes(s as never) && !kept.skills.includes(s as never))).toHaveLength(2);
    const story = await startStory(t, ["Sarah"]);
    expect(usesView(t.world, story).find((u) => u.personId === sam())!.actions.map((x) => x.id)).toContain("own-feat-gong");
    const roll = useFeature(t.world, story, { personId: sam(), action: "own-feat-gong", target: personId(t.world, "Sarah") }, { writing: false });
    // 8, their Proficiency Bonus of 3 and the modifier of the score they raised.
    expect(roll.use!.saves).toMatchObject([{ ability: "con", dc: 11 + Math.floor((played.scores.wis - 10) / 2), success: false }]);

    // Without the world's feat the sheet remembers its name, and plays without it.
    removeFeat(t.world, "kite-runner");
    expect(sheetOf(t.world, sam()).vitals!.speed).toBe(kept.vitals!.speed);
    expect(keptSheet(t.world, sam()).character!.choices!.feats![6]).toEqual({ id: "own-feat:kite-runner" });
  });

  it("is used on several, so many at most and themselves among them", async () => {
    setSheet(t.world, sam(), { ...made("fighter", 4, { 4: { id: "own-feat:drum-caller" } }).sheet, remade: true });
    const story = await startStory(t, ["Sarah", "Walter Brask"]);
    const [sarah, walter] = [personId(t.world, "Sarah"), personId(t.world, "Walter Brask")];
    const call = (targets: number[]) => useFeature(t.world, story, { personId: sam(), action: "own-feat-drum-call", targets }, { writing: false });
    expect(() => call([sam(), sarah, walter])).toThrow("2 people at most");
    call([sam(), sarah]);
    expect([sam(), sarah, walter].map((id) => standingIn(t.world, story, id).standing.temp)).toEqual([5, 5, 0]);
    expect(() => call([sarah])).toThrow();
  });

  it("refuses one the world does not have, and one they do not qualify for", () => {
    setSheet(t.world, sam(), { ...made("fighter", 4, undefined).sheet, remade: true });
    const next = made("fighter", 6, { 6: { id: "own-feat:unheard" } }).sheet;
    expect(() => setSheet(t.world, sam(), next)).toThrow("does not have");
    setSheet(t.world, sam(), { ...made("wizard", 3, undefined).sheet, remade: true });
    expect(() => setSheet(t.world, sam(), made("wizard", 4, { 4: { id: "own-feat:plate-wearer", ability: "con" } }).sheet)).toThrow("Medium armor");
  });
});

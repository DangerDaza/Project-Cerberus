// A Druid's Wild Shape with the Beast's own numbers. Each rule is held against its sentence in the rule book, then
// played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { NOT_IN_FORM, actionsOf, classStateOf, type UseNow } from "../../src/shared/rulebook-classes.ts";
import { classPicks, pickState, readPicks } from "../../src/shared/rulebook-picks.ts";
import { planCheck, type Sheet } from "../../src/shared/rulebook-play.ts";
import { formFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { BEASTS, BEAST_SHAPES, RECOMMENDED, beastNamed, formsFor, formsKnown, shapeHours, shapeWords, shapedSheet, shapesAt } from "../../src/shared/rulebook-shape.ts";
import { giftsLeft } from "../../src/shared/rulebook-strikes.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { noTape, writeRoll } from "../../src/server/rulebook/dice.ts";
import { bookDice, playView, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { formOf, shapeNow, sheetIn } from "../../src/server/rulebook/shape.ts";
import { isOn, usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  JSON.stringify(blocksOf(id))
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");
const WILD = "classes/druid/druid-class-features/level-2-wild-shape";
const creatures = book.ofKind("creature") as CreatureEntry[];
const formNamed = (name: string) => formOf(beastNamed(name)?.id ?? "") ?? fail(`The rule book has no Beast called ${name}.`);

const SCORES = { str: 8, dex: 12, con: 13, int: 10, wis: 16, cha: 10 };
const druid = (level: number, more: Partial<Sheet> = {}, forms: string[] = []): Sheet =>
  ({
    scores: SCORES,
    proficiency: 2 + Math.floor((level - 1) / 4),
    skills: ["nature", "medicine"],
    expertise: [],
    saves: ["int", "wis"],
    tools: ["herbalism-kit"],
    vitals: { hpMax: 17, ac: 14, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: level, die: 8 } },
    attacks: [{ name: "Quarterstaff", reach: "melee", span: "reach 5 ft.", bonus: 1, damage: [{ count: 1, sides: 6, plus: -1, kind: "Bludgeoning" }], rider: "" }],
    casting: { ability: "wis", level, slots: [3], pact: null, dc: null, attack: null, spells: [{ name: "Guidance" }, { name: "Faerie Fire" }, { name: "Stoneskin" }].map((s) => ({ ...s, per: 0, asLevel: 0 })) },
    character: { cls: "class:druid", level, background: null, species: null, choices: { method: "own", scores: SCORES, picks: forms.length > 0 ? { forms } : {} } },
    ...more,
  }) as unknown as Sheet;

describe("Wild Shape, by the book", () => {
  it("is a Bonus Action into a form they know, for half their level in hours", () => {
    const text = words(WILD);
    expect(text).toContain("As a Bonus Action, you shape-shift into a Beast form that you have learned for this feature");
    expect(text).toContain("You stay in that form for a number of hours equal to half your Druid level or until you use Wild Shape again, have the Incapacitated condition, or die. You can also leave the form early as a Bonus Action.");
    expect(words("rules-glossary/rules-definitions/round-down")).toContain("Whenever you divide or multiply a number in the game, round down if you end up with a fraction");
    expect([2, 3, 4, 5, 8, 9, 20].map(shapeHours)).toEqual([1, 1, 2, 2, 4, 4, 10]);
  });

  it("knows as many forms as the Beast Shapes table says, of its Challenge Rating at most", () => {
    const table = blocksOf(WILD).find((b) => b.type === "table" && b.title === "Beast Shapes") ?? fail("The Beast Shapes table is gone.");
    if (table.type !== "table") return fail("Not a table.");
    expect(table.columns).toEqual(["Druid Level", "Known Forms", "Max CR", "Fly Speed"]);
    expect(table.rows).toEqual(BEAST_SHAPES.map((r) => [String(r.from), String(r.forms), r.cr, r.fly ? "Yes" : "No"]));
    const text = words(WILD);
    expect(text).toContain("You know four Beast forms for this feature, chosen from among Beast stat blocks that have a maximum Challenge Rating of 1/4 and that lack a Fly Speed");
    expect(text).toContain("In addition, starting at level 8, you can adopt a form that has a Fly Speed.");
    expect(shapesAt(1)).toBeNull();
    expect(shapesAt(2)).toEqual({ forms: 4, cr: "1/4", fly: false });
    expect(shapesAt(3)).toEqual({ forms: 4, cr: "1/4", fly: false });
    expect(shapesAt(4)).toEqual({ forms: 6, cr: "1/2", fly: false });
    expect(shapesAt(7)).toEqual({ forms: 6, cr: "1/2", fly: false });
    expect(shapesAt(8)).toEqual({ forms: 8, cr: "1", fly: true });
    expect(shapesAt(20)).toEqual({ forms: 8, cr: "1", fly: true });
  });

  it("lists every Beast of the book's bestiary , as its stat block prints it", () => {
    const beasts = creatures.filter((c) => c.bestiary && /^Beast\b/.test(c.type));
    expect(BEASTS.map((b) => b.id).sort()).toEqual(beasts.map((c) => c.id).sort());
    for (const b of BEASTS) {
      const c = beasts.find((x) => x.id === b.id)!;
      expect([b.name, b.cr, b.value, b.size, b.speed], b.name).toEqual([c.name, c.challenge.rating, c.challenge.value, c.sizes.join(" or "), c.fields.Speed]);
      expect(b.fly, b.name).toBe(/Fly/.test(c.fields.Speed ?? ""));
      // Each is a stat block the app can lay over a sheet.
      expect(formOf(b.id)?.sheet.vitals?.ac, b.name).toBe(c.armorClass);
    }
    // A swarm is many creatures in one stat block, and no form.
    const swarms = creatures.filter((c) => /^Swarm of/.test(c.type) && /Beasts/.test(c.type));
    expect(swarms.length).toBeGreaterThan(0);
    for (const s of swarms) expect(beastNamed(s.name), s.name).toBeUndefined();
    expect(beastNamed("wolf")?.id).toBe("creature:wolf");
    expect(beastNamed("creature:giant-wolf-spider")?.name).toBe("Giant Wolf Spider");
    expect(beastNamed("Owlbear")).toBeUndefined();
    expect(beastNamed("")).toBeUndefined();
    expect(formOf("creature:owlbear")).toBeNull();
  });

  it("offers the forms a level allows, and the four the book recommends while none is chosen", () => {
    expect(words(WILD)).toContain("The Rat, Riding Horse, Spider, and Wolf are recommended.");
    expect(RECOMMENDED.map((id) => beastNamed(id)?.name)).toEqual(["Rat", "Riding Horse", "Spider", "Wolf"]);
    const names = (level: number): string[] => formsFor(level).map((b) => b.name);
    expect(formsFor(1)).toEqual([]);
    expect(formsFor(2).every((b) => b.value <= 0.25 && !b.fly)).toBe(true);
    expect(names(2)).toEqual(expect.arrayContaining(["Rat", "Riding Horse", "Spider", "Wolf", "Boar", "Panther"]));
    for (const no of ["Ape", "Black Bear", "Bat", "Giant Bat", "Brown Bear"]) expect(names(2), no).not.toContain(no);
    expect(names(4)).toEqual(expect.arrayContaining(["Ape", "Black Bear", "Crocodile", "Warhorse"]));
    for (const no of ["Giant Wasp", "Brown Bear", "Eagle"]) expect(names(4), no).not.toContain(no);
    expect(names(8)).toEqual(expect.arrayContaining(["Brown Bear", "Dire Wolf", "Tiger", "Giant Wasp", "Eagle", "Owl"]));
    expect(formsFor(8)).toEqual(BEASTS.filter((b) => b.value <= 1));
    // A subclass of a world's own can allow a higher Challenge Rating. What flies still waits for level 8.
    expect(formsFor(3, 1).map((b) => b.name)).toEqual(expect.arrayContaining(["Brown Bear", "Dire Wolf"]));
    expect(formsFor(3, 1).some((b) => b.fly || b.value > 1)).toBe(false);
    expect(formsFor(18, 6).map((b) => b.name)).toEqual(expect.arrayContaining(["Mammoth", "Elephant", "Eagle"]));
    expect(formsFor(18, 6).map((b) => b.name)).not.toContain("Tyrannosaurus Rex");

    const known = (level: number, chosen?: string[]): string[] => formsKnown(level, chosen).map((b) => b.name);
    expect(known(1)).toEqual([]);
    expect(known(2)).toEqual(["Rat", "Riding Horse", "Spider", "Wolf"]);
    expect(known(2, [])).toEqual(["Rat", "Riding Horse", "Spider", "Wolf"]);
    expect(known(2, ["creature:boar", "creature:panther"])).toEqual(["Boar", "Panther"]);
    // What their level does not allow is not known, whatever the sheet says.
    expect(known(2, ["creature:boar", "creature:brown-bear", "creature:bat"])).toEqual(["Boar"]);
    expect(known(8, ["creature:boar", "creature:brown-bear", "creature:bat"])).toEqual(["Bat", "Boar", "Brown Bear"]);
    // And no more than the table gives.
    expect(known(2, ["creature:boar", "creature:panther", "creature:wolf", "creature:rat", "creature:cat", "creature:elk"])).toHaveLength(4);
  });

  it("asks for the known forms in the steps, from level 2", () => {
    const ask = (cls: string, level: number) => classPicks({ cls, level, sub: false, picks: {}, proficient: () => true, skills: [] }, { weapons: [], spells: [] }).find((p) => p.id === "forms");
    expect(ask("class:druid", 1)).toBeUndefined();
    expect(ask("class:ranger", 9)).toBeUndefined();
    const at2 = ask("class:druid", 2)!;
    expect(at2.feature).toBe("Wild Shape");
    expect(at2.count).toBe(4);
    expect(at2.options.map((o) => o.id)).toEqual(formsFor(2).map((b) => b.id));
    expect(at2.options.find((o) => o.id === "creature:wolf")).toEqual({ id: "creature:wolf", name: "Wolf (CR 1/4)", does: "Medium. Speed 40 ft." });
    expect(at2.says).toBe(
      "4 Beast forms they know, of Challenge Rating 1/4 or lower and without a Fly Speed. Until one is chosen they know the Rat, the Riding Horse, the Spider and the Wolf, which the book recommends. A Long Rest lets one be changed.",
    );
    expect(ask("class:druid", 4)!.count).toBe(6);
    expect(ask("class:druid", 8)!.count).toBe(8);
    expect(ask("class:druid", 8)!.says).toContain("of Challenge Rating 1 or lower. Until");
    expect(words(WILD)).toContain("Whenever you finish a Long Rest, you can replace one of your known forms with another eligible form.");
    // The answers are kept like any other pick, and one the level does not allow is told.
    expect(readPicks({ forms: ["creature:wolf", "creature:rat", "Wolf!", 3] })).toEqual({ forms: ["creature:wolf", "creature:rat"] });
    expect(pickState([at2], { forms: ["creature:wolf", "creature:brown-bear"] }).problems).toEqual(["Wild Shape: something chosen is not among its options. Choose again."]);
    expect(pickState([at2], { forms: ["creature:wolf"] }).open).toEqual(["Wild Shape: 3 more to choose."]);
  });

  it("lays the Beast's stat block over the Druid's sheet, and keeps what the book says they keep", () => {
    const text = words(WILD);
    expect(text).toContain(
      "Your game statistics are replaced by the Beast's stat block, but you retain your creature type; Hit Points; Hit Point Dice; Intelligence, Wisdom, and Charisma scores; class features; languages; and feats. You also retain your skill and saving throw proficiencies and use your Proficiency Bonus for them, in addition to gaining the proficiencies of the creature. If a skill or saving throw modifier in the Beast's stat block is higher than yours, use the one in the stat block.",
    );
    expect(text).toContain("Equipment that merges with the form has no effect while you're in that form.");
    const wolf = formNamed("Wolf");
    expect(wolf.saves).toEqual({ str: 2, dex: 2, con: 1, int: -4, wis: 1, cha: -2 });
    expect(wolf.skills).toEqual({ perception: 5, stealth: 4 });
    const own = druid(3, { worn: { armor: "Leather Armor", shield: true }, features: ["magician", "dwarven-resilience"], experience: 900 } as Partial<Sheet>);
    const shaped = shapedSheet(own, wolf);
    // The Beast's body, the Druid's mind.
    expect(shaped.scores).toEqual({ str: 14, dex: 15, con: 12, int: 10, wis: 16, cha: 10 });
    expect(shaped.proficiency).toBe(2);
    expect(shaped.vitals).toMatchObject({ hpMax: 17, ac: 12, speed: 40, initiative: 2, deathSaves: true, hitDice: { count: 3, die: 8 } });
    expect(shaped.attacks?.map((a) => [a.name, a.bonus, a.damage])).toEqual([["Bite", 4, [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }]]]);
    expect(shaped.size).toBe("medium");
    // Their own proficiencies and the Beast's.
    expect(shaped.skills).toEqual(expect.arrayContaining(["nature", "medicine", "perception", "stealth"]));
    expect(shaped.skills).toHaveLength(4);
    expect(shaped.saves).toEqual(["int", "wis"]);
    expect(shaped.tools).toEqual([]);
    // Class, spellcasting and Experience Points stay; what is worn is merged into the form; a species' trait is no class feature and no feat. The Wolf's own trait comes with its stat block.
    expect(shaped.character).toEqual(own.character);
    expect(shaped.casting).toEqual(own.casting);
    expect(shaped.experience).toBe(900);
    expect(shaped.worn).toBeUndefined();
    expect(shaped.features).toEqual(["magician", "pack-tactics"]);
    expect(shaped.challenge).toBeUndefined();
    expect(shaped.shape).toEqual({ id: "creature:wolf", name: "Wolf", saves: wolf.saves, skills: wolf.skills });
    expect(classStateOf(shaped)).toMatchObject({ cls: "class:druid", level: 3 });
    expect(shapeWords("Wolf", shaped)).toBe("As a Wolf: Armor Class 12, Speed 40 feet. Attacks: Bite +4.");
    expect(shapeWords("Ape", shapedSheet(own, formNamed("Ape")))).toBe("As an Ape: Armor Class 12, Speed 30 feet. Attacks: Fist +5, Rock (Recharge 6) +5.");
    // What their own sheet adds to Initiative beyond Dexterity (the Alert feat) goes with them.
    const alert = shapedSheet(druid(3, { vitals: { ...own.vitals!, initiative: 3 } }), wolf);
    expect(alert.vitals?.initiative).toBe(4);
    // A Brown Bear keeps its Multiattack.
    expect(shapedSheet(druid(8), formNamed("Brown Bear")).multiattack).toContain("Bite");
  });

  it("uses the stat block's modifier for a skill or a saving throw where it is higher than their own", () => {
    const wolf = formNamed("Wolf");
    const plan = (sheet: Sheet, input: { kind: "check" | "save"; ability: "str" | "dex" | "con" | "int" | "wis" | "cha"; skill?: string }) =>
      planCheck(sheet, [], { kind: input.kind, ability: input.ability, skill: (input.skill ?? "") as never, tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false });
    const total = (p: ReturnType<typeof plan>): number => p.modifier + p.proficiency + p.extra;
    // Wisdom 12 and no Perception of their own: +1, and +2 for the Wolf's proficiency. The stat block prints +5.
    const dull = shapedSheet(druid(2, { scores: { ...SCORES, wis: 12, cha: 3 } }), wolf);
    const perception = plan(dull, { kind: "check", ability: "wis", skill: "perception" });
    expect(total(perception)).toBe(5);
    expect(perception.because).toContain("The Wolf's stat block has this at +5, higher than their own +3: the stat block's counts.");
    // Stealth is the same either way: Dexterity +2 and the Proficiency Bonus.
    const stealth = plan(dull, { kind: "check", ability: "dex", skill: "stealth" });
    expect([stealth.modifier, stealth.proficiency, stealth.extra]).toEqual([2, 2, 0]);
    // A skill the stat block does not print is their own, with the Beast's body.
    expect(total(plan(dull, { kind: "check", ability: "str", skill: "athletics" }))).toBe(2);
    // The skill's modifier is for the ability it goes with: Strength (Stealth) takes nothing from it.
    expect(plan(dull, { kind: "check", ability: "str", skill: "stealth" }).extra).toBe(0);
    // Saving throws: their own Wisdom with its proficiency beats the Wolf's +1; a Charisma of 3 does not beat its -2.
    expect(total(plan(dull, { kind: "save", ability: "wis" }))).toBe(3);
    const cha = plan(dull, { kind: "save", ability: "cha" });
    expect(total(cha)).toBe(-2);
    expect(cha.because).toContain("The Wolf's stat block has this at \u22122, higher than their own \u22124: the stat block's counts.");
    expect(total(plan(dull, { kind: "save", ability: "dex" }))).toBe(2);
    // Out of the form nothing of it counts.
    expect(total(plan(druid(2, { scores: { ...SCORES, wis: 12, cha: 3 } }), { kind: "check", ability: "wis", skill: "perception" }))).toBe(1);
  });

  it("is offered as a list of the forms they know, and refuses any other", () => {
    const now = { who: "Sam Calloway", personId: 1, left: { "wild-shape": 2 }, on: [], slots: [], people: [], did: [], lastHit: 0, casts: [], kept: {} } as unknown as UseNow;
    const card = (sheet: Sheet) => actionsOf(classStateOf(sheet)!, now).find((a) => a.id === "wild-shape");
    expect(card(druid(1))).toBeUndefined();
    expect(card(druid(2))?.asks).toEqual([{ kind: "choice", label: "The Beast", options: [{ id: "creature:rat", name: "Rat (CR 0)" }, { id: "creature:riding-horse", name: "Riding Horse (CR 1/4)" }, { id: "creature:spider", name: "Spider (CR 0)" }, { id: "creature:wolf", name: "Wolf (CR 1/4)" }] }]);
    expect(card(druid(2, {}, ["creature:boar", "creature:panther"]))?.asks).toEqual([{ kind: "choice", label: "The Beast", options: [{ id: "creature:boar", name: "Boar (CR 1/4)" }, { id: "creature:panther", name: "Panther (CR 1/4)" }] }]);
    expect(card(druid(2))?.says).toBe(
      "A Bonus Action: they take the form of a Beast they know, for up to 1 hour, and gain 2 Temporary Hit Points. While the form lasts the app plays the Beast's stat block: its Strength, Dexterity and Constitution, its Armor Class, Speed and attacks. They keep their own Hit Points, and cast no spell in the form.",
    );
    expect(card(druid(18))?.says).toContain("for up to 9 hours, and gain 18 Temporary Hit Points.");
    expect(card(druid(18))?.says).toContain("and cast spells in the form but for one whose Material component has a price or is used up.");
  });
});

describe("Wild Shape, in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 15;
    bookDice.die = () => 3;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const sword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const ready = async (level = 2, forms: string[] = [], more: Partial<Sheet> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), druid(level, more, forms));
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: { hpMax: 200, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true }, attacks: [sword] });
    return startStory(t, ["Sarah"]);
  };
  const shape = (storyId: number, choice: string): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action: "wild-shape", choice }, quiet);
  const left = (storyId: number): number => {
    const uses = usesNow(t.world, storyId, sam())!;
    return (uses.resources.find((r) => r.id === "wild-shape")?.max ?? 0) - (uses.state.spent["wild-shape"] ?? 0);
  };
  const text = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;
  const inForm = (storyId: number): boolean => isOn(t.world, storyId, sam(), "wild-shape");

  it("takes a form they know: a use, Temporary Hit Points, and the Beast's numbers from then on", async () => {
    const storyId = await ready();
    expect(words(WILD)).toContain("When you assume a Wild Shape form, you gain a number of Temporary Hit Points equal to your Druid level.");
    expect(sheetIn(t.world, storyId, sam())).toEqual(sheetOf(t.world, sam()));
    expect(() => shape(storyId, "")).toThrow("Choose one of the Beast forms they know. Which forms those are is chosen on their sheet.");
    expect(() => shape(storyId, "creature:boar")).toThrow("Choose one of the Beast forms they know.");
    expect(() => shape(storyId, "creature:brown-bear")).toThrow("Choose one of the Beast forms they know.");
    expect(left(storyId)).toBe(2);

    const roll = shape(storyId, "creature:wolf");
    expect(roll.use).toMatchObject({ action: "wild-shape", on: "wild-shape", what: "Wolf", spent: [{ id: "wild-shape", by: 1 }], lasts: { hours: 1, since: "2026-03-03T19:40" } });
    expect(roll.use?.notes).toContain("As a Wolf: Armor Class 12, Speed 40 feet. Attacks: Bite +4. Their Hit Points stay their own, and the form lasts an hour at most.");
    expect(text(storyId)).toContain("Sam Calloway takes the shape of a Beast: Wolf.");
    expect(left(storyId)).toBe(1);
    expect(standingIn(t.world, storyId, sam()).standing).toMatchObject({ hp: 17, temp: 2 });
    expect(shapeNow(t.world, storyId, sam())?.name).toBe("Wolf");

    const now = sheetIn(t.world, storyId, sam());
    expect(now.scores).toMatchObject({ str: 14, dex: 15, con: 12, wis: 16 });
    expect(now.attacks?.map((a) => a.name)).toEqual(["Bite"]);
    expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 12, speed: 40, hpMax: 17 });
    // The sheet they keep is as it was, and the story page is handed the one that is played.
    expect(sheetOf(t.world, sam()).attacks?.map((a) => a.name)).toEqual(["Quarterstaff"]);
    expect(playView(t.world, storyId)?.sheets[sam()]?.attacks?.map((a) => a.name)).toEqual(["Bite"]);
    expect(playView(t.world, storyId)?.sheets[sam()]?.shape?.name).toBe("Wolf");
    expect(playView(t.world, storyId)?.sheets[sarah()]?.attacks?.map((a) => a.name)).toEqual(["Longsword"]);
    const view = usesView(t.world, storyId).find((u) => u.personId === sam())!;
    expect(view.on).toEqual([{ id: "wild-shape", name: "Wild Shape", note: "as a Wolf" }]);
  });

  it("knows only the forms chosen on the sheet, when some are", async () => {
    const storyId = await ready(2, ["creature:boar", "creature:panther"]);
    expect(() => shape(storyId, "creature:wolf")).toThrow("Choose one of the Beast forms they know.");
    expect(shape(storyId, "creature:panther").use?.what).toBe("Panther");
    expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 13, speed: 50 });
  });

  it("attacks with the Beast's attacks and none of their own, and is hit against the Beast's Armor Class", async () => {
    const storyId = await ready();
    // Before the form: Sarah's 8 on the die and +5 make 13, short of their Armor Class of 14.
    bookDice.d20 = () => 8;
    expect(attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Longsword", how: "melee" }, quiet).attack?.hit).toBe(false);
    shape(storyId, "creature:wolf");
    // The same roll against the Wolf's 12 lands, and comes off the Temporary Hit Points first.
    const blow = attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Longsword", how: "melee" }, quiet);
    expect(blow.attack).toMatchObject({ hit: true, ac: 12 });
    expect(standingIn(t.world, storyId, sam()).standing).toMatchObject({ hp: 13, temp: 0 });

    bookDice.d20 = () => 15;
    const bite = attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Bite", how: "melee" }, quiet);
    expect(bite.attack).toMatchObject({ name: "Bite", hit: true, bonus: 4 });
    expect(bite.book).toMatchObject({ type: "damage", amount: 5, kind: "Piercing" });
    expect(() => attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Quarterstaff", how: "melee" }, quiet)).toThrow();
  });

  it("rolls checks, saving throws and Initiative with the Beast's body", async () => {
    const storyId = await ready();
    const check = (input: Record<string, unknown>): DiceRoll => rollCheckNow(t.world, storyId, { personId: sam(), dc: 10, ...input }, quiet);
    expect(check({ kind: "save", ability: "dex" }).check).toMatchObject({ modifier: 1, proficiency: 0 });
    expect(check({ kind: "check", ability: "str", skill: "athletics" }).check).toMatchObject({ modifier: -1 });
    shape(storyId, "creature:wolf");
    expect(check({ kind: "save", ability: "dex" }).check).toMatchObject({ modifier: 2, proficiency: 0 });
    expect(check({ kind: "check", ability: "str", skill: "athletics" }).check).toMatchObject({ modifier: 2 });
    // Their own Wisdom, with the Wolf's proficiency in Perception: +3 and +2, which is the stat block's +5 too.
    expect(check({ kind: "check", ability: "wis", skill: "perception" }).check).toMatchObject({ modifier: 3, proficiency: 2 });
    expect(check({ kind: "check", ability: "dex", skill: "stealth" }).check).toMatchObject({ modifier: 2, proficiency: 2 });
    // Their own saving throw proficiencies stay.
    expect(check({ kind: "save", ability: "wis" }).check).toMatchObject({ modifier: 3, proficiency: 2 });
    // Initiative is the Wolf's +2 where their own is +1.
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, quiet);
    const began = t.world.listMessages(storyId).map((m) => (m.kind === "dice" && m.data ? (JSON.parse(m.data) as DiceRoll).fight : undefined)).find((f) => f?.type === "start");
    expect(began?.type === "start" ? began.fighters.find((f) => f.personId === sam()) : undefined).toMatchObject({ bonus: 2, total: 17 });
  });

  it("casts no spell in the form, and keeps the spell they were concentrating on", async () => {
    const storyId = await ready();
    const text_ = words(WILD);
    expect(text_).toContain("You can't cast spells, but shape-shifting doesn't break your Concentration or otherwise interfere with a spell you've already cast.");
    castSpell(t.world, storyId, { personId: sam(), spell: "Faerie Fire", targets: [sarah()] }, quiet);
    expect(heldNow(t.world, storyId).find((h) => h.by === sam())?.spell).toBe("Faerie Fire");
    shape(storyId, "creature:rat");
    expect(heldNow(t.world, storyId).find((h) => h.by === sam())?.spell).toBe("Faerie Fire");
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Guidance", targets: [sam()] }, quiet)).toThrow("Sam Calloway is in a Beast's form, and casts no spell in it. Leave the form under Features first.");
    // The page is told the same before anything is pressed.
    const told = (): string | undefined => castingView(t.world, storyId).find((c) => c.personId === sam())?.barred;
    expect(told()).toBe("Sam Calloway is in a Beast's form, and casts no spell in it. Leave the form under Features first.");
    // Wild Companion is the casting of a spell too.
    const companion = usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.find((a) => a.id === "wild-companion");
    expect(companion?.why).toBe("They cast no spell in a Beast's form.");
    // A blow asks for Concentration with the Rat's Constitution of 9: one off the roll, where their own 13 adds one.
    expect(sheetIn(t.world, storyId, sam()).scores.con).toBe(9);
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 6 }, quiet);
    const held = t.world.listMessages(storyId).map((m) => (m.kind === "dice" && m.data ? (JSON.parse(m.data) as DiceRoll).held : undefined)).filter((h) => h?.personId === sam()).at(-1);
    expect(held).toMatchObject({ spell: "Faerie Fire", kept: true, bonus: -1 });
    // Back in their own shape, they cast again.
    useFeature(t.world, storyId, { personId: sam(), action: "wild-shape-end" }, quiet);
    expect(told()).toBeUndefined();
    expect(inForm(storyId)).toBe(false);
    expect(castSpell(t.world, storyId, { personId: sam(), spell: "Guidance", targets: [sam()], choice: "Stealth" }, quiet).cast?.spell).toBe("Guidance");
  });

  it("ends when they leave it, when they fall, and when they take another form", async () => {
    const storyId = await ready();
    shape(storyId, "creature:wolf");
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "wild-shape-end" }, quiet)).not.toThrow();
    expect(inForm(storyId)).toBe(false);
    expect(sheetIn(t.world, storyId, sam()).attacks?.map((a) => a.name)).toEqual(["Quarterstaff"]);
    expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 14, speed: 30 });
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "wild-shape-end" }, quiet)).toThrow("They are in no Beast's form.");

    // "until you use Wild Shape again": the new form takes the old one's place.
    shape(storyId, "creature:wolf");
    expect(left(storyId)).toBe(0);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(inForm(storyId)).toBe(false);
    shape(storyId, "creature:rat");
    shape(storyId, "creature:riding-horse");
    expect(shapeNow(t.world, storyId, sam())?.name).toBe("Riding Horse");
    expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 11, speed: 60 });

    // "have the Incapacitated condition, or die": down at 0 Hit Points they are themself.
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 40 }, quiet);
    expect(standingIn(t.world, storyId, sam()).standing.state).not.toBe("up");
    expect(inForm(storyId)).toBe(false);
    expect(shapeNow(t.world, storyId, sam())).toBeNull();
    expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 14, speed: 30 });
  });

  /** What a species gives, tried in a Wolf's form and out of it. */
  const kin = async (species: string, born: object | undefined, level = 5): Promise<number> => {
    const storyId = await ready();
    const own = druid(level);
    setSheet(t.world, sam(), { ...own, character: { ...own.character!, species: `species:${species}`, ...(born ? { born } : {}) } } as never);
    return storyId;
  };
  const why = (storyId: number, id: string): string | undefined => usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.find((a) => a.id === id)?.why;

  it("keeps nothing of what a species gives, by the book's own list", async () => {
    expect(words(WILD)).toContain(
      "Your game statistics are replaced by the Beast's stat block, but you retain your creature type; Hit Points; Hit Point Dice; Intelligence, Wisdom, and Charisma scores; class features; languages; and feats.",
    );
    const pressed: [string, object | undefined, string[]][] = [
      ["goliath", { gift: "cloud" }, ["clouds-jaunt", "large-form"]],
      ["dragonborn", { ancestry: "red" }, ["breath-weapon", "draconic-flight"]],
      ["gnome", { lineage: "rock" }, ["clockwork-make", "clockwork-start", "clockwork-dismantle"]],
      ["orc", undefined, ["adrenaline-rush"]],
      ["dwarf", undefined, ["stonecunning"]],
    ];
    for (const [species, born, ids] of pressed) {
      const storyId = await kin(species, born);
      for (const id of ids) expect(why(storyId, id), id).not.toBe(NOT_IN_FORM);
      shape(storyId, "creature:wolf");
      for (const id of ids) expect(why(storyId, id), id).toBe(NOT_IN_FORM);
      expect(() => useFeature(t.world, storyId, { personId: sam(), action: ids[0]!, targets: [sarah()] }, quiet)).toThrow(NOT_IN_FORM);
      // Their class's own are kept.
      expect(why(storyId, "wild-shape-end")).toBe("");
      useFeature(t.world, storyId, { personId: sam(), action: "wild-shape-end" }, quiet);
      expect(why(storyId, ids[0]!), species).not.toBe(NOT_IN_FORM);
    }
  });

  it("every use a species gives is held back, and none of a class", () => {
    const now: UseNow = { who: "Sam", personId: 1, left: {}, on: ["wild-shape"], slots: [], people: [], lastHit: 0 } as never;
    for (const species of ["goliath", "dragonborn", "gnome", "orc", "dwarf"]) {
      const plain = classStateOf(druid(20))!;
      const without = new Set(actionsOf(plain, now).map((a) => a.id));
      const born = { gift: "stone", ancestry: "red", lineage: "rock" } as never;
      for (const a of actionsOf({ ...plain, species, born }, now)) expect(a.why === NOT_IN_FORM, a.id).toBe(!without.has(a.id));
    }
  });

  it("ends Large Form as the Beast's form is taken, and puts no giant's gift behind a hit", async () => {
    const storyId = await kin("goliath", { gift: "fire" });
    useFeature(t.world, storyId, { personId: sam(), action: "large-form" }, quiet);
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(40);
    const taken = shape(storyId, "creature:wolf");
    expect(taken.use!.notes).toContain("Large Form ends: a Beast's form keeps nothing of what their species gives.");
    expect(isOn(t.world, storyId, sam(), "large-form")).toBe(false);
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(40);
    const view = usesView(t.world, storyId).find((u) => u.personId === sam())!;
    expect(giftsLeft(view)).toBe(0);
    bookDice.d20 = () => 19;
    const bite = attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Bite", extras: ["giant-ancestry"] }, quiet);
    expect(bite.attack!.hit).toBe(true);
    expect(bite.gift).toBeUndefined();
    expect(bite.attack!.damage.map((d) => d.kind)).toEqual(["Piercing"]);
  });

  it("an Orc's Relentless Endurance does not hold them up in the form, and does out of it", async () => {
    const storyId = await kin("orc", undefined);
    shape(storyId, "creature:wolf");
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 25 }, quiet);
    expect(standingIn(t.world, storyId, sam()).standing.state).not.toBe("up");
    const other = await kin("orc", undefined);
    changeHitPoints(t.world, other, { action: "damage", personId: sam(), amount: 20 }, quiet);
    expect(standingIn(t.world, other, sam()).standing).toMatchObject({ state: "up", hp: 1 });
  });

  it("from level 18 casts none of the spells a species gives, and keeps those of a Human's feat", async () => {
    const storyId = await kin("tiefling", { legacy: "infernal", lineage: "infernal" }, 18);
    shape(storyId, "creature:wolf");
    const spell = (name: string) => castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === name);
    expect(spell("Thaumaturgy")!.barred).toBe("Thaumaturgy comes from Sam Calloway's species, and a Beast's form keeps nothing of that. Leave the form under Features first.");
    expect(spell("Guidance")!.barred).toBeUndefined();
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Thaumaturgy", targets: [] }, quiet)).toThrow("comes from Sam Calloway's species");
    useFeature(t.world, storyId, { personId: sam(), action: "wild-shape-end" }, quiet);
    expect(spell("Thaumaturgy")!.barred).toBeUndefined();
    // "class features; languages; and feats": Magic Initiate is a feat.
    const human = await kin("human", { feat: "magic-initiate", list: "wizard", spells: ["Light"], spell: "Sleep" }, 18);
    shape(human, "creature:wolf");
    const light = castingView(t.world, human).find((c) => c.personId === sam())!.spells.find((s) => s.name === "Light");
    expect(light).toBeDefined();
    expect(light!.barred ?? "").not.toContain("species");
  });

  it("plays their own sheet for a form named before the forms were a list, when the book has no such Beast", async () => {
    const storyId = await ready();
    const line = (what: string): void => {
      noTape();
      writeRoll(t.world, {
        storyId,
        sceneId: t.world.currentScene(storyId)!.id,
        text: `Sam Calloway takes the shape of a Beast: ${what}.`,
        data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use: { personId: sam(), who: "Sam Calloway", action: "wild-shape", name: "Wild Shape", spent: [{ id: "wild-shape", by: 1 }], on: "wild-shape", what, notes: [] } },
      });
    };
    line("a great hill badger");
    expect(inForm(storyId)).toBe(true);
    expect(shapeNow(t.world, storyId, sam())).toBeNull();
    expect(sheetIn(t.world, storyId, sam())).toEqual(sheetOf(t.world, sam()));
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(14);
    // The rule that no spell is cast in the form holds whatever the Beast.
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Guidance", targets: [sam()], choice: "Stealth" }, quiet)).toThrow("casts no spell in it");
    // A name the book does have is played by its stat block, however it was typed.
    line("giant badger");
    expect(shapeNow(t.world, storyId, sam())?.name).toBe("Giant Badger");
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(formNamed("Giant Badger").sheet.vitals?.ac);
  });

  it("lasts half their level in hours: a Short Rest is an hour of it", async () => {
    expect(words("rules-glossary/rules-definitions/short-rest")).toContain("A Short Rest is a 1-hour period of downtime");
    const storyId = await ready(2);
    shape(storyId, "creature:wolf");
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sarah() }] }, quiet);
    // The hour goes by for him too, whoever rests in it.
    expect(inForm(storyId)).toBe(false);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    // The rest gave a use back, and a new form starts its own hour.
    expect(left(storyId)).toBe(2);
    shape(storyId, "creature:wolf");
    expect(inForm(storyId)).toBe(true);
  });

  it("lasts two hours at level 4, by rests and by the story's clock", async () => {
    const storyId = await ready(4);
    expect(shape(storyId, "creature:wolf").use?.lasts).toEqual({ hours: 2, since: "2026-03-03T19:40" });
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(inForm(storyId)).toBe(true);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(inForm(storyId)).toBe(false);

    shape(storyId, "creature:wolf");
    // An hour and a half on, by the clock, the form still holds; at two hours it is over.
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime: "2026-03-03T23:10", weather: "Rain" }, castIds: [sarah()] });
    expect(inForm(storyId)).toBe(true);
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(12);
    t.play.endScene(t.world, storyId, { scene: { place: "The lane", storyTime: "2026-03-03T23:40", weather: "Rain" }, castIds: [sarah()] });
    expect(inForm(storyId)).toBe(false);
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(14);
    // A scene whose time is told in words says nothing of the hour: the form holds until something else ends it.
    shape(storyId, "creature:wolf");
    t.play.endScene(t.world, storyId, { scene: { place: "The lane", storyTime: "later that night", weather: "" }, castIds: [sarah()] });
    expect(inForm(storyId)).toBe(true);
  });

  it("casts in the form from level 18, but for a spell whose Material component has a price", async () => {
    expect(words("classes/druid/druid-class-features/level-18-beast-spells")).toContain(
      "While using Wild Shape, you can cast spells in Beast form, except for any spell that has a Material component with a cost specified or that consumes its Material component.",
    );
    const storyId = await ready(18, ["creature:brown-bear"]);
    shape(storyId, "creature:brown-bear");
    expect(castSpell(t.world, storyId, { personId: sam(), spell: "Guidance", targets: [sam()], choice: "Stealth" }, quiet).cast?.spell).toBe("Guidance");
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Stoneskin", targets: [sam()], slot: 4 }, quiet)).toThrow(
      "Stoneskin has a Material component with a price or one it uses up, and Beast Spells casts no such spell in a Beast's form. Leave the form under Features first.",
    );
    // The page is told which spells those are, and of nothing that holds every spell back.
    const view = castingView(t.world, storyId).find((c) => c.personId === sam())!;
    expect(view.barred).toBeUndefined();
    expect(view.spells.filter((s) => s.barred).map((s) => s.name)).toEqual(["Stoneskin"]);
    expect(view.spells.find((s) => s.name === "Stoneskin")?.barred).toContain("has a Material component with a price or one it uses up");
    const companion = usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.find((a) => a.id === "wild-companion");
    expect(companion?.why).toBe("");
    // In their own shape nothing is held back.
    useFeature(t.world, storyId, { personId: sam(), action: "wild-shape-end" }, quiet);
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.filter((s) => s.barred)).toEqual([]);
  });
});

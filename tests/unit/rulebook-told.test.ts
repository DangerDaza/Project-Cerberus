// What the narrator is told about someone who has a class: their class and
// level, where they come from, what they are armed with, the armour they set
// out in and a caster's spells, in one line of words and no numbers of the
// sheet. It stands right under the cast, in the part of the request that is
// read again at the cached price.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { characterOf, speciesIn } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { TOLD_HEAD, TOLD_SPELLS, TOLD_WEAPONS, toldBlock, toldOf, type ToldNames } from "../../src/shared/rulebook-told.ts";
import { watchRequests } from "../../src/server/ai/connect.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { setOwnSpecies } from "../../src/server/rulebook/species.ts";
import { sheetLines } from "../../src/server/rulebook/told.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const classes = book.ofKind("class") as ClassEntry[];
const tables: MakerBook = {
  armor: book.ofKind("armor") as ArmorEntry[],
  weapons: book.ofKind("weapon") as WeaponEntry[],
  spells: book.ofKind("spell") as SpellEntry[],
};
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const background = (name: string): BackgroundEntry => (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === name) ?? fail(`no background ${name}`);
const species = (name: string): SpeciesEntry => (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === name) ?? fail(`no species ${name}`);

/** A character as the steps make one, with the starting equipment of the letters given and nothing else answered. */
function made(className: string, level: number, more: { background?: string; species?: SpeciesEntry | null; equipment?: (string | null)[]; subclass?: boolean; spells?: string[]; cantrips?: string[] } = {}): Sheet {
  const c = cls(className);
  const b = more.background ? background(more.background) : null;
  const s = more.species ?? null;
  const plan = makerPlan(c, level, b, s, tables);
  const choices = {
    ...startChoices(plan),
    equipment: plan.equipment.map((_, i) => more.equipment?.[i] ?? null),
    subclass: more.subclass === true,
    spells: more.spells ?? [],
    cantrips: more.cantrips ?? [],
  };
  // A Wizard prepares spells from their spellbook: what is prepared here is in it.
  if (choices.spellbook) choices.spellbook = [...choices.spells];
  const sheet = makeCharacter(c, level, b, s, choices, tables, { full: true }).sheet;
  return { ...sheet, character: characterOf(c, level, b, s, choices) };
}

const NAMES: ToldNames = { cls: "Fighter", species: "Human", background: "Soldier", armor: "Chain Mail", shield: true };
const attack = (name: string) => ({ name, reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [], rider: "" });
const fighter = (level: number, subclass: boolean): Pick<Sheet, "character" | "attacks" | "casting"> => ({
  character: { cls: "class:fighter", level, background: "background:soldier", species: "species:human", choices: { ...startChoices(makerPlan(cls("Fighter"), level, null, null, tables)), subclass } },
  attacks: [attack("Longsword"), attack("Light Crossbow")],
});

describe("one person's line for the narrator", () => {
  it("says class, level, subclass, species, background, weapons and armour in words", () => {
    expect(toldOf(fighter(3, true), NAMES, true)).toBe(
      "a level 3 Fighter (Champion), a Human, a Soldier by background. Armed with a Longsword and a Light Crossbow. Set out in Chain Mail with a Shield.",
    );
  });

  it("names no subclass before level 3, or when none was taken", () => {
    expect(toldOf(fighter(2, true), NAMES, true)).toMatch(/^a level 2 Fighter, a Human/);
    expect(toldOf(fighter(5, false), NAMES, true)).toMatch(/^a level 5 Fighter, a Human/);
  });

  it("leaves out what the sheet does not say", () => {
    const bare: ToldNames = { cls: "Wizard", species: "", background: "", armor: "", shield: false };
    expect(toldOf({ character: { cls: "class:wizard", level: 1, background: null, species: null, choices: null } }, bare, true)).toBe("a level 1 Wizard.");
    expect(toldOf({ character: { cls: "class:wizard", level: 1, background: null, species: null, choices: null } }, { ...bare, species: "Elf", shield: true }, true)).toBe(
      "a level 1 Wizard, an Elf. Set out with a Shield.",
    );
    // A sheet with no class says nothing at all, whatever else it holds.
    expect(toldOf({ attacks: [attack("Bite")] }, bare, true)).toBe("");
    expect(toldOf(fighter(3, true), { ...NAMES, cls: "" }, true)).toBe("");
  });

  it("names a caster's spells, and counts the ones past the first twelve", () => {
    const names = Array.from({ length: TOLD_SPELLS + 3 }, (_, i) => `Spell ${i + 1}`);
    const caster = (spells: string[]): Pick<Sheet, "character" | "casting"> => ({
      character: { cls: "class:wizard", level: 5, background: null, species: null, choices: null },
      casting: { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) },
    });
    const bare: ToldNames = { cls: "Wizard", species: "", background: "", armor: "", shield: false };
    expect(toldOf(caster(["Fire Bolt", "Fireball", "Shield"]), bare, true)).toBe("a level 5 Wizard. Spells they have ready: Fire Bolt, Fireball and Shield.");
    const long = toldOf(caster(names), bare, true);
    expect(long).toContain(`Spell ${TOLD_SPELLS} and 3 more.`);
    expect(long).not.toContain(`Spell ${TOLD_SPELLS + 1}`);
  });

  it("names four weapons at most", () => {
    const many = { ...fighter(3, false), attacks: ["Longsword", "Dagger", "Handaxe", "Javelin", "Longbow", "Sling"].map(attack) };
    expect(TOLD_WEAPONS).toBe(4);
    expect(toldOf(many, NAMES, true)).toContain("Armed with a Longsword, a Dagger, a Handaxe, a Javelin and more besides.");
  });

  it("says nothing of weapons, armour or spells in a world played Light, which keeps none", () => {
    expect(toldOf(fighter(3, true), NAMES, false)).toBe("a level 3 Fighter (Champion), a Human, a Soldier by background.");
  });

  it("makes no part when nobody has a line", () => {
    expect(toldBlock([])).toBe("");
    expect(toldBlock([{ name: "Sam Calloway", words: "" }])).toBe("");
    expect(toldBlock([{ name: "Sam Calloway", words: "a level 1 Wizard." }])).toBe(`<sheets>\n${TOLD_HEAD}\n- Sam Calloway: a level 1 Wizard.\n</sheets>`);
  });
});

describe("what the narrator is told of the people of a story", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => {
    watchRequests(null);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const promptOf = (storyId: number) => {
    const last = t.play
      .getState(t.world, storyId)
      .messages.filter((m) => m.role === "narrator")
      .at(-1)!;
    return t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  };

  it("reads the armour from the starting equipment the steps kept, and the weapons from the sheet", async () => {
    setSetting(t.world, { mode: "full" });
    // A Fighter's equipment A is Chain Mail with a Greatsword; a Soldier's A has a Spear and a Shortbow.
    setSheet(t.world, sam(), made("Fighter", 3, { background: "Soldier", species: species("Human"), equipment: ["A", "A"], subclass: true }));
    const storyId = await startStory(t);
    const lines = sheetLines(t.world, storyId);
    expect(lines).toContain("- Sam Calloway: a level 3 Fighter (Champion), a Human, a Soldier by background. Armed with ");
    expect(lines).toContain("a Greatsword");
    expect(lines).toContain("Set out in Chain Mail.");
    // Sarah has no sheet: no line of hers.
    expect(lines).not.toContain("Sarah");
  });

  it("names a species the world made for itself", async () => {
    setSetting(t.world, { mode: "full" });
    const kept = setOwnSpecies(t.world, [{ name: "Mossling", about: "Small folk of the wet woods.", like: species("Halfling").id, speed: 25, traits: [] }]);
    const own = speciesIn(book.ofKind("species") as SpeciesEntry[], kept).find((s) => s.name === "Mossling") ?? fail("no Mossling");
    setSheet(t.world, sam(), made("Rogue", 1, { species: own, equipment: ["A"] }));
    const storyId = await startStory(t, []);
    expect(sheetLines(t.world, storyId)).toContain("- Sam Calloway: a level 1 Rogue, a Mossling.");
  });

  it("stands right under the cast, the same from reply to reply, and tells no number of the sheet", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), made("Fighter", 3, { background: "Soldier", equipment: ["A", "A"], subclass: true }));
    setSheet(t.world, walter(), made("Wizard", 5, { equipment: ["A"], cantrips: ["Fire Bolt", "Light"], spells: ["Fireball", "Shield"] }));
    // Sarah has numbers and no class.
    setSheet(t.world, sarah(), { scores: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2 });
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say(storyId, "I look around the kitchen.");
    const first = promptOf(storyId);
    expect(first.system.map((p) => p.label)).toEqual(["The narrator's rules", "The rule book", "The world", "The cast", "Their sheets", "Other people"]);
    const part = first.system.find((p) => p.label === "Their sheets")!.text;
    expect(part).toContain(TOLD_HEAD);
    expect(part).toContain("- Sam Calloway: a level 3 Fighter (Champion), a Soldier by background.");
    expect(part).toContain("- Walter Brask: a level 5 Wizard.");
    expect(part).toContain("Spells they have ready: ");
    expect(part).toContain("Fireball");
    expect(part).not.toContain("Sarah");
    // The only numbers in it are the two levels and the head's "1" and "20": no Hit Points, Armor Class, bonus or slot.
    const lines = part.split("\n").filter((l) => l.startsWith("- "));
    expect(lines.join(" ").match(/\d+/g)).toEqual(["3", "5"]);
    expect(part).not.toMatch(/Hit Points|Armor Class|spell slot/);
    // The same words with the next reply: the part is read again at the cached price.
    await say(storyId, "I put the kettle on.");
    expect(promptOf(storyId).system.find((p) => p.label === "Their sheets")!.text).toBe(part);
  });

  it("keeps the request's three marks, and is read again at the cached price", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), made("Fighter", 3, { background: "Soldier", equipment: ["A", "A"], subclass: true }));
    const asked: { label: string; text: string; cache: boolean }[][] = [];
    watchRequests((req) => {
      if (req.prompt.system[0]?.label !== "The narrator's rules") return;
      asked.push([...req.prompt.system, ...req.prompt.messages.flatMap((m) => m.parts)].map((p) => ({ label: p.label, text: p.text, cache: p.cache === true })));
    });
    const storyId = await startStory(t);
    await say(storyId, "I put the kettle on.");
    await say(storyId, "I sit down.");
    const [before, now] = [asked.at(-2)!, asked.at(-1)!];
    for (const req of asked) expect(req.filter((p) => p.cache)).toHaveLength(3);
    // Everything up to the last mark of the request before reads the same now: the sheets are among it.
    let same = 0;
    while (same < before.length && same < now.length && before[same]!.text === now[same]!.text) same++;
    const upTo = before.slice(0, same).findLastIndex((p) => p.cache);
    expect(now.slice(0, upTo + 1).map((p) => p.label).slice(0, 6)).toEqual(["The narrator's rules", "The rule book", "The world", "The cast", "Their sheets", "Other people"]);
    // With everyone in the story there is no list of other people, and the mark stands on the sheets.
    for (const p of t.world.listPeople()) t.play.setCast(t.world, storyId, { personId: p.id, present: true, state: "" });
    await say(storyId, "I let them all in.");
    expect(asked.at(-1)!.filter((p) => p.cache).map((p) => p.label)).toEqual(["The world", "Their sheets", "Player"]);
  });

  it("says nothing in a world that is not played by the rule book, or where nobody has a class", async () => {
    setSheet(t.world, sam(), made("Fighter", 3, { equipment: ["A"] }));
    const storyId = await startStory(t);
    expect(sheetLines(t.world, storyId)).toBe("");
    await say(storyId, "I look around the kitchen.");
    expect(promptOf(storyId).system.map((p) => p.label)).toEqual(["The narrator's rules", "The world", "The cast", "Other people"]);
    // Played by the book, with a sheet that names no class.
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2 });
    expect(sheetLines(t.world, storyId)).toBe("");
  });

  it("in a world played Light, tells class and level and nothing a fight needs", async () => {
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), made("Fighter", 3, { background: "Soldier", equipment: ["A", "A"], subclass: true }));
    const storyId = await startStory(t);
    expect(sheetLines(t.world, storyId)).toBe(`<sheets>\n${TOLD_HEAD}\n- Sam Calloway: a level 3 Fighter (Champion), a Soldier by background.\n</sheets>`);
  });
});

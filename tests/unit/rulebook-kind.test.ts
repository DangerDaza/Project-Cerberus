// What kind of creature somebody is, and the spells that are for one kind only (docs/rulebook.md R128). A sheet taken
// from a stat block brings its kind, a character is a Humanoid, and a spell for a Humanoid is not cast at a Skeleton.
// Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock, SpeciesEntry } from "../../src/shared/rulebook.ts";
import { CREATURE_KINDS, KIND_SPELLS, aKind, kindFrom, kindKeeps, kindOf, kindRule, kindSaid, readKind, spiritKind, wrongKind } from "../../src/shared/rulebook-kind.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { familiarOf } from "../../src/server/rulebook/familiar.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, playView, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { bringOpponents } from "../../src/server/rulebook/opponents.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (name: string): string => words(`spells/spell-descriptions/${name.toLowerCase().replace(/ /g, "-")}`);
const creatures = book.ofKind("creature") as CreatureEntry[];
const creature = (name: string): CreatureEntry => creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`);
/** The sheet of one of the book's stat blocks. */
const block = (name: string): Sheet => {
  const view = book.entry(creature(name).id)!;
  return sheetFromStatBlock(view.entry as CreatureEntry, view.statBlock).sheet;
};

const MEND = ' Their sheet does not say what they are, and anyone it does not say of is taken as a Humanoid: "Kind of creature" on their sheet changes it.';

describe("what the book says", () => {
  it("every creature has a type, and these are the fourteen", () => {
    const text = words("rules-glossary/rules-definitions/creature-type");
    expect(text).toContain("Every creature, including every player character, has a tag in the rules that identifies the type of creature it is. Most player characters are of the Humanoid type.");
    expect(text).toContain("The types don't have rules themselves, but some rules in the game affect creatures of certain types in different ways.");
    for (const kind of CREATURE_KINDS) expect(text).toContain(`\n${kind}\n`);
    expect(CREATURE_KINDS).toHaveLength(14);
  });

  it("a character's species says theirs, and every species in the book is Humanoid", () => {
    const text = words("character-origins/character-species/parts-of-a-species/creature-type");
    expect(text).toContain("A character's species determines the character's creature type");
    expect(text).toContain("is Humanoid; playable non-Humanoid species appear in other books.");
    const species = book.ofKind("species") as SpeciesEntry[];
    expect(species.length).toBeGreaterThan(5);
    for (const s of species) expect(s.creatureType).toBe("Humanoid");
  });

  it("in a Beast's form a Druid is what they were", () => {
    expect(words("classes/druid/druid-class-features/level-2-wild-shape")).toContain("Your game statistics are replaced by the Beast's stat block, but you retain your creature type");
  });

  it("a familiar is a spirit and no Beast, and a Wild Companion is Fey", () => {
    expect(spell("Find Familiar")).toContain("though it is a Celestial, Fey, or Fiend (your choice) instead of a Beast.");
    expect(words("classes/druid/druid-class-features/level-2-wild-companion")).toContain("When you cast the spell in this way, the familiar is Fey and disappears when you finish a Long Rest.");
  });

  it("each of the spells names its kind in its own words", () => {
    expect(spell("Charm Person")).toContain("One Humanoid you can see within range makes a Wisdom saving throw.");
    expect(spell("Hold Person")).toContain("Choose a Humanoid that you can see within range.");
    expect(spell("Calm Emotions")).toContain("Each Humanoid in a 20-foot-radius Sphere centered on a point you choose within range must succeed on a Charisma saving throw or be affected by one of the following effects");
    expect(spell("Animal Friendship")).toContain("Target a Beast that you can see within range.");
    expect(spell("Animal Messenger")).toContain("A Tiny Beast of your choice that you can see within range must succeed on a Charisma saving throw");
    expect(spell("Dominate Beast")).toContain("One Beast you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the duration.");
    expect(spell("Dominate Person")).toContain("One Humanoid you can see within range must succeed on a Wisdom saving throw or have the Charmed condition for the duration.");
    expect(spell("Planar Binding")).toContain("You attempt to bind a Celestial, an Elemental, a Fey, or a Fiend to your service.");
    expect(spell("Reincarnate")).toContain("You touch a dead Humanoid or a piece of one.");
    expect(spell("Raise Dead")).toContain("it wasn't Undead when it died.");
    expect(spell("Resurrection")).toContain("and wasn't Undead when it died.");
    // And each is a spell of the book.
    const names = new Set(book.ofKind("spell").map((s) => s.name.replace(/\u2019/g, "'")));
    for (const name of Object.keys(KIND_SPELLS)) expect(names.has(name), name).toBe(true);
  });
});

describe("in words", () => {
  it("every stat block of the book names a kind, tags and swarms too", () => {
    expect(creatures.length).toBeGreaterThan(300);
    for (const c of creatures) expect(kindFrom(c.type), `${c.name}: ${c.type}`).toBeDefined();
    expect(kindFrom("Undead")).toBe("Undead");
    expect(kindFrom("Fiend (Devil)")).toBe("Fiend");
    expect(kindFrom("Humanoid (Wizard)")).toBe("Humanoid");
    expect(kindFrom("Swarm of Tiny Beasts")).toBe("Beast");
    expect(kindFrom("Swarm of Tiny Undead")).toBe("Undead");
    // A choice the book leaves open: the first is taken, and the sheet's page changes it.
    expect(kindFrom("Celestial, Fey, or Fiend (Your Choice)")).toBe("Celestial");
    expect(kindFrom("")).toBeUndefined();
    expect(kindFrom(undefined)).toBeUndefined();
  });

  it("a sheet taken from a stat block brings its kind", () => {
    expect(block("Skeleton").kind).toBe("Undead");
    expect(block("Wolf").kind).toBe("Beast");
    expect(block("Imp").kind).toBe("Fiend");
    expect(block("Bandit").kind).toBe("Humanoid");
  });

  it("what somebody is: what their sheet says, else a Humanoid, else not known", () => {
    expect(kindOf(undefined)).toBe("Humanoid");
    expect(kindOf({})).toBe("Humanoid");
    expect(kindOf({ kind: "Dragon" })).toBe("Dragon");
    expect(kindOf({ kind: "Humanoid", challenge: { rating: "1", xp: 200 } })).toBe("Humanoid");
    // Taken from a stat block before a sheet kept its kind: the app does not know.
    expect(kindOf({ challenge: { rating: "1/4", xp: 50 } })).toBeUndefined();
    // A subclass's companion, whose file does not say.
    expect(kindOf({ companion: { of: 3, id: "beast-of-the-land" } })).toBeUndefined();
    // A familiar is a spirit in whatever form: the one its sheet says, and a Fey where it says none or a Beast.
    expect(kindOf({ familiar: { of: 3, form: "creature:owl" } })).toBe("Fey");
    expect(kindOf({ familiar: { of: 3, form: "creature:owl" }, kind: "Beast", challenge: { rating: "0", xp: 10 } })).toBe("Fey");
    expect(kindOf({ familiar: { of: 3, form: "creature:owl" }, kind: "Fiend" })).toBe("Fiend");
    expect(spiritKind("Celestial")).toBe("Celestial");
    expect(spiritKind("Beast")).toBeUndefined();
    expect(kindSaid({})).toBe(false);
    expect(kindSaid({ kind: "Ooze" })).toBe(true);
    expect(kindSaid({ familiar: { of: 3, form: "creature:owl" } })).toBe(true);
  });

  it("a kind is kept only in the book's own word", () => {
    expect(readKind("Undead")).toBe("Undead");
    expect(readKind("undead")).toBeUndefined();
    expect(readKind("Dragonish")).toBeUndefined();
    expect(readKind(3)).toBeUndefined();
  });

  it("the refusal names the kind the spell is for and the kind they are", () => {
    const hold = kindRule("Hold Person")!;
    expect(wrongKind("Hold Person", hold, "Walter Brask", "Undead", true)).toBe("Hold Person is for a Humanoid, and Walter Brask is an Undead.");
    expect(wrongKind("Hold Person", hold, "Walter Brask", "Humanoid", true)).toBe("");
    expect(wrongKind("Hold Person", hold, "Walter Brask", "Humanoid", false)).toBe("");
    // What the app does not know it holds nobody to.
    expect(wrongKind("Hold Person", hold, "Walter Brask", undefined, false)).toBe("");
    // Taken as a Humanoid only because their sheet does not say: the refusal says where it is changed.
    expect(wrongKind("Animal Friendship", kindRule("Animal Friendship")!, "Sarah", "Humanoid", false)).toBe(`Animal Friendship is for a Beast, and Sarah is a Humanoid.${MEND}`);
    expect(wrongKind("Planar Binding", kindRule("Planar Binding")!, "Sarah", "Humanoid", true)).toBe("Planar Binding is for a Celestial, an Elemental, a Fey or a Fiend, and Sarah is a Humanoid.");
    expect(wrongKind("Planar Binding", kindRule("Planar Binding")!, "Sarah", "Elemental", true)).toBe("");
    expect(wrongKind("Raise Dead", kindRule("Raise Dead")!, "Walter Brask", "Undead", true)).toBe("Raise Dead is not for an Undead, and Walter Brask is one.");
    expect(wrongKind("Raise Dead", kindRule("Raise Dead")!, "Walter Brask", "Humanoid", false)).toBe("");
    const messenger = kindRule("Animal Messenger")!;
    expect(wrongKind("Animal Messenger", messenger, "Callum Reyes", "Beast", true, "medium")).toBe("Animal Messenger is for a Tiny Beast, and Callum Reyes is Medium.");
    expect(wrongKind("Animal Messenger", messenger, "Callum Reyes", "Beast", true, "tiny")).toBe("");
    expect(wrongKind("Animal Messenger", messenger, "Callum Reyes", "Beast", true)).toBe("");
    expect(wrongKind("Animal Messenger", messenger, "Callum Reyes", "Undead", true, "tiny")).toBe("Animal Messenger is for a Tiny Beast, and Callum Reyes is an Undead.");
    expect(aKind("Ooze")).toBe("an Ooze");
    expect(aKind("Fey")).toBe("a Fey");
  });

  it("the form says it before the spell is cast, and a spell with no such word says nothing", () => {
    expect(kindKeeps(kindRule("Hold Person")!)).toBe("It is for a Humanoid: not cast at any other kind of creature.");
    expect(kindKeeps(kindRule("Animal Messenger")!)).toBe("It is for a Tiny Beast: not cast at any other kind of creature.");
    expect(kindKeeps(kindRule("Planar Binding")!)).toBe("It is for a Celestial, an Elemental, a Fey or a Fiend: not cast at any other kind of creature.");
    expect(kindKeeps(kindRule("Resurrection")!)).toBe("It is not for an Undead.");
    expect(kindRule("Fireball")).toBeUndefined();
    expect(kindRule("Hold Monster")).toBeUndefined();
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    // Every save fails.
    bookDice.d20 = () => 1;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const callum = (): number => personId(t.world, "Callum Reyes");
  const dawn = (): number => personId(t.world, "Dawn Reyes");
  const SCORES = { str: 10, dex: 12, con: 12, int: 16, wis: 16, cha: 10 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = ["Hold Person", "Charm Person", "Calm Emotions", "Animal Friendship", "Animal Messenger", "Find Familiar"];
  const casting = (ability = "int") => ({ ability, level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Sam casts; Sarah is a person with a sheet that says no kind; Walter is a Skeleton, Callum a Wolf and Dawn a Rat, each by its stat block. */
  const ready = async (): Promise<number> => {
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: SCORES, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    setSheet(t.world, walter(), block("Skeleton") as never);
    setSheet(t.world, callum(), block("Wolf") as never);
    setSheet(t.world, dawn(), block("Rat") as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes", "Dawn Reyes"]);
  };
  const cast = (storyId: number, name: string, targets: number[], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: name, targets, ...more }, quiet);
  const spent = (storyId: number): number[] => castingNow(t.world, storyId, sam()).spent;
  const dice = (storyId: number): number => t.play.getState(t.world, storyId).messages.flatMap((m) => m.dice ?? []).length;
  /** Whom the newest line of the dice cast its spell at. */
  const at = (roll: DiceRoll): unknown => ({ spell: roll.cast?.spell, targets: roll.cast?.results.map((x) => x.targetId) });

  it("a kept sheet keeps its kind, and the page is handed it", async () => {
    const storyId = await ready();
    expect(sheetOf(t.world, walter()).kind).toBe("Undead");
    expect(sheetIn(t.world, storyId, callum()).kind).toBe("Beast");
    expect(sheetOf(t.world, sarah()).kind).toBeUndefined();
    expect(playView(t.world, storyId)?.sheets[walter()]?.kind).toBe("Undead");
    // Said by hand, in the book's own word only.
    setSheet(t.world, sarah(), { ...sheetOf(t.world, sarah()), kind: "Giant" } as never);
    expect(sheetOf(t.world, sarah()).kind).toBe("Giant");
    setSheet(t.world, sarah(), { ...sheetOf(t.world, sarah()), kind: "Giantish" } as never);
    expect(sheetOf(t.world, sarah()).kind).toBeUndefined();
  });

  it("an opponent brought in from the rule book comes with its kind, and is held to it", async () => {
    const storyId = await ready();
    const [ogre] = bringOpponents(t.world, storyId, { list: [{ id: "creature:ogre", count: 1 }] }, { writing: false }, { book, setCast: (input) => t.play.setCast(t.world, storyId, input) });
    expect(sheetOf(t.world, ogre!.id).kind).toBe("Giant");
    expect(() => cast(storyId, "Hold Person", [ogre!.id])).toThrow(`Hold Person is for a Humanoid, and ${ogre!.name} is a Giant.`);
  });

  it("Hold Person is not cast at a Skeleton, and costs nothing when it is refused", async () => {
    const storyId = await ready();
    const before = dice(storyId);
    expect(() => cast(storyId, "Hold Person", [walter()])).toThrow("Hold Person is for a Humanoid, and Walter Brask is an Undead.");
    expect(spent(storyId).every((n) => !n)).toBe(true);
    expect(dice(storyId)).toBe(before);
    // At a person it is cast as ever.
    expect(at(cast(storyId, "Hold Person", [sarah()]))).toEqual({ spell: "Hold Person", targets: [sarah()] });
    expect(dice(storyId)).toBe(before + 1);
    expect(spent(storyId)[1]).toBe(1);
  });

  it("in a fight the refusal costs the turn nothing, and the next casting takes hold", async () => {
    const storyId = await ready();
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    for (let n = 0; n < 6 && fightNow(t.world, storyId)!.turn !== sam(); n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(() => cast(storyId, "Hold Person", [walter()])).toThrow("Hold Person is for a Humanoid, and Walter Brask is an Undead.");
    expect(turnLeftNow(t.world, storyId, sam())!.left.actions).toBe(1);
    expect(spent(storyId).every((n) => !n)).toBe(true);
    cast(storyId, "Hold Person", [sarah()]);
    expect(turnLeftNow(t.world, storyId, sam())!.left.actions).toBe(0);
    expect(lastingNow(t.world, storyId).filter((g) => g.what === "paralyzed").map((g) => g.personId)).toEqual([sarah()]);
  });

  it("with a higher slot every one of them has to be a Humanoid", async () => {
    const storyId = await ready();
    expect(() => cast(storyId, "Hold Person", [sarah(), walter()], { slot: 3 })).toThrow("Hold Person is for a Humanoid, and Walter Brask is an Undead.");
    expect(spent(storyId).every((n) => !n)).toBe(true);
  });

  it("Charm Person and Calm Emotions are not cast at a Wolf or a Skeleton", async () => {
    const storyId = await ready();
    expect(() => cast(storyId, "Charm Person", [callum()])).toThrow("Charm Person is for a Humanoid, and Callum Reyes is a Beast.");
    expect(() => cast(storyId, "Calm Emotions", [sarah(), walter()])).toThrow("Calm Emotions is for a Humanoid, and Walter Brask is an Undead.");
    expect(spent(storyId).every((n) => !n)).toBe(true);
    expect(() => cast(storyId, "Charm Person", [sarah()])).not.toThrow();
    expect(() => cast(storyId, "Calm Emotions", [sarah()], { choice: "Calm" })).not.toThrow();
  });

  it("Animal Friendship is for a Beast: not a person, and the refusal says where a sheet says otherwise", async () => {
    const storyId = await ready();
    expect(() => cast(storyId, "Animal Friendship", [sarah()])).toThrow(`Animal Friendship is for a Beast, and Sarah is a Humanoid.${MEND}`);
    expect(() => cast(storyId, "Animal Friendship", [walter()])).toThrow("Animal Friendship is for a Beast, and Walter Brask is an Undead.");
    expect(spent(storyId).every((n) => !n)).toBe(true);
    expect(() => cast(storyId, "Animal Friendship", [callum()])).not.toThrow();
    expect(spent(storyId)[0]).toBe(1);
  });

  it("Animal Messenger is for a Tiny Beast: not a Wolf, and a Rat will do", async () => {
    const storyId = await ready();
    expect(() => cast(storyId, "Animal Messenger", [callum()])).toThrow("Animal Messenger is for a Tiny Beast, and Callum Reyes is Medium.");
    expect(() => cast(storyId, "Animal Messenger", [sarah()])).toThrow("Animal Messenger is for a Tiny Beast, and Sarah is a Humanoid.");
    expect(() => cast(storyId, "Animal Messenger", [dawn()])).not.toThrow();
  });

  it("what a sheet says by hand is what they are", async () => {
    const storyId = await ready();
    setSheet(t.world, sarah(), { ...sheetOf(t.world, sarah()), kind: "Fiend" } as never);
    expect(() => cast(storyId, "Hold Person", [sarah()])).toThrow("Hold Person is for a Humanoid, and Sarah is a Fiend.");
    // A Skeleton whose page says it is a Humanoid after all is held.
    setSheet(t.world, walter(), { ...sheetOf(t.world, walter()), kind: "Humanoid" } as never);
    expect(at(cast(storyId, "Hold Person", [walter()]))).toEqual({ spell: "Hold Person", targets: [walter()] });
  });

  it("a sheet taken from a stat block before sheets kept a kind is held to nothing", async () => {
    const storyId = await ready();
    const { kind: _kind, ...old } = block("Skeleton");
    setSheet(t.world, walter(), old as never);
    expect(sheetOf(t.world, walter()).kind).toBeUndefined();
    expect(kindOf(sheetOf(t.world, walter()))).toBeUndefined();
    expect(() => cast(storyId, "Hold Person", [walter()])).not.toThrow();
    expect(() => cast(storyId, "Animal Friendship", [walter()])).not.toThrow();
  });

  it("a Druid in a Wolf's form is still a Humanoid", async () => {
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: 2,
      skills: ["nature"],
      expertise: [],
      saves: ["int", "wis"],
      tools: [],
      vitals: { ...vitals(17), deathSaves: true, hitDice: { count: 2, die: 8 } },
      attacks: [fists],
      casting: { ability: "wis", level: 2, slots: [3], pact: null, dc: null, attack: null, spells: [{ name: "Guidance", per: 0, asLevel: 0 }] },
      character: { cls: "class:druid", level: 2, background: null, species: null, choices: { method: "own", scores: SCORES, picks: {} } },
    } as never);
    // Walter casts at him.
    setSheet(t.world, walter(), { scores: SCORES, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting("wis") } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    useFeature(t.world, storyId, { personId: sam(), action: "wild-shape", choice: "creature:wolf" }, quiet);
    const now = sheetIn(t.world, storyId, sam());
    expect(now.shape?.name).toBe("Wolf");
    expect(now.kind).toBeUndefined();
    expect(kindOf(now)).toBe("Humanoid");
    expect(() => castSpell(t.world, storyId, { personId: walter(), spell: "Animal Friendship", targets: [sam()] }, quiet)).toThrow(`Animal Friendship is for a Beast, and Sam Calloway is a Humanoid.${MEND}`);
    expect(at(castSpell(t.world, storyId, { personId: walter(), spell: "Hold Person", targets: [sam()] }, quiet))).toEqual({ spell: "Hold Person", targets: [sam()] });
  });

  it("a familiar is a Fey unless its sheet says another spirit, in whatever form it comes", async () => {
    const storyId = await ready();
    cast(storyId, "Find Familiar", [], { choice: "Owl" });
    const it = familiarOf(t.world, sam()) ?? fail("Sam has no familiar.");
    expect(sheetOf(t.world, it.personId).kind).toBe("Fey");
    expect(() => cast(storyId, "Animal Friendship", [it.personId])).toThrow(`Animal Friendship is for a Beast, and ${it.name} is a Fey.`);
    expect(() => cast(storyId, "Hold Person", [it.personId])).toThrow(`Hold Person is for a Humanoid, and ${it.name} is a Fey.`);
    // Its page says it is a Celestial: it comes back as one in another form.
    setSheet(t.world, it.personId, { ...sheetOf(t.world, it.personId), kind: "Celestial" } as never);
    cast(storyId, "Find Familiar", [], { choice: "Cat" });
    const again = familiarOf(t.world, sam())!;
    expect(again.personId).toBe(it.personId);
    expect(again.link.form).toBe("creature:cat");
    expect(sheetOf(t.world, again.personId).kind).toBe("Celestial");
    expect(() => cast(storyId, "Animal Friendship", [it.personId])).toThrow(`Animal Friendship is for a Beast, and ${it.name} is a Celestial.`);
  });
});

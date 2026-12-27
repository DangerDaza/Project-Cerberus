// A Warlock's pacts and Eldritch Mind, which the app left to the player by hand (docs/rulebook.md R87). Each rule is
// held against the invocation's own sentence in the rule book, then made by the steps and played in a story.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArmorEntry, ClassEntry, RuleBlock, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { PACT_WORDS, pactAttack, type Attack } from "../../src/shared/rulebook-attack.ts";
import { characterOf, withPicks } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import { isPactWeapon, modifierWith } from "../../src/shared/rulebook-mastery.ts";
import { INVOCATIONS, PACT_DAMAGE, alwaysPrepared, classPicks, giftsOf, pactWeaponId, pactWeapons, pickState, type Picks } from "../../src/shared/rulebook-picks.ts";
import { pickGroup, pickHold, pickWhen } from "../../src/shared/rulebook-pick-swap.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { attacksWith } from "../../src/shared/rulebook-turn.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { ELDRITCH_MIND } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, keptSheet, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { askedOf } from "../../src/server/rulebook/pickswap.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { mostPrepared } from "../../src/server/rulebook/spellswap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  blocksOf(id)
    .map((b) => ("text" in b ? b.text : ""))
    .join(" ")
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");
const invocation = (name: string): string => words(`classes/warlock/eldritch-invocation-options/${name}`);
const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[] };
const warlock: ClassEntry = (book.ofKind("class") as ClassEntry[]).find((c) => c.name === "Warlock") ?? fail("no Warlock");
const MONDAY = "2026-01-05T08:00:00.000Z";

/** Charisma is their best; Strength is not. */
const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const BLADE = "pact-of-the-blade";
const TOME = "pact-of-the-tome";
const TOME_PICKS: Picks = { invocations: [TOME], "tome-cantrips": ["spell:guidance", "spell:fire-bolt", "spell:light"], "tome-rituals": ["spell:identify", "spell:detect-magic"] };
const asked = (level: number, picks: Picks) => classPicks({ cls: warlock.id, level, sub: true, picks, proficient: () => true, skills: [] }, tables);
/** A Warlock as the steps make them, with what they were made from. */
const made = (level: number, picks: Picks, more: Record<string, unknown> = {}) => {
  const choices = { ...startChoices(makerPlan(warlock, level, null, null, tables)), method: "own" as const, scores: SCORES, subclass: true, picks, ...more };
  const out = makeCharacter(warlock, level, null, null, choices, tables, { full: true });
  return { ...out, sheet: { ...out.sheet, character: characterOf(warlock, level, null, null, choices) }, origin: { cls: warlock, background: null, species: null, book: tables } };
};
const spellsOf = (sheet: Pick<Sheet, "casting">): string[] => (sheet.casting?.spells ?? []).map((s) => s.name);
const attackNamed = (sheet: Pick<Sheet, "attacks">, name: string): Attack | undefined => (sheet.attacks ?? []).find((a) => a.name === name);

describe("the book's words", () => {
  it("give Eldritch Mind Advantage on the throw to keep Concentration", () => {
    expect(invocation("eldritch-mind")).toBe("You have Advantage on Constitution saving throws that you make to maintain Concentration.");
    expect(INVOCATIONS.find((i) => i.id === "eldritch-mind")!.does).not.toMatch(/Tick/);
  });

  it("make a pact weapon a Simple or Martial Melee weapon, used with Charisma, in one of four damage types", () => {
    const text = invocation(BLADE);
    expect(text).toContain("As a Bonus Action, you can conjure a pact weapon in your hand\u2014a Simple or Martial Melee weapon of your choice with which you bond");
    expect(text).toContain("Until the bond ends, you have proficiency with the weapon");
    expect(text).toContain("Whenever you attack with the bonded weapon, you can use your Charisma modifier for the attack and damage rolls instead of using Strength or Dexterity");
    expect(text).toContain("you can cause the weapon to deal Necrotic, Psychic, or Radiant damage or its normal damage type");
    expect(PACT_DAMAGE.map((o) => o.name)).toEqual(["The weapon's own", "Necrotic", "Psychic", "Radiant"]);
    // Every Melee weapon of the Weapons table, and no Ranged one.
    const all = book.ofKind("weapon") as WeaponEntry[];
    const mine = pactWeapons(all);
    expect(mine.map((w) => w.name)).toEqual(expect.arrayContaining(["Dagger", "Quarterstaff", "Longsword", "Greatsword"]));
    expect(mine.every((w) => /^(Simple|Martial) Melee Weapons$/.test(w.category))).toBe(true);
    expect(mine).toHaveLength(all.filter((w) => !/Ranged/.test(w.category)).length);
    // Whatever the book lets change at any time is held to nothing.
    expect([pickWhen("warlock", "pact-weapon"), pickWhen("warlock", "pact-damage")]).toEqual([undefined, undefined]);
  });

  it("fill a Book of Shadows with three cantrips and two level 1 rituals of any list, when the book appears after a rest", () => {
    const text = invocation(TOME);
    expect(text).toContain("you conjure forth a book in your hand at the end of a Short or Long Rest");
    expect(text).toContain("When the book appears, choose three cantrips, and choose two level 1 spells that have the Ritual tag.");
    expect(text).toContain("The spells can be from any class's spell list, and they must be spells you don't already have prepared.");
    expect(text).toContain("While the book is on your person, you have the chosen spells prepared, and they function as Warlock spells for you.");
    expect([pickWhen("warlock", "tome-cantrips"), pickWhen("warlock", "tome-rituals")]).toEqual(["short-any", "short-any"]);
    // One book: the cantrips and the rituals are chosen together.
    expect([pickGroup("tome-cantrips"), pickGroup("tome-rituals")]).toEqual(["tome", "tome"]);
  });
});

describe("the questions of the steps", () => {
  it("ask for the pact weapon and its damage only with Pact of the Blade", () => {
    expect(asked(1, { invocations: ["eldritch-mind"] }).map((q) => q.id)).toEqual(["invocations"]);
    const list = asked(1, { invocations: [BLADE] });
    expect(list.map((q) => [q.id, q.feature, q.count])).toEqual([
      ["invocations", "Eldritch Invocations", 1],
      ["pact-weapon", "Pact of the Blade", 1],
      ["pact-damage", "Pact of the Blade", 1],
    ]);
    const weapons = list[1]!.options;
    expect(weapons.find((o) => o.id === "weapon:longsword")).toMatchObject({ name: "Longsword", does: "Martial Melee. 1d8 Slashing." });
    expect(weapons.some((o) => o.id === "weapon:longbow" || o.id === "weapon:dart")).toBe(false);
    expect(list[2]!.options.map((o) => o.id)).toEqual(["own", "necrotic", "psychic", "radiant"]);
    // Both are open until answered, and an answer that is not offered is named.
    expect(pickState(list, { invocations: [BLADE] }).open).toEqual(["Pact of the Blade: 1 more to choose.", "Pact of the Blade: 1 more to choose."]);
    expect(pickState(list, { invocations: [BLADE], "pact-weapon": ["weapon:longbow"] }).problems).toEqual(["Pact of the Blade: something chosen is not among its options. Choose again."]);
  });

  it("ask for the book's cantrips and rituals only with Pact of the Tome", () => {
    const list = asked(3, { invocations: [TOME] });
    expect(list.map((q) => [q.id, q.feature, q.count])).toEqual([
      ["invocations", "Eldritch Invocations", 3],
      ["tome-cantrips", "Pact of the Tome", 3],
      ["tome-rituals", "Pact of the Tome", 2],
    ]);
    const spells = book.ofKind("spell") as SpellEntry[];
    // Any class's list: every cantrip of the book, a Cleric's and a Wizard's among them.
    expect(list[1]!.options).toHaveLength(spells.filter((s) => s.level === 0).length);
    expect(list[1]!.options.map((o) => o.name)).toEqual(expect.arrayContaining(["Guidance", "Fire Bolt", "Eldritch Blast", "Druidcraft"]));
    // Level 1, with the Ritual tag, and nothing else.
    const rituals = list[2]!.options.map((o) => spells.find((s) => s.id === o.id) ?? fail(`no spell ${o.id}`));
    expect(rituals.every((s) => s.level === 1 && s.ritual)).toBe(true);
    expect(rituals.map((s) => s.name)).toEqual(expect.arrayContaining(["Detect Magic", "Find Familiar", "Identify", "Speak with Animals"]));
    expect(rituals).toHaveLength(spells.filter((s) => s.level === 1 && s.ritual).length);
    // The server asks a saved sheet the same, with each answer's name.
    const server = askedOf(made(3, TOME_PICKS).sheet.character!);
    expect(server.map((a) => a.id)).toEqual(["invocations", "tome-cantrips", "tome-rituals"]);
    expect(server[1]!.names["spell:guidance"]).toBe("Guidance");
  });
});

describe("what the steps write", () => {
  it("writes the pact weapon's attack with Charisma, proficient, in the damage chosen", () => {
    // A Warlock is proficient with Simple weapons only: the Longsword is theirs through the pact.
    const w = made(1, { invocations: [BLADE], "pact-weapon": ["weapon:longsword"], "pact-damage": ["radiant"] });
    expect(w.problems).toEqual([]);
    expect(attackNamed(w.sheet, "Longsword")).toEqual({
      name: "Longsword",
      reach: "melee",
      span: "reach 5 ft.",
      // Proficiency Bonus 2 and Charisma 16, in place of Strength 10.
      bonus: 5,
      damage: [{ count: 1, sides: 8, plus: 3, kind: "Radiant" }],
      rider: "Versatile (1d10). In two hands it deals 1d10. Pact weapon, made with their Charisma, dealing Radiant damage.",
    });
    expect(giftsOf({ cls: warlock.id, level: 1, sub: false, picks: w.sheet.character!.choices!.picks }, tables).pact).toEqual({ weapon: "weapon:longsword", kind: "Radiant" });
    // Its own damage type when that is chosen, or nothing is yet.
    const own = made(1, { invocations: [BLADE], "pact-weapon": ["weapon:longsword"], "pact-damage": ["own"] });
    expect(attackNamed(own.sheet, "Longsword")!.damage).toEqual([{ count: 1, sides: 8, plus: 3, kind: "Slashing" }]);
    expect(attackNamed(own.sheet, "Longsword")!.rider).toMatch(/Pact weapon, made with their Charisma\.$/);
    expect(made(1, { invocations: [BLADE], "pact-weapon": ["weapon:longsword"] }).open).toContain("Pact of the Blade: 1 more to choose.");
    // No weapon chosen, no attack; and no pact, no pact weapon.
    expect(made(1, { invocations: [BLADE] }).sheet.attacks ?? []).toEqual([]);
    expect(made(1, { invocations: ["eldritch-mind"], "pact-weapon": ["weapon:longsword"] }).sheet.attacks ?? []).toEqual([]);
    expect(pactWeaponId({ invocations: ["eldritch-mind"], "pact-weapon": ["weapon:longsword"] })).toBeUndefined();
  });

  it("uses Strength or Dexterity where that is the better one, and writes a weapon they carry once", () => {
    const strong = { scores: { ...SCORES, str: 18, cha: 12 }, proficiency: 2 };
    const sword = (book.ofKind("weapon") as WeaponEntry[]).find((x) => x.id === "weapon:longsword")!;
    expect(pactAttack(sword, strong)).toMatchObject({ bonus: 6, damage: [{ plus: 4, kind: "Slashing" }], rider: `Versatile (1d10). In two hands it deals 1d10. ${PACT_WORDS}.` });
    // The Dagger of the starting equipment is the pact weapon: one Dagger, the pact's, beside the Sickle.
    const w = made(1, { invocations: [BLADE], "pact-weapon": ["weapon:dagger"], "pact-damage": ["psychic"] }, { equipment: ["A"] });
    expect((w.sheet.attacks ?? []).map((a) => a.name)).toEqual(["Dagger", "Sickle"]);
    expect(attackNamed(w.sheet, "Dagger")).toMatchObject({ bonus: 5, damage: [{ count: 1, sides: 4, plus: 3, kind: "Psychic" }] });
    // The Sickle is not: Strength 10, with their Proficiency Bonus.
    expect(attackNamed(w.sheet, "Sickle")).toMatchObject({ bonus: 2, damage: [{ plus: 0, kind: "Slashing" }] });
  });

  it("has the book's cantrips and rituals always prepared, beside the spells they choose", () => {
    const w = made(3, TOME_PICKS, { cantrips: ["Eldritch Blast", "Guidance"], spells: ["Hex"] });
    expect(w.problems).toEqual([]);
    expect(alwaysPrepared({ cls: warlock.id, level: 3, sub: false, picks: TOME_PICKS }, tables)).toEqual(["Guidance", "Fire Bolt", "Light", "Identify", "Detect Magic"].map((name) => ({ name, from: "Pact of the Tome", per: 0, free: 0 })));
    expect(spellsOf(w.sheet)).toEqual(expect.arrayContaining(["Eldritch Blast", "Hex", "Guidance", "Fire Bolt", "Light", "Identify", "Detect Magic"]));
    // Guidance is the book's already, so it takes none of the Warlock's own two cantrips: one of those is open again.
    expect(w.open).toContain("Spells: 1 more cantrip.");
    // Without the pact the answers give nothing.
    expect(alwaysPrepared({ cls: warlock.id, level: 3, sub: false, picks: { ...TOME_PICKS, invocations: ["eldritch-mind"] } }, tables)).toEqual([]);
    // With no book of rules at hand nothing is named, as for every spell chosen in the steps.
    expect(alwaysPrepared({ cls: warlock.id, level: 3, sub: false, picks: TOME_PICKS })).toEqual([]);
  });

  it("changes the weapon and the book's spells on a saved sheet, between levels", () => {
    const blade = made(1, { invocations: [BLADE], "pact-weapon": ["weapon:longsword"], "pact-damage": ["own"] });
    const axe = withPicks(blade.sheet, blade.origin, { invocations: [BLADE], "pact-weapon": ["weapon:greataxe"], "pact-damage": ["necrotic"] }, true);
    expect((axe.attacks ?? []).map((a) => a.name)).toEqual(["Greataxe"]);
    expect(attackNamed(axe, "Greataxe")).toMatchObject({ bonus: 5, damage: [{ count: 1, sides: 12, plus: 3, kind: "Necrotic" }] });
    const tome = made(3, TOME_PICKS);
    const other = withPicks(tome.sheet, tome.origin, { ...TOME_PICKS, "tome-cantrips": ["spell:guidance", "spell:mending", "spell:light"], "tome-rituals": ["spell:identify", "spell:alarm"] }, true);
    expect(spellsOf(other)).toEqual(expect.arrayContaining(["Guidance", "Mending", "Light", "Identify", "Alarm"]));
    for (const name of ["Fire Bolt", "Detect Magic"]) expect(spellsOf(other)).not.toContain(name);
  });
});

describe("the pact weapon in play", () => {
  const sheet = (picks: Picks, level = 5): Sheet => ({ scores: SCORES, proficiency: 3, character: { cls: "class:warlock", level, background: null, species: null, choices: { method: "own", scores: SCORES, picks } } }) as unknown as Sheet;
  const at = (name: string): Pick<Attack, "name"> => ({ name });

  it("is the weapon chosen, or any Melee weapon for a sheet that names none", () => {
    const chosen = sheet({ invocations: [BLADE], "pact-weapon": ["weapon:longsword"] });
    expect([isPactWeapon(chosen, at("Longsword")), isPactWeapon(chosen, at("Longsword +1")), isPactWeapon(chosen, at("Dagger")), isPactWeapon(chosen, at("Claw"))]).toEqual([true, true, false, false]);
    // Charisma 16 (+3) for the pact weapon; Dexterity 14 (+2) for a Dagger that is not it.
    expect([modifierWith(chosen, at("Longsword")), modifierWith(chosen, at("Dagger"))]).toEqual([3, 2]);
    // A Finesse weapon that is the pact weapon is made with Charisma too.
    expect(modifierWith(sheet({ invocations: [BLADE], "pact-weapon": ["weapon:dagger"] }), at("Dagger"))).toBe(3);
    // A sheet saved before the steps asked: any Melee weapon, as it was, and never a Ranged one.
    const older = sheet({ invocations: [BLADE] });
    expect([isPactWeapon(older, at("Longsword")), isPactWeapon(older, at("Dagger")), isPactWeapon(older, at("Shortbow"))]).toEqual([true, true, false]);
    expect(modifierWith(older, at("Shortbow"))).toBe(2);
    // No pact, no Charisma.
    expect([isPactWeapon(sheet({ invocations: ["eldritch-mind"] }), at("Longsword")), modifierWith(sheet({ invocations: ["eldritch-mind"] }), at("Longsword"))]).toEqual([false, 0]);
  });

  it("has Thirsting Blade's second attack, and no other weapon has it", () => {
    const thirsty = sheet({ invocations: [BLADE, "thirsting-blade"], "pact-weapon": ["weapon:longsword"] });
    expect([attacksWith(thirsty, at("Longsword")), attacksWith(thirsty, at("Dagger")), attacksWith(thirsty, at("Unarmed Strike"))]).toEqual([2, 1, 1]);
    expect(attacksWith(sheet({ invocations: [BLADE, "thirsting-blade"] }), at("Dagger"))).toBe(2);
    expect(attacksWith(sheet({ invocations: [BLADE, "thirsting-blade", "devouring-blade"], "pact-weapon": ["weapon:longsword"] }, 12), at("Longsword"))).toBe(3);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: typeof bookDice.d20;
  let die: typeof bookDice.die;
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = { hpMax: 40, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const OWN = ["Eldritch Blast", "Chill Touch", "Hex", "Hold Person"];
  const BOOK = ["Guidance", "Fire Bolt", "Light", "Identify", "Detect Magic"];
  const sheet = (picks: Picks, spells: string[] = OWN, level = 3) => ({
    scores: SCORES,
    proficiency: 2,
    vitals,
    casting: { ability: "cha", level, slots: [], pact: { count: 2, level: 2 }, spells: spells.map((name) => ({ name })) },
    character: { cls: "class:warlock", level, background: null, species: null, choices: { method: "own", scores: SCORES, picks, subclass: false, cantrips: ["Eldritch Blast", "Chill Touch"], spells: ["Hex", "Hold Person"] } },
  });
  const save = (picks: Picks, spells?: string[]) => setSheet(t.world, sam(), sheet(picks, spells));
  const kept = () => keptSheet(t.world, sam());
  const later = (): void => {
    vi.setSystemTime(Date.now() + 60_000);
  };
  const rest = (storyId: number, kind: "short" | "long"): void => {
    later();
    takeRest(t.world, storyId, { kind, people: [{ personId: sam() }] }, quiet);
    later();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(MONDAY) });
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 15;
    bookDice.die = () => 3;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
    vi.useRealTimers();
  });

  it("gives Eldritch Mind's Advantage to the throw that keeps Concentration, and to no Warlock without it", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    setSheet(t.world, sarah(), { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 200 } });
    save({ invocations: ["eldritch-mind", "agonizing-blast", "devils-sight"] });
    // Sarah fails her saving throw, so the spell holds and Sam concentrates on it.
    bookDice.d20 = () => 2;
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [sarah()] }, quiet);
    bookDice.d20 = () => 15;
    const hit = changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 6 }, quiet);
    expect(hit.held).toMatchObject({ spell: "Hold Person", why: "damage", mode: "advantage", kept: true, dc: 10 });
    expect(hit.held!.because).toContain(ELDRITCH_MIND);
    expect(hit.held!.dice).toHaveLength(2);

    // Another Warlock, made anew without it: a plain roll.
    setSheet(t.world, sam(), { ...sheet({ invocations: ["agonizing-blast", "devils-sight", "misty-visions"] }), remade: true });
    const plain = changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 6 }, quiet);
    expect(plain.held).toMatchObject({ spell: "Hold Person", mode: "normal" });
    expect(plain.held!.because).not.toContain(ELDRITCH_MIND);
  });

  it("holds the book's spells until a rest ends, and then lets every one be chosen again", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save(TOME_PICKS, [...OWN, ...BOOK]);
    expect(kept().character?.pickedAt).toHaveProperty("tome");
    const others: Picks = { ...TOME_PICKS, "tome-cantrips": ["spell:guidance", "spell:mending", "spell:light"], "tome-rituals": ["spell:alarm", "spell:unseen-servant"] };
    const NEW = ["Guidance", "Mending", "Light", "Alarm", "Unseen Servant"];
    expect(() => save(others, [...OWN, ...NEW])).toThrow(
      "Pact of the Tome is chosen again when they finish a Short or a Long Rest, and they have finished none since it was last chosen. Fire Bolt, Identify and Detect Magic stay until then.",
    );
    // A Short Rest is enough: "at the end of a Short or Long Rest". Cantrips and rituals change together, all of them.
    rest(storyId, "short");
    save(others, [...OWN, ...NEW]);
    expect(kept().casting!.spells.map((s) => s.name)).toEqual([...OWN, ...NEW]);
    expect(kept().character?.choices?.picks["tome-rituals"]).toEqual(["spell:alarm", "spell:unseen-servant"]);
    // And then they stay until the next rest.
    expect(() => save(TOME_PICKS, [...OWN, ...BOOK])).toThrow(/^Pact of the Tome is chosen again when they finish a Short or a Long Rest/);
    // What the screens are told to show under the questions.
    const hold = pickHold("warlock", others, ["invocations", "tome-cantrips", "tome-rituals"], {}, { tome: "2026-01-05T09:00:00.000Z" })!;
    expect(hold.says["tome-cantrips"]).toBe("These stay as saved until they finish a Short or a Long Rest.");
    expect(pickHold("warlock", others, ["tome-cantrips", "tome-rituals"], { any: "2026-01-05T10:00:00.000Z" }, { tome: "2026-01-05T09:00:00.000Z" })!.says["tome-rituals"]).toBe("They have finished a rest: these can be chosen again.");
  });

  it("fills a book that is still open at any time, and counts its rituals against nothing", async () => {
    await startStory(t, ["Sarah"]);
    // A sheet from before the steps asked: the pact, and two rituals written by hand beside the Warlock's own spells.
    save({ invocations: [TOME] }, [...OWN, "Identify", "Detect Magic"]);
    // A Warlock of level 3 prepares four spells; the two rituals written by hand had room beside them.
    expect(mostPrepared(kept().character!)).toBe(6);
    // Answering what is still open replaces nothing, so it waits for no rest.
    save(TOME_PICKS, [...OWN, ...BOOK]);
    expect(kept().casting!.spells.map((s) => s.name)).toEqual([...OWN, ...BOOK]);
    // Chosen in the steps they are always prepared: the room is the class's own four again.
    expect(mostPrepared(kept().character!)).toBe(4);
  });

  it("lets the pact weapon and its damage change at any time", async () => {
    await startStory(t, ["Sarah"]);
    const blade = (weapon: string, kind: string): Picks => ({ invocations: [BLADE], "pact-weapon": [weapon], "pact-damage": [kind] });
    save(blade("weapon:longsword", "own"));
    save(blade("weapon:greataxe", "necrotic"));
    save(blade("weapon:greataxe", "radiant"));
    expect(kept().character?.choices?.picks).toMatchObject({ "pact-weapon": ["weapon:greataxe"], "pact-damage": ["radiant"] });
    // Nothing about it is kept as a time, and nothing is held.
    expect(kept().character?.pickedAt ?? {}).toEqual({});
    expect(pickHold("warlock", blade("weapon:greataxe", "radiant"), ["pact-weapon", "pact-damage"], {}, undefined)).toBeUndefined();
    // The invocation itself still waits for a level.
    expect(() => save({ invocations: [TOME] })).toThrow(/^Eldritch Invocations: one choice is replaced when they gain a level/);
  });
});

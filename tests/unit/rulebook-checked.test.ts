// The rules of Full, checked a second time against the rule book by someone
// who had not written them (docs/rulebook-check.md, R34). One test for each thing
// that was found to differ, with the book's own words beside it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BackgroundEntry, ClassEntry, RuleBlock, RuleTable, SpellEntry } from "../../src/shared/rulebook.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { CLASS_EXTRAS, martialArtsDie, sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { applyEvent, deathSaveTotal, eventLine, freshStanding, type BookEvent, type Standing } from "../../src/shared/rulebook-full.ts";
import type { FeatureId } from "../../src/shared/rulebook-features.ts";
import { planInitiative, throwInitiative } from "../../src/shared/rulebook-fight.ts";
import { BOOK_CONDITIONS, planCheck, plainSheet, throwCheck } from "../../src/shared/rulebook-play.ts";
import { SAVED_LATER, concentrationFreeFrom, effectDice, effectWords, lastsWith, type SpellEffect } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { castSpell, castingView, effectOf, spellLines } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { spellNamed, spellText, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const plain = (text: string): string => text.replace(/\u2019/g, "'");
const words = (id: string): string => plain(JSON.stringify(blocksOf(id)));
const spell = (name: string): SpellEntry => spellNamed(name) ?? fail(`no spell ${name}`);
const fx = (name: string): SpellEffect => effectOf(spell(name)) ?? fail(`nothing is read from ${name}`);
const said = (name: string): string => plain(spellText(spell(name)));

/** What a spell deals when cast so many spell slot levels above its own: "7d8 Force". */
const deals = (name: string, above: number, modifier = 0): string =>
  effectDice(fx(name), { above, casterLevel: 20, modifier })
    .damage.map((d) => `${d.count}d${d.sides}${d.plus ? `+${d.plus}` : ""} ${d.kind}`.trim())
    .join(", ");

/** Dice that fall in this order, and then keep falling as the last one did. */
const falls = (...rolls: number[]): (() => number) => {
  let i = 0;
  return () => rolls[Math.min(i++, rolls.length - 1)]!;
};

describe("what a spell's own words ask for", () => {
  it("rolls the damage a spell deals first, not what it does later or in another case", () => {
    expect(said("Conjure Elemental")).toContain("On failed save, the target takes 8d8 damage of the spirit's type");
    expect(fx("Conjure Elemental")).toMatchObject({ save: "dex", half: false, damage: [{ count: 8, sides: 8 }] });

    expect(said("Storm of Vengeance")).toContain("must succeed on a Constitution saving throw or take 2d6 Thunder damage");
    expect(fx("Storm of Vengeance")).toMatchObject({ save: "con", half: false, damage: [{ count: 2, sides: 6, kind: "Thunder" }] });

    // The first saving throw knocks them Prone. The 12d6 are a falling building's.
    expect(said("Earthquake")).toContain("each creature on the ground in the area makes a Dexterity saving throw. On a failed save, a creature has the Prone condition");
    expect(fx("Earthquake")).toMatchObject({ save: "dex", damage: [], half: false });
  });

  it("reads the forms the book writes with a word more or less", () => {
    expect(said("Freezing Sphere")).toContain("taking 10d6 Cold damage on failed save or half as much damage on a successful one");
    expect(fx("Freezing Sphere")).toMatchObject({ save: "con", half: true, damage: [{ count: 10, sides: 6, kind: "Cold" }] });
    expect(said("Spiritual Weapon")).toContain("make one melee spell attack");
    expect(fx("Spiritual Weapon")).toMatchObject({ attack: "melee", damage: [{ count: 1, sides: 8, kind: "Force", mod: true }] });
    expect(fx("Conjure Fey")).toMatchObject({ attack: "melee", damage: [{ count: 3, sides: 12, kind: "Psychic", mod: true }] });
    expect(fx("Dragon's Breath")).toMatchObject({ save: "dex", half: true, damage: [{ count: 3, sides: 6, kind: "" }] });
  });

  it("adds what a higher spell slot adds where the book names whose damage it is", () => {
    expect(said("Arcane Hand")).toContain("The damage of the Clenched Fist increases by 2d8");
    expect([deals("Arcane Hand", 0), deals("Arcane Hand", 2)]).toEqual(["5d8 Force", "9d8 Force"]);
    expect(said("Wall of Ice")).toContain("The damage the wall deals when it appears increases by 2d6");
    expect([deals("Wall of Ice", 0), deals("Wall of Ice", 1)]).toEqual(["10d6 Cold", "12d6 Cold"]);
    expect(said("Wall of Thorns")).toContain("Both types of damage increase by 1d8");
    expect([deals("Wall of Thorns", 0), deals("Wall of Thorns", 3)]).toEqual(["7d8 Piercing", "10d8 Piercing"]);
    expect(said("Spiritual Weapon")).toContain("The damage increases by 1d8 for every slot level above 2");
    expect([deals("Spiritual Weapon", 0, 3), deals("Spiritual Weapon", 1, 3)]).toEqual(["1d8+3 Force", "2d8+3 Force"]);
    expect([deals("Conjure Elemental", 1), deals("Freezing Sphere", 1), deals("Conjure Fey", 1, 4)]).toEqual(["9d8", "11d6 Cold", "4d12+4 Psychic"]);
  });

  it("knows the spells whose saving throw is not made at the casting, by the book's own words", () => {
    const LATER: Record<string, SpellEffect["when"]> = {
      "Power Word Stun": "later",
      "Searing Smite": "later",
      Sanctuary: "later",
      "Holy Aura": "later",
      Forcecage: "later",
      "Magic Circle": "later",
      "Detect Thoughts": "later",
      "Dispel Evil and Good": "later",
      "Magic Jar": "later",
      "Dragon\u2019s Breath": "later",
      "Delayed Blast Fireball": "end",
      // Nobody makes it as the guardian appears: it is for whoever comes to it, or starts a turn there.
      "Guardian of Faith": "later",
      // No saving throw: the attack is an action of its own, once the flame or the blade is in hand (R246).
      "Produce Flame": "later",
      "Flame Blade": "later",
    };
    const found: Record<string, string> = {};
    for (const e of book.ofKind("spell") as SpellEntry[]) {
      const effect = effectOf(e);
      if (effect && effect.when !== "cast") found[e.name] = effect.when;
    }
    expect(found).toEqual(LATER);
    // Every line of the list is in a spell it was written for.
    const all = Object.keys(LATER).map((name) => spellText(spell(name)));
    for (const line of SAVED_LATER) expect(all.some((text) => text.includes(line.words)), line.words).toBe(true);
    // An ordinary spell that goes on to ask again at the end of each turn is still saved against when it is cast.
    expect(fx("Hold Person").when).toBe("cast");
    expect(fx("Phantasmal Killer").when).toBe("cast");
  });

  it("halves Acid Arrow's damage on a miss, and says so beforehand", () => {
    expect(said("Acid Arrow")).toContain("On a miss, the arrow splashes the target with acid for half as much of the initial damage only");
    const effect = fx("Acid Arrow");
    expect(effect).toMatchObject({ attack: "ranged", half: true });
    expect(effectWords(effect, effectDice(effect, { above: 0, casterLevel: 5, modifier: 3 }), { dc: 14, bonus: 6 })).toBe(
      "A ranged spell attack, +6 to hit, against each target. On a hit: 4d4 Acid damage, half on a miss.",
    );
    expect((book.ofKind("spell") as SpellEntry[]).filter((e) => effectOf(e)?.attack && effectOf(e)?.half).map((e) => e.name)).toEqual(["Acid Arrow"]);
  });

  it("knows the two spells that need no Concentration from a higher spell slot", () => {
    const free = (book.ofKind("spell") as SpellEntry[]).filter((e) => concentrationFreeFrom(e) > 0).map((e) => [e.name, concentrationFreeFrom(e)]);
    expect(free).toEqual([
      ["Bestow Curse", 5],
      ["Major Image", 4],
    ]);
    expect(said("Bestow Curse")).toContain("If you use a level 5+ spell slot, the spell doesn't require Concentration");
    expect(said("Major Image")).toContain("without requiring Concentration, if cast with a level 4+ spell slot");
  });

  it("twelve spells last longer from a higher slot, and no other does", () => {
    expect(said("Bestow Curse")).toMatch(/level 4 spell slot, you can maintain Concentration on it for up to 10 minutes\. If you use a level 5\+ spell slot, the spell doesn't require Concentration, and the duration becomes 8 hours \(level 5.6 slot\) or 24 hours \(level 7.8 slot\)\. If you use a level 9 spell slot, the spell lasts until dispelled/);
    expect(said("Dominate Beast")).toContain("Your Concentration can last longer with a spell slot of level 5 (up to 10 minutes), 6 (up to 1 hour), or 7+ (up to 8 hours).");
    expect(said("Magic Circle")).toContain("The duration increases by 1 hour for each spell slot level above 3.");
    const c = (time: string): string => `Concentration, up to ${time}`;
    /** From the spell's own level up to 9. */
    const longer: Record<string, string[]> = {
      "Animal Messenger": ["24 hours", "72 hours", "120 hours", "168 hours", "216 hours", "264 hours", "312 hours", "360 hours"],
      "Bestow Curse": [c("1 minute"), c("10 minutes"), "8 hours", "8 hours", "24 hours", "24 hours", "Until dispelled"],
      "Dominate Beast": [c("1 minute"), c("10 minutes"), c("1 hour"), c("8 hours"), c("8 hours"), c("8 hours")],
      "Dominate Monster": [c("1 hour"), c("8 hours")],
      "Dominate Person": [c("1 minute"), c("10 minutes"), c("1 hour"), c("8 hours"), c("8 hours")],
      Geas: ["30 days", "30 days", "365 days", "365 days", "Until one of the spells named here ends it"],
      Hex: [c("1 hour"), c("4 hours"), c("8 hours"), c("8 hours"), c("24 hours"), c("24 hours"), c("24 hours"), c("24 hours"), c("24 hours")],
      "Hunter's Mark": [c("1 hour"), c("1 hour"), c("8 hours"), c("8 hours"), c("24 hours"), c("24 hours"), c("24 hours"), c("24 hours"), c("24 hours")],
      "Magic Circle": ["1 hour", "2 hours", "3 hours", "4 hours", "5 hours", "6 hours", "7 hours"],
      "Major Image": [c("10 minutes"), ...Array<string>(6).fill("Until dispelled")],
      "Mass Suggestion": ["24 hours", "10 days", "30 days", "366 days"],
      "Planar Binding": ["24 hours", "10 days", "30 days", "180 days", "366 days"],
    };
    const found: Record<string, string[]> = {};
    for (const s of book.ofKind("spell") as SpellEntry[]) {
      // A slot nobody knows is told as the heading has it.
      expect(lastsWith(s, 0)).toBe(s.duration);
      const by = s.level === 0 ? [] : Array.from({ length: 10 - s.level }, (_, i) => lastsWith(s, s.level + i));
      if (by.some((d) => d !== s.duration)) found[s.name.replace("’", "'")] = by;
    }
    expect(found).toEqual(longer);
  });
});

describe("Luck with two dice", () => {
  it("rolls one of them again and never both", () => {
    expect(words("playing-the-game/d20-tests/advantage-disadvantage/interactions-with-rerolls")).toContain("you can reroll or replace only one die, not both. You choose which one.");
    const halfling = { ...plainSheet(), features: ["luck" as FeatureId] };
    const ask = { kind: "check" as const, ability: "dex" as const, skill: "" as const, advantage: true, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false };
    // Both dice come up 1. The first is rolled again (6), the second stands.
    const check = throwCheck(planCheck(halfling, [], ask), 10, falls(1, 6, 1, 9));
    expect(check).toMatchObject({ dice: [6, 1], used: 6 });
    expect(check.notes).toEqual(["Luck: a 1 on the die was rolled again, and came up 6."]);
    // An attack and Initiative go through the same die, made anew for each roll.
    const initiative = planInitiative(0, ["Invisible"], { surprised: false, features: ["luck"] });
    expect(throwInitiative(initiative, falls(1, 6, 1, 9))).toMatchObject({ dice: [6, 1], used: 6 });
    expect(throwInitiative(initiative, falls(1, 6, 1, 9))).toMatchObject({ dice: [6, 1] });
  });
});

describe("falling and dying", () => {
  const blow = (more: Partial<Extract<BookEvent, { type: "damage" }>> = {}): BookEvent => ({
    type: "damage",
    personId: 1,
    who: "Ada",
    amount: 9,
    kind: "",
    taken: 9,
    crit: false,
    knockOut: false,
    max: 20,
    fate: "dies",
    because: [],
    ...more,
  });
  const out: Standing = { ...freshStanding(20), hp: 1, state: "out" };

  it("lets a melee attacker spare someone they have already knocked out", () => {
    expect(words("rules-glossary/rules-definitions/knocking-out-a-creature")).toContain("When you would reduce a creature to 0 Hit Points with a melee attack, you can instead reduce the creature to 1 Hit Point");
    const spared = applyEvent(out, blow({ knockOut: true }));
    expect(spared).toEqual(out);
    expect(eventLine(blow({ knockOut: true }), { before: out, after: spared, max: 20 })).toBe("Ada takes damage: a hard hurt. Ada is knocked out: unconscious, alive, and not dying.");
    // Without that choice the same blow kills a monster.
    expect(applyEvent(out, blow()).state).toBe("dead");
  });

  it("takes Exhaustion off a Death Saving Throw, and still goes by the die for a 1 and a 20", () => {
    expect(words("rules-glossary/rules-definitions/exhaustion-condition")).toContain("When you make a D20 Test, the roll is reduced by 2 times your Exhaustion level");
    const dying: Standing = { ...freshStanding(20), hp: 0, state: "dying" };
    const save = (rolled: number, off?: number): Extract<BookEvent, { type: "death-save" }> => ({ type: "death-save", personId: 1, who: "Ada", rolled, fate: "saves", ...(off ? { off } : {}) });
    expect(applyEvent(dying, save(11))).toMatchObject({ successes: 1, failures: 0 });
    expect(deathSaveTotal(save(11, 2))).toBe(9);
    expect(applyEvent(dying, save(11, 2))).toMatchObject({ successes: 0, failures: 1 });
    expect(applyEvent(dying, save(12, 2))).toMatchObject({ successes: 1, failures: 0 });
    // Reduced to 1 is not a 1 on the die, and reduced from a 20 still is a 20 on it.
    expect(applyEvent(dying, save(3, 2))).toMatchObject({ successes: 0, failures: 1 });
    expect(applyEvent(dying, save(1, 2))).toMatchObject({ successes: 0, failures: 2 });
    expect(applyEvent(dying, save(20, 4))).toMatchObject({ hp: 1, state: "up" });
    const after = applyEvent(dying, save(11, 2));
    expect(eventLine(save(11, 2), { before: dying, after, max: 20 })).toBe("Death Saving Throw for Ada: d20 rolled 11, minus 2 for Exhaustion, total 9. Failed. Ada is still unconscious and dying.");
    expect(eventLine(save(11), { before: dying, after: applyEvent(dying, save(11)), max: 20 })).toBe("Death Saving Throw for Ada: d20 rolled 11. Succeeded. Ada is still unconscious and dying.");
  });

  it("brings someone knocked out round at the end of a Short Rest, with the 1 Hit Point they have", () => {
    expect(words("playing-the-game/damage-and-healing/healing")).toContain("It then starts a Short Rest, at the end of which that condition ends on it.");
    // Kept as first aid that worked, which a version from before this can read too.
    const wake: BookEvent = { type: "aid", personId: 1, who: "Ada", rested: true };
    const up = applyEvent(out, wake);
    expect(up).toMatchObject({ hp: 1, state: "up" });
    expect(eventLine(wake, { before: out, after: up, max: 20 })).toBe("Ada comes round. Ada is now Bloodied: badly hurt.");
    const stable: Standing = { ...freshStanding(20), hp: 0, state: "stable" };
    expect(applyEvent(stable, wake)).toEqual(stable);
    expect(eventLine({ type: "aid", personId: 1, who: "Ada" }, { before: out, after: up, max: 20 })).toBe("First aid for Ada worked: they come round.");
  });
});

describe("a sheet started from a class", () => {
  const classes = book.ofKind("class") as ClassEntry[];
  const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
  const background = (name: string): BackgroundEntry => (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === name) ?? fail(`no background ${name}`);

  it("adds the Proficiency Bonus to a Criminal's Initiative, from the feat Alert, and names every other background's feat", () => {
    expect(words("feats/feat-descriptions/origin-feats/alert")).toContain("When you roll Initiative, you can add your Proficiency Bonus to the roll");
    // A Rogue has Dexterity 15 (+2). The Proficiency Bonus is +2 at level 1 and +3 at level 5.
    const one = sheetFromClass(cls("Rogue"), 1, background("Criminal"), null, { full: true });
    const five = sheetFromClass(cls("Rogue"), 5, background("Criminal"), null, { full: true });
    expect([one.sheet.vitals!.initiative, five.sheet.vitals!.initiative]).toEqual([4, 5]);
    expect(five.left).toContain("Initiative is +5: the Dexterity modifier, and the Proficiency Bonus from a Criminal's feat, Alert.");
    const soldier = sheetFromClass(cls("Rogue"), 5, background("Soldier"), null, { full: true });
    expect(soldier.sheet.vitals!.initiative).toBe(2);
    expect(soldier.left).toContain("A Soldier also has the feat Savage Attacker: once a turn, when they hit with a weapon, the app rolls the weapon's dice twice and the better roll stands.");
    expect(sheetFromClass(cls("Rogue"), 5, null, null, { full: true }).sheet.vitals!.initiative).toBe(2);
  });

  it("says a Monk's Unarmed Strike in a line, with the Martial Arts die of the Monk's own table", () => {
    const table = blocksOf("classes/monk/monk-class-features").concat(blocksOf("classes/monk")).find((b): b is RuleTable => b.type === "table" && b.title === "Monk Features") ?? fail("no Monk Features table");
    const at = table.columns.indexOf("Martial Arts");
    expect(table.rows).toHaveLength(20);
    for (const row of table.rows) expect(`1d${martialArtsDie(Number(row[0]))}`, `level ${row[0]}`).toBe(row[at]);
    expect(words("classes/monk/monk-class-features/level-1-martial-arts")).toContain("You can use your Dexterity modifier instead of your Strength modifier for the attack and damage rolls of your Unarmed Strikes");
    // Dexterity 15 (+2) and a Proficiency Bonus of +3 at level 5.
    expect(sheetFromClass(cls("Monk"), 5, null, null, { full: true }).left.join("\n")).toContain("Add it by hand under Attacks: +5 to hit, 1d8 + 2 Bludgeoning.");
    expect(sheetFromClass(cls("Fighter"), 5, null, null, { full: true }).left.join("\n")).not.toContain("Martial Arts");
  });

  it("says the two scores a Barbarian and a Monk gain at level 20", () => {
    for (const [name, text] of [
      ["Barbarian", "At level 20 Primal Champion raises Strength and Constitution by 4 each, to 25 at most. That is not added here."],
      ["Monk", "At level 20 Body and Mind raises Dexterity and Wisdom by 4 each, to 25 at most. That is not added here."],
    ] as const) {
      expect(words(CLASS_EXTRAS[name.toLowerCase()]!.raises!.section)).toMatch(/scores increase by 4, to a maximum of 25/);
      expect(sheetFromClass(cls(name), 20).left).toContain(text);
      expect(sheetFromClass(cls(name), 19).left).not.toContain(text);
    }
    // No other class has such a feature.
    const raising = book.sections.filter((s) => s.id.startsWith("classes/") && s.blocks.some((b) => b.type === "p" && /scores increase by 4/.test(b.text))).map((s) => s.id);
    expect(raising.sort()).toEqual(Object.values(CLASS_EXTRAS).flatMap((x) => (x.raises ? [x.raises.section] : [])).sort());
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(10);
    bookDice.die = () => 4;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const SPELLS = ["Acid Arrow", "Bestow Curse", "Bless", "Delayed Blast Fireball", "Flaming Sphere", "Hold Person", "Power Word Stun", "Sanctuary", "Scorching Ray", "Shatter", "Black Tentacles"];
  /** Sam casts with Wisdom 16 at Proficiency Bonus 3: spell save DC 14, +6 to hit. Sarah has 40 Hit Points and Armor Class 13. */
  const ready = async (features: FeatureId[] = []): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
      proficiency: 3,
      vitals: vitals(60),
      casting: { ability: "wis", level: 15, slots: [4, 3, 3, 3, 2, 1, 1, 1, 0], spells: SPELLS.map((name) => ({ name })) },
    });
    setSheet(t.world, sarah(), { vitals: vitals(40), features });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, { writing: false });
  const hurt = (storyId: number, who: number, amount: number, more: Record<string, unknown> = {}): DiceRoll =>
    changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, ...more }, { writing: false });
  const how = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const holding = (storyId: number): string => castingView(t.world, storyId).find((c) => c.personId === sam())!.holding;
  const last = (storyId: number): string => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text;
  const give = (who: number, kind: string, name = kind): void => {
    const card = BOOK_CONDITIONS.find((c) => c.name === kind)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  it("a casting whose saving throw comes later rolls none, and rolls it when it does", async () => {
    const storyId = await ready();
    // Sanctuary protects the one it is cast at. Whoever strikes at them saves, and that is later.
    const kept = cast(storyId, { spell: "Sanctuary", targets: [sarah()] });
    expect(kept.cast).toMatchObject({ how: "slot", slot: 1, rolled: [], results: [{ target: "Sarah", damage: [] }] });
    expect(kept.cast!.results[0]).not.toHaveProperty("save");
    expect(last(storyId)).toBe("Spell. Sam Calloway casts Sanctuary at Sarah.");
    const walter = personId(t.world, "Walter Brask");
    const struck = cast(storyId, { spell: "Sanctuary", targets: [walter], again: true });
    expect(struck.cast).toMatchObject({ how: "again", results: [{ target: "Walter Brask", save: { ability: "wis", dc: 14 } }] });
    // Nobody has to be named for a spell that rolls nothing.
    cast(storyId, { spell: "Bless" });
    expect(last(storyId)).toContain("Spell. Sam Calloway casts Bless");
    // A word of power is for one creature, and asks who.
    expect(() => cast(storyId, { spell: "Power Word Stun" })).toThrow("Say who Power Word Stun is cast at.");
  });

  it("rolls nothing more for a spell that ended with its Concentration, save one that acts as it ends", async () => {
    const storyId = await ready();
    cast(storyId, { spell: "Flaming Sphere", targets: [sarah()] });
    // Held: its next round may be rolled.
    expect(cast(storyId, { spell: "Flaming Sphere", targets: [sarah()], again: true }).cast).toMatchObject({ how: "again", slot: 2 });
    cast(storyId, { spell: "Bless" });
    expect(() => cast(storyId, { spell: "Flaming Sphere", targets: [sarah()], again: true })).toThrow("Sam Calloway is no longer concentrating on Flaming Sphere, so it has ended. It has to be cast again.");
    // A spell that needs no Concentration can still be rolled again. Its three rays go at somebody sturdier.
    const walter = personId(t.world, "Walter Brask");
    setSheet(t.world, walter, { vitals: vitals(200) });
    cast(storyId, { spell: "Scorching Ray", targets: [walter] });
    expect(cast(storyId, { spell: "Scorching Ray", targets: [walter], again: true }).cast!.how).toBe("again");
    // "When the spell ends, the bead explodes": its saving throw is made then.
    cast(storyId, { spell: "Delayed Blast Fireball" });
    cast(storyId, { stop: true });
    expect(holding(storyId)).toBe("");
    expect(cast(storyId, { spell: "Delayed Blast Fireball", targets: [sarah()], again: true }).cast!.results[0]!.save).toMatchObject({ ability: "dex" });
  });

  it("a caster hurt by their own new spell saves to keep that one, not the one it ended", async () => {
    expect(words("rules-glossary/rules-definitions/concentration")).toContain("You lose Concentration on an effect the moment you start casting a spell that requires Concentration");
    const storyId = await ready();
    cast(storyId, { spell: "Bless" });
    // 3d6 with every die a 4: 12, so a Constitution saving throw against 10. The first d20 is the save against the spell.
    bookDice.d20 = falls(2, 15);
    const kept = cast(storyId, { spell: "Black Tentacles", targets: [sam()] });
    expect(kept.cast).toMatchObject({ concentration: true, dropped: "Bless", results: [{ held: { spell: "Black Tentacles", why: "damage", dc: 10, kept: true } }] });
    expect(holding(storyId)).toBe("Black Tentacles");
    expect(last(storyId)).toMatch(/Sam Calloway keeps concentrating on Black Tentacles\. Sam Calloway is no longer concentrating on Bless\. It ends\. Sam Calloway is concentrating on Black Tentacles now\.$/);
    // And with nothing held before, there is a saving throw all the same. Lost, the line does not say they hold it.
    cast(storyId, { stop: true });
    bookDice.d20 = falls(2, 3);
    const lost = cast(storyId, { spell: "Black Tentacles", targets: [sam()] });
    expect(lost.cast!.results[0]!.held).toMatchObject({ spell: "Black Tentacles", kept: false });
    expect(holding(storyId)).toBe("");
    expect(last(storyId)).toMatch(/Sam Calloway loses concentration on Black Tentacles\. It ends\.$/);
    // A spell without Concentration still puts at stake the one they hold.
    cast(storyId, { spell: "Bless" });
    bookDice.d20 = falls(2, 15);
    expect(cast(storyId, { spell: "Shatter", targets: [sam()] }).cast!.results[0]!.held).toMatchObject({ spell: "Bless", kept: true });
  });

  it("Bestow Curse from a level 5 slot needs no Concentration, and leaves the spell they hold", async () => {
    const storyId = await ready();
    cast(storyId, { spell: "Bless" });
    expect(cast(storyId, { spell: "Bestow Curse", targets: [sarah()], slot: 5, choice: "Strength" }).cast).toMatchObject({ slot: 5, concentration: false, dropped: "" });
    expect(holding(storyId)).toBe("Bless");
    // The narrator is told how long it lasts now, and not that it hangs on anyone's Concentration.
    expect(spellLines(t.world, storyId)).toContain("What Bestow Curse does, in the rule book's words. Range: Touch. It lasts: 8 hours. You touch a creature");
    // It lasts without being held, so it can be rolled again.
    expect(cast(storyId, { spell: "Bestow Curse", targets: [sarah()], again: true }).cast!.how).toBe("again");
    expect(cast(storyId, { spell: "Bestow Curse", targets: [sarah()], slot: 4, choice: "Strength" }).cast).toMatchObject({ concentration: true, dropped: "Bless" });
    expect(holding(storyId)).toBe("Bestow Curse");
    const tenMinutes = "Range: Touch. It lasts: for as long as its caster concentrates, up to 10 minutes. You touch a creature";
    expect(spellLines(t.world, storyId)).toContain(tenMinutes);
    // And in the replies after it, for as long as it is held.
    t.play.send(t.world, storyId, { text: "We wait.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(spellLines(t.world, storyId)).toContain(tenMinutes);
  });

  it("Acid Arrow that misses still does half its damage", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(2);
    // 2 + 6 = 8 misses Armor Class 13. 4d4 with every die a 4 is 16, and half of it 8.
    const roll = cast(storyId, { spell: "Acid Arrow", targets: [sarah()] });
    expect(roll.cast!.results[0]).toMatchObject({ attack: { hit: false }, book: { type: "damage", taken: 8 } });
    expect(roll.cast!.results[0]!.attack!.because).toContain("Half the damage on a miss: 4d4 Acid: 4 + 4 + 4 + 4 = 16, halved.");
    expect(how(storyId, sarah()).hp).toBe(32);
    expect(last(storyId)).toContain("It misses. Even so, some of it reaches them: half the damage. Sarah takes Acid damage");
  });

  it("a Death Saving Throw counts Luck and Exhaustion the same from Hit Points and at the start of a turn in a fight", async () => {
    const storyId = await ready(["luck"]);
    give(sarah(), "Exhaustion", "Exhaustion 2");
    hurt(storyId, sarah(), 40);
    expect(how(storyId, sarah()).state).toBe("dying");
    // A 1 is rolled again and comes up 13; Exhaustion 2 takes 4 off, so 9 fails, and it is one failure and not two.
    bookDice.d20 = falls(1, 13);
    const byHand = changeHitPoints(t.world, storyId, { action: "death-save", personId: sarah() }, { writing: false });
    expect(byHand).toMatchObject({ rolled: 13, bonus: -4, total: 9, book: { type: "death-save", rolled: 13, lucky: true, off: 4 } });
    expect(how(storyId, sarah())).toMatchObject({ successes: 0, failures: 1 });
    // Sam goes first (20 against the 1 and its second roll), and the turn passes to Sarah.
    bookDice.d20 = falls(20, 5, 4);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, { writing: false });
    bookDice.d20 = falls(1, 15);
    fightDo(t.world, storyId, { do: "next" }, { writing: false });
    const inFight = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.dice!;
    expect(inFight).toMatchObject({ rolled: 15, bonus: -4, total: 11, book: { type: "death-save", rolled: 15, lucky: true, off: 4 } });
    expect(how(storyId, sarah())).toMatchObject({ successes: 1, failures: 1 });
    expect(last(storyId)).toContain("Death Saving Throw for Sarah: d20 rolled 15 (Luck: a 1 was rolled again), minus 4 for Exhaustion, total 11. Succeeded.");
  });

  it("someone who is down fails a Dexterity saving throw asked for from Check, and no feature of theirs helps", async () => {
    expect(words("rules-glossary/rules-definitions/unconscious-condition")).toContain("You automatically fail Strength and Dexterity saving throws");
    const storyId = await ready(["aura-of-protection", "danger-sense"]);
    const save = (ability: string): DiceRoll => rollCheckNow(t.world, storyId, { personId: sarah(), kind: "save", ability, dc: 5 }, { writing: false });
    expect(save("dex").check).toMatchObject({ mode: "advantage", success: true });
    hurt(storyId, sarah(), 40);
    expect(save("dex").check).toMatchObject({ dice: [], success: false });
    expect(save("dex").check!.because).toContain("Unconscious: this saving throw fails without a roll.");
    // A Wisdom saving throw is still rolled, without the Aura, which is "inactive while you have the Incapacitated condition".
    expect(save("wis")).toMatchObject({ bonus: 0, check: { dice: [10], success: true } });
    // In a world played the Light way nobody has Hit Points, and nothing changes.
    setSetting(t.world, { mode: "light" });
    expect(save("dex").check).toMatchObject({ success: true });
  });

  it("a Short Rest brings round someone knocked out who spends no Hit Point Die", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 40, { knockOut: true });
    expect(how(storyId, sarah())).toMatchObject({ hp: 1, state: "out" });
    const rest = takeRest(t.world, storyId, { kind: "short", people: [{ personId: sarah() }, { personId: sam() }] }, { writing: false }).rest!;
    expect(rest.results.map((r) => r.book?.type ?? "")).toEqual(["aid", ""]);
    expect(how(storyId, sarah())).toMatchObject({ hp: 1, state: "up" });
    expect(last(storyId)).toBe("Short Rest. Sarah and Sam Calloway rest for an hour, doing nothing strenuous, and nothing breaks it. Sarah comes round. Sarah is now Bloodied: badly hurt.");
    t.play.undo(t.world, storyId);
    expect(how(storyId, sarah()).state).toBe("out");
  });
});

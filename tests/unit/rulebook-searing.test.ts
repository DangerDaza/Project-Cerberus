// Searing Smite keeps burning (docs/rulebook.md R135): the fire as each of the target's turns begins, and the
// Constitution saving throw after it that ends the spell. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock, SpellEntry } from "../../src/shared/rulebook.ts";
import { startsCame, startsLabel } from "../../src/shared/rulebook-breakfree.ts";
import { GIVEN_CONDITIONS, GIVEN_IDS, givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SAVED_AT_START, SPELL_LEAVES, savedAtStart, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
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
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);

const SEARING = "Searing Smite";
const entryOf = (name: string): SpellEntry => (book.ofKind("spell") as SpellEntry[]).find((s) => s.name === name) ?? fail(`no spell ${name}`);

describe("what the book says", () => {
  it("Searing Smite: the fire as each of their turns begins, then the saving throw, and what each outcome does", () => {
    const said = spell("spell:searing-smite");
    expect(said).toContain("At the start of each of its turns until the spell ends, the target takes 1d6 Fire damage and then makes a Constitution saving throw.");
    expect(said).toContain("On a failed save, the spell continues. On a successful save, the spell ends.");
    expect(said).toContain("All the damage increases by 1d6 for each spell slot level above 1.");
    // A minute, and nobody concentrates on it.
    expect(entryOf(SEARING)).toMatchObject({ duration: "1 minute", concentration: false });
    expect(SPELL_LEAVES[SEARING]).toEqual({ on: "target", leaves: [{ what: "seared", until: "minute", starts: { count: 1, sides: 6, kind: "Fire", more: 1, save: "con" } }], most: 1, named: true });
  });

  it("it is the one spell on the list whose damage as a turn begins is followed by a saving throw", () => {
    expect(Object.keys(SPELL_LEAVES).filter(savedAtStart)).toEqual([SEARING]);
    expect(savedAtStart("Ensnaring Strike")).toBe(false);
    expect(savedAtStart("No such spell")).toBe(false);
  });
});

describe("in words and numbers", () => {
  const leaves = SPELL_LEAVES[SEARING]!.leaves;
  const to = { personId: 2, who: "Bo", speed: 30 };

  it("what it leaves: the fire, a d6 for each spell slot level, and the saving throw against the caster's spell save DC", () => {
    expect(givenFrom(leaves, to, 1, SEARING, { ability: "con", dc: 13 }, { held: false, dc: 13, above: 0 })).toEqual([
      { what: "seared", personId: 2, who: "Bo", by: 1, source: SEARING, until: "minute", starts: { count: 1, sides: 6, kind: "Fire", save: { ability: "con", dc: 13 } }, cast: true },
    ]);
    expect(givenFrom(leaves, to, 1, SEARING, undefined, { held: false, dc: 15, above: 2 })[0]!.starts).toEqual({ count: 3, sides: 6, kind: "Fire", save: { ability: "con", dc: 15 } });
    // Damage as a turn begins that no saving throw follows keeps none.
    expect(givenFrom(SPELL_LEAVES["Ensnaring Strike"]!.leaves, to, 1, "Ensnaring Strike", { ability: "str", dc: 13 }, { held: true, dc: 13, above: 0 })[0]!.starts).toEqual({ count: 1, sides: 6, kind: "Piercing" });
  });

  it("it is no condition, and it has its words", () => {
    expect(GIVEN_IDS).toContain("seared");
    expect(GIVEN_CONDITIONS as readonly string[]).not.toContain("seared");
    const g: Given = { what: "seared", personId: 2, who: "Bo", by: 1, source: SEARING, until: "minute", starts: { count: 2, sides: 6, kind: "Fire", save: { ability: "con", dc: 13 } } };
    expect(givenWords(g)).toBe("Searing Smite's fire is on Bo for a minute, taking 2d6 Fire damage as each of their turns begins, and then making a Constitution saving throw against 13 that ends it on a success.");
    expect(givenShort(g)).toBe("seared, burns each turn");
  });

  it("the forms say it before the spell is cast", () => {
    expect(spellKeeps(SEARING, "Ann", false)).toBe("Searing Smite's fire is on the target for a minute, taking 1d6 Fire damage as each of their turns begins, and then making a Constitution saving throw against the caster's spell save DC that ends it on a success.");
    expect(SAVED_AT_START).toBe('Its saving throw comes as each of their turns begins. In a fight the app deals that damage and rolls the saving throw by itself; outside one, tick "It is already cast" for it.');
  });

  it("the saving throw's label, and how it came out", () => {
    expect(startsLabel(SEARING)).toBe("Searing Smite, as their turn begins");
    expect(startsCame("Bo", SEARING, true)).toBe("Searing Smite ends: nothing of it is left on Bo.");
    expect(startsCame("Bo", SEARING, false)).toBe("Searing Smite goes on.");
  });

  it("a success lifts it", () => {
    const g: Given = { what: "seared", personId: 2, who: "Bo", by: 1, source: SEARING, until: "minute", starts: { count: 1, sides: 6, kind: "Fire", save: { ability: "con", dc: 13 } } };
    const cast: LastingLine = { fight: { type: "start", turn: 1, round: 1 } as never };
    const left: LastingLine = { gives: [g] };
    expect(lastingOf([cast, left]).map((x) => x.what)).toEqual(["seared"]);
    expect(lastingOf([cast, left, { lifts: [{ personId: 2, by: 1, source: SEARING }] }])).toEqual([]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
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
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): { text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Longsword"): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const on = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const sword = { name: "Longsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Slashing" as const }], rider: "" };
  const casting = () => ({ ability: "cha", level: 5, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [SEARING, "Divine Smite"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit, for 1d8 + 2 = 4. The spell save
   * DC is 11 (8 + 3 + 0) and nobody adds anything to a Constitution saving throw: a 10 fails, an 11 succeeds. Every
   * other die is a 2.
   */
  const ready = async (his: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [sword], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [sword] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [sword], ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  /** A fight with Sam and Sarah against Walter, on Sam's turn. */
  const begun = async (his: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's blow lands on Walter and Searing Smite goes with it; it is still Sam's turn. */
  const seared = async (his: Record<string, unknown> = {}, more: Record<string, unknown> = {}): Promise<{ storyId: number; made: DiceRoll }> => {
    const storyId = await begun(his);
    expect(hit(storyId, sam(), walter()).attack!.hit).toBe(true);
    return { storyId, made: cast(storyId, sam(), SEARING, [], more) };
  };

  it("the casting leaves the fire on whoever was hit, with the caster's spell save DC", async () => {
    const { storyId, made } = await seared();
    expect(made.cast!.results[0]).toMatchObject({ targetId: walter(), strike: { with: "Longsword" }, damage: [{ kind: "Fire", dice: [2], total: 2 }] });
    expect(made.gives).toEqual([{ what: "seared", personId: walter(), who: "Walter Brask", by: sam(), source: SEARING, until: "minute", starts: { count: 1, sides: 6, kind: "Fire", save: { ability: "con", dc: 11 } }, cast: true }]);
    expect(on(storyId, walter()).map((g) => g.what)).toEqual(["seared"]);
    // Nobody concentrates on it.
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())?.holding ?? "").toBe("");
  });

  it("as their turn begins they take the fire and then make the saving throw, each in a line of the app's own", async () => {
    const { storyId } = await seared();
    const before = hp(storyId, walter());
    until(storyId, sarah());
    const lines = dice(storyId).length;
    next(storyId);
    expect(turn(storyId)).toBe(walter());
    // The turn's own line, the fire, the saving throw.
    expect(dice(storyId).length).toBe(lines + 3);
    const [hurt, saved] = dice(storyId).slice(-2) as [{ text: string; dice: DiceRoll }, { text: string; dice: DiceRoll }];
    expect(hurt.dice.began).toBe(true);
    expect(hurt.dice.book).toMatchObject({ type: "damage", personId: walter(), amount: 2, kind: "Fire", taken: 2, from: SEARING });
    expect(hurt.text).toContain("Searing Smite: 1d6 as their turn begins, 2.");
    expect(saved.dice.began).toBe(true);
    expect(saved.dice.label).toBe("Searing Smite, as their turn begins");
    expect(saved.dice.check).toMatchObject({ personId: walter(), kind: "save", ability: "con", dc: 11, dice: [10], success: false });
    expect(saved.dice.check!.because).toContain("Searing Smite goes on.");
    expect(saved.dice.lifts).toBeUndefined();
    expect(saved.text).toContain("Saving throw for Walter Brask, Constitution");
    expect(hp(storyId, walter())).toBe(before - 2);
    expect(on(storyId, walter()).map((g) => g.what)).toEqual(["seared"]);
    // Take it back goes past both to the turn that was ended.
    expect(linesToTakeBack(t.world, storyId)).toBe(3);
    // And again as the next one begins.
    next(storyId);
    until(storyId, walter());
    expect(hp(storyId, walter())).toBe(before - 4);
    expect(last(storyId).dice.check).toMatchObject({ ability: "con", success: false });
  });

  it("a saving throw that succeeds ends the spell: the fire is dealt first, and nothing burns them after", async () => {
    const { storyId } = await seared();
    const before = hp(storyId, walter());
    until(storyId, sarah());
    bookDice.d20 = () => 11;
    next(storyId);
    const [hurt, saved] = dice(storyId).slice(-2) as [{ text: string; dice: DiceRoll }, { text: string; dice: DiceRoll }];
    expect(hurt.dice.book).toMatchObject({ type: "damage", amount: 2, kind: "Fire" });
    expect(saved.dice.check).toMatchObject({ ability: "con", dc: 11, dice: [11], success: true });
    expect(saved.dice.check!.because).toContain("Searing Smite ends: nothing of it is left on Walter Brask.");
    expect(saved.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: SEARING }]);
    expect(hp(storyId, walter())).toBe(before - 2);
    expect(on(storyId, walter())).toEqual([]);
    const lines = dice(storyId).length;
    next(storyId);
    until(storyId, walter());
    expect(hp(storyId, walter())).toBe(before - 2);
    // Three turns came round, and nothing else was written.
    expect(dice(storyId).length).toBe(lines + 3);
  });

  it("a higher spell slot adds a d6 to the hit's fire and to each turn's", async () => {
    const { storyId, made } = await seared({}, { slot: 3 });
    expect(made.cast!.results[0]!.damage).toMatchObject([{ kind: "Fire", dice: [2, 2, 2], total: 6 }]);
    expect(on(storyId, walter())[0]!.starts).toEqual({ count: 3, sides: 6, kind: "Fire", save: { ability: "con", dc: 11 } });
    const before = hp(storyId, walter());
    until(storyId, walter());
    expect(dice(storyId).at(-2)!.text).toContain("Searing Smite: 3d6 as their turn begins, 2 + 2 + 2 = 6.");
    expect(hp(storyId, walter())).toBe(before - 6);
  });

  it("Resistance to Fire halves each turn's as it halves the hit's", async () => {
    const { storyId } = await seared({ vitals: vitals(200, { resist: ["Fire"] }) });
    const before = hp(storyId, walter());
    until(storyId, walter());
    expect(dice(storyId).at(-2)!.dice.book).toMatchObject({ type: "damage", amount: 2, kind: "Fire", taken: 1 });
    expect(hp(storyId, walter())).toBe(before - 1);
  });

  it("whoever the smite itself killed is left nothing", async () => {
    // 5 Hit Points: the blow takes 4, and the smite's 2 kills.
    const { storyId, made } = await seared({ vitals: vitals(5) });
    expect(made.cast!.results[0]!.stood!.after.state).toBe("dead");
    expect(made.gives).toBeUndefined();
    expect(on(storyId, walter())).toEqual([]);
  });

  it("whoever the fire of a turn's beginning kills makes no saving throw", async () => {
    // 7 Hit Points: the blow takes 4, the smite 2, and the fire as their turn would begin the last one.
    const { storyId } = await seared({ vitals: vitals(7) });
    expect(hp(storyId, walter())).toBe(1);
    until(storyId, sarah());
    next(storyId);
    const lines = dice(storyId);
    expect(lines.some((l) => l.dice.began && l.dice.book?.type === "damage" && l.dice.book.personId === walter() && l.dice.stood?.after.state === "dead")).toBe(true);
    expect(lines.some((l) => l.dice.check?.personId === walter())).toBe(false);
  });

  it("a die of the saving throw thrown again with Heroic Inspiration makes it again as the same saving throw", async () => {
    const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
    const { storyId } = await seared(human);
    const before = hp(storyId, walter());
    until(storyId, walter());
    expect(last(storyId).dice.check).toMatchObject({ ability: "con", dice: [10], success: false });
    const [his] = inspireView(t.world, storyId);
    expect(his).toMatchObject({ personId: walter(), dice: [{ sides: 20, n: 10 }] });
    // Thrown again it is a 15: the same saving throw, which now ends the spell. The fire is not dealt a second time.
    bookDice.d20 = () => 15;
    throwAgain(t.world, storyId, { messageId: his!.messageId, at: his!.dice[0]!.at }, quiet);
    const again = last(storyId);
    expect(again.dice.began).toBe(true);
    expect(again.dice.label).toBe("Searing Smite, as their turn begins");
    expect(again.dice.check).toMatchObject({ ability: "con", dc: 11, success: true });
    expect(again.dice.check!.because).toContain("Searing Smite ends: nothing of it is left on Walter Brask.");
    expect(again.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: SEARING }]);
    expect(again.dice.inspired).toMatchObject({ personId: walter(), was: 10, now: 15 });
    expect(hp(storyId, walter())).toBe(before - 2);
    expect(on(storyId, walter())).toEqual([]);
    expect(turn(storyId)).toBe(walter());
  });

  it('"It is already cast" still rolls the saving throw by hand, and a success takes the fire off them', async () => {
    const { storyId } = await seared();
    // On a later turn of Sam's: Walter's own saving throw failed meanwhile.
    next(storyId);
    until(storyId, sam());
    expect(on(storyId, walter()).map((g) => g.what)).toEqual(["seared"]);
    bookDice.d20 = () => 11;
    const made = cast(storyId, sam(), SEARING, [walter()], { again: true });
    expect(made.cast!.results[0]!.save).toMatchObject({ ability: "con", success: true });
    expect(made.lifts).toEqual([{ personId: walter(), by: sam(), source: SEARING }]);
    expect(on(storyId, walter())).toEqual([]);
  });

  it("outside a fight there are no turns, and nothing of it is kept", async () => {
    const storyId = await ready();
    expect(hit(storyId, sam(), walter()).attack!.hit).toBe(true);
    const made = cast(storyId, sam(), SEARING);
    expect(made.cast!.results[0]!.damage).toMatchObject([{ kind: "Fire", total: 2 }]);
    expect(made.gives).toBeUndefined();
    expect(on(storyId, walter())).toEqual([]);
  });

  it("the form says what the app will do", async () => {
    const storyId = await begun();
    const view = castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === SEARING)!;
    expect(view.keeps).toBe("Searing Smite's fire is on the target for a minute, taking 1d6 Fire damage as each of their turns begins, and then making a Constitution saving throw against the caster's spell save DC that ends it on a success.");
  });
});

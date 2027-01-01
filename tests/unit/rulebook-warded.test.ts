// Sanctuary played by the app: the ward on whoever it is cast on, the Wisdom saving throw of whoever aims an attack
// roll or a damaging spell at them, and the attack or spell that goes to somebody else or is lost
// (docs/rulebook.md R102). Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { FightEvent } from "../../src/shared/rulebook-fight.ts";
import { givenWords, lastingOf, rolledIn, savedIn, shownIn, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { plainSheet } from "../../src/shared/rulebook-play.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps, spellMost } from "../../src/shared/rulebook-spell-leaves.ts";
import { castHead } from "../../src/shared/rulebook-spells.ts";
import { attackCost, reaimed, turnsLeft, type Spends, type Turned } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { inspired } from "../../src/server/rulebook/dice.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { spellNamed, spellText, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { fillsArea, passedWhy, turnedSays, turnedWhy, wardOn } from "../../src/server/rulebook/ward.ts";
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
/** A section's words as the book prints them, with a plain apostrophe and minus sign and no marks for italics. */
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
/** The same for a spell, and what its entry says of it. */
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const entry = (id: string): { duration: string; castingTime: string; level: number; concentration: boolean } => (book.entry(id) ?? fail(`no entry ${id}`)).entry as never;

describe("what the book says", () => {
  it("Sanctuary wards a creature for a minute: whoever aims an attack roll or a damaging spell at them saves or loses it", () => {
    const text = spell("spell:sanctuary");
    expect(text).toContain("You ward a creature within range. Until the spell ends, any creature who targets the warded creature with an attack roll or a damaging spell must succeed on a Wisdom saving throw or either choose a new target or lose the attack or spell.");
    expect(text).toContain("This spell doesn't protect the warded creature from areas of effect.");
    expect(text).toContain("The spell ends if the warded creature makes an attack roll, casts a spell, or deals damage.");
    expect(entry("spell:sanctuary")).toMatchObject({ level: 1, castingTime: "Bonus Action", duration: "1 minute", concentration: false });
    expect(SPELL_LEAVES.Sanctuary).toEqual({ on: "target", leaves: [{ what: "warded", until: "minute", shows: true }], most: 1 });
    // "a creature": one, whatever the spell slot.
    expect(text).not.toContain("additional");
    expect([1, 3].map((slot) => spellMost("Sanctuary", 1, slot))).toEqual([1, 1]);
  });

  it("an area of effect has one of six shapes", () => {
    const text = words("rules-glossary/rules-definitions/area-of-effect");
    expect(text).toContain("The descriptions of many spells and other features specify that they have an area of effect, which typically has one of six shapes.");
    for (const shape of ["Cone", "Cube", "Cylinder", "Emanation", "Line", "Sphere"]) expect(text).toContain(shape);
  });

  it("a spell that fills an area says so in its own words, and one aimed at a creature does not", () => {
    const fills = (name: string): boolean => fillsArea(name, spellText(spellNamed(name) ?? fail(`no spell ${name}`)));
    // One spell for each shape, and a wall.
    expect(spell("spell:burning-hands")).toContain("15-foot Cone");
    expect(spell("spell:thunderwave")).toContain("15-foot Cube");
    expect(spell("spell:moonbeam")).toContain("Cylinder");
    expect(spell("spell:spirit-guardians")).toContain("Emanation");
    expect(spell("spell:lightning-bolt")).toContain("100-foot-long, 5-foot-wide Line");
    expect(spell("spell:fireball")).toContain("20-foot-radius Sphere");
    expect(["Burning Hands", "Thunderwave", "Moonbeam", "Spirit Guardians", "Lightning Bolt", "Fireball", "Shatter", "Wall of Fire", "Ice Storm"].map(fills)).toEqual(Array.from({ length: 9 }, () => true));
    expect(["Sacred Flame", "Magic Missile", "Inflict Wounds", "Hellish Rebuke", "Dissonant Whispers", "Vicious Mockery", "Mind Spike", "Blight", "Harm", "Finger of Death"].map(fills)).toEqual(Array.from({ length: 10 }, () => false));
    // Disintegrate names a Cube only for the thing it can destroy: "a Large or smaller nonmagical object or a creation of magical force".
    expect(spell("spell:disintegrate")).toContain("The target can be a creature, a nonmagical object, or a creation of magical force");
    expect(fills("Disintegrate")).toBe(false);
  });
});

describe("read from the lines", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const dee = 4;
  const ward = (more: Partial<Given> = {}): Given => ({ ...givenFrom(SPELL_LEAVES.Sanctuary!.leaves, { personId: bo, who: "Bo", speed: 30 }, ann, "Sanctuary", undefined, { held: false })[0]!, amount: 13, ...more });
  const fight: LastingLine = { fight: { type: "start", turn: ann, fighters: [ann, bo, cy, dee].map((personId) => ({ personId, side: personId < 3 ? "with" : "against" })) } } as LastingLine;
  const hurt = (personId: number): NonNullable<LastingLine["book"]> => ({ type: "damage", personId, taken: 3 });
  const on = (lines: (LastingLine | null)[]): string[] => lastingOf(lines).map((g) => `${g.source} on ${g.who}`);

  it("the ward is a thing a line can keep, with words for the screen", () => {
    expect(ward()).toEqual({ what: "warded", personId: bo, who: "Bo", by: ann, source: "Sanctuary", until: "minute", shows: true, cast: true, amount: 13 });
    expect(givenWords(ward())).toBe("Bo is warded (an attack roll or a damaging spell aimed at them first takes a Wisdom saving throw against 13, or it goes to somebody else or is lost) for a minute, until they attack, do damage or cast a spell.");
    expect(givenShort(ward())).toBe("warded");
    expect(spellKeeps("Sanctuary", "Ann", false)).toBe("The target is warded (an attack roll or a damaging spell aimed at them first takes a Wisdom saving throw against the caster's spell save DC, or it goes to somebody else or is lost) for a minute, until they attack, do damage or cast a spell.");
  });

  it("it is kept in a fight, and ends when the warded one attacks, casts a spell or deals damage", () => {
    const given: LastingLine = { gives: [ward()] };
    // Its minute is counted in rounds, and there are rounds only in a fight.
    expect(on([given])).toEqual([]);
    expect(on([fight, given])).toEqual(["Sanctuary on Bo"]);
    expect(on([fight, given, { attack: { personId: bo, targetId: cy, how: "melee", hit: false } }])).toEqual([]);
    expect(on([fight, given, { cast: { personId: bo, spell: "Bless", how: "slot", results: [] } }])).toEqual([]);
    expect(on([fight, given, { use: { personId: bo, action: "something", results: [{ book: hurt(cy) }] } }])).toEqual([]);
    // What anyone else does ends nothing, an attack on the warded one among it.
    expect(on([fight, given, { attack: { personId: cy, targetId: bo, how: "melee", hit: true }, book: hurt(bo) }])).toEqual(["Sanctuary on Bo"]);
    expect(on([fight, given, { cast: { personId: ann, spell: "Bless", how: "slot", results: [] } }])).toEqual(["Sanctuary on Bo"]);
    // And it is over with the fight.
    expect(on([fight, given, { fight: { type: "end" } } as LastingLine])).toEqual([]);
  });

  it("the casting that wards its own caster does not end it; their next spell does", () => {
    const self: LastingLine = { cast: { personId: ann, spell: "Sanctuary", how: "slot", results: [] }, gives: [ward({ personId: ann, who: "Ann" })] };
    expect(on([fight, self])).toEqual(["Sanctuary on Ann"]);
    expect(on([fight, self, { cast: { personId: ann, spell: "Bless", how: "slot", results: [] } }])).toEqual([]);
  });

  const turned = (more: Partial<Turned> = {}): Turned => ({ personId: cy, who: "Cy", targetId: bo, target: "Bo", source: "Sanctuary", by: ann, kind: "attack", name: "Claw", ...more });
  const spends = (personId: number, ...costs: Spends["costs"]): Spends => ({ personId, costs });
  const turn = (id: number): { fight: FightEvent } => ({ fight: { type: "turn", turn: id, who: "", round: 1, fresh: false, skipped: [], note: "" } });
  const claw = { name: "Claw", rider: "" };

  it("a turned line is nobody's attack and nobody's spell, and its saving throw is whoever aimed's", () => {
    const attack: LastingLine = { check: { personId: cy, dice: [7], kind: "save" }, turned: turned() };
    const cast: LastingLine = { cast: { personId: cy, spell: "Fire Bolt", how: "cantrip", results: [] }, turned: turned({ kind: "spell", name: "Fire Bolt" }) };
    expect([savedIn(attack), savedIn(cast)]).toEqual([[cy], [cy]]);
    expect([rolledIn(attack), rolledIn(cast)]).toEqual([[cy], [cy]]);
    // No attack roll was made, so nothing an attack roll gives up is given up. A spell was cast all the same.
    expect(shownIn(attack)).toEqual([]);
    expect(shownIn(cast)).toEqual([cy]);
  });

  it("the turn remembers what was turned and from whom, until the next attack, the next spell or the next turn", () => {
    const lost = { turned: turned(), spends: spends(cy, "attack") };
    const left = (lines: Parameters<typeof turnsLeft>[0]) => turnsLeft(lines)(cy).turned;
    expect(left([turn(cy), lost])).toEqual({ kind: "attack", name: "Claw", from: [bo] });
    expect(left([turn(cy), lost, { attack: { personId: cy, targetId: dee, how: "melee", name: "Claw" }, spends: spends(cy) }])).toBeUndefined();
    expect(left([turn(cy), lost, turn(dee), turn(cy)])).toBeUndefined();
    // Somebody else's attack ends nothing of theirs, and a spell of their own does not end a turned attack.
    expect(left([turn(cy), lost, { attack: { personId: dee, targetId: bo, how: "melee", name: "Claw" } }])).toEqual({ kind: "attack", name: "Claw", from: [bo] });
    expect(left([turn(cy), lost, { cast: { personId: cy, spell: "Bless", dropped: "", results: [] }, spends: spends(cy, "bonus") }])).toEqual({ kind: "attack", name: "Claw", from: [bo] });
    // A spell keeps the level it was cast at.
    expect(left([turn(cy), { cast: { personId: cy, spell: "Inflict Wounds", dropped: "", results: [] }, turned: turned({ kind: "spell", name: "Inflict Wounds", slot: 2 }), spends: spends(cy, "magic", "slot") }])).toEqual({ kind: "spell", name: "Inflict Wounds", from: [bo], slot: 2 });
  });

  it("turned again at the new target it is still the same one, and goes back to nobody it was turned from", () => {
    const lost = { turned: turned(), spends: spends(cy, "attack") };
    const again = { turned: turned({ targetId: ann, target: "Ann" }), spends: spends(cy) };
    expect(turnsLeft([turn(cy), lost, again])(cy).turned).toEqual({ kind: "attack", name: "Claw", from: [bo, ann] });
    // Paid for anew, it is a new attack: only the last one it was turned from is kept.
    const anew = { turned: turned({ targetId: ann, target: "Ann" }), spends: spends(cy, "attack") };
    expect(turnsLeft([turn(cy), lost, anew])(cy).turned).toEqual({ kind: "attack", name: "Claw", from: [ann] });
  });

  it("an attack made for a Reaction that is turned is lost: it was for whoever set it off", () => {
    expect(turnsLeft([turn(bo), { turned: turned(), spends: spends(cy, "reaction") }])(cy).turned).toBeUndefined();
  });

  it("the same attack at somebody else costs nothing more; at whom it was turned from, or with another attack, it costs what an attack costs", () => {
    const lines = [turn(cy), { turned: turned(), spends: { ...spends(cy, "attack"), attacks: 1 } }];
    const left = turnsLeft(lines)(cy);
    expect(reaimed(left, "attack", "Claw", [dee])).toBe(true);
    expect(reaimed(left, "attack", "Claw", [bo])).toBe(false);
    expect(reaimed(left, "attack", "Bite", [dee])).toBe(false);
    expect(reaimed(left, "spell", "Claw", [dee])).toBe(false);
    expect(attackCost(left, true, plainSheet(), claw, dee)).toEqual({ costs: [] });
    // Before anyone is chosen for it, it is there to be pressed.
    expect(attackCost(left, true, plainSheet(), claw)).toEqual({ costs: [] });
    expect(attackCost(left, true, plainSheet(), claw, bo)).toHaveProperty("problem");
    expect(attackCost(left, true, plainSheet(), { name: "Bite", rider: "" }, dee)).toHaveProperty("problem");
    // And not outside their own turn.
    expect(attackCost(left, false, plainSheet(), claw, dee)).toHaveProperty("problem");
  });

  it("the words say what was turned, and tell the story nothing of how the game counts it", () => {
    expect(turnedWhy(turned())).toBe("Sanctuary turns the attack with Claw from Bo. Made at somebody else next, it is the same attack and costs nothing more; otherwise it is lost.");
    expect(turnedWhy(turned({ kind: "spell", name: "Fire Bolt" }))).toBe("Sanctuary turns Fire Bolt from Bo. Made at somebody else next, it is the same spell and costs nothing more; otherwise it is lost.");
    expect(turnedSays(turned())).toBe("Sanctuary keeps Cy from striking at Bo: nothing is done to Bo.");
    expect(castHead({ who: "Cy", spell: "Fire Bolt", results: [], how: "cantrip", turned: { target: "Bo", source: "Sanctuary" } })).toBe("Spell. Cy casts Fire Bolt at Bo, and Sanctuary keeps it from them: nothing is done to Bo.");
    expect(castHead({ who: "Cy", spell: "Spiritual Weapon", results: [], how: "again", turned: { target: "Bo", source: "Sanctuary" } })).toBe("Spell. Cy turns Spiritual Weapon, cast before, on Bo, and Sanctuary keeps it from them: nothing is done to Bo.");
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
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    // Enemies go by the plain rules for a turn here, which are what these tests are about (docs/rulebook.md R210).
    setSetting(t.world, { mode: "full", foesPlain: true });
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
  const said = (storyId: number): string => dice(storyId).at(-1)!.text;
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const kept = (storyId: number, who: number): string[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => g.source);
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const blows = (storyId: number, who: number): number[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === who ? [d.dice.attack.targetId] : []));
  const hurts = (storyId: number, who: number): number => dice(storyId).filter((d) => [d.dice.book, ...(d.dice.cast?.results ?? []).map((r) => r.book)].some((b) => b?.type === "damage" && b.personId === who)).length;
  const slots = (storyId: number, who: number): number => castingView(t.world, storyId).find((c) => c.personId === who)!.slots[0]!.left;
  const refused = (does: () => unknown): string => {
    try {
      does();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  /** Turns are passed until it is this one's. */
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(turn(storyId)).toBe(who);
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 10, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = ["Sanctuary", "Fire Bolt", "Sacred Flame", "Inflict Wounds", "Burning Hands", "Bless", "Bane", "Cure Wounds", "Vampiric Touch"];
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone casts with Wisdom. Sam's is 16: a spell save DC of 14. Sarah's and Walter's is 10, so a 10 on the d20
   * fails against Sam's ward and a 14 succeeds. Everyone hits with +5 against an Armor Class of 10.
   */
  const ready = async (his: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  /** A fight with Sam and Sarah against Walter. */
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  /** The same, with Sam's Sanctuary on Sarah, and Walter's turn. */
  const warded = async (his: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his);
    fight(storyId);
    until(storyId, sam());
    cast(storyId, sam(), "Sanctuary", [sarah()]);
    until(storyId, walter());
    return storyId;
  };
  const turnedFromSarah = (kind: Turned["kind"], name: string, more: Partial<Turned> = {}): Turned => ({ personId: walter(), who: "Walter Brask", targetId: sarah(), target: "Sarah", source: "Sanctuary", by: sam(), kind, name, ...more });

  describe("the ward", () => {
    it("cast in a fight, its line wards whoever it is cast on, against the caster's spell save DC", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      const made = cast(storyId, sam(), "Sanctuary", [sarah()]);
      expect(made.gives).toEqual([{ what: "warded", personId: sarah(), who: "Sarah", by: sam(), source: "Sanctuary", until: "minute", shows: true, cast: true, amount: 14 }]);
      // "Casting Time: Bonus Action", and a level 1 spell slot.
      expect(made.spends).toEqual({ personId: sam(), costs: ["bonus", "slot"] });
      expect(made.cast).toMatchObject({ how: "slot", slot: 1, concentration: false });
      expect(said(storyId)).toBe("Spell. Sam Calloway casts Sanctuary at Sarah.");
      expect(kept(storyId, sarah())).toEqual(["Sanctuary"]);
      expect(wardOn(t.world, storyId, sarah())).toMatchObject({ by: sam(), amount: 14 });
      expect(wardOn(t.world, storyId, sam())).toBeUndefined();
    });

    it("with nobody named it is on its caster, and that casting does not end it", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      cast(storyId, sam(), "Sanctuary");
      expect(kept(storyId, sam())).toEqual(["Sanctuary"]);
    });

    it("it is for one creature", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      expect(refused(() => cast(storyId, sam(), "Sanctuary", [sarah(), sam()]))).toContain("one");
    });

    it("outside a fight nothing is kept: its minute is counted in rounds", async () => {
      const storyId = await ready();
      expect(cast(storyId, sam(), "Sanctuary", [sarah()])).not.toHaveProperty("gives");
      expect(hit(storyId, walter(), sarah()).attack).toMatchObject({ hit: true });
    });

    it("ends when the warded one makes an attack roll, and the line says so", async () => {
      const storyId = await warded();
      until(storyId, sarah());
      const hers = hit(storyId, sarah(), walter());
      expect(hers.attack).toMatchObject({ lays: "Sanctuary ends for Sarah." });
      expect(said(storyId)).toContain(" Sanctuary ends for Sarah.");
      expect(kept(storyId, sarah())).toEqual([]);
      // Unwarded, she is attacked like anyone.
      until(storyId, walter());
      expect(hit(storyId, walter(), sarah()).attack).toMatchObject({ hit: true });
    });

    it("ends when the warded one casts a spell, whatever the spell", async () => {
      const storyId = await warded();
      until(storyId, sarah());
      const blessed = cast(storyId, sarah(), "Bless", [sarah()]);
      expect(blessed.cast!.own).toContain("Sanctuary ends for Sarah.");
      expect(kept(storyId, sarah())).toEqual(["Bless"]);
    });

    it("is not ended by what is done to them, or by anyone else's attacks and spells", async () => {
      const storyId = await warded();
      d20s(14, 10);
      expect(hit(storyId, walter(), sarah()).attack).toMatchObject({ hit: true });
      until(storyId, sam());
      cast(storyId, sam(), "Bless", [sam()]);
      expect(kept(storyId, sarah())).toEqual(["Sanctuary"]);
    });
  });

  describe("an attack at whoever is warded", () => {
    it("takes the attacker's Wisdom saving throw first: failed, there is no attack roll and nothing is done to them", async () => {
      const storyId = await warded();
      const roll = hit(storyId, walter(), sarah());
      expect(roll).not.toHaveProperty("attack");
      expect(roll).toMatchObject({ label: "Sanctuary", sides: 20, rolled: 10, bonus: 0, total: 10 });
      expect(roll.check).toMatchObject({ personId: walter(), who: "Walter Brask", kind: "save", ability: "wis", dc: 14, dice: [10], mode: "normal", success: false, askId: null });
      expect(roll.check!.because).toEqual([turnedWhy(turnedFromSarah("attack", "Fists"))]);
      expect(roll.turned).toEqual(turnedFromSarah("attack", "Fists"));
      expect(said(storyId)).toBe("Saving throw for Walter Brask, Wisdom, against: Sanctuary. Difficulty: 14. d20 rolled 10, total 10. Failed. Sanctuary keeps Walter Brask from striking at Sarah: nothing is done to Sarah.");
      expect(hurts(storyId, sarah())).toBe(0);
      expect(blows(storyId, walter())).toEqual([]);
      expect(kept(storyId, sarah())).toEqual(["Sanctuary"]);
    });

    it("the attack that was turned is spent: it cost what an attack costs", async () => {
      const storyId = await warded();
      const roll = hit(storyId, walter(), sarah());
      expect(roll.spends).toMatchObject({ personId: walter(), costs: ["attack"] });
      expect(left(storyId, walter())).toMatchObject({ acted: true, attacks: 0, turned: { kind: "attack", name: "Fists", from: [sarah()] } });
    });

    it("\"choose a new target\": the same attack at somebody else next costs nothing more, and is made in full", async () => {
      const storyId = await warded();
      hit(storyId, walter(), sarah());
      const other = hit(storyId, walter(), sam());
      expect(other.spends).toEqual({ personId: walter(), costs: [] });
      expect(other.attack).toMatchObject({ targetId: sam(), hit: true });
      expect(other.attack!.because).toContain("It is the attack that was turned from somebody else, made at Sam Calloway instead: nothing more of the turn.");
      expect(hurts(storyId, sam())).toBe(1);
      // It is one attack, not two.
      expect(left(storyId, walter()).turned).toBeUndefined();
      expect(refused(() => hit(storyId, walter(), sam()))).toBe("Walter Brask: Their Attack action holds one attack, and the turn has had it. End the turn.");
    });

    it("\"or lose the attack\": at the warded one again it is a new attack, which a turn with none left does not hold", async () => {
      const storyId = await warded();
      hit(storyId, walter(), sarah());
      expect(refused(() => hit(storyId, walter(), sarah()))).toBe("Walter Brask: Their Attack action holds one attack, and the turn has had it. End the turn.");
      // Let go, it is gone when their next turn begins.
      until(storyId, sam());
      until(storyId, walter());
      expect(left(storyId, walter()).turned).toBeUndefined();
    });

    it("with a second attack in the turn, the warded one can be tried again, at a new saving throw each time", async () => {
      const fighter = { character: { cls: "class:fighter", level: 5, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await warded(fighter);
      const first = hit(storyId, walter(), sarah());
      expect(first.turned).toBeDefined();
      expect(left(storyId, walter()).attacks).toBe(1);
      const second = hit(storyId, walter(), sarah());
      expect(second.turned).toBeDefined();
      expect(second.spends).toMatchObject({ costs: ["attack"] });
      expect(left(storyId, walter())).toMatchObject({ attacks: 0, turned: { from: [sarah()] } });
      // The second one still goes to somebody else for nothing.
      expect(hit(storyId, walter(), sam()).spends).toEqual({ personId: walter(), costs: [] });
    });

    it("a saving throw that succeeds lets the attack go on as any other, and the line says so", async () => {
      const storyId = await warded();
      d20s(14, 10);
      const roll = hit(storyId, walter(), sarah());
      expect(roll).not.toHaveProperty("turned");
      expect(roll.attack).toMatchObject({ targetId: sarah(), hit: true, dice: [10] });
      expect(roll.attack!.because).toContain("Sanctuary on Sarah: a Wisdom saving throw of 14 against 14 succeeds, and it goes on.");
      expect(passedWhy("Sanctuary", { total: 14, check: { dc: 14 } } as never, "Sarah")).toBe("Sanctuary on Sarah: a Wisdom saving throw of 14 against 14 succeeds, and it goes on.");
      expect(roll.spends).toMatchObject({ costs: ["attack"] });
      expect(hurts(storyId, sarah())).toBe(1);
      // Being attacked ends nothing: the next attacker saves as well.
      expect(kept(storyId, sarah())).toEqual(["Sanctuary"]);
    });

    it("it is their own Wisdom saving throw: their Wisdom and their proficiency in it count", async () => {
      // A Wisdom of 14 and proficiency in Wisdom saving throws: 10 + 2 + 3 against 14.
      const storyId = await warded({ scores: { ...plain, wis: 14 }, saves: ["wis"] });
      const roll = hit(storyId, walter(), sarah());
      expect(roll.attack).toMatchObject({ hit: true });
      expect(roll.attack!.because).toContain("Sanctuary on Sarah: a Wisdom saving throw of 15 against 14 succeeds, and it goes on.");
    });

    it("\"any creature\": the one who cast it saves like anyone else", async () => {
      const storyId = await warded();
      until(storyId, sam());
      // Sam's own Wisdom of 16: 10 + 3 against their own 14.
      expect(hit(storyId, sam(), sarah())).toMatchObject({ total: 13, turned: { personId: sam(), targetId: sarah() }, check: { dc: 14, success: false } });
    });

    it("an Opportunity Attack that is turned is lost with its Reaction", async () => {
      const storyId = await warded();
      until(storyId, sarah());
      const roll = attackWith(t.world, storyId, { personId: walter(), targetId: sarah(), attack: "Fists" }, { writing: false, chance: "An Opportunity Attack, as Sarah turns to run." });
      expect(roll.turned).toEqual(turnedFromSarah("attack", "Fists"));
      expect(roll.spends).toEqual({ personId: walter(), costs: ["reaction"] });
      expect(said(storyId)).toBe("An Opportunity Attack, as Sarah turns to run. Saving throw for Walter Brask, Wisdom, against: Sanctuary. Difficulty: 14. d20 rolled 10, total 10. Failed. Sanctuary keeps Walter Brask from striking at Sarah: nothing is done to Sarah.");
      expect(left(storyId, walter())).toMatchObject({ reaction: false });
      expect(left(storyId, walter()).turned).toBeUndefined();
    });

    it("Undo takes a turned attack back, with what it cost", async () => {
      const storyId = await warded();
      hit(storyId, walter(), sarah());
      t.play.undo(t.world, storyId);
      expect(left(storyId, walter())).toMatchObject({ acted: false });
      expect(left(storyId, walter()).turned).toBeUndefined();
      expect(kept(storyId, sarah())).toEqual(["Sanctuary"]);
    });

    it("a saving throw thrown again with Heroic Inspiration makes the attack again from the start", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await warded(human);
      expect(inspired(t.world, storyId, walter())).toBe(true);
      expect(hit(storyId, walter(), sarah()).turned).toBeDefined();
      const [his] = inspireView(t.world, storyId);
      expect(his).toMatchObject({ personId: walter(), dice: [{ sides: 20, n: 10 }] });
      // Thrown again it is a 16, and the attack that was waiting behind it is made: its own d20 a 12.
      d20s(16, 12);
      throwAgain(t.world, storyId, { messageId: his!.messageId, at: his!.dice[0]!.at }, quiet);
      const again = dice(storyId).at(-1)!.dice;
      expect(again).not.toHaveProperty("turned");
      expect(again.attack).toMatchObject({ targetId: sarah(), hit: true, dice: [12] });
      expect(again.inspired).toMatchObject({ personId: walter(), was: 10, now: 16 });
      expect(dice(storyId).filter((d) => d.dice.turned)).toEqual([]);
      expect(inspired(t.world, storyId, walter())).toBe(false);
      expect(left(storyId, walter())).toMatchObject({ attacks: 0 });
      expect(left(storyId, walter()).turned).toBeUndefined();
    });
  });

  describe("a spell at whoever is warded", () => {
    it("a spell attack is turned as an attack is: the cantrip is cast and does nothing", async () => {
      const storyId = await warded();
      const roll = cast(storyId, walter(), "Fire Bolt", [sarah()]);
      expect(roll.turned).toEqual(turnedFromSarah("spell", "Fire Bolt"));
      expect(roll.cast).toMatchObject({ how: "cantrip", results: [], rolled: [], concentration: false, turned: { target: "Sarah", source: "Sanctuary" } });
      expect(roll.cast!.own).toEqual(["Sanctuary on Sarah: a Wisdom saving throw of 10 against 14 fails.", turnedWhy(turnedFromSarah("spell", "Fire Bolt"))]);
      expect(roll.spends).toEqual({ personId: walter(), costs: ["magic"] });
      expect(said(storyId)).toBe("Spell. Walter Brask casts Fire Bolt at Sarah, and Sanctuary keeps it from them: nothing is done to Sarah.");
      expect(hurts(storyId, sarah())).toBe(0);
      expect(left(storyId, walter())).toMatchObject({ turned: { kind: "spell", name: "Fire Bolt", from: [sarah()] } });
    });

    it("the same cantrip at somebody else next takes nothing more of the turn", async () => {
      const storyId = await warded();
      cast(storyId, walter(), "Fire Bolt", [sarah()]);
      const other = cast(storyId, walter(), "Fire Bolt", [sam()]);
      expect(other.spends).toEqual({ personId: walter(), costs: [] });
      expect(other.cast).toMatchObject({ how: "cantrip", results: [{ targetId: sam(), attack: { hit: true } }] });
      expect(other.cast!.own).toContain("It is the casting of Fire Bolt that was turned from somebody else, at a new target: nothing more of the turn.");
      expect(left(storyId, walter()).turned).toBeUndefined();
      // It was one casting: the turn holds no second.
      expect(refused(() => cast(storyId, walter(), "Fire Bolt", [sam()]))).not.toBe("");
    });

    it("a damaging spell with a saving throw is turned, and its spell slot is spent", async () => {
      const storyId = await warded();
      expect(slots(storyId, walter())).toBe(4);
      const roll = cast(storyId, walter(), "Inflict Wounds", [sarah()]);
      expect(roll.turned).toEqual(turnedFromSarah("spell", "Inflict Wounds", { slot: 1 }));
      expect(roll.cast).toMatchObject({ how: "slot", slot: 1, results: [] });
      expect(roll.spends).toEqual({ personId: walter(), costs: ["magic", "slot"] });
      expect(slots(storyId, walter())).toBe(3);
      expect(hurts(storyId, sarah())).toBe(0);
    });

    it("cast at somebody else next it is the same casting: no second spell slot, and the level it was cast at", async () => {
      const storyId = await warded();
      cast(storyId, walter(), "Inflict Wounds", [sarah()], { slot: 2 });
      const other = cast(storyId, walter(), "Inflict Wounds", [sam()]);
      expect(other.spends).toEqual({ personId: walter(), costs: [] });
      expect(other.cast).toMatchObject({ how: "will", slot: 2, results: [{ targetId: sam() }] });
      expect(other.cast!.own).toContain("It is the casting of Inflict Wounds that was turned from somebody else, at a new target: no spell slot, and nothing more of the turn.");
      expect(castingView(t.world, storyId).find((c) => c.personId === walter())!.slots.map((s) => s.left)).toEqual([4, 3, 4, 4, 4]);
      expect(hurts(storyId, sam())).toBe(1);
    });

    it("at the warded one again it is a new casting, which the turn does not hold", async () => {
      const storyId = await warded();
      cast(storyId, walter(), "Inflict Wounds", [sarah()]);
      expect(refused(() => cast(storyId, walter(), "Inflict Wounds", [sarah()]))).not.toBe("");
      expect(slots(storyId, walter())).toBe(3);
    });

    it("a saving throw that succeeds lets the spell go on, and the line says so", async () => {
      const storyId = await warded();
      d20s(14, 10);
      const roll = cast(storyId, walter(), "Sacred Flame", [sarah()]);
      expect(roll).not.toHaveProperty("turned");
      expect(roll.cast!.own).toContain("Sanctuary on Sarah: a Wisdom saving throw of 14 against 14 succeeds, and it goes on.");
      expect(roll.cast!.results).toMatchObject([{ targetId: sarah(), save: { success: false } }]);
      expect(hurts(storyId, sarah())).toBe(1);
    });

    it("\"This spell doesn't protect the warded creature from areas of effect\": a Cone reaches them with no saving throw of the caster's", async () => {
      const storyId = await warded();
      const roll = cast(storyId, walter(), "Burning Hands", [sarah(), sam()]);
      expect(roll).not.toHaveProperty("turned");
      expect(roll.cast!.results.map((r) => r.targetId)).toEqual([sarah(), sam()]);
      expect((roll.cast!.own ?? []).join(" ")).not.toContain("Sanctuary");
      expect(hurts(storyId, sarah())).toBe(1);
      expect(kept(storyId, sarah())).toEqual(["Sanctuary"]);
    });

    it("\"a damaging spell\": one that does no damage is cast at them as at anyone", async () => {
      const storyId = await warded();
      const bane = cast(storyId, walter(), "Bane", [sarah()]);
      expect(bane).not.toHaveProperty("turned");
      expect(bane.cast!.results).toMatchObject([{ targetId: sarah(), save: { success: false } }]);
      until(storyId, sam());
      expect(cast(storyId, sam(), "Cure Wounds", [sarah()])).not.toHaveProperty("turned");
    });

    it("a spell that would have been held is not held when it is turned, and what was held before is let go", async () => {
      const storyId = await warded();
      cast(storyId, walter(), "Bless", [walter()]);
      until(storyId, sam());
      until(storyId, walter());
      const roll = cast(storyId, walter(), "Vampiric Touch", [sarah()]);
      expect(roll.turned).toBeDefined();
      // rules-glossary/rules-definitions/concentration: "You lose Concentration on an effect the moment you start casting a spell that requires Concentration".
      expect(roll.cast).toMatchObject({ concentration: false, dropped: "Bless" });
      expect(roll.held).toMatchObject({ spell: "Bless", why: "stopped", kept: false });
      expect(castingView(t.world, storyId).find((c) => c.personId === walter())!.holding).toBe("");
      // At somebody else it is cast in full, and held.
      const other = cast(storyId, walter(), "Vampiric Touch", [sam()]);
      expect(other.cast).toMatchObject({ how: "will", slot: 3, concentration: true });
      expect(castingView(t.world, storyId).find((c) => c.personId === walter())!.holding).toBe("Vampiric Touch");
    });

    it("of several targets the warded one turns the casting, which then goes to the others for nothing", async () => {
      const storyId = await warded();
      const roll = cast(storyId, walter(), "Sacred Flame", [sam(), sarah()]);
      expect(roll.turned).toMatchObject({ targetId: sarah(), name: "Sacred Flame" });
      expect(hurts(storyId, sam())).toBe(0);
      expect(cast(storyId, walter(), "Sacred Flame", [sam()]).spends).toEqual({ personId: walter(), costs: [] });
      expect(hurts(storyId, sam())).toBe(1);
    });

    it("Undo takes a turned casting back, with its spell slot", async () => {
      const storyId = await warded();
      cast(storyId, walter(), "Inflict Wounds", [sarah()]);
      t.play.undo(t.world, storyId);
      expect(slots(storyId, walter())).toBe(4);
      expect(left(storyId, walter()).turned).toBeUndefined();
    });
  });

  describe("the app's own turn", () => {
    /** Walter with fists alone, so that the app has him strike. */
    const noSpells = { casting: undefined };

    it("an enemy whose attack is turned sends it to somebody else", async () => {
      const storyId = await ready(noSpells);
      fight(storyId);
      until(storyId, sam());
      // The ward is on Sam, the first the app would strike at.
      cast(storyId, sam(), "Sanctuary");
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      const turnedAt = dice(storyId).filter((d) => d.dice.turned).map((d) => d.dice.turned!.targetId);
      expect(turnedAt).toEqual([sam()]);
      expect(blows(storyId, walter())).toEqual([sarah()]);
      expect(hurts(storyId, sam())).toBe(0);
    });

    it("unwarded, the same turn goes for the first of the other side", async () => {
      const storyId = await ready(noSpells);
      fight(storyId);
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual([sam()]);
    });

    it("with nobody else to strike the attack is lost, and the turn passes", async () => {
      const storyId = await ready(noSpells);
      fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
      until(storyId, sam());
      cast(storyId, sam(), "Sanctuary");
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(dice(storyId).filter((d) => d.dice.turned)).toHaveLength(1);
      expect(blows(storyId, walter())).toEqual([]);
      expect(turn(storyId)).toBe(sam());
      expect(kept(storyId, sam())).toEqual(["Sanctuary"]);
    });

    it("an enemy who saves strikes the warded one as planned", async () => {
      const storyId = await ready(noSpells);
      fight(storyId);
      until(storyId, sam());
      cast(storyId, sam(), "Sanctuary");
      until(storyId, walter());
      d20s(14, 10);
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual([sam()]);
    });

    it("an enemy whose spell is turned casts it at somebody else, for nothing more", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      cast(storyId, sam(), "Sanctuary");
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      const casts = dice(storyId).filter((d) => d.dice.cast?.personId === walter());
      // The spell worth most to them, turned from Sam and cast at Sarah: one spell slot for the two lines.
      expect(casts.map((d) => [d.dice.cast!.spell, d.dice.turned?.targetId ?? null, d.dice.cast!.results.map((r) => r.targetId), d.dice.spends?.costs])).toEqual([
        ["Inflict Wounds", sam(), [], ["magic", "slot"]],
        ["Inflict Wounds", null, [sarah()], []],
      ]);
      expect(slots(storyId, walter())).toBe(3);
      expect(hurts(storyId, sam())).toBe(0);
      expect(hurts(storyId, sarah())).toBe(1);
    });
  });
});

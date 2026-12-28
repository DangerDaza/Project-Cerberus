// A spell's Resistance (docs/rulebook.md R122): Protection from Poison, Protection from Energy and Stoneskin. The
// damage is halved by itself for as long as the spell lasts; Protection from Poison ends a poisoning besides and gives
// Advantage on saving throws against being Poisoned. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenWords, lastingBraced, lastingOf, lastingResists, type Given } from "../../src/shared/rulebook-lasting.ts";
import { BOOK_CONDITIONS, againstNow } from "../../src/shared/rulebook-play.ts";
import { SPELL_ENDS, endsKeeps, endsWhich } from "../../src/shared/rulebook-restore.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { ENERGIES, ENERGY_KEEPS, SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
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
const section = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const props = (id: string): { label: string; value: string }[] => (book.entry(id)!.at.section.blocks as RuleBlock[]).flatMap((b) => ("items" in b ? (b.items as unknown as { label: string; value: string }[]) : []));
const prop = (id: string, label: string): string | undefined => props(id).find((p) => p.label === label)?.value;

const PP = "Protection from Poison";
const PE = "Protection from Energy";
const SS = "Stoneskin";

describe("what the book says", () => {
  it("Protection from Poison: a touch that ends a poisoning, and an hour of Resistance and Advantage that nobody concentrates on", () => {
    const text = spell("spell:protection-from-poison");
    expect(text).toContain("You touch a creature and end the Poisoned condition on it.");
    expect(text).toContain("For the duration, the target has Advantage on saving throws to avoid or end the Poisoned condition, and it has Resistance to Poison damage.");
    expect(prop("spell:protection-from-poison", "Casting Time")).toBe("Action");
    expect(prop("spell:protection-from-poison", "Range")).toBe("Touch");
    expect(prop("spell:protection-from-poison", "Duration")).toBe("1 hour");
  });

  it("Protection from Energy: Resistance to one of five types, chosen with the casting, while it is held", () => {
    const text = spell("spell:protection-from-energy");
    expect(text).toContain("For the duration, the willing creature you touch has Resistance to one damage type of your choice: Acid, Cold, Fire, Lightning, or Thunder.");
    expect(prop("spell:protection-from-energy", "Duration")).toBe("Concentration, up to 1 hour");
    expect([...ENERGIES]).toEqual(["Acid", "Cold", "Fire", "Lightning", "Thunder"]);
  });

  it("Stoneskin: Resistance to the three kinds of a weapon's damage, while it is held", () => {
    const text = spell("spell:stoneskin");
    expect(text).toContain("Until the spell ends, one willing creature you touch has Resistance to Bludgeoning, Piercing, and Slashing damage.");
    expect(prop("spell:stoneskin", "Duration")).toBe("Concentration, up to 1 hour");
  });

  it("Resistance halves, rounded down, and two of them count as one", () => {
    expect(section("playing-the-game/damage-and-healing/resistance-and-vulnerability")).toContain("If you have Resistance to a damage type, damage of that type is halved against you (round down).");
    expect(section("playing-the-game/damage-and-healing/resistance-and-vulnerability/no-stacking")).toContain("Multiple instances of Resistance or Vulnerability that affect the same damage type count as only one instance.");
  });
});

describe("what the app's tables say", () => {
  it("each spell leaves what its sentence says, for an hour", () => {
    expect(SPELL_LEAVES[PP]).toEqual({
      on: "target",
      leaves: [
        { what: "resists", until: "fight", minutes: 60, kinds: ["Poison"] },
        { what: "braced", until: "fight", minutes: 60, against: "poisoned" },
      ],
      most: 1,
      named: true,
    });
    expect(SPELL_LEAVES[SS]).toEqual({ on: "target", leaves: [{ what: "resists", until: "fight", minutes: 60, kinds: ["Bludgeoning", "Piercing", "Slashing"] }], most: 1 });
    const energy = SPELL_LEAVES[PE]!;
    expect(energy.most).toBe(1);
    expect(energy.choice!.what).toBe("damage type");
    expect([...energy.choice!.options]).toEqual([...ENERGIES]);
    for (const kind of ENERGIES) expect(energy.choice!.leaves(kind)).toEqual([{ what: "resists", until: "fight", minutes: 60, kinds: [kind] }]);
  });

  it("Protection from Poison ends one condition, and has nothing to choose", () => {
    expect(SPELL_ENDS[PP]).toEqual({ ends: ["poisoned"], more: true });
    expect(endsWhich(PP, "Sarah", ["poisoned", "blinded"], "")).toEqual({ ended: { what: "poisoned" } });
    expect(endsWhich(PP, "Sarah", ["blinded"], "")).toEqual({ ended: { what: "" } });
    expect(endsKeeps(PP)).toBe("The app ends the Poisoned condition on whoever it is cast on: a card of that name is taken off them, and so is what a line of the fight left on them.");
  });

  it("the words for the form, the card and the line", () => {
    const to = { personId: 2, who: "Bo", speed: 30 };
    const [resists, braced] = givenFrom(SPELL_LEAVES[PP]!.leaves, to, 1, PP, undefined, { held: false });
    expect(givenWords(resists!)).toBe("Bo has Resistance to Poison damage for an hour.");
    expect(givenWords(braced!)).toBe("Bo has Advantage on saving throws to avoid or end the Poisoned condition for an hour.");
    expect(givenShort(resists!)).toBe("resists Poison");
    expect(givenShort(braced!)).toBe("better saves against Poisoned");
    const [stone] = givenFrom(SPELL_LEAVES[SS]!.leaves, to, 1, SS, undefined, { held: true });
    expect(stone).toMatchObject({ what: "resists", kinds: ["Bludgeoning", "Piercing", "Slashing"], spell: SS, cast: true, minutes: 60 });
    expect(givenWords(stone!)).toBe("Bo has Resistance to Bludgeoning, Piercing and Slashing damage for an hour, while Stoneskin is held.");
    expect(givenShort(stone!)).toBe("resists Bludgeoning, Piercing, Slashing");
    expect(spellKeeps(PP, "Ann", false)).toBe("The target has Resistance to Poison damage for an hour. The target has Advantage on saving throws to avoid or end the Poisoned condition for an hour.");
    expect(spellKeeps(SS, "Ann", true)).toBe("The target has Resistance to Bludgeoning, Piercing and Slashing damage for an hour, while Stoneskin is held.");
    expect(spellKeeps(PE, "Ann", true)).toBe(ENERGY_KEEPS);
  });

  it("what is left on somebody is read back: the types once each, and the Advantage only for the condition named", () => {
    const given = (what: Given["what"], more: Partial<Given>): Given => ({ what, personId: 2, who: "Bo", by: 1, source: PP, until: "fight", minutes: 60, ...more });
    const on = [given("resists", { kinds: ["Poison"] }), given("resists", { kinds: ["Poison", "Fire"], source: PE }), given("braced", { against: "poisoned" }), given("braced", { against: "poisoned", by: 3 }), given("resists", { kinds: ["Cold"], personId: 4 })];
    expect(lastingResists(on, 2)).toEqual(["Poison", "Fire"]);
    expect(lastingResists(on, 4)).toEqual(["Cold"]);
    expect(lastingResists(on, 9)).toEqual([]);
    expect(lastingBraced(on, 2, ["poisoned"])).toEqual(["Protection from Poison: Advantage on a saving throw to avoid or end the Poisoned condition."]);
    expect(lastingBraced(on, 2, ["frightened"])).toEqual([]);
    expect(lastingBraced(on, 2, [])).toEqual([]);
    expect(lastingBraced(on, 4, ["poisoned"])).toEqual([]);
    // Kept by the minute, it is read from the lines outside a fight as well.
    const line = { gives: on.slice(0, 3) };
    expect(lastingOf([line]).map((g) => g.what)).toEqual(["resists", "resists", "braced"]);
  });

  it("the roll's form offers the tick to whoever a spell braced, beside what a species gives", () => {
    const braced: Given = { what: "braced", personId: 2, who: "Bo", by: 1, source: PP, until: "fight", minutes: 60, against: "poisoned" };
    const none = { features: [] };
    expect(againstNow(none, "save", [braced], 2)).toEqual([{ key: "poisoned", condition: "Poisoned", kind: "save", name: PP }]);
    // Not for somebody else, and not for an ability check.
    expect(againstNow(none, "save", [braced], 3)).toEqual([]);
    expect(againstNow(none, "check", [braced], 2)).toEqual([]);
    // A Dwarf has it already: one tick.
    const dwarf = { features: ["dwarven-resilience" as const] };
    expect(againstNow(dwarf, "save", [braced], 2)).toEqual([{ key: "poisoned", condition: "Poisoned", kind: "save", name: "Dwarven Resilience" }]);
    expect(againstNow(dwarf, "save", [], 2)).toHaveLength(1);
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
  const callum = (): number => personId(t.world, "Callum Reyes");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): { text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const hurt = (storyId: number, who: number, amount: number, kind: string): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, kind }, quiet);
  const save = (storyId: number, who: number, more: Record<string, unknown> = {}): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "save", ability: "con", dc: 12, ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const resists = (storyId: number, who: number): string[] => [...vitalsNow(t.world, storyId, who).resist];
  const view = (storyId: number, who: number) => castingView(t.world, storyId).find((c) => c.personId === who)!;
  const holding = (storyId: number, who: number): string => view(storyId, who).holding;
  const slots = (storyId: number, who: number, level: number): number => view(storyId, who).slots.find((s) => s.level === level)!.left;
  const card = (who: number, name: string): void => {
    const input: ConditionInput = { ...BOOK_CONDITIONS.find((c) => c.name === name)!, cause: "", target: "", how: "", strength: 1, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const cards = (who: number): string[] => listConditions(t.world.rules.open, { personId: who }).map((c) => c.name);
  /** Something a line of the fight left on somebody, written as such a line. */
  const leave = (storyId: number, gives: Partial<Given>[]): void => {
    const scene = t.world.currentScene(storyId)!;
    t.world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: "Something takes hold.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives } });
  };
  /** What a damage line took off their Hit Points, and why. */
  const taken = (roll: DiceRoll): { taken: number; because: string[] } => {
    const b = roll.book as { taken: number; because: string[] };
    return { taken: b.taken, because: b.because };
  };
  const struck = (roll: DiceRoll): { taken: number; because: string[] } => {
    const b = roll.cast!.results[0]!.book as { taken: number; because: string[] };
    return { taken: b.taken, because: b.because };
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, resist: string[] = []) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist, immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [PP, PE, SS, "Ray of Sickness", "Fire Bolt", "Ray of Frost", "Stinking Cloud", "Hold Person"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone casts with a spell save DC of 11 and adds nothing to a saving throw: a 10 on the d20 fails every one of
   * them. Everyone has an Armor Class of 12, hits with +5 by hand and +3 with a spell: a 10 is a hit. Every die of
   * damage is a 2.
   */
  const ready = async (): Promise<number> => {
    for (const who of [sam(), sarah(), walter(), callum()]) setSheet(t.world, who, { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting() } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. They act in that order. */
  const begun = async (): Promise<number> => {
    const storyId = await ready();
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };

  describe("Protection from Poison", () => {
    it("ends the poisoning a card says, and leaves an hour of Resistance and Advantage, outside a fight too", async () => {
      const storyId = await ready();
      card(sarah(), "Poisoned");
      const made = cast(storyId, sam(), PP, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Protection from Poison at Sarah. Sarah is no longer Poisoned.");
      expect(made.cast!.results).toEqual([{ targetId: sarah(), target: "Sarah", damage: [], ended: { what: "poisoned" } }]);
      expect(made.cast!.own).toEqual(["The Poisoned card is taken off Sarah."]);
      expect(cards(sarah())).toEqual([]);
      expect(made.gives).toMatchObject([
        { what: "resists", personId: sarah(), by: sam(), source: PP, kinds: ["Poison"], minutes: 60, cast: true },
        { what: "braced", personId: sarah(), by: sam(), source: PP, against: "poisoned", minutes: 60, cast: true },
      ]);
      // "1 hour", and no Concentration: nothing of it hangs on a spell being held.
      for (const g of made.gives!) expect(g).not.toHaveProperty("spell");
      expect(holding(storyId, sam())).toBe("");
      expect(slots(storyId, sam(), 2)).toBe(3);
      expect(whats(storyId, sarah())).toEqual(["resists", "braced"]);
      expect(resists(storyId, sarah())).toEqual(["Poison"]);
      expect(resists(storyId, sam())).toEqual([]);
    });

    it("ends what a line of the fight left, with what rides on it, for an action", async () => {
      const storyId = await begun();
      leave(storyId, [
        { what: "poisoned", personId: sarah(), who: "Sarah", by: walter(), source: "Stinking Cloud", until: "fight" },
        { what: "no-action", personId: sarah(), who: "Sarah", by: walter(), source: "Stinking Cloud", until: "fight" },
      ]);
      expect(whats(storyId, sarah())).toEqual(["poisoned", "no-action"]);
      const made = cast(storyId, sam(), PP, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Protection from Poison at Sarah. Sarah is no longer Poisoned.");
      expect(made.lifts).toEqual([{ personId: sarah(), what: "poisoned" }]);
      // The Magic action, and a level 2 spell slot.
      expect(made.spends).toEqual({ personId: sam(), costs: ["magic", "slot"] });
      expect(whats(storyId, sarah())).toEqual(["resists", "braced"]);
    });

    it("cast on somebody who is not Poisoned it was not cast for nothing: its line says nothing of an ending", async () => {
      const storyId = await ready();
      card(sarah(), "Blinded");
      const made = cast(storyId, sam(), PP, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Protection from Poison at Sarah.");
      expect(made.cast!.results).toEqual([{ targetId: sarah(), target: "Sarah", damage: [] }]);
      expect(made.lifts).toBeUndefined();
      expect(cards(sarah())).toEqual(["Blinded"]);
      expect(resists(storyId, sarah())).toEqual(["Poison"]);
    });

    it("one creature, who is named: the caster can be the one", async () => {
      const storyId = await ready();
      expect(() => cast(storyId, sam(), PP)).toThrow("Say who Protection from Poison is cast on.");
      expect(() => cast(storyId, sam(), PP, [sarah(), walter()])).toThrow("Protection from Poison is for one creature.");
      expect(slots(storyId, sam(), 2)).toBe(4);
      cast(storyId, sam(), PP, [sam()]);
      expect(resists(storyId, sam())).toEqual(["Poison"]);
    });

    it("Poison damage is halved, rounded down, whoever deals it; other damage is not", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PP, [sarah()]);
      // Ray of Sickness: 2d8 Poison damage, two 2s.
      const ray = cast(storyId, walter(), "Ray of Sickness", [sarah()]);
      expect(struck(ray)).toEqual({ taken: 2, because: ["Resists Poison damage: halved."] });
      expect(last(storyId).text).toContain("Resists Poison damage: halved.");
      expect(taken(hurt(storyId, sarah(), 7, "Poison"))).toEqual({ taken: 3, because: ["Resists Poison damage: halved."] });
      expect(taken(hurt(storyId, sarah(), 7, "Fire"))).toEqual({ taken: 7, because: [] });
      // Somebody without it takes all of it.
      expect(struck(cast(storyId, walter(), "Ray of Sickness", [callum()]))).toEqual({ taken: 4, because: [] });
    });

    it("cast twice, the Resistance counts once", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PP, [sarah()]);
      cast(storyId, walter(), PP, [sarah()]);
      expect(resists(storyId, sarah())).toEqual(["Poison"]);
      expect(taken(hurt(storyId, sarah(), 8, "Poison")).taken).toBe(4);
    });

    it("a saving throw to avoid or end the Poisoned condition has Advantage, and no other", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PP, [sarah()]);
      const made = save(storyId, sarah(), { against: ["poisoned"] });
      expect(made.check!.mode).toBe("advantage");
      expect(made.check!.because).toContain("Protection from Poison: Advantage on a saving throw to avoid or end the Poisoned condition.");
      expect(last(storyId).text).toContain("the higher of 10 and 10");
      expect(save(storyId, sarah()).check!.mode).toBe("normal");
      expect(save(storyId, sarah(), { against: ["frightened"] }).check!.mode).toBe("normal");
      expect(save(storyId, walter(), { against: ["poisoned"] }).check!.mode).toBe("normal");
    });

    it("in a Stinking Cloud the saving throw each turn begins with is made with Advantage", async () => {
      const storyId = await begun();
      cast(storyId, sam(), PP, [sarah()]);
      until(storyId, walter());
      cast(storyId, walter(), "Stinking Cloud", [sarah(), sam()]);
      until(storyId, sam());
      const mine = dice(storyId).filter((d) => d.dice.check?.personId === sam()).at(-1)!;
      expect(mine.dice.check!.mode).toBe("normal");
      until(storyId, sarah());
      const hers = dice(storyId).filter((d) => d.dice.check?.personId === sarah()).at(-1)!;
      expect(hers.dice.check!.against).toEqual(["poisoned"]);
      expect(hers.dice.check!.mode).toBe("advantage");
      expect(hers.dice.check!.because).toContain("Protection from Poison: Advantage on a saving throw to avoid or end the Poisoned condition.");
    });

    it("where no saving throw is made the Poisoned condition takes hold all the same", async () => {
      const storyId = await begun();
      cast(storyId, sam(), PP, [sarah()]);
      until(storyId, walter());
      // "On a hit, the target takes 2d8 Poison damage and has the Poisoned condition until the end of your next turn."
      cast(storyId, walter(), "Ray of Sickness", [sarah()]);
      expect(whats(storyId, sarah())).toEqual(["resists", "braced", "poisoned"]);
    });

    it("an hour: a Short Rest is as long, and ends it", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PP, [sarah()]);
      expect(resists(storyId, sarah())).toEqual(["Poison"]);
      takeRest(t.world, storyId, { kind: "short", people: [{ personId: sarah() }] }, quiet);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(resists(storyId, sarah())).toEqual([]);
      expect(save(storyId, sarah(), { against: ["poisoned"] }).check!.mode).toBe("normal");
    });

    it("cast with nothing rolled, the app keeps nothing and ends nothing", async () => {
      const storyId = await ready();
      card(sarah(), "Poisoned");
      const made = cast(storyId, sam(), PP, [sarah()], { plain: true });
      expect(made.gives).toBeUndefined();
      expect(made.lifts).toBeUndefined();
      expect(cards(sarah())).toEqual(["Poisoned"]);
      expect(resists(storyId, sarah())).toEqual([]);
    });
  });

  describe("Protection from Energy", () => {
    it("asks its damage type, and is refused for one that is none of the five", async () => {
      const storyId = await ready();
      const ASK = "Say which damage type Protection from Energy gives: Acid, Cold, Fire, Lightning, Thunder.";
      expect(() => cast(storyId, sam(), PE, [sarah()])).toThrow(ASK);
      expect(() => cast(storyId, sam(), PE, [sarah()], { choice: "Poison" })).toThrow(ASK);
      expect(() => cast(storyId, sam(), PE, [sarah()], { choice: "Force" })).toThrow(ASK);
      expect(slots(storyId, sam(), 3)).toBe(4);
      expect(() => cast(storyId, sam(), PE, [sarah(), walter()], { choice: "Fire" })).toThrow("Protection from Energy is for one creature.");
    });

    it("halves damage of the type chosen and of no other, while its caster holds it", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), PE, [sarah()], { choice: "fire" });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Protection from Energy at Sarah, for Fire. Sam Calloway is concentrating on Protection from Energy now.");
      expect(made.gives).toMatchObject([{ what: "resists", personId: sarah(), by: sam(), source: PE, kinds: ["Fire"], minutes: 60, spell: PE, cast: true }]);
      expect(holding(storyId, sam())).toBe(PE);
      expect(slots(storyId, sam(), 3)).toBe(3);
      expect(resists(storyId, sarah())).toEqual(["Fire"]);
      // Fire Bolt from a level 9 caster: 2d10 Fire damage, two 2s. Ray of Frost: 2d8 Cold damage.
      expect(struck(cast(storyId, walter(), "Fire Bolt", [sarah()]))).toEqual({ taken: 2, because: ["Resists Fire damage: halved."] });
      expect(struck(cast(storyId, walter(), "Ray of Frost", [sarah()]))).toEqual({ taken: 4, because: [] });
      expect(taken(hurt(storyId, sarah(), 9, "Fire")).taken).toBe(4);
      expect(taken(hurt(storyId, sarah(), 9, "Lightning")).taken).toBe(9);
    });

    it("ends with its caster's Concentration: another spell that is held takes its place", async () => {
      const storyId = await begun();
      cast(storyId, sam(), PE, [sarah()], { choice: "Cold" });
      expect(resists(storyId, sarah())).toEqual(["Cold"]);
      // A round on, it is on her still.
      next(storyId);
      until(storyId, sam());
      expect(resists(storyId, sarah())).toEqual(["Cold"]);
      cast(storyId, sam(), "Hold Person", [walter()]);
      expect(holding(storyId, sam())).toBe("Hold Person");
      expect(resists(storyId, sarah())).toEqual([]);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("cast again, it is on the new one alone, with the new type; cast on nobody, it is its caster's", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PE, [sarah()], { choice: "Fire" });
      cast(storyId, sam(), PE, [walter()], { choice: "Acid" });
      expect(resists(storyId, sarah())).toEqual([]);
      expect(resists(storyId, walter())).toEqual(["Acid"]);
      const own = cast(storyId, sam(), PE, [], { choice: "Thunder" });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Protection from Energy, for Thunder. Sam Calloway is concentrating on Protection from Energy now.");
      expect(own.gives).toMatchObject([{ what: "resists", personId: sam(), kinds: ["Thunder"] }]);
      expect(resists(storyId, walter())).toEqual([]);
      expect(resists(storyId, sam())).toEqual(["Thunder"]);
    });

    it("two casters, two types: both count", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PE, [sarah()], { choice: "Fire" });
      cast(storyId, walter(), PE, [sarah()], { choice: "Cold" });
      expect(resists(storyId, sarah())).toEqual(["Fire", "Cold"]);
    });
  });

  describe("Stoneskin", () => {
    it("halves a blow by hand, and a blade's and a point's damage, while it is held", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SS, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Stoneskin at Sarah. Sam Calloway is concentrating on Stoneskin now.");
      expect(made.gives).toMatchObject([{ what: "resists", personId: sarah(), kinds: ["Bludgeoning", "Piercing", "Slashing"], spell: SS, minutes: 60 }]);
      expect(slots(storyId, sam(), 4)).toBe(3);
      expect(resists(storyId, sarah())).toEqual(["Bludgeoning", "Piercing", "Slashing"]);
      until(storyId, walter());
      // Fists: 1d4 + 2 Bludgeoning, a 2 on the die: 4, halved.
      const blow = hit(storyId, walter(), sarah());
      expect(blow.book).toMatchObject({ amount: 4, taken: 2, because: ["Resists Bludgeoning damage: halved."] });
      expect(taken(hurt(storyId, sarah(), 9, "Slashing")).taken).toBe(4);
      expect(taken(hurt(storyId, sarah(), 9, "Piercing")).taken).toBe(4);
      expect(taken(hurt(storyId, sarah(), 9, "Fire")).taken).toBe(9);
      // The same blow at somebody without it.
      until(storyId, callum());
      expect(hit(storyId, callum(), sam()).book).toMatchObject({ amount: 4, taken: 4, because: [] });
    });

    it("a Resistance of their own and the spell's count as one", async () => {
      const storyId = await ready();
      setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200, ["Slashing"]), attacks: [fists], casting: casting() } as never);
      cast(storyId, sam(), SS, [sarah()]);
      expect(resists(storyId, sarah())).toEqual(["Slashing", "Bludgeoning", "Piercing"]);
      expect(taken(hurt(storyId, sarah(), 9, "Slashing"))).toEqual({ taken: 4, because: ["Resists Slashing damage: halved."] });
    });
  });

  describe("the form", () => {
    it("says what the app keeps and ends, and asks only what the spell leaves to choose", async () => {
      const storyId = await ready();
      const spells = view(storyId, sam()).spells;
      const poison = spells.find((s) => s.name === PP)!;
      expect(poison.ends).toBe(endsKeeps(PP));
      expect(poison.keeps).toBe(`${spellKeeps(PP, "Sam Calloway", false)} It is kept outside a fight too, until a rest as long, the story's clock or the end of its scene is past its time.`);
      expect(poison).toMatchObject({ most: 1, named: true, concentration: false, effect: null });
      expect(poison.choice).toBeUndefined();
      const energy = spells.find((s) => s.name === PE)!;
      expect(energy.keeps).toBe(`${ENERGY_KEEPS} It is kept outside a fight too, for as long as it is held: a new scene ends it, and so does a rest or the story's clock past its time.`);
      expect(energy).toMatchObject({ most: 1, concentration: true, choice: { what: "damage type", options: ["Acid", "Cold", "Fire", "Lightning", "Thunder"] } });
      expect(energy.choice!.none).toBeUndefined();
      expect(energy.ends).toBeUndefined();
      expect(energy.named).toBeUndefined();
      const stone = spells.find((s) => s.name === SS)!;
      expect(stone.keeps).toContain("The target has Resistance to Bludgeoning, Piercing and Slashing damage for an hour, while Stoneskin is held.");
      expect(stone).toMatchObject({ most: 1, concentration: true });
      expect(stone.choice).toBeUndefined();
    });

    it("what lasts by the minute is with the play state, for the card and the roll's form", async () => {
      const storyId = await ready();
      cast(storyId, sam(), PP, [sarah()]);
      const kept = state(storyId).rulebook!.lasting!.filter((g) => g.personId === sarah());
      expect(kept.map((g) => g.what)).toEqual(["resists", "braced"]);
      expect(kept.map(givenShort)).toEqual(["resists Poison", "better saves against Poisoned"]);
    });
  });
});

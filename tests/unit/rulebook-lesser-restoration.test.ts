// Lesser Restoration (docs/rulebook.md R121): a spell that ends one condition on whoever it is cast on. What a line of
// the fight left on them goes, and so does a card of that name. Every rule is held against the rule book's own
// sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { ENDS_ANY, SPELL_ENDS, conditionWord, endedSays, endedShort, endsKeeps, endsWhich, spellEnds } from "../../src/shared/rulebook-restore.ts";
import { castResultWords } from "../../src/shared/rulebook-short.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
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

const LR = "Lesser Restoration";
const HP = "Hold Person";
const BD = "Blindness/Deafness";
const NONE = "Sarah has none of Blinded, Deafened, Paralyzed and Poisoned: no card and no line of the fight says so, and Lesser Restoration ends nothing.";

describe("what the book says", () => {
  it("Lesser Restoration: a touch that ends one of four conditions, with a Bonus Action and no roll", () => {
    const text = spell("spell:lesser-restoration");
    expect(text).toContain("You touch a creature and end one condition on it: Blinded, Deafened, Paralyzed, or Poisoned.");
    expect(text).not.toContain("saving throw");
    expect(text).not.toContain("Using a Higher-Level Spell Slot");
    const props = (book.entry("spell:lesser-restoration")!.at.section.blocks as RuleBlock[]).flatMap((b) => ("items" in b ? (b.items as unknown as { label: string; value: string }[]) : []));
    expect(props.find((p) => p.label === "Casting Time")?.value).toBe("Bonus Action");
    expect(props.find((p) => p.label === "Range")?.value).toBe("Touch");
    expect(props.find((p) => p.label === "Duration")?.value).toBe("Instantaneous");
  });

  it("the app's table names the same four, in the book's order", () => {
    expect(SPELL_ENDS[LR]!.ends).toEqual(["blinded", "deafened", "paralyzed", "poisoned"]);
    expect(spellEnds("lesser restoration")).toBe(SPELL_ENDS[LR]);
    expect(spellEnds("Cure Wounds")).toBeUndefined();
    expect(SPELL_ENDS[LR]!.ends.map(conditionWord)).toEqual(["Blinded", "Deafened", "Paralyzed", "Poisoned"]);
  });
});

describe("which one it ends", () => {
  it("the only one of the four they have, with nothing said", () => {
    expect(endsWhich(LR, "Sarah", ["poisoned"], "")).toEqual({ ended: { what: "poisoned" } });
    // What the spell does not end is not counted.
    expect(endsWhich(LR, "Sarah", ["stunned", "paralyzed", "prone"], "")).toEqual({ ended: { what: "paralyzed" } });
  });

  it("one condition: with several of the four on them the casting has to say which", () => {
    expect(endsWhich(LR, "Sarah", ["poisoned", "blinded"], "")).toEqual({ problem: "Sarah is Blinded and Poisoned: say which of them Lesser Restoration ends." });
    expect(endsWhich(LR, "Sarah", ["poisoned", "blinded", "deafened"], "")).toEqual({ problem: "Sarah is Blinded, Deafened and Poisoned: say which of them Lesser Restoration ends." });
    expect(endsWhich(LR, "Sarah", ["poisoned", "blinded"], "Poisoned")).toEqual({ ended: { what: "poisoned" } });
    expect(endsWhich(LR, "Sarah", ["poisoned", "blinded"], " blinded ")).toEqual({ ended: { what: "blinded" } });
  });

  it("with none of them on somebody it ends nothing, and what was named and is not on them is said", () => {
    expect(endsWhich(LR, "Sarah", [], "")).toEqual({ ended: { what: "" } });
    expect(endsWhich(LR, "Sarah", ["stunned"], "")).toEqual({ ended: { what: "" } });
    expect(endsWhich(LR, "Sarah", ["poisoned"], "Deafened")).toEqual({ ended: { what: "", asked: "deafened" } });
  });

  it("a condition the spell does not end is refused by name", () => {
    expect(endsWhich(LR, "Sarah", ["stunned"], "Stunned")).toEqual({ problem: "Lesser Restoration ends one of these: Blinded, Deafened, Paralyzed or Poisoned." });
  });

  it("its words", () => {
    expect(endedSays(LR, "Sarah", { what: "poisoned" })).toBe("Sarah is no longer Poisoned.");
    expect(endedSays(LR, "Sarah", { what: "" })).toBe(NONE);
    expect(endedSays(LR, "Sarah", { what: "", asked: "deafened" })).toBe("Sarah is not Deafened: no card and no line of the fight says so, and Lesser Restoration ends nothing.");
    expect(endedShort({ what: "paralyzed" })).toBe("no longer Paralyzed");
    expect(endedShort({ what: "" })).toBe("nothing to end");
    expect(castResultWords({ targetId: 1, target: "Sarah", damage: [], ended: { what: "blinded" } })).toBe("no longer Blinded");
    expect(endsKeeps(LR)).toBe("The app ends one condition on whoever it is cast on: Blinded, Deafened, Paralyzed or Poisoned. A card of that name is taken off them, and so is what a line of the fight left on them. With more than one of these on them, say which.");
    expect(endsKeeps("Cure Wounds")).toBe("");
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
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const view = (storyId: number, who: number) => castingView(t.world, storyId).find((c) => c.personId === who)!;
  const holding = (storyId: number, who: number): string => view(storyId, who).holding;
  /** The level 2 spell slots somebody has left, of 4. */
  const slots = (storyId: number, who: number): number => view(storyId, who).slots.find((s) => s.level === 2)!.left;
  /** A card of the book's, given by hand. */
  const card = (who: number, name: string, more: Partial<ConditionInput> = {}): void => {
    const input: ConditionInput = { ...BOOK_CONDITIONS.find((c) => c.name === name)!, cause: "", target: "", how: "", strength: 1, seen: "open", ...more };
    giveCondition(t.world, input, { personId: who, origin: more.seen === "sealed" ? "knife" : "player", since: "" });
  };
  /** The cards a screen may see on somebody, by name. */
  const cards = (who: number): string[] => listConditions(t.world.rules.open, { personId: who }).map((c) => c.name);
  /** Something a line of the fight left on somebody, written as such a line. */
  const leave = (storyId: number, gives: Partial<Given>[]): void => {
    const scene = t.world.currentScene(storyId)!;
    t.world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: "Something takes hold.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives } });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [LR, HP, BD].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone casts with a spell save DC of 11 and adds nothing to a saving throw: a 10 on the d20 fails every one of
   * them. Everyone has an Armor Class of 12 and hits with +5: a 10 is a hit.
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
  /** Walter's Hold Person has taken hold of Sarah, and it is Sam's turn in the round after. */
  const heldFast = async (): Promise<number> => {
    const storyId = await begun();
    until(storyId, walter());
    cast(storyId, walter(), HP, [sarah()]);
    until(storyId, sam());
    return storyId;
  };

  describe("what a line of the fight left on them", () => {
    it("Hold Person's hold: Paralyzed no longer, for a Bonus Action and a level 2 spell slot, with no roll", async () => {
      const storyId = await heldFast();
      expect(whats(storyId, sarah())).toEqual(["paralyzed"]);
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah. Sarah is no longer Paralyzed.");
      expect(made.cast!.results).toEqual([{ targetId: sarah(), target: "Sarah", damage: [], ended: { what: "paralyzed" } }]);
      expect(made.lifts).toEqual([{ personId: sarah(), what: "paralyzed" }]);
      expect(made.spends).toEqual({ personId: sam(), costs: ["bonus", "slot"] });
      expect(made.tape).toBeUndefined();
      expect(whats(storyId, sarah())).toEqual([]);
      expect(slots(storyId, sam())).toBe(3);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: false });
    });

    it("they act again: the blow that was refused is struck, and Hold Person asks its saving throw of them no more", async () => {
      const storyId = await heldFast();
      until(storyId, sarah());
      expect(() => hit(storyId, sarah(), walter())).toThrow(/Paralyzed/);
      // Her turn ends with the spell's saving throw made again, and failed again.
      next(storyId);
      expect(whats(storyId, sarah())).toEqual(["paralyzed"]);
      until(storyId, sam());
      cast(storyId, sam(), LR, [sarah()]);
      const before = dice(storyId).length;
      until(storyId, sarah());
      expect(hit(storyId, sarah(), walter()).attack).toMatchObject({ hit: true });
      next(storyId);
      const after = dice(storyId).slice(before);
      expect(after.some((l) => l.dice.cast?.spell === HP || l.dice.check?.kind === "save")).toBe(false);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("the spell that gave it is not ended: its caster holds it still, on nobody", async () => {
      const storyId = await heldFast();
      cast(storyId, sam(), LR, [sarah()]);
      expect(holding(storyId, walter())).toBe(HP);
      expect(lastingNow(t.world, storyId).filter((g) => g.source === HP)).toEqual([]);
    });

    it("Blindness/Deafness's blindness ends the same way", async () => {
      const storyId = await begun();
      until(storyId, walter());
      cast(storyId, walter(), BD, [sarah()]);
      expect(whats(storyId, sarah())).toEqual(["blinded"]);
      until(storyId, sam());
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah. Sarah is no longer Blinded.");
      expect(made.lifts).toEqual([{ personId: sarah(), what: "blinded" }]);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("what rides on the condition goes with it: \"While Poisoned in this way, the creature can't take an action or a Bonus Action\"", async () => {
      expect(spell("spell:stinking-cloud")).toContain("While Poisoned in this way, the creature can't take an action or a Bonus Action.");
      const storyId = await begun();
      const from = { personId: sarah(), who: "Sarah", by: walter(), source: "Stinking Cloud", until: "fight" as const };
      leave(storyId, [
        { ...from, what: "poisoned" },
        { ...from, what: "no-action" },
      ]);
      expect(whats(storyId, sarah())).toEqual(["poisoned", "no-action"]);
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(made.lifts).toEqual([{ personId: sarah(), what: "poisoned" }]);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("every line that left the same condition is answered at once: it is one condition", async () => {
      const storyId = await begun();
      leave(storyId, [{ personId: sarah(), who: "Sarah", by: walter(), source: "Ray of Sickness", until: "fight", what: "poisoned" }]);
      leave(storyId, [{ personId: sarah(), who: "Sarah", by: callum(), source: "A bite", until: "fight", what: "poisoned" }]);
      expect(whats(storyId, sarah())).toEqual(["poisoned", "poisoned"]);
      cast(storyId, sam(), LR, [sarah()]);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("what it does not end stays: Stunned, Prone and Frightened are not its conditions", async () => {
      const storyId = await begun();
      const on = { personId: sarah(), who: "Sarah", by: walter(), source: "A blow", until: "fight" as const };
      leave(storyId, [{ ...on, what: "stunned" }, { ...on, what: "prone" }, { ...on, what: "frightened" }, { ...on, what: "deafened" }]);
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(made.cast!.results[0]!.ended).toEqual({ what: "deafened" });
      expect(whats(storyId, sarah())).toEqual(["stunned", "prone", "frightened"]);
    });
  });

  describe("a card", () => {
    it("a card of that name is taken off them, and the line says so", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      expect(cards(sarah())).toEqual(["Poisoned"]);
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah. Sarah is no longer Poisoned.");
      expect(made.cast!.own).toEqual(["The Poisoned card is taken off Sarah."]);
      expect(cards(sarah())).toEqual([]);
    });

    it("a card and a line of the fight that say the same both go", async () => {
      const storyId = await heldFast();
      card(sarah(), "Paralyzed");
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(made.lifts).toEqual([{ personId: sarah(), what: "paralyzed" }]);
      expect(made.cast!.own).toEqual(["The Paralyzed card is taken off Sarah."]);
      expect(cards(sarah())).toEqual([]);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("outside a fight it ends a card as well, and the spell slot is spent", async () => {
      const storyId = await ready();
      card(sarah(), "Blinded");
      cast(storyId, sam(), LR, [sarah()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah. Sarah is no longer Blinded.");
      expect(cards(sarah())).toEqual([]);
      expect(slots(storyId, sam())).toBe(3);
    });

    it("on themselves: a creature is touched, and the caster is one", async () => {
      const storyId = await begun();
      card(sam(), "Poisoned");
      cast(storyId, sam(), LR, [sam()]);
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sam Calloway. Sam Calloway is no longer Poisoned.");
      expect(cards(sam())).toEqual([]);
    });

    it("a card that is not one of the four stays where it is", async () => {
      const storyId = await begun();
      card(sarah(), "Frightened");
      card(sarah(), "Deafened");
      cast(storyId, sam(), LR, [sarah()]);
      expect(cards(sarah())).toEqual(["Frightened"]);
    });

    it("a sealed card is not found, not ended and not told of", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned", { seen: "sealed" });
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(last(storyId).text).toBe(`Spell. Sam Calloway casts Lesser Restoration at Sarah. ${NONE}`);
      expect(made.cast!.own).toBeUndefined();
      expect(listConditions(t.world.rules.all, { personId: sarah() }).map((c) => c.name)).toEqual(["Poisoned"]);
    });
  });

  describe("one condition", () => {
    it("with two of the four on them the casting is refused until it says which, and nothing is spent", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      card(sarah(), "Blinded");
      const before = dice(storyId).length;
      expect(() => cast(storyId, sam(), LR, [sarah()])).toThrow("Sarah is Blinded and Poisoned: say which of them Lesser Restoration ends.");
      expect(dice(storyId).length).toBe(before);
      expect(slots(storyId, sam())).toBe(4);
      expect(cards(sarah()).sort()).toEqual(["Blinded", "Poisoned"]);
    });

    it("named, that one ends and the other stays", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      card(sarah(), "Blinded");
      const made = cast(storyId, sam(), LR, [sarah()], { choice: "Poisoned" });
      expect(made.cast!.results[0]!.ended).toEqual({ what: "poisoned" });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah. Sarah is no longer Poisoned.");
      expect(cards(sarah())).toEqual(["Blinded"]);
    });

    it("a card and a line of the fight that say different things are two conditions", async () => {
      const storyId = await heldFast();
      card(sarah(), "Poisoned");
      expect(() => cast(storyId, sam(), LR, [sarah()])).toThrow("Sarah is Paralyzed and Poisoned: say which of them Lesser Restoration ends.");
      cast(storyId, sam(), LR, [sarah()], { choice: "Paralyzed" });
      expect(whats(storyId, sarah())).toEqual([]);
      expect(cards(sarah())).toEqual(["Poisoned"]);
    });

    it("it is for one creature, who has to be named", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      expect(() => cast(storyId, sam(), LR, [])).toThrow("Say who Lesser Restoration is cast on.");
      expect(() => cast(storyId, sam(), LR, [sarah(), sam()])).toThrow("Lesser Restoration is for one creature.");
      expect(slots(storyId, sam())).toBe(4);
    });

    it("a condition it does not end is refused by name", async () => {
      const storyId = await begun();
      card(sarah(), "Stunned");
      expect(() => cast(storyId, sam(), LR, [sarah()], { choice: "Stunned" })).toThrow("Lesser Restoration ends one of these: Blinded, Deafened, Paralyzed or Poisoned.");
      expect(slots(storyId, sam())).toBe(4);
    });
  });

  describe("nothing to end", () => {
    it("cast on somebody with none of the four, it is cast all the same: the slot is spent and the line says it ended nothing", async () => {
      const storyId = await begun();
      card(sarah(), "Stunned");
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(last(storyId).text).toBe(`Spell. Sam Calloway casts Lesser Restoration at Sarah. ${NONE}`);
      expect(made.cast!.results[0]!.ended).toEqual({ what: "" });
      expect(made.lifts).toBeUndefined();
      expect(slots(storyId, sam())).toBe(3);
      expect(cards(sarah())).toEqual(["Stunned"]);
    });

    it("naming one they do not have ends nothing either, and leaves the one they have", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      const made = cast(storyId, sam(), LR, [sarah()], { choice: "Deafened" });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah. Sarah is not Deafened: no card and no line of the fight says so, and Lesser Restoration ends nothing.");
      expect(made.cast!.results[0]!.ended).toEqual({ what: "", asked: "deafened" });
      expect(cards(sarah())).toEqual(["Poisoned"]);
    });
  });

  describe("cast with nothing rolled", () => {
    it("the app ends nothing and asks for nobody: what the spell does is told by hand", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      const made = cast(storyId, sam(), LR, [sarah()], { plain: true });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Lesser Restoration at Sarah.");
      expect(made.cast!.results[0]!.ended).toBeUndefined();
      expect(made.lifts).toBeUndefined();
      expect(cards(sarah())).toEqual(["Poisoned"]);
      expect(slots(storyId, sam())).toBe(3);
    });
  });

  describe("the form", () => {
    it("is told what the app ends, that it is for one creature who is named, and that the condition need not be said", async () => {
      const storyId = await begun();
      const s = view(storyId, sam()).spells.find((x) => x.name === LR)!;
      expect(s.ends).toBe(endsKeeps(LR));
      expect(s.keeps).toBeUndefined();
      expect(s.most).toBe(1);
      expect(s.named).toBe(true);
      expect(s.choice).toEqual({ what: "condition", options: ["Blinded", "Deafened", "Paralyzed", "Poisoned"], none: ENDS_ANY });
      expect(s.effect).toBeNull();
      // No other spell is told the same.
      expect(view(storyId, sam()).spells.filter((x) => x.ends).map((x) => x.name)).toEqual([LR]);
    });
  });
});

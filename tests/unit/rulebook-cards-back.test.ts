// A card a spell or a feature ended comes back when its line is taken back (docs/rulebook.md R124). A card is kept
// apart from the story's lines, so the line names the cards it ended: Undo and "Take it back" make them stand again,
// and "Put it back" ends them again. What the casting cost and what it ended go together, as the book has them.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { cardOff } from "../../src/shared/rulebook-restore.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { cardsBack, cardsOf, endCards, endedBy } from "../../src/server/rulebook/cards.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { writeRoll } from "../../src/server/rulebook/dice.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { usesNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { endCondition, giveCondition, listConditions, removeCondition, unendCondition } from "../../src/server/rules/conditions.ts";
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
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);

const LR = "Lesser Restoration";

describe("what the book says", () => {
  it("a spell slot is what the casting costs, and the condition ended is what it does: one never comes without the other", () => {
    expect(spell("spell:lesser-restoration")).toContain("You touch a creature and end one condition on it: Blinded, Deafened, Paralyzed, or Poisoned.");
    expect(words("spells/casting-spells/spell-level/spell-slots")).toContain("When you cast a spell, you expend a slot of that spell's level or higher");
  });

  it("Lay On Hands pays for it from the pool, and Restoring Touch pays for each condition it removes", () => {
    expect(words("classes/paladin/paladin-class-features/level-1-lay-on-hands")).toContain("You can also expend 5 Hit Points from the pool of healing power to remove the Poisoned condition from the creature");
    expect(words("classes/paladin/paladin-class-features/level-14-restoring-touch")).toContain("You must expend 5 Hit Points from the healing pool of Lay On Hands for each of these conditions you remove");
  });
});

describe("in words", () => {
  it("the line says which card went, and what ended it is the spell or the feature by its name", () => {
    expect(cardOff(" Poisoned ", "Sarah")).toBe("The Poisoned card is taken off Sarah.");
    expect(endedBy({ cast: { spell: LR } as never })).toBe("Lesser Restoration.");
    expect(endedBy({ use: { name: "Lay On Hands" } as never })).toBe("Lay On Hands.");
    expect(endedBy({})).toBe("The rule book.");
  });

  it("only a line of dice that names cards has any", () => {
    const line = (kind: "dice" | "cast", data: unknown) => ({ kind, data: JSON.stringify(data) });
    expect(cardsOf(line("dice", { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, cards: [4, 7] }))?.cards).toEqual([4, 7]);
    expect(cardsOf(line("dice", { label: "", sides: 0, rolled: 0, bonus: 0, total: 0 }))).toBeNull();
    expect(cardsOf(line("dice", { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, cards: [] }))).toBeNull();
    expect(cardsOf(line("dice", { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, cards: ["4", 1.5, 9] }))?.cards).toEqual([9]);
    expect(cardsOf(line("cast", { cards: [4] }))).toBeNull();
    expect(cardsOf({ kind: "dice" as const, data: "not a line" })).toBeNull();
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
  const dice = (storyId: number): { id: number; text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ id: m.id, text: m.text, dice: m.dice! }));
  const last = (storyId: number): { id: number; text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const whats = (storyId: number, who: number): string[] => lastingNow(t.world, storyId).filter((g) => g.personId === who).map((g) => g.what);
  /** The level 2 spell slots Sam has left, of 4. */
  const slots = (storyId: number): number => castingView(t.world, storyId).find((c) => c.personId === sam())!.slots.find((s) => s.level === 2)!.left;
  /** What Sam has spent of the pool of Lay On Hands. */
  const pool = (storyId: number): number => usesNow(t.world, storyId, sam())!.state.spent["lay-on-hands"] ?? 0;
  /** A card of the book's, given by hand. Answers its id. */
  const card = (who: number, name: string, more: Partial<ConditionInput> = {}): number => {
    const input: ConditionInput = { ...BOOK_CONDITIONS.find((c) => c.name === name)!, cause: "", target: "", how: "", strength: 1, seen: "open", ...more };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" })!.id;
  };
  /** The cards on somebody that have not ended, by name. */
  const cards = (who: number): string[] => listConditions(t.world.rules.open, { personId: who }).map((c) => c.name);
  /** Every card somebody ever had that was not taken away for good, with why it ended. */
  const ended = (who: number): (string | null)[] => listConditions(t.world.rules.open, { personId: who, includeEnded: true }).map((c) => c.ended?.reason ?? null);
  /** Something a line of the fight left on somebody, written as such a line. */
  const leave = (storyId: number, gives: Partial<Given>[]): void => {
    const scene = t.world.currentScene(storyId)!;
    t.world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: "Something takes hold.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives } });
  };
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const undo = (storyId: number): void => void t.play.undo(t.world, storyId);
  const redo = (storyId: number): void => void t.play.redo(t.world, storyId);

  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "cha", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [{ name: LR, per: 0, asLevel: 0 }] });
  /** Sam is a Paladin of level 14 who has Lesser Restoration prepared. The others have their fists. */
  const ready = async (): Promise<number> => {
    setSheet(t.world, sam(), { scores, proficiency: 5, vitals: vitals(200), attacks: [fists], casting: casting(), character: { cls: "class:paladin", level: 14, species: null, background: null, choices: { method: "own", scores, subclass: true } } } as never);
    for (const who of [sarah(), walter(), callum()]) setSheet(t.world, who, { vitals: vitals(200), attacks: [fists] });
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. */
  const begun = async (): Promise<number> => {
    const storyId = await ready();
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };

  describe("a spell", () => {
    it("the line names the card it ended, and the ending names the line", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(made.cards).toEqual([id]);
      expect(made.cast!.own).toEqual(["The Poisoned card is taken off Sarah."]);
      expect(cards(sarah())).toEqual([]);
      expect(ended(sarah())).toEqual(["Lesser Restoration."]);
      // The ending is that line's: asked about any other line, it stays.
      expect(unendCondition(t.world.rules.open, id, last(storyId).id + 1)).toBe(false);
      expect(cards(sarah())).toEqual([]);
    });

    it("a casting that ends no card names none", async () => {
      const storyId = await begun();
      leave(storyId, [{ personId: sarah(), who: "Sarah", by: walter(), source: "A sting", until: "fight", what: "poisoned" }]);
      const made = cast(storyId, sam(), LR, [sarah()]);
      expect(made.lifts).toEqual([{ personId: sarah(), what: "poisoned" }]);
      expect(made.cards).toBeUndefined();
    });

    it("\"Take it back\" in a fight: the spell slot is back, and so is the card", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      expect(slots(storyId)).toBe(4);
      cast(storyId, sam(), LR, [sarah()]);
      expect(slots(storyId)).toBe(3);
      expect(cards(sarah())).toEqual([]);
      t.play.takeBackInFight(t.world, storyId);
      expect(slots(storyId)).toBe(4);
      expect(cards(sarah())).toEqual(["Poisoned"]);
      // It stands as if it had never been ended: nothing says it ever was.
      expect(ended(sarah())).toEqual([null]);
      expect(last(storyId).dice.cast).toBeUndefined();
    });

    it("cast again after that, it ends the card again, as the new line's doing", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      cast(storyId, sam(), LR, [sarah()]);
      t.play.takeBackInFight(t.world, storyId);
      const again = cast(storyId, sam(), LR, [sarah()]);
      expect(again.cards).toEqual([id]);
      expect(cards(sarah())).toEqual([]);
      expect(slots(storyId)).toBe(3);
    });

    it("a card and a line of the fight that say the same both come back", async () => {
      const storyId = await begun();
      card(sarah(), "Blinded");
      leave(storyId, [{ personId: sarah(), who: "Sarah", by: walter(), source: "Sand in the eyes", until: "fight", what: "blinded" }]);
      cast(storyId, sam(), LR, [sarah()]);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(cards(sarah())).toEqual([]);
      undo(storyId);
      expect(whats(storyId, sarah())).toEqual(["blinded"]);
      expect(cards(sarah())).toEqual(["Blinded"]);
    });

    it("\"Put it back\" ends the card again, and Undo after that brings it back once more", async () => {
      const storyId = await begun();
      card(sarah(), "Poisoned");
      cast(storyId, sam(), LR, [sarah()]);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Poisoned"]);
      redo(storyId);
      expect(cards(sarah())).toEqual([]);
      expect(ended(sarah())).toEqual(["Lesser Restoration."]);
      expect(slots(storyId)).toBe(3);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Poisoned"]);
      expect(slots(storyId)).toBe(4);
      redo(storyId);
      expect(cards(sarah())).toEqual([]);
    });

    it("outside a fight, a reply taken back takes the casting before it with it, and the card stands again", async () => {
      const storyId = await ready();
      card(sarah(), "Deafened");
      cast(storyId, sam(), LR, [sarah()]);
      expect(cards(sarah())).toEqual([]);
      await say(storyId, "Sam asks Sarah whether she can hear him now.");
      expect(cards(sarah())).toEqual([]);
      // The casting belongs to that exchange now, and comes off with it.
      undo(storyId);
      expect(dice(storyId).some((l) => l.dice.cast?.spell === LR)).toBe(false);
      expect(cards(sarah())).toEqual(["Deafened"]);
      expect(slots(storyId)).toBe(4);
      redo(storyId);
      expect(dice(storyId).some((l) => l.dice.cast?.spell === LR)).toBe(true);
      expect(cards(sarah())).toEqual([]);
      expect(slots(storyId)).toBe(3);
    });

    it("only the casting's own card comes back: one ended by hand before stays ended", async () => {
      const storyId = await begun();
      const deaf = card(sarah(), "Deafened");
      card(sarah(), "Poisoned");
      endCondition(t.world.rules.open, deaf, { reason: "Her ears cleared.", quote: "", until: "", origin: "player" });
      cast(storyId, sam(), LR, [sarah()]);
      expect(cards(sarah())).toEqual([]);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Poisoned"]);
      expect(ended(sarah())).toEqual(["Her ears cleared.", null]);
    });

    it("a card taken away for good after the casting stays away, and nothing breaks", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      cast(storyId, sam(), LR, [sarah()]);
      expect(removeCondition(t.world.rules.open, id)).toBe(true);
      undo(storyId);
      expect(cards(sarah())).toEqual([]);
      expect(ended(sarah())).toEqual([]);
      expect(slots(storyId)).toBe(4);
      redo(storyId);
      expect(cards(sarah())).toEqual([]);
      expect(slots(storyId)).toBe(3);
    });

    it("a card ended by hand between Undo and \"Put it back\" keeps the hand's ending", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      cast(storyId, sam(), LR, [sarah()]);
      undo(storyId);
      endCondition(t.world.rules.open, id, { reason: "She slept it off.", quote: "", until: "", origin: "player" });
      redo(storyId);
      expect(ended(sarah())).toEqual(["She slept it off."]);
      // That ending is not the line's, so taking the line back again leaves it.
      undo(storyId);
      expect(ended(sarah())).toEqual(["She slept it off."]);
    });
  });

  describe("a feature", () => {
    it("Lay On Hands: the pool is unspent again, and the Poisoned card is back", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      const made = use(storyId, "lay-on-hands-poison", { target: sarah() });
      expect(made.cards).toEqual([id]);
      expect(made.use!.notes).toEqual(["The Poisoned card is taken off Sarah."]);
      expect(pool(storyId)).toBe(5);
      expect(cards(sarah())).toEqual([]);
      expect(ended(sarah())).toEqual(["Lay On Hands: end Poisoned."]);
      t.play.takeBackInFight(t.world, storyId);
      expect(pool(storyId)).toBe(0);
      expect(cards(sarah())).toEqual(["Poisoned"]);
      redo(storyId);
      expect(pool(storyId)).toBe(5);
      expect(cards(sarah())).toEqual([]);
    });

    it("Restoring Touch: every card it ended comes back, and the 5 of the pool for each", async () => {
      const storyId = await begun();
      const blind = card(sarah(), "Blinded");
      const scared = card(sarah(), "Frightened");
      const made = use(storyId, "restoring-touch", { target: sarah(), amount: 2 });
      expect(made.cards).toEqual([blind, scared]);
      expect(pool(storyId)).toBe(10);
      expect(cards(sarah())).toEqual([]);
      undo(storyId);
      expect(pool(storyId)).toBe(0);
      expect(cards(sarah())).toEqual(["Blinded", "Frightened"]);
      redo(storyId);
      expect(pool(storyId)).toBe(10);
      expect(cards(sarah())).toEqual([]);
      expect(ended(sarah())).toEqual(["Restoring Touch.", "Restoring Touch."]);
    });
  });

  describe("a line made again", () => {
    it("the cards a line ended stand again before it is made again, and the new line ends them as its own", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      const scene = t.world.currentScene(storyId)!;
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use: { personId: sam(), who: "Sam Calloway", action: "a-cure", name: "A cure", spent: [], notes: [] } as never, cards: [id] };
      const first = writeRoll(t.world, { storyId, sceneId: scene.id, text: "Class feature. A cure.", data });
      expect(ended(sarah())).toEqual(["A cure."]);
      // What Heroic Inspiration and a mended roll do before they delete the line (inspire.ts, mend.ts).
      cardsBack(t.world, first);
      t.world.deleteMessage(first.id);
      expect(cards(sarah())).toEqual(["Poisoned"]);
      const second = writeRoll(t.world, { storyId, sceneId: scene.id, text: "Class feature. A cure.", data });
      expect(cards(sarah())).toEqual([]);
      undo(storyId);
      expect(t.world.getMessage(second.id)!.undone_at).not.toBeNull();
      expect(cards(sarah())).toEqual(["Poisoned"]);
    });

    it("ending a line's cards twice ends each once", async () => {
      const storyId = await begun();
      const id = card(sarah(), "Poisoned");
      const scene = t.world.currentScene(storyId)!;
      const row = writeRoll(t.world, { storyId, sceneId: scene.id, text: "Spell.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, cards: [id, id, 999999] } });
      endCards(t.world, row);
      expect(ended(sarah())).toEqual(["The rule book."]);
      cardsBack(t.world, row);
      expect(ended(sarah())).toEqual([null]);
    });
  });
});

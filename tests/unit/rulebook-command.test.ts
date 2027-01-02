// Command played by the app: the word chosen with the casting, the turn of whoever failed the saving throw held to
// it, and the app doing what the word says (docs/rulebook.md R104). Every rule is held against the rule book's own
// sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { COMMAND_KEEPS, COMMAND_MOVES, COMMANDS, commandHint, commandHolds, commandLeaves, commandLeft, commandShort, commandWhy, commandWord, commandWords, obeyWords } from "../../src/shared/rulebook-command.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps, spellMost } from "../../src/shared/rulebook-spell-leaves.ts";
import { castHead } from "../../src/shared/rulebook-spells.ts";
import { stanceOf } from "../../src/shared/rulebook-tell.ts";
import { limitMissing, limitWhy, missing, toldMissing, toldWords, turnsLeft } from "../../src/shared/rulebook-turn.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { commandNow, obeyedNow } from "../../src/server/rulebook/command.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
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
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const entry = (id: string): { duration: string; castingTime: string; level: number; concentration: boolean; range: string; scaling: string } => (book.entry(id) ?? fail(`no entry ${id}`)).entry as never;

describe("what the book says", () => {
  it("Command: a Wisdom saving throw, or the target follows a one-word command on its next turn", () => {
    const text = spell("spell:command");
    expect(text).toContain("You speak a one-word command to a creature you can see within range.");
    expect(text).toContain("The target must succeed on a Wisdom saving throw or follow the command on its next turn.");
    expect(text).toContain("Choose the command from these options:");
    expect(entry("spell:command")).toMatchObject({ level: 1, castingTime: "Action", range: "60 feet", duration: "Instantaneous", concentration: false });
    expect(SPELL_LEAVES.Command).toMatchObject({ on: "fail", most: 1, more: true, says: COMMAND_KEEPS });
    expect(SPELL_LEAVES.Command!.choice).toMatchObject({ what: "command", options: ["Approach", "Drop", "Flee", "Grovel", "Halt"] });
  });

  it("the five commands, in the book's order, and what each has them do", () => {
    const text = spell("spell:command");
    expect(text).toContain("Approach. The target moves toward you by the shortest and most direct route, ending its turn if it moves within 5 feet of you.");
    expect(text).toContain("Drop. The target drops whatever it is holding and then ends its turn.");
    expect(text).toContain("Flee. The target spends its turn moving away from you by the fastest available means.");
    expect(text).toContain("Grovel. The target has the Prone condition and then ends its turn.");
    expect(text).toContain("Halt. On its turn, the target doesn't move and takes no action or Bonus Action.");
    // The book names them in this order, each once as an option.
    expect(COMMANDS.map((c) => text.indexOf(`${c}. The target`) >= 0 || text.indexOf(`${c}. On its turn`) >= 0)).toEqual([true, true, true, true, true]);
    expect([...COMMANDS]).toEqual([...COMMANDS].sort());
    expect(COMMAND_MOVES).toMatchObject({ Approach: { moves: true, dash: false }, Drop: { moves: false, dash: false }, Flee: { moves: true, dash: true }, Grovel: { moves: false, dash: false }, Halt: { moves: false, dash: false } });
  });

  it("a higher spell slot is for one creature more each level", () => {
    expect(entry("spell:command").scaling).toBe("Using a Higher-Level Spell Slot. You can affect one additional creature for each spell slot level above 1.");
    expect([1, 2, 3, 5].map((slot) => spellMost("Command", 1, slot))).toEqual([1, 2, 3, 5]);
  });

  it("the fastest way is the Dash action, leaving somebody's reach gives them an Opportunity Attack, and Prone is got out of with half one's Speed", () => {
    expect(words("rules-glossary/rules-definitions/dash-action")).toContain("When you take the Dash action, you gain extra movement for the current turn. The increase equals your Speed after applying any modifiers.");
    expect(words("rules-glossary/rules-definitions/opportunity-attacks")).toContain("You can make an Opportunity Attack when a creature that you can see leaves your reach using its action, its Bonus Action, its Reaction, or one of its speeds.");
    expect(words("rules-glossary/rules-definitions/prone-condition")).toContain("Your only movement options are to crawl or to spend an amount of movement equal to half your Speed (round down) to right yourself and thereby end the condition.");
    // What is dropped is taken up again with the next attack: nothing of it is kept on a sheet.
    expect(words("rules-glossary/rules-definitions/attack-action")).toContain("You can either equip or unequip one weapon when you make an attack as part of this action.");
    expect(words("rules-glossary/rules-definitions/attack-action")).toContain("Equipping a weapon includes drawing it from a sheath or picking it up.");
    // The Dash is an action: whoever can take none flees on their feet alone.
    expect(words("rules-glossary/rules-definitions/incapacitated-condition")).toContain("You can't take any action, Bonus Action, or Reaction.");
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const told = (word: string): Given[] => givenFrom(commandLeaves(word), { personId: bo, who: "Bo", speed: 30 }, ann, "Command", undefined, { held: false });
  const start: LastingLine = { fight: { type: "start", turn: ann, fighters: [ann, bo, cy].map((personId) => ({ personId, side: personId === ann ? "with" : "against" })) } } as LastingLine;
  const turn = (personId: number, round: number): LastingLine => ({ fight: { type: "turn", turn: personId, round } }) as LastingLine;
  const on = (lines: (LastingLine | null)[]): { until: string; word?: string }[] => lastingOf(lines).filter((g) => g.what === "commanded").map((g) => ({ until: g.until, word: g.word }));

  it("a word is one of the five, however it is written", () => {
    expect(["halt", " Flee ", "GROVEL", "Approach", "drop"].map(commandWord)).toEqual(["Halt", "Flee", "Grovel", "Approach", "Drop"]);
    expect([commandWord("Dance"), commandWord(""), commandWord(undefined), commandWord(3)]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("what a casting leaves: the word waits for their next turn, and is then on them for that turn", () => {
    expect(told("Flee")).toEqual([
      { what: "commanded", personId: bo, who: "Bo", by: ann, source: "Command", until: "their-start", word: "Flee", cast: true, after: [{ what: "commanded", personId: bo, who: "Bo", by: ann, source: "Command", until: "turn", word: "Flee", cast: true }] },
    ]);
    // Before a word is chosen, for the form.
    expect(commandLeaves()).toEqual([{ what: "commanded", until: "their-start", after: [{ what: "commanded", until: "turn" }] }]);
    expect(SPELL_LEAVES.Command!.choice!.leaves("halt")).toEqual(commandLeaves("Halt"));
  });

  it("it waits until their own turn begins, is on them for that turn, and is gone with it", () => {
    const cast: LastingLine = { gives: told("Halt") };
    expect(on([start, cast])).toEqual([{ until: "their-start", word: "Halt" }]);
    // Somebody else's turn changes nothing.
    expect(on([start, cast, turn(cy, 1)])).toEqual([{ until: "their-start", word: "Halt" }]);
    expect(on([start, cast, turn(cy, 1), turn(bo, 1)])).toEqual([{ until: "turn", word: "Halt" }]);
    expect(on([start, cast, turn(cy, 1), turn(bo, 1), turn(ann, 2)])).toEqual([]);
    // Their turn after that is their own again.
    expect(on([start, cast, turn(cy, 1), turn(bo, 1), turn(ann, 2), turn(bo, 2)])).toEqual([]);
    // A fight that ends takes it with it, and it does not come to pass.
    expect(on([start, cast, { fight: { type: "end" } } as LastingLine])).toEqual([]);
    // Outside a fight there is no turn for it.
    expect(on([cast])).toEqual([]);
  });

  it("commanded again by the same caster, the newer word stands", () => {
    expect(on([start, { gives: told("Halt") }, turn(cy, 1), turn(ann, 2), { gives: told("Flee") }])).toEqual([{ until: "their-start", word: "Flee" }]);
    expect(on([start, { gives: told("Halt") }, turn(cy, 1), turn(ann, 2), { gives: told("Flee") }, turn(bo, 2)])).toEqual([{ until: "turn", word: "Flee" }]);
  });

  it("the turn it is on them holds nothing but a Reaction", () => {
    const lines = [start, { gives: told("Halt") }, turn(bo, 1)];
    const left = turnsLeft(lines as never)(bo);
    expect(left).toMatchObject({ actions: 0, attacks: 0, bonus: false, strikes: 0, still: true, reaction: true });
    expect(left.told).toMatchObject({ source: "Command", word: "Halt" });
    expect(left.told!.plain).toMatchObject({ actions: 1, bonus: true, still: false });
    // While it waits their turn is whole, and so is the turn after.
    expect(turnsLeft([start, { gives: told("Halt") }] as never)(bo).told).toBeUndefined();
    expect(turnsLeft([...lines, turn(ann, 2), turn(bo, 2)] as never)(bo)).toMatchObject({ actions: 1, bonus: true, still: false });
    expect(turnsLeft([...lines, turn(ann, 2), turn(bo, 2)] as never)(bo).told).toBeUndefined();
    // Nobody else is held by it.
    expect(turnsLeft(lines as never)(ann).told).toBeUndefined();
  });

  it("says why the turn does not hold an action, a Bonus Action or a move, and nothing against what costs none", () => {
    const left = turnsLeft([start, { gives: told("Halt") }, turn(bo, 1)] as never)(bo);
    const why = "Command: they follow the command Halt this turn, and nothing else fits in it but a Reaction. They do not move, and take no action or Bonus Action.";
    expect(commandWhy("Command", "Halt")).toBe(why);
    expect(toldMissing(left, { costs: ["action"] })).toBe(why);
    expect(toldMissing(left, { costs: ["bonus"] })).toBe(why);
    expect(toldMissing(left, { costs: ["attack"] })).toBe(why);
    expect(toldMissing(left, { costs: ["magic", "slot"] })).toBe(why);
    expect(toldMissing(left, { costs: [], feet: 10 })).toBe(why);
    expect(toldMissing(left, { costs: ["strike"] })).toBe(why);
    expect(toldMissing(left, { costs: [] })).toBe("");
    expect(toldMissing(left, { costs: ["reaction"] })).toBe("");
    expect(limitMissing(left, { costs: ["action"] })).toBe(why);
    // Where the turn itself says no, the command is the reason given.
    expect(missing(left, true, ["action"])).toBe("Their action is used this turn.");
    expect(limitWhy(left, (l) => missing(l, true, ["action"]) === "")).toBe(why);
    expect(missing(left, true, ["reaction"])).toBe("");
    expect(toldWords(left.told!)).toBe("Command: the command Halt, and nothing else this turn");
    expect(commandLeft("Command", "Flee")).toBe("Command: the command Flee, and nothing else this turn");
  });

  it("has words for the screen while it waits and while it is on them", () => {
    const [waits] = told("Flee");
    expect(givenWords(waits!)).toBe("Bo follows the command Flee on their next turn. They spend the turn moving away from whoever commanded them by the fastest way they have.");
    expect(givenWords(waits!.after![0]!)).toBe("Bo follows the command Flee this turn. They spend the turn moving away from whoever commanded them by the fastest way they have.");
    expect(commandWords("Bo", "Grovel", false)).toBe("Bo follows the command Grovel this turn. They are Prone, and the turn ends.");
    expect(givenShort(waits!)).toBe("told to flee next turn");
    expect(givenShort(waits!.after![0]!)).toBe("told to flee");
    expect([commandShort("Halt", true), commandShort("Approach", false)]).toEqual(["told to halt next turn", "told to approach"]);
    expect(COMMANDS.map(commandHolds)).toEqual([
      "They move toward whoever commanded them by the shortest way, and the turn ends once they are within 5 feet.",
      "They drop whatever they are holding, and the turn ends.",
      "They spend the turn moving away from whoever commanded them by the fastest way they have.",
      "They are Prone, and the turn ends.",
      "They do not move, and take no action or Bonus Action.",
    ]);
    expect(commandHolds("Dance")).toBe("");
  });

  it("the form says what the app keeps of it before a word is chosen, and the line says the word", () => {
    expect(spellKeeps("Command", "Ann", false)).toBe(COMMAND_KEEPS);
    expect(COMMAND_KEEPS).toContain("On a failed saving throw: the target follows the word on their next turn, and the app holds that turn to it.");
    for (const c of COMMANDS) expect(COMMAND_KEEPS).toContain(`${c}: `);
    expect(castHead({ who: "Ann", spell: "Command", results: [{ target: "Bo" }] as never, how: "slot", choice: "Flee" })).toBe("Spell. Ann casts Command at Bo, with the word Flee.");
    // Another spell's choice is said as before.
    expect(castHead({ who: "Ann", spell: "Guidance", results: [{ target: "Bo" }] as never, how: "will", choice: "Stealth" })).toBe("Spell. Ann casts Guidance at Bo, for Stealth.");
  });

  it("says what they did when the turn came", () => {
    expect(obeyWords("Halt", "Bo", "Ann")).toBe("Bo follows Ann's command to halt: they do not move, and take no action or Bonus Action.");
    expect(obeyWords("Grovel", "Bo", "Ann")).toBe("Bo follows Ann's command to grovel: they are Prone, and the turn ends.");
    expect(obeyWords("Drop", "Bo", "Ann")).toBe("Bo follows Ann's command to drop what they hold: it is on the ground, and the turn ends.");
    expect(obeyWords("Flee", "Bo", "Ann", { feet: 60 })).toBe("Bo follows Ann's command to flee: they spend the turn moving away from Ann as fast as they can, 60 feet with the Dash action.");
    expect(obeyWords("Flee", "Bo", "Ann", { held: "is held by Cy" })).toBe("Bo follows Ann's command to flee, but is held by Cy. They do nothing else, and the turn ends.");
    expect(obeyWords("Approach", "Bo", "Ann", { feet: 30 })).toBe("Bo follows Ann's command to approach: they move up to Ann by the shortest way, and the turn ends.");
    expect(obeyWords("Approach", "Bo", "Ann", { beside: true })).toBe("Bo follows Ann's command to approach: they are within 5 feet of Ann already, and the turn ends.");
    expect(obeyWords("Approach", "Bo", "Ann", { gone: true })).toBe("Bo follows Ann's command to approach, but Ann is no longer there to go to. They do nothing else, and the turn ends.");
    expect(obeyWords("Approach", "Bo", "Ann", { held: "cannot move (Restrained)" })).toBe("Bo follows Ann's command to approach, but cannot move (Restrained). They do nothing else, and the turn ends.");
  });

  it("the screen says what the turn is for, and that ending it does it", () => {
    expect(commandHint("Flee", "Bo", false, false)).toBe("Bo was told to flee. End the turn: the app makes the move.");
    expect(commandHint("Halt", "Bo", true, false)).toBe("You were told to halt. End the turn.");
    expect(commandHint("Approach", "Bo", true, true)).toBe("You were told to approach, and did. End the turn.");
  });

  it("a move the app made for them lets whoever they left strike as they go", () => {
    const hit = { attack: { personId: cy, targetId: bo, how: "melee", hit: true } } as never;
    const moved = (ran: boolean) => ({ tell: { who: "", you: "", says: "", moved: { personId: bo, left: [cy], near: [], ...(ran ? { ran: true as const } : {}) }, obeys: { personId: bo, word: "Flee" } } }) as never;
    const before = stanceOf([start as never, hit]);
    expect([...(before.near.get(bo) ?? [])]).toEqual([cy]);
    const after = stanceOf([start as never, hit, moved(true)]);
    expect([...(after.near.get(bo) ?? [])]).toEqual([]);
    expect([...(after.ran.get(bo) ?? [])]).toEqual([cy]);
    // A blow as they go does not put the two beside each other again, and the next turn ends the chance.
    expect([...(stanceOf([start as never, hit, moved(true), hit]).near.get(bo) ?? [])]).toEqual([]);
    expect(stanceOf([start as never, hit, moved(true), turn(ann, 2) as never]).ran.size).toBe(0);
    expect(stanceOf([start as never, hit, moved(false)]).ran.size).toBe(0);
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
  const texts = (storyId: number, from: number): string[] =>
    dice(storyId)
      .slice(from)
      .map((l) => l.text);
  const count = (storyId: number): number => dice(storyId).length;
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const command = (storyId: number, by: number, at: number, word: string): DiceRoll => cast(storyId, by, "Command", [at], { choice: word });
  const hit = (storyId: number, by: number, at: number, more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists", ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const on = (storyId: number, who: number): { what: string; until: string; word?: string }[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => ({ what: g.what, until: g.until, ...(g.word ? { word: g.word } : {}) }));
  const give = (who: number, name: string): unknown => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = (...more: string[]) => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Command", "Fire Bolt", ...more].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11
   * (8 + 3 + 0), and a Wisdom saving throw adds nothing: a 10 fails it, an 11 succeeds.
   */
  const ready = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting("Shield"), ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  /** A fight with Sam and Sarah against Walter, on Sam's turn. */
  const begun = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his, mine);
    fight(storyId);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's Command took hold of Walter, and Walter's turn is on. `beside`: Sarah struck him first, and stands beside him. */
  const commanded = async (word: string, beside = false, his: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his);
    command(storyId, sam(), walter(), word);
    if (beside) {
      until(storyId, sarah());
      hit(storyId, sarah(), walter());
    }
    until(storyId, walter());
    return storyId;
  };

  describe("the casting", () => {
    it("the form asks for the word, and says what the app keeps", async () => {
      const storyId = await begun();
      const view = castingView(t.world, storyId)
        .find((c) => c.personId === sam())!
        .spells.find((s) => s.name === "Command")!;
      expect(view.choice).toEqual({ what: "command", options: ["Approach", "Drop", "Flee", "Grovel", "Halt"] });
      expect(view).toMatchObject({ keeps: COMMAND_KEEPS, most: 1, more: true });
    });

    it("it is not cast without one of the five words", async () => {
      const storyId = await begun();
      const was = count(storyId);
      expect(() => cast(storyId, sam(), "Command", [walter()])).toThrow("Say which command Command gives: Approach, Drop, Flee, Grovel, Halt.");
      expect(() => command(storyId, sam(), walter(), "Dance")).toThrow("Say which command Command gives: Approach, Drop, Flee, Grovel, Halt.");
      expect(count(storyId)).toBe(was);
      expect(left(storyId, sam())).toMatchObject({ actions: 1 });
    });

    it("a failed Wisdom saving throw leaves the word on them, waiting for their next turn", async () => {
      const storyId = await begun();
      const made = command(storyId, sam(), walter(), "halt");
      expect(made.cast).toMatchObject({ spell: "Command", how: "slot", slot: 1, concentration: false, choice: "Halt", dc: 11 });
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "wis", success: false });
      const waits = { what: "commanded", personId: walter(), who: "Walter Brask", by: sam(), source: "Command", until: "their-start", word: "Halt", cast: true };
      expect(made.gives).toEqual([{ ...waits, after: [{ ...waits, until: "turn" }] }]);
      expect(made.spends).toEqual({ personId: sam(), costs: ["magic", "slot"] });
      expect(dice(storyId).at(-1)!.text).toMatch(/^Spell\. Sam Calloway casts Command at Walter Brask, with the word Halt\./);
      expect(on(storyId, walter())).toEqual([{ what: "commanded", until: "their-start", word: "Halt" }]);
      // Until his turn comes, nothing of his is held.
      expect(commandNow(t.world, storyId, walter())).toBeUndefined();
      expect(left(storyId, walter()).told).toBeUndefined();
    });

    it("a saving throw that succeeds leaves nothing", async () => {
      const storyId = await begun();
      d20s(11);
      const made = command(storyId, sam(), walter(), "Halt");
      expect(made.cast!.results[0]!.save).toMatchObject({ success: true });
      expect(made).not.toHaveProperty("gives");
      until(storyId, walter());
      expect(left(storyId, walter())).toMatchObject({ actions: 1, bonus: true, still: false });
      expect(left(storyId, walter()).told).toBeUndefined();
    });

    it("a level 2 spell slot is for two creatures with the one word, and no more", async () => {
      const storyId = await begun();
      expect(() => cast(storyId, sam(), "Command", [walter(), sarah()], { choice: "Halt" })).toThrow("Command is for one creature with a level 1 spell slot.");
      expect(() => cast(storyId, sam(), "Command", [walter(), sarah(), sam()], { choice: "Halt", slot: 2 })).toThrow("Command is for at most 2 creatures with a level 2 spell slot.");
      const made = cast(storyId, sam(), "Command", [walter(), sarah()], { choice: "Grovel", slot: 2 });
      expect(made.gives!.map((g) => [g.personId, g.word, g.until])).toEqual([
        [walter(), "Grovel", "their-start"],
        [sarah(), "Grovel", "their-start"],
      ]);
    });

    it("outside a fight there are no turns: the line says the word, and nothing is kept", async () => {
      const storyId = await ready();
      const made = command(storyId, sam(), walter(), "Flee");
      expect(made.cast).toMatchObject({ choice: "Flee" });
      expect(made).not.toHaveProperty("gives");
      expect(dice(storyId).at(-1)!.text).toMatch(/^Spell\. Sam Calloway casts Command at Walter Brask, with the word Flee\./);
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });
  });

  describe("the turn it is for", () => {
    it("holds nothing of theirs: no attack, no spell, and the reason is the command", async () => {
      const storyId = await commanded("Halt");
      expect(on(storyId, walter())).toEqual([{ what: "commanded", until: "turn", word: "Halt" }]);
      expect(commandNow(t.world, storyId, walter())).toMatchObject({ word: "Halt", by: sam() });
      expect(left(storyId, walter())).toMatchObject({ actions: 0, bonus: false, still: true, reaction: true, told: { source: "Command", word: "Halt" } });
      const why = "Walter Brask: Command: they follow the command Halt this turn, and nothing else fits in it but a Reaction. They do not move, and take no action or Bonus Action.";
      const was = count(storyId);
      expect(() => hit(storyId, walter(), sam())).toThrow(why);
      expect(() => cast(storyId, walter(), "Fire Bolt", [sam()])).toThrow(why);
      expect(count(storyId)).toBe(was);
    });

    it("Halt: the app plays the turn by doing nothing, says so, and the turn after is their own", async () => {
      const storyId = await commanded("Halt");
      const was = count(storyId);
      expect(obeyedNow(t.world, storyId, walter())).toBe(false);
      play(storyId);
      const lines = texts(storyId, was);
      expect(lines[0]).toBe("Walter Brask follows Sam Calloway's command to halt: they do not move, and take no action or Bonus Action.");
      expect(dice(storyId)[was]!.dice.tell).toMatchObject({ obeys: { personId: walter(), word: "Halt" } });
      expect(dice(storyId)[was]!.dice).not.toHaveProperty("spends");
      // The turn passed, with no blow struck.
      expect(lines).toHaveLength(2);
      expect(turn(storyId)).not.toBe(walter());
      expect(hp(storyId, sam())).toBe(60);
      expect(hp(storyId, sarah())).toBe(60);
      expect(on(storyId, walter())).toEqual([]);
      // His next turn holds everything again, and the app strikes with it.
      until(storyId, walter());
      expect(left(storyId, walter())).toMatchObject({ actions: 1, bonus: true, still: false });
      expect(left(storyId, walter()).told).toBeUndefined();
      play(storyId);
      expect(hp(storyId, sam()) + hp(storyId, sarah())).toBe(116);
    });

    it("Drop: a line says what they did, and the turn passes", async () => {
      const storyId = await commanded("Drop");
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was)[0]).toBe("Walter Brask follows Sam Calloway's command to drop what they hold: it is on the ground, and the turn ends.");
      expect(turn(storyId)).not.toBe(walter());
      expect(hp(storyId, sam()) + hp(storyId, sarah())).toBe(120);
    });

    it("Grovel: they are Prone until their next turn begins, and getting up then takes half their Speed", async () => {
      const storyId = await commanded("Grovel");
      const was = count(storyId);
      play(storyId);
      const line = dice(storyId)[was]!;
      expect(line.text).toBe("Walter Brask follows Sam Calloway's command to grovel: they are Prone, and the turn ends.");
      expect(line.dice.gives).toEqual([{ what: "prone", personId: walter(), who: "Walter Brask", by: sam(), source: "Command", until: "their-start", cast: true }]);
      expect(turn(storyId)).not.toBe(walter());
      expect(on(storyId, walter())).toEqual([{ what: "prone", until: "their-start" }]);
      // An attack roll from within 5 feet has Advantage against someone Prone.
      until(storyId, sam());
      const blow = hit(storyId, sam(), walter());
      expect(blow.attack).toMatchObject({ mode: "advantage" });
      // As his own turn begins he gets up, which is half his Speed.
      until(storyId, walter());
      expect(on(storyId, walter())).toEqual([]);
      expect(left(storyId, walter())).toMatchObject({ gotUp: true, actions: 1 });
    });

    it("the player ends the turn of someone on their side, and the command is followed first", async () => {
      const storyId = await begun();
      until(storyId, walter());
      command(storyId, walter(), sam(), "Halt");
      until(storyId, sam());
      expect(left(storyId, sam()).told).toMatchObject({ word: "Halt" });
      expect(() => hit(storyId, sam(), walter())).toThrow("Sam Calloway: Command: they follow the command Halt this turn");
      // The app does not play the player's own character, commanded or not.
      expect(() => play(storyId)).toThrow("The app does not play your own character.");
      const was = count(storyId);
      next(storyId);
      expect(texts(storyId, was)[0]).toBe("Sam Calloway follows Walter Brask's command to halt: they do not move, and take no action or Bonus Action.");
      expect(texts(storyId, was)).toHaveLength(2);
      expect(turn(storyId)).not.toBe(sam());
    });

    it("it is followed once: ending the turn after the app said so only passes it", async () => {
      const storyId = await commanded("Flee", true);
      const was = count(storyId);
      play(storyId);
      expect(turn(storyId)).toBe(walter());
      expect(obeyedNow(t.world, storyId, walter())).toBe(true);
      next(storyId);
      expect(turn(storyId)).not.toBe(walter());
      expect(texts(storyId, was).filter((x) => x.includes("command to flee"))).toHaveLength(1);
    });
  });

  describe("Flee and Approach", () => {
    it("Flee: with nobody beside them they spend the turn running, with the Dash action, and the turn passes", async () => {
      const storyId = await commanded("Flee");
      const was = count(storyId);
      play(storyId);
      const line = dice(storyId)[was]!;
      expect(line.text).toBe("Walter Brask follows Sam Calloway's command to flee: they spend the turn moving away from Sam Calloway as fast as they can, 60 feet with the Dash action.");
      expect(line.dice.spends).toEqual({ personId: walter(), costs: ["action"], feet: 60, dash: true });
      expect(line.dice.tell).toMatchObject({ moved: { personId: walter(), left: [], near: [] }, obeys: { personId: walter(), word: "Flee" } });
      expect(line.dice.tell!.moved).not.toHaveProperty("ran");
      expect(turn(storyId)).not.toBe(walter());
      expect(hp(storyId, sam()) + hp(storyId, sarah())).toBe(120);
    });

    it("Flee: whoever of the player's side they leave may strike as they go, and the turn waits for that", async () => {
      const storyId = await commanded("Flee", true);
      expect(near(storyId, walter())).toEqual([sarah()]);
      const was = count(storyId);
      play(storyId);
      const line = dice(storyId)[was]!;
      expect(line.dice.tell).toMatchObject({ moved: { personId: walter(), left: [sarah()], near: [], ran: true } });
      // The turn is still his: Sarah has her Reaction to spend or keep.
      expect(turn(storyId)).toBe(walter());
      expect(texts(storyId, was)).toHaveLength(1);
      expect(near(storyId, walter())).toEqual([]);
      expect([...(stanceNow(t.world, storyId).ran.get(walter()) ?? [])]).toEqual([sarah()]);
      const blow = hit(storyId, sarah(), walter(), { back: true });
      expect(blow.attack).toMatchObject({ hit: true });
      expect(blow.attack).toMatchObject({ chance: "An Opportunity Attack, as Walter Brask turns to run." });
      expect(blow.spends).toEqual({ personId: sarah(), costs: ["reaction"] });
      expect(hp(storyId, walter())).toBe(192);
      // She has one Reaction, and Sam was never beside him.
      expect(() => hit(storyId, sarah(), walter(), { back: true })).toThrow();
      expect(() => hit(storyId, sam(), walter(), { back: true })).toThrow();
      // Asked to play the turn again, the app passes it: the running is done.
      play(storyId);
      expect(turn(storyId)).not.toBe(walter());
      expect(texts(storyId, was).filter((x) => x.includes("command to flee"))).toHaveLength(1);
      // Away from her, he is beside nobody.
      expect(near(storyId, walter())).toEqual([]);
    });

    it("Flee: the player's own character runs as the turn is ended, and an enemy beside them strikes at once", async () => {
      const storyId = await begun();
      until(storyId, walter());
      hit(storyId, walter(), sam());
      expect(hp(storyId, sam())).toBe(56);
      // A round on, with his action back.
      next(storyId);
      until(storyId, walter());
      command(storyId, walter(), sam(), "Flee");
      until(storyId, sam());
      expect(near(storyId, sam())).toEqual([walter()]);
      const was = count(storyId);
      next(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[0]!.text).toBe("Sam Calloway follows Walter Brask's command to flee: they spend the turn moving away from Walter Brask as fast as they can, 60 feet with the Dash action.");
      expect(lines[0]!.dice.tell).toMatchObject({ moved: { personId: sam(), left: [walter()], near: [], ran: true } });
      expect(lines[1]!.dice.attack).toMatchObject({ personId: walter(), targetId: sam(), hit: true });
      expect(lines[1]!.dice.attack).toMatchObject({ chance: "An Opportunity Attack, as Sam Calloway leaves their reach." });
      expect(lines[1]!.dice.spends).toEqual({ personId: walter(), costs: ["reaction"] });
      expect(hp(storyId, sam())).toBe(52);
      expect(lines).toHaveLength(3);
      expect(turn(storyId)).not.toBe(sam());
      expect(near(storyId, sam())).toEqual([]);
    });

    it("Approach: they move up to whoever commanded them, past whoever they stood beside", async () => {
      const storyId = await commanded("Approach", true);
      const was = count(storyId);
      play(storyId);
      const line = dice(storyId)[was]!;
      expect(line.text).toBe("Walter Brask follows Sam Calloway's command to approach: they move up to Sam Calloway by the shortest way, and the turn ends.");
      // On their own Speed, with no Dash and no action.
      expect(line.dice.spends).toEqual({ personId: walter(), costs: [], feet: 30 });
      expect(line.dice.tell).toMatchObject({ moved: { personId: walter(), left: [sarah()], near: [sam()], ran: true } });
      expect(turn(storyId)).toBe(walter());
      expect(near(storyId, walter())).toEqual([sam()]);
      // Sarah lets him go: ending the turn passes it.
      next(storyId);
      expect(turn(storyId)).not.toBe(walter());
      expect(hp(storyId, walter())).toBe(196);
    });

    it("Approach: within 5 feet of them already, the turn simply ends", async () => {
      const storyId = await begun();
      hit(storyId, sam(), walter());
      until(storyId, walter());
      until(storyId, sam());
      command(storyId, sam(), walter(), "Approach");
      until(storyId, walter());
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was)[0]).toBe("Walter Brask follows Sam Calloway's command to approach: they are within 5 feet of Sam Calloway already, and the turn ends.");
      expect(dice(storyId)[was]!.dice).not.toHaveProperty("spends");
      expect(turn(storyId)).not.toBe(walter());
      expect(near(storyId, walter())).toEqual([sam()]);
    });

    it("Flee: someone who can take no action has only their feet, without the Dash action", async () => {
      const storyId = await commanded("Flee");
      // "You can't take any action, Bonus Action, or Reaction."
      give(walter(), "Stunned");
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was)[0]).toBe("Walter Brask follows Sam Calloway's command to flee: they spend the turn moving away from Sam Calloway as fast as they can, 30 feet.");
      expect(dice(storyId)[was]!.dice.spends).toEqual({ personId: walter(), costs: [], feet: 30 });
    });

    it("someone whose Speed is 0 goes nowhere, and does nothing else", async () => {
      const storyId = await commanded("Flee", true);
      give(walter(), "Restrained");
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was)[0]).toBe("Walter Brask follows Sam Calloway's command to flee, but cannot move (Restrained). They do nothing else, and the turn ends.");
      expect(dice(storyId)[was]!.dice).not.toHaveProperty("spends");
      expect(turn(storyId)).not.toBe(walter());
      expect(near(storyId, walter())).toEqual([sarah()]);
    });
  });

  describe("who follows nothing", () => {
    it("someone who is down when that turn comes does nothing, and the word is gone with the turn", async () => {
      const storyId = await begun({}, { vitals: vitals(60, { deathSaves: true }) });
      until(storyId, walter());
      command(storyId, walter(), sam(), "Flee");
      changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 60 }, quiet);
      expect(standingIn(t.world, storyId, sam()).standing.state).not.toBe("up");
      until(storyId, sam());
      expect(on(storyId, sam())).toEqual([{ what: "commanded", until: "turn", word: "Flee" }]);
      const was = count(storyId);
      next(storyId);
      expect(turn(storyId)).not.toBe(sam());
      expect(dice(storyId).slice(was).some((l) => l.dice.tell?.obeys)).toBe(false);
      expect(on(storyId, sam()).filter((g) => g.what === "commanded")).toEqual([]);
    });

  });

  describe("beside the rest of the app", () => {
    it("taking it back goes to what the player did last, not to what the command had an enemy do", async () => {
      const storyId = await commanded("Halt");
      play(storyId);
      // The newest lines: Walter's turn began, he halted, the turn passed. The player's last doing was passing it to him.
      expect(linesToTakeBack(t.world, storyId)).toBe(3);
    });
  });
});

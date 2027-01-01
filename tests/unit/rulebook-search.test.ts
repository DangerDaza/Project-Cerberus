// The Search action against somebody hidden, in a fight (docs/rulebook.md R202): an action and a Wisdom (Perception)
// check against the total of the check that hid them, and whoever is found is hidden no longer. Every rule is held
// against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { saveTotal, useSaveLine } from "../../src/shared/rulebook-classes.ts";
import { HIDE, HIDE_ID } from "../../src/shared/rulebook-hide.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { SEARCH, SEARCH_ID, searchCame, searchDoes, searchNobody, searchTries } from "../../src/shared/rulebook-search.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { stanceOf, type StanceLine } from "../../src/shared/rulebook-tell.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { cannotSearch, hiddenFrom, searchView } from "../../src/server/rulebook/search.ts";
import { stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : JSON.stringify(b)))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spellWords = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  const search = words("rules-glossary/rules-definitions/search-action");
  const hide = words("rules-glossary/rules-definitions/hide-action");

  it("the Search action is a Wisdom check, with Perception for a creature that is concealed", () => {
    expect(search).toContain("When you take the Search action, you make a Wisdom check to discern something that isn't obvious.");
    expect(search).toMatch(/Perception[^|]*Concealed creature or object/);
  });

  it("the total of the check that hid somebody is what finding them is rolled against, and finding them ends it", () => {
    expect(hide).toContain("Make note of your check's total, which is the DC for a creature to find you with a Wisdom (Perception) check.");
    expect(hide).toContain("You stop being hidden immediately after any of the following occurs: you make a sound louder than a whisper, an enemy finds you,");
  });

  it("the action Haste gives is not for searching", () => {
    expect(spellWords("spell:haste")).toContain("That action can be used to take only the Attack (one attack only), Dash, Disengage, Hide, or Utilize action.");
  });
});

describe("the words", () => {
  it("says what was tried, whom it found and whom it did not, and why there is nobody to find", () => {
    expect(SEARCH).toBe("Search");
    expect(SEARCH_ID).toBe("search");
    expect(searchDoes([{ name: SAM, dc: 17 }])).toBe("Their action: a Wisdom (Perception) check against 17 for Sam Calloway. Whoever is found is hidden no longer");
    expect(searchDoes([{ name: "Sarah", dc: 15 }, { name: SAM, dc: 17 }])).toBe("Their action: a Wisdom (Perception) check against 15 for Sarah and 17 for Sam Calloway. Whoever is found is hidden no longer");
    expect(searchTries(WALTER)).toBe("Walter Brask looks and listens for whoever is out of sight.");
    expect(searchCame(WALTER, [], [SAM])).toBe("Walter Brask finds nobody.");
    expect(searchCame(WALTER, [SAM], [])).toBe("Walter Brask finds Sam Calloway, who is out of sight no longer.");
    expect(searchCame(WALTER, [SAM, "Sarah"], [])).toBe("Walter Brask finds Sam Calloway and Sarah, who are out of sight no longer.");
    expect(searchCame(WALTER, ["Sarah"], [SAM])).toBe("Walter Brask finds Sarah, who is out of sight no longer. Sam Calloway stays out of sight.");
    expect(searchCame(WALTER, ["Sarah"], [SAM, "Dawn Reyes"])).toBe("Walter Brask finds Sarah, who is out of sight no longer. Sam Calloway and Dawn Reyes stay out of sight.");
    expect(searchNobody(SAM)).toBe("Nobody against Sam Calloway is hidden, so there is nobody to search for.");
  });

  it("teaches the narrator the deed, and never to count its action a second time", () => {
    expect(TELL_RULES).toContain('- {"do": "search", "who": ""}: someone looks and listens for an enemy who is out of sight. Only when somebody against them is given to you as out of sight. The app rolls it, and it takes their action: never say whether they find anybody.');
    expect(TELL_RULES).toContain('"hide", "search" or "help" under "does" is counted by itself, so "uses" is "none" for it.');
    // Looking for a thing is still an action the narrator prices.
    expect(TELL_RULES).toContain('"uses": "action" for what takes real effort: first aid, lending a hand with a task, searching for some thing,');
    const people = [
      { personId: 1, name: SAM },
      { personId: 2, name: WALTER },
    ];
    const read = (uses: string, does: unknown[]) => readTell(JSON.stringify({ says: "They look about.", uses, feet: 0, dash: false, near: [], slips: false, does, where: [], next: [], guard: [], roll: null }), people);
    expect(read("none", [{ do: "search", who: SAM }])).toMatchObject({ uses: "none", does: [{ do: "search", who: 1 }] });
    expect(read("action", [{ do: "search", who: SAM }])!.uses).toBe("none");
    expect(read("action", [])!.uses).toBe("action");
    expect(readTell(JSON.stringify({ says: "x", uses: "none", does: [{ do: "search", who: "Nobody" }] }), people)).toBeNull();
  });
});

describe("read back from a fight's lines", () => {
  const hid = (who: number, save: Record<string, unknown>): StanceLine => ({ use: { personId: who, what: HIDE, action: HIDE_ID, saves: [{ success: true, ...save }] } }) as StanceLine;
  const found = (...ids: number[]): StanceLine => ({ use: { personId: 9, what: SEARCH, action: SEARCH_ID, saves: [{ success: true }], found: ids.map((personId) => ({ personId })) } }) as StanceLine;
  const after = (...lines: StanceLine[]): [number, number][] => [...stanceOf(lines).hidden];

  it("whoever is hidden is kept with the total of the check that hid them", () => {
    expect(after(hid(1, { dice: [15], mode: "normal", bonus: 2 }))).toEqual([[1, 17]]);
    expect(after(hid(1, { dice: [4, 16], mode: "advantage", bonus: 3 }))).toEqual([[1, 19]]);
    expect(after(hid(1, { dice: [18, 16], mode: "disadvantage", bonus: 3 }))).toEqual([[1, 19]]);
    // A die that a feature counts as higher: the line says what it came to.
    expect(after(hid(1, { dice: [4], mode: "normal", bonus: 9, total: 19 }))).toEqual([[1, 19]]);
    // No check hides anybody with less than the 15 it is made against.
    expect(after(hid(1, {}))).toEqual([[1, 15]]);
  });

  it("whoever is found is hidden no longer, and the others stay hidden", () => {
    const two = [hid(1, { dice: [15], bonus: 0 }), hid(2, { dice: [18], bonus: 0 })];
    expect(after(...two, found(1))).toEqual([[2, 18]]);
    expect(after(...two, found(1, 2))).toEqual([]);
    expect(after(...two, found())).toEqual([[1, 15], [2, 18]]);
    // Hidden again later is hidden against the new check.
    expect(after(...two, found(1), hid(1, { dice: [20], bonus: 1 }))).toEqual([[2, 18], [1, 21]]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 15;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, SAM);
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, WALTER);
  const callum = (): number => personId(t.world, "Callum Reyes");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const last = (storyId: number): { text: string; dice: DiceRoll } => {
    const m = state(storyId).messages.filter((x) => x.kind === "dice" && x.dice).at(-1)!;
    return { text: m.text, dice: m.dice! };
  };
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const does = (storyId: number, who: number, what: "hide" | "search"): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: what }, quiet);
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const hidden = (storyId: number): number[] => [...stanceNow(t.world, storyId).hidden.keys()].sort((a, b) => a - b);
  const sorted = (...ids: number[]): number[] => ids.sort((a, b) => a - b);
  const give = (who: number, name: string): void => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const behind = (storyId: number, who: number, name: string): void => {
    const tell = { who: name, you: "", says: "", places: [{ personId: who, who: name, place: "behind the cart", cover: "three-quarters" as const }] };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell } });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = { hpMax: 200, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  type Sheets = Partial<Record<"sam" | "sarah" | "walter" | "callum", Record<string, unknown>>>;
  /** Everyone's Dexterity and Wisdom are 10 and nobody is proficient in anything: a check is the d20 alone. */
  const ready = async (sheets: Sheets = {}): Promise<number> => {
    for (const [who, id] of [["sam", sam()], ["sarah", sarah()], ["walter", walter()], ["callum", callum()]] as const) setSheet(t.world, id, { scores: plain, proficiency: 3, vitals, attacks: [fists], ...sheets[who] } as never);
    return startStory(t, ["Sarah", WALTER, "Callum Reyes"]);
  };
  /** Sam and Sarah against Walter and Callum, acting in that order. Sam hides with a 15 on the die and Sarah with an 18, and then it is Walter's turn. */
  const hiding = async (sheets: Sheets = {}): Promise<number> => {
    const storyId = await ready(sheets);
    const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    behind(storyId, sam(), SAM);
    behind(storyId, sarah(), "Sarah");
    bookDice.d20 = () => 15;
    does(storyId, sam(), "hide");
    next(storyId);
    bookDice.d20 = () => 18;
    does(storyId, sarah(), "hide");
    next(storyId);
    expect(turn(storyId)).toBe(walter());
    expect(hidden(storyId)).toEqual(sorted(sam(), sarah()));
    return storyId;
  };

  /** The other way round: Walter hides with a 15, and then it is Sam's turn. */
  const sought = async (sheets: Sheets = {}): Promise<number> => {
    const storyId = await ready(sheets);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    until(storyId, walter());
    behind(storyId, walter(), WALTER);
    does(storyId, walter(), "hide");
    until(storyId, sam());
    return storyId;
  };

  it("takes the action and one Wisdom (Perception) check, held against the total each of them hid with", async () => {
    const storyId = await hiding();
    expect(hiddenFrom(t.world, storyId, walter())).toEqual([{ personId: sam(), name: SAM, dc: 15 }, { personId: sarah(), name: "Sarah", dc: 18 }]);
    bookDice.d20 = () => 15;
    const made = does(storyId, walter(), "search");
    expect(made.use).toMatchObject({ personId: walter(), who: WALTER, action: "search", name: "Search", what: "Search", found: [{ personId: sam(), who: SAM }] });
    expect(made.use!.saves).toMatchObject([{ targetId: walter(), target: WALTER, ability: "wis", skill: "perception", dc: 15, dice: [15], bonus: 0, success: true }]);
    expect(made.spends).toMatchObject({ personId: walter(), costs: ["action"] });
    expect(last(storyId).text).toBe("Walter Brask looks and listens for whoever is out of sight. Check for Walter Brask, Wisdom (Perception): d20 rolled 15, total 15 against 15. Succeeded. Walter Brask finds Sam Calloway, who is out of sight no longer. Sarah stays out of sight.");
    expect(hidden(storyId)).toEqual([sarah()]);
    expect(left(storyId, walter()).actions).toBe(0);
    expect(left(storyId, walter()).bonus).toBe(true);
    // The next one on their side need not search for him again: he is hidden from nobody.
    next(storyId);
    expect(hit(storyId, callum(), sam()).attack!.because).not.toContain("Sam Calloway is hidden: Disadvantage.");
    until(storyId, sam());
    expect(hit(storyId, sam(), walter()).attack!.because).not.toContain("Hidden: Advantage.");
  });

  it("a check as high as the higher of the two finds both", async () => {
    const storyId = await hiding();
    bookDice.d20 = () => 18;
    expect(does(storyId, walter(), "search").use!.found).toEqual([{ personId: sam(), who: SAM }, { personId: sarah(), who: "Sarah" }]);
    expect(last(storyId).text).toContain("Walter Brask finds Sam Calloway and Sarah, who are out of sight no longer.");
    expect(hidden(storyId)).toEqual([]);
  });

  it("a check under both finds nobody, and the action is gone all the same", async () => {
    const storyId = await hiding();
    bookDice.d20 = () => 14;
    const made = does(storyId, walter(), "search");
    expect(made.use!.found).toBeUndefined();
    expect(last(storyId).text).toBe("Walter Brask looks and listens for whoever is out of sight. Check for Walter Brask, Wisdom (Perception): d20 rolled 14, total 14 against 15. Failed. Walter Brask finds nobody.");
    expect(hidden(storyId)).toEqual(sorted(sam(), sarah()));
    expect(left(storyId, walter()).actions).toBe(0);
    expect(() => does(storyId, walter(), "search")).toThrow("Their action is used this turn.");
  });

  it("counts Wisdom, proficiency in Perception, and a condition that is in the way of a check", async () => {
    const storyId = await hiding({ walter: { scores: { ...plain, wis: 14 }, skills: ["perception"] } });
    bookDice.d20 = () => 13;
    expect(does(storyId, walter(), "search").use!.saves).toMatchObject([{ dc: 15, dice: [13], bonus: 5, success: true }]);
    expect(hidden(storyId)).toEqual([]);

    const other = await hiding();
    give(walter(), "Poisoned");
    const dice = [18, 9];
    bookDice.d20 = () => dice.shift() ?? 1;
    expect(does(other, walter(), "search").use!.saves).toMatchObject([{ dice: [18, 9], mode: "disadvantage", success: false }]);
    expect(hidden(other)).toEqual(sorted(sam(), sarah()));
  });

  it("whoever is Blinded can listen for them, and searches as well as before", async () => {
    const storyId = await hiding();
    give(walter(), "Blinded");
    bookDice.d20 = () => 15;
    expect(does(storyId, walter(), "search").use!.saves).toMatchObject([{ dice: [15], mode: "normal", success: true }]);
    expect(hidden(storyId)).toEqual([sarah()]);
  });

  it("is taken back as one line, and whoever it found is hidden again", async () => {
    const storyId = await sought();
    bookDice.d20 = () => 20;
    does(storyId, sam(), "search");
    expect(hidden(storyId)).toEqual([]);
    expect(linesToTakeBack(t.world, storyId)).toBe(1);
    t.world.db.remove("Message", t.world.listMessages(storyId).at(-1)!.id);
    expect(hidden(storyId)).toEqual([walter()]);
    expect(left(storyId, sam()).actions).toBe(1);
  });

  it("is refused when nobody against them is hidden, out of turn, when down, when they can take no action, and outside a fight", async () => {
    const storyId = await hiding();
    // Sam and Sarah are hidden from Walter, and nobody is hidden from them.
    expect(() => does(storyId, sam(), "search")).toThrow("Nobody against Sam Calloway is hidden, so there is nobody to search for.");
    expect(() => does(storyId, callum(), "search")).toThrow("It is not their turn yet.");
    expect(left(storyId, walter()).actions).toBe(1);
    give(walter(), "Stunned");
    expect(() => does(storyId, walter(), "search")).toThrow("Stunned: Walter Brask can take no action, Bonus Action or Reaction.");
    changeHitPoints(t.world, storyId, { personId: callum(), action: "damage", amount: 500, kind: "Bludgeoning" }, quiet);
    expect(cannotSearch(t.world, storyId, { id: callum(), name: "Callum Reyes" })).toMatch(/Callum Reyes is dead/);
    expect(searchView(t.world, storyId, callum())).toBeUndefined();

    const calm = await ready();
    expect(() => does(calm, sam(), "search")).toThrow("Sam Calloway is not in a fight. Outside one, tell it in the story, and a check settles it.");
  });

  it("nobody searches for the dead", async () => {
    const storyId = await hiding();
    changeHitPoints(t.world, storyId, { personId: sarah(), action: "damage", amount: 500, kind: "Bludgeoning" }, quiet);
    expect(hiddenFrom(t.world, storyId, walter()).map((h) => h.personId)).toEqual([sam()]);
  });

  it("the action Haste gives is not for it", async () => {
    const storyId = await hiding({
      walter: { casting: { ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [{ name: "Haste", per: 0, asLevel: 0 }] } },
    });
    castSpell(t.world, storyId, { personId: walter(), spell: "Haste", targets: [walter()] }, quiet);
    until(storyId, sam());
    until(storyId, walter());
    hit(storyId, walter(), callum());
    expect(left(storyId, walter())).toMatchObject({ actions: 0, haste: true });
    expect(() => does(storyId, walter(), "search")).toThrow("Their action is used this turn.");
    expect(left(storyId, walter()).haste).toBe(true);
  });

  it("a Rogue's Reliable Talent counts in the total that has to be met", async () => {
    const rogue = { scores: { ...plain, dex: 16 }, skills: ["stealth"], features: ["reliable-talent"], character: { cls: "class:rogue", level: 7, species: null, background: null, choices: { method: "own", scores: plain, subclass: true } } };
    const storyId = await ready({ sam: rogue });
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    until(storyId, sam());
    behind(storyId, sam(), SAM);
    bookDice.d20 = () => 4;
    // The 4 counts as a 10: 16 in all, and not the 10 that the die and the bonus come to.
    const made = useFeature(t.world, storyId, { personId: sam(), action: "cunning-action", choice: "Hide" }, quiet);
    expect(made.use!.saves).toMatchObject([{ dice: [4], bonus: 6, total: 16, success: true }]);
    expect(last(storyId).text).toContain("d20 rolled 4, plus 6, total 16 against 15. Succeeded.");
    expect(stanceNow(t.world, storyId).hidden.get(sam())).toBe(16);
    until(storyId, walter());
    bookDice.d20 = () => 15;
    expect(does(storyId, walter(), "search").use!.saves).toMatchObject([{ dc: 16, success: false }]);
    expect(hidden(storyId)).toEqual([sam()]);
  });

  it("a search that failed can be mended like any check, and finds them after all", async () => {
    const fighter = { character: { cls: "class:fighter", level: 2, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } };
    const storyId = await sought({ sam: fighter });
    bookDice.d20 = () => 12;
    does(storyId, sam(), "search");
    expect(hidden(storyId)).toEqual([walter()]);
    const offer = mendView(t.world, storyId)[0]!;
    expect(offer).toMatchObject({ personId: sam(), how: "tactical-mind", words: "Sam Calloway's Wisdom (Perception) check failed by 3." });
    bookDice.die = () => 4;
    mendRoll(t.world, storyId, { messageId: offer.messageId, personId: sam(), how: "tactical-mind" }, quiet);
    expect(last(storyId).dice.use!.found).toEqual([{ personId: walter(), who: WALTER }]);
    expect(hidden(storyId)).toEqual([]);
    expect(left(storyId, sam()).actions).toBe(0);
  });

  it("whoever it is for is told whom they could find and how likely that is", async () => {
    const storyId = await hiding();
    expect(searchView(t.world, storyId, walter())).toEqual({ personId: walter(), whom: [{ personId: sam(), name: SAM, dc: 15, chance: 0.3 }, { personId: sarah(), name: "Sarah", dc: 18, chance: 0.15 }] });
    expect(state(storyId).rulebook!.search).toEqual(searchView(t.world, storyId, walter()));
    until(storyId, sam());
    expect(state(storyId).rulebook!.search).toBeUndefined();
  });

  describe("told to the narrator", () => {
    it("is done by the app, for the action, and the narrator is told who is out of sight", async () => {
      const storyId = await sought();
      bookDice.d20 = () => 16;
      await tellInFight(t.app, t.world, storyId, { text: "I look for Walter Brask" }, quiet);
      expect(standinHeard.at(-1)!.all).toMatch(/Walter Brask: [^\n]*behind the cart\.\nOut of sight: nobody against them knows quite where\./);
      expect(standinHeard.at(-1)!.all.match(/Out of sight: nobody/g)).toHaveLength(1);
      expect(last(storyId).dice.use).toMatchObject({ action: "search", found: [{ personId: walter(), who: WALTER }] });
      expect(last(storyId).dice.spends!.costs).toEqual(["action"]);
      expect(hidden(storyId)).toEqual([]);
      expect(left(storyId, sam()).actions).toBe(0);
    });

    it("with nobody hidden, the telling says so and nothing is spent on it", async () => {
      const storyId = await sought();
      bookDice.d20 = () => 16;
      does(storyId, sam(), "search");
      until(storyId, walter());
      until(storyId, sam());
      await tellInFight(t.app, t.world, storyId, { text: "I look for Walter Brask" }, quiet);
      expect(last(storyId).dice.tell!.missed).toEqual(["Nobody against Sam Calloway is hidden, so there is nobody to search for."]);
      expect(left(storyId, sam()).actions).toBe(1);
    });
  });
});

describe("what a check came to", () => {
  const base = { targetId: 1, target: SAM, ability: "dex", skill: "stealth", dc: 15, success: true, because: [] as string[] } as const;

  it("is the die that counted and the bonus, or what a feature counts it as", () => {
    expect(saveTotal({ dice: [12], mode: "normal", bonus: 3 })).toBe(15);
    expect(saveTotal({ dice: [12, 7], mode: "disadvantage", bonus: 3 })).toBe(10);
    expect(saveTotal({ dice: [2], mode: "normal", bonus: 6, total: 16 })).toBe(16);
    expect(useSaveLine({ ...base, dice: [2], mode: "normal", bonus: 6, total: 16 }, "Dexterity")).toBe("Check for Sam Calloway, Dexterity (Stealth): d20 rolled 2, plus 6, total 16 against 15. Succeeded.");
    expect(useSaveLine({ ...base, dice: [12], mode: "normal", bonus: 3 }, "Dexterity")).toBe("Check for Sam Calloway, Dexterity (Stealth): d20 rolled 12, plus 3, total 15 against 15. Succeeded.");
  });
});

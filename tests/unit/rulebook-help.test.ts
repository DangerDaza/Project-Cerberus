// The Help action in a fight (docs/rulebook.md R142): whoever takes it distracts one enemy within 5 feet, the next
// attack roll against that enemy by an ally of theirs has Advantage, and it is over as their next turn begins.
// Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { HELP, HELP_DOES, HELP_ID, helpGiven, helpLean, helpLine, helpNoEnemy, helpTooFar } from "../../src/shared/rulebook-help.ts";
import { allied, givenWords, lastingHelp, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { stanceOf } from "../../src/shared/rulebook-tell.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, leanNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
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
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);

const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const CALLUM = "Callum Reyes";

describe("what the book says", () => {
  it("has the Help action distract an enemy within 5 feet for an ally's next attack roll, until the helper's next turn starts", () => {
    const help = words("rules-glossary/rules-definitions/help-action");
    expect(help).toContain("When you take the Help action, you do one of the following.");
    expect(help).toContain("You momentarily distract an enemy within 5 feet of you, giving Advantage to the next attack roll by one of your allies against that enemy. This benefit expires at the start of your next turn.");
  });

  it("leaves the other half, helping with an ability check, to the GM", () => {
    expect(words("rules-glossary/rules-definitions/help-action")).toContain("The GM has final say on whether your assistance is possible.");
  });
});

describe("the words", () => {
  it("says what was done, why the roll has Advantage, and why it cannot be done", () => {
    expect(HELP).toBe("Help");
    expect(HELP_ID).toBe("help");
    expect(HELP_DOES).toBe("The action: distract an enemy within 5 feet. The next attack roll against them by one of your side has Advantage, until your next turn begins");
    expect(helpLine(SAM, WALTER)).toBe("Sam Calloway takes the Help action and distracts Walter Brask. The next attack roll against Walter Brask by an ally of Sam Calloway's has Advantage, until Sam Calloway's next turn begins.");
    expect(helpLean(SAM, WALTER)).toBe("Help: Sam Calloway distracts Walter Brask. Advantage.");
    expect(helpNoEnemy(SAM, SARAH)).toBe("Sarah is on Sam Calloway's side. The Help action distracts an enemy, for the next attack roll an ally makes against that enemy.");
    expect(helpTooFar(SAM, WALTER)).toBe("Sam Calloway's Speed is 0, and Walter Brask is not within 5 feet of them. The Help action distracts an enemy within 5 feet.");
  });

  it("says what is on the enemy, on their card and in a sentence", () => {
    const g = helpGiven({ id: 1 }, { id: 2, name: WALTER });
    expect(g).toEqual({ what: "distracted", personId: 2, who: WALTER, by: 1, source: "Help", until: "start" });
    expect(givenShort(g)).toBe("distracted");
    expect(givenWords(g)).toBe("Walter Brask is distracted: the next attack roll against them by an ally of whoever did it has Advantage until the next turn of whoever did it begins.");
  });
});

describe("read back from a fight's lines", () => {
  const SAM_ID = 1;
  const SARAH_ID = 2;
  const WALTER_ID = 3;
  const CALLUM_ID = 4;
  const start: LastingLine = {
    fight: {
      type: "start",
      turn: SAM_ID,
      round: 1,
      fighters: [
        { personId: SAM_ID, side: "with" },
        { personId: WALTER_ID, side: "against" },
        { personId: SARAH_ID, side: "with" },
        { personId: CALLUM_ID, side: "against" },
      ],
    },
  };
  const helps: LastingLine = { use: { personId: SAM_ID, action: HELP_ID }, gives: [helpGiven({ id: SAM_ID }, { id: WALTER_ID, name: WALTER })] };
  const turn = (who: number, round = 1, skipped: number[] = []): LastingLine => ({ fight: { type: "turn", turn: who, round, skipped: skipped.map((personId) => ({ personId })) } });
  const blow = (by: number, at: number, hit = true): LastingLine => ({ attack: { personId: by, targetId: at, how: "melee", hit } });
  const waits = (lines: LastingLine[]): boolean => lastingOf([start, helps, ...lines]).some((g) => g.what === "distracted");

  it("knows an ally as somebody else on the same side", () => {
    const side = (id: number): string | undefined => ({ [SAM_ID]: "with", [SARAH_ID]: "with", [WALTER_ID]: "against" })[id];
    expect(allied(side, SARAH_ID, SAM_ID)).toBe(true);
    expect(allied(side, SAM_ID, SAM_ID)).toBe(false);
    expect(allied(side, WALTER_ID, SAM_ID)).toBe(false);
    expect(allied(side, 99, SAM_ID)).toBe(false);
    const on = lastingOf([start, helps]);
    expect(lastingHelp(on, SARAH_ID, WALTER_ID, side)?.by).toBe(SAM_ID);
    expect(lastingHelp(on, SAM_ID, WALTER_ID, side)).toBeUndefined();
    expect(lastingHelp(on, SARAH_ID, CALLUM_ID, side)).toBeUndefined();
  });

  it("is used up by the next attack roll of an ally against that enemy, hit or miss, a weapon's or a spell's", () => {
    expect(waits([])).toBe(true);
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), blow(SARAH_ID, WALTER_ID)])).toBe(false);
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), blow(SARAH_ID, WALTER_ID, false)])).toBe(false);
    const bolt: LastingLine = { cast: { personId: SARAH_ID, spell: "Fire Bolt", results: [{ targetId: WALTER_ID, attack: {} }] } };
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), bolt])).toBe(false);
  });

  it("waits through everything else: the helper's own attack, an enemy's, an attack at somebody else, a spell with no attack roll", () => {
    expect(waits([blow(SAM_ID, WALTER_ID)])).toBe(true);
    expect(waits([turn(WALTER_ID), blow(WALTER_ID, SAM_ID)])).toBe(true);
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), turn(CALLUM_ID), blow(CALLUM_ID, WALTER_ID)])).toBe(true);
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), blow(SARAH_ID, CALLUM_ID)])).toBe(true);
    const flame: LastingLine = { cast: { personId: SARAH_ID, spell: "Sacred Flame", results: [{ targetId: WALTER_ID, save: {} }] } };
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), flame])).toBe(true);
  });

  it("expires as the helper's next turn starts, also when that turn is passed over", () => {
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), turn(CALLUM_ID)])).toBe(true);
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), turn(CALLUM_ID), turn(SAM_ID, 2)])).toBe(false);
    // Sam is down when his turn comes: it goes by, and Walter has the next one.
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), turn(CALLUM_ID), turn(WALTER_ID, 2, [SAM_ID])])).toBe(false);
    expect(waits([turn(WALTER_ID), turn(SARAH_ID), turn(CALLUM_ID), turn(WALTER_ID, 2, [SARAH_ID])])).toBe(true);
  });

  it("puts the helper and the enemy within reach of each other", () => {
    const stance = stanceOf([{ fight: { type: "start" } as never }, { use: { personId: SAM_ID, action: HELP_ID }, gives: [helpGiven({ id: SAM_ID }, { id: WALTER_ID, name: WALTER })] }]);
    expect([...(stance.near.get(SAM_ID) ?? [])]).toEqual([WALTER_ID]);
    expect([...(stance.near.get(WALTER_ID) ?? [])]).toEqual([SAM_ID]);
  });
});

describe("what the narrator is asked for", () => {
  it("is told to put helping a friend in a fight under what the app does, against an enemy", () => {
    expect(TELL_RULES).toContain('{"do": "help", "who": "", "target": "the enemy"}');
    expect(TELL_RULES).toContain('Never for someone who helps a friend: that is "help" under "does".');
    expect(TELL_RULES).not.toContain("Someone who helps gives it to the one they help.");
  });

  it("reads it as one more thing done with the hands", () => {
    const people = [
      { personId: 1, name: SAM },
      { personId: 3, name: WALTER },
    ];
    for (const word of ["help", "distract", "Help"]) {
      const told = readTell(JSON.stringify({ says: "Sam feints.", uses: "none", does: [{ do: word, who: SAM, target: WALTER }] }), people);
      expect(told?.does).toEqual([{ do: "grab", who: 1, target: 3, does: "help" }]);
    }
    expect(readTell(JSON.stringify({ says: "Sam feints.", does: [{ do: "help", who: SAM, target: "Nobody Here" }] }), people)).toBeNull();
  });
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, SAM);
  const sarah = (): number => personId(t.world, SARAH);
  const walter = (): number => personId(t.world, WALTER);
  const callum = (): number => personId(t.world, CALLUM);
  const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  const vitals = (initiative: number, speed = 30) => ({ hpMax: 60, ac: 12, speed, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const casting = (names: string[]) => ({ ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) });

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  /** A fight with Sam first, then Walter, then Callum, then Sarah: Sam and Sarah against Walter and Callum. */
  async function ready(more: { samSpeed?: number; ground?: string } = {}): Promise<number> {
    setSheet(t.world, sam(), { vitals: vitals(9, more.samSpeed), attacks: [fists] } as never);
    setSheet(t.world, walter(), { vitals: vitals(5), attacks: [fists] } as never);
    setSheet(t.world, callum(), { vitals: vitals(3), attacks: [fists] } as never);
    setSheet(t.world, sarah(), { vitals: vitals(1), attacks: [fists], casting: casting(["Fire Bolt", "Sacred Flame"]) } as never);
    const storyId = await startStory(t, [SARAH, WALTER, CALLUM]);
    const fighters = [
      { personId: sam(), side: "with", surprised: false },
      { personId: walter(), side: "against", surprised: false },
      { personId: callum(), side: "against", surprised: false },
      { personId: sarah(), side: "with", surprised: false },
    ];
    fightDo(t.world, storyId, { do: "start", ...(more.ground ? { ground: more.ground } : {}), fighters }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    return storyId;
  }
  const help = (storyId: number, by: number, at: number): DiceRoll => grab(t.world, storyId, { personId: by, targetId: at, does: "help" }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const next = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const waiting = (storyId: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.what === "distracted");
  const better = (storyId: number, by: number, at: number, name: string): string[] => leanNow(t.world, storyId, by, at, name).better;
  const lastText = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;
  const WHY = helpLean(SAM, WALTER);

  it("takes the action, writes what it did, and leaves it on the enemy", async () => {
    const storyId = await ready();
    const roll = help(storyId, sam(), walter());
    expect(lastText(storyId)).toBe(helpLine(SAM, WALTER));
    expect(roll.use).toMatchObject({ personId: sam(), who: SAM, action: "help", name: "Help" });
    expect(roll.spends).toMatchObject({ personId: sam(), costs: ["action"] });
    expect(roll.gives).toEqual([{ what: "distracted", personId: walter(), who: WALTER, by: sam(), source: "Help", until: "start" }]);
    expect(waiting(storyId)).toHaveLength(1);
    expect(turnLeftNow(t.world, storyId, sam())!.left.actions).toBe(0);
    // "an enemy within 5 feet of you": they stand beside each other from now on.
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
    // The action is gone: nothing else that takes one is done this turn.
    expect(() => help(storyId, sam(), callum())).toThrow(/Sam Calloway: /);
    expect(() => hit(storyId, sam(), walter())).toThrow(/Sam Calloway/);
  });

  it("gives Advantage to an ally's attack roll against that enemy, and to nobody else's", async () => {
    const storyId = await ready();
    help(storyId, sam(), walter());
    expect(better(storyId, sarah(), walter(), WALTER)).toContain(WHY);
    // Not the helper's own, not against another enemy, not an enemy's.
    expect(better(storyId, sam(), walter(), WALTER)).not.toContain(WHY);
    expect(better(storyId, sarah(), callum(), CALLUM)).toEqual([]);
    expect(better(storyId, callum(), walter(), WALTER)).not.toContain(WHY);
  });

  it("is spent by the ally's next attack roll against that enemy, and the one after has none of it", async () => {
    const storyId = await ready();
    help(storyId, sam(), walter());
    next(storyId);
    hit(storyId, walter(), sam());
    next(storyId);
    hit(storyId, callum(), sam());
    expect(waiting(storyId)).toHaveLength(1);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sarah());
    const first = hit(storyId, sarah(), walter());
    expect(first.attack).toMatchObject({ mode: "advantage" });
    expect(first.attack!.because).toContain(WHY);
    expect(lastText(storyId)).toContain("the higher of");
    expect(waiting(storyId)).toHaveLength(0);
    expect(better(storyId, sarah(), walter(), WALTER)).not.toContain(WHY);
  });

  it("is spent by a miss as well, and by a spell's attack roll", async () => {
    const storyId = await ready();
    help(storyId, sam(), walter());
    [1, 2, 3].forEach(() => next(storyId));
    bookDice.d20 = () => 1;
    expect(hit(storyId, sarah(), walter()).attack).toMatchObject({ hit: false, mode: "advantage" });
    expect(waiting(storyId)).toHaveLength(0);

    const other = await ready();
    help(other, sam(), walter());
    [1, 2, 3].forEach(() => next(other));
    bookDice.d20 = () => 10;
    const bolt = castSpell(t.world, other, { personId: sarah(), spell: "Fire Bolt", targets: [walter()] }, quiet);
    expect(bolt.cast!.results[0]!.attack).toMatchObject({ mode: "advantage" });
    expect(bolt.cast!.results[0]!.attack!.because).toContain(WHY);
    expect(waiting(other)).toHaveLength(0);
  });

  it("waits through a spell that asks for a saving throw, which is no attack roll", async () => {
    const storyId = await ready();
    help(storyId, sam(), walter());
    [1, 2, 3].forEach(() => next(storyId));
    castSpell(t.world, storyId, { personId: sarah(), spell: "Sacred Flame", targets: [walter()] }, quiet);
    expect(waiting(storyId)).toHaveLength(1);
  });

  it("expires at the start of the helper's next turn when nobody used it", async () => {
    const storyId = await ready();
    help(storyId, sam(), walter());
    [1, 2, 3].forEach(() => next(storyId));
    expect(waiting(storyId)).toHaveLength(1);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(waiting(storyId)).toHaveLength(0);
    expect(better(storyId, sarah(), walter(), WALTER)).not.toContain(WHY);
  });

  it("expires when the helper's turn comes and is passed over, because they can take none", async () => {
    const storyId = await ready();
    [1, 2, 3].forEach(() => next(storyId));
    expect(fightNow(t.world, storyId)!.turn).toBe(sarah());
    help(storyId, sarah(), walter());
    next(storyId);
    changeHitPoints(t.world, storyId, { personId: sarah(), action: "damage", amount: 60, kind: "Bludgeoning" }, quiet);
    [1, 2].forEach(() => next(storyId));
    expect(fightNow(t.world, storyId)!.turn).toBe(callum());
    expect(waiting(storyId)).toHaveLength(1);
    next(storyId);
    // Sarah's turn went by without her: it is Sam's again.
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(t.world.listMessages(storyId).at(-1)!.text).toContain("Sarah is dead and takes no turn.");
    expect(waiting(storyId)).toHaveLength(0);
  });

  it("is for an enemy, by whoever can act, on their own turn", async () => {
    const storyId = await ready();
    expect(() => help(storyId, sam(), sarah())).toThrow(helpNoEnemy(SAM, SARAH));
    expect(() => help(storyId, sam(), sam())).toThrow("Say who helps, and which enemy they distract.");
    expect(() => help(storyId, sarah(), walter())).toThrow(/Sarah/);
    expect(waiting(storyId)).toHaveLength(0);
    changeHitPoints(t.world, storyId, { personId: walter(), action: "damage", amount: 200, kind: "Bludgeoning" }, quiet);
    expect(() => help(storyId, sam(), walter())).toThrow("Walter Brask is dead already.");
    // Outside a fight there are no turns for it to last by.
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(() => help(storyId, sam(), callum())).toThrow("Sam Calloway is not in a fight. Outside one, tell it in the story, and a check settles it.");
  });

  it("is not for somebody at a Speed of 0 against an enemy who is not within their reach", async () => {
    const storyId = await ready({ samSpeed: 0 });
    expect(() => help(storyId, sam(), walter())).toThrow(helpTooFar(SAM, WALTER));
    // Once Walter has struck him, they stand beside each other.
    [1].forEach(() => next(storyId));
    hit(storyId, walter(), sam());
    [1, 2, 3].forEach(() => next(storyId));
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    help(storyId, sam(), walter());
    expect(waiting(storyId)).toHaveLength(1);
  });

  it("on a map is for an enemy within 5 feet", async () => {
    const storyId = await ready({ ground: "open" });
    const put = (id: number, at: Square): void => {
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands: [{ personId: id, size: "medium" as const, ...at }] } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
    };
    put(sam(), { x: 9, y: 11 });
    put(walter(), { x: 9, y: 8 });
    expect(() => help(storyId, sam(), walter())).toThrow(/15 feet away/);
    put(walter(), { x: 9, y: 10 });
    help(storyId, sam(), walter());
    expect(waiting(storyId)).toHaveLength(1);
  });

  it("is done when the narrator is told of it, and a hand lent to a friend is no longer an attack made easier", async () => {
    const storyId = await ready();
    await tellInFight(t.app, t.world, storyId, { text: "I distract Walter Brask so Sarah can get at him" }, quiet);
    expect(waiting(storyId)).toMatchObject([{ personId: walter(), by: sam(), source: "Help" }]);
    expect(turnLeftNow(t.world, storyId, sam())!.left.actions).toBe(0);
    expect(stanceNow(t.world, storyId).next.size).toBe(0);

    const other = await ready();
    await tellInFight(t.app, t.world, other, { text: "I help Sarah with the stuck door" }, quiet);
    expect(waiting(other)).toHaveLength(0);
    expect(stanceNow(t.world, other).next.size).toBe(0);
    expect(turnLeftNow(t.world, other, sam())!.left.actions).toBe(0);
  });
});

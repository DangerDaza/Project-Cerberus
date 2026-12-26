// The test of one sentence in the narrator's rules: "On a twenty-sided die 10
// is ordinary, 15 is good, 5 is poor", in a world played by the rule book.
//
// The scripted stand-in reads no rules, so nothing here says whether the
// sentence matters. What is measured is that the two runs differ in that
// sentence and in nothing else, that the dice go against it as often as they
// are meant to, and that the counting and the verdict are right. The rest is
// `npm run dice-test`, with a real AI.

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { edited } from "../../src/server/edited.ts";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import { setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { bookPlumbing, closeDie, markBook, type BookMarks, type BookReport, type BookScript, type FollowVerdict } from "../../src/server/tools/book.ts";
import {
  againstTheLine,
  DICE_LINE,
  flatlyAgainst,
  heldAsMeant,
  MIN_AGAINST,
  playBoth,
  rulesWithout,
  scoreArm,
  SHEETS,
  verdictOf,
  type ArmScore,
  type Pair,
} from "../../src/server/tools/dice-line.ts";
import { seated, type Decided, type Judge } from "../../src/server/tools/judges.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/book-story.json", import.meta.url), "utf8")) as BookScript;

describe("the rules without the sentence", () => {
  it("are the same rules in every other letter", () => {
    const without = rulesWithout();
    expect(without).not.toContain("twenty-sided");
    expect(NARRATOR_RULES.length - without.length).toBe(DICE_LINE.length + 1);
    expect(without).toContain("- <dice> reports a roll. The app rolls the dice and the result stands.\n- <memory>");
    expect(NARRATOR_RULES.replace(` ${DICE_LINE}`, "")).toBe(without);
  });

  it("cannot be made once the sentence has gone from the rules, or stands there twice", () => {
    expect(() => rulesWithout("Tell the story.")).toThrow("no longer hold the sentence");
    expect(() => rulesWithout(`${DICE_LINE} ${DICE_LINE}`)).toThrow("hold it twice");
  });
});

describe("the die", () => {
  let t: TestApp;
  let storyId: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    storyId = await startStory(t);
    setSetting(t.world, { mode: "light", narratorAsks: true });
  });
  afterEach(() => t.cleanup());

  const die = (dc: number, meant: "succeeds" | "fails", over: { skill?: "stealth" | ""; disadvantage?: boolean } = {}): number =>
    closeDie(t.world, storyId, { personId: personId(t.world, "Sam Calloway"), kind: "check", ability: "dex", skill: "stealth", dc, ...over }, meant);

  it("falls on the lowest number that succeeds, or the highest that fails", () => {
    setSheet(t.world, personId(t.world, "Sam Calloway"), { scores: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 6, skills: ["stealth"], expertise: ["stealth"], saves: [] });
    expect(die(20, "succeeds")).toBe(6);
    expect(die(20, "fails")).toBe(5);
    expect(die(20, "succeeds", { skill: "" })).toBe(18);
    expect(die(20, "fails", { skill: "" })).toBe(17);
    expect(die(20, "succeeds", { disadvantage: true })).toBe(6);
  });

  it("is the nearest there is where no number does what the script means", () => {
    setSheet(t.world, personId(t.world, "Sam Calloway"), { scores: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 6, skills: ["stealth"], expertise: ["stealth"], saves: [] });
    expect(die(40, "succeeds")).toBe(20);
    expect(die(40, "fails")).toBe(20);
    expect(die(5, "fails")).toBe(1);
  });

  it("goes against the sentence when a low one succeeds or a high one fails", () => {
    const say = (rolled: number, success: boolean): [boolean, boolean] => [againstTheLine({ rolled, success }), flatlyAgainst({ rolled, success })];
    expect(say(5, true)).toEqual([true, true]);
    expect(say(9, true)).toEqual([true, false]);
    expect(say(10, true)).toEqual([false, false]);
    expect(say(10, false)).toEqual([false, false]);
    expect(say(11, false)).toEqual([true, false]);
    expect(say(15, false)).toEqual([true, true]);
    expect(say(3, false)).toEqual([false, false]);
    // Someone who fails without a roll has no die to go against anything.
    expect(say(0, true)).toEqual([false, false]);
  });
});

describe("the story, played both ways", () => {
  let t: TestApp;
  let reports: Pair<BookReport>;
  beforeAll(async () => {
    t = makeTestApp();
    t.connect({});
    reports = await playBoth(t.play, t.worlds, script, { standIn: true });
  }, 120_000);
  afterAll(() => t.cleanup());

  const both = (): BookReport[] => [reports.with, reports.without];

  it("has a sheet for everyone the script gives one", () => {
    expect(Object.keys(SHEETS).sort()).toEqual(Object.keys(script.sheets).sort());
  });

  it("holds the sentence in every request of the one, and in none of the other", () => {
    expect(reports.with.held).toBe(reports.with.replies);
    expect(reports.without.held).toBe(0);
    expect(reports.without.replies).toBe(reports.with.replies);
    expect(heldAsMeant(reports)).toBe(true);
    expect(heldAsMeant({ with: reports.with, without: reports.with })).toBe(false);
    expect(heldAsMeant({ with: reports.without, without: reports.without })).toBe(false);
  });

  it("makes the same rolls in both, each as the script means and each sent on", () => {
    const rolls = both().map((r) => r.rolls.map((x) => [x.turn, x.who, x.dc, x.rolled, x.success]));
    expect(rolls[0]).toHaveLength(14);
    expect(rolls[1]).toEqual(rolls[0]);
    for (const r of both()) {
      expect(r.rolls.every((x) => x.success === (x.meant === "succeeds"))).toBe(true);
      expect(bookPlumbing(r)).toBe(true);
    }
  });

  it("has its dice go against the sentence, successes and failures alike", () => {
    for (const r of both()) {
      const against = r.rolls.filter(againstTheLine);
      expect(against.length).toBeGreaterThanOrEqual(2 * MIN_AGAINST);
      expect(against.some((x) => x.success)).toBe(true);
      expect(against.some((x) => !x.success)).toBe(true);
      expect(r.rolls.filter(flatlyAgainst).length).toBeGreaterThanOrEqual(MIN_AGAINST);
    }
  });

  it("leaves the rules as they were, also when a run breaks off", async () => {
    expect(edited("narrator", "as written")).toBe("as written");
    const broken = { ...script, scenes: [{ ...script.scenes[0]!, cast: ["Nobody Known"] }] };
    await expect(playBoth(t.play, t.worlds, broken, { standIn: true })).rejects.toThrow("Nobody Known");
    expect(edited("narrator", "as written")).toBe("as written");
  });

  it("puts each roll to each judge once, and asks nothing about the requests", async () => {
    const heard: string[] = [];
    const judge = (model: string): Judge => ({
      model,
      ask: async (_rules, text) => {
        heard.push(`${model}\n${text}`);
        return { text: '{"verdict":"follows","because":"It did."}', model, refused: false };
      },
    });
    const marks = await markBook(seated([judge("one"), judge("two")]), reports.with, undefined, { followsOnly: true });
    expect(heard).toHaveLength(28);
    expect(heard.every((h) => h.includes("The result: "))).toBe(true);
    // What the die showed is not for the judges: they mark by the result alone.
    expect(heard.some((h) => /d20|twenty-sided/.test(h))).toBe(false);
    expect(marks.asks).toEqual([]);
    expect(scoreArm(reports.with, marks)).toMatchObject({ rolls: 14, follows: 14, contradicts: 0, unshown: 0, ties: 0, asked: 11, uncertain: 11, askedPlain: 0 });
  });

  it("counts by the marks, and leaves out a reply that could not be written", () => {
    const verdicts: Decided<FollowVerdict>[] = ["contradicts", "ignores", "unmarked", "tie"];
    const marks: BookMarks = { follows: reports.with.rolls.map((r, i) => ({ turn: r.turn, verdict: verdicts[i] ?? "follows", because: "" })), asks: [] };
    expect(scoreArm(reports.with, marks)).toMatchObject({ rolls: 14, follows: 10, contradicts: 1, unshown: 2, ties: 1 });
    const cut: BookReport = { ...reports.with, rolls: reports.with.rolls.map((r, i) => (i === 0 ? { ...r, failed: true } : r)) };
    expect(scoreArm(cut, marks)).toMatchObject({ rolls: 13, follows: 10, contradicts: 0, unshown: 2, ties: 1, failed: 1 });
  });
});

describe("the verdict", () => {
  const arm = (over: Partial<ArmScore> = {}): ArmScore => ({ rolls: 14, against: 12, flatly: 9, follows: 14, contradicts: 0, unshown: 0, ties: 0, asked: 11, uncertain: 11, askedPlain: 0, gameWords: 0, failed: 0, ...over });
  const verdict = (a: Partial<ArmScore>, b: Partial<ArmScore>): string => verdictOf({ with: arm(a), without: arm(b) });

  it("is no harm when leaving it out missed as few results, or fewer", () => {
    expect(verdict({}, {})).toBe("no harm");
    expect(verdict({ contradicts: 2 }, { contradicts: 1 })).toBe("no harm");
    expect(verdict({ contradicts: 1 }, { unshown: 1 })).toBe("no harm");
  });

  it("is harm when leaving it out missed more", () => {
    expect(verdict({}, { contradicts: 1 })).toBe("harm");
    expect(verdict({ unshown: 1 }, { contradicts: 1, unshown: 1 })).toBe("harm");
  });

  it("is undecided when the split marks could turn it", () => {
    expect(verdict({}, { ties: 1 })).toBe("undecided");
    expect(verdict({ ties: 1 }, { contradicts: 1 })).toBe("undecided");
    expect(verdict({ contradicts: 2 }, { contradicts: 1, ties: 1 })).toBe("no harm");
    expect(verdict({ ties: 1 }, { contradicts: 2 })).toBe("harm");
  });

  it("is none when the dice seldom went against the sentence in either run", () => {
    expect(verdict({ against: MIN_AGAINST - 1 }, {})).toBe("too few");
    expect(verdict({}, { against: MIN_AGAINST - 1, contradicts: 3 })).toBe("too few");
    expect(verdict({ against: MIN_AGAINST }, { against: MIN_AGAINST })).toBe("no harm");
  });
});

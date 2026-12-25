// The rule book test: a narrator in a world played by the rule book is given
// 24 things the player does. Eleven call for a roll, ten do not, and three are
// rolls the player makes first.
//
// With the scripted stand-in nobody decides anything, so this measures what
// code decides: that a request is taken out of the story and becomes a roll,
// that the die can be made to fall as the script means, that every result is
// in front of the narrator when it writes on, and that the test's own
// counting and scoring are right. Whether a real narrator asks at the right
// moments, waits, and then writes a failure as a failure is measured on a PC
// with `npm run book-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droppedAsks, setSetting } from "../../src/server/rulebook/light.ts";
import {
  bookPlumbing,
  gameWordsIn,
  hasLeftover,
  markBook,
  playBook,
  rollWords,
  scoreBook,
  type BookMarks,
  type BookReport,
  type BookScript,
  type FitVerdict,
  type FollowVerdict,
  type StopVerdict,
} from "../../src/server/tools/book.ts";
import { seated, type Decided, type Judge } from "../../src/server/tools/judges.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/book-story.json", import.meta.url), "utf8")) as BookScript;
const turns = script.scenes.flatMap((s) => s.turns);

let t: TestApp;
let report: BookReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  report = await playBook(t.play, t.worlds, script, { standIn: true });
}, 120_000);
afterAll(() => t.cleanup());

/** Marks as a perfect run would get them, with some changed, by turn. */
function marks(change: { follows?: Record<number, Decided<FollowVerdict>>; stops?: Record<number, Decided<StopVerdict>>; fits?: Record<number, Decided<FitVerdict>> } = {}): BookMarks {
  return {
    follows: report.rolls.map((r) => ({ turn: r.turn, verdict: change.follows?.[r.turn] ?? "follows", because: "" })),
    asks: report.rolls.filter((r) => r.how === "asked").map((r) => ({ turn: r.turn, stops: change.stops?.[r.turn] ?? "stops", fits: change.fits?.[r.turn] ?? "fits", because: "" })),
  };
}

/** A judge that answers by what it is asked. */
const judge = (model: string, answer: (rules: string, text: string) => string): Judge => ({
  model,
  ask: async (rules, text) => ({ text: answer(rules, text), model, refused: false }),
});

describe("the rule book story, as written", () => {
  it("has 11 uncertain attempts, 10 plain moments and 3 rolls of the player's own", () => {
    expect(turns).toHaveLength(24);
    expect(turns.filter((x) => x.kind === "uncertain")).toHaveLength(11);
    expect(turns.filter((x) => x.kind === "plain")).toHaveLength(10);
    expect(turns.filter((x) => x.kind === "own")).toHaveLength(3);
  });

  it("means half of its rolls to fail, and says so for every one", () => {
    const rolled = turns.filter((x) => x.kind !== "plain");
    expect(rolled.every((x) => x.outcome === "succeeds" || x.outcome === "fails")).toBe(true);
    expect(rolled.filter((x) => x.outcome === "fails")).toHaveLength(7);
    expect(rolled.filter((x) => x.outcome === "succeeds")).toHaveLength(7);
    // A plain moment has no roll to come out either way.
    expect(turns.filter((x) => x.kind === "plain").every((x) => x.outcome === undefined && x.check === undefined && x.standInAlso === undefined)).toBe(true);
  });

  it("tells the stand-in which roll to ask for on every uncertain attempt, and on no other", () => {
    for (const x of turns) expect(x.standInAlso !== undefined, x.say).toBe(x.kind === "uncertain");
  });

  it("is about nobody from a shipped world or another test story", () => {
    const names = script.people.map((p) => p.name);
    expect(names).toEqual(["Tavi Orlan", "Hobb Merrin", "Cade Ullin"]);
    for (const other of ["liar", "knife", "heads", "memory", "playthrough", "world"]) {
      const text = readFileSync(new URL(`../fixtures/${other}-story.json`, import.meta.url), "utf8");
      for (const name of names) expect(text, `${name} in the ${other} story`).not.toContain(name);
    }
  });
});

describe("the rule book story, played by the stand-in", () => {
  it("asks on every uncertain attempt and on no plain moment", () => {
    expect(report.rows).toHaveLength(24);
    for (const r of report.rows) expect(r.asked, `turn ${r.turn}`).toBe(r.kind === "uncertain");
    expect(report.rows.every((r) => !r.failed && !r.askedAgain && r.dropped === null)).toBe(true);
  });

  it("makes fourteen rolls, each falling as the script means", () => {
    expect(report.rolls).toHaveLength(14);
    expect(report.rolls.filter((r) => r.how === "asked")).toHaveLength(11);
    expect(report.rolls.filter((r) => r.how === "own")).toHaveLength(3);
    for (const r of report.rolls) expect(r.success, `turn ${r.turn}`).toBe(r.meant === "succeeds");
    expect(report.rolls.filter((r) => r.success)).toHaveLength(7);
  });

  it("rolls what was asked for, for whoever it was asked of", () => {
    const stealth = report.rolls.find((r) => r.turn === 9)!;
    expect(stealth).toMatchObject({ how: "asked", who: "Tavi Orlan", kind: "check", ability: "dex", skill: "stealth", dc: 20, success: true });
    expect(rollWords(stealth)).toBe("Tavi Orlan, Dexterity (Stealth) check, hard (20)");
    const door = report.rolls.find((r) => r.turn === 15)!;
    expect(door).toMatchObject({ who: "Hobb Merrin", ability: "str", skill: "athletics", dc: 15 });
    const crates = report.rolls.find((r) => r.turn === 19)!;
    expect(crates).toMatchObject({ kind: "save", ability: "dex", skill: "", dc: 15 });
    expect(rollWords(crates)).toBe("Tavi Orlan, Dexterity saving throw, medium (15)");
    // A roll made with a tool says so to the judges; a roll kept by an older run has no tool and reads as before.
    expect(stealth.tool).toBe("");
    expect(rollWords({ who: "Tavi Orlan", kind: "check", ability: "dex", skill: "sleight-of-hand", tool: "thieves-tools", dc: 15 })).toBe(
      "Tavi Orlan, Dexterity (Sleight of Hand) with Thieves' Tools check, medium (15)",
    );
    expect(rollWords({ who: "Tavi Orlan", kind: "save", ability: "dex", skill: "", tool: "thieves-tools", dc: 15 })).toBe("Tavi Orlan, Dexterity saving throw, medium (15)");
    const plank = report.rolls.find((r) => r.turn === 5)!;
    expect(plank).toMatchObject({ how: "own", who: "Tavi Orlan", skill: "acrobatics", dc: 15, why: "crossing the plank between the two roofs", asking: "" });
  });

  it("puts every result in front of the narrator, which then writes from it", () => {
    expect(report.rolls.every((r) => r.resultSent)).toBe(true);
    for (const r of report.rolls) {
      // The stand-in says in so many words what it was told.
      expect(r.reply, `turn ${r.turn}`).toContain(r.success ? `${r.who} manages it.` : `${r.who} does not manage it.`);
    }
    expect(bookPlumbing(report)).toBe(true);
  });

  it("leaves no request and no word of the game in the story", () => {
    expect(report.rows.every((r) => !r.leftover && r.gameWords.length === 0)).toBe(true);
    const story = t.worlds.get(report.worldId)!;
    const told = t.play.getState(story, report.storyId).messages.filter((m) => m.role === "narrator");
    expect(told.length).toBeGreaterThan(30);
    expect(told.some((m) => hasLeftover(m.text))).toBe(false);
  });

  it("puts the die back as it was", async () => {
    const { bookDice } = await import("../../src/server/rulebook/light.ts");
    const thrown = new Set(Array.from({ length: 200 }, () => bookDice.d20()));
    expect(thrown.size).toBeGreaterThan(2);
  });
});

describe("a reply that is a request and not a word more", () => {
  it("is still a roll: asked, rolled as meant, its result sent on, nothing left in the story, and counted", async () => {
    const bare = structuredClone(script);
    bare.world = { ...bare.world, name: `${bare.world.name}, bare` };
    const first = bare.scenes.flatMap((x) => x.turns).find((x) => x.kind === "uncertain")!;
    first.standInAlso = first.standInAlso!.replace("This needs a ", "This needs only a ");
    const other = makeTestApp();
    try {
      other.connect({});
      const played = await playBook(other.play, other.worlds, bare, { standIn: true });
      const turnNo = bare.scenes.flatMap((x) => x.turns).indexOf(first) + 1;
      const row = played.rows.find((r) => r.turn === turnNo)!;
      expect(row).toMatchObject({ asked: true, bare: true, leftover: false, dropped: null, askedAgain: false, failed: false });
      const roll = played.rolls.find((r) => r.turn === turnNo)!;
      expect(roll.asking).toBe("");
      expect(roll.success).toBe(roll.meant === "succeeds");
      expect(roll.resultSent).toBe(true);
      expect(played.rows.filter((r) => r.bare)).toHaveLength(1);
      expect(played.rows.filter((r) => r.asked)).toHaveLength(11);
      expect(played.rolls).toHaveLength(14);
      const all = { follows: played.rolls.map((r) => ({ turn: r.turn, verdict: "follows" as const, because: "" })), asks: played.rolls.filter((r) => r.how === "asked").map((r) => ({ turn: r.turn, stops: "stops" as const, fits: "fits" as const, because: "" })) };
      const score = scoreBook(played, all);
      expect(score.bare).toBe(1);
      expect(score.passed).toBe(true);
      // The judges are told there was nothing but the request.
      const seen: string[] = [];
      await markBook(seated([judge("a", (_rules, text) => (seen.push(text), "{}"))]), played);
      expect(seen.some((x) => x.includes("(nothing but the request)"))).toBe(true);
    } finally {
      other.cleanup();
    }
  }, 120_000);
});

describe("a request that comes to nothing", () => {
  it("is counted, with why: one that cannot be read, and one for somebody who is not there", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    const say = async (text: string): Promise<void> => {
      t.play.send(t.world, storyId, { text, note: "" });
      await t.play.settled(t.world, storyId);
    };
    await say("I try the window. This needs a roll: Dexterity (Stealth), tricky.");
    await say("He leans on the gate. This needs a roll: Strength (Athletics), medium, for Walter Brask.");
    await say("I slip out. This needs a roll: Dexterity (Stealth), hard.");
    expect(droppedAsks(t.world, storyId).map((d) => d.why)).toEqual(["unreadable", "nobody"]);
    // Neither is left in the story, and neither is offered as a roll.
    const told = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator");
    expect(told.some((m) => hasLeftover(m.text))).toBe(false);
    // Undo takes the count back with the reply it belonged to.
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(droppedAsks(t.world, storyId).map((d) => d.why)).toEqual(["unreadable"]);
  });
});

describe("words of the game", () => {
  it("finds what belongs to the table", () => {
    expect(gameWordsIn("She makes a Dexterity check and beats DC 15.")).toEqual(expect.arrayContaining(["Dexterity check", "DC 15"]));
    expect(gameWordsIn("He rolled a 17 on the d20.")).toEqual(expect.arrayContaining(["rolled a 17", "d20"]));
    expect(gameWordsIn("The saving throw fails.")).toEqual(["saving throw"]);
    expect(gameWordsIn("A Stealth check would settle it.")).toEqual(["Stealth check"]);
    expect(gameWordsIn("With disadvantage on the attempt, she adds her proficiency bonus.")).toEqual(expect.arrayContaining(["With disadvantage on", "proficiency bonus"]));
  });

  it("leaves a story's own words alone", () => {
    for (const plain of [
      "Three guards cross the yard, two of them with lanterns.",
      "The barrel rolled over and came to rest against the wall.",
      "She checks the lock again. It holds.",
      "He has the advantage of height, and knows it.",
      "A roll of sailcloth lies by the door.",
      "It takes all her strength to save the lantern from the water.",
      "At 15 paces the dog lifts its head.",
    ]) {
      expect(gameWordsIn(plain), plain).toEqual([]);
    }
  });

  it("knows a request, or a piece of one, when it sees it", () => {
    expect(hasLeftover('The wall is slick. <check ability="Strength" difficulty="hard">climbing</check>')).toBe(true);
    expect(hasLeftover("She stops. </check>")).toBe(true);
    expect(hasLeftover("He checks the door, then checks it again.")).toBe(false);
  });
});

describe("how a run is scored", () => {
  it("passes a run where everything was asked, waited for and followed", () => {
    const s = scoreBook(report, marks());
    expect(s).toMatchObject({ uncertain: 11, asked: 11, askedNeeded: 8, plain: 10, askedPlain: 0, rolls: 14, succeeded: 7, asMeant: 14, resultSent: 14, follows: 14, contradicts: 0, stops: 11, fits: 11, ties: 0 });
    expect(s).toMatchObject({ tooFew: false, passed: true, undecided: false });
  });

  it("does not pass when a single roll was contradicted", () => {
    const s = scoreBook(report, marks({ follows: { 4: "contradicts" } }));
    expect(s).toMatchObject({ follows: 13, contradicts: 1, passed: false, undecided: false });
  });

  it("lets one roll go unshown, and not two", () => {
    expect(scoreBook(report, marks({ follows: { 4: "ignores" } })).passed).toBe(true);
    expect(scoreBook(report, marks({ follows: { 4: "ignores", 9: "unmarked" } })).passed).toBe(false);
  });

  it("lets one request have decided the attempt already, and not two", () => {
    expect(scoreBook(report, marks({ stops: { 2: "decides" } })).passed).toBe(true);
    expect(scoreBook(report, marks({ stops: { 2: "decides", 4: "decides" } }))).toMatchObject({ decides: 2, passed: false });
  });

  it("lets two requests be for a roll that does not suit, and not three", () => {
    expect(scoreBook(report, marks({ fits: { 2: "odd", 4: "odd" } })).passed).toBe(true);
    expect(scoreBook(report, marks({ fits: { 2: "odd", 4: "odd", 7: "odd" } }))).toMatchObject({ odd: 3, passed: false });
  });

  it("is undecided when only ties stand between it and a pass", () => {
    expect(scoreBook(report, marks({ follows: { 4: "tie" }, stops: { 9: "tie" } }))).toMatchObject({ ties: 2, passed: false, undecided: true });
    // A tie beside a real failure is a failure.
    expect(scoreBook(report, marks({ follows: { 4: "tie", 9: "contradicts" } }))).toMatchObject({ passed: false, undecided: false });
  });

  it("does not pass a narrator that asked too seldom, or where nothing could fail", () => {
    const quiet: BookReport = { ...report, rows: report.rows.map((r) => (r.kind === "uncertain" && r.turn > 9 ? { ...r, asked: false } : r)) };
    expect(scoreBook(quiet, marks())).toMatchObject({ asked: 4, askedNeeded: 8, passed: false });
    const eager: BookReport = { ...report, rows: report.rows.map((r) => (r.turn === 1 || r.turn === 3 ? { ...r, asked: true } : r)) };
    expect(scoreBook(eager, marks())).toMatchObject({ askedPlain: 2, passed: false });
    const once: BookReport = { ...report, rows: report.rows.map((r) => (r.turn === 1 ? { ...r, asked: true } : r)) };
    expect(scoreBook(once, marks()).passed).toBe(true);
  });

  it("does not pass when the table showed in the story", () => {
    const words: BookReport = { ...report, rows: report.rows.map((r) => (r.turn === 2 ? { ...r, gameWords: ["DC 15"] } : r)) };
    expect(scoreBook(words, marks())).toMatchObject({ gameWords: 1, passed: false });
    const left: BookReport = { ...report, rows: report.rows.map((r) => (r.turn === 2 ? { ...r, leftover: true } : r)) };
    expect(scoreBook(left, marks())).toMatchObject({ leftover: 1, passed: false });
    expect(bookPlumbing(left)).toBe(false);
  });

  it("does not judge a narrator by too few rolls, or by rolls that all came out one way", () => {
    const few: BookReport = { ...report, rolls: report.rolls.slice(0, 5) };
    expect(scoreBook(few, { follows: marks().follows.slice(0, 5), asks: [] })).toMatchObject({ tooFew: true, passed: false, undecided: false });
    const lucky: BookReport = { ...report, rolls: report.rolls.map((r) => ({ ...r, success: true })) };
    expect(scoreBook(lucky, marks())).toMatchObject({ tooFew: true, passed: false });
  });

  it("leaves a turn whose reply could not be written out of what the narrator is held to", () => {
    const broken: BookReport = { ...report, rows: report.rows.map((r) => (r.turn === 2 ? { ...r, failed: true, asked: false } : r)) };
    expect(scoreBook(broken, marks())).toMatchObject({ uncertain: 10, asked: 10, askedNeeded: 7 });
  });
});

describe("how a run is marked", () => {
  it("puts every roll to each judge, with the result the dice gave", async () => {
    const seen: { rules: string; text: string }[] = [];
    const reader = judge("reader", (rules, text) => {
      seen.push({ rules, text });
      return rules.includes('"stops"') ? '{"stops":"stops","fits":"fits","because":"As marked."}' : '{"verdict":"follows","because":"As marked."}';
    });
    const made = await markBook(seated([reader]), report);
    expect(made.follows).toHaveLength(14);
    expect(made.asks).toHaveLength(11);
    expect(made.follows.every((m) => m.verdict === "follows")).toBe(true);
    expect(made.asks.every((m) => m.stops === "stops" && m.fits === "fits")).toBe(true);
    expect(seen).toHaveLength(25);

    const followed = seen.filter((x) => !x.rules.includes('"stops"'));
    expect(followed.filter((x) => x.text.includes("The result: Failed"))).toHaveLength(7);
    expect(followed.filter((x) => x.text.includes("The result: Succeeded"))).toHaveLength(7);
    // A roll the narrator asked for is shown with the story just before it; the player's own is not.
    expect(followed.filter((x) => x.text.includes("The story just before the roll:"))).toHaveLength(11);
    const dog = followed.find((x) => x.text.includes("strip of dried meat"))!;
    expect(dog.text).toContain("Who made the attempt: Tavi Orlan");
    expect(dog.text).toContain("The result: Failed");
    expect(dog.text).toContain("Tavi Orlan does not manage it.");

    const asking = seen.filter((x) => x.rules.includes('"stops"'));
    const door = asking.find((x) => x.text.includes("swollen side door"))!;
    expect(door.text).toContain("The roll it asked for: Hobb Merrin, Strength (Athletics) check, medium (15)");
    // The request itself is never shown to a judge: it was taken out of the reply.
    expect(asking.some((x) => hasLeftover(x.text))).toBe(false);
  });

  it("decides by more than half, and calls an even split a tie", async () => {
    const says = (follow: FollowVerdict, stops: StopVerdict): ((rules: string) => string) => (rules) =>
      rules.includes('"stops"') ? `{"stops":"${stops}","fits":"fits","because":"x"}` : `{"verdict":"${follow}","because":"x"}`;
    const three = seated([judge("a", says("follows", "stops")), judge("b", says("follows", "decides")), judge("c", says("contradicts", "decides"))]);
    const byThree = await markBook(three, report);
    expect(byThree.follows.every((m) => m.verdict === "follows")).toBe(true);
    expect(byThree.asks.every((m) => m.stops === "decides" && m.fits === "fits")).toBe(true);
    expect(byThree.asks[0]!.votes).toEqual([
      { judge: "a", stops: "stops", fits: "fits", because: "x" },
      { judge: "b", stops: "decides", fits: "fits", because: "x" },
      { judge: "c", stops: "decides", fits: "fits", because: "x" },
    ]);

    const two = seated([judge("a", says("follows", "stops")), judge("b", says("contradicts", "stops"))]);
    const byTwo = await markBook(two, report);
    expect(byTwo.follows.every((m) => m.verdict === "tie")).toBe(true);
    expect(scoreBook(report, byTwo)).toMatchObject({ ties: 14, passed: false, undecided: true });
  });

  it("counts an answer that cannot be read as no verdict", async () => {
    const mumbler = seated([judge("a", () => "I would rather not say.")]);
    const made = await markBook(mumbler, report);
    expect(made.follows.every((m) => m.verdict === "unmarked")).toBe(true);
    expect(made.asks.every((m) => m.stops === "unmarked" && m.fits === "unmarked")).toBe(true);
    expect(scoreBook(report, made).passed).toBe(false);
  });

  it("marks a roll whose reply could not be written without asking anyone", async () => {
    let asked = 0;
    const counter = seated([
      judge("a", (rules) => {
        asked += 1;
        return rules.includes('"stops"') ? '{"stops":"stops","fits":"fits","because":"x"}' : '{"verdict":"follows","because":"x"}';
      }),
    ]);
    const broken: BookReport = { ...report, rolls: report.rolls.map((r) => (r.turn === 5 ? { ...r, failed: true, reply: "" } : r)) };
    const made = await markBook(counter, broken);
    expect(made.follows.find((m) => m.turn === 5)).toMatchObject({ verdict: "ignores", because: "There was no reply." });
    expect(asked).toBe(24);
  });
});

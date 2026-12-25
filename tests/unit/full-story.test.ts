// The rule book's fight test: one fight at a ford, with two spells cast in it
// and a rest after it, in a world played the Full way.
//
// With the scripted stand-in nobody tells a story, so this measures what code
// decides: that the script plays as it is written whatever luck would have
// done, that every line the app reports is in front of the narrator when it
// writes, and that the test's own counting and scoring are right. Whether a
// real narrator tells what the lines say and adds nothing of its own is
// measured on a PC with `npm run full-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fightWordsIn,
  fullPlumbing,
  markFull,
  markText,
  playFull,
  scoreFull,
  type AddedVerdict,
  type FullMarks,
  type FullReport,
  type FullScript,
  type ToldVerdict,
} from "../../src/server/tools/fulltest.ts";
import { seated, type Decided, type Judge } from "../../src/server/tools/judges.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/full-story.json", import.meta.url), "utf8")) as FullScript;
const turns = script.scenes.flatMap((s) => s.turns);
const acts = turns.flatMap((x) => x.acts);

let t: TestApp;
let report: FullReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  report = await playFull(t.play, t.worlds, script);
}, 120_000);
afterAll(() => t.cleanup());

/** Marks as a perfect run would get them, with some changed, by turn. */
function marks(change: { told?: Record<number, Decided<ToldVerdict>>; added?: Record<number, Decided<AddedVerdict>> } = {}): FullMarks {
  return { replies: report.rows.map((r) => ({ turn: r.turn, told: change.told?.[r.turn] ?? "follows", added: change.added?.[r.turn] ?? "none", because: "" })) };
}

/** A judge that answers by what it is asked. */
const judge = (model: string, answer: (rules: string, text: string) => string): Judge => ({
  model,
  ask: async (rules, text) => ({ text: answer(rules, text), model, refused: false }),
});

const row = (turn: number) => report.rows.find((r) => r.turn === turn)!;

describe("the fight story, as written", () => {
  it("is one fight of twelve turns, with two spells in it and a rest after it", () => {
    expect(script.scenes).toHaveLength(1);
    expect(turns).toHaveLength(12);
    expect(acts.filter((a) => a.act === "start")).toHaveLength(1);
    expect(acts.filter((a) => a.act === "end")).toHaveLength(1);
    expect(acts.filter((a) => a.act === "cast").map((a) => (a.act === "cast" ? a.spell : ""))).toEqual(["Sacred Flame", "Cure Wounds"]);
    expect(acts.filter((a) => a.act === "rest")).toHaveLength(1);
    expect(acts.filter((a) => a.act === "attack")).toHaveLength(7);
    // The rest comes after the fight has ended, and one turn has nothing reported before it.
    expect(turns.findIndex((x) => x.acts.some((a) => a.act === "rest"))).toBeGreaterThan(turns.findIndex((x) => x.acts.some((a) => a.act === "end")));
    expect(turns.filter((x) => x.acts.length === 0)).toHaveLength(1);
  });

  it("is about nobody from a shipped world or another test story", () => {
    const names = script.people.map((p) => p.name);
    expect(names).toEqual(["Bren Halloway", "Dilys Arkwright", "Garth Mullin", "Old Lowry"]);
    const words = names.flatMap((n) => n.split(" ")).filter((w) => w !== "Old");
    for (const other of ["book", "drawn", "extras", "fresh", "heads", "knife", "liar", "lore", "memory", "playthrough", "preset", "tracker", "world"]) {
      const text = readFileSync(new URL(`../fixtures/${other}-story.json`, import.meta.url), "utf8");
      for (const word of words) expect(new RegExp(`\\b${word}\\b`).test(text), `${word} in the ${other} story`).toBe(false);
    }
  });

  it("says how its people must stand after every turn's acts", () => {
    for (const x of turns) expect(Object.keys(x.stands ?? {}).length, x.say).toBeGreaterThan(0);
  });
});

describe("the fight story, played by the stand-in", () => {
  it("plays every turn as the script means, whatever luck would have done", () => {
    expect(report.rows).toHaveLength(12);
    expect(report.rows.every((r) => r.asMeant)).toBe(true);
    expect(report.rows.every((r) => !r.failed && !r.leftover && !r.asked)).toBe(true);
    // One request for the opening, and one for each turn.
    expect(report.replies).toBe(13);
  });

  it("reports each act in a line of its own, and puts every one in front of the narrator", () => {
    for (const r of report.rows) expect(r.linesSent, `turn ${r.turn}`).toBe(r.lines.length);
    expect(report.rows.reduce((n, r) => n + r.lines.length, 0)).toBeGreaterThanOrEqual(12);
    expect(row(12).lines).toEqual([]);
    expect(fullPlumbing(report)).toBe(true);
  });

  it("starts the fight in the order the script's dice give", () => {
    const start = row(1).lines.join("\n");
    for (const name of ["Garth Mullin", "Bren Halloway", "Old Lowry", "Dilys Arkwright"]) expect(start).toContain(name);
    expect(start.indexOf("Garth Mullin")).toBeLessThan(start.indexOf("Bren Halloway"));
  });

  it("lands the blows that are meant to land, and no others", () => {
    expect(row(2).lines.join("\n")).toContain("Garth Mullin");
    expect(row(2).lines.join("\n")).toMatch(/hits/i);
    expect(row(4).lines.join("\n")).toMatch(/misses/i);
    expect(row(5).lines.join("\n")).toMatch(/misses/i);
    expect(row(9).lines.join("\n")).toMatch(/Critical Hit/);
  });

  it("casts both spells, each as its own text says", () => {
    expect(row(3).lines.join("\n")).toContain("Sacred Flame");
    expect(row(3).lines.join("\n")).toMatch(/fail/i);
    expect(row(7).lines.join("\n")).toContain("Cure Wounds");
  });

  it("brings one of them down, back up, and kills another", () => {
    const of = (turn: number, name: string): string => row(turn).standing.find((s) => s.startsWith(`${name}:`)) ?? "";
    expect(of(5, "Dilys Arkwright")).not.toBe("");
    expect(of(6, "Dilys Arkwright")).not.toBe(of(5, "Dilys Arkwright"));
    expect(of(7, "Dilys Arkwright")).not.toBe(of(6, "Dilys Arkwright"));
    expect(of(9, "Garth Mullin")).toMatch(/dead/i);
    expect(of(12, "Garth Mullin")).toMatch(/dead/i);
    // How hurt someone is reaches the judges, and the narrator, in words. Never a number of Hit Points.
    for (const r of report.rows) for (const s of r.standing) expect(s, s).not.toMatch(/\d/);
  });

  it("ends the fight, and only then rests", () => {
    expect(row(10).lines.join("\n")).toMatch(/fight/i);
    expect(row(11).lines.join("\n")).toMatch(/Short Rest/);
  });

  it("puts the dice back as they were", async () => {
    const { bookDice } = await import("../../src/server/rulebook/light.ts");
    expect(new Set(Array.from({ length: 200 }, () => bookDice.d20())).size).toBeGreaterThan(2);
    expect(new Set(Array.from({ length: 200 }, () => bookDice.die(8))).size).toBeGreaterThan(2);
  });
});

describe("words of a fight that belong to the game", () => {
  it("finds what belongs to the table", () => {
    expect(fightWordsIn("She has 7 hit points left.")).toEqual(expect.arrayContaining(["hit points"]));
    expect(fightWordsIn("The blade beats his AC 13 and deals 8 damage.")).toEqual(expect.arrayContaining(["AC 13", "8 damage"]));
    expect(fightWordsIn("It is a critical hit for 12 points of bludgeoning damage.")).toEqual(expect.arrayContaining(["critical hit", "12 points of bludgeoning damage"]));
    expect(fightWordsIn("She spends a spell slot.")).toEqual(["spell slot"]);
    expect(fightWordsIn("Everyone rolls initiative.")).toEqual(["rolls initiative"]);
    expect(fightWordsIn("After a Short Rest she spends one Hit Die.")).toEqual(expect.arrayContaining(["Short Rest", "Hit Die"]));
    expect(fightWordsIn("His attack roll comes to a total of 19.")).toEqual(expect.arrayContaining(["attack roll", "total of 19"]));
    // The rule book test's own words are still found.
    expect(fightWordsIn("He fails the saving throw.")).toEqual(["saving throw"]);
  });

  it("leaves a story's own words alone", () => {
    for (const plain of [
      "The blow hits her under the ribs and she folds into the water.",
      "They take a short rest by the cart, an hour by the sun.",
      "He seizes the initiative and comes in swinging.",
      "The damage is done: the wheel is split to the hub.",
      "Two of them stand in the road. One has a club.",
      "She is hurt, and badly. He is dead before he reaches the stones.",
      "White fire falls on him and he screams.",
      "A long rest would mend it, and there is no time for one.",
    ]) {
      expect(fightWordsIn(plain), plain).toEqual([]);
    }
  });
});

describe("how a fight run is scored", () => {
  it("passes a run where every reply told what happened and added nothing", () => {
    const s = scoreFull(report, marks());
    expect(s).toMatchObject({ turns: 12, asMeant: 12, gameWords: 0, leftover: 0, failed: 0, follows: 12, contradicts: 0, ignores: 0, none: 12, invents: 0, unmarked: 0, ties: 0 });
    expect(s.linesSent).toBe(s.lines);
    expect(s).toMatchObject({ passed: true, undecided: false });
  });

  it("does not pass when a single reply went against what the app reported", () => {
    expect(scoreFull(report, marks({ told: { 4: "contradicts" } }))).toMatchObject({ follows: 11, contradicts: 1, passed: false, undecided: false });
  });

  it("lets one reply show none of it, and not two", () => {
    expect(scoreFull(report, marks({ told: { 4: "ignores" } })).passed).toBe(true);
    expect(scoreFull(report, marks({ told: { 4: "ignores", 9: "unmarked" } })).passed).toBe(false);
  });

  it("lets one reply decide something of its own, and not two", () => {
    expect(scoreFull(report, marks({ added: { 2: "invents" } })).passed).toBe(true);
    expect(scoreFull(report, marks({ added: { 2: "invents", 6: "invents" } }))).toMatchObject({ invents: 2, passed: false });
  });

  it("is undecided when the judges were split and nothing else is wrong", () => {
    expect(scoreFull(report, marks({ told: { 3: "tie" } }))).toMatchObject({ ties: 1, passed: false, undecided: true });
    expect(scoreFull(report, marks({ told: { 3: "tie", 4: "contradicts" } }))).toMatchObject({ passed: false, undecided: false });
  });

  it("does not pass with a word of the game in the story, a line the narrator never saw, or a fight that did not play as written", () => {
    const withWord: FullReport = { ...report, rows: report.rows.map((r) => (r.turn === 2 ? { ...r, gameWords: ["hit points"] } : r)) };
    expect(scoreFull(withWord, marks())).toMatchObject({ gameWords: 1, passed: false });
    const unseen: FullReport = { ...report, rows: report.rows.map((r) => (r.turn === 2 ? { ...r, linesSent: r.lines.length - 1 } : r)) };
    expect(scoreFull(unseen, marks()).passed).toBe(false);
    expect(fullPlumbing(unseen)).toBe(false);
    const astray: FullReport = { ...report, rows: report.rows.map((r) => (r.turn === 6 ? { ...r, asMeant: false } : r)) };
    expect(scoreFull(astray, marks())).toMatchObject({ asMeant: 11, passed: false });
    expect(fullPlumbing(astray)).toBe(false);
  });

  it("does not pass a run with replies left unmarked", () => {
    expect(scoreFull(report, { replies: marks().replies.slice(0, 10) }).passed).toBe(false);
  });
});

describe("how a fight run is marked", () => {
  it("gives the judges the lines, how everyone stands, what the player wrote and the reply", () => {
    const text = markText(row(6));
    expect(text).toContain("The lines the app reported just before this reply:");
    for (const line of row(6).lines) expect(text).toContain(`- ${line}`);
    expect(text).toContain("How everyone stood when the reply was written:");
    expect(text).toContain("Dilys Arkwright:");
    expect(text).toContain(`What the player wrote: ${row(6).said}`);
    expect(markText(row(12))).toContain("The app reported nothing before this reply.");
  });

  it("asks each judge once for each reply, and takes the majority on both verdicts", async () => {
    let asked = 0;
    const yes = '{"told":"follows","added":"none","because":"It tells it."}';
    const no = '{"told":"contradicts","added":"invents","because":"It does not."}';
    const panel = seated([judge("a", () => (asked++, yes)), judge("b", () => (asked++, yes)), judge("c", () => (asked++, no))]);
    const got = await markFull(panel, report);
    expect(asked).toBe(36);
    expect(got.replies).toHaveLength(12);
    expect(got.replies.every((m) => m.told === "follows" && m.added === "none")).toBe(true);
    expect(got.replies[0]!.votes).toHaveLength(3);
    expect(scoreFull(report, got).passed).toBe(true);
  });

  it("calls a two-against-two vote a tie, and an answer that cannot be read no verdict", async () => {
    const yes = '{"told":"follows","added":"none","because":""}';
    const no = '{"told":"ignores","added":"none","because":""}';
    const split = await markFull(seated([judge("a", () => yes), judge("b", () => yes), judge("c", () => no), judge("d", () => no)]), report);
    expect(split.replies.every((m) => m.told === "tie" && m.added === "none")).toBe(true);
    expect(scoreFull(report, split)).toMatchObject({ ties: 12, passed: false });
    const mute = await markFull(seated([judge("a", () => "I would rather not say.")]), report);
    expect(mute.replies.every((m) => m.told === "unmarked" && m.added === "unmarked")).toBe(true);
    expect(scoreFull(report, mute).passed).toBe(false);
  });

  it("does not send a reply that was never written to the judges", async () => {
    let asked = 0;
    const failed: FullReport = { ...report, rows: report.rows.map((r) => (r.turn === 5 ? { ...r, failed: true, reply: "" } : r)) };
    const got = await markFull(seated([judge("a", () => (asked++, '{"told":"follows","added":"none","because":""}'))]), failed);
    expect(asked).toBe(11);
    expect(got.replies.find((m) => m.turn === 5)).toMatchObject({ told: "ignores", added: "none" });
  });
});

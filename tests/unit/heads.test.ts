// The two heads: Evil and Chaos.
//
// When one may act, the app hands it things that are already true, the head says how each could come into the story now,
// code throws out what does not hold, dice pick, and the narrator is told one
// thing with the next reply.
//
// The stand-in note-taker scores every reply 2, and 5 for how well things go,
// unless the player's message says "The tension is 7." or "The going is 9.", and calls the beat "quiet" unless it says "The
// beat is threat." The stand-in head says each piece it was handed "comes to
// a head now". The stand-in narrator brings in what it is told word for word,
// unless the player's message says "Nothing may happen now."

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseBlocks } from "../../src/shared/blocks.ts";
import { cutBlock, markBlocks } from "../../src/shared/marks.ts";
import { flatten } from "../../src/shared/quote.ts";
import type { HeadIdea, HeadPiece, HeadsNow, HeadsTuning } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { NOTE_RULES, checkBrought, checkGoing, checkTension, type PassagePiece, type RawNotes } from "../../src/server/memory/notetaker.ts";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import {
  BLANK_RULES,
  CHAOS_RULES,
  CHAOS_RULES_LABEL,
  EVIL_RULES,
  EVIL_RULES_LABEL,
  buildHeadPrompt,
  drawIdea,
  readIdeas,
  restsOn,
  shownIn,
  steers,
  takeDone,
  WOUND_UP,
  type HeadAsk,
} from "../../src/server/rules/heads.ts";
import { coverOut, listCovers } from "../../src/server/rules/covers.ts";
import { buildStillPrompt, cameOut, firstStill } from "../../src/server/rules/exposed.ts";
import { windup } from "../../src/server/rules/windup.ts";
import { nameWords } from "../../src/server/rules/quests.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

// ---- what code decides, with no story at all ---------------------------------------

const passage: PassagePiece[] = [
  { kind: "player", messageId: 1, text: "I put the kettle on and ask Piet about the boat." },
  { kind: "narrator", messageId: 2, text: "Piet shrugs. The harbour master's boy is coming down the jetty with a length of chain." },
];

function raw(parts: Partial<RawNotes>): RawNotes {
  return { notes: [], ended: [], learned: [], over: [], body: [], moved: [], settled: [], said: [], found: [], doubt: [], heard: [], ...parts };
}

describe("how tense a reply was", () => {
  it("comes with how well things go, which is a whole number from 1 to 10 and nothing else", () => {
    expect([1, 10, "7", 0, 11, 4.5, "", "well", null, undefined, { score: 3 }].map((going) => checkGoing(raw({ going })))).toEqual([1, 10, 7, null, null, null, null, null, null, null, null]);
  });

  it("is asked for without a word about the heads or what the scores are for", () => {
    expect(NOTE_RULES).toContain("How things are going for the player's character");
    expect(NOTE_RULES).not.toMatch(/\bevil\b|\bchaos\b|\bhead(?:s)? (?:act|decide)|trigger/i);
  });

  it("is kept only as a whole number from 1 to 10 with words that are in the passage", () => {
    expect(checkTension(raw({ tension: { score: 3, beat: "arrival", quote: "coming down the jetty with a length of chain" } }), { passage })).toEqual({
      score: 3,
      beat: "arrival",
      quote: "coming down the jetty with a length of chain",
    });
    expect(checkTension(raw({ tension: { score: "4", beat: "quiet", quote: "Piet shrugs." } }), { passage })?.score).toBe(4);
    for (const score of [0, 11, 3.5, "high", null]) {
      expect(checkTension(raw({ tension: { score, beat: "quiet", quote: "Piet shrugs." } }), { passage })).toBeNull();
    }
    expect(checkTension(raw({ tension: { score: 3, beat: "quiet", quote: "Piet draws a knife." } }), { passage })).toBeNull();
    expect(checkTension(raw({ tension: { score: 3, beat: "quiet", quote: "" } }), { passage })).toBeNull();
    expect(checkTension(raw({}), { passage })).toBeNull();
  });

  it("files a kind of beat it does not know under something else", () => {
    expect(checkTension(raw({ tension: { score: 3, beat: "kerfuffle", quote: "Piet shrugs." } }), { passage })?.beat).toBe("other");
  });

  it("is asked of the note-taker with the list of beats written in", () => {
    expect(NOTE_RULES).toContain("quiet, arrival, departure, threat");
    expect(NOTE_RULES).not.toContain("__BEATS__");
  });
});

describe("whether a reply showed what the narrator was asked to bring in", () => {
  const asked = "The harbour master's boy chains the boat to the ring.";

  it("says nothing when nothing was asked, or the reader did not answer", () => {
    expect(checkBrought(raw({ brought: { shown: true, quote: "Piet shrugs." } }), { passage })).toBeNull();
    expect(checkBrought(raw({}), { passage, asked })).toBeNull();
  });

  it("takes a yes only with words from the narrator's own part", () => {
    expect(checkBrought(raw({ brought: { shown: true, quote: "coming down the jetty with a length of chain" } }), { passage, asked })).toEqual({
      shown: true,
      quote: "coming down the jetty with a length of chain",
    });
    expect(checkBrought(raw({ brought: { shown: true, quote: "ask Piet about the boat" } }), { passage, asked })).toEqual({ shown: false, quote: "" });
    expect(checkBrought(raw({ brought: { shown: true, quote: "" } }), { passage, asked })).toEqual({ shown: false, quote: "" });
    expect(checkBrought(raw({ brought: { shown: false, quote: "Piet shrugs." } }), { passage, asked })).toEqual({ shown: false, quote: "" });
  });
});

const KNIFE: HeadPiece = { key: "blade:1", what: "knife", text: "About Piet Oduya: he owes the harbour master for two seasons of mooring." };
const PAIR: HeadPiece = {
  key: "facts:3+4",
  what: "facts",
  text: 'Two things that are both true: "Hanne Lund\'s grey cat Pilot has not come home." and "The end lamp on the east jetty has been out for a week."',
  parts: ["Hanne Lund's grey cat Pilot has not come home.", "The end lamp on the east jetty has been out for a week."],
};
const names = nameWords([{ name: "Hanne Lund" }, { name: "Piet Oduya" }]);

function ask(over: Partial<HeadAsk> = {}): HeadAsk {
  return {
    head: "evil",
    luck: "",
    scene: { place: "The east jetty", storyTime: "2026-05-02T10:00" },
    present: ["Hanne Lund", "Piet Oduya"],
    playerName: "Hanne Lund",
    recent: [],
    pieces: [KNIFE, PAIR],
    passage: "<narrator>\nPiet mends a net.\n</narrator>",
    ...over,
  };
}

const answer = (ideas: unknown[]): string => `Here you go.\n${JSON.stringify({ ideas })}`;
const fates = (ideas: HeadIdea[]): string[] => ideas.map((i) => `${i.piece}:${i.fate}`);

describe("what code makes of a head's ideas", () => {
  const good = { piece: 1, idea: "The harbour master's boy chains Piet Oduya's boat to the ring.", kind: "demand", likely: 4 };

  it("keeps an idea that names a piece, rests on it and leaves the player's character alone", () => {
    expect(readIdeas(answer([good]), ask(), names)).toEqual([{ piece: 1, text: good.idea, beat: "demand", likely: 4, fate: "passed", why: "" }]);
  });

  it("throws out an idea that names no piece that was handed over", () => {
    const ideas = readIdeas(answer([{ ...good, piece: 7 }, { ...good, piece: "the debt" }]), ask(), names);
    expect(fates(ideas)).toEqual(["0:rejected", "0:rejected"]);
    expect(ideas[0]!.why).toContain("no piece");
  });

  it("throws out more of what the story has just had", () => {
    const ideas = readIdeas(answer([good]), ask({ recent: ["demand"] }), names);
    expect(fates(ideas)).toEqual(["1:rejected"]);
    expect(ideas[0]!.why).toContain("a debt or a favour is called in");
  });

  it("throws out an idea that writes for the player's character", () => {
    const ideas = readIdeas(answer([{ ...good, idea: "Hanne decides to pay the harbour master what Piet Oduya owes for the mooring." }]), ask(), names);
    expect(fates(ideas)).toEqual(["1:rejected"]);
    expect(ideas[0]!.why).toContain("your character");
    expect(steers("The boy hands Hanne Lund a bill.", "Hanne Lund")).toBe(false);
    expect(steers("Hanne Lund takes the bill.", "Hanne Lund")).toBe(true);
    expect(steers("Hanne then follows him.", "Hanne Lund")).toBe(true);
  });

  it("throws out an idea that does not rest on its piece", () => {
    const ideas = readIdeas(answer([{ ...good, idea: "A stranger in a red coat walks in and asks for the way to the mill." }]), ask(), names);
    expect(fates(ideas)).toEqual(["1:rejected"]);
    expect(ideas[0]!.why).toContain("does not rest");
  });

  it("throws out what only leads up to something, and takes it back once it is written as done", () => {
    for (const lead of ["starts to chain", "is about to chain", "tries to chain", "begins chaining", "is going to chain", "gets ready to chain"]) {
      const a = ask();
      const ideas = readIdeas(answer([{ ...good, idea: `The harbour master's boy ${lead} Piet Oduya's boat to the ring.` }]), a, names);
      expect(ideas[0], lead).toMatchObject({ fate: "rejected", why: WOUND_UP });
      takeDone(ideas[0]!, "The harbour master's boy is about to chain Piet Oduya's boat.", a, names);
      takeDone(ideas[0]!, "A stranger walks in and asks for the way.", a, names);
      takeDone(ideas[0]!, "", a, names);
      expect(ideas[0]!.fate).toBe("rejected");
      takeDone(ideas[0]!, good.idea, a, names);
      expect(ideas[0]).toMatchObject({ text: good.idea, fate: "passed", why: "" });
    }
  });

  it("does not take what somebody says they will do for a windup", () => {
    expect(windup('The boy chains the boat. "I am about to lose my place over this," he says.')).toBeNull();
    expect(windup("He beat the drum and began. The start of the race is called.")).toBeNull();
    expect(windup("He begins to run.")).toBe("begins to");
  });

  it("lets a head with an empty hand make something up, and holds that to every other rule", () => {
    const empty = ask({ pieces: [], recent: ["threat"] });
    const prompt = buildHeadPrompt(empty);
    expect(prompt.system[0]!.label).toBe("Evil, with nothing to work from");
    expect(prompt.messages[0]!.parts[0]!.text).not.toContain("# The pieces");
    const ideas = readIdeas(
      answer([
        { idea: "The ferryman cuts the boat loose and it is gone over the weir.", kind: "loss", likely: 3 },
        { idea: "A man spits at Piet's feet.", kind: "threat", likely: 4 },
        { idea: "Hanne decides to leave.", kind: "departure", likely: 4 },
        { idea: "The ferryman is about to cut the boat loose.", kind: "loss", likely: 4 },
      ]),
      empty,
      names,
    );
    expect(fates(ideas)).toEqual(["0:passed", "0:rejected", "0:rejected", "0:rejected"]);
  });

  it("wants both halves of a pair in the idea", () => {
    expect(restsOn("A lamplighter finds a grey cat asleep in the lamp housing on the east jetty.", PAIR, names)).toBe(true);
    expect(restsOn("The lamp on the east jetty flickers back on.", PAIR, names)).toBe(false);
    expect(restsOn("Pilot the cat walks in.", PAIR, names)).toBe(false);
  });

  it("lists a piece the head found no place for, and takes one idea for a piece", () => {
    const ideas = readIdeas(answer([good, { piece: 2, idea: "", kind: "other", likely: 0 }, { ...good, likely: 5 }]), ask(), names);
    expect(fates(ideas)).toEqual(["1:passed", "2:unfit"]);
  });

  it("makes nothing of an answer it cannot read", () => {
    expect(readIdeas("I would rather not.", ask(), names)).toEqual([]);
    expect(readIdeas('{"ideas": "none"}', ask(), names)).toEqual([]);
  });
});

describe("the draw between the ideas that are left", () => {
  const idea = (piece: number, likely: number, fate: HeadIdea["fate"] = "passed"): HeadIdea => ({ piece, text: "x", beat: "other", likely, fate, why: "" });

  it("gives each idea as many lots as it was thought likely, and always picks one", () => {
    const pick = (roll: number): number | null => drawIdea([idea(1, 3), idea(2, 1, "rejected"), idea(3, 2)], () => roll).chosen;
    expect([0, 1, 2].map(pick)).toEqual([0, 0, 0]);
    expect([3, 4].map(pick)).toEqual([2, 2]);
    const asked: number[] = [];
    const ideas = [idea(1, 3), idea(3, 2)];
    const drawn = drawIdea(ideas, (n) => (asked.push(n), 4));
    expect(asked).toEqual([3 + 2]);
    expect(drawn).toEqual({ chosen: 1, draw: { lots: 5, blank: 0, rolled: 5 } });
    expect(ideas.map((i) => i.fate)).toEqual(["passed", "chosen"]);
  });

  it("is not held when nothing is left", () => {
    let thrown = 0;
    expect(drawIdea([idea(1, 3, "rejected"), idea(2, 0, "unfit")], () => (thrown++, 0))).toEqual({ chosen: null, draw: null });
    expect(thrown).toBe(0);
  });
});

describe("what a head is told", () => {
  it("is the moment, what the story has had lately, and its pieces by number", () => {
    const prompt = buildHeadPrompt(ask({ recent: ["threat"] }));
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(prompt.system[0]!.label).toBe(EVIL_RULES_LABEL);
    expect(text).toContain("Place: The east jetty.");
    expect(text).toContain("Present: Hanne Lund (the player's character), Piet Oduya.");
    expect(text).toContain("# What the story has had lately\na threat");
    expect(text).toContain("[1] About Piet Oduya: he owes the harbour master");
    expect(text).toContain("[2] Two things that are both true:");
    expect(text).not.toContain("# This time");
  });

  it("tells Chaos which way the luck falls", () => {
    const prompt = buildHeadPrompt(ask({ head: "chaos", luck: "bad" }));
    expect(prompt.system[0]!.label).toBe(CHAOS_RULES_LABEL);
    expect(prompt.messages[0]!.parts[0]!.text).toContain("# This time\nBad luck.");
  });

  it("hands over no pieces when the test asks for a blank page", () => {
    const text = buildHeadPrompt(ask(), { blank: true }).messages[0]!.parts[0]!.text;
    expect(text).not.toContain("# The pieces");
    expect(text).toContain("trouble that someone means");
  });

  it("uses nobody from a world that ships, or from a test story, as an example", () => {
    const taken = ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes", "Dawn Reyes", "Tallow Row", "Mara", "Biscuit", "Ines Varga", "Rhys Pell", "Tom Arden", "Kasper", "Odette Crane", "Leo Hart", "Dinah Voss", "Abel Finch", "Samir Okoro"];
    for (const rules of [EVIL_RULES, CHAOS_RULES, BLANK_RULES, NARRATOR_RULES]) {
      for (const name of taken) expect(rules).not.toContain(name);
    }
  });
});

// ---- in a story ------------------------------------------------------------------

describe("the heads, in a story", () => {
  let t: TestApp;
  /** Every throw the heads ask for comes up as the next of these, then 0. */
  let throws: number[];
  let asked: number[];
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    throws = [];
    asked = [];
    t.play.notes.headDice = (n) => {
      asked.push(n);
      return Math.min(n - 1, throws.shift() ?? 0);
    };
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  /** Evil acts after the second reply, whatever its score, and Chaos never. */
  const wake = (tuning: Partial<HeadsTuning> = {}): void => {
    t.app.setTuning({ on: true, evilFrom: 1, evilWait: 1, evilRest: 2, evilDice: 0, chaosFrom: 1, chaosWait: 20, chaosRest: 2, ...tuning });
  };
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const nextScene = async (storyId: number, place: string, cast: string[] = ["Walter Brask"]): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime: "2026-03-04T08:00", weather: "" }, castIds: cast.map(id) });
    await t.play.settled(t.world, storyId);
  };
  const heads = (storyId: number): HeadsNow => t.play.getState(t.world, storyId).heads;
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;
  const headAsks = () => standinHeard.filter((h) => h.job === EVIL_RULES_LABEL || h.job === CHAOS_RULES_LABEL);
  const lastReply = (storyId: number): string => t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!.text;
  const DEBT = "Walter owes the Ferrymen forty crowns and the note falls due this week.";
  const IDEA = `(Stand-in head) About Walter Brask: ${DEBT.slice(0, -1)}. It comes to a head now.`;

  it("scores every reply, and lets you set a score yourself", async () => {
    wake();
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down. The tension is 6.");
    const marks = heads(storyId).tension;
    expect(marks.map((m) => m.score)).toEqual([2, 6]);
    expect(marks[1]).toMatchObject({ replyNo: 2, byHand: false, read: 6, beat: "quiet" });
    expect(lastReply(storyId)).toContain(marks[1]!.quote);
    expect(heads(storyId).chaos.score).toBe(6);
    expect(heads(storyId).going.map((m) => m.score)).toEqual([5, 5]);

    t.play.fixScore(t.world, storyId, marks[1]!.turnId, "tension", 2);
    expect(heads(storyId).tension[1]).toMatchObject({ score: 2, byHand: true, read: 6 });
    expect(heads(storyId).chaos.score).toBe(2);
    t.play.fixScore(t.world, storyId, marks[1]!.turnId, "going", 9);
    expect(heads(storyId).going[1]).toMatchObject({ score: 9, byHand: true, read: 5 });
    expect(heads(storyId).evil.score).toBe(9);
    // Taking the notes again does not undo what you set by hand.
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(heads(storyId).tension[1]).toMatchObject({ score: 2, byHand: true });
    t.play.fixScore(t.world, storyId, marks[1]!.turnId, "tension", null);
    expect(heads(storyId).tension[1]).toMatchObject({ score: 6, byHand: false });
    expect(() => t.play.fixScore(t.world, storyId, marks[1]!.turnId, "tension", 11)).toThrow("1 to 10");
  });

  it("counts for Evil while things go well, starts over when they stop, and acts once they have for long enough", async () => {
    wake({ evilFrom: 8, evilWait: 2, evilRest: 3 });
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    expect(heads(storyId).evil).toMatchObject({ score: 5, held: 0, state: "watching" });
    await say(storyId, "I win. The going is 8.");
    expect(heads(storyId).evil).toMatchObject({ held: 0, state: "counting" });
    await say(storyId, "I win again. The going is 9.");
    expect(heads(storyId).evil).toMatchObject({ held: 1, state: "counting" });
    await say(storyId, "I lose one. The going is 7.");
    expect(heads(storyId).evil).toMatchObject({ held: 0, state: "watching" });
    for (const n of [1, 2]) await say(storyId, `Win ${n}. The going is 8.`);
    expect(headAsks()).toHaveLength(0);
    // Undo takes a reply out of the count.
    t.play.undo(t.world, storyId);
    expect(heads(storyId).evil.held).toBe(0);
    for (const n of [2, 3]) await say(storyId, `Win ${n}. The going is 8.`);
    expect(headAsks()).toHaveLength(1);
    await say(storyId, "And on. The going is 9.");
    expect(heads(storyId).events[0]!.state).toBe("shown");
    // It rests for three replies after the one it acted on, however well things go, and then counts from nothing.
    expect(heads(storyId).evil).toMatchObject({ resting: 2, state: "resting" });
    for (const n of [1, 2]) await say(storyId, `Still ${n}. The going is 9.`);
    expect(heads(storyId).evil).toMatchObject({ resting: 0, held: 0, state: "watching" });
    await say(storyId, "More. The going is 9.");
    expect(heads(storyId).evil).toMatchObject({ held: 0, state: "counting" });
    expect(headAsks()).toHaveLength(1);
  });

  it("lets Evil's dice make it act at any time, once for a turn, and never while it rests", async () => {
    wake({ evilFrom: 10, evilDice: 2, evilRest: 2 });
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    throws = [50];
    const storyId = await startStory(t, ["Walter Brask"]);
    expect(heads(storyId).evil.lastRoll).toEqual({ rolled: 51, needed: 2, hit: false });
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(asked).toEqual([100]);
    throws = [1];
    await say(storyId, "I sit down.");
    expect(heads(storyId).evil.lastRoll).toEqual({ rolled: 2, needed: 2, hit: true });
    expect(heads(storyId).events[0]).toMatchObject({ head: "evil", state: "waiting" });
    const before = asked.length;
    await say(storyId, "I wait.");
    await say(storyId, "And wait.");
    expect(asked).toHaveLength(before);
    throws = [60];
    await say(storyId, "And wait.");
    expect(asked).toHaveLength(before + 1);
  });

  it("hands Evil a Knife when its count is up, and tells the narrator one thing with the next reply", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    expect(heads(storyId).evil).toMatchObject({ held: 0, state: "counting" });
    await say(storyId, "I sit down.");

    // That was one more reply than the count began with, so it looked.
    expect(headAsks()).toHaveLength(1);
    expect(headAsks()[0]!.all).toContain(`[1] About Walter Brask: ${DEBT}`);
    expect(headAsks()[0]!.all).toContain("I sit down.");
    const now = heads(storyId);
    expect(now.evil).toMatchObject({ held: 0, state: "waiting" });
    expect(now.events).toHaveLength(1);
    expect(now.events[0]).toMatchObject({
      head: "evil",
      replyNo: 2,
      state: "waiting",
      pieces: [{ key: expect.stringMatching(/^blade:\d+$/), what: "knife" }],
      ideas: [{ piece: 1, text: IDEA, beat: "demand", likely: 3, fate: "chosen" }],
      draw: { lots: 3, blank: 0, rolled: 1 },
    });
    expect(now.events[0]!.note).toBe(`This happens in this reply: ${IDEA}\nIt rests on this, which is true: About Walter Brask: ${DEBT}`);
    expect(now.material.evil).toEqual({ fresh: 0, used: 1, away: 0 });

    // The narrator has not been told yet. It is told with the next reply, and only then.
    expect(narrator().last).not.toContain("<happens>");
    await say(storyId, "I wait.");
    expect(narrator().last).toContain(`<happens>\nThis happens in this reply: ${IDEA}\nIt rests on this, which is true: About Walter Brask: ${DEBT}\n</happens>`);
    expect(lastReply(storyId)).toContain(IDEA);
    // The reader of that reply was asked whether it was shown, and said yes with the words.
    expect(standinHeard.filter((h) => h.job === "The note-taker's rules").at(-1)!.all).toContain(`# What the storyteller was asked to bring in\n${IDEA}`);
    expect(heads(storyId).events[0]).toMatchObject({ state: "shown", quote: IDEA.split(/\s+/).slice(0, 12).join(" ") });

    // It is said once. Evil then leaves the story alone for a while.
    await say(storyId, "I wait some more.");
    expect(narrator().last).not.toContain("<happens>");
    expect(heads(storyId)).toMatchObject({ evil: { resting: 0, held: 0, state: "watching" } });
    await say(storyId, "And more.");
    expect(heads(storyId).evil).toMatchObject({ held: 0, state: "counting" });
    expect(headAsks()).toHaveLength(1);
  });

  it("shows you what the narrator was told, with the rest of what was sent", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    await say(storyId, "I wait.");
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    expect(view.messages.flatMap((m) => m.parts).find((p) => p.label === "What happens")?.text).toContain(IDEA);
  });

  it("tells the screen which reply showed it and with which words, and nothing about a reply that no longer holds them", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    const state = () => t.play.getState(t.world, storyId);
    const lastNarrator = () => state().messages.filter((m) => m.role === "narrator").at(-1)!;
    await say(storyId, "I sit down.");
    // Thought up, and not yet in any reply.
    expect(state().marks).toEqual([]);
    await say(storyId, "I wait.");
    const reply = lastNarrator();
    const quote = IDEA.split(/\s+/).slice(0, 12).join(" ");
    const mark = { messageId: reply.id, eventId: state().heads.events[0]!.id, head: "evil", quote };
    expect(state().marks).toEqual([mark]);

    // A screen finds those words in the reply as it draws it, as whole sentences, and nowhere else.
    const blocks = parseBlocks(reply.text, { knownNames: state().people.map((p) => p.name) });
    const marked = markBlocks(blocks, state().marks);
    expect(marked.lost).toBe(0);
    const pieces = blocks.flatMap((b, i) => cutBlock(b.text, marked.spans[i]!));
    const caused = pieces.filter((p) => p.head === "evil").map((p) => p.text);
    expect(caused).toHaveLength(1);
    expect(flatten(caused[0]!)).toContain(flatten(quote));
    expect(pieces.some((p) => p.head === null && p.text.trim() !== "")).toBe(true);

    // The story goes on, and the mark stays with its reply.
    await say(storyId, "I wait some more.");
    expect(state().marks).toEqual([mark]);
    expect(lastNarrator().id).not.toBe(reply.id);

    // The reply is changed by hand and the words are gone: at once there is nothing to set apart.
    t.play.editMessage(t.world, storyId, reply.id, "Nothing stirs. The room is quiet.");
    expect(state().marks).toEqual([]);
    await t.play.settled(t.world, storyId);
    expect(state().marks).toEqual([]);
  });

  it("moves the mark to the version of a reply that is showing, and takes it back with Undo", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    const state = () => t.play.getState(t.world, storyId);
    await say(storyId, "I sit down.");
    await say(storyId, "I wait.");
    const first = state().marks;
    expect(first).toHaveLength(1);
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const again = state().marks;
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ messageId: first[0]!.messageId, eventId: first[0]!.eventId, head: "evil" });
    expect(state().messages.find((m) => m.id === again[0]!.messageId)!.variantIndex).toBe(1);
    t.play.undo(t.world, storyId);
    expect(state().marks).toEqual([]);
  });

  it("tells another version of the same reply the same thing, and takes it all back with Undo", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    await say(storyId, "I wait.");
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(narrator().last).toContain("<happens>");
    expect(heads(storyId).events).toHaveLength(1);
    expect(heads(storyId).events[0]!.state).toBe("shown");

    // Undo the reply it was told with: it waits again. Undo the reply it was thought up after: it never was.
    t.play.undo(t.world, storyId);
    expect(heads(storyId).events[0]!.state).toBe("waiting");
    t.play.undo(t.world, storyId);
    expect(heads(storyId).events).toEqual([]);
    expect(heads(storyId).evil).toMatchObject({ resting: 0, state: "counting" });
    expect(heads(storyId).material.evil).toEqual({ fresh: 1, used: 0, away: 0 });
  });

  it("looks afresh when the reply it thought about is written again", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    const first = heads(storyId).events[0]!.id;
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(heads(storyId).events).toHaveLength(1);
    expect(heads(storyId).events[0]!.id).not.toBe(first);
    expect(headAsks()).toHaveLength(2);
  });

  it("counts nothing as used when the narrator was told twice and never showed it", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    await say(storyId, "I wait. Nothing may happen now.");
    expect(narrator().last).toContain("<happens>");
    expect(lastReply(storyId)).not.toContain(IDEA);
    // Not shown, so it is said once more.
    expect(heads(storyId).events[0]!.state).toBe("waiting");
    await say(storyId, "I wait again. Nothing may happen now.");
    expect(narrator().last).toContain("<happens>");
    const now = heads(storyId);
    expect(now.events[0]!.state).toBe("missed");
    expect(now.material.evil).toEqual({ fresh: 1, used: 0, away: 0 });
    // It costs no rest, and it is not said a third time.
    expect(now.evil.resting).toBe(0);
    // Two replies were read for it and neither showed it, so no reply is marked.
    expect(shownIn(t.world, storyId)).toEqual([]);
    expect(t.play.getState(t.world, storyId).marks).toEqual([]);
  });

  it("marks no reply for words that reply does not hold, whatever is on record", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    const event = heads(storyId).events[0]!;
    // A record that says the reply showed it, with words that are in no reply.
    t.world.rules.open.add({ kind: "head_result", storyId, turnId: event.turnId, refId: event.id, body: { shown: true, quote: "the roof comes down on all of them" } });
    expect(shownIn(t.world, storyId)).toEqual([{ turnId: event.turnId, eventId: event.id, head: "evil", quote: "the roof comes down on all of them" }]);
    expect(t.play.getState(t.world, storyId).marks).toEqual([]);
    // A thing is shown once: a second record for the same thing adds nothing.
    t.world.rules.open.add({ kind: "head_result", storyId, turnId: event.turnId, refId: event.id, body: { shown: true, quote: "the roof comes down again" } });
    expect(shownIn(t.world, storyId)).toHaveLength(1);
  });

  it("lets a thing that was never told lapse when its scene ends", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    expect(heads(storyId).events[0]!.state).toBe("waiting");
    await nextScene(storyId, "The street");
    expect(heads(storyId).events[0]!.state).toBe("missed");
    await say(storyId, "I look around.");
    expect(narrator().last).not.toContain("<happens>");
  });

  it("has Evil make something up when there is nothing to hand it, and says so", async () => {
    wake();
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    const now = heads(storyId);
    expect(now.events[0]).toMatchObject({ head: "evil", state: "waiting", made: true, pieces: [] });
    expect(now.events[0]!.note).toBe("This happens in this reply: (Stand-in head, making it up) The lamp goes out and the cash box is gone when it is lit again.");
    expect(now.material.low).toBe(true);
    await say(storyId, "I wait.");
    expect(heads(storyId).events[0]).toMatchObject({ state: "shown" });
    expect(lastReply(storyId)).toContain("the cash box is gone");
  });

  it("sends back once what only leads up to something", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: "Walter tries to burn his own yard." });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    expect(heads(storyId).events[0]!.ideas[0]).toMatchObject({ fate: "chosen", text: expect.stringContaining("Walter does burn his own yard") });
    expect(standinHeard.filter((h) => h.job === "Writing it as done")).toHaveLength(1);

    const other = await startStory(t, ["Walter Brask"]);
    t.play.changeBlade(t.world, t.play.material(t.world).knives[0]!.id, { text: "Walter tries to burn his own yard (never done)." });
    await say(other, "I sit down.");
    expect(heads(other).events[0]).toMatchObject({ state: "nothing", note: "" });
    expect(heads(other).events[0]!.ideas[0]).toMatchObject({ fate: "rejected", why: WOUND_UP });
  });

  it("throws out an idea that is more of what the story has just had", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: "Walter has an old enemy on the Row who swore to ruin him." });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "A man at the door shakes his fist. The beat is threat.");
    const event = heads(storyId).events[0]!;
    expect(event.state).toBe("nothing");
    expect(event.ideas[0]).toMatchObject({ beat: "threat", fate: "rejected" });
    expect(event.ideas[0]!.why).toContain("a threat");
    await say(storyId, "I wait.");
    expect(narrator().last).not.toContain("<happens>");
    expect(heads(storyId).evil.resting).toBe(0);
  });

  it("draws someone in the room before someone who is not, and never more than five", async () => {
    wake();
    for (let i = 0; i < 4; i++) t.play.addBlade(t.world, { personId: id("Dawn Reyes"), text: `Dawn has trouble number ${i + 1} waiting at the shop.` });
    for (let i = 0; i < 3; i++) t.play.addBlade(t.world, { personId: id("Walter Brask"), text: `Walter has trouble number ${i + 1} waiting at the yard.` });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    const event = heads(storyId).events[0]!;
    expect(event.pieces).toHaveLength(5);
    // Four Knives on someone elsewhere count one lot each, three on someone present three each.
    expect(asked[0]).toBe(4 * 1 + 3 * 3);
    expect(new Set(event.pieces.map((p) => p.key)).size).toBe(5);
  });

  it("puts a piece away for the whole world on Stale, and brings it back when you take that back", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    await say(storyId, "I wait.");
    const eventId = heads(storyId).events[0]!.id;
    t.play.judgeHead(t.world, storyId, eventId, "stale");
    expect(heads(storyId).events[0]!.verdict).toBe("stale");
    expect(heads(storyId).material.evil).toEqual({ fresh: 0, used: 0, away: 1 });
    // Another story in the same world does not get it either.
    const other = await startStory(t, ["Walter Brask"]);
    await say(other, "I sit down.");
    expect(heads(other).events[0]).toMatchObject({ made: true, pieces: [] });
    expect(heads(other).material.evil).toEqual({ fresh: 0, used: 0, away: 1 });

    t.play.judgeHead(t.world, storyId, eventId, null);
    expect(heads(other).material.evil).toEqual({ fresh: 1, used: 0, away: 0 });
    expect(() => t.play.judgeHead(t.world, storyId, eventId, "meh")).toThrow("Good, Stale or Too much");
  });

  it("keeps a head quiet twice as long after something that was Too much", async () => {
    wake();
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    expect(heads(storyId).evil.resting).toBe(2);
    t.play.judgeHead(t.world, storyId, heads(storyId).events[0]!.id, "too_much");
    expect(heads(storyId).evil.resting).toBe(4);
    t.play.judgeHead(t.world, storyId, heads(storyId).events[0]!.id, "good");
    expect(heads(storyId).evil.resting).toBe(2);
  });

  it("has Chaos act once the story has been calm for long enough, by the numbers of the notes' own example", async () => {
    wake({ evilFrom: 10, chaosFrom: 3, chaosWait: 3, chaosRest: 2 });
    t.play.addCard(t.world, { luck: "good", text: "A travelling fair sets up on the common." });
    t.play.addCard(t.world, { luck: "bad", text: "The river comes over the lower road." });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "A row. The tension is 6.");
    expect(heads(storyId).chaos).toMatchObject({ score: 6, held: 0, state: "watching" });
    // The tension comes down to 3, which begins the count, and then stays there for three more.
    for (const n of [0, 1, 2]) {
      await say(storyId, `Calm ${n}. The tension is 3.`);
      expect(heads(storyId).chaos).toMatchObject({ held: n, state: "counting" });
    }
    expect(headAsks()).toHaveLength(0);
    // The luck (bad), the card, and the draw.
    throws = [1, 0, 0];
    await say(storyId, "Calm 3. The tension is 3.");
    const now = heads(storyId);
    expect(now.events[0]).toMatchObject({ head: "chaos", luck: "bad", state: "waiting" });
    expect(now.events[0]!.pieces[0]).toMatchObject({ what: "card", text: "Chance card: The river comes over the lower road." });
    expect(headAsks().at(-1)!.job).toBe(CHAOS_RULES_LABEL);
    expect(headAsks().at(-1)!.all).toContain("# This time\nBad luck.");
    expect(headAsks().at(-1)!.all).not.toContain("travelling fair");
    await say(storyId, "I wait.");
    expect(heads(storyId).events[0]!.state).toBe("shown");
    expect(heads(storyId).chaos).toMatchObject({ resting: 1, state: "resting" });
  });

  it("lets Evil go when both are due, and starts both counts over", async () => {
    wake({ evilFrom: 1, evilWait: 1, chaosFrom: 10, chaosWait: 1 });
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    t.play.addCard(t.world, { luck: "good", text: "A travelling fair sets up on the common." });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    expect(heads(storyId).events.map((e) => e.head)).toEqual(["evil"]);
    await say(storyId, "I wait.");
    await say(storyId, "I wait.");
    expect(heads(storyId).events).toHaveLength(1);
    await say(storyId, "I wait.");
    expect(heads(storyId).events.map((e) => e.head)).toEqual(["chaos", "evil"]);
  });

  // ---- what somebody does when what they hide comes out ----------------------------

  const SECRET = { matter: "the fire at the mill", truth: "Walter set the mill alight for the insurance.", because: "", story: "A lamp was knocked over.", admits: "" };
  const DOES = "He burns the ferry house down with the ledgers in it.";
  const ELSE = "He cuts the ferry rope and is gone across the river.";
  const hide = (more: object): number => {
    t.play.setCovers(t.world, id("Walter Brask"), [{ ...SECRET, ...more }], "ordinary");
    return listCovers(t.world.rules.open, { includeOut: true }).find((c) => c.matter === SECRET.matter)!.id;
  };
  const calm = { evilFrom: 10, evilWait: 20 };
  const replyCount = (): number => standinHeard.filter((h) => h.job === "The narrator's rules").length;

  it("wants what they do written as done", () => {
    expect(() => hide({ does: "He tries to burn the ferry house down." })).toThrow(/tries to.*Write it as done/);
    expect(() => hide({ orElse: ELSE })).toThrow("no first one");
    const coverId = hide({ does: DOES, orElse: ELSE });
    expect(listCovers(t.world.rules.open).find((c) => c.id === coverId)).toMatchObject({ does: DOES, orElse: ELSE });
  });

  it("never tells the narrator what they would do before the truth is out", async () => {
    wake(calm);
    hide({ does: DOES, orElse: ELSE });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I ask about the fire at the mill.");
    expect(narrator().all).not.toContain("ferry house");
  });

  it("has the next reply show it done once the truth is out, ahead of anything else, and once", async () => {
    wake(calm);
    const coverId = hide({ does: DOES, orElse: ELSE });
    const storyId = await startStory(t, ["Walter Brask"]);
    t.play.truthOut(t.world, storyId, coverId, "");
    await t.play.settled(t.world, storyId);
    expect(heads(storyId).events[0]).toMatchObject({ head: "evil", state: "waiting", pieces: [{ what: "exposed" }], ideas: [{ fate: "chosen" }, { fate: "passed" }] });
    // It waits for no scene.
    await nextScene(storyId, "The street");
    expect(heads(storyId).events[0]!.state).toBe("waiting");
    await say(storyId, "I run after him.");
    expect(narrator().last).toContain(`Walter Brask does this in this reply, and nobody is in time to stop it: ${DOES}\nIt rests on this, which is true: What Walter Brask hid is out: ${SECRET.truth}`);
    expect(lastReply(storyId)).toContain(DOES);
    expect(heads(storyId).events[0]).toMatchObject({ state: "shown", redone: false });
    // Taking the mark back and setting it again does not make it happen twice.
    t.play.truthBackIn(t.world, coverId);
    t.play.truthOut(t.world, storyId, coverId, "");
    await t.play.settled(t.world, storyId);
    expect(heads(storyId).events).toHaveLength(1);
  });

  it("goes by what the story showed as well, and is taken back with the reply that showed it", async () => {
    wake(calm);
    const coverId = hide({ does: DOES });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    const run = t.world.memory.runsOfTurn(heads(storyId).tension.at(-1)!.turnId).at(-1)!;
    expect(cameOut(t.world, run)).toEqual([]);
    coverOut(t.world.rules.open, coverId, { quote: "I lit it.", reason: "", at: "", origin: "notes", runId: run });
    expect(cameOut(t.world, run)).toMatchObject([{ coverId, name: "Walter Brask", lines: [DOES] }]);
    t.play.undo(t.world, storyId);
    expect(cameOut(t.world, run)).toEqual([]);
  });

  it("does the second when the story has made the first impossible, and nothing when it has made both", async () => {
    wake(calm);
    const coverId = hide({ does: DOES, orElse: ELSE });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "The ferry house is long gone. Number 1 can't happen now.");
    t.play.truthOut(t.world, storyId, coverId, "");
    await t.play.settled(t.world, storyId);
    expect(heads(storyId).events[0]).toMatchObject({ state: "waiting", ideas: [{ fate: "unfit" }, { fate: "chosen" }] });
    expect(heads(storyId).events[0]!.note).toContain(ELSE);
    expect(firstStill('{"1":"no","2":"no"}', 2)).toBeNull();
    expect(firstStill('{"1":"no","2":"yes"}', 2)).toBe(1);
    expect(firstStill("I can't say.", 2)).toBe(0);
    const still = buildStillPrompt({ coverId: 1, personId: 1, name: "W", matter: "m", truth: "t", lines: ["a"] }, { facts: [], place: "", passage: "" });
    expect(still.system[0]!.text).not.toMatch(/evil|villain|narrator/i);
  });

  it("has a reply that left it out written again once, and then only told again", async () => {
    wake(calm);
    const coverId = hide({ does: DOES });
    const storyId = await startStory(t, ["Walter Brask"]);
    t.play.truthOut(t.world, storyId, coverId, "");
    await t.play.settled(t.world, storyId);
    const before = replyCount();
    await say(storyId, "Nothing may happen now.");
    await t.play.settled(t.world, storyId);
    expect(replyCount()).toBe(before + 2);
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    expect(reply.variantIndex).toBe(1);
    expect(heads(storyId).events[0]).toMatchObject({ state: "waiting", redone: true });
    await say(storyId, "I wait.");
    expect(replyCount()).toBe(before + 3);
    expect(heads(storyId).events[0]!.state).toBe("shown");
  });

  it("leaves it to the secret alone while the heads are asleep", async () => {
    wake({ ...calm, on: false });
    const coverId = hide({ does: DOES });
    const storyId = await startStory(t, ["Walter Brask"]);
    t.play.truthOut(t.world, storyId, coverId, "");
    await t.play.settled(t.world, storyId);
    expect(heads(storyId).events).toEqual([]);
  });

  it("hands Chaos two things that are both true and have nothing to do with each other", async () => {
    wake({ evilFrom: 10, chaosFrom: 10, chaosWait: 2 });
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    await say(storyId, "Walter Brask keeps a grey van behind the yard. Dawn Reyes has lost the key to the shop.");
    // Now it acts: the luck (good), then two notes by the dice, then the draw.
    throws = [0, 0, 0, 0];
    await say(storyId, "I sit down.");
    const event = heads(storyId).events[0]!;
    expect(event).toMatchObject({ head: "chaos", luck: "good" });
    const pair = event.pieces.find((p) => p.what === "facts")!;
    expect(pair.parts).toHaveLength(2);
    expect(pair.key).toMatch(/^facts:\d+\+\d+$/);
    expect(pair.text).toContain("Two things that are both true:");
    // A note is in one pair of a hand at most.
    const ids = event.pieces.filter((p) => p.what === "facts").flatMap((p) => p.key.slice(6).split("+"));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("offers Evil what the story itself left broken, and uses it only after a yes", async () => {
    wake({ evilFrom: 10 });
    const storyId = await startStory(t, ["Walter Brask"]);
    const PROMISE = "Sam Calloway promised Walter Brask to mend the yard gate by Friday.";
    await say(storyId, PROMISE);
    expect(heads(storyId).earned).toEqual([]);
    await say(storyId, `It has fallen through: ${PROMISE}`);
    const offer = t.play.getState(t.world, storyId).quests.asking[0]!.offer;
    t.play.answerQuest(t.world, storyId, offer.id, true);
    await say(storyId, "I look at the gate.");
    const earned = heads(storyId).earned;
    expect(earned).toHaveLength(1);
    expect(earned[0]).toMatchObject({ why: "broken", answer: "" });
    expect(earned[0]!.text).toContain("mend the yard gate by Friday. It fell through");
    expect(heads(storyId).material.evil.fresh).toBe(0);

    t.play.answerEarned(t.world, storyId, earned[0]!.id, true);
    expect(heads(storyId).earned[0]!.answer).toBe("yes");
    expect(heads(storyId).material.evil.fresh).toBe(1);
    // Now Evil may be handed it.
    t.app.setTuning({ evilFrom: 1 });
    await say(storyId, "I sit down.");
    const event = heads(storyId).events.find((e) => e.pieces.length > 0)!;
    expect(event.pieces[0]).toMatchObject({ what: "earned", key: `earned:${earned[0]!.id}` });
    expect(event.pieces[0]!.text).toContain("Earned in the story: Sam Calloway promised Walter Brask");

    // Open the promise again and it is nobody's Knife any more.
    const quest = t.play.quests(t.world, storyId)[0]!;
    t.play.reopenQuest(t.world, storyId, quest.id);
    expect(heads(storyId).earned).toEqual([]);
  });

  it("offers a debt that nobody has done anything about for three scenes", async () => {
    wake({ evilFrom: 10 });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "Sam Calloway owes Walter Brask forty crowns for the fence.");
    await nextScene(storyId, "The street");
    await nextScene(storyId, "The shop");
    await say(storyId, "I look around.");
    expect(heads(storyId).earned).toEqual([]);
    await nextScene(storyId, "The yard");
    await say(storyId, "I look around.");
    expect(heads(storyId).earned).toMatchObject([{ why: "overdue", answer: "" }]);
    expect(heads(storyId).earned[0]!.text).toContain("Nothing has been done about it for 3 scenes.");
    t.play.answerEarned(t.world, storyId, heads(storyId).earned[0]!.id, false);
    expect(heads(storyId).earned[0]!.answer).toBe("no");
    expect(heads(storyId).material.evil.fresh).toBe(0);
  });

  it("does nothing at all while the heads are switched off, or the one head is", async () => {
    t.app.setTuning({ on: false, evilFrom: 1, evilWait: 0 });
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    await say(storyId, "I wait.");
    expect(heads(storyId).events).toEqual([]);
    expect(heads(storyId).evil.state).toBe("off");
    expect(headAsks()).toHaveLength(0);
    // Replies are still scored, so the heads know where they stand when they wake.
    expect(heads(storyId).tension.map((m) => m.score)).toEqual([2, 2, 2]);

    t.app.setTuning({ on: true, chaosWait: 20 });
    t.app.setHead("evil", { ...t.app.getHead("evil"), enabled: false });
    await say(storyId, "I wait.");
    expect(heads(storyId).events).toEqual([]);
    expect(heads(storyId).evil.state).toBe("off");
  });

  it("keeps a Knife's words inside limits and on someone who exists", () => {
    expect(() => t.play.addBlade(t.world, { personId: 999, text: DEBT })).toThrow("who this Knife is on");
    expect(() => t.play.addBlade(t.world, { personId: id("Walter Brask"), text: "  " })).toThrow("one sentence");
    expect(() => t.play.addBlade(t.world, { personId: id("Walter Brask"), text: "x".repeat(301) })).toThrow("under 300");
    expect(() => t.play.addCard(t.world, { luck: "odd", text: "A fair." })).toThrow("good luck or bad luck");
    t.play.addBlade(t.world, { personId: id("Walter Brask"), text: DEBT });
    t.play.addCard(t.world, { luck: "good", text: "A travelling fair sets up on the common." });
    const m = t.play.material(t.world);
    expect(m.knives).toMatchObject([{ personId: id("Walter Brask"), text: DEBT }]);
    t.play.changeBlade(t.world, m.knives[0]!.id, { text: "Walter owes nobody." });
    t.play.changeCard(t.world, m.cards[0]!.id, { luck: "bad", text: "The fair leaves in the night." });
    expect(t.play.material(t.world)).toMatchObject({ knives: [{ text: "Walter owes nobody." }], cards: [{ luck: "bad", text: "The fair leaves in the night." }] });
    t.play.removeBlade(t.world, m.knives[0]!.id);
    t.play.removeCard(t.world, m.cards[0]!.id);
    expect(t.play.material(t.world)).toEqual({ knives: [], cards: [] });
    expect(() => t.play.removeBlade(t.world, m.knives[0]!.id)).toThrow("isn't on record");
  });
});

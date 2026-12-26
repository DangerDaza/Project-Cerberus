// Quests: what is owed, promised and aimed for.
//
// A quest is a note in memory that is marked as a debt, a promise or a goal.
// The story never closes one: when a reply shows it finished, the app keeps
// that as a question with the line that shows it, and waits for a yes. Every
// other note a reply makes untrue is ended at once, as before.
//
// The stand-in note-taker turns each sentence the player writes into a note.
// "It is no longer true that X." ends the line that says X, "It is done: X."
// reports the open quest that says X as finished, and "It has fallen through:
// X." as over without that.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Fact, Quest } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { unwrapBackup } from "../../src/server/db/backupfile.ts";
import { WORLD_MIGRATIONS } from "../../src/server/db/worlddb.ts";
import { NOTE_RULES, NOTE_RULES_LABEL, buildNotesPrompt, checkNotes, type NotesInput, type RawNotes } from "../../src/server/memory/notetaker.ts";
import { nameWords, questKindFromWords, sameMatter, type OpenQuest } from "../../src/server/rules/quests.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { asWrittenBy } from "../helpers/older.ts";

// ---- what the reader of a reply may and may not decide ---------------------------

const HANNE = 1;
const PIET = 2;

function onRecord(id: number, text: string, quest: Fact["quest"] = "", questOf: number | null = null): Fact {
  return {
    id,
    text,
    about: [],
    foundBy: [],
    aboutIds: [],
    knowerIds: [HANNE, PIET],
    saidById: null,
    quest,
    questOf,
    since: "",
    ended: null,
    pinned: false,
    origin: "notes",
    edited: false,
    removed: false,
    live: true,
    source: { storyId: 1, storyTitle: "Test", sceneSeq: 1, messageId: 900 + id, turnId: 800 + id, quote: text },
    createdAt: "2026-12-24T00:00:00Z",
  };
}

const NETS: OpenQuest = { id: 5, kind: "debt", text: "Piet Oduya owes Hanne Lund thirty crowns for the nets.", also: [], memberIds: [5], waiting: false, turnedDown: [] };
const SAIL: OpenQuest = { id: 6, kind: "promise", text: "Hanne Lund promised to mend Piet Oduya's sail before the regatta.", also: [], memberIds: [6], waiting: false, turnedDown: [] };

function input(passage: string, quests: OpenQuest[] = [NETS, SAIL], more: Fact[] = []): NotesInput {
  return {
    people: [
      { id: HANNE, name: "Hanne Lund" },
      { id: PIET, name: "Piet Oduya" },
    ],
    places: [],
    playerId: HANNE,
    presentIds: [HANNE, PIET],
    scene: { seq: 2, place: "The east jetty", storyTime: "2026-05-02T10:00" },
    onRecord: [onRecord(5, NETS.text, "debt"), onRecord(6, SAIL.text, "promise"), onRecord(7, "Piet Oduya's boat is tied up at the east jetty."), ...more],
    passage: [{ kind: "narrator", messageId: 77, text: passage }],
    quests,
  };
}

function raw(parts: Partial<RawNotes>): RawNotes {
  return { notes: [], ended: [], learned: [], over: [], body: [], moved: [], settled: [], said: [], found: [], doubt: [], heard: [], ...parts };
}

describe("telling a debt or a promise by its words", () => {
  it("knows a debt and a promise that say so plainly", () => {
    expect(questKindFromWords("Piet Oduya owes Hanne Lund thirty crowns for the nets.")).toBe("debt");
    expect(questKindFromWords("Piet Oduya has agreed to pay for the broken oar.")).toBe("debt");
    expect(questKindFromWords("Hanne Lund promised to mend the sail before the regatta.")).toBe("promise");
    expect(questKindFromWords("Jory gave his word that the nets would be back by dark.")).toBe("promise");
  });

  it("does not take one that is over, denied or only asked about for an open one", () => {
    expect(questKindFromWords("Piet Oduya no longer owes Hanne Lund anything.")).toBe("");
    expect(questKindFromWords("Piet Oduya has paid off everything he owed Hanne Lund.")).toBe("");
    expect(questKindFromWords("Hanne Lund never promised to mend the sail.")).toBe("");
    expect(questKindFromWords("Hanne Lund kept her promise about the sail.")).toBe("");
    expect(questKindFromWords("Hanne Lund asked Piet Oduya how much he still owes her.")).toBe("");
    expect(questKindFromWords("Does Piet owe Hanne for the nets?")).toBe("");
  });

  it("has no words for a goal: that is left to the reader of the reply", () => {
    expect(questKindFromWords("Piet Oduya means to win back his mooring at the east jetty.")).toBe("");
    expect(questKindFromWords("Piet Oduya's boat is tied up at the east jetty.")).toBe("");
  });

  it("takes a matter said again in other words for the same matter, and a different one for a different one", () => {
    const who = nameWords([{ name: "Hanne Lund" }, { name: "Piet Oduya" }, { name: "Jory" }]);
    const same = (a: string, b: string): boolean => sameMatter(a, b, who);
    const NETS_DEBT = "Piet Oduya owes Hanne Lund thirty crowns for the nets.";
    expect(same("Hanne Lund promised to mend Piet Oduya's sail before the regatta.", "Hanne Lund swore to mend Piet Oduya's sail before the regatta.")).toBe(true);
    expect(same(NETS_DEBT, "Piet Oduya owes Jory a day's work on the boat.")).toBe(false);
    expect(same(NETS_DEBT, "Hanne Lund promised to mend Piet Oduya's sail.")).toBe(false);
    // The same debt with a new sum, or with one of the two left unnamed, is still that debt.
    expect(same(NETS_DEBT, "Piet Oduya still owes Hanne Lund twenty crowns for the nets.")).toBe(true);
    expect(same(NETS_DEBT, "Piet Oduya owes thirty crowns for the nets.")).toBe(true);
    // A second debt between the same two people is a second debt.
    expect(same(NETS_DEBT, "Piet Oduya owes Hanne Lund ten crowns for the tar.")).toBe(false);
    // The same sum for the same thing, owed by someone else, is someone else's debt.
    expect(same(NETS_DEBT, "Jory owes Hanne Lund thirty crowns for the nets.")).toBe(false);
    // With nothing said about what is owed, there is nothing to tell it by.
    expect(same(NETS_DEBT, "Piet Oduya owes Hanne Lund.")).toBe(false);
  });
});

describe("checking what the reader of a reply says about debts, promises and goals", () => {
  it("keeps the kind the reader gives, and gives a debt or a promise its kind when the reader forgot", () => {
    const passage = "Piet means to win back his mooring. Jory owes Piet a day's work on the boat. Hanne's cat Pilot has not come home.";
    const out = checkNotes(
      raw({
        notes: [
          { text: "Piet Oduya means to win back his mooring at the east jetty.", open: "goal", quote: "Piet means to win back his mooring" },
          { text: "Jory owes Piet Oduya a day's work on the boat.", quote: "Jory owes Piet a day's work on the boat" },
          { text: "Hanne Lund's cat Pilot has not come home.", open: "", quote: "Hanne's cat Pilot has not come home" },
          { text: "Hanne Lund is worried about Pilot.", open: "nonsense", quote: "Hanne's cat Pilot has not come home." },
        ],
      }),
      input(passage),
    );
    expect(out.notes.map((n) => [n.quest, n.questOf])).toEqual([
      ["goal", null],
      ["debt", null],
      ["", null],
      ["", null],
    ]);
  });

  it("joins a changed state to the open quest the reader names", () => {
    const passage = "Piet counted out ten crowns into Hanne's hand. He still owes her twenty for the nets.";
    const out = checkNotes(
      raw({ notes: [{ text: "Piet Oduya has paid Hanne Lund ten crowns and still owes twenty for the nets.", open: "debt", carries: 5, quote: "He still owes her twenty for the nets" }] }),
      input(passage),
    );
    expect(out.notes).toMatchObject([{ quest: "debt", questOf: 5 }]);
    expect(out.settled).toEqual([]);
    expect(out.endings).toEqual([]);
  });

  it("gives a note that carries on a quest that quest's kind, and joins one said again in other words by itself", () => {
    const passage = "The new day for the sail is Thursday. Hanne swore to mend Piet's sail before the regatta.";
    const out = checkNotes(
      raw({
        notes: [
          { text: "Hanne Lund will now have the sail ready on Thursday.", carries: "6", quote: "The new day for the sail is Thursday" },
          { text: "Hanne Lund swore to mend Piet Oduya's sail before the regatta.", open: "promise", quote: "Hanne swore to mend Piet's sail before the regatta" },
        ],
      }),
      input(passage),
    );
    expect(out.notes.map((n) => [n.quest, n.questOf])).toEqual([
      ["promise", 6],
      ["promise", 6],
    ]);
  });

  it("ignores a number that is no open quest", () => {
    const out = checkNotes(raw({ notes: [{ text: "Jory owes Piet Oduya a day's work.", open: "debt", carries: 7, quote: "Jory owes Piet a day's work" }] }), input("Jory owes Piet a day's work."));
    expect(out.notes).toMatchObject([{ quest: "debt", questOf: null }]);
  });

  it("keeps a finished one as a question and ends nothing", () => {
    const passage = "Piet put the last of the thirty crowns on the table. Hanne told him she would not mend the sail after all.";
    const out = checkNotes(
      raw({
        settled: [
          { number: 5, quote: "Piet put the last of the thirty crowns on the table", how: "done", reason: "Paid in full." },
          { number: 6, quote: "she would not mend the sail after all", how: "failed", reason: "She took it back." },
        ],
      }),
      input(passage),
    );
    expect(out.settled).toEqual([
      { questId: 5, how: "done", quote: "Piet put the last of the thirty crowns on the table", reason: "Paid in full.", messageId: 77, saidBy: "" },
      { questId: 6, how: "failed", quote: "she would not mend the sail after all", reason: "She took it back.", messageId: 77, saidBy: "" },
    ]);
    expect(out.endings).toEqual([]);
  });

  it("turns an ending the reader wrote for a quest into a question too", () => {
    const passage = "Piet put the last of the thirty crowns on the table. The boat is on the slip now.";
    const out = checkNotes(
      raw({
        ended: [
          { number: 5, quote: "Piet put the last of the thirty crowns on the table", reason: "Paid." },
          { number: 7, quote: "The boat is on the slip now", reason: "It was moved." },
        ],
      }),
      input(passage),
    );
    // The debt asks. The boat does not: it is ended there and then.
    expect(out.settled).toMatchObject([{ questId: 5, how: "done" }]);
    expect(out.endings).toMatchObject([{ factId: 7 }]);
  });

  it("lets an old note of a quest end quietly when a newer one takes its place", () => {
    const passage = "Piet counted out ten crowns. He still owes her twenty for the nets.";
    const out = checkNotes(
      raw({
        notes: [{ text: "Piet Oduya still owes Hanne Lund twenty crowns for the nets.", open: "debt", carries: 5, quote: "He still owes her twenty for the nets" }],
        ended: [{ number: 5, quote: "Piet counted out ten crowns", reason: "Part paid." }],
      }),
      input(passage),
    );
    expect(out.settled).toEqual([]);
    expect(out.endings).toMatchObject([{ factId: 5 }]);
    expect(out.notes).toMatchObject([{ questOf: 5 }]);
  });

  it("keeps a second debt between the same two people apart from the first", () => {
    const passage = "Piet owes Hanne ten crowns for the tar as well.";
    const out = checkNotes(raw({ notes: [{ text: "Piet Oduya owes Hanne Lund ten crowns for the tar.", open: "debt", quote: "Piet owes Hanne ten crowns for the tar" }] }), input(passage));
    expect(out.notes).toMatchObject([{ quest: "debt", questOf: null }]);
  });

  it("keeps what is true after a finish as a plain note, even where the reader tied it to the quest", () => {
    const passage = "Piet put the last of the thirty crowns on the table. Hanne took the coins.";
    const paid = { text: "Piet Oduya has paid Hanne Lund in full for the nets.", open: "", carries: 5, quote: "Hanne took the coins" };
    // Reported as finished: the question is asked, and the note about the payment is no part of the debt.
    const told = checkNotes(raw({ notes: [paid], settled: [{ number: 5, quote: "Piet put the last of the thirty crowns on the table", how: "done" }] }), input(passage));
    expect(told.settled).toMatchObject([{ questId: 5, how: "done" }]);
    expect(told.notes).toMatchObject([{ text: paid.text, quest: "", questOf: null }]);
    // Written as an ordinary ending instead: the same, and nothing is ended.
    const ended = checkNotes(raw({ notes: [paid], ended: [{ number: 5, quote: "Piet put the last of the thirty crowns on the table", reason: "Paid." }] }), input(passage));
    expect(ended.settled).toMatchObject([{ questId: 5 }]);
    expect(ended.endings).toEqual([]);
    expect(ended.notes).toMatchObject([{ quest: "", questOf: null }]);
    // With no finish, a note the reader ties to the debt is part of the debt.
    const tied = checkNotes(raw({ notes: [{ ...paid, text: "Piet Oduya has paid Hanne Lund ten crowns toward the nets." }] }), input(passage));
    expect(tied.settled).toEqual([]);
    expect(tied.notes).toMatchObject([{ quest: "debt", questOf: 5 }]);
  });

  it("goes by what the reader reported when it also wrote an ending for the same quest", () => {
    const passage = "Hanne threw the sail back at him. She would not touch it again.";
    const out = checkNotes(
      raw({
        ended: [{ number: 6, quote: "Hanne threw the sail back at him", reason: "She refused." }],
        settled: [{ number: 6, quote: "She would not touch it again", how: "failed", reason: "She refused." }],
      }),
      input(passage),
    );
    expect(out.settled).toMatchObject([{ questId: 6, how: "failed", quote: "She would not touch it again" }]);
    expect(out.endings).toEqual([]);
  });

  it("throws out a finish with no line in the message, or for something that was not on the list", () => {
    const out = checkNotes(
      raw({
        settled: [
          { number: 5, quote: "Piet paid every last crown", how: "done" },
          { number: 7, quote: "The boat is on the slip now", how: "done" },
        ],
      }),
      input("The boat is on the slip now."),
    );
    expect(out.settled).toEqual([]);
    expect(out.rejected.map((r) => r.reason)).toEqual(["Its quote is not in the message.", "That was not among the open debts, promises and goals it was shown."]);
  });

  it("asks once: not twice in one answer, and not again while an answer is awaited", () => {
    const passage = "Piet put the last of the thirty crowns on the table. Hanne took the coins.";
    const twice = checkNotes(
      raw({
        settled: [{ number: 5, quote: "Piet put the last of the thirty crowns on the table", how: "done" }],
        ended: [{ number: 5, quote: "Hanne took the coins", reason: "Paid." }],
      }),
      input(passage),
    );
    expect(twice.settled).toHaveLength(1);
    expect(twice.endings).toEqual([]);

    const waiting = checkNotes(
      raw({
        settled: [{ number: 5, quote: "Hanne took the coins", how: "done" }],
        ended: [{ number: 5, quote: "Hanne took the coins", reason: "Paid." }],
      }),
      input(passage, [{ ...NETS, waiting: true }, SAIL]),
    );
    expect(waiting.settled).toEqual([]);
    expect(waiting.endings).toEqual([]);
  });

  it("does not raise a line again that was asked about and answered no, and does raise a new one", () => {
    const passage = "Piet put the last of the thirty crowns on the table. Hanne counted them twice and swept them into her apron.";
    const asked: OpenQuest = { ...NETS, turnedDown: ["Piet put the last of the thirty crowns on the table"] };
    const again = checkNotes(raw({ settled: [{ number: 5, quote: "Piet put the last of the thirty crowns on the table.", how: "done" }] }), input(passage, [asked, SAIL]));
    expect(again.settled).toEqual([]);
    expect(again.rejected.map((r) => r.reason)).toEqual(["That line was asked about before, and the answer was no."]);

    const fresh = checkNotes(raw({ settled: [{ number: 5, quote: "Hanne counted them twice and swept them into her apron", how: "done" }] }), input(passage, [asked, SAIL]));
    expect(fresh.settled).toMatchObject([{ questId: 5, how: "done", saidBy: "" }]);
  });

  it("shows the reader the line a quest was asked about when the answer was no, and tells it what that means", () => {
    const text = buildNotesPrompt(input("Nothing happens.", [{ ...NETS, turnedDown: ['Piet said "paid"  and put the last of the thirty crowns on the table'] }, SAIL])).messages[0]!.parts[0]!.text;
    expect(text).toContain(
      `[5] (debt) Piet Oduya owes Hanne Lund thirty crowns for the nets.\n    Asked about before, and the answer was no, it is not finished. The line it was asked about: "Piet said 'paid' and put the last of the thirty crowns on the table"\n[6] (promise)`,
    );
    expect(NOTE_RULES).toContain("asked about before and that the answer was no");
  });

  it("keeps whose word a finish rests on when the passage only has someone saying so", () => {
    const passage = '[Piet Oduya] "I paid your brother the thirty crowns last night, every one."';
    const told = checkNotes(raw({ settled: [{ number: 5, quote: "I paid your brother the thirty crowns last night", how: "done", reason: "He says so.", said_by: "Piet Oduya" }] }), input(passage));
    expect(told.settled).toEqual([{ questId: 5, how: "done", quote: "I paid your brother the thirty crowns last night", reason: "He says so.", messageId: 77, saidBy: "Piet Oduya" }]);

    // The reader forgot to say so, and wrote the same line down as someone's word. One line is not both a claim and its proof.
    const forgot = checkNotes(
      raw({
        notes: [
          {
            text: "Piet Oduya said that he paid Hanne Lund's brother the thirty crowns.",
            about: ["Piet Oduya", "Hanne Lund"],
            knows: "present",
            said_by: "Piet Oduya",
            quote: "I paid your brother the thirty crowns last night, every one.",
          },
        ],
        settled: [{ number: 5, quote: "I paid your brother the thirty crowns last night", how: "done" }],
      }),
      input(passage),
    );
    expect(forgot.settled).toMatchObject([{ questId: 5, saidBy: "Piet Oduya" }]);
    expect(NOTE_RULES).toContain("someone only says that one is finished");
  });

  it("does not ask again on someone's word once the answer has been no, and does when the story shows it", () => {
    const passage = '[Piet Oduya] "I paid your brother the thirty crowns last night, every one."\n\nPiet put the last of the thirty crowns on the table.';
    const asked: OpenQuest = { ...NETS, turnedDown: ["Hanne counted the coins and frowned"] };
    const told = checkNotes(raw({ settled: [{ number: 5, quote: "I paid your brother the thirty crowns last night", how: "done", reason: "He says so.", said_by: "Piet Oduya" }] }), input(passage, [asked, SAIL]));
    expect(told.settled).toEqual([]);
    expect(told.rejected.map((r) => r.reason)).toEqual(["It was asked about before and the answer was no. After that, someone saying it is finished does not ask again: the story has to show it."]);

    // The same say-so about one that was never turned down still asks.
    const first = checkNotes(raw({ settled: [{ number: 5, quote: "I paid your brother the thirty crowns last night", how: "done", said_by: "Piet Oduya" }] }), input(passage));
    expect(first.settled).toMatchObject([{ questId: 5, saidBy: "Piet Oduya" }]);

    // And after a no, the story showing it asks.
    const shown = checkNotes(raw({ settled: [{ number: 5, quote: "Piet put the last of the thirty crowns on the table", how: "done" }] }), input(passage, [asked, SAIL]));
    expect(shown.settled).toMatchObject([{ questId: 5, how: "done", saidBy: "" }]);
    expect(NOTE_RULES).toContain("Someone only saying that it is finished is not enough after a no either");
  });

  it("shows the reader every open quest by number, apart from the rest of the record, and not one that is waiting", () => {
    const text = buildNotesPrompt(input("Nothing happens.", [NETS, { ...SAIL, also: ["Hanne Lund has the sail in her loft."], waiting: false }])).messages[0]!.parts[0]!.text;
    expect(text).toContain("# Open debts, promises and goals\n[5] (debt) Piet Oduya owes Hanne Lund thirty crowns for the nets.\n[6] (promise) Hanne Lund promised to mend Piet Oduya's sail before the regatta.\n    Also on record about it: Hanne Lund has the sail in her loft.");
    // Listed once: not among the plain lines as well.
    expect(text).toContain("# Already on record\n[7] Piet Oduya's boat is tied up at the east jetty.\n\n");

    const waiting = buildNotesPrompt(input("Nothing happens.", [{ ...NETS, waiting: true }])).messages[0]!.parts[0]!.text;
    expect(waiting).not.toContain("# Open debts, promises and goals");
    expect(waiting).toContain("[5] Piet Oduya owes Hanne Lund thirty crowns for the nets.");
  });

  it("uses nobody from a shipped world or a test story as an example in its rules", () => {
    for (const name of ["Sam Calloway", "Mara", "Walter", "Callum", "Dawn", "Biscuit", "Nine Coins", "Ines Varga", "Odette"]) expect(NOTE_RULES).not.toContain(name);
  });
});

// ---- the whole app -----------------------------------------------------------------

describe("quests in a story", () => {
  let t: TestApp;
  let storyId: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    storyId = await startStory(t, ["Walter Brask", "Callum Reyes"]);
  });
  afterEach(() => t.cleanup());

  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const quests = (): Quest[] => t.play.quests(t.world, storyId);
  const now = () => t.play.getState(t.world, storyId).quests;
  const fact = (text: string): Fact => t.world.memory.listFacts({ storyId }).find((f) => f.text === text)!;
  const noteTaker = () => standinHeard.filter((h) => h.job === NOTE_RULES_LABEL).at(-1)!;
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;

  const DEBT = "Callum owes Walter forty pounds for the gate.";
  const PAID = "Callum counted forty pounds into Walter's hand.";

  it("makes a quest of a debt, a promise and a goal, and of nothing else", async () => {
    await say(`${DEBT} Walter promised to lend Sam his long ladder. Callum means to buy a moped by the summer. The streetlight is out.`);
    expect(quests().map((q) => [q.kind, q.state, q.text])).toEqual([
      ["debt", "open", DEBT],
      ["promise", "open", "Walter promised to lend Sam his long ladder."],
      ["goal", "open", "Callum means to buy a moped by the summer."],
    ]);
    expect(now()).toMatchObject({ open: 3, asking: [] });
    // Each is a note in memory like any other, with its line and its people.
    const debt = quests()[0]!;
    expect(debt.notes).toMatchObject([{ factId: fact(DEBT).id, quote: DEBT, sceneSeq: 1, stands: true }]);
    expect(debt.aboutIds.sort()).toEqual([personId(t.world, "Callum Reyes"), personId(t.world, "Walter Brask")].sort());
    expect(fact("The streetlight is out.").quest).toBe("");
  });

  it("asks before it closes one, with the line that shows it, and closes it on a yes", async () => {
    await say(DEBT);
    await say(`${PAID} It is done: Callum owes Walter forty pounds.`);

    // Nothing is closed. The note stands, and the question is waiting.
    expect(fact(DEBT).ended).toBeNull();
    const asking = now().asking;
    expect(asking).toHaveLength(1);
    expect(asking[0]!.quest).toMatchObject({ kind: "debt", state: "open", text: DEBT });
    expect(asking[0]!.offer).toMatchObject({ how: "done", quote: "It is done: Callum owes Walter forty pounds." });
    expect(now().open).toBe(1);

    t.play.answerQuest(t.world, storyId, asking[0]!.offer.id, true);
    expect(quests()).toMatchObject([{ state: "done", offer: null, closed: { by: "story", quote: "It is done: Callum owes Walter forty pounds." } }]);
    expect(fact(DEBT).ended).toMatchObject({ origin: "notes", quote: "It is done: Callum owes Walter forty pounds." });
    expect(now()).toMatchObject({ open: 0, asking: [] });
    // The reply that showed it lists it among what it ended, like any other ending.
    expect(t.play.getState(t.world, storyId).notes.ended.map((f) => f.text)).toEqual([DEBT]);
    // And the same answer cannot be given twice.
    expect(() => t.play.answerQuest(t.world, storyId, asking[0]!.offer.id, true)).toThrow(/no longer open/);
  });

  it("leaves it open on a no, and asks again only when the story shows it with a new line", async () => {
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, false);
    expect(quests()).toMatchObject([{ state: "open", offer: null }]);
    expect(fact(DEBT).ended).toBeNull();

    await say("Walter puts the kettle on.");
    expect(now().asking).toEqual([]);
    // The reader of that reply was shown the line that was turned down.
    expect(noteTaker().all).toContain('Asked about before, and the answer was no, it is not finished. The line it was asked about: "It is done: Callum owes Walter forty pounds."');
    // The same line does not ask twice.
    await say("It is done: Callum owes Walter forty pounds.");
    expect(now().asking).toEqual([]);
    // A new one does.
    await say(`${PAID} It is done: Callum owes Walter forty pounds for the gate.`);
    expect(now().asking).toHaveLength(1);
    expect(now().asking[0]!.offer.quote).toBe("It is done: Callum owes Walter forty pounds for the gate.");
  });

  it("after a no, does not ask because someone says it is finished", async () => {
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, false);

    await say("Callum says it is done: Callum owes Walter forty pounds.");
    expect(now().asking).toEqual([]);
    expect(quests()).toMatchObject([{ state: "open", offer: null }]);
    // The story showing it, with a new line, still asks.
    await say(`${PAID} It is done: Callum owes Walter forty pounds for the gate.`);
    expect(now().asking).toHaveLength(1);
    expect(now().asking[0]!.offer.saidBy).toBe("");
  });

  it("tells the narrator that one still stands after a no, with the line that was turned down", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, false);
    t.play.endScene(t.world, storyId, {
      scene: { place: "The end of the row", storyTime: "2026-03-04T08:00", weather: "" },
      castIds: [personId(t.world, "Walter Brask"), personId(t.world, "Callum Reyes")],
    });
    await t.play.settled(t.world, storyId);
    await say("Walter asks Callum about the gate and the forty pounds.");
    const line = narrator()
      .all.split("\n")
      .find((l) => l.startsWith(`- ${DEBT}`));
    expect(line, narrator().all).toBeDefined();
    expect(line).toContain('The story later had: "It is done: Callum owes Walter forty pounds." The player has ruled that this did not finish it. It still stands as written here.');
    expect(line).not.toContain("Go by that");
  });

  it("asks about one that someone only says is finished, says whose word it is, and does not tell the narrator to go by it", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    await say(DEBT);
    await say("Callum says it is done: Callum owes Walter forty pounds.");
    const asking = now().asking;
    expect(asking).toHaveLength(1);
    expect(asking[0]!.offer).toMatchObject({ how: "done", saidBy: "Callum Reyes", quote: "Callum says it is done: Callum owes Walter forty pounds." });
    expect(fact(DEBT).ended).toBeNull();

    t.play.endScene(t.world, storyId, {
      scene: { place: "The end of the row", storyTime: "2026-03-04T08:00", weather: "" },
      castIds: [personId(t.world, "Walter Brask"), personId(t.world, "Callum Reyes")],
    });
    await t.play.settled(t.world, storyId);
    await say("Walter asks Callum about the gate and the forty pounds.");
    const line = narrator()
      .all.split("\n")
      .find((l) => l.startsWith(`- ${DEBT}`));
    expect(line, narrator().all).toBeDefined();
    expect(line).not.toContain("Since then the story has shown");

    // The call is the player's: a yes closes it all the same.
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    expect(quests()).toMatchObject([{ state: "done", closed: { by: "story" } }]);
  });

  it("takes an ending the reader wrote for a quest as a question, where a plain fact just ends", async () => {
    await say(`${DEBT} Sam's van is parked on Mill Lane.`);
    await say("It is no longer true that Callum owes Walter forty pounds for the gate. It is no longer true that Sam's van is parked on Mill Lane.");
    // The van moved: closed quietly, nothing asked about it.
    expect(fact("Sam's van is parked on Mill Lane.").ended).not.toBeNull();
    // The debt: asked.
    expect(fact(DEBT).ended).toBeNull();
    expect(now().asking.map((a) => a.quest.text)).toEqual([DEBT]);
  });

  it("says when it fell through and not that it was done", async () => {
    await say("Walter promised to mend the fence by Friday.");
    await say("It has fallen through: mend the fence.");
    const [ask] = now().asking;
    expect(ask!.offer.how).toBe("failed");
    t.play.answerQuest(t.world, storyId, ask!.offer.id, true);
    expect(quests()).toMatchObject([{ kind: "promise", state: "failed" }]);
  });

  it("keeps a part payment with the debt it belongs to, and asks nothing", async () => {
    await say(DEBT);
    await say("Callum gave Walter twenty pounds and still owes twenty pounds for the gate.");
    expect(quests()).toHaveLength(1);
    expect(quests()[0]).toMatchObject({ kind: "debt", state: "open", text: "Callum gave Walter twenty pounds and still owes twenty pounds for the gate.", offer: null });
    expect(quests()[0]!.notes.map((n) => n.stands)).toEqual([true, true]);
    expect(now().asking).toEqual([]);

    // When it is paid, a yes closes everything that still stood of it.
    await say("It is done: still owes twenty pounds for the gate.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    expect(quests()[0]!.state).toBe("done");
    expect(quests()[0]!.notes.map((n) => n.stands)).toEqual([false, false]);
  });

  it("lets a newer note take an older one's place without asking", async () => {
    await say(DEBT);
    await say("It is no longer true that Callum owes Walter forty pounds for the gate. Callum still owes Walter twenty pounds for the gate.");
    expect(now().asking).toEqual([]);
    expect(quests()).toHaveLength(1);
    expect(quests()[0]).toMatchObject({ state: "open", text: "Callum still owes Walter twenty pounds for the gate." });
    expect(quests()[0]!.notes.map((n) => n.stands)).toEqual([false, true]);
  });

  it("takes the question back with the reply that raised it, and the yes with it", async () => {
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    expect(quests()[0]!.state).toBe("done");

    t.play.undo(t.world, storyId);
    expect(quests()).toMatchObject([{ state: "open", offer: null, closed: null }]);
    expect(fact(DEBT).ended).toBeNull();

    // And a question nobody answered goes the same way.
    await say("It is done: Callum owes Walter forty pounds.");
    expect(now().asking).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect(now().asking).toEqual([]);
    // Undo the reply the debt came from, and there is no quest at all.
    t.play.undo(t.world, storyId);
    expect(quests()).toEqual([]);
  });

  it("asks once when the notes of that reply are taken again", async () => {
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    const first = now().asking[0]!.offer.id;
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(now().asking).toHaveLength(1);
    expect(now().asking[0]!.offer.id).not.toBe(first);

    // Even after a yes: the reading that was answered is gone, so the new one asks afresh.
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(quests()).toMatchObject([{ state: "open" }]);
    expect(now().asking).toHaveLength(1);
  });

  it("ends a plain fact again when the notes of the reply that ended it are taken again", async () => {
    await say("Sam's van is parked on Mill Lane.");
    await say("It is no longer true that Sam's van is parked on Mill Lane.");
    expect(fact("Sam's van is parked on Mill Lane.").ended).not.toBeNull();
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(fact("Sam's van is parked on Mill Lane.").ended).not.toBeNull();
  });

  it("puts every open quest in front of the reader of each reply, whatever the reply is about", async () => {
    await say(DEBT);
    await say("Rain comes down on the shed roof.");
    expect(noteTaker().all).toContain(`# Open debts, promises and goals\n[${fact(DEBT).id}] (debt) ${DEBT}`);
    // Once the question is waiting it is not put again.
    await say("It is done: Callum owes Walter forty pounds.");
    await say("Rain comes down on the shed roof again.");
    expect(noteTaker().all).not.toContain("# Open debts, promises and goals");
    expect(now().asking).toHaveLength(1);
  });

  it("hands the narrator a waiting quest together with the line that may have settled it, and neither after a yes", async () => {
    // Only the scene being played is sent in full, so what an earlier scene set down comes back from memory.
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.endScene(t.world, storyId, {
      scene: { place: "The end of the row", storyTime: "2026-03-04T08:00", weather: "" },
      castIds: [personId(t.world, "Walter Brask"), personId(t.world, "Callum Reyes")],
    });
    await t.play.settled(t.world, storyId);
    await say("Walter asks Callum about the gate and the forty pounds.");
    const line = narrator()
      .all.split("\n")
      .find((l) => l.startsWith(`- ${DEBT}`));
    expect(line, narrator().all).toBeDefined();
    expect(line).toContain('Since then the story has shown: "It is done: Callum owes Walter forty pounds." Go by that.');

    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    await say("Walter asks Callum about the gate and the forty pounds once more.");
    expect(narrator().all).not.toContain(`- ${DEBT}`);
    expect(narrator().all).not.toContain("Since then the story has shown");
  });

  it("lets you write one down, change its words and its kind, and close it yourself", async () => {
    t.play.addQuest(t.world, storyId, { kind: "goal", text: "Sam wants the back gate fixed before Walter Brask comes round." });
    let [q] = quests();
    expect(q).toMatchObject({ kind: "goal", state: "open", origin: "player" });
    // It is a note like any other, about whoever it names, known to those who are here.
    const note = fact("Sam wants the back gate fixed before Walter Brask comes round.");
    expect(note.origin).toBe("player");
    expect(note.aboutIds).toEqual([personId(t.world, "Walter Brask")]);
    expect(note.knowerIds).toContain(personId(t.world, "Sam Calloway"));

    t.play.changeQuest(t.world, storyId, q!.id, { kind: "promise", text: "Sam promised Walter Brask to fix the back gate." });
    [q] = quests();
    expect(q).toMatchObject({ kind: "promise", text: "Sam promised Walter Brask to fix the back gate." });

    t.play.closeQuest(t.world, storyId, q!.id, { how: "failed", note: "Walter fixed it himself." });
    [q] = quests();
    expect(q).toMatchObject({ state: "failed", closed: { by: "player", reason: "Walter fixed it himself." } });
    expect(t.world.memory.getFact(q!.id)?.ended).toMatchObject({ origin: "player" });
    expect(() => t.play.closeQuest(t.world, storyId, q!.id, { how: "done", note: "" })).toThrow(/closed already/);

    t.play.reopenQuest(t.world, storyId, q!.id);
    expect(quests()).toMatchObject([{ state: "open", closed: null }]);
    expect(() => t.play.reopenQuest(t.world, storyId, q!.id)).toThrow(/is open/);

    expect(() => t.play.addQuest(t.world, storyId, { kind: "wish", text: "x" })).toThrow(/debt, a promise or a goal/);
    expect(() => t.play.addQuest(t.world, storyId, { kind: "debt", text: "  " })).toThrow(/Write what is owed/);
  });

  it("opens one again after a yes, and brings back only what that yes ended", async () => {
    await say(DEBT);
    await say("It is no longer true that Callum owes Walter forty pounds for the gate. Callum still owes Walter twenty pounds for the gate.");
    await say("It is done: still owes Walter twenty pounds.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    expect(quests()[0]!.state).toBe("done");

    t.play.reopenQuest(t.world, storyId, quests()[0]!.id);
    expect(quests()[0]).toMatchObject({ state: "open", offer: null, text: "Callum still owes Walter twenty pounds for the gate." });
    // The forty pounds were replaced long before, and stay replaced.
    expect(quests()[0]!.notes.map((n) => n.stands)).toEqual([false, true]);
  });

  it("closing one by hand answers a question that was waiting", async () => {
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.closeQuest(t.world, storyId, quests()[0]!.id, { how: "done", note: "" });
    expect(now().asking).toEqual([]);
    expect(quests()[0]).toMatchObject({ state: "done", closed: { by: "player" } });
  });

  it("takes one off the list and leaves its note in memory", async () => {
    await say(`${DEBT} Callum means to buy a moped by the summer.`);
    await say("It is done: Callum owes Walter forty pounds.");
    const debt = quests().find((q) => q.kind === "debt")!;
    t.play.dropQuest(t.world, storyId, debt.id);
    expect(quests().map((q) => q.kind)).toEqual(["goal"]);
    expect(now()).toMatchObject({ open: 1, asking: [] });
    expect(fact(DEBT)).toMatchObject({ quest: "", ended: null, removed: false });
  });

  it("shows one whose note you ended on the Memory page as ended, and opens it again", async () => {
    await say(DEBT);
    t.world.memory.endFact({ factId: fact(DEBT).id, runId: null, messageId: null, until: "", reason: "Written off.", quote: "", origin: "player" });
    expect(quests()).toMatchObject([{ state: "ended", closed: { by: "player", reason: "Written off." } }]);
    t.play.reopenQuest(t.world, storyId, quests()[0]!.id);
    expect(quests()).toMatchObject([{ state: "open" }]);
  });

  it("does not call it closed by the story once you have brought its note back and ended it yourself", async () => {
    await say(DEBT);
    await say("It is done: Callum owes Walter forty pounds.");
    t.play.answerQuest(t.world, storyId, now().asking[0]!.offer.id, true);
    expect(quests()).toMatchObject([{ state: "done", closed: { by: "story" } }]);
    // On the Memory page: true again, then no longer true, for a reason of your own.
    t.world.memory.reopenFact(fact(DEBT).id);
    expect(quests()).toMatchObject([{ state: "open", offer: null }]);
    t.world.memory.endFact({ factId: fact(DEBT).id, runId: null, messageId: null, until: "", reason: "Walter let it go.", quote: "", origin: "player" });
    expect(quests()).toMatchObject([{ state: "ended", closed: { by: "player", reason: "Walter let it go." } }]);
  });

  it("keeps each story's quests to itself", async () => {
    await say(DEBT);
    const other = t.play.createStory(t.world, {
      title: "Another night",
      playerId: personId(t.world, "Sam Calloway"),
      scene: { place: "The yard", storyTime: "2026-03-09T08:00", weather: "" },
      castIds: [personId(t.world, "Walter Brask")],
      opening: "Morning.",
    });
    await t.play.settled(t.world, other);
    expect(t.play.quests(t.world, other)).toEqual([]);
    expect(() => t.play.closeQuest(t.world, other, quests()[0]!.id, { how: "done", note: "" })).toThrow(/doesn't exist/);
  });

  it("opens a world saved before quests, and makes quests from then on", async () => {
    await say("The well in the yard is forty feet deep.");
    const backup = t.worlds.backup(t.world.id)!;
    const file = join(t.dir, "older.db");
    writeFileSync(file, unwrapBackup(backup.bytes));
    asWrittenBy(file, WORLD_MIGRATIONS.length - 1);

    const restored = t.worlds.restore(readFileSync(file));
    const story = restored.listStories()[0]!;
    expect(restored.memory.listFacts().map((f) => f.quest)).toEqual([""]);
    expect(t.play.quests(restored, story.id)).toEqual([]);
    t.play.send(restored, story.id, { text: DEBT, note: "" });
    await t.play.settled(restored, story.id);
    expect(t.play.quests(restored, story.id)).toMatchObject([{ kind: "debt", state: "open" }]);
  });
});

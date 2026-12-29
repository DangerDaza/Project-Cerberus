// Evil and Chaos talking beside the story, and what their talk may do to it.
//
// The stand-in writes a line for each of them, numbered by the round. The
// second line is meant when the passage says "They may mean it."; the
// stand-in narrator takes a nudge up word for word unless the player's line
// says "Leave it be."

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HeadsChatView } from "../../src/shared/headschat.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { HEADS_CHAT_RULES_LABEL, buildHeadsChatPrompt, readChat, setHeadsChat, type ChatAsk } from "../../src/server/rules/headschat.ts";
import { buildHeadPrompt, safeHint, type HeadAsk } from "../../src/server/rules/heads.ts";
import { storyUsage } from "../../src/server/usage.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const NUDGE = "A dog barks twice somewhere behind the wall.";

function ask(over: Partial<ChatAsk> = {}): ChatAsk {
  return {
    player: { name: "Hanne Lund", who: "A ferry pilot." },
    scene: { place: "The harbour office", storyTime: "2026-03-03T19:40" },
    present: ["The harbour master"],
    before: "",
    passage: "Hanne says the boat was in all night. The boy's lantern still stood on the bench.",
    did: [],
    said: [],
    recent: [],
    mayMean: true,
    ...over,
  };
}
const answer = (o: object): string => `Here:\n${JSON.stringify(o)}`;
const two = [
  { head: "evil", text: "She said it with wet boots on." },
  { head: "chaos", text: "Whose lantern is that?" },
];
const nudge = { line: 2, note: "The harbour master's boy comes back for the lantern.", rests: "The boy’s lantern still stood on the bench", kind: "arrival" };

describe("what code makes of what they say", () => {
  it("keeps the lines of the two, without a name or marks round them, and none they have said before", () => {
    const read = readChat(answer({ lines: [{ head: "Evil", text: 'Evil: "She lied."' }, { head: "narrator", text: "No." }, { head: "chaos", text: "Whose lantern is that?" }] }), ask({ said: [{ head: "chaos", text: "Whose lantern is that?" }] }));
    expect(read).toEqual({ lines: [{ head: "evil", text: "She lied." }], meant: null });
    expect(readChat("They sit in silence.", ask())).toBeNull();
    expect(readChat(answer({ lines: [] }), ask())).toBeNull();
    expect(readChat(answer({ lines: Array.from({ length: 9 }, (_, i) => ({ head: "evil", text: `Line ${i}.` })) }), ask())!.lines).toHaveLength(4);
  });

  it("keeps a nudge that rests on the story's own words, on the line it was meant with", () => {
    expect(readChat(answer({ lines: two, nudge }), ask())!.meant).toEqual({ line: 1, head: "chaos", note: nudge.note, rests: nudge.rests, beat: "arrival" });
    // The line before it is not kept, so it stands one place earlier.
    expect(readChat(answer({ lines: two, nudge }), ask({ said: [{ head: "evil", text: two[0]!.text }] }))!.meant).toMatchObject({ line: 0, head: "chaos" });
  });

  it("throws a nudge out when it may not be, and keeps the lines", () => {
    const out = (over: object, a: Partial<ChatAsk> = {}): void => {
      const read = readChat(answer({ lines: two, nudge: { ...nudge, ...over } }), ask(a))!;
      expect(read.lines).toHaveLength(2);
      expect(read.meant).toBeNull();
    };
    out({}, { mayMean: false });
    out({ rests: "a knife lay on the bench" });
    out({ rests: "" });
    out({ note: "Hanne takes the lantern and leaves." });
    out({ note: "The boy is found dead on the steps." });
    out({ kind: "secret" });
    out({}, { recent: ["arrival"] });
    out({ line: 3 });
  });

  it("asks for a nudge only when there may be one, and says what they did and said", () => {
    const text = (a: ChatAsk): string => buildHeadsChatPrompt(a).messages[0]!.parts[0]!.text;
    expect(text(ask())).toContain("One line may be meant");
    const quiet = text(ask({ mayMean: false, did: [{ head: "evil", quote: "the chain ran through the ring" }], said: [{ head: "chaos", text: "I like the kettle." }] }));
    expect(quiet).toContain("Give no nudge.");
    expect(quiet).toContain('Evil brought this about: "the chain ran through the ring"');
    expect(quiet).toContain("Chaos: I like the kettle.");
  });

  it("throws out a hint that names anyone or shares a word with what is coming", () => {
    const about = ["The harbour master's boy starts chaining the boat.", "Piet owes two seasons of mooring."];
    const names = new Set(["piet", "hanne"]);
    expect(safeHint('"I do so enjoy a quiet evening. While it lasts."', about, names)).toBe("I do so enjoy a quiet evening. While it lasts.");
    expect(safeHint("Somebody should check their boats.", about, names)).toBe("");
    expect(safeHint("Hanne will like this.", about, names)).toBe("");
    expect(safeHint(undefined, about, names)).toBe("");
  });

  it("asks a head for hints only while the chat is on", () => {
    const head: HeadAsk = { head: "evil", luck: "", scene: { place: "", storyTime: "" }, present: [], playerName: "Hanne", recent: [], pieces: [], passage: "" };
    const text = (a: HeadAsk): string => buildHeadPrompt(a).messages[0]!.parts[0]!.text;
    expect(text(head)).not.toContain('"hint"');
    expect(text({ ...head, hints: true })).toContain('"hint"');
  });
});

describe("in a story", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    t.play.notes.headDice = () => 0;
    t.app.setTuning({ on: false });
    setHeadsChat(t.app, { on: true, every: 2, influence: true });
  });
  afterEach(() => t.cleanup());

  const settle = (storyId: number): Promise<void> => t.play.settled(t.world, storyId);
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await settle(storyId);
  };
  const chat = (storyId: number): HeadsChatView => t.play.getState(t.world, storyId).headsChat!;
  const asks = () => standinHeard.filter((h) => h.job === HEADS_CHAT_RULES_LABEL);
  const told = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
  const lastReply = (storyId: number): string => t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!.text;

  it("has them speak after every so many replies, and shows it on the story's screen", async () => {
    const storyId = await startStory(t);
    await settle(storyId);
    expect(chat(storyId).lines).toEqual([]);
    await say(storyId, "I sit down.");
    expect(chat(storyId)).toMatchObject({
      working: false,
      problem: "",
      lines: [
        { head: "evil", text: "(Stand-in Evil, round 1) I saw what you did there.", replyNo: 2, came: "" },
        { head: "chaos", replyNo: 2 },
      ],
    });
    expect(asks()[0]!.all).toContain("I sit down.");
    await say(storyId, "I wait.");
    expect(chat(storyId).lines).toHaveLength(2);
    await say(storyId, "I wait again.");
    expect(chat(storyId).lines).toHaveLength(4);
    // They are shown what they said, so they need not say it again.
    expect(asks()[1]!.all).toContain("Evil: (Stand-in Evil, round 1)");
    // The narrator and the note-taker never read a word of it.
    expect(standinHeard.filter((h) => h.job !== HEADS_CHAT_RULES_LABEL && h.all.includes("(Stand-in Evil"))).toEqual([]);
    // It is counted on its own line.
    expect(storyUsage(t.world, storyId).headsChat.requests).toBe(2);
  });

  it("goes with its reply: Undo and another version take it away, and going back brings it back", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I sit down.");
    const first = chat(storyId).lines;
    t.play.regenerate(t.world, storyId);
    await settle(storyId);
    // Another version of the reply they spoke after: they speak about that one instead.
    const second = chat(storyId).lines;
    expect(second).toHaveLength(2);
    expect(second[0]!.id).not.toBe(first[0]!.id);
    t.play.chooseVariant(t.world, storyId, first[0]!.messageId, 0);
    await settle(storyId);
    expect(chat(storyId).lines).toEqual(first);
    t.play.undo(t.world, storyId);
    expect(chat(storyId).lines).toEqual([]);
  });

  it("speaks when asked, works with the note-taker off, and says nothing when it is off", async () => {
    setHeadsChat(t.app, { every: 20 });
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: false });
    const storyId = await startStory(t);
    await settle(storyId);
    t.play.headsTalk(t.world, storyId);
    expect(chat(storyId).working).toBe(true);
    await settle(storyId);
    expect(chat(storyId).lines).toHaveLength(2);
    setHeadsChat(t.app, { every: 1 });
    await say(storyId, "I sit down.");
    expect(chat(storyId).lines).toHaveLength(4);
    setHeadsChat(t.app, { on: false });
    await say(storyId, "I wait.");
    expect(t.play.getState(t.world, storyId).headsChat).toBeNull();
    expect(asks()).toHaveLength(2);
    expect(() => t.play.headsTalk(t.world, storyId)).toThrow("switched off");
  });

  it("says so when they could not speak, and stops trying by itself after three", async () => {
    setHeadsChat(t.app, { every: 1, model: "stand-in-fails" });
    const storyId = await startStory(t);
    await settle(storyId);
    expect(chat(storyId).problem).toContain("could not");
    for (const text of ["One.", "Two.", "Three.", "Four."]) await say(storyId, text);
    expect(storyUsage(t.world, storyId).headsChat.requests).toBe(3);
    setHeadsChat(t.app, { model: "" });
    t.play.headsTalk(t.world, storyId);
    await settle(storyId);
    expect(chat(storyId)).toMatchObject({ problem: "" });
    expect(chat(storyId).lines).toHaveLength(2);
  });

  it("never speaks beside a story the app plays by itself", async () => {
    const storyId = await startStory(t);
    t.world.setStorySealed(storyId, true);
    await say(storyId, "I sit down.");
    expect(asks()).toHaveLength(0);
    expect(() => t.play.headsTalk(t.world, storyId)).toThrow("by itself");
  });

  it("hands the narrator a nudge with the next reply, and says when the story took it up", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I sit down. They may mean it.");
    expect(chat(storyId).lines).toHaveLength(2);
    expect(told()).not.toContain("<nudge>");
    await say(storyId, "I wait.");
    expect(told()).toContain(`<nudge>\nYou may use this in this reply, or leave it: ${NUDGE}\nIt grows out of this, which the story has shown: "They may mean it."\n</nudge>`);
    expect(lastReply(storyId)).toContain(NUDGE);
    expect(standinHeard.filter((h) => h.job === "The note-taker's rules").at(-1)!.all).toContain(`# What the storyteller was asked to bring in\n${NUDGE}`);
    expect(chat(storyId).lines.map((l) => l.came !== "")).toEqual([false, true]);
    // It was taken up, so it is not handed over again.
    await say(storyId, "I wait again.");
    expect(told()).not.toContain("<nudge>");
    // Another version of the reply that had it is told the same thing.
    t.play.undo(t.world, storyId);
    t.play.regenerate(t.world, storyId);
    await settle(storyId);
    expect(told()).toContain("<nudge>");
  });

  it("lets a nudge go after three replies that left it, and never means two rounds running", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I sit down. They may mean it.");
    const had: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      await say(storyId, `I wait ${i}. Leave it be. They may mean it.`);
      had.push(told().includes("<nudge>"));
    }
    expect(had).toEqual([true, true, true, false]);
    expect(asks()[1]!.all).toContain("Give no nudge.");
    expect(asks()[2]!.all).toContain("One line may be meant");
  });

  it("only comments when that is what was chosen", async () => {
    setHeadsChat(t.app, { influence: false });
    const storyId = await startStory(t);
    await say(storyId, "I sit down. They may mean it.");
    expect(asks()[0]!.all).toContain("Give no nudge.");
    await say(storyId, "I wait.");
    expect(told()).not.toContain("<nudge>");
  });

  it("teases what a head has chosen, and nudges nothing while that is on its way", async () => {
    setHeadsChat(t.app, { every: 1 });
    t.app.setTuning({ on: true, evilAt: 6, chaosChance: 0, rest: 2 });
    t.play.addBlade(t.world, { personId: personId(t.world, "Walter Brask"), text: "Walter owes the Ferrymen forty crowns and the note falls due this week." });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down. They may mean it.");
    // Evil had its points after that reply and chose something: the tease comes, and then the round about the reply.
    expect(chat(storyId).lines.slice(2).map((l) => [l.head, l.text])).toEqual([
      ["evil", "I do so enjoy being patient."],
      ["evil", expect.stringContaining("round 2")],
      ["chaos", expect.any(String)],
    ]);
    expect(asks().at(-1)!.all).toContain("Give no nudge.");
    expect(asks().at(-1)!.all).not.toContain("Ferrymen forty crowns");
    await say(storyId, "I wait.");
    expect(told()).toContain("<happens>");
    expect(told()).not.toContain("<nudge>");
    // Once the story has shown it, they may speak of it.
    expect(asks().at(-1)!.all).toContain("Evil brought this about:");
  });
});

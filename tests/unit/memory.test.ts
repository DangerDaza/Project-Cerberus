// Memory: what is written down after each reply, what happens to it when the
// story changes underneath it, and what the narrator is reminded of later.
//
// The stand-in note-taker turns every sentence the player writes into one note,
// so these tests can say exactly what should be on record at each point.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Fact } from "../../src/shared/types.ts";
import { unwrapBackup } from "../../src/server/db/backupfile.ts";
import { containsQuote } from "../../src/server/memory/words.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { asWrittenBy } from "../helpers/older.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
});
afterEach(() => t.cleanup());

async function say(storyId: number, text: string, note = ""): Promise<void> {
  t.play.send(t.world, storyId, { text, note });
  await t.play.settled(t.world, storyId);
}

async function nextScene(storyId: number, place: string, storyTime: string, cast: string[] = ["Nine Coins"]): Promise<void> {
  t.play.endScene(t.world, storyId, {
    scene: { place, storyTime, weather: "" },
    castIds: cast.map((n) => personId(t.world, n)),
  });
  await t.play.settled(t.world, storyId);
}

function facts(): Fact[] {
  return t.world.memory.listFacts();
}

function texts(): string[] {
  return facts().map((f) => f.text);
}

function lastPrompt(storyId: number): string {
  const state = t.play.getState(t.world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  return [...view.system.map((p) => p.text), ...view.messages.flatMap((m) => m.parts.map((p) => p.text))].join("\n");
}

function memoryBlock(storyId: number): string {
  return /<memory>[\s\S]*?<\/memory>/.exec(lastPrompt(storyId))?.[0] ?? "";
}

describe("taking notes after a reply", () => {
  it("writes down what was established, with the words and the message it came from", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Walter Brask keeps a spare key under the blue flowerpot. I put the kettle on.");

    const state = t.play.getState(t.world, storyId);
    expect(state.notes.state).toBe("done");
    expect(state.notes.facts.map((f) => f.text)).toEqual([
      "Walter Brask keeps a spare key under the blue flowerpot.",
      "I put the kettle on.",
    ]);
    const key = state.notes.facts[0]!;
    const playerMessage = state.messages.find((m) => m.role === "player")!;
    expect(key.source).toMatchObject({ storyId, messageId: playerMessage.id, sceneSeq: 1, quote: key.text });
    expect(key.origin).toBe("notes");
    // Dated by the story's own clock, as the scene read when it was noted.
    expect(key.since).toBe("2026-03-03T19:40");
    // About the people it names, and known to everyone who was in the room.
    expect(key.aboutIds).toEqual([personId(t.world, "Walter Brask")]);
    expect(key.knowerIds.sort()).toEqual([personId(t.world, "Sam Calloway"), personId(t.world, "Nine Coins")].sort());
  });

  it("keeps the words a note is also found by, and a change by hand leaves them alone unless it gives new ones", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Walter Brask was a signalman on the railway for thirty years. [asked as: job, Work, railway, trade, the]");

    const note = facts().find((f) => f.text.startsWith("Walter Brask was a signalman"))!;
    // "railway" is already in the note and "the" says nothing, so neither is kept.
    expect(note.foundBy).toEqual(["job", "work", "trade"]);
    expect(texts().some((x) => x.includes("asked as"))).toBe(false);

    const same = { text: note.text, about: note.about, aboutIds: note.aboutIds, knowerIds: note.knowerIds, since: note.since, pinned: false };
    t.world.memory.updateFact(note.id, same);
    expect(t.world.memory.getFact(note.id)!.foundBy).toEqual(["job", "work", "trade"]);
    t.world.memory.updateFact(note.id, { ...same, foundBy: ["career"] });
    expect(t.world.memory.getFact(note.id)!.foundBy).toEqual(["career"]);
  });

  it("marks a note that rests on one person's word, and leaves what the story showed unmarked", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Nine Coins says that Walter Brask owes her forty pounds. The kettle is on the stove.");
    const [claim, shown] = facts();
    expect(claim!.text).toBe("Nine Coins says that Walter Brask owes her forty pounds.");
    expect(claim!.saidById).toBe(personId(t.world, "Nine Coins"));
    expect(shown!.saidById).toBeNull();
    // It is found and handed over like any other note: that she said it is certain.
    await nextScene(storyId, "The yard", "2026-03-04T08:00");
    await nextScene(storyId, "The street", "2026-03-04T12:00");
    await say(storyId, "I wonder what Walter owes.");
    const block = memoryBlock(storyId);
    const line = block.split("\n").find((l) => l.startsWith("- Nine Coins says that Walter Brask owes her forty pounds."))!;
    expect(line).toContain("Nine Coins's word, not something the story has shown.");
    // What the story showed carries no such mark.
    expect(block.split("\n").filter((l) => l.includes("'s word, not something")).length).toBe(1);

    // By hand it can be given to someone else, or to nobody. Left out, it stays.
    const same = { text: claim!.text, about: claim!.about, aboutIds: claim!.aboutIds, knowerIds: claim!.knowerIds, since: claim!.since, pinned: false };
    t.world.memory.updateFact(claim!.id, same);
    expect(t.world.memory.getFact(claim!.id)!.saidById).toBe(personId(t.world, "Nine Coins"));
    t.world.memory.updateFact(claim!.id, { ...same, saidById: null });
    expect(t.world.memory.getFact(claim!.id)!.saidById).toBeNull();
  });

  it("finds a note by those words when a later question uses none of the note's own", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Walter Brask was a signalman on the railway for thirty years. [asked as: job, work, trade, retired]");
    await nextScene(storyId, "The yard", "2026-03-04T08:00");
    await nextScene(storyId, "The back lane", "2026-03-05T08:00");
    await nextScene(storyId, "The corner shop", "2026-03-06T08:00");
    await say(storyId, "What work did the old man do before he retired?");
    expect(memoryBlock(storyId)).toContain("Walter Brask was a signalman on the railway for thirty years.");
  });

  it("keeps no note whose quote is not really in the message, and says why", async () => {
    const storyId = await startStory(t);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-bad-notes" });
    await say(storyId, "The back door has been left unlocked all week.");

    const notes = t.play.getState(t.world, storyId).notes;
    expect(notes.state).toBe("done");
    expect(notes.facts).toEqual([]);
    expect(notes.rejected).toEqual([{ text: "The back door has been left unlocked all week.", reason: "Its quote is not in the message." }]);
    expect(facts()).toEqual([]);
  });

  it("every note on record quotes words that are in the message it points to", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Dawn Reyes owes the corner shop forty pounds. Callum Reyes broke the gate last Friday.");
    await say(storyId, "“The gate,” I say, “was fine on Thursday.” Nine Coins has a sister called Mara.");
    expect(facts().length).toBeGreaterThanOrEqual(3);
    for (const f of facts()) {
      const message = t.world.getMessage(f.source!.messageId!)!;
      expect(containsQuote(message.text, f.source!.quote), f.text).toBe(true);
    }
  });

  it("never holds up or harms the reply when the note-taker fails", async () => {
    const storyId = await startStory(t);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-fails" });
    await say(storyId, "The shed roof leaks over the workbench.");

    const state = t.play.getState(t.world, storyId);
    const reply = state.messages.at(-1)!;
    expect(reply.variant?.status).toBe("done");
    expect(reply.text).toContain("Stand-in narrator");
    expect(state.notes.state).toBe("failed");
    expect(state.notes.failure?.kind).toBe("unreachable");

    // Fix the note-taker and try again: the notes arrive, and the reply was never touched.
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "" });
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const after = t.play.getState(t.world, storyId);
    expect(after.notes.state).toBe("done");
    expect(after.notes.facts.map((f) => f.text)).toEqual(["The shed roof leaks over the workbench."]);
    expect(after.messages.at(-1)!.text).toBe(reply.text);
  });

  it("says so in plain words when the note-taker's answer can't be read", async () => {
    const storyId = await startStory(t);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-unreadable-notes" });
    await say(storyId, "The landlord is coming on Saturday morning.");
    const notes = t.play.getState(t.world, storyId).notes;
    expect(notes.state).toBe("failed");
    expect(notes.failure?.kind).toBe("unreadable");
    expect(notes.failure?.title).toBe("The note-taker's answer couldn't be read");
    expect(facts()).toEqual([]);
  });

  it("keeps a reply's other notes when one of them was written malformed, and says one was left out", async () => {
    const storyId = await startStory(t);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-one-bad-note" });
    await say(storyId, "The landlord is coming on Saturday morning.");
    const notes = t.play.getState(t.world, storyId).notes;
    expect(notes.state).toBe("done");
    expect(notes.failure).toBeNull();
    expect(facts().map((f) => f.text)).toEqual(["The landlord is coming on Saturday morning."]);
    expect(notes.rejected).toEqual([{ text: "One item of the answer", reason: "It could not be read as it was written, and was left out. The rest was kept." }]);
  });

  it("a failed second try does not lose the notes of the first", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The boiler was serviced in January.");
    expect(texts()).toEqual(["The boiler was serviced in January."]);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-fails" });
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(t.play.getState(t.world, storyId).notes.state).toBe("failed");
    expect(texts()).toEqual(["The boiler was serviced in January."]);
  });

  it("does nothing at all when the note-taker is switched off", async () => {
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: false });
    const storyId = await startStory(t);
    await say(storyId, "The spare room is being painted green.");
    expect(t.play.getState(t.world, storyId).notes.state).toBe("off");
    expect(facts()).toEqual([]);
  });

  it("never shows the player's private note to the note-taker", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I lock the front door behind me.", "ZEBRA-PRIVATE make her suspicious");
    expect(texts().join(" ")).not.toContain("ZEBRA");
  });
});

describe("notes follow the story when it changes", () => {
  it("Undo takes back the notes of the exchange it takes back", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The neighbours' terrier is called Biscuit.");
    await say(storyId, "Biscuit has been missing since Monday night.");
    expect(texts()).toEqual(["The neighbours' terrier is called Biscuit.", "Biscuit has been missing since Monday night."]);

    t.play.undo(t.world, storyId);
    expect(texts()).toEqual(["The neighbours' terrier is called Biscuit."]);
    // Nothing was destroyed: the note is still stored, it just no longer counts.
    const all = t.world.memory.listFacts({ includeDead: true });
    expect(all.map((f) => [f.text, f.live])).toEqual([
      ["The neighbours' terrier is called Biscuit.", true],
      ["Biscuit has been missing since Monday night.", false],
    ]);
    expect(t.play.getState(t.world, storyId).notes.facts.map((f) => f.text)).toEqual(["The neighbours' terrier is called Biscuit."]);
  });

  it("each version of a reply keeps its own notes, and switching versions switches them", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The cellar floods every spring.");
    const firstRun = t.play.getState(t.world, storyId).notes.facts.map((f) => f.id);
    expect(firstRun).toHaveLength(1);

    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const secondRun = t.play.getState(t.world, storyId).notes.facts.map((f) => f.id);
    expect(secondRun).toHaveLength(1);
    expect(secondRun).not.toEqual(firstRun);
    // Only the version on show counts.
    expect(facts().map((f) => f.id)).toEqual(secondRun);

    const last = t.play.getState(t.world, storyId).messages.at(-1)!;
    t.play.chooseVariant(t.world, storyId, last.id, 0);
    await t.play.settled(t.world, storyId);
    // Back on the first version: its own notes count again, and none were taken twice.
    expect(facts().map((f) => f.id)).toEqual(firstRun);
    expect(t.world.memory.listFacts({ includeDead: true })).toHaveLength(2);
  });

  it("takes the notes again when the player rewrites their message, and keeps what was fixed by hand", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The van is parked on Mill Lane. The keys are in the bread bin.");
    const [van, keys] = facts();
    t.world.memory.updateFact(keys!.id, {
      text: "The van keys are kept in the bread bin in the kitchen.",
      about: [],
      aboutIds: [],
      knowerIds: keys!.knowerIds,
      since: keys!.since,
      pinned: false,
    });

    const player = t.play.getState(t.world, storyId).messages.find((m) => m.role === "player")!;
    t.play.editMessage(t.world, storyId, player.id, "The van is parked behind the church. The keys are in the bread bin.");
    await t.play.settled(t.world, storyId);

    const now = texts();
    expect(now).toContain("The van is parked behind the church.");
    expect(now).not.toContain(van!.text);
    // The note changed by hand was carried over, and not written a second time.
    expect(now).toContain("The van keys are kept in the bread bin in the kitchen.");
    expect(now).not.toContain("The keys are in the bread bin.");
    expect(facts().find((f) => f.id === keys!.id)?.edited).toBe(true);
  });

  it("ends a fact when the story shows it is no longer true, and never rewrites it", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The front gate is broken.");
    t.play.updateScene(t.world, storyId, { place: "The kitchen at home", storyTime: "2026-03-05T09:00", weather: "" });
    await say(storyId, "It is no longer true that the front gate is broken.");

    const gate = facts().find((f) => f.text === "The front gate is broken.")!;
    expect(gate.ended).toMatchObject({ until: "2026-03-05T09:00", origin: "notes" });
    expect(gate.text).toBe("The front gate is broken.");
    expect(t.play.getState(t.world, storyId).notes.ended.map((f) => f.id)).toEqual([gate.id]);

    // Undo the exchange that ended it, and it is true again.
    t.play.undo(t.world, storyId);
    expect(facts().find((f) => f.id === gate.id)?.ended).toBeNull();
  });

  it("records who finds out later, and takes that back with Undo too", async () => {
    const storyId = await startStory(t, []);
    await say(storyId, "The spare key is under the blue flowerpot.");
    const key = facts()[0]!;
    const walter = personId(t.world, "Walter Brask");
    expect(key.knowerIds).toEqual([personId(t.world, "Sam Calloway")]);

    await say(storyId, "Walter Brask finds out that the spare key is under the blue flowerpot.");
    expect(facts().find((f) => f.id === key.id)?.knowerIds).toContain(walter);
    // It was not written down a second time.
    expect(facts()).toHaveLength(1);

    t.play.undo(t.world, storyId);
    expect(facts().find((f) => f.id === key.id)?.knowerIds).not.toContain(walter);
  });
});

describe("what you do by hand", () => {
  it("lets you remove a note and bring it back, without deleting anything", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The attic hatch is painted shut.");
    const f = facts()[0]!;
    t.world.memory.removeFact(f.id);
    expect(facts()).toEqual([]);
    expect(t.world.memory.listFacts({ includeRemoved: true }).map((x) => x.removed)).toEqual([true]);
    t.world.memory.restoreFact(f.id);
    expect(texts()).toEqual(["The attic hatch is painted shut."]);
  });

  it("keeps the note-taker's own words beside a note you change", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The clock in the hall runs ten minutes fast.");
    const f = facts()[0]!;
    t.world.memory.updateFact(f.id, { text: "The hall clock runs ten minutes fast.", about: ["The hall"], aboutIds: [], knowerIds: [], since: "", pinned: true });
    const after = t.world.memory.getFact(f.id)!;
    expect(after).toMatchObject({ text: "The hall clock runs ten minutes fast.", edited: true, pinned: true, about: ["The hall"] });
    // Where it came from is untouched: the quote is still the words in the message.
    expect(after.source?.quote).toBe("The clock in the hall runs ten minutes fast.");
    const original = t.world.db.get<{ original_text: string }>("SELECT original_text FROM facts WHERE id = ?", f.id);
    expect(original?.original_text).toBe("The clock in the hall runs ten minutes fast.");
  });

  it("lets you mark a note as no longer true and change your mind", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The car is at the garage.");
    const f = facts()[0]!;
    t.world.memory.endFact({ factId: f.id, runId: null, messageId: null, until: "Friday", reason: "Collected", quote: "", origin: "player" });
    expect(t.world.memory.getFact(f.id)?.ended).toMatchObject({ until: "Friday", reason: "Collected", origin: "player" });
    t.world.memory.reopenFact(f.id);
    expect(t.world.memory.getFact(f.id)?.ended).toBeNull();
  });
});

describe("finished scenes", () => {
  it("writes an account when a scene ends, and sends older scenes by their account", async () => {
    const storyId = await startStory(t);
    await say(storyId, "PINEAPPLE is the word on the note in the kitchen drawer.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    await say(storyId, "I walk to the end of the row.");

    const notes = t.world.memory.listSceneNotes(storyId);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ sceneSeq: 1, status: "ready", edited: false });
    expect(notes[0]!.text).toContain("PINEAPPLE");

    // One scene back is still sent word for word.
    let prompt = lastPrompt(storyId);
    expect(prompt).not.toContain('" told="in short">');
    expect(prompt).toContain("PINEAPPLE is the word on the note in the kitchen drawer.");

    await nextScene(storyId, "Hollin's corner shop", "2026-03-04T12:00");
    await say(storyId, "I buy a newspaper.");
    prompt = lastPrompt(storyId);
    // Two scenes back: the account stands in, and the scene's own messages are gone.
    expect(prompt).toContain('<scene number="1" told="in short">Place: The kitchen at home.');
    expect(prompt).toContain("(Stand-in account: scripted text, no AI.)");
    expect(prompt).not.toContain("Stand-in narrator: scripted text, no AI.)\n\nThe kitchen at home");
    expect(prompt).toContain('<scene number="2">');
    expect(prompt).toContain("I walk to the end of the row.");
  });

  it("follows the setting for how many scenes are sent in full", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First scene words.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    await say(storyId, "Second scene words.");

    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    await say(storyId, "More in the second scene.");
    expect(lastPrompt(storyId)).toContain('<scene number="1" told="in short">');

    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "all" });
    await say(storyId, "Still the second scene.");
    expect(lastPrompt(storyId)).not.toContain('" told="in short">');
  });

  it("sends a scene in full for as long as it has no account, so nothing is lost", async () => {
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: false });
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t);
    await say(storyId, "MARMALADE is what the jar on the sill is labelled.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    await say(storyId, "I look back at the house.");
    const prompt = lastPrompt(storyId);
    expect(prompt).not.toContain('" told="in short">');
    expect(prompt).toContain("MARMALADE is what the jar on the sill is labelled.");
    expect(t.play.getState(t.world, storyId).notes.scenesWaiting).toBe(1);

    // Switch the note-taker on and ask again: the missing account is written.
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: true });
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(t.play.getState(t.world, storyId).notes.scenesWaiting).toBe(0);
    await say(storyId, "I keep walking.");
    expect(lastPrompt(storyId)).toContain('<scene number="1" told="in short">');
  });

  it("drops the account when the scene is reopened with Undo", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Something happens in the kitchen.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    expect(t.world.memory.listSceneNotes(storyId)).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect(t.world.memory.listSceneNotes(storyId)).toEqual([]);
    expect(t.world.memory.sceneNoteText(t.play.getState(t.world, storyId).scene.id)).toBeUndefined();
  });

  it("uses the account you rewrote by hand", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t);
    await say(storyId, "Something happens in the kitchen.");
    const first = t.play.getState(t.world, storyId).scene.id;
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    t.world.memory.setSceneNote(first, "Sam came home late and found the back door open.", { runId: null, edited: true });
    await say(storyId, "I look around.");
    expect(lastPrompt(storyId)).toContain("Sam came home late and found the back door open.");
    expect(t.world.memory.listSceneNotes(storyId)[0]).toMatchObject({ edited: true, status: "ready" });
  });
});

describe("what the narrator is reminded of", () => {
  it("brings back a fact from a scene that is no longer sent in full, when it bears on what was just said", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t);
    await say(storyId, "The combination of the shed padlock is 4471.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    t.world.memory.setSceneNote(t.play.getState(t.world, storyId).scenes[0]!.id, "Sam and Nine Coins talked in the kitchen.", {
      runId: null,
      edited: true,
    });
    await say(storyId, "I try to remember the padlock on the shed.");

    const prompt = lastPrompt(storyId);
    // The scene's own words are gone from the prompt...
    expect(prompt.replace(/<memory>[\s\S]*?<\/memory>/, "")).not.toContain("4471");
    // ...but memory puts the fact in front of the narrator, with its date and who knows it.
    const memory = memoryBlock(storyId);
    expect(memory).toContain("- The combination of the shed padlock is 4471. (Since Tuesday 3 March 2026, 7:40 pm. Everyone here knows this.)");
  });

  it("does not repeat a fact whose own message the narrator is about to reread", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The padlock on the shed is rusted.");
    await say(storyId, "I look at the padlock on the shed again.");
    expect(memoryBlock(storyId)).toBe("");
  });

  it("always includes what you pinned", async () => {
    const storyId = await startStory(t);
    t.world.memory.addFact({
      storyId: null,
      sceneId: null,
      runId: null,
      messageId: null,
      text: "Tallow Row has no street lights.",
      about: ["Tallow Row"],
      aboutIds: [],
      knowerIds: [],
      quote: "",
      since: "",
      origin: "player",
      pinned: true,
    });
    await say(storyId, "I make a sandwich.");
    expect(memoryBlock(storyId)).toContain("- Tallow Row has no street lights. (Nobody here knows this.)");
  });

  it("says which of the people present know a fact", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t, []);
    await say(storyId, "The savings tin is hidden behind the boiler.");
    // Nine Coins was not there when it was said. She is in the next scene.
    await nextScene(storyId, "The kitchen at home", "2026-03-04T08:00", ["Nine Coins"]);
    await say(storyId, "I think about the savings tin.");
    expect(memoryBlock(storyId)).toContain("The savings tin is hidden behind the boiler. (Since Tuesday 3 March 2026, 7:40 pm. Here, only Sam Calloway knows this.)");
  });

  it("leaves out what is no longer true and what you removed", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t);
    await say(storyId, "The garden gate is broken. The garden hose is split.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    const [gate, hose] = facts();
    t.world.memory.endFact({ factId: gate!.id, runId: null, messageId: null, until: "", reason: "", quote: "", origin: "player" });
    t.world.memory.removeFact(hose!.id);
    await say(storyId, "I look at the garden gate and the garden hose.");
    expect(memoryBlock(storyId)).toBe("");
  });

  it("carries a fact into another story of the same world only through someone who knows it", async () => {
    const first = await startStory(t, ["Walter Brask"]);
    await say(first, "The allotment shed burned down last night.");

    const second = t.play.createStory(t.world, {
      title: "Another night",
      playerId: personId(t.world, "Sam Calloway"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-10T10:00", weather: "" },
      castIds: [personId(t.world, "Dawn Reyes")],
      opening: "",
    });
    await t.play.settled(t.world, second);
    await say(second, "I ask about the allotment shed.");
    // Sam is in both stories and knows it, so it can come up.
    // It says "last night" and is read a week later, so it comes with the day it was written.
    expect(memoryBlock(second)).toContain(
      'The allotment shed burned down last night. (Written on Tuesday 3 March 2026: its words that count from a day, such as "tomorrow" or "last week", count from that day. Since Tuesday 3 March 2026, 7:40 pm. From another story in this world, "A quiet night". Here, only Sam Calloway knows this.)',
    );

    const third = t.play.createStory(t.world, {
      title: "Callum's morning",
      playerId: personId(t.world, "Callum Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-10T10:00", weather: "" },
      castIds: [personId(t.world, "Dawn Reyes")],
      opening: "",
    });
    await t.play.settled(t.world, third);
    await say(third, "I ask about the allotment shed.");
    // Nobody here was there, so the narrator is not told.
    expect(memoryBlock(third)).not.toContain("allotment shed burned down");
  });

  it("hands a note that says 'last night' over with the day it was written, once that day has passed", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t);
    await say(storyId, "The allotment shed burned down last night.");
    await say(storyId, "The blue van belongs to Callum Reyes.");

    // Later the same day, "last night" still means what it meant.
    await nextScene(storyId, "The end of the row", "2026-03-03T22:00");
    await say(storyId, "I think about the allotment shed and the blue van.");
    expect(memoryBlock(storyId)).toContain("The allotment shed burned down last night. (Since");
    expect(memoryBlock(storyId)).not.toContain("Written on");

    // A week on it would be read as the night before today, so the day it counts from is said.
    await nextScene(storyId, "The end of the row", "2026-03-10T08:00");
    await say(storyId, "I think about the allotment shed and the blue van.");
    const block = memoryBlock(storyId);
    expect(block).toContain('The allotment shed burned down last night. (Written on Tuesday 3 March 2026: its words that count from a day, such as "tomorrow" or "last week", count from that day. Since');
    // A note with no such words is handed over as it always was.
    expect(block).toMatch(/The blue van belongs to Callum Reyes\. \((?!Written on)/);
  });

  it("does not tell a story set earlier about something that happens later", async () => {
    const first = await startStory(t, ["Walter Brask"]);
    await say(first, "The allotment shed burned down last night.");
    const earlier = t.play.createStory(t.world, {
      title: "The week before",
      playerId: personId(t.world, "Sam Calloway"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-02-20T10:00", weather: "" },
      castIds: [],
      opening: "",
    });
    await t.play.settled(t.world, earlier);
    await say(earlier, "I ask about the allotment shed.");
    expect(memoryBlock(earlier)).toBe("");
  });

  it("saves the memory it sent with the reply, so 'what the narrator saw' stays true later", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), fullScenes: "current" });
    const storyId = await startStory(t);
    await say(storyId, "The blue van belongs to Callum Reyes.");
    await nextScene(storyId, "The end of the row", "2026-03-04T08:00");
    await say(storyId, "I see the blue van.");
    const before = memoryBlock(storyId);
    expect(before).toContain("The blue van belongs to Callum Reyes.");
    // Remove the fact afterwards: the record of what was sent does not change.
    t.world.memory.removeFact(facts().find((f) => f.text.startsWith("The blue van"))!.id);
    expect(memoryBlock(storyId)).toBe(before);
  });
});

describe("a world as one file", () => {
  it("backs up a world and restores it as a new one, memory and all", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The well in the yard is forty feet deep.");
    const backup = t.worlds.backup(t.world.id)!;
    expect(backup.name).toMatch(/^tallow-row-[0-9a-f]+-\d{4}-\d{2}-\d{2}\.cerberus$/);

    const restored = t.worlds.restore(backup.bytes);
    expect(restored.id).not.toBe(t.world.id);
    expect(restored.getMeta("id")).toBe(restored.id);
    expect(restored.listStories().map((s) => s.title)).toEqual(["A quiet night"]);
    expect(restored.memory.listFacts().map((f) => f.text)).toEqual(["The well in the yard is forty feet deep."]);
    // The original is untouched and still playable.
    await say(storyId, "I drop a stone down the well.");
    expect(texts()).toHaveLength(2);
    expect(restored.memory.listFacts()).toHaveLength(1);
  });

  it("opens a world saved by the first memory build, and plays on in it", async () => {
    const storyId = await startStory(t);
    await say(storyId, "The well in the yard is forty feet deep.");
    const backup = t.worlds.backup(t.world.id)!;

    // That build knew the first two upgrades. Worlds it saved are on a real disk.
    const file = join(t.dir, "older.db");
    writeFileSync(file, unwrapBackup(backup.bytes));
    asWrittenBy(file, 2);
    const look = new DatabaseSync(file);
    const noteColumns = (look.prepare('PRAGMA table_info("facts")').all() as unknown as { name: string }[]).map((c) => c.name);
    const tables = (look.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as unknown as { name: string }[]).map((x) => x.name);
    look.close();
    expect(noteColumns).not.toContain("found_by");
    expect(tables).not.toContain("entries");

    const restored = t.worlds.restore(readFileSync(file));
    const [fact] = restored.memory.listFacts();
    expect(fact!.text).toBe("The well in the yard is forty feet deep.");
    expect(fact!.foundBy).toEqual([]);
    // The upgraded world takes the new words like any other.
    const { text, about, aboutIds, knowerIds, since, pinned } = fact!;
    restored.memory.updateFact(fact!.id, { text, about, aboutIds, knowerIds, since, pinned, foundBy: ["depth", "water"] });
    expect(restored.memory.listFacts()[0]!.foundBy).toEqual(["depth", "water"]);
    // And the story in it carries on, notes and all.
    const story = restored.listStories()[0]!;
    t.play.send(restored, story.id, { text: "The bucket on the well is new.", note: "" });
    await t.play.settled(restored, story.id);
    expect(restored.memory.listFacts().map((f) => f.text)).toContain("The bucket on the well is new.");
  });

  it("refuses a file that is not a world", () => {
    expect(() => t.worlds.restore(new TextEncoder().encode("just some text, not a world at all".repeat(10)))).toThrow(
      /not a Cerberus world backup/,
    );
    expect(t.worlds.ids()).toEqual([t.world.id]);
  });
});

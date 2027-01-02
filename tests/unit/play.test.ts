import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StreamEvent } from "../../src/shared/types.ts";
import { UserError } from "../../src/server/play.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
});
afterEach(() => t.cleanup());

const narratorMessages = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator");

describe("playing a story", () => {
  it("opens with a reply from the narrator and nothing to undo", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const state = t.play.getState(t.world, storyId);
    expect(state.messages.map((m) => m.role)).toEqual(["event", "narrator"]);
    expect(state.messages[1]!.text).toContain("Stand-in narrator");
    expect(state.messages[1]!.variant?.status).toBe("done");
    expect(state.canUndo).toBe(false);
    expect(state.live).toBeNull();
    expect(state.cast.map((c) => c.personId)).toEqual([personId(t.world, "Sam Calloway"), personId(t.world, "Sarah")]);
  });

  it("sends the player's message and saves the reply with its numbers", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "  I hang up my coat.  ", note: "" });
    expect(t.play.getState(t.world, storyId).live).not.toBeNull();
    await t.play.settled(t.world, storyId);
    const state = t.play.getState(t.world, storyId);
    expect(state.messages.map((m) => m.role)).toEqual(["event", "narrator", "player", "narrator"]);
    expect(state.messages[2]!.text).toBe("I hang up my coat.");
    const v = state.messages[3]!.variant!;
    expect(v.status).toBe("done");
    expect(v.connectionName).toBe("Stand-in");
    expect(v.model).toBe("stand-in");
    expect(v.usage!.outputTokens).toBeGreaterThan(0);
    expect(v.timing!.totalMs).toBeGreaterThanOrEqual(0);
    expect(state.canUndo).toBe(true);
  });

  it("refuses an empty send, and a second send while the narrator is writing", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-slow" });
    expect(() => t.play.send(t.world, storyId, { text: "   ", note: "" })).toThrow(UserError);
    t.play.send(t.world, storyId, { text: "First.", note: "" });
    expect(() => t.play.send(t.world, storyId, { text: "Second.", note: "" })).toThrow(/still writing/);
    t.play.stop(t.world, storyId);
    await t.play.settled(t.world, storyId);
  });

  it("streams the reply to anyone listening, including someone who joins late", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const early: StreamEvent[] = [];
    const stopEarly = t.play.subscribe(t.world, storyId, (e) => early.push(e));
    expect(early).toEqual([{ type: "idle" }]);
    t.play.send(t.world, storyId, { text: "Hello.", note: "" });
    const late: StreamEvent[] = [];
    const stopLate = t.play.subscribe(t.world, storyId, (e) => late.push(e));
    await t.play.settled(t.world, storyId);
    stopEarly();
    stopLate();

    expect(early[1]).toMatchObject({ type: "start" });
    // The reply ends first; word that its notes are ready follows by itself.
    expect(early.at(-2)).toEqual({ type: "end", ok: true });
    expect(early.at(-1)).toEqual({ type: "notes" });
    const saved = narratorMessages(storyId).at(-1)!.text;
    const streamed = early.filter((e) => e.type === "delta").map((e) => e.text).join("");
    expect(streamed).toBe(saved);
    // The late listener is first told what has been written so far, then the rest.
    const first = late[0]!;
    expect(first.type).toBe("start");
    const lateText = (first.type === "start" ? first.text : "") + late.filter((e) => e.type === "delta").map((e) => e.text).join("");
    expect(lateText).toBe(saved);
  });

  it("keeps every version of a reply and lets the player move between them", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "Hello.", note: "" });
    await t.play.settled(t.world, storyId);
    const first = narratorMessages(storyId).at(-1)!;
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const second = narratorMessages(storyId).at(-1)!;
    expect(second.id).toBe(first.id);
    expect(second.variantCount).toBe(2);
    expect(second.variantIndex).toBe(1);
    expect(second.text).not.toBe(first.text);

    t.play.chooseVariant(t.world, storyId, first.id, 0);
    const back = narratorMessages(storyId).at(-1)!;
    expect(back.variantIndex).toBe(0);
    expect(back.text).toBe(first.text);
    expect(() => t.play.chooseVariant(t.world, storyId, first.id, 7)).toThrow(/doesn't exist/);
  });

  it("shows a story without reading the prompt saved with each reply", async () => {
    // The prompt saved with a reply is tens of thousands of letters, and a story is asked for several times a turn.
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "Hello.", note: "" });
    await t.play.settled(t.world, storyId);
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    t.play.send(t.world, storyId, { text: "This one is taken back.", note: "" });
    await t.play.settled(t.world, storyId);
    t.play.undo(t.world, storyId);

    const saved = t.world.db.things<{ prompt: string | null }>("Variant");
    expect(saved.filter((v) => (v.prompt ?? "").length > 1000).length).toBeGreaterThanOrEqual(3);
    const one = vi.spyOn(t.world, "listVariants");
    const narrated = narratorMessages(storyId);
    expect(one).not.toHaveBeenCalled();
    one.mockRestore();
    // Every version is still counted, and the one that is showing is the one told about.
    expect(narrated.map((m) => [m.variantCount, m.variantIndex])).toEqual([
      [1, 0],
      [2, 1],
    ]);
    for (const m of narrated) {
      const whole = t.world.listVariants(m.id);
      expect(m.variant).toMatchObject({ id: whole[m.variantIndex]!.id, status: "done", model: whole[m.variantIndex]!.model });
      expect(m.text).toBe(whole[m.variantIndex]!.text);
    }
    // What is listed holds neither the words nor the prompt, and nothing of the reply that was undone.
    const listed = t.world.storyVariants(storyId);
    expect([...listed.keys()].sort()).toEqual(narrated.map((m) => m.id).sort());
    for (const versions of listed.values()) {
      for (const v of versions) expect(Object.keys(v).sort()).toEqual(["connection_name", "cost_usd", "edited", "failure", "id", "message_id", "model", "status", "stop_reason", "timing", "usage"]);
    }
    // The prompt can still be read, one reply at a time, where it is asked for.
    const last = narrated.at(-1)!;
    expect(t.play.promptView(t.world, storyId, last.id, last.variant!.id).system.length).toBeGreaterThan(0);
  });

  it("only lets the latest reply change version", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const opening = narratorMessages(storyId)[0]!;
    t.play.send(t.world, storyId, { text: "Hello.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(() => t.play.chooseVariant(t.world, storyId, opening.id, 0)).toThrow(/Only the latest reply/);
  });

  it("keeps the narrator's original when a reply is edited", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const before = narratorMessages(storyId)[0]!;
    t.play.editMessage(t.world, storyId, before.id, "The kitchen is warm.\n\n[Sarah] \"You're late.\"");
    const after = narratorMessages(storyId)[0]!;
    expect(after.text).toContain("The kitchen is warm.");
    expect(after.variantCount).toBe(2);
    expect(after.variant?.edited).toBe(true);
    t.play.chooseVariant(t.world, storyId, before.id, 0);
    expect(narratorMessages(storyId)[0]!.text).toBe(before.text);
    // An edited version was never sent to an AI, so there is no prompt to show.
    expect(() => t.play.promptView(t.world, storyId, before.id, after.variant!.id)).toThrow(/by hand/);
  });

  it("edits the player's own message in place", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I sit.", note: "" });
    await t.play.settled(t.world, storyId);
    const mine = t.play.getState(t.world, storyId).messages.find((m) => m.role === "player")!;
    t.play.editMessage(t.world, storyId, mine.id, "I stay standing.");
    expect(t.play.getState(t.world, storyId).messages.find((m) => m.role === "player")!.text).toBe("I stay standing.");
    expect(() => t.play.editMessage(t.world, storyId, mine.id, "  ")).toThrow(/can't be empty/);
  });
});

describe("undo", () => {
  it("takes back the whole last exchange and hands the player their words back", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I ask about the dog.", note: "slowly" });
    await t.play.settled(t.world, storyId);
    const restored = t.play.undo(t.world, storyId);
    expect(restored).toEqual({ text: "I ask about the dog.", note: "slowly", took: "I ask about the dog." });
    const state = t.play.getState(t.world, storyId);
    expect(state.messages.map((m) => m.role)).toEqual(["event", "narrator"]);
    expect(state.canUndo).toBe(false);
    expect(() => t.play.undo(t.world, storyId)).toThrow(/nothing to undo/);
  });

  it("takes back things done since the last reply before it takes back the reply", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    t.play.setCast(t.world, storyId, { personId: brask, present: true, state: "Out of breath" });
    t.play.rollDice(t.world, storyId, { label: "", sides: 6, bonus: 0 });
    expect(t.play.getState(t.world, storyId).cast.some((c) => c.personId === brask && c.present)).toBe(true);
    expect(t.play.getState(t.world, storyId).canUndo).toBe(true);
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    const state = t.play.getState(t.world, storyId);
    expect(state.cast.some((c) => c.personId === brask)).toBe(false);
    expect(state.messages.map((m) => m.role)).toEqual(["event", "narrator"]);
    expect(state.canUndo).toBe(false);
  });

  it("puts a person back as they were when the exchange that moved them is undone", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const sarah = personId(t.world, "Sarah");
    t.play.setCast(t.world, storyId, { personId: sarah, present: true, state: "Cheerful, cooking" });
    t.play.setCast(t.world, storyId, { personId: sarah, present: false, state: "Cheerful, cooking" });
    t.play.send(t.world, storyId, { text: "I wait for her to go.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(t.play.getState(t.world, storyId).cast.find((c) => c.personId === sarah)?.present).toBe(false);
    t.play.undo(t.world, storyId);
    const back = t.play.getState(t.world, storyId).cast.find((c) => c.personId === sarah);
    expect(back).toEqual({ personId: sarah, present: true, state: "Cheerful, cooking" });
  });

  it("undoes the end of a scene", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.play.endScene(t.world, storyId, {
      scene: { place: "The end of the row", storyTime: "2026-03-04T08:10", weather: "Clear, cold" },
      castIds: [personId(t.world, "Walter Brask")],
    });
    let state = t.play.getState(t.world, storyId);
    expect(state.scenes).toHaveLength(2);
    expect(state.scene.place).toBe("The end of the row");
    expect(state.scenes[0]!.status).toBe("ended");
    t.play.undo(t.world, storyId);
    state = t.play.getState(t.world, storyId);
    expect(state.scenes).toHaveLength(1);
    expect(state.scene.place).toBe("The kitchen at home");
    expect(state.scene.status).toBe("open");
  });

  it("takes back things done since the last reply one at a time, newest first", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    t.play.rollDice(t.world, storyId, { label: "Listening", sides: 20, bonus: 0 });
    t.play.setCast(t.world, storyId, { personId: brask, present: true, state: "" });
    const kinds = (): (string | null)[] =>
      t.play
        .getState(t.world, storyId)
        .messages.filter((m) => m.role === "event")
        .map((m) => m.kind);
    expect(kinds()).toEqual(["scene", "dice", "cast"]);
    t.play.undo(t.world, storyId);
    expect(kinds()).toEqual(["scene", "dice"]);
    expect(t.play.getState(t.world, storyId).cast.some((c) => c.personId === brask)).toBe(false);
    t.play.undo(t.world, storyId);
    expect(kinds()).toEqual(["scene"]);
    expect(() => t.play.undo(t.world, storyId)).toThrow(/nothing to undo/);
  });

  it("won't rewrite a reply from a scene that has ended, until the scene change is undone", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const opening = narratorMessages(storyId)[0]!;
    expect(t.play.getState(t.world, storyId).canRewrite).toBe(true);
    t.play.endScene(t.world, storyId, {
      scene: { place: "The end of the row", storyTime: "2026-03-04T08:10", weather: "Clear, cold" },
      castIds: [],
    });
    const state = t.play.getState(t.world, storyId);
    expect(state.lastNarratorId).toBe(opening.id);
    expect(state.canRewrite).toBe(false);
    expect(() => t.play.regenerate(t.world, storyId)).toThrow(/scene that has ended/);
    expect(() => t.play.chooseVariant(t.world, storyId, opening.id, 0)).toThrow(/scene that has ended/);
    // Fixing a word by hand is still fine.
    t.play.editMessage(t.world, storyId, opening.id, "The kettle clicks off.");

    t.play.undo(t.world, storyId);
    expect(t.play.getState(t.world, storyId).canRewrite).toBe(true);
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(narratorMessages(storyId)[0]!.variantCount).toBe(3);
  });
});

describe("people the narrator brings in", () => {
  it("adds someone to the scene when the narrator has them speak, and removes them again with the reply", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    const opening = narratorMessages(storyId)[0]!;
    t.play.editMessage(t.world, storyId, opening.id, 'A knock.\n\n[Walter Brask] "Seen my dog?"');
    let state = t.play.getState(t.world, storyId);
    expect(state.cast.find((c) => c.personId === brask)?.present).toBe(true);
    // It is bookkeeping, so it is not shown as a line in the story.
    expect(state.messages.filter((m) => m.kind === "cast")).toHaveLength(0);
    t.play.chooseVariant(t.world, storyId, opening.id, 0);
    state = t.play.getState(t.world, storyId);
    expect(state.cast.some((c) => c.personId === brask)).toBe(false);
  });
});

describe("when the AI fails", () => {
  const cases: [model: string, kind: string][] = [
    ["stand-in-fails", "unreachable"],
    ["stand-in-refuses", "refusal"],
    ["stand-in-empty", "empty"],
  ];
  for (const [model, kind] of cases) {
    it(`says so in plain words (${kind}) and keeps the player's message`, async () => {
      t.connect({});
      const storyId = await startStory(t);
      t.app.setNarrator({ ...t.app.getNarrator(), model });
      t.play.send(t.world, storyId, { text: "I knock on the wall.", note: "" });
      await t.play.settled(t.world, storyId);
      const state = t.play.getState(t.world, storyId);
      const last = state.messages.at(-1)!;
      expect(last.variant?.status).toBe("failed");
      expect(last.variant?.failure?.kind).toBe(kind);
      expect(last.variant?.failure?.tryThis.length).toBeGreaterThan(0);
      expect(state.messages.at(-2)!.text).toBe("I knock on the wall.");
      // Trying again with a working AI writes a new version of the same reply.
      t.app.setNarrator({ ...t.app.getNarrator(), model: "" });
      t.play.regenerate(t.world, storyId);
      await t.play.settled(t.world, storyId);
      const fixed = t.play.getState(t.world, storyId).messages.at(-1)!;
      expect(fixed.id).toBe(last.id);
      expect(fixed.variant?.status).toBe("done");
      expect(fixed.variantCount).toBe(2);
    });
  }

  it("keeps a reply that was cut short, with a note that it was", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-cut-off" });
    t.play.send(t.world, storyId, { text: "Go on.", note: "" });
    await t.play.settled(t.world, storyId);
    const last = t.play.getState(t.world, storyId).messages.at(-1)!;
    expect(last.variant?.status).toBe("done");
    expect(last.variant?.failure?.kind).toBe("cut_off");
    expect(last.text.length).toBeGreaterThan(0);
  });

  it("explains that no AI is connected when none is", async () => {
    const storyId = await startStory(t);
    const last = t.play.getState(t.world, storyId).messages.at(-1)!;
    expect(last.variant?.failure?.kind).toBe("no_connection");
  });

  it("keeps what was written when the player presses Stop", async () => {
    process.env.CERBERUS_STANDIN_DELAY_MS = "5";
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "Tell me everything.", note: "" });
    await new Promise<void>((resolve) => {
      const stop = t.play.subscribe(t.world, storyId, (e) => {
        if (e.type === "delta") {
          stop();
          resolve();
        }
      });
    });
    t.play.stop(t.world, storyId);
    await t.play.settled(t.world, storyId);
    process.env.CERBERUS_STANDIN_DELAY_MS = "0";
    const last = t.play.getState(t.world, storyId).messages.at(-1)!;
    expect(last.variant?.status).toBe("stopped");
    expect(last.text.length).toBeGreaterThan(0);
    expect(last.variant?.failure).toBeNull();
  });

  it("marks a reply that was being written when the app closed, instead of leaving it spinning", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-slow" });
    t.play.send(t.world, storyId, { text: "Hello?", note: "" });
    // The app goes away mid-reply: no tidy finish, the world file is simply closed and opened again.
    const variantId = t.play.getState(t.world, storyId).live!.variantId;
    expect(t.world.getVariant(variantId)?.status).toBe("writing");
    const count = t.world.failInterruptedVariants({ kind: "interrupted", title: "x", detail: "", tryThis: [], raw: "" });
    expect(count).toBe(1);
    expect(t.world.getVariant(variantId)?.status).toBe("failed");
    t.play.stop(t.world, storyId);
    await t.play.settled(t.world, storyId);
  });
});

describe("dice", () => {
  it("are rolled by the app, inside the range, and written into the story", async () => {
    t.connect({});
    const storyId = await startStory(t);
    for (let i = 0; i < 40; i++) {
      const roll = t.play.rollDice(t.world, storyId, { label: "Luck", sides: 6, bonus: -1 });
      expect(roll.rolled).toBeGreaterThanOrEqual(1);
      expect(roll.rolled).toBeLessThanOrEqual(6);
      expect(roll.total).toBe(roll.rolled - 1);
    }
    const dice = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
    expect(dice).toHaveLength(40);
    expect(dice[0]!.dice?.sides).toBe(6);
    expect(() => t.play.rollDice(t.world, storyId, { label: "", sides: 1, bonus: 0 })).toThrow(/between 2 and 1000/);
  });
});

describe("saving", () => {
  it("has everything back after the world is closed and opened again", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I look out at the row.", note: "" });
    await t.play.settled(t.world, storyId);
    const before = t.play.getState(t.world, storyId);
    const id = t.world.id;
    t.worlds.closeAll();
    const reopened = t.worlds.get(id)!;
    const after = t.play.getState(reopened, storyId);
    expect(after.messages).toEqual(before.messages);
    expect(after.cast).toEqual(before.cast);
    expect(after.scene).toEqual(before.scene);
  });
});

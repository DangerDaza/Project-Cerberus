import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Prompt } from "../../src/server/ai/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
});
afterEach(() => t.cleanup());

function allText(view: { system: { text: string }[]; messages: { parts: { text: string }[] }[] }): string {
  return [...view.system.map((p) => p.text), ...view.messages.flatMap((m) => m.parts.map((p) => p.text))].join("\n");
}

function promptOfLastReply(storyId: number) {
  const state = t.play.getState(t.world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  return t.play.promptView(t.world, storyId, last.id, last.variant!.id);
}

describe("the narrator's prompt", () => {
  it("is built in the fixed order: rules, world, cast, everyone else, story, this reply", async () => {
    const storyId = await startStory(t);
    const view = promptOfLastReply(storyId);
    expect(view.system.map((p) => p.label)).toEqual(["The narrator's rules", "The world", "The cast", "Other people"]);
    expect(view.messages).toHaveLength(1);
    expect(view.messages[0]!.role).toBe("user");
    expect(view.messages[0]!.parts.map((p) => p.label)).toEqual(["Scene 1", "Opening", "For this reply only"]);
    expect(view.messages[0]!.parts[0]!.text).toContain("Place: The kitchen at home.");
    expect(view.messages[0]!.parts[0]!.text).toContain("Time: Tuesday 3 March 2026, 7:40 pm.");
    expect(view.messages[0]!.parts[0]!.text).toContain("Present: Sam Calloway (the player), Sarah.");
  });

  it("marks the parts that rarely change, and never the instructions for one reply", async () => {
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I hang up my coat.", note: "keep it calm" });
    await t.play.settled(t.world, storyId);
    const view = promptOfLastReply(storyId);
    expect(view.system.map((p) => p.cached)).toEqual([false, true, false, true]);
    const parts = view.messages.flatMap((m) => m.parts);
    const cached = parts.filter((p) => p.cached);
    // Exactly one mark in the story: on the last saved piece, the player's message.
    expect(cached).toHaveLength(1);
    expect(cached[0]!.text).toBe("I hang up my coat.");
    const director = parts.at(-1)!;
    expect(director.label).toBe("For this reply only");
    expect(director.cached).toBe(false);
    expect(director.text).toContain("From the player, privately: keep it calm");
  });

  it("gives every cast member a card, but never writes for the player's character", async () => {
    const storyId = await startStory(t);
    const view = promptOfLastReply(storyId);
    const cast = view.system[2]!.text;
    expect(cast).toContain("## Sam Calloway (the player's character; never write for them)");
    expect(cast).toContain("## Sarah");
    // People outside the story are named after the cast, without their cards.
    expect(cast).not.toContain("## Walter Brask");
    expect(view.system[1]!.text).not.toContain("- Walter Brask");
    expect(view.system[3]!.text).toContain("- Walter Brask");
  });

  it("never sends the player's own private notes about a person", async () => {
    const sarah = t.world.listPeople().find((p) => p.name === "Sarah")!;
    t.world.updatePerson(sarah.id, { ...sarah, privateNotes: "ZEBRA-PRIVATE-NOTE" });
    const storyId = await startStory(t);
    expect(allText(promptOfLastReply(storyId))).not.toContain("ZEBRA-PRIVATE-NOTE");
  });

  it("does not save a private note into the story: the next prompt has no trace of it", async () => {
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I sit down.", note: "ZEBRA-NOTE" });
    await t.play.settled(t.world, storyId);
    t.play.send(t.world, storyId, { text: "I pour the tea.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(allText(promptOfLastReply(storyId))).not.toContain("ZEBRA-NOTE");
  });

  it("tells the narrator about dice, arrivals and a waiting player", async () => {
    const storyId = await startStory(t);
    t.play.rollDice(t.world, storyId, { label: "Listening at the wall", sides: 20, bonus: 2 });
    t.play.setCast(t.world, storyId, { personId: personId(t.world, "Walter Brask"), present: true, state: "" });
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    const text = allText(promptOfLastReply(storyId));
    expect(text).toMatch(/<dice>Listening at the wall: d20 rolled \d+, plus 2, total \d+<\/dice>/);
    expect(text).toContain("<event>Walter Brask joins the scene.</event>");
    expect(text).toContain("The player waits.");
    expect(text).toContain("Present now: Sam Calloway (the player), Sarah, Walter Brask.");
    // Said again after the whole story: whoever speaks is marked, in the cast or not.
    expect(promptOfLastReply(storyId).messages.at(-1)!.parts.at(-1)!.text).toContain("in the cast or not");
    // Someone who joins the story gets their full card from then on.
    expect(promptOfLastReply(storyId).system[2]!.text).toContain("## Walter Brask");
  });

  it("keeps the record of how a scene began, and tells the narrator separately when the clock has moved", async () => {
    const storyId = await startStory(t);
    t.play.updateScene(t.world, storyId, { place: "The kitchen at home", storyTime: "2026-03-03T21:15", weather: "Rain easing" });
    t.play.send(t.world, storyId, { text: "I wash up.", note: "" });
    await t.play.settled(t.world, storyId);
    const view = promptOfLastReply(storyId);
    // The saved story still opens at 7:40, so the cached start of the prompt has not changed.
    expect(view.messages[0]!.parts[0]!.text).toContain("Time: Tuesday 3 March 2026, 7:40 pm.");
    const director = view.messages.at(-1)!.parts.at(-1)!.text;
    expect(director).toContain("Now: Place: The kitchen at home. Time: Tuesday 3 March 2026, 9:15 pm. Weather: Rain easing.");
    // The scene line on the screen shows how it began too.
    expect(t.play.getState(t.world, storyId).messages[0]!.sceneStart?.storyTime).toBe("2026-03-03T19:40");
    expect(t.play.getState(t.world, storyId).scene.storyTime).toBe("2026-03-03T21:15");
  });

  it("shows a note that was sent with no message on the reply it shaped", async () => {
    const storyId = await startStory(t);
    t.play.continueStory(t.world, storyId, { note: "let the silence stretch" });
    await t.play.settled(t.world, storyId);
    const last = t.play.getState(t.world, storyId).messages.at(-1)!;
    expect(last.role).toBe("narrator");
    expect(last.note).toBe("let the silence stretch");
  });

  it("starts with the player's side and never has two turns in a row from the same side", async () => {
    const storyId = await startStory(t);
    for (const text of ["One.", "Two.", "Three."]) {
      t.play.send(t.world, storyId, { text, note: "" });
      await t.play.settled(t.world, storyId);
    }
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    const roles = promptOfLastReply(storyId).messages.map((m) => m.role);
    expect(roles[0]).toBe("user");
    expect(roles.at(-1)).toBe("user");
    roles.forEach((r, i) => {
      if (i > 0) expect(r).not.toBe(roles[i - 1]);
    });
  });
});

// Kept so the type is exercised: a prompt is plain data any connector can read.
const _shape: Prompt = { system: [], messages: [] };
void _shape;

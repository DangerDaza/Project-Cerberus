// Conditions: what a person must and cannot do for now, which one gets to act,
// what the narrator is told, and what happens to them when the story changes
// underneath.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STARTER_CONDITIONS, type Condition, type ConditionCard, type ConditionInput } from "../../src/shared/rules.ts";
import { conditionLines, endCondition, giveCondition, listConditions, standing, standingLines } from "../../src/server/rules/conditions.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

function card(name: string): ConditionCard {
  const c = STARTER_CONDITIONS.find((x) => x.name === name);
  if (!c) throw new Error(`No starter condition called ${name}`);
  return c;
}

function input(name: string, more: Partial<ConditionInput> = {}): ConditionInput {
  return { ...card(name), cause: "", target: "", how: "", strength: 2, seen: "open", ...more };
}

let nextId = 1;
function has(name: string, more: Partial<Condition> = {}): Condition {
  return {
    id: nextId++,
    personId: 1,
    ...card(name),
    cause: "",
    target: "",
    how: "",
    strength: 2,
    seen: "open",
    since: "",
    origin: "player",
    storyId: null,
    ended: null,
    ...more,
  };
}

describe("which condition wins", () => {
  it("lets the body go first, then danger, then drive, then feeling", () => {
    const s = standing([has("Guilty"), has("Vengeful"), has("Frightened"), has("Hurt")]);
    expect(s.acting?.name).toBe("Hurt");
    expect(s.waiting.map((c) => c.name)).toEqual(["Frightened", "Vengeful", "Guilty"]);
  });

  it("gives a tie to the stronger one, then to the one that has waited longest", () => {
    const older = has("Jealous");
    const newer = has("Vengeful");
    expect(standing([newer, older]).acting?.name).toBe("Jealous");
    expect(standing([older, has("Suspicious", { strength: 3 })]).acting?.name).toBe("Suspicious");
  });

  it("lets a person break the order: for her, Vengeful beats Frightened", () => {
    const mine = [has("Frightened"), has("Vengeful")];
    expect(standing(mine).acting?.name).toBe("Frightened");
    expect(standing(mine, [["Vengeful", "Frightened"]]).acting?.name).toBe("Vengeful");
  });

  it("keeps always-on conditions beside the rest, and leaves ended ones out", () => {
    const s = standing([has("Liar"), has("Jealous"), has("Hurt", { ended: { reason: "", quote: "", until: "", origin: "player" } })]);
    expect(s.acting?.name).toBe("Jealous");
    expect(s.always.map((c) => c.name)).toEqual(["Liar"]);
  });
});

describe("what the narrator is told", () => {
  it("gives one must, every can't, and never a name or a reason", () => {
    const vengeful = has("Vengeful", { target: "the lads from number 3", how: "Sweetly, and never in front of Sam", cause: "They egged the house" });
    const lines = standingLines("Nine Coins", standing([vengeful, has("Guilty"), has("Liar", { strength: 3 })]), false).join("\n");
    expect(lines).toContain("Must, once in this scene");
    expect(lines).toContain("Take one real step against the target (this is about: the lads from number 3)");
    expect(lines).toContain("How Nine Coins does it: Sweetly, and never in front of Sam.");
    // The waiting condition's "must" is held back, but its "can't" still counts.
    expect(lines).not.toContain("Make it up to someone");
    expect(lines).toContain("Cannot: Accept an apology");
    expect(lines).toContain("Cannot: Accept thanks");
    expect(lines).toContain("Always: Hides the reason behind a short, believable story");
    // Rules of behaviour only.
    for (const word of ["Vengeful", "Guilty", "Liar", "egged"]) expect(lines).not.toContain(word);
  });

  it("only ever tells the narrator what the player's own body cannot do", () => {
    const lines = standingLines("Sam Calloway", standing([has("Hurt", { target: "the left ankle" })]), true);
    expect(lines).toEqual(["- Cannot: Use the injured part (this is about: the left ankle)."]);
  });

  it("makes a second rendering with nothing sealed in it", () => {
    const people = [{ id: 1, name: "Nine Coins" }];
    const open = has("Smitten");
    const sealed = has("Vengeful", { seen: "sealed", target: "CANARY" });
    const both = conditionLines(people, [open, sealed], 99);
    expect(both.text).toContain("CANARY");
    expect(both.shown).not.toContain("CANARY");
    expect(both.shown).toContain("Refuse a small request");
    // With nothing but sealed conditions there is nothing to show at all.
    expect(conditionLines(people, [sealed], 99).shown).toBe("");
  });
});

describe("conditions in a world", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const give = (who: string, name: string, more: Partial<ConditionInput> = {}): Condition | null =>
    giveCondition(t.world, input(name, more), { personId: personId(t.world, who), origin: "player", since: "" });
  const names = (who: string): string[] =>
    listConditions(t.world.rules.open, { personId: personId(t.world, who) }).map((c) => c.name);
  /** What the narrator was really sent for the last reply, sealed parts included. */
  const sent = (_storyId: number): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)?.last ?? "";
  /** What the screen shows of it. */
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };

  it("holds a person to two conditions, never the same one twice, plus two always-on", () => {
    give("Walter Brask", "Jealous");
    expect(() => give("Walter Brask", "Jealous")).toThrow(/does not stack/);
    give("Walter Brask", "Guilty");
    expect(() => give("Walter Brask", "Hurt")).toThrow(/already under 2 conditions/);
    give("Walter Brask", "Proud");
    give("Walter Brask", "Secretive");
    expect(() => give("Walter Brask", "Liar")).toThrow(/already has 2 always-on/);
    expect(names("Walter Brask")).toEqual(["Jealous", "Guilty", "Proud", "Secretive"]);
  });

  it("never decides how your own character feels", () => {
    expect(() => give("Sam Calloway", "Jealous")).toThrow(/does not decide how your own character feels/);
    give("Sam Calloway", "Hurt", { target: "the left ankle" });
    expect(names("Sam Calloway")).toEqual(["Hurt"]);
  });

  it("refuses a condition that has no ending", () => {
    expect(() => give("Walter Brask", "Jealous", { endsWhen: "" })).toThrow(/what ends it/);
  });

  it("tells the narrator about the people who are in the scene, and nobody else", async () => {
    const storyId = await startStory(t);
    give("Nine Coins", "Smitten");
    give("Walter Brask", "Jealous");
    await say(storyId, "I sit down at the table.");
    expect(sent(storyId)).toContain("<conditions>\nNine Coins:\n- Must, once in this scene");
    expect(sent(storyId)).toContain("Do favours nobody asked for");
    expect(sent(storyId)).not.toContain("the rival");
    // The same block is what the screen shows, because nothing in it is sealed.
    expect(shown(storyId)).toContain("Do favours nobody asked for");
  });

  it("keeps a sealed condition off every screen, while the narrator still gets its rules", async () => {
    const storyId = await startStory(t);
    give("Nine Coins", "Vengeful", { seen: "sealed", target: "CANARY-TARGET", cause: "CANARY-CAUSE", how: "CANARY-HOW" });
    await say(storyId, "I sit down at the table.");

    // The narrator was told what she must do, and how.
    expect(sent(storyId)).toContain("CANARY-TARGET");
    expect(sent(storyId)).toContain("CANARY-HOW");
    // The cause is never sent to anyone.
    expect(sent(storyId)).not.toContain("CANARY-CAUSE");

    // Nothing the screen can ask for holds any of it.
    const state = t.play.getState(t.world, storyId);
    expect(JSON.stringify(state)).not.toContain("CANARY");
    expect(shown(storyId)).not.toContain("CANARY");
    expect(shown(storyId)).not.toContain("<conditions>");
    expect(listConditions(t.world.rules.open, { includeEnded: true })).toEqual([]);
    // It is not counted either: two more can still be given without a word about a third.
    give("Nine Coins", "Smitten");
    give("Nine Coins", "Guilty");
    expect(names("Nine Coins")).toEqual(["Smitten", "Guilty"]);
    // And on disk the words are scrambled.
    const rows = t.world.db.all<{ body: string }>("SELECT body FROM entries WHERE sealed = 1");
    expect(rows.length).toBe(1);
    expect(rows[0]!.body).not.toContain("CANARY");
    expect(rows[0]!.body.startsWith("s1:")).toBe(true);
    // The prompt saved with the reply does not hold them either.
    const prompts = t.world.db.all<{ prompt: string | null }>("SELECT prompt FROM variants");
    expect(prompts.map((r) => r.prompt ?? "").join("\n")).not.toContain("CANARY");
  });

  it("cannot end or remove a sealed condition from the screen's side", () => {
    const sealed = give("Nine Coins", "Vengeful", { seen: "sealed" })!;
    expect(endCondition(t.world.rules.open, sealed.id, { reason: "", quote: "", until: "", origin: "player" })).toBe(false);
    expect(listConditions(t.world.rules.all).map((c) => c.name)).toEqual(["Vengeful"]);
  });

  it("ends a condition when the passage shows its ending, with the words that show it", async () => {
    const storyId = await startStory(t);
    give("Nine Coins", "Smitten");
    await say(storyId, "Nine Coins is no longer smitten.");
    expect(names("Nine Coins")).toEqual([]);
    const ended = listConditions(t.world.rules.open, { includeEnded: true })[0]!;
    expect(ended.ended).toMatchObject({ origin: "notes", quote: "Nine Coins is no longer smitten.", until: "2026-03-03T19:40" });
    // The narrator is no longer told about it.
    await say(storyId, "I wash the cups.");
    expect(sent(storyId)).not.toContain("<conditions>");
  });

  it("gives the condition back when the reply that ended it is undone", async () => {
    const storyId = await startStory(t);
    give("Nine Coins", "Smitten");
    await say(storyId, "Nine Coins is no longer smitten.");
    expect(names("Nine Coins")).toEqual([]);
    t.play.undo(t.world, storyId);
    expect(names("Nine Coins")).toEqual(["Smitten"]);
  });

  it("notes an injury from the passage, and takes it back with the reply", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Nine Coins is now hurt: her right wrist.");
    const hurt = listConditions(t.world.rules.open, { personId: personId(t.world, "Nine Coins") })[0]!;
    expect(hurt).toMatchObject({ name: "Hurt", target: "her right wrist", origin: "notes", seen: "open", since: "2026-03-03T19:40" });
    expect(t.play.getState(t.world, storyId).conditions.map((c) => c.name)).toEqual(["Hurt"]);
    t.play.undo(t.world, storyId);
    expect(names("Nine Coins")).toEqual([]);
  });

  it("keeps one injury, not two, when a reply's notes are taken again", async () => {
    const storyId = await startStory(t);
    await say(storyId, "Nine Coins is now hurt: her right wrist.");
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(names("Nine Coins")).toEqual(["Hurt"]);
    expect(t.play.getState(t.world, storyId).notes.rejected).toEqual([]);

    // The same for an ending: taken again, it is still ended once.
    await say(storyId, "Nine Coins is no longer hurt.");
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(names("Nine Coins")).toEqual([]);
  });

  it("will not take a feeling, or an unquoted claim, from the note-taker", async () => {
    const storyId = await startStory(t);
    t.connect({ model: "stand-in-bad-notes" });
    await say(storyId, "Nine Coins is now hurt: her right wrist.");
    expect(names("Nine Coins")).toEqual([]);
    expect(t.play.getState(t.world, storyId).notes.rejected.map((r) => r.reason)).toContain("Its quote is not in the message.");
  });

  it("carries a condition into another story in the same world", async () => {
    const first = await startStory(t);
    await say(first, "Walter Brask is now hurt: his left hand.");
    const second = t.play.createStory(t.world, {
      title: "Next door",
      playerId: personId(t.world, "Sam Calloway"),
      scene: { place: "Number 11, Tallow Row", storyTime: "2026-03-05T10:00", weather: "" },
      castIds: [personId(t.world, "Walter Brask")],
      opening: "Sam knocks on Walter's door.",
    });
    await t.play.settled(t.world, second);
    expect(sent(second)).toContain("Walter Brask:\n- Must, once in this scene and only if it has not been done in it already: Work around the injury (this is about: his left hand).");
  });
});

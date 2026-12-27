// Which roll the story calls for: what the AI is told, how its answer is read,
// and one opening of the Roll screen played in a story with the stand-in.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { WHICH_LINE, WHICH_RULES, WHICH_RULES_LABEL, buildWhichPrompt, readWhich, whichRoll } from "../../src/server/rulebook/whichroll.ts";
import { listUses } from "../../src/server/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const people = [
  { id: 1, name: "Mara Quist" },
  { id: 2, name: "Tobias Renn" },
];
const read = (answer: string) => readWhich(answer, people, 1);

describe("the answer, read", () => {
  it("is one roll, with everything it says", () => {
    expect(read('<check ability="Dexterity" skill="Sleight of Hand" tool="Thieves\' Tools" difficulty="hard" needs="sight" edge="advantage" because="a friend holds the lamp">the  lock on the gate</check>')).toEqual({
      roll: { personId: 1, kind: "check", ability: "dex", skill: "sleight-of-hand", tool: "thieves-tools", dc: 20, needsSight: true, needsHearing: false, why: "the lock on the gate", edge: "advantage", because: "a friend holds the lamp" },
      why: "",
    });
  });

  it("names who rolls only from whoever is here", () => {
    expect(read('<check who="tobias" ability="Wisdom" difficulty="easy" save="yes" against="frightened">the howl</check>')?.roll).toMatchObject({ personId: 2, kind: "save", ability: "wis", skill: "", dc: 10, against: ["frightened"] });
    expect(read('<check who="Nobody Here" ability="Wisdom" difficulty="easy">the howl</check>')?.roll?.personId).toBe(1);
  });

  it("says why when there is none, and is not guessed at when it cannot be read", () => {
    expect(read("<none>nobody is trying anything</none>")).toEqual({ roll: null, why: "nobody is trying anything" });
    expect(read("<none/>")).toEqual({ roll: null, why: "" });
    expect(read("Roll Stealth, I would say.")).toBeNull();
    expect(read('<check ability="Luck" difficulty="hard">x</check>')).toBeNull();
    expect(read('<check ability="Strength" difficulty="heroic">x</check>')).toBeNull();
  });

  it("keeps no reason for a lean that is none", () => {
    expect(read('<check ability="Strength" difficulty="easy" edge="maybe" because="who knows">x</check>')?.roll).toMatchObject({ edge: "none", because: "" });
  });
});

describe("what the AI is asked", () => {
  it("is the rules, then the story as the player has it, then the line begun", () => {
    const prompt = buildWhichPrompt({ player: "Mara Quist", present: ["Tobias Renn"], seen: [{ from: "story", text: "The gate is shut." }] }, `  I pick the lock. ${"x".repeat(WHICH_LINE)}`);
    expect(prompt.system.map((p) => [p.label, p.text])).toEqual([[WHICH_RULES_LABEL, WHICH_RULES]]);
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(text).toContain("<storyteller>\nThe gate is shut.\n</storyteller>");
    expect(text).toContain("# The line the player has begun\nI pick the lock.");
    expect(text.length).toBeLessThan(WHICH_LINE + 600);
    expect(PROMPT_LIST.find((p) => p.id === "whichRoll")?.theDefault).toBe(WHICH_RULES);
  });
});

describe("one opening of the screen, in a story", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());

  it("says which roll, rolls nothing, tells the AI nothing hidden, and is counted", async () => {
    const storyId = await startStory(t, []);
    await expect(whichRoll(t.app, t.play, t.world, storyId, {})).rejects.toThrow("This world is not played by the rule book.");
    setSetting(t.world, { mode: "light" });
    const lines = t.play.getState(t.world, storyId).messages.length;
    const sam = personId(t.world, "Sam Calloway");
    expect((await whichRoll(t.app, t.play, t.world, storyId, { line: "I try Stealth, hard." })).roll).toMatchObject({ personId: sam, skill: "stealth", ability: "dex", dc: 20 });
    expect(t.play.getState(t.world, storyId).messages).toHaveLength(lines);
    const heard = standinHeard.filter((h) => h.job === WHICH_RULES_LABEL).at(-1)!;
    // Nobody of the world who is not in the scene is named to it.
    for (const p of t.world.listPeople()) if (p.id !== sam) expect(heard.last, p.name).not.toContain(p.name);
    expect((await whichRoll(t.app, t.play, t.world, storyId, {})).roll).toBeNull();
    expect(listUses(t.world, storyId).filter((u) => u.body.job === "rolls").map((u) => u.body.ok)).toEqual([true, true]);
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-refuses" });
    await expect(whichRoll(t.app, t.play, t.world, storyId, {})).rejects.toThrow("The AI declined to read this part of the story.");
    t.app.setNarrator({ ...t.app.getNarrator(), model: "", connectionId: null });
    await expect(whichRoll(t.app, t.play, t.world, storyId, {})).rejects.toThrow("No AI is set up to read the story. Add a connection in Settings.");
  });
});

import { describe, expect, it } from "vitest";
import { standinIdeas } from "../../src/server/ai/standin.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { buildSuggestPrompt, readIdeas, SUGGEST_RULES, SUGGEST_SEEN, type SuggestAsk } from "../../src/server/suggest.ts";

const ask: SuggestAsk = {
  name: "Mara Quist",
  who: "The warden's assistant.",
  want: "To get everyone through the storm.",
  refuses: "",
  scene: { place: "The common room", storyTime: "2025-10-27T21:00", present: ["Tobias Renn", "Colette Abara"] },
  seen: Array.from({ length: 12 }, (_, i) => ({ from: i % 2 ? ("you" as const) : ("story" as const), text: `line ${i}` })),
};

describe("ideas for what to do next", () => {
  it("tells the AI who the player is, where things stand and only the newest of the story", () => {
    const prompt = buildSuggestPrompt(ask);
    expect(prompt.system[0]!.text).toBe(SUGGEST_RULES);
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(text).toContain("Name: Mara Quist");
    expect(text).toContain("What they want: To get everyone through the storm.");
    expect(text).not.toContain("What they will not do");
    expect(text).toContain("Present: Tobias Renn, Colette Abara.");
    expect(text).toContain(`line ${12 - SUGGEST_SEEN}`);
    expect(text).not.toContain(`line ${12 - SUGGEST_SEEN - 1}\n`);
    expect(text).toContain("<player>\nline 11\n</player>");
  });

  it("says so when the player's character is alone", () => {
    expect(buildSuggestPrompt({ ...ask, scene: { ...ask.scene, present: [] } }).messages[0]!.parts[0]!.text).toContain("Nobody else is present.");
  });

  it("reads up to three ideas out of an answer, however it is wrapped", () => {
    expect(readIdeas('Here you go:\n```json\n{"moves": ["1. I ask Tobias about the pass.", "\\"I check the radio.\\"", "I open\\n the door.", "A fourth."]}\n```')).toEqual([
      "I ask Tobias about the pass.",
      "I check the radio.",
      "I open the door.",
    ]);
  });

  it("drops the same idea twice, what is not words, and cuts what runs on", () => {
    expect(readIdeas('{"moves": ["I wait.", "i wait.", 3, "", null]}')).toEqual(["I wait."]);
    const long = readIdeas(`{"moves": ["${"word ".repeat(120)}"]}`)[0]!;
    expect(long.length).toBeLessThanOrEqual(400);
    expect(long.endsWith("…")).toBe(true);
  });

  it("reads nothing out of an answer with no list", () => {
    expect(readIdeas("I have no ideas.")).toEqual([]);
    expect(readIdeas('{"moves": "I wait."}')).toEqual([]);
    expect(readIdeas("{broken")).toEqual([]);
  });

  it("has rules that can be changed in Settings like every other prompt", () => {
    expect(PROMPT_LIST.find((p) => p.id === "suggest")?.theDefault).toBe(SUGGEST_RULES);
  });

  it("is answered by the stand-in with three ideas about who is there", () => {
    const prompt = buildSuggestPrompt(ask);
    const ideas = readIdeas(standinIdeas({ prompt, model: "stand-in", signal: new AbortController().signal } as never));
    expect(ideas).toHaveLength(3);
    expect(ideas[0]).toContain("Tobias Renn");
  });
});

import { describe, expect, it } from "vitest";
import { standinIdeas } from "../../src/server/ai/standin.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { buildSuggestPrompt, ownPart, readIdeas, SUGGEST_RULES, SUGGEST_SEEN, suggestStory, type SuggestAsk } from "../../src/server/suggest.ts";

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

  it("reads the move and never what the move leaves open", () => {
    expect(readIdeas('{"moves": [{"leaves": "whether he answers", "move": "I ask Tobias about the pass."}, {"leaves": "what is there"}, "I check the radio.", null]}')).toEqual(["I ask Tobias about the pass.", "I check the radio."]);
  });

  it("asks for what a move leaves open before the move, and shows the shape in the rules it gives", () => {
    const shape = SUGGEST_RULES.slice(SUGGEST_RULES.indexOf('{"moves"'));
    expect(shape.indexOf('"leaves"')).toBeLessThan(shape.indexOf('"move":'));
    expect(readIdeas(shape)).toEqual(["..."]);
  });

  it("cuts an idea where somebody or something else begins to act", () => {
    const present = ["Tobias Renn", "Colette Abara"];
    expect(ownPart("I hold out the key. Tobias takes it. I thank him.", present)).toBe("I hold out the key.");
    expect(ownPart("I ask about the pass. He sighs and tells me.", present)).toBe("I ask about the pass.");
    expect(ownPart("I try the cellar door. The lock gives.", present)).toBe("I try the cellar door.");
    expect(ownPart("I say, “Come with me.” Colette's face falls.", present)).toBe("I say, “Come with me.”");
    expect(ownPart("I say, 'Come with me.' Colette's face falls.", present)).toBe("I say, 'Come with me.'");
    expect(ownPart("I don't wait for the dogs' bowl. Tobias's hand stops me. It isn't over.", present)).toBe("I don't wait for the dogs' bowl.");
    expect(readIdeas('{"moves": [{"leaves": "whether he takes it", "move": "I hold out the key. Tobias takes it."}]}', present)).toEqual(["I hold out the key."]);
  });

  it("leaves alone what the character says or does, however it is put", () => {
    const present = ["Tobias Renn", "Colette Abara"];
    for (const idea of [
      'I look at Tobias. "He knows the way. The pass is shut." Then I go back to the stove.',
      "No more waiting. I pull on my coat and go out to the porch.",
      "I turn around. Tobias, where is the key?",
      "I turn around. Tobias, give me the key.",
      "I look her in the eye. Is he dead?",
      '"Where is Dov?" I ask Colette. "And why did you leave?"',
      "I walk out onto the porch. No lamp, no coat.",
      // Speech in the other marks a story may use, with an apostrophe inside it.
      "I lean in and say, 'Stay here. They are coming.' Then I bar the door.",
      "I whisper, ‘Don’t move. He’s listening.’",
      "I say to Colette, «Wait. The pass is shut.»",
      "Tobias, wait.",
      "Pytam Tobiasa o klucz. Tobias milczy.",
    ])
      expect(ownPart(idea, present)).toBe(idea);
  });

  it("reads nothing out of an answer with no list", () => {
    expect(readIdeas("I have no ideas.")).toEqual([]);
    expect(readIdeas('{"moves": "I wait."}')).toEqual([]);
    expect(readIdeas("{broken")).toEqual([]);
  });

  it("tells the AI the story and nothing else but the asking", () => {
    expect(buildSuggestPrompt(ask).messages[0]!.parts[0]!.text).toBe(`${suggestStory(ask)}\n\nWrite the three ideas.`);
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

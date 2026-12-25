import { describe, expect, it } from "vitest";
import { plainMarkdown, storyAsMarkdown, storyFileName, type StoryForFile } from "../../src/shared/storyfile.ts";
import type { Person, StoryMessage } from "../../src/shared/types.ts";

let nextId = 1;
function message(part: Partial<StoryMessage> & Pick<StoryMessage, "role">): StoryMessage {
  return {
    id: nextId++,
    turnId: null,
    sceneId: 1,
    kind: null,
    text: "",
    note: "",
    dice: null,
    sceneStart: null,
    variantIndex: 0,
    variantCount: part.role === "narrator" ? 1 : 0,
    variant: null,
    ...part,
  };
}
const scene = (place: string, storyTime: string, weather: string): StoryMessage =>
  message({ role: "event", kind: "scene", sceneStart: { place, storyTime, weather } });
const you = (text: string, note = ""): StoryMessage => message({ role: "player", text, note });
const told = (text: string): StoryMessage => message({ role: "narrator", text });

const person = (id: number, name: string): Person => ({ id, name }) as Person;

function story(messages: StoryMessage[], over: Partial<StoryForFile> = {}): StoryForFile {
  return {
    world: { id: "w1", name: "Saltmarsh Row" },
    story: { id: 1, title: "The blue pot", playerId: 1, opening: "" },
    people: [person(1, "Hanne Lund"), person(2, "Piet Oduya"), person(3, "Jory")],
    messages,
    ...over,
  };
}

/** The file without the block at its top. */
const body = (file: string): string => file.slice(file.indexOf("\n---\n", 4) + 5);
/** The block at the top, line by line. */
const top = (file: string): string[] => file.slice(4, file.indexOf("\n---\n", 4)).split("\n");

describe("a story as a file", () => {
  const file = storyAsMarkdown(
    story([
      scene("The kitchen at home", "2026-03-03T19:40", "Rain"),
      told('Rain ticks against the window.\n\n[Piet Oduya] "You slept through the night."'),
      you('I put the kettle on. "Did Jory call?"', "make him evasive"),
      told('[Piet Oduya] "Twice."\n\nHe does not look up.\n\n[text from Jory to Hanne Lund]\nRunning late.\nStart without me.'),
      message({ role: "event", kind: "cast", text: "Jory arrives." }),
      message({ role: "event", kind: "dice", dice: { label: "Luck", sides: 20, rolled: 14, bonus: 2, total: 16 } }),
      scene("", "the next morning", ""),
      told("*Cold.* The stove is out."),
    ]),
    { savedAt: "2026-12-25T07:40:00" },
  );

  it("opens with the properties a notes app reads", () => {
    expect(file.startsWith("---\n")).toBe(true);
    expect(top(file)).toEqual([
      'title: "The blue pot"',
      'world: "Saltmarsh Row"',
      'player: "Hanne Lund"',
      "saved: 2026-12-25T07:40:00",
      "scenes: 2",
      "replies: 3",
      "people:",
      '  - "Hanne Lund"',
      '  - "Piet Oduya"',
      "tags:",
      "  - cerberus",
    ]);
  });

  it("says what it is under the title", () => {
    expect(body(file)).toContain("# The blue pot\n\nA story in the world of Saltmarsh Row, played as Hanne Lund. Saved from Cerberus on 25 December 2026.\n");
  });

  it("gives each scene a heading, with when it is and the weather under it", () => {
    expect(body(file)).toContain("## The kitchen at home\n\n*Tuesday 3 March 2026, 7:40 pm, rain.*\n");
    // A scene with no place is numbered, and words that are not a date stand as written.
    expect(body(file)).toContain("## Scene 2\n\n*the next morning.*\n");
  });

  it("keeps narration as written and names who speaks", () => {
    expect(body(file)).toContain('Rain ticks against the window.\n\n**Piet Oduya:** "You slept through the night."\n');
    expect(body(file)).toContain('**Piet Oduya:** "Twice."\n\nHe does not look up.\n');
    expect(body(file)).toContain("*Cold.* The stove is out.");
  });

  it("sets the player's own line off under the name of who they play", () => {
    expect(body(file)).toContain('> **Hanne Lund (you):** I put the kettle on. "Did Jory call?"\n');
  });

  it("never holds a private note to the narrator", () => {
    expect(file).not.toContain("evasive");
  });

  it("shows something written in the story as a quote under what it is, line by line", () => {
    expect(body(file)).toContain("> **Message from Jory to Hanne Lund**\n> Running late.  \n> Start without me.\n");
  });

  it("puts a coming or going and a roll on a line of their own", () => {
    expect(body(file)).toContain("\n\n*Jory arrives.*\n\n*Luck: d20 rolled 14 plus 2, total 16.*\n");
  });

  it("ends with one line break and has no run of empty lines", () => {
    expect(file.endsWith("\n")).toBe(true);
    expect(file.endsWith("\n\n")).toBe(false);
    expect(file).not.toMatch(/\n\n\n/);
  });
});

describe("what is left out and what is kept", () => {
  it("leaves out a reply with no words yet, and counts only replies that have some", () => {
    const file = storyAsMarkdown(story([scene("The quay", "", ""), you("I wait."), told(""), told("   ")]));
    expect(top(file)).toContain("replies: 0");
    expect(body(file).trim().endsWith("> **Hanne Lund (you):** I wait.")).toBe(true);
  });

  it("uses the words a roll was saved with when it has some", () => {
    const file = storyAsMarkdown(story([message({ role: "event", kind: "dice", text: "Hanne Lund: Strength check, 12 against 15. Failed.", dice: { label: "", sides: 20, rolled: 12, bonus: 0, total: 12 } })]));
    expect(body(file)).toContain("*Hanne Lund: Strength check, 12 against 15. Failed.*");
    expect(body(file)).not.toContain("d20 rolled");
  });

  it("keeps every paragraph of a long line of the player's inside the one quote", () => {
    const file = storyAsMarkdown(story([you("I stand.\n\nThen I go to the door.\nSlowly.")]));
    expect(body(file)).toContain("> **Hanne Lund (you):** I stand.\n>\n> Then I go to the door.  \n> Slowly.\n");
  });

  it("names a speaker the world has no page for, and lists them among the people", () => {
    const file = storyAsMarkdown(story([told('[The harbour master] "Papers."')]));
    expect(body(file)).toContain('**The harbour master:** "Papers."');
    expect(top(file)).toContain('  - "The harbour master"');
  });

  it("does without a saved time, a world name or a player when there is none", () => {
    const file = storyAsMarkdown(story([you("Hello.")], { world: { id: "w", name: "" }, story: { id: 1, title: "  ", playerId: 99, opening: "" } }));
    expect(top(file)).toEqual(['title: "A story"', "scenes: 0", "replies: 0", "tags:", "  - cerberus"]);
    expect(body(file)).toContain("# A story\n\nA story.\n\n> **You:** Hello.\n");
  });

  it("leaves a saved time out of the top when it is not a time", () => {
    const file = storyAsMarkdown(story([]), { savedAt: "yesterday" });
    expect(top(file).some((l) => l.startsWith("saved:"))).toBe(false);
    expect(file).not.toContain("Saved from Cerberus");
  });

  it("writes a title with a colon, a quote mark or a backslash so that it cannot break the top", () => {
    const file = storyAsMarkdown(story([], { story: { id: 1, title: 'The "blue" pot: part\\two\n# three', playerId: 1, opening: "" } }));
    expect(top(file)[0]).toBe('title: "The \\"blue\\" pot: part\\\\two # three"');
    // A hash in the middle of a line starts nothing, so it stands as written.
    expect(body(file)).toContain('# The "blue" pot: part\\\\two # three\n');
  });
});

describe("story words as plain Markdown", () => {
  it("keeps the narrator's own emphasis", () => {
    expect(plainMarkdown("She was *not* going. **Never.**")).toBe("She was *not* going. **Never.**");
  });

  it("stops a line from turning into a heading, a quote, a list or a rule", () => {
    expect(plainMarkdown("# One")).toBe("\\# One");
    expect(plainMarkdown("> quoted")).toBe("\\> quoted");
    expect(plainMarkdown("- a dash")).toBe("\\- a dash");
    expect(plainMarkdown("+ a plus")).toBe("\\+ a plus");
    expect(plainMarkdown("* a star")).toBe("\\* a star");
    expect(plainMarkdown("1. First")).toBe("1\\. First");
    expect(plainMarkdown("2) Second")).toBe("2\\) Second");
    expect(plainMarkdown("---")).toBe("\\---");
    expect(plainMarkdown("***")).toBe("\\***");
    expect(plainMarkdown("      deep in")).toBe("deep in");
  });

  it("makes plain what a notes app would take for a tag, a link or code", () => {
    expect(plainMarkdown("Room #12 and #help")).toBe("Room \\#12 and \\#help");
    expect(plainMarkdown("see [[the map]]")).toBe("see \\[\\[the map\\]\\]");
    expect(plainMarkdown("a `tick` and a <b>tag</b>")).toBe("a \\`tick\\` and a \\<b>tag\\</b>");
    expect(plainMarkdown("C:\\path")).toBe("C:\\\\path");
  });

  it("stops an underscore from starting emphasis, and leaves one inside a word alone", () => {
    expect(plainMarkdown("_so_ quiet, snake_case")).toBe("\\_so\\_ quiet, snake_case");
  });

  it("keeps a line break inside a paragraph as a line break", () => {
    expect(plainMarkdown("Hanne,\r\nThe keys are under the blue pot.\nPiet")).toBe("Hanne,  \nThe keys are under the blue pot.  \nPiet");
  });

  it("leaves a number in a sentence, a dash in a word and a hash on its own alone", () => {
    expect(plainMarkdown("It was 1.5 miles, well-known, # 4")).toBe("It was 1.5 miles, well-known, # 4");
  });
});

describe("the file's name", () => {
  it("is the title with .md after it", () => {
    expect(storyFileName("The blue pot")).toBe("The blue pot.md");
  });

  it("takes out what a file name cannot hold", () => {
    expect(storyFileName('What: "now"? <yes/no> a\\b|c*')).toBe("What now yes no a b c.md");
    expect(storyFileName("Ends in dots...  ")).toBe("Ends in dots.md");
    expect(storyFileName("line\none\ttwo")).toBe("line one two.md");
  });

  it("falls back to a plain name when nothing is left or the name is one Windows keeps for itself", () => {
    expect(storyFileName("???")).toBe("story.md");
    expect(storyFileName("")).toBe("story.md");
    expect(storyFileName("CON")).toBe("story.md");
    expect(storyFileName("lpt1")).toBe("story.md");
  });

  it("keeps letters of any language and cuts a very long title", () => {
    expect(storyFileName("Ødegård på Æbelø")).toBe("Ødegård på Æbelø.md");
    expect(storyFileName("x".repeat(200))).toBe(`${"x".repeat(80)}.md`);
  });
});

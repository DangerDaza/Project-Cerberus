import { describe, expect, it } from "vitest";
import { findInStory, MOST, passagesOf, patternFor, plainWords } from "../../src/shared/find.ts";
import type { StoryMessage } from "../../src/shared/types.ts";

let nextId = 1;
function line(role: StoryMessage["role"], text: string, over: Partial<StoryMessage> = {}): StoryMessage {
  return {
    id: nextId++,
    turnId: role === "event" ? null : 1,
    sceneId: 1,
    role,
    kind: role === "event" ? "cast" : null,
    text,
    note: "",
    dice: null,
    sceneStart: null,
    variantIndex: 0,
    variantCount: role === "narrator" ? 1 : 0,
    variant: null,
    ...over,
  };
}
const names = ["Nine Coins", "Sam Calloway"];
const find = (messages: StoryMessage[], query: string, most?: number) => findInStory(messages, query, { knownNames: names, playerName: "Sam Calloway", most });

describe("the pattern for what was typed", () => {
  it("wants at least two letters", () => {
    expect(patternFor("")).toBeNull();
    expect(patternFor(" a ")).toBeNull();
    expect(patternFor("an")).not.toBeNull();
  });

  it("takes what was typed as plain words, whatever marks are in it", () => {
    expect("it cost $4.50 (or so)?".match(patternFor("$4.50 (or so)?")!)).toHaveLength(1);
    expect("a.b axb".match(patternFor("a.b")!)).toEqual(["a.b"]);
    expect("[the ferry]".match(patternFor("[the")!)).toEqual(["[the"]);
  });

  it("finds a curled quote mark, apostrophe or long dash from the plain one typed", () => {
    expect("I can’t”".match(patternFor("can't")!)).toEqual(["can’t"]);
    expect("“Wait,” she said".match(patternFor('"wait,"')!)).toEqual(["“Wait,”"]);
    expect("the ferry—gone".match(patternFor("ferry-gone")!)).toEqual(["ferry—gone"]);
  });

  it("lets a space stand for a line break", () => {
    expect("by the\nferry".match(patternFor("the  ferry")!)).toEqual(["the\nferry"]);
  });
});

describe("a line's words as the screen shows them", () => {
  it("takes the marks of emphasis off", () => {
    expect(plainWords("the *old* ferry, **gone**, 2 * 3")).toBe("the old ferry, gone, 2 * 3");
  });

  it("splits a reply into narration and who is speaking, without the tags", () => {
    const m = line("narrator", 'Rain on the quay.\n\n[Nine Coins] "The *last* ferry left."\n\nShe shrugs.');
    expect(passagesOf(m, { knownNames: names })).toEqual([
      { who: null, text: "Rain on the quay." },
      { who: "Nine Coins", text: '"The last ferry left."' },
      { who: null, text: "She shrugs." },
    ]);
  });

  it("leaves out dice and the start of a scene, and keeps other things that happened", () => {
    expect(passagesOf(line("event", "d20 rolled 12", { kind: "dice" }))).toEqual([]);
    expect(passagesOf(line("event", "", { kind: "scene" }))).toEqual([]);
    expect(passagesOf(line("event", "Nine Coins comes in."))).toEqual([{ who: null, text: "Nine Coins comes in." }]);
  });
});

describe("finding words in a story", () => {
  const story = [
    line("event", "", { kind: "scene", sceneId: 1 }),
    line("player", "I ask about the ferry.", { sceneId: 1, note: "make the ferry late" }),
    line("narrator", 'Rain on the quay.\n\n[Nine Coins] "The *last* ferry left an hour ago. No ferry till dawn."', { sceneId: 1 }),
    line("event", "", { kind: "scene", sceneId: 2 }),
    line("player", "I walk to the bridge instead.", { sceneId: 2 }),
    line("narrator", "The bridge is quiet.\n\n[Nine Coins] \"You never liked boats.\"", { sceneId: 2 }),
  ];

  it("says nothing was looked for when too little was typed", () => {
    expect(find(story, "f")).toBeNull();
  });

  it("lists the lines that have the words, the newest first, with who is speaking and the scene", () => {
    const got = find(story, "ferry")!;
    expect(got.total).toBe(2);
    expect(got.lines.map((l) => [l.id, l.scene, l.role, l.who, l.times])).toEqual([
      [story[2]!.id, 1, "narrator", "Nine Coins", 2],
      [story[1]!.id, 1, "player", "Sam Calloway", 1],
    ]);
    expect(got.lines[0]).toMatchObject({ before: '"The last ', hit: "ferry", after: ' left an hour ago. No ferry till dawn."', at: 2 });
  });

  it("finds whatever the capitals, and across the marks of emphasis", () => {
    expect(find(story, "THE LAST FERRY")!.lines.map((l) => l.hit)).toEqual(["The last ferry"]);
  });

  it("never reads a private note, a speaker's tag or the rule book's request", () => {
    expect(find(story, "make the ferry late")!.total).toBe(0);
    // Her name over her words is not her words.
    expect(find(story, "Nine Coins")!.total).toBe(0);
    const asked = [line("narrator", 'The lock is old. <check who="Sam Calloway" skill="Sleight of Hand" dc="15"/>')];
    expect(find(asked, "sleight")!.total).toBe(0);
    expect(find(asked, "lock is old")!.total).toBe(1);
  });

  it("says how many replies back each line is, a line of yours counted with the reply to it", () => {
    expect(find(story, "ferry")!.lines.map((l) => l.back)).toEqual([1, 1]);
    expect(find(story, "bridge")!.lines.map((l) => l.back)).toEqual([0, 0]);
  });

  it("says in which scene, counted as the story shows them", () => {
    expect(find(story, "bridge")!.lines.map((l) => l.scene)).toEqual([2, 2]);
  });

  it("cuts what stands round the words to a few of them, at a space", () => {
    const long = `${"word ".repeat(40)}the ferry ${"more ".repeat(40)}`;
    const got = find([line("narrator", long)], "the ferry")!.lines[0]!;
    expect(got.before.startsWith("… ")).toBe(true);
    expect(got.before.endsWith("word ")).toBe(true);
    expect(got.before.length).toBeLessThanOrEqual(62);
    expect(got.after.endsWith(" …")).toBe(true);
    expect(got.after.length).toBeLessThanOrEqual(112);
    expect(`${got.before}${got.hit}${got.after}`).not.toMatch(/\s{2}/);
  });

  it("lists at most a hundred lines and still says how many there are", () => {
    const many = Array.from({ length: MOST + 30 }, (_, i) => line("player", `Line ${i} about the ferry.`));
    const got = find(many, "ferry")!;
    expect(got.lines).toHaveLength(MOST);
    expect(got.total).toBe(MOST + 30);
    // The newest are the ones listed.
    expect(got.lines[0]!.id).toBe(many[many.length - 1]!.id);
  });

  it("finds a typed star as a star", () => {
    expect(find([line("player", "I rate it 5* out of 5.")], "5*")!.total).toBe(1);
  });
});

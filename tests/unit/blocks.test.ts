import { describe, expect, it } from "vitest";
import { parseBlocks, rowsOf, speakersIn } from "../../src/shared/blocks.ts";
import { formatStoryTime } from "../../src/shared/time.ts";

describe("reading the narrator's text", () => {
  it("splits narration from speech by the name tag", () => {
    const blocks = parseBlocks('Rain ticks on the glass.\n\n[Nine Coins] "You\'re late."\n\nShe does not turn round.');
    expect(blocks).toEqual([
      { type: "narration", text: "Rain ticks on the glass." },
      { type: "speech", speaker: "Nine Coins", text: '"You\'re late."' },
      { type: "narration", text: "She does not turn round." },
    ]);
  });

  it("uses the saved spelling of a known name", () => {
    const blocks = parseBlocks('[nine coins] "Hello."', { knownNames: ["Nine Coins"] });
    expect(blocks[0]).toMatchObject({ type: "speech", speaker: "Nine Coins" });
  });

  it('accepts Name: "..." only for people it knows', () => {
    const known = parseBlocks('Walter Brask: "Seen my dog?"', { knownNames: ["Walter Brask"] });
    expect(known[0]).toMatchObject({ type: "speech", speaker: "Walter Brask", text: '"Seen my dog?"' });
    const prose = parseBlocks('The note said: "back soon".', { knownNames: ["Walter Brask"] });
    expect(prose[0]?.type).toBe("narration");
  });

  it("holds back a half-written name tag while the reply is still arriving", () => {
    expect(parseBlocks("The door opens.\n\n[Nine Co", { streaming: true })).toEqual([
      { type: "narration", text: "The door opens." },
    ]);
    // Once it is finished, the same text is shown as written.
    expect(parseBlocks("The door opens.\n\n[Nine Co")).toHaveLength(2);
  });

  it("keeps a bracket in the middle of a paragraph as ordinary text", () => {
    const blocks = parseBlocks("She reads the label [faded] twice.");
    expect(blocks).toEqual([{ type: "narration", text: "She reads the label [faded] twice." }]);
  });

  it("lists each speaker once, in order", () => {
    const text = '[Dawn Reyes] "One."\n\n[Callum Reyes] "Two."\n\n[dawn reyes] "Three."';
    expect(speakersIn(text, ["Dawn Reyes", "Callum Reyes"])).toEqual(["Dawn Reyes", "Callum Reyes"]);
  });
});

describe("story time", () => {
  it("is written out the way a person would say it", () => {
    expect(formatStoryTime("2026-03-03T19:40")).toBe("Tuesday 3 March 2026, 7:40 pm");
    expect(formatStoryTime("2026-03-03T19:40", { short: true })).toBe("Tuesday, 7:40 pm");
    expect(formatStoryTime("2026-03-04T00:05")).toBe("Wednesday 4 March 2026, 12:05 am");
  });

  it("leaves anything that is not a date as it was written", () => {
    expect(formatStoryTime("The third night of the siege")).toBe("The third night of the siege");
    expect(formatStoryTime("")).toBe("");
  });
});

describe("putting what was written into rows", () => {
  const rows = (text: string) => rowsOf(parseBlocks(text));

  it("gives narration a row with nobody's name on it", () => {
    expect(rows("Rain ticks on the glass.")).toEqual([{ speaker: null, blocks: [0] }]);
  });

  it("starts a new row whenever the speaker changes", () => {
    expect(rows('The door opens.\n\n[Hanne Lund] "You came."\n\n[Piet Oduya] "I said I would."\n\nNeither sits.')).toEqual([
      { speaker: null, blocks: [0] },
      { speaker: "Hanne Lund", blocks: [1] },
      { speaker: "Piet Oduya", blocks: [2] },
      { speaker: null, blocks: [3] },
    ]);
  });

  it("keeps one person carrying on in the row they began", () => {
    expect(rows('[Hanne Lund] "You came."\n\n[Hanne Lund] "Sit down."\n\n[hanne lund] "Please."')).toEqual([
      { speaker: "Hanne Lund", blocks: [0, 1, 2] },
    ]);
  });

  it("keeps paragraphs of narration that follow each other in one row", () => {
    expect(rows("The kettle clicks off.\n\nNobody moves to pour it.")).toEqual([{ speaker: null, blocks: [0, 1] }]);
  });

  it("gives the same person a new row once something has come between", () => {
    expect(rows('[Hanne Lund] "You came."\n\nShe looks at the clock.\n\n[Hanne Lund] "Late."')).toEqual([
      { speaker: "Hanne Lund", blocks: [0] },
      { speaker: null, blocks: [1] },
      { speaker: "Hanne Lund", blocks: [2] },
    ]);
  });

  it("makes no rows from nothing", () => {
    expect(rowsOf([])).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { drawnLabel, drawnMark, parseBlocks, rowsOf, speakersIn } from "../../src/shared/blocks.ts";
import { countsFromItsDay, formatStoryTime, sameStoryDay } from "../../src/shared/time.ts";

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

  it("knows words that count from the day they were written", () => {
    for (const text of [
      "The shed burned down last night.",
      "Hanne Lund starts at the yard next week.",
      "Piet Oduya left three days ago.",
      "The boat is back in a fortnight? No: in two weeks.",
      "Jory sails tomorrow.",
      "It was sold yesterday",
      "She is due the day after tomorrow.",
      "He said so this morning.",
      "Next Tuesday the harbour master comes.",
      "A few weeks back the pump failed.",
    ]) {
      expect(countsFromItsDay(text), text).toBe(true);
    }
    for (const text of [
      "The shed burned down on the night of Monday 2 March.",
      "Hanne Lund starts at the yard in the week of 9 March.",
      "Piet Oduya owes Jory thirty crowns.",
      "The last week of the season is the busiest.",
      "She came in one piece.",
      "It took three days to mend.",
      "The next berth along is empty.",
      "",
    ]) {
      expect(countsFromItsDay(text), text).toBe(false);
    }
  });

  it("tells whether two story times are the same day", () => {
    expect(sameStoryDay("2026-03-03T19:40", "2026-03-03T08:00")).toBe(true);
    expect(sameStoryDay("2026-03-03T19:40", "2026-03-03")).toBe(true);
    expect(sameStoryDay("2026-03-03T19:40", "2026-03-04T19:40")).toBe(false);
    expect(sameStoryDay("the third day", "the third day")).toBe(false);
    expect(sameStoryDay("2026-03-03T19:40", "")).toBe(false);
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

describe("something written inside the story", () => {
  it("reads a message, a letter, a note and a sign from their marks", () => {
    const blocks = parseBlocks(
      ["The phone buzzes on the table.", "[text from Hanne Lund]\nRunning late. Start without me.", "[letter from Piet Oduya]\nHanne,\nThe keys are under the blue pot.\nPiet", "[note]\nBack at four.", "[sign]\nNO ENTRY AFTER DARK"].join("\n\n"),
      { knownNames: ["Hanne Lund"] },
    );
    expect(blocks).toEqual([
      { type: "narration", text: "The phone buzzes on the table." },
      { type: "drawn", kind: "text", from: "Hanne Lund", to: "", text: "Running late. Start without me." },
      { type: "drawn", kind: "letter", from: "Piet Oduya", to: "", text: "Hanne,\nThe keys are under the blue pot.\nPiet" },
      { type: "drawn", kind: "note", from: "", to: "", text: "Back at four." },
      { type: "drawn", kind: "sign", from: "", to: "", text: "NO ENTRY AFTER DARK" },
    ]);
  });

  it("takes other words for the same things, any capitals, and who it is to", () => {
    expect(drawnMark("Message to Piet Oduya")).toEqual({ kind: "text", from: "", to: "Piet Oduya" });
    expect(drawnMark("NOTICE")).toEqual({ kind: "sign", from: "", to: "" });
    expect(drawnMark("letter from Hanne Lund to Piet Oduya")).toEqual({ kind: "letter", from: "Hanne Lund", to: "Piet Oduya" });
    expect(drawnMark("text to Piet from Hanne")).toEqual({ kind: "text", from: "Hanne", to: "Piet" });
  });

  it("still takes a name for a speaker", () => {
    expect(drawnMark("Hanne Lund")).toBeNull();
    expect(drawnMark("Signe")).toBeNull();
    expect(drawnMark("Note Taker")).toBeNull();
    expect(parseBlocks('[Texter] "Hello."')[0]).toMatchObject({ type: "speech", speaker: "Texter" });
  });

  it("spells a known name as the cast has it, and takes quotation marks off the whole", () => {
    expect(parseBlocks('[text from hanne lund] "On my way."', { knownNames: ["Hanne Lund"] })[0]).toEqual({ type: "drawn", kind: "text", from: "Hanne Lund", to: "", text: "On my way." });
    // Quotation marks inside the words are the writer's own.
    expect(parseBlocks('[note]\nShe said "no" twice.')[0]).toMatchObject({ text: 'She said "no" twice.' });
  });

  it("holds a half-written mark back while the reply is still being written", () => {
    expect(parseBlocks("Rain.\n\n[text from Han", { streaming: true })).toEqual([{ type: "narration", text: "Rain." }]);
  });

  it("stands in a row of its own, between whatever comes before and after", () => {
    const blocks = parseBlocks(["One.", "[note]\nBack at four.", "[sign]\nCLOSED", "Two.", '[Hanne Lund] "Well."'].join("\n\n"));
    expect(rowsOf(blocks)).toEqual([
      { speaker: null, blocks: [0] },
      { speaker: null, blocks: [1], drawn: true },
      { speaker: null, blocks: [2], drawn: true },
      { speaker: null, blocks: [3] },
      { speaker: "Hanne Lund", blocks: [4] },
    ]);
  });

  it("is nobody speaking", () => {
    expect(speakersIn("[text from Hanne Lund]\nLate.")).toEqual([]);
  });

  it("says what it is in a few words", () => {
    expect(drawnLabel({ kind: "text", from: "Hanne Lund", to: "" })).toBe("Message from Hanne Lund");
    expect(drawnLabel({ kind: "letter", from: "", to: "Piet Oduya" })).toBe("Letter to Piet Oduya");
    expect(drawnLabel({ kind: "sign", from: "", to: "" })).toBe("A sign");
  });
});

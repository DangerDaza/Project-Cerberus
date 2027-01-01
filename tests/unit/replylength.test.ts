import { describe, expect, it } from "vitest";
import { lengthLine, rangeFrom, ranAway, runawayAt, toLastSentence } from "../../src/shared/replylength.ts";

describe("the length of a reply", () => {
  it("is asked for as a range, with the paragraphs worked out", () => {
    expect(lengthLine({ minWords: 150, maxWords: 250 })).toBe("Write 150 to 250 words, in about 3 paragraphs.");
    expect(lengthLine({ minWords: 40, maxWords: 90 })).toBe("Write 40 to 90 words, in about one paragraph.");
    expect(lengthLine({ minWords: 200, maxWords: 200 })).toBe("Write about 200 words, in about 3 paragraphs.");
  });

  it("keeps what an earlier version was set to, and puts odd numbers right", () => {
    expect(rangeFrom({ replyLength: "long" })).toEqual({ minWords: 250, maxWords: 450 });
    expect(rangeFrom({})).toEqual({ minWords: 120, maxWords: 220 });
    expect(rangeFrom({ minWords: 400, maxWords: 100 })).toEqual({ minWords: 100, maxWords: 400 });
    expect(rangeFrom({ minWords: -5, maxWords: 99999 })).toEqual({ minWords: 20, maxWords: 1000 });
    expect(rangeFrom({ replyLength: "constructor" })).toEqual({ minWords: 120, maxWords: 220 });
  });

  it("calls only a reply far past the range a runaway", () => {
    const range = { minWords: 150, maxWords: 250 };
    expect(runawayAt(range)).toBe(750);
    expect(ranAway("word ".repeat(740), range)).toBe(false);
    expect(ranAway("word ".repeat(760), range)).toBe(true);
    expect(runawayAt({ minWords: 20, maxWords: 40 })).toBe(600);
  });

  it("ends a stopped reply on a whole sentence", () => {
    expect(toLastSentence('It rains. "Come in." She tur')).toBe('It rains. "Come in."');
    expect(toLastSentence("no end at all")).toBe("no end at all");
  });
});

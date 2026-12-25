// The words of "where you left off", and when they are worth saying.

import { describe, expect, it } from "vitest";
import { AWAY_HOURS, awayWords, cutTo, lastOwnLine, MOST_LINE } from "../../src/web/play/leftoff.ts";

const at = "2026-03-01T12:00:00.000Z";
const after = (hours: number): number => Date.parse(at) + hours * 3_600_000;

describe("how long ago", () => {
  it("says nothing within the same sitting", () => {
    expect(awayWords(at, after(0))).toBeNull();
    expect(awayWords(at, after(AWAY_HOURS - 0.01))).toBeNull();
    // A clock that is behind the server's never makes it speak.
    expect(awayWords(at, after(-5))).toBeNull();
  });

  it("counts hours, then days, weeks, months and years", () => {
    expect(awayWords(at, after(AWAY_HOURS))).toBe(`${AWAY_HOURS} hours ago`);
    expect(awayWords(at, after(23.9))).toBe("23 hours ago");
    expect(awayWords(at, after(24))).toBe("a day ago");
    expect(awayWords(at, after(47))).toBe("a day ago");
    expect(awayWords(at, after(48))).toBe("2 days ago");
    expect(awayWords(at, after(24 * 13))).toBe("13 days ago");
    expect(awayWords(at, after(24 * 14))).toBe("2 weeks ago");
    expect(awayWords(at, after(24 * 59))).toBe("8 weeks ago");
    expect(awayWords(at, after(24 * 60))).toBe("2 months ago");
    expect(awayWords(at, after(24 * 364))).toBe("12 months ago");
    expect(awayWords(at, after(24 * 365))).toBe("a year ago");
    expect(awayWords(at, after(24 * 365 * 3))).toBe("3 years ago");
  });

  it("says nothing of a time it cannot read", () => {
    expect(awayWords("", after(100))).toBeNull();
    expect(awayWords("not a time", after(100))).toBeNull();
  });
});

describe("cutting words to a length", () => {
  it("leaves short words as they are, with their spaces evened out", () => {
    expect(cutTo("  Sam came\n home.  ", 50)).toBe("Sam came home.");
  });

  it("stops at the end of a sentence when one ends near the limit", () => {
    const text = "Sam came home late and found the kitchen dark. The dog was gone from its bed by the door and nobody had seen it.";
    expect(cutTo(text, 60)).toBe("Sam came home late and found the kitchen dark.");
  });

  it("otherwise stops between two words and shows there is more", () => {
    const cut = cutTo("The dog was gone from its bed by the door, and nobody in the street had seen it since the morning", 50);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(51);
    expect("The dog was gone from its bed by the door, and nobody in the street had seen it since the morning".startsWith(cut.slice(0, -1))).toBe(true);
    expect(cut).not.toMatch(/[ ,]…$/);
  });
});

describe("your own last line", () => {
  it("is the newest thing you wrote that is still in the story", () => {
    const messages = [
      { role: "narrator", text: "Opening." },
      { role: "player", text: "I hang up my coat." },
      { role: "narrator", text: "A reply." },
      { role: "player", text: "I put the kettle on." },
      { role: "narrator", text: "Another reply." },
      { role: "event", text: "" },
    ];
    expect(lastOwnLine(messages)).toBe("I put the kettle on.");
  });

  it("is nothing in a story you have not written in, and is cut when long", () => {
    expect(lastOwnLine([{ role: "narrator", text: "Opening." }])).toBe("");
    expect(lastOwnLine([{ role: "player", text: "   " }])).toBe("");
    const long = lastOwnLine([{ role: "player", text: "word ".repeat(100) }]);
    expect(long.length).toBeLessThanOrEqual(MOST_LINE + 1);
    expect(long.endsWith("…")).toBe(true);
  });
});

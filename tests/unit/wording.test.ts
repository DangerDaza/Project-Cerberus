// Counting how notes read. Nothing here judges what a note says.

import { describe, expect, it } from "vitest";
import { wordingLines, wordingOf } from "../../src/server/tools/wording.ts";

const PEOPLE = [{ name: "Hanne Lund" }, { name: "Piet Oduya" }, { name: "Jory" }];

describe("counting how notes read", () => {
  it("counts words by the middle note and the longest", () => {
    const w = wordingOf(["One two three.", "One two three four five.", "One two three four five six seven eight nine."], PEOPLE);
    expect(w).toMatchObject({ notes: 3, middle: 5, longest: 9, long: 0 });
  });

  it("counts a note that gives one name three times, and not one that says he after the name", () => {
    const stacked = "Piet Oduya told Hanne Lund that Hanne, mending nets on the east jetty one wet Tuesday, had said Hanne would sink Jory's boat.";
    const plain = "Piet Oduya said that Hanne Lund threatened to sink Jory's boat when she lost her mooring.";
    expect(wordingOf([stacked, plain], PEOPLE)).toMatchObject({ nameThrice: 1, namesHearer: 1 });
    expect(wordingOf([plain], PEOPLE)).toMatchObject({ nameThrice: 0, namesHearer: 0 });
  });

  it("counts a note of more than one sentence, and is not fooled by a title", () => {
    expect(wordingOf(["Piet Oduya's boat sank. He has moved to the mill.", "Dr. Lund keeps the key to the east berth."], PEOPLE)).toMatchObject({ manySentences: 1 });
  });

  it("counts a note of more than thirty words as long", () => {
    const long = Array.from({ length: 31 }, () => "word").join(" ");
    expect(wordingOf([long, "Short one."], PEOPLE)).toMatchObject({ long: 1, longest: 31 });
  });

  it("writes the counts as lines, and says so when there are no notes", () => {
    expect(wordingLines(wordingOf(["One two three."], PEOPLE)).join("\n")).toMatch(/One name three times or more: +0 of 1/);
    expect(wordingLines(wordingOf([], PEOPLE))).toEqual(["How the notes read, by count: there are none."]);
  });
});

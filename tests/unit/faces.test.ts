import { describe, expect, it } from "vitest";
import { NARRATOR_RULES, WHO_SPEAKS } from "../../src/server/narrator/rules.ts";
import { looksLikeName } from "../../src/server/newcomers/newcomers.ts";
import { countFaces, promptsBefore } from "../../src/server/tools/faces.ts";
import { parseBlocks, rowsOf } from "../../src/shared/blocks.ts";

describe("everyone who speaks has a row of their own", () => {
  it("is asked of the narrator for people outside the cast, named or not", () => {
    expect(NARRATOR_RULES).toContain("not only the cast");
    expect(NARRATOR_RULES).toContain("[The ferryman]");
    expect(NARRATOR_RULES).toContain("Never put the player's character in square brackets.");
    expect(WHO_SPEAKS).toContain("in the cast or not");
  });

  it("gives a made-up person a row, and takes no nameless one for a person to keep", () => {
    const rows = rowsOf(parseBlocks('Steam.\n\n[Tilda] "Morning."\n\n[The boy] "Two coppers."', { knownNames: ["Ressa Vane"] }));
    expect(rows.map((r) => r.speaker)).toEqual([null, "Tilda", "The boy"]);
    expect(looksLikeName("Tilda")).toBe(true);
    expect(looksLikeName("The boy")).toBe(false);
  });

  it("can be taken out again, to play the same scene without it", () => {
    const before = promptsBefore();
    expect(before.narrator).toContain("spelled exactly as in the cast, then what they say");
    expect(before.narrator).not.toContain("ferryman");
    expect(before.narrator).toContain("People talk the way someone talks");
    expect(() => promptsBefore(before.narrator)).toThrow();
  });

  it("is counted by the paragraph", () => {
    const f = countFaces(['[Ressa Vane] "Here."\n\n[Tilda] "Morning."\n\n"Mind the step," says Annis.\n\nThe door shuts.'], ["Ressa Vane"]);
    expect(f).toEqual({ strangers: ["Tilda"], marked: 1, unmarked: ['"Mind the step," says Annis.'] });
  });
});

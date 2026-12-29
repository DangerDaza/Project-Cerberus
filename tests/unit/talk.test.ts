import { describe, expect, it } from "vitest";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import { measureTalk, rulesBefore } from "../../src/server/tools/talk.ts";

describe("how people talk", () => {
  it("is in the narrator's rules, before what the app's tags mean, and leaves a person's own voice standing", () => {
    const at = NARRATOR_RULES.indexOf("in whole sentences that run on into each other");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(NARRATOR_RULES.indexOf("What the app tells you"));
    expect(NARRATOR_RULES).toContain("hold for how they sound");
  });

  it("can be taken out again, to play the same scene without it", () => {
    const before = rulesBefore();
    expect(before).not.toContain("in whole sentences that run on");
    expect(before).toContain("\"It's a cat. Cats wander.\"");
    expect(before).toContain("Never put the player's character in square brackets.");
    expect(() => rulesBefore(before)).toThrow();
  });

  it("is counted by the sentence, in quotation marks of either kind", () => {
    const t = measureTalk(['[Ann] "Pretty," she says. "I feel like a lantern today."', "The door shuts. \u201cNo. I would rather stay here with you.\u201d"]);
    expect(t).toMatchObject({ lines: 3, sentences: 4, median: 3.5, short: 0.5 });
    expect(measureTalk(["Nobody speaks."])).toEqual({ lines: 0, sentences: 0, median: 0, short: 0, share: 0 });
  });
});

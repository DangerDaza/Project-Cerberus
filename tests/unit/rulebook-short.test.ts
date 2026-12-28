import { describe, expect, it } from "vitest";
import type { BookEvent, Standing, Stood } from "../../src/shared/rulebook-full.ts";
import { afterWords, castResultWords, didWords, withoutDice } from "../../src/shared/rulebook-short.ts";
import type { CastResult } from "../../src/shared/rulebook-spells.ts";

const at = (hp: number, state: Standing["state"] = "up"): Standing => ({ hp, temp: 0, state, successes: 0, failures: 0 }) as Standing;
const stood = (before: Standing, after: Standing): Stood => ({ before, after, max: 20 });
const hurt = (taken: number, kind = "Fire"): BookEvent => ({ type: "damage", personId: 1, who: "Sarah", amount: taken, kind, taken, crit: false, knockOut: false, max: 20, because: [] }) as unknown as BookEvent;

describe("a fight's lines in short", () => {
  it("says how someone stands after it", () => {
    expect(afterWords(stood(at(20), at(20)))).toBe("is unhurt");
    expect(afterWords(stood(at(20), at(15)))).toBe("is hurt");
    expect(afterWords(stood(at(20), at(4)))).toBe("is badly hurt");
    expect(afterWords(stood(at(4), at(0, "dying")))).toBe("goes down");
    expect(afterWords(stood(at(0, "dying"), at(0, "dying")))).toBe("is down and dying");
    expect(afterWords(stood(at(0, "dying"), at(0, "stable")))).toBe("is Stable, no longer dying");
    expect(afterWords(stood(at(0, "stable"), at(0, "stable")))).toBe("is down");
    expect(afterWords(stood(at(4), at(0, "dead")))).toBe("dies");
    expect(afterWords(stood(at(0, "dying"), at(12)))).toBe("gets up, hurt");
  });

  it("says what was taken after defences, and when that is nothing", () => {
    expect(didWords(hurt(6))).toBe("6 Fire damage");
    expect(didWords(hurt(6, ""))).toBe("6 damage");
    expect(didWords(hurt(0))).toBe("no harm");
  });

  it("puts what a spell did to one target in a line", () => {
    const save = { ability: "dex", mode: "normal", dice: [4], bonus: 0, penalty: 0, dc: 14, success: false, because: [] };
    const base = { targetId: 1, target: "Sarah", damage: [] };
    expect(castResultWords({ ...base, save, book: hurt(24), stood: stood(at(20), at(0, "dead")) } as unknown as CastResult)).toBe("fails the save, 24 Fire damage, dies");
    expect(castResultWords({ ...base, save: { ...save, success: true } } as unknown as CastResult)).toBe("saves");
    expect(castResultWords(base)).toBe("");
  });

  it("takes how the die fell out of a feature's line and keeps how it came out", () => {
    expect(withoutDice("Class feature. Mara presents her symbol. Saving throw for Rat, Wisdom: d20 rolled 8 (the lower of 8 and 9), plus 1, total 9 against 13. Failed. Rat is frightened.")).toBe(
      "Mara presents her symbol. Saving throw for Rat, Wisdom: Failed. Rat is frightened.",
    );
  });
});

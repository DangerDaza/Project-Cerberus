// The words the screen says about a telling that was left.

import { describe, expect, it } from "vitest";
import { sizeOf, tellingWords } from "../../src/web/play/tellings.ts";

const telling = (over: Partial<Parameters<typeof tellingWords>[0]> = {}) => ({ id: 1, turns: 2, events: 0, begins: "I open the door.", leftAt: "2026-12-25T09:00:00.000Z", ...over });

describe("what a telling is said to hold", () => {
  it("counts its turns", () => {
    expect(sizeOf({ turns: 1, events: 0 })).toBe("1 turn");
    expect(sizeOf({ turns: 3, events: 2 })).toBe("3 turns");
  });

  it("says so when it holds no turn, only what was done between two", () => {
    expect(sizeOf({ turns: 0, events: 1 })).toBe("One thing done between turns");
    expect(sizeOf({ turns: 0, events: 2 })).toBe("2 things done between turns");
  });

  it("says how much, when it was left and how it begins", () => {
    expect(tellingWords(telling(), "5 minutes ago")).toBe("2 turns, left 5 minutes ago. It begins: “I open the door.”");
  });

  it("leaves out what it does not know", () => {
    expect(tellingWords(telling({ begins: "" }), "just now")).toBe("2 turns, left just now.");
    expect(tellingWords(telling({ turns: 0, events: 1, begins: "" }), "")).toBe("One thing done between turns.");
  });
});

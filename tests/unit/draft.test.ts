// The line being written follows you from one device to the next: which copy
// is believed when this device and the server differ.

import { describe, expect, it } from "vitest";
import { arrived, heldFrom, NOTHING_HELD, REST_MS, restFor, saved, toKeep, typed, type Held } from "../../src/web/play/draft.ts";

const held = (over: Partial<Held>): Held => ({ ...NOTHING_HELD, ...over });
const kept = (rev: number, text = "", note = "") => ({ text, note, rev });

describe("what this device holds of the line", () => {
  it("reads back what it kept, and takes anything unreadable as an empty line", () => {
    expect(heldFrom({ text: "I open the door", note: "slowly", seen: 4, unsent: true })).toEqual({
      text: "I open the door",
      note: "slowly",
      seen: 4,
      unsent: true,
      here: false,
    });
    expect(heldFrom(null)).toEqual(NOTHING_HELD);
    expect(heldFrom("words")).toEqual(NOTHING_HELD);
    expect(heldFrom({ text: 7, note: {}, seen: -2, unsent: "yes" })).toEqual(NOTHING_HELD);
  });

  it("reads a line kept before lines followed you, which has no number", () => {
    expect(heldFrom({ text: "I wait", note: "" })).toEqual(held({ text: "I wait" }));
  });

  it("keeps nothing for an empty line that has gone up, and keeps one that has not", () => {
    expect(toKeep(held({ seen: 9 }))).toBeNull();
    expect(toKeep(held({ seen: 9, unsent: true }))).toEqual({ text: "", note: "", seen: 9, unsent: true });
    expect(toKeep(held({ text: "I wait", seen: 2, here: true }))).toEqual({ text: "I wait", note: "", seen: 2, unsent: false });
  });
});

describe("typing", () => {
  it("marks the line as not gone up yet, and as written here", () => {
    expect(typed(held({ seen: 3 }), { text: "I", note: "" })).toEqual(held({ text: "I", seen: 3, unsent: true, here: true }));
  });

  it("changes nothing when the line is the same line", () => {
    const before = held({ text: "I wait", seen: 3 });
    expect(typed(before, { text: "I wait", note: "" })).toBe(before);
  });

  it("rests a moment before going up, but an emptied line goes at once", () => {
    expect(restFor({ text: "I", note: "" })).toBe(REST_MS);
    expect(restFor({ text: "", note: "quietly" })).toBe(REST_MS);
    expect(restFor({ text: "", note: "" })).toBe(0);
  });
});

describe("the server's copy arriving with the story", () => {
  it("is taken by a device that holds nothing", () => {
    expect(arrived(NOTHING_HELD, kept(5, "I open the door", "slowly"))).toEqual(
      held({ text: "I open the door", note: "slowly", seen: 5 }),
    );
  });

  it("is taken by a device that was in step and has not touched the line", () => {
    const before = held({ text: "I open", seen: 5 });
    expect(arrived(before, kept(6, "I open the door"))).toEqual(held({ text: "I open the door", seen: 6 }));
  });

  it("empties a line that was sent from another device", () => {
    const before = held({ text: "I open the door", seen: 5 });
    expect(arrived(before, kept(6))).toEqual(held({ seen: 6 }));
  });

  it("never replaces what is being typed here", () => {
    const before = held({ text: "I close the door", seen: 5, unsent: true, here: true });
    expect(arrived(before, kept(9, "something else"))).toBe(before);
    expect(arrived(before, kept(9))).toBe(before);
  });

  it("changes nothing when it is no newer than what this device is in step with", () => {
    const before = held({ text: "I open the door", seen: 6 });
    expect(arrived(before, kept(6, "I open the door"))).toBe(before);
    // An answer that was a long time on its way.
    expect(arrived(before, kept(4, "I op"))).toBe(before);
  });

  it("sends up a line kept from before lines followed you, when the server has never held one", () => {
    const before = held({ text: "I wait" });
    expect(arrived(before, kept(0))).toEqual(held({ text: "I wait", unsent: true }));
  });

  it("keeps words the server never had when the server holds nothing, and they go up", () => {
    // Typed with no connection on an earlier visit.
    const stale = held({ text: "I wait", seen: 5, unsent: true });
    expect(arrived(stale, kept(7))).toBe(stale);
    // Kept from before lines followed you, and a line was since sent from another device.
    const old = held({ text: "I wait" });
    expect(arrived(old, kept(2))).toEqual(held({ text: "I wait", unsent: true }));
  });

  it("lets the server's newer words win over words left unsent on an earlier visit", () => {
    const stale = held({ text: "I wait", seen: 5, unsent: true });
    expect(arrived(stale, kept(7, "I open the door"))).toEqual(held({ text: "I open the door", seen: 7 }));
    const old = held({ text: "I wait" });
    expect(arrived(old, kept(2, "I open the door"))).toEqual(held({ text: "I open the door", seen: 2 }));
  });

  it("sees its own words come back and counts itself in step", () => {
    const stale = held({ text: "I wait", seen: 5, unsent: true });
    expect(arrived(stale, kept(6, "I wait"))).toEqual(held({ text: "I wait", seen: 6 }));
  });
});

describe("the server answering a save", () => {
  it("puts this device in step", () => {
    const before = held({ text: "I wait", seen: 5, unsent: true, here: true });
    expect(saved(before, { text: "I wait", note: "" }, kept(6, "I wait"))).toEqual(held({ text: "I wait", seen: 6, here: true }));
  });

  it("leaves the line marked when more was typed while the save was on its way", () => {
    const before = held({ text: "I wait here", seen: 5, unsent: true, here: true });
    expect(saved(before, { text: "I wait", note: "" }, kept(6, "I wait"))).toEqual(
      held({ text: "I wait here", seen: 6, unsent: true, here: true }),
    );
  });

  it("never steps back to an older number", () => {
    const before = held({ text: "I wait", seen: 8, unsent: true, here: true });
    expect(saved(before, { text: "I wait", note: "" }, kept(6, "I wait")).seen).toBe(8);
  });
});

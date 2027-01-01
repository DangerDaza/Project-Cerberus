// The opening of a reply that only hands the player's words back is cut, and a real question is not.

import { describe, expect, it } from "vitest";
import { cutEcho, isEcho } from "../../src/server/narrator/echo.ts";

const SAID = "I want to go down to the harbor tonight and look for the boat.";

/** Fed a letter at a time: what is let through must be the same as what the whole reply gives. */
function streamed(reply: string, said: string): string {
  for (let n = 1; n <= reply.length; n++) {
    const now = cutEcho(reply.slice(0, n), said, false);
    if (now.settled) return now.text + reply.slice(n);
  }
  return cutEcho(reply, said).text;
}

describe("an echo at the start of a reply", () => {
  const cut: [string, string][] = [
    ['[Mara] "The harbor? It\'s closed until the storm is over."', '[Mara] "It\'s closed until the storm is over."'],
    ['[Mara] "The harbor?" She puts the cup down. "It\'s closed."', '[Mara] She puts the cup down. "It\'s closed."'],
    ['[Mara] "The harbor?" she asks. "It\'s closed."', '[Mara] "It\'s closed."'],
    ['[Mara] "The harbor?" Mara asks, frowning. "It\'s closed."', '[Mara] "It\'s closed."'],
    ['[Mara] "The harbor?" she says, "It\'s closed."', '[Mara] "It\'s closed."'],
    ['[Mara] "You want to go to the harbor?"\n\nThe rain keeps on.', "The rain keeps on."],
    ['[Mara] "The harbor? Tonight? Nobody goes there in this."', '[Mara] "Nobody goes there in this."'],
    ["[Mara] \u201cThe harbor?\u201d\n\n[Ivo] \u201cNot in this rain.\u201d", "[Ivo] \u201cNot in this rain.\u201d"],
    ["The harbor? Mara shakes her head.", "Mara shakes her head."],
  ];
  for (const [reply, left] of cut) {
    it(`is cut: ${reply.replace(/\n/g, " / ")}`, () => {
      const got = cutEcho(reply, SAID);
      expect(got.text).toBe(left);
      expect(got.cuts.length).toBeGreaterThan(0);
      expect(streamed(reply, SAID)).toBe(left);
    });
  }

  const kept = [
    '[Mara] "Which harbor? There are two."',
    '[Mara] "Is the harbor open tonight? I thought it was shut."',
    '[Mara] "What do you want at the harbor?" She waits.',
    '[Mara] "The lighthouse? Nobody has lived there for years."',
    '[Mara] "It\'s closed. The harbor? Closed."',
    "Mara looks up from the nets. Rain runs down the glass.",
    '[Mara] "The harbor?"',
    '[Mara] "The harbor?"\n\n<rest who="Mara" kind="short" />',
    '[Mara] "The harbor?" she asks, and goes on folding the wet sails into their box one by one without once looking up. "No."',
    "",
  ];
  for (const reply of kept) {
    it(`is left alone: ${reply.replace(/\n/g, " / ") || "nothing"}`, () => {
      expect(cutEcho(reply, SAID)).toEqual({ text: reply, cuts: [], settled: true });
      expect(streamed(reply, SAID)).toBe(reply);
    });
  }

  it("does nothing when the player said nothing", () => {
    expect(cutEcho('[Mara] "The harbor? Shut."', " ").cuts).toEqual([]);
  });

  it("counts a question word as an echo only when the player used it", () => {
    expect(isEcho("Where is the harbor?", "Where is the harbor?")).toBe(true);
    expect(isEcho("Where is the harbor?", "Take me to the harbor.")).toBe(false);
  });
});

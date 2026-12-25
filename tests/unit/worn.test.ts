import { describe, expect, it } from "vitest";
import { narrationOf, trimWorn, wearOf, wornPhrases } from "../../src/server/fresh/worn.ts";

const replies = [
  'Rain ticks on the glass. Hanne Lund lets out a slow breath, and sets the kettle down.\n\n[Hanne Lund] "You came back."',
  "The stove ticks. Piet Oduya lets out a slow breath and looks at the door.",
  'Hanne Lund crosses the room, lets out a slow breath, and picks up the lamp.\n\n[Piet Oduya] "He lets out a slow breath every time."',
  "Nothing of the kind happens here. The lamp gutters.",
];
const names = ["Hanne Lund", "Piet Oduya"];

describe("worn phrases", () => {
  it("counts only narration: not what is said, and not what is written inside the story", () => {
    expect(narrationOf('Rain.\n\n[Hanne Lund] "Hello."\n\n[sign]\nNO ENTRY\n\nShe waits.')).toEqual(["Rain.", "She waits."]);
  });

  it("finds a run of words that stands in three replies, and keeps the longest form of it", () => {
    expect(wornPhrases(replies, { names })).toEqual(["lets out a slow breath"]);
  });

  it("is not worn at two replies, and a phrase with a name in it is never one", () => {
    expect(wornPhrases(replies.slice(0, 2), { names })).toEqual([]);
    const about = ["Hanne Lund looks away now.", "Hanne Lund looks away again.", "Hanne Lund looks away."];
    expect(wornPhrases(about, { names })).toEqual([]);
  });

  it("leaves a person's own way of talking alone", () => {
    expect(wornPhrases(replies, { names, theirs: ["She lets out a slow breath before every answer."] })).toEqual([]);
  });

  it("keeps what was already worn, in order, and adds to it", () => {
    expect(wornPhrases(replies, { names, already: ["a beat of silence"] })).toEqual(["a beat of silence", "lets out a slow breath"]);
    expect(wornPhrases([], { already: ["a beat of silence"] })).toEqual(["a beat of silence"]);
  });

  it("cuts the clause a worn phrase sits in, and leaves a sentence behind", () => {
    const worn = ["lets out a slow breath"];
    expect(trimWorn(replies[0]!, worn)).toBe('Rain ticks on the glass. Hanne Lund sets the kettle down.\n\n[Hanne Lund] "You came back."');
    expect(trimWorn(replies[2]!, worn)).toBe('Hanne Lund crosses the room, and picks up the lamp.\n\n[Piet Oduya] "He lets out a slow breath every time."');
  });

  it("drops a sentence that was nothing but the phrase, yet never empties a paragraph", () => {
    const worn = ["lets out a slow breath"];
    expect(trimWorn("She lets out a slow breath. The door opens.", worn)).toBe("The door opens.");
    expect(trimWorn("She lets out a slow breath.", worn)).toBe("She lets out a slow breath.");
  });

  it("gives a reply back letter for letter when nothing in it is worn", () => {
    expect(trimWorn(replies[3]!, ["lets out a slow breath"])).toBe(replies[3]);
    expect(trimWorn(replies[0]!, [])).toBe(replies[0]);
  });

  it("finds the phrase across a line end and with a curly apostrophe", () => {
    expect(trimWorn("The room's air goes still, and she waits.", ["the room's air goes still"])).toBe("She waits.");
    expect(trimWorn("The room’s air goes still, and she waits.", ["the room's air goes still"])).toBe("She waits.");
  });

  it("measures how worn a telling is", () => {
    const wear = wearOf(replies, { names });
    expect(wear.phrases).toBe(1);
    expect(wear.perThousand).toBeGreaterThan(0);
  });
});

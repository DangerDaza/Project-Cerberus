import { describe, expect, it } from "vitest";
import { addDrawn, countDrawn } from "../../src/server/tools/drawntest.ts";

// The replies here are made up for these tests.
const names = ["Hanne Lund", "Piet Oduya"];
const turn = (reply: string, failed = false) => ({ reply, failed });

describe("counting drawn messages", () => {
  it("counts a reply that set the written thing apart, and whether it is the kind that was read", () => {
    const c = countDrawn(
      [turn("The phone lights up.\n\n[text from Piet Oduya]\nRunning late."), turn("She unfolds it.\n\n[note]\nBACK AT FOUR"), turn("She reads the letter. It says he is sorry.")],
      ["text", "letter", "letter"],
      names,
    );
    expect(c.asked).toBe(3);
    expect(c.drew).toBe(2);
    expect(c.rightKind).toBe(1);
    expect(c.byKind.text).toEqual({ asked: 1, right: 1 });
    expect(c.byKind.letter).toEqual({ asked: 2, right: 0 });
    expect(c.drawn).toBe(2);
    expect(c.named).toBe(1);
  });

  it("counts what went wrong: markup, a mark the page does not know, an empty one, and drawing where nothing was read", () => {
    const c = countDrawn(
      [turn('<div class="sms">Running late.</div>'), turn("[phone screen] Running late."), turn("[sign]"), turn('[Hanne Lund] "Tea?"\n\n[note]\nMILK'), turn("", true)],
      ["text", "text", "sign", "", "text"],
      names,
    );
    expect(c.markup).toBe(1);
    expect(c.unknownMarks).toBe(1);
    expect(c.empty).toBe(1);
    expect(c.plain).toBe(1);
    expect(c.drewUnasked).toBe(1);
    expect(c.failed).toBe(1);
  });

  it("does not take someone the narrator brought in for an unknown mark", () => {
    expect(countDrawn([turn('[Mrs Okafor] "Morning."')], [""], names).unknownMarks).toBe(0);
  });

  it("adds tellings up", () => {
    const one = countDrawn([turn("[sign]\nNO ENTRY")], ["sign"], names);
    const sum = addDrawn([one, one]);
    expect(sum.asked).toBe(2);
    expect(sum.byKind.sign).toEqual({ asked: 2, right: 2 });
  });
});

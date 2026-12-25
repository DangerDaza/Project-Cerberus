// A long story is drawn from its newest part: how much is held back, and when.

import { describe, expect, it } from "vitest";
import { firstDrawn, heldAfterMore, heldAtOpen, NEWEST, SPARE } from "../../src/web/play/earlier.ts";

describe("how much of a long story is drawn", () => {
  it("draws a story whole until there is enough before the newest part to be worth a row saying so", () => {
    expect(heldAtOpen(0)).toBe(0);
    expect(heldAtOpen(NEWEST)).toBe(0);
    expect(heldAtOpen(NEWEST + SPARE - 1)).toBe(0);
    expect(heldAtOpen(NEWEST + SPARE)).toBe(SPARE);
  });

  it("draws the newest lines of a long one and holds the rest", () => {
    expect(heldAtOpen(2_000)).toBe(2_000 - NEWEST);
    expect(2_000 - firstDrawn(2_000, heldAtOpen(2_000))).toBe(NEWEST);
  });

  it("brings back as many again with each Show earlier, and the last few with the last of them", () => {
    let held = heldAtOpen(NEWEST * 3 + SPARE - 1);
    expect(held).toBe(NEWEST * 2 + SPARE - 1);
    held = heldAfterMore(held);
    expect(held).toBe(NEWEST + SPARE - 1);
    // Fewer than a row's worth would be left, so they come too.
    held = heldAfterMore(held);
    expect(held).toBe(0);
    expect(heldAfterMore(0)).toBe(0);
  });

  it("keeps what is held where it is while the story grows, so nothing above the reader moves", () => {
    const held = heldAtOpen(500);
    expect(firstDrawn(500, held)).toBe(held);
    expect(firstDrawn(502, held)).toBe(held);
    expect(firstDrawn(900, held)).toBe(held);
  });

  it("keeps it there through an Undo or two, and counts again only when hardly a row is left", () => {
    const held = heldAtOpen(500);
    expect(firstDrawn(498, held)).toBe(held);
    expect(firstDrawn(held + SPARE, held)).toBe(held);
    // So much has been undone that fewer than a row's worth is drawn: the newest part is counted afresh.
    const total = held + SPARE - 1;
    expect(firstDrawn(total, held)).toBe(heldAtOpen(total));
    expect(total - firstDrawn(total, held)).toBe(NEWEST);
    // And what it settles on stays settled.
    const settled = firstDrawn(total, held);
    expect(firstDrawn(total, settled)).toBe(settled);
  });

  it("draws everything once nothing is held", () => {
    expect(firstDrawn(5_000, 0)).toBe(0);
    expect(firstDrawn(3, 0)).toBe(0);
  });
});

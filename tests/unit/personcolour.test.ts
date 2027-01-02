// The colour each person of a story is drawn in.

import { describe, expect, it } from "vitest";
import { apart, contrast, seen } from "../../src/shared/colour.ts";
import { colourOf, PERSON_READABLE, pickedColour, readableOn } from "../../src/shared/personcolour.ts";
import { cleanStoryLook, inColour, STORY_LOOK } from "../../src/shared/storylook.ts";
import { THEMES } from "../../src/shared/theme-list.ts";

describe("the colour someone is drawn in", () => {
  it("can be read on every theme that ships, for whoever the app picks one for", () => {
    for (const theme of THEMES) for (let id = 1; id <= 60; id++) expect(contrast(colourOf({ id, colour: "" }, "x", theme), theme.ground), `${theme.id} ${id}`).toBeGreaterThanOrEqual(PERSON_READABLE);
  });

  it("is never picked near what Evil or Chaos did", () => {
    for (const theme of THEMES) {
      for (let id = 1; id <= 60; id++) {
        const colour = pickedColour(id, theme);
        expect(apart(colour, theme.evil), `${theme.id} ${id} evil`).toBeGreaterThan(0.08);
        expect(apart(colour, theme.chaos), `${theme.id} ${id} chaos`).toBeGreaterThan(0.08);
      }
    }
  });

  it("differs between the first few people of a world", () => {
    const on = THEMES[0]!;
    const first = [1, 2, 3, 4, 5, 6].map((id) => pickedColour(id, on));
    for (const a of first) for (const b of first) if (a !== b) expect(apart(a, b)).toBeGreaterThan(0.03);
    expect(new Set(first).size).toBe(6);
  });

  it("is the one they were given, made readable only when it cannot be read", () => {
    const on = THEMES[0]!;
    expect(colourOf({ id: 1, colour: "#c9a0dc" }, "x", on)).toBe("#c9a0dc");
    const dark = colourOf({ id: 1, colour: "#301050" }, "x", on);
    expect(dark).not.toBe("#301050");
    expect(contrast(dark, on.ground)).toBeGreaterThanOrEqual(PERSON_READABLE);
    expect(Math.abs(seen(dark).hue - seen("#301050").hue)).toBeLessThan(25);
    expect(contrast(readableOn("#ffff00", "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(PERSON_READABLE);
  });

  it("is always the same for a name nobody in the world goes by", () => {
    const on = THEMES[0]!;
    expect(colourOf(undefined, "The Ferryman", on)).toBe(colourOf(undefined, " the ferryman ", on));
  });
});

describe("how a story is drawn", () => {
  it("is the Doom Scroll in rows until something else is picked, and never something unknown", () => {
    expect(cleanStoryLook(null)).toEqual(STORY_LOOK);
    expect(cleanStoryLook({ chat: "bubbles", cast: "yes" })).toEqual(STORY_LOOK);
    expect(cleanStoryLook({ chat: "words", cast: false })).toEqual({ chat: "words", cast: false, scene: "none" });
    expect(inColour({ chat: "cards", cast: true, scene: "none" })).toBe(true);
    expect(inColour({ chat: "words", cast: true, scene: "none" })).toBe(false);
  });
});

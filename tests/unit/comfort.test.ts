import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMFORT_NAMES, COMFORT_OFF, comfortIsOff, comfortVars, lessMotion, READ_FROM_THEME, readComfort, SAID_WRITING, saidAtEnd, spoken, TEXT_SIZES, type Comfort } from "../../src/shared/comfort.ts";
import { THEMES } from "../../src/shared/theme-list.ts";
import { themeVars } from "../../src/shared/themes.ts";

// Comfort is laid over whatever theme is on. Switched off it must change
// nothing at all; switched on it works from the theme's own sizes.

const on = (change: Partial<Comfort>): Comfort => ({ ...COMFORT_OFF, ...change });
const black = themeVars(THEMES.find((t) => t.id === "black")!);
const px = (value: string | undefined): number => Number.parseFloat(value ?? "");

describe("comfort, switched off", () => {
  it("lays nothing over any theme", () => {
    for (const theme of THEMES) expect(comfortVars(COMFORT_OFF, themeVars(theme))).toEqual({});
    expect(comfortIsOff(COMFORT_OFF)).toBe(true);
    expect(lessMotion(COMFORT_OFF, false)).toBe(false);
  });

  it("is what anything it cannot read is taken for", () => {
    for (const kept of [null, undefined, "big", 7, [], {}, { text: 9000, room: "vast", motion: "wild", say: "everything", easyFace: "yes", focus: 1, way: "on" }]) {
      expect(readComfort(kept)).toEqual(COMFORT_OFF);
    }
  });

  it("reads the old \"nothing\" as being told when a reply starts and ends", () => {
    expect(readComfort({ say: "nothing" }).say).toBe("status");
  });

  it("reads back exactly what was kept", () => {
    const kept: Comfort = { text: 150, room: "most", easyFace: true, motion: "less", focus: true, way: true, say: "reply" };
    expect(readComfort(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    expect(comfortIsOff(kept)).toBe(false);
    // One good choice is kept even where the rest cannot be read.
    expect(readComfort({ text: 130, room: 3 })).toEqual(on({ text: 130 }));
  });
});

describe("the size of the letters", () => {
  it("multiplies every size the theme gives, in every theme", () => {
    for (const theme of THEMES) {
      const vars = themeVars(theme);
      for (const size of TEXT_SIZES.filter((s) => s !== 100)) {
        const out = comfortVars(on({ text: size }), vars);
        for (const name of ["--size", "--size-story", "--small", "--size-head", "--size-index", "--size-name"]) {
          expect(px(out[name]), `${theme.name} ${name} at ${size}`).toBeCloseTo((px(vars[name]) * size) / 100, 1);
        }
        expect(out["--text-scale"]).toBe(String(size / 100));
      }
    }
  });

  it("goes up to twice the size, which is as far as the guidance asks a page to bear", () => {
    expect(Math.max(...TEXT_SIZES)).toBe(200);
    expect(px(comfortVars(on({ text: 200 }), black)["--size-story"])).toBe(px(black["--size-story"]) * 2);
  });

  it("widens the column half as fast as the letters grow", () => {
    const column = px(black["--column"]);
    expect(px(comfortVars(on({ text: 200 }), black)["--column"])).toBe(Math.round(column * 1.5));
    expect(px(comfortVars(on({ text: 150 }), black)["--column"])).toBe(Math.round(column * 1.25));
  });

  it("leaves a name the theme gives no size for as the theme has it", () => {
    const out = comfortVars(on({ text: 150 }), { "--size": "16px" });
    expect(out["--size"]).toBe("24px");
    expect(out["--size-story"]).toBeUndefined();
    expect(out["--column"]).toBeUndefined();
  });

  it("touches nothing but letters and the column", () => {
    const out = comfortVars(on({ text: 150 }), black);
    for (const name of ["--lead", "--lead-story", "--track", "--word-gap", "--para", "--type", "--focus-line"]) expect(out[name]).toBeUndefined();
  });
});

describe("room in the text", () => {
  it("at its most gives at least what a page must bear: lines 1.5, letters 0.12, words 0.16, paragraphs twice the letters", () => {
    for (const theme of THEMES) {
      const vars = themeVars(theme);
      const out = comfortVars(on({ room: "most" }), vars);
      expect(Number(out["--lead"]), theme.name).toBeGreaterThanOrEqual(1.5);
      expect(Number(out["--lead-story"]), theme.name).toBeGreaterThanOrEqual(1.5);
      expect(Number(out["--lead-story"]), theme.name).toBeLessThanOrEqual(2);
      expect(Number.parseFloat(out["--track"]!), theme.name).toBeGreaterThanOrEqual(0.12);
      expect(out["--word-gap"]).toBe("0.16em");
      expect(px(out["--para"]), theme.name).toBeGreaterThanOrEqual(px(vars["--size-story"]) * 2);
    }
  });

  it("always opens the lines further than the theme had them, and 'more' is between the theme and 'most'", () => {
    for (const theme of THEMES) {
      const vars = themeVars(theme);
      const more = comfortVars(on({ room: "more" }), vars);
      const most = comfortVars(on({ room: "most" }), vars);
      expect(Number(more["--lead-story"]), theme.name).toBeGreaterThan(Math.min(Number(vars["--lead-story"]), 1.85));
      expect(Number(most["--lead-story"]), theme.name).toBeGreaterThanOrEqual(Number(more["--lead-story"]));
      expect(more["--word-gap"]).toBe("0.08em");
      expect(Number.parseFloat(more["--track"]!)).toBeGreaterThanOrEqual(0.06);
    }
  });

  it("never closes up letters a theme already set wider", () => {
    expect(comfortVars(on({ room: "more" }), { ...black, "--track": "0.2em" })["--track"]).toBe("0.2em");
  });

  it("measures the gap after a paragraph from the letters as comfort has sized them", () => {
    const story = px(black["--size-story"]);
    expect(px(comfortVars(on({ room: "most", text: 150 }), black)["--para"])).toBe(Math.round(story * 1.5 * 2));
  });
});

describe("the rest of comfort", () => {
  it("puts one easy typeface in place of the theme's, headings too", () => {
    const out = comfortVars(on({ easyFace: true }), black);
    expect(out["--type"]).toContain("Atkinson Hyperlegible");
    expect(out["--type-head"]).toBe(out["--type"]);
  });

  it("draws the focus line at least three pixels thick, never thinner than the theme's own line", () => {
    const out = comfortVars(on({ focus: true }), black);
    expect(out["--focus-line"]).toBe("max(var(--rule), 3px)");
    expect(out["--focus-field"]).toBe("3px");
  });

  it("stills what moves when asked to, or when the device asks and it was left to the device", () => {
    expect(lessMotion(on({ motion: "less" }), false)).toBe(true);
    expect(lessMotion(on({ motion: "device" }), true)).toBe(true);
    expect(lessMotion(on({ motion: "device" }), false)).toBe(false);
    // Someone whose device asks for less can still have the red between pages in Cerberus.
    expect(lessMotion(on({ motion: "full" }), true)).toBe(false);
  });

  it("only ever sets names it clears first, so nothing is multiplied twice", () => {
    const all = comfortVars({ text: 200, room: "most", easyFace: true, motion: "less", focus: true, way: true, say: "reply" }, black);
    for (const name of Object.keys(all)) expect(COMFORT_NAMES as readonly string[]).toContain(name);
    for (const name of READ_FROM_THEME) expect(COMFORT_NAMES as readonly string[]).toContain(name);
  });
});

describe("what a screen reader is told as a reply is written", () => {
  const reply = ['The lamp gutters.', '[Hanne Lund] "Did you **hear** that?"', '[Hanne Lund] "There. Again."', "Nobody answers."].join("\n\n");

  it("says the writing has started, and how it ended", () => {
    expect(SAID_WRITING).toBe("The narrator is writing.");
    expect(saidAtEnd("status", "done", reply)).toBe("The reply is finished.");
    expect(saidAtEnd("status", "stopped", reply)).toBe("The reply was stopped.");
    expect(saidAtEnd("reply", "failed", reply)).toBe("The reply could not be written.");
  });

  it("reads the finished reply out only where that was chosen, with who is speaking said once", () => {
    expect(saidAtEnd("reply", "done", reply, ["Hanne Lund"])).toBe('The reply is finished. The lamp gutters. Hanne Lund says: "Did you hear that?" "There. Again." Nobody answers.');
    expect(spoken("")).toBe("");
    expect(saidAtEnd("reply", "done", "   ")).toBe("The reply is finished.");
  });
});

describe("the stylesheet", () => {
  const css = readFileSync(new URL("../../src/web/styles.css", import.meta.url), "utf8");

  it("starts every name comfort adds at a value that changes nothing", () => {
    const root = css.slice(css.indexOf(":root {"), css.indexOf("/* ---- plain type"));
    expect(root).toMatch(/--text-scale:\s*1;/);
    expect(root).toMatch(/--word-gap:\s*normal;/);
    expect(root).toMatch(/--focus-line:\s*var\(--rule\);/);
    expect(root).toMatch(/--focus-field:\s*1px;/);
  });

  it("stops the same things for 'less motion' as it does when the device asks", () => {
    const device = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {"));
    const block = device.slice(0, device.indexOf("\n}\n") + 3);
    const whenDeviceAsks = [...block.matchAll(/:root:not\(\[data-motion="full"\]\) (\.[\w-]+)/g)].map((m) => m[1]).sort();
    const whenChosen = [...css.matchAll(/:root\[data-motion="less"\] (\.[\w-]+)/g)].map((m) => m[1]).sort();
    expect(whenDeviceAsks.length).toBeGreaterThan(0);
    expect(whenChosen).toEqual(whenDeviceAsks);
    // Nothing in the device's list is left able to move when all of it was chosen... and nothing escapes the choice.
    expect(block).not.toMatch(/^\s{2}\.[\w-]+/m);
  });
});

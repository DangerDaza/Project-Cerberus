import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { groupsFor, partIn, SETTINGS_GROUPS } from "../../src/web/screens/settingsOrder.ts";

// The order of Settings: one list says which parts there are and
// where each stands, and the page has to have a part for every line of it.

const read = (file: string): string => readFileSync(new URL(`../../src/web/screens/${file}`, import.meta.url), "utf8");
const parts = SETTINGS_GROUPS.flatMap((g) => g.parts.map(([id]) => id));

describe("the order of Settings", () => {
  it("names every part once, and every group has something in it", () => {
    expect(new Set(parts).size).toBe(parts.length);
    expect(new Set(SETTINGS_GROUPS.map((g) => g.id)).size).toBe(SETTINGS_GROUPS.length);
    for (const g of SETTINGS_GROUPS) expect(g.parts.length).toBeGreaterThan(0);
  });

  it("gives no group a name that holds the name of a part, so a heading is found by its own words", () => {
    const page = ["Settings.tsx", "Presets.tsx", "AiSwitches.tsx", "Prompts.tsx", "PromptLog.tsx", "Core.tsx", "Extensions.tsx"].map(read).join("\n");
    const headings = [...page.matchAll(/<h3>([^<{]+)<\/h3>/g)].map((m) => m[1]!.toLowerCase());
    expect(headings.length).toBeGreaterThan(10);
    for (const g of SETTINGS_GROUPS) {
      for (const h of headings) expect(g.name.toLowerCase(), `"${g.name}" holds "${h}"`).not.toContain(h);
    }
  });

  it("has a part on the page for every line of the list, and no part the list leaves out", () => {
    const page = ["Settings.tsx", "Presets.tsx", "AiSwitches.tsx", "Prompts.tsx", "PromptLog.tsx", "Core.tsx", "Extensions.tsx"].map(read).join("\n");
    const drawn = [...page.matchAll(/id="settings-([a-z-]+)"/g)].map((m) => m[1]!);
    expect([...drawn].sort()).toEqual([...parts].sort());
  });

  it("draws the parts of Settings.tsx in the order the list gives them", () => {
    const page = read("Settings.tsx");
    const own = new Set([...page.matchAll(/id="settings-([a-z-]+)"/g)].map((m) => m[1]!));
    const drawn = [...page.matchAll(/id="settings-([a-z-]+)"|<(Presets|AiSwitches|Prompts|PromptLog|Core|Extensions)Section[ /]/g)].map((m) => m[1] ?? { Presets: "presets", AiSwitches: "switches", Prompts: "prompts", PromptLog: "log", Core: "core", Extensions: "extensions" }[m[2]!]!);
    expect(own.size).toBeGreaterThan(10);
    expect(drawn).toEqual(parts);
  });

  it("wraps every part in a <Part> of its own name, so that only the one picked is shown", () => {
    const page = read("Settings.tsx");
    const wrapped = [...page.matchAll(/<Part id="([a-z-]+)">\s*<(?:section className="section" id="settings-([a-z-]+)"|(Presets|AiSwitches|Prompts|PromptLog|Core|Extensions)Section)/g)];
    expect(wrapped.map((m) => m[1])).toEqual(parts);
    for (const m of wrapped) if (m[2]) expect(m[2]).toBe(m[1]);
  });

  it("leaves nothing out on another device", () => {
    const away = groupsFor(true).flatMap((g) => g.parts.map(([id]) => id));
    expect(away).toEqual(parts);
    expect(groupsFor(false).flatMap((g) => g.parts.map(([id]) => id))).toEqual(parts);
    expect(groupsFor(true).find((g) => g.id === "pc")!.name).not.toBe(groupsFor(false).find((g) => g.id === "pc")!.name);
  });

  it("reads which part an address asks for, as its own page and as one of a story's", () => {
    expect(partIn("#/settings/voices")).toBe("voices");
    expect(partIn("#/world/w1/story/3/settings/tracker")).toBe("tracker");
    expect(partIn("#/settings")).toBeNull();
    expect(partIn("#/world/w1/story/3/settings")).toBeNull();
    // A part that is not there is no part: the first one is shown.
    expect(partIn("#/settings/nothing-of-the-kind")).toBeNull();
    expect(partIn("#/world/w1/people")).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_TUNING } from "../../src/shared/rules.ts";
import { PACE_NUMBERS, paceOf } from "../../src/shared/pace.ts";
import { ALSO_CALLED, FIRST_SECTION, MOVED_PARTS, partWord, placeIn, sectionOf, SETTINGS_HALVES, SETTINGS_SECTIONS } from "../../src/web/screens/settingsOrder.ts";

// The order of Settings: one list says which sections there are and what
// stands on the page of each, and the page has to have something for every
// line of it.

const read = (file: string): string => readFileSync(new URL(`../../src/web/screens/${file}`, import.meta.url), "utf8");
const parts = SETTINGS_SECTIONS.flatMap((s) => s.parts.map(([id]) => id));
/** Every file a part of Settings is drawn in. */
const PAGES = ["Settings.tsx", "SettingsHeads.tsx", "SettingsRules.tsx", "Meaning.tsx", "Presets.tsx", "AiSwitches.tsx", "Prompts.tsx", "PromptLog.tsx", "Core.tsx", "Extensions.tsx"];

describe("the order of Settings", () => {
  it("names every section and every part once, and every section has something in it", () => {
    expect(new Set(parts).size).toBe(parts.length);
    expect(new Set(SETTINGS_SECTIONS.map((s) => s.id)).size).toBe(SETTINGS_SECTIONS.length);
    expect(new Set(SETTINGS_SECTIONS.map((s) => s.name)).size).toBe(SETTINGS_SECTIONS.length);
    for (const s of SETTINGS_SECTIONS) {
      expect(s.parts.length).toBeGreaterThan(0);
      expect(s.about).not.toBe("");
    }
  });

  it("is thirteen sections in two halves, a world's first", () => {
    expect(SETTINGS_SECTIONS.map((s) => s.name)).toEqual(["AI", "Writing", "Memory", "Evil and Chaos", "Extras", "Rules", "Advanced", "Appearance", "Voice", "Pictures", "Phone link", "Extensions", "Backups and updates"]);
    expect(SETTINGS_HALVES.map(([half]) => half)).toEqual(["world", "all"]);
    const halves = SETTINGS_SECTIONS.map((s) => s.of);
    expect(halves.lastIndexOf("world")).toBeLessThan(halves.indexOf("all"));
  });

  it("gives no section the id of a part, unless that part is its own first one", () => {
    for (const s of SETTINGS_SECTIONS) {
      const home = sectionOf(s.id);
      if (home === undefined) continue;
      expect(home, `the part "${s.id}" is in another section`).toBe(s.id);
      expect(s.parts[0]![0]).toBe(s.id);
    }
  });

  it("has something on the page for every part of the list, and nothing the list leaves out", () => {
    const page = PAGES.map(read).join("\n");
    const drawn = new Set([...page.matchAll(/\bid="settings-([a-z-]+)"|\bpart="([a-z-]+)"/g)].map((m) => m[1] ?? m[2]!));
    expect([...drawn].sort()).toEqual([...parts].sort());
  });

  it("has a page for every section, in the order of the list", () => {
    const pages = [...read("Settings.tsx").matchAll(/<SectionPage id="([a-z-]+)">/g)].map((m) => m[1]);
    expect(pages).toEqual(SETTINGS_SECTIONS.map((s) => s.id));
  });

  it("reads where an address leads: a section, one row of a section, or a part that has moved", () => {
    expect(placeIn("#/settings/memory")).toEqual({ section: "memory", part: null });
    expect(placeIn("#/settings/tracker")).toEqual({ section: "memory", part: "tracker" });
    expect(placeIn("#/settings/voices")).toEqual({ section: "voice", part: "voices" });
    expect(placeIn("#/settings/devices")).toEqual({ section: "phone", part: "devices" });
    // A word that is both is the section: its page opens at the top.
    expect(placeIn("#/settings/heads")).toEqual({ section: "heads", part: null });
    // The narrator's and Sibyl's own parts are lines of one table now, and fresh material is two rows.
    expect(placeIn("#/settings/narrator")).toEqual({ section: "ai", part: "jobs" });
    expect(placeIn("#/settings/sibyl")).toEqual({ section: "ai", part: "jobs" });
    expect(placeIn("#/settings/fresh")).toEqual({ section: "writing", part: "gestures" });
    expect(placeIn("#/settings")).toBeNull();
    // What is not there is nowhere: the first section is shown.
    expect(placeIn("#/settings/nothing-of-the-kind")).toBeNull();
    expect(placeIn("#/world/w1/people")).toBeNull();
    expect(FIRST_SECTION).toBe("ai");
  });

  it("leads every moved part to one that is there, and gives other words only to parts that are there", () => {
    for (const [old, now] of Object.entries(MOVED_PARTS)) {
      expect(parts).not.toContain(old);
      expect(parts).toContain(now);
    }
    for (const id of Object.keys(ALSO_CALLED)) expect(parts).toContain(id);
    expect(partWord("links")).toBe("Relationships");
    expect(partWord("inventory")).toBe("Inventory");
  });
});

describe("how often Evil and Chaos act", () => {
  it("calls the numbers Cerberus starts with Sometimes, for both", () => {
    expect(paceOf("evil", DEFAULT_TUNING)).toBe("sometimes");
    expect(paceOf("chaos", DEFAULT_TUNING)).toBe("sometimes");
  });

  it("knows each of its own three again, and says nothing of numbers that are somebody's own", () => {
    for (const head of ["evil", "chaos"] as const) {
      for (const pace of ["rarely", "sometimes", "often"] as const) expect(paceOf(head, { ...DEFAULT_TUNING, ...PACE_NUMBERS[head][pace] })).toBe(pace);
    }
    expect(paceOf("evil", { ...DEFAULT_TUNING, evilWait: DEFAULT_TUNING.evilWait + 1 })).toBeNull();
    // One head's pace says nothing of the other's numbers.
    expect(paceOf("chaos", { ...DEFAULT_TUNING, evilWait: DEFAULT_TUNING.evilWait + 1 })).toBe("sometimes");
  });

  it("changes one head's numbers only", () => {
    expect(Object.keys(PACE_NUMBERS.evil.often).every((k) => k.startsWith("evil"))).toBe(true);
    expect(Object.keys(PACE_NUMBERS.chaos.often).every((k) => k.startsWith("chaos"))).toBe(true);
  });
});

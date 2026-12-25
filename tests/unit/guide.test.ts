// The guide is data. These tests keep it honest: every way from one chapter
// to another leads somewhere, every chapter says where its part is found, and
// a chapter about a part this copy does not have is not shown.

import { describe, expect, it } from "vitest";
import { chaptersFor, GUIDE, type GuideBlock } from "../../src/web/guide/chapters.ts";

const all = GUIDE.flatMap((g) => g.chapters);
const none = { tracker: false, lorebooks: false, voices: false, cards: false };
const every = { tracker: true, lorebooks: true, voices: true, cards: true };

const textOf = (b: GuideBlock): string[] => ("p" in b ? [b.p] : "h" in b ? [b.h] : "list" in b ? b.list : "steps" in b ? b.steps : "where" in b ? [b.where] : [b.young]);

describe("the guide", () => {
  it("gives every chapter an address of its own, a title and one line", () => {
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    for (const c of all) {
      expect(c.id).toMatch(/^[a-z]+$/);
      expect(c.title).not.toBe("");
      expect(c.line.endsWith(".")).toBe(true);
      expect(c.body.length).toBeGreaterThan(1);
    }
  });

  it("covers what Cerberus does: the heads, Knives, the tracker, presets, lorebooks, the rule book and themes among them", () => {
    for (const id of ["start", "ai", "story", "worlds", "memory", "quests", "tracker", "people", "secrets", "heads", "knives", "moves", "plots", "presets", "lorebooks", "rulebook", "themes", "devices", "files"]) {
      expect(all.some((c) => c.id === id), id).toBe(true);
    }
  });

  it("says in every chapter but the first where the part is found", () => {
    for (const c of all.filter((x) => x.id !== "start")) expect(c.body.some((b) => "where" in b), c.id).toBe(true);
  });

  it("only leads to chapters that exist, and never from an always-shown chapter to one that may be missing", () => {
    const ids = new Set(all.map((c) => c.id));
    const optional = new Set(all.filter((c) => c.needs).map((c) => c.id));
    for (const c of all) {
      for (const text of c.body.flatMap(textOf)) {
        for (const m of text.matchAll(/\[\[([^\]|]+)\|[^\]]+\]\]/g)) {
          expect(ids.has(m[1]!), `${c.id} leads to ${m[1]}`).toBe(true);
          if (!c.needs) expect(optional.has(m[1]!), `${c.id} leads to ${m[1]}, which is not in every copy`).toBe(false);
        }
        // Stars come in pairs, or a whole line would be drawn as a screen's words.
        expect((text.match(/\*/g) ?? []).length % 2, `${c.id}: ${text}`).toBe(0);
      }
    }
  });

  it("leaves out the chapter of a part this copy does not have, and shows it where the part is there", () => {
    const without = chaptersFor(none).flatMap((g) => g.chapters.map((c) => c.id));
    const withAll = chaptersFor(every).flatMap((g) => g.chapters.map((c) => c.id));
    expect(without).not.toContain("tracker");
    expect(without).not.toContain("lorebooks");
    expect(without).not.toContain("voices");
    expect(without).not.toContain("cards");
    expect(withAll).toEqual(all.map((c) => c.id));
    expect(chaptersFor({ ...none, tracker: true }).flatMap((g) => g.chapters.map((c) => c.id))).toContain("tracker");
    // No group is left with a heading and nothing under it.
    for (const g of chaptersFor(none)) expect(g.chapters.length).toBeGreaterThan(0);
  });

  it("names nobody and no folder on anyone's PC", () => {
    const words = JSON.stringify(GUIDE);
    expect(words).not.toMatch(/[A-Z]:\\\\|\/home\/|\/Users\//);
  });
});

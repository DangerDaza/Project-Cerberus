// The tags of a world: the set every world starts with, and a world's own
// list once it has changed one; and the Atlas's pages, in their three groups.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_TAG_CARDS, STARTER_CONDITIONS, type ConditionCard } from "../../src/shared/rules.ts";
import type { AppState } from "../../src/shared/types.ts";
import { resetTagCards, setTagCards, tagCards, tagCardsView } from "../../src/server/rules/tagcards.ts";
import { giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
import { ATLAS, atlasFor, chapterWord } from "../../src/web/atlas/chapters.ts";
import { makeTestApp, personId, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
});
afterEach(() => t.cleanup());

const own: ConditionCard = { name: "Homesick", rank: "feeling", must: "Bring up home", cant: "Settle in", endsWhen: "They go home", changes: "" };

describe("the tags of a world", () => {
  it("starts with the set every world has, and says it has changed nothing", () => {
    expect(tagCardsView(t.world)).toEqual({ cards: [...STARTER_CONDITIONS], changed: false });
  });

  it("keeps a reworded tag, one of its own and one taken off the list", () => {
    const list = tagCards(t.world)
      .filter((c) => c.name !== "Smitten")
      .map((c) => (c.name === "Hurt" ? { ...c, must: "  Favour the other side  " } : c));
    const view = setTagCards(t.world, [...list, own]);
    expect(view.changed).toBe(true);
    expect(view.cards.find((c) => c.name === "Hurt")?.must).toBe("Favour the other side");
    expect(view.cards.some((c) => c.name === "Smitten")).toBe(false);
    expect(view.cards.at(-1)).toEqual(own);
    expect(tagCards(t.world)).toEqual(view.cards);
  });

  it("refuses a list it cannot use, in plain words, and keeps what it had", () => {
    expect(() => setTagCards(t.world, "Hurt")).toThrow(/list/);
    expect(() => setTagCards(t.world, [{ ...own, name: "" }])).toThrow(/name/);
    expect(() => setTagCards(t.world, [{ ...own, endsWhen: "" }])).toThrow(/ends it/);
    expect(() => setTagCards(t.world, [own, { ...own, name: "homesick" }])).toThrow(/Two tags/);
    expect(() => setTagCards(t.world, Array.from({ length: MAX_TAG_CARDS + 1 }, (_, i) => ({ ...own, name: `Tag ${i}` })))).toThrow(new RegExp(String(MAX_TAG_CARDS)));
    expect(tagCardsView(t.world).changed).toBe(false);
  });

  it("puts the starting set back", () => {
    setTagCards(t.world, [own]);
    expect(resetTagCards(t.world)).toEqual({ cards: [...STARTER_CONDITIONS], changed: false });
  });

  it("leaves a tag somebody already has as it was given", () => {
    const sarah = personId(t.world, "Sarah");
    const hurt = STARTER_CONDITIONS.find((c) => c.name === "Hurt")!;
    giveCondition(t.world, { ...hurt, cause: "", target: "the left hand", how: "", strength: 2, seen: "open" }, { personId: sarah, origin: "player", since: "" });
    setTagCards(t.world, [{ ...hurt, must: "Something else" }]);
    expect(listConditions(t.world.rules.open, { personId: sarah }).map((c) => c.must)).toEqual([hurt.must]);
  });
});

describe("the Atlas's pages", () => {
  const app = (on: Partial<AppState>): AppState => ({ days: false, truth: false, seeds: false, word: false, ...on }) as AppState;
  const words = (on: Partial<AppState>, byBook: boolean): string[][] => atlasFor(app(on), { byBook }).map((g) => g.chapters.map((c) => c.word));

  it("is three groups, with what is switched off or not of this world left out", () => {
    expect(ATLAS.map((g) => g.name)).toEqual(["Characters and places", "What is happening", "Lore and rules"]);
    expect(words({}, false)).toEqual([
      ["Characters", "Places", "Maps", "Relationships", "Tags"],
      ["Scene tracker", "History", "Rumours", "Plots", "Big changes", "Revenge", "Memory"],
      ["Lorebooks", "Random events", "About this world"],
    ]);
  });

  it("adds Schedules, Mystery, Homebrew and the World builder where they are wanted", () => {
    const all = words({ days: true, truth: true, seeds: true }, true).flat();
    expect(all).toEqual(expect.arrayContaining(["Schedules", "Mystery", "Homebrew", "World builder"]));
    expect(all).toHaveLength(19);
  });

  it("keeps the page that is open in the list whatever is switched on", () => {
    expect(atlasFor(app({}), { byBook: false }, "rulebook").flatMap((g) => g.chapters.map((c) => c.word))).toContain("Homebrew");
  });

  it("no longer has the pages that went to a character's own page", () => {
    const all = ATLAS.flatMap((g) => g.chapters.map((c) => c.word));
    for (const gone of ["Inventory", "Quests", "What you have heard", "Reputation", "At this hour", "Knives and chance", "Rule book"]) expect(all).not.toContain(gone);
    expect(new Set(all).size).toBe(all.length);
    expect(chapterWord("tags")).toBe("Tags");
  });
});

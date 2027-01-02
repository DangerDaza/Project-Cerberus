import { describe, expect, it } from "vitest";
import { PERSON_STORY, PERSON_TABS, PERSON_WHO, personInAddress } from "../../src/web/people/tabs.ts";

// A character's page: its two rows of tabs, and the address that opens a
// character at one of them.

describe("the tabs of a character's page", () => {
  it("names every tab once, with a word and a line of what is in it", () => {
    expect(new Set(PERSON_TABS).size).toBe(PERSON_TABS.length);
    const words = [...PERSON_WHO, ...PERSON_STORY].map((t) => t.word);
    expect(new Set(words).size).toBe(words.length);
    for (const t of [...PERSON_WHO, ...PERSON_STORY]) {
      expect(t.word).not.toBe("");
      expect(t.about).toMatch(/\.$/);
    }
  });

  it("keeps what you write apart from what the story made", () => {
    expect(PERSON_WHO.map((t) => t.word)).toEqual(["Identity", "Appearance", "Dialogue", "Description", "Voice", "Attributes", "Secrets and Knives"]);
    expect(PERSON_STORY.map((t) => t.word)).toEqual(["Tags", "Inventory", "Quests", "Relationships", "Memory", "Reputation"]);
  });
});

describe("the address of a character", () => {
  it("reads who is named, over the world or over a story", () => {
    expect(personInAddress("#/world/w1/people/12")).toEqual({ id: 12, storyId: null, tab: undefined, told: false });
    expect(personInAddress("#/world/w1/story/3/people/12/inventory")).toEqual({ id: 12, storyId: 3, tab: "inventory", told: false });
  });

  it("knows a tab by its own name and by the word on it", () => {
    expect(personInAddress("#/world/w1/people/4/relationships")?.tab).toBe("between");
    expect(personInAddress("#/world/w1/people/4/between")?.tab).toBe("between");
    expect(personInAddress("#/world/w1/people/4/reputation")?.tab).toBe("word");
    expect(personInAddress("#/world/w1/people/4/knives")?.tab).toBe("secrets");
    expect(personInAddress("#/world/w1/people/4/told")).toEqual({ id: 4, storyId: null, tab: "memory", told: true });
  });

  it("reads \"you\" as whoever is played, for the page to work out", () => {
    expect(personInAddress("#/world/w1/story/3/people/you/quests")).toEqual({ id: null, storyId: 3, tab: "quests", told: false });
    expect(personInAddress("#/world/w1/people/you/told")).toEqual({ id: null, storyId: null, tab: "memory", told: true });
  });

  it("opens the page without a tab when the word is not one, and nothing when nobody is named", () => {
    expect(personInAddress("#/world/w1/people/4/nonsense")).toEqual({ id: 4, storyId: null, tab: undefined, told: false });
    expect(personInAddress("#/world/w1/people")).toBeNull();
    expect(personInAddress("#/world/w1/places/4")).toBeNull();
  });
});

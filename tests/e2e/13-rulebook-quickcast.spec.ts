import { expect, test, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a stat block casts as a Bonus Action (docs/rulebook.md R228). A sheet with a Priest Acolyte's
// Divine Aid on it: the spell says it takes a Bonus Action, the action is there after it, and the others it is for are
// used up with it.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const left = (page: Page, what: string) => screen(page).locator(`[data-left="${what}"]`);

for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "on a computer", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test("a spell that is a Bonus Action of theirs says so, leaves the action, and is used up for all its spells", async ({ page, request }) => {
      const at = await openStory(page, request);
      const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
      await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
      const casting = {
        ability: "wis", level: 1, slots: [], pact: null, dc: 12, attack: null,
        quick: [{ name: "Divine Aid", day: 1 }],
        spells: [{ name: "Bless", per: -1, asLevel: 0, quick: "Divine Aid" }, { name: "Healing Word", per: -1, asLevel: 0, quick: "Divine Aid" }, { name: "Light", per: -1, asLevel: 0 }],
      };
      const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 12, initiative: 30 };
      await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 14, cha: 10 }, proficiency: 2, vitals, casting } }));
      await page.reload();
      await finished(page);
      await composer(page).fill("I step into the cellar. This comes to blows: against Ogre; for a fight in an open field.");
      await composer(page).press("Enter");
      await expect(screen(page)).toBeVisible({ timeout: 15_000 });

      await button(page, "Cast").click();
      await expect(spell(page, "Bless")).toContainText("Bonus Action");
      await expect(spell(page, "Light")).toContainText("Cantrip");
      await spell(page, "Bless").click();
      await button(page, "Cast Bless").click();
      await expect(screen(page)).toContainText("Sam Calloway casts Bless");
      await expect(left(page, "Bonus Action")).toHaveText("Bonus Action used");
      await expect(left(page, "Action")).toHaveText("Action");
      await button(page, "End turn").click();
      await expect(left(page, "Bonus Action")).toHaveText("Bonus Action", { timeout: 30_000 });
      await button(page, "Cast").click();
      await expect(spell(page, "Healing Word")).toContainText("Not now");
      await expect(spell(page, "Healing Word")).toHaveAttribute("title", "Divine Aid is used up until they finish a Long Rest.");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

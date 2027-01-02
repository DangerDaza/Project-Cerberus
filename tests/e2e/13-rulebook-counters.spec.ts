import { expect, test, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, finished, json, openStory } from "./helpers.ts";

// The rule book: an enemy answers a spell (docs/rulebook.md R231). A Mage has Protective Magic, and a spell of level 5
// cast at it comes to nothing: the action is gone, and the spell slot is not.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "on a computer", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test("a mage has a spell come to nothing, and the spell slot is still there", async ({ page, request }) => {
      const at = await openStory(page, request);
      const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
      await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
      const casting = { ability: "int", level: 9, slots: [0, 0, 0, 0, 1, 0, 0, 0, 0], pact: null, dc: 15, attack: null, spells: [{ name: "Hold Monster", per: 0, asLevel: 0 }, { name: "Light", per: 0, asLevel: 0 }] };
      const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 200, ac: 12, initiative: 30 };
      // A Constitution saving throw of 12 is less than the Mage's 14.
      const sheet = { scores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 }, proficiency: 4, vitals, attacks: [], casting };
      await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: sheet }));
      await page.reload();
      await finished(page);
      await composer(page).fill("I step into the cellar. This comes to blows: against Mage; for a fight in an open field.");
      await composer(page).press("Enter");
      await expect(screen(page)).toBeVisible({ timeout: 15_000 });
      await doorsOpen(page);

      await button(page, "Cast").click();
      await spell(page, "Hold Monster").click();
      await page.locator('[data-fighter-card="Mage"]').click();
      await button(page, "Cast Hold Monster").click();
      await expect(screen(page)).toContainText("Mage casts Counterspell", { timeout: 15_000 });
      await expect(screen(page)).toContainText("Sam Calloway begins to cast Hold Monster, and Mage's Counterspell unmakes it. Nothing comes of it.");
      await expect(screen(page)).toContainText("Protective Magic, a Reaction: no spell slot.");
      await expect(page.locator('[data-fighter-card="Mage"]')).not.toContainText("Paralyzed");
      await expect(screen(page).locator('[data-left="Action"]')).toHaveText("Action used");
      // The slot is still there on the next turn.
      await button(page, "End turn").click();
      await expect(screen(page).locator('[data-left="Action"]')).toHaveText("Action", { timeout: 30_000 });
      await button(page, "Cast").click();
      await expect(spell(page, "Hold Monster")).not.toContainText("None left");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

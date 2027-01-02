import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: an enemy takes its own Reaction when a blow lands (docs/rulebook.md R230). A knight parries; and a
// sheet with a Parry on it is offered it, as any other answer to a blow is.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 4, kind: "Slashing" }], rider: "" };

async function ready(page: Page, request: APIRequestContext, call: string, more: Record<string, unknown> = {}, ac = 11): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD], ...more } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

test("a knight turns a blow aside, and the next one finds no blade in its way", async ({ page, request }) => {
  // Sam's 12 and 7 are 19: a hit on Armor Class 18, and not on 20.
  await ready(page, request, "against Knight", { character: { cls: "class:fighter", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } } });
  const swing = async (): Promise<void> => {
    await button(page, "Attack").click();
    await screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: /^Longsword/ }).click();
    await page.locator('[data-fighter-card="Knight"]').click();
  };
  await swing();
  await button(page, "Walk up and attack").click();
  await expect(screen(page)).toContainText("Reaction. Knight uses Parry.", { timeout: 15_000 });
  await expect(screen(page)).toContainText("Sam Calloway misses Knight with Longsword. Parry answered it.");
  await expect(page.locator('[data-fighter-card="Knight"]')).toContainText("Unhurt");
  await swing();
  await button(page, "Attack Knight").click();
  await expect(page.locator('[data-fighter-card="Knight"]')).not.toContainText("Unhurt", { timeout: 15_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Parry on the player's own sheet is offered as the blow lands", async ({ page, request }) => {
    const parry = { name: "Parry", text: "Trigger: The singer is hit by a melee attack roll while holding a weapon. Response: The singer adds 2 to its AC against that attack, possibly causing it to miss.", reaction: true };
    // An Ogre's 12 and 6 are 18.
    await ready(page, request, "against Ogre", { acts: [parry] }, 17);
    await button(page, "End turn").click();
    const offer = page.locator("[data-fight-answer]");
    await expect(offer.locator('[data-answer="parry"]')).toHaveText("ParryIt would miss: 18 against Armor Class 19.", { timeout: 15_000 });
    await offer.locator('[data-answer="parry"]').click();
    await expect(offer).toHaveCount(0);
    await expect(screen(page)).toContainText("Reaction. Sam Calloway uses Parry.", { timeout: 15_000 });
    await expect(page.locator('[data-fighter-card="Sam Calloway"]')).toContainText("60 of 60");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

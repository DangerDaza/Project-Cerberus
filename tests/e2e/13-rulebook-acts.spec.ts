import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a stat block's Actions let a creature do besides attack (docs/rulebook.md R223). A Giant Spider
// throws its web by itself, and a button cuts whoever it holds out of it; a sheet with a breath on it has a button for
// that, which waits for a d6 once it is used.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Greatsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 2, sides: 6, plus: 4, kind: "Slashing" }], rider: "" };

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
  await button(page, "Change the map").click();
  await screen(page).locator('[data-told="none"]').click();
  await button(page, "Go on without a map").click();
  await expect(screen(page).locator("[data-map-area]")).toHaveCount(0);
}

test("a giant spider throws its web by itself, and a button cuts them out of it", async ({ page, request }) => {
  // Somebody who strikes this hard in armor this good: its bite seldom lands, so the web is what it goes for first.
  await ready(page, request, "against Giant Spider; for a fight in an open field", {}, 20);
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Sam Calloway is stuck fast in webbing, and cannot move until it is cut away.", { timeout: 30_000 });
  const cut = button(page, "Cut the web");
  await expect(cut).toBeVisible({ timeout: 20_000 });
  await expect(cut).toHaveAttribute("title", /^An attack at the web, in place of one at somebody: Armor Class 10, 5 Hit Points/);
  await expect(screen(page)).toContainText("stuck in a web, 5 HP");
  await cut.click();
  await expect(screen(page)).toContainText("Sam Calloway is free of it.");
  await expect(cut).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a breath on a sheet is a button, and is used up until a d6 brings it back", async ({ page, request }) => {
    // The d6 is a 3 here, so a breath that comes back on a 3 does.
    const breath = { name: "Fire Breath (Recharge 3–6)", text: "Dexterity Saving Throw: DC 15, each creature in a 15-foot Cone. Failure: 17 (5d6) Fire damage. Success: Half damage." };
    await ready(page, request, "against Ogre; for a fight in an open field", { acts: [breath] });
    await button(page, "Features").click();
    const uses = page.getByRole("group", { name: "Class features" });
    const row = uses.locator('.use-action[data-action="act/Fire Breath"]');
    await row.locator(".use-name").click();
    await row.getByRole("checkbox", { name: "Ogre" }).check();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await row.locator("[data-use-go]").click();
    await expect(row).toHaveAttribute("data-blocked", "");
    await expect(row.locator(".use-name")).toContainText("Fire Breath is used up. As each of their turns begins a d6 is rolled, and a 3 or higher brings it back.");
    await uses.getByRole("button", { name: "Close", exact: true }).click();
    // Five dice of 3, and its saving throw of 11 falls short of 15.
    await expect(screen(page)).toContainText("15 Fire damage");
    await button(page, "End turn").click();
    await expect(screen(page)).toContainText("Sam Calloway can use Fire Breath again. Fire Breath: a 3 on the d6.", { timeout: 30_000 });
    await button(page, "Features").click();
    await expect(row).not.toHaveAttribute("data-blocked", /.*/);
  });
});

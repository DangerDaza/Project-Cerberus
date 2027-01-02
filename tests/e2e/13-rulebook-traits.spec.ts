import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a monster's Traits do by themselves (docs/rulebook.md R239). A Troll that was cut down is not
// beaten, and gets up again as its turn comes; a Magmin bursts over whoever struck it down.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const MAUL = { name: "Maul", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 30, sides: 6, plus: 10, kind: "Bludgeoning" }], rider: "" };
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);

async function ready(page: Page, request: APIRequestContext, foe: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 200, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [MAUL] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: against ${foe}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await button(page, "Attack").click();
  await screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: /^Maul/ }).click();
  await card(page, foe).click();
  await button(page, "Walk up and attack").click();
}

test("a Troll that was cut down is not beaten, and is up again in its turn", async ({ page, request }) => {
  await ready(page, request, "Troll");
  await expect(card(page, "Troll")).toContainText("Unconscious, and not dead", { timeout: 15_000 });
  await expect(screen(page)).toContainText("they get up again as their next turn comes, unless Acid or Fire damage gets at them first.");
  await expect(button(page, "Back to the story")).toHaveCount(0);
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Troll's wounds close by themselves.", { timeout: 20_000 });
  await expect(card(page, "Troll")).toContainText("Badly hurt");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Magmin bursts as it dies, and the fight is won all the same", async ({ page, request }) => {
    await ready(page, request, "Magmin");
    await expect(screen(page)).toContainText("Magmin bursts apart as they die.", { timeout: 15_000 });
    await expect(button(page, "Back to the story")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

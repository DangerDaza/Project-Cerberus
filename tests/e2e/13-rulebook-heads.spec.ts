import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Hydra that takes 25 damage in one turn loses a head, bites once for each it has left, and has two more as
// its own turn ends (docs/rulebook.md R254). Its card says how many there are.
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const CLEAVER = { name: "Cleaver", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 10, sides: 8, plus: 0, kind: "Slashing" }], rider: "" };
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);

async function beheads(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 60, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 400, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [CLEAVER] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I wade into the marsh. This comes to blows: against Hydra; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await button(page, "Attack").click();
  await card(page, "Hydra").click();
  await button(page, "Walk up and attack").click();
  await expect(screen(page)).toContainText("Multiple Heads. One of Hydra's heads dies. It has four left.");
  await expect(card(page, "Hydra")).toContainText("four heads");
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Multiple Heads. Two new heads grow on Hydra. It has six now.", { timeout: 20_000 });
  await expect(card(page, "Hydra")).toContainText("six heads");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/heads-${name}.png` });
}

test("a Hydra loses a head to one turn, and grows two", async ({ page, request }) => {
  await beheads(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Hydra loses a head to one turn, and grows two", async ({ page, request }) => {
    await beheads(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

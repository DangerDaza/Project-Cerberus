import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Troll that is cut badly enough in a turn loses a limb, which falls where the Troll stands and has a
// card, a token and a turn of its own (docs/rulebook.md R250).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const CLEAVER = { name: "Cleaver", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 18, sides: 8, plus: 0, kind: "Slashing" }], rider: "" };
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);

async function cuts(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 60, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 200, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [CLEAVER] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step out onto the moor. This comes to blows: against Troll; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await button(page, "Attack").click();
  await card(page, "Troll").click();
  await button(page, "Walk up and attack").click();
  await expect(card(page, "Troll")).toContainText("Badly hurt");
  await expect(card(page, "Troll Limb")).toHaveCount(0);
  await button(page, "End turn").click();
  await expect(card(page, "Troll Limb")).toBeVisible({ timeout: 20_000 });
  await expect(token(page, "Troll Limb")).toHaveCount(1);
  await expect(screen(page)).toContainText("Loathsome Limbs. One of Troll's limbs is cut off, and goes on by itself: Troll Limb.");
  // It closes its wounds as its own turn begins, and has a whole set of limbs again; the one that fell fights on.
  await expect(screen(page)).toContainText("A limb grows on Troll again.", { timeout: 20_000 });
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/limb-${name}.png` });
}

test("a Troll cut badly enough loses a limb, and the limb fights on", async ({ page, request }) => {
  await cuts(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Troll cut badly enough loses a limb, and the limb fights on", async ({ page, request }) => {
    await cuts(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

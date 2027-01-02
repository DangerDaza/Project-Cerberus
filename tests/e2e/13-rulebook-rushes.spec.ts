import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, finished, json, openStory } from "./helpers.ts";

// The rule book: the Bonus Actions of a stat block that move somebody (docs/rulebook.md R229). A hyena bites again
// at the sight of blood; and a sheet with a Leap on it leaps over the map by a press.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const piece = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Greatsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 2, sides: 6, plus: 4, kind: "Slashing" }], rider: "" };

async function ready(page: Page, request: APIRequestContext, call: string, more: Record<string, unknown> = {}, hpMax = 60): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD], ...more } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await piece(page, name).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

async function press(page: Page, x: number, y: number): Promise<void> {
  const field = page.locator("[data-fight-map]");
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await field.getAttribute(a))));
  const box = (await field.locator("> svg").boundingBox())!;
  await page.mouse.click(box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!);
}

test("a hyena that bites somebody Bloodied bites again", async ({ page, request }) => {
  // Each Bite does 9: two of them bring Sam to less than half of 32, and the third is the one that finds blood.
  await ready(page, request, "against Giant Hyena x3; for a fight in an open field", {}, 32);
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Rampage", { timeout: 30_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Leap takes the Bonus Action and some of their feet, and comes down where the player says", async ({ page, request }) => {
    const leap = { name: "Leap", text: "The singer jumps up to 30 feet by spending 10 feet of movement.", bonus: true };
    await ready(page, request, "against Ogre; for a fight in an open field", { acts: [leap] });
    const [x, y] = await placeOf(page, "Sam Calloway");
    await button(page, "Features").click();
    const uses = page.getByRole("group", { name: "Class features" });
    const row = uses.locator('.use-action[data-action="act/Leap"]');
    await expect(row.locator(".use-name")).toContainText("a Bonus Action");
    await row.locator(".use-name").click();
    await row.locator("[data-use-go]").click();
    // The list is out of the way by itself: what is left to do is on the map.
    await expect(uses).toHaveCount(0);
    // The panel of what has happened stays beyond the edge as the list closes, and is not drawn across the map.
    expect((await page.locator("[data-fight-chat]").boundingBox())!.x).toBeGreaterThanOrEqual(390);
    await expect(button(page, "Stay where they were")).toBeVisible();
    await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
    await press(page, x - 2, y - 3);
    await expect(page.locator("[data-map-walk]")).toContainText("leaps 15 feet");
    await expect(page.locator("[data-map-go]")).toHaveText("Leap there");
    await page.locator("[data-map-go]").click();
    await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${x - 2},${y - 3}`);
    await expect(page.locator('[data-left="Move"]')).toContainText("20 feet");
    await expect(page.locator('[data-left="Action"]')).toHaveText("Action");
  });
});

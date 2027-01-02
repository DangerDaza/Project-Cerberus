import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet, openSheet, openStory } from "./helpers.ts";

// The rule book: what a stat block leaves to whoever runs the game is picked where it is brought in and where a sheet is
// filled from it, and the water of a map hurts whoever it hurts (docs/rulebook.md R259).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");

/** A press on one square of the map: a finger's on a phone. */
async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  const [px, py] = [box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!];
  await (page.viewportSize()!.width < 500 ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

async function chosen(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await openStory(page, request);
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await page.reload();
  await finished(page);

  // Brought in by hand: a list beside the count, for whom it is left open and for nobody else.
  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const form = page.getByRole("form", { name: "Fight" });
  const opponents = form.locator("[data-opponents]");
  await opponents.locator("summary").click();
  const look = opponents.locator(".field").filter({ hasText: "Look up a stat block" }).locator("input");
  for (const who of ["Ogre", "Half-Dragon"]) {
    await look.fill(who);
    await opponents.getByRole("button", { name: new RegExp(`^${who} page`) }).click();
    await expect(opponents.locator(`[data-opponent="${who}"]`)).toBeVisible();
  }
  await expect(opponents.locator("[data-opponent-choice]")).toHaveCount(1);
  const dragon = opponents.getByRole("combobox", { name: "Its dragon, for Half-Dragon" });
  await expect(dragon).toHaveValue("");
  await dragon.selectOption("Lightning");
  if (PICTURES) await opponents.screenshot({ path: `${PICTURES}/choice-bring-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await opponents.locator("[data-opponents-bring]").click();
  await expect(opponents.locator("[data-opponent-choice]")).toHaveCount(0);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  expect(world.people.find((p) => p.name === "Half-Dragon")!.summary).toContain("the blood of a dragon that breathes lightning");

  // Filled from the book on somebody's own sheet: it is asked before the numbers are taken.
  const sheet = await openSheet(page, at.worldId, SAM);
  await sheet.locator(".field").filter({ has: page.locator(".field-label").getByText("Take the numbers from the rule book", { exact: true }) }).locator("input").fill("Half-Dragon");
  await sheet.getByRole("button", { name: /^Half-Dragon/ }).first().click();
  const asks = sheet.getByRole("group", { name: "Its dragon, for Half-Dragon" });
  await expect(asks.getByRole("button")).toHaveCount(5);
  if (PICTURES) await asks.screenshot({ path: `${PICTURES}/choice-sheet-${name}.png` });
  await asks.getByRole("button", { name: /^Cold/ }).click();
  await expect(asks).toHaveCount(0);
  await expect(sheet.locator("[data-sheet-damage] > summary")).toContainText("Cold");
}

async function wades(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (who: string): number => world.people.find((p) => p.name === who)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "At the ford", playerId: id(SAM), scene: { place: "The ford below the houses", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const wet = { name: "Water Susceptibility", text: "The elemental takes 3 (1d6) Cold damage for every 5 feet the elemental moves in water or for every gallon of water splashed on it.", trait: true };
  for (const who of [SAM, WALTER]) {
    const vitals = { speed: who === SAM ? 50 : 0, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 90, ac: 11, initiative: who === SAM ? 30 : 1 };
    await json(await request.put(`/api/worlds/${world.id}/people/${id(who)}/sheet`, { data: { scores: { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 }, proficiency: 3, vitals, ...(who === SAM ? { acts: [wet] } : {}) } }));
  }
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "ford", light: "bright", fighters: [SAM, WALTER].map((who) => ({ personId: id(who), side: who === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(page.locator("[data-map-water]")).toBeAttached();
  // Sam begins about the middle, south of the water, and the river is four squares wide to either side of the dry way.
  const [x, y] = (await page.locator(`[data-token="${SAM}"]`).getAttribute("data-at"))!.split(",").map(Number) as [number, number];
  await press(page, 9, 9);
  await expect(page.locator("[data-map-walk]")).toContainText("1d6 Cold damage once in the water");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/water-${name}.png` });
  await page.locator("[data-map-go]").click();
  await expect(page.locator(`[data-token="${SAM}"]`)).toHaveAttribute("data-at", "9,9");
  expect([x, y]).not.toEqual([9, 9]);
  await expect(screen(page)).toContainText("Water Susceptibility: 1d6 Cold damage for 5 feet of water, 3.");
}

test.describe("on a desk", () => {
  test("a Half-Dragon's dragon is picked as it is brought in, and as a sheet is filled from it", async ({ page, request }) => chosen(page, request, "desk"));
  test("the water of a ford hurts whoever water hurts, and the way says so first", async ({ page, request }) => wades(page, request, "desk"));
});
test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Half-Dragon's dragon is picked as it is brought in, and as a sheet is filled from it", async ({ page, request }) => chosen(page, request, "phone"));
  test("the water of a ford hurts whoever water hurts, and the way says so first", async ({ page, request }) => wades(page, request, "phone"));
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: what three stat blocks do besides their blows. A way through the world and back (docs/rulebook.md R256),
// a walk that gives nobody an opening and ends in hiding (R257), and a specter raised from somebody who has just died (R258).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const SARAH = "Sarah";
const JAUNT = { name: "Ethereal Jaunt", text: "The spider teleports from the Material Plane to the Ethereal Plane or vice versa.", bonus: true };
const PROWL = { name: "Prowl", text: "The weretiger moves up to its Speed without provoking Opportunity Attacks. At the end of this movement, the weretiger can take the Hide action.", bonus: true };
const RAISE = {
  name: "Create Specter",
  text: "The wraith targets a Humanoid corpse within 10 feet of itself that has been dead for no longer than 1 minute. The target's spirit rises as a Specter in the space of its corpse or in the nearest unoccupied space. The specter is under the wraith's control. The wraith can have no more than seven specters under its control at a time.",
};
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const map = (page: Page) => page.locator("[data-fight-map]");
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await token(page, name).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

/** A press on one square of the map: a finger's on a phone. */
async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  const [px, py] = [box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!];
  await (page.viewportSize()!.width < 500 ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

/** Uses one of their own actions from *Features*. */
async function uses(page: Page, name: string, picture?: string): Promise<void> {
  await button(page, "Features").click();
  const list = page.getByRole("group", { name: "Class features" });
  const row = list.locator(`.use-action[data-action="act/${name}"]`);
  await row.locator(".use-name").click();
  if (PICTURES && picture) await page.screenshot({ path: `${PICTURES}/${picture}.png` });
  await row.locator("[data-use-go]").click();
  await list.getByRole("button", { name: "Close", exact: true }).click();
}

/** Sam, with all three on their sheet, and Sarah beside them, against Walter Brask, who goes nowhere. */
async function meets(page: Page, request: APIRequestContext): Promise<{ world: WorldDetail; storyId: number; id: (name: string) => number }> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "Behind the houses", playerId: id(SAM), scene: { place: "The yard behind the houses", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(WALTER), id(SARAH)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, WALTER, SARAH]) {
    const vitals = { speed: name === WALTER ? 0 : 40, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: name === SARAH ? 10 : 90, ac: 11, initiative: name === SAM ? 30 : 1 };
    const scores = { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
    await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores, proficiency: 3, vitals, size: "medium", kind: "Humanoid", ...(name === SAM ? { acts: [JAUNT, PROWL, RAISE], skills: ["stealth"] } : {}) } }));
  }
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "yard", light: "bright", fighters: [SAM, WALTER, SARAH].map((name) => ({ personId: id(name), side: name === WALTER ? "against" : "with", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  return { world, storyId, id };
}

async function jaunts(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request);
  await uses(page, "Ethereal Jaunt", `jaunt-list-${name}`);
  await expect(page.locator(`[data-fighter-card="${SAM}"]`)).toContainText("Ethereal");
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
  // They still walk, and their way goes through whoever is there.
  await expect(page.locator('[data-left="Move"]')).toContainText("40 feet");
  const [x, y] = await placeOf(page, SAM);
  await press(page, x, y - 2);
  await expect(page.locator("[data-map-walk]")).toContainText("walks 10 feet");
  await page.locator("[data-map-go]").click();
  await expect(token(page, SAM)).toHaveAttribute("data-at", `${x},${y - 2}`);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/jaunt-${name}.png` });
}

async function prowls(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request);
  await uses(page, "Prowl", `prowl-list-${name}`);
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
  const [x, y] = await placeOf(page, SAM);
  // Round Sarah, who stands before them.
  await press(page, 10, 11);
  await expect(page.locator("[data-map-walk]")).toContainText("walks");
  await page.locator("[data-map-go]").click();
  await expect(token(page, SAM)).toHaveAttribute("data-at", "10,11");
  expect([x, y]).not.toEqual([10, 11]);
  await expect(page.locator('[data-left="Action"]')).toHaveText("Action");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/prowl-${name}.png` });
}

async function raises(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await meets(page, request);
  const [x, y] = await placeOf(page, SAM);
  const [sx, sy] = await placeOf(page, SARAH);
  expect(Math.max(Math.abs(x - sx), Math.abs(y - sy))).toBeLessThanOrEqual(2);
  await json(await request.post(`/api/worlds/${at.world.id}/stories/${at.storyId}/book/hp`, { data: { personId: at.id(SARAH), action: "damage", amount: 60, kind: "Necrotic" } }));
  await expect(page.locator(`[data-fighter-card="${SARAH}"]`)).toContainText("Dead");
  await uses(page, "Create Specter", `raise-list-${name}`);
  await expect(page.locator('[data-fighter-card="Specter"]')).toBeVisible();
  await expect(token(page, "Specter")).toBeVisible();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/raise-${name}.png` });
  await button(page, "Take it back").click();
  await expect(page.locator('[data-fighter-card="Specter"]')).toHaveCount(0);
}

const TESTS = [
  ["somebody steps out of the world for a Bonus Action, and walks on", jaunts],
  ["a Prowl is a walk of their whole Speed for a Bonus Action", prowls],
  ["a specter rises from somebody who has just died, and goes again when it is taken back", raises],
] as const;
test.describe("on a desk", () => {
  for (const [name, plays] of TESTS) test(name, async ({ page, request }) => plays(page, request, "desk"));
});
test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  for (const [name, plays] of TESTS) test(name, async ({ page, request }) => plays(page, request, "phone"));
});

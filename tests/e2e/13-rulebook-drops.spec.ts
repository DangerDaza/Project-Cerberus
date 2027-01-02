import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: whoever goes down lets go of their weapon, which the map marks until they have it in hand again
// (docs/rulebook.md R280); and a Frost Giant's War Cry, which asks whom it is for (R278).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const uses = (page: Page) => page.getByRole("group", { name: "Class features" });
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const map = (page: Page) => page.locator("[data-fight-map]");
const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await token(page, name).getAttribute("data-at"))!.split(",").map(Number) as [number, number];
const shot = async (page: Page, name: string): Promise<void> => void (PICTURES && (await page.screenshot({ path: `${PICTURES}/${name}.png` })));

/** A press on one square of the map: a finger's on a phone. */
async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  const [px, py] = [box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!];
  await (page.viewportSize()!.width < 500 ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

const armed = {
  scores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  proficiency: 2,
  skills: [],
  expertise: [],
  saves: [],
  tools: [],
  attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 8, plus: 2, kind: "Slashing" }], rider: "" }],
  vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: true, hpMax: 40, ac: 12, initiative: 0 },
};

/** Sam and Sarah against Walter Brask in the open, Sam with a stat block's sheet or the armed one. */
async function meets(page: Page, request: APIRequestContext, creature?: string, ground = "open"): Promise<{ id: (name: string) => number; post: (path: string, data: unknown) => Promise<void> }> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "Something else", playerId: id(SAM), scene: { place: "The field behind the houses", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(SARAH), id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const book = srd();
  const entry = (book.ofKind("creature") as CreatureEntry[]).find((c) => c.name === creature);
  const sheet = entry ? sheetFromStatBlock(entry, book.entry(entry.id)!.statBlock!).sheet : armed;
  const sheets = { [SAM]: { ...sheet, vitals: { ...sheet.vitals, initiative: 30 } }, [SARAH]: armed, [WALTER]: armed };
  for (const [name, data] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  const post = async (path: string, data: unknown): Promise<void> => void (await json<PlayState>(await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/${path}`, { data })));
  await post("fight", { do: "start", ground, light: "dim", fighters: [SAM, SARAH, WALTER].map((name) => ({ personId: id(name), side: name === WALTER ? "against" : "with", surprised: false })) });
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  return { id, post };
}

async function letsGo(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const { id, post } = await meets(page, request);
  const [x, y] = await placeOf(page, SAM);
  const mark = page.locator('[data-map-fell="Longsword"]');
  await expect(mark).toHaveCount(0);

  await post("hp", { personId: id(SAM), action: "damage", amount: 40, kind: "Cold" });
  // In the log's own words, and not only under Dice. A phone keeps the log behind the chat's panel.
  await expect(screen(page)).toContainText(`${SAM} goes down. ${SAM} drops their Longsword.`);
  await expect(mark).toHaveAttribute("data-at", `${x},${y}`);
  await post("hp", { personId: id(SAM), action: "heal", amount: 20 });
  await expect(screen(page).locator(".fighter").filter({ hasText: SAM })).toContainText("Longsword on the ground");
  await shot(page, `fell-${name}`);

  await button(page, "Items").click();
  await shot(page, `picks-${name}`);
  await screen(page).getByRole("button", { name: /^Pick up the Longsword/ }).click();
  await screen(page).locator("[data-use-go]").click();
  await expect(mark).toHaveCount(0);
  await expect(screen(page).locator(".fighter").filter({ hasText: SAM })).not.toContainText("on the ground");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function cries(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request, "Frost Giant");
  await button(page, "Features").click();
  const row = uses(page).locator('.use-action[data-action="act/War Cry"]');
  await row.locator(".use-name").click();
  await row.locator("[data-use-target]").selectOption({ label: SARAH });
  await shot(page, `cry-${name}`);
  await row.locator("[data-use-go]").click();
  await expect(screen(page).locator(".fighter").filter({ hasText: SARAH })).toContainText("better at attacks");
  await shot(page, `cried-${name}`);
}

/** A Dryad on a road, away from the trees and then beside one: what is lit is beside other trees. */
async function strides(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request, "Dryad", "road");
  const row = uses(page).locator('.use-action[data-action="act/Tree Stride"]');
  await button(page, "Features").click();
  await expect(row).toContainText("There is no tree within 5 feet of them to step into.");
  await uses(page).getByRole("button", { name: "Close", exact: true }).click();
  // The tree four squares to the right of where she stands.
  const [x, y] = await placeOf(page, SAM);
  await press(page, x + 3, y);
  await button(page, "Walk there").click();
  await expect.poll(() => placeOf(page, SAM)).toEqual([x + 3, y]);

  await button(page, "Features").click();
  await row.locator(".use-name").click();
  await row.locator("[data-use-go]").click();
  await expect(screen(page)).toContainText("Press the square they come out on.");
  await shot(page, `dryad-${name}`);
  await press(page, x - 4, y - 2);
  await button(page, "Stand here").click();
  await expect.poll(() => placeOf(page, SAM)).toEqual([x - 4, y - 2]);
}

test("whoever goes down lets go of their weapon, and picks it up again", async ({ page, request }) => {
  await letsGo(page, request, "desk");
});
test("a Frost Giant's War Cry asks whom it is for", async ({ page, request }) => {
  await cries(page, request, "desk");
});
test("a Dryad has her trees", async ({ page, request }) => {
  await strides(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("whoever goes down lets go of their weapon, and picks it up again", async ({ page, request }) => {
    await letsGo(page, request, "phone");
  });
  test("a Frost Giant's War Cry asks whom it is for", async ({ page, request }) => {
    await cries(page, request, "phone");
  });
});

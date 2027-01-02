import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: a Werewolf takes the shape of a wolf with its own button, and has its Bite from then on (docs/rulebook.md
// R274); a Ghost goes into somebody, walks their body across the map and comes out beside them (R276).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const uses = (page: Page) => page.getByRole("group", { name: "Class features" });
const row = (page: Page, name: string) => uses(page).locator(`.use-action[data-action="act/${name}"]`);
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const map = (page: Page) => page.locator("[data-fight-map]");
const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await token(page, name).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

/** A press on one square of the map: a finger's on a phone. */
async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  const [px, py] = [box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!];
  await (page.viewportSize()!.width < 500 ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

/** Sam with the whole sheet of a stat block, against Sarah, and Walter Brask on Sarah's side. */
async function meets(page: Page, request: APIRequestContext, creature: string): Promise<void> {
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
  const entry = (book.ofKind("creature") as CreatureEntry[]).find((c) => c.name === creature)!;
  const { sheet } = sheetFromStatBlock(entry, book.entry(entry.id)!.statBlock!);
  const plain = { scores: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, attacks: [], vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 11, initiative: 1 } };
  const sheets = { [SAM]: { ...sheet, vitals: { ...sheet.vitals, initiative: 30 } }, [SARAH]: plain, [WALTER]: plain };
  for (const [name, data] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "open", light: "dim", fighters: [SAM, SARAH, WALTER].map((name) => ({ personId: id(name), side: name === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

const shot = async (page: Page, name: string): Promise<void> => void (PICTURES && (await page.screenshot({ path: `${PICTURES}/${name}.png` })));

async function turnsWolf(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request, "Werewolf");
  await button(page, "Features").click();
  await row(page, "Shape-Shift").locator(".use-name").click();
  await row(page, "Shape-Shift").locator("[data-use-choice]").selectOption({ label: "A wolf (Medium)" });
  await shot(page, `shape-asks-${name}`);
  await row(page, "Shape-Shift").locator("[data-use-go]").click();
  await expect(screen(page).locator(".fighter").filter({ hasText: SAM })).toContainText("as a wolf");
  await shot(page, `shape-wolf-${name}`);
}

test("a werewolf takes the shape of a wolf", async ({ page, request }) => {
  await turnsWolf(page, request, "desk");
});

/** A walk by the map, whatever the button calls it. */
async function walks(page: Page, x: number, y: number): Promise<void> {
  // A phone shows part of the map: all of it first.
  const all = page.getByRole("group", { name: "The view of the map" }).getByRole("button", { name: "All", exact: true });
  if (page.viewportSize()!.width < 500 && (await all.isVisible())) await all.click();
  await press(page, x, y);
  await screen(page).getByRole("button", { name: /^(Walk|Fly|Dash) there$/ }).click();
}

async function goesIn(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request, "Ghost");
  const [x, y] = await placeOf(page, SARAH);
  await button(page, "Features").click();
  await expect(row(page, "Possession")).toContainText("Nobody is within 5 feet of them where they can see them.");
  await uses(page).getByRole("button", { name: "Close", exact: true }).click();
  await walks(page, x, y + 1);
  await expect.poll(() => placeOf(page, SAM)).toEqual([x, y + 1]);

  await button(page, "Features").click();
  await row(page, "Possession").locator(".use-name").click();
  await row(page, "Possession").locator("[data-use-target]").selectOption({ label: SARAH });
  await shot(page, `ghost-asks-${name}`);
  await row(page, "Possession").locator("[data-use-go]").click();
  // Off the map, and inside her.
  await expect(token(page, SAM)).toHaveCount(0);
  await expect(screen(page)).toContainText(`possessed by ${SAM}`);
  await shot(page, `ghost-in-${name}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Its own 30 feet are more than she has left in her, so it is the next turn that she walks: her feet, and where it says.
  await uses(page).getByRole("button", { name: "Close", exact: true }).click();
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Round 2");
  await expect(button(page, "End turn")).toBeEnabled({ timeout: 30_000 });
  await walks(page, x, y + 2);
  await expect.poll(() => placeOf(page, SARAH)).toEqual([x, y + 2]);
  await expect(screen(page)).toContainText(`${SARAH}'s body, with ${SAM} in it, walks 10 feet.`);
  await shot(page, `ghost-walks-${name}`);
  await button(page, "Features").click();
  await row(page, "Leave the body").locator(".use-name").click();
  await row(page, "Leave the body").locator("[data-use-go]").click();
  await expect(token(page, SAM)).toHaveCount(1);
  await expect(screen(page)).not.toContainText(`possessed by ${SAM}`);
  await shot(page, `ghost-out-${name}`);
}

test("a ghost goes into somebody, walks their body and comes out of it", async ({ page, request }) => {
  await goesIn(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("a werewolf takes the shape of a wolf", async ({ page, request }) => {
    await turnsWolf(page, request, "phone");
  });
  test("a ghost goes into somebody, walks their body and comes out of it", async ({ page, request }) => {
    await goesIn(page, request, "phone");
  });
});

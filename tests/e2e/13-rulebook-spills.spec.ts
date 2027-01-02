import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: what is laid on the ground of a fight's map out of a pack (docs/rulebook.md R238). Caltrops and a
// Hunting Trap go where the map is pressed, and ask their saving throw of whoever comes onto them.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");
const piece = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const go = (page: Page) => page.locator("[data-map-go]");
const aim = (page: Page) => page.locator("[data-map-aim]");
const items = (page: Page) => page.getByRole("group", { name: "Things carried" });
const turn = (page: Page) => page.locator("[data-fight-turn]");

const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const sword = { name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" }], rider: "" };

/** Sam, a Fighter with a pack, against Walter Brask, with Sarah beside him. Sam acts first. */
async function ready(page: Page, request: APIRequestContext, pack: string): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The field behind the house", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam steps out." },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const sheets = {
    "Sam Calloway": { proficiency: 3, vitals: { ...vitals, hpMax: 44, ac: 15, initiative: 9 }, attacks: [sword], character: { cls: "class:fighter", level: 5 } },
    Sarah: { vitals: { ...vitals, hpMax: 16, ac: 14, initiative: 8 }, attacks: [sword] },
    "Walter Brask": { vitals: { ...vitals, hpMax: 60, ac: 12, initiative: 1 }, attacks: [sword] },
  };
  for (const [name, sheet] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores: SCORES, ...sheet } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${id("Sam Calloway")}/goods`, { data: { text: pack } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  const fighters = [
    { personId: id("Sam Calloway"), side: "with", surprised: false },
    { personId: id("Sarah"), side: "with", surprised: false },
    { personId: id("Walter Brask"), side: "against", surprised: false },
  ];
  await json(await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, { data: { do: "start", ground: "open", fighters } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
}

const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await piece(page, name).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  await page.mouse.click(box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!);
}

/** Opens one of them, and goes on to the map. */
async function lay(page: Page, name: string): Promise<void> {
  await button(page, "Items").click();
  await items(page).getByRole("button", { name }).first().click();
  await items(page).getByRole("button", { name: "Choose where" }).click();
  await expect(aim(page)).toBeVisible();
}

test("caltrops go on the square that is pressed, no farther than they reach, and lie there for everybody to see", async ({ page, request }) => {
  await ready(page, request, "Dungeoneer's Pack");
  const [x, y] = await placeOf(page, "Sam Calloway");
  await lay(page, "Caltrops");
  await expect(aim(page)).toContainText("Whoever comes onto it makes a Dexterity saving throw against 15, or they take 1 Piercing damage");
  await expect(go(page)).toHaveText("Spread the caltrops");
  await press(page, x, y - 3);
  await expect(page.locator("[data-map-wrong]")).toContainText("the whole of it lies within 5 feet of them");
  await expect(go(page)).toBeDisabled();
  await press(page, x, y - 1);
  await expect(page.locator("[data-map-wrong]")).toHaveCount(0);
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/spills-aim.png` });
  await go(page).click();
  await expect(screen(page)).toContainText("Sam Calloway spreads a bag of caltrops over the ground.");
  await expect(aim(page)).toHaveCount(0);
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/spills-laid.png` });
  // The action is gone with it, and so is the pack that it came out of.
  await expect(button(page, "Items")).toHaveCount(1);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a trap is set, and whoever steps on it pulls themselves out of it", async ({ page, request }) => {
    await ready(page, request, "Hunting Trap");
    const [x, y] = await placeOf(page, "Sam Calloway");
    await lay(page, "Hunting Trap");
    await expect(go(page)).toHaveText("Set the hunting trap");
    await press(page, x, y + 1);
    if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/spills-phone.png` });
    await go(page).click();
    await expect(screen(page)).toContainText("Sam Calloway sets a hunting trap and chains it fast.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await press(page, x, y + 1);
    await go(page).click();
    await expect(screen(page)).toContainText("The hunting trap snaps shut on Sam Calloway");
    if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/spills-trapped.png` });
    await expect(button(page, "Break free of the hunting trap")).toBeDisabled();
    await button(page, "End turn").click();
    await expect(turn(page)).toContainText("Sarah");
    await button(page, "End turn").click();
    await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
    await button(page, "Break free of the hunting trap").click();
    await expect(screen(page)).toContainText("strains to pull the hunting trap off their own leg");
    await expect(button(page, "Break free of the hunting trap")).toHaveCount(0);
  });
});

import { expect, test, type Page } from "@playwright/test";
import { composer, finished, json, newStory, openStory, say, told } from "./helpers.ts";

// A moving scene behind the story: switched on in Settings, under everything,
// still for whoever wants less motion, and off until it is picked.

const scene = (page: Page) => page.locator("canvas.scene-behind");
/** What the scene shows now, as one number. */
const shown = (page: Page): Promise<number> =>
  scene(page).evaluate((el) => {
    const canvas = el as HTMLCanvasElement;
    const d = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i++) sum = (sum * 31 + d[i]!) | 0;
    return sum;
  });
const drawn = (page: Page) => expect.poll(() => scene(page).evaluate((el) => (el as HTMLCanvasElement).style.width !== "")).toBe(true);

test.afterEach(async ({ request }) => {
  await json(await request.put("/api/storylook", { data: { scene: "none" } }));
});

test("nothing is behind a story until the dungeon is picked in Settings, and then its fire moves", async ({ page, request }) => {
  const made = await openStory(page, request);
  const url = page.url();
  await expect(scene(page)).toHaveCount(0);

  await page.goto(`/#/world/${made.worldId}/story/${made.storyId}/settings/story`);
  const pick = told(page, "Behind the story", "dungeon");
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/storylook"));
  await pick.check();
  await saved;
  await page.goto(url);
  await finished(page);
  await drawn(page);

  const first = await shown(page);
  await expect.poll(() => shown(page)).not.toBe(first);
  // It begins beside Cast View, and reaches the window's other edges.
  const box = (await scene(page).boundingBox())!;
  const cast = (await page.getByRole("complementary", { name: "Cast View" }).boundingBox())!;
  expect(box.x).toBeCloseTo(cast.x + cast.width, 0);
  expect(box.x + box.width).toBeGreaterThanOrEqual(1440);
  expect(box.y + box.height).toBeGreaterThanOrEqual(900);
  // It is under everything: the story plays as it did.
  await say(page, "I hold the torch up.");
  await finished(page);
});

test("with less motion the fire stands still", async ({ page, request }) => {
  await json(await request.put("/api/storylook", { data: { scene: "dungeon" } }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openStory(page, request);
  await drawn(page);
  const first = await shown(page);
  await page.waitForTimeout(400);
  expect(await shown(page)).toBe(first);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => shown(page)).not.toBe(first);
});

test("on a phone it is behind the whole page, makes nothing scroll sideways, and stays as it was when the keyboard comes up", async ({ browser, page, request }) => {
  await json(await request.put("/api/storylook", { data: { scene: "dungeon" } }));
  await openStory(page, request);
  const { url } = await newStory(request);
  const phone = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const on = await phone.newPage();
  await on.goto(url);
  await finished(on);
  await drawn(on);
  const before = (await scene(on).boundingBox())!;
  expect(before.width).toBeGreaterThanOrEqual(390);
  expect(before.height).toBeGreaterThanOrEqual(780);
  expect(await on.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await on.locator(".story").evaluate((el) => (el.scrollLeft = 50));
  expect(await on.locator(".story").evaluate((el) => el.scrollLeft)).toBe(0);

  await composer(on).tap();
  await on.setViewportSize({ width: 390, height: 460 });
  await on.waitForTimeout(200);
  expect((await scene(on).boundingBox())!.height).toBe(before.height);
  await phone.close();
});

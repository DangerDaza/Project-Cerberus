// What a window of Cerberus opens with (docs/decisions.md, Front page): once, never in the way, and not at all
// where less motion is asked for.

import { expect, test, type Page } from "@playwright/test";
import { ensureConnected, openStory } from "./helpers.ts";

const opening = (page: Page) => page.locator(".opening");
const name = (page: Page) => page.getByRole("heading", { name: "Cerberus", level: 1 });
const shown = (page: Page) => expect(opening(page)).toHaveAttribute("data-drawn", "true");

/** Notes whether it was ever on the page, however briefly. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector(".opening")) document.documentElement.dataset.openingSeen = "yes";
    }).observe(document, { childList: true, subtree: true });
  });
const everSeen = (page: Page) => page.evaluate(() => document.documentElement.dataset.openingSeen === "yes");

test.beforeEach(({ request }) => ensureConnected(request));

test("a window opens with it, the front page is under it, it ends by itself and comes once", async ({ page }) => {
  await page.goto("/");
  await shown(page);
  await expect(name(page)).toBeAttached();
  await expect(opening(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(name(page)).toBeVisible();
  await watch(page);
  await page.reload();
  await expect(name(page)).toBeVisible();
  expect(await everSeen(page)).toBe(false);
});

test("Skip sends it on its way, and a second press ends it", async ({ page }) => {
  await page.goto("/");
  await shown(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(opening(page)).toHaveCount(0, { timeout: 500 });
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
});

test("on a phone it fills the screen, and one press anywhere is enough to be let in", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await shown(page);
  expect(await opening(page).locator("canvas").boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await page.mouse.click(190, 300);
  await expect(opening(page)).toHaveCount(0, { timeout: 4_000 });
});

test("less motion asked for: it is never there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await watch(page);
  await page.goto("/");
  await expect(name(page)).toBeVisible();
  expect(await everSeen(page)).toBe(false);
});

test("an address of its own opens that page, and pictures that do not come are not waited for", async ({ page, request }) => {
  await watch(page);
  await openStory(page, request);
  expect(await everSeen(page)).toBe(false);

  await page.route("**/dog-*.webp", () => undefined);
  await page.goto("about:blank");
  await page.goto("/");
  await expect(opening(page)).toBeVisible();
  await expect(opening(page)).toHaveCount(0, { timeout: 5_000 });
  await expect(name(page)).toBeVisible();
});

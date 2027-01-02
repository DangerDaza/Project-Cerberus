import { expect, test, type Page } from "@playwright/test";
import { ensureConnected, openElse, openStory } from "./helpers.ts";

// The search in Settings: type a word, press what comes up, and be at that setting.

const box = (page: Page) => page.getByRole("searchbox", { name: "Search settings" });
const found = (page: Page) => page.getByRole("navigation", { name: "Found in Settings" }).getByRole("link");
const parts = (page: Page) => page.getByRole("navigation", { name: "Sections of Settings" });

test("typing in Settings lists the settings that match, and pressing one opens its section at that setting", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await box(page).fill("length of");
  await expect(parts(page)).toBeHidden();
  // The row itself, under the section it is in, and then what is set in it.
  await expect(found(page).first()).toContainText("Reply length");
  await expect(found(page).first()).toContainText("Writing");
  await expect(found(page).nth(1)).toContainText("Length of a reply");
  await found(page).nth(1).click();
  await expect(page).toHaveURL(/#\/settings\/length$/);
  await expect(page.getByRole("heading", { name: "Writing", level: 1 })).toBeVisible();
  const setting = page.getByLabel(/^Length of a reply/);
  await expect(setting).toBeInViewport();
  await expect(setting).toBeFocused();
  await expect(page.locator("[data-found-setting]")).toContainText("Length of a reply");
  await expect(page.locator("[data-found-setting]")).toHaveCount(0);

  // What was found is still there, for the next one, and Esc brings the list of sections back.
  await expect(found(page).first()).toBeVisible();
  await box(page).press("Escape");
  await expect(box(page)).toHaveValue("");
  await expect(parts(page)).toBeVisible();
});

test("Enter takes the first, a setting far down its page is brought into sight, and one folded away is unfolded", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/voices");
  await box(page).fill("screen reader reply");
  await box(page).press("Enter");
  await expect(page).toHaveURL(/#\/settings\/comfort$/);
  await expect(page.locator("[data-found-setting]")).toBeInViewport();

  await box(page).fill("kept safe");
  await found(page).filter({ hasText: "How it is kept safe" }).click();
  await expect(page).toHaveURL(/#\/settings\/devices$/);
  await expect(page.locator("details", { hasText: "How it is kept safe" })).toHaveAttribute("open", "");

  // What a row's "More" holds is searched too, and the row is opened to show it.
  await box(page).fill("ferryman");
  await expect(found(page).first()).toContainText("Keep characters the narrator invents");
  await found(page).first().click();
  await expect(page).toHaveURL(/#\/settings\/newcomers$/);
  await expect(page.locator("#settings-newcomers")).toBeInViewport();
});

test("a player's own word finds the part, and a word that is nowhere says so", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await box(page).fill("api key");
  await expect(found(page).first()).toContainText("Connections");
  await expect(found(page).first()).toContainText("AI");
  // A name it used to go by still finds it.
  await box(page).fill("the two heads");
  await expect(found(page).first()).toContainText("Evil and Chaos");
  await box(page).fill("dark mode");
  await expect(found(page).first()).toContainText("Theme");
  await found(page).first().click();
  await expect(page).toHaveURL(/#\/settings\/look$/);
  await expect(page.getByRole("heading", { name: "Appearance", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Theme", exact: true })).toBeInViewport();
  await box(page).fill("zeppelin");
  await expect(found(page)).toHaveCount(0);
  await expect(page.getByText("Nothing in Settings matches that.")).toBeVisible();
});

test("on a phone what is found takes the place of the list, and is there again on the way back", async ({ browser, request }) => {
  await ensureConnected(request);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/#/settings");
  await box(page).fill("motion");
  await expect(parts(page)).toBeHidden();
  await found(page).filter({ hasText: "Motion" }).first().tap();
  await expect(page).toHaveURL(/#\/settings\/comfort$/);
  await expect(page.locator("[data-found-setting]")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "All settings" }).tap();
  await expect(box(page)).toHaveValue("motion");
  await expect(found(page).first()).toBeVisible();
  await context.close();
});

test("from a story the search works the same, and Esc in it does not leave", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Settings");
  await box(page).fill("tracker");
  await found(page).first().click();
  await expect(page).toHaveURL(/#\/settings\/tracker$/);
  await box(page).press("Escape");
  await expect(page.getByRole("heading", { name: "Scene tracker", exact: true })).toBeVisible();
});

test("a part that is still filling in when a word is typed is found once it has", async ({ page, request }) => {
  await ensureConnected(request);
  let letGo = (): void => {};
  const held = new Promise<void>((done) => (letGo = done));
  await page.route("**/api/voices*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/#/settings");
  await box(page).fill("aloud");
  await expect(found(page).filter({ hasText: "Voice" }).first()).toBeVisible();
  await expect(found(page).filter({ hasText: "Read stories aloud" })).toHaveCount(0);
  letGo();
  await expect(found(page).filter({ hasText: "Read stories aloud" })).toBeVisible();
});

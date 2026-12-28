import { devices, expect, test } from "@playwright/test";
import { composer, ensureConnected, finished, json, newStory } from "./helpers.ts";

// The whole screen on a phone, and Cerberus as an app a phone can install.
// A test browser has no bars to lose and no keyboard to open: what is checked
// is what the page asks for, and that it makes room when it is told to.

const OUTSIDE = "http://localhost:42172";
const PASSWORD = "gravel-otter-seventeen-lamps";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  await json(await request.put("/api/remote/password", { data: { password: PASSWORD } }));
  await json(await request.post("/api/remote/on", { data: {} }));
});

test.afterAll(async ({ request }) => {
  await request.post("/api/remote/off", { data: {} });
});

test("on a phone one word takes the browser's bars away, on every page until it is pressed again", async ({ browser, request }) => {
  await ensureConnected(request);
  const { worldId, storyId } = await newStory(request);
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: OUTSIDE, reducedMotion: "reduce" });
  const page = await context.newPage();
  const full = (): Promise<boolean> => page.evaluate(() => document.fullscreenElement === document.documentElement);
  const into = page.getByRole("button", { name: "Full screen", exact: true });
  const out = page.getByRole("button", { name: "Leave full screen" });

  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(into).toBeVisible();
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).tap();
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  expect(await full()).toBe(false);

  await into.tap();
  await expect(out).toBeVisible();
  expect(await full()).toBe(true);

  // It stays through a change of page, and the story has the word beside its own.
  await page.evaluate((to) => (window.location.hash = to), `#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await expect(out).toBeVisible();
  await expect(page.getByRole("link", { name: "Everything else" })).toBeVisible();
  expect(await full()).toBe(true);

  // With a keyboard over the foot of the page, the story ends above it and the line is still in sight.
  await page.evaluate(() => document.documentElement.style.setProperty("--keyboard", "300px"));
  await composer(page).focus();
  await composer(page).evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  const line = (await composer(page).boundingBox())!;
  // Scrolling lands on whole pixels, so the line may be a part of one lower.
  expect(line.y + line.height).toBeLessThan((await page.evaluate(() => window.innerHeight)) - 300 + 1);
  await page.evaluate(() => document.documentElement.style.removeProperty("--keyboard"));

  await out.tap();
  await expect(into).toBeVisible();
  expect(await full()).toBe(false);
  await expect(page.locator("html[data-full]")).toHaveCount(0);
  await context.close();
});

test("a PC's window is not offered it", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(page.getByRole("button", { name: "Full screen" })).toHaveCount(0);
});

test("the browser finds nothing missing for installing it as an app", async ({ browser }) => {
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: OUTSIDE });
  const page = await context.newPage();
  await page.goto("/#/");
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send("Page.getAppManifest");
  expect(manifest.errors).toEqual([]);
  expect(JSON.parse(manifest.data!)).toMatchObject({ name: "Cerberus", display: "standalone", start_url: "/" });
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // A test's window keeps nothing between visits, which is the one thing Chrome holds against it.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito")).toEqual([]);
  await context.close();
});

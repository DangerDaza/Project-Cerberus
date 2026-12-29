import { expect, test } from "@playwright/test";
import type { AppState, PlayState } from "../../src/shared/types.ts";
import { composer, json, openStory, replies } from "./helpers.ts";

// Ideas for what to do next: off until switched on in Settings, and an idea
// is only ever put on the line, never sent.

test.afterEach(async ({ request }) => {
  await request.put("/api/ideas", { data: { on: false } });
});

test("ideas are off to begin with, and the play screen says nothing of them", async ({ page, request }) => {
  const story = await openStory(page, request);
  expect((await json<AppState>(await request.get("/api/state"))).ideas).toBe(false);
  await expect(page.getByRole("button", { name: "Ideas", exact: true })).toHaveCount(0);
  const refused = await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/ideas`, { data: {} });
  expect(refused.status()).toBe(409);
});

test("switched on in Settings, the line offers three ideas, and picking one only puts it on the line", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto("/#/settings/ideas");
  const section = page.locator("[data-ideas]");
  await section.getByLabel("Offer ideas on the play screen").click();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).ideas).toBe(true);

  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await expect(replies(page).first()).toBeVisible();
  const before = (await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).messages.length;

  await page.getByRole("button", { name: "Ideas", exact: true }).click();
  const ideas = page.getByRole("group", { name: "Ideas for what to do next" });
  await expect(ideas.locator(".idea")).toHaveCount(3);
  const first = (await ideas.locator(".idea").first().innerText()).trim();
  expect(first.startsWith("I ")).toBe(true);

  await ideas.locator(".idea").first().click();
  await expect(composer(page)).toHaveValue(first);
  await expect(composer(page)).toBeFocused();
  const dialog = page.getByRole("dialog", { name: "Ideas" });
  await expect(dialog).toHaveCount(0);
  // Nothing was sent, and nothing was added to the story.
  expect((await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).messages.length).toBe(before);

  // Picking another swaps the one that was put there and not touched.
  await page.getByRole("button", { name: "Ideas", exact: true }).click();
  const second = (await ideas.locator(".idea").nth(1).innerText()).trim();
  await ideas.locator(".idea").nth(1).click();
  await expect(composer(page)).toHaveValue(second);
});

test("the ideas are a page over the story: X, Esc and Back close it and leave the box as it was", async ({ page, request }) => {
  await request.put("/api/ideas", { data: { on: true } });
  await page.setViewportSize({ width: 390, height: 800 });
  await openStory(page, request);
  const open = page.getByRole("button", { name: "Ideas", exact: true });
  const dialog = page.getByRole("dialog", { name: "Ideas" });
  await composer(page).fill("I wait.");
  const address = page.url();

  for (const close of [() => dialog.getByRole("button", { name: "Close", exact: true }).click(), () => page.keyboard.press("Escape"), () => page.goBack()]) {
    await open.click();
    await expect(dialog.locator(".idea")).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await close();
    await expect(dialog).toHaveCount(0);
    await expect(composer(page)).toHaveValue("I wait.");
    expect(page.url()).toBe(address);
  }

  // Words of your own are kept, and the idea goes after them.
  await open.click();
  const first = (await dialog.locator(".idea").first().innerText()).trim();
  await dialog.locator(".idea").first().click();
  await expect(composer(page)).toHaveValue(`I wait. ${first}`);
  await expect(composer(page)).toBeFocused();
});

test("closed while it is still thinking, the page stays closed when the answer comes", async ({ page, request }) => {
  await request.put("/api/ideas", { data: { on: true } });
  await openStory(page, request);
  let answer = (): void => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route("**/ideas", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Ideas", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Ideas" });
  await expect(dialog).toContainText("Thinking of ideas…");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const came = page.waitForResponse((r) => r.url().endsWith("/ideas") && r.request().method() === "POST");
  answer();
  await came;
  await page.waitForTimeout(300);
  await expect(dialog).toHaveCount(0);
  await expect(composer(page)).toHaveValue("");
});

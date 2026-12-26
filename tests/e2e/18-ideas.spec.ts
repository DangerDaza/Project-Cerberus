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
  await expect(ideas).toHaveCount(0);
  // Nothing was sent, and nothing was added to the story.
  expect((await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).messages.length).toBe(before);

  // Pressing Ideas again while they show puts them away.
  await page.getByRole("button", { name: "Ideas", exact: true }).click();
  await expect(ideas.locator(".idea")).toHaveCount(3);
  await page.getByRole("button", { name: "Ideas", exact: true }).click();
  await expect(ideas).toHaveCount(0);

  // No wider than a phone.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: "Ideas", exact: true }).click();
  await expect(ideas.locator(".idea")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

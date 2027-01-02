// The front page: what Cerberus opens on. The name, one button back to the
// story you were in, and the words for everywhere else along the bottom.

import { expect, test } from "@playwright/test";
import { ensureConnected, finished, json, newStory, openStory, pastTheGate, stateNow } from "./helpers.ts";
import type { AppState } from "../../src/shared/types.ts";

test.beforeEach(({ page }) => pastTheGate(page));

test("opens on the front page, and the button goes back to the story that was left", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Cerberus", level: 1 })).toBeVisible();
  await expect(page.getByText("A quiet night, in Tallow Row")).toBeVisible();
  // Its picture came with the app and could be drawn.
  await expect.poll(() => page.locator(".intro-art").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
  await page.getByRole("button", { name: "Continue where you left off" }).click();
  await finished(page);
  await expect(page).toHaveURL(new RegExp(`#/world/${story.worldId}/story/${story.storyId}$`));
});

test("the words along the bottom lead to the pages as they always were, and one there leads back", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/");
  const words = page.getByRole("navigation", { name: "Cerberus" });
  await expect(words.getByRole("link")).toHaveText(["Worlds", "Atlas", "Rule book", "Guide", "Phone link", "Settings"]);
  await words.getByRole("link", { name: "Settings" }).click();
  // Settings has a list of its own where the app's words stand, with the way back on top.
  await expect(page.getByRole("navigation", { name: "Sections of Settings" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the front page" }).click();
  await expect(page.getByRole("heading", { name: "Cerberus", level: 1 })).toBeVisible();
  await words.getByRole("link", { name: "Worlds" }).click();
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  // The browser's own way back works too.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Cerberus", level: 1 })).toBeVisible();
});

test("with no story played yet, the button leads to the worlds", async ({ page }) => {
  await page.route("**/api/state", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...((await answer.json()) as AppState), lastPlayed: null } });
  });
  await page.goto("/");
  await expect(page.getByText("No story has been played yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue where you left off" })).toHaveCount(0);
  await page.getByRole("button", { name: "Choose a world" }).click();
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
});

test("says which story it would go back to as it stands now, not as it was when the app was opened", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await expect(page.locator(".settings-page")).toBeVisible();
  const story = await newStory(request);
  await page.goto(story.url);
  await finished(page);
  await page.evaluate(() => (window.location.hash = "#/front"));
  await page.getByRole("button", { name: "Continue where you left off" }).click();
  await expect(page).toHaveURL(new RegExp(`#/world/${story.worldId}/story/${story.storyId}$`));
  expect((await stateNow(request)).lastPlayed).toEqual({ worldId: story.worldId, storyId: story.storyId });
});

for (const [name, width, height] of [["a phone", 390, 780], ["a small phone", 360, 640], ["a phone on its side", 780, 390]] as const) {
  test(`fits ${name}: nothing hangs over an edge, and every word is in reach`, async ({ page, request }) => {
    await openStory(page, request);
    await page.setViewportSize({ width, height });
    await page.goto("about:blank");
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Continue where you left off" })).toBeInViewport({ ratio: 1 });
    for (const link of await page.getByRole("navigation", { name: "Cerberus" }).getByRole("link").all()) await expect(link).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  });
}

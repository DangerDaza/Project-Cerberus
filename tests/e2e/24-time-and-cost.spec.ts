import { expect, test } from "@playwright/test";
import type { StoryUsage } from "../../src/shared/usage.ts";
import { json, openElse, openStory, say, sayFrom } from "./helpers.ts";

// Time and cost: one of a story's pages. It adds up what every reply and
// every taking of notes saved about itself, and counts again when the story
// moves on.

test("a story's time and cost are added up, and count again after the next reply", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await say(page, "Sam puts the kettle on.");

  await openElse(page, "Time and cost");
  const main = page.locator('main[data-page="time"]');
  await expect(main.getByRole("heading", { name: "Time and cost", level: 1 })).toBeVisible();

  // What the page shows is what the app has saved, no more.
  const usage = (await json<{ usage: StoryUsage }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/usage`))).usage;
  expect(usage.reply.requests).toBeGreaterThanOrEqual(2);

  const times = main.locator('table[data-table="times"]');
  await expect(times.getByRole("row", { name: /^A whole reply/ })).toContainText(String(usage.reply.total!.count));
  await expect(times.getByRole("row", { name: /^The first word of a reply/ })).toContainText(" s");

  const tokens = main.locator('table[data-table="tokens"]');
  const narrator = tokens.getByRole("row", { name: /^The narrator's replies/ });
  await expect(narrator.getByRole("cell").nth(0)).toHaveText(String(usage.reply.requests));
  await expect(narrator.getByRole("cell").nth(4)).toHaveText(usage.reply.tokens.outputTokens.toLocaleString("en-GB"));
  await expect(tokens.getByRole("row", { name: /^In all/ }).getByRole("cell").nth(0)).toHaveText(String(usage.all.requests));

  // One bar for each reply that came back whole.
  await expect(main.locator("[data-bars] li")).toHaveCount(usage.recent.length);
  // And it says what it cannot count.
  await expect(main.locator("[data-left-out]")).toContainText("The tracker, the two heads and the pretend player");

  // The next reply is counted without the page being opened afresh.
  await sayFrom(page, "Time and cost", "Sam looks out at the rain.");
  await expect(narrator.getByRole("cell").nth(0)).toHaveText(String(usage.reply.requests + 1));
  await expect(main.locator("[data-bars] li")).toHaveCount(usage.recent.length + 1);
});

test("on a phone, the time and cost page fits the screen", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const { worldId, storyId } = await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await page.goto(`/#/world/${worldId}/story/${storyId}/time`);
  const main = page.locator('main[data-page="time"]');
  await expect(main.locator('table[data-table="tokens"]')).toBeVisible();
  // The wide table scrolls inside its own box; the page itself is no wider than the screen.
  const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wider).toBeLessThanOrEqual(1);
});

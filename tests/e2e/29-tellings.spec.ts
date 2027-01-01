// The telling you left. Take a few turns back with Undo, play on differently,
// and the turns you left can still be gone back to: one word under the line
// lists them, and going to one keeps the telling you were in. Off until it is
// switched on in Settings.

import { expect, test, type Page } from "@playwright/test";
import type { AppState, PlayState } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, replies, storyWord } from "./helpers.ts";

test.afterEach(async ({ request }) => {
  await request.put("/api/tellings", { data: { on: false } });
});

const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true });
const word = (page: Page) => page.getByRole("button", { name: "Other tellings", exact: true });
const list = (page: Page) => page.getByRole("region", { name: "Other tellings" });
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Writes a line and waits for the whole reply to it. */
async function say(page: Page, words: string): Promise<void> {
  const before = await replies(page).count();
  await composer(page).fill(words);
  await composer(page).press("Enter");
  await expect(page.locator(".story .msg-player").getByText(words, { exact: true })).toBeVisible();
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);
}

/** Takes the last exchange off, and waits until it is gone. */
async function takeBack(page: Page): Promise<void> {
  const before = await replies(page).count();
  await (await storyWord(page, "Undo")).click();
  await expect(replies(page)).toHaveCount(before - 1);
}

const has = (page: Page, words: string) => page.locator(".story .msg-player").getByText(words, { exact: true });

test("until it is switched on, playing on after Undo offers nothing and keeps nothing", async ({ page, request }) => {
  const story = await openStory(page, request);
  expect((await json<AppState>(await request.get("/api/state"))).keepTellings).toBe(false);
  await say(page, "Sam hangs up his coat.");
  await takeBack(page);
  await say(page, "Sam keeps his coat on.");
  await expect(word(page)).toHaveCount(0);
  const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
  expect(state.tellings).toEqual([]);
  const refused = await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/telling`, { data: { id: 0 } });
  expect(refused.status()).toBe(409);
});

test("switched on in Settings, the turns you left are listed, and the story goes to them and back", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto("/#/settings/tellings");
  await page.locator("[data-keep-tellings]").getByLabel("Keep the telling I leave").click();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).keepTellings).toBe(true);
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await finished(page);

  await say(page, "Sam hangs up his coat.");
  await say(page, "Sam opens the back door and calls the dog in.");
  await say(page, "Sam dries the dog with the old towel.");
  const firstTelling = await replies(page).allInnerTexts();
  // Straight after Undo there is only Put it back: nothing has been left yet.
  await takeBack(page);
  await takeBack(page);
  await expect(word(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Put it back", exact: true })).toBeVisible();

  await say(page, "Sam leaves the door shut.");
  await expect(page.getByRole("button", { name: "Put it back", exact: true })).toHaveCount(0);
  await expect(has(page, "Sam opens the back door and calls the dog in.")).toHaveCount(0);
  const secondTelling = await replies(page).allInnerTexts();

  // The word opens a short list that says what was left.
  await word(page).click();
  await expect(list(page).locator("li")).toHaveCount(1);
  await expect(list(page).locator("li")).toContainText(/2 turns, left (just now|a minute ago)\. It begins: “Sam opens the back door and calls the dog in\.”/);

  // Going to it brings the turns back exactly as they were, and shuts the list.
  await list(page).getByRole("button", { name: "Go to it" }).click();
  await expect(list(page)).toHaveCount(0);
  await expect(has(page, "Sam dries the dog with the old towel.")).toBeVisible();
  await expect(has(page, "Sam leaves the door shut.")).toHaveCount(0);
  await expect(replies(page)).toHaveCount(4);
  expect(await replies(page).allInnerTexts()).toEqual(firstTelling);
  // The line you write on is left alone.
  await expect(composer(page)).toHaveValue("");

  // The telling that was left in its turn is kept, also after the page is opened again.
  await page.reload();
  await finished(page);
  await word(page).click();
  await expect(list(page).locator("li")).toContainText("1 turn, left");
  await expect(list(page).locator("li")).toContainText("It begins: “Sam leaves the door shut.”");
  await list(page).getByRole("button", { name: "Go to it" }).click();
  await expect(has(page, "Sam leaves the door shut.")).toBeVisible();
  await expect(replies(page)).toHaveCount(3);
  expect(await replies(page).allInnerTexts()).toEqual(secondTelling);
  await expect(has(page, "Sam dries the dog with the old towel.")).toHaveCount(0);
});

test("the list opens over the story, shuts on Escape and on Close, and goes when a new scene begins", async ({ page, request }) => {
  await request.put("/api/tellings", { data: { on: true } });
  const story = await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await takeBack(page);
  await say(page, "Sam keeps his coat on.");

  await word(page).click();
  await expect(list(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
  await word(page).click();
  await expect(list(page)).toBeVisible();
  await page.getByRole("dialog", { name: "Other tellings" }).getByRole("button", { name: "Close" }).click();
  await expect(list(page)).toHaveCount(0);

  // A new scene settles which telling happened: the other is no longer offered.
  const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
  const ended = await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/scene/end`, {
    data: { scene: { place: "The yard", storyTime: "2026-03-04T08:00", weather: "Dry" }, castIds: state.cast.map((c) => c.personId) },
  });
  expect(ended.ok()).toBe(true);
  await page.reload();
  await expect(composer(page)).toBeVisible();
  await expect(undo(page)).toBeVisible();
  await expect(word(page)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 } });

  test("the word and its list fit, and the story goes to the telling that was left", async ({ page, request }) => {
    await request.put("/api/tellings", { data: { on: true } });
    await openStory(page, request);
    await say(page, "Sam opens the back door and calls the dog in from the rain, twice, and then once more.");
    await takeBack(page);
    await say(page, "Sam leaves the door shut.");

    await (await storyWord(page, "Other tellings")).click();
    await expect(list(page)).toBeVisible();
    await expect(list(page).getByRole("button", { name: "Go to it" })).toBeInViewport();
    expect(await sideways(page)).toBe(0);
    await list(page).getByRole("button", { name: "Go to it" }).click();
    await expect(has(page, "Sam opens the back door and calls the dog in from the rain, twice, and then once more.")).toBeVisible();
    await expect(has(page, "Sam leaves the door shut.")).toHaveCount(0);
    expect(await sideways(page)).toBe(0);
  });
});

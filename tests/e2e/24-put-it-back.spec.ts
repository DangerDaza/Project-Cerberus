// Undo has a way back. One slip of the finger on Undo used to cost a reply
// for good: now "Put it back" stands beside it until the story moves on.

import { expect, test, type Page } from "@playwright/test";
import { composer, finished, openStory, replies, storyWord } from "./helpers.ts";

const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true });
const putBack = (page: Page) => page.getByRole("button", { name: "Put it back", exact: true });
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Writes a line and waits for the whole reply to it. */
async function say(page: Page, words: string): Promise<void> {
  const before = await replies(page).count();
  await composer(page).fill(words);
  await composer(page).press("Enter");
  await expect(page.locator(".msg-player").getByText(words, { exact: true })).toBeVisible();
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);
}

/** What a reply says, without the few words that show beside it on hover. */
const wordsOf = (page: Page): Promise<string[]> => replies(page).last().locator(".beat").allInnerTexts();

test("Put it back returns what Undo took off, and takes your words off the line again", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await expect(replies(page)).toHaveCount(2);
  const reply = await wordsOf(page);
  expect(reply.join(" ")).toContain("Stand-in narrator");
  // There is nothing to put back until something has been undone.
  await expect(putBack(page)).toHaveCount(0);

  await undo(page).click();
  await expect(replies(page)).toHaveCount(1);
  await expect(composer(page)).toHaveValue("Sam hangs up his coat.");
  await expect(putBack(page)).toBeVisible();

  await putBack(page).click();
  await expect(replies(page)).toHaveCount(2);
  // The same reply, not a new one.
  expect(await wordsOf(page)).toEqual(reply);
  await expect(page.locator(".msg-player").getByText("Sam hangs up his coat.", { exact: true })).toBeVisible();
  await expect(composer(page)).toHaveValue("");
  await expect(putBack(page)).toHaveCount(0);
  await expect(undo(page)).toBeVisible();
});

test("words changed on the line since Undo stay there when the exchange is put back", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await undo(page).click();
  await expect(composer(page)).toHaveValue("Sam hangs up his coat.");
  await composer(page).fill("Sam keeps his coat on.");
  await putBack(page).click();
  await expect(replies(page)).toHaveCount(2);
  await expect(composer(page)).toHaveValue("Sam keeps his coat on.");
});

test("Put it back is still offered after the page is opened again, and goes once the story moves on", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await say(page, "Sam puts the kettle on.");
  await undo(page).click();
  await expect(replies(page)).toHaveCount(2);
  await undo(page).click();
  await expect(replies(page)).toHaveCount(1);

  await page.reload();
  await finished(page);
  await expect(putBack(page)).toBeVisible();
  // The last one taken off comes back first.
  await putBack(page).click();
  await expect(replies(page)).toHaveCount(2);
  await expect(page.locator(".msg-player").getByText("Sam hangs up his coat.", { exact: true })).toBeVisible();
  await expect(putBack(page)).toBeVisible();

  // Writing something new is a choice for the story as it stands: the other exchange can no longer be put back.
  await composer(page).fill("");
  await say(page, "Sam sits down instead.");
  await expect(putBack(page)).toHaveCount(0);
  await expect(page.getByText("Sam puts the kettle on.", { exact: true })).toHaveCount(0);
});

test("on a phone the words under the story still fit with Put it back among them", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, request);
  await say(page, "Sam hangs up his coat.");
  await (await storyWord(page, "Undo")).click();
  const back = await storyWord(page, "Put it back");
  await expect(back).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await back.click();
  await expect(replies(page)).toHaveCount(2);
});

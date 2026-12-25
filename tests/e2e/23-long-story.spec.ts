// A story that has gone on for weeks must open and take a typed letter as
// quickly as a new one. So a long story is drawn from its newest part, with
// "Show earlier" above it, and its rows are stacked in the plainest way.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { NEWEST, SPARE } from "../../src/web/play/earlier.ts";
import { composer, ensureConnected, finished, json, newStory, replies } from "./helpers.ts";

/** Plays a story by the server alone until it is just long enough for some of it to be held back. */
async function longStory(request: APIRequestContext): Promise<{ url: string; api: string; lines: number }> {
  await ensureConnected(request);
  const story = await newStory(request);
  const api = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const settled = async (): Promise<void> => {
    await expect.poll(async () => (await json<{ live: unknown }>(await request.get(`${api}/live`))).live, { timeout: 15_000, intervals: [5] }).toBeNull();
  };
  await settled();
  let lines = (await json<PlayState>(await request.get(api))).messages.length;
  for (let turn = 1; lines < NEWEST + SPARE; turn++) {
    await json(await request.post(`${api}/send`, { data: { text: `Sam says line ${turn} of a long evening.`, note: "" } }));
    await settled();
    lines += 2;
  }
  lines = (await json<PlayState>(await request.get(api))).messages.length;
  return { url: story.url, api, lines };
}

const rows = (page: Page) => page.locator(".transcript-inner > .msg, .transcript-inner > .event-line, .transcript-inner > .scene-mark");
const earlier = (page: Page) => page.locator(".earlier");
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Scrolls to the top of what is drawn, and waits until the page has let go of its foot (a word arriving in that same instant takes it back down). */
async function toTheTop(page: Page): Promise<void> {
  const story = page.locator(".story");
  await expect(async () => {
    await story.evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(120);
    expect(await story.evaluate((el) => el.scrollTop)).toBe(0);
  }).toPass();
}

/**
 * Presses one of the words above the story and says how far the first line drawn moved on the screen.
 * Where it stands is read in the same breath as the press, so nothing can come between the two.
 */
function pressAndWatch(page: Page, word: string): Promise<number> {
  return page.evaluate(async (name) => {
    const first = document.querySelector(".transcript-inner > .msg, .transcript-inner > .event-line, .transcript-inner > .scene-mark")!;
    const before = first.getBoundingClientRect().top;
    [...document.querySelectorAll<HTMLButtonElement>(".earlier button")].find((b) => b.textContent === name)!.click();
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    return first.getBoundingClientRect().top - before;
  }, word);
}

test("a long story opens at its newest part, and Show earlier brings the rest back without moving what is being read", async ({ page, request }) => {
  test.setTimeout(180_000);
  const { url, lines } = await longStory(request);
  expect(lines).toBeGreaterThanOrEqual(NEWEST + SPARE);
  const held = lines - NEWEST;

  await page.goto(url);
  await finished(page);

  // Only the newest lines are on the page, and a row above them says how much is not.
  await expect(rows(page)).toHaveCount(NEWEST);
  await expect(earlier(page)).toContainText("earlier replies are not shown, which keeps a long story quick.");
  await expect(earlier(page)).toContainText(new RegExp(`^${Math.floor(held / 2)} earlier replies`));
  await expect(page.getByText("Sam says line 1 of a long evening.", { exact: true })).toHaveCount(0);
  // The newest reply is in view, as it always was.
  await expect(replies(page).last()).toBeInViewport();

  // The rows are stacked plainly. As a column of flex items every one of them was measured again for each letter typed.
  expect(await page.locator(".transcript-inner").evaluate((el) => getComputedStyle(el).display)).toBe("block");

  // Playing on leaves what is held where it is.
  await composer(page).fill("Sam puts the kettle on.");
  await composer(page).press("Enter");
  await expect(page.locator(".msg-player").getByText("Sam puts the kettle on.", { exact: true })).toBeVisible();
  // The reply's row is there as soon as the narrator starts on it.
  await expect(rows(page)).toHaveCount(NEWEST + 2);
  await expect(earlier(page)).toContainText(new RegExp(`^${Math.floor(held / 2)} earlier replies`));

  // Show earlier, pressed while that reply is still being written at the foot of the page:
  // the first line drawn stays exactly where it is when the rest arrives above it.
  await toTheTop(page);
  const words = (await rows(page).first().innerText()).slice(0, 40);
  expect(Math.abs(await pressAndWatch(page, "Show earlier"))).toBeLessThan(2);
  await expect(earlier(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(lines + 2);
  await expect(page.getByText("Sam says line 1 of a long evening.", { exact: true })).toHaveCount(1);
  expect((await rows(page).nth(held).innerText()).slice(0, 40)).toBe(words);
  // It is well down the page now, not at its top.
  expect(await page.locator(".story").evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
  await finished(page);

  // Opened again, it is drawn from its newest part again. This time the foot of the page grows in the very
  // instant the earlier rows arrive, as it does when a word of a reply lands just then: 300px stand in for
  // the word. The line being read must not move for that either.
  await page.reload();
  await finished(page);
  await expect(rows(page)).toHaveCount(NEWEST);
  await toTheTop(page);
  await page.addStyleTag({ content: '.transcript-inner:not(:has(> .earlier))::after { content: ""; display: block; height: 300px; }' });
  expect(Math.abs(await pressAndWatch(page, "Show earlier"))).toBeLessThan(2);
  await expect(earlier(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(lines + 2);

  // Show all brings the whole of it at once.
  await page.reload();
  await finished(page);
  await expect(rows(page)).toHaveCount(NEWEST);
  await toTheTop(page);
  await earlier(page).getByRole("button", { name: "Show all" }).click();
  await expect(earlier(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(lines + 2);

  // On a phone the row fits the screen like any other.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await finished(page);
  await expect(earlier(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(NEWEST);
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  // Undo takes the newest turn away and leaves the held part alone.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows(page)).toHaveCount(NEWEST - 2);
  await expect(earlier(page)).toBeVisible();
});

test("a story of ordinary length is drawn whole, with no row about earlier lines", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(story.url);
  await finished(page);
  await expect(earlier(page)).toHaveCount(0);
  await expect(page.locator(".scene-mark")).toHaveCount(1);
});

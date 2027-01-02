// From further up a story than a screen, the newest words are a long way down by hand.
// "Jump to the newest words" used to be offered only while a reply was being written.
// It is now a round button at the bottom right, there whenever the reader has scrolled up from them.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { NEAR } from "../../src/web/play/away.ts";
import { composer, ensureConnected, json, newStory, replies, setNarratorModel } from "./helpers.ts";

/** A story with a few replies in it, played by the server alone, so that it runs over several screens. */
async function someStory(request: APIRequestContext, turns: number): Promise<{ url: string; api: string }> {
  await ensureConnected(request);
  const story = await newStory(request);
  const api = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const settled = async (): Promise<void> => {
    await expect.poll(async () => (await json<{ live: unknown }>(await request.get(`${api}/live`))).live, { timeout: 15_000, intervals: [5] }).toBeNull();
  };
  await settled();
  for (let turn = 1; turn <= turns; turn++) {
    await json(await request.post(`${api}/send`, { data: { text: `Sam says line ${turn} of the evening.`, note: "" } }));
    await settled();
  }
  return { url: story.url, api };
}

const jump = (page: Page) => page.getByRole("button", { name: "Jump to the newest words" });
/** How far below the window's foot the story still runs. */
const under = (page: Page): Promise<number> => page.locator(".story").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
/** Puts the window so that the story runs `px` below its foot, as a hand on the wheel would. */
async function lift(page: Page, px: number): Promise<void> {
  await page.locator(".story").evaluate((el, by) => el.scrollTo({ top: el.scrollHeight - el.clientHeight - by, behavior: "instant" }), px);
}

for (const size of [
  { name: "PC", width: 1280, height: 720 },
  { name: "phone", width: 390, height: 780 },
]) {
  test(`${size.name}: far up a story, a button at the bottom right jumps back to the newest words`, async ({ page, request }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const { url } = await someStory(request, 8);
    await page.goto(url);
    await expect(replies(page)).toHaveCount(9);
    await expect(composer(page)).toBeVisible();

    // At the newest words there is nothing to jump to.
    expect(await under(page)).toBeLessThan(NEAR);
    await expect(jump(page)).toHaveCount(0);

    // A little way up, with nothing being written, it is there already.
    await lift(page, NEAR + 40);
    await expect(jump(page)).toBeVisible();

    // Further up it stays, at the right, just over the box you write in, big enough for a finger.
    await lift(page, size.height * 2);
    await expect(jump(page)).toBeVisible();
    const box = (await jump(page).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    const line = (await composer(page).boundingBox())!;
    expect(box.x).toBeGreaterThan(line.x + line.width - 100);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y).toBeGreaterThan(size.height / 2);
    expect(box.y + box.height).toBeLessThanOrEqual(line.y);

    // Pressed, the page is at the newest words again, the word is gone and the line can be typed in.
    await jump(page).click();
    await expect.poll(() => under(page)).toBeLessThan(NEAR);
    await expect(jump(page)).toHaveCount(0);
    await expect(composer(page)).toBeInViewport();

    // From the very top of a long way it does not glide: it is there at once.
    await page.locator(".story").evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
    await expect(jump(page)).toBeVisible();
    expect(await under(page)).toBeGreaterThan(size.height * 3);
    await jump(page).click();
    expect(await under(page)).toBeLessThan(NEAR);

    // Nothing sticks out sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

for (const size of [
  { name: "PC", width: 1280, height: 720 },
  { name: "phone", width: 390, height: 780 },
]) {
  test(`${size.name}: a story left scrolled up opens at its newest words again after a look at another page`, async ({ page, request }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const { url } = await someStory(request, 8);
    await page.goto(url);
    await expect(replies(page)).toHaveCount(9);
    expect(await under(page)).toBeLessThan(NEAR);

    // Read a long way up, then go to another page without touching the line (which would bring the foot back by itself).
    await lift(page, size.height * 3);
    await expect(jump(page)).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    if (size.name === "PC") {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("heading", { name: "Atlas", level: 1 })).toBeVisible();
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("link", { name: "Everything else" }).click();
      await page.getByRole("link", { name: "The story", exact: true }).click();
    }

    // Nothing in the story changed meanwhile, so nothing is drawn anew. It is at its newest words all the same, not at its top.
    await expect(composer(page)).toBeInViewport();
    expect(await under(page)).toBeLessThan(NEAR);
    await expect(jump(page)).toHaveCount(0);
  });
}

test("pressed while a reply is being written, the page lands on the newest words and follows them to the end", async ({ page, request }) => {
  const { url } = await someStory(request, 3);
  await setNarratorModel(request, "stand-in-slow");
  try {
    await page.goto(url);
    await expect(replies(page)).toHaveCount(4);
    await composer(page).fill("Sam waits to see what comes of it.");
    await composer(page).press("Enter");
    await expect(replies(page)).toHaveCount(5);

    // A line or two up is enough to be left behind while it writes, so the word is offered at once.
    await expect(async () => {
      await lift(page, 200);
      await expect(jump(page)).toBeVisible({ timeout: 500 });
    }).toPass();
    await jump(page).click();
    // It does not glide towards where the foot was: it is at the foot, and stays with it.
    expect(await under(page)).toBeLessThan(NEAR);
    await expect(page.getByRole("button", { name: "Another version" })).toBeVisible({ timeout: 20_000 });
    expect(await under(page)).toBeLessThan(NEAR);
    await expect(jump(page)).toHaveCount(0);
  } finally {
    await setNarratorModel(request, "stand-in");
  }
});

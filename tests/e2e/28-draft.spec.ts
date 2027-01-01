// A half-written line follows you from one device to the next. It used to be
// kept only in the browser it was typed in: start a line on the PC, pick up
// the phone, and it was not there.

import { expect, test, type Browser, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, newStory, openStory, replies } from "./helpers.ts";

/** The line going up to the server. */
const goesUp = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith("/draft") && r.ok());

/** A second device looking at the same Cerberus: its own browser, with nothing kept in it. */
async function phone(browser: Browser, like: Page): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, baseURL: new URL(like.url()).origin });
  return context.newPage();
}

const storyUrl = (s: { worldId: string; storyId: number }): string => `/#/world/${s.worldId}/story/${s.storyId}`;

/** What happens when a device gets its connection back: the story is fetched afresh. Waits until it has arrived. */
async function comesBack(page: Page): Promise<void> {
  const fetched = page.waitForResponse((r) => r.request().method() === "GET" && /\/stories\/\d+$/.test(new URL(r.url()).pathname) && r.ok());
  await page.evaluate(() => void window.dispatchEvent(new Event("online")));
  await fetched;
}

test("a line begun on the PC is on the phone, and sending it there takes it off the PC", async ({ page, request, browser }) => {
  const story = await openStory(page, request);
  const up = goesUp(page);
  await composer(page).fill("Sam puts the kettle on");
  await up;

  const other = await phone(browser, page);
  await other.goto(storyUrl(story));
  await finished(other);
  await expect(composer(other)).toHaveValue("Sam puts the kettle on");

  // Written on from the phone: the PC has it the next time it fetches the story.
  const more = goesUp(other);
  await composer(other).fill("Sam puts the kettle on and waits");
  await more;
  await comesBack(page);
  await expect(composer(page)).toHaveValue("Sam puts the kettle on and waits");

  // Sent from the phone.
  await composer(other).press("Enter");
  await expect(replies(other)).toHaveCount(2);
  await finished(other);
  await expect(composer(other)).toHaveValue("");

  // The PC shows it in the story, once, and no longer offers it to be sent a second time.
  await expect(page.locator(".msg-player").getByText("Sam puts the kettle on and waits", { exact: true })).toBeVisible();
  await expect(composer(page)).toHaveValue("");
  await expect(replies(page)).toHaveCount(2);
  await other.context().close();
});

test("what you are typing is never replaced by what another device wrote", async ({ page, request, browser }) => {
  const story = await openStory(page, request);
  const other = await phone(browser, page);
  await other.goto(storyUrl(story));
  await finished(other);

  // The phone writes a line, and it goes up.
  const up = goesUp(other);
  await composer(other).fill("From the phone");
  await up;

  // The PC is in the middle of a line of its own, which has not gone up yet, when the story arrives again.
  await page.route("**/draft", (route) => route.abort());
  await composer(page).fill("From the PC");
  await comesBack(page);
  await expect(composer(page)).toHaveValue("From the PC");

  // Its line goes up when it can, and the phone, which has not touched its own since, follows.
  const late = goesUp(page);
  await page.unroute("**/draft");
  await comesBack(page);
  await late;
  await comesBack(other);
  await expect(composer(other)).toHaveValue("From the PC");
  await expect(composer(page)).toHaveValue("From the PC");
  await other.context().close();
});

test("a line whose sending is still failing when the connection comes back goes up after all", async ({ page, request }) => {
  await openStory(page, request);
  // The first try hangs until it is let go, and then fails. Everything after it gets through.
  let fail = (): void => {};
  let tries = 0;
  await page.route("**/draft", async (route) => {
    if (++tries > 1) return route.continue();
    await new Promise<void>((done) => (fail = done));
    await route.abort();
  });
  await composer(page).fill("Sam counts the spoons");
  await expect.poll(() => tries).toBe(1);
  const up = goesUp(page);
  await comesBack(page);
  fail();
  await up;
});

test("a line typed while Cerberus could not be reached is kept through a refresh and goes up after it", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.route("**/draft", (route) => route.abort());
  await composer(page).fill("Sam waits by the window");
  // Long enough for it to have tried, and failed.
  await page.waitForTimeout(1200);
  const kept = async (): Promise<string> =>
    (await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).draft.text;
  expect(await kept()).toBe("");

  await page.unroute("**/draft");
  await page.reload();
  await finished(page);
  await expect(composer(page)).toHaveValue("Sam waits by the window");
  await expect.poll(kept).toBe("Sam waits by the window");
});

test("a line kept by an older Cerberus, on this device only, goes up the first time the story is opened", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  // What the browser held before lines followed you: the words and nothing else.
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("planted")) localStorage.setItem(key, value);
      sessionStorage.setItem("planted", "yes");
    },
    [`cerberus.draft.${story.worldId}.${story.storyId}`, JSON.stringify({ text: "Sam counts the coins", note: "quietly" })] as const,
  );
  await page.goto(story.url);
  await finished(page);
  await expect(composer(page)).toHaveValue("Sam counts the coins");
  await expect
    .poll(async () => (await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).draft)
    .toMatchObject({ text: "Sam counts the coins", note: "quietly" });
});

test("wiping the line out by hand wipes it on the other device too", async ({ page, request, browser }) => {
  const story = await openStory(page, request);
  const up = goesUp(page);
  await composer(page).fill("Sam thinks better of it");
  await up;
  const other = await phone(browser, page);
  await other.goto(storyUrl(story));
  await finished(other);
  await expect(composer(other)).toHaveValue("Sam thinks better of it");

  const gone = goesUp(page);
  await composer(page).fill("");
  await gone;
  await comesBack(other);
  await expect(composer(other)).toHaveValue("");
  await other.context().close();
});

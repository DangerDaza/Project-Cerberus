import { expect, test, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, say } from "./helpers.ts";

// Where you left off: a few quiet lines over the line you write on, when a
// story is opened hours after its last line. Off until switched on in
// Settings; nothing in it is written for the occasion.

test.afterEach(async ({ request }) => {
  await request.put("/api/leftoff", { data: { on: false } });
});

const strip = (page: Page) => page.locator("[data-left-off]");

/** The browser believes it is this many days later. Timers go on running. */
const daysLater = (page: Page, days: number) => page.clock.setFixedTime(new Date(Date.now() + days * 24 * 3_600_000 + 60_000));

test("until it is switched on, a story opened days later says nothing of where it was left", async ({ page, request }) => {
  const story = await openStory(page, request);
  expect((await json<AppState>(await request.get("/api/state"))).leftOff).toBe(false);
  await daysLater(page, 3);
  await page.reload();
  await finished(page);
  await expect(strip(page)).toHaveCount(0);
  expect(story.storyId).toBeGreaterThan(0);
});

test("switched on in Settings, a story opened three days later says how long ago, your last line and what is open", async ({ page, request }) => {
  const story = await openStory(page, request);
  await say(page, "Sam hangs up his coat and asks where the dog has got to.");
  await json(await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/quests`, { data: { kind: "promise", text: "Walk the dog before the rain stops" } }));

  await page.goto("/#/settings/leftoff");
  await page.locator("[data-left-off-switch]").getByLabel("Say where I left off").click();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).leftOff).toBe(true);

  // The same sitting: nothing is said.
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await finished(page);
  await expect(strip(page)).toHaveCount(0);

  // Three days on.
  await daysLater(page, 3);
  await page.reload();
  await finished(page);
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toContainText("You were last here 3 days ago.");
  await expect(strip(page)).toContainText("Your last line: “Sam hangs up his coat and asks where the dog has got to.”");
  await expect(strip(page)).toContainText("Still open:");
  await expect(strip(page).locator(".leftoff-list li")).toHaveText(["Walk the dog before the rain stops"]);
  // The story is still at its newest words, and the line can be written on.
  await expect(strip(page)).toBeInViewport();
  await expect(composer(page)).toBeInViewport();

  // Hide puts it away, and it stays away when the page is opened again.
  await strip(page).getByRole("button", { name: "Hide" }).click();
  await expect(strip(page)).toHaveCount(0);
  await page.reload();
  await finished(page);
  await expect(strip(page)).toHaveCount(0);
});

test("it goes by itself as soon as the story moves on", async ({ page, request }) => {
  await request.put("/api/leftoff", { data: { on: true } });
  await openStory(page, request);
  await say(page, "Sam puts the kettle on.");
  await daysLater(page, 10);
  await page.reload();
  await finished(page);
  await expect(strip(page)).toContainText("You were last here 10 days ago.");

  await say(page, "Sam pours two cups and carries them through.");
  await expect(strip(page)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 } });

  test("the lines fit the screen, with the line you write on still in sight", async ({ page, request }) => {
    await request.put("/api/leftoff", { data: { on: true } });
    const story = await openStory(page, request);
    await say(page, "Sam hangs up his coat and asks where the dog has got to, twice, because nobody answered the first time.");
    await json(await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/quests`, { data: { kind: "debt", text: "Forty owed to the neighbour for the fence, to be paid back by the end of the month" } }));
    await daysLater(page, 21);
    await page.reload();
    await finished(page);
    await expect(strip(page)).toContainText("You were last here 3 weeks ago.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const box = (await strip(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await expect(composer(page)).toBeInViewport();
  });
});

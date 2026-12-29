import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import type { HeadsChatJob } from "../../src/shared/headschat.ts";
import { backToStory, composer, drawnAs, json, openElse, openStory, replies, say } from "./helpers.ts";

// Evil and Chaos talking beside the story: a column on a wide screen, their
// newest line over the box on a narrower one. The stand-in gives each of them
// a line a round; the second is meant when the passage says "They may mean it."

const PHONE = { width: 390, height: 780 };
const column = (page: Page) => page.getByRole("complementary", { name: "Evil and Chaos" });
const strip = (page: Page) => page.locator(".heads-strip");
const sheet = (page: Page) => page.getByRole("dialog", { name: "Evil and Chaos" });

async function chat(request: APIRequestContext, change: Partial<HeadsChatJob>): Promise<void> {
  const app = await json<AppState>(await request.get("/api/state"));
  await json(await request.put("/api/heads-chat", { data: { ...app.headsChat, ...change } }));
}

test.afterEach(async ({ request }) => {
  await chat(request, { on: false, every: 3, influence: true });
  await drawnAs(request, "rows");
});

test("on a wide screen they talk in a column of their own, and a line the story took up says so", async ({ page, request }) => {
  await chat(request, { on: true, every: 2 });
  await openStory(page, request);
  await expect(column(page)).toContainText("They have said nothing yet. They speak after every 2 replies.");
  await expect(strip(page)).toBeHidden();
  await say(page, "I sit down. They may mean it.");
  const lines = column(page).getByRole("listitem");
  await expect(lines).toHaveCount(2);
  await expect(lines.first()).toContainText("Evil (Stand-in Evil, round 1)");
  await expect(lines.first().locator("b")).not.toHaveCSS("color", await lines.last().locator("b").evaluate((b) => getComputedStyle(b).color));

  await say(page, "I wait.");
  await expect(replies(page).last()).toContainText("A dog barks twice");
  await expect(lines.last()).toContainText("The story took this up: “A dog barks twice");

  // The column stands clear of the story, and of Cast View on the other side.
  const story = (await replies(page).last().boundingBox())!;
  const side = (await column(page).boundingBox())!;
  expect(story.x + story.width).toBeLessThanOrEqual(side.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await column(page).getByRole("button", { name: "Say something now" }).click();
  await expect(lines).toHaveCount(4);
});

test("on a phone their newest line stands over the box, always the same height, and opens the rest", async ({ page, request }) => {
  await page.setViewportSize(PHONE);
  await chat(request, { on: true, every: 1 });
  await openStory(page, request);
  await expect(column(page)).toBeHidden();
  await expect(strip(page)).toContainText("Chaos (Stand-in Chaos, round 1)");
  const before = (await strip(page).boundingBox())!;
  const box = (await composer(page).boundingBox())!;
  expect(before.y + before.height).toBeLessThanOrEqual(box.y);
  await say(page, "I sit down.");
  await expect(strip(page)).toContainText("round 2");
  expect((await strip(page).boundingBox())!.height).toBe(before.height);

  await strip(page).click();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(4);
  // It opens at the newest.
  await expect.poll(() => sheet(page).locator(".heads-lines").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);
  await sheet(page).getByRole("button", { name: "Say something now" }).click();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(6);
  await sheet(page).getByRole("button", { name: "Close" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator(".story")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a window too narrow for three columns uses the strip, and so does the page of only words", async ({ page, request }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await chat(request, { on: true, every: 1 });
  await openStory(page, request);
  await expect(strip(page)).toBeVisible();
  await expect(column(page)).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(column(page)).toBeVisible();
  await drawnAs(request, "words");
  await page.reload();
  await expect(strip(page)).toBeVisible();
  await expect(column(page)).toHaveCount(0);
});

test("Settings says how often, what it may do and whether at all", async ({ page, request }) => {
  await chat(request, { on: true });
  await openStory(page, request);
  await expect(column(page)).toBeVisible();
  await openElse(page, "Settings");
  await page.getByRole("link", { name: "Evil and Chaos talking" }).click();
  const part = page.locator("[data-heads-chat]");
  const kept = async (): Promise<HeadsChatJob> => (await json<AppState>(await request.get("/api/state"))).headsChat;
  await part.getByLabel("How often they speak").selectOption({ label: "After every 5 replies" });
  await part.getByLabel("Let what they say move the story").uncheck();
  await expect.poll(kept).toMatchObject({ on: true, every: 5, influence: false });
  await part.getByLabel("Let them talk beside the story").uncheck();
  await expect.poll(kept).toMatchObject({ on: false });
  await backToStory(page);
  await expect(composer(page)).toBeVisible();
  await expect(column(page)).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
});

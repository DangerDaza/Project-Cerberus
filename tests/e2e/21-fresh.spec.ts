import { expect, test } from "@playwright/test";
import type { WaysView } from "../../src/shared/fresh.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { stateNow, composer, finished, json, openStory, say, settingSwitch } from "./helpers.ts";

// Fresh material: each person's own ways of showing a moment, and worn
// phrases cut from what the narrator rereads. Both off until switched on.

test.afterEach(async ({ request }) => {
  await request.put("/api/fresh", { data: { trim: false, stock: false } });
});

test("both switches are off to begin with, and a person's page says nothing of their ways", async ({ page, request }) => {
  const story = await openStory(page, request);
  expect((await stateNow(request)).fresh).toEqual({ trim: false, stock: false });
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  const sarah = world.people.find((p) => p.name === "Sarah")!;
  const ways = await json<WaysView>(await request.get(`/api/worlds/${story.worldId}/people/${sarah.id}/ways`));
  expect(ways.on).toBe(false);
  expect(ways.moments.every((m) => m.lines.length === 0)).toBe(true);
  expect((await request.post(`/api/worlds/${story.worldId}/people/${sarah.id}/ways/write`, { data: {} })).status()).toBe(409);
});

test("switched on, a person gets ways of their own, the narrator is handed them, and they can be changed by hand", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto("/#/settings/fresh");
  // An address from before leads to the two rows, which are under Writing now.
  await expect(page.getByRole("heading", { name: "Writing", level: 1 })).toBeVisible();
  await settingSwitch(page, "Give each character their own gestures").click();
  await settingSwitch(page, "Cut worn phrases").click();
  await expect.poll(async () => (await stateNow(request)).fresh).toEqual({ trim: true, stock: true });

  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await finished(page);
  await say(page, "I wait.");
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  const sarah = world.people.find((p) => p.name === "Sarah")!;
  const waysAt = `/api/worlds/${story.worldId}/people/${sarah.id}/ways`;
  // Written in the background after the reply.
  await expect.poll(async () => (await json<WaysView>(await request.get(waysAt))).moments[0]!.lines.length).toBe(4);
  await say(page, "Show how they are.");
  await expect(page.locator('article[aria-label="Narrator"]').last()).toContainText("Sets the sarah");
  await expect(composer(page)).toBeVisible();

  // On their page: read, change by hand, have them written again.
  await page.goto(`/#/world/${story.worldId}/people`);
  await page
    .getByRole("button", { name: /^Sarah/ })
    .first()
    .click();
  await page.getByRole("tab", { name: "Dialogue" }).click();
  const field = page.locator("[data-ways]");
  await expect(field).toContainText("24 things only they would do");
  await field.getByRole("button", { name: "Read or change them" }).click();
  const uneasy = field.getByLabel("When they are uneasy or on edge");
  await uneasy.fill("Turns her spoons over in a row on the table.\nCounts the spoons again from the far end.");
  await field.getByRole("button", { name: "Save their ways" }).click();
  await expect(field).toContainText("Their ways are saved.");
  expect((await json<WaysView>(await request.get(waysAt))).moments[0]!.lines).toEqual(["Turns her spoons over in a row on the table.", "Counts the spoons again from the far end."]);
  await field.getByRole("button", { name: "Have them written again" }).click();
  await expect(field).toContainText("Written again");
  await expect(uneasy).toHaveValue(/Sets the sarah/);

  // No wider than a phone.
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

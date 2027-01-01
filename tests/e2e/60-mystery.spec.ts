import { expect, test } from "@playwright/test";
import { ensureConnected, json, openElse, openStory } from "./helpers.ts";

// A mystery: thought up with its answer settled, shown as a question, told only when asked for.

const PICTURES = process.env.CERBERUS_PICTURES;
test.afterEach(async ({ request }) => void (await request.put("/api/truth", { data: { on: false } })));

test("a mystery is thought up, keeps its answer, tells it when asked, and is taken out", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/mystery");
  await expect(page.locator(".wipe")).toHaveCount(0);
  const box = page.getByRole("checkbox", { name: "Let a story have a mystery" });
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/mystery-settings.png` });

  const { worldId, storyId } = await openStory(page, request);
  await openElse(page, "A mystery");
  await expect(page.getByRole("heading", { name: "A mystery", level: 1 })).toBeVisible();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/mystery-before.png` });
  await page.getByRole("button", { name: "Think one up" }).click();
  await expect(page.getByRole("heading", { name: "Who emptied the blue tin?" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Nothing found yet.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("to pay a debt");
  expect(JSON.stringify(await json(await request.get(`/api/worlds/${worldId}/stories/${storyId}/mystery`)))).not.toContain("to pay a debt");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/mystery-question.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/mystery-phone.png` });

  await page.getByRole("button", { name: "Tell me the answer" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Tell me" }).click();
  await expect(page.locator("main")).toContainText("to pay a debt");
  await expect(page.locator("main")).toContainText("Your character doesn't know this yet.");

  await page.getByRole("button", { name: "Take it out of the story" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take it out" }).click();
  await expect(page.getByRole("button", { name: "Think one up" })).toBeVisible();
});

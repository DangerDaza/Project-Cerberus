// How much goes out with each reply: three sliders under The narrator.

import { expect, test, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { ensureConnected, json } from "./helpers.ts";

const PICTURES = process.env.CERBERUS_PICTURES;
const atRest = (page: Page) => expect(page.locator(".wipe")).toHaveCount(0);
const limits = { focusMost: 4, keepMessages: 20, mostTokens: 60000 };

test.afterEach(async ({ request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  await json(await request.put("/api/narrator", { data: { ...app.narrator, ...limits } }));
});

test("the sliders say what they do as they move, and stay as set", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/narrator");
  await atRest(page);
  const cards = page.getByRole("slider", { name: /Whole cards for at most/ });
  const messages = page.getByRole("slider", { name: /word for word/ });
  const size = page.getByRole("slider", { name: /^A request may/ });
  await expect(cards).toHaveValue("4");
  await expect(messages).toHaveValue("20");
  await expect(size).toHaveValue("60000");

  await cards.fill("1");
  await expect(page.getByText("Whole cards for at most 1 person", { exact: true })).toBeVisible();
  await messages.fill("110");
  await expect(page.getByText("Every message of those scenes word for word", { exact: true })).toBeVisible();
  await size.fill("32000");
  await expect(page.getByText("A request may hold about 32,000 tokens", { exact: true })).toBeVisible();
  // Moved one after another without a pause, each is saved and none undoes another.
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).narrator).toMatchObject({ focusMost: 1, keepMessages: 0, mostTokens: 32000 });
  await page.reload();
  await expect(cards).toHaveValue("1");
  await expect(messages).toHaveValue("110");
  await expect(size).toHaveValue("32000");

  for (const [name, width, height] of [["desktop", 1440, 900], ["phone", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await cards.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (PICTURES) await page.screenshot({ path: `${PICTURES}/context-${name}.png` });
  }
});

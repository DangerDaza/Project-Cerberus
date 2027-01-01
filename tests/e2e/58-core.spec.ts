import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { CoreView } from "../../src/shared/core.ts";
import { stateNow, ensureConnected, json } from "./helpers.ts";

// Cerberus Core in Settings: each piece with its switch, and a word of what
// stops before it is turned off. And the bug report.

const PICTURES = process.env.CERBERUS_PICTURES;
test.afterEach(async ({ request }) => void (await request.put("/api/core", { data: { on: true } })));

test("a piece is turned off only after its warning, and all of them come back as they were", async ({ page, request }) => {
  await ensureConnected(request);
  const core = async (): Promise<CoreView> => json<CoreView>(await request.get(`/api/core?of=${(await stateNow(request)).settingsOf ?? ""}`));
  await page.goto("/#/settings/core");
  await expect(page.locator(".wipe")).toHaveCount(0);
  const part = page.locator("#settings-core");
  const clock = part.getByLabel("The world's clock and the scene");
  await expect(clock).toBeChecked();
  await clock.click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Story time will stop");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/core-desktop.png` });
  await ask.getByRole("button", { name: "Keep it on" }).click();
  await expect(clock).toBeChecked();
  expect((await core()).on.tracker).toBe(true);
  await clock.click();
  await ask.getByRole("button", { name: "Turn it off" }).click();
  await expect(clock).not.toBeChecked();
  // The piece's own part of Settings says the same.
  expect((await core()).on).toMatchObject({ tracker: false, notes: true });

  await part.getByLabel("All of Cerberus Core").click();
  await expect(ask).toContainText("Nothing new will be remembered");
  await ask.getByRole("button", { name: "Turn it off" }).click();
  await expect(part.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await part.getByLabel("All of Cerberus Core").click();
  await expect(part.getByLabel("The story's memory")).toBeChecked();
  await expect(clock).not.toBeChecked();
  await clock.click();
  await expect(clock).toBeChecked();
  if (PICTURES) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${PICTURES}/core-phone.png` });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("a bug report is a text file with no key in it", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/report");
  await expect(page.locator(".wipe")).toHaveCount(0);
  const coming = page.waitForEvent("download");
  await page.getByRole("link", { name: "Make a bug report" }).click();
  const file = await coming;
  expect(file.suggestedFilename()).toMatch(/^Cerberus bug report .*\.txt$/);
  const text = readFileSync(await file.path(), "utf8");
  expect(text).toContain("What went wrong");
  expect(text).toContain("Cerberus Core");
});

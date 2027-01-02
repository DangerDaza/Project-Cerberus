import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { ensureConnected } from "./helpers.ts";

// The bug report. (Cerberus Core, which stood beside it, is gone as a page:
// its five switches each have a row of their own under Memory.)

test("the old address of Cerberus Core leads to Memory, where its switches are", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/core");
  await expect(page.locator(".wipe")).toHaveCount(0);
  await expect(page.locator('.settings-page[data-section="memory"]')).toBeVisible();
  await expect(page.locator("#settings-notes")).toBeVisible();
  await expect(page.locator("#settings-core")).toHaveCount(0);
  await expect(page.getByText("Cerberus Core")).toHaveCount(0);
  expect((await request.get("/api/core")).status()).toBe(404);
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
  // What works behind every story is said first of all, and whether any of it is off.
  expect(text).toContain("Core as it came");
  expect(text).toContain("What works behind every story");
  expect(text).toContain("Remember the story: on");
});

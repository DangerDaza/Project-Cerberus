// A story saved as a file from its world's page: one Markdown document with
// the words the screen has shown, named after the story.

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openStory, say } from "./helpers.ts";

test("a story is saved as a file from its world's page, with what was written in it", async ({ page, request }) => {
  const story = await openStory(page, request);
  await say(page, "Sam hangs his coat on the door.");

  await page.goto(`/#/world/${story.worldId}`);
  const save = page.getByRole("button", { name: "Save A quiet night as a file" });
  await expect(save).toHaveText("Save as a file");
  const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
  expect(download.suggestedFilename()).toBe("A quiet night.md");

  const file = readFileSync(await download.path(), "utf8");
  expect(file.startsWith('---\ntitle: "A quiet night"\n')).toBe(true);
  expect(file).toContain("\n# A quiet night\n");
  expect(file).toContain("(you):** Sam hangs his coat on the door.");
  expect(file).toMatch(/\n## .+\n/);

  // Saving takes nobody anywhere: the world's page is still there, and the story still opens.
  await expect(page.getByRole("button", { name: "Rename or delete A quiet night" })).toBeVisible();
  await page.getByRole("link", { name: /^A quiet night/ }).click();
  await expect(page.getByText("Sam hangs his coat on the door.")).toBeVisible();
});

test("on a phone, a story's row keeps all its words on the screen", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const story = await openStory(page, request);
  await page.goto(`/#/world/${story.worldId}`);
  await expect(page.getByRole("button", { name: "Save A quiet night as a file" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Rename or delete A quiet night" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

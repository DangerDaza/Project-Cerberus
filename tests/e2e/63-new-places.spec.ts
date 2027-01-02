import { expect, test, type Page } from "@playwright/test";
import type { Place } from "../../src/shared/types.ts";
import { chapter, finished, json, openStory, say } from "./helpers.ts";

// Places a story makes up, kept as places of the world, and those it has been to already, added when ticked.

const names = async (page: Page, worldId: string): Promise<string[]> => (await json<{ places: Place[] }>(await page.request.get(`/api/worlds/${worldId}`))).places.map((p) => p.name);

test("a tavern the story goes to joins Places, and goes again with Undo", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await say(page, "We are at The Crooked Lantern, a tavern with a green door.");
  await finished(page);
  await expect.poll(() => names(page, worldId)).toContain("The Crooked Lantern");
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect.poll(() => names(page, worldId)).not.toContain("The Crooked Lantern");
});

test("with the switch off it does not, and what was visited can be ticked instead", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto("/#/settings/newplaces");
  const box = page.locator("[data-newplaces] input[type=checkbox]");
  await expect(box).toBeChecked();
  await box.click();
  await expect(box).not.toBeChecked();
  await page.goBack();
  await finished(page);
  await say(page, "We go to the old lock.");
  await finished(page);

  await page.goto(`/#/world/${worldId}`);
  await chapter(page, "Places");
  const visited = page.locator("[data-visited]");
  const add = visited.getByRole("button", { name: "Add the ticked ones" });
  await expect(add).toBeDisabled();
  const first = visited.getByRole("checkbox").first();
  const name = (await visited.locator("label.check span").first().innerText()).trim();
  await first.check();
  await add.click();
  await expect.poll(() => names(page, worldId)).toContain(name);
  await expect(page.locator(".list-row-title", { hasText: name })).toBeVisible();
  // On again, as it was.
  await request.put("/api/new-places", { data: { on: true } });
});

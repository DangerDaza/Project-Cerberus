// Settings of a world: each world has its own, one can be given another's, a
// new one can start with them, and the look is the same everywhere.

import { expect, test } from "@playwright/test";
import type { AppState, WorldDetail } from "../../src/shared/types.ts";
import { composer, json, newStreet, openStory, part } from "./helpers.ts";

const of = async (request: Parameters<typeof newStreet>[0], id: string): Promise<AppState> => json<AppState>(await request.get(`/api/state?of=${id}`));

test("a setting under This world is changed there and in no other, and turning to another world shows that one's", async ({ page, request }) => {
  const here = await openStory(page, request);
  const other = await newStreet(request);
  await page.goto("/#/settings/ideas");
  await expect(page.locator("[data-settings-world]")).toHaveValue(here.worldId);
  const tick = page.locator("[data-ideas] input[type=checkbox]").first();
  const before = await tick.isChecked();
  await tick.click();
  await expect.poll(async () => (await of(request, here.worldId)).ideas).toBe(!before);
  expect((await of(request, other.id)).ideas).toBe(before);

  await page.locator("[data-settings-world]").selectOption(other.id);
  await expect(page.locator("[data-settings-world]")).toHaveValue(other.id);
  await expect(tick).toBeChecked({ checked: before });
  // Still on the same part, and the world that was picked is kept over a reload.
  await page.reload();
  await expect(page.locator("[data-settings-world]")).toHaveValue(other.id);
  await expect(tick).toBeChecked({ checked: before });
});

test("one world's settings are copied to another, after a question that says what is replaced", async ({ page, request }) => {
  const from = await openStory(page, request);
  const to = await newStreet(request);
  await json(await request.put("/api/word", { data: { on: true }, headers: { "x-cerberus-world": from.worldId } }));
  await page.goto("/#/settings/word");
  await page.locator("[data-settings-world]").selectOption(to.id);
  const tick = page.locator("[data-word] input[type=checkbox]").first();
  await expect(tick).not.toBeChecked();
  await page.getByRole("button", { name: "Copy settings from another world" }).click();
  const dialog = page.getByRole("dialog", { name: "Copy settings from another world" });
  await dialog.getByLabel("Copy from").selectOption(from.worldId);
  await expect(dialog).toContainText("is replaced");
  // Put away, nothing is changed.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(tick).not.toBeChecked();
  await page.getByRole("button", { name: "Copy settings from another world" }).click();
  await dialog.getByLabel("Copy from").selectOption(from.worldId);
  await dialog.getByRole("button", { name: "Copy them" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tick).toBeChecked();
  expect((await of(request, to.id)).word).toBe(true);
});

test("a new world can start with another world's settings", async ({ page, request }) => {
  const from = await openStory(page, request);
  await json(await request.put("/api/word", { data: { on: true }, headers: { "x-cerberus-world": from.worldId } }));
  await page.goto("/#/worlds");
  await page.getByRole("button", { name: /^(New world|Create a world)/ }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Name", { exact: true }).fill("Marrow Point");
  await form.getByLabel("Settings to start with").selectOption(from.worldId);
  await form.getByRole("button", { name: /^(Save|Create)/ }).first().click();
  await expect(page).toHaveURL(/#\/world\/marrow-point-[0-9a-f]+/);
  const { worlds } = await json<{ worlds: Pick<WorldDetail, "id" | "name">[] }>(await request.get("/api/worlds"));
  expect((await of(request, worlds.find((w) => w.name === "Marrow Point")!.id)).word).toBe(true);
});

test("an address from before leads to the one Settings, and back to its story", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  for (const [was, now] of [
    ["settings", "settings"],
    ["settings/voices", "settings/voices"],
    ["heads", "settings/heads"],
  ]) {
    await page.goto(`/#/world/${worldId}/story/${storyId}/${was}`);
    await expect(page).toHaveURL(new RegExp(`#/${now}$`));
    await expect(page.locator("[data-settings-world]")).toHaveValue(worldId);
  }
  await page.getByRole("link", { name: "Back to the story" }).click();
  await expect(composer(page)).toBeVisible();
});

test("on a phone Settings is its groups, a group opens to its parts, and nothing sticks out", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await openStory(page, request);
  await page.goto("/#/settings");
  await expect(page.getByRole("group", { name: "This world" })).toBeVisible();
  await (await part(page, "Scene tracker")).tap();
  await expect(page.getByRole("heading", { name: "Scene tracker", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.goBack();
  // The group is as it was left.
  await expect(page.getByRole("link", { name: "Scene tracker" })).toBeVisible();
  await context.close();
});

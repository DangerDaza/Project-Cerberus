// The Atlas: every page about a world as the chapters of one book, found from
// the world and from a story, and looked through with one box.

import { expect, test, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atlasLine, composer, elseList, json, newStreet, openElse, openStory, say } from "./helpers.ts";

const atlas = (page: Page) => page.locator(".atlas");
const box = (page: Page) => page.getByRole("searchbox", { name: "Search the Atlas" });
const found = (page: Page) => page.getByRole("region", { name: "Found in the Atlas" });

test("every chapter of a world's Atlas opens, and the Atlas is a press away from each", async ({ page, request }) => {
  // Some twenty pages there and back: twenty seconds on a usual day on GitHub.
  test.setTimeout(90_000);
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}`);
  await page.locator(".frame-index").getByRole("link", { name: "Atlas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Atlas", level: 1 })).toBeVisible();
  await expect(atlas(page).getByRole("heading", { level: 2 })).toHaveText(["Characters and places", "What is happening", "Lore and rules"]);
  // The front page says the pages once: the list at the left has none of them.
  await expect(page.locator(".frame-index").getByRole("link", { name: "Characters", exact: true })).toHaveCount(0);
  const words = await atlas(page).locator(".atlas-chapters a").evaluateAll((all) => all.map((a) => a.getAttribute("data-chapter")!));
  expect(words.length).toBeGreaterThan(12);
  for (const id of words) {
    const link = atlas(page).locator(`[data-chapter="${id}"]`);
    const to = (await link.getAttribute("href"))!;
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${to.replace(/[/?]/g, "\\$&")}$`));
    await expect(atlas(page)).toHaveCount(0);
    await expect(page.locator(".wipe")).toHaveCount(0);
    // The way back on top of the list at the left, or the row above a page that needs the whole width.
    await page.getByRole("link", { name: "Atlas", exact: true }).filter({ visible: true }).first().click();
    await expect(atlas(page)).toBeVisible();
  }
});

test("the Atlas opens over a story, its pages stay in the story, and Esc goes back to where you were writing", async ({ page, request }) => {
  const { storyId } = await openStory(page, request);
  await composer(page).fill("Half a line");
  await composer(page).press("Tab");
  await expect(atlas(page)).toBeVisible();
  // The first from the Atlas's own page, the rest from the list that page opens.
  await atlasLine(page, "Characters").click();
  for (const word of ["Plots", "Memory", "Big changes"]) {
    await elseList(page).getByRole("link", { name: new RegExp(`^${word}`) }).click();
    await expect(page).toHaveURL(new RegExp(`/story/${storyId}/`));
    await expect(page.getByRole("link", { name: /back to the story$/ })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(composer(page)).toHaveValue("Half a line");
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}$`));
});

test("one box finds people, places and chapters, and says so when there is nothing", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}/atlas`);
  await box(page).fill("sarah");
  await expect(found(page).locator(".atlas-found-name").first()).toContainText("Sarah");
  // A page is found by what it used to be called, and by what is on it now.
  await box(page).fill("inventory");
  await expect(found(page).locator(".list-row-title")).toHaveText(["Characters"]);
  await box(page).fill("chance cards");
  await expect(found(page).locator(".list-row-title")).toHaveText(["Random events"]);
  await box(page).fill("zeppelin");
  await expect(page.getByText("Nothing in the Atlas says that.")).toBeVisible();
  // Esc empties the box before it does anything else.
  await box(page).press("Escape");
  await expect(box(page)).toHaveValue("");
  await expect(atlas(page).getByRole("heading", { name: "What is happening" })).toBeVisible();
});

test("the search never tells what a player's own pages keep to themselves", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  await json(await request.post(`/api/worlds/${worldId}/knives`, { data: { personId: world.people[0]!.id, text: "The pewter locket was stolen." } }));
  await page.goto(`/#/world/${worldId}/atlas`);
  await box(page).fill("pewter locket");
  await expect(page.getByText("Nothing in the Atlas says that.")).toBeVisible();
});

test("the world picked at the top is the one the Atlas shows, and Settings follows it", async ({ page, request }) => {
  const first = await openStory(page, request);
  const other = await newStreet(request);
  await page.goto(`/#/world/${first.worldId}/atlas`);
  await page.locator("[data-atlas-world]").selectOption(other.id);
  await expect(page).toHaveURL(new RegExp(`#/world/${other.id}/atlas$`));
  // It has no story yet, so there is nothing that is about one.
  await expect(atlas(page).getByRole("heading", { name: "Characters and places" })).toBeVisible();
  await expect(atlas(page).locator('[data-chapter="now"]')).toHaveCount(0);
  await page.locator(".frame-index").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.locator("[data-settings-world]")).toHaveValue(other.id);
});

test("on a phone the Atlas is two presses from the line you write on, and fits", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const { storyId } = await openStory(page, request);
  await say(page, "I look round.");
  await page.getByRole("link", { name: /everything else/i }).first().tap();
  await elseList(page).getByRole("link", { name: /^Atlas/ }).tap();
  await expect(atlas(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await atlas(page).getByRole("link", { name: /^Characters/ }).tap();
  await expect(page.getByRole("heading", { name: "Characters", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(atlas(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}/atlas$`));
  await context.close();
});

test("the prompt inspector is one page with three leaves", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "The last reply");
  const leaves = page.getByRole("navigation", { name: "Prompt inspector" }).getByRole("link");
  await expect(leaves).toHaveText(["The last reply", "Everything sent", "Time and cost"]);
  for (const leaf of await leaves.all()) {
    await leaf.click();
    await expect(leaf).toHaveAttribute("aria-current", "page");
    await expect(elseList(page).getByRole("link", { name: "Prompt inspector" })).toHaveAttribute("aria-current", "page");
  }
});

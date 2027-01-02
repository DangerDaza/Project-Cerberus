// Finding the way: from the front page or a story to the world's people, on a
// phone and on a computer, and each page headed with its own name.

import { expect, test } from "@playwright/test";
import { composer, elseList, finished, json, openStory, pastTheGate } from "./helpers.ts";

test.beforeEach(({ page }) => pastTheGate(page));

const PHONE = { width: 390, height: 844 };

test("on a phone, Stories, the Atlas, People, Places and the rest stand above every page of a world", async ({ page, request }) => {
  await page.setViewportSize(PHONE);
  const { worldId } = await openStory(page, request);
  for (const [at, heading] of [
    ["", "Tallow Row"],
    ["/people", "Characters"],
    ["/places", "Places"],
    ["/plots", "Plots"],
    ["/about", "About this world"],
    ["/memory", "What this world remembers"],
    ["/lore", "Lorebooks"],
    ["/web", "Relationships"],
    ["/things", "Inventory"],
    ["/revenge", "Revenge"],
  ] as const) {
    await page.goto(`/#/world/${worldId}${at}`);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    const near = page.getByRole("navigation", { name: "Go to" });
    await expect(near.getByRole("link")).toHaveText(["Stories", "Atlas", "Characters", "Places", "More"]);
    for (const link of await near.getByRole("link").all()) await expect(link).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.getByRole("link", { name: "Characters", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Characters", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Characters", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "More", exact: true }).click();
  // The list is the page now, so the row over it would only say it twice.
  await expect(page.getByRole("navigation", { name: "Go to" })).toHaveCount(0);
  await page.getByRole("link", { name: "Atlas", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Knives and chance/ }).filter({ visible: true }).first()).toBeVisible();
});

for (const [name, size] of [["a phone", PHONE], ["a computer", { width: 1440, height: 900 }]] as const) {
  test(`on ${name}, a story leads to its world's people, and they lead back to it`, async ({ page, request }) => {
    await page.setViewportSize(size);
    const { worldId, storyId } = await openStory(page, request);
    await page.getByRole("link", { name: /everything else/i }).first().click();
    const atlas = elseList(page).getByRole("link", { name: /^Atlas/ });
    if ((await atlas.getAttribute("aria-current")) !== "page") await atlas.click();
    await page.locator('.atlas [data-chapter="people"]').click();
    await expect(page.getByRole("heading", { name: "Characters", level: 1 })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/story/${storyId}/people$`));
    await page.getByRole("link", { name: /^The story$|back to the story$/ }).filter({ visible: true }).first().click();
    await expect(composer(page)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/story/${storyId}$`));
  });

  test(`on ${name}, New character on the front page opens the form, then the pages that make them`, async ({ page, request }) => {
    await page.setViewportSize(size);
    const { worldId } = await openStory(page, request);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await page.goto("about:blank");
    await page.goto("/");
    await page.getByRole("button", { name: "New character" }).click();
    const form = page.getByRole("dialog", { name: "A new person" });
    await expect(form.getByLabel("Who are they in the world")).toHaveValue("player");
    await form.getByLabel("Name", { exact: true }).fill("Nera Vance");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.locator('[data-maker-step="race"]')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/people$`));
  });
}

test("the form opened by New character is put away by Back, and a reload does not open it again", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto("about:blank");
  await page.goto("/");
  await page.getByRole("button", { name: "New character" }).click();
  await expect(page.getByRole("dialog", { name: "A new person" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/people$`));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Characters", level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Someone added the ordinary way is the narrator's to play, as before.
  await page.getByRole("button", { name: "Add a character" }).click();
  await expect(page.getByLabel("Who are they in the world")).not.toHaveValue("player");
});

test("the form for a new story leads to a new character, and asks first when something was typed in it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await finished(page);
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("button", { name: "New story" }).click();
  const story = page.getByRole("dialog", { name: "A new story" });
  await story.getByLabel("Title").fill("The second night");
  await story.getByRole("button", { name: "New character" }).click();
  const question = page.getByRole("dialog", { name: "Leave without saving?" });
  await question.getByRole("button", { name: "Keep writing" }).click();
  await expect(story.getByLabel("Title")).toHaveValue("The second night");
  await story.getByRole("button", { name: "New character" }).click();
  await question.getByRole("button", { name: "Throw it away" }).click();
  await expect(page.getByRole("dialog", { name: "A new person" })).toBeVisible();
  await expect(page.getByLabel("Who are they in the world")).toHaveValue("player");
});

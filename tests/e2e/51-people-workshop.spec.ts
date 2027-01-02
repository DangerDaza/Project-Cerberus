import { expect, test, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, openPerson, openStory, personRow } from "./helpers.ts";

// People is a wall of portraits, and a person's page is laid out like the
// Character Workshop: their portrait on one side, what they are on tabs.

/** The phone's own Back, once a dialog that has just opened is at rest. */
const back = async (page: Page): Promise<void> => {
  await page.waitForTimeout(120);
  await page.goBack();
};
const people = (worldId: string): string => `/#/world/${worldId}/people`;

for (const [name, size] of [["a computer", { width: 1440, height: 900 }], ["a phone", { width: 390, height: 844 }]] as const) {
  test(`on ${name}, everyone is a portrait, found by name or by who plays them, and every tab of their page is in sight`, async ({ page, request }) => {
    await page.setViewportSize(size);
    const { worldId } = await openStory(page, request);
    await page.goto(people(worldId));
    await expect(personRow(page, "Sarah")).toBeVisible();
    await expect(personRow(page, "Sam Calloway")).toBeVisible();

    await page.getByRole("searchbox", { name: "Find someone" }).fill("sara");
    await expect(page.locator("[data-people] [data-person-row]")).toHaveCount(1);
    await page.getByRole("searchbox", { name: "Find someone" }).fill("nobody at all");
    await expect(page.getByText("Nobody here matches that.")).toBeVisible();
    await page.getByRole("searchbox", { name: "Find someone" }).fill("");
    await page.getByRole("button", { name: "You can play" }).click();
    await expect(personRow(page, "Sam Calloway")).toBeVisible();
    await expect(personRow(page, "Sarah")).toHaveCount(0);
    await page.getByRole("button", { name: "The narrator plays" }).click();
    await expect(personRow(page, "Sarah")).toBeVisible();
    await expect(personRow(page, "Sam Calloway")).toHaveCount(0);

    const sarah = await openPerson(page, worldId, "Sarah");
    await expect(sarah.locator("[data-stage]")).toBeInViewport();
    const words = ["Identity", "Appearance", "Dialogue", "Description", "Voice", "Secrets and Knives", "Tags", "Inventory", "Quests", "Relationships", "Memory"];
    const sideways = (): Promise<number> => sarah.evaluate((el) => el.scrollWidth - el.clientWidth);
    if (size.width > 760) {
      // Two rows of tabs, each under its name, and all of them in sight.
      const tabs = sarah.getByRole("tab");
      await expect(sarah.locator('[role="tab"] .tab-word')).toHaveText(words);
      await expect(sarah.locator(".workshop-row-name")).toHaveText(["Who they are", "In the story"]);
      for (const tab of await tabs.all()) {
        await expect(tab).toBeInViewport({ ratio: 1 });
        await tab.click();
        await expect(tab).toHaveAttribute("aria-selected", "true");
        await expect(sarah.getByRole("tabpanel")).toHaveCount(1);
        expect(await sideways()).toBeLessThanOrEqual(0);
      }
      // The arrow keys go along the tabs, and round.
      await page.keyboard.press("ArrowRight");
      await expect(sarah.getByRole("tab", { name: "Identity" })).toBeFocused();
    } else {
      // On a narrow screen the tabs are a list of parts, and a part opens in the list's place.
      const all = sarah.locator("[data-all-parts]");
      await all.click();
      await expect(sarah.locator('[role="tab"] .tab-word')).toHaveText(words);
      expect(await sideways()).toBeLessThanOrEqual(0);
      for (const word of words) {
        await sarah.getByRole("tab", { name: word }).click();
        await expect(sarah.getByRole("tabpanel")).toHaveCount(1);
        await expect(sarah.getByRole("tab")).toHaveCount(0);
        expect(await sideways()).toBeLessThanOrEqual(0);
        await all.click();
      }
      await sarah.getByRole("tab", { name: "Identity" }).click();
    }
    await expect(sarah.getByLabel("Name", { exact: true })).toBeVisible();
    await expect(sarah.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
  });
}

test("what is typed on one tab is still there after looking at another, and Back asks before it is lost", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const sarah = await openPerson(page, worldId, "Sarah", "Dialogue");
  await sarah.getByLabel("How they talk").fill("Slowly, and to the kettle.");
  await sarah.getByRole("tab", { name: "Appearance" }).click();
  await sarah.getByRole("tab", { name: "Dialogue" }).click();
  await expect(sarah.getByLabel("How they talk")).toHaveValue("Slowly, and to the kettle.");
  await back(page);
  const asked = page.getByRole("dialog", { name: "Leave without saving?" });
  await asked.getByRole("button", { name: "Keep writing" }).click();
  await sarah.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sarah).toHaveCount(0);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  expect(world.people.find((p) => p.name === "Sarah")!.voice).toBe("Slowly, and to the kettle.");
});

test("a dialogue colour is picked, seen on their name, asked about when it is not saved, and kept once it is", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const colour = async (): Promise<string> => (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sarah")!.colour;
  const sarah = await openPerson(page, worldId, "Sarah", "Appearance");
  const pick = sarah.getByRole("group", { name: "Dialogue colour" });
  await expect(pick.getByRole("button", { name: "Picked by the app" })).toHaveAttribute("aria-pressed", "true");
  await pick.getByRole("button", { name: /^Colour 3,/ }).click();
  await expect(pick.getByRole("button", { name: "Picked by the app" })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Leave without saving?" }).getByRole("button", { name: "Keep writing" }).click();

  await pick.getByLabel("Any colour, as letters").fill("#66ccff");
  await expect(sarah.locator(".workshop-name")).toHaveCSS("color", "rgb(102, 204, 255)");
  await sarah.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sarah).toHaveCount(0);
  expect(await colour()).toBe("#66ccff");
  await expect(page.locator('[data-dot="Sarah"]')).toHaveCSS("background-color", "rgb(102, 204, 255)");

  // Handed back to the app.
  await openPerson(page, worldId, "Sarah", "Appearance");
  await pick.getByRole("button", { name: "Picked by the app" }).click();
  await sarah.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sarah).toHaveCount(0);
  expect(await colour()).toBe("");
});

test("where the story is set to only the words, People has no colour either", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  try {
    await json(await request.put("/api/storylook", { data: { chat: "words" } }));
    await page.goto(people(worldId));
    await page.reload();
    await expect(personRow(page, "Sarah")).toBeVisible();
    await expect(page.locator("[data-dot]")).toHaveCount(0);
    const sarah = await openPerson(page, worldId, "Sarah", "Appearance");
    await expect(sarah.getByRole("group", { name: "Dialogue colour" })).toContainText("Not shown now");
  } finally {
    await json(await request.put("/api/storylook", { data: { chat: "rows" } }));
  }
});

test("a lorebook is given to someone on their page, saved as it is ticked, and leaving asks nothing", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.post(`/api/worlds/${worldId}/lore/books`, { data: { name: "The mill", about: "", links: [] } }));
  const sarah = await openPerson(page, worldId, "Sarah", "Description");
  const tick = sarah.getByRole("group", { name: "Their lorebooks" }).getByRole("checkbox", { name: /The mill/ });
  await expect(tick).not.toBeChecked();
  await tick.click();
  await expect(tick).toBeChecked();
  await expect(tick).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(sarah).toHaveCount(0);
  await openPerson(page, worldId, "Sarah", "Description");
  await expect(tick).toBeChecked();
});

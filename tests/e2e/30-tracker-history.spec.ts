// How it came to be so: a section of "The world now" that lists every change
// the tracker wrote down for each person and place of the story, with the
// words that showed it, and leads to the line they are in.
//
// It is off until it is ticked in Settings. The stand-in tracker reads plain
// sentences in the player's line ("Walter now wears a wet oilskin."), each
// with the sentence itself as its quote.

import { expect, test, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { backToStory, composer, finished, json, openElse, openStory, say } from "./helpers.ts";

const past = (page: Page) => page.locator('[data-now="past"]');
const tick = (page: Page) => page.getByRole("checkbox", { name: /^Show how it came to be so/ });
/** The words the browser has been asked to mark in the story, as they stand on the page. */
const marked = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const painted = CSS.highlights.get("found");
    return painted ? [...painted].map((range) => (range as Range).toString()) : [];
  });

test("the past of each person and place shows on the world's page once it is ticked in Settings, and a change leads to its line", async ({ page, request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  expect(app.tracker.history).not.toBe(true);
  try {
    const story = await openStory(page, request);
    const storyUrl = `/#/world/${story.worldId}/story/${story.storyId}`;
    await say(page, "Walter Brask walks in. Walter now wears a wet oilskin. This place is now front window broken.");
    await say(page, "An hour passes. Walter now wears a dry jersey.");

    // Off to begin with: the page is as it was.
    await openElse(page, "The world now");
    await expect(page.locator("[data-world-now]").getByRole("heading", { name: "The world now" })).toBeVisible();
    await expect(page.locator('[data-now="here"]')).toContainText("The kitchen at home");
    await expect(past(page)).toHaveCount(0);

    // Ticked in Settings, in the tracker's own part.
    await page.goto("/#/settings/tracker");
    await expect(tick(page)).not.toBeChecked();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/tracker") && r.request().method() === "PUT");
    await tick(page).check();
    await saved;
    expect((await json<AppState>(await request.get("/api/state"))).tracker.history).toBe(true);

    await page.goto(storyUrl);
    await finished(page);
    await openElse(page, "The world now");
    await expect(past(page).getByRole("heading", { name: "How it came to be so" })).toBeVisible();
    // Each person and place is folded until it is opened.
    const walter = past(page).locator('[data-past-person="Walter Brask"]');
    await expect(walter.locator("summary")).toContainText("3 changes");
    await walter.locator("summary").click();
    const looks = walter.locator('[data-past-line="Looks"] [data-past-step]');
    await expect(looks).toHaveCount(2);
    // Newest first, each with its scene, the story's clock and the words that showed it.
    await expect(looks.nth(0)).toContainText("Wears a dry jersey.");
    await expect(looks.nth(0)).toContainText("8:40 pm");
    await expect(looks.nth(1)).toContainText("Wears a wet oilskin.");
    await expect(looks.nth(1)).toContainText("Scene 1");
    await expect(looks.nth(1)).toContainText("7:40 pm");
    await expect(looks.nth(1)).toContainText("“Walter now wears a wet oilskin.”");
    await expect(walter.locator('[data-past-line="Came and went"] [data-past-step]')).toContainText("Came in");
    const kitchen = past(page).locator('[data-past-place="The kitchen at home"]');
    await kitchen.locator("summary").click();
    await expect(kitchen.locator("[data-past-step]")).toContainText("front window broken");

    // Pressing a change opens the story at the line that showed it, the words marked.
    await looks.nth(1).click();
    await expect(composer(page)).toBeVisible();
    await expect(page.locator(".story").getByText("Walter now wears a wet oilskin.").first()).toBeInViewport();
    await expect.poll(() => marked(page)).toContain("Walter now wears a wet oilskin.");

    // Unticked, the section is gone again.
    await page.goto("/#/settings/tracker");
    const cleared = page.waitForResponse((r) => r.url().endsWith("/api/tracker") && r.request().method() === "PUT");
    await tick(page).uncheck();
    await cleared;
    await page.goto(storyUrl);
    await finished(page);
    await openElse(page, "The world now");
    await expect(page.locator('[data-now="here"]')).toContainText("The kitchen at home");
    await expect(past(page)).toHaveCount(0);
    await backToStory(page);
  } finally {
    await json(await request.put("/api/tracker", { data: app.tracker }));
  }
});

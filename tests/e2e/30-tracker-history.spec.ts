// How it came to be so: a fold at the foot of "Scene tracker" that lists every
// change the tracker wrote down for each person and place of the story, with
// the words that showed it, and leads to the line they are in.
//
// It is always there, shut, with no switch in Settings. The stand-in tracker reads plain
// sentences in the player's line ("Walter now wears a wet oilskin."), each
// with the sentence itself as its quote.

import { expect, test, type Page } from "@playwright/test";
import { backToStory, composer, openElse, openStory, say } from "./helpers.ts";

const past = (page: Page) => page.locator('[data-now="past"]');
/** The words the browser has been asked to mark in the story, as they stand on the page. */
const marked = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const painted = CSS.highlights.get("found");
    return painted ? [...painted].map((range) => (range as Range).toString()) : [];
  });

test("the past of each person and place is a fold on the Scene tracker page, with no switch in Settings, and a change leads to its line", async ({ page, request }) => {
  {
    await openStory(page, request);
    await say(page, "Walter Brask walks in. Walter now wears a wet oilskin. This place is now front window broken.");
    await say(page, "An hour passes. Walter now wears a dry jersey.");

    // Settings has no switch for it any more.
    await page.goto("/#/settings/tracker");
    await expect(page.locator("#settings-tracker")).toBeVisible();
    await expect(page.locator(".settings-page").getByText("Show how it came to be so")).toHaveCount(0);
    await page.goBack();
    await expect(composer(page)).toBeVisible();

    // The page ends with the fold, shut: nothing of the past is fetched or drawn until it is opened.
    await openElse(page, "Scene tracker");
    await expect(page.locator("[data-world-now]").getByRole("heading", { name: "Scene tracker" })).toBeVisible();
    await expect(page.locator('[data-now="here"]')).toContainText("The kitchen at home");
    await expect(past(page)).not.toHaveAttribute("open", "");
    await expect(past(page).locator("[data-past-person]")).toHaveCount(0);
    const asked = page.waitForResponse((r) => r.url().endsWith("/track/history"));
    await past(page).locator("> summary").click();
    await asked;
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

    await backToStory(page);
  }
});

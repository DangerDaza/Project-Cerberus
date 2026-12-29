// The tracker: the scene kept up to date from what the story shows, what a
// hand may fix, the fields of a world's own, and the page for the whole world.
//
// The stand-in tracker reads plain sentences in the player's line ("An hour
// passes.", "The weather turns to sleet.", "Walter Brask walks in."), each
// with the sentence itself as its quote.

import { expect, test, type Page } from "@playwright/test";
import type { AppState, PlayState } from "../../src/shared/types.ts";
import { backToStory, finished, json, openElse, openStory, say, sayFrom, undoFrom, who, drawnAs } from "./helpers.ts";

test.afterEach(({ request }) => drawnAs(request, "rows"));

/** The one line that sits with the story. */
const nowLine = (page: Page) => page.locator("[data-now-line]");
/** One line the tracker keeps, by what it is about: "the weather", "Walter Brask, doing". */
const row = (page: Page, what: string) => page.locator(`[data-track="${what}"]`);
/** What the reading of the newest reply changed. */
const read = (page: Page) => page.locator("[data-track-read]");

test("the scene keeps itself up to date from what the story shows, and Undo takes it back", async ({ page, request }) => {
  // On a wide screen the Doom Scroll has this line in its Cast View. In "Only the words" it is under the story.
  await drawnAs(request, "words");
  await openStory(page, request);
  await expect(nowLine(page)).toHaveText(/7:40 pm · The kitchen at home · Rain · with Sarah$/);

  await say(page, "Walter Brask walks in. Walter is busy with the fuse box. An hour passes. The weather turns to sleet.");
  await expect(nowLine(page)).toHaveText(/8:40 pm · The kitchen at home · sleet · with Sarah, Walter Brask$/);

  // The line goes to the scene, where every line the tracker keeps is set out.
  await nowLine(page).getByRole("link").click();
  const scene = who(page);
  await expect(row(page, "the time")).toContainText("8:40 pm");
  await expect(row(page, "the weather")).toContainText("sleet");
  await expect(scene.locator(".cast-item").filter({ hasText: "Walter Brask" })).toBeVisible();
  await expect(row(page, "Walter Brask, doing")).toContainText("Busy with the fuse box.");
  // Each change comes with the words of the story that showed it.
  await expect(read(page)).toHaveAttribute("data-track-read", "read");
  await expect(read(page)).toContainText("An hour passes.");
  await expect(read(page)).toContainText("The weather turns to sleet.");
  await expect(read(page)).toContainText("Walter Brask walks in.");

  // Undo takes the reply back, and with it everything its reading changed.
  await undoFrom(page, "Who is here");
  await expect(row(page, "the time")).toContainText("7:40 pm");
  await expect(row(page, "the weather")).toContainText("Rain");
  await expect(scene.locator(".cast-item").filter({ hasText: "Walter Brask" })).toHaveCount(0);
});

test("a line fixed by hand is left alone until it is let go, and a line can be written by hand", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");

  await page.getByRole("button", { name: "Fix the weather as it is" }).click();
  await expect(row(page, "the weather")).toContainText("Fixed");

  await sayFrom(page, "Who is here", "The weather turns to hail.");
  await expect(read(page)).toHaveAttribute("data-track-read", "read");
  await expect(row(page, "the weather")).toContainText("Rain");
  // What the tracker reported and was not believed is there to read, with the reason.
  await read(page).getByText("One thing it reported was not believed").click();
  await expect(read(page)).toContainText("The weather is fixed by hand.");

  await page.getByRole("button", { name: "Let the weather follow the story again" }).click();
  await expect(row(page, "the weather")).not.toContainText("Fixed");
  await sayFrom(page, "Who is here", "The weather turns to hail.");
  await expect(row(page, "the weather")).toContainText("hail");

  // A line written by hand stands until the story shows otherwise.
  await page.getByRole("button", { name: /^Sarah, looks/ }).click();
  await page.getByRole("textbox", { name: "Sarah, looks" }).fill("Flour to the elbows.");
  await page.keyboard.press("Enter");
  await expect(row(page, "Sarah, looks")).toContainText("Flour to the elbows.");
  await sayFrom(page, "Who is here", "Sarah now wears a green scarf.");
  await expect(row(page, "Sarah, looks")).toContainText("Wears a green scarf.");
});

test("a field of the world's own is kept like the rest", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");

  await who(page).getByRole("button", { name: "Fields of your own" }).click();
  const dialog = page.getByRole("dialog", { name: "Fields of your own" });
  await dialog.getByRole("button", { name: "Add a field" }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Moon");
  await dialog.getByRole("textbox", { name: "What belongs in it" }).fill("Its phase tonight, in a word or two.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, "Moon")).toContainText("Its phase tonight");

  await sayFrom(page, "Who is here", "The moon is now a thin crescent.");
  await expect(row(page, "Moon")).toContainText("a thin crescent");
  await expect(read(page)).toContainText("The moon is now a thin crescent.");
});

test("the world now shows where everyone was last seen", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "Walter Brask walks in. Walter is busy with the fuse box.");
  await expect(nowLine(page)).toHaveText(/with Sarah, Walter Brask$/);
  await say(page, "Walter walks out.");
  await expect(nowLine(page)).toHaveText(/with Sarah$/);

  await openElse(page, "The world now");
  const world = page.locator("[data-world-now]");
  await expect(world.getByRole("heading", { name: "The world now" })).toBeVisible();
  // Here: who is in the scene, and who has left it.
  const here = world.locator('[data-now="here"]');
  await expect(here).toContainText("The kitchen at home");
  await expect(here.locator('[data-here="Sarah"]')).toBeVisible();
  await expect(here.locator('[data-here="Walter Brask"]')).toContainText("left the scene");
  // Nobody the story has not shown is placed anywhere.
  await expect(world.locator('[data-now="unseen"]')).toContainText("Callum Reyes");
  await expect(world.locator('[data-now="unseen"]')).not.toContainText("Walter Brask");
});

test("a place keeps how it has been left, on the scene and on the world's page", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  await expect(row(page, "the place's state")).toContainText("As it always was");

  await sayFrom(page, "Who is here", "This place is now front window broken.");
  await expect(row(page, "the place's state")).toContainText("front window broken");
  await expect(read(page)).toContainText("Its state: front window broken");

  // By hand as well, and it can be fixed like any other line.
  await page.getByRole("button", { name: /^the place's state/ }).click();
  await page.getByRole("textbox", { name: "the place's state" }).fill("Front window boarded up.");
  await page.keyboard.press("Enter");
  await expect(row(page, "the place's state")).toContainText("Front window boarded up.");

  // The scene moves on: the new place has nothing kept, and the old one keeps what was left.
  await sayFrom(page, "Who is here", "We go to Hollin's corner shop.");
  await expect(row(page, "the place")).toContainText("Hollin's corner shop");
  await expect(row(page, "the place's state")).toContainText("As it always was");

  await openElse(page, "The world now");
  const world = page.locator("[data-world-now]");
  const kitchen = world.locator("[data-place-state]").filter({ hasText: "Front window boarded up." });
  await expect(kitchen).toHaveCount(1);
  await expect(world.locator('[data-now="here"] [data-place-state]')).toHaveCount(0);
});

test("switched off, the scene moves only by hand again", async ({ page, request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  try {
    await json(await request.put("/api/tracker", { data: { ...app.tracker, enabled: false } }));
    await openStory(page, request);
    await expect(nowLine(page)).toHaveCount(0);
    await say(page, "An hour passes. The weather turns to sleet.");
    await openElse(page, "Who is here");
    await expect(who(page)).toContainText("Rain");
    await expect(who(page)).not.toContainText("sleet");
    // The one line typed by hand is back in the tracker's place.
    await expect(who(page).getByRole("button", { name: "How are they right now?" }).first()).toBeVisible();
    await expect(read(page)).toHaveCount(0);
    await backToStory(page);
  } finally {
    await json(await request.put("/api/tracker", { data: app.tracker }));
  }
});

test("replies written while the tracker was off are read when asked, from the scene's page", async ({ page, request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  try {
    await json(await request.put("/api/tracker", { data: { ...app.tracker, enabled: false } }));
    const { worldId, storyId } = await openStory(page, request);
    await say(page, "An hour passes. The weather turns to sleet.");
    // The notes of that reply are in before the tracker is switched on again, so it is a reply the tracker never read.
    // The story's opening is another: the story began with the tracker off.
    await expect.poll(async () => (await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).notes.state).toBe("done");
    await json(await request.put("/api/tracker", { data: { ...app.tracker, enabled: true } }));
    await page.reload();
    await finished(page);

    await openElse(page, "Who is here");
    const behind = page.locator("[data-track-behind]");
    await expect(behind).toContainText("The tracker has not read 2 replies of this scene.");
    await expect(row(page, "the time")).toContainText("7:40 pm");
    await expect(row(page, "the weather")).toContainText("Rain");

    await behind.getByRole("button", { name: "Read them now" }).click();
    // Read, it is laid where it belongs, and the note about it is gone.
    await expect(row(page, "the time")).toContainText("8:40 pm");
    await expect(row(page, "the weather")).toContainText("sleet");
    await expect(behind).toHaveCount(0);
    await expect(read(page)).toContainText("An hour passes.");

    // It belongs to its reply like any reading: Undo takes it back.
    await undoFrom(page, "Who is here");
    await expect(row(page, "the time")).toContainText("7:40 pm");
    await expect(behind).toHaveCount(0);
  } finally {
    await json(await request.put("/api/tracker", { data: app.tracker }));
  }
});

test("the tracker has a card of its own in Settings", async ({ page, request }) => {
  await openStory(page, request);
  await page.goto("/#/settings/tracker");
  const card = page.locator('[data-settings="tracker"]');
  await expect(card.getByRole("heading", { name: "The tracker" })).toBeVisible();
  const box = card.getByRole("checkbox", { name: /Keep the scene up to date/ });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).tracker.enabled).toBe(false);
  await box.check();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).tracker.enabled).toBe(true);
});

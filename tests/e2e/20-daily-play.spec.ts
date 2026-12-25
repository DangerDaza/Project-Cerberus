import { expect, test } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, replies, say, setNarratorModel } from "./helpers.ts";

// What trips someone who plays every day: things that only show in a long
// story, after a bad reply, or the day after.

test.afterEach(async ({ request }) => {
  // Tests that switch the narrator to a failing stand-in must not leak into the next.
  const app = await json<AppState>(await request.get("/api/state"));
  if (app.narrator.connectionId !== null && app.narrator.model !== "") await setNarratorModel(request, "");
});

test("losing touch with Cerberus is said where it can be seen, however long the story is", async ({ page, request }) => {
  await openStory(page, request);
  for (const line of ["One.", "Two.", "Three.", "Four."]) await say(page, line);
  // The story is longer than the window now: its first line is far out of sight.
  await expect(replies(page).first()).not.toBeInViewport();

  // Cerberus stops answering, as when its window is closed or a phone loses its signal.
  await page.route("**/api/**", (route) => route.abort());
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  const lost = page.getByText("Lost touch with Cerberus");
  await expect(lost).toBeVisible();
  await expect(lost).toBeInViewport();
  // It is said beside the line being written on, not instead of it.
  await expect(composer(page)).toBeInViewport();

  // It answers again, and the line goes by itself.
  await page.unroute("**/api/**");
  await expect(lost).toBeHidden({ timeout: 15_000 });
});

test("a reply that failed names the button that is really there", async ({ page, request }) => {
  await openStory(page, request);
  for (const model of ["stand-in-empty", "stand-in-refuses"]) {
    await setNarratorModel(request, model);
    await composer(page).fill("I knock on the wall.");
    await composer(page).press("Enter");
    const failed = page.locator(".msg-failed").last();
    await expect(failed.getByRole("button", { name: "Try again" })).toBeVisible();
    // "Another version" is not offered on a reply that failed, so the advice must not send anyone looking for it.
    await expect(failed).toContainText("Press Try again");
    await expect(failed).not.toContainText("Another version");
    await expect(page.getByRole("button", { name: "Another version" })).toHaveCount(0);
    await setNarratorModel(request, "");
    await failed.getByRole("button", { name: "Try again" }).click();
    await finished(page);
  }
});

test("editing a long reply shows all of it: the box is as tall as its words", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  // A reply of a few long paragraphs, each of which wraps over several lines.
  const paragraph = "The kitchen is exactly as it was left, down to the cup on the draining board and the letter propped against it, unopened, with the corner bent where a thumb has worried at it. ";
  const long = [paragraph.repeat(2).trim(), paragraph.repeat(3).trim(), "And the last line of all, which must not be hidden."].join("\n\n");
  const app = await json<{ lastNarratorId: number }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  await json(await request.put(`/api/worlds/${worldId}/stories/${storyId}/messages/${app.lastNarratorId}`, { data: { text: long } }));
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Edit the text" });
  await expect(box).toHaveValue(long);
  // Nothing of it is below the box's own edge.
  const hidden = await box.evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight);
  expect(hidden).toBeLessThanOrEqual(1);
  // It keeps up as more is written.
  await box.press("Control+End");
  await box.pressSequentially("\n\nOne more paragraph, written by hand.");
  expect(await box.evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(page.getByRole("button", { name: "Save" })).toBeInViewport();
});

test("a half-written line is still there after the window is closed and opened again", async ({ page, request, context }) => {
  const { worldId, storyId } = await openStory(page, request);
  await composer(page).fill("Not sent yet, and it is late");
  await page.getByRole("button", { name: "Private note to narrator" }).click();
  await page.getByRole("textbox", { name: "Private note to the narrator" }).fill("Keep it quiet.");
  // The window is closed. Nothing of the page is left but what was saved on this device.
  await page.close();

  const again = await context.newPage();
  await again.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(again);
  await expect(composer(again)).toHaveValue("Not sent yet, and it is late");
  await expect(again.getByRole("textbox", { name: "Private note to the narrator" })).toHaveValue("Keep it quiet.");

  // Once it is sent it is gone for good, and does not come back the next day.
  await composer(again).press("Enter");
  await expect(again.locator(".msg-player-text")).toHaveText("Not sent yet, and it is late");
  await expect(composer(again)).toHaveValue("");
  await finished(again);
  await again.close();
  const third = await context.newPage();
  await third.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(third);
  await expect(composer(third)).toHaveValue("");
});

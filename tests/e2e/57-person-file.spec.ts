import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { json, newStory, newStreet, openElse, openPerson } from "./helpers.ts";

// A person leaves one world as a file and comes into another with everything
// that is theirs. And the scene's time is set right by more or less of it.

const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAKCAIAAAAGpYjXAAAAFElEQVR4nGOcVhHFgA0wYRUdRhIAZ8kBfLWLoYkAAAAASUVORK5CYII=", "base64");

test("a person is exported with their picture, and comes into another world whole", async ({ page, request }) => {
  const from = await newStreet(request);
  const to = await newStreet(request);
  const walter = from.people.find((p) => p.name === "Walter Brask")!;
  await json(await request.put(`/api/worlds/${from.id}/people/${walter.id}/picture`, { data: PICTURE, headers: { "content-type": "image/png" } }));
  await json(await request.put(`/api/worlds/${from.id}/people/${walter.id}/manners`, { data: { stranger: "Short.", familiar: "", close: "Warm." } }));

  const form = await openPerson(page, from.id, "Walter Brask");
  const coming = page.waitForEvent("download");
  await form.getByRole("button", { name: "Export as a file" }).click();
  const file = await coming;
  expect(file.suggestedFilename()).toBe("Walter Brask.png");
  const bytes = readFileSync(await file.path());

  await page.goto(`/#/world/${to.id}/people`);
  await page.reload();
  await page.getByLabel("A character's file, from Cerberus or SillyTavern").setInputFiles({ name: "Walter Brask.png", mimeType: "image/png", buffer: bytes });
  const fresh = page.getByRole("dialog", { name: "A new person" });
  await expect(fresh.locator("[data-card-said]")).toContainText("how they are with strangers and friends");
  await expect(fresh.locator(".face")).toHaveAttribute("data-face", "picture");
  await fresh.getByLabel("Name", { exact: true }).fill("Walter the Second");
  await fresh.getByRole("button", { name: "Save" }).click();
  await expect(fresh).toBeHidden();
  const second = (await json<WorldDetail>(await request.get(`/api/worlds/${to.id}`))).people.find((p) => p.name === "Walter the Second")!;
  expect(second).toMatchObject({ notes: walter.notes, want: walter.want });
  await expect.poll(async () => (await json<{ manners: { close: string } }>(await request.get(`/api/worlds/${to.id}/people/${second.id}/between`))).manners.close).toBe("Warm.");
});

test("a wrong clock is set right by more or less time, never by a date", async ({ page, request }) => {
  const { worldId, storyId, url } = await newStory(request);
  const at = async (): Promise<string> => (await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).scene.storyTime;
  const before = await at();
  await page.goto(url);
  await expect(page.locator(".wipe")).toHaveCount(0);
  await openElse(page, "Who is here");
  const shift = page.locator("[data-clock-shift]");
  await shift.locator("summary").click();
  // An answer that is slow to reach the page: the next press still counts from it.
  await page.route("**/scene", async (route) => {
    const answer = await route.fetch();
    await new Promise((r) => setTimeout(r, 600));
    await route.fulfill({ response: answer });
  });
  await shift.getByRole("button", { name: "1 day more" }).click();
  await expect.poll(at).not.toBe(before);
  // It stays open, so that a second press needs no second opening.
  await shift.getByRole("button", { name: "1 day less" }).click();
  await expect.poll(at).toBe(before);
  await shift.getByRole("button", { name: "1 hour less" }).click();
  await expect.poll(at).not.toBe(before);
  if (process.env.CERBERUS_PICTURES) await page.screenshot({ path: `${process.env.CERBERUS_PICTURES}/clock-desktop.png` });
});

test("a change to the clock that a later look at the story overtook is still what the next press counts from", async ({ page, request }) => {
  const { worldId, storyId, url } = await newStory(request);
  const at = async (): Promise<string> => (await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).scene.storyTime;
  const before = await at();
  await page.goto(url);
  await expect(page.locator(".wipe")).toHaveCount(0);
  await openElse(page, "Who is here");
  const shift = page.locator("[data-clock-shift]");
  await shift.locator("summary").click();
  // The change is slow to leave the page. Meanwhile the page reads the story again, as it does when a
  // phone finds its signal: that answer was asked for later, comes first, and is the older of the two.
  let letGo!: () => void;
  const held = new Promise<void>((done) => (letGo = done));
  let caught!: () => void;
  const reached = new Promise<void>((done) => (caught = done));
  await page.route("**/scene", async (route) => {
    caught();
    await held;
    await route.continue();
  });
  await shift.getByRole("button", { name: "1 day more" }).click();
  await reached;
  const read = page.waitForResponse((r) => r.request().method() === "GET" && r.url().endsWith(`/stories/${storyId}`));
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await (await read).finished();
  letGo();
  await expect.poll(at).not.toBe(before);
  await shift.getByRole("button", { name: "1 day less" }).click();
  await expect.poll(at).toBe(before);
});

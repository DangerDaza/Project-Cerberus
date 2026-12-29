// Small things that trip someone who plays every day: words that name something
// that is not there, a page pushed off a phone's screen, a refusal in code names.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { AppState, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, newStory, openElse, openStory, replies, setNarratorModel } from "./helpers.ts";

const dialog = (page: Page) => page.getByRole("dialog");

/** A web address, or any word with no spaces in it: nothing in it says where a line may break. */
const LONG = `https://example.invalid/${"averylongaddresswithnospacesinitatall".repeat(8)}`;

/** How far the page reaches past the screen's right edge. Nothing, when it fits. */
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function emptyWorld(request: APIRequestContext, name: string): Promise<WorldDetail> {
  return json<WorldDetail>(await request.post("/api/worlds", { data: { name, premise: "", style: "" } }));
}

test.afterEach(async ({ request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  if (app.narrator.connectionId !== null && app.narrator.model !== "") await setNarratorModel(request, "");
});

test("a new story in a world with nobody in it leads to the page where people are added", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await emptyWorld(request, "An empty world");
  await page.goto(`/#/world/${world.id}`);
  await page.getByRole("button", { name: "Start the first story" }).click();

  await expect(dialog(page)).toContainText("nobody is in this world yet");
  // It used to name a "People tab". There are no tabs: People is a page of the world.
  await expect(dialog(page)).not.toContainText("tab");
  await expect(dialog(page)).toContainText("People page");
  // One way out, and one word that goes where the sentence points.
  await expect(dialog(page).getByRole("button", { name: "Close" })).toHaveCount(1);
  await dialog(page).getByRole("button", { name: "Go to People" }).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Everyone in this world" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a person" })).toBeVisible();
});

test("a word with no spaces in it never pushes a page off a phone's screen", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ensureConnected(request);
  const story = await newStory(request);
  const world = `/api/worlds/${story.worldId}`;
  // The same long word everywhere a player can write one.
  await json(await request.put(world, { data: { name: `Row ${LONG.slice(0, 70)}`, premise: `A street. ${LONG}`, style: "" } }));
  await json(await request.put(`${world}/stories/${story.storyId}`, { data: { title: `Night ${LONG.slice(0, 150)}` } }));
  await json(
    await request.post(`${world}/people`, {
      data: { name: LONG.slice(0, 80), role: "cast", summary: LONG.slice(0, 300), look: LONG, voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" },
    }),
  );
  await json(await request.post(`${world}/places`, { data: { name: LONG.slice(0, 120), description: LONG, area: LONG.slice(0, 120) } }));
  await json(await request.post(`${world}/memory`, { data: { text: `Sam keeps ${LONG}`, about: [LONG.slice(0, 60)], knowerIds: [], since: "", storyId: story.storyId } }));
  await page.goto(story.url);
  await finished(page);
  await composer(page).fill(`Sam reads the address aloud: ${LONG}`);
  await composer(page).press("Enter");
  await finished(page);
  expect(await sideways(page), "the story").toBeLessThanOrEqual(0);

  const at = `/#/world/${story.worldId}`;
  for (const address of ["/#/", `${at}/stories`, `${at}/people`, `${at}/places`, `${at}/about`, `${at}/memory`, `${at}/story/${story.storyId}/who`, `${at}/story/${story.storyId}/memory`]) {
    await page.goto(address);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".loading")).toHaveCount(0);
    expect(await sideways(page), address).toBeLessThanOrEqual(0);
  }
  // The long name is on the page, whole, and inside the screen.
  await page.goto(`${at}/people`);
  const row = page.getByRole("button", { name: new RegExp(LONG.slice(0, 40).replace(/[/.]/g, "\\$&")) });
  const box = (await row.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test("a box that holds too much is refused by the name it has on the screen, with the numbers", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(`/#/world/${story.worldId}/people`);
  await page.getByRole("button", { name: "Add a person" }).click();
  await dialog(page).getByLabel("Name").fill("Wren Ashby");
  // A character sheet pasted whole into one box: 100 characters more than it takes.
  await dialog(page).getByRole("tab", { name: "Appearance" }).click();
  await dialog(page).getByLabel("How they look").fill("tall ".repeat(820));
  await dialog(page).getByRole("button", { name: "Save" }).click();

  const refusal = dialog(page).getByRole("alert");
  await expect(refusal).toContainText("“How they look” holds 4,100 characters, and 4,000 is the most it can take.");
  await expect(refusal).toContainText("Shorten it by 100 and save again.");
  // Nothing was lost: the form is still open with what was written.
  await expect(dialog(page).getByLabel("Name")).toHaveValue("Wren Ashby");

  await dialog(page).getByLabel("How they look").fill("tall ".repeat(800));
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Wren Ashby/ })).toBeVisible();
});

test("a world restored from a backup says so in the list, so it can be told from the one it copies", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await emptyWorld(request, "Twice-told");
  const backup = await request.get(`/api/worlds/${world.id}/backup`);
  expect(backup.ok()).toBe(true);
  const copy = await json<WorldDetail>(
    await request.post("/api/worlds/restore", { headers: { "content-type": "application/octet-stream" }, data: await backup.body() }),
  );

  await page.goto("/#/");
  const cards = page.getByRole("link", { name: /Twice-told/ });
  await expect(cards).toHaveCount(2);
  const restored = page.locator(`a[href="#/world/${copy.id}"]`);
  await expect(restored).toContainText("Restored from a backup just now.");
  await expect(page.locator(`a[href="#/world/${world.id}"]`)).not.toContainText("Restored");
});

test("in Settings a connection's name, its kind and \"Narrator\" stand apart", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/connections");
  const name = page.locator(".conn-name").first();
  await expect(name).toBeVisible();
  // The room between the end of the name and the first word after it.
  const room = await name.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.firstChild!);
    return el.querySelector(".badge")!.getBoundingClientRect().left - range.getBoundingClientRect().right;
  });
  expect(room).toBeGreaterThanOrEqual(8);
});

test("an Owed and promised page with nothing on it says so once", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Owed and promised");
  const main = page.getByRole("main");
  await expect(main).toContainText("Nothing is owed, promised or aimed for yet.");
  // Each of the three headings used to say it again underneath.
  await expect(main.getByText("Nothing is owed.", { exact: true })).toHaveCount(0);
  await expect(main.getByText("Nothing is promised.", { exact: true })).toHaveCount(0);
  await expect(main.getByText("Nothing is aimed for.", { exact: true })).toHaveCount(0);
});

test("a reply stopped before any words arrived says so in a row of its own", async ({ page, request }) => {
  const story = await openStory(page, request);
  await setNarratorModel(request, "stand-in-slow");
  const at = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  // Stopped from outside the page, straight after sending, so no word has arrived.
  // Should one slip through on a slow machine, take it back and go again.
  for (let tries = 0; ; tries++) {
    await json(await request.post(`${at}/send`, { data: { text: "Sam holds his breath.", note: "" } }));
    await json(await request.post(`${at}/stop`, { data: {} }));
    const state = await json<PlayState>(await request.get(at));
    if (state.messages.at(-1)?.text === "") break;
    expect(tries, "the reply should be stoppable before its first word").toBeLessThan(5);
    await json(await request.post(`${at}/undo`, { data: {} }));
  }
  await page.reload();
  await expect(page.getByRole("button", { name: "Another version" })).toBeVisible();

  const stopped = replies(page).last();
  // It is the narrator's row, under a line of its own, not a note hung on the player's line.
  await expect(stopped.locator(".beat")).toHaveCount(1);
  await expect(stopped.locator(".beat")).toHaveText("Stopped before any words arrived.");
  await expect(page.getByText("Stopped early")).toHaveCount(0);
  await expect(page.locator(".msg-player-text").last()).toHaveText("Sam holds his breath.");
});

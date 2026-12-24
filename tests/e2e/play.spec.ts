import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { AppState, WorldDetail } from "../../src/shared/types.ts";

// ---- helpers -----------------------------------------------------------------------

async function json<T>(res: { ok(): boolean; status(): number; json(): Promise<unknown> }): Promise<T> {
  expect(res.ok(), `request failed with ${res.status()}`).toBe(true);
  return (await res.json()) as T;
}

/** A fresh copy of the starter world with its first story begun, made without the screen. */
async function newStory(request: APIRequestContext): Promise<{ worldId: string; storyId: number; url: string }> {
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "A quiet night",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Nine Coins")],
        opening: "Sam gets home from a late shift.",
      },
    }),
  );
  return { worldId: world.id, storyId, url: `/#/world/${world.id}/story/${storyId}` };
}

async function setNarratorModel(request: APIRequestContext, model: string): Promise<void> {
  const app = await json<AppState>(await request.get("/api/state"));
  await json(await request.put("/api/narrator", { data: { ...app.narrator, model } }));
}

const composer = (page: Page) => page.getByRole("textbox", { name: /does or says/ });
const replies = (page: Page) => page.locator('article[aria-label="Narrator"]');
/** The buttons under the story only appear once the narrator has finished. */
const finished = (page: Page) => expect(page.getByRole("button", { name: "Another version" })).toBeVisible();

/** Every test but the first-start one needs an AI connected; the stand-in will do. */
async function ensureConnected(request: APIRequestContext): Promise<void> {
  const app = await json<AppState>(await request.get("/api/state"));
  if (app.connections.length > 0) return;
  await json(await request.post("/api/connections", { data: { name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "" } }));
}

async function openStory(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(story.url);
  await finished(page);
  return story;
}

async function say(page: Page, text: string): Promise<void> {
  await composer(page).fill(text);
  await composer(page).press("Enter");
  await expect(page.locator(".msg-player-text").last()).toHaveText(text);
  await finished(page);
}

test.afterEach(async ({ request }) => {
  // Tests that switch the narrator to a failing or slow stand-in must not leak into the next.
  const app = await json<AppState>(await request.get("/api/state"));
  if (app.narrator.connectionId !== null && app.narrator.model !== "") await setNarratorModel(request, "");
});

// ---- the tests ---------------------------------------------------------------------

test("first start: connect an AI, begin the ready-made story, and read the opening", async ({ page, request }) => {
  // Only meaningful on a fresh install, which is what a full run starts with.
  const app = await json<AppState>(await request.get("/api/state"));
  test.skip(app.connections.length > 0, "An AI is already connected, so the first-start panel is not shown.");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "First, connect an AI to write the story" })).toBeVisible();

  await page.getByRole("button", { name: /The stand-in/ }).click();
  await page.getByRole("button", { name: "Test it" }).click();
  await expect(page.getByText(/It answered in/)).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "First, connect an AI to write the story" })).toBeHidden();

  await page.getByRole("link", { name: /Tallow Row/ }).click();
  await page.getByRole("button", { name: "Start the first story" }).click();
  // The starter world offers its first story already filled in.
  await expect(page.getByLabel("Title")).toHaveValue("A quiet night");
  await expect(page.getByLabel("Who you play")).toContainText("Sam Calloway");
  await expect(page.getByRole("checkbox", { name: /Nine Coins/ })).toBeChecked();
  await page.getByRole("button", { name: "Begin" }).click();

  await finished(page);
  await expect(page.getByRole("separator", { name: "Scene 1" })).toContainText("The kitchen at home");
  await expect(replies(page)).toHaveCount(1);
  // The narrator's speaker tag is drawn as a named block, not as raw text.
  await expect(replies(page).first().locator(".speech-name")).toHaveText("Nine Coins");
  await expect(replies(page).first()).not.toContainText("[Nine Coins]");
  // Left: the scene and who is in it. Right: the facts about the reply.
  const scene = page.getByRole("complementary", { name: "Scene and cast" });
  await expect(scene).toContainText("Tuesday 3 March 2026, 7:40 pm");
  await expect(scene.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("complementary", { name: "Facts about the reply" })).toContainText("Stand-in");
});

test("send a message with a private note; the note is shown as private and the box is cleared", async ({ page, request }) => {
  await openStory(page, request);
  await composer(page).fill("I hang up my coat and ask why it's so quiet next door.");
  await page.getByRole("button", { name: "Private note to narrator" }).click();
  await page.getByRole("textbox", { name: "Private note to the narrator" }).fill("Keep her cheerful.");
  await page.getByRole("button", { name: "Send" }).click();
  await finished(page);

  await expect(replies(page)).toHaveCount(2);
  const mine = page.locator(".msg-player");
  await expect(mine.locator(".msg-player-text")).toHaveText("I hang up my coat and ask why it's so quiet next door.");
  await expect(mine.locator(".private-note")).toContainText("Keep her cheerful.");
  await expect(composer(page)).toHaveValue("");
  await expect(page.getByRole("textbox", { name: "Private note to the narrator" })).toBeHidden();
  // Shift+Enter makes a new line instead of sending.
  await composer(page).fill("One");
  await composer(page).press("Shift+Enter");
  await composer(page).pressSequentially("Two");
  await expect(composer(page)).toHaveValue("One\nTwo");
  await expect(replies(page)).toHaveCount(2);
});

test("another version keeps the earlier ones, and you can move between them", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "Hello.");
  const last = replies(page).last();
  const text = last.locator(".story-text");
  const first = await text.innerText();

  await page.getByRole("button", { name: "Another version" }).click();
  await expect(last).toContainText("Version 2 of 2");
  await finished(page);
  const second = await text.innerText();
  expect(second).not.toBe(first);

  await last.getByRole("button", { name: "Earlier version" }).click();
  await expect(last).toContainText("Version 1 of 2");
  await expect(text).toHaveText(first, { useInnerText: true });
  await last.getByRole("button", { name: "Later version" }).click();
  await expect(last).toContainText("Version 2 of 2");
  await expect(text).toHaveText(second, { useInnerText: true });
  // Still the same number of replies: a new version, not a new message.
  await expect(replies(page)).toHaveCount(2);
});

test("edit a reply: your words replace it, and the narrator's original is kept as a version", async ({ page, request }) => {
  await openStory(page, request);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Edit the text" });
  await box.fill('The kettle clicks off.\n\n[Nine Coins] "You\'re late."');
  await page.getByRole("button", { name: "Save" }).click();

  const reply = replies(page).first();
  await expect(reply.locator(".story-text")).toContainText("The kettle clicks off.");
  await expect(reply.locator(".speech-name")).toHaveText("Nine Coins");
  await expect(reply).toContainText("Edited by you");
  await expect(reply).toContainText("Version 2 of 2");
  await reply.getByRole("button", { name: "Earlier version" }).click();
  await expect(reply.locator(".story-text")).toContainText("Stand-in narrator");
});

test("continue adds a reply without a message from you; undo takes it back and returns your words", async ({ page, request }) => {
  await openStory(page, request);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(replies(page)).toHaveCount(2);
  await finished(page);
  await expect(page.locator(".msg-player")).toHaveCount(0);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(replies(page)).toHaveCount(1);

  await say(page, "I ask about the dog.");
  await expect(replies(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(replies(page)).toHaveCount(1);
  await expect(page.locator(".msg-player")).toHaveCount(0);
  await expect(composer(page)).toHaveValue("I ask about the dog.");
  // The opening itself stays: there is nothing left to undo.
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
});

test("dice, bringing someone in, and ending a scene all land in the story", async ({ page, request }) => {
  await openStory(page, request);

  await page.getByRole("button", { name: "Dice" }).click();
  await page.getByLabel("What is the roll for").fill("Listening at the wall");
  await page.getByRole("button", { name: "d6", exact: true }).click();
  await page.getByRole("button", { name: "Roll d6" }).click();
  await expect(page.locator(".event-line").filter({ hasText: "Listening at the wall" })).toContainText(/d6 rolled [1-6]/);

  const scene = page.getByRole("complementary", { name: "Scene and cast" });
  await scene.getByRole("button", { name: "Bring someone in" }).click();
  await scene.getByRole("button", { name: /Walter Brask/ }).click();
  await expect(page.locator(".event-line").filter({ hasText: "Walter Brask joins the scene." })).toBeVisible();
  await expect(scene.getByRole("listitem").filter({ hasText: "Walter Brask" })).toBeVisible();

  // A line on how someone is right now.
  await scene.getByRole("button", { name: "How are they right now?" }).first().click();
  await page.getByRole("textbox", { name: /How Nine Coins is right now/ }).fill("Cheerful, cooking");
  await page.keyboard.press("Enter");
  await expect(scene.getByRole("listitem").filter({ hasText: "Nine Coins" })).toContainText("Cheerful, cooking");

  await scene.getByRole("button", { name: "End the scene" }).click();
  await page.getByRole("combobox", { name: "Where" }).fill("The end of the row");
  await page.getByRole("textbox", { name: "Weather" }).fill("Clear, cold");
  await page.getByRole("button", { name: "Begin scene 2" }).click();
  await expect(page.getByRole("separator", { name: "Scene 2" })).toContainText("The end of the row");
  await expect(scene.getByRole("heading", { name: "Scene 2" })).toBeVisible();
  await expect(scene).toContainText("Clear, cold");
  // The last reply belongs to the scene that ended, so it can't be rewritten from here.
  await expect(page.getByRole("button", { name: "Another version" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();

  // Undo takes things back one at a time, newest first: the new scene, then Brask.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("separator", { name: "Scene 2" })).toBeHidden();
  await expect(scene.getByRole("heading", { name: "Scene 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Another version" })).toBeVisible();
  await expect(page.getByText("Walter Brask joins the scene.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Walter Brask joins the scene.")).toBeHidden();
});

test("shows exactly what the narrator was sent", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "I listen at the wall.");
  await page.getByRole("button", { name: "What the narrator was sent" }).click();
  const dialog = page.getByRole("dialog", { name: "What the narrator was sent" });
  await expect(dialog).toContainText("The narrator's rules");
  await expect(dialog).toContainText("The world");
  await expect(dialog).toContainText("The cast");
  await expect(dialog).toContainText("For this reply only");
  await expect(dialog).toContainText("I listen at the wall.");
  await expect(dialog.getByText("Re-read cheaply up to here")).toHaveCount(3);
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await expect(dialog).toBeHidden();
});

test("a failing AI is explained in plain words, and Try again works once it is fixed", async ({ page, request }) => {
  await openStory(page, request);
  await setNarratorModel(request, "stand-in-fails");
  await composer(page).fill("I knock on the wall.");
  await composer(page).press("Enter");

  const failed = page.locator(".msg-failed");
  await expect(failed).toContainText("Couldn't reach Stand-in");
  await expect(failed.getByRole("link", { name: "Open Settings" })).toBeVisible();
  // What you wrote is not lost.
  await expect(page.locator(".msg-player-text")).toHaveText("I knock on the wall.");

  await setNarratorModel(request, "");
  await failed.getByRole("button", { name: "Try again" }).click();
  await finished(page);
  await expect(page.locator(".msg-failed")).toHaveCount(0);
  await expect(replies(page).last().locator(".story-text")).toContainText("Stand-in narrator");
});

test("words appear as they are written, and Stop keeps what has arrived", async ({ page, request }) => {
  await openStory(page, request);
  await setNarratorModel(request, "stand-in-slow");
  await composer(page).fill("Tell me everything.");
  await composer(page).press("Enter");

  const stop = page.getByRole("button", { name: "Stop" });
  await expect(stop).toBeVisible();
  const writing = replies(page).last().locator(".story-text");
  await expect(writing).toContainText("Stand-in");
  const early = (await writing.innerText()).length;
  await expect.poll(async () => (await writing.innerText()).length, { timeout: 5000 }).toBeGreaterThan(early);

  await stop.click();
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
  await expect(replies(page).last()).toContainText("Stopped early");
  expect((await writing.innerText()).length).toBeGreaterThan(0);
});

test("the story and a half-written message are still there after the page is reloaded", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "I look out at the row.");
  await composer(page).fill("Not sent yet");
  await page.reload();
  await finished(page);
  await expect(replies(page)).toHaveCount(2);
  await expect(page.locator(".msg-player-text")).toHaveText("I look out at the row.");
  await expect(composer(page)).toHaveValue("Not sent yet");
});

test("a reply that began before the page opened is picked up part way through", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(story.url);
  await finished(page);
  await setNarratorModel(request, "stand-in-slow");
  // Sent from outside the page, as if from another tab.
  await json(await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/send`, { data: { text: "Hello from elsewhere.", note: "" } }));
  await expect(page.locator(".msg-player-text")).toHaveText("Hello from elsewhere.");
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.reload();
  // After a reload mid-reply, the words so far are shown and more keep coming.
  await expect(replies(page).last().locator(".story-text")).toContainText("Stand-in");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(replies(page).last()).toContainText("Stopped early");
});

test("on a narrow screen the side panels become drawers", async ({ page, request }) => {
  await page.setViewportSize({ width: 420, height: 800 });
  await openStory(page, request);
  const scene = page.getByRole("complementary", { name: "Scene and cast" });
  await expect(scene).not.toBeInViewport();
  await page.getByRole("button", { name: "Scene and cast" }).click();
  await expect(scene).toBeInViewport();
  await expect(scene).toContainText("The kitchen at home");
  await page.getByRole("button", { name: "Close the side panel" }).click({ position: { x: 400, y: 300 } });
  await expect(scene).not.toBeInViewport();
  // The story and the box to write in are usable at this width.
  await say(page, "Hello.");
  await expect(replies(page)).toHaveCount(2);
});

test("settings: add, test, change and delete a connection, and the key is never shown again", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await page.getByRole("button", { name: "Add a connection" }).click();
  await page.getByRole("button", { name: /Claude through a proxy/ }).click();
  await expect(page.getByLabel("Address")).toHaveValue("http://localhost:42068");
  await page.getByLabel("Name").fill("Test proxy");
  // Nothing is listening there in the test, so the test button must explain that plainly.
  await page.getByLabel("Address").fill("http://127.0.0.1:9");
  await page.getByLabel("Key").fill("secret-key-12345");
  await page.getByRole("button", { name: "Test it" }).click();
  await expect(page.getByText("Couldn't reach Test proxy")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();

  const cardNamed = (name: string) => page.locator(".card").filter({ has: page.locator(".conn-name", { hasText: name }) });
  const card = cardNamed("Test proxy");
  await expect(card).toContainText("http://127.0.0.1:9");
  await expect(card).toContainText("key ••••2345");
  await expect(page.locator("body")).not.toContainText("secret-key-12345");

  await card.getByRole("button", { name: "Change" }).click();
  await expect(page.getByLabel("Key")).toHaveValue("");
  await page.getByLabel("Name").fill("Renamed proxy");
  await page.getByRole("button", { name: "Save" }).click();
  const renamed = cardNamed("Renamed proxy");
  await expect(renamed).toContainText("key ••••2345");

  await renamed.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete the connection" }).click();
  await expect(renamed).toHaveCount(0);
});

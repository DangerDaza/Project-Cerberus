import { expect, test } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { backToStory, composer, elseList, elseWord, ensureConnected, finished, json, newStory, openElse, openStory, replies, say, setNarratorModel, who } from "./helpers.ts";

// Runs first: the opening test needs a fresh install, with no AI connected yet.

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
  // The screen holds the story's words and nothing else. The scene and who is in it, and the facts
  // about the reply, are pages of their own, one key away.
  await expect(page.getByRole("heading")).toHaveCount(0);
  await openElse(page, "Who is here");
  await expect(who(page)).toContainText("Tuesday 3 March 2026, 7:40 pm");
  await expect(who(page).getByRole("listitem")).toHaveCount(2);
  await openElse(page, "The last reply");
  await expect(page.getByRole("region", { name: "Facts about the reply" })).toContainText("Stand-in");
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

  // The scene and who is in it are on a page of their own.
  await openElse(page, "Who is here");
  const scene = who(page);
  await scene.getByRole("button", { name: "Bring someone in" }).click();
  await scene.getByRole("button", { name: /Walter Brask/ }).click();
  await expect(scene.getByRole("listitem").filter({ hasText: "Walter Brask" })).toBeVisible();

  // A line on what someone is doing right now, written by hand where the tracker keeps it.
  await scene.getByRole("button", { name: /^Nine Coins, doing/ }).click();
  await page.getByRole("textbox", { name: "Nine Coins, doing" }).fill("Cheerful, cooking");
  await page.keyboard.press("Enter");
  await expect(scene.getByRole("listitem").filter({ hasText: "Nine Coins" })).toContainText("Cheerful, cooking");

  await scene.getByRole("button", { name: "End the scene" }).click();
  await page.getByRole("combobox", { name: "Where" }).fill("The end of the row");
  await page.getByRole("textbox", { name: "Weather" }).fill("Clear, cold");
  await page.getByRole("button", { name: "Begin scene 2" }).click();
  await expect(scene.getByRole("heading", { name: "Scene 2" })).toBeVisible();
  await expect(scene).toContainText("Clear, cold");

  // Back in the story, both are written into it: who came in, and where the new scene opens.
  await backToStory(page);
  await expect(page.locator(".event-line").filter({ hasText: "Walter Brask joins the scene." })).toBeVisible();
  await expect(page.getByRole("separator", { name: "Scene 2" })).toContainText("The end of the row");
  // The last reply belongs to the scene that ended, so it can't be rewritten from here.
  await expect(page.getByRole("button", { name: "Another version" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();

  // Undo takes things back one at a time, newest first: the new scene, then Brask.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("separator", { name: "Scene 2" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Another version" })).toBeVisible();
  await expect(page.getByText("Walter Brask joins the scene.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Walter Brask joins the scene.")).toBeHidden();
  await openElse(page, "Who is here");
  await expect(scene.getByRole("heading", { name: "Scene 1" })).toBeVisible();
  await expect(scene.getByRole("listitem")).toHaveCount(2);
});

test("shows exactly what the narrator was sent", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "I listen at the wall.");
  await openElse(page, "The last reply");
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

test("an old line is left alone when a new reply arrives", async ({ page, request }) => {
  // In a long story nearly every line is an old one. If each new reply touched them all, a phone would stall on every turn.
  await openStory(page, request);
  for (const text of ["One.", "Two.", "Three.", "Four."]) await say(page, text);
  await page.evaluate(() => {
    const touched: string[] = [];
    (window as unknown as { touched: string[] }).touched = touched;
    // The oldest lines: the opening reply, and the first thing said.
    for (const old of [document.querySelector('article[aria-label="Narrator"]'), document.querySelector(".msg-player")]) {
      if (!old) throw new Error("The story has no old line to watch.");
      new MutationObserver((list) => {
        for (const m of list) touched.push(`${m.type} ${m.attributeName ?? ""}`.trim());
      }).observe(old, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  });
  await say(page, "Five.");
  await say(page, "Six.");
  expect(await page.evaluate(() => (window as unknown as { touched: string[] }).touched)).toEqual([]);
  // The newest ones are still told apart by how long ago they were written.
  await expect(replies(page).last()).toHaveAttribute("data-age", "0");
  await expect(replies(page).nth(-2)).toHaveAttribute("data-age", "1");
  await expect(replies(page).first()).toHaveAttribute("data-age", "3");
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

test("Tab opens everything else where you last were, Esc comes back, and typing goes to the line", async ({ page, request }) => {
  await openStory(page, request);
  await composer(page).focus();
  await page.keyboard.press("Tab");
  await expect(who(page)).toBeVisible();
  await elseWord(page, "The two heads").click();
  await expect(page.getByRole("heading", { name: "The two heads" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(composer(page)).toBeFocused();

  // It opens on the page you left.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("heading", { name: "The two heads" })).toBeVisible();
  // Esc is left alone while it has another job: here, closing a dialog.
  await elseWord(page, "Who is here").click();
  await who(page).getByRole("button", { name: "End the scene" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(who(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(composer(page)).toBeFocused();

  // With nothing chosen, what you type lands on the line you write on.
  await composer(page).blur();
  await page.keyboard.type("Hello");
  await expect(composer(page)).toHaveValue("Hello");
});

test("on a narrow screen one word opens everything else, a page at a time", async ({ page, request }) => {
  await page.setViewportSize({ width: 420, height: 800 });
  await openStory(page, request);
  // No room for the list beside a page, so the list is a page of its own.
  await page.getByRole("link", { name: "Everything else" }).click();
  await expect(elseList(page)).toBeVisible();
  await expect(who(page)).toBeHidden();
  await elseWord(page, "Who is here").click();
  await expect(who(page)).toContainText("The kitchen at home");
  await expect(elseList(page)).toBeHidden();
  // Back to the list, and from there to the story.
  await page.getByRole("link", { name: "Everything else" }).click();
  await expect(elseList(page)).toBeVisible();
  await backToStory(page);
  // The story and the line to write on are usable at this width.
  await say(page, "Hello.");
  await expect(replies(page)).toHaveCount(2);
});

test("settings: add, test, change and delete a connection, and the key is never shown again", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/connections");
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

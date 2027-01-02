import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { finished, part, chapter, stateNow, backToStory, json, lastNotes, openElse, openStory, say, settingSwitch } from "./helpers.ts";

// The stand-in note-taker writes one note for every sentence the player sends,
// quoting it word for word, so each test knows exactly what should be on record.
// What was written down from the last reply is the first thing on the story's
// own Memory page; everything the world remembers is listed under it.

const card = (page: Page, text: string) => page.locator(".fact", { hasText: text });

async function setNoteTaker(request: APIRequestContext, change: Partial<AppState["noteTaker"]>): Promise<void> {
  const app = await stateNow(request);
  await json(await request.put("/api/note-taker", { data: { ...app.noteTaker, ...change } }));
}

async function openMemory(page: Page, worldId: string): Promise<void> {
  await page.goto(`/#/world/${worldId}/memory`);
  // A story's own Memory page has the same heading. Coming from there, it stands until the red has covered it,
  // and anything opened on it goes with it: the world's list of pages says that the world's page has arrived.
  await expect(page.locator(".frame-index").getByRole("link", { name: "Stories", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What this world remembers" })).toBeVisible();
}

test.afterEach(async ({ request }) => {
  // A test that breaks or switches off the note-taker must not leak into the next.
  await setNoteTaker(request, { enabled: true, connectionId: null, model: "", effort: "low" });
  const app = await stateNow(request);
  await json(await request.put("/api/narrator", { data: { ...app.narrator, fullScenes: "previous" } }));
});

test("after a reply, what was written down is shown on the Memory page, with the words it came from", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await say(page, "Walter Brask keeps a spare key under the blue flowerpot.");

  await openElse(page, "Memory");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(1);
  await expect(lastNotes(page).locator(".note-list li")).toContainText("Walter Brask keeps a spare key under the blue flowerpot.");

  // Under it, on the same page, everything the world remembers. The new note is there without asking again.
  await expect(page.getByRole("heading", { name: "What this world remembers" })).toBeVisible();
  const note = card(page, "Walter Brask keeps a spare key");
  await expect(note).toHaveCount(1);
  // Dated by the story's clock, with who knows it, the exact words, and where they were said.
  await expect(note).toContainText("Since Tuesday 3 March 2026, 7:40 pm");
  await expect(note).toContainText("Known to Sam Calloway, Sarah");
  await expect(note.locator(".fact-quote")).toContainText("“Walter Brask keeps a spare key under the blue flowerpot.”");
  await expect(note.getByRole("link", { name: "A quiet night, scene 1" })).toHaveAttribute("href", new RegExp(`#/world/${worldId}/story/\\d+$`));
  expect(worldId).toBeTruthy();
});

test("Undo takes back the notes along with the exchange", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await say(page, "The cellar floods every spring.");
  await openElse(page, "Memory");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(1);

  await backToStory(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".msg-player-text")).toHaveCount(0);
  await openElse(page, "Memory");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(0);

  await openMemory(page, worldId);
  await expect(page.getByText("Nothing has been written down yet.")).toBeVisible();
});

test("fix a note: change it, pin it, end it, remove it and put it back", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await say(page, "The van is parked on Mill Lane.");
  await openElse(page, "Memory");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(1);
  await openMemory(page, worldId);

  // Change the wording. The words it came from stay as they were.
  await card(page, "The van is parked on Mill Lane.").getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What should be remembered").fill("Sam's white van is parked on Mill Lane, outside the chapel.");
  await dialog.getByLabel("Who or what it is about").fill("Sam Calloway, Mill Lane");
  await dialog.getByRole("button", { name: "Save the change" }).click();
  const note = card(page, "Sam's white van is parked on Mill Lane, outside the chapel.");
  await expect(note).toContainText("Changed by you");
  await expect(note.locator(".about-chip")).toHaveText(["Sam Calloway", "Mill Lane"]);
  await expect(note.locator(".fact-quote")).toContainText("“The van is parked on Mill Lane.”");

  await note.getByRole("button", { name: "Pin", exact: true }).click();
  await expect(note).toContainText("Pinned");
  await expect(note.getByRole("button", { name: "Unpin" })).toBeVisible();

  // No longer true: it leaves the list of what is true now, and stays in the history.
  await note.getByRole("button", { name: "No longer true" }).click();
  await page.getByRole("dialog").getByLabel("What changed").fill("Sam moved it");
  await page.getByRole("dialog").getByRole("button", { name: "Mark as no longer true" }).click();
  await expect(note).toHaveCount(0);
  await page.getByLabel("Which notes to show").selectOption("ended");
  await expect(note).toContainText("No longer true");
  await expect(note).toContainText("Sam moved it");
  await note.getByRole("button", { name: "True again" }).click();
  await expect(note).toHaveCount(0);
  await page.getByLabel("Which notes to show").selectOption("true");
  await expect(note).toHaveCount(1);

  // Remove, and put back.
  await note.getByRole("button", { name: "Remove" }).click();
  await expect(note).toHaveCount(0);
  await page.getByLabel("Which notes to show").selectOption("removed");
  await note.getByRole("button", { name: "Put back" }).click();
  await page.getByLabel("Which notes to show").selectOption("true");
  await expect(note).toHaveCount(1);

  // All of it survives a reload.
  await page.reload();
  await expect(card(page, "Sam's white van is parked on Mill Lane, outside the chapel.")).toContainText("Pinned");
});

test("a note you add by hand and pin is given to the narrator", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await openMemory(page, worldId);
  await page.getByRole("button", { name: "Add a note" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What should be remembered").fill("Tallow Row has no street lights at all.");
  await dialog.getByRole("checkbox", { name: /Walter Brask/ }).check();
  await dialog.getByRole("checkbox", { name: /Pin it/ }).check();
  await dialog.getByRole("button", { name: "Add the note" }).click();
  const note = card(page, "Tallow Row has no street lights at all.");
  await expect(note).toContainText("Added by you");
  await expect(note).toContainText("Known to Walter Brask");

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await say(page, "I make a sandwich.");
  await openElse(page, "The last reply");
  await page.getByRole("button", { name: "What the narrator was sent" }).click();
  const prompt = page.getByRole("dialog");
  await expect(prompt).toContainText("<memory>");
  // Sarah and Sam are in the room; neither is among those who know it.
  await expect(prompt).toContainText("- Tallow Row has no street lights at all. (Nobody here knows this.)");
});

test("a note whose quote is not in the message is thrown out, and the reason is shown", async ({ page, request }) => {
  await openStory(page, request);
  await setNoteTaker(request, { model: "stand-in-bad-notes" });
  await say(page, "The back door has been left unlocked all week.");

  await openElse(page, "Memory");
  const thrown = lastNotes(page).locator(".note-rejected");
  await expect(thrown).toContainText("1 note was thrown out");
  await thrown.locator("summary").click();
  await expect(thrown).toContainText("The back door has been left unlocked all week.");
  await expect(thrown).toContainText("Its quote is not in the message.");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(0);
});

test("when the note-taker fails the story carries on, and Try again works once it is fixed", async ({ page, request }) => {
  await openStory(page, request);
  await setNoteTaker(request, { model: "stand-in-fails" });
  await say(page, "The shed roof leaks over the workbench.");

  // The reply itself is fine.
  await expect(page.locator('article[aria-label="Narrator"]').last()).toContainText("Stand-in narrator");
  await openElse(page, "Memory");
  await expect(lastNotes(page)).toContainText("Couldn't reach Stand-in");

  await setNoteTaker(request, { model: "" });
  await lastNotes(page).getByRole("button", { name: "Try again" }).click();
  await expect(lastNotes(page).locator(".note-list li")).toContainText("The shed roof leaks over the workbench.");
  await expect(lastNotes(page)).not.toContainText("Couldn't reach Stand-in");
});

test("search and filter the notes", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await say(page, "Walter Brask keeps a spare key under the blue flowerpot. Dawn Reyes owes the corner shop forty pounds.");
  await openElse(page, "Memory");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(2);
  await openMemory(page, worldId);
  await expect(page.locator(".fact")).toHaveCount(2);
  await expect(page.locator(".memory-count")).toHaveText("2 notes on record.");

  await page.getByPlaceholder("Search the notes").fill("flowerpot key");
  await expect(page.locator(".fact")).toHaveCount(1);
  await expect(page.locator(".memory-count")).toHaveText("1 note shown.");
  await page.getByPlaceholder("Search the notes").fill("");

  await page.getByLabel("About whom").selectOption({ label: "About Dawn Reyes" });
  await expect(page.locator(".fact")).toHaveCount(1);
  await expect(page.locator(".fact")).toContainText("forty pounds");
  await page.getByLabel("About whom").selectOption({ label: "About anyone" });

  // Walter was not in the room when it was said, so he knows neither.
  await page.getByLabel("Known by whom").selectOption({ label: "Walter Brask knows" });
  await expect(page.getByText("No notes match what you asked for.")).toBeVisible();
});

test("a finished scene gets an account, which can be rewritten by hand", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await say(page, "PINEAPPLE is written on the note in the drawer.");
  await json(
    await request.post(`/api/worlds/${worldId}/stories/${storyId}/scene/end`, {
      data: { place: "The end of the row", storyTime: "2026-03-04T08:00", weather: "", castIds: [] },
    }),
  );
  await openMemory(page, worldId);
  const account = page.locator(".account");
  await expect(account).toContainText("A quiet night, scene 1");
  await expect(account).toContainText("(Stand-in account: scripted text, no AI.)");
  await expect(account).toContainText("PINEAPPLE");

  await account.getByRole("button", { name: "Change" }).click();
  await page.getByRole("dialog").getByLabel("What happened in this scene").fill("Sam found a note in the drawer with one word on it: PINEAPPLE.");
  await page.getByRole("dialog").getByRole("button", { name: "Save the account" }).click();
  await expect(account).toContainText("Sam found a note in the drawer with one word on it: PINEAPPLE.");
  await expect(account).toContainText("Written by you");
});

test("settings: the note-taker can be switched off, and the number of scenes sent in full chosen", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto("/#/settings/notes");
  const takeNotes = settingSwitch(page, "Remember the story");
  await expect(takeNotes).toBeChecked();
  await takeNotes.uncheck();
  await (await part(page, "Advanced")).click();
  await page.getByLabel("Scenes sent word for word").selectOption("current");
  await expect.poll(async () => (await stateNow(request)).noteTaker.enabled).toBe(false);
  await expect.poll(async () => (await stateNow(request)).narrator.fullScenes).toBe("current");

  await page.reload();
  await expect(page.getByLabel("Scenes sent word for word")).toHaveValue("current");
  await (await part(page, "Memory")).click();
  await expect(settingSwitch(page, "Remember the story")).not.toBeChecked();
  // The table of who does what says the job is off, and where that is switched.
  await (await part(page, "AI")).click();
  await expect(page.locator('[data-job="notes"]')).toContainText("Switched off under Memory");

  // With it off, a reply is not read for notes, and the Memory page says why.
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await finished(page);
  await say(page, "The spare room is being painted green.");
  await openElse(page, "Memory");
  await expect(lastNotes(page)).toContainText("The note-taker is switched off");
  await openMemory(page, story.worldId);
  await expect(page.getByText("Nothing has been written down yet.")).toBeVisible();
});

test("save a world as one file and restore it as a new world, memory included", async ({ page, request }, testInfo) => {
  const { worldId } = await openStory(page, request);
  await say(page, "The well in the yard is forty feet deep.");
  await openElse(page, "Memory");
  await expect(lastNotes(page).locator(".note-list li")).toHaveCount(1);

  await page.goto(`/#/world/${worldId}`);
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save a backup" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^tallow-row-[0-9a-f]+-\d{4}-\d{2}-\d{2}\.cerberus$/);
  const file = testInfo.outputPath("backup.cerberus");
  await download.saveAs(file);

  await page.goto("/#/");
  await page.getByLabel("Choose a world backup file").setInputFiles(file);
  // It arrives as a new world, and the screen goes straight to it.
  await expect(page.locator("h1.world-title")).toHaveText("Tallow Row");
  await expect(page).not.toHaveURL(new RegExp(`${worldId}$`));
  await expect(page).toHaveURL(/#\/world\/tallow-row-[0-9a-f]+$/);
  await expect(page.getByText("A quiet night")).toBeVisible();
  await chapter(page, "Memory");
  await expect(card(page, "The well in the yard is forty feet deep.")).toHaveCount(1);

  // A file that is not a world is refused in plain words.
  await page.goto("/#/");
  await page.getByLabel("Choose a world backup file").setInputFiles({
    name: "holiday.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("this is not a world, it only pretends to be a picture ".repeat(8)),
  });
  await expect(page.getByRole("alert")).toContainText("That file is not a Cerberus world backup.");
});

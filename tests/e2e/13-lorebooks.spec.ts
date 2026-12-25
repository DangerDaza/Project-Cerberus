import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { LoreBookView, LoreEntry, LoreFields, LoreLink, LoreSince, LoreView } from "../../src/shared/lore.ts";
import type { PlayState, PromptView } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStory, say } from "./helpers.ts";

// The Lorebooks page, used the way a player would: a book is made and an
// entry is written, the narrator is told it when its keyword comes up, a
// SillyTavern file comes in whole and goes back out the same, and a phone
// shows one panel at a time. Every book here is made up for the test.

const books = (page: Page) => page.getByRole("region", { name: "Lorebooks" });
const book = (page: Page) => page.getByRole("region", { name: "The book" });
const entry = (page: Page) => page.getByRole("region", { name: "The entry" });
const saved = (page: Page) => entry(page).locator("[data-save]");

const at = (worldId: string): string => `/api/worlds/${worldId}/lore`;

interface Both {
  view: LoreView;
  book: LoreBookView;
}

/** A book with its entries, made without the screen. */
async function makeBook(request: APIRequestContext, worldId: string, name: string, links: LoreLink[], entries: Partial<LoreFields>[]): Promise<{ id: number; entries: LoreEntry[] }> {
  const made = await json<Both>(await request.post(`${at(worldId)}/books`, { data: { name, about: "", links } }));
  const out: LoreEntry[] = [];
  for (const fields of entries) {
    out.push((await json<Both & { entry: LoreEntry }>(await request.post(`${at(worldId)}/books/${made.book.book.id}/entries`, { data: fields }))).entry);
  }
  return { id: made.book.book.id, entries: out };
}

/** A lorebook file as SillyTavern writes one, with settings Cerberus keeps and does not act on. */
const stFile = {
  name: "Quay Street",
  description: "A made-up street, for a test.",
  scan_depth: 3,
  entries: {
    "0": {
      uid: 0,
      key: ["chandler", "rope shop"],
      keysecondary: [],
      comment: "The chandler",
      content: "The chandler on Quay Street sells rope by the fathom and gossip for nothing.",
      constant: false,
      vectorized: false,
      selective: true,
      selectiveLogic: 0,
      addMemo: true,
      order: 100,
      position: 4,
      disable: false,
      excludeRecursion: false,
      preventRecursion: false,
      delayUntilRecursion: false,
      probability: 100,
      useProbability: true,
      depth: 3,
      group: "",
      groupOverride: false,
      groupWeight: 100,
      scanDepth: null,
      caseSensitive: null,
      matchWholeWords: null,
      useGroupScoring: null,
      automationId: "bell_fx",
      role: 0,
      sticky: 0,
      cooldown: 0,
      delay: 0,
      displayIndex: 0,
      somethingNobodyKnows: { kept: true },
    },
    "1": {
      uid: 1,
      key: [],
      keysecondary: [],
      comment: "Tides",
      content: "The tide on Quay Street turns twice a day and the lower steps are under water at the flood.",
      constant: true,
      vectorized: false,
      selective: true,
      selectiveLogic: 0,
      addMemo: true,
      order: 50,
      position: 0,
      disable: false,
      excludeRecursion: false,
      preventRecursion: false,
      delayUntilRecursion: false,
      probability: 100,
      useProbability: true,
      depth: 4,
      group: "",
      groupOverride: false,
      groupWeight: 100,
      scanDepth: null,
      caseSensitive: null,
      matchWholeWords: null,
      useGroupScoring: null,
      automationId: "",
      role: null,
      sticky: 0,
      cooldown: 0,
      delay: 0,
      displayIndex: 1,
    },
  },
};

test("a book is made, an entry is written as it is typed, and the narrator is told it when its keyword comes up", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(`/#/world/${story.worldId}/lore`);
  await expect(books(page).getByText("This world has no lorebooks yet.")).toBeVisible();

  await books(page).getByRole("button", { name: "New book" }).click();
  await page.getByLabel("Name").fill("The street");
  await page.getByRole("button", { name: "Make the book" }).click();
  await expect(book(page).getByRole("heading", { name: "The street" })).toBeVisible();
  await expect(book(page).getByText("In use for the whole world.")).toBeVisible();
  await expect(books(page).locator('[data-folder="world"]')).toContainText("The street");

  await book(page).getByRole("button", { name: "New entry" }).click();
  await entry(page).getByLabel("Title").fill("The Anchor");
  await entry(page).getByRole("textbox", { name: /^Keywords/ }).fill("anchor, /land(lord|lady)/i");
  await entry(page).getByLabel("What it says").fill("The Anchor is the pub at the end of the street. Its landlord waters the beer.");
  // No Save button: it is written a moment after the last keystroke.
  await expect(saved(page)).toHaveAttribute("data-save", "saved");
  await expect(entry(page).getByText("One is a pattern.")).toBeVisible();
  // The list beside it shows it at once.
  await expect(book(page).getByRole("link", { name: /^The Anchor/ })).toContainText("anchor, /land(lord|lady)/i");

  // It is kept: the page read again shows what was typed.
  await page.reload();
  await expect(entry(page).getByLabel("Title")).toHaveValue("The Anchor");
  await expect(entry(page).getByLabel("What it says")).toHaveValue(/waters the beer/);

  // In the story, the keyword brings it in, and it is told ahead of memory.
  await page.goto(story.url);
  await say(page, "Sam asks whether the Anchor is still open.");
  const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
  const reply = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const prompt = await json<PromptView>(
    await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}/messages/${reply.id}/versions/${reply.variant!.id}/prompt`),
  );
  const told = prompt.messages
    .at(-1)!
    .parts.find((p) => p.label === "From the lorebooks");
  expect(told?.text).toContain("Its landlord waters the beer.");
  // The title is for finding it again and is never sent.
  expect(told?.text).not.toContain("The Anchor\n");

  // And the page says what the newest reply was told.
  await page.goto(`/#/world/${story.worldId}/lore`);
  await books(page).getByText(/What the newest reply was told \(1\)/).click();
  await expect(books(page).locator("[data-last]")).toContainText("The Anchor");
  await expect(books(page).locator("[data-last]")).toContainText("a keyword came up");
});

test("a SillyTavern lorebook comes in whole, says what Cerberus does differently, and goes back out as it came", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(`/#/world/${story.worldId}/lore`);

  await books(page)
    .getByLabel("A lorebook or character card file")
    .setInputFiles({ name: "Quay Street.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(stFile)) });

  await expect(book(page).getByRole("heading", { name: "Quay Street" })).toBeVisible();
  // What bringing it in changed is open, in whole sentences.
  const report = book(page).locator(".lore-report");
  await expect(report).toContainText("2 entries came in from Quay Street.json");
  await expect(report).toContainText("1 entry sat at a depth inside the chat in SillyTavern");
  await expect(report).toContainText("1 entry carries an automation ID");

  // The entry itself lists what its file said that Cerberus keeps.
  await book(page).getByRole("link", { name: /^The chandler/ }).click();
  await expect(entry(page).getByRole("textbox", { name: /^Keywords/ })).toHaveValue("chandler, rope shop");
  await entry(page).getByText(/^Kept from its file/).click();
  await expect(entry(page).locator("[data-kept]")).toContainText("bell_fx");

  // Untouched, it goes back out exactly as it came in, with what nobody here knows about still in it.
  const view = await json<LoreView>(await request.get(at(story.worldId)));
  const id = view.books.find((b) => b.name === "Quay Street")!.id;
  await expect(book(page).getByRole("link", { name: "Save as a file" })).toHaveAttribute("href", `${at(story.worldId)}/books/${id}/export`);
  const out = await json<typeof stFile>(await request.get(`${at(story.worldId)}/books/${id}/export`));
  expect(out).toEqual(stFile);

  // A file that is no lorebook is refused in plain words, and nothing is made.
  await books(page)
    .getByLabel("A lorebook or character card file")
    .setInputFiles({ name: "shopping.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ eggs: 6 })) });
  await expect(page.getByRole("alert")).toBeVisible();
  expect((await json<LoreView>(await request.get(at(story.worldId)))).books).toHaveLength(1);
});

test("books sit in folders by where they are in use, and trying a line says what it would bring in and why", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  const town = await makeBook(request, story.worldId, "The town", [{ kind: "world" }], [
    { title: "The ferry", keys: ["ferry"], content: "The ferry crosses on the hour and the ferryman takes no coin from children." },
    { title: "The toll", keys: ["toll"], content: "The bridge toll is a penny, and two after dark.", chance: 0 },
    { title: "Never said", keys: ["zeppelin"], content: "Nobody here has seen a zeppelin." },
  ]);
  await makeBook(request, story.worldId, "For this story", [{ kind: "story", id: story.storyId }], [{ title: "The key", keys: ["key"], content: "The spare key is under the mat." }]);
  await makeBook(request, story.worldId, "Not yet", [], [{ title: "An idea", keys: ["idea"], content: "Undecided." }]);

  await page.goto(`/#/world/${story.worldId}/lore`);
  await expect(books(page).locator('[data-folder="world"]')).toContainText("The town");
  await expect(books(page).locator(`[data-folder="story-${story.storyId}"]`)).toContainText("For this story");
  await expect(books(page).locator('[data-folder="shelf"]')).toContainText("Not yet");
  await expect(page.locator("[data-lore-foot]")).toContainText("2 of 3 books in use, with 4 entries switched on in them.");

  // Only the books that can be told.
  await books(page).getByRole("button", { name: "In use", exact: true }).click();
  await expect(books(page).getByRole("link", { name: /^Not yet/ })).toHaveCount(0);
  await books(page).getByRole("button", { name: "All", exact: true }).click();

  await books(page).getByText("Try a line").click();
  await books(page).getByLabel("Something said").fill("We take the ferry and pay the toll.");
  await books(page).getByRole("button", { name: "See what would be told" }).click();
  const tried = books(page).locator(".lore-tried");
  await expect(tried).toContainText("One entry would be told");
  await expect(tried).toContainText('The keyword "ferry" was said.');
  // The one whose dice are set never to fall its way came up and was held back, and the page says so.
  await expect(tried).toContainText("Held back:");
  await expect(tried).toContainText("its 0 in 100 chance fell the other way");
  await expect(tried).not.toContainText("Never said");

  // A line of the result leads to its entry.
  await tried.getByRole("link", { name: "The ferry" }).click();
  await expect(entry(page).getByLabel("Title")).toHaveValue("The ferry");
  expect(page.url()).toContain(`/lore/${town.id}/${town.entries[0]!.id}`);
});

test("an entry is switched off from its line, moved to another book, and deleted only after asking", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  const first = await makeBook(request, story.worldId, "First book", [{ kind: "world" }], [
    { title: "One", keys: ["one"], content: "The first thing." },
    { title: "Two", keys: ["two"], content: "The second thing." },
  ]);
  const second = await makeBook(request, story.worldId, "Second book", [{ kind: "world" }], []);
  const entries = async (bookId: number): Promise<LoreEntry[]> => (await json<LoreBookView>(await request.get(`${at(story.worldId)}/books/${bookId}`))).entries;

  await page.goto(`/#/world/${story.worldId}/lore/${first.id}`);
  await book(page).getByRole("checkbox", { name: "Switched on: One" }).uncheck();
  await expect.poll(async () => (await entries(first.id)).find((e) => e.title === "One")?.enabled).toBe(false);
  await expect(book(page).getByRole("link", { name: /^One/ })).toContainText("off");

  // Going from one entry to the next is one page: the red does not cross the screen.
  await book(page).getByRole("link", { name: /^Two/ }).click();
  await expect(entry(page).getByLabel("Title")).toHaveValue("Two");
  await expect(page.locator(".wipe")).toHaveCount(0);

  await entry(page).getByLabel("Move to another book").selectOption({ label: "Second book" });
  await expect(page.getByRole("status").filter({ hasText: "is in “Second book” now" })).toBeVisible();
  expect((await entries(second.id)).map((e) => e.title)).toEqual(["Two"]);
  expect((await entries(first.id)).map((e) => e.title)).toEqual(["One"]);

  await book(page).getByRole("link", { name: /^One/ }).click();
  await entry(page).getByRole("button", { name: "Delete" }).click();
  const asked = page.getByRole("dialog");
  await expect(asked.getByRole("heading", { name: "Delete “One”?" })).toBeVisible();
  await asked.getByRole("button", { name: "Keep it" }).click();
  expect(await entries(first.id)).toHaveLength(1);
  await entry(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete it" }).click();
  await expect(book(page).getByText("This book has no entries yet.")).toBeVisible();
  expect(await entries(first.id)).toHaveLength(0);

  // The book's own page: renamed, and put to use for one person only.
  await book(page).getByRole("button", { name: "This book" }).click();
  const own = page.getByRole("dialog");
  // The box, and not the list of worlds to copy into, whose label says "matched by name".
  await own.getByRole("textbox", { name: /^Name/ }).fill("Renamed book");
  await own.getByRole("checkbox", { name: /^The whole world/ }).uncheck();
  await own.getByRole("checkbox", { name: /^Nine Coins/ }).check();
  await own.getByRole("button", { name: "Save" }).click();
  await expect(book(page).getByRole("heading", { name: "Renamed book" })).toBeVisible();
  await expect(book(page).getByText("In use for Nine Coins.")).toBeVisible();
});

test("switched on, an entry keeps up with the story: a line by hand and a note from memory are told with it, and can be taken away", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  const made = await makeBook(request, story.worldId, "The river", [{ kind: "world" }], [
    { title: "The footbridge", keys: ["footbridge"], content: "The footbridge behind the mill is the one way over the river." },
  ]);
  const bridge = made.entries[0]!;
  const since = (page: Page) => entry(page).getByRole("region", { name: "Since then" });
  const memory = (page: Page) => entry(page).getByRole("region", { name: "What memory says" });
  const toldOf = async (): Promise<string> => {
    const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
    const reply = state.messages.filter((m) => m.role === "narrator").at(-1)!;
    const prompt = await json<PromptView>(
      await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}/messages/${reply.id}/versions/${reply.variant!.id}/prompt`),
    );
    return prompt.messages.at(-1)!.parts.find((p) => p.label === "From the lorebooks")?.text ?? "";
  };

  // The story says something of the footbridge, so memory has a note that mentions it.
  await page.goto(story.url);
  await finished(page);
  await say(page, "Sam hears that the footbridge was washed away in the night.");

  // Until the world switches it on, an entry has no such part.
  await page.goto(`/#/world/${story.worldId}/lore/${made.id}/${bridge.id}`);
  await expect(memory(page)).toContainText("the footbridge was washed away");
  await expect(since(page)).toHaveCount(0);
  await expect(memory(page).getByRole("button", { name: /Since then/ })).toHaveCount(0);

  await books(page).getByText("How books are read").click();
  await books(page).getByLabel("Entries keep up with the story").check();
  await expect(since(page)).toBeVisible();
  await expect(since(page).getByText("Nothing yet.")).toBeVisible();

  // A line by hand, with the day it holds from.
  await since(page).getByLabel("What has changed").fill("A rope ferry runs where the footbridge stood.");
  await since(page).getByLabel(/^Since when/).fill("2026-03-01T09:00");
  await since(page).getByRole("button", { name: "Add this line" }).click();
  await expect(since(page).locator("[data-since]")).toHaveCount(1);
  await expect(since(page).locator("[data-since]").first()).toContainText("A rope ferry runs where the footbridge stood.");
  await expect(since(page).locator("[data-since]").first()).toContainText("Since Sunday 1 March 2026, 9:00 am");
  await expect(since(page).getByLabel("What has changed")).toHaveValue("");

  // A note from the story, put under the entry with its own button.
  await memory(page).getByRole("button", { name: /Since then/ }).first().click();
  await expect(since(page).locator("[data-since]")).toHaveCount(2);
  await expect(since(page).locator("[data-since]").nth(1)).toContainText("washed away");
  await expect(since(page).locator("[data-since]").nth(1)).toContainText("From “A quiet night”");
  await expect(memory(page).getByText("It is under “Since then”.").first()).toBeVisible();

  // The next reply that brings the entry in is told the lines with it, as the newer word.
  await page.goto(story.url);
  await say(page, "Sam walks down to where the footbridge was.");
  const told = await toldOf();
  expect(told).toContain("The footbridge behind the mill is the one way over the river.");
  expect(told).toContain("Since that was written, the story has shown otherwise.");
  expect(told).toContain("- Since Sunday 1 March 2026, 9:00 am: A rope ferry runs where the footbridge stood.");
  expect(told).toContain("washed away");

  // A line is taken away without touching the entry or the note.
  await page.goto(`/#/world/${story.worldId}/lore/${made.id}/${bridge.id}`);
  await expect(since(page).locator("[data-since]")).toHaveCount(2);
  await since(page).locator("[data-since]").first().getByRole("button", { name: "Take this line away" }).click();
  await expect(since(page).locator("[data-since]")).toHaveCount(1);
  const left = await json<{ since: LoreSince[] }>(await request.get(`${at(story.worldId)}/entries/${bridge.id}/touches`));
  expect(left.since.map((x) => x.factId !== null)).toEqual([true]);
  await expect(entry(page).getByLabel("What it says")).toHaveValue("The footbridge behind the mill is the one way over the river.");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the three panels are shown one at a time, and Back leads from the entry to its book and to the list", async ({ page, request }) => {
    await ensureConnected(request);
    const story = await newStory(request);
    await makeBook(request, story.worldId, "Pocket book", [{ kind: "world" }], [{ title: "A small thing", keys: ["small"], content: "It fits in a pocket." }]);

    await page.goto(`/#/world/${story.worldId}/lore`);
    await expect(books(page)).toBeVisible();
    await expect(book(page)).toBeHidden();
    await expect(entry(page)).toBeHidden();

    await books(page).getByRole("link", { name: /^Pocket book/ }).click();
    await expect(book(page).getByRole("heading", { name: "Pocket book" })).toBeVisible();
    await expect(books(page)).toBeHidden();

    await book(page).getByRole("link", { name: /^A small thing/ }).click();
    await expect(entry(page).getByLabel("Title")).toHaveValue("A small thing");
    await expect(book(page)).toBeHidden();
    // Nothing is wider than the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // The phone's own Back, then the word that leads back.
    await page.goBack();
    await expect(book(page).getByRole("heading", { name: "Pocket book" })).toBeVisible();
    await book(page).getByRole("link", { name: "All books" }).click();
    await expect(books(page).getByRole("link", { name: /^Pocket book/ })).toBeVisible();
    await expect(book(page)).toBeHidden();
  });
});

test("a person who is deleted keeps their book and their entries, unseen, and has them again when put back", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  const view = await json<LoreView>(await request.get(at(story.worldId)));
  const nine = view.people.find((p) => p.name === "Nine Coins")!.id;
  const hers = await makeBook(request, story.worldId, "Her kitchen", [{ kind: "person", id: nine }], [
    { title: "The drawer", keys: ["drawer"], content: "The good knives are kept in the left drawer.", known: "some", knowerIds: [nine] },
  ]);

  await json(await request.delete(`/api/worlds/${story.worldId}/people/${nine}`));
  await page.goto(`/#/world/${story.worldId}/lore/${hers.id}/${hers.entries[0]!.id}`);

  // Nothing in it can be told while she is gone, and the page says whose it still is.
  await expect(books(page).locator('[data-folder="shelf"]')).toContainText("Her kitchen");
  await expect(book(page)).toContainText("Still kept for Nine Coins, deleted for now");
  await expect(entry(page).locator("[data-gone]")).toContainText("Also Nine Coins, deleted for now.");

  // Changing the entry meanwhile does not cut her out of it.
  await entry(page).getByLabel("What it says").fill("The good knives are kept in the left drawer, under the tea towels.");
  await expect(saved(page)).toHaveAttribute("data-save", "saved");

  await json(await request.post(`/api/worlds/${story.worldId}/people/${nine}/restore`));
  await page.reload();
  await expect(books(page).locator(`[data-folder="person-${nine}"]`)).toContainText("Her kitchen");
  await expect(book(page).getByText("In use for Nine Coins.")).toBeVisible();
  await expect(entry(page).getByRole("checkbox", { name: /^Nine Coins/ })).toBeChecked();
  await expect(entry(page).locator("[data-gone]")).toHaveCount(0);
});

test("a character card brought in as a person brings its lorebook with it, in use for them whatever they are called", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  const cardFile = {
    spec: "chara_card_v2",
    data: {
      name: "Odile Marsh",
      description: "{{char}} keeps the signal box at the junction.",
      personality: "exact, unhurried",
      character_book: {
        name: "The junction",
        entries: [
          { keys: ["lever"], content: "{{char}} oils the levers every Sunday.", enabled: true, insertion_order: 10 },
          { keys: ["down line"], content: "The down line floods in March.", enabled: true, insertion_order: 20 },
        ],
      },
    },
  };

  await page.goto(`/#/world/${story.worldId}/people`);
  await page.getByLabel("A SillyTavern character card").setInputFiles({ name: "Odile Marsh.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(cardFile)) });
  const form = page.getByRole("dialog", { name: "A new person" });
  await expect(form.locator("[data-card-said]")).toContainText("lorebook of 2 entries. It comes in with them");
  // Called something else on the way in: the book is still hers.
  await form.getByLabel("Name", { exact: true }).fill("Odile of the junction");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();

  const said = page.locator("[data-card-book]");
  await expect(said).toContainText("The card's lorebook came in too: “The junction”, 2 entries, in use for Odile of the junction.");
  await said.getByRole("link", { name: "Open it" }).click();

  await expect(book(page).getByRole("heading", { name: "The junction" })).toBeVisible();
  await expect(book(page).getByText("In use for Odile of the junction.")).toBeVisible();
  const view = await json<LoreView>(await request.get(at(story.worldId)));
  const odile = view.people.find((p) => p.name === "Odile of the junction")!.id;
  await expect(books(page).locator(`[data-folder="person-${odile}"]`)).toContainText("The junction");
  expect(view.books.find((b) => b.name === "The junction")?.links).toEqual([{ kind: "person", id: odile }]);
});

test("several files are brought in at once, and one that is no lorebook is named without stopping the rest", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(`/#/world/${story.worldId}/lore`);

  const file = (name: string, about: unknown) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(about)) });
  const small = (key: string, content: string) => ({ entries: { "0": { uid: 0, key: [key], keysecondary: [], comment: key, content, constant: false, selective: false, order: 100, position: 0, disable: false, probability: 100, useProbability: true } } });
  await books(page)
    .getByLabel("A lorebook or character card file")
    .setInputFiles([file("The mill.json", small("mill", "The mill grinds on Thursdays.")), file("shopping.json", { eggs: 6 }), file("The weir.json", small("weir", "The weir is fished at dawn."))]);

  // Both books are there, the last one open, and the one that was no book is named.
  await expect(book(page).getByRole("heading", { name: "The weir" })).toBeVisible();
  await expect(books(page).locator("[data-book-line]")).toHaveCount(2);
  await expect(page.getByRole("main")).toContainText("2 books came in: “The mill”, “The weir”.");
  await expect(page.getByRole("alert")).toContainText("1 of 3 files was not brought in. shopping.json:");
  expect((await json<LoreView>(await request.get(at(story.worldId)))).books.map((b) => b.name).sort()).toEqual(["The mill", "The weir"]);
});

test("an entry SillyTavern kept to one character is kept to them here", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(`/#/world/${story.worldId}/lore`);
  await books(page).getByLabel("A lorebook or character card file").setInputFiles("tests/fixtures/sillytavern/Salt Inn.json");
  await expect(book(page).getByRole("heading", { name: "Salt Inn" })).toBeVisible();
  await expect(book(page).locator(".lore-report")).toContainText("kept to some of your personas");
  const view = await json<LoreView>(await request.get(at(story.worldId)));
  const got = await json<{ entries: { title: string; who: string; whoMissing: string[] }[] }>(await request.get(`${at(story.worldId)}/books/${view.books[0]!.id}`));
  // Nobody of that name lives here yet, so it waits for them and is told to no one else.
  expect(got.entries.map((e) => [e.title, e.who, e.whoMissing])).toEqual([
    ["The ledger", "only", ["Mira Holt"]],
    ["ferry", "never", ["Mira Holt"]],
  ]);
});

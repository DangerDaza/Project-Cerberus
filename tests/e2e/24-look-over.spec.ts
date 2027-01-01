import { expect, test, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { elseList, elseWord, ensureConnected, json, openElse, openStory, say, drawnAs } from "./helpers.ts";

// The look-over of the whole app, once every part had its screens: Settings
// in a clear order with a column that opens one part at a time, the words under the line in three
// groups, and lists of pages that are grouped and named for what is on them.

const parts = (page: Page) => page.getByRole("navigation", { name: "Parts of Settings" });
/** The parts of Settings that can be seen now. */
const shown = (page: Page) => page.locator('section[id^="settings-"]:visible').evaluateAll((all) => all.map((el) => el.id.replace("settings-", "")));

test.afterEach(({ request }) => drawnAs(request, "rows"));

test("Settings has a column that lists its parts in five groups, and every word of it opens its own part and no other", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");

  await expect(parts(page).locator(".settings-group-name")).toHaveText(["To begin with", "How the story is written", "What the app keeps", "More in a story", "This PC"]);
  const words = parts(page).getByRole("link");
  await expect(words).toHaveText([
    "AI connections",
    "The look",
    "The story page",
    "Comfort",
    "The narrator",
    "Thinking",
    "Presets",
    "Fresh material",
    "The AI's own switches",
    "The prompts",
    "The prompt log",
    "Cerberus Core",
    "The note-taker",
    "The tracker",
    "Links",
    "How people get on",
    "Made-up people",
    "Material to start from",
    "Sibyl",
    "Search by meaning",
    "The two heads",
    "The pretend player",
    "A mystery",
    "Ideas",
    "Word of you",
    "Days of their own",
    "The telling you left",
    "Where you left off",
    "Voices",
    "Pictures",
    "Extensions",
    "Backups",
    "Other devices",
    "In the background",
    "Update",
    "Report a bug",
    "Spent so far",
  ]);

  // With nothing picked yet, the first part is open.
  await expect.poll(() => shown(page)).toEqual(["connections"]);
  for (const word of await words.all()) {
    const id = (await word.getAttribute("href"))!.split("/").pop()!;
    await word.click();
    await expect(word).toHaveAttribute("aria-current", "page");
    await expect(parts(page).locator('[aria-current="page"]')).toHaveCount(1);
    expect(await shown(page)).toEqual([id]);
    await expect(page).toHaveURL(new RegExp(`#/settings/${id}$`));
    // One part is not a long page: its heading is in sight as it opens.
    await expect(page.locator(`#settings-${id} h3`).first()).toBeInViewport();
  }
});

test("a part of Settings is as you left it after a look at another, and Back goes back a part", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/look");
  await page.getByRole("button", { name: /^Show all \d+ themes$/ }).click();
  const themes = page.getByRole("list", { name: "Themes" }).locator(".look-item");
  await expect(themes).toHaveCount(12);
  await parts(page).getByRole("link", { name: "Voices" }).click();
  await expect(themes.first()).toBeHidden();
  await page.goBack();
  await expect(themes.first()).toBeVisible();
  await expect(themes).toHaveCount(12);
});

test("going Back from under an open dialog closes it, so the page can still be used", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/look");
  await parts(page).getByRole("link", { name: "Presets" }).click();
  await page.getByRole("button", { name: "New preset" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await parts(page).getByRole("link", { name: "Voices" }).click();
  await expect.poll(() => shown(page)).toEqual(["voices"]);
});

test("an address that names no part of Settings opens the first one", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/nothing-of-the-kind");
  await expect.poll(() => shown(page)).toEqual(["connections"]);
});

test("on a phone the column is a page, each part is a page, and one word leads back", async ({ browser, request }) => {
  await ensureConnected(request);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/#/settings");
  await expect(parts(page)).toBeVisible();
  expect(await shown(page)).toEqual([]);
  await parts(page).getByRole("link", { name: "The narrator" }).tap();
  await expect.poll(() => shown(page)).toEqual(["narrator"]);
  await expect(parts(page)).toBeHidden();
  // Nothing sticks out at the side.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "All settings" }).tap();
  await expect(parts(page)).toBeVisible();
  expect(await shown(page)).toEqual([]);
  await context.close();
});

test("inside a story, Settings has the same column, and its parts stay among the story's pages", async ({ page, request }) => {
  const story = await openStory(page, request);
  await openElse(page, "Settings");
  await parts(page).getByRole("link", { name: "The tracker" }).click();
  await expect(page).toHaveURL(new RegExp(`/story/${story.storyId}/settings/tracker$`));
  await expect(page.getByRole("heading", { name: "The tracker", exact: true })).toBeInViewport();
  await expect(elseWord(page, "Settings")).toHaveAttribute("aria-current", "page");
  // The way back to the story is still one key away.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: /does or says/ })).toBeVisible();
});

test("in Settings a button has a line round it, and a remark beside a name has none", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  const buttons = page.locator(".settings .btn");
  await expect(page.getByRole("button", { name: "Add a connection" })).toBeVisible();
  const bare = await buttons.evaluateAll((all) => all.filter((b) => getComputedStyle(b).borderTopStyle === "none").map((b) => b.textContent));
  expect(bare).toEqual([]);
  const line = (el: Element): string => getComputedStyle(el).borderTopStyle;
  expect(await page.locator(".settings .badge").first().evaluate(line)).toBe("none");
});

test("picking an AI for a job leaves the drop-down in place, with the keyboard still on it", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/notes");
  const which = page.getByLabel("Which AI takes the notes");
  await expect(which).toBeEnabled();
  const other = (await which.locator("option").evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))).find((v) => v !== "")!;
  await which.focus();
  for (const pick of [other, ""]) {
    const saved = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().includes("/api/"));
    await which.selectOption(pick);
    await saved;
    await expect(which).toHaveValue(pick);
    await expect(which).toBeFocused();
  }
});

test("the model is picked from a drop-down of everything the AI offers, or typed by name", async ({ page, request }) => {
  await ensureConnected(request);
  await page.route("**/api/connections/*/models", (route) => route.fulfill({ json: { models: ["first-model", "second-model"] } }));
  const saved = async (): Promise<string> => (await json<AppState>(await request.get("/api/state"))).pretend.model;
  await page.goto("/#/settings/pretend");
  const model = page.locator("#settings-pretend").getByLabel("Model", { exact: true });
  await expect(model.locator("option")).toHaveText([/^The usual one/, "first-model", "second-model", /typed by name/]);

  await model.selectOption("first-model");
  await expect.poll(saved).toBe("first-model");
  // With one picked, the others are still there to pick.
  await model.selectOption("second-model");
  await expect.poll(saved).toBe("second-model");

  await model.selectOption({ label: "Another one, typed by name…" });
  await expect(model).toBeFocused();
  await model.fill("a-model-of-my-own");
  await model.press("Enter");
  await expect.poll(saved).toBe("a-model-of-my-own");
  await page.reload();
  await expect(model).toHaveValue("a-model-of-my-own");

  await model.selectOption({ label: await model.locator("option").first().innerText() });
  await expect.poll(saved).toBe("");
});

test("the words under the line come in three groups, and the first keeps a row to itself", async ({ page, request }) => {
  // As "Only the words" has them. The Doom Scroll's own places for them are in 51-doom-scroll.
  await drawnAs(request, "words");
  await openStory(page, request);
  await say(page, "I put the kettle on.");
  const groups = page.getByRole("group", { name: "What to do next" }).locator(".next-group");
  await expect(groups).toHaveCount(3);

  const words = async (n: number): Promise<string[]> => (await groups.nth(n).getByRole("button").allTextContents()).map((w) => w.trim());
  // What to do with the story as it stands.
  expect(await words(0)).toEqual(["Send", "Another version", "Edit", "Continue", "Undo", "End the scene"]);
  // What you add to your own line. Ideas joins it when ideas are switched on.
  expect(await words(1)).toEqual(["Private note to narrator"]);
  // What is rolled. A world played by the rule book adds its own rolls here.
  expect(await words(2)).toEqual(["Roll"]);

  const first = (await groups.nth(0).boundingBox())!;
  const second = (await groups.nth(1).boundingBox())!;
  const third = (await groups.nth(2).boundingBox())!;
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
  // On a screen this wide the other two share the row under it.
  expect(Math.abs(third.y - second.y)).toBeLessThan(2);
});

test("a story's other pages are listed in groups, and the page of big changes is called that", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  const groups = elseList(page).locator(".frame-words");
  await expect(groups).toHaveCount(5);
  await expect(groups.nth(0).getByRole("link")).toHaveText(["Who is here", "The world now", "Big changes"]);
  await expect(groups.nth(1).getByRole("link")).toHaveText([/^Memory/, /^Owed and promised/, "What you have heard", "Find in the story"]);
  await expect(groups.nth(2).getByRole("link")).toHaveText(["The two heads", "The last reply", "Time and cost"]);
  await expect(groups.nth(3).getByRole("link")).toHaveText([/^People/, "Places", /^Sibyl/]);
  await expect(groups.nth(4).getByRole("link")).toHaveText(["Settings", "Guide", "Leave the story"]);
  // Nothing is called "The world" beside "The world now" any more.
  await expect(elseList(page).getByRole("link", { name: "The world", exact: true })).toHaveCount(0);

  await openElse(page, "Big changes");
  await expect(page.getByRole("heading", { name: "Big changes", level: 1 })).toBeVisible();
});

test("a world's pages are listed in groups: what it is made of, what is moving, how it is run", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto(`/#/world/${story.worldId}`);
  const list = page.locator(".frame-index");
  await expect(list.locator(".frame-words")).toHaveCount(4);
  await expect(list.locator(".frame-words").nth(0).getByRole("link")).toHaveText(["Stories", "People", "Places", "The web", "Who has what", "Revenge", "Lorebooks", "Sibyl", "Material to start from"]);
  await expect(list.locator(".frame-words").nth(1).getByRole("link")).toHaveText(["What has happened", "Plots", "What people are saying", "Memory"]);
  await expect(list.locator(".frame-words").nth(2).getByRole("link")).toHaveText(["Knives and chance", "Rule book", "About this world"]);
  await expect(list.locator(".frame-words").nth(3).getByRole("link")).toHaveText(["Back to the story", "Save a backup", "All worlds", "Guide", "Settings"]);
});

test("the list of pages beside a page starts level with the page's heading, and stays in sight as the page scrolls", async ({ page, request }) => {
  await ensureConnected(request);
  // The look, with every theme listed, is a long page.
  await page.goto("/#/settings/look");
  await page.getByRole("button", { name: /^Show all \d+ themes$/ }).click();
  const first = page.locator(".frame-index a").first();
  const heading = page.getByRole("heading", { name: "Settings", level: 1 });
  await expect(heading).toBeVisible();
  // The middle of the first word and the middle of the heading are on one line.
  const middle = async (of: typeof first): Promise<number> => {
    const box = (await of.boundingBox())!;
    return box.y + box.height / 2;
  };
  expect(Math.abs((await middle(first)) - (await middle(heading)))).toBeLessThanOrEqual(3);

  // Scrolled a long way down, the list has not moved off the screen.
  const before = (await first.boundingBox())!.y;
  await page.mouse.wheel(0, 3000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
  await expect(first).toBeInViewport();
  expect(Math.abs((await first.boundingBox())!.y - before)).toBeLessThanOrEqual(1);
});

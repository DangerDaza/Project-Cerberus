import { expect, test, type Page } from "@playwright/test";
import { atlasLine, stateNow, composer, elseList, ensureConnected, job, openElse, openStory, part, say, settingSwitch, drawnAs } from "./helpers.ts";

// The look-over of the whole app, once every part had its screens: Settings
// as one list of sections with one page beside it, the words under the line in
// three groups, and lists of pages that are grouped and named for what is on them.

const parts = (page: Page) => page.getByRole("navigation", { name: "Sections of Settings" });
/** The sections of Settings whose page can be seen now. */
const shown = (page: Page) => page.locator("section.set-section:visible").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.section));

const THIS_WORLD = ["AI", "Writing", "Memory", "Evil and Chaos", "Extras", "Rules", "Advanced"];
const EVERY_WORLD = ["Appearance", "Voice", "Pictures", "Phone link", "Extensions", "Backups and updates"];

test.afterEach(({ request }) => drawnAs(request, "rows"));

test("Settings is one list in two halves, all of it in sight, and every word of it opens its own page and no other", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");

  // Thirteen sections, one level: nothing to open before a word can be read.
  await expect(parts(page).getByRole("group", { name: "This world" }).getByRole("link")).toHaveText(THIS_WORLD);
  await expect(parts(page).getByRole("group", { name: "Every world" }).getByRole("link")).toHaveText(EVERY_WORLD);
  await expect(parts(page).getByRole("button")).toHaveCount(0);
  // Beside the list, the first page is open already.
  await expect.poll(() => shown(page)).toEqual(["ai"]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("AI");

  const words = parts(page).getByRole("link");
  for (const word of await words.all()) {
    const id = (await word.getAttribute("href"))!.split("/").pop()!;
    const name = (await word.textContent())!.trim();
    await word.click();
    await expect(word).toHaveAttribute("aria-current", "page");
    await expect(parts(page).locator('[aria-current="page"]')).toHaveCount(1);
    expect(await shown(page)).toEqual([id]);
    await expect(page).toHaveURL(new RegExp(`#/settings/${id}$`));
    // The page has one heading, the section's name, and it is in sight as the page opens.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    // Which half it is in is said over the name.
    await expect(page.locator(".settings-page .page-of")).toContainText(THIS_WORLD.includes(name) ? /^Settings · (?!Every world)/ : "Settings · Every world");
  }
});

test("each page lists its rows in the order Settings names them, and an address that names a row opens its page at that row", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/memory");
  const rows = page.locator('section.set-section[data-section="memory"] > [id^="settings-"]');
  await expect(rows).toHaveCount(8);
  expect(await rows.evaluateAll((all) => all.map((el) => el.id.replace("settings-", "")))).toEqual(["notes", "tracker", "links", "inventory", "between", "newcomers", "newplaces", "meaning"]);
  await expect(rows.locator("> .set-words .set-name")).toHaveText([
    "Remember the story",
    "Scene tracker",
    "Relationships",
    "Inventory",
    "Feelings change over time",
    "Keep characters the narrator invents",
    "Keep places the story invents",
    /^Search by meaning/,
  ]);

  // A row far down its page is brought into sight, and marked for a moment.
  await page.goto("/#/settings/pretend");
  await expect.poll(() => shown(page)).toEqual(["advanced"]);
  await expect(page.locator("#settings-pretend")).toBeInViewport();
  // A part that has gone leads to where its switches are now.
  await page.goto("/#/settings/core");
  await expect.poll(() => shown(page)).toEqual(["memory"]);
  // An address from before the sections leads to where the thing is now.
  await page.goto("/#/settings/narrator");
  await expect.poll(() => shown(page)).toEqual(["ai"]);
  await expect(page.locator("#settings-jobs")).toBeInViewport();
});

test("Relationships and Inventory are two switches, and each moves without the other", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/links");
  const ties = settingSwitch(page, "Relationships");
  const things = settingSwitch(page, "Inventory");
  const now = async (): Promise<boolean[]> => {
    const app = await stateNow(request);
    return [app.links, app.inventory];
  };
  const [ties0, things0] = (await now()) as [boolean, boolean];
  await expect(ties).toBeChecked({ checked: ties0 });
  await expect(things).toBeChecked({ checked: things0 });

  await ties.click();
  await expect.poll(now).toEqual([!ties0, things0]);
  await expect(things).toBeChecked({ checked: things0 });
  await things.click();
  await expect.poll(now).toEqual([!ties0, !things0]);
  await ties.click();
  await expect.poll(now).toEqual([ties0, !things0]);
  // It is saved, not only shown.
  await page.reload();
  await expect(ties).toBeChecked({ checked: ties0 });
  await expect(things).toBeChecked({ checked: !things0 });
  // As it was, for the tests that follow.
  await things.click();
  await expect.poll(now).toEqual([ties0, things0]);
});

test("a row says what it is in one line, and More opens the rest where it stands", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/extras");
  const row = page.locator("#settings-mystery");
  await expect(row.locator(".set-name")).toHaveText("Mystery");
  const more = row.getByRole("button", { name: "More" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(row.getByText("The clues are written from the answer")).toBeHidden();
  await more.click();
  await expect(row.getByText("The clues are written from the answer")).toBeVisible();
  await expect(row.getByRole("button", { name: "Less" })).toHaveAttribute("aria-expanded", "true");
  // Nothing else on the page opened with it.
  await expect(page.locator('section.set-section[data-section="extras"] .set-more:visible')).toHaveCount(1);
  await row.getByRole("button", { name: "Less" }).click();
  await expect(row.getByText("The clues are written from the answer")).toBeHidden();
});

test("a page of Settings is as you left it after a look at another, and Back goes back a page", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/look");
  await page.getByRole("button", { name: /^Show all \d+ themes$/ }).click();
  const themes = page.getByRole("list", { name: "Themes" }).locator(".look-item");
  await expect(themes).toHaveCount(12);
  await (await part(page, "Voice")).click();
  await expect(themes.first()).toBeHidden();
  await page.goBack();
  await expect(themes.first()).toBeVisible();
  await expect(themes).toHaveCount(12);
});

test("going Back from under an open dialog closes it, so the page can still be used", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/look");
  await (await part(page, "Writing")).click();
  await page.getByRole("button", { name: "New preset" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await (await part(page, "Voice")).click();
  await expect.poll(() => shown(page)).toEqual(["voice"]);
});

test("an address that names no part of Settings opens the first page", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/nothing-of-the-kind");
  await expect.poll(() => shown(page)).toEqual(["ai"]);
});

test("on a phone the list is a page, each section is a page, and one word leads back", async ({ browser, request }) => {
  await ensureConnected(request);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/#/settings");
  await expect(parts(page)).toBeVisible();
  expect(await shown(page)).toEqual([]);
  // All thirteen fit the list without a press, and none runs off the side.
  await expect(parts(page).getByRole("link")).toHaveText([...THIS_WORLD, ...EVERY_WORLD]);
  await (await part(page, "Memory")).tap();
  await expect.poll(() => shown(page)).toEqual(["memory"]);
  await expect(parts(page)).toBeHidden();
  // Nothing sticks out at the side.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "All settings" }).tap();
  await expect(parts(page)).toBeVisible();
  expect(await shown(page)).toEqual([]);
  // The table of who does what is read as blocks there, one job under another, still inside the screen.
  await (await part(page, "AI")).tap();
  await expect(page.locator("[data-jobs]")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

test("from a story, Settings is the same menu, with its world already picked and a way back to the story", async ({ page, request }) => {
  const story = await openStory(page, request);
  await openElse(page, "Settings");
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.locator("[data-settings-world]")).toHaveValue(story.worldId);
  await (await part(page, "Memory")).click();
  await expect(page).toHaveURL(/#\/settings\/memory$/);
  await expect(page.getByRole("heading", { name: "Memory", level: 1 })).toBeInViewport();
  await page.locator(".settings-way-back").click();
  await expect(composer(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/story/${story.storyId}$`));
});

test("in Settings a button has a line round it, and a remark beside a name has none", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/connections");
  const buttons = page.locator(".settings-page .btn");
  await expect(page.getByRole("button", { name: "Add a connection" })).toBeVisible();
  const bare = await buttons.evaluateAll((all) => all.filter((b) => getComputedStyle(b).borderTopStyle === "none").map((b) => b.textContent));
  expect(bare).toEqual([]);
  const line = (el: Element): string => getComputedStyle(el).borderTopStyle;
  expect(await page.locator(".settings-page .badge").first().evaluate(line)).toBe("none");
});

test("picking an AI for a job leaves the drop-down in place, with the keyboard still on it", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/jobs");
  const which = job(page, "Memory").ai;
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
  const saved = async (): Promise<string> => (await stateNow(request)).pretend.model;
  // In the table of who does what: the pretend player's AI is the one that writes Suggestions.
  await page.goto("/#/settings/jobs");
  const model = job(page, "Suggestions").model;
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

test("a story's other pages are a short list, and the Atlas's pages are the list only while one of them is open", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  const short = ["Atlas", "Sibyl", "Your character", "Who is here", "Find in the story", "Prompt inspector", "Settings", "Guide", "Leave the story"];
  await expect(elseList(page).getByRole("link")).toHaveText(short);

  // The Atlas's front page lists its pages on the page itself; the list beside it stays short.
  await elseList(page).getByRole("link", { name: /^Atlas/ }).click();
  await expect(atlasLine(page, "Characters")).toBeVisible();
  await expect(elseList(page).getByRole("link")).toHaveText(short);

  // Inside one of its pages the list is the Atlas's own, with the way back on top.
  await openElse(page, "Big changes");
  await expect(page.getByRole("heading", { name: "Big changes", level: 1 })).toBeVisible();
  await expect(elseList(page).getByRole("link").first()).toHaveText("Atlas");
  await expect(elseList(page).getByRole("link", { name: "Characters", exact: true })).toBeVisible();
  await expect(elseList(page).getByRole("link", { name: "Who is here" })).toHaveCount(0);
  // Nothing is called "The world" beside "Scene tracker".
  await expect(elseList(page).getByRole("link", { name: "The world", exact: true })).toHaveCount(0);
});

test("a world's pages are a short list, and its Atlas holds the rest", async ({ page, request }) => {
  const story = await openStory(page, request);
  await page.goto(`/#/world/${story.worldId}`);
  await expect(page.locator(".frame-index").getByRole("link")).toHaveText(["Stories", "Atlas", "Sibyl", "Back to the story", "Settings", "Guide", "Save a backup", "All worlds"]);
});

test("the list of pages beside a page starts level with the page's heading, and stays in sight as the page scrolls", async ({ page, request }) => {
  await ensureConnected(request);
  // The look, with every theme listed, is a long page.
  await page.goto("/#/settings/look");
  await page.getByRole("button", { name: /^Show all \d+ themes$/ }).click();
  const first = page.locator(".frame-index a").first();
  // In Settings the page begins with a small line saying where it is, over its heading.
  const heading = page.locator(".settings-page .page-of");
  await expect(heading).toBeVisible();
  // The middle of the first word of the list and the middle of that line are level.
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

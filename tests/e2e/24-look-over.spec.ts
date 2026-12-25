import { expect, test, type Page } from "@playwright/test";
import { elseList, elseWord, ensureConnected, openElse, openStory, say } from "./helpers.ts";

// The look-over of the whole app, once every part had its screens: Settings
// in a clear order with a list at its top, the words under the line in three
// groups, and lists of pages that are grouped and named for what is on them.

const contents = (page: Page) => page.getByRole("navigation", { name: "What is on this page" });
/** How far down the screen a part of Settings starts. */
const topOf = (page: Page, id: string) => page.locator(`#settings-${id}`).evaluate((el) => Math.round(el.getBoundingClientRect().top));

test("Settings lists its parts at the top in five groups, and draws them in that order", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");

  await expect(contents(page).locator(".contents-name")).toHaveText(["To begin with", "How the story is written", "What the app keeps", "More in a story", "This PC"]);
  await expect(contents(page).getByRole("link")).toHaveText([
    "AI connections",
    "The look",
    "The narrator",
    "Presets",
    "Fresh material",
    "The AI's own switches",
    "The prompts",
    "The note-taker",
    "The tracker",
    "People the narrator makes up",
    "Material to start from",
    "Search by meaning",
    "The two heads",
    "The pretend player",
    "Ideas",
    "Word of you",
    "Days of their own",
    "Voices",
    "Other devices",
    "Running in the background",
    "Spent so far",
  ]);

  // Every word of the list has its part, and the parts stand on the page in the list's order.
  const listed = await contents(page)
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => (a.getAttribute("href") ?? "").split("/").pop()));
  const drawn = await page.locator('[id^="settings-"]:not(.settings-group)').evaluateAll((parts) => parts.map((p) => p.id.replace("settings-", "")));
  expect(drawn).toEqual(listed);

  // Each group has its heading over it, and each heading the name the list gave it.
  await expect(page.locator(".settings-group h2")).toHaveText(["To begin with", "How the story is written", "What the app keeps", "More in a story", "This PC"]);
});

test("a word of the list brings its part to the top of the screen, and each group leads back up", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { name: "AI connections" })).toBeVisible();

  await contents(page).getByRole("link", { name: "Voices" }).click();
  await expect(page).toHaveURL(/#\/settings\/voices$/);
  await expect.poll(() => topOf(page, "voices")).toBeLessThan(140);
  await expect(page.getByRole("heading", { name: "Voices", exact: true })).toBeInViewport();
  // It is the same page: no other page was opened to get there.
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toHaveCount(1);

  await page.locator("#settings-group-more").getByRole("link", { name: "To the top" }).click();
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
  await expect(page).toHaveURL(/#\/settings$/);

  // The same word again works again, though the address had held it before.
  await contents(page).getByRole("link", { name: "Voices" }).click();
  await expect.poll(() => topOf(page, "voices")).toBeLessThan(140);
});

test("an address that names a part of Settings opens the page at that part", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/tracker");
  await expect(page.getByRole("heading", { name: "The tracker", exact: true })).toBeInViewport();
  await expect.poll(() => topOf(page, "tracker")).toBeLessThan(140);
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(400);

  // A part that is not there is no part: the page opens at its top.
  await page.goto("about:blank");
  await page.goto("/#/settings/nothing-of-the-kind");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0);
});

test("inside a story, Settings has the same list, and its parts stay among the story's pages", async ({ page, request }) => {
  const story = await openStory(page, request);
  await openElse(page, "Settings");
  await contents(page).getByRole("link", { name: "The tracker" }).click();
  await expect(page).toHaveURL(new RegExp(`/story/${story.storyId}/settings/tracker$`));
  await expect(page.getByRole("heading", { name: "The tracker", exact: true })).toBeInViewport();
  await expect(elseWord(page, "Settings")).toHaveAttribute("aria-current", "page");
  // The way back to the story is still one key away.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: /does or says/ })).toBeVisible();
});

test("the words under the line come in three groups, and the first keeps a row to itself", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "I put the kettle on.");
  const groups = page.getByRole("group", { name: "What to do next" }).locator(".next-group");
  await expect(groups).toHaveCount(3);

  const words = async (n: number): Promise<string[]> => (await groups.nth(n).getByRole("button").allInnerTexts()).map((w) => w.trim());
  // What to do with the story as it stands.
  expect(await words(0)).toEqual(["Send", "Another version", "Edit", "Continue", "Undo"]);
  // What you add to your own line. Ideas joins it when ideas are switched on.
  expect(await words(1)).toEqual(["Private note to narrator"]);
  // What is rolled. A world played by the rule book adds its own rolls here.
  expect(await words(2)).toEqual(["Dice"]);

  const first = (await groups.nth(0).boundingBox())!;
  const second = (await groups.nth(1).boundingBox())!;
  const third = (await groups.nth(2).boundingBox())!;
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
  // On a screen this wide the other two share the row under it.
  expect(Math.abs(third.y - second.y)).toBeLessThan(2);
});

test("a story's other pages are listed in four groups, and the page of big changes is called that", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  const groups = elseList(page).locator(".frame-words");
  await expect(groups).toHaveCount(4);
  await expect(groups.nth(0).getByRole("link")).toHaveText(["Who is here", "The world now", "Big changes"]);
  await expect(groups.nth(1).getByRole("link")).toHaveText([/^Memory/, /^Owed and promised/, "What you have heard", "Find in the story"]);
  await expect(groups.nth(2).getByRole("link")).toHaveText(["The two heads", "The last reply", "Time and cost"]);
  await expect(groups.nth(3).getByRole("link")).toHaveText(["Settings", "Guide", "Leave the story"]);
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
  await expect(list.locator(".frame-words").nth(0).getByRole("link")).toHaveText(["Stories", "People", "Places", "Lorebooks"]);
  await expect(list.locator(".frame-words").nth(1).getByRole("link")).toHaveText(["What has happened", "Plots", "What people are saying", "Memory"]);
  await expect(list.locator(".frame-words").nth(2).getByRole("link")).toHaveText(["Knives and chance", "Rule book", "About this world"]);
  await expect(list.locator(".frame-words").nth(3).getByRole("link")).toHaveText(["Save a backup", "All worlds", "Guide", "Settings"]);
});

test("the list of pages beside a page starts level with the page's heading, and stays in sight as the page scrolls", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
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

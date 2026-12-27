import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { StoryUsage } from "../../src/shared/usage.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { backToStory, finished, json, openElse, openStory, say, setNarratorModel } from "./helpers.ts";

// The rule book, the Full way: "Fill in from the story" asks the AI once which
// of the book's stat blocks the latest of the story calls for, and how many.
// Its answer fills the list of opponents; nobody is brought in until the
// player presses for that.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

async function world(request: APIRequestContext, worldId: string): Promise<WorldDetail> {
  return json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
}

/** A story in a world played the Full way, the player's own character a level 1 character with a sheet. */
async function fullStory(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const made = await openStory(page, request);
  const sam = (await world(request, made.worldId)).people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${made.worldId}/people/${sam}/sheet`, {
      data: { vitals: { hpMax: 12, ac: 16, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 1, die: 10 } } },
    }),
  );
  await page.reload();
  await finished(page);
  return made;
}

async function openOpponents(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const opponents = page.getByRole("form", { name: "Fight" }).locator("[data-opponents]");
  await opponents.locator("summary").click();
  return opponents;
}

test.afterEach(async ({ request }) => {
  await setNarratorModel(request, "");
});

test("the list of opponents is filled in from the story, can still be changed, and nobody is brought in until you say so", async ({ page, request }) => {
  const { worldId, storyId } = await fullStory(page, request);
  await say(page, "Three bandits and a giant rat block the lane, and I draw my sword.");
  const before = (await world(request, worldId)).people.length;

  const opponents = await openOpponents(page);
  const fill = opponents.locator("[data-opponents-fill]");
  await expect(fill).toContainText("Asks the AI once to read the latest of the story and name who you are up against, from the rule book's stat blocks. Nobody is brought in until you say so.");
  await expect(opponents.locator("[data-opponent]")).toHaveCount(0);

  await fill.getByRole("button", { name: "Fill in from the story" }).click();
  await expect(fill.locator("[data-opponents-filled]")).toHaveText("Filled in from the latest of the story. Change a number or leave one out, then bring them in.");
  const bandit = opponents.locator('[data-opponent="Bandit"]');
  const rat = opponents.locator('[data-opponent="Giant Rat"]');
  await expect(opponents.locator("[data-opponent]")).toHaveCount(2);
  await expect(bandit).toContainText("Challenge 1/8, 25 XP each");
  await expect(bandit.locator("[data-opponent-why]")).toHaveText("From the story: three bandits.");
  await expect(opponents.getByLabel("How many of Bandit")).toHaveValue("3");
  await expect(rat.locator("[data-opponent-why]")).toHaveText("From the story: a giant rat.");
  await expect(opponents.getByLabel("How many of Giant Rat")).toHaveValue("1");
  // The book's reading of the fight as filled in: four at 25 XP against one character of level 1.
  await expect(opponents.locator(".encounter-words")).toContainText("the opponents come to 100 XP");
  await expect(opponents.locator("[data-opponents-bring]")).toHaveText("Bring all 4 in");
  // Nobody was made by it.
  expect((await world(request, worldId)).people).toHaveLength(before);

  // Each line is the player's to change: a number, a line left out, one more looked up by hand.
  const count = opponents.getByLabel("How many of Bandit");
  await count.focus();
  await count.press("End");
  await count.press("Backspace");
  await count.pressSequentially("2");
  await expect(opponents.locator(".encounter-words")).toContainText("the opponents come to 75 XP");
  await opponents.getByRole("button", { name: "Leave Giant Rat out" }).click();
  await field(opponents, "Look up a stat block").fill("Wolf");
  await opponents.getByRole("button", { name: /^Wolf page/ }).click();
  const wolf = opponents.locator('[data-opponent="Wolf"]');
  await expect(wolf).toBeVisible();
  await expect(wolf.locator("[data-opponent-why]")).toHaveCount(0);

  // Asked again, what it filled in before is replaced, and what was picked by hand stays.
  await fill.getByRole("button", { name: "Fill in from the story" }).click();
  await expect(opponents.getByLabel("How many of Bandit")).toHaveValue("3");
  await expect(opponents.locator("[data-opponent]")).toHaveCount(3);
  await expect(wolf.locator("[data-opponent-why]")).toHaveCount(0);
  await expect(opponents.getByLabel("How many of Wolf")).toHaveValue("1");
  await expect(opponents.locator("[data-opponents-bring]")).toHaveText("Bring all 5 in");

  // The same button as ever brings them in.
  await opponents.locator("[data-opponents-bring]").click();
  const form = page.getByRole("form", { name: "Fight" });
  await expect(form.getByLabel("Side of Bandit 3", { exact: true })).toHaveValue("against");
  await expect(form.getByLabel("Side of Giant Rat", { exact: true })).toHaveValue("against");
  await expect(form.getByLabel("Side of Wolf", { exact: true })).toHaveValue("against");
  expect((await world(request, worldId)).people).toHaveLength(before + 5);

  // Both requests are on the story's Time and cost page, on a line of their own.
  const usage = (await json<{ usage: StoryUsage }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/usage`))).usage;
  expect(usage.opponents.requests).toBe(2);
  await page.keyboard.press("Escape");
  await openElse(page, "Time and cost");
  const tokens = page.locator('main[data-page="time"] table[data-table="tokens"]');
  await expect(tokens.getByRole("row", { name: /^Opponents from the story/ }).getByRole("cell").nth(0)).toHaveText("2");
  await backToStory(page);
});

test("it says so when the story names nobody, when a name is no stat block, and when the AI's answer cannot be read", async ({ page, request }) => {
  await fullStory(page, request);
  await say(page, "I put the kettle on and sit down.");
  const opponents = await openOpponents(page);
  const fill = opponents.locator("[data-opponents-fill]");
  const press = (): Promise<void> => fill.getByRole("button", { name: "Fill in from the story" }).click();

  await press();
  await expect(fill.locator("[data-opponents-filled]")).toHaveText("The AI found nobody to fight in the latest of the story. Look a stat block up by name below.");
  await expect(opponents.locator("[data-opponent]")).toHaveCount(0);

  // An AI that writes a name the rule book does not have: the name is left out, and said.
  await setNarratorModel(request, "stand-in-one-bad-note");
  await press();
  await expect(fill.locator("[data-opponents-filled]")).toHaveText("The AI named Lantern Wight, which is no stat block of the rule book. Look for the nearest by name below.");
  await expect(opponents.locator("[data-opponent]")).toHaveCount(0);

  // An answer that cannot be read fills nothing in, and says what to do.
  await setNarratorModel(request, "stand-in-unreadable-notes");
  await press();
  await expect(fill.getByRole("alert")).toHaveText("The AI wrote nothing that could be read. Nothing was filled in. Try again, or look the opponents up by name.");
  await expect(opponents.locator("[data-opponent]")).toHaveCount(0);
  // The look-up by name is there as ever.
  await field(opponents, "Look up a stat block").fill("Bandit");
  await expect(opponents.getByRole("button", { name: /^Bandit page/ })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the button is big enough for a finger, nothing runs off the side, and a tap fills the list", async ({ page, request }) => {
    await fullStory(page, request);
    await say(page, "Two wolves come out of the dark.");
    const opponents = await openOpponents(page);
    const button = opponents.locator("[data-opponents-fill-button]");
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button.tap();
    const wolf = opponents.locator('[data-opponent="Wolf"]');
    await expect(wolf.locator("[data-opponent-why]")).toHaveText("From the story: two wolves.");
    await expect(opponents.getByLabel("How many of Wolf")).toHaveValue("2");
    for (const box of await opponents.locator("button:visible, input:visible").all()) expect((await box.boundingBox())!.height, await box.evaluate((el) => el.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(43);
    const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wider).toBeLessThanOrEqual(1);
    const row = (await wolf.boundingBox())!;
    expect(row.x).toBeGreaterThanOrEqual(0);
    expect(row.x + row.width).toBeLessThanOrEqual(390);
  });
});

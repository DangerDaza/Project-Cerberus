import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { closeOver, composer, finished, json, openSheet, openStory, storyWord } from "./helpers.ts";

// What happens when a player leaves half-way: with words not saved, with the
// phone's own Back, or by a press on the wrong button.

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
const question = (page: Page): Locator => page.getByRole("dialog", { name: "Leave without saving?" });
/** The phone's own Back, once a dialog that has just opened or closed is at rest, as it is by the time a thumb gets there. */
const back = async (page: Page): Promise<void> => {
  await page.waitForTimeout(120);
  await page.goBack();
};
const press = (page: Page, word: string) => page.locator(".next").getByRole("button", { name: word, exact: true }).click();
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: devices["Pixel 7"].userAgent };

test("words not saved are asked about by Esc, Cancel, Close and Back, and staying keeps them", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: "Add a character" }).click();
  const form = page.getByRole("dialog", { name: "A new person" });
  const name = form.getByLabel("Name", { exact: true });

  // Nothing typed: nothing asked.
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);

  await page.getByRole("button", { name: "Add a character" }).click();
  await name.fill("Odile Marsh");
  const ways: (() => Promise<unknown>)[] = [
    () => page.keyboard.press("Escape"),
    () => form.getByRole("button", { name: "Cancel" }).click(),
    () => form.getByRole("button", { name: "Close" }).click(),
    () => back(page),
  ];
  for (const way of ways) {
    await way();
    await expect(question(page)).toBeVisible();
    await question(page).getByRole("button", { name: "Keep writing" }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(name).toHaveValue("Odile Marsh");
  }
  // Back on the question itself is the same as staying.
  await page.keyboard.press("Escape");
  await expect(question(page)).toBeVisible();
  await back(page);
  await expect(question(page)).toHaveCount(0);
  await expect(name).toHaveValue("Odile Marsh");

  // Put back to how it was, there is nothing to lose.
  await name.fill("");
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);

  await page.getByRole("button", { name: "Add a character" }).click();
  await name.fill("Odile Marsh");
  await page.keyboard.press("Escape");
  await question(page).getByRole("button", { name: "Throw it away" }).click();
  await expect(form).toHaveCount(0);
  expect(page.url()).toContain(`/world/${worldId}/people`);

  // Saving asks nothing.
  await page.getByRole("button", { name: "Add a character" }).click();
  await name.fill("Odile Marsh");
  await form.getByRole("button", { name: "Save", exact: true }).or(form.locator("button[type=submit]")).first().click();
  await expect(form).toHaveCount(0);
  await expect(question(page)).toHaveCount(0);
});

test("a page's own form asks before a link or Back leaves it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}/people`);
  await page.locator(".frame-index").getByRole("link", { name: "About this world" }).click();
  const words = page.getByLabel("What is this world");
  await words.fill("A street where it always rains.");

  await page.locator(".frame-index").getByRole("link", { name: "Places" }).click();
  await question(page).getByRole("button", { name: "Keep writing" }).click();
  await expect(words).toHaveValue("A street where it always rains.");
  await back(page);
  await question(page).getByRole("button", { name: "Keep writing" }).click();
  await expect(words).toHaveValue("A street where it always rains.");
  expect(page.url()).toContain("/about");

  // A yes goes where Back was going.
  await back(page);
  await question(page).getByRole("button", { name: "Throw it away" }).click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(words).toHaveCount(0);

  // Saved, there is nothing to ask, and Back is one press.
  await page.locator(".frame-index").getByRole("link", { name: "About this world" }).click();
  await expect(words).not.toHaveValue("A street where it always rains.");
  await words.fill("A street where it never rains.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await back(page);
  await expect(page).toHaveURL(/\/people$/);
  await expect(question(page)).toHaveCount(0);
  await expect(words).toHaveCount(0);

  // A link takes the form's place, so Back from there leads to the form's page.
  await page.locator(".frame-index").getByRole("link", { name: "About this world" }).click();
  await words.fill("Something else.");
  await page.locator(".frame-index").getByRole("link", { name: "Places" }).click();
  await question(page).getByRole("button", { name: "Throw it away" }).click();
  await expect(page).toHaveURL(/\/places$/);
  await back(page);
  await expect(page).toHaveURL(/\/about$/);
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("Back puts away the open panel and keeps the story under it", async ({ page, request }) => {
    const { worldId, storyId } = await openStory(page, request);
    const story = `/api/worlds/${worldId}/stories/${storyId}`;
    const state = await json<PlayState>(await request.get(story));
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    const character = { cls: "class:barbarian", level: 3, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } };
    await json(await request.put(`/api/worlds/${worldId}/people/${state.story.playerId}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, character } }));
    await page.reload();
    await finished(page);
    const at = page.url();
    for (const word of ["Roll", "Attack", "Hit Points", "Rest", "Fight", "Features", "Belongings", "Experience", "End the scene"]) {
      await (await storyWord(page, word)).click();
      await expect(page.locator("dialog[open]")).toHaveCount(1);
      await back(page);
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      expect(page.url(), word).toBe(at);
      await expect(composer(page)).toBeVisible();
    }
    // Closed with its own button, a panel leaves nothing behind for Back to use up.
    await page.evaluate((to) => (location.hash = to), `#/world/${worldId}`);
    await expect(page).toHaveURL(new RegExp(`/world/${worldId}$`));
    await page.evaluate((to) => (location.hash = to), new URL(at).hash);
    await finished(page);
    await (await storyWord(page, "Roll")).click();
    await closeOver(page);
    await back(page);
    await expect(page).toHaveURL(new RegExp(`/world/${worldId}$`));
  });

  test("the private note has a line to be written on", async ({ page, request }) => {
    await openStory(page, request);
    await (await storyWord(page, "Private note to narrator")).click();
    const box = await page.locator("#note-line").boundingBox();
    expect(box!.width).toBeGreaterThan(240);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test("taking a character's sheet away asks first", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const sam = (await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).story.playerId;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals } }));
  const has = async (): Promise<boolean> => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam] !== undefined;
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.getByRole("button", { name: "Take the sheet away" }).click();
  const sure = page.getByRole("dialog", { name: "Take Sam Calloway's sheet away?" });
  await expect(sure).toContainText("cannot be had back");
  await sure.getByRole("button", { name: "Keep it" }).click();
  await expect(sure).toHaveCount(0);
  expect(await has()).toBe(true);

  // A box changed by hand is asked about too.
  await sheet.locator("[data-sheet-experience]").fill("150");
  await page.keyboard.press("Escape");
  await question(page).getByRole("button", { name: "Keep writing" }).click();
  await expect(sheet.locator("[data-sheet-experience]")).toHaveValue("150");

  await sheet.getByRole("button", { name: "Take the sheet away" }).click();
  await sure.getByRole("button", { name: "Yes, take it away" }).click();
  await expect(sheet).toHaveCount(0);
  expect(await has()).toBe(false);
});

test("a Knife, a chance card and a plot are asked about before they go", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  await json(await request.post(`/api/worlds/${worldId}/knives`, { data: { personId: world.people[0]!.id, text: "Sam owes his brother four hundred pounds." } }));
  await json(await request.post(`/api/worlds/${worldId}/cards`, { data: { luck: "bad", text: "The boiler gives out." } }));
  for (const [words, title] of [["Sam owes his brother", "Take this Knife away?"], ["The boiler gives out", "Take this chance card away?"]] as const) {
    // A Knife is on the page of whoever it is on; a chance card is under Random events.
    if (title.includes("Knife")) await page.goto(`/#/world/${worldId}/people/${world.people[0]!.id}/knives`);
    else await page.goto(`/#/world/${worldId}/chance`);
    const card = page.locator("li.card", { hasText: words });
    await card.getByRole("button", { name: "Change" }).click();
    await page.getByRole("button", { name: "Take it away", exact: true }).click();
    const sure = page.getByRole("dialog", { name: title });
    await sure.getByRole("button", { name: "Keep it" }).click();
    await expect(card).toHaveCount(1);
    await page.getByRole("button", { name: "Take it away", exact: true }).click();
    await sure.getByRole("button", { name: "Yes, take it away" }).click();
    await expect(card).toHaveCount(0);
  }
});

test("nobody is taken for an enemy before the player says so", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.reload();
  await finished(page);
  await press(page, "Fight");
  const form = page.getByRole("form", { name: "Fight" });
  const roll = form.getByRole("button", { name: "Roll Initiative" });
  await expect(form.getByRole("checkbox", { name: "Sarah", exact: true })).not.toBeChecked();
  await expect(form).not.toContainText("against Sarah");
  await expect(roll).toBeDisabled();
  await form.getByRole("checkbox", { name: "Sarah", exact: true }).check();
  await expect(form.locator("[data-fight-setup-now]")).toHaveText("Say whose side Sarah is on");
  await expect(roll).toBeDisabled();
  await form.getByLabel("Side of Sarah").selectOption("against");
  await expect(form.locator("[data-fight-setup-now]")).toHaveText("Sam Calloway against Sarah");
  await expect(roll).toBeEnabled();
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { composer, drawnAs, finished, json, newStory, ensureConnected } from "./helpers.ts";

// On a phone the story page keeps Roll, Fight and More beside the line you write
// on (Attack in place of Roll while a fight is on). Everything else is on the
// sheet More opens, at most two presses away. A PC has them all in the row.

const PICTURES = process.env.CERBERUS_PICTURES;
const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
const row = (page: Page) => page.getByRole("group", { name: "What to do next" }).getByRole("button");
const more = (page: Page) => page.getByRole("dialog", { name: "More" });
const open = (page: Page) => page.getByRole("button", { name: "More", exact: true }).click();

async function fullStory(page: Page, request: APIRequestContext, phone = true) {
  await ensureConnected(request);
  const made = await newStory(request);
  const path = `/api/worlds/${made.worldId}/stories/${made.storyId}`;
  await page.goto(made.url);
  await finished(page);
  const state = await json<PlayState>(await request.get(path));
  const sam = state.story.playerId;
  const sarah = state.people.find((p) => p.name === "Sarah")!.id;
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const id of [sam, sarah]) await json(await request.put(`/api/worlds/${made.worldId}/people/${id}/sheet`, { data: { vitals } }));
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await finished(page);
  const fight = () =>
    request.post(`${path}/book/fight`, { data: { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: sarah, side: "against", surprised: false }] } }).then((r) => json(r));
  return { ...made, fight };
}

test("on a phone three words stand beside the line, and the controls leave three quarters of the screen to the story", async ({ page, request }) => {
  await fullStory(page, request);
  await expect(row(page)).toHaveText(["Roll", "Fight", "More"]);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/story-after.png` });
  const heights = await page.evaluate(() => [".next", ".dock"].map((at) => document.querySelector(at)!.getBoundingClientRect().height));
  expect(heights[0]! + heights[1]!).toBeLessThanOrEqual(844 / 4);
  for (const button of await row(page).all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(30);
});

test("More holds everything else, in three parts, and one more press opens it", async ({ page, request }) => {
  await fullStory(page, request);
  await open(page);
  await expect(more(page).getByRole("region", { name: "Fight" }).getByRole("button")).toHaveText(["Attack", "Cast", "Hit Points"]);
  await expect(more(page).getByRole("region", { name: "Character" }).getByRole("button", { name: "Rest", exact: true })).toBeVisible();
  const story = more(page).getByRole("region", { name: "Story" });
  for (const word of ["Private note to narrator", "End the scene"]) await expect(story.getByRole("button", { name: word })).toBeVisible();
  // It is a sheet: the story stays in sight above it, and nothing runs off the side.
  const box = (await more(page).boundingBox())!;
  expect(box.y).toBeGreaterThan(150);
  expect(box.y + box.height).toBeCloseTo(844, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/story-more.png` });

  // A press on the story above it closes it, and so does Back.
  await page.mouse.click(195, 60);
  await expect(more(page)).toHaveCount(0);
  await open(page);
  // At rest first, as it is by the time a thumb gets there.
  await page.waitForTimeout(200);
  await page.goBack();
  await expect(more(page)).toHaveCount(0);
  await expect(composer(page)).toBeVisible();

  await open(page);
  await more(page).getByRole("button", { name: "Hit Points" }).click();
  await expect(more(page)).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Hit Points" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await open(page);
  await more(page).getByRole("button", { name: "Private note to narrator" }).click();
  await expect(page.getByRole("textbox", { name: "Private note to the narrator" })).toBeFocused();
});

test("while a fight is on, Attack stands where Roll did, and Roll is under More", async ({ page, request }) => {
  const { fight, url } = await fullStory(page, request);
  await fight();
  await page.goto("about:blank");
  await page.goto(url);
  await expect(row(page)).toHaveText(["Attack", "Fight", "More"]);
  await open(page);
  await expect(more(page).getByRole("region", { name: "Fight" }).getByRole("button")).toHaveText(["Roll", "Cast", "Hit Points"]);
});

test("drawn as only the words, a phone has the same three, and the rest under More", async ({ page, request }) => {
  const { url } = await fullStory(page, request);
  await drawnAs(request, "words");
  try {
    await page.goto("about:blank");
    await page.goto(url);
    await expect(row(page)).toHaveText(["Send", "Roll", "Fight", "More"]);
    await open(page);
    for (const word of ["Another version", "Edit", "Continue"]) await expect(more(page).getByRole("button", { name: word, exact: true })).toBeVisible();
  } finally {
    await drawnAs(request, "rows");
  }
});

test("on a PC every word is in the row, as before", async ({ page, request }) => {
  await fullStory(page, request, false);
  await expect(page.getByRole("button", { name: "More", exact: true })).toHaveCount(0);
  for (const word of ["End the scene", "Private note to narrator", "Roll", "Attack", "Cast", "Hit Points", "Rest", "Fight"]) await expect(row(page).filter({ hasText: new RegExp(`^${word}$`) })).toBeVisible();
});

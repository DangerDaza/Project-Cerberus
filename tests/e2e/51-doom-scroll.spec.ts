import { expect, test, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atRest, composer, drawnAs, editLast, finished, json, openStory, replies, say, told } from "./helpers.ts";

// The story page as the Doom Scroll: rows in everyone's own colour, the buttons
// under the newest reply, the box at the bottom, and Cast View beside it.

const PHONE = { width: 390, height: 780 };
const story = (page: Page) => page.locator(".story");
const newest = (page: Page) => replies(page).last();
const more = (page: Page) => newest(page).getByRole("button", { name: "More for this line" });
const column = (page: Page) => page.getByRole("complementary", { name: "Cast View" });
const faces = (page: Page) => page.getByRole("group", { name: "Who is in the scene" });
const lines = (page: Page) => story(page).locator("article");
const boxFoot = async (page: Page): Promise<number> => {
  const box = (await composer(page).boundingBox())!;
  return box.y + box.height;
};

test.afterEach(async ({ request }) => {
  await json(await request.put("/api/storylook", { data: { chat: "rows", cast: true } }));
});

test("someone's words, the edge of their row and their card in Cast View are in their own colour", async ({ page, request }) => {
  const made = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${made.worldId}`));
  const sarah = world.people.find((p) => p.name === "Sarah")!;
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sarah.id}`, { data: { ...sarah, colour: "#7fd1ae" } }));
  await page.reload();
  await finished(page);

  const row = newest(page).locator('.beat[data-speaker="Sarah"]').first();
  const mine = "rgb(127, 209, 174)";
  await expect(row.locator("p").first()).toHaveCSS("color", mine);
  await expect(row).toHaveCSS("border-left-color", mine);
  await expect(column(page).getByRole("button", { name: "About Sarah" })).toHaveCSS("--who", "#7fd1ae");
  // The narrator's words have nobody's colour.
  await expect(newest(page).locator(".beat:not([data-speaker]) p").first()).not.toHaveCSS("color", mine);
});

test("only what someone says is in their row: what is told round it is the narrator's", async ({ page, request }) => {
  await openStory(page, request);
  await editLast(page);
  await page
    .getByRole("textbox", { name: "Edit the text" })
    .fill('[Sarah] "Here\'s one from me: see the lanterns go out once the book is taken, and it\'s taken." She shuts the book and looks at the door.\n\nRain ticks on the glass.\n\n[Sarah] She lowers her voice. "So," she says, "we had better go."');
  await page.getByRole("button", { name: "Save" }).click();

  const rows = newest(page).locator(".beat");
  await expect(rows).toHaveCount(5);
  const hers = newest(page).locator('.beat[data-speaker="Sarah"] .beat-words p');
  await expect(hers).toHaveText(['"Here\'s one from me: see the lanterns go out once the book is taken, and it\'s taken."', '"So,"', '"we had better go."']);
  await expect(newest(page).locator(".beat-tell p")).toHaveText(["She shuts the book and looks at the door.", "Rain ticks on the glass.", "She lowers her voice.", "she says,"]);
});

test("the arrows under the newest reply go between its versions, and past the last one a new one is written", async ({ page, request }) => {
  await openStory(page, request);
  const count = newest(page).locator("[data-count]");
  await expect(count).toHaveAttribute("data-count", "1/1");
  await expect(newest(page).getByRole("button", { name: "Earlier version" })).toBeDisabled();

  await newest(page).getByRole("button", { name: "Write a new one" }).click();
  await finished(page);
  await expect(count).toHaveAttribute("data-count", "2/2");
  await newest(page).getByRole("button", { name: "Earlier version" }).click();
  await expect(count).toHaveAttribute("data-count", "1/2");
  await newest(page).getByRole("button", { name: "Later version" }).click();
  await expect(count).toHaveAttribute("data-count", "2/2");
  await expect(replies(page)).toHaveCount(1);
});

test("Delete says what goes and asks first, and Put it back brings it back", async ({ page, request }) => {
  await openStory(page, request);
  await say(page, "I put the kettle on.");
  await say(page, "I sit down.");
  await expect(lines(page)).toHaveCount(5);

  // From the first thing you wrote: it, the reply to it, and the two lines below.
  await lines(page).nth(1).getByRole("button", { name: "More for this line" }).click();
  const cut = lines(page).nth(1).getByRole("button", { name: "Delete this and everything below it" });
  await cut.click();
  const ask = page.getByRole("dialog", { name: "Delete from here?" });
  await expect(ask).toContainText("What you wrote and the reply to it will be deleted, and the 2 lines below.");
  await ask.getByRole("button", { name: "Keep" }).click();
  await atRest(page);
  await expect(lines(page)).toHaveCount(5);

  await cut.click();
  await ask.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(lines(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(lines(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(lines(page)).toHaveCount(5);
  await expect(story(page)).toContainText("I put the kettle on.");
});

for (const size of [{ name: "a computer", width: 1440, height: 900 }, { name: "a phone", ...PHONE }]) {
  test(`on ${size.name} the box stays at the bottom however far up the story is read`, async ({ page, request }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openStory(page, request);
    for (const text of ["I wait.", "I look out.", "I sit down."]) await say(page, text);
    const at = await boxFoot(page);
    expect(at).toBeGreaterThan(size.height - 80);
    await story(page).evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
    await expect(composer(page)).toBeInViewport({ ratio: 1 });
    expect(Math.abs((await boxFoot(page)) - at)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("Cast View beside the story: a card says how someone is, sends them out, and someone else is brought in", async ({ page, request }) => {
  await openStory(page, request);
  await expect(column(page).locator(".cast-card")).toHaveCount(2);
  await expect(column(page).getByRole("button", { name: "About Sam Calloway" })).toContainText("You");
  await expect(column(page).getByRole("button", { name: "About Sarah" })).toContainText("Speaking");

  await column(page).getByRole("button", { name: "About Sarah" }).click();
  const sheet = page.getByRole("dialog", { name: "Sarah", exact: true });
  await expect(sheet).toContainText("Your partner.");
  await sheet.getByRole("button", { name: "They leave the scene" }).click();
  await expect(column(page).locator(".cast-card")).toHaveCount(1);
  await expect(column(page)).toContainText("Left the scene");
  await atRest(page);

  await column(page).getByRole("button", { name: "Bring in" }).click();
  await page.getByRole("dialog", { name: "Bring someone in" }).getByRole("button", { name: /^Walter Brask/ }).click();
  await expect(column(page).getByRole("button", { name: "About Walter Brask" })).toBeVisible();
});

test.describe("with a finger", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("on a phone the faces stand over the box, make room while you write, and never move a button you are pressing", async ({ page, request }) => {
    await openStory(page, request);
    await expect(column(page)).toHaveCount(0);
    await faces(page).getByRole("button", { name: "About Sarah" }).tap();
    const sheet = page.getByRole("dialog", { name: "Sarah", exact: true });
    await expect(sheet).toContainText("Your partner.");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await atRest(page);

    await composer(page).tap();
    await expect(faces(page)).toBeHidden();
    // Straight from the box to a button above it: the press must land.
    await page.getByRole("button", { name: "Roll", exact: true }).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(faces(page)).toBeVisible();

    for (const button of await faces(page).getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43);
    }
  });
});

test("Settings draws the story in cards, or as only the words were, and hides Cast View", async ({ page, request }) => {
  const made = await openStory(page, request);
  const link = `/#/world/${made.worldId}/story/${made.storyId}`;
  const choose = async (look: string): Promise<void> => {
    await page.goto("/#/settings/story");
    // What each one does can be read before it is picked.
    await expect(page.getByText("each person's words on a card of their own")).toBeVisible();
    await told(page, "How a story is drawn", look).check();
    await expect.poll(async () => (await json<{ storyLook: { chat: string } }>(await request.get("/api/state"))).storyLook.chat).toBe(look);
    await page.goto(link);
    await finished(page);
  };
  await choose("cards");
  await expect(story(page)).toHaveAttribute("data-chat", "cards");
  await expect(column(page)).toBeVisible();

  await page.goto("/#/settings/story");
  await page.getByRole("checkbox", { name: /Show Cast View/ }).uncheck();
  await expect.poll(async () => (await json<{ storyLook: { cast: boolean } }>(await request.get("/api/state"))).storyLook.cast).toBe(false);
  await page.goto(link);
  await finished(page);
  await expect(column(page)).toHaveCount(0);
  await expect(page.locator("[data-now-line]")).toBeVisible();

  // As it was: no box at the bottom, no ⋯, the buttons under the line.
  await choose("words");
  await expect(more(page)).toHaveCount(0);
  await expect(page.locator(".dock")).not.toHaveCSS("position", "sticky");
  await expect(page.getByRole("group", { name: "What to do next" }).getByRole("button", { name: "Another version" })).toBeVisible();
});

test("the look is kept for the whole app, and one that is not known is refused or ignored", async ({ request }) => {
  await drawnAs(request, "cards");
  await request.put("/api/storylook", { data: { chat: "sideways" } });
  const now = await json<{ storyLook: { chat: string } }>(await request.get("/api/state"));
  expect(["cards", "rows"]).toContain(now.storyLook.chat);
});

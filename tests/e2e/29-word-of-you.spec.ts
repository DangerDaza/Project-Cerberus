import { expect, test } from "@playwright/test";
import type { Person } from "../../src/shared/types.ts";
import { backToStory, composer, elseWord, finished, json, openElse, openStory, replies, say } from "./helpers.ts";

// Word of you: what the people in a scene could have heard of the player's
// character. Off until switched on in Settings. The stand-in narrator lets
// slip, word for word, what the first of them has heard.

const WINDOW = "Sam Calloway put a brick through the window of Hollin's corner shop.";
const HEARD = `Old Ferris has heard about you: ${WINDOW}`;

test.afterEach(async ({ request }) => {
  // Off again, so no other test meets it.
  await request.put("/api/word", { data: { on: false } });
});

test("a stranger two days on has heard what was done, until it is hushed up", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const card = { name: "Old Ferris", role: "cast", summary: "Sells hot chestnuts from a cart.", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" };
  const { person: ferris } = await json<{ person: Person }>(await request.post(`/api/worlds/${worldId}/people`, { data: card }));
  await say(page, `For all to see: ${WINDOW}`);
  await json(
    await request.post(`/api/worlds/${worldId}/stories/${storyId}/scene/end`, {
      data: { place: "The end of the row", storyTime: "2026-03-05T19:40", weather: "", castIds: [ferris.id] },
    }),
  );

  // Off: nobody lets on, and no page is listed.
  await page.reload();
  await expect(composer(page)).toBeEnabled();
  await say(page, "Sam nods to the man with the cart.");
  await expect(replies(page).last()).not.toContainText("has heard about you");
  await openElse(page, "Who is here");
  await expect(elseWord(page, "Word of you")).toHaveCount(0);

  await page.goto("/#/settings/word");
  const box = page.locator("[data-word] input[type=checkbox]");
  await expect(page.locator("[data-word]")).toContainText("No AI is asked anything more for this.");
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();

  // On: the narrator is told, and the page says the same.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "Sam buys a bag of chestnuts.");
  await expect(replies(page).last()).toContainText(HEARD);
  await openElse(page, "Word of you");
  const person = page.locator('[data-word-person="Old Ferris"]');
  await expect(person).toContainText("No story has shown them meeting Sam Calloway before this scene. They have heard:");
  await expect(person).toContainText(`${WINDOW} Talk of this part of the world.`);
  const about = page.locator('[data-word-part="about"]');
  await expect(about).toContainText("It is the talk of the part of the world it happened in.");
  await expect(about).toContainText("Known at first hand to Nine Coins.");

  // Hushed up, it is known only to those who were there.
  await about.getByRole("button", { name: "Hush it up" }).click();
  await expect(about).toContainText("Nothing Sam Calloway has done has got about yet.");
  await expect(page.locator('[data-word-part="quiet"]')).toContainText(WINDOW);
  await expect(person).toContainText("and nothing Sam Calloway has done has reached them.");
  await backToStory(page);
  await say(page, "Sam warms both hands on the bag.");
  await expect(replies(page).last()).not.toContainText("has heard about you");

  // And it can be let out again.
  await openElse(page, "Word of you");
  await page.getByRole("button", { name: "Let it get about" }).click();
  await expect(person).toContainText(WINDOW);
});

test("the page says so when it is switched off, and leads to the switch", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}/story/${storyId}/word`);
  await expect(page.locator('[data-page="word"]')).toContainText("The narrator is not told any of this now.");
  await expect(page.locator('[data-word-person="Nine Coins"]')).toContainText("They may well know Sam Calloway already.");
  await page.locator('[data-page="word"]').getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("[data-word]")).toBeInViewport();
});

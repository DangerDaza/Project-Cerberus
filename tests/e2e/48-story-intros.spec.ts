// A story opens with an intro off a SillyTavern card, with a lorebook set to it
// as it begins, and the lorebooks of a story can be changed later. All made up.

import { expect, test } from "@playwright/test";
import type { LoreView } from "../../src/shared/lore.ts";
import { ensureConnected, finished, json, newStreet, replies } from "./helpers.ts";

const CARD = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: { name: "Sarah", description: "Keeps the shop.", first_mes: 'Night, and {{char}} does not look up.\n\nThe morning was worse. "You are late, {{user}}."', alternate_greetings: ["The shop is dark when you try the door."] },
};
const file = (name: string, v: unknown) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(v)) });
const book = (name: string) => file(`${name}.json`, { entries: { "0": { uid: 0, key: ["bell"], content: "The bell has no clapper.", comment: "The bell" } } });

test("a story opens with a card's intro word for word, with its own lorebook on", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await newStreet(request);
  await page.goto(`/#/world/${world.id}`);
  await page.getByRole("button", { name: /Start the first story|New story/ }).click();
  const form = page.getByRole("dialog", { name: "A new story" });
  await form.getByLabel("Title").fill("The shop");

  // The card's intros come in, and the first is picked. Its own character is ticked as there.
  await form.getByLabel("A character card or text file with intros").setInputFiles(file("Sarah.json", CARD));
  await expect(form.locator("[data-intros-said]")).toContainText("2 intros came in.");
  await expect(form.getByRole("radio", { name: "Sarah, intro 1" })).toBeChecked();
  await expect(form.getByRole("radio", { name: "Word for word" })).toBeChecked();
  await expect(form.locator("[data-intro-pick]")).toContainText("You are late, Sam Calloway.");
  await expect(form.getByLabel("How it opens")).toHaveCount(0);
  await expect(form.locator("label.pick", { hasText: /^Sarah$/ }).getByRole("checkbox")).toBeChecked();

  // A lorebook brought in here is ticked for this story.
  await form.getByLabel("A lorebook file for this story").setInputFiles(book("Harrow Street"));
  await expect(form.getByRole("checkbox", { name: /Harrow Street/ })).toBeChecked();
  await form.getByRole("button", { name: "Begin" }).click();

  await finished(page);
  await expect(replies(page)).toHaveCount(1);
  await expect(replies(page).first()).toContainText("Night, and Sarah does not look up.");
  await expect(replies(page).first()).toContainText("You are late, Sam Calloway.");
  await expect(replies(page).first()).toContainText("Version 1 of 2");
  const storyId = Number(/story\/(\d+)/.exec(page.url())![1]);
  // Nobody is asked for a time: the intro's first paragraph names the hour, and the clock starts there.
  const told = await json<{ scene: { storyTime: string } }>(await request.get(`/api/worlds/${world.id}/stories/${storyId}`));
  expect(told.scene.storyTime).toMatch(/T21:00/);
  const lore = async () => json<LoreView>(await request.get(`/api/worlds/${world.id}/lore`));
  expect((await lore()).books.map((b) => b.links)).toEqual([[{ kind: "story", id: storyId }]]);

  // Later, from the list of stories: untick it, and it is this story's no longer.
  await page.goto(`/#/world/${world.id}`);
  await page.getByRole("button", { name: "Lorebooks for The shop" }).click();
  const books = page.getByRole("dialog", { name: "Lorebooks for The shop" });
  const box = books.getByRole("checkbox", { name: /Harrow Street/ });
  await expect(box).toBeChecked();
  await expect(books.getByRole("button", { name: "Save" })).toBeDisabled();
  await box.uncheck();
  // Leaving half-way asks first.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep writing" }).click();
  await books.getByRole("button", { name: "Save" }).click();
  await expect(books).toHaveCount(0);
  expect((await lore()).books[0]!.links).toEqual([]);
});

test("the world's intros can be written, changed and deleted", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await newStreet(request);
  await page.goto(`/#/world/${world.id}`);
  await page.getByRole("button", { name: "Write an intro" }).click();
  const form = page.getByRole("dialog", { name: "A new intro" });
  await form.getByRole("textbox", { name: /^Name/ }).fill("The pier");
  await form.getByLabel("The intro").fill("Rain on the pier.");
  await form.getByRole("button", { name: "Save" }).click();
  await page.getByText("Story intros (1)").click();
  await page.getByRole("button", { name: /The pier/ }).click();
  await page.getByRole("dialog", { name: "The pier" }).getByRole("button", { name: "Delete this intro" }).click();
  await page.getByRole("dialog", { name: "Delete The pier?" }).getByRole("button", { name: "Delete the intro" }).click();
  await expect(page.getByText("Story intros (")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A wrong file is named for what it is.
  await page.getByLabel("A character card or text file with intros").setInputFiles(book("Harrow Street"));
  await expect(page.getByRole("alert")).toContainText("That file is a lorebook");
});

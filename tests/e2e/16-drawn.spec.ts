import { expect, test } from "@playwright/test";
import { openStory, replies } from "./helpers.ts";

// Something written inside the story (a message, a letter, a sign) is drawn
// by the page from a plain mark in the reply. The narrator writes no markup.

test("a message, a letter and a sign in a reply are each set apart, with a few words that say what they are", async ({ page, request }) => {
  await openStory(page, request);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Edit the text" })
    .fill(
      [
        "The phone buzzes on the table.",
        "[text from Nine Coins]\nRunning late. Start without me.",
        "[letter from Hanne Lund]\nPiet,\nThe keys are under the blue pot.\nHanne",
        "[sign]\nNo entry <b>after</b> dark",
        '[Nine Coins] "Did you get it?"',
      ].join("\n\n"),
    );
  await page.getByRole("button", { name: "Save" }).click();

  const reply = replies(page).first();
  const drawn = reply.locator(".beat-drawn");
  await expect(drawn).toHaveCount(3);

  const message = reply.locator('[data-drawn="text"]');
  await expect(message.locator(".drawn-label")).toHaveText("Message from Nine Coins");
  await expect(message.locator(".drawn-words")).toHaveText("Running late. Start without me.");
  // The mark itself is never shown.
  await expect(reply).not.toContainText("[text from");

  // A letter keeps its lines.
  const letter = reply.locator('[data-drawn="letter"]');
  await expect(letter.locator(".drawn-label")).toHaveText("Letter from Hanne Lund");
  expect((await letter.locator(".drawn-words").innerText()).split("\n")).toEqual(["Piet,", "The keys are under the blue pot.", "Hanne"]);

  // What is written is shown as words, never run as markup.
  const sign = reply.locator('[data-drawn="sign"]');
  await expect(sign.locator(".drawn-label")).toHaveText("A sign");
  await expect(sign.locator(".drawn-words b")).toHaveCount(0);
  await expect(sign.locator(".drawn-words")).toContainText("<b>after</b>");

  // Nobody is taken for a speaker because of it, and speech after it is still speech.
  await expect(reply.locator(".speech-name")).toHaveText(["Nine Coins"]);
  await expect(reply.getByRole("button", { name: /New face/ })).toHaveCount(0);

  // No wider than the column on a phone.
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

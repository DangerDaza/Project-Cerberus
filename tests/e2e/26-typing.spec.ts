// A letter typed on the line must not cost more in a long story than in a new one.
// The story page listens to every key (Tab is "everything else", a letter typed at
// nothing goes to the line), and it used to ask the whole page whether a dialog was
// open before it looked at which key it was. In a story of a thousand replies shown
// in full, that question alone took longer than everything else a letter does.

import { expect, test, type Page } from "@playwright/test";
import { composer, openStory } from "./helpers.ts";

const asked = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { askedForDialog: number }).askedForDialog);

test("a letter typed on the line never searches the page for an open dialog, and Tab and typing at nothing still work", async ({ page, request }) => {
  await page.addInitScript(() => {
    const real = Document.prototype.querySelector;
    const w = window as unknown as { askedForDialog: number };
    w.askedForDialog = 0;
    Document.prototype.querySelector = function (this: Document, selector: string) {
      if (selector === "dialog[open]") w.askedForDialog++;
      return real.call(this, selector);
    } as typeof real;
  });
  await openStory(page, request);

  // Letters, and the keys that go with writing, on the line: the page is never searched.
  await composer(page).focus();
  await page.keyboard.type("Sam waits by the door.");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+Tab");
  await expect(composer(page)).toHaveValue("Sam waits by the door");
  expect(await asked(page)).toBe(0);

  // A letter typed at nothing still lands on the line, and for that the question is asked.
  await composer(page).fill("");
  await composer(page).blur();
  await page.keyboard.type("Hi");
  await expect(composer(page)).toHaveValue("Hi");
  expect(await asked(page)).toBe(1);

  // Tab from the line is still everything else.
  await page.keyboard.press("Tab");
  await expect(page.locator(".atlas")).toBeVisible();
  expect(await asked(page)).toBe(2);
});

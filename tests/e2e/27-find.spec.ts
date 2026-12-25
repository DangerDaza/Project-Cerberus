// Find in the story: after weeks of play, the line you want is a long way up.
// The page lists every line that has the words typed, and pressing one opens
// the story at that line with the words marked in it.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { NEWEST, SPARE } from "../../src/web/play/earlier.ts";
import { composer, elseList, ensureConnected, json, newStory, replies } from "./helpers.ts";

/**
 * A story played by the server alone, long enough for its start to be held back when it opens.
 * One early line of the player's is about a ferry, and the reply to it is rewritten by hand so
 * that someone speaks of it too, with emphasis in the middle of the words.
 */
async function storyWithAFerry(request: APIRequestContext, turns: number): Promise<{ url: string; api: string; lines: number }> {
  await ensureConnected(request);
  const story = await newStory(request);
  const api = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const settled = async (): Promise<void> => {
    await expect.poll(async () => (await json<{ live: unknown }>(await request.get(`${api}/live`))).live, { timeout: 15_000, intervals: [5] }).toBeNull();
  };
  await settled();
  for (let turn = 1; turn <= turns; turn++) {
    const text = turn === 2 ? "Sam asks the ferryman when the last ferry leaves." : `Sam says line ${turn} of a long evening.`;
    await json(await request.post(`${api}/send`, { data: { text, note: turn === 2 ? "keep the lighthouse out of it" : "" } }));
    await settled();
    if (turn === 2) {
      const state = await json<PlayState>(await request.get(api));
      await json(
        await request.put(`${api}/messages/${state.lastNarratorId}`, {
          data: { text: 'The quay is empty.\n\n[Nine Coins] "The *last* ferry\nleft an hour ago. You can’t swim it."' },
        }),
      );
    }
  }
  const lines = (await json<PlayState>(await request.get(api))).messages.length;
  return { url: story.url, api, lines };
}

const box = (page: Page) => page.getByRole("searchbox", { name: "Find" });
const found = (page: Page) => page.locator(".found-lines .list-row");
/** Words on the story's own page. The list of lines found shows the same words, so they are looked for inside the story only. */
const inStory = (page: Page, words: string) => page.locator(".story").getByText(words);
const jump = (page: Page) => page.getByRole("button", { name: "Jump to the newest words" });
/** The words the browser has been asked to mark in the story, as they stand on the page. */
const marked = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const painted = CSS.highlights.get("found");
    return painted ? [...painted].map((range) => (range as Range).toString()) : [];
  });
/** How far down the window the first marked words stand, as a share of its height. */
const markedAt = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const first = [...CSS.highlights.get("found")!][0] as Range;
    const story = document.querySelector(".story")!.getBoundingClientRect();
    return (first.getBoundingClientRect().top - story.top) / story.height;
  });

test("words typed on Find in the story list every line that has them, and pressing one opens the story there with the words marked", async ({ page, request }) => {
  test.setTimeout(180_000);
  const { url, lines } = await storyWithAFerry(request, 60);
  expect(lines).toBeGreaterThanOrEqual(NEWEST + SPARE);

  await page.goto(url);
  await expect(composer(page)).toBeVisible();
  // The ferry is in the part of the story that is not drawn when it opens.
  await expect(page.locator(".earlier")).toBeVisible();
  await expect(page.getByText("Sam asks the ferryman when the last ferry leaves.")).toHaveCount(0);

  await composer(page).focus();
  await page.keyboard.press("Tab");
  await elseList(page).getByRole("link", { name: "Find in the story" }).click();
  await expect(page.getByRole("heading", { name: "Find in the story" })).toBeVisible();
  await expect(box(page)).toBeFocused();

  // One letter is too little to look for.
  await page.keyboard.type("f");
  await expect(page.getByText("Type at least 2 letters.")).toBeVisible();
  await expect(found(page)).toHaveCount(0);

  // Capitals do not matter. Two lines have it: the reply, and the line of yours before it.
  await page.keyboard.type("ERRY");
  await expect(page.getByText("2 lines have it.")).toBeVisible();
  await expect(found(page)).toHaveCount(2);
  await expect(found(page).nth(0)).toContainText("The last ferry left an hour ago.");
  await expect(found(page).nth(0)).toContainText(/Nine Coins, scene 1, 58 replies back$/);
  await expect(found(page).nth(0).locator("mark")).toHaveText("ferry");
  await expect(found(page).nth(1)).toContainText("Sam asks the ferryman when the last ferry leaves.");
  await expect(found(page).nth(1)).toContainText(/Sam Calloway \(you\), scene 1, 58 replies back, 2 times in this line$/);

  // A private note to the narrator is not part of the story, and neither is a name over someone's words.
  await box(page).fill("lighthouse");
  await expect(page.getByText("No line of this story has that.")).toBeVisible();
  await box(page).fill("Nine Coins");
  await expect(page.getByText("No line of this story has that.")).toBeVisible();

  // What the stand-in narrator says every time is in every reply. The list says how many and stops at a hundred... here there are fewer.
  await box(page).fill("stand-in narrator");
  await expect(page.locator(".found-count")).toHaveText(/^\d+ lines have it\./);
  expect(await found(page).count()).toBeGreaterThan(50);

  // A few words in a row, typed plainly: found across the emphasis, the line break and the curled apostrophe.
  await box(page).fill("the last ferry left");
  await expect(page.getByText("One line has it.")).toBeVisible();
  await box(page).fill("can't swim");
  await expect(found(page)).toHaveCount(1);
  await expect(found(page).first().locator("mark")).toHaveText("can’t swim");

  // Pressing the line opens the story at it: the words are marked, a third of the way down the window.
  await box(page).fill("the last ferry left");
  await expect(found(page)).toHaveCount(1);
  await found(page).first().click();
  await expect(page).toHaveURL(new RegExp(`${url.replace(/[/#]/g, "\\$&")}$`));
  await expect(inStory(page, "left an hour ago. You can’t swim it.")).toBeInViewport();
  expect(await marked(page)).toEqual(["The last ferry\nleft"]);
  const share = await markedAt(page);
  expect(share).toBeGreaterThan(0.2);
  expect(share).toBeLessThan(0.45);
  // The page has let go of the newest words, and offers the way back to them.
  await expect(replies(page).last()).not.toBeInViewport();
  await expect(jump(page)).toBeVisible();

  // Tab goes back to the list as it was left, and Esc back to the line.
  await page.keyboard.press("Tab");
  await expect(box(page)).toHaveValue("the last ferry left");
  await expect(found(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Find in the story" })).toBeVisible();
  await box(page).blur();
  await page.keyboard.press("Escape");
  await expect(inStory(page, "left an hour ago. You can’t swim it.")).toBeInViewport();
  expect(await marked(page)).toEqual(["The last ferry\nleft"]);

  // The jump takes the reader back to the newest words, and the mark is gone.
  await jump(page).click();
  await expect(replies(page).last()).toBeInViewport();
  expect(await marked(page)).toEqual([]);

  // Looked for again, both places in your own line are marked. Writing a line lets go of it: the story is at its newest words.
  await page.keyboard.press("Tab");
  await box(page).fill("ferry");
  await found(page).nth(1).click();
  await expect(inStory(page, "Sam asks the ferryman when the last ferry leaves.")).toBeInViewport();
  expect(await marked(page)).toEqual(["ferry", "ferry"]);
  await composer(page).fill("Sam lets it go.");
  await composer(page).press("Enter");
  await expect(inStory(page, "Sam lets it go.")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Another version" })).toBeVisible({ timeout: 20_000 });
  expect(await marked(page)).toEqual([]);
  await expect(replies(page).last()).toBeInViewport();
});

test("on a phone the list fits, and a line found opens in the window", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const { url } = await storyWithAFerry(request, 6);
  await page.goto(`${url}/find`);
  await box(page).fill("ferry");
  await expect(found(page)).toHaveCount(2);
  const sideways = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);

  await found(page).first().click();
  await expect(inStory(page, "left an hour ago. You can’t swim it.")).toBeInViewport();
  expect(await marked(page)).toEqual(["ferry"]);
  expect(await sideways()).toBeLessThanOrEqual(0);

  // Another page, and the line looked for is let go: the story opens at its newest words again.
  await page.getByRole("link", { name: "Everything else" }).click();
  await elseList(page).getByRole("link", { name: /^Who is here/ }).click();
  await page.getByRole("link", { name: "The story", exact: true }).click();
  await expect(composer(page)).toBeInViewport();
  expect(await marked(page)).toEqual([]);
});

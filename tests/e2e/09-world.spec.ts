import { expect, test, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import type { ChangesPage, WorldMoves } from "../../src/shared/world.ts";
import { chapter, backToStory, elseWord, finished, json, openElse, openStory, replies, say, told, who, yesTakeAway } from "./helpers.ts";

// The world beyond the scene: plots that move by the story's clock, big
// changes that ask when a scene ends, the dated list of what has happened,
// and a second story the app plays that nobody may read until it is opened.
// The stand-in narrator writes "Word reaches you: X" for each new line of
// news it is handed, so a test can see what arrived.
// The story's screen says something about the world only while a big change
// waits for an answer: one line over the line you write on. The rest is on the
// page "Big changes", and a world's own pages are links, not tabs.

const changesLink = (page: Page) => page.locator("[data-changes-link]");
const tab = (page: Page, name: string) => page.locator(".frame-index").getByRole("link", { name, exact: true });

/** From the story: end the scene on the page "Who is here", and come back to the story. */
async function endScene(page: Page, n: number): Promise<void> {
  await openElse(page, "Who is here");
  await who(page).getByRole("button", { name: "End the scene" }).click();
  await page.getByRole("button", { name: `Begin scene ${n}` }).click();
  await expect(who(page).getByRole("heading", { name: `Scene ${n}` })).toBeVisible();
  await backToStory(page);
  await expect(page.getByRole("separator", { name: `Scene ${n}` })).toBeVisible();
}

test("a plot moves by the story's clock, and its big step asks when the scene ends", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const SHUT = "Hollin's corner shop has shut for good and its windows are boarded.";
  const MENDED = "Hollin's corner shop has shut for a week while the roof is mended.";

  // Written on the world's page.
  await page.goto(`/#/world/${worldId}`);
  await chapter(page, "Plots");
  // Each of a world's pages has an address of its own, and the list says which one is open.
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/plots$`));
  await expect(tab(page, "Plots")).toHaveAttribute("aria-current", "page");
  await expect(page.locator('[data-moves="plots"]')).toContainText("No plots yet");
  await page.getByRole("button", { name: "Add a plot" }).click();
  const form = page.getByRole("dialog", { name: "A new plot" });
  await form.getByRole("textbox", { name: "Name" }).fill("The shop changes hands");
  await form.getByRole("textbox", { name: "Who is behind it" }).fill("Dawn Reyes");
  await form.getByRole("combobox", { name: "Where it mostly happens" }).fill("Hollin's corner shop");
  await form.getByRole("textbox", { name: "What they want" }).fill("to buy the shop before anyone hears it is for sale");
  // No date is asked for: it starts where the world stands.
  await expect(form.locator("input[type=datetime-local]")).toHaveCount(0);
  await form.getByRole("textbox", { name: "What changes" }).fill(SHUT);
  await form.getByRole("checkbox", { name: "A big change, which asks before it is so" }).check();
  await form.getByRole("button", { name: "Save" }).click();
  const card = page.locator("[data-plot]");
  await expect(card).toContainText("The shop changes hands");
  await expect(card).toContainText("Moving");
  await expect(card).toContainText("0 of 1 steps");
  await expect(card.locator('[data-step="due"]')).toContainText("Due Wednesday 4 March 2026");

  // Nothing breaks into the scene.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "Sam puts the kettle on.");
  await expect(replies(page).last()).not.toContainText("Word reaches you");
  await expect(changesLink(page)).toHaveCount(0);

  // Time passes because the story says so, and nothing else is needed for it.
  await say(page, "It is 21:00, 2 days on.");
  await expect.poll(async () => (await json<{ scene: { storyTime: string } }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).scene.storyTime).toBe("2026-03-05T21:00");

  // The scene ends, and the change asks: one line in the story, and a note beside "Big changes".
  await endScene(page, 2);
  await expect(changesLink(page)).toHaveText("One big change in the world is waiting for your answer.");
  await changesLink(page).click();
  await expect(elseWord(page, "Big changes")).toHaveAccessibleName(/1 big change is waiting for your answer$/);
  const ask = page.locator("[data-change]");
  await expect(ask).toContainText(SHUT);
  await expect(ask).toContainText("The shop changes hands");
  await expect(ask).toContainText("Dawn Reyes");
  await expect(ask).toContainText("How your character would hear");
  for (const name of ["Let it happen", "Change it", "Not now", "Never"]) await expect(ask.getByRole("button", { name })).toBeVisible();

  // Change it: what is written instead becomes what happened.
  await ask.getByRole("button", { name: "Change it" }).click();
  const rewrite = page.getByRole("dialog", { name: "Change what happens" });
  await rewrite.getByRole("textbox", { name: "What happens instead" }).fill(MENDED);
  await rewrite.getByRole("button", { name: "Make it so" }).click();
  await expect(page.locator('[data-changes="waiting"]')).toContainText("Nothing big is waiting");
  await expect(page.locator("[data-answered]")).toContainText(MENDED);
  await expect(page.locator("[data-answered]")).toContainText("You changed it");
  await expect(page.locator("[data-answered]")).toContainText(`Asked as: ${SHUT}`);
  await expect(elseWord(page, "Big changes")).toHaveAccessibleName("Big changes");

  // It reaches the story as news, and is on the world's record.
  await backToStory(page);
  await expect(changesLink(page)).toHaveCount(0);
  await say(page, "Sam goes out for milk.");
  await expect(replies(page).last()).toContainText(`Word reaches you: ${MENDED}`);
  await page.goto(`/#/world/${worldId}`);
  await chapter(page, "What has happened");
  const line = page.locator("[data-happening]");
  await expect(line).toContainText(MENDED);
  await expect(line).toContainText("A plot moved");
  await expect(line).toContainText("A big change");
  await chapter(page, "Plots");
  await expect(page.locator("[data-plot]")).toContainText("Played out");
});

test("what is written by hand reaches a story only when it would have, and far-off news never comes", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const FAR = "Old Tobias Wren died in his sleep.";
  const NEAR = "The baker has moved into the empty unit beside Hollin's corner shop.";

  // A place in another part of the world.
  await page.goto(`/#/world/${worldId}`);
  await chapter(page, "Places");
  await page.getByRole("button", { name: "Add a place" }).click();
  const place = page.getByRole("dialog", { name: "A new place" });
  await place.getByRole("textbox", { name: "Name" }).fill("Kyoto");
  await place.getByRole("combobox", { name: "The part of the world it is in" }).fill("Japan");
  await place.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".list-row").filter({ hasText: "Kyoto" })).toContainText("in Japan");

  async function add(what: string, who: string, where: string): Promise<void> {
    await page.getByRole("button", { name: "Add something by hand" }).click();
    const form = page.getByRole("dialog", { name: "Something that happened" });
    await form.getByRole("textbox", { name: "What changed" }).fill(what);
    await form.getByRole("textbox", { name: /^Who Who it happened to/ }).fill(who);
    await form.getByRole("combobox", { name: "Where" }).fill(where);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("[data-happening]").filter({ hasText: what })).toContainText("Written by hand");
  }
  await chapter(page, "What has happened");
  await add(FAR, "Tobias Wren", "Kyoto");
  await add(NEAR, "The baker", "Hollin's corner shop");

  // Close by, it is the talk of the place. From the other side of the world, about a stranger, nothing.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "Sam goes out for milk.");
  await expect(replies(page).last()).toContainText(`Word reaches you: ${NEAR}`);
  await expect(replies(page).last()).not.toContainText("Tobias");
  await openElse(page, "Big changes");
  const moved = page.locator('[data-changes="moved"]');
  await expect(moved).toContainText(NEAR);
  await expect(moved).toContainText("The story has told it");
  await expect(moved).not.toContainText("Tobias");
  const view = await json<ChangesPage>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/changes`));
  expect(view.waiting).toEqual([]);

  // Taken off the record, it is gone.
  await page.goto(`/#/world/${worldId}`);
  await chapter(page, "What has happened");
  await page.locator("[data-happening]").filter({ hasText: FAR }).getByRole("button", { name: "Change" }).click();
  await page.getByRole("dialog", { name: "Change what happened" }).getByRole("button", { name: "Take it off the record" }).click();
  await yesTakeAway(page);
  await expect(page.locator("[data-happening]")).toHaveCount(1);
});

test("the app plays a second story that nobody can read until it is opened", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);

  await page.goto(`/#/settings/pretend`);
  await expect(page.locator("[data-pretend-job]")).toContainText("The pretend player is the same AI and model as the narrator");

  await page.goto(`/#/world/${worldId}`);
  const section = page.locator('[data-moves="second"]');
  await section.getByRole("button", { name: "Start one" }).click();
  const form = page.getByRole("dialog", { name: "A story the app plays" });
  await form.getByRole("combobox", { name: "Who the app plays" }).selectOption({ label: "Callum Reyes" });
  await told(form, "How it plays", "liar").check();
  await form.getByRole("textbox", { name: "What that person wants" }).fill("to get his deposit back from the landlord");
  await form.getByRole("textbox", { name: /Where its scenes happen/ }).fill("The end of the row\nHollin's corner shop");
  await form.getByRole("spinbutton", { name: /Messages the pretend player writes/ }).fill("2");
  await form.getByRole("button", { name: "Start it, sealed" }).click();
  await expect(section.locator('[data-second="running"]')).toContainText("A story is running that nobody may read yet.");
  await expect(section.locator('[data-second="running"]')).toContainText("It keeps pace with A quiet night.");

  // It is not among the stories, and its address does not exist.
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  expect(world.stories.map((s) => s.id)).toEqual([storyId]);
  expect((await request.get(`/api/worlds/${worldId}/stories/${storyId + 1}`)).status()).toBe(404);
  await expect(page.locator("a.list-row")).toHaveCount(1);

  // It plays a scene when a scene of yours ends.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "Sam puts the kettle on.");
  await endScene(page, 2);
  await expect
    .poll(async () => {
      const moves = await json<WorldMoves>(await request.get(`/api/worlds/${worldId}/moves`));
      return moves.second && !moves.second.playing ? moves.second.replies : 0;
    })
    .toBeGreaterThanOrEqual(2);
  const mine = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  expect(mine.messages.some((m) => m.text.includes("deposit"))).toBe(false);

  // Opened, it is a story like any other.
  await page.goto(`/#/world/${worldId}`);
  await section.getByRole("button", { name: "Open everything" }).click();
  await page.getByRole("dialog", { name: "Open everything?" }).getByRole("button", { name: "Open it" }).click();
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/story/${storyId + 1}$`));
  await expect(page.locator(".msg-player-text").first()).toBeVisible();
  const after = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  expect(after.stories.map((s) => s.id).sort()).toEqual([storyId, storyId + 1]);
});

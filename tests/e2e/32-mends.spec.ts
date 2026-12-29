import { expect, test, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { closeOver, composer, finished, json, openStory, say, openPerson } from "./helpers.ts";

// What people carry, who stands with whom in a fight, ending a scene from the
// story screen, and a new world that says what it is missing.

async function ruleBook(request: Parameters<typeof openStory>[1], worldId: string): Promise<void> {
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full", narratorAsks: true } }));
}

const under = (page: Page, word: string) => page.locator(".next").getByRole("button", { name: word, exact: true });

test("belongings are written down, change in the story, and are asked about when the narrator says so", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await ruleBook(request, worldId);
  const story = page.url();
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await page.locator('[data-goods-of="Sam Calloway"]').click();
  const list = page.getByRole("dialog", { name: "Sam Calloway's belongings" });
  await list.getByRole("textbox").fill("Rope\n2 torches\n10 GP");
  await list.getByRole("button", { name: "Save" }).click();
  await expect(list).toHaveCount(0);

  await page.goto(story);
  await under(page, "Belongings").click();
  const panel = page.getByRole("form", { name: "Belongings" });
  await expect(panel.locator("[data-goods-coins]")).toHaveText("Sam Calloway has 10 GP.");
  await panel.getByLabel(/What changes hands/).fill("3 GP");
  await panel.getByRole("button", { name: "They give or use it" }).click();
  await expect(panel).toHaveCount(0);
  await under(page, "Belongings").click();
  await expect(panel.locator("[data-goods-coins]")).toHaveText("Sam Calloway has 7 GP.");
  await panel.locator('[data-thing="torches"]').getByRole("button").click();
  await expect(panel.locator('[data-thing="torches"]')).not.toContainText("2");
  await closeOver(page);

  await say(page, "This changes hands: Sam Calloway gets a silver key.");
  await finished(page);
  await expect(page.locator(".transcript, main").first()).not.toContainText("<gets");
  const ask = page.locator("[data-goods-ask]");
  await expect(ask).toContainText("Does Sam Calloway have this now?");
  await expect(ask).toContainText("silver key");
  await ask.getByRole("button", { name: "Yes, write it down" }).click();
  await expect(ask).toHaveCount(0);
  await under(page, "Belongings").click();
  await expect(panel.locator('[data-thing="silver key"]')).toBeVisible();
});

test("someone in a fight can be put on your side, and your Hit Points are always in sight", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await ruleBook(request, worldId);
  await page.reload();
  await expect(page.locator("[data-own-hp]")).toContainText("Hit Points");
  await under(page, "Fight").click();
  // Sarah has no class: she stands by until she is ticked and her side is said.
  const sarah = page.locator(`[data-fight-setup="Sarah"]`);
  await sarah.getByRole("checkbox").first().check();
  await sarah.getByRole("combobox").first().selectOption({ label: "Against you" });
  await page.getByRole("button", { name: "Roll Initiative" }).click();
  await page.getByRole("link", { name: "The story", exact: true }).click();
  await under(page, "Fight").click();
  await page.getByRole("button", { name: /Now with you/ }).first().click();
  await expect(page.locator(".book-line").last()).toContainText("fights beside the player's character from here on.");
});

test("a scene is ended from the story, and that is offered on another day and not for going somewhere", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await expect(page.locator("[data-scene-moved]")).toHaveCount(0);
  const { scene } = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const move = async (storyTime: string): Promise<void> => {
    await json(await request.put(`/api/worlds/${worldId}/stories/${storyId}/scene`, { data: { place: "Hollin's corner shop", storyTime, weather: scene.weather } }));
    await page.reload();
    await expect(composer(page)).toBeVisible();
  };
  const offer = page.locator("[data-scene-moved]");
  await move(scene.storyTime);
  await expect(offer).toHaveCount(0);
  await move("2026-03-04T07:30");
  await expect(offer).toContainText("it is now Wednesday 4 March 2026");
  await offer.getByRole("button", { name: "Not yet" }).click();
  await expect(offer).toHaveCount(0);
  await under(page, "End the scene").click();
  await expect(page.getByRole("dialog")).toContainText(/scene/i);
  await page.keyboard.press("Escape");
  await expect(composer(page)).toBeVisible();
});

test("a new world is offered the rule book, and an empty one points to what it lacks", async ({ page, request }) => {
  await page.goto("/#/worlds");
  await page.getByRole("button", { name: /new world/i }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Name", { exact: true }).fill("Harrow");
  await form.getByLabel(/What is this world/).fill("A salt town on a drowned coast.");
  await form.locator("[data-new-world-mode]").selectOption("full");
  await form.getByRole("button", { name: /make|create/i }).first().click();
  await expect(page.locator("[data-empty-world]")).toContainText("Nobody lives here yet");
  const id = /world\/([^/]+)/.exec(page.url())![1]!;
  const view = await json<{ setting: { mode: string } }>(await request.get(`/api/worlds/${id}/rulebook`));
  expect(view.setting.mode).toBe("full");
  await page.locator("[data-empty-world]").getByRole("link", { name: "Have some suggested" }).click();
  await expect(page.getByText("A salt town on a drowned coast.").first()).toBeVisible();
  expect((await json<WorldDetail>(await request.get(`/api/worlds/${id}`))).people).toHaveLength(0);
});

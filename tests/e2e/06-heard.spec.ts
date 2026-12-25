import { expect, test, type APIRequestContext } from "@playwright/test";
import type { HeardLine } from "../../src/shared/rules.ts";
import type { PlayState, PromptView, WorldDetail } from "../../src/shared/types.ts";
import { json, openElse, openStory, say } from "./helpers.ts";

// What people are saying, and what your character has heard. The stand-in
// reads "NAME passes on what she heard." as NAME telling the talk she was
// handed for that reply, and "NAME says that X." as a note that rests on
// NAME's word.

const TOLD = "Nine Coins says that the hives on the green were poisoned in the night.";

async function lastPrompt(request: APIRequestContext, worldId: string, storyId: number): Promise<string> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = await json<PromptView>(
    await request.get(`/api/worlds/${worldId}/stories/${storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`),
  );
  return view.messages.at(-1)!.parts.map((p) => p.text).join("\n");
}

test("write a rumour, hear it in the story, and read the one who told it", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);

  // Written on the world's page: what is said, what is really so, who has heard it.
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "What people are saying" }).click();
  await expect(page.getByText("Nothing is going round yet.")).toBeVisible();
  await page.getByRole("button", { name: "Add a rumour" }).click();
  const dialog = page.getByRole("dialog", { name: "A new rumour" });
  await dialog.getByLabel("What it is about").fill("what happened to the hives on the green");
  await dialog.getByLabel("How it is told").fill("The hives on the green were poisoned in the night");
  await dialog.getByLabel("What is really so").fill("WREN they died of damp");
  await dialog.getByRole("checkbox", { name: "Nine Coins" }).check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  const card = page.locator(".rumour");
  await expect(card).toContainText("what happened to the hives on the green");
  await expect(card).toContainText("What is really so: WREN they died of damp");
  await expect(card).toContainText("Heard by Nine Coins");
  await expect(card).toContainText("Not so");

  // The narrator is told what she has heard, and never whether it is so.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await say(page, "I put the kettle on.");
  const told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("<heard>\n- Nine Coins has heard this and takes it for true: The hives on the green were poisoned in the night. Nine Coins could not say who first told it.\n</heard>");
  expect(told).not.toContain("WREN");

  // She says it. It is kept as her word, under her name.
  await say(page, `Nine Coins passes on what she heard. ${TOLD}`);
  await openElse(page, "What you have heard");
  await expect(page.getByRole("heading", { name: "What you have heard" })).toBeVisible();
  const line = page.locator("[data-heard]", { hasText: TOLD });
  await expect(page.locator('[data-speaker="Nine Coins"]')).toContainText(TOLD);
  await expect(line).toContainText("Scene 1");
  // Under her name it leads with what she said, without saying again that she said it.
  // The words it was read from were the player's line and not her own, so they follow as the source.
  await expect(line.locator("[data-said]")).toHaveText("The hives on the green were poisoned in the night.");
  await expect(line.locator(".fact-quote")).toHaveText(TOLD);

  // One read of her, by a die nobody sees. She believes it, so it can never read as holding back.
  await line.getByRole("button", { name: "Read Nine Coins" }).click();
  await expect(line.locator(".badge")).toHaveText(/^(Seems to believe it|Could not be read)$/);
  await expect(line.getByRole("button", { name: "Read Nine Coins" })).toHaveCount(0);
  const heard = await json<{ heard: HeardLine[] }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/heard`));
  expect(heard.heard).toMatchObject([{ text: TOLD, canRead: false }]);
  expect(JSON.stringify(heard)).not.toContain("WREN");
  // A second look is refused.
  const again = await request.post(`/api/worlds/${worldId}/stories/${storyId}/heard/${heard.heard[0]!.factId}/insight`);
  expect(again.status()).toBe(400);

  // The world's page shows that it reached your character, from whom, and in which words.
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "What people are saying" }).click();
  await expect(page.locator(".rumour")).toContainText("Your character heard it from Nine Coins in A quiet night: “Nine Coins passes on what she heard.”");
});

test("a person is read as they speak: once the scene has moved on, the moment has passed", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await say(page, "Nine Coins says that the bus was late again.");
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const nine = world.people.find((p) => p.name === "Nine Coins")!.id;
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/scene/end`, { data: { place: "The street", storyTime: "2026-03-04T08:00", weather: "", castIds: [nine] } }));
  await page.goto(`/#/world/${worldId}/story/${storyId}/heard`);
  const line = page.locator("[data-heard]", { hasText: "the bus was late again" });
  await expect(line).toContainText("The moment to read them has passed.");
  await expect(line.getByRole("button", { name: /^Read/ })).toHaveCount(0);
});

test("change a rumour and take it away", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(
    await request.post(`/api/worlds/${worldId}/rumours`, {
      data: { about: "who bought the mill", text: "The mill has been sold to a stranger", truth: "", sourceId: id("Walter Brask"), sourceKnows: false, holderIds: [id("Dawn Reyes")] },
    }),
  );
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "What people are saying" }).click();
  const card = page.locator(".rumour");
  await expect(card).toContainText("Started by Walter Brask");
  await expect(card).toContainText("The first telling is simply true.");
  await expect(card).toContainText("Heard by Walter Brask, Dawn Reyes (from Walter Brask)");

  await card.getByRole("button", { name: "Change" }).click();
  let dialog = page.getByRole("dialog", { name: "Change a rumour" });
  await dialog.getByLabel("How it is told").fill("The mill has been sold to a brewer");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("The mill has been sold to a brewer");

  await card.getByRole("button", { name: "Change" }).click();
  dialog = page.getByRole("dialog", { name: "Change a rumour" });
  await dialog.getByRole("button", { name: "Take it away" }).click();
  await expect(page.getByText("Nothing is going round yet.")).toBeVisible();
});

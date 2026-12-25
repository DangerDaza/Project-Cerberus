// Deleting a story, a person, a place and a whole world from the screen: each
// asks first and says how it comes back, and each can be put back as it was.

import { expect, test, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, json, openStory, say } from "./helpers.ts";

const dialog = (page: Page) => page.getByRole("dialog");
const deleted = (page: Page, what: "stories" | "people" | "places" | "worlds") => page.getByRole("region", { name: `Deleted ${what}` });

test("a story is given another title, deleted after a warning, and put back as it was", async ({ page, request }) => {
  const story = await openStory(page, request);
  await say(page, "Sam hangs his coat on the door.");

  await page.goto(`/#/world/${story.worldId}`);
  await page.getByRole("button", { name: "Rename or delete A quiet night" }).click();
  await dialog(page).getByLabel("Title").fill("A loud night");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: /A loud night/ })).toBeVisible();

  // Deleting asks first, says it is not destroyed, and the way out comes first.
  await page.getByRole("button", { name: "Rename or delete A loud night" }).click();
  await dialog(page).getByRole("button", { name: "Delete this story" }).click();
  await expect(dialog(page).getByRole("heading", { name: "Delete A loud night?" })).toBeVisible();
  await expect(dialog(page)).toContainText("It is not destroyed");
  await expect(dialog(page)).toContainText("Put it back");
  await dialog(page).getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("link", { name: /A loud night/ })).toBeVisible();
  await expect(deleted(page, "stories")).toHaveCount(0);

  await page.getByRole("button", { name: "Rename or delete A loud night" }).click();
  await dialog(page).getByRole("button", { name: "Delete this story" }).click();
  await dialog(page).getByRole("button", { name: "Delete the story" }).click();
  await expect(page.getByRole("link", { name: /A loud night/ })).toHaveCount(0);
  await expect(deleted(page, "stories")).toContainText("A loud night");

  // Its own address says what happened, and leads back to where it can be undone.
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await expect(page.getByRole("alert")).toContainText("That story was deleted");
  await page.getByRole("link", { name: "Open this story's world" }).click();

  await deleted(page, "stories").getByRole("button", { name: "Put A loud night back" }).click();
  await expect(deleted(page, "stories")).toHaveCount(0);
  await page.getByRole("link", { name: /A loud night/ }).click();
  await expect(page.locator(".msg-player-text").last()).toHaveText("Sam hangs his coat on the door.");
});

test("a person is deleted after a warning, leaves the scene, and comes back into it", async ({ page, request }) => {
  // Nothing on any page may trip over someone who is no longer there.
  const broken: string[] = [];
  page.on("pageerror", (e) => broken.push(e.message));
  const story = await openStory(page, request);
  const scene = async (): Promise<string[]> => {
    const state = await json<{ cast: { personId: number; present: boolean }[]; people: { id: number; name: string }[] }>(
      await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`),
    );
    return state.cast.filter((c) => c.present).map((c) => state.people.find((p) => p.id === c.personId)?.name ?? "?");
  };
  expect(await scene()).toContain("Nine Coins");

  await page.goto(`/#/world/${story.worldId}/people`);

  // The one you play in a story can't go: the refusal names the story, and they stay.
  await page.getByRole("button", { name: /^Sam Calloway/ }).click();
  await dialog(page).getByRole("button", { name: "Delete this person" }).click();
  await dialog(page).getByRole("button", { name: "Delete this person" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("A quiet night");
  await dialog(page).getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("button", { name: /^Sam Calloway/ })).toBeVisible();

  await page.getByRole("button", { name: /^Nine Coins/ }).click();
  await dialog(page).getByRole("button", { name: "Delete this person" }).click();
  await expect(dialog(page).getByRole("heading", { name: "Delete Nine Coins?" })).toBeVisible();
  await expect(dialog(page)).toContainText("They are not destroyed");
  await dialog(page).getByRole("button", { name: "Delete this person" }).click();
  await expect(page.getByRole("button", { name: /^Nine Coins/ })).toHaveCount(0);
  await expect(deleted(page, "people")).toContainText("Nine Coins");
  expect(await scene()).not.toContain("Nine Coins");

  // The story still opens and plays without them, and the world's other pages still open.
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}`);
  await say(page, "Sam sits down alone.");
  const pages = [
    ...["memory", "talk", "material", "happened", "plots"].map((section) => `/#/world/${story.worldId}/${section}`),
    ...["who", "memory", "quests", "heard", "heads"].map((section) => `/#/world/${story.worldId}/story/${story.storyId}/${section}`),
  ];
  for (const address of pages) {
    await page.goto(address);
    // Loaded afresh, so that what is looked at is this page and not the one before it.
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".loading"), address).toHaveCount(0);
    await expect(page.locator("main").first(), address).toBeVisible();
    await expect(page.getByRole("alert"), address).toHaveCount(0);
  }
  expect(broken).toEqual([]);

  await page.goto(`/#/world/${story.worldId}/people`);
  await deleted(page, "people").getByRole("button", { name: "Put Nine Coins back" }).click();
  await expect(page.getByRole("button", { name: /^Nine Coins/ })).toBeVisible();
  await expect(deleted(page, "people")).toHaveCount(0);
  expect(await scene()).toContain("Nine Coins");
});

test("a place is deleted after a warning and put back", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  const place = world.places[0]!;
  await page.goto(`/#/world/${world.id}/places`);
  await page.getByRole("button", { name: new RegExp(`^${place.name}`) }).click();
  await dialog(page).getByRole("button", { name: "Delete this place" }).click();
  await expect(dialog(page).getByRole("heading", { name: `Delete ${place.name}?` })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Delete this place" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${place.name}`) })).toHaveCount(0);
  await deleted(page, "places").getByRole("button", { name: `Put ${place.name} back` }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${place.name}`) })).toBeVisible();
});

test("a world is deleted after a warning, put back whole, and destroyed only by deleting it for good", async ({ page, request }) => {
  await ensureConnected(request);
  const name = `Greywater ${Date.now()}`;
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { name, premise: "A town to delete.", style: "" } }));
  await json(await request.post(`/api/worlds/${world.id}/people`, { data: { name: "Edda Pike", role: "player" } }));

  await page.goto(`/#/world/${world.id}/about`);
  await page.getByRole("button", { name: "Delete this world" }).click();
  await expect(dialog(page).getByRole("heading", { name: `Delete ${name}?` })).toBeVisible();
  await expect(dialog(page)).toContainText("Nothing is destroyed yet");
  await expect(dialog(page)).toContainText("its 1 person");
  await dialog(page).getByRole("button", { name: "Delete the world" }).click();

  // It lands on the list of worlds: off the list, and waiting under it.
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  await expect(deleted(page, "worlds")).toContainText(name);
  // Its old address says so, in words.
  expect((await request.get(`/api/worlds/${world.id}`)).status()).toBe(404);

  await deleted(page, "worlds").getByRole("button", { name: `Put ${name} back` }).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  const back = await json<WorldDetail>(await request.get(`/api/worlds/${world.id}`));
  expect(back.people.map((p) => p.name)).toEqual(["Edda Pike"]);

  // For good: a second question, which says it can't be taken back.
  await page.goto(`/#/world/${world.id}/about`);
  await page.getByRole("button", { name: "Delete this world" }).click();
  await dialog(page).getByRole("button", { name: "Delete the world" }).click();
  await deleted(page, "worlds").getByRole("button", { name: `Delete ${name} for good` }).click();
  await expect(dialog(page)).toContainText("This can't be taken back");
  await dialog(page).getByRole("button", { name: "Keep it" }).click();
  await expect(deleted(page, "worlds")).toContainText(name);
  await deleted(page, "worlds").getByRole("button", { name: `Delete ${name} for good` }).click();
  await dialog(page).getByRole("button", { name: "Delete it for good" }).click();
  await expect(page.getByText(name)).toHaveCount(0);
  expect((await request.post(`/api/deleted-worlds/${world.id}/restore`)).status()).toBe(404);
});

test("on a phone, the words that rename, delete and put back fit the screen", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const story = await openStory(page, request);
  await json(await request.delete(`/api/worlds/${story.worldId}/places/1`));
  const fits = async (): Promise<void> => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  };

  await page.goto(`/#/world/${story.worldId}`);
  await expect(page.getByRole("button", { name: "Rename or delete A quiet night" })).toBeInViewport();
  await fits();
  await page.getByRole("button", { name: "Rename or delete A quiet night" }).click();
  await dialog(page).getByRole("button", { name: "Delete this story" }).click();
  await expect(dialog(page).getByRole("button", { name: "Delete the story" })).toBeInViewport();
  await fits();
  await dialog(page).getByRole("button", { name: "Delete the story" }).click();
  await expect(deleted(page, "stories").getByRole("button", { name: "Put A quiet night back" })).toBeInViewport();
  await fits();

  await page.goto(`/#/world/${story.worldId}/places`);
  await expect(deleted(page, "places").getByRole("button", { name: /^Put .* back$/ })).toBeVisible();
  await fits();
});

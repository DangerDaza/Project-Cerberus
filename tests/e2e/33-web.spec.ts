import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Person, Place } from "../../src/shared/types.ts";
import { finished, json, openStory, say } from "./helpers.ts";

// The web of a world: the picture to browse, who has what, what a place has seen, and who wants revenge.

const base = { role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" };

async function village(request: APIRequestContext, worldId: string): Promise<void> {
  const add = async (name: string, summary: string): Promise<void> => {
    await json<{ person: Person }>(await request.post(`/api/worlds/${worldId}/people`, { data: { ...base, name, summary } }));
  };
  await add("Bram Roe", "Bram Roe works for Edda Roe. Bram Roe belongs to the Lantern Guild.");
  await add("Edda Roe", "Edda Roe is Bram Roe's sister. Edda Roe leads the Lantern Guild. Edda Roe wields a rusty mace.");
  await add("Old Tam", "Old Tam is a friend of Bram Roe. Old Tam lives at the Lantern House. Old Tam is an enemy of Nine Coins.");
  await json<{ places: Place[] }>(await request.post(`/api/worlds/${worldId}/places`, { data: { name: "The Lantern House", area: "", description: "A guild's old house." } }));
}

test("the web is worked out from what is written, can be browsed and mended, and goes on with the story", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await village(request, worldId);
  await page.goto(`/#/world/${worldId}/web`);
  await page.getByRole("button", { name: /^Work it out/ }).click();
  await expect(page.locator('[data-web-name="Edda Roe"]')).toBeVisible();

  // Pressing a name says everything that ties them.
  await page.locator('[data-web-name="Edda Roe"]').click();
  const one = page.locator('[data-web-one="Edda Roe"]');
  await expect(one.locator('[data-link="family"]')).toContainText("Bram Roe");
  await expect(one.locator('[data-link="leads"]')).toContainText("Lantern Guild");
  await expect(one.locator('[data-link="wields"]')).toContainText("rusty mace");
  // From there on to the next name.
  await one.locator('[data-link="family"]').getByRole("button", { name: "Bram Roe" }).click();
  await expect(page.locator('[data-web-one="Bram Roe"]')).toContainText("Old Tam");

  // A link is mended, and one is added by hand to a faction that is new.
  await page.locator('[data-web-one] [data-link="friend"]').getByRole("button", { name: "Look closer" }).click();
  await page.getByLabel("In a few words").fill("since the flood");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator('[data-web-one] [data-link="friend"]')).toContainText("since the flood");
  await page.getByRole("button", { name: "Add a link" }).click();
  await page.getByRole("combobox", { name: "What", exact: true }).selectOption({ label: "is against" });
  await page.getByRole("combobox", { name: "To", exact: true }).selectOption({ label: "A new faction" });
  await page.getByLabel("Its name").fill("The Toll Men");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator('[data-web-name="The Toll Men"]')).toBeVisible();

  // What a reply shows is on it once the reply has been read.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "Sam Calloway wields a mace. Old Tam kills Edda Roe.");
  await finished(page);
  await page.goto(`/#/world/${worldId}/things`);
  await page.getByLabel("Who has a...").fill("mace");
  await expect(page.locator("[data-holder]")).toHaveCount(2);
  await expect(page.locator('[data-holder="Sam Calloway"]')).toContainText("wields mace");
  await page.getByLabel("Who has a...").fill("umbrella");
  await expect(page.getByText("Nobody is known to have one.")).toBeVisible();

  await page.goto(`/#/world/${worldId}/revenge`);
  const death = page.locator('[data-death="Edda Roe"]');
  await expect(death).toContainText("Killed by Old Tam");
  await expect(death.locator('[data-avenger="Bram Roe"]')).toContainText("Would surely want an answer");
  await expect(death.locator('[data-avenger="Bram Roe"]')).toHaveAttribute("data-heard", "false");

  // And the place it happened in remembers it.
  await page.goto(`/#/world/${worldId}/places`);
  await page.getByRole("button", { name: "What happened at The kitchen at home" }).click();
  await expect(page.locator('[data-past="place"] [data-past-sort="death"]')).toContainText("Edda Roe died here, by the hand of Old Tam.");
});

test("on a phone the web fits, and a drag moves it without moving the page", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await openStory(page, request);
  await village(request, worldId);
  await page.goto(`/#/world/${worldId}/web`);
  await page.getByRole("button", { name: /^Work it out/ }).click();
  await expect(page.locator(".web-picture")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const spot = page.locator('[data-web-name="Bram Roe"]');
  const box = (await page.locator(".web-picture").boundingBox())!;
  const before = (await spot.boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(box.x + 46, box.y + 36, { steps: 4 });
  await page.mouse.up();
  const after = (await spot.boundingBox())!;
  expect(Math.round(after.x - before.x)).toBe(40);
  expect(Math.round(after.y - before.y)).toBe(30);
});

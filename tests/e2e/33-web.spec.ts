import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Person, Place } from "../../src/shared/types.ts";
import { finished, json, newStreet, openPerson, openStory, say } from "./helpers.ts";

// The web of a world: the picture to browse, who has what, what a place has seen, and who wants revenge.

const base = { role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" };

async function village(request: APIRequestContext, worldId: string): Promise<void> {
  const add = async (name: string, summary: string): Promise<void> => {
    await json<{ person: Person }>(await request.post(`/api/worlds/${worldId}/people`, { data: { ...base, name, summary } }));
  };
  await add("Bram Roe", "Bram Roe works for Edda Roe. Bram Roe belongs to the Lantern Guild.");
  await add("Edda Roe", "Edda Roe is Bram Roe's sister. Edda Roe leads the Lantern Guild. Edda Roe wields a rusty mace.");
  await add("Old Tam", "Old Tam is a friend of Bram Roe. Old Tam lives at the Lantern House. Old Tam is an enemy of Sarah.");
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
  // What someone has is on their own page, under Inventory; the old page of everyone's things leads to the characters.
  await page.goto(`/#/world/${worldId}/things`);
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/people$`));
  const sam = await openPerson(page, worldId, "Sam Calloway", "Inventory");
  await expect(sam.locator('[data-things-of] [data-held="Carrying"]')).toContainText("mace");
  // The server still answers who has a sort of thing.
  const has = async (what: string) => (await json<{ links: { from: { name: string } }[] }>(await request.get(`/api/worlds/${worldId}/web/has?q=${what}`))).links;
  expect(new Set((await has("mace")).map((l) => l.from.name)).size).toBe(2);
  expect(await has("umbrella")).toEqual([]);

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

test("the web is filtered by what is on it and by the sort of link, and says how two are connected", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await village(request, worldId);
  await page.goto(`/#/world/${worldId}/web`);
  await page.getByRole("button", { name: /^Work it out/ }).click();
  const name = (n: string) => page.locator(`.web-picture [data-web-name="${n}"]`);
  await expect(name("Edda Roe")).toBeVisible();
  await expect(name("The Lantern House")).toBeVisible();

  // Things and stories are not on it until they are asked for.
  await expect(name("rusty mace")).toHaveCount(0);
  await page.locator('[data-web-kind="item"]').click();
  await expect(name("rusty mace")).toBeVisible();
  await page.locator('[data-web-kind="item"]').click();
  await page.locator('[data-web-kind="story"]').click();
  await expect(name("A quiet night")).toBeVisible();
  await page.locator('[data-web-kind="story"]').click();
  await page.locator('[data-web-kind="place"]').click();
  await expect(name("The Lantern House")).toHaveCount(0);

  // Only bad blood: whoever has none is gone.
  await page.getByText("More filters").click();
  for (const sort of ["close", "friends", "work", "sides"]) {
    const one = page.locator(`[data-web-sort="${sort}"]`);
    if ((await one.count()) > 0) await one.click();
  }
  await expect(name("Old Tam")).toBeVisible();
  await expect(name("Edda Roe")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to how it starts" }).click();
  await expect(name("Edda Roe")).toBeVisible();

  // Between two who are nothing to each other.
  await name("Edda Roe").click();
  await page.getByLabel("How is Edda Roe connected to").selectOption({ label: "Old Tam" });
  await expect(page.locator("[data-web-way] li")).toHaveCount(2);
  await expect(page.locator("[data-web-way] li").last()).toContainText("Bram Roe is a friend of Old Tam");
  await page.getByLabel("How is Edda Roe connected to").selectOption("");
  await page.getByRole("button", { name: "Only their own ties" }).click();
  await expect(name("Old Tam")).toHaveCount(0);
  await expect(name("Bram Roe")).toBeVisible();

  // A thing that is found is put there by itself, with whoever has it.
  await page.getByLabel("Find anyone or anything").fill("rusty mace");
  await expect(name("rusty mace")).toBeVisible();
  await expect(page.locator('[data-web-one="rusty mace"]')).toContainText("is wielded by Edda Roe");
});

test("on a phone the web fits, and a drag moves it without moving the page", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await openStory(page, request);
  await village(request, worldId);
  await page.goto(`/#/world/${worldId}/web`);
  await page.getByRole("button", { name: /^Work it out/ }).click();
  // The picture is drawn anew when the links are in.
  await expect(page.getByText(/new links?\./)).toBeAttached();
  await expect(page.locator(".web-picture")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator(".web-picture").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 200));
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

test("the first links worked out on a phone bring the picture without moving the page", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await newStreet(request);
  await village(request, world.id);
  await page.goto(`/#/world/${world.id}/web`);
  await page.getByRole("button", { name: "Work it out", exact: true }).click();
  await expect(page.locator(".web-picture")).toBeVisible();
  await expect(page.getByText(/new links?\./)).toBeAttached();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

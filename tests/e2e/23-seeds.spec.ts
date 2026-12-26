import { expect, test } from "@playwright/test";
import type { AppState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, json } from "./helpers.ts";

// Material to start a world from: a page of every world unless switched off, one request when
// pressed, and nothing added that was not ticked.

test.afterEach(async ({ request }) => {
  await request.put("/api/seeds", { data: { on: true } });
});

test("a world offers starting material, and none once that is switched off", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  expect((await json<AppState>(await request.get("/api/state"))).seeds).toBe(true);
  await page.goto(`/#/world/${world.id}/pages`);
  await expect(page.getByRole("link", { name: "Material to start from" })).toBeVisible();
  await page.goto("/#/settings/seeds");
  await page.locator("[data-seeds]").getByLabel("Offer material to start from on a world's pages").click();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).seeds).toBe(false);
  await page.goto(`/#/world/${world.id}/pages`);
  await expect(page.getByRole("link", { name: "People", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Material to start from" })).toHaveCount(0);
  expect((await request.post(`/api/worlds/${world.id}/seeds`, { data: { line: "A town." } })).status()).toBe(409);
});

test("say a line, see suggestions, and only what is ticked is added to the world", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  await page.goto(`/#/world/${world.id}/start`);
  const start = page.locator('[data-start="on"]');
  await expect(start).toContainText("One request to the note-taker's AI each time you press it.");
  await start.getByLabel("A line or two about this world").fill("A river town in fog, where the ferry is the only way across.");
  await start.getByLabel(/The world's first day/).fill("1953-11-02");
  await start.getByRole("button", { name: "Suggest", exact: true }).click();

  const got = start.locator("[data-seeds-got]");
  await expect(got.locator('[data-seed="people"]')).toHaveCount(4);
  await expect(got.locator('[data-seed="places"]')).toHaveCount(2);
  await expect(got.locator('[data-seed="knives"]')).toHaveCount(1);
  await expect(got.locator('[data-seed="cards"]')).toHaveCount(2);
  await expect(got.locator('[data-seed="plots"]')).toHaveCount(1);
  // Nothing has been added by suggesting.
  const before = await json<WorldDetail>(await request.get(`/api/worlds/${world.id}`));
  expect(before.people.length).toBe(world.people.length);
  expect(before.places.length).toBe(world.places.length);
  await expect(got.getByRole("button", { name: "Tick what to keep" })).toBeDisabled();

  // A Knife with nobody to be on cannot go in. The page says so, and the Knife is still there to keep with its person.
  const knife = got.locator('[data-seed="knives"]');
  await knife.getByRole("checkbox").check();
  await got.getByRole("button", { name: "Keep the 1 ticked" }).click();
  await expect(start.getByText(/^The Knife on .* was left out: they are not one of this world's people/)).toBeVisible();
  await expect(knife).toHaveCount(1);
  await expect(knife.getByRole("checkbox")).not.toBeChecked();

  // Tick one person, change a line of theirs, and one place.
  const person = got.locator('[data-seed="people"]').first();
  const name = (await person.locator("strong").innerText()).trim();
  await person.getByRole("checkbox").check();
  await person.getByLabel("In one line").fill("Keeps the ferry, and the ferry's secrets.");
  await got.locator('[data-seed="places"]').first().getByRole("checkbox").check();
  await got.getByRole("button", { name: "Keep the 2 ticked" }).click();

  await expect(start.getByRole("status").filter({ hasText: "Added to this world: 1 person, 1 place." })).toBeVisible();
  const after = await json<WorldDetail>(await request.get(`/api/worlds/${world.id}`));
  expect(after.people.length).toBe(world.people.length + 1);
  expect(after.places.length).toBe(world.places.length + 1);
  expect(after.people.find((p) => p.name === name)?.summary).toBe("Keeps the ferry, and the ferry's secrets.");
  // What was kept has left the list; the rest is still there to pick from.
  await expect(got.locator('[data-seed="people"]')).toHaveCount(3);
  await expect(got.locator('[data-seed="places"]')).toHaveCount(1);

  // No wider than a phone.
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

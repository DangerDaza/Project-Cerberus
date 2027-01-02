import { expect, test, type Page } from "@playwright/test";
import type { Place } from "../../src/shared/types.ts";
import { chapter, json, newStreet } from "./helpers.ts";

// Places inside places: worked out from what is written, drawn on the web up to the world, and named and moved there.

const places = async (page: Page, worldId: string): Promise<Place[]> => (await json<{ places: Place[] }>(await page.request.get(`/api/worlds/${worldId}`))).places;

test("a room is in its hall, the hall in its city, and so on up to the world, and each can be renamed on the web", async ({ page, request }) => {
  const world = await newStreet(request);
  const add = async (name: string, description: string): Promise<void> => {
    await json(await request.post(`/api/worlds/${world.id}/places`, { data: { name, description } }));
  };
  await add("The sick room", "The sick room is inside the site of The Bell House. The Bell House is inside the city of Dunholt.");
  await add("The stump wood", "Dark and wet. There are lands beyond.");
  await page.goto(`/#/world/${world.id}`);
  await chapter(page, "Places");
  await page.getByRole("button", { name: "Work out what is inside what" }).click();
  await expect(page.getByText("A backup of the world was kept first.")).toBeVisible();
  const row = (name: string) => page.locator(".list-row").filter({ has: page.locator(".list-row-title", { hasText: name }) });
  await expect(row("The sick room").locator(".list-row-title")).toContainText("in The Bell House");

  // Pressed one after the other, the web leads from the room to the world.
  await page.goto(`/#/world/${world.id}/web`);
  await page.locator('[data-web-name="The sick room"]').click();
  for (const [name, next] of [["The sick room", "The Bell House"], ["The Bell House", "Dunholt"], ["Dunholt", "Unnamed region"], ["Unnamed region", "Unnamed continent"]] as const) {
    await page.locator(`[data-web-one="${name}"] [data-link="inside"]`).getByRole("button", { name: next, exact: true }).click();
  }
  await expect(page.locator('[data-web-one="Unnamed continent"]')).toContainText("is in");

  // A new name, right there.
  await page.getByRole("button", { name: "Rename or move it" }).click();
  const form = page.getByRole("dialog", { name: "Unnamed continent" });
  await form.getByRole("textbox", { name: "Name" }).fill("Oru");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-web-one="Oru"]')).toBeVisible();
  await expect(page.locator('[data-web-name="Oru"]')).toBeVisible();
  await expect(page.locator('[data-web-name="Unnamed continent"]')).toHaveCount(0);

  // And moved: a place can't be put inside what lies in it, so that is not offered.
  await page.locator('[data-web-name="Dunholt"]').click();
  await page.getByRole("button", { name: "Rename or move it" }).click();
  const city = page.getByRole("dialog", { name: "Dunholt" });
  const inside = city.getByRole("combobox", { name: "It is inside" });
  await expect(inside.locator("option", { hasText: "The sick room" })).toHaveCount(0);
  await inside.selectOption({ label: "Oru" });
  await city.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-web-one="Dunholt"] [data-link="inside"]').first()).toContainText("Oru");
  const now = await places(page, world.id);
  const named = (n: string): Place => now.find((p) => p.name === n)!;
  expect(named("Dunholt").inside).toBe(named("Oru").id);
  expect(named("The sick room").inside).toBe(named("The Bell House").id);
});

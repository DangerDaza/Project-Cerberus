import { expect, test } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, openStory, personRow } from "./helpers.ts";

// The enemies a fight was given are not among the people of a world: they are
// under a closed fold of their own, and one who matters can be kept.

for (const [name, size] of [["a computer", { width: 1440, height: 900 }], ["a phone", { width: 390, height: 844 }]] as const) {
  test(`on ${name}, enemies from fights stand apart from the people, and one can be kept`, async ({ page, request }) => {
    await page.setViewportSize(size);
    const { worldId, storyId } = await openStory(page, request);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/opponents`, { data: { list: [{ id: "creature:bandit", count: 3 }] } }));

    await page.goto(`/#/world/${worldId}/people`);
    await expect(personRow(page, "Sarah")).toBeVisible();
    const fold = page.locator("[data-enemies]");
    await expect(fold.locator("summary")).toHaveText("Enemies from fights (3)");
    // Closed until it is asked for.
    await expect(personRow(page, "Bandit 2")).toBeHidden();
    await fold.locator("summary").click();
    await expect(fold.locator("[data-person-row]")).toHaveCount(3);
    await expect(fold.locator('[data-sheet-of="Bandit 2"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/people-${size.width}.png`, fullPage: true });

    await fold.getByRole("button", { name: "Keep Bandit 2 in People" }).click();
    await expect(fold.locator("summary")).toHaveText("Enemies from fights (2)");
    // The fold stays as it was left, and the one kept is above it now.
    await expect(fold).toHaveAttribute("open", "");
    await expect(fold.locator('[data-person-row="Bandit 2"]')).toHaveCount(0);
    await expect(personRow(page, "Bandit 2")).toBeVisible();
    const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
    expect(world.people.find((p) => p.name === "Bandit 2")!.privateNotes).toContain("Kept in People");

    // A new story offers the people, and the one who was kept, and no other enemy.
    await page.goto(`/#/world/${worldId}`);
    await page.getByRole("button", { name: /new story/i }).first().click();
    const form = page.getByRole("dialog", { name: "A new story" });
    await expect(form.getByRole("checkbox", { name: "Bandit 2", exact: true })).toBeVisible();
    await expect(form.getByRole("checkbox", { name: "Bandit", exact: true })).toHaveCount(0);
  });
}

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a stat block's Bonus Actions let a creature do (docs/rulebook.md R227). A Bugbear Stalker takes
// hold of somebody and strikes them in one turn; a goblin strikes and is gone from beside them; and a sheet with such an
// act on it has a button for it that leaves the action where it was.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Greatsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 2, sides: 6, plus: 4, kind: "Slashing" }], rider: "" };

async function ready(page: Page, request: APIRequestContext, call: string, more: Record<string, unknown> = {}, mapped = false): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD], ...more } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  if (mapped) return;
  await button(page, "Change the map").click();
  await screen(page).locator('[data-told="none"]').click();
  await button(page, "Go on without a map").click();
  await expect(screen(page).locator("[data-map-area]")).toHaveCount(0);
}

test("a bugbear takes hold of somebody for its Bonus Action and strikes them in the same turn", async ({ page, request }) => {
  await ready(page, request, "against Bugbear Stalker; for a fight in an open field");
  await button(page, "End turn").click();
  // Its saving throw is 12 against 13.
  await expect(screen(page)).toContainText("Quick Grapple", { timeout: 30_000 });
  await expect(screen(page)).toContainText(/Bugbear Stalker hits Sam Calloway with Morningstar/);
  await expect(button(page, /^Get free of Bugbear Stalker/)).toBeVisible({ timeout: 20_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("an act printed as a Bonus Action takes that, and leaves the action for a blow", async ({ page, request }) => {
    const moan = { name: "Moan", text: "Wisdom Saving Throw: DC 15, each creature in a 60-foot Emanation originating from the singer. Failure: The target has the Frightened condition until the end of the singer’s next turn.", bonus: true };
    await ready(page, request, "against Ogre; for a fight in an open field", { acts: [moan] });
    const left = (what: string) => screen(page).locator(`[data-left="${what}"]`);
    await button(page, "Features").click();
    const uses = page.getByRole("group", { name: "Class features" });
    const row = uses.locator('.use-action[data-action="act/Moan"]');
    await expect(row.locator(".use-name")).toContainText("a Bonus Action");
    await row.locator(".use-name").click();
    await row.getByRole("checkbox", { name: "Ogre" }).check();
    await row.locator("[data-use-go]").click();
    await uses.getByRole("button", { name: "Close", exact: true }).click();
    await expect(left("Bonus Action")).toHaveText("Bonus Action used");
    await expect(left("Action")).toHaveText("Action");
    await button(page, "Attack").click();
    await expect(screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: /Greatsword/ })).toBeEnabled();
  });
});

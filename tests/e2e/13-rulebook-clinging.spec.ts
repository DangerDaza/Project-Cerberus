import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: monsters that cling to whoever they hit, and the rug that closes around them (docs/rulebook.md R222).
// A Stirge drinks as its own turn begins, until a button pulls it off with no roll; and whoever a rug closes around is
// hurt as their turn begins and has a button to get out.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Slashing" }], rider: "" };

async function ready(page: Page, request: APIRequestContext, call: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  // Both are slow on their feet, and with no map they are beside whom they go for at once.
  await button(page, "Change the map").click();
  await screen(page).locator('[data-told="none"]').click();
  await button(page, "Go on without a map").click();
  await expect(screen(page).locator("[data-map-area]")).toHaveCount(0);
}

/** Ends Sam's turn, and waits for what the enemy does in its own. */
async function enemyActs(page: Page, sees: RegExp): Promise<void> {
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText(sees, { timeout: 30_000 });
}

test("a stirge clings, drinks as its turn begins, and is pulled off with a button and no roll", async ({ page, request }) => {
  await ready(page, request, "against Stirge; for a fight in an open field");
  await enemyActs(page, /Stirge clings to Sam Calloway\./);
  const off = button(page, /^Pull Stirge off/);
  await expect(off).toBeVisible({ timeout: 20_000 });
  await expect(off).toHaveAttribute("title", /^Their action: no roll/);
  // Left alone for a round, it drinks.
  await enemyActs(page, /Proboscis: 2d4 as Stirge's turn begins, 3 \+ 3 = 6\./);
  await expect(off).toBeVisible({ timeout: 20_000 });
  await off.click();
  await expect(screen(page)).toContainText(/takes hold of Stirge to get it off/);
  await expect(off).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a rug closes around somebody in place of its blow, and they have a button to get out", async ({ page, request }) => {
    await ready(page, request, "against Animated Rug of Smothering; for a fight in an open field");
    await enemyActs(page, /closes around Sam Calloway in place of the blow/);
    await expect(button(page, /^Get free of Animated Rug/)).toBeVisible({ timeout: 20_000 });
    await expect(screen(page)).toContainText("Smother: 2d6 + 3 as their turn begins, 3 + 3 + 3 = 9.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

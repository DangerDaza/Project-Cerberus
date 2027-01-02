import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, finished, json, openStory } from "./helpers.ts";

// The rule book: a monster swallows somebody whole (docs/rulebook.md R234). A Giant Toad bites and holds on, and has them
// inside in its next turn. They are drawn on it, strike at it from in there, and climb out of it once it is dead.
//
// The test server's d20 always comes up 12 and every other die 3.

const SAM = "Sam Calloway";
const TOAD = "Giant Toad";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
// A blow that fells it.
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 40, kind: "Slashing" }], rider: "" };
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);

/** A fight with the toad and a goblin, two rounds in: the toad has had its two turns. */
async function swallowed(page: Page, request: APIRequestContext): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === SAM)!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the reeds. This comes to blows: against Giant Toad, Goblin Warrior; beside nobody; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  for (let round = 2; round < 6 && !(await card(page, SAM).innerText()).includes("inside Giant Toad"); round++) {
    await button(page, "End turn").click();
    await expect(screen(page)).toContainText(`Round ${round}`, { timeout: 20_000 });
    await expect(button(page, "End turn")).toBeEnabled({ timeout: 20_000 });
  }
  await expect(card(page, SAM)).toContainText("inside Giant Toad");
}

const fell = async (page: Page): Promise<void> => {
  await button(page, "Attack").click();
  await card(page, TOAD).click();
  await button(page, `Attack ${TOAD}`).click();
  await expect(card(page, TOAD)).toContainText("Dead", { timeout: 15_000 });
};

test("whoever a Giant Toad swallowed cuts it down from inside and climbs out", async ({ page, request }) => {
  await swallowed(page, request);
  await expect(screen(page)).toContainText(`${TOAD} swallows ${SAM} whole.`);
  await expect(token(page, SAM)).toHaveAttribute("data-at", (await token(page, TOAD).getAttribute("data-at"))!);
  await expect(screen(page).locator("[data-climb-out]")).toHaveCount(0);
  await fell(page);
  await expect(card(page, SAM)).toContainText("inside Giant Toad, and can climb out");
  await button(page, `Climb out of ${TOAD} (5 feet)`).click();
  await expect(screen(page)).toContainText(`${SAM} climbs out of ${TOAD}, and lies on the ground.`, { timeout: 15_000 });
  await expect(card(page, SAM)).not.toContainText("inside");
  expect(await token(page, SAM).getAttribute("data-at")).not.toBe(await token(page, TOAD).getAttribute("data-at"));
  await button(page, "Take it back").click();
  await expect(card(page, SAM)).toContainText("inside Giant Toad, and can climb out", { timeout: 15_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("they are drawn on it, and the page stays as wide as the screen", async ({ page, request }) => {
    await swallowed(page, request);
    await expect(token(page, SAM)).toHaveCount(1);
    await expect(token(page, SAM)).toHaveAttribute("data-at", (await token(page, TOAD).getAttribute("data-at"))!);
    await button(page, /^Find /).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

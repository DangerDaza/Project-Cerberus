import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Rage lasts as long as the book has it, Tactical Mind knows
// the check that just failed, and Primal Knowledge takes Strength by itself.
//
// The test server's d20 always comes up 12 and every other die 3.

const bookLines = (page: Page) => page.locator(".book-line");
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const field = (scope: Locator, label: string): Locator =>
  scope.locator(".field").filter({ has: scope.page().locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const axe = { name: "Greataxe", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 12, plus: 3, kind: "Slashing" }], rider: "" };

/** Sam is of a class and a level, with a Greataxe and Hit Points to spare. */
async function ready(page: Page, request: APIRequestContext, cls: string, level: number): Promise<{ worldId: string; storyId: number; sam: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 90, ac: 13, initiative: 9 }, attacks: [axe], character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } } },
    }),
  );
  await page.reload();
  await finished(page);
  return { ...at, sam };
}

async function blows(page: Page, call: string): Promise<void> {
  await composer(page).fill(`I step into the yard. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

const NOTHING_YET = "On now: Rage (nothing has kept it up this turn yet, so their Bonus Action goes on it as the turn ends).";

/** Enters a Rage on the fight's screen, lets the turn go by with no attack, and waits for their next turn. */
async function rageThenWait(page: Page, press: (name: string) => Promise<void>): Promise<void> {
  await press("Features");
  await page.locator('[data-action="rage"] .use-name').click();
  await page.locator("[data-use-go]").click();
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
  await press("End turn");
  // The goblin has its turn, and theirs comes round with everything back.
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action", { timeout: 15_000 });
}

test("a Rage that nothing kept up takes the Bonus Action as the turn ends, and says so before and after", async ({ page, request }) => {
  await ready(page, request, "barbarian", 3);
  await blows(page, "against Goblin Warrior; for a brawl in the yard");
  await rageThenWait(page, (name) => button(page, name).click());
  // The turn it was entered on asked nothing of it.
  await expect(screen(page).getByText("keeps their Rage burning")).toHaveCount(0);
  await button(page, "Features").click();
  await expect(page.locator("[data-use-on]")).toHaveText(NOTHING_YET);
  await page.getByRole("group", { name: "Class features" }).getByRole("button", { name: "Close" }).first().click();
  await button(page, "End turn").click();
  const kept = screen(page).locator(".book-line").filter({ hasText: "Sam Calloway keeps their Rage burning." });
  await expect(kept).toHaveCount(1, { timeout: 15_000 });
  await expect(kept).toContainText("their Bonus Action went on it");
});

test("Tactical Mind asks for no number: it answers the check that just failed", async ({ page, request }) => {
  const { worldId, storyId, sam } = await ready(page, request, "fighter", 2);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const before = page.getByRole("group", { name: "Class features" });
  await expect(before.locator('[data-action="tactical-mind"]')).toContainText("It answers an ability check of theirs that has just failed");
  // A 12 on the die and Strength 3 is 15: two short of 17.
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/check`, { data: { personId: sam, kind: "check", ability: "str", skill: "athletics", dc: 17 } }));
  await page.reload();
  await finished(page);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await uses.locator('[data-action="tactical-mind"] .use-name').click();
  await expect(uses.locator("[data-use-says]")).toBeVisible();
  await expect(uses.locator("[data-use-amount]")).toHaveCount(0);
  await uses.locator("[data-use-go]").click();
  const line = bookLines(page).last();
  await expect(line).toContainText("Sam Calloway thinks it through again (Tactical Mind), and the Strength (Athletics) check that failed succeeds after all.");
  await expect(line).toContainText("1d10: 3, and the check was 2 short. It succeeds, and a use of Second Wind is spent.");
});

test("a raging Barbarian's Stealth check is made with Strength, and the panel says so before the roll", async ({ page, request }) => {
  await ready(page, request, "barbarian", 3);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const calm = page.getByRole("form", { name: "Roll a check" });
  await field(calm, "Skill").selectOption("stealth");
  await expect(calm.locator("[data-check-plan]")).toContainText("d20 +2 (Dexterity 14)");
  await calm.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await uses.locator('[data-action="rage"] .use-name').click();
  await uses.locator("[data-use-go]").click();
  await expect(uses.locator("[data-use-on]")).toHaveText("On now: Rage.");
  await uses.getByRole("button", { name: "Close" }).first().click();

  await page.getByRole("button", { name: "Check", exact: true }).click();
  const form = page.getByRole("form", { name: "Roll a check" });
  await field(form, "Skill").selectOption("stealth");
  const plan = form.locator("[data-check-plan]");
  await expect(plan).toContainText("The higher of two d20 +3 (Strength 16)");
  await expect(plan).toContainText("Primal Knowledge: made with Strength in place of Dexterity, which gives the better chance while their Rage is on.");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.locator(".check-line").last()).toContainText("Sam Calloway, Strength (Stealth) against medium (15)");
});

test("on a phone the Rage's note fits the Features panel in a fight", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request, "barbarian", 3);
  await blows(page, "against Goblin Warrior; for a brawl in the yard");
  await rageThenWait(page, (name) => button(page, name).tap());
  await button(page, "Features").tap();
  await expect(page.locator("[data-use-on]")).toHaveText(NOTHING_YET);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const box = (await page.locator("[data-use-on]").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await context.close();
});

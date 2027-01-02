import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { choose, composer, finished, json, openStory } from "./helpers.ts";

// The rule book: armor and weapons eaten away by acid and rust, and mended (docs/rulebook.md R226). A blade is the worse
// for cutting a Gray Ooze, and Mending puts it right after the fight; a Rust Monster is at a thing of metal by itself.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const sword = (page: Page) => screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: /^Longsword/ });
/** Slow: a 12 on the d20 falls short of a Rust Monster's 11. */
const SCORES = { str: 16, dex: 6, con: 14, int: 16, wis: 10, cha: 10 };
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const CASTING = { ability: "int", level: 1, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Mending", per: 0, asLevel: 0 }] };

async function ready(page: Page, request: APIRequestContext, call: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 90, ac: 16, initiative: 30 };
  const sheet = { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD], worn: { armor: "Chain Mail", shield: false }, casting: CASTING };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: sheet }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: against ${call}; for a fight in an open field.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await button(page, "Change the map").click();
  await screen(page).locator('[data-told="none"]').click();
  await button(page, "Go on without a map").click();
  await expect(screen(page).locator("[data-map-area]")).toHaveCount(0);
}

test("a blade is the worse for cutting an ooze, and Mending puts it right after the fight", async ({ page, request }) => {
  await ready(page, request, "Gray Ooze");
  await button(page, "Attack").click();
  await sword(page).click();
  await page.locator('[data-fighter-card="Gray Ooze"]').click();
  await expect(screen(page)).toContainText("Sam Calloway's Longsword is eaten away, 1 off its attack rolls until it is mended.", { timeout: 15_000 });
  await expect(screen(page)).toContainText("Longsword \u22121");
  await expect(screen(page)).not.toContainText("Chain Mail \u2212");
  await button(page, "End the fight").click();
  await button(page, "We got away").click();
  await expect(page.locator("[data-fought]")).toHaveAttribute("data-fought", "fled", { timeout: 15_000 });
  await finished(page);

  // The cantrip's page says what there is to mend, and one casting makes it whole.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await choose(form, "Which spell", "Mending");
  await expect(form.locator("[data-cast-ends]")).toContainText("Eaten away now: Sam Calloway's Longsword \u22121.");
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sam Calloway").check();
  await form.getByRole("button", { name: "Cast it" }).click();
  await expect(form).toBeHidden();
  await expect(page.locator("[data-cast]").last()).toContainText("Sam Calloway's Longsword is whole again.", { timeout: 15_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a rust monster bites and is at their mail twice, by itself", async ({ page, request }) => {
    await ready(page, request, "Rust Monster");
    await button(page, "End turn").click();
    await expect(screen(page)).toContainText("Chain Mail \u22122", { timeout: 30_000 });
    await expect(screen(page)).toContainText("Sam Calloway's Chain Mail is eaten away, 2 off the Armor Class it gives until it is mended.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

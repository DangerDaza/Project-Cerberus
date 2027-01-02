import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Warlock whose invocations cast a spell on themselves and on nobody else (docs/rulebook.md R255). On the
// fight's own screen Mage Armor goes on its caster and is refused at anybody else before it is pressed, and Invisibility,
// chosen as a spell as well, asks whether it is the invocation's or takes a spell slot.
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 16 };
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);

async function shadows(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 11, initiative: 30 };
  const casting = { ability: "cha", level: 5, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: { level: 3, count: 2 }, spells: [{ name: "Mage Armor", per: -1 }, { name: "Invisibility" }] };
  const character = { cls: "class:warlock", level: 5, background: null, species: null, choices: { method: "own", scores: SCORES, picks: { invocations: ["armor-of-shadows", "one-with-shadows"] } } };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals, casting, character } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I wait at the gate. This comes to blows: against Ogre; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Mage Armor/ }).click();
  // At the Ogre it is refused in words, and with nobody pressed it is the Warlock's own.
  await card(page, "Ogre").click();
  await expect(screen(page)).toContainText("Armor of Shadows casts Mage Armor on Sam Calloway and on nobody else.");
  await expect(button(page, "Cast Mage Armor")).toBeDisabled();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/selfcast-${name}-1.png` });
  await card(page, "Ogre").click();
  // Invisibility was chosen as a spell too: the invocation's casting is offered beside the spell slot.
  await screen(page).getByRole("button", { name: /^Invisibility/ }).click();
  // In bright light there is only the spell slot.
  await expect(button(page, "Cast Invisibility")).toBeVisible();
  await expect(screen(page).locator("[data-cast-free]")).toHaveCount(0);
  await button(page, "Cast").click();
  await button(page, "Change the light").click();
  const form = page.getByRole("form", { name: "The light" });
  await form.locator(`[data-told="dim"]`).click();
  await form.getByRole("button", { name: "Make it so" }).click();
  await expect(form).toHaveCount(0);
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Invisibility/ }).click();
  await expect(screen(page).locator("[data-cast-free]")).toContainText("One with Shadows");
  await screen(page).locator("[data-cast-free]").click();
  await expect(screen(page).locator("[data-cast-free]")).toHaveAttribute("aria-pressed", "true");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/selfcast-${name}-2.png` });
  await button(page, "Cast Invisibility").click();
  await expect(screen(page)).toContainText("Sam Calloway casts Invisibility", { timeout: 20_000 });
  await expect(screen(page)).not.toContainText("1 of 2 left");
}

test("a Warlock's invocations cast on the Warlock alone", async ({ page, request }) => {
  await shadows(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a Warlock's invocations cast on the Warlock alone", async ({ page, request }) => {
    await shadows(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

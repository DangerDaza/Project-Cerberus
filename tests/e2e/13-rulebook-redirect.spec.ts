import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: more of what a stat block does as a blow lands (docs/rulebook.md R232). A Goblin Boss pulls a friend
// into the way of it, and a sheet with that on it is offered each friend who stands near enough.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 4, kind: "Slashing" }], rider: "" };

async function ready(page: Page, request: APIRequestContext, call: string, more: Record<string, unknown> = {}): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 11, initiative: 30 };
  const sheet = (data: Record<string, unknown>) => ({ data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD], ...data } });
  const of = (name: string): string => `/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === name)!.id}/sheet`;
  await json(await request.put(of("Sam Calloway"), sheet(more)));
  await json(await request.put(of("Sarah"), sheet({ vitals: { ...vitals, initiative: -9 } })));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the cellar. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

test("a Goblin Boss has one of its own take the blow, and they have changed places on the map", async ({ page, request }) => {
  await ready(page, request, "against Goblin Boss, Goblin Warrior x3");
  const at = (name: string) => page.locator(`[data-token="${name}"]`);
  const [boss, friend] = [await at("Goblin Boss").getAttribute("data-at"), await at("Goblin Warrior 2").getAttribute("data-at")];
  await button(page, "Attack").click();
  await screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: /^Longsword/ }).click();
  await page.locator('[data-fighter-card="Goblin Boss"]').click();
  await button(page, "Walk up and attack").click();
  await expect(screen(page)).toContainText("Reaction. Goblin Boss uses Redirect Attack.", { timeout: 15_000 });
  await expect(page.locator('[data-fighter-card="Goblin Boss"]')).toContainText("Unhurt");
  await expect(page.locator('[data-fighter-card="Goblin Warrior 2"]')).not.toContainText("Unhurt");
  await expect(at("Goblin Boss")).toHaveAttribute("data-at", friend!);
  await expect(at("Goblin Warrior 2")).toHaveAttribute("data-at", boss!);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a sheet of the player's own that has it is offered the friend beside them by name", async ({ page, request }) => {
    const text = "Trigger: A creature the singer can see makes an attack roll against it. Response: The singer chooses a Small or Medium ally within 5 feet of itself. The singer and that ally swap places, and the ally becomes the target of the attack instead.";
    await ready(page, request, "against Ogre; beside Sarah; for a fight in an open field", { acts: [{ name: "Redirect Attack", text, reaction: true }] });
    await button(page, "End turn").click();
    const offer = page.locator("[data-fight-answer]");
    await expect(offer.locator('[data-answer="redirect-attack"]')).toHaveText("Redirect AttackSarah changes places with Sam Calloway and is the target instead, with an Armor Class of 11.", { timeout: 15_000 });
    await offer.locator('[data-answer="redirect-attack"]').click();
    await expect(offer).toHaveCount(0);
    await expect(screen(page)).toContainText("Reaction. Sam Calloway uses Redirect Attack.", { timeout: 15_000 });
    await expect(page.locator('[data-fighter-card="Sam Calloway"]')).toContainText("60 of 60");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: an ooze comes apart in two (docs/rulebook.md R233). A blade does an Ochre Jelly no harm and makes two
// of it, each with a card, a token and a turn of its own, and "Take it back" makes it one again.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 4, kind: "Slashing" }], rider: "" };
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);

async function ready(page: Page, request: APIRequestContext): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 11, initiative: 30 };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [SWORD] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the cellar. This comes to blows: against Ochre Jelly.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

const strike = async (page: Page): Promise<void> => {
  await button(page, "Attack").click();
  await screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: /^Longsword/ }).click();
  await card(page, "Ochre Jelly").click();
  await button(page, "Walk up and attack").click();
  await expect(card(page, "Ochre Jelly 2")).toBeVisible({ timeout: 15_000 });
};

test("a blade makes two of an Ochre Jelly, and taken back it is one again", async ({ page, request }) => {
  await ready(page, request);
  await expect(card(page, "Ochre Jelly 2")).toHaveCount(0);
  await strike(page);
  await expect(screen(page)).toContainText("Reaction. Ochre Jelly uses Split. It comes apart in two, each of them smaller than it was: Ochre Jelly and Ochre Jelly 2.");
  await expect(card(page, "Ochre Jelly")).toContainText("Badly hurt");
  await expect(card(page, "Ochre Jelly 2")).toContainText("Badly hurt");
  const places = [await token(page, "Ochre Jelly").getAttribute("data-at"), await token(page, "Ochre Jelly 2").getAttribute("data-at")];
  expect(places[0]).not.toBe(places[1]);
  await button(page, "Take it back").click();
  await expect(card(page, "Ochre Jelly 2")).toHaveCount(0, { timeout: 15_000 });
  await expect(card(page, "Ochre Jelly")).toContainText("Unhurt");
  await expect(screen(page)).not.toContainText("uses Split");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("both halves are there to press, and each has its turn", async ({ page, request }) => {
    await ready(page, request);
    await strike(page);
    await button(page, "End turn").click();
    await expect(screen(page)).toContainText("Round 2", { timeout: 20_000 });
    await expect(token(page, "Ochre Jelly 2")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

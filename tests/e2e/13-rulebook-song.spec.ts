import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, finished, json, openStory } from "./helpers.ts";

// The rule book: a Harpy's song and a centaur's charge (docs/rulebook.md R242). Whoever gives in to the song walks to
// her, turn after turn, and whoever a Centaur Trooper runs over lies where they stood.
//
// The test server's d20 always comes up 12 and every other die 3.

const SAM = "Sam Calloway";
const SARAH = "Sarah";
const HARPY = "Harpy";
const CENTAUR = "Centaur Trooper";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
// A 12 is not enough against either of them for whoever is weak, and it is for whoever is strong.
const WEAK = { str: 6, dex: 10, con: 14, int: 10, wis: 6, cha: 10 };
const STRONG = { str: 18, dex: 10, con: 14, int: 10, wis: 18, cha: 10 };
// Somebody worth keeping from their blade: the app's own harpy weighs her song against her claws.
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

/** How far apart two of them stand, in squares. */
async function apart(page: Page, a: string, b: string): Promise<number> {
  const at = async (name: string): Promise<number[]> => (await token(page, name).getAttribute("data-at"))!.split(",").map(Number);
  const [p, q] = [await at(a), await at(b)];
  return Math.max(Math.abs(p[0]! - q[0]!), Math.abs(p[1]! - q[1]!));
}

async function meets(page: Page, request: APIRequestContext, whom: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, SARAH]) {
    const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: name === SAM ? 30 : 20 };
    await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === name)!.id}/sheet`, { data: { scores: name === SAM ? WEAK : STRONG, proficiency: 2, vitals, attacks: [SWORD] } }));
  }
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step out onto the grass. This comes to blows: against ${whom}; beside ${SARAH}; for a fight in an open field.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

/** Both of them end their turns, and the enemy has had its own. */
async function round(page: Page, n: number): Promise<void> {
  await button(page, "End turn").click();
  await expect(card(page, SARAH)).toHaveAttribute("data-turn", "true", { timeout: 20_000 });
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText(`Round ${n}`, { timeout: 20_000 });
  await expect(button(page, "End turn")).toBeEnabled({ timeout: 20_000 });
}

async function song(page: Page, request: APIRequestContext): Promise<void> {
  await meets(page, request, HARPY);
  await round(page, 2);
  await expect(screen(page)).toContainText(`${HARPY} uses Luring Song.`);
  await expect(card(page, SAM)).toContainText("walks to the song");
  await expect(card(page, SARAH)).not.toContainText("walks to the song");
  await expect(screen(page)).toContainText(`${SAM} hears nothing but ${HARPY}`);
  const before = await apart(page, SAM, HARPY);
  await button(page, "End turn").click();
  await expect(card(page, SARAH)).toHaveAttribute("data-turn", "true", { timeout: 20_000 });
  const after = await apart(page, SAM, HARPY);
  expect(after === 1 || after < before).toBe(true);
}

test("whoever gives in to a Harpy's song walks to her, and a friend beside them does not", async ({ page, request }) => {
  await song(page, request);
});

test("a Centaur Trooper rides over whoever is in its way", async ({ page, request }) => {
  await meets(page, request, CENTAUR);
  await round(page, 2);
  await expect(screen(page)).toContainText(`${CENTAUR} uses Trampling Charge.`);
  // One charge goes over both of them, and only one of them keeps their feet.
  await expect(screen(page)).toContainText(`${SARAH} withstands it.`);
  await expect(screen(page)).toContainText(`${SAM} is knocked to the ground.`);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the song has them walk to her there too", async ({ page, request }) => {
    await song(page, request);
  });
});

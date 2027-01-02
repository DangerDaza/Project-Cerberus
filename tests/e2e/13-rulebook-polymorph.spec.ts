import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: Polymorph and Animal Shapes in a fight, with the list of creatures and their Challenge Ratings
// (docs/rulebook.md R289 and R291).
//
// The test server's d20 always comes up 12 and every other die 3. CERBERUS_PICTURES=<folder> saves a picture.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 14, dex: 14, con: 14, int: 20, wis: 10, cha: 10 };
const vitals = (initiative: number) => ({ speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 90, ac: 11, initiative });

const casts = (name: string) => ({ ability: "int", level: 15, slots: [4, 3, 3, 3, 2, 1, 1, 1, 0], pact: null, dc: null, attack: null, spells: [{ name, per: 0, asLevel: 0 }] });

/** Sam, who knows this spell, with Sarah against Walter in a field, and it is Sam's turn. */
async function begun(page: Page, request: APIRequestContext, spell: string): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (who: string): number => world.people.find((p) => p.name === who)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "In the field", playerId: id(SAM), scene: { place: "The field behind the houses", storyTime: "2026-03-03T12:40", weather: "Clear" }, castIds: [id(SARAH), id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const [who, more] of [[SAM, { vitals: vitals(30), casting: casts(spell) }], [SARAH, { vitals: vitals(20) }], [WALTER, { vitals: vitals(1), challenge: { rating: "2", xp: 450 } }]] as const)
    await json(await request.put(`/api/worlds/${world.id}/people/${id(who)}/sheet`, { data: { scores: SCORES, proficiency: 5, ...more } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "open", light: "bright", fighters: [SAM, SARAH, WALTER].map((who) => ({ personId: id(who), side: who === WALTER ? "against" : "with", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

const noWider = async (page: Page): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

async function frog(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await begun(page, request, "Polymorph");
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Polymorph/ }).click();
  await page.locator(`[data-fighter-card="${WALTER}"]`).click();
  const form = screen(page).locator("[data-cast-choice]");
  const listed = await form.locator("option").allTextContents();
  expect(listed).toContain("Frog (CR 0)");
  expect(listed).toContain("Polar Bear (CR 2)");
  expect(listed.some((t) => t.startsWith("Giant Ape") || t.startsWith("Swarm"))).toBe(false);
  await expect(button(page, "Cast Polymorph")).toBeDisabled();
  await form.selectOption("Frog");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/polymorph-pick-${name}.png` });
  await button(page, "Cast Polymorph").click();
  const card = page.locator(`[data-fighter-card="${WALTER}"]`);
  await expect(card).toContainText(/frog/i, { timeout: 15_000 });
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/polymorph-frog-${name}.png` });
  await noWider(page);
}

test("Polymorph lists the Beasts that fit whoever is picked and makes a frog of them", async ({ page, request }) => {
  await frog(page, request, "desk");
});

test("Animal Shapes gives each of two a form of their own, and Another shape changes it", async ({ page, request }) => {
  await begun(page, request, "Animal Shapes");
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Animal Shapes/ }).click();
  await page.locator(`[data-fighter-card="${SAM}"]`).click();
  await page.locator(`[data-fighter-card="${SARAH}"]`).click();
  await screen(page).locator("[data-cast-choice]").selectOption("Wolf");
  await screen(page).locator(`[data-cast-choice-of="${SARAH}"]`).selectOption("Polar Bear");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/animal-shapes-pick-desk.png` });
  await button(page, "Cast Animal Shapes").click();
  await expect(page.locator(`[data-fighter-card="${SAM}"]`)).toContainText(/wolf/i, { timeout: 15_000 });
  await expect(page.locator(`[data-fighter-card="${SARAH}"]`)).toContainText(/polar bear/i);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/animal-shapes-desk.png` });
  await button(page, "Features").click();
  await expect(screen(page).locator(".use-action", { hasText: "Another shape" })).toBeVisible();
  await expect(screen(page).locator(".use-action", { hasText: "Own shape again" })).toBeVisible();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/animal-shapes-features-desk.png` });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the form is picked and the frog is on its card", async ({ page, request }) => {
    await frog(page, request, "phone");
  });
});

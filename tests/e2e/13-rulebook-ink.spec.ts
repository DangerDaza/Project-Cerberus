import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, ensureConnected, finished, json, newStreet, openStory } from "./helpers.ts";

// The rule book: an octopus's ink under water (docs/rulebook.md R287), a Roc's Swoop (R286), and a Tarrasque's shell
// that a spell glances off (R288).
//
// The test server's d20 always comes up 12 and every other die 3. CERBERUS_PICTURES=<folder> saves a picture.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 14, dex: 14, con: 14, int: 16, wis: 10, cha: 10 };
const BOW = { name: "Longbow", reach: "ranged", span: "range 150/600 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" }], rider: "" };
const INK = {
  name: "Ink Cloud",
  text: "Trigger: The octopus takes damage while underwater. Response: The octopus releases ink that fills a 10-foot Cube centered on itself, and the octopus moves up to its Swim Speed. The Cube is Heavily Obscured for 1 minute or until a strong current or similar effect disperses the ink.",
  reaction: true,
};
/** A square beside Walter, on the side Sam comes from. */
const AWAY = [0, 1] as const;
const SWOOP = { name: "Swoop", text: "If the roc has a creature Grappled, the roc flies up to half its Fly Speed without provoking Opportunity Attacks and drops that creature.", bonus: true };
const vitals = (initiative: number, more: Record<string, unknown> = {}) => ({ speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 90, ac: 11, initiative, ...more });

/** Sam against Walter on a ready map, and it is Sam's turn. */
async function begun(page: Page, request: APIRequestContext, ground: string, sam: Record<string, unknown>, walter: Record<string, unknown>): Promise<{ story: string; sam: number; walter: number }> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (who: string): number => world.people.find((p) => p.name === who)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "By the lake", playerId: id(SAM), scene: { place: "The lake below the houses", storyTime: "2026-03-03T12:40", weather: "Clear" }, castIds: [id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${id(SAM)}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: vitals(30), ...sam } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${id(WALTER)}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: vitals(1), ...walter } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  const story = `/api/worlds/${world.id}/stories/${storyId}`;
  await json<PlayState>(
    await request.post(`${story}/book/fight`, {
      data: { do: "start", ground, light: "bright", fighters: [SAM, WALTER].map((who) => ({ personId: id(who), side: who === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  return { story, sam: id(SAM), walter: id(WALTER) };
}

async function inks(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await begun(page, request, "under", { vitals: vitals(30, { swim: 60 }), acts: [INK] }, { attacks: [BOW] });
  const was = await page.locator(`[data-token="${SAM}"]`).getAttribute("data-at");
  await button(page, "End turn").click();
  const offer = page.locator("[data-fight-answer]");
  await expect(offer).toContainText("Ink Cloud", { timeout: 20_000 });
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/ink-asked-${name}.png` });
  await offer.getByRole("button", { name: /swims as far/ }).click();
  await expect(offer).toHaveCount(0);
  await expect(screen(page)).toContainText("A cloud of ink spreads through the water about Sam Calloway, and it is off behind it.", { timeout: 15_000 });
  await expect(page.locator(`[data-token="${SAM}"]`)).not.toHaveAttribute("data-at", was!);
  await expect(page.locator(`[data-fighter-card="${SAM}"]`)).not.toContainText("ink");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/ink-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("a spell glances off a Tarrasque's shell, and the line says so", async ({ page, request }) => {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "int", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Fire Bolt", per: 0, asLevel: 0 }] };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === SAM)!.id}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: vitals(30), casting } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the cellar. This comes to blows: against Tarrasque; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Fire Bolt/ }).click();
  await page.locator('[data-token="Tarrasque"]').click();
  await button(page, "Cast Fire Bolt").click();
  await expect(screen(page).locator("[data-cast-glanced]")).toHaveText("Fire Bolt glances off Tarrasque and does nothing.", { timeout: 15_000 });
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/shell-desk.png` });
});

test("whoever swoops says whom they drop and from how high", async ({ page, request }) => {
  const at = await begun(page, request, "open", { vitals: vitals(30, { speed: 120, fly: { feet: 60 } }), acts: [SWOOP] }, { scores: { ...SCORES, str: 4, dex: 4 } });
  const [x, y] = (await page.locator(`[data-token="${WALTER}"]`).getAttribute("data-at"))!.split(",").map(Number) as [number, number];
  await json(await request.post(`${at.story}/book/fight/walk`, { data: { personId: at.sam, to: { x: x + AWAY[0], y: y + AWAY[1] } } }));
  await json(await request.post(`${at.story}/book/grab`, { data: { personId: at.sam, targetId: at.walter, does: "grapple" } }));
  await page.reload();
  await doorsOpen(page);
  await button(page, "Features").click();
  const row = page.getByRole("group", { name: "Class features" }).locator('.use-action[data-action="act/Swoop"]');
  await row.locator(".use-name").click();
  await expect(row.locator("[data-use-choice]")).toContainText("30 feet: a fall of 3d6");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/swoop-desk.png` });
  await row.locator("[data-use-go]").click();
  await expect(page.locator(`[data-fighter-card="${SAM}"]`)).toContainText("30 feet up");
  // Out of reach by now, with the map as it was.
  await expect(page.locator(`[data-fighter-card="${WALTER}"]`)).not.toContainText("within reach");
  await button(page, "Features").click();
  await expect(screen(page)).toContainText("Sam Calloway carries Walter Brask up to 30 feet above the ground, and lets go.", { timeout: 15_000 });
  await expect(page.locator(`[data-fighter-card="${WALTER}"]`)).toBeVisible();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/swooped-desk.png` });
});

test("whoever lets out ink under water is asked whether they swim away behind it", async ({ page, request }) => inks(page, request, "desk"));

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the ink is asked about, and lies on the map", async ({ page, request }) => inks(page, request, "phone"));
});

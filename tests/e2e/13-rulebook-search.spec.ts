import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The Search action against somebody hidden (docs/rulebook.md R202). Walter Brask hides in Sarah's fog, and his card
// says so. On Sam's turn the fight's screen offers "Search": it takes his action and a Wisdom (Perception) check
// against the total Walter hid with, and once he is found his card says it no longer and there is nobody left to
// search for. Telling the narrator does the same. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3. Walter's Dexterity is 16: he hides with a 15.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const searchButton = (page: Page) => screen(page).locator('[data-grab="search"]');
const tellBox = (page: Page) => screen(page).getByLabel("Tell the narrator what you do");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const FC = "Fog Cloud";

const DOES = "Their action: a Wisdom (Perception) check against 15 for Walter Brask. Whoever is found is hidden no longer";
const FOUND = "Sam Calloway finds Walter Brask, who is out of sight no longer.";

/** A fight: Sarah puts Walter in her fog, he hides there, and then it is Sam's turn. `wis`: Sam's Wisdom, 16 finds him and 10 does not. */
async function begin(page: Page, request: APIRequestContext, wis: number): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const [sam, sarah, walter] = [id("Sam Calloway"), id("Sarah"), id("Walter Brask")];
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: sam, scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [sarah, walter], opening: "Sam gets home from a late shift." },
    }),
  );
  const story = `/api/worlds/${world.id}/stories/${storyId}`;
  const next = async (): Promise<number> => (await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "next" } }))).rulebook!.fight!.turn;
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const sheets: [number, unknown][] = [
    [sam, { scores: { ...SCORES, wis }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 0 }, attacks: [dagger] }],
    [sarah, { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: { ability: "int", level: 5, slots: [2], pact: null, dc: null, attack: null, spells: [{ name: FC, per: 0, asLevel: 0 }] } }],
    [walter, { scores: { ...SCORES, dex: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 5 }, attacks: [dagger] }],
  ];
  for (const [who, data] of sheets) await json(await request.put(`/api/worlds/${world.id}/people/${who}/sheet`, { data }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${story}/book/fight`, {
      data: { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: sarah, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(sarah);
  // Played from here, away from the fight's screen, so that the screen makes no move of Walter's own.
  await page.goto("about:blank");
  await json(await request.post(`${story}/book/cast`, { data: { personId: sarah, spell: FC, targets: [walter] } }));
  expect(await next()).toBe(walter);
  await json(await request.post(`${story}/book/grab`, { data: { personId: walter, targetId: walter, does: "hide" } }));
  expect(await next()).toBe(sam);
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Walter Brask")).toContainText("hidden");
}

/** The button, pressed with a mouse or a thumb. */
async function search(page: Page, press: (at: Locator) => Promise<void>): Promise<void> {
  await expect(searchButton(page)).toHaveText("Search");
  await expect(searchButton(page)).toHaveAttribute("title", DOES);
  await press(searchButton(page));
  await expect(screen(page)).toContainText(FOUND, { timeout: 15_000 });
  await expect(card(page, "Walter Brask")).not.toContainText("hidden");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");
  // Nobody is hidden any more, so there is nobody to search for.
  await expect(searchButton(page)).toHaveCount(0);
}

test("the Search action from the screen: an enemy who is hidden is found with the action and a check, and is hidden no longer", async ({ page, request }) => {
  await begin(page, request, 16);
  await search(page, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await begin(page, request, 16);
  await searchButton(page).scrollIntoViewIfNeeded();
  const box = await searchButton(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await search(page, (x) => x.tap());
  await context.close();
});

test("a check under the total they hid with finds nobody, and telling the narrator takes the same action", async ({ page, request }) => {
  await begin(page, request, 10);
  await tellBox(page).fill("I look for Walter Brask");
  await screen(page).getByRole("button", { name: "Tell", exact: true }).click();
  await expect(screen(page)).toContainText("Sam Calloway finds nobody.", { timeout: 15_000 });
  await expect(tellBox(page)).toHaveValue("");
  await expect(card(page, "Walter Brask")).toContainText("hidden");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");
  // He is still there to be searched for, with the next action.
  await expect(searchButton(page)).toBeDisabled();
  await expect(searchButton(page)).toHaveAttribute("title", "Their action is used this turn.");
});

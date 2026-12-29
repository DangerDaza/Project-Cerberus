import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Spells that do in a fight what the book says of them (docs/rulebook.md R153 to R158 and R167), pressed on its screen: Heat Metal
// burns again, Phantasmal Force hurts and is seen through, and Power Word Kill kills. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3. Sam's spell save DC is 16, so everybody fails, but for
// Walter Brask's Constitution saving throw, which is 16: he holds on to the red-hot Dagger.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };

interface At {
  story: string;
  sam: number;
  walter: number;
}
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(at.story));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const hpOf = async (request: APIRequestContext, at: At): Promise<number> => (await stateOf(request, at)).rulebook!.standing!.find((s) => s.personId === at.walter)!.standing.hp;

/** Sam and Sarah against Walter Brask, who has 90 Hit Points and a Dagger. Sam acts first. */
async function begin(page: Page, request: APIRequestContext, spells: string[]): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const [sam, sarah, walter] = [id("Sam Calloway"), id("Sarah"), id("Walter Brask")];
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: sam, scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [sarah, walter], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { story: `/api/worlds/${world.id}/stories/${storyId}`, sam, walter };
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const sheets: [number, object][] = [
    [sam, { scores: { ...SCORES, int: 18 }, proficiency: 4, vitals: { ...vitals, hpMax: 80, ac: 18, initiative: 9 }, attacks: [dagger], casting: { ability: "int", level: 17, slots: [4, 3, 3, 3, 2, 1, 1, 1, 1], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) } }],
    [sarah, { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 18, initiative: 0 }, attacks: [dagger] }],
    [walter, { scores: { ...SCORES, con: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 90, ac: 12, initiative: 4 }, attacks: [dagger] }],
  ];
  for (const [who, data] of sheets) await json(await request.put(`/api/worlds/${world.id}/people/${who}/sheet`, { data }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json(await request.post(`${at.story}/book/fight`, { data: { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: sarah, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }] } }));
  await page.goto("about:blank");
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  return at;
}

type Press = (at: Locator) => Promise<void>;
async function round(page: Page, press: Press): Promise<void> {
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
}

async function phantasm(page: Page, request: APIRequestContext, press: Press): Promise<void> {
  const at = await begin(page, request, ["Phantasmal Force"]);
  await press(button(page, "Cast"));
  await press(spell(page, "Phantasmal Force"));
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Phantasmal Force"));
  await expect(lines(page).filter({ hasText: "Phantasmal Force" }).first()).toBeVisible({ timeout: 15_000 });
  expect(await hpOf(request, at)).toBe(90);

  // It hurts him for nothing of the turn, once: 2d8 is 6.
  await press(button(page, "Cast"));
  await press(spell(page, "Phantasmal Force"));
  const again = screen(page).getByRole("button", { name: "Strike with Phantasmal Force", exact: true });
  await page.screenshot({ path: test.info().outputPath("phantasm.png") });
  await press(again);
  await expect.poll(() => hpOf(request, at)).toBe(84);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Once in each turn of Sam's, and again in the next one.
  await press(button(page, "Cast"));
  await expect(spell(page, "Phantasmal Force")).toBeDisabled();
  await round(page, press);
  await press(button(page, "Cast"));
  await press(spell(page, "Phantasmal Force"));
  await press(again);
  await expect.poll(() => hpOf(request, at)).toBe(78);
}

test("a phantasm hurts whoever believes in it, for nothing of the turn", async ({ page, request }) => {
  await phantasm(page, request, (x) => x.click());
});

test("on a phone the phantasm is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await phantasm(page, request, (x) => x.tap());
  await context.close();
});

test("a word of power kills whoever has 100 Hit Points or fewer, and says nothing of how many they had", async ({ page, request }) => {
  const at = await begin(page, request, ["Power Word Kill"]);
  await button(page, "Cast").click();
  await spell(page, "Power Word Kill").click();
  await expect(button(page, "Cast Power Word Kill")).toBeDisabled();
  await card(page, "Walter Brask").click();
  await page.screenshot({ path: test.info().outputPath("word.png") });
  await button(page, "Cast Power Word Kill").click();
  await expect.poll(async () => (await stateOf(request, at)).rulebook!.standing!.find((s) => s.personId === at.walter)!.standing.state).toBe("dead");
  await expect(page.locator("body")).toContainText("Walter Brask is dead");
  await expect(page.locator("body")).not.toContainText(/90 Hit Points/);
});

test("Heat Metal burns again for a Bonus Action, with nobody to name", async ({ page, request }) => {
  const at = await begin(page, request, ["Heat Metal"]);
  await button(page, "Cast").click();
  await spell(page, "Heat Metal").click();
  await card(page, "Walter Brask").click();
  await page.screenshot({ path: test.info().outputPath("heat.png") });
  await button(page, "Cast Heat Metal").click();
  await expect.poll(() => hpOf(request, at)).toBe(84);
  await expect(card(page, "Walter Brask")).toContainText("red-hot Dagger");

  // Not twice in one turn. In the next one it is 2d8 more.
  const burn = button(page, "Burn again with Heat Metal");
  await button(page, "Cast").click();
  await expect(spell(page, "Heat Metal")).toBeDisabled();
  await round(page, (x) => x.click());
  const before = await hpOf(request, at);
  await button(page, "Cast").click();
  await spell(page, "Heat Metal").click();
  await page.screenshot({ path: test.info().outputPath("burn.png") });
  await burn.click();
  await expect.poll(() => hpOf(request, at)).toBe(before - 6);
});

import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The wards and the spells that take somebody away, on the fight's screen (docs/rulebook.md R168 to R172): Sam puts up a
// Fire Shield and Walter Brask burns on it, a Dispel Magic ends it, a Banishment takes Walter out of reach, and Sarah
// looks for the way out of a Maze.
//
// The test server's d20 always comes up 12 and every other die 3. Sam's spell save DC is 16: nobody makes it.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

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
    [sam, { scores: { ...SCORES, int: 18 }, proficiency: 4, vitals: { ...vitals, hpMax: 80, ac: 10, initiative: 9 }, attacks: [dagger], casting: { ability: "int", level: 17, slots: [4, 3, 3, 3, 2, 1, 1, 1, 1], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) } }],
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
async function cast(page: Page, press: Press, name: string, at = "", choice = ""): Promise<void> {
  await press(button(page, "Cast"));
  await press(spell(page, name));
  if (choice) await screen(page).locator("[data-cast-choice]").selectOption(choice);
  if (at) await press(card(page, at));
  await press(button(page, `Cast ${name}`));
}
const round = async (page: Page, press: Press): Promise<void> => {
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
};

async function wards(page: Page, request: APIRequestContext, press: Press): Promise<void> {
  const at = await begin(page, request, ["Fire Shield", "Dispel Magic", "Banishment", "Maze"]);
  await cast(page, press, "Fire Shield", "", "Warm shield");
  await expect(card(page, "Sam Calloway")).toContainText("warm flames", { timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath("shield.png") });

  // Walter acts second. Whomever he strikes, the flames answer only a blow at Sam: 2d8, two threes.
  await round(page, press);
  const blows = diceOf(await stateOf(request, at)).filter((d) => d.attack?.personId === at.walter && d.attack.hit && d.attack.targetId === at.sam);
  expect(blows.length).toBeGreaterThan(0);
  expect(await hpOf(request, at)).toBe(90 - 6 * blows.length);

  await cast(page, press, "Dispel Magic", "Sam Calloway");
  // Level 4 against a level 3 slot: a check, 12 and 4 against 14.
  await expect(card(page, "Sam Calloway")).not.toContainText("warm flames", { timeout: 15_000 });
  await round(page, press);

  await cast(page, press, "Banishment", "Walter Brask");
  await expect(card(page, "Walter Brask")).toContainText("gone (Banishment)", { timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath("banished.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const struck = diceOf(await stateOf(request, at)).filter((d) => d.attack).length;
  await round(page, press);
  expect(diceOf(await stateOf(request, at)).filter((d) => d.attack)).toHaveLength(struck);

  // Another spell held: Walter is back, and Sarah is lost in the maze.
  await cast(page, press, "Maze", "Sarah");
  await expect(card(page, "Walter Brask")).not.toContainText("gone (Banishment)", { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("gone (Maze)", { timeout: 15_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "Look for the way out (Maze)"));
  await expect(button(page, "Look for the way out (Maze)")).toBeDisabled({ timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("gone (Maze)");
  await page.screenshot({ path: test.info().outputPath("maze.png") });
}

test("flames answer a blow, a spell is dispelled, one is banished and one is lost in a maze", async ({ page, request }) => {
  await wards(page, request, (x) => x.click());
});

test("on a phone it is all done with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await wards(page, request, (x) => x.tap());
  await context.close();
});

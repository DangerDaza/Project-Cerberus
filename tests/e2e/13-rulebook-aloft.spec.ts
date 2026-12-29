import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Up in the air, on the fight's screen (docs/rulebook.md R159 to R161): Sam flies out of Walter Brask's reach and falls as
// Fly ends, and has him float with Levitate. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3. Sam's spell save DC is 16. Walter's Constitution saving
// throw is 16, so a Levitate he makes it against does nothing: Sarah is the one who floats.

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

const samHp = async (request: APIRequestContext, at: At): Promise<number> => (await stateOf(request, at)).rulebook!.standing!.find((s) => s.personId === at.sam)!.standing.hp;

async function flies(page: Page, request: APIRequestContext, press: Press): Promise<void> {
  const at = await begin(page, request, ["Fly", "Levitate"]);
  await press(button(page, "Cast"));
  await press(spell(page, "Fly"));
  await press(card(page, "Sam Calloway"));
  await press(button(page, "Cast Fly"));
  const high = screen(page).getByLabel("How high Sam Calloway is to be");
  await expect(high).toBeVisible({ timeout: 15_000 });
  await high.selectOption("40");
  await page.screenshot({ path: test.info().outputPath("rise.png") });
  await press(button(page, "Fly there"));
  await expect(card(page, "Sam Calloway")).toContainText("40 feet up", { timeout: 15_000 });
  // 20 of the 60 feet are left: no higher than 60 now, and no lower than 20.
  await expect(high.locator("option").first()).toHaveText("60 feet up");
  await expect(high.locator("option").last()).toHaveText("20 feet up");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("up.png") });

  // Another spell held ends the first, and he falls: 4d6 is 12.
  await round(page, press);
  const was = await samHp(request, at);
  await press(button(page, "Cast"));
  await press(spell(page, "Levitate"));
  await press(card(page, "Sarah"));
  await press(button(page, "Cast Levitate"));
  await expect.poll(() => samHp(request, at)).toBe(was - 12);
  await expect(card(page, "Sam Calloway")).not.toContainText("feet up");
  await expect(card(page, "Sarah")).toContainText("20 feet up");
  await page.screenshot({ path: test.info().outputPath("fell.png") });
}

test("Sam flies out of reach, and falls as Fly ends", async ({ page, request }) => {
  await flies(page, request, (x) => x.click());
});

test("on a phone the height is chosen with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await flies(page, request, (x) => x.tap());
  await context.close();
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { json, openStory } from "./helpers.ts";

// Slow holds a turn to an action or a Bonus Action, and makes a spell with gestures fail one time in four
// (docs/rulebook.md R99): the fight's screen says what the turn holds, shows the Bonus Action gone with the action,
// and tells of the spell that failed. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3: a slowed caster's d100 is a 3, and the spell fails.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const light = (name: string, sides: number) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides, plus: 2, kind: "Piercing" }], rider: "" });
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
const SLOW = "Sam Calloway: Slow: on their turn they can take an action or a Bonus Action, not both, and make one attack with an Attack action, and they have taken their action.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;

/** The fight's screen, opened afresh. */
async function show(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
}

/**
 * A fight between Sam, who has two Light weapons and a cantrip, and Sarah, who acts first and has cast Slow on Sam.
 * Wisdom 16 and a Proficiency Bonus of 3 make her spell save DC 14, which Sam's 12 fails. It is Sam's turn.
 */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${made.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const at = { ...made, sam: id("Sam Calloway"), sarah: id("Sarah") };
  const story = storyOf(at);
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 12, initiative: 0 }, attacks: [light("Dagger", 4), light("Shortsword", 6)], casting: casting("int", ["Fire Bolt"]) } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 16, initiative: 9 }, attacks: [light("Dagger", 4)], casting: casting("wis", ["Slow"]) } }));
  await json(await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "against", surprised: false }] } }));
  const slowed = await json<PlayState>(await request.post(`${story}/book/cast`, { data: { personId: at.sarah, spell: "Slow", targets: [at.sam] } }));
  const line = slowed.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;
  expect(line.cast!.results[0]!.save).toMatchObject({ ability: "wis", dc: 14, success: false });
  expect((line.gives ?? []).map((g) => g.what)).toEqual(["speed", "ac", "no-reaction", "slowed"]);
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  await show(page, at);
  return at;
}

async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(storyOf(at)));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

/** Two of Sam's turns, pressed with a mouse or a thumb. */
async function slowedTurns(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  const story = storyOf(at);
  // Before anything is done both are there, the move is half of 30 feet, and the screen says what the turn holds.
  await expect(leftOf(page, "slow")).toHaveText("Slow: the action or the Bonus Action, not both, and one attack");
  await expect(leftOf(page, "Action")).toHaveText("Action");
  await expect(leftOf(page, "Bonus Action")).toHaveText("Bonus Action");
  await expect(leftOf(page, "Move")).toHaveText("Move 15 feet");
  await expect(card(page, "Sam Calloway")).toContainText("slowed");

  // The action: an attack with the Dagger. The Bonus Action goes with it, and the move stays.
  await press(button(page, "Attack"));
  await press(card(page, "Sarah"));
  await expect(leftOf(page, "Action")).toHaveText("Action used", { timeout: 15_000 });
  await expect(leftOf(page, "Bonus Action")).toHaveText("Bonus Action used");
  await expect(leftOf(page, "Move")).toHaveText("Move 15 feet");
  await expect(leftOf(page, "slow")).toBeVisible();

  // The other Light weapon would be a Bonus Action: the app refuses it, and says why.
  const second = await request.post(`${story}/book/attack`, { data: { personId: at.sam, targetId: at.sarah, attack: "Shortsword" } });
  expect(second.status()).toBe(409);
  expect(((await second.json()) as { error: string }).error).toBe(SLOW);
  expect((await rolls(request, at)).filter((r) => r.attack?.personId === at.sam).map((r) => r.attack!.name)).toEqual(["Dagger"]);

  // Sam's turn ends with a saving throw of 12 against 14: still slowed. Sarah's turn passes, and it is Sam's again.
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  // Fire Bolt has gestures in it, and the d100 is a 3: it fails, and the action is spent on it.
  const cast = await json<PlayState>(await request.post(`${story}/book/cast`, { data: { personId: at.sam, spell: "Fire Bolt", targets: [at.sarah] } }));
  const line = cast.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;
  expect(line.cast).toMatchObject({ spell: "Fire Bolt", results: [], fizzled: { source: "Slow", roll: 3 } });
  await show(page, at);
  await expect(page.getByRole("log", { name: "What has happened" })).toContainText("Sam Calloway makes the gestures of Fire Bolt too slowly, and fails to cast it.");
  await expect(leftOf(page, "Action")).toHaveText("Action used");
  await expect(leftOf(page, "Bonus Action")).toHaveText("Bonus Action used");
  await expect(leftOf(page, "Move")).toHaveText("Move 15 feet");
}

test("someone slowed has an action or a Bonus Action, and their spell with gestures fails", async ({ page, request }) => {
  const at = await begin(page, request);
  await slowedTurns(page, request, at, (x) => x.click());
});

test("on a phone the same turns are pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await slowedTurns(page, request, at, (x) => x.tap());
  const box = (await leftOf(page, "slow").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

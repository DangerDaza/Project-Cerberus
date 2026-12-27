import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { finished, json, openStory } from "./helpers.ts";

// Abjure Foes holds whoever it frightened to one of three things on their turn (docs/rulebook.md R98): the fight's
// screen says so, and once one of them is had it shows the other two as gone and the app refuses them with the reason.
// At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const light = (name: string, sides: number) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides, plus: 2, kind: "Piercing" }], rider: "" });
// Charisma 16 and a Proficiency Bonus of 4: a saving throw DC of 15, which Sam's 12 fails.
const paladin = {
  remade: true,
  scores: { ...SCORES, cha: 16 },
  proficiency: 4,
  vitals: { ...vitals, hpMax: 80, ac: 16, initiative: 9 },
  attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" }],
  character: { cls: "class:paladin", level: 9, species: null, background: null, choices: { method: "own", scores: { ...SCORES, cha: 16 }, subclass: true } },
};

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

/**
 * A fight between Sam, who has two Light weapons, and Sarah, a Paladin of level 9 who acts first. She has used Abjure
 * Foes on Sam, who failed, and it is Sam's turn.
 */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${made.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const at = { ...made, sam: id("Sam Calloway"), sarah: id("Sarah") };
  const story = `/api/worlds/${at.worldId}/stories/${at.storyId}`;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 40, ac: 12, initiative: 0 }, attacks: [light("Dagger", 4), light("Shortsword", 6)] } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: paladin }));
  await json(await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "against", surprised: false }] } }));
  const used = await json<PlayState>(await request.post(`${story}/book/use`, { data: { personId: at.sarah, action: "abjure-foes", targets: [at.sam] } }));
  const line = used.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;
  expect(line.use!.saves![0]).toMatchObject({ targetId: at.sam, dc: 15, success: false });
  expect((line.gives ?? []).map((g) => g.what)).toEqual(["frightened", "one-thing"]);
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  return at;
}

async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

/** The turn, pressed with a mouse or a thumb. */
async function oneThing(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  // Before anything is done all three are there, and the screen says only one of them is.
  await expect(leftOf(page, "one")).toHaveText("Abjure Foes: only one of the action, the Bonus Action and the move");
  await expect(leftOf(page, "Action")).toHaveText("Action");
  await expect(leftOf(page, "Bonus Action")).toHaveText("Bonus Action");
  await expect(leftOf(page, "Move")).toHaveText("Move 30 feet");
  await expect(card(page, "Sam Calloway")).toContainText("one thing a turn");

  // The action is the one thing: an attack with the Dagger.
  await press(button(page, "Attack"));
  await press(card(page, "Sarah"));
  await expect(leftOf(page, "Action")).toHaveText("Action used", { timeout: 15_000 });
  // The Bonus Action and the move went with it.
  await expect(leftOf(page, "Bonus Action")).toHaveText("Bonus Action used");
  await expect(leftOf(page, "Move")).toHaveText("Move used");
  await expect(leftOf(page, "Reaction")).toHaveText("Reaction");
  await expect(leftOf(page, "one")).toBeVisible();

  // The other Light weapon would be a Bonus Action: the app refuses it, and says why.
  const story = `/api/worlds/${at.worldId}/stories/${at.storyId}`;
  const second = await request.post(`${story}/book/attack`, { data: { personId: at.sam, targetId: at.sarah, attack: "Shortsword" } });
  expect(second.status()).toBe(409);
  expect(((await second.json()) as { error: string }).error).toBe("Sam Calloway: Abjure Foes: on their turn they can only move, take an action or take a Bonus Action, one of the three, and they have taken an action.");
  expect((await rolls(request, at)).filter((r) => r.attack?.personId === at.sam).map((r) => r.attack!.name)).toEqual(["Dagger"]);
}

test("someone Abjure Foes frightened has one of three things on their turn, and the fight's screen shows the other two gone", async ({ page, request }) => {
  const at = await begin(page, request);
  await oneThing(page, request, at, (x) => x.click());
});

test("on a phone the same turn is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await oneThing(page, request, at, (x) => x.tap());
  const box = (await leftOf(page, "one").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

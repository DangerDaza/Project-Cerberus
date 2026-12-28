import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The Help action (docs/rulebook.md R142). Sam picks Help beside Grapple and Shove and presses Walter Brask: it
// takes his action, Walter's card says he is distracted, Sarah's blow at Walter is rolled with Advantage, and
// after it the card says so no more. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const blowLine = (page: Page) => screen(page).locator("[data-attack]").last();
const helpChoice = (page: Page) => screen(page).locator('[data-grab="help"]');
const attackButton = (page: Page) => screen(page).getByRole("button", { name: "Attack", exact: true });

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };

const DID = "Sam Calloway takes the Help action and distracts Walter Brask.";
const WHY = "Help: Sam Calloway distracts Walter Brask. Advantage.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const fightPage = (at: At): string => `/#/world/${at.worldId}/story/${at.storyId}/fight`;
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
/** Each of these answers the story as it stands after: the roll it made is the last of its dice lines. */
const made = async (answer: Promise<APIResponse>): Promise<DiceRoll> => diceOf(await json<PlayState>(await answer)).at(-1)!;
const next = async (request: APIRequestContext, at: At): Promise<number> => (await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }))).rulebook!.fight!.turn;

/** A fight: Sam acts first, then Walter Brask, then Sarah, who is on Sam's side. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger] },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the choice is open, and again once the card says Walter is distracted. */
async function help(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  await press(attackButton(page));
  await expect(helpChoice(page)).toContainText("Help");
  await expect(helpChoice(page)).toContainText("An ally's next attack on them");
  await press(helpChoice(page));
  await expect(helpChoice(page)).toHaveAttribute("aria-pressed", "true");
  await expect(screen(page)).toContainText("Press the enemy to distract.");
  await looked([helpChoice(page)]);

  // It is for an enemy: Sarah's card takes no press, Walter's does.
  await press(card(page, "Walter Brask"));
  await expect(screen(page)).toContainText(DID, { timeout: 15_000 });
  await expect(card(page, "Walter Brask")).toContainText("distracted");
  await expect(card(page, "Sarah")).not.toContainText("distracted");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");
  // The action went on it: no blow of his own follows this turn.
  await expect(attackButton(page)).toBeDisabled();
  await looked([card(page, "Walter Brask")]);

  // Walter's turn and then Sarah's, played from here so that the screen makes no move of its own.
  await page.goto("about:blank");
  expect(await next(request, at)).toBe(at.walter);
  // His own blow at Sam uses nothing up.
  const his = await made(request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.walter, targetId: at.sam, attack: "Dagger" } }));
  expect(his.attack).toMatchObject({ targetId: at.sam, mode: "normal" });
  expect(await next(request, at)).toBe(at.sarah);
  const blow = await made(request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sarah, targetId: at.walter, attack: "Dagger" } }));
  expect(blow.attack).toMatchObject({ targetId: at.walter, mode: "advantage" });
  expect(blow.attack!.because).toContain(WHY);

  // It was for one attack roll: the card says it no more, and the blow's own dice say why it was rolled so.
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Walter Brask")).not.toContainText("distracted");
  await press(blowLine(page).getByRole("button", { name: "Dice" }));
  await expect(blowLine(page).getByText(WHY)).toBeVisible();
}

test("the Help action from the screen: it takes the action, the enemy's card says distracted, and an ally's next blow at them has Advantage", async ({ page, request }) => {
  const at = await begin(page, request);
  await help(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await help(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The Dodge action (docs/rulebook.md R138). Sam tells the narrator he guards himself: his card says so, Walter
// Brask's blow at him is rolled with Disadvantage, and a round later his Dexterity saving throw against Walter's
// Sacred Flame has Advantage. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const blowLine = (page: Page) => screen(page).locator("[data-attack]").last();
const tellBox = (page: Page) => screen(page).getByLabel("Tell the narrator what you do");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const GUARDS = "Sam Calloway guards themselves: Disadvantage.";
const SAVES = "Sam Calloway guards themselves: Advantage on a Dexterity saving throw.";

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

/** A fight: Sam acts first, then Walter Brask, who knows Sacred Flame, then Sarah. */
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
    walter: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger], casting: casting("wis", ["Sacred Flame"]) },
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

/** Sam tells the narrator he guards himself, and his card says so. */
async function guard(page: Page, press: (at: Locator) => Promise<void>): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  await tellBox(page).fill("I guard myself");
  await press(screen(page).getByRole("button", { name: "Tell", exact: true }));
  await expect(card(page, "Sam Calloway")).toContainText("guards themselves", { timeout: 15_000 });
  await expect(tellBox(page)).toHaveValue("");
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the card says he guards himself. */
async function dodge(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await guard(page, press);
  await expect(card(page, "Sarah")).not.toContainText("guards themselves");
  await looked([card(page, "Sam Calloway")]);

  // Walter's turn, played from here so that the screen makes no move of its own: his blow at Sam has Disadvantage.
  await page.goto("about:blank");
  expect(await next(request, at)).toBe(at.walter);
  const blow = await made(request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.walter, targetId: at.sam, attack: "Dagger" } }));
  expect(blow.attack).toMatchObject({ targetId: at.sam, mode: "disadvantage" });
  expect(blow.attack!.because).toContain(GUARDS);

  // Sam's next turn begins, and he guards himself no more. The blow's own dice say what it was rolled with.
  expect(await next(request, at)).toBe(at.sarah);
  expect(await next(request, at)).toBe(at.sam);
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("guards themselves");
  await press(blowLine(page).getByRole("button", { name: "Dice" }));
  await expect(blowLine(page).getByText(GUARDS)).toBeVisible();

  // He guards himself again, and his Dexterity saving throw against Sacred Flame has Advantage.
  await guard(page, press);
  await page.goto("about:blank");
  expect(await next(request, at)).toBe(at.walter);
  const flame = await made(request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Sacred Flame", targets: [at.sam] } }));
  expect(flame.cast!.results[0]!.save).toMatchObject({ mode: "advantage" });
  expect(JSON.stringify(flame.cast)).toContain(SAVES);
}

test("the Dodge action from the screen: the card says who guards themselves, a blow has Disadvantage and a Dexterity saving throw Advantage", async ({ page, request }) => {
  const at = await begin(page, request);
  await dodge(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await dodge(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

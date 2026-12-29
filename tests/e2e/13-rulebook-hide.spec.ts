import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The Hide action for everyone (docs/rulebook.md R143). Sam is no Rogue. In Sarah's fog the fight's screen offers
// him "Hide": it takes his action and a Dexterity (Stealth) check against 15, his card says he is hidden, a blow
// at him counts it, his own next blow has Advantage and gives him away. With nowhere to hide there is no button,
// and telling the narrator he gets behind something and hides does the same. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3. Sam's Dexterity is 16: his check is 15.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const hideButton = (page: Page) => screen(page).locator('[data-grab="hide"]');
const tellBox = (page: Page) => screen(page).getByLabel("Tell the narrator what you do");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const FC = "Fog Cloud";

const DOES = "Their action: a Dexterity (Stealth) check against 15. Hidden, their next attack has Advantage and attacks against them have Disadvantage";
const CAME = "Sam Calloway is out of sight, and nobody against them knows quite where.";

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

/** A fight: Sarah acts first and has Fog Cloud, then Sam, then Walter Brask. It is Sam's turn, in her fog or not. */
async function begin(page: Page, request: APIRequestContext, fog: boolean): Promise<At> {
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
    sam: { scores: { ...SCORES, dex: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 5 }, attacks: [dagger] },
    sarah: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: { ability: "int", level: 5, slots: [2], pact: null, dc: null, attack: null, spells: [{ name: FC, per: 0, asLevel: 0 }] } },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sarah);
  if (fog) await json(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sarah, spell: FC, targets: [at.sam] } }));
  expect(await next(request, at)).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the button is there, and again once the card says Sam is hidden. */
async function hide(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  await expect(hideButton(page)).toHaveText("Hide");
  await expect(hideButton(page)).toHaveAttribute("title", DOES);
  await expect(card(page, "Sam Calloway")).not.toContainText("hidden");
  await looked([hideButton(page)]);

  await press(hideButton(page));
  await expect(screen(page)).toContainText(CAME, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("hidden");
  await expect(card(page, "Sarah")).not.toContainText("hidden");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");
  // Hidden already: there is nothing more to press.
  await expect(hideButton(page)).toHaveCount(0);
  await looked([card(page, "Sam Calloway")]);

  // Walter's turn and then Sarah's, played from here so that the screen makes no move of its own.
  await page.goto("about:blank");
  expect(await next(request, at)).toBe(at.walter);
  const his = await made(request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.walter, targetId: at.sam, attack: "Dagger" } }));
  expect(his.attack!.because).toContain("Sam Calloway is hidden: Disadvantage.");
  expect(await next(request, at)).toBe(at.sarah);
  expect(await next(request, at)).toBe(at.sam);

  // Being attacked gave him away to nobody. His own blow has Advantage for it, and after it he is seen.
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("hidden");
  await page.goto("about:blank");
  const mine = await made(request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } }));
  expect(mine.attack!.because).toContain("Hidden: Advantage.");
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("hidden");
  // Still in the fog he could hide again, and his action went on the blow.
  await expect(hideButton(page)).toBeDisabled();
  await expect(hideButton(page)).toHaveAttribute("title", "Their action is used this turn.");
}

test("the Hide action from the screen, for somebody who is no Rogue: in fog it takes the action and a check, the card says hidden, and their own blow gives them away", async ({ page, request }) => {
  const at = await begin(page, request, true);
  await hide(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request, true);
  await hide(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("with nowhere to hide there is no button, and telling the narrator they get behind something and hide does it", async ({ page, request }) => {
  await begin(page, request, false);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(hideButton(page)).toHaveCount(0);
  await tellBox(page).fill("I get behind the cart and hide");
  await screen(page).getByRole("button", { name: "Tell", exact: true }).click();
  await expect(screen(page)).toContainText(CAME, { timeout: 15_000 });
  await expect(tellBox(page)).toHaveValue("");
  await expect(card(page, "Sam Calloway")).toContainText("hidden");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");
});
